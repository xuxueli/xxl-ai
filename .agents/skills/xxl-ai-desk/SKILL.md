---
name: xxl-ai-desk
description: 在 XXL-AI 本地版（xxl-ai-desk，Electron + Vue3 + Pi + SQLite/Drizzle 三进程桌面端）新增或改造模块时使用；覆盖模块分层、会话/消息/事件模型、Bot 任务与同步消息、会话文件上传与文件卡片、Harness 运行时、调度、会话观测、界面外壳与校验清单。
---

# XXL-AI-Desk · 本地版开发 Skill

Desk 是 **Electron + Vue3 + Pi + SQLite/Drizzle** 的三进程桌面应用。本 Skill 只适用于本地版；云版加载 `xxl-ai` Skill。

本 Skill 是 `AGENTS.md` 的落地手册：`AGENTS.md` 负责跨模式通用原则，本文件只补充 Desk 的架构、落位与校验；两者冲突时以 `AGENTS.md` 为准。

## 0. 规范基石（遵循 AGENTS.md）

每次加载本 Skill 先确认已遵守下列底线，再进入具体章节。

| 维度 | 要求 |
|---|---|
| 沟通与注释 | 中文沟通、中文注释；文件顶部一行职责 + 空行 + `@author 作者 yyyy-mm-dd`；方法用 `/* */`，属性注释右侧 `/* */` 垂直对齐；无死代码与调试残留。 |
| 设计原则 | DRY（同一逻辑出现第三次才抽象）、KISS（最直接实现，不预建接口/工厂/配置/包装）、单一职责（一个文件/方法/组件只有一个变更理由）、同类场景同一套方案。 |
| 变更边界 | 先回答再动手；最小变更；单一数据源；先核对本 Skill 的硬约束再动手；需要回退时完整撤回文件、导入与分支并全仓搜索残留。 |
| 依赖与提交 | `package.json` 版本精确固定（禁 `^` `~` `*` / 区间），升级同步 lock；只提交任务相关文件，不提交 `dist` / `node_modules` 等产物。 |
| 国际化 | 用户可见文案一律 `t()`，禁止硬编码中文；`common/shared/i18n/locales` 放公共词条、`modules/{module}/i18n` 放领域词条；zh/en 成对；插值用 `t(key, [...])` / `t(key, {...})`；语言由配置决定，不支持运行时切换。 |
| 验收 | 以第 7 章「校验清单」为准；设计原则不过，其余项视为未通过。 |

## 1. 架构与边界

### 1.1 三进程

| 进程 | 入口 | 职责 | 边界 |
|---|---|---|---|
| Renderer | `src/renderer/src` | 界面、Pinia、模块业务 | 只经 `@modules/common/renderer/api` 访问能力；无 Node / FS / DB |
| Main | `src/main/index.ts` | 窗口、IPC / DB / i18n、`desk-file` 协议、会话数据与指标投影 | 业务在 `modules/**/main`；`getDb()` 唯一出口在 `common/main/db`；不执行 Agent |
| Worker | `modules/harness/worker/entry.ts` | Loop、模型请求、工具、MCP、技能沙箱 | 不访问 DB 与主进程内部，只经 `harness/shared/{event,protocol}.ts` |

```text
Renderer ──preload（DeskApi）──▶ Main ──utilityProcess──▶ Worker
```

### 1.2 目录与模块地图

模块统一放在 `src/modules` 下，固定两级「分组 → 领域」；`src/main` / `src/preload` / `renderer/src` 只做入口装配。目录树只列真实存在的目录并标注职责：

```text
src/
├── modules/
│   ├── common/
│   │   ├── shared/                   # 跨进程纯 TS：contracts/ / fileTypes / model / resourcePermission / providerUrl / runtimeLog / appInfo / i18n
│   │   ├── main/                     # 主进程基础设施：db(getDb) / config/paths / utils / ipc
│   │   └── renderer/                 # 渲染公共：api(window.desk) / components / composables / config / styles / types / utils / i18n
│   ├── platform/                     # 系统外壳 / 更新 / 运行时环境 / 本地文件协议
│   ├── chat/                         # 会话与消息
│   │   ├── shared/                   # session / metrics / step / ipc / api 契约
│   │   ├── main/                     # sessionService / metricsService / eventService / schema / ddl / ipc
│   │   ├── preload/                  # DeskApi 片段
│   │   └── renderer/                 # store / stream / pages / composables（useRecentSessions）/ messageMapping / turnSteps / config/stepView / components
│   ├── harness/                      # Agent 运行唯一归属（9 组件）
│   │   ├── shared/                   # protocol / ports / event / interaction / session / messageStatus / provider / content/history
│   │   ├── main/                     # loop / content / session / runtime / model / memory / mcp / skill
│   │   ├── worker/                   # entry / loop / content / session / tool / runtime / model / memory / mcp / skill
│   │   └── i18n/                     # 领域词条
│   ├── schedule/                     # 定时任务（desk_scheduled_task / desk_scheduled_log）
│   ├── bot/                          # 个人总控 Bot（desk_bot / desk_bot_message / desk_bot_task）
│   │   ├── shared/                   # 定义 / 消息 / 任务 / 操作事件枚举 / IPC / Api
│   │   ├── main/                     # botService / messageService / taskService / delegation / supervisor / turn
│   │   ├── preload/                  # DeskApi 片段
│   │   ├── renderer/                 # pages（chat/tasks/config）/ components（TaskCard/EventCard）/ store
│   │   └── i18n/                     # 领域词条
│   ├── plugin/
│   │   ├── plugin/                   # 分组主体（页面壳 / 公共文案）
│   │   ├── agent/                    # Agent 配置（desk_agent）
│   │   ├── mcp/                      # MCP 数据与客户端（desk_mcp，含 worker）
│   │   ├── skill/                    # SKILL 安装与数据（desk_skill）
│   │   ├── project/                  # 项目（desk_project，1:1 绑定本地目录）
│   │   ├── memory/                   # 长期记忆（desk_memory，独立表与菜单）
│   │   ├── knowledge/                # 知识库（desk_knowledge_base/doc/chunk，文档解析 / 向量化 / 检索）
│   │   └── tool/                     # 内置工具产品目录（只读白名单，仅 renderer）
│   ├── appCenter/
│   │   ├── appCenter/                # 应用配置 / 安装启用 / 市场（desk_app_setting）
│   │   └── apps/{appId}/             # 内置应用（note = 笔记、toolbox = 工具箱）
│   ├── toolPanel/
│   │   ├── toolPanel/                # 分组主体（Tab / 宽度 / 宿主 / 会话级 UI 状态）
│   │   ├── file/                     # 文件树与内容
│   │   ├── git/                      # Git 变更与操作
│   │   ├── terminal/                 # 终端 PTY
│   │   ├── browser/                  # 浏览器 WebView 控制
│   │   └── observation/              # 会话观测（读 desk_message / desk_message_event）
│   └── settings/
│       ├── settings/                 # 常规设置 / 运行时 / 个性化 / 关于（desk_setting）
│       └── provider/                 # 模型供应商（desk_provider）
├── main/                             # 主进程入口壳：index / ipc / db / i18n / window / harnessWiring
├── preload/                          # 预加载入口壳：index / deskApi 类型 / index.d.ts
└── renderer/src/
    ├── main.ts · App.vue · env.d.ts
    └── shell/                        # 应用外壳
        ├── layout/                   # Navbar / Sidebar / AppMain / PanelResizer + usePanelWidths / useViewportWidth
        ├── router/index.ts           # 路由组合根：装配各模块 pages
        ├── config/nav.ts             # 板块 / 子菜单 / 入口路径
        ├── composables/              # useAppBootstrap / useSessionLifecycle / useQuickAction
        ├── stores/layout.ts          # 左侧栏布局状态
        ├── appSettings.ts            # 应用设置面板注册表装配
        └── i18n/index.ts             # 渲染层词条组合根
```

`resources/` 存放应用级静态资源（`icon.png` 兼安装包图标与 `extraResources`），渲染层经 `@resources/*` 引用。

- **`common`**：被 ≥2 个领域复用且无业务规则；收录跨进程契约原语（含跨域文件引用 `WorkspaceFile / FileKind`）、跨域纯函数与常量、主进程基础设施、渲染公共；禁止领域 DTO / service / store / 页面 / 表结构、默认值 / 校验 / 状态机。
- 分组主体只承载壳（页面壳、会话级 UI 状态、分组公共文案）；表、service、IPC、校验必须在子域。
- 分组主体禁止与子模块平铺（`settings/{main,renderer,provider}` 违规，应为 `settings/settings/*` + `settings/provider/*`）；禁止三级嵌套与第五个分组。
- 后文路径省略 `src/modules/` 前缀（如 `common/main/db` = `src/modules/common/main/db`）；`{module}` 泛指领域或分组子模块。
- 每个模块内部按需包含切片：`shared` / `main` / `preload` / `renderer` / `worker` / `i18n`；实际存在性以目录为准，禁止预建空文件与空目录。
- **判定顺序**：单域使用 → 归属模块；≥2 域且无规则 → `common`；跨进程但单域 → 该域 `shared`；出现第二份实现 → 先定唯一归属；不确定 → 先按领域归属。

### 1.2.1 单模块组成（标准业务模块）

以 `plugin/project` 为例；按需裁剪（无表省 `schema/ddl`，无页面省 `renderer`，无词条省 `i18n`），禁止预建空文件与空目录：

```text
modules/{module}/
├── shared/                  # 跨进程契约（纯 TS）
│   ├── contracts.ts         # DTO / 枚举 / 常量映射
│   ├── ipc.ts               # 通道常量 desk:{module}:{action}
│   ├── api.ts               # 渲染层 Api 类型（签名 ≡ preload 暴露面）
│   └── index.ts             # 契约出口
├── main/                    # 主进程权威实现
│   ├── schema.ts            # Drizzle 表结构
│   ├── ddl.ts               # 建表片段，聚合进 src/main/db.ts
│   ├── {domain}Service.ts   # 校验 / 归一 / 默认值 / 级联 / 编排
│   ├── seed.ts              # 种子数据（可选）
│   ├── ipc.ts               # registerXxxIpc()：只注册与转发
│   └── index.ts             # 主进程出口（跨模块唯一入口）
├── preload/
│   └── index.ts             # DeskApi 片段：ipcRenderer.invoke 白名单
├── renderer/
│   ├── pages/               # 路由页面，一页一个 SFC
│   ├── components/          # 模块内组件；hosts/ 放跨路由常驻宿主
│   ├── composables/         # 取数与监听绑定
│   ├── utils/               # 纯函数（格式化 / 树构建）
│   ├── store.ts             # Pinia（复杂域用 store/）
│   └── index.ts             # 渲染层出口
└── i18n/
    ├── zh.json              # 领域词条
    └── en.json              # 与 zh 成对
```

职责边界：

- `shared` 只放契约，不放实现；`api.ts` 是 preload 暴露面的镜像类型。
- `main` 是唯一权威：校验、归一、默认值、级联、状态机都在 service；`ipc.ts` 只注册转发。
- `preload` 只做 invoke 映射，不写业务逻辑，不暴露任意 Node 能力。
- `renderer` 只保留展示态与交互态，统一经 `api.{module}` 访问能力；出口 `index.ts` 只 re-export。
- `i18n` 只放本域词条，公共词条走 `common/shared/i18n`。
- `worker`（仅 Harness 与能力域）：工具 / 客户端实现，不访问 DB 与主进程内部。

模块特例：

- `chat`：`main` 增加 `metricsService.ts`（指标投影 / 重建）与 `eventService.ts`（事件正文生命周期）；`shared` 增加 `metrics.ts`、`step.ts`；`renderer` 增加 `config/stepView.ts`、`utils/turnSteps.ts`。
- `harness`：固定 9 组件；`worker/tool` 按 `fileTerminal / browser / skill / interaction` 分组（`fileTerminal.ts` 聚合文件读写 `fsRead.ts` / `fsWrite.ts` 与终端 `shell.ts`，`browser/tools.ts` 实现 `browser / browser_read`，`browserInteract.ts` 实现 `browser_interact`，skill 组实现在 `worker/skill/tool.ts`），工具元信息与结果裁剪统一在 `toolkit.ts` / `registry.ts`。
- `plugin/memory`：一项目一条 `desk_memory`，项目名实时从项目域读取，不在记忆表存冗余项目名。
- `plugin/knowledge`：知识库 / 文档 / 分块与解析、向量化、检索全在本域；Agent 只存 `kb_ids`，Harness 经 `HarnessDataSource.retrieveKnowledge` 调用，不新增组件、不跨域读表。
- `toolPanel/observation`：不建 trace 表；会话轨迹读 `desk_message` + `desk_message_event`，只保留摘要 IPC。

