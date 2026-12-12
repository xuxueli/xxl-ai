package com.xxl.ai.api.business.session.service.impl;

import com.xxl.ai.api.business.agent.mapper.AgentMapper;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.harness.session.SessionEventTool;
import com.xxl.ai.api.business.harness.session.SessionStateTool;
import com.xxl.ai.api.business.session.constant.SessionConstant;
import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionEventMapper;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.adaptor.SessionAdaptor;
import com.xxl.ai.api.business.session.model.adaptor.SessionAttachmentAdaptor;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.ai.api.business.session.model.dto.SessionDTO;
import com.xxl.ai.api.business.session.model.dto.SessionEventDTO;
import com.xxl.ai.api.business.session.model.dto.SessionMessageDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.business.session.model.vo.SessionContext;
import com.xxl.ai.api.business.session.model.vo.SessionConversation;
import com.xxl.ai.api.business.session.model.vo.SessionMetrics;
import com.xxl.ai.api.business.session.service.SessionService;
import com.xxl.ai.api.business.session.service.VisitorService;
import com.xxl.ai.api.business.supplier.constant.SupplierModelConstant;
import com.xxl.ai.api.business.supplier.mapper.SupplierModelMapper;
import com.xxl.ai.api.business.supplier.model.entity.SupplierModel;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 会话 Service 实现
 *
 * 公开访问按 uuid + visitorId 隔离；管理端按业务空间隔离；会话/消息/事件写库集中于本实现。
 *
 * @author xxl-ai 2026-09-05
 */
@Service
public class SessionServiceImpl implements SessionService {

    @Resource
    private AgentMapper agentMapper;
    @Resource
    private SupplierModelMapper supplierModelMapper;
    @Resource
    private SessionMapper sessionMapper;
    @Resource
    private SessionMessageMapper sessionMessageMapper;
    @Resource
    private SessionEventMapper sessionEventMapper;
    @Resource
    private VisitorService visitorService;
    @Resource
    private SessionEventTool sessionEventTool;
    @Resource
    private SessionStateTool sessionStateTool;

    // ==================== 公开访问 ====================

    /**
     * 创建会话（先校验 Agent 可用）
     */
    @Override
    public Response<Session> create(String uuid, String visitorId, String title) {
        Agent agent = agentMapper.loadByUuid(uuid);
        if (agent == null) {
            return Response.ofFail("Agent 不存在或已删除");
        }
        if (agent.getPublishStatus() != 1) {
            return Response.ofFail("Agent 未发布，暂不可访问");
        }
        // 登记访客：兼容服务端签发前已在本地的历史访客标识（已存在则保留首次访问时间）
        visitorService.register(visitorId);
        Session session = new Session();
        session.setAgentId(agent.getId());
        session.setVisitorId(visitorId);
        session.setTitle(StringTool.isBlank(title) ? "新对话" : title);
        session.setStatus(SessionStatusEnum.IDLE.getCode());
        session.setMetricsJson(SessionMetrics.empty().toJson());
        // 上下文窗口取 Agent 绑定模型配置，缺失时回退默认值
        SessionContext context = SessionContext.empty();
        SupplierModel model = supplierModelMapper.load(agent.getModelId());
        context.setWindow(model == null
                ? SupplierModelConstant.CONTEXT_WINDOW_DEFAULT
                : SupplierModelConstant.contextWindowOrDefault(model.getContextWindow()));
        session.setContextJson(context.toJson());
        Date now = new Date();
        session.setAddTime(now);
        session.setUpdateTime(now);
        sessionMapper.insert(session);
        return Response.ofSuccess(session);
    }

    /**
     * 会话列表（按访客隔离）
     */
    @Override
    public Response<List<Session>> list(String uuid, String visitorId) {
        Agent agent = agentMapper.loadByUuid(uuid);
        if (agent == null) {
            return Response.ofSuccess(new ArrayList<>());
        }
        return Response.ofSuccess(sessionMapper.listByVisitor(agent.getId(), visitorId));
    }

    /**
     * 修改会话标题（最长50个字符）
     */
    @Override
    public Response<String> rename(long sessionId, String title) {
        if (StringTool.isBlank(title)) {
            return Response.ofFail("会话标题不能为空");
        }
        if (title.trim().length() > 50) {
            return Response.ofFail("会话标题最长50个字符");
        }
        if (sessionMapper.load(sessionId) == null) {
            return Response.ofFail("会话不存在");
        }
        sessionMapper.updateTitle(sessionId, title.trim());
        return Response.ofSuccess();
    }

