package com.xxl.ai.api.business.session.mapper;

import com.xxl.ai.api.business.session.model.dto.SessionMessageDTO;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

/**
 * 会话消息 Mapper
 *
 * @author xxl-ai 2026-09-05
 */
@Mapper
public interface SessionMessageMapper {

    int insert(SessionMessage message);

    /** 按主键查询消息 */
    SessionMessage load(@Param("id") long id);

    /** 回填助手消息终态（内容、错误、状态、结束时间） */
    int updateAssistant(@Param("id") long id,
                        @Param("content") String content,
                        @Param("error") String error,
                        @Param("status") String status,
                        @Param("endedAt") java.util.Date endedAt);

    /** 生成中正文快照（不改状态，用于进程异常后的恢复） */
    int updateSnapshot(@Param("id") long id, @Param("content") String content);

    /** 仅置消息状态（不改正文） */
    int updateStatus(@Param("id") long id, @Param("status") String status, @Param("endedAt") java.util.Date endedAt);

    /** 统计运行中消息是否已超过任务超时阈值（时间比较在 DB 内完成） */
    int countStale(@Param("id") long id, @Param("timeoutSeconds") long timeoutSeconds);

    /** 超时收尾：仅当消息仍为 running 且已超时时置为 error */
    int markTimeoutIfStale(@Param("id") long id, @Param("error") String error, @Param("timeoutSeconds") long timeoutSeconds);

    /** 按会话分批删除消息（单批最多 limit 行） */
    int deleteBySessionId(@Param("sessionId") long sessionId, @Param("limit") int limit);

    /** 按消息 ID 删除指定会话内的消息 */
    int deleteByIds(@Param("sessionId") long sessionId, @Param("ids") List<Long> ids);

    /** 删除指定用户消息下的助手回复 */
    int deleteByParentMessageId(@Param("sessionId") long sessionId, @Param("parentMessageId") long parentMessageId);

    /** 统计会话消息数 */
    int countBySessionId(@Param("sessionId") long sessionId);

    /** 统计指定状态的消息数（会话状态结算） */
    int countBySessionIdAndStatus(@Param("sessionId") long sessionId, @Param("status") String status);

    /** 统计用户消息数（turns 重建） */
    int countUserBySessionId(@Param("sessionId") long sessionId);

    List<SessionMessage> listBySessionId(@Param("sessionId") long sessionId);

    /** 查询会话最新一条消息（定时任务结算失败原因） */
    SessionMessage loadLatestBySessionId(@Param("sessionId") long sessionId);

    /** 管理端：分页查询会话消息（按 id 正序取页，从早到晚） */
    List<SessionMessageDTO> pageBySessionId(@Param("sessionId") long sessionId,
                                            @Param("offset") int offset,
                                            @Param("pagesize") int pagesize);

    /** 取指定消息之前最近的 limit 条消息（按 id 倒序，最新在前），用于构建模型上下文、控制长度 */
    List<SessionMessage> listRecentBySessionId(@Param("sessionId") long sessionId,
                                               @Param("beforeId") long beforeId,
                                               @Param("limit") int limit);

    /** 记忆归档：查询 Agent×访客 最新已完成消息ID（无消息返回 null） */
    Long maxIdByAgentVisitor(@Param("agentId") long agentId, @Param("visitorId") String visitorId);

    /** 记忆归档：查询 Agent×访客 消息ID大于 afterId 的已完成消息（全部，按时间正序） */
    List<SessionMessage> listByAgentVisitorAfterId(@Param("agentId") long agentId,
                                                   @Param("visitorId") String visitorId,
                                                   @Param("afterId") long afterId);

    /** 首页：每日会话消息量趋势 [{date, count}] */
    List<Map<String, Object>> trendList(@Param("days") int days);

    /** 首页：各 Agent 会话消息量占比 [{name, value}]（按消息量倒序） */
    List<Map<String, Object>> agentShare(@Param("days") int days);

    /** 首页：每日会话消息量趋势（近 days 天，按当前空间隔离） */
    List<Map<String, Object>> trendListBySpace(@Param("spaceId") long spaceId, @Param("days") int days);

    /** 首页：各 Agent 会话消息量占比（近 days 天，按当前空间隔离） */
    List<Map<String, Object>> agentShareBySpace(@Param("spaceId") long spaceId, @Param("days") int days);

}
