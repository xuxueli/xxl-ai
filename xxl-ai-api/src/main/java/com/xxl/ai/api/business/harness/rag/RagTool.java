package com.xxl.ai.api.business.harness.rag;

import com.xxl.ai.api.business.harness.model.LlmModelFactory;
import com.xxl.ai.api.business.harness.tool.ToolCallListener;
import com.xxl.ai.api.business.knowledge.mapper.KnowledgeBaseMapper;
import com.xxl.ai.api.business.knowledge.mapper.KnowledgeDocMapper;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeBase;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeDoc;
import com.xxl.ai.api.business.supplier.enums.ModelTypeEnum;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.ai.api.business.supplier.service.SupplierService;
import com.xxl.tool.cache.CacheTool;
import com.xxl.tool.cache.iface.Cache;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.advisor.api.Advisor;
import org.springframework.ai.chat.client.advisor.vectorstore.QuestionAnswerAdvisor;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.ai.vectorstore.filter.Filter.Expression;
import org.springframework.ai.vectorstore.filter.FilterExpressionBuilder;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * RAG 工具抽象（harness，spring-ai 向量存储）
 *
 * 知识库向量化 / 检索 / 清理 / Advisor 装配一站式，内部收敛分片、嵌入模型解析、向量存储与会话隔离：
 *  - 向量化：分片 → Document（含 docId/chunkIndex 元数据）→ VectorStore.add（内部嵌入，先清旧向量）
 *  - 检索：VectorStore.similaritySearch，返回 {text,docId,chunkIndex,score}
 *  - 清理：按 docId 元数据过滤删除 / 失效向量存储缓存
 *  - Advisor：为对话装配 QuestionAnswerAdvisor 上下文注入
 *
 * 面向业务提供「知识库ID」与「知识库实体」两套入口；具体向量库由 {@code impl} 子包实现（Milvus / Redis），
 * 实例按知识库ID缓存复用，缓存条目记录嵌入模型配置指纹，指纹变化（供应商连接/模型配置变更）后自动重建。
 *
 * @author xxl-ai 2026-09-12
 */
public abstract class RagTool {

    /** 检索文档元数据：文档ID */
    protected static final String META_DOC_ID = "docId";
    /** 检索文档元数据：分片序号 */
    protected static final String META_CHUNK_INDEX = "chunkIndex";

    /** 向量存储缓存容量上限 */
    private static final int CACHE_MAX = 1000;
    /** 向量存储缓存有效期（毫秒）：定期过期刷新，避免长期持有陈旧实例 */
    private static final long CACHE_EXPIRE = 5 * 60 * 1000L;
    /** 默认检索数量 */
    private static final int DEFAULT_TOP_K = 5;

    private static final Logger logger = LoggerFactory.getLogger(RagTool.class);

    @Resource
    protected SupplierService supplierService;
    @Resource
    protected LlmModelFactory llmModelFactory;
    @Resource
    protected KnowledgeBaseMapper knowledgeBaseMapper;
    @Resource
    protected KnowledgeDocMapper knowledgeDocMapper;
    @Resource
    protected EmbeddingBatchingStrategy embeddingBatchingStrategy; /* 嵌入批处理策略 */

    /** 向量存储缓存（baseId → 配置指纹 + VectorStore），5min 过期 */
    private final Cache<Long, VectorStoreEntry> vectorStoreCache = CacheTool.<Long, VectorStoreEntry>newLRUCache(CACHE_MAX)
            .expireAfterWrite(CACHE_EXPIRE)
            .build();

    // ==================== 面向知识库ID的入口 ====================

    /**
     * 文档向量化（按知识库ID）
     *
     * @param baseId  知识库ID
     * @param docId   文档ID
     * @param content 文档内容
     *
     * @return 分片数
     */
    public int vectorize(long baseId, long docId, String content) {
        return vectorize(requireBase(baseId), docId, content);
    }

    /**
     * 向量检索（按知识库ID）
     *
     * @param baseId 知识库ID
     * @param query  检索内容
     * @param topK   检索数量（<=0 则按知识库配置或缺省值 DEFAULT_TOP_K）
     *
     * @return 命中记录 [{text, docId, chunkIndex, score}]
     */
    public List<Map<String, Object>> search(long baseId, String query, int topK) {
        return search(requireBase(baseId), query, topK);
    }

    /**
     * 清理知识库下全部文档的向量（知识库删除时调用）
     */
    public void deleteByBase(long baseId) {
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(baseId);
        if (knowledgeBase == null) {
            return;
        }
        List<Long> docIdList = new ArrayList<>();
        List<KnowledgeDoc> docList = knowledgeDocMapper.listByBase(baseId);
        if (CollectionTool.isNotEmpty(docList)) {
            for (KnowledgeDoc doc : docList) {
                docIdList.add(doc.getId());
            }
        }
        deleteByDocs(baseId, docIdList);
    }

