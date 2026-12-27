package com.xxl.ai.api.business.harness.mcp;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.xxl.ai.api.business.mcp.model.entity.Mcp;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import io.modelcontextprotocol.client.transport.ServerParameters;
import io.modelcontextprotocol.client.transport.StdioClientTransport;
import io.modelcontextprotocol.client.transport.customizer.McpSyncHttpClientRequestCustomizer;
import io.modelcontextprotocol.json.McpJsonDefaults;
import io.modelcontextprotocol.json.McpJsonMapper;
import io.modelcontextprotocol.spec.McpClientTransport;
import io.modelcontextprotocol.spec.McpSchema;
import io.modelcontextprotocol.spec.ProtocolVersions;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;

/**
 * MCP 客户端工具（官方 Java MCP SDK）：连接 + 列举 + 调用 + 连通测试
 *
 * 1、传输层：http（Streamable HTTP，JDK HttpClient）/ stdio（本地进程），客户端按 mcpId + config 指纹缓存复用；
 * 2、操作层：tools/list（单独缓存）、callTool（阻塞文本结果）、test（initialize + tools/list）。
 *
 * @author xxl-ai 2026-09-06
 */
@Component
public class McpClientTool {

    private static final Logger logger = LoggerFactory.getLogger(McpClientTool.class);
    private static final Gson GSON = new Gson();

    /** 客户端缓存（按 mcpId） */
    private final ConcurrentHashMap<Long, CachedClient> clientCache = new ConcurrentHashMap<>();
    /** 工具列表缓存（按 mcpId） */
    private final ConcurrentHashMap<Long, CachedTools> toolsCache = new ConcurrentHashMap<>();
    private final Object lock = new Object();

    // ==================== 对外操作 ====================

    /**
     * 移除并关闭指定 MCP 客户端（删除/停用配置时调用，释放子进程与连接线程）
     */
    public void evict(long mcpId) {
        toolsCache.remove(mcpId);
        CachedClient cached = clientCache.remove(mcpId);
        if (cached != null && cached.sync() != null) {
            try {
                cached.sync().closeGracefully();
            } catch (Exception e) {
                logger.warn("MCP 客户端关闭失败, id={}, err={}", mcpId, e.getMessage());
            }
        }
    }

    /**
     * 获取 MCP 服务暴露的工具列表（带缓存，配置变化自动重建）
     */
    public List<McpToolInfo> listTools(Mcp mcp) {
        long fp = fingerprint(mcp);
        CachedTools cached = toolsCache.get(mcp.getId());
        if (cached != null && cached.fingerprint == fp) {
            return cached.tools;
        }
        List<McpToolInfo> tools = new ArrayList<>();
        McpSyncClient sync = client(mcp);
        try {
            McpSchema.ListToolsResult result = sync.listTools();
            if (result != null && result.tools() != null) {
                for (McpSchema.Tool tool : result.tools()) {
                    tools.add(new McpToolInfo(mcp.getId(), mcp.getName(),
                            tool.name(), tool.description(), tool.inputSchema()));
                }
            }
        } catch (Exception e) {
            logger.warn("MCP tools/list 失败, id={}, name={}, err={}", mcp.getId(), mcp.getName(), e.getMessage());
        }
        toolsCache.put(mcp.getId(), new CachedTools(fp, tools));
        return tools;
    }

    /**
     * 调用 MCP 工具（阻塞），返回文本结果
     */
    public String callTool(Mcp mcp, String toolName, String argumentsJson) {
        McpSyncClient sync = client(mcp);
        Map<String, Object> arguments = parseArguments(argumentsJson);
        synchronized (sync) {
            McpSchema.CallToolRequest request = McpSchema.CallToolRequest.builder(toolName)
                    .arguments(arguments)
                    .build();
            McpSchema.CallToolResult result = sync.callTool(request);
            return readText(result);
        }
    }

