package com.xxl.ai.api.business.supplier.constant;

/**
 * 供应商模型常量（上下文窗口默认值）
 *
 * @author xxl-ai 2026-12-06
 */
public class SupplierModelConstant {

    /** 上下文窗口默认值（100 万 Token），与 Desk 保持一致 */
    public static final int CONTEXT_WINDOW_DEFAULT = 1_000_000;

    /**
     * 归一上下文窗口：空值 / 非法值回退默认值
     */
    public static int contextWindowOrDefault(Integer contextWindow) {
        return contextWindow != null && contextWindow > 0
                ? contextWindow
                : CONTEXT_WINDOW_DEFAULT;
    }

}
