// Database layer. Production: PostgreSQL via DATABASE_URL (pg). Local dev / tests: embedded Postgres (PGlite),
// so teammates can run the project with ZERO setup. The same SQL runs on both.
import fs from "node:fs";
import path from "node:path";

type Row = Record<string, any>;
type Driver = { query: (sql: string, params?: any[]) => Promise<Row[]>; exec: (sql: string) => Promise<void> };

const G = globalThis as any;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_login TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, duration REAL, source TEXT, lang TEXT, emb_id TEXT, dim INT,
  added_by INT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS chunks (
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE, idx INT NOT NULL,
  start REAL NOT NULL, stop REAL NOT NULL, text TEXT NOT NULL, segs TEXT, emb TEXT,
  PRIMARY KEY (video_id, idx)
);
CREATE TABLE IF NOT EXISTS cache (kind TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (kind, key));
CREATE TABLE IF NOT EXISTS exams (id TEXT PRIMARY KEY, uid INT NOT NULL, body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS events (id SERIAL PRIMARY KEY, uid INT NOT NULL, kind TEXT NOT NULL, video_id TEXT,
  topic TEXT, score REAL, total REAL, secs REAL, ts TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS events_uid ON events(uid, ts);
CREATE TABLE IF NOT EXISTS notes (uid INT NOT NULL, video_id TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (uid, video_id));
CREATE TABLE IF NOT EXISTS history (id SERIAL PRIMARY KEY, uid INT NOT NULL, video_id TEXT, question TEXT NOT NULL,
  found BOOLEAN, verified TEXT, ms INT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS history_uid ON history(uid, created_at);
CREATE TABLE IF NOT EXISTS usage (uid INT NOT NULL, day TEXT NOT NULL, n INT NOT NULL DEFAULT 0, PRIMARY KEY (uid, day));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id SERIAL PRIMARY KEY, uid INT, action TEXT NOT NULL, detail TEXT, ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS audit_time ON audit(created_at);
`;

async function open(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const needSsl = process.env.PGSSL === "1" || /\.render\.com|neon\.tech|supabase\./.test(url);
    const pool = new Pool({ connectionString: url, max: 8, ssl: needSsl ? { rejectUnauthorized: false } : undefined });
    return {
      query: async (sql, params) => (await pool.query(sql, params)).rows,
      exec: async (sql) => { await pool.query(sql); },
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR || path.join(process.cwd(), ".data", "pg");
  if (dir !== "memory://") fs.mkdirSync(path.dirname(dir), { recursive: true });
  const pg = new PGlite(dir === "memory://" ? undefined : dir);
  await pg.waitReady;
  return {
    query: async (sql, params) => (await pg.query(sql, params as any[])).rows as Row[],
    exec: async (sql) => { await pg.exec(sql); },
  };
}

/** Lazy singleton (survives hot reload). The schema is created once, then the admin + sample lectures are seeded. */
export async function db(): Promise<Driver> {
  if (!G.__lm_db) {
    G.__lm_db = (async () => {
      const d = await open();
      await d.exec(SCHEMA);
      return d;
    })();
  }
  const d = await G.__lm_db;
  if (!G.__lm_ready) {
    G.__lm_ready = (async () => {
      const { seedAll } = await import("./seed");
      await seedAll(d);
    })().catch((e) => { G.__lm_ready = null; console.error("seed failed", e); });
  }
  await G.__lm_ready;
  return d;
}

export async function q(sql: string, params: any[] = []): Promise<Row[]> {
  return (await db()).query(sql, params);
}
export async function one(sql: string, params: any[] = []): Promise<Row | null> {
  return (await q(sql, params))[0] ?? null;
}
