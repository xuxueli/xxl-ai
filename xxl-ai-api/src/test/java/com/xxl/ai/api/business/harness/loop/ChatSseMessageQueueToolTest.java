package com.xxl.ai.api.business.harness.loop;

import com.xxl.ai.api.business.harness.session.SessionTool;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.framework.util.I18nUtil;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.mockito.MockedStatic;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Date;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 对话超时判定与入队预写心跳单元测试（时区偏差与并发竞态回归）
 *
 * @author xxl-ai 2026-12-25
 */
public class ChatSseMessageQueueToolTest {

    private static final long HOUR_MS = 60 * 60 * 1000L;
    private static final long MINUTE_MS = 60 * 1000L;

    @Test
    void utcAddTimeSkewDoesNotMarkFreshMessageStale() {
        ChatSseMessageQueueTool queueTool = new ChatSseMessageQueueTool();
        long now = System.currentTimeMillis();
        // 模拟 MySQL UTC NOW() 与 JVM Asia/Shanghai 相差 8 小时，但应用侧 startedAt 刚创建
        SessionMessage msg = runningMessage(1L, 10L, new Date(now - 8 * HOUR_MS), new Date(now - 1000L));
        assertFalse(queueTool.isStale(msg, now));
    }

    @Test
    void staleStartedAtMarksMessageStale() {
        ChatSseMessageQueueTool queueTool = new ChatSseMessageQueueTool();
        long now = System.currentTimeMillis();
        SessionMessage msg = runningMessage(2L, 10L, new Date(now - 31 * MINUTE_MS), new Date(now - 31 * MINUTE_MS));
        assertTrue(queueTool.isStale(msg, now));
    }

    @Test
    void missingStartedAtFallsBackToAddTime() {
        ChatSseMessageQueueTool queueTool = new ChatSseMessageQueueTool();
        long now = System.currentTimeMillis();
        SessionMessage stale = runningMessage(3L, 10L, new Date(now - 31 * MINUTE_MS), null);
        SessionMessage fresh = runningMessage(4L, 10L, new Date(now - MINUTE_MS), null);
        assertTrue(queueTool.isStale(stale, now));
        assertFalse(queueTool.isStale(fresh, now));
    }

