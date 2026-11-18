"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DICT, type Key, type Lang } from "@/lib/i18n";

type Ctx = { lang: Lang; setLang: (l: Lang) => void; theme: "dark" | "light"; setTheme: (t: "dark" | "light") => void; t: (k: Key) => string };
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

export default function Providers({ children }: { children: React.ReactNode }) {
  const [lang, setL] = useState<Lang>("en");
  const [theme, setT] = useState<"dark" | "light">("dark");
  useEffect(() => {      // hydrate from what the inline script in <head> already applied (no flash)
    setL((document.documentElement.lang as Lang) === "bn" ? "bn" : "en");
    setT(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);
  const setLang = useCallback((l: Lang) => { setL(l); document.documentElement.lang = l; try { localStorage.setItem("lm_lang", l); } catch {} }, []);
  const setTheme = useCallback((t: "dark" | "light") => { setT(t); document.documentElement.dataset.theme = t; try { localStorage.setItem("lm_theme", t); } catch {} }, []);
  const t = useCallback((k: Key) => DICT[lang][k] ?? DICT.en[k] ?? k, [lang]);
  return <C.Provider value={{ lang, setLang, theme, setTheme, t }}>{children}</C.Provider>;
}
