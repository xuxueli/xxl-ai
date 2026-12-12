package com.xxl.ai.api.business.harness.content;

import com.xxl.ai.api.business.agent.enums.ResourcePermissionEnum;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.harness.memory.MemoryTool;
import com.xxl.ai.api.business.harness.rag.RagTool;
import com.xxl.ai.api.business.harness.tool.ToolCallListener;
import com.xxl.ai.api.business.knowledge.mapper.KnowledgeBaseMapper;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeBase;
import com.xxl.ai.api.business.session.constant.SessionConstant;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.adaptor.SessionAttachmentAdaptor;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.advisor.api.Advisor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * 内容装配（harness content）
 *
 * 负责一轮对话的提示词与上下文材料：
 *  - 历史消息装载与裁剪（跳过未完成助手占位、去除重复注入的本轮提问）
 *  - 系统指令构建与长期记忆合并
 *  - RAG Advisor 装配与降级提示
 *
 * @author xxl-ai 2026-11-29
 */
@Component
public class ContentTool {

    private static final Logger logger = LoggerFactory.getLogger(ContentTool.class);

    @Resource
    private SessionMessageMapper sessionMessageMapper;
    @Resource
    private MemoryTool memoryTool;
    @Resource
    private RagTool ragTool;
    @Resource
    private KnowledgeBaseMapper knowledgeBaseMapper;

    /** 附加给模型的最近历史消息条数上限（控制上下文长度） */
    @Value("${xxl-ai.chat.history.limit}")
    private int historyLimit;

    /** 工作区文件固定前缀：与前端 markdown 渲染规则保持一致 */
    private static final String WORKSPACE_FILE_SCHEME = "xxl-ai-desk-file://";

    /**
     * 装载历史消息（角色 / 内容平行列表）：仅取当前助手占位之前最近的 historyLimit 条
     */
    public History loadHistory(long sessionId, long msgId) {

        // 查询按 id 倒序取最近 N 条，此处按 id 升序排列还原为对话时间顺序
        List<SessionMessage> recentMsgs = sessionMessageMapper.listRecentBySessionId(sessionId, msgId, historyLimit);
        recentMsgs.sort(Comparator.comparingLong(SessionMessage::getId));
        List<String> roleList = new ArrayList<>();
        List<String> contentList = new ArrayList<>();

        for (SessionMessage historyMsg : recentMsgs) {

            // 跳过未完成的助手占位（如异常残留），避免把半截回复带入上下文
            if (SessionConstant.ROLE_ASSISTANT.equals(historyMsg.getRole())
                    && SessionMessageStatusEnum.RUNNING.getCode().equals(historyMsg.getStatus())) {
                continue;
            }

            // 助手终态无正文（模型空响应 / 只有思考）：补可读说明，避免空 assistant 消息进入上下文
            String historyContent = buildUserContent(historyMsg.getContent(), SessionAttachmentAdaptor.parse(historyMsg.getAttachmentsJson()));
            if (SessionConstant.ROLE_ASSISTANT.equals(historyMsg.getRole())
                    && StringTool.isBlank(historyContent)) {
                historyContent = I18nUtil.getString("chat_empty_reply");
            }

            // write data
            roleList.add(historyMsg.getRole());
            contentList.add(historyContent);
        }
        // 末尾为本次刚落库的当前提问，移除避免重复注入
        if (!roleList.isEmpty() && SessionConstant.ROLE_USER.equals(roleList.get(roleList.size() - 1))) {
            roleList.remove(roleList.size() - 1);
            contentList.remove(contentList.size() - 1);
        }
        return new History(roleList, contentList);
    }

    /**
     * 系统指令：Agent 配置 + 长期记忆 + 资源权限 + 工作区文件交付约束
     *
     * 记忆注入失败（如查询异常）时降级为原始系统指令，保证对话主流程可用。
     */
    public String buildSystemPrompt(Agent agent, Session session) {
        String systemPrompt = StringTool.isNotBlank(agent.getSystemPrompt())
                ? agent.getSystemPrompt().trim()
                : "";
        return mergeMemoryPrompt(agent, session, systemPrompt)
                + resourcePermissionPrompt(agent)
                + fileDeliveryPrompt(agent);
    }

    /**
     * 资源权限约束：仅在内置工具（文件 / 终端）开启时下发
     */
    private String resourcePermissionPrompt(Agent agent) {
        if (!hasBuiltinTools(agent)) {
            return "";
        }
        ResourcePermissionEnum permission = ResourcePermissionEnum.normalize(agent.getResourcePermission());
        String key = permission == ResourcePermissionEnum.READ_ONLY
                ? "chat_resource_permission_read_only"
                : "chat_resource_permission_workspace_write";
        return I18nUtil.getString(key);
    }

