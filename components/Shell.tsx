"use client";
import Link from "next/link";
import { useApp } from "./Providers";

export function Toggles() {
  const { lang, setLang, theme, setTheme } = useApp();
  return (<>
    <div className="seg" role="group" aria-label="Language"><button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button><button className={lang === "bn" ? "on" : ""} onClick={() => setLang("bn")}>বাং</button></div>
    <button className="btn s" aria-label="Theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "☀" : "☾"}</button>
  </>);
}
export function Top({ children, home = "/" }: { children?: React.ReactNode; home?: string }) {
  const { t } = useApp();
  return (<header className="top"><div className="wrap"><Link href={home} className="brand"><i /><span>{t("brand")}</span></Link><span className="sp" />{children}<Toggles /></div></header>);
}
export function Err({ e }: { e: string }) { return e ? <div className="err" role="alert">{e}</div> : null; }
