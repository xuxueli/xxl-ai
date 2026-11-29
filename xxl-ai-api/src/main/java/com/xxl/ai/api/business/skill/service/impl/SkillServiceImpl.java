package com.xxl.ai.api.business.skill.service.impl;

import com.xxl.ai.api.business.harness.skill.SkillPathTool;
import com.xxl.ai.api.business.harness.skill.SkillSyncTool;
import com.xxl.ai.api.business.skill.mapper.SkillFileMapper;
import com.xxl.ai.api.business.skill.mapper.SkillMapper;
import com.xxl.ai.api.business.skill.model.adaptor.SkillAdaptor;
import com.xxl.ai.api.business.skill.model.dto.SkillDTO;
import com.xxl.ai.api.business.skill.model.entity.Skill;
import com.xxl.ai.api.business.skill.model.entity.SkillFile;
import com.xxl.ai.api.business.skill.service.SkillService;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.id.UUIDTool;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * SKILL Service 实现
 *
 * @author xxl-ai 2026-09-06
 */
@Service
public class SkillServiceImpl implements SkillService {

    private static final Logger logger = LoggerFactory.getLogger(SkillServiceImpl.class);

    /** 根级固定文件：SKILL.md 文件名 */
    private static final String FILE_NAME_MAIN = "SKILL.md";
    /** 根级固定目录：scripts、reference（社区约定骨架） */
    private static final String DIR_NAME_SCRIPTS = "scripts";
    private static final String DIR_NAME_REFERENCE = "reference";
    /** 上传压缩包大小上限（与 spring.servlet.multipart 配置保持一致） */
    private static final long UPLOAD_MAX_SIZE = 20 * 1024 * 1024L;
    /** 压缩包内条目数量上限 */
    private static final int ARCHIVE_MAX_ENTRIES = 1000;
    /** 压缩包内单文件解压大小上限 */
    private static final long ARCHIVE_ENTRY_MAX_SIZE = 5 * 1024 * 1024L;
    /** 压缩包内解压文本总量上限 */
    private static final long ARCHIVE_TEXT_MAX_SIZE = 50 * 1024 * 1024L;
    /** 非法文件提示明细条数上限 */
    private static final int ILLEGAL_FILE_DETAIL_LIMIT = 10;
    /** 描述、版本最大长度 */
    private static final int DESCRIPTION_MAX_LENGTH = 500;
    private static final int VERSION_MAX_LENGTH = 20;

    @Resource
    private SkillMapper skillMapper;
    @Resource
    private SkillFileMapper skillFileMapper;
    @Resource
    private SkillSyncTool skillSyncTool;
    @Resource
    private SkillPathTool skillPathTool;

    /**
     * 分页查询 SKILL 列表
     */
    @Override
    public PageModel<SkillDTO> pageList(long spaceId, int offset, int pagesize, String name, int status) {
        List<Skill> pageList = skillMapper.pageList(spaceId, offset, pagesize, name, status);
        int totalCount = skillMapper.pageListCount(spaceId, offset, pagesize, name, status);
        List<SkillDTO> pageListDto = SkillAdaptor.adapt2dto(pageList);
        PageModel<SkillDTO> pageModel = new PageModel<>();
        pageModel.setData(pageListDto);
        pageModel.setTotal(totalCount);
        return pageModel;
    }

