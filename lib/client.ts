"use client";
// Tiny fetch helper used by every page: JSON in, JSON out, errors become exceptions with a readable message.
export async function api<T = any>(path: string, body?: any, method?: string): Promise<T> {
  const r = await fetch(path, { method: method || (body === undefined ? "GET" : "POST"), headers: body !== undefined ? { "Content-Type": "application/json" } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j: any = null; try { j = await r.json(); } catch {}
  if (!r.ok) { const e: any = new Error(j?.error || `Request failed (${r.status})`); e.status = r.status; throw e; }
  return j as T;
}
export const fmt = (t: number) => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; };
