// Fast edge gate: only checks the signed cookie + role. (Ban checks happen again inside the API routes.)
import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

const PUBLIC_API = ["/api/auth/login", "/api/auth/register", "/api/auth/logout", "/api/auth/me", "/api/health"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const secret = process.env.AUTH_SECRET;
  let role: string | null = null;
  const tok = req.cookies.get("lm_session")?.value;
  if (tok && secret) {
    try { role = (await jwtVerify(tok, new TextEncoder().encode(secret))).payload.role as string; } catch { role = null; }
  } else if (tok && !secret) role = "unknown";   // dev without AUTH_SECRET: route handlers verify with the generated key

  const isApi = pathname.startsWith("/api/");
  if (isApi) {
    if (PUBLIC_API.includes(pathname)) return NextResponse.next();
    if (!role) return NextResponse.json({ error: "Please log in" }, { status: 401 });
    if (pathname.startsWith("/api/admin") && role !== "admin" && role !== "unknown")
      return NextResponse.json({ error: "Admins only" }, { status: 403 });
    return NextResponse.next();
  }
  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    if (!role) return NextResponse.redirect(new URL("/admin/login", req.url));
    if (role !== "admin" && role !== "unknown") return NextResponse.redirect(new URL("/app", req.url));
  }
  if (pathname.startsWith("/app") && !role) return NextResponse.redirect(new URL("/login?next=" + encodeURIComponent(pathname), req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/admin/:path*", "/api/:path*"] };
