import { route, ok, body, fail, needUser, charge } from "@/lib/http";
import { listVideos, saveIndex } from "@/lib/ai/index";
import { extractVideoId, fetchCaptions, fetchTitle, parseSubtitles } from "@/lib/ai/youtube";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const GET = route(async () => { await needUser(); return ok({ videos: await listVideos() }); });

// body: { url }                                   -> fetch YouTube captions
//       { url?, title, transcript }               -> paste a transcript / .srt / .vtt (works when YouTube blocks the server)
export const POST = route(async (req) => {
  const s = await needUser();
  const b = await body(req);
  const id = extractVideoId(String(b.url || ""));
  if (b.transcript) {
    const segs = parseSubtitles(String(b.transcript).slice(0, 600_000));
    if (segs.length < 3) fail(400, "Could not read that transcript. Paste an .srt/.vtt file or lines like '0:12 text'.");
    const vid = id || "up_" + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
    await charge(s, 1);
    return ok({ video: await saveIndex(vid, String(b.title || vid).trim() || vid, segs, "upload", s.uid) });
  }
  if (!id) fail(400, "That does not look like a YouTube link.");
  await charge(s, 1);
  const segs = await fetchCaptions(id!);
  if (!segs) fail(422, "No captions could be fetched (the video has none, or YouTube blocks this server). Use 'Paste transcript' instead.", { code: "no_captions" });
  return ok({ video: await saveIndex(id!, await fetchTitle(id!), segs!, "captions", s.uid) });
});