### 1.3 分层依赖（硬）

| 层 | 允许依赖 | 禁止 |
|---|---|---|
| `common/shared` | 纯 TS / 常量 / 契约原语 | Node / Electron / Vue / DOM / `@modules/*` |
| `common/main` | `common/shared`、Node / Electron | `common/renderer`、`@modules/*` |
| `common/renderer` | `common/shared`、Vue / DOM | `common/main`、`@modules/*` |
| `*/shared` | `common/shared` | 进程实现、Vue、Node、其它模块内部文件 |
| `*/main` | `common/{shared,main}`、本模块 `shared/main`、其它模块 `shared/main` 公共面 | `renderer`、`common/renderer`、其它模块内部文件 |
| `*/preload` | `common/shared`、本模块 `shared` | 业务逻辑、任意 Node 能力 |
| `*/worker` | `common/shared`、本模块 `shared/worker`、其它模块 `shared/worker` 公共面、Pi SDK | DB、`main`、`renderer` |
| `*/renderer` | `common/{shared,renderer}`、本模块与其它模块 renderer 公共面 | `main`、`worker`、`common/main`、其它模块内部文件 |
| 入口壳 | 各模块公共面（只装配） | 领域规则、SQL、状态机 |

- 跨模块只走 `@modules/{module}/{shared,main,preload,renderer,worker,i18n}` 公共入口；`i18n` 仅组合根读取。
- 渲染层禁止 `window.desk`（除 `common/renderer/api`）、`fs`、`child_process`。
- 本地文件统一经 `toLocalFileUrl()` 转 `desk-file://`；新增文件类型同步 `common/shared/fileTypes.ts` 与 CSP。
- 目录监听统一复用 `common/main/utils/directoryWatcher.ts`，域内只做校验与回调，禁止自写 `fs.watch`。

### 1.4 职责与命名

- 单一归属：数据读写、校验、默认值、派生、编排、运行时状态只在该模块实现；跨模块经公共入口。
- 最小暴露面：`index.ts` 不导出表结构、SQL、内部协议、第三方 SDK 类型、缓存键。
- 单向依赖；共享逻辑下沉 `common`，禁止模块互引与循环。
- 命名同词根（`toolPanel` / `useToolPanelStore` / `toolPanel.*`）；禁止 `workspace` / `manager` 等泛化名。
- 跨面板 / 跨页面的会话态放 `toolPanel/toolPanel/renderer/store` 与 `createSessionScopedStorage`。
- 删除功能同步清理组件、composable、导出、i18n、样式、类名、文档；死代码只有「接入」或「删除」。
- 无兼容层：不保留旧字段 / 旧前缀 / 旧通道 / 双读双写 / 迁移分支；确需兼容只在读取边界单点归一。

### 1.5 落位速查

| 新增内容 | 落位 |
|---|---|
| 新领域 / 分组子模块 | `modules/{domain}/` / `modules/{group}/{part}/` |
| 分组壳、会话级 UI 状态 | `modules/{group}/{group}/renderer` |
| 跨域纯函数 / 常量 / 尺寸 | `modules/common/shared/*.ts` |
| 公共组件 / composables / 令牌 | `modules/common/renderer/{components,composables,styles/tokens.scss}` |
| 平台能力 | `modules/platform/{shared,main,preload,renderer}` |
| 应用设置面板 | `appCenter/appCenter/renderer/appSettings.ts` + `shell/appSettings.ts` |
| 内置工具产品目录 | `plugin/tool/renderer/{pages,catalog}.ts`（实现仍在 `harness/worker/tool`） |
| 内置应用 | `appCenter/apps/{appId}` + `appCenter/appCenter` |
| Agent 配置 | `plugin/agent/main/{agentService,seed}.ts` |
| 长期记忆 | `plugin/memory/main/{schema,ddl,memoryService}.ts`（`desk_memory`） |
| 知识库 / 文档 / 检索 | `plugin/knowledge/{shared,main,preload,renderer}`（`desk_knowledge_base/doc/chunk`） |
| 知识库运行时注入 | `harness/main/loop/turn.ts`（`HarnessDataSource.retrieveKnowledge` + `rag` 工具事件） |
| 会话指标 / 上下文 | `chat/main/{metricsService,eventService}.ts` |
| 会话文件上传 | `toolPanel/file/{shared/upload,main/fsService}.ts`（复制到 `<project>/tmp`） |
| 会话附件 / 文件卡片 | `common/shared/fileTypes.ts` + `common/main/utils/attachmentContent.ts` + `chat`（`attachments_json` / `UiMessage.attachments` / `MessageItem`） + `chat/renderer/components/FileCard.vue` |
| 模型类型 / 标签 / 多模态 | `common/shared/model.ts` + `settings/provider`（`ProviderEditDrawer` / `providerService`）+ `harness|bot/worker/model/build.ts` + `harness/main/loop/turn.ts` |
| 工作区文件下载 | `platform/main/saveFileService.ts` + `api.shell.saveFile` |
| 会话消息 / 跟踪 | `chat/shared/step.ts` + `chat/renderer/utils/turnSteps.ts` + `chat/renderer/config/stepView.ts` |
| 会话观测 | `toolPanel/observation/renderer/components/observation/SessionConversationPanel.vue` |
| Bot 定义 / 消息 / 任务 | `bot/{shared,main,preload}`（`desk_bot` / `desk_bot_message` / `desk_bot_task`） |
| Bot 对话 / 工作台 / 配置 | `bot/renderer/pages/{chat,tasks,config}` + `bot/renderer/store.ts` |
| Bot 操作事件 / 同步卡片 | `bot/shared/contracts.ts#BOT_EVENT` + `bot/main/messageService.ts#appendOperation` + `bot/renderer/components/BotEventCard.vue` |
| Harness 能力 | `harness/{main,worker}/{loop,content,session,tool,runtime,model,memory,mcp,skill}` |

## 2. 数据与契约

### 2.1 契约 / IPC / i18n

- 跨进程只传 `shared/contracts.ts` DTO；禁止 `any` / 匿名对象 / Error / 类实例 / Vue 代理。
- 通道 `desk:{domain}:{action}`；时间 ISO；SQLite 布尔由 INTEGER 归一。
- 单一数据源：同一配置只有一处权威存储；派生字段保存时统一重生。
- 敏感值不落明文、不进日志；列表脱敏，编辑态解密。
- 公共词条 `common/shared/i18n/locales`，领域词条 `modules/{module}/i18n`；zh/en 成对，禁止硬编码中文。
- IPC 三段式：`shared/ipc.ts` → `main/ipc.ts` → `preload/index.ts`；组合根只聚合。
- 供应商运行时配置唯一来源 `harness/shared/provider.ts`（`ProviderModelConfig` / `HarnessProviderConfig`），`protocol.ts` 与 `ports.ts` 只 re-export。

### 2.2 会话模型（Session / Message / Event / Step）

四层职责：

| 对象 | 职责 |
|---|---|
| `desk_session` | 会话属性、摘要、指标投影、上下文快照 |
| `desk_message` | 用户输入 + 助手最终输出 |
| `desk_message_event` | 模型请求 / 工具调用 / 运行提示 / 错误 |
| `Step / StepItem` | 渲染层聚合模型，不落库 |

`desk_session` 关键字段：

- `metrics_json`：`turns / steps / modelMs / toolMs / inputTokens / cacheReadTokens / cacheWriteTokens / outputTokens / reasoningTokens / totalTokens / lastEventId`。
- `context_json`：`used / window / breakdown`。
- `summary / summary_last_message_id / summary_update_time`。
- 指标由 `chat/main/metricsService.ts` 投影；`lastEventId` 是缓存水位，不是推送版本号。

`desk_message`：

- 字段：`id / session_id / parent_message_id / role / source / visible / status / content / attachments_json / error / started_at / ended_at / add_time / update_time`。
- 只存用户输入与助手最终输出；`parent_message_id` 指向本轮用户消息。
- `started_at / ended_at` 是轮次起止时间，DTO 直接暴露；`add_time / update_time` 只做记录审计，不参与轮次耗时。
- 不存 `turn_id` / Pi 原始 `data`；运行时历史由消息 + 事件重建。
- `status`：用户消息为 `completed`；助手消息为 `running | success | aborted | error | truncated | ''`。`MessageStatus` 与 `StepStatus` 分属消息与步骤，不混用。
- 助手最终正文只来自本轮最后一条 assistant 消息的 `text` 块；失败 / 中止提示由 `appendTurnMessages` 追加到 `content`，同时写 `error` 事件供观测。

`desk_message_event`：

- 字段：`id / session_id / message_id / event_type / status / step_no / llm_data / tool_data / token_data / notice / error / duration_ms / started_at / ended_at / add_time / update_time`。
- `event_type`: `model | tool | notice | retry | error`。
- `status`: `running | success | error | aborted | skipped | denied`。
- `step_no`: 一轮内逻辑模型步骤；只有真实模型响应计步；`error` 写入当前最大步骤号 + 1，`notice / retry` 附着最新步骤。
- `llm_data`: 模型请求 / 原始响应 / 上下文；`request` 仅开发者模式开启时存储，关闭时写空串；`tool_data`: 工具结果；`token_data`: Token 分项。
- `notice`: `notice` / `retry` 提示文本；`error`: `error` 错误文本。
- 事件只属于助手消息；终止提示写 `aborted`，重试提示写 `success`。
- 工具来源 `toolSource`: `builtin | mcp | rag`；知识库检索由主进程在提问前预执行，写 `rag` 工具事件并附着首个步骤（`step_no=1`），不来自运行时快照。

`Step / StepItem`：

- `Step`：`id / turnId / stepNo / status / startedAt / endedAt / durationMs / telemetry / items`。
- `StepItem`：`id / kind / status / toolName / toolLabel / source / args / result / details / startedAt / endedAt / durationMs`。
- 步骤 = 一次 `model` 事件 + 同 `step_no` 的 `tool` 事件；步骤不落库。
- 步骤状态 / 耗时 / 起止时间 / `telemetry` 来自模型请求本身；工具执行耗时记录在工具 `StepItem`，不计入步骤耗时。
- 思考 / 回答 / 工具由当前模型响应产生；`notice / retry` 附着到最新步骤；`error` 是末尾合成步骤，不对应真实模型请求。

写入规则：

1. `startTurn` 插入用户消息 + 助手占位消息，轮次 +1。
2. 每次 checkpoint：`replaceTurnMessages` 同步模型 / 工具事件，更新助手最终输出。
3. 模型响应判定：有 `requestTrace` / `usage` / `durationMs` 之一；草稿与错误备注不生成模型步骤。
4. `usage` 事件实时写 `context_json`；成功模型事件更新步数 / Token。
5. 失败提示 `appendTurnMessages` 写 error 事件；运行提示 `appendTurnNotice` 写 notice 事件。
6. 删除用户消息删整轮；删除助手消息只删自身与事件；随后 `rebuildSessionMetrics`。
7. 生成失败：所有异常统一重试，连续失败 5 次（首次 + 最多 4 次重试）后终止，间隔 3s；模型正常返回（非 error）即清零连续计数，`length` 截断属正常续写，保持 `truncated` 且不计失败；每次重试写 `retry` 过程事件，不写入助手正文。完整判定见 §3.1.1。

历史重建：

- 用户消息来自 `desk_message`；助手响应与工具结果来自 `desk_message_event`。
- 模型事件 `llm_data.response` 存 Pi 原始 assistant 消息，思考与正文均由响应内容块派生；历史直接复用原始响应。
- `llm_data.response` 与 `tool_data` 是历史来源，**不得清理**；只有请求体 `llm_data.request` 可清理：仅开发者模式开启时存储，关闭时置空，关闭开发者模式与启动时（开发者模式关闭）由 `eventService#clearAllEventRequests` 清空历史请求体，另有保留期清理。
- `SerializedRuntimeMessages` 会剔除仅用于观测的 `requestTrace`。
- 摘要游标使用持久化消息 ID；`listHistoryMessagesAfter` 按消息 ID 取增量。
- `HistoryMessage / ProjectMessageGroup / ProjectMessages` 由 `harness/shared/ports.ts` 单一定义，`chat/shared/session.ts` 只 re-export。

