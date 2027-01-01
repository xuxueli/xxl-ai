---
name: xxl-ai
description: 在 XXL-AI 前后端分离模式（xxl-ai-api 端口 8080 + xxl-ai-ui 端口 3000，Element Plus + TypeScript）下新增或改造业务模块时加载；覆盖 business/harness 边界、对话运行时、会话文件与观测、建表 → 后端 → 前端 → 菜单权限 → 验证全流程。触发位置：xxl-ai-api 的 business 包、framework/constant/enums/XxlRoleEnum.java，或 xxl-ai-ui/src/modules。
---

# XXL-AI · 前后端分离模式开发 Skill

把 `xxl-ai-api` + `xxl-ai-ui` 当作脚手架，规范、快速地新增或改造业务模块。本 Skill 是 `AGENTS.md` 在前后端分离模式的落地手册，只补充该模式的流程、结构、落位与校验；通用底线直接遵循 `AGENTS.md`。

**使用约定**：通用底线（沟通与注释、设计原则、变更边界、依赖版本、国际化、验收与提交）直接遵循 `AGENTS.md`，本文件不重复；两者冲突时以 `AGENTS.md` 为准。语言默认 `zh`，由后端基础配置经 `setLang` 同步；验收以 §9「校验清单」为准，设计原则不过则其余项视为未通过。

适用：前端 Vue3（Element Plus + TS）；新增带列表页的标准 CRUD；或只做后端接口而不动前端（取 §5.1-§5.2）。

阅读顺序：工程认知（§1-§2）→ 需求与流程（§3）→ 数据与前后端落位（§4-§6）→ 运行时与专题（§7-§8）→ 校验与参考（§9-§10）。

## 1. 工程结构与模块划分

### 1.1 工程结构速览

```text
xxl-ai-api/src/main
├── java/com/xxl/ai/api/framework/         平台内置：controller/{system,base}、service(+impl)、mapper、
│                                          model/{entity,dto,adaptor}、constant/{enums,consts}、
│                                          web/{xxlsso,xxllog,error}、annotation/config/util
├── java/com/xxl/ai/api/business/{module}/ 业务模块（功能完备；同名业务一级化，多业务按 {module}/{business} 聚合）
├── java/com/xxl/ai/api/business/harness/  运行时支撑层（loop/content/session/tool/runtime/model/memory/mcp/skill/rag），无 controller
├── resources/mapper/framework/…           平台 Mapper XML
└── resources/mapper/business/{module}/    业务 Mapper XML（按模块平铺，文件名标识业务）

xxl-ai-ui/src
├── modules/framework/{domain}/{module}/   平台内置模块（auth/system/dashboard/help/common；pages+api+types 同模块聚合）
├── modules/business/{module}/             业务模块（pages/ + api/ + types/；共享件可加 components/、composables/；
│                                          互动模块可加 config/、utils/，如 chat 的步骤注册表与事件构建）
├── i18n/locales/{zh,en}.json              文案单一来源（按域节点分区）
└── types/index.ts                         全局基础类型（Response/PageModel/PageQuery…）
```

### 1.2 模块命名与归属

- 后端业务现有模块：`agent / chat / knowledge / mcp / memory / schedule / session / skill / space / supplier / tool`；`harness` 为运行时支撑层。
- 前端业务现有模块：`agent / chat / knowledge / mcp / memory / schedule / session / skill / space / supplier / tool`；知识库按 `knowledge/{base,doc}` 多业务聚合。
- 命名、注释、依赖版本见 `AGENTS.md` 第四、五节，不再重复。

## 2. 分层边界与依赖规则

### 2.1 business / harness 边界判定

| 层 | 职责 | 边界 |
|---|---|---|
| `business/{module}` | 业务编排（校验、空间归属、状态回写、DTO 组装）+ 全部对外入口 | 自带 controller，路径 `/{module}[/{business}]` |
| `business/harness` | 运行时能力（模型构建/对话执行、对话 worker + 队列/结果流/SSE、MCP、RAG、技能沙箱、供应商探测） | **不定义任何 `@RestController`**、不校验空间归属、不新增元数据表 |

```text
business/harness
├── loop      ChatTool（生成编排 + 重试 + 终态）+ ChatTaskQueueTool（任务队列）+ ChatSseMessageQueueTool（结果流 + SSE）+ ChatAliveTool（任务租约）+ ChatEventCodec（事件 JSON）
├── content   ContentTool（历史裁剪、系统指令 + 记忆、RAG Advisor 装配）
├── session   SessionTool（消息回写 + 事件写入 + 状态/指标，只做存储写入）
├── tool      ToolAssemblyTool（MCP + Skill + 运行时沙箱工具装配）+ BuiltinToolCatalog（内置工具目录）
├── runtime   RuntimePathTool、RuntimeToolFactory、SkillShellTracker（工作区隔离与执行沙箱）
├── model     LlmModelFactory、LlmChatTool、ModelRequestAdvisor（每次真实模型请求快照，最内层 Advisor）、ModelStepListener、SupplierApiTool（模型构建/调用、供应商探测）
├── memory    MemoryTool、MemoryArchiveTool（长期记忆注入与归档）
├── mcp       McpClientTool、McpToolFactory
├── skill     SkillToolFactory、SkillSyncTool、SkillPathTool（技能物化、上传临时目录、共享目录与工具装配）
└── rag       RagTool（云版扩展：向量化/检索/清理/Advisor）+ EmbeddingBatchingStrategy（嵌入批处理策略）
```

一句话判定：业务编排（校验归属、读写业务状态、组装返回）→ `business/{module}` 的 Service；只是它调用的底层能力（HTTP、SDK、模型、向量库、进程沙箱、SSE/队列）→ `harness`。

### 2.2 依赖方向、禁止项与横切约定

- **单向依赖**：业务 Service/Controller 直接注入 harness 工具类。示例：`AgentServiceImpl`→`RuntimeToolFactory#evictAgent`、`SkillServiceImpl`→`SkillSyncTool#evict`、`KnowledgeDocServiceImpl`/`KnowledgeBaseServiceImpl`→`RagTool`、`SupplierServiceImpl`→`SupplierApiTool`、`McpServiceImpl`→`McpClientTool`、`ChatService`→`ChatTool`。
- **允许反向读元数据**：harness 可按 ID 经 business 的 Mapper/Service 读配置，但不把 CRUD 挪进 harness。
- **禁止项**：`business/{module}` 不得新增 `client/rag/tool/stream` 等运行时子包，不得直接依赖 spring-ai / Milvus / MCP SDK / Redis；harness 不得新增 controller 与元数据表。例外：定时任务调度与日志巡检的主节点锁内聚在 `business/schedule/scheduler/` 对应 Tool 内。
- **命名**：harness 内新增能力优先 `XxxTool` / `XxxClient` / `XxxFactory`。
- **RAG 嵌入批处理**：Milvus / Redis 向量存储构建必须统一设置 `.batchingStrategy(embeddingBatchingStrategy)`（`RagTool` 注入 `EmbeddingBatchingStrategy`）；策略先委托 `TokenCountBatchingStrategy` 保留 token 上限，再按 `xxl-ai.rag.embedding.max-batch-size`（默认 `10`，`<=0` 不限制条数）切分，兼容嵌入服务对单批 `input` 条数的硬限制，禁止在向量存储构建处硬编码批量条数。
- **逗号 ID 解析单一来源**：Agent 绑定字段（`kbIds / mcpIds / skillIds`）等逗号分隔 ID 统一走 `framework/util/IdListUtil#parseLongIds`，不在各工具工厂重复私有解析。
- **例外**：`harness/loop/ChatTool` 按 uuid 复校 Agent 并回填消息，属对话域运行时的既定行为。运行时接口 URL 保持不变，前端 `api/` 无需改动。

## 3. 环境、命令与开发流程

### 3.1 环境与命令

前置：JDK 17+、Maven 3.6+、Node 22+、MySQL 8、Redis（RAG 向量化另需 Milvus）。

```bash
# 初始化数据库：执行 doc/db/tables_xxl_ai.sql（字符集要求见 §3.4）
# 本地启动（连接配置见 xxl-ai-api/src/main/resources/application.properties，默认 admin/123456）
cd xxl-ai-api && mvn spring-boot:run      # 8080
cd xxl-ai-ui && npm i && npm run dev      # 3000（代理 /api → 8080）
cd xxl-ai-sample && mvn spring-boot:run    # 8091（可选）

# 构建与部署（前端产物内嵌 api，单包单端口）
cd xxl-ai-ui && npm i && npm run build && npm run sync:dist && cd ..
mvn clean package -Dmaven.test.skip=true
java -jar xxl-ai-api/target/xxl-ai-api-*.jar          # http://localhost:8080
cd docker && docker compose up -d --build              # 或起 docker 栈
```

- 前端为 **Hash 路由**（`/#/xxx`），无需服务端回退；生产 `VITE_APP_BASE_API` 为空、接口在根路径。
- `xxl-ai-api` / `xxl-ai-sample` 的 Dockerfile 均为 `ADD target/*.jar`：compose 构建前必须完成模块打包，只跑 `-pl xxl-ai-api` 会让 sample 镜像报 `lstat .../target: no such file`。

### 3.2 需求落盘与方案模板

每个需求在项目根目录 `xxl-ai-spec/` 下生成一个需求子目录，把执行中产出的「方案 + SQL」沉淀其中，便于追溯与复用：

1. **目录命名**：`xxl-ai-spec/{yyyyMMdd}-{business}/`（同日多个需求用业务名区分，如 `20260830-product`）。
2. **方案**：`方案.md`，一份完整开发方案文档，须覆盖「需求相关 / 数据库设计 / 菜单·授权 / 后端改造 / 前端改造 / 验证结果」六大块，按下方模板生成骨架后随实现同步回填。
3. **SQL**：建表 SQL 与菜单/权限 SQL 一并落盘（如 `{business}-table.sql`、`{business}-init.sql`），作为本需求专属脚本；如需进总库初始化，再同步一份到 `doc/db/`。

执行全程保持该目录与实现同步：先建目录落方案骨架 → 建表写 SQL → 落位实现 → 验证后回填结论。

**方案模板**

```markdown
# {业务名}开发方案（{module}/{business}）

> 需求目录：`xxl-ai-spec/{yyyyMMdd}-{business}/` | 日期：{yyyy-MM-dd}

## 一、需求相关
| 项 | 结论 |
|---|---|
| 运行模式 | 前后端分离（xxl-ai-api 8080 + xxl-ai-ui 3000） |
| 模块/业务命名 | `{module}`（同名业务一级化；多业务模块为 `{module}/{business}`），包 `com.xxl.ai.api.business.{module}` |
| 核心字段与业务规则 | 字段清单 + 必填/唯一/模糊搜索规则 |
| 状态/枚举下拉 | 无 / 枚举 `{XxxEnum}`（business/{module}/{business}/enums） |
| 页面形态 | 标准 CRUD / 详情页 / 多页签 |
| 出码方式 | AI 按模板直生等价代码 |
| 验证范围 | 编译验证 or 起 api+vue 联调 |

## 二、数据库设计
表：`xxl_ai_{business}`
| 字段 | 类型 | 说明 | 备注 |
|---|---|---|---|
| id | BIGINT | 主键自增 | 框架约定 |
| {field} | {type} | {说明} | {必填/模糊/唯一/下拉} |
| add_time | DATETIME | 新增时间 | NOW() |
| update_time | DATETIME | 更新时间 | NOW() |

索引/约束：`i_` 前缀唯一索引（如有）。
状态枚举取值：`{code-title}`（存 `xxl_ai_*` 之外用框架枚举）。
SQL 脚本：`{business}-table.sql`

## 三、菜单 / 授权
- 菜单（type=1）：`{名称}` permission=`{module}:default`（同名业务）或 `{module}:{business}`（多业务） url=`/{module}` 或 `/{module}/{business}`，在 `XxlRoleEnum#buildRoleResources` 对应角色分支追加
- 按钮：默认复用所属菜单权限标识（`{module}:default` / `{module}:{business}`），前端 `v-hasPermi` 直接引用，无需单独注册；仅当需要按钮级细粒度管控时再追加 type=2 资源
- 授权：在 `buildRoleResources` 对应角色分支（如 `if (role == ADMIN)`）追加即对该角色可见，无需数据库授权
- 落盘：`{business}-init.sql`（仅建表/种子数据；菜单走枚举注册）

