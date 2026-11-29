package com.xxl.ai.api.business.harness.session;

import com.xxl.ai.api.business.harness.model.LlmChatTool;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMsgMapper;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.springframework.stereotype.Component;

/**
 * 会话结果回写（harness session）
 *
 * 负责一轮生成结束后的助手消息回填与终态文案拼接：
 *  - 回填正文、思考过程与状态，并刷新对话活跃时间
 *  - 人工终止 / 生成失败时追加提示文案，保证消息正文非空
 *
 * @author xxl-ai 2026-11-29
 */
@Component
public class SessionResultTool {

    /** 人工终止提示文案 key（追加到被终止回复正文末尾） */
    private static final String TERMINATED_NOTICE_KEY = "chat_terminated_notice";
    /** 生成失败提示文案 key（追加到失败回复正文末尾） */
    private static final String FAILED_NOTICE_KEY = "chat_failed_notice";

    @Resource
    private SessionMsgMapper sessionMsgMapper;
    @Resource
    private SessionMapper sessionMapper;

    /**
     * 回填助手消息（占位记录）内容、思考过程与生成状态，并刷新对话活跃时间
     */
    public void save(long msgId, long sessionId, LlmChatTool.ChatText chatText, int status) {
        String content = chatText == null || chatText.getContent() == null ? "" : chatText.getContent();
        String reasoning = chatText != null && StringTool.isNotBlank(chatText.getThinking()) ? chatText.getThinking() : null;
        sessionMsgMapper.updateAssistant(msgId, content, reasoning, status);
        sessionMapper.touch(sessionId);
    }

    /**
     * 追加人工终止记录到正文末尾（文案取自后端 i18n）
     */
    public LlmChatTool.ChatText terminated(String content, String thinking) {
        return new LlmChatTool.ChatText(
                (content == null ? "" : content) + "\n\n> " + I18nUtil.getString(TERMINATED_NOTICE_KEY), thinking);
    }

    /**
     * 追加生成失败记录到正文末尾（文案取自后端 i18n，附失败原因）
     */
    public LlmChatTool.ChatText failed(String content, String thinking, String errorMsg) {
        String notice = I18nUtil.getString(FAILED_NOTICE_KEY);
        String suffix = StringTool.isNotBlank(errorMsg) ? "：" + errorMsg : "";
        return new LlmChatTool.ChatText(
                (content == null ? "" : content) + "\n\n> " + notice + suffix, thinking);
    }

}
