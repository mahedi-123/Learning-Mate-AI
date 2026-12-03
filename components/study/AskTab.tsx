"use client";
import { useRef, useState, useEffect } from "react";
import { api, fmt } from "@/lib/client";
import { useApp } from "../Providers";
import { Err } from "../Shell";
import { Loading, Ts, type Seek } from "./ui";

type Msg = { me?: string; r?: any; err?: string; loading?: boolean };
export default function AskTab({ vid, seek, getTime, onHeat, hint }: { vid: string; seek: Seek; getTime: () => number; onHeat: (q: string) => void; hint?: string }) {
  const { t, lang } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]), [q, setQ] = useState(""), [level, setLevel] = useState("simple"), [spoil, setSpoil] = useState(false), [gen, setGen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [msgs]);
  async function send(e?: React.FormEvent, text?: string) {
    e?.preventDefault(); const question = (text ?? q).trim(); if (question.length < 2) return; setQ("");
    setMsgs((m) => [...m, { me: question }, { loading: true }]); onHeat(question);
    try {
      const r = await api("/api/ask", { video_id: vid, question, level, lang, general: gen, current_time: spoil ? getTime() : null });
      setMsgs((m) => [...m.slice(0, -1), { r }]);
    } catch (x: any) { setMsgs((m) => [...m.slice(0, -1), { err: x.message }]); }
  }
  async function explain(style: string) {
    setMsgs((m) => [...m, { me: t("explain") + " — " + t(style === "simple" ? "eSimple" : style === "analogy" ? "eAnalogy" : "eSteps") }, { loading: true }]);
    try { const r = await api("/api/studio", { action: "explain", video_id: vid, current_time: getTime(), style, lang }); setMsgs((m) => [...m.slice(0, -1), { r: { explain: r } }]); }
    catch (x: any) { setMsgs((m) => [...m.slice(0, -1), { err: x.message }]); }
  }
  return (<div className="col">
    <div className="scroll col" style={{ minHeight: 160 }}>
      {!msgs.length && <p className="mut">{hint || t("qPh")}</p>}
      {msgs.map((m, i) => m.me ? <div key={i} className="bubble me">{m.me}</div> : m.loading ? <div key={i} className="bubble"><Loading /><div className="mut sm" style={{ marginTop: 6 }}>{t("thinking")}</div></div> : m.err ? <Err key={i} e={m.err} /> : <Answer key={i} r={m.r} seek={seek} />)}
      <div ref={end} /></div>
    <div className="row sm">
      <div className="seg">{["simple", "exam", "expert"].map((l) => <button key={l} className={level === l ? "on" : ""} onClick={() => setLevel(l)}>{t(l as any)}</button>)}</div>
      <label style={{ margin: 0, display: "flex", gap: 6, alignItems: "center" }}><input style={{ width: "auto" }} type="checkbox" checked={spoil} onChange={(e) => setSpoil(e.target.checked)} />{t("spoiler")}</label>
      <label style={{ margin: 0, display: "flex", gap: 6, alignItems: "center" }}><input style={{ width: "auto" }} type="checkbox" checked={gen} onChange={(e) => setGen(e.target.checked)} />{t("outside")}</label></div>
    <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={send}><textarea rows={2} style={{ minHeight: 0 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("qPh")} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} /><button className="btn p" disabled={q.trim().length < 2}>{t("go")}</button></form>
    <div className="row"><span className="mut sm">{t("explain")}:</span>{["simple", "analogy", "steps"].map((s) => <button key={s} className="btn s" onClick={() => explain(s)}>{t(s === "simple" ? "eSimple" : s === "analogy" ? "eAnalogy" : "eSteps")}</button>)}</div>
  </div>);
}

function Answer({ r, seek }: { r: any; seek: Seek }) {
  const { t } = useApp();
  if (r.explain) { const e = r.explain; return <div className="bubble"><div style={{ whiteSpace: "pre-wrap" }}>{e.explanation}</div>{e.passage && <div className="row" style={{ marginTop: 6 }}><Ts t={e.passage[0]} seek={seek} label={`▶ ${fmt(e.passage[0])}–${fmt(e.passage[1])}`} /></div>}{e.source && <div className="sm mut" style={{ marginTop: 6 }}>{t("eOther")}: <a href={e.source.url} target="_blank" rel="noreferrer">{e.source.title} {fmt(e.source.start)}</a></div>}</div>; }
  if (!r.found) return <div className="bubble"><b>{t("notFound")}</b><p className="mut" style={{ margin: "4px 0" }}>{r.message}</p>{r.general && <div style={{ whiteSpace: "pre-wrap" }}>{r.general}</div>}</div>;
  const a = r.answer, tr = r.trace || {};
  return (<div className="bubble">
    {a ? <>{a.title && <b>{a.title}</b>}{a.summary && <p style={{ margin: "4px 0 8px" }}>{a.summary}</p>}
      {a.sections.map((s: any, i: number) => <div key={i}>{s.heading && <h3 style={{ marginTop: 8 }}>{s.heading}</h3>}{s.points.map((p: any, j: number) => <div className="pt" key={j}>• {p.text} <span className="cites">{p.cites.map((n: number) => { const ref = r.refs?.[n - 1]; return ref ? <Ts key={n} t={ref.start} seek={seek} label={`[${n}] ${fmt(ref.start)}`} /> : null; })}</span></div>)}</div>)}</>
      : <p className="mut">{r.note}</p>}
    {tr.claims_total != null && <div className="row sm" style={{ marginTop: 8 }}><span className="tag ok">✔ {tr.claims_supported}/{tr.claims_total} {t("verified")}</span>{r.segments?.slice(0, 3).map((s: any, i: number) => <Ts key={i} t={s.start} seek={seek} label={`▶ ${fmt(s.start)}–${fmt(s.end)}`} />)}</div>}
    {r.refs?.length > 0 && <details className="sm" style={{ marginTop: 6 }}><summary className="mut">{t("evidence")}</summary>{r.refs.map((x: any) => <div key={x.n} style={{ padding: "3px 0" }}><Ts t={x.start} seek={seek} label={`[${x.n}] ${fmt(x.start)}`} /> <span className="mut">{x.preview}</span></div>)}</details>}
  </div>);
}
