package com.xxl.ai.api.business.harness.session;

import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionEventMapper;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * SessionTool 超时条件收尾单元测试
 *
 * @author xxl-ai 2026-12-27
 */
public class SessionToolTimeoutTest {

    private SessionTool sessionTool;
    private SessionMapper sessionMapper;
    private SessionMessageMapper sessionMessageMapper;
    private SessionEventMapper sessionEventMapper;

    @BeforeEach
    void setUp() {
        sessionTool = new SessionTool();
        sessionMapper = mock(SessionMapper.class);
        sessionMessageMapper = mock(SessionMessageMapper.class);
        sessionEventMapper = mock(SessionEventMapper.class);
        ReflectionTestUtils.setField(sessionTool, "sessionMapper", sessionMapper);
        ReflectionTestUtils.setField(sessionTool, "sessionMessageMapper", sessionMessageMapper);
        ReflectionTestUtils.setField(sessionTool, "sessionEventMapper", sessionEventMapper);
        when(sessionMessageMapper.countStale(1L, 1800L)).thenReturn(1);
        when(sessionEventMapper.insert(any(SessionEvent.class))).thenAnswer(invocation -> {
            SessionEvent event = invocation.getArgument(0);
            event.setId(9L);
            return 1;
        });
    }

    @Test
    void staleCheckUsesDbCondition() {
        assertTrue(sessionTool.isStale(1L, 1800L));
        verify(sessionMessageMapper).countStale(1L, 1800L);
    }

    @Test
    void loseSettlementRaceDoesNotWriteEvents() {
        SessionMessage msg = message(1L, 100L);
        when(sessionMessageMapper.markTimeoutIfStale(1L, "生成超时", 1800L)).thenReturn(0);

        assertFalse(sessionTool.timeoutIfStale(msg, 1800L, "生成超时"));
        verify(sessionEventMapper, never()).finishByMessageIds(any(), any(), any());
        verify(sessionEventMapper, never()).insert(any());
        verify(sessionMapper, never()).updateStatus(anyLong(), anyString());
    }

    @Test
    void settledTimeoutWritesErrorEventAndFailedSession() {
        SessionMessage msg = message(1L, 100L);
        Session session = new Session();
        session.setId(100L);
        session.setStatus(SessionStatusEnum.RUNNING.getCode());
        when(sessionMessageMapper.markTimeoutIfStale(1L, "生成超时", 1800L)).thenReturn(1);
        when(sessionMapper.load(100L)).thenReturn(session);
        when(sessionMessageMapper.countBySessionIdAndStatus(100L, "running")).thenReturn(0);

        assertTrue(sessionTool.timeoutIfStale(msg, 1800L, "生成超时"));
        verify(sessionEventMapper).finishByMessageIds(eq(List.of(1L)),
                eq(SessionEventStatusEnum.ABORTED.getCode()), any());
        verify(sessionEventMapper).insert(any(SessionEvent.class));
        verify(sessionMapper).updateStatus(100L, SessionStatusEnum.FAILED.getCode());
    }

    private static SessionMessage message(long id, long sessionId) {
        SessionMessage msg = new SessionMessage();
        msg.setId(id);
        msg.setSessionId(sessionId);
        return msg;
    }

}
