"use client";

/*
 * 白紙だるまおとし（ひみつのホーム）。v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * 白い バンダナの だるまさんが、8 色の だん（下から ドレミ…）の 上に のっている。木づちで だんを 1 つずつ よこから とばす。
 * うごきは secret-otoshi-engine.ts（node でも 動く。つりあいは .work/agent-otoshi/tune.mjs）
 * - たたく：遊ぶ所を おして ためて、はなす（上の メーターの 色＝その 強さで どう なるか。みどり＝ちょうど）。
 *   おした がわから つちが 来る（左を おすと 左から）。だんを ちょんと おすと、その だんを ねらう（ふだんは いちばん 下）。
 *   よわいと だんが すこし すべるだけ・おそいと ずれて ぐらぐら・つよすぎると はねて かたむく。たおれたら おしまい
 * - やさしい 3 だん・ふつう 5 だん・むずかしい 8 だん（ほそい・メーターが はやい）・どこまで？（ぜんぶ とばすと 1 だん ふえて つづく）
 * - ごほうび（けっかが 出て 0.8 秒後。それより 早く ページを はなれたら その とき）：この ページで はじめて 1 だん とばしたら
 *   きょうの おねがい track("otoshi")・ステージを はじめて クリアで コイン addCoins(1)・どこまで？の ベスト こうしんで コイン 1（1 日 3 回まで）・
 *   むずかしいを たおさずに クリアで ひみつ unlock("otoshi")
 * - 記録は その端末だけ（localStorage の muchu-otoshi。{ v: 1, mode, clears: { easy, normal, hard }, top: { easy, normal, hard }, best, plays, coinDay, coinN }。
 *   clears は クリアした 回数・top は ステージごとの いちばん 多く とばした 数・best は どこまで？の いちばん）。残せない ブラウザでも あそべる
 * - 音（［音を出す］の人だけ）：つちの コン・とんだ だんの 色の 音（下から ドレミ）・おちる トン・ゆれる カタッ・たおれる・クリア
 * - コマを 回すのは うごく・ためる あいだだけ。ほかの タブ・白紙の 演出・遊ぶ所が かくれたら 止める（はじめは 絵も 作らない）
 * - キー（［ためて、はなす！］の ボタン）：スペースを おして ためて、はなすと たたく（Enter は 1 回目で ためはじめ、2 回目で たたく）・
 *   ↑ ↓ で だん・← → で つちの がわ・Esc で やめる
 * - 確かめる用（手元の 画面だけ）：window.__muchuOtoshi（peek・hit(強さ, だん, がわ)・bands・fast(倍)・end(かち)・cost）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { bands, BASE_H, BASE_OUT, DAR_H, DAR_W, DT, hit, newWorld, specOf, step, still, type Ev, type Mode, type Outcome, type Spec, type World } from "./secret-otoshi-engine";
import { DressedShiro } from "./secret-shiro";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-otoshi.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length) % a.length];
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, k * gap));
}

const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const NAME = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"];
const NAVY = "#1f2547";
/** メーターの 色（よわい・ちょうど・ぐらぐら・たおれる） */
const BAND = ["#c9d3e6", "#5fbe85", "#f7d03a", "#e2453c"];
const MODES: readonly Mode[] = ["easy", "normal", "hard", "endless"];
const ML: Record<Mode, { name: string; note: string }> = {
  easy: { name: "やさしい", note: "3\u00a0だん" },
  normal: { name: "ふつう", note: "5\u00a0だん" },
  hard: { name: "むずかしい", note: "8\u00a0だん" },
  endless: { name: "どこまで？", note: "ずっと" },
};
/** 絵の 大きさ（マス）・だんの まん中・台の 上の 面（y は 下むき）・つくえ */
const [W, H, X0, Y0] = [180, 200, 90, 164];
const TABLE = Y0 + BASE_H;
/** これより 短く おしたのは「えらぶ」だけ（ミリ秒）・ごほうびまで・コインは 1 日 3 回まで・メーターの こまかさ */
const [HOLD_MIN, PAY_MS, COIN_MAX, NB] = [150, 800, 3, 33];
/** 木づち：頭の はば・柄の 長さと かたむき・ためて ひく ながさ */
const [HW, HL, HPSI, PULL] = [24, 46, 0.62, 26];
/** この ページで 1 回だけ きょうの おねがいに 数える */
let trackedOnce = false;

/* ───── その端末だけの記録（localStorage の muchu-otoshi） ───── */

const KEY = "muchu-otoshi";
type Stage = "easy" | "normal" | "hard";
type Rec = { v: 1; mode: Mode; clears: Readonly<Record<Stage, number>>; top: Readonly<Record<Stage, number>>; best: number; plays: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, mode: "easy", clears: { easy: 0, normal: 0, hard: 0 }, top: { easy: 0, normal: 0, hard: 0 }, best: 0, plays: 0, coinDay: "", coinN: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, max: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, max) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const three = (v: unknown, max: number) => {
      const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      return { easy: num(r.easy, max), normal: num(r.normal, max), hard: num(r.hard, max) };
    };
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return { v: 1, mode: MODES.find((m) => m === o.mode) ?? "easy", clears: three(o.clears, 999_999), top: three(o.top, 8), best: num(o.best, 9_999), plays: num(o.plays, 999_999), coinDay: day, coinN: day ? num(o.coinN, COIN_MAX) : 0 };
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

/* ───── 絵（1 マス 1 点で 描いて、大きく する） ───── */

