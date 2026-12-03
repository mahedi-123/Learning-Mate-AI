// LLM + embeddings over any OpenAI-compatible API (Gemini free tier by default, Ollama works too).
// AI_MOCK=1 (or no LLM_API_KEY) switches to a scripted offline "AI" so the whole app can be demoed/tested for free.
import { parseJson, normalize, tokenize } from "./text";

const env = (k: string, d = "") => process.env[k] ?? d;
const GEM = "https://generativelanguage.googleapis.com/v1beta/openai/";
export const isMock = () => env("AI_MOCK") === "1" || (!env("LLM_API_KEY") && !/localhost|127\.0\.0\.1/.test(env("LLM_BASE_URL")));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cool = new Map<string, number>();         // model -> time until which it is rate limited

export type ChatOpts = { temperature?: number; maxTokens?: number; fast?: boolean; lang?: string };

async function post(path: string, payload: any, base = env("LLM_BASE_URL", GEM), key = env("LLM_API_KEY")) {
  const r = await fetch(base.replace(/\/?$/, "/") + path, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key || "ollama"}` },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(Number(env("LLM_TIMEOUT", "90")) * 1000),
  });
  if (!r.ok) { const t = await r.text(); const e: any = new Error(`LLM ${r.status}: ${t.slice(0, 200)}`); e.status = r.status; throw e; }
  return r.json();
}

export async function chat(system: string, user: string, o: ChatOpts = {}): Promise<string> {
  if (isMock()) return (await import("./mock")).mockChat(system, user);
  const first = o.fast ? env("LLM_FAST_MODEL") || env("LLM_MODEL", "gemini-2.5-flash") : env("LLM_MODEL", "gemini-2.5-flash");
  const models = [first, ...env("LLM_FALLBACK_MODELS").split(",").map((s) => s.trim()).filter(Boolean)]
    .filter((m, i, a) => m && a.indexOf(m) === i);
  const live = models.filter((m) => (cool.get(m) || 0) < Date.now());
  let lastErr: any;
  for (const model of live.length ? live : models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const j = await post("chat/completions", {
          model, temperature: o.temperature ?? 0.1, max_tokens: o.maxTokens ?? 1500,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
        });
        return String(j.choices?.[0]?.message?.content ?? "");
      } catch (e: any) {
        lastErr = e;
        if (e.status === 429) { cool.set(model, Date.now() + 20000); break; }      // rate limited -> next model
        if (e.status >= 500 && attempt === 0) { await sleep(800); continue; }
        break;
      }
    }
  }
  throw lastErr || new Error("LLM unavailable");
}

export async function chatJson(system: string, user: string, o: ChatOpts = {}): Promise<any> {
  return parseJson(await chat(system, user, o));
}

export async function vision(prompt: string, image: Buffer, mime = "image/png"): Promise<string> {
  if (isMock()) return (await import("./mock")).mockVision();
  const j = await post("chat/completions", {
    model: env("VISION_MODEL") || env("LLM_MODEL", "gemini-2.5-flash"), max_tokens: 2000,
    messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${mime};base64,${image.toString("base64")}` } }] }],
  });
  return String(j.choices?.[0]?.message?.content ?? "");
}

export const embId = () => (isMock() ? "mock:hash256" : "api:" + env("EMB_MODEL", /generativelanguage/.test(env("LLM_BASE_URL", GEM)) ? "gemini-embedding-001" : "text-embedding-3-small"));

const qcache = new Map<string, number[]>();
/** Returns unit vectors. Throws if the provider is down (callers degrade to BM25-only). */
export async function embed(texts: string[], kind: "passage" | "query" = "passage"): Promise<number[][]> {
  if (isMock()) return texts.map(hashVec);
  const model = env("EMB_MODEL", /generativelanguage/.test(env("LLM_BASE_URL", GEM)) ? "gemini-embedding-001" : "text-embedding-3-small");
  const out: number[][] = new Array(texts.length);
  const todo: number[] = [];
  texts.forEach((t, i) => { const c = kind === "query" ? qcache.get(model + t) : null; if (c) out[i] = c; else todo.push(i); });
  for (let i = 0; i < todo.length; i += 32) {
    const part = todo.slice(i, i + 32);
    let j: any;
    for (let a = 0; a < 4; a++) {
      try { j = await post("embeddings", { model, input: part.map((k) => texts[k].slice(0, 6000)) }, env("EMB_BASE_URL") || env("LLM_BASE_URL", GEM), env("EMB_API_KEY") || env("LLM_API_KEY")); break; }
      catch (e: any) { if (a === 3 || /PerDay/.test(String(e.message))) throw e; await sleep(1500 * 2 ** a); }
    }
    part.forEach((k, n) => { const v = normalize(j.data[n].embedding); out[k] = v; if (kind === "query") { if (qcache.size > 3000) qcache.clear(); qcache.set(model + texts[k], v); } });
  }
  return out;
}

/** Deterministic bag-of-words vector (256-d) for AI_MOCK: similar words -> similar vectors. */
export function hashVec(t: string): number[] {
  const v = new Array(256).fill(0);
  for (const w of tokenize(t)) { let h = 2166136261; for (let i = 0; i < w.length; i++) { h ^= w.charCodeAt(i); h = Math.imul(h, 16777619); } v[(h >>> 0) % 256] += 1; }
  return normalize(v);
}
