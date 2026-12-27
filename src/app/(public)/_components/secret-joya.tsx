"use client";

/*
 * じょやの かね（ひみつのホーム）。v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）
 * 雪の 夜の 小さな 山の お寺。おしたまま 木を ひいて、わが ひかったら はなす →「ゴーーン！」。もやもやが あかりの 色に そまって、星に なる。
 * はんていと 絵は secret-joya-engine.ts・ことばは -data.ts・音は -voice.ts
 * - ひく：絵の 上か 大きな ボタンを おしたまま（キーは スペース・Enter）。ちょんと おすと しろが じぶんで ゆっくり ひいて、もう いちど おすと はなす（ながく おせない 人も あそべる）
 * - はやい →「コン…」（もやもやが すこし 小さく。3 回で 色に なる）・ちょうど →「ゴーーン！」・おそい → しろが すべって しりもち「ぽこっ」（かねは 鳴らないので 数えない）
 * - よい かね 7 回までは、1 回ずつ べつの できごと（ふくろう・やねの 雪・ねこ・まちの あかり・ながれ星・ゆきうさぎ・お月さま）。8 こ めで さいごの オーロラ
 * - まわりの わくの 108 この あかりは、この 端末で ついた 数（鳴った かねだけ）。ちょうど 108 回めに、あかりが とんで しろの 星座に なる（そのあとは 小さい 星座が ずっと 空に ある）
 * - 日づけ（todayKey）：12/31 は 星と まどが 多い・1/1〜1/7 は 日の出の 空
 * - ごほうび（けっかが 画面に 出て 0.8 秒あと。それより 早く ページを はなれた・タブを かえた・章が かくれたら その とき）：
 *   はじめて 鳴らした → きょうの おねがい track("joya")（この ページで 1 回）・あかり 8 こ → ひみつ unlock("joya")・108 回め → ひみつ unlock("hyakuhachi")
 *   夢中コインは はじめての あかり 8 こ（1 まい）と はじめての 108 回（3 まい）だけ（paid に 書いて、2 回めは 出さない）
 * - 記録は その端末だけ（localStorage の muchu-joya。{ v: 1, n: ついた 数, clears: あかり 8 この 数, paid: コインを わたした もの }）
 * - コマを 回すのは、見えて いて うごきが ある あいだだけ（さわらなければ 25 秒で 止まる）。はじめは 絵も 作らない。ほかの タブ・白紙の 演出・章が かくれたら、ひくのを やめて 音も 止める
 * - 確かめる用（手元の 画面だけ）：window.__muchuJoya（state()・press()・auto()・release()・hit(けっか)・set({ n, lit, clears })・step(秒)・freeze(止める)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { clamp01, easeInOut, easeOut, hash, lerp, SCALE, smooth } from "./opening/util";
import { BUNNY, CAT, CAT_UP, EXTRA, HAND, LINES, MILES, OWL, OWL_UP, STAR, TIPS, WORDS } from "./secret-joya-data";
import { ALL, aura, belfry, bell, BELL, bulb, cloud, dot, FIGURE, grid, H, HEX, judge, lamp, LAMPS, LIGHTS, LOG, log, mix, modeOf, MOON, NAVY, planOf, power, scene, seat, SHADOW, shiro, stamp, SUN, W, type Grid, type Hit, type Mode, type Plan } from "./secret-joya-engine";
import { createVoice, type Voice } from "./secret-joya-voice";
import type { SecretId } from "./secret-found";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-joya.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const COLOR = ["赤い", "オレンジの", "黄色い", "みどりの", "水色の", "青い", "むらさきの", "ピンクの"] as const;
/** あかりの 色の うすい もの（光・わ・字に） */
const PALE = HEX.map((c) => mix(c, "#ffffff", 0.32));
const MILK = HEX.map((c) => mix(c, "#ffffff", 0.55));
type Word = readonly [string, string?];
const wordOf = (w: Word) => (w[1] ? `${w[0]} ${w[1]}` : w[0]);

/* ───── その端末だけの記録（localStorage の muchu-joya） ───── */