    /**
     * 连通性测试：initialize + tools/list，返回可用工具数量与耗时
     */
    public McpConnectResult test(Mcp mcp) {
        long start = System.currentTimeMillis();
        McpSyncClient sync = null;
        try {
            McpClientTransport transport = transport(mcp);
            if (transport == null) {
                return McpConnectResult.fail(0, System.currentTimeMillis() - start, "配置不完整（缺少必要参数）");
            }
            sync = io.modelcontextprotocol.client.McpClient.sync(transport)
                    .requestTimeout(Duration.ofSeconds(30))
                    .initializationTimeout(Duration.ofSeconds(15))
                    .build();
            sync.initialize();
            String serverName = null;
            String serverVersion = null;
            McpSchema.Implementation serverInfo = sync.getServerInfo();
            if (serverInfo != null) {
                serverName = serverInfo.name();
                serverVersion = serverInfo.version();
            }
            String instructions = sync.getServerInstructions();
            List<McpToolDetail> tools = new ArrayList<>();
            McpSchema.ListToolsResult listResult = sync.listTools();
            if (listResult != null && listResult.tools() != null) {
                for (McpSchema.Tool tool : listResult.tools()) {
                    tools.add(new McpToolDetail(tool.name(), tool.title(), tool.description()));
                }
            }
            long elapsed = System.currentTimeMillis() - start;
            return McpConnectResult.ok(serverName, serverVersion, instructions, tools, elapsed, "连接成功，发现 " + tools.size() + " 个工具");
        } catch (Exception e) {
            long elapsed = System.currentTimeMillis() - start;
            logger.warn("MCP 连通测试失败, id={}, name={}, err={}", mcp.getId(), mcp.getName(), e.getMessage());
            return McpConnectResult.fail(0, elapsed, String.valueOf(e.getMessage()));
        } finally {
            if (sync != null) {
                try {
                    sync.closeGracefully();
                } catch (Exception ignored) {
                }
            }
        }
    }

    // ==================== 连接 / 传输 ====================

    /**
     * 获取（或构建）MCP 客户端：按 mcpId + config 指纹缓存，配置变化重建并关闭旧连接
     */
    private McpSyncClient client(Mcp mcp) {
        long fp = fingerprint(mcp);
        CachedClient cached = clientCache.get(mcp.getId());
        if (cached != null && cached.fingerprint == fp) {
            return cached.sync;
        }
        synchronized (lock) {
            cached = clientCache.get(mcp.getId());
            if (cached != null && cached.fingerprint == fp) {
                return cached.sync;
            }
            McpClientTransport transport = transport(mcp);
            if (transport == null) {
                throw new RuntimeException("配置不完整（缺少必要参数）");
            }
            McpSyncClient sync = io.modelcontextprotocol.client.McpClient.sync(transport)
                    .requestTimeout(Duration.ofSeconds(60))
                    .initializationTimeout(Duration.ofSeconds(15))
                    .build();
            sync.initialize();
            if (cached != null && cached.sync != null) {
                try {
                    cached.sync.closeGracefully();
                } catch (Exception ignored) {
                }
            }
            clientCache.put(mcp.getId(), new CachedClient(fp, sync));
            return sync;
        }
    }

    /**
     * 构建传输层：按 config 配置格式（http/stdio）解析；遵循类型映射（0=远程/1=本地）兜底
     */
    private McpClientTransport transport(Mcp mcp) {
        McpConfig config = parseConfig(mcp);
        String transport = config.transport;
        try {
            if ("stdio".equals(transport)) {
                return buildStdioTransport(config);
            }
            return buildHttpTransport(config);
        } catch (Exception e) {
            logger.warn("MCP 传输层构建失败, id={}, err={}", mcp.getId(), e.getMessage());
            return null;
        }
    }

