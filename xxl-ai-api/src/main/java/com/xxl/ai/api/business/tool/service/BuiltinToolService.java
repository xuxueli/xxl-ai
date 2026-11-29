package com.xxl.ai.api.business.tool.service;

import com.xxl.ai.api.business.tool.model.dto.BuiltinToolDTO;

import java.util.List;

/**
 * 内置工具 Service：只读查询运行时内置工具目录
 *
 * @author xxl-ai 2026-11-29
 */
public interface BuiltinToolService {

    /**
     * 查询内置工具目录
     */
    List<BuiltinToolDTO> catalog();

}
