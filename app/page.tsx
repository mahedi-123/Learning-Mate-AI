"use client";
import Link from "next/link";
import { Top } from "@/components/Shell";
import { useApp } from "@/components/Providers";

export default function Landing() {
  const { t } = useApp();
  const F = [["f1", "🛡"], ["f2", "🔥"], ["f3", "📝"], ["f4", "🧠"], ["f5", "🎯"], ["f6", "👥"]] as const;
  return (<><Top><Link className="btn s" href="/login">{t("login")}</Link><Link className="btn s p" href="/register">{t("register")}</Link></Top>
    <main className="wrap"><section className="hero"><h1>{t("heroTitle").split(" ").slice(0, -3).join(" ")} <span className="grad">{t("heroTitle").split(" ").slice(-3).join(" ")}</span></h1>
      <p>{t("heroSub")}</p><div className="row" style={{ justifyContent: "center" }}><Link className="btn p" href="/register">{t("start")}</Link><Link className="btn" href="/app">{t("tryDemo")}</Link></div></section>
      <section className="grid g3" style={{ paddingBottom: 60 }}>{F.map(([k, ic]) => (<div key={k} className="card g"><div style={{ fontSize: 28 }}>{ic}</div><h3>{t(k as any)}</h3><p className="mut">{t((k + "d") as any)}</p></div>))}</section></main></>);
}
