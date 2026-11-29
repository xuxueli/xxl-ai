package com.xxl.ai.api.business.tool.controller;

import com.xxl.ai.api.business.tool.model.dto.BuiltinToolDTO;
import com.xxl.ai.api.business.tool.service.BuiltinToolService;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 内置工具 Controller：扩展中心「内置工具」只读目录
 *
 * @author xxl-ai 2026-11-29
 */
@RestController
@RequestMapping("/tool")
public class BuiltinToolController {

    @Resource
    private BuiltinToolService builtinToolService;

    /**
     * 查询内置工具目录
     */
    @RequestMapping("/catalog")
    @XxlSso(permission = "tool:default")
    public Response<List<BuiltinToolDTO>> catalog() {
        return Response.ofSuccess(builtinToolService.catalog());
    }

}
