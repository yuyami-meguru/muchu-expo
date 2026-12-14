"use client";

/*
 * しろの プレゼントくばり（ひみつのホーム）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * 夜空の 紙の まち。しろが 白い そり（白い トナカイが ひく）で 右へ とび、下の いえの えんとつに プレゼントを おとす。うごきは secret-present-engine.ts
 * - おす：遊ぶ所を おす・スペース・Enter で 1 こ おとす（色は ド → 高いド の じゅん。はずれたら ドから）。プレゼントは そりの はやさの まま 前へ すすみながら おちる（少し はやめに）
 *   えんとつに 入ると「ストン！」・まどに あかり・その 色の 音・まどの 人が 手を ふる。やね・ゆきは「おっと」（やさしく はねる）。ねこが キャッチ・ゆきだるまの ぼうし
 * - ★（いま おとすと おちる 所）が えんとつに のると 光る。1 回は おつきさまが しずむまで（50 秒）。だんだん はやく・えんとつが ほそく・2 つ・ビル・くも・金の まど（3 こ ぶん）
 * - 8 こ つづけて とどくと にじの そり（トナカイの はなも 光る）。おわりは まちじゅうに あかり・とどけた 数・さいこう・しろの ひとこと・［もういちど］
 * - ごほうび：1 回で 5 こ とどいたら track("present")、30 こで unlock("present")。どちらも けっかが 出て 0.8 秒あと（それより 早く ページを はなれたら その とき）
 * - 記録は その端末だけ（localStorage の muchu-present。{ v: 1, best（1 回の いちばん）, total（これまでの 合計） }）。残せない ブラウザでも あそべる
 * - コマを 回すのは とんでいる あいだと、おわりの あかりの あいだだけ。ほかの タブ・白紙の演出・遊ぶ所が 見えない ときは 止める（おすと つづき）
 * - 確かめる用（手元の 画面だけ）：window.__muchuPresent（peek・start・time(秒)・auto(true)・run・end・drop・seed(n)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Sprite, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { audioReady, playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import {
  aim, bobAt, chimBottom, CLOUD_Y, drop, DT, GOAL, GROUND, H, hidden, newWorld, PEEK, RUN, start, step, SX, SY, W, type Chim, type Ev, type Lot, type Miss, type World,
} from "./secret-present-engine";
import "../secret-present.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const seedOf = () => 1 + Math.floor(rand() * 2 ** 30);
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
/** ことばの とちゅうで 折らない（あいだは 空白） */
const keepAll = (ts: readonly string[]) => ts.flatMap((t, i) => [i ? " " : "", <span key={t} className="keep">{t}</span>]);
/** 確かめる用に まとめて すすめる ときは 音を 出さない */
let hush = false;
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0.07) {
  if (!hush && getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * gap));
}
/** バンダナの 8 色（ド → 高いド） */
const COLORS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const ROOFS = ["#6f86d6", "#d9858f", "#74c095", "#b08fe0", "#e0a95f", "#63b4d4"];
const [INK, PAPER, SHADE, SHADOW, BRICK, BRICK_D, HOLE, WARM] = ["#1f2547", "#f3f6fd", "#cdd6ea", "rgba(9, 13, 38, 0.55)", "#b4543f", "#86392b", "#151a36", "#ffe08a"];

/* ───── その端末だけの 記録（localStorage の muchu-present） ───── */

const KEY = "muchu-present";
/** has は「あそんだ ことが ある」（保存は しない） */
type Rec = { v: 1; best: number; total: number; has: boolean };
const NO_REC: Rec = { v: 1, best: 0, total: 0, has: false };
const int = (n: unknown, hi: number) => (typeof n === "number" && Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(0, n))) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const best = int(o.best, 999);
    return { v: 1, best, total: Math.max(best, int(o.total, 1e7)), has: true };
  } catch {
    return NO_REC;
  }
}
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const getRec = () => (recNow ??= readRec());
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, best: next.best, total: next.total }));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは のこる */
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

/* ───── ごほうび（けっかが 出て 0.8 秒あと。ページを はなれる ときは すぐ） ───── */

let owe = { track: false, unlock: false };
let payT = 0;
function payOut() {
  window.clearTimeout(payT);
  const o = owe;
  owe = { track: false, unlock: false };
  if (o.track) track("present");
  if (o.unlock) unlock("present");
}
function later() {
  window.clearTimeout(payT);
  payT = window.setTimeout(payOut, 800);
}

/* ───── 絵（1 マス＝1 文字。k 紺・w 白・l うす灰・y 黄・r 赤・s 水色・o オレンジ・G g 緑・t 木・a つの・p 耳・N はな） ───── */

