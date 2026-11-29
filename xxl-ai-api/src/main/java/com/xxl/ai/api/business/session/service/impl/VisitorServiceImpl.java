package com.xxl.ai.api.business.session.service.impl;

import com.xxl.ai.api.business.session.mapper.VisitorMapper;
import com.xxl.ai.api.business.session.service.VisitorService;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.id.UUIDTool;
import jakarta.annotation.Resource;
import org.springframework.stereotype.Service;

/**
 * 访客 Service 实现
 *
 * 访客标识由服务端签发（UUID v4 去中划线），前端获取后自行持久化并随请求携带。
 *
 * @author xxl-ai 2026-11-29
 */
@Service
public class VisitorServiceImpl implements VisitorService {

    @Resource
    private VisitorMapper visitorMapper;

    /**
     * 签发访客标识：服务端生成全局唯一 UUID 并登记
     */
    @Override
    public String create() {
        String visitorId = UUIDTool.getSimpleUUID();
        visitorMapper.insertIgnore(visitorId);
        return visitorId;
    }

    /**
     * 登记访客（已存在则忽略，保留首次访问时间）
     */
    @Override
    public void register(String visitorId) {
        if (StringTool.isNotBlank(visitorId)) {
            visitorMapper.insertIgnore(visitorId);
        }
    }

}
