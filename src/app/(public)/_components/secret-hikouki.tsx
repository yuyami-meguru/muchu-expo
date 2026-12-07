"use client";

/*
 * とべ！紙ひこうき（ひみつのホーム）。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * 白紙で 折った 紙ひこうきを、しろが つくえの 上から なげる。えんぴつで かいた つくえ → きょうしつ → まどの そと → まちの 空 → 雲の 上 を 横に すすむ。
 * - なげる：ひこうきの あたりを おして、うしろへ ひっぱって はなす（向きと 強さ。点線が 出る。前へ はらっても とぶ）。［なげる］・Enter・スペースは ちょうどいい なげかた
 * - とんでいる あいだ：遊ぶ所の どこでも（［おすと 上へ］・スペース・↑ でも）おしている あいだ 機首が 上がる（ゆっくり・上へ）。はなすと 少し 下むき（はやく）。
 *   おそく なりすぎると 失速（ふらっ）。オレンジの 矢じるしは 上昇気流（おして ゆっくり とぶと 長く いられて 高く 上がる）、水色の すじは おいかぜ
 * - 8 色の わ（赤 → ピンク）を くぐると、ひこうきに その色の すじが ついて、ドレミの 音。1 回で 8 色 ぜんぶ くぐると ひみつ「そらの さんぽ」
 * - ついたら けっかの 札（きょり・わ・ベスト・とんだ 道の 小さな 絵）。うごきと コースは secret-hikouki-engine.ts
 * - 札が 出て 0.8 秒後（それより早く ページを 離れた・止めたら、そのとき）に、きょうのおねがい track("hikouki")（ついたとき）・
 *   8 色 ぜんぶなら ひみつ unlock("hikouki")・ベストが 100 m の 線を はじめて こえるごとに 夢中コイン addCoins(1)（1 日 5 まいまで）
 * - 記録は その端末だけ（localStorage の muchu-hikouki。{ v: 1, best, flights, all8, most, got, paid, coinDay, coinN, color }）。残せない ブラウザでも 遊べる
 * - コマを 回すのは、とんでいる・うごいている あいだだけ。ほかのタブ・白紙の演出・遊ぶ所が かくれたら 止める（おすと つづき）。はじめは 絵も 作らない
 * - 確かめる用（手元の画面だけ）：window.__muchuHikouki（peek・toss(向き, 強さ)・press(ミリ秒)・step(秒)・put(x, y, vx, vy)・rings(ビット)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { ANG0, ANG1, bumpY, BUMPS, CEIL, DT, GOOD, groundAt, gustNow, GUSTS, LIFTS, newFlight, preview, RINGS, step, toss, WIN, type Ev, type Flight } from "./secret-hikouki-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-hikouki.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const meters = (x: number) => Math.max(0, Math.floor(x));
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
/** 100 m の 線ごとに コイン 1 まい（1 日 5 まいまで） */
const [STEP_M, COIN_DAY] = [100, 5];

/* ───── その端末だけの記録（localStorage の muchu-hikouki） ───── */

const KEY = "muchu-hikouki";
/** best：いちばん 遠く（m）・flights：とばした 回数・all8：8 色 ぜんぶの 回数・most：1 回で くぐった いちばん 多い わ・got：くぐった ことの ある 色（ビット）・paid：コインを わたした 100 m の 線の 数・color：ひこうきの 色（-1 は 白） */
type Rec = { v: 1; best: number; flights: number; all8: number; most: number; got: number; paid: number; coinDay: string; coinN: number; color: number };
const NO_REC: Rec = { v: 1, best: 0, flights: 0, all8: 0, most: 0, got: 0, paid: 0, coinDay: "", coinN: 0, color: -1 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, hi = 1e6) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    const [best, got] = [num(o.best, 99_999), num(o.got, 255)];
    const color = typeof o.color === "number" && Number.isInteger(o.color) && o.color >= 0 && o.color < 8 && got & (1 << o.color) ? o.color : -1;
    return { v: 1, best, flights: num(o.flights), all8: num(o.all8), most: num(o.most, 8), got, paid: Math.min(num(o.paid, 999), Math.floor(best / STEP_M)), coinDay: day, coinN: day ? num(o.coinN, COIN_DAY) : 0, color };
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

/* ───── 色・ドット絵 ───── */

const NAVY = "#1f2547";
const INK = 0x1f2547;
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const NAMES = ["赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"];
const NOTES = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
const PLACES = ["つくえ", "きょうしつ", "まどの そと", "まちの 空", "雲の 上"];
const hex = (c: string) => parseInt(c.slice(1), 16);
/** 小さな 絵の 大きさ：横 200・たて 150 マス、1 m は 8 マス（見えるのは 25 m × 19 m） */
const [VW, VH, P] = [200, 150, 8];
/** 時間の はやさ（1 秒で 1.15 秒ぶん すすむ。うごきの 決まりは そのまま） */
const TIME = 1.15;
/** 紙（くらい画面でも 紙は 明るいまま 少し おさえる）・罫線・教室の かべ・校舎・ななめ線・床・すな・道・草・山 */
type Pal = Record<"paper" | "rule" | "wall" | "bldg" | "hatch" | "wood" | "sand" | "road" | "grass" | "hill", string>;
const LIGHT: Pal = { paper: "#ffffff", rule: "#dcebf8", wall: "#fbf6ea", bldg: "#e8ecf4", hatch: "#cdd5e5", wood: "#efd9ad", sand: "#f4ead0", road: "#e3e7ee", grass: "#d3efd5", hill: "#dbe8d3" };
const DARK: Pal = { paper: "#e9edf5", rule: "#cfdaee", wall: "#ece6d8", bldg: "#d9dfea", hatch: "#bcc6da", wood: "#e2c995", sand: "#e7dcc0", road: "#d3d8e2", grass: "#c3e2c6", hill: "#cbdac3" };
/** 町の たてもの（左・右・屋根の 色・まどが あるか） */
const HOUSES: readonly [number, number, string, boolean][] = [[222, 234, "#e2453c", false], [262, 280, "#3b5cc4", true], [330, 348, "#8e7cf0", true], [372, 388, "#7fd0f5", true], [452, 464, "#5fbe85", false], [474, 486, "#f39a2b", false]];
/** 雲（まん中 x, y・大きさ） */
const CLOUDS: readonly [number, number, number][] = [[60, 34, 0.6], [170, 40, 0.7], [250, 50, 0.8], [360, 58, 0.7], [420, 70, 0.9], [470, 30, 1], [530, 36, 1.4], [562, 79, 1.2], [612, 38, 1], [668, 33, 1.5], [742, 46, 1.1], [800, 40, 1.3], [880, 52, 1], [960, 48, 1.4], [1060, 58, 1.2], [1150, 66, 1]];
const BIRD = [["k.....k", ".k...k.", "..k.k..", "...k..."], [".......", "kk...kk", "..kkk..", "...k..."]];
/** 遊び方の図（ひっぱって なげる・おすと 上へ・わを くぐる） */
const HOW: readonly [readonly string[], string][] = [
  [SPRITES.plane, "ひっぱって なげる"],
  [["......k......", ".....kok.....", "....koook....", "...koooook...", "..kkkoookkk..", "....koook....", "....koook....", "....kkkkk...."], "おすと 上へ"],
  [[".r....y....b.", "r.r..y.y..b.b", "rkrkkykykkbkb", "r.r..y.y..b.b", ".r....y....b."], "8\u00a0色の わを くぐる"],
];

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
/** まるを かさねた 形（雲・木・ふうせん）。[x, y, 半径] は マス */
const blobs = (w: number, h: number, cs: readonly (readonly [number, number, number])[], fill: (x: number, y: number) => number) =>
  bake(w, h, (x, y) => (cs.some(([cx, cy, r]) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < r * r) ? fill(x, y) : undefined), INK);

