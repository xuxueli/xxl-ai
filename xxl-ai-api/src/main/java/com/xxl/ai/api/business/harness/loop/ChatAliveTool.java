package com.xxl.ai.api.business.harness.loop;

import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.RedisOperations;
import org.springframework.data.redis.core.SessionCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

/**
 * 对话任务租约工具（harness 运行时）
 *
 * 处理逻辑：
 *  - 只负责「Worker 执行期租约」：Redis 为唯一事实源，value 存 owner，TTL 自动过期；
 *  - 供 SSE 超时兜底与任务队列认领判断 worker 是否仍在执行，避免误杀/误抢在途长任务；
 *  - 本地 renewAt 仅做续期写 Redis 的节流缓存，不参与存活判断。
 *
 * @author xxl-ai 2026-12-27
 */
@Component
public class ChatAliveTool {

    private static final Logger logger = LoggerFactory.getLogger(ChatAliveTool.class);

    /** 任务总时长超时阈值（毫秒）：从消息创建起算，超过且无活动租约才视为 worker 失联 */
    public static final long STALE_GENERATION_MILLIS = 30 * 60 * 1000L;

    /** 租约 key 前缀（+ msgId） */
    private static final String LEASE_KEY_PREFIX = "xxl:ai:chat:lease:";
    /** 租约 TTL（毫秒）：须大于单步最长静默耗时（Bash 最大 10min），避免在途长任务被误判失联 */
    private static final long LEASE_TTL_MILLIS = 15 * 60 * 1000L;
    /** 租约续期间隔（毫秒）：仅本机节流，避免每个流式增量都写 Redis */
    private static final long RENEW_INTERVAL_MILLIS = 60_000L;

    @Resource
    private StringRedisTemplate stringRedisTemplate;

    /**
     * 本机续期节流状态（msgId:owner → 上次尝试续期时刻），仅做本机写 Redis 的节流，
     * 不参与分布式存活判断；按 owner 隔离，避免同节点接管后旧 owner 与新 owner 互相干扰。
     */
    private final Map<String, Long> renewAt = new ConcurrentHashMap<>();

    /**
     * 获取任务租约：worker 开始处理任务时调用（覆盖旧 owner，用于接管被认领的任务）
     *
     * @param msgId 消息 ID
     * @param owner worker 唯一标识
     */
    public void acquire(long msgId, String owner) {
        try {
            stringRedisTemplate.opsForValue().set(buildLeaseKey(msgId), owner, Duration.ofMillis(LEASE_TTL_MILLIS));
            renewAt.put(buildRenewKey(msgId, owner), System.currentTimeMillis());
        } catch (Exception e) {
            logger.warn("任务租约获取失败, msgId={}, owner={}, err={}", msgId, owner, e.getMessage());
        }
    }

    /**
     * 续期任务租约：仅 owner 匹配时续期，本机按 owner 维度节流（异常不中断生成主流程）
     */
    public void renew(long msgId, String owner) {
        long now = System.currentTimeMillis();
        String renewKey = buildRenewKey(msgId, owner);
        Long last = renewAt.get(renewKey);
        if (last != null && now - last < RENEW_INTERVAL_MILLIS) {
            return;
        }
        renewAt.put(renewKey, now);
        String key = buildLeaseKey(msgId);
        try {
            boolean renewed = compareOwnerAndApply(key, owner,
                    ops -> ops.expire(key, Duration.ofMillis(LEASE_TTL_MILLIS)));
            if (!renewed) {
                // 租约意外缺失时由当前 owner 重建（SET NX）；已被他人接管则失败
                renewed = Boolean.TRUE.equals(stringRedisTemplate.opsForValue()
                        .setIfAbsent(key, owner, Duration.ofMillis(LEASE_TTL_MILLIS)));
            }
            if (!renewed) {
                logger.warn("任务租约已被其它节点接管, msgId={}, owner={}", msgId, owner);
            }
        } catch (Exception e) {
            logger.warn("任务租约续期失败, msgId={}, owner={}, err={}", msgId, owner, e.getMessage());
        }
    }

    /**
     * 释放任务租约：仅 owner 匹配时删除，避免误删接管者租约
     */
    public void release(long msgId, String owner) {
        renewAt.remove(buildRenewKey(msgId, owner));
        String key = buildLeaseKey(msgId);
        try {
            compareOwnerAndApply(key, owner, ops -> ops.delete(key));
        } catch (Exception e) {
            logger.warn("任务租约释放失败, msgId={}, owner={}, err={}", msgId, owner, e.getMessage());
        }
    }

    /**
     * 基于 WATCH/MULTI/EXEC 原子执行 owner 匹配后的操作，避免覆盖/删除其它节点的租约
     */
    private Boolean compareOwnerAndApply(String key, String owner, Consumer<RedisOperations<String, String>> action) {
        return stringRedisTemplate.execute(new SessionCallback<Boolean>() {
            @Override
            @SuppressWarnings("unchecked")
            public <K, V> Boolean execute(RedisOperations<K, V> operations) {
                RedisOperations<String, String> ops = (RedisOperations<String, String>) operations;
                ops.watch(key);
                if (!owner.equals(ops.opsForValue().get(key))) {
                    ops.unwatch();
                    return false;
                }
                ops.multi();
                action.accept(ops);
                return ops.exec() != null;
            }
        });
    }

    /**
     * 任务是否仍有活动租约：只认 Redis（异常按活跃处理，避免误杀长任务）
     */
    public boolean isAlive(long msgId) {
        try {
            return Boolean.TRUE.equals(stringRedisTemplate.hasKey(buildLeaseKey(msgId)));
        } catch (Exception e) {
            logger.warn("任务租约查询失败, msgId={}, err={}", msgId, e.getMessage());
            return true;
        }
    }

    /**
     * 构建租约 key：xxl:ai:chat:lease:{msgId}
     */
    private static String buildLeaseKey(long msgId) {
        return LEASE_KEY_PREFIX + msgId;
    }

    /**
     * 构建本机续期节流 key：{msgId}:{owner}
     */
    private static String buildRenewKey(long msgId, String owner) {
        return msgId + ":" + owner;
    }

}