    /**
     * Streamable HTTP 传输：url（完整消息端点） + headers
     *
     *  SDK 传输层按 「base = scheme://host:port、endpoint = 路径 + 查询参数」构建，
     *  保证配置的服务地址精确作为 MCP 消息端点使用（避免 resolve("/mcp") 覆盖路径导致的 404）。
     *  查询参数必须原样保留，连通测试与 Agent 运行时共用此方法。
     *
     *  <pre>
     *  输入输出示例：
     *  1. 含路径与 query：https://host:8443/mcp/v1?token=abc&tenant=1
     *     -> baseUri = https://host:8443、endpoint = /mcp/v1?token=abc&tenant=1
     *  2. 仅协议与主机：https://host:8443?token=abc
     *     -> baseUri = https://host:8443、endpoint = /mcp?token=abc（空路径回退 /mcp）
     *  3. 无 query：https://host:8443/mcp/v1
     *     -> baseUri = https://host:8443、endpoint = /mcp/v1
     *  4. 无法解析或缺少 scheme/authority：原样透传 url 作为 baseUri、endpoint 保持 /mcp
     *  </pre>
     */
    private McpClientTransport buildHttpTransport(McpConfig config) {
        // 未配置地址无法构建 HTTP 传输，返回 null 由调用方按无传输处理
        if (config.url == null || config.url.isEmpty()) {
            return null;
        }

        // 默认原样透传 url 与 /mcp，解析成功后再按 base + endpoint 拆分
        String baseUri = config.url;
        String endpoint = "/mcp";
        try {
            URI uri = URI.create(config.url);
            /* 仅当 scheme 与 authority 齐全时才拆分，否则保留原样地址交给 SDK 处理 */
            if (uri.getScheme() != null && uri.getAuthority() != null) {
                /* base 只保留协议与主机端口，避免重复拼接路径 */
                baseUri = uri.getScheme() + "://" + uri.getAuthority();

                /* 路径为空时回退默认端点 /mcp */
                String path = uri.getPath();
                endpoint = (path == null || path.isEmpty()) ? "/mcp" : path;

                /* 密钥等参数在 query 上，拆成 path 后必须拼回，否则请求会丢鉴权 */
                String query = uri.getRawQuery();
                if (query != null && !query.isEmpty()) {
                    endpoint = endpoint + "?" + query;
                }
            }
        } catch (IllegalArgumentException e) {
            /* 地址非法时降级为原样透传，避免阻断传输构建 */
            logger.warn("MCP 服务地址解析失败, 使用原样地址, err={}", e.getMessage());
        }
        HttpClientStreamableHttpTransport.Builder builder = HttpClientStreamableHttpTransport
                .builder(baseUri)
                .endpoint(endpoint)
                .customizeClient(clientBuilder -> clientBuilder.connectTimeout(Duration.ofSeconds(10)));

        // 配置了自定义请求头才注册注入器，避免无意义的自定义处理
        if (config.headers != null && !config.headers.isEmpty()) {
            builder.addHttpRequestCustomizer(headerCustomizer(config.headers));
        }

        // 构建传输层
        HttpClientStreamableHttpTransport transport = builder.build();

        // 协议兼容：SDK 默认协议版本不含 2024-11-05，缺失时补上（升序，最新在末尾）以兼容遗留服务端（如 Dify 代理）
        if (!transport.protocolVersions().contains(ProtocolVersions.MCP_2024_11_05)) {
            Set<String> versions = new TreeSet<>(transport.protocolVersions());
            versions.add(ProtocolVersions.MCP_2024_11_05);
            builder.supportedProtocolVersions(new ArrayList<>(versions));
            transport = builder.build();
        }

        return transport;
    }

    /**
     * 本地进程传输：command + args + env + cwd
     */
    private McpClientTransport buildStdioTransport(McpConfig config) {
        if (config.command == null || config.command.isEmpty()) {
            return null;
        }
        ServerParameters.Builder params = ServerParameters.builder(config.command);
        if (config.args != null && !config.args.isEmpty()) {
            params.args(config.args);
        }
        if (config.env != null && !config.env.isEmpty()) {
            params.env(config.env);
        }
        McpJsonMapper jsonMapper = McpJsonDefaults.getMapper();
        return new StdioClientTransport(params.build(), jsonMapper);
    }

    /**
     * 请求头自定义器：为 MCP HTTP 请求统一追加 headers
     */
    private McpSyncHttpClientRequestCustomizer headerCustomizer(Map<String, String> headers) {
        return (builder, method, uri, protocolVersion, context) -> {
            for (Map.Entry<String, String> entry : headers.entrySet()) {
                if (entry.getKey() != null && entry.getValue() != null && !entry.getKey().isEmpty()) {
                    builder.header(entry.getKey(), entry.getValue());
                }
            }
        };
    }

    // ==================== 配置 / 参数解析 ====================

