package com.xxl.ai.api.business.session.model.vo;

import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;

import java.util.List;

/**
 * 会话消息与事件（C 端刷新 / 管理端明细共用）
 *
 * @author xxl-ai 2026-12-06
 */
public record SessionConversation(List<SessionMessage> messages, List<SessionEvent> events) {
}
