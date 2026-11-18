import { NextResponse } from "next/server";
import { route, body, fail, rateLimit, ipOf, setting } from "@/lib/http";
import { one, q } from "@/lib/db";
import { COOKIE, audit, cookieOptions, hashPassword, makeToken } from "@/lib/auth";
export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  rateLimit("reg:" + ipOf(req), 10, 60_000);
  if ((await setting("registration", "open")) !== "open") fail(403, "Registration is closed by the admin.");
  const b = await body(req);
  const name = String(b.name || "").trim().slice(0, 80);
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  if (name.length < 2) fail(400, "Please enter your name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, "Please enter a valid email");
  if (password.length < 8) fail(400, "Password must be at least 8 characters");
  if (await one("SELECT 1 FROM users WHERE email=$1", [email])) fail(409, "This email is already registered. Try logging in.");
  const r = await one("INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id", [name, email, await hashPassword(password)]);
  await audit(r!.id, "register", email, ipOf(req));
  const tok = await makeToken({ uid: r!.id, name, email, role: "user" });
  const res = NextResponse.json({ ok: true, user: { name, email, role: "user" } });
  res.cookies.set(COOKIE, tok, cookieOptions());
  return res;
});