### 2.3 模型类型与标签（硬）

- 单一来源 `common/shared/model.ts`：模型类型 `MODEL_TYPES = ['chat', 'embedding', 'text_to_image']`（`chat` 即「会话模型」，默认 `chat`）；模型标签 `MODEL_TAGS = ['reasoning', 'multimodal']`。
- 标签适用类型：`reasoning` 仅 `chat`；`multimodal` 三类模型均适用。下拉只展示当前类型适用标签，切换类型时移除不适用标签；读写边界统一经 `normalizeModelTags` / `modelTypeOf` 归一，非法或缺失类型回退 `chat`。
- 仅 `chat` 模型进入会话 / 定时任务 / Bot 可选范围；仅选中 `reasoning` 标签展示推理等级并向 Pi 开启 `reasoning`；仅选中 `multimodal` 标签在 Pi 模型构建时声明 `input: ['text', 'image']`，否则固定 `['text']`（否则 Pi 会将图片替换为不支持占位文案）。
- 供应商模型 JSON 字段为 `{ id, contextWindow, type, tags }`，由 `settings/provider/main/providerService.ts` 归一；预设 OpenCodeGo `deepseek-v4.1-flash` 为 `chat` + `reasoning` + `multimodal`，其余预设模型类型默认 `chat`。

### 2.4 会话文件与附件（硬）

- 上传只走主进程系统对话框：`api.fs.upload(projectId)` → 复制到 `<project>/tmp`；同名生成 `name (1).ext`，不覆盖已有文件；上传源路径不得由渲染层传入。
- 允许类型由 `common/shared/fileTypes.ts#FILE_KIND_EXTENSIONS` 单一来源派生（图片 / 音频 / 视频 / 文本 · Markdown / PDF / Office，与云版一致）；文件域只选择允许的分类子集，不另维护扩展名清单。
- `WorkspaceFile { name, path, size, kind }` 由 `common/shared/fileTypes.ts` 单一定义；Harness / chat / file 只引用，不另建附件 DTO。
- 用户消息附件存 `desk_message.attachments_json`；消息正文保持用户原始输入，模型输入（路径块 / 图片内容块）只在 `common/main/utils/attachmentContent.ts#buildAttachmentPrompt` 单点生成，不写回消息正文。
- 多模态会话模型（模型标签含 `multimodal`）：工作区内真实图片且 ≤10MB 时读取为 base64 `image` 内容块直接交给 LLM；非图片附件、非多模态模型、图片超限 / 读取失败 / 越界一律回退为工作区相对路径块，由 LLM 用工具读取。多模态图片不再重复附带路径块。
- 当前轮由 `harness/main/loop/turn.ts` 调 `buildAttachmentPrompt` 组装 `RunAgentInput.text/images`；历史由 `chat/main/sessionService.ts#buildHistory` 按当前模型 `multimodal` 参数还原（`listHistoryMessagesAfter(sessionId, afterId, multimodal)`）；摘要 / 记忆历史默认不内联图片。
- 附件发送前由 `chat/main/sessionService.ts#validateSessionAttachments` 校验：位于会话项目根目录内、真实文件；`kind` 在主进程按扩展名重算，不信任渲染层。
- IPC 传附件前必须转普通对象，禁止 Vue 响应式代理（否则报 `An object could not be cloned`）；`dispatchRound / dispatchBackground` 统一转换。
- 输入框移除附件时同步回收刚上传到 tmp 的副本；重复选择同名且同体积文件时提示并回收新副本。
- 待发送附件与输入草稿都属于会话级 UI 状态（`chat/renderer/store/ui.ts`），切换会话后保留，发送成功后清空。
- 文件卡片统一 `FileCard`（输入框 / 用户消息）；助手正文中的本地文件链接由 Markdown 渲染为同款卡片，下载统一走 `api.shell.saveFile`。
- 不做拖拽上传、Office 在线预览；图片多模态仅作为模型内容块直传，不在界面内联展示。

### 2.5 会话数据按需加载（硬）

- 进入会话只加载正文：`api.session.conversation` / `getConversation` 只返回 `desk_message`（`SessionConversation` 仅 `messages`），不查询 `desk_message_event`；`ensureSessionMetrics` 只查水位与轮次计数。
- 展开会话过程按需异步加载：首次展开助手消息调用 `api.session.messageEvents(sessionId, messageId)`，只查询该消息事件并重建步骤（`processLoaded / processLoading` 标记缓存与加载态）；未展开不查询事件。
- 会话轨迹分页 `api.session.conversationMessages` / `getConversationMessages` 只返回消息正文（`SessionMessagePage` 不含 `events`）；`SessionConversationPanel` 展开消息时再按消息加载事件，轮询只刷新正文与已展开消息的事件。
- 内部聚合只取必要列：`buildHistory` 只选历史重建字段；指标聚合只选 `event_type / status / duration_ms / token_data`，上下文单独取最近一次成功模型事件，禁止在聚合查询中读取整会话 `llm_data / tool_data`。
- 事件步骤非必要不查询：聊天区与会话轨迹都不得在进入会话时一次性拉取事件正文。

### 2.6 步骤模型与三块渲染区

#### 2.6.1 步骤聚合规则

- 全局模型：`chat/shared/step.ts`（`Step / StepItem / StepKind / StepStatus / StepTelemetry`）。
- 构建：`chat/renderer/utils/turnSteps.ts#buildMessageSteps(message, events)`。
- 展示注册表：`chat/renderer/config/stepView.ts`（标题 / 图标 / 参数摘要 / MCP 展示名）。
- `model` 事件：建立步骤，写入状态 / 时间 / 耗时 / `telemetry`；从 `llm_data.response` 派生思考（未脱敏 thinking）与正文（text）；没有 thinking / text 时步骤只保留工具子项。
- `tool` 事件：按 `step_no` 挂到同一步骤；工具失败或中止提升步骤状态；工具展示名 / 来源 / 参数摘要由 `stepView` 统一给出；知识库检索为 `ragSearch` 类型（`toolSource=rag`），附着首个模型步骤。
- 动作式工具步骤类型：`resolveToolStepKind(source, toolName, args)` 按 `args.action` 推导（`browser / browser_read / browser_interact` 映射到原有 `browser*` 步骤类型），调用方（`turnSteps` / `useToolView`）必须传入 `args`，保证聊天与观测显示具体动作标题。
- `notice / retry`：附着到当前最大步骤，不单独计步；中止提示状态 `aborted`，重试提示状态 `success`。
- `error`：写入 `max(step_no) + 1`，作为末尾合成步骤；步骤状态 `error / aborted`。
- 步骤内事件按 `startedAt` 稳定排序，同一时间保持构建顺序；不得依赖事件自增 id 表达时序。
- 无事件但有 `message.content` 时兜底为 1 个 answer 步骤，时间取 `message.startedAt / endedAt`。

#### 2.6.2 会话过程区（聊天 Event 区）

- 数据：`messageMapping.ts` 进入会话用 `mapConversation` / `mapAssistantBody` 只映射最终正文（`processLoaded=false`），展开过程后由 `mapAssistantEvents` 把 `Step[]` 拍平为 `MessagePart[]`；聊天区不渲染步骤标题，只按顺序展示思考 / 过程正文 / 工具。
- 展示：思考与工具折叠，共用一个展开槽位；过程正文为 `processOnly` 文本；最终正文常驻。
- 终态：`error` 与中止类 `notice` 不在聊天过程区展示，由正文区展示 `record.content / record.error`，避免重复。
- 摘要行：生成中始终平铺；完成后默认折叠为「已完成 / 已失败 / 已中断 / 已截断 + 耗时」；有过程时可展开。
- 分隔线：展开时放在最后一段过程之后、最终正文之前。
- 折叠内容使用 `v-if`，不得用 `v-show` 让长思考 / 大工具结果常驻 DOM。
- 实时流：`stream.ts` 按会话维护 80ms 节流缓冲，直接写入该会话的消息数组；`tool_start` 先把此前正文标记 `processOnly` 再插入工具；`tool_end` 按 `toolCallId` 回填；`notice` 以 `processOnly` 追加；`error / done` 落定缓冲并清理 pending。

#### 2.6.3 会话正文区

- 最终正文只取 `record.content`，不拼接事件正文。
- `messageMapping` 对最后一条 `answer` 与 `record.content` 同源时跳过，避免重复；`error / aborted` 轮次保留失败尝试正文。
- `refreshContent()` 只拼接非 `processOnly` 文本；复制、会话列表预览、轨迹消息摘要都只看该内容。
- `error / truncated`：标记最后正文为错误；无正文时用 `record.error` 补终态错误文本；`aborted` 且无任何片段时补终止备注。
- 失败 / 中止提示的唯一最终展示来源是 `record.content / record.error`；事件中的 `error` / 中止 `notice` 只供会话观测。

#### 2.6.4 会话轨迹区

- 数据：`SessionConversationPanel.vue` 复用 `buildMessageSteps`，构建「消息 → 步骤 → 事件」树；不得另写事件解析。
- 步骤 = 一次模型请求 + 工具；选中步骤右侧展示模型请求信息（`telemetry`：模型 / 请求 / 响应 / Token / 上下文），事件详情不再重复展示。
- 即使步骤只有工具子项（模型响应只返回 `toolCall`），点击步骤也能看到该次模型请求信息。
- 交互：点击整行只更新右侧详情；展开 / 折叠只由左侧箭头负责。
- 事件详情：状态、耗时、参数、结果、details；工具标题复用 `stepDetail()` 显示参数摘要。
- 消息详情：状态、`startedAt / endedAt`、最终正文、错误；耗时为 `endedAt - startedAt`。
- 分页按消息 ID 正序；分页只取消息正文，助手消息展开时再异步加载该消息事件；轮询只刷新当前页正文与已展开消息事件，折叠消息不查事件，展开态与选中态按 key 恢复。
- `request / response / Token / 上下文` 只在会话观测展示，聊天区不展示。

### 2.7 最近会话 key 与面板 LRU（硬）

- 最近会话 key 只在对话页内维护，不持久化；页面卸载即释放挂载与消息缓存，重新进入按库重读。
- 粒度是**会话面板整体**：`ChatRegion`（消息区）+ `ToolPanelLayout`（工具面板）同生共死；不拆成两套 LRU。
- `chat/renderer/pages/index.vue` 按 `useRecentSessions` 的 key 列表渲染最近会话面板（`v-show` 切显隐），当前会话移到队首，超出上限从队尾淘汰。
- 每个面板只绑定固定会话：`ChatRegion` 接收 `sessionId / sessionKey / active / projectRoot`，不得再从全局 `currentId` 推断自己的消息。
- 消息按会话存于 `chat/renderer/store`（`messagesOf / setMessages / releaseMessages`）；流式状态机直接写入对应会话数组，后台会话继续累积。
- 淘汰或页面卸载时：未生成中的会话释放消息缓存；正在生成 / 排队 / 等待交互的会话保留运行时，结束或重新挂载后再回收。
- 只有激活面板运行输入框、人机交互、会话搜索、自动吸底、轮次轨测量与秒级计时；隐藏面板只保留已加载的展示内容。
- 工具面板子工具首次打开后保持挂载（`v-show`）；工具面板未展开时不挂载具体工具，隐藏面板不刷新 Git / 文件 / 浏览器锚点 / 观测轮询。
- 多个面板可能监听同一项目：`DirectoryWatcher` 与 Git 项目监听必须引用计数，最后一个面板释放时才真正关闭。
- LRU 不等于长历史优化：首次打开长会话仍是全量渲染，需要时单独做分页 / 虚拟滚动。

### 2.8 数据与级联（硬）

- `schema.ts` / `ddl.ts` 成对同步，`src/main/db.ts` 聚合；只面向全新安装，不做旧库迁移。
- SQLite 存储优化：启用 `auto_vacuum = INCREMENTAL`（已有库打开时若模式不是 INCREMENTAL 需执行一次 `VACUUM` 生效）、`journal_mode = WAL`、`journal_size_limit = 32MB`；启动与删除会话后，数据库主文件超过 256MB 时按 `freelist_count` 执行增量回收（`common/main/db#reclaimDatabaseSpaceIfNeeded`）。
- SQLite 无外键级联：删除父记录由所属 service 手动级联并清理运行时。
- 会话双绑定：`project_id / agent_id` 创建后不可改；能力只存 `desk_agent`。
- 长期记忆独立存储：`desk_memory` 按项目一条；项目名实时从项目域读取；`desk_setting.memoryEnabled` 为全局开关。
- 定时会话标记只由主进程写：`trigger_type / schedule_task_id` 仅在调度创建实例时设置。
- 跨模块禁止读 `main/schema`；跨域统计 / 级联调所属域 `main/index.ts` 导出 service。

