package com.xxl.ai.api.business.session.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 访客 Mapper
 *
 * @author xxl-ai 2026-11-29
 */
@Mapper
public interface VisitorMapper {

    /** 登记访客（已存在则忽略，保留首次访问时间） */
    int insertIgnore(@Param("visitorId") String visitorId);

}
