/*
 * 长期记忆表建表片段。
 * @author xuxueli 2026-12-05
 */

export const MEMORY_DDL = `
CREATE TABLE IF NOT EXISTS desk_memory (
  project_id        INTEGER PRIMARY KEY,
  content           TEXT NOT NULL DEFAULT '',
  last_message_time TEXT NOT NULL DEFAULT '',
  update_time       TEXT NOT NULL DEFAULT ''
);
`