## 四、后端改造
| 文件 | 位置 | 要点 |
|---|---|---|
| `{Business}.java` | business/{module}/model/ | 实体驼峰；Date 字段 @JsonFormat |
| `{Business}Mapper.java` | business/{module}/mapper/ | insert/delete/update/load/pageList/pageListCount |
| `{Business}Mapper.xml` | resources/mapper/business/{module}/ | resultMap 显式映射；add/update_time 用 NOW()；查询 <if> 动态拼条件 |
| `{Business}Service.java` | business/{module}/service/ | 方法顺序 pageList/load/insert/delete/update |
| `{Business}ServiceImpl.java` | business/{module}/service/impl/ | StringTool 校验，失败 Response.ofFail |
| `{Business}Controller.java` | business/{module}/controller/ | 全 @XxlSso；分页 offset/pagesize；删除 @RequestBody List<Long> |

接口：`/{module}/pageList|load|insert|delete|update`（多业务模块为 `/{module}/{business}/...`）

## 五、前端改造
| 文件 | 位置 | 要点 |
|---|---|---|
| `types/index.ts` | modules/business/{module}/ | 实体 + Query(pageNum/pageSize) + Form(Pick 可编辑字段) |
| `api/index.ts` | modules/business/{module}/ | `{business}Api` 命名空间；pageList 内转换 offset/pagesize |
| `pages/index.vue` | modules/business/{module}/ | 模板五区 + script 四区；`FORM_DEFAULTS` + `@closed`；按钮 v-hasPermi |

## 六、验证结果 / 变更记录
- [ ] 需求结论确认并回填第一节
- [ ] 建表 SQL 执行通过，字段与实体一致
- [ ] XxlRoleEnum 菜单/按钮已注册且终端可见
- [ ] 后端 `mvn -q compile` 通过
- [ ] 前端 vue-tsc / eslint 通过
- [ ] 联调：菜单可见、CRUD/搜索可用、无权限按钮隐藏、空参数友好提示
- [ ] 变更记录（本次改动时间与说明）
```

### 3.3 标准流程

0. **需求落盘（先建立）**：按 §3.2 在项目根 `xxl-ai-spec/{yyyyMMdd}-{business}/` 创建需求子目录，随后确认的需求结论、方案、SQL 全部落入该目录。
1. **需求确认（第一步，必须）**：接到任务先不写代码，主动向用户确认需求细节，用户确认后再执行。至少确认：模块与业务命名（`{module}/{business}`）及目录归属；核心字段、状态/枚举下拉、是否需文件上传/富文本等特殊组件；页面形态（标准 CRUD / 详情页 / 多页签，仅动后端时则不动前端）；菜单+按钮+角色授权是否一并处理；验证范围与启动端口（api 8080 / vue 3000）。确认结果即时回填到子目录 `方案.md`。
2. **建表**：按 §4.1 建 `xxl_ai_*` 表，SQL 脚本写入该需求子目录（如 `{business}-table.sql`、`{business}-init.sql`）。
3. **生成或手写代码**：平台内置代码生成器已下线，缺省由 AI 按模板直生等价代码落位（后端 6 件套 + 前端 vue3 文件），落位细则见 §5.1 / §6。
4. **落位**：业务一级化——后端 Java 落 `business/{module}`（同名业务；多业务模块在模块下再分 `{business}`），Mapper XML 落 `resources/mapper/business/{module}/`；前端业务模块聚合落 `modules/business/{module}/`（pages/index.vue + api/index.ts + types/index.ts）。
5. **菜单/权限**：在 `XxlRoleEnum#buildRoleResources` 对应角色分支追加菜单(type=1)；页面按钮 `v-hasPermi` 复用菜单权限标识（需按钮级细粒度时再追加 type=2 按钮资源）。
6. **验证**：按 §9 分组执行（先设计原则，再后端 / 前端 / 权限 / 边界，最后联调）；起 `xxl-ai-api`(8080) + `xxl-ai-ui`(3000，代理 /api→8080)，确认菜单可见、CRUD 可用、权限生效；验证结果回填 `方案.md`。

### 3.4 SQL 执行规范（强制，防乱码）

写/执行任何含中文的 SQL（建表、菜单/权限初始化、联调造测试数据 INSERT 等）前，必须确保连接字符集为 utf8mb4，否则中文 `COMMENT`/表名/`INSERT` 数据落库会乱码。本项目 MySQL 跑在 docker 容器（容器名 `xxl-ai-mysql`，docker-compose 定义），服务端已配置 utf8mb4，但 CLIENT 侧 CLI 默认连接字符集是 **latin1**，必须显式指定 utf8mb4：

```bash
# docker 容器内执行（密码见 docker/.env 的 MYSQL_ROOT_PASSWORD）
docker exec -i xxl-ai-mysql mysql --default-character-set=utf8mb4 -uroot -p"$MYSQL_ROOT_PASSWORD" xxl_ai < xxx.sql

# 宿主机 mysql 客户端执行
mysql --default-character-set=utf8mb4 -h127.0.0.1 -P3306 -uroot -p xxl_ai < xxx.sql
```

## 4. 数据、契约与会话模型

### 4.1 数据库约定

- 表名前缀 `xxl_ai_`；字段下划线命名，Java 属性驼峰。
- 公共字段 `id`（自增主键）、`add_time`、`update_time`；状态字段 `TINYINT`（0 正常 / 1 停用类）。
- 唯一索引 `i_` 前缀；字段一律 `COMMENT`；枚举取值不建表，优先用框架枚举（见 §4.2）。
- 状态类下拉优先选择框/单选；`add_time` / `update_time` 写入用 `NOW()`。
- 所有 `.sql` 首行含 `SET NAMES utf8mb4;`。

### 4.2 枚举与下拉

业务模块枚举（含下拉）统一放 `business/{module}/{business}/enums`，实现 `EnumTool.IEnum(getCode/getTitle)`；`framework/constant/enums` 仅保留平台内置枚举，业务代码一律不侵入。后端 `/system/dict/loadEnumItem` 动态扫描 `com.xxl.ai` 根包内包含 IEnum 枚举的包（一次扫描后缓存），按枚举名解析；前端 `useEnumOption('XxxEnum')` 自动取 `{code,title}`（实现见 `src/composables/useEnumOption.ts`）。

### 4.3 会话数据模型与状态机

| 表 | 职责 | 关键约束 |
|---|---|---|
| `xxl_ai_session` | 会话属性 + 状态 + `trigger_type/schedule_task_id` + `metrics_json/context_json` | `status` 实时落库，不由消息状态派生；普通对话 `trigger_type=manual`，定时任务会话为 `schedule` 并记录 `schedule_task_id` |
| `xxl_ai_session_message` | 用户输入 / 助手最终输出 | 用户 `parent_message_id=0`；助手指向本轮用户消息 |
| `xxl_ai_session_event` | 模型步骤 / 工具 / 提示 / 重试 / 错误 | 只挂助手消息；`model` 存 `llm_data.reasoning` 与 `llm_data.response`（思考 + 正文 + 工具调用 + 结束原因），`tool` 存 `tool_data`，`notice/retry` 存 `notice`，`error` 存 `error` |

- 历史上下文只读 Message 正文；事件只服务展示、指标与后续观测，不作为历史重建源。
- `tool_data` 显式携带 `source`（`builtin/mcp/rag`），由工具装配方写入，渲染层不再按工具名推断来源。
- 知识库检索（RAG）复用 `tool` 事件：`source=rag`、`name=KnowledgeRetrieval`、`label=知识库名称`、`args={query}`、`result=命中段数与片段`、`details=[{id,score,text}]`，由 `RagTraceAdvisor` 在 `QuestionAnswerAdvisor` 检索前后写入；不新增事件类型、不建表。
- 删除用户消息时按 `parent_message_id` 连带删除助手回复与全部事件，并重建指标。
- **会话按需加载**：`conversation` / `pageMsgList` 只返回消息正文，不查询执行事件；展开某条消息过程时按 messageId 调 `messageEvents`（C 端 `GET /chat/session/msgEvents`、管理端 `GET /session/msgEvents`，管理端校验空间与 Agent 归属）补载。前端以 `ChatMessage.record / processLoaded / processLoading` 标记懒加载状态，`MessageTimeline` 与 `SessionTrace` 在展开时才异步拉事件。
- **管理端会话删除**：`POST /session/delete` 接收会话 ID 集合（单条/批量），先一次查询校验会话归属当前空间，再逐个会话同步清理；事件与消息按 `LIMIT 1000` 分批删除（无外层大事务，最后删会话主记录），公开删除复用同一 `deleteCascade`。删除后当前页最后一条被删自动回退一页，被删会话的详情抽屉自动关闭。
- **Agent 删除**：先清理运行时工作区、会话/消息/事件与长期记忆，再删除 Agent；清理异常时 Agent 仍在，重试可继续清理。

| 维度 | 枚举 | 落点/消费 |
|---|---|---|
| 会话 | `idle/running/completed/failed/aborted` | `SessionStatusEnum`，`xxl_ai_session.status`，列表与 SSE `session` 共用 |
| 会话触发来源 | `manual/schedule` | `SessionTriggerEnum`，`xxl_ai_session.trigger_type`；普通会话与定时任务会话区分，禁止裸写字符串 |
| 消息角色 | `user/assistant` | `SessionRoleEnum`，`xxl_ai_session_message.role`，替代原 `SessionConstant` 常量类 |
| 消息（用户） | `completed` | 用户消息落库即完成 |
| 消息（助手） | `running/success/error/aborted/truncated` | 前端 `pending = status === 'running'` |
| 事件 | `running/success/error/aborted` | 模型步骤/工具执行过程 |

- 开轮置会话 `running`；终态按本轮结果落 `completed/failed/aborted`；仍存在 running 消息时保持 `running`。
- 超时兜底：消息仍 `running`、创建超过阈值（30min，DB `NOW()` 与 `add_time` 比较）且无活动租约 → 消息 `error`、会话 `failed`；有活动租约的在途长任务不误杀；**不做启动全量恢复**（集群下会误伤其它节点在途生成）。完整超时矩阵见 §7.3。

### 4.4 供应商模型与上下文窗口

- `xxl_ai_supplier_model.context_window` 默认 `1000000`；空值 / 非法值保存时回退默认值，后端以 `SupplierModelConstant#contextWindowOrDefault` 为单一来源；前端编辑表单上下文窗口输入宽度 50%，留空使用默认值并展示提示。
- 模型表字段：`model`（模型标识，展示与搜索唯一来源）、`type`、`tags`（逗号分隔）、`context_window`；模型不再有 `name`（模型展示名称）与 `status`（模型状态）字段，状态统一由供应商 `xxl_ai_supplier.status` 维护（0-正常 / 1-停用），运行时加载与 Agent / 知识库关联校验只判供应商状态；供应商模型分页搜索按 `model` 模糊匹配。
- 模型类型：`ModelTypeEnum` 声明顺序 `CHAT(0, "会话模型") / EMBEDDING(1, "嵌入模型") / TEXT_TO_IMAGE(2, "文生图模型")`，编码连续；`ModelTypeEnum#isChat` 仅 code 0，前端 `isChatModelType` 同步；模型类型下拉按枚举顺序展示，新增模型默认选中第一个会话模型。
- 模型标签：`ModelTagEnum` 声明 `REASONING("reasoning", "推理", {CHAT})` 与 `MULTIMODAL("multimodal", "多模态", {CHAT, EMBEDDING, TEXT_TO_IMAGE})`（字符串编码不实现 `EnumTool.IEnum`），统一提供 `normalize / parse / format / isMultimodal / isApplicable`；`tags` 在库内与 `SupplierRuntime` 存逗号字符串、DTO 为 `List<String>`，切换模型类型移除不适用标签；`SupplierModelConstant` 只保留上下文窗口默认值/归一。前端把 `MODEL_TAGS / MODEL_TAG_TYPES / isModelTagApplicable / normalizeModelTags` 收敛在 `supplier/types/supplierModel.ts`（对齐 Desk `common/shared/model.ts`），`model.vue` 复用共享定义与 i18n 文案。云版 `multimodal` 决定图片附件是否直传（`AttachmentContentTool`），`reasoning` 目前仅作元数据展示与归一，不注入 Spring AI 请求参数。
- 业务关联下拉过滤：`SupplierController#listBySpace` 增加可选 `modelType`，只返回 `status=0` 的正常供应商，`modelType>=0` 时还要求其下存在该类型模型；`SupplierModelController#listBySupplier` 增加可选 `type` 过滤模型；Agent 使用会话模型（`listBySpace(0)` + `listBySupplier(supplierId, 0)`，默认选第一个会话模型），知识库使用嵌入模型（`listBySpace(1)` + `listBySupplier(supplierId, 1)`）。
- 预设模型 `deepseek-v4.1-flash` 标签为 `reasoning,multimodal`；前端模型列表展示模型标签列，编辑弹窗使用按模型类型过滤的多选标签。

