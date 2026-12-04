"use client";

/*
 * 紙つみタワー（ひみつのホーム）。v0.46.0（2026-12-05 ユーザー「16 周目も足す」）
 * 左右に うごく 色紙を、ちょうどいい ときに 落として つむ。はみ出した所は 切れて ひらひら落ち、つぎの紙は のこった幅。決まりは secret-tower-engine.ts
 * - 落とす：遊ぶ所・［おとす］を押す、スペース・Enter・↓。指は ふれたときに 紙が とまり、はなすと 落ちる
 *   （そのまま なぞると ページが うごいて、紙も また うごきだす＝落とさない）。マウスとキーは 押したときに すぐ
 * - ずれが 1 マスまでなら「ぴったり！」（ずれを なくす・明るい音・画面が少しゆれる）。3 回つづくと、そこから 1 回ごとに 紙が 4 マス 広がる
 * - 紙は 8 色（赤 → ピンク → 赤…）で、音は ドレミ…（2 オクターブで もとへ）。しろは いちばん上の紙に のって、はちまきが その色になる
 * - 高くなると、つくえ → へや（30 だんで てんじょう）→ 空 → くも → ほし → おつきさま
 * - のらなかったら おしまい：タワーが ぜんぶ見えるまで ひいて、だん数・高さくらべ・ベスト・［もういちど］
 * - 10 だんで きょうのおねがい track("tower")・30 だんで ひみつ unlock("tower")（1 回の遊びで 1 度ずつ）。遊んでいるあいだは 覚えるだけで、
 *   渡すのは けっかが出て 0.8 秒後（それより早く［もういちど］・止めた・ページを離れたら、そのとき）。知らせが 遊ぶ所に かぶらないように
 * - 記録は その端末だけ（localStorage の muchu-tower。{ v: 1, best, plays, perfects }）。残せないブラウザでも遊べる
 * - コマを回すのは、遊んでいる間と、落ちる紙・ひく動きの間だけ。ほかのタブ・白紙の演出・遊ぶ所が かくれたら 止める（おすと つづき）。
 *   はじめは絵も作らない（章が近づいたら 1 まい描く）
 * - 確かめる用（手元の画面だけ）：window.__muchuTower（peek・drop(ずれ)・height(だん)・perfect(回)・miss）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { hash } from "./opening/util";
import { compareOf, D, drop, H, heightOf, LH, newTower, noteOf, sliderOf, sliderX, topOf, W, type Sheet, type Slider, type Tower } from "./secret-tower-engine";
import { audioReady, playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-tower.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}

/* ───── その端末だけの記録（localStorage の muchu-tower） ───── */