const KEY = "muchu-joya";
const PAID = ["joya", "hyaku"] as const;
type Paid = (typeof PAID)[number];
type Rec = { v: 1; n: number; clears: number; paid: readonly Paid[] };
const NO_REC: Rec = { v: 1, n: 0, clears: 0, paid: [] };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? Math.min(v, 99_999) : 0);
    const paid = Array.isArray(o.paid) ? (o.paid as unknown[]) : [];
    return { v: 1, n: num(o.n), clears: num(o.clears), paid: PAID.filter((p) => paid.includes(p)) };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function writeRec(r: Rec) {
  recNow = r;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは数が見える */
  }
  for (const f of recSubs) f();
}
/** 書きかえる（ほかの タブで ふえた ぶんも 先に 読んで、多い ほうに あわせる） */
function changeRec(f: (r: Rec) => Partial<Rec>) {
  const [a, b] = [readRec(), getRec()];
  const r: Rec = { v: 1, n: Math.max(a.n, b.n), clears: Math.max(a.clears, b.clears), paid: PAID.filter((p) => a.paid.includes(p) || b.paid.includes(p)) };
  writeRec({ ...r, ...f(r) });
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
/** この ページで もう 鳴らしたか（きょうの おねがいは 1 回だけ） */
let tracked = false;

/* ───── 遊び（canvas） ───── */

/** ready 待っている・pull ひいている・now「いま！」・show さいごの けしき・done おわり */
type Step = "ready" | "pull" | "now" | "show" | "done";
/** wait：「いま！」までの 秒（ボタンの たまる 早さ） */
type Ui = { step: Step; auto: boolean; wait: number; lit: number; words: readonly string[] };
const UI0: Ui = { step: "ready", auto: false, wait: 1, lit: 0, words: [] };
type Hooks = { ui(p: Partial<Ui>): void; say(s: string): void; show(): void };
type Art = { c: CanvasRenderingContext2D; lo: HTMLCanvasElement; l: CanvasRenderingContext2D; back: HTMLCanvasElement; front: HTMLCanvasElement; frame: HTMLCanvasElement; spr: Map<string, HTMLCanvasElement>; font: string };
type Bit = { x: number; y: number; vx: number; vy: number; g: number; t: number; life: number; d: number; c: string };
type Pop = { s: string; x: number; y: number; size: number; c: string; t: number; life: number };
/** もやもや（k 大きさ・at 出た 時・fly 色に なって とびだした 時（-1 は 灰色）・c 色） */
type Moya = { w: Word; k: number; at: number; fly: number; c: number };
type Game = ReturnType<typeof createGame>;
/** 1 コマの 秒・8 こ めの あと さいごの けしきまで・木と かねの すきま（マス）・まわりの わの はんけい */
const [DT, SHOW_AFTER, GAP, RING] = [1 / 120, 1.25, 4, 31];
const ACTS = ["owl", "roof", "cat", "town", "comet", "bunny", "moon"] as const;
type Act = (typeof ACTS)[number];
const CHARS = `ゴーンコ…！？ぽこっいまホニャぴったり回め星座できたぜんぶ色になしろの${[...WORDS.flat(), ...Object.values(LINES).flat(), ...Object.values(MILES), ...EXTRA].join("")}`;
const PAL: Readonly<Record<string, string>> = { k: NAVY, w: "#ffffff", l: "#c3d0ea", o: "#f39a2b", d: "#4a4a63", h: "#f7b9c8", b: "#6b4a3a", t: "#a87a55", y: "#f7c23a", g: "#5fbe85", G: "#2f8f57", r: "#e2453c" };
const alter = (rows: readonly string[], up: Readonly<Record<number, string>>) => rows.map((r, y) => up[y] ?? r);
/** そまった 星の 場所・あかりの 場所・小さい しろの 星座の 場所 */
const starXY = (i: number): readonly [number, number] => [51 + i * 14, 12 + ((i - 3.5) / 3.5) ** 2 * 7];
const lampX = (i: number) => 17 + i * 18;
const seizaXY = (i: number): readonly [number, number] => [54 + FIGURE[i][0], 39 + FIGURE[i][1] * 0.92];

/** マス目 → canvas */
function bake(g: Grid) {
  const cv = Object.assign(document.createElement("canvas"), { width: g.w, height: g.h });
  const c = cv.getContext("2d");
  if (!c) return cv;
  const img = c.createImageData(g.w, g.h);
  const seen = new Map<string, number[]>();
  g.px.forEach((col, i) => {
    if (!col) return;
    let v = seen.get(col);
    if (!v) seen.set(col, (v = [...[1, 3, 5].map((k) => parseInt(col.slice(k, k + 2), 16)), 255]));
    img.data.set(v, i * 4);
  });
  c.putImageData(img, 0, 0);
  return cv;
}
/** まわりの わく（消えた あかり 108 こ） */
function frame() {
  const g = grid(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [a, b] = [Math.min(x, W - 1 - x), Math.min(y, H - 1 - y)];
      const [e, corner] = [Math.min(a, b), a + b < 14];
      if (e < 6 || corner) dot(g, x, y, e === 5 || (corner && e > 5 && a + b === 13) ? "#3a4682" : "#141b45");
    }
  for (let i = 0; i < ALL; i++) for (const a of [-1, 0]) for (const b of [-1, 0]) dot(g, Math.round(bulb(i)[0]) + a, Math.round(bulb(i)[1]) + b, "#4a5894");
  return g;
}

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  const buzz = (ms: number) => void (!calm() && navigator.userActivation?.hasBeenActive && navigator.vibrate?.(ms));
  let art: Art | null = null;
  let [S, R, gone, seen, held, shown, raf, last, acc, beat, cost, stun] = [1, 1, false, false, false, false, 0, 0, 0, 0, 0, 0];
  let [t, activeAt, free, pressAt, fall, bellAt, bellC, bellV, newAt, teachAt, headX] = [0, 0, 0, 0, -9, -9, -1, 0, -9, 0.8, 38];
  let stage: "play" | "hyaku" | "finale" | "done" = "play";
  let mode: Mode = "night";
  let [lit, miss, weak, cloth, played, armed, want, auto, town, seiza] = [0, 0, 0, -1, false, false, false, false, false, true];
  /** ひいている（d0：ひきはじめの 木の 場所）・はなした（T 秒で かねに とどく）・そのあとの ゆれ（back：しずかに もどる） */
  let pull: { t: number; d0: number; plan: Plan; ticks: number } | null = null;
  let swing: { t: number; d0: number; T: number; hit: Hit } | null = null;
  let coast = { t: -9, a: 0, back: false };
  let moya: Moya | null = null;
  let deck: Word[] = [];
  let words: string[] = [];
  let act: { k: Act; t: number } | null = null;
  let talk: { s: string; t: number; life: number } | null = null;
  let shout: Pop | null = null;
  /** さいごの けしき・108 回めの 星座が はじまった 時 */
  let [finAt, hyAt] = [-1, -1];
  const lampAt = Array<number>(LAMPS).fill(Infinity);
  const starAt = Array<number>(LAMPS).fill(Infinity);
  const flying: Moya[] = [];
  const waves: { t: number; c: string; w: number; v: number }[] = [];
  const pops: Pop[] = [];
  const bits: Bit[] = [];
  const snow = Array.from({ length: 30 }, (_, i) => [hash(i, 1) * W, hash(i, 2) * H, 7 + hash(i, 3) * 9, i % 4 ? 1 : 2]);
  const due: { at: number; f: () => void }[] = [];
  const owe: { k: string; f: () => void }[] = [];
  let bus: Bus | null = null;
  let voice: Voice | null = null;

  /* ── 音 ── */

  function hush() {
    bus?.stop();
    bus = null;
    voice = null;
  }
  /** 音の 用意が できて いれば（［音を出す］の 人だけ） */
  function snd() {
    if (!getSaved().sound || !audioReady()) {
      hush();
      return null;
    }
    if (!bus) {
      bus = makeBus();
      voice = bus && createVoice(bus.node);
    }
    return voice;
  }
  const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => void (snd() && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, bus, at + k * gap)));

  /* ── きらきら・ことば ── */

  const later = (sec: number, f: () => void) => void due.push({ at: t + sec, f });
  function burst(x: number, y: number, n: number, c: string | null, v = 40, g = 90, d = 1, life = 0.7) {
    if (bits.length > 150) return;
    const still = calm();
    for (let j = 0; j < (still ? Math.ceil(n / 4) : n); j++) {
      const [a, q] = [(j / n) * Math.PI * 2 + rand(), still ? 6 : v * (0.5 + rand() * 0.7)];
      bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q * 0.8 - (still ? 0 : v * 0.35), g: still ? 0 : g, t, life: life * (0.7 + rand() * 0.6), d: d + (rand() > 0.7 ? 1 : 0), c: c ?? HEX[j % 8] });
    }
  }
  /** のき先から ぱらぱら おちる 雪 */
  function crumbs(n: number) {
    for (let j = 0; j < (calm() ? 0 : n); j++) bits.push({ x: 50 + rand() * 100, y: 63 + rand() * 3, vx: (rand() - 0.5) * 8, vy: rand() * 10, g: 70, t: t + rand() * 0.25, life: 1.2, d: rand() > 0.6 ? 2 : 1, c: "#eef4ff" });
  }
  const pop = (s: string, x: number, y: number, size = 9, c = "#ffffff", life = 1.1) => void pops.push({ s, x, y, size, c, t, life });
  const tell = (s: string, life = 2.2) => void (talk = { s, t, life });
  const wave = (c: string, w = 3, v = 1) => void waves.push({ t, c, w, v });

  /* ── 絵の 用意 ── */

  function spr(key: string, make: () => Grid) {
    let img = art?.spr.get(key);
    if (!img && art) art.spr.set(key, (img = bake(make())));
    return img ?? null;
  }
  const rows = (key: string, r: readonly string[], pal = PAL) => spr(key, () => stamp(grid(Math.max(...r.map((x) => x.length)), r.length), r, pal));
  /** 日づけに 合わせて けしきを 作る */
  function paint() {
    if (!art) return;
    const m = modeOf(todayKey());
    if (m === mode && art.back.width > 1) return;
    mode = m;
    art.back = bake(scene(m));
    art.front = bake(belfry(m));
  }
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    R = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * R);
    cv.height = Math.round(r.height * R);
    S = cv.width / W;
    draw();
  }

  /* ── 木の うごき ── */

  /** 木が ひかれて いる 長さ（マス。マイナスは かねの ほう） */
  function away() {
    if (pull) {
      const over = pull.t - pull.plan.t - pull.plan.win;
      return Math.max(pull.d0, LOG.pull * (1 - (1 - power(pull.plan, pull.t)) ** 1.7)) + (calm() ? 0 : over > 0 ? Math.sin(t * 70) * 0.9 : armed ? Math.sin(t * 11) * 0.5 : 0);
    }
    if (swing) return lerp(swing.d0, -GAP, clamp01(swing.t / swing.T) ** 2.2);
    const a = t - coast.t;
    if (coast.back) return coast.a * (1 - easeInOut(a / 0.5)) + teach() * 7;
    return -GAP * Math.exp(-5 * a) + coast.a * Math.exp(-1.5 * a) * Math.abs(Math.sin(a * 6)) + teach() * 7;
  }
  /** はじめての 人への お手本（しろが すこし ひいて、はなして みせる。0〜1） */
  function teach() {
    if (played || pull || stage !== "play" || calm() || t < teachAt) return 0;
    const a = (t - teachAt) % 3.4;
    return a < 1.6 ? smooth((a - 0.3) / 0.9) : 1 - easeOut((a - 1.6) / 0.25);
  }
  /** 木の 上がった 高さ */
  const riseOf = (d: number) => LOG.rope - Math.sqrt(LOG.rope ** 2 - Math.min(LOG.rope, Math.abs(d)) ** 2);

  /* ── 描く（160 × 200 の 小さな 絵に 描いて、のばす。字だけは 大きな 絵に） ── */

  const put = (img: HTMLCanvasElement | null, x: number, y: number, w = 0, h = 0) => void (img && art?.l.drawImage(img, Math.round(x), Math.round(y), w ? Math.max(1, Math.round(w)) : img.width, h ? Math.max(1, Math.round(h)) : img.height));
  function box(x: number, y: number, w: number, h: number, c: string, a = 1) {
    if (!art || a <= 0) return;
    art.l.globalAlpha = Math.min(1, a);
    art.l.fillStyle = c;
    art.l.fillRect(Math.round(x), Math.round(y), w, h);
    art.l.globalAlpha = 1;
  }
  const sq = (x: number, y: number, d: number, c: string, a = 1) => box(x - d / 2, y - d / 2, d, d, c, a);
  function line(x0: number, y0: number, x1: number, y1: number, d: number, c: string, c2 = c) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) sq(lerp(x0, x1, i / n), lerp(y0, y1, i / n), d, i % 4 < 2 ? c : c2);
  }
  /** ふち つきの 線（なわ・うで） */
  function cord(x0: number, y0: number, x1: number, y1: number, c = "#ffffff", c2 = c) {
    line(x0, y0, x1, y1, 4, NAVY);
    line(x0, y0, x1, y1, 2, c, c2);
  }
  const rope = (x0: number, y0: number, x1: number, y1: number) => cord(x0, y0, x1, y1, "#f7e7bd", "#d8ab6c");
  /** ぼんやりした 光（r マス） */
  function glow(x: number, y: number, r: number, c: string, a: number) {
    if (!art || a <= 0) return;
    const key = `glow${c}`;
    let img = art.spr.get(key);
    if (!img) {
      img = Object.assign(document.createElement("canvas"), { width: 32, height: 32 });
      const g = img.getContext("2d");
      const f = g?.createRadialGradient(16, 16, 1, 16, 16, 16);
      if (g && f) {
        f.addColorStop(0, c);
        f.addColorStop(0.45, `${c}66`);
        f.addColorStop(1, `${c}00`);
        g.fillStyle = f;
        g.fillRect(0, 0, 32, 32);
      }
      art.spr.set(key, img);
    }
    art.l.globalAlpha = Math.min(1, a);
    put(img, x - r, y - r, r * 2, r * 2);
    art.l.globalAlpha = 1;
  }
  function circle(x: number, y: number, r: number, w: number, c: string, a: number) {
    if (!art || a <= 0 || r <= 0) return;
    const { l } = art;
    l.globalAlpha = Math.min(1, a);
    l.strokeStyle = c;
    l.lineWidth = w;
    l.beginPath();
    l.arc(x, y, r, 0, Math.PI * 2);
    l.stroke();
    l.globalAlpha = 1;
  }
  /** 字の 大きさ（マス → 大きな 絵の 点。小さくても 12px） */
  const pxOf = (size: number) => Math.max(12 * R, Math.round(size * S));
  /** 字（紺の ふちどり） */
  function text(s: string, x: number, y: number, size: number, fill: string, a = 1, edge = true) {
    if (!art || a <= 0) return;
    const { c, font } = art;
    const px = pxOf(size);
    Object.assign(c, { globalAlpha: Math.min(1, a), font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.28), strokeStyle: NAVY, fillStyle: fill });
    const half = c.measureText(s).width / 2 + (edge ? S * 5 : 0);
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    if (edge) c.strokeText(s, X, y * S);
    c.fillText(s, X, y * S);
    c.globalAlpha = 1;
  }

  /** 空：またたく 星・まちの まど・お月さまの 顔・しろの 星座・オーロラ・そまった 星・ながれ星 */
  function sky() {
    if (!art) return;
    const { l } = art;
    const still = calm();
    for (let i = 0; i < (mode === "misoka" ? 16 : 9); i++) {
      const k = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * (1 + hash(i, 61)) + i * 2);
      const [x, y] = [9.5 + Math.floor(hash(i, 62) * 142), 9.5 + Math.floor(hash(i, 63) * 40)];
      sq(x, y, 1, "#ffffff", k * (mode === "dawn" ? 0.4 : 0.95));
      if (i % 4 === 0 && k > 0.7) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) sq(x + a, y + b, 1, "#b9caf5", k - 0.45);
    }
    // 夜ふかしの まどが ふえる（まちの あかりの できごと・さいごの けしき）
    const awake = act?.k === "town" ? clamp01((t - act.t) / 1.2) : town || stage !== "play" ? 1 : 0;
    LIGHTS.forEach(([x, y, k], i) => {
      if (k >= 0.62 ? hash(i, 71) < awake : !still && Math.sin(t * 1.4 + i * 5) > 0.93) sq(x + 0.5, y + 0.5, 1, k >= 0.62 ? "#ffd873" : "#ffffff");
    });
    if (act?.k === "moon" && t - act.t < 2.6) {
      const [mx, my] = mode === "dawn" ? [SUN[0], SUN[1] - 7] : [MOON[0], MOON[1]];
      const wink = t - act.t > 1.1 && t - act.t < 1.8;
      for (const [x, y] of [[-4, -2], [-4, -1], ...(wink ? [[2, -1], [3, -1], [4, -1]] : [[3, -2], [3, -1]]), [-2, 3], [-1, 4], [0, 4], [1, 3]]) sq(mx + x + 0.5, my + y + 0.5, 1, "#7a4a2a");
      for (const x of [-6, 6]) sq(mx + x, my + 2, 2, "#ff9d86");
    }
    if (getRec().n >= ALL && seiza) FIGURE.forEach((_, i) => sq(...seizaXY(i), 1, PALE[i % 8], still ? 0.85 : 0.68 + 0.3 * Math.sin(t * 1.7 + i)));
    const au = stage === "finale" ? smooth((t - finAt) / 1.4) : stage === "done" ? 1 : 0;
    if (au > 0) {
      // カーテンの すそが 明るくて、上へ いくほど うすい（うすい 黄色や オレンジは、夜の 空で くすむ ため）
      const q = still ? 1 : t;
      l.globalCompositeOperation = "screen";
      for (let j = 0; j < 2; j++)
        for (let x = 6; x < 154; x += 2) {
          const u = ((x + j * 60 + (still ? 0 : t * 5)) % 160) / 20;
          l.fillStyle = mix(HEX[Math.floor(u)], HEX[(Math.floor(u) + 1) % 8], u % 1);
          const y = 33 + j * 17 + 6 * Math.sin(x * 0.05 + q * 0.6 + j * 2.4) + 2.5 * Math.sin(x * 0.13 - q * 0.8);
          const h = 25 + 7 * Math.sin(x * 0.09 + q * 0.9 + j * 3);
          const ray = 0.82 + 0.18 * Math.sin(x * 0.55 + q * 1.6 + j * 2);
          [0.07, 0.17, 0.36, 0.66, 1, 0.5].forEach((k, i) => {
            l.globalAlpha = au * k * ray;
            l.fillRect(x, Math.round(y - h + (h * i) / 5), 2, i < 5 ? Math.ceil(h / 5) : 2);
          });
        }
      l.globalCompositeOperation = "source-over";
      l.globalAlpha = 1;
    }
    starAt.forEach((at, i) => {
      if (t < at) return;
      const [a, [x, y]] = [t - at, starXY(i)];
      const z = !still && a < 0.35 ? 5 * Math.sin((a / 0.35) * Math.PI) : 0;
      glow(x + 0.5, y + 0.5, 8 + (still ? 0 : Math.sin(t * 2.2 + i)), HEX[i], 0.75);
      put(spr(`star${i}`, () => stamp(grid(7, 7), STAR, { c: HEX[i], w: mix(HEX[i], "#ffffff", 0.75) })), x - 3 - z / 2, y - 3 - z / 2, 7 + z, 7 + z);
    });
    if (act?.k === "comet" && t - act.t < 1.1) for (let k = 0; k < 14; k++) {
      const a = (t - act.t) / 0.8 - k * 0.022;
      if (a > 0 && a < 1) sq(148 - a * 104, 10 + a * 34, k < 2 ? 3 : k < 6 ? 2 : 1, k < 2 ? "#ffffff" : HEX[k % 8], 1 - k / 15);
    }
  }

  /** かね（ゆれて、鳴って いる あいだ あかりの 色に ひかる） */
  function theBell() {
    if (!art) return;
    const { l } = art;
    const a = t - bellAt;
    const sway = calm() ? 0 : bellV * 2.6 * Math.exp(-1.1 * a) * Math.sin(a * 7.5);
    const shine = bellC < 0 ? 0 : clamp01(bellV * 0.62 * Math.exp(-0.75 * a) * (0.78 + 0.22 * Math.cos(a * 6.6)));
    // o：かねより 大きい ぶん（光の ふち）
    const strips = (img: HTMLCanvasElement | null, o = 0) => {
      for (let y = 0; img && y < img.height; y += 4) l.drawImage(img, 0, y, img.width, 4, BELL.x - 21 - o + Math.round(sway * (y / 50)), BELL.y - o + y, img.width, 4);
    };
    if (shine > 0.03) {
      // かねの 緑は そのまま。まわりに あかりの 色の 光
      const c = bellC;
      glow(BELL.x, BELL.cy, 48, PALE[c], shine);
      l.globalAlpha = Math.min(1, shine * 1.7);
      strips(spr(`aura${c}`, () => aura(PALE[c])), 2);
      l.globalAlpha = 1;
    }
    strips(spr("bell", bell));
    if (shine <= 0.03) return;
    l.globalCompositeOperation = "screen";
    l.globalAlpha = shine * 0.4;
    strips(spr("bell!", () => {
      const g = bell();
      return { ...g, px: g.px.map((p) => p && "#fff6d8") };
    }));
    l.globalAlpha = 1;
    l.globalCompositeOperation = "source-over";
  }

  /** しろ（ひく・ばんざい・しりもち・おじぎ） */
  function theShiro(d: number) {
    if (!art) return;
    const { l } = art;
    const still = calm();
    const [f, a, p, fin] = [t - fall, t - bellAt, clamp01(d / LOG.pull), stage === "finale" ? t - finAt : -1];
    let [x, y, lean, face, sit] = [24 - 14 * p, 121, 1 + 6.5 * p, "open", 0];
    let hands: readonly [number, number] | null = [x + 27 + p, 131 - p * 2];
    let bow = false;
    if (f < 1.5) {
      // つるっ → しりもち → よいしょ
      sit = f < 0.16 ? f / 0.16 : f < 1.1 ? 1 : 1 - clamp01((f - 1.1) / 0.25);
      x = lerp(10, 17, easeOut(f / 0.3));
      lean = 5 * (1 - clamp01(f / 0.3)) + (f > 0.2 && f < 0.5 && !still ? Math.sin(f * 60) * 1.5 : 0);
      y += sit * 5;
      face = f < 0.75 ? "dizzy" : "happy";
      hands = null;
    } else if (fin > 1.2 && fin < 3.1) {
      const k = Math.sin(clamp01((fin - 1.3) / 1.7) * Math.PI * 2) ** 2;
      bow = true;
      lean = -9 * k;
      y += 2 * k;
      face = "shut";
      hands = null;
    } else if (stage !== "play") {
      y -= still ? 0 : Math.abs(Math.sin(t * 3.4)) * 3;
      face = stage === "hyaku" ? "wow" : "happy";
      hands = null;
    } else if (pull) {
      face = p > 0.6 ? "pull" : "ready";
      if (armed && !still) x += Math.sin(t * 40) * 0.5;
    } else if (a < 1.3) {
      face = bellV > 0.6 ? "happy" : "ready";
      if (bellV > 0.6) {
        y -= still ? 0 : Math.abs(Math.sin(a * 7)) * 5 * Math.exp(-1.2 * a);
        hands = null;
      }
    } else if (act?.k === "roof" && t - act.t < 1.9 && t - act.t > 0.75) face = t - act.t < 1.3 ? "wow" : "shut";
    else if (!still && (t + 0.6) % 4.3 < 0.12) face = "shut";
    const [ax, ay, up] = [LOG.x + 27 - d, LOG.y + 8 - riseOf(d), Math.round(y)];
    const back = (r: number) => Math.round(x - lean * (1 - r / 21));
    headX = back(0) + 14;
    box(x + 5, 146, 19, 2, "#2a3a78", 0.22);
    if (sit < 0.5) for (const q of [9 + 5 * p, 17 + 4 * p]) line(x + 13 + (q - 13) * 0.8, y + 20, x + q, 145.5, 2, NAVY);
    if (hands) {
      cord(back(15) + 16, up + 15, lerp(hands[0], ax, 0.2), lerp(hands[1], ay, 0.2));
      rope(ax, ay, hands[0], hands[1]);
    } else rope(ax, ay, ax + (still ? 0 : Math.sin(t * 5) * 1.5), ay + 17);
    const img = spr(`shiro${face}${cloth}`, () => shiro(face, cloth));
    for (let r = 0; img && r < img.height; r++) l.drawImage(img, 0, r, img.width, 1, back(r), up + r, img.width, 1);
    if (hands) cord(back(17) + 19, up + 17, hands[0], hands[1]);
    else if (!bow && sit < 0.5) for (const [k, q] of [[7, -3], [21, 5]]) cord(back(13) + k, up + 13, back(5) + k + q, up + 5 + (still ? 0 : Math.sin(t * 9 + k) * 1.5));
    if (sit >= 0.5) put(spr("seat", seat), x + 10, 143);
    // あたまに のった 雪（やねから どさっ）
    const s = act?.k === "roof" ? t - act.t : -1;
    if (s > 0.62 && s < 1.75) [12, 16, 14].forEach((w, k) => box(back(0) + 14 - w / 2, up - 3 + k, w, 1, k === 2 ? "#cfdcf7" : "#ffffff"));
    // あせ
    if (pull && p > 0.75 && !still) for (const k of [0, 1]) {
      const q = (t * 1.8 + k * 0.5) % 1;
      sq(back(2) + 3 - q * 5, up + 2 + k * 5 - q * 5, 2, "#9adcff", 1 - q);
    }
  }

  /** あかり 8 こ（ともると はずんで、かねが 鳴ると うたう） */
  function lamps() {
    const still = calm();
    const a = t - bellAt;
    for (let i = 0; i < LAMPS; i++) {
      const [x, q, turn] = [lampX(i), t - lampAt[i], stage === "finale" ? t - finAt - i * 0.14 : -1];
      const lively = q >= 0;
      const solo = turn > 0 && turn < 0.45;
      const hop = still ? 0 : (lively ? Math.exp(-5 * q) * Math.abs(Math.sin(q * 11)) * 7 : 0) + (solo ? Math.sin((turn / 0.45) * Math.PI) * 8 : 0) + (stage === "done" ? Math.max(0, Math.sin(t * 5 - i * 0.8)) * 2.5 : 0);
      const nod = !still && a > i * 0.05 && a < 1.6 ? Math.sin((a - i * 0.05) * 14) * 1.4 * Math.exp(-2 * a) * bellV : 0;
      if (lively) glow(x, 178, (q < 0.3 ? 28 - q * 20 : 22) + (still ? 0 : Math.sin(t * 3 + i * 2) * 0.8), HEX[i], 0.72);
      box(x - 5, 181, 11, 2, "#2a3a78", 0.25);
      const face = !lively ? "sleep" : a < 1.1 || solo || stage === "done" ? "sing" : "smile";
      put(spr(`lamp${lively ? i : -1}${face}`, () => lamp(lively ? i : -1, face)), x - 6 + nod, 166 - hop);
    }
  }

  /** もやもやの 場所と 大きさ（しろの 頭から ふくらむ → 上に うかぶ → 色に なって 星へ） */
  function where(m: Moya): readonly [number, number, number] {
    const grow = easeOut((t - m.at) / 0.45, 3);
    const q = m.fly < 0 ? 0 : easeInOut((t - m.fly - 0.28) / 0.72);
    const puff = m.fly < 0 ? 1 : 1 + 0.14 * Math.sin(clamp01((t - m.fly) / 0.28) * Math.PI);
    const [x, y, z] = [lerp(26, 37, grow), lerp(112, 75, grow) + (calm() ? 0 : Math.sin(t * 2.1) * 1.4 * (1 - q)), m.k * grow * puff];
    if (!q || calm()) return [x, y, z * (1 - q)];
    const [sx, sy] = starXY(m.c);
    return [lerp(x, sx, q), lerp(y, sy, q) - Math.sin(q * Math.PI) * 12, z * lerp(1, 0.1, q ** 0.8)];
  }
  const allMoya = () => (moya ? [...flying, moya] : flying);
  function clouds() {
    if (!art) return;
    const { l } = art;
    for (const m of allMoya()) {
      const [x, y, z] = where(m);
      if (z <= 0) continue;
      if (m.fly < 0 && t - m.at > 0.3) for (const [px, py, d] of [[17, 113, 3], [14, 102, 4]]) {
        for (const [e, col] of [[1, "#39457a"], [0, "#c3cce0"]] as const) {
          box(px - e, py, d + e * 2, d, col);
          box(px, py - e, d, d + e * 2, col);
        }
      }
      const dye = m.fly < 0 ? 0 : clamp01((t - m.fly) / 0.2);
      if (dye < 1) put(spr("moya", () => cloud(-1)), x - 31 * z, y - 15.5 * z, 62 * z, 31 * z);
      l.globalAlpha = dye;
      if (dye > 0) put(spr(`moya${m.c}`, () => cloud(m.c)), x - 31 * z, y - 15.5 * z, 62 * z, 31 * z);
      l.globalAlpha = 1;
    }
  }
  /** もやもやの 字 */
  function cloudWords() {
    for (const m of allMoya()) {
      const [x, y, z] = where(m);
      if (z < 0.5 || (m.fly >= 0 && t > m.fly + 0.42)) continue;
      const size = 8.3 * Math.min(1, z + 0.12);
      if (m.w[1]) {
        text(m.w[0], x, y - size * 0.52, size, NAVY, 1, false);
        text(m.w[1], x, y + size * 0.6, size, NAVY, 1, false);
      } else text(m.w[0], x, y + 0.5, Math.min(size * 1.2, 54 / m.w[0].length), NAVY, 1, false);
    }
  }

  /** かねの まわりの わ（ちぢんで、ちょうどの ところで 8 色に ひかる） */
  function aim() {
    if (!pull) return;
    const still = calm();
    const p = power(pull.plan, pull.t);
    const over = pull.t > pull.plan.t + pull.plan.win;
    const r = armed ? RING + (still ? 0 : over ? Math.sin(t * 50) * 1.4 : Math.sin(t * 9) * 0.9) : lerp(68, RING, p);
    if (armed) glow(BELL.x, BELL.cy, 46, over ? "#ffb08a" : "#fff3b0", 0.3);
    for (let i = 0; i < 40; i++) {
      const q = (i / 40) * Math.PI * 2 + (still ? 0 : t * (armed ? 1.6 : 0.5));
      const [cx, cy] = [Math.cos(q), Math.sin(q)];
      if (!armed) sq(BELL.x + cx * RING, BELL.cy + cy * RING, 1, "#fff3b0", 0.8);
      sq(BELL.x + cx * r, BELL.cy + cy * r, armed ? 3 : 2, !armed || (over && Math.floor(t * 14) % 2) ? "#ffffff" : HEX[Math.floor(i / 5)], armed ? 1 : 0.35 + p * 0.65);
    }
    if (armed && !still) for (let i = 0; i < 6; i++) {
      const [q, k] = [i * 1.05 + Math.floor(t * 3 + i * 0.4) * 2.4, (t * 3 + i * 0.4) % 1];
      const [x, y] = [BELL.x + Math.cos(q) * (RING + 5), BELL.cy + Math.sin(q) * (RING + 5)];
      for (const [a, b] of k < 0.6 ? [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 0]]) sq(x + a, y + b, 1, "#ffffff", 1 - k);
    }
  }
  /** ふくろう・ねこ・ゆきうさぎ・やねから おちる 雪 */
  function friends() {
    if (!art) return;
    const { l } = art;
    const still = calm();
    const [a, s] = [t - bellAt, act ? t - act.t : 9];
    const look = (k: Act) => (act?.k === k && s < 1.9) || (a < 0.8 && bellV > 0.6) || stage === "hyaku" || stage === "finale";
    const hop = (k: Act) => (act?.k === k && s < 0.5 && !still ? Math.sin((s / 0.5) * Math.PI) * 4 : 0);
    put(look("owl") ? rows("owl!", alter(OWL, OWL_UP)) : rows("owl", OWL), 127, 41 - hop("owl"));
    put(look("cat") ? rows("cat!", alter(CAT, CAT_UP)) : rows("cat", CAT), 107, 129 - hop("cat"));
    if (act?.k === "bunny") for (let i = 0; i < 3; i++) {
      const q = s - i * 0.22;
      if (q < 0 || q > 2.4) continue;
      // 雪の 中から ぴょこ → ぴょん ぴょん → 雪の 中へ
      const out = smooth(q / 0.2) * (1 - smooth((q - 2.1) / 0.25));
      const [x, y] = [142 - i * 15 - (still ? 0 : q * 5), 163 - out * 8 - (still || q < 0.3 || q > 2 ? 0 : Math.abs(Math.sin(q * 7)) * 5)];
      const [img, h] = [rows("bunny", BUNNY), Math.max(1, Math.min(8, Math.round(163 - y)))];
      if (img) l.drawImage(img, 0, 0, 10, h, Math.round(x), Math.round(y), 10, h);
    }
    if (act?.k === "roof" && s < 0.64) {
      const k = clamp01((s - 0.32) / 0.32);
      const [x, y] = s < 0.32 ? [lerp(66, 52, s / 0.32), lerp(49, 58, s / 0.32)] : [lerp(52, headX, k), lerp(58, 118, k * k)];
      [12, 16, 16, 13].forEach((w, j) => box(x - w / 2, y + j, w, 1, j === 3 ? "#b9c9ee" : "#ffffff"));
    }
  }
  /** まわりの わくの あかり（ついた 数だけ 色。108 回めは とんで 大きな しろに なって、小さな 星座に なる） */
  function bulbs() {
    const n = getRec().n;
    const h = stage === "hyaku" ? t - hyAt : -1;
    for (let i = 0; i < Math.min(ALL, n); i++) {
      const [c, [bx, by]] = [HEX[i % 8], bulb(i)];
      if (h < 0) {
        const fresh = i === (n - 1) % ALL ? t - newAt : 9;
        if (fresh < 1.6) glow(bx, by, 7, c, 1 - fresh / 1.6);
        sq(bx, by, fresh < 1.6 ? 3 : 2, c);
        if (fresh < 1.6) sq(bx, by, 1, "#ffffff", 0.9);
        continue;
      }
      const [go, up] = [easeInOut((h - 0.4 - i * 0.012) / 1.1), easeInOut((h - 6 - i * 0.003) / 0.9)];
      const [[fx, fy], [sx, sy]] = [FIGURE[i], seizaXY(i)];
      const [x, y] = [lerp(lerp(bx, 80 + fx * 5.7, go), sx, up), lerp(lerp(by, 100 + fy * 5.7, go) - Math.sin(go * Math.PI) * 14, sy, up)];
      const d = up > 0.75 ? 1 : up > 0.4 ? 2 : go > 0.5 ? 4 : go > 0.1 ? 3 : 2;
      if (d > 3) glow(x, y, 6, c, 0.5);
      sq(x, y, d, c, calm() ? 1 : 0.8 + 0.2 * Math.sin(t * 5 + i * 1.7));
      if (d > 2) sq(x, y, 1, "#ffffff", 0.9);
      sq(bx, by, 2, c, smooth((h - 6.3) / 0.7));
    }
  }
  /** しろの ふきだし（字の 長さに 合わせる。字の 場所を かえす） */
  function balloon() {
    if (!art || !talk || stage === "hyaku") return null;
    const { c, font } = art;
    const px = pxOf(7.5);
    c.font = `${px}px ${font}`;
    const [w, h] = [Math.min(144, Math.ceil(c.measureText(talk.s).width / S) + 11), Math.max(13, Math.ceil((px * 1.5) / S))];
    const [x, y] = [Math.min(150 - w, 9), 150 + (calm() ? 0 : Math.max(0, 3 - (t - talk.t) * 30))];
    [NAVY, "#ffffff"].forEach((col, e) => {
      for (const k of [0, 1, 2]) box(x + e + k, y + e + 2 - k, w - (e + k) * 2, h - (e + 2 - k) * 2, col);
    });
    for (let k = 0; k < 5; k++) {
      box(29 - k, y - 4 + k, k * 2 + 2, 1, NAVY);
      if (k) box(30 - k, y - 4 + k, k * 2, 1, "#ffffff");
    }
    return { s: talk.s, x: x + w / 2, y: y + h / 2 + 0.4 };
  }
  /** 大きな 字（1 文字ずつ とびだして、びりびり ふるえる） */
  function bigWords() {
    if (!art || !shout || t < shout.t) return;
    const { c, font } = art;
    const still = calm();
    const [k, { s, x, y, size, c: col, life }] = [t - shout.t, shout];
    c.font = `${pxOf(size)}px ${font}`;
    const ws = [...s].map((ch) => (c.measureText(ch).width / S) * 0.94);
    let X = x - ws.reduce((m, n) => m + n, 0) / 2;
    [...s].forEach((ch, i) => {
      const z = still ? 1 : clamp01((k - i * 0.04) / 0.13);
      if (z > 0) text(ch, X + ws[i] / 2, y + (still ? 0 : Math.sin(t * 46 + i * 2) * 1.8 * Math.exp(-2.6 * k)), size * (still ? 1 : z < 1 ? 0.4 + z * 0.8 : 1 + 0.2 * Math.max(0, 1 - (k - i * 0.04 - 0.13) / 0.1)), col, (life - k) / 0.35);
      X += ws[i];
    });
  }
  function draw() {
    if (!art) return;
    const t0 = clock();
    const { c, l } = art;
    const still = calm();
    const [a, d] = [t - bellAt, away()];
    const up = riseOf(d);
    // かねが 鳴った ときの やさしい ゆれ
    const q = still ? 0 : bellV * Math.exp(-8 * a) * 2.2;
    l.setTransform(1, 0, 0, 1, Math.round(Math.sin(a * 62 + 1) * q), Math.round(Math.cos(a * 51) * q * 0.6));
    l.drawImage(art.back, 0, 0);
    sky();
    theBell();
    for (const x of [10, 27]) line(LOG.x + x, 68, LOG.x + x - d, LOG.y - up, 2, "#f7e7bd", "#c39a62");
    put(spr(`log${cloth}`, () => log(cloth)), LOG.x - d, LOG.y - up);
    l.drawImage(art.front, 0, 0);
    friends();
    for (const w of waves) {
      const k = t - w.t;
      if (still) circle(BELL.x, BELL.cy, 34 + w.w * 4, w.w, w.c, 0.8 * w.v * Math.sin(clamp01(k / 1.2) * Math.PI));
      else circle(BELL.x, BELL.cy, 18 + k * 150, w.w * (1 - k / 1.25) + 0.6, w.c, w.v * (1 - k / 1.2));
    }
    theShiro(d);
    lamps();
    if (!still) for (const f of snow) sq(f[0] + Math.sin(t * 0.9 + f[2]) * 3, f[1], f[3], "#ffffff", f[3] > 1 ? 0.8 : 0.6);
    for (const b of bits) if (t >= b.t) sq(b.x, b.y, b.d, b.c, (1 - (t - b.t) / b.life) * 2.2);
    clouds();
    aim();
    if (!played && !pull && stage === "play") put(rows("hand", HAND), 53, 133 + (teach() > 0.05 && teach() < 1 ? 1 : teach() ? 2 : -2));
    l.setTransform(1, 0, 0, 1, 0, 0);
    const h = t - hyAt;
    if (stage === "hyaku") {
      box(0, 0, W, H, "#0a0f2e", 0.74 * smooth(h / 0.7) * (1 - smooth((h - 6) / 0.8)));
      // 星座の うしろに、しろの 形を うっすら（バンダナは さいごの 色）
      const k = smooth((h - 2) / 0.8) * (1 - smooth((h - 5.7) / 0.4));
      const at = (v: number) => Math.round(v * 5.7);
      for (const [x0, x1, y] of SHADOW) box(80 + at(x0), 100 + at(y), at(x1) - at(x0), at(y + 1) - at(y), y > -6 && y < -3 ? HEX[Math.max(0, cloth)] : "#ffffff", k * (y > -6 && y < -3 ? 0.55 : 0.26));
    }
    const said = balloon();
    l.drawImage(art.frame, 0, 0);
    bulbs();
    c.imageSmoothingEnabled = false;
    c.drawImage(art.lo, 0, 0, cv.width, cv.height);
    if (stage !== "hyaku") cloudWords();
    if (said) text(said.s, said.x, said.y, 7.5, NAVY, 1, false);
    if (pull && armed) text("いま！", BELL.x, 58 - (still ? 0 : Math.abs(Math.sin(t * 7)) * 3), 18, "#ffe14d");
    for (const p of pops) {
      const k = t - p.t;
      text(p.s, p.x, p.y - (still ? 0 : 5 * easeOut(k / p.life)), p.size, p.c, (p.life - k) / 0.25);
    }
    bigWords();
    if (stage === "hyaku") {
      const fade = Math.min(1, (h - 1.7) / 0.4, (6 - h) / 0.4);
      text(nb(ALL, "回め！"), 80, 23, 17, "#ffe14d", fade);
      text("しろの 星座が できた！", 80, 178, 11, "#ffffff", fade);
    }
    cost = clock() - t0;
  }

  /* ── 時間（1/120 秒ずつ） ── */

  /** なにか おきて いる（雪が ふる だけでは ない） */
  const moving = () => stage === "hyaku" || stage === "finale" || !!pull || !!swing || want || due.length + bits.length + pops.length + flying.length + waves.length > 0 || t - bellAt < 2 || t - fall < 2;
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
    // あたった しゅんかんだけ、ほんの すこし 時間が 止まる
    if (stun > 0) stun -= dt;
    else acc += dt;
    for (; acc >= DT; acc -= DT) tick();
    const busy = moving();
    beat++;
    if (busy || beat % 3 === 0) draw();
    if (busy || t - activeAt < (calm() ? 4 : 25)) raf = window.requestAnimationFrame(loop);
    else draw();
  }
  function tick() {
    t += DT;
    for (let j = 0; j < due.length; j++) if (t >= due[j].at) due.splice(j--, 1)[0].f();
    if (want) begin();
    if (pull) {
      pull.t += DT;
      if (power(pull.plan, pull.t) > [0.25, 0.55, 0.85, 9][pull.ticks]) snd()?.creak([0.2, 0.6, 1][pull.ticks++]);
      if (!armed && pull.t >= pull.plan.t) {
        armed = true;
        snd()?.now();
        hooks.ui({ step: "now" });
        if (pull.plan.auto) hooks.say("いま！ もう いちど おすと はなします。");
      }
      if (judge(pull.plan, pull.t) === "slip") slip();
    }
    if (swing && (swing.t += DT) >= swing.T) impact(swing.hit);
    for (let j = waves.length - 1; j >= 0; j--) if (t - waves[j].t > 1.2) waves.splice(j, 1);
    for (let j = pops.length - 1; j >= 0; j--) if (t - pops[j].t > pops[j].life) pops.splice(j, 1);
    if (shout && t - shout.t > shout.life) shout = null;
    if (talk && t - talk.t > talk.life) talk = null;
    for (let j = bits.length - 1; j >= 0; j--) {
      const b = bits[j];
      if (t < b.t) continue;
      b.vy += b.g * DT;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      if (t - b.t > b.life) bits.splice(j, 1);
    }
    for (let j = flying.length - 1; j >= 0; j--) {
      const m = flying[j];
      if (t > m.fly + 0.3 && Math.floor(t * 120) % 4 === 0 && !calm()) {
        const [x, y] = where(m);
        bits.push({ x, y, vx: (rand() - 0.5) * 12, vy: rand() * 14, g: 10, t, life: 0.6, d: 1, c: rand() > 0.5 ? "#ffffff" : HEX[m.c] });
      }
      if (t < m.fly + 1) continue;
      flying.splice(j, 1);
      starAt[m.c] = t;
      burst(...starXY(m.c), 10, HEX[m.c], 26, 20, 1, 0.6);
      ring("bell", 0.13, [SCALE[m.c] + 12, SCALE[m.c] + 24], 0.07);
    }
    if (!calm()) for (const f of snow) {
      f[1] += f[2] * DT;
      if (f[1] > H - 6) f[1] = 4;
    }
  }

  /* ── ひく・はなす ── */

  function begin() {
    if (pull || swing || t < free || stage !== "play") return;
    want = false;
    talk = null;
    // 前の ゆれが のこって いても、そこから つづけて ひける
    const d0 = Math.max(0, away());
    pull = { t: 0, d0, plan: planOf(lit, getRec().clears, miss, auto), ticks: 0 };
    armed = false;
    if (!moya) {
      if (!deck.length) deck = WORDS.map((w) => [rand(), w] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      moya = { w: deck.pop() ?? WORDS[0], k: 1, at: t, fly: -1, c: 0 };
      snd()?.puff(0.5);
    }
    hooks.ui({ step: "pull", auto, wait: pull.plan.t });
  }
  /** ゆびが すぐ はなれた：しろが じぶんで ゆっくり ひく */
  function self() {
    if (!pull) return;
    const p = power(pull.plan, pull.t);
    pull.plan = planOf(lit, getRec().clears, miss, true);
    pull.t = p * pull.plan.t;
    hooks.ui({ auto: true, wait: pull.plan.t });
  }
  function letGo() {
    if (!pull) return;
    const h = judge(pull.plan, pull.t);
    swing = { t: 0, d0: away(), T: h === "weak" ? 0.3 : 0.24, hit: h };
    pull = null;
    armed = want = false;
    played = true;
    hooks.ui({ step: "ready" });
    // はじめて はなした ときに、箱が ぜんぶ 見える ように
    if (!shown) hooks.show();
    shown = true;
  }
  /** ページを うごかす ゆびだった：なにも なかった ことに */
  function abort() {
    want = false;
    if (!pull) return;
    coast = { t, a: away(), back: true };
    if (moya && t - moya.at < 0.8) moya = null;
    pull = null;
    armed = false;
    teachAt = t + 0.8;
    hooks.ui({ step: "ready" });
  }
  function slip() {
    if (!pull) return;
    swing = { t: 0, d0: LOG.pull, T: 0.62, hit: "slip" };
    pull = null;
    armed = want = false;
    played = true;
    fall = t;
    free = t + 1.45;
    miss++;
    snd()?.slide();
    later(0.2, () => {
      snd()?.puff(1.1);
      burst(26, 146, 14, "#ffffff", 34, 90, 2, 0.6);
    });
    later(0.75, () => tell(pick(LINES.slip)));
    hooks.ui({ step: "ready" });
    hooks.say("ひっぱりすぎて、しろが しりもち。もう いちど どうぞ。");
  }

  /** 木が とどいた */
  function impact(h: Hit) {
    swing = null;
    coast = { t, a: h === "slip" ? 1.5 : h === "weak" ? 4 : 9, back: false };
    if (h === "slip") {
      snd()?.poko();
      pop("ぽこっ", 84, 96, 12);
      return;
    }
    [free, activeAt, newAt] = [t + 0.3, t, t];
    changeRec((r) => ({ n: Math.min(99_999, r.n + 1) }));
    const [n, c, good] = [getRec().n, lit, h !== "weak"];
    if (!tracked) {
      tracked = true;
      owe.push({ k: "track", f: () => track("joya") });
      later(0.8, () => pay("track"));
    }
    // 3 回 つづけて よわくても、こつこつで 色に なる
    if (!good) weak++;
    const dyed = good || weak >= 3;
    [bellAt, bellC, bellV] = [t, dyed ? c : -1, good ? (h === "great" ? 1.15 : 1) : 0.35];
    buzz(good ? 22 : 8);
    if (good) {
      if (!calm()) stun = 0.06;
      snd()?.gong(bellV, SCALE[c]);
      shout = { s: "ゴーーン！", x: 80, y: 46, size: 25, c: PALE[c], t, life: 1.35 };
      wave("#ffffff", 2.5, 0.9);
      wave(HEX[c], 5, 1);
      later(0.13, () => wave(MILK[c], 4, 0.9));
      later(0.28, () => wave(HEX[c], 3, 0.7));
      // うなりに 合わせた しずかな わ
      for (const k of [0.95, 1.9, 2.85]) later(k, () => wave(MILK[c], 2, 0.4 - k * 0.08));
      burst(82, BELL.hit, h === "great" ? 22 : 12, h === "great" ? null : "#fff3b0", 60, 60, 1, 0.6);
      crumbs(16);
      if (h === "great") pop("ぴったり！", 96, 76, 11, "#ffe14d", 1.2);
    } else {
      snd()?.kon();
      shout = { s: "コン…", x: 92, y: 60, size: 13, c: "#dbe5fb", t, life: 1 };
      wave("#dbe5fb", 2, 0.55);
      crumbs(4);
    }
    if (dyed) {
      miss = weak = 0;
      lit++;
      const word = moya ? wordOf(moya.w) : "もやもや";
      if (moya) flying.push({ ...moya, fly: t + 0.12, c });
      words = [...words, word];
      moya = null;
      lampAt[c] = t + 0.55;
      later(0.55, () => light(c));
      if (lit < LAMPS && n !== ALL) later(0.7, () => event(ACTS[(c + getRec().clears * 3) % ACTS.length]));
      later(1.15, () => {
        if (stage === "play" && !pull && lit < LAMPS) tell(!good ? LINES.drip[0] : MILES[n] ?? (n > ALL && rand() < 0.2 ? pick(EXTRA) : pick(h === "great" ? LINES.great : LINES.good)), 2);
      });
      hooks.say(`${good ? "ゴーン！" : "コン…"} もやもや「${word}」が ${COLOR[c]} 星に なったよ。あかりは ${nb(lit, "こ")}。`);
    } else {
      miss++;
      if (moya) moya.k = weak > 1 ? 0.7 : 0.85;
      later(0.5, () => void (!pull && tell(MILES[n] ?? pick(LINES.weak), 1.8)));
      hooks.say("コン… よわい 音。もやもやが すこし 小さく なったよ。");
    }
    if (lit >= LAMPS) {
      changeRec((r) => ({ clears: r.clears + 1 }));
      reward("joya", "joya", 1);
    }
    if (n === ALL) {
      seiza = false;
      reward("hyakuhachi", "hyaku", 3);
    }
    if (n !== ALL && lit < LAMPS) return;
    free = Infinity;
    if (n === ALL) later(SHOW_AFTER + 0.4, hyaku);
    else later(SHOW_AFTER, finale);
  }
  /** あかりが ともった */
  function light(c: number) {
    cloth = c;
    burst(lampX(c), 172, 12, HEX[c], 34, 60, 1, 0.6);
    hooks.ui({ lit: c + 1, words });
  }
  /** よい かねの あとの、小さな できごと */
  function event(k: Act) {
    act = { k, t };
    if (k === "owl") {
      snd()?.hoot();
      pop("ホーッ", 130, 34, 9, "#ffffff", 1.5);
    } else if (k === "cat") {
      pop("ニャ？", 121, 124, 9, "#ffffff", 1.4);
      ring("pop", 0.1, [19, 23], 0.09);
    } else if (k === "roof")
      later(0.62, () => {
        snd()?.puff(1.3);
        burst(headX, 119, 14, "#ffffff", 30, 90, 2, 0.6);
      });
    else if (k === "comet") ring("chip", 0.07, [31, 28, 24, 19], 0.06);
    else if (k === "bunny") ring("pop", 0.08, [7, 12, 16], 0.22);
    else if (k === "moon") ring("bell", 0.08, [19, 24], 0.2, 0.9);
    else {
      town = true;
      ring("box", 0.09, [12, 16, 19, 24], 0.16);
    }
  }

  /* ── さいごの けしき・108 回め ── */

  function reward(id: SecretId, key: Paid, coins: number) {
    const first = !getRec().paid.includes(key);
    if (first) changeRec((r) => ({ paid: [...r.paid, key] }));
    if (!first && getSaved().found[id]) return;
    owe.push({
      k: id,
      f: () => {
        unlock(id);
        if (first) addCoins(coins);
      },
    });
  }
  /** ごほうびを わたす（k が なければ ぜんぶ） */
  function pay(k?: string) {
    for (const o of owe.filter((x) => !k || x.k === k)) {
      owe.splice(owe.indexOf(o), 1);
      o.f();
    }
  }
  function finale() {
    stage = "finale";
    finAt = t;
    talk = null;
    hooks.ui({ step: "show" });
    HEX.forEach((c, i) =>
      later(i * 0.14, () => {
        wave(c, 4, 1);
        burst(lampX(i), 168, 6, c, 34, 70, 1, 0.7);
      }),
    );
    ring("bell", 0.16, SCALE, 0.14);
    ring("box", 0.2, [12, 16, 19, 24], 0.09, 1.25);
    shout = { s: "ぜんぶ 色に なった！", x: 80, y: 47, size: 13.5, c: "#ffe14d", t: t + 0.1, life: 3 };
    hooks.say("8\u00a0この あかりが ぜんぶ ともって、空に オーロラが でたよ！");
    later(0.8, () => pay("joya"));
    later(3.2, () => {
      stage = "done";
      activeAt = t;
      tell(LINES.done[0], 60);
      hooks.ui({ step: "done" });
    });
  }
  function hyaku() {
    stage = "hyaku";
    hyAt = t;
    talk = null;
    hooks.ui({ step: "show" });
    ring("box", 0.12, Array.from({ length: 24 }, (_, i) => SCALE[i % 8] + (i > 15 ? 12 : i > 7 ? 0 : -12)), 0.075, 0.4);
    later(2, () => ring("bell", 0.2, [0, 4, 7, 12, 16, 19, 24], 0.07));
    later(2.9, () => pay("hyakuhachi"));
    later(6.1, () => ring("bell", 0.12, [12, 16, 19, 24, 28], 0.1));
    hooks.say(`${nb(ALL, "回め")}の かね！ ${nb(ALL, "この")} あかりが とんで、しろの 星座に なったよ。`);
    later(7.4, () => {
      [free, activeAt] = [t + 0.2, t];
      stage = "play";
      seiza = true;
      if (lit >= LAMPS) finale();
      else {
        hooks.ui({ step: "ready" });
        tell(LINES.hyaku[0]);
      }
    });
  }
  /** ［もういちど］ */
  function again() {
    if (stage !== "done" || t - activeAt < 0.35) return;
    pay();
    paint();
    stage = "play";
    [lit, miss, weak, free, activeAt] = [0, 0, 0, t + 0.3, t];
    act = talk = shout = moya = null;
    town = want = false;
    words = [];
    lampAt.fill(Infinity);
    starAt.fill(Infinity);
    due.length = flying.length = 0;
    burst(80, 172, 16, "#ffffff", 40, 50, 1, 0.6);
    ring("chip", 0.12, [12, 7, 4, 0], 0.07);
    hooks.ui(UI0);
    hooks.say(`あたらしい あかり ${nb(LAMPS, "こ")}。木を ひいて はなそう。`);
    kick();
  }

  /* ── 止める・つづける ── */

  function rest() {
    window.cancelAnimationFrame(raf);
    raf = 0;
    abort();
    hush();
  }
  /** はじめに 見える ことば（日づけの ひとこと → やりかた） */
  function hello() {
    const quiet = () => stage === "play" && !lit && !pull && !swing && !moya;
    if (!quiet()) return;
    const lines = [...(mode === "misoka" ? LINES.misoka : mode === "dawn" ? LINES.dawn : []), ...LINES.first];
    lines.forEach((s, i) => later(i * 2.3, () => void (quiet() && tell(s, i === lines.length - 1 ? 14 : 2.2))));
  }
  function near() {
    if (art || gone) return;
    const c = cv.getContext("2d");
    const lo = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const l = lo.getContext("2d");
    if (!c || !l) return;
    l.imageSmoothingEnabled = false;
    const none = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
    art = { c, lo, l, back: none, front: none, frame: bake(frame()), spr: new Map(), font: getComputedStyle(cv).fontFamily || "sans-serif" };
    paint();
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, CHARS).then(draw, () => {});
    kick();
  }
  const onVis = () => {
    if (!document.hidden) {
      paint();
      kick();
      return;
    }
    // スマホは タブを かえた まま 閉じられる ことが あるので、ごほうびは ここで わたしておく
    rest();
    pay();
  };
  const onHide = () => pay();
  const onCalm = () => draw();
  mqCalm.addEventListener?.("change", onCalm);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", onHide);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);
  /** さわった（止まって いたら うごきだす） */
  function wake() {
    near();
    held = false;
    activeAt = t;
    pressAt = clock();
    kick();
    return stage === "play" && free < Infinity;
  }

  return {
    near,
    /** ［音を出す］を オフに した（かねは 長く のこるので、すぐ けす） */
    hush,
    /** 白紙の 演出が はじまった */
    hold() {
      held = true;
      rest();
    },
    visible(v: boolean) {
      if (v === seen) return;
      seen = v;
      if (!v) {
        rest();
        pay();
        return;
      }
      held = shown = false;
      activeAt = t;
      paint();
      if (!talk && !due.length) later(0.3, hello);
      kick();
    },
    /** おした。じどうで ひいて いる ときは、はなす */
    press() {
      if (!wake()) return;
      if (pull) {
        if (pull.plan.auto) letGo();
        return;
      }
      auto = false;
      want = true;
      begin();
    },
    /** はなした（off：ページを うごかす ゆびだった） */
    release(off = false) {
      if (off) return abort();
      const quick = clock() - pressAt < 200 || (!!pull && pull.t < 0.15);
      if (want) {
        auto = quick;
        want = quick;
      } else if (pull && !pull.plan.auto) {
        if (quick) self();
        else letGo();
      }
    },
    /** 読み上げソフトなど（おした・はなしたが わからない とき）：1 回めで じどう・2 回めで はなす */
    toggle() {
      if (!wake()) return;
      if (pull) return letGo();
      auto = want = true;
      begin();
    },
    /** ゆびで ひいて いる（この あいだは ページを うごかさない） */
    holding: () => !!pull && !pull.plan.auto && clock() - pressAt > 160,
    again,
    destroy() {
      rest();
      pay();
      gone = true;
      art = null;
      ro?.disconnect();
      mqCalm.removeEventListener?.("change", onCalm);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          state: () => ({ stage, mode, t, lit, miss, weak, armed, want, pull: pull && { t: pull.t, auto: pull.plan.auto, T: pull.plan.t, win: pull.plan.win }, swing: !!swing, word: moya ? wordOf(moya.w) : "", k: moya?.k ?? 0, words, act: act?.k ?? "", talk: talk?.s ?? "", raf: raf > 0, ready: !!art, seen, held, S, R, cost, sound: !!bus, tracked, owe: owe.map((o) => o.k), bits: bits.length, due: due.length, sprites: art?.spr.size ?? 0, rec: getRec() }),
          press: () => {
            near();
            auto = false;
            want = true;
            begin();
            kick();
          },
          auto: () => {
            near();
            auto = want = true;
            begin();
            kick();
          },
          release: letGo,
          /** すぐに けっかを 出す（weak・good・great・slip） */
          hit: (h: Hit) => {
            near();
            if (stage !== "play" || free === Infinity) return stage;
            [free, swing, auto, want] = [0, null, false, true];
            begin();
            if (h === "slip") slip();
            else {
              pull = null;
              want = false;
              played = true;
              swing = { t: 0, d0: h === "weak" ? 8 : LOG.pull, T: 0.24, hit: h };
              hooks.ui({ step: "ready" });
            }
            kick();
            return stage;
          },
          set: (o: { n?: number; lit?: number; clears?: number }) => {
            if (o.n !== undefined || o.clears !== undefined) writeRec({ ...getRec(), n: o.n ?? getRec().n, clears: o.clears ?? getRec().clears });
            for (; o.lit !== undefined && lit < o.lit; lit++) {
              lampAt[lit] = starAt[lit] = t - 5;
              words = [...words, wordOf(WORDS[lit])];
              cloth = lit;
            }
            hooks.ui({ lit, words });
            draw();
          },
          step: (sec: number) => {
            for (let i = Math.round(sec / DT); i > 0; i--) tick();
            draw();
            return stage;
          },
          freeze: (v: boolean) => {
            held = v;
            if (v) window.cancelAnimationFrame(raf);
            raf = 0;
            kick();
          },
          /** 1 まい 描く 時間（ミリ秒） */
          bench: (k: number) => {
            const t1 = clock();
            for (let i = 0; i < k; i++) draw();
            return (clock() - t1) / k;
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

const HOW = "おしている あいだ、しろが 木を ひきます。わが ひかったら はなします。みじかく おすと じどうで ひいて、もう いちど おすと はなします。";

export function SecretJoya() {
  const rec = useRec();
  const { sound } = useSaved();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** いま おしている ゆび（x・y は はじめの 場所・off は ページを うごかす ゆび） */
  const finger = useRef<{ id: number; x: number; y: number; off: boolean } | null>(null);
  /** この click の 前に、おす・はなすを もう うけとった */
  const taken = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (s) => setSaid((x) => (x === s ? `${s} ` : s)),
      show: () => {
        // 箱の 上か 下が かくれていたら、ぜんぶ 見える ように（上の 帯・下の タブの ぶんも。入りきらなければ 上を そろえる）
        const r = boxRef.current?.getBoundingClientRect();
        if (!r) return;
        const flat = window.matchMedia("(orientation: landscape) and (max-height: 500px)").matches;
        const wide = window.innerWidth >= 1024;
        const [lo, hi] = [flat ? 6 : wide ? 76 : 64, window.innerHeight - (wide ? 8 : flat ? 50 : 65)];
        const by = r.top < lo || r.height > hi - lo ? r.top - lo : r.bottom > hi ? r.bottom - hi : 0;
        if (Math.abs(by) > 10) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    const see = (f: (e: IntersectionObserverEntry, io: IntersectionObserver) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1], io), o);
      io.observe(stage);
      return io;
    };
    const eyes = [
      see((e, io) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        if (typeof requestIdleCallback === "function") requestIdleCallback(g.near, { timeout: 400 });
        else setTimeout(g.near, 60);
      }, { rootMargin: "600px 0px" }),
      see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] }),
    ];
    if (typeof IntersectionObserver === "undefined") {
      g.near();
      g.visible(true);
    }
    // ひいて いる あいだだけ、ゆびが ずれても ページを うごかさない（すぐ うごいた ゆびは ページの もの）
    const still = (e: TouchEvent) => void (g.holding() && e.cancelable && e.preventDefault());
    stage.addEventListener("touchmove", still, { passive: false });
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuJoya = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      stage.removeEventListener("touchmove", still);
      if (DEV) delete wnd.__muchuJoya;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!sound) gameRef.current?.hush();
  }, [sound]);

  const done = ui.step === "done";
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || (finger.current && !e.isPrimary)) return;
    primeAudio();
    finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, off: false };
    taken.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめない ブラウザでも、上で はなせば わかる */
    }
    if (!done) gameRef.current?.press();
  };
  const move = (e: ReactPointerEvent) => {
    const f = finger.current;
    if (!f || f.id !== e.pointerId || f.off || e.pointerType === "mouse" || gameRef.current?.holding() || Math.hypot(e.clientX - f.x, e.clientY - f.y) < 14) return;
    f.off = true;
    gameRef.current?.release(true);
  };
  const up = (e: ReactPointerEvent) => {
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    finger.current = null;
    if (e.type === "pointercancel") {
      taken.current = false;
      gameRef.current?.release(true);
      return;
    }
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    if (!f.off && !done) gameRef.current?.release();
  };
  const click = () => {
    const was = taken.current;
    taken.current = false;
    if (done) gameRef.current?.again();
    else if (!was) {
      primeAudio();
      gameRef.current?.toggle();
    }
  };
  const key = (e: ReactKeyboardEvent) => {
    if ((e.key !== " " && e.key !== "Enter") || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.repeat) return;
    primeAudio();
    if (e.type === "keyup") {
      if (taken.current) gameRef.current?.release();
      taken.current = false;
    } else if (done) gameRef.current?.again();
    else {
      taken.current = true;
      gameRef.current?.press();
    }
  };
  /** キーで おした まま ボタンから はなれた */
  const lost = () => {
    if (finger.current || !taken.current) return;
    taken.current = false;
    gameRef.current?.release(true);
  };
  /** 絵を マウスで おしても、つづけて キーで あそべる ように */
  const grab = (e: ReactMouseEvent) => {
    e.preventDefault();
    goRef.current?.focus({ preventScroll: true });
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const label = { ready: "ひいて はなす", pull: ui.auto ? "じどうで ひいてるよ" : "ひっぱってる…", now: ui.auto ? "いま！ もう 1\u00a0回 おす" : "いま！ はなして！", show: "きれいだね", done: "もういちど" }[ui.step];
  const tip = TIPS[rec.clears % TIPS.length];

  return (
    <section className="hm-sec hs-jk" aria-labelledby="hs-jk-h">
      <div className="hm-wrap">
        <h2 id="hs-jk-h" className="hm-h2 px-title">
          じょやの<wbr />かね
        </h2>
        <p className="hm-lead">
          <span className="keep">{"木を ひいて はなすと、"}</span>
          <span className="keep">{"ゴーン！"}</span>
          <span className="keep">{"もやもやを 色に かえよう。"}</span>
        </p>

        <div className="hs-jk-game">
          <div ref={boxRef} className={`hs-jk-box is-${ui.step}`} style={{ "--t": `${ui.wait}s` } as CSSProperties}>
            <div className="hs-jk-bar is-top">
              <p className="hs-jk-lamps" role="img" aria-label={`ともった あかり ${nb(LAMPS, "この")} うち ${nb(ui.lit, "こ")}`}>
                {HEX.map((c, i) => (
                  <i key={c} className={i < ui.lit ? "is-on" : undefined} style={{ "--c": c } as CSSProperties} />
                ))}
              </p>
              <p className="hs-jk-n">
                <small>ぜんぶで</small> <b key={rec.n}>{rec.n}</b>
                {"\u00a0回"}
              </p>
            </div>
            <div ref={stageRef} className="hs-jk-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onMouseDown={grab} onClick={click} onContextMenu={noMenu}>
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`雪の 夜の 小さな お寺。しろが 大きな かねの 木を ひいて いる。ともった あかりは ${nb(ui.lit, "こ")}`} />
            </div>
            <div className="hs-jk-bar">
              <button
                ref={goRef}
                type="button"
                className="hs-jk-go"
                aria-disabled={ui.step === "show" || undefined}
                aria-describedby="hs-jk-how"
                onPointerDown={down}
                onPointerUp={up}
                onPointerCancel={up}
                onClick={click}
                onKeyDown={key}
                onKeyUp={key}
                onBlur={lost}
                onContextMenu={noMenu}
              >
                <span>{label}</span>
              </button>
            </div>
          </div>

          <div className="hs-jk-side">
            <SoundSwitch />
            <p className="hs-jk-tap">
              <span className="keep">{"ちょんと おすと、"}</span>
              <span className="keep">{"しろが じぶんで ひくよ。"}</span>
            </p>
            <div className="hs-jk-list">
              <p className="hs-jk-cap">{"色に なった もやもや"}</p>
              <ol>
                {HEX.map((c, i) => (
                  <li key={c} className={ui.words[i] ? "is-on" : undefined} style={{ "--c": c } as CSSProperties}>
                    {ui.words[i] ? (
                      ui.words[i].split(" ").map((w, k) => (
                        <span key={k} className="keep">
                          {w}
                        </span>
                      ))
                    ) : (
                      <span className="sr-only">{"これから"}</span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
            <p className="hs-jk-tip">
              <b>まめちしき</b>
              {tip.map((s) => (
                <span key={s} className="keep">
                  {s}
                </span>
              ))}
            </p>
          </div>
        </div>
        <p id="hs-jk-how" className="sr-only">
          {HOW}
        </p>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
