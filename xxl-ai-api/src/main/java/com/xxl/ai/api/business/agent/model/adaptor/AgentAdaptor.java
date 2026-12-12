package com.xxl.ai.api.business.agent.model.adaptor;

import com.xxl.ai.api.business.agent.enums.ResourcePermissionEnum;
import com.xxl.ai.api.business.agent.model.dto.AgentDTO;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.DateTool;
import com.xxl.tool.core.StringTool;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Agent 适配器（实体 ↔ DTO 互转）
 *
 * @author xxl-ai 2026-09-05
 */
public class AgentAdaptor {

    /**
     * DTO 转实体（新增/修改入参，ID集合转逗号分隔串）
     */
    public static Agent adapt(AgentDTO dto) {
        if (dto == null) {
            return null;
        }
        Agent agent = new Agent();
        agent.setId(dto.getId());
        agent.setSpaceId(dto.getSpaceId());
        agent.setName(dto.getName());
        agent.setIntro(dto.getIntro());
        agent.setModelSupplierId(dto.getModelSupplierId());
        agent.setModelId(dto.getModelId());
        agent.setSystemPrompt(dto.getSystemPrompt());
        agent.setKbIds(joinIds(dto.getKbIds()));
        agent.setMcpIds(joinIds(dto.getMcpIds()));
        agent.setSkillIds(joinIds(dto.getSkillIds()));
        // 内置工具选填：未选择时落 null，运行时按不装配处理
        agent.setToolTypes(joinValues(dto.getToolTypes()));
        agent.setMemoryStatus(dto.getMemoryStatus());
        // 资源权限：未开放值统一回退默认值
        agent.setResourcePermission(ResourcePermissionEnum.normalize(dto.getResourcePermission()).getCode());
        agent.setPublishStatus(dto.getPublishStatus());
        agent.setUuid(dto.getUuid());
        return agent;
    }

    /**
     * 实体转 DTO（逗号分隔串转 ID 集合，时间格式化为字符串）
     */
    public static AgentDTO adapt2dto(Agent agent) {
        if (agent == null) {
            return null;
        }
        AgentDTO dto = new AgentDTO();
        dto.setId(agent.getId());
        dto.setSpaceId(agent.getSpaceId());
        dto.setName(agent.getName());
        dto.setIntro(agent.getIntro());
        dto.setModelSupplierId(agent.getModelSupplierId());
        dto.setModelSupplierName(agent.getModelSupplierName());
        dto.setModelId(agent.getModelId());
        dto.setModelName(agent.getModelName());
        dto.setSystemPrompt(agent.getSystemPrompt());
        dto.setKbIds(splitIds(agent.getKbIds()));
        dto.setMcpIds(splitIds(agent.getMcpIds()));
        dto.setSkillIds(splitIds(agent.getSkillIds()));
        dto.setToolTypes(splitValues(agent.getToolTypes()));
        dto.setMemoryStatus(agent.getMemoryStatus());
        dto.setResourcePermission(ResourcePermissionEnum.normalize(agent.getResourcePermission()).getCode());
        dto.setPublishStatus(agent.getPublishStatus());
        dto.setUuid(agent.getUuid());
        dto.setAddTime(DateTool.formatDateTime(agent.getAddTime()));
        dto.setUpdateTime(DateTool.formatDateTime(agent.getUpdateTime()));
        return dto;
    }

    /**
     * ID 集合转逗号分隔字符串
     */
    private static String joinIds(List<Long> ids) {
        if (CollectionTool.isEmpty(ids)) {
            return null;
        }
        return ids.stream().filter(id -> id != null && id > 0)
                .map(String::valueOf).collect(Collectors.joining(","));
    }

    /**
     * 逗号分隔字符串转 ID 集合
     */
    private static List<Long> splitIds(String ids) {
        if (StringTool.isBlank(ids)) {
            return new ArrayList<>();
        }
        return Arrays.stream(ids.split(","))
                .filter(StringTool::isNotBlank)
                .map(Long::parseLong)
                .collect(Collectors.toList());
    }

    /**
     * 字符串集合转逗号分隔字符串（去空、去重；空集合返回 null）
     */
    private static String joinValues(List<String> values) {
        if (CollectionTool.isEmpty(values)) {
            return null;
        }
        return values.stream().filter(StringTool::isNotBlank)
                .map(String::trim).distinct().collect(Collectors.joining(","));
    }

    /**
     * 逗号分隔字符串转字符串集合（去空、去重）
     */
    private static List<String> splitValues(String values) {
        if (StringTool.isBlank(values)) {
            return new ArrayList<>();
        }
        return Arrays.stream(values.split(","))
                .filter(StringTool::isNotBlank)
                .map(String::trim).distinct().collect(Collectors.toList());
    }

}