const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", y: "#f7d03a", r: "#e2453c", s: "#7fd0f5", o: "#f39a2b", G: "#2f7f55", g: "#4fae78", N: "#e2453c", t: "#8a5a22", a: "#d9a35b", p: "#f2b8c6" };
/** 白い トナカイ（右むき・24 × 20。つの・ピンクの 耳・赤い はな・赤い くびわと 黄色い すず）。足は 2 まい（のばす・ちぢめる） */
const DEER = [
  "..............a..a..a...", "..............aa.a.aa...", "...............aaaaa....", "...............aa.......", ".................kkkk...",
  "...............kkwwwwk..", "..............kpkwwkwwk.", "...............kkwwwwwwN", "................kwwwkkk.", "..kk...........krryrk...",
  ".kwwk.kkkkkkkkkwwwywk...", "..kwwkwwwwwwwwwwwwwwk...", "...kwwwwwwwwwwwwwwwwk...", "...kwwwwwwwwwwwwwwwk....", "...klwwwwwwwwwwwwwlk....",
  "....kkwwkkkkkkkkwwk.....",
];
const LEGS = [
  ["....kwwk.......kwwk.....", "...kwwk.........kwwk....", "..kwwk...........kwwk...", "..kkk.............kkk..."],
  [".....kwwk.....kwwk......", "......kwwk...kwwk.......", ".......kwk...kwk........", ".......kk.....kk........"],
];
const SLED = [
  "..kkkkkkkkkkkkkkkkkkkkkkkkkkkk....", "..kwwwwwwwwwwwwwwwwwwwwwwwwwwwk...", "..kwwwwwwwwwwwwwwwwwwwwwwwwwwwwk..", "..kyyyyyyyyyyyyyyyyyyyyyyyyyyyyk..",
  "..kwwwwwwwwwwwwwwwwwwwwwwwwwwwwk..", "..kllllllllllllllllllllllllllllk..", "...kkkkkkkkkkkkkkkkkkkkkkkkkkkk...", ".....k.......k........k.....k...kk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkwk", ".kwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwk.", "..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk..",
];
const SACK = ["..r..s..y...", ".rrr.ss.yy..", ".kkkkkkkkkk.", "kwwwwwwwwwwk", "kwwwwwwwwwwk", "kwwwwlwwwwwk", "kwwwwwwwwwlk", "kwlwwwwwwwwk", ".kwwwwwwwwk.", "..kkkkkkkk.."];
const CAT = ["k...k..", "kk.kk..", "kkkkk..", "kykyk..", "kkkkk.k", ".kkkk.k", ".kkkkkk", ".kk.kk."];
const SNOWMAN = [
  "....kkk....", "...kwwwk...", "..kwkwkwk..", "..kwwowwk..", "...kwwwk...", "..kkwwwkk..", ".kwwwwwwwk.", "kwwwkwwwwwk", "kwwwwwwwwlk", "kwwwkwwwwlk", "kwwwwwwwwlk", ".kwwwwwwlk.", "..kkkkkkk..",
];
const TREE = [
  "......w......", ".....wGw.....", "....wGgGw....", "....GgGgG....", "...wGGgGGw...", "..wGgGGGgGw..", "...GGgGgGG...", "..wGGGgGGGw..", ".wGgGGGGGgGw.", "..GGgGGGgGG..",
  ".wGGGgGgGGGw.", "wGgGGGGGGGgGw", "GGGGgGGGgGGGG", ".....ttt.....", ".....ttt.....",
];
type Sp = { shiro: HTMLCanvasElement; deer: HTMLCanvasElement[]; sled: HTMLCanvasElement; sack: HTMLCanvasElement; cat: HTMLCanvasElement; snow: HTMLCanvasElement; tree: HTMLCanvasElement; moon: HTMLCanvasElement };
function bake(rows: readonly string[], pal = PAL) {
  const cv = Object.assign(document.createElement("canvas"), { width: Math.max(...rows.map((r) => r.length)), height: rows.length });
  const c = cv.getContext("2d");
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!c || !pal[ch]) return;
      c.fillStyle = pal[ch];
      c.fillRect(x, y, 1, 1);
    }),
  );
  return cv;
}
function makeSprites(): Sp {
  const moon = Array.from({ length: 15 }, (_, y) =>
    Array.from({ length: 15 }, (_, x) => ((x - 7) ** 2 + (y - 7) ** 2 > 50 ? "." : (x - 4) ** 2 + (y - 5) ** 2 <= 2 || (x - 9) ** 2 + (y - 10) ** 2 <= 3 || (x === 10 && y === 4) ? "m" : "w")).join(""),
  );
  return {
    shiro: bake(SPRITES.shiro),
    deer: LEGS.map((l) => bake([...DEER, ...l])),
    sled: bake(SLED),
    sack: bake(SACK),
    cat: bake(CAT),
    snow: bake(SNOWMAN),
    tree: bake(TREE),
    moon: bake(moon, { w: "#fff3c2", m: "#ecd690" }),
  };
}

/* ───── 遊びの 中身（canvas に 描く） ───── */

