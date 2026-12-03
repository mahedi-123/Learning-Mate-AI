"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import UserBar from "@/components/UserBar";
import { Err } from "@/components/Shell";
import { useApp } from "@/components/Providers";
import { api, fmt } from "@/lib/client";

export default function Library() {
  const { t, lang } = useApp();
  const [vids, setVids] = useState<any[] | null>(null), [url, setUrl] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const [sq, setSq] = useState(""), [sres, setSres] = useState<any[]>([]), [tTitle, setTTitle] = useState(""), [tBody, setTBody] = useState(""), [showTr, setShowTr] = useState(false);
  const [aq, setAq] = useState(""), [aans, setAans] = useState<any>(null), [hist, setHist] = useState<any[]>([]), [role, setRole] = useState("user");
  const load = useCallback(() => { api("/api/videos").then((r) => setVids(r.videos)).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { load(); api("/api/history").then((r) => setHist(r.history.slice(0, 6))).catch(() => {}); api("/api/auth/me").then((r) => setRole(r.user?.role || "user")).catch(() => {}); }, [load]);

  async function add(body: any) {
    setErr(""); setMsg(t("adding")); setBusy(true);
    try { await api("/api/videos", body); setMsg(t("added")); setUrl(""); setTBody(""); setTTitle(""); load(); }
    catch (e: any) { setErr(e.message); setMsg(""); if (/paste/i.test(e.message)) setShowTr(true); }
    setBusy(false);
  }
  async function search() { if (!sq.trim()) return; try { setSres((await api("/api/search?q=" + encodeURIComponent(sq))).results); } catch (e: any) { setErr(e.message); } }
  async function askAll(e: React.FormEvent) { e.preventDefault(); setAans({ loading: true }); try { setAans(await api("/api/ask_all", { question: aq, lang })); } catch (x: any) { setAans({ error: x.message }); } }
  async function del(id: string) { if (!confirm("Delete?")) return; try { await api("/api/videos/" + id, undefined, "DELETE"); load(); } catch (e: any) { setErr(e.message); } }

  return (<><UserBar /><main className="wrap" style={{ padding: "20px 18px 60px" }}>
    <div className="grid g2">
      <section className="card"><h2>{t("addVideo")}</h2>
        <div className="row" style={{ flexWrap: "nowrap" }}><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("pasteLink")} onKeyDown={(e) => e.key === "Enter" && url && add({ url })} /><button className="btn p" disabled={busy || !url} onClick={() => add({ url })}>{t("add")}</button></div>
        <div className="row" style={{ marginTop: 10, flexWrap: "nowrap" }}><input value={sq} onChange={(e) => setSq(e.target.value)} placeholder={t("searchPh")} onKeyDown={(e) => e.key === "Enter" && search()} /><button className="btn" onClick={search}>{t("search")}</button></div>
        {sres.length > 0 && <div className="col scroll" style={{ marginTop: 10, maxHeight: 220 }}>{sres.map((r) => (<button key={r.id} className="btn" style={{ textAlign: "left" }} onClick={() => add({ url: r.id })}>{r.title} <span className="mut sm">· {r.channel || ""}</span></button>))}</div>}
        <p className="sm" style={{ marginTop: 10 }}><a href="#" onClick={(e) => { e.preventDefault(); setShowTr(!showTr); }}>{t("pasteTr")} ▾</a> <span className="mut">— {t("trHint")}</span></p>
        {showTr && <div><label>{t("trTitle")}</label><input value={tTitle} onChange={(e) => setTTitle(e.target.value)} /><label>{t("trBody")}</label><textarea value={tBody} onChange={(e) => setTBody(e.target.value)} rows={6} /><button className="btn p" style={{ marginTop: 8 }} disabled={busy || tBody.length < 20} onClick={() => add({ url, title: tTitle, transcript: tBody })}>{t("add")}</button></div>}
        <Err e={err} />{msg && <div className="okc sm">{msg}</div>}
      </section>
      <section className="card"><h2>{t("askAll")}</h2>
        <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={askAll}><input value={aq} onChange={(e) => setAq(e.target.value)} placeholder={t("askAllPh")} /><button className="btn p" disabled={aq.length < 2}>{t("go")}</button></form>
        {aans?.loading && <div className="col" style={{ marginTop: 12 }}><div className="skel" /><div className="skel" style={{ width: "70%" }} /></div>}
        {aans?.error && <Err e={aans.error} />}
        {aans && !aans.loading && !aans.error && <div style={{ marginTop: 12 }}>{aans.found ? <>{aans.answer?.summary && <p>{aans.answer.summary}</p>}{aans.answer?.sections?.map((s: any, i: number) => <div key={i}><b>{s.heading}</b>{s.points.map((p: any, j: number) => <div className="pt" key={j}>• {p.text}</div>)}</div>)}
          <div className="row">{aans.refs?.slice(0, 8).map((r: any) => <Link key={r.n} className="chip" href={`/app/v/${r.video_id}?t=${Math.floor(r.start)}`}>{r.title?.slice(0, 22)} {fmt(r.start)}</Link>)}</div></> : <p className="mut">{aans.message}</p>}</div>}
        {hist.length > 0 && <><h3 style={{ marginTop: 16 }}>{t("history")}</h3>{hist.map((h) => <div key={h.id} className="sm mut" style={{ padding: "2px 0" }}>• {h.question} <Link href={`/app/v/${h.video_id}`}>→</Link></div>)}</>}
      </section></div>
    <h2 style={{ margin: "22px 0 10px" }}>{t("library")}</h2>
    {!vids ? <div className="grid g3">{[0, 1, 2].map((i) => <div key={i} className="card"><div className="skel" style={{ height: 110 }} /></div>)}</div> :
      !vids.length ? <p className="mut">{t("empty")}</p> :
      <div className="grid g3">{vids.map((v) => (<div key={v.id} className="card g col">
        <Link href={`/app/v/${v.id}`}>{/^[\w-]{11}$/.test(v.id) ? <img loading="lazy" alt="" src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", borderRadius: 10, background: "var(--bg2)" }} /> : <div style={{ aspectRatio: "16/9", borderRadius: 10, background: "var(--bg2)", display: "grid", placeItems: "center", fontSize: 30 }}>📄</div>}</Link>
        <b>{v.title}</b><div className="mut sm">{Math.round((v.duration || 0) / 60)} {t("min")} · {v.chunks} {t("parts")}</div>
        <div className="row"><Link className="btn p s" href={`/app/v/${v.id}`}>{t("open")}</Link>{role === "admin" && <button className="btn s d" onClick={() => del(v.id)}>{t("delete")}</button>}</div></div>))}</div>}
  </main></>);
}
