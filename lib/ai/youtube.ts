// YouTube helpers: id extraction, title (oEmbed), captions, subtitle-file parsing, search.
export type Seg = { start: number; end: number; text: string };

export function extractVideoId(s: string): string | null {
  s = (s || "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export async function fetchTitle(id: string): Promise<string> {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`, { signal: AbortSignal.timeout(8000) });
    if (r.ok) return (await r.json()).title || id;
  } catch {}
  return id;
}

export async function fetchCaptions(id: string): Promise<Seg[] | null> {
  const { YoutubeTranscript } = await import("youtube-transcript");
  for (const lang of ["bn", "en", "hi", undefined]) {
    try {
      const tr = await YoutubeTranscript.fetchTranscript(id, lang ? { lang } : undefined);
      if (!tr?.length) continue;
      const durs = tr.map((x) => x.duration).sort((a, b) => a - b);
      const ms = durs[Math.floor(durs.length / 2)] > 100;                     // library may give ms or seconds
      const k = ms ? 1000 : 1;
      return tr.map((x) => ({ start: x.offset / k, end: (x.offset + x.duration) / k, text: decode(x.text) })).filter((s) => s.text);
    } catch { /* try next language */ }
  }
  return null;
}

const decode = (t: string) => t.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

/** .srt / .vtt / "0:12 text" lines / plain text (plain text gets synthetic 5 s timestamps). */
export function parseSubtitles(text: string): Seg[] {
  const segs: Seg[] = [];
  const sec = (h: string, m: string, s: string, ms: string) => (+(h || 0)) * 3600 + +m * 60 + +s + +(ms || 0) / Math.pow(10, (ms || "0").length);
  const re = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|\n\d+\s*\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text.replace(/\r/g, "")))) {
    const t = decode(m[9].replace(/<[^>]+>/g, " "));
    if (t) segs.push({ start: sec(m[1], m[2], m[3], m[4]), end: sec(m[5], m[6], m[7], m[8]), text: t });
  }
  if (segs.length) return segs;
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const stamped = lines.map((l) => l.match(/^\[?(?:(\d+):)?(\d{1,2}):(\d{2})\]?\s+(.*)$/)).filter(Boolean) as RegExpMatchArray[];
  if (stamped.length >= Math.max(3, lines.length / 2)) {
    stamped.forEach((x, i) => {
      const s = (+(x[1] || 0)) * 3600 + +x[2] * 60 + +x[3];
      const nx = stamped[i + 1]; const e = nx ? (+(nx[1] || 0)) * 3600 + +nx[2] * 60 + +nx[3] : s + 6;
      segs.push({ start: s, end: e, text: x[4] });
    });
    return segs;
  }
  // plain text: split into sentences, 5 s each
  const sentences = text.replace(/\s+/g, " ").split(/(?<=[.!?।])\s+/).filter((x) => x.trim());
  sentences.forEach((s, i) => segs.push({ start: i * 5, end: i * 5 + 5, text: s.trim() }));
  return segs;
}

export type SearchHit = { id: string; title: string; channel: string; views: number; thumb: string };

export async function searchYoutube(query: string, n = 12): Promise<SearchHit[]> {
  const key = process.env.YT_API_KEY;
  try {
    if (key) {
      const u = new URL("https://www.googleapis.com/youtube/v3/search");
      u.search = new URLSearchParams({ part: "snippet", q: query, type: "video", maxResults: String(n), key }).toString();
      const j = await (await fetch(u, { signal: AbortSignal.timeout(10000) })).json();
      return (j.items || []).map((i: any) => ({ id: i.id.videoId, title: i.snippet.title, channel: i.snippet.channelTitle, views: 0, thumb: `https://i.ytimg.com/vi/${i.id.videoId}/mqdefault.jpg` }));
    }
    const html = await (await fetch("https://www.youtube.com/results?search_query=" + encodeURIComponent(query), {
      headers: { "Accept-Language": "en", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) })).text();
    const raw = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1];
    if (!raw) return [];
    const out: SearchHit[] = [];
    const walk = (o: any) => {
      if (!o || typeof o !== "object" || out.length >= n) return;
      if (o.videoRenderer?.videoId) {
        const v = o.videoRenderer;
        out.push({ id: v.videoId, title: v.title?.runs?.[0]?.text || v.videoId, channel: v.ownerText?.runs?.[0]?.text || "", views: 0, thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg` });
      }
      for (const k in o) walk(o[k]);
    };
    walk(JSON.parse(raw));
    return out;
  } catch { return []; }
}
