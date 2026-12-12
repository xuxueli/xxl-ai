package com.xxl.ai.api.business.agent.enums;

import com.xxl.tool.core.EnumTool;

/**
 * Agent 会话权限枚举（对齐 Desk resourcePermission）
 *
 * 仅实现「仅可查看」与「工作区内修改」；「完全权限」预留位置，暂未开放。
 *
 * @author xxl-ai 2026-12-12
 */
public enum ResourcePermissionEnum implements EnumTool.IEnum {

    /** 仅可查看：文件工具只读，不装配终端 */
    READ_ONLY(0, "仅可查看"),
    /** 工作区内修改：文件工具可读写，终端按 Agent 工具开关装配 */
    WORKSPACE_WRITE(1, "工作区内修改");
    // 完全权限：预留，暂未开放
    // FULL_ACCESS(2, "完全权限"),

    /** 默认会话权限 */
    public static final ResourcePermissionEnum DEFAULT = WORKSPACE_WRITE;

    private final int code;         /* 权限编码 */
    private final String title;     /* 权限描述 */

    ResourcePermissionEnum(int code, String title) {
        this.code = code;
        this.title = title;
    }

    @Override
    public int getCode() {
        return code;
    }

    @Override
    public String getTitle() {
        return title;
    }

    /**
     * 权限归一：未开放值统一回退默认值
     */
    public static ResourcePermissionEnum normalize(int code) {
        for (ResourcePermissionEnum item : values()) {
            if (item.code == code) {
                return item;
            }
        }
        return DEFAULT;
    }

}
