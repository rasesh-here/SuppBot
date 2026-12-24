import crypto from "crypto";
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let db = null;
let currentPath = null;
let forcedPath = null;

function resolveDbPath() {
  const setting = process.env.ANALYTICS_DB_PATH || "data/suppbot.db";
  return setting === ":memory:" ? ":memory:" : path.resolve(__dirname, setting);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  name TEXT,
  origins TEXT,
  config TEXT,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  page_url TEXT,
  lang TEXT,
  ip_hash TEXT,
  handoff INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_conversations_site ON conversations(site_id, started_at);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  site_id TEXT NOT NULL,
  asked_at INTEGER NOT NULL,
  text_redacted TEXT,
  answer_redacted TEXT,
  topic_id TEXT,
  top_score REAL,
  confidence REAL,
  answered INTEGER DEFAULT 0,
  citations INTEGER DEFAULT 0,
  miss_reason TEXT,
  latency_ms INTEGER,
  tokens_in INTEGER,
  tokens_out INTEGER,
  model TEXT,
  provider TEXT
);
CREATE INDEX IF NOT EXISTS idx_questions_site ON questions(site_id, asked_at);
CREATE INDEX IF NOT EXISTS idx_questions_miss ON questions(site_id, miss_reason);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  value INTEGER NOT NULL,
  comment TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_site ON feedback(site_id, at);

CREATE TABLE IF NOT EXISTS retrievals (
  site_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  chunk_id INTEGER,
  rank INTEGER,
  score REAL
);
CREATE INDEX IF NOT EXISTS idx_retrievals_question ON retrievals(question_id);

CREATE TABLE IF NOT EXISTS gaps (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  keywords TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  first_seen INTEGER,
  last_seen INTEGER,
  count INTEGER DEFAULT 0,
  fixed_at INTEGER,
  verify_at INTEGER,
  suggested_location TEXT
);
CREATE INDEX IF NOT EXISTS idx_gaps_site ON gaps(site_id, status);

CREATE TABLE IF NOT EXISTS handoffs (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  conversation_id TEXT,
  channel TEXT,
  reason TEXT,
  summary TEXT,
  contact TEXT,
  at INTEGER NOT NULL,
  status TEXT DEFAULT 'new'
);
CREATE INDEX IF NOT EXISTS idx_handoffs_site ON handoffs(site_id, at);

CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL,
  source TEXT NOT NULL,
  source_url TEXT,
  heading_path TEXT,
  anchor TEXT,
  text TEXT NOT NULL,
  hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_chunks_site ON chunks(site_id, source);

CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
  heading,
  text,
  tokenize='porter unicode61'
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT,
  type TEXT NOT NULL,
  payload TEXT,
  at INTEGER NOT NULL,
  delivered INTEGER DEFAULT 0,
  attempts INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(type, at);

CREATE TABLE IF NOT EXISTS usage_daily (
  site_id TEXT NOT NULL,
  day TEXT NOT NULL,
  questions INTEGER DEFAULT 0,
  tokens_in INTEGER DEFAULT 0,
  tokens_out INTEGER DEFAULT 0,
  PRIMARY KEY (site_id, day)
);

