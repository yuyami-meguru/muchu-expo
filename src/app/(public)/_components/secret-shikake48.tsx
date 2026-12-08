"use client";

/*
 * v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）：かくれたしかけ 2 つ（ふだんは何も出さない）。
 * - ふたごの しろ（futago）：このページを、同じ端末で もう 1 つ ひらくと（べつの タブ・まど）、両方に知らせ「しろが ふたり！？」。
 *   ひらいたときに BroadcastChannel で「いるよ」を送り、ほかのページが「いるよ」と返す（使えない古いブラウザでは起きない）。
 *   知らせは、それぞれのページで 1 回だけ
 * - ひとやすみ（yasumi）：このページを 見ている時間（タブを かくしている あいだは 数えない）が 30 分を こえると、
 *   しろが「ちょっと ひとやすみ しよう？」。読みこみ 1 回に 1 度だけ
 * 手元（next dev）だけ：window.__muchuShikake48.futago() / .yasumi()
 */
import { useEffect } from "react";
import { emit, unlock } from "./secret-store";

const stamp = () => performance.now();
const newId = () => Math.random().toString(36).slice(2);

/** ひとやすみまでの、見ている時間 */
const YASUMI_MS = 30 * 60_000;
/** 見ている時間を数え直す間かく */
const TICK_MS = 20_000;

type Msg = { t?: unknown; id?: unknown } | null;

export function SecretShikake48() {
  useEffect(() => {
    /* ───── ふたごの しろ ───── */
    const me = newId();
    let twinTold = false;
    const twin = (first: boolean) => {
      if (twinTold) return;
      twinTold = true;
      emit({
        type: "toast",
        title: first ? "しろが ふたり！？" : "もう 1\u00a0つの ページにも、しろが いるよ",
        sub: "おなじ しろが、べつの ページで こんにちは",
        color: "#ee82b4",
      });
      unlock("futago");
    };
    let ch: BroadcastChannel | null = null;
    try {
      ch = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("muchu-futago");
    } catch {
      ch = null;
    }
    const say = (t: "hi" | "yo") => {
      try {
        ch?.postMessage({ t, id: me });
      } catch {
        /* 送れなければ、なにもしない */
      }
    };
    if (ch) {
      ch.onmessage = (e: MessageEvent) => {
        const m = e.data as Msg;
        if (!m || typeof m !== "object" || m.id === me) return;
        if (m.t === "hi") {
          say("yo");
          twin(false);
        } else if (m.t === "yo") twin(true);
      };
      say("hi");
    }

    /* ───── ひとやすみ ───── */
    let seen = 0;
    let since = document.visibilityState === "visible" ? stamp() : -1;
    let rested = false;
    const rest = () => {
      if (rested) return;
      rested = true;
      emit({ type: "toast", title: "しろ「ちょっと ひとやすみ しよう？」", sub: "とおくを 見て、目を やすめてね", color: "#5fbe85" });
      unlock("yasumi");
    };
    const look = () => {
      const total = seen + (since >= 0 ? stamp() - since : 0);
      if (total >= YASUMI_MS) rest();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        if (since < 0) since = stamp();
      } else if (since >= 0) {
        seen += stamp() - since;
        since = -1;
      }
    };
    document.addEventListener("visibilitychange", onVis);
    const timer = window.setInterval(look, TICK_MS);

    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __muchuShikake48?: unknown }).__muchuShikake48 = { futago: () => twin(true), yasumi: rest };
    }
    return () => {
      if (ch) {
        ch.onmessage = null;
        ch.close();
      }
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(timer);
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuShikake48?: unknown }).__muchuShikake48;
    };
  }, []);
  return null;
}
