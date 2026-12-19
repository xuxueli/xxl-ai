package com.xxl.ai.api.business.harness.model;

import com.openai.client.OpenAIClient;
import com.openai.client.OpenAIClientImpl;
import com.openai.core.ClientOptions;
import com.openai.core.Timeout;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.tool.cache.CacheTool;
import com.xxl.tool.cache.iface.Cache;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.crypto.Sha256Tool;
import io.micrometer.observation.ObservationRegistry;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.ToolCallingAdvisor;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.model.tool.ToolCallingManager;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.OpenAiEmbeddingModel;
import org.springframework.ai.openai.OpenAiEmbeddingOptions;
import org.springframework.ai.openai.http.okhttp.OpenAiHttpClientBuilderCustomizer;
import org.springframework.ai.openai.http.okhttp.SpringAiOpenAiHttpClient;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;

/**
 * LLM 模型工厂（spring-ai）
 *
 * 按「供应商模型运行时配置」（SupplierRuntime）程序化构建 spring-ai 模型：
 *  - 对话模型：OpenAiChatModel（OpenAI 兼容协议，覆盖 Deepseek / GLM / Ollama(/v1) 等）
 *  - 嵌入模型：OpenAiEmbeddingModel（向量化）
 * 对话模型按「供应商 + 模型 + 会话」缓存、条目内记录配置指纹校验有效性；
 * 嵌入模型按需构建，实例生命周期由 RAG 向量存储缓存持有。
 *
 * @author xxl-ai 2026-09-12
 */
@Component
public class LlmModelFactory {

    private static final Logger logger = LoggerFactory.getLogger(LlmModelFactory.class);

    /** 请求Header会话占位符：构建模型时按当前会话ID动态替换 */
    private static final String SESSION_PLACEHOLDER = "{session}";

    /** 对外请求 User-Agent（覆盖 spring-ai 默认的 spring-ai-openai） */
    private static final String USER_AGENT = "XXL-AI";

    /** 模型缓存容量上限 */
    private static final int CACHE_MAX = 1000;

    /** 模型缓存有效期（毫秒）：定期过期刷新，避免长期持有陈旧实例 */
    private static final long CACHE_EXPIRE = 5 * 60 * 1000L;

    /** 建连超时：沿用 OkHttp 默认值，避免供应商网关握手长时间挂起 */
    private static final Duration CONNECT_TIMEOUT = Duration.ofMinutes(1);

    /** 空闲读超时：连续 5min 收不到数据才判定超时，长流只要持续输出就不会被中断 */
    private static final Duration READ_IDLE_TIMEOUT = Duration.ofMinutes(5);

    /** 单次请求总时长上限：兜底防止连接无限挂起，覆盖写大文件等长响应场景 */
    private static final Duration REQUEST_CALL_TIMEOUT = Duration.ofMinutes(10);

    /** 请求超时策略：建连 / 空闲读 / 写 / 整轮分段控制，供对话客户端与 HTTP 客户端共用 */
    private static final Timeout REQUEST_TIMEOUT_POLICY = Timeout.builder()
            .connect(CONNECT_TIMEOUT)
            .read(READ_IDLE_TIMEOUT)
            .write(READ_IDLE_TIMEOUT)
            .request(REQUEST_CALL_TIMEOUT)
            .build();

    /** 对话模型缓存（supplierId:modelId:sessionId → 配置指纹 + ChatModel），5min 过期 */
    private final Cache<String, ChatModelEntry> chatModelCache = CacheTool.<String, ChatModelEntry>newLRUCache(CACHE_MAX)
            .expireAfterWrite(CACHE_EXPIRE)
            .build();

    /* 工具调用管理器（读取 spring.ai.tools.* 限额配置） */
    @Resource
    private ToolCallingManager toolCallingManager;

    /**
     * 获取（或构建）对话模型，并包装为 ChatClient
     *
     * @param runtime   供应商模型运行时配置
     * @param sessionId 会话标识（用于替换自定义Header中{session}占位符，可为空）
     */
    public ChatClient chatClient(SupplierRuntime runtime, String sessionId) {
        // 显式注入工具调用管理器，避免手动构建 ChatClient 时使用 Spring AI 默认 40/150 限额
        return ChatClient.builder(chatModel(runtime, sessionId))
                .defaultAdvisors(ToolCallingAdvisor.builder()
                        .toolCallingManager(toolCallingManager)
                        .build())
                .build();
    }

