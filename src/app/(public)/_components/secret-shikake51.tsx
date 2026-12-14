"use client";

/*
 * v0.51.0（2026-12-14 ユーザー「21 周目も足す」）：しかけ 2 つ（3 つめの「かくれんぼ名人」は secret-hide.tsx）。
 * - 100 m の さんぽ（kyori）：このページを スクロールした きょりを たしていき、ぜんぶで 100 m に なったら（CSS の 1px は 1/96 インチ＝0.2646 mm。100 m は 377,953px）。
 *   メニューから 飛んだときや、章を 組み立てて ずれを 合わせた 自動の 動き（secret-later-core.ts の autoScrolling）は 数えない。
 *   1 回の 動きは 2,000px まで（いっきに とぶ キーなどで ふえすぎない）。10 m・50 m で とちゅうの 知らせ。
 *   きょりは その端末だけに 残す（localStorage の muchu-kyori：{ v: 1, px }。3 秒ごとと、ページを はなれるときに 書く）
 * - 8 の 日（hachi）：8 の つく 日（8・18・28 日）に 来ると、8 色の リボンが 上を とおって、コイン 8 まい（その日 1 回。muchu-hachi：{ v: 1, day }）。ひみつも
 * 動きを減らす設定の人には、知らせと、ひみつだけ。手元（next dev）だけ：window.__muchuShikake51.kyori() / .walk(px) / .hachi()
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { autoScrolling } from "./secret-later-core";
import { playNote } from "./secret-sound";
import { addCoins, emit, getSaved, todayKey, unlock } from "./secret-store";
import "../secret-shikake51.css";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** CSS の 1px は 1/96 インチ。1 m は 3,779.5px */
const PX_PER_M = 96 / 0.0254;
const GOAL_M = 100;
const MARKS_M = [10, 50] as const;
/** 1 回の スクロールで 数える いちばん 大きな はば */
const STEP_MAX = 2000;
const SAVE_MS = 3000;
const KYORI = "muchu-kyori";
const HACHI = "muchu-hachi";
const HACHI_DELAY = 2600;
const RIBBON_MS = 2600;
const HACHI_COINS = 8;
const COLORS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;

function readPx(): number {
  try {
    const raw = window.localStorage.getItem(KYORI);
    const v = raw ? (JSON.parse(raw) as { px?: unknown }) : null;
    const px = v && typeof v.px === "number" && Number.isFinite(v.px) ? v.px : 0;
    return Math.max(0, Math.min(px, 1e10));
  } catch {
    return 0;
  }
}
function writePx(px: number) {
  try {
    window.localStorage.setItem(KYORI, JSON.stringify({ v: 1, px: Math.round(px) }));
  } catch {
    /* 残せなくても、この 読みこみの あいだは 数える */
  }
}
function hachiDay(): string {
  try {
    const raw = window.localStorage.getItem(HACHI);
    const v = raw ? (JSON.parse(raw) as { day?: unknown }) : null;
    return v && typeof v.day === "string" ? v.day : "";
  } catch {
    return "";
  }
}
/** 残せたら true（残せない ブラウザでは、コインは わたさない＝読みこむたびに ふえないように） */
function setHachiDay(day: string): boolean {
  try {
    window.localStorage.setItem(HACHI, JSON.stringify({ v: 1, day }));
    return true;
  } catch {
    return false;
  }
}
const isHachi = (day: string) => Number(day.slice(8, 10)) % 10 === 8;

export function SecretShikake51() {
  const [ribbon, setRibbon] = useState(0);

  useEffect(() => {
    /* ───── 100 m の さんぽ ───── */
    let px = readPx();
    let dirty = false;
    let saveT = 0;
    let lastY = window.scrollY;
    const save = () => {
      saveT = 0;
      if (!dirty) return;
      dirty = false;
      writePx(px);
    };
    const walk = (d: number) => {
      const before = px / PX_PER_M;
      px += d;
      const after = px / PX_PER_M;
      dirty = true;
      if (!saveT) saveT = window.setTimeout(save, SAVE_MS);
      for (const m of MARKS_M) if (before < m && after >= m) emit({ type: "toast", title: `${m} m ぶん スクロールした！`, sub: "しろと いっしょに、ページの さんぽ中", color: "#5fbe85" });
      if (after < GOAL_M) return;
      if (before < GOAL_M) {
        emit({ type: "toast", title: `${GOAL_M} m ぶん スクロールした！`, sub: "しろと いっしょに、100 m の さんぽ", color: "#5fbe85" });
        if (getSaved().sound) SCALE.forEach((n, i) => playNote({ n, kind: "pluck", v: 0.2 }, undefined, undefined, i * 0.07));
      }
      // ノートを 白紙に もどしたあとも、100 m を こえて いれば つぎの スクロールで また 見つかる
      unlock("kyori");
    };
    const onScroll = () => {
      const y = window.scrollY;
      const d = Math.abs(y - lastY);
      lastY = y;
      if (!d || autoScrolling()) return;
      walk(Math.min(d, STEP_MAX));
    };
    const onLeave = () => {
      window.clearTimeout(saveT);
      saveT = 0;
      save();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") onLeave();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onLeave);
    document.addEventListener("visibilitychange", onVis);

    /* ───── 8 の 日 ───── */
    let ribbonT = 0;
    const hachi = (force = false) => {
      const day = todayKey();
      if (!force && !isHachi(day)) return;
      if (hachiDay() !== day || force) {
        const paid = setHachiDay(day);
        if (paid) addCoins(HACHI_COINS);
        emit({ type: "toast", title: "きょうは 8 の 日！", sub: paid ? `8 色の 白紙の 日。コイン +${HACHI_COINS}` : "8 色の 白紙の 日", color: "#8e7cf0" });
        if (getSaved().sound) SCALE.forEach((n, i) => playNote({ n, kind: "bell", v: 0.16 }, undefined, undefined, i * 0.09));
        if (!reduced()) {
          setRibbon((r) => r + 1);
          window.clearTimeout(ribbonT);
          ribbonT = window.setTimeout(() => setRibbon(0), RIBBON_MS);
        }
      }
      unlock("hachi");
    };
    const hachiT = window.setTimeout(() => hachi(), HACHI_DELAY);

    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __muchuShikake51?: unknown }).__muchuShikake51 = {
        kyori: () => ({ px: Math.round(px), m: Math.round((px / PX_PER_M) * 10) / 10 }),
        walk: (d: number) => walk(Math.max(0, d)),
        hachi: () => hachi(true),
      };
    }
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onLeave);
      document.removeEventListener("visibilitychange", onVis);
      onLeave();
      window.clearTimeout(hachiT);
      window.clearTimeout(ribbonT);
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuShikake51?: unknown }).__muchuShikake51;
    };
  }, []);

  if (!ribbon) return null;
  return createPortal(
    <div key={ribbon} className="hs-hachi" aria-hidden="true">
      {COLORS.map((c, i) => (
        <span key={c} className="hs-hachi-band" style={{ background: c, animationDelay: `${i * 70}ms` }} />
      ))}
      <span className="hs-hachi-n">8</span>
    </div>,
    document.body,
  );
}
