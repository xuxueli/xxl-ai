package com.xxl.ai.api.business.session.model.vo;

import com.xxl.ai.api.business.session.model.entity.SessionMessage;

import java.util.List;

/**
 * 会话正文消息（C 端刷新 / 管理端明细共用；执行事件展开时按消息按需加载）
 *
 * @author xxl-ai 2026-12-06
 */
public record SessionConversation(List<SessionMessage> messages) {
}
