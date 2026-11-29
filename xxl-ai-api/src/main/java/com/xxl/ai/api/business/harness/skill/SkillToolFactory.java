package com.xxl.ai.api.business.harness.skill;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.skill.model.entity.Skill;
import com.xxl.ai.api.business.skill.service.SkillService;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springaicommunity.agent.tools.SkillsTool;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Skill 工具工厂（harness 技能操作，不涉及进程与工作区沙箱）
 *
 * 职责：
 *  - 读取 Agent 绑定的技能元数据（限本空间、启用状态）
 *  - 委托 SkillSyncTool 按需物化到空间共享目录
 *  - 构建 SkillsTool，并返回可读的技能目录（供运行时沙箱加入文件白名单）
 *
 * @author xxl-ai 2026-11-29
 */
@Component
public class SkillToolFactory {

    private static final Logger logger = LoggerFactory.getLogger(SkillToolFactory.class);

    @Resource
    private SkillService skillService;
    @Resource
    private SkillSyncTool skillSyncTool;
    @Resource
    private SkillPathTool skillPathTool;

    /**
     * 构建 Agent 的技能工具：无可用技能时 tool 为 null、directories 为空
     */
    public SkillToolSet build(Agent agent) {
        List<Skill> skillList = loadSkills(agent);
        if (CollectionTool.isEmpty(skillList)) {
            return SkillToolSet.EMPTY;
        }
        skillSyncTool.sync(agent.getSpaceId(), skillList);
        List<Path> skillDirectories = new ArrayList<>();
        for (Skill skill : skillList) {
            Path dir = skillPathTool.skillDir(agent.getSpaceId(), skill.getId());
            // 物化失败的技能不注册，避免 SkillsTool 读取不存在的目录
            if (Files.exists(dir.resolve("SKILL.md"))) {
                skillDirectories.add(dir);
            }
        }
        if (skillDirectories.isEmpty()) {
            return SkillToolSet.EMPTY;
        }
        try {
            List<String> dirs = new ArrayList<>();
            for (Path dir : skillDirectories) {
                dirs.add(dir.toString());
            }
            Object tool = SkillsTool.builder().addSkillsDirectories(dirs).build();
            return new SkillToolSet(tool, skillDirectories);
        } catch (Exception e) {
            logger.warn("Skill 工具构建失败, agentId={}, err={}", agent.getId(), e.getMessage());
            return SkillToolSet.EMPTY;
        }
    }

    /**
     * 查询 Agent 绑定的可用技能（限本空间、启用状态）
     */
    private List<Skill> loadSkills(Agent agent) {
        List<Long> skillIds = splitIds(agent.getSkillIds());
        if (CollectionTool.isEmpty(skillIds)) {
            return Collections.emptyList();
        }
        List<Skill> skillList = skillService.listByIds(skillIds);
        if (CollectionTool.isEmpty(skillList)) {
            return Collections.emptyList();
        }
        List<Skill> result = new ArrayList<>();
        for (Skill skill : skillList) {
            if (skill.getSpaceId() == agent.getSpaceId() && skill.getStatus() == 0) {
                result.add(skill);
            }
        }
        return result;
    }

    /**
     * 逗号分隔字符串转 ID 集合
     */
    private List<Long> splitIds(String ids) {
        List<Long> list = new ArrayList<>();
        if (StringTool.isBlank(ids)) {
            return list;
        }
        for (String id : ids.split(",")) {
            if (StringTool.isNotBlank(id)) {
                try {
                    list.add(Long.parseLong(id.trim()));
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return list;
    }

    /**
     * 技能装配结果：技能工具（无技能为 null）与可读技能目录（空列表表示无技能）
     */
    public record SkillToolSet(Object tool, List<Path> directories) {

        /** 空结果 */
        public static final SkillToolSet EMPTY = new SkillToolSet(null, List.of());

    }

}