    /**
     * 新增 SKILL：校验名称唯一后落库，并播种『固定文件』：
     * SKILL.md（根级文件，锁定）+ scripts/、reference/（根级目录，锁定）
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public Response<String> insert(long spaceId, SkillDTO dto) {
        Skill skill = SkillAdaptor.adapt(dto);
        if (skill == null || StringTool.isBlank(skill.getName())) {
            return Response.ofFail("SKILL名称不能为空");
        }
        String name = skill.getName().trim();
        skill.setName(name);
        if (!isValidName(name)) {
            return Response.ofFail("SKILL名称仅支持字母/数字/中划线，不能包含路径分隔符");
        }
        if (skillMapper.countByName(spaceId, name, 0) > 0) {
            return Response.ofFail("SKILL名称[" + name + "]在当前空间已存在");
        }
        if (StringTool.isBlank(skill.getVersion())) {
            skill.setVersion("1.0");
        }
        skill.setSpaceId(spaceId);
        skillMapper.insert(skill);
        // 播种固定文件：SKILL.md + scripts/ + reference/
        insertSeedFiles(skill.getId(), skill);
        return Response.ofSuccess();
    }

    /**
     * 上传 SKILL 压缩包：仅 Zip，支持一包多技能；先落临时目录解析并校验，再落库保存
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public Response<String> upload(long spaceId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            return Response.ofFail("请选择要上传的 SKILL 压缩包");
        }
        String filename = file.getOriginalFilename();
        if (filename == null || !filename.toLowerCase().endsWith(".zip")) {
            return Response.ofFail("仅支持 .zip 格式的 SKILL 压缩包");
        }
        if (file.getSize() > UPLOAD_MAX_SIZE) {
            return Response.ofFail("SKILL 压缩包大小不能超过 20MB");
        }

        // 压缩包落临时目录（{space}/tmp/skills/upload/{uuid}），解析完成后清理
        List<ParsedArchive> archives;
        Path workDir = skillPathTool.skillUploadDir(spaceId).resolve(UUIDTool.getSimpleUUID());
        try {
            Files.createDirectories(workDir);
            Path zipPath = workDir.resolve("skill.zip");
            try (InputStream inputStream = file.getInputStream()) {
                Files.copy(inputStream, zipPath, StandardCopyOption.REPLACE_EXISTING);
            }
            archives = parseArchive(zipPath);
        } catch (Exception e) {
            logger.warn("SKILL压缩包解析失败, spaceId={}, filename={}, err={}", spaceId, filename, e.getMessage());
            return Response.ofFail("SKILL 压缩包解析失败：" + e.getMessage());
        } finally {
            deleteQuietly(workDir);
        }

        // 禁止同名：先校验压缩包内部与当前空间，全部通过后再写入
        Set<String> archiveNames = new HashSet<>();
        for (ParsedArchive archive : archives) {
            String nameKey = archive.name().toLowerCase(Locale.ROOT);
            if (!archiveNames.add(nameKey)) {
                return Response.ofFail("压缩包内存在同名 SKILL：" + archive.name());
            }
            if (skillMapper.countByName(spaceId, archive.name(), 0) > 0) {
                return Response.ofFail("SKILL名称[" + archive.name() + "]在当前空间已存在");
            }
        }

        List<String> importedNames = new ArrayList<>();
        for (ParsedArchive archive : archives) {
            Skill skill = new Skill();
            skill.setSpaceId(spaceId);
            skill.setName(archive.name());
            skill.setDescription(archive.description());
            skill.setVersion(archive.version());
            skill.setStatus(0);
            skillMapper.insert(skill);
            insertArchiveFiles(skill.getId(), archive);
            importedNames.add(skill.getName());
        }
        return Response.ofSuccess(String.join("、", importedNames));
    }

    /**
     * 批量删除 SKILL（级联删除内容文件）
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public Response<String> deleteByIds(List<Long> ids) {
        if (CollectionTool.isEmpty(ids)) {
            return Response.ofFail("请选择要删除的 SKILL");
        }
        // 先取空间归属，删除后同步清理空间内共享的技能物化目录
        List<Skill> skills = skillMapper.listByIds(ids);
        int ret = skillMapper.deleteByIds(ids);
        skillFileMapper.deleteBySkillIds(ids);
        if (ret > 0 && CollectionTool.isNotEmpty(skills)) {
            for (Skill skill : skills) {
                skillSyncTool.evict(skill.getSpaceId(), skill.getId());
            }
        }
        return ret > 0 ? Response.ofSuccess() : Response.ofFail();
    }

    /**
     * 更新 SKILL
     */
    @Override
    public Response<String> update(SkillDTO dto) {
        Skill skill = SkillAdaptor.adapt(dto);
        if (skill == null || StringTool.isBlank(skill.getName())) {
            return Response.ofFail("SKILL名称不能为空");
        }
        String name = skill.getName().trim();
        skill.setName(name);
        if (!isValidName(name)) {
            return Response.ofFail("SKILL名称仅支持字母/数字/中划线，不能包含路径分隔符");
        }
        Skill exist = skillMapper.load(skill.getId());
        if (exist == null) {
            return Response.ofFail("SKILL不存在");
        }
        if (skillMapper.countByName(exist.getSpaceId(), name, exist.getId()) > 0) {
            return Response.ofFail("SKILL名称[" + name + "]在当前空间已存在");
        }
        skill.setSpaceId(exist.getSpaceId());
        if (StringTool.isBlank(skill.getVersion())) {
            skill.setVersion("1.0");
        }
        int ret = skillMapper.update(skill);
        return ret > 0 ? Response.ofSuccess() : Response.ofFail();
    }

