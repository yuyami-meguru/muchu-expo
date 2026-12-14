"use client";

/*
 * しろの スケート（ひみつのホーム）。v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
 * たての こおりの リンク（スマホ 1 画面）。うごきと ほしの ならびと「8 の じ」の 見つけかたは secret-skate-engine.ts
 * - リンクを おしている あいだ、しろは その ほうへ すべっていく（はなすと すーっと すべる）。やじるしキーでも すべる。
 *   ふちでは やわらかく はね返る。はやすぎて ぶつかると「すてん」（1 秒 すわって、よいしょ）
 * - ほしあつめ（45 秒）：8 色の ほしを すべって とる（とった 色の 音・バンダナも その 色に）。すぐ つぎを とると れんぞく（まわりの あかりの 色が かわる）。
 *   金の ほしは 3 こぶん。ほしを 8 こ とると、1 回に いちど だけ「ドレミの 8」（じゅんばんに しか とれない 8 この ほし。なぞると 8 の じ）
 * - こおりの えかき：すべった あとが その 色で のこる（8 色・［けす］で せいひょうしゃが こおりを きれいに・［しゃしん］で 画像に）
 * - たのしい こと：2 かい タップ（スペース）で くるっと 回る・ゆきが ふる・紙の ペンギンが すべっていて、ときどき ハイタッチ（ほしあつめなら ほしを 1 こ くれる）
 * - ひみつ「こおりの 8 の じ」：すべった あとで 8 の じ（どちらの あそびでも）→ 8 色で きらきら、0.8 秒あとに unlock("skate")
 * - ごほうび（それより 早く ページを はなれた・タブを かえた・あそびを かえたら その とき）：
 *   1 回で ほし 5 こ → きょうの おねがい track("skate")（この ページで 1 回）・1 回で 10・20・30 こ に はじめて とどいた → 夢中コイン 1 まいずつ（それぞれ 1 回だけ。paid には とどいた ときに 書く）。
 *   この 2 つは ほしあつめの けっかが 出て 0.8 秒あと（あそんでいる とちゅうに ページの ほかの 所を 動かさない）。ひみつは「8 の じ！」が 出て 0.8 秒あと
 * - 記録は その端末だけ（localStorage の muchu-skate。{ v: 1, best, eight, paid }＝いちばん 多く あつめた 数・8 の じを えがいた・コインを わたした 数）。残せない ブラウザでも 遊べる
 * - リンクの 上だけ ページが うごかない（touch-action: none）。リンクの まわり・上と 下の 帯では ページを うごかせる
 * - コマを 回すのは うごいている あいだ（さいごに さわってから 5 秒）だけ。ほかの タブ・白紙の 演出・リンクが かくれたら 止める。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuSkate（peek・start(あそび)・eight()・stars(n)・end()・slip()・five()・step(秒)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { clampIn, DT, ED, feedEight, H, makeWave, newEight, newPeng, newSkater, nextOf, pickWave, resetEight, RINK, rinkD, stepPeng, stepSkater, W, type Ev, type Star } from "./secret-skate-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-skate.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}

const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const IRO = ["あか", "オレンジ", "きいろ", "みどり", "みずいろ", "あお", "むらさき", "ピンク"] as const;
const NAVY = "#1f2547";
/** ほしあつめの 秒・れんぞくの 間（秒）・あとが きえる 秒・くるっの 秒・せいひょうしゃの 秒 */
const [RUN, COMBO, TRAIL, SPIN, ZAM] = [45, 1.6, 2.6, 0.6, 1.3];
/** 1 回で ここまで とどいたら コイン（それぞれ 1 回だけ） */
const GOALS = [10, 20, 30] as const;
const FILE = "shiro-skate.png";

/* ───── その端末だけの記録（localStorage の muchu-skate） ───── */

const KEY = "muchu-skate";
type Rec = { v: 1; best: number; eight: boolean; paid: readonly number[] };
const NO_REC: Rec = { v: 1, best: 0, eight: false, paid: [] };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const best = typeof o.best === "number" && Number.isInteger(o.best) && o.best > 0 ? Math.min(o.best, 9999) : 0;
    const paid = Array.isArray(o.paid) ? GOALS.filter((g) => (o.paid as unknown[]).includes(g)) : [];
    return { v: 1, best, eight: o.eight === true, paid };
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
    /* 残せないブラウザでも、この画面のあいだは記録が見える */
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
/** この ページで もう 1 回に 5 こ あつめたか（きょうの おねがいは 1 回だけ） */
let tracked = false;

/* ───── ドット絵（1 文字 1 マス。先に 作って、のばして 見せる） ───── */

