package com.xxl.ai.api.business.knowledge.service.impl;

import com.xxl.ai.api.business.harness.rag.DocumentParseTool;
import com.xxl.ai.api.business.harness.rag.KnowledgePathTool;
import com.xxl.ai.api.business.harness.rag.RagTool;
import com.xxl.ai.api.business.knowledge.mapper.KnowledgeBaseMapper;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeBase;
import com.xxl.ai.api.business.knowledge.enums.DocFileTypeEnum;
import com.xxl.ai.api.business.knowledge.enums.DocStatusEnum;
import com.xxl.ai.api.business.knowledge.mapper.KnowledgeDocMapper;
import com.xxl.ai.api.business.knowledge.model.adaptor.KnowledgeDocAdaptor;
import com.xxl.ai.api.business.knowledge.model.dto.KnowledgeDocDTO;
import com.xxl.ai.api.business.knowledge.model.dto.KnowledgeDocFileDTO;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeDoc;
import com.xxl.ai.api.business.knowledge.service.KnowledgeDocService;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 知识文档 Service 实现
 *
 * 元数据 CRUD / 上传落盘 / 下载 / 向量化编排保留在本模块；解析与路径由 harness 工具提供，
 * 向量化底层能力委托 {@link RagTool}。
 *
 * @author xxl-ai 2026-09-05
 */
@Service
public class KnowledgeDocServiceImpl implements KnowledgeDocService {

    private static final Logger logger = LoggerFactory.getLogger(KnowledgeDocServiceImpl.class);

    /** 单文件上传上限：与 spring.servlet.multipart.max-file-size 保持一致 */
    private static final long MAX_UPLOAD_BYTES = 20 * 1024 * 1024L;
    /** 文档名称最大长度：与 xxl_ai_knowledge_doc.name VARCHAR(200) 一致 */
    private static final int NAME_MAX_LENGTH = 200;

    @Resource
    private KnowledgeDocMapper knowledgeDocMapper;
    @Resource
    private KnowledgeBaseMapper knowledgeBaseMapper;
    @Resource
    private RagTool ragTool;
    @Resource
    private DocumentParseTool documentParseTool;
    @Resource
    private KnowledgePathTool knowledgePathTool;

    /**
     * 分页查询文档列表
     */
    @Override
    public PageModel<KnowledgeDocDTO> pageList(long baseId, int offset, int pagesize, String name, int status) {
        List<KnowledgeDoc> pageList = knowledgeDocMapper.pageList(baseId, offset, pagesize, name, status);
        int totalCount = knowledgeDocMapper.pageListCount(baseId, offset, pagesize, name, status);
        List<KnowledgeDocDTO> pageListDto = KnowledgeDocAdaptor.adapt2dto(pageList);
        PageModel<KnowledgeDocDTO> pageModel = new PageModel<>();
        pageModel.setData(pageListDto);
        pageModel.setTotal(totalCount);
        return pageModel;
    }

    /**
     * 按ID查询文档（校验空间归属）
     */
    @Override
    public Response<KnowledgeDoc> load(long spaceId, long id) {
        KnowledgeDoc knowledgeDoc = knowledgeDocMapper.load(id);
        if (knowledgeDoc == null || knowledgeDoc.getSpaceId() != spaceId) {
            return Response.ofFail("文档不存在或不属于当前空间");
        }
        return Response.ofSuccess(knowledgeDoc);
    }

    /**
     * 新增文档（粘贴文本）
     */
    @Override
    public Response<String> insert(long spaceId, KnowledgeDocDTO dto) {
        KnowledgeDoc knowledgeDoc = KnowledgeDocAdaptor.adapt(dto);
        if (knowledgeDoc == null || StringTool.isBlank(knowledgeDoc.getName())) {
            return Response.ofFail("文档名称不能为空");
        }
        if (StringTool.isBlank(knowledgeDoc.getContent())) {
            return Response.ofFail("文档内容不能为空");
        }
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(knowledgeDoc.getBaseId());
        if (knowledgeBase == null || knowledgeBase.getSpaceId() != spaceId) {
            return Response.ofFail("知识库不存在或不属于当前空间");
        }
        knowledgeDoc.setSpaceId(spaceId);
        knowledgeDoc.setStatus(DocStatusEnum.UNPROCESSED.getCode());
        knowledgeDoc.setChunkCount(0);
        knowledgeDocMapper.insert(knowledgeDoc);
        return Response.ofSuccess();
    }

