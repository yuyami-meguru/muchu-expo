"use client";

/*
 * しろと おはじき（ひみつのホーム）。v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
 * 紙の つくえに えんぴつで かいた 円。その 中に ガラスの おはじき 16 こ（白い バンダナの 8 色 × 2）。しろと こうたいで はじく。
 * うごきと しろの ねらい方は secret-ohajiki-engine.ts（node でも 動く。むずかしさの 調整は .work/agent-ohajiki/sim2.mjs）
 * - はじく：おはじきを おして、うしろへ ひっぱって はなす（矢印の むきと 長さ＝むきと 強さ。はなす ときの 指の ぶれは 見ない）。
 *   はじいた おはじきが さいしょに 同じ 色に あたり、ほかには さわって いなければ、その 1 こを もらって もう 1 回。ちがえば しろの ばん。
 *   円の 外に 出た おはじきは、止まったら 円の ふちに もどる。同じ 色が 1 こ だけに なった おはじきは うすく なり、はじけない
 * - おしまい：同じ 色の くみが なくなったら（または ふたりで 40 回 はじいたら）。多く もらった ほうの かち。いつも あなたが 先
 * - むずかしさ：やさしい（どこに あたるか 線で 見える）／ふつう（線が みじかい）／つよい（矢印だけ・しろは ねらいの 名人）
 * - ごほうび（けっかが 出て 0.8 秒後。それより 早く［もう一回］・ページを はなれたら その とき）：きょうの おねがい track("ohajiki")・
 *   かったら コイン addCoins（ふつう 1・つよい 2。1 日 3 回まで）・つよい で かったら ひみつ unlock("ohajiki")
 * - 記録は その端末だけ（localStorage の muchu-ohajiki。{ v: 1, level, wins: { easy, normal, hard }, plays, best, coinDay, coinN }）。
 *   plays は さいごまで あそんだ 回数・best は 1 回で もらった いちばん 多い 数。残せない ブラウザでも あそべる
 * - 音（［音を出す］の人だけ）：はじく 音・ぶつかると カチッ（ぶつかった おはじきの 色の 音）・同じ 色に あてると その 色の 音・けっか
 * - コマを 回すのは、おはじきが うごく・しろが ねらう・きらきらの あいだだけ。ほかの タブ・白紙の 演出・章が 見えない あいだは 止める（はじめは 絵も 作らない）
 * - キー：Tab で おはじきを えらぶ・← → で むき・↑ ↓ で 強さ・スペースを おして ためて、はなすと はじく（Enter は いまの 強さで）・Esc で やめる
 * - 確かめる用（手元の 画面だけ）：window.__muchuOhajiki（peek・best・shoot(i, 度, 強さ)・fast(倍)・end(あなた, しろ)・layout(たね)・cost）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { ARMS, CX, CY, endShot, flick, MAT, MAX_SHOTS, newWorld, pairsLeft, partner, plan, powOf, R, rayHit, reachOf, rng, shots, step, W, type Ev, type Level, type Plan, type World } from "./secret-ohajiki-engine";
import { DressedShiro } from "./secret-shiro";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-ohajiki.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const seedNow = () => Math.floor(Math.random() * 2 ** 31);
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const pick = <T,>(a: readonly T[], r: number): T => a[Math.floor(r * a.length) % a.length];
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, k * gap));
}

const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const NAME = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"];
const NAVY = "#1f2547";
const PURPLE = "#4c3ec9";
const LVS: readonly Level[] = ["easy", "normal", "hard"];
const LV: Record<Level, { name: string; note: readonly [string, string]; coin: number }> = {
  easy: { name: "やさしい", note: ["あたるか", "線で 見える"], coin: 0 },
  normal: { name: "ふつう", note: ["線が", "みじかい"], coin: 1 },
  hard: { name: "つよい", note: ["しろは", "ねらいの 名人"], coin: 2 },
};
const COIN_MAX = 3;
/** 時間（ミリ秒）：ふちへ もどす・もらった おはじきが とんでいく・しろが 考える（＋ばらつき）・しろの 矢印が のびる・ごほうび */
const T = { back: 360, fly: 560, think: 1000, thinkVar: 500, aim: 650, pay: 800 };
type Key = "l" | "r" | "u" | "d" | "go" | "hold" | "let" | "esc";
const KEYS: Record<string, Key> = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d", Enter: "go", Escape: "esc" };

/* ───── その端末だけの記録（localStorage の muchu-ohajiki） ───── */

const KEY = "muchu-ohajiki";
type Lv3 = Readonly<Record<Level, number>>;
type Rec = { v: 1; level: Level; wins: Lv3; plays: number; best: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, level: "easy", wins: { easy: 0, normal: 0, hard: 0 }, plays: 0, best: 0, coinDay: "", coinN: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, max: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, max) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const wn = (o.wins && typeof o.wins === "object" ? o.wins : {}) as Record<string, unknown>;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    const wins = { easy: num(wn.easy, 999_999), normal: num(wn.normal, 999_999), hard: num(wn.hard, 999_999) };
    return { v: 1, level: LVS.find((x) => x === o.level) ?? "easy", wins, plays: num(o.plays, 999_999), best: num(o.best, 8), coinDay: day, coinN: day ? num(o.coinN, COIN_MAX) : 0 };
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

/* ───── 絵（ガラスの おはじき・紙と えんぴつの 円） ───── */

