package com.xxl.ai.api.business.harness.rag;

import com.xxl.tool.core.StringTool;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.document.Document;
import org.springframework.ai.reader.ExtractedTextFormatter;
import org.springframework.ai.reader.tika.TikaDocumentReader;
import org.springframework.core.io.FileSystemResource;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.util.List;

/**
 * 文档解析工具（harness，Apache Tika）
 *
 * 负责知识库原文件的纯文本提取与提取上限控制；不感知知识库归属与落库，由 business/knowledge 编排调用。
 * 支持 doc / docx / ppt / pptx / pdf / txt / md，扫描版 PDF 不含文本层时返回可读异常提示。
 *
 * @author xxl-ai 2026-12-13
 */
@Component
public class DocumentParseTool {

    private static final Logger logger = LoggerFactory.getLogger(DocumentParseTool.class);

    /** 单文档最大提取字符数：兼顾 MEDIUMTEXT 容量与解压炸弹防护 */
    private static final int MAX_CHARACTERS = 2_000_000;

    /**
     * 解析文档为纯文本
     *
     * @param file 已落盘的原文件
     * @return 提取文本
     * @throws IllegalArgumentException 文本为空 / 超过提取上限 / 解析失败
     */
    public String parse(Path file) {
        try {
            List<Document> documents = new TikaDocumentReader(new FileSystemResource(file),
                    MAX_CHARACTERS, ExtractedTextFormatter.defaults()).get();
            String text = documents.isEmpty() ? null : documents.get(0).getText();
            if (StringTool.isBlank(text)) {
                throw new IllegalArgumentException("未解析出文本内容（扫描版 PDF 需要 OCR，暂不支持）");
            }
            return text;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (IllegalStateException e) {
            // Tika 提取超过上限时抛出写限制异常
            logger.warn("文档解析超过字符上限, file={}, err={}", file, e.getMessage());
            throw new IllegalArgumentException("文档解析内容超过上限（" + MAX_CHARACTERS + " 字符）");
        } catch (Exception e) {
            logger.warn("文档解析失败, file={}, err={}", file, e.getMessage());
            throw new IllegalArgumentException("文档解析失败：" + e.getMessage());
        }
    }

}
