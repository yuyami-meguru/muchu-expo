"use client";

/*
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：見えていない章の、くり返す動き（CSS のアニメーション）を止めておく。
 * 章が 30 をこえて、見えていない所のアニメーションも動き続けていた（スマホの電池と、いま遊んでいる所のなめらかさのため）。
 * 画面から 2 割より外に出た章に data-off を付ける（secret-calm.css）。もどってくると、続きから動く。JavaScript の動き（rAF）は、それぞれの章が止める
 */
import { useEffect } from "react";
import "../secret-calm.css";

const IS = "section, .hm-marquee";

export function SecretCalm() {
  useEffect(() => {
    const main = document.querySelector("main");
    if (!main || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) e.target.toggleAttribute("data-off", !e.isIntersecting);
      },
      { rootMargin: "20% 0px" },
    );
    for (const el of main.children) if (el.matches(IS)) io.observe(el);
    // 章は、あとから組み立てたものに入れかわる（secret-later.tsx）
    const mo = new MutationObserver((ms) => {
      for (const m of ms) {
        m.removedNodes.forEach((n) => n instanceof Element && io.unobserve(n));
        m.addedNodes.forEach((n) => n instanceof Element && n.matches(IS) && io.observe(n));
      }
    });
    mo.observe(main, { childList: true });
    return () => {
      mo.disconnect();
      io.disconnect();
      main.querySelectorAll(":scope > [data-off]").forEach((el) => el.removeAttribute("data-off"));
    };
  }, []);
  return null;
}