const hexNum = (c: string) => parseInt(c.slice(1), 16);
const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((s, k) => s | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);
const canvasOf = (n: number) => Object.assign(document.createElement("canvas"), { width: n, height: n });
/** 1 マス 1 点で 描いて、あとで 大きく する（ドット絵）。f は その 点の 色と こさ（なければ 透明） */
function bake(n: number, f: (x: number, y: number) => readonly [number, number] | null) {
  const cv = canvasOf(n);
  const g = cv.getContext("2d");
  if (!g) return cv;
  const img = g.createImageData(n, n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const p = f(x, y);
      if (!p) continue;
      const k = (y * n + x) * 4;
      [img.data[k], img.data[k + 1], img.data[k + 2], img.data[k + 3]] = [(p[0] >> 16) & 255, (p[0] >> 8) & 255, p[0] & 255, p[1]];
    }
  g.putImageData(img, 0, 0);
  return cv;
}
/** ガラスの おはじき（左上から 光。ふちは こく、右下の 内がわに 光が すける。白い つや） */
function glass(c: string) {
  const [base, ink] = [hexNum(c), hexNum(NAVY)];
  return bake(2 * R, (i, j) => {
    const [dx, dy] = [i + 0.5 - R, j + 0.5 - R];
    const d = Math.hypot(dx, dy);
    if (d > R) return null;
    const L = -(dx + dy) / (R * Math.SQRT2);
    if (d > R - 1.15) return [mix(base, ink, 0.55), 255];
    if ((dx + 3.4) ** 2 + (dy + 3.6) ** 2 < 2.6 || (dx + 0.4) ** 2 + (dy + 5.6) ** 2 < 0.6) return [0xffffff, 255];
    if (d > R - 3.2 && L < -0.2) return [mix(base, 0xffffff, 0.5), 230];
    return [L > 0.42 ? mix(base, 0xffffff, 0.3) : L > -0.22 ? base : mix(base, ink, 0.16), 232];
  });
}
/** 紙・罫線・えんぴつの 円と、8 色の しるし（くみが なくなった 色は ぬる） */
function paper(dark: boolean, done: number) {
  const [pp, rule, pen, pen2] = dark ? [0xe9edf5, 0xcfdaee, 0x6f7891, 0xa3aabd] : [0xffffff, 0xdcebf8, 0x8a93ab, 0xbcc3d3];
  const marks = HEX.map((c, k) => [CX + Math.cos(-Math.PI / 2 + (k * Math.PI) / 4) * MAT, CY + Math.sin(-Math.PI / 2 + (k * Math.PI) / 4) * MAT, done & (1 << k) ? hexNum(c) : pp] as const);
  return bake(W, (x, y) => {
    for (const [mx, my, fill] of marks) {
      const m = Math.hypot(x + 0.5 - mx, y + 0.5 - my);
      if (m < 4.3) return [m > 3.2 ? pen : fill, 255];
    }
    const [dx, dy] = [x + 0.5 - CX, y + 0.5 - CY];
    const d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    const r0 = MAT + 0.7 * Math.sin(3 * a + 1) + 0.45 * Math.sin(7 * a + 2);
    if (Math.abs(d - r0) < 0.75) return [pen, 255];
    if (Math.abs(d - r0 + 1.7) < 0.5 && Math.sin(2 * a + 0.5) > 0.35) return [pen2, 255];
    return [y % 12 === 8 ? rule : pp, 255];
  });
}

/* ───── 遊びの 中身（canvas に 描く） ───── */

type Phase = "aim" | "roll" | "settle" | "think" | "over";
type Face = "base" | "think" | "happy" | "oops";
type End = { you: readonly number[]; shiro: readonly number[]; win: boolean; draw: boolean; coin: number; found: boolean; best: boolean };
type KeyDisc = { i: number; c: number; x: number; y: number };
type Ui = { level: Level; playing: boolean; turn: 0 | 1; phase: Phase; you: readonly number[]; shiro: readonly number[]; face: Face; say: string; n: number; discs: readonly KeyDisc[]; left: number; end: End | null; held: boolean };
const UI0: Ui = { level: "easy", playing: false, turn: 0, phase: "aim", you: [], shiro: [], face: "base", say: "", n: 0, discs: [], left: 8, end: null, held: false };
type Hooks = { ui(p: Partial<Ui>): void; live(t: string): void };
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; n?: number };
type Drag = { id: number; sx: number; sy: number; x: number; y: number; log: [number, number, number][] };
type Aim = { i: number; ang: number; pow: number; pull: number; by: 0 | 1 };
type Game = ReturnType<typeof createGame>;
const SHIRO_THINK = ["どれに しようかな…", "うーん、これかな…", "よーし、ねらうよ"];
const SHIRO_GOT = ["やった！ もう 1\u00a0回！", "カチッ！ ぼくの！", "えへへ、もう 1\u00a0回"];
const SHIRO_MISS = ["あれれ〜", "しっぱい！ どうぞ", "むむっ…"];
const YOU_GOT = ["うまい！", "すごい！ もう 1\u00a0回だよ", "やるね〜"];
const YOU_MISS = ["おしい！", "ぼくの ばんだね", "ドンマイ！"];

