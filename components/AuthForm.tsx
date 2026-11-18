"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Top, Err } from "./Shell";
import { useApp } from "./Providers";
import { api } from "@/lib/client";

export default function AuthForm({ mode }: { mode: "login" | "register" | "admin" }) {
  const { t } = useApp(); const r = useRouter(); const sp = useSearchParams();
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const title = mode === "register" ? t("register") : mode === "admin" ? t("adminLogin") : t("userLogin");
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const path = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const res = await api(path, mode === "register" ? { name, email, password: pw } : { email, password: pw, admin: mode === "admin" });
      const next = sp.get("next");
      r.replace(mode === "admin" ? "/admin" : next && next.startsWith("/") && !next.startsWith("//") ? next : res.user?.role === "admin" ? "/admin" : "/app");
      r.refresh();
    } catch (x: any) { setErr(x.message); setBusy(false); }
  }
  return (<><Top /><main className="auth"><form className="card" onSubmit={go}>
    <h2>{title}</h2>{mode === "admin" && <p className="mut sm">{t("adminOnly")}</p>}
    {mode === "register" && <><label htmlFor="n">{t("name")}</label><input id="n" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></>}
    <label htmlFor="e">{t("email")}</label><input id="e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
    <label htmlFor="p">{t("password")}</label><input id="p" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "register" ? "new-password" : "current-password"} placeholder={mode === "register" ? t("pw8") : ""} />
    <Err e={err} /><button className="btn p" style={{ width: "100%", marginTop: 12 }} disabled={busy}>{busy ? "…" : title}</button>
    {mode !== "admin" && <p className="mut sm" style={{ textAlign: "center", marginTop: 14 }}>{mode === "login" ? <>{t("noAccount")} <Link href="/register">{t("register")}</Link></> : <>{t("haveAccount")} <Link href="/login">{t("login")}</Link></>}</p>}
    {mode === "login" && <p className="sm" style={{ textAlign: "center" }}><Link href="/admin/login">{t("adminLogin")} →</Link></p>}
  </form></main></>);
}
