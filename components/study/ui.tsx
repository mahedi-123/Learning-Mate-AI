"use client";
import { fmt } from "@/lib/client";
export type Seek = (t: number) => void;
export const Ts = ({ t, seek, label }: { t: number; seek: Seek; label?: string }) => <button className="chip" onClick={() => seek(t)} title="Jump">{label ?? "▶ " + fmt(t)}</button>;
export const Loading = () => <div className="col"><div className="skel" /><div className="skel" style={{ width: "80%" }} /><div className="skel" style={{ width: "55%" }} /></div>;
export const Pct = ({ v }: { v: number }) => <div className="bar"><i style={{ width: `${Math.max(2, Math.min(100, v))}%` }} /></div>;