function createGame(cv: HTMLCanvasElement, hooks: Hooks, level0: Level) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let art: { c: CanvasRenderingContext2D; bg: HTMLCanvasElement; disc: HTMLCanvasElement[]; shade: HTMLCanvasElement; font: string } | null = null;
  let [S, baked, gone, held, seen] = [1, "", false, false, true];
  let level = level0;
  let w: World;
  let rnd: () => number;
  let piles: [number[], number[]] = [[], []];
  let [turn, shotsN, playing, sel, thinkSaid] = [0 as 0 | 1, 0, false, -1, false];
  let phase: Phase = "aim";
  let drag: Drag | null = null;
  let kb: { ang: number; pow: number } | null = null;
  let charge = -1;
  let shiroPlan: Plan | null = null;
  let res: ReturnType<typeof endShot> | null = null;
  let fly: { x: number; y: number; c: number; by: 0 | 1 } | null = null;
  let hint = -1;
  const fx: Fx[] = [];
  /** 時計：遊びの 時間（止めている あいだは 進まない）・この 場面の はじまり・考える 時間・コマ・前の コマ・あまり・カチッの 音・はみ出し・描く 時間・時間の はやさ（確かめる用） */
  let [gt, phaseT, thinkMs, raf, last, acc, clickT, outN, cost, rate] = [0, 0, 0, 0, 0, 0, -1e9, 0, 0, 1];
  let owe = { track: false, coin: 0, unlock: false };
  let payT = 0;
  let ui: Ui = { ...UI0, level };

  const sync = (p: Partial<Ui>) => {
    ui = { ...ui, ...p };
    hooks.ui(p);
  };
  const talk = (face: Face, say: string) => sync({ face, say, n: ui.n + 1 });
  const keyDiscs = (): KeyDisc[] => w.d.flatMap((d, i) => (partner(w, i) >= 0 ? [{ i, c: d.c, x: (d.x / W) * 100, y: (d.y / W) * 100 }] : []));
  const doneMask = () => HEX.reduce((m, _, c) => (w.d[2 * c].on && w.d[2 * c + 1].on ? m : m | (1 << c)), 0);
  /** ならべなおす（画面へは 知らせない） */
  function fresh(lv: Level, seed: number) {
    level = lv;
    w = newWorld(seed, lv);
    rnd = rng(seed ^ 0x5bd1e995);
    piles = [[], []];
    [turn, shotsN, playing, sel, phase, drag, kb, charge, shiroPlan, res, fly] = [0, 0, false, -1, "aim", null, null, -1, null, null, null];
    fx.length = 0;
    hint = shots(w)[0]?.i ?? -1;
  }
  const board = (): Partial<Ui> => ({ level, playing, turn, phase, you: piles[0], shiro: piles[1], discs: keyDiscs(), left: pairsLeft(w) });

  /* ── 描く ── */

  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = Math.round(r.width * dpr);
    S = cv.width / W;
    draw();
  }
  const sq = (x: number, y: number, n: number, col: string) => {
    if (!art) return;
    art.c.fillStyle = col;
    const k = Math.max(1, Math.round(n * S));
    art.c.fillRect(Math.round(x * S - k / 2), Math.round(y * S - k / 2), k, k);
  };
  const blit = (img: HTMLCanvasElement, x: number, y: number, z = 1, a = 1) => {
    if (!art) return;
    const d = Math.round(2 * R * z * S);
    art.c.globalAlpha = a;
    art.c.drawImage(img, Math.round(x * S - d / 2), Math.round(y * S - d / 2), d, d);
    art.c.globalAlpha = 1;
  };
  const dots = (x: number, y: number, r: number, n: number, col: string, size = 2) => {
    for (let k = 0; k < n; k++) sq(x + Math.cos((k / n) * 6.283) * r, y + Math.sin((k / n) * 6.283) * r, size, col);
  };
  function text(s: string, x: number, y: number, size: number, fill: string, alpha: number) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(12, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.34), strokeStyle: "#ffffff", fillStyle: fill, globalAlpha: alpha });
    const half = c.measureText(s).width / 2 + 4;
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    const Y = Math.min(cv.height - px, Math.max(px, y * S));
    c.strokeText(s, X, Y);
    // 明るい 色の 字は、白の 内がわに 紺の ふち（シールのように）
    if (fill !== NAVY && fill !== PURPLE) Object.assign(c, { lineWidth: Math.max(2, px * 0.16), strokeStyle: NAVY }).strokeText(s, X, Y);
    c.fillText(s, X, Y);
    c.globalAlpha = 1;
  }
  /** スペースを おしている あいだ、強さが 行ったり 来たり（1.2 秒で 0→1→0） */
  const chargePow = () => {
    const u = ((gt - charge) / 1200) % 1;
    return Math.max(0.04, u < 0.5 ? u * 2 : 2 - u * 2);
  };
  /** いまの ねらい（あなた：指・マウス・キー／しろ：考えた あと 矢印が のびる） */
  function aimNow(): Aim | null {
    if (phase === "think" && shiroPlan) {
      const k = (gt - phaseT - thinkMs) / T.aim;
      return k > 0 ? { i: shiroPlan.i, ang: shiroPlan.ang, pow: shiroPlan.pow * Math.min(1, k), pull: 0, by: 1 } : null;
    }
    if (phase !== "aim" || sel < 0) return null;
    if (drag) {
      const p = pullOf(drag, drag.x, drag.y);
      return p.pow > 0 ? { i: sel, ...p, by: 0 } : null;
    }
    return kb ? { i: sel, ang: kb.ang, pow: charge >= 0 ? chargePow() : kb.pow, pull: 0, by: 0 } : null;
  }
  function drawAim(a: Aim, x: number, y: number) {
    if (!art) return;
    const [ux, uy] = [Math.cos(a.ang), Math.sin(a.ang)];
    // あなたの 線（やさしい：止まる 所か、さいしょに あたる 所まで。あたる 所に 輪＝同じ 色は 緑・ちがう 色は 赤。ふつう：みじかい 線。つよい：なし）
    if (a.by === 0 && level !== "hard") {
      const reach = reachOf(a.pow);
      const h = level === "easy" ? rayHit(w, a.i, a.ang) : { j: -1, s: Infinity };
      const end = Math.min(reach, h.s, level === "normal" ? 58 : Infinity);
      for (let s = R + 6; s < end; s += 5) sq(x + ux * s, y + uy * s, 1.9, "rgba(31,37,71,0.5)");
      if (h.j >= 0 && h.s <= reach) dots(x + ux * h.s, y + uy * h.s, R, 14, w.d[h.j].c === w.d[a.i].c ? "#1d9a55" : "#d0352c", 2.2);
    }
    // ひっぱった ゴム（うしろ）と 矢印（長さ＝強さ。色も 緑・だいだい・赤）
    for (let s = R + 3; s < R + 3 + a.pull; s += 4) sq(x - ux * s, y - uy * s, 1.5, "#8a93ab");
    const col = a.pow < 0.4 ? "#1f8a50" : a.pow < 0.75 ? "#d97a10" : "#d0332a";
    const [a0, a1] = [R + 2, R + 9 + a.pow * 26];
    const { c } = art;
    for (const [wd, st] of [[4.4, a.by ? NAVY : "#ffffff"], [2.2, a.by ? "#ffffff" : col]] as const) {
      Object.assign(c, { lineWidth: wd * S, strokeStyle: st, lineCap: "round", lineJoin: "round" });
      c.beginPath();
      c.moveTo((x + ux * a0) * S, (y + uy * a0) * S);
      c.lineTo((x + ux * a1) * S, (y + uy * a1) * S);
      for (const s of [-1, 1]) {
        c.moveTo((x + ux * (a1 - 5) - uy * 4 * s) * S, (y + uy * (a1 - 5) + ux * 4 * s) * S);
        c.lineTo((x + ux * a1) * S, (y + uy * a1) * S);
      }
      c.stroke();
    }
  }
  function draw() {
    const A = art;
    if (!A) return;
    const t0 = clock();
    const key = `${mqDark.matches}${doneMask()}`;
    if (baked !== key) [baked, A.bg] = [key, paper(mqDark.matches, doneMask())];
    const { c } = A;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(A.bg, 0, 0, cv.width, cv.height);
    // ふちへ もどる おはじきは、もとの 所から すべって 行く
    const k = phase === "settle" && !calm() ? Math.min(1, (gt - phaseT) / T.back) : 1;
    const P = w.d.map((d, i): [number, number] => {
      const b = res?.back.find((q) => q.i === i);
      return b && k < 1 ? [b.x + (b.tx - b.x) * k * (2 - k), b.y + (b.ty - b.y) * k * (2 - k)] : [d.x, d.y];
    });
    // やさしい：はじめる 前は、ねらいやすい くみを 点線で
    if (hint >= 0 && level === "easy" && phase === "aim" && sel < 0 && !shotsN && w.d[hint].on) {
      const [[x0, y0], [x1, y1]] = [P[hint], P[hint ^ 1]];
      const n = Math.hypot(x1 - x0, y1 - y0);
      for (let s = R + 4; s < n - R - 3; s += 6) sq(x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n, 2, HEX[w.d[hint].c]);
    }
    w.d.forEach((d, i) => d.on && blit(A.shade, P[i][0] + 1.4, P[i][1] + 2));
    w.d.forEach((d, i) => d.on && blit(A.disc[d.c], P[i][0], P[i][1], 1, phase === "roll" || partner(w, i) >= 0 ? 1 : 0.42));
    // もらった おはじきが、もらった 人の ほうへ（あなたは 下・しろは 上）
    if (fly && phase === "settle") {
      const u = calm() ? 1 : Math.min(1, (gt - phaseT) / T.fly);
      const [tx, ty] = [W / 2, fly.by ? -14 : W + 14];
      blit(A.disc[fly.c], fly.x + (tx - fly.x) * u * u, fly.y + (ty - fly.y) * u * u, 1 + 0.45 * Math.sin(u * Math.PI), 1 - u * 0.5);
    }
    if (phase === "aim" && sel >= 0) dots(P[sel][0], P[sel][1], R + 3.5, 12, PURPLE, 2.2);
    if (phase === "think" && shiroPlan && gt - phaseT > thinkMs * 0.45) dots(P[shiroPlan.i][0], P[shiroPlan.i][1], R + 3.5, 12, NAVY, 2.2);
    const a = aimNow();
    if (a) drawAim(a, P[a.i][0], P[a.i][1]);
    // きらきら・カチッの 輪・ことば
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (gt - f.t) / 1000;
      const life = f.s ? (f.big ? 1.3 : 0.9) : f.n ? 0.55 : 0.25;
      if (age > life) fx.splice(i, 1);
      else if (f.s) text(f.s, f.x, f.y - (calm() ? 0 : age * 12), f.big ? 11 : 7.5, f.c, age < life - 0.25 ? 1 : 0.45);
      else if (f.n) for (let m = 0; m < f.n; m++) sq(f.x + Math.cos((m / f.n) * 6.283 + f.x) * (4 + age * 46), f.y + Math.sin((m / f.n) * 6.283 + f.x) * (4 + age * 46), 2.6 - age * 3, m % 3 ? f.c : "#ffffff");
      else dots(f.x, f.y, 3 + age * 36, 10, f.c, 1.6);
    }
    cost = clock() - t0;
  }

  /* ── 時間（止めている あいだは 進まない） ── */

  const stopped = () => !art || gone || held || !seen || document.hidden;
  const busy = () => phase === "roll" || phase === "settle" || phase === "think" || charge >= 0 || fx.length > 0;
  function kick() {
    if (raf || stopped()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (stopped()) return;
    const dt = Math.min(50, Math.max(0, now - last)) * rate;
    last = now;
    gt += dt;
    if (phase === "roll") {
      for (acc += dt / 1000; acc >= 1 / 240 && w.moving; acc -= 1 / 240) {
        step(w);
        for (const e of w.ev.splice(0)) happen(e);
      }
      if (!w.moving) afterRoll();
    } else if (phase === "settle" && (calm() || gt - phaseT >= (fly ? T.fly : res?.back.length ? T.back : 120))) afterSettle();
    else if (phase === "think" && shiroPlan) {
      if (!thinkSaid && gt - phaseT > 550) {
        thinkSaid = true;
        talk("think", pick(SHIRO_THINK, rnd()));
      }
      if (gt - phaseT >= thinkMs + T.aim) fire(shiroPlan.i, shiroPlan.ang, shiroPlan.pow);
    }
    draw();
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }

  /* ── できごと ── */

  const popText = (x: number, y: number, s: string, col = NAVY, big = false) => fx.push({ t: gt, x, y, s, c: col, big });
  function happen(e: Ev) {
    if (e.k === "hit") {
      // カチッ（ぶつかった おはじきの 色の 音。つづけて 鳴りすぎないように）
      if (gt - clickT > 40 && e.v > 12) {
        clickT = gt;
        ring("pop", Math.min(0.32, 0.08 + e.v / 600), [SCALE[w.d[e.b].c] + 12]);
      }
      if (e.v > 40 && !calm()) fx.push({ t: gt, x: e.x, y: e.y, c: "#ffffff" });
    } else if (e.k === "wall") {
      if (e.v > 30) ring("pluck", 0.12, [-12]);
    } else if (e.k === "out") {
      if (outN++ === 0) popText(w.d[e.a].x, w.d[e.a].y - 12, "はみ出し！");
    } else if (e.k === "first") {
      const col = w.d[e.b].c;
      if (e.ok) {
        ring("bell", 0.42, [SCALE[col] + 12]);
        fx.push({ t: gt, x: e.x, y: e.y, c: HEX[col], n: calm() ? 0 : 14 });
        popText(e.x, e.y - 14, "あたり！", HEX[col], true);
      } else {
        ring("pluck", 0.26, [-5]);
        popText(e.x, e.y - 14, col === w.d[e.a].c ? "ほかにも あたった…" : "ちがう 色…");
      }
    }
  }
  function fire(i: number, ang: number, pow: number) {
    if (!playing) {
      playing = true;
      sync({ playing });
    }
    shotsN++;
    outN = 0;
    flick(w, i, ang, pow);
    [sel, drag, kb, charge, shiroPlan, acc] = [-1, null, null, -1, null, 0];
    phase = "roll";
    ring("pop", 0.22, [19]);
    sync({ phase });
    kick();
  }
  function afterRoll() {
    res = endShot(w);
    const s = w.d[w.shooter];
    if (res.first < 0) popText(s.x, s.y - 14, "あたらなかった");
    fly = res.taken >= 0 ? { x: w.d[res.taken].x, y: w.d[res.taken].y, c: w.d[res.taken].c, by: turn } : null;
    if (res.back.length) popText(CX, CY + MAT - 24, "ふちに もどすね");
    phase = "settle";
    phaseT = gt;
  }
  function afterSettle() {
    const r = res;
    [res, fly] = [null, null];
    if (!r) return;
    const who = turn ? "しろ" : "あなた";
    if (r.taken >= 0) {
      const col = w.d[r.taken].c;
      piles[turn] = [...piles[turn], col];
      ring("box", 0.3, [12, 16, 19].map((n) => n + SCALE[col]), 0.07);
      hooks.live(`${who}が ${NAME[col]}を とった！ もう 1\u00a0回。あなた ${nb(piles[0].length, "こ")}、しろ ${nb(piles[1].length, "こ")}。`);
      talk(turn ? "happy" : "oops", pick(turn ? SHIRO_GOT : YOU_GOT, rnd()));
    } else {
      hooks.live(`${r.first < 0 ? "どれにも あたらなかった" : "ちがう 色に あたった"}。${turn ? "あなたの ばん。" : "しろの ばん。"}`);
      talk(turn ? "oops" : "happy", pick(turn ? SHIRO_MISS : YOU_MISS, rnd()));
      turn = turn ? 0 : 1;
    }
    if (!pairsLeft(w) || shotsN >= MAX_SHOTS) return finish();
    if (turn === 1) {
      shiroPlan = plan(w, ARMS[level], rnd);
      if (!shiroPlan) return finish();
      [phase, phaseT, thinkMs, thinkSaid] = ["think", gt, T.think + rnd() * T.thinkVar, false];
    } else phase = "aim";
    sync(board());
  }
  function finish() {
    phase = "over";
    playing = false;
    const [you, shiro] = piles;
    const [win, even] = [you.length > shiro.length, you.length === shiro.length];
    const r = getRec();
    const day = todayKey();
    const got = r.coinDay === day ? r.coinN : 0;
    const coin = win && LV[level].coin && got < COIN_MAX ? LV[level].coin : 0;
    const end: End = { you, shiro, win, draw: even, coin, found: win && level === "hard" && !getSaved().found.ohajiki, best: you.length > r.best };
    saveRec({ ...r, plays: r.plays + 1, best: Math.max(r.best, you.length), wins: win ? { ...r.wins, [level]: r.wins[level] + 1 } : r.wins, ...(coin ? { coinDay: day, coinN: got + 1 } : {}) });
    owe = { track: true, coin, unlock: win && level === "hard" };
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, T.pay);
    sync({ ...board(), end, discs: [] });
    talk(win ? "oops" : even ? "base" : "happy", even ? "いい しょうぶ！" : win ? "まいった〜！" : "やった！ ぼくの かち");
    hooks.live(`おしまい。${even ? "ひきわけ" : win ? "あなたの かち" : "しろの かち"}！ あなた ${nb(you.length, "こ")}、しろ ${nb(shiro.length, "こ")}。${coin ? `コイン +${coin}。` : ""}`);
    if (win) ring("box", 0.36, [0, 4, 7, 12], 0.1);
    else if (even) ring("box", 0.32, [0, 7, 12], 0.12);
    else ring("pluck", 0.34, [-3, -8], 0.18);
    kick();
  }
  function pay() {
    window.clearTimeout(payT);
    const o = owe;
    owe = { track: false, coin: 0, unlock: false };
    if (o.track) track("ohajiki");
    if (o.coin) addCoins(o.coin);
    if (o.unlock) unlock("ohajiki");
  }
  /** はじめから（むずかしさ・たね） */
  function reset(lv: Level = level, seed = seedNow()) {
    pay();
    fresh(lv, seed);
    sync({ ...board(), end: null, face: "base", say: "", n: ui.n + 1 });
    draw();
  }

  /* ── 手（指・マウス・キー） ── */

  const toWorld = (x: number, y: number) => {
    const r = cv.getBoundingClientRect();
    return [((x - r.left) / r.width) * W, ((y - r.top) / r.height) * W] as const;
  };
  /** ひっぱった むきと 強さ（はじめの 12px は「やめる」＝0。いっぱいは 遊ぶ所の 4 わり） */
  function pullOf(d: Drag, x: number, y: number) {
    const n = Math.hypot(d.sx - x, d.sy - y);
    const wd = cv.getBoundingClientRect().width || 300;
    const full = Math.min(150, Math.max(90, wd * 0.42));
    return { ang: Math.atan2(d.sy - y, d.sx - x), pow: n < 12 ? 0 : Math.min(1, Math.max(0.03, (n - 12) / (full - 12))), pull: Math.min(34, (n * W) / wd) };
  }
  const myTurn = () => phase === "aim" && turn === 0;
  /** キーの ねらい（同じ 色の ほうを 10 度ずつで。強さは とどく くらい） */
  function keyAim(i: number) {
    const [a, b] = [w.d[i], w.d[i ^ 1]];
    const t = Math.PI / 18;
    kb = { ang: Math.round(Math.atan2(b.y - a.y, b.x - a.x) / t) * t, pow: kb?.pow ?? Math.round(powOf(Math.hypot(b.x - a.x, b.y - a.y) + 20) * 20) / 20 };
    sel = i;
  }

  /** 止める・つづける（白紙の 演出のとき） */
  function hold(v: boolean) {
    if (v === held) return;
    held = v;
    if (v) [drag, charge] = [null, -1];
    sync({ held });
    kick();
  }
  const onTheme = () => draw();
  function onVis() {
    if (!document.hidden) return kick();
    [drag, charge] = [null, -1];
  }
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", pay);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);
  fresh(level0, seedNow());

  return {
    /** 章が 近づいた：絵を 用意して 1 まい 描く */
    near() {
      if (art || gone) return;
      const c = cv.getContext("2d");
      if (!c) return;
      art = { c, bg: canvasOf(1), disc: HEX.map(glass), shade: bake(2 * R, (i, j) => (Math.hypot(i + 0.5 - R, j + 0.5 - R) <= R ? [hexNum(NAVY), 46] : null)), font: getComputedStyle(cv).fontFamily || "sans-serif" };
      ro?.observe(cv);
      sync(board());
      layout();
      document.fonts?.load(`16px ${art.font}`, "あたり！ちがう色ほかにもあてらなかったはみ出しふちにもどすねひっぱって、はなすペアがいない…").then(() => draw(), () => {});
    },
    visible(v: boolean) {
      seen = v;
      return v ? kick() : void ([drag, charge] = [null, -1]);
    },
    /** 白紙の 演出：止める（おわるか、さわると つづき） */
    hold,
    setLevel: (lv: Level) => !playing && phase !== "roll" && phase !== "settle" && reset(lv),
    again: (lv?: Level) => reset(lv),
    stop: () => (reset(), hooks.live("やめました。あたらしく ならべたよ。")),
    /** 指・マウスで おした（はじける おはじきの 近く。えらんで いれば どこでも）。つかんだら true */
    down(id: number, x: number, y: number) {
      if (held) {
        hold(false);
        return false;
      }
      if (!myTurn() || drag) {
        if (turn === 1 && phase !== "over") talk("think", "いまは ぼくの ばん！");
        return false;
      }
      const [wx, wy] = toWorld(x, y);
      let [best, bd] = [-1, (2.6 * R) ** 2];
      w.d.forEach((d, i) => {
        const dd = (d.x - wx) ** 2 + (d.y - wy) ** 2;
        if (partner(w, i) >= 0 && dd < bd) [best, bd] = [i, dd];
      });
      if (best < 0 && sel < 0) {
        const lone = w.d.find((d, i) => d.on && partner(w, i) < 0 && (d.x - wx) ** 2 + (d.y - wy) ** 2 < (R + 3) ** 2);
        if (lone) popText(lone.x, lone.y - 14, "この 色は もう 1\u00a0こ だけ");
        kick();
        return false;
      }
      if (best >= 0) sel = best;
      [drag, kb, charge] = [{ id, sx: x, sy: y, x, y, log: [] }, null, -1];
      kick();
      return true;
    },
    move(id: number, x: number, y: number) {
      if (drag?.id === id) Object.assign(drag, { x, y, log: [...drag.log.slice(-5), [clock(), x, y]] });
      kick();
    },
    up(id: number) {
      if (!drag || drag.id !== id) return;
      const d = drag;
      drag = null;
      // はなす ときの 小さな ぶれは 見ない（ほんの 少し 前の ねらいで）
      const was = d.log.findLast((q) => q[0] <= clock() - 30);
      let p = pullOf(d, d.x, d.y);
      if (p.pow > 0 && was && Math.hypot(was[1] - d.x, was[2] - d.y) < 7) p = pullOf(d, was[1], was[2]);
      if (p.pow > 0 && myTurn() && sel >= 0) return fire(sel, p.ang, p.pow);
      if (sel >= 0) popText(w.d[sel].x, w.d[sel].y - 15, "ひっぱって、はなす！", PURPLE);
      kick();
    },
    cancel(id: number) {
      if (drag?.id === id) drag = null;
      kick();
    },
    /** キー：Tab で おはじき i を えらんだ・はなれた */
    keyPick(i: number) {
      if (myTurn() && partner(w, i) >= 0 && !drag) keyAim(i);
      kick();
    },
    keyOff() {
      if (!drag) [kb, charge, sel] = [null, -1, -1];
      kick();
    },
    /** キー：l r むき・u d 強さ・go いまの 強さで はじく・hold ためる・let はなして はじく・esc やめる */
    key(i: number, k: Key, fine: boolean) {
      if (!myTurn() || partner(w, i) < 0 || drag) return;
      if (k === "esc") [kb, charge, sel] = [null, -1, -1];
      else {
        if (!kb || sel !== i) keyAim(i);
        const aim = kb ?? { ang: 0, pow: 0.3 };
        if (k === "go") return fire(i, aim.ang, aim.pow);
        if (k === "hold") charge = charge >= 0 ? charge : gt;
        else if (k === "let") {
          if (charge < 0) return;
          aim.pow = chargePow();
          return fire(i, aim.ang, aim.pow);
        } else if (k === "l" || k === "r") aim.ang += ((k === "l" ? -1 : 1) * (fine ? 0.5 : 2) * Math.PI) / 180;
        else aim.pow = Math.min(1, Math.max(0.04, aim.pow + (k === "u" ? 1 : -1) * (fine ? 0.01 : 0.05)));
      }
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
          peek: () => ({ phase, turn, level, playing, shotsN, piles, sel, left: pairsLeft(w), held, seen, raf: raf > 0, ready: !!art, S, gt, kb, charge, fx: fx.length, owe: { ...owe }, rec: getRec(), end: ui.end, discs: w.d.map((d) => [Math.round(d.x * 10) / 10, Math.round(d.y * 10) / 10, d.c, d.on ? 1 : 0]) }),
          /** いちばん ねらいやすい はじき方（i・度・強さ・はば〈度〉） */
          best: () => {
            const s = shots(w)[0];
            return s ? { i: s.i, deg: (s.ang * 180) / Math.PI, pow: powOf(s.s * 1.15 + 36), margin: (s.margin * 180) / Math.PI } : null;
          },
          shoot: (i: number, deg: number, pow: number) => (myTurn() && partner(w, i) >= 0 ? (fire(i, (deg * Math.PI) / 180, pow), true) : false),
          fast: (k = 8) => (rate = k),
          /** あなたが y こ・しろが s こ もらった ことに して おわる */
          end(y: number, s: number, lv: Level = level) {
            level = lv;
            piles = [HEX.slice(0, y).map((_, c) => c), HEX.slice(0, s).map((_, c) => 7 - c)];
            finish();
          },
          layout: (seed: number) => reset(level, seed),
          cost: () => cost,
        }
      : null,
  };
}