## 5. 服务端 / 主进程实现

### 5.1 后端 6 件套与通用约定

以业务 `Demo`、模块 `demo` 为例，包名 `com.xxl.ai.api.business.demo`（同名业务一级化）：

| 文件 | 位置 | 说明 |
|---|---|---|
| `Demo.java` | `java/.../business/demo/model/Demo.java` | 实体，字段驼峰 |
| `DemoMapper.java` | `java/.../business/demo/mapper/DemoMapper.java` | insert/delete/update/load/pageList/pageListCount |
| `DemoMapper.xml` | `resources/mapper/business/demo/DemoMapper.xml` | resultMap 显式映射；`add_time/update_time` 用 `NOW()` |
| `DemoService.java` / `DemoServiceImpl.java` | `java/.../business/demo/service/(impl/)` | 方法顺序 `pageList/load/insert/delete/update` |
| `DemoController.java` | `java/.../business/demo/controller/DemoController.java` | `@RestController @RequestMapping("/demo")`，全 `@XxlSso` |
| `XxxConfig.java`（按需） | `java/.../business/{module}/config/XxxConfig.java` | 资源挂载 / 拦截器等 Web 装配，只注册不写业务（如 `chat/config/WorkspaceFileResourceConfig`） |

后端要点：

- Controller 分页方法签名：`int offset(默认0)`、`int pagesize(默认10)` + 查询参数，返回 `Response<PageModel<XxxDTO/Entity>>`。
- 统一返回 `Response{ code, msg, data }`（`com.xxl.tool.response.Response`），code 200 成功；Java set/get 不折叠，使用正常方法体。
- 参数校验用 `StringTool/RegexTool/CollectionTool`，失败 `Response.ofFail("提示")`；唯一性校验库中查一遍再插。
- DTO 时间展示转字符串（`DateTool.formatDateTime`），用 Adaptor 完成 entity→dto。

### 5.2 接口与参数通道

- 接口路径**全小写**：`/{module}/pageList|load|insert|delete|update`（多业务模块为 `/{module}/{business}/...`）。
- **参数通道约定**：结构化实体与集合（insert/update 的 DTO、delete 的 `List<Long>`）一律走 JSON 请求体（后端 `@RequestBody`、前端 `data`）；仅简单标量、分页与查询条件走 URL 参数（后端 `@RequestParam`、前端 `params`）。

### 5.3 菜单与权限注册（枚举资源）

平台菜单/按钮已下线 `xxl_ai_resource`/`xxl_ai_role_res`，改为在 `framework/constant/enums/XxlRoleEnum.java#buildRoleResources(role)` 中按角色装配 `Resource` 项注册（公共区段各角色共享，角色专属项放入对应 `if (role == ...)` 分支）：

```java
// 菜单（type=1：url 同时充当路由 path 与 modules/ 组件定位 key；permission 即按钮权限标识）
resources.add(res(7, 0, "Demo管理", ResourceTypeEnum.MENU, "demo:demo", "/demo/demo", "", 210));

// 仅某角色可见：放入对应角色分支
if (role == ADMIN) {
    resources.add(res(9, 0, "仅管理员", ResourceTypeEnum.MENU, "admin:only", "/admin/only", "", 400));
}
```

要点：

- 资源 id 全局唯一、parentId 指向父目录/菜单；`res(id, parentId, name, type, permission, url, icon, order)` 与 `resHidden(...)` 为私有构建方法，用于侧栏隐藏但仍需下发路由的页面。
- 在 `buildRoleResources` 中追加（公共区段或角色分支）即对对应角色可见。
- 业务页面按钮默认用菜单 permission（`{module}:default` / `{module}:{business}`）做 `v-hasPermi`，无需单独注册按钮资源；仅当需要按钮级细粒度时，再追加 type=2 资源（`ResourceTypeEnum.BUTTOM`，parentId 指向所属菜单）。
- 页面由 `loadView` 按 `url` 自动映射，**无需改路由**；平台内置枚举/资源一律不动 `business` 包。
- 菜单下发保持「后端纯业务数据 + 前端适配路由」：后端 `/getMenus` 只返回 `MenuVO`（id/parentId/name/type/url/icon/order/visible/children），前端 `store/modules/routes.ts#adaptMenusToRoutes` 负责 Layout/ParentView/InnerLink 与 `meta.menuType` 适配；禁止再引入 `RouterVo`/`MetaVo` 之类携带前端路由语义的 DTO。

### 5.4 SKILL 上传实现

- 入口：`SkillController#upload` → `SkillServiceImpl#upload`，临时目录由 `harness/skill/SkillPathTool#skillUploadDir(spaceId)` 提供；解析、校验、落库均在 `business/skill`，不把上传业务挪进 harness。
- 仅支持 `.zip`（≤20MB）；先落 `{space}/tmp/skills/upload/{uuid}/`，解析完成后清理。Zip 内条目 ≤1000、单文件解压 ≤5MB、解压文本总量 ≤50MB。
- 一个 Zip 可包含多个技能根：取全部 `SKILL.md` 所在目录，排除祖先根后逐个导入。
- `SKILL.md` frontmatter 使用 SnakeYAML（`org.yaml:snakeyaml`，`SafeConstructor`）解析；`name` 必填（字母/数字/中划线、≤100），`description` 可空（≤500，超长截断），`version` 可选（≤20，默认 `1.0`）。
- 存在二进制、非 UTF-8、超 5MB 或非法路径文件时，汇总明细并整包失败；包内或当前空间同名 SKILL 也整包失败，禁止自动追加后缀。
- 写入 `xxl_ai_skill` / `xxl_ai_skill_file` 必须在一个事务内完成，先完成全部解析与校验再落库。
- 压缩包解析（zip 遍历、SKILL.md frontmatter、非法文件汇总、文件树排序）集中在 `SkillArchiveParser`（纯计算、无 Spring 依赖）；`SkillServiceImpl` 只保留上传编排、同名校验与事务落库。

### 5.5 Agent 内置工具与资源权限

**内置工具类型**

- `xxl_ai_agent.tool_types` 存逗号分隔的内置工具类型集合（选填，未选择时为 NULL），参考 `kb_ids / mcp_ids / skill_ids` 的存储方式；实体为 `String`，DTO 为 `List<String>`。
- 新增工具类型只扩展类型集合、`harness/tool/BuiltinToolCatalog`（展示目录）与 `RuntimeToolFactory`（实际装配），禁止再为每个类型新增 `xxx_tool_status` 列。
- 运行时由 `RuntimeToolFactory` 统一解析 `tool_types` 并装配工具，业务层不重复判断开关；`BuiltinToolCatalog` 只供「扩展中心 → 内置工具」在线查看，不参与执行。
- 文件与终端合并为单一工具类型 `fileTerminal`（对齐 Desk）；`harness/runtime/FileTerminalTools` 仅暴露 `Read/Glob/Grep/Write/Edit/Bash`（`Glob` / `Grep` 底层复用 `spring-ai-agent-utils` 的 `GlobTool` / `GrepTool`），精简工具说明以降低上下文占用。
- 工具标识保持运行时真实名称（`Read/Glob/Grep/Write/Edit/Bash`），禁止为统一展示重命名注册工具。

**资源权限**

- `xxl_ai_agent.resource_permission`（TINYINT，默认 `1`）保存 Agent 级资源权限；枚举 `ResourcePermissionEnum`（`business/agent/enums`，实现 `EnumTool.IEnum`），前端用 `useEnumOption('ResourcePermissionEnum')` 加载。
- 档位与工具装配：

| code | 档位 | 文件与终端工具 |
|---|---|---|
| 0 | 仅可查看 | 仅 `Read / Glob / Grep`（不装配终端） |
| 1 | 工作区内修改 | `Read/Glob/Grep/Write/Edit` + `Bash`（按 `tool_types` 装配） |
| 2 | 完全权限 | 预留，未开放，归一为 `1` |

- 装配唯一入口是 `RuntimeToolFactory#buildExecutorTools`：只读档只保留 `Read / Glob / Grep`，并跳过 `ShellTools`；业务层不重复判断权限。
- 文件白名单统一为「工作区 + 技能目录」，云版不做 Desk 的全局读；终端不做命令级路径拦截，`workspace-write` 的终端写入只受默认工作目录与提示词约束。
- 管理端 Agent 弹窗中，「资源权限」与「长期记忆」同排维护；新增 Agent 默认 `workspace-write`。
- 系统指令仅在 `tool_types` 非空时注入：`ContentTool#resourcePermissionPrompt` 按权限选择 `chat_resource_permission_read_only` / `chat_resource_permission_workspace_write`，不注入真实域名与服务器路径。

## 6. 前端 / 渲染层实现

标准 CRUD 固定 3 文件；互动型模块（如 chat）在同一模块内按需增加 `components/`、`composables/`、`config/`、`utils/`，不拆独立模块、不做 barrel 登记。

### 6.1 前端落位与 i18n

| 文件 | 位置 | 说明 |
|---|---|---|
| types | `src/modules/business/{module}/types/index.ts` | `Xxx` 实体 + `XxxQuery`(pageNum/pageSize 表单形态) + `XxxForm = Pick<Xxx, 可编辑字段>` |
| api | `src/modules/business/{module}/api/index.ts` | `{business}Api` 命名空间对象，`pageList/load/[业务方法]/insert/delete/update`，分页在 API 内转换 |
| view | `src/modules/business/{module}/pages/index.vue` | 模板五区 + script 四区列表页 |

页面（列表页及其内联弹窗，拆分子页如 `model.vue`、`doc.vue` 也放 `pages/`）放 `pages/`，接口放 `api/`，类型放 `types/`，三者同模块聚合、无 barrel 登记；全局基础类型（Response/PageModel/EnumOption/TableState/FormState）统一从 `@/types` 引用。「框架」内置模块在 `modules/framework/`，业务禁止混入。

**i18n 落位**：文案 key 统一维护在 `src/i18n/locales/{zh,en}.json` 单一文件内（按域名节点分区，如 `business.*`；`app` 前置 → 公共组 `common`/`modal`/`request`/`layout`/`components` → 平台业务组 `auth`/`system`/`dashboard`/`help`/`error` → 常规业务模块），zh/en 成对补；语言由 `i18n/index.ts` 的 `DEFAULT_LANG` 决定，经后端基础配置 `setLang` 同步。

### 6.2 types：`types/index.ts`

固定三类导出：

| 类型 | 用途 | 约定 |
|---|---|---|
| `Xxx` | 实体，对应后端 Entity/DTO | 字段全部可选；`Date` 对应 `string` |
| `XxxQuery` | 搜索栏 + 分页列表入参 | 必含 `pageNum`、`pageSize`；筛选项可选，默认值只放页面初始状态 |
| `XxxForm` | 新增/修改入参 | `Pick<Xxx, 可编辑字段>`，排除 `addTime/updateTime` 与联查字段 |

