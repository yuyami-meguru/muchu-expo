"use client";

/*
 * v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）：お正月モードの「いま」を、ひみつのホームの 部品に わたす。
 * - 日づけは 見る人の 端末の 時計（読みこんだ すぐは サーバーの 日本時間）。0 時を こえると、開いた ままでも かわる（secret-day.ts）
 * - 見本（/?oshogatsu=ganjitsu など。lib/oshogatsu.ts）：その 日の その 時刻から うごきだす 時計で 見る。
 *   空（secret-sky.tsx）・カウントダウン（secret-newyear.tsx）・行事の日（secret-gyoji.tsx）も この 時計に あわせる（previewNow）。
 *   ほかの 遊び（todayKey を 使う もの）は、ほんとうの 日づけの まま（記録が まざらないように）
 * - かざりを しまう：クッキー hs-ny-off（サーバーが はじめから ふだんの 表紙で 描く）。喪中の 人も、いつもどおり 遊べるように
 * - 1/1〜7 の あいだ、上の 帯の 下に 紅白の 線（.shell-pub に is-nyx。はじめは layout.tsx が つける）
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { NY_OFF_COOKIE, nyPhaseOf, nyPreviewOf, nyYearOf, type NyPhase, type NyPreviewId } from "@/lib/oshogatsu";
import { useDay } from "./secret-day";
import { todayKey } from "./secret-store";

export type Ny = {
  /** YYYY-MM-DD */
  day: string;
  phase: NyPhase;
  /** むかえる 年 */
  year: number;
  /** 見本を 見て いる */
  preview: NyPreviewId | null;
  /** かざりを しまって いる */
  off: boolean;
  /** お正月モードの 日で、しまって いない */
  on: boolean;
  setOff: (v: boolean) => void;
};
const NONE: Ny = { day: "", phase: "none", year: 0, preview: null, off: false, on: false, setOff: () => {} };
const Ctx = createContext<Ny>(NONE);
export const useNy = () => useContext(Ctx);

const stamp = () => Date.now();
/** 見本の 時計が うごきだした とき（おなじ 読みこみの あいだは つづく） */
const run = { q: "", at: 0 };
/** 見本の いまの 時刻（ミリ秒）。見本で ない ときは null */
export function previewNow(): number | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search).get("oshogatsu");
  const p = q ? nyPreviewOf(q, todayKey()) : null;
  if (!p) return null;
  const now = stamp();
  if (run.q !== p.id) {
    run.q = p.id;
    run.at = now;
  }
  return new Date(`${p.day}T${p.time}`).getTime() + (now - run.at);
}
const previewDay = () => {
  const t = previewNow();
  return t === null ? "" : todayKey(new Date(t));
};
const everyHalf = (cb: () => void) => {
  const t = window.setInterval(cb, 500);
  return () => window.clearInterval(t);
};
const never = () => () => {};
const blank = () => "";

/** かざりを しまって いるか（部品の 外＝時計の 中などから） */
export const nyIsOff = () => new RegExp(`(?:^|;\\s*)${NY_OFF_COOKIE}=1`).test(document.cookie);

export function NyProvider({ serverDay, preview, serverOff, children }: { serverDay: string; preview: NyPreviewId | null; serverOff: boolean; children: ReactNode }) {
  const mine = useDay();
  const shown = useSyncExternalStore(preview ? everyHalf : never, preview ? previewDay : blank, blank);
  const [off, setOffState] = useState(serverOff);
  const day = (preview ? shown : mine) || serverDay;

  const setOff = useCallback(
    (v: boolean) => {
      setOffState(v);
      // 見本の あいだは おぼえない
      if (preview) return;
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${NY_OFF_COOKIE}=${v ? 1 : 0}; path=/; max-age=${v ? 60 * 60 * 24 * 20 : 0}; SameSite=Lax${secure}`;
    },
    [preview],
  );
  const value = useMemo<Ny>(() => {
    const phase = nyPhaseOf(day);
    return { day, phase, year: nyYearOf(day), preview, off, on: phase !== "none" && !off, setOff };
  }, [day, preview, off, setOff]);

  const kouhaku = value.on && value.phase === "shogatsu";
  useEffect(() => {
    const el = document.querySelector(".shell-pub");
    el?.classList.toggle("is-nyx", kouhaku);
    return () => {
      if (preview) el?.classList.remove("is-nyx");
    };
  }, [kouhaku, preview]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