/* ───── 遊びの中身（canvas に描く） ───── */

type Phase = "idle" | "aim" | "fly" | "held" | "end" | "over";
type Result = { dist: number; mask: number; better: boolean; first: boolean; coins: number; path: number[] };
type Ui = { phase: Phase; mask: number; result: Result | null; armed: boolean; go: number };
const UI0: Ui = { phase: "idle", mask: 0, result: null, armed: false, go: 0 };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; dist(t: string): void };
type Game = ReturnType<typeof createGame>;
type Pop = { t: number; x: number; y: number; s: string; c: string; big?: boolean; rb?: boolean; top?: boolean };
type Why = "stop" | "hidden" | "away" | "show";
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "遊ぶ所が 見えなくなったので、とめました。", show: "白紙の演出が はじまったので、とめました。" };
const count = (mask: number) => DYES.filter((_, i) => mask & (1 << i)).length;

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: { c: CanvasRenderingContext2D; g: CanvasRenderingContext2D; font: string; hatch: CanvasPattern | null } | null = null;
  let [S, gone, held, seen, passed] = [1, false, false, true, false];
  const cache = new Map<string, HTMLCanvasElement>();
  const sprite = (key: string, make: () => HTMLCanvasElement) => cache.get(key) ?? (cache.set(key, make()).get(key) as HTMLCanvasElement);
  let f: Flight = newFlight();
  let phase: Phase = "idle";
  /** 押しているもの（指・キー）・止めたあと つづきに 使った おし・ねらい（ひっぱり）・カメラ（左下 m）・とんだ あと（点線） */
  const press = new Set<string>();
  const used = new Set<string>();
  let aim: { src: string; x: number; y: number; w: number; ang: number; pow: number } | null = null;
  const cam = { x: -2.5, y: 2.8 };
  let trail: number[] = [];
  let pops: Pop[] = [];
  let [raf, last, acc, awayT, endT, payT, armT, armAt, distT, color, cool] = [0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -1e9];
  let start = { best: 0, flights: 0 };
  const owe = { track: false, unlock: false, coins: 0 };
  let result: Result | null = null;
  const sync = (p: Partial<Ui>) => hooks.ui(p);

  /* ── 絵（ひこうき・わ・しろ・木・雲…） ── */

  /** ひこうき（deg：機首の 向き。mask：くぐった わの すじ。k：おなかの 色） */
  const planeImg = (deg: number, mask: number, k: number) =>
    sprite(`p${deg}:${mask}:${k}`, () => {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      return bake(29, 29, (x, y) => {
        const [dx, dy] = [x - 14, 14 - y];
        const [u, v] = [dx * c + dy * s, -dx * s + dy * c];
        if (u > 11.5 || u < -10.5) return undefined;
        if (v >= -0.5 && v <= (11.5 - u) * 0.28) {
          const i = Math.floor((u + 9) / 1.9);
          return i >= 0 && i < 8 && mask & (1 << i) ? hex(DYES[i]) : v < 0.6 ? 0xc9d3e6 : 0xffffff;
        }
        return v < -0.5 && v >= -(11.5 - u) * 0.21 && u > -8 ? k : undefined;
      }, INK);
    });
  /** わ（i 色。half 0 うしろ・1 まえ。lit くぐった＝内がわが 白く 光る） */
  const ringImg = (i: number, half: number, lit: boolean) =>
    sprite(`r${i}${half}${lit}`, () => {
      const [rx, ry] = [5, RINGS[i].r * P];
      const [w, h] = [rx * 2 + 5, Math.ceil(ry) * 2 + 5];
      return bake(w, h, (x, y) => {
        const [px, py] = [x + 0.5 - w / 2, y + 0.5 - h / 2];
        const d = Math.hypot(px / rx, py / ry);
        if ((half ? px < 0 : px >= 0) || d > 1 || d <= 1 - 2.4 / rx) return undefined;
        return lit && d < 1 - 1.2 / rx ? 0xffffff : hex(DYES[i]);
      }, INK);
    });
  const shiroImg = () => sprite("shiro", () => bake(18, 18, (x, y) => ({ k: INK, w: 0xffffff, l: 0xc9d3e6 })[SPRITES.shiro[y]?.[x] ?? "."]));
  const treeImg = () => sprite("tree", () => blobs(58, 58, [[29, 31, 25], [17, 22, 13], [41, 21, 14], [29, 13, 12]], (x, y) => ((x * 7 + y * 3) % 13 === 0 ? 0x2f8f57 : y > 40 ? 0x4fae74 : 0x5fbe85)));
  const balloonImg = () => sprite("ball", () => blobs(21, 21, [[10.5, 10.5, 9.5]], (x, y) => (Math.hypot(x - 7, y - 7) < 3 ? 0xf6b3ad : 0xe2453c)));
  const cloudImg = (k: number) =>
    sprite(`c${k}`, () => {
      const z = CLOUDS[k][2];
      const cs = ([[18, 22, 12], [34, 14, 14], [52, 20, 12], [66, 25, 9], [10, 27, 8]] as const).map(([x, y, r]) => [x * z, y * z, r * z] as const);
      return blobs(Math.ceil(78 * z), Math.ceil(38 * z), cs, (_, y) => (y > 29 * z ? 0xdde9f7 : 0xffffff));
    });
  const birdImg = (k: number) => sprite(`b${k}`, () => bake(7, 4, (x, y) => (BIRD[k][y][x] === "k" ? INK : undefined)));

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
  function text(s: string, x: number, y: number, size: number, fill: string | CanvasGradient, a = 1) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(11, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(2, px * 0.26), strokeStyle: NAVY, fillStyle: fill, globalAlpha: a });
    const half = c.measureText(s).width / 2 + 3;
    const X = Math.min(cv.width - half, Math.max(half, x));
    c.strokeText(s, X, y);
    c.fillText(s, X, y);
    c.globalAlpha = 1;
  }
  function draw(now = clock()) {
    if (!art || S < 0.2) return;
    const { c, g, hatch } = art;
    const pal = mqDark.matches ? DARK : LIGHT;
    const [camX, camY] = [cam.x * P, cam.y * P];
    const [ix, iy, W1, H1] = [Math.floor(camX), Math.floor(camY), VW + 1, VH + 1];
    /** 世界（m）→ 小さな 絵の マス */
    const bx = (x: number) => Math.round(x * P) - ix;
    const by = (y: number) => iy + H1 - Math.round(y * P);
    const rect = (x: number, y: number, w: number, h: number, col: string | CanvasPattern) => ((g.fillStyle = col), g.fillRect(x, y, w, h));
    const blit = (el: HTMLCanvasElement, x: number, y: number) => g.drawImage(el, bx(x) - (el.width >> 1), by(y) - (el.height >> 1));
    const [t, right] = [f.t, cam.x + VW / P];
    // 紙・遠くの 山なみ（点線。ゆっくり うごく）・罫線（世界と いっしょに うごく）
    rect(0, 0, W1, H1, pal.paper);
    if (right > WIN)
      for (let x = Math.max(0, bx(WIN)) & ~1; x < W1; x += 2) {
        const xf = (ix * 0.4 + x) / P;
        rect(x, Math.round(H1 - (7 + 2.5 * Math.sin(xf * 0.13) + 1.2 * Math.sin(xf * 0.41 + 1)) * P + camY * 0.5), 1, 1, pal.hatch);
      }
    for (let y = Math.ceil(iy / 10) * 10; y < iy + H1; y += 10) rect(0, iy + H1 - y, W1, 1, pal.rule);
    // 上昇気流（うっすら 黄色の 柱と、上へ うごく オレンジの 矢じるし）・おいかぜ（水色の すじ）・雲
    for (const l of LIFTS) {
      if (bx(l.x1) < 0 || bx(l.x0) > W1) continue;
      const g0 = groundAt((l.x0 + l.x1) / 2);
      const span = l.top - g0;
      g.globalAlpha = 0.18;
      rect(bx(l.x0), by(l.top), bx(l.x1) - bx(l.x0), by(g0) - by(l.top), DYES[2]);
      g.globalAlpha = 0.9;
      for (let k = 0; k < Math.floor((l.x1 - l.x0) / 6); k++)
        for (let j = 0, n = Math.ceil(span / 5); j < n; j++) {
          const [x, y] = [bx(l.x0 + 3 + k * 6 + (j % 2) * 2.5), by(g0 + (((j / n) * span + (calm() ? 0 : t * 3.2 + k * 1.7)) % span))];
          if (y > -4 && y < H1 && x > -4 && x < W1 + 4) for (let d = -3; d <= 3; d++) rect(x + d, y + Math.abs(d), 1, 2, DYES[1]);
        }
      g.globalAlpha = 1;
    }
    GUSTS.forEach((u, i) => {
      if (bx(u.x1) < 0 || bx(u.x0) > W1) return;
      g.globalAlpha = 0.35 + 0.5 * gustNow(t, i);
      for (let k = 0; k < (u.x1 - u.x0) / 6; k++) {
        const x = u.x0 + ((k * 37.3 + (calm() ? 0 : t * u.w * 2.2)) % (u.x1 - u.x0));
        if (bx(x) > -8 && bx(x) < W1) rect(bx(x), by(u.y0 + 2 + ((k * 7.7) % (u.y1 - u.y0 - 4))), 7, 1, DYES[4]);
      }
      g.globalAlpha = 1;
    });
    CLOUDS.forEach(([x, y], k) => bx(x) > -100 && bx(x) < W1 + 100 && blit(cloudImg(k), x, y));
    // 校舎と 教室（まどの 左）：天井の 上（ななめ線と 上の 階の まど）・かべ・黒板・時計・電灯・まど（床と その下は 地面と して 描く）
    if (cam.x < WIN + 2) {
      const r = Math.min(W1, bx(WIN));
      rect(0, by(26), r, by(CEIL) - by(26), pal.bldg);
      rect(0, by(CEIL), r, by(6) - by(CEIL), pal.wall);
      if (hatch) {
        hatch.setTransform?.(new DOMMatrix([1, 0, 0, 1, -ix, iy]));
        rect(0, by(26), r, by(CEIL) - by(26), hatch);
      }
      for (const y of [26, CEIL]) rect(0, by(y), r, 1, NAVY);
      // 上の 教室の まど
      for (let x = -10; x < WIN - 4; x += 7) {
        rect(bx(x), by(21.4), 3 * P, 2.2 * P, "#dff2fb");
        rect(bx(x) + 12, by(21.4), 1, 2.2 * P, NAVY);
      }
      rect(bx(1), by(15.2), bx(13) - bx(1), by(11) - by(15.2), "#2f6b4f");
      for (const [x, y, w] of [[2, 14, 4], [7, 13.2, 3], [3, 12.3, 6]]) rect(bx(x), by(y), w * P, 1, "#e8f0ea");
      rect(bx(16), by(16.4), 7, 7, NAVY);
      rect(bx(16) + 1, by(16.4) + 1, 5, 5, "#ffffff");
      rect(bx(16) + 3, by(16.4) + 2, 1, 2, NAVY);
      rect(bx(WIN - 1.5), by(CEIL), bx(WIN) - bx(WIN - 1.5), by(7) - by(CEIL), "#dff2fb");
      rect(bx(WIN - 1.5), by(CEIL), 1, by(7) - by(CEIL), NAVY);
      rect(bx(WIN), by(26), 1, by(CEIL) - by(26) + 1, NAVY);
      const lamp = BUMPS[0];
      rect(bx(lamp.x), by(CEIL), 1, by(lamp.y + 0.6) - by(CEIL), NAVY);
      rect(bx(lamp.x) - 7, by(lamp.y + 0.6), 15, 4, NAVY);
      rect(bx(lamp.x) - 6, by(lamp.y + 0.6) + 1, 13, 2, "#fff6c9");
    }
    // 地面（同じ 色が つづく 所は まとめて：中・上の 帯・えんぴつの 線）・家の まど
    let run: [number, number, string, string] | null = null;
    const flush = (x: number) => {
      if (!run || run[1] >= H1) return;
      const [x0, top, body, band] = run;
      rect(x0, top, x - x0, H1 - top, body);
      rect(x0, top, x - x0, 3, band);
      rect(x0, top, x - x0, 1, NAVY);
    };
    for (let x = 0, prev = -1; x <= W1; x++) {
      const wx = (ix + x + 0.5) / P;
      const gy = groundAt(wx);
      const top = by(gy);
      const hs = HOUSES.find(([a, b]) => wx > a && wx < b);
      const [body, band] = wx < WIN ? (gy > 6.1 ? [pal.wood, "#c99a52"] : [pal.bldg, pal.wood]) : hs ? [pal.wall, hs[2]] : wx < 214 ? [pal.sand, "#e2cf9a"] : wx < 500 ? [pal.road, "#b8bfcd"] : gy > 48 ? [pal.hill, "#ffffff"] : [wx > 700 ? pal.hill : pal.grass, "#7ccf98"];
      if (!run || run[1] !== top || run[2] !== body || run[3] !== band || x === W1) {
        flush(x);
        run = [x, top, body, band];
      }
      if (prev >= 0 && Math.abs(prev - top) > 1) rect(x - (prev < top ? 1 : 0), Math.min(prev, top), 1, Math.abs(prev - top) + 1, NAVY);
      prev = top;
    }
    HOUSES.forEach(([a, b, col, win]) => {
      if (!win || bx(b) < 0 || bx(a) > W1) return;
      const h = groundAt((a + b) / 2);
      for (let y = 2; y < h - 1.5; y += 3) for (let x = a + 1.5; x < b - 1.5; x += 3) rect(bx(x), by(y + 1.4), 6, 7, col === "#7fd0f5" ? "#a9c8ec" : "#cfe4f6");
    });
    // 50 m ごとの ぼう（100 m は はた）・ベストの 線
    for (let d = Math.ceil(cam.x / 50) * 50; d < right + 1; d += 50) {
      if (d <= WIN) continue;
      const y0 = by(groundAt(d));
      rect(bx(d), y0 - 14, 1, 14, NAVY);
      if (d % 100 === 0) rect(bx(d) + 1, y0 - 14, 6, 4, DYES[0]);
    }
    const best = getRec().best;
    if (best > WIN && bx(best) > 0 && bx(best) < W1) for (let y = by(groundAt(best)) - 1; y > by(groundAt(best) + 14); y -= 4) rect(bx(best), y, 1, 2, DYES[6]);
    // じゃまもの（木・鳥・ふうせん）
    BUMPS.forEach((b, i) => {
      if (b.k === "lamp" || bx(b.x) < -40 || bx(b.x) > W1 + 40) return;
      const y = bumpY(i, t);
      if (b.k === "tree") {
        rect(bx(b.x) - 2, by(y - 2), 5, by(groundAt(b.x)) - by(y - 2), "#8a5a22");
        blit(treeImg(), b.x, y);
      } else if (b.k === "bird") blit(birdImg(Math.floor(t * 5 + i) % 2), b.x, y);
      else {
        rect(bx(b.x), by(y - 1.2), 1, 12, NAVY);
        blit(balloonImg(), b.x, y);
      }
    });
    // わ（うしろ半分）→ しろ → ねらいの 点線 → とんだ あと → ひこうき → わ（まえ半分）
    const vis = RINGS.map((r, i) => [r, i] as const).filter(([r]) => bx(r.x) > -12 && bx(r.x) < W1 + 12);
    vis.forEach(([r, i]) => blit(ringImg(i, 0, !!(f.rings & (1 << i))), r.x, r.y));
    if (cam.x < 12) blit(shiroImg(), 1.7, 8.33);
    if (aim && aim.pow > 0.12) preview(aim.ang, aim.pow).forEach((v, k, a) => k % 2 === 0 && rect(bx(v), by(a[k + 1]), 2, 2, NAVY));
    for (let k = 0; k < trail.length; k += 6) rect(bx(trail[k]), by(trail[k + 1]), 1, 1, "#8a93ab");
    const wob = f.wob > 0 && !calm() ? Math.sin(f.wob * 40) * 8 : 0;
    const deg = Math.max(-84, Math.min(84, Math.round((((aim ? aim.ang : f.pitch) * 180) / Math.PI + wob) / 6) * 6));
    const back = aim ? aim.pow * 0.8 : 0;
    blit(planeImg(deg, f.rings, color < 0 ? 0xc9d3e6 : hex(DYES[color])), f.x - back * Math.cos(aim?.ang ?? 0), f.y - back * Math.sin(aim?.ang ?? 0));
    vis.forEach(([r, i]) => blit(ringImg(i, 1, !!(f.rings & (1 << i))), r.x, r.y));
    // きらきら（小さな 四角）
    for (const p of pops) {
      const age = (now - p.t) / 1000;
      if (p.s || age > 0.45 || calm()) continue;
      for (let n = 0; n < 8; n++) rect(bx(p.x) + Math.round(Math.cos(n * 0.785 + p.x) * (3 + age * 50)), by(p.y) + Math.round(Math.sin(n * 0.785 + p.x) * (3 + age * 50)), 2, 2, p.c);
    }
    // 大きく して 写す（1 マスより 細かい ずれも 合わせて なめらかに）
    c.imageSmoothingEnabled = false;
    c.drawImage(g.canvas, (ix - camX) * S, (camY - iy - 1) * S, W1 * S, H1 * S);
    // ここからは 見える大きさの 字（100 m ごとの きょり・ベスト・つぎの わの 向き・ことば）
    const cx = (x: number) => (x * P - camX) * S;
    const cy = (y: number) => (camY + VH - y * P) * S;
    for (let d = Math.ceil(cam.x / 100) * 100; d < right + 3; d += 100) if (d > 0) text(nb(d, "m"), cx(d) + 4 * S, cy(groundAt(d) + 2.4), 5, "#ffffff");
    if (best > WIN && phase !== "over" && cx(best) > 0 && cx(best) < cv.width) text("ベスト", cx(best), cy(groundAt(best) + 15.4), 5, DYES[6]);
    const nx = RINGS.findIndex((r, i) => !(f.rings & (1 << i)) && r.x > f.x - 1);
    if (nx >= 0 && f.mode === "fly") {
      const [x, y] = [cx(RINGS[nx].x), cy(RINGS[nx].y)];
      if ((y < 0 || y > cv.height) && x > 0 && x < cv.width * 1.6) text(y < 0 ? "▲" : "▼", Math.min(cv.width - 10 * S, x), y < 0 ? 7 * S : cv.height - 7 * S, 7, DYES[nx]);
    }
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i];
      const age = (now - p.t) / 1000;
      if (age > (p.s ? (p.big ? 1.8 : 0.9) : 0.45)) pops.splice(i, 1);
      else if (p.s) {
        let fill: string | CanvasGradient = p.c;
        if (p.rb) {
          fill = c.createLinearGradient(cv.width * 0.2, 0, cv.width * 0.8, 0);
          DYES.forEach((d, n) => (fill as CanvasGradient).addColorStop(n / 7, d));
        }
        const rise = calm() ? 0 : age * (p.big ? 4 : 14) * S;
        if (p.top) text(p.s, cv.width / 2, cv.height * 0.2 - rise, p.big ? 12 : 9, fill, age < 1.4 ? 1 : 0.5);
        else text(p.s, cx(p.x), cy(p.y) - rise, p.big ? 11 : 7.5, fill, age < 0.7 ? 1 : 0.5);
      }
    }
  }

  /* ── 時間 ── */

  function camGoal(): [number, number] {
    if (f.mode === "ready") return [-2.5, 2.8];
    // ひこうきは 左から 3 わりほど（はやいほど 前を 見せる）・高さは まん中（地面が 近ければ 地面も 見せる）
    const [look, gy, mid] = [Math.max(-2, Math.min(5, f.vx * 0.35)), groundAt(f.x), f.y - (VH / P) * 0.45];
    return [Math.max(-2.5, f.x - VW / P / 2 + 2 + look), Math.max(gy - 2.5, f.y - gy < (VH / P) * 0.7 ? Math.min(mid, gy - 1.5) : mid)];
  }
  const camOff = () => Math.abs(cam.x - camGoal()[0]) + Math.abs(cam.y - camGoal()[1]);
  const busy = () => !held && (f.mode === "fly" || f.mode === "slide" || pops.length > 0 || phase === "end" || camOff() > 0.02);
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
    if (!held && f.mode === "fly" && !seen) {
      awayT ||= now;
      if (now - awayT > 1000) hold("away");
    } else awayT = 0;
    if (!held) {
      for (acc += dt * TIME; acc >= DT; acc -= DT) {
        step(f, press.size > 0);
        if (f.ev.length) f.ev.splice(0).forEach(happen);
        if (Math.round(f.t / DT) % 4 === 0 && f.mode === "fly") trail = [...trail.slice(-120), f.x, f.y];
      }
      const [gx, gy] = camGoal();
      const k = camOff() > 60 ? 1 : 1 - Math.exp(-dt * 5);
      cam.x += (gx - cam.x) * k;
      cam.y += (gy - cam.y) * k;
      if (now - distT > 120 && phase === "fly") {
        distT = now;
        hooks.dist(nb(meters(f.x), "m"));
      }
      if (!passed && start.best > WIN && f.x > start.best && phase === "fly") {
        passed = true;
        ring("chip", 0.26, [12, 16, 19], 0.06);
        pop(f.x, f.y + 3, "ベスト こえた！", DYES[6]);
      }
    }
    draw(now);
    if (busy()) raf = window.requestAnimationFrame(loop);
  }

  /* ── できごと ── */

  const pop = (x: number, y: number, s: string, c = "#ffffff", o: Partial<Pop> = {}) => pops.push({ t: clock(), x, y, s, c, ...o });
  function happen(e: Ev) {
    const [x, y] = [f.x, f.y + 2.6];
    if (e.k === "ring") {
      ring("box", 0.45, [SCALE[e.i]]);
      ring("bell", 0.24, [SCALE[e.i] + 12], 0, 0.06);
      pop(RINGS[e.i].x, RINGS[e.i].y, "", DYES[e.i]);
      pop(x, y + 0.6, `${NOTES[e.i]}！`, DYES[e.i]);
      sync({ mask: f.rings });
      if (f.rings !== 255) hooks.say(`${NAMES[e.i]}の わを くぐった！ ${count(f.rings)} / 8`);
    } else if (e.k === "all8") {
      owe.unlock = true;
      ring("bell", 0.4, SCALE, 0.1, 0.15);
      pop(x, y, "8\u00a0色 ぜんぶ！", "#ffffff", { big: true, rb: true, top: true });
      hooks.say("8\u00a0色の わを ぜんぶ くぐった！");
    } else if (e.k === "miss") {
      ring("pluck", 0.18, [-3]);
      pop(x, y, "おしい！");
    } else if (e.k === "toss") ring("swish", 0.4, [0]);
    else if (e.k === "bump") {
      ring("pop", 0.3, [-5]);
      pop(x, y, BUMPS[e.i].k === "tree" ? "がさっ" : "ぽよん");
    } else if (e.k === "wall") {
      ring("chip", 0.22, [-12]);
      pop(x, y, "こつん");
    } else if (e.k === "stall") {
      ring("pluck", 0.22, [7, 2, -3], 0.07);
      pop(x, y, "ふらっ", DYES[2]);
      if (clock() - cool > 8000) hooks.say("ゆっくりに なりすぎて、ふらっと した。はなすと はやく なるよ。");
      cool = clock();
    } else if (e.k === "lift") {
      ring("swish", 0.16, [7]);
      pop(x, y, "ぐんぐん！", DYES[1]);
    } else if (e.k === "zone") {
      ring("chip", 0.2, [12, 19], 0.06);
      pop(x, y, PLACES[e.i], "#ffffff", { big: true, top: true });
    } else if (e.k === "touch") {
      ring("pluck", 0.24, [0, -5], 0.09);
      pop(f.x, f.y + 0.4, "", "#c9d3e6");
    } else if (e.k === "stop") land();
  }

  /* ── なげる・つく・とめる ── */

  /** 記録に 入れる（end：ついた。ベスト・回数・コインの 線も） */
  function commit(end: boolean) {
    const rec = getRec();
    const [d, day] = [meters(f.x), todayKey()];
    const got = rec.coinDay === day ? rec.coinN : 0;
    const best = Math.max(rec.best, end ? d : 0);
    const coins = end ? Math.max(0, Math.min(Math.floor(best / STEP_M) - rec.paid, COIN_DAY - got)) : 0;
    const n = count(f.rings);
    const next: Rec = { ...rec, best, got: rec.got | f.rings, ...(end ? { flights: rec.flights + 1, all8: rec.all8 + (n === 8 ? 1 : 0), most: Math.max(rec.most, n), paid: rec.paid + coins } : {}), ...(coins ? { coinDay: day, coinN: got + coins } : {}) };
    if (JSON.stringify(next) !== JSON.stringify(rec)) saveRec(next);
    return coins;
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("hikouki");
    if (owe.unlock) unlock("hikouki");
    if (owe.coins) addCoins(owe.coins);
    [owe.track, owe.unlock, owe.coins] = [false, false, 0];
  }
  function land() {
    phase = "end";
    press.clear();
    [owe.coins, owe.track] = [commit(true), true];
    const d = meters(f.x);
    result = { dist: d, mask: f.rings, better: start.best > 0 && d > start.best, first: start.flights === 0, coins: owe.coins, path: [...f.path, f.x, f.y] };
    ring("box", 0.34, [12, 7, 4, 0], 0.13, 0.2);
    sync({ phase });
    hooks.dist(nb(d, "m"));
    hooks.say(`ついた！ ${nb(d, "m")}。`);
    pop(f.x, f.y + 3.5, "ついた！", "#ffffff", { big: true });
    endT = window.setTimeout(() => {
      const r = result;
      if (!r || gone) return;
      phase = "over";
      armAt = clock() + 600;
      sync({ phase, result: r, armed: false });
      hooks.say(`${nb(r.dist, "m")} とんだ。${r.better ? "ベスト こうしん！" : r.first ? "はじめての きろく。" : `ベストは ${nb(getRec().best, "m")}。`}くぐった わは ${count(r.mask)} / 8。${r.coins ? `夢中コイン ${nb(r.coins, "まい")}。` : ""}［もういちど］で また なげられます。`);
      if (r.better) ring("chip", 0.3, [0, 4, 7, 12, 16], 0.08);
      payT = window.setTimeout(payOut, 800);
      armT = window.setTimeout(() => phase === "over" && sync({ armed: true }), 600);
    }, calm() ? 300 : 700);
    kick();
  }
  function begin(ang: number, pow: number) {
    if (phase !== "idle" && phase !== "aim") return;
    const rec = getRec();
    [start, color, passed] = [{ best: rec.best, flights: rec.flights }, rec.color, false];
    if (!toss(f, ang, pow)) return;
    [phase, aim, trail] = ["fly", null, []];
    f.ev.splice(0).forEach(happen);
    sync({ phase, go: clock() });
    hooks.say("なげた！ おしている あいだ 上へ。");
    kick();
  }
  function restart() {
    payOut();
    [endT, armT].forEach(window.clearTimeout);
    f = newFlight();
    [phase, held, result, trail, pops, aim, color] = ["idle", false, null, [], [], null, getRec().color];
    press.clear();
    sync({ ...UI0 });
    hooks.dist(nb(0, "m"));
    hooks.say("つくえの 上で、つぎの ひこうきを よういしたよ。");
    kick();
  }
  function hold(why: Why) {
    press.clear();
    if (phase === "aim") sync({ phase: ([aim, phase] = [null, "idle"])[1] });
    if (held || f.mode !== "fly" || phase !== "fly") return false;
    held = true;
    commit(false);
    payOut();
    sync({ phase: "held" });
    hooks.say(`${HOLD[why]} おすと つづきから。`);
    draw();
    return true;
  }
  /** 押した（src：指・キーの しるし。grab：ねらえる 所か。x・y・w：画面の 点と 遊ぶ所の 幅） */
  function down(src: string, grab: boolean, x = 0, y = 0, w = 300) {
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
    if (phase === "idle" && grab) {
      aim = { src, x, y, w, ang: GOOD.ang, pow: 0 };
      sync({ phase: (phase = "aim") });
      draw();
      return true;
    }
    if (phase !== "fly") return false;
    press.add(src);
    kick();
    return true;
  }
  function near() {
    if (art || gone) return;
    const [c, g] = [cv.getContext("2d"), canvasOf(VW + 1, VH + 1).getContext("2d")];
    if (!c || !g) return;
    const dots = bake(4, 4, (x, y) => ((x === 0 && y === 0) || (x === 2 && y === 2) ? hex((mqDark.matches ? DARK : LIGHT).hatch) : undefined));
    art = { c, g, font: getComputedStyle(cv).fontFamily || "sans-serif", hatch: g.createPattern(dots, "repeat") };
    color = getRec().color;
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "ついた！ぐんぐんふらっこつんぽよんがさっおしいベストこえた8色ぜんぶドレミファソラシ0123456789mきょうしつまどのそとちの空雲上").then(() => draw(), () => {});
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? hold("hidden") : kick());
  const onBlur = () => hold("hidden") || press.clear();
  const leave = () => (commit(false), payOut());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    hold,
    down,
    visible(v: boolean) {
      seen = v;
      if (v) kick();
    },
    /** ひっぱった（うしろへ ひっぱると その はんたいへ。前へ はらっても その 向きへ） */
    move(src: string, x: number, y: number) {
      if (!aim || aim.src !== src) return;
      const [dx, dy] = x > aim.x + 8 ? [x - aim.x, aim.y - y] : [aim.x - x, y - aim.y];
      aim.ang = Math.min(ANG1, Math.max(ANG0, Math.atan2(dy, Math.max(1, dx))));
      // たてに うごかした だけ（ページを うごかそうと した）は なげない
      aim.pow = Math.abs(dx) < 12 ? 0 : Math.min(1, Math.hypot(dx, dy) / (aim.w * 0.3));
      draw();
    },
    /** はなした（cancel：ページが うごいた など。なげない） */
    up(src: string, cancel = false) {
      if (used.delete(src)) return;
      press.delete(src);
      if (aim?.src !== src) return;
      const a = aim;
      aim = null;
      if (!cancel && a.pow > 0.12) return begin(a.ang, a.pow);
      sync({ phase: (phase = "idle") });
      if (!cancel) hooks.say("ひこうきを うしろへ ひっぱって、はなすと とぶよ。");
      draw();
    },
    /** ［なげる］（ちょうどいい なげかた）・［つづける］・［もういちど］ */
    go() {
      near();
      if (phase === "idle" || phase === "aim") begin(GOOD.ang, GOOD.pow);
      else if (held) down("go", false);
      else if (phase === "over" && clock() >= armAt) restart();
    },
    pick(k: number) {
      const rec = getRec();
      if (k >= 0 && !(rec.got & (1 << k))) return;
      saveRec({ ...rec, color: k });
      if (phase === "idle") color = k;
      draw();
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
          peek: () => ({ phase, mode: f.mode, x: f.x, y: f.y, vx: f.vx, vy: f.vy, t: f.t, c: f.c, rings: f.rings, held, seen, raf: raf > 0, ready: !!art, S, pops: pops.length, owe: { ...owe }, rec: getRec(), press: press.size, cam: { ...cam }, aim: aim && { ...aim } }),
          toss: (a: number, p: number) => (near(), begin(a, p)),
          press(ms: number) {
            press.add("dev");
            kick();
            window.setTimeout(() => (press.delete("dev"), kick()), ms);
          },
          set: (v: boolean) => (v ? press.add("dev") : press.delete("dev"), kick()),
          /** 1 まい 描く 時間（ミリ秒） */
          bench(n: number) {
            const t0 = clock();
            for (let k = 0; k < n; k++) draw();
            return (clock() - t0) / n;
          },
          step(sec: number) {
            for (let k = 0; k < Math.round(sec / DT) && f.mode !== "done"; k++) {
              step(f, press.size > 0);
              f.ev.splice(0).forEach(happen);
            }
            kick();
            return f.mode;
          },
          put(x: number, y: number, vx = 10, vy = 0) {
            if (phase === "idle") begin(GOOD.ang, GOOD.pow);
            Object.assign(f, { x, y, vx, vy });
            if (held) sync({ phase: ([held] = [false], "fly") });
            kick();
          },
          rings: (mask: number) => ((f.rings = mask), sync({ mask }), draw()),
        }
      : null,
  };
}

