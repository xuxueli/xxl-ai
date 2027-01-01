package com.xxl.ai.api.business.schedule.service;

import com.xxl.ai.api.business.schedule.model.dto.ScheduledLogDTO;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskDTO;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskForm;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;

import java.util.List;

/**
 * 定时任务 Service（管理端 + 用户端）
 *
 * @author xxl-ai 2026-01-01
 */
public interface ScheduleService {

    // ==================== 管理端 ====================

    /**
     * 管理端分页查询任务列表（按空间隔离）
     */
    PageModel<ScheduledTaskDTO> pageList(long spaceId, String name, long agentId, String visitorId,
                                         int enabled, int offset, int pagesize);

    /**
     * 管理端查询任务详情（校验空间归属）
     */
    Response<ScheduledTaskDTO> load(long spaceId, long id);

    /**
     * 管理端新增任务
     */
    Response<String> insert(long spaceId, ScheduledTaskForm form);

    /**
     * 管理端更新任务（校验空间归属）
     */
    Response<String> update(long spaceId, ScheduledTaskForm form);

    /**
     * 管理端批量删除任务，校验空间归属并清理关联日志
     */
    Response<String> delete(long spaceId, List<Long> ids);

    /**
     * 管理端启用或停用任务
     */
    Response<String> setEnabled(long spaceId, long id, boolean enabled);

    /**
     * 管理端立即运行任务
     */
    Response<Long> runNow(long spaceId, long id);

    /**
     * 管理端分页查询任务运行日志（按空间过滤）
     */
    PageModel<ScheduledLogDTO> logPageList(long spaceId, long taskId, long agentId, String visitorId,
                                           String startTime, String endTime, int offset, int pagesize);

    /**
     * 管理端按任务或时间范围清理运行日志
     */
    Response<Integer> clearLogs(long spaceId, long taskId, String startTime, String endTime);

    // ==================== 用户端（公开，归属由 Agent + visitorId 决定） ====================

    /**
     * 用户端分页查询任务列表（按 Agent + visitorId 隔离）
     */
    PageModel<ScheduledTaskDTO> publicPageList(Agent agent, String visitorId, String name,
                                               int enabled, int offset, int pagesize);

    /**
     * 用户端查询任务详情（按 Agent + visitorId 校验归属）
     */
    Response<ScheduledTaskDTO> publicLoad(Agent agent, String visitorId, long id);

    /**
     * 用户端新增任务，归属由服务端按 Agent + visitorId 强制覆盖
     */
    Response<String> publicInsert(Agent agent, String visitorId, ScheduledTaskForm form);

    /**
     * 用户端更新任务，归属由服务端按 Agent + visitorId 强制覆盖
     */
    Response<String> publicUpdate(Agent agent, String visitorId, ScheduledTaskForm form);

    /**
     * 用户端批量删除任务，校验归属并清理关联日志
     */
    Response<String> publicDelete(Agent agent, String visitorId, List<Long> ids);

    /**
     * 用户端启用或停用任务
     */
    Response<String> publicSetEnabled(Agent agent, String visitorId, long id, boolean enabled);

    /**
     * 用户端立即运行任务
     */
    Response<Long> publicRunNow(Agent agent, String visitorId, long id);

    /**
     * 用户端分页查询任务运行日志（按 Agent + visitorId 隔离）
     */
    PageModel<ScheduledLogDTO> publicLogPageList(Agent agent, String visitorId, long taskId,
                                                 String startTime, String endTime, int offset, int pagesize);

    /**
     * 用户端按任务或时间范围清理运行日志
     */
    Response<Integer> publicClearLogs(Agent agent, String visitorId, long taskId,
                                      String startTime, String endTime);


}
