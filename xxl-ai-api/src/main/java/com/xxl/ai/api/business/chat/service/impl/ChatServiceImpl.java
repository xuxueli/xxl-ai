package com.xxl.ai.api.business.chat.service.impl;

import com.xxl.ai.api.business.agent.mapper.AgentMapper;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.service.ChatFileService;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.harness.content.ContentTool;
import com.xxl.ai.api.business.harness.loop.ChatStreamTool;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.service.SessionService;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;

/**
 * 对话流式 Service 实现
 *
 * Agent 校验与会话/消息元数据分别委托 AgentMapper 与 session 模块的 SessionService；
 * 流式对话的生成与下发委托 ChatStreamTool。
 *
 * @author xxl-ai 2026-09-05
 */
@Service
public class ChatServiceImpl implements ChatService {

    private static final Logger logger = LoggerFactory.getLogger(ChatServiceImpl.class);

    @Resource
    private AgentMapper agentMapper;
    @Resource
    private SessionService sessionService;
    @Resource
    private ChatStreamTool chatStreamTool;
    @Resource
    private ChatFileService chatFileService;
    @Resource
    private ContentTool contentTool;

    /**
     * Load Agent 基础信息（仅已发布、正常的 Agent）
     */
    @Override
    public Response<Agent> load(String uuid) {
        try {
            return Response.ofSuccess(requireReadyAgent(uuid));
        } catch (IllegalArgumentException e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 校验并返回可用 Agent（存在、已发布），不满足抛 IllegalArgumentException
     */
    @Override
    public Agent requireReadyAgent(String uuid) {
        if (StringTool.isBlank(uuid)) {
            throw new IllegalArgumentException(I18nUtil.getString("chat_error_agent_invalid_addr"));
        }
        return checkReady(agentMapper.loadByUuid(uuid));
    }

    /**
     * 按 Agent ID 校验并返回可用 Agent（worker 生成侧使用）
     */
    @Override
    public Agent requireReadyAgentById(long agentId) {
        return checkReady(agentMapper.load(agentId));
    }

    /**
     * 可用性校验：存在且已发布，否则抛 IllegalArgumentException
     */
    private Agent checkReady(Agent agent) {
        if (agent == null) {
            throw new IllegalArgumentException(I18nUtil.getString("chat_error_agent_missing"));
        }
        if (agent.getPublishStatus() != 1) {
            throw new IllegalArgumentException(I18nUtil.getString("chat_error_agent_unpublished"));
        }
        return agent;
    }

    /**
     * 发起对话：校验会话 → 落库用户消息与助手占位 → 投递任务 → 打开 SSE 连接
     */
    @Override
    public SseEmitter send(String uuid, String visitorId, long sessionId, String content,
                           List<SessionAttachmentDTO> attachments) {
        try {
            if (StringTool.isBlank(content) && (attachments == null || attachments.isEmpty())) {
                throw new IllegalArgumentException(I18nUtil.getString("chat_error_content_empty"));
            }
            Agent agent = requireReadyAgent(uuid);
            Session session = sessionService.require(agent.getId(), sessionId);
            // 附件只信任 path：由服务端按会话访客重新校验工作区范围、真实文件、体积与分类
            String metadataVisitorId = StringTool.isNotBlank(session.getVisitorId())
                    ? session.getVisitorId() : visitorId;
            List<SessionAttachmentDTO> normalizedAttachments = chatFileService.normalize(agent, metadataVisitorId, attachments);
            long msgId = sessionService.openRound(session, content, normalizedAttachments);
            // 当前轮模型上下文：原始输入 + 附件路径块；消息正文仍只存原始输入
            String turnContent = contentTool.buildUserContent(content, normalizedAttachments);
            try {
                // 任务队列属系统内部流转，使用 agent_id（uuid 仅用于 C 端投放入口）
                chatStreamTool.submit(msgId, agent.getId(), sessionId, turnContent);
            } catch (Exception submitError) {
                // 投递失败：占位消息回填失败态，避免永远停留在生成中（无任务可消费）
                sessionService.fail(msgId, sessionId);
                throw submitError;
            }
            return chatStreamTool.open(msgId, null);
        } catch (Exception e) {
            logger.warn("Agent 对话提交失败, uuid={}, err={}", uuid, e.getMessage());
            return chatStreamTool.error(e.getMessage());
        }
    }

    /**
     * 断线/刷新续传：从既有结果流的 {@code lastEventId} 之后继续转发，不重新生成
     */
    @Override
    public SseEmitter resume(long msgId, String lastEventId) {
        if (msgId <= 0) {
            return chatStreamTool.error(I18nUtil.getString("chat_error_stream_invalid"));
        }
        return chatStreamTool.open(msgId, lastEventId);
    }

    /**
     * 主动终止本节点会话进行中的生成：标记终止 → 中断生成 → 回收工具调用进程（幂等，无进行中生成亦成功）
     */
    @Override
    public Response<String> stop(long sessionId) {
        if (sessionId <= 0) {
            return Response.ofFail(I18nUtil.getString("chat_error_session_invalid"));
        }
        boolean cancelled = chatStreamTool.cancel(sessionId);
        // 本节点无进行中生成（worker 重启/任务丢失/已卡死）：把残留的生成中消息结算为中断，避免永远运行中
        if (!cancelled) {
            chatStreamTool.settle(sessionId);
        }
        return Response.ofSuccess();
    }

}