    /**
     * 批量清理文档向量（文档删除/内容变更时调用，docIds 为空则仅失效缓存）
     */
    public void deleteByDocs(long baseId, List<Long> docIds) {
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(baseId);
        if (knowledgeBase == null) {
            return;
        }
        if (CollectionTool.isNotEmpty(docIds)) {
            // 向量存储只解析一次，避免逐文档重复加载模型配置；初始化失败按静默跳过处理
            VectorStore vectorStore = null;
            try {
                vectorStore = resolveVectorStore(knowledgeBase);
            } catch (Exception e) {
                logger.warn("知识库向量存储解析失败, baseId={}, err={}", baseId, e.getMessage());
            }
            for (Long docId : docIds) {
                if (docId != null && docId > 0) {
                    deleteByDoc(vectorStore, docId);
                }
            }
        }
        logger.debug("知识库向量清理完成, baseId={}, count={}", baseId, docIds == null ? 0 : docIds.size());
    }

    /**
     * 失效知识库向量存储缓存（知识库删除时调用）
     */
    public void evict(long baseId) {
        vectorStoreCache.remove(baseId);
    }

    // ==================== 面向知识库实体的向量操作 ====================

    /**
     * 文档向量化：分片 → 嵌入 → 写入向量库（先清理旧向量再写入，支持重复向量化）
     *
     * @param kb      知识库（需已配置嵌入供应商/模型）
     * @param docId   文档ID
     * @param content 文档内容
     *
     * @return 分片数
     * @throws IllegalArgumentException 内容为空 / 未配置嵌入模型 / 无可分片内容
     * @throws IllegalStateException    向量写入失败
     */
    public int vectorize(KnowledgeBase kb, long docId, String content) {

        if (StringTool.isBlank(content)) {
            throw new IllegalArgumentException("文档内容为空，无法向量化");
        }
        // 解析知识库向量存储（未配置嵌入模型时拒绝）
        VectorStore vectorStore = resolveVectorStore(kb);
        if (vectorStore == null) {
            throw new IllegalArgumentException("知识库未配置有效的向量化模型，请先配置");
        }
        // 1、文本分片
        List<String> chunks = split(content, kb.getChunkSize(), kb.getChunkOverlap());
        if (CollectionTool.isEmpty(chunks)) {
            throw new IllegalArgumentException("文档无可分片内容");
        }

        try {
            // 清理旧向量，支持重复向量化
            deleteByDoc(vectorStore, docId);

            // 2、文本分片 → Document（含 docId/chunkIndex 元数据）
            List<Document> documents = new ArrayList<>(chunks.size());
            for (int i = 0; i < chunks.size(); i++) {
                documents.add(buildDocument(docId, i, chunks.get(i)));
            }

            // 3、写入向量库（内部嵌入，实现类可追加写入校验）
            addDocuments(vectorStore, docId, documents);
            return chunks.size();
        } catch (Exception e) {
            logger.warn("文档向量化失败, docId={}, err={}", docId, e.getMessage());
            throw new IllegalStateException("向量化失败：" + e.getMessage(), e);
        }
    }

    /**
     * 向量检索：按查询文本召回知识库相关内容分片
     *
     * @param kb    知识库（需已配置嵌入供应商/模型）
     * @param query 检索内容
     * @param topK  检索数量（&lt;=0 则按知识库配置或缺省值 DEFAULT_TOP_K）
     *
     * @return 命中记录 [{text, docId, chunkIndex, score}]
     * @throws IllegalArgumentException 检索内容为空 / 未配置嵌入模型
     * @throws IllegalStateException    检索失败
     */
    public List<Map<String, Object>> search(KnowledgeBase kb, String query, int topK) {

        if (StringTool.isBlank(query)) {
            throw new IllegalArgumentException("检索内容不能为空");
        }
        // 解析知识库向量存储（未配置嵌入模型时拒绝）
        VectorStore vectorStore = resolveVectorStore(kb);
        if (vectorStore == null) {
            throw new IllegalArgumentException("知识库未配置有效的向量化模型，请先配置");
        }
        try {
            // 1、向量化检索 topK
            int limit = topK > 0 ? topK : defaultTopK(kb);
            List<Document> documents = vectorStore.similaritySearch(SearchRequest.builder()
                    .query(query)
                    .topK(limit)
                    .build());
            List<Map<String, Object>> result = new ArrayList<>();
            // 2、处理检索结果
            if (CollectionTool.isNotEmpty(documents)) {
                for (Document document : documents) {
                    Map<String, Object> item = new HashMap<>();
                    item.put("text", document.getText());
                    item.put("docId", document.getMetadata().get(META_DOC_ID));
                    item.put("chunkIndex", document.getMetadata().get(META_CHUNK_INDEX));
                    item.put("score", document.getScore() != null ? document.getScore() : 0.0d);
                    result.add(item);
                }
            }
            return result;
        } catch (Exception e) {
            logger.warn("知识库向量检索失败, baseId={}, err={}", kb.getId(), e.getMessage());
            throw new IllegalStateException("向量检索失败：" + e.getMessage(), e);
        }
    }

