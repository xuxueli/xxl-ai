/*
 * 会话、消息与执行事件表建表片段。
 * @author xuxueli 2026-12-05
 */

export const CHAT_DDL = `
CREATE TABLE IF NOT EXISTS desk_session (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT NOT NULL DEFAULT '',
  project_id    INTEGER NOT NULL DEFAULT 0,
  agent_id      INTEGER NOT NULL DEFAULT 0,
  provider_id   INTEGER NOT NULL DEFAULT 0,
  model_id      TEXT NOT NULL DEFAULT '',
  reasoning_level TEXT NOT NULL DEFAULT 'default',
  resource_permission TEXT NOT NULL DEFAULT 'workspace-write',
  trigger_type    TEXT NOT NULL DEFAULT 'manual',
  schedule_task_id INTEGER NOT NULL DEFAULT 0,
  collaboration_mode  TEXT NOT NULL DEFAULT 'ask-user',
  run_mode            TEXT NOT NULL DEFAULT 'chat',
  status          TEXT NOT NULL DEFAULT 'idle',
  summary       TEXT NOT NULL DEFAULT '',
  summary_last_message_id INTEGER NOT NULL DEFAULT 0,
  summary_update_time     TEXT NOT NULL DEFAULT '',
  metrics_json  TEXT NOT NULL DEFAULT '{}',
  context_json  TEXT NOT NULL DEFAULT '{}',
  add_time      TEXT NOT NULL DEFAULT '',
  update_time   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS i_desk_session_project ON desk_session (project_id);
CREATE INDEX IF NOT EXISTS i_desk_session_agent ON desk_session (agent_id);
CREATE INDEX IF NOT EXISTS i_desk_session_schedule_task ON desk_session (schedule_task_id);

CREATE TABLE IF NOT EXISTS desk_message (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  parent_message_id INTEGER NOT NULL DEFAULT 0,
  role       TEXT NOT NULL DEFAULT '',
  source     TEXT,
  visible    INTEGER NOT NULL DEFAULT 1,
  status     TEXT NOT NULL DEFAULT '',
  content    TEXT NOT NULL DEFAULT '',
  attachments_json TEXT NOT NULL DEFAULT '[]',
  error      TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT '',
  ended_at   TEXT NOT NULL DEFAULT '',
  add_time   TEXT NOT NULL DEFAULT '',
  update_time TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS i_desk_message_session ON desk_message (session_id, id);
CREATE INDEX IF NOT EXISTS i_desk_message_parent ON desk_message (parent_message_id);

CREATE TABLE IF NOT EXISTS desk_message_event (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id    INTEGER NOT NULL,
  message_id    INTEGER NOT NULL,
  event_type    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'running',
  step_no       INTEGER NOT NULL DEFAULT 0,
  llm_data      TEXT NOT NULL DEFAULT '{}',
  tool_data     TEXT NOT NULL DEFAULT '{}',
  token_data    TEXT NOT NULL DEFAULT '{}',
  notice        TEXT NOT NULL DEFAULT '',
  error         TEXT NOT NULL DEFAULT '',
  duration_ms   INTEGER NOT NULL DEFAULT 0,
  started_at    TEXT NOT NULL DEFAULT '',
  ended_at      TEXT NOT NULL DEFAULT '',
  add_time      TEXT NOT NULL DEFAULT '',
  update_time   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS i_desk_event_session ON desk_message_event (session_id, id);
CREATE INDEX IF NOT EXISTS i_desk_event_message ON desk_message_event (message_id, id);
CREATE INDEX IF NOT EXISTS i_desk_event_type ON desk_message_event (session_id, event_type, id);
CREATE INDEX IF NOT EXISTS i_desk_event_step ON desk_message_event (session_id, message_id, step_no, event_type);
CREATE UNIQUE INDEX IF NOT EXISTS u_desk_event_model_step_success
ON desk_message_event (session_id, message_id, step_no)
WHERE event_type = 'model' AND status = 'success';
`
