---
name: xxl-ai-desk
description: 在 XXL-AI 本地版（xxl-ai-desk，Electron + Vue3 + Pi + SQLite/Drizzle 三进程桌面端）新增或改造模块时使用；覆盖 modules（含 common）、分层与落位、Harness 运行时、调度、会话观测、界面外壳与校验清单。
---

# XXL-AI-Desk · 本地版开发 Skill

Desk 是 **Electron + Vue3 + Pi + SQLite/Drizzle** 的三进程桌面应用；本 Skill 定义代码架构、硬约束与落位方式。仅适用于本地版，云版请加载 `xxl-ai` Skill。

## 1. 架构与模块

术语：**分组**（plugin / appCenter / toolPanel / settings）、**领域**（platform / chat / harness / schedule）、**模块**（`{domain}` 或 `{group}/{part}`）、**切片**（shared / main / preload / renderer / worker / i18n）、**壳**（分组主体 `{group}/{group}`）。

### 1.1 三进程

| 进程 | 入口 | 职责 | 边界 |
|---|---|---|---|
| Renderer | `src/renderer/src` | 界面、Pinia、模块业务 | 只经 `@modules/common/renderer/api` 访问能力，无 Node / FS / DB |
| Main | `src/main/index.ts` | 窗口、IPC / DB / i18n 装配、`desk-file` 协议 | 业务在 `modules/**/main`；`getDb()` 唯一出口在 `modules/common/main/db`；不执行 Agent 会话 |
| Worker | `modules/harness/worker/entry.ts`（utilityProcess） | 会话 Loop、模型请求、工具、MCP、技能沙箱 | 不访问 DB 与主进程内部，只经 `harness/shared/protocol.ts` |

`Renderer ──preload（DeskApi）──▶ Main ──utilityProcess──▶ Worker`

### 1.2 目录与模块地图

模块统一放在 `src/modules` 下，固定两级「分组 → 领域」；`src/main` / `src/preload` / `renderer/src` 只做入口装配。目录树只列真实存在的目录并标注职责：

```
src/
├── modules/                          # 全部模块：固定两级「分组 → 领域」
│   ├── common/
│   │   ├── shared/                   # 跨进程纯 TS：contracts / fileTypes / model / resourcePermission / providerUrl / runtimeLog / appInfo / i18n
│   │   ├── main/                     # 主进程基础设施：db(getDb) / config/paths / utils / ipc
│   │   └── renderer/                 # 渲染公共：api(window.desk) / components / composables / config / styles / types / utils / i18n
│   ├── platform/                     # 系统外壳 / 更新 / 运行时环境 / 本地文件协议
│   ├── chat/                         # 会话与消息（desk_session / desk_message）
│   ├── harness/                      # Agent 运行唯一归属（9 组件；index.ts 公共出口）
│   │   ├── shared/                   # 协议 / 端口 / 事件 / 交互 / 会话属性
│   │   ├── main/                     # loop · content · session · runtime · model · memory · mcp · skill
│   │   ├── worker/                   # loop · content · session · tool · runtime · model · memory · mcp · skill
│   │   └── i18n/                     # 领域词条
│   ├── schedule/                     # 定时任务（desk_scheduled_task / desk_scheduled_log）
│   ├── plugin/                       # 扩展中心分组
│   │   ├── plugin/                   # 分组主体（页面壳 / 公共文案）
│   │   ├── agent/                    # Agent 配置（desk_agent）
│   │   ├── mcp/                      # MCP 数据与客户端（desk_mcp，含 worker）
│   │   ├── skill/                    # SKILL 安装与数据（desk_skill）
│   │   ├── project/                  # 项目（desk_project，1:1 绑定本地目录）
│   │   ├── memory/                   # 长期记忆（desk_memory，独立记忆表与菜单）
│   │   └── tool/                     # 内置工具能力目录（只读白名单，仅 renderer）
│   ├── appCenter/                    # 应用中心分组
│   │   ├── appCenter/                # 应用配置 / 安装启用 / 市场（desk_app_setting）
│   │   └── apps/{appId}/             # 内置应用（note = 笔记）
│   ├── toolPanel/                    # 工具面板分组
│   │   ├── toolPanel/                # 分组主体（Tab / 宽度 / 宿主 / 会话级 UI 状态）
│   │   ├── file/                     # 文件树与内容
│   │   ├── git/                      # Git 变更与操作
│   │   ├── terminal/                 # 终端 PTY
│   │   ├── browser/                  # 浏览器 WebView 控制
│   │   └── observation/              # 会话观测（desk_llm_trace）
│   └── settings/                     # 系统设置分组
│       ├── settings/                 # 常规设置 / 运行时 / 个性化 / 关于（desk_setting）
│       └── provider/                 # 模型供应商（desk_provider）
├── main/                             # 主进程入口壳：index / ipc / db / i18n / window / harnessWiring
├── preload/                          # 预加载入口壳：index / deskApi 类型 / index.d.ts
└── renderer/src/
    ├── main.ts · App.vue · env.d.ts
    └── shell/                        # 应用外壳
        ├── layout/                   # Navbar / Sidebar / AppMain / PanelResizer
        ├── router/index.ts           # 路由组合根：装配各模块 pages
        ├── config/nav.ts             # 板块 / 子菜单 / 入口路径
        ├── composables/              # useAppBootstrap / useSessionLifecycle / useQuickAction
        ├── stores/layout.ts          # 左侧栏布局状态
        ├── appSettings.ts            # 应用设置面板注册表装配
        └── i18n/index.ts             # 渲染层词条组合根
```

项目根 `resources/` 存放应用级静态资源（`icon.png` 兼安装包图标与 `extraResources`），渲染层经 `@resources/*` 引用。

