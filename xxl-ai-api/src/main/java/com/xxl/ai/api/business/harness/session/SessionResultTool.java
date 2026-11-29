package com.xxl.ai.api.business.harness.session;

import com.xxl.ai.api.business.harness.model.LlmChatTool;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMsgMapper;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

    private static final Logger logger = LoggerFactory.getLogger(SessionResultTool.class);

    /** 人工终止提示文案 key（追加到被终止回复正文末尾） */
    private static final String TERMINATED_NOTICE_KEY = "chat_terminated_notice";
    /** 生成失败提示文案 key（追加到失败回复正文末尾） */
    private static final String FAILED_NOTICE_KEY = "chat_failed_notice";

    @Resource
    private SessionMsgMapper sessionMsgMapper;
    @Resource
    private SessionMapper sessionMapper;

    /**
     * 回填助手消息（占位记录）内容、思考过程、执行过程片段、用量、步数与生成状态，并刷新对话活跃时间
     */
    public void save(long msgId, long sessionId, String parts, LlmChatTool.ChatText chatText, int status) {
        String content = chatText == null || chatText.getContent() == null ? "" : chatText.getContent();
        String reasoning = chatText != null && StringTool.isNotBlank(chatText.getThinking()) ? chatText.getThinking() : null;
        String usage = chatText == null ? null : chatText.getUsage();
        int steps = chatText == null ? 0 : chatText.getSteps();
        sessionMsgMapper.updateAssistant(msgId, content, reasoning, parts, usage, steps, status);
        sessionMapper.touch(sessionId);
    }

    /**
     * 生成中快照回写：把已产生的正文、思考与执行过程片段落库（不改状态）
     *
     * 关键节点（工具执行结束）调用，生成进程异常退出时仍可从数据库恢复已执行过程；
     * 回写失败只记录日志，不影响本轮生成。
     */
    public void snapshot(long msgId, String content, String reasoning, String parts) {
        try {
            sessionMsgMapper.updateAssistantSnapshot(msgId,
                    content == null ? "" : content,
                    StringTool.isNotBlank(reasoning) ? reasoning : null,
                    parts);
        } catch (Exception e) {
            logger.warn("助手消息快照回写失败, msgId={}, err={}", msgId, e.getMessage());
        }
    }

    /**
     * 追加人工终止记录到正文末尾（保留本轮用量/步数/截断标记）
     */
    public LlmChatTool.ChatText terminated(LlmChatTool.ChatText chatText) {
        if (chatText == null) {
            chatText = new LlmChatTool.ChatText("", "");
        }
        return new LlmChatTool.ChatText(
                (chatText.getContent() == null ? "" : chatText.getContent()) + "\n\n> " + I18nUtil.getString(TERMINATED_NOTICE_KEY),
                chatText.getThinking(), chatText.isTruncated(), chatText.getUsage(), chatText.getSteps());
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
