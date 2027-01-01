<p align="center">
    <img src="https://www.xuxueli.com/project/static/xxl-job/images/xxl-logo.jpg" width="150">
    <h3 align="center">XXL-AI</h3>
    <p align="center">
        XXL-AI, an AI Agent development platform.
        <br>
        <a href="https://www.xuxueli.com/xxl-ai/"><strong>-- Home Page --</strong></a>
        <br>
        <br>
        <a href="https://github.com/xuxueli/xxl-ai/actions">
            <img src="https://github.com/xuxueli/xxl-ai/workflows/Java%20CI/badge.svg" >
        </a>
        <a href="https://github.com/xuxueli/xxl-ai/releases">
            <img src="https://img.shields.io/github/release/xuxueli/xxl-ai.svg" >
        </a>
        <a href="https://github.com/xuxueli/xxl-ai/">
            <img src="https://img.shields.io/github/stars/xuxueli/xxl-ai" >
        </a>
        <a href="http://www.gnu.org/licenses/gpl-3.0.html">
            <img src="https://img.shields.io/badge/license-GPLv3-blue.svg" >
        </a>
        <a href="https://www.xuxueli.com/page/donate.html">
            <img src="https://img.shields.io/badge/%24-donate-ff69b4.svg?style=flat-square" >
        </a>
    </p>
</p>


## Introduction

XXL-AI is a “Cloud-Local Integrated” AI Agent development platform, offering two complementary, same-brand delivery forms that can be flexibly combined by use case. It is now open source, integrated into multiple companies’ live product lines, and ready to use out of the box.

XXL-AI 是一个「**云本结合**」的 AI Agent 开发平台，提供两种品牌同源、能力互补的交付形态，可按使用场景灵活组合选用。现已开放源代码并接入多家公司线上产品线，开箱即用。

> - **云版**：以 Agent 编排为中枢，标准化扩展「MCP + SKILL + RAG」，配套多供应商、空间隔离、RBAC 权限与流式对话等工程化底座，可快速构建并一键发布 Agent。开箱即用，支持集群部署与生产落地。
> - **本地版**：跨平台桌面客户端，本地优先、数据不出本机，支持三档权限、工作区隔离与丰富工具面板（文件/浏览器/终端/Git），支持标准化扩展「MCP + SKILL + RAG」及Agent编排。下载安装即用，支持多系统版本。

| 项 | 云版（Web 服务端） | 本地版（Desk 桌面端） |
|---|---|---|
| 形态 | B/S Web 应用，浏览器访问 | C/S 桌面应用，一键安装（mac / win / linux） |
| 面向 | 团队——多用户、多业务空间（Tenant） | 个人——单用户本地工作台 |
| 定位 | Agent 编排、一键发布、权限治理 | 本地优先，直接操作本机项目与系统能力 |
| 扩展 | MCP + SKILL + RAG，多供应商，流式对话 | 本地文件 / 终端 / 浏览器面板，三档权限模式 |
| 模块 | `xxl-ai-api` + `xxl-ai-ui` | `xxl-ai-desk` |
| 依赖 | MySQL + Redis+ Milvus（可选） | 零依赖（仅本地 SQLite） |