- 只读模块（日志）只保留实体与 `XxxQuery`，不要为对称而造无用的 Form。
- 多实体模块（供应商 + 供应商模型、知识库 + 文档）在各自 `types` 内分别定义，不共用一个 Form。
- 字段注释写清含义与枚举取值；状态字段统一 `0-正常、1-停用`。

### 6.3 api：`api/index.ts`

| 规则 | 说明 |
|---|---|
| 导出形态 | 只导出一个 `{business}Api` 对象，页面按 `xxxApi.method(...)` 调用 |
| 方法命名 | 与后端 Controller 方法名一致，不二次改名 |
| 方法顺序 | `pageList / load / [业务方法] / insert / delete / update` |
| 通道 | `pageList/load` 用 `params`；`insert/update/delete` 用 `data` |
| 分页 | 入参收 `XxxQuery`；在 `pageList` 内去掉 `pageNum/pageSize`，替换为后端约定的 `offset/pagesize` |
| 删除 | 接收集合，`data: Array.isArray(ids) ? ids : [ids]` |

```ts
export const demoApi = {
  pageList(query: DemoQuery): Promise<Response<PageModel<Demo>>> {
    const { pageNum, pageSize, ...search } = query
    return request({
      url: '/demo/pageList',
      method: 'get',
      params: { offset: (pageNum - 1) * pageSize, pagesize: pageSize, ...search }
    })
  },
  load(id: number): Promise<Response<Demo>> { /* ... */ },
  insert(data: DemoForm): Promise<Response<unknown>> { /* ... */ },
  delete(ids: number | number[]): Promise<Response<unknown>> { /* ... */ },
  update(data: DemoForm): Promise<Response<unknown>> { /* ... */ }
}
```

禁止在页面内自行拼 `offset/pagesize`；无 `/load` 的平台模块（用户、Agent）用列表行回填，不补假接口。

### 6.4 Vue 约定

- 组件 import 名与模板标签统一 PascalCase（`import UserViewDrawer` ↔ `<UserViewDrawer>`）。
- 模板固定按「搜索栏 → 操作按钮 → 数据列表 → 分页 → 新增或修改对话框」五区排列，区块注释保留。
- script 固定按「响应式数据 → 分页检索 → 数据操作（增删改） → 页面初始化」四区组织，节顶注释 `// ---------------------- {分区} ----------------------`。
- 响应式数据一律 `ref`，禁止 `reactive` 与 `toRefs(data)` 解构；按用途收敛为：`queryParams`（搜索栏）、`table`（表格数据与状态）、`formState`（表单与校验规则）。
- 编辑表单默认值收敛为 `FORM_DEFAULTS`；重置直接替换对象 + `formRef.value?.clearValidate()`，**禁止 `resetFields()` 重置编辑表单**。
- 弹窗固定 `:close-on-click-modal="false"`、`@closed="resetForm"`；`closeForm()` 只负责隐藏，重置统一交给 `@closed`。
- 修改入口 `openEditForm(row?)`：顶部按钮取勾选行，行按钮传行数据；无 id 直接返回。
- 删除入口 `removeXxx(row?)`：单条确认展示业务名称（回退主键），批量展示条数；删完当前页最后一条先回退一页。
- 枚举文案统一 `enumTitle(statusOptions, code)`，禁止页面内重复写 `statusText`。
- 少写桥接：`defineModel('visible')` + 模板 `v-model` 直连；模板直接用 `props.row`，不建冗余 computed 别名。
- 通用能力复用 `@/composables/*`、`@/components`（当前提供 `SvgIcon`、`RightToolbar`、`Pagination`）、`@/utils/modal`，禁止重复造轮子。

标准范本：`src/modules/framework/system/config/{types,api,pages}`；用户页 `src/modules/framework/system/user/pages/index.vue` 覆盖状态切换、重置密码、空间授权等扩展场景。

### 6.5 列表页骨架（script 四区）

```ts
<script setup lang="ts">
defineOptions({ name: 'Demo' })
import { ref } from 'vue'
import { t } from '@/i18n'
import { Pagination, RightToolbar } from '@/components'
import { enumTitle, useEnumOption } from '@/composables/useEnumOption'
import modal from '@/utils/modal'
import { demoApi } from '../api'
import type { Demo, DemoForm, DemoQuery } from '../types'
import type { FormInstance } from 'element-plus'
import type { FormState, TableState } from '@/types'

// ---------------------- 响应式数据 ----------------------

const queryRef = ref<FormInstance>() /* 搜索栏表单 */
const formRef = ref<FormInstance>() /* 编辑表单 */
const { DemoStatusEnum: statusOptions } = useEnumOption('DemoStatusEnum')

const queryParams = ref<DemoQuery>({ pageNum: 1, pageSize: 10, name: undefined, status: -1 })

const table = ref<TableState<Demo>>({
  list: [], total: 0, loading: true, showSearch: true, ids: [], single: true, multiple: true
})

const FORM_DEFAULTS: Readonly<DemoForm> = { status: 0 }

const formState = ref<FormState<DemoForm>>({
  visible: false,
  title: '',
  form: { ...FORM_DEFAULTS },
  rules: { name: [{ required: true, message: t('common.requiredMsg', [t('business.demo.name')]), trigger: 'blur' }] }
})

// ---------------------- 分页检索 ----------------------

function getList() {
  table.value.loading = true
  demoApi.pageList(queryParams.value)
    .then((response) => {
      table.value.list = response.data.data
      table.value.total = response.data.total
    })
    .catch(() => {})
    .finally(() => {
      table.value.loading = false
    })
}

function handleQuery() { queryParams.value.pageNum = 1; getList() }
function resetQuery() { queryRef.value?.resetFields(); handleQuery() }

// ---------------------- 数据操作（增删改） ----------------------

function syncSelection(selection: Demo[]) {
  table.value.ids = selection.map((item) => item.id as number)
  table.value.single = selection.length !== 1
  table.value.multiple = !selection.length
}

function resetForm() {
  formState.value.form = { ...FORM_DEFAULTS }
  formRef.value?.clearValidate()
}

function openCreateForm() {
  resetForm()
  formState.value.visible = true
  formState.value.title = t('common.titleAdd', [t('business.demo.title')])
}

function openEditForm(row?: Demo) {
  const id = row ? row.id : table.value.ids[0]
  if (id == null) return
  resetForm()
  demoApi.load(id).then((response) => {
    if (!response.data) return
    const { addTime, updateTime, ...form } = response.data
    formState.value.form = form
    formState.value.visible = true
    formState.value.title = t('common.titleEdit', [t('business.demo.title')])
  }).catch(() => {})
}

function saveForm() {
  formRef.value?.validate((valid) => {
    if (!valid) return
    const isEdit = formState.value.form.id != null
    const request = isEdit ? demoApi.update(formState.value.form) : demoApi.insert(formState.value.form)
    request.then(() => {
      modal.msgSuccess(t(isEdit ? 'common.updateSuccess' : 'common.addSuccess'))
      closeForm()
      getList()
    }).catch(() => {})
  })
}

function closeForm() { formState.value.visible = false }

function removeDemo(row?: Demo) {
  const ids = row ? (row.id != null ? [row.id] : []) : table.value.ids
  if (ids.length === 0) return
  const confirmText = row
    ? t('business.demo.confirmDelete', [row.name ?? String(row.id)])
    : t('business.demo.confirmBatchDelete', [ids.length])
  modal.confirm(confirmText)
    .then(() => demoApi.delete(ids))
    .then(() => {
      if (table.value.list.length === ids.length && queryParams.value.pageNum > 1) {
        queryParams.value.pageNum -= 1
      }
      getList()
      modal.msgSuccess(t('common.deleteSuccess'))
    })
    .catch(() => {})
}

// ---------------------- 页面初始化 ----------------------

getList()
</script>
```

- 模板：搜索表单（`queryParams`）、`<el-table>` + 操作列用 `v-hasPermi="['demo:default']"`（多业务为 `['demo:demo']`）、`<Pagination>`、`<el-dialog :title="formState.title" v-model="formState.visible" :close-on-click-modal="false" @closed="resetForm">` + 按需引入 `@/components`（当前仅 `SvgIcon`、`RightToolbar`、`Pagination`）。
- 列表首列展示数据库主键，文案 `common.id`；只有真实行号列（拖拽排序、导入结果）才用 `common.serialNo`。
- 从 `response.data.data / response.data.total` 取值；`finally` 复位 loading。

### 6.6 会话页面组件与交互

- 页面状态按职责收敛到 composable：`useSessionReconcile`（5s 兜底对账）、`useSessionStatusRefresh`（后台会话状态轮询）、`useMessageQueue`（发送队列）、`useChatDraft`（按会话草稿）、`useSessionTitle`（标题编辑）、`useChatScroll`（底部距离判定 / 内容变化校准 / 平滑回底）、`useChatPanels`（断点监听与侧栏 / 工具面板开合）、`useTouchGestureGuard`（移动端触摸手势防护）；`pages/index.vue` 只保留页面编排与模板，发送 / 流式回调仍在页面闭环。
- 页面 UI 按块拆分复用：`ChatSessionPanel`（会话列表与访客 / 主题 / 全屏入口）、`ChatHeader`（顶栏）、`ChatMessageItem`（单条消息）、`ChatInfoDialogs`（访客信息 / 关于弹框）、`ChatComposer`（新建与底部浮动输入共用，队列 / 附件 / 发送终止一体化）。
- 回到底部按钮：`nearBottom` 同时控制按钮显隐与流式自动跟随；展开卡片、加载过程事件只改变内容高度不触发 `scroll`，需用 `MutationObserver` 监听内容变化并在下一帧校准（流式追加先由 `followBottom` 吸底再判定，避免误显按钮）。
- 消息操作：底部为时间 + 复制 + 删除 +（用户消息）编辑；删除用户提问时后端连带删除其后的助手回复。会话右侧轮次导航轨（`ConversationRail`）悬浮预览 `pointer-events: none`，但轨道热区位于右侧；`.chat-body` 右侧必须预留轨道宽度（`padding-right` 44px），避免消息操作按钮（如「编辑后重答」）落入轨道热区被预览卡与轨道抢走点击。
- 用户端公开页布局约束：左侧栏仅体现现有功能（新对话、定时任务、对话历史、访客/主题/全屏），不新增图中不存在的能力入口；品牌图标与管理端一致（会话用 `message`、定时任务用 `timer`）；折叠按钮位于主区域顶部 slogan 左侧，收起态顶部保留品牌、分隔线、展开按钮与新对话快捷入口；选中态用中性浅灰底；顶部两个面板开关图标仅切换内部箭头；顶部定时任务使用胶囊分段 Tab。公开页主题令牌挂在 `body.public-chat-theme` / `public-chat-theme-dark`（与管理端隔离，teleport 抽屉/弹层同享），主色为围绕 `#409eff` 衍生的蓝色系。会话行与 Desk 一致：标题单行省略（悬停显示完整标题）、行尾依次为状态点 / 任务图标 / 更多按钮（悬浮显示），点击 `...` 或右键会话行打开同一菜单（重命名会话 / 删除会话），重命名走输入弹框校验最长 50 字符。

## 7. 运行时与核心机制

### 7.1 写入链路与模型流式传输

