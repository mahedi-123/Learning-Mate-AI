// Authentication: bcrypt password hashes + signed JWT in an httpOnly cookie. Roles: "user" | "admin".
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { one, q } from "./db";

export const COOKIE = "lm_session";
export type Session = { uid: number; name: string; email: string; role: "user" | "admin" };

let _secret: Uint8Array | null = null;
export function secretKey(): Uint8Array {
  if (_secret) return _secret;
  let s = process.env.AUTH_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
    const f = path.join(process.cwd(), ".data", "secret.key");           // dev only: generated once, git-ignored
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomUUID() + crypto.randomUUID());
    s = fs.readFileSync(f, "utf8");
  }
  return (_secret = new TextEncoder().encode(s));
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

export async function makeToken(u: Session) {
  return new SignJWT({ ...u }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(secretKey());
}

export function cookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86400 };
}

const banCache = new Map<number, { ok: boolean; t: number }>();

/** Current user from the cookie (re-checks the DB every 30 s so a ban / role change applies quickly). */
export async function getSession(): Promise<Session | null> {
  const tok = (await cookies()).get(COOKIE)?.value;
  if (!tok) return null;
  try {
    const { payload } = await jwtVerify(tok, secretKey());
    const uid = Number(payload.uid);
    const hit = banCache.get(uid);
    let role = payload.role as any;
    if (!hit || Date.now() - hit.t > 30000) {
      const r = await one("SELECT status, role, name FROM users WHERE id=$1", [uid]);
      banCache.set(uid, { ok: !!r && r.status === "active", t: Date.now() });
      if (!r || r.status !== "active") return null;
      role = r.role;
    } else if (!hit.ok) return null;
    return { uid, name: String(payload.name), email: String(payload.email), role };
  } catch { return null; }
}
export const forgetUser = (uid: number) => banCache.delete(uid);

export async function audit(uid: number | null, action: string, detail = "", ip = "") {
  try { await q("INSERT INTO audit(uid,action,detail,ip) VALUES($1,$2,$3,$4)", [uid, action, detail.slice(0, 400), ip]); } catch {}
}
