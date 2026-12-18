"use client";

/*
 * 白紙ピンボール（ひみつのホーム）。v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
 * 白い紙に えんぴつで かいた ピンボール台。しろを かこむ 8 色の バンパーは、当たると その色に 光って（白から それぞれの色へ）、ドレミの 音が 鳴る。
 * - 台の 左半分・右半分を おすと、そっちの フリッパー（指 2 本で 両方）。玉が はっしゃ台に あるときは、どこを おしても はっしゃ
 *   （ちょんと おすと ちょうどいい 強さ・長く おすほど 強い）。下の ボタン・キー（← → か Z と /、スペースか ↓ で はっしゃ、Esc で とめる）でも
 * - 玉は 3 こ。台に 出てから 5 秒は ボールセーブ。的「し」「ろ」「！」を ぜんぶ たおすと 3,000 点。まん中の しろは 当たると くるっと 回る
 * - 8 色 ぜんぶ 光ると、にじが 台を ながれて ドレミファソラシド（10,000 点）。うごきと 点は secret-pinball-engine.ts
 * - おしまいの けっかが 出て 0.8 秒後（それより早く 止めた・ページを 離れたら、そのとき）に、きょうのおねがい track("pinball")（おしまいまで 遊んだとき）と、
 *   8 色 ぜんぶ 光った 遊びなら ひみつ unlock("pinball")・夢中コイン addCoins(2)（コインは おしまいまで 遊んだとき。1 日 3 回まで）
 * - 記録は その端末だけ（localStorage の muchu-pinball。{ v: 1, best, plays, allLit, coinDay, coinN }）。残せない ブラウザでも 遊べる
 * - コマを 回すのは、玉や 物が うごいている あいだだけ。ほかのタブ・白紙の演出・遊ぶ所が かくれたら 止める（おすと つづき）。
 *   はじめは 絵も 作らない（章が 近づいたら 1 まい 描く）
 * - 確かめる用（手元の画面だけ）：window.__muchuPinball（peek・launch(強さ)・flip(0|1, ミリ秒)・step(秒)・put(x, y, vx, vy)・light(n)・drain）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { BALL0, BUMPERS, DRAINS, DT, FL, FLIPS, FR0, FR1, GATE, GUIDES, H, launch, newGame, OUTER, RING, SHIRO, SLINGS, step, TARGETS, W, type Ev, type Pt, type World } from "./secret-pinball-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-pinball.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const fmt = (n: number) => n.toLocaleString("ja-JP");
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
/** はっしゃの 強さ：ちょんと おしたとき・長く おしたとき（0.2 秒から、1.1 秒で いちばん強い） */
const powerOf = (sec: number) => (sec < 0.2 ? 0.72 : 0.35 + 0.65 * Math.min(1, (sec - 0.2) / 0.9));
/** 8 色 ぜんぶの 遊びの コイン・1 日の 回数 */
const [COINS, COIN_TIMES] = [2, 3];

/* ───── その端末だけの記録（localStorage の muchu-pinball） ───── */

const KEY = "muchu-pinball";
type Rec = { v: 1; best: number; plays: number; allLit: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, best: 0, plays: 0, allLit: 0, coinDay: "", coinN: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, hi = 1e9) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return { v: 1, best: num(o.best), plays: num(o.plays), allLit: num(o.allLit), coinDay: day, coinN: day ? num(o.coinN, COIN_TIMES) : 0 };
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
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 色・ドット絵 ───── */

const NAVY = "#1f2547";
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const NAMES = ["赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"];
const NOTES = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
const hex = (c: string) => parseInt(c.slice(1), 16);
const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((s, k) => s | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);
/** 台の色（紙・罫線・台の外・外の斜線・えんぴつ・ゴム・ふた・点）。くらい画面でも 紙は 明るいまま（少し おさえる） */
type Pal = Record<"paper" | "rule" | "out" | "hatch" | "pen" | "rub" | "gate" | "dot", number>;
const LIGHT: Pal = { paper: 0xffffff, rule: 0xdcebf8, out: 0xe6ecf6, hatch: 0xc9d3e6, pen: 0x3a4266, rub: 0xee82b4, gate: 0x7fd0f5, dot: 0xc3cadb };
const DARK: Pal = { paper: 0xe9edf5, rule: 0xcfdaee, out: 0x2a3454, hatch: 0x3a4670, pen: 0x2a3155, rub: 0xee82b4, gate: 0x3b8fd0, dot: 0xb0b9cf };

type Rows = readonly string[];
const turn = (rows: Rows): Rows => rows.map((_, y) => rows.map((r) => r[y]).reverse().join(""));
/** 紙の玉（くしゃくしゃ。c 紙・C 折り目・D かげ）。ころがると 90 度ずつ回る */
const BALL: Rows = ["..kkkkk..", ".kccccck.", "kcccCccck", "kcCcccCck", "kccCccDck", "kcccCcDDk", "kcCccDDDk", ".kcCDDDk.", "..kkkkk.."];
/** 遊び方の図（フリッパー・光る バンパー・8 色） */
const HOW: readonly [Rows, string][] = [
  [["......kkk....", ".....kwwwk...", ".....kwwwk...", "......kkk....", ".............", "kkkk.....kkkk", "krrrkk.kkbbbk", ".kkkkk.kkkkk."], "左右を おすと はじく"],
  [["y...kkkkk...y", "...krrrrrk...", "..krrwwrrrk..", "..krwrrrrrk..", "..krrrrrrrk..", "...krrrrrk...", "y...kkkkk...y"], "当てると 光って 鳴る"],
  [[".kkk.kkk.kkk.", "krrkkookkyyk.", ".kkk.kkk.kkk.", ".kkk.kkk.kkk.", "kggkkssk.kbbk", ".kkk.kkk.kkk.", ".kkk.kkk.....", "kppkkhhk.....", ".kkk.kkk....."], "8\u00a0色 ぜんぶ ねらおう"],
];

