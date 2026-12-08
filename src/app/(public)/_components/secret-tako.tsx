"use client";

/*
 * 白紙だこ（ひみつのホーム）。v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
 * 白い 紙の ひしがたの たこに 色を ぬって、しろが 糸車で あげる。うごきと 風は secret-tako-engine.ts
 * - ぬる：たこの 8 つの 面と 2 本の しっぽを おす（8 色と 白）。もよう 4 つ（にじ・しろの かお・ほし・はんぶん）で すぐ はじめられる
 * - あげる：［あげる！］。とんでいる あいだ、遊ぶ所か 下の ボタン（スペース・↑）を おしている あいだ 糸を ひく（風を つかんで 上がる）。
 *   はなすと 糸が のびる（風が つよいほど）。なぎ（風が よわい）で はなしていると ひらひら おちる・ひきすぎると くるっと おちる。こわれない
 * - 高さ 8 つ（10〜120 m）で しっぽの リボンが 1 色ずつ ともって ドレミ。カメラは たこを 追う（いえと 木 → やねと とり → くも → くもの うえ）
 * - 地面に ついたら・［まきとる］（↓・Enter）で おわり。けっかの 札（いちばん 高く・空に いた 時間・とんだ 道の 絵・ぬった たこ）
 * - 札が 出て 0.8 秒後（それより早く ページを 離れた・止めたら、そのとき）に、5 秒 いじょう 空に いたら きょうのおねがい track("tako")・
 *   120 m に とどいたら ひみつ unlock("tako")・ベストが 20 m の 線を はじめて こえるごとに 夢中コイン addCoins(1)（1 日 5 まいまで）
 * - 記録は その端末だけ（localStorage の muchu-tako。{ v: 1, design: { p, t, face }, best, flights, high, long, paid, coinDay, coinN }）。残せない ブラウザでも 遊べる
 * - コマを 回すのは とんでいる あいだだけ。ほかのタブ・白紙の演出・遊ぶ所が かくれたら 止める（おすと つづき）。はじめは 絵も 作らない
 * - 確かめる用（手元の画面だけ）：window.__muchuTako（peek・go・press(ミリ秒)・set(おす)・step(秒)・put(x, y, L)・reel・bench(回)・paint(面, 色)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { DT, HAND, HIGH, launch, MARKS, newKite, reel, step, windAt, type Ev, type Kite } from "./secret-tako-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-tako.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const seedOf = () => 1 + Math.floor(Math.random() * 2 ** 30);
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const meters = (y: number) => Math.max(0, Math.floor(y));
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, at + i * gap));
}
/** 20 m の 線ごとに コイン 1 まい（1 日 5 まいまで）・きょうのおねがいに 数える 空に いた 秒 */
const [STEP_M, COIN_DAY, MIN_AIR] = [20, 5, 5];

/* ───── その端末だけの記録（localStorage の muchu-tako） ───── */

const KEY = "muchu-tako";
/** p：8 つの 面（上から 時計まわり）・t：しっぽ 2 本（左・右）。0 は 白、1〜8 は 赤〜ピンク。face：しろの かお */
type Design = { p: number[]; t: number[]; face: boolean };
/** best：いちばん 高く（m）・flights：あげた 回数・high：くもの うえに とどいた 回数・long：いちばん 長く 空に いた 秒・paid：コインを わたした 20 m の 線の 数 */
type Rec = { v: 1; design: Design; best: number; flights: number; high: number; long: number; paid: number; coinDay: string; coinN: number };
const BLANK: Design = { p: [0, 0, 0, 0, 0, 0, 0, 0], t: [0, 0], face: false };
const NO_REC: Rec = { v: 1, design: BLANK, best: 0, flights: 0, high: 0, long: 0, paid: 0, coinDay: "", coinN: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, hi = 1e6) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
const cells = (a: unknown, n: number) => (Array.isArray(a) && a.length === n ? a.map((x) => num(x, 8)) : Array<number>(n).fill(0));
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const d = (o.design && typeof o.design === "object" ? o.design : {}) as Record<string, unknown>;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    const best = num(o.best, 999);
    return {
      v: 1, design: { p: cells(d.p, 8), t: cells(d.t, 2), face: d.face === true }, best, flights: num(o.flights), high: num(o.high), long: num(o.long, 99_999),
      paid: Math.min(num(o.paid, 99), Math.floor(best / STEP_M)), coinDay: day, coinN: day ? num(o.coinN, COIN_DAY) : 0,
    };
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
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 色・形 ───── */

const NAVY = "#1f2547";
const INK = 0x1f2547;
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
/** ぬる 色（0 は 白） */
const PENS = ["#ffffff", ...DYES];
const PEN_NAMES = ["白", "赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"];
const NOTES = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
const ZONE_NAMES = ["", "やねの うえ", "くもの たかさ", "くもの うえ！"];
const hex = (c: string) => parseInt(c.slice(1), 16);
const PATTERNS: readonly { id: string; name: string; d: Design }[] = [
  { id: "niji", name: "にじ", d: { p: [1, 2, 3, 4, 5, 6, 7, 8], t: [1, 8], face: false } },
  { id: "kao", name: "しろの かお", d: { p: [0, 0, 0, 0, 0, 0, 0, 0], t: [0, 0], face: true } },
  { id: "hoshi", name: "ほし", d: { p: [3, 6, 3, 6, 3, 6, 3, 6], t: [3, 6], face: false } },
  { id: "han", name: "はんぶん", d: { p: [0, 0, 0, 0, 1, 1, 1, 1], t: [1, 0], face: false } },
];
const keyOf = (d: Design) => `${d.p.join("")}${d.t.join("")}${d.face ? 1 : 0}`;
/** 小さな 絵：横 160・たて 200 マス、1 m は 5 マス（見えるのは 32 m × 40 m） */
const [VW, VH, P] = [160, 200, 5];
/** たこの 形（横の 半分 1・上 0.9・下 1.4）。ぬる 絵の 大きさ（1 は 40 マス）と まん中・とぶ 絵の 大きさ（1 は 11 マス） */
const [KT, KB] = [0.9, 1.4];
const [BIG, BX, BY, SMALL] = [40, 80, 54, 13];
/** 点（たこの 大きさ 1）が どの 面か（上から 時計まわりに 0〜7。そとは -1） */
function panelAt(x: number, y: number) {
  const [u, v] = [x, y / (y < 0 ? KT : KB)];
  if (Math.abs(u) + Math.abs(v) > 1) return -1;
  if (v < 0) return u >= 0 ? (-v > u ? 0 : 1) : -u > -v ? 6 : 7;
  return u >= 0 ? (u > v ? 2 : 3) : v > -u ? 4 : 5;
}
/** たこの 1 マスの 色（x, y は たこの 大きさ 1。px は 1 マスの 大きさ。lines：8 つの 面の さかいめ） */
function kiteColor(d: Design, x: number, y: number, px: number, lines = false): number | undefined {
  const i = panelAt(x, y);
  if (i < 0) return undefined;
  // ほね（たて・よこ）。しろの かおの ところは たての ほねを かくす
  if ((Math.abs(x) < 0.55 * px && !(d.face && y > 0.04 && y < 0.62)) || Math.abs(y) < 0.55 * px) return INK;
  if (d.face) {
    if ((Math.abs(Math.abs(x) - 0.3) < 0.06 + px * 0.3 && Math.abs(y - 0.2) < 0.12) || (Math.abs(x) < 0.17 && Math.abs(y - (0.5 - 1.5 * x * x)) < 0.04 + px * 0.3)) return INK;
    if (Math.hypot(Math.abs(x) - 0.45, y - 0.36) < 0.07 + px * 0.2) return 0xf6b3ad;
    if (y > -0.34 && y < -0.16) return 0xc9d3e6;
  }
  if (lines && !d.face && Math.abs(Math.abs(x) - Math.abs(y / (y < 0 ? KT : KB))) < px * 0.6 && (Math.round(x / px + y / px) & 3) < 2) return 0x8a93ab;
  return hex(PENS[d.p[i]]);
}

