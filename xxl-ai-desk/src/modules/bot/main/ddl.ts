/*
 * Bot 建表片段。
 * @author xuxueli 2026-12-13
 */

export const BOT_DDL = `
CREATE TABLE IF NOT EXISTS desk_bot (
  id                      INTEGER PRIMARY KEY,
  name                    TEXT NOT NULL DEFAULT '',
  instruction             TEXT NOT NULL DEFAULT '',
  memory                  TEXT NOT NULL DEFAULT '',
  memory_last_message_id  INTEGER NOT NULL DEFAULT 0,
  memory_config_json      TEXT NOT NULL DEFAULT '',
  inspection_interval_seconds INTEGER NOT NULL DEFAULT 30, -- 任务巡检间隔（秒）
  provider_id             INTEGER NOT NULL DEFAULT 0,
  model_id                TEXT NOT NULL DEFAULT '',
  reasoning_level         TEXT NOT NULL DEFAULT 'default',
  project_bindings_json   TEXT NOT NULL DEFAULT '[]',
  enabled                 INTEGER NOT NULL DEFAULT 1,
  add_time                TEXT NOT NULL DEFAULT '',
  update_time             TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS desk_bot_message (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  role        TEXT NOT NULL DEFAULT 'bot',
  status      TEXT NOT NULL DEFAULT 'success',
  content     TEXT NOT NULL DEFAULT '',
  error       TEXT NOT NULL DEFAULT '',
  event_json  TEXT NOT NULL DEFAULT '[]', -- 操作事件（对话回复 / 任务同步）
  add_time    TEXT NOT NULL DEFAULT '',
  update_time TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS desk_bot_task (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT NOT NULL DEFAULT '',
  goal            TEXT NOT NULL DEFAULT '',
  acceptance      TEXT NOT NULL DEFAULT '',
  plan_json       TEXT NOT NULL DEFAULT '[]',
  progress_json   TEXT NOT NULL DEFAULT '[]',
  progress_fail_count INTEGER NOT NULL DEFAULT 0, -- 连续处理失败次数
  replan_count    INTEGER NOT NULL DEFAULT 0,     -- 连续重规划次数
  status          TEXT NOT NULL DEFAULT 'pending',
  timeout_minutes INTEGER NOT NULL DEFAULT 0,
  started_at      TEXT NOT NULL DEFAULT '',
  ended_at        TEXT NOT NULL DEFAULT '',
  add_time        TEXT NOT NULL DEFAULT '',
  update_time     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS i_desk_bot_task_status ON desk_bot_task (status);
`
