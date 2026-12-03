import { route, ok, needUser, needAdmin } from "@/lib/http";
import { q } from "@/lib/db";
import { forgetIndex } from "@/lib/ai/index";
import { transcript } from "@/lib/ai/index";
import { audit } from "@/lib/auth";
export const dynamic = "force-dynamic";

export const GET = route(async (_r, { params }) => { await needUser(); const { id } = await params; return ok(await transcript(id)); });
export const DELETE = route(async (_r, { params }) => {
  const a = await needAdmin(); const { id } = await params;
  await q("DELETE FROM videos WHERE id=$1", [id]); await q("DELETE FROM cache WHERE key=$1 OR key LIKE $2", [id, id + ":%"]);
  forgetIndex(id); await audit(a.uid, "video_delete", id);
  return ok({ ok: true });
});
