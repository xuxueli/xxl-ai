package com.xxl.ai.api.business.harness.runtime;

import org.springaicommunity.agent.tools.FileSystemTools;
import org.springaicommunity.agent.tools.ShellTools;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

/**
 * 文件与终端内置工具（对齐 Desk 精简能力集）
 *
 * 仅暴露 Read / Write / Edit / Bash 四个工具，工具说明保持简洁以降低上下文占用；
 * 底层复用 FileSystemTools（工作区白名单）与 ShellTools（工作区默认目录与进程跟踪）。
 *
 * @author xxl-ai 2026-12-19
 */
public class FileTerminalTools {

    private final FileSystemTools fileSystemTools;  /* 文件工具：工作区白名单与读写编辑 */
    private final ShellTools shellTools;            /* 终端工具：工作区默认目录与进程跟踪（只读档为空） */

    public FileTerminalTools(FileSystemTools fileSystemTools, ShellTools shellTools) {
        this.fileSystemTools = fileSystemTools;
        this.shellTools = shellTools;
    }

    /**
     * 读取文件：按行范围读取工作区内的文本文件
     */
    @Tool(name = "Read", description = "读取工作区内的文本文件；可用 offset / limit 按行读取。\nRead a text file in the workspace; use offset / limit for a line range.")
    public String read(
            @ToolParam(description = "文件路径，相对工作区或绝对路径") String filePath,
            @ToolParam(description = "起始行号，从 1 开始", required = false) Integer offset,
            @ToolParam(description = "读取行数，缺省读到文件末尾", required = false) Integer limit) {
        return fileSystemTools.read(filePath, offset, limit);
    }

    /**
     * 写入文件：创建或覆盖文件，自动创建父目录
     */
    @Tool(name = "Write", description = "创建或覆盖文件，自动创建父目录。\nCreate or overwrite a file and create parent directories as needed.")
    public String write(
            @ToolParam(description = "文件路径，相对工作区或绝对路径") String filePath,
            @ToolParam(description = "完整文件内容") String content) {
        return fileSystemTools.write(filePath, content);
    }

    /**
     * 编辑文件：old_string 精确替换为 new_string，可全量替换
     */
    @Tool(name = "Edit", description = "将文件中的 old_string 精确替换为 new_string（含空白与缩进）；默认仅替换首个，replace_all 为 true 时替换全部。\nReplace an exact occurrence of old_string with new_string; set replace_all to replace all.")
    public String edit(
            @ToolParam(description = "文件路径，相对工作区或绝对路径") String filePath,
            @ToolParam(description = "待替换的原文，需精确匹配") String old_string,
            @ToolParam(description = "替换后的文本") String new_string,
            @ToolParam(description = "true 替换全部匹配项，默认仅替换首个", required = false) Boolean replace_all) {
        return fileSystemTools.edit(filePath, old_string, new_string, replace_all);
    }

    /**
     * 执行命令：在工作区内同步执行 shell 命令并返回输出
     */
    @Tool(name = "Bash", description = "执行 shell 命令并返回 stdout / stderr，默认工作目录为工作区。\nRun a shell command (default working directory is the workspace) and return stdout / stderr.")
    public String bash(
            @ToolParam(description = "要执行的 shell 命令") String command,
            @ToolParam(description = "超时毫秒数，默认 120000，最大 600000", required = false) Long timeout) {
        return shellTools.bash(command, timeout, null, false);
    }

}
