## 《AI应用开发平台XXL-AI》

[![Actions Status](https://github.com/xuxueli/xxl-ai/workflows/Java%20CI/badge.svg)](https://github.com/xuxueli/xxl-ai/actions)
[![GitHub release](https://img.shields.io/github/release/xuxueli/xxl-ai.svg)](https://github.com/xuxueli/xxl-ai/releases)
[![GitHub stars](https://img.shields.io/github/stars/xuxueli/xxl-ai)](https://github.com/xuxueli/xxl-ai/)
[![License](https://img.shields.io/badge/license-GPLv3-blue.svg)](http://www.gnu.org/licenses/gpl-3.0.html)
[![donate](https://img.shields.io/badge/%24-donate-ff69b4.svg?style=flat-square)](https://www.xuxueli.com/page/donate.html)

[TOCM]

[TOC]

## 一、简介

### 1.1 概述

XXL-AI 是一个「**云本结合**」的 AI Agent 开发平台，提供两种品牌同源、能力互补的交付形态，可按使用场景灵活组合选用。现已开放源代码并接入多家公司线上产品线，开箱即用。

> - **云版**：以 Agent 编排为中枢，标准化扩展「MCP + SKILL + RAG」，配套多供应商、空间隔离、RBAC 权限与流式对话等工程化底座，可快速构建并一键发布 Agent。开箱即用，支持集群部署与生产落地。
> - **本地版**：跨平台桌面客户端，本地优先、数据不出本机，支持三档权限、工作区隔离与丰富工具面板（文件/浏览器/终端/Git），支持标准化扩展「MCP + SKILL + RAG」及Agent编排。下载安装即用，支持多系统版本。

| 项 | 云版（Web应用） | 本地版（Desk桌面端） |
|---|---|---|
| 形态 | B/S Web 应用，浏览器访问 | C/S 桌面应用，一键安装（mac / win / linux） |
| 面向 | 团队——多用户、多业务空间（Tenant） | 个人——单用户本地工作台 |
| 定位 | Agent 编排、一键发布、权限治理 | 本地优先，直接操作本机项目与系统能力 |
| 扩展 | MCP + SKILL + RAG，多供应商，流式对话 | 本地文件 / 终端 / 浏览器面板，三档资源权限 |
| 模块 | `xxl-ai-api` + `xxl-ai-ui` | `xxl-ai-desk` |
| 依赖 | MySQL + Redis + Milvus（可选） | 零依赖（仅本地 SQLite） |

### 1.2 特性

#### 1.2.1 云版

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

#### 1.2.2 本地版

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

### 1.3 下载

#### 文档地址

- [中文文档](https://www.xuxueli.com/xxl-ai/)

#### 源码仓库

| 源码仓库地址                                                                     | Release Download                                            |
|----------------------------------------------------------------------------------|-------------------------------------------------------------|
| [https://github.com/xuxueli/xxl-ai](https://github.com/xuxueli/xxl-ai)       | [Download](https://github.com/xuxueli/xxl-ai/releases)    |

#### 技术交流
- [社区交流](https://www.xuxueli.com/page/community.html)

### 1.4 发展历程

于2026年6月，整合 XXL-BOOT 中的AI插件模块，升级为独立的 AI应用开发平台 XXL-AI。

于2026年9月，发布 1.0.0 版本，提供 Agent 编排、RAG 知识库、MCP 工具、SKILL 技能等核心功能，支持一键发布与流式对话。

## 二、快速入门

### 2.1 云版

#### 2.1.1 环境准备

- 后端：JDK 17+、Maven 3+、MySQL 8.0+、Redis 8.0+、Milvus 2.6+（可选）；
- 前端：Node.js 22+

#### 2.1.2 初始化数据库

下载项目源码并解压，获取 "数据库初始化SQL脚本" 并执行即可。数据库初始化SQL脚本 位置为:

```
/doc/db/
    - tables_xxl_ai.sql      ：数据库初始化SQL脚本
```

#### 2.1.3 源码编译

项目为 Monorepo 仓库，后端服务 与 前端工程 维护在同一个代码仓库中，通过不同目录模块隔离维护。解压源码，按 Maven 格式将源码导入 IDE，使用 Maven 编译即可，源码结构如下：

```
- xxl-ai/
    - xxl-ai-api              ：前后端分离：后端API服务
    - xxl-ai-ui               ：前后端分离：前端UI服务
    - xxl-ai-sample           ：示例 MCP 服务（可选）
```

#### 2.1.4 本地开发启动

- 运行形态：前后端分开启动——后端 `xxl-ai-api`（8080）提供 API，前端 `xxl-ai-ui`（3000）提供页面，浏览器访问前端 `http://localhost:3000`。
- 项目说明：前端 `/api` 请求由 Vite 开发代理转发至后端 `8080`；本地开发**不涉及前端产物内嵌**（无需 `sync:dist`），内嵌单包部署见「2.5 方式二」「2.6 方式三」。

##### 步骤一：配置后端服务

后端配置文件地址：

```
/xxl-ai/xxl-ai-api/src/main/resources/application.properties
```

配置内容说明（数据库配置，与 ”2.2 初始化数据库“ 章节初始化的数据库保持一致）：

```
### xxl-ai, datasource；数据库配置
spring.datasource.url=jdbc:mysql://127.0.0.1:3306/xxl_ai?useUnicode=true&characterEncoding=UTF-8&serverTimezone=Asia/Shanghai&connectTimeout=3000&socketTimeout=60000
spring.datasource.username=root
spring.datasource.password=root_pwd
spring.datasource.driver-class-name=com.mysql.cj.jdbc.Driver

### xxl-ai, redis；缓存配置
spring.data.redis.host=localhost
spring.data.redis.port=6379
spring.data.redis.database=0
spring.data.redis.password=

### xxl-ai, rag；向量库实现选择：redis（缺省）/ milvus；
xxl-ai.rag.store=redis

### xxl-ai, milvus；向量数据库配置（仅 xxl-ai.rag.store=milvus 时使用）
xxl-ai.milvus.uri=http://127.0.0.1:19530
xxl-ai.milvus.username=
xxl-ai.milvus.password=
xxl-ai.milvus.database=default
```

补充说明：
- 后端服务默认端口为 `8080`，可通过 `server.port` 调整；
- 前后端分离项目依赖 Redis，部署前需确保 Redis 服务可用。

##### 步骤二：启动后端服务

```
# 编译后端服务（本地开发无需前端产物）
cd /xxl-ai/xxl-ai-api
mvn clean package -Dmaven.test.skip=true

# 启动后服务
mvn spring-boot:run    
```

##### 步骤三：配置前端项目

配置文件地址（按环境区分，位于前端工程根目录）：

```
/xxl-ai/xxl-ai-ui/.env.development   # 开发环境
/xxl-ai/xxl-ai-ui/.env.staging       # 预发布环境
/xxl-ai/xxl-ai-ui/.env.production    # 生产环境
```

配置内容说明（以开发环境 `.env.development` 为例，`.env.production` 见下方说明）：

```
# 前端端口号
VITE_APP_PORT=3000

# 后端API地址（仅开发模式代理目标）
VITE_API_URL=http://localhost:8080
# 后端路由前缀（开发：/api，由 Vite 代理剥离后转发；生产：为空）
VITE_APP_BASE_API='/api'
```

补充说明：
- `VITE_API_URL`：后端 API 服务地址，仅开发模式下由 Vite 代理转发；
- `VITE_APP_BASE_API`：后端路由前缀。开发环境为 `/api`，Vite 代理时剥离后转发至后端；生产环境为空字符串，前端与 API 同源、接口直接走根路径（拍平）；
- 前端采用 **Hash 路由**（`/#/xxx`），hash 段不发送至服务端，故无需服务端 History 回退配置。

##### 步骤四：启动前端项目

开发模式下，进入前端目录，安装依赖并启动即可：

```
# 进入前端目录，安装依赖
cd /xxl-ai/xxl-ai-ui
npm install

# 启动开发服务器（开发期，3000）
npm run dev
```

启动后访问 `http://localhost:3000`，开发服务器会将 `/api` 前缀的请求自动代理至 `VITE_API_URL` 指定的后端服务。

#### 2.1.5 生产部署：方式一（人工部署）

部署期无需单独部署前端：先执行 `npm run build` 构建前端，再执行 `npm run sync:dist`（清理 `xxl-ai-api` 旧静态资源并复制最新产物），然后打包 API jar，`java -jar` 启动即同时提供页面与接口（无需 Nginx，也无需服务端 History 回退）：

```
# 1、构建前端并同步产物到后端静态资源目录
cd xxl-ai-ui && npm install && npm run build && npm run sync:dist && cd ..

# 2、打包含前端的内嵌 jar
mvn clean package

# 3、启动服务（页面与接口同在 8080）
java -jar xxl-ai-api/target/xxl-ai-api-*.jar
```

项目部署完成后，可通过如下地址及账号进行登录。
- 访问地址：http://localhost:8080 （按实际部署配置调整）
- 默认登录账号："admin/123456"

#### 2.1.6 生产部署：方式二（Docker Compose 基于源码部署）

支持 Docker Compose 基于源码部署：该方式需要通过源码构建镜像，因此依赖本地构建环境，包括 node、npm、java、maven。

```
# 前提：代码clone本部 + 前往仓库目录
git clone https://github.com/xuxueli/xxl-ai.git
cd ./xxl-ai

# 第一步：构建前端并同步产物（npm run build 构建 dist，npm run sync:dist 复制到 xxl-ai-api 静态资源目录）
cd xxl-ai-ui && npm install && npm run build && npm run sync:dist && cd ..

# 第二步：构建后端
mvn clean package

# 第三步：进入 docker 目录（支持自定义 .env 配置，如修改 MYSQL_PATH 配置设置 Mysql 数据持久化目录）
cd ./docker/
cat .env

# 第四步：启动/停止项目
docker compose up -d
docker compose down
```

#### 2.1.7 生产部署：方式三（Docker Compose 基于已有镜像部署）

支持 Docker Compose 基于已有镜像部署：该方式通过已存在的 Docker 镜像部署（可复用 Docker Hub 已存在镜像），因此不依赖本地构建环境，适合生产环境快速部署。

- **Docker镜像打包（非必须）**：

```
# 第一步：构建前端并同步产物（npm run build 构建 dist，npm run sync:dist 复制到 xxl-ai-api 静态资源目录）
cd ./xxl-ai
cd xxl-ai-ui && npm install && npm run build && npm run sync:dist && cd ..

# 第二步：构建后端
mvn clean package

# 第三步：Image打包（AMD架构）
docker build \
	-t xuxueli/xxl-ai-api:{指定版本} ./xxl-ai-api \
	--platform linux/amd64  
```

- **Docker Compose 启动容器**：

```
# 第一步：进入 docker 目录（支持自定义 .env 配置，如修改 MYSQL_PATH 配置设置 Mysql 数据持久化目录）
cd ./docker/
cat .env

# 第二步：启动/停止项目 （注意：yml中版本需要和上述打包版本一致）
docker compose -f docker-compose-release.yml up -d
docker compose -f docker-compose-release.yml down
```

### 2.2 本地版

#### 2.2.1 环境准备

- 前端：Node.js 22+

#### 2.2.2 安装依赖

```bash
cd ./xxl-ai-desk
npm install                                   # 一次性完成：postinstall 自动下载 Electron 二进制 + 重建原生模块
```

补充说明：
- `postinstall` 已串行执行 `install-electron`（下载 Electron 二进制并写入 `node_modules/electron/path.txt`）、`electron-builder install-app-deps`（重建 better-sqlite3 / node-pty）与 `scripts/fix-node-pty-perms.cjs`。
- 仅当使用 `--ignore-scripts` 安装、或下载失败（`npm run dev` 报 `Electron uninstall`）时，才需补执行如下脚本：

```bash
npx install-electron                          # 补下载 Electron 二进制（等价于 node node_modules/electron/install.js）
npx electron-builder install-app-deps         # 补重建原生模块
```

#### 2.2.3 客户端应用打包

```bash
npm run dev                                   # 开发模式（HMR）
npm run type-check                            # 主进程 + 渲染进程类型检查
npm run build                                 # 类型检查 + 三进程构建
npm run pack                                  # 免安装打包（当前平台）

npm run build:mac                             # 打包对应平台安装包
npm run build:win
```

**MacOS 安装说明**：macOS 提示「文件损坏」并非实际损坏，而是安装软件未签名（没有开发者账号）。将安装软件拖入 /Applications 后，终端执行如下命令即可。
```
sudo xattr -rd com.apple.quarantine /Applications/XXL-AI-Desk.app
```

## 三、操作指南

### 3.1 云版操作指南

> 本章以「从零跑通一个可对话的 Agent」为主线，按 **登录 → 空间 → 供应商/模型 → MCP / SKILL / 知识库 → Agent 编排 → 发布对话** 的顺序，结合界面截图逐步说明。所有管理操作均在管理端完成（开发 `http://localhost:3000`；合并部署 `http://localhost:8080`），默认账号 `admin/123456`。

#### 3.1.1 操作总览

| 步骤 | 菜单入口 | 操作目标 | 关键产出 |
|---|---|---|---|
| 1 | 登录页 | 登录管理端 | 进入工作台 |
| 2 | 系统管理 → 业务空间 / 用户管理 | 划分空间并授权用户 | 空间隔离生效 |
| 3 | 供应商模型 → 供应商 / 模型 | 接入 OpenAI 兼容供应商 | 可用对话 / 嵌入模型 |
| 4 | MCP工具 | 接入远程 / 本地 MCP 服务 | 可被 Agent 调用的工具 |
| 5 | SKILL技能 | 沉淀领域知识与脚本 | 可被 Agent 执行的技能 |
| 6 | RAG知识库 | 文档向量化入库 | 可检索的知识上下文 |
| 7 | Agent管理 | 编排并发布 Agent | 公开访问 UUID |
| 8 | 访客对话 | 访客免登录对话 | 流式问答 |

> 依赖关系：步骤 3 的「对话模型」是步骤 7 的必选项，步骤 3 的「嵌入模型」是步骤 6 向量化的前提；步骤 4 / 5 / 6 产出的 MCP / SKILL / 知识库可在步骤 7 中按需多选绑定。**最小可用路径**为「步骤 1 → 3 → 7 → 8」。

#### 3.1.2 登录与工作台

- 打开管理端，输入账号 / 密码与验证码完成登录；验证码开关由系统配置 `system.login.captcha.enabled` 控制。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_01.png "登录页：账号 / 密码 / 验证码")

- 登录态基于 XXL-SSO 存储于 Redis（key 前缀 `xxl_sso_user:`），支持集群部署共享；登录后默认进入**工作台**（首页）。
- 工作台聚合 Agent 数量、SKILL 数量、MCP 数量、供应商模型数等关键指标，并提供 Agent 会话消息趋势 / 占比图表，便于快速掌握平台资源与用量。
- 顶部导航提供 **空间切换器** 与主题 / 语言等全局设置：管理员可见全部空间，普通用户仅见已授权空间；切换空间后前端请求自动携带 `xxl-space-id` 请求头，业务数据按空间隔离。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_02.png "工作台：资源统计与会话趋势")

#### 3.1.3 业务空间与用户管理

- 「系统管理 → 业务空间」维护多业务空间（Tenant）。新增时填写空间名称、空间编码、状态与备注；系统内置 `默认空间（default）`。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_03.png "业务空间管理：默认空间")

- 「系统管理 → 用户管理」维护用户账号，可新增 / 修改 / 启停用户，并通过「更多」为用户分配可见空间；普通用户仅能访问已授权空间的数据。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_04.png "用户管理：账号与状态")

#### 3.1.4 配置供应商与模型

- 「供应商模型 → 供应商」新增供应商，填写：供应商名称、接口地址（OpenAI 兼容 `base_url`）、API 密钥，以及可选的自定义请求 Header（value 支持 `{session}` 占位，用于按会话透传）。列表支持搜索 / 修改 / 删除，勾选记录后可执行「连通测试」。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_05.png "供应商管理：OpenCodeGo / Ollama / Deepseek / 智谱GLM")

- 进入供应商的「模型」（或「供应商模型 → 模型」）查看 / 维护其下模型：可点击「自动导入」拉取远程模型列表批量导入，也可「新增」手工配置。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_06.png "模型管理：对话模型列表（含自动导入）")

- 在弹出的「选择要导入的模型」中输入模型标识过滤、勾选目标模型后「确定」；已导入的模型会标记「已导入」，避免重复导入。
- 模型类型区分 **对话模型 / 嵌入模型**：对话模型用于 Agent 对话，嵌入模型用于知识库向量化。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_07.png "导入模型：勾选远程模型（已导入标记）")

#### 3.1.5 接入 MCP 工具

- 「MCP工具」新增 MCP 服务：
    - **远程**：协议类型选「远程」（Streamable HTTP），填写服务地址 URL 与 Headers；
    - **本地**：协议类型选「本地」（stdio），填写 `command / args / env / cwd`。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_08.png "MCP工具管理：远程示例 + 本地 Fetch / Filesystem")

- 保存后点击「测试连接」发起连通性测试，可查看服务名称、版本、可用工具数量、耗时及工具清单（名称 / 标题 / 介绍）；测试通过的工具即可在 Agent 中绑定启用。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_09.png "MCP 连通性测试：发现可用工具清单")

#### 3.1.6 编写 SKILL 技能

- 「SKILL技能」新增技能，填写名称与描述；系统自动播种固定骨架 `SKILL.md` + `scripts/` + `reference/`。
- 支持「上传SKILL」导入本地 Zip：自动解析 `SKILL.md` 的 frontmatter 信息生成SKILL并导入SKILL文件及内容。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_10.png "SKILL技能管理：技能列表与内容管理入口")

- 进入「内容管理」，以 **文件树 + Markdown 编辑器** 维护技能内容，支持新增目录 / 文件、重命名、移动、编辑与预览。
- `SKILL.md` 与 `scripts/`、`reference/` 为固定节点（列表中标记「固定」），禁止删除 / 改名 / 移动；其余内容可自由扩展。技能内容变更会刷新更新时间，Agent 下次使用时自动重新物化到本地技能目录。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_11.png "SKILL内容管理：文件树 + SKILL.md 编辑")

#### 3.1.7 创建 RAG 知识库

- 「RAG知识库」新增知识库：选择向量化供应商与嵌入模型，设置分片大小 / 重叠 / 检索数量等参数。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_12.png "RAG知识库管理：知识库列表")

- 进入知识库的「文档管理」，可「新增」（粘贴文本）或「上传文档」（txt / md）；勾选文档后执行「向量化」或「全库向量化」写入向量库，状态变为「已向量化」，并展示分片数。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_13.png "知识文档管理：已向量化文档与分片数")

- 点击「向量检索」进行检索测试：输入检索内容，返回命中文档、相似度与命中内容，用于验证分片与召回效果。向量化后的知识库可在 Agent 中绑定，对话时自动检索并注入上下文。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_14.png "向量检索：返回相似度与命中内容")

#### 3.1.8 创建并发布 Agent

- 「Agent管理」新增 Agent，填写 Agent 名称与介绍；列表展示模型供应商、发布状态与访问 URL。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_15.png "Agent管理：Agent 列表与发布开关")

- 在编辑弹窗中完成 Agent 编排：
    - **系统指令**：定义 Agent 的角色、语气与行为约束；
    - **模型供应商 / 对话模型**：选择 Agent 使用的对话模型（必选）；
    - **关联知识库 / 关联 MCP / 关联 Skill**：均支持多选绑定，运行时自动装配对应的 RAG、工具与技能。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_16.png "Agent 编排：指令 + 模型 + 知识库 / MCP / SKILL 关联")

- 保存后回到列表，打开「发布」开关：系统生成访问 UUID，发布后方可公开访问（未发布 / 停用的 Agent 不可公开访问）。管理端可查看该 Agent 的访客对话与消息记录。

#### 3.1.9 公开端访客对话

- 点击「前往Agent」或直接访问公开地址 `/#/chat/{uuid}`（免登录），页面自动创建 / 切换会话；输入问题即时流式返回，支持「新建对话」与历史会话切换。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_17.png "Agent 发布页：免登录对话入口")

- 对话支持 **思考过程折叠展示**（「深度思考」可展开 / 收起）与 **Markdown 实时渲染**；下图为 Agent 自我介绍示例。
- 执行过程按「思考 → 工具 → 正文」时间线展示，工具卡片带参数、状态与耗时；轮次摘要展示完成 / 中断 / 失败 / 截断与用时、步数、Token。
- 消息底部提供时间、复制、删除与（用户提问）编辑；删除用户提问时同步移除其后的助手回复。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_18.png "对话实例：Agent 自我介绍")

- 下图为 Agent 调用 MCP 工具（网页抓取）汇总「今日热点社会新闻」的多工具协作示例。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/img_19.png "对话实例：多工具协作汇总热点新闻")

- 生成中刷新页面或网络中断会自动**断点续传**，不丢失已生成内容。

### 3.2 本地版操作指南

> 本章按 **供应商 → Agent → 项目 → 对话 → 工具面板 → 设置 → 定时任务 → 应用中心 → 个性化** 的顺序说明本地版使用方式。

#### 3.2.1 界面总览

- **功能栏**(左侧)：首页、定时任务、应用中心、扩展中心、系统设置，以及已启用的应用入口；首页可展开为**会话栏**（项目分组 + 会话列表，可折叠 / 拖拽宽度）；
- **正文区**（中间）：顶栏、会话区、输入框、会话状态信息条；
- **工具面板**（右侧）：文件 / Git / 终端 / 浏览器统一为 Tab，可放大占满正文区、拖拽宽度，状态按会话隔离；
- 新建对话时，输入框下方必须选择**项目**与 **Agent**，并提供示例任务快速上手。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_01.jpg)

#### 3.2.2 配置模型供应商

进入 **设置 → 模型供应商** 新增 / 修改供应商：

- 名称：如 `DeepSeek`；
- 接口地址：OpenAI 兼容端点（如 `https://api.deepseek.com/v1`，裸地址自动补 `/v1`）；
- API Key：本地存储；
- 请求 Header：可选 JSON 对象，value 支持 `{session}` 占位符，对话时替换为当前会话 ID（如 OpenCode 使用 `{"x-opencode-session":"{session}"}`）；
- 模型列表：每行一个模型 ID，如 `deepseek-v4-flash`；可配置模型上下文窗口与模型类型，列表允许为空（后续再补充）；
- 编辑入口为右侧抽屉，名称与接口地址分别校验并去除首尾空格，保存后立即刷新列表。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_02.jpg)

#### 3.2.3 扩展中心与 Agent

**扩展中心**（左侧「扩展中心」入口）包含 **Agent / MCP 工具 / SKILL 技能 / 知识库 / 内置工具 / 长期记忆** 六个子页：

- **Agent**：新建 / 编辑 / 删除 Agent，配置名称、描述、图标、系统指令、知识库、SKILL、MCP 与内置工具分类；首次启动预置通用助手、编程助手、陪伴交流三个 Agent，默认 Agent 不可删除；
- **MCP 工具**：管理远程（Streamable HTTP）/ 本地（stdio）服务，支持连通测试、工具列举与市场发现；
- **SKILL 技能**：管理本地技能，支持目录 / Zip 导入、GitHub 安装与 skills.sh 市场；导入要求 `SKILL.md` 的 `name` 必填、`description` 可空，同名禁止，一个 Zip 可导入多个技能，导入结果通过专用弹框展示成功 / 跳过明细；本地目录 / Zip 导入不做体积与数量限制（在线安装另有阈值）；
- **知识库**：管理知识库与文档，支持新建 / 编辑 / 删除、文档上传 / 编辑 / 下载 / 删除、单文档与全库向量化、向量检测；上传前需选择嵌入供应商与模型，文档名统一不含扩展名；
- **内置工具**：查看客户端内置能力目录（文件 / 终端 / 浏览器 / 人机交互 / 通用），是否启用由 Agent 配置决定；
- **长期记忆**：按项目维度管理跨会话记忆，支持开关、查看 / 编辑与生成时间展示；每轮对话自动注入当前项目的记忆。

