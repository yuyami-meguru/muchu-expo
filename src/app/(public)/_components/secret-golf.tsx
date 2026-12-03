"use client";

/*
 * 紙だまゴルフ（ひみつのホーム）。v0.45.0（2026-12-03 ユーザー「15 周目も足す」）
 * くしゃっと丸めた紙の玉を、ひっぱって はなして ころがす、つくえの上の 9 ホール。つくえの白い紙に、えんぴつで道がかいてある。
 * - うち方：コースのどこでも 押して ひっぱり、はなす（点線と「ちから」の帯が出る）。はじめの所へもどすと やめる。ちょんと押すだけでは うたない。
 *   はなすときの指のぶれで ずれないよう、ほんの少し前のねらいで うつ。キーは ←→ 向き・↑↓ 強さ（Shift で 少しずつ）・スペースか Enter で うつ・R やりなおす・Esc とめる
 * - 絵の具をふむと、玉がその色に染まり、ころがったあとに線がのこる（「同じ白から、それぞれの色へ」。けっかの札に 1 まいの絵）。
 *   赤 よくはねる・黄 スピードアップ・緑 しばふ・水色 つるつる・紫 ワープ・青 池（+1 打で、もとの所へ）・オレンジとピンクは 色だけ
 * - ホールは はじめから どれでも えらべる。［9 ホール まわる］は 1 から順に（とばすと 8 打）。1 ホール 8 打まで。うごきは secret-golf-engine.ts、コースは secret-golf-holes.ts
 * - カップに入った時に記録して、0.5 秒後に けっかの札、0.8 秒後（それより早くページを離れたら、そのとき）に
 *   きょうのおねがい track("golf")（8 打で つぎへ いくときも。とばしたときは数えない）・1 打で入れたら ひみつ unlock("golf") と 夢中コイン addCoins(3)（1 日 3 回まで）
 * - 記録はその端末だけ（localStorage の muchu-golf。{ v: 1, best: ホールごとの少ない打数（0 は未プレイ）, round: 9 ホールの少ない合計, aces, aceDay, aceCoins }）
 * - コマを回すのは、玉がころがるあいだと、動く物のあるホールで遊んでいるあいだだけ。ほかのタブ・白紙の演出・見えない所では止まる。
 *   はじめは絵も作らない（章が近づいたら 1 まい描き、さわってから動く）
 * - 確かめる用（手元の画面だけ）：window.__muchuGolf（peek・shoot(度, 強さ)・go(1〜9)・step(秒)・put・tick・round・next）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { DT, H, MAX_STROKES, moving, newWorld, paintAt, preview, R, shoot, step, W, type Block, type Ev, type Mill, type World } from "./secret-golf-engine";
import { blockColor, DYE, HOLES, INK, mix, paintHole } from "./secret-golf-holes";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-golf.css";

const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
const DYES = DYE.map(css);
const NAVY = css(INK);
const PAR = HOLES.reduce((s, h) => s + h.par, 0);
/** ホールインワンの夢中コイン・1 日の回数 */
const [ACE_COINS, ACE_TIMES] = [3, 3];
/** カップに落ちてから：けっかの札・おねがいとひみつ・札のボタンを押せるまで（ミリ秒） */
const [PANEL_MS, PAY_MS, ARM_MS] = [500, 800, 500];
/** 動く物のあるホールで、さわらないと休むまで・はなすときの ぶれとみる時間（ミリ秒）と大きさ（px）・ひっぱりはじめの「やめる」長さ（px） */
const [SLEEP_MS, LIFT_MS, LIFT_PX, DEAD] = [30_000, 30, 7, 14];

const clock = () => performance.now();
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const nb = (n: number, unit: string) => `${n}\u00a0${unit}`;
const diffText = (d: number) => (d === 0 ? "±0" : d > 0 ? `+${d}` : `−${-d}`);

/* ───── その端末だけの記録（localStorage の muchu-golf） ───── */

const KEY = "muchu-golf";
type Rec = { v: 1; best: number[]; round: number | null; aces: number; aceDay: string; aceCoins: number };
const NO_REC: Rec = { v: 1, best: HOLES.map(() => 0), round: null, aces: 0, aceDay: "", aceCoins: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = <T,>(n: unknown, lo: number, hi: number, or: T) => (typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi ? n : or);

function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const best: unknown[] = Array.isArray(o.best) ? o.best : [];
    return {
      v: 1,
      best: HOLES.map((_, i) => num(best[i], 1, MAX_STROKES, 0)),
      round: num(o.round, HOLES.length, HOLES.length * MAX_STROKES, null),
      aces: num(o.aces, 0, 1e6, 0),
      aceDay: typeof o.aceDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.aceDay) ? o.aceDay : "",
      aceCoins: num(o.aceCoins, 0, ACE_TIMES, 0),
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
  recSubs.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    recNow = readRec();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── ドット絵（1 文字 1 マス。「.」は透明） ───── */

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
/** 紙の玉（くしゃくしゃ。c は紙、C は折り目、D は かげ）。ころがると 90 度ずつ回る */
const BALL: Rows = ["..kkkkk..", ".kccccck.", "kcccCccck", "kcCcccCck", "kccCccDck", "kcccCcDDk", "kcCccDDDk", ".kcCDDDk.", "..kkkkk.."];
const FLAG: Rows = ["kkk..........", "kccckkk......", "kccccccckk...", "kcccccccccck.", "kccccccccccck", "kcccccccckkk.", "kccccckkk....", "kcckkk.......", "kkk.........."];
const HAND: Rows = ["....kk......", "...kwwk.....", "...kwwk.....", "...kwwkkk...", "...kwwkwwkk.", "...kwwwwwwwk", ".kkkwwwwwwwk", "kwwkwwwwwwwk", "kwwwwwwwwwwk", ".kwwwwwwwwk.", "..kwwwwwwwk.", "...kkkkkkk.."];
const turn = (rows: Rows): Rows => rows.map((_, y) => rows.map((r) => r[y]).reverse().join(""));

function blank(w: number, h: number) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  return el;
}
/** 1 マス 1 ピクセルの canvas（at はそのマスの色） */
function bake(w: number, h: number, at: (x: number, y: number) => string | undefined) {
  const el = blank(w, h);
  const g = el.getContext("2d");
  for (let i = 0; g && i < w * h; i++) {
    const c = at(i % w, Math.floor(i / w));
    if (!c) continue;
    g.fillStyle = c;
    g.fillRect(i % w, Math.floor(i / w), 1, 1);
  }
  return el;
}
const bakeRows = (rows: Rows, pal: Record<string, string>) => bake(rows[0].length, rows.length, (x, y) => pal[rows[y][x]]);
/** じょうぎ */
const bakeBlock = (b: Block) => bake(b.w, b.h, (x, y) => css(blockColor(b, x + 0.5 - b.w / 2, y + 0.5 - b.h / 2)));
/** かざぐるまの色（0 ふち・1 白・2〜5 羽・6〜9 羽の明るい所・10〜13 うすい羽） */
const MILL = [0, 2, 3, 5].map((k) => DYE[k]);
const MILL_PAL = [INK, 0xffffff, ...MILL, ...MILL.map((c) => mix(c, 0xffffff, 0.35)), ...MILL.map((c) => mix(c, 0xffffff, 0.45))];
/** かざぐるま（かたいのは 4 本の軸。そのうしろに うすい羽）と、かげを描く */
function paintMill(g: CanvasRenderingContext2D, m: Mill, a: number) {
  const n = g.canvas.width;
  const img = g.createImageData(n, n);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const at = (x: number, y: number) => {
    const r = Math.hypot(x, y);
    if (r > m.r + 1) return -1;
    if (r < 4.2) return r > 3 || r < 1.4 ? 0 : 1;
    let u = x * cos + y * sin;
    let v = y * cos - x * sin;
    let q = 0;
    while (q < 4 && !(u > 0 && Math.abs(v) <= u)) {
      [u, v] = [v, -u];
      q++;
    }
    if (u > m.r) return -1;
    if (Math.abs(v) <= 2.6) return Math.abs(v) > 1.5 || u > m.r - 1.2 ? 0 : (v > 0 ? 6 : 2) + (q & 3);
    const flap = v < 0 ? Math.min((u - 5) * 0.75, (m.r - u) * 1.1) : 0;
    return flap > 0 && -v - 2.6 < flap ? (-v - 2.6 > flap - 1.2 ? 0 : 10 + (q & 3)) : -1;
  };
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) + 0.5 - n / 2;
    const y = Math.floor(i / n) + 0.5 - n / 2;
    const k = at(x, y);
    if (k >= 0) img.data.set([MILL_PAL[k] >> 16, (MILL_PAL[k] >> 8) & 255, MILL_PAL[k] & 255, k > 9 ? 200 : 255], i * 4);
    else if (at(x - 2, y - 3) >= 0) img.data.set([31, 37, 71, 44], i * 4);
  }
  g.putImageData(img, 0, 0);
}

