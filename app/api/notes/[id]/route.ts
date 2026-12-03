import { route, ok, body, needUser } from "@/lib/http";
import { one, q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const GET = route(async (_r, { params }) => { const s = await needUser(); const { id } = await params; const r = await one("SELECT body FROM notes WHERE uid=$1 AND video_id=$2", [s.uid, id]); return ok({ body: r?.body || "" }); });
export const PUT = route(async (req, { params }) => {
  const s = await needUser(); const { id } = await params; const b = await body(req);
  await q("INSERT INTO notes(uid,video_id,body) VALUES($1,$2,$3) ON CONFLICT (uid,video_id) DO UPDATE SET body=$3, updated_at=now()", [s.uid, id, String(b.body || "").slice(0, 100_000)]);
  return ok({ ok: true });
});