会话创建时绑定 Agent，运行时的系统指令、知识库、SKILL、MCP 与内置工具均取自该 Agent；Agent 保存后，绑定会话下一轮立即使用新配置，无需重建会话。知识库需先完成文档向量化，Agent 绑定后每轮提问前自动检索并注入命中片段。

#### 3.2.4 项目与会话

- 侧栏「项目」区与 **扩展中心 → 长期记忆** 均可维护本地项目：项目 1:1 强绑定本地磁盘目录，可新建（目录选择）、重命名、在文件管理器中显示、删除（级联删除会话 / 消息 / 记忆）；
- 项目列表支持**长期记忆**开关与记忆查看：开启后按项目维度沉淀跨会话偏好 / 事实 / 决策，并自动注入后续对话；
- 会话必须归属某项目并绑定 Agent；新建对话需同时选择项目与 Agent，创建后归属不可修改；
- 侧栏按项目分组会话，支持搜索、重命名、删除与排序；首条消息即时生成会话标题；生成中切换会话再切回不丢内容。

#### 3.2.5 对话与资源权限

- 输入框左侧提供 **三档权限选择器**（随会话持久化，默认工作区内修改）：
  - **仅可查看（read-only）**：全局可读；不装配写入 / 命令工具，MCP 只放行显式只读的工具；
  - **工作区内修改（workspace-write）**：全局可读；仅项目目录与系统临时目录可直接写入，其它写入在输入框位置内联展示审批，可选「允许本次 / 本会话允许 / 拒绝」；
  - **完全权限（full-access）**：全局读写；系统目录与用户敏感目录（如 `~/.ssh`）仍由统一拦截机制阻止；
- 危险命令规则库始终生效，不随权限档位放开；
- 输入框「+」可关联项目文件 / 文件夹，仅随下一条消息下发；输入框底部会话状态信息条展示会话统计、Token 用量与上下文占用；
- 助手消息按**片段发生顺序**渲染时间线（思考 → 工具 → 正文交错），思考运行中实时展开、完成后收起；工具调用独立成行，展示动作、参数、状态与耗时，点击可展开入参 / 结果；轮次结束展示耗时摘要；
- 代码块为 GitHub 风格（语言标签 + 复制），接入语法高亮。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_03.jpg)

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_04.jpg)

#### 3.2.6 工具面板（文件 / Git / 终端 / 浏览器）

- 右侧工具面板统一为 Tab，顺序为文件、浏览器、Git、终端；开发者模式追加「会话观测」Tab；
- **文件面板**：项目目录树（懒加载 / 过滤 / 折叠）+ 代码编辑（行号、高亮、`⌘/Ctrl+S` 保存）+ 预览，随本地文件变更自动刷新，支持「打开所在文件夹 / 用指定应用打开」；
- **Git 面板**：查看项目空间 Git 变更、审核与推送；
- **终端面板**：基于 node-pty + xterm，按项目目录启动，支持终端命令行操作；
- **浏览器面板**：内嵌 `webview`，多标签、前进 / 后退 / 刷新、地址栏搜索兜底、系统浏览器打开；工具栏支持常用操作与快捷键；Agent 操作时在页面上叠加虚拟光标与动作提示，实时展示点击、输入、滚动等状态；

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_05.jpg)

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_06.jpg)

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_07.jpg)

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_08.jpg)

#### 3.2.7 设置与运行数据

- **设置 → 常规**：外观 / 主题 / 语言、全局快捷键即时生效；
- **设置 → 个性化**：配置应用名称、Slogan，以及品牌资源（Logo、会话区背景图与背景不透明度），详见 3.2.10；
- **扩展中心 → 长期记忆**：维护项目列表、记忆开关与记忆内容；
- **设置 → 运行设置**：配置 Node / Python 运行环境与开发者模式；
- **应用设置**：已安装应用在「应用中心 → 我的应用」中点击「设置」打开各自配置（如笔记的存储目录与启用开关）；
- **数据目录**：macOS / Linux 默认 `~/.config/xxl-ai-desk`，Windows 默认 `%APPDATA%\xxl-ai-desk`；可在设置中查看 / 浏览 / 打开 / 修改，修改后重启生效；自定义目录记录在固定引导目录下的 `xxl-ai-desk-config.json`；
- 会话 / 消息 / Agent / 供应商 / 项目 / 记忆 / 定时任务 / 应用状态 / 设置均落本地 SQLite，API Key 本地存储。

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_09.jpg)

