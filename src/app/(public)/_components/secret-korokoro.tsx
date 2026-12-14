"use client";

/*
 * 白紙ころころ（ひみつのホーム）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * 白い 紙の ボード。上の スタートで 玉が まっている。下の トレーの 紙の さかみちを ボードに おいて（おす・ひっぱる）、
 * まわして（おいた さかみちを おすと 15 度・はしの 丸を ひっぱる）、［ころがす］。玉の うごきは secret-korokoro-engine.ts
 * - さわった すずは その 色の 音（赤 ド〜ピンク 高いド）で なって 光る。カップに 入ったら ★・すずを はんぶん ★★・ぜんぶ ★★★
 * - コースは 16（secret-korokoro-data.ts。どれも 答えで とけて、さかみち なしでは とけない ことを .work/agent-korokoro/check.mjs で 確かめた）
 * - ごほうび（けっかが 出て 0.8 秒後。それより 早く ページを はなれたら その とき）：この ページで はじめて コースを クリアしたら
 *   きょうの おねがい track("korokoro")・その コースで はじめて ★★★ なら コイン addCoins(1)・さいごの コースを クリアで ひみつ unlock("korokoro")
 * - 記録は その端末だけ（localStorage の muchu-korokoro。{ v: 1, stars: { コースの id: 1〜3 } }）。残せない ブラウザでも あそべる
 * - 音（［音を出す］の人だけ）：すず（色の 音）・コトン・ばね・トンネル・ゴール（★★★ は すずの 和音・メロディの 順なら 歌）
 * - コマを 回すのは 玉が ころがる・うごく 絵の ある あいだだけ。ほかの タブ・白紙の 演出・遊ぶ所が かくれたら 止める（はじめは 絵も 作らない）
 * - キー：Tab で さかみちを えらぶ・矢印で うごかす（Shift で 大きく）・R で まわす（Shift+R で 反対）・Enter で ころがす・Delete で トレーへ
 * - 確かめる用（手元の 画面だけ）：window.__muchuKorokoro（peek・open(id)・solve()・run()・fast(倍)・cost）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { COURSES } from "./secret-korokoro-data";
import { BELL_R, chuteOf, CUP_D, CUP_W, cupOf, DT, ends, H, launch, newWorld, PIPE_R, PLANK_H, R, refPlanks, springOf, starsOf, step, tuneOk, W, WALL_H, type Course, type Ev, type Plank, type World } from "./secret-korokoro-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-korokoro.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒 あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const DO = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
/** まわす（ひだり・みぎ）・トレーへ の しるし（24 マスの 線） */
const ICON = {
  l: "M18.06 16.5A7 7 0 1 0 5.94 16.5M1.24 14.79 5.94 16.5 6.81 11.58",
  r: "M5.94 16.5A7 7 0 1 1 18.06 16.5M22.76 14.79 18.06 16.5 17.19 11.58",
  b: "M12 3v11M7.5 9.5 12 14l4.5-4.5M4 15.5V20h16v-4.5",
};
const NAVY = "#1f2547";
const [PAY_MS, SHOW_MS, LAST] = [800, 700, COURSES[COURSES.length - 1].id];
const stars = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
const courseOf = (id: string) => COURSES.find((c) => c.id === id) ?? COURSES[0];
/** キーで あそぶ 人の フォーカスを うつす（つぎの コマで） */
const refocus = (id: string) => window.requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));

/* ───── 記録（その端末だけ） ───── */

const KEY = "muchu-korokoro";
type Rec = { v: 1; stars: Readonly<Record<string, number>> };
const NO_REC: Rec = { v: 1, stars: {} };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { v?: unknown; stars?: unknown } | null;
    if (!o || typeof o !== "object" || o.v !== 1 || !o.stars || typeof o.stars !== "object") return NO_REC;
    const src = o.stars as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const c of COURSES) {
      const n = src[c.id];
      if (n === 1 || n === 2 || n === 3) out[c.id] = n;
    }
    return { v: 1, stars: out };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは 記録が 見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
/** はじめに 開く コース（★の ない いちばん 前。ぜんぶ あれば さいご） */
const firstOpen = () => (COURSES.find((c) => !getRec().stars[c.id]) ?? COURSES[COURSES.length - 1]).id;

/* ───── ゲーム（canvas 1 まい） ───── */

type Phase = "edit" | "run" | "end";
/** dots：すずの 色（ド→高いド の 順）と、なったか */
type End = { st: "goal" | "fall" | "stuck"; stars: number; rung: number; of: number; dots: readonly (readonly [number, boolean])[]; tune: boolean; first: boolean; better: boolean; coin: number; last: boolean };
type Ui = { id: string; list: boolean; phase: Phase; placed: readonly (Plank | null)[]; sel: number; end: End | null; ready: boolean };
const UI0: Ui = { id: COURSES[0].id, list: false, phase: "edit", placed: COURSES[0].planks.map(() => null), sel: -1, end: null, ready: false };
type Hooks = { ui: (p: Partial<Ui>) => void; live: (t: string) => void };
type Grab = { id: number; i: number; kind: "tap" | "move" | "turn" | "tray"; ox: number; oy: number; sx: number; sy: number };
type Fx = { t0: number; x: number; y: number; col: string; text?: string; vx?: number; vy?: number };
type Seg4 = readonly [number, number, number, number];