/* ───── ことば ───── */

const scoreName = (n: number, par: number) => (n === 1 ? "ホールインワン！" : n - par <= -2 ? "すごい！" : n - par === -1 ? "やったね！" : n === par ? "ぴったり！" : "おしい…");
const scoreSub = (n: number, par: number) => (n === 1 ? "1\u00a0打で カップイン" : n - par <= -2 ? "イーグル" : n - par === -1 ? "バーディ" : n === par ? "パー" : `パー +${n - par}`);
const titleOf = (d: number) => (d <= -9 ? "にじいろ めいじん" : d <= -4 ? "ゴルフの はかせ" : d <= 0 ? "ぴったり じょうず" : d <= 6 ? "いい ちょうし" : d <= 16 ? "のんびり さんぽ" : "しろの なかよし");
/** 絵の具をふんだとき：玉の上のことば・しろのことば（色だけのものは なし） */
const PAINT_SAY: Record<number, readonly [string, string]> = {
  0: ["ボヨン！", "赤い玉は、よく はねるよ"],
  2: ["はやい！", "黄色で スピードアップ！"],
  3: ["しばふ", "緑は しばふ。ゆっくりに なるよ"],
  4: ["つるつる", "水色の玉は、つるつる すべるよ"],
  6: ["ワープ！", "紫から 紫へ、ワープ！"],
};
const DIRS = ["右", "右下", "下", "左下", "左", "左上", "上", "右上"];

/* ───── ころがったあと（色ごとの線）と、その絵 ───── */

type Line = { c: number; pts: number[] };
const lineColor = (c: number) => (c < 0 ? "#a3abc2" : DYES[c]);

/** ホールの絵（道のふちと、ころがったあとの線）を、(ox, oy) に s 倍で */
function sketch(g: CanvasRenderingContext2D, i: number, lines: readonly Line[], ox: number, oy: number, s: number) {
  const h = HOLES[i];
  const p = h.path;
  const dot = (x: number, y: number, t: number) => g.fillRect(Math.round(ox + x * s - t / 2), Math.round(oy + y * s - t / 2), t, t);
  g.fillStyle = "#ffffff";
  g.fillRect(ox, oy, W * s, H * s);
  g.fillStyle = "#c3cadb";
  for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) {
    const n = Math.ceil(Math.hypot(p[k] - p[j], p[k + 1] - p[j + 1]) * s);
    for (let t = 0; t <= n; t++) dot(p[j] + ((p[k] - p[j]) * t) / n, p[j + 1] + ((p[k + 1] - p[j + 1]) * t) / n, Math.max(1, Math.round(2 * s)));
  }
  for (const l of lines) {
    g.fillStyle = lineColor(l.c);
    for (let k = 0; k < l.pts.length; k += 2) dot(l.pts[k], l.pts[k + 1], Math.max(3, Math.round(8 * s)));
  }
  g.fillStyle = NAVY;
  dot(h.cup[0], h.cup[1], Math.max(4, Math.round(11 * s)));
  g.fillStyle = DYES[h.flag] ?? DYES[2];
  dot(h.cup[0], h.cup[1], Math.max(2, Math.round(6 * s)));
}
/** けっかの札の絵を、見える大きさちょうどで：1 まい（i 番のホール）、または 9 ホールぶん（3 × 3） */
function drawPic(el: HTMLCanvasElement | null, all: readonly (readonly Line[])[], i = -1) {
  const g = el?.getContext("2d");
  if (!el || !g) return;
  const [w, h] = i < 0 ? [186, 246] : [W, H];
  const k = ((el.clientWidth || w) * Math.min(3, window.devicePixelRatio || 1)) / w;
  el.width = Math.round(w * k);
  el.height = Math.round(h * k);
  if (i >= 0) sketch(g, i, all[0], 0, 0, k);
  else all.forEach((l, n) => sketch(g, n, l, (2 + (n % 3) * 62) * k, (2 + Math.floor(n / 3) * 82) * k, k / 3));
}

/* ───── 遊びの中身（canvas に描く） ───── */

