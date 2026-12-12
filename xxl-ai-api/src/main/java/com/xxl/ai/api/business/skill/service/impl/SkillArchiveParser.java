package com.xxl.ai.api.business.skill.service.impl;

import com.xxl.tool.core.StringTool;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * SKILL 压缩包解析器：识别技能根、校验文件合法性、解析 SKILL.md frontmatter，
 * 输出待落库的文件树（纯计算，不做数据库写入）
 *
 * @author xxl-ai 2026-12-12
 */
class SkillArchiveParser {

    private static final Logger logger = LoggerFactory.getLogger(SkillArchiveParser.class);

    /** 根级固定文件：SKILL.md 文件名 */
    static final String FILE_NAME_MAIN = "SKILL.md";
    /** 根级固定目录：scripts、reference（社区约定骨架） */
    static final String DIR_NAME_SCRIPTS = "scripts";
    static final String DIR_NAME_REFERENCE = "reference";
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

    /**
     * 解析压缩包：识别全部 SKILL.md 根、校验非法文件，收集各技能文件树内容（不落库）
     */
    static List<ParsedArchive> parse(Path zipPath) throws IOException {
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
                        buildEntries(rootDirs.get(root.prefix()), files)));
            }
            return archives;
        }
    }

    /**
     * 名称格式校验：字母/数字/中划线，长度≤100（CRUD 与 frontmatter 共用同一规则）
     */
    static boolean isValidName(String name) {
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
     * 文件树条目：先目录后文件，均按层级深度、路径字典序排序
     */
    private static List<ArchiveEntry> buildEntries(Map<String, Boolean> dirs, Map<String, String> files) {
        List<ArchiveEntry> entries = new ArrayList<>();
        List<String> dirPaths = new ArrayList<>(dirs.keySet());
        dirPaths.sort(Comparator.comparingInt(SkillArchiveParser::pathDepth).thenComparing(Comparator.naturalOrder()));
        for (String dirPath : dirPaths) {
            boolean locked = DIR_NAME_SCRIPTS.equals(dirPath) || DIR_NAME_REFERENCE.equals(dirPath);
            entries.add(new ArchiveEntry(dirPath, lastSegment(dirPath), true, null, locked, null));
        }
        List<String> filePaths = new ArrayList<>(files.keySet());
        filePaths.sort(Comparator.comparingInt(SkillArchiveParser::pathDepth).thenComparing(Comparator.naturalOrder()));
        for (String filePath : filePaths) {
            boolean locked = FILE_NAME_MAIN.equals(filePath);
            entries.add(new ArchiveEntry(filePath, lastSegment(filePath), false, extensionOf(filePath), locked, files.get(filePath)));
        }
        return entries;
    }

    /**
     * 定位全部技能根：根级 SKILL.md 视为整包单技能；否则取所有 SKILL.md 所在目录，并排除祖先技能根
     */
    private static List<ArchiveRoot> locateSkillRoots(ZipFile zipFile) {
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
    private static ArchiveRoot matchSkillRoot(List<ArchiveRoot> roots, String path) {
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
    private static String buildIllegalFileMessage(List<String> illegalFiles) {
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
     * 读取压缩包条目字节：解压后超过单文件上限返回 null
     */
    private static byte[] readEntryBytes(ZipFile zipFile, ZipEntry entry) throws IOException {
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
    private static boolean containsNul(byte[] bytes) {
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
    private static String decodeUtf8(byte[] bytes) throws CharacterCodingException {
        return StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes))
                .toString();
    }

    /**
     * SKILL 名称：取 frontmatter.name，必须符合字母/数字/中划线且长度≤100
     */
    private static String resolveSkillName(Map<String, Object> frontmatter) {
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
    private static String resolveDescription(Map<String, Object> frontmatter) {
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
    private static String resolveVersion(Map<String, Object> frontmatter) {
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
    private static String stringValue(Object value) {
        if (value == null || value instanceof Map || value instanceof List) {
            return null;
        }
        return String.valueOf(value);
    }

    /**
     * 解析 SKILL.md frontmatter：提取 --- 包裹的 YAML 文本，交由 SnakeYAML 标准解析
     */
    private static Map<String, Object> parseFrontmatter(String content) {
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
    private static String normalizePath(String raw) {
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
    private static void addParentDirs(String relative, Map<String, Boolean> dirs) {
        int index = relative.lastIndexOf('/');
        while (index > 0) {
            String parent = relative.substring(0, index);
            dirs.put(parent, Boolean.TRUE);
            index = parent.lastIndexOf('/');
        }
    }

    /**
     * 路径层级深度
     */
    private static int pathDepth(String path) {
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
    private static String lastSegment(String path) {
        int index = path.lastIndexOf('/');
        return index < 0 ? path : path.substring(index + 1);
    }

    /**
     * 文件扩展名（不含点，小写）
     */
    private static String extensionOf(String path) {
        String name = lastSegment(path);
        int index = name.lastIndexOf('.');
        return index < 0 || index == name.length() - 1 ? "" : name.substring(index + 1).toLowerCase(Locale.ROOT);
    }

    /**
     * 压缩包解析结果：SKILL 元数据 + 已排序的文件树
     */
    record ParsedArchive(String name, String description, String version, List<ArchiveEntry> entries) {
    }

    /**
     * 文件树条目：path 为相对技能根的路径，locked 表示内置锁定项
     */
    record ArchiveEntry(String path, String name, boolean directory, String fileType, boolean locked, String content) {
    }

    /**
     * 技能根：SKILL.md 所在目录前缀（如 "demo/"，整包单技能为空串）
     */
    private record ArchiveRoot(String prefix) {
    }

}
