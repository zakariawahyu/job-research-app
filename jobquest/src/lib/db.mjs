// jobquest/src/lib/db.mjs — tiny dual-driver data layer.
//
// Two backends behind one promise API (`query`, `exec`, `txn`):
//   * no DATABASE_URL -> bundled SQLite via node:sqlite (zero-setup local dev)
//   * DATABASE_URL    -> Postgres via `pg` (Neon/Supabase free tier on Vercel)
//
// SQL is written once with `?` placeholders; the pg driver rewrites them to
// $n. Types stay in the TEXT/INTEGER/REAL/BIGINT intersection so the same
// schema DDL runs on both. JSON columns are TEXT by choice (portable).

import path from "node:path";
import fs from "node:fs";

const hasPgUrl = () => Boolean(process.env.DATABASE_URL);

let sqlitePromise = null;
let pgPromise = null;

function sqlite() {
  if (!sqlitePromise) {
    sqlitePromise = (async () => {
      const { DatabaseSync } = await import("node:sqlite");
      const file =
        process.env.SQLITE_PATH ||
        path.join(process.cwd(), ".data", "jobquest.db");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const db = new DatabaseSync(file);
      db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
      return db;
    })();
  }
  return sqlitePromise;
}

function pg() {
  if (!pgPromise) {
    pgPromise = (async () => {
      const { default: Pool } = await import("pg");
      return new Pool({
        connectionString: process.env.DATABASE_URL,
        max: 3,
        ssl: /sslmode=require/.test(process.env.DATABASE_URL || "") ? { rejectUnauthorized: false } : undefined,
      });
    })();
  }
  return pgPromise;
}

/** Rewrite `?` placeholders to $1..$n for pg (skips ? inside string literals). */
function toPgParams(sql) {
  let out = "";
  let n = 0;
  let inStr = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'") inStr = !inStr;
    if (c === "?" && !inStr) out += "$" + ++n;
    else out += c;
  }
  return out;
}

export async function exec(sql, params = []) {
  if (hasPgUrl()) {
    const pool = await pg();
    await pool.query(toPgParams(sql), params);
    return;
  }
  const db = await sqlite();
  db.prepare(sql).run(...params);
}

export async function query(sql, params = []) {
  if (hasPgUrl()) {
    const pool = await pg();
    const res = await pool.query(toPgParams(sql), params);
    return res.rows.map((r) => ({ ...r }));
  }
  const db = await sqlite();
  // node:sqlite rows are null-prototype; RSC serialization requires plain objects.
  return db.prepare(sql).all(...params).map((r) => ({ ...r }));
}
export async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows.length ? rows[0] : null;
}

/** INSERT ... RETURNING id for both dialects (sqlite has no RETURNING pre-355? it does; but keep helper). */
export async function insertReturningId(table, cols, vals, idCol = "id") {
  if (hasPgUrl()) {
    const pool = await pg();
    const placeholders = cols.map((_, i) => "$" + (i + 1)).join(", ");
    const res = await pool.query(
      `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders}) RETURNING ${idCol}`,
      vals,
    );
    return res.rows[0][idCol];
  }
  const db = await sqlite();
  const res = db
    .prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
    .run(...vals);
  return Number(res.lastInsertRowid);
}

const DDL_SQLITE = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  pass_hash TEXT NOT NULL,
  api_key TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY,
  profile TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crawl_state (
  user_id INTEGER PRIMARY KEY,
  interval_minutes INTEGER NOT NULL DEFAULT 720,
  rotation INTEGER NOT NULL DEFAULT 0,
  last_crawl_at TEXT NOT NULL DEFAULT '',
  next_crawl_at TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS crawl_runs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'running',
  platforms TEXT NOT NULL DEFAULT '',
  cards_added INTEGER NOT NULL DEFAULT 0,
  cards_seen INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_runs_user ON crawl_runs (user_id, started_at);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  rank INTEGER NOT NULL DEFAULT 0,
  listing_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  seniority TEXT NOT NULL DEFAULT '',
  salary_min REAL,
  salary_max REAL,
  salary_text TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT '',
  posted_age_days INTEGER,
  also_on TEXT NOT NULL DEFAULT '',
  dupe_cards INTEGER NOT NULL DEFAULT 1,
  score INTEGER NOT NULL DEFAULT 0,
  role_score INTEGER NOT NULL DEFAULT 0,
  location_score INTEGER NOT NULL DEFAULT 0,
  level_score INTEGER NOT NULL DEFAULT 0,
  salary_score INTEGER NOT NULL DEFAULT 0,
  freshness_score INTEGER NOT NULL DEFAULT 0,
  industry_score INTEGER NOT NULL DEFAULT 0,
  score_reasons TEXT NOT NULL DEFAULT '',
  auto_reason TEXT NOT NULL DEFAULT '',
  apply_url TEXT NOT NULL,
  card_json TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  user_status TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  UNIQUE (user_id, key)
);
CREATE INDEX IF NOT EXISTS idx_listings_user_score ON listings (user_id, score);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings (user_id, status);
`;

const DDL_PG = `
CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  pass_hash TEXT NOT NULL,
  api_key TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id BIGINT PRIMARY KEY,
  profile TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crawl_state (
  user_id BIGINT PRIMARY KEY,
  interval_minutes BIGINT NOT NULL DEFAULT 720,
  rotation BIGINT NOT NULL DEFAULT 0,
  last_crawl_at TEXT NOT NULL DEFAULT '',
  next_crawl_at TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS crawl_runs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'running',
  platforms TEXT NOT NULL DEFAULT '',
  cards_added BIGINT NOT NULL DEFAULT 0,
  cards_seen BIGINT NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_runs_user ON crawl_runs (user_id, started_at);
CREATE TABLE IF NOT EXISTS listings (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  key TEXT NOT NULL,
  rank BIGINT NOT NULL DEFAULT 0,
  listing_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  seniority TEXT NOT NULL DEFAULT '',
  salary_min DOUBLE PRECISION,
  salary_max DOUBLE PRECISION,
  salary_text TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT '',
  posted_age_days BIGINT,
  also_on TEXT NOT NULL DEFAULT '',
  dupe_cards BIGINT NOT NULL DEFAULT 1,
  score BIGINT NOT NULL DEFAULT 0,
  role_score BIGINT NOT NULL DEFAULT 0,
  location_score BIGINT NOT NULL DEFAULT 0,
  level_score BIGINT NOT NULL DEFAULT 0,
  salary_score BIGINT NOT NULL DEFAULT 0,
  freshness_score BIGINT NOT NULL DEFAULT 0,
  industry_score BIGINT NOT NULL DEFAULT 0,
  score_reasons TEXT NOT NULL DEFAULT '',
  auto_reason TEXT NOT NULL DEFAULT '',
  apply_url TEXT NOT NULL,
  card_json TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  user_status TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  UNIQUE (user_id, key)
);
CREATE INDEX IF NOT EXISTS idx_listings_user_score ON listings (user_id, score);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings (user_id, status);
`;

let migrated = false;
export async function migrate() {
  if (migrated) return;
  migrated = true;
  if (hasPgUrl()) {
    const pool = await pg();
    for (const stmt of DDL_PG.split(";").map((s) => s.trim()).filter(Boolean)) {
      await pool.query(stmt);
    }
  } else {
    const db = await sqlite();
    db.exec(DDL_SQLITE);
  }
}
