package com.xxl.ai.api.business.session.model.adaptor;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;

import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.List;

/**
 * 会话附件编解码（消息 attachments_json 与 DTO 集合互转）
 *
 * @author xxl-ai 2026-12-06
 */
public class SessionAttachmentAdaptor {

    private static final Gson GSON = new Gson();

    private static final Type ATTACHMENT_LIST_TYPE = new TypeToken<List<SessionAttachmentDTO>>() {}.getType();

    /**
     * 解析消息附件 JSON：空值或非法内容返回空集合
     */
    public static List<SessionAttachmentDTO> parse(String json) {
        if (StringTool.isBlank(json)) {
            return new ArrayList<>();
        }
        try {
            List<SessionAttachmentDTO> attachments = GSON.fromJson(json, ATTACHMENT_LIST_TYPE);
            return attachments == null ? new ArrayList<>() : attachments;
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    /**
     * 序列化消息附件 JSON：空集合存空数组，便于前端稳定解析
     */
    public static String format(List<SessionAttachmentDTO> attachments) {
        return GSON.toJson(CollectionTool.isEmpty(attachments) ? new ArrayList<>() : attachments);
    }

}
