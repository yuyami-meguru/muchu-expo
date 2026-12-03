"use client";

/*
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：ページの下の しろ（かくれたしかけ）。
 * ページのいちばん下まで行って、もっと下へ行こうとすると（指で何度も引っぱる・ホイールを回し続ける・下のキーを何度も押す）、
 * ページの下から、床下でねていた しろが のぞく。はじめてなら、ひみつ「ページの下の しろ」（yuka。hidden）。
 * - ふつうに いちばん下まで読んだだけでは起きない（下に着いてから、さらに 700px ぶん、4 秒のあいだに）
 * - もう一度起きるまで 20 秒。出ているあいだも、下のリンクやタブは押せる（さわれない絵）
 * - 動きを減らす設定の人には、動かさずに、少しのあいだ出すだけ
 * 手元（next dev）だけ：window.__muchuYuka() で、すぐに起こせる
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import { playNote } from "./secret-sound";
import { emit, getSaved, unlock } from "./secret-store";
import "../secret-yuka.css";

const stamp = () => performance.now();
/** 下に着いてから、引っぱる量（px）と、数える長さ */
const NEED = 700;
const WINDOW_MS = 4000;
const COOL_MS = 20_000;
/** 出しておく長さ（ねている → 気づく → もどる） */
const WAKE_MS = 1300;
const SHOW_MS = 4600;

/** ふとん */
const FUTON = [
  "..kkkkkkkkkkkkkkkkkkkkkkkk..",
  ".krrrrrwwrrrrrwwrrrrrwwrrrk.",
  "krrrrrrwwrrrrrwwrrrrrwwrrrrk",
  "krrrrrrrrrrrrrrrrrrrrrrrrrrk",
  "krrwwrrrrrwwrrrrrwwrrrrrwwrk",
  "krrwwrrrrrwwrrrrrwwrrrrrwwrk",
  "krrrrrrrrrrrrrrrrrrrrrrrrrrk",
  "kllllllllllllllllllllllllllk",
  ".kkkkkkkkkkkkkkkkkkkkkkkkkk.",
] as const;

export function SecretYuka() {
  const [phase, setPhase] = useState<"" | "sleep" | "awake">("");

  useEffect(() => {
    let sum = 0;
    let from = 0;
    let lastFire = -Infinity;
    let touchY: number | null = null;
    let t1 = 0;
    let t2 = 0;

    const atEnd = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3;
    const fire = () => {
      const now = stamp();
      if (now - lastFire < COOL_MS) return;
      lastFire = now;
      sum = 0;
      setPhase("sleep");
      const sound = getSaved().sound;
      if (sound) playNote({ n: -12, kind: "pluck", v: 0.4 });
      t1 = window.setTimeout(() => {
        setPhase("awake");
        if (sound) [4, 9, 16].forEach((n, i) => playNote({ n, kind: "chip", v: 0.35 }, undefined, undefined, i * 0.08));
      }, WAKE_MS);
      // 知らせは、しろが もどってから（かぶらないように）
      t2 = window.setTimeout(() => {
        setPhase("");
        emit({ type: "toast", title: "しろ「わっ、みつかった！」", sub: "ページの下で、ねていたみたい", color: "#ee82b4" });
        unlock("yuka");
      }, SHOW_MS);
    };
    const pull = (px: number) => {
      const now = stamp();
      if (now - from > WINDOW_MS) {
        from = now;
        sum = 0;
      }
      sum += px;
      if (sum >= NEED) fire();
    };
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 0 && atEnd()) pull(Math.min(120, e.deltaY * (e.deltaMode === 1 ? 24 : 1)));
    };
    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (touchY === null || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      if (y < touchY && atEnd()) pull(touchY - y);
      touchY = y;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (["ArrowDown", "PageDown", "End", " "].includes(e.key) && atEnd() && !(e.target as Element | null)?.closest?.("button, input, select, textarea, [role='grid'], [role='application']")) pull(110);
    };
    const opt = { passive: true } as const;
    window.addEventListener("wheel", onWheel, opt);
    window.addEventListener("touchstart", onTouchStart, opt);
    window.addEventListener("touchmove", onTouchMove, opt);
    window.addEventListener("keydown", onKey);
    const dev = process.env.NODE_ENV !== "production";
    const w = window as unknown as { __muchuYuka?: () => void };
    if (dev) w.__muchuYuka = fire;
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKey);
      if (dev) delete w.__muchuYuka;
    };
  }, []);

  if (!phase) return null;
  return createPortal(
    <div className={`hs-yk is-${phase}`} aria-hidden="true">
      <div className="hs-yk-in">
        <span className="hs-yk-kid">
          <Sprite name="shiro" size={72} />
        </span>
        <span className="hs-yk-futon">
          <Pixels rows={FUTON} size={140} />
        </span>
        <span className="hs-yk-say">{phase === "sleep" ? "すやすや…" : "わっ！"}</span>
      </div>
    </div>,
    document.body,
  );
}
