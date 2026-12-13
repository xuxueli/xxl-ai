/*
 * 知识库表建表片段：知识库、文档与向量分块。
 * @author xuxueli 2026-12-13
 */

export const KNOWLEDGE_DDL = `
CREATE TABLE IF NOT EXISTS desk_knowledge_base (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT NOT NULL DEFAULT '',
  description       TEXT NOT NULL DEFAULT '',
  embed_provider_id INTEGER NOT NULL DEFAULT 0,
  embed_model_id    TEXT NOT NULL DEFAULT '',
  chunk_size        INTEGER NOT NULL DEFAULT 500,
  chunk_overlap     INTEGER NOT NULL DEFAULT 50,
  top_k             INTEGER NOT NULL DEFAULT 5,
  add_time          TEXT NOT NULL DEFAULT '',
  update_time       TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS desk_knowledge_doc (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  base_id     INTEGER NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  content     TEXT NOT NULL DEFAULT '',
  file_type   TEXT NOT NULL DEFAULT '',
  chunk_count INTEGER NOT NULL DEFAULT 0,
  status      INTEGER NOT NULL DEFAULT 0,
  add_time    TEXT NOT NULL DEFAULT '',
  update_time TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS i_desk_knowledge_doc_base ON desk_knowledge_doc (base_id);

CREATE TABLE IF NOT EXISTS desk_knowledge_chunk (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  base_id       INTEGER NOT NULL,
  doc_id        INTEGER NOT NULL,
  chunk_index   INTEGER NOT NULL DEFAULT 0,
  content       TEXT NOT NULL DEFAULT '',
  embedding     BLOB NOT NULL,
  embedding_dim INTEGER NOT NULL DEFAULT 0,
  add_time      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS i_desk_knowledge_chunk_base ON desk_knowledge_chunk (base_id);
CREATE INDEX IF NOT EXISTS i_desk_knowledge_chunk_doc ON desk_knowledge_chunk (doc_id);
`
