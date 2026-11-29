package com.xxl.ai.api.business.chat.controller;

import com.xxl.ai.api.business.session.service.VisitorService;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 访客 Controller（C端公开）：服务端签发访客标识，前端获取后自行持久化并随请求携带
 *
 * @author xxl-ai 2026-11-29
 */
@RestController
@RequestMapping("/chat/visitor")
public class VisitorController {

    @Resource
    private VisitorService visitorService;

    /**
     * 签发访客标识（公开）
     */
    @RequestMapping("/create")
    @XxlSso(login = false)
    public Response<String> create() {
        return Response.ofSuccess(visitorService.create());
    }

}
