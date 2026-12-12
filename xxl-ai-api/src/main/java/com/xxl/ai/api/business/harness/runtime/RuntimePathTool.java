package com.xxl.ai.api.business.harness.runtime;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.file.Path;

/**
 * 运行时目录（harness 运行时）
 *
 * 只负责运行时根目录与工作区路径；技能子目录（skills / tmp/skills）由技能操作模块
 * 基于空间节点自行解析，运行时沙箱不感知技能布局。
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
public class RuntimePathTool {

    /** 访客标识作为目录名时的最大长度 */
    private static final int VISITOR_ID_MAX_LENGTH = 64;

    /** 访客标识缺失时的占位目录名 */
    private static final String VISITOR_ID_ANONYMOUS = "anonymous";

    /** 运行时根目录 */
    @Value("${xxl-ai.runtime.root}")
    private String runtimeRoot;

    /**
     * 运行时根目录
     */
    public Path root() {
        return Path.of(runtimeRoot);
    }

    /**
     * 空间根目录：{root}/space_{spaceId}
     */
    public Path spaceRoot(long spaceId) {
        return root().resolve("space_" + spaceId);
    }

    /**
     * Agent × 访客 工作区：{space}/projects/agent_{agentId}/user_{visitorId}
     */
    public Path workspace(long spaceId, long agentId, String visitorId) {
        return spaceRoot(spaceId).resolve("projects")
                .resolve("agent_" + agentId)
                .resolve("user_" + sanitizeVisitorId(visitorId));
    }

    /**
     * 访客标识净化：仅保留字母/数字/中划线/下划线/点，空值归为 anonymous
     */
    public String sanitizeVisitorId(String visitorId) {
        if (visitorId == null) {
            return VISITOR_ID_ANONYMOUS;
        }
        String cleaned = visitorId.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        if (cleaned.isEmpty() || ".".equals(cleaned) || "..".equals(cleaned)) {
            return VISITOR_ID_ANONYMOUS;
        }
        return cleaned.length() <= VISITOR_ID_MAX_LENGTH
                ? cleaned
                : cleaned.substring(0, VISITOR_ID_MAX_LENGTH);
    }

}