const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
/** 1 マス 1 ピクセルの canvas。edge が あれば、ぬった所の まわりに 1 マスの ふち */
function bake(w: number, h: number, at: (x: number, y: number) => number | undefined, edge?: number) {
  const a = Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w)));
  const full = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && a[y * w + x] !== undefined;
  const el = canvasOf(w, h);
  const g = el.getContext("2d");
  const img = g?.createImageData(w, h);
  if (!g || !img) return el;
  for (let i = 0; i < w * h; i++) {
    const [x, y] = [i % w, Math.floor(i / w)];
    const c = a[i] ?? (edge !== undefined && (full(x + 1, y) || full(x - 1, y) || full(x, y + 1) || full(x, y - 1)) ? edge : undefined);
    if (c !== undefined) img.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return el;
}
/** まるを かさねた 形（雲・木）。[x, y, 半径] は マス */
const blobs = (w: number, h: number, cs: readonly (readonly [number, number, number])[], fill: (x: number, y: number) => number) =>
  bake(w, h, (x, y) => (cs.some(([cx, cy, r]) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < r * r) ? fill(x, y) : undefined), INK);

/** 紙（くらい画面でも 紙は 明るいまま 少し おさえる）・罫線・かべ・草・丘・遠くの 山 */
type Pal = Record<"paper" | "rule" | "wall" | "grass" | "hill" | "far", string>;
const LIGHT: Pal = { paper: "#ffffff", rule: "#dcebf8", wall: "#f6f1e6", grass: "#d3efd5", hill: "#e2eedb", far: "#cdd5e5" };
const DARK: Pal = { paper: "#e9edf5", rule: "#cfdaee", wall: "#e6e1d6", grass: "#c3e2c6", hill: "#d3e0cc", far: "#bcc6da" };
/** まちの たてもの（遠く＝半分の はやさで うごく。左・右・高さ m・屋根の 色）。いえ・マンション・学校 */
const TOWN: readonly [number, number, number, number][] = [
  [-30, -22, 7, 0], [-19, -12, 9, 5], [-9, -3, 6, 2], [4, 12, 8, 6], [15, 21, 6, 1], [24, 34, 22, 7], [37, 44, 7, 3], [47, 58, 30, 4],
  [61, 67, 8, 0], [70, 80, 18, 5], [83, 90, 6, 2], [93, 104, 26, 1], [107, 113, 7, 6], [116, 124, 12, 3], [127, 137, 34, 0], [140, 147, 8, 4],
];
/** 近くの 木（x m・大きさ） */
const TREES: readonly [number, number][] = [[-12, 1.1], [-5, 0.8], [26, 1], [44, 1.2], [70, 0.9], [96, 1.1], [130, 1]];
/** 雲（x, y m・大きさ）。60〜120 m。120 m の すこし 下は 雲の うみ */
const CLOUDS: readonly [number, number, number][] = [
  [-6, 64, 0.8], [20, 70, 1], [48, 62, 0.9], [8, 84, 1.2], [40, 90, 1], [72, 78, 1.3], [96, 66, 0.9], [-4, 100, 1], [28, 106, 1.3], [60, 98, 1.1],
  [88, 104, 1.2], [116, 88, 1], [124, 110, 1.1], [150, 96, 1.2],
];
/** 鳥（x, y m。ゆっくり 風上へ）。20〜65 m と 125 m より 上 */
const BIRDS: readonly [number, number][] = [[10, 24], [30, 31], [5, 40], [44, 46], [22, 55], [60, 36], [80, 52], [96, 28], [70, 62], [40, 128], [90, 134], [64, 142]];
const BIRD = [["k.....k", ".k...k.", "..k.k..", "...k..."], [".......", "kk...kk", "..kkk..", "...k..."]];
const PLANE = ["....kk.....", "....kwk....", "kkkkkwwkkkk", "kwwwwwwwwwk", ".kkkkwwkkk.", "....kwk....", "....kk....."];

/* ───── 遊びの 中身（canvas に 描く） ───── */