CREATE TABLE IF NOT EXISTS docs (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  source_mode TEXT NOT NULL DEFAULT 'in-app',
  source_path TEXT,
  source_url TEXT,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  commit_sha TEXT,
  updated_at INTEGER NOT NULL,
  UNIQUE(site_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_docs_site ON docs(site_id, updated_at);
`;

export function getDb(dbPath = null) {
  const raw = dbPath || forcedPath || resolveDbPath();
  const target = raw === ":memory:" ? raw : path.resolve(raw);
  if (target !== ":memory:") {
    fs.mkdirSync(path.dirname(target), { recursive: true });
  }
  if (db && currentPath === target) return db;
  if (db) {
    try {
      db.close();
    } catch {
      // Ignore close failures while switching databases (tests reload config).
    }
  }
  db = new DatabaseSync(target);
  currentPath = target;
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);

  // Small forward migration for databases created by early v2 builds.
  const questionColumns = db.prepare("PRAGMA table_info(questions)").all();
  if (!questionColumns.some((column) => column.name === "answer_redacted")) {
    db.exec("ALTER TABLE questions ADD COLUMN answer_redacted TEXT");
  }

  // Migrate the FTS tokenizer from v2.0-alpha (unicode61) to porter+unicode61.
  // Porter fixes plan/plans and sync/syncing without giving up non-English text.
  const fts = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'chunks_fts'")
    .get();
  if (fts?.sql && !String(fts.sql).includes("porter")) {
    db.exec("DROP TABLE IF EXISTS chunks_fts");
    db.exec("CREATE VIRTUAL TABLE chunks_fts USING fts5(heading, text, tokenize='porter unicode61')");
    db.exec("INSERT INTO chunks_fts(rowid, heading, text) SELECT id, heading_path, text FROM chunks");
  }

  db.prepare("INSERT OR IGNORE INTO meta(key, value) VALUES (?, ?)").run("schema_version", "2");

  // Backfill aggregate usage for questions logged before the usage table
  // existed. INSERT OR IGNORE makes this safe to run on every boot.
  db.exec(
    `INSERT OR IGNORE INTO usage_daily(site_id, day, questions, tokens_in, tokens_out)
     SELECT site_id, date(asked_at / 1000, 'unixepoch'), COUNT(*),
            COALESCE(SUM(tokens_in), 0), COALESCE(SUM(tokens_out), 0)
     FROM questions GROUP BY site_id, date(asked_at / 1000, 'unixepoch')`
  );
  return db;
}

function closeDb() {
  if (!db) return;
  try {
    db.close();
  } finally {
    db = null;
    currentPath = null;
  }
}

export function resetDbForTests(dbPath = ":memory:") {
  closeDb();
  forcedPath = dbPath;
  return getDb(dbPath);
}

export function allToObjects(rows) {
  return rows.map((row) => ({ ...row }));
}

export function transaction(fn) {
  const database = getDb();
  database.exec("BEGIN");
  try {
    const result = fn(database);
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function readStoredSites() {
  const rows = getDb()
    .prepare("SELECT id, name, origins, config, created_at FROM sites ORDER BY created_at ASC, id ASC")
    .all();
  return rows.map((row) => {
    let origins = [];
    let extra = {};
    try {
      origins = row.origins ? JSON.parse(row.origins) : [];
    } catch {
      origins = [];
    }
    try {
      extra = row.config ? JSON.parse(row.config) : {};
    } catch {
      extra = {};
    }
    return {
      ...extra,
      id: row.id,
      name: row.name || extra.name || row.id,
      origins: Array.isArray(origins) ? origins : [],
      createdAt: row.created_at || Date.now(),
    };
  });
}

export function upsertStoredSite(site) {
  const { id, name, origins = [], createdAt, ...rest } = site;
  getDb()
    .prepare(
      `INSERT INTO sites(id, name, origins, config, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         origins = excluded.origins,
         config = excluded.config`
    )
    .run(id, name, JSON.stringify(origins), JSON.stringify(rest), createdAt || Date.now());
}

export function deleteStoredSite(siteId) {
  const result = getDb().prepare("DELETE FROM sites WHERE id = ?").run(siteId);
  return result.changes > 0;
}

export function readAppSettings() {
  const row = getDb().prepare("SELECT value FROM meta WHERE key = ?").get("app_settings");
  if (!row?.value) return {};
  try {
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Read a generated server-side secret from SQLite, creating it once if absent.
 * Used when an environment secret is not provided so defaults are never
 * predictable values baked into the source.
 */
export function getOrCreateMetaSecret(name) {
  const key = `server_secret:${name}`;
  const db = getDb();
  const existing = db.prepare("SELECT value FROM meta WHERE key = ?").get(key);
  if (existing?.value) return existing.value;
  const value = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT OR IGNORE INTO meta(key, value) VALUES (?, ?)").run(key, value);
  return db.prepare("SELECT value FROM meta WHERE key = ?").get(key)?.value || value;
}
