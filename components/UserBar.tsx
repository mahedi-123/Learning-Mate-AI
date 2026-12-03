"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Top } from "./Shell";
import { useApp } from "./Providers";
import { api } from "@/lib/client";

export function useMe() {
  const [me, setMe] = useState<any>(null);
  useEffect(() => { api("/api/auth/me").then(setMe).catch(() => {}); }, []);
  return me;
}
export default function UserBar({ back }: { back?: boolean }) {
  const { t } = useApp(); const r = useRouter(); const me = useMe();
  async function out() { await api("/api/auth/logout", {}); r.replace("/login"); r.refresh(); }
  return (<Top home="/app">
    {back && <Link className="btn s" href="/app">← {t("library")}</Link>}
    {me?.user?.role === "admin" && <Link className="btn s" href="/admin">{t("admin")}</Link>}
    {me?.user && <span className="mut sm hide-sm" title={me.user.email}>{me.user.name}{me.usage ? ` · ${me.usage.used}/${me.usage.limit}` : ""}</span>}
    <button className="btn s" onClick={out}>{t("logout")}</button></Top>);
}
