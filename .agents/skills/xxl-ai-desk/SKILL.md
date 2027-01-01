---
name: xxl-ai-desk
description: 在 XXL-AI 本地版（xxl-ai-desk，Electron + Vue3 + Pi + SQLite/Drizzle 三进程桌面端）新增或改造模块时使用；覆盖模块分层、会话/事件/步骤模型、Harness 运行时、Bot 与知识库、调度、界面外壳、打包与校验清单。
---

# XXL-AI-Desk · 本地版开发 Skill

Desk 是 **Electron + Vue3 + Pi + SQLite/Drizzle** 的三进程桌面应用；本 Skill 只适用于本地版，云版加载 `xxl-ai`。

**使用约定**：本 Skill 是 `AGENTS.md` 在 Desk 本地版的落地手册，只保留 Desk 特有约束、落位与校验；通用底线（沟通与注释、设计原则、变更边界、依赖版本、提交范围、国际化与验收等）直接遵循 `AGENTS.md`，两者冲突时以 `AGENTS.md` 为准。语言由配置决定、不支持运行时切换；验收以 §9「校验清单」为准，设计原则不过则其余视为未通过。

阅读顺序：架构与边界（§1-§2）→ 流程与数据（§3-§4）→ 服务端与渲染层实现（§5-§6）→ 运行时（§7）→ 能力域与横切专题（§8）→ 校验与参考（§9-§10）。

## 1. 工程结构与模块划分

### 1.1 进程与运行时

| 进程 | 入口 | 职责 | 边界 |
|---|---|---|---|
| Renderer | `src/renderer/src` | 界面、Pinia、模块业务 | 只经 `@modules/common/renderer/api` 访问能力；无 Node / FS / DB |
| Main | `src/main/index.ts` | 窗口、IPC / DB / i18n、`desk-file` 协议、会话数据与指标投影 | 业务在 `modules/**/main`；`getDb()` 唯一出口在 `common/main/db`；不执行 Agent |
| Harness Worker | `modules/harness/worker/entry.ts` | Agent Loop、模型请求、工具、MCP、技能沙箱；`worker/model/*` 为跨应用共用的 Pi 模型适配 | 不访问 DB 与主进程内部，只经 `harness/shared/{event,protocol}.ts`；模型适配经 `worker/index.ts` 公共出口输出 |
| Bot Worker | `modules/appCenter/apps/bot/worker/entry.ts` | Bot 对话、任务汇总、规划 / 验收模型调用 | 主进程经 `bot/main/runtime.ts` 懒启动；不访问 DB、不属于 Harness 9 组件；仅复用 Harness 模型适配，Loop 与进程独立 |
| Translate Worker | `modules/appCenter/apps/translate/worker/entry.ts` | 翻译单轮流式模型调用 | 主进程经 `translate/main/runtime.ts` 懒启动；不访问 DB、不参与会话；仅复用 Harness 模型适配，Loop 与进程独立 |

```text
Renderer ──preload（DeskApi）──▶ Main ──utilityProcess──▶ Harness Worker（Agent 运行 + 共享 Pi 模型适配）
                                      ├─utilityProcess──▶ Bot Worker（Bot 模型调用）
                                      └─utilityProcess──▶ Translate Worker（翻译模型调用）
```

- 启动约束：`src/main/index.ts` 在 app ready 前准备独立数据 / 缓存目录（权限 `0o700`，`userData` / `sessionData` 指向缓存目录），并获取单实例锁防止多开竞争数据库。
- 数据目录引导配置固定在 `~/.config/xxl-ai-desk/xxl-ai-desk-config.json`（`0o600`），切换数据目录需重启生效（`common/main/config/paths.ts`）。

### 1.2 目录地图与模块归属

模块统一放在 `src/modules`，固定两级「分组 → 领域」；`src/main` / `src/preload` / `renderer/src` 只做入口装配。后文路径省略 `src/modules/` 前缀（如 `common/main/db`）。每个模块按需包含 `shared / main / preload / renderer / worker / i18n` 切片，实际存在性以目录为准，禁止预建空文件与空目录。