- `common`：被 ≥2 个领域复用且无业务规则；禁止领域 DTO / service / store / 页面 / 表结构。
- 分组主体只承载壳（页面壳、会话级 UI 状态、分组公共文案）；表、service、IPC、校验必须在子域。
- 分组主体禁止与子模块平铺（`settings/{main,renderer,provider}` 违规，应为 `settings/settings/*` + `settings/provider/*`）；禁止三级嵌套与第五个分组。
- 后文路径省略 `src/modules/` 前缀（如 `common/main/db` = `src/modules/common/main/db`）；`{module}` 泛指领域或分组子模块。
- 每个模块内部按需包含切片（上文未逐层展开）：`shared`（契约）/ `main`（权威实现）/ `preload`（DeskApi 片段）/ `renderer`（页面与状态）/ `worker`（Agent 能力）/ `i18n`（词条）；实际存在性以目录为准，禁止预建空文件与空目录。
- **`common` 收录**：跨进程契约原语（分页 / 快捷动作）、跨域纯函数与常量（appInfo / fileTypes / providerUrl / runtimeLog）、主进程基础设施（db / paths / utils / ipc）、渲染公共（api / 组件 / composables / 布局常量 / 令牌 / 公共 i18n）；禁止领域 DTO、service、store、页面、表结构、默认值 / 校验 / 状态机。
- **判定顺序**：单域使用 → 归属模块；≥2 域且无规则 → `common`；跨进程但单域 → 该域 `shared`；出现第二份实现 → 先定唯一归属；不确定 → 先按领域归属。

### 1.2.1 单模块组成（标准业务模块）

以 `plugin/project` 为例；按需裁剪（无表省 `schema/ddl`，无页面省 `renderer`，无词条省 `i18n`），禁止预建空文件与空目录：