type Phase = "paint" | "fly" | "held" | "end" | "over";
type Result = { top: number; air: number; better: boolean; first: boolean; high: boolean; coins: number; path: number[]; how: "land" | "home"; marks: number; design: Design };
type Ui = { phase: Phase; marks: number; result: Result | null; armed: boolean; go: number; tip: boolean };
const UI0: Ui = { phase: "paint", marks: 0, result: null, armed: false, go: 0, tip: false };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; hud(h: string, line: string): void };
type Game = ReturnType<typeof createGame>;
type Pop = { t: number; x: number; y: number; s: string; c: string; big?: boolean; top?: boolean };
type Why = "stop" | "hidden" | "away" | "show";
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "遊ぶ所が 見えなくなったので、とめました。", show: "白紙の演出が はじまったので、とめました。" };
const count = (m: number) => MARKS.filter((_, i) => m & (1 << i)).length;
/** しっぽの つけね（たこの 大きさ 1）：下の はしの 左・右（しっぽ 2 本）と、下の はし（リボン） */
const ROOTS: readonly [number, number][] = [[-0.2, KB * 0.8], [0.2, KB * 0.8], [0, KB]];
/** ぬる 絵の しっぽ（下の はしから 左右へ たれた 形。マス）・リボン */
const paintTail = (j: number) => Array.from({ length: 10 }, (_, i) => [BX + (j ? 1 : -1) * (0.2 * BIG + i * 2.6 + 1.6 * Math.sin(i * 1.1)), BY + KB * BIG * 0.8 + i * 4.7] as const);
const bowsAt = () => Array.from({ length: 8 }, (_, i) => [BX + 1.5 * Math.sin(i * 1.3), BY + KB * BIG + 4 + i * 3.4] as const);

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: { c: CanvasRenderingContext2D; g: CanvasRenderingContext2D; font: string } | null = null;
  let [S, gone, held, seen, passed] = [1, false, false, true, false];
  const cache = new Map<string, HTMLCanvasElement>();
  const sprite = (key: string, make: () => HTMLCanvasElement) => cache.get(key) ?? (cache.set(key, make()).get(key) as HTMLCanvasElement);
  let k: Kite = newKite(1);
  let phase: Phase = "paint";
  let design: Design = getRec().design;
  /** キーで えらんだ 所（0〜7 面・8, 9 しっぽ）・ぬる 色 */
  let [sel, keyHot, pen] = [0, false, 1];
  const press = new Set<string>();
  const used = new Set<string>();
  const cam = { x: -7, y: -1.2 };
  let tails: number[][] = [[], [], []];
  let streaks: number[] = [];
  let pops: Pop[] = [];
  let [raf, last, acc, awayT, endT, payT, armT, armAt, hudT, tickT, tipT, sayT] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1e9];
  let start = { best: 0, flights: 0 };
  const owe = { track: false, unlock: false, coins: 0 };
  let result: Result | null = null;
  const sync = (p: Partial<Ui>) => hooks.ui(p);

  /* ── 絵 ── */

  const dk = () => keyOf(design);
  /** ぬりかえたら、前の たこの 絵は すてる */
  const forget = () => [...cache.keys()].forEach((key) => (key[0] === "k" || key[0] === "b") && cache.delete(key));
  /** とぶ たこ（deg：かたむき） */
  const kiteImg = (deg: number) =>
    sprite(`k${dk()}:${deg}`, () => {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      return bake(40, 40, (px, py) => {
        const [dx, dy] = [px + 0.5 - 20, py + 0.5 - 20];
        return kiteColor(design, (dx * c + dy * s) / SMALL, (-dx * s + dy * c) / SMALL, 1 / SMALL);
      }, INK);
    });
  const bigImg = () => sprite(`b${dk()}`, () => bake(2 * BIG + 4, Math.ceil((KT + KB) * BIG) + 4, (x, y) => kiteColor(design, (x + 0.5 - BIG - 2) / BIG, (y + 0.5 - KT * BIG - 2) / BIG, 1 / BIG, true), INK));
  const shiroImg = () => sprite("shiro", () => bake(18, 18, (x, y) => ({ k: INK, w: 0xffffff, l: 0xc9d3e6 })[SPRITES.shiro[y]?.[x] ?? "."]));
  const treeImg = (z: number) => sprite(`t${z}`, () => blobs(Math.ceil(40 * z), Math.ceil(40 * z), [[20 * z, 22 * z, 17 * z], [12 * z, 15 * z, 9 * z], [28 * z, 14 * z, 10 * z]], (x, y) => ((x * 7 + y * 3) % 13 === 0 ? 0x2f8f57 : y > 28 * z ? 0x4fae74 : 0x5fbe85)));
  const cloudImg = (z: number) =>
    sprite(`c${z}`, () => {
      const cs = ([[18, 22, 12], [34, 14, 14], [52, 20, 12], [66, 25, 9], [10, 27, 8]] as const).map(([x, y, r]) => [x * z, y * z, r * z] as const);
      return blobs(Math.ceil(78 * z), Math.ceil(38 * z), cs, (_, y) => (y > 29 * z ? 0xdde9f7 : 0xffffff));
    });
  const pix = (rows: readonly string[], key: string) => sprite(key, () => bake(rows[0].length, rows.length, (x, y) => ({ k: INK, w: 0xffffff })[rows[y][x]]));
  const sunImg = () =>
    sprite("sun", () =>
      bake(31, 31, (x, y) => {
        const [dx, dy] = [x - 15, y - 15];
        const r = Math.hypot(dx, dy);
        if (r < 8.5) return r > 7.4 ? INK : r < 3.5 && dx < 0 && dy < 0 ? 0xfff6c9 : 0xf7d03a;
        const a = (((Math.atan2(dy, dx) / Math.PI) * 6 + 12) % 1 + 1) % 1;
        return r > 10.5 && r < 14.5 && (a < 0.18 || a > 0.82) ? 0xf39a2b : undefined;
      }),
    );

  /* ── 描く ── */

  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    S = cv.width / VW;
    draw();
  }
  /** 見える大きさの 字（x・y は canvas の 点。size は 小さな 絵の マス） */
  function text(s: string, x: number, y: number, size: number, fill: string, a = 1, align: CanvasTextAlign = "center") {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(11, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: align, textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(2, px * 0.26), strokeStyle: NAVY, fillStyle: fill, globalAlpha: a });
    const half = c.measureText(s).width / 2 + 3;
    const X = align === "center" ? Math.min(cv.width - half, Math.max(half, x)) : x;
    c.strokeText(s, X, y);
    c.fillText(s, X, y);
    c.globalAlpha = 1;
  }
  function draw(now = clock()) {
    if (!art || S < 0.2) return;
    const { c, g } = art;
    const pal = mqDark.matches ? DARK : LIGHT;
    const rect = (x: number, y: number, w: number, h: number, col: string) => ((g.fillStyle = col), g.fillRect(x, y, w, h));
    c.imageSmoothingEnabled = false;
    if (phase === "paint") {
      // ぬる：机の 上の 大きな たこ（8 つの 面・しっぽ 2 本・まだ ともっていない リボン）
      rect(0, 0, VW + 1, VH + 1, pal.paper);
      for (let y = 9; y < VH; y += 10) rect(0, y, VW + 1, 1, pal.rule);
      paintTails(rect);
      g.drawImage(bigImg(), BX - BIG - 2, BY - KT * BIG - 2);
      if (keyHot) {
        // キーで えらんだ 所（点の わく）
        const pts = sel < 8 ? panelPts(sel) : paintTail(sel - 8);
        pts.forEach(([x, y], i) => i % 2 === 0 && rect(Math.round(x) - 1, Math.round(y) - 1, 3, 3, DYES[5]));
      }
      c.drawImage(g.canvas, 0, 0, VW + 1, VH + 1, 0, 0, (VW + 1) * S, (VH + 1) * S);
      return;
    }
    const [camX, camY] = [cam.x * P, cam.y * P];
    const [ix, iy, W1, H1] = [Math.floor(camX), Math.floor(camY), VW + 1, VH + 1];
    /** 世界（m）→ 小さな 絵の マス。f は うごく はやさ（遠い ものは ゆっくり） */
    const bx = (x: number, f = 1) => Math.round(x * P + camX * (1 - f)) - ix;
    const by = (y: number, f = 1) => iy + H1 - Math.round(y * P + camY * (1 - f));
    const blit = (el: HTMLCanvasElement, x: number, y: number, f = 1) => g.drawImage(el, bx(x, f) - (el.width >> 1), by(y, f) - (el.height >> 1));
    const t = calm() ? 0 : now / 1000;
    const top = cam.y + VH / P;
    // 紙・罫線（2 m ごと。世界と いっしょに うごく）
    rect(0, 0, W1, H1, pal.paper);
    for (let y = Math.ceil(cam.y / 2) * 2; y < top + 1; y += 2) rect(0, by(y), W1, 1, pal.rule);
    // おひさま（高く なると 見える）・遠くの 山（点線）
    const sun = Math.min(1, Math.max(0, (cam.y - 70) / 35));
    if (sun > 0) {
      g.globalAlpha = sun;
      g.drawImage(sunImg(), VW - 40, 14);
      g.globalAlpha = 1;
    }
    for (let x = 0; x < W1; x += 2) {
      const xf = (ix * 0.25 + x) / P;
      const y = by(10 + 4 * Math.sin(xf * 0.09) + 2 * Math.sin(xf * 0.31 + 1), 0.25);
      if (y > 0 && y < H1) rect(x, y, 1, 1, pal.far);
    }
    // 雲・雲の うみ（120 m の すこし 下）
    for (const [x, y, z] of CLOUDS) if (Math.abs(y - cam.y - 20) < 30 && bx(x) > -100 && bx(x) < W1 + 100) blit(cloudImg(z), x, y);
    if (cam.y > 80) for (let x = Math.floor((cam.x - 8) / 9) * 9; x < cam.x + 40; x += 9) blit(cloudImg(1.1), x, 114 + 2 * Math.sin(x * 0.7));
    // まち（遠い＝半分の はやさ）。下は 丘
    for (const [x0, x1, h, roof] of TOWN) {
      const [l, r, tp, bt] = [bx(x0, 0.5), bx(x1, 0.5), by(h, 0.5), by(0, 0.5)];
      if (r < 0 || l > W1 || tp > H1) continue;
      rect(l, tp, r - l, bt - tp, pal.wall);
      rect(l, tp, r - l, 3, DYES[roof]);
      for (let y = tp + 6; y < bt - 3; y += 6) for (let x = l + 3; x < r - 3; x += 5) rect(x, y, 2, 3, "#cfe4f6");
      rect(l, tp, 1, bt - tp, NAVY);
      rect(r - 1, tp, 1, bt - tp, NAVY);
      rect(l, tp, r - l, 1, NAVY);
    }
    const hill = by(0, 0.5);
    if (hill < H1) {
      rect(0, hill, W1, H1 - hill, pal.hill);
      rect(0, hill, W1, 1, NAVY);
    }
    // 近くの 地面・木・しろ（糸車を もつ）
    const ground = by(0);
    if (ground < H1 + 40) {
      for (const [x, z] of TREES)
        if (bx(x) > -30 && bx(x) < W1 + 30) {
          rect(bx(x) - 2, by(5 * z), 5, ground - by(5 * z), "#8a5a22");
          blit(treeImg(z), x, 6.5 * z);
        }
      rect(0, ground, W1, H1 - ground, pal.grass);
      rect(0, ground, W1, 3, "#7ccf98");
      rect(0, ground, W1, 1, NAVY);
      if (bx(0) > -20) {
        g.drawImage(shiroImg(), bx(-0.9) - 9, ground - 18);
        // 糸車（まわると しるしが うごく）
        const [rx, ry] = [bx(HAND[0]), by(HAND[1])];
        rect(rx - 2, ry - 2, 5, 5, NAVY);
        rect(rx - 1, ry - 1, 3, 3, "#efd9ad");
        const a = Math.floor(k.L * 1.7) & 3;
        rect(rx - 1 + (a & 1) * 2, ry - 1 + (a >> 1) * 2, 1, 1, NAVY);
      }
    }
    // 鳥（ゆっくり 風上へ・はばたく）
    BIRDS.forEach(([x0, y], i) => {
      const [x, f] = [x0 - ((t * 1.3 + i * 7) % 40), Math.floor(t * 4 + i) % 2];
      if (Math.abs(y - cam.y - 20) < 24) blit(pix(BIRD[f], `bird${f}`), x, y + Math.sin(t + i) * 0.6);
    });
    // ひこうき（とおく。くもの うえ）
    if (cam.y > 100) g.drawImage(pix(PLANE, "plane"), Math.round(VW + 20 - ((t * 5) % (VW + 50))), 30);
    // 風の すじ（風が つよいほど ながく・こく）
    for (let i = 0; i < streaks.length; i += 2) {
      const w = windAt(k.wind, streaks[i + 1], k.t);
      g.globalAlpha = Math.min(0.9, Math.max(0.08, (w - 1.5) / 4));
      rect(bx(streaks[i]), by(streaks[i + 1]), Math.round(2 + w * 1.3), 1, DYES[4]);
    }
    g.globalAlpha = 1;
    // 高さの めもり（10 m ごと）・ベストの 線・くもの うえ（120 m）の 線
    for (let y = Math.ceil(cam.y / 10) * 10; y < top + 1; y += 10) if (y > 0) rect(0, by(y), y % 20 ? 3 : 6, 1, NAVY);
    const best = start.best;
    if (best >= 10 && best > cam.y && best < top) for (let x = 2; x < W1; x += 6) rect(x, by(best), 3, 1, DYES[6]);
    if (!(k.marks & 128) && HIGH > cam.y && HIGH < top) for (let x = 4; x < W1; x += 4) rect(x, by(HIGH), 2, 1, DYES[1]);
    // 糸（手から たこへ。ゆるいと たれる）
    const [hx, hy, kx, ky] = [bx(HAND[0]), by(HAND[1]), bx(k.x), by(k.y)];
    const len = Math.hypot(kx - hx, ky - hy);
    const sag = Math.min(18, len * 0.18) * (1 - Math.min(1, k.T / 25)) + len * 0.02;
    for (let i = 0, n = Math.ceil(len); i <= n; i++) {
      const u = i / Math.max(1, n);
      const [x, y] = [hx + (kx - hx) * u, hy + (ky - hy) * u + sag * 4 * u * (1 - u)];
      if (x > -1 && x < W1 && y > -1 && y < H1) rect(Math.round(x), Math.round(y), 1, 1, NAVY);
    }
    // しっぽ（左右の 2 本）・リボンの しっぽ（ともった 色）・たこ
    const brush = (pts: number[], col: string, w: number) => {
      for (let i = 2; i < pts.length; i += 2) {
        const [x0, y0, x1, y1] = [bx(pts[i - 2]), by(pts[i - 1]), bx(pts[i]), by(pts[i + 1])];
        for (let s = 0, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0))); s <= n; s++) rect(Math.round(x0 + ((x1 - x0) * s) / n) - (w >> 1), Math.round(y0 + ((y1 - y0) * s) / n) - (w >> 1), w, w, col);
      }
    };
    tails.slice(0, 2).forEach((p, j) => (brush(p, NAVY, 4), brush(p, PENS[design.t[j]], 2)));
    brush(tails[2], NAVY, 1);
    for (let i = 0; i < 8 && tails[2].length >= 2 * (i + 2); i++) {
      const [x, y] = [bx(tails[2][2 * (i + 1)]), by(tails[2][2 * (i + 1) + 1])];
      const col = k.marks & (1 << i) ? DYES[i] : "#ffffff";
      rect(x - 3, y - 2, 7, 4, NAVY);
      rect(x - 2, y - 1, 2, 2, col);
      rect(x + 1, y - 1, 2, 2, col);
    }
    blit(kiteImg(tiltDeg(now)), k.x, k.y);
    // きらきら（ともった とき）
    for (const p of pops) {
      const age = (now - p.t) / 1000;
      if (p.s || age > 0.5 || calm()) continue;
      for (let i = 0; i < 8; i++) rect(bx(p.x) + Math.round(Math.cos(i * 0.785) * (3 + age * 40)), by(p.y) + Math.round(Math.sin(i * 0.785) * (3 + age * 40)), 2, 2, p.c);
    }
    // 大きく して 写す（1 マスより 細かい ずれも 合わせて なめらかに）
    c.drawImage(g.canvas, (ix - camX) * S, (camY - iy - 1) * S, W1 * S, H1 * S);
    // ここからは 見える大きさの 字（20 m ごとの 高さ・ベスト・120 m・糸の 長さ・ことば）
    const cy = (y: number) => (camY + VH - y * P) * S;
    for (let y = Math.ceil(cam.y / 20) * 20; y < top + 2; y += 20) if (y > 0) text(nb(y, "m"), 8 * S, cy(y), 5, "#ffffff", 1, "left");
    if (best >= 10 && best > cam.y + 1 && best < top - 1 && phase !== "over") text("ベスト", cv.width - 20 * S, cy(best) - 4 * S, 5, DYES[6]);
    if (!(k.marks & 128) && HIGH > cam.y + 1 && HIGH < top - 1) text("くもの うえ", cv.width / 2, cy(HIGH) - 4.5 * S, 5, DYES[1]);
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i];
      const age = (now - p.t) / 1000;
      if (age > (p.s ? (p.big ? 2 : 1.1) : 0.5)) pops.splice(i, 1);
      else if (p.s) {
        const rise = calm() ? 0 : age * (p.big ? 4 : 12) * S;
        if (p.top) text(p.s, cv.width / 2, cv.height * 0.3 - rise, p.big ? 11 : 8, p.c, age < 1.5 ? 1 : 0.5);
        else text(p.s, (p.x * P - camX) * S, cy(p.y) - rise, p.big ? 10 : 7.5, p.c, age < 0.8 ? 1 : 0.5);
      }
    }
  }
  /** ぬる 絵の しっぽ（2 本と リボン） */
  function paintTails(rect: (x: number, y: number, w: number, h: number, col: string) => void) {
    for (let j = 0; j < 2; j++) {
      const pts = paintTail(j);
      for (const [w, col] of [[5, NAVY], [3, PENS[design.t[j]]]] as const)
        for (let i = 1; i < pts.length; i++)
          for (const u of [0, 0.25, 0.5, 0.75]) rect(Math.round(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u) - (w >> 1), Math.round(pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u) - (w >> 1), w, w, col);
    }
    const bows = bowsAt();
    rect(BX, BY + KB * BIG, 1, bows[7][1] - BY - KB * BIG, NAVY);
    for (const [x, y] of bows) {
      rect(Math.round(x) - 3, Math.round(y) - 1, 7, 3, NAVY);
      rect(Math.round(x) - 2, Math.round(y), 2, 1, "#ffffff");
      rect(Math.round(x) + 1, Math.round(y), 2, 1, "#ffffff");
    }
  }
  /** 面の ふちの 点（ぬる 絵の マス。キーで えらんだ しるし） */
  function panelPts(i: number) {
    const pts: (readonly [number, number])[] = [];
    for (let y = -KT; y <= KB; y += 0.05)
      for (let x = -1; x <= 1; x += 0.05)
        if (panelAt(x, y) === i && [[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([a, b]) => panelAt(x + a, y + b) !== i)) pts.push([BX + x * BIG, BY + y * BIG]);
    return pts;
  }
  /** たこの かたむき（度。上が 風下へ 少し ねる＝糸が ねるほど。ひらひら・くるっと。地面では よこに ねる） */
  function tiltDeg(now: number) {
    if (k.mode === "down" || k.mode === "ready") return k.mode === "down" ? 72 : 0;
    const th = (Math.atan2(k.y - HAND[1], k.x - HAND[0]) * 180) / Math.PI;
    const flap = calm() ? 0 : (1 - k.trim) * 40 * Math.sin(now * 0.011) + 3 * Math.sin(now * 0.004);
    const deg = 6 + (55 - th) * 0.3 + flap + ((calm() ? 0 : k.spin) * 180) / Math.PI;
    return ((Math.round(deg / 8) * 8) % 360 + 360) % 360;
  }

  /* ── 時間 ── */

  const camGoal = (): [number, number] => [Math.max(-7, k.x - (VW / P) * 0.58), Math.max(-1.2, k.y - (VH / P) * 0.58)];
  /** しっぽ（見た目だけ。風に なびく・ひらひらで たれる） */
  function stepTails(dt: number, now: number) {
    const rad = (tiltDeg(now) * Math.PI) / 180;
    const [c, s] = [Math.cos(rad), Math.sin(rad)];
    const w = windAt(k.wind, k.y, k.t);
    const [ax, ay] = k.mode === "fly" ? [w - k.vx, -k.vy] : [1, -1];
    const am = Math.hypot(ax, ay) || 1;
    const e = 1 - Math.exp(-dt * 14);
    tails = ROOTS.map(([u, v], j) => {
      // しっぽ 2 本は 左右に すこし ひらく（左が 下め）。リボンは おもくて たれる
      const droop = [0.95, 0.45, 1.5][j] + (1 - k.trim) * 1.6 + (k.mode === "down" ? 3 : 0);
      const [seg, n] = j === 2 ? [0.7, 10] : [0.72, 10];
      const p = tails[j].length === 2 * n ? tails[j] : [];
      const out = [k.x + ((u * c - v * s) * SMALL) / P, k.y - ((u * s + v * c) * SMALL) / P];
      for (let i = 1; i < n; i++) {
        const wave = calm() ? 0 : 0.5 * Math.sin(now * 0.008 - i * 0.9 + j) * (i / n);
        const [dx0, dy0] = [ax / am, ay / am - droop];
        const [dx, dy] = [dx0 * Math.cos(wave) - dy0 * Math.sin(wave), dx0 * Math.sin(wave) + dy0 * Math.cos(wave)];
        const dm = Math.hypot(dx, dy) || 1;
        const [tx, ty] = [out[2 * i - 2] + (dx / dm) * seg, out[2 * i - 1] + (dy / dm) * seg];
        const [px, py] = p.length ? [p[2 * i] + (tx - p[2 * i]) * e, p[2 * i + 1] + (ty - p[2 * i + 1]) * e] : [tx, ty];
        const [qx, qy] = [px - out[2 * i - 2], py - out[2 * i - 1]];
        const qm = Math.hypot(qx, qy) || 1;
        out.push(out[2 * i - 2] + (qx / qm) * seg, Math.max(0.2, out[2 * i - 1] + (qy / qm) * seg));
      }
      return out;
    });
  }
  /** 風の すじ（見えている 所に 14 本。風に のって 右へ。出たら 左から。動きを へらす 設定では うごかさない） */
  function stepStreaks(dt: number) {
    const [l, r, b, tp] = [cam.x - 2, cam.x + VW / P + 2, cam.y, cam.y + VH / P];
    if (streaks.length !== 28) streaks = Array.from({ length: 28 }, (_, i) => (i % 2 ? b + ((i * 0.731) % 1) * (tp - b) : l + ((i * 0.377) % 1) * (r - l)));
    for (let i = 0; i < streaks.length; i += 2) {
      if (!calm()) streaks[i] += windAt(k.wind, streaks[i + 1], k.t) * dt * 1.6;
      if (streaks[i] > r || streaks[i] < l - 4 || streaks[i + 1] < b - 1 || streaks[i + 1] > tp + 1) {
        const h = Math.abs(Math.sin(i * 12.9898 + k.t * 78.233) * 43758.5453) % 1;
        [streaks[i], streaks[i + 1]] = [streaks[i] > r ? l : l + h * (r - l), b + ((h * 7.7) % 1) * (tp - b)];
      }
    }
  }
  const busy = () => !held && (phase === "fly" || phase === "end" || pops.length > 0);
  function kick() {
    if (raf || !art || gone || document.hidden || phase === "paint") return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone || phase === "paint") return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    // 遊ぶ所が 1 秒 見えなかったら とめる
    if (!held && phase === "fly" && !seen) {
      awayT ||= now;
      if (now - awayT > 1000) hold("away");
    } else awayT = 0;
    if (!held) {
      for (acc += dt; acc >= DT; acc -= DT) {
        step(k, press.size > 0);
        if (k.ev.length) k.ev.splice(0).forEach(happen);
      }
      const [gx, gy] = camGoal();
      const e = 1 - Math.exp(-dt * 4);
      cam.x += (gx - cam.x) * e;
      cam.y += (gy - cam.y) * e;
      stepTails(dt, now);
      stepStreaks(dt);
      reelSound(dt);
      if (now - hudT > 100 && phase === "fly") {
        hudT = now;
        hooks.hud(nb(meters(k.y), "m"), nb(Math.round(k.L), "m"));
      }
      if (!passed && start.best >= 10 && k.y > start.best && phase === "fly") {
        passed = true;
        ring("chip", 0.26, [12, 16, 19], 0.06);
        pop(k.x, k.y + 4, "ベスト こえた！", DYES[6]);
      }
    }
    draw(now);
    if (busy()) raf = window.requestAnimationFrame(loop);
  }
  /** 糸車の 音（たぐる・のびる 速さで 間が かわる） */
  function reelSound(dt: number) {
    const v = Math.abs(k.ld) + (press.size === 0 ? Math.max(0, Math.hypot(k.vx, k.vy) - 1) * 0.5 : 0);
    if (!getSaved().sound || v < 0.6 || k.mode !== "fly" || (tickT -= dt) > 0) return;
    tickT = Math.max(0.07, 0.5 / v);
    ring("pop", 0.07, [press.size ? -10 : -3]);
  }

  /* ── できごと ── */

  const pop = (x: number, y: number, s: string, c = "#ffffff", o: Partial<Pop> = {}) => pops.push({ t: clock(), x, y, s, c, ...o });
  /** 読み上げの ことば（6 秒に 1 回まで） */
  const tell = (s: string) => void (clock() - sayT > 6000 && ((sayT = clock()), hooks.say(s)));
  function happen(e: Ev) {
    const [x, y] = [k.x, k.y + 4];
    if (e.k === "mark") {
      ring("box", 0.45, [SCALE[e.i]]);
      ring("bell", 0.22, [SCALE[e.i] + 12], 0, 0.06);
      pop(x, k.y, "", DYES[e.i]);
      pop(x, y, `${NOTES[e.i]}！ ${nb(MARKS[e.i], "m")}`, DYES[e.i]);
      sync({ marks: k.marks });
      if (e.i === 7) {
        owe.unlock = true;
        ring("bell", 0.4, SCALE, 0.1, 0.2);
      } else tell(`${nb(MARKS[e.i], "m")}！ リボンが ${count(k.marks)} こ ともった。`);
    } else if (e.k === "zone") {
      ring("chip", 0.22, [12, 19], 0.06);
      pop(x, y, ZONE_NAMES[e.i], e.i === 3 ? DYES[2] : "#ffffff", { big: true, top: true });
      if (e.i === 3) hooks.say(`くもの うえ！ ${nb(HIGH, "m")}に とどいた。リボンが 8\u00a0こ ぜんぶ ともった！`);
    } else if (e.k === "launch") ring("swish", 0.45, [0]);
    else if (e.k === "lull") {
      if (k.y > 110 || k.mode !== "fly") return;
      ring("pluck", 0.16, [7, 4], 0.1);
      pop(x, y, "かぜが よわい… ちょんちょん ひこう", DYES[4], { top: true });
      tell("かぜが よわく なった。ちょん ちょんと ひいてみよう。");
    } else if (e.k === "gust") {
      ring("swish", 0.22, [5]);
      pop(x, y, "びゅう！", DYES[4]);
    } else if (e.k === "slack") {
      ring("pluck", 0.2, [4, 0, -5], 0.08);
      pop(x, y, "ひらひら…");
      tell("糸が ゆるんで、ひらひら おちてる。ひくと ぴんと するよ。");
    } else if (e.k === "trim") pop(x, y, "ふわっ", DYES[3]);
    else if (e.k === "dive") {
      ring("chip", 0.22, [7, 4, 0, -5], 0.06);
      pop(x, y, "くるっ！", DYES[0]);
      tell("ひきすぎて、くるっと まわった。風が よわい ときは、ちょっとずつ ひこう。");
    } else if (e.k === "full") {
      ring("chip", 0.2, [0, 7], 0.08);
      pop(x, y, "いとが ぜんぶ でた！ おして あげよう", "#ffffff", { top: true });
      tell("糸が ぜんぶ でた。おして ひくと、もっと 高く なるよ。");
    } else if (e.k === "land" || e.k === "home") finish(e.k);
  }

  /* ── あげる・おわる・とめる ── */

  /** 記録に 入れる（ベストは いつも。end：おわった＝回数・コインの 線も） */
  function commit(end: boolean) {
    const rec = getRec();
    const [h, day] = [meters(k.top), todayKey()];
    const got = rec.coinDay === day ? rec.coinN : 0;
    const best = Math.max(rec.best, h);
    const coins = end ? Math.max(0, Math.min(Math.floor(best / STEP_M) - rec.paid, COIN_DAY - got)) : 0;
    const next: Rec = {
      ...rec, design, best,
      ...(end ? { flights: rec.flights + 1, high: rec.high + (k.top >= HIGH ? 1 : 0), long: Math.max(rec.long, Math.floor(k.air)), paid: rec.paid + coins } : {}),
      ...(coins ? { coinDay: day, coinN: got + coins } : {}),
    };
    if (JSON.stringify(next) !== JSON.stringify(rec)) saveRec(next);
    return coins;
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("tako");
    if (owe.unlock) unlock("tako");
    if (owe.coins) addCoins(owe.coins);
    [owe.track, owe.unlock, owe.coins] = [false, false, 0];
  }
  function finish(how: "land" | "home") {
    phase = "end";
    press.clear();
    const h = meters(k.top);
    [owe.coins, owe.track] = [commit(true), k.air >= MIN_AIR];
    result = { top: h, air: Math.floor(k.air), better: start.flights > 0 && h > start.best, first: start.flights === 0, high: k.top >= HIGH, coins: owe.coins, path: [...k.path, k.x, k.y], how, marks: k.marks, design };
    ring(how === "land" ? "pluck" : "box", 0.3, how === "land" ? [0, -5] : [12, 7, 4, 0], 0.12);
    sync({ phase, tip: false });
    hooks.hud(nb(meters(k.y), "m"), nb(Math.round(k.L), "m"));
    hooks.say(how === "land" ? "ぱさっ。たこが おりてきた。" : "まきとった。おかえり！");
    pop(k.x, k.y + 4, how === "land" ? "ぱさっ" : "おかえり！", "#ffffff", { big: true });
    endT = window.setTimeout(() => {
      const r = result;
      if (!r || gone) return;
      phase = "over";
      armAt = clock() + 600;
      sync({ phase, result: r, armed: false });
      hooks.say(`いちばん 高く ${nb(r.top, "m")}。空に いた 時間 ${nb(r.air, "びょう")}。${r.better ? "ベスト こうしん！" : r.first ? "はじめての きろく。" : `ベストは ${nb(getRec().best, "m")}。`}${r.high ? "くもの うえまで あがった！" : ""}${r.coins ? `夢中コイン ${nb(r.coins, "まい")}。` : ""}［もういちど］で また あげられます。`);
      if (r.better || r.high) ring("chip", 0.3, [0, 4, 7, 12, 16], 0.08);
      payT = window.setTimeout(payOut, 800);
      armT = window.setTimeout(() => phase === "over" && sync({ armed: true }), 600);
    }, calm() ? 300 : 800);
    kick();
  }
  function begin() {
    if (phase !== "paint") return;
    near();
    const rec = getRec();
    [start, passed] = [{ best: rec.best, flights: rec.flights }, false];
    saveRec({ ...rec, design });
    k = newKite(seedOf());
    launch(k);
    [phase, tails, streaks, pops, acc] = ["fly", [[], [], []], [], [], 0];
    Object.assign(cam, { x: -7, y: -1.2 });
    sync({ phase, marks: 0, result: null, armed: false, go: clock(), tip: rec.flights < 3 });
    window.clearTimeout(tipT);
    tipT = window.setTimeout(() => sync({ tip: false }), 7000);
    hooks.hud(nb(0, "m"), nb(Math.round(k.L), "m"));
    hooks.say("たこを あげた！ おしている あいだ 糸を ひく、はなすと 糸が のびる。");
    kick();
  }
  function toPaint() {
    payOut();
    [endT, armT, tipT].forEach(window.clearTimeout);
    window.cancelAnimationFrame(raf);
    [phase, held, result, pops, raf] = ["paint", false, null, [], 0];
    press.clear();
    sync({ ...UI0 });
    hooks.say("たこに 色を ぬれます。面を おすと、えらんだ 色に なるよ。");
    draw();
  }
  function hold(why: Why) {
    press.clear();
    if (held || phase !== "fly") return false;
    held = true;
    commit(false);
    payOut();
    sync({ phase: "held", tip: false });
    hooks.say(`${HOLD[why]} おすと つづきから。`);
    draw();
    return true;
  }
  function wind() {
    if (phase !== "fly" && phase !== "held") return false;
    if (k.mode === "reel" || k.mode === "down") return false;
    press.clear();
    if (held) [held] = [false, sync({ phase: "fly" })];
    reel(k);
    ring("pluck", 0.2, [0, 4, 7], 0.08);
    hooks.say("まきとっています。");
    kick();
    return true;
  }
  /** 押した（src：指・キーの しるし） */
  function down(src: string) {
    if (gone) return false;
    near();
    if (held) {
      held = false;
      used.add(src);
      sync({ phase: "fly" });
      hooks.say("つづきから。");
      kick();
      return true;
    }
    if (phase !== "fly") return false;
    press.add(src);
    kick();
    return true;
  }
  /** ぬる（i：0〜7 面・8, 9 しっぽ） */
  function paint(i: number, c = pen) {
    if (phase !== "paint" || i < 0 || i > 9) return false;
    const d: Design = { p: [...design.p], t: [...design.t], face: design.face };
    if (i < 8) d.p[i] = c;
    else d.t[i - 8] = c;
    if (keyOf(d) === dk()) return true;
    forget();
    design = d;
    ring("pop", 0.24, [c ? SCALE[c - 1] : -7]);
    saveRec({ ...getRec(), design });
    draw();
    return true;
  }
  /** ぬる 絵の 点（マス）から、どこか（0〜7 面・8, 9 しっぽ・-1 どこでもない） */
  function regionAt(px: number, py: number) {
    const i = panelAt((px - BX) / BIG, (py - BY) / BIG);
    if (i >= 0) return i;
    for (let j = 0; j < 2; j++) if (paintTail(j).some(([x, y]) => Math.hypot(px - x, py - y) < 7)) return 8 + j;
    return -1;
  }
  function near() {
    if (art || gone) return;
    const [c, g] = [cv.getContext("2d"), canvasOf(VW + 1, VH + 1).getContext("2d")];
    if (!c || !g) return;
    art = { c, g, font: getComputedStyle(cv).fontFamily || "sans-serif" };
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "0123456789mいとぜんぶベストくもうえやねたかさかぜよわいびゅうひらふわっくるでた！ドレミファソラシぱさおかえりちょんこしげ…").then(() => draw(), () => {});
  }

  const onTheme = () => (cache.clear(), draw());
  const onVis = () => (document.hidden ? hold("hidden") : kick());
  const onBlur = () => hold("hidden") || press.clear();
  const leave = () => (phase === "fly" && commit(false), payOut());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    hold,
    down,
    wind,
    toPaint,
    visible(v: boolean) {
      seen = v;
      if (v) kick();
    },
    up(src: string) {
      if (used.delete(src)) return;
      press.delete(src);
    },
    /** ［あげる！］・［つづける］・［もういちど］ */
    go() {
      near();
      if (phase === "paint") begin();
      else if (held) down("go");
      else if (phase === "over" && clock() >= armAt) {
        payOut();
        [endT, armT].forEach(window.clearTimeout);
        [phase, result] = ["paint", null];
        begin();
      }
    },
    /** ぬる 絵を 押した（x・y は 遊ぶ所の 中の 0〜1） */
    tap(fx: number, fy: number) {
      keyHot = false;
      const i = regionAt(fx * VW, fy * VH);
      if (i < 0 || !paint(i)) return "";
      return i < 8 ? `${i + 1}ばんの 面を ${PEN_NAMES[pen]}に した。` : `${i === 8 ? "左" : "右"}の しっぽを ${PEN_NAMES[pen]}に した。`;
    },
    setPen(c: number) {
      pen = c;
      ring("pop", 0.2, [c ? SCALE[c - 1] : -7]);
    },
    pattern(id: string) {
      const p = PATTERNS.find((x) => x.id === id);
      if (!p || phase !== "paint") return;
      forget();
      design = { p: [...p.d.p], t: [...p.d.t], face: p.d.face };
      saveRec({ ...getRec(), design });
      ring("chip", 0.22, [0, 4, 7], 0.05);
      hooks.say(`もよう「${p.name}」に した。［あげる！］で あげてみよう。`);
      draw();
    },
    /** キー：矢じるしで 面・しっぽを えらぶ（dir：+1 つぎ・-1 まえ） */
    cursor(dir: number) {
      if (phase !== "paint") return "";
      [sel, keyHot] = [(sel + dir + 10) % 10, true];
      draw();
      const c = sel < 8 ? design.p[sel] : design.t[sel - 8];
      return `${sel < 8 ? `${sel + 1}ばんの 面` : `${sel === 8 ? "左" : "右"}の しっぽ`}（いまは ${PEN_NAMES[c]}）`;
    },
    keyPaint() {
      keyHot = true;
      return paint(sel) ? `${PEN_NAMES[pen]}で ぬった。` : "";
    },
    destroy() {
      [gone, art] = [(leave(), true), null];
      [endT, armT, tipT].forEach(window.clearTimeout);
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", leave);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ phase, mode: k.mode, x: k.x, y: k.y, L: k.L, T: k.T, trim: k.trim, top: k.top, air: k.air, t: k.t, marks: k.marks, held, seen, raf: raf > 0, ready: !!art, S, pops: pops.length, owe: { ...owe }, rec: getRec(), press: press.size, cam: { ...cam }, design }),
          go: () => (near(), begin()),
          press: (ms: number) => (press.add("dev"), kick(), window.setTimeout(() => (press.delete("dev"), kick()), ms)),
          set: (v: boolean) => (v ? press.add("dev") : press.delete("dev"), kick()),
          /** うごきを すすめる（秒。いまの おしかたの まま） */
          step(sec: number) {
            for (let i = 0; i < Math.round(sec / DT) && phase === "fly" && k.mode !== "down"; i++) {
              step(k, press.size > 0);
              k.ev.splice(0).forEach(happen);
            }
            return (kick(), k.mode);
          },
          put(x: number, y: number, L = Math.hypot(x, y - HAND[1]) + 0.1) {
            if (phase === "paint") begin();
            if (k.mode === "up" || k.mode === "ready") k.mode = "fly";
            Object.assign(k, { x, y, L, vx: 0, vy: 0, trim: 1, t: Math.max(k.t, 2) });
            kick();
          },
          reel: wind,
          /** 1 まい 描く 時間（ミリ秒） */
          bench: (n: number, t0 = clock()) => (Array.from({ length: n }, () => draw()), (clock() - t0) / n),
          paint: (i: number, c: number) => paint(i, c),
        }
      : null,
  };
}

