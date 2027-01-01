package com.xxl.ai.api.business.schedule.service.impl;

import com.xxl.ai.api.business.agent.mapper.AgentMapper;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.schedule.constant.ScheduleBlockPolicyEnum;
import com.xxl.ai.api.business.schedule.constant.ScheduleExpiredPolicyEnum;
import com.xxl.ai.api.business.schedule.constant.ScheduleSessionModeEnum;
import com.xxl.ai.api.business.schedule.constant.ScheduleConstant;
import com.xxl.ai.api.business.schedule.mapper.ScheduledLogMapper;
import com.xxl.ai.api.business.schedule.mapper.ScheduledTaskMapper;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledLogDTO;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskDTO;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskForm;
import com.xxl.ai.api.business.schedule.scheduler.ScheduleDispatchTool;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledTask;
import com.xxl.ai.api.business.schedule.service.ScheduleService;
import com.xxl.ai.api.business.schedule.scheduler.cron.CronTool;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.DateTool;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/**
 * 定时任务 Service 实现
 *
 * @author xxl-ai 2026-01-01
 */
@Service
public class ScheduleServiceImpl implements ScheduleService {

    @Resource
    private ScheduledTaskMapper scheduledTaskMapper;
    @Resource
    private ScheduledLogMapper scheduledLogMapper;
    @Resource
    private AgentMapper agentMapper;

    @Lazy
    @Resource
    private ChatService chatService;
    @Lazy
    @Resource
    private ScheduleDispatchTool scheduleDispatchTool;

    @Value("${xxl-ai.schedule.max-tasks-per-scope:100}")
    private int maxTasksPerScope; /* 单个访客 × Agent 下最多任务数（可配置） */

    // ==================== 管理端 ====================

    /**
     * 管理端分页查询任务列表（按空间隔离）
     */
    @Override
    public PageModel<ScheduledTaskDTO> pageList(long spaceId, String name, long agentId, String visitorId,
                                                int enabled, int offset, int pagesize) {
        List<ScheduledTaskDTO> list = scheduledTaskMapper.pageList(spaceId, name, agentId, visitorId, enabled, offset, pagesize);
        int total = scheduledTaskMapper.pageListCount(spaceId, name, agentId, visitorId, enabled);
        enrich(list);
        PageModel<ScheduledTaskDTO> page = new PageModel<>();
        page.setData(list == null ? new ArrayList<>() : list);
        page.setTotal(total);
        return page;
    }

