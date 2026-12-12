package com.xxl.ai.api.business.knowledge.service.impl;

import com.xxl.ai.api.business.harness.rag.KnowledgePathTool;
import com.xxl.ai.api.business.harness.rag.RagTool;
import com.xxl.ai.api.business.knowledge.mapper.KnowledgeBaseMapper;
import com.xxl.ai.api.business.knowledge.model.adaptor.KnowledgeBaseAdaptor;
import com.xxl.ai.api.business.knowledge.model.dto.KnowledgeBaseDTO;
import com.xxl.ai.api.business.knowledge.model.entity.KnowledgeBase;
import com.xxl.ai.api.business.knowledge.service.KnowledgeBaseService;
import com.xxl.ai.api.business.knowledge.mapper.KnowledgeDocMapper;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.response.PageModel;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * 知识库 Service 实现
 *
 * @author xxl-ai 2026-09-05
 */
@Service
public class KnowledgeBaseServiceImpl implements KnowledgeBaseService {

    @Resource
    private KnowledgeBaseMapper knowledgeBaseMapper;
    @Resource
    private KnowledgeDocMapper knowledgeDocMapper;
    @Resource
    private RagTool ragTool;
    @Resource
    private KnowledgePathTool knowledgePathTool;

    /**
     * 分页查询知识库列表
     */
    @Override
    public PageModel<KnowledgeBaseDTO> pageList(long spaceId, int offset, int pagesize, String name, int status) {
        List<KnowledgeBase> pageList = knowledgeBaseMapper.pageList(spaceId, offset, pagesize, name, status);
        int totalCount = knowledgeBaseMapper.pageListCount(spaceId, offset, pagesize, name, status);
        List<KnowledgeBaseDTO> pageListDto = KnowledgeBaseAdaptor.adapt2dto(pageList);
        PageModel<KnowledgeBaseDTO> pageModel = new PageModel<>();
        pageModel.setData(pageListDto);
        pageModel.setTotal(totalCount);
        return pageModel;
    }

    /**
     * 按ID查询知识库（校验空间归属）
     */
    @Override
    public Response<KnowledgeBase> load(long spaceId, long id) {
        KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(id);
        if (knowledgeBase == null || knowledgeBase.getSpaceId() != spaceId) {
            return Response.ofFail("知识库不存在或不属于当前空间");
        }
        return Response.ofSuccess(knowledgeBase);
    }

    /**
     * 新增知识库
     */
    @Override
    public Response<String> insert(long spaceId, KnowledgeBaseDTO dto) {
        KnowledgeBase knowledgeBase = KnowledgeBaseAdaptor.adapt(dto);
        if (knowledgeBase == null || StringTool.isBlank(knowledgeBase.getName())) {
            return Response.ofFail("知识库名称不能为空");
        }
        if (knowledgeBase.getEmbedSupplierId() == 0 || knowledgeBase.getEmbedModelId() == 0) {
            return Response.ofFail("请配置向量化供应商与模型");
        }
        if (knowledgeBase.getChunkSize() <= 0) {
            knowledgeBase.setChunkSize(500);
        }
        if (knowledgeBase.getChunkOverlap() < 0) {
            knowledgeBase.setChunkOverlap(50);
        }
        if (knowledgeBase.getTopK() <= 0) {
            knowledgeBase.setTopK(5);
        }
        knowledgeBase.setSpaceId(spaceId);
        knowledgeBaseMapper.insert(knowledgeBase);
        return Response.ofSuccess();
    }

    /**
     * 批量删除知识库（连带清理文档与向量）
     */
    @Override
    public Response<String> deleteByIds(long spaceId, List<Long> ids) {
        if (CollectionTool.isEmpty(ids)) {
            return Response.ofFail("请选择要删除的知识库");
        }
        for (Long baseId : ids) {
            if (baseId == null || baseId <= 0) {
                continue;
            }
            KnowledgeBase knowledgeBase = knowledgeBaseMapper.load(baseId);
            if (knowledgeBase == null || knowledgeBase.getSpaceId() != spaceId) {
                continue;
            }
            // 清理文档向量、文档与原文件目录
            ragTool.deleteByBase(baseId);
            knowledgeDocMapper.deleteByBaseId(baseId);
            knowledgePathTool.deleteBaseDir(knowledgeBase.getSpaceId(), baseId);
            ragTool.evict(baseId);
        }
        int ret = knowledgeBaseMapper.deleteByIds(ids);
        return ret > 0 ? Response.ofSuccess() : Response.ofFail();
    }

    /**
     * 更新知识库
     */
    @Override
    public Response<String> update(long spaceId, KnowledgeBaseDTO dto) {
        KnowledgeBase knowledgeBase = KnowledgeBaseAdaptor.adapt(dto);
        if (knowledgeBase == null || StringTool.isBlank(knowledgeBase.getName())) {
            return Response.ofFail("知识库名称不能为空");
        }
        if (knowledgeBase.getEmbedSupplierId() == 0 || knowledgeBase.getEmbedModelId() == 0) {
            return Response.ofFail("请配置向量化供应商与模型");
        }
        KnowledgeBase oldDb = knowledgeBaseMapper.load(knowledgeBase.getId());
        if (oldDb == null || oldDb.getSpaceId() != spaceId) {
            return Response.ofFail("知识库不存在或不属于当前空间");
        }
        int ret = knowledgeBaseMapper.update(knowledgeBase);
        if (ret > 0) {
            // 嵌入供应商/模型变更时失效缓存，保证下次向量化按新模型重建
            if (oldDb != null && (oldDb.getEmbedSupplierId() != knowledgeBase.getEmbedSupplierId()
                    || oldDb.getEmbedModelId() != knowledgeBase.getEmbedModelId())) {
                ragTool.evict(knowledgeBase.getId());
            }
            return Response.ofSuccess();
        }
        return Response.ofFail();
    }

    /**
     * 查询空间内知识库列表
     */
    @Override
    public List<KnowledgeBase> listBySpace(long spaceId) {
        return knowledgeBaseMapper.listBySpace(spaceId);
    }

}