type Face = "base" | "worry" | "happy" | "dizzy";
const hexNum = (c: string) => parseInt(c.slice(1), 16);
const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((s, k) => s | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);
const INK = hexNum(NAVY);
/** f は その 点の 色（-1 は 透明） */
function bake(w: number, h: number, f: (x: number, y: number) => number) {
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = cv.getContext("2d");
  if (!g) return cv;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = f(x, y);
      if (p >= 0) img.data.set([(p >> 16) & 255, (p >> 8) & 255, p & 255, 255], (y * w + x) * 4);
    }
  g.putImageData(img, 0, 0);
  return cv;
}
/** だん（つつを よこから。上の ふちは 明るく・右は かげ） */
function blockArt(c: string, w: number, h: number) {
  const base = hexNum(c);
  return bake(w, h, (x, y) => {
    const [ex, ey] = [x === 0 || x === w - 1, y === 0 || y === h - 1];
    if (ex || ey) return ex && ey ? -1 : INK;
    const u = x / (w - 1);
    if (y === 1) return mix(base, 0xffffff, 0.5);
    if (y === h - 2) return mix(base, INK, 0.28);
    return u < 0.13 ? mix(base, 0xffffff, 0.25) : u > 0.8 ? mix(base, INK, 0.18) : base;
  });
}
/** 顔の 部品（k 紺・w 白・m 口・p ほお・b あせ）と、顔ごとの おき場所 */
const PART: Record<string, readonly string[]> = {
  brow: [".kkk.", "k...k"],
  browL: ["...kk", "kkk.."],
  browR: ["kk...", "..kkk"],
  eye: [".kk.", "kkkk", "kwkk", "kkkk", ".kk."],
  eyeUp: [".kk.", "kwkk", "kkkk", "kkkk", ".kk."],
  eyeJoy: ["..k..", ".k.k.", "k...k"],
  eyeX: ["k...k", ".k.k.", "..k..", ".k.k.", "k...k"],
  hige: [".kk..kk.", "k..kk..k"],
  mouth: ["k..k", ".kk."],
  mouthJoy: ["kkkkkk", "kmmmmk", ".kmmk.", "..kk.."],
  mouthWave: [".k..k.", "k.kk.k"],
  mouthO: [".kk.", "kmmk", "kmmk", ".kk."],
  sweat: [".b.", "bbb", ".b."],
  cheek: ["pp"],
  knot: ["..kk....", ".kwwk...", "kwwwwkk.", "kwwwwwwk", ".kwwkwwk", "..kwk.kk", "..kwk...", "...k...."],
};
const FACE: Record<Face, readonly (readonly [string, number, number])[]> = {
  base: [["brow", 13, 11], ["brow", 24, 11], ["eye", 14, 14], ["eye", 24, 14], ["cheek", 10, 20], ["cheek", 30, 20], ["hige", 17, 21], ["mouth", 19, 24]],
  worry: [["browL", 13, 11], ["browR", 24, 11], ["eyeUp", 14, 14], ["eyeUp", 24, 14], ["mouthWave", 18, 23], ["sweat", 31, 12]],
  happy: [["brow", 13, 10], ["brow", 24, 10], ["eyeJoy", 13, 15], ["eyeJoy", 24, 15], ["cheek", 10, 19], ["cheek", 30, 19], ["mouthJoy", 18, 21]],
  dizzy: [["eyeX", 13, 14], ["eyeX", 24, 14], ["mouthO", 19, 22]],
};
/** だるまさん（赤・白い 顔・白い バンダナ・金の おび） */
function darumaArt(face: Face) {
  const [w, h] = [DAR_W, DAR_H];
  const body = (x: number, y: number) => y >= 0 && y < h - 1 && ((x + 0.5 - 21) / (20.5 * Math.min(1, 0.86 + (y + 0.5) / 150))) ** 2 + ((y + 0.5 - 21) / 20) ** 2 <= 1;
  const faceIn = (x: number, y: number) => ((x + 0.5 - 21) / 13) ** 2 + ((y + 0.5 - 19.5) / 10.5) ** 2 <= 1;
  const cols: Record<string, number> = { k: INK, w: 0xffffff, m: 0xd0352c, p: 0xf4a3c4, b: 0x7fd0f5 };
  const stamp = new Map<number, number>();
  for (const [part, px, py] of [...FACE[face], ["knot", 34, 2] as const]) PART[part].forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && stamp.set((py + j) * w + px + i, cols[ch])));
  const red = hexNum(HEX[0]);
  const edge = (f: (x: number, y: number) => boolean, x: number, y: number) => !f(x - 1, y) || !f(x + 1, y) || !f(x, y - 1) || !f(x, y + 1);
  return bake(w, h, (x, y) => {
    const st = stamp.get(y * w + x);
    if (st !== undefined) return st;
    if (!body(x, y)) return -1;
    if (edge(body, x, y)) return INK;
    if (faceIn(x, y)) return edge(faceIn, x, y) ? INK : 0xfffaf2;
    // 白い バンダナ（おでこの 上）・金の おび・つや・かげ
    if (y === 4 || y === 8) return INK;
    if (y > 4 && y < 8) return 0xffffff;
    if (y >= 31 && y <= 33 && Math.abs(x + 0.5 - 21) < 11) return y === 32 && x % 4 === 1 ? 0xc99a22 : 0xf7d03a;
    const u = (x + 0.5 - 21) / 21;
    return u < -0.62 && y > 10 && y < 24 ? mix(red, 0xffffff, 0.3) : u > 0.55 ? mix(red, INK, 0.2) : red;
  });
}
/** 紙と 罫線と つくえ（暗い 画面では 紙を 少し 落ち着かせる） */
function paperArt(dark: boolean) {
  const [pp, rule, desk, grain] = dark ? [0xe9edf5, 0xd3dcec, 0xdcc9a6, 0xcbb48c] : [0xffffff, 0xdcebf8, 0xf1dfbd, 0xe4cc9f];
  return bake(W, H, (x, y) => (y > TABLE ? (y === TABLE + 1 ? INK : (y + (x >> 4)) % 7 === 0 ? grain : desk) : y % 12 === 8 ? rule : pp));
}
/** 台（木の 色） */
const baseArt = (w: number) => bake(w, BASE_H, (x, y) => (x === 0 || x === w - 1 || y === 0 || y === BASE_H - 1 ? INK : y === 1 ? 0xf3d8a8 : y > BASE_H - 4 ? 0xc18f52 : 0xdcae70));
/** 木づちの 頭（右が たたく 面） */
const headArt = (h: number) =>
  bake(HW, h, (x, y) => ((x === 0 || x === HW - 1) && (y === 0 || y === h - 1) ? -1 : x === 0 || x === HW - 1 || y === 0 || y === h - 1 ? INK : x === 4 || x === 19 ? 0xa8703a : y === 1 ? 0xf0cf96 : x > 19 ? 0xe9c58a : y > h - 4 ? 0xc0894a : 0xd9a35b));

/* ───── 遊びの 中身（canvas に 描く） ───── */