```text
src/
├── modules/
│   ├── common/                       # 跨进程纯 TS / 主进程基础设施 / 渲染公共（无业务规则）
│   │   ├── shared/                   # contracts/ fileTypes model resourcePermission providerUrl runtimeLog appInfo i18n markdownClip
│   │   ├── main/                     # db(getDb) / config/paths / utils / ipc
│   │   └── renderer/                 # api(window.desk) / components / composables / config / styles / types / utils / i18n
│   ├── platform/                     # 系统外壳 / 更新 / 运行时环境 / 本地文件协议
│   ├── chat/                         # 会话与消息：shared / main / preload / renderer / i18n
│   ├── harness/                      # Agent 运行唯一归属（9 组件）：shared / main / worker / i18n
│   ├── schedule/                     # 定时任务（desk_scheduled_task / desk_scheduled_log）
│   ├── plugin/
│   │   ├── plugin/                   # 分组主体（页面壳 / 公共文案）
│   │   ├── agent/                    # Agent 配置（desk_agent）
│   │   ├── mcp/                      # MCP 数据与客户端（desk_mcp，含 worker）
│   │   ├── skill/                    # SKILL 安装与数据（desk_skill）
│   │   ├── project/                  # 项目（desk_project，1:1 绑定本地目录）
│   │   ├── memory/                   # 长期记忆（desk_memory）
│   │   ├── knowledge/                # 知识库（desk_knowledge_base/doc/chunk）
│   │   ├── computer/                 # 电脑操控插件（桌面截图与输入模拟、权限 API）
│   │   └── tool/                     # 内置工具产品目录（只读白名单，仅 renderer）
│   ├── appCenter/
│   │   ├── appCenter/                # 应用配置 / 安装启用 / 市场（desk_app_setting）
│   │   └── apps/{appId}/             # 内置应用（note = 笔记、toolbox = 工具箱、translate = 翻译、bot = 个人总控 Bot；bot / translate 含独立 worker）
│   ├── toolPanel/
│   │   ├── toolPanel/                # 分组主体（Tab / 宽度 / 布局模式 dock|focus / 会话级 UI 状态）
│   │   ├── file/ git/ terminal/      # 文件 / Git / 终端 PTY
│   │   ├── browser/                  # 浏览器 WebView 控制
│   │   └── observation/              # 会话观测（读 desk_message / desk_message_event）
│   └── settings/
│       ├── settings/                 # 常规 / 运行时 / 个性化 / 关于（desk_setting）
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

**归属判定**：单域使用 → 归属模块；≥2 域且无规则 → `common`；跨进程但单域 → 该域 `shared`；出现第二份实现 → 先定唯一归属；不确定 → 先按领域归属。

- `common` 禁止领域 DTO / service / store / 页面 / 表结构、默认值 / 校验 / 状态机。
- 分组主体只承载壳（页面壳、会话级 UI 状态、分组公共文案）；表、service、IPC、校验必须在子域；分组主体按同名子目录承载（如 `settings/settings/*`、`plugin/plugin/*`），禁止与子模块平铺；禁止三级嵌套与第五个分组。

### 1.3 标准模块目录

以 `plugin/project` 为例，按需裁剪（无表省 `schema/ddl`，无页面省 `renderer`，无词条省 `i18n`）：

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

### 1.4 命名与落位速查

- 命名同词根（`toolPanel` / `useToolPanelStore` / `toolPanel.*`），禁止 `workspace` / `manager` 等泛化名；`index.ts` 最小暴露面，不导出表结构、SQL、内部协议、第三方 SDK 类型、缓存键。
- 跨面板 / 跨页面的会话态放 `toolPanel/toolPanel/renderer/store` 与 `createSessionScopedStorage`。

| 新增内容 | 落位 |
|---|---|
| 新领域 / 分组子模块 | `modules/{domain}/` / `modules/{group}/{part}/` |
| 分组壳、会话级 UI 状态 | `modules/{group}/{group}/renderer` |
| 跨域纯函数 / 常量 / 尺寸 | `modules/common/shared/*.ts` |
| 公共组件 / composables / 设计变量（`tokens.scss`） | `modules/common/renderer/{components,composables,styles/tokens.scss}` |
| 平台能力 | `modules/platform/{shared,main,preload,renderer}` |
| 应用设置面板 | `appCenter/appCenter/renderer/appSettings.ts` + `shell/appSettings.ts` |
| 内置应用 | `appCenter/apps/{appId}` + `appCenter/appCenter` |
| 内置工具产品目录 | `plugin/tool/renderer/{pages,catalog}.ts`（实现仍在 `harness/worker/tool`） |
| Agent / 记忆 | `plugin/agent/main/{agentService,seed}.ts` / `plugin/memory/main/{schema,ddl,memoryService}.ts` |
| 知识库 / 检索 / 注入 | `plugin/knowledge/{shared,main,preload,renderer}` + `harness/main/loop/turn.ts`（`retrieveKnowledge` + `rag` 事件） |
| 电脑操控 | `plugin/computer/{shared,main,preload}`（能力与权限 API） + `harness/worker/tool/computer`（工具定义） + `settings/settings/renderer/components/ComputerPermissionSettings.vue`（运行设置权限卡片） |
| 会话文件上传 / 附件 / 卡片 | `toolPanel/file/{shared/upload,main/fsService}.ts` + `common/main/utils/attachmentContent.ts` + `chat` + `chat/renderer/components/FileCard.vue` |
| 模型类型 / 标签 / 多模态 | `common/shared/model.ts` + `settings/provider` + `harness/worker/model/build.ts`（Harness / Bot / Translate Worker 共用） + `harness/main/loop/turn.ts` |
| 会话模型目标解析 | `settings/provider/main/sessionTarget.ts`（`toProviderModelConfig` / `resolveSessionModelTarget`，Bot / Translate 共用校验与转换，错误文案由应用映射） |
| 工作区文件下载 | `platform/main/saveFileService.ts` + `api.shell.saveFile` |
| 会话观测 | `toolPanel/observation/renderer/components/observation/SessionConversationPanel.vue` |
| Bot 全链路 | `appCenter/apps/bot/{shared,main,preload,worker,renderer,i18n}`（`desk_bot / desk_bot_message / desk_bot_task`） |
| 翻译应用全链路 | `appCenter/apps/translate/{shared,main,preload,worker,renderer,i18n}`（设置存 `desk_app_setting`，不建表；模型适配复用 `@modules/harness/worker`） |
| Harness 能力 | `harness/{main,worker}/{loop,content,session,tool,runtime,model,memory,mcp,skill}` |

## 2. 分层边界与依赖规则

### 2.1 分层依赖矩阵

| 层 | 允许依赖 | 禁止 |
|---|---|---|
| `common/shared` | 纯 TS / 常量 / 契约原语 | Node / Electron / Vue / DOM / `@modules/*` |
| `common/main` | `common/shared`、Node / Electron | `common/renderer`、`@modules/*` |
| `common/renderer` | `common/shared`、Vue / DOM | `common/main`、`@modules/*` |
| `*/shared` | `common/shared`、其它模块 `shared` 公共面 | 进程实现、Vue、Node、其它模块内部文件 |
| `*/main` | `common/{shared,main}`、本模块 `shared/main`、其它模块 `shared/main` 公共面 | `renderer`、`common/renderer`、其它模块内部文件 |
| `*/preload` | `common/shared`、本模块 `shared` | 业务逻辑、任意 Node 能力 |
| `*/worker` | `common/shared`、`common/main/utils` 中的无状态 Node 工具（如 `pathGuard`，禁止引入 Electron / DB / 主进程状态）、本模块 `shared` / `shared/worker`、其它模块 `shared` / `shared/worker` 公共面、Pi SDK | DB、主进程 `main`（`common/main/utils` 无状态工具除外）、`renderer` |
| `*/renderer` | `common/{shared,renderer}`、本模块与其它模块 renderer 公共面 | `main`、`worker`、`common/main`、其它模块内部文件 |
| 入口壳 | 各模块公共面（只装配） | 领域规则、SQL、状态机 |

### 2.2 公共入口与跨模块约束

- 跨模块只走 `@modules/{module}/{shared,main,preload,renderer,worker,i18n}` 公共入口；`i18n` 仅组合根读取。
- 单一归属：数据读写、校验、默认值、派生、编排、运行时状态只在该模块实现；删除功能同步清理组件、composable、导出、i18n、样式、类名、文档；无兼容层（旧字段 / 旧前缀 / 旧通道 / 双读双写 / 迁移分支），确需兼容只在读取边界单点归一。

### 2.3 模块特例

- `chat`：`main` 含 `metricsService.ts`（指标投影 / 重建）与 `eventService.ts`（事件正文生命周期）；`shared` 含 `metrics.ts / step.ts`；`renderer` 含 `config/stepView.ts / utils/turnSteps.ts`。
- `harness`：固定 9 组件；`worker/model/{build,invoke}.ts` 为共享 Pi 模型适配（约定见 §7.1）；`worker/tool` 按 `fileTerminal / browser / computer / skill / interaction` 分组（`fileTerminal.ts` 聚合 `fsRead.ts / fsSearch.ts / fsWrite.ts / shell.ts`；`browser/{tools,browserOperate}.ts` 实现 `browser_open / browser_read / browser_operate`；`computer/tools.ts` 实现 `computer_read / computer_operate`，截图与输入模拟在 `plugin/computer/main`；skill 组在 `worker/skill/tool.ts`），工具元信息与结果裁剪统一在 `toolkit.ts / registry.ts`。
- `plugin/computer`：电脑操控插件域，不建表；`renderer` 仅含操作状态浮层组件（`ComputerOverlay`），完整约定见 §8.5。
- `plugin/memory`：一项目一条 `desk_memory`，项目名实时从项目域读取，不在记忆表存冗余项目名；`desk_setting.memoryEnabled` 为全局开关。
- `plugin/knowledge`：解析 / 向量化 / 检索全在本域；Agent 只存 `kb_ids`，Harness 经 `HarnessDataSource.retrieveKnowledge` 调用，不新增组件、不跨域读表。
- `appCenter/apps/bot`：含独立 `worker/`（`entry / generate / loop/chat`）承接 Bot 模型调用，模型适配复用 `@modules/harness/worker` 公共出口；完整约定见 §8.2。
- `appCenter/apps/translate`：含独立 `worker/`（`entry / loop`）承接翻译单轮流式调用，模型适配复用 `@modules/harness/worker` 公共出口；设置存 `desk_app_setting`，不建表、不写会话；完整约定见 §8.4。
- `toolPanel/observation`：不建 trace 表；会话轨迹读 `desk_message` + `desk_message_event`，只保留摘要 IPC。

### 2.4 变更影响面

| 改动 | 同步点 |
|---|---|
| 契约 / 通道 / 表结构 | `shared/{contracts,ipc,api}` → `preload` → `main/{schema,ddl,ipc}` → `src/main/db.ts` → `renderer` |
| 会话模型 / 指标 / 面板 | `chat/{main/{sessionService,metricsService,eventService},shared,renderer}` + `toolPanel/toolPanel/renderer` + `useRecentSessions` |
| 会话附件 / 文件卡片 | `common/shared/fileTypes.ts` → `toolPanel/file` → `common/main/utils/attachmentContent.ts` → `chat/main/sessionService` / `harness/main/loop/turn.ts` → `FileCard` / `MarkdownBlock` |
| 模型类型 / 标签 / 多模态 | `common/shared/model.ts` → `settings/provider` → `harness/worker/model/build.ts`（Harness / Bot / Translate Worker 共用） → `harness/shared/protocol.ts` → `harness/worker/loop` |
| 跨进程协议 / 监听 | `harness/shared/{event,protocol}` → `worker/{entry,loop}` → `main/runtime/host`；监听复用 `common/main/utils/directoryWatcher.ts` |
| 知识库 / RAG | `plugin/knowledge` + `src/main/db.ts` + `harness/shared/ports.ts` + `harness/main/loop/turn.ts` + `plugin/agent`（`kb_ids`）+ 步骤模型 |
| Bot | `appCenter/apps/bot/{shared,main,worker,renderer,i18n}`（事件 / 任务 / 模型 / 运行时同步，见 §8.2） |
| 翻译应用 | `appCenter/apps/translate/{shared,main,preload,worker,renderer,i18n}`（独立单轮 Loop；模型适配复用 `harness/worker/model`，见 §8.4） |
| 界面外壳 / 文案 / 本地存储 | `shell/{router,config/nav,appSettings}` + `common/renderer/config/storageKeys.ts` + `i18n/zh|en` + `appCenter/shared/registry.ts` |

## 3. 环境、命令与开发流程

### 3.1 开发流程

1. 需求确认：模块命名、字段与校验、系统能力、页面形态、改动与验证范围。
2. 落盘：`xxl-ai-spec/{yyyyMMdd}-{module}/方案.md`（需求 / 数据库 / 主进程 / 渲染 / 验证）。
3. 数据：同步 `main/schema.ts` + `main/ddl.ts`，`src/main/db.ts` 聚合。
4. 主进程：`main/*` + `shared/*` + `preload/index.ts`；需要运行时再加 `worker`。
5. 渲染：store + 页面/组件 + 路由 + 文案。
6. 验证：设计原则 → 结构 / 契约 / 渲染 / 运行时；`type-check` → `build` → 手工验证（§3.2）；清理测试数据。

### 3.2 命令与手工验证

| 命令 | 用途 |
|---|---|
| `npm run dev` | Electron 三进程开发热更 |
| `npm run start` | 预览已构建产物 |
| `npm run type-check` / `type-check:node` / `type-check:web` | 全量 / Node 侧 `tsc` / Web 侧 `vue-tsc` |
| `npm run build` | 类型检查 + 三进程构建 |
| `npm run pack` | 构建 + 生成未打包目录（`electron-builder --dir`） |
| `npm run build:mac` | 补 macOS arm64 原生依赖 + 构建 + dmg / zip |
| `npm run build:win` | 补 Windows x64 原生依赖 + 构建 + NSIS（含 `--config.npmRebuild=false`，可在 Mac 交叉打包） |

`electron-builder.yml` 已定义 Linux 目标（AppImage / deb），但 `package.json` 暂无 `build:linux` 脚本。必须手工验证：窗口拖拽 / 面板缩放、`append-to-body` 弹层与关闭按钮、i18n 缺 key、开发者模式会话观测、应用图标栏启用 / 停用。

### 3.3 规模与拆分（软）

| 对象 | 建议阈值 |
|---|---|
| 普通函数 | ≤100 行；参数 ≤5；嵌套 ≤4；认知复杂度 ≤20 |
| Vue 组件 / 页面 SFC / 单文件 TS | ≤1500 行 |

超限先按职责判据拆分：独立变更理由 / 独立复用 / 独立状态 / 可独立测试 / 边界清晰；任一项不成立不拆，为压行数而拆按过度设计处理。

### 3.4 代码规范与反例（软）

- 早返回；边界禁止 `any`，强制转换需紧邻注释；组件 PascalCase；组件样式默认 scoped，全局样式须独立文件并写清影响面；别名优先 `@modules/*` / `@renderer/*`，禁止 3 层以上 `../`；Agent 工具描述只保留「做什么 + 默认行为 + 关键限制」。
- 剪贴板复制统一 `common/renderer/utils/clipboard.ts#writeClipboard`（Clipboard API + 临时文本域降级），新增代码禁止直连 `navigator.clipboard`；存量直连点改动时顺手迁移。
- 反例：
  - 配置模块直连 MCP / 实现协议 → 配置与运行时耦合。
  - 失败轮次写缺字段消息 → 下一轮 `message.content is not iterable`。
  - 全局 `:has(.el-overlay)` → 顶栏拖拽失效；遮罩未限定位 → 抽屉关闭按钮被吞；只做程序化点击测试 → 漏掉真实窗口拖拽区。
  - 保留旧字段 / 双读双写 / 迁移分支 → 兼容债长期化；单一调用方拆文件、纯 re-export、单行 wrapper → 碎片化。
  - 同一事件解析 / 工具文案 / 归一逻辑多处实现 → 改一处漏一处；多个图标入口共用 `active` → 多个图标同时高亮。
  - 原生 `datetime-local` / Element Plus 默认尺寸控件混入紧凑面板 → 样式脱节；自绘主按钮或绕过 `.el-button--primary` 变量 → 与全局主按钮层级不一致；确认框未传 `confirmButtonType: 'danger'` → 破坏性操作看起来像普通确认。

### 3.5 打包与原生依赖（硬）

打包相关收口在 `xxl-ai-desk/electron-builder.yml`、`scripts/postinstall.cjs`、`scripts/install-target-deps.cjs`：

- `postinstall.cjs`：`npm install` 后执行 `install-electron` 与 `electron-builder install-app-deps`（重建 `better-sqlite3` / `node-pty`），并修复 `node-pty` 的 `spawn-helper` 可执行权限；Windows 通过 `cmd.exe /d /s /c` 执行 `.cmd`（禁止 `shell:true` + args，避免 Node 弃用告警）；不承担跨平台补包。
- 单包多平台 prebuild 依赖（`better-sqlite3` / `node-pty`）：`electron-builder.yml` 全局排除 `better-sqlite3/{deps,src,build}`、`node-pty/{deps,src,third_party}`，win / mac 平台额外排除 `node-pty/build` 及非目标平台 `prebuilds`；新增同类依赖须同步三平台排除规则。
- 按平台拆包的原生依赖（NAPI-RS，如 `@firecrawl/anydoc-*`）：npm 只装本机平台包；跨平台打包前由 `node scripts/install-target-deps.cjs <platform> <arch> [libc]` 用 `npm pack` 补齐目标平台包到 `node_modules`，版本从已安装依赖 `optionalDependencies` 读取；同平台同架构直接短路跳过，已安装同版本且入口完整时幂等跳过；不改 `package.json` / lock，不触发 `postinstall`；禁止在构建脚本写 `npm install --force`，禁止塞进 `postinstall` 无条件安装；`build:mac` / `build:win` 均先调用补包脚本。仓库当前 `.gitignore` 忽略 `package-lock.json`，版本以 `package.json` 精确固定为准。
- 可选原生包必须按需加载：`plugin/knowledge/main/documentParse.ts` 仅 `txt / md` 直接读文件，其余类型在函数内动态 `import('@firecrawl/anydoc')`，禁止主进程 / Worker 顶层静态导入，缺包时只让该功能报错，不阻断启动。
- 验证：Mac 打 Windows 包后确认 `app.asar` 含 `node_modules/@firecrawl/anydoc-win32-x64-msvc/anydoc.win32-x64-msvc.node`，且不混入其它平台 `@firecrawl/anydoc-*`；Windows 本机构建时补包脚本同平台短路输出「目标平台与本机一致…跳过」，跨平台已安装才输出「已存在，跳过」。
- 电脑操控原生依赖的按平台排除规则见 §8.5。

## 4. 数据、契约与会话模型

### 4.1 契约 / IPC / i18n

- 跨进程只传 `shared/contracts.ts` DTO；禁止 `any` / 匿名对象 / Error / 类实例 / Vue 代理。
- 通道 `desk:{domain}:{action}`；时间 ISO；SQLite 布尔 INTEGER 归一；三段式 `shared/ipc.ts` → `main/ipc.ts` → `preload/index.ts`，组合根只聚合。
- 单一数据源：同一配置只有一处权威存储；派生字段保存时统一重生；敏感值不写日志；供应商 API Key 库内仅 base64 编码，主进程解密后随 DTO 返回，编辑框用密码态隐藏。
- 公共词条 `common/shared/i18n/locales`，领域词条 `modules/{module}/i18n`，渲染组合根 `shell/i18n/index.ts`；zh/en 成对，插值用 `t(key, [...])` / `t(key, {...})`，用户可见文案禁止硬编码中文；语言由配置决定，不支持运行时切换。
- 供应商运行时配置唯一来源 `harness/shared/provider.ts`（`ProviderModelConfig` / `HarnessProviderConfig`），`protocol.ts` 与 `ports.ts` 只 re-export；Harness / Bot / Translate 共用同一 `ProviderModelConfig`，各应用不得另建重复配置类型。

### 4.2 模型类型与标签（硬）

- 单一来源 `common/shared/model.ts`：模型类型 `MODEL_TYPES = ['chat', 'embedding', 'text_to_image']`（`chat` 即「会话模型」，默认 `chat`）；标签 `MODEL_TAGS = ['reasoning', 'multimodal']`。
- 标签适用类型：`reasoning` 仅 `chat`；`multimodal` 三类均适用。下拉只展示当前类型适用标签，切换类型移除不适用标签；读写统一经 `normalizeModelTags` / `modelTypeOf` 归一，非法或缺失类型回退 `chat`。
- 仅 `chat` 模型进入会话 / 定时任务 / Bot / Translate 可选范围；仅选中 `reasoning` 展示推理等级并向 Pi 开启 `reasoning`；仅选中 `multimodal` 在 Pi 模型构建（`harness/worker/model/build.ts` 唯一实现）时声明 `input: ['text', 'image']`，否则固定 `['text']`（否则 Pi 会将图片替换为不支持占位文案）。
- 供应商模型 JSON 字段 `{ id, contextWindow, type, tags }` 由 `settings/provider/main/providerService.ts` 归一；预设 OpenCodeGo `deepseek-v4.1-flash` 为 `chat` + `reasoning` + `multimodal`，其余预设类型默认 `chat`。

### 4.3 会话模型（Session / Message / Event）

| 对象 | 职责 |
|---|---|
| `desk_session` | 会话属性、摘要、指标投影、上下文快照 |
| `desk_message` | 用户输入 + 助手最终输出 |
| `desk_message_event` | 模型请求 / 工具调用 / 运行提示 / 错误 |
| `Step / StepItem` | 渲染层聚合模型，不落库（字段与聚合规则见 §7.7） |

`desk_session`：

- `metrics_json`：`turns / steps / modelMs / toolMs / inputTokens / cacheReadTokens / cacheWriteTokens / outputTokens / reasoningTokens / totalTokens / lastEventId`。
- `context_json`：`used / window / breakdown`；`summary / summary_last_message_id / summary_update_time`。
- 指标由 `chat/main/metricsService.ts` 投影；`lastEventId` 是缓存水位，不是推送版本号。

`desk_message`：

- 字段：`id / session_id / parent_message_id / role / source / visible / status / content / attachments_json / error / started_at / ended_at / add_time / update_time`。
- 只存用户输入与助手最终输出；`parent_message_id` 指向本轮用户消息；不存 `turn_id` / Pi 原始 `data`，运行时历史由消息 + 事件重建。
- `started_at / ended_at` 是轮次起止时间并直接暴露 DTO；`add_time / update_time` 只做审计，不参与轮次耗时。
- `status`：用户消息 `completed`；助手消息 `running | success | aborted | error | truncated | ''`；`MessageStatus` 与 `StepStatus` 不混用。
- 助手最终正文只来自本轮最后一条 assistant 消息的 `text` 块；主进程兜底失败经 `appendTurnMessages` 追加提示并写 `error` 事件；Worker 重试耗尽写 error 备注随快照落库；用户终止追加中止备注并写 `notice`（`status=aborted`）。
- 长度截断（`stopReason=length`）与已产生正文后的传输中断按 `truncated` 收敛，不再续写；`desk_message.error` 写入系统截断说明（`runtime.truncatedNote`），原文 `stopReason` 不改，避免被状态归一连成 `error`。

`desk_message_event`：

- 字段：`id / session_id / message_id / event_type / status / step_no / llm_data / tool_data / token_data / notice / error / duration_ms / started_at / ended_at / add_time / update_time`。
- `event_type`: `model | tool | notice | retry | error`；`status`: `running | success | error | aborted | skipped | denied`。
- `step_no`：一轮内逻辑模型步骤；只有真实模型响应计步；`error` 写当前最大步骤号 + 1，`notice / retry` 附着最新步骤。
- `llm_data` 存模型请求 / 原始响应 / 上下文；`request` 仅开发者模式开启时存储，且写入前剥离 `messages` 中 image 块的 base64（保留 type / mimeType，`data` 替换为 `[image omitted]`，解析失败保留原文），关闭时写空串；`tool_data` 存工具结果；`token_data` 存 Token 分项。
- `notice` 存提示文本，`error` 存错误文本；事件只属于助手消息；用户终止写 `notice` 且 `status=aborted`，重试提示写 `retry` 且 `status=success`。
- DDL 含唯一部分索引 `u_desk_event_model_step_success(session_id, message_id, step_no) WHERE event_type='model' AND status='success'`，写入成功模型事件必须兼容该约束。
- 工具来源 `toolSource`: `builtin | mcp | rag`；知识库检索由主进程在提问前预执行，写 `rag` 工具事件并附着首个步骤（`step_no=1`），不来自运行时快照。

写入规则：

1. `startTurn` 插入用户消息 + 助手占位消息，轮次 +1。
2. 每次 checkpoint：`replaceTurnMessages` 同步模型 / 工具事件，更新助手最终输出。
3. 模型响应判定：有 `requestTrace` / `usage` / `durationMs` 之一；草稿与错误备注不生成模型步骤。
4. `usage` 事件实时写 `context_json`；成功模型事件更新步数 / Token。
5. 运行提示由 `appendTurnNotice` 写 `notice` 事件；主进程兜底失败由 `appendTurnMessages` 写 `error` 事件。
6. 删除消息在 IPC 层先执行 `onSessionRuntimeDiscard(sessionId)`；删除用户消息删整轮、删除助手消息只删自身与事件；删除命中摘要游标时清空会话摘要，随后 `rebuildSessionMetrics`。
7. 启动时 `settleInterruptedSessions` 将遗留 `running / waiting-confirm` 会话置 `failed`、`running` 事件置 `aborted`、`running` 消息置 `error` 并补 `endedAt`（详见 §7.3 重试与终止）。
8. 轮次终态事件（`done / error`）由主进程在最终快照落库与状态写入后统一下发（`harness/main/loop/turn.ts` 缓冲、`finally` 刷新），渲染层收到终态 `status` 后刷新已缓存会话消息，保证外部轮次（定时 / Bot / 后台队列）完成后无需重启即可看到落库内容。

历史重建：

- 用户消息来自 `desk_message`；助手响应与工具结果来自 `desk_message_event`；`llm_data.response` 存 Pi 原始 assistant 消息，历史直接复用原始响应。
- `llm_data.response` 与 `tool_data` 是历史来源，**不得清理**；只有 `llm_data.request` 可清理：仅开发者模式开启时存储并剥离图片 base64，关闭时置空；关闭开发者模式与软件重启由 `eventService#cleanupEventRequests` 统一触发清理（开发者模式关闭直接执行，开发者模式开启时数据库文件 >100MB 才执行），清理与 `VACUUM` 在 `chat/main/eventCleanupWorker` 异步执行，不阻塞主进程。
- `SerializedRuntimeMessages` 会剔除仅用于观测的 `requestTrace`；摘要游标使用持久化消息 ID，`listHistoryMessagesAfter` 按消息 ID 取增量。
- 历史窗口：`HISTORY_MAX_MESSAGES=50`、`HISTORY_MAX_CHARS=120000`，剔除 `thinking` 与悬空 `toolCall`，起点对齐真实用户消息；有摘要时保留全部增量且不做字符裁剪。
- 会话摘要触发：上下文使用率 ≥80% / 距上次摘要真实用户轮次 ≥20；转录上限 60000 字符、摘要上限 3000 字符（Prompt 软目标 1500 字）；长期记忆上限 3000 字符（Prompt 软目标 1500 字）；超长统一经 `common/shared/markdownClip.ts#clipMarkdown` 按行边界安全裁剪（代码围栏自愈、剥离尾部空标题）。
- `HistoryMessage / ProjectMessageGroup / ProjectMessages` 由 `harness/shared/ports.ts` 单一定义，`chat/shared/session.ts` 只 re-export。

### 4.4 数据与级联（硬）

- `schema.ts` / `ddl.ts` 成对同步，`src/main/db.ts` 聚合 DDL 与种子；启动时用内存库生成期望结构校验旧库，缺列 / 结构不兼容或打开失败时备份旧库后删除重建，不做字段级迁移；重建后尝试从备份恢复供应商与模型配置（`settings/provider/main/providerService.ts` 以只读连接读取备份）。
- SQLite 存储优化：启用 `auto_vacuum = INCREMENTAL`（已有库非 INCREMENTAL 需执行一次 `VACUUM` 生效）、`journal_mode = WAL`、`journal_size_limit = 32MB`；删除会话后，数据库主文件超过 256MB 时按 `freelist_count` 执行增量回收（`common/main/db#reclaimDatabaseSpaceIfNeeded`）；软件重启的请求体清理与压缩统一走 §4.3 的 `cleanupEventRequests`（异步逐条清理 `llm_data.request` + `VACUUM`）。
- SQLite 无外键级联：会话删除由 `chat/main/sessionService#deleteSession` 手动按事件 → 消息 → 会话级联，`chat/main/ipc.ts` 删除前调用 `onSessionRuntimeDiscard` 并清理终端；项目删除由 `plugin/project/main/ipc.ts` 编排（逐会话 discard + `deleteSession` 后删项目）。跨模块禁止读 `main/schema`，跨域统计 / 级联调所属域 `main/index.ts` 导出 service。
- 会话双绑定：`project_id / agent_id` 创建后不可改；能力只存 `desk_agent`；`trigger_type / schedule_task_id` 仅由主进程在调度或 Bot 创建会话时写入。

## 5. 服务端 / 主进程实现

### 5.1 主进程实现约定（service / schema / ddl / ipc / seed）

- `main` 是校验 / 归一 / 默认值 / 级联 / 状态机唯一权威，按域落 `main/{domain}Service.ts`、`ipc.ts`（只注册与转发）、`seed.ts`（可选）与 `index.ts`（主进程出口）；`schema.ts / ddl.ts` 成对并在 `src/main/db.ts` 聚合（持久化与级联规则见 §4.4）。
- IPC 实现遵守 §4.1 的三段式链路：`shared/ipc.ts` 定义通道常量，`main/ipc.ts` 只调用 `registerXxxIpc()` 注册转发，`preload/index.ts` 只暴露 `ipcRenderer.invoke` 白名单。
- 目录监听统一复用 `common/main/utils/directoryWatcher.ts`，域内只做校验与回调，禁止自写 `fs.watch`；例外：Git 项目监听在 `toolPanel/git/main/gitService.ts` 通过原生 `fs.watch` + `gitWatchRefs` 引用计数维护。
- 跨模块只经所属域 `main/index.ts` 导出 service 调用。

### 5.2 契约出口与 preload 暴露面

- `shared` 只放契约不写实现；`shared/api.ts` 是 preload 暴露面的镜像类型（签名 ≡ preload 暴露面）；`preload/index.ts` 只做 invoke 映射与白名单；渲染层经 `@modules/common/renderer/api` 访问。
- `main/index.ts` 是跨模块唯一入口；模块 `index.ts` 公共出口遵循 §1.4 最小暴露面（不导出表结构、SQL、内部协议、第三方 SDK 类型、缓存键）。

### 5.3 SKILL 导入实现

- 入口：`plugin/skill/main/import.ts#parseSkillMeta / commitSkillRoot`；`main/service.ts` 落位后登记，渲染层只展示结果（`SkillImportResultDialog.vue` 汇总成功 / 跳过与明细，禁止 `ElMessageBox.alert` 拼文本）。
- `SKILL.md.name` 必填、`description` 可空；禁止回退目录名 / 正文首段；禁止同名：目录名由技能名归一化，已存在即失败、不追加 `-2 / -3`，非 ASCII 名称用稳定哈希。
- 一个 Zip 可包含多个技能根，`listSkillRoots` 递归识别逐项导入；在线安装阈值统一在 `plugin/skill/shared/skillLimits.ts`，本地目录 / Zip 不做体积数量校验。

### 5.4 Agent / 记忆 / 内置工具目录

- `desk_agent` 持有指令、`skill_ids / mcp_ids / kb_ids`、内置工具分类开关：`fileTerminal / browser / computer / interaction`（落库单列 `tools`，JSON 数组只存开启的分类，顺序即 `AGENT_TOOL_KEYS`；新增分类不改表结构；`serializeAgentTools / DEFAULT_AGENT_TOOLS_JSON` 在 `plugin/agent/shared` 单一来源，service / seed / schema / ddl 共用）；MCP / SKILL / 知识库保留数据域，执行在 Harness。
- 新建会话必须选项目与 Agent；`agent_id` 创建后不可改；运行时能力只从绑定 Agent 读取。
- 权限来源唯一：`chat/main/sessionService.ts` 只从 Agent 取能力，禁止读全局工具开关或复制到会话；Agent 缺失报 `runtime.agentMissing`。
- Agent 保存 / 记忆变更不主动清理运行时，下一轮按装配指纹重新装配；默认内置 Agent（`builtin=1`）与被会话引用的 Agent 禁删。
- 长期记忆入口在「扩展中心 → 长期记忆」，按项目展示已有记录，不在 Agent 页另建。
- 「扩展中心 → 内置工具」是产品能力目录而非注册表镜像；只收录客户端自有、独立、用户可管理、不与 MCP / SKILL 重复的能力；分类固定 `fileTerminal / browser / computer / interaction`（`computer` 即电脑操控 / Computer Use）。
- 内置工具命名与 Pi 对齐：文件与终端固定 6 个工具 `read / glob / grep / write / edit / bash`（`glob` 查找文件、`grep` 搜索内容，均为只读），浏览器固定 3 个动作式工具 `browser_open / browser_read / browser_operate`，电脑操控固定 2 个动作式工具 `computer_read / computer_operate`；工具名、目录 `name`、步骤映射与步骤类型一一同步；新增或改名前先改 `harness/worker/tool` 再同步目录与 i18n。
- 项目面向新用户，不做历史兼容：工具改名、步骤类型与事件契约变更直接切换，禁止保留旧工具名别名、旧 key 兜底或兼容分支。

## 6. 前端 / 渲染层实现

### 6.1 渲染层落位与 store

- 渲染层禁止直接使用 `window.desk`（除 `common/renderer/api`）、`fs`、`child_process`；本地文件统一经 `toLocalFileUrl()` 转 `desk-file://`，新增类型同步 `common/shared/fileTypes.ts` 与 CSP。
- 依赖方向与公共入口遵守 §2.1-§2.2；页面、组件、composable、utils、store 落位见 §1.3 / §1.4。
- `STORAGE_VERSION` 仅结构不兼容时升级；默认值调整优先字段级归一化；localStorage 键统一由 `common/renderer/config/storageKeys.ts` 定义，格式 `desk:{domain}:{key}`，会话级前缀后接会话 key，禁止业务文件散落字面量。
- 会话消息按会话存于 `chat/renderer/store`（`messagesOf / setMessages / releaseMessages`），流式状态机直接写入对应会话数组，后台会话继续累积（面板挂载与回收规则见 §7.8）。

### 6.2 外壳与导航（硬）

- 结构：`Navbar` → `Sidebar`（`SidebarRail` + `SidebarContent`）→ `AppMain`。
- 导航单一来源 `shell/config/nav.ts`；新增板块同步 nav、SidebarRail、路由与页面；顶栏为首页图标 + 软件名（`appName` 优先）；对话页有标题时追加会话绑定 Agent 徽标 / 名称与页面标题，交互控件 `no-drag`，标题不重复侧栏操作；板块图标仅用于左侧图标栏。
- 图标栏固定 44px 只展示图标（不做悬浮展开 / 挤压内容），文案统一用 `DeskTooltip`（`placement="right"`）浮动提示；子菜单区经 `CollapseShell` `#prefix` 挂在图标栏右侧；每个入口只按自身路径高亮，禁止多个入口共用 `active` 布尔。
- 外壳不承载域逻辑与启动逻辑；域逻辑下沉模块，启动编排在 `useAppBootstrap.ts`。
- 跨「子菜单 ↔ 页面」选中态放所属域 store，不塞进 `layout`；设置子菜单顺序固定「常规 → 个性化 → 关于 →（分组线）供应商 → 运行设置」，默认定位「常规」。
- 应用中心入口在 nav 的 apps 板块，扩展中心子菜单顺序为 Agent / MCP / SKILL / 内置工具 /（分组线）知识库 / 长期记忆；Bot 作为内置应用注册在应用中心（应用市场 / 我的应用）。

### 6.3 设计变量（Design Token）与交互复用（硬）

- 设计变量（Design Token）指把设计决策统一起名的变量，**与登录凭证无关**：CSS 变量在 `common/renderer/styles/tokens.scss`（`--desk-*`，颜色、边框、圆角、字号、控件高度、动效时长、阴影、聚焦态等；颜色种子来自 `theme-presets.scss` 的 `--theme-*`）；JS 尺寸常量在 `common/renderer/config/layout.ts#LAYOUT`（顶栏 / 侧栏 / 面板宽度上下限、图片预览比例等）。组件只引用变量、不写死数值，换肤 / 改尺寸 / 统一交互态都通过改变量生效。
- JS 尺寸只取 `LAYOUT`，CSS 取 `styles/tokens.scss`；禁止魔法数；上限只在 `layout.ts` 推导（子菜单与工具面板都需为会话区保留 400px；面板宽度 0 = 按视口比例，正数 = 自定义像素）。
- 基线：顶栏 38、面板标题 36、图标栏 44；子菜单 240/150；工具面板 50%/150；文件树 240/150；会话区最小 400；窗口最小 900；笔记目录树默认 240 / 最小 150，工具栏 < 880px 时低频动作收进「更多」。
- 面板拖拽复用 `usePanelResize` + `PanelResizer`；折叠复用 `CollapseShell` + `useCollapseAnimation`。
- 页面标题区 `PageHeading` 标题 18px/600、说明 13px，分隔线与正文 28px 对齐；标题复用 `PageHeading`，工具条复用 `.desk-toolbar*`，顶栏按钮复用 `NavbarIconButton`，编辑器主题复用 `EditorThemeMenu`，空状态统一 `DeskEmpty`（`description / tip / size` + 默认插槽放操作，禁止散落 `el-empty`）。
- 布局对齐：设置页常规 / 个性化 / 运行设置列最大宽度 `--desk-chat-width` 且居中（`settings-pane-narrow`），快捷键行用底部分割线分隔；应用中心 / 市场网格 `repeat(auto-fill, minmax(300px, 320px))` 自适应列数、`justify-content: start`、容器最多 1400px，不固定列数。
- 图片放大预览统一复用 `ImageViewer`（封装 `ElImageViewer`，`MarkdownBlock` / `FileViewer` 共用），按原图比例与 `LAYOUT.imageViewer`（宽 80vw / 高 85vh 上限）计算默认展示尺寸，切「原始尺寸」恢复 1:1；禁止各处直接挂 `ElImageViewer` 或另写宽高规则。
- 面板标题栏一行承载「标题 + 操作」，禁止在其下再叠一条只放同组按钮的工具条；操作区 `flex: 1` 并允许换行。
- 工具面板 Tab 固定顺序：文件 → 浏览器 → Git → 终端 →（开发者模式）会话观测；关闭回退文件；面板按会话常驻并支持 `dock | focus` 布局（见 §7.8）。
- 弹层 `append-to-body` 并处理拖拽区；日期 / 时间统一 `el-date-picker`；控件高度取 `--desk-control-xs/sm/md`（24 / 28 / 32px；Element Plus 全局映射常规 32px、small 24px；顶栏图标按钮 `.icon-button` 28px、工具条按钮 `.desk-toolbar-btn` 24px、行内「⋯」更多触发器与文字按钮同为 32px），teleport 弹层用 `popper-class` + `:global()` 限定。
- 按钮层级：默认主按钮（`.el-button--primary` 非 `plain / text / link`）实心品牌底 + 反色文字（`--desk-btn-solid-*`），用于提交性动作（同屏尽量只保留一个主行动，独立表单区块可各自保留保存按钮）；`primary.is-plain` 保留浅品牌底 + 品牌边框 + 品牌字（`--desk-btn-bg / -border / -text`）；危险主按钮（`type="danger"` 非 `plain / text / link`）用危险色实心（`--desk-btn-danger-*`）；行内与次要动作用 `text / plain`；删除 / 清空等破坏性确认框必须传 `confirmButtonType: 'danger'`。配色分层 `surface-chrome` > `surface-panel` > `surface-content`，仅「子菜单 ↔ 正文」保留 1px 边框。
- 圆角 / 字号 / 等宽字体 / 动效 / 控件高度统一引用 `tokens.scss` 的 `--desk-radius-* / --desk-font-* / --desk-motion-* / --desk-control-*`，禁止散落魔法数；动效缓动统一 `var(--desk-motion-ease)`，全局保留 `prefers-reduced-motion` 降级；短提示统一 `DeskTooltip`（高对比深色气泡、最大宽 320px 可换行，配色取 `--desk-tooltip-*`），长文本 tooltip 复用 `.desk-text-popper`（浅色卡片），信息浮层共用 `--desk-shadow-popover`。
- 交互状态：标准输入框 / 文本域 / 选择器聚焦为单层 1px 品牌描边（`--desk-input-border-focus: var(--theme-brand)`），不叠加外发光；聊天 / Bot 输入容器（`.composer-box`）聚焦时外框用 `--desk-input-border-focus` 描边 + `--desk-focus-ring`（2px、品牌 12%）光晕；键盘焦点统一 `:focus-visible` 2px `--desk-focus-outline`，但必须排除 `input / textarea / select` 与 `tabindex="-1"` 容器（Element Plus 的 input 自带 `tabindex="0"`，否则会叠出方框）；图标按钮 / 工具条按钮禁用态取 `--desk-disabled-opacity`，表单控件禁用沿用 Element Plus 语义变量。
- 选中态：分段控件（`el-radio-button`）与分页当前页实心品牌底 + 反色字（`--desk-segment-active-*`）；主题卡片选中为 2px 品牌环 + 名称加粗，不加角标；侧栏当前项左侧 2px 品牌指示条并加粗字重。
- 表单与表格：表单标签 13px/500 次要色，必填星号与校验错误用危险色，错误文案 12px；表格表头 13px/500 表面色、行 hover `--desk-row-hover-bg`、当前行 `--desk-row-selected-bg`、全局 `tabular-nums`，数值列右对齐；行内操作：非删除的文字操作最多直接展示 2 个，更多低频操作（含编辑等）收进「⋯」更多菜单（带 `DeskTooltip`，菜单内删除项用 `divided` 分隔）；删除按钮固定排在末尾，与常规操作用竖分隔线隔开（`.desk-row-actions` 全局样式，仅非首项生效）；被截断文本必须配 `DeskTooltip` 或 `show-overflow-tooltip`。
- 对话区：Markdown 正文 15px/1.75；用户消息气泡取品牌 9% 混色 + `--desk-border` 细边、15px 字号，超过 12 行或 480 字折叠并提供「展开 / 收起」（行数由 `--bubble-lines` 传入样式）；运行时异常备注（`runtime.*Note`）只用危险色文字，不做块状装饰；失败正文与异常备注走 `error` 标记，截断 / 中止展示遵循 §7.7.3。
- 主题系统：`theme-presets.scss` 共 14 套（中性 3 → 冷蓝 3 → 青绿 3 → 暖色 2 → 紫粉 3），设置页固定 7 列 × 2 排；功能色在文件顶部给出浅 / 深默认值，预设只写与默认不同的覆盖项；`solarized` 已移除（旧值由主进程归一为默认主题）；含 `high-contrast` 浅 / 深高对比预设；主题卡片预览随当前外观渲染浅 / 深种子。

### 6.4 应用中心与业务页面

- 注册表 `appCenter/shared/registry.ts`；安装 / 启用 / 配置走 `desk_app_setting`；安装即默认启用，卸载后重装同样默认启用；我的应用与市场共用卡片与 `useAppActions.ts`，差异只在数据范围；`availability='building'` 的应用不可安装，卡片展示建设中并禁用按钮。
- 卡片固定：右上启用开关，底部左侧设置 / 安装 / 卸载，右下打开；一卡最多一个主按钮，卸载用次级危险样式。
- 子应用统一 `appCenter/apps/{appId}`，路由 `/apps/{appId}`，只经各自 `index.ts`；现有 `note`（笔记）、`toolbox`（工具箱）、`translate`（翻译）与 `bot`（Bot）；应用启用状态为唯一控制源，业务模块订阅 `appCenter/main#subscribeAppState` 同步运行时（Bot 停用即停巡检并中止当前对话）。
- 应用设置面板：appCenter 注册表 + `shell/appSettings.ts` 按 `appId` 登记；禁止反向依赖。
- 笔记复用 `DirectoryWatcher`（非递归 + 50ms 去抖）；`NoteTree.vue` 在挂载 / 卸载生命周期调用 `bindWatcher/unbindWatcher`，页面卸载时兜底 `dispose`；工具栏左右两段，宽度不足才出现「更多」，文章目录右侧可关闭，帮助为弹窗。
- 知识库页面：入口扩展中心 → 知识库（`/plugin/knowledge`），与 MCP / SKILL / 内置工具 / 长期记忆同级；列表与文档管理通过 `query.baseId` 切换，不新增路由。
  - 列表：名称 / 描述 / 嵌入模型 / 文档数 / 更新时间；搜索为前端过滤并重置分页；抽屉统一 720px，表单含嵌入模型与分片参数。
  - 文档管理：返回列表、查看目录、上传文档、全部向量化、向量检测；表格展示名称（不含扩展名）/ 类型 / 状态 / 分片数 / 更新时间。
  - 文档编辑抽屉：名称 + Markdown 正文；正文变化时主进程清空旧向量并回到未处理；向量检测仅对当前知识库执行，命中展示文档 / 分片 / 相似度 / 内容；文档名称统一不含扩展名，下载时由 `fileType` 补回，页面不再二次剥后缀。

## 7. 运行时与核心机制

### 7.1 Harness 边界与 9 组件（硬）

Agent 运行全部收敛在 `modules/harness`；`chat/main` 只落库，`schedule/main` 只触发与阻塞策略，`plugin/{agent,mcp,skill,memory}` 只存配置与数据。Bot / Translate Worker 为独立 `utilityProcess`（职责见 §1.1），仅复用 `@modules/harness/worker` 的 Pi 模型适配（`buildModels / resolveModel / completeText / textOf`），各自 Loop、事件协议、重试与进程边界保持独立；Bot 委派给项目的 Agent 执行统一经 Harness `runTurn`。

- Chat / Schedule 只经 `@modules/harness` 公共出口驱动，不持有 Loop 状态；配置模块禁止调用 `runTurn / abortTurn / evictAgent`、读写会话状态或决定 Loop 分支。
- 配置只落数据；装配指纹覆盖 Agent 指令、记忆、摘要、SKILL、MCP、资源权限、工具开关、模型与供应商，以及 `rootDir / skillsDir / language / reasoningLevel`；固定 9 组件，禁止新增第 10 个业务组件。
- Pi 模型适配唯一归属 `harness/worker/model/{build,invoke}.ts`：模型构建、请求头（`{session}` / UA / 本地免 Key / 默认 2min 超时）、模型解析、一次补全与响应文本提取（`textOf`）只实现一份，经 `harness/worker/index.ts` 公共出口提供给 Bot / Translate Worker；禁止在业务 Worker 复制 `buildModels / resolveModel / completeText / textOf` 或另建供应商配置类型。

| 组件 | main | worker | 职责 |
|---|---|---|---|
| Loop | `loop/turn.ts` | `loop/` | 一轮对话唯一入口：装配 → 执行 → 事件消费 → 结算 |
| Content | `content/{prompt,serialize}.ts` + `shared/content/history.ts` | `content/token.ts` | 提示词、历史裁剪、序列化、token 估算 |
| Session | `session/{status,summary}.ts` | `session/{runtime,summary}.ts` | 状态回写、Agent 缓存、摘要压缩 |
| Tool | — | `tool/` | 工具注册、装配、执行、沙箱 |
| Runtime | `runtime/{host,interaction,interactionPolicy}.ts` | `runtime/` | 进程托管、事件转发、交互配对、HITL、路径沙箱 |
| Model | `model/target.ts` | `model/{build,invoke}.ts`（经 `worker/index.ts` 公共出口供 Bot / Translate Worker 复用） | 模型构建 / 调用；请求 trace 由 worker loop 随消息携带 |
| Memory | `memory/trigger.ts` | `memory/generate.ts` | 记忆触发与生成 |
| Mcp | `mcp/index.ts` | `mcp/` | MCP 连接生命周期与工具装配 |
| Skill | `skill/index.ts` | `skill/tool.ts` | SKILL 索引注入与 `read_skill` |

- 知识库检索不新增组件：Loop 在 `startTurn` 后经 `HarnessDataSource.retrieveKnowledge` 预执行，自身只拼上下文与写 `rag` 事件；解析 / 嵌入 / 检索实现属于 `plugin/knowledge`；模型调用超时统一在 §7.3 约定。

### 7.2 会话数据按需加载（硬）

- 进入会话只加载正文：`api.session.conversation / getConversation` 返回 `desk_message`（`SessionConversation` 仅 `messages`）；正常命中缓存时不查 `desk_message_event`，仅当 `ensureSessionMetrics` 检测到水位落后时重建指标并读取该会话事件（指标列与最近成功模型事件上下文）。
- 展开会话过程按需异步加载：首次展开助手消息调用 `api.session.messageEvents(sessionId, messageId)`，只查询该消息事件并重建步骤（`processLoaded / processLoading` 标记缓存与加载态）；未展开不查询。
- 会话轨迹分页 `api.session.conversationMessages / getConversationMessages` 只返回消息正文（`SessionMessagePage` 不含 `events`），展开消息时再按消息加载事件，轮询只刷新正文与已展开消息事件。
- 内部聚合只取必要列：`buildHistory` 只选历史重建字段；指标聚合只选 `event_type / status / duration_ms / token_data`，上下文单独取最近一次成功模型事件，禁止聚合查询读取整会话 `llm_data / tool_data`。
- 聊天区与会话轨迹都不得在进入会话时一次性拉取事件正文。

### 7.3 重试、终止与超时（硬）

- 重试循环在 `worker/loop/index.ts#runPrompt`：`agent.prompt` 抛异常或 `stopReason=error` 才计失败；连续失败上限 5（首次 + 最多 4 次重试），间隔 3s（`loop/retry.ts`）；仅在未产生可见正文时重试，以「继续」提示续写同一 Agent 上下文，已完成工具结果不重放，多模态图片仅随首次 / 原始提问重发。
- `failures` 是连续计数：模型正常返回（非 `error`）时清零；`length` 不再续写，直接按 `truncated` 结束本轮；已产生正文后的传输 / 流异常同样按 `truncated` 收敛，不再续写（避免正文被拆到多个模型步骤：前半在过程区、后半在正文区）。
- 每次失败写 `retry` 事件（`sink({type:'retry'})` → 主进程 `appendTurnNotice`），只作过程片段；达到上限写 `error` 事件与可读原因并正常返回 `done`，主进程按成功分支置会话 `completed`，消息状态按 `error/errorMessage` 归一为 `error`；运行前 / 运行时异常走 `fail()` 才会置会话 `failed`。
- 成功 `stop` 直接 `done`；长度截断与已产生正文的传输中断按 `truncated` 结束并写截断说明；用户终止 `aborted` 追加终止备注；其余未知状态按 error 处理，不做「可重试 / 不可重试」分类。
- 终态事件（`done / error`）由主进程缓冲，待最终落库与状态写入完成后下发；`fail()` 也必须先落库再写 `failed` 状态与错误事件，避免渲染层回读到旧快照。
- 用户终止：`host.abortTurn` 置 `abortRequested` → 取消交互 → `abortAgent`（worker `abortedSessions` + `agent.abort`）；Loop 每轮迭代前检查 `isSessionAborted`，终止轮次不再展示 / 落库「调用失败」，`turn` 的 finally 写 `aborted` 状态与事件。
- 会话单轮互斥：同一会话已有运行轮次时再次发送只下发 busy 提示，不落错误轮次；运行时进程退出时 `runTurnRuntime` 返回 `interrupted: true`，主进程补写草稿、追加终止备注并把会话置 `failed`（`interrupted` 不是会话状态枚举）。
- 消息状态归一：`aborted > error/errorMessage > length(truncated) > 有可见片段(success) / 否则 error`（`shared/messageStatus.ts`）。

| 场景 | 默认 | 位置 | 行为 |
|---|---|---|---|
| 主对话模型请求 | 2min | `loop/index.ts#REQUEST_TIMEOUT_MS` + 共享 `worker/model/build.ts` 默认注入 | 超时按请求异常进入连续重试；调用方显式 timeout 时以调用方为准 |
| 摘要 / 记忆补全 | 2min（worker）；主进程 IPC 3min | `worker/session/summary.ts`、`worker/memory/generate.ts`、`host.GENERATE_REQUEST_TIMEOUT` | 失败只记日志 / 保留旧摘要，不阻断对话 |
| MCP 请求 | 6min | `host.MCP_REQUEST_TIMEOUT` | 覆盖 stdio 首次下载依赖 |
| 嵌入请求 | 60s | `plugin/knowledge/main/embedding.ts#EMBED_TIMEOUT_MS` | 单批嵌入超时按失败处理，文档状态置失败 |
| 终端 / Browser 工具 | 60s（可由 timeout 覆盖）/ 8s（≤30s） | `worker/tool/shell.ts`、`worker/tool/browser/tools.ts` | 工具自身超时，不进入对话重试；bash `maxBuffer` 2MB |
| 流式草稿落库 | 3s | `loop/turn.ts#DRAFT_PERSIST_INTERVAL` | 长回复中途异常仍可恢复已输出内容 |
| 应用退出 | 6s 进程退出等待 | `host.disposeRuntime` | 未完成运行返回 interrupted，主进程置 `failed` 并补终止备注 |

### 7.4 会话属性与提示词（硬）

| 属性 | 枚举 | 默认 | 约束 |
|---|---|---|---|
| `triggerType` | `manual` / `schedule` / `resume` / `bot` | `manual` | `schedule` 固定自主决策；Bot 委派会话为 `bot` |
| `resourcePermission` | `read-only` / `workspace-write` / `full-access` | `workspace-write` | 仅可查看 / 工作区内修改 / 完全权限 |
| `collaborationMode` | `ask-user` / `autonomous` | `ask-user` | 定时 / Bot 固定 `autonomous`；自主决策时审批自动拒绝、提问交回模型 |
| `runMode` | `chat` / `goal` | `chat` | 目标仅预留 |
| `status` | `idle` / `running` / `waiting-confirm` / `completed` / `failed` / `aborted` | `idle` | Loop 唯一对外状态，实时落 `desk_session` |

- 属性变化只落 `desk_session`，Loop 每轮读取；启动时把遗留运行态结算 `failed`。
- 提示词业务段落统一经 `harness/main/content/prompt.ts#buildSystemPrompt(SystemPromptSources)` 与 `#buildDynamicPrompt(SystemPromptSources)` 装配，静态段顺序固定：Agent 指令 → SKILL → MCP → 资源权限 → 工具约束 → 文件交付 → 人机交互 → 电脑操控；动态段（记忆 → 摘要）由 Worker 按 `systemPrompt + builtin.guide + dynamicPrompt` 顺序拼接，避免记忆 / 摘要刷新击穿静态前缀缓存；内置工具指南 `builtin.guide` 由 Worker 按实际装配结果追加，不属于 `SystemPromptSources`。
- `SystemPromptSources` 是业务提示词唯一数据源；不得把资源权限 / 工具字段移出或在 worker 另建提示词装配。
- `RunAgentInput` 同时下发 `systemPrompt` 与 `dynamicPrompt`；`runtimeFingerprint` 同时覆盖两者，记忆 / 摘要或配置变化后下一轮自动重建，配置模块不调用运行时清理。
- 知识库检索结果不是系统提示词：作为 `RunAgentInput.knowledgeContext` 只拼到首轮提问前，不进入 `buildSystemPrompt` 与装配指纹。

### 7.5 工具与沙箱（硬）

- 工具域固定：`fileTerminal / browser / computer / skill / interaction`；除 `skill` 恒启用外，其余四类按 Agent 开关。
- 工具元信息：`group / readOnly / resourcePermissions / maxOutput`；结果文本统一由注册表按 `maxOutput` 截断（`read_skill` 单独放宽到 150000，其余默认 50000；`requiresApproval` 字段当前仅声明未参与判定）。
- 内嵌浏览器 `<webview>` 的 `media`（摄像头 / 麦克风）与 `display-capture` 权限在 `toolPanel/browser/main/permissionPolicy.ts` 统一拒绝（`src/main/index.ts` 启动时调用 `applyWebviewPermissionPolicy()`），其它权限保持默认；避免页面占用摄像头触发系统提示。
- 浏览器工具固定 3 个（能力并入 `action`，禁止再按动作拆平行工具）：`browser_open`（只读：`goto / reload / back / forward / tab_list / tab_select / tab_close / wait`）、`browser_read`（只读：`read / snapshot / screenshot / inspect`，按动作运行时裁剪结果上限）、`browser_operate`（写：`click / fill / type / press / hover / drag / scroll / upload / dialog`）；元素定位优先 `browser_read` 的 snapshot 返回的 ref；`wait` 使用 `wait_url`，`dialog` 使用 `dialog_action`，避免与顶层 `action` / `url` 冲突。
- 电脑操控工具固定 2 个（`computer_read` 只读 / `computer_operate` 写，动作并入 `action`），详见 §8.5。
- 路径校验唯一闸门：`guardPath / guardPaths` → `hitl` → 主进程 → 渲染层；禁止自写路径判断。
- 权限档位：`read-only` 全局可读、禁止写 / 命令（该判断先于信任目录）；`workspace-write` 仅项目目录与系统临时目录直接写；`full-access` 全局读写。
- 信任域：技能库 `{dataDir}/skills` 在非 `read-only` 下写 / 命令免审批；敏感路径即使 `full-access` 也禁写，由 `protectedPathOf` 兜底。
- 一次工具调用一次审批；多个越界目标合并一张卡片；技能库整库可读、不弹审批；启用只决定提示词注入与 `read_skill` 可用（未启用技能时不装配 `read_skill`）。
- `bash` 先经 `detectDangerousCommand` 硬拦截危险命令（`rm -rf /`、`mkfs`、写裸设备、`shutdown / reboot` 等，命中直接拒绝并回填原因），再只对「写入用途」路径审批：重定向目标、写类命令（删除 / 创建 / 复制 / 就地改写 / 输出参数）的操作数；读取操作数全局放行。`cd / pushd` 只更新作用域目录（无参数视作 `~`，`-` / 动态展开保持原作用域），相对路径按当前作用域解析后再判越界，纯读取的 `cd 项目外 && ls` 不触发审批。路径识别只防误操作，不是安全边界；禁止叠加脆弱的只读命令白名单（`env` / `sort -o` / `awk system()` 等均可绕过），也不对 cd 后命令按只读白名单隐式判定写入。
- 生命周期支持超时 / `AbortSignal`；`close` 幂等；官方方案优先：`pi-mcp` / `pi-ai` / `pi-agent-core`。

### 7.6 人机交互（硬）

- 审批与 `ask_user` 内联在输入框位置（`InteractionPanel`），不用全局模态；按 `sessionId` 隔离队列，只展示当前会话，切回再展示。
- `collaborationMode='autonomous'` 在推送渲染层前由主进程结算，不进入渲染层队列；定时 / Bot 固定 `autonomous`。
- 权限审批淡红、`ask_user` 黄色，共用卡片；`ask_user` 1~10 题，逐题发起展示 `1/N`；每题 2~20 选项，标题 120 / 说明 2000 / 选项与自由输入 200 字，`allowOther` 默认 true。
- 请求类型固定 `type: question | approval`；结果状态固定 `answered | allowed | declined | autonomous | cancelled`，禁止再用 `submitted / denied / auto`。
- 审批只覆盖写入 / 命令（`action: write | command`）；读取全局放行，不进入审批。
- 取消只走显式路径：用户终止、删除会话、运行时释放 / 退出；配置变化、摘要、记忆不取消审批。

### 7.7 步骤模型与三块渲染区

#### 7.7.1 步骤聚合

- 全局模型 `chat/shared/step.ts`（`Step / StepItem / StepKind / StepStatus / StepTelemetry`）；构建 `chat/renderer/utils/turnSteps.ts#buildMessageSteps(message, events)`；展示注册表 `chat/renderer/config/stepView.ts`（标题 / 图标 / 参数摘要 / MCP 展示名）。
- 字段：`Step`：`id / turnId / stepNo / status / startedAt / endedAt / durationMs / telemetry / items`；`StepItem`：`id / kind / status / toolName / toolLabel / source / args / result / details / startedAt / endedAt / durationMs`。
- 步骤 = 一次 `model` 事件 + 同 `step_no` 的 `tool` 事件，不落库；`model` 事件建立步骤，写入状态 / 时间 / 耗时 / `telemetry`；从 `llm_data.response` 派生思考（未脱敏 thinking）与正文（text）；没有 thinking / text 时步骤只保留工具子项。
- `tool` 事件按 `step_no` 挂到同一步骤；步骤状态 / 耗时 / 起止时间 / `telemetry` 来自模型请求本身，工具耗时只记在 `StepItem`；工具失败或中止提升步骤状态；展示名 / 来源 / 参数摘要由 `stepView` 统一给出；知识库检索为 `ragSearch` 类型（`toolSource=rag`），附着首个模型步骤。
- 动作式工具步骤类型 `resolveToolStepKind(source, toolName, args)` 按 `args.action` 推导（`browser_open / browser_read / browser_operate` 映射到 `browser*`，`computer_read / computer_operate` 映射到 `computer*` 步骤类型；`computer_operate` 带 `steps` 数组时映射 `computerBatch`），调用方（`turnSteps` / `useToolView`）必须传入 `args`。
- `notice / retry` 附着当前最大步骤，不单独计步（中止提示 `aborted`，重试提示 `success`）；`error` 写入 `max(step_no) + 1` 作为末尾合成步骤（`error / aborted`）。
- 步骤内事件按 `startedAt` 稳定排序，同一时间保持构建顺序，不得依赖事件自增 id 表达时序；无事件但有 `message.content` 时兜底 1 个 answer 步骤，时间取 `message.startedAt / endedAt`。

#### 7.7.2 会话过程区（聊天 Event 区）

- `messageMapping.ts` 进入会话用 `mapConversation / mapAssistantBody` 只映射最终正文（`processLoaded=false`），展开过程后由 `mapAssistantEvents` 把 `Step[]` 拍平为 `MessagePart[]`；聊天区不渲染步骤标题，只按顺序展示思考 / 过程正文 / 工具。
- 思考与工具折叠且共用一个展开槽位；过程正文为 `processOnly` 文本；最终正文常驻；折叠内容用 `v-if`，不得用 `v-show` 让长思考 / 大工具结果常驻 DOM。
- 重载后 `error` 与中止类 `notice` 不进入过程区，由正文区展示 `record.content / record.error`；实时流阶段 `notice` 统一以 `processOnly` 追加展示。
- 摘要行：生成中始终平铺；完成后默认折叠为「已完成 / 已失败 / 已中断 / 已截断 + 耗时」；有过程时可展开；展开时分隔线放在最后一段过程之后、最终正文之前。
- 实时流：Worker 侧 `delta / thinking` 按会话 40ms 合批下发（非增量事件前先 flush）；渲染层 `stream.ts` 按会话维护 80ms 节流缓冲，直接写入该会话消息数组；`tool_start` 先把此前正文标记 `processOnly` 再插入工具；`tool_end` 按 `toolCallId` 回填；`error / done` 落定缓冲并清理 pending。

#### 7.7.3 会话正文区

- 最终正文只取 `record.content`，不拼接事件正文；`messageMapping` 对最后一条 `answer` 与 `record.content` 同源时跳过，`error / aborted` 轮次保留失败尝试正文。
- `refreshContent()` 只拼接非 `processOnly` 文本；复制、会话列表预览、轨迹消息摘要都只看该内容。
- `error / truncated` 标记最后正文为错误，无正文时用 `record.error` 补终态错误文本；`truncated` 有正文时在正文下方常驻展示 `record.error` 系统截断说明；`aborted` 且无任何片段时补终止备注；正文恰好是运行时异常备注（`isRuntimeNote` 匹配 `runtime.abortNote / interruptedNote / truncatedNote / thinkingOnlyNote`）时同样标记 `error`，以危险色文字展示。
- 失败 / 中止提示的唯一最终展示来源是 `record.content / record.error`；事件中的 `error` / 中止 `notice` 只供会话观测。

#### 7.7.4 会话轨迹区

- `SessionConversationPanel.vue` 复用 `buildMessageSteps` 构建「消息 → 步骤 → 事件」树，不得另写事件解析；步骤 = 一次模型请求 + 工具，选中步骤右侧展示模型请求信息（`telemetry`：模型 / 请求 / 响应 / Token / 上下文），事件详情不再重复展示。
- 即使步骤只有工具子项（模型响应只返回 `toolCall`），点击步骤也能看到该次模型请求信息。
- 交互：点击整行只更新右侧详情；展开 / 折叠只由左侧箭头负责；事件详情展示状态、耗时、参数、结果、details（工具标题复用 `stepDetail()`）；消息详情展示角色、状态、`startedAt / endedAt`、最终正文、错误，助手消息耗时显示在左侧节点 `meta`（`endedAt - startedAt`）。
- 分页按消息 ID 正序（每页 20 条，从第 1 页开始），展开态与选中态按 key 恢复；按需加载与轮询范围见 §7.2。
- `request / response / Token / 上下文` 只在会话观测展示，聊天区不展示。

### 7.8 最近会话 key 与面板 LRU（硬）

- 最近会话 key 只在对话页内维护，不持久化，上限 `RECENT_SESSION_LIMIT=10`；页面卸载即释放挂载与消息缓存，重新进入按库重读。
- 会话列表变化由 `shell/composables/useSessionLifecycle.ts` 统一校准并清理工具面板 / 聊天 UI / 浏览器会话的本地持久化状态。
- 粒度是**会话面板整体**：`ChatRegion`（消息区）+ `ToolPanelLayout`（工具面板）同生共死，不拆两套 LRU。
- `chat/renderer/pages/index.vue` 按 `useRecentSessions` 的 key 列表渲染最近会话面板（`v-show` 切显隐），当前会话移到队首，超出上限从队尾淘汰。
- 每个面板只绑定固定会话：`ChatRegion` 接收 `sessionId / sessionKey / active / projectRoot`，不得再从全局 `currentId` 推断消息。
- 消息按会话存于 `chat/renderer/store`（`messagesOf / setMessages / releaseMessages`）；流式状态机直接写入对应会话数组，后台会话继续累积。
- 淘汰或页面卸载时：未生成中的会话释放消息缓存；正在生成 / 排队 / 等待交互的会话保留运行时，结束或重新挂载后再回收。
- 只有激活面板运行输入框、人机交互、会话搜索、自动吸底、轮次轨测量与秒级计时；隐藏面板只保留已加载展示内容。
- 工具面板子工具首次打开后保持挂载（`v-show`）；工具面板未展开时不挂载具体工具，隐藏面板不刷新 Git / 文件 / 浏览器锚点 / 观测轮询。
- 工具面板支持 `dock | focus` 布局模式：focus 时占满正文区、隐藏正文区并禁用拖拽手柄，头部按钮切换最大化 / 还原，状态按会话保存。
- 多个面板可能监听同一项目：`DirectoryWatcher` 与 Git 项目监听必须引用计数，最后一个面板释放时才真正关闭。
- LRU 不等于长历史优化：首次打开长会话仍是全量渲染，需要时单独做分页 / 虚拟滚动。

## 8. 能力域与横切专题

### 8.1 调度（硬）

- 至多一次 + 阻塞策略：同一任务串行；复用会话按 `session_block_policy` 处理；每次触发写 `desk_scheduled_log`，`(task_id, slot_at)` 唯一（空 `slot_at` 除外）。
- 运行态不落库：运行标记 / 开始时刻 / 待强制请求只在 `schedule/main/runState.ts`；`last_*` 只写真实结果（运行开始时重置为 `idle`）。
- 全局并发上限 `scheduleMaxConcurrency`（默认 10）：超限时手动运行记 `failed`、定时触发记 `skipped`；`scheduleKeepAwake` 控制运行期间阻止系统睡眠；错过触发超过 60s 不补跑并受 `trigger_expired_policy` 约束。
- 状态词表：任务结果 `idle | success | failed | skipped`（`idle` 表示尚未运行）；运行日志 `running | success | skipped | failed`；两边统一使用 `skipped`。
- 巡检唯一兜底：单链 `setTimeout` + 10s 看护，异常续排、链丢失自愈；间隔取 `scheduleWatchdogInterval`（30~600s，默认 60）；超时取 `timeout_minutes`，超时先终止，再过 5min 仍未收尾或运行态无在跑轮次超过 5min 时强制结算。
- 调度器固定 croner：每任务一个 `Cron`，统一在 `schedule/main/taskJob.ts` 的 Map；表达式走 `schedule/shared/rule.ts#toCronerExpression`。
- 轮次统一 `turn-start`：手动与定时共用；渲染层以 `streamingIds` 去重，外部轮次补建消息并接入同一流。
- 无人值守在主进程结算：`harness/main/runtime/interactionPolicy.ts#resolveUnattendedInteraction`，审批 `declined`、提问 `autonomous`。

### 8.2 Bot（硬）

#### 8.2.1 归属、表与 Worker

- 归属：Bot 只在 `modules/appCenter/apps/bot`，不新增 Harness 组件；`shared/tools.ts` 唯一维护原生工具名 / 描述 / JSON Schema；`turn.ts` 负责对话与工具调用循环分发；`projectSession.ts` 唯一负责绑定项目会话解析（复用 / 创建）、归属校验与正文读取；`delegation.ts` 只做委派编排；`supervisor.ts` 负责巡检推进；`taskService.ts` 唯一读写任务表。
- 模型调用经 `main/runtime.ts` 懒启动独立 `worker/`（`entry / generate / loop/chat`），Pi 模型构建与调用复用 `@modules/harness/worker` 公共出口；Worker 不访问 DB、不直接读写主进程内部。
- 表：
  - `desk_bot`：全局单行，存身份 / 指令 / 记忆 / 模型 / 巡检间隔 / 项目绑定；启用以 `desk_app_setting`（appId=bot）为准。
  - `desk_bot_message`：`user | bot | notice`；`event_json` 存操作事件；`notice` 只用于系统级错误。
  - `desk_bot_task`：`plan_json / progress_json / status / timeout_minutes / progress_fail_count / replan_count`；当前步骤、百分比、摘要由 DTO 派生，不落库。

#### 8.2.2 操作事件与消息规则

- 操作事件：`BOT_EVENT` 单一定义，禁止散落字符串；只保留 `chat.reply / task.create / task.complete / task.summary`。
  - 对话消息带 `chat.reply`；创建任务追加 `task.create`（正文不足或省略时由 `buildTaskIntro` 按工作看板任务详情结构兜底）；任务完成汇总正文经 `messageService#appendChatReply` 一条消息携带 `chat.reply + task.complete + task.summary`。
  - 任务进度变化只刷新固定任务卡，不生成任何独立同步消息 / 事件卡；执行统一走任务委派，不保留项目会话直发事件与事件卡。
  - `event_json` 每项固定 `{ seq, eventType, eventValue, at }`；`eventValue` 只存定位信息（`taskId / sessionId` 等 JSON），禁止复制任务全文；解析统一走 `parseBotEventValue`。
- 发送任务：Bot 正文完整介绍任务（任务名称、目标、验收标准、有序步骤及每步项目 / 目标 / 验收，参考工作看板任务详情），并调用原生 `create_task` 工具；不得只发简短占位正文。
- 原生工具：`shared/tools.ts#BOT_TOOL_DEFINITIONS` 声明 `create_task / task_command / session_read`；Worker 经 Pi `tools` 下发并回传 `toolCalls`（含 `argumentsError`）；`turn.ts` 在主进程按工具名分发执行，工具结果以 `tool` 消息回填模型继续同一轮回答，单轮工具循环上限 `BOT_CHAT_MAX_TOOL_ROUNDS=5`；不保留 `bot-action` 文本代码块、漏块修复或双协议兼容。
- 对话中间态：流式 `text_delta` 实时推送；工具调用 / 工具结果不展示、不落 Bot 历史，只把最终正文与操作事件写入消息。
- 任务进度只刷新固定任务卡，不追加以对话消息 / 事件卡（见 §8.2.3 / §8.2.5）；`appendNotice` 仅用于系统级错误、阻塞提示与工具失败。
- 任务创建可靠性：Bot 对话模型输出上限 6000 tokens（超时 180s，Worker 默认单请求 2min；3 次尝试 / 间隔 3s），Prompt 要求完整任务介绍正文与 `create_task` 工具调用缺一不可，保留 `buildTaskIntro` 兜底；工具轮数到达上限时停止继续执行并保留已有正文或提示 `bot.error.toolRoundLimit`。
- 上限常量：对话历史窗口 40 条、单任务步骤上限 20、单条消息操作事件上限 50、任务展示步骤最多 20；详见 `shared/contracts.ts`。

#### 8.2.3 巡检与推进规则

- 巡检是主进程事件循环里的单链 `setTimeout` 状态机（`supervisor.ts`），非独立线程：间隔取 `inspectionIntervalSeconds`（默认 10s，范围 5~600s），每轮最多同时推进 `BOT_MAX_CONCURRENT_TASKS=5` 个任务并用 `inFlight` 去重；配置保存后 `resyncBotSupervisor` 立即重排；另有 `BOT_INSPECTION_GUARD=10s` 看护定时器，超过「间隔 + 30s」未巡检时补跑一次。
- 空巡检（无 `pending / running` 任务）只更新 `lastRunAt`、执行一次 `listRunnableTasks` 查询并重排下一轮，不调模型、不读写会话；Bot 应用未安装或停用时 `schedule()` 不排链（`nextRunAt=0`），不得忙等或轮询会话。
- 单任务一次只推进一步：未规划 → `planTask` 落计划；当前步骤 pending → `delegateStep`；running 且 `isTurnRunning` → 等待；子会话空闲 → 读取最后一条 assistant 正文调 `reviewStep`；通过结算并 `notifyTask` 刷新固定卡片；最后一步进入完成流程；重试复用同 `sessionId`（步骤尝试上限 3，项目 / Agent 变更或会话缺失才新建）；replan / 连续处理失败均上限 20；`timeoutMinutes` 超时直接失败并刷新卡片；进度 / 重试 / 失败等只刷新固定卡片，不写同步消息。
- 会话状态感知：Harness `onSessionStatusChange` 在 `setSessionStatus` 后通知订阅者；Bot 巡检启动时订阅、停止时取消。状态变化按 `sessionId` 定位运行中任务步骤：`waiting-confirm` 只提示一次（`bot.notice.sessionBlocked`）并刷新任务，`running` 刷新任务，`completed / failed / aborted` 刷新任务并 `deferTaskInspect` 触发验收；Bot 会话 `triggerType='bot'` 固定 `autonomous`，审批 / 提问由主进程无人值守结算。
- 及时推进：`delegateStep` 的 `runTurn` Promise 落定（`finally`）立即 `runBotTaskNow`；规划完成、步骤通过、步骤重试、重规划后经 `deferTaskInspect`（`setTimeout 0`，让出 `inFlight` 清理窗口）立即推进；巡检保留作重启恢复 / 超时 / 失败兜底。
- 任务会话复用：单任务针对同一项目只维护一个会话；统一经 `projectSession.ts#resolveTaskSession` 解析（步骤可选 `sessionId` 优先，其次当前步骤会话，再次同任务历史步骤会话，要求会话存在且项目 / Agent 与绑定一致，缺失或绑定变更才新建），`delegation.ts` 不重复实现创建校验；任务级重试重置进度后重新执行。
- 委派提示词完整输入：任务标题 / 目标 / 验收、当前步骤标题 / 目标 / 验收与进度、历史步骤进展、上次反馈以及会话复用说明一次性下发，保障复用会话时信息完整传递。
- 完成流程：全部步骤通过后先 `completeTask` 落终态，等待 `summarizeTask` 读各步骤子会话最后一条 assistant 正文与步骤进展生成汇总正文（模型失败回退步骤摘要），经 `appendChatReply` 写一条消息携带 `chat.reply + task.complete + task.summary`，随后 `notifyTask` 驱动 Dock 卡片按 §8.2.5 处理；汇总正文落库前卡片显示「正在汇总任务结果」。普通对话回复走 Markdown，不得把 Bot 动作折叠后再另发独立卡片形成两套链路。

#### 8.2.4 项目会话与历史隔离

- 项目会话统筹：Bot 对话上下文只通过绑定项目逐个查询会话（`listSessionsByProject`，每项目最多 20 条：`sessionId / 标题 / 状态 / 触发 / 更新时间`），禁止全量读取会话或透传非绑定项目会话；所有执行统一经 `create_task` 任务委派，禁止绕过任务直接向会话发消息（工具仅 `create_task / task_command / session_read`）。
- `session_read` 按 `sessionId` 读取绑定项目会话正文：可见用户 / 助手消息，超 12000 字仅保留最近部分，作为工具结果回填后继续同一轮模型回答；中间动作与工具结果不展示、不落 Bot 历史；会话解析 / 复用 / 创建统一走 `projectSession.ts`，渲染层不直连 chat 主进程内部。
- 历史隔离：`listMessagesAfter` 与 `toChatMessages` 只放行用户消息、带 `chat.reply` 的对话回复与 `events.length === 0` 的 Bot 消息；任务同步消息不进入模型上下文；动作执行失败经 `appendNotice` 追加后必须推送渲染层。

#### 8.2.5 渲染

- 入口：应用中心「应用市场」安装并启用 Bot 应用后，经 `/apps/bot`（`?tab=chat|tasks|config` 切换会话 / 工作看板 / 运行配置）进入；应用启停由 `desk_app_setting` 统一控制（`bot/main/appState.ts#isBotEnabled`），配置页不再保留独立启用开关；导航与文案走 `appCenter/apps/bot/i18n`。会话页参考普通会话的消息宽度、导航刻度与输入区，只保留 Bot 对话能力（模型切换、推理强度、发送队列、停止）。
- `BotMessageItem`：`chat.reply` / `task.summary` → Markdown 正文；`task.create` / `task.complete` 不在消息正文内联；不保留会话操作事件卡与任务进度事件卡。
- `BotTaskCard` 从任务表实时读，随 `onChanged({ type: 'task' })` 刷新；固定展示在会话区底部 `BotTaskDock`（输入区上方、不随消息滚动、无全宽分隔线）：头部状态圆点 + 标题 + 状态胶囊 + 进度 / 步数，细进度条，当前步骤条（规划中显示动效、运行显示当前步骤与项目、终态显示结果），点击头部展开步骤时间线（步骤状态 / 项目 / 验收摘要 / 打开子会话）。
- Dock 多任务：顶部任务标签行（仅 >1 个任务时显示）支持切换，新任务创建自动选中；同一时刻只展示选中任务的一张卡片，任务按 id 固定排序、进度更新不跳动；终态保留卡片并缓慢闪烁 5s（CSS `1s ease-in-out 5` + 定时器兜底，以 `animationend` 结束）再移除；选中项移除后自动切到最新活跃任务，旧历史已完成任务不进 Dock；面板卸载时清理退出定时器。
- 流式隔离：`store.streaming` 只由当前对话占位消息（`streamingMessageId`）的 delta / 完成事件控制；后台任务完成汇总消息（`task.summary / task.complete`）只入消息列表，不得提前结束流式态、触发发送队列或导致 busy 卡住；`loadTasks` 按请求序号只采用最后一次结果。
- 工作台按状态查看任务与步骤进展，详情抽屉只读；配置页负责身份 / 记忆 / 模型 / 巡检间隔 / 项目绑定；视觉复用 `--desk-*` 设计变量与紧凑面板密度。
- 文案全部在 `appCenter/apps/bot/i18n`：事件名走 `bot.event.*`，任务 / 步骤状态复用 `bot.task.status` / `bot.task.stepStatus`，禁止硬编码中文。

### 8.3 知识库（RAG）（硬）

- **归属**：知识库 / 文档 / 分块、文件解析、嵌入调用与检索实现全部在 `plugin/knowledge`；Harness 只经 `HarnessDataSource.retrieveKnowledge(baseIds, query)` 调用，不读知识库表、不实现向量算法；不新增第 10 个 Harness 组件。
- **存储**：`desk_knowledge_base`（嵌入供应商 / 模型、分片与检索参数）、`desk_knowledge_doc`（名称不含扩展名、解析正文、状态 0/1/2）、`desk_knowledge_chunk`（正文 + Float32 BLOB + 维度）；原文件落 `<dataDir>/knowledge/{baseId}/{docId}.{ext}`，上传临时文件落 `.tmp/`。
- **参数**：常量统一在 `plugin/knowledge/shared/contracts.ts`；默认分片 500 / 重叠 50 / TopK 5，范围 100~2000 / 0~499（且小于分片）/ 1~20；单文件 ≤20MB、正文 ≤2M 字符、注入上下文 ≤8000 字符、单条命中展示 ≤4000 字符；文档扩展名白名单 `md / txt / doc / docx / ppt / pptx / pdf`。
- **上传**：只走主进程系统对话框；先复制到临时目录解析，入库后移动到知识库目录；移动失败回滚文档记录；批量上传单文件失败不阻断其它文件，结果汇总 `docs / failed`。
- **向量化**：按分片批量调用 OpenAI 兼容 `/embeddings`（每批 16、超时 60s）；成功覆盖写入分块并记 `chunkCount / status=vectorized`，失败清空分块并记 `failed`。嵌入模型或分片参数变化时清空旧向量并把全库文档重置为未处理；TopK 变化只影响检索。
- **检索**：按库取 TopK、余弦相似度排序后全局合并并限制注入正文总量，只参与 `embedding_dim` 与查询向量维度一致的分块；单库失败返回 `degraded`，不影响其它库；向量检测 `search` 只查单库并要求成功，失败直接报可读错误。
- **运行时注入**：每轮 `startTurn` 后、运行时下发前检索 Agent 的 `kbIds`；命中片段格式化后拼到首轮提问前（重试续写不重复注入），不进入系统提示词与装配指纹；检索过程写 `rag` 工具事件与降级 `notice`，聊天区展示为「查询知识库」步骤。
- **Agent 与种子**：能力只存 `desk_agent.kb_ids`（JSON 数组），保存时过滤已删除的知识库，运行时只读绑定 Agent；知识库表为空且存在 Ollama 嵌入模型时创建默认知识库，找不到模型则跳过，不阻断启动。

### 8.4 翻译应用（Translate）

- **归属与边界**：仅在 `appCenter/apps/translate`（`shared / main / preload / worker / renderer / i18n`）；设置复用 `desk_app_setting`（`appId=translate`），不建表、不读写会话、不参与 Agent 运行时；仅 `chat` 模型可选。
- **Worker 与 Loop**：`main/runtime.ts` 懒启动独立 `utilityProcess`（`worker/{entry,loop}.ts`），单轮流式翻译、支持按 `requestId` 中止，最多尝试 2 次（1 次重试，间隔 800ms，超时 2min / 8192 tokens）；不持有会话状态，不与 Harness / Bot Loop 合并。
- **模型适配**：Worker 仅从 `@modules/harness/worker` 引用共享 `resolveModel`，供应商配置使用唯一 `ProviderModelConfig`（复用规则见 §7.1）；主进程经 `settings/provider/main#resolveSessionModelTarget` 校验供应商 / 会话模型并结合 `toProviderModelConfig` 生成运行时配置。
- **协议与错误**：`shared/protocol.ts` 的 `TranslateWorkerInput` 携带 `provider / modelId / language / systemPrompt / userText / temperature / maxTokens / timeoutMs`；模型未找到等错误经共享 `resolveModel` 按 `language` 输出 i18n 文案；流式事件固定 `delta / done / aborted / error`，按 `requestId` 关联。
- **流程**：`translateService.ts#startTranslate` 校验入参 → 解析启用供应商下的 `chat` 模型 → 组装翻译系统提示词 → 下发 Worker；流式增量推送渲染层，不落库。

### 8.5 电脑操控（Computer Use）（硬）

- **归属**：能力实现归 `modules/plugin/computer`（`shared` 契约 / `main` 按职责拆 `computerService` 编排、`displayService` 显示器与截图坐标、`inputService` libnut 输入模拟与按键解析、`overlayService` 操作浮层状态与急停、`permissions` 权限查询与校验 / `preload` 权限与浮层 API / `renderer/ComputerOverlay.vue` 操作状态浮层组件），工具定义归 `modules/harness/worker/tool/computer`，浮层挂载在 `chat/renderer/components/ChatRegion.vue` 会话区域右上角，权限展示卡片归 `modules/settings/settings/renderer/components`（运行设置页），协议走 `harness/shared/protocol` 的 `computer-action` / `computer-action-result`，主进程 `harness/main/runtime/host.ts` 转发并 30s 超时兜底；不新增 Harness 组件、不新增业务表。
- **工具**：`computer_read`（只读，三档权限：`screenshot` 默认 / `displays` / `cursor`）与 `computer_operate`（写，需工作区内修改及以上：`move / click / drag / scroll / type / key / wait`）；`executionMode='sequential'`；统一使用截图坐标方案（不引入 Accessibility 结构操作）；单动作用 `action`，确定性连续动作（如填表）可用 `steps` 批量 1~5 步（各步共用同一 `screenshot_id`、可包含多次坐标动作与 `wait`，整批组装为一个主进程 `batch` 动作按序执行、步骤间 20ms 间隔，批内暂不使截图失效、结束后统一失效并只截图一次）。
- **截图与坐标**：使用 Electron `desktopCapturer`，按显示器逻辑尺寸归一化到最长边 1568px（先缩放再给模型，避免 API 二次缩放），默认 JPEG（质量 90，编码 / 传输更快，异常回退 PNG）；坐标空间为截图图片像素空间，按 `显示器逻辑尺寸 / 截图尺寸` 等比换算全局坐标，支持 Retina 与多显示器（编号 1 起始、主屏为 1）。
- **观察绑定**：每次截图生成 `screenshot_id`（`sc_{seq}`），记录显示器与实际尺寸；同一显示器新截图或输入动作后旧令牌立即失效；`move / click / drag` 与带 `x/y` 的 `scroll` 必须携带最新 `screenshot_id`，缺失 / 过期报错并引导重新截图；动作后默认等待 `settle_ms`（150ms，0~2000）再返回新截图与新 `screenshot_id`，`capture=false` 可关闭。
- **输入模拟**：直接依赖 `@nut-tree-fork/libnut-{darwin,linux,win32}@2.7.5`（精确版本，按平台延迟动态加载，失败返回可读错误不阻断启动，不引入 nut-js / jimp 等无关依赖），截图不依赖原生键鼠模块；`click / drag / scroll` 移动光标后短暂等待并自动还原用户原光标（用户移动鼠标时尊重用户位置，避免抢占鼠标）；`click` 直接传坐标无需先 `move`；`type` 纯 ASCII 短文本（≤200 字符）分段键盘事件，长文本 / 非 ASCII / 换行走剪贴板粘贴并恢复原剪贴板全部格式；`drag` 插值移动并 finally 释放按键；`wait` 可被 `AbortSignal` 中断。
- **操作浮层与急停**：状态与定时器在 `modules/plugin/computer/main/overlayService.ts`（`computerService#performTrackedComputerAction` 托管开始展示 / 单步结束收起），经 `computer/main/ipc.ts` 暴露 `getOverlayState / onOverlayState / stopOverlay`，由 `renderer/ComputerOverlay.vue` 在 `ChatRegion.vue` 会话区域内 DOM 渲染（`position:absolute; top:12px; right:16px`），不再创建独立 BrowserWindow，随应用窗口层级自然遮挡不会穿透其它软件；仅对会改变界面的操作动作展示（`displays / cursor / screenshot` 不展示），单步结束延迟 450ms 收起且最短展示 700ms（批量步骤连续时保持不闪烁），`run-done / run-error / abort / 运行时退出 / 释放运行时` 立即收起；含「停止操控」按钮与全局急停快捷键（mac 默认 `CommandOrControl+Shift+Escape`，Windows 优先备选 `CommandOrControl+Alt+Shift+Escape`）；浮层文案走 `computer.overlay.*`。
- **系统权限**：macOS 截屏需「屏幕录制」、输入需「辅助功能」；未授权时工具运行时直接报错拦截；权限状态检测、去授权（系统设置深链 / 首次触发系统弹窗）、重新检测（窗口聚焦自动刷新）与重启提示统一收口在「设置 → 运行设置」的电脑操控权限卡片；Agent 配置里的「电脑操控」只做工具关联开关，不做权限检测、不阻断保存。安装版授权名称为 `XXL-AI-Desk`；开发模式由 `npm run dev` 直接运行时为 `Electron`，从 IDE / 终端启动时 macOS TCC 归属到对应 IDE / 终端（`AUTHREQ_SUBJECT`），卡片在开发模式下展示该提示而不提示选择 Electron，运行时错误文案仍用 `permissionAppName()`（开发模式 `Electron`、安装版 `XXL-AI-Desk`）；Windows / Linux 无需系统授权。
- **隐私与落库**：截图 base64 只回填模型上下文；事件只落文本摘要与 `screenshot_id / 显示器 / 尺寸` 等 metadata，不落截图；日志不记录屏幕 / 剪贴板内容；提示词段落 `harness.prompt.computer` 仅在开启电脑操控时下发（先截图、传 `screenshot_id`、单动作 / 确定性 `steps` 批量、不可逆操作先确认）。
- **文案**：电脑操控能力与工具运行期文案统一在 `plugin/computer/i18n/{zh,en}.json`（顶层命名空间 `computer.display / permission / point / screenshot / cursor / action / overlay / batch`；提示词段落在 Harness 的 `harness.prompt.computer`），不放进 `common/shared/i18n/locales`；`src/main/i18n.ts`、`harness/worker/i18n.ts`、`renderer/src/shell/i18n/index.ts` 组合根注册。
- **打包**：`electron-builder.yml` 按平台排除非目标平台 `@nut-tree-fork/libnut-*`（mac 排除 linux / win32，win / linux 排除 darwin / 另一平台），win / linux 额外排除 `@nut-tree-fork/node-mac-permissions`，并剔除 libnut 构建期 ninja / `.lib` / `.exp` 产物；原生 `.node` 自动解包；新增同类依赖须同步三平台排除规则。
- **后续演进**：原生 Accessibility / UI Automation 结构优先、按应用授权与窗口感知、后台事件注入、区域放大。

### 8.6 会话文件与卡片（硬）

- 上传只走主进程系统对话框：`api.fs.upload(projectId)` → 复制到 `<project>/tmp`；同名生成 `name (1).ext`，不覆盖；上传源路径不得由渲染层传入。
- 允许类型由 `common/shared/fileTypes.ts#FILE_KIND_EXTENSIONS` 单一来源派生（图片 / 音频 / 视频 / 文本 · Markdown / PDF / Office）；文件域只选择允许分类子集，不另维护扩展名清单。
- `WorkspaceFile { name, path, size, kind }` 由 `common/shared/fileTypes.ts` 单一定义；Harness / chat / file 只引用，不另建附件 DTO。
- 附件存 `desk_message.attachments_json`；消息正文保持用户原始输入，模型输入只在 `common/main/utils/attachmentContent.ts#buildAttachmentPrompt` 单点生成。
- 多模态会话模型（标签含 `multimodal`）：工作区内真实图片且 ≤10MB 时读取为 base64 `image` 内容块直传 LLM；非图片、非多模态、超限 / 读取失败 / 越界一律回退为工作区相对路径块，由 LLM 用工具读取；多模态图片不重复附带路径块。
- 当前轮由 `harness/main/loop/turn.ts` 调 `buildAttachmentPrompt` 组装 `RunAgentInput.text/images`；历史由 `chat/main/sessionService.ts#buildHistory` 按当前模型 `multimodal` 还原（`listHistoryMessagesAfter(sessionId, afterId, multimodal)`）；摘要 / 记忆历史默认不内联图片。
- 只有 `attachments_json` 中的上传附件参与模型输入装配（多模态直传 / 路径块）；正文中手写的相对路径只作为普通文本，不会自动识别为图片内联（与云版一致）。
- 发送前 `chat/main/sessionService.ts#validateSessionAttachments` 校验位于会话项目根内且为真实文件，`kind` 在主进程按扩展名重算，不信任渲染层。
- IPC 传附件前必须转普通对象，禁止 Vue 响应式代理（否则报 `An object could not be cloned`）；`dispatchRound / dispatchBackground` 统一转换。
- 输入框移除附件时同步回收刚上传的 tmp 副本；重复选择同名且同体积文件时提示并回收新副本；待发送附件与草稿属于会话级 UI 状态（`chat/renderer/store/ui.ts`），切换会话保留，提交时立即清空（不等 IPC 结果）。
- 不做拖拽上传、Office 在线预览；图片多模态仅作为模型内容块直传，不在界面内联展示。
- `FileCard`（输入框待发送 / 用户消息）：类型徽标 + 文件名 + 体积 + 下载图标；整卡是下载按钮（点击下载，可移除时右侧独立移除按钮）；移除即回收 tmp 副本（上传与重复文件规则见本节上文）。
- 助手正文中的工作区文件链接由 `MarkdownBlock` 渲染为 `.md-file-card`，提供预览 / 下载两个下划线文字入口，整卡不可点击、无手型；输入框 / 用户消息 / Markdown 三处卡片高度一致（徽标 22px + 上下内边距 3px），CSS 各域独立维护、只保持数值一致，不抽公共样式文件。
- 助手交付文件约定项目相对路径的 `[文件名](相对路径)` 或 `![描述](相对路径)`；提示词段落 `harness.prompt.fileDelivery` 仅在存在工具（内置 / 技能 / MCP）时下发，渲染层不解析裸文本路径。图片 / 音视频 / 独立媒体链接与 raw HTML（`img` 的 `src`、`video/audio/source/track`、`a[href]`）都按项目根解析为 `desk-file://`，本地链接点击走系统默认应用打开。
- 下载走系统「另存为」（`api.shell.saveFile`），主进程校验源路径属于已登记本地根目录，取消返回空串、不提示错误；文件名超长省略，悬停展示完整路径。
- `platform/main/localFileProtocol.ts` 的 `desk-file` 协议：路径非法 400、越界 403、文件不存在 404（`net.fetch` 前先 `stat` 并捕获异常，避免未处理 `ERR_FILE_NOT_FOUND`）、Range 响应 206 / 416。

### 8.7 会话观测

- 入口：右侧工具面板「会话观测」，仅开发者模式展示；数据始终可用，隐藏只停止轮询。
- 内层固定 2 Tab：**会话信息**（设置 / 统计 / Token / 上下文 / 摘要；统计与 Token 直接读 `chat.sessionMetrics / tokenUsage / contextUsage`，摘要走 `desk:observation:summary`，支持手动编辑摘要）与**会话轨迹**（见 §7.7.4）。
- 不存在独立 `desk_llm_trace` 表，也不再维护「模型通讯」独立 Tab；会话轨迹见 §7.7.4，轮询仅当前 Tab 可见。
- `llm_data.request` 开发者模式开启时落库前剥离 image 块 base64（`[image omitted]`），关闭时写空串；关闭开发者模式或重启时数据库 >100MB 触发异步清理请求体并 `VACUUM`；`response` / `tool_data` 保留原始数据供历史与轨迹复用。

## 9. 校验清单

**设计原则不过，其余视为未通过。** 各项细则以正文对应章节为准，此处只列必查项，避免重复展开。

### 9.1 设计原则

- [ ] 逐条符合 `AGENTS.md` 第三节「设计原则」，无预建抽象、无重复实现、无单行 wrapper / 纯 re-export。

### 9.2 结构与流程

- [ ] 结构符合 §1.2（仅两级模块、分组壳在同名子目录、无三级嵌套 / 第五分组）；分层与依赖符合 §2.1；跨模块只走公共入口；模型适配（§7.1）与供应商配置唯一来源，未在业务 Worker 重复实现。
- [ ] 删除功能同步清理组件 / composable / 导出 / i18n / 样式 / 文档，无兼容分支残留。

### 9.3 数据与实现

- [ ] 持久化符合 §4.4：`getDb()` 唯一出口（旧备份只读恢复除外）；`schema.ts / ddl.ts` 成对；启动结构校验与备份重建、供应商恢复、SQLite WAL / 增量回收、删除级联与运行时清理均按约定实现。
- [ ] 契约与 i18n 符合 §4.1：通道 / ISO / 布尔归一 / zh-en 成对 / 无硬编码中文；供应商 Key 不进日志。
- [ ] 会话模型符合 §4.3：消息 / 事件字段与状态、唯一部分索引约束、启动遗留状态结算、删除消息摘要清理、历史窗口与摘要阈值、`llm_data.request` 清理规则、按需加载（§7.2）均正确；终态事件在最终落库与状态写入后下发，渲染层终态刷新已缓存会话消息。
- [ ] 文件 / 附件 / 模型元数据符合 §4.2 与 §8.6（上传路径、类型白名单、多模态分支、历史还原、IPC 传纯对象、卡片下载与 tmp 回收）。
- [ ] 外壳与界面符合 §6.2-§6.4（顶栏结构、Tab 顺序、布局模式、卡片按钮位置、`building` 状态、笔记监听）；观测符合 §8.7；文件卡片与知识库页面符合 §8.6 / §6.4。
- [ ] 工程规范符合 §3.4（scoped、别名层级、剪贴板统一、无调试残留）。

### 9.4 运行时与能力域

- [ ] 会话面板符合 §7.7-§7.8：步骤聚合唯一走 `buildMessageSteps`；正文 / 过程 / 轨迹渲染规则、消息详情字段、LRU 上限 10、`dock | focus`、工具面板 Tab 顺序、`useSessionLifecycle` 统一清理均符合。
- [ ] 重试 / 终止 / 超时矩阵符合 §7.3；`interrupted` 仅作为运行时结果而非会话状态；长度截断与已产生正文的传输中断按 `truncated` 收敛不续写，截断说明在正文区展示；流式增量 Worker 40ms / 渲染层 80ms 合批正确。
- [ ] 提示词与装配指纹符合 §7.1 / §7.4（含 `builtin.guide` 追加与指纹字段）；工具沙箱符合 §7.5（危险命令拦截、权限与信任域顺序、bash 超时 / maxBuffer、`read_skill` 上限）；交互符合 §7.6。
- [ ] 调度符合 §8.1（唯一性、并发上限、keep awake、错过触发、5min 悬挂结算、巡检兜底）；Bot 符合 §8.2（事件 / 工具 / 历史隔离 / 上限 / 巡检推进 / Dock 渲染）；知识库符合 §8.3（归属、扩展名、维度匹配、RAG 注入）；翻译符合 §8.4（独立 Worker、最多尝试 2 次、不落库）。

### 9.5 交付与联调

- [ ] 打包与交付符合 §3.5，变更同步点按 §2.4 核对；`type-check`、`build` 通过，完成 §3.2 手工验证。

## 10. 参考实现

### 10.1 架构与公共

- 架构 / 公共：`common/{main/utils/directoryWatcher,main/db/index,shared/fileTypes,shared/markdownClip,renderer/config/storageKeys,renderer/utils/clipboard}.ts`、`common/renderer/components/{CollapseShell,CodeEditor,DeskEmpty,ImageViewer,MarkdownBlock}`

### 10.2 Harness

- Harness：`harness/main/{loop/turn,session/status,runtime/host,content/prompt}.ts`、`harness/worker/{entry,index,loop/index,model/{build,invoke},tool/registry}.ts`、`harness/shared/{event,protocol,provider,ports,messageStatus}.ts`、`settings/provider/main/sessionTarget.ts`（Bot / Translate 共用会话模型目标解析）

### 10.3 会话与观测

- 会话 / 步骤 / 观测：`chat/main/{sessionService,metricsService,eventService}.ts`、`chat/renderer/{store/{index,stream},pages/index.vue,utils/turnSteps.ts,config/stepView.ts,components/FileCard.vue}`、`toolPanel/observation/renderer/components/observation/SessionConversationPanel.vue`
- 模型 / 附件：`common/shared/model.ts`、`common/main/utils/attachmentContent.ts`、`settings/provider/{main/providerService.ts,renderer/components/ProviderEditDrawer.vue}`、`harness/worker/{index,model/{build,invoke}}.ts`（Harness / Bot / Translate 共用 Pi 模型适配）

### 10.4 能力域

- 调度：`schedule/main/{scheduler,taskJob,inspection,runner,runState}.ts`、`schedule/shared/rule.ts`
- 知识库：`plugin/knowledge/{shared/contracts.ts,main/{knowledgeDocService,retrievalService,embedding}.ts,renderer/components/KnowledgeDocPanel.vue}`、`harness/main/loop/turn.ts#retrieveTurnKnowledge`
- Bot：`appCenter/apps/bot/{shared/{contracts,tools,protocol}.ts,main/{turn,delegation,supervisor,taskService,messageService,projectSession,prompt,decision,runtime}.ts,worker/{entry,generate,loop/chat}.ts,renderer/{store.ts,pages/{index,chat,tasks,config}/index.vue,components/{BotMessageItem,BotTaskCard,BotTaskDock,BotComposer,BotConversationRail}.vue}}`
- 翻译：`appCenter/apps/translate/{shared/{contracts,protocol,languages,ipc}.ts,main/{translateService,modelTarget,prompt,settingsService,runtime,ipc}.ts,worker/{entry,loop}.ts,renderer/{store.ts,pages/index.vue,components/{TextTranslatePage,TranslateSettingsPage,TranslateNav}.vue},i18n}`

### 10.5 打包与原生依赖

- 打包 / 原生依赖：`xxl-ai-desk/{electron-builder.yml,package.json,scripts/postinstall.cjs,scripts/install-target-deps.cjs}`、`plugin/knowledge/main/documentParse.ts`（可选原生包动态 `import()`）