    /**
     * 批量删除文档（连带清理向量）
     */
    @Override
    public Response<String> deleteByIds(long spaceId, List<Long> ids) {
        if (CollectionTool.isEmpty(ids)) {
            return Response.ofFail("请选择要删除的文档");
        }
        for (Long id : ids) {
            if (id == null || id <= 0) {
                continue;
            }
            KnowledgeDoc knowledgeDoc = knowledgeDocMapper.load(id);
            if (knowledgeDoc == null) {
                continue;
            }
            KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(knowledgeDoc.getBaseId());
            if (knowledgeBase != null && knowledgeBase.getSpaceId() == spaceId) {
                ragTool.deleteByDocs(knowledgeDoc.getBaseId(), List.of(id));
                // 清理原文件：名称可修改，按文档ID + 枚举后缀定位
                DocFileTypeEnum fileType = DocFileTypeEnum.ofSuffix(knowledgeDoc.getFileType());
                if (fileType != null) {
                    knowledgePathTool.deleteDocFile(spaceId, knowledgeDoc.getBaseId(), id, fileType.getSuffix());
                }
            }
        }
        int ret = knowledgeDocMapper.deleteByIds(ids);
        return ret > 0 ? Response.ofSuccess() : Response.ofFail();
    }

    /**
     * 更新文档（内容变更后状态重置为未处理，需重新向量化）
     */
    @Override
    public Response<String> update(long spaceId, KnowledgeDocDTO dto) {
        KnowledgeDoc knowledgeDoc = KnowledgeDocAdaptor.adapt(dto);
        if (knowledgeDoc == null || StringTool.isBlank(knowledgeDoc.getName())) {
            return Response.ofFail("文档名称不能为空");
        }
        KnowledgeDoc existDoc = knowledgeDocMapper.load(knowledgeDoc.getId());
        if (existDoc == null || existDoc.getSpaceId() != spaceId) {
            return Response.ofFail("文档不存在或不属于当前空间");
        }
        boolean contentChanged = existDoc.getContent() == null
                || !existDoc.getContent().equals(knowledgeDoc.getContent());
        if (contentChanged) {
            knowledgeDoc.setStatus(DocStatusEnum.UNPROCESSED.getCode());
            knowledgeDoc.setChunkCount(0);
            KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(existDoc.getBaseId());
            if (knowledgeBase != null && knowledgeBase.getSpaceId() == existDoc.getSpaceId()) {
                ragTool.deleteByDocs(existDoc.getBaseId(), List.of(existDoc.getId()));
            }
        }
        int ret = knowledgeDocMapper.update(knowledgeDoc);
        return ret > 0 ? Response.ofSuccess() : Response.ofFail();
    }

    /**
     * 上传文档（doc/docx/ppt/pptx/pdf/txt/md，保留原文件）
     */
    @Override
    public Response<String> upload(long spaceId, long baseId, MultipartFile file) {

        // 校验文件
        if (file == null || file.isEmpty()) {
            return Response.ofFail("请选择要上传的文件");
        }
        String filename = file.getOriginalFilename();
        DocFileTypeEnum fileType = DocFileTypeEnum.ofFileName(filename);
        if (fileType == null) {
            return Response.ofFail("仅支持 .doc / .docx / .ppt / .pptx / .pdf / .txt / .md 文件");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            return Response.ofFail("文件大小不能超过 20MB");
        }

        // 校验知识库归属
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(baseId);
        if (knowledgeBase == null || knowledgeBase.getSpaceId() != spaceId) {
            return Response.ofFail("知识库不存在或不属于当前空间");
        }

        // 先落临时文件，解析成功且入库后再移动到知识库目录，避免产生孤儿文件
        Path tmpFile = knowledgePathTool.uploadTmpDir(spaceId).resolve(UUID.randomUUID() + "." + fileType.getSuffix());
        long docId = 0;
        try {
            // 解析文档内容
            Files.createDirectories(tmpFile.getParent());
            file.transferTo(tmpFile);
            String content = documentParseTool.parse(tmpFile);

            // 文档入库
            KnowledgeDoc knowledgeDoc = new KnowledgeDoc();
            knowledgeDoc.setSpaceId(spaceId);
            knowledgeDoc.setBaseId(baseId);
            knowledgeDoc.setName(resolveDocName(filename));
            knowledgeDoc.setContent(content);
            knowledgeDoc.setFileType(fileType.getSuffix());
            knowledgeDoc.setStatus(DocStatusEnum.UNPROCESSED.getCode());
            knowledgeDoc.setChunkCount(0);
            if (knowledgeDocMapper.insert(knowledgeDoc) <= 0) {
                return Response.ofFail("文档保存失败");
            }
            docId = knowledgeDoc.getId();

            // 移动到知识库目录
            Path target = knowledgePathTool.docFile(spaceId, baseId, docId, fileType.getSuffix());
            Files.createDirectories(target.getParent());
            Files.move(tmpFile, target, StandardCopyOption.REPLACE_EXISTING);
            return Response.ofSuccess();
        } catch (IllegalArgumentException e) {
            return Response.ofFail(e.getMessage());
        } catch (Exception e) {
            logger.warn("文档上传失败, baseId={}, name={}, err={}", baseId, filename, e.getMessage());
            // 入库后移动失败：回滚文档记录，避免存在无原文件的脏数据
            if (docId > 0) {
                knowledgeDocMapper.delete(docId);
            }
            return Response.ofFail("文档上传失败：" + e.getMessage());
        } finally {
            try {
                // 清理临时文件，避免占用空间
                Files.deleteIfExists(tmpFile);
            } catch (IOException e) {
                logger.warn("文档上传临时文件清理失败, file={}, err={}", tmpFile, e.getMessage());
            }
        }
    }

