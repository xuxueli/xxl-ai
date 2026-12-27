package com.xxl.ai.api.business.harness.rag;

import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.BatchingStrategy;
import org.springframework.ai.embedding.TokenCountBatchingStrategy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * 嵌入批处理策略：在 token 上限分批基础上限制单批条数，兼容嵌入服务批量限制
 *
 * @author xxl-ai 2026-12-27
 */
@Component
public class EmbeddingBatchingStrategy implements BatchingStrategy {

    private final int maxBatchSize; /* 单批最大条数（<=0 不限制条数） */
    private final BatchingStrategy tokenBatchingStrategy = new TokenCountBatchingStrategy(); /* token 上限分批策略 */

    public EmbeddingBatchingStrategy(@Value("${xxl-ai.rag.embedding.max-batch-size:10}") int maxBatchSize) {
        this.maxBatchSize = maxBatchSize;
    }

    /* 分批：先按 token 上限分批，再按单批条数切分，保持文档顺序 */
    @Override
    public List<List<Document>> batch(List<Document> documents) {
        // 1、按 token 上限分批（单条大分片仍由 TokenCountBatchingStrategy 保护）
        List<List<Document>> tokenBatches = tokenBatchingStrategy.batch(documents);
        if (maxBatchSize <= 0) {
            return tokenBatches;
        }
        // 2、按单批条数切分（子列表为原列表视图，顺序不变）
        List<List<Document>> batches = new ArrayList<>();
        for (List<Document> tokenBatch : tokenBatches) {
            for (int i = 0; i < tokenBatch.size(); i += maxBatchSize) {
                batches.add(tokenBatch.subList(i, Math.min(i + maxBatchSize, tokenBatch.size())));
            }
        }
        return batches;
    }

}