function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}
function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ink?: string, lw = 2) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  if (!ink) return;
  [g.strokeStyle, g.lineWidth] = [ink, lw];
  g.stroke();
}
/** 紙の ひも（ふちが インクの まるい 線） */
function strip(g: CanvasRenderingContext2D, s: Seg4, hw: number, fill: string) {
  g.lineCap = "round";
  [g.strokeStyle, g.lineWidth] = [NAVY, hw * 2 + 2.4];
  line(g, ...s);
  [g.strokeStyle, g.lineWidth] = [fill, Math.max(1, hw * 2 - 0.8)];
  line(g, ...s);
}
function dSeg(px: number, py: number, [x0, y0, x1, y1]: Seg4) {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
}
const clampP = (p: Plank): Plank => ({ ...p, x: Math.round(Math.max(6, Math.min(W - 6, p.x))), y: Math.round(Math.max(40, Math.min(H - 6, p.y))) });
/** ドット絵（1 マス 1 点）を canvas に */
function bakeRows(rows: readonly string[]) {
  const pal: Record<string, string> = { k: NAVY, w: "#ffffff", l: "#c9d3e6" };
  const el = Object.assign(document.createElement("canvas"), { width: rows[0].length, height: rows.length });
  const g = el.getContext("2d");
  for (let y = 0; g && y < rows.length; y++)
    for (let x = 0; x < rows[y].length; x++) {
      if (!pal[rows[y][x]]) continue;
      g.fillStyle = pal[rows[y][x]];
      g.fillRect(x, y, 1, 1);
    }
  return el;
}

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let c: Course = COURSES[0];
  let placed: (Plank | null)[] = c.planks.map(() => null);
  let [sel, phase, w, trail] = [-1, "edit" as Phase, null as World | null, [] as number[]];
  let art: { g: CanvasRenderingContext2D; base: HTMLCanvasElement; k: number; kc: number; font: string; shiro: HTMLCanvasElement } | null = null;
  let [gone, seen, held, raf, last, acc, gt, rate, cost] = [false, false, false, 0, 0, 0, 0, 1, 0];
  let [grab, ghost, lastHit, goalT] = [null as Grab | null, null as Plank | null, 0, -9];
  let swingAt: number[] = [];
  const fx: Fx[] = [];
  const owe = { track: false, unlock: false, coin: 0 };
  let [tracked, payT] = [false, 0];

  const sync = (p: Partial<Ui>) => hooks.ui(p);
  const syncPlanks = () => sync({ placed: placed.map((p) => p && { ...p }), sel });
  const calm = () => mqCalm.matches;
  /** 字の 大きさ（ボードが 小さくても 画面で 9 点より 小さく しない） */
  const fz = (n: number) => Math.round(Math.max(n, 9 / (art?.kc || 1)));
  const toBoard = (x: number, y: number) => {
    const r = cv.getBoundingClientRect();
    return [((x - r.left) / (r.width || 1)) * W, ((y - r.top) / (r.height || 1)) * H] as const;
  };
  const onBoard = (x: number, y: number) => {
    const r = cv.getBoundingClientRect();
    return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  function kick() {
    if (!raf && art && !gone) [last, raf] = [clock(), window.requestAnimationFrame(frame)];
  }

  /* ───── 絵 ───── */

  /** 紙・かべ・くぎ・ばね・かぜ・トンネル・カップ（うごかない ものは 1 まいに まとめて おく） */
  function bakeBase() {
    if (!art) return;
    const { base, k } = art;
    [base.width, base.height] = [cv.width, cv.height];
    const g = base.getContext("2d");
    if (!g) return;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = mqDark.matches ? "#eeede7" : "#fbfaf6";
    g.fillRect(0, 0, W, H);
    [g.lineWidth, g.strokeStyle] = [1, "rgb(110 150 215 / 0.22)"];
    for (let y = 36; y < H; y += 24) line(g, 0, y, W, y);
    g.strokeStyle = "rgb(226 69 60 / 0.2)";
    line(g, 24, 0, 24, H);
    for (const f of c.fans ?? []) {
      g.fillStyle = "rgb(127 208 245 / 0.22)";
      g.fillRect(f.x, f.y, f.w, f.h);
      g.setLineDash([5, 5]);
      g.strokeStyle = "rgb(59 92 196 / 0.5)";
      g.strokeRect(f.x + 1, f.y + 1, f.w - 2, f.h - 2);
      g.setLineDash([]);
      // やじるし（かぜの 向き）
      const [ux, uy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][f.d];
      [g.strokeStyle, g.lineWidth] = ["rgb(59 92 196 / 0.55)", 2];
      for (let yy = f.y + 22; yy < f.y + f.h - 10; yy += 44)
        for (let xx = f.x + 22; xx < f.x + f.w - 10; xx += 56) {
          g.beginPath();
          g.moveTo(xx - ux * 6 - uy * 5, yy - uy * 6 - ux * 5);
          g.lineTo(xx + ux * 2, yy + uy * 2);
          g.lineTo(xx - ux * 6 + uy * 5, yy - uy * 6 + ux * 5);
          g.stroke();
        }
    }
    for (const p of c.pipes ?? []) {
      g.lineCap = g.lineJoin = "round";
      for (const [col, lw] of [[NAVY, PIPE_R * 2 + 2.4], ["#c9d3e6", PIPE_R * 2 - 1], ["#e6ebf4", 5]] as const) {
        [g.strokeStyle, g.lineWidth] = [col, lw];
        g.beginPath();
        p.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      }
      dot(g, p[0][0], p[0][1], PIPE_R - 1, NAVY);
      dot(g, p[p.length - 1][0], p[p.length - 1][1], PIPE_R - 3, "#ffffff", NAVY);
    }
    for (const s of [...chuteOf(c), ...(c.walls ?? [])]) strip(g, s, WALL_H, "#dfe4ef");
    [g.fillStyle, g.font, g.textAlign] = [NAVY, `${fz(11)}px ${art.font}`, "center"];
    g.fillText("スタート", Math.max(30, Math.min(W - 30, c.start.x + c.start.d * 30)), c.start.y - 16);
    for (const [x, y, r] of c.pegs ?? []) {
      dot(g, x, y, r, "#ffffff", NAVY);
      dot(g, x, y, 1.3, NAVY);
    }
    for (const sp of c.springs ?? []) {
      const { e, nx, ny } = springOf(sp);
      const [mx, my] = [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2];
      [g.strokeStyle, g.lineWidth] = [NAVY, 2];
      g.beginPath();
      for (let j = 0; j <= 6; j++) {
        const [d, s] = [-4 - j * 2.2, j % 2 ? 9 : -9];
        g.lineTo(mx + nx * d - ny * s, my + ny * d + nx * s);
      }
      g.stroke();
      strip(g, e, 3.5, "#5fbe85");
    }
    const [cx, cy] = c.cup;
    g.fillStyle = "rgb(247 208 58 / 0.55)";
    g.fillRect(cx - CUP_W, cy - CUP_D, CUP_W * 2, CUP_D);
    for (const s of cupOf(c)) strip(g, s, 2.5, "#f7d03a");
    [g.fillStyle, g.font] = [NAVY, `9px ${art.font}`];
    g.fillText("ゴール", cx, cy - 7);
  }

  function draw() {
    if (!art) return;
    const t0 = clock();
    const { g, base, k, font } = art;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);
    [g.textAlign, g.textBaseline] = ["center", "middle"];
    // 通った あと（えんぴつの 点線）
    const tr = w?.trail ?? trail;
    if (tr.length > 4) {
      [g.strokeStyle, g.lineWidth] = ["rgb(31 37 71 / 0.3)", 1.6];
      g.setLineDash([2, 4]);
      g.beginPath();
      g.moveTo(tr[0], tr[1]);
      for (let j = 4; j < tr.length; j += 4) g.lineTo(tr[j], tr[j + 1]);
      g.stroke();
      g.setLineDash([]);
    }
    // コース 1 の はじめ：ここに おいてね（答えの かげ）
    if (c.id === COURSES[0].id && phase === "edit" && placed.every((p) => !p) && !ghost) {
      const e = ends(refPlanks(c)[0]);
      g.setLineDash([6, 5]);
      [g.strokeStyle, g.lineWidth, g.lineCap] = ["rgb(31 37 71 / 0.4)", 2, "round"];
      line(g, ...e);
      g.setLineDash([]);
      [g.fillStyle, g.font] = ["rgb(31 37 71 / 0.65)", `${fz(12)}px ${font}`];
      g.fillText("ここに おいてね", (e[0] + e[2]) / 2, Math.min(e[1], e[3]) - 16);
    }
    // すず（なった ものは 光って ゆれる）
    c.bells.forEach(([x, y, col], i) => {
      const lit = !!w?.lit[i];
      const ago = gt - (swingAt[i] ?? -9);
      g.save();
      g.translate(x, y - BELL_R - 7);
      g.rotate(calm() || ago > 0.9 ? 0 : 0.5 * Math.sin(ago * 16) * (1 - ago / 0.9));
      [g.strokeStyle, g.lineWidth] = [NAVY, 1.5];
      line(g, 0, -3, 0, 7);
      g.translate(0, BELL_R + 7);
      if (lit) dot(g, 0, 0, BELL_R + 6, `${HEX[col]}55`);
      dot(g, 0, 0, BELL_R, HEX[col], NAVY, lit ? 3 : 2);
      [g.fillStyle, g.font] = [col === 2 || col === 4 ? NAVY : "#ffffff", `${col === 3 ? 8 : 10}px ${font}`];
      g.fillText(DO[col], 0, 0.5);
      g.restore();
    });
    // さかみち（えらんだ ものは 青い わくと、まわす 丸）
    (ghost ? [...placed, ghost] : placed).forEach((p, i) => {
      if (!p) return;
      const e = ends(p);
      const on = i === sel && phase === "edit";
      g.globalAlpha = p === ghost ? 0.6 : 1;
      if (on) {
        [g.strokeStyle, g.lineWidth, g.lineCap] = ["rgb(59 92 196 / 0.3)", PLANK_H * 2 + 12, "round"];
        line(g, ...e);
      }
      strip(g, e, PLANK_H, "#ecc68c");
      [g.strokeStyle, g.lineWidth] = ["rgb(150 100 40 / 0.45)", 0.8];
      line(g, e[0] * 0.96 + e[2] * 0.04, e[1] * 0.96 + e[3] * 0.04, e[2] * 0.96 + e[0] * 0.04, e[3] * 0.96 + e[1] * 0.04);
      if (on) for (const j of [0, 2]) dot(g, e[j], e[j + 1], 7, "#ffffff", "#3b5cc4", 2.5);
      g.globalAlpha = 1;
    });
    // 玉（なった すずの 色の 点が つく）・しろ
    const [bx, by, roll] = w ? [w.x, w.y, w.roll] : [c.start.x, c.start.y, 0];
    g.globalAlpha = w?.pipe ? 0.35 : 1;
    dot(g, bx, by, R, "#ffffff", NAVY);
    [g.strokeStyle, g.lineWidth] = ["rgb(31 37 71 / 0.35)", 1.2];
    const [rx, ry] = [Math.cos(roll) * (R - 3), Math.sin(roll) * (R - 3)];
    line(g, bx + rx, by + ry, bx - rx, by - ry);
    (w?.order ?? []).forEach((b, j) => dot(g, bx + Math.cos(roll + j * 0.785) * 4.6, by + Math.sin(roll + j * 0.785) * 4.6, 2.2, HEX[c.bells[b][2]]));
    if (c.shiro) {
      const a = gt - goalT;
      const hop = w?.state === "goal" && !calm() ? Math.abs(Math.sin(a * 7)) * 10 * Math.max(0, 1 - a / 1.8) : 0;
      g.imageSmoothingEnabled = false;
      g.drawImage(art.shiro, bx - 11, by - R - 18 - hop, 22, 19.5);
    }
    g.globalAlpha = 1;
    // ポップ（ド♪・ぴょーん）・紙ふぶき
    for (const f of fx) {
      const a = gt - f.t0;
      if (f.text) {
        g.globalAlpha = Math.max(0, 1 - a / 0.9);
        [g.fillStyle, g.strokeStyle, g.lineWidth, g.font] = [f.col, "#ffffff", 3, `bold ${fz(12)}px ${font}`];
        const y = f.y - (calm() ? 0 : a * 22);
        g.strokeText(f.text, f.x, y);
        g.fillText(f.text, f.x, y);
      } else {
        g.globalAlpha = Math.max(0, 1 - a / 1.6);
        g.fillStyle = f.col;
        g.save();
        g.translate(f.x + (f.vx ?? 0) * a, f.y + (f.vy ?? 0) * a + 150 * a * a);
        g.rotate(a * 9 + f.t0);
        g.fillRect(-3, -1.5, 6, 3);
        g.restore();
      }
    }
    g.globalAlpha = 1;
    cost = Math.max(cost, clock() - t0);
  }

  function frame(now: number) {
    raf = 0;
    if (!art || gone || held || !seen || document.hidden) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    gt += dt;
    if (phase === "run" && w) {
      const [cx, cy] = c.cup;
      // カップの そばは ゆっくり（見る だけ。うごきは 同じ）
      const slow = !calm() && w.vy > 0 && Math.hypot(w.x - cx, w.y - (cy - CUP_D)) < 56 ? 0.4 : 1;
      acc += dt * rate * slow;
      while (acc >= DT && w.state === "run") {
        acc -= DT;
        step(w);
        for (const e of w.ev) happen(e);
        w.ev.length = 0;
      }
      if (w.state !== "run") finish();
    }
    for (let j = fx.length - 1; j >= 0; j--) if (gt - fx[j].t0 > (fx[j].text ? 0.9 : 1.6)) fx.splice(j, 1);
    draw();
    const moving = phase === "run" || fx.length > 0 || swingAt.some((t) => gt - t < 0.9) || (!!c.shiro && w?.state === "goal" && gt - goalT < 1.8);
    if (moving) raf = window.requestAnimationFrame(frame);
  }

  const pop = (x: number, y: number, text: string, col: string) => fx.push({ t0: gt, x, y, text, col });
  function happen(e: Ev) {
    if (e.k === "bell") {
      const [x, y, col] = c.bells[e.i];
      swingAt[e.i] = gt;
      ring("bell", e.first ? 0.45 : 0.3, [SCALE[col]]);
      pop(x, y - BELL_R - 10, `${DO[col]}♪`, HEX[col]);
    } else if (e.k === "hit") {
      if (e.v > 140 && gt - lastHit > 0.09) {
        lastHit = gt;
        ring(e.on === "peg" ? "chip" : "pluck", Math.min(0.26, e.v / 1800), [e.on === "peg" ? 12 : -12]);
      }
    } else if (e.k === "spring") {
      ring("pop", 0.34, [7, 14], 0.06);
      if (w) pop(w.x, w.y - 18, "ぴょーん！", "#2f8a57");
    } else if (e.k === "pipe") ring(e.out ? "pop" : "swish", 0.3, [e.out ? 9 : 0]);
  }

  function finish() {
    if (!w || phase !== "run") return;
    const st = w.state === "goal" ? "goal" : w.state === "fall" ? "fall" : "stuck";
    const rung = w.lit.filter(Boolean).length;
    const got = st === "goal" ? starsOf(c, rung) : 0;
    const tune = st === "goal" && tuneOk(c, w.order);
    const r = getRec();
    const prev = r.stars[c.id] ?? 0;
    if (got > prev) saveRec({ v: 1, stars: { ...r.stars, [c.id]: got } });
    const coin = got === 3 && prev < 3 ? 1 : 0;
    const isLast = c.id === LAST;
    if (st === "goal" && !tracked) tracked = owe.track = true;
    owe.unlock ||= st === "goal" && isLast;
    owe.coin += coin;
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, PAY_MS + (st === "goal" ? SHOW_MS : 0));
    [phase, sel] = ["end", -1];
    const dots = c.bells.map((b, i) => [b[2], !!w?.lit[i]] as const).sort((a, b) => a[0] - b[0]);
    sync({ phase, sel, end: { st, stars: got, rung, of: c.bells.length, dots, tune, first: st === "goal" && !prev, better: prev > 0 && got > prev, coin, last: isLast } });
    if (st === "goal") {
      goalT = gt;
      ring("chip", 0.4, [0, 4, 7, 12], 0.07);
      if (rung === c.bells.length) ring("bell", 0.26, c.bells.map((b) => SCALE[b[2]]), 0, 0.42);
      if (tune && c.tune) ring("bell", 0.4, c.tune.song, 0.24, 1.05);
      const [cx, cy] = c.cup;
      if (!calm()) for (let j = 0; j < 26; j++) fx.push({ t0: gt + j * 0.001, x: cx, y: cy - CUP_D, col: HEX[j % 8], vx: Math.cos(j * 2.4) * (40 + (j % 5) * 22), vy: -120 - (j % 7) * 22 });
      pop(cx, cy - CUP_D - 22, rung === c.bells.length ? "ぜんぶ なった！" : "ゴール！", NAVY);
    } else ring(st === "fall" ? "pluck" : "pop", 0.28, st === "fall" ? [-5, -9] : [-7, -10], 0.2);
    const again2 = "さかみちを うごかして、もういちど。";
    hooks.live(st === "goal" ? `ゴール！ ほし ${got}。すず ${rung} / ${c.bells.length}${tune ? "、メロディも できた" : ""}。${coin ? "コイン +1。" : ""}` : `${st === "fall" ? "おちちゃった" : "とまっちゃった"}。${again2}`);
    kick();
  }
  function pay() {
    window.clearTimeout(payT);
    if (owe.track) track("korokoro");
    if (owe.coin) addCoins(owe.coin);
    if (owe.unlock) unlock("korokoro");
    [owe.track, owe.unlock, owe.coin] = [false, false, 0];
  }

  /* ───── うごかす ───── */

  function open(id: string) {
    c = courseOf(id);
    placed = c.planks.map(() => null);
    [sel, phase, w, trail, grab, ghost] = [-1, "edit", null, [], null, null];
    swingAt = c.bells.map(() => -9);
    fx.length = 0;
    sync({ id: c.id, list: false, placed: [...placed], sel, phase, end: null });
    bakeBase();
    draw();
    hooks.live(`コース ${c.id}「${c.name}」。さかみちは ${nb(c.planks.length, "本")}。`);
  }
  /** 玉を スタートに もどす（さかみちは そのまま） */
  function again() {
    if (w) trail = w.trail;
    [w, phase] = [null, "edit"];
    sync({ phase, end: null });
    draw();
  }
  function go() {
    if (!art || phase === "run") return;
    if (phase === "end") again();
    w = newWorld(c, placed.filter((p): p is Plank => !!p));
    launch(w);
    swingAt = c.bells.map(() => -9);
    [acc, phase, sel, grab, ghost, trail] = [0, "run", -1, null, null, []];
    sync({ phase, sel, end: null });
    hooks.live("ころころ…");
    kick();
  }
  function editing() {
    if (phase === "run") return false;
    if (phase === "end") again();
    return true;
  }
  /** トレーから おく（場所の 指定が なければ、あいている 所に） */
  function place(i: number, at?: readonly [number, number]) {
    if (!editing() || placed[i]) return;
    const spots = [[180, 250], [180, 330], [180, 170], [110, 400], [250, 400], [110, 110], [250, 110]] as const;
    const [x, y] = at ?? spots.find(([sx, sy]) => placed.every((p) => !p || Math.hypot(p.x - sx, p.y - sy) > 50)) ?? spots[0];
    placed[i] = clampP({ x, y, a: 1, len: c.planks[i] });
    sel = i;
    syncPlanks();
    ring("pop", 0.25, [4]);
    draw();
  }
  function back(i: number) {
    if (!editing() || !placed[i]) return;
    [placed[i], sel] = [null, -1];
    syncPlanks();
    ring("pop", 0.2, [-3]);
    draw();
  }
  function turn(i: number, d: number) {
    const p = placed[i];
    if (!editing() || !p) return;
    [placed[i], sel] = [{ ...p, a: (p.a + d + 12) % 12 }, i];
    syncPlanks();
    ring("chip", 0.16, [7]);
    draw();
  }

  const reBake = () => (bakeBase(), draw());
  const onVis = () => !document.hidden && kick();
  mqDark.addEventListener?.("change", reBake);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", pay);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => layout());
  function layout() {
    if (!art) return;
    const r = cv.getBoundingClientRect();
    if (r.width < 10) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [pw, ph] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    if (pw !== cv.width || ph !== cv.height) [cv.width, cv.height] = [pw, ph];
    [art.k, art.kc] = [pw / W, r.width / W];
    reBake();
  }

  return {
    /** 章が 近づいた：絵を 用意して 1 まい 描く */
    near() {
      if (art || gone) return;
      const g = cv.getContext("2d");
      if (!g) return;
      art = { g, base: document.createElement("canvas"), k: 1, kc: 1, font: getComputedStyle(cv).fontFamily || "sans-serif", shiro: bakeRows(SPRITES.shiro) };
      ro?.observe(cv);
      open(firstOpen());
      sync({ ready: true });
      layout();
      document.fonts?.load(`12px ${art.font}`, "スタートゴールドレミファソラシここにおいてねぴょーんぜんぶなった！").then(reBake, () => {});
    },
    visible(v: boolean) {
      seen = v;
      kick();
    },
    hold(v: boolean) {
      held = v;
      kick();
    },
    open,
    list(v: boolean) {
      if (v && phase === "run") again();
      sync({ list: v });
    },
    step: (d: number) => open(COURSES[(COURSES.findIndex((x) => x.id === c.id) + d + COURSES.length) % COURSES.length].id),
    go,
    again,
    next: () => open(COURSES[Math.min(COURSES.length - 1, COURSES.findIndex((x) => x.id === c.id) + 1)].id),
    clear() {
      if (!editing()) return;
      [placed, sel] = [placed.map(() => null), -1];
      syncPlanks();
      draw();
    },
    place,
    back,
    turn,
    select(i: number) {
      if (phase !== "edit" || sel === i) return;
      sel = i;
      sync({ sel });
      draw();
    },
    nudge(i: number, dx: number, dy: number) {
      const p = placed[i];
      if (!editing() || !p) return;
      placed[i] = clampP({ ...p, x: p.x + dx, y: p.y + dy });
      syncPlanks();
      draw();
    },
    /** ボードを おした。つかんだら true */
    down(id: number, x: number, y: number) {
      if (grab || phase === "run" || !art) return false;
      const [px, py] = toBoard(x, y);
      // 小さい ボードでも 指で つかめるように（画面で 20 点ほどは はなれていても）
      const u = W / Math.max(1, cv.getBoundingClientRect().width);
      if (phase === "end") again();
      const sp = sel >= 0 ? placed[sel] : null;
      if (sp) {
        const e = ends(sp);
        if ([0, 2].some((j) => Math.hypot(px - e[j], py - e[j + 1]) < Math.max(16, 22 * u))) return !!(grab = { id, i: sel, kind: "turn", ox: 0, oy: 0, sx: x, sy: y });
      }
      let [best, bi] = [Math.max(15, 20 * u), -1];
      placed.forEach((p, i) => {
        const d = p ? dSeg(px, py, ends(p)) : 99;
        if (d < best) [best, bi] = [d, i];
      });
      const p = placed[bi];
      if (!p) {
        if (sel >= 0) {
          sel = -1;
          sync({ sel });
          draw();
        }
        return false;
      }
      grab = { id, i: bi, kind: "tap", ox: px - p.x, oy: py - p.y, sx: x, sy: y };
      return true;
    },
    /** トレーの さかみちを おした（ひっぱって ボードへ） */
    trayDown(id: number, i: number, x: number, y: number) {
      if (grab || placed[i] || !art || !editing()) return false;
      grab = { id, i, kind: "tray", ox: 0, oy: 0, sx: x, sy: y };
      return true;
    },
    move(id: number, x: number, y: number) {
      if (!grab || grab.id !== id) return;
      const [px, py] = toBoard(x, y);
      const p = placed[grab.i];
      if (grab.kind === "tray") ghost = onBoard(x, y) ? clampP({ x: px, y: py - 18, a: 1, len: c.planks[grab.i] }) : null;
      else if (grab.kind === "turn" && p) {
        const a = ((Math.round(Math.atan2(py - p.y, px - p.x) / (Math.PI / 12)) % 12) + 12) % 12;
        if (a !== p.a) placed[grab.i] = { ...p, a };
      } else if (p) {
        if (grab.kind === "tap" && Math.hypot(x - grab.sx, y - grab.sy) > 6) [grab.kind, sel] = ["move", grab.i];
        if (grab.kind === "move") placed[grab.i] = clampP({ ...p, x: px - grab.ox, y: py - grab.oy });
      }
      draw();
    },
    up(id: number, x: number, y: number) {
      const gr = grab;
      if (!gr || gr.id !== id) return;
      grab = null;
      if (gr.kind === "tray") {
        const at = ghost;
        ghost = null;
        if (at) place(gr.i, [at.x, at.y]);
        else if (Math.hypot(x - gr.sx, y - gr.sy) < 10) place(gr.i);
        else draw();
      } else if (gr.kind === "tap") turn(gr.i, 1);
      else if (gr.kind === "move" && !onBoard(x, y)) back(gr.i);
      else {
        sel = gr.i;
        syncPlanks();
        ring("chip", 0.14, [gr.kind === "turn" ? 7 : 2]);
        draw();
      }
    },
    cancel(id: number) {
      if (grab?.id !== id) return;
      [grab, ghost] = [null, null];
      syncPlanks();
      draw();
    },
    pay,
    destroy() {
      pay();
      [gone, art] = [true, null];
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", reBake);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", pay);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ id: c.id, phase, placed: placed.map((p) => p && { ...p }), sel, state: w?.state ?? null, t: w ? Math.round(w.t * 100) / 100 : 0, order: w ? [...w.order] : [], seen, held, raf: raf > 0, ready: !!art, rec: getRec(), owe: { ...owe }, tracked, k: art?.k ?? 0, fx: fx.length }),
          open,
          /** 答えの さかみちを おく */
          solve: () => {
            if (!editing()) return false;
            [placed, sel] = [refPlanks(c), -1];
            syncPlanks();
            draw();
            return true;
          },
          run: go,
          fast: (r = 4) => (rate = r),
          /** 1 コマで いちばん 長かった 描く 時間（ミリ秒。読むと 0 に もどる） */
          cost: () => [cost, (cost = 0)][0],
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面 ───── */