/* ───── 画面 ───── */

const KEYS: Record<string, "up" | "go" | undefined> = { " ": "up", Spacebar: "up", ArrowUp: "up", Enter: "go" };

export function SecretHikouki() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const distRef = useRef<HTMLElement>(null);
  const gameRef = useRef<Game | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((s) => (s === t ? `${t} ` : t)),
      dist: (t) => void (distRef.current && (distRef.current.textContent = t)),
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
    if (DEV) wnd.__muchuHikouki = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuHikouki;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // なげた：箱の下が 下のタブに かくれていたら、上の帯に かからない所まで 下へ
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.go && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.go]);

  /** 指・マウスで 押した（ねらえるのは、ひこうきの あたり。マウスは 遊ぶ所の どこからでも） */
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    const el = e.currentTarget;
    const r = stageRef.current?.getBoundingClientRect();
    if (el.dataset.hk !== "btn") stageRef.current?.focus({ preventScroll: true });
    if (!g.down(`${e.pointerId}`, el.dataset.hk === "grab" || (e.pointerType !== "touch" && el.dataset.hk === "stage"), e.clientX, e.clientY, r?.width)) return;
    e.stopPropagation();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => gameRef.current?.move(`${e.pointerId}`, e.clientX, e.clientY);
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    // スマホは、指を はなしたときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    gameRef.current?.up(`${e.pointerId}`, e.type === "pointercancel");
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const isDown = e.type === "keydown";
    if (e.key === "Escape") return void (isDown && g.hold("stop") && e.preventDefault());
    const btn = (e.target as HTMLElement).closest("button");
    let k = KEYS[e.key];
    if (!k || (btn && !(btn.dataset.hk === "btn" && ui.phase === "fly"))) return;
    e.preventDefault();
    if (k === "up" && ui.phase !== "fly" && ui.phase !== "held") k = "go";
    if (k === "go") return void (isDown && !e.repeat && (primeAudio(), g.go()));
    if (!isDown) return g.up(`k${e.key}`);
    if (e.repeat) return;
    primeAudio();
    g.down(`k${e.key}`, false);
  };
  // 下の 大きな ボタン（とんでいる あいだは 押している あいだ 上へ。ほかは なげる・つづける・もういちど）
  const btnDown = (e: ReactPointerEvent<HTMLButtonElement>) => ui.phase === "fly" && down(e);
  const click = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (ui.phase === "fly") return;
    primeAudio();
    gameRef.current?.go();
    if (e.detail === 0) stageRef.current?.focus({ preventScroll: true });
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const r = ui.result;
  const n = count(ui.mask);
  const live = ui.phase === "fly" || ui.phase === "held" || ui.phase === "aim" || ui.phase === "end";
  const best = Math.max(rec.best, r?.dist ?? 0);
  const label = ui.phase === "fly" ? "おすと 上へ" : ui.phase === "held" ? "つづける" : ui.phase === "over" || ui.phase === "end" ? "もういちど" : "なげる";
  const ptr = { onPointerMove: move, onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up, onContextMenu: noMenu };

  return (
    <section className="hm-sec hs-hk" aria-labelledby="hs-hk-h">
      <div className="hm-wrap">
        <h2 id="hs-hk-h" className="hm-h2 px-title">
          とべ！<wbr />紙ひこうき
        </h2>
        <p className="hm-lead">
          <span className="keep">{"白紙で 折った ひこうきを、"}</span>
          <span className="keep">{"どこまで とばせるかな？"}</span>
        </p>

        <div className="hs-hk-game">
          <div ref={boxRef} className={`hs-hk-box${live ? " is-live" : ""}`} onKeyDown={key} onKeyUp={key}>
            <div className="hs-hk-hud">
              <p className="hs-hk-dist">
                <b ref={distRef}>{nb(0, "m")}</b>
                <small>{best > 0 ? `ベスト ${nb(best, "m")}` : "ベスト －"}</small>
              </p>
              <p className="hs-hk-dots" role="img" aria-label={`くぐった わ ${n} / 8`}>
                {DYES.map((c, i) => <i key={c} className={ui.mask & (1 << i) ? "is-on" : undefined} style={{ "--c": c } as CSSProperties} />)}
              </p>
            </div>
            <div
              ref={stageRef} className="hs-hk-stage" tabIndex={0} role="application" data-hk="stage" aria-describedby="hs-hk-keys"
              aria-label="紙ひこうきを とばす所（ひこうきを うしろへ ひっぱって はなすと なげる。とんでいる あいだは、おしている あいだ 上へ）"
              onPointerDown={down} {...ptr}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`紙ひこうきの 絵。くぐった わ ${n} / 8`} />
              {(ui.phase === "idle" || ui.phase === "aim") && (
                <span className="hs-hk-grab" data-hk="grab" aria-hidden="true" onPointerDown={down} {...ptr}>
                  {ui.phase === "idle" && <i>ひっぱって はなす</i>}
                </span>
              )}
              {ui.phase === "held" && <span className="hs-hk-tip" aria-hidden="true">おすと つづき</span>}
              {r && (
                <div className="hs-hk-card" role="group" aria-label="けっか">
                  <p className="hs-hk-card-t px-title">ついた！</p>
                  <p className="hs-hk-big"><b>{r.dist}</b>{"\u00a0m"}</p>
                  <FlightPath r={r} />
                  <p className="hs-hk-tags">
                    {r.better ? <em>ベスト こうしん！</em> : r.first ? <em>はじめての きろく</em> : <span className="keep">{`ベスト ${nb(best, "m")}`}</span>}
                    {r.mask === 255 ? <em className="is-rb">{"8\u00a0色 ぜんぶ！"}</em> : <span className="keep">{`わ ${count(r.mask)} / 8`}</span>}
                    {r.coins > 0 && <em className="is-gold">{`コイン +${r.coins}`}</em>}
                  </p>
                </div>
              )}
            </div>
            <div className="hs-hk-btns">
              <button
                type="button" className={`hs-hk-go${ui.phase === "fly" ? " is-up" : ""}`} data-hk="btn"
                aria-disabled={(ui.phase === "over" && !ui.armed) || ui.phase === "end" || undefined}
                onPointerDown={btnDown} onClick={click} {...ptr}
              >
                {ui.phase === "fly" && <span aria-hidden="true">▲</span>}
                {label}
              </button>
            </div>
          </div>

          <div className="hs-hk-side">
            <ol className="hs-hk-how" aria-label="あそびかた">
              {HOW.map(([rows, t]) => (
                <li key={t}><Pixels rows={rows} size={rows[0].length * 3} /><span>{t}</span></li>
              ))}
            </ol>
            <p className="hs-hk-rec">
              {(rec.flights ? [`ベスト ${nb(rec.best, "m")}`, `とばした ${nb(rec.flights, "回")}`, `8\u00a0色 ぜんぶ ${nb(rec.all8, "回")}`] : ["ベスト：未プレイ"]).map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
            {rec.got > 0 && (
              <div className="hs-hk-colors" role="group" aria-label="ひこうきの 色（くぐった ことの ある わの 色から えらべる）">
                {[-1, 0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
                  <button key={k} type="button" aria-pressed={rec.color === k} disabled={k >= 0 && !(rec.got & (1 << k))} aria-label={k < 0 ? "白" : NAMES[k]} style={{ "--c": k < 0 ? "#ffffff" : DYES[k] } as CSSProperties} onClick={() => gameRef.current?.pick(k)} />
                ))}
              </div>
            )}
            <SoundSwitch />
            <p id="hs-hk-keys" className="hs-hk-keys">
              {["キーボードでも あそべます", "（Enter で なげる、", "スペースか ↑ で 上へ、", "Esc で とめる）"].map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}

/** けっかの 札の 小さな 絵（とんだ 道と、8 色の わ） */
function FlightPath({ r }: { r: Result }) {
  const xs = r.path.filter((_, i) => i % 2 === 0);
  const ys = r.path.filter((_, i) => i % 2 === 1);
  const w = Math.max(60, ...xs) + 6;
  const h = Math.max(20, ...ys, ...RINGS.filter((g) => g.x < w).map((g) => g.y + g.r)) + 2;
  return (
    <svg className="hs-hk-path" viewBox={`-4 0 ${w + 4} ${h}`} preserveAspectRatio="none" role="img" aria-label={`とんだ 道の 絵（${nb(r.dist, "m")}）`}>
      <polyline points={xs.map((x, i) => `${x.toFixed(1)},${(h - ys[i]).toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      {RINGS.map((g, i) => g.x < w && <ellipse key={i} cx={g.x} cy={h - g.y} rx={w / 90} ry={g.r} fill={r.mask & (1 << i) ? DYES[i] : "none"} stroke={DYES[i]} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}
