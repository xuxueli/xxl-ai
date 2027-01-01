package com.xxl.ai.api.business.schedule.controller;

import com.xxl.ai.api.business.schedule.model.dto.ScheduledLogDTO;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskDTO;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskForm;
import com.xxl.ai.api.business.schedule.service.ScheduleService;
import com.xxl.ai.api.business.space.model.SpaceContext;
import com.xxl.ai.api.business.space.service.SpaceService;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * 定时任务 Controller（管理端）：会话和记忆-定时任务（任务列表 / 任务日志）
 *
 * @author xxl-ai 2026-01-01
 */
@RestController
@RequestMapping("/schedule")
public class ScheduleController {

    @Resource
    private ScheduleService scheduleService;                                                                     /* 定时任务 Service */
    @Resource
    private SpaceService spaceService;                                                                           /* 空间 Service，校验请求所属空间 */

    /**
     * 分页查询定时任务列表（按空间隔离）
     */
    @RequestMapping("/pageList")
    @XxlSso(permission = "schedule:default")
    public Response<PageModel<ScheduledTaskDTO>> pageList(HttpServletRequest request,
                                                          @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                          @RequestParam(required = false, defaultValue = "0") long agentId,
                                                          @RequestParam(required = false, defaultValue = "0") int offset,
                                                          @RequestParam(required = false, defaultValue = "10") int pagesize,
                                                          String name,
                                                          String visitorId,
                                                          @RequestParam(required = false, defaultValue = "-1") int enabled) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return Response.ofSuccess(scheduleService.pageList(spaceResp.getData().getSpaceId(),
                name, agentId, visitorId, enabled, offset, pagesize));
    }

    /**
     * 查询定时任务详情（校验空间归属）
     */
    @RequestMapping("/load")
    @XxlSso(permission = "schedule:default")
    public Response<ScheduledTaskDTO> load(HttpServletRequest request,
                                           @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                           @RequestParam("id") long id) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return scheduleService.load(spaceResp.getData().getSpaceId(), id);
    }

    /**
     * 新增定时任务
     */
    @RequestMapping("/insert")
    @XxlSso(permission = "schedule:default")
    public Response<String> insert(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestBody ScheduledTaskForm form) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return scheduleService.insert(spaceResp.getData().getSpaceId(), form);
    }

    /**
     * 更新定时任务（校验空间归属）
     */
    @RequestMapping("/update")
    @XxlSso(permission = "schedule:default")
    public Response<String> update(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestBody ScheduledTaskForm form) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return scheduleService.update(spaceResp.getData().getSpaceId(), form);
    }

    /**
     * 批量删除定时任务，校验空间归属后级联清理运行日志
     */
    @RequestMapping("/delete")
    @XxlSso(permission = "schedule:default")
    public Response<String> delete(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestBody List<Long> ids) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return scheduleService.delete(spaceResp.getData().getSpaceId(), ids);
    }

    /**
     * 启用或停用定时任务
     */
    @RequestMapping("/setEnabled")
    @XxlSso(permission = "schedule:default")
    public Response<String> setEnabled(HttpServletRequest request,
                                       @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                       @RequestBody Map<String, Object> body) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        long id = toLong(body.get("id"));
        boolean enabled = Boolean.parseBoolean(String.valueOf(body.get("enabled")));
        return scheduleService.setEnabled(spaceResp.getData().getSpaceId(), id, enabled);
    }

    /**
     * 立即运行定时任务
     */
    @RequestMapping("/runNow")
    @XxlSso(permission = "schedule:default")
    public Response<Long> runNow(HttpServletRequest request,
                                 @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                 @RequestBody Map<String, Object> body) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return scheduleService.runNow(spaceResp.getData().getSpaceId(), toLong(body.get("id")));
    }

    /**
     * 分页查询任务运行日志（按空间隔离）
     */
    @RequestMapping("/log/pageList")
    @XxlSso(permission = "schedule:default")
    public Response<PageModel<ScheduledLogDTO>> logPageList(HttpServletRequest request,
                                                            @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                            @RequestParam(required = false, defaultValue = "0") long taskId,
                                                            @RequestParam(required = false, defaultValue = "0") long agentId,
                                                            @RequestParam(required = false, defaultValue = "0") int offset,
                                                            @RequestParam(required = false, defaultValue = "10") int pagesize,
                                                            String visitorId,
                                                            String startTime,
                                                            String endTime) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return Response.ofSuccess(scheduleService.logPageList(spaceResp.getData().getSpaceId(), taskId, agentId,
                visitorId, startTime, endTime, offset, pagesize));
    }

    /**
     * 按任务或时间范围清理任务运行日志
     */
    @RequestMapping("/log/clear")
    @XxlSso(permission = "schedule:default")
    public Response<Integer> clearLogs(HttpServletRequest request,
                                      @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                      @RequestBody Map<String, Object> body) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        long taskId = toLong(body.get("taskId"));
        String startTime = body.get("startTime") == null ? null : String.valueOf(body.get("startTime"));
        String endTime = body.get("endTime") == null ? null : String.valueOf(body.get("endTime"));
        return scheduleService.clearLogs(spaceResp.getData().getSpaceId(), taskId, startTime, endTime);
    }

    /**
     * 安全转换为 long，转换失败返回 0
     */
    private static long toLong(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        try {
            return Long.parseLong(String.valueOf(value));
        } catch (Exception e) {
            return 0;
        }
    }

}
