package com.xxl.ai.api.business.schedule.scheduler.cron;

import java.text.ParseException;
import java.util.Date;
import java.util.Locale;

/**
 * 定时任务 Cron 工具：基于 xxl-job 的 {@link CronExpression} 计算触发时间
 *
 * 表达式为 7 段：秒 分 时 日 月 周 年；兼容 Quartz 规则，日与周不能同时指定具体值（可将其中一个写成 ?）。
 *
 * @author xxl-ai 2026-01-01
 */
public class CronTool {

    private static final int MAX_GAP_SAMPLE_COUNT = 20;                                                           /* 最小间隔采样次数 */

    private CronTool() {
    }

    /**
     * 规范化表达式：校验合法性并压缩空白；非法返回空字符串
     */
    public static String normalize(String expression) {
        String[] tokens = splitTokens(expression);
        if (tokens == null) {
            return "";
        }
        try {
            // 通过 xxl-job CronExpression 校验表达式合法性
            new CronExpression(toQuartzExpression(tokens));
            // 对外统一使用 * 表示任意值，便于前端规则编辑器解析
            return String.join(" ", tokens).toUpperCase(Locale.US).replace("?", "*");
        } catch (ParseException e) {
            // 非法表达式返回空字符串
            return "";
        }
    }

    /**
     * 下一次触发时间；无未来时间或表达式非法返回 null
     */
    public static Date nextRun(String expression, long fromMillis) {
        CronExpression cron = parseCron(expression);
        if (cron == null) {
            return null;
        }
        return cron.getNextValidTimeAfter(new Date(fromMillis));
    }

    /**
     * 上一次触发时间；无历史时间或表达式非法返回 null
     */
    public static Date previousRun(String expression, long fromMillis) {
        CronExpression cron = parseCron(expression);
        if (cron == null) {
            return null;
        }
        return cron.getTimeBefore(new Date(fromMillis));
    }

    /**
     * 计算相邻两次触发的最小间隔（秒）；无连续触发返回 Double.POSITIVE_INFINITY
     */
    public static double minimumGapSeconds(String expression) {
        CronExpression cron = parseCron(expression);
        if (cron == null) {
            return Double.POSITIVE_INFINITY;
        }
        long now = System.currentTimeMillis();
        Date cursor = new Date(now);
        Date previous = null;
        double minimum = Double.POSITIVE_INFINITY;
        for (int i = 0; i < MAX_GAP_SAMPLE_COUNT; i++) {
            Date next = cron.getNextValidTimeAfter(cursor);
            if (next == null) {
                break;
            }
            // 从第二次触发开始统计相邻间隔
            if (previous != null) {
                double gap = (next.getTime() - previous.getTime()) / 1000.0;
                if (gap < minimum) {
                    minimum = gap;
                }
                // 最小间隔已为 0 时无需继续采样
                if (minimum <= 0) {
                    break;
                }
            }
            previous = next;
            cursor = next;
        }
        return minimum;
    }

    /* 校验并解析表达式为 CronExpression，适配 Quartz 日/周互斥规则 */
    private static CronExpression parseCron(String expression) {
        String[] tokens = splitTokens(expression);
        if (tokens == null) {
            return null;
        }
        try {
            return new CronExpression(toQuartzExpression(tokens));
        } catch (ParseException e) {
            return null;
        }
    }

    /* 拆分并补齐 7 段表达式 */
    private static String[] splitTokens(String expression) {
        // 空表达式直接视为非法
        if (expression == null || expression.isBlank()) {
            return null;
        }
        String[] parts = expression.trim().split("\\s+");
        // 6 段表达式自动补齐年份为 *
        if (parts.length == 6) {
            String[] seven = new String[7];
            System.arraycopy(parts, 0, seven, 0, 6);
            seven[6] = "*";
            return seven;
        }
        // 只支持 6/7 段表达式
        if (parts.length != 7) {
            return null;
        }
        return parts;
    }

    /* Quartz 要求日/周不能同时为具体值：任一方为 * 时转为 ?；两方均为 * 时周日转 ? */
    private static String toQuartzExpression(String[] tokens) {
        String[] quartzTokens = tokens.clone();
        String day = quartzTokens[3];
        String weekday = quartzTokens[5];
        // 日/周不能同时为具体值：任意一方为 * 时转成 ? 满足 Quartz 规则
        if (!"?".equals(day) && !"?".equals(weekday)) {
            if ("*".equals(day)) {
                quartzTokens[3] = "?";
            } else if ("*".equals(weekday)) {
                quartzTokens[5] = "?";
            }
        } else if ("?".equals(day) && "?".equals(weekday)) {
            // 日/周同时为 ? 时恢复周为 *，避免 Quartz 两侧都无约束
            quartzTokens[5] = "*";
        }
        return String.join(" ", quartzTokens);
    }

}
