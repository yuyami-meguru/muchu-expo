"use client";

/*
 * v0.53.0（2026-12-18 ユーザー「23 周目も足す」）：かくれたしかけ（3 つめの「にらめっこ」は games/niramekko.tsx）。
 * - まいごの しろ（maigo）：ない ページ（404）で 見つけた しろと いっしょに ホームへ 来ると（lost-shiro.tsx が この タブに 目印を 残す）、
 *   しろが「ただいま！」と かけこんでくる。ひみつ と コイン 3 まい（コインは はじめの 1 回だけ）。はじめの 演出が 出ている あいだは、おわるまで 待つ
 * - おおきな しろ（ookina）：「文字を大きく」を つづけて おすと、2 回めから 下に しろが 出て、おすたびに 大きくなる（4 秒 おさないと 帰る）。
 *   6 回めで 画面いっぱいに（6 回＝ぐうすうなので、字の 大きさは はじめに もどっている）→ しぼんで ひみつ
 * 絵は どちらも さわれない（下の ボタンも 押せる）。動きを減らす設定の人には、動かさずに 出すだけ。
 * 残す所は localStorage の muchu-shikake53：{ v: 1, mPaid }
 * 手元（next dev）だけ：window.__muchuShikake53.maigo() / .ookina()
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Sprite } from "@/components/pixel/sprites";
import { MAIGO_KEY } from "./lost-shiro";
import { playNote } from "./secret-sound";
import { addCoins, emit, getSaved, unlock } from "./secret-store";
import "../secret-shikake53.css";

const KEY = "muchu-shikake53";
const MAIGO_COINS = 3;
const MAIGO_MS = 3600;
const WAIT_STEP_MS = 400;
const WAIT_MAX = 150; // 60 秒
/** おおきな しろ：しろの 大きさ（px。2 回め〜5 回め）・つづけて と 見る 間・画面いっぱいの 長さ */
const SIZES = [56, 92, 144, 210] as const;
const NEXT_WITHIN_MS = 4000;
const BIG_AT = 6;
const BIG_MS = 3400;
const SAYS = ["もっと？", "もっと もっと？", "わわわっ", "とまらないよ〜"] as const;
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function paidBefore(): boolean {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { mPaid?: unknown } | null;
    return !!v && typeof v === "object" && v.mPaid === true;
  } catch {
    return true; // 読めない ブラウザでは わたさない（読みこむたびに ふえないように）
  }
}
function savePaid(): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, mPaid: true }));
    return true;
  } catch {
    return false;
  }
}
/** 404 から つれて かえって 来たか */
function broughtHome(): boolean {
  try {
    return window.sessionStorage.getItem(MAIGO_KEY) === "1";
  } catch {
    return false;
  }
}
/** 目印は、むかえる ときに 消す（読みこみなおしても 2 回は 出ない） */
function clearMaigo() {
  try {
    window.sessionStorage.removeItem(MAIGO_KEY);
  } catch {
    // 消せなくても、ひみつは 1 回だけ
  }
}

export function SecretShikake53() {
  const [home, setHome] = useState(0);
  /** 0＝いない、1〜4＝だんだん 大きく、5＝画面いっぱい */
  const [size, setSize] = useState(0);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (f: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        timers.delete(t);
        f();
      }, ms);
      timers.add(t);
      return t;
    };
    const note = (list: readonly number[], kind: "bell" | "box" | "chip", step: number, v: number) => {
      if (getSaved().sound) list.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * step));
    };

    /* ───── まいごの しろ ───── */
    const welcome = () => {
      clearMaigo();
      const pay = !paidBefore();
      const kept = pay && savePaid();
      if (kept) addCoins(MAIGO_COINS);
      note([0, 4, 7, 12], "box", 0.12, 0.3);
      const say = () => emit({ type: "toast", title: "まいごの しろ、おうちに ついた！", sub: `つれて かえってくれて ありがとう${kept ? `。コイン +${MAIGO_COINS}` : ""}`, color: "#7fd0f5" });
      if (reduced()) say();
      else {
        setHome((h) => h + 1);
        later(() => setHome(0), MAIGO_MS);
        later(say, MAIGO_MS - 500);
      }
      later(() => unlock("maigo"), reduced() ? 2400 : MAIGO_MS + 900);
    };
    // はじめの 演出が 画面を おおっている あいだは 待つ
    const waitOpening = (n: number) => {
      if (n < WAIT_MAX && document.querySelector(".hs-open")) later(() => waitOpening(n + 1), WAIT_STEP_MS);
      else later(welcome, 700);
    };
    if (broughtHome()) waitOpening(0);

    /* ───── おおきな しろ ───── */
    let count = 0;
    let resetT = 0;
    let busy = false;
    const bye = () => {
      count = 0;
      setSize(0);
    };
    const press = () => {
      if (busy) return;
      count++;
      window.clearTimeout(resetT);
      if (count < BIG_AT) {
        if (count >= 2) {
          setSize(count - 1);
          note([(count - 2) * 4], "chip", 0, 0.2);
        }
        resetT = window.setTimeout(bye, NEXT_WITHIN_MS);
        return;
      }
      busy = true;
      setSize(SIZES.length + 1);
      note([0, 2, 4, 5, 7, 9, 11, 12], "box", 0.06, 0.3);
      later(() => {
        busy = false;
        bye();
        later(() => unlock("ookina"), 300);
      }, BIG_MS);
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.(".mx-textsize")) press();
    };
    document.addEventListener("click", onClick);

    if (process.env.NODE_ENV !== "production") (window as unknown as { __muchuShikake53?: unknown }).__muchuShikake53 = { maigo: welcome, ookina: press };
    return () => {
      document.removeEventListener("click", onClick);
      window.clearTimeout(resetT);
      for (const t of timers) window.clearTimeout(t);
      timers.clear();
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuShikake53?: unknown }).__muchuShikake53;
    };
  }, []);

  if (!home && !size) return null;
  const full = size > SIZES.length;
  return createPortal(
    <>
      {home ? (
        <div key={`m${home}`} className="hs-maigo" aria-hidden="true">
          <span className="hs-maigo-b">ただいま！</span>
          <Sprite name="shiro" size={72} className="hs-maigo-kid" />
        </div>
      ) : null}
      {size ? (
        <div className={full ? "hs-ookina is-full" : "hs-ookina"} aria-hidden="true">
          <span className="hs-ookina-b">{full ? "おおきく なりすぎた〜！" : SAYS[size - 1]}</span>
          <Sprite name="shiro" size={full ? 320 : SIZES[size - 1]} className="hs-ookina-kid" />
        </div>
      ) : null}
    </>,
    document.body,
  );
}