    /**
     * 按文档ID删除向量（容错静默）
     *
     * @param vectorStore 向量存储实例（可为 null，表示解析失败或未配置嵌入模型）
     * @param docId       文档ID
     */
    private void deleteByDoc(VectorStore vectorStore, long docId) {
        if (vectorStore == null) {
            return;
        }
        try {
            Expression expression = new FilterExpressionBuilder().eq(META_DOC_ID, docId).build();
            vectorStore.delete(expression);
        } catch (Exception e) {
            logger.warn("清理文档向量失败, docId={}, err={}", docId, e.getMessage());
        }
    }

    // ==================== 面向知识库的 RAG Advisor 构建 ====================

    /**
     * 为知识库构建 RAG Advisor（QuestionAnswerAdvisor，检索上下文自动注入系统提示）
     *
     * @param listener 工具轨迹监听器（可空）：非空时把检索过程作为知识库事件回传
     * @return RAG Advisor；知识库未配置嵌入模型时返回 null
     */
    public Advisor buildRagAdvisor(KnowledgeBase kb, ToolCallListener listener) {
        // 解析知识库向量存储
        VectorStore vectorStore = resolveVectorStore(kb);
        if (vectorStore == null) {
            return null;
        }
        // 构建 QuestionAnswerAdvisor，检索上下文自动注入系统提示
        QuestionAnswerAdvisor advisor = QuestionAnswerAdvisor.builder(vectorStore)
                .searchRequest(SearchRequest.builder().topK(defaultTopK(kb)).build())
                .build();
        if (listener == null) {
            return advisor;
        }
        // 包装为 RagTraceAdvisor，检索过程作为知识库事件回传
        return new RagTraceAdvisor(advisor, kb.getName(), listener);
    }

    // ==================== 内部实现（嵌入模型 / 向量存储 / 分片） ====================

    /**
     * 构建知识库向量存储（具体向量库由实现类装配）
     *
     * @param kb      知识库（需已配置嵌入供应商/模型）
     * @param runtime 知识库嵌入模型运行时配置
     *
     * @return 向量存储
     */
    protected abstract VectorStore buildVectorStore(KnowledgeBase kb, SupplierRuntime runtime);

    /**
     * 写入向量文档；实现类可覆盖以追加写入后的校验（缺省直接写入）
     *
     * @param vectorStore 向量存储
     * @param docId       文档ID
     * @param documents   待写入分片
     */
    protected void addDocuments(VectorStore vectorStore, long docId, List<Document> documents) {
        vectorStore.add(documents);
    }

    // ==================== 内部工具方法（知识库/嵌入模型解析） ====================

    /**
     * 加载知识库（不存在抛异常）
     */
    private KnowledgeBase requireBase(long baseId) {
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(baseId);
        if (knowledgeBase == null) {
            throw new IllegalArgumentException("知识库不存在");
        }
        return knowledgeBase;
    }

    /**
     * 解析知识库向量存储：按知识库ID缓存，嵌入模型配置指纹变化后自动重建
     *
     * @param kb 知识库（需已配置嵌入供应商/模型）
     * @return 向量存储；知识库未配置有效嵌入模型时返回 null
     */
    private VectorStore resolveVectorStore(KnowledgeBase kb) {

        // 加载知识库嵌入模型运行时配置
        SupplierRuntime runtime = loadEmbeddingRuntime(kb);
        if (runtime == null) {
            return null;
        }

        // 解析向量存储缓存：按知识库ID缓存，嵌入模型配置指纹变化后自动重建
        String fingerprint = llmModelFactory.configFingerprint(runtime);
        VectorStoreEntry entry = vectorStoreCache.getIfPresent(kb.getId());
        if (entry != null && entry.fingerprint.equals(fingerprint)) {
            return entry.store;
        }

        // 构建向量存储并缓存
        VectorStore store = buildVectorStore(kb, runtime);
        vectorStoreCache.put(kb.getId(), new VectorStoreEntry(fingerprint, store));
        return store;
    }

