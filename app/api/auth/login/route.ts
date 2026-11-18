import { NextResponse } from "next/server";
import { route, body, fail, rateLimit, ipOf } from "@/lib/http";
import { one, q } from "@/lib/db";
import { COOKIE, audit, checkPassword, cookieOptions, makeToken } from "@/lib/auth";
export const dynamic = "force-dynamic";

// body: { email, password, admin?: true }  -> admin:true is used by /admin/login and only accepts role=admin
export const POST = route(async (req) => {
  const b = await body(req);
  const email = String(b.email || "").trim().toLowerCase();
  rateLimit(`login:${ipOf(req)}:${email}`, 6, 60_000);
  const u = await one("SELECT id,name,email,password_hash,role,status FROM users WHERE email=$1", [email]);
  // same message for "no such user" and "wrong password" -> no account enumeration
  if (!u || !(await checkPassword(String(b.password || ""), u.password_hash))) {
    await audit(u?.id ?? null, "login_failed", email, ipOf(req));
    fail(401, "Wrong email or password");
  }
  if (u.status !== "active") fail(403, "This account has been disabled. Contact the admin.");
  if (b.admin && u.role !== "admin") { await audit(u.id, "admin_login_denied", email, ipOf(req)); fail(403, "This account is not an admin."); }
  await q("UPDATE users SET last_login=now() WHERE id=$1", [u.id]);
  await audit(u.id, b.admin ? "admin_login" : "login", email, ipOf(req));
  const tok = await makeToken({ uid: u.id, name: u.name, email: u.email, role: u.role });
  const res = NextResponse.json({ ok: true, user: { name: u.name, email: u.email, role: u.role } });
  res.cookies.set(COOKIE, tok, cookieOptions());
  return res;
});
