package com.xxl.ai.api.business.knowledge.controller;

import com.xxl.ai.api.business.knowledge.model.dto.KnowledgeDocDTO;
import com.xxl.ai.api.business.knowledge.model.dto.KnowledgeDocFileDTO;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeDoc;
import com.xxl.ai.api.business.knowledge.service.KnowledgeDocService;
import com.xxl.ai.api.business.space.model.SpaceContext;
import com.xxl.ai.api.business.space.service.SpaceService;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * 知识文档 Controller：文档管理（标准 CRUD + 上传 + 下载 + 向量化/检索）
 *
 * 承载文档元数据 CRUD、原文件上传/下载及向量化/向量检索入口；解析与向量化实现委托 harness。
 *
 * @author xxl-ai 2026-09-05
 */
@RestController
@RequestMapping("/knowledge/doc")
public class KnowledgeDocController {

    @Resource
    private KnowledgeDocService knowledgeDocService;
    @Resource
    private SpaceService spaceService;

    /**
     * 分页查询文档列表
     */
    @RequestMapping("/pageList")
    @XxlSso(permission = "knowledge:doc")
    public Response<PageModel<KnowledgeDocDTO>> pageList(HttpServletRequest request,
                                                         @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                         @RequestParam("baseId") long baseId,
                                                         @RequestParam(required = false, defaultValue = "0") int offset,
                                                         @RequestParam(required = false, defaultValue = "10") int pagesize,
                                                         String name,
                                                         @RequestParam(required = false, defaultValue = "-1") int status) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        PageModel<KnowledgeDocDTO> pageModel = knowledgeDocService.pageList(baseId, offset, pagesize, name, status);
        return Response.ofSuccess(pageModel);
    }

    /**
     * Load查询（按ID查询单条文档，含正文）
     */
    @RequestMapping("/load")
    @XxlSso(permission = "knowledge:doc")
    public Response<KnowledgeDoc> load(HttpServletRequest request,
                                       @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                       @RequestParam("id") long id) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.load(spaceResp.getData().getSpaceId(), id);
    }

    /**
     * 新增文档（粘贴文本）
     */
    @RequestMapping("/insert")
    @XxlSso(permission = "knowledge:doc")
    public Response<String> insert(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestBody KnowledgeDocDTO dto) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.insert(spaceResp.getData().getSpaceId(), dto);
    }

    /**
     * 批量删除文档
     */
    @RequestMapping("/delete")
    @XxlSso(permission = "knowledge:doc")
    public Response<String> delete(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestBody List<Long> ids) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.deleteByIds(spaceResp.getData().getSpaceId(), ids);
    }

    /**
     * 更新文档
     */
    @RequestMapping("/update")
    @XxlSso(permission = "knowledge:doc")
    public Response<String> update(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestBody KnowledgeDocDTO dto) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.update(spaceResp.getData().getSpaceId(), dto);
    }

    /**
     * 上传文档（doc/docx/ppt/pptx/pdf/txt/md，保留原文件）
     */
    @RequestMapping("/upload")
    @XxlSso(permission = "knowledge:doc")
    public Response<String> upload(HttpServletRequest request,
                                   @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                   @RequestParam("baseId") long baseId,
                                   @RequestParam("file") MultipartFile file) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.upload(spaceResp.getData().getSpaceId(), baseId, file);
    }

    /**
     * 下载文档原文件
     */
    @RequestMapping("/download")
    @XxlSso(permission = "knowledge:doc")
    public ResponseEntity<FileSystemResource> download(HttpServletRequest request,
                                                       @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                       @RequestParam("id") long id) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            throw new IllegalArgumentException(spaceResp.getMsg());
        }
        KnowledgeDocFileDTO file = knowledgeDocService.download(spaceResp.getData().getSpaceId(), id);
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(file.getMimeType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(file.getFileName(), StandardCharsets.UTF_8)
                        .build().toString());
        if (file.getSize() > 0) {
            builder.contentLength(file.getSize());
        }
        return builder.body(new FileSystemResource(file.getPath()));
    }

    /**
     * 文档向量化（分片 → 嵌入 → 写向量库）
     */
    @RequestMapping("/vectorize")
    @XxlSso(permission = "knowledge:doc")
    public Response<String> vectorize(HttpServletRequest request,
                                      @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                      @RequestParam("id") long id) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.vectorize(spaceResp.getData().getSpaceId(), id);
    }

    /**
     * 整个知识库批量向量化
     */
    @RequestMapping("/vectorizeAll")
    @XxlSso(permission = "knowledge:doc")
    public Response<String> vectorizeAll(HttpServletRequest request,
                                         @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                         @RequestParam("baseId") long baseId) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.vectorizeByBase(spaceResp.getData().getSpaceId(), baseId);
    }

    /**
     * 向量检索：按查询文本召回知识库相关内容分片
     */
    @RequestMapping("/search")
    @XxlSso(permission = "knowledge:doc")
    public Response<List<Map<String, Object>>> search(HttpServletRequest request,
                                                      @RequestHeader(value = "xxl-space-id", required = false) Integer spaceId,
                                                      @RequestParam("baseId") long baseId,
                                                      @RequestParam("query") String query,
                                                      @RequestParam(required = false, defaultValue = "0") int topK) {
        Response<SpaceContext> spaceResp = spaceService.checkSpace(request, spaceId);
        if (!spaceResp.isSuccess()) {
            return Response.ofFail(spaceResp.getMsg());
        }
        return knowledgeDocService.search(spaceResp.getData().getSpaceId(), baseId, query, topK);
    }

}