    /**
     * 删除会话（连带消息与事件）
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public Response<String> delete(long sessionId) {
        sessionEventMapper.deleteBySessionId(sessionId);
        sessionMessageMapper.deleteBySessionId(sessionId);
        return sessionMapper.delete(sessionId) > 0 ? Response.ofSuccess() : Response.ofFail();
    }

    /**
     * 会话消息与事件（公开访问，按会话ID）
     */
    @Override
    public Response<SessionConversation> conversation(long sessionId) {
        sessionStateTool.ensure(sessionId);
        List<SessionMessage> messages = sessionMessageMapper.listBySessionId(sessionId);
        List<SessionEvent> events = sessionEventMapper.listBySessionId(sessionId);
        return Response.ofSuccess(new SessionConversation(messages, events));
    }

    /**
     * 删除单条消息（公开访问）：删除用户提问时连带其后的助手回复，避免留下孤立答复
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public Response<String> deleteMsg(long sessionId, List<Long> ids) {
        if (sessionId <= 0 || CollectionTool.isEmpty(ids)) {
            return Response.ofFail("参数无效");
        }
        if (sessionMapper.load(sessionId) == null) {
            return Response.ofFail("会话不存在");
        }
        List<SessionMessage> messages = sessionMessageMapper.listBySessionId(sessionId);
        Set<Long> removeIds = new HashSet<>();
        for (Long id : ids) {
            if (id != null) {
                removeIds.add(id);
            }
        }
        if (removeIds.isEmpty()) {
            return Response.ofFail("参数无效");
        }
        // 用户提问：连带删除 parent_message_id 指向它的助手回复
        for (SessionMessage msg : messages) {
            if (!removeIds.contains(msg.getId()) || !SessionConstant.ROLE_USER.equals(msg.getRole())) {
                continue;
            }
            for (SessionMessage child : messages) {
                if (child.getParentMessageId() == msg.getId()) {
                    removeIds.add(child.getId());
                }
            }
        }
        List<Long> removeList = new ArrayList<>(removeIds);
        sessionEventMapper.deleteByMessageIds(removeList);
        sessionMessageMapper.deleteByIds(sessionId, removeList);
        sessionStateTool.rebuild(sessionId);
        sessionMapper.touch(sessionId);
        return Response.ofSuccess();
    }

    // ==================== 管理端 ====================

    /**
     * 分页查询空间内会话列表（可按 Agent、标题、访客ID 过滤）
     */
    @Override
    public PageModel<SessionDTO> pageList(long spaceId, long agentId, int offset, int pagesize, String title, String visitorId) {
        PageModel<SessionDTO> pageModel = new PageModel<>();
        List<SessionDTO> pageList = sessionMapper.pageList(spaceId, agentId, title, visitorId, offset, pagesize);
        int totalCount = sessionMapper.pageListCount(spaceId, agentId, title, visitorId);
        pageModel.setData(pageList != null ? pageList : new ArrayList<>());
        pageModel.setTotal(totalCount);
        return pageModel;
    }

