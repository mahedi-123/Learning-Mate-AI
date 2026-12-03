// Pure text utilities: tokenizer (Bangla + English), BM25, cosine, robust JSON parsing, time formatting.
export const fmt = (t: number) => {
  t = Math.max(0, Math.floor(t));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};
export const ytLink = (id: string, t: number) => `https://www.youtube.com/watch?v=${id}&t=${Math.floor(t)}s`;

export function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) || []).filter((w) => w.length > 1 || /\p{N}/u.test(w));
}

export class BM25 {
  private tf: Map<string, number>[] = []; private df = new Map<string, number>(); private len: number[] = [];
  private avg = 1;
  constructor(docs: string[], private k1 = 1.5, private b = 0.75) {
    for (const d of docs) {
      const t = tokenize(d), m = new Map<string, number>();
      for (const w of t) m.set(w, (m.get(w) || 0) + 1);
      this.tf.push(m); this.len.push(t.length);
      for (const w of m.keys()) this.df.set(w, (this.df.get(w) || 0) + 1);
    }
    this.avg = this.len.reduce((a, b) => a + b, 0) / Math.max(this.len.length, 1) || 1;
  }
  scores(query: string): number[] {
    const N = this.tf.length, qs = [...new Set(tokenize(query))];
    return this.tf.map((m, i) => {
      let s = 0;
      for (const w of qs) {
        const f = m.get(w); if (!f) continue;
        const n = this.df.get(w) || 0, idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        s += idf * (f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * this.len[i]) / this.avg));
      }
      return s;
    });
  }
}

export function dot(a: ArrayLike<number>, b: ArrayLike<number>) {
  let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s;
}
export function normalize(v: number[]) {
  let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map((x) => x / n);
}

/** LLMs wrap JSON in ``` fences or add prose; pull out the first balanced object/array. */
export function parseJson(txt: string): any {
  if (!txt) return null;
  let s = txt.replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(s); } catch {}
  const st = s.search(/[\[{]/); if (st < 0) return null;
  const open = s[st], close = open === "{" ? "}" : "]";
  let depth = 0, inStr = false, esc = false;
  for (let i = st; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) { try { return JSON.parse(s.slice(st, i + 1)); } catch { return null; } }
  }
  return null;
}

export const asList = (x: any): any[] => (Array.isArray(x) ? x : []);
export const asInt = (x: any): number | null => { const n = parseInt(String(x).replace(/[^\d-]/g, ""), 10); return Number.isFinite(n) ? n : null; };
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