const KEY = "muchu-tower";
type Rec = { v: 1; best: number; plays: number; perfects: number };
const NO_REC: Rec = { v: 1, best: 0, plays: 0, perfects: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1e7 ? n : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    return o && typeof o === "object" ? { v: 1, best: num(o.best), plays: num(o.plays), perfects: num(o.perfects) } : NO_REC;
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
const mix = (a: string, b: string, t: number) => {
  const [x, y] = [parseInt(a.slice(1), 16), parseInt(b.slice(1), 16)];
  const ch = (s: number) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
};
/** 紙の色（f 前・t 上・s 横・l 下のかげ）。0〜7、白は 8 番め */
const PAPER = [...DYES, "#ffffff"].map((f, i) => ({ f, t: i < 8 ? mix(f, "#ffffff", 0.45) : "#ffffff", s: mix(f, NAVY, i < 8 ? 0.3 : 0.2), l: mix(f, NAVY, i < 8 ? 0.55 : 0.42) }));
const pap = (c: number) => PAPER[c < 0 ? 8 : c];
/** へや・空の色（y は つくえの上からの高さ） */
type Theme = { wall: string; stripe: string; desk: string; top: string; wood: string; ceil: string; roof: string; win: string; star: string; cloud: number; sky: readonly (readonly [number, string])[] };
const LIGHT: Theme = {
  ...{ wall: "#fbf4e2", stripe: "#f4e9cf", desk: "#c99a52", top: "#e2bb7f", wood: "#8a5a22", ceil: "#ffffff", roof: "#5a6fae", win: "#bfe4fb", star: "#fff6c9", cloud: 1 },
  sky: [[146, "#d4ecfb"], [210, "#a3d6f6"], [262, "#84bdee"], [292, "#9a92e6"], [312, "#6f5fc4"], [336, "#2d2f6e"], [372, "#161b3c"]],
};
const DARK: Theme = {
  ...{ wall: "#2c3655", stripe: "#283150", desk: "#7a5230", top: "#946737", wood: "#4b3016", ceil: "#c9d3e6", roof: "#3a4a82", win: "#1f2547", star: "#fff6c9", cloud: 0.45 },
  sky: [[146, "#3b5cc4"], [220, "#2f4a9e"], [280, "#253576"], [320, "#1b2452"], [372, "#121733"]],
};
/** 高さ：てんじょう（30 だん）・空・ほし・おつきさま（x, y）・はじめの見え方の下はし */
const [CEIL, SKY, STAR0, CAM0] = [LH * 31, LH * 31 + 22, 300, -30];
const MOON = [48, 358] as const;
const CLOUDS = [[-58, 204, 2], [18, 218, 1], [-20, 238, 2], [36, 256, 1], [-64, 268, 1], [8, 280, 2]] as const;

type Rows = readonly string[];
type Face = "n" | "happy" | "wow" | "sad";
/** しろ（sprites.tsx の絵の、顔と手だけ かえる。c は ほっぺ） */
const withFace = (f: Record<number, string>): Rows => SPRITES.shiro.map((r, i) => f[i] ?? r);
const FACES: Record<Face, Rows> = {
  n: SPRITES.shiro,
  happy: withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwcwwwwwwcwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." }),
  wow: withFace({ 6: "kwk.kwwwwwwwwwwk.k", 7: ".k..kwkkwwwwkkwk.k", 8: "....kwkkwwwwkkwkk.", 10: "....kwcwwkkwwcwk..", 11: "...kkwwwwkkwwwwk..", 12: "..k.kwwwwwwwwwwk.." }),
  sad: withFace({ 6: "kwk.kwwwwwwwwwwks.", 7: ".k..kwwwwwwwwwwkss", 8: "....kwwkwwwwkwwk..", 9: "....kwwkwwwwkwwk..", 10: "....kwcwwkkwwcwk..", 11: "...kkwwwkwwkwwwkk." }),
};
const CLOUD: Rows = ["........wwww..........", "......wwwwwwww.www....", "..wwwwwwwwwwwwwwwwww..", ".wwwwwwwwwwwwwwwwwwwww", "wwwwwwwwwwwwwwwwwwwwww", ".llllllllllllllllllll."];
const CLOCK: Rows = ["....kkkkk....", "..kkwwwwwkk..", ".kwwwwkwwwwk.", ".kwwwwkwwwwk.", "kwwwwwkwwwwwk", "kwwwwwkwwwwwk", "kwwwwwkkkkwwk", "kwwwwwwwwwwwk", "kwwwwwwwwwwwk", ".kwwwwwwwwwk.", ".kwwwwwwwwwk.", "..kkwwwwwkk..", "....kkkkk...."];
/** 遊び方の図（おすと おちる・はみだすと きれる・ぴったり 3 回で 大きく） */
const HOW: readonly [Rows, string][] = [
  [["..kkkkkkkk..", "..kyyyyyyk..", "..kkkkkkkk..", ".....kk.....", "...kkkkkk...", "....kkkk....", ".....kk.....", "..kkkkkkkk..", "..krrrrrrk..", "kkkkkkkkkkkk", "kwwwwwwwwwwk", "kkkkkkkkkkkk"], "おすと おちる"],
  [["......kkkkkkk.kkk.", "......kbbbbbk.kbbk", "......kkkkkkk.kkkk", "..kkkkkkkkkk...kk.", "..kgggggggggk.....", "..kkkkkkkkkkk.....", "..kwwwwwwwwwk.....", "..kkkkkkkkkkk....."], "はみだすと きれる"],
  [["...........y...", "..........yyy..", "...........y...", ".kkkkkkkkkk....", ".khhhhhhhhk....", ".kkkkkkkkkk....", ".kppppppppk....", ".kkkkkkkkkk....", ".kssssssssk....", ".kkkkkkkkkk...."], "ぴったり 3\u00a0回で 大きく"],
];

const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, w), height: Math.max(1, h) });
/** ドット絵を 1 マス 1 ピクセルの canvas に（まわりに 1 マス あける。rim があれば、そこに ふち） */
function bake(rows: Rows, pal: Record<string, string>, rim = "") {
  const [w, h] = [rows[0].length, rows.length];
  const el = canvasOf(w + 2, h + 2);
  const g = el.getContext("2d");
  const at = (x: number, y: number) => pal[rows[y]?.[x] ?? "."];
  for (let i = 0; g && i < (w + 2) * (h + 2); i++) {
    const [x, y] = [(i % (w + 2)) - 1, Math.floor(i / (w + 2)) - 1];
    const col = at(x, y) ?? (rim && (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1)) ? rim : "");
    if (!col) continue;
    g.fillStyle = col;
    g.fillRect(x + 1, y + 1, 1, 1);
  }
  return el;
}
/** 紙 1 まいの四角（下のかげ・前の面・横の面・上の面）を put に渡す（x・y は 左下） */
function sheetRects(s: { x: number; w: number; c: number }, y: number, put: (x: number, y: number, w: number, h: number, col: string) => void) {
  const p = pap(s.c);
  put(s.x, y, s.w, 1, p.l);
  put(s.x, y + 1, s.w, LH - 1, p.f);
  for (let j = 0; j < D; j++) {
    put(s.x + s.w + j, y + 1 + j, 1, LH - 1, p.s);
    put(s.x + 1 + j, y + LH + j, s.w, 1, p.t);
  }
}

/* ───── 遊びの中身（canvas に描く） ───── */