/** ready 止まっている・build だんが おちてくる・move うごいている・next つぎの 回を まつ（どこまで？）・over おしまい */
type Phase = "ready" | "build" | "move" | "next" | "over";
type End = { win: boolean; n: number; of: number; round: number; best: boolean; first: boolean; coin: number; found: boolean };
type Me = "base" | "happy" | "oops";
type Ui = { mode: Mode; phase: Phase; n: number; of: number; round: number; k: number; side: 1 | -1; colors: readonly number[]; say: string; sayN: number; me: Me; held: boolean; hits: number; end: End | null };
const UI0: Ui = { mode: "easy", phase: "ready", n: 0, of: 3, round: 1, k: 0, side: 1, colors: [], say: "", sayN: 0, me: "base", held: false, hits: 0, end: null };
type Hooks = { ui(p: Partial<Ui>): void; live(t: string): void };
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; n?: number };
type Fly = { c: number; x: number; y: number; dir: number; t0: number; slot: number };
type Ham = { hx: number; hy: number; gx: number; gy: number; s: 1 | -1; h: number };
type Key = "hold" | "let" | "go" | "up" | "down" | "left" | "right" | "esc";
type Game = ReturnType<typeof createGame>;
/** はじめの ひとこと（あそびかたごと） */
const START: Record<Mode, string> = {
  easy: "ぐーっと おして、みどりで はなしてね",
  normal: "ぐーっと おして、みどりで はなしてね",
  hard: "ほそくて たかい！ ずれたら はんたいがわから",
  endless: "ぜんぶ とばすと、1\u00a0だん ふえるよ",
};
const SAY = {
  good: ["スコーン！ うまい！", "きれいに ぬけた！", "その ちょうし！"],
  wobble: ["セーフ！ ぐらぐら〜", "ふう… たってる！", "あぶなかった〜"],
  weak: ["よわい！ もうすこし つよく", "コツン… もう 1\u00a0回！"],
  strong: ["つよすぎ〜！ でも セーフ", "ドカン！ びっくりした〜"],
};
/** 下から ならぶ 色（3 だんは ドミソの ように とびとび・ほかは となりどうし。はじまりは いろいろ） */
function colorsFor(n: number) {
  const s = Math.floor(rand() * (n === 3 ? 4 : 9 - n));
  return Array.from({ length: n }, (_, i) => s + (n === 3 ? 2 * i : i));
}
/** メーター（0→1→0 を くりかえす） */
const tri = (u: number) => (u % 1 < 0.5 ? 2 * (u % 1) : 2 - 2 * (u % 1));
/** 木づちが とまる 時間（ミリ秒）・とんだ だんが つくえに つくまで・つぎの 回まで・たおれて けっかまで */
const T = { fly: 620, next: 900, down: 1300 };