### 2.9 调度（硬）

- 至多一次 + 阻塞策略：同一任务串行；复用会话按 `session_block_policy` 处理；每次触发写 `desk_scheduled_log`，`(task_id, slot_at)` 唯一。
- 运行态不落库：运行标记 / 开始时刻 / 待强制请求只在 `schedule/main/runState.ts`；`last_*` 只写真实结果（运行开始时重置为 `idle`）。
- 状态词表：任务结果为 `idle | success | failed | skipped`（`idle` 表示尚未运行）；运行日志为 `running | success | skipped | failed`；两边统一使用 `skipped`。
- 巡检唯一兜底：单链 `setTimeout` + 10s 看护，异常续排、链丢失自愈；间隔取 `scheduleWatchdogInterval`（30~600s，默认 60）；超时取 `timeout_minutes`。
- 调度器固定 croner：每任务一个 `Cron`，统一在 `schedule/main/taskJob.ts` 的 Map；表达式走 `schedule/shared/rule.ts#toCronerExpression`。
- 轮次统一 `turn-start`：手动与定时共用；渲染层以 `streamingIds` 去重，外部轮次补建消息并接入同一流。
- 无人值守在主进程结算：`harness/main/runtime/interactionPolicy.ts#resolveUnattendedInteraction`，审批 `declined`、提问 `autonomous`。

### 2.10 Bot 任务与同步消息（硬）

#### 2.10.1 归属与表

- 归属：Bot 只在 `modules/bot`，不新增 Harness 组件；`shared/tools.ts` 唯一维护原生工具名 / 描述 / JSON Schema，`turn.ts` 负责对话与工具调用循环分发（各工具独立处理），`projectSession.ts` 唯一负责绑定项目会话解析（复用 / 创建）、归属校验与正文读取，`delegation.ts` 只做委派编排，`supervisor.ts` 负责巡检推进，`taskService.ts` 唯一读写任务表。
- 表：
  - `desk_bot`：全局单行，存身份 / 指令 / 记忆 / 模型 / 巡检间隔 / 项目绑定。
  - `desk_bot_message`：`user | bot | notice`；`event_json` 存操作事件；`notice` 只用于系统级错误。
  - `desk_bot_task`：`plan_json / progress_json / status / timeout_minutes / progress_fail_count / replan_count`；当前步骤、百分比、摘要由 DTO 派生，不落库。

#### 2.10.2 操作事件与消息规则

- 操作事件：`BOT_EVENT` 单一定义，禁止散落字符串；只保留 `chat.reply / task.create / task.complete / task.summary / session.create / session.send`。
  - 对话消息：`chat.reply`；创建任务追加 `task.create`（正文不足或省略时由 `buildTaskIntro` 按工作看板任务详情结构兜底）；任务完成汇总正文经 `messageService#appendChatReply` 一条消息携带 `chat.reply + task.complete + task.summary`。
  - 任务进度变化只刷新固定任务卡，不生成任何独立同步消息 / 事件卡；项目会话操作保留 `session.create / session.send` 消息。
  - `event_json` 每项固定 `{ seq, eventType, eventValue, at }`；`eventValue` 只存定位信息（`taskId / sessionId` 等 JSON），禁止复制任务全文；解析统一走 `parseBotEventValue`。
- 消息规则：
  - 发送任务：Bot 正文完整介绍任务（任务名称、目标、验收标准、有序步骤及每步项目 / 目标 / 验收，参考工作看板任务详情），并调用原生 `create_task` 工具；不得只发简短占位正文。
  - 原生工具调用：`shared/tools.ts#BOT_TOOL_DEFINITIONS` 声明 `create_task / task_command / session_create / session_send / session_read`，Worker 经 Pi `tools` 下发并回传 `toolCalls`（含 `argumentsError`）；`turn.ts` 在主进程按工具名分发执行，工具结果以 `tool` 消息回填模型继续同一轮回答，单轮工具循环上限 `BOT_CHAT_MAX_TOOL_ROUNDS=5`；不再使用 `bot-action` 文本代码块与漏块修复调用。
  - 对话中间态：流式 `text_delta` 实时推送；工具调用 / 工具结果不展示、不落 Bot 历史，只把最终正文与操作事件写入消息。
  - 任务进度：固定任务卡实时更新步骤、百分比、当前步骤与状态，中间不追加对话消息 / 事件卡；`appendNotice` 仅用于系统级错误、阻塞提示与工具失败。
  - 任务完成：`summarizeTask` 推送一条 Markdown 正文汇总完整执行结果（模型失败回退步骤摘要），同时固定任务卡缓慢闪烁 5s 后移除。
  - 任务创建可靠性：Bot 对话模型输出上限 6000 tokens（超时 180s），Prompt 明确要求完整任务介绍正文与 `create_task` 工具调用缺一不可，同时保留 `buildTaskIntro` 正文兜底；工具轮数到达上限时停止继续执行并保留已有正文或提示 `bot.error.toolRoundLimit`。
  - 普通对话回复走 Markdown；不得把 Bot 动作折叠后再另发独立卡片，形成两套链路。

#### 2.10.3 推进规则

- 巡检是主进程事件循环里的单链 `setTimeout` 状态机（`supervisor.ts`），不是独立线程：间隔取 `inspectionIntervalSeconds`（默认 10s，范围 5~600s），每轮最多同时推进 `BOT_MAX_CONCURRENT_TASKS=5` 个任务并用 `inFlight` 去重，支持多任务并行执行与多任务卡并行展示；配置保存后 `resyncBotSupervisor` 立即重排；另有 `BOT_INSPECTION_GUARD=10s` 看护定时器，超过「间隔 + 30s」未巡检时补跑一次。
- 空巡检（无 `pending / running` 任务）只更新 `lastRunAt`、执行一次 `listRunnableTasks` 查询并重排下一轮，不调模型、不读写会话；Bot 关闭时 `schedule()` 不排链（`nextRunAt=0`），仅看护定时器发现未启用后直接返回，不得忙等或轮询会话。
- 单任务一次只推进一步：未规划 → `planTask` 落计划；当前步骤 pending → `delegateStep`；running 且 `isTurnRunning` → 等待；子会话空闲 → 读取该会话最后一条 assistant 正文调 `reviewStep`。通过结算并 `notifyTask` 刷新固定卡片；最后一步进入完成流程；重试复用同 `sessionId`（步骤尝试上限 3，项目 / Agent 变更或会话缺失才新建）；replan / 连续处理失败均上限 20；`timeoutMinutes` 超时直接失败并刷新卡片。
- 会话状态感知：Harness `onSessionStatusChange` 在 `setSessionStatus` 后通知主进程订阅者；Bot 巡检启动时订阅、停止时取消。状态变化按 `sessionId` 定位到运行中任务步骤：`waiting-confirm` 只提示一次（`bot.notice.sessionBlocked`）并刷新任务，`running` 刷新任务，`completed / failed / aborted` 刷新任务并 `deferTaskInspect` 触发验收；Bot 会话 `triggerType='bot'` 固定 `autonomous`，审批 / 提问由主进程无人值守结算，不把阻塞留给用户。
- 及时推进：`delegateStep` 的 `runTurn` Promise 落定（`finally`）立即 `runBotTaskNow(taskId)`；规划完成、步骤通过（未完成）、步骤重试、重规划后经 `deferTaskInspect`（`setTimeout 0`，让出 `inFlight` 清理窗口）立即推进下一步；巡检保留作重启恢复 / 超时 / 失败兜底。
- 任务会话复用：单任务针对同一项目只维护一个会话，避免会话数随任务步骤激增；统一经 `projectSession.ts#resolveTaskSession` 解析（当前步骤会话优先，其次同任务历史步骤会话，要求会话存在且项目 / Agent 与绑定一致，缺失或绑定变更才新建），`delegation.ts` 不重复实现创建校验；任务级重试重置进度后重新执行。
- 委派提示词完整输入：任务标题 / 目标 / 验收、当前步骤标题 / 目标 / 验收与进度、历史步骤进展、上次反馈以及会话复用说明一次性下发，保障复用会话时信息完整传递。
- 委派 / 重试 / 进展 / 重规划 / 失败 / 超时 / 取消都只做 `notifyTask` 更新固定卡片，不写同步消息、不发事件卡；任务命令（cancel / retry）也只更新任务状态。
- 完成流程：全部步骤通过后先 `completeTask` 落终态，等待 `summarizeTask` 读各步骤子会话最后一条 assistant 正文与步骤进展生成汇总正文（模型失败或未配置时回退步骤摘要）并 `appendChatReply` 落一条 `chat.reply` 消息，随后 `notifyTask` 驱动 Dock 卡片缓慢闪烁 5s 后移除；汇总正文落库前卡片显示「正在汇总任务结果」。

#### 2.10.4 项目会话与历史隔离

- 项目会话统筹：Bot 对话上下文只通过绑定项目逐个查询会话（`listSessionsByProject`，每项目最多 20 条：`sessionId / 标题 / 状态 / 触发 / 更新时间`），禁止全量读取会话或透传非绑定项目会话；原生工具支持 `session_create`（项目必须已绑定，沿用绑定的 Agent / 模型 / 权限，`triggerType='bot'`）、`session_send`（会话必须属于绑定项目）与 `session_read`（按 `sessionId` 读取绑定项目会话正文：可见用户 / 助手消息，超 12000 字仅保留最近部分，作为工具结果回填后继续同一轮模型回答；中间动作与工具结果不展示、不落 Bot 历史）；`session_create / session_send` 执行后追加 `session.create / session.send` 同步消息，事件卡带 `sessionId` 可直接打开会话；会话创建 / 归属校验统一走 `projectSession.ts`，渲染层不直连 chat 主进程内部。
- 历史隔离：`listMessagesAfter` 与 `toChatMessages` 只放行用户消息与带 `chat.reply` 的对话回复；任务同步消息不进入模型上下文；动作执行失败经 `appendNotice` 追加后必须推送渲染层。

#### 2.10.5 渲染

- `BotMessageItem`：`chat.reply` / `task.summary` → Markdown 正文（完成汇总消息带 `chat.reply + task.complete + task.summary`）；`task.create` / `task.complete` 不在消息正文内联；仅 `session.create / session.send` 走 `BotEventCard`。
- `BotTaskCard` 从任务表实时读，随 `onChanged({ type: 'task' })` 刷新；固定展示在会话区底部 `BotTaskDock`（输入区上方、不随消息滚动、无全宽分隔线）：头部状态圆点 + 标题 + 状态胶囊 + 进度 / 步数，细进度条，当前步骤条（规划中显示动效、运行显示当前步骤与项目、终态显示结果），点击头部展开步骤时间线（步骤状态 / 项目 / 验收摘要 / 打开子会话）；多卡横向并排可滚动，按任务 id 固定排序，进度更新不跳动。
- Dock 多任务：顶部任务标签行（仅 >1 个任务时显示）支持切换查看不同任务卡，新任务创建自动选中；选中卡片单独展示，标签行与卡片均无全宽分隔线；多任务由后端并发推进（`BOT_MAX_CONCURRENT_TASKS=5`）。
- Dock 终态：任务进入终态后保留卡片并缓慢闪烁 5s（CSS `1s ease-in-out 5` + 定时器兜底）再移除；选中项移除后自动切到最新活跃任务，旧历史已完成任务不进 Dock。
- 流式隔离：`store.streaming` 只由当前对话占位消息（`streamingMessageId`）的 delta / 完成事件控制；后台任务完成汇总消息（`task.summary / task.complete`）只入消息列表，不得提前结束流式态、触发发送队列或导致 busy 卡住；`loadTasks` 按请求序号只采用最后一次结果，避免并发事件回写旧任务列表。
- 定时消失：选中卡片与任务标签的终态闪烁都以 `animationend` 结束（5s），面板卸载时清理退出定时器；选中任务移除后自动切到最新活跃任务。
- `BotEventCard` 只处理 `session.create / session.send` 项目会话操作；不再保留任务进度 / 完成 / 汇总事件渲染分支。
- 文案全部在 `bot/i18n`：事件名走 `bot.event.*`，任务 / 步骤状态复用 `bot.task.status` / `bot.task.stepStatus`，禁止硬编码中文。

