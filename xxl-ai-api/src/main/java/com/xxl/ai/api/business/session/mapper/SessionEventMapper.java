package com.xxl.ai.api.business.session.mapper;

import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.Date;
import java.util.List;

/**
 * 会话事件 Mapper
 *
 * @author xxl-ai 2026-12-06
 */
@Mapper
public interface SessionEventMapper {

    int insert(SessionEvent event);

    /** 模型步骤结束回填 */
    int updateModel(@Param("id") long id,
                    @Param("content") String content,
                    @Param("llmData") String llmData,
                    @Param("tokenData") String tokenData,
                    @Param("durationMs") long durationMs,
                    @Param("status") String status,
                    @Param("endedAt") Date endedAt);

    /** 模型步骤生成中快照（不改状态） */
    int updateSnapshot(@Param("id") long id,
                       @Param("content") String content,
                       @Param("llmData") String llmData);

    /** 工具调用结束回填 */
    int updateTool(@Param("id") long id,
                   @Param("toolData") String toolData,
                   @Param("durationMs") long durationMs,
                   @Param("status") String status,
                   @Param("endedAt") Date endedAt);

    /** 会话结算：把仍处于 running 的事件收敛到终态 */
    int finishBySession(@Param("sessionId") long sessionId,
                        @Param("status") String status,
                        @Param("endedAt") Date endedAt);

    /** 按消息批量收敛 running 事件 */
    int finishByMessageIds(@Param("messageIds") List<Long> messageIds,
                           @Param("status") String status,
                           @Param("endedAt") Date endedAt);

    /** 启动结算：把所有仍处于 running 的事件收敛到终态 */
    int finishRunning(@Param("status") String status, @Param("endedAt") Date endedAt);

    SessionEvent load(@Param("id") long id);

    List<SessionEvent> listBySessionId(@Param("sessionId") long sessionId);

    /** 按消息批量查询事件（管理端分页 / C 端刷新） */
    List<SessionEvent> listByMessageIds(@Param("messageIds") List<Long> messageIds);

    /** 会话内最大事件 ID（指标水位） */
    Long maxIdBySessionId(@Param("sessionId") long sessionId);

    /** 会话内指定类型事件数（指标重建校验） */
    int countBySessionIdAndType(@Param("sessionId") long sessionId, @Param("eventType") String eventType);

    int deleteBySessionId(@Param("sessionId") long sessionId);

    int deleteByMessageIds(@Param("messageIds") List<Long> messageIds);

    /** 按 Agent ID 删除事件（Agent 删除时级联清理） */
    int deleteByAgentId(@Param("agentId") long agentId);

}
