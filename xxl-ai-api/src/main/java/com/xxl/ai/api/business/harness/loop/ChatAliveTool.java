package com.xxl.ai.api.business.harness.loop;

import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * 对话生成活动心跳工具（harness 运行时）
 *
 * 处理逻辑：
 *  - 只负责「运行中助手消息的存活标记」：worker 处理过程事件时续期，终态清除，失联后自动过期；
 *  - 供 SSE 超时兜底与任务队列认领判断 worker 是否仍在执行，避免误杀/误抢在途长任务。
 *
 * @author xxl-ai 2026-12-19
 */
@Component
public class ChatAliveTool {

    private static final Logger logger = LoggerFactory.getLogger(ChatAliveTool.class);

    /** 生成超时阈值（毫秒）：超过且无活动心跳才视为 worker 失联，置为失败避免永远运行中 */
    public static final long STALE_GENERATION_MILLIS = 30 * 60 * 1000L;

    /** 活动心跳 key 前缀（+ msgId） */
    private static final String ALIVE_KEY_PREFIX = "xxl:ai:chat:alive:";
    /** 活动心跳 TTL（秒）：须大于单步最长静默耗时（Bash 最大 10min），避免在途长任务被误判失联 */
    private static final long ALIVE_TTL_SECONDS = 15 * 60L;
    /** 活动心跳续期间隔（毫秒）：避免每个流式增量都写 Redis */
    private static final long RENEW_INTERVAL_MILLIS = 60_000L;

    @Resource
    private StringRedisTemplate stringRedisTemplate;

    /**
     * 最近续期时刻（msgId → 毫秒），用于续期节流（避免每个流式增量都写 Redis）
     */
    private final Map<Long, Long> renewAt = new ConcurrentHashMap<>();

    /**
     * 标记生成任务活跃：worker 开始处理任务时调用
     */
    public void markAlive(long msgId) {
        if (writeAlive(msgId)) {
            renewAt.put(msgId, System.currentTimeMillis());
        }
    }

    /**
     * 续期生成任务活跃心跳：过程事件持续产生即维持存活（按间隔节流）
     */
    public void touchAlive(long msgId) {
        long now = System.currentTimeMillis();
        Long last = renewAt.get(msgId);
        if (last != null && now - last < RENEW_INTERVAL_MILLIS) {
            return;
        }
        if (writeAlive(msgId)) {
            renewAt.put(msgId, now);
        }
    }

    /**
     * 生成任务是否仍活跃：活动心跳存在即视为在途（Redis 异常按活跃处理，避免误杀长任务）
     */
    public boolean isAlive(long msgId) {
        try {
            return Boolean.TRUE.equals(stringRedisTemplate.hasKey(buildAliveKey(msgId)));
        } catch (Exception e) {
            logger.warn("生成活动心跳查询失败, msgId={}, err={}", msgId, e.getMessage());
            return true;
        }
    }

    /**
     * 清除生成活动心跳：任务进入终态时调用
     */
    public void clearAlive(long msgId) {
        renewAt.remove(msgId);
        try {
            stringRedisTemplate.delete(buildAliveKey(msgId));
        } catch (Exception e) {
            logger.warn("生成活动心跳清除失败, msgId={}, err={}", msgId, e.getMessage());
        }
    }

    /**
     * 写入活动心跳（异常不阻断生成主流程）
     */
    private boolean writeAlive(long msgId) {
        try {
            stringRedisTemplate.opsForValue().set(buildAliveKey(msgId), "1", ALIVE_TTL_SECONDS, TimeUnit.SECONDS);
            return true;
        } catch (Exception e) {
            logger.warn("生成活动心跳写入失败, msgId={}, err={}", msgId, e.getMessage());
            return false;
        }
    }

    /**
     * 构建活动心跳 key：xxl:ai:chat:alive:{msgId}
     */
    private static String buildAliveKey(long msgId) {
        return ALIVE_KEY_PREFIX + msgId;
    }

}