## 3. Harness 运行时

### 3.1 边界与 9 组件（硬）

Agent 运行全部收敛在 `modules/harness`；`chat/main` 只落库，`schedule/main` 只触发与阻塞策略，`plugin/{agent,mcp,skill,memory}` 只存配置与数据。

- Chat / Schedule 只经 `@modules/harness` 公共出口驱动，不持有 Loop 状态。
- 配置模块禁止调用 `runTurn / abortTurn / evictAgent`、读写会话状态或决定 Loop 分支。
- 配置只落数据；装配指纹覆盖 Agent 指令、记忆、摘要、SKILL、MCP、资源权限、工具开关、模型与供应商。
- 固定 9 组件，禁止新增第 10 个业务组件。

| 组件 | main | worker | 职责 |
|---|---|---|---|
| Loop | `loop/turn.ts` | `loop/` | 一轮对话唯一入口：装配 → 执行 → 事件消费 → 结算 |
| Content | `content/{prompt,serialize}.ts` + `shared/content/history.ts` | `content/token.ts` | 提示词、历史裁剪、序列化、token 估算 |
| Session | `session/{status,summary}.ts` | `session/{runtime,summary}.ts` | 状态回写、Agent 缓存、摘要压缩 |
| Tool | — | `tool/` | 工具注册、装配、执行、沙箱 |
| Runtime | `runtime/{host,interaction,interactionPolicy}.ts` | `runtime/` | 进程托管、事件转发、交互配对、HITL、路径沙箱 |
| Model | `model/target.ts` | `model/{build,invoke}.ts` | 模型构建 / 调用；请求 trace 由 worker loop 随消息携带 |
| Memory | `memory/trigger.ts` | `memory/generate.ts` | 记忆触发与生成 |
| Mcp | `mcp/index.ts` | `mcp/` | MCP 连接生命周期与工具装配 |
| Skill | `skill/index.ts` | `skill/tool.ts` | SKILL 索引注入与 `read_skill` |

- 知识库检索不新增组件：Loop 在 `startTurn` 后经 `HarnessDataSource.retrieveKnowledge` 预执行，自身只负责拼上下文与写 `rag` 事件；解析 / 嵌入 / 检索实现属于 `plugin/knowledge`。
- Pi 模型请求超时统一 `2min`：主对话 `REQUEST_TIMEOUT_MS`、摘要 / 记忆 `timeoutMs`，并在 `worker/model/build.ts` 给 Pi API 注入默认 `timeoutMs`（调用方显式传入时以其为准）。

#### 3.1.1 重试与终止判定

- 重试循环在 `worker/loop/index.ts#runPrompt`：`agent.prompt` 抛异常或 `stopReason=error` 才计失败；连续失败上限 5（首次 + 最多 4 次重试），间隔 3s（`loop/retry.ts`）。重试以「继续」提示续写同一 Agent 上下文，已完成的工具结果不重放；本轮多模态图片仅随首次 / 原始提问重发，续写提示不重复附带。
- `failures` 是连续计数：模型正常返回（非 `error`，如 `length`）时清零；`length` 属正常截断续写，保持 `truncated`、不计失败。
- 每次失败写 `retry` 事件（`sink({type:'retry'})` → 主进程 `appendTurnNotice`），只作过程片段；达到上限写 `error` 事件与可读原因，`stopReason=error`、会话 `failed`。
- 成功 `stop` 直接 `done`；用户终止 `aborted` 追加终止备注；其余未知状态按 error 处理，不做「可重试 / 不可重试」分类。
- 用户终止：`host.abortTurn` 置 `abortRequested` → 取消交互 → `abortAgent`（worker `abortedSessions` + `agent.abort`）；Loop 每轮迭代前检查 `isSessionAborted`，终止轮次不再展示 / 落库「调用失败」，`turn` 的 finally 写 `aborted` 状态与事件。
- 会话单轮互斥：同一会话已有运行轮次时再次发送只下发 busy 提示，不落错误轮次。
- 运行时进程退出：主进程把未结算运行统一结算为 `interrupted`（应用退出）或运行时异常；`turn` 落中断备注 / 失败提示，避免调用方永久挂起。
- 消息状态归一：`aborted > error/errorMessage > length(truncated) > 有可见片段(success) / 否则 error`（`shared/messageStatus.ts`）。

#### 3.1.2 超时与兜底

| 场景 | 默认 | 位置 | 行为 |
|---|---|---|---|
| 主对话模型请求 | 2min | `loop/index.ts#REQUEST_TIMEOUT_MS` + `worker/model/build.ts` 默认注入 | 超时按请求异常进入连续重试 |
| 摘要 / 记忆补全 | 2min（worker）；主进程 IPC 3min | `worker/session/summary.ts`、`worker/memory/generate.ts`、`host.GENERATE_REQUEST_TIMEOUT` | 失败只记日志 / 保留旧摘要，不阻断对话 |
| MCP 请求 | 6min | `host.MCP_REQUEST_TIMEOUT` | 覆盖 stdio 首次下载依赖 |
| 嵌入请求 | 60s | `plugin/knowledge/main/embedding.ts#EMBED_TIMEOUT_MS` | 单批嵌入超时按失败处理，文档状态置失败 |
| 终端 / Browser 工具 | 60s / 8s（≤30s） | `worker/tool/shell.ts`、`browser/tools.ts` | 工具自身超时，不进入对话重试 |
| 流式草稿落库 | 3s | `loop/turn.ts#DRAFT_PERSIST_INTERVAL` | 长回复中途异常仍可恢复已输出内容 |
| 应用退出 | 6s 进程退出等待 | `host.disposeRuntime` | 未完成运行按 interrupted 结算 |

### 3.2 会话属性与提示词（硬）

| 属性 | 枚举 | 默认 | 约束 |
|---|---|---|---|
| `triggerType` | `manual` / `schedule` / `resume` | `manual` | `schedule` 固定自主决策 |
| `resourcePermission` | `read-only` / `workspace-write` / `full-access` | `workspace-write` | 仅可查看 / 工作区内修改 / 完全权限 |
| `collaborationMode` | `ask-user` / `autonomous` | `ask-user` | 定时固定 `autonomous`；自主决策时审批自动拒绝、提问交回模型 |
| `runMode` | `chat` / `goal` | `chat` | 目标仅预留 |
| `status` | `idle` / `running` / `waiting-confirm` / `completed` / `failed` / `aborted` | `idle` | Loop 唯一对外状态，实时落 `desk_session` |

- 属性变化只落 `desk_session`，Loop 每轮读取；启动时把遗留运行态结算 `failed`。
- 提示词统一经 `harness/main/content/prompt.ts#buildSystemPrompt(ContentSources)`，顺序：Agent 指令 → 记忆 → 摘要 → SKILL → MCP → 资源权限 → 工具约束 → 人机交互。
- `SystemPromptSources` 是提示词唯一数据源；不得把资源权限 / 工具字段移出或在 worker 另建提示词装配。
- 提示词计入装配指纹；配置变化后下一轮自动重建，配置模块不调用运行时清理。
- 知识库检索结果不是系统提示词：作为 `RunAgentInput.knowledgeContext` 只拼到首轮提问前，不进入 `buildSystemPrompt` 与装配指纹。

### 3.3 工具与沙箱（硬）

- 工具域固定：`fileTerminal / browser / skill / interaction`；除 `skill` 恒启用外，其余三类按 Agent 开关。
- 工具元信息：`group / readOnly / resourcePermissions / requiresApproval / maxOutput`；结果文本统一由注册表按 `maxOutput` 截断。
- 浏览器工具固定 3 个（能力并入 `action`，禁止再按动作拆平行工具）：`browser`（只读：`goto / reload / back / forward / tab_list / tab_select / tab_close / wait`）、`browser_read`（只读：`read / snapshot / screenshot / inspect`，按动作运行时裁剪结果上限）、`browser_interact`（写：`click / fill / type / press / hover / drag / scroll / upload / dialog`）；元素定位优先 `browser_read` 的 snapshot 返回的 ref；`wait` 使用 `wait_url`，`dialog` 使用 `dialog_action`，避免与顶层 `action` / `url` 冲突。
- 路径校验唯一闸门：`guardPath / guardPaths` → `hitl` → 主进程 → 渲染层；禁止自写路径判断。
- 权限档位：`read-only` 全局可读、禁止写 / 命令；`workspace-write` 仅项目目录与系统临时目录直接写；`full-access` 全局读写。
- 信任域：项目目录与技能库 `{dataDir}/skills` 完全信任；敏感路径即使 `full-access` 也禁写，由 `protectedPathOf` 兜底。
- 一次工具调用一次审批；多个越界目标合并一张卡片。
- 技能库整库可读、不弹审批；启用只决定提示词注入与 `read_skill` 可用。
- `bash` 只对「写入用途」路径审批：重定向目标、`cd / pushd` 作用域、写类命令（删除 / 创建 / 复制 / 就地改写 / 输出参数）的操作数；读取操作数全局放行。路径识别只防误操作，不是安全边界；禁止叠加脆弱的只读命令白名单。
- 生命周期支持超时 / `AbortSignal`；`close` 幂等；官方方案优先：`pi-mcp` / `pi-ai` / `pi-agent-core`。

### 3.4 人机交互（硬）

- 审批与 `ask_user` 内联在输入框位置（`InteractionPanel`），不用全局模态。
- 按 `sessionId` 隔离队列，只展示当前会话；切回再展示。
- `collaborationMode='autonomous'` 在推送渲染层前由主进程结算，不进入渲染层队列。
- 权限审批淡红、`ask_user` 黄色，共用卡片；`ask_user` 1~10 题，逐题发起，展示 `1/N`。
- 请求类型固定 `type: question | approval`；结果状态固定 `answered | allowed | declined | autonomous | cancelled`，禁止再用 `submitted / denied / auto`。
- 审批只覆盖写入 / 命令（`action: write | command`）；读取全局放行，不进入审批。
- 取消只走显式路径：用户终止、删除会话、运行时释放 / 退出；配置变化、摘要、记忆不取消审批。

### 3.5 Agent / 记忆 / 内置工具目录

- `desk_agent` 持有指令、`skill_ids / mcp_ids / kb_ids`、三类工具开关：`fileTerminal / browser / interaction`（落库列 `tool_file_terminal / tool_browser / tool_interaction`）；MCP / SKILL / 知识库保留数据域，执行在 Harness。
- 新建会话必须选项目与 Agent；`agent_id` 创建后不可改；运行时能力只从绑定 Agent 读取。
- 权限来源唯一：`chat/main/sessionService.ts` 只从 Agent 取能力，禁止读全局工具开关或复制到会话；Agent 缺失报 `runtime.agentMissing`。
- Agent 保存 / 记忆变更后清理绑定会话运行时，下一轮按装配指纹重新装配。
- 默认内置 Agent（`builtin=1`）与被会话引用的 Agent 禁删。
- 长期记忆入口在「扩展中心 → 长期记忆」，按项目展示已有记录；不在 Agent 页另建。
- 「扩展中心 → 内置工具」是产品能力目录，不是注册表镜像；只收录客户端自有、独立、用户可管理、不与 MCP / SKILL 重复的能力；分类固定 `fileTerminal / browser / interaction`。
- 内置工具命名与 Pi 对齐：文件与终端分组固定 4 个工具 `read / write / edit / bash`，浏览器分组固定 3 个动作式工具 `browser / browser_read / browser_interact`；工具名、目录 `name`、步骤映射与步骤类型一一同步；新增或改名前先改 `harness/worker/tool` 再同步目录与 i18n。

### 3.6 SKILL 导入（硬）

- 入口：`plugin/skill/main/import.ts#parseSkillMeta / commitSkillRoot`；`main/service.ts` 落位后登记，渲染层只展示结果。
- `SKILL.md.name` 必填，`description` 可空；禁止回退目录名 / 正文首段。
- 禁止同名：目录名由技能名归一化；已存在即失败，不追加 `-2 / -3`；非 ASCII 名称用稳定哈希。
- 一个 Zip 可包含多个技能根，`listSkillRoots` 递归识别逐项导入。
- 在线安装阈值统一在 `plugin/skill/shared/skillLimits.ts`；本地目录 / Zip 不做体积数量校验。
- 导入结果用 `SkillImportResultDialog.vue` 汇总成功 / 跳过与明细；禁止 `ElMessageBox.alert` 拼文本。