1. `openRound`：插入用户消息 + 助手占位，会话置 `running`，刷新 turns。
2. 运行提示：RAG 降级等写 `notice` 事件，并按 `notice` 事件实时下发。
3. 模型步骤：首次增量建 `model` 事件；思考写 `llm_data.reasoning`，完整响应写 `llm_data.response`（`content` 按顺序包含 `thinking` / `text` / `toolCall` 块，并带 `finishReason`）；工具调用由 `LlmChatTool` 从流式响应中按 id 去重收集，随步骤一起落库，保证「模型响应」能看到完整返回。
3.1 **模型请求快照（按步骤）**：`ModelRequestAdvisor`（`StreamAdvisor`，order `LOWEST_PRECEDENCE - 1`，位于 `ToolCallingAdvisor` 最内层）在每次真实模型请求前读取 `ChatClientRequest.prompt().getInstructions()`，经 `ModelStepListener#onModelRequest` 回调；抓取范围包含 RAG 注入后的 system、历史消息、助手 `toolCall` 与工具 `tool` 结果。`ChatEventCodec#buildRequestTrace` 只输出 `request: {"messages":[{role,content}]}`，system 提示词并入首条 message，无顶层 `systemPrompt`；`StepBuffer` 在步骤开启时固定本步骤 `requestTrace`，后续步骤/重试的新请求不会覆盖当前步骤；当前 request 完整落库不做长度截断（若恢复过滤，应截断并追加截断提示 + `warn` 日志）。
4. 工具调用：开始时插入 `tool` 事件，结束时回填 `tool_data`、耗时与状态（`running/success/error`）。工具开始执行同时作为轮次分界：`LlmChatTool` 收尾当前模型步骤并开启下一轮，保证「步骤 = 一次模型请求 + 其工具」，Spring AI 内部工具循环下同样成立；无正文的工具轮次由 `ChatTool` 在工具开始时先开启步骤（`currentStep == null` 时幂等开步），并在工具开始执行时记录模型响应结束时刻，步骤耗时只计模型请求（不含工具执行），避免出现 0 耗时步骤。
5. 知识库检索：`RagTraceAdvisor` 在每次模型请求前包装 `QuestionAnswerAdvisor`，把检索过程写为 `source=rag` 的 `tool` 事件（`running` 先开步骤、`success/error` 回填命中片段与耗时）。它发生在模型请求前、属于当前步骤：**不作为轮次分界**，也不截断步骤耗时；模型事件先于检索事件落库，前端展示时固定把 `ragSearch` 排到步骤最前。
6. 终态：写消息终态 + `notice/retry/error` 事件；助手正文只取最后一个模型步骤（截断取最后一步半截正文），过程正文只留 `model` 事件；事件/消息/指标各自容错，**必须继续下发 `session` 与 `done/error` 并 ACK**，避免「消息已落库但前端一直运行中」。

> 运行时分工：`ChatTaskQueueTool` 只搬运任务队列（XADD/XREADGROUP/XACK/未 ACK 回收），`ChatSseMessageQueueTool` 只负责结果流读写、TTL、SSE 转发与超时兜底入口，`ChatAliveTool` 只负责任务租约（Redis key + owner + TTL、续期节流、WATCH/MULTI/EXEC 校验 owner 后续期/释放），`ChatEventCodec` 只组装事件 JSON；`ChatTool` 保留编排、重试与终态收尾，内部以 `TurnExecution` 收敛单轮状态（回调 / `finishStep` / 重试 / 收尾），`llmChat` 只做运行时解析与模型调用、`buildChatRequest` 只做请求上下文装配，禁止把队列 / 结果流 / 事件结构重新塞回编排类。
> 任务租约：worker 在 `ChatTool#handleTask` 获取租约（key `xxl:ai:chat:lease:{msgId}`，value 存 owner，TTL 15min），过程回调按 60s 节流续期，`finally` 按 owner 释放；本地 `renewAt` 仅做续期节流，不参与存活判断；Redis 查询异常按活跃处理避免误杀；供超时收尾与任务认领判断 worker 是否仍存活。

**模型流式传输**

- 模型请求超时按「建连 1min / 空闲读 5min / 整轮 10min」分段落配置，必须落在自建 `OpenAIClient` 的 `ClientOptions.timeout`（`LlmModelFactory#buildHttpClient` + `ClientOptions`），不能只依赖 `httpClientCustomizer`：Spring AI 在 `OpenAiChatOptions.timeout` 为空时用 `DEFAULT_TIMEOUT=60s` 构造 `ClientOptions`，请求时再以 `RequestOptions.timeout` 覆盖 OkHttp 客户端超时；也不能只设 `OpenAiChatOptions.timeout`，它会把 read / write / call 退化为同一个值。
- SDK 自带重试关闭（`ClientOptions.maxRetries(0)`），重试统一交给 `ChatTool#handleTask` 的连续失败链路，避免 SDK 重试与业务重试叠加放大请求次数。
- 尾部异常与真实失败的区分见 §7.2；协议保持 OkHttp 默认：HTTPS 优先 ALPN 协商 `h2`，失败回退 `http/1.1`；不再强制 HTTP/1.1。
- 流式用量：OpenAI 兼容协议默认不下发 usage，模型构建必须开启 `OpenAiChatOptions.streamUsage(true)`；usage 可能在结束原因后的独立块补发，步骤收尾时需并入，否则 Token 用量恒为 0。

### 7.2 重试、终止与中断

- 重试循环在 `ChatTool#handleTask`：每次尝试重新装配上下文并重放工具调用，再调用 `LlmChatTool#chat(ChatRequest, ChatCallbacks)`（与 Desk 的原上下文续写不同）；`ChatRequest` 收拢模型运行时/会话标识/系统指令/历史/当前输入/图片/工具/RAG Advisor，`ChatCallbacks` 收拢思考/正文/工具/模型步骤回调，`ChatCallbacks.NONE` 用于记忆生成等无工具无回调的纯文本聚合场景。
- **失败重试（对齐 Desk）**：所有未产生正文的异常统一重试，连续失败上限 5 次（首次 + 最多 4 次重试），间隔 3s；每次失败写 `retry` 事件，并按 `retry` 事件实时下发；失败尝试的正文不进入最终消息；仅达到连续失败上限才落 `error` 终态并展示原因。
- **无不可重试错误**：所有未完成异常一律进入重试，不拆状态码 / 鉴权关键字；未产生正文的 `Throwable` 进入重试，已产生正文且未收到结束原因的传输中断按 `truncated` 结束，不做错误类型分类。模型结束原因由 `ChatFinishReasonEnum` 按 Spring AI 标准分类判定，仅明确失败（`FILTERED`、供应商原始 `error/failed`）转异常，其余分类放过并视为终止边界。
- `failures` 是单轮局部连续计数：成功即结束本轮并置 `failure=null`，下一轮从 0 开始；达到 `MAX_CONSECUTIVE_FAILURES=5` 或用户取消才退出。
- 每次失败：`closeFailedAttempt` 把未完成的模型步骤 / 工具事件收敛为 `error`/`aborted`，清理运行时工具进程，写 `retry` 事件（`chat_retry_notice`）并按 `retry` 事件实时下发；失败尝试正文从 `replyText` 截断，不进入最终消息，但保留在模型事件与指标中。
- 失败步骤即回落库：`LlmChatTool` 在「无正文的中断」时同步回调 `ModelStepListener#onStepError`，由 `ChatTool` 以 `error`（用户已终止时 `aborted`）收敛该 `model` 事件并回填已产生的思考 / 正文 / 用量与耗时；`closeFailedAttempt` 只兜底尚未关闭的步骤与工具。
- 达到上限：写 `error` 事件（`chat_retry_final` 带次数与原因，并补充供应商 / 模型上下文），消息 `error`、会话 `failed`，继续下发 `session` 与 `done/error` 并 ACK；前端 error 始终可见，事件缺失时回退 `message.error`。
- 用户终止：`cancelTask(sessionId)` 置 `RunContext.cancelled` → 中断生成线程 → 取消 shell 进程；重试循环检测到取消立即退出（用户终止不计失败终态），只把消息状态置 `aborted`、会话置 `aborted` 并下发 `session/done`（不写终止提示事件、不回写指标）。本节点无在途生成（排队中 / 跨节点）时，`cancelTask` 兜底把该会话 running 消息置 `aborted` 并补发 `session/done`，避免排队任务继续生成、前端等满超时；跨节点的在途生成由执行节点的终止感知线程（`checkCancelled`，5s）比对 DB 状态后终止。
- 终止写结果流：生成线程被中断后，回调写 Redis 结果流前由 `ChatSseMessageQueueTool#writeMessage` 临时清除中断标记并在完成后恢复；写入过程中因终止而中断失败则跳过该条中间事件，避免 Lettuce 抛 `RedisSystemException: Redis command interrupted` 并触发 Spring AI `MessageAggregator` 聚合错误日志；`ChatTool` 捕获终止异常后先清除中断标记再执行失败收尾与写库，终态 `session/done` 在清理后正常补发。
- `finishReason` 分类：`COMPLETED/TRUNCATED` 为终止边界，`TOOL_CALL` 为正常中间结束，`FILTERED` 与供应商原始 `error/failed` 转异常重试，`OTHER/UNSPECIFIED` 放过；已收到终止边界后的流尾异常只记 `warn` 忽略，未完成前的异常才进入重试。
- 启动不做全量恢复：集群部署下逐节点启动会把其它节点的在途生成误判为失败；遗留运行态由 `reclaimTasks`（未 ACK 回收，仅认领无活动租约任务）与 `SessionTool#timeoutIfStale`（SSE/续传时超时收尾，需无活动租约且 DB `NOW()` 判定超时）处理。

**连接中断处理（对齐同一套判定）**

| 中断位置 | 行为 |
|---|---|
| 模型请求未产生正文（可含思考）即断 | 抛异常，由 `ChatTool#handleTask` 连续 5 次重试 |
| 模型已产生正文、未收到结束原因 | 按 `truncated` 收敛，**不自动续写**，避免重复执行工具 / 重复下发 SSE；消息正文保留半截正文，`chat_truncated_notice` 落 `error` 字段并在正文尾部展示，用户可手动继续 |
| 模型已收到结束原因后断 | 只记 `warn` 并忽略尾部异常，按完整响应处理 |
| 前端 SSE 断开 | 后端继续生成，结果留 Redis 600s；前端携 `msgId + lastEventId` 持续自动续传（退避封顶 3s），不终止后端生成 |
| 后端 worker 崩溃 / 任务未 ACK | `reclaimTasks` 按 idle(31min) + 无活动租约回收；`SessionTool#timeoutIfStale` 按 30min 且无租约兜底（不做启动全量恢复） |
| 服务端持续不响应 | 空闲读 5min / 整轮 10min 超时兜底 |

- 当前不做「断流后续写」：已输出正文后断流只标记 `truncated`，不重新请求模型；若需要该能力，需单独设计「保留已完成步骤 + 续写」语义，不能简单重试整轮。

### 7.3 超时与兜底

| 场景 | 默认 | 位置 | 行为 |
|---|---|---|---|
| 单次模型请求 | 建连 1min / 空闲读 5min / 整轮 10min | `LlmModelFactory`（自建 `OpenAIClient` 的 `ClientOptions.timeout`：connect / read / write / request） | 长流持续输出不会被整段时长误杀；超时按流异常进入判定：无正文重试，已有正文按截断收敛 |
| Spring AI 工具调用上限 | 单工具 500 / 单轮总 2000，`on-limit-exceeded=THROW` | `application.properties` + `LlmModelFactory`（注入 `ToolCallingManager` 并显式 `ToolCallingAdvisor`） | 手动构建 `ChatClient` 必须显式注入容器 `ToolCallingManager`，否则退回默认 40/150；保留兜底上限防死循环 |
| SSE 连接 / 转发 | `xxl-ai.chat.stream.timeout=180000` | `ChatSseMessageQueueTool#monitorMessage` | `SseEmitter` 到点断开连接（不限制后端生成），前端自动续传；后端转发循环无固定 deadline，空轮询按 DB 终态/无心跳超时对账后补发终态结束 |
| 结果流保留 | `xxl-ai.chat.stream.ttl=600s` | Redis 结果流 | 断线 / 刷新后的续传窗口 |
| 任务租约 | TTL 15min / 续期 60s | `ChatAliveTool`（`xxl:ai:chat:lease:{msgId}`，value=owner） | worker 获取租约、过程回调节流续期、finally 按 owner 释放（WATCH/MULTI/EXEC 原子校验）；Redis 查询异常按活跃处理避免误杀 |
| 生成超时收尾 | 30min 且无活动租约 | `ChatAliveTool#STALE_GENERATION_MILLIS` / `SessionTool#timeoutIfStale` | DB 内 `NOW()` 与 `add_time` 比较超阈值、无租约后条件更新 running→error 抢占唯一收尾权，写超时事件与会话 `failed` |
| 跨节点终止感知 | 5s | `CANCEL_CHECK_MILLIS` / `checkCancelled` | 按本地运行上下文的 msgId 比对 DB 状态，非 running → 中断本地生成 |
| 终态写入 | — | `SessionMessageMapper#updateAssistant` / `SessionTool#finishSession` | 消息与会话都只允许 `running → 终态` 迁移，避免收尾覆盖别处写入的 `aborted` |
| 未 ACK 任务回收 | 生成超时阈值 + 60s（31min）且无活动租约 | `ChatTaskQueueTool#RECLAIM_IDLE` / `reclaimTasks` | `XCLAIM` 前读取 msgId 过滤有租约的在途任务，仅回收失联 worker 的未 ACK 任务，避免重复执行 |
| 前端断点续传 | 无限自动续传，退避 500ms × attempt（封顶 3s） | `useChatStream#streamWithResume` | 无终态时携 `msgId + lastEventId` 持续续传；仅在未取得流标识时返回 `timeout`，不再请求 `/chat/stop` |
| 前端兜底对账 | 5s | `useSessionReconcile#startReconcile` | 后端已无 running 消息即断流并回读，防止永久等待 |
| 终止请求 | 3 次，300/600ms | `index.vue#requestStop` | 失败提示后延迟回读，避免前后端状态不一致 |

