package com.xxl.ai.api.business.harness.skill;

import com.xxl.ai.api.business.skill.mapper.SkillFileMapper;
import com.xxl.ai.api.business.skill.mapper.SkillMapper;
import com.xxl.ai.api.business.skill.model.entity.Skill;
import com.xxl.ai.api.business.skill.model.entity.SkillFile;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 技能同步（harness 运行时）
 *
 * 把 DB 技能文件树物化为空间内共享目录，按「技能ID:更新时间」指纹判断是否需要重建：
 *  - 目录：{runtime.root}/space_{spaceId}/skills/skill_{skillId}/
 *  - 锁： {runtime.root}/space_{spaceId}/skills/.locks/skill_{skillId}.lock（集群共享卷下跨节点串行物化）
 *  - 临时：{space}/tmp/skills/{skillId}/（先在临时目录物化，再整体替换正式目录）
 *  - 守护线程：定期按指纹比对，同步技能内容变更与删除
 *
 * <pre>
 * {xxl-ai.runtime.root}/
 * └── space_{spaceId}/
 *     ├── skills/
 *     │   ├── .locks/skill_{skillId}.lock
 *     │   └── skill_{skillId}/           # SKILL全局共享，使用时按需加载多个SKILL目录；（守护线程，定期检测版本、同步）
 *     │       ├── .fingerprint
 *     │       └── SKILL.md ...
 *     ├── projects/
 *     │   └── agent_{agentId}/user_{visitorId}/      # Agent-访客维度工作区隔离；
 *     ├── knowledge/
 *     │   └── knowledge_{knowledgeId}/               # 知识库目录，维护知识库上传文件；
 *     │       └── {docId}.md/txt/docx/pdf/ppt
 *     └── tmp/
 *         ├── skills/{skillId}/          # SKILL下载缓存目录，下载后解压并解析；
 *         ├── skills/upload/             # SKILL上传压缩包临时目录（解析后清理）
 *         └── ...                        # 其他临时目录
 * </pre>
 *
 * @author xxl-ai 2026-11-29
 */
@Component
public class SkillSyncTool {

    private static final Logger logger = LoggerFactory.getLogger(SkillSyncTool.class);

    /** SKILL 入口文件名 */
    private static final String SKILL_FILE_NAME = "SKILL.md";

    /** 指纹标记文件名 */
    private static final String MARKER_FILE_NAME = ".fingerprint";

    /** 守护线程同步间隔（秒） */
    private static final long SYNC_INTERVAL_SECONDS = 300;

    @Resource
    private SkillMapper skillMapper;
    @Resource
    private SkillFileMapper skillFileMapper;
    @Resource
    private SkillPathTool skillPathTool;

    /** 空间 → 已按需加载的技能ID集合（守护线程只同步这些技能） */
    private final Map<Long, Set<Long>> activeSkills = new ConcurrentHashMap<>();

    /** 同 JVM 内按技能串行化（FileLock 在同进程内不可重入） */
    private final Map<String, Object> syncLocks = new ConcurrentHashMap<>();

    /** 技能同步守护线程 */
    private ScheduledExecutorService scheduler;

