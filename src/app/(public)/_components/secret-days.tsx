"use client";

import { useEffect, useState } from "react";
import { useNy } from "./oshogatsu-core";

/*
 * 表紙の「あの日から N 日」（v0.32.1）。v0.35.0：押すと、終わってから（11/28 14:00）の時間を、秒まで数えて動かす（もう一度押すと元に）。
 * 2026-11-30 ユーザー「5 周目も足す」
 * v0.54.0：開いたまま 0 時をこえたとき（お正月モードで表紙がかわるとき）も、日数が進む
 */
const THAT_DAY = Date.parse("2026-11-28");
/** day：YYYY-MM-DD */
function daysText(day: string) {
  const n = Math.max(1, Math.round((Date.parse(day) - THAT_DAY) / 86_400_000));
  return n === 7 ? "あの日から 1 週間" : n === 30 ? "あの日から 1 か月" : n === 365 ? "あの日から 1 年" : `あの日から ${n} 日`;
}
const pad = (n: number) => String(n).padStart(2, "0");
function since(closeAt: number) {
  const ms = Math.max(0, Date.now() - closeAt);
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 86400)} 日 ${Math.floor((s % 86400) / 3600)} 時間 ${pad(Math.floor((s % 3600) / 60))} 分 ${pad(s % 60)} 秒`;
}

export function DaysChip({ closeAt }: { closeAt: number }) {
  const { day } = useNy();
  const [live, setLive] = useState<string | null>(null);
  const on = live !== null;

  // 動かしているあいだだけ、1 秒ごとに数え直す
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setLive(since(closeAt)), 1000);
    return () => clearInterval(t);
  }, [on, closeAt]);

  const toggle = () => {
    const next = on ? null : since(closeAt);
    setLive(next);
  };

  return (
    <button type="button" className={on ? "hs-days is-live" : "hs-days"} aria-pressed={on} onClick={toggle}>
      {on ? `終わってから ${live}` : daysText(day)}
    </button>
  );
}
