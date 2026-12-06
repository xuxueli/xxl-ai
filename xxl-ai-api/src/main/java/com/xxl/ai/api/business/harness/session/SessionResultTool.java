package com.xxl.ai.api.business.harness.session;

import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.Date;

/**
 * 会话消息结果回写（harness session）
 *
 * 只负责助手消息的正文快照与终态回填；执行过程由 SessionEventTool 落事件，
 * 会话状态与指标由 SessionStateTool 维护。
 *
 * @author xxl-ai 2026-11-29
 */
@Component
public class SessionResultTool {

    private static final Logger logger = LoggerFactory.getLogger(SessionResultTool.class);

    /** 人工终止提示文案 key */
    private static final String TERMINATED_NOTICE_KEY = "chat_terminated_notice";
    /** 传输中断提示文案 key */
    private static final String TRUNCATED_NOTICE_KEY = "chat_truncated_notice";
    /** 生成失败提示文案 key */
    private static final String FAILED_NOTICE_KEY = "chat_failed_notice";

    @Resource
    private SessionMessageMapper sessionMessageMapper;

    /**
     * 回填助手消息终态（内容、失败原因、状态、结束时间）
     */
    public void save(long msgId, String content, String error, String status, Date endedAt) {
        sessionMessageMapper.updateAssistant(msgId, content == null ? "" : content,
                StringTool.isBlank(error) ? null : error, status,
                endedAt == null ? new Date() : endedAt);
    }

    /**
     * 生成中正文快照：回写已生成内容（不改状态），进程异常退出后仍可恢复
     */
    public void snapshot(long msgId, String content) {
        try {
            sessionMessageMapper.updateSnapshot(msgId, content == null ? "" : content);
        } catch (Exception e) {
            logger.warn("助手消息快照回写失败, msgId={}, err={}", msgId, e.getMessage());
        }
    }

    /**
     * 人工终止提示文案
     */
    public String terminatedNotice() {
        return I18nUtil.getString(TERMINATED_NOTICE_KEY);
    }

    /**
     * 传输中断提示文案（已产生正文但未收到结束原因的截断轮次）
     */
    public String truncatedNotice() {
        return I18nUtil.getString(TRUNCATED_NOTICE_KEY);
    }

    /**
     * 生成失败提示文案（附失败原因）
     */
    public String failedNotice(String errorMsg) {
        String notice = I18nUtil.getString(FAILED_NOTICE_KEY);
        return StringTool.isNotBlank(errorMsg) ? notice + "：" + errorMsg : notice;
    }

}
