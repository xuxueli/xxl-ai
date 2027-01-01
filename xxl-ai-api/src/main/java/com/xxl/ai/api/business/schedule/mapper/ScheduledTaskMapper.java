package com.xxl.ai.api.business.schedule.mapper;

import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskDTO;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledTask;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.Date;
import java.util.List;

/**
 * 定时任务 Mapper
 *
 * @author xxl-ai 2026-01-01
 */
@Mapper
public interface ScheduledTaskMapper {

    /**
     * 新增任务
     */
    int insert(ScheduledTask task);

    /**
     * 更新任务
     */
    int update(ScheduledTask task);

    /**
     * 按ID批量删除任务
     */
    int deleteByIds(@Param("ids") List<Long> ids);

    /**
     * 按ID查询任务
     */
    ScheduledTask load(@Param("id") long id);

    /**
     * 按ID查询任务并校验所属空间（通过 Agent 归属）
     */
    ScheduledTask loadOwned(@Param("spaceId") long spaceId, @Param("id") long id);

    /**
     * 按任务ID + Agent + 访客查询（用户端归属隔离）
     */
    ScheduledTask loadByScope(@Param("agentId") long agentId,
                              @Param("visitorId") String visitorId,
                              @Param("id") long id);

    /**
     * 管理端分页查询任务列表（按 Agent 所属空间过滤）
     */
    List<ScheduledTaskDTO> pageList(@Param("spaceId") long spaceId,
                                    @Param("name") String name,
                                    @Param("agentId") long agentId,
                                    @Param("visitorId") String visitorId,
                                    @Param("enabled") int enabled,
                                    @Param("offset") int offset,
                                    @Param("pagesize") int pagesize);

    /**
     * 管理端任务列表总数
     */
    int pageListCount(@Param("spaceId") long spaceId,
                      @Param("name") String name,
                      @Param("agentId") long agentId,
                      @Param("visitorId") String visitorId,
                      @Param("enabled") int enabled);

    /**
     * 用户端分页查询任务列表（按 Agent + 访客隔离）
     */
    List<ScheduledTaskDTO> publicPageList(@Param("agentId") long agentId,
                                          @Param("visitorId") String visitorId,
                                          @Param("name") String name,
                                          @Param("enabled") int enabled,
                                          @Param("offset") int offset,
                                          @Param("pagesize") int pagesize);

    /**
     * 用户端任务列表总数
     */
    int publicPageListCount(@Param("agentId") long agentId,
                            @Param("visitorId") String visitorId,
                            @Param("name") String name,
                            @Param("enabled") int enabled);

    /**
     * 统计同一 Agent + 访客下的任务数
     */
    int countByScope(@Param("agentId") long agentId,
                     @Param("visitorId") String visitorId);

    /**
     * 查询全部任务（含停用），用于构建调度缓存
     */
    List<ScheduledTask> listAllForCache();

    /**
     * 更新任务启停状态与下次执行时间
     */
    int setEnabled(@Param("id") long id,
                   @Param("enabled") int enabled,
                   @Param("triggerLastAt") Date triggerLastAt);

    /**
     * 更新下次执行时间与当前复用会话ID
     */
    /**
     * 批量更新任务下次执行时间与启停状态
     */
    int batchUpdateNextRun(@Param("items") List<ScheduledTask> items);

    /**
     * 更新下次执行时间与当前复用会话ID
     */
    int markRunResult(@Param("id") long id,
                      @Param("triggerLastAt") Date triggerLastAt,
                      @Param("handleLastSessionId") Long handleLastSessionId);

} 