    /**
     * 查询空间内 SKILL 列表
     */
    @Override
    public List<Skill> listBySpace(long spaceId) {
        return skillMapper.listBySpace(spaceId);
    }

    /**
     * 按ID集合查询 SKILL 列表
     */
    @Override
    public List<Skill> listByIds(List<Long> ids) {
        return skillMapper.listByIds(ids);
    }

    /**
     * 名称格式校验：字母/数字/中划线，长度≤100
     */
    private boolean isValidName(String name) {
        if (name.length() > 100) {
            return false;
        }
        for (char c : name.toCharArray()) {
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-';
            if (!ok) {
                return false;
            }
        }
        return true;
    }

    /**
     * 播种根级固定文件：SKILL.md（含 frontmatter）+ scripts/、reference/（锁定目录）
     */
    private void insertSeedFiles(long skillId, Skill skill) {
        // SKILL.md：根级文件，锁定，默认内容含 frontmatter（名称/描述）
        SkillFile mainFile = new SkillFile();
        mainFile.setSkillId(skillId);
        mainFile.setParentId(0);
        mainFile.setName(FILE_NAME_MAIN);
        mainFile.setType(1);
        mainFile.setFileType("md");
        mainFile.setLocked(1);
        mainFile.setSort(1);
        mainFile.setContent(buildMainContent(skill));
        skillFileMapper.insert(mainFile);

        // scripts/：根级目录，锁定，可自由新增脚本
        insertSeedDir(skillId, DIR_NAME_SCRIPTS, 2);
        // reference/：根级目录，锁定，可自由新增参考文档
        insertSeedDir(skillId, DIR_NAME_REFERENCE, 3);
    }

    /**
     * SKILL.md 默认内容：frontmatter（name/description）+ 引导文案
     */
    private String buildMainContent(Skill skill) {
        StringBuilder sb = new StringBuilder();
        sb.append("---\n");
        sb.append("name: ").append(skill.getName()).append("\n");
        sb.append("description: ").append(skill.getDescription() == null ? "" : skill.getDescription()).append("\n");
        sb.append("---\n\n");
        sb.append("# ").append(skill.getName()).append("\n\n");
        sb.append("本 Skill 文件树符合社区规范：`SKILL.md` 为入口，引用文件用相对路径。\n\n");
        sb.append("- `scripts/`：可存放可执行脚本（.py / .sh / .js 等）\n");
        sb.append("- `reference/`：可存放参考文档（.md / .json / .yaml 等）\n");
        sb.append("- 其他文件/目录可自由新增扩展\n");
        return sb.toString();
    }

