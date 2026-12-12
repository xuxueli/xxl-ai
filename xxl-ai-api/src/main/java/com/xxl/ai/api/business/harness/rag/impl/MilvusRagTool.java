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
        MilvusVectorStore store = MilvusVectorStore.builder(getMilvusClient(), llmModelFactory.buildEmbeddingModel(runtime))
                .databaseName(database)
                .collectionName(collectionName(baseId))
                .metricType(MetricType.COSINE)
                .indexType(IndexType.FLAT)
                .initializeSchema(true)
                .build();
        // 手动构建的实例不会触发 Spring 生命周期回调，需主动初始化（建集合 + 建索引 + 加载）
        try {
            store.afterPropertiesSet();
        } catch (Exception e) {
            throw new IllegalStateException("向量集合初始化失败, collection=" + collectionName(baseId), e);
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