    @Test
    void processIfFinishedSkipsTimeoutWhenAliveOrNotStale() {
        ChatSseMessageQueueTool queueTool = new ChatSseMessageQueueTool();
        SessionMessageMapper sessionMessageMapper = mock(SessionMessageMapper.class);
        SessionMapper sessionMapper = mock(SessionMapper.class);
        ChatAliveTool chatAliveTool = mock(ChatAliveTool.class);
        SessionTool sessionTool = mock(SessionTool.class);
        ReflectionTestUtils.setField(queueTool, "sessionMessageMapper", sessionMessageMapper);
        ReflectionTestUtils.setField(queueTool, "sessionMapper", sessionMapper);
        ReflectionTestUtils.setField(queueTool, "chatAliveTool", chatAliveTool);
        ReflectionTestUtils.setField(queueTool, "sessionTool", sessionTool);

        long now = System.currentTimeMillis();
        SseEmitter emitter = mock(SseEmitter.class);
        AtomicBoolean cancelled = new AtomicBoolean(false);

        // 1. addTime 偏差 8 小时但 startedAt 刚创建，即使尚无心跳也不误杀
        SessionMessage skewed = runningMessage(11L, 100L, new Date(now - 8 * HOUR_MS), new Date(now - 1000L));
        when(sessionMessageMapper.load(11L)).thenReturn(skewed);
        when(chatAliveTool.isAlive(11L)).thenReturn(false);
        assertFalse(queueTool.processIfFinished(emitter, 11L, cancelled));
        verify(sessionTool, never()).saveMessage(eq(11L), anyString(), any(), anyString(), any());

        // 2. startedAt 超过 31 分钟但心跳仍活跃，不误杀长任务
        SessionMessage aliveLong = runningMessage(12L, 100L, new Date(now - 31 * MINUTE_MS), new Date(now - 31 * MINUTE_MS));
        when(sessionMessageMapper.load(12L)).thenReturn(aliveLong);
        when(chatAliveTool.isAlive(12L)).thenReturn(true);
        assertFalse(queueTool.processIfFinished(emitter, 12L, cancelled));
        verify(sessionTool, never()).saveMessage(eq(12L), anyString(), any(), anyString(), any());

        // 3. startedAt 超过 31 分钟且无心跳，正常触发超时收尾
        SessionMessage dead = runningMessage(13L, 100L, new Date(now - 31 * MINUTE_MS), new Date(now - 31 * MINUTE_MS));
        Session session = new Session();
        session.setId(100L);
        session.setStatus(SessionStatusEnum.RUNNING.getCode());
        when(sessionMessageMapper.load(13L)).thenReturn(dead);
        when(sessionMapper.load(100L)).thenReturn(session);
        when(chatAliveTool.isAlive(13L)).thenReturn(false);
        when(sessionTool.appendErrorEvent(eq(100L), eq(13L), anyInt(), any())).thenReturn(99L);

        try (MockedStatic<I18nUtil> i18n = mockStatic(I18nUtil.class)) {
            i18n.when(() -> I18nUtil.getString(anyString())).thenAnswer(inv -> inv.getArgument(0));
            assertTrue(queueTool.processIfFinished(emitter, 13L, cancelled));
        }
        verify(sessionTool).saveMessage(eq(13L), eq(""), any(), eq(SessionMessageStatusEnum.ERROR.getCode()), any(Date.class));
        verify(sessionTool).finishSession(100L, SessionStatusEnum.FAILED);
    }

    @Test
    void submitMarksAliveBeforeAddTask() {
        ChatTool chatTool = new ChatTool();
        ChatAliveTool chatAliveTool = mock(ChatAliveTool.class);
        ChatTaskQueueTool chatTaskQueueTool = mock(ChatTaskQueueTool.class);
        ReflectionTestUtils.setField(chatTool, "chatAliveTool", chatAliveTool);
        ReflectionTestUtils.setField(chatTool, "chatTaskQueueTool", chatTaskQueueTool);

        chatTool.submit(21L, 6L, 101L, "hello");

        InOrder order = inOrder(chatAliveTool, chatTaskQueueTool);
        order.verify(chatAliveTool).markAlive(21L);
        order.verify(chatTaskQueueTool).addTask(21L, 6L, 101L, "hello");
    }

    @Test
    void submitClearsAliveWhenAddTaskFails() {
        ChatTool chatTool = new ChatTool();
        ChatAliveTool chatAliveTool = mock(ChatAliveTool.class);
        ChatTaskQueueTool chatTaskQueueTool = mock(ChatTaskQueueTool.class);
        ReflectionTestUtils.setField(chatTool, "chatAliveTool", chatAliveTool);
        ReflectionTestUtils.setField(chatTool, "chatTaskQueueTool", chatTaskQueueTool);
        doThrow(new IllegalStateException("redis down"))
                .when(chatTaskQueueTool).addTask(22L, 6L, 102L, "hello");

        assertThrows(IllegalStateException.class, () -> chatTool.submit(22L, 6L, 102L, "hello"));
        verify(chatAliveTool).markAlive(22L);
        verify(chatAliveTool).clearAlive(22L);
    }

    private static SessionMessage runningMessage(long id, long sessionId, Date addTime, Date startedAt) {
        SessionMessage msg = new SessionMessage();
        msg.setId(id);
        msg.setSessionId(sessionId);
        msg.setRole("assistant");
        msg.setStatus(SessionMessageStatusEnum.RUNNING.getCode());
        msg.setContent("");
        msg.setAddTime(addTime);
        msg.setStartedAt(startedAt);
        return msg;
    }

}
