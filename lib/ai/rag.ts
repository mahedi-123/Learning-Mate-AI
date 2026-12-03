// The RAG pipeline: rewrite -> hybrid retrieval (BM25 + dense, RRF) -> corrective grading -> grounded answer
// with citations -> claim-by-claim verification. Spoiler-free mode hides everything after the watched time.
import { chat, chatJson } from "./llm";
import { denseScores, loadIndex, listVideos, type Chunk, type VideoIndex } from "./index";
import { fmt, ytLink, asList } from "./text";

export type Lang = "bn" | "en" | "";
export const langRule = (l: Lang, fallback = "") =>
  l === "en" ? "Write ALL output text in English (translate from the transcript if needed)."
  : l === "bn" ? "Write ALL output text in Bangla script; keep English technical terms as they are." : fallback;

export function trimChunk(c: Chunk, t?: number | null): Chunk | null {
  if (t == null || c.end <= t) return c;
  const keep = c.segs.filter((s) => s[0] < t);
  if (!keep.length) return null;
  return { ...c, segs: keep, text: keep.map((s) => s[1]).join(" "), end: Math.min(c.end, t) };
}

const rrf = (rankings: number[][], pool: number) => {
  const f = new Map<number, number>();
  for (const r of rankings) r.forEach((i, rank) => f.set(i, (f.get(i) || 0) + 1 / (60 + rank)));
  return [...f].sort((a, b) => b[1] - a[1]).slice(0, pool).map(([i]) => i);
};

export async function retrieve(ix: VideoIndex, queries: string[], k = 8, maxTime: number | null = null, mode: "hybrid" | "bm25" | "dense" = "hybrid", pool = 20) {
  const allowed = ix.chunks.map((c, i) => i).filter((i) => maxTime == null || ix.chunks[i].start < maxTime);
  if (!allowed.length) return [];
  const rankings: number[][] = [];
  if (mode !== "bm25") {
    const ds = await Promise.all(queries.map((qq) => denseScores(ix, qq)));
    for (const sc of ds) if (sc) rankings.push([...allowed].sort((a, b) => sc[b] - sc[a]));
  }
  if (mode !== "dense") {
    for (const qq of queries) {
      const sc = ix.bm25.scores(qq);
      rankings.push(allowed.filter((i) => sc[i] > 0).sort((a, b) => sc[b] - sc[a]));
    }
  }
  const order = rrf(rankings, pool);
  const out: (Chunk & { score: number })[] = [];
  order.forEach((i, pos) => { const t = trimChunk(ix.chunks[i], maxTime); if (t) out.push({ ...t, score: 1 / (1 + pos) }); });
  return out.slice(0, k);
}

