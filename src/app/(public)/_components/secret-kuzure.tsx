"use client";

import { useEffect } from "react";
import { getSaved, primeAudio, unlock } from "./secret-store";
import { playNote } from "./secret-sound";

/*
 * ページがくずれる（v0.40.0。2026-12-01 ユーザー「10 周目も足す」）。かくれたしかけ（ひみつ「ページがくずれた」・hidden）。
 * ひみつのホームの、なにもない所（ボタンや遊びの上ではない所）を、すばやく 10 回たたくと、
 * 画面に見えている字や絵がばらばらに落ちて、下にたまる。少しすると、巻きもどすように元の場所へもどる。
 * - 落ちるのは見えている所だけ（画面の外は動かさない）。動いているあいだ（4 秒ほど）は、画面を動かせない
 * - 動きを減らす設定の人には、落とさずに、ページを一瞬うすくするだけ
 * - たたいて遊ぶ章・描く章・楽器の章の中では数えない（遊んでいるときに起きないように）
 * - 何も表示しない部品（画面に出すものはない）。ページに 1 つだけ置く
 */

/** 何回たたくか・たたく間（これより空いたら数え直し） */
const TAPS = 10;
const GAP_MS = 450;
/** 動かす字や絵の数の上限（多すぎると重い） */
const MAX_PIECES = 80;
/** 落ちる・たまる・もどる の時刻（ミリ秒） */
const REWIND_AT = 3300;
const REWIND_MS = 900;
const DONE_AT = REWIND_AT + REWIND_MS + 420;

/** 押せるもの（ここをたたいても数えない。数え直し） */
const INTERACTIVE =
  "a, button, input, select, textarea, label, summary, details, canvas, video, audio, [role='button'], [role='slider'], [role='switch'], [role='dialog'], [contenteditable], [tabindex]:not([tabindex='-1'])";
/** たたいて遊ぶ章・描く章・楽器の章（ここでは数えない） */
const PLAY_AREAS = ".hs-sm, .hs-dr, .hs-kr, .hs-sg, .hs-kc, .hs-mg, .hs-ah, .hs-ro, .hs-rv, .hs-gd, .hs-od, .hs-pg, .hs-ks, .hs-lg, .hs-fs, .hs-tw, .hs-pp, .hs-nz, .hs-oa, .hs-pb, .hs-mz, .hs-sr, .hs-cr, .hs-kd, .hs-hk, .hs-gm, .hs-sn, .hs-kt, .hs-tk, .hs-hn, .hs-oh, .hs-os, .hs-tn, .hs-ng, .hs-mn, .hs-mo, .hs-do, .hs-hf, .hs-dk, .hs-yd, .hs-kg, .hs-og, .hs-pr, .hs-ko, .hs-gs, .hs-hy, .hs-ok, .hs-sk, .hs-kb, .hs-tb, .hs-hc, .hs-dg, .hs-un, .hs-mr, .hs-my, .hs-ke, .hs-nk, .hs-tj, .hs-jk, .hs-hm, .nyx-dana, .nyx-panel, .hs-jp, .hs-rh, .hs-paint, .hs-fr, .hs-fk, .hs-mt, .hs-mc, .hs-band, .hs-mb, .hs-bc, .hs-open";
/** 画面を動かすキー（動いているあいだは止める） */
const SCROLL_KEYS = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"]);

const stamp = () => performance.now();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

type Piece = {
  el: HTMLElement | SVGSVGElement;
  /** はじめの中心（画面の座標）と半分の大きさ */
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** かたむき（度）と、回る速さ（度/秒） */
  a: number;
  va: number;
  /** 落ちはじめるまで（ミリ秒） */
  delay: number;
  /** 着いた床の高さ（着くまでは null） */
  floor: number | null;
  /** もとの style（終わったら、ここにもどす） */
  keep: { transform: string; transformOrigin: string; transition: string; willChange: string; animation: string };
};

