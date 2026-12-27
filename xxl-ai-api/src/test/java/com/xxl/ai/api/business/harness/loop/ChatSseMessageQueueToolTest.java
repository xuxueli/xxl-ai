package com.xxl.ai.api.business.harness.loop;

import com.xxl.ai.api.business.harness.session.SessionTool;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.framework.util.I18nUtil;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Date;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * ChatSseMessageQueueTool 超时判定委托单元测试
 *
 * @author xxl-ai 2026-12-27
 */
public class ChatSseMessageQueueToolTest {

    private ChatSseMessageQueueTool queueTool;
    private SessionMessageMapper sessionMessageMapper;
    private SessionMapper sessionMapper;
    private ChatAliveTool chatAliveTool;
    private SessionTool sessionTool;
    private SseEmitter emitter;
    private AtomicBoolean cancelled;
    private MockedStatic<I18nUtil> i18n;

    @BeforeEach
    void setUp() {
        i18n = mockStatic(I18nUtil.class);
        i18n.when(() -> I18nUtil.getString(anyString())).thenReturn("notice");
        queueTool = new ChatSseMessageQueueTool();
        sessionMessageMapper = mock(SessionMessageMapper.class);
        sessionMapper = mock(SessionMapper.class);
        chatAliveTool = mock(ChatAliveTool.class);
        sessionTool = mock(SessionTool.class);
        ReflectionTestUtils.setField(queueTool, "sessionMessageMapper", sessionMessageMapper);
        ReflectionTestUtils.setField(queueTool, "sessionMapper", sessionMapper);
        ReflectionTestUtils.setField(queueTool, "chatAliveTool", chatAliveTool);
        ReflectionTestUtils.setField(queueTool, "sessionTool", sessionTool);
        emitter = mock(SseEmitter.class);
        cancelled = new AtomicBoolean(false);
    }

    @AfterEach
    void tearDown() {
        i18n.close();
    }

    @Test
    void aliveLeaseSkipsTimeoutCheck() {
        SessionMessage msg = runningMessage(1L);
        when(sessionMessageMapper.load(1L)).thenReturn(msg);
        when(chatAliveTool.isAlive(1L)).thenReturn(true);

        assertFalse(queueTool.processIfFinished(emitter, 1L, cancelled));
        verify(sessionTool, never()).isStale(anyLong(), anyLong());
        verify(sessionTool, never()).timeoutIfStale(eq(msg), anyLong(), anyString());
    }

    @Test
    void freshMessageSkipsTimeoutSettlement() {
        SessionMessage msg = runningMessage(2L);
        when(sessionMessageMapper.load(2L)).thenReturn(msg);
        when(chatAliveTool.isAlive(2L)).thenReturn(false);
        when(sessionTool.isStale(eq(2L), eq(1800L))).thenReturn(false);

        assertFalse(queueTool.processIfFinished(emitter, 2L, cancelled));
        verify(sessionTool, never()).timeoutIfStale(eq(msg), eq(1800L), anyString());
    }

    @Test
    void staleMessageWithoutLeaseTriggersSettlement() {
        SessionMessage msg = runningMessage(3L);
        when(sessionMessageMapper.load(3L)).thenReturn(msg);
        when(chatAliveTool.isAlive(3L)).thenReturn(false);
        when(sessionTool.isStale(eq(3L), eq(1800L))).thenReturn(true);
        when(sessionTool.timeoutIfStale(eq(msg), eq(1800L), anyString())).thenReturn(true);

        assertTrue(queueTool.processIfFinished(emitter, 3L, cancelled));
        verify(sessionTool).timeoutIfStale(eq(msg), eq(1800L), anyString());
    }

    @Test
    void settlementLoseRaceKeepsConnectionOpen() {
        SessionMessage msg = runningMessage(4L);
        when(sessionMessageMapper.load(4L)).thenReturn(msg);
        when(chatAliveTool.isAlive(4L)).thenReturn(false);
        when(sessionTool.isStale(eq(4L), eq(1800L))).thenReturn(true);
        when(sessionTool.timeoutIfStale(eq(msg), eq(1800L), anyString())).thenReturn(false);

        assertFalse(queueTool.processIfFinished(emitter, 4L, cancelled));
    }

    @Test
    void terminalMessageSkipsTimeoutCheck() {
        SessionMessage msg = runningMessage(5L);
        msg.setStatus(SessionMessageStatusEnum.SUCCESS.getCode());
        when(sessionMessageMapper.load(5L)).thenReturn(msg);

        assertTrue(queueTool.processIfFinished(emitter, 5L, cancelled));
        verify(chatAliveTool, never()).isAlive(5L);
    }

    private static SessionMessage runningMessage(long id) {
        SessionMessage msg = new SessionMessage();
        msg.setId(id);
        msg.setSessionId(100L);
        msg.setRole("assistant");
        msg.setStatus(SessionMessageStatusEnum.RUNNING.getCode());
        msg.setContent("");
        msg.setAddTime(new Date());
        return msg;
    }

}
