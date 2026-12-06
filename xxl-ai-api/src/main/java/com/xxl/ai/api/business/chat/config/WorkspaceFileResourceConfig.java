package com.xxl.ai.api.business.chat.config;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.constant.ChatFileKindEnum;
import com.xxl.ai.api.business.chat.service.ChatFileService;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.harness.runtime.RuntimePathTool;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.handler.SimpleUrlHandlerMapping;
import org.springframework.web.servlet.resource.PathResourceResolver;
import org.springframework.web.servlet.resource.ResourceHttpRequestHandler;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

/**
 * 工作区文件挂载：/chat/file/{uuid}/{visitorId}/{path}
 *
 * 只负责把工作区文件按真实类型发出去，展示还是下载由请求方决定；
 * uuid/visitorId 经 ChatFileService#resolve 反查工作区并完成边界校验。
 *
 * @author xxl-ai 2026-12-06
 */
@Configuration
public class WorkspaceFileResourceConfig {

    /** 挂载路径：{uuid}/{visitorId}/{工作区相对路径} */
    private static final String URL_MAPPING = "/chat/file/**";
    /** 页面文档沙箱：脚本可执行但不进入同源，读不到登录态与业务接口 */
    private static final String PAGE_SANDBOX_CSP = "sandbox allow-scripts allow-forms allow-popups";
    /** 浏览器可直接渲染的扩展名：其余文本类统一按纯文本输出，避免被当成下载 */
    private static final Set<String> NATIVE_EXTENSIONS = Set.of(
            ".html", ".htm", ".css", ".js", ".mjs", ".json", ".xml");
    /** 文本内容响应类型 */
    private static final MediaType TEXT_PLAIN = new MediaType("text", "plain", StandardCharsets.UTF_8);

    private final RuntimePathTool runtimePathTool;
    private final ChatService chatService;
    private final ChatFileService chatFileService;

    public WorkspaceFileResourceConfig(RuntimePathTool runtimePathTool,
                                       ChatService chatService,
                                       ChatFileService chatFileService) {
        this.runtimePathTool = runtimePathTool;
        this.chatService = chatService;
        this.chatFileService = chatFileService;
    }

    /**
     * 工作区文件处理器：挂载运行时根，区间 / 缓存 / MIME 由框架负责
     */
    @Bean
    public ResourceHttpRequestHandler workspaceFileRequestHandler() {
        ResourceHttpRequestHandler handler = new WorkspaceFileRequestHandler();
        /* locations 仅用于通过框架校验，实际路径由 resolver 解析；必须以分隔符结尾 */
        handler.setLocations(List.of(new FileSystemResource(runtimePathTool.root() + "/")));
        handler.setResourceResolvers(List.of(new WorkspaceFileResolver(chatService, chatFileService)));
        handler.setCacheControl(CacheControl.noStore());
        handler.setUseLastModified(false);
        return handler;
    }

    /**
     * 工作区文件映射：注解控制器优先（上传 / 文件树 / 删除），其余落到本处理器
     */
    @Bean
    public SimpleUrlHandlerMapping workspaceFileHandlerMapping(ResourceHttpRequestHandler workspaceFileRequestHandler) {
        SimpleUrlHandlerMapping mapping = new SimpleUrlHandlerMapping();
        mapping.setUrlMap(Map.of(URL_MAPPING, workspaceFileRequestHandler));
        /* 低于注解控制器、高于 Boot 默认静态资源（LOWEST_PRECEDENCE - 1） */
        mapping.setOrder(Ordered.LOWEST_PRECEDENCE - 2);
        mapping.setInterceptors(new WorkspaceFileHeaderInterceptor());
        return mapping;
    }

    /**
     * 文件处理器：文本类强制纯文本，其余沿用 Tomcat / 框架的 MIME
     */
    private static final class WorkspaceFileRequestHandler extends ResourceHttpRequestHandler {

        private final Map<String, MediaType> textMediaTypes = textMediaTypes();

        @Override
        protected MediaType getMediaType(HttpServletRequest request, Resource resource) {
            String filename = resource.getFilename();
            if (filename != null) {
                String extension = StringUtils.getFilenameExtension(filename);
                if (extension != null) {
                    MediaType mediaType = textMediaTypes.get(extension.toLowerCase(Locale.ROOT));
                    if (mediaType != null) {
                        return mediaType;
                    }
                }
            }
            return super.getMediaType(request, resource);
        }

        /**
         * 文本类扩展名 → text/plain：html / css / js / json / xml 由浏览器原生渲染，不在此列
         */
        private static Map<String, MediaType> textMediaTypes() {
            Map<String, MediaType> mediaTypes = new HashMap<>();
            Stream.concat(ChatFileKindEnum.TEXT.getExtensions().stream(),
                            ChatFileKindEnum.MARKDOWN.getExtensions().stream())
                    .filter(extension -> !NATIVE_EXTENSIONS.contains(extension))
                    .forEach(extension -> mediaTypes.put(extension.substring(1), TEXT_PLAIN));
            return mediaTypes;
        }
    }

    /**
     * 路径解析：/{uuid}/{visitorId}/{path} → 工作区真实文件；越界 / 不存在一律 404
     */
    private static final class WorkspaceFileResolver extends PathResourceResolver {

        private final ChatService chatService;
        private final ChatFileService chatFileService;

        private WorkspaceFileResolver(ChatService chatService, ChatFileService chatFileService) {
            this.chatService = chatService;
            this.chatFileService = chatFileService;
        }

        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            String path = resourcePath;
            while (path.startsWith("/")) {
                path = path.substring(1);
            }
            int first = path.indexOf('/');
            int second = first < 0 ? -1 : path.indexOf('/', first + 1);
            if (second < 0) {
                return null;
            }
            String uuid = path.substring(0, first);
            String visitorId = path.substring(first + 1, second);
            String relative = path.substring(second + 1);
            if (relative.isEmpty()) {
                return null;
            }
            try {
                /* 工作区边界、软链接逃逸与真实文件校验统一由 service 负责 */
                Agent agent = chatService.requireReadyAgent(uuid);
                Path target = chatFileService.resolve(agent, visitorId, relative);
                return new FileSystemResource(target);
            } catch (Exception e) {
                return null;
            }
        }
    }

    /**
     * 响应头：页面文档进沙箱；其余文件补防嗅探与跨源放行（沙箱下模块脚本 / 字体需要）
     */
    private static final class WorkspaceFileHeaderInterceptor implements HandlerInterceptor {

        @Override
        public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
            String path = request.getRequestURI().toLowerCase(Locale.ROOT);
            response.setHeader("X-Content-Type-Options", "nosniff");
            response.setHeader("Access-Control-Allow-Origin", "*");
            if (path.endsWith(".html") || path.endsWith(".htm") || path.endsWith(".svg")) {
                response.setHeader("Content-Security-Policy", PAGE_SANDBOX_CSP);
            }
            return true;
        }
    }

}
