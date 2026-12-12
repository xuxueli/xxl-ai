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

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * SKILL Service 实现
 *
 * @author xxl-ai 2026-09-06
 */
@Service
public class SkillServiceImpl implements SkillService {

    private static final Logger logger = LoggerFactory.getLogger(SkillServiceImpl.class);

    /** 上传压缩包大小上限（与 spring.servlet.multipart 配置保持一致） */
    private static final long UPLOAD_MAX_SIZE = 20 * 1024 * 1024L;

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
        if (!SkillArchiveParser.isValidName(name)) {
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
        List<SkillArchiveParser.ParsedArchive> archives;
        Path workDir = skillPathTool.skillUploadDir(spaceId).resolve(UUIDTool.getSimpleUUID());
        try {
            Files.createDirectories(workDir);
            Path zipPath = workDir.resolve("skill.zip");
            try (InputStream inputStream = file.getInputStream()) {
                Files.copy(inputStream, zipPath, StandardCopyOption.REPLACE_EXISTING);
            }
            archives = SkillArchiveParser.parse(zipPath);
        } catch (Exception e) {
            logger.warn("SKILL压缩包解析失败, spaceId={}, filename={}, err={}", spaceId, filename, e.getMessage());
            return Response.ofFail("SKILL 压缩包解析失败：" + e.getMessage());
        } finally {
            deleteQuietly(workDir);
        }

        // 禁止同名：先校验压缩包内部与当前空间，全部通过后再写入
        Set<String> archiveNames = new HashSet<>();
        for (SkillArchiveParser.ParsedArchive archive : archives) {
            String nameKey = archive.name().toLowerCase(Locale.ROOT);
            if (!archiveNames.add(nameKey)) {
                return Response.ofFail("压缩包内存在同名 SKILL：" + archive.name());
            }
            if (skillMapper.countByName(spaceId, archive.name(), 0) > 0) {
                return Response.ofFail("SKILL名称[" + archive.name() + "]在当前空间已存在");
            }
        }

        List<String> importedNames = new ArrayList<>();
        for (SkillArchiveParser.ParsedArchive archive : archives) {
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
        if (!SkillArchiveParser.isValidName(name)) {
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
     * 播种根级固定文件：SKILL.md（含 frontmatter）+ scripts/、reference/（锁定目录）
     */
    private void insertSeedFiles(long skillId, Skill skill) {
        // SKILL.md：根级文件，锁定，默认内容含 frontmatter（名称/描述）
        SkillFile mainFile = new SkillFile();
        mainFile.setSkillId(skillId);
        mainFile.setParentId(0);
        mainFile.setName(SkillArchiveParser.FILE_NAME_MAIN);
        mainFile.setType(1);
        mainFile.setFileType("md");
        mainFile.setLocked(1);
        mainFile.setSort(1);
        mainFile.setContent(buildMainContent(skill));
        skillFileMapper.insert(mainFile);

        // scripts/：根级目录，锁定，可自由新增脚本
        insertSeedDir(skillId, SkillArchiveParser.DIR_NAME_SCRIPTS, 2);
        // reference/：根级目录，锁定，可自由新增参考文档
        insertSeedDir(skillId, SkillArchiveParser.DIR_NAME_REFERENCE, 3);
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

    /**
     * 文件树落库：按解析器给出的顺序（目录在前、文件在后）写入，父节点 ID 按相对路径回查
     */
    private void insertArchiveFiles(long skillId, SkillArchiveParser.ParsedArchive archive) {
        Map<String, Long> idMap = new HashMap<>();
        int sort = 1;
        for (SkillArchiveParser.ArchiveEntry entry : archive.entries()) {
            SkillFile skillFile = new SkillFile();
            skillFile.setSkillId(skillId);
            skillFile.setParentId(parentIdOf(entry.path(), idMap));
            skillFile.setName(entry.name());
            skillFile.setType(entry.directory() ? 0 : 1);
            skillFile.setLocked(entry.locked() ? 1 : 0);
            skillFile.setSort(sort++);
            if (!entry.directory()) {
                skillFile.setFileType(entry.fileType());
                skillFile.setContent(entry.content());
            }
            skillFileMapper.insert(skillFile);
            if (entry.directory()) {
                idMap.put(entry.path(), skillFile.getId());
            }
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

}