## Documentation
- [中文文档](https://www.xuxueli.com/xxl-ai/)


## Communication
- [社区交流](https://www.xuxueli.com/page/community.html)


## Features

### Cloud（云版）

- **Agent 编排与一键发布（核心亮点）**

- 1、Agent 编排：模型 + 系统指令 + 知识库 + MCP + SKILL 自由组合为 Agent，各类资源均支持多选绑定；
- 2、一键发布：发布后生成 UUID 公开访问地址，管理端可查看该 Agent 的访客对话与消息记录；
- 3、流式对话：SSE 流式输出（思考过程 / 工具调用 / 回复内容），按发生顺序成时间线，基于 Redis Stream 无状态化，支持集群部署与断线 / 刷新续传；

- **MCP + SKILL + RAG 标准化扩展，让 Agent 真能干活**

- 4、RAG 知识库：知识库 + 文档管理，文档分片向量化入库，对话时检索上下文自动注入；
- 5、MCP 工具：支持远程（Streamable HTTP）与本地（stdio）MCP 服务接入，工具自动装配给 Agent；
- 6、SKILL 技能：以 `SKILL.md` + 文件树沉淀领域知识与脚本，自动物化为 Agent 可执行的技能目录；
- 7、定时任务：支持通过 Cron 表达式定时触发 Agent 自主执行，提供运行日志、并发上限、阻塞策略、防休眠、错过触发策略和超时结算，并通过巡检兜底，保证任务按计划推进；
- 8、多模型供应商：统一接入 OpenAI 兼容协议（Deepseek、智谱GLM、Ollama、OpenCode…等70+厂商），支持供应商与模型两级管理、连通性测试与远程模型导入；

- **多供应商与工程化底座，支撑集群高可用**

- 9、空间隔离：多业务空间（Tenant）隔离数据，用户按空间授权，管理端与公开端共享权限体系；
- 10、账号安全：基于 XXL-SSO 登录认证，登录态（token）存于 Redis，支持集群部署与 SSO 集成；
- 11、权限管控：基于 RBAC 的菜单 / 按钮级权限，动态菜单下发、零路由改动；
- 12、系统管理：用户、系统配置、审计日志在线管理；
- 13、一键部署：随带 Docker Compose 一键部署栈（mysql + redis + milvus + api）；

- **AI Ready仓库 与 可扩展架构**

- 14、Monorepo + 前后端分离：一套仓库统一托管 后端 API 与 前端 UI，统一版本与依赖管理；开发期前后端独立启动，部署期前端产物内嵌进 API jar 单包单端口发布；
- 15、AI + SKILL 驱动：内置开发 SKILL，AI 编程助手一键加载，按平台规范直生业务代码并落位，显著加速业务开发；
- 16、响应式 UI 与国际化：Vue3 + Element Plus + TypeScript，提供中文 / 英文两种语言；
- 17、可扩展架构：标准分层分包、业务模块自包含，模型 / 对话 / RAG / MCP / SKILL 运行时统一收口支撑层；

### Desk（本地版）

- **本地优先，安全可控（核心亮点）**

- 1、开箱即用、数据不出本机：下载安装即可使用，会话、配置、知识库和记忆全部保存在本地 SQLite，不依赖外部服务，断网也能正常工作；
- 2、三档权限、保障操作安全：支持只读、工作区可写、完全访问三档权限，写入文件和执行命令前可按需审批，同时内置危险命令拦截和路径保护，避免误操作；
- 3、工作区隔离、丰富工具面板：项目与本地目录一对一绑定，工作区之间相互独立；文件、浏览器、Git、终端和会话观测集中在统一工具面板。支持依托丰富工具面板能力操作工作区文件，全程不离开桌面。
- 4、浏览器与电脑操控（Browser/Computer Use）：支持Agent通过 Browser Use 工具访问和操作网页；通过 Computer Use 工具操作本机应用软件；

- **Agent 编排 与 扩展生态**

- 5、Agent 编排：模型、系统指令、知识库、MCP 和 SKILL 自由组合为 Agent，各类资源均支持多选绑定；
- 6、RAG 知识库：知识库 + 文档管理，文档分片向量化入库，对话时检索上下文自动注入；
- 7、MCP 工具：支持远程（Streamable HTTP）与本地（stdio）MCP 服务接入，工具自动装配给 Agent；
- 8、SKILL 技能：以 `SKILL.md` + 文件树沉淀领域知识与脚本，自动物化为 Agent 可执行的技能目录；
- 9、定时任务：支持通过 Cron 表达式定时触发 Agent 自主执行，提供运行日志、并发上限、阻塞策略、防休眠、错过触发策略和超时结算，并通过巡检兜底，保证任务按计划推进；
- 10、多模型供应商：统一接入 OpenAI 兼容协议（Deepseek、智谱GLM、Ollama、OpenCode…等70+厂商），支持供应商与模型两级管理、连通性测试与远程模型导入；

- **桌面工程化 与 可扩展架构**

- 11、Monorepo + SKILL 驱动：Desk 与云版在同一仓库托管、统一版本与依赖；项目内置 Desk 开发 SKILL，AI 编程助手可以按平台规范直接生成业务代码，降低二次开发成本；
- 12、三进程架构：界面、主进程与 Harness Worker 职责分离，Bot 和翻译各自运行在独立 Worker 中，界面层不接触 Node、文件系统和数据库能力，运行更稳定也更安全；
- 13、单包多平台：提供 mac、Windows 和 Linux 安装包，原生依赖随包统一处理，用户下载安装即可使用，无需单独安装运行环境；
- 14、数据与升级：使用 SQLite WAL 模式并支持增量空间回收，启动时自动校验表结构，不兼容时备份重建并恢复供应商配置，长期使用不会越来越臃肿；
- 15、界面与国际化：基于 Vue3、Element Plus 和 TypeScript 构建，支持浅色 / 深色主题以及中文 / 英文两种语言，日常使用更顺手；

## Development

于2026年6月，整合 XXL-BOOT 中的AI插件模块，升级为独立的 AI应用开发平台 XXL-AI。

于2026年9月，发布 1.0.0 版本，提供 Agent 编排、RAG 知识库、MCP 工具、SKILL 技能等核心功能，支持一键发布与流式对话。

## Contributing
Contributions are welcome! Open a pull request to fix a bug, or open an [Issue](https://github.com/xuxueli/xxl-ai/issues/) to discuss a new feature or change.

欢迎参与项目贡献！比如提交PR修复一个bug，或者新建 [Issue](https://github.com/xuxueli/xxl-ai/issues/) 讨论新特性或者变更。


## Contributing
更多接入的公司，欢迎在 [登记地址](https://github.com/xuxueli/xxl-ai/issues/1 ) 登记，登记仅仅为了产品推广。


## Copyright and License
This product is open source and free, and will continue to provide free community technical support. Individual or enterprise users are free to access and use.

- Licensed under the GNU General Public License (GPL) v3.
- Copyright (c) 2015-present, xuxueli.

产品开源免费，并且将持续提供免费的社区技术支持。个人或企业内部可自由的接入和使用。


## Donate
No matter how much the amount is enough to express your thought, thank you very much ：）     [To donate](https://www.xuxueli.com/page/donate.html )

无论金额多少都足够表达您这份心意，非常感谢 ：）      [前往捐赠](https://www.xuxueli.com/page/donate.html )