### 3.7 扩展落位

| 需求 | 落位 |
|---|---|
| Agent 配置 | `plugin/agent/main/agentService.ts` |
| 长期记忆 | `plugin/memory/main/memoryService.ts` + `harness/main/memory/trigger.ts` |
| 会话压缩 | `harness/main/session/summary.ts` + `worker/session/summary.ts`（摘要存 `desk_session.summary*`；无摘要 / 上下文 ≥80% / 摘要后 ≥20 轮压缩） |
| 上下文 / 指标 | `harness/worker/loop` + `content/token.ts` + `chat/main/metricsService.ts` |
| 步骤模型 | `chat/shared/step.ts` + `chat/renderer/utils/turnSteps.ts` + `chat/renderer/config/stepView.ts` |
| 事件生命周期 | `chat/main/eventService.ts`（只清理 `llm_data.request`，不得清理 response / tool_data；开发者模式关闭时清空历史请求体） |
| 内置工具 | `harness/worker/tool/*`（实现）+ `plugin/tool/renderer`（目录） |
| MCP / SKILL | `plugin/{mcp,skill}/worker`（适配）+ `harness/worker/{mcp,skill}`（装配） |
| 协议变更 | `harness/shared/{event,protocol}.ts` → `worker/entry` → `worker/loop` → `main/runtime/host` |

### 3.8 知识库（RAG）（硬）

- **归属**：知识库 / 文档 / 分块、文件解析、嵌入调用与检索实现全部在 `plugin/knowledge`；Harness 只经 `HarnessDataSource.retrieveKnowledge(baseIds, query)` 调用，不读知识库表、不实现向量算法；不新增第 10 个组件。
- **存储**：`desk_knowledge_base`（嵌入供应商 / 模型、分片与检索参数）、`desk_knowledge_doc`（名称不含扩展名、解析正文、状态 0/1/2）、`desk_knowledge_chunk`（正文 + Float32 BLOB + 维度）；原文件落 `<dataDir>/knowledge/{baseId}/{docId}.{ext}`，上传临时文件落 `.tmp/`。
- **参数**：常量统一在 `plugin/knowledge/shared/contracts.ts`；默认分片 500 / 重叠 50 / TopK 5，范围 100~2000 / 0~499（且小于分片）/ 1~20；单文件 ≤20MB、正文 ≤2M 字符、注入上下文 ≤8000 字符、单条命中展示 ≤4000 字符。
- **上传**：只走主进程系统对话框；先复制到临时目录解析，入库后移动到知识库目录；移动失败回滚文档记录。批量上传单文件失败不阻断其它文件，结果汇总 `docs / failed`。
- **向量化**：按分片批量调用 OpenAI 兼容 `/embeddings`（每批 16、超时 60s）；成功覆盖写入分块并记 `chunkCount / status=vectorized`，失败清空分块并记 `failed`。嵌入模型或分片参数变化时清空旧向量并把全库文档重置为未处理；TopK 变化只影响检索。
- **检索**：按库取 TopK、余弦相似度排序后全局合并并限制注入正文总量；单库失败返回 `degraded`，不影响其它库。向量检测 `search` 只查单库并要求成功，失败直接报可读错误。
- **运行时注入**：每轮 `startTurn` 后、运行时下发前检索 Agent 的 `kbIds`；命中片段格式化后拼到首轮提问前（重试续写不重复注入），不进入系统提示词与装配指纹；检索过程写 `rag` 工具事件与降级 `notice`，聊天区展示为「查询知识库」步骤。
- **Agent 绑定**：能力只存 `desk_agent.kb_ids`（JSON 数组）；保存时过滤已删除的知识库，运行时只读绑定 Agent。
- **种子**：知识库表为空且存在 Ollama 嵌入模型时创建默认知识库；找不到模型则跳过，不阻断启动。

## 4. 界面

### 4.1 外壳与布局（硬）

- 结构：`Navbar` → `Sidebar`（`SidebarRail` + `SidebarContent`）→ `AppMain`。
- 导航单一来源 `shell/config/nav.ts`；新增板块同步 nav、SidebarRail、路由与页面。
- 顶栏：首页图标 + 软件名（`appName` 优先）+ 板块图标 / 标题；交互控件 `no-drag`；标题不重复侧栏操作。
- 图标栏每个入口只按自身路径高亮；禁止多个入口共用一个 `active` 布尔。
- 外壳不承载域逻辑与启动逻辑；域逻辑下沉模块，启动编排在 `useAppBootstrap.ts`。
- 跨「子菜单 ↔ 页面」选中态放所属域 store，不塞进 `layout`；设置子菜单顺序固定为「常规 → 个性化 → 关于 →（分组线）供应商 → 运行设置」，默认定位「常规」。

### 4.2 尺寸与交互复用（硬）

- JS 尺寸只取 `common/renderer/config/layout.ts#LAYOUT`，CSS 取 `styles/tokens.scss`；禁止魔法数。
- 基线：顶栏 38、面板标题 36、图标栏 44；子菜单 240/150；工具面板 50%/150；文件树 240/150；会话区最小 400；窗口最小 900。
- 上限只在 `layout.ts` 推导；子菜单与工具面板都需为会话区保留 400px；面板宽度 0 = 按视口比例，正数 = 自定义像素。
- 面板拖拽复用 `usePanelResize` + `PanelResizer`；折叠复用 `CollapseShell` + `useCollapseAnimation`。
- 页面标题区按内容自适应（标题 20px + 说明 16px + 间距）；`PageHeading` 分隔线与正文 28px 对齐。
- 笔记目录树默认 240 / 最小 150；工具栏 < 880px 时低频动作收进「更多」。
- 标题复用 `PageHeading`；工具条复用 `.desk-toolbar*`；顶栏按钮复用 `NavbarIconButton`；编辑器主题复用 `EditorThemeMenu`；空状态统一复用 `DeskEmpty`（`description / tip / size` + 默认插槽放操作），禁止各页面散落 `el-empty`。
- 面板标题栏一行承载「标题 + 操作」，禁止在标题栏下再叠一条只放同组按钮的工具条；操作区 `flex: 1` 并允许换行。
- 工具面板 Tab 固定：文件 → Git → 终端 → 浏览器 →（开发者模式）会话观测；关闭回退文件。
- 工具面板按会话常驻：每个最近会话一个实例，子工具首次打开后 `v-show` 保留；隐藏面板不刷新 Git / 文件 / 浏览器锚点 / 观测轮询。
- 弹层 `append-to-body` 并处理拖拽区；日期 / 时间统一 `el-date-picker`。
- 紧凑面板 Element Plus 控件对齐 28px / 6px / `--desk-font-xs`；teleport 弹层用 `popper-class` + `:global()` 限定。
- 主按钮「浅品牌底 + 明确边框 + 品牌深色文字」；禁止实色 `--desk-primary` 铺满。
- 圆角 / 字号 / 等宽字体 / 动效 / 控件高度统一引用 `tokens.scss` 的 `--desk-radius-* / --desk-font-* / --desk-motion-* / --desk-control-*`，禁止散落魔法数；长文本 tooltip 复用 `.desk-text-popper`（浅色卡片）。
- 配色分层 `surface-chrome` > `surface-panel` > `surface-content`；仅「子菜单 ↔ 正文」保留 1px 边框。
- `STORAGE_VERSION` 仅结构不兼容时升级；默认值调整优先字段级归一化。
- localStorage 键统一由 `common/renderer/config/storageKeys.ts` 定义，格式 `desk:{domain}:{key}`；会话级前缀后接会话 key，禁止在业务文件散落字面量。

### 4.3 应用中心

- 注册表 `appCenter/shared/registry.ts`；安装 / 启用 / 配置走 `desk_app_setting`；安装即默认启用，卸载后重装同样默认启用。
- 我的应用与市场共用卡片与 `useAppActions.ts`；差异只在数据范围。
- 卡片固定：左下启用开关 + 打开，右下设置 + 安装 / 卸载；一卡最多一个主按钮，卸载用次级危险样式。
- 子应用统一 `appCenter/apps/{appId}`，路由 `/apps/{appId}`，只经各自 `index.ts`；现有 `note`（笔记）与 `toolbox`（工具箱），`official-account` 为建设中状态。
- 应用设置面板：appCenter 注册表 + `shell/appSettings.ts` 按 `appId` 登记；禁止反向依赖。
- 笔记复用 `DirectoryWatcher`（非递归 + 50ms 去抖）；页面负责 `bindWatcher/unbindWatcher`，退出 `dispose`。
- 笔记工具栏左右两段；宽度不足才出现「更多」；文章目录右侧可关闭，帮助为弹窗。

### 4.4 会话观测

- 入口：右侧工具面板「会话观测」，仅开发者模式展示；数据始终可用，隐藏只停止轮询。
- 内层固定 2 Tab：**会话信息**、**会话轨迹**。
- 会话信息：设置 / 统计 / Token / 上下文 / 摘要；统计与 Token 直接读 `chat.sessionMetrics / tokenUsage / contextUsage`，摘要走 `desk:observation:summary`，支持手动编辑摘要。
- 会话轨迹：
  - 左侧消息 → 步骤 → 事件树；右侧选中节点详情。
  - 事件按步骤分组；步骤 = 一次模型请求 + 工具；点击整行只更新右侧详情，左侧箭头负责展开 / 折叠；步骤详情展示模型请求信息，事件详情只展示自身内容，避免重复。
  - 右上展示模型 / 上下文 / 请求 / 响应 / Token；工具事件展示参数 / 结果 / details。
  - 数据走 `api.session.conversationMessages`，按消息 ID 正序分页（每页 20 条，从第 1 页开始），分页只取消息正文；当前页每 3s 刷新正文。
  - 助手消息展开时按消息调用 `api.session.messageEvents` 异步加载事件；轮询只刷新已展开消息的事件，折叠消息不查事件。
  - 复用 `buildMessageSteps` 与 `stepView`，禁止在观测层另写事件解析。
- 不存在独立 `desk_llm_trace` 表，也不再维护「模型通讯」独立 Tab。

### 4.5 会话文件卡片

- 卡片结构固定：类型徽标 + 文件名 + 文字入口；`FileCard`（输入框 / 用户消息）另有体积与移除，助手正文卡片为预览 / 下载两个下划线文字入口；文件名超长省略，悬停展示完整路径。
- 输入框待发送卡片与用户消息卡片使用 `FileCard`；助手正文中的工作区文件链接由 `MarkdownBlock` 渲染为同等视觉的卡片。
- 两处卡片高度保持一致（当前徽标 22px + 上下内边距 3px）；CSS 各域独立维护，只有数值一致，不抽公共样式文件。
- 输入框卡片可移除，移除即回收 tmp 副本；重复选择同名且同体积文件时提示并回收新副本（上传规则见 2.4）。
- 助手交付文件约定项目相对路径的 `[文件名](相对路径)` 或 `![描述](相对路径)`；提示词段落 `harness.prompt.fileDelivery` 仅在存在工具（内置 / 技能 / MCP）时下发，渲染层不解析裸文本路径。图片 / 音视频 / 独立媒体链接与 raw HTML（`img` 的 `src`、`video/audio/source/track`、`a[href]`）都按项目根解析为 `desk-file://`，本地链接点击走系统默认应用打开。
- 卡片本身不可点击、无手型；预览文字入口走系统默认应用打开，下载文字入口走系统「另存为」，主进程校验源路径属于已登记本地根目录；取消返回空串，不提示错误。
- 不做拖拽上传、Office 在线预览与界面内联多模态图片；图片多模态只在模型输入侧按标签直传（见 2.4）。

### 4.6 知识库页面

- 入口：扩展中心 → 知识库（`/plugin/knowledge`），与 MCP / SKILL / 内置工具 / 长期记忆同级；列表与文档管理通过 `query.baseId` 切换，不新增路由。
- 列表：名称 / 描述 / 嵌入模型 / 文档数 / 更新时间；搜索为前端过滤并重置分页；抽屉统一 720px，表单含嵌入模型与分片参数。
- 文档管理：返回列表、查看目录、上传文档、全部向量化、向量检测；表格展示名称（不含扩展名）/ 类型 / 状态 / 分片数 / 更新时间。
- 文档编辑抽屉：名称 + Markdown 正文；正文变化时主进程清空旧向量并回到未处理；向量检测仅对当前知识库执行，命中展示文档 / 分片 / 相似度 / 内容。
- 文档名称统一不含扩展名，下载时由 `fileType` 补回；页面不再二次剥后缀。