const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
/** 1 マス 1 ピクセルの canvas（at は そのマスの色。undefined は 透明） */
function bake(w: number, h: number, at: (x: number, y: number) => number | undefined) {
  const el = canvasOf(w, h);
  const g = el.getContext("2d");
  const img = g?.createImageData(w, h);
  if (!g || !img) return el;
  for (let i = 0; i < w * h; i++) {
    const c = at(i % w, Math.floor(i / w));
    if (c !== undefined) img.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return el;
}
const bakeRows = (rows: Rows, pal: Record<string, number>) => bake(rows[0].length, rows.length, (x, y) => pal[rows[y][x]]);

/* ───── 台の絵（紙・罫線・台の外の斜線・えんぴつの線） ───── */

const INSIDE: readonly Pt[] = [...OUTER.slice(0, -1), [160, 200], GUIDES[1][1], [118, 281], [46, 281], GUIDES[0][1]];
type Line = readonly [Pt, Pt, number];
const lines = (pts: readonly Pt[], k: number, close = false): Line[] => [...pts.slice(1).map((p, i): Line => [pts[i], p, k]), ...(close ? [[pts[pts.length - 1], pts[0], k] as const] : [])];
/** えんぴつ（0）・スリングの ゴム（1）・はっしゃの道の ふた（2） */
const LINES: readonly Line[] = [...lines(OUTER, 0), ...[...GUIDES, ...DRAINS].flatMap((g) => lines(g, 0)), ...SLINGS.flatMap((s) => [...lines(s, 0), [s[2], s[0], 1] as const]), [GATE[0], GATE[1], 2]];
/** y の高さで 形の ふちを 横切る x（小さい順） */
function xsAt(poly: readonly Pt[], y: number) {
  const xs: number[] = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [[ax, ay], [bx, by]] = [poly[j], poly[i]];
    if (ay > y !== by > y) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
  }
  return xs.sort((a, b) => a - b);
}
const inXs = (xs: readonly number[], x: number) => xs.filter((v) => v < x).length % 2 === 1;
const noise = (i: number) => {
  const s = Math.sin(i * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};
function paintTable(p: Pal) {
  const img = new ImageData(W, H);
  const set = (x: number, y: number, c: number) => x >= 0 && y >= 0 && x < W && y < H && img.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], (y * W + x) * 4);
  for (let y = 0; y < H; y++) {
    const [a, s] = [xsAt(INSIDE, y + 0.5), SLINGS.map((t) => xsAt(t, y + 0.5))];
    for (let x = 0; x < W; x++) set(x, y, inXs(a, x + 0.5) && !s.some((xs) => inXs(xs, x + 0.5)) ? (y % 12 === 6 ? p.rule : p.paper) : (x + y) % 4 === 0 ? p.hatch : p.out);
  }
  // しろを かこむ 点の 輪・はっしゃの道と 内がわの道の 矢じるし
  for (let k = 1; k < 96; k += 2) set(Math.floor(RING[0] + RING[2] * Math.cos((k * Math.PI) / 48)), Math.floor(RING[1] + RING[2] * Math.sin((k * Math.PI) / 48)), p.dot);
  for (const [cx, cy, d] of [[168, 150, -1], [168, 196, -1], [12, 150, 1], [152, 150, 1]]) for (let k = -3; k <= 3; k++) set(cx + k, cy + d * (3 - Math.abs(k)), p.dot);
  // えんぴつの 線（少し むらを つける）
  for (const [[ax, ay], [bx, by], k] of LINES) {
    const [dx, dy] = [bx - ax, by - ay];
    for (let y = Math.floor(Math.min(ay, by) - 2); y <= Math.max(ay, by) + 2; y++)
      for (let x = Math.floor(Math.min(ax, bx) - 2); x <= Math.max(ax, bx) + 2; x++) {
        const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / (dx * dx + dy * dy)));
        if (Math.hypot(x + 0.5 - ax - t * dx, y + 0.5 - ay - t * dy) >= (k === 2 ? 0.8 : 1.1)) continue;
        set(x, y, k === 1 ? p.rub : k === 2 ? p.gate : noise(x * 7 + y * 131) < 0.2 ? mix(p.pen, p.paper, 0.35) : p.pen);
      }
  }
  return img;
}

/* ───── 遊びの中身（canvas に描く） ───── */

