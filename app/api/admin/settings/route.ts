import { route, ok, body, fail, needAdmin, setting, setSetting } from "@/lib/http";
import { audit } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const GET = route(async () => { await needAdmin();
  return ok({ daily_limit: +(await setting("daily_limit", process.env.DAILY_LIMIT || "100")), registration: await setting("registration", "open") }); });
export const PUT = route(async (req) => {
  const a = await needAdmin(); const b = await body(req);
  if (b.daily_limit != null) { const n = Math.round(+b.daily_limit); if (!(n >= 1 && n <= 10000)) fail(400, "Daily limit must be 1-10000"); await setSetting("daily_limit", String(n)); }
  if (b.registration != null) { if (!["open", "closed"].includes(b.registration)) fail(400, "Invalid value"); await setSetting("registration", b.registration); }
  await audit(a.uid, "settings", JSON.stringify(b)); return ok({ ok: true });
});
