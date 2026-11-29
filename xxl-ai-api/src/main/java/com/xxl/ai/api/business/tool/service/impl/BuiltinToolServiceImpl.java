package com.xxl.ai.api.business.tool.service.impl;

import com.xxl.ai.api.business.harness.tool.BuiltinToolCatalog;
import com.xxl.ai.api.business.tool.model.dto.BuiltinToolDTO;
import com.xxl.ai.api.business.tool.service.BuiltinToolService;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * 内置工具 Service 实现
 *
 * 目录数据来自 harness 的 {@link BuiltinToolCatalog}，本层只做展示结构转换。
 *
 * @author xxl-ai 2026-11-29
 */
@Service
public class BuiltinToolServiceImpl implements BuiltinToolService {

    /**
     * 查询内置工具目录
     */
    @Override
    public List<BuiltinToolDTO> catalog() {
        List<BuiltinToolDTO> result = new ArrayList<>();
        for (BuiltinToolCatalog.Tool tool : BuiltinToolCatalog.list()) {
            BuiltinToolDTO dto = new BuiltinToolDTO();
            dto.setName(tool.name());
            dto.setCategory(tool.category());
            dto.setReadOnly(tool.readOnly());
            result.add(dto);
        }
        return result;
    }

}
