// Small helpers shared by every API route: JSON replies, auth guards, rate limits, per-user daily AI limit.
import { NextResponse } from "next/server";
import { getSession, type Session } from "./auth";
import { one, q } from "./db";

export class HttpError extends Error { constructor(public status: number, msg: string, public extra?: any) { super(msg); } }
export const fail = (status: number, msg: string, extra?: any) => { throw new HttpError(status, msg, extra); };
export const ok = (data: any, init?: ResponseInit) => NextResponse.json(data, init);

/** Wrap a route: converts thrown HttpError / unexpected errors into clean JSON (no stack traces to the client). */
export function route(fn: (req: Request, ctx: any) => Promise<Response | any>) {
  return async (req: Request, ctx: any) => {
    try {
      const r = await fn(req, ctx);
      return r instanceof Response ? r : NextResponse.json(r);
    } catch (e: any) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message, ...(e.extra || {}) }, { status: e.status });
      console.error("[api]", req.method, new URL(req.url).pathname, e?.message || e);
      const msg = process.env.NODE_ENV === "production" ? "Something went wrong. Please try again." : String(e?.message || e);
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  };
}

export async function needUser(): Promise<Session> {
  const s = await getSession();
  if (!s) fail(401, "Please log in");
  return s!;
}
export async function needAdmin(): Promise<Session> {
  const s = await needUser();
  if (s.role !== "admin") fail(403, "Admins only");
  return s;
}

export async function body<T = any>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { return fail(400, "Invalid JSON body"); }
}

export const ipOf = (req: Request) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";

// ---- in-memory sliding-window rate limit (per process; fine for a single Render instance)
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const a = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (a.length >= max) fail(429, "Too many attempts. Please wait a minute and try again.");
  a.push(now); hits.set(key, a);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
}

// ---- settings (admin-editable) + daily AI limit
export async function setting(key: string, def: string): Promise<string> {
  const r = await one("SELECT value FROM settings WHERE key=$1", [key]);
  return r ? r.value : def;
}
export async function setSetting(key: string, value: string) {
  await q("INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2", [key, value]);
}
const today = () => new Date().toISOString().slice(0, 10);

/** Count one AI request for this user; admins are exempt. Throws 429 when the daily limit is used up. */
export async function charge(s: Session, cost = 1) {
  if (s.role === "admin") return;
  const limit = parseInt(await setting("daily_limit", process.env.DAILY_LIMIT || "100"), 10);
  const r = await one("SELECT n FROM usage WHERE uid=$1 AND day=$2", [s.uid, today()]);
  if ((r?.n || 0) + cost > limit) fail(429, `Daily AI limit reached (${limit}). It resets tomorrow.`, { limit });
  await q("INSERT INTO usage(uid,day,n) VALUES($1,$2,$3) ON CONFLICT (uid,day) DO UPDATE SET n = usage.n + $3", [s.uid, today(), cost]);
}
export async function usageToday(uid: number) {
  const limit = parseInt(await setting("daily_limit", process.env.DAILY_LIMIT || "100"), 10);
  const r = await one("SELECT n FROM usage WHERE uid=$1 AND day=$2", [uid, today()]);
  return { used: r?.n || 0, limit };
}