### 7.4 指标与快照

- `metrics_json`：`turns/steps/modelMs/toolMs/*Tokens/lastEventId`；`context_json`：`used/window/breakdown`（分项估算：系统提示词 / 工具定义 / 会话与输出）。
- 上下文已用：每次请求先按「系统提示词 + 工具定义 + 会话消息」估算写入，模型返回后再与供应商提示词 Token（input + cacheRead + cacheWrite）取较大值；供应商未上报用量（失败 / 中断）时保留估算，重建时也按模型事件取较大值，避免占用被清零。
- 由 `SessionTool` 按事件增量投影；`lastEventId` 与事件最大 ID 不一致时按事件全量重建。
- 模型事件在步骤开始时创建，ID 可能小于本轮工具事件；工具先结束会推进 `lastEventId`，因此 `applySessionModelEvent` **不得**按 `lastEventId` 跳过模型统计，否则 steps/Token 会丢失。
- 会话观测读取前调用 `ensureMetrics`，校验 `steps` 与 model 事件数、`turns` 与用户消息数、`lastEventId` 与最大事件 ID，不一致时全量重建；全量重建使用 `listMetricsBySessionId` 只查指标列（`id/event_type/duration_ms/token_data`），不读取 `llm_data / tool_data` 大字段。
- 模型步骤/工具结束回写事件；正文与步骤按 3s 节流回写快照。

### 7.5 SSE 协议与事件约定

| 事件 | 数据 | 说明 |
|---|---|---|
| `stream` | `msgId` | 助手消息 ID（结果流标识） |
| `thinking` | JSON | 思考过程增量（`eventId/stepNo/delta`），一个 `model` 事件聚合为一个片段 |
| `message` | 文本增量 | 正文 |
| `notice` | JSON | 运行提示（`eventId/stepNo/text`），一条 `notice` 事件一个片段 |
| `tool` | JSON | 带 `stepNo/source/id/name/status/label/args/result/details/durationMs`；`stepNo` 用于按模型步骤归属（知识库检索发生在模型请求前，必须按步骤号落位），开始带 `label/args`，结束带 `result/details/durationMs` |
| `retry` | JSON | 失败重试提示（`eventId/stepNo/text`），一条 `retry` 事件一个片段 |
| `session` | `{sessionId,status}` | 连接建立与终态各下发一次 |
| `ping` | `ping` | 空闲心跳 |
| `done/error` | 空 / 错误提示 | 终态 |

> Redis 结果流只负责 SSE 增量与断线续传；DB 事件负责持久化与刷新后还原，两者不互相替代。

- 事件名单一来源：SSE 用后端 `ChatEventEnum` 与前端 `config/streamEvent.ts#CHAT_STREAM_EVENT`（两端一一对应）；落库事件类型用后端 `SessionEventTypeEnum` 与前端 `session/types#SESSION_EVENT_TYPE`；禁止在解析/渲染处写事件名字面量。
- 前端解析入口 `useChatStream`：`sendMessage(payload, handlers)` / `resumeMessage(msgId, handlers)` 以 `ChatStreamHandlers` 对象承载思考 / 正文 / 工具 / retry / notice / session / stream 回调，禁止再扩成长参数列表。

### 7.6 步骤模型与前端展示（Message / Step / Event，对齐 Desk）

- **三层模型**：`chat/types/step.ts` 定义 `Step / StepItem / StepTelemetry / StepKind / StepStatus / ToolSource`；`Turn` 即助手消息视图（步骤模型 + 最终正文）。不存在 `MessagePart` 中间层，组件直接消费 `Step[]`。
- **唯一构建器**：`chat/utils/turnSteps.ts`。落库走 `buildMessageSteps(message, events)`（步骤 = 一次模型请求 + 其工具），实时流走 `applyThinking / appendContent / applyTool / appendNotice`，两条链路写入同一 `Step[]` 结构，保证刷新前后渲染一致。
- **正文口径**：最终正文只取 `message.content`（后端只存最后一个模型步骤正文，截断取最后一步半截正文）；过程正文 = 除最终步骤外的 model 事件正文；工具调用发生前的正文在实时流中降级为过程（`final` 标记清除）。成功但空正文展示 `business.chat.emptyReply` 中性说明。
- **步骤**：`stepNo` 取事件值，缺失时顺延；步骤状态取 model / tool 事件状态，工具 `error` 会把步骤提升为 `error`；无事件但有 `message.content` 时兜底为 1 个回答步骤。
- **注册表**：`chat/config/stepView.ts` 是唯一定义处（`STEP_VIEWS`、`resolveToolStepKind(source,name)`、`stepDetail`、`stepSeparator`、`stepChatVisible`、`isToolKind`）；标题、图标、分隔符、参数摘要、可见性只在注册表维护。
- **来源**：`StepItem.source` 由后端 `tool_data.source` 显式提供（`builtin/mcp/rag`），前端不做推断；`source=rag` 映射 `ragSearch`，标题「查询知识库」、分隔符 `·`、摘要为知识库名称，如「查询知识库 · 知识库01」。
- **知识库检索顺序**：RAG 发生在模型请求前，但 `model` 事件先于 `tool` 事件落库；`buildMessageSteps` 在同一步骤内固定把 `ragSearch` 稳定前置（检索 → 思考 → 回答 → 工具），实时流也按 `stepNo` 归位，保证刷新前后一致。`ragSearch` 不算轮次分界，`appendContent` 不因它新开步骤。
- **模型响应完整性**：会话轨迹的步骤详情「响应」展示 `llm_data.response` 的完整 `content` 块（思考 / 正文 / `toolCall`）与 `finishReason`；`toolCall` 块含 `id/name/arguments`，与步骤内工具子项一一对应。
- **提示分层**：`notice / retry / error` 事件映射为过程片段，与 Desk 一致只用文字颜色区分：`retry` 警告色、`error` 红色、`notice` 普通文字；不设独立提示行、图标行或整块底色。人工终止 / 截断提示已落正文或 `error` 字段时，过程里不重复展示。
- **实时流**：`thinking` 按 `eventId`（model 事件）归并、`notice`/`retry` 按事件独立成段、工具事件按 `stepNo` 归属并按 `toolCallId` 跨步骤 upsert；正文增量进入当前步骤并作为最终正文，工具开始时降级为过程。`done/error` 后统一回读数据库重建。
- **渲染**：`chat/components/MessageTimeline.vue` 渲染过程（思考 / 工具 / 过程正文 / 提示）折叠区 + 最终正文 + 失败 / 截断提示；`chat/composables/useToolView.ts` 只解析 args 并委托注册表；思考 / 工具折叠，完成后过程默认折叠，同一轮共用一个展开槽位；思考区生成中与完成后展开时均吸底（展开后直接看最新内容），用户上翻后暂停跟随。
- **会话轨迹**：`chat/components/SessionTrace.vue` 复用同一 `buildMessageSteps` 与 `stepView` 注册表，管理端会话明细按「消息 → 步骤 → 事件」三层树 + 右侧详情（正文 / 模型请求 / Token / 上下文 / 工具参数结果）展示；进入明细只加载正文，未加载事件的助手消息节点挂加载占位子节点，展开消息节点时按 messageId 异步拉取事件并缓存（`eventsByMessage` 有键即已加载，占位节点点击不进入详情）；树数据重建后按 `expandedKeys` 恢复用户展开态并关闭展开/折叠动画，避免加载后闪开又折叠；切换会话清理事件缓存与展开态，切页清理失效消息缓存。正文支持「正文 / 预览」切换（预览复用 `MarkdownView`，由 `SessionDTO.agentUuid + visitorId` 提供 `fileLinkBase`，文件卡片与聊天区一致），步骤节点不展示图标，窄屏由底部横向滚动条左右拖动；不再单独维护时间线渲染。管理端会话明细固定使用 `SessionTrace`，聊天区不再为管理端提供折叠态变体；管理端消息分页按时间正序（从早到晚），后端直接按 id 正序取页，前端不得再对页内结果排序。
- **轨迹文本块**：`chat/components/TraceText.vue` 统一承载会话明细的正文、错误、请求、响应、参数、结果、结构化详情；悬停显示浮动「复制 / 已复制」按钮（复用 `utils/clipboard#copyText`），错误态仅改变文字颜色，正文类不限高随详情区滚动。
- 思考统一显示「推理思考」，运行中仅切换图标为加载态并展示 `ThinkingTicker` 跑马灯（尾部 120 字、26px/s、双份无缝、减少动效静态）。
- 工具成功态使用 `.step-tool.success`；Markdown 正文 `14px / 1.75`，表格 `13px`，字体栈与 Desk 一致。

### 7.7 终态收敛

- `stream` 事件回填助手消息 ID；`done/error` 回读消息（含事件）；`timeout` 仅表示未取得流标识等极端情况，只回读 DB，**不再调用 `stopStream` 终止后端生成**；`stopped` 本地置 `aborted` 后延迟回读（500ms）。
- 终态后释放 reader；生成中每 5s 兜底对账，后端已无 running 消息时回读并断开残留流，防止页面一直等待。
- 断线续传无次数上限：退避 `min(500ms × attempt, 3s)`，持续携带 `msgId + lastEventId` 自动续传；用户主动停止才调用 `/chat/stop`。
- 未指定有效会话（无合法路径/查询 sessionId）时进入新建会话首页，不自动跳转运行中旧会话；进入带 sessionId 的会话（含刷新）若存在 `running` 助手消息则 `resumeGenerating` 自动续传。
- 离开会话只断前台流并递增 token，后端继续生成；切换 / 卸载时清理对账定时器。

## 8. 能力域与横切专题

### 8.1 会话文件与附件

