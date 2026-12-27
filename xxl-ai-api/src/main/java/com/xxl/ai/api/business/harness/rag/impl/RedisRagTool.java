package com.xxl.ai.api.business.harness.rag.impl;

import com.xxl.ai.api.business.harness.rag.RagTool;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeBase;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.tool.core.StringTool;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.ai.vectorstore.filter.FilterExpressionBuilder;
import org.springframework.ai.vectorstore.redis.RedisVectorStore;
import org.springframework.ai.vectorstore.redis.RedisVectorStore.Algorithm;
import org.springframework.ai.vectorstore.redis.RedisVectorStore.DistanceMetric;
import org.springframework.ai.vectorstore.redis.RedisVectorStore.MetadataField;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import redis.clients.jedis.DefaultJedisClientConfig;
import redis.clients.jedis.RedisClient;

import java.time.Duration;
import java.util.List;

/**
 * RAG 工具 Redis 实现（harness，spring-ai + Redis Query Engine + RedisJSON）
 *
 * 复用 spring.data.redis.* 连接配置（Redis Search 仅支持 db 0）；每个知识库独立索引 kb_base_{baseId}
 * 与键前缀 kb_base_{baseId}:，向量存储按知识库缓存复用，由 xxl-ai.rag.store=redis 选择（配置缺省值）。
 * 说明：连接参数覆盖 host/port/username/password/database 与读写超时（连接超时沿用 Jedis 默认 2s），不映射 SSL 与连接池扩展项。
 *
 * @author xxl-ai 2026-12-13
 */
@Component
@ConditionalOnProperty(name = "xxl-ai.rag.store", havingValue = "redis")
public class RedisRagTool extends RagTool {

    private static final Logger logger = LoggerFactory.getLogger(RedisRagTool.class);

    @Value("${spring.data.redis.host:localhost}")
    private String host;
    @Value("${spring.data.redis.port:6379}")
    private int port;
    @Value("${spring.data.redis.username:}")
    private String username;
    @Value("${spring.data.redis.password:}")
    private String password;
    @Value("${spring.data.redis.database:0}")
    private int database;
    @Value("${spring.data.redis.timeout:10s}")
    private Duration timeout;

    /** Redis 客户端（懒加载单例） */
    private volatile RedisClient redisClient;

    @Override
    protected VectorStore buildVectorStore(KnowledgeBase kb, SupplierRuntime runtime) {
        long baseId = kb.getId();
        RedisVectorStore store = RedisVectorStore.builder(getRedisClient(), llmModelFactory.buildEmbeddingModel(runtime))
                .indexName(indexName(baseId))
                .prefix(keyPrefix(baseId))
                .vectorAlgorithm(Algorithm.FLAT)
                .distanceMetric(DistanceMetric.COSINE)
                .metadataFields(MetadataField.numeric(META_DOC_ID), MetadataField.numeric(META_CHUNK_INDEX))
                .batchingStrategy(embeddingBatchingStrategy)
                .initializeSchema(true)
                .build();
        // 手动构建的实例不会触发 Spring 生命周期回调，需主动初始化（建索引）
        try {
            store.afterPropertiesSet();
        } catch (Exception e) {
            throw new IllegalStateException("向量索引初始化失败, index=" + indexName(baseId), e);
        }
        logger.debug("向量存储构建完成, baseId={}", baseId);
        return store;
    }

    /**
     * 写入后按 docId 回查索引：Redis 对维度不符的向量会静默跳过，必须显式校验并报错
     */
    @Override
    protected void addDocuments(VectorStore vectorStore, long docId, List<Document> documents) {
        // 向量化写入
        RedisVectorStore store = (RedisVectorStore) vectorStore;
        store.add(documents);

        // 校验索引数量与写入数量是否一致
        long indexed = store.count(new FilterExpressionBuilder().eq(META_DOC_ID, docId).build());
        if (indexed != documents.size()) {
            // 维度不符的向量会写入 JSON 但不进索引，需按文档ID清理，避免残留脏 key
            try {
                store.delete(documents.stream().map(Document::getId).toList());
            } catch (Exception e) {
                logger.warn("向量维度校验失败后清理脏数据异常, docId={}, err={}", docId, e.getMessage());
            }
            throw new IllegalStateException("向量维度与索引不一致（索引可能由其他维度的嵌入模型创建），请清理该知识库向量后重新向量化");
        }
    }

    /**
     * 索引名称：按知识库隔离（知识库ID全局唯一）
     */
    private String indexName(long baseId) {
        return "kb_base_" + baseId;
    }

    /**
     * 键前缀：按知识库隔离，与索引名称区分（避免与索引名冲突）
     */
    private String keyPrefix(long baseId) {
        return "kb_base_" + baseId + ":";
    }

    /**
     * 获取 Redis 客户端（懒加载单例，连接参数复用 spring.data.redis.*）
     */
    private RedisClient getRedisClient() {
        if (redisClient == null) {
            synchronized (this) {
                if (redisClient == null) {
                    // build client
                    DefaultJedisClientConfig.Builder configBuilder = DefaultJedisClientConfig.builder()
                            .database(database)
                            .socketTimeoutMillis((int) timeout.toMillis())
                            .clientName("xxl-ai-rag");
                    if (StringTool.isNotBlank(username)) {
                        configBuilder.user(username);
                    }
                    if (StringTool.isNotBlank(password)) {
                        configBuilder.password(password);
                    }
                    redisClient = RedisClient.builder()
                            .hostAndPort(host, port)
                            .clientConfig(configBuilder.build())
                            .build();
                }
            }
        }
        return redisClient;
    }

}
