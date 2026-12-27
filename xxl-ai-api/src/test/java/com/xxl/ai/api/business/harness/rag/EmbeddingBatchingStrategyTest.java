package com.xxl.ai.api.business.harness.rag;

import org.junit.jupiter.api.Test;
import org.springframework.ai.document.Document;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * EmbeddingBatchingStrategy 单元测试（单批条数限制与顺序保持）
 *
 * @author xxl-ai 2026-12-27
 */
public class EmbeddingBatchingStrategyTest {

    @Test
    void limitBatchSizeAndKeepOrder() {
        List<Document> documents = documents(25);

        List<List<Document>> batches = new EmbeddingBatchingStrategy(10).batch(documents);

        // 25 条短文档未超 token 上限，按条数切分为 10 / 10 / 5
        assertEquals(List.of(10, 10, 5), batches.stream().map(List::size).toList());
        List<Document> flattened = new ArrayList<>();
        batches.forEach(flattened::addAll);
        assertEquals(documents, flattened);
    }

    @Test
    void noLimitWhenNonPositive() {
        List<Document> documents = documents(25);

        List<List<Document>> batches = new EmbeddingBatchingStrategy(0).batch(documents);

        assertEquals(1, batches.size());
        assertEquals(25, batches.get(0).size());
    }

    @Test
    void keepTokenLimitBatching() {
        String text = "hello ".repeat(4000);
        List<Document> documents = List.of(new Document(text), new Document(text));

        // 两条均未超单条 token 上限，但合计超过单批 token 上限，仍应按 token 拆为两批
        List<List<Document>> batches = new EmbeddingBatchingStrategy(10).batch(documents);

        assertEquals(List.of(1, 1), batches.stream().map(List::size).toList());
    }

    private List<Document> documents(int count) {
        List<Document> documents = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            documents.add(new Document("doc-" + i, Map.of("chunkIndex", i)));
        }
        return documents;
    }

}
