"use client";

/*
 * v0.43.0（2026-12-02 ユーザー「13 周目も足す」）：ゆらゆら（かくれたしかけ）。
 * ページを、はやく上下に何度もうごかす（スクロールの向きが 8 回かわる・5 秒のあいだ・1 回ごとに 80px 以上）と、
 * しろの目がまわって、ページがゆらゆらする。はじめてなら、ひみつ「ゆらゆら」（yurayura。hidden）。
 * - ふつうに読むスクロールでは起きない（向きがかわる回数で見ている）。横の動きは見ない
 * - 動きを減らす設定の人には、ゆれない（知らせと、ひみつだけ）
 * - つづけて起きないよう、20 秒あける
 * 手元（next dev）だけ：window.__muchuYura() で、すぐに起こせる
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Sprite } from "@/components/pixel/sprites";
import { emit, unlock } from "./secret-store";
import "../secret-yurayura.css";

const stamp = () => performance.now();

/** 1 回の「むきがかわる」と数える、うごいた幅（px） */
const TURN_PX = 80;
/** 数える長さと、必要な回数 */
const WINDOW_MS = 5000;
const NEED = 8;
/** つぎまでの間 */
const COOL_MS = 20_000;
/** ゆれている長さ */
const SHAKE_MS = 1900;

export function SecretYurayura() {
  const [shown, setShown] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    // いまの向き（1 下・-1 上・0 決まっていない）と、その向きでいちばん先の位置
    let dir = 0;
    let ext = window.scrollY;
    let turns: number[] = [];
    let lastFire = -Infinity;
    const list = timers.current;

    const fire = () => {
      const now = stamp();
      if (now - lastFire < COOL_MS) return;
      lastFire = now;
      turns = [];
      emit({ type: "toast", title: "しろ「めが まわる〜」", sub: "ページを、ゆらゆら しすぎました", color: "#ee82b4" });
      unlock("yurayura");
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      // ゆらすのは、いま見えている章だけ（ぜんぶをゆらすと、長いページでは重いので）
      const vh = window.innerHeight;
      const near = [...document.querySelectorAll<HTMLElement>("main > section")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.bottom > -0.3 * vh && r.top < 1.3 * vh;
      });
      const root = document.documentElement;
      root.classList.add("hs-yura");
      near.forEach((el) => el.classList.add("hs-yura-on"));
      setShown(true);
      list.push(
        window.setTimeout(() => {
          root.classList.remove("hs-yura");
          near.forEach((el) => el.classList.remove("hs-yura-on"));
          setShown(false);
        }, SHAKE_MS),
      );
    };
    // 向きがかわった（前の向きに 80px 以上うごいてから、反対へ 80px 以上）
    const turned = () => {
      const now = stamp();
      turns = turns.filter((t) => now - t < WINDOW_MS);
      turns.push(now);
      if (turns.length >= NEED) fire();
    };
    const onScroll = () => {
      const y = window.scrollY;
      if (dir === 0) {
        if (Math.abs(y - ext) >= TURN_PX) {
          dir = y > ext ? 1 : -1;
          ext = y;
        }
        return;
      }
      if (dir === 1) {
        if (y >= ext) ext = y;
        else if (ext - y >= TURN_PX) {
          dir = -1;
          ext = y;
          turned();
        }
      } else if (y <= ext) ext = y;
      else if (y - ext >= TURN_PX) {
        dir = 1;
        ext = y;
        turned();
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    if (process.env.NODE_ENV !== "production") (window as unknown as { __muchuYura?: () => void }).__muchuYura = fire;
    return () => {
      window.removeEventListener("scroll", onScroll);
      list.forEach((t) => window.clearTimeout(t));
      list.length = 0;
      document.documentElement.classList.remove("hs-yura");
      document.querySelectorAll(".hs-yura-on").forEach((el) => el.classList.remove("hs-yura-on"));
      if (process.env.NODE_ENV !== "production") delete (window as unknown as { __muchuYura?: unknown }).__muchuYura;
    };
  }, []);

  if (!shown) return null;
  return createPortal(
    <div className="hs-yura-pop" aria-hidden="true">
      <Sprite name="shiro" size={84} className="hs-yura-kid" />
      <span className="hs-yura-star">★</span>
      <span className="hs-yura-star is-2">★</span>
      <span className="hs-yura-star is-3">★</span>
    </div>,
    document.body,
  );
}
