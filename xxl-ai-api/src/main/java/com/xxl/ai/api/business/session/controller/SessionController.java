package com.xxl.ai.api.business.session.controller;

import com.xxl.ai.api.business.session.model.dto.SessionDTO;
import com.xxl.ai.api.business.session.model.dto.SessionEventDTO;
import com.xxl.ai.api.business.session.model.dto.SessionMessageDTO;
import com.xxl.ai.api.business.session.service.SessionService;
import com.xxl.ai.api.business.space.model.SpaceContext;
import com.xxl.ai.api.business.space.service.SpaceService;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 对话 Controller（B端管理）：按业务空间查看访客对话列表与消息明细（对话管理菜单）
 *
 * C端（免登录）的公开对话入口见 chat 模块的 ChatController / ChatSessionController。
 *
 * @author xxl-ai 2026-09-19
 */
@RestController
@RequestMapping("/session")
public class SessionController {

    @Resource
    private SessionService sessionService;
    @Resource
    private SpaceService spaceService;

    /**
     * 分页查询空间内对话列表（可按 Agent、标题、访客ID 模糊查询）
     */
    @RequestMapping("/pageList")
    @XxlSso(permission = "session:default")
    public Response<PageModel<SessionDTO>> pageList(HttpServletRequest request,
                                                    @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                    @RequestParam(required = false, defaultValue = "0") long agentId,
                                                    @RequestParam(required = false, defaultValue = "0") int offset,
                                                    @RequestParam(required = false, defaultValue = "10") int pagesize,
                                                    String title,
                                                    String visitorId) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        PageModel<SessionDTO> pageModel = sessionService.pageList(spaceResp.getData().getSpaceId(), agentId, offset, pagesize, title, visitorId);
        return Response.ofSuccess(pageModel);
    }

    /**
     * 加载会话详情（按空间校验归属）
     */
    @RequestMapping("/load")
    @XxlSso(permission = "session:default")
    public Response<SessionDTO> load(HttpServletRequest request,
                                     @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                     @RequestParam("id") long id) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return sessionService.loadDetail(spaceResp.getData().getSpaceId(), id);
    }

    /**
     * 分页查询对话消息明细（校验空间与 Agent 归属）
     */
    @RequestMapping("/msgList")
    @XxlSso(permission = "session:default")
    public Response<PageModel<SessionMessageDTO>> msgList(HttpServletRequest request,
                                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                   @RequestParam(required = false, defaultValue = "0") long agentId,
                                                   @RequestParam("sessionId") long sessionId,
                                                   @RequestParam(required = false, defaultValue = "0") int offset,
                                                   @RequestParam(required = false, defaultValue = "10") int pagesize) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return sessionService.pageMsgList(spaceResp.getData().getSpaceId(), agentId, sessionId, offset, pagesize);
    }

    /**
     * 单条消息的执行事件（管理端，展开会话过程时按需加载）
     */
    @RequestMapping("/msgEvents")
    @XxlSso(permission = "session:default")
    public Response<List<SessionEventDTO>> msgEvents(HttpServletRequest request,
                                                     @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                     @RequestParam(required = false, defaultValue = "0") long agentId,
                                                     @RequestParam("sessionId") long sessionId,
                                                     @RequestParam("messageId") long messageId) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return sessionService.messageEvents(spaceResp.getData().getSpaceId(), agentId, sessionId, messageId);
    }

    /**
     * 批量删除会话（连带消息与事件）
     */
    @RequestMapping("/delete")
    @XxlSso(permission = "session:default")
    public Response<String> delete(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestBody List<Long> ids) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return sessionService.delete(spaceResp.getData().getSpaceId(), ids);
    }

}
