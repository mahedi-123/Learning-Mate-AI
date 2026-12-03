import { route, ok, body, fail, needUser, charge, rateLimit } from "@/lib/http";
import { ask } from "@/lib/ai/rag";
import { extractVideoId } from "@/lib/ai/youtube";
import { logEvent } from "@/lib/ai/index";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const POST = route(async (req) => {
  const s = await needUser();
  rateLimit("ask:" + s.uid, 20, 60_000);
  const b = await body(req);
  const id = extractVideoId(String(b.video_id || "")); const question = String(b.question || "").trim().slice(0, 600);
  if (!id) fail(400, "video_id is required"); if (question.length < 2) fail(400, "Please type a question");
  await charge(s, 1);
  const t0 = Date.now();
  const r: any = await ask(id!, question, { currentTime: typeof b.current_time === "number" ? b.current_time : null, level: b.level, lang: b.lang, verify: b.verify !== false, general: !!b.general });
  await q("INSERT INTO history(uid,video_id,question,found,verified,ms) VALUES($1,$2,$3,$4,$5,$6)",
    [s.uid, id, question, r.found, r.trace?.claims_total != null ? `${r.trace.claims_supported}/${r.trace.claims_total}` : null, Date.now() - t0]);
  await logEvent(s.uid, "ask", id, null);
  return ok(r);
});
