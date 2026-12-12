package com.xxl.ai.api.business.harness.rag;

import com.xxl.ai.api.business.harness.runtime.RuntimePathTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.stream.Stream;

/**
 * 知识库文件目录（harness）
 *
 * 只负责知识库原文件路径解析与目录清理，不感知数据库与业务归属：
 *
 * <pre>
 * {xxl-ai.runtime.root}/space_{spaceId}/
 * ├── knowledge/
 * │   └── knowledge_{baseId}/
 * │       └── {docId}.doc/docx/ppt/pptx/pdf/txt/md
 * └── tmp/knowledge/upload/          # 上传临时文件，入库后移动、失败清理
 * </pre>
 *
 * @author xxl-ai 2026-12-13
 */
@Component
public class KnowledgePathTool {

    private static final Logger logger = LoggerFactory.getLogger(KnowledgePathTool.class);

    @Resource
    private RuntimePathTool runtimePathTool;

    /**
     * 空间知识库根目录：{space}/knowledge
     */
    public Path knowledgeRoot(long spaceId) {
        return runtimePathTool.spaceRoot(spaceId).resolve("knowledge");
    }

    /**
     * 知识库目录：{space}/knowledge/knowledge_{baseId}
     */
    public Path baseDir(long spaceId, long baseId) {
        return knowledgeRoot(spaceId).resolve("knowledge_" + baseId);
    }

    /**
     * 知识文档原文件：{space}/knowledge/knowledge_{baseId}/{docId}.{suffix}
     */
    public Path docFile(long spaceId, long baseId, long docId, String suffix) {
        return baseDir(spaceId, baseId).resolve(docId + "." + suffix);
    }

    /**
     * 知识文档上传临时目录：{space}/tmp/knowledge/upload
     */
    public Path uploadTmpDir(long spaceId) {
        return runtimePathTool.spaceRoot(spaceId).resolve("tmp").resolve("knowledge").resolve("upload");
    }

    /**
     * 删除文档原文件（文件不存在静默跳过）
     */
    public void deleteDocFile(long spaceId, long baseId, long docId, String suffix) {
        Path file = docFile(spaceId, baseId, docId, suffix);
        try {
            Files.deleteIfExists(file);
        } catch (IOException e) {
            logger.warn("知识库文档原文件删除失败, baseId={}, docId={}, err={}", baseId, docId, e.getMessage());
        }
    }

    /**
     * 删除知识库目录（整个知识库删除时调用，目录不存在静默跳过）
     */
    public void deleteBaseDir(long spaceId, long baseId) {
        Path dir = baseDir(spaceId, baseId);
        if (!Files.isDirectory(dir)) {
            return;
        }
        try (Stream<Path> stream = Files.walk(dir)) {
            for (Path item : stream.sorted(Comparator.reverseOrder()).toList()) {
                Files.deleteIfExists(item);
            }
        } catch (IOException e) {
            logger.warn("知识库目录删除失败, baseId={}, err={}", baseId, e.getMessage());
        }
    }

}