    /**
     * 获取（或构建）对话模型：按 供应商+模型+会话 缓存，配置指纹校验有效性
     *
     * 仅当自定义 Header 使用 {@code {session}} 占位符（需按会话隔离）时才把 sessionId 纳入缓存键，
     * 否则同一模型跨会话复用，避免每个对话都构建一个模型实例。
     */
    private OpenAiChatModel chatModel(SupplierRuntime runtime, String sessionId) {

        // store key：仅表达「供应商 + 模型 + 会话」身份，配置是否变化由条目内指纹判断
        String sessionKey = usesSessionHeader(runtime.getHeaders()) && StringTool.isNotBlank(sessionId) ? sessionId : "";
        String key = runtime.getSupplierId() + ":" + runtime.getModelId() + ":" + sessionKey;
        String fingerprint = configFingerprint(runtime);

        // load valid data：配置未变化则复用；指纹不一致说明配置已变更，重建并覆盖旧条目
        ChatModelEntry entry = chatModelCache.getIfPresent(key);
        if (entry != null && entry.fingerprint.equals(fingerprint)) {
            return entry.model;
        }

        /**
         * 构建对话模型配置Options
         */
        OpenAiChatOptions options = OpenAiChatOptions.builder()
                .baseUrl(normalizeBaseUrl(runtime.getBaseUrl()))
                .apiKey(runtime.getApiKey())
                .model(runtime.getModelName())
                /*
                 * 流式响应默认不返回用量；开启后供应商会在响应结束后补发 usage 块，
                 * 否则会话观测的 Token 用量始终为 0。
                 */
                .streamUsage(true)
                .customHeaders(buildHeaders(runtime.getHeaders(), sessionId))
                /*
                 * 不在此设置 timeout：OpenAiChatOptions.timeout 是单个时长，会退化成
                 * read/write/call 同值，无法表达「空闲读 5min、整轮 10min」。
                 * 超时统一由下方自建 OpenAIClient 的 ClientOptions.timeout 分段配置。
                 */
                .build();

        /*
         * 构建对话模型客户端
         *
         * 自建 OpenAIClient：Spring AI 在 options.timeout 为空时使用 DEFAULT_TIMEOUT(60s)
         * 构造 ClientOptions，并在每次请求时以 RequestOptions 覆盖 OkHttp 客户端上的超时，
         * 因此仅靠 httpClientCustomizer 配置的时间不会生效。这里把分段 Timeout 写进
         * ClientOptions，并关闭 SDK 自带重试，重试统一交给 ChatTool 的连续失败链路。
         */
        ClientOptions.Builder clientOptionsBuilder = ClientOptions.builder()
                .httpClient(buildHttpClient())
                .baseUrl(normalizeBaseUrl(runtime.getBaseUrl()))
                .apiKey(runtime.getApiKey())
                .timeout(REQUEST_TIMEOUT_POLICY)
                .maxRetries(0);
        buildHeaders(runtime.getHeaders(), sessionId).forEach(clientOptionsBuilder::putHeader);
        OpenAIClient openAiClient = new OpenAIClientImpl(clientOptionsBuilder.build());
        OpenAiChatModel model = OpenAiChatModel.builder()
                .openAiClient(openAiClient)
                .openAiClientAsync(openAiClient.async())
                .options(options)
                .build();
        chatModelCache.put(key, new ChatModelEntry(fingerprint, model));

        logger.debug("LLM 对话模型构建完成, supplierId={}, modelId={}", runtime.getSupplierId(), runtime.getModelId());
        return model;
    }

    /**
     * 构建嵌入模型：每次返回新实例，实例生命周期与缓存复用由调用方（RAG 向量存储）管理
     */
    public EmbeddingModel buildEmbeddingModel(SupplierRuntime runtime) {
        OpenAiEmbeddingOptions options = OpenAiEmbeddingOptions.builder()
                .baseUrl(normalizeBaseUrl(runtime.getBaseUrl()))
                .apiKey(runtime.getApiKey())
                .model(runtime.getModelName())
                .customHeaders(buildHeaders(runtime.getHeaders(), null))
                .build();
        OpenAiEmbeddingModel model = OpenAiEmbeddingModel.builder()
                .options(options)
                .httpClientBuilderCustomizer(httpClientCustomizer())
                .build();
        logger.debug("LLM 嵌入模型构建完成, supplierId={}, modelId={}", runtime.getSupplierId(), runtime.getModelId());
        return model;
    }

