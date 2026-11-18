import { route, ok } from "@/lib/http";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const GET = route(async () => { await q("SELECT 1"); return ok({ ok: true, time: new Date().toISOString() }); });
