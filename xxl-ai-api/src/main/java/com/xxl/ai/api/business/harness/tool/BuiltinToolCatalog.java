package com.xxl.ai.api.business.harness.tool;

import java.util.List;

/**
 * 内置工具目录（harness 运行时能力清单）
 *
 * 只描述运行时可装配的内置工具名称、分类与读写属性，供「扩展中心 → 内置工具」在线查看；
 * 是否启用由 Agent 的内置工具开关决定，本目录不参与任何执行逻辑。
 * 工具名称必须与 RuntimeToolFactory 实际装配的工具保持一致，新增工具需两处同步。
 *
 * @author xxl-ai 2026-11-29
 */
public final class BuiltinToolCatalog {

    /** 文件与终端类工具（对齐 Desk：文件与终端合并为一个工具类型） */
    public static final String CATEGORY_FILE_TERMINAL = "fileTerminal";

    /** 内置工具清单（顺序即页面展示顺序） */
    private static final List<Tool> TOOLS = List.of(
            // 文件与终端类：读取、查找、搜索、写入、编辑、执行命令
            new Tool("Read", CATEGORY_FILE_TERMINAL, true),
            new Tool("Glob", CATEGORY_FILE_TERMINAL, true),
            new Tool("Grep", CATEGORY_FILE_TERMINAL, true),
            new Tool("Write", CATEGORY_FILE_TERMINAL, false),
            new Tool("Edit", CATEGORY_FILE_TERMINAL, false),
            new Tool("Bash", CATEGORY_FILE_TERMINAL, false)
    );

    private BuiltinToolCatalog() {
    }

    /**
     * 内置工具清单
     */
    public static List<Tool> list() {
        return TOOLS;
    }

    /**
     * 内置工具条目
     *
     * @param name     工具名称（与运行时注册名一致）
     * @param category 所属分类
     * @param readOnly 是否只读
     */
    public record Tool(String name, String category, boolean readOnly) {
    }

}
