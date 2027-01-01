package com.xxl.ai.api.business.schedule.mapper;

import com.xxl.ai.api.business.schedule.model.dto.ScheduledLogDTO;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledLog;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.Date;
import java.util.List;

/**
 * 定时任务运行日志 Mapper
 *
 * @author xxl-ai 2026-01-01
 */
@Mapper
public interface ScheduledLogMapper {

    /**
     * 新增运行日志
     */
    int insert(ScheduledLog log);

    /**
     * 判断同一任务同一计划时刻是否已有日志（幂等去重）
     */
    int hasLog(@Param("taskId") long taskId, @Param("triggerSlotAt") Date triggerSlotAt);

    /**
     * 收尾运行中日志的状态与错误信息
     */
    int finish(@Param("id") long id,
               @Param("handleStatus") String handleStatus,
               @Param("handleError") String handleError);

    /**
     * 查询全部运行中日志供日志巡检
     */
    List<ScheduledLog> listRunning();

    /**
     * 按会话ID查询运行中日志，供会话结束后即时回填
     */
    List<ScheduledLog> listRunningBySessionId(@Param("sessionId") long sessionId);

    /**
     * 管理端分页查询日志（按 Agent 所属空间过滤）
     */
    List<ScheduledLogDTO> pageList(@Param("spaceId") long spaceId,
                                   @Param("taskId") long taskId,
                                   @Param("agentId") long agentId,
                                   @Param("visitorId") String visitorId,
                                   @Param("startTime") String startTime,
                                   @Param("endTime") String endTime,
                                   @Param("offset") int offset,
                                   @Param("pagesize") int pagesize);

    /**
     * 管理端日志总数
     */
    int pageListCount(@Param("spaceId") long spaceId,
                      @Param("taskId") long taskId,
                      @Param("agentId") long agentId,
                      @Param("visitorId") String visitorId,
                      @Param("startTime") String startTime,
                      @Param("endTime") String endTime);

    /**
     * 用户端分页查询日志（按 Agent + 访客隔离）
     */
    List<ScheduledLogDTO> publicPageList(@Param("agentId") long agentId,
                                         @Param("visitorId") String visitorId,
                                         @Param("taskId") long taskId,
                                         @Param("startTime") String startTime,
                                         @Param("endTime") String endTime,
                                         @Param("offset") int offset,
                                         @Param("pagesize") int pagesize);

    /**
     * 用户端日志总数
     */
    int publicPageListCount(@Param("agentId") long agentId,
                            @Param("visitorId") String visitorId,
                            @Param("taskId") long taskId,
                            @Param("startTime") String startTime,
                            @Param("endTime") String endTime);

    /**
     * 管理端按空间 + 任务/时间范围清理日志
     */
    int deleteByCondition(@Param("spaceId") long spaceId,
                          @Param("taskId") long taskId,
                          @Param("startTime") String startTime,
                          @Param("endTime") String endTime);

    /**
     * 用户端按 Agent + 访客 + 任务/时间范围清理日志
     */
    int deleteByPublicCondition(@Param("agentId") long agentId,
                                @Param("visitorId") String visitorId,
                                @Param("taskId") long taskId,
                                @Param("startTime") String startTime,
                                @Param("endTime") String endTime);

    /**
     * 按任务ID批量清理日志
     */
    int deleteByTaskIds(@Param("ids") List<Long> ids);

}