/* ───── 画面 ───── */

const KEYS: Record<string, "up" | "end" | undefined> = { " ": "up", Spacebar: "up", ArrowUp: "up", ArrowDown: "end", Enter: "end" };
const keepAll = (ts: readonly string[]) => ts.map((t) => <span key={t} className="keep">{t}</span>);
/** あそびかたの 図（ぬる・おすと ひく・はなすと のびる） */
const HOW: readonly [readonly string[], string][] = [
  [SPRITES.tako, "色を ぬる"],
  [["......k......", ".....kok.....", "....koook....", "...koooook...", "..kkkoookkk..", "....koook....", "....koook....", "....kkkkk...."], "おすと ひく"],
  [["..kkk........", ".k...k.......", "k.....k.sss..", "k..k..kssssss", "k.....k.sss..", ".k...k.......", "..kkk........"], "はなすと のびる"],
];

export function SecretTako() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const [pen, setPen] = useState(1);
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const hRef = useRef<HTMLElement>(null);
  const lineRef = useRef<HTMLElement>(null);
  const gameRef = useRef<Game | null>(null);
  const tapRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((s) => (s === t ? `${t} ` : t)),
      hud: (h, line) => {
        if (hRef.current) hRef.current.textContent = h;
        if (lineRef.current) lineRef.current.textContent = line;
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold("show")));
    // 章が 近づいたら（手が あいたときに）描く・遊ぶ所が かくれたら 止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : setTimeout(g.near, 60));
    const see = (fn: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => fn(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuTako = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuTako;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // あげた：箱の下が 下のタブに かくれていたら、上の帯に かからない所まで 下へ
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.go && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.go]);

  const painting = ui.phase === "paint";
  /** 遊ぶ所を 押した（とんでいる あいだは ひく。ぬる ときは 面を ぬる：マウスは すぐ、指は はなした とき＝スクロールでは ぬらない） */
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    const el = e.currentTarget;
    if (el.dataset.tk !== "btn") stageRef.current?.focus({ preventScroll: true });
    if (painting && el.dataset.tk === "stage") {
      if ((e.target as HTMLElement).closest("button")) return;
      const r = el.getBoundingClientRect();
      if (e.pointerType === "mouse") setSaid(g.tap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) || said);
      else tapRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    if (!g.down(`${e.pointerId}`)) return;
    e.stopPropagation();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
  };
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    // スマホは、指を はなしたときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    const tp = tapRef.current;
    if (tp && tp.id === e.pointerId) {
      tapRef.current = null;
      const r = stageRef.current?.getBoundingClientRect();
      if (r && e.type === "pointerup" && painting && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) < 12) setSaid(gameRef.current?.tap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) || said);
    }
    gameRef.current?.up(`${e.pointerId}`);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const isDown = e.type === "keydown";
    if (e.key === "Escape") return void (isDown && g.hold("stop") && e.preventDefault());
    const btn = (e.target as HTMLElement).closest("button");
    if (painting) {
      const kk = e.key;
      if (!isDown || btn) return;
      if (/^[0-8]$/.test(kk)) {
        setPen(Number(kk));
        g.setPen(Number(kk));
      } else if (kk.startsWith("Arrow")) setSaid(g.cursor(kk === "ArrowLeft" || kk === "ArrowUp" ? -1 : 1) || said);
      else if (kk === " " || kk === "Spacebar") setSaid(g.keyPaint() || said);
      else if (kk === "Enter") {
        primeAudio();
        g.go();
      } else return;
      return void e.preventDefault();
    }
    const kk = KEYS[e.key];
    if (!kk || (btn && !(btn.dataset.tk === "btn" && ui.phase === "fly"))) return;
    e.preventDefault();
    if (ui.phase === "over" || ui.phase === "held") return void (isDown && !e.repeat && (primeAudio(), g.go()));
    if (kk === "end") return void (isDown && !e.repeat && g.wind());
    if (!isDown) return g.up(`k${e.key}`);
    if (e.repeat) return;
    primeAudio();
    g.down(`k${e.key}`);
  };
  const btnDown = (e: ReactPointerEvent<HTMLButtonElement>) => ui.phase === "fly" && down(e);
  const click = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (ui.phase === "fly") return;
    primeAudio();
    gameRef.current?.go();
    if (e.detail === 0) stageRef.current?.focus({ preventScroll: true });
  };
  const pick = (c: number) => {
    setPen(c);
    gameRef.current?.setPen(c);
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const r = ui.result;
  const n = count(ui.marks);
  const best = Math.max(rec.best, r?.top ?? 0);
  const label = ui.phase === "fly" ? "おすと ひく" : ui.phase === "held" ? "つづける" : painting ? "あげる！" : "もういちど";
  const ptr = { onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up, onContextMenu: noMenu };
  const blank = keyOf(rec.design) === keyOf(BLANK);

  return (
    <section className="hm-sec hs-tk" aria-labelledby="hs-tk-h">
      <div className="hm-wrap">
        <h2 id="hs-tk-h" className="hm-h2 px-title">
          白紙だこ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"白い たこに 色を ぬって、"}</span>
          <span className="keep">{"空 たかく あげよう。"}</span>
        </p>

        <div className="hs-tk-game">
          <div ref={boxRef} className={`hs-tk-box${painting || ui.phase === "over" ? "" : " is-live"}`} data-phase={ui.phase} onKeyDown={key} onKeyUp={key}>
            {painting ? (
              <div className="hs-tk-pats" role="group" aria-label="もようから はじめる">
                <b aria-hidden="true">もよう</b>
                {PATTERNS.map((p) => (
                  <button key={p.id} type="button" className={`hs-tk-pat is-${p.id}`} aria-label={p.name} title={p.name} onClick={() => gameRef.current?.pattern(p.id)}>
                    <i style={{ "--g": `conic-gradient(from -45deg, ${p.d.p.map((c, i) => `${PENS[c]} ${i * 45}deg ${i * 45 + 45}deg`).join(", ")})` } as CSSProperties} />
                  </button>
                ))}
              </div>
            ) : (
              <div className="hs-tk-hud">
                <p className="hs-tk-h">
                  <b ref={hRef}>{nb(0, "m")}</b>
                  <small>
                    <span className="keep">{best > 0 ? `ベスト ${nb(best, "m")}` : "ベスト －"}</span>
                    <span className="keep">
                      {"いと "}
                      <span ref={lineRef}>{nb(0, "m")}</span>
                    </span>
                  </small>
                </p>
                <p className="hs-tk-dots" role="img" aria-label={`ともった リボン ${n} / 8`}>
                  {DYES.map((c, i) => <i key={c} className={ui.marks & (1 << i) ? "is-on" : undefined} style={{ "--c": c } as CSSProperties} />)}
                </p>
              </div>
            )}
            <div
              ref={stageRef} className="hs-tk-stage" tabIndex={0} role="application" data-tk="stage" aria-describedby="hs-tk-keys"
              aria-label={painting ? "たこに 色を ぬる 所（面や しっぽを おすと、えらんだ 色に なる）" : "たこを あげる 所（おしている あいだ 糸を ひく。はなすと 糸が のびる）"}
              onPointerDown={down} {...ptr}
            >
              <canvas
                ref={cvRef} width={1} height={1} role="img"
                aria-label={painting ? `たこの 絵。面の 色：${rec.design.p.map((c) => PEN_NAMES[c]).join("・")}。しっぽ：${rec.design.t.map((c) => PEN_NAMES[c]).join("・")}${rec.design.face ? "。しろの かお" : ""}` : `空の 絵。ともった リボン ${n} / 8`}
              />
              {painting && (
                <div className="hs-tk-pal" role="group" aria-label="ぬる 色">
                  {PENS.map((_, i) => {
                    const v = (i + 1) % 9;
                    return <button key={v} type="button" className={v ? "hs-tk-pen" : "hs-tk-pen is-white"} style={{ "--c": PENS[v] } as CSSProperties} aria-pressed={pen === v} aria-label={PEN_NAMES[v]} title={PEN_NAMES[v]} onClick={() => pick(v)} />;
                  })}
                </div>
              )}
              {painting && blank && <span className="hs-tk-tip is-paint" aria-hidden="true">ゆびで おして ぬろう</span>}
              {ui.phase === "fly" && ui.tip && <span className="hs-tk-tip" aria-hidden="true">おすと ひく・はなすと のびる</span>}
              {ui.phase === "held" && <span className="hs-tk-tip is-mid" aria-hidden="true">おすと つづき</span>}
              {r && <ResultCard r={r} best={best} />}
            </div>
            <div className="hs-tk-btns">
              {(ui.phase === "fly" || ui.phase === "held" || ui.phase === "end") && (
                <button type="button" className="hs-tk-sub" disabled={ui.phase === "end"} onClick={() => gameRef.current?.wind()}>
                  まきとる
                </button>
              )}
              {ui.phase === "over" && (
                <button type="button" className="hs-tk-sub" onClick={() => gameRef.current?.toPaint()}>
                  ぬりなおす
                </button>
              )}
              <button
                type="button" className={`hs-tk-go${ui.phase === "fly" ? " is-up" : ""}`} data-tk="btn"
                aria-disabled={(ui.phase === "over" && !ui.armed) || ui.phase === "end" || undefined}
                onPointerDown={btnDown} onClick={click} {...ptr}
              >
                {ui.phase === "fly" && <span aria-hidden="true">▲</span>}
                {label}
              </button>
            </div>
          </div>

          <div className="hs-tk-side">
            <ol className="hs-tk-how" aria-label="あそびかた">
              {HOW.map(([rows, t]) => (
                <li key={t}>
                  <Pixels rows={rows} size={rows[0].length * 3} />
                  <span>{t}</span>
                </li>
              ))}
            </ol>
            <p className="hs-tk-rec">{keepAll(rec.flights ? [`ベスト ${nb(rec.best, "m")}`, `あげた ${nb(rec.flights, "回")}`, `くもの うえ ${nb(rec.high, "回")}`] : ["ベスト：未取組"])}</p>
            <SoundSwitch />
            <p id="hs-tk-keys" className="hs-tk-keys">
              {keepAll(["キーボードでも あそべます", "（ぬる：矢じるしと スペース、", "1〜8 と 0 で 色、", "Enter で あげる。", "とぶ：スペースか ↑ で ひく、", "↓ か Enter で まきとる、", "Esc で とめる）"])}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}