    /**
     * 解析 MCP 完整配置（config JSON 为唯一权威配置，新增/更新时已保证回填）
     */
    private McpConfig parseConfig(Mcp mcp) {
        McpConfig config = new McpConfig();
        if (mcp.getConfig() == null || mcp.getConfig().isEmpty()) {
            return config;
        }
        try {
            JsonObject obj = GSON.fromJson(mcp.getConfig(), JsonObject.class);
            if (obj == null) {
                return config;
            }
            JsonElement transportEl = obj.get("transport");
            config.transport = (transportEl != null && transportEl.isJsonPrimitive())
                    ? transportEl.getAsString() : null;
            JsonElement urlEl = obj.get("url");
            config.url = (urlEl != null && urlEl.isJsonPrimitive()) ? urlEl.getAsString() : null;
            config.headers = parseStringMap(obj.get("headers"));
            JsonElement commandEl = obj.get("command");
            config.command = (commandEl != null && commandEl.isJsonPrimitive()) ? commandEl.getAsString() : null;
            config.args = parseStringList(obj.get("args"));
            config.env = parseStringMap(obj.get("env"));
            JsonElement cwdEl = obj.get("cwd");
            config.cwd = (cwdEl != null && cwdEl.isJsonPrimitive()) ? cwdEl.getAsString() : null;
        } catch (Exception e) {
            logger.warn("MCP config 解析失败, id={}, err={}", mcp.getId(), e.getMessage());
        }
        // 兜底：config 缺 transport 时按类型映射（0=远程http、1=本地stdio）
        if (config.transport == null) {
            config.transport = mcp.getType() == McpConfig.TYPE_LOCAL ? "stdio" : "http";
        }
        return config;
    }

    /**
     * 字符串 Map 解析（headers/env）：支持 JSON 对象或字符串两种形态
     */
    private Map<String, String> parseStringMap(JsonElement element) {
        if (element == null) {
            return null;
        }
        if (element.isJsonObject()) {
            Map<String, String> map = new HashMap<>();
            for (Map.Entry<String, JsonElement> entry : element.getAsJsonObject().entrySet()) {
                if (entry.getValue().isJsonPrimitive()) {
                    map.put(entry.getKey(), entry.getValue().getAsString());
                }
            }
            return map;
        }
        if (element.isJsonPrimitive()) {
            return parseHeadersString(element.getAsString());
        }
        return null;
    }

    /**
     * args 解析：JSON 字符串数组
     */
    private List<String> parseStringList(JsonElement element) {
        if (element == null || !element.isJsonArray()) {
            return null;
        }
        List<String> list = new ArrayList<>();
        for (JsonElement item : element.getAsJsonArray()) {
            if (item.isJsonPrimitive()) {
                list.add(item.getAsString());
            }
        }
        return list;
    }

