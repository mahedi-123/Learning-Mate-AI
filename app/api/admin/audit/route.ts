import { route, ok, needAdmin } from "@/lib/http";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const GET = route(async () => { await needAdmin();
  return ok({ logs: await q("SELECT a.id, a.action, a.detail, a.ip, a.created_at, u.email FROM audit a LEFT JOIN users u ON u.id=a.uid ORDER BY a.id DESC LIMIT 100") }); });