    /**
     * 是否启用内置工具（文件 / 终端）
     */
    private boolean hasBuiltinTools(Agent agent) {
        return StringTool.isNotBlank(agent.getToolTypes());
    }

    /**
     * 工作区文件交付约束：仅在有工具（内置 / 技能 / MCP）时下发
     */
    private String fileDeliveryPrompt(Agent agent) {
        if (!hasTools(agent)) {
            return "";
        }
        return I18nUtil.getString("chat_file_delivery_prompt").replace("{0}", WORKSPACE_FILE_SCHEME);
    }

    /**
     * 是否存在可用工具：任一内置工具类型、技能或 MCP 即视为有工具
     */
    private boolean hasTools(Agent agent) {
        return StringTool.isNotBlank(agent.getToolTypes())
                || StringTool.isNotBlank(agent.getSkillIds())
                || StringTool.isNotBlank(agent.getMcpIds());
    }

    /**
     * 合并长期记忆：未开启、缺少访客或注入失败时原样返回
     */
    private String mergeMemoryPrompt(Agent agent, Session session, String systemPrompt) {
        if (agent.getMemoryStatus() != 1 || session == null || StringTool.isBlank(session.getVisitorId())) {
            return systemPrompt;
        }
        try {
            String memory = memoryTool.loadMemory(agent.getId(), session.getVisitorId());
            return memoryTool.mergePrompt(systemPrompt, memory);
        } catch (Exception e) {
            logger.warn("长期记忆注入失败，已降级跳过, agentId={}, sessionId={}, err={}",
                    agent.getId(), session.getId(), e.getMessage());
            return systemPrompt;
        }
    }

    /**
     * 构建用户消息的模型内容：原始输入 + 附件路径块（仅用于模型上下文，不写回消息正文）
     */
    public String buildUserContent(String content, List<SessionAttachmentDTO> attachments) {
        String text = content == null ? "" : content;
        if (attachments == null || attachments.isEmpty()) {
            return text;
        }
        StringBuilder builder = new StringBuilder(text);
        if (!text.isEmpty()) {
            builder.append("\n\n");
        }
        builder.append(I18nUtil.getString("harness_file_attachments_title")).append("\n");
        for (SessionAttachmentDTO attachment : attachments) {
            builder.append("- ").append(attachment.getPath()).append("\n");
        }
        builder.append(I18nUtil.getString("harness_file_attachments_hint"));
        return builder.toString();
    }

    /**
     * RAG Advisor：按 Agent 绑定的知识库逐个装配（单库失败降级跳过，不影响其余知识库与对话主流程）
     *
     * @param agent Agent 实体：用于获取绑定的知识库列表
     * @param listener 工具轨迹监听器（可空）：非空时知识库检索作为独立事件展示
     *
     * @return Advisors 装配结果：Advisor 列表与降级提示
     */
    public Advisors buildRagAdvisors(Agent agent, ToolCallListener listener) {
        List<Advisor> advisorList = new ArrayList<>();
        List<String> degradeNotices = new ArrayList<>();

        // 按 Agent 绑定的知识库逐个装配 RAG Advisor
        for (Long kbId : splitIds(agent.getKbIds())) {

            // 加载知识库（不存在或不属于当前 Agent 空间时跳过）
            KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(kbId);
            if (knowledgeBase == null || knowledgeBase.getSpaceId() != agent.getSpaceId()) {
                continue;
            }

            // 构建 RAG Advisor
            try {
                Advisor advisor = ragTool.buildRagAdvisor(knowledgeBase, listener);
                if (advisor != null) {
                    advisorList.add(advisor);
                }
            } catch (Exception e) {
                // 单个知识库不可用（如向量库不可达）时降级：跳过 RAG，保证对话主流程可用
                logger.warn("Agent 知识库 RAG 装配失败，已降级跳过, agentId={}, kbId={}, name={}, err={}",
                        agent.getId(), kbId, knowledgeBase.getName(), e.getMessage());
                degradeNotices.add(I18nUtil.getString("harness_rag_degrade")
                        .replace("{0}", knowledgeBase.getName()) + "\n");
            }
        }
        return new Advisors(advisorList, degradeNotices);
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
     * 历史消息（角色 / 内容平行列表）
     */
    public record History(List<String> roles, List<String> contents) {
    }

    /**
     * RAG 装配结果：Advisor 列表与降级提示
     */
    public record Advisors(List<Advisor> advisors, List<String> notices) {
    }

}