    /**
     * 下载原文件信息（校验空间归属与文件存在性）
     */
    @Override
    public KnowledgeDocFileDTO download(long spaceId, long docId) {
        // 校验文档归属与原文件存在性
        KnowledgeDoc knowledgeDoc = knowledgeDocMapper.load(docId);
        if (knowledgeDoc == null || knowledgeDoc.getSpaceId() != spaceId) {
            throw new IllegalArgumentException("文档不存在或不属于当前空间");
        }
        DocFileTypeEnum fileType = DocFileTypeEnum.ofSuffix(knowledgeDoc.getFileType());
        if (fileType == null) {
            throw new IllegalArgumentException("该文档没有原文件");
        }

        // 原文件路径：按文档ID + 枚举后缀定位，避免名称修改导致找不到原文件
        Path file = knowledgePathTool.docFile(spaceId, knowledgeDoc.getBaseId(), docId, fileType.getSuffix());
        if (!Files.isRegularFile(file)) {
            throw new IllegalArgumentException("原文件不存在");
        }

        // 构建下载信息 DTO
        KnowledgeDocFileDTO dto = new KnowledgeDocFileDTO();
        dto.setPath(file);
        dto.setFileName(resolveDownloadName(knowledgeDoc.getName(), fileType));
        dto.setMimeType(fileType.getMimeType());
        try {
            dto.setSize(Files.size(file));
        } catch (IOException e) {
            dto.setSize(0);
        }
        return dto;
    }

    /**
     * 文档名称：默认取上传文件名（不含扩展名），超长截断
     */
    private String resolveDocName(String filename) {
        String name = filename == null ? "" : filename.trim().replace('\\', '/');
        int slash = name.lastIndexOf('/');
        if (slash >= 0) {
            name = name.substring(slash + 1);
        }
        int dot = name.lastIndexOf('.');
        if (dot > 0) {
            name = name.substring(0, dot);
        }
        if (StringTool.isBlank(name)) {
            name = "document";
        }
        if (name.length() > NAME_MAX_LENGTH) {
            name = name.substring(0, NAME_MAX_LENGTH);
        }
        return name;
    }

    /**
     * 下载文件名：统一使用枚举后缀，名称自带其他已知后缀时替换
     */
    private String resolveDownloadName(String name, DocFileTypeEnum fileType) {
        String suffix = "." + fileType.getSuffix();
        if (StringTool.isBlank(name)) {
            return "document" + suffix;
        }
        String fileName = name.trim();
        if (fileName.toLowerCase().endsWith(suffix)) {
            return fileName;
        }
        if (DocFileTypeEnum.ofFileName(fileName) != null) {
            fileName = fileName.substring(0, fileName.lastIndexOf('.'));
        }
        return fileName + suffix;
    }