type Phase = "idle" | "play" | "end" | "over";
type Result = { n: number; perf: number; better: boolean; first: boolean };
type Ui = { phase: Phase | "held"; n: number; result: Result | null; armed: boolean; games: number };
const UI0: Ui = { phase: "idle", n: 0, result: null, armed: false, games: 0 };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Game = ReturnType<typeof createGame>;
type View = { x: number; y: number; z: number };
type Piece = { img: HTMLCanvasElement; s: Sheet; x: number; y: number; vx: number; vy: number; r: number; vr: number; t: number; ph: number };
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; rainbow?: boolean };
type Why = "stop" | "hidden" | "away" | "show";
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "遊ぶ所が 見えなくなったので、とめました。", show: "白紙の演出が はじまったので、とめました。" };
const resultText = (r: Result, best: number) =>
  `おしまい。${nb(r.n, "だん")}、${compareOf(r.n)}。${r.better ? "ベスト こうしん！" : r.first ? "はじめての きろく。" : `ベストは ${nb(best, "だん")}。`}${r.perf ? `ぴったり ${nb(r.perf, "回")}。` : ""}［もういちど］で また あそべます。`;

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let c: CanvasRenderingContext2D | null = null;
  let font = "sans-serif";
  let gone = false;
  /** canvas の大きさ（ピクセル）・1 マスの大きさ・いまの倍率（S × z）・ゆれ */
  let [Wd, Hd, S, k, ox, oy] = [0, 0, 1, 1, 0, 0];
  const cache = new Map<string, HTMLCanvasElement>();
  let tw: Tower = newTower();
  let slider: Slider = sliderOf(tw);
  let phase: Phase = "idle";
  let [held, seen] = [false, true];
  /** 指が ふれている（紙を とめた）ときの、うごく紙の秒 */
  let frozen: number | null = null;
  let sT = 0;
  let pieces: Piece[] = [];
  let scraps: { x: number; w: number; c: number; y: number }[] = [];
  let fx: Fx[] = [];
  const cam: View = { x: 0, y: CAM0, z: 1 };
  let zoom: { t: number; a: View; b: View } | null = null;
  /** けっかの札が、遊ぶ所の上から どれだけ かくすか */
  let frac = 0.38;
  const owe = { track: false, unlock: false };
  let [got10, got30, passed, counted, hadPlays] = [false, false, false, false, false];
  let [prevBest, drops, perfSaved, games] = [0, 0, 0, 0];
  let face: Face = "n";
  let result: Result | null = null;
  let [faceTill, landT, landDx, hopT, hopX, hopY, flashT, shake] = [0, -1e9, 0, -1e9, 0, 0, -1e9, 0];
  let [raf, last, shownAt, guard, armAt, payT, showT, armT] = [0, 0, 0, 0, 0, 0, 0, 0];

  const sprite = (key: string, make: () => HTMLCanvasElement) => cache.get(key) ?? (cache.set(key, make()).get(key) as HTMLCanvasElement);
  /** しろ（はちまきを いちばん上の紙の色に。くらい画面では 明るい ふち） */
  const shiroImg = (f: Face, col: number) =>
    sprite(`s${f}${col}${mqDark.matches}`, () => {
      const band = col < 0 ? "#ffffff" : DYES[col];
      const rows = FACES[f].map((r, y) => [...r].map((ch, x) => (ch === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1)) ? "B" : ch === "l" && y === 5 ? "b" : ch)).join(""));
      return bake(rows, { k: NAVY, w: "#ffffff", l: "#c9d3e6", c: "#f7a9c9", s: "#7fd0f5", B: band, b: col < 0 ? "#c9d3e6" : mix(band, NAVY, 0.3) }, mqDark.matches ? "#c9d3e6" : "");
    });
  const moonImg = () =>
    sprite("moon", () => {
      const el = canvasOf(41, 41);
      const g = el.getContext("2d");
      for (let i = 0; g && i < 41 * 41; i++) {
        const [x, y] = [(i % 41) - 20, Math.floor(i / 41) - 20];
        const r = Math.hypot(x, y);
        const pit = Math.hypot(x + 4, y - 3) < 3.2 || Math.hypot(x - 5, y + 5) < 2.2 || Math.hypot(x - 3, y - 7) < 1.6;
        if (r >= 20) continue;
        g.fillStyle = r < 12.5 ? (pit ? "#efdc86" : "#fff4c4") : `rgba(255,244,196,${(0.3 * (1 - (r - 12.5) / 7.5)).toFixed(3)})`;
        g.fillRect(x + 20, y + 20, 1, 1);
      }
      return el;
    });

  /* ── 描く（ワールドの x・y は上向き。cam.y が 画面の下はし） ── */

  const X = (x: number) => Math.round((x - cam.x) * k + Wd / 2 + ox);
  const Y = (y: number) => Math.round(Hd - (y - cam.y) * k + oy);
  function rect(x: number, y: number, w: number, h: number, col: string) {
    const [l, r, t, b] = [X(x), X(x + w), Y(y + h), Y(y)];
    if (!c || r <= l || b <= t) return;
    c.fillStyle = col;
    c.fillRect(l, t, r - l, b - t);
  }
  function img(el: HTMLCanvasElement, x: number, y: number, w = el.width, h = el.height) {
    c?.drawImage(el, X(x), Y(y + h), Math.round(w * k), Math.round(h * k));
  }
  function label(s: string, x: number, y: number, px: number, fill: string | CanvasGradient, align: CanvasTextAlign = "center") {
    if (!c) return;
    Object.assign(c, { font: `${px}px ${font}`, textAlign: align, textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(2, px * 0.26), strokeStyle: NAVY, fillStyle: fill });
    c.strokeText(s, x, y);
    c.fillText(s, x, y);
  }
  const rainbow = () => {
    const g = c?.createLinearGradient(Wd * 0.25, 0, Wd * 0.75, 0);
    DYES.forEach((d, i) => g?.addColorStop(i / 7, d));
    return g ?? DYES[2];
  };
  function skyAt(th: Theme, y: number) {
    const s = th.sky;
    const i = s.findIndex(([at]) => at > y);
    if (i <= 0) return s[i < 0 ? s.length - 1 : 0][1];
    return mix(s[i - 1][1], s[i][1], (y - s[i - 1][0]) / (s[i][0] - s[i - 1][0]));
  }

  /** うしろ（つくえ・へや・てんじょう・空・くも・ほし・おつきさま） */
  function back(now: number) {
    const th = mqDark.matches ? DARK : LIGHT;
    const [xL, xR, yB, yT] = [cam.x - Wd / 2 / k - 2, cam.x + Wd / 2 / k + 2, cam.y - 2, cam.y + Hd / k + 2];
    const band = (a: number, b: number, col: string) => b > yB && a < yT && rect(xL, Math.max(a, yB), xR - xL, Math.min(b, yT) - Math.max(a, yB), col);
    if (yT > SKY) for (let y = Math.max(SKY, Math.floor(yB / 6) * 6); y < yT; y += 6) rect(xL, y, xR - xL, 6, skyAt(th, y + 3));
    if (c && yT > STAR0)
      for (let gy = Math.floor(Math.max(yB, STAR0) / 14); gy * 14 < yT; gy++)
        for (let gx = Math.floor(xL / 14); gx * 14 < xR; gx++) {
          const h = hash(gx, gy);
          if (h > 0.5) continue;
          const [sx, sy] = [gx * 14 + ((h * 97) % 1) * 13, gy * 14 + ((h * 61) % 1) * 13];
          c.globalAlpha = Math.max(0, Math.min(1, (sy - STAR0) / 50)) * (calm() ? 1 : 0.6 + 0.4 * Math.sin(now / 420 + h * 40));
          rect(sx, sy, h < 0.07 ? 2 : 1, h < 0.07 ? 2 : 1, th.star);
        }
    if (c) c.globalAlpha = 1;
    if (yT > MOON[1] - 21) img(moonImg(), MOON[0] - 20.5, MOON[1] - 20.5);
    if (c && yT > 190 && yB < 300) {
      c.globalAlpha = th.cloud;
      for (const [x, y, sc] of CLOUDS) img(sprite("cloud", () => bake(CLOUD, { w: "#ffffff", l: "#dbe6f4" })), x, y, 24 * sc, 8 * sc);
      c.globalAlpha = 1;
    }
    // てんじょう・やねうら・やね
    band(CEIL + 18, SKY, th.roof);
    for (let x = Math.floor(xL / 6) * 6; x < xR && yB < SKY && yT > CEIL; x += 6) rect(x, CEIL + 18, 1, 4, mix(th.roof, NAVY, 0.35));
    band(CEIL + 10, CEIL + 18, mix(th.wood, NAVY, 0.25));
    band(CEIL + 5, CEIL + 10, th.wood);
    band(CEIL, CEIL + 5, th.ceil);
    band(CEIL, CEIL + 1, mix(th.ceil, NAVY, 0.3));
    if (yB < CEIL && yT > 10) {
      band(10, CEIL, th.wall);
      for (let x = Math.floor(xL / 12) * 12; x < xR; x += 12) rect(x, Math.max(10, yB), 3, CEIL - Math.max(10, yB), th.stripe);
      // まど（カーテン）・時計・8 色の絵・電気
      for (const [x, y, w, h, col] of [[-62, 36, 26, 46, NAVY], [-61, 37, 24, 44, "#ffffff"], [-59, 39, 20, 40, th.win], [-50, 39, 2, 40, "#ffffff"], [-59, 58, 20, 2, "#ffffff"], [-56, 70, 4, 4, mqDark.matches ? "#fff4c4" : "#f7d03a"], [-65, 34, 5, 50, "#ee82b4"], [-38, 34, 5, 50, "#ee82b4"], [-66, 33, 33, 2, th.wood]] as const) rect(x, y, w, h, col);
      for (const [x, y, w, h, col] of [[38, 52, 22, 16, NAVY], [39, 53, 20, 14, "#ffffff"], ...DYES.map((d, i) => [41 + i * 2, 55, 2, 10, d] as const), [-47, CEIL - 12, 1, 12, NAVY], [-53, CEIL - 18, 13, 6, "#f7d03a"], [-53, CEIL - 18, 13, 1, "#b39a3c"]] as const) rect(x, y, w, h, col);
      img(sprite("clock", () => bake(CLOCK, { k: NAVY, w: "#ffffff" })), 39, 95);
    }
    // つくえ（引き出し）・えんぴつ・けしゴム・切れて落ちた紙
    band(-60, 0, th.desk);
    band(-2, 0, th.wood);
    if (yB < 0) for (const [x, y, w, h, col] of [[-44, -26, 88, 18, th.wood], [-43, -25, 86, 16, th.desk], [-7, -19, 14, 3, th.wood]] as const) rect(x, y, w, h, col);
    band(0, 10, th.top);
    band(9, 10, mix(th.top, NAVY, 0.3));
    if (yB < 30) {
      for (const [x, y, w, h, col] of [[-62, 3, 16, 3, NAVY], [-61, 4, 12, 1, "#f7d03a"], [-49, 4, 2, 1, "#e9c58e"], [-47, 4, 1, 1, NAVY], [44, 4, 9, 5, NAVY], [45, 5, 7, 3, "#ffffff"], [48, 5, 4, 3, "#7fd0f5"]] as const) rect(x, y, w, h, col);
      for (const s of scraps) {
        rect(s.x, s.y, s.w, 1, pap(s.c).f);
        rect(s.x + 1, s.y + 1, s.w, 1, pap(s.c).t);
      }
    }
  }

  function draw(now = clock()) {
    if (!c || !Wd) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.globalAlpha = 1;
    k = S * cam.z;
    [ox, oy] = shake > 0 && !calm() ? [Math.round(Math.sin(now * 0.11) * shake * 1.6 * k), Math.round(Math.cos(now * 0.13) * shake * k)] : [0, 0];
    back(now);
    const topY = LH * tw.sheets.length;
    const top = topOf(tw);
    // ベストの線
    if (prevBest > 0 && phase !== "over" && phase !== "end") {
      const yb = LH * (prevBest + 1);
      for (let x = Math.floor((cam.x - Wd / 2 / k) / 4) * 4; x < cam.x + Wd / 2 / k; x += 4) rect(x, yb, 2, 1, "rgba(76,62,201,0.55)");
      if (Y(yb) > 0 && Y(yb) < Hd) label(`ベスト ${prevBest}`, Wd - 6, Y(yb) - Math.round((9 * Wd) / 360), Math.round((12 * Wd) / 360), "#ffffff", "right");
    }
    // タワー（見えている紙だけ。いちばん上は 落ちてきた所から）
    const land = calm() ? 1 : Math.min(1, (now - landT) / 80);
    for (let i = Math.max(0, Math.floor(cam.y / LH) - 2); i < tw.sheets.length && LH * i < cam.y + Hd / k; i++) {
      const s = tw.sheets[i];
      const top1 = i === tw.sheets.length - 1 && land < 1;
      sheetRects(top1 ? { ...s, x: s.x + landDx * (1 - land) } : s, LH * i + (top1 ? 2 * (1 - land) : 0), rect);
    }
    if (now - flashT < 200) {
      c.globalAlpha = 1 - (now - flashT) / 200;
      rect(top.x, topY - LH, top.w, LH + D, "#ffffff");
      c.globalAlpha = 1;
    }
    // 高さの目もり（ひいた絵）
    if (phase === "over") {
      const lo = Math.min(...tw.sheets.map((s) => s.x));
      for (let m = 10; m <= heightOf(tw); m += 10) {
        rect(lo - 6, LH * (m + 1), 4, 1, NAVY);
        label(String(m), X(lo - 8), Y(LH * (m + 1)), Math.round((13 * Wd) / 360), "#ffffff", "right");
      }
    }
    // しろ（いちばん上の紙に のる。落としたときは、ぴょんと 上へ）
    {
      const h = calm() ? 1 : Math.min(1, (now - hopT) / 340);
      const [tx, ty] = [top.x + top.w / 2, topY];
      const [x, y] = h < 1 ? [hopX + (tx - hopX) * h, hopY + (ty - hopY) * h + 36 * h * (1 - h)] : [tx, ty];
      img(shiroImg(now < faceTill || phase === "over" ? face : "n", top.c), x - 10 + 1.5, y + 1.5 - 1, 20, 20);
    }
    // うごく紙（下の紙の上に、かげ）
    if (phase === "play" || phase === "idle") {
      const x = sliderX(slider, frozen ?? sT);
      const [lo, hi] = [Math.max(x, top.x), Math.min(x + slider.w, top.x + top.w)];
      if (hi > lo) for (let j = 0; j < D; j++) rect(lo + 1 + j, topY + j, hi - lo, 1, "rgba(31,37,71,0.22)");
      sheetRects({ x, w: slider.w, c: slider.c }, topY + 2, rect);
    }
    for (const p of pieces) {
      c.setTransform(k, 0, 0, k, X(p.x), Y(p.y));
      c.rotate(p.r);
      c.drawImage(p.img, -p.img.width / 2, -p.img.height / 2);
      c.setTransform(1, 0, 0, 1, 0, 0);
    }
    // ことば・きらきら
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (now - f.t) / 1000;
      if (age > (f.s ? 1.1 : 0.45)) fx.splice(i, 1);
      if (age < 0 || age > (f.s ? 1.1 : 0.45)) continue;
      if (!f.s) {
        for (let j = 0; j < 10 && !calm(); j++) {
          const a = (j / 10) * Math.PI * 2 + f.x;
          const r = 3 + age * 70;
          rect(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r * 0.6, 1.6 * (1 - age * 2), 1.6 * (1 - age * 2), DYES[j % 8]);
        }
        continue;
      }
      const px = Math.round((((f.big ? 30 : 21) * Wd) / 360) * (calm() || age > 0.12 ? 1 : 0.7 + age * 2.5));
      c.globalAlpha = age < 0.8 ? 1 : 1 - (age - 0.8) / 0.3;
      label(f.s, Wd / 2, Math.max(px, Y(f.y) - (calm() ? 0 : age * 16 * k)), px, f.rainbow ? rainbow() : f.c);
      c.globalAlpha = 1;
    }
  }

  /* ── 時間 ── */

  /** カメラの行き先（いちばん上の紙の まん中・下から 56% の高さ） */
  const target = (top = topOf(tw)) => [Math.max(-30, Math.min(30, top.x + top.w / 2)), Math.max(CAM0, LH * tw.sheets.length + 2 - H * 0.56)] as const;
  const settled = ([tx, ty] = target()) => phase === "over" || phase === "end" || (Math.abs(ty - cam.y) < 0.05 && Math.abs(tx - cam.x) < 0.05);
  const busy = (now: number) => (phase === "play" && !held) || pieces.length > 0 || fx.length > 0 || shake > 0 || !!zoom || now - hopT < 360 || now - landT < 100 || now - flashT < 220 || !settled();
  function kick() {
    if (raf || !c || gone || document.hidden) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!c || gone) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (phase === "play" && !held && !seen && now - shownAt > 1000) hold("away");
    if (phase === "play" && !held && frozen === null) sT += dt;
    shake = Math.max(0, shake - dt / 0.28);
    if (zoom) {
      const p = calm() ? 1 : Math.min(1, (now - zoom.t) / 1100);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      const { a, b } = zoom;
      Object.assign(cam, { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, z: a.z + (b.z - a.z) * e });
      if (p >= 1) zoom = null;
    } else if (phase !== "over" && phase !== "end") {
      const [tx, ty] = target();
      const f = calm() ? 1 : 1 - Math.exp(-dt * 7);
      Object.assign(cam, { x: cam.x + (tx - cam.x) * f, y: cam.y + (ty - cam.y) * f, z: 1 });
    }
    for (const p of pieces) {
      p.t += dt;
      // ひいた絵では、画面の上で 同じ はやさに 見えるように
      p.vy = Math.max((calm() ? -90 : -48) / cam.z, p.vy - (240 / cam.z) * dt);
      p.vx *= 1 - 1.5 * dt;
      p.x += (p.vx + (calm() ? 0 : Math.sin(p.t * 5 + p.ph) * 18)) * dt;
      p.y += p.vy * dt;
      if (!calm()) p.r += (p.vr + Math.cos(p.t * 5 + p.ph) * 2.2) * dt;
    }
    // つくえまで落ちた紙・見えなくなった紙は、つくえの上に のこす
    pieces = pieces.filter((p) => {
      if (p.y > 6 && p.y > cam.y - 30) return true;
      scraps = [...scraps.slice(-39), { x: Math.max(-90, Math.min(90 - p.s.w, p.x - p.s.w / 2)), w: p.s.w, c: p.s.c, y: 2 + Math.floor(rand() * 6) }];
      return false;
    });
    draw(now);
    if (busy(now)) raf = window.requestAnimationFrame(loop);
  }
  /** 押した時刻の、うごく紙の秒（コマとコマの あいだも 見る） */
  const secAt = (ts: number) => sT + (raf ? Math.min(0.05, Math.max(-0.1, (ts - last) / 1000)) : 0);

  /* ── 落とす ── */

  function addPiece(s: Sheet, y: number, dir: number) {
    const el = canvasOf(s.w + D + 1, LH + D);
    const g = el.getContext("2d");
    sheetRects({ ...s, x: 0 }, 0, (x, yy, w, h, col) => {
      if (!g) return;
      g.fillStyle = col;
      g.fillRect(x, LH + D - yy - h, w, h);
    });
    const d = dir || (rand() < 0.5 ? -1 : 1);
    pieces = [...pieces.slice(-9), { img: el, s, x: s.x + s.w / 2, y: y + (LH + D) / 2, vx: dir * (10 + rand() * 12), vy: 8, r: 0, vr: d * (1 + rand() * 1.6), t: 0, ph: rand() * 6 }];
    if (s.w >= 3) ring("swish", 0.08 + Math.min(0.16, s.w / 300), [0], 0, 0.03);
  }
  function dropAt(x: number) {
    const now = clock();
    drops++;
    const was = topOf(tw);
    [hopX, hopY] = [was.x + was.w / 2, LH * tw.sheets.length];
    const k1 = slider.k;
    const { tower, d } = drop(tw, x);
    if (d.cut) addPiece(d.cut, LH * k1 + 2, d.k === "miss" ? 0 : Math.sign(d.off));
    // ことばは 1 つずつ（大きな ことばは のこす）
    fx = fx.filter((f) => !f.s || f.big);
    if (d.k === "miss" || !d.sheet) return miss(now);
    tw = tower;
    const n = heightOf(tw);
    const note = noteOf(k1);
    [landT, landDx, hopT] = [now, d.k === "perfect" ? x - was.x : d.off > 0 ? x - d.sheet.x : 0, now];
    slider = sliderOf(tw);
    sT = 0;
    // つづけて 2 回 押してしまったとき（つぎの紙が まん中に来る はやさの 6 割まで、150ms まで）は 1 回に
    guard = now + Math.min(150, (600 * slider.a) / slider.v);
    const said: string[] = [];
    if (d.k === "perfect") {
      ring("box", 0.3, [note]);
      ring("bell", 0.4, [note + 12]);
      fx.push({ t: now, x: d.sheet.x + d.sheet.w / 2, y: LH * k1 + 2, c: DYES[d.sheet.c] }, { t: now, x: 0, y: LH * k1 + 30, s: tw.streak > 1 ? `ぴったり ×${tw.streak}` : "ぴったり！", c: DYES[d.sheet.c] });
      [flashT, face, faceTill] = [now, d.grew ? "wow" : "happy", now + 700];
      if (!calm()) shake = 1;
      said.push(tw.streak > 1 ? `ぴったり ${nb(tw.streak, "回")} つづいた！` : "ぴったり！");
      if (d.grew) {
        ring("chip", 0.28, [note, note + 4, note + 7, note + 12], 0.05, 0.08);
        fx.push({ t: now + 250, x: 0, y: LH * k1 + 44, s: "おおきく なった！", c: "#ffffff", rainbow: true });
        said.push("紙が 大きく なった。");
      }
    } else {
      ring("box", 0.42, [note]);
      ring("pop", 0.14, [note - 12]);
      if (d.cut && d.cut.w > (d.sheet.w + d.cut.w) * 0.4) [face, faceTill] = ["sad", now + 700];
    }
    said.push(`${nb(n, "だん")}。`);
    if (n % 10 === 0) {
      ring("bell", 0.3, [0, 4, 7, 12], 0.09, 0.18);
      fx.push({ t: now + 120, x: 0, y: LH * k1 + 58, s: n === 30 ? "てんじょう！" : nb(n, "だん！"), c: "#ffffff", big: true, rainbow: true });
      if (n === 30) said.push("てんじょうまで とどいた！");
    }
    if (prevBest > 0 && !passed && n > prevBest) {
      passed = true;
      fx.push({ t: now + 400, x: 0, y: LH * k1 + 44, s: "ベスト こえた！", c: "#f7d03a" });
      said.push("ベストを こえた！");
    }
    // おねがい・ひみつは、覚えておいて あとで渡す（payOut）
    if (n >= 10 && !got10) got10 = owe.track = true;
    if (n >= 30 && !got30) got30 = owe.unlock = true;
    hooks.ui({ n });
    hooks.say(said.join(" "));
    kick();
  }
  function miss(now: number) {
    phase = "end";
    frozen = null;
    [face, faceTill] = ["wow", now + 1e9];
    ring("pluck", 0.32, [7, 5, 4, 0], 0.13, 0.05);
    fx.push({ t: now, x: 0, y: LH * tw.sheets.length + 30, s: "あっ！", c: "#ffffff" });
    commit();
    const n = heightOf(tw);
    result = { n, perf: tw.perfects, better: prevBest > 0 && n > prevBest, first: !hadPlays && prevBest === 0 };
    hooks.ui({ phase: "end" });
    hooks.say("あっ、のらなかった。");
    window.clearTimeout(showT);
    showT = window.setTimeout(show, calm() ? 300 : 700);
    kick();
  }
  /** けっか：タワーが ぜんぶ見えるまで ひく・札・0.8 秒後に おねがいと ひみつ */
  function show() {
    if (!result || gone) return;
    phase = "over";
    fx = [];
    [face, faceTill] = [result.n >= 10 ? "happy" : "n", 0];
    armAt = clock() + 600;
    zoom = { t: clock(), a: { ...cam }, b: framing() };
    hooks.ui({ phase: "over", result, armed: false });
    hooks.say(resultText(result, getRec().best));
    if (result.better) ring("chip", 0.3, [0, 4, 7, 12, 16], 0.08);
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
    armT = window.setTimeout(() => phase === "over" && hooks.ui({ armed: true }), 600);
    kick();
  }
  function framing(): View {
    let [lo, hi] = [-40, 40];
    for (const s of tw.sheets) [lo, hi] = [Math.min(lo, s.x - 14), Math.max(hi, s.x + s.w + D + 8)];
    const span = LH * tw.sheets.length + 28 - CAM0;
    return { x: (lo + hi) / 2, y: CAM0, z: Math.min(1, ((Hd / S) * (1 - frac)) / span, W / (hi - lo)) };
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("tower");
    if (owe.unlock) unlock("tower");
    owe.track = owe.unlock = false;
  }
  /** 記録に入れる（1 回の遊びの とちゅうでも。2 回 数えない） */
  function commit() {
    if (!drops) return;
    const rec = getRec();
    const next: Rec = { v: 1, best: Math.max(rec.best, heightOf(tw)), plays: rec.plays + (counted ? 0 : 1), perfects: rec.perfects + tw.perfects - perfSaved };
    [counted, perfSaved] = [true, tw.perfects];
    if (next.best !== rec.best || next.plays !== rec.plays || next.perfects !== rec.perfects) saveRec(next);
  }
  function start() {
    payOut();
    window.clearTimeout(showT);
    tw = newTower();
    slider = sliderOf(tw);
    [sT, frozen, phase, held, result, zoom] = [0, null, "play", false, null, null];
    [pieces, scraps, fx] = [[], [], []];
    Object.assign(cam, { x: 0, y: CAM0, z: 1 });
    const rec = getRec();
    [prevBest, hadPlays] = [rec.best, rec.plays > 0];
    [got10, got30, passed, counted, drops, perfSaved] = [false, false, false, false, 0, 0];
    [face, faceTill, shownAt] = ["n", 0, clock()];
    guard = shownAt + 250;
    hooks.ui({ phase: "play", n: 0, result: null, armed: false, games: ++games });
    hooks.say("はじまり。紙が 左右に うごくよ。ちょうどいい ときに おしてね。");
    ring("chip", 0.26, [0, 4, 7], 0.06);
    kick();
  }
  function hold(why: Why) {
    frozen = null;
    if (phase !== "play" || held) return false;
    held = true;
    commit();
    payOut();
    hooks.ui({ phase: "held" });
    hooks.say(`${HOLD[why]} おすと つづきから。`);
    draw();
    return true;
  }
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!c || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [Wd, Hd] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    [cv.width, cv.height, S] = [Wd, Hd, Wd / W];
    if (phase === "over" && !zoom) Object.assign(cam, framing());
    draw();
  }
  function near() {
    if (c || gone) return;
    c = cv.getContext("2d");
    if (!c) return;
    font = getComputedStyle(cv).fontFamily || "sans-serif";
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${font}`, "ぴったり！おおきくなったベストこえたてんじょうだんあっ0123456789×").then(() => draw(), () => {});
  }

  const onTheme = () => (cache.clear(), draw());
  const onVis = () => (document.hidden ? hold("hidden") : kick());
  const onBlur = () => hold("hidden");
  const leave = () => (commit(), payOut());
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
      else if (phase === "play" && !held && clock() - shownAt > 1000) hold("away");
    },
    /** 指が ふれた：紙を とめる（はなすと act、なぞると thaw） */
    freeze(ts: number) {
      near();
      if (phase === "play" && !held && frozen === null) frozen = secAt(ts);
    },
    thaw: () => ((frozen = null), kick()),
    /** 押した（stage は遊ぶ所。おしまいの あとは、遊ぶ所では はじめない） */
    act(ts: number, stage: boolean) {
      if (gone) return;
      near();
      const sec = frozen;
      frozen = null;
      if (phase === "idle" || (phase === "over" && !stage)) return void (clock() >= armAt && start());
      if (phase !== "play") return;
      if (held) {
        held = false;
        [shownAt, guard] = [clock(), clock() + 200];
        hooks.ui({ phase: "play" });
        hooks.say("つづきから。");
        return kick();
      }
      if (clock() >= guard) dropAt(sliderX(slider, sec ?? secAt(ts)));
    },
    /** けっかの札の高さ（遊ぶ所に対して）。札の下に タワーが ぜんぶ入るように */
    fit(f: number) {
      frac = Math.min(0.62, Math.max(0.2, f));
      if (phase !== "over") return;
      if (zoom) zoom.b = framing();
      else Object.assign(cam, framing());
      draw();
    },
    destroy() {
      leave();
      gone = true;
      [showT, armT].forEach(window.clearTimeout);
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", leave);
      c = null;
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ phase, held, frozen: frozen !== null, n: heightOf(tw), w: topOf(tw).w, x: topOf(tw).x, streak: tw.streak, perfects: tw.perfects, rec: getRec(), owe: { ...owe }, got10, got30, raf: raf > 0, seen, ready: !!c, cam: { ...cam }, zoom: !!zoom, sT, slider: { x: sliderX(slider, frozen ?? sT), k: slider.k, v: slider.v, a: slider.a }, pieces: pieces.length, spin: pieces.reduce((a, q) => a + Math.abs(q.r), 0), shake, scraps: scraps.length, fx: fx.length, S, Wd, Hd }),
          /** いま、下の紙から off マス ずらして 落とす */
          drop: (off: number) => (phase === "play" && !held ? (dropAt(topOf(tw).x + off), heightOf(tw)) : null),
          perfect: (n: number) => Array.from({ length: n }, () => phase === "play" && !held && (dropAt(topOf(tw).x), true)).filter(Boolean).length,
          miss: () => phase === "play" && !held && (dropAt(topOf(tw).x + topOf(tw).w + 6), true),
          /** n だんの タワーにする（ごほうびは 数えない） */
          height(n: number) {
            if (phase !== "play") start();
            tw = { sheets: [...tw.sheets.slice(0, 1), ...Array.from({ length: n }, (_, i) => ({ x: -32, w: 64, c: i % 8 }))], streak: 0, perfects: 0 };
            [slider, sT, got10, got30] = [sliderOf(tw), 0, n >= 10, n >= 30];
            hooks.ui({ n });
            kick();
            return heightOf(tw);
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

const KEYS = new Set([" ", "Spacebar", "Enter", "ArrowDown"]);
/** 指が これだけ（px）動いたら、ページを うごかす つもり（落とさない） */
const SLOP = 12;

export function SecretTower() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const touch = useRef<{ id: number; x: number; y: number; stage: boolean } | null>(null);
  const lastAct = useRef(-1e9);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), say: (t) => setSaid((s) => (s === t ? `${t} ` : t)) });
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
    if (DEV) wnd.__muchuTower = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuTower;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // はじめた：箱の下が 下のタブに かくれていたら、上の帯に かからない所まで 下へ（上へは うごかさない。上へ うごかすと、右下の［メニュー］が ボタンに かぶるため）
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.games && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.games]);
  // けっかの札が出た：札の下に タワーが入るように ひく
  useEffect(() => {
    const el = cardRef.current;
    const st = stageRef.current;
    if (ui.result && el && st) gameRef.current?.fit((el.offsetTop + el.offsetHeight + 6) / Math.max(1, st.clientHeight));
  }, [ui.result]);

  const press = (e: ReactPointerEvent<HTMLElement>, stage: boolean) => {
    const g = gameRef.current;
    if (!g || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    if (stage && document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
    if (e.pointerType === "mouse") {
      lastAct.current = clock();
      return g.act(e.timeStamp, stage);
    }
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, stage };
    g.freeze(e.timeStamp);
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const t = touch.current;
    if (!t || t.id !== e.pointerId || Math.hypot(e.clientX - t.x, e.clientY - t.y) <= SLOP) return;
    touch.current = null;
    gameRef.current?.thaw();
  };
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    const t = touch.current;
    // マウスは 押したときに もう落とした（このあとの click も 見ない）
    if (e.pointerType === "mouse") lastAct.current = clock();
    if (!t || t.id !== e.pointerId) return;
    touch.current = null;
    // スマホは、指をはなしたときにしか音の用意ができない
    if (!audioReady()) primeAudio();
    lastAct.current = clock();
    gameRef.current?.act(e.timeStamp, t.stage);
  };
  const lost = (e: ReactPointerEvent<HTMLElement>) => {
    if (touch.current?.id !== e.pointerId) return;
    touch.current = null;
    gameRef.current?.thaw();
  };
  // ［おとす］を キー・読み上げで押した（指・マウスは press と up で もう落としている）
  const click = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (clock() - lastAct.current < 700) return;
    primeAudio();
    gameRef.current?.act(e.timeStamp, false);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    const t = e.target as HTMLElement;
    if (!g || e.altKey || e.ctrlKey || e.metaKey || !t.matches(".hs-tw-stage, .hs-tw-drop")) return;
    if (e.key === "Escape") return void (g.hold("stop") && e.preventDefault());
    if (!KEYS.has(e.key)) return;
    e.preventDefault();
    if (e.repeat) return;
    primeAudio();
    lastAct.current = clock();
    g.act(e.timeStamp, false);
  };

  const r = ui.result;
  const best = Math.max(rec.best, ui.n);
  const btn = ui.phase === "idle" ? "スタート" : ui.phase === "held" ? "つづける" : ui.phase === "play" ? "おとす" : "もういちど";

  return (
    <section className="hm-sec hs-tw" aria-labelledby="hs-tw-h">
      <div className="hm-wrap">
        <h2 id="hs-tw-h" className="hm-h2 px-title">
          紙つみ<wbr />タワー
        </h2>
        <p className="hm-lead">
          <span className="keep">ゆれる 紙を、</span>
          <span className="keep">ちょうどいい ときに 落として、</span>
          <span className="keep">高く つもう。</span>
        </p>

        <div className="hs-tw-game">
          <div ref={boxRef} className="hs-tw-box" onKeyDown={key} onKeyUp={(e) => e.key === " " && e.preventDefault()}>
            <div className="hs-tw-hud">
              <p className="hs-tw-n"><b>{ui.n}</b>{"\u00a0だん"}</p>
              {best > 0 && <p className="hs-tw-best">{`ベスト\u00a0${best}\u00a0だん`}</p>}
            </div>
            <div
              ref={stageRef} className="hs-tw-stage" tabIndex={0} role="group" aria-label="紙つみタワーの 遊ぶ所（おすと、紙が 落ちる）" aria-describedby="hs-tw-keys"
              onPointerDown={(e) => press(e, true)} onPointerMove={move} onPointerUp={up} onPointerCancel={lost} onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`紙つみタワーの 絵。いま ${nb(ui.n, "だん")}。しろが いちばん上の 紙に のっている`} />
              {(ui.phase === "idle" || ui.phase === "held") && <span className="hs-tw-tip" aria-hidden="true">{ui.phase === "idle" ? "おすと スタート" : "おすと つづき"}</span>}
              {r && (
                <div ref={cardRef} className="hs-tw-card" role="group" aria-label="けっか">
                  <p className="hs-tw-card-t px-title"><b>{r.n}</b>{"\u00a0だん！"}</p>
                  <p className="hs-tw-cmp">{`${compareOf(r.n)}！`}</p>
                  <p className="hs-tw-tags">
                    {r.better ? <em>ベスト こうしん！</em> : r.first ? <em>はじめての きろく</em> : <span className="keep">{`ベスト\u00a0${best}\u00a0だん`}</span>}
                    {r.perf > 0 && <span className="keep">{`ぴったり\u00a0${r.perf}\u00a0回`}</span>}
                  </p>
                </div>
              )}
            </div>
            <button
              type="button" className="hs-tw-drop" aria-disabled={ui.phase === "end" || (ui.phase === "over" && !ui.armed) || undefined}
              onPointerDown={(e) => press(e, false)} onPointerMove={move} onPointerUp={up} onPointerCancel={lost} onClick={click} onContextMenu={(e) => e.preventDefault()}
            >
              {btn}
            </button>
          </div>

          <div className="hs-tw-side">
            <ol className="hs-tw-how" aria-label="あそびかた">
              {HOW.map(([rows, t]) => (
                <li key={t}><Pixels rows={rows} size={rows[0].length * 3} /><span>{t}</span></li>
              ))}
            </ol>
            <p className="hs-tw-rec">
              {(rec.plays ? [`ベスト ${nb(rec.best, "だん")}`, `あそんだ ${nb(rec.plays, "回")}`, `ぴったり ${nb(rec.perfects, "回")}`] : ["ベスト：未プレイ"]).map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
            <SoundSwitch />
            <p id="hs-tw-keys" className="hs-tw-keys">
              {["キーボードでも あそべます", "（スペースか Enter で おとす、", "Esc で とめる）"].map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