type Phase = "idle" | "play" | "held" | "end" | "over";
type Result = { score: number; better: boolean; first: boolean; lit: number; all8: boolean; coin: boolean };
type Ui = { phase: Phase; score: number; balls: number; mask: number; ready: boolean; result: Result | null; armed: boolean; games: number };
const UI0: Ui = { phase: "idle", score: 0, balls: 3, mask: 0, ready: true, result: null, armed: false, games: 0 };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; gauge(p: number | null): void };
type Game = ReturnType<typeof createGame>;
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; rainbow?: boolean; n?: number };
type Why = "stop" | "hidden" | "away" | "show";
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "遊ぶ所が 見えなくなったので、とめました。", show: "白紙の演出が はじまったので、とめました。" };
/** 押す所（l 左・r 右・p はっしゃ） */
type Side = "l" | "r" | "p";
const maskOf = (w: World) => w.lit.reduce((m, l, i) => m | (l ? 1 << i : 0), 0);

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  /** 絵（near() で用意）。pix は 1 マス 1 ピクセルの 台（毎コマ 描いて 広げる）、bg は うごかない所 */
  let art: { c: CanvasRenderingContext2D; pix: CanvasRenderingContext2D; bg: HTMLCanvasElement; font: string } | null = null;
  let [S, gone, baked] = [1, false, ""];
  const cache = new Map<string, HTMLCanvasElement>();
  let w: World = newGame();
  let phase: Phase = "idle";
  let [held, seen] = [false, true];
  /** 押しているもの（左・右）・はっしゃの ため・止めたあと つづきに 使った おし・おしまいのあと［もういちど］を おした しるし */
  const press = { l: new Set<string>(), r: new Set<string>() };
  let charge: { src: string; t0: number } | null = null;
  const used = new Set<string>();
  let again = "";
  let fx: Fx[] = [];
  const hitAt: number[] = Array(11).fill(-1e9);
  let [band, sweepT, dropT] = [-1, -1e9, -1e9];
  /** 遊びの はじめの 記録（ベスト こうしん・はじめて を 決める） */
  let start = { best: 0, plays: 0 };
  const owe = { track: false, unlock: false, coin: false };
  let result: Result | null = null;
  let [raf, last, acc, awayT, armAt, endT, payT, armT] = [0, 0, 0, 0, 0, 0, 0, 0];

  const sync = (p: Partial<Ui>) => hooks.ui(p);
  const sprite = (key: string, make: () => HTMLCanvasElement) => cache.get(key) ?? (cache.set(key, make()).get(key) as HTMLCanvasElement);
  /** バンパー（k：0 光っていない＝白に 色の ふち・1 光った・2 当たった しゅんかん） */
  const bumperImg = (i: number, k: number) =>
    sprite(`b${i}${k}`, () => {
      const c = hex(DYES[i]);
      return bake(17, 17, (x, y) => {
        const d = Math.hypot(x + 0.5 - 8.5, y + 0.5 - 8.5);
        if (d > 8.5) return undefined;
        if (d > 7.4) return k === 2 ? 0xffffff : hex(NAVY);
        if (k === 0) return d > 5.4 ? c : d < 1.5 ? mix(c, 0xffffff, 0.5) : 0xffffff;
        if (Math.hypot(x + 0.5 - 6, y + 0.5 - 6) < 2.2) return mix(c, 0xffffff, k === 2 ? 0.85 : 0.6);
        return d > 6.2 ? mix(c, hex(NAVY), 0.22) : k === 2 ? mix(c, 0xffffff, 0.35) : c;
      });
    });
  /** しろ（はちまきの 色を かえる。-1 は 白） */
  const shiroImg = (col: number) =>
    sprite(`s${col}`, () => {
      const b = col < 0 ? 0xffffff : hex(DYES[col]);
      const rows = SPRITES.shiro.map((r, y) => [...r].map((ch, x) => (ch === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1)) ? "B" : ch === "l" && y === 5 ? "b" : ch)).join(""));
      return bakeRows(rows, { k: hex(NAVY), w: 0xffffff, l: 0xc9d3e6, B: b, b: col < 0 ? 0xc9d3e6 : mix(b, hex(NAVY), 0.3) });
    });
  const ballImg = (q: number) =>
    sprite(`o${q}`, () => {
      let rows = BALL;
      for (let i = 0; i < q; i++) rows = turn(rows);
      return bakeRows(rows, { k: hex(NAVY), c: 0xffffff, C: 0xc9d3e6, D: 0xa3abc2 });
    });
  /** フリッパー（根もとが まん中。1 度ごとに 作って とっておく。左は 赤・右は 青の すじ） */
  const flipImg = (i: number, deg: number) =>
    sprite(`f${i}${deg}`, () => {
      const [o, a] = [FL + 6, (deg * Math.PI) / 180];
      const [ux, uy, col] = [Math.cos(a), Math.sin(a), hex(DYES[i ? 5 : 0])];
      return bake(2 * o, 2 * o, (x, y) => {
        const [px, py] = [x + 0.5 - o, y + 0.5 - o];
        const t = Math.max(0, Math.min(FL, px * ux + py * uy));
        const d = Math.hypot(px - ux * t, py - uy * t);
        const r = FR0 + ((FR1 - FR0) * t) / FL + 0.4;
        return d > r ? undefined : d > r - 1.15 || (t < 2.5 && d < 1.6) ? hex(NAVY) : d < 1.1 && t > 4 ? col : 0xffffff;
      });
    });
  const targetImg = (down: boolean) => sprite(`t${down}`, () => bake(12, 8, (x, y) => (down ? (y === 4 ? 0x8a93ab : y === 5 ? 0xc9d3e6 : undefined) : x === 0 || x === 11 || y === 0 || y === 7 ? hex(NAVY) : y === 6 ? 0xc9d3e6 : 0xffffff)));

  /* ── 描く ── */

  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    S = cv.width / W;
    draw();
  }
  /** 見える大きさの 字（x・y・size は マス） */
  function text(s: string, x: number, y: number, size: number, fill: string | CanvasGradient, a = 1, edge = true) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(10, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(2, px * 0.28), strokeStyle: NAVY, fillStyle: fill, globalAlpha: a });
    const half = c.measureText(s).width / 2 + 3;
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    if (edge) c.strokeText(s, X, y * S);
    c.fillText(s, X, y * S);
    c.globalAlpha = 1;
  }
  function draw(now = clock()) {
    if (!art || S < 0.2) return;
    const { c, pix: g, bg } = art;
    if (baked !== `${mqDark.matches}`) {
      baked = `${mqDark.matches}`;
      bg.getContext("2d")?.putImageData(paintTable(mqDark.matches ? DARK : LIGHT), 0, 0);
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(bg, 0, 0);
    const blit = (el: HTMLCanvasElement, x: number, y: number) => g.drawImage(el, Math.round(x), Math.round(y));
    // ボールセーブ（落ちる所の 点線。おわりの 1.5 秒は ちかちか）
    g.fillStyle = DYES[3];
    if (w.save > w.t && (w.save - w.t > 1.5 || Math.floor(now / 160) % 2 === 0)) for (let x = 58; x < 106; x += 4) g.fillRect(x, 266, 2, 2);
    TARGETS.forEach(([x, y], i) => blit(targetImg(!w.up[i]), x, y - 4));
    BUMPERS.forEach(([x, y], i) => blit(bumperImg(i, now - hitAt[i] < 110 ? 2 : w.lit[i] ? 1 : 0), x - 8.5, y - 8.5));
    // しろ（くるっと 回る。8 色 ぜんぶのあとは はちまきが にじ色）
    g.save();
    g.translate(SHIRO[0], SHIRO[1]);
    if (!calm()) g.rotate(Math.round((w.spin * 8) / Math.PI) * (Math.PI / 8));
    g.drawImage(shiroImg(w.all8 ? Math.floor(now / 140) % 8 : band), -9, -9);
    g.restore();
    // スリングの ゴムが 光る
    g.fillStyle = "#ffffff";
    SLINGS.forEach((s, i) => {
      if (now - hitAt[8 + i] < 120) for (let k = 0; k <= 12; k++) g.fillRect(Math.round(s[2][0] + ((s[0][0] - s[2][0]) * k) / 12 + (i ? -1 : 1)), Math.round(s[2][1] + ((s[0][1] - s[2][1]) * k) / 12), 1, 2);
    });
    FLIPS.forEach((f, i) => blit(flipImg(i, Math.round((w.fa[i] * 180) / Math.PI)), f.x - FL - 6, f.y - FL - 6));
    // はっしゃ台（ばね）と 玉
    const pull = charge ? Math.round(Math.min(1, (now - charge.t0) / 1100) * 10) : 0;
    g.fillStyle = NAVY;
    for (let y = 264 + pull, k = 0; y < 279; y += 3, k++) g.fillRect(k % 2 ? 165 : 163, y, 9, 1);
    g.fillRect(162, 262 + pull, 13, 2);
    if (w.mode === "live" || w.mode === "ready") {
      const [x, y] = w.mode === "ready" ? [BALL0[0], BALL0[1] + pull] : [w.x, w.y];
      g.fillStyle = "rgba(31,37,71,0.2)";
      g.fillRect(Math.round(x - 3), Math.round(y + 3), 8, 2);
      blit(ballImg(Math.floor(w.roll / 5) % 4), x - 4.5, y - 4.5);
    }
    // きらきら（小さな 四角）
    for (const f of fx) {
      const age = (now - f.t) / 1000;
      if (f.s || age < 0 || age > 0.4 || calm()) continue;
      g.fillStyle = f.c;
      for (let k = 0, n = f.n ?? 8; k < n; k++) g.fillRect(Math.round(f.x + Math.cos((k / n) * 6.28 + f.x) * (4 + age * 46)), Math.round(f.y + Math.sin((k / n) * 6.28 + f.x) * (4 + age * 46)), 2, 2);
    }
    // にじ（8 色 ぜんぶ）：ななめの 帯が 下から 上へ。動きを へらす 設定では、ふちだけ
    const sw = (now - sweepT) / 1400;
    if (sw >= 0 && sw < 1) {
      g.globalAlpha = calm() ? 0.8 : 0.5;
      for (let k = 0; k < 8; k++) {
        g.fillStyle = DYES[k];
        if (calm()) [[k * 2, k * 2, W - k * 4, 2], [k * 2, H - k * 2 - 2, W - k * 4, 2], [k * 2, k * 2, 2, H - k * 4], [W - k * 2 - 2, k * 2, 2, H - k * 4]].forEach(([x, y, a, b]) => g.fillRect(x, y, a, b));
        else for (let y = 0; y < H; y += 2) g.fillRect(Math.round(sw * (W + H + 96) - 96 + k * 10 - (H - y)), y, 10, 2);
      }
      g.globalAlpha = 1;
    }
    c.imageSmoothingEnabled = false;
    c.drawImage(g.canvas, 0, 0, cv.width, cv.height);
    // ここからは 見える大きさの 字（的の 字・ことば）
    TARGETS.forEach(([x, y], i) => w.up[i] && text("しろ！"[i], x + 6, y + 0.5, 6.5, NAVY, 1, false));
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (now - f.t) / 1000;
      if (age > (f.s ? (f.big ? 1.6 : 0.7) : 0.4)) fx.splice(i, 1);
      else if (f.s && age >= 0) {
        let fill: string | CanvasGradient = f.c;
        if (f.rainbow) {
          fill = c.createLinearGradient(cv.width * 0.15, 0, cv.width * 0.85, 0);
          for (let k = 0; k < 8; k++) fill.addColorStop(k / 7, DYES[k]);
        }
        text(f.s, f.x, f.y - (calm() ? 0 : age * (f.big ? 6 : 16)), f.big ? 15 : 9, fill, age < (f.big ? 1.3 : 0.5) ? 1 : 0.4);
      }
    }
  }

  /* ── 時間 ── */

  const want = (i: number) => (press[i ? "r" : "l"].size > 0 ? FLIPS[i].up : FLIPS[i].rest);
  const busy = (now: number) =>
    !held && (w.mode === "live" || w.mode === "wait" || w.reset > 0 || !!charge || w.fa.some((a, i) => a !== want(i)) || w.spinV !== 0 || fx.length > 0 || now - sweepT < 1400 || now - dropT < 400 || hitAt.some((h) => now - h < 130) || phase === "end");
  function kick() {
    if (raf || !art || gone || document.hidden) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    // 遊ぶ所が 1 秒 見えなかったら とめる
    if (!held && w.mode === "live" && !seen) {
      awayT ||= now;
      if (now - awayT > 1000) hold("away");
    } else awayT = 0;
    if (!held) {
      for (acc += dt; acc >= DT; acc -= DT) {
        step(w, press.l.size > 0, press.r.size > 0);
        pump();
      }
      if (charge) hooks.gauge(Math.min(1, (now - charge.t0) / 1100));
    }
    draw(now);
    if (busy(now)) raf = window.requestAnimationFrame(loop);
  }

  /* ── できごと ── */

  const pump = () => w.ev.length > 0 && w.ev.splice(0).forEach(happen);
  const pop = (x: number, y: number, s: string, c = NAVY, big = false, rainbow = false) => fx.push({ t: clock(), x, y, s, c, big, rainbow });
  const spark = (x: number, y: number, c: string, n = 8) => fx.push({ t: clock(), x, y, c, n });
  function happen(e: Ev) {
    const now = clock();
    if (e.k === "bump") {
      const [x, y] = BUMPERS[e.i];
      [hitAt[e.i], band] = [now, e.i];
      ring("box", 0.42, [SCALE[e.i]]);
      pop(x, y - 13, e.first ? `${NOTES[e.i]}！` : NOTES[e.i], DYES[e.i]);
      if (e.first) {
        ring("bell", 0.26, [SCALE[e.i] + 12], 0, 0.05);
        spark(x, y, DYES[e.i], 10);
        const n = w.lit.filter(Boolean).length;
        sync({ mask: maskOf(w) });
        if (n < 8) hooks.say(`${NAMES[e.i]}の バンパーが 光った！ ${n} / 8`);
      }
    } else if (e.k === "sling") {
      hitAt[8 + e.s] = now;
      ring("pluck", 0.2, [-5]);
    } else if (e.k === "drop") {
      ring("chip", 0.3, [12 + e.i * 2]);
      spark(TARGETS[e.i][0] + 6, TARGETS[e.i][1], NAVY, 6);
      if (e.all) {
        dropT = now;
        ring("chip", 0.32, [12, 16, 19, 24], 0.07, 0.08);
        pop(82, 44, "しろ！", "#ffffff", true);
        hooks.say("し・ろ・！を ぜんぶ たおした！ 3,000\u00a0点");
      }
    } else if (e.k === "shiro") {
      ring("pop", 0.34, [19]);
      pop(SHIRO[0], SHIRO[1] - 14, "くるっ");
    } else if (e.k === "all8") {
      sweepT = now;
      owe.unlock = true;
      ring("bell", 0.4, SCALE, 0.1, 0.1);
      pop(82, 172, "8\u00a0色 ぜんぶ！", "#ffffff", true, true);
      hooks.say("8\u00a0色 ぜんぶ 光った！ 10,000\u00a0点");
    } else if (e.k === "launch") ring("swish", 0.3, [0]);
    else if (e.k === "save") {
      ring("chip", 0.3, [7, 12], 0.08);
      pop(82, 236, "セーブ！", DYES[3], true);
      hooks.say("ボールセーブ！ もう一回 はっしゃ できるよ。");
    } else if (e.k === "drain") {
      ring("pluck", 0.3, [4, 0, -5], 0.12);
      if (w.balls > 0) {
        pop(82, 236, `のこり ${nb(w.balls, "こ")}`, "#ffffff", true);
        hooks.say(`玉が おちた。のこり ${nb(w.balls, "こ")}。`);
      }
    } else if (e.k === "ready") ring("chip", 0.2, [0, 7], 0.07);
    else if (e.k === "up") ring("chip", 0.18, [7, 12], 0.05);
    else if (e.k === "nudge") pop(w.x, w.y - 10, "えいっ");
    else if (e.k === "over") return over();
    sync(e.k === "ready" || e.k === "save" || e.k === "back" || e.k === "drain" || e.k === "launch" ? { ready: w.mode === "ready", balls: w.balls, score: w.score } : { score: w.score });
  }

  /* ── はじめる・おわる・とめる ── */

  /** 記録に入れる（いちばん いい点だけ。おしまいのときは 回数・8 色・コインも） */
  function commit(end: boolean) {
    const rec = getRec();
    const day = todayKey();
    const got = rec.coinDay === day ? rec.coinN : 0;
    owe.coin = end && w.all8 && got < COIN_TIMES;
    const next: Rec = { ...rec, best: Math.max(rec.best, w.score), ...(end ? { plays: rec.plays + 1, allLit: rec.allLit + (w.all8 ? 1 : 0) } : {}), ...(owe.coin ? { coinDay: day, coinN: got + 1 } : {}) };
    if (JSON.stringify(next) !== JSON.stringify(rec)) saveRec(next);
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("pinball");
    if (owe.unlock) unlock("pinball");
    if (owe.coin) addCoins(COINS);
    owe.track = owe.unlock = owe.coin = false;
  }
  function over() {
    phase = "end";
    commit(true);
    owe.track = true;
    result = { score: w.score, better: start.best > 0 && w.score > start.best, first: start.plays === 0, lit: w.lit.filter(Boolean).length, all8: w.all8, coin: owe.coin };
    ring("box", 0.34, [12, 7, 4, 0], 0.14, 0.3);
    release();
    sync({ phase, score: w.score, balls: 0, ready: false });
    hooks.say("さいごの 玉が おちた。おしまい！");
    endT = window.setTimeout(() => {
      const r = result;
      if (!r || gone) return;
      phase = "over";
      armAt = clock() + 600;
      sync({ phase, result: r, armed: false });
      hooks.say(`おしまい。${nb(fmt(r.score), "点")}。${r.better ? "ベスト こうしん！" : r.first ? "はじめての きろく。" : `ベストは ${nb(fmt(getRec().best), "点")}。`}光った 色は ${r.lit} / 8。${r.coin ? `夢中コイン ${nb(COINS, "まい")}。` : ""}［もういちど］で また 遊べます。`);
      if (r.better || r.all8) ring("chip", 0.3, [0, 4, 7, 12, 16], 0.08);
      payT = window.setTimeout(payOut, 800);
      armT = window.setTimeout(() => phase === "over" && sync({ armed: true }), 600);
    }, calm() ? 300 : 700);
    kick();
  }
  function begin() {
    const rec = getRec();
    [phase, start] = ["play", { best: rec.best, plays: rec.plays }];
    sync({ phase, games: 1 });
  }
  function restart() {
    payOut();
    [endT, armT].forEach(window.clearTimeout);
    w = newGame();
    [phase, held, result, band, fx] = ["idle", false, null, -1, []];
    sync(UI0);
    hooks.say("あたらしい 玉を よういしたよ。おすと はっしゃ！");
    draw();
  }
  function release() {
    press.l.clear();
    press.r.clear();
    charge = null;
    hooks.gauge(null);
  }
  function hold(why: Why) {
    release();
    if (held || w.mode !== "live" || phase !== "play") return false;
    held = true;
    commit(false);
    payOut();
    sync({ phase: "held" });
    hooks.say(`${HOLD[why]} おすと つづきから。`);
    draw();
    return true;
  }
  function near() {
    if (art || gone) return;
    const [c, pix] = [cv.getContext("2d"), canvasOf(W, H).getContext("2d")];
    if (!c || !pix) return;
    art = { c, pix, bg: canvasOf(W, H), font: getComputedStyle(cv).fontFamily || "sans-serif" };
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "しろ！ドレミファソラシ8色ぜんぶセーブのこりこくるっえいっ0123456789").then(() => draw(), () => {});
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? hold("hidden") : kick());
  const onBlur = () => hold("hidden") || release();
  const leave = () => (commit(false), payOut());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    hold,
    visible(v: boolean) {
      seen = v;
      if (v) kick();
    },
    /** 押した（src：指・キー・ボタンの しるし。on：どこを。stage：台の上か） */
    press(src: string, on: Side, stage: boolean) {
      if (gone) return;
      near();
      if (held) {
        held = false;
        used.add(src);
        sync({ phase: "play" });
        hooks.say("つづきから。");
        return kick();
      }
      if (phase === "end" || phase === "over") return void (on === "p" && (again = src));
      if (w.mode === "ready" && (on === "p" || stage)) {
        charge ??= { src, t0: clock() };
        return kick();
      }
      if (on === "p") return;
      if (press[on].size === 0) ring("pop", 0.1, [-12]);
      press[on].add(src);
      kick();
    },
    /** はなした（cancel：ページが うごいた など。はっしゃ しない） */
    release(src: string, cancel = false) {
      if (used.delete(src)) return;
      press.l.delete(src);
      press.r.delete(src);
      if (again === src) {
        again = "";
        if (phase === "over" && !cancel && clock() >= armAt) restart();
        return;
      }
      if (charge?.src !== src) return kick();
      const sec = (clock() - charge.t0) / 1000;
      charge = null;
      hooks.gauge(null);
      if (!cancel && launch(w, powerOf(sec))) {
        if (phase === "idle") begin();
        hooks.say(`はっしゃ！ 強さ ${Math.round(powerOf(sec) * 100)}。`);
        pump();
      }
      kick();
    },
    destroy() {
      [gone, art] = [(leave(), true), null];
      [endT, armT].forEach(window.clearTimeout);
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
          peek: () => ({ phase, mode: w.mode, x: w.x, y: w.y, vx: w.vx, vy: w.vy, t: w.t, score: w.score, balls: w.balls, lit: w.lit.filter(Boolean).length, all8: w.all8, up: [...w.up], save: Math.max(0, w.save - w.t), held, seen, raf: raf > 0, ready: !!art, S, fx: fx.length, owe: { ...owe }, rec: getRec(), fa: [...w.fa], press: [press.l.size, press.r.size], charge: !!charge }),
          launch: (p: number) => (launch(w, p) && phase === "idle" && begin(), pump(), kick(), w.mode),
          flip(i: number, ms: number) {
            press[i ? "r" : "l"].add("dev");
            kick();
            window.setTimeout(() => (press[i ? "r" : "l"].delete("dev"), kick()), ms);
          },
          step: (sec: number) => (Array.from({ length: Math.round(sec / DT) }, () => (step(w, press.l.size > 0, press.r.size > 0), pump())), draw(), w.mode),
          put: (x: number, y: number, vx = 0, vy = 0) => (Object.assign(w, { x, y, vx, vy, mode: "live", inField: true }), phase === "idle" && begin(), sync({ ready: false }), kick()),
          light: (n: number) => ((w.lit = w.lit.map((_, i) => i < n)), sync({ mask: maskOf(w) }), draw()),
          drain: () => (Object.assign(w, { x: 82, y: H + 9, vx: 0, vy: 50, save: 0, saved: true, inField: true }), kick()),
        }
      : null,
  };
}