export async function rewriteQuery(question: string, title: string, broader = false): Promise<string[]> {
  const qs = [question];
  try {
    const out = await chatJson("You rewrite search queries for transcript retrieval.",
      `Video title: ${title}\nUser question (Bangla, English or Banglish = Bangla typed in Latin letters): ${question}\n` +
      `Return JSON: {"queries": [3 short search queries: one in Bangla script, one in English, one with key technical terms], ` +
      `"sub_questions": [0-3 simpler sub-questions ONLY if the question is complex, else []], ` +
      `"hypothetical": "1-2 sentence passage that would answer it, as a speaker would say it"}.${broader ? " Use broader, related terms and synonyms." : ""}`,
      { fast: true, maxTokens: 500 });
    if (out) {
      qs.push(...asList(out.queries).filter((x) => typeof x === "string").slice(0, 3), ...asList(out.sub_questions).filter((x) => typeof x === "string").slice(0, 3));
      if (typeof out.hypothetical === "string" && out.hypothetical) qs.push(out.hypothetical);
    }
  } catch {}
  const seen = new Set<string>();
  return qs.filter((x) => x.trim() && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
}

export async function gradeChunks(question: string, cands: Chunk[]): Promise<{ rel: Chunk[]; ok: boolean }> {
  if (!cands.length) return { rel: [], ok: true };
  const ev = cands.map((c, i) => `[${i}] (${fmt(c.start)}-${fmt(c.end)}) ${c.text.slice(0, 800)}`).join("\n\n");
  const out = await chatJson(
    "You are a strict relevance judge. A passage is relevant if it directly discusses or explains the asked topic OR a part the answer needs " +
    "(e.g. for 'difference between A and B', a passage explaining A or B alone is relevant). Keyword overlap or a passing mention is NOT relevant. " +
    "Passages are noisy auto-generated captions (often Bangla): English technical terms may appear in Bangla script or misspelled " +
    "(e.g. 'ল্যান' = LAN, 'নরমাল ফর্ম' = normal form); judge by meaning.",
    `Topic/question: ${question}\n\nPassages:\n${ev}\n\nReturn JSON: {"relevant": [indices of relevant passages]}`, { fast: true, maxTokens: 200 });
  if (!out || !Array.isArray(out.relevant)) return { rel: [], ok: false };
  const idx = out.relevant.filter((i: any) => Number.isInteger(i) && i >= 0 && i < cands.length);
  return { rel: idx.map((i: number) => cands[i]), ok: true };
}

const ANSWER_SYS = "You write study notes ONLY from the numbered evidence passages of a video transcript. Never use outside knowledge. " +
  "Every point must cite the evidence numbers that support it. If the evidence does not answer the question, return empty sections. " +
  "Answer language: if the question is Bangla or Banglish, write in Bangla script and keep English technical terms; otherwise write in the question's language.";
export const LEVELS: Record<string, string> = {
  simple: "Explain very simply in short sentences, like to a beginner.",
  exam: "Write concise exam-ready points and definitions.",
  expert: "Be precise and technical; assume prior knowledge.",
};

export type Answer = { title: string; summary: string; sections: { heading: string; points: { text: string; cites: number[] }[] }[] };

export async function generateAnswer(question: string, ev: Chunk[], level: string, lang: Lang): Promise<Answer> {
  const text = ev.map((c, i) => `[${i + 1}] (${fmt(c.start)}-${fmt(c.end)}) ${c.text}`).join("\n\n");
  const out = await chatJson(`${ANSWER_SYS} ${LEVELS[level] || LEVELS.simple} ${langRule(lang)}`,
    `Question: ${question}\n\nEvidence:\n${text}\n\nReturn JSON exactly: {"title": str, "summary": str (2-3 sentences), "sections": [{"heading": str, "points": [{"text": str, "cites": [int]}]}]}`,
    { maxTokens: 1800 });
  const empty: Answer = { title: "", summary: "", sections: [] };
  if (!out || !Array.isArray(out.sections)) return empty;
  const sections = out.sections.map((sec: any) => {
    if (typeof sec === "string") sec = { heading: "", points: [sec] };
    if (!sec || typeof sec !== "object") return null;
    const points = asList(sec.points).map((p: any) => {
      if (typeof p === "string") p = { text: p, cites: [] };
      if (!p || !String(p.text || "").trim()) return null;
      const cites = (Array.isArray(p.cites) ? p.cites : [p.cites]).map((c: any) => parseInt(String(c), 10)).filter((c: number) => Number.isInteger(c));
      return { text: String(p.text), cites };
    }).filter(Boolean);
    return { heading: String(sec.heading || ""), points };
  }).filter(Boolean);
  return { title: String(out.title || ""), summary: String(out.summary || ""), sections };
}

/** Claim-level verification (LLM as NLI judge): drop points the cited evidence does not support. */
export async function verifyAnswer(ans: Answer, ev: Chunk[]) {
  type It = { si: number; pi: number; text: string; cites: number[] };
  const items: It[] = [];
  ans.sections.forEach((s, si) => s.points.forEach((p, pi) => items.push({ si, pi, text: p.text, cites: p.cites.filter((c) => c >= 1 && c <= ev.length) })));
  const stats: any = { claims_total: items.length, claims_supported: 0, verify: "ok", claims: [] as any[] };
  if (!items.length) return { ans, stats };
  const checkable = items.filter((i) => i.cites.length);
  const verdict = new Map<string, boolean>();
  if (checkable.length) {
    const blocks = checkable.map((it, j) => `Claim ${j}: ${it.text}\nEvidence: ${it.cites.map((c) => ev[c - 1].text).join(" ")}`).join("\n\n");
    let res: any = null;
    try {
      const out = await chatJson("You are a strict fact verifier. A claim is supported only if the evidence states it or directly implies it. The evidence is a noisy auto-generated caption " +
        "transcript (often Bangla, English terms may be written in Bangla script or misspelled) and the claim may be a translation or paraphrase of it: judge meaning, not wording. Outside knowledge does not count.",
        `${blocks}\n\nThere are exactly ${checkable.length} claims. For each claim answer "yes" (supported), "partly" (mostly supported / reasonable paraphrase) or "no" (contradicted or not in the evidence). ` +
        `Return JSON: {"results": [${checkable.length} strings, one per claim, in order]}`, { fast: true, maxTokens: 400 });
      res = out?.results;
    } catch {}
    const keep = process.env.VERIFY_STRICT === "1" ? ["true", "yes", "supported", "1"] : ["true", "yes", "supported", "1", "partly", "partial", "partially"];
    if (Array.isArray(res)) res = res.map((r: any) => (typeof r === "boolean" ? r : keep.includes(String((r && typeof r === "object" ? (r.supported ?? r.verdict ?? r.result) : r)).trim().toLowerCase())));
    if (Array.isArray(res) && res.length === checkable.length) checkable.forEach((it, j) => verdict.set(`${it.si}:${it.pi}`, !!res[j]));
    else { stats.verify = "failed (kept all points, unverified)"; checkable.forEach((it) => verdict.set(`${it.si}:${it.pi}`, true)); }
  }
  const sections = ans.sections.map((s, si) => ({
    heading: s.heading,
    points: s.points.filter((p, pi) => verdict.get(`${si}:${pi}`)).map((p) => ({ ...p, cites: p.cites.filter((c) => c >= 1 && c <= ev.length) })),
  })).filter((s) => s.points.length);
  stats.claims_supported = sections.reduce((n, s) => n + s.points.length, 0);
  stats.claims = items.map((it) => {
    const v = verdict.get(`${it.si}:${it.pi}`);
    return { text: it.text, cites: it.cites, verdict: !it.cites.length ? "no_citation" : v && stats.verify === "ok" ? "supported" : v ? "unverified" : "unsupported" };
  });
  return { ans: { ...ans, sections }, stats };
}

export function mergeRanges(chunks: { start: number; end: number; score?: number }[], gap = 10, padBefore = 1, padAfter = 1.5, maxLen = 300, maxTime: number | null = null) {
  const iv = chunks.map((c) => [c.start, c.end, c.score || 0]).sort((a, b) => a[0] - b[0]);
  const merged: number[][] = [];
  for (const [s, e, sc] of iv) {
    const l = merged[merged.length - 1];
    if (l && s - l[1] <= gap) { l[1] = Math.max(l[1], e); l[2] = Math.max(l[2], sc); } else merged.push([s, e, sc]);
  }
  return merged.map(([s, e, sc]) => { s = Math.max(0, s - padBefore); e = Math.min(e + padAfter, s + maxLen); if (maxTime != null) e = Math.min(e, maxTime); return { start: s, end: e, score: sc }; })
    .filter((r) => r.end > r.start).sort((a, b) => b.score - a.score);
}

const ms = (t0: number) => Math.round(performance.now() - t0);

export async function ask(videoId: string, question: string, o: { currentTime?: number | null; level?: string; lang?: Lang; verify?: boolean; general?: boolean } = {}) {
  const ix = await loadIndex(videoId);
  const lang = o.lang || "", ct = o.currentTime ?? null;
  const trace: any = { timings_ms: {}, attempts: [] }, tm = trace.timings_ms;
  let rel: Chunk[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const [k, pool] = attempt ? [16, 40] : [8, 20];
    let t0 = performance.now();
    const queries = await rewriteQuery(question, ix.title, attempt > 0);
    tm.rewrite = (tm.rewrite || 0) + ms(t0); t0 = performance.now();
    const cands = await retrieve(ix, queries, k, ct, "hybrid", pool);
    tm.retrieve = (tm.retrieve || 0) + ms(t0); t0 = performance.now();
    const g = await gradeChunks(question, cands);
    tm.grade = (tm.grade || 0) + ms(t0);
    rel = g.rel;
    trace.attempts.push({ queries, candidates: cands.length, relevant: rel.length, grader_ok: g.ok });
    if (rel.length) break;
  }
  if (!rel.length) {
    let general: string | null = null;
    if (o.general) { try { general = (await chat("You are a helpful study tutor. Answer from general knowledge, clearly and correctly. If you are not sure, say so instead of guessing. Keep it short: 3-6 sentences or bullet points.",
      `Student is studying a video titled: ${ix.title}\nQuestion: ${question}\nAnswer in ${lang === "en" ? "English" : "Bangla (English technical terms kept)"}.`, { temperature: 0.2, maxTokens: 700 })).trim(); } catch {} }
    const where = ct ? (lang === "en" ? ` (up to ${fmt(ct)} that you watched)` : ` (তোমার দেখা ${fmt(ct)} পর্যন্ত অংশে)`) : "";
    return { found: false, video_id: videoId, trace, general,
      message: lang === "en" ? `This topic is not in this video${where}.` : `এই topic এই video-তে পাওয়া যায়নি${where}.` };
  }
  const ev = [...rel].sort((a, b) => a.start - b.start).slice(0, 8);
  let t0 = performance.now();
  let ans = await generateAnswer(question, ev, o.level || "simple", lang);
  tm.generate = ms(t0); t0 = performance.now();
  let stats: any;
  if (o.verify !== false) ({ ans, stats } = await verifyAnswer(ans, ev));
  else { const n = ans.sections.reduce((a, s) => a + s.points.length, 0); stats = { claims_total: n, claims_supported: n, verify: "skipped", claims: [] }; }
  tm.verify = ms(t0);
  Object.assign(trace, stats);
  const refs = ev.map((c, i) => ({ n: i + 1, start: c.start, end: c.end, url: ytLink(videoId, c.start), preview: c.text.slice(0, 160) }));
  const limit = ct != null ? Math.min(ct, ix.duration || ct) : ix.duration;
  const segments = mergeRanges(rel.map((c, i) => ({ ...c, score: 1 / (1 + i) })), 10, 1, 1.5, 300, limit).slice(0, 3).map((r) => ({ start: r.start, end: r.end, url: ytLink(videoId, r.start) }));
  return { found: true, video_id: videoId, title: ix.title, answer: ans.sections.length ? ans : null,
    note: ans.sections.length ? null : "Topic আছে, কিন্তু নির্ভরযোগ্য (verified) answer বানানো যায়নি - নিচের অংশগুলো দেখো।", refs, segments, trace };
}

/** One question over many lectures (course-level RAG). */
export async function askAll(question: string, o: { videoIds?: string[]; level?: string; lang?: Lang; perVideo?: number } = {}) {
  const vids = (o.videoIds?.length ? o.videoIds : (await listVideos()).map((v: any) => v.id)).slice(0, 25);
  const idxs: VideoIndex[] = [];
  for (const v of vids) { try { idxs.push(await loadIndex(v)); } catch {} }
  if (!idxs.length) return { found: false, message: "No indexed videos to search.", coverage: [] };
  const lang = o.lang || "";
  const cands: any[] = [];
  for (const ix of idxs) for (const c of await retrieve(ix, [question], o.perVideo || 4, null, "hybrid", 12)) cands.push({ ...c, video_id: ix.id, vtitle: ix.title });
  cands.sort((a, b) => b.score - a.score);
  const top = cands.slice(0, 10);
  const g = await gradeChunks(question, top.map((c) => ({ ...c, text: `«${c.vtitle.slice(0, 60)}» ${c.text}` })));
  if (!g.rel.length) return { found: false, question, videos_searched: idxs.length, coverage: [], message: lang === "en" ? "None of these videos covers this topic." : "এই ভিডিওগুলোর কোনোটাতেই এই topic পাওয়া যায়নি।" };
  const ev = g.rel.slice(0, 8);
  let ans = await generateAnswer(question, ev, o.level || "simple", lang);
  let stats: any; ({ ans, stats } = await verifyAnswer(ans, ev));
  const refs = ev.map((c: any, i) => ({ n: i + 1, video_id: c.video_id, title: c.vtitle, start: c.start, end: c.end, url: ytLink(c.video_id, c.start), preview: c.text.split("» ").pop()!.slice(0, 160) }));
  const cov = new Map<string, any>();
  for (const r of refs) { const e = cov.get(r.video_id) || { video_id: r.video_id, title: r.title, hits: 0, moments: [] }; e.hits++; e.moments.push(r.start); cov.set(r.video_id, e); }
  const coverage = [...cov.values()].sort((a, b) => b.hits - a.hits).map((e) => ({ ...e, moments: [...new Set(e.moments)].sort((a: any, b: any) => a - b).slice(0, 4) }));
  return { found: true, question, videos_searched: idxs.length, answer: ans.sections.length ? ans : null, refs, coverage, trace: { verify: stats.verify, claims_total: stats.claims_total, claims_supported: stats.claims_supported } };
}
