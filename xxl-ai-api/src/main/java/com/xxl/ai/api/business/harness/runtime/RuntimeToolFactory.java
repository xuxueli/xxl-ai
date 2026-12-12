package com.xxl.ai.api.business.harness.runtime;

import com.xxl.ai.api.business.agent.enums.ResourcePermissionEnum;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.harness.tool.BuiltinToolCatalog;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springaicommunity.agent.exec.LocalExecBackend;
import org.springaicommunity.agent.tools.FileSystemTools;
import org.springaicommunity.agent.tools.GlobTool;
import org.springaicommunity.agent.tools.GrepTool;
import org.springaicommunity.agent.tools.ListDirectoryTool;
import org.springaicommunity.agent.tools.ShellTools;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.ToolCallbackProvider;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 运行时沙箱工具工厂（harness 运行时，不涉及技能物化与技能元数据）
 *
 * 职责：
 *  - 执行工具装配：按 Agent 开关与会话权限装配 Shell（终端）与 FileSystem / Glob / Grep / ListDirectory（文件）
 *  - 工作目录限定 Agent×访客工作区，文件白名单 = 工作区 + 调用方传入的技能目录
 *  - 进程跟踪与 Agent 工作区清理
 *
 * @author xxl-ai 2026-11-29
 */
@Component
public class RuntimeToolFactory {

    private static final Logger logger = LoggerFactory.getLogger(RuntimeToolFactory.class);

    @Resource
    private RuntimePathTool runtimePathTool;

    /**
     * 构建 Agent 的终端/文件执行工具集
     *
     * 按 Agent 的文件 / 终端开关装配对应工具组；两组均关闭时不创建工具。
     *
     * @param skillDirectories 本次会话可读的技能目录（并入文件白名单，可为空）
     */
    public List<Object> buildExecutorTools(Agent agent,
                                           String visitorId,
                                           SkillShellTracker tracker,
                                           List<Path> skillDirectories) {

        // 参数解析：工具开关 + 会话权限（只读不装配终端）
        boolean shellEnabled = hasToolType(agent, BuiltinToolCatalog.CATEGORY_SHELL);
        boolean fsEnabled = hasToolType(agent, BuiltinToolCatalog.CATEGORY_FS);
        if (!shellEnabled && !fsEnabled) {
            return new ArrayList<>();
        }
        ResourcePermissionEnum resourcePermission = ResourcePermissionEnum.normalize(agent.getResourcePermission());

        // 1、构建工作区：主工作区 + 白名单SKILL目录
        Path workspace = ensureWorkspace(agent.getSpaceId(), agent.getId(), visitorId);
        List<Path> allowedDirectories = new ArrayList<>();
        allowedDirectories.add(workspace);
        if (CollectionTool.isNotEmpty(skillDirectories)) {
            allowedDirectories.addAll(skillDirectories);
        }
        Path[] allowed = allowedDirectories.toArray(new Path[0]);

        // 2、build 工具集：
        List<Object> tools = new ArrayList<>();

        // 2.1、终端工具（Shell）：按开关装配，只读不装配
        if (shellEnabled && resourcePermission != ResourcePermissionEnum.READ_ONLY) {
            // Bash、BashOutput、KillShell
            tools.add(ShellTools.builder().execBackend(tracker).build());
        }

        // 2.2、文件工具（FileSystem / Glob / Grep / ListDirectory）：按开关装配
        if (fsEnabled) {

            // a、文件工具：Read / Write / Edit，按权限剔除 Write / Edit
            FileSystemTools fileSystemTools = FileSystemTools.builder()
                    .workingDirectory(workspace).allowedDirectories(allowed).build();
            if (resourcePermission == ResourcePermissionEnum.READ_ONLY) {
                tools.add(readOnlyFileTools(fileSystemTools));
            } else {
                tools.add(fileSystemTools);
            }
            // b、Glob工具
            tools.add(GlobTool.builder().workingDirectory(workspace).allowedDirectories(allowed).build());
            // c、Grep工具
            tools.add(GrepTool.builder().workingDirectory(workspace).allowedDirectories(allowed).build());
            // d、ListDirectory工具
            tools.add(ListDirectoryTool.builder().workingDirectory(workspace).allowedDirectories(allowed).build());
        }
        return tools;
    }

    /**
     * 只读文件工具：复用 FileSystemTools 的 Read 定义，剔除 Write / Edit
     */
    private static ToolCallbackProvider readOnlyFileTools(FileSystemTools fileSystemTools) {
        List<ToolCallback> callbacks = new ArrayList<>();
        for (ToolCallback callback : ToolCallbacks.from(fileSystemTools)) {
            if ("Read".equals(callback.getToolDefinition().name())) {
                callbacks.add(callback);
            }
        }
        return ToolCallbackProvider.from(callbacks);
    }

    /**
     * 构建 Shell 进程跟踪器：工作目录限定 Agent×访客工作区
     *
     * 工作区目录由 buildExecutorTools 在启用文件/终端工具时创建，此处只解析路径。
     */
    public SkillShellTracker newShellTracker(Agent agent, String visitorId) {
        Path workspace = runtimePathTool.workspace(agent.getSpaceId(), agent.getId(), visitorId);
        return new SkillShellTracker(LocalExecBackend.builder().workingDirectory(workspace).build());
    }

    /**
     * 清理 Agent 工作区：删除全部空间下 projects/agent_{agentId}（Agent 删除时调用）
     */
    public void evictAgent(long agentId) {
        Path root = runtimePathTool.root();
        if (!Files.isDirectory(root)) {
            return;
        }
        try (Stream<Path> spaces = Files.list(root)) {
            List<Path> agentDirs = spaces
                    .filter(Files::isDirectory)
                    .map(space -> space.resolve("projects").resolve("agent_" + agentId))
                    .collect(Collectors.toList());
            for (Path agentDir : agentDirs) {
                deleteRecursively(agentDir);
            }
        } catch (Exception e) {
            logger.warn("Agent 工作区清理失败, agentId={}, err={}", agentId, e.getMessage());
        }
    }

    /**
     * Agent 是否启用指定内置工具类型（tool_types 逗号分隔）
     */
    private boolean hasToolType(Agent agent, String toolType) {
        if (StringTool.isBlank(agent.getToolTypes())) {
            return false;
        }
        for (String item : agent.getToolTypes().split(",")) {
            if (toolType.equals(item.trim())) {
                return true;
            }
        }
        return false;
    }

    /**
     * 确保工作区目录存在
     */
    private Path ensureWorkspace(long spaceId, long agentId, String visitorId) {
        Path workspace = runtimePathTool.workspace(spaceId, agentId, visitorId);
        try {
            Files.createDirectories(workspace);
        } catch (IOException e) {
            logger.warn("工作区创建失败, agentId={}, path={}, err={}", agentId, workspace, e.getMessage());
        }
        return workspace;
    }

    /**
     * 递归删除目录（不存在的路径忽略）
     */
    private void deleteRecursively(Path path) throws IOException {
        if (!Files.exists(path)) {
            return;
        }
        try (Stream<Path> paths = Files.walk(path)) {
            List<Path> pathList = paths.sorted(Comparator.reverseOrder()).collect(Collectors.toList());
            for (Path item : pathList) {
                Files.deleteIfExists(item);
            }
        }
    }

}