- 工作区：`{xxl-ai.runtime.root}/space_{spaceId}/projects/agent_{agentId}/user_{visitorId}/`；会话上传固定落 `<workspace>/tmp`。
- 消息附件：`xxl_ai_session_message.attachments_json` 只存 `name/path/size/kind`，`path` 为工作区相对路径（如 `tmp/报表.xlsx`），禁止存服务器绝对路径；消息正文只存用户原始输入。**只有 `attachments_json` 中的上传附件参与模型输入装配；正文里手写的相对路径只作为普通文本，不会自动识别为图片附件（与 Desk 一致）。**
- 多模态附件装配（`AttachmentContentTool`，当前轮与历史共用唯一入口）：当前模型 `ModelTagEnum#isMultimodal(runtime.getTags())` 为 true 时，附件若在工作区内为真实图片（`ChatFileKindEnum#imageMimeOf` 判定，范围对齐 Desk）且 ≤10MB，则读取字节包装为 Spring AI `Media` 直传 LLM，且不重复附带该图片路径块；非图片、非多模态、超限、越界、软链逃逸、文件缺失或读取失败统一回退为工作区相对路径块（文案 `harness_file_attachments_title/hint`），由 LLM 用文件工具读取。
- 当前轮与历史装配：`ChatServiceImpl#send` 队列只投递原始正文（不预拼附件路径，也不投递图片数据）；worker `ChatTool#llmChat` 按助手 `parent_message_id` 读取用户消息正文与 `attachments_json`，经 `ContentTool#buildUserPrompt` 构建当前轮；历史由 `ContentTool#loadHistory(sessionId,msgId,workspace,multimodal)` 按当前模型多模态能力重建（助手消息不带图片）；每次重试从 DB / 工作区重新构建；图片 Base64 不进入 Redis 任务、SSE、`llm_data` 与 `requestTrace`；LLM 请求经 `LlmChatTool#buildMessages` 用 `UserMessage` + `Media` 下发（`Media` 使用字节数组，由 Spring AI 生成 data URL）。
- 文件接口：`ChatFileController` 只保留 `/chat/file/upload|list|delete`；文件内容由 `business/chat/config/WorkspaceFileResourceConfig` 挂载 `/chat/file/{uuid}/{visitorId}/{path}`（`ResourceHttpRequestHandler` + 自定义 `PathResourceResolver`），Range / ETag / MIME / 缓存交给框架。
- 挂载层职责：resolver 只拆 URL 段，工作区边界与真实文件校验调 `ChatFileService#resolve`，禁止自拼路径；文本类（html/css/js/json/xml 之外）统一 `text/plain`，HTML / SVG 追加 `CSP: sandbox`，所有响应带 `nosniff` 与 `ACAO: *`。
- 前端地址：`chatApi.workspaceFileBase / workspaceFileUrl` 统一拼挂载地址；Markdown 只认固定前缀 `xxl-ai-desk-file://`，由 `utils/markdown.ts` 替换为挂载地址，覆盖 `image` / `link` 与原始 HTML 的 `src/href/poster/srcset`。
- 路径式 URL 必须逐段编码（`chatApi.workspaceFileUrl` / Markdown 地址转换），整段 `encodeURIComponent` 会把 `/` 转成 `%2F` 被 Tomcat 拒绝。

### 8.2 工具面板与文件交付

- 交付约定：`ContentTool#fileDeliveryPrompt` 仅在 Agent 存在工具（内置工具 / 技能 / MCP）时注入，文案走 `i18n/message_{zh,en}.properties`（`chat_file_delivery_prompt`，`{0}` 为固定前缀）；模型不接触真实域名；文件卡片给预览（新标签打开）与下载（`download`）两个入口。
- 文件 Tab 文本预览走 `fetch` + `Range` 取前 10MB，不依赖后端文本 JSON 接口；不可预览类型（office 等）提示下载。
- 工具面板位于会话页右侧：顶部栏横跨对话区与工具面板，左侧会话列表保持整页 100% 高度；面板默认 50% 宽，支持拖拽、双击间隔栏还原、放大 / 还原；文件树与右侧预览的间隔条双击还原默认 240px。
- 文件 Tab 顶部工具栏占据整行：文件树展开 / 折叠（方框 + 分隔线 + 左右箭头）、相对路径面包屑、文件体积、新页面打开、下载；文件树默认展开，折叠时开关图标保留浅色背景。
- 文件 Tab 激活时每 3s 静默刷新根目录、已展开目录与当前文件内容；切到其它 Tab / 关闭面板 / 组件卸载立即停止；音视频播放不得被轮询强制重置。
- 文件树右键菜单在「删除」上方提供「复制」：复制目标节点的工作区相对路径（文件夹同理），菜单展示平台快捷键（macOS `⌘C` / 其它 `Ctrl+C`）；`Cmd/Ctrl + C` 优先复制右键菜单目标，否则复制当前选中文件，输入框 / 可编辑区域 / 文本选区保留浏览器默认复制行为。

### 8.3 会话观测

- 数据接口：`GET /chat/session/detail?sessionId=...`，返回 `ChatSessionDTO.metrics` 与 `.context`；公开访问与其它 `/chat/session/*` 一致。
- 指标 / 上下文 JSON 结构见 §7.4（`context_json` 的 `breakdown` 含 `systemTokens / toolTokens / messageTokens`）。
- 面板展示三组：会话统计（轮次 / 步数 / 模型用时 / 工具调用用时 / TPS）、Token 用量（总量 / 未缓存输入 / 缓存读取 / 输出 / 缓存命中）、上下文已用（已用 / 窗口 / 系统提示词 / 工具定义 / 会话与输出）。
- TPS = `outputTokens / (modelMs / 1000)`；缓存命中 = `cacheReadTokens / (inputTokens + cacheReadTokens + cacheWriteTokens)`。
- 上下文窗口来自供应商模型 `context_window`；会话创建与每轮对话前写入，历史会话需回填；分项估算由 `SessionTool#applySessionContextBreakdown` 与 `applySessionModelEvent` 维护（消息分项 = 已用 - 系统提示词 - 工具定义），已用取请求组成估算与供应商提示词 Token 的较大值。
- 观测 Tab 激活时 3s 轮询，切换 Tab / 关闭面板停止；无会话时显示「请选择会话」。

### 8.4 定时任务（schedule）

- **归属与数据隔离**：任务归属 `agent_id + visitor_id`（访客 × Agent），同一组合允许多个任务；任务会话直接使用任务真实访客与 Agent，标题默认取任务名；管理端按空间与筛选管理，用户端只能管理/查看 `uuid + visitorId` 对应自己的任务与日志，SQL 条件强制隔离，不信任前端归属字段；单个访客 × Agent 最多创建 `ScheduleConstant.MAX_TASKS_PER_SCOPE = 100` 个任务，管理端与用户端新增均校验。
- **表**：`xxl_ai_scheduled_task`（任务配置、下次执行时间 `trigger_last_at`、当前复用会话 `handle_last_session_id`）与 `xxl_ai_scheduled_log`（每次触发的运行日志，`(task_id, trigger_slot_at)` 唯一，立即运行 `trigger_slot_at=NULL`）。
- **触发规则**：7 段表达式 `秒 分 时 日 月 周 年`，支持单次 / 间隔 / 循环 / Cron 编辑；服务端 `CronTool` 基于复制自 xxl-job 的 `CronExpression` 计算下次/上次触发时间（Quartz 语义，日/周不能同时为具体值，可一方写 `?` 或 `*`），并校验合法性与最小间隔 60s；前端 `schedule/utils/rule.ts` 负责规则编辑与预览。
- **调度三组件**：均实现 `SmartLifecycle` + `CyclicThread`，调度组件仅主节点锁（`xxl:ai:schedule:lock:leader:dispatch`）持有者执行：`ScheduleDataSyncTool`（启动立即同步一次，之后每 30s 时钟边界对齐将全部任务同步到本地内存 Map，对外提供全量/按ID查询）、`ScheduleDispatchTool`（启动立即执行，之后每 1s 时钟边界对齐从本地任务快照过滤启用任务，按 `trigger_last_at` 下次执行时间找出 5s 内触发任务推入 xxl-tool `TimeWheel`，并计算、批量更新新的下次执行时间到 DB 与本地快照）、`ScheduleLogWatchTool`（启动立即检测一次，之后每 60s 时钟边界对齐，抢占主节点锁 `xxl:ai:schedule:lock:leader:log-watch` 后只回填未结束日志终态）。
- **并发与幂等**：时间轮只负责触发，触发后的执行提交到线程池，线程池大小由 `xxl-ai.schedule.executor-threads`（默认 10）控制；计划时刻唯一索引幂等；错过触发超过 60s 按 `ignore/runOnce` 策略处理，只补最近一次。
- **执行**：`ScheduleDispatchTool` 内聚任务触发执行：校验 Agent、单任务互斥通过任务关联会话状态判断（`session.status = running` 视为运行中）、会话选择（`new/reuse`）、阻塞策略（`skip` 跳过；`force` 停止旧会话后继续）、创建/复用任务会话、`SessionService.openRound(..., keepTitle=true)` 保留任务名、`ChatTool.submit` 投递生成；提交失败回填会话/日志失败态。
- **日志巡检**：`ScheduleLogWatchTool` 每 60s（启动立即执行一次，之后时钟边界对齐）抢占主节点锁 `xxl:ai:schedule:lock:leader:log-watch` 后只回填未结束日志终态：任务/会话缺失置失败、会话运行中且配置超时已到置失败（未配置超时忽略）、会话结束按 `completed` 回填成功/失败并解析错误；`finally` 释放锁。
- **接口**：管理端 `/schedule/*`（`schedule:default` + 空间校验），用户端公开 `/chat/schedule/*`（`@XxlSso(login=false)`，`uuid + visitorId` 解析归属，含 `log/pageList` 与 `log/clear` 清理本人日志）；会话详情补充 `/session/load`，管理端任务日志可跳转 `/session?sessionId=` 自动打开会话明细；公开会话列表 DTO 返回 `triggerType`（`manual/schedule`），供用户端会话标题展示任务图标。
- **菜单**：一级目录「定时任务」（位于「会话和记忆」下方），下含 `任务列表`（`/schedule/task`）与 `任务日志`（`/schedule/log`）两个菜单，权限统一 `schedule:default`。
- **用户端入口**：公开对话页左侧菜单仅保留现有功能（新对话、定时任务），图标复用管理端 `message` / `timer`；点击定时任务后 URL 同步 `?view=schedule`（刷新停留定时任务），主区域顶部为 `任务列表 | 任务日志` 胶囊 Tab，只能查看自己的任务与日志；任务按名称筛选、任务与日志均分页（操作后保持当前页，删空回退末页），稀疏过滤 Input / 表格列与操作文案按公开端样式统一。
- **配置**：`xxl-ai.schedule.sync-interval`（30）/`log-watch-interval`（60）/`tick-interval`（1000ms）/`executor-threads`（10）/`missed-threshold`（60s，计划时间过去超过该值判定为错过触发）。

## 9. 校验清单

**顺序固定：先过「设计原则」，再按分组核对实现细节。设计原则不过，其余项一律视为未通过。**

### 9.1 设计原则

- [ ] 逐条对照 `AGENTS.md` 第三节「设计原则」自查通过；反向自查：本改动无过度设计（抽象 / 分层 / 配置多余），也无重复实现（同一职责多处代码）。

### 9.2 结构与流程

- [ ] 需求子目录 `xxl-ai-spec/{yyyyMMdd}-{business}/` 已创建，`方案.md`（六大块齐全）+ SQL 已落盘并同步（§3.2 / §3.3）。
- [ ] 分层符合 §2.1-§2.2：业务模块功能完备、controller 齐全；运行时统一落 `business/harness`，harness 无 controller、只被上层调用；业务侧未新增运行时子包或直接依赖 SDK；运行时接口 URL 不变。

### 9.3 数据与实现

- [ ] `xxl-ai-api` 下 `mvn -q compile` 通过；Controller 全 `@XxlSso`，方法顺序 `pageList/load/insert/delete/update`，分页 `offset/pagesize`，XML resultMap + `NOW()`，校验 `Response.ofFail`（§5.1-§5.2）。
- [ ] 防乱码：所有 `.sql` 首行有 `SET NAMES utf8mb4;`；执行连接字符集为 utf8mb4（§3.4 / §4.1）。
- [ ] types 三件齐（实体 / Query / Form `Pick`）、模块聚合无 barrel；api 以 `{business}Api` 导出并在 `pageList` 内转换 `offset/pagesize`（§6.1-§6.3）。
- [ ] 列表页模板五区 + script 四区齐全，`ref` 收敛为 `queryParams/table/formState`；`FORM_DEFAULTS` + `@closed` 重置；删除按名称/条数确认；枚举文案走 `enumTitle`（§6.4-§6.5）。
- [ ] 无硬编码中文（注释除外），`t('key')` 且 zh/en 成对，通用词复用 `common.*`，语言默认 `zh` 并由后端基础配置同步（§6.1）。
- [ ] 菜单在 `XxlRoleEnum` 已注册；按钮 `v-hasPermi` 复用菜单权限标识（`{module}:default` / `{module}:{business}`）（§5.3）。
- [ ] 供应商模型符合 §4.4：`context_window` 空值回退 1,000,000；类型仅 `0-会话 / 1-嵌入 / 2-文生图`（连续编码，默认首个会话模型）；无 `name` / `status`（供应商状态为准）；标签由 `ModelTagEnum` 管理（`reasoning` 仅会话、`multimodal` 全类型），前端共享定义收敛 `supplier/types/supplierModel.ts`；Agent 仅展示含会话模型的正常供应商及其会话模型，知识库仅展示含嵌入模型的正常供应商及其嵌入模型；`multimodal` 直传图片、`reasoning` 仅元数据。