/** fresh：この 回で はじめて ひみつを 見つけた */
type Res = { n: number; best: number; newBest: boolean; goal: boolean; fresh: boolean; top: number; words: string };
type Ui = { st: World["st"]; n: number; streak: number; rain: boolean; held: boolean; tip: boolean; say: string; sayN: number; res: Res | null };
const UI0: Ui = { st: "ready", n: 0, streak: 0, rain: false, held: false, tip: false, say: "", sayN: 0, res: null };
type Hooks = { ui(p: Partial<Ui>): void; live(t: string): void };
/** 字・きらきら・ゆきけむり・えんとつへ 入る プレゼント（t0 は 絵の 時計 ft の 秒。scr は 画面に くっつく） */
type Fx = { k: "text" | "spark" | "puff" | "sink"; x: number; y: number; t0: number; c: number; s?: string; vx?: number; vy?: number; big?: boolean; scr?: boolean };
type Flake = { x: number; y: number; v: number; d: number; s: number };
const MISS_SAY: Record<Miss, string> = { rim: "おしい！", full: "もう とどいた", roof: "おっと", snow: "おっと", cat: "ねこが キャッチ！", hat: "ぼうしに なった！" };
const STARS = Array.from({ length: 30 }, (_, i) => [(i * 61 + 13) % 192, 4 + ((i * 37) % 62), (i * 1.7) % 6.28] as const);
function words(n: number, newBest: boolean) {
  if (n >= GOAL) return "まちじゅう ぽかぽか！ ありがとう";
  if (newBest) return "きろく こうしん！ すごいね";
  if (n >= 15) return "まどが いっぱい ひかったね";
  if (n >= 5) return "みんな よろこんでるよ";
  if (n > 0) return "とどいたね！ つぎも いっしょに いこう";
  return "みんな ぐっすり。また いこうね";
}

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let w: World = newWorld(seedOf());
  let c: CanvasRenderingContext2D | null = null;
  let sp: Sp | null = null;
  /** 空の 色は 遊ぶ所の うしろ（CSS の グラデーション）。canvas は すきとおらせて 毎回 消すだけ（ぬりつぶすより かるい） */
  let layers: { far: HTMLCanvasElement; mid: HTMLCanvasElement } | null = null;
  let [S, raf, last, acc, ft, cost, sayN, hintN, fives, doneAt, shake, lastMiss, seed0] = [1, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, -9, 0];
  let [held, seen, gone, auto, cloudSaid, rainOn, tipOn] = [false, true, false, false, false, false, false];
  let fx: Fx[] = [];
  let flakes: Flake[] = [];
  const glow = new Map<number, [number, number]>();
  const pts: number[] = [];
  const fonts = { dot: "monospace" };

  const X = (v: number) => Math.round(v * S);
  function R(x: number, y: number, wd: number, ht: number, col: string) {
    if (!c) return;
    const [x0, y0] = [X(x), X(y)];
    c.fillStyle = col;
    c.fillRect(x0, y0, X(x + wd) - x0, X(y + ht) - y0);
  }
  const P = (img: HTMLCanvasElement, x: number, y: number) => c?.drawImage(img, X(x), X(y), X(x + img.width) - X(x), X(y + img.height) - X(y));
  /** シールのような 字（外は 紺・色の 字は その 内に 白。夜空でも 青や むらさきが 読める）。はみ出さない よう 横を よせる */
  function text(s: string, x: number, y: number, size: number, col: string, a = 1) {
    if (!c) return;
    c.globalAlpha = a;
    c.font = `${Math.round(size * S)}px ${fonts.dot}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    const hw = c.measureText(s).width / 2 / S + 3;
    const [tx, ty] = [X(Math.min(W - hw, Math.max(hw, x))), X(y)];
    c.lineWidth = Math.max(4, S * 3);
    c.strokeStyle = INK;
    c.strokeText(s, tx, ty);
    if (col !== "#ffffff") {
      c.lineWidth = Math.max(2, S * 1.4);
      c.strokeStyle = "#ffffff";
      c.strokeText(s, tx, ty);
    }
    c.fillStyle = col;
    c.fillText(s, tx, ty);
    c.globalAlpha = 1;
  }
  function boxAt(x: number, y: number, ci: number) {
    R(x - 3, y - 3, 6, 6, INK);
    R(x - 2, y - 2, 4, 4, COLORS[ci]);
    const rb = ci === 2 ? "#ffffff" : "#fff6c9";
    R(x, y - 3, 1, 6, rb);
    R(x - 3, y, 6, 1, rb);
    R(x - 2, y - 4, 1, 1, rb);
    R(x + 2, y - 4, 1, 1, rb);
  }

  /* ── うしろの けしき（くり返す 山と とおくの まち。大きさが かわるたびに 作る） ── */
  function makeLayers() {
    if (!c) return;
    const mk = (h: number, fn: (R2: (x: number, y: number, wd: number, ht: number, col: string) => void) => void) => {
      const cvL = Object.assign(document.createElement("canvas"), { width: X(2 * W), height: X(h) });
      const g = cvL.getContext("2d");
      if (g)
        fn((x, y, wd, ht, col) => {
          g.fillStyle = col;
          g.fillRect(X(x), X(y), X(x + wd) - X(x), X(y + ht) - X(y));
        });
      return cvL;
    };
    const far = mk(44, (R2) => {
      for (let x = 0; x < 2 * W; x++) {
        const t = (x / W) * Math.PI * 2;
        const h = Math.round(22 + 6 * Math.sin(2 * t) + 4 * Math.sin(4 * t + 1) + 3 * Math.sin(3 * t + 2));
        R2(x, 44 - h, 1, h, "#3f4b8e");
        R2(x, 44 - h, 1, 2, "#7a88c6");
      }
    });
    const mid = mk(22, (R2) => {
      for (const o of [0, W])
        for (let i = 0; i < 11; i++) {
          const [x, wd, ht] = [o + i * 17.5 + ((i * 7) % 5), 9 + ((i * 5) % 6), 6 + ((i * 3) % 6)];
          R2(x, 22 - ht, wd, ht, "#1d2556");
          for (let j = 0; j < 4; j++) R2(x + wd / 2 - 4 + j, 22 - ht - 4 + j, 8 - 2 * j, 1, "#1d2556");
          if (i % 3 !== 1) R2(x + 2 + (i % 2) * 3, 22 - ht + 2, 2, 2, "#e8c56a");
        }
    });
    layers = { far, mid };
  }

  /* ── いえ ── */
  /** あかりが ついて 何秒・その 色（ついて いなければ -1） */
  function litOf(L: Lot, t: number, now: number): [number, number] {
    if (L.lit >= 0) return [t - L.lit, L.c];
    const gl = glow.get(L.i);
    return gl && now >= gl[0] ? [(now - gl[0]) / 1000, gl[1]] : [-1, 0];
  }
  function win(x: number, y: number, wd: number, ht: number, lt: number, col: number, who: boolean) {
    if (lt < 0) {
      R(x, y, wd, ht, "#2b3366");
      R(x + 1, y + 1, wd - 2, ht - 2, "#47518c");
      return;
    }
    R(x - 1, y - 1, wd + 2, ht + 2, "rgba(255, 214, 120, 0.4)");
    R(x, y, wd, ht, WARM);
    R(x, y, 1, ht, COLORS[col]);
    R(x + wd - 1, y, 1, ht, COLORS[col]);
    if (!who || ht < 4) return;
    // まどの 人（あかりが ついて 3 秒は 手を ふる）
    R(x + wd / 2 - 1, y + 1, 1, 1, "#3a2c58");
    R(x + wd / 2 - 1.5, y + 2, 2, ht - 2, "#3a2c58");
    if (lt < 3.2 && Math.floor(ft * 6) % 2) R(x + wd / 2 + 0.5, y + 1, 1, 1, "#3a2c58");
  }
  function drawLot(L: Lot, cam: number, t: number, now: number, target: Chim | null) {
    const x = L.x - cam;
    if (x > W + 6 || x + L.w < -10 || !sp) return;
    const [lt, lc] = litOf(L, t, now);
    if (L.k === "yard") {
      const sx = L.dx - cam;
      if (L.deco === "tree") P(sp.tree, sx - 6, GROUND - 15);
      else {
        const up = L.wave >= 0 && t - L.wave < 2.5 && Math.floor(ft * 5) % 2 === 0;
        R(sx - 8, GROUND - 9 - (up ? 3 : 0), 3, 1, "#8a5a22");
        R(sx + 5, GROUND - 9 - (up ? 0 : 3), 3, 1, "#8a5a22");
        P(sp.snow, sx - 5.5, GROUND - 13);
      }
      return;
    }
    const top = L.top;
    const mid = x + L.w / 2;
    const roofRows = (dx: number, dy: number, col: string, snow: boolean) => {
      for (let j = 0; j < L.rh; j++) {
        const hw = Math.round(((L.w / 2 + 2) * (j + 1)) / L.rh);
        const y = top - L.rh + j + dy;
        R(mid - hw + dx, y, 2 * hw, 1, col);
        if (!snow) continue;
        if (j === L.rh - 1) R(mid - hw, y, 2 * hw, 1, "rgba(0, 0, 0, 0.18)");
        R(mid - hw, y, 2, 1, "#ffffff");
        R(mid + hw - 2, y, 2, 1, "#ffffff");
      }
    };
    // 紙の かげ → かべ → やね
    R(x + 1.5, top + 1, L.w, GROUND - top, SHADOW);
    if (L.k !== "tall") roofRows(1.5, 1, SHADOW, false);
    const gold = L.k === "gold";
    R(x, top, L.w, GROUND - top, gold ? "#fff3cf" : L.k === "tall" ? "#dde4f4" : PAPER);
    R(x + L.w - 2, top, 2, GROUND - top, SHADE);
    if (L.k === "tall") {
      R(x - 1, top - 2, L.w + 2, 2, "#ffffff");
      const cols = Math.floor((L.w - 4) / 6);
      const rows = Math.floor((GROUND - top - 12) / 7);
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) win(x + 3 + k * 6 + (L.w - 4 - cols * 6) / 2, top + 4 + r * 7, 3, 4, lt < 0 || lt * 9 < rows - r ? -1 : lt, (lc + r + k) % 8, false);
      R(mid - 2, GROUND - 6, 4, 6, "#7d8bb8");
    } else {
      roofRows(0, 0, gold ? "#e5ad3b" : ROOFS[L.roof], true);
      const n = L.w >= 36 && !gold ? 3 : 2;
      const gap = (L.w - n * 4) / (n + 1);
      for (let k = 0; k < n; k++) win(x + gap + k * (4 + gap), top + 3, 4, 5, lt, lc, gold || k === L.i % n);
      R(mid - 2, GROUND - 7, 4, 7, gold ? "#b07a1c" : "#8a5a3a");
      R(mid + 1, GROUND - 4, 1, 1, "#f7d03a");
      if (gold) {
        // 金の まる まど（やねの 中。きらっと 光る）と、てっぺんの 星
        const [gx, gy] = [mid - 2, top - L.rh + 4];
        R(gx + 1, gy, 2, 4, "#f7d03a");
        R(gx, gy + 1, 4, 2, "#f7d03a");
        if (Math.floor(now / 260) % 4 === 0) R(gx + 1, gy + 1, 1, 1, "#ffffff");
        R(mid - 0.5, top - L.rh - 3, 1, 3, "#f7d03a");
        R(mid - 1.5, top - L.rh - 2, 3, 1, "#f7d03a");
      }
    }
    for (const ch of L.chims) {
      const cx = ch.ox - cam;
      const bot = chimBottom(L, ch);
      if (ch === target) R(cx - 2, ch.top - 3, ch.cw + 4, 5, "rgba(247, 208, 58, 0.75)");
      R(cx + 1.5, ch.top + 1, ch.cw, bot - ch.top, SHADOW);
      R(cx, ch.top, ch.cw, bot - ch.top, BRICK);
      R(cx + ch.cw - 2, ch.top, 2, bot - ch.top, BRICK_D);
      R(cx - 1, ch.top, ch.cw + 2, 2, BRICK_D);
      R(cx + 1, ch.top, ch.cw - 2, 1, ch.got >= 0 ? COLORS[ch.got] : HOLE);
      R(cx - 1, ch.top - 1, 2, 1, "#ffffff");
      R(cx + ch.cw - 1, ch.top - 1, 2, 1, "#ffffff");
      // とどいた えんとつは あたたかい けむり
      if (ch.got >= 0 && !calm())
        for (let k = 0; k < 2; k++) {
          const q = ((ft + k * 0.8 + L.i * 0.37) % 1.6) / 1.6;
          R(cx + ch.cw / 2 - 1 + Math.sin(q * 6 + k) * 1.5, ch.top - 3 - q * 12, 2 + q * 2, 2 + q * 2, `rgba(235, 240, 255, ${(0.55 * (1 - q)).toFixed(2)})`);
        }
    }
    if (L.cat) {
      const [cx, cy] = [L.cat.x - cam, L.cat.y];
      P(sp.cat, cx - 3, cy - 8);
      if (L.cat.t >= 0) {
        R(cx - 3, cy - 9, 1, 2, INK);
        R(cx + 1, cy - 9, 1, 2, INK);
      }
    }
  }

  /* ── 1 まい 描く ── */
  const hid = (x: number, y: number) => hidden(w, x, y);
  function draw() {
    if (!c || !sp || !layers) return;
    const t0 = clock();
    const t = w.t;
    const now = clock();
    const cam = w.x - SX;
    const play = w.st === "play" && !held;
    const end = doneAt >= 0 ? (now - doneAt) / 1000 : -1;
    c.clearRect(0, 0, cv.width, cv.height);
    for (const [sx, sy, ph] of STARS) {
      const x = (((sx - cam * 0.04) % W) + W) % W;
      const tw = end >= 0 || Math.sin(now / 700 + ph * 3) > 0.55;
      R(x, sy, 1, 1, tw ? "#fff6d8" : "#9aa6e0");
      if (tw && (end >= 0 || ph > 4.5)) {
        R(x - 1, sy, 3, 1, "rgba(255, 246, 216, 0.5)");
        R(x, sy - 1, 1, 3, "rgba(255, 246, 216, 0.5)");
      }
    }
    if (w.shoot && t - w.shoot.t < 0.9) {
      const q = (t - w.shoot.t) / 0.9;
      for (let k = 0; k < 8; k++) R(w.shoot.x - q * 46 + k * 2, w.shoot.y + q * 18 - k * 0.8, 1.5, 1, `rgba(255, 246, 216, ${((1 - k / 8) * (1 - q)).toFixed(2)})`);
    }
    // おつきさま（タイマー。上を 左から 右へ、さいごに 山へ しずむ）
    const p = Math.min(1, t / RUN);
    P(sp.moon, 52 + 124 * p, 3 + 100 * Math.max(0, (p - 0.8) / 0.2) ** 2);
    const srcW = X(W);
    const lay = (img: HTMLCanvasElement, k: number, y: number) => c?.drawImage(img, X((((cam * k) % W) + W) % W), 0, srcW, img.height, 0, X(y), srcW, img.height);
    lay(layers.far, 0.2, 88);
    lay(layers.mid, 0.45, 108);
    R(0, 129, W, 15, "#e9effc");
    R(0, 129, W, 1, "#c4cfea");
    const oy = shake > 0 && !calm() ? (Math.floor(now / 40) % 2 ? 1 : -1) : 0;
    c.save();
    c.translate(0, X(oy));
    // ★（いま おとすと おちる 所）。えんとつに のると 黄色（くもの 下は 見えない）
    pts.length = 0;
    const ready = play && w.cool <= 0;
    const a = play ? aim(w, pts) : null;
    const target = a && a.k === "in" && ready && a.ch && !hid(a.x, a.y) ? a.ch : null;
    for (let i = w.li; i < w.lots.length && w.lots[i].x - cam < W + 6; i++) drawLot(w.lots[i], cam, t, now, target);
    for (const f of fx) if (f.k === "sink") drawSink(f, cam);
    for (const b of w.boxes) if (b.s !== "in" && b.s !== "gone") boxAt(b.x - cam, b.y, b.c);
    if (a) {
      const al = (0.85 - 0.3 * p) * (ready ? 1 : 0.55);
      // ゆきと まざらない よう、うすい 黄色
      const dot = `rgba(255, 233, 150, ${al.toFixed(2)})`;
      for (let i = 0; i + 1 < pts.length; i += 2) if (!hid(pts[i], pts[i + 1])) R(pts[i] - cam - 0.75, pts[i + 1] - 0.75, 1.5, 1.5, dot);
      const [mx, my] = [a.x - cam, a.y - 3];
      if (target) {
        const big = Math.floor(now / 120) % 2;
        R(mx - 1, my - 5 - big, 2, 10 + 2 * big, "#fff3a8");
        R(mx - 5 - big, my - 1, 10 + 2 * big, 2, "#fff3a8");
        R(mx - 2, my - 2, 4, 4, "#f7d03a");
      } else if (!hid(a.x, a.y)) {
        R(mx - 2, my - 3, 4, 1, dot);
        R(mx - 2, my + 2, 4, 1, dot);
        R(mx - 3, my - 2, 1, 4, dot);
        R(mx + 2, my - 2, 1, 4, dot);
      }
    }
    for (const cl of w.clouds) cloud(cl.x - cam, CLOUD_Y, cl.w);
    c.restore();
    drawSled(t, now, end);
    // ふる ゆき
    for (const f of flakes) R(f.x, f.y, f.s, f.s, "rgba(255, 255, 255, 0.85)");
    // きらきら・けむり → 字（字が いちばん 上）
    for (const f of fx) {
      const age = ft - f.t0;
      const fxX = f.scr ? f.x : f.x - cam;
      if (f.k === "spark") R(fxX + (f.vx ?? 0) * age, f.y + (f.vy ?? 0) * age + 60 * age * age, 1.5, 1.5, f.c < 0 ? "#ffffff" : COLORS[f.c]);
      if (f.k === "puff") R(fxX - 1 - age * 8, f.y - age * 6, 2 + age * 6, 2, `rgba(255, 255, 255, ${Math.max(0, 0.9 - age * 1.8).toFixed(2)})`);
    }
    for (const f of fx) {
      const age = ft - f.t0;
      if (f.k === "text" && f.s) text(f.s, f.scr ? f.x : f.x - cam, f.y - (calm() ? 0 : age * 10), f.scr ? 10 : f.big ? 11 : 8.5, f.c < 0 ? "#ffffff" : COLORS[f.c], age < 0.7 ? 1 : Math.max(0, (1.1 - age) / 0.4));
    }
    cost = clock() - t0;
  }
  /** えんとつに すいこまれる プレゼント（口より 上だけ 見える） */
  function drawSink(f: Fx, cam: number) {
    const age = ft - f.t0;
    const dy = age * 22;
    if (age > 0.25 || dy >= 6) return;
    R(f.x - cam - 3, f.y - 6 + dy, 6, 6 - dy, INK);
    R(f.x - cam - 2, f.y - 5 + dy, 4, Math.max(0, 5 - dy), COLORS[f.c]);
  }
  function cloud(x: number, y: number, wd: number) {
    R(x + 2, y + 7, wd - 4, 9, "#cfd8f0");
    R(x + 2, y + 6, wd - 4, 9, "#f4f7ff");
    R(x + 6, y + 2, 14, 6, "#f4f7ff");
    R(x + 18, y - 1, 16, 9, "#f4f7ff");
    R(x + wd - 18, y + 3, 12, 5, "#f4f7ff");
    R(x + 9, y + 4, 3, 1, "#ffffff");
    R(x + 22, y + 1, 5, 1, "#ffffff");
  }
  function drawSled(t: number, now: number, end: number) {
    if (!sp || !c) return;
    const up = end > 0 ? end * end * 40 + end * 20 : 0;
    const by = SY + (w.st === "ready" ? 0 : bobAt(t)) - up;
    if (by < -30) return;
    const rain = w.t < w.rainbow;
    if (rain) {
      c.lineWidth = Math.max(1, S);
      for (let k = 0; k < 8; k++) {
        c.strokeStyle = COLORS[k];
        c.beginPath();
        for (let i = 0; i <= 12; i++) {
          const [x, y] = [X(SX - 16 - i * 5), X(by + k - 1 + Math.sin(ft * 7 - i * 0.7) * (1 + i * 0.25))];
          if (i) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
        c.stroke();
      }
    }
    P(sp.sack, SX - 17, by - 8);
    const peek = w.st === "play" && w.t - lastMiss < PEEK;
    P(sp.shiro, SX - 9, by - 14 + (peek ? 1 : 0));
    if (w.st === "play" && !peek) {
      if (w.cool <= 0 || w.queued) boxAt(SX, by, w.next);
      else if (w.cool < 0.15) boxAt(SX - 6, by + 1 + (w.cool / 0.15) * 4, w.next);
    }
    P(sp.sled, SX - 17, by + 1);
    R(SX + 15, by + 3, 10, 1, "#c9d3e6");
    const run = w.st === "play" || w.st === "over";
    P(sp.deer[run && Math.floor(ft * 8) % 2 ? 1 : 0], SX + 21, by - 11);
    // はなが 光る（3 こ つづくと ぽっと、にじの そりは 8 色）
    if (rain) {
      R(SX + 43, by - 5, 3, 3, "rgba(255, 255, 255, 0.4)");
      R(SX + 44, by - 4, 1, 1, COLORS[Math.floor(now / 110) % 8]);
    } else if (w.st === "play" && w.streak >= 3 && Math.floor(now / 320) % 2) R(SX + 43, by - 5, 3, 3, "rgba(255, 110, 90, 0.5)");
  }

  /* ── できごと ── */
  const say = (s: string) => hooks.ui({ say: s, sayN: ++sayN });
  /** 字・きらきらを 足す（確かめる用に まとめて すすめる ときは 足さない） */
  const add = (f: Fx) => void (!hush && fx.push(f));
  /** 字を 出す（画面に くっつく 大きな 字は 左に よせて しろの ひとことと かさならない。2 つ 出る ときは 下へ ずらす） */
  function pop(x: number, y: number, s: string, ci: number, big = false, scr = false) {
    const dy = scr ? fx.filter((f) => f.k === "text" && f.scr && ft - f.t0 < 1.1).length * 14 : 0;
    add({ k: "text", x, y: y + dy, t0: ft, c: ci, s, big, scr });
  }
  function sparks(x: number, y: number, ci: number, n: number) {
    for (let i = 0; i < n; i++) {
      const an = (i / n) * Math.PI * 2 + rand();
      const sv = 16 + rand() * 18;
      add({ k: "spark", x, y, t0: ft, c: i % 3 === 0 ? -1 : ci < 0 ? i % 8 : ci, vx: Math.cos(an) * sv, vy: Math.sin(an) * sv - 22 });
    }
  }
  function sync() {
    rainOn = w.t < w.rainbow;
    tipOn = w.st === "play" && w.got === 0 && w.t < 20;
    hooks.ui({ st: w.st, n: w.score, streak: w.streak, rain: rainOn, held, tip: tipOn });
  }
  function happen(e: Ev) {
    switch (e.k) {
      case "start":
        say("おつきさまが しずむまで！");
        hooks.live("はじまり。おつきさまが しずむまで、えんとつに プレゼントを おとそう");
        ring("chip", 0.12, [0, 4, 7, 12]);
        break;
      case "drop":
        ring("swish", 0.06, [14]);
        break;
      case "in": {
        const gold = e.pts === 3;
        add({ k: "sink", x: e.x, y: e.y, t0: ft, c: e.c });
        pop(e.x, e.y - 8, gold ? "×3！" : "ストン！", gold ? 2 : e.c, gold);
        sparks(e.x, e.y - 2, gold ? -1 : e.c, gold ? 18 : 9);
        ring("bell", gold ? 0.32 : 0.28, gold ? [SCALE[e.c], SCALE[e.c] + 4, SCALE[e.c] + 7] : [SCALE[e.c]], 0.06);
        if (gold && !calm()) shake = 0.25;
        if (Math.floor(e.n / 5) > fives) {
          fives = Math.floor(e.n / 5);
          hooks.live(`とどけた ${nb(e.n, "こ")}`);
        }
        break;
      }
      case "rainbow":
        pop(0, SY + 30, "にじの そり！", -1, true, true);
        sparks(w.x, SY, -1, 14);
        ring("bell", 0.2, SCALE, 0.05);
        hooks.live(`${nb(8, "こ")} つづけて とどいた。にじの そり`);
        break;
      case "five":
        owe.track = true;
        break;
      case "goal":
        owe.unlock = true;
        pop(0, SY + 30, `${GOAL}\u00a0こ！`, -1, true, true);
        sparks(w.x + 30, SY + 18, -1, 22);
        say(`${nb(GOAL, "こ")} とどいた！ すごい！`);
        break;
      case "cloud":
        if (!cloudSaid) say("くもの 下にも えんとつが あるよ");
        cloudSaid = true;
        break;
      case "star":
        ring("chip", 0.08, [19, 24], 0.09);
        break;
      case "end":
        say("おつきさまが しずんだ！");
        ring("box", 0.16, [12, 7, 4, 0], 0.09);
        break;
      case "done":
        finish();
        break;
      default: {
        // はずれ（やさしく）。はじめの 3 回は「まって・はやく」の ヒント
        lastMiss = w.t;
        pop(e.x, Math.min(e.y - 6, GROUND - 22), MISS_SAY[e.k], e.k === "cat" || e.k === "hat" ? 2 : -1);
        if (e.k === "snow" || e.k === "roof") add({ k: "puff", x: e.x, y: e.y, t0: ft, c: -1 });
        ring(e.k === "cat" ? "pluck" : "pop", 0.12, e.k === "cat" ? [19, 16] : e.k === "hat" ? [7, 12] : [e.k === "rim" ? -2 : -5]);
        if (e.hint && hintN < 3 && w.got < 6) {
          hintN++;
          say(e.hint < 0 ? "もう すこし まって おとそう" : "もう すこし はやく おとそう");
        }
      }
    }
  }
  function finish() {
    const r = getRec();
    const n = w.score;
    const newBest = n > r.best;
    saveRec({ v: 1, best: Math.max(r.best, n), total: Math.min(1e7, r.total + n), has: true });
    // まちじゅうに あかり（見えている いえに じゅんばんに。色は ド → 高いド）
    doneAt = clock();
    let k = 0;
    for (let i = w.li; i < w.lots.length && w.lots[i].x - (w.x - SX) < W + 6; i++) {
      const L = w.lots[i];
      if (L.k !== "yard" && L.lit < 0) glow.set(L.i, [doneAt + 250 + k * 110, k++ % 8]);
    }
    if (!hush && getSaved().sound) SCALE.forEach((s, j) => playNote({ n: s, kind: "bell", v: 0.14 }, undefined, undefined, 0.25 + j * 0.11));
    const res: Res = { n, best: Math.max(r.best, n), newBest, goal: n >= GOAL, fresh: n >= GOAL && !getSaved().found.present, top: w.top, words: words(n, newBest) };
    hooks.ui({ res });
    hooks.live(`おしまい。とどけた ${nb(n, "こ")}。${newBest ? "さいこう きろく！" : `さいこうは ${nb(res.best, "こ")}`}`);
    later();
    sync();
  }

  /* ── 時間（止めている あいだは 進まない） ── */
  const stopped = () => !c || gone || held || !seen || document.hidden;
  const busy = () => w.st === "play" || w.st === "over" || (doneAt >= 0 && clock() - doneAt < 3500) || fx.length > 0;
  function tick() {
    if (auto && w.st === "play" && w.cool <= 0 && aim(w)?.k === "in") drop(w);
    step(w);
    for (const e of w.ev.splice(0)) happen(e);
  }
  function kick() {
    if (raf || stopped()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(nowT: number) {
    raf = 0;
    if (stopped()) return;
    const dt = Math.min(50, Math.max(0, nowT - last)) / 1000;
    last = nowT;
    ft += dt;
    if (w.st === "play" || w.st === "over") for (acc += dt; acc >= DT; acc -= DT) tick();
    shake = Math.max(0, shake - dt);
    fx = fx.filter((f) => ft - f.t0 < (f.k === "text" ? 1.1 : f.k === "sink" ? 0.3 : 0.7));
    const v = w.st === "play" || w.st === "over" ? w.v : 0;
    for (const f of flakes) {
      f.y += f.v * dt;
      f.x -= (v * f.d + 3) * dt;
      if (f.y > H) [f.y, f.x] = [-2, rand() * (W + 40)];
      if (f.x < -2) f.x += W + 4;
    }
    if (rainOn !== w.t < w.rainbow || tipOn !== (w.st === "play" && w.got === 0 && w.t < 20)) sync();
    draw();
    if (busy()) raf = window.requestAnimationFrame(loop);
  }
  /** いまの 時まで すすめる（おした 時に ちょうど おとす。何コマ/秒でも 同じ） */
  function catchUp() {
    if (!raf) return;
    const nowT = clock();
    acc += Math.min(50, Math.max(0, nowT - last)) / 1000;
    last = nowT;
    for (; acc >= DT; acc -= DT) tick();
  }
  function hold(v: boolean) {
    if (v === held || (v && w.st !== "play")) return;
    held = v;
    // つづきを おした ＝ 見えている
    if (!v) [acc, last, seen] = [0, clock(), true];
    sync();
    if (!v) kick();
    draw();
  }
  function reset() {
    payOut();
    w = newWorld(seed0 || seedOf());
    [fx, doneAt, fives, hintN, lastMiss, shake, acc, cloudSaid] = [[], -1, 0, 0, -9, 0, 0, false];
    glow.clear();
    hooks.ui({ res: null });
  }
  function begin() {
    if (!c) near();
    if (w.st !== "ready") reset();
    start(w);
    [held, seen] = [false, true];
    for (const e of w.ev.splice(0)) happen(e);
    sync();
    kick();
  }
  function press() {
    if (w.st !== "play") return false;
    if (held) {
      hold(false);
      return true;
    }
    catchUp();
    if (drop(w)) for (const e of w.ev.splice(0)) happen(e);
    kick();
    return true;
  }
  function fit() {
    if (!c) return;
    const r = cv.getBoundingClientRect();
    if (r.width < 2) return;
    const bw = Math.round(r.width * Math.min(2, window.devicePixelRatio || 1));
    const bh = Math.round((bw * H) / W);
    if (cv.width !== bw || cv.height !== bh) [cv.width, cv.height] = [bw, bh];
    S = bw / W;
    c.imageSmoothingEnabled = false;
    makeLayers();
    draw();
  }
  function near() {
    if (c || gone) return;
    c = cv.getContext("2d");
    if (!c) return;
    sp = makeSprites();
    flakes = Array.from({ length: calm() ? 12 : 32 }, () => ({ x: rand() * W, y: rand() * H, v: calm() ? 4 + rand() * 4 : 9 + rand() * 12, d: calm() ? 0.15 : 0.3 + rand() * 0.5, s: rand() < 0.3 ? 2 : 1 }));
    ro?.observe(cv);
    fit();
  }
  const onVis = () => (document.hidden ? hold(true) : kick());
  const onBlur = () => hold(true);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);

  /** 確かめる用：のこりを まとめて すすめる（音なし） */
  function fast(until: () => boolean) {
    hush = true;
    while (!until() && (w.st === "play" || w.st === "over")) tick();
    hush = false;
    draw();
    kick();
  }
  return {
    near, begin, press, hold, fonts,
    state: () => w.st,
    visible(v: boolean) {
      seen = v;
      if (!v) hold(true);
      else kick();
    },
    again() {
      reset();
      begin();
    },
    destroy() {
      gone = true;
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
    },
    dev: DEV
      ? {
          peek: () => ({ st: w.st, t: +w.t.toFixed(3), score: w.score, got: w.got, streak: w.streak, top: w.top, miss: w.miss, drops: w.drops, x: +w.x.toFixed(1), v: +w.v.toFixed(1), cool: +w.cool.toFixed(3), seed: w.seed, held, seen, raf: raf > 0, ready: !!c, S, cost: +cost.toFixed(2), fx: fx.length, flakes: flakes.length, owe: { ...owe }, rec: getRec(), aim: aim(w)?.k ?? null }),
          start: () => (w.st === "ready" ? begin() : undefined, w.st),
          /** その 秒まで とばす（おとさない） */
          time: (s: number) => (w.st === "ready" && begin(), fast(() => w.t >= s), w.t),
          /** えんとつに 入る ときだけ じぶんで おとす */
          auto: (v = true) => ((auto = v), kick(), auto),
          /** のこりを ぜんぶ じぶんで（おわりまで すぐ） */
          run() {
            if (w.st === "ready") begin();
            auto = true;
            fast(() => false);
            auto = false;
            return w.score;
          },
          end() {
            if (w.st === "play") w.t = Math.max(w.t, RUN - DT);
            fast(() => false);
            return w.st;
          },
          drop: () => press(),
          seed(n: number) {
            seed0 = n;
            if (w.st === "ready") w = newWorld(n);
            draw();
            return n;
          },
          /** 1 まいを 描く 時間（ミリ秒）。flush で 毎回 絵に するまで 待つ */
          bench(n: number, flush = false) {
            const t0 = clock();
            for (let i = 0; i < n; i++) {
              draw();
              if (flush) c?.getImageData(0, 0, 1, 1);
            }
            return (clock() - t0) / n;
          },
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面 ───── */

export function SecretPresent() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [sr, setSr] = useState("");
  const [armedFor, setArmedFor] = useState<Res | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  const kbRef = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), live: (t) => setSr((s) => (s === t ? `${t}\u00a0` : t)) });
    gameRef.current = g;
    g.fonts.dot = (headRef.current && getComputedStyle(headRef.current).fontFamily) || "monospace";
    // 白紙の 演出が はじまったら 止める（おすと つづき）
    const off = on((e) => void (e.type === "play" && g.hold(true)));
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : window.setTimeout(g.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.4), { threshold: [0, 0.2, 0.4, 0.7] })];
    const t = typeof IntersectionObserver === "undefined" ? window.setTimeout(g.near, 0) : 0;
    window.addEventListener("pagehide", payOut);
    const w = window as unknown as Record<string, unknown>;
    if (DEV) w.__muchuPresent = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      window.clearTimeout(t);
      window.removeEventListener("pagehide", payOut);
      if (DEV) delete w.__muchuPresent;
      g.destroy();
      gameRef.current = null;
      payOut();
    };
  }, []);
  useEffect(() => {
    if (!ui.say) return;
    const t = window.setTimeout(() => setUi((u) => ({ ...u, say: "" })), 2400);
    return () => window.clearTimeout(t);
  }, [ui.say, ui.sayN]);
  // けっか：0.9 秒は おしても はじまらない（れんだで とばさない）。キーで あそんでいたら ［もういちど］へ
  useEffect(() => {
    const res = ui.res;
    if (!res) return;
    const t = window.setTimeout(() => {
      setArmedFor(res);
      if (kbRef.current) againRef.current?.focus({ preventScroll: true });
    }, 900);
    return () => window.clearTimeout(t);
  }, [ui.res]);

  const g = () => gameRef.current;
  const res = ui.res;
  const armed = !!res && armedFor === res;
  /** はじめる。箱が 画面から はみ出して いたら まん中へ */
  const go = () => {
    primeAudio();
    g()?.begin();
    const st = stageRef.current;
    st?.focus({ preventScroll: true });
    const r = st?.parentElement?.getBoundingClientRect();
    if (r && (r.top < 56 || r.bottom > window.innerHeight - 64)) st?.parentElement?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const again = () => {
    if (!armed) return;
    primeAudio();
    g()?.again();
    stageRef.current?.focus({ preventScroll: true });
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || (e.target as HTMLElement).closest("button")) return;
    primeAudio();
    if (!g()?.press()) return;
    kbRef.current = false;
    e.preventDefault();
    if (e.pointerType === "mouse") e.currentTarget.focus({ preventScroll: true });
  };
  const onUp = () => void (!audioReady() && primeAudio());
  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => void (!(e.target as HTMLElement).closest("button") && g()?.state() === "ready" && go());
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== " " && e.key !== "Enter") || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    if (e.repeat) return;
    kbRef.current = true;
    if (g()?.state() === "ready") go();
    else g()?.press();
  };

  const best = Math.max(rec.best, res?.best ?? 0);
  const lit = ui.rain ? 8 : ui.streak % 8;
  return (
    <section className="hm-sec hs-pr" aria-labelledby="hs-pr-h">
      <div className="hm-wrap">
        <h2 id="hs-pr-h" ref={headRef} className="hm-h2 px-title">
          しろの<wbr />プレゼント<wbr />くばり
        </h2>
        <p className="hm-lead">
          <span className="keep">{"夜空の そりから、"}</span>
          <span className="keep">{"えんとつに プレゼントを おとそう。"}</span>
        </p>

        <div className="hs-pr-game">
          <div className="hs-pr-box" data-st={ui.st}>
            <div className="hs-pr-hud">
              <p className="hs-pr-n">
                <small>とどけた</small>
                <b>{ui.n}</b>
                <small>こ</small>
              </p>
              <p className={ui.rain ? "hs-pr-dots is-rain" : "hs-pr-dots"} role="img" aria-label={`つづけて ${nb(ui.streak, "こ")}`}>
                {COLORS.map((col, i) => (
                  <i key={col} style={i < lit ? { background: col } : undefined} />
                ))}
              </p>
              <p className="hs-pr-best">
                <small>さいこう</small>
                <b>{best}</b>
              </p>
            </div>
            <div
              ref={stageRef} className="hs-pr-stage" tabIndex={0} role="application" aria-describedby="hs-pr-keys"
              aria-label="プレゼントくばりの 遊ぶ所。おすか、スペースキー・Enter で プレゼントを おとす"
              onPointerDown={onDown} onPointerUp={onUp} onClick={onClick} onKeyDown={onKey} onContextMenu={ui.st === "play" ? (e) => e.preventDefault() : undefined}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`夜の まちと、しろの そり（とどけた ${nb(ui.n, "こ")}）`} />
              {ui.st === "ready" && (
                <div className="hs-pr-start">
                  <p>{keepAll(["★が えんとつに", "のったら おす！"])}</p>
                  <button type="button" className="hm-btn hm-btn--main hs-pr-go" onClick={go}>
                    はじめる
                  </button>
                </div>
              )}
              {ui.tip && !ui.held && <p className="hs-pr-tip" aria-hidden="true">★が えんとつに のったら おす！</p>}
              {ui.say && !res && (
                <p key={ui.sayN} className="hs-pr-say" aria-hidden="true">
                  {ui.say}
                </p>
              )}
              {ui.held && ui.st === "play" && <p className="hs-pr-held">おすと つづき</p>}
              {res && (
                <div className={res.goal ? "hs-pr-res is-goal" : "hs-pr-res"}>
                  <p className="hs-pr-res-n">
                    とどけた <b>{res.n}</b>
                    {"\u00a0"}こ
                  </p>
                  {(res.newBest || res.fresh) && (
                    <p className="hs-pr-tags">
                      {res.newBest && <span>さいこう きろく！</span>}
                      {res.fresh && <span className="is-gold">ひみつ みつけた！</span>}
                    </p>
                  )}
                  <p className="hs-pr-words">
                    <Sprite name="shiro" size={28} />
                    <span>{res.words}</span>
                  </p>
                  <p className="hs-pr-res-sub">{keepAll([`さいこう ${nb(res.best, "こ")}`, `つづけて ${nb(res.top, "こ")}`])}</p>
                  <button ref={againRef} type="button" className="hm-btn hm-btn--main hs-pr-again" aria-disabled={!armed || undefined} onClick={again}>
                    もういちど
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="hs-pr-foot">
            <ul className="hs-pr-how" aria-label="あそびかた">
              <li>{keepAll(["★が えんとつに", "のったら おす"])}</li>
              <li>{keepAll(["プレゼントは", "前へ すすみながら おちる"])}</li>
              <li>{keepAll([`${nb(8, "こ")} つづけると`, "にじの そり"])}</li>
              <li>{keepAll(["金の まどは", `${nb(3, "こ")} ぶん`])}</li>
            </ul>
            <p className="hs-pr-rec">{keepAll(rec.has ? [`いちばん たくさん：${nb(rec.best, "こ")}`, `これまでに とどけた：${nb(rec.total, "こ")}`] : ["プレゼントくばり：未取組"])}</p>
            <SoundSwitch className="hs-pr-sound" />
            <p id="hs-pr-keys" className="hs-pr-keys">
              {keepAll(["キーボードでも あそべます", "（スペースキーか Enter で おとす）"])}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {sr}
        </p>
      </div>
    </section>
  );
}
