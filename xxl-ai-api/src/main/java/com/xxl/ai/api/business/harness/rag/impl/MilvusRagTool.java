package com.xxl.ai.api.business.harness.rag.impl;

import com.xxl.ai.api.business.harness.rag.RagTool;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeBase;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.tool.core.StringTool;
import io.milvus.client.MilvusServiceClient;
import io.milvus.param.ConnectParam;
import io.milvus.param.IndexType;
import io.milvus.param.MetricType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.ai.vectorstore.milvus.MilvusVectorStore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * RAG 工具 Milvus 实现（harness，spring-ai + Milvus）
 *
 * 每个知识库独立集合 kb_base_{baseId}（COSINE / FLAT），向量存储按知识库缓存复用；
 * 由 xxl-ai.rag.store=milvus 显式选择（缺省为 Redis）。
 *
 * @author xxl-ai 2026-12-13
 */
@Component
@ConditionalOnProperty(name = "xxl-ai.rag.store", havingValue = "milvus")
public class MilvusRagTool extends RagTool {

    private static final Logger logger = LoggerFactory.getLogger(MilvusRagTool.class);
    private static final int DEFAULT_EMBEDDING_DIMENSION = 1024;

    @Value("${xxl-ai.milvus.uri:http://127.0.0.1:19530}")
    private String uri;
    @Value("${xxl-ai.milvus.username:}")
    private String username;
    @Value("${xxl-ai.milvus.password:}")
    private String password;
    @Value("${xxl-ai.milvus.database:default}")
    private String database;

    /** Milvus 客户端（懒加载单例） */
    private volatile MilvusServiceClient milvusClient;

    @Override
    protected VectorStore buildVectorStore(KnowledgeBase kb, SupplierRuntime runtime) {
        long baseId = kb.getId();
        EmbeddingModel embeddingModel = llmModelFactory.buildEmbeddingModel(runtime);
        String collectionName = collectionName(baseId);

        // 探测嵌入模型维度：失败或结果无效时告警并回退默认维度
        int dimensions;
        try {
            dimensions = embeddingModel.dimensions();
            if (dimensions <= 0) {
                logger.warn("嵌入模型维度探测结果无效，使用兜底维度, collection={}, detected={}, fallback={}", collectionName, dimensions, DEFAULT_EMBEDDING_DIMENSION);
                dimensions = DEFAULT_EMBEDDING_DIMENSION;
            }
        } catch (Exception e) {
            dimensions = DEFAULT_EMBEDDING_DIMENSION;
            logger.warn("嵌入模型维度探测失败，使用兜底维度, collection={}, fallback={}, err={}", collectionName, dimensions, e.getMessage(), e);
        }

        // Milvus 向量存储构建（按知识库隔离集合）
        MilvusVectorStore store = MilvusVectorStore.builder(getMilvusClient(), embeddingModel)
                .databaseName(database)
                .collectionName(collectionName)
                .embeddingDimension(dimensions)
                .metricType(MetricType.COSINE)
                .indexType(IndexType.FLAT)
                .batchingStrategy(embeddingBatchingStrategy)
                .initializeSchema(true)
                .build();
        // 手动构建的实例不会触发 Spring 生命周期回调，需主动初始化（建集合 + 建索引 + 加载）
        try {
            store.afterPropertiesSet();
        } catch (Exception e) {
            throw new IllegalStateException("向量集合初始化失败, collection=" + collectionName, e);
        }
        logger.debug("向量存储构建完成, baseId={}", baseId);
        return store;
    }

    /**
     * 集合名称：按知识库隔离（知识库ID全局唯一）
     */
    private String collectionName(long baseId) {
        return "kb_base_" + baseId;
    }

    /**
     * 获取 Milvus 客户端（懒加载单例）
     */
    private MilvusServiceClient getMilvusClient() {
        if (milvusClient == null) {
            synchronized (this) {
                if (milvusClient == null) {
                    ConnectParam.Builder builder = ConnectParam.newBuilder()
                            .withUri(uri)
                            .withDatabaseName(database);
                    if (StringTool.isNotBlank(username)) {
                        builder.withAuthorization(username, password);
                    }
                    milvusClient = new MilvusServiceClient(builder.build());
                }
            }
        }
        return milvusClient;
    }

}