function createGame(cv: HTMLCanvasElement, hooks: Hooks, mode0: Mode) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  type Art = { c: CanvasRenderingContext2D; bg: HTMLCanvasElement; dark: boolean; blk: HTMLCanvasElement[]; mini: HTMLCanvasElement[]; dar: Record<Face, HTMLCanvasElement>; base: HTMLCanvasElement; head: HTMLCanvasElement; size: string; font: string };
  let art: Art | null = null;
  let [S, gone, held, seen] = [1, false, false, true];
  let mode = mode0;
  let [round, total, k, side, hits, built, swingP] = [1, 0, 0, 1 as 1 | -1, 0, 0, 0];
  let s: Spec = specOf(mode);
  let w: World = newWorld(s, colorsFor(s.n));
  let phase: Phase = "ready";
  /** ためている（id：指・マウス。-1 は キーと 下の ボタン。stage：遊ぶ所を おした） */
  let charge: { t0: number; id: number; x: number; y: number; stage: boolean } | null = null;
  let swing: { t0: number; p: number; dur: number } | null = null;
  let ham: Ham | null = null;
  let band: { k: number; L: Outcome[]; R: Outcome[] } | null = null;
  /** だるまさんの 顔（faceT まで。そのあとは ふつう） */
  let [face, faceT] = ["base" as Face, 0];
  /** 遊びの 時間（止めている あいだは 進まない）・木づちが あたった・だんが おちてくる はじまり・つぎの 回・たおれて けっか・コマ… */
  let [gt, hamT, build, nextT, endT, raf, last, acc, tapT, cost, rate, slow] = [0, -1e9, -1e9, 0, 0, 0, 0, 0, -1e9, 0, 1, 0];
  let shelf: number[] = [];
  const fly: Fly[] = [];
  const fx: Fx[] = [];
  const owe = { track: false, coin: 0, unlock: false };
  let [payT, trackT] = [0, 0];
  let ui: Ui = { ...UI0, mode };

  const sync = (p: Partial<Ui>) => {
    ui = { ...ui, ...p };
    hooks.ui(p);
  };
  const say = (t: string, me: Me = "base") => sync({ say: t, me, sayN: ui.sayN + 1 });
  const setFace = (f: Face, ms: number) => ([face, faceT] = [f, gt + ms]);
  const faceNow = (): Face => (gt < faceT ? face : "base");
  const nowStatic = () => (w.col ? w.k + (w.stuck ? 1 : 0) : w.blocks.length);
  const board = (): Partial<Ui> => ({ mode, phase, n: total, of: s.n, round, k, side, colors: w.blocks.map((b) => b.c), hits });
  const meter = (ms: number) => tri(ms / 1000 / s.period);

  /** あたらしい だん（どこまで？ は つぎの 回）。show：上から おちてくる */
  function fresh(m: Mode, r: number, show: boolean) {
    [mode, round, s] = [m, r, specOf(m, r)];
    w = newWorld(s, colorsFor(s.n));
    [k, charge, swing, ham, band, faceT, shelf, built, nextT] = [0, null, null, null, null, 0, [], 0, 0];
    [fly.length, fx.length] = [0, 0];
    const anim = show && !calm();
    build = anim ? gt : -1e9;
    if (art) bakeSpec();
    if (anim) {
      phase = "build";
      sync(board());
    } else ready();
  }
  /** 止まった：メーターの 色を 用意する。かたほうの がわが ほとんど 赤なら、もう かたほうへ（おしている 指が あれば その がわ） */
  function ready() {
    phase = "ready";
    k = Math.max(0, Math.min(k, w.blocks.length - 1));
    band = null;
    const green = (o: readonly Outcome[]) => o.filter((x) => x === 1).length;
    if (w.blocks.length && w.out.length) {
      const { L, R } = both();
      const [mine, other] = side > 0 ? [green(L), green(R)] : [green(R), green(L)];
      if (other >= 3 && mine < other * 0.4) {
        side = side > 0 ? -1 : 1;
        say(`こんどは ${side > 0 ? "左" : "右"}から たたこう！`);
      }
    }
    if (charge?.stage) aim(charge.x, charge.y);
    sync(board());
  }
  /** メーターの 色（左から・右から。ねらう だんが かわったら 作りなおす） */
  const both = () => (band && band.k === k ? band : (band = { k, L: bands(w, k, 1, NB), R: bands(w, k, -1, NB) }));
  const bandNow = () => (phase !== "ready" || !w.blocks.length ? null : side > 0 ? both().L : both().R);

  /* ── 描く ── */

  function bakeSpec() {
    const size = `${s.bw}x${s.bh}`;
    if (!art || art.size === size) return;
    Object.assign(art, { size, blk: HEX.map((c) => blockArt(c, s.bw, Math.round(s.bh))), base: baseArt(s.bw + 2 * BASE_OUT), head: headArt(Math.round(s.bh + 3)) });
  }
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    S = cv.width / W;
    draw();
  }
  /** 絵を（まん中 x, y は 下むきの マス・a 回す・wd, ht 大きさ・f -1 で 左右 反対） */
  function put(img: HTMLCanvasElement, x: number, y: number, a = 0, wd = img.width, ht = img.height, f = 1) {
    const c = art?.c;
    if (!c) return;
    if (!a && f > 0) return c.drawImage(img, Math.round((x - wd / 2) * S), Math.round((y - ht / 2) * S), Math.round(wd * S), Math.round(ht * S));
    c.setTransform(S * f * Math.cos(a), S * f * Math.sin(a), -S * Math.sin(a), S * Math.cos(a), x * S, y * S);
    c.drawImage(img, -wd / 2, -ht / 2, wd, ht);
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  const box = (x: number, y: number, wd: number, ht: number, col: string) => {
    if (!art) return;
    art.c.fillStyle = col;
    const [X, Y] = [Math.round(x * S), Math.round(y * S)];
    art.c.fillRect(X, Y, Math.max(1, Math.round((x + wd) * S) - X), Math.max(1, Math.round((y + ht) * S) - Y));
  };
  function text(t: string, x: number, y: number, size: number, fill: string, alpha = 1) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(12, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.34), strokeStyle: "#ffffff", fillStyle: fill, globalAlpha: alpha });
    const half = c.measureText(t).width / 2 + 4;
    const [X, Y] = [Math.min(cv.width - half, Math.max(half, x * S)), Math.min(cv.height - px, Math.max(px, y * S))];
    c.strokeText(t, X, Y);
    if (fill !== NAVY) Object.assign(c, { lineWidth: Math.max(2, px * 0.16), strokeStyle: NAVY }).strokeText(t, X, Y);
    c.fillText(t, X, Y);
    c.globalAlpha = 1;
  }
  /** 木づちの 場所（ねらう だんの よこ。柄を にぎる 所 g の まわりに まわる） */
  function hamAt(): Ham | null {
    const b = w.blocks[k];
    if (!b) return null;
    const hx = X0 + b.x - (side * s.bw) / 2 - side * (1 + HW / 2);
    const hy = Y0 - (k + 0.5) * s.bh;
    return { hx, hy, gx: hx - side * HL * Math.sin(HPSI), gy: hy - HL * Math.cos(HPSI), s: side, h: Math.round(s.bh + 3) };
  }
  /** 木づち（wv：ひいた 分。0〜1・まいなすは ふりぬき）。ひくと うしろへ さがって、頭が 少し 上を むく */
  function drawHammer(hm: Ham, wv: number) {
    const A = art;
    if (!A) return;
    const off = -hm.s * PULL * wv;
    const { c } = A;
    for (const [lw, col] of [[5.4, NAVY], [3.2, "#c8955a"]] as const) {
      Object.assign(c, { lineWidth: lw * S, strokeStyle: col, lineCap: "round" });
      c.beginPath();
      c.moveTo((hm.gx + off) * S, hm.gy * S);
      c.lineTo((hm.hx + off) * S, hm.hy * S);
      c.stroke();
    }
    put(A.head, hm.hx + off, hm.hy, -hm.s * 0.3 * Math.max(0, wv), HW, hm.h, hm.s);
  }
  /** つちの ひき（ためると うしろへ・ふる・ふりぬいて もどる） */
  function windNow(): number {
    if (charge && phase === "ready") return 0.06 + 0.94 * meter(clock() - charge.t0);
    if (swing) {
      const u = Math.min(1, (gt - swing.t0) / Math.max(1, swing.dur));
      return (0.06 + 0.94 * swing.p) * (1 - u * u);
    }
    const u = (gt - hamT) / 260;
    return u < 1 ? -0.12 * Math.sin(Math.PI * u) : 0;
  }
  function drawMeter() {
    const b = bandNow() ?? (band ? band[side > 0 ? "L" : "R"] : null);
    const [x0, y0, mw, mh] = [26, 6, 128, 9];
    box(x0 - 1, y0 - 1, mw + 2, mh + 2, NAVY);
    if (!b) return box(x0, y0, mw, mh, "#eef1f7");
    b.forEach((o, i) => box(x0 + (i * mw) / b.length, y0, mw / b.length + 0.05, mh, BAND[o]));
    if (phase !== "ready" && art) {
      art.c.globalAlpha = 0.55;
      box(x0, y0, mw, mh, "#ffffff");
      art.c.globalAlpha = 1;
    }
    const p = charge && phase === "ready" ? meter(clock() - charge.t0) : swing ? swing.p : -1;
    if (p < 0) return;
    const px = x0 + p * mw;
    box(px - 1.2, y0 - 2.5, 2.4, mh + 5, NAVY);
    box(px - 0.5, y0 - 1.5, 1, mh + 3, "#ffffff");
    if (b[Math.round(p * (b.length - 1))] === 1) text("いまだ！", Math.min(Math.max(px, 30), 150), y0 + mh + 8, 6.5, "#1d9a55");
  }
  function draw() {
    const A = art;
    if (!A) return;
    const t0 = clock();
    if (A.dark !== mqDark.matches) [A.dark, A.bg] = [mqDark.matches, paperArt(mqDark.matches)];
    const { c } = A;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(A.bg, 0, 0, cv.width, cv.height);
    drawMeter();
    // 台と、止まっている だん（はじめは 上から 1 つずつ おちてくる）
    put(A.base, X0, Y0 + BASE_H / 2);
    const bt = (i: number) => (build < 0 ? 1 : Math.min(1, Math.max(0, (gt - build - i * 110) / 220)));
    const drop = (i: number) => (1 - bt(i)) ** 2 * 70;
    const m = w.mir ? -1 : 1;
    const ns = nowStatic();
    for (let i = 0; i < ns; i++) if (bt(i) > 0) put(A.blk[w.blocks[i].c], X0 + m * w.blocks[i].x, Y0 - (i + 0.5) * s.bh - drop(i));
    // ねらう だん（止まって いる とき：白い わく）
    const tb = w.blocks[k];
    if (phase === "ready" && tb && !swing) {
      const [x, y] = [X0 + tb.x - s.bw / 2 + 1.5, Y0 - (k + 1) * s.bh + 1.5];
      for (const [a, b, wd, ht] of [[0, 0, s.bw - 3, 1], [0, s.bh - 4, s.bw - 3, 1], [0, 0, 1, s.bh - 3], [s.bw - 4, 0, 1, s.bh - 3]]) box(x + a, y + b, wd, ht, "#ffffff");
    }
    if (w.slide) put(A.blk[w.slide.c], X0 + m * w.slide.x, Y0 - (w.k + 0.5) * s.bh);
    const dar = A.dar[faceNow()];
    if (w.col) {
      const { cx, cy, th } = w.col;
      const [cs, sn] = [Math.cos(th), Math.sin(th)];
      for (const q of w.col.ps) put(q.c < 0 ? dar : A.blk[q.c], X0 + m * (cx + q.qx * cs + q.qy * sn), Y0 - (cy - q.qx * sn + q.qy * cs), m * th);
    } else if (w.state !== "down" && bt(ns) > 0) put(dar, X0 + w.dx, Y0 - ns * s.bh - DAR_H / 2 - drop(ns));
    for (const d of w.debris) put(d.c < 0 ? dar : A.blk[d.c], X0 + d.x, Y0 - d.y, d.a);
    // ぐるぐる（たおれた だるまさんの まわりに 星）
    const dd = w.debris.find((d) => d.c < 0);
    if (dd)
      for (let i = 0; i < 3; i++) {
        const a = (calm() ? 0 : gt / 300) + (i * Math.PI * 2) / 3;
        box(X0 + dd.x + Math.cos(a) * 16 - 1.5, Y0 - dd.y - 22 + Math.sin(a) * 4 - 1.5, 3, 3, i % 2 ? "#f7d03a" : "#ee82b4");
      }
    const hm = phase === "ready" || phase === "build" ? hamAt() : phase === "move" ? ham : null;
    if (hm && (phase !== "build" || bt(ns) >= 1)) drawHammer(hm, windNow());
    // とばした だん（つくえの 上に ならぶ・とんでいく とちゅう）
    shelf.forEach((cc, i) => put(A.mini[cc], 14 + i * 21.7, TABLE + 13));
    // （とんでいく とちゅうの だんは、だんだん 小さく なって つくえへ）
    for (const f of fly) {
      const u = Math.min(1, (gt - f.t0) / T.fly);
      const [tx, ty, qx] = [14 + f.slot * 21.7, TABLE + 13, f.x + f.dir * 70];
      const qy = Math.min(f.y, ty) - 70;
      const [x, y] = [(1 - u) ** 2 * f.x + 2 * u * (1 - u) * qx + u * u * tx, (1 - u) ** 2 * f.y + 2 * u * (1 - u) * qy + u * u * ty];
      put(A.blk[f.c], x, y, calm() ? 0 : f.dir * u * Math.PI * 4, s.bw + (20 - s.bw) * u, s.bh + (9 - s.bh) * u);
    }
    // ことば・はじける 点
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (gt - f.t) / 1000;
      const life = f.s ? (f.big ? 1.1 : 0.9) : 0.5;
      if (age > life) fx.splice(i, 1);
      else if (f.s) text(f.s, f.x, f.y - (calm() ? 0 : age * 14), f.big ? 12 : 8, f.c, age < life - 0.25 ? 1 : 0.5);
      else
        for (let j = 0; j < (f.n ?? 0); j++) {
          const a = (j / (f.n ?? 1)) * 6.283 + f.x;
          box(f.x + Math.cos(a) * (4 + age * 60) - 1.2, f.y + Math.sin(a) * (4 + age * 60) - 1.2, 2.4, 2.4, j % 3 ? f.c : "#ffffff");
        }
    }
    cost = clock() - t0;
  }

  /* ── 時間（止めている あいだは 進まない） ── */

  const stopped = () => !art || gone || held || !seen || document.hidden;
  const busy = () => phase === "build" || phase === "move" || phase === "next" || !!charge || !!swing || fly.length > 0 || fx.length > 0 || gt - hamT < 300 || nextT > 0 || endT > 0 || (w.state === "down" && !still(w)) || (gt < faceT && faceT - gt < 5000);
  function kick() {
    if (raf || stopped()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (stopped()) return;
    const t0 = clock();
    const dt = Math.min(50, Math.max(0, now - last)) * rate;
    last = now;
    gt += dt;
    // おしたまま 止まるのを まつ（メーターは 止まってから 0 から）
    if (charge && phase !== "ready") charge.t0 = clock();
    if (phase === "build") {
      for (const n = w.blocks.length; built <= n && gt - build >= built * 110 + 220; built++) ring("box", 0.2, [built < n ? SCALE[w.blocks[built].c] : 12]);
      if (gt - build > w.blocks.length * 110 + 260) ready();
    }
    if (swing && gt - swing.t0 >= swing.dur) strike();
    if (w.state === "move" || (w.state === "down" && !still(w))) {
      for (acc += dt / 1000; acc >= DT; acc -= DT) {
        step(w);
        for (const e of w.ev.splice(0)) happen(e);
        if (w.state !== "move" && w.state !== "down") break;
      }
    } else acc = 0;
    for (let i = fly.length - 1; i >= 0; i--)
      if (gt - fly[i].t0 >= T.fly) {
        shelf[fly[i].slot] = fly[i].c;
        ring("chip", 0.1, [SCALE[fly[i].c] + 12]);
        fly.splice(i, 1);
      }
    if (nextT && gt >= nextT) fresh(mode, round + 1, true);
    if (endT && gt >= endT) finish(false);
    draw();
    slow = Math.max(slow, clock() - t0);
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }

  /* ── できごと ── */

  const pop = (x: number, y: number, t: string, col = NAVY, big = false) => fx.push({ t: gt, x, y, s: t, c: col, big });
  function strike() {
    const sw = swing;
    swing = null;
    if (!sw) return;
    hamT = gt;
    hits++;
    if (!hit(w, k, sw.p, side)) return ready();
    phase = "move";
    acc = 0;
    sync({ phase, hits });
  }
  function happen(e: Ev) {
    const m = w.mir ? -1 : 1;
    if (e.k === "hit") {
      ring("pluck", 0.3, [-12]);
      if (swingP > s.hi) pop(X0 + m * e.x, Y0 - e.y - 14, "ドカン！", "#d0352c");
    } else if (e.k === "out") {
      total++;
      fly.push({ c: e.c, x: X0 + m * e.x, y: Y0 - e.y, dir: m, t0: gt, slot: shelf.length + fly.length });
      ring("bell", 0.42, [SCALE[e.c]]);
      pop(X0 + m * (e.x + 26), Y0 - e.y - 12, "スコーン！", HEX[e.c], true);
      fx.push({ t: gt, x: X0 + m * (e.x + s.bw / 2), y: Y0 - e.y, c: HEX[e.c], n: calm() ? 0 : 10 });
      setFace("happy", 900);
      if (!trackedOnce) {
        trackedOnce = owe.track = true;
        window.clearTimeout(trackT);
        trackT = window.setTimeout(payTrack, PAY_MS);
      }
      sync({ n: total });
    } else if (e.k === "stuck") {
      ring("pop", 0.24, [-7]);
      pop(X0 + m * e.x, Y0 - e.y - 14, "コツン");
    } else if (e.k === "land") {
      if (e.v > 60) ring("pluck", Math.min(0.3, e.v / 900), [-19]);
    } else if (e.k === "tap") {
      if (gt - tapT > 70 && e.v > 0.25) {
        tapT = gt;
        ring("pop", Math.min(0.16, 0.04 + e.v * 0.04), [5]);
      }
    } else if (e.k === "fall") {
      setFace("worry", 1e9);
      ring("swish", 0.3, [0]);
      pop(X0, Y0 - nowStatic() * s.bh - 50, "あぶない！", "#d0352c", true);
    } else if (e.k === "down") {
      setFace("dizzy", 1e9);
      ring("pluck", 0.32, [-3, -8, -13], 0.14);
      endT = gt + T.down;
      say("あ〜っ、たおれた〜", "oops");
    } else if (e.k === "rest") afterRest();
  }
  function afterRest() {
    if (w.state === "clear") {
      setFace("happy", 1e9);
      ring("box", 0.36, [0, 4, 7, 12], 0.1);
      fx.push({ t: gt, x: X0 + w.dx, y: Y0 - DAR_H, c: "#f7d03a", n: calm() ? 0 : 16 });
      if (mode !== "endless") return finish(true);
      // どこまで？：つぎの 回（1 だん ふえる）
      const n = specOf(mode, round + 1).n;
      pop(X0, Y0 - 70, "クリア！", "#1d9a55", true);
      say(`つぎは ${nb(n, "だん")}！`, "happy");
      hooks.live(`ぜんぶ とばした！ つぎは ${nb(n, "だん")}。いままで ${nb(total, "だん")}。`);
      [phase, nextT] = ["next", gt + T.next];
      return sync({ phase });
    }
    const was = w.stuck ? "weak" : swingP > s.hi ? "strong" : w.maxTh > 0.1 ? "wobble" : "good";
    say(pick(SAY[was]), was === "good" ? "happy" : was === "weak" ? "base" : "oops");
    if (was === "wobble" || was === "strong") setFace("worry", 700);
    const c = w.out[w.out.length - 1] ?? 0;
    // とばしたら、つちは また いちばん 下へ（よわくて のこった ときは 同じ だん）
    if (!w.stuck) k = 0;
    hooks.live(w.stuck ? "よわくて、だんが すこし すべっただけ。もう 1\u00a0回！" : `${NAME[c]}の だんを とばした！ のこり ${nb(w.blocks.length, "だん")}。`);
    ready();
  }
  function finish(win: boolean) {
    [endT, phase, charge] = [0, "over", null];
    const r = getRec();
    const day = todayKey();
    const got = r.coinDay === day ? r.coinN : 0;
    const stage = mode === "endless" ? null : mode;
    const first = !!stage && win && !r.clears[stage];
    const best = stage ? !win && total > r.top[stage] : total > r.best;
    const coin = first || (!stage && best && got < COIN_MAX) ? 1 : 0;
    const found = win && mode === "hard" && !getSaved().found.otoshi;
    saveRec({
      ...r,
      plays: r.plays + 1,
      best: mode === "endless" ? Math.max(r.best, total) : r.best,
      clears: stage && win ? { ...r.clears, [stage]: r.clears[stage] + 1 } : r.clears,
      top: stage ? { ...r.top, [stage]: Math.max(r.top[stage], total) } : r.top,
      ...(!stage && coin ? { coinDay: day, coinN: got + 1 } : {}),
    });
    owe.coin += coin;
    owe.unlock ||= win && mode === "hard";
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, PAY_MS);
    sync({ ...board(), phase, end: { win, n: total, of: mode === "endless" ? total : s.n, round, best, first, coin, found } });
    if (win) say("やったね！ ぜんぶ とばした！", "happy");
    const how = mode === "endless" ? `${round}\u00a0回め、とばした だん ${nb(total, "こ")}。` : `とばした だん ${total} / ${s.n}。`;
    hooks.live(`${win ? "ぜんぶ とばした！ だるまさん にっこり。" : "だるまさんが たおれた…"}${how}${coin ? "コイン +1。" : ""}`);
    if (!win) ring("pluck", 0.3, [-5, -9], 0.2);
    kick();
  }
  function payTrack() {
    window.clearTimeout(trackT);
    if (owe.track) track("otoshi");
    owe.track = false;
  }
  function pay() {
    window.clearTimeout(payT);
    payTrack();
    if (owe.coin) addCoins(owe.coin);
    if (owe.unlock) unlock("otoshi");
    [owe.coin, owe.unlock] = [0, false];
  }
  function reset(m: Mode = mode) {
    pay();
    [total, hits, endT] = [0, 0, 0];
    fresh(m, 1, true);
    sync({ ...board(), end: null, say: START[m], me: "base", sayN: ui.sayN + 1 });
    kick();
  }

  /* ── 手（指・マウス・キー） ── */

  const toWorld = (x: number, y: number) => {
    const r = cv.getBoundingClientRect();
    return [((x - r.left) / r.width) * W, ((y - r.top) / r.height) * H] as const;
  };
  function blockAt(x: number, y: number) {
    return w.blocks.findIndex((b, i) => Math.abs(x - X0 - b.x) < s.bw / 2 + 2 && y < Y0 - i * s.bh + 1 && y > Y0 - (i + 1) * s.bh - 1);
  }
  /** おした 所で、つちの がわ（だんの まん中より 左なら 左から）と ねらう だん */
  function aim(x: number, y: number) {
    const [wx, wy] = toWorld(x, y);
    const i = blockAt(wx, wy);
    if (i >= 0) setK(i, false);
    side = wx < X0 + (w.blocks[k]?.x ?? 0) ? 1 : -1;
    sync({ side, k });
  }
  /** ためはじめ（うごいて いれば、止まってから メーターが うごく） */
  function begin(id: number, x: number, y: number, stage = false) {
    primeAudio();
    charge = { t0: clock(), id, x, y, stage };
    setFace("worry", 1e9);
    kick();
  }
  function release() {
    const c = charge;
    charge = null;
    faceT = 0;
    if (!c) return kick();
    const ms = clock() - c.t0;
    if (phase !== "ready" || ms < HOLD_MIN) {
      if (phase === "ready") pop(X0, 40, "おしたまま ためて、はなす！", "#4c3ec9");
      return kick();
    }
    swingP = meter(ms);
    ham = hamAt();
    swing = { t0: gt, p: swingP, dur: 110 - 60 * swingP };
    ring("swish", 0.14 + 0.18 * swingP, [0]);
    kick();
  }
  function setK(n: number, announce: boolean) {
    const kk = Math.max(0, Math.min(w.blocks.length - 1, n));
    if (kk === k || phase !== "ready") return;
    k = kk;
    sync({ k });
    if (announce) hooks.live(`下から ${nb(k + 1, "だんめ")}（${NAME[w.blocks[k].c]}）を ねらう。`);
    kick();
  }
  function hold(v: boolean) {
    if (v === held) return;
    held = v;
    if (v) [charge, faceT] = [null, face === "worry" ? 0 : faceT];
    sync({ held });
    kick();
  }
  const onTheme = () => draw();
  function onVis() {
    if (document.hidden) charge = null;
    else kick();
  }
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", pay);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    /** 章が 近づいた：絵を 用意して 1 まい 描く */
    near() {
      if (art || gone) return;
      const c = cv.getContext("2d");
      if (!c) return;
      const dar = { base: darumaArt("base"), worry: darumaArt("worry"), happy: darumaArt("happy"), dizzy: darumaArt("dizzy") };
      art = { c, bg: paperArt(mqDark.matches), dark: mqDark.matches, blk: [], mini: HEX.map((h) => blockArt(h, 20, 9)), dar, base: cv, head: cv, size: "", font: getComputedStyle(cv).fontFamily || "sans-serif" };
      bakeSpec();
      ro?.observe(cv);
      sync({ ...board(), say: START[mode] });
      layout();
      document.fonts?.load(`16px ${art.font}`, "スコーンコツンドカンあぶないいまだおしたままためてはなすクリア！").then(() => draw(), () => {});
    },
    visible(v: boolean) {
      seen = v;
      if (!v) charge = null;
      kick();
    },
    hold,
    setMode: (m: Mode) => phase !== "move" && reset(m),
    again: (m?: Mode) => reset(m),
    /** 指・マウスで おした（左右で つちの がわ・だんの 上なら その だん）。つかんだら true */
    down(id: number, x: number, y: number) {
      if (held) {
        hold(false);
        return false;
      }
      if (phase === "over" || charge || swing || !art) return false;
      if (phase === "ready") aim(x, y);
      begin(id, x, y, true);
      return true;
    },
    move(id: number, x: number, y: number) {
      // たてに 大きく うごいた（ページを うごかそうと した）：ためるのを やめる
      if (charge?.id !== id || Math.abs(y - charge.y) < 28 || Math.abs(y - charge.y) < Math.abs(x - charge.x)) return;
      [charge, faceT] = [null, 0];
      kick();
    },
    up(id: number) {
      if (charge?.id === id) release();
    },
    cancel(id: number) {
      if (charge?.id === id) [charge, faceT] = [null, 0];
      kick();
    },
    /** キー（と 下の ボタン）：hold ためる・let はなす・go ためはじめ／たたく・up down だん・left right がわ・esc やめる */
    key(kk: Key) {
      if (held) hold(false);
      if (phase === "over" || !art || (swing && kk !== "let")) return;
      if (kk === "hold") return void (!charge && begin(-1, 0, 0));
      if (kk === "let") return void (charge?.id === -1 && release());
      if (kk === "go") return void (charge ? release() : begin(-1, 0, 0));
      if (kk === "esc") return void (([charge, faceT] = [null, 0]), kick());
      if (kk === "up" || kk === "down") return setK(k + (kk === "up" ? 1 : -1), true);
      if (phase !== "ready") return;
      side = kk === "left" ? 1 : -1;
      sync({ side });
      hooks.live(`つちは ${side > 0 ? "左" : "右"}から。`);
      kick();
    },
    pay,
    destroy() {
      pay();
      [gone, art] = [true, null];
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", pay);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ phase, mode, round, total, k, side, hits, state: w.state, mir: w.mir, blocks: w.blocks.map((b) => [b.c, Math.round(b.x * 10) / 10]), dx: Math.round(w.dx * 10) / 10, held, seen, raf: raf > 0, ready: !!art, S, charge: !!charge, fly: fly.length, fx: fx.length, shelf: [...shelf], owe: { ...owe }, rec: getRec(), end: ui.end, gt }),
          /** 強さ p で いますぐ たたく（だん kk・がわ sd） */
          hit: (p: number, kk = k, sd: 1 | -1 = side) => {
            if (phase !== "ready" || !art) return false;
            [k, side, swingP] = [Math.max(0, Math.min(kk, w.blocks.length - 1)), sd, p];
            ham = hamAt();
            swing = { t0: gt, p, dur: 0 };
            kick();
            return true;
          },
          bands: () => (bandNow() ?? []).join(""),
          fast: (r = 4) => (rate = r),
          end: (win = true) => ((total = win ? s.n : total), finish(win)),
          /** 描く 時間・1 コマで いちばん 長かった 時間（ミリ秒。読むと 0 に もどる） */
          cost: () => cost,
          slow: () => [slow, (slow = 0)][0],
        }
      : null,
  };
}

