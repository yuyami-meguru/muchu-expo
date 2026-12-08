"use client";

/*
 * v0.49.0（2026-12-08 ユーザー「19 周目も足す」）：かくれたしかけ「きょう 3 回め」（sankai。hidden）。
 * おなじ日（見ている人の端末の日づけ）に、このページを 3 回 ひらくと（読みこみ直しも 1 回と数える）、知らせ「きょう 3 回めの ひみつのホーム！」。
 * - 数えるのは、その端末だけ（localStorage の muchu-visit：{ day, n }）。使えないブラウザでは、なにも起きない
 * - 読みこみ 1 回につき 1 回だけ数える（手元の開発用の二重の呼び出しでも ふえないよう、モジュールの中に しるし）
 * 手元（next dev）だけ：window.__muchuSankai()
 */
import { useEffect } from "react";
import { emit, todayKey, unlock } from "./secret-store";

const KEY = "muchu-visit";
/** 知らせを出す回数 */
const NTH = 3;
/** この読みこみで、もう数えたか・知らせを これから出すか */
let counted = false;
let due = false;

function countVisit(): number {
  const day = todayKey();
  try {
    const raw = window.localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as { day?: unknown; n?: unknown }) : null;
    const same = !!v && v.day === day && typeof v.n === "number" && Number.isFinite(v.n);
    const n = same ? Math.min(999, Math.max(0, Math.trunc(v.n as number))) + 1 : 1;
    window.localStorage.setItem(KEY, JSON.stringify({ day, n }));
    return n;
  } catch {
    return 0;
  }
}

export function SecretShikake49() {
  useEffect(() => {
    const tell = () => {
      emit({ type: "toast", title: `きょう ${NTH}\u00a0回めの ひみつのホーム！`, sub: "なんども 来てくれて ありがとう", color: "#f39a2b" });
      unlock("sankai");
    };
    if (!counted) {
      counted = true;
      due = countVisit() === NTH;
    }
    // 手元の開発用の二重の呼び出し（つけて・はずして・またつける）でも、知らせは 1 回出る
    const t = due
      ? window.setTimeout(() => {
          due = false;
          tell();
        }, 2200)
      : 0;
    if (process.env.NODE_ENV !== "production") (window as unknown as { __muchuSankai?: () => void }).__muchuSankai = tell;
    return () => {
      window.clearTimeout(t);
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuSankai?: unknown }).__muchuSankai;
    };
  }, []);
  return null;
}
