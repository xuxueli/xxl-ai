package com.xxl.ai.api.business.session.service;

/**
 * 访客 Service（访客标识签发与登记）
 *
 * @author xxl-ai 2026-11-29
 */
public interface VisitorService {

    /**
     * 签发访客标识：服务端生成全局唯一 UUID 并登记
     *
     * @return 访客标识（32 位 UUID，去中划线）
     */
    String create();

    /**
     * 登记访客（已存在则忽略，保留首次访问时间）
     *
     * @param visitorId 访客标识
     */
    void register(String visitorId);

}