/* ───── 画面 ───── */

/** もらった おはじき（小さな ガラスの ならび） */
function Pile({ cs, label }: { cs: readonly number[]; label: string }) {
  return (
    <ol className="hs-oh-pile" aria-label={label}>
      {cs.map((c, k) => <li key={k} style={{ "--c": HEX[c] } as CSSProperties} />)}
    </ol>
  );
}

/** ［やめる］（2 回 おすと。4 秒で もとに もどる） */
function Stop({ onStop }: { onStop: () => void }) {
  const [ask, setAsk] = useState(false);
  const bag = useRef({ t: 0 });
  useEffect(() => {
    const b = bag.current;
    return () => window.clearTimeout(b.t);
  }, []);
  const press = () => {
    window.clearTimeout(bag.current.t);
    if (ask) {
      setAsk(false);
      return onStop();
    }
    setAsk(true);
    bag.current.t = window.setTimeout(() => setAsk(false), 4000);
  };
  return (
    <button type="button" className={ask ? "hs-oh-b is-ask" : "hs-oh-b"} onClick={press}>
      {ask ? ["もう一度 おすと、", "やめる"].map((t) => <span key={t} className="keep">{t}</span>) : "やめる"}
    </button>
  );
}

export function SecretOhajiki() {
  const rec = useRec();
  const found = !!useSaved().found.ohajiki;
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const resRef = useRef<HTMLParagraphElement>(null);
  /** キーで あそんでいる（けっか・つぎの ばんで フォーカスを うつす） */
  const kbUse = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const box = boxRef.current;
    if (!cv || !box) return;
    const g = createGame(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), live: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)) }, getRec().level);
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
    if (DEV) wnd.__muchuOhajiki = g.dev;
    return () => {
      off();
      window.clearInterval(poll);
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuOhajiki;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  const myTurn = ui.phase === "aim" && ui.turn === 0;
  // キーで あそんで いたら：けっかの 見出しへ・あなたの ばんに なったら はじめの おはじきへ
  useEffect(() => {
    const box = boxRef.current;
    if (!kbUse.current || !box) return;
    if (ui.end) resRef.current?.focus({ preventScroll: true });
    else if (myTurn && !box.contains(document.activeElement)) box.querySelector<HTMLButtonElement>(".hs-oh-keys button")?.focus({ preventScroll: true });
  }, [ui.end, myTurn, ui.discs]);

  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    primeAudio();
    kbUse.current = false;
    if (!gameRef.current?.down(e.pointerId, e.clientX, e.clientY)) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が 外れた ときなど */
    }
  };
  const up = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    gameRef.current?.up(e.pointerId);
  };
  const lost = (e: ReactPointerEvent<HTMLCanvasElement>) => gameRef.current?.cancel(e.pointerId);
  const onKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const space = e.key === " " || e.key === "Spacebar";
    const isDown = e.type === "keydown";
    const k: Key | undefined = space ? (isDown ? "hold" : "let") : isDown ? KEYS[e.key] : undefined;
    // ボタンが おされた ことに ならないように（Enter は おした とき・スペースは はなした とき）
    if (space || e.key === "Enter") e.preventDefault();
    if (!k || (space && e.repeat)) return;
    if (k !== "esc") e.preventDefault();
    primeAudio();
    kbUse.current = true;
    g.key(Number(e.currentTarget.dataset.i), k, e.shiftKey);
  };
  /** 読み上げの 道具で おはじきを おした：いまの むきと 強さで はじく（指・マウスは ボタンを 通りぬける。キーの Enter・スペースは ここに 来ない） */
  const onDiscClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    primeAudio();
    kbUse.current = true;
    gameRef.current?.key(Number(e.currentTarget.dataset.i), "go", false);
  };
  const again = (byKey: boolean, lv?: Level) => {
    primeAudio();
    kbUse.current = byKey;
    if (lv) saveRec({ ...getRec(), level: lv });
    gameRef.current?.again(lv);
  };

  const e = ui.end;
  const level = ui.playing || e ? ui.level : rec.level;
  const k = LVS.indexOf(level);
  const next = e ? (e.win ? LVS[k + 1] : !e.draw && k > 0 ? LVS[k - 1] : undefined) : undefined;
  const turnText = ui.phase === "over" ? "" : ui.turn === 0 ? (ui.playing ? "あなたの ばん" : "あなたから") : "しろの ばん";
  return (
    <section className="hm-sec hs-oh" aria-labelledby="hs-oh-h">
      <div className="hm-wrap">
        <h2 id="hs-oh-h" className="hm-h2 px-title">
          しろと<wbr />おはじき
        </h2>
        <p className="hm-lead">
          <span className="keep">{"ゆびで はじいて、"}</span>
          <span className="keep">{"おなじ 色に あてよう。"}</span>
        </p>
        <div className="hs-oh-seg" role="group" aria-label="むずかしさ">
          {LVS.map((id) => (
            <button key={id} type="button" aria-pressed={level === id} disabled={ui.playing} onClick={() => (saveRec({ ...getRec(), level: id }), gameRef.current?.setLevel(id))}>
              <span>{LV[id].name}</span>
              <small>
                <span className="keep">{LV[id].note[0]}</span>
                <span className="keep">{LV[id].note[1]}</span>
              </small>
            </button>
          ))}
        </div>

        <div ref={boxRef} className="hs-oh-box">
          <div className={`hs-oh-bar is-shiro${ui.turn === 1 && ui.phase !== "over" ? " is-turn" : ""}`}>
            <span key={`${ui.face}${ui.n}`} className={`hs-oh-me is-${ui.face}`} aria-hidden="true"><DressedShiro size={36} /></span>
            <span className="hs-oh-who">{ui.turn === 1 && ui.phase !== "over" ? "しろの ばん" : "しろ"}</span>
            <Pile cs={ui.shiro} label={`しろが もらった おはじき ${nb(ui.shiro.length, "こ")}`} />
            <b className="hs-oh-num">{ui.shiro.length}</b>
          </div>
          <div className="hs-oh-stage" role="group" aria-label="おはじきの 台">
            <canvas
              ref={cvRef} width={1} height={1} role="img"
              aria-label={`えんぴつの 円の 中の おはじき。同じ 色の くみ のこり ${ui.left}。${turnText}`}
              onPointerDown={down} onPointerMove={(ev) => gameRef.current?.move(ev.pointerId, ev.clientX, ev.clientY)} onPointerUp={up} onPointerCancel={lost} onLostPointerCapture={lost}
              onContextMenu={(ev) => ev.preventDefault()}
            />
            <div className="hs-oh-keys">
              {ui.discs.map((d) => (
                <button
                  key={d.i} type="button" data-i={d.i} tabIndex={myTurn ? 0 : -1} aria-disabled={!myTurn || undefined} style={{ left: `${d.x}%`, top: `${d.y}%` }}
                  aria-label={`${NAME[d.c]}の おはじき`} aria-describedby="hs-oh-help"
                  onFocus={() => gameRef.current?.keyPick(d.i)} onBlur={() => gameRef.current?.keyOff()} onKeyDown={onKey} onKeyUp={onKey} onClick={onDiscClick}
                />
              ))}
            </div>
            {ui.say && !e && <p key={ui.n} className="hs-oh-say" aria-hidden="true">{ui.say}</p>}
            {!ui.playing && ui.phase === "aim" && <p className="hs-oh-tip" aria-hidden="true">うしろへ ひっぱって、はなす！</p>}
            {ui.held && <p className="hs-oh-tip is-held">さわると つづき</p>}
            {e && (
              <div className={`hs-oh-res${e.win ? " is-win" : e.draw ? " is-draw" : ""}`}>
                <p ref={resRef} className="hs-oh-res-h" tabIndex={-1}>{e.draw ? "ひきわけ！" : e.win ? "あなたの かち！" : "しろの かち！"}</p>
                {([["あなた", e.you, "is-you"], ["しろ", e.shiro, "is-shiro"]] as const).map(([who, cs, cls]) => (
                  <div key={who} className={`hs-oh-res-row ${cls}`}>
                    <span className="hs-oh-who">{who}</span>
                    <Pile cs={cs} label={`${who} ${nb(cs.length, "こ")}`} />
                    <b className="hs-oh-num">{cs.length}</b>
                  </div>
                ))}
                {(e.best || e.coin > 0 || e.found) && (
                  <p className="hs-oh-tags">
                    {e.best && <span className="is-gold">さいこう きろく！</span>}
                    {e.coin > 0 && <span>{`コイン +${e.coin}`}</span>}
                    {e.found && <span>ひみつ「おはじき名人」</span>}
                  </p>
                )}
                <div className="hs-oh-res-go">
                  <button type="button" className="hm-btn hm-btn--main" onClick={(ev) => again(ev.detail === 0)}>もう一回</button>
                  {next && <button type="button" className="hm-btn" onClick={(ev) => again(ev.detail === 0, next)}>{`「${LV[next].name}」で`}</button>}
                </div>
              </div>
            )}
          </div>
          <div className={`hs-oh-bar is-you${ui.turn === 0 && ui.phase !== "over" ? " is-turn" : ""}`}>
            <span className="hs-oh-who">{ui.turn === 0 && turnText ? turnText : "あなた"}</span>
            <Pile cs={ui.you} label={`あなたが もらった おはじき ${nb(ui.you.length, "こ")}`} />
            <b className="hs-oh-num">{ui.you.length}</b>
          </div>
        </div>

        <div className="hs-oh-foot">
          <div className="hs-oh-btns">
            {ui.playing && <Stop onStop={() => gameRef.current?.stop()} />}
            <SoundSwitch className="hs-oh-sound" />
          </div>
          <p className={found ? "hs-oh-note is-found" : "hs-oh-note"}>
            {rec.plays > 0 && <span className="keep">{`かった 回数：やさしい ${rec.wins.easy}・ふつう ${rec.wins.normal}・つよい ${rec.wins.hard}`}</span>}{" "}
            <span className="keep">{found ? "ひみつ「おはじき名人」、見つけました！" : "「つよい」しろに かつと、ひみつが 見つかるよ。"}</span>
          </p>
          <p id="hs-oh-help" className="hs-oh-help">
            {["キーボードでも あそべます", "（Tab で おはじきを えらぶ・", "← → で むき・↑ ↓ で 強さ・", "スペースを おして ためて、", "はなすと はじく）"].map((t) => <span key={t} className="keep">{t}</span>)}
          </p>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
