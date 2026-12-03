// Indexing + loading. Semantic chunking: split where adjacent windows of the transcript stop being similar
// (topic shift, lexical TF-IDF signal that works for Bangla and English), then embed every chunk.
import { q, one } from "../db";
import { embed, embId, isMock } from "./llm";
import { BM25, normalize, tokenize, fmt } from "./text";
import type { Seg } from "./youtube";

export type Chunk = { idx: number; start: number; end: number; text: string; segs: [number, string][] };
export type VideoIndex = { id: string; title: string; duration: number; source: string; embId: string; chunks: Chunk[]; E: number[][] | null; bm25: BM25 };

const mem = new Map<string, VideoIndex>();            // in-process cache: first question is slow, the rest are instant

export function cleanSegments(segs: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const s of segs) {
    const t = s.text.replace(/\[[^\]]*\]|♪+/g, " ").replace(/\s+/g, " ").trim();
    if (!t || (out.length && out[out.length - 1].text === t)) continue;
    out.push({ start: s.start, end: Math.max(s.end, s.start + 0.5), text: t });
  }
  return out;
}

function lexVectors(texts: string[]): number[][] {
  const toks = texts.map(tokenize), n = texts.length, df = new Map<string, number>();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
  const vocab = [...df].filter(([, c]) => c >= 2 && (n < 6 || c <= 0.5 * n)).sort((a, b) => b[1] - a[1]).slice(0, 4000).map(([w]) => w);
  const ix = new Map(vocab.map((w, i) => [w, i]));
  return toks.map((t) => {
    const v = new Array(Math.max(vocab.length, 1)).fill(0);
    for (const w of t) { const i = ix.get(w); if (i !== undefined) v[i] += Math.log(1 + n / df.get(w)!); }
    return normalize(v);
  });
}

export function semanticChunks(segs: Seg[], minDur = 20, maxDur = 90, w = 3, k = 0.5): Chunk[] {
  const n = segs.length; if (!n) return [];
  const E = lexVectors(segs.map((s) => s.text));
  const mean = (a: number[][]) => a[0].map((_, j) => a.reduce((s, v) => s + v[j], 0) / a.length);
  const cos = (a: number[], b: number[]) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return d / (Math.sqrt(x * y) + 1e-9); };
  const sims: number[] = [];
  for (let i = 0; i < n - 1; i++) sims.push(cos(mean(E.slice(Math.max(0, i - w + 1), i + 1)), mean(E.slice(i + 1, i + 1 + w))));
  const mu = sims.reduce((a, b) => a + b, 0) / Math.max(sims.length, 1);
  const sd = Math.sqrt(sims.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(sims.length, 1));
  const thr = mu - k * sd;
  const chunks: Chunk[] = []; let cur: Seg[] = [];
  segs.forEach((s, i) => {
    cur.push(s);
    const dur = s.end - cur[0].start;
    if ((i < n - 1 && ((sims[i] < thr && dur >= minDur) || dur >= maxDur)) || i === n - 1) {
      chunks.push({ idx: chunks.length, start: cur[0].start, end: cur[cur.length - 1].end, text: cur.map((x) => x.text).join(" "), segs: cur.map((x) => [x.start, x.text]) });
      cur = [];
    }
  });
  return chunks;
}

export async function saveIndex(id: string, title: string, segs: Seg[], source: string, uid: number | null) {
  const clean = cleanSegments(segs);
  if (clean.length < 3) throw new Error("This transcript is too short to study.");
  const chunks = semanticChunks(clean);
  let E: number[][] | null = null;
  try { E = await embed(chunks.map((c) => c.text), "passage"); } catch { E = null; }   // embedding quota down: BM25-only still works
  const dur = clean[clean.length - 1].end;
  await q("DELETE FROM videos WHERE id=$1", [id]);
  await q("INSERT INTO videos(id,title,duration,source,emb_id,dim,added_by) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [id, title.slice(0, 300), dur, source, E ? embId() : null, E ? E[0].length : null, uid]);
  for (const c of chunks)
    await q("INSERT INTO chunks(video_id,idx,start,stop,text,segs,emb) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [id, c.idx, c.start, c.end, c.text, JSON.stringify(c.segs), E ? JSON.stringify(E[c.idx].map((x) => Math.round(x * 1e5) / 1e5)) : null]);
  mem.delete(id);
  await q("DELETE FROM cache WHERE key=$1 OR key LIKE $2", [id, id + ":%"]);
  return { id, title, chunks: chunks.length, duration: dur };
}

export async function loadIndex(id: string): Promise<VideoIndex> {
  const hit = mem.get(id); if (hit) return hit;
  const v = await one("SELECT id,title,duration,source,emb_id FROM videos WHERE id=$1", [id]);
  if (!v) { const e: any = new Error("This video is not in the library yet."); e.status = 404; throw e; }
  const rows = await q("SELECT idx,start,stop,text,segs,emb FROM chunks WHERE video_id=$1 ORDER BY idx", [id]);
  const chunks: Chunk[] = rows.map((r) => ({ idx: r.idx, start: r.start, end: r.stop, text: r.text, segs: JSON.parse(r.segs || "[]") }));
  const E = rows.length && rows.every((r) => r.emb) ? rows.map((r) => JSON.parse(r.emb)) : null;
  const ix: VideoIndex = { id, title: v.title, duration: v.duration || chunks.at(-1)?.end || 0, source: v.source, embId: v.emb_id || "", chunks, E, bm25: new BM25(chunks.map((c) => c.text)) };
  if (mem.size > 40) mem.delete(mem.keys().next().value as string);
  mem.set(id, ix); return ix;
}
export const forgetIndex = (id: string) => mem.delete(id);

/** Dense scores only if the stored vectors come from the same model as the query vector. */
export async function denseScores(ix: VideoIndex, query: string): Promise<number[] | null> {
  if (!ix.E || ix.embId !== embId()) return null;
  try {
    const [qv] = await embed([query], "query");
    if (qv.length !== ix.E[0].length) return null;
    return ix.E.map((v) => { let s = 0; for (let i = 0; i < qv.length; i++) s += v[i] * qv[i]; return s; });
  } catch { return null; }
}

export async function listVideos() {
  return q(`SELECT v.id, v.title, v.duration, v.source, v.created_at, (SELECT count(*)::int FROM chunks c WHERE c.video_id=v.id) AS chunks
            FROM videos v ORDER BY v.created_at DESC, v.title`);
}
export async function transcript(id: string) {
  const ix = await loadIndex(id);
  return { video_id: id, title: ix.title, duration: ix.duration, chunks: ix.chunks.map((c) => ({ i: c.idx, start: c.start, end: c.end, text: c.text })) };
}

export async function logEvent(uid: number, kind: string, video_id: string | null, topic?: string | null, score?: number | null, total?: number | null, secs?: number | null) {
  if (!["watch", "quiz", "exam", "ask"].includes(kind)) return;
  await q("INSERT INTO events(uid,kind,video_id,topic,score,total,secs) VALUES($1,$2,$3,$4,$5,$6,$7)", [uid, kind, video_id, topic ?? null, score ?? null, total ?? null, secs ?? null]);
}

export { fmt, isMock };