/** 色の 字 → [r, g, b, a]（#rrggbb と rgba(…)） */
const rgbaOf = new Map<string, number[]>();
function rgba(col: string) {
  let v = rgbaOf.get(col);
  if (!v) {
    const n: number[] = (col.match(/[\d.]+/g) ?? []).map(Number);
    v = col[0] === "#" ? [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)).concat(255) : [n[0], n[1], n[2], Math.round((n[3] ?? 1) * 255)];
    rgbaOf.set(col, v);
  }
  return v;
}
/** マス目の 絵を 作る（f が 色を かえす マスだけ ぬる） */
function bake(w: number, h: number, f: (x: number, y: number) => string | null) {
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const c = cv.getContext("2d");
  if (!c) return cv;
  const img = c.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const col = f(x, y);
      if (col) img.data.set(rgba(col), (y * w + x) * 4);
    }
  c.putImageData(img, 0, 0);
  return cv;
}
/** 色を 紺に すこし よせる（かげ） */
function shade(hex: string, k = 0.3) {
  const [r, g, b] = rgba(hex);
  const [R, G, B] = rgba(NAVY);
  return `#${[r + (R - r) * k, g + (G - g) * k, b + (B - b) * k].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}
const PAL: Readonly<Record<string, string>> = { k: NAVY, w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", o: "#f39a2b", s: "#bfe6fa", h: "#f7b5d2", b: "#3b5cc4" };
/** 1 文字 1 マスの 絵（flip で 左右 さかさま） */
function pix(rows: readonly string[], pal: Readonly<Record<string, string>>, flip = false) {
  const w = Math.max(...rows.map((r) => r.length));
  return bake(w, rows.length, (x, y) => pal[rows[y][flip ? w - 1 - x : x] ?? "."] ?? null);
}
/** しろの 足（g すべる・a 左を けりだす・b 右を けりだす。下の 行は ブレード） */
const LEGS: Readonly<Record<string, readonly string[]>> = {
  g: ["......k....k......", "......k....k......", ".....kk....kk.....", "....mmmm..mmmm...."],
  a: ["......k....k......", ".....k.....k......", "...kk......kk.....", "..mmmm....mmmm...."],
  b: ["......k....k......", "......k.....k.....", ".....kk......kk...", "....mmmm.....mmmm."],
};
/** かおの マス（h にこにこ・d めがまわる・b うしろ むき） */
const FACE: Readonly<Record<string, readonly (readonly [number, number, string])[]>> = {
  h: [[10, 8, "w"], [13, 8, "w"], [9, 8, "k"], [11, 8, "k"], [12, 8, "k"], [14, 8, "k"], [9, 9, "h"], [14, 9, "h"]],
  d: [[10, 7, "w"], [13, 7, "w"], [9, 8, "k"], [10, 8, "k"], [13, 8, "k"], [14, 8, "k"]],
  b: [[10, 7, "w"], [13, 7, "w"], [10, 8, "w"], [13, 8, "w"], [11, 10, "w"], [12, 10, "w"]],
};
/** しろ（18 × 19。pose：g・a・b・s すてん／face：n・h・d・b／band：バンダナの 色 -1 は 白／arm：手を あげる） */
function shiroRows(pose: string, face: string, band: number, arm: boolean) {
  const body = (SPRITES.shiro as readonly string[]).slice(0, 15).map((r) => r.padEnd(18, ".").split(""));
  const set = (x: number, y: number, ch: string) => void (body[y] && (body[y][x] = ch));
  if (band >= 0) {
    for (let x = 2; x <= 14; x++) set(x, 4, "c");
    for (let x = 4; x <= 14; x++) set(x, 5, "C");
    for (const [x, y] of [[1, 5], [2, 5], [1, 6]]) set(x, y, "c");
  }
  for (const [x, y, ch] of FACE[face] ?? []) set(x, y, ch);
  if (arm) for (const [x, y, ch] of [[16, 11, "."], [16, 10, "k"], [16, 9, "k"], [17, 8, "k"]] as const) set(x, y, ch);
  const top = body.map((r) => r.join(""));
  return pose === "s" ? ["", "", "", ...top, "....kmk....kmk...."] : [...top, ...LEGS[pose]];
}
/** 紙の ペンギン（12 × 14。up は ハイタッチの 手） */
const PENG = ["....kkkk....", "...kddddk...", "..kdwwwwdk..", "..kwkwwkwk..", "..kwwoowwk..", ".kdwwwwwwdk.", "kddwwwwwwddk", "kddwwlwwwddk", ".kdwwwlwwdk.", ".kdwwwwlwdk.", "..kwwwwwwk..", "...kkkkkk...", "...oo..oo...", "..mmm..mmm.."];
const PENG_UP = ["....kkkk....", "...kddddk...", "k.kdwwwwdk.k", "kdkwkwwkwkdk", ".kkwwoowwkk.", ".kdwwwwwwdk.", ".kdwwwwwwdk.", ".kdwwlwwwdk.", ".kdwwwlwwdk.", ".kdwwwwlwdk.", "..kwwwwwwk..", "...kkkkkk...", "...oo..oo...", "..mmm..mmm.."];
/** ほしの かたち（まわりに 紺の ふちを つけて 11 × 11） */
const STAR = ["....#....", "....#....", "...###...", "#########", ".#######.", "..#####..", "..##.##..", ".##...##.", ".#.....#."];
function starSprite(col: string) {
  const at = (x: number, y: number) => STAR[y]?.[x] === "#";
  const dark = shade(col, 0.28);
  return bake(11, 11, (X, Y) => {
    const [x, y] = [X - 1, Y - 1];
    if (at(x, y)) return (x === 4 && y === 2) || (x === 3 && y === 3) ? "#ffffff" : x >= 5 && y >= 4 ? dark : col;
    return at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? NAVY : null;
  });
}
/** せいひょうしゃ（こおりを きれいに する 車。上から 見た 形） */
const ZAMBONI = ["..kkkkkkkkkkkkkkkkkkkk..", ".kwwwwwwwwwwwwwwwwwwwwk.", ".kwbbbbbbbbbbbbbbbbbbwk.", ".kwwwwwwkkkkkkkkkwwwwwk.", ".kwwwwwwksssssssskwwwwk.", ".kwwwwwwkkkkkkkkkwwwwwk.", ".kwwwwwwwwwwwwwwwwwwwwk.", "kkkkkkkkkkkkkkkkkkkkkkkk", "kmmmmmmmmmmmmmmmmmmmmmmk", "kkkkkkkkkkkkkkkkkkkkkkkk"];
const SHADOW = ["..kkkkkkkk..", ".kkkkkkkkkk.", "..kkkkkkkk.."];
/** まわりの あかり 16 こ（かどの 板の 上に 4 こずつ） */
function lampSpots() {
  const { x0, y0, x1, y1, r } = RINK;
  const R = r + 2.2;
  const pts: number[][] = [];
  const corners = [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]];
  for (const [cx, cy, a0] of corners)
    for (let j = 0; j < 4; j++) {
      const a = a0 + (Math.PI / 2) * ((j + 0.5) / 4);
      pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    }
  return pts;
}

/* ───── 遊び（canvas。160 × 200 マスの リンク） ───── */

type Mode = "stars" | "draw";
type Phase = "ready" | "live" | "over";
type Result = { n: number; best: boolean; coins: readonly number[] };
type Ui = { mode: Mode; phase: Phase; held: boolean; left: number; n: number; ink: number; result: Result | null; tip: boolean; zam: boolean };
const UI0: Ui = { mode: "stars", phase: "ready", held: false, left: RUN, n: 0, ink: 0, result: null, tip: true, zam: false };
/** began：ほしあつめが はじまった（スマホなら リンクが ぜんぶ 見える ように） */
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; began(): void };
/** 字・きらきら（n こ） */
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; n?: number };
type Art = { c: CanvasRenderingContext2D; bg: HTMLCanvasElement; paper: HTMLCanvasElement; pc: CanvasRenderingContext2D; spr: Map<string, HTMLCanvasElement>; font: string; lamps: number[][] };
type Game = ReturnType<typeof createGame>;

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: Art | null = null;
  let [S, gone, held, seen, baked] = [1, false, false, true, ""];
  let mode: Mode = "stars";
  let phase: Phase = "ready";
  const s = newSkater();
  const pg = newPeng();
  const e8 = newEight();
  let stars: Star[] = [];
  /** gt：遊びの 時計（秒。止めた あいだは すすまない） */
  let [gt, raf, last, acc, slowAt, payT, overAt, cost] = [0, 0, 0, 0, -9, 0, 0, 0];
  /** n：あつめた ほし・combo：れんぞく（comboAt に とった）・endAt：おわる 時・waveN：ならびの 数・waveAt：つぎの ならびを 出す 時・nextN：いま とれる 8 の じの ほし */
  let [n, combo, comboAt, endAt, waveN, waveAt, nextN, left, shown8] = [0, 0, -9, 0, 0, -1, -1, RUN, false];
  /** band：バンダナの 色（-1 白）・ink：えかきの 色 */
  let [band, ink, tipOn] = [-1, 0, true];
  let [spinAt, happyAt, fiveAt, activeAt, rainAt, zamAt, autoAt] = [-9, -9, -9, -9, -9, -9, -9];
  let eightFx: { pts: number[]; t: number } | null = null;
  let runCoins: number[] = [];
  /** おしている ゆび（リンクの マス）・キー・2 かい タップ */
  const ptrs = new Map<number, [number, number]>();
  const keys = new Set<string>();
  const tap = { t: -1e9, x: 0, y: 0 };
  /** ほしあつめの あと（x, y, 時, 色 -1 は 灰色）と、さいごに あとを つけた 所 */
  const tr: number[] = [];
  let [lx, ly] = [s.x, s.y];
  const fx: Fx[] = [];
  const due: { at: number; f: () => void }[] = [];
  const evs: Ev[] = [];
  const snow: number[][] = [];
  const owe = { track: false, unlock: false, coins: 0 };

  /* ── 絵 ── */

  const later = (sec: number, f: () => void) => void due.push({ at: gt + sec, f });
  const popText = (x: number, y: number, t: string, c: string, big = false) => fx.push({ t: gt, x, y, s: t, c, big });
  const spark = (x: number, y: number, c: string, k = 8) => fx.push({ t: gt, x, y, c, n: calm() ? Math.min(k, 4) : k });
  const rainbow = (x: number, y: number, r: number) => {
    for (let i = 0; i < 8; i++) spark(x + Math.cos(i * 0.785) * r, y + Math.sin(i * 0.785) * r, HEX[i], 5);
  };
  function sprite(key: string, make: () => HTMLCanvasElement) {
    if (!art) return null;
    let img = art.spr.get(key);
    if (!img) art.spr.set(key, (img = make()));
    return img;
  }
  const shiroSpr = (pose: string, face: string, b: number, arm: boolean, flip: boolean) =>
    sprite(`s${pose}${face}${b}${arm ? 1 : 0}${flip ? 1 : 0}`, () => pix(shiroRows(pose, face, b, arm), { ...PAL, c: b >= 0 ? HEX[b] : "#ffffff", C: b >= 0 ? shade(HEX[b]) : "#c9d3e6" }, flip));
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    S = cv.width / W;
    draw();
  }
  /** リンク（まわりの 席・紺の ふちと 白い 板・こおり（つや と うすい 8 の じの 線）） */
  function rink(dark: boolean) {
    const [stand, dots, board, ice, sheen, mark] = dark ? ["#161b38", "#21274b", "#e9edf5", "#d3e3f0", "#e3eef8", "#b3cbe1"] : ["#2a3164", "#353d76", "#ffffff", "#e3f1fb", "#f5fbff", "#c4dbee"];
    return bake(W, H, (x, y) => {
      const [cx, cy] = [x + 0.5, y + 0.5];
      const d = rinkD(cx, cy);
      if (d > 4.2) return (x * 3 + y * 5) % 11 === 0 ? dots : stand;
      if (d > 3.2 || (d > 0.2 && d <= 1.2)) return NAVY;
      if (d > 0.2) return board;
      for (const oy of [ED.y - ED.r, ED.y + ED.r])
        if (Math.abs(Math.hypot(cx - ED.x, cy - oy) - ED.r) < 0.55 && (Math.floor(Math.atan2(cy - oy, cx - ED.x) * 10) & 1) === 0) return mark;
      return (x * 2 + y) % 41 < 2 && (x + y * 3) % 13 < 7 ? sheen : ice;
    });
  }
  function text(t: string, x: number, y: number, size: number, fill: string, alpha = 1) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(12, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.3), strokeStyle: NAVY, fillStyle: fill, globalAlpha: alpha });
    const half = c.measureText(t).width / 2 + 4;
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    const Y = Math.min(cv.height - px * 0.7, Math.max(px * 0.7, y * S));
    c.strokeText(t, X, Y);
    c.fillText(t, X, Y);
    c.globalAlpha = 1;
  }
  function draw() {
    if (!art || S < 0.2) return;
    const t0 = clock();
    if (baked !== `${mqDark.matches}`) {
      baked = `${mqDark.matches}`;
      art.bg = rink(mqDark.matches);
    }
    const { c, bg } = art;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(bg, 0, 0, cv.width, cv.height);
    const sq = (x: number, y: number, d: number, col: string, a = 1) => {
      c.globalAlpha = a;
      c.fillStyle = col;
      c.fillRect(Math.round((x - d / 2) * S), Math.round((y - d / 2) * S), Math.ceil(d * S), Math.ceil(d * S));
      c.globalAlpha = 1;
    };
    const put = (img: HTMLCanvasElement | null, x: number, y: number, a = 1) => {
      if (!img) return;
      c.globalAlpha = a;
      c.drawImage(img, Math.round(x * S), Math.round(y * S), Math.round(img.width * S), Math.round(img.height * S));
      c.globalAlpha = 1;
    };
    // まわりの あかり（れんぞくの 色・8 こ れんぞくと 8 の じは にじいろ・えかきは えらんだ 色）
    const hot = phase === "live" && combo >= 2 && gt - comboAt < COMBO;
    const many = gt < rainAt || (hot && combo >= 8);
    const lamp = mode === "draw" ? HEX[ink] : hot ? HEX[(combo - 1) % 8] : "#9aa4c2";
    // にじいろは ぐるぐる まわる（うごきを へらす 設定では とまった にじいろ）
    const turn = calm() ? 0 : Math.floor(gt * 6);
    art.lamps.forEach(([x, y], i) => sq(x, y, 2, many ? HEX[(i + turn) % 8] : lamp));
    // えかき・すべった あと
    if (mode === "draw") c.drawImage(art.paper, 0, 0, cv.width, cv.height);
    else
      for (let i = 0; i < tr.length; i += 4) {
        const a = gt - tr[i + 2];
        if (a < TRAIL) sq(Math.floor(tr[i]) + 0.5, Math.floor(tr[i + 1]) + 0.5, 1, tr[i + 3] < 0 ? "#8fb0cf" : HEX[tr[i + 3]], 0.65 * (1 - a / TRAIL));
      }
    // ドレミの 8 の みちしるべ（うすい 点）
    if (stars.some((q) => q.n >= 0)) for (const oy of [ED.y - ED.r, ED.y + ED.r]) for (let k = 0; k < 20; k++) sq(ED.x + Math.cos(k * 0.314) * ED.r, oy + Math.sin(k * 0.314) * ED.r, 1, "#7f8bb5", 0.55);
    // ほし（きえる 前は ちかちか・じゅんばんを まつ ほしは うすく・いま とれる 8 の じの ほしは わが ひろがる）
    for (const q of stars) {
      if (q.hide) continue;
      const a = gt - q.t0;
      const rest = q.ttl - a;
      // もうすぐ きえる ほしは ちかちか（うごきを へらす 設定では うすく）
      const fading = rest < 1.6;
      if (fading && !calm() && Math.floor(rest * 5) % 2 === 0) continue;
      if (a < 0.12) {
        sq(q.x, q.y, 3, q.gold ? HEX[2] : HEX[q.c]);
        continue;
      }
      const wait = q.n >= 0 && q.n !== nextN;
      if (q.n >= 0 && !wait && !calm()) {
        const k = (gt * 1.4) % 1;
        Object.assign(c, { globalAlpha: 1 - k, strokeStyle: HEX[q.c], lineWidth: Math.ceil(S) });
        c.beginPath();
        c.arc(q.x * S, q.y * S, (6 + k * 8) * S, 0, Math.PI * 2);
        c.stroke();
        c.globalAlpha = 1;
      }
      const bob = calm() || wait ? 0 : Math.round(Math.sin(gt * 4 + q.x) * 0.8);
      put(sprite(q.gold ? "gold" : `star${q.c}`, () => starSprite(q.gold ? "#f7d03a" : HEX[q.c])), q.x - 5.5, q.y - 5.5 + bob, wait ? 0.38 : fading && calm() ? 0.55 : 1);
      if (q.gold && Math.floor(gt * 3 + q.x) % 2 === 0) for (const [dx, dy] of [[-7, -5], [7, 4]]) sq(q.x + dx, q.y + dy, 1, "#ffffff");
    }
    // せいひょうしゃ（上から 下へ。とおった あとは つるつる）
    if (zamAt >= 0) {
      const zy = zamY();
      for (let x = 0; x < W; x++) if (rinkD(x + 0.5, zy) < -0.6) sq(x + 0.5, zy - 1, 1.2, "#ffffff", 0.8);
      put(sprite("zam", () => pix(ZAMBONI, PAL)), ED.x - 12, zy - 10);
    }
    // かげ・ペンギン・しろ（下に いる ほうを あとに）
    const shadow = sprite("shadow", () => pix(SHADOW, { k: "rgba(31, 37, 71, 0.2)" }));
    for (const who of pg.y < s.y ? [0, 1] : [1, 0]) {
      if (who === 0) {
        const up = gt - fiveAt < 0.5;
        put(shadow, pg.x - 6, pg.y - 1);
        put(sprite(up ? "pengUp" : "peng", () => pix(up ? PENG_UP : PENG, PAL)), pg.x - 6, pg.y - 13 - (up ? 2 : 0));
        continue;
      }
      const sitting = s.sit > 0;
      let pose = sitting ? "s" : s.push ? (Math.floor(s.stride * 2) % 2 ? "a" : "b") : "g";
      let face = sitting ? "d" : gt - happyAt < 0.7 ? "h" : "n";
      let flip = s.face < 0;
      if (gt - spinAt < SPIN && !sitting) {
        const k = Math.floor((gt - spinAt) / 0.075) % 4;
        pose = "g";
        if (k % 2) face = "b";
        if (k === 2) flip = !flip;
      }
      put(shadow, s.x - 6, s.y - 1);
      put(shiroSpr(pose, face, band, gt - fiveAt < 0.5, flip), s.x - 9, s.y - 18);
      // すてんの とき 頭の 上で 小さな ほしが まわる
      if (sitting) for (let k = 0; k < 3; k++) sq(s.x + Math.cos(gt * 7 + k * 2.1) * 6, s.y - 19 + Math.sin(gt * 7 + k * 2.1) * 1.6, 1.4, "#f7d03a");
    }
    // 8 の じ（えがいた 道が 8 色に ひかる）
    if (eightFx && gt - eightFx.t < 2.4) {
      const { pts } = eightFx;
      const fade = Math.min(1, (2.4 - (gt - eightFx.t)) / 0.5);
      const shift = calm() ? 0 : Math.floor(gt * 8);
      for (let j = 0; j < pts.length; j += 2) sq(pts[j], pts[j + 1], 2, HEX[(Math.floor(j / 8) + shift) % 8], fade);
    }
    // ゆき
    for (const [x, y] of snow) {
      sq(Math.floor(x) + 0.5, Math.floor(y) + 1.5, 1, "#9fbedb", 0.7);
      sq(Math.floor(x) + 0.5, Math.floor(y) + 0.5, 1, "#ffffff");
    }
    // きらきら・字
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const a = gt - f.t;
      if (a > (f.s ? (f.big ? 1.4 : 0.9) : 0.4)) fx.splice(i, 1);
      else if (f.n) for (let k = 0; k < f.n; k++) sq(f.x + Math.cos((k / f.n) * 6.283 + f.t) * (2 + a * 34), f.y + Math.sin((k / f.n) * 6.283 + f.t) * (2 + a * 34), 1.4, f.c, 1 - a / 0.4);
    }
    for (const f of fx) if (f.s) text(f.s, f.x, f.y - (calm() ? 0 : (gt - f.t) * (f.big ? 5 : 12)), f.big ? 14 : 7.5, f.c, gt - f.t < (f.big ? 1.1 : 0.65) ? 1 : 0.45);
    cost = clock() - t0;
  }

  /* ── 時間（1/240 秒ずつ。止めた あいだは すすまない） ── */

  const live = () => phase === "live";
  const busy = () =>
    (live() && !held) || ptrs.size > 0 || keys.size > 0 || autoAt >= 0 || zamAt >= 0 || s.sit > 0 || fx.length > 0 || due.length > 0 ||
    Math.hypot(s.vx, s.vy) > 0.5 || Math.hypot(pg.vx, pg.vy) > 0.5 || gt - activeAt < 5 || (eightFx !== null && gt - eightFx.t < 2.4);
  function kick() {
    if (raf || !art || gone || held || !seen || document.hidden) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone || held || !seen) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    // 止めて つづけた ときは 少し ゆっくりから
    acc += dt * Math.min(1, 0.35 + (gt - slowAt) / 0.8);
    for (; acc >= DT; acc -= DT) tick();
    draw();
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }
  function tick() {
    gt += DT;
    for (let i = 0; i < due.length; i++) if (gt >= due[i].at) due.splice(i--, 1)[0].f();
    if (autoAt >= 0) autoStep();
    else {
      // ねらい：さいごに おした ゆび・やじるしキー（こおりの 中へ）
      let [on, tx, ty] = [false, s.x, s.y];
      let p: [number, number] | undefined;
      for (const v of ptrs.values()) p = v;
      if (p) [on, tx, ty] = [true, ...clampIn(p[0], p[1], 7)];
      else if (keys.size) {
        const [dx, dy] = [(keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0), (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0)];
        const d = Math.hypot(dx, dy);
        if (d) [on, tx, ty] = [true, ...clampIn(s.x + (dx / d) * 60, s.y + (dy / d) * 60, 9)];
      }
      stepSkater(s, on, tx, ty, evs);
    }
    stepPeng(pg, s, gt, !live() && gt - activeAt > 5, rand, evs);
    for (let i = 0; i < evs.length; i++) happen(evs[i]);
    evs.length = 0;
    if (Math.hypot(s.vx, s.vy) > 4 && Math.hypot(s.x - lx, s.y - ly) >= 1.2) mark();
    const hit = feedEight(e8, s.x, s.y, gt);
    if (hit) eight(hit);
    if (mode === "stars") starTick();
    if (zamAt >= 0) zamTick();
    if (tr.length && gt - tr[2] > TRAIL) {
      let k = 0;
      while (k < tr.length && gt - tr[k + 2] > TRAIL) k += 4;
      tr.splice(0, k);
    }
    if (!calm())
      for (const f of snow) {
        f[1] += f[2] * DT;
        f[0] += Math.sin(gt * 1.3 + f[3]) * 5 * DT;
        if (f[1] > H + 1) {
          f[1] = -2;
          f[0] = rand() * W;
        }
      }
  }
  /** すべった あと（えかきは のこる 2 マスの 線・ほしあつめは 2 本の ブレードの あと） */
  function mark() {
    const [x0, y0, x1, y1] = [lx, ly, s.x, s.y];
    lx = x1;
    ly = y1;
    if (mode === "draw") {
      if (!art) return;
      const k = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.7);
      art.pc.fillStyle = HEX[ink];
      for (let j = 1; j <= k; j++) art.pc.fillRect(Math.floor(x0 + ((x1 - x0) * j) / k - 1), Math.floor(y0 + ((y1 - y0) * j) / k - 1), 2, 2);
      return;
    }
    const v = Math.hypot(s.vx, s.vy) || 1;
    const [px, py] = [(-s.vy / v) * 1.6, (s.vx / v) * 1.6];
    const col = phase === "live" && combo >= 2 && gt - comboAt < COMBO ? (combo - 1) % 8 : -1;
    tr.push(x1 + px, y1 + py, gt, col, x1 - px, y1 - py, gt, col);
  }
  /** 確かめる用：きれいな 8 の じを 5 秒で すべる（まん中から 上の わを みぎまわり → 下の わを ひだりまわり） */
  function autoStep() {
    const u = (gt - autoAt) / 5;
    if (u >= 1.02) {
      autoAt = -9;
      return;
    }
    const r = ED.r + 2;
    const a = u < 0.5 ? Math.PI / 2 + Math.PI * 4 * u : -Math.PI / 2 - Math.PI * 4 * (u - 0.5);
    const [x, y] = [ED.x + Math.cos(a) * r, ED.y + 8 + (u < 0.5 ? -r : r) + Math.sin(a) * r];
    s.vx = (x - s.x) / DT;
    s.vy = (y - s.y) / DT;
    s.x = x;
    s.y = y;
    s.push = true;
    s.stride += DT * 2.4;
    if (Math.abs(s.vx) > 10) s.face = s.vx > 0 ? 1 : -1;
  }
  const zamY = () => RINK.y0 - 4 + (RINK.y1 - RINK.y0 + 12) * Math.min(1, (gt - zamAt) / ZAM);
  function zamTick() {
    if (!art) return;
    art.pc.clearRect(0, 0, W, Math.max(0, Math.floor(zamY() - 1)));
    if (gt - zamAt < ZAM) return;
    zamAt = -9;
    art.pc.clearRect(0, 0, W, H);
    spark(ED.x, H - 20, "#ffffff", 8);
    ring("bell", 0.14, [12, 19], 0.08);
    hooks.ui({ zam: false });
    hooks.say("こおりが きれいに なった。");
  }

  /* ── ほしあつめ ── */

  /** はじめの ほし（しろから はなれた 所。とると はじまる） */
  function readyStar(): Star {
    const [x, y] = [[ED.x, 84], [ED.x, 150], [40, 112], [120, 112]].find(([x, y]) => Math.hypot(x - s.x, y - (s.y - 8)) > 45) ?? [ED.x, 84];
    return { x, y, c: 0, gold: false, t0: gt - 1, ttl: 1e9, n: -1, hide: false };
  }
  function starTick() {
    // きえる（8 の じの ほしが きえたら、かくれた さいごの ほしも）
    for (let i = stars.length - 1; i >= 0; i--) {
      const q = stars[i];
      if (!q || q.hide || gt - q.t0 < q.ttl) continue;
      stars.splice(i, 1);
      spark(q.x, q.y, "#b9c3db", 4);
      if (q.n >= 0) for (let j = stars.length - 1; j >= 0; j--) if (stars[j].hide) stars.splice(j, 1);
    }
    nextN = nextOf(stars, gt);
    // とる（からだの まん中から 11 マス）
    if (phase !== "over")
      for (let i = stars.length - 1; i >= 0; i--) {
        const q = stars[i];
        if (q.hide || (q.n >= 0 && q.n !== nextN) || Math.hypot(q.x - s.x, q.y - (s.y - 8)) > 11) continue;
        stars.splice(i, 1);
        got(q);
        nextN = nextOf(stars, gt);
      }
    if (phase !== "live" || held) return;
    // つぎの ならび（金の ほしと おくりもの（n -2）の ほかが なくなって 0.35 秒あと）・のこり 時間
    if (!stars.some((q) => !q.gold && q.n !== -2)) {
      if (waveAt < 0) waveAt = gt + 0.35;
      else if (gt >= waveAt) {
        waveAt = -1;
        newWave();
      }
    }
    if (gt >= endAt) return finish();
    const l = Math.ceil(endAt - gt);
    if (l !== left) {
      left = l;
      hooks.ui({ left });
      if (l <= 5) ring("chip", 0.1, [7]);
    }
  }
  function newWave() {
    const k = pickWave(waveN++, gt - (endAt - RUN), !shown8 && n >= 8, rand);
    const fresh = makeWave(k, s.x, s.y, gt, rand);
    // のこっている 金の ほし・おくりものは そのまま
    stars = stars.filter((q) => q.gold || q.n === -2).concat(fresh);
    if (k === "eight") {
      shown8 = true;
      popText(ED.x, 22, "ドレミの じゅんに とってね♪", "#ffffff");
      ring("bell", 0.16, [0, 4, 7], 0.08);
      hooks.say("ほしが 8 この ならびで 出た。ドレミの じゅんに とってね。");
    }
    for (const q of fresh) if (!q.hide) spark(q.x, q.y, q.gold ? HEX[2] : HEX[q.c], 4);
  }
  function got(q: Star) {
    combo = gt - comboAt < COMBO ? combo + 1 : 1;
    comboAt = gt;
    band = q.gold ? 2 : q.c;
    happyAt = gt;
    if (q.gold) ring("bell", 0.22, [12, 16, 19, 24], 0.05);
    else ring("box", 0.28, [SCALE[q.c] + 12]);
    spark(q.x, q.y, q.gold ? HEX[2] : HEX[q.c], q.gold ? 12 : 8);
    if (phase === "ready") begin();
    if (phase !== "live") return;
    const was = n;
    n += q.gold ? 3 : 1;
    hooks.ui({ n });
    popText(q.x, q.y - 9, q.gold ? "+3" : combo >= 2 ? `${combo} れんぞく！` : "+1", q.gold ? "#f7d03a" : "#ffffff");
    if (combo === 8) {
      rainbow(s.x, s.y - 9, 12);
      ring("chip", 0.14, SCALE.map((v) => v + 12), 0.04, 0.1);
    }
    // きょうの おねがいと コインは、けっかが 出てから（あそんでいる とちゅうに ページの ほかの 所を 動かさない）
    if (was < 5 && n >= 5 && !tracked) {
      tracked = true;
      owe.track = true;
      popText(ED.x, 52, `${nb(5, "こ")}！`, "#ffffff", true);
    }
    for (const g of GOALS) if (was < g && n >= g) reach(g);
  }
  /** 1 回で 10・20・30 こ（はじめて とどいたら コイン 1 まい） */
  function reach(g: number) {
    popText(ED.x, 52, `${nb(g, "こ")}！`, "#f7d03a", true);
    ring("bell", 0.2, [12, 16, 19], 0.07);
    const rec = getRec();
    if (rec.paid.includes(g)) return;
    saveRec({ ...rec, paid: [...rec.paid, g].sort((a, b) => a - b) });
    owe.coins++;
    runCoins.push(g);
    later(0.45, () => popText(ED.x, 68, "コイン +1", "#f7d03a"));
  }
  /** ほしあつめを はじめる（はじめの ほしを とった・［はじめる］・［もういちど］） */
  function begin() {
    if (phase === "live") return;
    // まえの けっかの ごほうびが のこっていたら 先に（けっかが 出て すぐ［もういちど］を おした とき）
    if (owe.track || owe.coins) payOut(true);
    phase = "live";
    held = false;
    [n, combo, waveN, waveAt, shown8, left] = [0, 0, 1, -1, false, RUN];
    endAt = gt + RUN;
    runCoins = [];
    for (const q of stars) q.ttl = Math.min(q.ttl, gt - q.t0 + 6.5);
    tipOn = false;
    popText(ED.x, 34, "スタート！", "#ffffff", true);
    ring("pop", 0.2, [0, 7], 0.08);
    hooks.ui({ phase, held: false, n: 0, left: RUN, result: null, tip: false });
    hooks.say(`はじまり！ ${nb(RUN, "びょう")}で ほしを あつめよう。`);
    hooks.began();
    kick();
  }
  function finish() {
    phase = "over";
    overAt = clock();
    for (const q of stars) if (!q.hide) spark(q.x, q.y, "#b9c3db", 4);
    stars = [];
    left = 0;
    combo = 0;
    const rec = getRec();
    const best = n > rec.best;
    if (best) saveRec({ ...rec, best: n });
    if (n > 0) rainbow(s.x, s.y - 10, 14);
    ring("box", 0.3, n > 0 ? [0, 4, 7, 12, 16, 19, 24] : [7, 4, 0], n > 0 ? 0.08 : 0.14);
    hooks.ui({ phase, left: 0, result: { n, best, coins: [...runCoins] } });
    hooks.say(`おしまい！ ほし ${nb(n, "こ")}。${best ? "さいこう きろく！" : ""}${runCoins.length ? ` 夢中コイン +${runCoins.length}。` : ""}`);
    // けっかが 出て 0.8 秒あとに ごほうび
    if (owe.track || owe.coins) pay();
  }
  /** あそびを かえる（ほしあつめは はじめの ほしから） */
  function setMode(m: Mode) {
    if (m === mode) return;
    leave();
    mode = m;
    [held, phase, combo, n, left, tipOn] = [false, "ready", 0, 0, RUN, true];
    stars = m === "stars" ? [readyStar()] : [];
    tr.length = 0;
    band = m === "draw" ? ink : -1;
    lx = s.x;
    ly = s.y;
    hooks.ui({ mode, phase, held: false, n: 0, left: RUN, result: null, tip: true });
    draw();
    kick();
  }

  /* ── できごと ── */

  function happen(e: Ev) {
    if (e.k === "bump") {
      if (e.v > 25) resetEight(e8);
      if (e.v > 40) {
        ring("chip", Math.min(0.14, e.v / 900), [-12]);
        spark(e.x, e.y, "#ffffff", 4);
      }
    } else if (e.k === "slip") {
      resetEight(e8);
      combo = 0;
      ring("swish", 0.14, [0]);
      ring("pluck", 0.16, [7, 4, 0], 0.09, 0.05);
      popText(s.x, s.y - 26, "すてん！", "#ffffff");
      later(1.0, () => popText(s.x, s.y - 26, "よいしょ", "#7fd0f5"));
    } else if (e.k === "five") {
      fiveAt = gt;
      happyAt = gt;
      popText(e.x, e.y - 4, "ハイタッチ！", "#7fd0f5");
      ring("pop", 0.2, [12, 19], 0.08);
      spark(e.x, e.y + 6, "#ffffff", 8);
      // ほしあつめの とちゅうなら、ペンギンから ほしの おくりもの
      if (phase === "live") {
        const [q] = makeWave("one", s.x, s.y, gt, rand);
        q.ttl = 5;
        q.n = -2;
        stars.push(q);
        spark(q.x, q.y, HEX[q.c], 6);
      }
    }
  }
  /** 8 の じが できた（pts：えがいた 道） */
  function eight(pts: number[]) {
    eightFx = { pts, t: gt };
    rainAt = gt + 2.4;
    happyAt = gt;
    popText(ED.x, 40, "8 の じ！", "#ffffff", true);
    for (let k = 0; k < 8; k++) {
      const j = 2 * Math.floor((k / 8) * (pts.length / 2));
      spark(pts[j], pts[j + 1], HEX[k], 6);
    }
    ring("bell", 0.2, SCALE.map((v) => v + 12), 0.07);
    const rec = getRec();
    if (!rec.eight) saveRec({ ...rec, eight: true });
    const first = !getSaved().found.skate;
    if (first) {
      owe.unlock = true;
      pay();
      later(0.7, () => popText(ED.x, 58, "ひみつ みつけた！", "#f7d03a"));
    }
    hooks.say(first ? "8 の じ！ ひみつ「こおりの 8 の じ」を 見つけた！" : "8 の じ！");
  }
  function pay() {
    window.clearTimeout(payT);
    payT = window.setTimeout(() => payOut(), 800);
  }
  /** ごほうびを わたす。ひみつは いつでも、おねがいと コインは ほしあつめの とちゅうでは わたさない（all：ページを はなれる 時などは ぜんぶ） */
  function payOut(all = false) {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.unlock) unlock("skate");
    owe.unlock = false;
    if (!all && live()) return;
    if (owe.track) track("skate");
    if (owe.coins) addCoins(owe.coins);
    owe.track = false;
    owe.coins = 0;
  }
  /** ページを はなれる・タブを かえる・あそびを かえる：ごほうびを すぐ わたす（ほしあつめの とちゅうなら、そこまでの 数で さいこう きろくも） */
  function leave() {
    if (live() && n > getRec().best) saveRec({ ...getRec(), best: n });
    payOut(true);
  }

  /* ── 止める・つづける ── */

  function hold() {
    window.cancelAnimationFrame(raf);
    raf = 0;
    keys.clear();
    ptrs.clear();
    if (!live() || held) return;
    held = true;
    hooks.ui({ held: true });
    draw();
  }
  function resume() {
    held = false;
    slowAt = gt;
    hooks.ui({ held: false });
    kick();
  }
  function near() {
    if (art || gone) return;
    const c = cv.getContext("2d");
    const paper = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const pc = paper.getContext("2d");
    if (!c || !pc) return;
    art = { c, bg: rink(mqDark.matches), paper, pc, spr: new Map(), font: getComputedStyle(cv).fontFamily || "sans-serif", lamps: lampSpots() };
    baked = `${mqDark.matches}`;
    if (mode === "stars" && !stars.length) stars = [readyStar()];
    for (let i = 0; i < 22; i++) snow.push([rand() * W, rand() * H, 8 + rand() * 9, rand() * 6.28]);
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "ドレミのじゅんにとってね♪8のじ！ひみつみつけたれんぞく+13こコインすてんよいしょハイタッチ0123456789").then(() => draw(), () => {});
  }
  const tipOff = () => void (tipOn && hooks.ui({ tip: (tipOn = false) }));
  /** くるっと 回る（2 かい タップ・スペース） */
  function spin() {
    near();
    if (held || gone || gt - spinAt < SPIN || s.sit > 0) return;
    spinAt = gt;
    activeAt = gt;
    ring("swish", 0.12, [7]);
    ring("chip", 0.12, [12, 16, 19, 24], 0.05, 0.05);
    rainbow(s.x, s.y - 9, 9);
    kick();
  }

  const onTheme = () => draw();
  const onVis = () => {
    if (!document.hidden) return kick();
    hold();
    // スマホは タブを かえた まま 閉じられる ことが あるので、ごほうびは ここで わたしておく
    payOut(true);
  };
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);
  /** 画面の 所 → リンクの マス */
  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = cv.getBoundingClientRect();
    return [((cx - r.left) / Math.max(1, r.width)) * W, ((cy - r.top) / Math.max(1, r.height)) * H];
  };
  /** えかきの 絵を 画像に（5 ばいの 800 × 1000。明るい リンクに 絵と しろ） */
  function photo(): Blob | null {
    if (!art) return null;
    const K = 5;
    const out = Object.assign(document.createElement("canvas"), { width: W * K, height: H * K });
    const c = out.getContext("2d");
    if (!c) return null;
    c.imageSmoothingEnabled = false;
    c.drawImage(rink(false), 0, 0, W * K, H * K);
    c.drawImage(art.paper, 0, 0, W * K, H * K);
    const me = shiroSpr("g", "h", band, false, s.face < 0);
    if (me) c.drawImage(me, Math.round((s.x - 9) * K), Math.round((s.y - 18) * K), 18 * K, 19 * K);
    Object.assign(c, { font: `${5 * K}px ${art.font}`, textAlign: "right", textBaseline: "alphabetic", fillStyle: "#ffffff", strokeStyle: NAVY, lineWidth: 2 * K, lineJoin: "round" });
    c.strokeText("しろの スケート", (W - 4) * K, (H - 2) * K);
    c.fillText("しろの スケート", (W - 4) * K, (H - 2) * K);
    try {
      const url = out.toDataURL("image/png");
      const bin = atob(url.slice(url.indexOf(",") + 1));
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new Blob([u8], { type: "image/png" });
    } catch {
      return null;
    }
  }

  return {
    near,
    hold,
    spin,
    setMode,
    photo,
    /** ほしあつめの とちゅう（止めて いない） */
    live: () => live() && !held,
    /** ［はじめる］［とめる］［つづき］［もういちど］ */
    press() {
      near();
      if (held) return resume();
      if (mode === "draw") return;
      if (phase === "ready") return begin();
      if (phase === "over") {
        // けっかが 出てすぐの 押しまちがいは 数えない（ほんとうの 時計で）
        if (clock() - overAt > 600) begin();
        return;
      }
      hold();
    },
    /** ゆび・マウスで おした（down）・うごかした */
    touch(id: number, cx: number, cy: number, down: boolean) {
      near();
      if (down && held) resume();
      if (held || gone || (!down && !ptrs.has(id))) return;
      ptrs.delete(id);
      ptrs.set(id, toWorld(cx, cy));
      activeAt = gt;
      if (down) {
        tipOff();
        const now = clock();
        if (now - tap.t < 330 && Math.hypot(cx - tap.x, cy - tap.y) < 32) {
          tap.t = -1e9;
          spin();
        } else {
          tap.t = now;
          tap.x = cx;
          tap.y = cy;
        }
      }
      kick();
    },
    lift: (id: number) => void ptrs.delete(id),
    /** やじるしキーを おした・はなした */
    key(k: string, down: boolean) {
      if (!down) return void keys.delete(k);
      near();
      if (held) resume();
      keys.add(k);
      activeAt = gt;
      tipOff();
      kick();
    },
    keysOff: () => keys.clear(),
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else hold();
    },
    /** えかきの 色 */
    setInk(k: number) {
      near();
      ink = k;
      band = k;
      activeAt = gt;
      hooks.ui({ ink: k });
      ring("box", 0.2, [SCALE[k] + 12]);
      draw();
      kick();
    },
    /** ［けす］：せいひょうしゃが こおりを きれいに（うごきを へらす 設定なら すぐ） */
    clear() {
      near();
      if (!art || zamAt >= 0) return;
      activeAt = gt;
      ring("swish", 0.16, [-5]);
      if (calm()) {
        art.pc.clearRect(0, 0, W, H);
        hooks.say("こおりが きれいに なった。");
        draw();
        return;
      }
      zamAt = gt;
      hooks.ui({ zam: true });
      kick();
    },
    destroy() {
      leave();
      gone = true;
      art = null;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(payT);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({
            mode, phase, held, seen, n, combo, left, ink, band, gt, raf: raf > 0, ready: !!art, S, cost, tracked, owe: { ...owe }, rec: getRec(), fx: fx.length, due: due.length, trail: tr.length / 4,
            skater: { x: s.x, y: s.y, vx: s.vx, vy: s.vy, sit: s.sit }, spin: gt - spinAt < SPIN, five: gt - fiveAt < 0.5, peng: { x: pg.x, y: pg.y }, stars: stars.map((q) => ({ x: q.x, y: q.y, c: q.c, gold: q.gold, n: q.n, hide: q.hide })), nextN, points: e8.xs.length,
          }),
          /** あそびを えらんで（ほしあつめなら すぐ はじめる） */
          start: (m: Mode = "stars") => (near(), setMode(m), m === "stars" && begin(), phase),
          /** きれいな 8 の じを すべる（まん中から 5 秒） */
          eight: () => (near(), (s.sit = 0), (s.x = ED.x), (s.y = ED.y + 8), (lx = s.x), (ly = s.y), resetEight(e8), (autoAt = gt), kick(), true),
          /** ほしを k こ とった ことに する（ほしあつめの とちゅう） */
          stars: (k: number) => {
            for (let i = 0; i < k; i++) got({ x: s.x, y: s.y - 8, c: i % 8, gold: false, t0: gt, ttl: 9, n: -1, hide: false });
            draw();
            return n;
          },
          end: () => (live() && finish(), phase),
          /** すてん（はやく 上の ふちへ） */
          slip: () => ((s.sit = 0), (s.x = ED.x), (s.y = RINK.y0 + 30), (s.vx = 0), (s.vy = -150), kick(), true),
          /** ペンギンが すぐ ハイタッチに くる */
          five: () => ((pg.five = 0), (pg.next = 0), (pg.x = s.x + 16), (pg.y = s.y), (activeAt = gt), kick(), true),
          step: (sec: number) => (Array.from({ length: Math.round(sec / DT) }, tick), draw(), phase),
          /** 1 まい 描く 時間（ミリ秒） */
          bench: (k: number) => ((t1) => (Array.from({ length: k }, draw), (clock() - t1) / k))(clock()),
        }
      : null,
  };
}

/* ───── 画面 ───── */

/** ほしの 小さな 図（あそびかた・けっか・下の 帯） */
const STAR_SVG = <path d="M19 2.5l2.6 6.4 6.9.4-5.3 4.4 1.8 6.7L19 16.6l-6 3.8 1.8-6.7-5.3-4.4 6.9-.4z" fill="#f7d03a" stroke={NAVY} strokeWidth="1.5" strokeLinejoin="round" />;
/** あそびかたの 小さな 図（すべる・ほし・くるっ） */
const HOW = [
  ["おして すべる", "はなすと すーっ", <><circle key="a" cx="11" cy="12" r="6" fill="#7fd0f5" stroke={NAVY} strokeWidth="1.6" /><path key="b" d="M20 12h14M29 7l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></>],
  ["ほしを とる", `${nb(8, "色の")} 音`, STAR_SVG],
  [`${nb(2, "かい")} タップ`, "くるっと まわる", <path key="a" d="M25.5 6.5A8 8 0 1 0 27 13M27 3.5v4.5h-4.5" fill="none" stroke="#8e7cf0" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />],
] as const;

export function SecretSkate() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  /** 保存する 画像（スマホで 長押しする ために 大きく 見せる） */
  const [shown, setShown] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** キーで あそんでいる */
  const kb = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((x) => (x === t ? `${t} ` : t)),
      began: () => {
        // 箱の 上か 下が かくれていたら、ぜんぶ 見える ように（上の 帯・下の タブの ぶんも。入りきらなければ 上を そろえる）
        const r = boxRef.current?.getBoundingClientRect();
        if (!r) return;
        const [lo, hi] = [64, window.innerHeight - (window.innerWidth < 1024 ? 57 : 0) - 8];
        const by = r.top < lo || r.height > hi - lo ? r.top - lo : r.bottom > hi ? r.bottom - hi : 0;
        if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    // 章が 近づいたら（手が あいた ときに）描く・リンクが かくれたら 止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : setTimeout(g.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuSkate = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuSkate;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // けっかが 出た：キーで あそんでいた 人は［もういちど］へ
  useEffect(() => {
    if (ui.result && kb.current) boxRef.current?.querySelector<HTMLButtonElement>(".hs-sk-again")?.focus({ preventScroll: true });
  }, [ui.result]);
  useEffect(() => {
    if (!shown) return;
    return () => URL.revokeObjectURL(shown);
  }, [shown]);

  /** リンクを おした：おしている あいだ しろが その ほうへ */
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0) || (e.target as HTMLElement).closest("button, .hs-sk-card")) return;
    e.preventDefault();
    primeAudio();
    kb.current = false;
    if (document.activeElement !== stageRef.current) stageRef.current?.focus({ preventScroll: true });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* とらえられなくても、リンクの 上なら うごく */
    }
    g.touch(e.pointerId, e.clientX, e.clientY, true);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => gameRef.current?.touch(e.pointerId, e.clientX, e.clientY, false);
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    gameRef.current?.lift(e.pointerId);
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const onStage = e.target === stageRef.current;
    const k = e.key;
    if (onStage && /^Arrow(Up|Down|Left|Right)$/.test(k)) {
      e.preventDefault();
      kb.current = true;
      if (e.type === "keydown") primeAudio();
      return g.key(k, e.type === "keydown");
    }
    if (e.type !== "keydown" || e.repeat) return;
    if (onStage && k === " ") {
      e.preventDefault();
      primeAudio();
      g.spin();
    } else if (onStage && k === "Enter") {
      e.preventDefault();
      primeAudio();
      kb.current = true;
      g.press();
    } else if (onStage && ui.mode === "draw" && /^[1-8]$/.test(k)) {
      e.preventDefault();
      primeAudio();
      g.setInk(Number(k) - 1);
    } else if ((k === "p" || k === "P" || k === "Escape") && g.live()) {
      e.preventDefault();
      g.hold();
    }
  };
  /** 大きな ボタン（はじめる・とめる・つづき・もういちど）。キーで おしたら リンクへ */
  const go = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    if (!g) return;
    primeAudio();
    kb.current = e.detail === 0;
    g.press();
    if (kb.current && ui.phase !== "over") stageRef.current?.focus({ preventScroll: true });
  };
  const again = () => {
    primeAudio();
    gameRef.current?.press();
    stageRef.current?.focus({ preventScroll: true });
  };
  const pick = (m: Mode) => {
    primeAudio();
    gameRef.current?.setMode(m);
  };
  const paint = (k: number) => {
    primeAudio();
    gameRef.current?.setInk(k);
  };
  const wipe = () => {
    primeAudio();
    gameRef.current?.clear();
  };
  /** ［しゃしん］：スマホは 共有の 画面 → だめなら 大きく 見せて 長押し、パソコンは ファイル */
  const save = async () => {
    const g = gameRef.current;
    if (!g || saving) return;
    primeAudio();
    const b = g.photo();
    if (!b) return setSaid("画像に できませんでした。もう一度 おしてみてね。");
    setSaving(true);
    try {
      const file = typeof File === "function" ? new File([b], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろの スケート" });
          setSaid("画像を、共有の 画面に 出しました。");
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setShown(URL.createObjectURL(b));
        setSaid("画像を 出しました。長押しして 保存してね。");
        return;
      }
      const url = URL.createObjectURL(b);
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.3, [0, 7, 12], 0.08);
      setSaid(`画像を 保存しました（${FILE}）。`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setSaving(false);
    }
  };
  const closeShown = () => setShown(null);
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const draw = ui.mode === "draw";
  const live = ui.phase === "live" && !ui.held;
  const r = ui.result;
  const label = ui.held ? "つづき" : live ? "とめる" : ui.phase === "over" ? "もういちど" : "はじめる";
  const left = ui.phase === "over" ? 0 : ui.left;

  return (
    <section className="hm-sec hs-sk" aria-labelledby="hs-sk-h">
      <div className="hm-wrap">
        <h2 id="hs-sk-h" className="hm-h2 px-title">
          しろの<wbr />スケート
        </h2>
        <p className="hm-lead">
          <span className="keep">{"こおりの うえを すべって、"}</span>
          <span className="keep">{"ほしを あつめよう。"}</span>
        </p>

        <div className="hs-sk-game">
          <div className="hs-sk-seg" role="group" aria-label="あそび">
            {([["stars", "ほしあつめ", nb(RUN, "びょう")], ["draw", "こおりの えかき", "じゆうに"]] as const).map(([m, name, note]) => (
              <button key={m} type="button" aria-pressed={ui.mode === m} disabled={live} onClick={() => pick(m)}>
                <span>{name}</span>
                <small>{note}</small>
              </button>
            ))}
          </div>

          <div ref={boxRef} className={`hs-sk-box${live ? " is-live" : ""}${draw ? " is-draw" : ""}`} onKeyDown={key} onKeyUp={key}>
            <div className="hs-sk-bar is-top">
              {draw ? (
                <div className="hs-sk-inks" role="group" aria-label="えかきの 色">
                  {HEX.map((col, i) => (
                    <button key={col} type="button" className="hs-sk-ink" style={{ "--c": col } as CSSProperties} aria-pressed={ui.ink === i} aria-label={IRO[i]} onClick={() => paint(i)} />
                  ))}
                </div>
              ) : (
                <>
                  <p className={`hs-sk-chip${ui.phase === "live" && left <= 5 ? " is-hurry" : ""}`} role="img" aria-label={`のこり ${nb(left, "びょう")}`}>
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M10 4.5a6.5 6.5 0 1 0 .01 0zM10 7.5v3.5l2.6 1.7M8 1.8h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    <small>のこり</small>
                    <b>{left}</b>
                  </p>
                  <p className="hs-sk-chip is-best" role="img" aria-label={`さいこう ${nb(rec.best, "こ")}`}>
                    <small>さいこう</small>
                    <b>{rec.best}</b>
                  </p>
                </>
              )}
            </div>
            <div
              ref={stageRef}
              className="hs-sk-stage"
              tabIndex={0}
              role="application"
              aria-describedby="hs-sk-keys"
              aria-label={draw ? "こおりの えかきの リンク（ゆび・マウス・やじるしキーで しろを すべらせると、すべった あとが 色の 線に なる）" : "ほしあつめの リンク（ゆび・マウス・やじるしキーで しろを すべらせて、ほしを とる）"}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onLostPointerCapture={up}
              onContextMenu={noMenu}
              onBlur={() => gameRef.current?.keysOff()}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={draw ? `スケートリンクの 絵。いまの 色は ${IRO[ui.ink]}` : `スケートリンクの 絵。あつめた ほし ${nb(ui.n, "こ")}、のこり ${nb(left, "びょう")}`} />
              {ui.held ? (
                <span className="hs-sk-tip is-mid" aria-hidden="true">
                  {"おすと つづき"}
                </span>
              ) : (
                ui.tip && (
                  <span className="hs-sk-tip" aria-hidden="true">
                    {draw ? "おして すべると、えが かけるよ" : "ほしの ほうを おしてね"}
                  </span>
                )
              )}
              {r && !draw && (
                <div className="hs-sk-card" role="group" aria-label="けっか">
                  <p className="hs-sk-card-t px-title">{"おしまい！"}</p>
                  <p className="hs-sk-got">
                    <svg viewBox="0 0 38 22" aria-hidden="true">
                      {STAR_SVG}
                    </svg>
                    <b>{r.n}</b>
                    <span>{"こ"}</span>
                  </p>
                  {(r.best || r.coins.length > 0) && (
                    <p className="hs-sk-tags">
                      {r.best && <em>{"さいこう きろく！"}</em>}
                      {r.coins.map((c) => (
                        <span key={c} className="keep">{`${nb(c, "こ")}・コイン +1`}</span>
                      ))}
                    </p>
                  )}
                  <button type="button" className="hs-sk-again" onClick={again}>
                    {"もういちど"}
                  </button>
                </div>
              )}
            </div>
            <div className="hs-sk-bar">
              {draw ? (
                <>
                  <button type="button" className="hs-sk-go" disabled={saving} onClick={save} onContextMenu={noMenu}>
                    {"しゃしん"}
                  </button>
                  <button type="button" className="hs-sk-go is-sub" disabled={ui.zam} onClick={wipe} onContextMenu={noMenu}>
                    {"けす"}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={`hs-sk-go${live ? " is-stop" : ""}`} onClick={go} onContextMenu={noMenu}>
                    {label}
                  </button>
                  <p className="hs-sk-n" role="img" aria-label={`あつめた ほし ${nb(ui.n, "こ")}`}>
                    <svg viewBox="0 0 38 22" aria-hidden="true">
                      {STAR_SVG}
                    </svg>
                    <b key={ui.n} className={ui.n ? "is-new" : undefined}>
                      {ui.n}
                    </b>
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="hs-sk-side">
            <ol className="hs-sk-how" aria-label="あそびかた">
              {HOW.map(([a, b, g], i) => (
                <li key={a} style={{ "--c": HEX[[4, 2, 6][i]] } as CSSProperties}>
                  <svg viewBox="0 0 38 22" aria-hidden="true">
                    {g}
                  </svg>
                  <span>
                    <b>{a}</b>
                    {b}
                  </span>
                </li>
              ))}
            </ol>
            <p className="hs-sk-rec">
              <span className="keep">{`さいこう ${nb(rec.best, "こ")}`}</span>
              <span className="hs-sk-badges">
                {GOALS.map((g) => (
                  <span key={g} className={rec.paid.includes(g) ? "is-on" : undefined}>
                    {rec.paid.includes(g) ? `${nb(g, "こ")} ✓` : nb(g, "こ")}
                  </span>
                ))}
                <span className={rec.eight ? "is-on" : undefined}>{rec.eight ? "8 の じ ✓" : "ひみつ ？"}</span>
              </span>
            </p>
            <SoundSwitch />
            <p id="hs-sk-keys" className="hs-sk-keys">
              {["やじるしキーで すべる", "スペースで くるっ", ...(draw ? ["1〜8 で 色"] : ["Enter で はじめる", "P で とめる"])].map((t) => (
                <span key={t} className="keep">
                  {t}
                </span>
              ))}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>

        {shown && (
          <div className="hs-sk-shown" role="dialog" aria-modal="true" aria-label="保存する 画像" onKeyDown={(e) => void (e.key === "Escape" && closeShown())}>
            <div className="hs-sk-shown-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL） */}
              <img src={shown} alt="しろの スケートで かいた 絵の 画像" />
              <p>
                <span className="keep">画像を 長押しして、</span>
                <span className="keep">「写真に 保存」などを えらんでね。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closeShown}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
