package com.xxl.ai.api.business.harness.skill;

import com.xxl.ai.api.business.harness.runtime.RuntimePathTool;
import jakarta.annotation.Resource;
import org.springframework.stereotype.Component;

import java.nio.file.Path;

/**
 * 技能目录（harness 技能操作）
 *
 * 技能物化目录全部位于运行时根目录的空间节点下，本类只负责技能相关子路径：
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
public class SkillPathTool {

    @Resource
    private RuntimePathTool runtimePathTool;

    /**
     * 空间技能根目录：{space}/skills
     */
    public Path skillsRoot(long spaceId) {
        return runtimePathTool.spaceRoot(spaceId).resolve("skills");
    }

    /**
     * 技能目录：{space}/skills/skill_{skillId}
     */
    public Path skillDir(long spaceId, long skillId) {
        return skillsRoot(spaceId).resolve("skill_" + skillId);
    }

    /**
     * 技能物化锁文件：{space}/skills/.locks/skill_{skillId}.lock
     */
    public Path skillLock(long spaceId, long skillId) {
        return skillsRoot(spaceId).resolve(".locks").resolve("skill_" + skillId + ".lock");
    }

    /**
     * 技能物化临时目录：{space}/tmp/skills/{skillId}
     */
    public Path skillTmpDir(long spaceId, long skillId) {
        return runtimePathTool.spaceRoot(spaceId).resolve("tmp").resolve("skills").resolve(String.valueOf(skillId));
    }

    /**
     * 技能上传临时目录：{space}/tmp/skills/upload
     */
    public Path skillUploadDir(long spaceId) {
        return runtimePathTool.spaceRoot(spaceId).resolve("tmp").resolve("skills").resolve("upload");
    }

}
