"use client";

/*
 * 白紙たけとんぼ（ひみつのホーム）。v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
 * 白い 紙の たけとんぼを、てのひらで こすって まわして とばし、おちてきたら 手で うけとめる。うごきは secret-taketombo-engine.ts
 * - まわす：空の 絵を よこに こする（むきが かわる たびに まわる。はやいほど たくさん）・← → を こうごに・［くるくる］を なんども。
 *   いきおいの めもり（8 色。ド〜ド の 音）が たまる。はなす（↑・スペース・Enter・［とばす］）と とぶ。さいごの ひとこすりが はやいと「ちょうど いい！」
 * - とぶ：いきおいで 上がり、風（はたで わかる。なげる たびに かわる）で ながされ、まわりながら おりてくる。
 *   手を うごかして（よこに なぞる・マウスは のせるだけ・← →・［◀］［▶］）うけとめると「キャッチ！」で れんぞくが ふえる。おとすと「ぽとっ」で 0 から
 * - たのしい こと：10・30・50 m の 雲・とおりすぎる とり・ふうせん（あたると パン！で もっと 上へ）・はねの 色（8 色と にじ。まわると まざる）・
 *   たまに 金の たけとんぼ・びゅうと 吹く 風と はっぱ・しろの おうえん・50 m より 上は「くもの うえ」（カメラが ついていく。おひさまと ひこうき）
 * - ごほうび（どれも その 字が 出て 0.8 秒あと。それより 早く ページを はなれたら その とき）：キャッチ → track("taketombo")・
 *   5 回 つづけて キャッチ → unlock("taketombo")（はじめての ときだけ コイン 2）・はじめて 10・30・50 m に とどいたら コイン 1 ずつ
 * - 記録は その端末だけ（localStorage の muchu-taketombo。{ v: 1, best, streakBest, color, paid }）。残せない ブラウザでも 遊べる
 * - こするのは 空の 絵（touch-action: none）で おした 指だけ。ページの ほかで はじめた スクロールや、たてに なぞる だけでは まわらない・とばない
 * - コマを 回すのは うごいている あいだだけ。ほかの タブ・白紙の 演出・絵が かくれたら 止める（おすと つづき）。近づくまで 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuTaketombo（state・throw(いきおい)・autoCatch(on)・freeze(on)・step(秒)・wind(m/秒)・gold・balloon(高さ)・bird(高さ)・aim(x)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { aim, DT, EDGE, HALF, HAND_Y, launch, MARKS, MIN_SPIN, newWorld, rub, step, windNow, type Ev, type World } from "./secret-taketombo-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-taketombo.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** 確かめる用に まとめて すすめる ときは 音を 出さない */
let hush = false;
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (!hush && getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, at + i * gap));
}

/* ───── その端末だけの記録（localStorage の muchu-taketombo） ───── */

const KEY = "muchu-taketombo";
/** best：いちばん 高く（m）・streakBest：つづけて キャッチした いちばん・color：はねの 色（0 白・1〜8 赤〜ピンク・9 にじ）・paid：コインを わたした しるし */
type Rec = { v: 1; best: number; streakBest: number; color: number; paid: string[] };
const NO_REC: Rec = { v: 1, best: 0, streakBest: 0, color: 0, paid: [] };
const PAYS = ["h10", "h30", "h50", "s5"];
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const int = (n: unknown, hi: number) => (typeof n === "number" && Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(0, n))) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const paid: unknown[] = Array.isArray(o.paid) ? o.paid : [];
    return { v: 1, best: int(o.best, 999), streakBest: int(o.streakBest, 9999), color: int(o.color, 9), paid: PAYS.filter((p) => paid.includes(p)) };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(p: Partial<Rec>) {
  const next = { ...getRec(), ...p };
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    recNow = readRec();
    f();
  };
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 色・形 ───── */