    /**
     * 平铺 headers 字段解析（config JSON 内 headers 为字符串形态时）
     */
    private Map<String, String> parseHeadersString(String headers) {
        if (headers == null || headers.isEmpty()) {
            return null;
        }
        try {
            JsonElement el = GSON.fromJson(headers, JsonElement.class);
            return parseStringMap(el);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * tool_calls 参数 JSON 解析为 Map
     */
    private Map<String, Object> parseArguments(String argumentsJson) {
        if (argumentsJson == null || argumentsJson.isEmpty()) {
            return new HashMap<>();
        }
        try {
            JsonElement el = GSON.fromJson(argumentsJson, JsonElement.class);
            if (el != null && el.isJsonObject()) {
                return GSON.fromJson(el.getAsJsonObject(), Map.class);
            }
        } catch (Exception e) {
            logger.warn("MCP 工具参数解析失败, err={}", e.getMessage());
        }
        return new HashMap<>();
    }

    /**
     * 工具调用结果文本提取
     */
    private String readText(McpSchema.CallToolResult result) {
        if (result == null) {
            return "";
        }
        if (result.content() != null) {
            StringBuilder text = new StringBuilder();
            for (McpSchema.Content content : result.content()) {
                if (content instanceof McpSchema.TextContent) {
                    text.append(((McpSchema.TextContent) content).text());
                }
            }
            if (text.length() > 0) {
                return text.toString();
            }
        }
        if (result.structuredContent() != null) {
            return GSON.toJson(result.structuredContent());
        }
        return String.valueOf(result);
    }

    /**
     * 配置指纹：config JSON + 平铺列 + 更新时间变化即失效重建
     */
    private static long fingerprint(Mcp mcp) {
        return mcp.getId() * 31L + String.valueOf(mcp.getConfig()).hashCode() + String.valueOf(mcp.getUrl()).hashCode();
    }

    /**
     * 客户端缓存项
     */
    private record CachedClient(long fingerprint, McpSyncClient sync) {
    }

    /**
     * 工具缓存项
     */
    private record CachedTools(long fingerprint, List<McpToolInfo> tools) {
    }

    /**
     * 解析后的 MCP server 配置模型
     */
    private static class McpConfig {
        private static final int TYPE_REMOTE = 0;
        private static final int TYPE_LOCAL = 1;

        private String transport;       /* http/stdio */
        private String url;             /* 服务地址 */
        private Map<String, String> headers;    /* 请求头 */
        private String command;         /* stdio 命令 */
        private List<String> args;      /* stdio 参数 */
        private Map<String, String> env;        /* stdio 环境变量 */
        private String cwd;             /* stdio 工作目录 */
    }

    // ==================== 结果模型（内联） ====================

    /**
     * MCP 工具信息（供 Agent 装配 OpenAI tools）
     */
    public static class McpToolInfo {
        private long mcpId;                 /* 所属 MCP 服务ID */
        private String mcpName;             /* 所属 MCP 服务名称 */
        private String toolName;            /* 工具名称 */
        private String description;         /* 工具描述 */
        private Map<String, Object> inputSchema;    /* 入参 JSON Schema */

        public McpToolInfo(long mcpId, String mcpName, String toolName, String description, Map<String, Object> inputSchema) {
            this.mcpId = mcpId;
            this.mcpName = mcpName;
            this.toolName = toolName;
            this.description = description;
            this.inputSchema = inputSchema;
        }

        public long getMcpId() {
            return mcpId;
        }

        public String getMcpName() {
            return mcpName;
        }

        public String getToolName() {
            return toolName;
        }

        public String getDescription() {
            return description;
        }

        public Map<String, Object> getInputSchema() {
            return inputSchema;
        }
    }

    /**
     * MCP 连通性测试结果
     */
    public static class McpConnectResult {
        private boolean connectable;        /* 是否连通 */
        private String serverName;          /* 服务名称（server_info.name） */
        private String serverVersion;       /* 服务版本（server_info.version） */
        private String instructions;        /* 服务说明（server instructions） */
        private int toolCount;              /* 可用工具数量 */
        private long elapsedMs;             /* 测试耗时（毫秒） */
        private String message;             /* 测试过程描述 */
        private List<McpToolDetail> tools;  /* 可用工具明细 */

        public static McpConnectResult ok(String serverName, String serverVersion, String instructions,
                                          List<McpToolDetail> tools, long elapsedMs, String message) {
            McpConnectResult result = new McpConnectResult();
            result.connectable = true;
            result.serverName = serverName;
            result.serverVersion = serverVersion;
            result.instructions = instructions;
            result.toolCount = tools.size();
            result.elapsedMs = elapsedMs;
            result.message = message;
            result.tools = tools;
            return result;
        }

        public static McpConnectResult fail(int toolCount, long elapsedMs, String message) {
            McpConnectResult result = new McpConnectResult();
            result.connectable = false;
            result.toolCount = toolCount;
            result.elapsedMs = elapsedMs;
            result.message = message;
            result.tools = new ArrayList<>();
            return result;
        }

        public boolean isConnectable() {
            return connectable;
        }

        public String getServerName() {
            return serverName;
        }

        public String getServerVersion() {
            return serverVersion;
        }

        public String getInstructions() {
            return instructions;
        }

        public int getToolCount() {
            return toolCount;
        }

        public long getElapsedMs() {
            return elapsedMs;
        }

        public String getMessage() {
            return message;
        }

        public List<McpToolDetail> getTools() {
            return tools;
        }
    }

    /**
     * MCP 工具明细（连通测试结果展示用）
     */
    public static class McpToolDetail {
        private String name;        /* 工具名称 */
        private String title;       /* 工具标题 */
        private String description; /* 工具介绍 */

        public McpToolDetail(String name, String title, String description) {
            this.name = name;
            this.title = title;
            this.description = description;
        }

        public String getName() {
            return name;
        }

        public String getTitle() {
            return title;
        }

        public String getDescription() {
            return description;
        }
    }

}
