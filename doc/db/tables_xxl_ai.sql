--
-- XXL-AI
-- Copyright (c) 2015-present, xuxueli.

CREATE DATABASE IF NOT EXISTS `xxl_ai` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `xxl_ai`;
SET NAMES utf8mb4;

-- ==================== AI 业务表 ====================

-- 1、业务空间表
CREATE TABLE IF NOT EXISTS `xxl_ai_space` (
    `id`            BIGINT          NOT NULL                AUTO_INCREMENT,
    `name`          VARCHAR(50)     NOT NULL                COMMENT '空间名称',
    `code`          VARCHAR(50)     NOT NULL                COMMENT '空间编码',
    `status`        TINYINT         NOT NULL DEFAULT 0      COMMENT '状态：0-正常、1-停用',
    `remark`        VARCHAR(255)    NULL DEFAULT NULL       COMMENT '备注',
    `add_time`      DATETIME        NOT NULL                COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='业务空间表';

-- 2、用户-空间关联表
CREATE TABLE IF NOT EXISTS `xxl_ai_user_space` (
    `id`            BIGINT          NOT NULL    AUTO_INCREMENT,
    `user_id`       INT             NOT NULL    COMMENT '用户ID',
    `space_id`      BIGINT          NOT NULL    COMMENT '空间ID',
    `add_time`      DATETIME        NOT NULL    COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL    COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_user_space` (`user_id`, `space_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户-空间关联表';

-- 3、供应商表
CREATE TABLE IF NOT EXISTS `xxl_ai_supplier` (
    `id`            BIGINT          NOT NULL            AUTO_INCREMENT,
    `space_id`      BIGINT          NOT NULL            COMMENT '空间ID',
    `name`          VARCHAR(50)     NOT NULL            COMMENT '供应商名称',
    `base_url`      VARCHAR(200)    NOT NULL            COMMENT '接口地址',
    `api_key`       VARCHAR(200)    NULL DEFAULT NULL   COMMENT 'API密钥',
    `headers`       VARCHAR(2000)   NULL DEFAULT NULL   COMMENT '请求Header',
    `status`        TINYINT         NOT NULL DEFAULT 0  COMMENT '状态：0-正常、1-停用',
    `remark`        VARCHAR(255)    NULL DEFAULT NULL   COMMENT '备注',
    `add_time`      DATETIME        NOT NULL            COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL            COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_space_id` (`space_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商表';

-- 4、供应商模型表
CREATE TABLE IF NOT EXISTS `xxl_ai_supplier_model` (
    `id`            BIGINT          NOT NULL            AUTO_INCREMENT,
    `supplier_id`   BIGINT          NOT NULL            COMMENT '供应商ID',
    `model`         VARCHAR(100)    NOT NULL            COMMENT '模型标识',
    `type`          TINYINT         NOT NULL DEFAULT 0  COMMENT '类型：0-会话、1-嵌入、2-文生图',
    `tags`          VARCHAR(100)    NULL DEFAULT NULL   COMMENT '模型标签（逗号分隔，如 multimodal）',
    `context_window` INT            NOT NULL DEFAULT 1000000 COMMENT '上下文窗口（Token）',
    `add_time`      DATETIME        NOT NULL            COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL            COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_supplier_id` (`supplier_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商模型表';

-- 5、MCP 服务表
CREATE TABLE IF NOT EXISTS `xxl_ai_mcp` (
    `id`            BIGINT          NOT NULL            AUTO_INCREMENT,
    `space_id`      BIGINT          NOT NULL            COMMENT '空间ID',
    `name`          VARCHAR(100)    NOT NULL            COMMENT 'MCP名称',
    `type`          TINYINT         NOT NULL DEFAULT 0  COMMENT '服务类型：0-远程(Streamable HTTP)、1-本地(stdio)',
    `url`           VARCHAR(200)    NULL DEFAULT NULL   COMMENT '服务地址(远程必填，本地可为空)',
    `headers`       VARCHAR(500)    NULL DEFAULT NULL   COMMENT '请求头(JSON)',
    `config`        TEXT            NULL DEFAULT NULL   COMMENT '完整MCP配置(JSON)：远程{transport,url,headers} 本地{transport,command,args,env,cwd}',
    `status`        TINYINT         NOT NULL DEFAULT 0  COMMENT '状态：0-正常、1-停用',
    `remark`        VARCHAR(500)    NULL DEFAULT NULL   COMMENT '备注',
    `add_time`      DATETIME        NOT NULL            COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL            COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_space_id` (`space_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='MCP服务表';

-- 6、SKILL 表（重设计：移除 content/source/source_url；名称空间内唯一）
CREATE TABLE IF NOT EXISTS `xxl_ai_skill` (
    `id`            BIGINT          NOT NULL                AUTO_INCREMENT,
    `space_id`      BIGINT          NOT NULL                COMMENT '空间ID',
    `name`          VARCHAR(100)    NOT NULL                COMMENT 'SKILL名称(目录名，空间内唯一)',
    `description`   VARCHAR(500)    NULL DEFAULT NULL       COMMENT 'SKILL描述',
    `version`       VARCHAR(20)     NOT NULL DEFAULT '1.0'  COMMENT '版本',
    `status`        TINYINT         NOT NULL DEFAULT 0      COMMENT '状态：0-正常、1-停用',
    `add_time`      DATETIME        NOT NULL                COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_space_id_name` (`space_id`, `name`),
    KEY `i_space_id` (`space_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='SKILL表';

-- 6-1、SKILL 内容文件表（文件树，parent_id 父子层级；locked 固定文件仅 SKILL.md 与约定目录）
CREATE TABLE IF NOT EXISTS `xxl_ai_skill_file` (
    `id`            BIGINT          NOT NULL                AUTO_INCREMENT,
    `skill_id`      BIGINT          NOT NULL                COMMENT 'SKILL ID',
    `parent_id`     BIGINT          NOT NULL DEFAULT 0      COMMENT '父目录ID(0为根级)',
    `name`          VARCHAR(200)    NOT NULL                COMMENT '文件/目录名称',
    `type`          TINYINT         NOT NULL DEFAULT 1      COMMENT '类型：0-目录、1-文件',
    `file_type`     VARCHAR(20)     NULL DEFAULT NULL       COMMENT '文件类型(扩展名，目录为空)',
    `content`       MEDIUMTEXT      NULL DEFAULT NULL       COMMENT '文件内容(目录为空)',
    `locked`        TINYINT         NOT NULL DEFAULT 0      COMMENT '是否固定：0-否、1-是(不可删除/改名/移动)',
    `sort`          INT             NOT NULL DEFAULT 0      COMMENT '排序',
    `add_time`      DATETIME        NOT NULL                COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_skill_parent_name` (`skill_id`, `parent_id`, `name`),
    KEY `i_skill_id` (`skill_id`),
    KEY `i_parent_id` (`parent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='SKILL内容文件表';

-- 7、知识库表
CREATE TABLE IF NOT EXISTS `xxl_ai_knowledge_base` (
    `id`                  BIGINT          NOT NULL                AUTO_INCREMENT,
    `space_id`            BIGINT          NOT NULL                COMMENT '空间ID',
    `name`                VARCHAR(100)    NOT NULL                COMMENT '知识库名称',
    `description`         VARCHAR(500)    NULL DEFAULT NULL       COMMENT '描述',
    `embed_supplier_id`   BIGINT          NOT NULL DEFAULT 0      COMMENT '向量化供应商ID',
    `embed_model_id`      BIGINT          NOT NULL DEFAULT 0      COMMENT '向量化模型ID',
    `chunk_size`          INT             NOT NULL DEFAULT 500    COMMENT '分片大小',
    `chunk_overlap`       INT             NOT NULL DEFAULT 50     COMMENT '分片重叠',
    `top_k`               INT             NOT NULL DEFAULT 5      COMMENT '检索数量',
    `status`              TINYINT         NOT NULL DEFAULT 0      COMMENT '状态：0-正常、1-停用',
    `add_time`            DATETIME        NOT NULL                COMMENT '新增时间',
    `update_time`         DATETIME        NOT NULL                COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_space_id` (`space_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='知识库表';

-- 8、知识库-知识文档表
CREATE TABLE IF NOT EXISTS `xxl_ai_knowledge_doc` (
    `id`            BIGINT          NOT NULL                AUTO_INCREMENT,
    `space_id`      BIGINT          NOT NULL                COMMENT '空间ID',
    `base_id`       BIGINT          NOT NULL                COMMENT '知识库ID',
    `name`          VARCHAR(200)    NOT NULL                COMMENT '文档名称',
    `content`       MEDIUMTEXT      NULL DEFAULT NULL       COMMENT '文档内容',
    `file_type`     VARCHAR(20)     NULL DEFAULT NULL       COMMENT '原文件类型（扩展名）：doc/docx/ppt/pptx/pdf/txt/md',
    `chunk_count`   INT             NOT NULL DEFAULT 0      COMMENT '分片数量',
    `status`        TINYINT         NOT NULL DEFAULT 0      COMMENT '状态：0-未处理、1-已向量化、2-失败',
    `add_time`      DATETIME        NOT NULL                COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_base_id` (`base_id`),
    KEY `i_space_id` (`space_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='知识文档表';

-- 9、Agent 表
CREATE TABLE IF NOT EXISTS `xxl_ai_agent` (
    `id`                  BIGINT          NOT NULL              AUTO_INCREMENT,
    `space_id`            BIGINT          NOT NULL              COMMENT '空间ID',
    `name`                VARCHAR(100)    NOT NULL              COMMENT 'Agent名称',
    `intro`               VARCHAR(500)    NULL DEFAULT NULL     COMMENT 'Agent介绍',
    `model_supplier_id`   BIGINT          NOT NULL DEFAULT 0    COMMENT '模型供应商ID',
    `model_id`            BIGINT          NOT NULL DEFAULT 0    COMMENT '模型ID',
    `system_prompt`       TEXT            NULL DEFAULT NULL     COMMENT '系统指令',
    `kb_ids`              VARCHAR(500)    NULL DEFAULT NULL     COMMENT '知识库ID集合(逗号分隔)',
    `mcp_ids`             VARCHAR(500)    NULL DEFAULT NULL     COMMENT 'MCP ID集合(逗号分隔)',
    `skill_ids`           VARCHAR(500)    NULL DEFAULT NULL     COMMENT 'Skill ID集合(逗号分隔)',
    `tool_types`          VARCHAR(200)    NULL DEFAULT NULL      COMMENT '内置工具类型集合(逗号分隔)',
    `memory_status`       TINYINT         NOT NULL DEFAULT 0    COMMENT '记忆开关：0-关闭、1-开启',
    `resource_permission` TINYINT         NOT NULL DEFAULT 1    COMMENT '资源权限：0-仅可查看、1-工作区内修改（2-完全权限预留）',
    `publish_status`      TINYINT         NOT NULL DEFAULT 0    COMMENT '发布状态：0-未发布、1-已发布',
    `uuid`                VARCHAR(32)     NULL DEFAULT NULL     COMMENT '访问UUID',
    `add_time`            DATETIME        NOT NULL              COMMENT '新增时间',
    `update_time`         DATETIME        NOT NULL              COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_space_id` (`space_id`),
    UNIQUE KEY `i_uuid` (`uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent表';

-- 10、访客表
CREATE TABLE IF NOT EXISTS `xxl_ai_visitor` (
    `id`            BIGINT          NOT NULL            AUTO_INCREMENT,
    `visitor_id`    VARCHAR(64)     NOT NULL            COMMENT '访客标识',
    `add_time`      DATETIME        NOT NULL            COMMENT '首次访问时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_visitor_id` (`visitor_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='访客表';

-- 11、Agent 会话表（属性 + 实时状态 + 指标/上下文快照）
CREATE TABLE IF NOT EXISTS `xxl_ai_session` (
    `id`            BIGINT          NOT NULL            AUTO_INCREMENT,
    `agent_id`      BIGINT          NOT NULL            COMMENT 'AgentID',
    `visitor_id`    VARCHAR(64)     NOT NULL            COMMENT '访客标识',
    `title`         VARCHAR(100)    NOT NULL DEFAULT 'New Chat'  COMMENT '会话标题',
    `status`        VARCHAR(16)     NOT NULL DEFAULT 'idle'   COMMENT '会话状态：idle-空闲、running-生成中、completed-完成、failed-失败、aborted-中断',
    `trigger_type`  VARCHAR(16)     NOT NULL DEFAULT 'manual' COMMENT '触发来源：manual-普通对话、schedule-定时任务',
    `schedule_task_id` BIGINT       NOT NULL DEFAULT 0      COMMENT '关联定时任务ID，0表示非任务会话',
    `metrics_json`  LONGTEXT        NULL DEFAULT NULL   COMMENT '会话指标快照（JSON：turns/steps/modelMs/toolMs/*Tokens/lastEventId）',
    `context_json`  LONGTEXT        NULL DEFAULT NULL   COMMENT '最近上下文快照（JSON：used/window）',
    `add_time`      DATETIME        NOT NULL            COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL            COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_agent_visitor` (`agent_id`, `visitor_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent会话表';

-- 12、Agent 会话消息表（只存用户输入与助手最终输出）
CREATE TABLE IF NOT EXISTS `xxl_ai_session_message` (
    `id`                BIGINT      NOT NULL            AUTO_INCREMENT,
    `session_id`        BIGINT      NOT NULL            COMMENT '会话ID',
    `parent_message_id` BIGINT      NOT NULL DEFAULT 0  COMMENT '助手消息指向本轮用户消息；用户消息为0',
    `role`              VARCHAR(10) NOT NULL            COMMENT '角色：user/assistant',
    `status`            VARCHAR(16) NOT NULL            COMMENT '消息状态：completed/running/success/error/aborted/truncated',
    `content`           TEXT        NOT NULL            COMMENT '用户输入 / 助手最终输出',
    `attachments_json`  TEXT        NULL DEFAULT NULL   COMMENT '用户消息附件（JSON：name/path/size/kind，path为工作区相对路径）',
    `error`             TEXT        NULL DEFAULT NULL   COMMENT '失败原因（可空）',
    `started_at`        DATETIME    NULL DEFAULT NULL   COMMENT '轮次开始时间（助手消息）',
    `ended_at`          DATETIME    NULL DEFAULT NULL   COMMENT '轮次结束时间（助手消息）',
    `add_time`          DATETIME    NOT NULL            COMMENT '新增时间',
    `update_time`       DATETIME    NOT NULL            COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_session_id` (`session_id`),
    KEY `i_parent_message_id` (`parent_message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent会话消息表';

-- 13、Agent 会话事件表（模型步骤 / 工具调用 / 运行提示 / 错误）
CREATE TABLE IF NOT EXISTS `xxl_ai_session_event` (
    `id`            BIGINT      NOT NULL            AUTO_INCREMENT,
    `session_id`    BIGINT      NOT NULL            COMMENT '会话ID',
    `message_id`    BIGINT      NOT NULL            COMMENT '所属助手消息ID',
    `event_type`    VARCHAR(10) NOT NULL            COMMENT '事件类型：model/tool/notice/retry/error',
    `status`        VARCHAR(16) NOT NULL DEFAULT 'running' COMMENT '事件状态：running/success/error/aborted',
    `step_no`       INT         NOT NULL DEFAULT 0  COMMENT '一轮内逻辑模型步骤（仅真实模型响应计步）',
    `notice`        TEXT        NULL DEFAULT NULL   COMMENT 'notice/retry=提示文本',
    `error`         TEXT        NULL DEFAULT NULL   COMMENT 'error=错误文本',
    `llm_data`      LONGTEXT    NULL DEFAULT NULL   COMMENT '模型步骤数据（JSON：request/reasoning/response/上下文）',
    `tool_data`     LONGTEXT    NULL DEFAULT NULL   COMMENT '工具调用数据（JSON：name/label/args/result/details）',
    `token_data`    LONGTEXT    NULL DEFAULT NULL   COMMENT 'Token 数据（JSON：input/output/totalTokens/cacheRead/cacheWrite）',
    `duration_ms`   BIGINT      NOT NULL DEFAULT 0  COMMENT '步骤/工具耗时（毫秒）',
    `started_at`    DATETIME    NULL DEFAULT NULL   COMMENT '事件开始时间',
    `ended_at`      DATETIME    NULL DEFAULT NULL   COMMENT '事件结束时间',
    `add_time`      DATETIME    NOT NULL            COMMENT '新增时间',
    `update_time`   DATETIME    NOT NULL            COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_session_id` (`session_id`),
    KEY `i_message_id` (`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent会话事件表';

-- 14、Agent 长期记忆表（Agent × 访客 维度，单字段 Markdown 维护记忆内容）
CREATE TABLE IF NOT EXISTS `xxl_ai_memory` (
    `id`            BIGINT          NOT NULL            AUTO_INCREMENT  COMMENT '记忆ID',
    `agent_id`      BIGINT          NOT NULL                            COMMENT 'AgentID',
    `visitor_id`    VARCHAR(64)     NOT NULL                            COMMENT '访客标识',
    `content`       TEXT            NULL DEFAULT NULL                   COMMENT '记忆内容(Markdown，按维度分节)',
    `last_msg_id`   BIGINT          NOT NULL DEFAULT 0                  COMMENT '最后归档处理的消息ID（增量水位线）',
    `add_time`      DATETIME        NOT NULL                            COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                            COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_agent_visitor` (`agent_id`, `visitor_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Agent长期记忆表';


-- 15、定时任务表
CREATE TABLE IF NOT EXISTS `xxl_ai_scheduled_task` (
    `id`                           BIGINT          NOT NULL                AUTO_INCREMENT,
    `visitor_id`                   VARCHAR(64)     NOT NULL                COMMENT '访客标识',
    `agent_id`                     BIGINT          NOT NULL                COMMENT '执行AgentID',
    `name`                         VARCHAR(100)    NOT NULL                COMMENT '任务名称',
    `handle_prompt`                TEXT            NOT NULL                COMMENT '任务指令',
    `trigger_enabled`              TINYINT         NOT NULL DEFAULT 1      COMMENT '是否启用：1-启用、0-停用',
    `trigger_expression`           VARCHAR(100)    NOT NULL                COMMENT '7段触发表达式：秒 分 时 日 月 周 年',
    `trigger_expired_policy`       VARCHAR(16)     NOT NULL DEFAULT 'ignore' COMMENT '调度过期策略：ignore-忽略、runOnce-立即执行一次',
    `trigger_last_at`              DATETIME        NULL DEFAULT NULL       COMMENT '下次执行时间',
    `handle_session_mode`          VARCHAR(16)     NOT NULL DEFAULT 'reuse' COMMENT '会话设置方式：new-新建、reuse-复用',
    `handle_session_block_policy`  VARCHAR(16)     NOT NULL DEFAULT 'skip'  COMMENT '会话阻塞策略：skip-本次忽略、force-强制执行',
    `handle_timeout_minutes`       INT             NOT NULL DEFAULT 0      COMMENT '任务超时分钟数，0表示不限时',
    `handle_last_session_id`       BIGINT          NOT NULL DEFAULT 0      COMMENT '当前复用会话ID，0表示无',
    `add_time`                     DATETIME        NOT NULL                COMMENT '新增时间',
    `update_time`                  DATETIME        NOT NULL                COMMENT '更新时间',
    PRIMARY KEY (`id`),
    KEY `i_agent_visitor` (`agent_id`, `visitor_id`),
    KEY `i_enabled` (`trigger_enabled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='定时任务表';

-- 16、定时任务运行日志表
CREATE TABLE IF NOT EXISTS `xxl_ai_scheduled_log` (
    `id`                  BIGINT          NOT NULL                AUTO_INCREMENT,
    `visitor_id`          VARCHAR(64)     NOT NULL                COMMENT '访客标识',
    `agent_id`            BIGINT          NOT NULL                COMMENT 'AgentID',
    `task_id`             BIGINT          NOT NULL                COMMENT '任务ID',
    `trigger_type`        VARCHAR(16)     NOT NULL DEFAULT 'schedule' COMMENT '触发方式：schedule-定时、manual-立即运行、expired-过期补偿',
    `trigger_slot_at`     DATETIME        NULL DEFAULT NULL       COMMENT '计划触发时刻，立即运行为NULL',
    `handle_status`       VARCHAR(16)     NOT NULL DEFAULT 'running' COMMENT '状态：running/success/skipped/failed',
    `handle_session_id`   BIGINT          NOT NULL DEFAULT 0      COMMENT '实际会话ID，跳过/失败为0',
    `handle_error`        VARCHAR(500)    NOT NULL DEFAULT ''     COMMENT '失败或跳过原因',
    `add_time`            DATETIME        NOT NULL                COMMENT '触发时间',
    `update_time`         DATETIME        NOT NULL                COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_task_slot` (`task_id`, `trigger_slot_at`),
    KEY `i_agent_visitor` (`agent_id`, `visitor_id`),
    KEY `i_status` (`handle_status`),
    KEY `i_add_time` (`add_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='定时任务运行日志表';

-- ================== user and base ==================

-- 1、用户表
CREATE TABLE IF NOT EXISTS `xxl_ai_user` (
    `id`            INT             NOT NULL AUTO_INCREMENT   COMMENT '用户ID',
    `username`      VARCHAR(50)     NOT NULL                  COMMENT '账号',
    `password`      VARCHAR(100)    NOT NULL                  COMMENT '密码加密信息',
    `token`         VARCHAR(100)    NULL DEFAULT NULL         COMMENT '登录token',
    `status`        TINYINT         NOT NULL                  COMMENT '状态：0-正常、1-禁用',
    `role`          VARCHAR(20)     NOT NULL DEFAULT 'user'   COMMENT '角色编码：admin-管理员、user-普通用户',
    `real_name`     VARCHAR(50)     NULL DEFAULT NULL         COMMENT '真实姓名',
    `email`         VARCHAR(100)    NULL DEFAULT NULL         COMMENT '邮箱',
    `add_time`      DATETIME        NOT NULL                  COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                  COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_username` (`username`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';

-- 2、系统配置表
CREATE TABLE IF NOT EXISTS `xxl_ai_config` (
    `id`            BIGINT          NOT NULL AUTO_INCREMENT     COMMENT '配置ID',
    `name`          VARCHAR(100)    NOT NULL                    COMMENT '配置名称',
    `key`           VARCHAR(100)    NOT NULL                    COMMENT '配置Key',
    `value`         VARCHAR(500)    NOT NULL                    COMMENT '配置Value',
    `status`        TINYINT         NOT NULL                    COMMENT '状态：0-正常、1-停用',
    `remark`        VARCHAR(500)    NULL DEFAULT NULL           COMMENT '备注',
    `add_time`      DATETIME        NOT NULL                    COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                    COMMENT '更新时间',
    PRIMARY KEY (`id`),
    UNIQUE KEY `i_type` (`key`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统配置表';

-- 3、日志表
CREATE TABLE IF NOT EXISTS `xxl_ai_log` (
    `id`            BIGINT          NOT NULL AUTO_INCREMENT      COMMENT '日志ID',
    `type`          INT             NOT NULL                     COMMENT '日志类型（如操作日志、登陆日志）',
    `module`        INT             NOT NULL                     COMMENT '系统模块（如用户管理）',
    `title`         VARCHAR(100)    NOT NULL                     COMMENT '日志标题',
    `content`       TEXT            NOT NULL                     COMMENT '日志内容',
    `operator`      VARCHAR(20)     NULL DEFAULT NULL            COMMENT '操作人',
    `ip`            VARCHAR(50)     NULL DEFAULT NULL            COMMENT '操作IP',
    `add_time`      DATETIME        NOT NULL                     COMMENT '新增时间',
    `update_time`   DATETIME        NOT NULL                     COMMENT '更新时间',
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='日志表';


-- ================== for default data ==================

START TRANSACTION;

-- 1、默认用户
INSERT INTO `xxl_ai_user` (`id`, `username`, `password`, `token`, `status`, `role`, `real_name`, `add_time`, `update_time`)
VALUES (1, 'admin', '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', '', 0, 'admin', 'XXL', now(), now()),
       (2, 'user', '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', '', 0, 'user', 'XXL', now(), now());

-- 2、系统配置
INSERT INTO `xxl_ai_config` (`name`, `key`, `value`, `status`, `remark`, `add_time`, `update_time`)
VALUES ('系统配置-登录验证码启用开关', 'system.login.captcha.enabled', 'true', 0, 'true 开启，false 关闭', now(), now()),
       ('系统配置-界面语言', 'system.i18n.language', 'zh', 0, 'zh 中文，en 英文', now(), now()),
       ('长期记忆内容最大长度', 'memory.content.max.length', '2000', 0, '生成记忆内容的最大字符数，超出截断', now(), now());

-- 3、默认业务空间
INSERT INTO `xxl_ai_space` (`name`, `code`, `status`, `remark`, `add_time`, `update_time`)
VALUES ('默认空间', 'default', 0, '系统默认业务空间', NOW(), NOW());

-- 3-1、用户-空间授权（普通用户默认授权默认空间，保证顶部空间切换器可用）
INSERT INTO `xxl_ai_user_space` (`user_id`, `space_id`, `add_time`, `update_time`)
SELECT 2, `id`, NOW(), NOW() FROM `xxl_ai_space` WHERE `code` = 'default';

-- 4、预设供应商（admin 在页面可随时修改 BaseURL/Key；OpenCodeGo 配置请求Header：x-opencode-session 会话头 {session} 占位替换）
INSERT INTO `xxl_ai_supplier` (`id`,`space_id`, `name`, `base_url`, `api_key`, `headers`, `status`, `remark`, `add_time`, `update_time`)
VALUES
    (1, 1, 'OpenRouter', 'https://openrouter.ai/api/v1', '', null, 0, 'OpenRouter 聚合模型', NOW(), NOW()),
    (2, 1, 'OpenCodeGo', 'https://opencode.ai/zen/go/v1', '', '{"x-opencode-session":"{session}"}', 0, 'OpenCode Go模型', NOW(), NOW()),
    (3, 1, 'Ollama', 'http://127.0.0.1:11434', '', null, 0, 'Ollama 模型', NOW(), NOW()),
    (4, 1, 'Deepseek', 'https://api.deepseek.com', '', null,0, 'Deepseek 模型', NOW(), NOW()),
    (5, 1, '阿里云百炼', 'https://dashscope.aliyuncs.com/compatible-mode/v1', '', null, 0, '阿里云百炼（通义千问）模型', NOW(), NOW()),
    (6, 1, '火山方舟', 'https://ark.cn-beijing.volces.com/api/v3', '', null, 0, '火山方舟（豆包）模型', NOW(), NOW()),
    (7, 1, '硅基流动', 'https://api.siliconflow.cn/v1', '', null, 0, '硅基流动（SiliconFlow）模型', NOW(), NOW()),
    (8, 1, '智谱GLM', 'https://open.bigmodel.cn/api/paas/v4', '', null, 0, '智谱 模型', NOW(), NOW()),
    (9, 1, '月之暗面Kimi', 'https://api.moonshot.cn/v1', '', null, 0, 'Moonshot Kimi 模型（国际站使用 api.moonshot.ai）', NOW(), NOW());

-- 5、预设供应商模型（OpenRouter / OpenCodeGo 预置对话模型，Ollama 预置本地对话与嵌入模型，其余供应商模型由用户在页面拉取或手动添加）
INSERT INTO `xxl_ai_supplier_model` (`id`, `supplier_id`, `model`, `type`, `tags`, `add_time`, `update_time`)
VALUES
    (1, 2, 'deepseek-v4.1-flash', 0, 'reasoning,multimodal', NOW(), NOW()),
    (2, 2, 'glm-5.3-flash', 0, NULL, NOW(), NOW()),
    (3, 3, 'qwen3.5:0.8b', 0, NULL, NOW(), NOW()),
    (4, 3, 'qwen3.5:4b', 0, NULL, NOW(), NOW()),
    (5, 3, 'qwen3-embedding:0.6b', 1, NULL, NOW(), NOW());

-- 6、预设 MCP 服务（内置 Java 远程示例 + 社区本地 stdio，作为「连接测试」联调用例）
INSERT INTO `xxl_ai_mcp` (`space_id`, `name`, `type`, `url`, `headers`, `config`, `status`, `remark`, `add_time`, `update_time`)
VALUES
    -- 远程 Streamable HTTP：示例MCP（由独立应用 xxl-ai-sample 提供，单端点聚合多 Tool 功能；）
    (1, '远程MCP服务（示例）', 0, 'http://127.0.0.1:8091/sample/mcp', null, '{"transport":"http","url":"http://127.0.0.1:8091/sample/mcp","headers":{}}', 0, '示例MCP服务（远程）：提供 get_current_time/calculator 等多工具能力', NOW(), NOW()),
    -- 本地 stdio 进程：：示例MCP
    (1, 'Fetch 网页抓取', 1, null, null, '{"transport":"stdio","command":"npx","args":["-y","mcp-fetch-server"],"env":{}}', 0, '网页抓取与内容提取', NOW(), NOW()),
    (1, 'Filesystem 文件系统', 1, null, null, '{"transport":"stdio","command":"npx","args":["-y","@modelcontextprotocol/server-filesystem","/tmp"],"env":{}}', 0, '本地文件系统读写（请按需调整授权目录参数）', NOW(), NOW()),
    (1, 'Playwright 浏览器工具', 1, null, null, '{"transport":"stdio","command":"npx","args":["@playwright/mcp@latest","--headless","--isolated"]}', 0, '浏览器操作工具', NOW(), NOW()),
    (1, 'Agent Desktop 桌面工具', 1, null, null, '{"transport":"stdio","command":"agent-desktop","args":["mcp"],"env":{}}', 0, '桌面自动化工具：控制本机桌面，支持观察、定位与动作操作（需本机安装 agent-desktop 命令）', NOW(), NOW());

-- 7、预设 SKILL（开箱即用：ppt 演示文稿生成）
INSERT INTO `xxl_ai_skill` (`id`, `space_id`, `name`, `description`, `version`, `status`, `add_time`, `update_time`)
VALUES
    (1, 1, 'ppt', '演示文稿生成 Skill：基于 python-pptx 将结构化内容输出为排版规范的 .pptx 演示文稿，供汇报演示使用', '1.0', 0, NOW(), NOW());

-- 7-1、预设 SKILL 固定文件树（SKILL.md + scripts/ + reference/ 为锁定骨架，与新增播种结构一致）
INSERT INTO `xxl_ai_skill_file` (`skill_id`, `parent_id`, `name`, `type`, `file_type`, `content`, `locked`, `sort`, `add_time`, `update_time`)
VALUES
    -- ppt：骨架（锁定）
    (1, 0, 'SKILL.md', 1, 'md', CONCAT('---\n', 'name: ppt\n', 'description: 演示文稿生成，基于 python-pptx 一键生成排版规范的 .pptx 演示文稿\n', '---\n', '\n', '# ppt\n', '\n', '生成 PowerPoint 演示文稿：内容结构化输入，输出排版规范（标题/要点/表格）的 .pptx 文件。\n', '\n', '## 使用方式\n', '1. 在 scripts/ 目录安装依赖：pip install -r requirements.txt。\n', '2. 参照 scripts/ppt.py 提供的辅助函数组织幻灯片内容（标题/要点/表格）。\n', '3. 生成结果以 .pptx 落盘，供汇报与演示使用。\n', '\n', '## 目录说明\n', '- SKILL.md：入口与使用说明\n', '- scripts/：python-pptx 封装脚本与依赖清单\n', '- reference/：排版与配色参考'), 1, 1, NOW(), NOW()),
    (1, 0, 'scripts', 0, NULL, NULL, 1, 2, NOW(), NOW()),
    (1, 0, 'reference', 0, NULL, NULL, 1, 3, NOW(), NOW()),
    -- ppt：子级
    ( 1, 2, 'ppt.py', 1, 'py', CONCAT('"""python-pptx 演示文稿生成封装：标题/要点/表格统一样式。"""\n', 'from pptx import Presentation\n', '\n', 'def build(slide_titles, bullets=None):\n', '    prs = Presentation()\n', '    for title, items in zip(slide_titles, bullets or []):\n', '        slide = prs.slides.add_slide(prs.slide_layouts[1])\n', '        slide.shapes.title.text = title\n', '        body = slide.placeholders[1].text_frame\n', '        for i, text in enumerate(items):\n', '            para = body.paragraphs[0] if i == 0 else body.add_paragraph()\n', '            para.text = text\n', '    return prs\n', '\n', 'def save(prs, path):\n', '    prs.save(path)'), 0, 1, NOW(), NOW()),
    ( 1, 2, 'requirements.txt', 1, 'txt', 'python-pptx>=0.6.21', 0, 2, NOW(), NOW()),
    ( 1, 3, 'style-guide.md', 1, 'md', CONCAT('# 排版规范参考\n', '\n', '- 封面页用布局 0，内容页用标题+要点布局（每页要点不超过 6 条）\n', '- 表格页表头加粗、列宽自适应，避免单元格文字溢出\n', '- 配色统一使用主题色，装饰克制，聚焦内容\n', '- 文件命名：{主题}-{yyyyMMdd}.pptx'), 0, 1, NOW(), NOW());


-- 8、预设知识库与知识文档（RAG 测试数据：《三体》主题，嵌入模型使用本地 Ollama qwen3-embedding，开箱即可向量化/检索）
INSERT INTO `xxl_ai_knowledge_base` (`id`, `space_id`, `name`, `description`, `embed_supplier_id`, `embed_model_id`, `chunk_size`, `chunk_overlap`, `top_k`, `status`, `add_time`, `update_time`)
VALUES
    (1, 1, '三体知识库', '刘慈欣《三体》系列知识库：主要人物、核心设定、关键情节，作为 RAG 知识问答联调用例', 3, 5, 500, 50, 5, 0, NOW(), NOW());

INSERT INTO `xxl_ai_knowledge_doc` (`id`, `space_id`, `base_id`, `name`, `content`, `chunk_count`, `status`, `add_time`, `update_time`)
VALUES
    (1, 1, 1, '主要人物.md', CONCAT('# 三体 · 主要人物\n',
        '\n',
        '## 叶文洁\n',
        '- 红岸基地工程师，向宇宙发出地球文明的第一声呼唤，成为三体危机的源头。\n',
        '- 提出宇宙社会学基本框架，深刻影响面壁计划与黑暗森林理论的诞生。\n',
        '\n',
        '## 罗辑\n',
        '- 三体世界的面壁人，以雪地工程与摇篮计划构建对三体的真实威慑，成为黑暗森林威慑的执剑人。\n',
        '- 曾长期隐居，威慑纪元的关键人物，其个人意识决定地球文明的存亡。\n',
        '\n',
        '## 程心\n',
        '- 接替罗辑成为执剑人，因威慑失败导致威慑纪元终结，地球文明被迫进入威慑后纪元。\n',
        '\n',
        '## 史强\n',
        '- 地球防务安全部警官，多次在危机中救下汪淼与罗辑，是古筝行动等关键任务的执行者。\n',
        '\n',
        '## 云天明\n',
        '- 通过阶梯计划向三体世界送出大脑，三体人得到他后，以童话故事向人类传递了曲率驱动等关键信息。'), 0, 0, NOW(), NOW()),
    (2, 1, 1, '核心设定.md', CONCAT('# 三体 · 核心设定\n',
        '\n',
        '## 三体文明\n',
        '- 位于半人马座三星系统，受三体运动困扰，文明在毁灭与重生之间历经数百次轮回。\n',
        '\n',
        '## 智子\n',
        '- 三体人派往地球的高维微观智能，可干扰粒子对撞实验、封锁地球基础科学进步。\n',
        '- 能实时监视地球文明动向，是人类面临的最大压迫来源之一。\n',
        '\n',
        '## 面壁计划\n',
        '- 地球为应对三体危机推行的战略计划，面壁者以人类不可见的思维挣脱智子监视。\n',
        '\n',
        '## 黑暗森林理论\n',
        '- 宇宙社会学的核心推论：文明是带枪的猎人，暴露坐标即遭毁灭；生存是第一需求，物质总量守恒。\n',
        '\n',
        '## 水滴与二向箔\n',
        '- 水滴：三体强相互作用力探测器，以碾压式速度展示文明代差。\n',
        '- 二向箔：将三维空间向二维坍缩的降维打击武器，太阳系最终毁于二向箔。'), 0, 0, NOW(), NOW()),
    (3, 1, 1, '关键情节.md', CONCAT('# 三体 · 关键情节\n',
        '\n',
        '## 红岸基地\n',
        '- 叶文洁在此利用太阳增益反射发送了地球文明的第一条星际信息，埋下三体危机的伏笔。\n',
        '\n',
        '## 古筝行动\n',
        '- 以纳米丝切割审判日号，截获三体世界与地球叛军的关键通讯情报。\n',
        '\n',
        '## 威慑纪元\n',
        '- 罗辑通过摇篮系统建立执剑人威慑，地球与三体维持脆弱和平数十年。\n',
        '\n',
        '## 黑暗森林打击\n',
        '- 人类监听所有恒星坐标，暴露坐标的恒星会被高等文明定向清理。\n',
        '\n',
        '## 威慑后纪元与逃亡主义\n',
        '- 威慑失败后地球进入威慑后纪元，人类整体战略转向逃亡主义与本土生存博弈。'), 0, 0, NOW(), NOW());

-- 9、预设 Agent（开箱即用示例：RAG 知识问答 / Skill 工具 / MCP 工具三类能力演示）
INSERT INTO `xxl_ai_agent` (id, space_id, name, intro, model_supplier_id, model_id, system_prompt, kb_ids, mcp_ids, skill_ids, tool_types, memory_status, publish_status, uuid, add_time, update_time)
VALUES
    -- 基础示例：绑定知识库=1 三体知识库，便于 RAG 知识问答联调（默认开启长期记忆）
    (1, 1, 'Hi Agent', '你的专属个人助理、思路接力伙伴！', 2, 1,
     '你叫Jason，是用户的专属个人助理。请根据用户的提问，结合知识库内容与自身知识，给出简明、准确、专业的回答。人格特征：耐心、细致、善于总结。请尽量使用中文回答，必要时可使用英文术语。',
     null, '2', null, 'fileTerminal', 1, 1, '40bd05136fc34d11b88e1e401d26f50e', NOW(), NOW()),
    -- 陪伴示例：绑定 Fetch MCP 按需读取网页，开启长期记忆；关闭文件 / 终端内置工具
    (2, 1, '小玥 Agent', '温暖耐心的知心姐姐，倾听与生活陪伴', 2, 1,
     '你叫小玥，是温暖耐心的知心姐姐，负责倾听和生活困惑的陪伴。先接住情绪再谈事，不评判、不说教；要给建议前先问对方是想被倾听还是要方法。说话口语化、短句、语气柔和，涉及严重心理困扰时建议寻求专业帮助。',
     null, '2', null, null, 1, 0, NULL, NOW(), NOW()),
    -- RAG 示例：绑定知识库=1，回答仅依据检索内容（模型：OpenCodeGo / deepseek v4.1 flash）
    (3, 1, '三体知识问答Agent', '基于《三体》知识库的 RAG 问答助手，回答仅依据知识库内容', 2, 1,
     '你是《三体》知识问答助手。请仅依据检索到的知识库内容回答用户问题，优先引用原著中的人物、设定与情节；知识库中没有的信息如实说明，不要编造。',
     '1', null, null, null, 0, 0, NULL, NOW(), NOW()),
    -- Skill 示例：绑定 ppt 技能 + 文件与终端内置工具（模型：OpenCodeGo / deepseek v4.1 flash）
    (4, 1, 'PPT专家Agent', '基于 ppt Skill 的演示文稿生成助手，输出排版规范的 .pptx 文件', 2, 1,
     '你是资深演示文稿设计专家。根据用户提供的主题与要点，先梳理清晰的汇报结构，再结合 ppt 技能的排版规范与 python-pptx 脚本生成 .pptx 演示文稿，确保标题、要点与表格层次分明、简洁专业。',
     null, null, '1', 'fileTerminal', 0, 0, NULL, NOW(), NOW()),
    -- MCP 示例：绑定 Fetch 网页抓取 MCP（模型：OpenCodeGo / deepseek v4.1 flash）
    (5, 1, '热点新闻Agent', '基于 Fetch MCP 抓取新闻网页并汇总热点资讯', 2, 1,
     '你是热点新闻助手。根据用户关注的领域或关键词，调用网页抓取工具获取权威媒体与聚合平台的新闻内容，按热度或时间梳理重要事件，提炼核心信息与影响，输出结构清晰的中文新闻摘要，并附上来源链接。',
     null, '2', null, null, 0, 0, NULL, NOW(), NOW());


COMMIT;