![图片](https://www.xuxueli.com/project/static/xxl-ai/images/desk/desk_10.jpg)

#### 3.2.8 定时任务

左侧「定时任务」板块用于按触发规则定时启动会话，包含 **任务列表 / 运行日志 / 调度设置** 三个子页：

- **任务列表**：按关键词、项目、Agent 与启停状态筛选；行内支持立即运行、查看运行日志、编辑与删除，启停开关即时生效。
- **运行日志**：每次触发一条记录（含失败跳过），支持按任务与触发日期范围筛选、分页（10 / 20 / 50，默认 10 条）；「日志清理」按任务与触发时间范围删除日志，「查看会话」直接进入对话详情。
- **调度设置**：保持电脑不睡眠、最大并发任务数与任务巡检间隔（30 ~ 600 秒，默认 60 秒），修改即保存生效，并展示上次 / 下次巡检时间。

**运行原理**

- 触发规则为 Cron 表达式（秒 分 时 日 月 周 年，本地时区）；主进程为每个启用任务维护一个 croner 调度器，触发回调只做准入与派发，会话轮次异步执行，不阻塞计时器。
- 仅在应用运行期间触发：启动与系统唤醒时按调度过期策略处理最近一次错过——`ignore` 写失败日志不补跑，`runOnce` 补跑一次；早于创建 / 配置生效时刻的历史计划不回溯。
- 同一任务串行执行：上一轮未结束时按会话阻塞策略「忽略本次 / 强制调度」处理；所有任务受最大并发数限制。
- 任务维度设置超时时间（不限时 / N 分钟），超过后由巡检主动终止本轮；运行态悬挂由巡检兜底处理，避免任务永久卡在运行中。

**内置示例**

- 首次初始化写入「每日早报」（每天 8:00，复用会话）与「每周行业观察」（每周一 9:00，每次新建）两个示例任务，默认停用，供参考规则与指令写法。
- 示例只在从未播种且任务表为空时写入：用户删除后不再回填，已有任务的升级用户不注入。

**会话复用**

- **每次新建会话**：每个周期创建一条新会话，标题为「任务名 · 月-日 时:分」。
- **复用上次会话**：沿用上次会话继续对话，标题随本次运行刷新；会话已删除、不属于该任务时自动新建。
- 定时会话固定 `trigger_type='schedule'`，侧栏显示闹钟标记，创建后不可改为手动会话。

**与手动会话的差异**

- 完全一致：执行链路、流式渲染、消息落库、摘要与记忆；定时轮次由主进程发起，界面同样实时展示思考 / 工具 / 正文。
- 唯一行为差异：定时会话无人值守，越界写入（含命令写入）自动拒绝，`ask_user` 回填「自行决策」；手动会话弹出审批面板。
- 额外记录：运行日志、运行中状态，以及并发与超时控制；删除任务保留历史会话，运行日志一并清理。

#### 3.2.9 应用中心与笔记

左侧「应用中心」入口 提供 应用管理 和 应用市场 能力，支持应用的发现、安装、卸载、配置管理等操作。

#### 3.2.10 个性化与品牌

「设置 → 个性化」在应用名称与 Slogan 之外，支持自定义品牌资源：

- **Logo**：用于运行期窗口 / Dock 图标、会话空态与关于页；支持 PNG / JPG / WEBP / GIF / BMP / ICO，最大 2MB；可恢复默认；安装包图标不受影响；
- **背景图**：仅作用于会话内容区，支持 PNG / JPG / WEBP / GIF / BMP / ICO / SVG，最大 15MB；可移除；
- **背景不透明度**：仅在设置背景图后展示，拖动时实时预览，释放后自动保存；

## 四、云版 vs 本地版

XXL-AI 是一个「**云本结合**」的 AI Agent 开发平台，提供两种品牌同源、能力互补的交付形态，可按使用场景灵活组合选用。现已开放源代码并接入多家公司线上产品线，开箱即用。

> - **云版**：以 Agent 编排为中枢，标准化扩展「MCP + SKILL + RAG」，配套多供应商、空间隔离、RBAC 权限与流式对话等工程化底座，可快速构建并一键发布 Agent。开箱即用，支持集群部署与生产落地。
> - **本地版**：跨平台桌面客户端，本地优先、数据不出本机，支持三档权限、工作区隔离与丰富工具面板（文件/浏览器/终端/Git），支持标准化扩展「MCP + SKILL + RAG」及Agent编排。下载安装即用，支持多系统版本。

> 命名说明：官方文档中「云版」对应 Web/服务端版本（部署在服务器、浏览器访问），「本地版」对应 Desk 桌面客户端版本（安装在本机）。两版命名以本章为准，后文统一称 **云版** 与 **本地版（Desk）**。

### 4.1 定位说明

| 项 | 云版（Web应用） | 本地版（Desk桌面端） |
|---|---|---|
| 仓库模块 | `xxl-ai-api` + `xxl-ai-ui` | `xxl-ai-desk`|
| 产品形态 | B/S Web 应用，浏览器访问（开发 `:3000`，部署 `:8080` 单包） | C/S 桌面应用，Electron 一键安装（mac / win / linux） |
| 运行位置 | 服务器（集群可水平扩展） | 用户本机（单机本地优先） |
| 服务对象 | 多用户 / 多业务空间（Tenant）团队 | 单用户本地工作台 |
| 与其它模块关系 | 依赖 MySQL / Redis/ Milvus（可选） | 零依赖（仅本地 SQLite） |

### 4.2 特性对比

| 能力维度 | 云版（Web应用） | 本地版（Desk桌面端） |
|---|---|---|
| Agent编排与发布 | 空间内配置 Agent（模型、系统指令、知识库、MCP、SKILL、内置工具与长期记忆开关）；支持发布 / 取消发布，发布后生成免登录公开地址 `/#/chat/{uuid}`；管理端可查看访客会话、消息与执行过程 | Agent 管理与预设模板（名称、描述、图标、指令）；按 Agent 勾选知识库、SKILL、MCP 与内置工具开关；会话创建时绑定 Agent（创建后不可修改），运行时按 Agent 配置实时装配 |
| 模型供应商 | 供应商 + 模型两级配置，支持连通性测试与远程模型拉取导入；模型区分会话 / 嵌入 / 文生图，支持推理、多模态标签 | 供应商 + 模型两级配置，支持连通性测试与远程模型拉取导入；模型区分会话 / 嵌入 / 文生图，支持推理、多模态标签 |
| SKILL 技能 | 在线管理 `SKILL.md` 与文件树，支持 Zip 上传（一包多技能、同名查重）；技能文件按空间物化共享并自动同步变更，Agent 勾选后装配 | 扩展中心统一管理，支持目录 / Zip 导入、GitHub 地址安装及 skills.sh 发现安装；按 Agent 勾选后运行时加载 |
| MCP 工具 | 远程（Streamable HTTP）与本地（stdio）MCP 在线配置、连通测试与工具发现；运行时按 Agent 绑定自动装配 | 扩展中心统一管理，支持自定义配置、mcp.so 市场发现与导入；支持工具列表查看与连通测试，按 Agent 勾选后装配 |
| 内置工具 | 文件与终端工具（Read / Glob / Grep / Write / Edit / Bash），限定 Agent × 访客工作区与技能目录，受 Agent 资源权限（仅可查看 / 工作区内修改）约束 | 文件与终端、浏览器操作、电脑操控（截屏与键鼠输入，默认关闭并支持急停）、人机交互（ask_user）四类工具可独立开关；工具面板提供文件 / Git / 终端 / 浏览器 |
| RAG 知识库 | 知识库 + 文档管理，支持粘贴文本及 doc / docx / ppt / pptx / pdf / txt / md 上传（单文件 20MB）；分片向量化入库（默认 Redis，可切换 Milvus），Agent 绑定后每轮对话前自动检索注入 | 知识库 + 文档管理，支持 md / txt / doc / docx / ppt / pptx / pdf 解析（单文件 20MB），可配置嵌入模型、分片大小 / 重叠与 TopK；分片向量化存入本地 SQLite，Agent 绑定后每轮提问前检索注入，单库异常自动降级 |
| 定时任务 | 管理端与公开端均支持：Cron 触发表达式、任务启停 / 立即运行 / 运行日志与日志清理、新建或复用会话、阻塞策略（忽略 / 强制）、过期策略（忽略 / 补跑一次）、任务超时与单访客任务数上限；多节点通过主节点锁调度 | 任务列表 / 运行日志 / 调度设置：Cron 触发、立即运行、会话复用与阻塞策略、过期策略、任务超时、最大并发、巡检兜底、阻止系统睡眠；内置「每日早报」「每周行业观察」示例任务 |
| Harness | 基于 Spring AI 驱动 Agent 循环，对话生成与 SSE 推送经 Redis Stream 解耦，支持多节点消费与在途任务接管 | 基于 Pi Agent 运行时，独立 `utilityProcess` 承载模型调用与工具执行，主进程负责 IPC 网关与交互转发 |
| 流式对话 | SSE 流式输出 + Redis Stream 任务队列与结果流，支持集群部署、断线 / 刷新续传；思考 / 工具 / 正文按时间线展示，支持轮次状态、Token 统计与图片等多模态附件 | 主进程 / 运行时进程 IPC 事件流，思考 / 工具 / 正文按发生顺序时间线渲染；支持轮次耗时与步骤统计、会话状态信息条、Token / 上下文用量、代码高亮、公式与 Mermaid 图表 |
| 项目与工作区 | 无项目概念；工作区按「空间 → Agent → 访客」隔离，技能与知识库文件按空间共享管理 | 项目 1:1 绑定本地磁盘目录，会话归属项目；提供统一工具面板（文件 / Git / 终端 / 浏览器）操作项目文件 |
| 会话与上下文 | 会话 / 消息 / 执行事件落 MySQL，按空间隔离；访客以 `uuid` + `visitorId` 隔离，管理端可查看会话与消息明细；工作区按 Agent × 访客隔离 | 会话 / 消息 / 执行事件落本地 SQLite，归属项目并绑定 Agent；支持多会话并发生成，切换会话不丢流式增量；项目 1:1 绑定本地目录，上下文自动压缩为摘要 |
| 长期记忆 | Agent 级记忆开关；后台按 Agent × 访客自动归档长期记忆（长度上限可配置），每轮对话自动注入；管理端支持查看、编辑与删除记忆 | 全局记忆开关；按项目自动生成 / 刷新长期记忆（默认 5 分钟保鲜、上限 3000 字），支持手动编辑，每轮对话自动注入；记忆归属项目而非单个会话 |
| 权限控制 | 空间归属 + RBAC 菜单 / 按钮权限 + 审计日志；Agent 资源权限分「仅可查看 / 工作区内修改」，文件与终端工具限定 Agent 工作区与技能目录 | 三档资源权限：仅可查看、工作区内修改（项目目录与系统临时目录可写）、完全权限；敏感目录始终拦截；越界写入 / 命令在输入框位置内联审批「允许一次 / 本会话全部允许 / 拒绝」，无人值守会话自动拒绝 |
| 数据存储 | MySQL（业务与平台表）、Redis（登录态、对话任务 / 结果流、记忆归档锁、向量检索）、Milvus（可选）；文件与工作区存于运行时目录 | 单文件 SQLite（better-sqlite3 + Drizzle），数据目录可自定义；项目文件、技能库、知识库原文件与工作区落在本地磁盘 |
| 登录与权限 | XXL-SSO 登录（登录态存 Redis）；管理员 / 普通用户角色，动态菜单与按钮权限，用户可被授权访问多个业务空间 | 无登录与角色体系，单机单用户直接使用，数据仅存本机 |
| 应用中心 | 无独立应用中心；SKILL / MCP / 内置工具由「扩展中心」统一承载 | 应用中心（我的应用 / 应用市场），支持安装、启用、停用、卸载与应用配置；内置笔记、AI 翻译、工具箱、Bot 助理等应用，卸载不删除本地业务文件 |
| 多语言/主题/I18N | Vue3 + Element Plus + TypeScript；中 / 英 i18n（语言由后台配置下发）；支持浅色 / 深色模式、主题色与侧边栏风格切换，动态菜单 | Vue3 + Element Plus + TypeScript；中 / 英 i18n（修改语言需重启）；支持浅色 / 深色 / 跟随系统、14 套主题配色，以及自定义 Logo、背景图与不透明度等品牌设置 |
| 部署与运维 | 前后端分离开发（前端 :3000，后端 :8080），生产前端产物内嵌进 API 单包单端口部署；提供 Docker Compose 一键部署（MySQL / Redis / Milvus / API / Sample） | electron-builder 三平台打包（macOS dmg / zip、Windows nsis、Linux AppImage / deb），支持免安装的 `pack` 目录构建；客户端支持检查更新与引导下载 |
| 内核技术栈 | Spring Boot + MyBatis + spring-ai + XXL-SSO + Redis Stream + 官方 Java MCP SDK；RAG 支持 Redis / Milvus | Electron + Vue3 + **Pi**（`pi-ai` + `pi-agent-core` + `pi-mcp`，独立 `utilityProcess` 运行时）+ better-sqlite3 / Drizzle |

### 4.3 差异剖析

两版共享同一套核心概念（Agent 编排、MCP + SKILL + RAG、长期记忆、定时任务、文件 / 终端工具），差异源于服务对象与运行环境不同：

1. **产品定位**：云版是团队协作平台——多空间集中管理资源，Agent 可一键发布为免登录公开地址，配套访客会话、用户管理与审计；本地版是个人桌面工作台——围绕本地项目与日常办公，内置笔记、翻译、工具箱、Bot 助理等应用。
2. **运行架构**：云版基于 Spring Boot + Spring AI，对话与定时任务经 Redis Stream / 主节点锁在多节点间协同，支持集群扩展、断线续传与任务接管；本地版基于 Electron + Pi Agent，界面、主进程与 `utilityProcess` 运行时分离，模型调用与工具执行均在本地完成。
3. **工具边界**：云版工具运行在服务端运行目录，按「空间 → Agent → 访客」隔离工作区；本地版工具直接操作本机项目目录，并提供统一工具面板（文件 / Git / 终端 / 浏览器）、Browser Use 与 Computer Use。
4. **能力侧重**：云版强在集中编排、对外发布与团队治理；本地版强在本地闭环与个人自动化，如项目沙箱、Bot 任务委派、定时任务、应用中心与桌面操控。
5. **数据与扩展**：云版中心化存储（MySQL + Redis，Milvus 可选），扩展以在线管理 MCP / SKILL / 知识库为主；本地版数据全部落在本地 SQLite 与磁盘目录，零外部依赖、可离线使用，并提供扩展中心、应用中心与技能 / MCP 市场。
6. **安全边界**：云版以 SSO、空间隔离、RBAC 与审计日志构建组织级权限，Agent 工具受资源权限约束；本地版无账号体系，以「三档资源权限 + 路径闸门 + 敏感操作拦截」控制本机访问，越界写入 / 命令需内联审批，无人值守会话自动拒绝。

简言之，**云版解决「多人协作、集中治理与对外发布」，本地版解决「数据不出本机、直接操作本机项目与桌面」**，可按场景独立使用或组合落地。

### 4.4 使用场景与选型建议

| 场景 | 推荐版本 | 理由 |
|---|---|---|
| 企业内部统一建设 AI 应用平台，多团队 / 多业务线 | **云版** | 多空间隔离、RBAC 权限、集中管理供应商与知识、审计日志 |
| 将 Agent 作为对外服务发布给访客或第三方系统 | **云版** | 一键发布 UUID 公开地址，管理端可观测访客对话（v1.2.0 规划 OpenAPI） |
| 需要集群部署、高并发、断线续传的生产级部署 | **云版** | SSE 无状态化 + Redis Stream，任一节点可服务任一连接 |
| 个人开发者本地写代码、改项目、跑命令 | **本地版（Desk）** | 项目目录沙箱 + 终端 + 文件面板，直接在本地工程上干活 |
| 隐私 / 离线 / 数据不出本机的场景 | **本地版（Desk）** | 零服务依赖、数据仅存本地 SQLite，不连外部数据库 |
| 想要开箱即用的桌面 Agent 体验（类 ChatGPT Desktop） | **本地版（Desk）** | 跨平台一键安装，预置多供应商，快速开始对话 |

> 组合使用建议：团队用 **云版** 做统一平台与对外发布，个人上手 **本地版（Desk）** 做本地编码工作台；两版各自独立、互不依赖，可分别安装使用。

### 4.5 整体架构

XXL-AI 采用「**云本结合**」：云版（Web / 服务端）与本地版（Desk 桌面端）同源互补。整体自上而下分为**入口、前端、应用、运行时、支撑、外部**六层：

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ 入口层    管理端 admin（浏览器） · 公开端访客 /#/chat/{uuid} · Desk（macOS / Windows / Linux）   │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 前端层    云版   xxl-ai-ui：Vue3 + Vite + Element Plus + TS · 开发 :3000 · 生产内嵌进 API        │
│           本地版 Desk Renderer：Vue3 + Element Plus · contextBridge → window.desk.*              │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 应用层    云版   xxl-ai-api :8080（Spring Boot + MyBatis + XXL-SSO）                             │
│                  framework：登录鉴权 · RBAC 菜单/按钮 · 系统管理 · 审计日志                      │
│                  business：space · supplier · knowledge · mcp · skill · agent · chat             │
│                            · memory · schedule · session · tool                                  │
│           本地版 Desk Main：窗口/生命周期 · IPC 网关 · SQLite(Drizzle) · 调度/Bot/翻译托管       │
│                  Harness 托管 · 越界审批编排 · 文件 / Git / 终端 / 浏览器 / 桌面服务             │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 运行时层  云版   harness：loop · content · session · tool · runtime · model · memory             │
│                            · mcp · skill · rag（无 Controller，ChatStreamTool 调度）             │
│           本地版 Harness Worker（utilityProcess）：Pi（pi-ai + pi-agent-core + pi-mcp）          │
│                  loop / tool / model / memory / mcp / skill；Bot / 翻译为独立 Worker             │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 支撑层    云版   MySQL（业务/平台表）· Redis（登录态 + 对话任务/结果流 + 调度锁 + 向量检索）     │
│                  Milvus（可选向量库）· 运行时目录（skills / projects / tmp，需持久卷）           │
│           本地版 SQLite 单文件（better-sqlite3 + Drizzle）· 本地磁盘 · 文件 · 终端 · 浏览器      │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 外部层    OpenAI 兼容供应商（对话 / 嵌入模型）· 远程 / 本地 MCP 服务 · xxl-ai-sample（可选）     │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

## 五、总体设计（云版）

### 5.1、架构图：前后端分离&分布式架构

云版是**前后端分离、可水平扩展的 Web 服务架构**：开发期前端独立启动、通过 Vite 代理访问后端；部署期前端产物内嵌进后端 jar，以单进程单端口发布。多节点同构部署，登录态、对话任务流与定时调度通过 Redis 协同，任一节点都能承接请求。

- **单向分层**：入口 → 前端 → 应用 → 运行时 → 支撑 → 外部，依赖自上而下，层间边界清晰；分层全景见 §4.5。
- **开发分离、部署合并**：开发期前端 :3000、后端 :8080 独立迭代；部署期 `build + sync:dist` 将前端产物内嵌进 API jar，无需 Nginx 与 History 回退（Hash 路由）。
- **能力按职责落位**：平台能力（鉴权、RBAC、系统管理、审计）放 `framework`；业务资源管理放 `business`；Agent 运行时（对话循环、模型、RAG、MCP、SKILL、记忆）收敛在 `business/harness`，不暴露 Controller。
- **生成与传输解耦**：对话请求节点只做校验落库与转发，生成与 SSE 推送经 Redis Stream 的任务流 / 结果流衔接；断线或刷新可凭 `msgId` 在任意节点续传（详见 §5.4.9）。
- **无状态集群**：登录态共享存 Redis，定时调度通过 Redis 主节点锁保证单点执行，MySQL 与 Redis 为多节点共享底座，运行时目录挂载持久卷。

**架构图：**

```
┌───────────────────────────────────────── 客户端 / 入口 ──────────────────────────────────────────┐
│  管理端 admin（浏览器，登录）          公开端访客 /#/chat/{uuid}（免登录）                       │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ HTTP / SSE
┌───────────────────────────────────────── 接入层（可选） ─────────────────────────────────────────┐
│  Nginx / SLB 负载均衡 —— SSE 无状态化：断线 / 刷新重连可落任意节点                               │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ HTTP / SSE
┌─────────────────────────────────────── 前端层  xxl-ai-ui ────────────────────────────────────────┐
│  Vue3 + Vite + Element Plus + TypeScript · Hash 路由 · 中 / 英 i18n                              │
│  开发期（前后端分离）：Vite :3000  ── /api 代理 ──►  xxl-ai-api :8080                            │
│  部署期（前端内嵌）：build + sync:dist → classpath:/static/** 随 :8080 发布                      │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ 生产同源：页面与接口同端口 :8080
┌────────────────────── 应用层  xxl-ai-api 集群（节点同构 · 无状态水平扩展） ──────────────────────┐
│  Spring Boot + MyBatis + XXL-SSO · 每节点内嵌前端产物 · 统一响应 Response{code,msg,data}         │
│  ┌────────────────────────────┐  ┌────────────────────────────┐  ┌────────────────────────────┐  │
│  │ 节点 A · :8080             │  │ 节点 B · :8080             │  │ 节点 N · :8080             │  │
│  │ framework · business       │  │ framework · business       │  │ framework · business       │  │
│  │ harness · worker/SSE       │  │ harness · worker/SSE       │  │ harness · worker/SSE       │  │
│  └────────────────────────────┘  └────────────────────────────┘  └────────────────────────────┘  │
│  framework：登录鉴权 · RBAC 菜单/按钮 · 系统管理 · 审计日志                                      │
│  business：space · supplier · knowledge · mcp · skill · agent · chat                             │
│            memory · schedule · session · tool                                                    │
│  harness：loop · content · session · tool · runtime · model · memory · mcp · skill · rag         │
│  异步线程：ChatStreamTool 消费任务流 · SSE 转发 · 定时调度（主节点锁）                           │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ JDBC / Redis 协议 / gRPC（可选）
┌────────────────────────────────── 分布式协同中枢（基于 Redis） ──────────────────────────────────┐
│  • 流式对话：请求节点校验落库 → XADD 任务流 → 任一节点 worker 竞争消费生成                       │
│              → 写结果流 → 任一节点 SSE 转发；断线 / 刷新凭 msgId 续传                            │
│  • 定时任务：节点竞争 Redis 主节点锁，仅主节点调度触发，多节点共读任务表                         │
│  • 登录鉴权：XXL-SSO 登录态共享存 Redis，任一节点均可完成鉴权                                    │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ 共享存储 / 外部依赖
┌────────────────────────────────────── 支撑层（多节点共享） ──────────────────────────────────────┐
│  MySQL   xxl_ai 库：平台表 + 业务表，按 space_id 空间隔离                                        │
│  Redis   SSO 登录态 · 对话任务流 / 结果流（Redis Stream）· 调度主节点锁 · 向量检索               │
│  Milvus  可选向量库（xxl-ai.rag.store=milvus；默认为 Redis 向量检索）                            │
│  运行时目录 /data/applogs/xxl-ai/runtime：skills / projects / tmp（持久卷）                      │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ HTTP(S) / MCP / Embedding
┌──────────────────────────────────────────── 外部依赖 ────────────────────────────────────────────┐
│  OpenAI 兼容供应商（对话 / 嵌入模型）· 远程 / 本地 MCP 服务 · xxl-ai-sample :8091（可选）        │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**技术选型：**

云版选型围绕三条原则：**生态成熟、部署简单、扩展留白**。核心链路复用 Spring 与 Vue 主流技术栈，AI 能力借助 Spring AI 与官方 MCP SDK 接入，基础设施只保留 MySQL、Redis 两个必选项，Milvus 按需启用。

| 维度 | 选型 | 说明 |
|---|---|---|
| 后端框架 | Spring Boot + MyBatis | 生态成熟、团队上手成本低；单 jar 同时承载接口与内嵌前端 |
| AI 运行时 | Spring AI + 官方 MCP SDK | 统一 OpenAI 兼容协议接入 70+ 供应商；模型实例按供应商配置程序化构建与缓存 |
| 流式与分布式 | SSE + Redis Stream | 任务流 / 结果流解耦生成与推送，支撑无状态多节点与断线续传 |
| 登录鉴权 | XXL-SSO（登录态存 Redis） | 注解式鉴权，登录态共享，天然适配集群与 SSO 集成 |
| 权限模型 | RBAC 菜单 / 按钮级 | 后端下发动态菜单，前端 `v-hasPermi` 校验，新增业务零路由改动 |
| 前端框架 | Vue 3 + TypeScript + Vite + Element Plus | 开发体验好、组件齐全；Hash 路由便于内嵌部署，支持中 / 英 i18n |
| 数据存储 | MySQL + Redis + Milvus（可选） | MySQL 存平台与业务数据（按空间隔离）；Redis 承担登录态、对话流与缺省向量检索；Milvus 用于更大规模向量场景 |
| 文档解析 | Spring AI Tika Document Reader | 统一解析 Markdown / Text / Word / PDF / PPT 等常见文档 |
| 部署运维 | Maven + Docker Compose | 提供 mysql + redis + milvus(可选) + api + sample 一键部署栈 |

### 5.2、Monorepo 仓库

XXL-AI 采用 Monorepo：后端 API、前端 UI、示例 MCP 服务、桌面端与文档、部署编排同仓维护，各模块独立构建，按统一规范协作。

**核心原则**

- **按端划分、独立构建**：`xxl-ai-api` 与 `xxl-ai-sample` 由根 `pom.xml` 统一聚合；`xxl-ai-ui`、`xxl-ai-desk` 各自独立 npm 工程，不参与 Maven 聚合，可按需开发与发布。
- **分层落位**：后端平台能力入 `framework`，业务能力入 `business/{module}`，Agent 运行时入 `business/harness`（不写 Controller）；前端业务按 `modules/business/{module}` 聚合页面 / 接口 / 类型，仅通用件进公共目录。
- **单一来源、版本固定**：数据库初始化脚本集中在 `doc/db`；依赖版本在根 `pom.xml` 与各 `package.json` 中精确固定，统一升级与构建。
- **约定先行、AI 可落位**：统一响应 `Response{code,msg,data}`、`@XxlSso` 鉴权、`xxl-space-id` 空间隔离、中英文案成对提交；`.agents/skills` 沉淀开发规范与落位清单，AI 可按清单生成代码并自检。
- **构建顺序**：先在 `xxl-ai-ui` 执行 `npm run build && npm run sync:dist`，将前端产物同步到 `xxl-ai-api` 静态资源目录，再在根目录执行 `mvn clean package`，最终单包单端口发布。

**仓库目录结构：**

```
xxl-ai/
│
├── pom.xml                                    # 父工程 Maven 配置：聚合后端模块、统一管理依赖版本
├── README.md                                  # 项目说明与快速开始
├── AGENTS.md                                  # 开发规范与 Skill 使用指南
├── .agents/skills/                            # AI 开发 SKILL 目录
│   ├── xxl-ai/SKILL.md                        # 云版开发规范（api + ui）
│   └── xxl-ai-desk/SKILL.md                   # 本地版开发规范（desk）
│
├── doc/                                       # 文档目录
│   ├── db/tables_xxl_ai.sql                   # 建库 + 框架表 + 业务表 + 种子数据【必须】
│   ├── images/ · research/                    # 文档配图与研究资料
│   └── XXL-AI官方文档.md                      # 官方文档
│
├── docker/                                    # Docker Compose 编排目录
│   ├── docker-compose.yml                     # 默认一键部署（mysql + redis + milvus + api + sample）
│   ├── docker-compose-milvus.yml              # Milvus 编排
│   ├── docker-compose-release.yml             # 基于已有镜像部署
│   └── .env                                   # 部署环境变量
│
├── xxl-ai-api/                                # 后端 API 服务（8080；部署期内嵌前端产物）
│   ├── pom.xml                                # Maven 配置（继承父工程）
│   ├── Dockerfile                             # 镜像构建配置
│   └── src/main/
│       ├── java/com/xxl/ai/api/
│       │   ├── XxlAiApiApplication.java       # 启动类
│       │   ├── framework/                     # 平台内置：鉴权、RBAC、系统管理、审计、工具组件
│       │   └── business/                      # 业务扩展包：agent / chat / knowledge / mcp / memory
│       │       │                              #   / schedule / session / skill / space / supplier / tool
│       │       └── harness/                   # 运行时支撑层：loop / content / session / tool / runtime
│       │                                      #   / model / memory / mcp / skill / rag（无 controller）
│       └── resources/
│           ├── application.properties         # 主配置文件
│           ├── mapper/
│           │   ├── framework/system/          # 平台内置 MyBatis 映射文件
│           │   └── business/{module}/         # 业务扩展 MyBatis 映射文件（按模块分目录）
│           ├── i18n/                          # 后端国际化资源（message_{zh,en}.properties）
│           └── static/                        # 前端内嵌产物目标目录（sync:dist 同步）
│
├── xxl-ai-sample/                             # 示例 MCP 服务（@McpTool，Streamable HTTP，8091）
│   ├── pom.xml                                # Maven 配置（继承父工程）
│   ├── Dockerfile                             # 镜像构建配置
│   └── src/main/java/com/xxl/ai/api/sample/   # 启动类、MCP 工具与示例 Controller
│
└── xxl-ai-ui/                                 # 前端 UI 工程（开发 3000；Hash 路由）
    ├── package.json                           # 前端依赖与脚本（dev / build / sync:dist）
    ├── vite.config.ts                         # Vite 构建与开发代理配置
    ├── scripts/sync-dist.mjs                  # 将 dist 同步到 xxl-ai-api 静态资源目录
    └── src/
        ├── main.ts                            # 入口文件
        ├── modules/                           # 模块自包含目录（页面 / 接口 / 类型聚合）
        │   ├── framework/                     # 平台内置模块（auth / system / dashboard / help / common）
        │   └── business/                      # 业务模块（agent / chat / knowledge / mcp / memory / schedule
        │                                      #   / session / skill / space / supplier / tool）
        ├── assets/                            # 图标、图片、样式
        ├── components/                        # 通用组件（Pagination / RightToolbar / SvgIcon）
        ├── composables/                       # 组合式函数（useEnumOption 等）
        ├── directive/                         # 自定义指令（v-hasPermi / v-hasRole）
        ├── i18n/                              # 文案中心（locales/{zh,en}.json）
        ├── layout/ · router/                  # 布局与路由
        ├── store/                             # 状态管理（Pinia）
        ├── utils/                             # 工具类（请求、缓存、Markdown 渲染等）
        ├── types/                             # 全局基础类型
        └── default-settings.ts                # 全局配置
```

### 5.3、二次开发扩展：AI + SKILL辅助

云版将开发规范沉淀为仓库内的 `AGENTS.md` 与 `.agents/skills/xxl-ai/SKILL.md`，供 AI 编程助手直接读取。开发者新增或改造业务模块时，由 AI 按平台约定完成「需求确认 → 方案与 SQL 落盘 → 前后端落位 → 菜单权限注册 → 编译与联调验证」，减少落位偏差与重复沟通。

> 说明：本节的 SKILL 指源码仓库 `.agents/skills/` 中面向 **AI 编程助手** 的开发规范；平台内供 Agent 运行时加载的技能见 [5.4.3、SKILL 技能](#543skill-技能)，两者不是同一概念。

**规范文件**

| 文件 | 定位 | 主要内容 |
|---|---|---|
| `AGENTS.md` | 云版 / 本地版通用底线 | 设计原则、变更边界、命名与注释、依赖版本、国际化、验收与提交、Skill 索引 |
| `.agents/skills/xxl-ai/SKILL.md` | 云版开发手册（api + ui） | 环境与命令、工程结构与 `business / harness` 边界、需求方案模板、SQL 执行规范、后端六件套、前端页面 / 接口 / 类型、菜单权限、校验清单、参考实现 |

**使用方式**

1. 在仓库根目录打开支持读取 `AGENTS.md` / Skill 的 AI 编程助手；助手可根据描述自动加载对应 Skill，也可在提示词中显式指定规范文件。
2. 用自然语言描述需求（模块与业务命名、字段与校验、页面形态、菜单授权、验证范围等），AI 先确认需求再开始编码。
3. AI 在 `xxl-ai-spec/{yyyyMMdd}-{business}/` 下落盘 `方案.md` 与 SQL 脚本，随后按规范生成并放置代码。
4. 按 Skill 的「校验清单」逐项核对，并完成编译、类型检查与前后端联调；AI 生成结果仍需人工 Review。

**标准交付链路**

| 阶段 | 产出 / 落位 | 关键约束 |
|---|---|---|
| 需求确认 | `xxl-ai-spec/{yyyyMMdd}-{business}/方案.md` | 先确认再编码，需求结论随实现同步回填 |
| 数据库 | `{business}-table.sql`、`{business}-init.sql` | 表名 `xxl_ai_*`，脚本首行 `SET NAMES utf8mb4;` |
| 后端 | `business/{module}` 六件套 + Mapper XML | Controller 全 `@XxlSso`、统一 `Response`、分页 `offset/pagesize`；运行时能力归 `business/harness`，不写 Controller |
| 前端 | `modules/business/{module}/{types,api,pages}` | 模块内自包含，文案走 `t()` 且 zh/en 成对 |
| 菜单权限 | `XxlRoleEnum#buildRoleResources` | 菜单注册到对应角色分支，按钮 `v-hasPermi` 复用菜单权限标识 |
| 验证 | 编译 / 类型检查 / 联调结果回填 `方案.md` | 先过设计原则，再核对结构与实现；起 8080 + 3000 验证菜单与 CRUD |

**示例提示词**（按实际需求替换）：

```text
请先阅读 AGENTS.md 与 .agents/skills/xxl-ai/SKILL.md，按云版规范新增「产品管理」模块：
- 模块/业务：product，前后端同步落位
- 字段：名称（必填）、编码（唯一）、状态（0 正常 / 1 停用）
- 页面：标准 CRUD 列表页
- 菜单与角色授权一并注册
先确认需求并生成方案与 SQL，再按规范实现并完成验证。
```

**注意事项**

- 规范随代码持续演进，**以仓库内 `AGENTS.md` 与 `SKILL.md` 为准**，本文档仅作导读。
- 涉及架构边界调整或规范冲突时，AI 应先停止并说明，由开发者确认后再改，不自行改动分层与公共契约。
- AI 负责按模板快速生成等价代码，不替代需求评审、代码 Review 与联调验收。

### 5.4、Harness设计

云版把 Agent 运行时能力统一收敛到 Harness 层，与业务管理明确分工：业务模块负责 Agent、供应商、知识库、SKILL、MCP 等资源的配置、权限与生命周期，Harness 负责一轮对话中的上下文装配、模型调用、工具执行、过程记录、失败重试与终态收敛。Harness 不对外暴露接口，也不感知具体业务模块的 CRUD 逻辑。

设计目标可以概括为四点：**运行与接入解耦**，请求节点只负责校验、落库与结果转发，生成任务由集群中任意节点消费；**能力可组合**，模型、工具、知识库、技能与记忆按 Agent 配置动态装配，新增能力不需要改对话主流程；**故障不扩散**，记忆注入、单库检索、单个工具或外部服务失败只降级自身，不阻断整轮对话；**过程可观测、结果可恢复**，模型步骤与工具调用完整留痕，连接断开或节点异常后仍能续传或兜底收尾。

#### 5.4.1、Harness 流程

```text
用户 / 访客
   │  POST /chat/send
   ▼
接入节点（校验、落库、投递、转发）
   ├── 写用户消息 + 助手占位 + 会话置 running ──▶ MySQL
   ├── 投递生成任务 ──▶ Redis 任务队列
   └── 订阅结果流 ◀── Redis 结果流 ◀── worker 增量写入
                                   ▲
                                   │ 消费任务 / 执行生成
                     worker 节点（ChatTool）
                       ├─ 装配上下文与工具
                       ├─ 模型与工具循环
                       └─ 回写事件 / 状态 / 指标 ──▶ MySQL
```

一轮对话围绕「用户提问 → 上下文装配 → 模型与工具循环 → 终态收敛」展开：

1. **请求接入**：接入节点校验 Agent 是否已发布、会话是否归属该 Agent、附件是否合法，然后写入用户消息和助手占位消息，把会话置为运行中；生成任务投递到分布式队列，当前节点订阅该助手消息的结果流并建立 SSE 连接。
2. **上下文装配**：消费任务的 worker 重新加载 Agent 与模型配置，按固定顺序装配系统指令、历史消息、当前提问与附件、可用工具以及知识检索策略。系统指令包含 Agent 指令、长期记忆、资源权限说明与文件交付约定；历史消息只取正文，按当前模型是否多模态还原附件。
3. **生成与工具循环**：模型流式返回思考与正文；如果产生工具调用，系统记录工具事件、执行工具并把结果回填给模型，直到模型给出最终回答或达到终止条件。每次真实模型请求前的完整上下文都会固定在对应步骤中，便于观测与复盘。
4. **过程回写**：思考、正文、工具进度、运行提示、失败重试与错误实时写入执行事件并推送到结果流；助手消息本身只在最后写入最终正文，避免中间失败尝试污染答案。
5. **终态收敛**：生成结束后统一回写消息状态、会话状态和用量指标。未产生正文的异常统一重试，连续失败达到上限才失败；已产生正文后的断流或长度截断按「截断」收敛，保留已生成内容但不自动续写；用户主动终止则中断生成、回收工具进程并标记为已终止。无论成功还是失败，都会保证前端收到明确结束信号。

对话完成后，后台归档线程异步处理长期记忆，不占用回复主链路。整体原则是**主流程只依赖当前请求必需的能力**，记忆、归档、知识库等增强能力都可以降级，不能拖垮对话本身。

#### 5.4.2、模型供应商

平台统一采用 OpenAI 兼容协议接入模型，以「供应商 + 模型」两级管理，屏蔽不同厂商的协议差异。供应商负责接口地址、密钥、自定义请求头与启停状态，模型负责标识、用途、标签与上下文窗口，支持连通测试与远程模型列表拉取。

| 模型类型 | 用途 | 可用标签 | 典型场景 |
|---|---|---|---|
| 会话模型 | 对话、定时任务 | 推理、多模态 | Agent 对话与工具调用 |
| 嵌入模型 | 知识库向量化 | 多模态 | 文档向量化与检索 |
| 文生图模型 | 图片生成能力预留 | 多模态 | 后续扩展 |

推理标签决定模型是否支持推理思考，多模态标签决定图片能否直接作为模型输入；上下文窗口由模型配置提供，缺省使用 100 万 Token。会话只能绑定会话模型，知识库只能绑定嵌入模型，从配置阶段避免错配。

运行时关闭框架默认自动装配，按供应商配置程序化构建模型实例，并基于配置指纹缓存复用：同一模型在配置未变化时跨会话共享实例，供应商或模型变更后自动失效重建；只有自定义请求头含会话占位符时才按会话隔离实例。调用层统一处理流式 Token 用量回收、分段超时（建连、空闲读与整轮上限分开控制）以及自定义请求头替换。SDK 层重试被关闭，重试统一由对话编排层控制，避免两层重试叠加放大请求量。

#### 5.4.3、SKILL 技能

SKILL 采用「文件即插件」的组织方式：一个技能是一个目录加一份 `SKILL.md`，配合脚本、模板等附属文件沉淀领域流程与操作规范。平台负责上传解析、持久化、物化为运行时目录，并在对话中按需加载。

```text
上传压缩包 → 解析 SKILL.md 与文件树 → 校验（体积/路径/重名）
   → 事务写入数据库 → 同步物化到空间共享目录 → 按需注入技能索引
                                                 └─ 模型需要时读取完整正文
```

上传支持压缩包形式，一个包内可包含多个技能根。系统会先统一校验文件数量、单文件与总文本体积、路径安全、元信息格式以及同空间重名，全部通过后事务落库，避免出现半导入状态；临时文件解析完成后立即清理。

运行时将数据库中的技能文件树物化到当前空间的共享目录，通过版本指纹判断是否需要重建，并用跨节点文件锁保证集群下同一技能不会并发物化。对话时只向模型注入技能名称与简介索引，完整正文由模型按需读取，既让模型知道有哪些能力，又避免大量技能内容常驻上下文。技能目录同时加入文件工具的可读白名单，供模型读取附属文件或执行脚本；技能变更、停用或删除后，物化目录会同步清理。

#### 5.4.4、MCP 工具

MCP 负责把外部系统能力接入 Agent，支持远程 Streamable HTTP 与本地 stdio 两种形态，协议通信基于官方 Java MCP SDK 实现，不自行实现协议细节。

平台按「配置管理 → 连接与工具发现 → 对话装配」分层：配置层保存服务地址、请求头或本地启动命令；运行时层按配置指纹缓存连接，把 MCP 工具转换为对话可用的工具回调；业务层负责 MCP 的增删改查、连通测试与工具列表展示。连接配置变化后自动重建连接，单个服务连接失败或超时只跳过该服务，不影响其它 MCP 服务与正常对话。仓库内提供示例 MCP 服务，便于用户验证接入与联调。

#### 5.4.5、内置工具

云版内置工具聚焦「文件与终端」，作为 Agent 在服务工作区内动手操作的基础能力。文件工具覆盖读取、查找、内容搜索、写入与编辑，终端工具用于执行命令；工具是否装配由 Agent 的开关决定，具体开放范围由资源权限决定。

| 权限档位 | 文件工具 | 终端 | 适用场景 |
|---|---|---|---|
| 仅可查看 | 读取、查找、内容搜索 | 不开放 | 仅问答与资料分析 |
| 工作区内修改 | 读写与编辑 | 按开关开放 | 生成文件、执行命令完成任务 |

工具的工作目录固定为当前 Agent 与访客对应的工作区，文件白名单限定为工作区与本次技能目录，云版不开放全局文件读取，这是多租户场景下控制数据边界的关键。终端进程由统一跟踪器管理，用户终止或删除 Agent 时同步回收，避免残留进程。

扩展中心只展示内置工具目录，不参与执行；工具名称与运行时实际装配保持一致，防止文档说明与真实能力脱节。新增内置工具时同时扩展工具目录与运行时装配入口，不改变对话主流程。

#### 5.4.6、RAG 知识库

知识库承担 Agent 的语义记忆：把文档解析、切分、向量化后存入向量存储，对话时根据用户问题召回相关片段并注入当前上下文。

```text
文档接入 → 解析为文本 → 分片 → 嵌入模型 → 向量存储（Redis / Milvus，按知识库隔离）
用户提问 → 生成查询向量 → TopK 召回 → 合并排序 → 注入当前提问 → 模型
```

文档支持常见文本、Markdown、Office 与 PDF 格式。上传后由解析组件提取纯文本并限制单文档长度，按段落优先切分，超长段落保留重叠；向量化调用知识库绑定的嵌入模型，统一经过批处理策略同时控制 Token 上限与单批条数，兼容不同嵌入服务对批量输入的限制。向量存储抽象为 Redis 与 Milvus 两种实现，Redis 为缺省方案，Milvus 适合更大规模部署；每个知识库存放独立索引或集合，距离统一按余弦计算，写入后会校验索引数量与向量维度，避免静默写入失败。

对话时按 Agent 绑定的知识库逐个装配检索策略，检索结果作为当前提问的上下文交给模型，不写入系统提示词。每次检索会记录为独立工具事件，展示命中的知识库、片段与耗时；单个知识库装配或检索失败只输出降级提示并跳过，不影响其它知识库与对话主流程。知识库或嵌入模型配置变化后，向量存储缓存自动失效，避免继续使用旧配置。

#### 5.4.7、定时任务

定时任务让 Agent 按计划自动工作。设计上不另起一套执行引擎，而是把任务视为「会话模板 + 触发规则」：到点后复用正常的会话与 Harness 链路执行，因此工具、知识库、记忆与流式输出行为与手动对话完全一致。

```text
各节点定时同步任务快照（默认 30s）
              │
主节点（分布式锁）每 1s 扫描到期任务
              ├─ 计划时刻已到 → 推入时间轮
              ├─ 错过超过阈值 → 按过期策略记录或补跑一次
              ▼
        执行线程池（准入裁决：启停 / 并发 / 会话阻塞 / 引用有效）
              ├─ 新建或复用任务会话
              └─ 投递 Harness 生成，写入运行日志
                         ▲
日志巡检（每 60s，独立主节点锁）── 回填未结束日志、处理超时与异常终态
```

任务归属「访客 × Agent」，同一访客在同一 Agent 下最多创建 100 个任务；触发规则支持单次、间隔、循环与 Cron 四种编辑方式，底层使用 7 段表达式并校验最小间隔 60 秒。执行侧支持每次新建会话或复用上次会话，复用场景遇到会话正忙时按策略跳过或终止后重跑；错过的触发默认只记录最近一次，也可以选择补跑一次，避免机器离线后雪崩式回溯历史计划。

调度层拆分为相互独立的三部分：**任务同步**把全部任务定期同步到节点本地快照，避免每次调度都查库；**任务派发**由持有主节点锁的节点驱动，按计划时间把即将到期的任务放入时间轮，到点后完成准入裁决与任务投递；**日志巡检**独立运行，只负责回填未结束日志的终态、处理任务或会话缺失、超时终止等异常。三者通过主节点锁避免集群重复调度，通过日志中计划时刻唯一约束保证同一任务同一时刻至多执行一次。

#### 5.4.8、项目与工作区

云版不设置独立的「项目」概念，最小运行单元是 Agent × 访客：同一 Agent 面向不同访客拥有彼此隔离的工作区和会话。

工作区用于存放会话上传文件与 Agent 执行过程中生成的文件，文件工具和终端都被限制在对应工作区内。会话上传只保存工作区相对路径与元信息，限制单文件大小与单轮附件数量；附件发送前由服务端重新校验路径、真实文件与类型，防止伪造路径越界读取。文件内容通过独立挂载路由访问，解析路径时拒绝路径穿越与软链接逃逸，并对 HTML、SVG 等可执行内容追加沙箱响应头。

多模态模型可直接读取工作区内的图片，非多模态模型、非图片附件或超限文件则回退为路径块，由模型调用文件工具读取。删除 Agent 时，系统按「工作区 → 会话与消息 → 长期记忆 → Agent」的顺序清理，清理失败则保留 Agent 以便重试，避免留下孤儿数据。

#### 5.4.9、流式对话

流式对话需要同时解决三个问题：多节点水平扩展、断线与刷新续传、连接断开后生成结果不丢失。云版采用「任务队列 + 结果流 + 独立转发」的方案，将生成与连接彻底解耦。

```text
客户端              接入节点                任务队列           Worker              结果流
  │ ── send ───────▶ │                       │                  │                   │
  │                  │ 校验 + 落库 + 投递 ──▶ │                  │                   │
  │                  │ 订阅结果流 ─────────────────────────────────────────────────▶ │
  │                  │                       │ ── 竞争消费 ───▶ │                   │
  │                  │                       │                  │ 模型/工具增量写入 ▶ │
  │ ◀── SSE 事件 ─── │ ◀────────────────────── 读取结果流 ────────────────────────── │
  │                  │                       │                  │                   │
  │ ── resume ─────▶ │ 从 lastEventId 之后继续读取（不重新生成）                       │
```

- **发送阶段**：接入节点完成校验与落库后，把生成任务写入分布式任务队列，并立即订阅该助手消息对应的结果流；worker 在任意节点竞争消费任务并执行生成，增量结果写入结果流，转发节点从结果流读取并推送 SSE。
- **续传机制**：助手占位消息主键同时作为结果流标识；每个事件带递增 ID，前端记录最后收到的事件 ID，断线或刷新后从该位置继续读取，不重新调用模型。结果流默认保留 10 分钟并在生成期间持续续期；单条 SSE 连接有超时上限，但只断开连接，不终止后端生成。
- **容错与回收**：worker 执行任务期间通过租约表明存活并定期续期；worker 异常退出后，未被确认且无活动租约的任务会被其它节点重新认领，避免任务永久卡住；生成时间过长且无活动租约时由兜底机制完成收尾并通知前端。前端在生成过程中有定时对账兜底，发现后端已结束时回读最终状态。

| 场景 | 处理策略 |
|---|---|
| 未产生正文的异常 | 自动重试，连续失败达到上限后落失败终态 |
| 已产生正文后断流 / 超长 | 按截断收敛，保留已生成内容，不自动续写 |
| 用户主动终止 | 跨节点同步终止，中断生成并回收工具进程 |
| worker 失联 | 租约过期后由其它节点认领未确认任务，或由超时机制收尾 |

该方案不使用粘性会话，不要求网关支持 WebSocket，任意节点都可以接入请求、执行生成或转发结果，适合容器化与弹性扩缩容部署。

#### 5.4.10、运行时目录设计

云版运行时文件统一放在可配置的运行时根目录下，按业务空间划分一级目录，空间内再区分技能、工作区、知识库与临时文件：

```text
{xxl-ai.runtime.root}/
└── space_{spaceId}/                                  # 业务空间隔离
    ├── skills/
    │   ├── .locks/skill_{skillId}.lock               # 技能物化文件锁（跨节点）
    │   └── skill_{skillId}/
    │       ├── .fingerprint                          # 版本指纹，变更触发重建
    │       └── SKILL.md                              # 技能正文与附属文件
    ├── projects/
    │   └── agent_{agentId}/user_{visitorId}/         # Agent × 访客工作区
    │       └── tmp/                                  # 会话上传文件
    ├── knowledge/
    │   └── knowledge_{knowledgeId}/                  # 知识库原始文档
    │       └── {docId}.{ext}
    └── tmp/
        ├── skills/{skillId}/                         # 技能下载 / 解压缓存
        ├── skills/upload/                            # 技能上传临时目录
        └── ...                                       # 其它临时文件
```

- **技能目录**：技能文件树的共享物化目录，供技能工具与文件工具读取；按版本指纹同步，技能变更、停用或删除时清理。
- **工作区目录**：按 Agent 与访客隔离，存放会话文件与工具执行产物；删除 Agent 时整体回收。
- **知识库目录**：按知识库存放上传的原始文档，供解析、下载与重建向量使用；知识库或文档删除时同步清理。
- **临时目录**：技能上传、下载、解压等一次性文件，解析完成后清理，不参与备份。

运行时目录与数据库分离，不随数据库备份；技能可由数据库重新物化，临时目录可随时清理，工作区与知识库原文件建议随部署持久化。访客标识在拼入路径前经过字符净化与长度限制，空值归为匿名目录，避免路径穿越。

#### 5.4.11、会话与上下文

云版将对话数据拆成三层：

```text
xxl_ai_session          会话属性 / 实时状态 / 指标与上下文快照
   └── xxl_ai_session_message    用户输入 + 助手最终输出
          └── xxl_ai_session_event    模型步骤 / 工具 / 提示 / 重试 / 错误
```

这样会话列表与观测面板可以读取轻量数据，完整执行过程又不会丢失，也不需要把中间思考与失败尝试混入消息正文。

一轮对话内的模型步骤按「一次模型请求 + 该请求发起的工具调用」划分：工具调用会结束当前模型步骤并开启下一轮，知识库检索归属于当前步骤之前，不单独计步。每次真实模型请求前的完整输入都会固定在对应步骤中，后续重试不会覆盖历史快照，便于准确还原每一步模型看到了什么。

上下文装配顺序固定为：系统指令（Agent 指令、长期记忆、资源权限说明与文件交付约定）→ 最近历史消息 → 当前提问与附件 → 工具 → 知识检索。历史消息只读取正文，不依赖事件重建，按配置保留最近 50 条；未完成的助手占位会被跳过，空回复补充可读说明，历史附件按当前模型的多模态能力重新还原。

会话首条消息自动生成标题，取提问正文或首个附件名并限制长度；定时任务会话保留任务名。删除用户消息时连带删除其后的助手回复与事件；删除会话时分批清理事件、消息与会话主记录；会话管理端查询始终校验空间与 Agent 归属。

#### 5.4.12、长期记忆

云版记忆体系覆盖短期会话记忆、长期巩固记忆、知识库语义记忆与 SKILL 程序记忆。其中长期记忆以「Agent × 访客」为维度，把多次对话中的用户画像、偏好、事实、目标与进展沉淀下来。

长期记忆采用单字段 Markdown 维护，按固定五个维度组织：用户画像、偏好习惯、关键事实、目标与意图、近期进展。记忆的写入不与对话同步，而是一条独立的后台流水线：

```text
对话结束（不触发同步写入）
        │
后台归档线程（默认每 60s，Redis 分布式锁保证单节点执行）
        │ 按 last_msg_id 水位线读取新增对话
        ▼
模型抽取 / 合并 / 去重 / 定长截断 ──▶ upsert 记忆 + 推进水位线
        │
下一轮对话 ──▶ 读取记忆 ──▶ 合并系统指令（冲突时以当前表述为准）
```

这种增量水位线设计避免重复扫描历史，也保证同一访客只有一份最新记忆。对话时只读取已有记忆，并在注入时明确约定「历史记忆可能与当前表述冲突，以当前表述为准」，防止旧记忆覆盖用户最新意图；记忆查询失败则降级为原始系统指令。管理端提供记忆查看、修改与删除能力，用于人工纠正模型抽取可能产生的错误。

#### 5.4.13、权限控制

云版权限体系分为管理端权限、空间边界与运行时权限三层：

| 层级 | 控制机制 | 解决的问题 |
|---|---|---|
| 管理端 | 登录态校验 + 权限标识校验 + 角色静态菜单 | 谁能访问哪些管理功能 |
| 空间边界 | 请求携带当前空间 + 服务层归属校验 | 防止跨空间读取或修改数据 |
| 运行时 | 资源权限裁剪工具 + 工作区与技能目录白名单 | 限制 Agent 实际可读写与执行的范围 |
| 公开端 | Agent 访问地址 + 访客标识隔离 | 公开对话不进入后台权限体系 |

- **管理端权限**：接口统一经过登录鉴权，需要按钮级控制的接口再校验权限标识；角色与菜单资源采用静态枚举定义，管理员与普通用户看到不同菜单，前端按钮按权限显隐，不依赖额外的角色资源关联表。
- **空间边界**：管理端所有业务接口都以当前空间为上下文，服务层再次校验资源归属，不能仅靠前端传入的空间标识读取或修改其它空间数据。
- **运行时权限**：Agent 的资源权限在工具装配阶段生效，只读档不装配写工具与终端；文件与终端限制在对应工作区，终端进程受生命周期管理；系统指令中的权限说明只用于引导模型，真正的边界由工具装配与执行层保证。
- **公开端隔离**：公开对话以 Agent 访问地址与访客标识隔离，不进入管理端权限体系；管理端查看访客会话时仍受空间与菜单权限约束。

### 5.5、重点设计

#### 5.5.1、业务数据模型设计

云版的数据模型围绕「空间 → 资源 → Agent → 会话」四层组织：空间承载租户隔离与授权，资源域提供模型、知识、工具与技能，Agent 把资源组合成可运行能力，会话域记录对话结果与完整执行过程。

```text
xxl_ai_space（业务空间）
  ├── xxl_ai_user_space ── xxl_ai_user/role        用户与空间授权
  ├── Supplier ── Model                            供应商与模型
  ├── MCP / SKILL(+File) / Knowledge(+Doc)         扩展资源与知识资产
  ├── Agent ── 绑定 Knowledge / MCP / SKILL         能力编排实体
  │      ├── Session ── Message ── Event            会话、消息与执行轨迹
  │      ├── Memory（按 Agent × 访客）              长期记忆
  │      └── Session（trigger_type=schedule）       定时任务产生的会话
  └── ScheduledTask（按 Agent × 访客）── 关联 Session
```

| 领域 | 核心实体 | 职责与关系 |
|---|---|---|
| 平台与空间 | 用户、配置、日志、空间、用户-空间授权 | 承载管理端账号、系统配置、审计与租户边界 |
| 供应商与模型 | 供应商、模型 | 空间级模型接入配置；模型按会话 / 嵌入 / 文生图分类 |
| 扩展资源 | MCP、SKILL、技能文件、知识库、知识文档 | 独立维护可复用能力资产；被 Agent 多选绑定 |
| Agent | Agent、访客 | 能力编排与发布单元；访客用于公开端会话与工作区隔离 |
| 会话 | 会话、消息、执行事件 | 会话保存属性与统计快照；消息保存最终内容；事件保存过程 |
| 记忆与任务 | 长期记忆、定时任务、任务日志 | 记忆按 Agent × 访客归档；任务按访客 × Agent 定义并关联任务会话 |

设计上重点考虑四件事：

- **资源与运行解耦**：模型、知识库、MCP、SKILL 等资源独立管理，不嵌入 Agent 表；Agent 只保存绑定关系与运行配置。资源可以跨多个 Agent 复用，修改资源不需要复制配置，也让运行层可以按需装配。
- **会话三层拆分**：会话保存模型、权限、摘要与统计快照，消息只保存用户输入和助手最终输出，模型步骤与工具调用单独记录为执行事件。这样会话列表读取轻量，观测与回放又能拿到完整轨迹，也避免失败重试或中间思考污染最终答案。
- **多租户与多身份建模**：核心资产显式归属空间，子数据通过父实体归属并在服务层校验，便于按空间过滤与后续分库演进；公开端以「Agent + 访客」为维度，访客只用于隔离会话、工作区与长期记忆，不进入管理端用户体系。
- **应用层维护关联与生命周期**：表结构统一使用业务前缀、审计时间字段和状态字段，不建数据库外键；删除 Agent、会话、知识库或任务时，由所属业务服务按「子数据 → 主数据」顺序编排级联清理，清理失败保留主记录以便重试，避免产生孤儿数据。定时任务通过会话记录触发来源与任务关联，任务日志以计划时刻唯一约束保证执行幂等。

#### 5.5.2、租户与空间隔离

平台以「业务空间」作为租户隔离边界，隔离覆盖配置、数据、会话与向量存储：

```text
请求 ──▶ 登录态校验 ──▶ 校验当前空间（存在 / 启用 / 用户有权限）
                              │
                              ▼
                    仅返回该空间下的资源与会话
                              │
                    ┌─────────┼──────────┐
                    ▼         ▼          ▼
                数据库过滤   运行时目录   知识库向量索引
              （space_id）  space_{id}   kb_base_{id}

公开端：Agent uuid + visitorId ──▶ 仅访问该 Agent 的访客会话与工作区
```

- 供应商、知识库、SKILL、MCP、Agent 等核心资产直接归属空间；模型、文档、技能文件、会话、事件、记忆、定时任务通过父实体归属，管理端接口同时校验空间与父子关系。
- 前端切换空间后在请求中携带空间标识；后端统一校验空间是否存在、是否启用，以及当前用户是否被授权访问该空间。管理员可见全部空间，普通用户只可见被授权空间。
- 空间删除有明确约束：至少保留一个业务空间，已授权给用户或仍存在业务资产的空间不能删除，防止误删造成数据不可恢复。
- 公开对话端以 Agent 访问地址和访客标识隔离会话与工作区，不参与后台空间授权；后台查看访客会话时仍按 Agent 所属空间过滤。
- 运行时文件按空间分目录，知识库向量按知识库独立建索引，避免不同空间共享存储造成数据串用。

#### 5.5.3、安全登录验证

登录认证基于 XXL-SSO 登录体系，登录态集中存储在 Redis，天然支持多节点集群：

```text
浏览器                    服务端                                  Redis
  │ ── 登录（账号/密码/验证码） ──▶ │ 校验账号状态、密码摘要、验证码      │
  │                                │ 装配角色与权限列表                  │
  │                                │ 写入登录态（按用户维度） ─────────▶ │
  │ ◀──────────── token ─────────── │                                    │
  │ ── 后续请求（Header 携带 token）▶ │ SSO 拦截器校验登录态 ◀──────────── │
  │                                │ @XxlSso / 权限标识校验              │
  │ ◀──────────── 业务结果 ───────── │                                    │
```

- 用户登录时校验账号状态与密码摘要，验证码功能可通过系统配置开关控制，验证码在服务端有独立有效期。
- 登录成功后生成令牌并写入 Redis 登录态，令牌默认有效期 7 天；接口统一通过登录注解校验登录状态，公开接口与登录相关接口显式放行，需要权限点的接口额外校验权限标识。
- 登录信息携带角色与权限列表；菜单与按钮资源按角色静态装配，无需额外维护角色资源关联表；前端路由守卫与按钮权限指令据此控制可见性。
- 前端令牌保存在 Cookie 中，通过请求头自动携带；登录失效由统一响应码触发重新登录，用户登出时同步清理服务端登录态。
- 登录成功与关键业务操作写入审计日志，便于追溯操作人与来源。

整体认证链路保持「登录态集中、鉴权注解化、权限静态化」，减少数据库依赖，同时便于后续接入企业单点登录。

## 六、总体设计（本地版）

### 6.1、架构图：三进程架构

本地版是**本地优先、单用户运行的桌面端架构**：数据只落本机 SQLite 与磁盘，不依赖任何外部服务。应用按渲染进程、主进程、Harness Worker 三进程划分职责，Bot 与翻译按需启动独立 Worker；进程间只通过受限 IPC / 消息协议通信。

- **本地优先**：会话、配置、知识库与记忆全部保存在本地 SQLite 单文件；项目直接绑定本机目录，Agent 在项目目录内读写文件与执行命令，离线可用。
- **进程隔离**：渲染进程关闭 `nodeIntegration`、开启 `contextIsolation`，只经 preload 白名单（`window.desk.*`）调用能力；Harness Worker 运行 Pi 运行时且不直连数据库；密钥、持久化与审批编排留在主进程，LLM 流式与工具执行不阻塞主进程事件循环。
- **网关薄化、职责下沉**：主进程 `ipc.ts` 只做注册与兜底，业务编排下沉到 `modules/{domain}/main/*`；组合根 `harnessWiring.ts` 向 Worker 注入只读数据契约与能力适配器。
- **能力归一**：系统指令、知识库、SKILL、MCP 与内置工具统一归一为 Pi 的 `AgentTool` 装配进同一会话 Agent，共用权限过滤、沙箱与提示注入；知识库检索由主进程预执行，按轮注入提问上下文（详见 §6.4）。
- **权限即边界**：提供只读 / 工作区可写 / 完全访问三档权限，通过工具装配与路径闸门两层限制副作用；越界操作经 `parentPort` 上报主进程，转渲染层内联审批，无人值守会话自动拒绝。

**架构图：**

```
┌────────────────────────────────────── ① Renderer 渲染进程 ───────────────────────────────────────┐
│  Vue3 + TypeScript + Element Plus · contextIsolation: true · nodeIntegration: false              │
│  功能栏 · 会话栏 · 对话流 · Composer · 设置 · 应用中心                                           │
│  工具面板（文件 / Git / 终端 / 浏览器）· 无 Node / 文件系统 / 数据库直连                         │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ preload（contextBridge 白名单 · window.desk.*）
                                                  │ ipcRenderer.invoke / ipcRenderer.on
┌─────────────────────── ② Main 主进程（Electron · Node / CJS · 单实例锁） ────────────────────────┐
│  窗口与生命周期 · IPC 网关（ipc.ts 只做装配，业务下沉 modules/*/main）                           │
│  SQLite 持久化（better-sqlite3 + Drizzle）· 本地文件协议 · 自动更新                              │
│  Harness 托管（utilityProcess）· 调度器 · Bot / 翻译托管 · 越界审批编排                          │
│  文件 / Git / 终端(node-pty) / 浏览器(webview) / Computer Use / 系统服务                         │
│  组合根 harnessWiring.ts：注入 HarnessDataSource / SessionStore / EventSink                      │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ utilityProcess + parentPort 结构化消息
                                                  │ RunAgentInput / HostEvent / WorkerRequest
┌───────────── ③ Harness Worker 运行时进程（utilityProcess · Node / CJS · 不直连 DB） ─────────────┐
│  Pi：pi-ai + pi-agent-core + pi-mcp                                                              │
│  loop（Agent 循环 / 重试 / 终止）· model（多供应商构建与流式调用）                               │
│  tool（装配 / 执行 / 权限过滤）· runtime（沙箱 / HITL）· memory（记忆 / 摘要）                   │
│  mcp（工具转换 / 运行时）· skill（读取）· content（提示词 / 裁剪 / token）                       │
│  session（运行时状态机 / 压缩）· 知识库检索由主进程预执行并注入上下文                            │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
                                                  │ 只经协议与主进程通信
┌─────────────────────────────────────────── 支撑与外部 ───────────────────────────────────────────┐
│  SQLite 单文件 · 本地磁盘（项目 / 技能 / 知识库 / 工作区）                                       │
│  OpenAI 兼容供应商（对话 / 嵌入）· 远程 / 本地 MCP 服务                                          │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘

旁路运行时（按需懒启动，与主进程经 parentPort 通信）：
  ┌──────────────────────────────┐    ┌──────────────────────────────┐
  │ Bot Worker                   │    │ 翻译 Worker                  │
  │ utilityProcess · 懒启动      │    │ utilityProcess · 懒启动      │
  └──────────────────────────────┘    └──────────────────────────────┘
```

**技术选型：**

本地版选型聚焦桌面端三类需求：**跨平台交付、本地数据可控、运行时稳定不卡界面**。界面与云版保持同栈降低学习成本，Agent 运行时引入 Pi 并放入独立进程，持久化采用单文件 SQLite。

| 维度 | 选型 | 说明 |
|---|---|---|
| 桌面框架 | Electron + electron-vite | 一套代码覆盖 mac / win / linux；三进程模型便于隔离界面、系统能力与 Agent 运行时 |
| 前端 | Vue 3 + TypeScript + Element Plus + Pinia | 与云版同栈；组件与状态管理成熟，支持浅色 / 深色主题与中 / 英 i18n |
| Agent 运行时 | Pi（`@earendil-works/pi-ai` + `pi-agent-core` + `pi-mcp`） | 独立 `utilityProcess` 运行 Agent 循环、工具调用与 MCP，不阻塞主进程 |
| 本地存储 | better-sqlite3 + Drizzle ORM | SQLite 单文件、零外部服务；WAL 模式与启动表结构校验，升级可平滑迁移 |
| 内容渲染 | markdown-it + KaTeX + Mermaid + highlight.js + DOMPurify | 支持 Markdown、公式、图表与代码高亮，DOMPurify 防 XSS |
| 终端与浏览器 | node-pty + xterm；webview | 提供内嵌终端、浏览器工具面板，统一接入 Agent 工具与人工操作 |
| 定时任务 | croner | 轻量纯 JS 调度，支持 Cron 表达式与防休眠策略 |
| 打包分发 | electron-builder | 统一产出 mac / win / linux 安装包，原生依赖随包处理 |

### 6.2、Monorepo 仓库

本地版位于仓库的 `xxl-ai-desk/`，是独立的 npm 工程，不参与根 `pom.xml` 的 Maven 聚合，与云版零依赖、独立构建发布；仓库级依赖版本与开发规范沿用根目录 `AGENTS.md`。

**核心原则**

- **进程即目录**：模块按需包含 `shared / main / preload / worker / renderer / i18n`；`main` 可用 Electron，`worker` 禁用 Electron 与数据库，`renderer` 不具备 Node 能力。
- **模块自包含**：领域 DTO、IPC、页面、组件、store 与文案都收在模块内；仅被多个领域复用且无业务规则的代码才下沉 `common`。
- **分组只承载壳**：固定两级「分组 → 领域」，分组主体放在同名子目录承载页面壳、分组文案与会话级 UI 状态，数据表、服务、IPC、校验等业务实现下沉子域。
- **契约按域、入口只装配**：`shared/{contracts,ipc,api}.ts` 定义跨进程契约；`main/ipc.ts` 只注册与转发，业务编排在 `modules/{domain}/main/*Service`；`src/main`、`src/preload`、`renderer/src/shell` 只做组合装配。
- **单向依赖与公共入口**：`common` 不得反向依赖业务模块；渲染层不得引用 `main` / `worker` 实现；跨模块只能引用各模块 `shared / main / preload / renderer / worker / i18n` 公共出口，禁止引用内部文件。
- **别名优先**：统一使用 `@modules/*`、`@renderer/*`、`@main/*`、`@preload/*` 路径别名，避免多层相对路径。

**仓库目录结构：**

```
xxl-ai-desk/
├── electron.vite.config.ts        # 三进程构建配置（主进程双入口：index + harness/worker/entry）
├── electron-builder.yml           # 打包配置
├── package.json                   # 依赖与脚本（dev / build / pack / 分平台打包）
├── resources/icon.png             # 应用图标（兼安装包图标与额外资源）
├── scripts/                       # 安装与原生依赖处理脚本
└── src/
    ├── modules/                   # 全部模块：固定两级「分组 → 领域」，按需包含进程切片
    │   ├── common/                # 跨域公共：shared / main / renderer（被复用且无业务规则）
    │   │   ├── shared/            # 跨进程纯 TS：contracts / fileTypes / model / permission / i18n 等
    │   │   ├── main/              # 主进程基础设施：db(getDb) / config / utils / ipc
    │   │   └── renderer/          # 渲染公共：api(window.desk) / components / composables / styles 等
    │   ├── platform/              # 应用外壳 / 更新 / 运行时环境 / 本地文件协议
    │   ├── chat/                  # 会话与消息（shared / main / preload / renderer / i18n）
    │   ├── harness/               # Agent 运行时唯一归属（shared / main / worker / i18n）
    │   ├── schedule/              # 定时任务与运行日志
    │   ├── plugin/                # 扩展中心分组
    │   │   ├── plugin/            # 分组壳（页面壳与公共文案）
    │   │   ├── agent/ · mcp/ · skill/ · project/ · memory/ · knowledge/  # 领域能力
    │   │   ├── computer/          # 电脑操控插件（截图 / 输入模拟 / 权限 API）
    │   │   └── tool/              # 内置工具产品目录（只读白名单，仅 renderer）
    │   ├── appCenter/             # 应用中心分组
    │   │   ├── appCenter/         # 应用配置 / 安装启用 / 市场
    │   │   └── apps/              # 内置应用：note（笔记）/ toolbox（工具箱）
    │   │                          #   / translate（翻译）/ bot（个人总控 Bot，含独立 worker）
    │   ├── toolPanel/             # 工具面板分组
    │   │   ├── toolPanel/         # 分组壳（Tab / 宽度 / 布局模式 / 会话级 UI 状态）
    │   │   ├── file/ · git/ · terminal/ · browser/  # 文件 / Git / 终端 / 浏览器面板
    │   │   └── observation/       # 会话观测
    │   └── settings/              # 设置分组
    │       ├── settings/          # 常规 / 运行时 / 个性化 / 关于
    │       └── provider/          # 模型供应商
    ├── main/                      # 主进程入口壳：index / ipc / db / i18n / window / harnessWiring
    ├── preload/                   # 预加载入口壳：index / deskApi / index.d.ts
    └── renderer/src/              # 渲染进程（Vue3）
        ├── main.ts · App.vue · env.d.ts
        └── shell/                 # 应用外壳
            ├── layout/            # Navbar / Sidebar / AppMain / PanelResizer
            ├── router/index.ts    # 路由组合根：装配各模块 pages
            ├── config/nav.ts      # 板块 / 子菜单 / 入口路径定义
            ├── composables/       # 启动引导 / 会话生命周期 / 快捷操作
            ├── stores/layout.ts   # 左侧栏布局状态
            ├── appSettings.ts     # 应用设置面板注册表装配
            └── i18n/index.ts      # 渲染层词条组合根
```

### 6.3、二次开发扩展：AI + SKILL辅助

本地版位于 `xxl-ai-desk/`，其开发规范沉淀在仓库根 `AGENTS.md` 与 `.agents/skills/xxl-ai-desk/SKILL.md`。AI 编程助手加载后，可按 Electron 三进程边界、两级模块结构、IPC 契约与 SQLite 约定完成「需求确认 → 方案落盘 → 数据与契约 → 主进程 / 渲染层实现 → 打包验证」，与云版开发 Skill 相互独立、互不依赖。

> 说明：本节的 SKILL 指源码仓库 `.agents/skills/` 中面向 **AI 编程助手** 的开发规范；平台内供 Agent 加载的技能属于产品能力，见 [6.4.3、SKILL 技能](#643skill-技能)。

**规范文件**

| 文件 | 定位 | 主要内容 |
|---|---|---|
| `AGENTS.md` | 云版 / 本地版通用底线 | 设计原则、变更边界、命名与注释、依赖版本、国际化、验收与提交、Skill 索引 |
| `.agents/skills/xxl-ai-desk/SKILL.md` | 本地版开发手册（Desk） | 三进程与模块分层、依赖矩阵、开发命令、SQLite/Drizzle 数据与契约、Harness 运行时、能力域专题（Bot / 知识库 / 翻译 / 电脑操控 / 定时任务）、设计变量与打包、校验清单、参考实现 |

**使用方式**

1. 在仓库根目录打开支持读取 `AGENTS.md` / Skill 的 AI 编程助手，加载 `AGENTS.md` 与 `xxl-ai-desk` Skill（本地版任务不要使用云版 Skill）。
2. 描述需求：模块归属、字段与校验、系统能力、页面形态、验证范围；AI 先确认需求再编码。
3. 在 `xxl-ai-spec/{yyyyMMdd}-{module}/方案.md` 落盘方案，按「`shared` 契约 → `main` 实现 → `preload` 暴露 → `renderer` 页面」的顺序实现，运行时能力再加 `worker`。
4. 按 Skill 的「校验清单」核对设计原则、结构与实现、交付联调，并执行 `type-check`、`build` 与手工验证。

**标准交付链路**

| 阶段 | 产出 / 落位 | 关键约束 |
|---|---|---|
| 需求确认 | `xxl-ai-spec/{yyyyMMdd}-{module}/方案.md` | 明确模块命名、字段、能力、页面与验证范围 |
| 数据 | `main/schema.ts` + `main/ddl.ts`，聚合到 `src/main/db.ts` | schema 与 ddl 成对同步，启动校验结构 |
| 契约 | `shared/{contracts,ipc,api}.ts` | 跨进程只传纯 DTO；通道 `desk:{domain}:{action}` |
| 主进程 | `main/*Service.ts` + `ipc.ts` | 校验、归一、默认值、级联与状态机的唯一权威 |
| 预加载 | `preload/index.ts` | 仅做 `ipcRenderer.invoke` 白名单暴露，不写业务 |
| 渲染层 | `renderer/{store,pages,components}` + 路由 + `i18n` | 经 `@modules/common/renderer/api` 访问能力，禁止直接使用 Node / FS / DB |
| 运行时 | `worker/*`（仅需时） | 不访问 DB 与主进程内部，遵守模块依赖矩阵 |
| 验证 | `npm run type-check`、`npm run build`、手工验证 | 设计原则优先；清理测试数据 |

**示例提示词**（按实际需求替换）：

```text
请先阅读 AGENTS.md 与 .agents/skills/xxl-ai-desk/SKILL.md，按本地版规范新增「标签管理」模块：
- 领域归属：扩展中心下的独立子域
- 字段：名称（必填、唯一）、颜色、排序
- 能力：主进程增删改查 + 渲染层列表页
- 验证：type-check、build 与页面手工验证
先确认需求并落盘方案，再按分层实现并完成验证。
```

**注意事项**

- 规范随代码持续演进，**以仓库内 `AGENTS.md` 与 `SKILL.md` 为准**，本文档仅作导读。
- 本地版与云版 Skill 独立维护，新增能力前先按所属端加载对应 Skill；架构边界或规范冲突时先停下确认，不自行调整分层与公共契约。
- AI 按规范快速生成代码，不替代架构评审、代码 Review、跨平台打包与手工交互验证。

### 6.4、Harness 设计

本地版 Harness 是运行在独立进程中的 Agent 运行时，与界面和数据管理分离：渲染进程负责展示与交互，主进程负责数据读写、轮次编排与请求转发，Harness 进程负责模型调用、工具执行、文件沙箱与人机交互等待。即使模型生成或工具执行耗时较长，也不会阻塞界面和主进程事件循环。

```text
┌──────────────────────────── Renderer ───────────────────────────┐
│ 对话页面 / 任务看板 / 工具面板 / 会话观测 / 人机交互卡片          │
└───────────────────────────────┬─────────────────────────────────┘
                                │ IPC（事件、配置、交互响应）
┌───────────────────────────────▼─────────────────────────────────┐
│ Main（主进程）                                                    │
│ 会话与消息读写 / 轮次编排 / 业务配置 / 审批转发 / 电脑操控执行     │
└───────────────────────────────┬─────────────────────────────────┘
                                │ utilityProcess（RunAgentInput / 事件流）
┌───────────────────────────────▼─────────────────────────────────┐
│ Harness Worker（独立进程）                                        │
│ Loop 轮次与重试 / Content 上下文 / Tool 工具 / Model 模型          │
│ Runtime 沙箱与交互 / Memory 记忆 / Mcp / Skill                    │
└─────────────────────────────────────────────────────────────────┘
```

Harness 内部按职责拆分为九个组件：

| 组件 | 职责 | 明确边界 |
|---|---|---|
| Loop | 轮次编排、重试、停止与终止 | 不构建模型、不装配工具、不拼提示词 |
| Content | 系统提示词、历史装配、Token 估算、消息序列化 | 不访问数据库、不调用模型 |
| Session | Agent 缓存与装配指纹、状态机、会话摘要 | 不持有 SQL |
| Tool | 内置工具注册与执行、权限过滤、沙箱、人机交互 | 不管理 Agent 配置、不实现 MCP 协议 |
| Runtime | 进程托管、请求关联、事件合批、交互桥接 | 不决定何时运行、如何重试、如何落库 |
| Model | 模型构建、目标解析、流式与一次性调用、请求追踪 | 不做重试策略与提示词内容 |
| Memory | 记忆生成触发、记忆段落渲染 | 不持有项目与记忆 SQL |
| Mcp | MCP 工具转换、连接缓存、预算内等待、迟到追加 | 不实现 MCP 协议 |
| Skill | SKILL 索引注入、按需读取 | 不负责技能安装与发现 |

组件之间只通过明确协议协作：Loop 不直接访问数据库，Tool 不管理 Agent 配置，上下文所需数据由主进程统一提供，运行时进程只消费只读契约。

#### 6.4.1、Harness 流程

```text
Renderer                Main                         Harness Worker
   │ ── 发送消息 ──────▶ │                              │
   │                    │ 1. 校验会话、落库用户提问      │
   │                    │ 2. 装配静态/动态提示词        │
   │                    │ 3. 知识库预检索（可选）        │
   │                    │ ── RunAgentInput ──────────▶ │
   │                    │                              │ 4. 按指纹创建 / 复用 Agent
   │                    │                              │ 5. 装配工具与模型，执行 Prompt
   │                    │ ◀── 增量 / 工具 / 用量事件 ── │
   │ ◀── 流式事件 ───── │ 6. 落库事件、更新状态与指标    │
   │                    │ ── 终态与最终快照落库后下发 ──▶ │
   │ ◀── 完成 / 失败 ── │                              │
   │                    │ 7. 异步触发摘要与长期记忆      │
```

一轮完整对话包含以下阶段：

1. **准备阶段**：主进程读取会话、项目、Agent、供应商、记忆、摘要、MCP、技能与知识库配置，装配静态系统提示词和随轮次变化的动态提示词，并计算运行时装配指纹。静态提示词包含 Agent 指令、技能与 MCP 索引、权限说明、工具使用约束、交互与电脑操控说明；动态提示词包含记忆与会话摘要，放在内置工具清单之后，避免每轮刷新击穿静态前缀缓存。
2. **提问与检索**：先把用户提问落库并下发开始事件，再对 Agent 绑定的知识库执行预检索，把命中片段格式化为本轮提问上下文，同时记录为知识检索事件。检索失败只产生降级提示。
3. **下发执行**：Harness 按装配指纹创建或复用会话 Agent，装配内置工具、MCP 工具与模型，开始模型调用与工具循环。模型请求失败时自动重试，间隔 3 秒，连续失败达到 5 次才终止。
4. **过程回传与持久化**：文本与思考增量在运行时进程内按 40 毫秒窗口合批后回传主进程，工具、结束等关键事件先冲刷缓冲再立即发送；主进程逐事件落库、更新状态并转发渲染层，渲染层再节流刷新界面。
5. **收尾与后台任务**：终态事件暂存到最终消息与会话状态落库之后再下发，避免界面回读到旧状态；随后异步触发会话摘要与长期记忆生成。

会话状态流转如下：

```text
idle ──▶ running ──▶ completed
             │ ├──▶ failed
             │ ├──▶ aborted
             │ └──▶ waiting-confirm ──▶ running（交互全部结算后恢复）
```

工具等待人工审批或询问时进入等待确认，全部交互结算后恢复运行中；应用异常退出后，启动时会把遗留的运行中或等待确认会话统一结算为失败，相关消息与事件同步收敛。终止会先登记意图再中断生成并回收工具进程；用户删除会话时先丢弃结果，避免运行中的轮次继续回写孤儿数据。

#### 6.4.2、模型供应商

本地版同样使用 OpenAI 兼容协议接入模型，供应商配置全部保存在本地，首次启动预置常用供应商。模型按会话、嵌入、文生图分类，并通过推理、多模态标签描述能力；只有会话模型可以用于对话、定时任务与 Bot，推理标签决定是否支持推理等级，多模态标签决定图片能否直接传给模型；上下文窗口默认 100 万 Token。

| 能力 | 设计方式 | 用户可见效果 |
|---|---|---|
| 模型类型 | 会话 / 嵌入 / 文生图，非法值回退会话 | 会话、知识库、翻译只展示可用类型 |
| 推理标签 | 支持 Default / Low / High / Max 四档 | 支持推理的模型可选择思考强度 |
| 多模态标签 | 模型声明是否接受图片输入 | 支持图片对话时直接传入附件 |
| 配置密钥 | 本地编码存储，主进程解密后下发 | 界面与日志不暴露明文 |

模型构建逻辑由 Harness、Bot 与翻译应用共用，避免多套适配产生行为差异；单个模型请求统一设置超时，供应商或模型配置变化后，下一轮对话自动按装配指纹重建模型，不影响已经产生的消息。推理等级支持默认、低、高、最高四档，默认交由供应商决定，最高档由运行时按模型能力自动降级。设置页提供远程模型拉取、手工维护与连通测试。

#### 6.4.3、SKILL 技能

本地版 SKILL 以安装目录为权威，数据库只记录技能名称、描述、版本与来源等元信息，即使用户直接拷贝技能目录到技能库，系统也能在扫描时自动识别并登记；目录删除后对应记录也会清理，避免数据库与磁盘不一致。

```text
本地目录 / Zip / skills.sh / GitHub
        │ 导入（路径与符号链接校验、名称必填、同名拒绝）
        ▼
{业务数据目录}/skills/{技能目录}/SKILL.md
        │ 扫描对账 → 更新数据库元信息
        ▼
Agent 选中技能 → 系统提示注入「名称 + 简介」索引
        │ 模型需要时调用 read_skill
        ▼
读取 SKILL.md 或目录内附属文件（限技能目录内）
```

技能安装支持本地目录、压缩包、skills.sh 与 GitHub 多种来源。导入时校验真实路径与相对路径，拒绝符号链接逃逸与压缩包路径穿越；技能名称必填且不自动改名，同名目录通过规范化名称或稳定哈希生成，不自动追加后缀，避免同一技能出现多个副本。在线安装额外校验文件数量与体积。

运行时按 Agent 选中的技能过滤清单。系统提示词只注入「名称 + 简介」索引，完整内容由模型通过只读技能工具 `read_skill` 按需读取，既节省上下文，又能让模型在任务匹配技能时读取完整操作手册；`read_skill` 支持读取 `SKILL.md` 与目录内附属文件，路径限制在技能目录内，拒绝二进制文件，输出有长度上限。技能库本身作为可信目录放行读写；技能导入、删除只更新目录与记录，下一轮对话按装配指纹自动生效。

#### 6.4.4、MCP 工具

MCP 用于把外部工具接入 Agent，支持远程 Streamable HTTP 与本地 stdio 进程两种形态，协议通信使用官方 Pi MCP 客户端，不自行实现协议细节。

```text
服务配置（desk_mcp）
   │ 配置指纹
   ▼
连接缓存 ── 失败 ──▶ 冷却 5 分钟，跳过该服务
   │ 成功，列出工具
   ▼
装配预算 2s ── 就绪 ──▶ 本轮工具可用
   └─ 超时 ──▶ 先返回空工具，不阻塞首字；后台就绪后追加到当前 Agent
```

功能按三层划分：配置层负责服务配置、密钥加密、健康状态回写与社区发现；编排层负责连通测试、工具列举与配置片段整理；运行时层负责连接缓存、工具调用与结果转换。连接按配置指纹复用，配置变化时自动重建并关闭旧连接，本地 stdio 子进程随之退出；连接失败会进入短暂冷却，避免反复等待。单个服务异常只跳过自身，单服务工具数量设有上限，超出部分截断。

装配阶段为 MCP 工具预留约 2 秒等待预算：连接已就绪的服务本轮即可用；连接较慢的服务不阻塞首轮回答，后台就绪后再把工具追加到当前会话，模型下一次请求即可看到，且不会丢失已有上下文。模型看到的工具名带服务前缀并保持唯一，工具调用统一串行执行，结果转为文本或图片；只读模式下仅暴露服务端声明为只读的工具。

#### 6.4.5、内置工具

本地版内置工具覆盖文件与终端、浏览器、电脑操控、技能读取与人机询问五类，由统一注册表按资源权限与 Agent 开关装配。权限在装配阶段过滤，安全在路径与命令闸门强制拦截，不依赖提示词约束模型。

| 工具域 | 提供能力 | 权限与执行位置 |
|---|---|---|
| 文件与终端 | 读取、查找、搜索、写入、编辑、命令执行 | 只读档仅装配读工具；写与命令需工作区内修改及以上；运行时进程执行 |
| 浏览器 | 打开页面、读取页面、页面交互 | 读工具三档可用，交互工具需写权限；动作经渲染层 WebView 执行 |
| 电脑操控 | 截图 / 显示器 / 光标，点击 / 拖拽 / 输入 / 按键 | 仅可查看只读；操控需写权限；主进程执行，macOS 需系统授权 |
| 技能 | 读取已选技能的 `SKILL.md` 与附属文件 | 三档可用；仅技能目录内路径 |
| 人机询问 | 让用户在多个方案之间选择 | 三档可用；在输入框位置内联展示 |

- **文件与终端**：读取全局放行，写入默认只允许项目目录与系统临时目录，越界写入转为人工审批；终端会拦截删根、格式化、提权、下载直执行等危险命令，只对写入用途的越界路径发起审批，读取类操作与代码文本不触发审批。系统目录与用户凭据目录即使完全权限也禁止写入。
- **电脑操控**：截图会生成一次性观察标识，坐标操作必须绑定最新截图，动作后旧截图立即失效并返回新截图，强制「观察 → 操作 → 再观察」；确定性连续动作可一次提交 1~5 步，共用同一截图并只返回最终截图，减少多轮往返。截图按最长边归一化后交给模型，非 ASCII 文本通过剪贴板粘贴并恢复原内容；截图不落库、不写日志。
- **授权与保护**：电脑操控默认关闭且需要 Agent 显式开启；macOS 下同时需要屏幕录制与辅助功能授权，未授权时运行时直接拦截并提示授权。执行界面变更动作期间会在会话区域展示操作浮层并提供全局急停快捷键，只读观察动作不展示浮层。

新增内置工具只需在对应能力域定义工具元信息与实现，在注册表登记并同步展示目录，不需要修改对话主流程。

#### 6.4.6、RAG 知识库

本地版知识库完全在本机完成文档解析、向量化与检索，不依赖外部向量数据库。文档上传通过系统文件对话框选择，解析后的正文与分块向量保存在本地 SQLite 中，原始文件保存在知识库目录。

```text
系统对话框选择文件 → 复制到临时目录解析 → 入库后移动到知识库目录
        → 文本分片 → 批量调用嵌入接口 → 向量与分块写入 SQLite
提问落库 → 主进程预检索（各知识库 TopK + 余弦相似度合并）
        → 限制总长度后拼接本轮提问 → 模型生成
        └─ 检索过程写入 rag 工具事件（来源、命中片段、耗时）
```

| 环节 | 默认值与约束 |
|---|---|
| 支持格式 | md / txt / doc / docx / ppt / pptx / pdf |
| 文档限制 | 单文件 ≤20MB，解析正文 ≤200 万字符 |
| 分片与检索 | 分片 500 字符 / 重叠 50 / TopK 5，均可配置 |
| 嵌入调用 | 每批 16 条，单次超时 60s，校验返回数量与维度 |
| 上下文注入 | 命中片段总长度上限 8000 字符 |

检索时每个命中片段按余弦相似度排序，各知识库独立取 TopK 后全局合并，并限制注入上下文的总字符数；单个知识库不可用时只提示降级，不影响其它知识库。检索在主进程提问落库后、模型执行前完成，命中片段只拼接到本轮提问中，不写入系统提示词与装配指纹；检索过程会记录为独立工具事件，在对话过程与会话轨迹中展示命中片段与降级原因。

嵌入模型或分片参数变化时旧向量整体失效并重置文档状态，仅修改文档正文时清空该文档向量，TopK 调整只影响检索，避免不同维度的向量混用；单文档向量化失败只标记该文档并清空其分块，不影响同批其它文档。

#### 6.4.7、定时任务

本地版定时任务同样采用「会话模板 + 触发规则」的设计，主进程负责触发、准入与兜底，具体执行完全复用 Harness 会话链路。

```text
任务启用 ──▶ 创建 / 重建 croner 计时器（每个启用任务独立）
                 │ 到点回调：取计划时刻 slotAt
                 ├─ 迟到超过 60s ──▶ 按过期策略：记录跳过 / 立即补跑一次
                 └─ 正常触发 ──▶ 准入裁决
                                    ├─ 任务运行中：skip 或 force
                                    ├─ 全局并发已满：记录跳过
                                    ├─ 复用会话忙碌：skip 或 force
                                    └─ 通过：新建 / 复用会话 → runTurn → 写运行日志
全局巡检（单链定时器 + 看护）── 计时器对账 / 超时终止 / 悬挂状态结算
```

| 配置 | 可选策略 | 行为 |
|---|---|---|
| 触发规则 | Quartz 风格 7 段表达式 | 本地时区运行，支持单次 / 间隔 / 循环 / Cron 编辑 |
| 会话设置方式 | 新建 / 复用上次会话 | 复用会话标题保持任务名；会话属性随任务模板变化而重建 |
| 会话阻塞策略 | 跳过 / 强制调度 | 强制调度先登记待执行请求，终止在途轮次后按原计划时刻重跑 |
| 调度过期策略 | 忽略 / 补跑一次 | 只处理最近一次错过，不回溯全部历史 |
| 任务超时 | 不限时 / 指定分钟数 | 超时由巡检终止本轮并写入失败日志 |
| 并发控制 | 全局并发上限 | 超限的定时触发记为跳过，手动运行提示并发已满 |

每个启用任务维护独立计时器，表达式或启停变化只重建对应任务，长轮次异步执行，不阻塞计时器。计划时刻作为幂等键写入运行日志，同一时刻至多执行一次；任务启动、系统唤醒或配置变化时全量重建计时器，并以调度水位判断离线期间是否发生错过。全局并发上限、任务超时与状态悬挂由统一巡检兜底：巡检采用单链定时器加看护机制，负责调度器对账、记录错过、终止超时任务与结算异常运行态，任何异常都会继续下一轮。

定时会话固定使用自主决策模式，不向界面推送审批或询问；每次触发（包括跳过）都会留运行日志，日志不自动清理，可按任务与时间范围手动清理，删除任务时一并清理，历史会话保留。

#### 6.4.8、项目与工作区

本地版以「项目」作为工作区和文件沙箱的边界：一个项目绑定一个本地目录，会话创建时必须选择项目与 Agent，创建后不可修改绑定关系。项目目录既是文件工具的根目录，也是终端命令的默认工作目录与越界审批的参照边界；默认创建默认项目，保证启动后始终有可用工作区。

```text
desk_project（本地目录 1:1）
   ├── desk_session（绑定项目 + Agent）──▶ desk_message ──▶ desk_message_event
   └── desk_memory（项目级长期记忆，1:1）
```

会话、消息与事件分层存储：会话保存模型、权限、摘要与指标；消息只保存用户输入与助手最终输出；事件保存模型请求、工具调用、运行提示、重试与错误。界面上的步骤由消息事件在渲染层按步骤号聚合得到，不额外落表。会话消息与事件全部按会话隔离，删除会话时在事务内清理事件、消息与会话并回收终端。

会话上传文件复制到项目临时目录，附件只保存相对路径与元信息；渲染层通过本地文件协议访问项目文件、笔记、品牌资源等登记目录，越界路径会被主进程拒绝。多模态模型可以直接读取项目内真实图片，其余情况回退为路径块交给文件工具；图片仅用于本轮与历史对话，不进入摘要和记忆。任何对 Agent、模型或权限的修改只更新配置，下一轮对话按装配指纹重建，已发生消息从数据库恢复。

#### 6.4.9、流式对话

本地版不使用 HTTP SSE，而是通过 Electron 进程间通信向界面推送对话事件，整体链路为「运行时进程合批 → 主进程落库与转发 → 渲染层节流渲染」：

```text
Harness Worker                    Main                             Renderer
  │ 生成思考 / 文本增量              │                                │
  │ ── 40ms 合批 ────────────────▶ │ 增量缓冲 / 写出草稿（每 3s 落库）│
  │                                │ ── 转发事件（80ms 节流） ─────▶ │ 按会话缓冲，刷新界面
  │ ── 工具开始 / 结束 ───────────▶ │ 先冲刷文本，再落事件并转发 ───▶ │ 更新工具步骤状态
  │ ── 用量 / 提示 / 重试 ────────▶ │ 更新上下文 / 写入事件 ────────▶ │ 过程区展示
  │ ── 消息快照（checkpoint） ────▶ │ 覆盖本轮已完成消息，不下发      │
  │ ── 结束 / 错误 ───────────────▶ │ 暂存终态 → 最终落库与结算 ────▶ │ 收敛会话状态
```

- 运行时进程把高频文本与思考增量按 40 毫秒窗口合批后发送，工具动作、结束等关键事件先冲刷缓冲再立即发送，保证事件顺序并减少跨进程开销。
- 主进程逐事件处理：流式增量累积为草稿并每 3 秒落库一次，用量事件更新上下文快照，进度提示写入事件，消息快照覆盖已完成的助手与工具消息，终态事件暂存到最终落库与状态结算后再下发。
- 渲染层按会话维护缓冲并以 80 毫秒节流刷新界面，支持多个会话同时生成；切到后台的会话继续累积，切回后可立即恢复执行过程；主进程发起的定时任务和 Bot 轮次通过统一生命周期事件接入同一状态机，并按会话去重。
- 失败自动重试，最终失败写入可读提示；已产生正文后的传输中断与长度截断统一按截断收敛，不自动续写；用户终止会立即停止生成并回收工具进程。

#### 6.4.10、运行时目录设计

本地版数据目录按用途分为三类，边界清晰，便于备份、迁移与清理：

```text
<业务数据目录>（默认 ~/.config/xxl-ai-desk，Windows 为 %APPDATA%\xxl-ai-desk）
├── xxl-ai-desk.sqlite              # 数据库
├── skills/                         # SKILL 安装目录（目录为权威）
├── projects/default/               # 默认项目空间；其它项目绑定任意本地目录
├── knowledge/{baseId}/             # 知识库原始文件
├── notes/                          # 默认笔记目录
├── branding/                       # 自定义 Logo / 背景图
└── tmp/
    ├── log/yyyy-mm-dd.log          # 按天分片运行日志
    └── ...                         # 上传 / 下载 / 解压临时文件

<本机数据目录>/runtime/             # 与机器绑定、可重建
├── bin/                            # 内置 Node shim
└── shell/                          # 终端 shell 集成

<系统缓存目录>/                      # Electron / Chromium 运行缓存
├── Cache/ · Code Cache/ · GPUCache/
└── Cookies · Local Storage/
```

| 目录类型 | 是否备份 | 是否可清理 | 是否随数据目录切换 | 说明 |
|---|---|---|---|---|
| 业务数据目录 | 需要 | 不可随意清理 | 是 | 用户数据、配置、会话与项目文件 |
| 本机数据目录 | 不需要 | 可自动重建 | 否 | 当前机器 / 安装路径相关运行文件 |
| 系统缓存目录 | 不需要 | 可随时清理 | 否 | 仅影响界面状态与站点本地数据 |

业务数据目录默认位于系统配置目录下，可在设置中切换到自定义目录，配置文件保存在固定引导目录中，修改后重启生效，切换后形成独立数据空间。业务数据目录初始化时会创建默认项目空间，数据库中无项目时自动补齐；macOS 与 Linux 下目录权限收紧为仅当前用户可读，配置文件权限更严格，Windows 使用用户级权限控制。

#### 6.4.11、会话与上下文

本地版面对长对话采用「摘要 + 增量」的上下文策略：较早的对话被压缩成结构化摘要，最近消息按窗口保留，既避免上下文无限增长，也尽量不丢失任务关键信息。

```text
每轮结束检查触发条件（上下文 ≥80% 或 距上次摘要真实轮次 ≥20）
        │ 命中
        ▼
读取「旧摘要 + 增量转录」→ Worker 低温度生成六章节摘要
        │ 成功
        ▼
保存摘要 + 推进 summary_last_message_id（失败保留旧摘要与游标）
        │
下一轮历史装配：「摘要 + 上次摘要后的全部增量」（不做字符裁剪）
无摘要时：最近 50 条 / 总字符 ≤12 万，起点对齐真实用户消息
```

- **摘要规则**：摘要按背景、目标、决策、进展、经验与待办六个章节组织，上限 3000 字符；输入转录上限 6 万字符，超长从最旧内容截断；同一会话同时只跑一个摘要任务。生成失败时保留旧摘要和游标，下一轮继续尝试；若删除的消息落在摘要覆盖范围内，摘要会被清空，避免摘要与历史不一致。
- **历史清洗**：历史消息按当前语言剔除思考内容，剔除没有对应工具结果的悬空工具调用，裁剪后清理失去配对的工具结果，保证发给供应商的上下文合法；图片 base64 不参与字符体积估算，避免单张图片挤掉全部历史。
- **上下文快照**：会话记录轮次、步骤、耗时、各类 Token 以及上下文已用、窗口与分项估算；每步模型响应后更新，读取观测时校验一致性并按需重建。上下文分项用于观测展示，也用于判断是否需要压缩。

#### 6.4.12、长期记忆

本地版长期记忆以「项目」为维度，帮助 Agent 在不同会话之间记住项目相关的偏好、事实、决策与待办。记忆内容保存在独立记录中，全局开关控制是否启用，默认关闭。

```text
项目内会话持续产生消息
        │ 每轮结束检查：全局开关开启 + 记忆为空或超过 5 分钟 + 有新消息
        ▼
按项目级时间游标读取各会话新增消息（只取真实用户 / 助手正文）
        │ 转录上限 6 万字符
        ▼
Worker 低温度生成四章节（偏好 / 事实 / 决策 / 待办），上限 3000 字符
        │ 成功
        ▼
覆盖保存记忆 + 推进游标；失败保留旧记忆与游标；同一项目生成去重
```

记忆与会话摘要属于动态提示词，拼在内置工具清单之后，避免每轮刷新击穿静态提示词缓存。注入时明确告知模型这是可能过时的历史信息，与当前指令冲突时以当前指令为准；管理入口支持人工查看与修改，用于纠正抽取偏差。关闭开关后不再注入与生成，删除项目时同步清理记忆。

#### 6.4.13、权限控制

本地版把权限视为「能力裁剪 + 强制拦截 + 进程隔离」的组合：

```text
工具调用
   │
   ├─ 读取动作 ──────────────────────────────▶ 直接放行（全局可读）
   │
   └─ 写入 / 命令动作
          ├─ 仅可查看档位 ──────────────────▶ 拒绝
          ├─ 技能库（可信目录）─────────────▶ 放行
          ├─ 系统目录 / 用户凭据目录 ───────▶ 拒绝（完全权限也拒绝）
          ├─ 项目目录 / 系统临时目录 / 完全权限 ─▶ 放行
          ├─ 本会话已全部允许 ──────────────▶ 放行（仅内存记录）
          └─ 其它越界路径 ─────────────────▶ 发起人工审批
                                                  ├─ 允许一次 / 全部允许 → 放行
                                                  └─ 拒绝 / 取消 → 拦截并回填原因
```

| 资源权限档位 | 可读范围 | 可写范围 | 可执行命令 |
|---|---|---|---|
| 仅可查看 | 全局 | 禁止 | 禁止 |
| 工作区内修改（默认） | 全局 | 项目目录、系统临时目录；其它需审批 | 受危险命令拦截；越界写入需审批 |
| 完全权限 | 全局 | 全局，但敏感目录仍禁写 | 受危险命令拦截 |

- **工具装配即过滤**：注册表按权限决定工具是否装配；MCP 只读模式只开放只读工具；技能库作为可信目录放行，项目与敏感目录走统一路径闸门，符号链接会在判断前归一化。
- **命令策略前置**：终端命令先过危险命令规则，再分析写入用途的越界路径，读取类操作全部放行；单次调用的多个越界目标合并为一次审批，减少打扰；审批的「本会话全部允许」只保存在内存中，重启或清空会话后失效。
- **进程隔离**：渲染进程不具备 Node 与文件系统能力，不能直接访问数据库；运行时进程不访问数据库与主进程内部；密钥解密、审批编排、电脑操控等敏感能力留在主进程。
- **系统权限**：macOS 下电脑操控需同时授予屏幕录制与辅助功能，未授权时运行时直接拦截，设置页提供权限检测与跳转授权。
- **无人值守收敛**：定时任务与 Bot 会话固定为自主决策模式，权限审批自动拒绝，模型询问交回模型自行决策，不推送界面；用户终止、会话删除或运行时退出时统一取消挂起交互。

### 6.5、重点设计

#### 6.5.1、业务数据模型设计

本地版全部数据落在单个 SQLite 文件中，零服务依赖，适合桌面端开箱即用。数据模型按领域拆分，各领域独立维护表结构与读写逻辑，再由组合根统一建表和播种：

| 领域 | 核心实体 | 设计要点 |
|---|---|---|
| 项目与记忆 | 项目、长期记忆 | 项目绑定本地目录；记忆按项目一条，带时间游标 |
| Agent 与扩展 | Agent、MCP、SKILL | Agent 保存指令与能力引用；SKILL 以目录为权威 |
| 会话 | 会话、消息、事件 | 消息只存最终内容；事件保留完整执行过程；步骤由事件聚合 |
| 知识库 | 知识库、文档、分块 | 文档正文与向量分块存 SQLite，原始文件存目录 |
| 供应商与设置 | 供应商、设置 | 模型列表与配置以 JSON 存储，便于扩展 |
| 定时任务 | 任务、运行日志 | 任务保存会话模板；日志以计划时刻保证幂等 |
| 应用与 Bot | 应用状态、Bot、Bot 消息、Bot 任务 | 应用安装启用与配置分离；Bot 任务保存计划与步骤进度 |

```text
Project ──1:N── Session ──1:N── Message ──1:N── Event
   │               │
   │ 1:1           └── N:1 ── Agent ──绑定── Skill / Mcp / KnowledgeBase
   └── Memory

Provider ──包含── 模型 JSON        Setting（键值配置）
ScheduledTask ──触发── Session      AppSetting / Bot / BotTask
```

模型设计上有几点考虑：会话消息只保存用户输入和助手最终输出，完整过程放入执行事件，避免消息表膨胀，同时保留可追溯性；步骤由事件按步骤号在展示层聚合，不额外落库；供应商模型、Agent 能力引用、技能来源等可变配置以 JSON 字段存储，便于扩展能力而不频繁改表；关联关系由应用层维护，删除级联由所属领域服务编排，保证事务与运行时清理一致。

数据库启用 WAL 与增量空间回收，删除会话后按需回收空闲页，控制长期使用后的文件体积；会话事件唯一的成功步骤索引用于防止重复模型步骤写入。结构升级采用「启动校验 + 备份重建」策略，不维护复杂的历史字段迁移脚本，具体见部署与运维。

#### 6.5.2、人机交互

本地版把 Agent 执行中需要人参与的场景收敛为统一交互机制，在输入框位置内联展示，不打断对话上下文：

```text
Worker（沙箱 / ask_user 工具）
   │ interaction-request（requestId, 会话, 类型, 内容）
   ▼
Main（配对与状态回写：会话 running → waiting-confirm）
   │ 推送交互请求
   ▼
Renderer（输入框上方内联卡片：审批 / 选择询问）
   │ interaction-response（allowed / declined / answered / autonomous / cancelled）
   ▼
Main 回传 Worker → 工具继续执行；全部交互结算 → 会话恢复 running
```

| 交互类型 | 触发方 | 用户操作 | 结果回填 |
|---|---|---|---|
| 权限审批 | 文件 / 命令沙箱 | 允许一次 / 本会话全部允许 / 拒绝 | 放行本次、放行本会话或拦截原因 |
| 主动询问 | `ask_user` 工具 | 单选 / 多选 / 自定义输入 | 用户选择的标签或值 |
| 无人值守 | 定时任务 / Bot 会话 | 不进入界面；审批自动拒绝、询问交由模型决策 | 自动结算为 declined / autonomous |

- **权限审批**：越界写入或命令由沙箱发起，同一次调用的多个越界目标合并展示，会话级信任只保存在内存中，重启或清空会话后失效。
- **主动询问**：Agent 在多个候选方案之间需要用户拍板时发起选择询问，支持单选、多选与自定义输入，一次可提交多个问题并按顺序逐题展示，用户选择直接回填给模型继续执行。
- **状态联动**：交互等待期间会话进入等待确认状态，全部处理完成后恢复运行；用户终止、会话删除、运行时退出时统一取消挂起交互，避免工具永久等待；配置变化、后台摘要与记忆不打断当前运行。
- **电脑操控保护**：电脑操控执行界面变更动作时展示操作状态浮层并提供全局急停快捷键，只读观察动作不展示；单步结束短暂延时收起且保证最短展示时长，批量步骤连续执行不闪烁；急停复用会话终止链路，立即停止操作并收起浮层。

#### 6.5.3、可观测

本地版可观测数据始终记录在本机，开发者模式只决定是否展示「会话观测」入口，关闭入口不会删除历史数据。

```text
运行日志：Main / Worker 异常与排障 → tmp/log/yyyy-mm-dd.log（脱敏）
会话数据：desk_message（最终内容）+ desk_message_event（模型 / 工具 / 提示 / 错误）
                │
                ▼
会话观测面板（仅开发者模式展示入口）
   ├── 会话信息：设置 / 统计 / Token / 上下文分项 / 摘要（可手动编辑）
   └── 会话轨迹：消息 → 步骤 → 事件（模型请求 / 响应 / 工具参数与结果）
```

| 观测对象 | 保留策略 | 说明 |
|---|---|---|
| 运行日志 | 按天分片 | 参数脱敏，敏感字段不落盘 |
| 会话消息与执行事件 | 长期保留 | 业务数据，不因关闭开发者模式删除 |
| 模型响应 / 工具结果 | 长期保留 | 用于历史恢复与轨迹回看 |
| 模型原始请求体 | 开发者模式开启时记录，关闭时清理 | 落库前剥离图片 base64；数据库 >100MB 重启清理 |

- **会话与执行事件**：观测面板按「消息 → 步骤 → 事件」组织，既能看到会话统计、Token 与缓存命中、上下文占用和会话摘要，也能展开查看模型请求、响应与工具参数结果。轮询只在面板可见且位于对应页签时进行，切换或关闭后停止。
- **排障入口**：启动失败与数据库重建弹窗会展示原因、结构差异、备份文件路径与日志目录；运行中异常统一写入日志，便于用户反馈问题。
- **存储平衡**：模型响应与工具结果长期保留，保证历史恢复；原始请求体体积大且可能包含图片，因此仅在开发者模式开启时记录并做图片占位处理，关闭时异步清理并压缩数据库。

#### 6.5.4、应用中心

应用中心提供统一的内置应用注册与生命周期管理：

```text
内置应用注册表（appCenter/shared/registry.ts）
   │ 定义 appId / 名称 / 图标 / 路由 / 分类 / 可用状态
   ▼
应用状态表 desk_app_setting（installed / enabled / config）
   │ 安装即启用；卸载保留配置；状态变化通知运行时模块
   ▼
应用页面（/apps/{appId}，不渲染应用中心外壳菜单）
   ├── note（笔记）        ├── translate（翻译，独立 Worker）
   ├── toolbox（工具箱）   └── bot（个人总控，独立 Worker + 任务编排）
```

| 应用 | 定位 | 关键设计 |
|---|---|---|
| 笔记 | 本地 Markdown 笔记管理 | 支持自定义存储目录、图片资源、外部目录监听；不建业务表 |
| 翻译 | 单轮多语言翻译 | 独立 Worker 流式输出，设置存应用配置，不读写会话、不建表 |
| 工具箱 | 常用文本 / 数据工具集合 | 纯渲染层实现，无主进程状态 |
| Bot | 个人总控 Agent | 规划任务并委派绑定项目的 Agent 执行；任务看板展示进度与汇总 |

应用注册表是内置应用的唯一登记处，应用状态独立记录安装、启用与配置；安装即启用，卸载保留配置便于重新安装恢复。应用自身页面通过路由挂载，启用状态决定入口是否出现在图标栏；应用配置由各应用自行定义 JSON 结构，不需要改动核心业务表结构。

**Bot 的执行模型**：所有执行都通过任务委派完成，Bot 只暴露任务创建、任务控制与会话读取三个工具，避免绕过任务直接操作会话；每个步骤绑定一个已绑定项目，可复用同项目会话；推进采用「步骤完成即推进 + 定时巡检兜底」，支持步骤验收、重试、重新规划与超时控制；任务完成先落终态，再生成汇总正文并写一条携带完成 / 汇总事件的对话消息，任务进度通过固定任务卡展示，不再向对话消息追加进度气泡。

#### 6.5.5、部署与运维

本地版作为桌面应用发布，开发与打包围绕 Electron 三进程构建：

| 命令 / 产物 | 用途 |
|---|---|
| `npm run dev` | 三进程开发热更 |
| `npm run type-check` / `npm run build` | 类型检查与三进程构建 |
| `npm run pack` | 生成未打包目录，便于本地验证 |
| `npm run build:mac` / `npm run build:win` | 补齐目标平台依赖并生成 dmg / zip 或 NSIS 安装包 |

macOS 与 Windows 提供一键打包脚本，Linux 已配置安装包目标但暂未提供独立打包脚本。原生依赖按平台处理：数据库、终端与电脑操控依赖在安装后按 Electron 版本重建，并修复终端辅助程序权限；数据库、终端、文档解析、电脑操控等平台相关预编译产物按目标平台精简与排除；跨平台打包前自动补齐目标平台所需依赖，避免安装包混入其它平台二进制或缺失运行文件。

数据运维方面，业务数据目录是唯一需要备份和迁移的内容；本机运行文件与系统缓存可重建或清理。结构升级采用启动校验与备份重建：

```text
应用启动
   │
   ▼
在内存库执行聚合 DDL，得到期望表结构
   │
   ▼
打开实际 SQLite 并对比表与字段
   ├─ 结构一致 ──▶ 执行种子，正常启动
   └─ 缺表 / 缺字段 / 残留不兼容旧字段 / 打开异常
            │
            ▼
      关闭连接 → 备份旧库为带时间戳文件 → 删除旧库及 WAL/SHM 文件
            │
            ▼
      按最新结构重建并执行种子 → 尝试恢复供应商与模型配置
            │
            ├─ 成功 ──▶ 弹窗说明原因、结构差异、备份路径与日志目录
            └─ 失败 ──▶ 弹窗提示并退出，避免白屏
```

该策略以「快速恢复可用 + 保留旧数据备份」为目标，不维护字段级迁移脚本；旧数据保留在备份文件中，必要时由用户手动恢复。运行保障方面，应用使用单实例锁避免多开竞争数据库，退出时释放终端、文件监听、运行时进程与电脑操控快捷键；定时任务可开启保持电脑不睡眠，通过 Electron 电源阻止机制避免空闲挂起，但不会阻止合盖、手动睡眠与关机；日志落在业务数据目录便于用户查看。客户端支持启动检查更新，发现新版本后引导用户前往发布页下载，不在应用内静默安装；macOS 未签名安装包需按文档移除隔离属性后运行。

## 七、版本更新日志

### v1.0.0 Release Notes[2026-09-27]

> 首个正式版本：一个可接工具、可接知识、可一键发布、可生产落地的开源 AI Agent 平台。

- 1、【重点】**Agent 编排 + 一键发布（重点）**：模型 / 系统指令 / 知识库 / MCP / SKILL 自由组合、多选绑定；发布即生成免登录公开地址 `/#/chat/{uuid}`，管理端可查看访客对话与消息记录；对话支持思考过程折叠与 Markdown 实时渲染。
- 2、【亮点】**MCP + SKILL + RAG 三位一体（让 Agent 真能干活）**：
  - MCP工具：支持 远程（Streamable HTTP）/ 本地（stdio）MCP 服务在线管理及连通测试，Agent 运行时自动装配可用工具；
  - SKILL 技能：支持在线管理 `SKILL.md` 及文件树内容与脚本，自动物化为可执行技能目录，Agent 运行时自动装配可用技能；
  - RAG 知识库：支持多类型文档托管、解析与向量化，文档分片向量化入库，对话时自动检索并注入上下文。
- 3、【亮点】**流式对话 SSE 无状态化（架构亮点）**：生成与下发经 Redis Stream 解耦——请求节点只做校验落库与转发，worker 异步生成；支持集群部署与断线 / 刷新续传，助手占位主键 `msgId` 复用为结果流标识，一轮对话一条流，生成结果不丢失（详见 5.4.9）。
- 4、【亮点】**多模型供应商统一接入**：兼容 OpenAI 协议（Deepseek / 智谱GLM / Ollama / OpenCode 等），供应商 + 模型两级管理，支持连通测试与远程模型自动导入，区分对话模型 / 嵌入模型。
- 5、【新增】**工程化底座开箱即用**：XXL-SSO 登录、RBAC 菜单 / 按钮权限（动态菜单、零路由改动）、多业务空间隔离、Monorepo 前后端分离。
- 6、【对话】**Chat SSE 无状态化**：Redis Stream 任务队列解耦生成与下发，支持集群部署、断线 / 刷新续传；
- 7、【开发】**AI驱动开发**：内置开发 SKILL `.agents/skills/xxl-ai`，AI 编程助手一键加载、按平台规范直生业务代码并落位；
- 8、【开发】**前后端分离**：前后端分离模式，并采用流行技术栈；前端 Vue3 + Element Plus + TypeScript，后端 SpringBoot + Spring-AI + XXL-SSO；
- 9、【部署】**Docker Compose 一键部署**：支持 Docker Compose 一键部署应用（mysql + redis + milvus + api/ui）。

### v1.1.0 Release Notes[2026-10-08]

**【云版（Web应用）】** 

- 1、【升级】项目依赖升级最新版本；
- 2、【优化】模型API请求通参调整，设置 User-Agent: XXL-AI 便于供应商识别；
- 3、【优化】供应商模型请求参数属性优化，支持格式检测与合法性检测；
- 4、【新增】I18N 模块重构：前后端国际化逻辑优化，统一后端控制；标准化国际化资源文件结构，支持多语言配置，并优化前端国际化加载逻辑；
- 5、【优化】项目部署优化：研发环节前后端分离，部署期前端产物内嵌进后端 Jar，单进程单端口对外；

**【本地版（Desk桌面端）】**

> 本地版（Desk桌面端）以·与云版零依赖、独立构建发布；详细安装与操作见官方文档。

- 1、【重点】Desk/客户端上线：基于 Electron + Vue3 + TypeScript 构建跨平台桌面客户端，支持 mac / win / linux 一键安装及应用，本地优先、开箱即用；
- 2、【新增】多供应商模型接入：兼容 OpenAI 协议，供应商 + 模型本地配置；首次启动自动预置 OpenCodeGo / Ollama / Deepseek / 智谱GLM；
- 3、【新增】流式对话与执行过程可视化：流式输出思考过程 / 工具调用 / 回复内容；助手消息按片段发生顺序渲染时间线（思考 → 工具 → 正文交错），思考折叠、工具调用状态与耗时展示、Markdown 实时渲染与代码高亮；
- 4、【新增】项目与会话管理：项目绑定本地磁盘目录，会话归属项目，支持搜索 / 重命名 / 删除 / 排序；会话与消息落本地 SQLite 单文件，运行时数据目录可自定义；
- 5、【新增】Plan / Build 模式：Plan 只读（仅只读文件与检索工具）、Build 全量读写，随会话持久化，默认 Build；文件操作限定当前项目目录，越界弹原生对话框「允许本次 / 本会话允许 / 拒绝」；
- 6、【新增】本地系统能力：终端命令行（node-pty + xterm）；侧边任务面板含文件（目录树 + 编辑保存 + 预览 + 跟随本地变更）与浏览器（多标签 `webview`）；
- 7、【新增】个性化设置：应用名称 / Slogan / 自定义指令，浅色（默认）/ 深色主题，中 / 英双语；
- 8、【架构】Agent 运行时进程隔离：Pi（`pi-ai` + `pi-agent-core`）运行于独立 `utilityProcess`，主进程仅做 IPC 网关与越界审批，长会话与工具重活不阻塞 UI；
- 9、【优化】性能与体验：会话落库增量 + 单事务、运行时增量合批、渲染端按需滚动；生成中切换会话不丢内容；退出时回收运行时与终端进程。

### v1.1.1 Release Notes[2026-10-08]
- 1、【强化】Desk命令运行环境（Node/Python）支持自定义PATH设置，提升本地环境兼容性；Node默认使用内置版本，降低本地环境依赖；
- 2、【强化】Desk终端locale显示设置UTF-8，解决中文乱码问题；
- 3、【新增】客户端支持自动检测新版本，并引导升级；

### v1.2.0 Release Notes[2026-10-18]
- 1、【新增】Memory（云版）：支持Agent长期记忆，多维度、跨会话长期记忆主动沉淀，以及上下文会话主动注入；
- 2、【重构】会话模块重构（云版）：会话管理独立入口，支持跨Agent会话检索；C端会话交互与会话管理逻辑拆分，子模块更KISS、可维护性提升；
- 3、【优化】Desk版本代码重构，落地进程即目录、网关薄化、契约按域、模块自包含、别名优先等规范化改造；
- 4、【升级】Docker Compose升级：升级 Redis、Milvus 至最新LTS版本；
- 5、【新增】会话终止（云版）：支持主动终止会话，终止时清理工具调用进程，避免工具调用进程泄露；
- 6、【体验】UI框架重构（Desk版）：UI框架交互升级，左侧侧边栏和子菜单交互重构，操作体验及可用性升级；
- 7、【升级】项目前后端依赖版本升级，提升稳定性和安全性；

### v1.3.0 Release Notes[2026-10-25]
- 1、【新增】SKILL技能（Desk版）：支持SKILL内容的在线管理、社区检索发现及安装，Agent运行时自动装配可用技能；
- 2、【新增】MCP工具（Desk版）：支持MCP工具管理，支持远程（Streamable HTTP）/ 本地（stdio）MCP服务在线管理、社区检索发现及连通测试，Agent运行时自动装配可用工具；
- 3、【强化】浏览器工具（Desk版）：支持Agent调用浏览器工具进行网页操作，强化Agent的网页交互能力；
- 4、【优化】工具组件（Desk版）：侧边栏工具组件（文件、浏览器）交互升级，操作体验及可用性升级；工具组件代码重构，提升可维护性和可扩展性；
- 5、【新增】会话渲染增强（Desk版）：Markdown渲染升级，支持远程图片、本地图片及文件预览，提升会话内容可读性；
- 6、【优化】模型供应商（云版）：供应商配置变更，主动失效模型缓存，避免模型缓存不一致导致的模型调用异常；
- 7、【升级】项目前后端依赖版本升级，提升稳定性和安全性；

### v1.4.0 Release Notes[2026-11-01]

**【本地版（Desk桌面端）】**

- 1、【新增】人机交互流程统一：Agent执行任务过程中需要用户确认操作，主动发起人机交互请求，人机协同完成任务；
- 2、【新增】人机交互标准组件：提供权限确认、用户多选项选择、用户输入等标准化人机交互组件，Agent集成并自动启用；
- 3、【新增】Agent可观测：支持开发者模式提供Trace可观测能力，支持查看Agent执行过程中的Session对话、工具调用、模型API交互、记忆操作等Trace明细，便于调试和优化Agent行为；
- 4、【新增】Git工具：支持项目空间维度Git变更审核、推送等操作；
- 5、【新增】SKILL市场及安装：支持 从GitHub安装 方式；安装环节逻辑同SKILL市场/ skills.sh 统一；支持多SKILL识别、仓库文件缓存及过期清理等；
- 6、【新增】Agent自定义：支持Agent指令设置、Agent记忆启停以及记忆管理；
- 7、【新增】Agent预设指令：提供多Agent预设指令，支持快速选用设置；
- 8、【优化】SKILL与MCP导入优化，移除非必要文件和大小限制，提升导入效率和兼容性；
- 9、【强化】文件组件强化：选中文件支持右键快捷键，用默认应用打开、打开所在的文件夹、删除、复制路径；
- 10、【重构】工具组件统一：终端、浏览器、文件组件统一至右侧面板；
- 11、【优化】SKILL权限优化：针对软件数据目录下SKILL内容，会话读取时放行、不进行权限拦截；
- 12、【体验】UI布局优化：会话工作区重构为SessionWorkspace，覆盖会话、工具和终端；且会话间工作区内容隔离；
- 13、【优化】Markdown渲染优化：字体、代码高亮、表格、列表、引用、公式渲染优化；
- 14、【优化】Thinking渲染优化：单次思考过程渲染限定最大高度，滚动吸底展示最新内容；
- 15、【体验】外观主题：支持深色模式、浅色模式，以及自定义多主题设置，提升用户体验；
- 16、【体验】会话区域体验优化：会话区域布局、交互调整，体验性升级；

**【云版（Web应用）】**

- 1、【调整】首页报表租户隔离：报表数据跨租户空间数据隔离，避免数据泄露；From PR-5；
- 2、【修复】Milvus向量模型缓存：MilvusVectorStore 缓存Key新增模型指纹信息，避免模型变更缓存更新不及时；From PR-6；
- 3、【优化】Agent模型变更实效性：模型对象定期过期刷新（5min），并结合Agent配置指纹信息（更新时间MD5）主动更新；
- 4、【优化】Markdown渲染优化：字体、代码高亮、表格、列表、引用、公式渲染优化；
- 5、【优化】Thinking渲染优化：单次思考过程渲染限定最大高度，滚动吸底展示最新内容；

### v1.5.0 Release Notes[2026-11-08]

**【本地版（Desk桌面端）】**

- 1、【能力】会话压缩与记忆：
  - 会话上下文结构化：system（系统指令 + 长期记忆 + skill技能 + 会话摘要）+ messages（短期记忆/会话）+ tools（内置工具 + MCP工具）
  - 会话上下文使用率：计算公式 = 上下文token消耗 / 模型ContextWindow；
  - 会话压缩：针对历史会话提炼背景/目标/进展等提炼，压缩为 max 定长（2000）摘要信息。会话上下文传递短期记忆时：需传递摘要信息与上次摘要后全部增量对话信息。每轮会话后都会触发异步压缩摘要，如果「上下文使用率超过80% 或 对话轮次超过20次 或 压缩摘要不存在」，需要主动压缩一次；
  - 项目记忆：项目维度跨会话的画像/偏好/事实/目标/进展等项目记忆沉淀。会话完成时异步触发记忆生成/保鲜，「检测记忆为空 或 距离上次记忆生成超5min」，需要主动生成一次记忆；扩展中心「项目记忆」页支持手动查看管理记忆；
    （项目列表，启用记忆列名改为项目记忆；新增记忆生成时间列；）
- 2、【重构】产品设计重构：
  - 扩展中心：插件中心更名扩展中心，现有MCP、SKILL和内置工具之外，新增 “Agent”功能；支持创建管理多Agent，Agent支持设置 指令、SKILL、MCP和内置工具等；
  - 会话新建：新建会话时，当前会话框底部限制必选 项目；新增必选 Agent，Agent下拉框中限制Agent列表与新建Agent入口，参考项目选项交互；
  - 系统设置：新增 项目 设置，支持管理维护 项目列表；支持新增项目、重命名、在Finder中显示、删除等；支持项目记忆开关、项目记忆查看；
  - 会话与Agent绑定，会话时使用的 系统指令、SKILL、MCP、内置工具等，从对应Agent上获取，Agent修改后需要实时感知最新的；
- 3、【安全】权限管控：升级三档资源权限「仅可查看（全局读）、工作区内修改（全局读 + 项目&系统临时目录写）、完全权限（全局读写）」；同时，兜底保留统一的敏感操作拦截机制；
  （read-only、workspace-write、full-access）
- 4、【推理】模型及推理等级：供应商模型精细化管理，支持模型分类（通用模型、对话模型、潜入模型、文生图模型）；并针对对话模型，支持推理登陆（Default、Low、High、Max）；
- 5、【新增】输入框支持关联文件：新增“+“按钮功能，支持选择文件并关联到当前会话，便于Agent调用文件内容；
- 6、【重构】代码模块化重构：同一职责域代码收拢在单一模块内，对外仅暴露最小必要接口，避免跨模块散落同职责的实现细节；
- 7、【能力】文件编辑器：支持多主题样式、文件搜索/替换等；
- 8、【体验】浏览器工具面板优化：浏览器搜索时面板不必展开，仅首次默认展开，降低对用户操作干扰；
- 9、【安全】沙箱文件权限调整：SKILL目录文件读取默认放行；
- 10、【体验】UI框架优化：侧边栏宽度调大；对话布局（子菜单/会话去/工具栏）宽度优化，提升操作体验；
- 11、【体验】文件工具面板优化：选中文件操作复制快捷键，默认执行「复制路径」操作；
- 12、【体验】会话导航轨：会话工作区支持会话导航轨，以刻度形式展示多轮会话，提升操作体验；
- 13、【体验】会话区搜索：会话工作区支持关键词搜索；
- 14、【体验】文件工具面板优化：文件工具面板中文件树支持折叠，定位目录名左侧添加折叠/展开icon；
- 15、【体验】MCP/SKILL市场：远程数据加载缓慢时，前端交互优化，避免页面黑屏等；
- 16、【体验】主题色丰富：新增多主题色，支持自定义主题色设置；
- 17、【优化】新增会话示例任务调整，辅助用户快速上手；
- 18、【新增】会话状态信息条：支持会话统计（轮次/步数、模型用时、输出速度）、Token 用量（总量、缓存命中、输入/输出分项）、上下文消耗（使用率、窗口、分项估算）等信息展示，点击胶囊展开明细，便于用户了解会话状态；
- 19、【新增】应用中心：内置「笔记」工具，子菜单进入支持针对笔记进行设置。包括笔记 存储目录（默认在 软件安装目录下的 /note 子目录）、是否启用（启用后新增左侧菜单）等设置；提供「我的应用 / 应用市场」，安装与启用分离。
- 20、【新增】笔记应用：新建「笔记」内置应用，支持 笔记文件目录（左侧，顶部打开所在文件夹 / 新建目录 / 新建笔记，右键菜单支持新建、重命名、删除、定位）、笔记Markdown编辑器（中间，参考文件工具里的markdown编辑器）、浮动文章目录、预览（编辑/分屏/预览）、搜索/替换、主题切换、图片插入（图片存在在笔记目录的 /resource/image 目录下）、外部文件变更实时刷新等；

> **MacOS 安装说明**：macOS 提示「文件损坏」并非实际损坏，而是安装软件未签名（没有开发者账号）。将安装软件拖入 /Applications 后，终端执行如下命令即可。

### v1.6.0 Release Notes[2026-11-15]
- 1、【新增】定时任务：
  - 任务管理（定时）：支持定时任务的新增 / 编辑 / 启停 / 删除 / 立即运行，按关键词、项目、Agent、状态筛选；任务配置包含任务指令、触发规则、会话设置方式与会话属性；
  - 任务会话（实例）：任务运行触发会话，通过新增的“触发类型”区分触发来源；支持每次新建会话 / 复用上次会话；定时任务触发的会话，子菜单会话名称后缀添加 闹钟icon 标记；定时轮次由主进程发起，界面实时展示思考 / 工具 / 正文；
  - 运行日志：每次触发一条记录，含触发方式 / 状态 / 会话 / 失败跳过原因；支持按任务与触发时间范围筛选、分页，以及按任务 + 时间范围手动清理；删除任务时日志一并清理，历史会话保留；
  - 会话阻塞策略：复用上次会话时，可配置「本次调度忽略」（记失败跳过）或「强制调度执行」（终止进行中会话后重新触发）；
  - 任务超时：任务维度设置超时时间（不限时 / N 分钟），超时后由巡检主动终止本轮；
  - 调度兜底：巡检间隔可配置（默认 60 秒，范围 30 ~ 600 秒），自动补偿丢失的计时器、记录系统休眠 / 时间跳变错过的触发，并对运行超时与运行态悬挂强制收尾；巡检采用单链 + 存活看护，异常必续排、中断可自愈；
  - 电脑休眠：任务界面支持设置「保持系统不睡眠」（屏幕仍可关闭），避免打断任务；
  - 无人值守：定时会话中的权限审批自动拒绝，`ask_user` 交回模型自行决策，避免工具调用永久挂起；
- 2、【新增】UI自定义增强：支持自定义应用名称、Slogan、Logo、会话区背景图与背景不透明度，提升用户体验；
- 3、【新增】浏览器操作动作可视化，工具操作时实时展示操作动作以及状态信息；
- 4、【新增】会话正在思考时，新增思考内容跑马灯展示交互；
- 5、【体验】数据目录规范化：macOS / Linux 统一至 `~/.config/xxl-ai-desk`，Windows 统一至 `%APPDATA%\xxl-ai-desk`；SKILL默认位置为 「数据目录/skills」；项目默认位置为 「数据目录/projects」（项目表为空时自动创建 `projects/default` 默认项目空间）；笔记默认位置为 「数据目录/notes」；
- 6、【安全】权限拦截逻辑调整：支持合并多次权限拦截人记交互，降低人工介入操作复杂度。
- 7、【安全】终端命令策略优化：过滤无害设备路径（/dev/null 等），避免无效越界与危险判定中断任务。
- 8、【体验】笔记应用交互调整：笔记根目录隐藏；笔记与目录支持拖动；目录树支持展开/折叠快捷操作；笔记目录/文件快捷操作功能丰富；笔记文件名限制非法字符；
- 9、【重构】笔记重构：新增底部状态栏；主题样式升级，选中和未选中内容调整区分度；编辑器左侧显示行号列紧凑调整；编辑器操作组件和快捷键丰富；编辑区与预览区滚动联动；
- 10、【体验】文件工具交互优化：文件根目录隐藏；文件编辑器左侧显示行号列紧凑调整；
- 11、【体验】文件工具：工具栏组件重构；组件样式规范统一；
- 12、【体验】全局按钮浮动文案优化，取消延迟文案展示；
- 13、【体验】浏览器：工具栏操作组件丰富、且新支持快捷键；
- 14、【重构】浏览器Tool重构丰富，开放Agent使用；
- 15、【修复】会话输入框宽度兼容性调整，底部组件支持缩放避免布局错乱；会话模式/模型切换，本轮会话不中断、下轮会话生效；
- 16、【修复】会话轮次多步运行中，偶发中断失败问题修复；
- 17、【优化】内置工具输出上限调大，避免输出受限剪裁必要信息；
- 18、【修复】升级兼容性问题解决，优化提示并备份旧数据、初始化新数据（sqlite），避免升级后白屏问题；
- 19、【体验】UI显示宽高：适配多宽高显示器，提升体验；
- 20、【优化】对话持久化与断点恢复：发送会话后立即落库用户提问；模型每完成一条消息按本轮快照落库；流式回复草稿每 3 秒落库。长轮次或异常退出后重新打开会话，可恢复到最近一次完整内容，不再出现整轮空白。

### v1.7.0 Release Notes[2026-11-22]

**【本地版（Desk桌面端）】**

- 1、【架构】Harness模块独立：针对会话Loop，包含模型请求、工具调用、MCP调用、SKILL加载等等，统一闭环在chat模块下独立的 harness 模块中，提升可维护性和可扩展性；
- 2、【模型】会话模型标准化：针对会话模型进行标准化，会话Loop差异化行为统一通过“会话属性”扩展设置；会话属性进行枚举化设计，显示在会话属性配置。会话Loop关注的主要会话属性包括：
  - 触发来源：手动、定时、续跑；（不影响Loop，仅备注；）
  - 权限模式：只读、工作区、不限制。（影响Loop，当前逻辑；）
  - 人机模式：开启、关闭（影响Loop；新增属性；默认开启，支持人机交互；定时任务触发会话，固定传递 “关闭”，Loop过程中尽量回归人机交互，如权限审批直接替代拒绝）。
  - Loop模式：普通、Goal模式；（影响Loop；预留，本期不实现；）
  - 会话状态：运行中/等待确认/完成/失败……等；（体现Loop状态；完整设计一下，Loop状态需要及时落到 session 表里，外部只通过这个感知状态；）
- 3、【模型】模型交互提示词标准化：模型交互提示词结构化，提供标准化提示词生成工具统一处理提示词，提升提示词处理的可维护性与扩展性；
- 4、【重构】模块职责规范：会话Loop统一闭环在harness模块；扩展中心、应用中心、系统设置模块只负责本模块数据操作及配置管理，为会话Loop提供数据/文件支撑、不参与会话Loop逻辑。
- 5、【重构】定时任务会话触发调整：任务仅负责触发；会话的定制逻辑，在会话Loop内部闭环（目前差异为 “人机模式”，任务触发的会话“人机模式” 固定为 关闭）；
- 6、【强化】定时任务调度逻辑重构：定时任务线程模型规范化，采用 “统一巡检线程 + 任务维度调度器Map + 会话异步执行” 方案。调度器升级为 croner 库；
- 7、【体验】会话区工具步骤渲染优化：当执行 内置命名、SKILL、MCP时，现在每一项会展示 “icon + 读取文件 + 辅助文案”，挺好。检查下 SKILL、MCP、内置命令完整展示逻辑，给我check确认下。
- 8、【体验】会话区步骤内容渲染优化：单轮次多个步骤内容，点击单个步骤自动折叠其他步骤内容，提升会话区操作体验；
- 9、【体验】定时任务会话标题优化：定时任务触发的会话，标题显示为「任务名称 + 触发时间」，标题固定不随后续会话复用而变化；

**【云版（Web应用）】**

- 1、【重构】UI项目重构：跟进XXL-BOOT升级项目SKILL，代码做针对性强化升级；
- 2、【体验】菜单整合优化：整合功能菜单，提升操作效率、优化体验；

### v1.8.0 Release Notes[2026-11-29]

**【本地版（Desk桌面端）】**

- 1、【观测】可观测性增强：观测面板 新增「会话信息」Tab，集中展示会话设置、会话统计、Token 用量、上下文已用及会话摘要等；会话观测面板同时支持观测会话消息与模型通讯，便于调试和优化Agent行为；
- 2、【交互】会话输入框调整：人机模式选项隐藏，非定时任务场景默认开启，降低用户操作/理解复杂度；
- 3、【Harness】Harness模块标准化：承担并收敛Agent运行全部逻辑，其他模块只负责数据支撑和渲染等，不参与会话Loop逻辑；被Chat、Schedule复用；
  - Agent 运行逻辑只能在 Harness：模型请求、工具执行、MCP/SKILL 装配、上下文组装、会话轮次、运行时进程。
  - Harness 内部必须按 9 个组件收口：Loop / Content / Session / Tool / Runtime / Model / Memory / Mcp / Skill。  
  - 其他模块只做数据支撑与渲染：配置 CRUD、消息落库、文件监听、WebView 控制、页面展示，不参与 Loop。 
- 4、【重构】模块化重构：重构模块化目录设计，调整为「分组 → 领域」两级结构，并把公共模块与各分组主体统一归位；提升代码可维护性
- 5、【发布】客户端压缩：客户端安装包压缩，精简客户端体积、提升下载速度；
- 6、【新增】调度过期处略：任务执行过期时，如电脑关闭/休眠错过执行时间，启动后如何处理策略；支持 忽略、立即执行一起 等策略。
- 7、【新增】新增预设模型供应商：完整覆盖 OpenRouter、OpenCodeGo、Ollama、Deepseek、阿里云百炼、火山方舟、硅基流动、智谱GLM、月之暗面Kimi 等模型供应商；
- 8、【强化】项目记忆：扩展中心新增项目记忆，支持查看、编辑、删除项目记忆；项目记忆可按项目维度进行管理，支持跨会话沉淀和主动注入；
- 0、【强化】上下文规范精简：标准化上下文结构并重构提示词生成逻辑；精简非必须提示词，极端情况下（Agent自定义，不预设提示词/不绑定工具）
- 10、【修复】模型停用检测：新建对话、定时任务触发时主动进行模型停用检测，避免模型停用后系统导致；
- 11、【修复】浏览器截图：修复浏览器截图功能，支持非前台窗口截图，提升截图成功率；
- 12、【升级】项目前后端依赖版本升级，提升稳定性和安全性；

**【云版（Web应用）】**

- 1、【规范】云版Agent运行时目录规范：标准化云版Agent运行时目录结构，全局SKILL共享引用，工作区Agent&用户二级隔离，临时目录设计规范化；提升云版沙箱操作安全行及体验；
- 2、【新增】SKILL本地上传：支持上传本地SKILL压缩包，自动解析识别床间SKILL并保存技能内容，提升SKILL维护管理体验；
- 3、【新增】可编排内置工具：支持内置工具的在线查看（扩展中心新增菜单，支持 文件、终端 这两块，其具体能力和desk对齐），支持Agent灵活选择编排选用工具；
- 4、【Harness】Harness模块标准化：承担并收敛Agent运行全部逻辑，其他模块只负责数据支撑和渲染等，不参与会话Loop逻辑；
  - Agent 运行逻辑只能在 Harness：模型请求、工具执行、MCP/SKILL 装配、上下文组装、会话轮次、运行时进程。
  - Harness 内部必须按 9 个组件收口：Loop / Content / Session / Tool / Runtime / Model / Memory / Mcp / Skill。  
- 5、【升级】云版会话交互升级：对齐Desk版本会话体验，支持工具调用时间线、思考折叠、工具调用状态与耗时展示等；
- 6、【升级】项目前后端依赖版本升级，提升稳定性和安全性；


### v1.9.0 Release Notes[2026-12-06]

**【本地版（Desk桌面端）】**

- 1、【模型】会话模型重构：收敛为Session/Message/Event，提升会话模型扩展性；会话状态信息实时感知，持久化至会话Session；
- 2、【优化】会话状态信息实时更新：会话统计、Token用量、上下文消耗等信息，用户轮次步骤操作时实时更新；
- 3、【新增】会话文件操作/渲染：
  - 会话文件上传：会话时支持上传文件，默认上传位置为 项目区/tmp 下；  
  - 会话文件渲染：支持展示工作区文件，如excel、txt文件卡片，可点击下载；
- 4、【重构】任务设置属性重构：
  -资源权限/resourcePermission：仅可查看、工作区内修改、完全权限；
  -运行模式/runMode：对话、Goal；
  -人机协同/collaborationMode：询问用户、自主决策（越界写入/命令自动拒绝，风险问题默认拒绝）；
- 5、【修复】定时任务：调度过期策略偶发失效问题修复，在电脑关机/软件停止等情况下，软件重启后主动进行任务触发过期检测，进行失败日志记录（忽略策略）或立即执行（立即执行策略）；
- 6、【修复】定时任务：任务触发时若任务配置非法，如供应商不存在，仍然会主动记录失败运行日志；
- 7、【强化】长期记忆：新增全局长期记忆开关控制记忆功能启用；新增长期记忆模块支持记忆内容管理，同时独立记忆数据存储；
- 8、【交互】会话发送队列：针对进行中会话，新提交内容进度会进入发送队列，当前会话完成后自动发送触发下一轮会话，提升操作效率；
- 9、【新增】笔记应用优化：笔记编辑器支持状态记录，支持前进/后退。
- 10、【强化】笔记编辑器主题：丰富完善主题样式，提升笔记交互体验（参考MarkText）；
- 11、【修复】会话耗时提示：初始提示“运行中，用时 0秒”改为“运行中，用时 1秒”，不要从0开始，避免误导用户；
- 12、【修复】会话异常终止判定修复：现状为累积5次异常终止，修复为连续5次异常才判定为异常终止；
- 13、【体验】UI体验优化：浮动提示框高度统一收紧；
- 14、【体验】主题设置：极简灰配色优化，全部配色色值与名称一致性优化，提升用户体验；
- 15、【升级】项目前后端依赖版本升级，提升稳定性和安全性；

**【云版（Web应用）】**

- 1、【重构】会话模型重构：收敛为Session/Message/Event，提升会话模型扩展性；会话状态信息实时感知，持久化至会话Session；
- 2、【新增】会话文件操作：会话时支持文件上传，默认上传位置为 项目区/tmp 下；
- 3、【新增】工作区文件管理：针对工作区文件提供检索预览，以及基础的维护管理能力；
- 4、【新增】会话文件预览：支持工作区预览、渲染文件，包括图文视频预览，以及excel、txt文件下载等，提升操作体验；
- 5、【新增】会话发送队列：针对进行中会话，新提交内容进度会进入发送队列，当前会话完成后自动发送触发下一轮会话，提升操作效率；
- 6、【体验】体验提升：
  - 修复：轮次步骤内容只在步骤内展示，不要错误展示在正文里；
  - 修复：会话耗时提示改为“运行中，用时 1秒”，从1秒开始避免误导用户；刷新页面耗时展示错乱问题修复；
  - 修复：输入消息和回复详细底部时间展示修复，当前输入消息会展示 0000。
  - 修复：Agent会话端左侧菜单自适应，移动/PC端切换自动折叠展开，移动端菜单展示遮罩及点击关闭，交互参考管理端；
- 7、【体验】会话区渲染优化：markdown渲染字体优化，修复表格内容展示字体不一问题，优化代码区域超长问题；
- 8、【完善】预设Agent：完善预设Agent，与Desk对齐；
- 9、【调整】Agent内置工具：调整为选填；
- 10、【新增】会话导航轨：会话工作区支持会话导航轨，以刻度形式展示多轮会话，提升操作体验；
- 11、【性能】首token耗时优化：优化Harness性能，禁用中间代理缓冲、保证首个事件立即下发，解决小概率下首token耗时长问题;
- 12、【修复】Spring-AI 2.1默认60s超时覆盖问题修复；

### v2.0.0 Release Notes[2026-12-14]

**【本地版（Desk桌面端）】**

- 1、【新增】Bot助理：
  - 定位：一个拥有独立身份与长期记忆、能在授权边界内自主发起并持续推进任务、并对目标拆分与结果验收负责的常驻型个人助理实体。
  - 对比：Agent 是能力，Session 是一次会话，Schedule 是触发时机，Bot 是承载身份与记忆、长期负责的主体。能力在会话中被使用、按时机被触发，而长期负责的是 Bot。
- 2、【新增】Bot能力：
    - 任务委派监督：Bot是任务的委派方和监督者，自身不负责任务执行；通过新建会话分配给Agent执行任务，监督和验收Agent执行结果；
    - 长程任务驱动：Bot通过循环检测，持续驱动任务朝着目标推动执行；若任务失败、阻塞或中断等非预期情况，会主动发起会话，尝试修复或重新规划任务，同时会检测并避免死循环，直到任务完成或被终止；；
- 3、【新增】知识库：新增知识库能力，支持Markdown、Text、Word、PDF、PPT等丰富文档类型，支持文档自动解析与向量化检索；通过Agent关联绑定并在会话中检索使用，提升知识沉淀与复用能力；
- 4、【优化】权限拦截逻辑优化：写操作意图识别增强，降低人工介入频率提升操作体验；
- 5、【重构】会话步骤模型与渲染区重构：会话步骤模型统一为Message/Step/Event模型，会话过程、会话过程及会话轨迹渲染逻辑统一，提升可维护性和可扩展性；
- 6、【性能】会话隔离及性能优化：会话区域及工具面板渲染隔离，避免会话切换卡顿；同时限制并行渲染会话数量，避免会话过度导致内存占用过高；
- 7、【优化】升级兼容优化：识别系统模型变化时，在备份旧表初始化新表之后，主动尝试同步供应商模型表数据；
- 8、【优化】工具箱优化：JSON个格式化渲染优化，修复JSON树Key挤压问题；
- 9、【升级】项目前后端依赖版本升级，提升稳定性和安全性；

**【云版（Web应用）】**

- 1、【强化】知识库强化：引入Apache Tika扩展支持Word/PDF/PPT等格式文档解析与向量化，提升知识库的丰富性和可用性；
- 2、【新增】向量数据库扩展：支持 Milvus、Redis 等向量数据库，提供多种向量数据库的选择和配置；
- 3、【新增】权限管控：支持多档资源权限「仅可查看（工作区内读）、工作区内修改（工作区内读写）、完全权限（安全原因仅预留）」；同时，兜底保留统一的敏感操作拦截机制；
- 4、【重构】会话步骤模型与渲染区重构：会话步骤模型统一为Message/Step/Event模型，会话过程、会话过程及会话轨迹渲染逻辑统一，提升可维护性和可扩展性；
- 5、【优化】数据库连接池优化：数据库连接池配置优化，提升数据库连接稳定性和性能；
- 6、【修复】会话投放UI优化：会话标题区状态点更新逻辑优化，避免状态点不及时更新；
- 7、【优化】Docker镜像优化：Dockerfile启动参数优化，避免无法优雅停机；DockerCompose优化，支持非手动终止进程自动拉起；
- 8、【新增】工作区文件操作：支持会话工作区手动删除文件；

### v2.1.0 Release Notes[2026-12-20]

**【本地版（Desk桌面端）】**

- 1、【多模态】模型会话支持图片：模型会话需要传递文件给LLM时，当会话模型支持多模态时，图片直接传递给LLM处理；其他情况下仅传递给LLM的相关文件路径，LLM借助工具处理；
- 2、【性能】会话性能强化：
  - 会话数据加载优化，进入会话仅查询加载正文数据，展开会话过程时异步加载步骤数据(event步骤非必要不查询)，避免一次性加载过多数据导致卡顿；
  - 会话数据存储优化，LLMData中观测属性request移除systemPrompt仅保留PI原始messages子属性；LLMData中观测属性request仅开始“开发者模式”才存储，关闭时置空；
  - SQLite 存储优化：启用增量空间回收，并限制 WAL 日志文件体积；重启、删除会话后，当数据库文件超过 256MB 时自动执行增量回收。
- 3、【工具】内置工具整合：文件及终端工具整合，仅保留read/write/edit/bash工具能力，清理冗余工具及指令，降低上下文占用；浏览器工具调整，整合重复工具能力，补充必要缺失功能，提升浏览器工具的完整性和可用性；
- 4、【新增】新增翻译应用：提供文本翻译能力，支持自定义模型、翻译语言、翻译风格等，同时支持自定义翻译偏好、术语表和补充要求等；
- 5、【Bot】Bot交互规范：发送任务时，生成相应完整任务及步骤信息；任务监督执行时，会话区浮动固定卡片、实时更新任务进展；任务完成时，汇总任务完整执行结果并闪烁消失卡片：
- 6、【Bot】Bot能力增强：
  - 项目会话打通：针对绑定项目支持新发起、查看、获取会话内容等，提升Bot会话统筹能力；
  - 会话状态感知：监听会话状态变更事件，提升任务感知实时性；
  - 任务Session复用：单任务针对同一项目复用Session，避免随任务造成会话激增；触发下个步骤会话执行时，将任务整体目标、历史步骤进展和新步骤要求等完整输入，保障信息完整传递；
  - Bot入口调整，从一级调整为应用中心可选应用，提升核心功能屏效；
- 7、【体验】UI体验规范统一：模型输入框优化，资源权限、模型、推理强度等下拉框选中项添加背景色；统一字号/等宽字体/圆角/控件尺寸/动效令牌与长文本tooltip、表格操作及空状态样式，提升主题文本对比度；
- 8、【体验】工具箱应用体验优化：工具箱支持模块级状态单例，各工具输入与结果在模块切换后持续保留；应用卡片按钮的视觉层级统一。
- 9、【升级】项目前后端依赖版本升级，提升稳定性和安全性；

**【云版（Web应用）】**

- 1、【性能】会话性能强化：
  - 会话数据加载优化，进入会话仅查询加载正文数据，展开会话过程时异步加载步骤数据(event步骤非必要不查询)，避免一次性加载过多数据导致卡顿；
  - 会话数据存储优化，LLMData中观测属性request移除systemPrompt仅保留messages子属性，SystemPrompt拼接在第一条message中（与Desk一致）；LLMData中观测属性request启用超长过滤，超过2000进行数据截断并append截断提示、并追加log记录；
- 2、【多模态】模型会话支持图片：模型会话需要传递文件给LLM时，当会话模型支持多模态时，图片直接传递给LLM处理；其他情况下仅传递给LLM的相关文件路径，LLM借助工具处理；
- 3、【强化】知识库：上传文档支持多文档选中上传，提升知识文档操作管理效率；
- 4、【工具】内置工具整合：文件及终端工具整合，仅保留read/write/edit/bash工具能力，清理冗余工具及指令，降低上下文占用；
- 5、【体验】会话UI优化：禁止手机端双击放大；工作栏展开状态下，菜单栏展开不遮挡工作栏；
- 6、【保障】Docker Compose优化：全部容器阶段支持停机后自动拉起，避免服务中断；
- 7、【稳定】长程任务工具保障：Tool工具调用限额调整，针对Spring AI工具调用限额参数调大，解决“Tool call limit (40) ”限制，避免长程任务中断；
- 8、【稳定】长程任务超时检测优化：新增生成活动心跳（过程事件节流续期、终态清除），超时收尾与未确认任务认领均跳过有心跳的在途任务，解决长程任务 30min 误判超时与 31min 被重复认领问题；
- 9、【稳定】SSE流程中断恢复：前端 SSE 自动续传且不再误杀后端生成，后端移除固定转发截止并按 DB 状态补发终态；未指定有效会话时保持新建会话首页；
- 10、【修复】MCP配置兼容性修复：MCP URL query 参数丢失问题修复，ISSUE-11；
- 11、【优化】MilvusVectorStore 构建优化：显示探测并指定嵌入模型维度，兜底指定默认维度，提升 MilvusVectorStore 构建健壮性；
- 12、【修复】AI应用平台退登优化：解决服务端登出异常阻断前端退出问题；

### v2.1.1 Release Notes[2026-12-27]

**【本地版（Desk桌面端）】**

- 1、【优化】客户端更新检测调整：改为请求 GitHub Release Atom Feed 检测版本，避免 GitHub REST API 限流导致的更新检测失败问题；
- 2、【修复】会话问题修复：修复 xxl-ai-desk 多轮对话历史上下文丢失问题，并修正错误提示重复包装与中止轮次状态误置的问题。ISSUE-21；
- 3、【修复】Bot规划进度优化：解决 Bot 任务重规划进度与会话串写及同名新步骤跳过执行问题；合并PR-20；
- 4、【修复】Edit工具优化：解决 edit 工具特殊字符替换与空匹配及历史裁剪空消息/孤立 toolResult 问题；合并PR-17；
- 5、【优化】模型交互优化：修复推理模型下长期记忆与会话摘要因思考耗尽输出预算而生成失败的问题，并补齐模型异常终态处理、默认思考参数兼容及失败诊断日志。
- 6、【优化】图片预览优化：图片预览代码重构；图片预览默认宽高及上下限调整，优化预览体验；

**【云版（Web应用）】**

- 1、【兼容】MCP协议兼容性增强：Streamable HTTP默认沿用 SDK 默认协议版本，主动补全 MCP_2024_11_05 兼容遗留服务端；合并PR-22；
- 2、【兼容】Shell工具兼容：Window系统 Shell 工具优先使用 Git Bash 替代 cmd.exe，提升命令兼容性；ISSUE-23；
- 3、【修复】知识库分批处理：修复文档向量化因嵌入服务单批条数限制而失败的问题，支持嵌入批量上限配置 xxl-ai.rag.embedding.max-batch-size（默认 10）。
- 4、【重构】Loop代码重构：提升代码可维护性和可扩展性；解决因应用与DB时区误差和心跳竞争导致的小概率中断问题； 
- 5、【体验】交互体验优化：工具栏展开时全屏展开，避免与会话区操作重叠；会话交互时，会话名称不修改。
- 6、【性能】会话操作性能提升：会话清理时，会话session/event等全部清理，注意清理性能（现在清理速度太慢）；
- 7、【体验】文件面板优化：多媒体文件如图片/视频/音乐，支持预览查看；文件及目录操作兼容手机端；

### v2.2.0 Release Notes[2026-01-02]

**【本地版（Desk桌面端）】**

- 1、【新增】Computer Use（电脑操控）：新增 Computer Use 能力，支持看屏幕、移动光标、点击、拖拽、滚动、输入文字与按键等电脑操控能力；
- 2、【强化】Browser Use（浏览器操控）：浏览器UA兼容性优化，对标成熟实现，支持批量操作，提升操作速度和准确率；
- 3、【调整】任务优化：任务触发交互优化，支持单词/间隔/循环/Cron多种方式；任务会话名默认为任务名；任务表单提示文案整合至提示icon；
- 4、【修复】会话过程渲染修复：会话取消自动续写，解决超长内容截断至过程区域问题；任务结束后正文不渲染问题修复，优化数据落库时序；
- 5、【优化】UI体验升级：引入frontend-design升级并统一UI交互设计；
- 6、【强化】内置工具丰富：新增Grep、Glob工具，提升只读模式下的文件搜索和内容检索能力；
- 7、【优化】上下文结构优化：优化上下文指令构建逻辑，动态指令放在尾部，提升缓存命中率；
- 8、【优化】MCP/SKILL/Agent管理体验：删除前不再用列表缓存预判占用，统一由删除接口实时校验，避免误提示。

**【云版（Web应用）】**

- 1、【新增】定时任务：新增支持定时任务，能力对齐Desk版，支持自动化任务触发和会话执行；
- 2、【体验】云版UI升级：UI升级至XXL-BOOT最新版，提升云版UI操作体验；
- 3、【优化】会话恢复：会话断网/离线后切回，SSE进度不会自动恢复，需要切换会话才会恢复。
- 4、【优化】会话过程渲染优化：会话event（思考/工具）吸底逻辑对齐/优化，优化体验；

- 5、文档更新：
    - Brower/Computer User 操作案例：
        - XXL-AI发布Agent：登陆，新建Agent发布；C端访问；
        - 搜索视频素材：搜索并下载素材到本地；
        - Excel数据处理：读取Excel文件，进行数据处理并输出结果；
        - 微信，找到谁，发送个消息；


**MacOS 安装说明**：macOS 提示「文件损坏」并非实际损坏，而是安装软件未签名（没有开发者账号）。将安装软件拖入 /Applications 后，终端执行如下命令即可。
```
sudo xattr -rd com.apple.quarantine /Applications/XXL-AI-Desk.app
```

### v2.2.1 Release Notes[ING]   
- 1、【TODO】Bot(Personal Agent)增强：多Bot支持；交互增强；
- 2、【TODO】布局升级：菜单组织及页面布局重构，升级典型Agent产品布局交互；

### TODO LIST
- 1、应用中心：
  - 应用中心：设计应用统一契约（app.manifest），建设应用契约收集与应用注册能力；搭建应用宿主托管能力，提供路由挂载、i18n注册等能力，支持内部及动态外部应用托管注册；
  - 内置应用：丰富内置应用集合，基于统一契约简化开发；
  - 外部应用：提供应用开发规范及SKILL，支持外部应用开发及动态加载注册（安装路径下制定目录动态扫描、自动注册托管运行）；
- 2、容器加速：当前容器无Node环境，MCP加载慢，计划容器预装Node环境，提升MCP加载速度；
- 3、云版发布：支持多发布模式，匿名方式、账号密码方式；
- 4、OpenAPI：云版，针对搭建的Agent提供OpenAPI接口能力，通过agentId + accessToken访问，便于集成到第三方系统应用（提供内置Agent对话能力，可用于功能调试或快速集成应用）。
- 5、云本结合：云版Saas模式 与 Desk版集成；复用 账号体系、Agent、SKILL、MCP、RAG、工具、模型等能力；Desk版可作为云版的客户端，支持本地Agent运行和云端Agent运行。
- 6、AI 能力增强：
  - WorkFlow 定义：工作流及 Agent/模型编排定义、执行与日志、分布式执行；
  - Agent 生图：文生图 / 图生图，支持集成多模型供应商；
  - Agent 生视频：文生视频 / 图生视频，支持集成多模型供应商；
- 7、SKILL版本：SKILL支持版本管理，支持多版本内容管理和升级切换；

## 八、其他

### 8.1 项目贡献
欢迎参与项目贡献！比如提交PR修复一个bug，或者新建 [Issue](https://github.com/xuxueli/xxl-ai/issues/) 讨论新特性或者变更。

### 8.2 用户接入登记
更多接入的公司，欢迎在 [登记地址](https://github.com/xuxueli/xxl-ai/issues/1 ) 登记，登记仅仅为了产品推广。

### 8.3 开源协议和版权
产品开源免费，并且将持续提供免费的社区技术支持。个人或企业内部可自由的接入和使用。

- Licensed under the GNU General Public License (GPL) v3.
- Copyright (c) 2015-present, xuxueli.

---
### 捐赠
无论金额多少都足够表达您这份心意，非常感谢 ：）      [前往捐赠](https://www.xuxueli.com/page/donate.html )_