    /**
     * 播种根级固定目录（锁定，可扩展内容）
     */
    private void insertSeedDir(long skillId, String name, int sort) {
        SkillFile dir = new SkillFile();
        dir.setSkillId(skillId);
        dir.setParentId(0);
        dir.setName(name);
        dir.setType(0);
        dir.setLocked(1);
        dir.setSort(sort);
        skillFileMapper.insert(dir);
    }

    // ---------------------- 压缩包上传解析 ----------------------

    /**
     * 解析压缩包：识别全部 SKILL.md 根、校验非法文件，收集各技能文件树内容（不落库）
     */
    private List<ParsedArchive> parseArchive(Path zipPath) throws IOException {
        try (ZipFile zipFile = new ZipFile(zipPath.toFile(), StandardCharsets.UTF_8)) {
            List<ArchiveRoot> roots = locateSkillRoots(zipFile);
            if (roots.isEmpty()) {
                throw new IOException("压缩包内未找到 SKILL.md，无法识别 SKILL 结构");
            }
            Map<String, Map<String, Boolean>> rootDirs = new HashMap<>();
            Map<String, Map<String, String>> rootFiles = new HashMap<>();
            for (ArchiveRoot root : roots) {
                rootDirs.put(root.prefix(), new LinkedHashMap<>());
                rootFiles.put(root.prefix(), new LinkedHashMap<>());
            }

            List<String> illegalFiles = new ArrayList<>();
            int entryCount = 0;
            long textSize = 0;
            Enumeration<? extends ZipEntry> entries = zipFile.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String entryName = entry.getName();
                String path = normalizePath(entryName);
                if (path == null) {
                    illegalFiles.add(entryName + "（非法路径）");
                    continue;
                }
                if (path.startsWith("__MACOSX/")) {
                    continue;
                }
                ArchiveRoot root = matchSkillRoot(roots, path);
                if (root == null) {
                    continue;
                }
                // 忽略资源分叉文件
                String relative = path.substring(root.prefix().length());
                if (relative.isEmpty() || lastSegment(relative).startsWith("._")) {
                    continue;
                }
                if (++entryCount > ARCHIVE_MAX_ENTRIES) {
                    throw new IOException("压缩包内文件数量超过上限 " + ARCHIVE_MAX_ENTRIES);
                }
                Map<String, Boolean> dirs = rootDirs.get(root.prefix());
                addParentDirs(relative, dirs);
                if (entry.isDirectory()) {
                    dirs.put(relative, Boolean.TRUE);
                    continue;
                }
                if (entry.getSize() > ARCHIVE_ENTRY_MAX_SIZE) {
                    illegalFiles.add(path + "（超过 5MB）");
                    continue;
                }
                byte[] bytes = readEntryBytes(zipFile, entry);
                if (bytes == null) {
                    illegalFiles.add(path + "（超过 5MB）");
                    continue;
                }
                if (containsNul(bytes)) {
                    illegalFiles.add(path + "（二进制文件）");
                    continue;
                }
                String content;
                try {
                    content = decodeUtf8(bytes);
                } catch (CharacterCodingException e) {
                    illegalFiles.add(path + "（非 UTF-8 文本）");
                    continue;
                }
                textSize += bytes.length;
                if (textSize > ARCHIVE_TEXT_MAX_SIZE) {
                    throw new IOException("解压文本总量超过上限 50MB");
                }
                rootFiles.get(root.prefix()).put(relative, content);
            }
            if (!illegalFiles.isEmpty()) {
                throw new IOException(buildIllegalFileMessage(illegalFiles));
            }

            List<ParsedArchive> archives = new ArrayList<>();
            for (ArchiveRoot root : roots) {
                Map<String, String> files = rootFiles.get(root.prefix());
                String label = root.prefix().isEmpty() ? FILE_NAME_MAIN : root.prefix() + FILE_NAME_MAIN;
                String mainContent = files.get(FILE_NAME_MAIN);
                if (StringTool.isBlank(mainContent)) {
                    throw new IOException(label + " 内容为空或不是文本文件");
                }
                Map<String, Object> frontmatter = parseFrontmatter(mainContent);
                if (frontmatter == null) {
                    throw new IOException(label + " 的 frontmatter 解析失败，请检查 YAML 格式");
                }
                // name 必填，description 允许为空
                String name = resolveSkillName(frontmatter);
                if (StringTool.isBlank(name)) {
                    throw new IOException(label + " 缺少 name 属性，或名称不合法（仅字母/数字/中划线）");
                }
                String description = resolveDescription(frontmatter);
                archives.add(new ParsedArchive(name,
                        description == null ? "" : description,
                        resolveVersion(frontmatter),
                        rootDirs.get(root.prefix()),
                        files));
            }
            return archives;
        }
    }

    /**
     * 定位全部技能根：根级 SKILL.md 视为整包单技能；否则取所有 SKILL.md 所在目录，并排除祖先技能根
     */
    private List<ArchiveRoot> locateSkillRoots(ZipFile zipFile) {
        List<String> prefixes = new ArrayList<>();
        Enumeration<? extends ZipEntry> entries = zipFile.entries();
        while (entries.hasMoreElements()) {
            ZipEntry entry = entries.nextElement();
            String path = normalizePath(entry.getName());
            if (path == null || path.startsWith("__MACOSX/")) {
                continue;
            }
            if (FILE_NAME_MAIN.equals(path)) {
                // 压缩包根目录即技能根，内部嵌套的 SKILL.md 视为普通文件
                return List.of(new ArchiveRoot(""));
            }
            if (!path.endsWith("/" + FILE_NAME_MAIN)) {
                continue;
            }
            String prefix = path.substring(0, path.length() - FILE_NAME_MAIN.length());
            if (!prefixes.contains(prefix)) {
                prefixes.add(prefix);
            }
        }
        prefixes.sort(Comparator.comparingInt(String::length));
        List<ArchiveRoot> roots = new ArrayList<>();
        for (String prefix : prefixes) {
            boolean nested = false;
            for (ArchiveRoot root : roots) {
                if (prefix.startsWith(root.prefix())) {
                    nested = true;
                    break;
                }
            }
            if (!nested) {
                roots.add(new ArchiveRoot(prefix));
            }
        }
        return roots;
    }

    /**
     * 匹配条目所属技能根（技能根互不包含）
     */
    private ArchiveRoot matchSkillRoot(List<ArchiveRoot> roots, String path) {
        for (ArchiveRoot root : roots) {
            if (path.startsWith(root.prefix())) {
                return root;
            }
        }
        return null;
    }

    /**
     * 非法文件提示：列出前 N 个明细，其余按数量汇总
     */
    private String buildIllegalFileMessage(List<String> illegalFiles) {
        StringBuilder message = new StringBuilder("存在非法文件：");
        int limit = Math.min(illegalFiles.size(), ILLEGAL_FILE_DETAIL_LIMIT);
        for (int i = 0; i < limit; i++) {
            if (i > 0) {
                message.append("；");
            }
            message.append(illegalFiles.get(i));
        }
        if (illegalFiles.size() > limit) {
            message.append("；等 ").append(illegalFiles.size()).append(" 个文件");
        }
        return message.toString();
    }

    /**
     * 文件树落库：先目录（按层级）后文件，父节点 ID 按相对路径回查
     */
    private void insertArchiveFiles(long skillId, ParsedArchive archive) {
        Map<String, Long> idMap = new HashMap<>();
        int sort = 1;
        List<String> dirPaths = new ArrayList<>(archive.dirs().keySet());
        dirPaths.sort(Comparator.comparingInt(this::pathDepth).thenComparing(Comparator.naturalOrder()));
        for (String dirPath : dirPaths) {
            SkillFile dir = new SkillFile();
            dir.setSkillId(skillId);
            dir.setParentId(parentIdOf(dirPath, idMap));
            dir.setName(lastSegment(dirPath));
            dir.setType(0);
            dir.setLocked(DIR_NAME_SCRIPTS.equals(dirPath) || DIR_NAME_REFERENCE.equals(dirPath) ? 1 : 0);
            dir.setSort(sort++);
            skillFileMapper.insert(dir);
            idMap.put(dirPath, dir.getId());
        }
        List<String> filePaths = new ArrayList<>(archive.files().keySet());
        filePaths.sort(Comparator.comparingInt(this::pathDepth).thenComparing(Comparator.naturalOrder()));
        for (String filePath : filePaths) {
            SkillFile file = new SkillFile();
            file.setSkillId(skillId);
            file.setParentId(parentIdOf(filePath, idMap));
            file.setName(lastSegment(filePath));
            file.setType(1);
            file.setFileType(extensionOf(filePath));
            file.setContent(archive.files().get(filePath));
            file.setLocked(FILE_NAME_MAIN.equals(filePath) ? 1 : 0);
            file.setSort(sort++);
            skillFileMapper.insert(file);
        }
    }

    /**
     * 读取压缩包条目字节：解压后超过单文件上限返回 null
     */
    private byte[] readEntryBytes(ZipFile zipFile, ZipEntry entry) throws IOException {
        try (InputStream inputStream = zipFile.getInputStream(entry)) {
            ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            long total = 0;
            int length;
            while ((length = inputStream.read(buffer)) != -1) {
                total += length;
                if (total > ARCHIVE_ENTRY_MAX_SIZE) {
                    return null;
                }
                outputStream.write(buffer, 0, length);
            }
            return outputStream.toByteArray();
        }
    }

    /**
     * 是否包含 NUL 字节（按二进制文件处理）
     */
    private boolean containsNul(byte[] bytes) {
        for (byte value : bytes) {
            if (value == 0) {
                return true;
            }
        }
        return false;
    }

    /**
     * 严格按 UTF-8 解码文本
     */
    private String decodeUtf8(byte[] bytes) throws CharacterCodingException {
        return StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes))
                .toString();
    }

    /**
     * SKILL 名称：取 frontmatter.name，必须符合字母/数字/中划线且长度≤100
     */
    private String resolveSkillName(Map<String, Object> frontmatter) {
        String name = stringValue(frontmatter.get("name"));
        if (StringTool.isBlank(name)) {
            return null;
        }
        name = name.trim();
        return isValidName(name) ? name : null;
    }

    /**
     * 描述：取 frontmatter.description，截断至最大长度
     */
    private String resolveDescription(Map<String, Object> frontmatter) {
        String description = stringValue(frontmatter.get("description"));
        if (StringTool.isBlank(description)) {
            return null;
        }
        description = description.trim();
        return description.length() <= DESCRIPTION_MAX_LENGTH
                ? description
                : description.substring(0, DESCRIPTION_MAX_LENGTH);
    }

    /**
     * 版本：frontmatter.version，缺失默认 1.0
     */
    private String resolveVersion(Map<String, Object> frontmatter) {
        String version = stringValue(frontmatter.get("version"));
        if (StringTool.isBlank(version)) {
            return "1.0";
        }
        version = version.trim();
        return version.length() <= VERSION_MAX_LENGTH ? version : version.substring(0, VERSION_MAX_LENGTH);
    }

    /**
     * frontmatter 标量取值（map/list 等非标量忽略）
     */
    private String stringValue(Object value) {
        if (value == null || value instanceof Map || value instanceof List) {
            return null;
        }
        return String.valueOf(value);
    }

    /**
     * 解析 SKILL.md frontmatter：提取 --- 包裹的 YAML 文本，交由 SnakeYAML 标准解析
     */
    private Map<String, Object> parseFrontmatter(String content) {
        if (StringTool.isBlank(content) || !content.startsWith("---")) {
            return null;
        }
        String[] lines = content.split("\\R", -1);
        int end = -1;
        for (int i = 1; i < lines.length; i++) {
            if ("---".equals(lines[i].trim())) {
                end = i;
                break;
            }
        }
        if (end < 0) {
            return null;
        }
        String yamlText = String.join("\n", Arrays.copyOfRange(lines, 1, end));
        try {
            Object loaded = new Yaml(new SafeConstructor(new LoaderOptions())).load(yamlText);
            if (!(loaded instanceof Map<?, ?> rawMap)) {
                return null;
            }
            Map<String, Object> frontmatter = new HashMap<>();
            for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
                frontmatter.put(String.valueOf(entry.getKey()), entry.getValue());
            }
            return frontmatter;
        } catch (Exception e) {
            logger.warn("SKILL.md frontmatter 解析失败, err={}", e.getMessage());
            return null;
        }
    }

    /**
     * 路径归一：统一分隔符、去除 . 前缀与末尾斜杠，拒绝穿越路径
     */
    private String normalizePath(String raw) {
        if (StringTool.isBlank(raw)) {
            return null;
        }
        String path = raw.replace('\\', '/');
        while (path.startsWith("./")) {
            path = path.substring(2);
        }
        if (path.startsWith("/") || path.contains("../") || path.endsWith("/..") || "..".equals(path)) {
            return null;
        }
        while (path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        return path;
    }

    /**
     * 补全路径上的全部父目录
     */
    private void addParentDirs(String relative, Map<String, Boolean> dirs) {
        int index = relative.lastIndexOf('/');
        while (index > 0) {
            String parent = relative.substring(0, index);
            dirs.put(parent, Boolean.TRUE);
            index = parent.lastIndexOf('/');
        }
    }

    /**
     * 父节点 ID：根级为 0，其余按父目录相对路径回查
     */
    private long parentIdOf(String path, Map<String, Long> idMap) {
        int index = path.lastIndexOf('/');
        if (index <= 0) {
            return 0;
        }
        Long parentId = idMap.get(path.substring(0, index));
        return parentId == null ? 0 : parentId;
    }

    /**
     * 路径层级深度
     */
    private int pathDepth(String path) {
        int depth = 0;
        for (char c : path.toCharArray()) {
            if (c == '/') {
                depth++;
            }
        }
        return depth;
    }

    /**
     * 路径末段名称
     */
    private String lastSegment(String path) {
        int index = path.lastIndexOf('/');
        return index < 0 ? path : path.substring(index + 1);
    }

    /**
     * 文件扩展名（不含点，小写）
     */
    private String extensionOf(String path) {
        String name = lastSegment(path);
        int index = name.lastIndexOf('.');
        return index < 0 || index == name.length() - 1 ? "" : name.substring(index + 1).toLowerCase();
    }

    /**
     * 安静删除临时目录
     */
    private void deleteQuietly(Path path) {
        if (path == null || !Files.exists(path)) {
            return;
        }
        try (Stream<Path> paths = Files.walk(path)) {
            List<Path> pathList = paths.sorted(Comparator.reverseOrder()).collect(Collectors.toList());
            for (Path item : pathList) {
                Files.deleteIfExists(item);
            }
        } catch (IOException e) {
            logger.warn("SKILL上传临时目录清理失败, path={}, err={}", path, e.getMessage());
        }
    }

    /**
     * 压缩包解析结果：SKILL 元数据 + 目录/文件相对路径与文本内容
     */
    private record ParsedArchive(String name,
                                 String description,
                                 String version,
                                 Map<String, Boolean> dirs,
                                 Map<String, String> files) {
    }

    /**
     * 技能根：SKILL.md 所在目录前缀（如 "demo/"，整包单技能为空串）
     */
    private record ArchiveRoot(String prefix) {
    }

}