    @PostConstruct
    public void start() {
        scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "xxl-ai-skill-sync");
            thread.setDaemon(true);
            return thread;
        });
        scheduler.scheduleWithFixedDelay(this::syncAll,
                SYNC_INTERVAL_SECONDS, SYNC_INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    @PreDestroy
    public void stop() {
        if (scheduler != null) {
            scheduler.shutdownNow();
        }
    }

    /**
     * 确保空间内指定技能已按最新版本物化（Agent 装配技能时调用）
     */
    public void sync(long spaceId, List<Skill> skillList) {
        if (CollectionTool.isEmpty(skillList)) {
            return;
        }
        Set<Long> active = activeSkills.computeIfAbsent(spaceId, key -> ConcurrentHashMap.newKeySet());
        for (Skill skill : skillList) {
            // 仅同步本空间、启用状态的技能，避免越权物化
            if (skill.getSpaceId() != spaceId || skill.getStatus() == 1) {
                continue;
            }
            active.add(skill.getId());
            syncOne(skill);
        }
    }

    /**
     * 清理技能物化目录（技能删除时调用）
     */
    public void evict(long spaceId, long skillId) {
        Set<Long> active = activeSkills.get(spaceId);
        if (active != null) {
            active.remove(skillId);
        }
        try {
            deleteRecursively(skillPathTool.skillDir(spaceId, skillId));
            deleteRecursively(skillPathTool.skillTmpDir(spaceId, skillId));
            Files.deleteIfExists(skillPathTool.skillLock(spaceId, skillId));
        } catch (IOException e) {
            logger.warn("技能沙箱清理失败, spaceId={}, skillId={}, err={}", spaceId, skillId, e.getMessage());
        }
    }

    /**
     * 守护线程入口：按已加载技能重新比对指纹，变更则同步、删除或停用则清理
     */
    private void syncAll() {
        for (Long spaceId : new ArrayList<>(activeSkills.keySet())) {
            try {
                Set<Long> skillIds = activeSkills.get(spaceId);
                if (skillIds == null || skillIds.isEmpty()) {
                    activeSkills.remove(spaceId);
                    continue;
                }
                Map<Long, Skill> loaded = new HashMap<>();
                for (Skill skill : skillMapper.listByIds(new ArrayList<>(skillIds))) {
                    loaded.put(skill.getId(), skill);
                }
                for (Long skillId : new ArrayList<>(skillIds)) {
                    Skill skill = loaded.get(skillId);
                    if (skill == null || skill.getSpaceId() != spaceId || skill.getStatus() == 1) {
                        evict(spaceId, skillId);
                    } else {
                        syncOne(skill);
                    }
                }
            } catch (Exception e) {
                logger.warn("技能定时同步失败, spaceId={}, err={}", spaceId, e.getMessage());
            }
        }
    }

    /**
     * 同步单个技能：指纹一致直接复用，否则加锁后整体重建
     */
    private void syncOne(Skill skill) {
        long spaceId = skill.getSpaceId();
        long skillId = skill.getId();
        String fingerprint = buildFingerprint(skill);
        Path target = skillPathTool.skillDir(spaceId, skillId);
        if (isMaterialized(target, fingerprint)) {
            return;
        }
        synchronized (syncLock(spaceId, skillId)) {
            if (isMaterialized(target, fingerprint)) {
                return;
            }
            Path lockFile = skillPathTool.skillLock(spaceId, skillId);
            try {
                Files.createDirectories(lockFile.getParent());
                try (FileChannel channel = FileChannel.open(lockFile,
                        StandardOpenOption.CREATE, StandardOpenOption.WRITE);
                     FileLock ignored = channel.lock()) {
                    // 双重检查：跨节点持锁后再次确认
                    if (isMaterialized(target, fingerprint)) {
                        return;
                    }
                    Path tmp = skillPathTool.skillTmpDir(spaceId, skillId);
                    deleteRecursively(tmp);
                    Files.createDirectories(tmp);
                    boolean hasMain = materializeSkill(tmp, skillId);
                    if (!hasMain) {
                        logger.warn("Skill 缺少 SKILL.md, skillId={}", skillId);
                    }
                    // 整体替换：锁内无并发写，先删旧目录再移动
                    deleteRecursively(target);
                    Files.createDirectories(target.getParent());
                    move(tmp, target);
                    writeMarker(target, fingerprint);
                    logger.info("技能物化完成, spaceId={}, skillId={}, path={}", spaceId, skillId, target);
                }
            } catch (Exception e) {
                logger.warn("技能物化失败, spaceId={}, skillId={}, err={}", spaceId, skillId, e.getMessage());
            }
        }
    }

    /**
     * 本地快照是否有效：指纹文件存在且内容一致
     */
    private boolean isMaterialized(Path target, String fingerprint) {
        Path marker = target.resolve(MARKER_FILE_NAME);
        if (!Files.exists(marker)) {
            return false;
        }
        try {
            return fingerprint.equals(Files.readString(marker, StandardCharsets.UTF_8));
        } catch (IOException e) {
            return false;
        }
    }

    /**
     * 写入指纹标记（覆盖写，一行文本）
     */
    private void writeMarker(Path target, String fingerprint) throws IOException {
        Files.writeString(target.resolve(MARKER_FILE_NAME), fingerprint, StandardCharsets.UTF_8);
    }

    /**
     * 物化单个技能文件树，返回是否包含 SKILL.md
     */
    private boolean materializeSkill(Path skillDir, long skillId) throws IOException {
        List<SkillFile> fileList = skillFileMapper.listBySkill(skillId);
        if (CollectionTool.isEmpty(fileList)) {
            logger.warn("Skill 无内容文件, skillId={}", skillId);
            return false;
        }
        Map<Long, SkillFile> fileMap = new HashMap<>();
        for (SkillFile file : fileList) {
            fileMap.put(file.getId(), file);
        }
        // 组件节点路径：根级节点名即路径，子节点逐级拼接父目录
        Map<Long, String> pathCache = new HashMap<>();
        boolean hasMain = false;
        for (SkillFile file : fileList) {
            Path target = skillDir.resolve(resolvePath(file, fileMap, pathCache));
            if (file.getType() == 1) {
                if (SKILL_FILE_NAME.equals(file.getName())) {
                    hasMain = true;
                }
                if (target.getParent() != null) {
                    Files.createDirectories(target.getParent());
                }
                Files.writeString(target, file.getContent() == null ? "" : file.getContent(),
                        StandardCharsets.UTF_8);
            } else if (file.getType() == 0) {
                Files.createDirectories(target);
            }
        }
        return hasMain;
    }

    /**
     * 解析节点路径：按 parentId 链自底向上拼接（净化路径分隔符，防目录穿越）
     */
    private String resolvePath(SkillFile file, Map<Long, SkillFile> fileMap, Map<Long, String> pathCache) {
        String cached = pathCache.get(file.getId());
        if (cached != null) {
            return cached;
        }
        String segment = sanitize(file.getName());
        String path;
        if (file.getParentId() == 0) {
            path = segment;
        } else {
            SkillFile parent = fileMap.get(file.getParentId());
            String parentPath = parent == null ? "" : resolvePath(parent, fileMap, pathCache);
            path = (parentPath.isEmpty() ? "" : parentPath + File.separator) + segment;
        }
        pathCache.put(file.getId(), path);
        return path;
    }

    /**
     * 路径净化：屏蔽路径分隔符与穿越片段
     */
    private String sanitize(String name) {
        if (StringTool.isBlank(name)) {
            return "_";
        }
        String cleaned = name.replace('\\', '_').replace('/', '_').replace("..", "_");
        return cleaned.isEmpty() ? "_" : cleaned;
    }

    /**
     * 技能变更指纹：技能ID + 更新时间（内容变更由写侧刷新 skill.update_time）
     */
    private String buildFingerprint(Skill skill) {
        return skill.getId() + ":" + (skill.getUpdateTime() == null ? 0L : skill.getUpdateTime().getTime());
    }

    /**
     * 按技能获取 JVM 内串行锁
     */
    private Object syncLock(long spaceId, long skillId) {
        return syncLocks.computeIfAbsent(spaceId + ":" + skillId, key -> new Object());
    }

    /**
     * 移动目录：优先原子移动，文件系统不支持时降级为普通移动
     */
    private void move(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(source, target);
        }
    }

    /**
     * 递归删除目录（不存在的路径忽略）
     */
    private void deleteRecursively(Path path) throws IOException {
        if (!Files.exists(path)) {
            return;
        }
        try (Stream<Path> paths = Files.walk(path)) {
            List<Path> pathList = paths.sorted(Comparator.reverseOrder()).collect(Collectors.toList());
            for (Path item : pathList) {
                Files.deleteIfExists(item);
            }
        }
    }

}
