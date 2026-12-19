package com.xxl.ai.api.framework.util;

import com.xxl.tool.core.StringTool;

import java.util.ArrayList;
import java.util.List;

/**
 * 逗号分隔 ID 列表解析工具
 *
 * 忽略空项与非法数字，保持原顺序；供 Agent 绑定 ID 等逗号字符串字段解析复用。
 *
 * @author xxl-ai 2026-12-20
 */
public final class IdListUtil {

    private IdListUtil() {
    }

    /**
     * 解析逗号分隔的 Long ID 列表
     */
    public static List<Long> parseLongIds(String ids) {
        List<Long> list = new ArrayList<>();
        if (StringTool.isBlank(ids)) {
            return list;
        }
        for (String id : ids.split(",")) {
            if (StringTool.isBlank(id)) {
                continue;
            }
            try {
                list.add(Long.parseLong(id.trim()));
            } catch (NumberFormatException ignored) {
                // 非法 ID 忽略，避免脏数据影响工具装配
            }
        }
        return list;
    }

}
