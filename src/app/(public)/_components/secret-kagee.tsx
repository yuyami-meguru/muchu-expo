"use client";

/*
 * しろの かげえ（ひみつのホーム）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * くらい へやに うかぶ 白い 紙の かけらを まわすと、しろの ちょうちんで できた かべの かげが、ぴったりの むきで 1 つの 絵に なる。
 * 絵（16）は secret-kagee-data.ts、かけらの 切り方・むきの 計算は secret-kagee-engine.ts
 * - まわす：絵の 中を なぞる（よこ・たて）・矢印キー（Shift で 少しずつ）。9 まい目からは［ひねる］の バー・Q／E・2 本の 指で ひねりも
 * - あたたかさ：せいかいに 近づくと、上の 8 つの まめでんきゅう（8 色。ド〜ド の 音）が 1 つずつ つき、ちょうちんと かべが あたたかい 色に なって、かげの ピントも あう
 * - せいかい（7〜11 度 以内。はなした ときは 少し ひろめ）で すいつく：かけらが 1 まいの 絵に かさなって かべへ とび、8 色の 輪が ひろがって、絵本の ページの 中で 絵が うごきだす。
 *   うらがわから 見た むき（左右が さかさま）も せいかい。ひねりで 同じに 見える 絵（ほし）は、どの かどが 上でも せいかい
 * - ［ヒント］：こたえの ほうへ 3 分の 1 だけ まわる（紙の やじるしつき）・［はじめから］・絵の なまえを おすと 16 の 一らん（できた 絵は 小さな かげ、ほかは ？）・
 *   できた 絵が 4 まいに なると［かげえ げきじょう］（できた 絵が つぎつぎ うごく）・しろ・かけら・かげ・まめでんきゅう（ドから じゅんに ぜんぶ）・できた 絵も おすと うごく
 * - ごほうび（絵が かべに ついて 0.8 秒あと。それより 早く ほかへ 行ったら その とき）：1 まい できる → track("kagee")（1 日 1 回）・
 *   16 まい ぜんぶ → unlock("kagee")・4 まいの まとまりが はじめて そろうたびに addCoins(1)
 * - 記録は その端末だけ（localStorage の muchu-kagee。{ v: 1, done: できた 絵の 番号 1〜16, paid: コインを わたした まとまり 1〜4 }）。残せない ブラウザでも 遊べる
 * - なぞって まわすのは 絵の 中（touch-action: none）で おした 指だけ。うごいている あいだだけ コマを 回す。ほかの タブ・白紙の 演出・絵が かくれたら 止める。近づくまで 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuKagee（state・goto(1〜16)・solve・turn(よこ, たて, ひねり)・at(ミリ秒)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { clamp01, easeInOut, easeOut, lerp, SCALE, smooth } from "./opening/util";
import { GROUPS, PAINT, PICS, SHIRO_AT, SHIRO_HAPPY, shadowOf, type Act, type Fx, type Move, type Pic } from "./secret-kagee-data";
import { cutUp, facing, goalOf, matOf, mul, planeOf, trace, wrap, type Goal, type Mat, type Piece, type Poly, type Pose } from "./secret-kagee-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-kagee.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const any = <X,>(a: readonly X[]) => a[Math.floor(rand() * a.length)];
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** #rrggbb どうしを まぜる（k は 2 つ目の わりあい） */
const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), clamp01(k))).toString(16).padStart(2, "0")).join("")}`;
/** 音（-50 より 下は おやすみ） */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, i) => void (n > -50 && playNote({ n, kind, v }, undefined, undefined, at + i * gap)));
}

/* ───── その端末だけの記録（localStorage の muchu-kagee） ───── */

const KEY = "muchu-kagee";
/** done：できた 絵（1〜16）・paid：コインを わたした まとまり（1〜4） */
type Rec = { v: 1; done: number[]; paid: number[] };
const NO_REC: Rec = { v: 1, done: [], paid: [] };
const NUMS = PICS.map((_, i) => i + 1);
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const has = (x: unknown, all: number[]) => (Array.isArray(x) ? all.filter((n) => x.includes(n)) : []);
    return { v: 1, done: has(o.done, NUMS), paid: has(o.paid, [1, 2, 3, 4]) };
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
/** できていない はじめの 絵（0〜15。ぜんぶ できて いれば 0） */
const firstOpen = (r: Rec) => Math.max(0, PICS.findIndex((_, i) => !r.done.includes(i + 1)));
const groupOf = (i: number) => Math.floor(i / 4);
const groupDone = (r: Rec, gi: number) => [1, 2, 3, 4].every((k) => r.done.includes(gi * 4 + k));
/** おねがいを 数えた 日（1 日 1 回） */
let trackedDay = "";

/* ───── 色・場所（よこ 100 × たて 130 の ますめ） ───── */

const NAVY = "#1f2547";
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const [VW, VH] = [100, 130];
/** かべに はった 白い 紙 */
const SHEET = { x: 7, y: 11, w: 86, h: 76 } as const;
const [WX, WY] = [SHEET.x + SHEET.w / 2, SHEET.y + SHEET.h / 2];
/** 紙の めくれた かど */
const CURL = [[SHEET.x + SHEET.w + 0.3, SHEET.y + SHEET.h - 6], [SHEET.x + SHEET.w - 6.4, SHEET.y + SHEET.h + 0.3], [SHEET.x + SHEET.w - 5.2, SHEET.y + SHEET.h - 5]] as const;
/** うかぶ かけらの まん中・ちょうちんの まん中・ゆかの 高さ */
const [CX, CY, LX, LY, FLOOR] = [64, 101, 64, 120, 108];
/** 絵の 1 ますが いくつ ぶんか：かげ・うごきだした 絵・うかぶ かけら */
const [PLAY, LIVE, NEAR] = [0.64, 0.765, 0.195];
/** 見る 人の むき（ランプの むきから ずらして、かけらだけ 見ても 答えが わからない ように する。よこは はじめの むきの がわへ） */
const CAM = { yaw: 34, pitch: -14 } as const;
/** かげを ぼかす とき：小さく かく わりあい（いちばん 大きい とき）と、ずらし方 */
const SMALL = 0.6;
const BLUR = [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, 0]] as const;
const bulbAt = (i: number) => [8 + i * 12, 6.9 + 3.2 * Math.sin(((8 + i * 12) / VW) * Math.PI)] as const;

/** ミリ秒：むきが あう → かべに つく → 色が ひろがる → うごきだす → ごほうび → 札 → おわり */
const T = { turn: 340, land: 1040, bloom: 720, life: 1380, pay: 1840, panel: 2050, end: 4700 } as const;
const LIFE = (T.end - T.life) / 1000;
const SHOW_MS = 2300;
const TWIST_FROM = 8;
const snapOf = (i: number) => [11, 9, 8, 7][groupOf(i)];
/** まめでんきゅうが つく 角度（せいかいの 角度に たす。7 つ目・6 つ目 … 1 つ目） */
const STEPS = [5, 11, 18, 27, 38, 50, 64];
const COLD = ["つめた〜い…", "おばけ みたい…？", "ばらばら だね"];
const WARM = ["", "ひんやり…", "すこし あたたかい", "あたたかく なってきた", "あたたかい！", "いいぞ いいぞ！", "あつい！", "あと ちょっと！"];

/* ───── 絵を canvas の 形に ───── */

type ArtLayer = { parts: (readonly [string, Path2D])[]; all: Path2D; mv?: Move; flat?: boolean };
type Art = { layers: ArtLayer[]; holes: Path2D | null; bg: (readonly [string, Path2D])[] };
const pathOf = (ps: readonly Poly[]) => {
  const p = new Path2D();
  for (const q of ps) {
    p.moveTo(q[0], q[1]);
    for (let i = 2; i < q.length; i += 2) p.lineTo(q[i], q[i + 1]);
    p.closePath();
  }
  return p;
};
const arts = new Map<number, Art>();
function artOf(i: number): Art {
  const hit = arts.get(i);
  if (hit) return hit;
  const pic = PICS[i];
  const art: Art = {
    layers: pic.layers.map((l) => ({ parts: l.p.map(([c, s]) => [PAINT[c], pathOf([s])] as const), all: pathOf(l.p.map(([, s]) => facing(s, 1))), mv: l.mv, flat: l.flat })),
    holes: pic.holes ? pathOf(pic.holes) : null,
    bg: pic.bg.map(([c, s]) => [PAINT[c], pathOf([s])] as const),
  };
  arts.set(i, art);
  return art;
}
/** かげの 形（紙は 時計まわり・穴は はんたい） */
const shapesOf = (p: Pic) => [...shadowOf(p).map((s) => facing(s, 1)), ...(p.holes ?? []).map((s) => facing(s, -1))];
const dMemo = new Map<number, string>();
/** 一らんの 小さな かげ（SVG の d） */
function dOf(i: number) {
  const d = dMemo.get(i) ?? shapesOf(PICS[i]).map((q) => `M${q.map((v) => Math.round(v * 2) / 2).join(" ")}Z`).join("");
  dMemo.set(i, d);
  return d;
}

/** 絵 ぜんぶの うごき（t 秒。[よこ, たて, 度, よこの のび, たての のび]。あし（50, 94）を 中心に） */
function moveOf(act: Act, t: number): [number, number, number, number, number] {
  const e = smooth(t / 0.3) * smooth((LIFE - t) / 0.5);
  const w = (hz: number) => Math.sin(t * hz * 2 * Math.PI);
  const arc = Math.sin(clamp01(t / LIFE) * Math.PI);
  switch (act) {
    case "hop": {
      const p = (t * 1.5) % 1;
      const up = 4 * p * (1 - p);
      const squash = Math.max(0, 1 - up * 5) * 0.12;
      return [0, -15 * up * e, 0, 1 + squash * e, 1 - squash * 1.3 * e];
    }
    case "swim":
      return [-9 * w(0.6) * e, 4 * w(1) * e, 4 * w(1.1) * e, 1 + 0.03 * w(2.2) * e, 1];
    case "flap":
      return [0, (-5 - 5 * w(2.8)) * e, 3 * w(1.4) * e, 1, 1];
    case "sway":
      return [0, 0, 2.4 * w(0.9) * e, 1, 1 + 0.025 * w(1.8) * e];
    case "rock":
      return [4 * w(0.5) * e, 2.4 * w(1) * e, 6 * w(0.8) * e, 1, 1];
    case "drive":
      return [10 * Math.sin((t / LIFE) * 2 * Math.PI) * e, Math.abs(w(3.4)) * -1.8 * e, 1.2 * w(1.7) * e, 1, 1];
    case "float":
      return [5 * w(0.4) * e, -9 * arc * e, 3 * w(0.6) * e, 1, 1];
    case "puff":
      return [-7 * arc * e, Math.abs(w(1.6)) * -2 * e, 0, 1 + 0.03 * w(3.2) * e, 1 - 0.03 * w(3.2) * e];
    case "lick":
      return [0, 0, 5 * w(0.8) * e, 1 + 0.05 * w(1.6) * e, 1 - 0.05 * w(1.6) * e];
    case "swing":
      return [0, 0, 2 * w(0.55) * e, 1, 1];
    case "pour":
      return [-5 * e, -6 * e, 15 * e + 1.6 * w(2) * e, 1, 1];
    case "spin":
      return [0, -5 * e, 360 * easeInOut(clamp01((t - 0.2) / 1.5)), 1 + 0.06 * w(1.6) * e, 1 + 0.06 * w(1.6) * e];
    case "wave":
      return [0, 0, 4 * w(0.85) * e, 1 + 0.02 * w(1.7) * e, 1 - 0.02 * w(1.7) * e];
    default:
      return [0, -4 * Math.abs(w(1.2)) * e, 0, 1 + 0.04 * w(2.4) * e, 1 - 0.04 * w(2.4) * e];
  }
}

/** まわりに 出る もの：way は 出方・gap は 出る あいだ（秒）・r は 大きさ・c は 色 */
const FX: Record<Fx, { way: "up" | "fall" | "pop" | "side"; gap: number; r: number; c: string }> = {
  clover: { way: "pop", gap: 0.09, r: 3.4, c: "gGhy" },
  bubble: { way: "up", gap: 0.1, r: 3, c: "wS" },
  note: { way: "up", gap: 0.2, r: 4.6, c: "robph" },
  heart: { way: "up", gap: 0.16, r: 4, c: "hrR" },
  drop: { way: "pop", gap: 0.05, r: 2.4, c: "wSs" },
  puff: { way: "up", gap: 0.12, r: 4, c: "wl" },
  cloud: { way: "side", gap: 0.3, r: 5, c: "w" },
  smoke: { way: "up", gap: 0.15, r: 5, c: "roygsbph" },
  spark: { way: "pop", gap: 0.1, r: 3.4, c: "yws" },
  confetti: { way: "fall", gap: 0.035, r: 2.2, c: "roygsbph" },
  steam: { way: "up", gap: 0.14, r: 3.6, c: "hwR" },
  star: { way: "fall", gap: 0.1, r: 3.2, c: "wYy" },
  snow: { way: "fall", gap: 0.05, r: 1.8, c: "w" },
  petal: { way: "fall", gap: 0.06, r: 2.4, c: "hHw" },
};
type Bit = { k: Fx; x: number; y: number; vx: number; vy: number; g: number; t: number; life: number; r: number; a: number; va: number; c: string };

/** ちょうちん（9 × 11 ドット。i は あかり・j は まん中） */
const LANTERN = ["...kkk...", "..kdddk..", ".kiiiiik.", "kijjjjjik", "kijjjjjik", "kiiiiiiik", "kijjjjjik", "kijjjjjik", ".kiiiiik.", "..kdddk..", "...k.k..."];
const DIZZY = SHIRO_HAPPY.map((r, y) => (y === 7 ? ".k..kwkwkwwkwkwk.." : r));
const DOTS: Record<string, string> = { k: NAVY, w: "#ffffff", l: "#c9d3e6", h: "#ee82b4", d: "#8a5a2b" };

/* ───── 遊びの 中身（canvas に 描く） ───── */

type Phase = "play" | "win" | "show";
/** won：けっかの 札・armed：札の ボタンを おせる・first：はじめて できた・coin：コインを もらった・back：うらがわから できた・hand：はじめの 手の 絵・said：しろの ことば（tone は 色 0〜2） */
type Ui = { n: number; phase: Phase; lit: number; twist: number; won: boolean; armed: boolean; first: boolean; coin: boolean; back: boolean; hand: boolean; said: string; tone: number };
const UI0: Ui = { n: -1, phase: "play", lit: 0, twist: 0, won: false, armed: false, first: false, coin: false, back: false, hand: false, said: "", tone: 0 };
type Hooks = { ui(u: Ui): void; live(t: string): void };
type Game = ReturnType<typeof createGame>;

/** cold・hot は へや（つめたい・あたたかい。hot を あかりの あたたかさの ぶんだけ すかす）・cv は うごく もの */
function createGame(cold: HTMLCanvasElement, hot: HTMLCanvasElement, cv: HTMLCanvasElement, hooks: Hooks) {
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => layout());
  let g: CanvasRenderingContext2D | null = null;
  let [W, H, D, U, OX, OY] = [0, 0, 1, 1, 0, 0];
  let [gone, held, seen, raf, until, last] = [false, false, true, 0, 0, 0];
  /** かげを 小さく かく 紙と、ぼかす 紙 */
  const wall = document.createElement("canvas");
  const blur = document.createElement("canvas");
  const [wallG, blurG] = [wall.getContext("2d"), blur.getContext("2d")];
  const cache = new Map<string, HTMLCanvasElement>();
  const pageCv = document.createElement("canvas");
  let pageKey = "";

  let n = -1;
  let pieces: Piece[] = [];
  let pose: Pose = { yaw: 0, pitch: 0, twist: 0 };
  let from: Pose = pose;
  let goal: Goal = goalOf(pose, 1);
  let phase: Phase = "play";
  /** lit：ついた まめでんきゅう・glow：あかりの あたたかさ（なめらかに おいかける）・bob：かけらの ゆらゆら（うごいた ぶんの 時間） */
  let [lit, glow, openAt, bob] = [0, 0, -9e9, 0];
  /** あとは ひねるだけ（ひねりの 絵） */
  let almost = false;
  /** mute：とちゅうで せいかいを 通っても すいつかない */
  let tween: { from: Pose; to: Pose; t0: number; ms: number; mute: boolean; end?: () => void } | null = null;
  /** 手を はなした あとの いきおい（度／秒） */
  let [vy, vp] = [0, 0];
  let [spun, spunAt, dizzyTill, hopAt, happyTill, popAt, partyTill, scaleAt] = [0, 0, -9e9, -9e9, -9e9, -9e9, -9e9, 0];
  let arrow: { t0: number; a: number; twist: number } | null = null;
  /** せいかいの あと：はじまった 時・止める 時刻（確かめる用）・左右が さかさまか・もういちど うごかした ところか */
  let [t0, frozen, mir, again] = [0, -1, false, false];
  let cues: { at: number; f: (quiet: boolean) => void }[] = [];
  let bits: Bit[] = [];
  let bitAt = 0;
  let show: { list: number[]; i: number; t0: number } | null = null;
  let flash: { i: number; t: number } | null = null;
  let liveT: ReturnType<typeof setTimeout> | undefined;
  let idleT: ReturnType<typeof setTimeout> | undefined;
  const owe = { track: false, pay: false };
  const fingers = new Map<number, { x: number; y: number; t: number }>();
  let tap: { x: number; y: number; t: number; moved: number } | null = null;

  /** 画面に つたえる（かわった ときだけ） */
  let shown: Ui = UI0;
  const tell = (p: Partial<Ui>) => {
    const next = { ...shown, ...p };
    if ((Object.keys(p) as (keyof Ui)[]).every((k) => shown[k] === next[k])) return;
    shown = next;
    hooks.ui(next);
  };
  const say = (said: string, tone = 1) => tell({ said, tone });
  const pic = () => PICS[Math.max(0, n)];

  /* ── 道具 ── */

  const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  const keep = (key: string, make: () => HTMLCanvasElement) => {
    const el = cache.get(key) ?? make();
    cache.set(key, el);
    return el;
  };
  /** ドット絵（1 マス 1 ピクセル） */
  const dots = (key: string, rows: readonly string[], map: Record<string, string>) =>
    keep(key, () => {
      const el = canvasOf(rows[0].length, rows.length);
      const q = el.getContext("2d");
      rows.forEach((r, y) =>
        [...r].forEach((ch, x) => {
          if (!q || !map[ch]) return;
          q.fillStyle = map[ch];
          q.fillRect(x, y, 1, 1);
        }),
      );
      return el;
    });
  const put = (c: CanvasRenderingContext2D, im: HTMLCanvasElement, x: number, y: number, s: number) => {
    c.imageSmoothingEnabled = false;
    c.drawImage(im, x, y, im.width * s, im.height * s);
    c.imageSmoothingEnabled = true;
  };
  /** まるい あかり */
  const halo = (c: CanvasRenderingContext2D, col: string, x: number, y: number, r: number, a: number) => {
    if (a <= 0.01) return;
    const im = keep(`halo${col}`, () => {
      const el = canvasOf(64, 64);
      const q = el.getContext("2d");
      const soft = q?.createRadialGradient(32, 32, 2, 32, 32, 32);
      if (!q || !soft) return el;
      const rgb = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)).join(",");
      for (const [s, v] of [[0, 0.9], [0.3, 0.45], [0.65, 0.12], [1, 0]]) soft.addColorStop(s, `rgba(${rgb},${v})`);
      q.fillStyle = soft;
      q.fillRect(0, 0, 64, 64);
      return el;
    });
    c.globalAlpha = clamp01(a);
    c.drawImage(im, x - r, y - r, r * 2, r * 2);
    c.globalAlpha = 1;
  };
  /** 白い 紙の 形（右下の かどが めくれている） */
  const sheetPath = (c: CanvasRenderingContext2D) => {
    const { x, y, w, h } = SHEET;
    c.beginPath();
    for (const [px, py] of [[x, y + 0.4], [x + w, y - 0.3], [x + w + 0.3, y + h - 6], [x + w - 6.4, y + h + 0.3], [x - 0.4, y + h]]) c.lineTo(px, py);
    c.closePath();
  };

  /* ── へや（うごかない もの。大きさが かわった ときだけ 描く） ── */

  function bakeRoom(el: HTMLCanvasElement, warm: boolean) {
    const q = el.getContext("2d");
    if (!q) return;
    el.width = cv.width;
    el.height = cv.height;
    q.setTransform(D * U, 0, 0, D * U, D * OX, D * OY);
    const [x0, x1, y0] = [-OX / U, (W - OX) / U, -OY / U];
    const fill = (c: string | CanvasGradient, x: number, y: number, w: number, h: number) => {
      q.fillStyle = c;
      q.fillRect(x, y, w, h);
    };
    const shape = (c: string | CanvasGradient, ps: readonly (readonly [number, number])[]) => {
      q.beginPath();
      for (const [x, y] of ps) q.lineTo(x, y);
      q.fillStyle = c;
      q.fill();
    };
    const up = q.createLinearGradient(0, y0, 0, FLOOR);
    (warm ? ["#3b2a52", "#7a4a52"] : ["#171d44", "#2a3470"]).forEach((c, i) => up.addColorStop(i, c));
    fill(up, x0, y0, x1 - x0, FLOOR - y0);
    for (let x = Math.floor(x0 / 10) * 10; x < x1; x += 10) fill("rgba(255,255,255,0.035)", x, y0, 5, FLOOR - y0);
    // ゆか（木の いた）
    fill(warm ? "#8a5848" : "#32376a", x0, FLOOR, x1 - x0, VH - FLOOR);
    fill(warm ? "#5a3540" : "#1b2150", x0, FLOOR, x1 - x0, 1.1);
    [114.5, 122].forEach((y, r) => {
      fill("rgba(20,22,56,0.28)", x0, y, x1 - x0, 0.5);
      for (let x = Math.floor(x0 / 34) * 34 + r * 15; x < x1; x += 34) fill("rgba(20,22,56,0.28)", x, y - 6.8, 0.5, 6.8);
    });
    const pool = (x: number, y: number, r: number, rgb: string, a: number, sy = 1) => {
      q.save();
      q.translate(x, y);
      q.scale(1, sy);
      const p = q.createRadialGradient(0, 0, 0, 0, 0, r);
      p.addColorStop(0, `rgba(${rgb},${a})`);
      p.addColorStop(1, `rgba(${rgb},0)`);
      q.fillStyle = p;
      q.fillRect(-r, -r, r * 2, r * 2);
      q.restore();
    };
    pool(LX, 124, 46, warm ? "255,196,110" : "150,186,255", warm ? 0.6 : 0.34, 0.3);
    pool(WX, WY, 78, warm ? "255,170,90" : "120,160,255", warm ? 0.5 : 0.25);
    // ちょうちんから 紙へ ひろがる 光
    const [far, rgb] = [SHEET.y + SHEET.h - 6, warm ? "255,214,140" : "170,200,255"];
    const beam = q.createLinearGradient(0, LY, 0, far);
    beam.addColorStop(0, `rgba(${rgb},${warm ? 0.5 : 0.3})`);
    beam.addColorStop(1, `rgba(${rgb},0.05)`);
    shape(beam, [[LX - 3, LY], [SHEET.x, far], [SHEET.x + SHEET.w, far], [LX + 3, LY]]);
    // 白い 紙
    q.save();
    q.translate(1.2, 1.8);
    sheetPath(q);
    q.fillStyle = "rgba(12,14,40,0.45)";
    q.fill();
    q.restore();
    const lamp = q.createRadialGradient(WX, WY, 6, WX, WY, 62);
    (warm ? ["#fffdf4", "#ffeec6", "#f2b877"] : ["#e3ecff", "#bccbf2", "#7f90cc"]).forEach((c, i) => lamp.addColorStop([0, 0.55, 1][i], c));
    sheetPath(q);
    q.fillStyle = lamp;
    q.fill();
    // 紙の ざらつき（決まった ところに うすい すじ）
    q.save();
    q.clip();
    for (let i = 0; i < 70; i++) fill(i % 2 ? "rgba(255,255,255,0.16)" : "rgba(90,90,150,0.07)", SHEET.x + ((i * 37.7) % SHEET.w), SHEET.y + ((i * 23.3) % SHEET.h), 1.2 + (i % 5) * 0.7, 0.3);
    q.restore();
    shape(warm ? "#ffe2ae" : "#d5e0fb", CURL);
    // はりがね・せんたくばさみ・まめでんきゅう
    q.strokeStyle = warm ? "#2c1d3a" : "#0f1436";
    q.lineWidth = 0.6;
    q.beginPath();
    for (let x = Math.floor(x0); x <= x1 + 1; x += 2) q.lineTo(x, 4.4 + 3.2 * Math.sin((clamp(x, 0, VW) / VW) * Math.PI));
    q.stroke();
    for (const [x, c] of [[26, HEX[0]], [74, HEX[5]]] as const) {
      fill(NAVY, x - 1.7, 5.6, 3.4, 8.2);
      fill(c, x - 1, 6.2, 2, 7);
      fill("rgba(255,255,255,0.5)", x - 1, 6.2, 0.7, 3);
    }
    for (let i = 0; i < 8; i++) bulb(q, i, 0);
    // ちょうちん
    halo(q, warm ? "#ffb54a" : "#a9c6ff", LX, LY, warm ? 21 : 17, warm ? 1 : 0.55);
    put(q, dots(warm ? "lanB" : "lanA", LANTERN, { ...DOTS, ...(warm ? { i: "#f39a2b", j: "#ffe27a" } : { i: "#a9c2f2", j: "#e6f0ff" }) }), LX - 4.3, LY - 5.2, 0.95);
  }

  function layout() {
    const [w, h] = [cv.clientWidth, cv.clientHeight];
    if (!g || gone || !w || !h) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === D) return;
    [W, H, D, U] = [w, h, d, Math.min(w / VW, h / VH)];
    [OX, OY] = [(w - VW * U) / 2, h - VH * U];
    cv.width = Math.round(w * d);
    cv.height = Math.round(h * d);
    for (const el of [wall, blur]) {
      el.width = Math.ceil(SHEET.w * U * d * SMALL) + 2;
      el.height = Math.ceil(SHEET.h * U * d * SMALL) + 2;
    }
    bakeRoom(cold, false);
    bakeRoom(hot, true);
    pageKey = "";
    cv.parentElement?.style.setProperty("--u", `${U.toFixed(3)}px`);
    cv.parentElement?.style.setProperty("--ox", `${OX.toFixed(1)}px`);
    draw(clock());
  }

  /* ── かげと かけら ── */

  /** かべの かげ。つめたい ときは ぼんやり（小さく かいて、ずらして かさねて、ひきのばす）・あたたかいと くっきり */
  function castShadow(c: CanvasRenderingContext2D, r: Mat, sharp: number, s: number) {
    const col = mix("#1d2455", "#3a2150", glow);
    c.globalAlpha = 0.9;
    if (sharp > 0.85 || !wallG || !blurG) {
      c.beginPath();
      for (const p of pieces) trace(c, p, planeOf(p, r), s, WX, WY);
      c.fillStyle = col;
      c.fill();
    } else {
      const k = U * D * lerp(0.28, SMALL, sharp);
      const [w, h, o] = [Math.ceil(SHEET.w * k), Math.ceil(SHEET.h * k), 1.3 * (1 - sharp)];
      wallG.clearRect(0, 0, w + 2, h + 2);
      wallG.beginPath();
      for (const p of pieces) trace(wallG, p, planeOf(p, r), s * k, (SHEET.w / 2) * k, (SHEET.h / 2) * k);
      wallG.fillStyle = col;
      wallG.fill();
      blurG.clearRect(0, 0, w + 2, h + 2);
      BLUR.forEach(([x, y], i) => {
        blurG.globalAlpha = 1 / (i + 1);
        blurG.drawImage(wall, 0, 0, w, h, x * o, y * o, w, h);
      });
      c.drawImage(blur, 0, 0, w, h, SHEET.x, SHEET.y, SHEET.w, SHEET.h);
    }
    c.globalAlpha = 1;
    // 紙から はみだした ところは けす
    const { x, y, w, h } = SHEET;
    for (const [a, b, d, e] of [[0, 0, VW, y], [0, y + h, VW, VH], [0, y, x, h], [x + w, y, VW, h]]) c.clearRect(a, b, d, e);
    c.globalCompositeOperation = "destination-out";
    c.beginPath();
    for (const [px, py] of [[x + w + 1, y + h - 7.2], [x + w + 1, y + h + 1], [x + w - 7.6, y + h + 1], CURL[2]]) c.lineTo(px, py);
    c.fill();
    c.globalCompositeOperation = "source-over";
  }

  /** 紙の かけら（cam から 見た 形。k は 0 → 1 で ひらたく・白く・かべの 大きさに なる） */
  function scraps(c: CanvasRenderingContext2D, r: Mat, k: number, x: number, y: number, s: number) {
    const v = mul(matOf(CAM.yaw * Math.sign(pic().from[0]) * (1 - k), CAM.pitch * (1 - k), 0), r);
    const [flat, far] = [1 - k, lerp(230, 4000, k)];
    const list = pieces
      .map((p) => {
        const [a, b] = [p.a * flat, p.b * flat];
        const l = 1 / Math.hypot(a, b, 1);
        const m = planeOf(p, v, flat);
        return { p, m, lamp: (r[8] - a * r[6] - b * r[7]) * l, eye: (v[8] - a * v[6] - b * v[7]) * l, deep: m[6] * p.cu + m[7] * p.cv + m[8] };
      })
      .sort((p, q) => p.deep - q.deep);
    c.lineJoin = "round";
    for (const { p, m, lamp, eye } of list) {
      c.beginPath();
      for (const q of p.ps) {
        for (let i = 0; i < q.length; i += 2) {
          const z = (far / (far - (m[6] * q[i] + m[7] * q[i + 1] + m[8]))) * s;
          c[i ? "lineTo" : "moveTo"](x + (m[0] * q[i] + m[1] * q[i + 1] + m[2]) * z, y + (m[3] * q[i] + m[4] * q[i + 1] + m[5]) * z);
        }
        c.closePath();
      }
      // 表は 白い 紙・うらは 8 色。ランプの あたる がわは 明るく、うらから すけると 少し くらい
      const bright = lerp(lamp * eye > 0 ? 0.45 + 0.55 * Math.abs(lamp) : 0.5 - Math.abs(lamp) * 0.25, 1, k);
      const face = mix("#f3f6ff", "#fff9ea", glow);
      c.strokeStyle = "rgba(20,24,66,0.9)";
      c.lineWidth = 0.9;
      c.stroke();
      c.fillStyle = eye > 0 ? mix("#7c88c4", face, bright) : mix(mix(NAVY, HEX[p.c], 0.35 + bright * 0.65), face, k * k);
      c.fill();
    }
  }

  /* ── できた 絵（絵本の ページ） ── */

  /** 絵（t 秒の うごき。white なら 白い 紙の まま） */
  function drawPic(c: CanvasRenderingContext2D, i: number, t: number, white: boolean) {
    const p = PICS[i];
    const art = artOf(i);
    const [dx, dy, deg, sx, sy] = white ? [0, 0, 0, 1, 1] : moveOf(p.act, t);
    const pivot = p.act === "spin" || p.act === "swim" ? 50 : 94;
    const e = white ? 0 : smooth(t / 0.3) * smooth((LIFE - t) / 0.5);
    c.save();
    c.translate(50 + dx, pivot + dy);
    c.rotate((deg * Math.PI) / 180);
    c.scale(sx, sy);
    c.translate(-50, -pivot);
    c.lineJoin = "round";
    c.strokeStyle = NAVY;
    if (i === PICS.length - 1) {
      // さいごは しろ：ドット絵の まま。白い バンダナが 8 色に かわる
      const k = white || t <= 0.4 || t > LIFE - 0.3 ? -1 : Math.floor(t * 5) % 8;
      const rows = k < 0 ? SHIRO_HAPPY : SHIRO_HAPPY.map((r, y) => (y < 6 ? r.replace(/w/g, "W").replace(/l/g, "L") : y === 6 ? r.replace("kwk", "kWk") : r));
      put(c, dots(`me${k}`, rows, k < 0 ? DOTS : { ...DOTS, W: HEX[k], L: mix(HEX[k], NAVY, 0.25) }), SHIRO_AT.x, SHIRO_AT.y, SHIRO_AT.s);
      c.restore();
      return;
    }
    for (const l of art.layers) {
      if (white && l.flat) continue;
      c.save();
      if (l.mv && !white) {
        const m = l.mv;
        const w = Math.sin((t * (m.hz ?? 1) + (m.ph ?? 0)) * 2 * Math.PI) * e;
        c.translate(m.x + (m.dx ?? 0) * w, m.y + (m.dy ?? 0) * w);
        c.rotate((((m.a ?? 0) * w + (m.spin ?? 0) * Math.min(t, LIFE)) * Math.PI) / 180);
        c.translate(-m.x, -m.y);
      }
      c.lineWidth = 4;
      if (!l.flat) c.stroke(l.all);
      c.fillStyle = "#ffffff";
      if (white) c.fill(l.all);
      else
        for (const [col, shape] of l.parts) {
          c.fillStyle = col;
          c.fill(shape);
        }
      c.restore();
    }
    if (art.holes) {
      c.lineWidth = 2.4;
      c.stroke(art.holes);
      c.fillStyle = white ? "#ffe9b8" : "#d5effc";
      c.fill(art.holes);
    }
    c.restore();
  }
  /** 絵の ますめに あわせる */
  const into = (c: CanvasRenderingContext2D, zoom: number) => {
    c.translate(WX, WY);
    c.scale(mir ? -zoom : zoom, zoom);
    c.translate(-50, -50);
  };
  /** 絵本の ページの うしろの 絵（1 まいだけ とっておく） */
  function pageOf(i: number) {
    const key = `${i}${mir}`;
    if (key === pageKey) return pageCv;
    pageKey = key;
    pageCv.width = Math.ceil((SHEET.w + 2) * U * D);
    pageCv.height = Math.ceil((SHEET.h + 2) * U * D);
    const q = pageCv.getContext("2d");
    if (!q) return pageCv;
    q.setTransform(D * U, 0, 0, D * U, (1 - SHEET.x) * D * U, (1 - SHEET.y) * D * U);
    sheetPath(q);
    q.clip();
    q.fillStyle = PAINT[PICS[i].sky];
    q.fillRect(0, 0, VW, VH);
    into(q, LIVE);
    for (const [col, p] of artOf(i).bg) {
      q.fillStyle = col;
      q.fill(p);
    }
    return pageCv;
  }
  /** 絵本の ページ（r は まん中から 色が ひろがった 大きさ）。絵は 紙の 外へ とびだしても いい */
  function page(c: CanvasRenderingContext2D, i: number, t: number, r: number, zoom: number) {
    const inked = () => {
      c.drawImage(pageOf(i), SHEET.x - 1, SHEET.y - 1, SHEET.w + 2, SHEET.h + 2);
      into(c, zoom);
      drawPic(c, i, t, false);
    };
    c.save();
    if (r < 70) {
      c.save();
      into(c, zoom);
      drawPic(c, i, 0, true);
      c.restore();
      c.beginPath();
      c.arc(WX, WY, Math.max(0, r - 11), 0, 7);
      c.clip();
    }
    inked();
    c.restore();
  }
  /** 8 色の 輪（赤が いちばん 外。へやじゅうに ひろがって きえる） */
  function rings(c: CanvasRenderingContext2D, r: number) {
    if (r <= 0 || r >= 84) return;
    c.save();
    c.globalAlpha = clamp01((84 - r) / 22);
    c.lineWidth = 1.7;
    HEX.forEach((h, k) => {
      if (r - k * 1.5 <= 0) return;
      c.strokeStyle = h;
      c.beginPath();
      c.arc(WX, WY, r - k * 1.5, 0, 7);
      c.stroke();
    });
    c.restore();
  }

  /* ── きらきら ── */

  /** high は ふらせる とき：どれだけ 上から（ばらけて おちる） */
  function spray(fx: Fx, at: readonly [number, number], zoom: number, high = 0) {
    const { way, r, c } = FX[fx];
    const side = mir ? -1 : 1;
    const [x0, y0] = [WX + (at[0] - 50) * zoom * side, WY + (at[1] - 50) * zoom];
    const [p, q] = [rand() - 0.5, rand()];
    const base = { k: fx, t: 0, a: rand() * 6.3, va: (rand() - 0.5) * 5, c: PAINT[any([...c])], r: r * (0.7 + rand() * 0.6) };
    if (way === "up") bits.push({ ...base, x: x0 + p * 5, y: y0, vx: (fx === "puff" ? -16 : fx === "smoke" ? 9 : p * 14) * side, vy: -13 - q * 11, g: -2, life: 1.3 + q * 0.5 });
    else if (way === "fall") bits.push({ ...base, x: SHEET.x + rand() * SHEET.w, y: SHEET.y - 2 - high, vx: fx === "star" ? 22 * side : p * 10, vy: 26 + q * 16, g: 3, life: 2.4 });
    else if (way === "side") bits.push({ ...base, x: mir ? SHEET.x + SHEET.w + 4 : SHEET.x - 4, y: SHEET.y + 8 + q * 46, vx: (34 + q * 12) * side, vy: 0, g: 0, life: 2.6 });
    else bits.push({ ...base, x: x0 + p * 62, y: y0 - q * 3, vx: p * 46, vy: -26 - q * 22, g: 70, life: 0.9 });
  }
  /** 絵の ふちから はじける きらきら */
  function burst() {
    const all = shapesOf(pic());
    for (let k = 0; k < 26; k++) {
      const q = all[k % all.length];
      const i = Math.floor((rand() * q.length) / 2) * 2;
      const [x, y] = [(q[i] - 50) * PLAY * (mir ? -1 : 1), (q[i + 1] - 50) * PLAY];
      const v = (26 + rand() * 34) / (Math.hypot(x, y) || 1);
      bits.push({ k: "spark", x: WX + x, y: WY + y, vx: x * v, vy: y * v, g: 14, t: 0, life: 0.7 + rand() * 0.5, r: 2.4 + rand() * 1.8, a: rand() * 6, va: 2, c: HEX[k % 8] });
    }
  }
  function drawBit(c: CanvasRenderingContext2D, b: Bit) {
    const { x, y, r, k, t } = b;
    const show = clamp01(Math.min(t / 0.12, (b.life - t) / 0.35));
    c.save();
    c.globalAlpha = show;
    c.fillStyle = b.c;
    c.strokeStyle = NAVY;
    c.lineWidth = 0.6;
    c.translate(x, y);
    c.beginPath();
    let line = true;
    if (k === "bubble") {
      c.arc(0, 0, r, 0, 7);
      c.strokeStyle = "#ffffff";
      c.stroke();
      c.globalAlpha = show * 0.45;
      line = false;
    } else if (k === "puff" || k === "smoke" || k === "snow") {
      c.arc(0, 0, k === "snow" ? r : r * (0.6 + t * 0.7), 0, 7);
      line = k === "smoke";
    } else if (k === "cloud") {
      c.arc(0, 0, r, 0, 7);
      for (const s of [-1, 1]) c.ellipse(s * r, r * 0.3, r * 0.75, r * 0.65, 0, 0, 7);
      line = false;
    } else if (k === "note") {
      c.rotate(Math.sin(b.a + t * 4) * 0.25);
      c.ellipse(-r * 0.3, r * 0.5, r * 0.42, r * 0.32, -0.4, 0, 7);
      c.rect(r * 0.02, -r * 0.75, r * 0.2, r * 1.25);
      c.moveTo(r * 0.1, -r * 0.8);
      c.quadraticCurveTo(r * 0.8, -r * 0.5, r * 0.6, r * 0.05);
      c.quadraticCurveTo(r * 0.6, -r * 0.25, r * 0.1, -r * 0.35);
    } else if (k === "heart" || k === "steam") {
      c.rotate(Math.sin(b.a + t * 3) * 0.3);
      c.moveTo(0, r * 0.8);
      c.bezierCurveTo(-r * 1.5, -r * 0.2, -r * 0.7, -r * 1.1, 0, -r * 0.35);
      c.bezierCurveTo(r * 0.7, -r * 1.1, r * 1.5, -r * 0.2, 0, r * 0.8);
    } else if (k === "confetti") {
      c.rotate(b.a + t * b.va);
      c.scale(1, Math.cos(t * 9 + b.a));
      c.rect(-r, -r * 0.6, r * 2, r * 1.2);
      line = false;
    } else if (k === "petal" || k === "drop") {
      c.rotate(k === "drop" ? Math.atan2(b.vy, b.vx) : b.a + t * b.va);
      c.ellipse(0, 0, r, r * 0.6, 0, 0, 7);
      line = false;
    } else if (k === "clover") {
      c.rotate(b.a + t * b.va);
      for (let q = 0; q < 4; q++) c.ellipse(Math.cos(q * 1.571) * r * 0.5, Math.sin(q * 1.571) * r * 0.5, r * 0.5, r * 0.5, 0, 0, 7);
    } else {
      // きらっ（4 つの かど）
      const s = r * (0.75 + 0.25 * Math.sin(t * 14 + b.a));
      for (let q = 0; q < 8; q++) c.lineTo(Math.cos((q * Math.PI) / 4) * (q % 2 ? s * 0.3 : s), Math.sin((q * Math.PI) / 4) * (q % 2 ? s * 0.3 : s));
      c.closePath();
    }
    if (line) c.stroke();
    c.fill();
    c.restore();
  }

  /* ── ぜんぶを 描く ── */

  const winT = (now: number) => (frozen >= 0 ? frozen : now - t0);
  /** かけらが かべへ とぶ ぐあい（0 → 1）と、その とき いる ところ */
  const flyAt = (t: number) => (phase === "win" ? easeInOut(clamp01((t - T.turn) / (T.land - T.turn))) : 0);
  const scrapAt = (k: number) => [lerp(CX, WX, k), lerp(CY + Math.sin(bob / 700) * 0.7, WY, k) - Math.sin(k * Math.PI) * 9] as const;
  function draw(now: number) {
    const c = g;
    if (!c || !W) return;
    const t = phase === "win" ? winT(now) : 0;
    const landed = phase === "win" && t >= T.land;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.clearRect(0, 0, cv.width, cv.height);
    hot.style.opacity = glow.toFixed(3);
    c.setTransform(D * U, 0, 0, D * U, D * OX, D * OY);
    const r = matOf(pose.yaw, pose.pitch, pose.twist);
    const grow = phase === "win" || held ? 1 : easeOut((now - openAt) / 480, 3);
    let wide = 0;
    if (phase === "show" && show) {
      const s = (now - show.t0) / 1000;
      wide = calm() ? 99 : 14 + easeOut(s / 0.5) * 74;
      page(c, show.list[show.i], calm() ? 0 : Math.min(s, LIFE - 0.6), wide, LIVE);
    } else if (landed) {
      // ひろがりながら、すこし ふくらんで もどる
      const b = clamp01((t - T.land - 90) / T.bloom);
      const puff = 1 + 0.07 * Math.sin(b * Math.PI);
      wide = b * b * 30 + b * 56;
      page(c, n, Math.max(0, (t - T.life) / 1000), again ? 99 : wide, again ? LIVE : lerp(PLAY, LIVE, easeOut(b, 3)) * puff);
    } else castShadow(c, r, phase === "win" ? 1 : glow * glow, PLAY * grow);
    drawBulbs(c, now, t);
    drawMe(c, now, landed || phase === "show");
    if (!landed && phase !== "show") {
      const k = flyAt(t);
      const pop = 1 + 0.2 * Math.sin(clamp01((now - popAt) / 360) * Math.PI);
      const [x, y] = scrapAt(k);
      scraps(c, r, k, x, y, lerp(NEAR * pop, PLAY, k * k) * grow);
    }
    rings(c, wide);
    if (landed && !again && t < T.land + 420) {
      // かさなった しゅんかんの ひかり
      const f = 1 - (t - T.land) / 420;
      halo(c, "#fff6d8", WX, WY, 74 - f * 34, f);
      sheetPath(c);
      c.fillStyle = `rgba(255,255,255,${(f * 0.75).toFixed(3)})`;
      c.fill();
    }
    for (const b of bits) drawBit(c, b);
    if (arrow) drawArrow(c, now);
  }

  /** まめでんきゅう（a は あかるさ 0〜1） */
  function bulb(c: CanvasRenderingContext2D, i: number, a: number) {
    const [x, y] = bulbAt(i);
    halo(c, HEX[i], x, y + 0.6, 8, a * 0.9);
    c.fillStyle = NAVY;
    c.fillRect(x - 1.1, y - 3.4, 2.2, 2);
    c.beginPath();
    c.arc(x, y + 0.6, 2.5, 0, 7);
    c.lineWidth = 0.8;
    c.strokeStyle = NAVY;
    c.fillStyle = a > 0.02 ? mix("#59639a", HEX[i], 0.25 + a * 0.75) : "#59639a";
    c.fill();
    c.stroke();
    c.fillStyle = `rgba(255,255,255,${0.35 + a * 0.55})`;
    c.beginPath();
    c.arc(x - 0.8, y - 0.3, 0.7, 0, 7);
    c.fill();
  }
  function drawBulbs(c: CanvasRenderingContext2D, now: number, t: number) {
    const party = phase === "show" || now < partyTill || (phase === "win" && t > T.turn);
    const moving = party && !calm() && (phase !== "win" || t < T.end);
    for (let i = 0; i < 8; i++) {
      const hit = flash?.i === i ? clamp01(1 - (now - flash.t) / 500) : 0;
      const a = Math.max(party || i < lit ? (moving ? 0.55 + 0.45 * Math.sin(now / 110 - i * 0.8) : 1) : 0, hit);
      if (a || phase !== "play") bulb(c, i, a);
    }
  }
  /** しろと、ちょうちんの さお */
  function drawMe(c: CanvasRenderingContext2D, now: number, party: boolean) {
    const s = 1.14;
    const glad = now < partyTill || (party && (phase === "show" || winT(now) < T.end));
    const hop = calm() ? 0 : Math.sin(clamp01((now - hopAt) / 420) * Math.PI) * 5 + (glad ? Math.abs(Math.sin(now / 150)) * 3 : 0);
    const mood = now < dizzyTill ? "dizzy" : party || now < happyTill || now < partyTill ? "happy" : "plain";
    const [x, y] = [9, 123 - 18 * s - hop];
    for (const [col, w] of [[NAVY, 2], ["#c98f54", 0.9]] as const) {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      for (const [px, py] of [[x + 16.6 * s, y + 13.5 * s], [LX, LY - 8], [LX, LY - 5]]) c.lineTo(px, py);
      c.stroke();
    }
    c.lineCap = "butt";
    c.fillStyle = "rgba(14,16,46,0.35)";
    c.beginPath();
    c.ellipse(x + 9.6 * s, 123, 7.5 - hop * 0.4, 1.5, 0, 0, 7);
    c.fill();
    put(c, dots(mood, mood === "dizzy" ? DIZZY : mood === "happy" ? SHIRO_HAPPY : SPRITES.shiro, DOTS), x, y, s);
  }
  /** ヒントの 紙の やじるし（よこ・たて は まっすぐ、ひねりは まるく） */
  function drawArrow(c: CanvasRenderingContext2D, now: number) {
    if (!arrow) return;
    const p = (now - arrow.t0) / 1300;
    if (p >= 1) {
      arrow = null;
      return;
    }
    c.save();
    c.translate(CX, CY);
    c.globalAlpha = clamp01(Math.min(p * 8, (1 - p) * 4));
    c.lineJoin = "round";
    c.beginPath();
    if (arrow.twist) {
      c.scale(arrow.twist, 1);
      c.rotate(easeInOut(p) * 0.9 - 0.9);
      c.arc(0, 0, 19, -2.2, -0.5);
      for (const [r, a] of [[24.6, -0.5], [16, -0.12], [9.6, -0.5]]) c.lineTo(r * Math.cos(a), r * Math.sin(a));
      c.arc(0, 0, 14, -0.5, -2.2, true);
    } else {
      c.rotate(arrow.a);
      c.translate(13 + easeInOut(p) * 6, 0);
      for (const [x, y] of [[-8, -2.6], [2, -2.6], [2, -7], [12, 0], [2, 7], [2, 2.6], [-8, 2.6]]) c.lineTo(x, y);
    }
    c.closePath();
    c.strokeStyle = NAVY;
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = "#fff6c9";
    c.fill();
    c.restore();
  }

  /* ── うごき ── */

  const run = (ms = 0) => {
    until = Math.max(until, clock() + ms);
    if (held) draw(clock());
    if (raf || !g || gone || held) return;
    last = clock();
    raf = requestAnimationFrame(tick);
  };
  const stopLoop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const flying = () => phase === "play" && !fingers.size && Math.hypot(vy, vp) > 8;
  function tick(now: number) {
    raf = 0;
    const dt = clamp(now - last, 0, 50);
    last = now;
    step(now, dt);
    draw(now);
    if (!held && !gone && !raf && (now < until || tween || flying())) raf = requestAnimationFrame(tick);
  }
  const warmth = () => (phase === "play" ? clamp01(1 - (goal.err - snapOf(Math.max(0, n))) / (n >= TWIST_FROM ? 105 : 78)) : 1);
  function step(now: number, dt: number) {
    bob += dt;
    if (tween) {
      const { from: a, to: b, t0: start, ms, mute, end } = tween;
      const p = clamp01((now - start) / ms);
      const e = easeInOut(p);
      pose = { yaw: lerp(a.yaw, b.yaw, e), pitch: lerp(a.pitch, b.pitch, e), twist: lerp(a.twist, b.twist, e) };
      if (p >= 1) {
        tween = null;
        pose = { ...pose, yaw: wrap(pose.yaw), twist: wrap(pose.twist) };
        end?.();
      }
      feel(mute ? 0 : 1);
    } else if (flying()) {
      turnBy((vy * dt) / 1000, (vp * dt) / 1000, 0);
      const k = Math.exp(-dt / 150);
      [vy, vp] = [vy * k, vp * k];
      if (!flying()) settle();
    }
    const want = warmth();
    glow += (want - glow) * (1 - Math.exp(-dt / 110));
    if (Math.abs(want - glow) > 0.004) until = Math.max(until, now + 60);
    if (phase === "win") {
      const t = winT(now);
      if (t < T.land) {
        const e = easeInOut(clamp01(t / T.turn));
        pose = { yaw: lerp(from.yaw, goal.yaw, e), pitch: lerp(from.pitch, 0, e), twist: lerp(from.twist, goal.twist, e) };
        if (t > T.turn && now > bitAt && !calm()) {
          // とぶ あいだ、きらきらが こぼれる
          bitAt = now + 24;
          const k = flyAt(t);
          const [x, y] = scrapAt(k);
          const w = lerp(16, 52, k * k);
          bits.push({ k: "spark", x: x + (rand() - 0.5) * w, y: y + (rand() - 0.5) * w, vx: (rand() - 0.5) * 8, vy: 4 + rand() * 10, g: 20, t: 0, life: 0.5 + rand() * 0.4, r: 1.4 + rand() * 1.6, a: rand() * 6, va: 0, c: any(HEX) });
        }
      }
      while (cues.length && cues[0].at <= t) cues.shift()?.f(false);
      if (t > T.life && t < T.end - 700) more(now, pic());
    } else if (phase === "show" && show) {
      const s = now - show.t0;
      if (s > 350 && s < SHOW_MS - 700) more(now, PICS[show.list[show.i]]);
      if (s > SHOW_MS) nextShow();
    }
    const d = dt / 1000;
    for (const b of bits) {
      b.t += d;
      b.x += (b.vx + (b.k === "petal" || b.k === "snow" ? Math.sin(b.t * 4 + b.a) * 9 : 0)) * d;
      b.y += b.vy * d;
      b.vy += b.g * d;
    }
    bits = bits.filter((b) => b.t < b.life);
    if (bits.length) until = Math.max(until, now + 60);
  }
  const more = (now: number, p: Pic) => {
    if (now < bitAt || calm()) return;
    bitAt = now + FX[p.fx].gap * 1000;
    spray(p.fx, p.at, LIVE);
  };

  /* ── あたたかさ・せいかい ── */

  /** つく まめでんきゅうの 数（0〜7。せいかいで 8） */
  const bulbs = () => STEPS.filter((d) => goal.err < snapOf(n) + d * (n >= TWIST_FROM ? 1.3 : 1)).length;
  /** ひねりの ほかは あっている */
  const tilted = () => n >= TWIST_FROM && Math.abs(pose.pitch) < 14 && Math.min(Math.abs(wrap(pose.yaw)), Math.abs(wrap(pose.yaw - 180))) < 14;
  /** むきが かわった あと：近さを はかって、まめでんきゅう・ことば・音。ぴったりなら できた（wide は すいつく ひろさ。0 なら すいつかない） */
  function feel(wide = 1) {
    if (phase !== "play") return;
    goal = goalOf(pose, pic().sym ?? 1);
    if (goal.err <= snapOf(n) * wide) return win();
    const next = bulbs();
    const ready = tilted() && !almost;
    almost = tilted();
    if (next === lit && !ready) return;
    if (next !== lit) ring("box", next > lit ? 0.3 : 0.12, [SCALE[next > lit ? next - 1 : next]]);
    if (ready) ring("chip", 0.4, [7, 12], 0.08);
    lit = next;
    const words = ready ? "むきは ぴったり！ あとは ひねってね" : next ? WARM[next] : any(COLD);
    // 目が まわって いる あいだは、ことばは その まま
    tell(clock() < dizzyTill ? { lit } : { lit, said: words, tone: ready || next > 4 ? 2 : next > 1 ? 1 : 0 });
    clearTimeout(liveT);
    liveT = setTimeout(() => hooks.live(`あたたかさ ${next}。${words}`), 500);
  }
  function win() {
    phase = "win";
    from = { ...pose };
    tween = null;
    [vy, vp] = [0, 0];
    arrow = null;
    again = false;
    mir = goal.mir;
    t0 = clock();
    lit = 8;
    bits = [];
    clearTimeout(liveT);
    clearTimeout(idleT);
    tell({ phase, lit, twist: 0, said: "", hand: false });
    ring("bell", 0.4, [12]);
    const i = n;
    const isNew = !getRec().done.includes(i + 1);
    let coin = false;
    cues = [
      {
        at: T.land,
        f: (quiet) => {
          if (isNew) saveRec({ done: NUMS.filter((k) => k === i + 1 || getRec().done.includes(k)) });
          coin = groupDone(getRec(), groupOf(i)) && !getRec().paid.includes(groupOf(i) + 1);
          owe.track = true;
          owe.pay = true;
          if (quiet) return;
          ring("box", 0.5, [0, 4, 7, 12], 0.05);
          ring("swish", 0.4, [0], 0, 0.05);
          burst();
        },
      },
      { at: T.life, f: (quiet) => void (quiet || ring("pluck", 0.5, PICS[i].tune, 0.16)) },
      { at: T.pay, f: () => pay() },
      {
        at: T.panel,
        f: () => {
          tell({ won: true, armed: false, first: isNew, coin, back: mir, said: "" });
          if (coin && !calm()) for (let k = 0; k < 44; k++) spray("confetti", [50, 0], LIVE, rand() * 44);
          hooks.live(`「${PICS[i].name}」の かげえが できた！ ${PICS[i].say}`);
        },
      },
      { at: T.panel + 450, f: () => tell({ armed: true }) },
    ];
    if (calm()) {
      finishWin();
      ring("pluck", 0.5, pic().tune, 0.16, 0.3);
    }
    run(calm() ? 0 : T.end + 200);
  }
  /** のこりの 合図を ぜんぶ すませて、おわりの 絵に する */
  function finishWin() {
    if (phase !== "win") return;
    pose = { yaw: goal.yaw, pitch: 0, twist: goal.twist };
    glow = 1;
    t0 = clock() - T.end - 1;
    bits = [];
    const rest = cues;
    cues = [];
    for (const q of rest) if (q.at !== T.pay) q.f(true);
    if (calm()) setTimeout(pay, 800);
    else pay();
  }
  /** ごほうび（のこっている ぶんだけ わたす） */
  function pay() {
    if (owe.track) {
      owe.track = false;
      const day = todayKey();
      if (trackedDay !== day) {
        trackedDay = day;
        track("kagee");
      }
    }
    if (!owe.pay) return;
    owe.pay = false;
    const rec = getRec();
    const fresh = [1, 2, 3, 4].filter((k) => groupDone(rec, k - 1) && !rec.paid.includes(k));
    if (fresh.length) {
      saveRec({ paid: [1, 2, 3, 4].filter((k) => fresh.includes(k) || rec.paid.includes(k)) });
      addCoins(fresh.length);
    }
    if (rec.done.length === PICS.length) unlock("kagee");
  }
  /** とちゅうの ごほうびを、いま すませる（ページを はなれる・ほかの 絵へ 行く） */
  const flush = () => {
    if (phase === "win" && cues.length) finishWin();
    pay();
  };

  /* ── むきを かえる ── */

  function turnBy(dy: number, dp: number, dt: number) {
    if (phase !== "play") return;
    // せいかいの 近くでは、少し ゆっくり（止めやすい）
    const k = lerp(0.55, 1, clamp01((goal.err - snapOf(n)) / 22));
    // はじめの 1 まいは よこだけ
    pose = { yaw: wrap(pose.yaw + dy * k), pitch: n === 0 ? 0 : clamp(pose.pitch + dp * k, -80, 80), twist: dt ? wrap(pose.twist + dt) : pose.twist };
    if (dt) tell({ twist: Math.round(pose.twist) });
    feel();
  }
  /** 手を はなした とき：少し ひろめに すいつく */
  const settle = () => feel(1.5);
  const started = () => {
    tell({ hand: false });
    clearTimeout(idleT);
    idleT = setTimeout(() => phase === "play" && say("こまったら ヒントも つかってね"), 24000);
  };
  /** to の むきまで なめらかに まわす */
  function glide(to: Pose, ms: number, mute = false) {
    [vy, vp] = [0, 0];
    const b = { yaw: pose.yaw + wrap(to.yaw - pose.yaw), pitch: to.pitch, twist: pose.twist + wrap(to.twist - pose.twist) };
    const end = () => tell({ twist: Math.round(pose.twist) });
    if (calm()) {
      pose = { yaw: wrap(b.yaw), pitch: b.pitch, twist: wrap(b.twist) };
      end();
      feel(mute ? 0 : 1);
    } else tween = { from: { ...pose }, to: b, t0: clock(), ms, mute, end };
    run(ms);
  }

  function open(i: number) {
    flush();
    n = (i + PICS.length) % PICS.length;
    const p = pic();
    const rec = getRec();
    show = null;
    frozen = -1;
    phase = "play";
    [again, almost] = [false, false];
    pieces = cutUp(shapesOf(p), p.n, p.seed);
    pose = { yaw: p.from[0], pitch: p.from[1], twist: p.from[2] };
    goal = goalOf(pose, p.sym ?? 1);
    lit = bulbs();
    bits = [];
    cues = [];
    arrow = null;
    tween = null;
    [vy, vp] = [0, 0];
    openAt = calm() ? -9e9 : clock();
    clearTimeout(idleT);
    const said = !rec.done.length && n === 0 ? "よこに なぞって、まわしてみて！" : n === TWIST_FROM && !rec.done.includes(n + 1) ? "したの バーで ひねれるよ！" : n === PICS.length - 1 ? "さいごは だれかな？" : "なんの かげかな？";
    tell({ n, phase, lit, twist: Math.round(pose.twist), won: false, armed: false, first: false, coin: false, hand: !rec.done.length && n === 0, said, tone: 1 });
    run(700);
  }
  function hint() {
    if (phase !== "play" || tween) return;
    started();
    goal = goalOf(pose, pic().sym ?? 1);
    const [dy, dp, dt] = [goal.yaw - pose.yaw, -pose.pitch, goal.twist - pose.twist];
    const k = goal.err < snapOf(n) * 2.4 ? 1 : 1 / 3;
    const byTwist = Math.abs(dt) > Math.hypot(dy, dp) * 1.4;
    arrow = { t0: clock(), a: Math.atan2(dp, dy), twist: byTwist ? Math.sign(dt) : 0 };
    ring("pluck", 0.4, [7, 12], 0.09);
    say(byTwist ? "こっちに ひねるよ！" : "こっちだよ！");
    glide({ yaw: pose.yaw + dy * k, pitch: pose.pitch + dp * k, twist: pose.twist + dt * k }, 620);
    run(1400);
  }
  function reset() {
    if (phase !== "play") return open(n);
    started();
    const [yaw, pitch, twist] = pic().from;
    glide({ yaw, pitch, twist }, 480, true);
    ring("swish", 0.4, [0]);
    say("はじめの むきに もどしたよ");
  }
  /** つぎの できていない 絵（ぜんぶ できて いれば つぎの 番号） */
  function next() {
    const rec = getRec();
    open(NUMS.map((_, j) => (n + 1 + j) % PICS.length).find((j) => !rec.done.includes(j + 1)) ?? n + 1);
  }
  /** うごく 絵を もういちど */
  function replay() {
    if (phase !== "win" || cues.length || winT(clock()) < T.end || calm()) return;
    again = true;
    t0 = clock() - T.land - 90;
    hopAt = clock();
    ring("pluck", 0.5, pic().tune, 0.16, 0.2);
    run(T.end - T.land + 200);
  }

  /* ── かげえ げきじょう（できた 絵が つぎつぎ うごく。どこかを おすと おわり） ── */

  function theater() {
    if (phase === "show") return open(n);
    flush();
    const list = getRec().done.map((k) => k - 1);
    if (list.length < 4) return say(`${nb(4, "まい")} できたら ひらくよ！`);
    phase = "show";
    mir = false;
    bits = [];
    show = { list, i: -1, t0: 0 };
    clearTimeout(idleT);
    tell({ phase, won: false, hand: false, lit: 8, twist: 0 });
    nextShow();
  }
  function nextShow() {
    if (!show) return;
    show.i++;
    show.t0 = clock();
    if (show.i >= show.list.length) {
      open(n);
      return say("おしまい！ 見てくれて ありがとう");
    }
    const p = PICS[show.list[show.i]];
    say(`${p.name}\n${p.say}`, 2);
    ring("pluck", 0.45, p.tune, 0.15, 0.2);
    ring("swish", 0.25, [0]);
    run(SHOW_MS + 200);
  }

  /* ── 指 ── */

  function grab(id: number, x: number, y: number) {
    fingers.set(id, { x, y, t: clock() });
    tap = fingers.size === 1 ? { x, y, t: clock(), moved: 0 } : null;
    [vy, vp] = [0, 0];
    if (!tween || phase !== "play") return;
    tween = null;
    tell({ twist: Math.round(pose.twist) });
  }
  function drag(id: number, x: number, y: number) {
    const f = fingers.get(id);
    if (!f) return;
    const [dx, dy, now] = [x - f.x, y - f.y, clock()];
    const dt = Math.max(1, now - f.t);
    const other = [...fingers].find(([k]) => k !== id)?.[1];
    const dw = other && n >= TWIST_FROM ? wrap(((Math.atan2(y - other.y, x - other.x) - Math.atan2(f.y - other.y, f.x - other.x)) * 180) / Math.PI) : 0;
    if (tap) tap.moved += Math.hypot(dx, dy);
    fingers.set(id, { x, y, t: now });
    if (phase !== "play" || (tap && tap.moved < 5)) return;
    started();
    const k = (172 / Math.max(160, VW * U)) * (other ? 0.4 : 1);
    vy = lerp(vy, (dx * k * 1000) / dt, 0.35);
    vp = n === 0 ? 0 : lerp(vp, (dy * k * 1000) / dt, 0.35);
    // くるくる まわしすぎると、しろの 目が まわる
    if (now - spunAt > 1400) spun = 0;
    spunAt = now;
    spun += Math.abs(dx) * k;
    if (spun > 640 && now > dizzyTill) {
      spun = 0;
      dizzyTill = now + 1700;
      say("め、めが まわる〜！");
      ring("pop", 0.4, [12, 7, 4, 0], 0.09);
      run(1800);
    }
    turnBy(dx * k, dy * k, dw);
    run(120);
  }
  function drop(id: number, hushed = false) {
    const f = fingers.get(id);
    fingers.delete(id);
    if (!f || fingers.size) return;
    if (tap && tap.moved < 8 && clock() - tap.t < 450 && !hushed) poke((tap.x - OX) / U, (tap.y - OY) / U);
    tap = null;
    if (phase !== "play") return;
    const fast = Math.hypot(vy, vp);
    const k = clock() - f.t > 70 || calm() || fast < 70 ? 0 : Math.min(1, 420 / fast);
    [vy, vp] = [vy * k, vp * k];
    if (!k) settle();
    run(200);
  }
  /** ちょんと おす：まめでんきゅう・しろ・ちょうちん・かけら・かげ・できた 絵（x, y は ますめ） */
  function poke(x: number, y: number) {
    const now = clock();
    const i = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => Math.hypot(x - bulbAt(k)[0], y - bulbAt(k)[1] - 0.6) < 6);
    if (phase === "show") return open(n);
    if (i !== undefined) {
      flash = { i, t: now };
      ring("bell", 0.4, [SCALE[i]]);
      scaleAt = i === scaleAt ? i + 1 : i ? 0 : 1;
      run(520);
      if (scaleAt < 8) return;
      // ドから じゅんに 8 つ ならすと、おまつり
      scaleAt = 0;
      partyTill = now + 2600;
      ring("box", 0.4, [0, 4, 7, 12, 16], 0.1, 0.3);
      if (!calm()) for (let k = 0; k < 14; k++) spray("note", [rand() * 100, 30 + rand() * 60], LIVE);
      if (phase === "play") say("ドレミの でんきゅう、はなまる！", 2);
      run(2700);
    } else if (x < 34 && y > 98) {
      hopAt = now;
      happyTill = now + 1200;
      ring("pop", 0.4, [7, 12], 0.07);
      if (phase === "play") say(any(["ぼくが てらすよ！", "かげって ふしぎだね", "うらは どんな 色かな？", "ゆっくりで いいよ！"]));
      run(1300);
    } else if (phase === "win") replay();
    else if (Math.hypot(x - LX, y - LY) < 7) {
      ring("chip", 0.3, [0, 12], 0.08);
      happyTill = now + 900;
      say("ぽかぽか ちょうちん だよ", 2);
      run(1000);
    } else if (Math.hypot(x - CX, y - CY) < 13) {
      popAt = now;
      ring("chip", 0.3, [12, 16], 0.06);
      say("ひらひら〜。なぞると まわるよ");
      run(400);
    } else if (y > SHEET.y && y < SHEET.y + SHEET.h) say(any(["かげは さわれないよ〜", "なぞって まわしてね"]));
  }

  /* ── つなぐ ── */

  /** いまの ところで 止める（できた あとなら おわりの 絵に） */
  function hold() {
    if (phase === "win") finishWin();
    if (phase === "show") open(n);
    if (tween) tell({ twist: Math.round(pose.twist) });
    tween = null;
    [vy, vp] = [0, 0];
    openAt = -9e9;
    fingers.clear();
    bits = [];
    draw(clock());
    stopLoop();
  }
  const onHide = () => void (document.hidden && hold());
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", flush);

  const near = () => {
    if (g || gone) return;
    g = cv.getContext("2d");
    if (!g) return;
    ro?.observe(cv);
    layout();
    open(firstOpen(getRec()));
  };
  const dev = DEV && {
    state: () => ({ phase, n: n + 1, name: pic().name, pose: { ...pose }, err: goal.err, lit, glow, mir, pieces: pieces.length, t: phase === "win" ? Math.round(winT(clock())) : -1, loop: !!raf, held, rec: getRec(), owe: { ...owe }, U, OX, OY, snap: snapOf(Math.max(0, n)), bits: bits.length }),
    goto: (k: number) => open(k - 1),
    solve: () => {
      goal = goalOf(pose, pic().sym ?? 1);
      glide({ yaw: goal.yaw, pitch: 0, twist: goal.twist }, 420);
    },
    turn: (yaw: number, pitch: number, twist = 0) => {
      tween = null;
      pose = { yaw, pitch, twist };
      tell({ twist: Math.round(twist) });
      feel();
      glow = warmth();
      run(60);
    },
    /** できた あとの ms ミリ秒の 絵で 止める（goto で もとに もどる） */
    at: (ms: number) => {
      if (phase === "play") {
        goal = goalOf(pose, pic().sym ?? 1);
        win();
      }
      frozen = ms;
      stopLoop();
      pose = { yaw: goal.yaw, pitch: 0, twist: goal.twist };
      glow = 1;
      draw(clock());
    },
    bench: (k = 60) => {
      const t = clock();
      for (let i = 0; i < k; i++) {
        pose = { yaw: -80 + i * 2.2, pitch: 20 - i * 0.3, twist: 0 };
        draw(clock());
      }
      g?.getImageData(0, 0, 1, 1);
      return (clock() - t) / k;
    },
  };
  return {
    near,
    open,
    hint,
    reset,
    next,
    replay,
    theater,
    grab,
    drag,
    drop,
    hold: () => {
      hold();
      held = true;
    },
    wake: () => void (held = false),
    step: (k: number) => open(n + k),
    key: (dy: number, dp: number, dt: number) => {
      if (phase !== "play" || tween) return;
      started();
      turnBy(dy, dp, n >= TWIST_FROM ? dt : 0);
      run(300);
    },
    twistTo: (v: number) => {
      if (phase !== "play") return;
      started();
      tween = null;
      pose = { ...pose, twist: v };
      tell({ twist: v });
      feel();
      run(300);
    },
    settle: () => {
      settle();
      run(300);
    },
    /** 絵が 見えている か（見えなくなったら 止める） */
    visible: (v: boolean) => {
      if (seen && !v) hold();
      seen = v;
      if (v) held = false;
    },
    destroy: () => {
      flush();
      gone = true;
      stopLoop();
      clearTimeout(liveT);
      clearTimeout(idleT);
      ro?.disconnect();
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      for (const c of [cold, hot, cv, wall, blur, pageCv, ...cache.values()]) c.width = 0;
    },
    dev,
  };
}

/* ───── 画面 ───── */

const ICON = {
  hint: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z",
  reset: "M5.6 8.2A8 8 0 1 1 4 13M4 4v5h5",
  show: "M3 5h18v11H3zM8 20h8M10 8v5l4-2.5z",
} as const;

export function SecretKagee() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const [list, setList] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** キーで あそんでいる（出てきた ボタンへ フォーカスを うつす） */
  const kb = useRef(false);

  useEffect(() => {
    const stage = stageRef.current;
    const [cold, hot, cv] = stage?.querySelectorAll("canvas") ?? [];
    if (!stage || !cv) return;
    const g = createGame(cold, hot, cv, { ui: setUi, live: (t) => setSaid((x) => (x === t ? `${t} ` : t)) });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    // 章が 近づいたら（手が あいた ときに）描く・絵が かくれたら 止める
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : window.setTimeout(g.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => void (e.isIntersecting && soon()), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.15), { threshold: [0, 0.15, 0.4] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuKagee = g.dev;
    return () => {
      off();
      eyes.forEach((io) => io?.disconnect());
      if (DEV) delete wnd.__muchuKagee;
      gameRef.current = null;
      g.destroy();
    };
  }, []);

  // けっかの 札・一らんが 出たら、キーボードの 人には その 中の ボタンを えらんでおく
  useEffect(() => {
    if (kb.current && (ui.won || list)) stageRef.current?.querySelector<HTMLElement>(list ? '.hs-ke-list [aria-pressed="true"]' : ".hs-ke-res button")?.focus({ preventScroll: true });
  }, [ui.won, list]);

  const n = ui.n < 0 ? firstOpen(rec) : ui.n;
  const p = PICS[n];
  const solved = rec.done.includes(n + 1);
  const all = rec.done.length === PICS.length;
  const left = 4 - rec.done.length;
  const busy = ui.phase !== "play" || list;
  /** ボタンから 遊びを うごかす */
  const act = (e: { detail: number }, f: (g: Game) => unknown) => {
    const g = gameRef.current;
    kb.current = e.detail === 0;
    primeAudio();
    if (!g) return;
    g.wake();
    f(g);
  };
  /** へやの 中の ボタン（おすと きえるので、キーボードの 人は へやへ もどす） */
  const pickOut = (e: { detail: number }, f: (g: Game) => unknown) => {
    setList(false);
    act(e, f);
    if (kb.current) stageRef.current?.focus({ preventScroll: true });
  };
  const step = (e: { detail: number }, k: number) => {
    setList(false);
    act(e, (g) => g.step(k));
  };
  const twistOn = (byKey: boolean) => {
    kb.current = byKey;
    primeAudio();
    gameRef.current?.wake();
  };
  const spot = (e: ReactPointerEvent<HTMLDivElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || list || (e.target as HTMLElement).closest(".hs-ke-res")) return;
    e.preventDefault();
    kb.current = false;
    primeAudio();
    // 指・マウスで さわった ときは、キーボード用の わくを 出さない
    e.currentTarget.dataset.ptr = "";
    e.currentTarget.focus({ preventScroll: true });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても うごく */
    }
    gameRef.current?.wake();
    gameRef.current?.grab(e.pointerId, ...spot(e));
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => gameRef.current?.drag(e.pointerId, ...spot(e));
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!audioReady()) primeAudio();
    gameRef.current?.drop(e.pointerId, e.type === "pointercancel");
  };
  /** 一らんは Esc でも とじる（フォーカスは なまえの ボタンへ） */
  const onEsc = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!list || e.key !== "Escape") return;
    setList(false);
    e.currentTarget.querySelector<HTMLElement>(".hs-ke-name")?.focus({ preventScroll: true });
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || list || e.altKey || e.ctrlKey || e.metaKey || e.target !== e.currentTarget) return;
    const k = e.key.toLowerCase();
    const d = e.shiftKey ? 1 : 4;
    const way: Record<string, [number, number, number]> = { arrowleft: [-d, 0, 0], arrowright: [d, 0, 0], arrowup: [0, -d, 0], arrowdown: [0, d, 0], q: [0, 0, -d], e: [0, 0, d] };
    const go: Record<string, () => void> = { h: g.hint, r: g.reset, enter: g.replay, " ": g.replay };
    if (!way[k] && !go[k]) return;
    e.preventDefault();
    delete e.currentTarget.dataset.ptr;
    kb.current = true;
    primeAudio();
    g.wake();
    if (way[k]) g.key(...way[k]);
    else go[k]();
  };

  return (
    <section className="hm-sec hs-ke" aria-labelledby="hs-ke-h">
      <div className="hm-wrap">
        <h2 id="hs-ke-h" className="hm-h2 px-title">
          しろの<wbr />かげえ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"紙の かけらを まわして、"}</span>
          <span className="keep">{"かべに かげの 絵を つくろう。"}</span>
        </p>

        <div className="hs-ke-game">
          <div className="hs-ke-box" onKeyDown={onEsc}>
            <div className="hs-ke-hud">
              <button type="button" className="hs-ke-nav" aria-label="まえの かげえ" onClick={(e) => step(e, -1)}>
                <i aria-hidden="true" />
              </button>
              <button type="button" className="hs-ke-name" aria-expanded={list} onClick={(e) => act(e, () => setList((v) => !v))}>
                <b>{ui.phase === "show" ? "かげえ げきじょう" : nb(`${n + 1}.`, solved ? p.name : "？？？")}</b>
                <small aria-hidden="true">{ui.phase === "show" ? "絵を おすと おわるよ" : `${GROUPS[groupOf(n)]} ・ ${list ? "とじる ▴" : "えらぶ ▾"}`}</small>
                <span className="sr-only">{`${GROUPS[groupOf(n)]}。${solved ? "できた" : "未達成"}。かげえを えらぶ`}</span>
              </button>
              <button type="button" className="hs-ke-nav is-next" aria-label="つぎの かげえ" onClick={(e) => step(e, 1)}>
                <i aria-hidden="true" />
              </button>
            </div>

            <div
              ref={stageRef}
              className={`hs-ke-stage is-${list ? "list" : ui.phase}`}
              tabIndex={list ? -1 : 0}
              role="application"
              aria-label="かげえの へや。矢印キーで 紙の かけらを まわす"
              aria-describedby="hs-ke-keys"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey}
              onBlur={(e) => void (e.target === e.currentTarget && delete e.currentTarget.dataset.ptr)}
              onKeyUp={(e) => e.target === e.currentTarget && /^(Arrow|[qe]$)/i.test(e.key) && gameRef.current?.settle()}
            >
              <canvas width={1} height={1} aria-hidden="true" />
              <canvas className="is-hot" width={1} height={1} aria-hidden="true" />
              <canvas width={1} height={1} role="img" aria-label={ui.won ? `「${p.name}」の 絵が できた` : `かべに うつる かげ。あたたかさ ${ui.lit}`} />
              {ui.said && !ui.won && (
                <p className={`hs-ke-say is-t${ui.tone}`} aria-hidden="true">
                  {ui.said}
                </p>
              )}
              {ui.hand && (
                <span className="hs-ke-hand" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="46" height="46">
                    <path d="M9.200 11.500V4.700a1.700 1.700 0 0 1 3.400 0v5.400l5.200 1.100a2.300 2.300 0 0 1 1.800 2.600l-.6 4A4 4 0 0 1 15 21.200h-2.800a4 4 0 0 1-3.100-1.500l-4.200-5.100a1.600 1.600 0 0 1 2.300-2.200l2 1.800z" />
                  </svg>
                </span>
              )}
              {ui.won && (
                <div className="hs-ke-res" role="group" aria-labelledby="hs-ke-res-t">
                  <p id="hs-ke-res-t" className="hs-ke-res-t">
                    {p.name}
                  </p>
                  <p className="hs-ke-res-n">
                    {all && ui.first ? "ぜんぶ できた！ かげえ名人！" : ui.coin ? `「${GROUPS[groupOf(n)]}」が そろった！` : ui.back ? "うらから 見ても ぴったり！" : p.say}
                    {ui.coin && <b>{` コイン +1`}</b>}
                  </p>
                  <button type="button" className="hm-btn hm-btn--main" aria-disabled={!ui.armed || undefined} onClick={(e) => ui.armed && pickOut(e, (g) => (all && ui.first ? g.theater() : g.next()))}>
                    {all && ui.first ? "げきじょうを みる" : "つぎの かげえ"}
                  </button>
                </div>
              )}
              {list && (
                <div className="hs-ke-list" role="group" aria-label="かげえを えらぶ">
                  {GROUPS.map((name, gi) => (
                    <div key={name} role="group" aria-label={name}>
                      <p aria-hidden="true">{name}</p>
                      {[0, 1, 2, 3].map((k) => {
                        const i = gi * 4 + k;
                        const ok = rec.done.includes(i + 1);
                        return (
                          <button key={i} type="button" className={ok ? "is-ok" : undefined} aria-pressed={i === n} aria-label={ok ? `${i + 1}、${PICS[i].name}` : `${i + 1}、未達成`} onClick={(e) => pickOut(e, (g) => g.open(i))}>
                            {ok ? (
                              <svg viewBox="-4 -4 108 108" aria-hidden="true">
                                <path d={dOf(i)} />
                              </svg>
                            ) : (
                              "？"
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="hs-ke-row">
              {n >= TWIST_FROM ? (
                <label className="hs-ke-twist">
                  <span>ひねる</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={ui.twist}
                    aria-disabled={busy || undefined}
                    aria-valuetext={nb(ui.twist, "ど")}
                    onChange={(e) => !list && gameRef.current?.twistTo(Number(e.target.value))}
                    onPointerDown={() => twistOn(false)}
                    onKeyDown={() => twistOn(true)}
                    onPointerUp={() => gameRef.current?.settle()}
                    onKeyUp={() => gameRef.current?.settle()}
                  />
                </label>
              ) : (
                <p>
                  <span className="keep">{"でんきゅうが たくさん つくほど、"}</span>
                  <span className="keep">{"せいかいに ちかいよ。"}</span>
                </p>
              )}
            </div>
            <div className="hs-ke-tools">
              <button type="button" className="hs-ke-tool" aria-disabled={busy || undefined} onClick={(e) => act(e, (g) => !busy && g.hint())}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d={ICON.hint} />
                </svg>
                ヒント
              </button>
              <button type="button" className="hs-ke-tool" aria-disabled={list || undefined} onClick={(e) => act(e, (g) => !list && g.reset())}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d={ICON.reset} />
                </svg>
                はじめから
              </button>
            </div>
          </div>

          <div className="hs-ke-side">
            <p className="hs-ke-count">
              <span className="keep">できた かげえ</span> <b>{rec.done.length}</b> <span className="keep">{`/ ${nb(PICS.length, "まい")}`}</span>
            </p>
            <button type="button" className="hm-btn hs-ke-show" aria-disabled={left > 0 || undefined} onClick={(e) => (setList(false), act(e, (g) => g.theater()))}>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                <path d={ICON.show} />
              </svg>
              <span>
                {ui.phase === "show" ? "げきじょうを おわる" : "かげえ げきじょう"}
                <small>{left > 0 ? `あと ${nb(left, "まい")}で ひらくよ` : "できた 絵が つぎつぎ うごく"}</small>
              </span>
            </button>
            <SoundSwitch />
            <p id="hs-ke-keys" className="hs-ke-keys">
              <span className="keep">キーボード：</span>
              <span className="keep">矢印で まわす（Shift で 少しずつ）・</span>
              <span className="keep">Q／E で ひねる・</span>
              <span className="keep">H で ヒント・</span>
              <span className="keep">R で はじめから</span>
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
