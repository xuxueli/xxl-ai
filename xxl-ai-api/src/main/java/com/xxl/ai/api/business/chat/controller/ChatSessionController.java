package com.xxl.ai.api.business.chat.controller;

import com.xxl.ai.api.business.chat.model.adaptor.ChatSessionAdaptor;
import com.xxl.ai.api.business.chat.model.dto.ChatSessionDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatSessionEventDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatSessionMessageDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.vo.SessionConversation;
import com.xxl.ai.api.business.session.service.SessionService;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 对话会话公开访问 Controller（C端）：免管理端登录态，按访问 URL（UUID）直接访问
 *
 * 承载公开对话页的会话元数据操作（创建/列表/改名/删除、消息列表）；会话数据与校验经 session 模块的
 * SessionService，会话流式对话（发送/续传）由 ChatController 承载。
 *
 * @author xxl-ai 2026-09-05
 */
@RestController
@RequestMapping("/chat/session")
public class ChatSessionController {

    @Resource
    private SessionService sessionService;

    /**
     * 创建对话（公开）
     */
    @RequestMapping("/create")
    @XxlSso(login = false)
    public Response<ChatSessionDTO> create(@RequestParam("uuid") String uuid,
                                           @RequestParam("visitorId") String visitorId,
                                           String title) {
        Response<Session> response = sessionService.create(uuid, visitorId, title);
        if (!response.isSuccess()) {
            return Response.ofFail(response.getMsg());
        }
        return Response.ofSuccess(ChatSessionAdaptor.adapt(response.getData()));
    }

    /**
     * 对话列表（公开，按访客隔离）
     */
    @RequestMapping("/list")
    @XxlSso(login = false)
    public Response<List<ChatSessionDTO>> list(@RequestParam("uuid") String uuid,
                                               @RequestParam("visitorId") String visitorId) {
        Response<List<Session>> response = sessionService.list(uuid, visitorId);
        if (!response.isSuccess()) {
            return Response.ofFail(response.getMsg());
        }
        return Response.ofSuccess(ChatSessionAdaptor.adaptSessions(response.getData()));
    }

    /**
     * 修改对话标题（公开）
     */
    @RequestMapping("/rename")
    @XxlSso(login = false)
    public Response<String> rename(@RequestParam("sessionId") long sessionId,
                                   @RequestParam("title") String title) {
        return sessionService.rename(sessionId, title);
    }

    /**
     * 删除对话（公开）
     */
    @RequestMapping("/delete")
    @XxlSso(login = false)
    public Response<String> delete(@RequestParam("sessionId") long sessionId) {
        return sessionService.delete(sessionId);
    }

    /**
     * 会话详情（公开观测）：返回指标与上下文快照
     */
    @RequestMapping("/detail")
    @XxlSso(login = false)
    public Response<ChatSessionDTO> detail(@RequestParam("sessionId") long sessionId,
                                           jakarta.servlet.http.HttpServletResponse response) {
        // 会话观测按 3s 轮询：禁用浏览器 / 代理缓存，保证每次读取最新快照
        response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        response.setHeader("Pragma", "no-cache");
        sessionService.ensureMetrics(sessionId);
        Session session = sessionService.load(sessionId);
        if (session == null) {
            return Response.ofFail(I18nUtil.getString("chat_error_session_missing"));
        }
        return Response.ofSuccess(ChatSessionAdaptor.adapt(session));
    }

    /**
     * 消息列表（公开）
     */
    @RequestMapping("/msgList")
    @XxlSso(login = false)
    public Response<List<ChatSessionMessageDTO>> msgList(@RequestParam("sessionId") long sessionId) {
        Response<SessionConversation> response = sessionService.conversation(sessionId);
        if (!response.isSuccess()) {
            return Response.ofFail(response.getMsg());
        }
        return Response.ofSuccess(ChatSessionAdaptor.adaptConversation(response.getData()));
    }

    /**
     * 单条消息的执行事件（公开，展开会话过程时按需加载）
     */
    @RequestMapping("/msgEvents")
    @XxlSso(login = false)
    public Response<List<ChatSessionEventDTO>> msgEvents(@RequestParam("sessionId") long sessionId,
                                                         @RequestParam("messageId") long messageId) {
        Response<List<SessionEvent>> response = sessionService.messageEvents(sessionId, messageId);
        if (!response.isSuccess()) {
            return Response.ofFail(response.getMsg());
        }
        return Response.ofSuccess(ChatSessionAdaptor.adaptEvents(response.getData()));
    }

    /**
     * 删除消息（公开）：删除用户提问时附带删除其后的助手回复
     */
    @RequestMapping("/msgDelete")
    @XxlSso(login = false)
    public Response<String> msgDelete(@RequestParam("sessionId") long sessionId,
                                      @RequestBody List<Long> ids) {
        return sessionService.deleteMsg(sessionId, ids);
    }

}
