package com.xxl.ai.api.business.chat.controller;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskForm;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledLogDTO;
import com.xxl.ai.api.business.schedule.model.dto.ScheduledTaskDTO;
import com.xxl.ai.api.business.schedule.service.ScheduleService;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 定时任务 Controller（用户端公开访问）：按 uuid + visitorId 隔离，仅可查看/管理自己的任务与日志
 *
 * @author xxl-ai 2026-01-01
 */
@RestController
@RequestMapping("/chat/schedule")
public class ChatScheduleController {

    @Resource
    private ScheduleService scheduleService;                                                                     /* 定时任务 Service */
    @Resource
    private ChatService chatService;                                                                             /* 对话 Service，解析 uuid 对应的 Agent */

    /**
     * 分页查询当前访客的定时任务列表（公开）
     */
    @RequestMapping("/pageList")
    @XxlSso(login = false)
    public Response<PageModel<ScheduledTaskDTO>> pageList(@RequestParam("uuid") String uuid,
                                                          @RequestParam("visitorId") String visitorId,
                                                          @RequestParam(required = false, defaultValue = "0") int offset,
                                                          @RequestParam(required = false, defaultValue = "10") int pagesize,
                                                          String name,
                                                          @RequestParam(required = false, defaultValue = "-1") int enabled) {
        try {
            Agent agent = chatService.requireReadyAgent(uuid);
            return Response.ofSuccess(scheduleService.publicPageList(agent, visitorId, name, enabled, offset, pagesize));
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 查询定时任务详情（公开，仅允许访问归属自己的任务）
     */
    @RequestMapping("/load")
    @XxlSso(login = false)
    public Response<ScheduledTaskDTO> load(@RequestParam("uuid") String uuid,
                                           @RequestParam("visitorId") String visitorId,
                                           @RequestParam("id") long id) {
        try {
            Agent agent = chatService.requireReadyAgent(uuid);
            return scheduleService.publicLoad(agent, visitorId, id);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 新增定时任务（公开，归属由 Agent + visitorId 决定）
     */
    @RequestMapping("/insert")
    @XxlSso(login = false)
    public Response<String> insert(@RequestBody ScheduledTaskForm form) {
        try {
            Agent agent = chatService.requireReadyAgent(form.getUuid());
            return scheduleService.publicInsert(agent, form.getVisitorId(), form);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 更新定时任务（公开，校验任务归属）
     */
    @RequestMapping("/update")
    @XxlSso(login = false)
    public Response<String> update(@RequestBody ScheduledTaskForm form) {
        try {
            Agent agent = chatService.requireReadyAgent(form.getUuid());
            return scheduleService.publicUpdate(agent, form.getVisitorId(), form);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 批量删除定时任务（公开，校验归属后级联清理运行日志）
     */
    @RequestMapping("/delete")
    @XxlSso(login = false)
    public Response<String> delete(@RequestBody Map<String, Object> body) {
        try {
            Agent agent = chatService.requireReadyAgent(String.valueOf(body.get("uuid")));
            String visitorId = body.get("visitorId") == null ? null : String.valueOf(body.get("visitorId"));
            List<Long> ids = new ArrayList<>();
            Object rawIds = body.get("ids");
            if (rawIds instanceof List<?> list) {
                for (Object item : list) {
                    ids.add(toLong(item));
                }
            }
            return scheduleService.publicDelete(agent, visitorId, ids);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 启用或停用定时任务（公开）
     */
    @RequestMapping("/setEnabled")
    @XxlSso(login = false)
    public Response<String> setEnabled(@RequestBody Map<String, Object> body) {
        try {
            Agent agent = chatService.requireReadyAgent(String.valueOf(body.get("uuid")));
            String visitorId = body.get("visitorId") == null ? null : String.valueOf(body.get("visitorId"));
            long id = toLong(body.get("id"));
            boolean enabled = Boolean.parseBoolean(String.valueOf(body.get("enabled")));
            return scheduleService.publicSetEnabled(agent, visitorId, id, enabled);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 立即运行定时任务（公开）
     */
    @RequestMapping("/runNow")
    @XxlSso(login = false)
    public Response<Long> runNow(@RequestBody Map<String, Object> body) {
        try {
            Agent agent = chatService.requireReadyAgent(String.valueOf(body.get("uuid")));
            String visitorId = body.get("visitorId") == null ? null : String.valueOf(body.get("visitorId"));
            return scheduleService.publicRunNow(agent, visitorId, toLong(body.get("id")));
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 分页查询任务运行日志（公开）
     */
    @RequestMapping("/log/pageList")
    @XxlSso(login = false)
    public Response<PageModel<ScheduledLogDTO>> logPageList(@RequestParam("uuid") String uuid,
                                                            @RequestParam("visitorId") String visitorId,
                                                            @RequestParam(required = false, defaultValue = "0") long taskId,
                                                            @RequestParam(required = false, defaultValue = "0") int offset,
                                                            @RequestParam(required = false, defaultValue = "10") int pagesize,
                                                            String startTime,
                                                            String endTime) {
        try {
            Agent agent = chatService.requireReadyAgent(uuid);
            return Response.ofSuccess(scheduleService.publicLogPageList(agent, visitorId, taskId,
                    startTime, endTime, offset, pagesize));
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 按任务或时间范围清理任务运行日志（公开）
     */
    @RequestMapping("/log/clear")
    @XxlSso(login = false)
    public Response<Integer> logClear(@RequestBody Map<String, Object> body) {
        try {
            Agent agent = chatService.requireReadyAgent(String.valueOf(body.get("uuid")));
            String visitorId = body.get("visitorId") == null ? null : String.valueOf(body.get("visitorId"));
            long taskId = toLong(body.get("taskId"));
            String startTime = body.get("startTime") == null ? null : String.valueOf(body.get("startTime"));
            String endTime = body.get("endTime") == null ? null : String.valueOf(body.get("endTime"));
            return scheduleService.publicClearLogs(agent, visitorId, taskId, startTime, endTime);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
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
