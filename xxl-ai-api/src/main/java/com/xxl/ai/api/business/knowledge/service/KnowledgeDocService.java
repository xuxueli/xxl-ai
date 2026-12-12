package com.xxl.ai.api.business.knowledge.service;

import com.xxl.ai.api.business.knowledge.model.dto.KnowledgeDocDTO;
import com.xxl.ai.api.business.knowledge.model.dto.KnowledgeDocFileDTO;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeDoc;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

/**
 * 知识文档 Service
 *
 * 承载文档元数据 CRUD、原文件上传/下载及向量化/向量检索；解析与路径由 harness 工具提供。
 *
 * @author xxl-ai 2026-09-05
 */
public interface KnowledgeDocService {

    /**
     * 分页查询文档列表
     */
    PageModel<KnowledgeDocDTO> pageList(long baseId, int offset, int pagesize, String name, int status);

    /**
     * 按ID查询文档（校验空间归属）
     */
    Response<KnowledgeDoc> load(long spaceId, long id);

    /**
     * 新增文档（粘贴文本）
     */
    Response<String> insert(long spaceId, KnowledgeDocDTO dto);

    /**
     * 批量删除文档（连带清理向量）
     */
    Response<String> deleteByIds(long spaceId, List<Long> ids);

    /**
     * 更新文档（内容变更后状态重置为未处理）
     */
    Response<String> update(long spaceId, KnowledgeDocDTO dto);

    /**
     * 上传文档（doc/docx/ppt/pptx/pdf/txt/md，保留原文件）
     */
    Response<String> upload(long spaceId, long baseId, MultipartFile file);

    /**
     * 下载原文件信息（校验空间归属，文件不存在抛异常）
     */
    KnowledgeDocFileDTO download(long spaceId, long docId);

    /**
     * 向量化：分片 → 嵌入 → 写入向量库
     */
    Response<String> vectorize(long spaceId, long docId);

    /**
     * 整个知识库批量向量化：遍历库下文档逐个向量化
     */
    Response<String> vectorizeByBase(long spaceId, long baseId);

    /**
     * 查询知识库下文档列表
     */
    List<KnowledgeDoc> listByBase(long baseId);

    /**
     * 向量检索：按查询文本召回知识库相关内容分片
     */
    Response<List<Map<String, Object>>> search(long spaceId, long baseId, String query, int topK);

}