    /**
     * 加载知识库嵌入模型的运行时配置（未配置嵌入供应商/模型或配置无效时返回 null）
     */
    private SupplierRuntime loadEmbeddingRuntime(KnowledgeBase kb) {
        // 基础校验
        if (kb == null || kb.getEmbedSupplierId() == 0 || kb.getEmbedModelId() == 0) {
            return null;
        }
        try {
            // 加载知识库嵌入模型运行时配置
            Response<SupplierRuntime> runtimeResp = supplierService.loadRuntime(kb.getSpaceId(),
                    kb.getEmbedSupplierId(), kb.getEmbedModelId());
            if (!runtimeResp.isSuccess() || runtimeResp.getData() == null) {
                logger.warn("知识库嵌入模型加载失败, baseId={}, err={}", kb.getId(), runtimeResp.getMsg());
                return null;
            }
            // 检查模型类型是否为嵌入模型
            SupplierRuntime runtime = runtimeResp.getData();
            if (!ModelTypeEnum.isEmbedding(runtime.getModelType())) {
                logger.warn("知识库嵌入模型配置错误（非嵌入模型）, baseId={}", kb.getId());
                return null;
            }
            return runtime;
        } catch (Exception e) {
            logger.warn("知识库嵌入模型加载异常, baseId={}, err={}", kb.getId(), e.getMessage());
            return null;
        }
    }

    /**
     * 知识库默认检索数量
     */
    private int defaultTopK(KnowledgeBase knowledgeBase) {
        return knowledgeBase == null || knowledgeBase.getTopK() <= 0 ? DEFAULT_TOP_K : knowledgeBase.getTopK();
    }

    /**
     * 构建检索文档（含 docId / chunkIndex 元数据）
     *
     * <pre>
     *      // 文档结构
     *      {
     *          "text": "分片文本",
     *          "metadata": {
     *              "docId": 123456789,
     *              "chunkIndex": 0
     *          }
     *      }
     * </pre>
     *
     * @param docId      文档ID
     * @param chunkIndex 分片序号
     * @param text       分片文本
     * @return 检索文档
     */
    private Document buildDocument(long docId, int chunkIndex, String text) {
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put(META_DOC_ID, docId);
        metadata.put(META_CHUNK_INDEX, chunkIndex);
        return new Document(text, metadata);
    }

    /**
     * 文本分片：段落优先 + 超长段落硬切 + 尾部 overlap
     *
     * 先按空行切段落，段落不足一个分片时按段落合并；单个段落超过分片大小时按字符硬切并保留 overlap，
     * 避免把连续语义切断在任意字符位置。
     *
     * @param content      文本内容
     * @param chunkSize    分片大小（字符数，最小 1）
     * @param chunkOverlap 分片重叠大小（字符数，最小 0，最大 chunkSize-1）
     * @return 分片列表
     */
    private static List<String> split(String content, int chunkSize, int chunkOverlap) {
        List<String> chunks = new ArrayList<>();
        if (content == null || content.isEmpty()) {
            return chunks;
        }
        int size = Math.max(chunkSize, 1);
        int overlap = Math.min(Math.max(chunkOverlap, 0), size - 1);
        String normalized = content.replace("\r\n", "\n").replace('\r', '\n');

        StringBuilder current = new StringBuilder();
        for (String paragraph : normalized.split("\n\\s*\n")) {
            String block = paragraph.strip();
            if (block.isEmpty()) {
                continue;
            }
            // 超长段落：先结束当前分片，再按字符硬切，分片间保留 overlap
            if (block.length() > size) {
                if (current.length() > 0) {
                    chunks.add(current.toString());
                    current.setLength(0);
                }
                splitLongBlock(block, size, overlap, chunks);
                continue;
            }
            // 当前分片仍放得下：按段落合并
            if (current.length() == 0 || current.length() + 2 + block.length() <= size) {
                if (current.length() > 0) {
                    current.append("\n\n");
                }
                current.append(block);
                continue;
            }
            // 放不下：结束当前分片，并从上一分片尾部带入 overlap
            String previous = current.toString();
            chunks.add(previous);
            current.setLength(0);
            int keep = Math.min(overlap, Math.max(0, size - block.length() - 2));
            if (keep > 0) {
                current.append(previous.substring(previous.length() - keep)).append("\n\n");
            }
            current.append(block);
        }
        if (current.length() > 0) {
            chunks.add(current.toString());
        }
        return chunks;
    }

    /**
     * 超长段落按字符硬切，相邻分片保留尾部 overlap
     */
    private static void splitLongBlock(String block, int size, int overlap, List<String> chunks) {
        int start = 0;
        while (start < block.length()) {
            int end = Math.min(start + size, block.length());
            chunks.add(block.substring(start, end));
            if (end >= block.length()) {
                break;
            }
            start = end - overlap;
        }
    }

    /**
     * 向量存储缓存条目：记录构建时的嵌入模型配置指纹，指纹变化即重建
     */
    private static class VectorStoreEntry {
        private final String fingerprint;
        private final VectorStore store;

        private VectorStoreEntry(String fingerprint, VectorStore store) {
            this.fingerprint = fingerprint;
            this.store = store;
        }
    }

}
