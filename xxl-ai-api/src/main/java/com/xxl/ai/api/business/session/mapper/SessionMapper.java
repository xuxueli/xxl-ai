package com.xxl.ai.api.business.session.mapper;

import com.xxl.ai.api.business.session.model.dto.SessionDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

/**
 * 会话 Mapper
 *
 * @author xxl-ai 2026-09-05
 */
@Mapper
public interface SessionMapper {

    int insert(Session session);

    int delete(@Param("id") long id);

    int updateTitle(@Param("id") long id, @Param("title") String title);

    /** 写入会话状态 */
    int updateStatus(@Param("id") long id, @Param("status") String status);

    /** 写入指标与上下文快照 */
    int updateMetrics(@Param("id") long id,
                      @Param("metricsJson") String metricsJson,
                      @Param("contextJson") String contextJson);

    /** 刷新会话更新时间（收到新消息 / 终态时调用） */
    int touch(@Param("id") long id);

    Session load(@Param("id") long id);

    /** 管理端：按空间加载会话详情（含所属 Agent 名称与 UUID） */
    SessionDTO loadDTO(@Param("spaceId") long spaceId, @Param("id") long id);

    /** 查询属于指定空间的会话 ID（批量校验归属） */
    List<Long> listIdsBySpaceAndIds(@Param("spaceId") long spaceId, @Param("ids") List<Long> ids);

    /** 查询 Agent 下全部会话 ID（Agent 删除级联清理） */
    List<Long> listIdsByAgentId(@Param("agentId") long agentId);

    List<Session> listByVisitor(@Param("agentId") long agentId, @Param("visitorId") String visitorId);

    /** 查询 Agent 下出现过的访客标识（记忆归档按 Agent×访客扫描） */
    List<String> listVisitorIds(@Param("agentId") long agentId);

    /** 管理端：分页查询空间内会话（可按 Agent、标题、访客ID 过滤，含所属 Agent 名称） */
    List<SessionDTO> pageList(@Param("spaceId") long spaceId,
                              @Param("agentId") long agentId,
                              @Param("title") String title,
                              @Param("visitorId") String visitorId,
                              @Param("offset") int offset,
                              @Param("pagesize") int pagesize);

    /** 管理端：统计空间内会话数量 */
    int pageListCount(@Param("spaceId") long spaceId,
                      @Param("agentId") long agentId,
                      @Param("title") String title,
                      @Param("visitorId") String visitorId);

}