/** けっかの 札（いちばん 高く・空に いた 時間・とんだ 道・ぬった たこ） */
function ResultCard({ r, best }: { r: Result; best: number }) {
  return (
    <div className="hs-tk-card" role="group" aria-label="けっか">
      <p className="hs-tk-card-t px-title">{r.how === "land" ? "おりてきた！" : "まきとった！"}</p>
      <div className="hs-tk-card-row">
        <MiniKite d={r.design} marks={r.marks} />
        <p className="hs-tk-big">
          <small>いちばん 高く</small>
          <span>
            <b>{r.top}</b>
            {"\u00a0m"}
          </span>
          <small className="keep">{`空に ${nb(r.air, "びょう")}`}</small>
        </p>
      </div>
      <FlightPath r={r} />
      <p className="hs-tk-tags">
        {r.better ? <em>ベスト こうしん！</em> : r.first ? <em>はじめての きろく</em> : <span className="keep">{`ベスト ${nb(best, "m")}`}</span>}
        {r.high && <em className="is-rb">くもの うえ！</em>}
        {r.coins > 0 && <em className="is-gold">{`コイン +${r.coins}`}</em>}
      </p>
    </div>
  );
}

/** ぬった たこ（小さな 絵。しっぽと、ともった リボン） */
function MiniKite({ d, marks }: { d: Design; marks: number }) {
  const pt = ([x, y]: readonly [number, number]) => `${(x * 20 + 30).toFixed(1)},${(y * 20 + 20).toFixed(1)}`;
  const corners: (readonly [number, number])[] = [[0, -KT], [0.5, -KT / 2], [1, 0], [0.5, KB / 2], [0, KB], [-0.5, KB / 2], [-1, 0], [-0.5, -KT / 2]];
  return (
    <svg className="hs-tk-mini" viewBox="0 0 60 96" role="img" aria-label="ぬった たこ">
      {[0, 1].map((j) => {
        const path = `M${j ? 34 : 26} 42q${j ? 10 : -10} 12 ${j ? 8 : -8} 24t${j ? 6 : -6} 24`;
        return (
          <g key={j}>
            <path d={path} fill="none" stroke="#1f2547" strokeWidth={5} />
            <path d={path} fill="none" stroke={PENS[d.t[j]]} strokeWidth={3} />
          </g>
        );
      })}
      <path d="M30 48v40" stroke="#1f2547" strokeWidth={1} />
      {MARKS.map((m, i) => <rect key={m} x={27} y={51 + i * 4.6} width={6} height={3} fill={marks & (1 << i) ? DYES[i] : "#ffffff"} stroke="#1f2547" strokeWidth={0.8} />)}
      {d.p.map((c, i) => <polygon key={i} points={[[0, 0] as const, corners[i], corners[(i + 1) % 8]].map(pt).join(" ")} fill={PENS[c]} />)}
      <polygon points={[corners[0], corners[2], corners[4], corners[6]].map(pt).join(" ")} fill="none" stroke="#1f2547" strokeWidth={1.6} strokeLinejoin="round" />
      <path d={`M30 ${20 - KT * 20}V${20 + KB * 20}M10 20H50`} stroke="#1f2547" strokeWidth={1} />
      {d.face && <path d="M24 22v3M36 22v3M27 29.5q3 2.4 6 0" stroke="#1f2547" strokeWidth={1.4} fill="none" strokeLinecap="round" />}
    </svg>
  );
}

/** とんだ 道の 小さな 絵（しろの 手から。120 m の 線） */
function FlightPath({ r }: { r: Result }) {
  const xs = r.path.filter((_, i) => i % 2 === 0);
  const ys = r.path.filter((_, i) => i % 2 === 1);
  const w = Math.max(30, ...xs) + 4;
  const h = Math.max(30, ...ys, r.high ? HIGH + 8 : 0) + 4;
  return (
    <svg className="hs-tk-path" viewBox={`-6 0 ${w + 6} ${h}`} preserveAspectRatio="none" role="img" aria-label={`とんだ 道の 絵（いちばん 高く ${nb(r.top, "m")}）`}>
      <path d={`M-6 ${h}H${w}`} stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      {h > HIGH && <path d={`M-6 ${h - HIGH}H${w}`} stroke={DYES[1]} strokeWidth={1.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      <polyline points={xs.map((x, i) => `${x.toFixed(1)},${(h - ys[i]).toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