/* ───── 画面 ───── */

const KEYS: Record<string, Side | undefined> = { ArrowLeft: "l", z: "l", Z: "l", ArrowRight: "r", "/": "r", " ": "p", Spacebar: "p", ArrowDown: "p", Enter: "p" };
const sideOf = (el: HTMLElement | null) => (el?.dataset.pb as Side | undefined) ?? null;

export function SecretPinball() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  const lastIn = useRef(-1e9);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((s) => (s === t ? `${t} ` : t)),
      gauge(p) {
        goRef.current?.classList.toggle("is-charge", p !== null);
        goRef.current?.style.setProperty("--p", String(p ?? 0));
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold("show")));
    // 章が近づいたら（手があいたときに）描く・遊ぶ所が かくれたら止める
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
    if (DEV) wnd.__muchuPinball = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuPinball;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // はじめて はっしゃした：箱の下が 下のタブに かくれていたら、上の帯に かからない所まで 下へ
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.games && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.games]);

  /** 指・マウスで 押した（ボタンは data-pb の l・r・p。台は 押した所の 左右） */
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    lastIn.current = clock();
    const el = e.currentTarget;
    const on = sideOf(el);
    const r = el.getBoundingClientRect();
    if (!on && document.activeElement !== el) el.focus({ preventScroll: true });
    g.press(`${e.pointerId}:${on ?? "s"}`, on ?? (e.clientX < r.left + r.width / 2 ? "l" : "r"), !on);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
  };
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    // スマホは、指をはなしたときにしか音の用意ができない
    if (!audioReady()) primeAudio();
    lastIn.current = clock();
    gameRef.current?.release(`${e.pointerId}:${sideOf(e.currentTarget) ?? "s"}`, e.type === "pointercancel");
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const isDown = e.type === "keydown";
    if (e.key === "Escape") return void (isDown && g.hold("stop") && e.preventDefault());
    // ボタンの上の スペース・Enter は、その ボタン
    const btn = sideOf((e.target as HTMLElement).closest<HTMLElement>("[data-pb]"));
    const k = btn && (e.key === " " || e.key === "Enter") ? btn : KEYS[e.key];
    if (!k) return;
    e.preventDefault();
    lastIn.current = clock();
    if (!isDown) return g.release(`k${e.key}:${k}`);
    if (e.repeat) return;
    primeAudio();
    g.press(`k${e.key}:${k}`, k, false);
  };
  // 読み上げの道具で ボタンを 押した（指・マウス・キーは もう 押している）
  const click = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    const on = sideOf(e.currentTarget);
    if (!g || !on || e.detail !== 0 || clock() - lastIn.current < 700) return;
    primeAudio();
    g.press(`a:${on}`, on, false);
    window.setTimeout(() => gameRef.current?.release(`a:${on}`), on === "p" ? 20 : 160);
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const r = ui.result;
  const best = Math.max(rec.best, ui.score);
  const lit = DYES.filter((_, i) => ui.mask & (1 << i)).length;
  const live = ui.phase === "play" || ui.phase === "held" || ui.phase === "end";

  return (
    <section className="hm-sec hs-pb" aria-labelledby="hs-pb-h">
      <div className="hm-wrap">
        <h2 id="hs-pb-h" className="hm-h2 px-title">
          白紙<wbr />ピンボール
        </h2>
        <p className="hm-lead">
          <span className="keep">{"紙の 玉を はじいて、"}</span>
          <span className="keep">{"8\u00a0色の バンパーを"}</span>{" "}
          <span className="keep">{"ぜんぶ 光らせよう。"}</span>
        </p>

        <div className="hs-pb-game">
          <div ref={boxRef} className={`hs-pb-box${live ? " is-live" : ""}`} onKeyDown={key} onKeyUp={key}>
            <div className="hs-pb-hud">
              <p className="hs-pb-score">
                <b>{fmt(ui.score)}</b>
                {"\u00a0点"}
                <small>{best > 0 ? `ベスト ${fmt(best)}` : "ベスト －"}</small>
              </p>
              <p className="hs-pb-dots" role="img" aria-label={`光った 色 ${lit} / 8`}>
                {DYES.map((c, i) => <i key={c} className={ui.mask & (1 << i) ? "is-on" : undefined} style={{ "--c": c } as CSSProperties} />)}
              </p>
              <p className="hs-pb-balls" role="img" aria-label={`のこりの 玉 ${nb(ui.balls, "こ")}`}>
                {[0, 1, 2].map((i) => <i key={i} className={i < ui.balls ? "is-on" : undefined} />)}
              </p>
            </div>
            <div
              ref={stageRef} className="hs-pb-stage" tabIndex={0} role="application" aria-describedby="hs-pb-keys"
              aria-label="白紙ピンボールの 台（左半分を おすと 左の フリッパー、右半分を おすと 右の フリッパー。玉が はっしゃ台に あるときは、おすと はっしゃ）"
              onPointerDown={down} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={noMenu}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`ピンボールの 絵。光った バンパー ${lit} / 8。のこりの 玉 ${nb(ui.balls, "こ")}`} />
              {(ui.phase === "held" || (ui.ready && (ui.phase === "idle" || ui.phase === "play"))) && <span className="hs-pb-tip" aria-hidden="true">{ui.phase === "held" ? "おすと つづき" : "おすと はっしゃ！"}</span>}
              {r && (
                <div className="hs-pb-card" role="group" aria-label="けっか">
                  <p className="hs-pb-card-t px-title">おしまい！</p>
                  <p className="hs-pb-big"><b>{fmt(r.score)}</b>{"\u00a0点"}</p>
                  <p className="hs-pb-tags">
                    {r.better ? <em>ベスト こうしん！</em> : r.first ? <em>はじめての きろく</em> : <span className="keep">{`ベスト ${nb(fmt(best), "点")}`}</span>}
                    {r.all8 ? <em className="is-rb">{"8\u00a0色 ぜんぶ！"}</em> : <span className="keep">{`光った 色 ${r.lit} / 8`}</span>}
                    {r.coin && <em className="is-gold">{`コイン +${COINS}`}</em>}
                  </p>
                </div>
              )}
            </div>
            <div className="hs-pb-btns">
              <button type="button" className="hs-pb-fl" aria-label="左の フリッパー" data-pb="l" onPointerDown={down} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onClick={click} onContextMenu={noMenu}>
                <span aria-hidden="true">◀</span>ひだり
              </button>
              <button ref={goRef} type="button" className="hs-pb-go" aria-disabled={(ui.phase !== "held" && ui.phase !== "over" && !ui.ready) || (ui.phase === "over" && !ui.armed) || undefined} data-pb="p" onPointerDown={down} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onClick={click} onContextMenu={noMenu}>
                {ui.phase === "held" ? "つづける" : ui.phase === "over" ? "もういちど" : "はっしゃ"}
              </button>
              <button type="button" className="hs-pb-fl is-r" aria-label="右の フリッパー" data-pb="r" onPointerDown={down} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onClick={click} onContextMenu={noMenu}>
                みぎ<span aria-hidden="true">▶</span>
              </button>
            </div>
          </div>

          <div className="hs-pb-side">
            <ol className="hs-pb-how" aria-label="あそびかた">
              {HOW.map(([rows, t]) => (
                <li key={t}><Pixels rows={rows} size={rows[0].length * 3} /><span>{t}</span></li>
              ))}
            </ol>
            <p className="hs-pb-rec">
              {(rec.plays || rec.best ? [`ベスト ${nb(fmt(rec.best), "点")}`, `あそんだ ${nb(rec.plays, "回")}`, `8\u00a0色 ぜんぶ ${nb(rec.allLit, "回")}`] : ["ベスト：未プレイ"]).map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
            <SoundSwitch />
            <p id="hs-pb-keys" className="hs-pb-keys">
              {["キーボードでも あそべます", "（← → か Z と / で はじく、", "スペースか ↓ で はっしゃ、", "Esc で とめる）"].map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
