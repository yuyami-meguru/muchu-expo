"use client";

/*
 * しろと はねつき（ひみつのホーム）。v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
 * 紙の お正月の 道（門松・梅・ふじさん）で、羽子板を もった あなた（左）と しろ（右）が はねを 打ちあう。うごきと きまりは secret-hane-engine.ts
 * - 打つ：遊ぶ所の どこでも おす（スペース・Enter・［うつ！］でも）。はねが 点線の まるに きた ときに。
 *   早めは ふわっと 高く、ちょうどは「カーン！」（きらっ）、おそめは ひくく はやく かえる。はばの 外は からぶりで、はねが おちる
 * - つづけよう：しろと いっしょに なんかい つづくか（サーブも 1 回）。しろは かならず やさしく かえす（つづくほど はやさと 高さが いろいろ）。
 *   打つ たびに 木の「カン」。音は ド〜たかい ド を のぼって くりかえす（回数の 色も その 音の 色）。10 回ごとに おいわい
 * - しょうぶ（やさしい・ふつう・つよい）：おとした ほうの ほっぺに、さいごの 音の 色の まる（すみの かわり）。3 こ ついたら まけ。けっかの 札に 2 人の かお
 * - ごほうび（どれも その 字が 出て 0.8 秒あと。それより 早く ページを はなれたら その とき）：
 *   つづけようで 5 回 → きょうの おねがい track("hane")（この ページで 1 回）・30 回 → ひみつ unlock("hane")・
 *   10 回ごとの 線を はじめて こえる → 夢中コイン addCoins(1)・しょうぶで かつ → ふつう addCoins(1)・つよい addCoins(2)。コインは あわせて 1 日 3 回まで
 * - 記録は その端末だけ（localStorage の muchu-hane。{ v: 1, best, paid, match, level, wins: { easy, normal, hard }, coinDay, coinN }。
 *   paid は コインを わたした 10 回ごとの 線）。残せない ブラウザでも 遊べる
 * - コマを 回すのは うごいている あいだだけ。ほかの タブ・白紙の 演出・遊ぶ所が かくれたら 止める（おすと つづき。少し ゆっくりから）。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuHane（peek・press・auto(ずれ)・step(秒)・marks(あなた, しろ)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { aim, at, DT, FLOOR, H, landT, LEVELS, LV, noteOf, serve, shiroPlan, SPOT, W, windowOf, yourShot, type Kind, type Level, type Mode, type Shot, type Side, type Win } from "./secret-hane-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-hane.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}

const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLOR = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;
const NAVY = "#1f2547";
const hex = (c: string) => parseInt(c.slice(1), 16);
const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((s, k) => s | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);
/** ImageData の 1 マス（ABGR の じゅん）と その もどし */
const abgr = (c: number) => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
const unabgr = (v: number) => ((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255);
const ease = (u: number) => u * u * (3 - 2 * u);
/** こい 色（赤・青・紫）の 上の 字は 白 */
const onDye = (i: number) => (i === 0 || i === 5 || i === 6 ? "#ffffff" : NAVY);
/** 字の 色（こい 色は 少し 明るく） */
const lite = (i: number) => (onDye(i) === NAVY ? HEX[i] : `#${mix(hex(HEX[i]), 0xffffff, 0.35).toString(16).padStart(6, "0")}`);

/* ───── その端末だけの記録（localStorage の muchu-hane） ───── */

const KEY = "muchu-hane";
type Lv3 = Readonly<Record<Level, number>>;
type Rec = { v: 1; best: number; paid: number; match: boolean; level: Level; wins: Lv3; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, best: 0, paid: 0, match: false, level: "easy", wins: { easy: 0, normal: 0, hard: 0 }, coinDay: "", coinN: 0 };
/** コインを もらえる 1 日の 回数（つづけようの 10 回ごと・しょうぶの かち。あわせて） */
const COIN_MAX = 3;
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, hi) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const w = (o.wins && typeof o.wins === "object" ? o.wins : {}) as Record<string, unknown>;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    const [best, paid] = [num(o.best, 9999), num(o.paid, 9999)];
    return {
      v: 1, best, paid: Math.min(paid - (paid % 10), best - (best % 10)), match: o.match === true, level: LEVELS.find((x) => x === o.level) ?? "easy",
      wins: { easy: num(w.easy, 99999), normal: num(w.normal, 99999), hard: num(w.hard, 99999) }, coinDay: day, coinN: day ? num(o.coinN, COIN_MAX) : 0,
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
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
/** きょうの コイン（1 日 COIN_MAX 回まで）。もらえるなら 数えて true */
function coinToday(): boolean {
  const rec = getRec();
  const day = todayKey();
  const got = rec.coinDay === day ? rec.coinN : 0;
  if (got >= COIN_MAX) return false;
  saveRec({ ...rec, coinDay: day, coinN: got + 1 });
  return true;
}
/** この ページで もう 5 回 つづいたか（きょうの おねがいは 1 回だけ） */
let tracked = false;

/* ───── 絵（canvas。240 × 160 マスの 紙に 描いて、のばして 見せる） ───── */

/** 紙・罫線・道・道の ふち・線・白・うすい 灰・かみの毛・ふじさん・雪・お日さま・竹・竹の 切り口・松・わら・梅の 枝・羽子板の 柄・点線の まる */
type Pal = Record<"paper" | "rule" | "street" | "edge" | "ink" | "white" | "light" | "hair" | "fuji" | "snow" | "sun" | "bamboo" | "cut" | "pine" | "straw" | "twig" | "wood" | "guide", number>;
const LIGHT: Pal = {
  paper: 0xffffff, rule: 0xe3eef9, street: 0xf3e3c6, edge: 0xc9a66f, ink: 0x1f2547, white: 0xffffff, light: 0xc9d3e6, hair: 0x3b3f4f, fuji: 0xd3e2f4, snow: 0xffffff,
  sun: 0xf7c4bc, bamboo: 0x5fbe85, cut: 0xe6f4c8, pine: 0x2f8f57, straw: 0xeed49c, twig: 0x7a5230, wood: 0xc99a52, guide: 0x9aa4c2,
};
const DARK: Pal = { ...LIGHT, paper: 0xe9edf5, rule: 0xd7e1f0, street: 0xd6bf94, edge: 0x8f7447, white: 0xf5f7fb, fuji: 0xc3d3e8, snow: 0xf5f7fb };
/** あなた（おかっぱの 紙の 子。右むき。目と 口は しろと 同じ 所。r は 赤い おび） */
const YOU = [
  "....kkkkkkkkk.....",
  "...kddddddddddk...",
  "..kddddddddddddk..",
  "..kddddddddddddk..",
  "..kddddddddddddk..",
  "..kdddkkkkkkkkkk..",
  "..kdddwwwwwwwwwk..",
  "..kdddwwwwkwwkwk..",
  "..kdddwwwwkwwkwk..",
  "..kdddwwwwwwwwwk..",
  "..kdddwwwwwkkwwk..",
  "...kkwwwwwwwwwwkk.",
  "....kwwwwwwwwwwk..",
  "....krrrrrrrrrrk..",
  "....kkkkkkkkkkkk..",
  "......k....k......",
  "......k....k......",
  ".....kk....kk.....",
];
/** 人の 絵の 左上（あなた。しろは 左右 はんたい）・肩（羽子板の うでの 根もと） */
const [PX, PY] = [22, FLOOR - 35];
const SHOULDER: readonly (readonly [number, number])[] = [[53, 129], [W - 53, 129]];
/** ほっぺの まるの 所（絵の マス。1 こ目 前の ほっぺ・2 こ目 うしろの ほっぺ・3 こ目 おでこ） */
const MARK_AT = [[13.6, 9.4], [7.6, 9.4], [10.4, 4.2]] as const;
/** 羽子板の かまえ（あなたの むきの 角度。上・打った あと・ふりかぶり） */
const [READY, FOLLOW, BACK] = [-1.35, -0.12, -2.45];
/** 羽子板の 形（肩からの きょり u・よこの ずれ v・うでの のび ext）：0 うで・2 え・3 いた・4 いたの 花・5 花の まん中・-1 そと */
function partOf(u: number, v: number, ext: number): number {
  const a = Math.abs(v);
  if (u < 8 + ext) return u >= -1 && a <= 0.9 ? 0 : -1;
  const w = u - ext;
  if (w < 14) return a <= 1.5 ? 2 : -1;
  if (w > 30 || a > 5.5 - Math.max(0, w - 28) * 1.6 - Math.max(0, 17 - w) * 0.7) return -1;
  const f = (w - 22.5) ** 2 + v * v;
  return f <= 1.3 ? 5 : f <= 8.5 ? 4 : 3;
}
/** からぶりの あと 打てない 時間（秒） */
const LOCK = 0.36;
/** はねの 羽（むきの ずれ・色・長さ） */
const FEATHERS = [[-0.46, 0, 11], [-0.15, 2, 12], [0.15, 3, 12], [0.46, 5, 11]] as const;
/** サーブの 前の はねの 所（打つ 人の 手もと） */
const HOME: readonly (readonly [number, number])[] = [[SPOT[0][0] - 4, SPOT[0][1] + 8], [SPOT[1][0] + 4, SPOT[1][1] + 8]];

type Phase = "ready" | "wait" | "fly" | "fall" | "down" | "over";
type Result = { win: boolean; you: number[]; shiro: number[]; level: Level; coins: number; wins: number };
type Ui = { phase: Phase; held: boolean; mode: Mode | null; count: number; marks: readonly [readonly number[], readonly number[]]; result: Result | null; tip: boolean };
const UI0: Ui = { phase: "ready", held: false, mode: null, count: 0, marks: [[], []], result: null, tip: false };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Swing = { t: number; ang: number; hop: number; ext: number };
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; n?: number; dust?: boolean; conf?: [number, number, number][] };
type Game = ReturnType<typeof createGame>;
/** しろの 角度を あなたの むきに（左右 はんたい） */
const mirror = (a: number) => {
  const b = Math.PI - a;
  return b - 2 * Math.PI * Math.round(b / (2 * Math.PI));
};

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: { c: CanvasRenderingContext2D; pix: CanvasRenderingContext2D; img: ImageData; px: Uint32Array; bg: Uint32Array; grid: Int8Array; font: string; p: Pal } | null = null;
  let [S, gone, baked, held, seen, cost] = [1, false, "", false, true, 0];
  const rec0 = getRec();
  let mode: Mode = rec0.match ? rec0.level : "rally";
  let phase: Phase = "ready";
  /** いまの はね・打ってからの 時間・道に おちる 時・はねの 所と むき（と その はやさ） */
  let shot: Shot = serve(0, mode);
  let [t, tLand, hx, hy, phi, phv] = [0, 0, HOME[0][0], HOME[0][1], Math.PI / 2, 0];
  let plan = { miss: false, dt: 0, T: 1, kind: 1 as Kind };
  let win: Win = windowOf(mode, 1);
  /** count：打った 数（サーブも 1）・loser：おとした 人・early：この はねで 早すぎて からぶりした・shown：はじめて 打てた（あんないを 消す）・best0：はじめた ときの さいこう */
  let [count, loser, early, lockUntil, shown, best0] = [0, 0 as Side, false, -1, false, 0];
  let marks: [number[], number[]] = [[], []];
  const trail: number[] = [];
  const sw: [Swing | null, Swing | null] = [null, null];
  /** かお（1 にこにこ・2 しょんぼり）と その おわり */
  const mood: [number, number][] = [[0, -9], [0, -9]];
  let bubble = { s: "", t: -9 };
  const fx: Fx[] = [];
  const due: { at: number; f: () => void }[] = [];
  /** gt：遊びの 時計（秒。止めた あいだは すすまない）・overAt：けっかが 出た 時（すぐには もう一回に しない） */
  let [gt, raf, last, acc, slowAt, tickN, payT, overAt] = [0, 0, 0, 0, -9, 0, 0, 0];
  let [autoE, autoDone] = [null as number | null, false];
  const owe = { track: false, unlock: false, coins: 0 };
  const cache = new Map<string, Uint32Array>();

  /* ── 描く ── */

  const later = (sec: number, f: () => void) => void due.push({ at: gt + sec, f });
  const say = (s: string) => (bubble = { s, t: gt });
  const popText = (x: number, y: number, s: string, c: string, big = false) => fx.push({ t: gt, x, y, s, c, big });
  const spark = (x: number, y: number, c: string, n = 10) => !calm() && fx.push({ t: gt, x, y, c, n });
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    S = cv.width / W;
    draw();
  }
  /** 紙の 空・お日さま・ふじさん・道・門松・梅（テーマが かわった ときだけ 作りなおす） */
  function paper(p: Pal) {
    const bg = new Uint32Array(W * H);
    const P = (x: number, y: number, c: number) => x >= 0 && y >= 0 && x < W && y < H && (bg[y * W + x] = abgr(c));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) bg[y * W + x] = abgr(y > FLOOR ? (y === FLOOR + 1 ? p.edge : (x * 7 + y * 13) % 23 === 0 ? mix(p.street, p.edge, 0.45) : p.street) : y % 12 === 8 ? p.rule : p.paper);
    for (let y = 12; y <= 36; y++) for (let x = 18; x <= 42; x++) if ((x - 30) ** 2 + (y - 24) ** 2 <= 132) P(x, y, p.sun);
    // ふじさん（まん中の おく。雪は ぎざぎざ）
    for (let y = 96; y <= FLOOR; y++) {
      const half = Math.floor((y - 96) * 0.95) + 2;
      for (let x = 120 - half; x <= 120 + half; x++) P(x, y, Math.abs(x - 120) === half || y === 96 ? mix(p.fuji, p.ink, 0.25) : y < 103 + ((x * 3) % 5) ? p.snow : p.fuji);
    }
    // 門松（左と 右の はし）：竹 3 本（ななめに 切った 口）・松・わらの つつ
    for (const x0 of [3, W - 17]) {
      for (const [dx, h] of [[1, 32], [5, 40], [9, 28]])
        for (let y = FLOOR - h; y <= FLOOR - 8; y++)
          for (let x = x0 + dx; x < x0 + dx + 4; x++) {
            const k = y - (FLOOR - h);
            if (x - (x0 + dx) < 3 - k) continue;
            const edge = x === x0 + dx || x === x0 + dx + 3 || x - (x0 + dx) === 3 - k;
            P(x, y, k <= 3 && !edge ? p.cut : edge || (y - FLOOR) % 9 === 0 ? mix(p.bamboo, p.ink, 0.45) : p.bamboo);
          }
      for (let i = 0; i < 9; i++) for (const [dx, dy] of [[0, 0], [1, -1], [2, 0], [1, 1]]) P(x0 - 2 + i * 2 + dx, FLOOR - 13 + (i % 2) * 2 + dy, p.pine);
      for (let y = FLOOR - 9; y <= FLOOR; y++)
        for (let x = x0; x <= x0 + 13; x++) P(x, y, x === x0 || x === x0 + 13 || y === FLOOR - 9 || y === FLOOR - 6 || y === FLOOR - 2 ? mix(p.straw, p.ink, 0.5) : x % 3 === 0 ? mix(p.straw, p.edge, 0.4) : p.straw);
    }
    // 梅の 枝（右上から）と 花（ピンクと 赤。まん中は 黄）
    const twig = [[239, 3], [227, 11], [215, 8], [204, 17], [193, 15], [185, 23]];
    for (let i = 1; i < twig.length; i++) {
      const [[a, b], [c, d]] = [twig[i - 1], twig[i]];
      for (let k = 0, n = Math.max(Math.abs(c - a), Math.abs(d - b)); k <= n; k++) {
        const [x, y] = [Math.round(a + ((c - a) * k) / n), Math.round(b + ((d - b) * k) / n)];
        P(x, y, p.twig);
        if (i < 3) P(x, y + 1, p.twig);
      }
    }
    for (const [x, y, c] of [[233, 7, 7], [227, 12, 0], [215, 8, 7], [209, 3, 0], [204, 18, 7], [197, 13, 7], [193, 16, 0], [185, 24, 7], [221, 14, 7]]) {
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) P(x + dx, y + dy, hex(HEX[c]));
      P(x, y, hex(HEX[2]));
    }
    return bg;
  }
  /** 人の 絵（18 × 18。かお：0 ふつう・1 にこにこ。まえの うでは 羽子板と いっしょに 描く） */
  function figure(side: Side, face: number, p: Pal) {
    const key = `${side}${face}${p === DARK ? 1 : 0}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const pal: Record<string, number> = { k: p.ink, w: p.white, l: p.light, d: p.hair, r: hex(HEX[0]) };
    const out = new Uint32Array(18 * 18);
    (side ? SPRITES.shiro : YOU).forEach((r, y) =>
      [...r].forEach((ch, x) => {
        const c = face === 1 && y === 8 && (x === 10 || x === 13) ? "w" : ch;
        if (!(y === 11 && x === 16) && pal[c] !== undefined) out[y * 18 + x] = abgr(pal[c]);
      }),
    );
    cache.set(key, out);
    return out;
  }
  function text(s: string, x: number, y: number, size: number, fill: string, alpha = 1) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(11, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(2, px * 0.28), strokeStyle: NAVY, fillStyle: fill, globalAlpha: alpha });
    const half = c.measureText(s).width / 2 + 4;
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    const Y = Math.min(cv.height - px * 0.7, Math.max(px * 0.7, y * S));
    c.strokeText(s, X, Y);
    c.fillText(s, X, Y);
    c.globalAlpha = 1;
  }
  /** 羽子板の かまえ（あなたの むきの 角度・とびあがり・うでの のび・当てた 角度・ふりの すじ） */
  function pose(side: Side) {
    const s = sw[side];
    const k = s ? gt - s.t : 9;
    if (!s || k > 0.45) return { th: READY, hop: 0, ext: 0, from: 0, smear: -1 };
    const a = side ? mirror(s.ang) : s.ang;
    const th = k < 0.1 ? a + (FOLLOW - a) * ease(k / 0.1) : FOLLOW + (READY - FOLLOW) * ease(Math.min(1, (k - 0.1) / 0.32));
    return { th, hop: s.hop * Math.max(0, 1 - (k / 0.38) ** 2), ext: s.ext * Math.max(0, 1 - k / 0.14), from: a, smear: k < 0.08 ? k / 0.08 : -1 };
  }
  function draw() {
    if (!art || S < 0.2) return;
    const t0 = clock();
    if (baked !== `${mqDark.matches}`) {
      baked = `${mqDark.matches}`;
      art.p = mqDark.matches ? DARK : LIGHT;
      art.bg = paper(art.p);
    }
    const { c, pix, img, px, p, grid } = art;
    px.set(art.bg);
    const put = (x: number, y: number, col: number) => x >= 0 && y >= 0 && x < W && y < H && (px[y * W + x] = col);
    const blend = (x: number, y: number, col: number, a: number) => x >= 0 && y >= 0 && x < W && y < H && (px[y * W + x] = abgr(mix(unabgr(px[y * W + x]), col, a)));
    const ink = abgr(p.ink);
    const flying = phase === "fly" || phase === "fall";
    // 打つ 所の 点線の まる（はねが くる あいだ。打てる ときは その 音の 色。はじめの うちは ちぢむ まるも）
    if (phase === "fly" && shot.by === 1) {
      const [gx, gy] = SPOT[0];
      const inside = t >= shot.T - win.early && t <= shot.T + win.late;
      const col = hex(HEX[noteOf(count + 1)]);
      const circle = (r: number, cc: number, dash: number) => {
        for (let k = 0, m = Math.ceil(r * 7); k < m; k++) if (!dash || k % dash < dash / 2) put(Math.round(gx + Math.cos((k / m) * 6.283) * r), Math.round(gy + Math.sin((k / m) * 6.283) * r), cc);
      };
      circle(7, abgr(inside ? col : p.guide), inside ? 0 : 4);
      if (inside) circle(8, abgr(col), 0);
      const lead = shot.T - t;
      if ((mode === "rally" ? count < 12 : mode === "easy") && lead > 0 && lead < 0.75) circle(8 + lead * 34, abgr(mix(col, p.paper, 0.25)), 6);
    }
    // はねの かげ（道の 上）
    if (flying && hy < FLOOR - 3) for (let k = -2; k <= 2; k++) if (Math.abs(k) < 3 - (FLOOR - hy) / 40) put(Math.round(hx) + k, FLOOR + 3, abgr(mix(p.street, p.ink, 0.25)));
    // 2 人（とびあがり・かお・ほっぺの まる・しょんぼりの あせ）と 羽子板
    for (const side of [0, 1] as const) {
      const ps = pose(side);
      const [x0, y0] = [side ? W - PX - 36 : PX, PY - Math.round(ps.hop)];
      const fig = figure(side, mood[side][0] === 1 && gt < mood[side][1] ? 1 : 0, p);
      for (let i = 0; i < 18 * 18; i++) {
        if (!fig[i]) continue;
        const [X, Y] = [x0 + 2 * (side ? 17 - (i % 18) : i % 18), y0 + 2 * Math.floor(i / 18)];
        put(X, Y, fig[i]);
        put(X + 1, Y, fig[i]);
        put(X, Y + 1, fig[i]);
        put(X + 1, Y + 1, fig[i]);
      }
      marks[side].slice(0, 3).forEach((ci, k) => {
        const [mx, my] = [x0 + 2 * (side ? 17 - MARK_AT[k][0] : MARK_AT[k][0]) + 1, y0 + 2 * MARK_AT[k][1] + 1];
        const [cc, ce] = [abgr(hex(HEX[ci])), abgr(mix(hex(HEX[ci]), p.ink, 0.35))];
        for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 7) put(Math.round(mx + i - 0.5), Math.round(my + j - 0.5), i * i + j * j > 3.5 ? ce : cc);
      });
      if (mood[side][0] === 2 && gt < mood[side][1]) for (const [dx, dy] of [[0, 0], [0, 1], [1, 1], [-1, 1], [0, 2]]) put(x0 + (side ? 2 : 33) + dx, y0 + 2 + dy, abgr(0x7fd0f5));
      // 羽子板（肩から まわして、まわりの 四角の 中を 1 マスずつ しらべる。ふちは 線。いたには 花）
      const [sx, sy] = [SHOULDER[side][0], SHOULDER[side][1] - ps.hop];
      const th = side ? mirror(ps.th) : ps.th;
      const [ca, sa] = [Math.cos(th), Math.sin(th)];
      const L = 31 + ps.ext;
      const xs = [-1, L].flatMap((u) => [-6, 6].map((v) => sx + ca * u - sa * v));
      const ys = [-1, L].flatMap((u) => [-6, 6].map((v) => sy + sa * u + ca * v));
      const [ox, oy] = [Math.floor(Math.min(...xs)) - 1, Math.floor(Math.min(...ys)) - 1];
      const [bw, bh] = [Math.ceil(Math.max(...xs)) + 2 - ox, Math.ceil(Math.max(...ys)) + 2 - oy];
      for (let j = 0; j < bh; j++)
        for (let i = 0; i < bw; i++) {
          const [dx, dy] = [ox + i + 0.5 - sx, oy + j + 0.5 - sy];
          grid[j * bw + i] = partOf(ca * dx + sa * dy, -sa * dx + ca * dy, ps.ext);
        }
      const g = (i: number, j: number) => (i < 0 || j < 0 || i >= bw || j >= bh ? -1 : Math.min(3, grid[j * bw + i]));
      const deco = [abgr(hex(HEX[side ? 4 : 7])), abgr(hex(HEX[2]))];
      for (let j = 0; j < bh; j++)
        for (let i = 0; i < bw; i++) {
          const id = grid[j * bw + i];
          if (id < 0) continue;
          const q = Math.min(3, id);
          const edge = q > 0 && (g(i + 1, j) !== q || g(i - 1, j) !== q || g(i, j + 1) !== q || g(i, j - 1) !== q);
          put(ox + i, oy + j, id === 0 || edge ? ink : id === 2 ? abgr(p.wood) : id >= 4 ? deco[id - 4] : abgr(p.white));
        }
      // ふった すじ（ふりかぶりから 当てた 所まで）
      if (ps.smear >= 0 && !calm())
        for (let a = BACK; a < ps.from; a += 0.04)
          for (const r of [20, 25, 29]) blend(Math.round(sx + Math.cos(side ? mirror(a) : a) * r), Math.round(sy + Math.sin(side ? mirror(a) : a) * r), p.guide, 0.55 * (1 - ps.smear));
    }
    // はねの あと（さいごに 打った 音の 色）と はね（たまが 先・羽が うしろ）
    if (flying || phase === "down") {
      const col = hex(HEX[noteOf(Math.max(1, count))]);
      for (let k = 0, L = trail.length / 2; k < L - 1; k++) blend(Math.round(trail[2 * k]), Math.round(trail[2 * k + 1]), col, 0.12 + (0.5 * k) / L);
    }
    for (const [da, ci, len] of FEATHERS) {
      const [ux, uy] = [Math.cos(phi + Math.PI + da), Math.sin(phi + Math.PI + da)];
      const col = abgr(hex(HEX[ci]));
      for (let k = 3; k <= len; k++) {
        put(Math.round(hx + ux * k), Math.round(hy + uy * k), k === len ? ink : col);
        if (k > 4) put(Math.round(hx + ux * k - uy), Math.round(hy + uy * k + ux), k === len ? ink : col);
      }
    }
    for (let j = -3; j <= 2; j++) for (let i = -3; i <= 2; i++) if ((i + 0.5) ** 2 + (j + 0.5) ** 2 <= 7.4) put(Math.floor(hx) + i, Math.floor(hy) + j, i === -2 && j === -2 ? abgr(0x7a82a8) : ink);
    // きらきら・ほこり・かみふぶき（小さな 四角）
    for (const f of fx) {
      const age = gt - f.t;
      if (f.conf)
        for (const [vx, vy, ci] of f.conf) {
          const [X, Y, col] = [Math.round(f.x + vx * age), Math.round(f.y + vy * age + 90 * age * age), abgr(hex(HEX[ci]))];
          put(X, Y, col);
          if ((ci + Math.floor(age * 10)) % 2) put(X + 1, Y, col);
          else put(X, Y + 1, col);
        }
      else if (!f.s && f.n && age < 0.45) {
        const col = abgr(hex(f.c));
        for (let k = 0; k < f.n; k++) {
          const ang = (k / f.n) * 6.28 + f.x;
          const rr = (f.dust ? 3 : 4) + age * (f.dust ? 22 : 46);
          const [X, Y] = [Math.round(f.x + Math.cos(ang) * rr), Math.round(f.y + Math.sin(ang) * rr * (f.dust ? 0.4 : 1) - (f.dust ? age * 10 : 0))];
          put(X, Y, col);
          if (!f.dust) put(X + 1, Y, col);
        }
      }
    }
    pix.putImageData(img, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(pix.canvas, 0, 0, cv.width, cv.height);
    // 見える 大きさの 字（ことば・しろの ふきだし）
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = gt - f.t;
      if (age > (f.conf ? 1.7 : f.s ? (f.big ? 1.6 : 0.85) : 0.45)) fx.splice(i, 1);
      else if (f.s) text(f.s, f.x, f.y - (calm() ? 0 : age * (f.big ? 5 : 12)), f.big ? 13 : 8.5, f.c, age < (f.big ? 1.3 : 0.6) ? 1 : 0.4);
    }
    if (bubble.s && gt - bubble.t < 1.5) text(bubble.s, W - 40, PY - 12, 7, "#ffffff", gt - bubble.t < 1.2 ? 1 : 0.4);
    cost = clock() - t0;
  }

  /* ── 時間（1/120 秒ずつ。止めた あいだは すすまない） ── */

  const live = () => phase === "fly" || phase === "fall" || phase === "wait" || phase === "down";
  const busy = () => live() || due.length > 0 || fx.length > 0 || gt - bubble.t < 1.55 || sw.some((s) => s && gt - s.t < 0.46) || mood.some((m) => gt < m[1]);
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
    // 止めて つづけた ときは、少し ゆっくりから
    acc += dt * Math.min(1, 0.35 + (gt - slowAt) / 0.8);
    for (; acc >= DT; acc -= DT) tick();
    draw();
    // （とちゅうの できごとで もう 次を たのんで いれば、2 つ めは たのまない）
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }
  function tick() {
    gt += DT;
    for (let i = 0; i < due.length; i++) if (gt >= due[i].at) due.splice(i--, 1)[0].f();
    if (phase !== "fly" && phase !== "fall") return;
    t = phase === "fall" ? Math.min(t + DT, tLand) : t + DT;
    const [x, y, vx, vy] = at(shot, t);
    [hx, hy] = [x, y];
    // はねの むき（たまが 先。打つと くるっと かわる）
    let d = Math.atan2(vy, vx) - phi;
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    phv += (d * 900 - phv * 60) * DT;
    phi += phv * DT;
    if (tickN++ % 2 === 0) {
      trail.push(x, y);
      if (trail.length > 24) trail.splice(0, 2);
    }
    if (phase === "fall") return void (t >= tLand && land());
    if (shot.by === 0) {
      if (t >= shot.T + plan.dt) shiroSwing();
      return;
    }
    if (autoE !== null && !autoDone && t >= shot.T + autoE) {
      autoDone = true;
      press();
    }
    if (phase === "fly" && t > shot.T + win.late) miss(0);
  }

  /* ── できごと ── */

  /** 羽子板を はねに 当てる（高い はねには とびあがって、うでを のばす。うごきを へらす 設定では とばずに うでだけ） */
  function swingAt(side: Side, x: number, y: number) {
    const [sx, sy] = SHOULDER[side];
    const hop = y < sy - 20 && !calm() ? Math.min(18, Math.max(0, Math.hypot(x - sx, y - sy) - 23)) : 0;
    sw[side] = { t: gt, ang: Math.atan2(y - sy + hop, x - sx), hop, ext: Math.min(calm() ? 20 : 8, Math.max(0, Math.hypot(x - sx, y - sy + hop) - 23)) };
  }
  /** サーブ（はじめの 1 打。たれが 打っても 1 回目） */
  function begin(by: Side) {
    [count, phv, best0] = [0, 0, getRec().best];
    trail.length = 0;
    shot = serve(by, mode);
    [hx, hy, phi] = [shot.x, shot.y, Math.atan2(shot.vy, shot.vx)];
    swingAt(by, hx, hy);
    hit(by, 0, true);
  }
  /** 打った（side。e は ちょうどからの ずれ。first は サーブ） */
  function hit(side: Side, e: number, first = false) {
    count++;
    const n = noteOf(count);
    const perfect = !first && side === 0 && Math.abs(e) <= win.ok;
    if (!first) shot = side === 0 ? yourShot(e, win, hx, hy) : aim(1, hx, hy, plan.T, plan.kind);
    [t, early, autoDone, phase] = [0, false, false, "fly"];
    if (side === 0) plan = shiroPlan(mode, count, shot, rand);
    else win = windowOf(mode, count);
    ring("pop", 0.3, [SCALE[n] + 12]);
    ring("box", perfect ? 0.32 : 0.22, [SCALE[n]]);
    if (perfect) {
      ring("bell", 0.2, [SCALE[n] + 12], 0, 0.03);
      spark(hx, hy, HEX[n], 12);
      popText(hx + 10, hy - 24, "カーン！", "#f7d03a", true);
    } else if (side === 0 && !first) popText(hx + 4, hy - 20, e < 0 ? "ふわっ" : "シュッ", "#ffffff");
    popText(side ? hx - 16 : hx + 16, hy + 2, String(count), lite(n));
    if (side === 0 && !first) shown = true;
    if (mode === "rally") {
      if (count === 5 && !tracked) {
        [tracked, owe.track] = [true, true];
        pay();
      }
      if (count % 10 === 0) cheer();
    }
    hooks.ui({ phase, count, tip: side === 1 && !shown });
    kick();
  }
  /** 10 回ごとの おいわい（はじめて こえた 線なら コイン・30 回で ひみつ） */
  function cheer() {
    const coin = count > getRec().paid && coinToday();
    if (coin) {
      saveRec({ ...getRec(), paid: count, best: Math.max(getRec().best, count) });
      owe.coins += 1;
    }
    if (count === 30) owe.unlock = true;
    if (coin || count === 30) pay();
    if (!calm()) fx.push({ t: gt, x: W / 2, y: 40, c: "", conf: Array.from({ length: 36 }, (_, i) => [(rand() - 0.5) * 220, -60 - rand() * 120, i % 8]) });
    ring("box", 0.3, [0, 4, 7, 12], 0.07, 0.12);
    ring("bell", 0.26, [24], 0, 0.42);
    popText(W / 2, 30, `${nb(count, "回")}！`, lite(noteOf(count)), true);
    say(count >= 30 ? "めいじん！" : "すごい！");
    mood[0] = mood[1] = [1, gt + 1.2];
    hooks.say(`${nb(count, "回")} つづいた！${coin ? " 夢中コイン 1\u00a0まい。" : ""}${count === 30 ? " ひみつ「はねつき名人」を 見つけた！" : ""}`);
  }
  function shiroSwing() {
    if (!plan.miss) {
      swingAt(1, hx, hy);
      return hit(1, plan.dt);
    }
    sw[1] = { t: gt, ang: Math.PI + 0.97, hop: 0, ext: 0 };
    ring("swish", 0.12, [0]);
    say("あっ！");
    miss(1);
  }
  /** あなたが おした（打つ・サーブ・つづき・もう一回） */
  function press() {
    near();
    if (held) return resume();
    if (phase === "ready") return begin(0);
    if (phase === "over") return void (gt - overAt > 1 && restart());
    if (gt < lockUntil) return;
    if (phase === "fly" && shot.by === 1) {
      const e = t - shot.T;
      if (e >= -win.early && e <= win.late) {
        swingAt(0, hx, hy);
        return hit(0, e);
      }
      if (e < 0) early = true;
    }
    sw[0] = { t: gt, ang: -0.97, hop: 0, ext: 0 };
    lockUntil = gt + LOCK;
    ring("swish", 0.12, [0]);
    kick();
  }
  /** side が 打てなかった：はねは そのまま おちる */
  function miss(side: Side) {
    [phase, loser, tLand] = ["fall", side, landT(shot)];
    if (side === 0) popText(SPOT[0][0] + 4, SPOT[0][1] - 16, early ? "はやすぎ！" : "おそかった！", "#ffffff");
    hooks.ui({ phase, tip: false });
  }
  /** はねが 道に おちた */
  function land() {
    phase = "down";
    ring("pluck", 0.18, [-14]);
    if (!calm()) fx.push({ t: gt, x: hx, y: FLOOR, c: "#a9b2cc", n: 6, dust: true });
    hooks.ui({ phase });
    if (mode === "rally") {
      const better = count > best0;
      if (count > getRec().best) saveRec({ ...getRec(), best: count });
      popText(W / 2, 30, better && count >= 3 ? "さいこう きろく！" : nb(count, "回"), better ? "#f7d03a" : "#ffffff", true);
      say(count >= 10 ? "いっぱい つづいたね！" : "おしい！");
      mood[0] = [2, gt + 1];
      hooks.say(`${nb(count, "回")} つづいた。${better ? "さいこう きろく！" : `さいこうは ${nb(best0, "回")}。`}`);
      return later(1.0, () => {
        [phase, hx, hy, phi] = ["ready", HOME[0][0], HOME[0][1], Math.PI / 2];
        hooks.ui({ phase });
      });
    }
    // しょうぶ：おとした 人の ほっぺに、さいごの 音の 色の まる（同じ ほっぺに もう ある 色なら、つぎの 色）
    let ci = noteOf(Math.max(1, count));
    while (marks[loser].includes(ci)) ci = (ci + 1) % 8;
    later(0.35, () => {
      marks[loser].push(ci);
      const k = marks[loser].length - 1;
      const [mx, my] = [(loser ? W - PX - 36 : PX) + 2 * (loser ? 17 - MARK_AT[k][0] : MARK_AT[k][0]), PY + 2 * MARK_AT[k][1]];
      ring("pop", 0.3, [-5]);
      ring("chip", 0.12, [7, 4, 0], 0.06, 0.05);
      spark(mx, my, HEX[ci], 8);
      popText(mx, my - 12, "ぺたっ", lite(ci));
      mood[loser] = [2, gt + 1.3];
      mood[1 - loser] = [1, gt + 1.3];
      say((loser ? ["あちゃー", "まけないぞ〜", "やられた！"] : ["やった！", "えへへ", "もう ちょっと！"])[k] ?? "");
      hooks.ui({ marks: [[...marks[0]], [...marks[1]]] });
      hooks.say(`${loser ? "しろ" : "あなた"}の ほっぺに ${COLOR[ci]}の まる。あなた ${nb(marks[0].length, "こ")}、しろ ${nb(marks[1].length, "こ")}。`);
      later(1.1, next);
    });
  }
  /** つぎの 1 点（おとした 人が サーブ）・3 こ ついたら おしまい */
  function next() {
    if (marks[0].length >= 3 || marks[1].length >= 3) return finish();
    [hx, hy, phi] = [HOME[loser][0], HOME[loser][1], Math.PI / 2];
    if (loser === 0) phase = "ready";
    else {
      phase = "wait";
      say("いくよ！");
      later(1.0, () => begin(1));
    }
    hooks.ui({ phase });
  }
  function finish() {
    const won = marks[1].length >= 3;
    const lv: Level = mode === "rally" ? "easy" : mode;
    const rec = getRec();
    let coins = 0;
    if (won) {
      saveRec({ ...rec, wins: { ...rec.wins, [lv]: rec.wins[lv] + 1 } });
      if (lv !== "easy" && coinToday()) owe.coins += coins = lv === "hard" ? 2 : 1;
      if (coins) pay();
      if (!calm()) fx.push({ t: gt, x: W / 2, y: 40, c: "", conf: Array.from({ length: 36 }, (_, i) => [(rand() - 0.5) * 220, -60 - rand() * 120, i % 8]) });
    }
    [phase, overAt] = ["over", gt];
    ring(won ? "box" : "pluck", won ? 0.32 : 0.2, won ? [0, 4, 7, 12, 16] : [7, 4, 0], won ? 0.08 : 0.14);
    mood[0] = [won ? 1 : 2, gt + 1.6];
    mood[1] = [won ? 2 : 1, gt + 1.6];
    hooks.ui({ phase, result: { win: won, you: [...marks[0]], shiro: [...marks[1]], level: lv, coins, wins: getRec().wins[lv] } });
    hooks.say(`${won ? "あなたの かち！" : "しろの かち！"} あなた ${nb(marks[0].length, "こ")}、しろ ${nb(marks[1].length, "こ")}。${coins ? ` 夢中コイン ${nb(coins, "まい")}。` : ""}`);
  }
  /** はじめから（しょうぶの もう一回・あそびかたを かえた） */
  function restart() {
    due.length = 0;
    marks = [[], []];
    [phase, count, loser, hx, hy, phi] = ["ready", 0, 0, HOME[0][0], HOME[0][1], Math.PI / 2];
    win = windowOf(mode, 1);
    hooks.ui({ mode, phase, count, marks: [[], []], result: null, tip: false });
    draw();
    kick();
  }
  function pay() {
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  }
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.track) track("hane");
    if (owe.coins) addCoins(owe.coins);
    if (owe.unlock) unlock("hane");
    [owe.track, owe.unlock, owe.coins] = [false, false, 0];
  }
  /** ページを はなれる：つづいて いた 回数を 記録して、ごほうびを すぐ わたす */
  function leave() {
    if (mode === "rally" && count > getRec().best) saveRec({ ...getRec(), best: count });
    payOut();
  }

  /* ── 止める・つづける ── */

  function hold() {
    window.cancelAnimationFrame(raf);
    raf = 0;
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
    const [c, pix] = [cv.getContext("2d"), Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d")];
    if (!c || !pix) return;
    const img = pix.createImageData(W, H);
    art = { c, pix, img, px: new Uint32Array(img.data.buffer), bg: new Uint32Array(W * H), grid: new Int8Array(84 * 84), font: getComputedStyle(cv).fontFamily || "sans-serif", p: LIGHT };
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "カーン！ふわっシュッはやすぎおそかったさいこうきろく回めいじんすごいあちゃーまけないぞやられたえへへもうちょっといくよおしいぱいつづねぺた0123456789").then(() => draw(), () => {});
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? hold() : kick());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    press,
    /** すぐ 打つ とき（うごいている あいだ）。ほかは ちょんと おして はなすと サーブ・つづき */
    live: () => live() && !held,
    hold,
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else hold();
    },
    /** あそびかたを かえる（つづけよう・しょうぶの むずかしさ） */
    setMode(m: Mode) {
      if (live() && !held) return;
      leave();
      [mode, held] = [m, false];
      hooks.ui({ held: false });
      restart();
    },
    destroy() {
      leave();
      [gone, art] = [true, null];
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
          peek: () => ({ mode, phase, count, marks, t, T: shot.T, by: shot.by, kind: shot.kind, perfect: shot.perfect, plan: { ...plan }, win, held, seen, raf: raf > 0, ready: !!art, S, gt, fx: fx.length, due: due.length, owe: { ...owe }, rec: getRec(), cost }),
          press,
          /** はねが くる たびに、ちょうど + e 秒で おす（null で やめる） */
          auto: (e: number | null) => void (autoE = e),
          step: (sec: number) => (Array.from({ length: Math.round(sec / DT) }, tick), draw(), phase),
          marks: (a: number[], b: number[]) => ((marks = [a, b]), hooks.ui({ marks: [[...a], [...b]] }), draw()),
          /** 1 まい 描く 時間（ミリ秒） */
          bench: (k: number) => ((t1) => (Array.from({ length: k }, draw), (clock() - t1) / k))(clock()),
        }
      : null,
  };
}

/* ───── かお（上の 帯と けっかの 札） ───── */

const FACE_MARK = [[17.6, 16.6], [6.4, 16.6], [12, 7.8]] as const;
/** who 0 あなた・1 しろ。mood 0 ふつう・1 にこにこ・2 しょんぼり。marks：まるの 色 */
function Face({ who, marks, mood = 0 }: { who: Side; marks: readonly number[]; mood?: 0 | 1 | 2 }) {
  const ln = { fill: "none", stroke: NAVY, strokeWidth: 1.3, strokeLinecap: "round" } as const;
  return (
    <svg className="hs-hn-face" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="3.5" width="18" height="18" rx="3" fill="#ffffff" stroke={NAVY} strokeWidth="1.5" />
      {who === 0 ? <path d="M3 14V8q0-4.5 9-4.5T21 8v2.4H6.6V14z" fill="#3b3f4f" stroke={NAVY} strokeWidth="1.2" /> : <path d="M3 6.2h18v3.6H3zM3 7.4L.8 10.2l2.2 1" fill="#ffffff" stroke={NAVY} strokeWidth="1.2" />}
      {mood === 1 ? <path d="M7.4 13.4q1.3-1.7 2.6 0M14 13.4q1.3-1.7 2.6 0" {...ln} /> : mood === 2 ? <path d="M7.6 12l2.4 1.2M16.4 12l-2.4 1.2" {...ln} /> : <path d="M8.7 12.2v1.4M15.3 12.2v1.4" {...ln} strokeWidth={2} />}
      <path d={mood === 1 ? "M10.2 16.2q1.8 1.9 3.6 0" : mood === 2 ? "M10.4 17.6q1.6-1.3 3.2 0" : "M11 17h2"} {...ln} />
      {marks.slice(0, 3).map((c, i) => <circle key={i} cx={FACE_MARK[i][0]} cy={FACE_MARK[i][1]} r="2.2" fill={HEX[c]} stroke={NAVY} strokeWidth="0.8" />)}
    </svg>
  );
}

/** おす ときで かわる（はやめ・ちょうど・おそめ）の 小さな 図 */
const HOW = [
  ["はやめ", "ふわっと たかく", "M3 19Q12 -4 36 15", 15],
  ["ちょうど", "カーン！", "M3 17Q16 3 36 13", 13],
  ["おそめ", "ひくく はやく", "M3 15Q18 9 36 11", 11],
] as const;

/* ───── 画面 ───── */

export function SecretHane() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** 指・マウスで ちょんと おした（はなした ときに サーブ・つづき）・ボタンや キーで 打った 時・キーで あそんでいる */
  const tap = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const downAt = useRef(-1e9);
  const kb = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((s) => (s === t ? `${t} ` : t)),
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    // 章が 近づいたら（手が あいた ときに）描く・遊ぶ所が かくれたら 止める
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
    if (DEV) wnd.__muchuHane = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuHane;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // けっかが 出た：キーで あそんでいた 人は［もういちど］へ
  useEffect(() => {
    if (ui.result && kb.current) boxRef.current?.querySelector<HTMLButtonElement>(".hs-hn-go")?.focus({ preventScroll: true });
  }, [ui.result]);

  /** 遊ぶ所を おした（うごいている あいだは すぐ 打つ。ほかは はなした ときに＝ページを うごかす 指では はじまらない） */
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0) || (e.target as HTMLElement).closest("button, .hs-hn-card")) return;
    primeAudio();
    kb.current = false;
    if (document.activeElement !== stageRef.current) stageRef.current?.focus({ preventScroll: true });
    if (g.live()) {
      e.preventDefault();
      g.press();
    } else tap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = tap.current;
    tap.current = null;
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    if (!d || d.id !== e.pointerId || e.type !== "pointerup" || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12 || e.timeStamp - d.t > 700) return;
    gameRef.current?.press();
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    const btn = (e.target as HTMLElement).closest("button");
    if (!g || e.altKey || e.ctrlKey || e.metaKey || (e.key !== " " && e.key !== "Enter") || (btn && !btn.classList.contains("hs-hn-go"))) return;
    e.preventDefault();
    if (e.type !== "keydown" || e.repeat) return;
    primeAudio();
    [kb.current, downAt.current] = [true, clock()];
    g.press();
  };
  // 大きな ボタン（うごいている あいだは おした ときに 打つ。ほかは はじめる・サーブ・つづき・もういちど）
  const bDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    if (!g || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    if (!g.live()) return;
    [kb.current, downAt.current] = [false, clock()];
    g.press();
  };
  const bClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (clock() - downAt.current < 700) return;
    primeAudio();
    kb.current = e.detail === 0;
    gameRef.current?.press();
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();
  const pick = (match: boolean, level = getRec().level) => {
    saveRec({ ...getRec(), match, level });
    gameRef.current?.setMode(match ? level : "rally");
  };

  const mode: Mode = ui.mode ?? (rec.match ? rec.level : "rally");
  const match = mode !== "rally";
  const level: Level = match ? mode : rec.level;
  const n = noteOf(Math.max(1, ui.count));
  const live = (ui.phase === "fly" || ui.phase === "fall" || ui.phase === "wait" || ui.phase === "down") && !ui.held;
  const r = ui.result;
  const started = ui.count > 0 || ui.marks[0].length + ui.marks[1].length > 0;
  const label = ui.held ? "つづき" : live ? "うつ！" : ui.phase === "over" ? "もういちど" : started ? "サーブ" : "はじめる";
  const nextLv = r?.win ? LEVELS[LEVELS.indexOf(r.level) + 1] : undefined;

  return (
    <section className="hm-sec hs-hn" aria-labelledby="hs-hn-h">
      <div className="hm-wrap">
        <h2 id="hs-hn-h" className="hm-h2 px-title">
          しろと<wbr />はねつき
        </h2>
        <p className="hm-lead">
          <span className="keep">{"はねを うちかえして、"}</span>
          <span className="keep">{"しろと ながく つづけよう。"}</span>
        </p>

        <div className="hs-hn-game">
          <div className="hs-hn-pick">
            <div className="hs-hn-seg" role="group" aria-label="あそびかた">
              {([[false, "つづけよう", "しろと いっしょに"], [true, "しょうぶ", "ほっぺに まる"]] as const).map(([m, name, note]) => (
                <button key={name} type="button" aria-pressed={match === m} disabled={live} onClick={() => pick(m)}>
                  <span>{name}</span>
                  <small>{note}</small>
                </button>
              ))}
            </div>
            {match && (
              <div className="hs-hn-seg is-lv" role="group" aria-label="しろの つよさ">
                {LEVELS.map((id) => (
                  <button key={id} type="button" aria-pressed={level === id} disabled={live} onClick={() => pick(true, id)}>
                    <span>{LV[id].name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div ref={boxRef} className={`hs-hn-box${live ? " is-live" : ""}`} onKeyDown={key} onKeyUp={key}>
            <div className="hs-hn-hud">
              {match ? (
                <>
                  <p className="hs-hn-who" role="img" aria-label={`あなたの まる ${nb(ui.marks[0].length, "こ")}`}>
                    <Face who={0} marks={ui.marks[0]} />
                    <span aria-hidden="true">あなた</span>
                  </p>
                  <p className="hs-hn-lvname">{LV[level].name}</p>
                  <p className="hs-hn-who is-r" role="img" aria-label={`しろの まる ${nb(ui.marks[1].length, "こ")}`}>
                    <span aria-hidden="true">しろ</span>
                    <Face who={1} marks={ui.marks[1]} />
                  </p>
                </>
              ) : (
                <>
                  <p className="hs-hn-count" role="img" aria-label={`${nb(ui.count, "回")} つづいた`} style={{ "--c": ui.count ? HEX[n] : "#ffffff", "--f": ui.count ? onDye(n) : NAVY } as CSSProperties}>
                    <b>{ui.count}</b>
                    <span>回</span>
                  </p>
                  <p className="hs-hn-best">{rec.best ? <span className="keep">{`さいこう ${nb(rec.best, "回")}`}</span> : "さいこう －"}</p>
                </>
              )}
            </div>
            <div
              ref={stageRef} className="hs-hn-stage" tabIndex={0} role="application" aria-describedby="hs-hn-keys"
              aria-label="はねつきの 遊ぶ所（おすと サーブ。はねが 点線の まるに きたら おして 打ちかえす）"
              onPointerDown={down} onPointerUp={up} onPointerCancel={up} onContextMenu={noMenu}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={match ? `はねつきの 絵。あなたの まる ${nb(ui.marks[0].length, "こ")}、しろの まる ${nb(ui.marks[1].length, "こ")}` : `はねつきの 絵。いま ${nb(ui.count, "回")}`} />
              {(ui.held || ui.phase === "ready" || (ui.tip && ui.phase === "fly")) && (
                <span className={`hs-hn-tip${ui.held || ui.phase === "ready" ? "" : " is-low"}`} aria-hidden="true">
                  {ui.held ? "おすと つづき" : ui.phase === "ready" ? (started ? "おすと サーブ" : "おして はじめる") : "まるに きたら おす！"}
                </span>
              )}
              {r && (
                <div className="hs-hn-card" role="group" aria-label="けっか">
                  <p className="hs-hn-card-t px-title">{r.win ? "あなたの かち！" : "しろの かち！"}</p>
                  <div className="hs-hn-vs">
                    <p><Face who={0} marks={r.you} mood={r.win ? 1 : 2} /><span>あなた</span></p>
                    <b aria-hidden="true">たい</b>
                    <p><Face who={1} marks={r.shiro} mood={r.win ? 2 : 1} /><span>しろ</span></p>
                  </div>
                  <p className="hs-hn-tags">
                    {r.coins > 0 && <em>{`コイン +${r.coins}`}</em>}
                    {r.win && <span className="keep">{`「${LV[r.level].name}」で ${nb(r.wins, "回")} かち`}</span>}
                    {nextLv && <button type="button" onClick={() => pick(true, nextLv)}>{`「${LV[nextLv].name}」へ`}</button>}
                  </p>
                </div>
              )}
            </div>
            <button type="button" className={`hs-hn-go${live ? " is-hit" : ""}`} aria-disabled={ui.phase === "wait" || undefined} onPointerDown={bDown} onClick={bClick} onContextMenu={noMenu}>
              {label}
            </button>
          </div>

          <div className="hs-hn-side">
            <ol className="hs-hn-how" aria-label="おす ときで かわる">
              {HOW.map(([a, b, d, y], i) => (
                <li key={a} style={{ "--c": HEX[[1, 2, 5][i]] } as CSSProperties}>
                  <svg viewBox="0 0 40 22" aria-hidden="true">
                    <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
                    <circle cx="36" cy={y} r="2.6" fill={NAVY} />
                  </svg>
                  <span><b>{a}</b>{b}</span>
                </li>
              ))}
            </ol>
            <p className="hs-hn-rec">
              <span className="keep">{rec.best ? `つづけよう さいこう ${nb(rec.best, "回")}` : "つづけよう：未挑戦"}</span>
              <span className="keep">{`しょうぶの かち ${LEVELS.map((id) => `${LV[id].name} ${rec.wins[id]}`).join("・")}`}</span>
            </p>
            <SoundSwitch />
            <p id="hs-hn-keys" className="hs-hn-keys">
              {["キーボードでも あそべます", "（スペースか Enter で 打つ）"].map((s) => <span key={s} className="keep">{s}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