type HoleEnd = { k: "hole"; i: number; n: number; limit: boolean; better: boolean; coin: boolean; lines: readonly Line[]; sum: number };
type Total = { k: "total"; total: number; prev: number | null; better: boolean; all: readonly (readonly Line[])[] };
type View = null | HoleEnd | Total | { k: "quit" };
type Ui = { hole: number; n: number; round: readonly number[] | null; view: View; face: Face; text: string; held: boolean; fresh: boolean };
const UI0: Ui = { hole: 0, n: 0, round: null, view: null, face: "n", text: HOLES[0].tip, held: false, fresh: true };
type Hooks = { ui(u: Ui): void; say(t: string): void; gauge(p: number | null): void };
type Game = ReturnType<typeof createGame>;
type Fx = { t: number; x: number; y: number; c: string; s?: string; n: number; big: number };
type Ptr = { id: number; sx: number; sy: number; x: number; y: number; out: boolean; log: (readonly [number, number, number])[] };

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** 絵（near() で用意する）。bg はコース、tr は ころがったあと。S は 1 マスが canvas の何ピクセルか */
  let art: { c: CanvasRenderingContext2D; bg: CanvasRenderingContext2D; tr: CanvasRenderingContext2D; mill: CanvasRenderingContext2D; font: string } | null = null;
  let baked = "";
  let S = 1;
  let dpr = 1;
  const cache = new Map<string, HTMLCanvasElement>();
  const fx: Fx[] = [];
  let ui = UI0;
  let w: World = newWorld(HOLES[0]);
  let phase: "aim" | "roll" | "splash" | "done" = "aim";
  /** もとの所（池に落ちたとき）・池の時間・カップに落ちた時刻 */
  let spot = { x: w.x, y: w.y, c: w.c };
  let wait = 0;
  let sinkAt = 0;
  let ptr: Ptr | null = null;
  let kb: { ang: number; pow: number } | null = null;
  /** ころがったあと（いまのホール・線をのこした所・9 ホールぶん） */
  let lines: Line[] = [];
  let lastRoll = 0;
  let all: (readonly Line[])[] = HOLES.map(() => []);
  let round: number[] | null = null;
  let owe: { ace: boolean; coin: boolean } | null = null;
  let seen = true;
  let held = false;
  let gone = false;
  /** 時計：コマ・前のコマ・のこりの時間・起きている時刻まで・札を押せる時刻・タイマー */
  let [raf, last, acc, awake, armAt, sayT, panelT, payT] = [0, 0, 0, 0, 0, 0, 0, 0];

  const hole = () => HOLES[ui.hole];
  const sync = (p: Partial<Ui>) => {
    ui = { ...ui, ...p };
    hooks.ui(ui);
  };
  const wake = () => (awake = clock() + SLEEP_MS);

  /* ── 絵 ── */

  const sprite = (key: string, make: () => HTMLCanvasElement) => {
    const el = cache.get(key) ?? make();
    cache.set(key, el);
    return el;
  };
  const ballSprite = (c: number, turns: number) =>
    sprite(`b${c}${turns}`, () => {
      let rows = BALL;
      for (let i = 0; i < turns; i++) rows = turn(rows);
      const base = DYE[c] ?? 0xc9d3e6;
      return bakeRows(rows, { k: NAVY, c: c < 0 ? "#ffffff" : css(mix(base, 0xffffff, 0.45)), C: css(base), D: css(mix(base, INK, 0.2)) });
    });
  function layout() {
    const r = cv.getBoundingClientRect();
    if (r.width < 40) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    S = cv.width / W;
    draw();
  }
  const blit = (img: HTMLCanvasElement, x: number, y: number) => art?.c.drawImage(img, Math.round(x * S), Math.round(y * S), Math.round(img.width * S), Math.round(img.height * S));
  const rect = (x: number, y: number, wd: number, ht: number, c: string) => {
    if (!art) return;
    art.c.fillStyle = c;
    art.c.fillRect(Math.round(x * S), Math.round(y * S), Math.max(1, Math.round(wd * S)), Math.max(1, Math.round(ht * S)));
  };
  const box = (x: number, y: number, n: number, c: string) => rect(x - n / 2, y - n / 2, n, n, c);
  const ringDots = (x: number, y: number, r: number, n: number, c: string) => {
    for (let a = 0; a < 6.28; a += (Math.PI * 2) / n) box(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.6, c);
  };
  /** ひっぱった向きと強さ（はじめの DEAD px は「やめる」＝0） */
  const pull = (p: Ptr, x: number, y: number) => {
    const n = Math.hypot(p.sx - x, p.sy - y);
    const full = Math.min(140, Math.max(84, cv.clientWidth * 0.38));
    return { ang: Math.atan2(p.sy - y, p.sx - x), pow: n < DEAD ? 0 : Math.min(1, Math.max(0.02, (n - DEAD) / (full - DEAD))) };
  };
  /** いまのねらい（指・マウスか、キー） */
  const aimNow = () => {
    if (phase !== "aim" || !ptr) return phase === "aim" ? kb : null;
    const a = pull(ptr, ptr.x, ptr.y);
    return a.pow > 0 ? a : null;
  };

  function drawAim() {
    const aim = aimNow();
    if (aim) {
      const c = aim.pow < 0.4 ? "#1f8a50" : aim.pow < 0.75 ? "#d97a10" : "#d0332a";
      const bx = Math.cos(aim.ang);
      const by = Math.sin(aim.ang);
      const back = 9 + aim.pow * 26;
      for (let d = 7; d < back; d += 3) box(w.x - bx * d, w.y - by * d, 2, "#8a93ab");
      box(w.x - bx * back, w.y - by * back, 6, NAVY);
      box(w.x - bx * back, w.y - by * back, 4, c);
      const pv = preview(w, aim.ang, aim.pow, 100);
      for (let i = 0; i < pv.length; i += 2) {
        const k = 1.6 * (1 - i / (pv.length + 6));
        box(pv[i], pv[i + 1], 2.4 + k, "#ffffff");
        box(pv[i], pv[i + 1], 1.2 + k, c);
      }
    }
    if (!ptr?.out) return;
    // 指の はじめの所と、いまの所
    const r = cv.getBoundingClientRect();
    const k = W / r.width;
    const ax = (ptr.sx - r.left) * k;
    const ay = (ptr.sy - r.top) * k;
    ringDots(ax, ay, 7, 12, "rgba(31,37,71,0.55)");
    const n = Math.hypot(ptr.x - ptr.sx, ptr.y - ptr.sy);
    for (let d = 8; d < n * k - 2; d += 4) box(ax + ((ptr.x - ptr.sx) / n) * d, ay + ((ptr.y - ptr.sy) / n) * d, 1.6, "rgba(31,37,71,0.4)");
  }
  function drawBall(c: CanvasRenderingContext2D, now: number) {
    const sink = phase === "done" && sinkAt ? Math.min(1, (now - sinkAt) / 320) : 0;
    if (phase === "splash" || sink >= 1) return;
    const z = 1 - sink * 0.6;
    const x = w.x + (hole().cup[0] - w.x) * sink;
    const y = w.y + (hole().cup[1] - w.y) * sink;
    if (!sink) rect(x - 3.5, y + 2.2, 8.5, 3, "rgba(31,37,71,0.22)");
    if (phase === "aim" && !aimNow()) ringDots(x, y, 8.5, 8, DYES[6]);
    const d = Math.round(9 * S * z);
    c.globalAlpha = 1 - sink * 0.5;
    c.drawImage(ballSprite(w.c, Math.floor(w.roll / 5) % 4), Math.round((x - 4.5 * z) * S), Math.round((y - 4.5 * z) * S), d, d);
    c.globalAlpha = 1;
  }
  /** しぶき（s なし）と、ことば */
  function drawFx(c: CanvasRenderingContext2D, now: number, font: string) {
    const calm = mqCalm.matches;
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (now - f.t) / 1000;
      if (age > (f.s ? 1.1 : 0.5)) {
        fx.splice(i, 1);
        continue;
      }
      for (let k = 0; k < (calm ? 0 : f.n); k++) {
        const a = (k / f.n) * Math.PI * 2 + f.x;
        const r = (0.4 + ((k * 7) % 5) / 8) * f.big * (1 - (1 - age * 2) ** 2);
        box(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, 2.4 * (1 - age * 1.6), f.c);
      }
      if (!f.s) continue;
      const px = Math.round(Math.max(18, 11 * (S / dpr)) * dpr);
      Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: px * 0.34, strokeStyle: "#ffffff", fillStyle: f.c });
      const half = c.measureText(f.s).width / 2 + 4;
      const X = Math.min(cv.width - half, Math.max(half, f.x * S));
      const Y = Math.max(px, (f.y - 12 - (calm ? 0 : age * 10)) * S);
      c.globalAlpha = age < 0.8 ? 1 : 1 - (age - 0.8) / 0.3;
      c.strokeText(f.s, X, Y);
      c.fillText(f.s, X, Y);
      c.globalAlpha = 1;
    }
  }
  function draw(now = clock()) {
    if (!art || S < 0.2) return;
    const { c, bg, tr, mill } = art;
    const h = hole();
    const id = `${ui.hole}${mqDark.matches}`;
    if (baked !== id) {
      baked = id;
      cache.clear();
      bg.putImageData(new ImageData(paintHole(h, ui.hole + 1, mqDark.matches), W, H), 0, 0);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.globalAlpha = 1;
    c.drawImage(bg.canvas, 0, 0, cv.width, cv.height);
    c.globalAlpha = 0.55;
    c.drawImage(tr.canvas, 0, 0, cv.width, cv.height);
    c.globalAlpha = 1;
    for (const s of w.solids) {
      const b = s.b;
      if (!b?.move) continue;
      rect(s.x - s.hw + 2, s.y - s.hh + 3, b.w, b.h, "rgba(31,37,71,0.2)");
      blit(sprite(`k${b.x}`, () => bakeBlock(b)), s.x - s.hw, s.y - s.hh);
    }
    drawAim();
    drawBall(c, now);
    for (const m of h.mills ?? []) {
      paintMill(mill, m, m.om * w.tick * DT);
      blit(mill.canvas, m.x - mill.canvas.width / 2, m.y - mill.canvas.width / 2);
    }
    // 旗（玉が近いと、少し上げる）
    const [px, py] = h.cup;
    const up = Math.hypot(w.x - px, w.y - py) < 24 ? 8 : 0;
    const fc = DYES[h.flag] ?? DYES[Math.floor(w.tick / 90) % 8];
    rect(px - 0.5, py - 26 - up, 1, 26, NAVY);
    blit(sprite(`f${fc}`, () => bakeRows(FLAG, { k: NAVY, c: fc })), px - 0.5, py - 27 - up);
    drawFx(c, now, art.font);
  }

  /* ── 時間 ── */

  const stopped = () => document.hidden || !seen || held || !art;
  const going = () => phase === "roll" || phase === "splash" || (phase === "aim" && moving(hole()) && clock() < awake);
  const busy = () => going() || fx.length > 0 || (phase === "done" && clock() - sinkAt < 400);
  function kick() {
    if (raf || stopped()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (stopped()) return;
    acc += Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    for (; acc >= DT; acc -= DT) tick();
    draw(now);
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }
  function tick() {
    step(w);
    if (phase === "roll") {
      if (w.roll - lastRoll >= 1.2) mark();
      for (const e of w.ev.splice(0)) happen(e);
    } else if (phase === "splash" && (wait -= DT) <= 0) backToSpot();
  }
  /** ころがったあとに、点を 1 つ */
  function mark() {
    lastRoll = w.roll;
    let l = lines[lines.length - 1];
    if (!l || l.c !== w.c) lines.push((l = { c: w.c, pts: l ? l.pts.slice(-2) : [] }));
    l.pts.push(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10);
    if (!art) return;
    art.tr.fillStyle = lineColor(w.c);
    art.tr.fillRect(Math.round(w.x - 1.5), Math.round(w.y - 1.5), 3, 3);
  }
  const bits = (x: number, y: number, c: string, n = 8, big = 12, s?: string) => fx.push({ t: clock(), x, y, c, n, big, s });
  const pop = (x: number, y: number, s: string) => bits(x, y, NAVY, 0, 0, s);

  function happen(e: Ev) {
    if (e.k === "hit") {
      const v = Math.min(1, e.v / 200);
      if (e.v > 22) ring(e.on === "pencil" ? "pluck" : "pop", 0.12 + v * 0.4, [w.c === 0 ? 14 : e.on === "pencil" ? 12 : e.on === "eraser" ? -2 : 3]);
      if (e.v > 60) bits(e.x, e.y, w.c === 0 ? DYES[0] : "#a3abc2", 5, 8);
    } else if (e.k === "paint") {
      ring("chip", 0.4, [SCALE[e.c]]);
      bits(e.x, e.y, DYES[e.c], 9, 14);
      const s = PAINT_SAY[e.c];
      if (s && e.c !== 6) pop(e.x, e.y, s[0]);
      if (s) sync({ face: "n", text: s[1] });
    } else if (e.k === "warp") {
      ring("chip", 0.35, [0, 7, 12, 19], 0.05);
      bits(e.x, e.y, DYES[6]);
      bits(e.tx, e.ty, DYES[6], 12, 18);
      pop(e.tx, e.ty, "ワープ！");
      lines.push({ c: 6, pts: [] });
      mark();
    } else if (e.k === "lip") {
      ring("pluck", 0.3, [2, -1], 0.08);
      pop(e.x, e.y, "おしい！");
    } else if (e.k === "water") {
      phase = "splash";
      wait = 0.8;
      bits(e.x, e.y, DYES[5], 14, 20);
      pop(e.x, e.y, "ドボン！");
      ring("swish", 0.4, [0]);
      ring("pop", 0.4, [-12, -8], 0.1);
      sync({ n: Math.min(MAX_STROKES, ui.n + 1), face: "sad", text: "ドボン！ 1\u00a0打 ふえて、もとの所から" });
      hooks.say(`池に おちました。${nb(1, "打")} ふえて、${nb(ui.n, "打")}。もとの所から。`);
    } else if (e.k === "cup") {
      mark();
      sinkAt = clock();
      bits(e.x, e.y, DYES[hole().flag] ?? DYES[1], 12, 22);
      ring("pop", 0.4, [0]);
      ring("bell", 0.4, ui.n === 1 ? [12, 16, 19, 24] : [12], 0.11, 0.12);
      finish(false);
    } else rested();
  }
  /** 池に落ちた：もとの所へ（もとの所が紫の上なら、そこから出るまで ワープしない） */
  function backToSpot() {
    const at = paintAt(hole(), spot.x, spot.y);
    Object.assign(w, spot, { wet: at, lock: at });
    lines.push({ c: w.c, pts: [] });
    phase = "aim";
    wake();
    if (ui.n >= MAX_STROKES) finish(true);
    else if (kb) keyAim();
  }
  function rested() {
    phase = "aim";
    wake();
    if (ui.n >= MAX_STROKES) return finish(true);
    const [cx, cy] = hole().cup;
    const d = Math.hypot(cx - w.x, cy - w.y);
    sync({ face: d < 26 ? "happy" : "n", text: d < 26 ? "あと ちょっと！" : d < 64 ? "いい ところに きたね" : hole().tip });
    const dir = DIRS[(Math.round(Math.atan2(cy - w.y, cx - w.x) / (Math.PI / 4)) + 8) % 8];
    hooks.say(`${nb(ui.n, "打")}。カップは ${dir}、玉 ${nb(Math.max(1, Math.round(d / (R * 2))), "こ")}分 先。`);
    if (kb) keyAim();
  }

  /* ── ホール・まわる ── */

  function payNow() {
    window.clearTimeout(payT);
    const o = owe;
    owe = null;
    if (!o) return;
    track("golf");
    if (o.ace) unlock("golf");
    if (o.coin) addCoins(ACE_COINS);
  }
  /** カップに入った（limit は 8 打で おしまい）。記録はすぐ、札は少しあと、おねがい・ひみつは札のあと */
  function finish(limit: boolean) {
    phase = "done";
    const { hole: i, n } = ui;
    const par = hole().par;
    const ace = !limit && n === 1;
    const rec = getRec();
    const prev = rec.best[i];
    const better = prev === 0 || n < prev;
    const day = todayKey();
    const got = rec.aceDay === day ? rec.aceCoins : 0;
    const coin = ace && got < ACE_TIMES;
    saveRec({ ...rec, best: rec.best.map((b, k) => (k === i && better ? n : b)), aces: rec.aces + (ace ? 1 : 0), ...(coin ? { aceDay: day, aceCoins: got + 1 } : {}) });
    keepLines();
    round = round && round.map((s, k) => (k === i ? n : s));
    sync({ round });
    owe = { ace, coin };
    hooks.gauge(null);
    const r: HoleEnd = { k: "hole", i, n, limit, better: better && prev > 0, coin, lines, sum: (round ?? []).reduce((s, x, k) => s + (x ? x - HOLES[k].par : 0), 0) };
    panelT = window.setTimeout(() => {
      armAt = clock() + ARM_MS;
      sync({ view: r, face: limit ? "sad" : ace ? "wow" : n <= par ? "happy" : "n", text: limit ? "つぎへ いこう！" : ace ? "すごーい！ ホールインワン！" : n <= par ? "ナイスショット！" : "カップに 入ったね" });
      hooks.say(limit ? `${nb(MAX_STROKES, "打")}に なったので、つぎへ いこう。` : `カップイン！ ${scoreName(n, par)} ${nb(n, "打")}。パーは ${nb(par, "打")}。${coin ? `夢中コイン ${nb(ACE_COINS, "まい")}。` : ""}`);
    }, PANEL_MS);
    payT = window.setTimeout(payNow, PAY_MS);
    kick();
  }
  /** ころがったあとの線を、9 ホールの絵に とっておく */
  function keepLines() {
    const l = lines;
    all = all.map((x, k) => (k === ui.hole ? l : x));
  }
  /** ホール i を はじめから */
  function go(i: number, quiet = false) {
    payNow();
    window.clearTimeout(panelT);
    const h = HOLES[i];
    w = newWorld(h, i === ui.hole ? w.tick : 0);
    phase = "aim";
    sinkAt = lastRoll = fx.length = 0;
    ptr = null;
    held = false;
    lines = [];
    wake();
    art?.tr.clearRect(0, 0, W, H);
    hooks.gauge(null);
    sync({ hole: i, n: 0, view: null, face: "n", text: h.tip, held });
    if (!quiet) hooks.say(`${nb(i + 1, "ホール")}「${h.name}」。パー ${nb(h.par, "打")}。${h.tip}`);
    if (kb) keyAim();
    draw();
    kick();
  }
  function total(done: readonly number[]) {
    const t = done.reduce((s, x) => s + x, 0);
    const rec = getRec();
    const better = rec.round === null || t < rec.round;
    if (better) saveRec({ ...rec, round: t });
    armAt = clock() + ARM_MS;
    round = null;
    sync({ round, view: { k: "total", total: t, prev: rec.round, better, all }, face: t <= PAR ? "wow" : "happy", text: "9\u00a0ホール、おつかれさま！" });
    hooks.say(`${nb(9, "ホール")}が おわりました。合計 ${nb(t, "打")}。パーの ${nb(PAR, "打")}と くらべて ${diffText(t - PAR)}。${titleOf(t - PAR)}。${better && rec.round !== null ? "ベスト更新です。" : ""}`);
    ring("box", 0.4, [0, 4, 7, 12, 16], 0.12);
  }
  function next() {
    if (clock() < armAt) return;
    if (round && ui.hole === HOLES.length - 1) total(round);
    else go((ui.hole + 1) % HOLES.length);
  }
  function fire(ang: number, pow: number) {
    spot = { x: w.x, y: w.y, c: w.c };
    shoot(w, ang, pow);
    phase = "roll";
    acc = 0;
    mark();
    wake();
    sync({ n: ui.n + 1, fresh: false });
    hooks.gauge(null);
    hooks.say(`${nb(ui.n, "打め")}。`);
    ring("pop", 0.18 + pow * 0.4, [-5 + Math.round(pow * 9)]);
    kick();
  }

  /* ── とめる・指・マウス・キー ── */

  function cancel() {
    if (!ptr) return;
    ptr = null;
    hooks.gauge(null);
    draw();
  }
  /** とめる（Esc・演出）。動いているときだけ。つぎに押すと つづき */
  function hold() {
    cancel();
    if (held || !going()) return;
    held = true;
    sync({ held });
  }
  function release() {
    if (!held) return false;
    held = false;
    sync({ held });
    wake();
    kick();
    return true;
  }
  /** キーのねらい（カップのほうへ）・しまう */
  function keyAim() {
    const [cx, cy] = hole().cup;
    kb = { ang: Math.atan2(cy - w.y, cx - w.x), pow: kb?.pow ?? 0.45 };
    hooks.gauge(phase === "aim" ? kb.pow : null);
    draw();
  }
  function noKeys() {
    if (!kb) return;
    kb = null;
    hooks.gauge(null);
    draw();
  }
  function sayAim() {
    window.clearTimeout(sayT);
    sayT = window.setTimeout(() => {
      if (!kb || phase !== "aim") return;
      const [cx, cy] = hole().cup;
      const d = (((Math.round(((kb.ang - Math.atan2(cy - w.y, cx - w.x)) * 180) / Math.PI) % 360) + 540) % 360) - 180;
      hooks.say(`ねらいは カップ${d === 0 ? "の ほう" : `より ${d > 0 ? "右" : "左"}へ ${nb(Math.abs(d), "度")}`}、強さ ${Math.round(kb.pow * 100)}。`);
    }, 350);
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? cancel() : kick());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", payNow);
  window.addEventListener("blur", cancel);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    /** 章が近づいた：はじめて canvas を用意して、1 まい描く */
    near() {
      if (art || gone) return;
      const [c, bg, tr, mill] = [cv, blank(W, H), blank(W, H), blank(92, 92)].map((el) => el.getContext("2d"));
      if (!c || !bg || !tr || !mill) return;
      art = { c, bg, tr, mill, font: getComputedStyle(cv).fontFamily || "sans-serif" };
      ro?.observe(cv);
      layout();
      document.fonts?.load(`16px ${art.font}`, "ボヨンはやいしばふつるワープおドボ！").catch(() => {});
    },
    visible(v: boolean) {
      seen = v;
      (v ? kick : cancel)();
    },
    down(id: number, x: number, y: number) {
      if (release() || phase !== "aim" || ptr || ui.view) return false;
      wake();
      noKeys();
      ptr = { id, sx: x, sy: y, x, y, out: false, log: [] };
      draw();
      kick();
      return true;
    },
    move(id: number, x: number, y: number) {
      if (phase !== "aim" || held) return;
      // 動く物のあるホールは、さわっているあいだ 動かしておく
      wake();
      if (moving(hole())) kick();
      if (ptr?.id !== id) return;
      ptr.x = x;
      ptr.y = y;
      ptr.log = [...ptr.log.slice(-5), [clock(), x, y]];
      const { pow } = pull(ptr, x, y);
      ptr.out ||= pow > 0;
      hooks.gauge(ptr.out ? pow : null);
      if (!raf) draw();
    },
    up(id: number) {
      if (ptr?.id !== id) return;
      const p = ptr;
      const t = clock() - LIFT_MS;
      let a = pull(p, p.x, p.y);
      // はなすときの 小さな ぶれは見ない（ほんの少し前のねらいで うつ）
      const was = p.log.findLast((q) => q[0] <= t);
      if (a.pow > 0 && was && Math.hypot(was[1] - p.x, was[2] - p.y) < LIFT_PX) a = pull(p, was[1], was[2]);
      ptr = null;
      if (a.pow > 0 && phase === "aim") return fire(a.ang, a.pow);
      hooks.gauge(null);
      if (p.out) hooks.say("うつのを やめました。");
      draw();
    },
    cancel: (id: number) => ptr?.id === id && cancel(),
    /** コースをキーボードで選んだ・はなれた */
    keys(show: boolean) {
      if (!show) noKeys();
      else if (!kb && !ui.view) keyAim();
    },
    key(k: "l" | "r" | "u" | "d" | "go", fine: boolean) {
      if (release()) return;
      wake();
      if (ui.view) return k === "go" && ui.view.k === "hole" ? next() : undefined;
      if (phase !== "aim") return;
      if (!kb) keyAim();
      else if (k === "go") return fire(kb.ang, kb.pow);
      else {
        if (k === "l" || k === "r") kb.ang += (((k === "l" ? -1 : 1) * (fine ? 1 : 3)) / 180) * Math.PI;
        else kb.pow = Math.min(1, Math.max(0.02, kb.pow + (k === "u" ? 1 : -1) * (fine ? 0.01 : 0.04)));
        hooks.gauge(kb.pow);
        draw();
      }
      kick();
      sayAim();
    },
    /** Esc：ねらいを やめる → 動きを とめる → まわるのを やめるか きく */
    escape() {
      if (ptr) return cancel();
      if (ui.view) return ui.view.k === "quit" ? sync({ view: null }) : undefined;
      if (round && phase === "aim") sync({ view: { k: "quit" } });
      else hold();
    },
    hold,
    go,
    next,
    again: () => clock() >= armAt && go(ui.hole),
    restart: () => go(ui.hole),
    /** とばす（まわっているときは 8 打） */
    skip() {
      armAt = 0;
      const i = ui.hole;
      if (round && phase !== "done") {
        keepLines();
        round = round.map((s, k) => (k === i ? MAX_STROKES : s));
        sync({ round });
      }
      next();
    },
    startRound() {
      if (ui.view && clock() < armAt) return;
      round = HOLES.map(() => 0);
      all = HOLES.map(() => []);
      sync({ round, fresh: false });
      go(0);
    },
    ask: (open: boolean) => sync({ view: open ? { k: "quit" } : null }),
    quit() {
      round = null;
      sync({ round });
      go(ui.hole, true);
      hooks.say("まわるのを やめました。");
    },
    close: () => clock() >= armAt && go(0, true),
    destroy() {
      payNow();
      gone = true;
      art = null;
      window.clearTimeout(panelT);
      window.clearTimeout(sayT);
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", payNow);
      window.removeEventListener("blur", cancel);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: process.env.NODE_ENV === "production" ? null : {
      peek: () => ({ phase, hole: ui.hole + 1, n: ui.n, view: ui.view?.k ?? null, x: w.x, y: w.y, c: w.c, tick: w.tick, roll: w.roll, raf: raf > 0, held, seen, ready: !!art, S, round, aim: aimNow(), lines: lines.map((l) => [l.c, l.pts.length / 2]), text: ui.text }),
      shoot: (d: number, p: number) => phase === "aim" && fire((d * Math.PI) / 180, p),
      go: (i: number) => go(i - 1),
      step: (sec: number) => Array.from({ length: Math.round(sec / DT) }, tick) && draw(),
      put: (x: number, y: number) => Object.assign(w, { x, y }) && draw(),
      tick: (t: number) => Object.assign(w, { tick: t }) && draw(),
    },
  };
}

/* ───── 画面 ───── */

const LEGEND = [[0, "よく はねる"], [2, "スピードアップ"], [3, "しばふ（おそい）"], [4, "つるつる"], [6, "ワープ"], [5, "池（+1\u00a0打）"], [7, "色だけ"]] as const;
const KEYS: Record<string, "l" | "r" | "u" | "d" | "go" | undefined> = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d", " ": "go", Spacebar: "go", Enter: "go" };
const vars = (c: number, d = c) => ({ "--c": DYES[c] ?? "#ffffff", "--d": DYES[d] ?? "#ffffff" }) as CSSProperties;

export function SecretGolf() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const talkRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    const talk = talkRef.current;
    if (!cv || !stage || !talk) return;
    const g = createGame(cv, {
      ui: setUi,
      say: setSaid,
      gauge(p) {
        talk.classList.toggle("is-aim", p !== null);
        talk.classList.toggle("is-zero", p === 0);
        if (p === null) return;
        talk.style.setProperty("--p", String(p));
        const b = talk.querySelector("b");
        if (b) b.textContent = p > 0 ? String(Math.round(p * 100)) : "はなすと やめる";
      },
    });
    gameRef.current = g;
    const off = on((e) => e.type === "play" && g.hold());
    // 章が近づいたら（手があいたときに）描く・見えなくなったら止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : setTimeout(g.near, 60));
    const see = (f: (v: boolean) => void, rootMargin: string) => {
      if (typeof IntersectionObserver === "undefined") return void f(true);
      const io = new IntersectionObserver((es) => f(es[es.length - 1].isIntersecting), { rootMargin });
      io.observe(stage);
      return () => io.disconnect();
    };
    const eyes = [see(soon, "500px 0px"), see(g.visible, "0px")];
    const wnd = window as unknown as Record<string, unknown>;
    if (process.env.NODE_ENV !== "production") wnd.__muchuGolf = { ...g.dev, round: g.startRound, next: g.next };
    return () => {
      off();
      for (const close of eyes) close?.();
      if (process.env.NODE_ENV !== "production") delete wnd.__muchuGolf;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  /** ボタンを押した：そのあと、コースを ぜんぶ見えるように（スマホは下のタブの上まで）。キーで押したときは、コースを選ぶ */
  const act: Act = (e, f) => {
    const g = gameRef.current;
    const b = boxRef.current;
    if (!g || !b) return;
    primeAudio();
    g.near();
    f(g);
    if (e.detail === 0) stageRef.current?.focus({ preventScroll: true });
    const r = b.getBoundingClientRect();
    if (r.top < 56 || r.bottom > window.innerHeight - (window.innerWidth < 1024 ? 57 : 0)) b.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    const el = e.currentTarget;
    if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    g.near();
    if (!g.down(e.pointerId, e.clientX, e.clientY)) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    // スマホは、指をはなしたときにしか音の用意ができない
    if (!audioReady()) primeAudio();
    gameRef.current?.up(e.pointerId);
  };
  const lost = (e: ReactPointerEvent<HTMLDivElement>) => gameRef.current?.cancel(e.pointerId);
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    const k = KEYS[e.key] ?? (e.code === "KeyR" ? "again" : e.key === "Escape" ? "esc" : null);
    if (!g || !k || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    g.near();
    if (!audioReady()) primeAudio();
    if (k === "esc") g.escape();
    else if (k === "again") return e.repeat || ui.view ? undefined : g.restart();
    else if (k !== "go" || !e.repeat) g.key(k, e.shiftKey);
  };
  const focus = (e: ReactFocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.matches(":focus-visible")) gameRef.current?.keys(true);
  };

  const h = HOLES[ui.hole];
  const v = ui.view;

  return (
    <section className="hm-sec hs-pg" aria-labelledby="hs-pg-h">
      <div className="hm-wrap">
        <h2 id="hs-pg-h" className="hm-h2 px-title">紙だま<wbr />ゴルフ</h2>
        <p className="hm-lead">
          <span className="keep">紙の玉を ひっぱって、</span>
          <span className="keep">はなすと ころがるよ。</span>
          <span className="keep">カップに 入れよう。</span>
        </p>

        <div className="hs-pg-game">
          <div ref={boxRef} className="hs-pg-box">
            <div className="hs-pg-hud">
              <p className="hs-pg-name"><b style={vars(h.flag)}>{ui.hole + 1}</b><span>{h.name}</span></p>
              <p className="hs-pg-par">{`パー\u00a0${h.par}`}</p>
              <p className="hs-pg-n"><b>{ui.n}</b>{"\u00a0打"}</p>
            </div>
            <div ref={talkRef} className="hs-pg-talk">
              <span className="hs-pg-shiro"><Pixels rows={FACES[ui.face]} size={34} /></span>
              <p className="hs-pg-say">{ui.text}</p>
              <p className="hs-pg-gauge" aria-hidden="true"><span>ちから</span><i /><b /></p>
            </div>
            <div
              ref={stageRef} className="hs-pg-stage" tabIndex={0} role="application" aria-label={`紙だまゴルフの コース。${nb(ui.hole + 1, "ホール")}「${h.name}」`} aria-describedby="hs-pg-keys"
              onPointerDown={down} onPointerMove={(e) => gameRef.current?.move(e.pointerId, e.clientX, e.clientY)} onPointerUp={up} onPointerCancel={lost} onLostPointerCapture={lost}
              onKeyDown={key} onFocus={focus} onBlur={() => gameRef.current?.keys(false)} onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={1} height={1} aria-hidden="true" />
              {ui.fresh && !v && rec.best.every((b) => b === 0) && <span className="hs-pg-hint" aria-hidden="true"><Pixels rows={HAND} size={36} /></span>}
              {ui.held && <span className="hs-pg-held">おすと つづき</span>}
            </div>
            <div className="hs-pg-btns" inert={!!v}>
              <button type="button" onClick={(e) => act(e, (g) => g.restart())}>やりなおす</button>
              <button type="button" onClick={(e) => act(e, (g) => g.skip())}>とばす</button>
            </div>
            {v && (
              <div className="hs-pg-panel">
                {v.k === "hole" && <HolePanel r={v} face={ui.face} inRound={!!ui.round} act={act} />}
                {v.k === "total" && <TotalPanel t={v} act={act} />}
                {v.k === "quit" && <Panel title="まわるのを やめる？" act={act} yes={["つづける", (g) => g.ask(false)]} no={["やめる", (g) => g.quit()]} />}
              </div>
            )}
          </div>

          <div className="hs-pg-side">
            <div className="hs-pg-card" role="group" aria-label={ui.round ? "いまの スコア" : "ホールを えらぶ"}>
              {HOLES.map((x, i) => {
                const s = ui.round ? ui.round[i] : rec.best[i];
                const label = `${nb(i + 1, "ホール")}「${x.name}」、パー\u00a0${x.par}、${s ? `${ui.round ? "" : "ベスト "}${nb(s, "打")}` : "未プレイ"}`;
                return (
                  <button key={x.name} type="button" style={vars(x.flag)} aria-pressed={i === ui.hole} aria-label={label} disabled={!!ui.round} onClick={(e) => act(e, (g) => g.go(i))}>
                    <b>{i + 1}</b>
                    <small>{s ? `${s === 1 ? "★" : ""}${nb(s, "打")}` : ui.round ? "−" : `パー\u00a0${x.par}`}</small>
                  </button>
                );
              })}
            </div>
            <button type="button" className={`hm-btn hs-pg-round${ui.round ? "" : " hm-btn--main"}`} onClick={(e) => act(e, (g) => (ui.round ? g.ask(true) : g.startRound()))}>
              {ui.round ? "まわるのを やめる" : "9\u00a0ホール まわる"}
            </button>
            <p className="hs-pg-rec">
              <span className="keep">{rec.round === null ? "9\u00a0ホールの ベスト：未プレイ" : `9\u00a0ホールの ベスト ${nb(rec.round, "打")}（${diffText(rec.round - PAR)}）`}</span>
              <span className="keep">{`ホールインワン ${nb(rec.aces, "回")}`}</span>
            </p>
            <ul className="hs-pg-legend" aria-label="えのぐの ひみつ">
              {LEGEND.map(([c, t]) => <li key={c} style={vars(c, c === 7 ? 1 : c)}>{t}</li>)}
            </ul>
            <SoundSwitch />
            <p id="hs-pg-keys" className="hs-pg-keys">
              {["キーボードでも あそべます", "（コースを 選んで、", "←→ で 向き、", "↑↓ で 強さ、", "スペースで うつ。", "R で やりなおす、", "Esc で とめる）"].map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}

type Act = (e: { detail: number }, f: (g: Game) => unknown) => void;
type Btn = readonly [string, (g: Game) => unknown];
/** 札（題・中身・ボタン） */
function Panel({ title, k = "", act, yes, no, children }: { title: string; k?: string; act: Act; yes: Btn; no?: Btn; children?: ReactNode }) {
  return (
    <div className={`hs-pg-res ${k}`} role="group" aria-label={title}>
      <p className="hs-pg-res-t px-title">{title}</p>
      {children}
      <div className="hs-pg-go">
        <button type="button" className="hm-btn hm-btn--main" onClick={(e) => act(e, yes[1])}>{yes[0]}</button>
        {no && <button type="button" className="hm-btn" onClick={(e) => act(e, no[1])}>{no[0]}</button>}
      </div>
    </div>
  );
}

/** 1 ホールの けっか */
function HolePanel({ r, face, inRound, act }: { r: HoleEnd; face: Face; inRound: boolean; act: Act }) {
  const par = HOLES[r.i].par;
  const next = r.i < HOLES.length - 1 ? "つぎの ホール" : inRound ? "けっかを 見る" : "はじめの ホール";
  return (
    <Panel title={r.limit ? "つぎへ いこう" : scoreName(r.n, par)} act={act} yes={[next, (g) => g.next()]} no={inRound ? undefined : ["もう一回", (g) => g.again()]}>
      <div className="hs-pg-res-in">
        <canvas className="hs-pg-pic" width={W} height={H} ref={(el) => drawPic(el, [r.lines], r.i)} role="img" aria-label="ころがったあとの絵" />
        <div>
          <span className="hs-pg-shiro"><Pixels rows={FACES[face]} size={50} /></span>
          <p className="hs-pg-big"><b>{r.n}</b>{"\u00a0打"}</p>
          <p className="hs-pg-sub">{r.limit ? `${nb(MAX_STROKES, "打")}まで` : scoreSub(r.n, par)}</p>
          {r.better && <p className="hs-pg-tag">ベスト更新！</p>}
          {r.coin && <p className="hs-pg-tag is-gold">{`コイン +${ACE_COINS}`}</p>}
          {inRound && <p className="hs-pg-sub">{`ここまで ${diffText(r.sum)}`}</p>}
        </div>
      </div>
      {!r.limit && r.n === 1 && (
        <span className="hs-pg-conf" aria-hidden="true">
          {[...DYES, ...DYES].map((c, i) => <i key={i} style={{ background: c, left: `${3 + i * 6}%`, animationDelay: `${((i * 7) % 5) / 10}s` }} />)}
        </span>
      )}
    </Panel>
  );
}

/** 9 ホールの けっか */
function TotalPanel({ t, act }: { t: Total; act: Act }) {
  const d = t.total - PAR;
  return (
    <Panel title={titleOf(d)} k="is-total" act={act} yes={["もう一回 まわる", (g) => g.startRound()]} no={["とじる", (g) => g.close()]}>
      <div className="hs-pg-res-in">
        <canvas className="hs-pg-pic" width={186} height={246} ref={(el) => drawPic(el, t.all)} role="img" aria-label={"9\u00a0ホールで ころがったあとの絵"} />
        <div>
          <p className="hs-pg-big"><b>{t.total}</b>{"\u00a0打"}</p>
          <p className="hs-pg-sub">{`パー ${nb(PAR, "打")}（${diffText(d)}）`}</p>
          {t.better ? <p className="hs-pg-tag">{t.prev === null ? "はじめての記録" : "ベスト更新！"}</p> : <p className="hs-pg-sub">{`ベスト ${nb(t.prev ?? 0, "打")}`}</p>}
          <p className="hs-pg-cap"><span className="keep">同じ白から、</span><span className="keep">それぞれの色へ。</span></p>
        </div>
      </div>
    </Panel>
  );
}