### 4.7 Bot 会话界面

- 入口：`/bot/chat`、`/bot/tasks`、`/bot/config`；导航与文案走 `shell/config/nav.ts` + `bot/i18n`。
- 会话页：参考普通会话的消息宽度、导航刻度与输入区；只保留 Bot 对话能力（模型切换、推理强度、发送队列、停止）。
- 三阶段交互（发送任务 / 任务进度 / 任务完成）的消息与任务卡行为见 2.10.2 / 2.10.3。
- 消息区：`chat.reply` / 任务汇总正文渲染 Markdown；`task.create` 与任务生命周期事件不生成消息卡；项目会话操作渲染 `BotEventCard`。
- 任务主卡：固定在会话区底部 Dock（输入区上方，无分隔线），多任务时顶部标签行切换查看，新任务创建自动选中；选中卡片折叠态展示标题 / 状态 / 进度 / 当前步骤，展开态展示步骤时间线与验收摘要，带「打开子会话」；终态缓慢闪烁 5s 消失，选中项移除后自动切换到最新活跃任务（渲染细节见 2.10.5）。
- 事件卡：仅项目会话操作卡（`session.create / session.send`）；不新增任务进度事件卡或平行卡片组件。
- 工作台：按状态查看任务与步骤进展，详情抽屉只读；配置页负责身份 / 记忆 / 模型 / 巡检间隔 / 项目绑定。
- 视觉：复用 `--desk-*` 令牌与紧凑面板密度；事件卡与任务卡圆角 / 边框一致，不引入独立配色体系。

## 5. 代码规范

### 5.1 规模与拆分（软）

| 对象 | 阈值 |
|---|---|
| 普通函数 | ≤100 行（硬告警 300）；参数 ≤5；嵌套 ≤4；认知复杂度 ≤20 |
| 聚合函数 / Store | ≤400 行 |
| Vue 组件 / 页面 SFC / 单文件 TS | ≤1500 行 |
| service | ≤1500 行、导出方法 ≤25 |

超限先按职责判据拆分：独立变更理由 / 独立复用 / 独立状态 / 可独立测试 / 边界清晰。任一项不成立不拆；为压行数而拆按过度设计处理。

### 5.2 其他（软）

- 早返回；边界禁止 `any`，强制转换需紧邻注释。
- 组件 PascalCase；样式 scoped；全局选择器必须写明影响面并验证。
- 别名优先 `@modules/*` / `@renderer/*`；禁止 3 层以上 `../`。
- Agent 工具描述只保留「做什么 + 默认行为 + 关键限制」。

### 5.3 反例

- 配置模块直连 MCP / 实现协议 → 配置与运行时耦合。
- 失败轮次写缺字段消息 → 下一轮 `message.content is not iterable`。
- 全局 `:has(.el-overlay)` → 顶栏拖拽失效；遮罩未限定位 → 抽屉关闭按钮被吞。
- 只做程序化点击测试 → 漏掉真实窗口拖拽区。
- 保留旧字段 / 双读双写 / 迁移分支 → 兼容债长期化。
- 单一调用方拆文件、纯 re-export、单行 wrapper → 碎片化。
- 同一事件解析 / 工具文案 / 归一逻辑多处实现 → 改一处漏一处。
- 多个图标入口共用 `active` → 多个图标同时高亮。
- 原生 `datetime-local` / Element Plus 默认尺寸控件混入紧凑面板 → 样式脱节。
- 实色 `--desk-primary` 铺满主按钮 → 与全局主按钮不一致。

## 6. 开发流程

1. 需求确认：模块命名、字段与校验、系统能力、页面形态、改动与验证范围。
2. 落盘：`xxl-ai-spec/{yyyyMMdd}-{module}/方案.md`（需求 / 数据库 / 主进程 / 渲染 / 验证）。
3. 数据：同步 `main/schema.ts` + `main/ddl.ts`，`src/main/db.ts` 聚合。
4. 主进程：`main/*` + `shared/*` + `preload/index.ts`；需要运行时再加 `worker`。
5. 渲染：store + 页面/组件 + 路由 + 文案。
6. 验证：设计原则 → 结构 / 契约 / 渲染 / 运行时；`type-check` → `build` → 端到端；清理测试数据。

### 6.1 命令

| 命令 | 用途 |
|---|---|
| `npm run dev` | Electron 三进程开发热更 |
| `npm run type-check` | `tsc`（node）+ `vue-tsc`（web） |
| `npm run build` | 类型检查 + 三进程构建 |
| `npm run build:mac` | 补齐 macOS arm64 目标原生依赖 + 构建 + 打 dmg / zip |
| `npm run build:win` | 补齐 Windows x64 目标原生依赖 + 构建 + 打 NSIS（Mac 上可直接交叉打包） |
| `npm run pack` | 类型检查 + 三进程构建 + 生成未打包目录（`electron-builder --dir`） |

必须手工验证：窗口拖拽 / 面板缩放、`append-to-body` 弹层与关闭按钮、i18n 缺 key、开发者模式会话观测、应用图标栏启用 / 停用。

### 6.2 打包与原生依赖（硬）

打包相关收口在 `xxl-ai-desk/electron-builder.yml`、`scripts/postinstall.cjs`、`scripts/install-target-deps.cjs`：

- `postinstall.cjs`：`npm install` 后执行 `install-electron` 与 `electron-builder install-app-deps`（重建 `better-sqlite3` / `node-pty`），并修复 `node-pty` 的 `spawn-helper` 可执行权限；Windows 通过 `cmd.exe /d /s /c` 执行 `.cmd`（禁止 `shell:true` + args，避免 Node 弃用告警）；不承担跨平台补包。
- 单包多平台 prebuild 依赖（`better-sqlite3` / `node-pty`）：`electron-builder.yml` 各平台 `files` 排除非目标平台 `prebuilds` 及构建期产物（`deps / src / build`）；新增同类依赖须同步 win / mac / linux 三处排除规则。
- 按平台拆包的原生依赖（NAPI-RS，如 `@firecrawl/anydoc-*`）：npm 按本机 os/cpu 只装当前平台包；跨平台打包前由 `node scripts/install-target-deps.cjs <platform> <arch> [libc]` 用 `npm pack` 下载目标平台包并解压到 `node_modules`，版本从已安装依赖的 `optionalDependencies` 读取、不改 `package.json` / lock、不触发 `postinstall`、同版本且入口文件存在时幂等跳过；禁止在构建脚本里写 `npm install --force`，禁止塞进 `postinstall` 无条件安装；新增此类依赖须同步该脚本与三平台裁剪规则；`build:mac` / `build:win` 均先调用补包脚本。
- 可选原生包必须按需加载（如 `plugin/knowledge/main/documentParse.ts` 动态 `import('@firecrawl/anydoc')`）：禁止在主进程 / Worker 顶层静态导入，缺包时只让该功能报错，不阻断应用启动。
- 验证：Mac 打 Windows 包后确认 `app.asar` 含 `node_modules/@firecrawl/anydoc-win32-x64-msvc/anydoc.win32-x64-msvc.node`，且不混入其它平台 `@firecrawl/anydoc-*`；Windows 本机已 `npm install` 时补包脚本应输出「已存在，跳过」。

### 6.3 变更影响面

| 改动 | 同步点 |
|---|---|
| 契约字段 / 通道 | `shared/contracts` → `shared/api` → `preload` → `main/ipc` → `renderer` |
| 表结构 | `main/schema.ts` + `main/ddl.ts` + `src/main/db.ts` |
| 会话模型 / 指标 | `chat/main/{sessionService,metricsService,eventService}` + `chat/shared/{session,metrics,step}` + `renderer/{store,config,utils}` |
| 会话面板 / LRU | `chat/renderer/pages/index.vue` + `chat/renderer/composables/useRecentSessions.ts` + `chat/renderer/store/{index,ui}.ts` + `toolPanel/toolPanel/renderer` |
| 目录 / Git 监听 | `common/main/utils/directoryWatcher.ts` + `toolPanel/git/main/gitService.ts`（多面板共享时引用计数） |
| 本地存储键 | `common/renderer/config/storageKeys.ts` + 各 store 的 `createSessionScopedStorage` 前缀 |
| 会话附件 / 上传 | `common/shared/fileTypes.ts` → `toolPanel/file/{shared/upload,main/fsService,preload}` → `common/main/utils/attachmentContent.ts` → `chat/main/sessionService` / `harness/main/loop/turn.ts` → `chat/renderer` |
| 模型类型 / 标签 / 多模态 | `common/shared/model.ts` → `settings/provider`（编辑抽屉 / 归一 / 种子）→ `harness\|bot/worker/model/build.ts` → `harness/shared/protocol.ts` → `harness/worker/loop` |
| 文件卡片 / 下载 | `chat/renderer/components/FileCard.vue` + `MarkdownBlock` + `platform/{shared,main,preload}` |
| 跨进程协议 | `harness/shared/{event,protocol}` → `worker/entry` → `worker/loop` → `main/runtime/host` |
| 知识库 / RAG | `plugin/knowledge/{shared,main,preload,renderer}` + `main/db.ts`（DDL）+ `harness/shared/ports.ts`（retrieveKnowledge）+ `harness/main/loop/turn.ts` + `plugin/agent`（kb_ids）+ 步骤模型（`ragSearch` / `toolSource=rag`） |
| Bot 事件 / 同步消息 | `bot/shared/contracts.ts`（BOT_EVENT / BotEvent / parseBotEventValue）→ `bot/main/messageService.ts`（appendOperation / 历史过滤）→ `bot/renderer/components/BotEventCard.vue` + `bot/i18n` |
| Bot 任务推进 | `bot/main/{turn,delegation,supervisor,taskService}.ts` + `bot/renderer/components/{BotTaskCard,BotTaskDock}.vue` + `bot/renderer/store.ts` |
| 文案 | `i18n/zh` + `i18n/en` + 组合根 |
| 路由 / 导航 | `shell/router` + `shell/config/nav.ts` |
| 应用注册 | `appCenter/shared/registry.ts` + `shell/appSettings.ts` |

## 7. 校验清单

**设计原则不过，其余视为未通过。**

### 7.1 设计原则与架构

- [ ] DRY / KISS / 单一职责：无预建抽象、无重复实现、一个文件一个变更理由。
- [ ] 结构：仅 `src/modules` 两级；分组主体在同名子目录；`common` 无领域内容；无三级嵌套 / 第五分组。
- [ ] 落位：DTO / 通道 / Api 在 `shared`，实现与 IPC 在 `main`，页面与状态在 `renderer`；无预建空文件。
- [ ] 依赖：符合 §1.3；跨模块只走公共入口；组合根只装配；无循环。
- [ ] 无兼容层：无旧字段 / 旧前缀 / 旧通道 / 双读双写 / 迁移分支。
- [ ] 无碎片化：无纯 re-export（模块 `index.ts` 除外）、无单行 wrapper、无单一调用方拆文件。
- [ ] 闭环：同职责逻辑收拢到唯一归属，调用方只经公共入口。

### 7.2 数据、会话与调度

- [ ] 持久化：`getDb()` 唯一出口；`schema` / `ddl` 成对并聚合；删除手动级联并清理运行时；SQLite 启用增量回收、WAL 体积上限，启动 / 删除会话后超 256MB 自动增量回收。
- [ ] 会话模型：`desk_message` 只存用户输入 + 最终输出；事件只挂助手消息；指标 / 上下文写入 JSON；历史可由事件重建。
- [ ] 会话按需加载：进入会话只查正文；展开过程按消息异步加载事件（`messageEvents`），未展开 / 折叠消息不查事件；内部聚合不读整会话大字段。
- [ ] 指标：轮次发送即 +1；模型响应成功才计步；Token / 耗时 / 上下文按步骤更新；`lastEventId` 水位可触发重建。
- [ ] 事件生命周期：`llm_data.response` 与 `tool_data` 永久保留；`llm_data.request` 仅开发者模式开启时存储，关闭时置空并清空历史请求体。
- [ ] 契约：`desk:{domain}:{action}`、ISO、布尔归一、纯数据；`index.ts` 无未使用导出；`HistoryMessage / ProjectMessages / 供应商配置` 只在 Harness `shared` 定义，消费侧 re-export。
- [ ] 事件契约：`HostEvent` 只在 `harness/shared/event.ts` 定义，`protocol.ts` 单向 re-export；`ChatEvent = { sessionId } & (HostEvent | 生命周期事件)`，禁止反向依赖与宽接口并行维护。
- [ ] 调度：`(task_id, slot_at)` 唯一；运行态只在 `runState`；巡检兜底；`turn-start` 统一；无人值守主进程结算。