    /**
     * 向量化：校验归属 → 分片嵌入写入（harness 工具）→ 回写状态与分片数
     */
    @Override
    public Response<String> vectorize(long spaceId, long docId) {
        KnowledgeDoc knowledgeDoc = knowledgeDocMapper.load(docId);
        if (knowledgeDoc == null || knowledgeDoc.getSpaceId() != spaceId) {
            return Response.ofFail("文档不存在或不属于当前空间");
        }
        return vectorizeDoc(spaceId, knowledgeDoc);
    }

    /**
     * 整个知识库批量向量化：遍历库下文档逐个向量化
     */
    @Override
    public Response<String> vectorizeByBase(long spaceId, long baseId) {
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(baseId);
        if (knowledgeBase == null || knowledgeBase.getSpaceId() != spaceId) {
            return Response.ofFail("知识库不存在或不属于当前空间");
        }
        if (!hasEmbedModel(knowledgeBase)) {
            return Response.ofFail("知识库未配置向量化模型，请先配置");
        }
        List<KnowledgeDoc> docList = knowledgeDocMapper.listByBase(baseId);
        if (CollectionTool.isEmpty(docList)) {
            return Response.ofFail("知识库下暂无文档");
        }
        int successCount = 0;
        int failCount = 0;
        for (KnowledgeDoc doc : docList) {
            // 跳过空内容文档
            if (StringTool.isBlank(doc.getContent())) {
                continue;
            }
            Response<String> ret = vectorizeDoc(spaceId, doc);
            if (ret.isSuccess()) {
                successCount++;
            } else {
                failCount++;
                logger.warn("知识库批量向量化失败, baseId={}, docId={}, err={}", baseId, doc.getId(), ret.getMsg());
            }
        }
        return Response.ofSuccess("向量化完成：成功 " + successCount + " 个，失败 " + failCount + " 个");
    }

    /**
     * 单文档向量化核心逻辑：校验归属与模型配置 → harness 工具向量化 → 回写文档状态
     */
    private Response<String> vectorizeDoc(long spaceId, KnowledgeDoc knowledgeDoc) {
        long docId = knowledgeDoc.getId();
        if (StringTool.isBlank(knowledgeDoc.getContent())) {
            return Response.ofFail("文档内容为空，无法向量化");
        }
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(knowledgeDoc.getBaseId());
        if (knowledgeBase == null || knowledgeBase.getSpaceId() != spaceId) {
            return Response.ofFail("知识库不存在或不属于当前空间");
        }
        if (!hasEmbedModel(knowledgeBase)) {
            knowledgeDoc.setStatus(DocStatusEnum.FAILED.getCode());
            knowledgeDocMapper.update(knowledgeDoc);
            return Response.ofFail("知识库未配置向量化模型，请先配置");
        }
        try {
            int chunkCount = ragTool.vectorize(knowledgeDoc.getBaseId(), docId, knowledgeDoc.getContent());
            knowledgeDoc.setChunkCount(chunkCount);
            knowledgeDoc.setStatus(DocStatusEnum.VECTORIZED.getCode());
            knowledgeDocMapper.update(knowledgeDoc);
            return Response.ofSuccess("向量化成功，共 " + chunkCount + " 个分片");
        } catch (Exception e) {
            logger.warn("文档向量化失败, docId={}, err={}", docId, e.getMessage());
            knowledgeDoc.setStatus(DocStatusEnum.FAILED.getCode());
            knowledgeDocMapper.update(knowledgeDoc);
            return Response.ofFail("向量化失败：" + e.getMessage());
        }
    }

    /**
     * 知识库是否已配置向量化模型
     */
    private boolean hasEmbedModel(KnowledgeBase knowledgeBase) {
        return knowledgeBase.getEmbedSupplierId() != 0 && knowledgeBase.getEmbedModelId() != 0;
    }

    /**
     * 查询知识库下文档列表
     */
    @Override
    public List<KnowledgeDoc> listByBase(long baseId) {
        return knowledgeDocMapper.listByBase(baseId);
    }

    /**
     * 向量检索：校验归属 → harness 工具检索
     */
    @Override
    public Response<List<Map<String, Object>>> search(long spaceId, long baseId, String query, int topK) {
        if (StringTool.isBlank(query)) {
            return Response.ofFail("检索内容不能为空");
        }
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(baseId);
        if (knowledgeBase == null || knowledgeBase.getSpaceId() != spaceId) {
            return Response.ofFail("知识库不存在或不属于当前空间");
        }
        try {
            return Response.ofSuccess(ragTool.search(baseId, query, topK));
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

}
