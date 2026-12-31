package com.xxl.ai.api.business.harness.runtime;

import org.springaicommunity.agent.tools.FileSystemTools;
import org.springaicommunity.agent.tools.GlobTool;
import org.springaicommunity.agent.tools.GrepTool;
import org.springaicommunity.agent.tools.ShellTools;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

import java.util.Arrays;

/**
 * 文件与终端内置工具（对齐 Desk 精简能力集）
 *
 * 暴露 Read / Glob / Grep / Write / Edit / Bash 六个工具，工具说明保持简洁以降低上下文占用；
 * 底层复用 FileSystemTools（工作区白名单）、GlobTool / GrepTool（只读搜索）与 ShellTools（工作区默认目录与进程跟踪）。
 *
 * @author xxl-ai 2026-12-19
 */
public class FileTerminalTools {

    private final FileSystemTools fileSystemTools;  /* 文件工具：工作区白名单与读写编辑 */
    private final GlobTool globTool;                /* 文件查找：spring-ai-agent-utils GlobTool */
    private final GrepTool grepTool;                /* 内容搜索：spring-ai-agent-utils GrepTool */
    private final ShellTools shellTools;            /* 终端工具：工作区默认目录与进程跟踪（只读档为空） */

    public FileTerminalTools(FileSystemTools fileSystemTools, GlobTool globTool, GrepTool grepTool, ShellTools shellTools) {
        this.fileSystemTools = fileSystemTools;
        this.globTool = globTool;
        this.grepTool = grepTool;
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
     * 查找文件：按路径通配符返回匹配文件（复用 GlobTool）
     */
    @Tool(name = "Glob", description = "只读按路径通配符查找工作区文件（如 **/*.ts），返回匹配文件列表；默认忽略 .git / node_modules / target / dist / build，跳过符号链接。\nRead-only file search by path wildcard (e.g. **/*.ts), returning matching file paths; ignores .git / node_modules / target / dist / build and skips symbolic links by default.")
    public String glob(
            @ToolParam(description = "路径通配符，如 **/*.ts、src/**/*.vue") String pattern,
            @ToolParam(description = "搜索根目录，相对工作区或绝对路径，默认工作区", required = false) String path,
            @ToolParam(description = "返回条数上限，默认 100", required = false) Integer limit) {
        if (pattern == null || pattern.trim().isEmpty()) {
            return "pattern 不能为空";
        }
        String result = globTool.glob(pattern, path);
        if (limit != null && limit > 0 && !result.startsWith("No files found") && !result.startsWith("Error")) {
            String[] lines = result.split("\n");
            if (lines.length > limit) {
                result = String.join("\n", Arrays.copyOf(lines, limit))
                        + "\n\n已达到返回条数上限（" + limit + "），请缩小搜索范围";
            }
        }
        return result;
    }

    /**
     * 搜索内容：在文件内容中检索文本或正则，返回匹配行（复用 GrepTool）
     */
    @Tool(name = "Grep", description = "只读检索工作区文件内容，返回匹配行；默认按字面量匹配且不区分大小写，regex=true 按正则解析；默认忽略 .git / node_modules / target / dist / build，跳过二进制文件。\nRead-only content search returning matching lines; matches literally and case-insensitively by default, or as a regex when regex=true; ignores .git / node_modules / target / dist / build and skips binary files by default.")
    public String grep(
            @ToolParam(description = "要检索的文本或正则") String pattern,
            @ToolParam(description = "搜索根目录，相对工作区或绝对路径，默认工作区", required = false) String path,
            @ToolParam(description = "按通配符过滤文件名，如 **/*.ts", required = false) String glob,
            @ToolParam(description = "是否区分大小写，默认 false", required = false) Boolean case_sensitive,
            @ToolParam(description = "pattern 是否按正则解析，默认 false 按字面量", required = false) Boolean regex,
            @ToolParam(description = "返回条数上限，默认 60", required = false) Integer limit) {
        if (pattern == null || pattern.trim().isEmpty()) {
            return "pattern 不能为空";
        }
        String searchPattern = Boolean.TRUE.equals(regex) ? pattern : java.util.regex.Pattern.quote(pattern);
        int headLimit = limit != null && limit > 0 ? limit : 60;
        return grepTool.grep(
                searchPattern,
                path,
                glob,
                GrepTool.OutputMode.content,
                null,
                null,
                null,
                true,
                !Boolean.TRUE.equals(case_sensitive),
                null,
                headLimit,
                0,
                false);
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