/** 画面に見えている字や絵を、外の大きな箱から順に小さく分けて選ぶ（小さければそのまま 1 つ、大きければ中を見る） */
function pick(root: Element): (HTMLElement | SVGSVGElement)[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const out: (HTMLElement | SVGSVGElement)[] = [];
  const walk = (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (out.length >= MAX_PIECES) return;
      const isSvg = c instanceof SVGSVGElement;
      if (!(c instanceof HTMLElement) && !isSvg) continue;
      const cs = getComputedStyle(c);
      if (cs.display === "contents") {
        walk(c);
        continue;
      }
      if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed" || cs.position === "sticky") continue;
      const r = c.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
      const small = r.width * r.height <= vw * vh * 0.18 && r.height <= vh * 0.35;
      // 中を切りとる箱（カードなど）は、中だけ落ちると箱の中で消えるので、少し大きくても箱ごと落とす
      const clips = cs.overflowX !== "visible" || cs.overflowY !== "visible";
      const clipBox = clips && r.width * r.height <= vw * vh * 0.4 && r.height <= vh * 0.6;
      if (small || clipBox || isSvg || c.children.length === 0) {
        if (r.height <= vh * 0.6) out.push(c);
      } else walk(c);
    }
  };
  walk(root);
  return out;
}

/** 落ちて、たまって、もどる。終わったら done を呼ぶ */
function collapse(main: HTMLElement, done: () => void) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const sound = getSaved().sound;
  const els = pick(main);
  if (!els.length) {
    done();
    return () => {};
  }
  const pieces: Piece[] = els.map((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const small = r.width * r.height < 6000;
    return {
      el,
      cx,
      cy,
      hw: r.width / 2,
      hh: r.height / 2,
      x: cx,
      y: cy,
      vx: rand(-90, 90) + (cx - vw / 2) * 0.2,
      vy: rand(-140, 0),
      a: 0,
      va: rand(-1, 1) * (small ? 260 : 90),
      // 下の方から先にくずれる
      delay: Math.max(0, (1 - cy / vh) * 420) + rand(0, 140),
      floor: null,
      keep: { transform: el.style.transform, transformOrigin: el.style.transformOrigin, transition: el.style.transition, willChange: el.style.willChange, animation: el.style.animation },
    };
  });
  for (const p of pieces) {
    p.el.style.transition = "none";
    p.el.style.transformOrigin = "50% 50%";
    p.el.style.willChange = "transform";
    // CSS のアニメーションで transform を動かしているもの（ゆれる小物など）は、止めないと落ちない
    if (getComputedStyle(p.el).animationName !== "none") p.el.style.animation = "none";
  }

  // 床は、下に貼り付いたメニューの帯（スマホ）の上
  const base = vh - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tabbar-h")) || 0);
  // 下にたまった高さ（横 16px ごと）。あとから落ちたものは、先に着いたものの上に少し乗る（重なってよい。高さは画面の 3 割まで）
  const BIN = 16;
  const pile = new Float32Array(Math.ceil(vw / BIN) + 1);
  const PILE_MAX = vh * 0.3;
  const floorAt = (x0: number, x1: number) => {
    let m = 0;
    for (let i = Math.max(0, Math.floor(x0 / BIN)); i <= Math.min(pile.length - 1, Math.floor(x1 / BIN)); i++) m = Math.max(m, pile[i]);
    return base - m;
  };
  const G = 2600;
  let thuds = 0;
  let raf = 0;
  let timer = 0;
  let rewound = false;
  let finished = false;
  const t0 = stamp();
  let last = t0;

  if (sound) playNote({ n: -12, kind: "swish", v: 0.9 });

  const step = () => {
    const now = stamp();
    const elapsed = now - t0;
    // 1 こまで進める時間（タブを戻したときなどに、いっきに飛ばないように）
    let left = Math.min(0.05, (now - last) / 1000);
    last = now;
    while (left > 0) {
      const dt = Math.min(1 / 120, left);
      left -= dt;
      for (const p of pieces) {
        if (elapsed < p.delay) continue;
        p.vy += G * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += p.va * dt;
        const rad = (p.a * Math.PI) / 180;
        const c = Math.abs(Math.cos(rad));
        const s = Math.abs(Math.sin(rad));
        const ey = p.hh * c + p.hw * s;
        const ex = p.hw * c + p.hh * s;
        // 左右のかべ
        if (p.x - ex < 0) {
          p.x = ex;
          p.vx = Math.abs(p.vx) * 0.5;
        } else if (p.x + ex > vw) {
          p.x = vw - ex;
          p.vx = -Math.abs(p.vx) * 0.5;
        }
        const fl = p.floor ?? floorAt(p.x - ex, p.x + ex);
        if (p.y + ey >= fl) {
          p.y = fl - ey;
          if (p.floor === null) {
            // はじめて着いた：その床に決めて、たまった高さに足す
            p.floor = fl;
            for (let i = Math.max(0, Math.floor((p.x - ex) / BIN)); i <= Math.min(pile.length - 1, Math.floor((p.x + ex) / BIN)); i++) {
              pile[i] = Math.max(pile[i], Math.min(PILE_MAX, base - fl + ey * 0.5));
            }
            if (sound && thuds < 14) {
              thuds++;
              playNote({ n: -14 + Math.floor(rand(0, 7)), kind: "pop", v: 0.5 });
            }
          }
          if (p.vy > 140) {
            p.vy = -p.vy * 0.3;
            p.va *= 0.55;
            p.vx *= 0.7;
          } else {
            p.vy = 0;
            p.vx *= 0.86;
            p.va *= 0.82;
          }
        }
      }
    }
    for (const p of pieces) p.el.style.transform = `translate(${(p.x - p.cx).toFixed(1)}px, ${(p.y - p.cy).toFixed(1)}px) rotate(${p.a.toFixed(1)}deg)`;
    if (elapsed < REWIND_AT) raf = window.requestAnimationFrame(step);
    else rewind();
  };

  /** 巻きもどす（上のものから順に、ばねのように元の場所へ） */
  const rewind = () => {
    if (rewound) return;
    rewound = true;
    if (sound) [0, 2, 4, 5, 7, 9, 11, 12].forEach((n, i) => playNote({ n, kind: "chip", v: 0.32 }, undefined, undefined, 0.15 + i * 0.06));
    for (const p of pieces) {
      p.el.style.transition = `transform ${REWIND_MS}ms cubic-bezier(.3,1.25,.5,1) ${Math.round((p.cy / vh) * 260)}ms`;
      p.el.style.transform = "translate(0px, 0px) rotate(0deg)";
    }
    timer = window.setTimeout(finish, REWIND_MS + 420);
  };

  /** もとの style にもどす */
  const finish = () => {
    if (finished) return;
    finished = true;
    window.cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    window.clearTimeout(guard);
    window.clearTimeout(hardStop);
    for (const p of pieces) {
      p.el.style.transform = p.keep.transform;
      p.el.style.transformOrigin = p.keep.transformOrigin;
      p.el.style.transition = p.keep.transition;
      p.el.style.willChange = p.keep.willChange;
      p.el.style.animation = p.keep.animation;
    }
    done();
  };

  raf = window.requestAnimationFrame(step);
  // いちばん長くても、ここで終わる（タブを隠して、こまが止まったときなど）
  const guard = window.setTimeout(rewind, REWIND_AT + 1500);
  const hardStop = window.setTimeout(finish, DONE_AT + 2500);
  return finish;
}

