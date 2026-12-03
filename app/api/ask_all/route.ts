import { route, ok, body, fail, needUser, charge, rateLimit } from "@/lib/http";
import { askAll } from "@/lib/ai/rag";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const POST = route(async (req) => {
  const s = await needUser(); rateLimit("askall:" + s.uid, 10, 60_000);
  const b = await body(req); const question = String(b.question || "").trim().slice(0, 600);
  if (question.length < 2) fail(400, "Please type a question");
  await charge(s, 2);
  return ok(await askAll(question, { videoIds: Array.isArray(b.video_ids) ? b.video_ids : [], level: b.level, lang: b.lang }));
});