### 9.4 运行时与能力域

- [ ] 互动模块步骤展示符合 §7.6：`chat/types/step.ts` 建模 / `chat/config/stepView.ts` 统一注册（组件不散落标题、图标、参数摘要）；`tool_data.source` 后端显式提供（`builtin/mcp/rag`）前端不推断，`ragSearch` 固定排在模型事件之前；最终正文只取 `message.content`，无 `MessagePart` / `processOnly` 中间层，无事件兜底回答步骤，成功空正文展示 `business.chat.emptyReply`；`notice` / `retry` / `error` 为过程正文片段（不单独成行、不加图标，retry 警告色、error 红色），最终错误提示由 `message.error` 带 `error` 标记常驻；完成后过程默认折叠、思考 / 工具共用一个展开槽位，思考生成中吸底、上翻暂停跟随。
- [ ] 步骤样式对齐 Desk：思考统一「推理思考」+ 跑马灯，工具成功态 `success`，Markdown 正文 14px/1.75、表格 13px（§7.6）。
- [ ] 会话状态实时落 `xxl_ai_session.status`；消息状态由 `xxl_ai_session_message.status` 表达；前端忙碌态由 `pending = status === 'running'` 派生，无并行发送/运行标记（§4.3）。
- [ ] 执行过程落 `xxl_ai_session_event`（model/tool/notice/retry/error）；`model.llm_data.response` 含思考 / 正文 / `toolCall` 块，`source=rag` 事件按模型步骤归属且不作轮次分界；`model.llm_data.request` 由 `ModelRequestAdvisor` 在每次真实模型请求前抓取，只含 `messages`（system 首条、RAG 注入、历史、`toolCall` 与 `tool` 结果），每步固定各自快照不覆盖；工具结束与模型步骤按 3s 节流回写；消息只存用户输入与助手最终输出（§7.1）。
- [ ] SSE 终态不丢失：终态写入分段容错并保证下发 `session/done`；前端生成中兜底对账，后端已终态时回读并断开残留流（§7.1 / §7.7）。
- [ ] 失败与终止符合 §7.2：error 事件补充供应商 / 模型上下文，前端 error 始终可见、事件缺失回退 `message.error`；未产生正文的异常统一重试、连续失败达 5 次终止、已产生正文的传输中断按 `truncated` 收敛；`retry` 计数为单轮连续失败（成功清零、终止不计失败终态）；终止链路完整（取消标记 → 中断生成线程 → 回收工具进程 → 消息/会话 `aborted` + `session/done`；本节点无在途生成同样补发，跨节点由 5s 线程按 DB 状态同步）；模型流尾部异常在终止边界后只记 `warn`，失败步骤保留已收到的用量与耗时。
- [ ] 长程任务租约与超时矩阵符合 §7.3：租约 15min TTL / 60s 续期 / finally 按 owner 释放，`processIfFinished` 与 `reclaimTasks` 跳过有租约任务（避免 30min 误杀与 31min 重复认领）；模型请求 1min / 5min / 10min、Spring AI 工具 500 / 2000、SSE 180s 自动续传、结果流 TTL 600s、生成超时 30min、任务回收 31min、前端续传退避封顶 3s / 对账 5s。
- [ ] RAG 向量存储统一通过 `EmbeddingBatchingStrategy` 接入嵌入批量策略：保留 token 上限分批，并按 `xxl-ai.rag.embedding.max-batch-size`（默认 `10`）限制单批条数，Milvus / Redis 行为一致（§2.2）。
- [ ] 资源权限符合 §5.5：`read-only` 仅装配 `Read/Glob/Grep`，`workspace-write` 按 `tool_types`（`fileTerminal`）装配 `Read/Glob/Grep/Write/Edit/Bash`，`full-access` 保持预留；系统指令按权限注入。
- [ ] 定时任务符合 §8.4：任务归属访客×Agent、任务会话标题取任务名并使用真实访客、用户端 `uuid+visitorId` 隔离、7 段规则与最小间隔校验、本地任务快照定时同步/主节点锁/执行线程池/时间轮/会话状态互斥、错过与强制调度策略、超时与日志巡检、任务日志可跳转会话详情。
- [ ] 会话文件与附件符合 §8.1：附件只存工作区相对路径并发送前服务端重校验，模型路径块与消息正文分离，仅 `attachments_json` 上传附件参与装配（正文手写路径不识别为图片）；多模态图片（真实文件、工作区内、≤10MB、图片扩展名）直传 `Media` 且不重复附路径块，其余回退路径块；历史按当前模型多模态能力重建，Base64 不进队列 / SSE / 事件 / 请求快照。
- [ ] 文件内容只走挂载路由：resolver 调 `ChatFileService#resolve` 不自拼路径，文本类 `text/plain`、HTML / SVG 带 `CSP: sandbox`；Markdown 只认固定前缀 `xxl-ai-desk-file://`（链接 / 图片 / 原始 HTML 属性）并替换为挂载地址；卡片给预览与下载两个入口；`fileDeliveryPrompt` 用固定前缀不注入真实域名，路径式地址逐段编码（§8.1-§8.2）。
- [ ] 工具面板顶部栏横跨对话区、左侧会话列表整页高度；文件树默认展开，3s 刷新仅文件 Tab 激活时运行（§8.2）。
- [ ] 会话观测读取 `metrics/context`，展示 TPS、缓存命中与上下文分项；轮询仅观测 Tab 激活时运行（§8.3）。
- [ ] 会话读取按需：进入只查正文，展开过程才查该消息事件；同一会话不重复加载，切页 / 切会话清理缓存与过期响应；明细长文本（正文 / 请求 / 响应 / 参数 / 结果 / 详情）悬停显示浮动复制按钮（§4.3 / §7.6）。
- [ ] 管理端会话删除与管理端明细符合 §4.3 / §7.4 / §7.6：支持单条 / 批量删除，后端校验空间归属后同步分批清理「事件 → 消息 → 会话」（无大事务），删除后回退 / 关闭受影响页与抽屉；Agent 删除先清理级联数据再删 Agent；指标全量重建只查指标列不读大字段；明细使用会话轨迹（消息 → 步骤 → 事件），按时间正序分页，右侧查看模型请求 / Token / 上下文与工具明细。

### 9.5 交付与联调

- [ ] 注释与命名符合 `AGENTS.md` 第四、五节；无死代码 / 调试残留 / 测试数据。
- [ ] 联调：菜单可见、列表 / 新增 / 修改 / 删除 / 搜索可用、权限失效项按钮隐藏、空参数后端友好提示。

## 10. 参考实现

### 10.1 工程与列表页

- 列表页标准范本：`xxl-ai-ui/src/modules/framework/system/config/pages/index.vue`
- 列表页扩展场景：`xxl-ai-ui/src/modules/framework/system/user/pages/index.vue`（状态切换 / 重置密码 / 空间授权）
- API / 类型样例：`xxl-ai-ui/src/modules/framework/system/config/{api,types}/index.ts`
- 枚举与文案：`xxl-ai-ui/src/composables/useEnumOption.ts`、`xxl-ai-ui/src/i18n/locales/{zh,en}.json`
- 菜单 / 权限注册：`xxl-ai-api/.../framework/constant/enums/XxlRoleEnum.java`
- SKILL 压缩包解析：`xxl-ai-api/.../business/skill/service/impl/SkillArchiveParser.java`

### 10.2 对话运行时与步骤

- 对话步骤 / 事件构建：`xxl-ai-ui/src/modules/business/chat/{types/step.ts,config/stepView.ts,composables/useToolView.ts,utils/turnSteps.ts,components/MessageTimeline.vue,components/SessionTrace.vue,components/TraceText.vue}`
- 对话运行时拆分：`xxl-ai-api/.../harness/loop/{ChatTool,ChatTaskQueueTool,ChatSseMessageQueueTool,ChatAliveTool,ChatEventCodec,ChatEventEnum}.java`、`xxl-ai-api/.../harness/model/{LlmChatTool,ModelRequestAdvisor,ModelStepListener}.java`
- 会话按需加载与删除：`xxl-ai-ui/src/modules/business/session/{api/index.ts,types/index.ts,pages/index.vue}`、`xxl-ai-ui/src/modules/business/chat/{api/index.ts,components/MessageTimeline.vue,components/SessionTrace.vue}`、`xxl-ai-api/.../business/session/{controller/SessionController.java,service/impl/SessionServiceImpl.java}`、`xxl-ai-api/.../business/chat/controller/ChatSessionController.java`
- 定时任务：`xxl-ai-api/.../business/schedule/{controller/ScheduleController.java,scheduler/{ScheduleDataSyncTool,ScheduleDispatchTool,ScheduleLogWatchTool}.java + scheduler/cron/{CronTool,CronExpression}.java,service/impl/ScheduleServiceImpl.java}`、`xxl-ai-api/.../business/chat/controller/ChatScheduleController.java`、`xxl-ai-ui/src/modules/business/schedule/{api,types,pages,components,utils}`
- 会话/消息枚举：`xxl-ai-api/.../business/session/constant/{SessionRoleEnum,SessionTriggerEnum}.java`；`SessionServiceImpl#createScheduled` / `openRound(..., keepTitle)` 支撑定时任务会话。
- 对话流式与前端的续传：`xxl-ai-ui/src/modules/business/chat/composables/useChatStream.ts`、`config/streamEvent.ts`、`pages/index.vue#init/resumeGenerating/dispatchRound`
- 知识库检索事件：`xxl-ai-api/.../harness/rag/{RagTool,RagTraceAdvisor,EmbeddingBatchingStrategy}.java`、`xxl-ai-api/.../harness/content/ContentTool.java`、`xxl-ai-ui/.../business/chat/{config/stepView.ts,utils/turnSteps.ts}`
- 对话页面状态：`xxl-ai-ui/src/modules/business/chat/composables/{useSessionReconcile,useSessionStatusRefresh,useMessageQueue,useChatDraft,useSessionTitle,useChatScroll,useChatPanels,useTouchGestureGuard}.ts`
- 对话页面组件：`xxl-ai-ui/src/modules/business/chat/components/{ChatSessionPanel,ChatHeader,ChatComposer,ChatMessageItem,ChatInfoDialogs,MessageTimeline,ConversationRail,ChatFileCard}.vue`

### 10.3 会话文件、观测与供应商

- 会话文件 / 工具面板：`xxl-ai-api/.../business/chat/{controller/ChatFileController,config/WorkspaceFileResourceConfig,service/ChatFileService,constant/ChatFileKindEnum}.java`、`xxl-ai-api/.../harness/content/ContentTool.java`、`xxl-ai-ui/src/modules/business/chat/{components/ChatFileCard.vue,components/toolPanel,composables/useChatAttachments.ts}`、`xxl-ai-ui/src/utils/{fileTypes,markdown}.ts`
- 会话观测 / 上下文窗口：`xxl-ai-ui/src/modules/business/chat/components/toolPanel/SessionObservationPanel.vue`、`xxl-ai-api/.../harness/session/SessionTool.java`、`xxl-ai-api/.../business/supplier/{constant/SupplierModelConstant,enums/ModelTypeEnum,enums/ModelTagEnum}.java`
