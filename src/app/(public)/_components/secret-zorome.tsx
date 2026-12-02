"use client";

/*
 * v0.43.0（2026-12-02 ユーザー「13 周目も足す」）：ぞろ目の時間（かくれたしかけ）。
 * 見る人の端末の時計で、数字がぜんぶ同じ時刻（1:11・2:22・3:33・4:44・5:55・11:11・22:22・0:00）のあいだに、
 * ひみつのホームを開いている（または開く）と、知らせ「いま 11:11！」。はじめてなら、ひみつ「ぞろ目の時間」（zorome。hidden）。
 * - ふだんは何も出さない（15 秒ごとに時計を見るだけ）。画面を見ていないとき（タブを隠しているあいだ）は出さない
 * - 1 つの時刻につき、知らせは 1 回だけ（その読みこみのあいだ）
 * 手元（next dev）だけ：window.__muchuZoro("11:11") で、その時刻になったことにする
 */
import { useEffect } from "react";
import { emit, unlock } from "./secret-store";

/** 時計を見る間かく */
const TICK_MS = 15_000;

/** その時刻がぞろ目か（「11:11」「5:55」「0:00」など。時は 0 を付けない） */
export function zorome(h: number, m: number): string | null {
  const s = `${h}:${String(m).padStart(2, "0")}`;
  const digits = s.replace(":", "");
  return new Set(digits).size === 1 ? s : null;
}

export function SecretZorome() {
  useEffect(() => {
    let timer = 0;
    let told = "";
    const tell = (label: string) => {
      if (told === label) return;
      told = label;
      emit({ type: "toast", title: `いま ${label}！`, sub: "数字が ぜんぶ 同じ、ぞろ目の時間です", color: "#f7d03a" });
      unlock("zorome");
    };
    const look = () => {
      if (document.visibilityState === "visible") {
        const d = new Date();
        const z = zorome(d.getHours(), d.getMinutes());
        if (z) tell(z);
      }
      timer = window.setTimeout(look, TICK_MS);
    };
    const first = window.setTimeout(look, 1200);
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      const d = new Date();
      const z = zorome(d.getHours(), d.getMinutes());
      if (z) tell(z);
    };
    document.addEventListener("visibilitychange", onVis);

    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __muchuZoro?: (t: string) => void }).__muchuZoro = (t) => {
        const [h, m] = t.split(":").map(Number);
        const z = zorome(h, m);
        if (z) tell(z);
      };
    }
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuZoro?: unknown }).__muchuZoro;
    };
  }, []);
  return null;
}