    /**
     * 分页查询会话消息明细（消息内嵌事件，校验会话归属当前空间与 Agent）
     */
    @Override
    public Response<PageModel<SessionMessageDTO>> pageMsgList(long spaceId, long agentId, long sessionId,
                                                             int offset, int pagesize) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return Response.ofFail("会话不存在");
        }
        Agent agent = agentMapper.load(session.getAgentId());
        if (agent == null || agent.getSpaceId() != spaceId || (agentId > 0 && agent.getId() != agentId)) {
            return Response.ofFail("会话不存在");
        }
        PageModel<SessionMessageDTO> pageModel = new PageModel<>();
        List<SessionMessageDTO> pageList = sessionMessageMapper.pageBySessionId(sessionId, offset, pagesize);
        // 时间正序分页：查询与页面展示均按 id 正序（从早到晚）
        if (CollectionTool.isNotEmpty(pageList)) {
            attachEvents(pageList);
        }
        pageModel.setData(pageList != null ? pageList : new ArrayList<>());
        pageModel.setTotal(sessionMessageMapper.countBySessionId(sessionId));
        return Response.ofSuccess(pageModel);
    }

    /**
     * 为消息批量附加事件（按消息ID分组）
     */
    private void attachEvents(List<SessionMessageDTO> messages) {
        List<Long> messageIds = new ArrayList<>();
        for (SessionMessageDTO message : messages) {
            messageIds.add(message.getId());
        }
        List<SessionEvent> events = sessionEventMapper.listByMessageIds(messageIds);
        if (CollectionTool.isEmpty(events)) {
            return;
        }
        Map<Long, List<SessionEventDTO>> grouped = new HashMap<>();
        for (SessionEvent event : events) {
            grouped.computeIfAbsent(event.getMessageId(), key -> new ArrayList<>()).add(SessionAdaptor.adapt(event));
        }
        for (SessionMessageDTO message : messages) {
            message.setEvents(grouped.getOrDefault(message.getId(), new ArrayList<>()));
        }
    }

    // ==================== 运行时支撑（chat 模块调用） ====================

    /**
     * 校验并返回归属于该 Agent 的会话，不满足抛 IllegalArgumentException
     */
    @Override
    public Session load(long sessionId) {
        return sessionMapper.load(sessionId);
    }

    @Override
    public void ensureMetrics(long sessionId) {
        sessionStateTool.ensure(sessionId);
    }

    public Session require(long agentId, long sessionId) {
        Session session = sessionMapper.load(sessionId);
        if (session == null || session.getAgentId() != agentId) {
            throw new IllegalArgumentException("会话不存在");
        }
        return session;
    }

    /**
     * 开启一轮对话：首条消息自动生成标题 → 落库用户消息与助手占位 → 会话置 running
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public long openRound(Session session, String content, List<SessionAttachmentDTO> attachments) {
        long sessionId = session.getId();
        // 首条消息自动生成会话标题：正文优先，仅有附件时取首个文件名
        if (sessionMessageMapper.countBySessionId(sessionId) == 0
                && (StringTool.isBlank(session.getTitle()) || "新对话".equals(session.getTitle()))) {
            String titleSource = StringTool.isNotBlank(content)
                    ? content.trim()
                    : (CollectionTool.isNotEmpty(attachments) ? attachments.get(0).getName() : "新对话");
            sessionMapper.updateTitle(sessionId, titleSource.length() > 50 ? titleSource.substring(0, 47) + "..." : titleSource);
        }
        Date now = new Date();

        // 用户消息：落库即完成
        SessionMessage userMsg = new SessionMessage();
        userMsg.setSessionId(sessionId);
        userMsg.setParentMessageId(0);
        userMsg.setRole(SessionConstant.ROLE_USER);
        userMsg.setStatus(SessionMessageStatusEnum.COMPLETED.getCode());
        userMsg.setContent(content == null ? "" : content);
        userMsg.setAttachmentsJson(SessionAttachmentAdaptor.format(attachments));
        userMsg.setStartedAt(now);
        userMsg.setEndedAt(now);
        sessionMessageMapper.insert(userMsg);

        // 助手占位：running，其ID即结果流标识，刷新页面后据此续传
        SessionMessage assistantMsg = new SessionMessage();
        assistantMsg.setSessionId(sessionId);
        assistantMsg.setParentMessageId(userMsg.getId());
        assistantMsg.setRole(SessionConstant.ROLE_ASSISTANT);
        assistantMsg.setStatus(SessionMessageStatusEnum.RUNNING.getCode());
        assistantMsg.setContent("");
        assistantMsg.setStartedAt(now);
        sessionMessageMapper.insert(assistantMsg);

        // 会话状态与轮次
        sessionMapper.updateStatus(sessionId, SessionStatusEnum.RUNNING.getCode());
        sessionStateTool.applyTurnCount(sessionId);
        sessionMapper.touch(sessionId);
        return assistantMsg.getId();
    }

    /**
     * 回填助手消息为失败态（发起生成失败时兜底，避免占位永远停留在生成中）
     */
    @Override
    public void fail(long msgId, long sessionId) {
        sessionEventTool.finishByMessageIds(List.of(msgId), SessionEventStatusEnum.ABORTED.getCode());
        long eventId = sessionEventTool.appendError(sessionId, msgId, 0, I18nUtil.getString("chat_failed_notice"));
        sessionStateTool.applyWatermark(sessionId, eventId);
        sessionMessageMapper.updateAssistant(msgId, "", "生成失败",
                SessionMessageStatusEnum.ERROR.getCode(), new Date());
        sessionStateTool.settle(sessionId, SessionStatusEnum.FAILED);
    }

    /**
     * 按 Agent ID 批量清理会话、消息与事件（Agent 删除时同步级联）
     */
    @Override
    public void purgeByAgentIds(List<Long> agentIds) {
        if (CollectionTool.isEmpty(agentIds)) {
            return;
        }
        for (Long agentId : agentIds) {
            if (agentId == null || agentId <= 0) {
                continue;
            }
            sessionEventMapper.deleteByAgentId(agentId);
            sessionMessageMapper.deleteByAgentId(agentId);
            sessionMapper.deleteByAgentId(agentId);
        }
    }

}