    /**
     * 模型配置指纹：BaseURL（归一化后）/ API Key / 模型标识 / 自定义 Header 任一变化即产生新指纹，
     * 作为缓存条目的有效性依据，配置变更后无需主动失效旧缓存。
     */
    public String configFingerprint(SupplierRuntime runtime) {
        StringBuilder canonical = new StringBuilder();
        canonical.append(normalizeBaseUrl(runtime.getBaseUrl())).append('\n')
                .append(runtime.getModelName()).append('\n')
                .append(runtime.getApiKey()).append('\n');
        // Header 为无序 Map，按 key 排序后参与计算，保证同一配置产出的指纹稳定
        if (runtime.getHeaders() != null) {
            new TreeMap<>(runtime.getHeaders()).forEach((key, value) -> canonical.append(key).append('=').append(value).append('\n'));
        }
        return Sha256Tool.sha256(canonical.toString());
    }

    /**
     * 构建对话 HTTP 客户端：分段超时 + User-Agent 覆盖
     *
     * 超时同时写入 SpringAiOpenAiHttpClient 与 ClientOptions：前者供 OkHttp 建连使用，
     * 后者在每次请求时作为 RequestOptions 下发，避免被 Spring AI 的默认 60s 覆盖。
     */
    private SpringAiOpenAiHttpClient buildHttpClient() {
        SpringAiOpenAiHttpClient.Builder builder = SpringAiOpenAiHttpClient.builder()
                .observationRegistry(ObservationRegistry.NOOP)
                .timeout(REQUEST_TIMEOUT_POLICY);
        httpClientCustomizer().customize(builder);
        return builder.build();
    }

    /**
     * 构建 HttpClient 定制器：仅覆盖 User-Agent，超时由 ClientOptions 统一控制
     *
     * 不在此设置超时：Spring AI 请求时会用 RequestOptions.timeout 覆盖 OkHttp 客户端超时。
     */
    private OpenAiHttpClientBuilderCustomizer httpClientCustomizer() {
        return builder -> builder.interceptor(chain -> chain.proceed(
                chain.request().newBuilder()
                        .header("User-Agent", USER_AGENT)
                        .build()));
    }

    /**
     * 归一化供应商BaseURL：结尾去斜杠；裸地址（无路径前缀，如 Ollama http://host:11434）
     * 自动补 /v1 OpenAI 兼容版本前缀，保证 /chat/completions、/embeddings 正确解析
     */
    private String normalizeBaseUrl(String baseUrl) {
        String url = baseUrl == null ? "" : baseUrl.trim();
        if (url.endsWith("/")) {
            url = url.substring(0, url.length() - 1);
        }
        try {
            String path = URI.create(url).getPath();
            if (StringTool.isBlank(path) || "/".equals(path)) {
                url = url + "/v1";
            }
        } catch (Exception e) {
            // 非法 URL：按原值使用，交由后续请求报错，避免此处直接抛断
            logger.warn("供应商 BaseURL 解析失败，按原值使用, url={}, err={}", url, e.getMessage());
        }
        return url;
    }

    /**
     * 请求 Header 是否使用 {session} 占位符（决定模型是否需按会话隔离缓存）
     */
    private boolean usesSessionHeader(Map<String, String> headers) {
        if (headers == null || headers.isEmpty()) {
            return false;
        }
        for (String value : headers.values()) {
            if (value != null && value.contains(SESSION_PLACEHOLDER)) {
                return true;
            }
        }
        return false;
    }

    /**
     * 解析请求Header：key/value 映射，{session} 占位符按会话ID替换，
     * 会话ID为空时跳过带占位符的Header
     */
    private Map<String, String> buildHeaders(Map<String, String> headers, String sessionId) {
        Map<String, String> result = new LinkedHashMap<>();
        if (headers != null && !headers.isEmpty()) {
            for (Map.Entry<String, String> entry : headers.entrySet()) {
                String key = entry.getKey();
                String value = entry.getValue();
                if (StringTool.isBlank(key)) {
                    continue;
                }
                if (value != null && value.contains(SESSION_PLACEHOLDER)) {
                    if (StringTool.isBlank(sessionId)) {
                        continue;
                    }
                    value = value.replace(SESSION_PLACEHOLDER, sessionId);
                }
                result.put(key.trim(), value == null ? "" : value);
            }
        }
        return result;
    }

    /**
     * 对话模型缓存条目：记录构建时的配置指纹，指纹变化即重建
     */
    private static class ChatModelEntry {
        private final String fingerprint;
        private final OpenAiChatModel model;

        private ChatModelEntry(String fingerprint, OpenAiChatModel model) {
            this.fingerprint = fingerprint;
            this.model = model;
        }
    }

}