const NAVY = "#1f2547";
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const PEN_NAMES = ["白", "赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク", "にじ"];
const PEN_BG = ["#ffffff", ...HEX, `conic-gradient(${HEX.join(", ")}, ${HEX[0]})`];
/** 2 まいの はねの 色（ねもと → さき の 4 つ）。にじは 4 色ずつ・金は 金色 */
function wingsOf(c: number, gold: boolean): string[][] {
  if (gold) return [["#f39a2b", "#f7d03a", "#ffe98a", "#f7d03a"], ["#f39a2b", "#f7d03a", "#ffe98a", "#f7d03a"]];
  if (c === 9) return [HEX.slice(0, 4), HEX.slice(4)];
  const x = c > 0 && c < 9 ? HEX[c - 1] : "#ffffff";
  return [[x, x, x, x], [x, x, x, x]];
}
const rgbOf = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hexOf = (v: number[]) => `#${v.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
/** まわると 見える 色（はねの 色を まぜて、少し 白く） */
function blendOf(ws: string[][]) {
  const all = ws.flat().map(rgbOf);
  return hexOf([0, 1, 2].map((k) => (all.reduce((s, v) => s + v[k], 0) / all.length) * 0.75 + 255 * 0.25));
}
const mix = (a: string, b: string, k: number) => hexOf(rgbOf(a).map((v, i) => v + (rgbOf(b)[i] - v) * k));

/** 小さな 絵：横 120・たて 160 マス、1 m は 8 マス（見えるのは 15 m × 20 m） */
const [VW, VH, P] = [120, 160, 8];
/** はねの ながさ（マス）・ぼうの ながさ・しろと はたの 所（m）・ふだんの 見る 所の 下（m。地面の 手前も 少し 見える） */
const [RW, STICK, SHIRO_X, FLAG_X, REST] = [8, 13, -5.4, 5.6, -3];
type Pal = Record<"sky" | "high" | "rule" | "grass" | "hill", string>;
const LIGHT: Pal = { sky: "#eef7ff", high: "#cbe3fa", rule: "#dbebf9", grass: "#d3efd5", hill: "#e3efdc" };
const DARK: Pal = { sky: "#dfe9f4", high: "#bcd3ec", rule: "#cfdfef", grass: "#c1e0c4", hill: "#d1dfca" };
/** めじるしの 雲（[x m, 大きさ]。10・30・50 m）・かざりの 雲（x, y m, 大きさ） */
const LAYERS: readonly (readonly (readonly [number, number])[])[] = [
  [[-5.2, 0.8], [-0.6, 0.95], [4.6, 0.8]],
  [[-4.4, 1], [1.2, 0.8], [5.6, 1]],
  [[-6.4, 1.15], [-2.4, 1.25], [1.8, 1.15], [6, 1.25]],
];
const DECOR: readonly (readonly [number, number, number])[] = [[-3.6, 6.6, 0.5], [4.4, 15.6, 0.55], [-4.9, 21, 0.6], [2.6, 25.8, 0.5], [-1.6, 39, 0.7], [5, 44, 0.55], [-4.2, 63, 0.75], [3.6, 72, 0.6]];
const BIRD = [["k.....k", ".k...k.", "..k.k..", "...k..."], [".......", "kk...kk", "..kkk..", "...k..."]];
const PLANE = ["....kk.....", "....kwk....", "kkkkkwwkkkk", "kwwwwwwwwwk", ".kkkkwwkkk.", "....kwk....", "....kk....."];
/** 左の てのひら（右が ぼう。おやゆびは そと）。右は うらがえす */
const PALM = ["...kkk..", "..kwwwk.", "..kwwwk.", "..kwwwk.", ".kkwwwk.", "kwkwwwk.", "kwkwwwk.", "kwwkwwk.", ".kwwwwk.", ".kwwwwk.", "..kwwk..", "..kllk.."];
const MAP: Record<string, string> = { k: NAVY, w: "#ffffff", l: "#c9d3e6" };
const SAY_CATCH = ["ナイス キャッチ！", "じょうず！", "やったね！"];
const SAY_MISS = ["おしい！", "どんまい！", "つぎ いこう！"];

/* ───── 遊びの 中身（canvas に 描く） ───── */

type Phase = "ready" | "fly" | "back";
type Ui = { phase: Phase; held: boolean; pips: number; streak: number; tries: number; wind: number };
const UI0: Ui = { phase: "ready", held: false, pips: 0, streak: 0, tries: 0, wind: 0 };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; hud(h: string): void };
type Game = ReturnType<typeof createGame>;
/** ことば（x は m。row が あれば 画面の その 高さ（0〜1）に 出す。なければ y m の 所）。のぼる あいだ たけとんぼは 画面の 上 3 分の 1 あたりに いるので、とちゅうの ことばは 下に 出す */
type Pop = { t: number; s: string; x: number; y: number; c: string; big?: boolean; row?: number };
/** こまかい もの（きらきら・ふうせんの かけら・紙ふぶき・はっぱ・すなけむり）。x・y は m */
type Bit = { t: number; x: number; y: number; vx: number; vy: number; c: string; k: "spark" | "shard" | "conf" | "leaf" | "dust"; life: number };
/** おした 指（kind：おした とき 手の 中なら rub、とんでいれば aim。sx・st：いまの ひとこすりの はじめ・ext：いちばん はしまで 行った 所） */
type Finger = { kind: "rub" | "aim"; sx: number; st: number; ext: number; extT: number; dir: number; mid: number; moved: number; strokes: number };
type Why = "stop" | "hidden" | "away" | "show";
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "空の 絵が 見えなくなったので、とめました。", show: "白紙の演出が はじまったので、とめました。" };
const windText = (v: number) => (Math.abs(v) < 0.2 ? "かぜは ない" : `かぜが ${v > 0 ? "みぎ" : "ひだり"}へ ${Math.abs(v) > 0.9 ? "つよく" : "よわく"} ふいている`);

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => layout());
  let art: { c: CanvasRenderingContext2D; g: CanvasRenderingContext2D; font: string } | null = null;
  /** S：小さな 絵 1 マスが 何 ピクセルか・D：画面の こまかさ */
  let [S, D, gone, held, seen] = [1, 1, false, false, true];
  const cache = new Map<string, HTMLCanvasElement>();
  const sprite = (key: string, make: () => HTMLCanvasElement) => cache.get(key) ?? (cache.set(key, make()).get(key) as HTMLCanvasElement);
  const w: World = newWorld(1 + Math.floor(rand() * 2 ** 30));
  let color = getRec().color;
  /** gt：遊びの 時計（止めた あいだは すすまない）・cam：見る 所の 下（m）・rubX：こする 手の ずれ（-1〜1） */
  let [gt, raf, last, acc, payT, cost, cam, rubX, hudT, tickT] = [0, 0, 0, 0, 0, 0, REST, 0, 0, 0];
  let [streak, tries, pips, autoOn, startBest, bonusSeen] = [0, 0, 0, false, 0, false];
  /** さいごの ひとこすり（時・はやさ・どこから） */
  let lastRub = { t: -9e9, spd: 0, src: "" };
  let lastKey = "";
  let shiro = { s: "", t: -9, hop: -9 };
  const fingers = new Map<number, Finger>();
  const moves = new Set<string>();
  const pops: Pop[] = [];
  const bits: Bit[] = [];
  const streaks: number[] = [];
  const due: { at: number; f: () => void }[] = [];
  const owe = { track: false, unlock: false, coins: 0 };
  const flying = () => w.mode !== "hold";

  /* ── 絵 ── */

  const canvasOf = (cw: number, ch: number) => Object.assign(document.createElement("canvas"), { width: cw, height: ch });
  /** 1 マス 1 ピクセルの 絵（edge が あれば ぬった 所の まわりに ふち） */
  function bake(bw: number, bh: number, at: (x: number, y: number) => string | undefined, edge?: string) {
    const el = canvasOf(bw, bh);
    const g = el.getContext("2d");
    const img = g?.createImageData(bw, bh);
    if (!g || !img) return el;
    const a = Array.from({ length: bw * bh }, (_, i) => at(i % bw, Math.floor(i / bw)));
    const full = (x: number, y: number) => x >= 0 && y >= 0 && x < bw && y < bh && a[y * bw + x] !== undefined;
    for (let i = 0; i < bw * bh; i++) {
      const x = i % bw;
      const y = Math.floor(i / bw);
      const col = a[i] ?? (edge && (full(x + 1, y) || full(x - 1, y) || full(x, y + 1) || full(x, y - 1)) ? edge : undefined);
      if (col) img.data.set([...rgbOf(col), 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    return el;
  }
  const rows = (r: readonly string[], key: string, flip = false) => sprite(key, () => bake(r[0].length, r.length, (x, y) => MAP[r[y][flip ? r[0].length - 1 - x : x]]));
  const cloudImg = (z: number) =>
    sprite(`c${z}`, () => {
      const cs = ([[16, 20, 10], [30, 14, 12], [45, 17, 11], [57, 21, 8], [8, 23, 7]] as const).map(([x, y, r]) => [x * z, y * z, r * z] as const);
      const inside = (x: number, y: number) => y + 0.5 < 27 * z && cs.some(([cx, cy, r]) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < r * r);
      return bake(Math.ceil(68 * z), Math.ceil(30 * z), (x, y) => (inside(x, y) ? (y + 0.5 > 22 * z ? "#e4eef9" : "#ffffff") : undefined), NAVY);
    });
  const balloonImg = (c: number) =>
    sprite(`b${c}`, () =>
      bake(13, 15, (x, y) => {
        const [dx, dy] = [x - 6, y + 0.5 - 7];
        if ((dx / 4.8) ** 2 + (dy / 5.6) ** 2 < 1) return dx < -1 && dx > -3.5 && dy < -1.5 && dy > -4.5 ? "#ffffff" : HEX[c];
        return y === 13 && Math.abs(dx) < 1.2 ? HEX[c] : undefined;
      }, NAVY),
    );
  const sunImg = () =>
    sprite("sun", () =>
      bake(29, 29, (x, y) => {
        const r = Math.hypot(x - 14, y - 14);
        const a = ((Math.atan2(y - 14, x - 14) / Math.PI) * 6 + 12) % 1;
        return r < 7 ? (r < 3 && x < 14 && y < 14 ? "#fff6c9" : "#f7d03a") : r > 9.5 && r < 13 && (a < 0.2 || a > 0.8) ? "#f39a2b" : undefined;
      }, NAVY),
    );
  /** とおくの 丘（よこ 1 まい。上の ふちだけ 少し こく） */
  const hillsImg = (col: string) =>
    sprite(`hills${col}`, () =>
      bake(VW, 26, (x, y) => {
        const top = 26 - Math.round((1.6 + 0.9 * Math.sin(x * 0.07 + 1) + 0.5 * Math.sin(x * 0.19)) * P);
        return y > top ? col : y === top ? "#a9c79f" : undefined;
      }),
    );

  /* ── 描く ── */

  function layout() {
    if (!art) return;
    const r = cv.getBoundingClientRect();
    if (r.width < 40) return;
    D = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * D);
    cv.height = Math.round(r.height * D);
    S = cv.width / VW;
    draw();
  }
  /** 見える 大きさの 字（x・y は canvas の 点。size は 小さな 絵の マス） */
  function text(s: string, x: number, y: number, size: number, fill: string, a = 1, align: CanvasTextAlign = "center") {
    if (!art) return;
    const { c, font } = art;
    const px = Math.round(Math.max(11 * D, size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: align, textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.28), strokeStyle: NAVY, fillStyle: fill, globalAlpha: a });
    const half = c.measureText(s).width / 2 + 4;
    const X = align === "center" ? Math.min(cv.width - half, Math.max(half, x)) : x;
    const Y = Math.min(cv.height - px * 0.7, Math.max(px * 0.7, y));
    c.strokeText(s, X, Y);
    c.fillText(s, X, Y);
    c.globalAlpha = 1;
  }
  /** しろの ふきだし（しろの 上。入らなければ よこへ ずらす） */
  function speech(s: string, x: number, y: number) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.round(Math.max(11 * D, 6 * S));
    c.font = `${px}px ${font}`;
    const bw = c.measureText(s).width + px;
    const bh = px * 1.6;
    const X = Math.min(cv.width - bw / 2 - 4, Math.max(bw / 2 + 4, x));
    Object.assign(c, { fillStyle: "#ffffff", strokeStyle: NAVY, lineWidth: Math.max(2, S * 0.7), textAlign: "center", textBaseline: "middle" });
    c.beginPath();
    if (c.roundRect) c.roundRect(X - bw / 2, y - bh, bw, bh, bh / 2);
    else c.rect(X - bw / 2, y - bh, bw, bh);
    c.fill();
    c.stroke();
    c.fillStyle = NAVY;
    c.fillText(s, X, y - bh / 2 + px * 0.05);
  }
  function draw() {
    if (!art || S < 0.2) return;
    const t0 = clock();
    const { c, g } = art;
    const pal = mqDark.matches ? DARK : LIGHT;
    const t = calm() ? 0 : gt;
    const camPx = cam * P;
    const iy = Math.floor(camPx);
    const X = (x: number) => Math.round(VW / 2 + x * P);
    const R = (y: number) => Math.round(VH + 1 + iy - y * P);
    const SY = (y: number) => (VH + camPx - y * P) * S;
    const top = cam + (VH + 2) / P;
    const rect = (x: number, y: number, rw: number, rh: number, col: string) => {
      g.fillStyle = col;
      g.fillRect(x, y, rw, rh);
    };
    const put = (el: HTMLCanvasElement, x: number, y: number) => g.drawImage(el, Math.round(x - el.width / 2), Math.round(y - el.height / 2));
    const line = (x0: number, y0: number, x1: number, y1: number, lw: number, col: string | ((u: number) => string)) => {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= n; i++) rect(Math.round(x0 + ((x1 - x0) * i) / n) - (lw >> 1), Math.round(y0 + ((y1 - y0) * i) / n) - (lw >> 1), lw, lw, typeof col === "string" ? col : col(i / n));
    };
    g.globalAlpha = 1;
    // 空（たかいほど 少し こく）・罫線（2 m ごと）・おひさま・ひこうき
    rect(0, 0, VW, VH + 2, mix(pal.sky, pal.high, clamp01((cam - 18) / 36)));
    for (let y = Math.ceil(cam / 2) * 2; y < top; y += 2) rect(0, R(y), VW, 1, pal.rule);
    if (cam > 24) {
      g.globalAlpha = clamp01((cam - 24) / 16);
      put(sunImg(), VW - 22, 22);
      g.globalAlpha = 1;
    }
    if (cam > 44) put(rows(PLANE, "plane"), Math.round(VW + 20 - ((t * 9) % (VW + 50))), 44);
    // かざりの 雲・めじるしの 雲（10・30・50 m）
    for (const [x, y, z] of DECOR) if (y > cam - 4 && y < top + 4) put(cloudImg(z), X(x), R(y));
    MARKS.forEach((m, i) => {
      if (m > cam - 6 && m < top + 4) for (const [x, z] of LAYERS[i]) put(cloudImg(z), X(x), R(m));
    });
    // 風の すじ（とんでいる あいだ）
    const wn = windNow(w);
    if (flying() && Math.abs(wn) > 0.2 && !calm()) {
      g.globalAlpha = Math.min(0.8, Math.abs(wn) / 2.2);
      for (let i = 0; i < streaks.length; i += 2) rect(Math.round(streaks[i]), Math.round(streaks[i + 1]), Math.round(3 + Math.abs(wn) * 3), 1, HEX[4]);
      g.globalAlpha = 1;
    }
    // とおくの 丘・地面・花・しろ・はた
    const ground = R(0);
    if (ground < VH + 30) {
      g.drawImage(hillsImg(pal.hill), 0, ground - 26);
      rect(0, ground, VW, VH + 2 - ground, pal.grass);
      rect(0, ground, VW, 2, "#7ccf98");
      rect(0, ground, VW, 1, NAVY);
      for (let i = 0; i < 16; i++) {
        const [fx, fy] = [(5 + i * 29) % VW, ground + 4 + ((i * 7) % 17)];
        if (i % 2) rect(fx, fy, 1, 1, HEX[i % 8]);
        else rect(fx, fy, 3, 1, "#9fd9ad");
      }
      const hop = gt - shiro.hop < 0.9 && !calm() ? Math.round(Math.abs(Math.sin((gt - shiro.hop) * 10)) * 3) : 0;
      g.drawImage(rows(SPRITES.shiro, "shiro"), X(SHIRO_X) - 9, ground - 18 - hop);
      // はた（風の むき。つよいほど よこに のびる。うごいている ときだけ はためく）
      const fx = X(FLAG_X);
      const fy = R(3.4);
      rect(fx, fy, 1, ground - fy, NAVY);
      const u = clamp01(Math.abs(wn) / 1.4);
      if (u < 0.15) {
        rect(fx + 1, fy, 3, 7, NAVY);
        rect(fx + 1, fy + 1, 2, 5, HEX[0]);
      } else {
        const len = 4 + Math.round(5 * u);
        const flap = Math.floor(t * 7) % 2;
        for (let i = 0; i < len; i++) {
          const x = wn > 0 ? fx + 1 + i : fx - 1 - i;
          const dy = (i + flap) % 3 === 0 ? 1 : 0;
          rect(x, fy + dy, 1, 5 - Math.floor(i / 4), NAVY);
          if (i < len - 1) rect(x, fy + dy + 1, 1, 3 - Math.floor(i / 4), HEX[0]);
        }
      }
    }
    // ふうせん（ひもつき）・とり
    const b = w.balloon;
    if (b?.on) {
      const by = R(b.y + Math.sin(gt * 2) * 0.15);
      const bx = X(b.x);
      put(balloonImg(b.c), bx, by);
      for (let i = 0; i < 7; i++) rect(bx + ((i >> 1) % 2), by + 7 + i, 1, 1, NAVY);
    }
    const bd = w.bird;
    if (bd && w.t >= bd.at) {
      const f = Math.floor(t * (bd.scared >= 0 ? 14 : 6)) % 2;
      put(rows(BIRD[f], `bird${f}`), X(bd.x), R(bd.y + Math.sin(t * 3) * 0.2));
    }
    // かげ（地面が 見える とき）
    if (flying() && w.mode !== "ground" && ground < VH + 2) {
      const k = clamp01(1 - w.y / 16);
      g.globalAlpha = 0.12 + 0.18 * k;
      rect(X(w.x) - 2 - Math.round(3 * k), ground + 1, 5 + Math.round(6 * k), 2, NAVY);
      g.globalAlpha = 1;
    }
    // 手（うで・てのひら）と たけとんぼ
    const holding = w.mode === "hold";
    const hx = X(w.hx) + (holding ? Math.round(rubX * 2) : 0);
    const hub = R(HAND_Y);
    const handsIn = hub < VH + 26;
    const gap = holding ? 0 : 3;
    if (handsIn)
      for (const s of [-1, 1]) {
        const ax = hx + s * (gap + 5);
        line(ax, hub + 13, ax + s * 10, VH + 4, 7, NAVY);
        line(ax, hub + 13, ax + s * 10, VH + 4, 5, "#9fd3f3");
      }
    const ws = wingsOf(color, w.gold);
    const disc = blendOf(ws);
    const blur = clamp01((w.spin - 0.3) / 0.45) * (calm() ? 0.6 : 0.85);
    const copter = (cx: number, cy: number, tilt: number) => {
      const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
      const rot = (ux: number, uy: number): [number, number] => [cx + ux * ct - uy * st, cy + ux * st + uy * ct];
      const [ex, ey] = rot(0, STICK);
      line(cx, cy, ex, ey, 3, NAVY);
      line(cx, cy + 1, ex, ey, 1, "#c99a52");
      const tips = [0, 1].map((j) => rot(Math.cos(w.ang + j * Math.PI) * RW, Math.sin(w.ang + j * Math.PI) * RW * 0.32));
      g.globalAlpha = 1 - blur * 0.55;
      for (const [x, y] of tips) line(cx, cy, x, y, 4, NAVY);
      tips.forEach(([x, y], j) => line(cx, cy, x, y, 2, (v) => ws[j][Math.min(3, Math.floor(v * 4))]));
      g.globalAlpha = 1;
      if (blur > 0) {
        // まわっている：まざった 色の 円ばん（ななめから 見た 形）と うすい ふち
        const [rx, ry, ox, oy] = [RW + 1, Math.floor(RW * 0.32 + 1.5), Math.round(cx), Math.round(cy)];
        g.globalAlpha = blur * 0.8;
        for (let dy = -ry; dy <= ry; dy++) {
          const half = Math.round(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2));
          rect(ox - half, oy + dy, half * 2 + 1, 1, disc);
        }
        g.globalAlpha = blur * 0.6;
        let prev = "";
        for (let i = 0; i < 56; i++) {
          const a = (i / 56) * Math.PI * 2;
          const [px, py] = [Math.round(ox + Math.cos(a) * (rx + 0.7)), Math.round(oy + Math.sin(a) * (ry + 0.7))];
          if (`${px},${py}` !== prev) rect(px, py, 1, 1, NAVY);
          prev = `${px},${py}`;
        }
        g.globalAlpha = 1;
      }
      rect(Math.round(cx) - 1, Math.round(cy) - 1, 3, 3, NAVY);
      rect(Math.round(cx), Math.round(cy), 1, 1, w.gold ? "#fff6c9" : "#c99a52");
      if (w.gold && !calm())
        for (let i = 0; i < 3; i++) {
          const a = gt * 3 + i * 2.1;
          rect(Math.round(cx + Math.cos(a) * (RW + 3)), Math.round(cy - 4 + Math.sin(a * 1.3) * 5), 1, 1, i % 2 ? "#ffffff" : "#f7d03a");
        }
    };
    if (holding) copter(hx, hub, 0);
    else if (w.mode === "ground") copter(X(w.x), R(w.y) - 3, (w.gx > w.hx ? 1 : -1) * 1.3);
    else copter(X(w.x + (calm() ? 0 : Math.sin(gt * 3.1) * 0.12)), R(w.y), w.mode === "back" || calm() ? 0 : Math.sin(gt * 2.3) * 0.06 + w.vx * 0.05);
    if (handsIn)
      for (const s of [-1, 1]) {
        const img = rows(PALM, `palm${s}`, s > 0);
        g.drawImage(img, s < 0 ? hx - gap - img.width : hx + 1 + gap, hub + 3 + (holding ? Math.round(s * rubX) : 0));
      }
    // 雲の 中を とおる とき（もくもく）
    if (flying())
      for (const m of MARKS)
        if (Math.abs(w.y - m) < 1.1) {
          g.globalAlpha = 0.8 * (1 - Math.abs(w.y - m) / 1.1);
          put(cloudImg(0.45), X(w.x), R(m) + 1);
          g.globalAlpha = 1;
        }
    // こまかい もの
    for (const p of bits) {
      const a = gt - p.t;
      if (a < 0) continue;
      const k = p.k;
      const grav = k === "shard" ? 9 : k === "conf" ? 3 : k === "dust" ? -1 : 0;
      const x = p.x + p.vx * a + (k === "leaf" ? Math.sin(a * 6 + p.vy) * 0.3 : 0);
      const y = p.y + (k === "leaf" ? Math.sin(a * 4 + p.vy) * 0.6 : p.vy * a - (grav * a * a) / 2);
      g.globalAlpha = k === "spark" || k === "dust" ? clamp01(1 - a / p.life) : 1;
      const wide = (k === "leaf" || k === "conf") && Math.floor(a * 10 + p.vy) % 2 === 0;
      rect(X(x), R(y), wide || k === "spark" ? 2 : 1, wide ? 1 : 2, p.c);
    }
    g.globalAlpha = 1;
    // 手が 見えない（たかい 所を 見ている）：下の はしに 手の しるし
    if (!handsIn) {
      const mx = X(w.hx);
      g.drawImage(rows(PALM, "palm-1"), mx - 11, VH - 5);
      g.drawImage(rows(PALM, "palm1", true), mx + 4, VH - 5);
    }
    // 大きく して 写す（1 マスより 細かい ずれも 合わせて なめらかに）
    c.imageSmoothingEnabled = false;
    c.drawImage(g.canvas, 0, (camPx - iy - 1) * S, VW * S, (VH + 2) * S);
    // ここからは 見える 大きさの 字（10 m ごとの 高さ・ことば・しろの ふきだし）
    for (let y = Math.ceil(Math.max(1, cam) / 10) * 10; y < top; y += 10) text(nb(y, "m"), 3 * S, SY(y) - 4 * S, 4.8, y >= 50 ? HEX[2] : "#ffffff", 1, "left");
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i];
      const a = gt - p.t;
      const life = p.big ? 1.6 : 1.1;
      if (a > life) pops.splice(i, 1);
      else if (a >= 0) {
        const rise = calm() ? 0 : a * (p.big ? 4 : 10) * S;
        text(p.s, (VW / 2 + p.x * P) * S, (p.row === undefined ? SY(p.y) : cv.height * p.row) - rise, p.big ? 10 : 7, p.c, a < life - 0.35 ? 1 : 0.45);
      }
    }
    if (shiro.s && gt - shiro.t < 1.8 && ground < VH) speech(shiro.s, (VW / 2 + SHIRO_X * P + 6) * S, (ground - 21 + camPx - iy - 1) * S);
    cost = clock() - t0;
  }

  /* ── 時間（1/120 秒ずつ。止めた あいだは すすまない） ── */

  const camGoal = () => (flying() && w.mode !== "back" ? Math.max(REST, w.y - 10.5) : REST);
  const busy = () =>
    !held && (flying() || w.spin > 0 || Math.abs(w.tx - w.hx) > 0.004 || bits.length > 0 || pops.length > 0 || moves.size > 0 || Math.abs(cam - camGoal()) > 0.01 || Math.abs(rubX) > 0.02 || gt - shiro.t < 1.85 || gt - shiro.hop < 0.95);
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
    for (acc += dt; acc >= DT; acc -= DT) tick();
    if (now - hudT > 100 && (w.mode === "up" || w.mode === "down")) {
      hudT = now;
      hooks.hud(nb(Math.max(0, Math.floor(w.y)), "m"));
    }
    draw();
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }
  function tick() {
    gt += DT;
    // ← → や ［◀］［▶］を おしている あいだ 手が うごく。確かめる用の 自動キャッチ
    const md = (moves.has("L") || moves.has("bL") ? -1 : 0) + (moves.has("R") || moves.has("bR") ? 1 : 0);
    if (md) aim(w, w.tx + md * 8 * DT);
    if (autoOn && (w.mode === "up" || w.mode === "down")) aim(w, w.x + w.vx * 0.25);
    step(w);
    for (const e of w.ev.splice(0)) happen(e);
    cam += (camGoal() - cam) * (1 - Math.exp(-6 * DT));
    if (rubX !== 0 && clock() - lastRub.t > 150) rubX = Math.abs(rubX) < 0.02 ? 0 : rubX * Math.exp(-10 * DT);
    for (let i = bits.length - 1; i >= 0; i--) if (gt - bits[i].t > bits[i].life) bits.splice(i, 1);
    // 手の 中で こすらずに いると いきおいが へる（めもりも へる）
    if (w.mode === "hold") {
      const n = Math.min(8, Math.round(w.spin * 8));
      if (n !== pips) hooks.ui({ pips: (pips = n) });
    }
    // 風の すじ（見えている 所に 8 本。風に のって ながれる）
    if (flying() && !calm()) {
      if (!streaks.length) for (let i = 0; i < 8; i++) streaks.push(((i * 37) % VW) + 0.5, 12 + ((i * 53) % (VH - 40)));
      const v = windNow(w) * P * 2.4 * DT;
      for (let i = 0; i < streaks.length; i += 2) {
        streaks[i] += v;
        if (streaks[i] > VW + 4 || streaks[i] < -10) {
          streaks[i] = v > 0 ? -8 : VW + 2;
          streaks[i + 1] = 10 + ((streaks[i + 1] * 7.3 + gt * 31) % (VH - 40));
        }
      }
    }
    // ぶんぶん（とんでいる あいだ。まわる はやさで 間が かわる）
    if ((w.mode === "up" || w.mode === "down") && (tickT -= DT) <= 0) {
      tickT = 0.09 + 0.3 * (1 - w.spin);
      ring("pop", 0.05, [w.mode === "up" ? -8 : -12]);
    }
  }

  /* ── できごと ── */

  const pop = (s: string, x: number, y: number, c = "#ffffff", o: Partial<Pop> = {}) => void pops.push({ t: gt, s, x, y, c, ...o });
  const burst = (k: Bit["k"], x: number, y: number, n: number, col: (i: number) => string, sp = 6, life = 0.6) => {
    for (let i = 0; i < (calm() ? Math.min(n, 4) : n); i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.4;
      bits.push({ t: gt, x, y, vx: Math.cos(a) * sp * (0.5 + rand() * 0.5), vy: Math.sin(a) * sp * (0.5 + rand() * 0.5) + (k === "conf" ? 4 : 0), c: col(i), k, life });
    }
  };
  const cheer = (s: string, hop = false) => {
    shiro = { s, t: gt, hop: hop ? gt : shiro.hop };
  };
  const pick = (a: readonly string[]) => a[Math.floor(rand() * a.length)];
  function happen(e: Ev) {
    const rec = getRec();
    if (e.k === "launch") {
      tries++;
      startBest = rec.best;
      bonusSeen ||= e.good;
      ring("swish", 0.42, [0]);
      ring("chip", 0.16, [0, 4, 7, 12], 0.05);
      if (e.good) {
        pop("ちょうど いい！", 0, 0, HEX[2], { big: true, row: 0.17 });
        ring("bell", 0.26, [12, 19], 0.08, 0.1);
      }
      cheer(e.good ? "いい かんじ！" : tries === 1 ? "とんだ〜！" : "いけ〜！", true);
      hooks.ui({ phase: "fly", pips: 0, tries, wind: w.wind });
      hooks.say(e.good ? "ちょうど いい！ とんだ！" : "とんだ！");
    } else if (e.k === "mark") {
      const m = MARKS[e.i];
      ring("bell", 0.3, [SCALE[e.i * 2] + 12]);
      pop(e.i === 2 ? "くもの うえ！" : `${nb(m, "m")}！`, 0, 0, e.i === 2 ? HEX[2] : "#ffffff", e.i === 2 ? { big: true, row: 0.66 } : { row: 0.64 });
      if (e.i > 0) cheer(e.i === 2 ? "くもの うえだ〜！" : "たか〜い！", true);
      const id = `h${m}`;
      if (!rec.paid.includes(id)) {
        saveRec({ paid: [...rec.paid, id], best: Math.max(rec.best, m) });
        owe.coins += 1;
        later(0.35, () => pop("コイン +1", 0, 0, HEX[2], { row: 0.8 }));
        hooks.say(`${nb(m, "m")}に はじめて とどいた！ 夢中コイン 1\u00a0まい。`);
        pay();
      }
    } else if (e.k === "apex") {
      const h = Math.floor(e.h);
      hooks.hud(nb(h, "m"));
      if (h > rec.best) saveRec({ best: h });
      if (h > startBest && startBest > 0) {
        startBest = h;
        pop("ベスト こうしん！", 0, 0, HEX[6], { row: 0.2 });
        ring("chip", 0.22, [12, 16, 19], 0.06);
      } else pop(nb(h, "m"), w.x, w.y + 2.2);
    } else if (e.k === "pop") {
      ring("pop", 0.5, [7]);
      ring("chip", 0.18, [12, 16, 19, 24], 0.04, 0.05);
      burst("shard", e.x, e.y, 10, () => HEX[e.c], 5, 0.9);
      pop("パン！ もっと 上へ", e.x, e.y + 1.5, HEX[e.c]);
      hooks.say("ふうせんに あたって パン！ もっと 上へ。");
    } else if (e.k === "bird") {
      ring("chip", 0.2, [24, 28], 0.07);
      pop("ピッ！", e.x, e.y + 1.4, HEX[4]);
    } else if (e.k === "gust") {
      ring("swish", 0.3, [5]);
      pop("びゅう！", e.v > 0 ? -3.5 : 3.5, 0, HEX[4], { row: 0.5 });
      if (!calm())
        for (let i = 0; i < 7; i++)
          bits.push({ t: gt + i * 0.06, x: (e.v > 0 ? -HALF - 1 : HALF + 1) + (rand() - 0.5), y: cam + 3 + rand() * 15, vx: Math.sign(e.v) * (6 + rand() * 3), vy: rand() * 6, c: [HEX[3], HEX[1], HEX[2], "#2f8f57"][i % 4], k: "leaf", life: 2.6 });
    } else if (e.k === "catch") {
      streak++;
      if (streak > rec.streakBest) saveRec({ streakBest: streak });
      const gold = w.gold;
      const ws = wingsOf(color, false);
      burst("spark", w.hx, HAND_Y, 10, (i) => (gold ? (i % 2 ? HEX[2] : "#ffffff") : ws[i % 2][i % 4] === "#ffffff" ? HEX[(i * 3) % 8] : ws[i % 2][i % 4]), 7, 0.5);
      pop(gold ? "きんの キャッチ！" : "キャッチ！", w.hx, HAND_Y + 3.4, gold ? HEX[2] : "#ffffff", { big: true });
      if (streak > 1) later(0.3, () => pop(`${streak} れんぞく！`, w.hx, HAND_Y + 6.4, HEX[(streak - 1) % 8]));
      ring("box", 0.34, [0, 4, 7], 0.06);
      ring("bell", 0.24, [SCALE[Math.min(7, streak - 1)] + 12], 0, 0.2);
      cheer(streak >= 3 ? `すごい！ ${streak} れんぞく！` : pick(SAY_CATCH), true);
      hooks.hud(nb(Math.floor(w.top), "m"));
      owe.track = true;
      if (streak === 5) {
        owe.unlock = true;
        if (!getRec().paid.includes("s5")) {
          saveRec({ paid: [...getRec().paid, "s5"] });
          owe.coins += 2;
        }
        later(0.6, () => {
          pop("たけとんぼ名人！", 0, 0, HEX[2], { big: true, row: 0.3 });
          burst("conf", w.hx, HAND_Y + 6, 40, (i) => HEX[i % 8], 9, 2.2);
          ring("box", 0.32, [0, 4, 7, 12, 16, 19, 24], 0.07);
        });
      } else if (gold) burst("conf", w.hx, HAND_Y + 5, 24, (i) => (i % 3 ? HEX[2] : HEX[1]), 8, 1.8);
      hooks.ui({ streak });
      hooks.say(`${nb(Math.floor(w.top), "m")}。${gold ? "きんの " : ""}キャッチ！ ${streak > 1 ? `${streak} れんぞく。` : ""}${streak === 5 ? "たけとんぼ名人！ ひみつを 見つけた！" : ""}`);
      pay();
      ready();
    } else if (e.k === "miss") {
      cheer(pick(SAY_MISS));
    } else if (e.k === "land") {
      ring("pluck", 0.3, [-5, -12], 0.1);
      burst("dust", e.x, 0.3, 6, () => "#9aa4c2", 2, 0.5);
      pop("ぽとっ", e.x, 2.2, "#ffffff");
      if (Math.abs(e.x - SHIRO_X) < 1.2) cheer("わっ！ びっくり", true);
      hooks.hud(nb(Math.floor(w.top), "m"));
      const was = streak;
      streak = 0;
      hooks.ui({ phase: "back", streak: 0 });
      hooks.say(`${nb(Math.floor(w.top), "m")}。ぽとっ。${was > 1 ? `${was} れんぞく で おわり。` : ""}つぎは うけとめよう。`);
    } else if (e.k === "home") ready();
  }
  /** 手の 中に もどった（つぎの 1 回。金の たけとんぼは しらせる。ちょうど いい を 知らなければ おしえる） */
  function ready() {
    pips = 0;
    hooks.ui({ phase: "ready", pips: 0, wind: w.wind });
    if (w.gold)
      later(0.7, () => {
        pop("きんいろ！？", w.hx, HAND_Y + 4, HEX[2], { big: true });
        ring("bell", 0.24, [19, 24], 0.1);
        cheer("きんいろ だ！", true);
      });
    else if (tries === 2 && !bonusSeen) later(1.2, () => cheer("さいごは シュッと はやく！", true));
  }
  function later(sec: number, f: () => void) {
    due.push({ at: clock() + sec * 1000, f });
    window.setTimeout(runDue, sec * 1000 + 5);
  }
  function runDue() {
    for (let i = 0; i < due.length; i++)
      if (!gone && clock() >= due[i].at) {
        due.splice(i--, 1)[0].f();
        kick();
      }
  }
  function pay() {
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  }
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.track) track("taketombo");
    if (owe.unlock) unlock("taketombo");
    if (owe.coins) addCoins(owe.coins);
    owe.track = false;
    owe.unlock = false;
    owe.coins = 0;
  }

  /* ── まわす・とばす ── */

  /** こすった 1 回（speed 0〜1）。めもりが ふえたら ドレミ */
  function stroke(speed: number, src: string) {
    near();
    if (held || w.mode !== "hold") return;
    rub(w, speed);
    lastRub = { t: clock(), spd: speed, src };
    const n = Math.min(8, Math.round(w.spin * 8));
    ring("pop", 0.08 + speed * 0.06, [-7 + n]);
    if (n > pips) {
      ring("box", 0.3, [SCALE[n - 1]]);
      if (n === 8) {
        ring("bell", 0.2, [24], 0, 0.05);
        cheer("いま！ はなして！", true);
      } else if (pips === 0 && tries === 0) cheer("こすって こすって！");
    }
    if (n !== pips) hooks.ui({ pips: (pips = n) });
    kick();
  }
  /** とばす（good：さいごの ひとこすりが はやくて、すぐ はなした） */
  function fling(good: boolean) {
    near();
    if (held || w.mode !== "hold") return false;
    if (w.spin < MIN_SPIN) {
      pop(w.spin > 0 ? "もっと こすって！" : "まず くるくる まわそう", w.hx, HAND_Y + 4, HEX[1]);
      ring("pluck", 0.2, [4, 0], 0.08);
      hooks.say("もっと こすって、まわしてから とばそう。");
      kick();
      return false;
    }
    launch(w, good);
    lastKey = "";
    for (const e of w.ev.splice(0)) happen(e);
    kick();
    return true;
  }
  const goodNow = (win: number) => lastRub.spd >= 0.55 && clock() - lastRub.t <= win;
  /** ひとこすりの はやさ（絵の はば ÷ 秒。2.2 で いっぱい） */
  const speedOf = (f: Finger, width: number) => clamp01(Math.abs(f.ext - f.sx) / width / Math.max(0.04, (f.extT - f.st) / 1000) / 2.2);
  /** 画面の x → m */
  const toWorld = (cx: number) => {
    const r = cv.getBoundingClientRect();
    return (((cx - r.left) / Math.max(1, r.width) - 0.5) * VW) / P;
  };
  function hold(why: Why) {
    window.cancelAnimationFrame(raf);
    raf = 0;
    fingers.clear();
    moves.clear();
    payOut();
    if (held || !flying()) return false;
    held = true;
    hooks.ui({ held: true });
    hooks.say(`${HOLD[why]} おすと つづきから。`);
    draw();
    return true;
  }
  function resume() {
    if (!held) return;
    held = false;
    hooks.ui({ held: false });
    hooks.say("つづきから。");
    kick();
  }
  function near() {
    if (art || gone) return;
    const c = cv.getContext("2d");
    const g = canvasOf(VW, VH + 2).getContext("2d");
    if (!c || !g) return;
    art = { c, g, font: getComputedStyle(cv).fontFamily || "sans-serif" };
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "0123456789mちょうどいいキャッチれんぞくぽとっもっとこすってくものうえパン上へピッびゅうベストこうしんきんいろ名人コイン+ナイスじょうずやったねおしいどんまいつぎこうたかだ〜！？わっびくりはなしてまかんじとんけさシュッ").then(
      () => draw(),
      () => {},
    );
  }

  const onTheme = () => {
    cache.clear();
    draw();
  };
  const onVis = () => (document.hidden ? hold("hidden") : kick());
  const onBlur = () => moves.clear();
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", payOut);

  return {
    near,
    hold,
    resume,
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else hold("away");
    },
    /** 空の 絵を おした（手の 中なら こする 指・とんでいれば 手を うごかす 指） */
    press(id: number, cx: number) {
      near();
      if (held) resume();
      const kind = w.mode === "hold" ? "rub" : "aim";
      const now = clock();
      fingers.set(id, { kind, sx: cx, st: now, ext: cx, extT: now, dir: 0, mid: cx, moved: now, strokes: 0 });
      if (kind === "aim") aim(w, toWorld(cx));
      kick();
    },
    /** うごかした（width：絵の はば px） */
    drag(id: number, cx: number, width: number) {
      const f = fingers.get(id);
      if (!f || held) return;
      if (f.kind === "aim") {
        aim(w, toWorld(cx));
        kick();
        return;
      }
      if (w.mode !== "hold") return;
      const now = clock();
      const hyst = width * 0.035;
      if (Math.abs(cx - f.mid) > width * 0.004) f.moved = now;
      f.mid += (cx - f.mid) * 0.25;
      rubX = Math.max(-1, Math.min(1, (cx - f.mid) / (width * 0.05)));
      if (f.dir === 0) {
        // うごきはじめ：とまっている あいだは はじめの 時を ずらす
        if (Math.abs(cx - f.sx) >= hyst) Object.assign(f, { dir: Math.sign(cx - f.sx), ext: cx, extT: now });
        else if (Math.abs(cx - f.sx) < hyst * 0.3) f.st = now;
      } else if ((cx - f.ext) * f.dir > 0) Object.assign(f, { ext: cx, extT: now });
      else if ((f.ext - cx) * f.dir >= hyst) {
        // むきが かわった：ひとこすり（ながさ ÷ 時間 ＝ はやさ）
        if (Math.abs(f.ext - f.sx) >= width * 0.05) {
          f.strokes++;
          stroke(speedOf(f, width), "finger");
        }
        Object.assign(f, { sx: f.ext, st: f.extT, dir: -f.dir, ext: cx, extT: now });
      }
      kick();
    },
    /** はなした（ok：ふつうに はなした。キャンセルでは とばさない） */
    lift(id: number, width: number, ok: boolean) {
      const f = fingers.get(id);
      fingers.delete(id);
      if (!f || f.kind !== "rub" || !ok || held || w.mode !== "hold") return;
      if (f.dir !== 0 && Math.abs(f.ext - f.sx) >= width * 0.05) {
        f.strokes++;
        stroke(speedOf(f, width), "finger");
      }
      // こすった 指だけ とばす（たてに なぞった・おしただけ では とばない）
      if (f.strokes > 0) fling(lastRub.src === "finger" && goodNow(400) && clock() - f.moved < 220);
    },
    /** マウスを のせている（とんでいる あいだは 手が ついてくる） */
    hover(cx: number) {
      if (held || (w.mode !== "up" && w.mode !== "down")) return;
      aim(w, toWorld(cx));
      kick();
    },
    /** キー（← → は こうごで こする・とんでいれば 手。↑・スペース・Enter で とばす） */
    key(k: "L" | "R" | "go", down: boolean, repeat: boolean) {
      near();
      if (k === "go") {
        if (!down || repeat) return;
        if (held) resume();
        else fling(lastRub.src === "key" && goodNow(350));
        return;
      }
      if (!down) {
        moves.delete(k);
        return;
      }
      if (held) return resume();
      if (flying()) {
        moves.add(k);
        kick();
        return;
      }
      if (repeat || k === lastKey) return;
      stroke(clamp01(0.3 / Math.max(0.05, (clock() - lastRub.t) / 1000)), "key");
      lastKey = k;
      rubX = k === "L" ? -1 : 1;
    },
    /** 絵から フォーカスが はなれた（キーの ぶんだけ はなす。［◀］［▶］を おしている ぶんは そのまま） */
    release() {
      moves.delete("L");
      moves.delete("R");
    },
    /** ［くるくる］（つづけて おすと はやい） */
    crank() {
      if (held) return resume();
      rubX = rubX > 0 ? -1 : 1;
      stroke(lastRub.src === "btn" ? clamp01(0.32 / Math.max(0.05, (clock() - lastRub.t) / 1000)) : 0.4, "btn");
    },
    /** ［とばす］ */
    go() {
      if (held) return resume();
      fling(goodNow(lastRub.src === "btn" ? 450 : 350));
    },
    /** ［◀］［▶］（おしている あいだ。キーで おしたら 1 歩） */
    nudge(k: "bL" | "bR", down: boolean, tap = false) {
      if (held) return resume();
      if (tap) aim(w, w.tx + (k === "bL" ? -1.6 : 1.6));
      else if (down) moves.add(k);
      else moves.delete(k);
      kick();
    },
    paint(c: number) {
      color = c;
      saveRec({ color: c });
      ring("pop", 0.24, [c > 0 && c < 9 ? SCALE[c - 1] : 12]);
      if (c === 9) ring("chip", 0.14, SCALE, 0.04, 0.05);
      near();
      draw();
    },
    destroy() {
      payOut();
      gone = true;
      art = null;
      due.length = 0;
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", payOut);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          state: () => ({
            mode: w.mode, x: w.x, y: w.y, vx: w.vx, vy: w.vy, spin: w.spin, top: w.top, hx: w.hx, tx: w.tx, wind: w.wind, gold: w.gold, throws: w.throws,
            balloon: w.balloon && { ...w.balloon }, bird: w.bird && { ...w.bird }, streak, tries, pips, held, seen, raf: raf > 0, ready: !!art, S, cam, cost,
            owe: { ...owe }, rec: getRec(), pops: pops.length, bits: bits.length, fingers: fingers.size, color, lastRub: { ...lastRub },
          }),
          /** いきおい（0〜1.15。1 より 上は ちょうど いい）で なげる */
          throw(power = 1) {
            near();
            if (held) resume();
            if (w.mode !== "hold") return false;
            w.spin = Math.min(1, Math.max(0, power));
            return fling(power > 1);
          },
          autoCatch(v: boolean) {
            autoOn = v;
            kick();
          },
          /** 時計を 止める（step で すすめて 写す ため）・うごかす */
          freeze(v: boolean) {
            seen = !v;
            window.cancelAnimationFrame(raf);
            raf = 0;
            if (!v) kick();
          },
          step(sec: number) {
            hush = true;
            for (let i = 0; i < Math.round(sec / DT); i++) tick();
            hush = false;
            if (w.mode === "up" || w.mode === "down") hooks.hud(nb(Math.max(0, Math.floor(w.y)), "m"));
            draw();
            return w.mode;
          },
          wind(v: number) {
            w.wind = v;
            hooks.ui({ wind: v });
            draw();
          },
          gold() {
            w.gold = true;
            draw();
          },
          balloon(y: number, x = w.x) {
            w.balloon = { x: Math.max(-EDGE, Math.min(EDGE, x)), y, c: 7, on: true };
          },
          bird(y: number) {
            w.bird = { x: -HALF - 1, y, dir: 1, at: w.t, scared: -1 };
          },
          aim(x: number) {
            aim(w, x);
            kick();
          },
          bench(n: number) {
            const t1 = clock();
            for (let i = 0; i < n; i++) draw();
            return (clock() - t1) / n;
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

/** あそびかたの 小さな 図（こする・はなす・うけとめる） */
const HOW: readonly (readonly [readonly string[], string])[] = [
  [[".kkkkk.kkkkk.", "kwttttkttttwk", ".kkkkkTkkkkk.", "..kkk.T.kkk..", ".kwwwkTkwwwk.", ".kwwwkTkwwwk.", ".kwwwkTkwwwk.", "..kwwkTkwwk..", "...kk.T.kk...", ".............", "..o.......o..", ".ooooooooooo.", "..o.......o.."], "よこに こする"],
  [["......o......", ".....ooo.....", "....o.o.o....", "......o......", ".............", ".kkkkk.kkkkk.", "kwttttkttttwk", ".kkkkkTkkkkk.", "......T......", "......T......", "......T......", "......T......", "......T......"], "はなすと とぶ"],
  [[".kkkkk.kkkkk.", "kwttttkttttwk", ".kkkkkTkkkkk.", "......T......", "......T......", "......T......", ".kk.......kk.", "kwwk.....kwwk", "kwwwk...kwwwk", ".kwwwkkkwwwk.", "..kwwwwwwwk..", "...kkkkkkk...", "............."], "手で うけとめる"],
];
const keepAll = (ts: readonly string[]) => ts.map((t) => <span key={t} className="keep">{t}</span>);
type Via = "touch" | "key" | "btn";

export function SecretTaketombo() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const [via, setVia] = useState<Via>("touch");
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const hRef = useRef<HTMLElement>(null);
  const gameRef = useRef<Game | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((s) => (s === t ? `${t} ` : t)),
      hud: (h) => {
        if (hRef.current) hRef.current.textContent = h;
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold("show")));
    // 章が 近づいたら（手が あいた ときに）描く・絵が かくれたら 止める
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => g.near(), { timeout: 400 }) : setTimeout(() => g.near(), 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => void (e.isIntersecting && soon()), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuTaketombo = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuTaketombo;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  /** 空の 絵を おした（その 指だけ こする） */
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    primeAudio();
    setVia("touch");
    if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* とらえられなくても、絵の 上なら うごく */
    }
    g.press(e.pointerId, e.clientX);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g) return;
    if (e.buttons || e.pointerType !== "mouse") g.drag(e.pointerId, e.clientX, e.currentTarget.getBoundingClientRect().width);
    else g.hover(e.clientX);
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    gameRef.current?.lift(e.pointerId, e.currentTarget.getBoundingClientRect().width, e.type === "pointerup");
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key === "ArrowLeft" ? "L" : e.key === "ArrowRight" ? "R" : e.key === "ArrowUp" || e.key === " " || e.key === "Spacebar" || e.key === "Enter" ? "go" : e.key === "Escape" || e.key === "p" || e.key === "P" ? "stop" : null;
    if (!k) return;
    e.preventDefault();
    if (e.type === "keydown") {
      primeAudio();
      setVia("key");
    }
    if (k === "stop") {
      if (e.type === "keydown") g.hold("stop");
      return;
    }
    g.key(k, e.type === "keydown", e.repeat);
  };
  /** ボタン（くるくる・とばす・つづける・はねの 色） */
  const act = (f: (g: Game) => void, v?: Via) => {
    const g = gameRef.current;
    if (!g) return;
    primeAudio();
    if (v) setVia(v);
    f(g);
  };
  /** ［◀］［▶］：おしている あいだ うごく（キーの ときは クリックで 1 歩） */
  const push = (k: "bL" | "bR", v: boolean, e: ReactPointerEvent<HTMLButtonElement>) => {
    // おすのは 左ボタンだけ。はなす がわは いつでも（はなれる・とりけしの ときの button は -1）
    if (v && e.pointerType === "mouse" && e.button !== 0) return;
    if (v) primeAudio();
    gameRef.current?.nudge(k, v);
  };
  const tap = (k: "bL" | "bR", detail: number) => {
    if (detail === 0) gameRef.current?.nudge(k, false, true);
  };

  const fly = ui.phase !== "ready";
  const goTip = via === "key" ? "↑ か スペースで とぶ！" : via === "btn" ? "［とばす］で とぶ！" : "はなすと とぶ！";
  const tip: readonly [string, string] | null = ui.held
    ? ["おすと つづき", "is-mid"]
    : ui.phase === "ready"
      ? ui.tries === 0 && ui.pips === 0
        ? ["よこに こすって まわそう", "is-rub"]
        : ui.tries === 0 && ui.pips >= 2
          ? [goTip, "is-up"]
          : null
      : ui.phase === "fly" && ui.tries <= 2
        ? ["手を うごかして うけとめよう", "is-fly"]
        : null;

  return (
    <section className="hm-sec hs-tb" aria-labelledby="hs-tb-h">
      <div className="hm-wrap">
        <h2 id="hs-tb-h" className="hm-h2 px-title">
          白紙<wbr />たけとんぼ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"てのひらで くるくる まわして、"}</span>
          <span className="keep">{"空へ とばそう。"}</span>
        </p>

        <div className="hs-tb-game">
          <div className={`hs-tb-box${fly ? " is-fly" : ""}`}>
            <div className="hs-tb-hud">
              <p className="hs-tb-h">
                <b ref={hRef}>{nb(0, "m")}</b>
                <small>{rec.best > 0 ? `ベスト ${nb(rec.best, "m")}` : "ベスト －"}</small>
              </p>
              <p className="hs-tb-pips" role="img" aria-label={`まわる いきおい ${ui.pips} / 8`}>
                <small aria-hidden="true">いきおい</small>
                <span>
                  {HEX.map((c, i) => (
                    <i key={c} className={i < ui.pips ? "is-on" : undefined} style={{ "--c": c } as CSSProperties} />
                  ))}
                </span>
              </p>
            </div>
            <div
              ref={stageRef} className="hs-tb-stage" tabIndex={0} role="application" aria-describedby="hs-tb-keys"
              aria-label="たけとんぼを とばす 空（よこに こすると まわって、はなすと とぶ。おちてきたら 手を うごかして うけとめる）"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
              onKeyDown={key} onKeyUp={key} onBlur={() => gameRef.current?.release()} onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`空と 野原の 絵。${windText(ui.wind)}。${fly ? "たけとんぼが とんでいる。" : "たけとんぼは 手の 中。"}`} />
              {tip && (
                <span className={`hs-tb-tip ${tip[1]}`} aria-hidden="true">
                  {tip[0]}
                </span>
              )}
            </div>
            <div className="hs-tb-ctl">
              {ui.held ? (
                <button type="button" className="hs-tb-btn is-go is-ok" onClick={() => act((g) => g.resume())}>
                  つづける
                </button>
              ) : fly ? (
                <>
                  <button
                    type="button" className="hs-tb-btn" aria-label="手を ひだりへ" onClick={(e) => tap("bL", e.detail)} onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => push("bL", true, e)} onPointerUp={(e) => push("bL", false, e)} onPointerCancel={(e) => push("bL", false, e)} onPointerLeave={(e) => push("bL", false, e)}
                  >
                    <span aria-hidden="true">◀</span>
                  </button>
                  <button
                    type="button" className="hs-tb-btn" aria-label="手を みぎへ" onClick={(e) => tap("bR", e.detail)} onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => push("bR", true, e)} onPointerUp={(e) => push("bR", false, e)} onPointerCancel={(e) => push("bR", false, e)} onPointerLeave={(e) => push("bR", false, e)}
                  >
                    <span aria-hidden="true">▶</span>
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="hs-tb-btn is-kuru" onClick={() => act((g) => g.crank(), "btn")} onContextMenu={(e) => e.preventDefault()}>
                    <span aria-hidden="true">↻</span>くるくる
                  </button>
                  <button type="button" className={`hs-tb-btn is-go${ui.pips >= 2 ? " is-ok" : ""}`} onClick={() => act((g) => g.go(), "btn")} onContextMenu={(e) => e.preventDefault()}>
                    <span aria-hidden="true">▲</span>とばす
                  </button>
                </>
              )}
              <p className="hs-tb-streak" role="img" aria-label={`れんぞく キャッチ ${ui.streak}`}>
                <small aria-hidden="true">れんぞく</small>
                <b key={ui.streak} className={ui.streak ? "is-new" : undefined} aria-hidden="true">
                  {ui.streak}
                </b>
              </p>
            </div>
          </div>

          <div className="hs-tb-side">
            <ol className="hs-tb-how" aria-label="あそびかた">
              {HOW.map(([r, t]) => (
                <li key={t}>
                  <Pixels rows={r} size={r[0].length * 3} />
                  <span>{t}</span>
                </li>
              ))}
            </ol>
            <div className="hs-tb-pal" role="group" aria-label="はねの 色">
              <b aria-hidden="true">はねの 色</b>
              {PEN_BG.map((bg, i) => (
                <button key={PEN_NAMES[i]} type="button" aria-pressed={rec.color === i} aria-label={PEN_NAMES[i]} title={PEN_NAMES[i]} style={{ "--c": bg } as CSSProperties} onClick={() => act((g) => g.paint(i))}>
                  <i />
                </button>
              ))}
            </div>
            <p className="hs-tb-rec">{keepAll(rec.best > 0 ? [`ベスト ${nb(rec.best, "m")}`, `れんぞく さいこう ${nb(rec.streakBest, "回")}`] : ["きろく：未取組"])}</p>
            <SoundSwitch />
            <p id="hs-tb-keys" className="hs-tb-keys">
              {keepAll(["キーボード：← → を こうごに おして まわす、", "↑ か スペースで とばす、", "とんでいる ときは ← → で 手を うごかす、", "Esc で とめる"])}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