/** 動きを減らす設定の人：落とさずに、ページを一瞬うすくするだけ */
function blink(main: HTMLElement, done: () => void) {
  const a = main.animate([{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 700, easing: "ease-in-out" });
  const end = () => done();
  a.onfinish = end;
  a.oncancel = end;
  return () => a.cancel();
}

export function SecretKuzure() {
  useEffect(() => {
    let taps: number[] = [];
    let busy = false;
    let stopNow: (() => void) | null = null;
    const block = (e: Event) => {
      if (busy) e.preventDefault();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!busy) return;
      if (e.key === "Escape") stopNow?.();
      else if (SCROLL_KEYS.has(e.key)) e.preventDefault();
    };
    const onDown = (e: PointerEvent) => {
      if (busy || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      const t = e.target;
      const main = document.querySelector("main");
      if (!(t instanceof Element) || !main || !main.contains(t)) return;
      if (t.closest(INTERACTIVE) || t.closest(PLAY_AREAS) || document.querySelector(".hs-open")) {
        taps = [];
        return;
      }
      const now = stamp();
      if (taps.length && now - taps[taps.length - 1] > GAP_MS) taps = [];
      taps.push(now);
      if (taps.length < TAPS) return;
      taps = [];
      busy = true;
      primeAudio();
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const done = () => {
        busy = false;
        stopNow = null;
        unlock("kuzure");
      };
      stopNow = reduce ? blink(main, done) : collapse(main, done);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("wheel", block, { passive: false });
    window.addEventListener("touchmove", block, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("wheel", block);
      window.removeEventListener("touchmove", block);
      window.removeEventListener("keydown", onKey);
      stopNow?.();
    };
  }, []);
  return null;
}
