package com.xxl.ai.api.business.session.service;

import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.ai.api.business.session.model.dto.SessionDTO;
import com.xxl.ai.api.business.session.model.dto.SessionEventDTO;
import com.xxl.ai.api.business.session.model.dto.SessionMessageDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.vo.SessionConversation;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;

import java.util.List;

/**
 * 会话 Service
 *
 * 1、公开访问（免管理端登录态，按 uuid + visitorId 隔离会话）：创建/列表/改名/删除、消息与事件；
 * 2、管理端（按业务空间隔离，支持按 Agent 过滤）：会话分页列表、消息与事件明细；
 * 3、运行时支撑（供 chat 模块流式对话调用）：会话校验、开启一轮对话、按 Agent 级联清理。
 *
 * @author xxl-ai 2026-09-05
 */
public interface SessionService {

    // ==================== 公开访问 ====================

    /**
     * 创建会话（先校验 Agent 可用）
     */
    Response<Session> create(String uuid, String visitorId, String title);

    /**
     * 创建定时任务会话（标题取任务名，写入触发来源与任务ID）
     */
    Response<Session> createScheduled(long agentId, String visitorId, String title, long scheduleTaskId);

    /**
     * 会话列表（按访客隔离）
     */
    Response<List<Session>> list(String uuid, String visitorId);

    /**
     * 修改会话标题（最长50个字符）
     */
    Response<String> rename(long sessionId, String title);

    /**
     * 删除会话（连带消息与事件）
     */
    Response<String> delete(long sessionId);

    /**
     * 会话消息与事件（公开访问，按会话ID）
     */
    Response<SessionConversation> conversation(long sessionId);

    /**
     * 指定消息的执行事件（公开访问，展开会话过程时按需加载）
     */
    Response<List<SessionEvent>> messageEvents(long sessionId, long messageId);

    /**
     * 删除单条消息（公开访问）：删除用户提问时连带其后的助手回复
     */
    Response<String> deleteMsg(long sessionId, List<Long> ids);

    // ==================== 管理端 ====================

    /**
     * 分页查询空间内会话列表（可按 Agent、标题、访客ID 过滤）
     */
    PageModel<SessionDTO> pageList(long spaceId, long agentId, int offset, int pagesize, String title, String visitorId);

    /**
     * 加载会话详情（管理端，按空间校验归属）
     */
    Response<SessionDTO> loadDetail(long spaceId, long id);

    /**
     * 分页查询会话消息明细（只返回消息正文，执行事件展开时按需加载；校验会话归属当前空间与 Agent）
     */
    Response<PageModel<SessionMessageDTO>> pageMsgList(long spaceId, long agentId, long sessionId, int offset, int pagesize);

    /**
     * 指定消息的执行事件（管理端，校验空间与 Agent 归属）
     */
    Response<List<SessionEventDTO>> messageEvents(long spaceId, long agentId, long sessionId, long messageId);

    /**
     * 批量删除会话（连带消息与事件，校验归属当前空间）
     */
    Response<String> delete(long spaceId, List<Long> ids);

    // ==================== 运行时支撑（chat 模块调用） ====================

    /**
     * 按主键加载会话（公开观测使用，含指标与上下文快照）
     */
    Session load(long sessionId);

    /**
     * 校正会话指标水位；读取观测详情前调用，避免模型/工具事件乱序导致统计缺失
     */
    void ensureMetrics(long sessionId);

    /**
     * 校验并返回归属于该 Agent 的会话，不满足抛 IllegalArgumentException
     */
    Session require(long agentId, long sessionId);

    /**
     * 开启一轮对话：落库用户消息与助手占位 → 会话置 running
     *
     * @param session 已校验归属的会话
     * @param content 用户提问内容（可为空，仅发送附件时）
     * @param attachments 已校验的用户附件
     * @return 助手消息 ID（结果流标识）
     */
    long openRound(Session session, String content, List<SessionAttachmentDTO> attachments);

    /**
     * 开启一轮对话（可保留会话既有标题，供定时任务保持任务名）
     */
    long openRound(Session session, String content, List<SessionAttachmentDTO> attachments, boolean keepTitle);

    /**
     * 回填助手消息为失败态（发起生成失败时兜底，避免占位永远停留在生成中）
     */
    void fail(long msgId, long sessionId);

    /**
     * 按 Agent ID 批量清理会话、消息与事件（Agent 删除时同步级联）
     */
    void purgeByAgentIds(List<Long> agentIds);

}
