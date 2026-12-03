import { route, ok, needUser } from "@/lib/http";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const GET = route(async () => { const s = await needUser();
  return ok({ history: await q("SELECT h.id, h.video_id, v.title, h.question, h.found, h.verified, h.created_at FROM history h LEFT JOIN videos v ON v.id=h.video_id WHERE h.uid=$1 ORDER BY h.id DESC LIMIT 50", [s.uid]) }); });