/* ───── 画面 ───── */

export function SecretOtoshi() {
  const rec = useRec();
  const found = !!useSaved().found.otoshi;
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const resRef = useRef<HTMLParagraphElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);
  /** キーで あそんでいる（けっかで フォーカスを うつす） */
  const kbUse = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const box = boxRef.current;
    if (!cv || !box) return;
    const g = createGame(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), live: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)) }, getRec().mode);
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
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.15), { threshold: [0, 0.15, 0.4] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuOtoshi = g.dev;
    return () => {
      off();
      window.clearInterval(poll);
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuOtoshi;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // キーで あそんで いたら：けっかの 見出しへ
  useEffect(() => {
    if (kbUse.current && ui.end) resRef.current?.focus({ preventScroll: true });
  }, [ui.end]);

  /** 遊ぶ所（stage）か 下の ボタンを おした */
  const down = (e: ReactPointerEvent<HTMLElement>, stage: boolean) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    kbUse.current = false;
    const g = gameRef.current;
    if (!g || !(stage ? g.down(e.pointerId, e.clientX, e.clientY) : (g.key("hold"), true))) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が 外れた ときなど */
    }
  };
  const up = (e: ReactPointerEvent<HTMLElement>, stage: boolean) => {
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    if (stage) gameRef.current?.up(e.pointerId);
    else gameRef.current?.key("let");
  };
  const lost = (e: ReactPointerEvent<HTMLElement>, stage: boolean) => (stage ? gameRef.current?.cancel(e.pointerId) : gameRef.current?.key("esc"));
  const onKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const space = e.key === " " || e.key === "Spacebar";
    const map: Record<string, Key> = { Enter: "go", ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Escape: "esc" };
    const k: Key | undefined = space ? (e.type === "keydown" ? "hold" : "let") : e.type === "keydown" ? map[e.key] : undefined;
    // ボタンが おされた ことに ならないように
    if (space || e.key === "Enter") e.preventDefault();
    if (!k || (e.repeat && (space || k === "go"))) return;
    if (k !== "esc") e.preventDefault();
    primeAudio();
    kbUse.current = true;
    g.key(k);
  };
  const again = (byKey: boolean, m?: Mode) => {
    primeAudio();
    kbUse.current = byKey;
    if (m) saveRec({ ...getRec(), mode: m });
    gameRef.current?.again(m);
    if (byKey) window.setTimeout(() => hitRef.current?.focus({ preventScroll: true }), 0);
  };

  const e = ui.end;
  const mode = ui.colors.length || e ? ui.mode : rec.mode;
  const next = e?.win && mode !== "endless" ? MODES[MODES.indexOf(mode) + 1] : undefined;
  const cname = ui.colors[ui.k] !== undefined ? NAME[ui.colors[ui.k]] : "";
  const where = cname ? `いま ねらう だん：下から ${ui.k + 1}\u00a0だんめ（${cname}）。つちは ${ui.side > 0 ? "左" : "右"}から。` : "";
  return (
    <section className="hm-sec hs-do" aria-labelledby="hs-do-h">
      <div className="hm-wrap">
        <h2 id="hs-do-h" className="hm-h2 px-title">
          白紙<wbr />だるま<wbr />おとし
        </h2>
        <p className="hm-lead">
          <span className="keep">{"だるまさんを"}</span>{" "}
          <span className="keep">{"たおさずに、"}</span>
          <span className="keep">{"下の 色を とばそう。"}</span>
        </p>
        <div className="hs-do-seg" role="group" aria-label="あそびかた">
          {MODES.map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} disabled={ui.phase === "move"} onClick={(ev) => ((kbUse.current = ev.detail === 0), saveRec({ ...getRec(), mode: m }), gameRef.current?.setMode(m))}>
              <span>{ML[m].name}</span>
              <small>{ML[m].note}</small>
            </button>
          ))}
        </div>

        <div ref={boxRef} className="hs-do-box">
          <div className="hs-do-bar">
            <span key={`${ui.me}${ui.sayN}`} className={`hs-do-me is-${ui.me}`} aria-hidden="true">
              <DressedShiro size={36} />
            </span>
            <p className="hs-do-say" aria-hidden="true">{ui.say}</p>
            <p className="hs-do-score">
              <small>{mode === "endless" ? `${ui.round}\u00a0回め` : "とばした"}</small>
              <b>{ui.n}</b>
              {mode !== "endless" && <small>{`/ ${ui.of}`}</small>}
            </p>
          </div>
          <div className="hs-do-stage">
            <canvas
              ref={cvRef} width={1} height={1} role="img"
              aria-label={ui.colors.length ? `だるまおとしの 台。だんは 下から ${ui.colors.map((c) => NAME[c]).join("・")}。その 上に だるまさん。${where}` : "だるまおとしの 台"}
              onPointerDown={(ev) => down(ev, true)} onPointerMove={(ev) => gameRef.current?.move(ev.pointerId, ev.clientX, ev.clientY)} onPointerUp={(ev) => up(ev, true)}
              onPointerCancel={(ev) => lost(ev, true)} onLostPointerCapture={(ev) => lost(ev, true)} onContextMenu={(ev) => ev.preventDefault()}
            />
            {!ui.hits && ui.phase === "ready" && !ui.held && <p className="hs-do-tip" aria-hidden="true">おして ためて、はなす！</p>}
            {ui.held && <p className="hs-do-tip is-held">さわると つづき</p>}
            {e && (
              <div className={`hs-do-res${e.win ? " is-win" : ""}`}>
                <p ref={resRef} className="hs-do-res-h" tabIndex={-1}>
                  {e.win ? "ぜんぶ とばした！" : mode === "endless" ? `${e.round}\u00a0回めで たおれた` : "たおれちゃった…"}
                </p>
                <p className="hs-do-res-n">
                  {"とばした だん "}
                  <b>{e.n}</b>
                  {mode !== "endless" && ` / ${e.of}`}
                </p>
                {(e.best || e.first || e.coin > 0 || e.found) && (
                  <p className="hs-do-tags">
                    {e.best && <span className="is-gold">さいこう きろく！</span>}
                    {e.first && <span className="is-gold">はじめて クリア！</span>}
                    {e.coin > 0 && <span>コイン +1</span>}
                    {e.found && <span>ひみつ「だるまおとし名人」</span>}
                  </p>
                )}
                <div className="hs-do-res-go">
                  <button type="button" className="hm-btn hm-btn--main" onClick={(ev) => again(ev.detail === 0)}>もう一回</button>
                  {next && <button type="button" className="hm-btn" onClick={(ev) => again(ev.detail === 0, next)}>{`「${ML[next].name}」へ`}</button>}
                </div>
              </div>
            )}
          </div>
          <div className="hs-do-ctl">
            <button
              ref={hitRef} type="button" className="hs-do-hit" aria-describedby="hs-do-help" disabled={!!e}
              onPointerDown={(ev) => down(ev, false)} onPointerUp={(ev) => up(ev, false)} onPointerCancel={(ev) => lost(ev, false)} onLostPointerCapture={(ev) => lost(ev, false)}
              onKeyDown={onKey} onKeyUp={onKey} onContextMenu={(ev) => ev.preventDefault()}
            >
              <span className="keep">ためて、</span>
              <span className="keep">はなす！</span>
              {cname && <small>{`${ui.side > 0 ? "左" : "右"}から・下から ${ui.k + 1}\u00a0だんめ`}</small>}
            </button>
          </div>
        </div>

        <div className="hs-do-foot">
          <SoundSwitch className="hs-do-sound" />
          <p className="hs-do-how">
            {["おした がわから つちが 来るよ。", "だんを ちょんと おすと、", "その だんを ねらう。"].map((t) => <span key={t} className="keep">{t}</span>)}
          </p>
          <p className={found ? "hs-do-note is-found" : "hs-do-note"}>
            {rec.plays > 0 && <span className="keep">{`クリア：やさしい ${rec.clears.easy}・ふつう ${rec.clears.normal}・むずかしい ${rec.clears.hard}`}</span>}{" "}
            {rec.best > 0 && <span className="keep">{`どこまで？ ベスト ${nb(rec.best, "だん")}`}</span>}{" "}
            <span className="keep">{found ? "ひみつ「だるまおとし名人」、見つけました！" : "「むずかしい」を たおさずに ぜんぶ とばすと、ひみつが 見つかるよ。"}</span>
          </p>
          <p id="hs-do-help" className="hs-do-help">
            {["キーボードでも あそべます", "（スペースを おして ためて、", "はなすと たたく・", "↑ ↓ で だん・← → で がわ）"].map((t) => <span key={t} className="keep">{t}</span>)}
          </p>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