### 7.3 渲染与会话面板

- [ ] 渲染分层：最终正文只取 `record.content`；模型中间正文 / notice / retry 以 `processOnly` 过程片段展示；error 与中止类 notice 只在观测展示，正文由 `record.content / record.error` 展示；最后一条事件正文与最终正文同源时去重。
- [ ] 会话面板：LRU 粒度是「对话区 + 工具面板」整体；最近会话用 `v-show` 常驻，淘汰即卸载并按库重读；LRU key 不持久化。
- [ ] 多面板隔离：消息 / loading / streaming / 交互 / 草稿 / 待发送附件 / 滚动位置按会话；仅激活面板运行输入框、搜索、自动吸底、计时与轮询。
- [ ] 监听引用计数：`DirectoryWatcher` 与 Git 项目监听在多个会话面板间共享，最后一个释放才关闭。
- [ ] 长历史：LRU 不替代长会话渲染优化；超长历史需分页 / 虚拟滚动，禁止以“已常驻”为由跳过。
- [ ] 步骤：`buildMessageSteps` 唯一解析；步骤 = 一次模型请求 + 工具，步骤内事件按 `startedAt` 排序；思考 / 工具折叠且共用一个展开槽位；工具按 `toolCallId` 回填；最终正文常驻。
- [ ] 轨迹：消息 → 步骤 → 事件树；点击整行只更新右侧详情，箭头负责展开；步骤详情展示模型请求信息，事件详情不重复；工具-only 步骤也能查看 telemetry。

### 7.4 Harness 与交互

- [ ] 重试：连续失败 5 次、间隔 3s；正常返回（含 `length` 截断）清零；用户终止不计失败终态。
- [ ] 终止：`abortRequested` → 取消交互 → `agent.abort`；Loop 每轮检查 `isSessionAborted`；进程退出按 interrupted / 运行时异常结算。
- [ ] 超时：Bot 对话 3min（maxTokens 6000，创建任务需正文 + action 双输出）；主对话 2min；摘要 / 记忆 2~3min；MCP 6min；嵌入请求 60s；Shell 60s、Browser 8~30s；草稿 3s 落库。
- [ ] Harness：Loop 只在 `harness`；9 组件收口；Chat / Schedule 只调公共出口；提示词统一生成；能力只从绑定 Agent 读取。
- [ ] 交互：输入框内联、按会话隔离、多问题 `1/N`；定时 / Bot 固定 `autonomous`。

### 7.5 知识库与 Bot

- [ ] 知识库：表 / 文件 / 解析 / 嵌入 / 检索只在 `plugin/knowledge`；Harness 只经 `retrieveKnowledge` 端口；Agent 只存 `kb_ids`；向量配置变化清空向量并重置状态；RAG 事件 `toolSource=rag` 且附着首个步骤；上下文只拼首轮提问，不进系统提示词与指纹。
- [ ] Bot 事件：`BOT_EVENT` 只保留 `chat.reply / task.create / task.complete / task.summary / session.create / session.send`；对话消息带 `chat.reply`，创建任务追加 `task.create`（正文不足时 `buildTaskIntro` 兜底），任务完成汇总用 `chat.reply + task.complete + task.summary` 一条正文消息携带；项目会话操作为 `session.create / session.send` 并带 `sessionId`；任务进度变化不写消息、不生成事件卡；`event_value` 只存定位信息，详情读任务表；同步消息不进入模型历史（完成汇总因带 `chat.reply` 属于对话正文）。
- [ ] Bot 原生工具：`shared/tools.ts` 唯一声明工具名 / 描述 / JSON Schema（`create_task / task_command / session_create / session_send / session_read`）；Worker 以 Pi `tools` 下发并回传 `toolCalls`（含 `argumentsError`），主进程 `turn.ts` 执行并以 `tool` 消息回填模型，单轮工具循环上限 5；不保留 `bot-action` 文本代码块、漏块修复或双协议兼容。
- [ ] Bot 项目会话：对话上下文只按绑定项目查询并包含其最近会话（禁止全量会话透传）；同步历史过滤任务同步消息；`session_create / session_send / session_read` 校验项目绑定与会话归属，会话解析 / 复用 / 创建统一走 `projectSession.ts`，创建沿用绑定 Agent / 模型 / 权限且 `triggerType='bot'`；`session_read` 只回填可见正文（截断保留最近 12000 字）且中间工具过程不展示不落库。
- [ ] Bot 任务：巡检默认 10s（5~600s）、单轮最多并行 5 个任务、`inFlight` 去重、`resyncBotSupervisor` 保存后重排、10s 看护兜底；空巡检只更新状态与查询待办后重排，不调模型/不碰会话，停用时停链；订阅 `onSessionStatusChange` 感知会话 `waiting-confirm / running / completed / failed / aborted` 并刷新任务，阻塞仅提示一次且 Bot 会话固定 `autonomous`；委派会话 `runTurn` 落定、规划完成、步骤通过 / 重试 / 重规划后立即推进验收或下一步，巡检保留兜底；单任务同项目复用同一会话且委派完整携带任务目标 / 历史步骤进展 / 新步骤要求；任务进度只 `notifyTask` 更新固定卡片，不产生独立消息 / 事件卡；步骤尝试上限 3、replan / 连续失败上限 20；完成必须发一条汇总正文（失败回退步骤摘要），固定 Dock 多任务标签可切换 / 新任务自动选中、无全宽分隔线、可展开步骤时间线、终态缓慢闪烁 5s 后移除，不得在消息内联任务卡；`BotEventCard` 只保留项目会话操作；`streaming` 仅由当前对话占位消息结算，后台汇总消息不得干扰发送 / 队列；不得恢复「动作折叠 + 独立卡片」两套链路。

### 7.6 观测与界面

- [ ] 观测：2 Tab；会话信息覆盖设置 / 统计 / Token / 上下文 / 摘要；会话轨迹为消息 → 步骤 → 事件树；复用 `buildMessageSteps`；消息事件按展开异步加载；轮询仅当前 Tab 可见且折叠消息不查事件。
- [ ] 渲染：只经 `api`；`t()` + zh/en 成对；tokens / 外壳 / 列表规范复用；空状态统一 `DeskEmpty`；弹层 `append-to-body`。
- [ ] 尺寸：单源于 `layout.ts` / `tokens.scss`；跨进程常量共享；无魔法数。
- [ ] 应用中心：注册表登记；安装 / 启用 / 配置走 `desk_app_setting`；应用页隐藏子菜单、顶栏取应用名；图标栏按路径高亮。
- [ ] 控件密度：日期 / 时间 `el-date-picker`；紧凑面板控件 28px / 6px / 12px；teleport 弹层限定作用域。
- [ ] 目录监听 / 文件：复用 `DirectoryWatcher`；页面 `bindWatcher/unbindWatcher`；本地文件走 `toLocalFileUrl`，新增类型同步 CSP。
- [ ] 本地存储：键统一取 `common/renderer/config/storageKeys.ts`，格式 `desk:{domain}:{key}`；会话级前缀后接 key；结构版本仅不兼容时升级。

### 7.7 文件、模型与工具目录

- [ ] 会话文件：上传只走主进程对话框并落 `<project>/tmp`；同名不覆盖；允许类型由 `FILE_KIND_EXTENSIONS` 派生；`WorkspaceFile` 单一定义。
- [ ] 会话附件：`attachments_json` 只存元数据；模型输入由 `buildAttachmentPrompt` 单点生成，多模态模型图片直传 `image` 内容块、其余仅传工作区路径；历史按当前模型能力还原；路径 / 图片不写回消息正文；`kind` 主进程重算；IPC 前转纯对象。
- [ ] 模型元数据：类型只用 `chat / embedding / text_to_image`（默认 `chat`）；标签 `reasoning` 仅 `chat`、`multimodal` 三类均可用并按类型过滤；仅 `reasoning` 显示推理等级，仅 `multimodal` 将 Pi 模型 `input` 设为 `['text', 'image']`。
- [ ] 文件卡片：输入框 / 用户消息 / Markdown 三处高度一致；移除附件回收 tmp；重复选择提示；下载走 `api.shell.saveFile`。
- [ ] 内置工具 / 技能库：目录不混入 MCP / SKILL 内部工具；工具名与 `harness/worker/tool` 注册表一致（`read / write / edit / bash` 与 `browser / browser_read / browser_interact`）；动作式浏览器工具的步骤映射读取 `args.action`；分组 key 跨目录与 Agent 开关统一；技能库读写不触发审批；`read_skill` 只认已启用技能。

### 7.8 打包与交付

- [ ] 打包 / 原生依赖：跨平台打包经 `install-target-deps.cjs` 补齐目标平台可选原生包（版本动态、幂等、不改 lock、不触发 `postinstall`）；`electron-builder.yml` 三平台裁剪规则同步；`postinstall` 不承担跨平台补包；主进程 / Worker 对可选原生包按需 `import()`。
- [ ] 交付：`type-check`、`build` 通过；无死代码 / 调试残留 / 测试数据；依赖精确版本。

## 8. 参考实现

- Harness：`harness/main/loop/turn.ts`、`harness/main/session/status.ts`（含 `onSessionStatusChange`）、`harness/worker/loop/index.ts`、`harness/shared/{event,protocol}.ts`
- 模型与附件：`common/shared/model.ts`、`common/main/utils/attachmentContent.ts`、`settings/provider/{main/providerService.ts,renderer/components/ProviderEditDrawer.vue}`、`harness/worker/model/build.ts`
- 会话模型：`chat/main/{sessionService,metricsService,eventService}.ts`、`chat/shared/{session,metrics,step}.ts`、`chat/renderer/store/messageMapping.ts`
- 步骤 / 观测：`chat/renderer/utils/turnSteps.ts`、`chat/renderer/config/stepView.ts`、`toolPanel/observation/renderer/components/observation/SessionConversationPanel.vue`
- 存储优化：`common/main/db/index.ts#reclaimDatabaseSpaceIfNeeded`、`chat/main/eventService.ts#clearAllEventRequests`
- 会话文件：`common/shared/fileTypes.ts`、`toolPanel/file/{shared/upload,main/fsService}.ts`、`platform/main/saveFileService.ts`、`chat/renderer/components/FileCard.vue`、`common/renderer/components/MarkdownBlock/{index.vue,useMarkdown.ts}`
- 渲染：`chat/renderer/store/{index,stream}.ts`、`chat/renderer/pages/index.vue`、`chat/renderer/composables/useRecentSessions.ts`、`plugin/mcp/renderer`
- 公共能力：`common/main/utils/directoryWatcher.ts`、`common/renderer/config/storageKeys.ts`、`common/renderer/components/{CollapseShell,CodeEditor,DeskEmpty}`
- 知识库：`plugin/knowledge/{shared/contracts.ts,main/knowledgeDocService.ts,main/retrievalService.ts,main/embedding.ts,renderer/components/KnowledgeDocPanel.vue}`、`harness/main/loop/turn.ts#retrieveTurnKnowledge`
- Bot：`bot/{shared/{contracts,tools,protocol}.ts,main/{turn,delegation,supervisor,taskService,messageService,projectSession,prompt,decision}.ts,worker/{loop/chat.ts,entry.ts},preload/index.ts,renderer/{store.ts,pages/chat/index.vue,pages/tasks/index.vue,pages/config/index.vue,components/{BotMessageItem,BotTaskCard,BotTaskDock,BotEventCard}.vue}}`、`bot/i18n/{zh,en}.json`
- 打包 / 原生依赖：`xxl-ai-desk/{electron-builder.yml,package.json,scripts/postinstall.cjs,scripts/install-target-deps.cjs}`、`plugin/knowledge/main/documentParse.ts`（可选原生包动态 `import()`）