export function SecretKorokoro() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const pkRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** キーで あそんでいる（えらんだ さかみち・けっかへ フォーカスを うつす） */
  const kbUse = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const box = boxRef.current;
    if (!cv || !box) return;
    const g = createGame(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), live: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)) });
    gameRef.current = g;
    // 白紙の 演出が はじまったら 止める（おわったら つづき）
    let poll = 0;
    const off = on((e) => {
      if (e.type !== "play") return;
      g.hold(true);
      window.clearInterval(poll);
      poll = window.setInterval(() => {
        if (document.querySelector(".hs-open")) return;
        window.clearInterval(poll);
        g.hold(false);
      }, 500);
    });
    // 章が 近づいたら（手が あいた ときに）描く・遊ぶ所が かくれたら 止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : window.setTimeout(g.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(box);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.1), { threshold: [0, 0.1, 0.4] })];
    if (typeof IntersectionObserver === "undefined") {
      g.near();
      g.visible(true);
    }
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuKorokoro = g.dev;
    return () => {
      off();
      window.clearInterval(poll);
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuKorokoro;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // キーで あそんで いたら：けっか・えらんだ さかみちへ
  useEffect(() => {
    if (kbUse.current && ui.end) resRef.current?.focus({ preventScroll: true });
  }, [ui.end]);
  useEffect(() => {
    if (kbUse.current && ui.sel >= 0) pkRefs.current[ui.sel]?.focus({ preventScroll: true });
  }, [ui.sel]);

  const c = courseOf(ui.id);
  const mine = rec.stars[ui.id] ?? 0;
  const total = COURSES.reduce((s, x) => s + (rec.stars[x.id] ?? 0), 0);
  const edit = ui.phase === "edit" && ui.ready;
  const sp = ui.sel >= 0 ? ui.placed[ui.sel] : null;
  const r = ui.end;
  const allIn = ui.placed.every(Boolean);
  /** コース 1 の はじめだけ：トレーで 「これを おしてね」 */
  const tip = ui.ready && c.id === COURSES[0].id && !mine && ui.phase === "edit";
  /** ボタン（キーで おしたら、あとで フォーカスを うつす） */
  const act = (ev: { detail: number }, f: (g: Game) => unknown, focusTo?: string) => {
    kbUse.current = ev.detail === 0;
    primeAudio();
    if (gameRef.current) f(gameRef.current);
    if (kbUse.current && focusTo) refocus(focusTo);
  };
  const grabbed = (e: ReactPointerEvent<HTMLElement>, ok: boolean | undefined) => {
    if (!ok) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が 外れた ときなど */
    }
  };
  const sDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || (e.target as HTMLElement).closest(".hs-ko-res")) return;
    kbUse.current = false;
    grabbed(e, gameRef.current?.down(e.pointerId, e.clientX, e.clientY));
  };
  const tDown = (i: number) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    kbUse.current = false;
    grabbed(e, gameRef.current?.trayDown(e.pointerId, i, e.clientX, e.clientY));
  };
  const pMove = (e: ReactPointerEvent<HTMLElement>) => gameRef.current?.move(e.pointerId, e.clientX, e.clientY);
  const pUp = (e: ReactPointerEvent<HTMLElement>) => {
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    gameRef.current?.up(e.pointerId, e.clientX, e.clientY);
  };
  const pCancel = (e: ReactPointerEvent<HTMLElement>) => gameRef.current?.cancel(e.pointerId);
  const onPk = (i: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    if (!g) return;
    kbUse.current = true;
    const big = e.shiftKey ? 16 : 4;
    const mv: Record<string, readonly [number, number]> = { ArrowLeft: [-big, 0], ArrowRight: [big, 0], ArrowUp: [0, -big], ArrowDown: [0, big] };
    if (mv[e.key]) g.nudge(i, ...mv[e.key]);
    else if (e.key === "r" || e.key === "R" || e.key === " ") g.turn(i, e.shiftKey ? -1 : 1);
    else if (e.key === "Enter") {
      primeAudio();
      g.go();
      refocus("hs-ko-go");
    } else if (e.key === "Delete" || e.key === "Backspace") {
      g.back(i);
      refocus(`hs-ko-t${i}`);
    } else if (e.key === "Escape") g.select(-1);
    else return;
    e.preventDefault();
  };

  return (
    <section className="hm-sec hs-ko" aria-labelledby="hs-ko-h">
      <div className="hm-wrap">
        <h2 id="hs-ko-h" className="hm-h2 px-title">
          白紙<wbr />ころころ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"紙の さかみちを ならべて、"}</span>
          <span className="keep">{"玉を ゴールまで ころがそう。"}</span>
        </p>

        <div className="hs-ko-game">
          <div ref={boxRef} className="hs-ko-box">
            <div className="hs-ko-hud">
              <button type="button" className="hs-ko-nav" aria-label="まえの コース" onClick={(ev) => act(ev, (g) => g.step(-1))}><i aria-hidden="true" /></button>
              <button id="hs-ko-name" type="button" className="hs-ko-name" aria-expanded={ui.list} onClick={(ev) => act(ev, (g) => g.list(!ui.list))}>
                <b><span className="keep">{`${c.id}.`}</span> <span className="keep">{c.name}</span></b>
                <small>
                  <span aria-hidden="true">{`${mine ? stars(mine) : "未クリア"} ・ えらぶ ▾`}</span>
                  <span className="sr-only">{`${mine ? `ほし ${mine}` : "未クリア"}。コースを えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-ko-nav is-next" aria-label="つぎの コース" onClick={(ev) => act(ev, (g) => g.step(1))}><i aria-hidden="true" /></button>
            </div>
            {ui.list && (
              <div className="hs-ko-list" role="group" aria-label="コースを えらぶ">
                <p className="hs-ko-lh">{`あつめた ほし ★ ${total} / ${COURSES.length * 3}`}</p>
                <div className="hs-ko-ids">
                  {COURSES.map((x) => (
                    <button key={x.id} type="button" aria-pressed={x.id === ui.id} aria-label={`${x.id} ${x.name}、${rec.stars[x.id] ? `ほし ${rec.stars[x.id]}` : "未クリア"}`} onClick={(ev) => act(ev, (g) => g.open(x.id), "hs-ko-name")}>
                      <b>{x.id}</b>
                      <small aria-hidden="true">{stars(rec.stars[x.id] ?? 0)}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div
              className={`hs-ko-stage is-${ui.phase}`}
              hidden={ui.list}
              role="group"
              aria-label={`ボード。コース ${c.id}「${c.name}」。すず ${nb(c.bells.length, "こ")}、さかみち ${nb(c.planks.length, "本")}。`}
              onPointerDown={sDown}
              onPointerMove={pMove}
              onPointerUp={pUp}
              onPointerCancel={pCancel}
            >
              <canvas ref={cvRef} className="hs-ko-cv" width={1} height={1} aria-hidden="true" />
              {edit &&
                ui.placed.map((p, i) => {
                  if (!p) return null;
                  const e = ends(p);
                  const pad = PLANK_H + 5;
                  const [x0, y0] = [Math.min(e[0], e[2]) - pad, Math.min(e[1], e[3]) - pad];
                  const st = { left: `${(x0 / W) * 100}%`, top: `${(y0 / H) * 100}%`, width: `${((Math.abs(e[2] - e[0]) + pad * 2) / W) * 100}%`, height: `${((Math.abs(e[3] - e[1]) + pad * 2) / H) * 100}%` };
                  return (
                    <button
                      key={i}
                      ref={(el) => void (pkRefs.current[i] = el)}
                      type="button"
                      className="hs-ko-pk"
                      style={st}
                      aria-label={`さかみち ${i + 1}、かたむき ${nb(p.a * 15, "ど")}`}
                      aria-describedby="hs-ko-keys"
                      onFocus={() => gameRef.current?.select(i)}
                      onKeyDown={onPk(i)}
                    />
                  );
                })}
              {r && (
                <div ref={resRef} className={`hs-ko-res is-${r.st}`} role="group" aria-labelledby="hs-ko-res-t" tabIndex={-1}>
                  <p id="hs-ko-res-t" className="hs-ko-res-t px-title">{r.st === "goal" ? (r.stars === 3 ? "やったね！" : "ゴール！") : r.st === "fall" ? "おちちゃった…" : "とまっちゃった…"}</p>
                  {r.st === "goal" ? (
                    <>
                      <p className="hs-ko-big" role="img" aria-label={`ほし ${r.stars}`}>{stars(r.stars)}</p>
                      <p className="hs-ko-bells" role="img" aria-label={`なった すず ${r.rung} / ${r.of}`}>
                        {r.dots.map(([col, on], i) => <i key={i} style={{ "--c": HEX[col] } as CSSProperties} className={on ? "is-on" : undefined} />)}
                      </p>
                      <p className="hs-ko-tags">
                        {r.first && <em>はじめての クリア！</em>}
                        {r.better && <em>ほしが ふえた！</em>}
                        {r.tune && <em>♪ メロディ！</em>}
                        {r.coin > 0 && <span className="keep">コイン +1</span>}
                        {r.last && <span className="keep">しろも おおよろこび！</span>}
                      </p>
                      {r.stars < 3 && <p className="hs-ko-aim"><span className="keep">すずを ぜんぶ ならすと</span> <span className="keep">{"★\u00a03\u00a0つ"}</span></p>}
                    </>
                  ) : (
                    <p className="hs-ko-aim"><span className="keep">さかみちを うごかして、</span><span className="keep">もういちど！</span></p>
                  )}
                  <div className="hs-ko-res-b">
                    {r.st === "goal" && !r.last && <button type="button" className="hm-btn hm-btn--main" onClick={(ev) => act(ev, (g) => g.next(), "hs-ko-go")}>つぎへ</button>}
                    <button type="button" className={`hm-btn${r.st === "goal" && !r.last ? "" : " hm-btn--main"}`} onClick={(ev) => act(ev, (g) => g.again(), "hs-ko-go")}>もういちど</button>
                  </div>
                </div>
              )}
            </div>
            <div className="hs-ko-tray" hidden={ui.list}>
              <span className={`hs-ko-th${tip ? " is-tip" : ""}`} aria-hidden="true">
                {tip ? (allIn ? "↓ ［ころがす！］を おしてね" : "これを おしてね →") : allIn ? "ぜんぶ おいたよ" : "さかみち"}
              </span>
              {c.planks.map((len, i) =>
                ui.placed[i] ? null : (
                  <button
                    key={`${c.id}-${i}`}
                    id={`hs-ko-t${i}`}
                    type="button"
                    className="hs-ko-tp"
                    style={{ "--l": len / 160 } as CSSProperties}
                    aria-label={`さかみち ${i + 1}（ながさ ${len}）を ボードに おく`}
                    aria-disabled={!edit || undefined}
                    onPointerDown={tDown(i)}
                    onPointerMove={pMove}
                    onPointerUp={pUp}
                    onPointerCancel={pCancel}
                    onClick={(ev) => ev.detail === 0 && act(ev, (g) => g.place(i))}
                  >
                    <i aria-hidden="true" />
                  </button>
                ),
              )}
            </div>
            <div className="hs-ko-tools" hidden={ui.list}>
              <button
                id="hs-ko-go"
                type="button"
                className={`hm-btn hm-btn--main hs-ko-go${ui.phase === "edit" && allIn ? " is-ready" : ""}`}
                aria-disabled={!ui.ready || undefined}
                onClick={(ev) => act(ev, (g) => (ui.phase === "edit" ? g.go() : g.again()))}
              >
                {ui.phase === "edit" ? "ころがす！" : ui.phase === "run" ? "とめる" : "もういちど"}
              </button>
              {(
                [
                  ["ひだりに まわす", ICON.l, (g: Game) => g.turn(ui.sel, -1)],
                  ["みぎに まわす", ICON.r, (g: Game) => g.turn(ui.sel, 1)],
                  ["トレーへ もどす", ICON.b, (g: Game) => g.back(ui.sel)],
                ] as const
              ).map(([label, d, f]) => (
                <button key={label} type="button" aria-label={label} aria-disabled={!sp || !edit || undefined} onClick={(ev) => act(ev, (g) => sp && f(g))}>
                  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                    <path d={d} />
                  </svg>
                </button>
              ))}
            </div>
          </div>

          <div className="hs-ko-side">
            <div className="hs-ko-ctl">
              <button type="button" className="hm-btn" aria-disabled={ui.phase === "run" || !ui.placed.some(Boolean) || undefined} onClick={(ev) => act(ev, (g) => ui.phase !== "run" && g.clear())}>
                ぜんぶ もどす
              </button>
            </div>
            <p className="hs-ko-note">
              <span className="keep">さかみちを おくと、</span>
              <span className="keep">玉が その上を ころがるよ。</span>
              <span className="keep">おいた さかみちを おすと まわる。</span>
              <span className="keep">すずを ぜんぶ ならすと</span>{" "}
              <span className="keep">{"★\u00a03\u00a0つ！"}</span>
            </p>
            <SoundSwitch />
            <p id="hs-ko-keys" className="hs-ko-keys">
              <span className="keep">キーボード：</span>
              <span className="keep">Tab で さかみちを えらぶ・</span>
              <span className="keep">矢印で うごかす・</span>
              <span className="keep">R で まわす・</span>
              <span className="keep">Enter で ころがす・</span>
              <span className="keep">Delete で トレーへ</span>
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