    /**
     * 管理端查询任务详情（校验空间归属）
     */
    @Override
    public Response<ScheduledTaskDTO> load(long spaceId, long id) {
        ScheduledTask task = scheduledTaskMapper.loadOwned(spaceId, id);
        if (task == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        List<ScheduledTaskDTO> one = new ArrayList<>();
        ScheduledTaskDTO dto = toDTO(task);
        one.add(dto);
        enrich(one);
        return Response.ofSuccess(dto);
    }

    /**
     * 管理端新增任务
     */
    @Override
    public Response<String> insert(long spaceId, ScheduledTaskForm form) {
        String error = validateForm(spaceId, form);
        if (error != null) {
            return Response.ofFail(error);
        }
        String limitError = taskLimitError(form.getAgentId(), form.getVisitorId().trim());
        if (limitError != null) {
            return Response.ofFail(limitError);
        }
        ScheduledTask task = buildEntity(form, null);
        scheduledTaskMapper.insert(task);
        return Response.ofSuccess();
    }

    /**
     * 管理端更新任务（校验空间归属）
     */
    @Override
    public Response<String> update(long spaceId, ScheduledTaskForm form) {
        if (form == null || form.getId() <= 0) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        ScheduledTask existing = scheduledTaskMapper.loadOwned(spaceId, form.getId());
        if (existing == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        String error = validateForm(spaceId, form);
        if (error != null) {
            return Response.ofFail(error);
        }
        ScheduledTask task = buildEntity(form, existing);
        scheduledTaskMapper.update(task);
        return Response.ofSuccess();
    }

    /**
     * 管理端批量删除任务：停止运行中会话并清理日志
     */
    @Override
    public Response<String> delete(long spaceId, List<Long> ids) {
        if (CollectionTool.isEmpty(ids)) {
            return Response.ofFail(I18nUtil.getString("schedule_error_param_invalid"));
        }
        List<Long> ownedIds = new ArrayList<>();
        for (Long id : ids) {
            if (id == null) {
                continue;
            }
            ScheduledTask task = scheduledTaskMapper.loadOwned(spaceId, id);
            if (task == null) {
                continue;
            }
            // 运行中的任务先停止关联会话
            if (scheduleDispatchTool.isSessionRunning(task)) {
                chatService.stop(task.getHandleLastSessionId());
            }
            ownedIds.add(task.getId());
        }
        if (ownedIds.isEmpty()) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        scheduledLogMapper.deleteByTaskIds(ownedIds);
        scheduledTaskMapper.deleteByIds(ownedIds);
        return Response.ofSuccess();
    }

    /**
     * 管理端启用或停用任务
     */
    @Override
    public Response<String> setEnabled(long spaceId, long id, boolean enabled) {
        ScheduledTask existing = scheduledTaskMapper.loadOwned(spaceId, id);
        if (existing == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        Date nextRun = CronTool.nextRun(CronTool.normalize(existing.getTriggerExpression()), System.currentTimeMillis());
        scheduledTaskMapper.setEnabled(id, enabled ? 1 : 0, nextRun);
        return Response.ofSuccess();
    }

    /**
     * 管理端立即运行任务
     */
    @Override
    public Response<Long> runNow(long spaceId, long id) {
        ScheduledTask task = scheduledTaskMapper.loadOwned(spaceId, id);
        if (task == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        return scheduleDispatchTool.runManual(task);
    }

    /**
     * 管理端分页查询任务运行日志（按空间过滤）
     */
    @Override
    public PageModel<ScheduledLogDTO> logPageList(long spaceId, long taskId, long agentId, String visitorId,
                                                  String startTime, String endTime, int offset, int pagesize) {
        List<ScheduledLogDTO> list = scheduledLogMapper.pageList(spaceId, taskId, agentId, visitorId,
                startTime, endTime, offset, pagesize);
        int total = scheduledLogMapper.pageListCount(spaceId, taskId, agentId, visitorId, startTime, endTime);
        PageModel<ScheduledLogDTO> page = new PageModel<>();
        page.setData(list == null ? new ArrayList<>() : list);
        page.setTotal(total);
        return page;
    }

    /**
     * 管理端按任务或时间范围清理运行日志
     */
    @Override
    public Response<Integer> clearLogs(long spaceId, long taskId, String startTime, String endTime) {
        if (taskId <= 0 && StringTool.isBlank(startTime) && StringTool.isBlank(endTime)) {
            return Response.ofFail(I18nUtil.getString("schedule_error_log_clear_required"));
        }
        if (taskId > 0 && scheduledTaskMapper.loadOwned(spaceId, taskId) == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        int count = scheduledLogMapper.deleteByCondition(spaceId, taskId,
                StringTool.isBlank(startTime) ? null : startTime,
                StringTool.isBlank(endTime) ? null : endTime);
        return Response.ofSuccess(count);
    }

    // ==================== 用户端 ====================

    /**
     * 用户端分页查询任务列表（按 Agent + visitorId 隔离）
     */
    @Override
    public PageModel<ScheduledTaskDTO> publicPageList(Agent agent, String visitorId, String name,
                                                      int enabled, int offset, int pagesize) {
        String vid = normalizeVisitorId(visitorId);
        List<ScheduledTaskDTO> list = vid == null ? new ArrayList<>()
                : scheduledTaskMapper.publicPageList(agent.getId(), vid, name, enabled, offset, pagesize);
        int total = vid == null ? 0
                : scheduledTaskMapper.publicPageListCount(agent.getId(), vid, name, enabled);
        enrich(list);
        PageModel<ScheduledTaskDTO> page = new PageModel<>();
        page.setData(list == null ? new ArrayList<>() : list);
        page.setTotal(total);
        return page;
    }

    /**
     * 用户端查询任务详情（按 Agent + visitorId 校验归属）
     */
    @Override
    public Response<ScheduledTaskDTO> publicLoad(Agent agent, String visitorId, long id) {
        String vid = normalizeVisitorId(visitorId);
        if (vid == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_visitor_invalid"));
        }
        ScheduledTask task = scheduledTaskMapper.loadByScope(agent.getId(), vid, id);
        if (task == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        ScheduledTaskDTO dto = toDTO(task);
        List<ScheduledTaskDTO> one = new ArrayList<>();
        one.add(dto);
        enrich(one);
        return Response.ofSuccess(dto);
    }

    /**
     * 校验单个访客 × Agent 的任务数量上限，超出返回错误文案
     */
    private String taskLimitError(long agentId, String visitorId) {
        if (scheduledTaskMapper.countByScope(agentId, visitorId) >= maxTasksPerScope) {
            return I18nUtil.getString("schedule_error_task_limit")
                    .replace("{0}", String.valueOf(maxTasksPerScope));
        }
        return null;
    }

    /**
     * 用户端新增任务，归属由服务端按 Agent + visitorId 覆盖
     */
    @Override
    public Response<String> publicInsert(Agent agent, String visitorId, ScheduledTaskForm form) {
        String vid = normalizeVisitorId(visitorId);
        if (vid == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_visitor_invalid"));
        }
        if (form == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_param_invalid"));
        }
        // 归属由后端按 Agent + visitorId 强制覆盖，不信任前端传入
        form.setId(0);
        form.setVisitorId(vid);
        form.setAgentId(agent.getId());
        String error = validateForm(agent.getSpaceId(), form);
        if (error != null) {
            return Response.ofFail(error);
        }
        String limitError = taskLimitError(agent.getId(), vid);
        if (limitError != null) {
            return Response.ofFail(limitError);
        }
        ScheduledTask task = buildEntity(form, null);
        scheduledTaskMapper.insert(task);
        return Response.ofSuccess();
    }

    /**
     * 用户端更新任务，归属由服务端按 Agent + visitorId 覆盖
     */
    @Override
    public Response<String> publicUpdate(Agent agent, String visitorId, ScheduledTaskForm form) {
        String vid = normalizeVisitorId(visitorId);
        if (vid == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_visitor_invalid"));
        }
        if (form == null || form.getId() <= 0) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        ScheduledTask existing = scheduledTaskMapper.loadByScope(agent.getId(), vid, form.getId());
        if (existing == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        // 归属由后端按 Agent + visitorId 强制覆盖，不信任前端传入
        form.setVisitorId(vid);
        form.setAgentId(agent.getId());
        String error = validateForm(agent.getSpaceId(), form);
        if (error != null) {
            return Response.ofFail(error);
        }
        ScheduledTask task = buildEntity(form, existing);
        scheduledTaskMapper.update(task);
        return Response.ofSuccess();
    }

    /**
     * 用户端批量删除任务：校验归属、停止运行中会话并清理日志
     */
    @Override
    public Response<String> publicDelete(Agent agent, String visitorId, List<Long> ids) {
        String vid = normalizeVisitorId(visitorId);
        if (vid == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_visitor_invalid"));
        }
        if (CollectionTool.isEmpty(ids)) {
            return Response.ofFail(I18nUtil.getString("schedule_error_param_invalid"));
        }
        List<Long> ownedIds = new ArrayList<>();
        for (Long id : ids) {
            if (id == null) {
                continue;
            }
            ScheduledTask task = scheduledTaskMapper.loadByScope(agent.getId(), vid, id);
            if (task == null) {
                continue;
            }
            if (scheduleDispatchTool.isSessionRunning(task)) {
                chatService.stop(task.getHandleLastSessionId());
            }
            ownedIds.add(task.getId());
        }
        if (ownedIds.isEmpty()) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        scheduledLogMapper.deleteByTaskIds(ownedIds);
        scheduledTaskMapper.deleteByIds(ownedIds);
        return Response.ofSuccess();
    }

    /**
     * 用户端启用或停用任务
     */
    @Override
    public Response<String> publicSetEnabled(Agent agent, String visitorId, long id, boolean enabled) {
        String vid = normalizeVisitorId(visitorId);
        if (vid == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_visitor_invalid"));
        }
        ScheduledTask existing = scheduledTaskMapper.loadByScope(agent.getId(), vid, id);
        if (existing == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        Date nextRun = CronTool.nextRun(CronTool.normalize(existing.getTriggerExpression()), System.currentTimeMillis());
        scheduledTaskMapper.setEnabled(id, enabled ? 1 : 0, nextRun);
        return Response.ofSuccess();
    }

    /**
     * 用户端立即运行任务
     */
    @Override
    public Response<Long> publicRunNow(Agent agent, String visitorId, long id) {
        String vid = normalizeVisitorId(visitorId);
        if (vid == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_visitor_invalid"));
        }
        ScheduledTask task = scheduledTaskMapper.loadByScope(agent.getId(), vid, id);
        if (task == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        return scheduleDispatchTool.runManual(task);
    }

    /**
     * 用户端分页查询任务运行日志（按 Agent + visitorId 隔离）
     */
    @Override
    public PageModel<ScheduledLogDTO> publicLogPageList(Agent agent, String visitorId, long taskId,
                                                        String startTime, String endTime, int offset, int pagesize) {
        String vid = normalizeVisitorId(visitorId);
        List<ScheduledLogDTO> list = vid == null ? new ArrayList<>()
                : scheduledLogMapper.publicPageList(agent.getId(), vid, taskId, startTime, endTime, offset, pagesize);
        int total = vid == null ? 0
                : scheduledLogMapper.publicPageListCount(agent.getId(), vid, taskId, startTime, endTime);
        PageModel<ScheduledLogDTO> page = new PageModel<>();
        page.setData(list == null ? new ArrayList<>() : list);
        page.setTotal(total);
        return page;
    }

    /**
     * 用户端按任务或时间范围清理运行日志
     */
    @Override
    public Response<Integer> publicClearLogs(Agent agent, String visitorId, long taskId,
                                             String startTime, String endTime) {
        String vid = normalizeVisitorId(visitorId);
        if (vid == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_visitor_invalid"));
        }
        if (taskId <= 0 && StringTool.isBlank(startTime) && StringTool.isBlank(endTime)) {
            return Response.ofFail(I18nUtil.getString("schedule_error_log_clear_required"));
        }
        if (taskId > 0 && scheduledTaskMapper.loadByScope(agent.getId(), vid, taskId) == null) {
            return Response.ofFail(I18nUtil.getString("schedule_error_task_missing"));
        }
        int count = scheduledLogMapper.deleteByPublicCondition(agent.getId(), vid, taskId,
                StringTool.isBlank(startTime) ? null : startTime,
                StringTool.isBlank(endTime) ? null : endTime);
        return Response.ofSuccess(count);
    }

    // ==================== 调度支撑 ====================

    // ==================== 内部辅助 ====================

    /**
     * 规范化访客标识：去空格并校验长度，非法返回 null
     */
    private String normalizeVisitorId(String visitorId) {
        if (StringTool.isBlank(visitorId)) {
            return null;
        }
        String value = visitorId.trim();
        return value.length() > 64 ? null : value;
    }

    /**
     * 校验任务保存参数：名称、指令、归属、Agent、触发规则与最小间隔
     */
    private String validateForm(long spaceId, ScheduledTaskForm form) {
        if (form == null) {
            return I18nUtil.getString("schedule_error_param_invalid");
        }
        if (StringTool.isBlank(form.getName())) {
            return I18nUtil.getString("schedule_error_name_required");
        }
        if (form.getName().trim().length() > 100) {
            return I18nUtil.getString("schedule_error_name_too_long");
        }
        if (StringTool.isBlank(form.getHandlePrompt())) {
            return I18nUtil.getString("schedule_error_prompt_required");
        }
        if (StringTool.isBlank(form.getVisitorId())) {
            return I18nUtil.getString("schedule_error_visitor_invalid");
        }
        String visitor = form.getVisitorId().trim();
        if (visitor.length() > 64) {
            return I18nUtil.getString("schedule_error_visitor_invalid");
        }
        if (form.getAgentId() <= 0) {
            return I18nUtil.getString("schedule_error_agent_missing");
        }
        Agent agent = agentMapper.load(form.getAgentId());
        if (agent == null || agent.getSpaceId() != spaceId) {
            return I18nUtil.getString("schedule_error_agent_missing");
        }
        String expression = CronTool.normalize(form.getTriggerExpression());
        if (StringTool.isBlank(expression)) {
            return I18nUtil.getString("schedule_error_rule_invalid");
        }
        if (CronTool.nextRun(expression, System.currentTimeMillis()) == null) {
            return I18nUtil.getString("schedule_error_rule_no_future");
        }
        if (CronTool.minimumGapSeconds(expression) < ScheduleConstant.MIN_GAP_SECONDS) {
            return I18nUtil.getString("schedule_error_interval_too_short");
        }
        return null;
    }

    /**
     * 根据表单构建任务实体；更新时计算下次执行时间并维护复用会话引用
     */
    private ScheduledTask buildEntity(ScheduledTaskForm form, ScheduledTask existing) {
        String expression = CronTool.normalize(form.getTriggerExpression());
        String normalizedVisitor = StringTool.isBlank(form.getVisitorId())
                ? (existing == null ? "" : existing.getVisitorId())
                : form.getVisitorId().trim();
        boolean enabled = form.isTriggerEnabled();
        String sessionMode = ScheduleSessionModeEnum.NEW.getCode().equals(form.getHandleSessionMode())
                ? ScheduleSessionModeEnum.NEW.getCode() : ScheduleSessionModeEnum.REUSE.getCode();
        String blockPolicy = ScheduleBlockPolicyEnum.FORCE.getCode().equals(form.getHandleSessionBlockPolicy())
                ? ScheduleBlockPolicyEnum.FORCE.getCode() : ScheduleBlockPolicyEnum.SKIP.getCode();
        if (ScheduleSessionModeEnum.NEW.getCode().equals(sessionMode)) {
            blockPolicy = ScheduleBlockPolicyEnum.SKIP.getCode();
        }
        String expiredPolicy = ScheduleExpiredPolicyEnum.RUN_ONCE.getCode().equals(form.getTriggerExpiredPolicy())
                ? ScheduleExpiredPolicyEnum.RUN_ONCE.getCode() : ScheduleExpiredPolicyEnum.IGNORE.getCode();
        int timeout = Math.max(form.getHandleTimeoutMinutes(), 0);
        Date now = new Date();

        ScheduledTask task = new ScheduledTask();
        task.setVisitorId(normalizedVisitor);
        task.setName(form.getName().trim());
        task.setHandlePrompt(form.getHandlePrompt().trim());
        task.setAgentId(form.getAgentId());
        task.setTriggerExpression(expression);
        task.setHandleSessionMode(sessionMode);
        task.setHandleSessionBlockPolicy(blockPolicy);
        task.setTriggerExpiredPolicy(expiredPolicy);
        task.setHandleTimeoutMinutes(timeout);
        task.setTriggerEnabled(enabled ? 1 : 0);

        if (existing == null) {
            task.setTriggerLastAt(CronTool.nextRun(expression, now.getTime()));
            task.setHandleLastSessionId(0);
            task.setAddTime(now);
            task.setUpdateTime(now);
            return task;
        }

        task.setId(existing.getId());
        boolean scheduleChanged = !existing.getTriggerExpression().equals(expression)
                || (existing.getTriggerEnabled() == 1) != enabled;
        Date nextRun = scheduleChanged ? CronTool.nextRun(expression, now.getTime()) : existing.getTriggerLastAt();
        task.setTriggerLastAt(nextRun);
        long lastSessionId = existing.getHandleLastSessionId();
        boolean sessionChanged = existing.getAgentId() != task.getAgentId()
                || !existing.getVisitorId().equals(task.getVisitorId())
                || !existing.getHandleSessionMode().equals(sessionMode)
                || !existing.getHandleSessionBlockPolicy().equals(blockPolicy)
                || !existing.getTriggerExpiredPolicy().equals(expiredPolicy)
                || existing.getHandleTimeoutMinutes() != timeout;
        task.setHandleLastSessionId(sessionChanged ? 0 : lastSessionId);
        task.setAddTime(existing.getAddTime());
        task.setUpdateTime(now);
        return task;
    }

    /**
     * 任务实体转换为展示 DTO
     */
    private ScheduledTaskDTO toDTO(ScheduledTask task) {
        ScheduledTaskDTO dto = new ScheduledTaskDTO();
        dto.setId(task.getId());
        dto.setVisitorId(task.getVisitorId());
        dto.setName(task.getName());
        dto.setHandlePrompt(task.getHandlePrompt());
        dto.setAgentId(task.getAgentId());
        dto.setTriggerExpression(CronTool.normalize(task.getTriggerExpression()));
        dto.setHandleSessionMode(task.getHandleSessionMode());
        dto.setHandleSessionBlockPolicy(task.getHandleSessionBlockPolicy());
        dto.setTriggerExpiredPolicy(task.getTriggerExpiredPolicy());
        dto.setHandleTimeoutMinutes(task.getHandleTimeoutMinutes());
        dto.setTriggerEnabled(task.getTriggerEnabled());
        dto.setTriggerLastAt(task.getTriggerLastAt());
        dto.setAddTime(format(task.getAddTime()));
        dto.setUpdateTime(format(task.getUpdateTime()));
        return dto;
    }

    /**
     * 补充展示字段：下次触发时间与关联 Agent 名称
     */
    private void enrich(List<ScheduledTaskDTO> list) {
        if (list == null) {
            return;
        }
        for (ScheduledTaskDTO dto : list) {
            dto.setNextRunAt(dto.getTriggerEnabled() == 1
                    ? format(CronTool.nextRun(dto.getTriggerExpression(), System.currentTimeMillis()))
                    : null);
            Agent agent = agentMapper.load(dto.getAgentId());
            if (agent != null) {
                dto.setAgentName(agent.getName());
            }
        }
    }

    /**
     * 时间格式化为 yyyy-MM-dd HH:mm:ss
     */
    private static String format(Date date) {
        return date == null ? null : DateTool.formatDateTime(date);
    }

}