```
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

### 1.3 分层与依赖（硬约束）

| 层 | 职责 | 允许依赖 | 禁止 |
|---|---|---|---|
| `common/shared` | 跨进程契约原语、纯函数与常量 | 纯 TS / 常量 / 契约原语 | Node / Electron / Vue / DOM / `@modules/*` |
| `common/main` | 主进程基础设施：db / paths / utils / ipc | `common/shared` · Node / Electron 基础设施 | `common/renderer` · `@modules/*` |
| `common/renderer` | 渲染公共：api / 组件 / composables / 样式 | `common/shared` · Vue / DOM | `common/main` · `@modules/*` |
| `*/shared` | 本域 DTO / 通道 / Api 类型 | `common/shared` | 进程实现、Vue、Node、其它模块内部文件 |
| `*/main` | 本域权威实现：service / schema / ddl / ipc / runtime | `common/{shared,main}` · 本模块 `shared/main` · 其它模块 `shared/main` 公共面 | `renderer` · `common/renderer` · 其它模块内部文件 |
| `*/preload` | 本域 DeskApi 片段（invoke 白名单） | `common/shared` · 本模块 `shared` | 业务逻辑、任意 Node 能力 |
| `*/worker` | Agent 工具 / 客户端（仅 Harness 与能力域） | `common/shared` · 本模块 `shared/worker` · 其它模块 `shared/worker` 公共面 · Pi SDK | DB、`main`、`renderer`、主进程内部模块 |
| `*/renderer` | 页面 / 组件 / store / 展示与交互态 | `common/{shared,renderer}` · 本模块 `shared/renderer` · 其它模块 `shared/renderer` 公共面 | `main` · `worker` · `common/main` · 其它模块内部文件 |
| `src/{main,preload,renderer}` 入口壳 | 组合根：装配窗口 / IPC / DB / i18n / 路由 | 各模块公共面（仅装配） | 领域规则、SQL、状态机 |

- 跨模块只允许 `@modules/{module}/{shared,main,preload,renderer,worker,i18n}` 公共入口；`i18n` 仅组合根读取。
- 组合根仅限：`src/main/{index,ipc,db,i18n,window,harnessWiring}.ts`、`src/preload/{index,deskApi}.ts`、`src/renderer/src/main.ts`、`shell/{router,i18n}`。
- 渲染层禁止 `window.desk`（除 `common/renderer/api/index.ts`）、`fs`、`child_process`。
- `common/main/utils/*` 中不依赖 Electron / DB / 主进程状态的纯工具（如 `pathGuard`）允许 worker 引用，需在文件头注明「主进程与 Agent 运行时共用」。
- **运行时门面**：`modules/{module}/main/*` 编排 → Harness → worker；`harness/worker` 提供沙箱、工具注册表与执行。
- **基础设施独立**：路径解析在 `common/main/config/paths.ts`；`db` 不反向依赖任何领域模块。
- **本地文件协议放行**：各域经 `common/main/utils/localFileRoots.ts#registerLocalFileRoot` 登记允许根；`platform` 只做协议 / Range / 路径校验，不感知 project / note 等具体域。

### 1.4 职责收拢与命名（硬约束）

- **单一归属**：同一职责域的数据读写、校验、归一、默认值、派生、编排与运行时状态只在该模块实现；其它模块经公共入口调用，禁止复制。
- **跨进程归属**：权威规则只在 `main`；渲染层只保留展示态与交互态。
- **最小暴露面**：`index.ts` 只导出真实调用方使用的 DTO / 行为；不暴露表结构、SQL、内部协议、第三方 SDK 类型、缓存键与内部辅助函数。
- **单向依赖**：使用方 → 被复用模块；禁止双向 / 循环；共享逻辑下沉 `common`，不靠模块互引。
- **自包含与纯净**：页面 `pages/`、共享件 `components/`、组合式 `composables/`、纯函数 `utils/`、出口 `index.ts` 各归其位；`common/renderer/components` 只放跨模块展示组件，禁止依赖 store / api / `@modules/*`。
- **收拢优先**：同职责散落时先定唯一归属 → 迁入 → 调用方改公共入口 → 删副本；跨模块复用先收拢到唯一归属，再让调用方经公共入口消费，禁止各模块各写一份；收拢只针对同一职责域，跨域相似实现可保留；共享件被 ≥2 个模块使用才上移 `common/renderer`；改一个功能应只动「模块 + 契约 + 调用方」。
- **命名**：模块、Store、类型、i18n 命名空间同词根（`toolPanel` / `useToolPanelStore` / `toolPanel.*`）；禁止 `workspace` / `manager` 等泛化名，`utils.ts / common.ts / helpers.ts / manager.ts` 不承载多领域逻辑。
- **一个主入口**：侧栏 / 子菜单已有的操作，顶栏、详情页等外壳不重复实现；快捷入口复用同一 action。
- **适配器扩展**：多实现用「接口 + 注册表」，新增实现只加文件、不改调用方。
- **会话级 UI 状态**：跨面板 / 跨页面的会话态放 `toolPanel/toolPanel/renderer/store` 与 `createSessionScopedStorage`，不放组件局部或全局单例。
- **删除与清理**：删除功能同步清理组件、composable、导出、i18n、样式、类名、文档；死代码只有「接入」或「删除」两种处理；重命名后全仓搜旧词，并用 `tsc --noUnusedLocals --noUnusedParameters` 清理未使用项。
- **无兼容层**：不保留旧版本补丁——旧字段 / 旧前缀 / 旧通道 / 旧路径 / 双读双写 / 迁移分支一律不做；确需兼容时只在读取边界单点归一，并注明移除条件；删除功能时同步删兼容分支。
- **目录规模**：模块单进程子目录 ≤20 文件（规模阈值见 §5.1）。

### 1.5 落位速查

| 新增内容 | 落位 |
|---|---|
| 新独立领域 / 分组子模块 | `modules/{domain}/` / `modules/{group}/{part}/` |
| 分组自身壳、会话级 UI 状态 | `modules/{group}/{group}/renderer` |
| 跨域纯函数 / 常量 / 布局尺寸 | `modules/common/shared/*.ts`（主进程与渲染层共用） |
| 公共组件 / composables / 令牌 | `modules/common/renderer/{components,composables,styles/tokens.scss}` |
| 跨模块编辑器 / Markdown / 折叠壳 | `modules/common/renderer/components/{CodeEditor,MarkdownBlock,CollapseShell}` |
| 平台能力（外壳 / 更新 / 运行时 / 文件协议） | `modules/platform/{shared,main,preload,renderer}` |
| 应用设置面板 | `modules/appCenter/appCenter/renderer/appSettings.ts` + `shell/appSettings.ts` 装配 |
| 内置工具产品目录 | `modules/plugin/tool/renderer/{pages,catalog}.ts`（实现仍在 `harness/worker/tool`） |
| 内置应用 / 应用配置 | `modules/appCenter/apps/{appId}` / `modules/appCenter/appCenter`（`desk_app_setting`） |
| 目录监听 / 本地文件协议 | `modules/common/main/utils/{directoryWatcher,localFileRoots}.ts`，域内只做校验与回调，禁止另写 `fs.watch` |
| Agent 配置 / 项目 | `modules/plugin/agent/main/{agentService,seed}.ts` / `modules/plugin/project/main` |
| 长期记忆 | `modules/plugin/memory/main/{schema,ddl,memoryService}.ts`（独立表 `desk_memory`，全局开关存 `desk_setting.memoryEnabled`） |
| Harness 能力 | `modules/harness/{main,worker}/{loop,content,session,tool,runtime,model,memory,mcp,skill}` |

## 2. 数据与契约

### 2.1 契约 [硬]

- 跨进程只传 `shared/contracts.ts` 的 DTO；禁止 `any` / 匿名对象穿透 IPC；只传可结构化克隆的纯数据（不传 Error、类实例、Vue 代理）。
- 通道 `desk:{domain}:{action}`（`{domain}` 为本域能力标识，如 `session` / `fs` / `app-center` / `shell`），定义在 `shared/ipc.ts`；时间统一 ISO；DTO 布尔由 INTEGER 归一。
- 单一数据源：同一配置只有一处权威存储；派生字段保存时统一重生。
- 写库结构必须合法；历史脏数据只在读取边界归一化。
- 敏感值不落明文、不进日志；列表脱敏，编辑态才解密。
- **i18n**：公共词条 `common/shared/i18n/locales`，领域词条 `modules/{module}/i18n`；主进程 `src/main/i18n.ts`、Worker `harness/worker/i18n.ts`、渲染 `shell/i18n` 合并注册；文案 zh/en 成对，禁止硬编码中文。
- **IPC 三段式**：`shared/ipc.ts` 通道 → `main/ipc.ts` 注册 → `preload/index.ts` 暴露；`src/main/ipc.ts`、`src/preload/index.ts` 只聚合。

### 2.2 数据 [硬]

- 结构变更两处同步：`main/schema.ts` 与 `main/ddl.ts`（只面向全新安装，不做旧库迁移），并由 `src/main/db.ts` 聚合。
- **SQLite 无外键级联**：删除父记录（项目 / 会话 / 消息 / 终端）由所属 service 手动级联并清理运行时；删除消息按轮次收敛——用户提问删除整轮，助手 / 工具消息只删本轮非用户部分，渲染层删除后回读消息。
- **会话双绑定**：`desk_session.project_id / agent_id` 创建后不可修改；能力配置只存 `desk_agent`，禁止冗余进会话。
- **长期记忆独立存储**：正文与游标存 `desk_memory`，列表按 `project_id` 从项目域实时取项目名，不落冗余快照；`desk_setting.memoryEnabled` 为全局开关，开启后全部项目启用，禁止把记忆字段冗余进项目表或会话表。
- **上下文分项只存会话级**：`desk_session.context_breakdown` 是唯一来源；`desk_message.data` 只存 Pi 原始消息；估算值按 CJK 1 token/字、其余 4 字符/token；删除消息时清空分项。
- **定时会话标记只由主进程写**：`trigger_type / schedule_task_id` 只在调度域创建实例会话时设置，渲染层新建固定 `manual`。
- 跨模块禁止读 `main/schema`；跨域统计 / 级联调所属域 `main/index.ts` 导出的 service。

### 2.3 调度 [硬]

- **至多一次 + 阻塞策略**：同一任务串行；复用会话进行中按 `session_block_policy` 处理——`skip` 记「失败跳过」，`force` 终止后按原计划时刻重触发。所有触发写 `desk_scheduled_log`，`(task_id, slot_at)` 唯一（立即运行 `slot_at` 为空不参与）；禁止用任务表 `last_*` 表达「跳过」。
- **运行态不落库**：运行标记、开始时刻、待强制请求只在 `schedule/main/runState.ts`（进程内）；`last_*` 只写真实结果。`desk_scheduled_log` 不自动裁剪，清理入口按任务 + 时间范围删除，删除任务时级联清理。
- **巡检唯一兜底**：单链 `setTimeout` + 10s 看护，异常续排、链丢失自愈；间隔取 `desk_setting.scheduleWatchdogInterval`（30~600s，默认 60）；任务超时取 `timeout_minutes`（0 不限）。
- **调度器固定 croner**：每任务一个 `Cron`，统一维护在 `schedule/main/taskJob.ts` 的 Map；表达式走 `schedule/shared/rule.ts#toCronerExpression`。
- **轮次统一 `turn-start`**：`sendChat` 每轮下发（手动与定时共用）；渲染层以 `streamingIds` 去重，外部轮次补建消息并接入 `createChatStream`，禁止另建定时专用流。
- **无人值守在主进程结算**：唯一实现 `harness/main/runtime/interactionPolicy.ts#resolveUnattendedInteraction`，按 `kind` 返回 `denied`（审批）/ `auto`（提问）。

## 3. Harness 运行时

### 3.1 边界与 9 组件 [硬]

**Agent 运行全部收敛在 `modules/harness`**；`chat/main` 只落库，`schedule/main` 只触发与阻塞策略，`plugin/{agent,mcp,skill}` 只存配置与数据，其余模块只做数据支撑与渲染。

- Chat / Schedule 只经 `@modules/harness` 的 `runTurn / abortTurn / isTurnRunning / resolveInteraction` 等公共出口驱动，不持有 Loop 状态、不判断轮次分支。
- 配置模块禁止调用 `runTurn / abortTurn / evictAgent`、读写会话状态或决定 Loop 分支；MCP 连通测试等运行期能力可经 harness 公共出口调用，但不得触碰 Loop 状态。
- 配置只落数据；装配指纹覆盖 Agent 指令、记忆、摘要、SKILL、MCP、资源权限、工具开关、模型与供应商，变化后下一轮自动重建。
- 内部固定 9 组件，组件名与目录一一对应；新增能力先归入组件，禁止新建第 10 个业务组件。

| 组件 | main | worker | 职责 |
|---|---|---|---|
| Loop | `loop/turn.ts` | `loop/` | 一轮对话唯一入口：装配 → 执行 → 事件消费 → 结算 |
| Content | `content/{prompt,serialize}.ts` + `shared/content/history.ts` | `content/token.ts` | 提示词、历史裁剪、序列化、token 估算 |
| Session | `session/{status,summary}.ts` | `session/{runtime,summary}.ts` | 状态回写、Agent 缓存、摘要压缩 |
| Tool | — | `tool/` | 工具注册、装配、执行、沙箱 |
| Runtime | `runtime/{host,interaction,interactionPolicy}.ts` | `runtime/` | 进程托管、事件转发、交互配对、HITL、路径沙箱 |
| Model | `model/target.ts` | `model/{build,invoke,trace}.ts` | 模型构建 / 调用、目标解析、通讯 trace |
| Memory | `memory/trigger.ts` | `memory/generate.ts` | 记忆触发与生成 |
| Mcp | `mcp/index.ts` | `mcp/` | MCP 连接生命周期与工具装配 |
| Skill | `skill/index.ts` | `skill/tool.ts` | SKILL 索引注入与 `read_skill` |

组件之外只允许 `entry.ts / i18n.ts / logger.ts / wiring.ts` 与 `shared/*` 契约。

### 3.2 会话属性与提示词 [硬]

| 属性 | 枚举 | 默认 | 约束 |
|---|---|---|---|
| `triggerType` | `manual` / `schedule` / `resume` | `manual` | `schedule` 固定自主决策 |
| `resourcePermission` | `read-only` / `workspace-write` / `full-access` | `workspace-write` | 资源权限：仅可查看 / 工作区内修改 / 完全权限 |
| `collaborationMode` | `ask-user` / `autonomous` | `ask-user` | 人机协同：询问用户 / 自主决策；定时固定 `autonomous`，自主决策时审批自动拒绝、提问交回模型 |
| `runMode` | `chat` / `goal` | `chat` | 运行模式：对话 / 目标；目标仅预留 |
| `status` | `idle` / `running` / `waiting-confirm` / `completed` / `failed` / `aborted` | `idle` | Loop 状态唯一对外感知入口，实时落 `desk_session` |

- 会话三属性统一命名：`resourcePermission`（资源权限）、`runMode`（运行模式）、`collaborationMode`（人机协同）；禁止再用 `permissionMode` / `loopMode` / `humanMode` 等旧名，字段、枚举、常量、i18n 键与中文标签必须同源。
- 属性变化只落 `desk_session`，Loop 每轮读取；`status` 在开始 / 等待 / 结算 / 失败 / 终止时回写，启动时把遗留运行态结算 `failed`。
- 提示词统一经 `harness/main/content/prompt.ts#buildSystemPrompt(ContentSources)` 生成，顺序：Agent 指令 → 记忆 → 摘要 → SKILL 索引 → MCP 索引 → 资源权限说明 → 工具约束 → 人机交互说明；空段省略。
- `SystemPromptSources` 是提示词唯一数据源：指令、记忆、摘要、SKILL、MCP、资源权限与工具开关均在该结构内维护；禁止把资源权限 / 工具字段移出，或在 worker 另建提示词装配。无工具等条件只在 `buildSystemPrompt` 渲染时按数据源省略。
- 提示词计入装配指纹（`harness/main/loop/turn.ts` 生成哈希）；配置变化后下一轮自动重建，配置模块不调用运行时清理。

### 3.3 工具与沙箱 [硬]

- 工具结果 `content` 为文本块数组，失败用 `isError: true`；只读工具常驻，写 / 命令类需「工作区内修改」及以上权限；新增工具必须自测越界拦截与 `read-only` 下不可见。
- **路径校验唯一闸门**：文件 / 命令工具必须过 `guardPath({ sessionId, rootDir, target, action, tool, resourcePermission, trustedRoots })` / `guardPaths({ targets })` → `hitl` → 主进程 → 渲染层；禁止自写路径判断。
- **资源权限档位**：`read-only`（仅可查看）全局可读、禁止写 / 命令；`workspace-write`（工作区内修改）全局可读，仅项目目录与系统临时目录直接写，其它写入走审批；`full-access`（完全权限）全局读写。
- **信任域**：会话项目目录与技能库 `{dataDir}/skills` 完全信任；敏感路径（`~/.ssh` 等）即使 `full-access` 也禁写，由 `protectedPathOf` 统一兜底。
- **一次调用一次审批**：同一次工具调用的多个越界目标合并为一张卡片；目标为磁盘根目录时标注「全盘」并提示扫描耗时。
- **技能库读取 ≠ 技能启用**：整库永远可读、不弹审批；启用只决定提示词注入与 `read_skill` 可用；技能根目录由主进程每轮下发。
- `run_command` 的路径识别只防误操作，不是安全边界；禁止叠加脆弱的只读命令白名单。
- **会话信任粒度**：`sessionTrusted` 仅在 `workspace-write` 越界审批中生效，为会话级全量放行；后续扩展必须收敛为「目录 + 动作」。
- **生命周期与容错**：连接 / 请求 / 工具 / 命令均支持超时与 `AbortSignal`；单服务失败只跳过自身并记可定位日志；`close` 幂等。
- 官方方案优先：MCP 用 `@earendil-works/pi-mcp`，模型 / Agent 用 `pi-ai` / `pi-agent-core`，禁止自写协议。

### 3.4 人机交互 [硬]

- 内联展示：审批与 `ask_user` 占用输入框位置（`InteractionPanel`），不用全局模态；`App.vue` 不挂交互宿主。
- 按会话隔离：队列按 `sessionId` 分组，只展示当前会话，切回再展示。
- 无人值守：`collaborationMode='autonomous'` 的会话在推送渲染层前由主进程结算（审批 `denied` / 提问 `auto`），不进入渲染层队列。
- 标题与配色固定：权限审批淡红色系、`ask_user` 黄色系，共用同一卡片；`ask_user` 支持 1~10 个问题，逐题发起，渲染层展示 `1/N`。
- 取消只走显式路径：用户终止、删除会话、运行时释放 / 退出；配置变化、后台摘要、记忆不取消审批。
- 会话删除 / 级联后同步清理交互队列。

### 3.5 Agent 配置与内置工具目录 [硬]

- `desk_agent` 持有指令、`skill_ids / mcp_ids`、五类工具开关；MCP / SKILL 保留数据域，执行统一在 Harness。
- 新建会话必须选项目与 Agent；`agent_id` 创建后不可改；运行时能力全部按该 Agent 读取。
- 权限来源唯一：`chat/main/sessionService.ts` 只从绑定 Agent 取能力，禁止读全局工具开关或复制到会话；Agent 缺失报 `runtime.agentMissing`。
- Agent 保存 / 记忆变更后清理绑定会话运行时，下一轮按指纹重新装配。
- 默认内置 Agent（`builtin=1`）与被会话引用的 Agent 禁删。
- 长期记忆手动入口在「扩展中心 → 长期记忆」，只展示已有记忆记录，不在 Agent 页另建。
- 「扩展中心 → 内置工具」是产品能力目录，不是注册表镜像：只收录客户端自有、独立、用户可管理、不与 MCP / SKILL 页重复的能力；排除 MCP 工具、`read_skill` 等插件内部工具与单一业务辅助工具；分类按白名单维护。
- 内置工具展示名跨端统一：`Glob` / `glob_files` 显示为「查找文件」，`Grep` / `search_files` 显示为「检索文件内容」；工具标识保持运行时真实名称，禁止为统一展示而重命名注册工具。

### 3.6 SKILL 导入 [硬]

- 入口：`plugin/skill/main/import.ts#parseSkillMeta / commitSkillRoot`，`main/service.ts` 负责落位后登记；渲染层只处理结果展示。
- `SKILL.md` 的 `name` 必填；`description` 允许为空，不再回退目录名 / 正文首段。
- 禁止同名：目录名由技能名归一化生成，目标目录已存在即失败，不追加 `-2 / -3`；非 ASCII 名称使用稳定哈希生成目录名，禁止随机兜底绕过同名校验。
- 一个 Zip 可包含多个技能根，由 `listSkillRoots` 递归识别并逐项导入。
- 本地目录 / Zip 导入不做体积与数量校验；在线安装阈值统一维护在 `plugin/skill/shared/skillLimits.ts`。
- 导入结果使用 `renderer/components/SkillImportResultDialog.vue`：汇总成功 / 跳过数量并分组展示明细；禁止再用 `ElMessageBox.alert` 拼接纯文本。文案统一走 `plugin.skillCenter.import*`，zh/en 成对。

### 3.7 扩展落位

| 需求 | 落位 |
|---|---|
| Agent 配置 / 项目 | `modules/plugin/agent/main/agentService.ts` / `modules/plugin/project/main` |
| 会话压缩 | `modules/harness/main/session/summary.ts` + `modules/harness/worker/session/summary.ts`（摘要存 `desk_session.summary*`；无摘要 / 上下文 ≥80% / 摘要后 ≥20 轮时异步压缩） |
| 上下文分项 | `modules/harness/worker/loop` + `modules/harness/worker/content/token.ts` + `modules/chat/main/sessionService.ts` |
| 内置工具 | `modules/harness/worker/tool/*`（实现）+ `modules/plugin/tool/renderer`（目录） |
| MCP / SKILL | `modules/plugin/{mcp,skill}/worker`（适配）+ `modules/harness/worker/{mcp,skill}`（装配） |
| 协议变更 | `modules/harness/shared/protocol.ts` 同步 `entry.ts`、`loop`、`main/runtime/host.ts` |

## 4. 界面

### 4.1 外壳与布局 [硬]

- 结构：`Navbar`（顶栏）→ `Sidebar`（`SidebarRail` 图标栏 + `SidebarContent`）→ `AppMain`（`RouterView`）。
- 术语：`layout` 应用外壳；`nav` 导航；`sidebar` 左侧整列；`rail` 图标栏；`panel` 正文内可调尺寸面板；`shell` 仅指操作系统 shell（`api.shell` / `desk:shell:*`）。
- **导航单一来源** `shell/config/nav.ts`（`NAV_SECTIONS` / `SECTION_ENTRY` / `SECTION_ICON`）；新增板块同步 nav、SidebarRail、路由与页面。
- 顶栏：首页图标（纯展示）+ 软件名（`appName` 优先、回落 `app.name`）+ 板块图标与标题（首页=会话标题，插件=插件，设置=系统设置，应用页=应用名）；软件名与标题间细线仅在有标题时展示；交互控件 `no-drag`；标题只展示，不重复侧栏操作。
- 子菜单：标题 18px/600，条目 14px/400，选中 600 + 浅底；不展示 Logo；图标栏常驻；切板块直接跳变并默认展开，仅首页会话列表可折叠，其它板块固定展示；子应用页不渲染外壳子菜单。
- 应用入口按注册表顺序追加，与固定入口用分隔线隔开；无启用应用时不渲染分隔线。
- 图标栏每个入口只按自身路径高亮（`route.path === entry.path || startsWith(entry.path + '/')`）；禁止多个入口共用同一个 `active` 布尔，否则会出现多个图标同时选中。
- 外壳不承载域逻辑与启动逻辑：域逻辑下沉模块，启动编排在 `shell/composables/useAppBootstrap.ts`。
- 布局结构图与 `shell/layout` 组件只做装配，不实现默认值、校验、派生、状态流转；`SidebarContent` 是唯一装配侧栏域内容的位置。
- 跨「子菜单 ↔ 页面」的选中态放所属域 store（如 `settings/settings/renderer/store.ts` 的 `activeTab`），不塞进 `layout`。

### 4.2 尺寸与交互复用 [硬]

- JS 尺寸只取 `common/renderer/config/layout.ts#LAYOUT`，CSS 取 `common/renderer/styles/tokens.scss`；跨进程尺寸下沉 `common/shared`；禁止魔法数。
- 基线：顶栏 38px、面板标题栏 36px、图标栏 44px；子菜单默认 240 / 最小 150；工具面板默认视口 50% / 最小 150（文件树展开 300）；文件树默认 240 / 最小 150；文件正文最小 150；会话区最小 400；窗口最小宽 900（44 + 150 + 300 + 400）。
- 上限只在 `common/renderer/config/layout.ts` 推导（`sidebarWidthMax` / `toolPanelWidthMax` / `toolPanelMinWidth` 纯函数）；composable 只做 store 读写与响应式装配，组件内禁止重复硬编码 min/max。
- 页面标题区按内容自适应（标题 20px + 说明 16px + 间距），`PageHeading` 分隔线与正文 28px 对齐；笔记目录树默认 240 / 最小 150，工具栏 < 880px 时低频动作收进「更多」。
- 尺寸令牌：`--desk-header-height` / `--desk-rail-width` / `--desk-sidebar-width` / `--desk-terminal-height` / `--desk-panel-header-height`；自绘 SVG 统一 `.desk-svg-icon`。
- 子菜单与工具面板的上限都要为会话区保留 400px（双向成立）；面板宽度 `0` = 按视口比例，正数 = 自定义像素，复位回自动；工具面板宽度 / 文件树宽度按会话持久化。
- 本地文件：渲染层一律经 `common/renderer/utils/localFileUrl.ts#toLocalFileUrl()` 转 `desk-file://`，禁止 `file://`；新增文件类型同步 `common/shared/fileTypes.ts` 与 `src/renderer/index.html` 的 CSP。
- 面板拖拽复用 `usePanelResize` + `PanelResizer`；折叠复用 `CollapseShell` + `useCollapseAnimation`；禁止各写一份。
- 页面标题复用 `PageHeading`；工具条复用全局 `.desk-toolbar*`；顶栏按钮复用 `NavbarIconButton`；编辑器主题复用 `EditorThemeMenu`，笔记与文件工具共用 `EDITOR_THEME_STORAGE_KEY`。
- 工具面板 Tab 固定顺序：文件 → Git → 终端 → 浏览器 →（开发者模式）会话观测；关闭后回退文件面板。
- 弹层 `append-to-body` 并处理拖拽区；列表 / 表格复用统一规范；颜色 / 字号只用 tokens（`--desk-font-*` / `--desk-icon-md`）。
- 日期 / 时间选择统一用 `el-date-picker`，禁止原生 `datetime-local` / `date` 输入（样式与主题脱节）。
- 紧凑区域的 Element Plus 控件（select / input / date-picker）必须显式对齐所在面板密度：28px 高、6px 圆角、`--desk-font-xs`、主题描边与聚焦光晕；禁止直接使用组件默认尺寸。teleport 弹层用 `popper-class` + scoped 内 `:global()` 限定作用域并写明影响面。
- 面板标题栏一行承载「标题 + 操作」，禁止在标题栏下再叠一条只放同组按钮的工具条；操作区 `flex: 1` 且允许换行，仅在窄宽时兜底。
- 主按钮统一「浅品牌底 + 明确边框 + 品牌深色文字」（`--desk-btn-bg` / `--desk-btn-border` / `--desk-btn-text`），自绘按钮同样遵循；禁止用 `--desk-primary` 实色铺满做强调。
- 配色分层 `--desk-surface-chrome`（顶栏 + 图标栏）> `--desk-surface-panel`（子菜单）> `--desk-surface-content`（正文）；不加分隔线，仅「子菜单 ↔ 正文」保留 1px `--desk-border`。
- `STORAGE_VERSION` 升级会清空工具面板状态，仅在结构不兼容时使用；默认值调整优先字段级归一化。

### 4.3 应用中心与内置应用

- `appCenter/appCenter`：注册表（`shared/registry.ts`）、安装 / 启用 / 配置（`desk_app_setting`）、我的应用 / 应用市场；安装决定是否出现在「我的应用」，启用决定图标栏入口（安装即默认启用，卸载后重新安装同样默认启用）。
- 我的应用与应用市场共用同一张卡片与同一套操作（`renderer/composables/useAppActions.ts`），差异只在数据范围；禁止按页面复制卡片分支或各写一套安装 / 卸载逻辑。
- 卡片操作布局固定：左下启用开关 + 打开，右下设置 + 安装 / 卸载；一卡最多一个主按钮，卸载用次级危险样式。
- 子应用统一 `appCenter/apps/{appId}`，路由 `/apps/{appId}`，只经各自 `index.ts` 交互。
- 应用设置面板：appCenter 维护 `appSettings` 注册表，`shell/appSettings.ts` 按 `appId` 登记；不产生 appCenter → 子应用反向依赖。
- 笔记参考：目录树只展示目录与 `.md`，根级 `resource` 与隐藏项不展示；复用 `DirectoryWatcher`（按已展开目录非递归 + 50ms 去抖）并只重载变更目录；渲染层 store 负责 `bindWatcher` / `unbindWatcher`，组件只处理 UI。
- 笔记工具栏左右两段式：左侧树开关 + Markdown 动作（标题 / 加粗 / 斜体 / 删除线 / 行内代码 / 引用 / 链接 / 图片 / 代码块 / 列表 / 表格 / 分割线 / 公式 / Mermaid / 更多），右侧查找 / 目录 / 主题 / 帮助 / 视图；宽度不足才出现「更多」；文章目录为右侧可关闭模块，帮助为弹窗（上半语法示例、下半快捷键）。

### 4.4 会话观测面板

- 入口在右侧工具面板「会话观测」Tab，仅开发者模式展示；数据始终采集，隐藏只停止前端轮询。
- 内层固定 3 Tab：**会话信息**（设置 / 统计 / Token / 上下文 / 摘要）、**会话轨迹**、**模型通讯**（一次请求一条 trace）。
- 会话信息只读派生自 `desk_session`、chat store 与 `desk:observation:summary`；trace 采集在 `modules/harness/worker/model/trace.ts`，渲染层禁止自行拼装。
- 轮询只在面板可见且当前 Tab 激活时进行；切会话回到「会话信息」并清空上一会话状态。
- 「会话信息」展示人机协同生效值。

## 5. 代码规范

### 5.1 规模与拆分 [软]

| 对象 | 阈值 |
|---|---|
| 普通函数 | ≤100 行（硬告警 300）；参数 ≤5；嵌套 ≤4；认知复杂度 ≤20 |
| 聚合函数（`useXxx` / `createXxx` / Store） | ≤400 行，内部闭包按普通函数 |
| Vue 组件 / 页面 SFC / 单文件 TS | ≤1500 行 |
| service | ≤1500 行、导出方法 ≤25 |

超限先按职责判据决定是否拆分：独立变更理由 / 独立复用 / 独立状态 / 可独立测试 / 边界清晰。任一项不成立就不拆；为压行数而拆按过度设计处理。

拆分只按职责，不按行数：单一调用方的内部步骤、共享同一构造过程、靠参数传递半初始化对象的不拆；禁止单行 wrapper、纯 re-export 文件（模块 `index.ts` 与公共面除外）、为「将来复用」预建的抽象层。

### 5.2 其他 [软]

- 早返回代替深层嵌套；边界禁止 `any`，强制转换需紧邻注释。
- 组件 PascalCase；样式 scoped；全局选择器（`:global` / `:has` / `body`）必须写明影响面并验证。
- 别名优先 `@modules/*` / `@renderer/*`；禁止 3 层以上 `../`。
- Agent 工具描述只保留「做什么 + 默认行为 + 关键限制」。

### 5.3 反例

- 配置模块直接连 MCP / 实现协议 → 配置与运行时耦合。
- 失败轮次写入缺字段消息 → 下一轮 `message.content is not iterable`。
- 全局 `:has(.el-overlay)` → 顶栏拖拽永久失效；遮罩未限定位上下文 → 抽屉关闭按钮被吞。
- 只做程序化点击测试 → 漏掉真实窗口拖拽区问题。
- 为旧版本保留双读 / 双写 / 旧字段分支 → 兼容债长期化，新逻辑被旧路径污染。
- 单一调用方拆文件、纯 re-export 层、单行 wrapper → 碎片化，阅读与跳转成本上升。
- 同一标签 / 格式化 / 归一在多个模块各写一份 → 职责未收拢，改一处漏一处。
- 多个图标入口共用同一个 `active` 布尔 → 任一应用页面下所有应用图标同时高亮。
- 原生 `datetime-local` 或 Element Plus 默认尺寸控件直接混进紧凑面板 → 尺寸、圆角、字号与主题脱节。
- 自绘主按钮用实色 `--desk-primary` 铺满 → 与全局浅品牌底主按钮不一致，在工具栏里格外突兀。

## 6. 开发流程

1. 需求确认：模块命名、字段与校验、系统能力、页面形态、改动与验证范围。
2. 落盘：`xxl-ai-spec/{yyyyMMdd}-{module}/方案.md`（需求结论 / 数据库 / 后端 / 前端 / 验证）。
3. 数据：同步 `main/schema.ts` + `main/ddl.ts`，`src/main/db.ts` 聚合。
4. 主进程：`main/*` + `shared/*` + `preload/index.ts`；需要运行时再加 `worker`。
5. 渲染：store + 页面/组件 + 路由 + 文案。
6. 验证：先设计原则，再结构 / 契约 / 渲染 / 运行时；`type-check` → `build` → 端到端；清理测试数据。

### 6.1 命令与手工验证

| 命令 | 用途 |
|---|---|
| `npm run dev` | 启动 Electron 开发（主 / 预加载 / 渲染三进程热更） |
| `npm run type-check` | `tsc`（node）+ `vue-tsc`（web）类型检查 |
| `npm run build` | 类型检查 + 三进程构建 |

自动化覆盖不到、必须手工验证：真实窗口拖拽 / 面板缩放、弹层 `append-to-body` 与关闭按钮、i18n 缺 key、开发者模式下的会话观测、应用图标栏启用 / 停用。

### 6.2 变更影响面

| 改动 | 同步点 |
|---|---|
| 契约字段 / 通道 | `shared/contracts` → `shared/api` → `preload` → `main/ipc` → `renderer` |
| 表结构 | `main/schema.ts` + `main/ddl.ts` + `src/main/db.ts` 聚合 |
| 跨进程协议 | `harness/shared/protocol` → `worker/entry` → `worker/loop` → `main/runtime/host` |
| 文案 | `i18n/zh` + `i18n/en` + 组合根（`src/main/i18n.ts` / `worker/i18n.ts` / `shell/i18n`） |
| 路由 / 导航 | `shell/router` + `shell/config/nav.ts` |
| 应用注册 | `appCenter/shared/registry.ts` + `shell/appSettings.ts` |

## 7. 校验清单

**设计原则不过，其余视为未通过。**

- [ ] **DRY / KISS / 单一职责**：无预建抽象、无多余接口 / 配置、无重复实现；一个文件一个变更理由。
- [ ] **结构**：仅 `src/modules` 两级；分组主体在同名子目录；`common` 无领域内容；无三级嵌套 / 第五分组。
- [ ] **落位**：DTO / 通道 / Api 在 `shared`，实现与 IPC 在 `main`，页面与状态在 `renderer`；无预建空文件。
- [ ] **依赖**：符合 §1.3；跨模块只走公共入口；组合根只装配；无循环 / 双向依赖。
- [ ] **无兼容层**：无旧字段 / 旧前缀 / 旧通道 / 双读双写 / 迁移分支；确需兼容仅在读取边界单点归一并注明移除条件。
- [ ] **无碎片化**：无纯 re-export 文件（模块 `index.ts` 除外）、无单行 wrapper、无单一调用方拆文件、无预建抽象。
- [ ] **闭环**：跨模块同职责逻辑已收拢到唯一归属模块，调用方只经公共入口，未各写一份。
- [ ] **持久化**：`getDb()` 唯一出口；`schema` / `ddl` 成对并聚合；删除手动级联并清理运行时。
- [ ] **契约**：`desk:{domain}:{action}`、ISO、布尔归一、纯数据；单一数据源；`index.ts` 无未使用导出。
- [ ] **调度**：`(task_id, slot_at)` 唯一；运行态只在 `runState`；巡检兜底；`turn-start` 统一；无人值守主进程结算；日志清理入口与删除任务级联闭环。
- [ ] **Harness**：Loop 只在 `harness`；9 组件收口；Chat / Schedule 只调公共出口；提示词统一生成；`status` 枚举化并回写；能力只从绑定 Agent 读取。
- [ ] **交互**：输入框内联、按会话隔离、多问题 `1/N`；输入框不提供人机协同入口；定时固定 `autonomous`。
- [ ] **观测**：三 Tab；会话信息覆盖设置 / 统计 / Token / 上下文 / 摘要；轮询仅当前 Tab 可见。
- [ ] **渲染**：只经 `api`；`t()` + zh/en 成对；tokens / 外壳 / 列表规范复用；弹层 `append-to-body`。
- [ ] **尺寸**：单源于 `layout.ts` / `tokens.scss`；跨进程常量共享；无魔法数。
- [ ] **应用中心**：仅注册表登记；安装 / 启用 / 配置走 `desk_app_setting`；应用页隐藏子菜单、顶栏取应用名、启用后图标栏出现；图标栏每个入口按自身路径高亮；两个应用页共用同一卡片与操作，仅数据范围不同。
- [ ] **控件密度**：日期 / 时间用 `el-date-picker`；紧凑面板内的 Element Plus 控件已对齐 28px / 6px / 12px 与主题描边；teleport 弹层经 `popper-class` + `:global()` 限定；标题栏单行承载操作，无多余工具条。
- [ ] **目录监听 / 文件**：复用 `DirectoryWatcher`（非递归 + 去抖）；页面 `bindWatcher` / `unbindWatcher`，退出 `dispose`；本地文件走 `toLocalFileUrl`，新增类型同步 CSP。
- [ ] **内置工具 / 技能库**：目录只收录客户端核心能力，未混入 MCP / SKILL 内部工具；技能库读写不触发审批，`read_skill` 只认已启用技能。
- [ ] **交付**：`type-check`、`build` 通过；无死代码 / 调试残留 / 测试数据；依赖精确版本。

## 8. 参考实现

- Harness：`modules/harness/main/loop/turn.ts`、`modules/harness/worker/loop/index.ts`、`modules/harness/shared/protocol.ts`
- 数据与配置：`modules/chat/main/sessionService.ts`、`modules/plugin/agent/main/agentService.ts`
- 渲染：`modules/chat/renderer/store/{index,stream}.ts`、`modules/plugin/mcp/renderer`
- 公共能力：`modules/common/main/utils/directoryWatcher.ts`、`modules/common/renderer/components/{CollapseShell,CodeEditor}`
