"use client";

/*
 * しろと もちつき（ひみつのホーム）。v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * 横から 見た うす と おもち。あなた（左）が きねで「ぺったん！」、しろ（右に すわる）が ぬれた 手で「へいっ！」と かえす。時間と きまりは secret-mochi-engine.ts
 * - 太鼓の「トン」と、上の 小さな 道（これから くる 拍）を はねる 白い 玉で 拍が わかる。きねの しるしの 拍で おす（遊ぶ所の どこでも・スペース・Enter・［ぺったん！］）。
 *   しろの 手の しるしの 拍は まつ。しろの 手が うすの 中に ある ときに おすと「あぶない！」（しろは さっと 手を ひく。けがは しない）
 * - 1 回 ごとに ぴったり・いいね・はやい・おそい（おさなかったら おっと）。いいね 以上 8 回で おもちが 1 つ できて、その 回の 色（白い バンダナの 8 色。
 *   1 つ目 あか … 8 つ目 ピンク）に そまり、右の 三方に のる。8 つで かがみもちの できあがり（てっぺんに みかん）
 * - はやさ 3 つ：ゆっくり（きほんの ふしだけ。はばも ひろい）・ふつう・はやい（ときどき ぺったん・ぺったん と、しろの へいっ・へいっ＝あなたは おやすみ）
 * - れんぞく：ぴったり・いいね が つづいた 数。はやい・おそい・おっと・あぶない で 0 に もどる（もう ついた 拍の 2 回目の おしは 数えない）
 * - ごほうび（どれも その 字が 出て 0.8 秒あと。それより 早く ページを はなれたら その とき）：
 *   この ページで はじめて おもちが できた → きょうの おねがい track("mochi")・れんぞく 30 → ひみつ unlock("mochi")・
 *   8 つ（1 そろい）できた → 夢中コイン addCoins(1)（1 日 3 回まで）
 * - 音（［音を出す］の 人だけ）：拍の トン・しろの ぴちゃ は Web Audio の 時計で 先に 予約（音が 耳に とどく おくれの 分 早める＝絵と 音が そろう）。
 *   きねの 音は おした とき。おもちが できると その 色の 音で チン（ド〜たかい ド）
 * - 記録は その端末だけ（localStorage の muchu-mochi。{ v: 1, best, total, sets: { slow, normal, fast }, level, coinDay, coinN }）。残せない ブラウザでも 遊べる
 * - コマを 回すのは 遊んでいる あいだだけ。ほかの タブ・白紙の 演出・遊ぶ所が かくれたら 止める（つぎの 拍の 前に かけ声 3 拍を 入れて、おすと つづき）。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuMochi（peek・start・press・auto(ずれ)・made(数)・streak(数)・hold・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { BASIC, COUNT_IN, GOAL, handOf, isGood, LEVELS, LV, NEED, phraseOf, pullBack, resolve, SET, zoneOf, type Judge, type Level, type Slot } from "./secret-mochi-engine";
import { audioReady, makeBus, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-mochi.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLOR = ["あか", "オレンジ", "きいろ", "みどり", "みずいろ", "あお", "むらさき", "ピンク"] as const;
const NAVY = "#1f2547";
const SUB: Record<Level, string> = { slow: "はじめは ここ", normal: "ぺったん・ぺったん", fast: "こうそく もちつき" };
const hex = (c: string) => parseInt(c.slice(1), 16);
const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((s, k) => s | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);
/** ImageData の 1 マス（ABGR） */
const abgr = (c: number) => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (u: number) => u * u * (3 - 2 * u);
/** 字の 色（こい 色＝赤・青・紫は 少し 明るく） */
const lite = (i: number) => (i === 0 || i === 5 || i === 6 ? `#${mix(hex(HEX[i]), 0xffffff, 0.35).toString(16).padStart(6, "0")}` : HEX[i]);
/** おした 時の おくれ（指が ふれてから 知らせまで。秒）。bias：その 人と 端末の くせ（ついた ずれから 少しずつ。この ページの あいだ おぼえる） */
const OFFSET = 0.02;
let bias = 0;
/** この ページで もう おもちが できたか（きょうの おねがいは 1 回） */
let tracked = false;

/* ───── その端末だけの記録（localStorage の muchu-mochi） ───── */

const KEY = "muchu-mochi";
type Rec = { v: 1; best: number; total: number; sets: Readonly<Record<Level, number>>; level: Level; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, best: 0, total: 0, sets: { slow: 0, normal: 0, fast: 0 }, level: "slow", coinDay: "", coinN: 0 };
/** かがみもちの コイン（1 日 この 回数まで） */
const COIN_MAX = 3;
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, hi) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const s = (o.sets && typeof o.sets === "object" ? o.sets : {}) as Record<string, unknown>;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return {
      v: 1, best: num(o.best, 99999), total: num(o.total, 9999999), sets: { slow: num(s.slow, 99999), normal: num(s.normal, 99999), fast: num(s.fast, 99999) },
      level: LEVELS.find((x) => x === o.level) ?? "slow", coinDay: day, coinN: day ? num(o.coinN, COIN_MAX) : 0,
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

/* ───── 絵（canvas。240 × 150 マスの 紙に 描いて、のばして 見せる） ───── */

const [W, H, FLOOR, BAND] = [240, 150, 140, 30];
/** 上の 道：いまの 所（x）・1 拍の はば・しるしの まん中の 高さ */
const [NX, SP, LY] = [24, 24, 20];
/** うす（まん中・ふち。おもちの 下も ここ）・たなの 三方（まん中・上）・人の 絵の 大きさ（1 マスを 3 マスに） */
const [UX, RIM, KX, KT, SC] = [118, 114, 217, 80, 3];
/** きね：にぎる 所（つく とき・ふりあげ）・柄の 長さ・むき（つく・かまえ・ふりあげ） */
const [G_HIT, G_UP] = [[64, 110], [56, 98]] as const;
const KL = 49;
const TH = { hit: -0.32, rest: -1.15, up: -2.1 };
/** あなたの 肩・しろの 肩と 手（うすの 中・おけの 上） */
const [YS, SH, HAND_IN, HAND_OUT] = [[50, 121], [170, 127], [124, 102], [151, 121]] as const;
type Pal = Record<"paper" | "rule" | "band" | "spot" | "floor" | "weave" | "ink" | "white" | "light" | "wood" | "woodD" | "hollow" | "water" | "hair" | "gray", number>;
const LIGHT: Pal = {
  paper: 0xffffff, rule: 0xe3eef9, band: 0xf2f5fa, spot: 0xfff3c4, floor: 0xeed49c, weave: 0xd9b979, ink: 0x1f2547, white: 0xffffff, light: 0xc9d3e6,
  wood: 0xc99a52, woodD: 0x8a5a22, hollow: 0x6b4520, water: 0x7fd0f5, hair: 0x3b3f4f, gray: 0x8a93ab,
};
const DARK: Pal = { ...LIGHT, paper: 0xe9edf5, rule: 0xd7e1f0, band: 0xdde4ef, floor: 0xd6bf94, white: 0xf5f7fb };
/** あなた（おかっぱの 紙の 子。右むき。白い はちまき） */
const YOU = [
  "....kkkkkkkkk.....", "...kddddddddddk...", "..kddddddddddddk..", "..kddddddddddddk..", ".kkwwwwwwwwwwwwk..", "kwkdddkkkkkkkkkk..",
  ".kkdddwwwwwwwwwk..", "..kdddwwwwkwwkwk..", "..kdddwwwwkwwkwk..", "..kdddwwwwwwwwwk..", "..kdddwwwwwkkwwk..", "...kkwwwwwwwwwwk..",
  "....kwwwwwwwwwwk..", "....krrrrrrrrrrk..", "....kkkkkkkkkkkk..", "......k....k......", "......k....k......", ".....kk....kk.....",
];
const withFace = (f: Record<number, string>) => SPRITES.shiro.map((r, i) => f[i] ?? r);
/** しろの かお（ふつう・にこにこ・びっくり）。すわって いるので 足は 描かない */
const SHIRO = [
  SPRITES.shiro,
  withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwhwwwwwwhwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." }),
  withFace({ 6: "kwk.kwwwwwwwwwwk.k", 7: ".k..kwkkwwwwkkwk.k", 8: "....kwkkwwwwkkwkk.", 10: "....kwhwwkkwwhwk..", 11: "...kkwwwwkkwwwwk..", 12: "..k.kwwwwwwwwwwk.." }),
].map((rows) => rows.slice(0, 15));
/** 道の しるし（7 × 7）：きね（あなたが つく）と 手（しろが かえす） */
const KINE_G = ["kkkkkkk", "kttttTk", "kkkkkkk", "...k...", "...k...", "...k...", "...k..."];
const HAND_G = [".k.k.k.", "kwkwkwk", "kwkwkwk", "kwwwwwk", "kwwwwwk", ".kwwwk.", "..kkk.."];
/** おもちの つぶつぶ（はじめは 24 こ。つくほど へる）。決まった ばらつき */
const GRAINS = Array.from({ length: 24 }, (_, i) => [((i * 0.618034) % 1) * 1.6 - 0.8, 0.2 + ((i * 0.381966 + 0.13) % 1) * 0.6] as const);
const LABEL = ["いち", "に", "の"] as const;
const WORD: Record<Judge, readonly [string, string]> = {
  perfect: ["ぴったり！", "#f7d03a"], good: ["いいね！", "#5fbe85"], early: ["はやい", "#7fd0f5"], late: ["おそい", "#b6a9ff"], miss: ["おっと", "#c9d3e6"], danger: ["あぶない！", "#ff8f7f"],
};

type Phase = "ready" | "play" | "over";
type Result = { made: number; run: number; record: boolean; coin: boolean; level: Level; set: boolean };
type Ui = { phase: Phase; held: boolean; level: Level | null; prog: number; made: number; streak: number; result: Result | null; tip: boolean; games: number };
const UI0: Ui = { phase: "ready", held: false, level: null, prog: 0, made: 0, streak: 0, result: null, tip: false, games: 0 };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; n?: number; drop?: boolean; conf?: [number, number, number][] };
type Game = ReturnType<typeof createGame>;
type Art = { c: CanvasRenderingContext2D; pix: CanvasRenderingContext2D; img: ImageData; px: Uint32Array; bg: Uint32Array; grid: Int8Array; font: string; p: Pal };

/** その 時刻（performance.now の ミリ秒）に 耳に とどく、音の 時計の 時刻（出口の おくれの 分 早める） */
function acAt(ctx: AudioContext, perfMs: number) {
  const fall = ctx.currentTime + (perfMs - clock()) / 1000 - (Number(ctx.outputLatency) || 0) - (Number(ctx.baseLatency) || 0);
  try {
    const o = ctx.getOutputTimestamp?.();
    if (o?.contextTime && o.performanceTime) {
      const t = o.contextTime + (perfMs - o.performanceTime) / 1000;
      if (Math.abs(t - fall) < 0.25) return t;
    }
  } catch {
    /* 時計の 対応が ない ブラウザ */
  }
  return fall;
}
/** 拍の 音の 出口（こだまを 通さない。拍が にじまない ように）。音の 時計は ひみつの ホームと 同じ もの */
type Voice = { ctx: AudioContext; out: GainNode };
function openVoice(): Voice | null {
  const b = makeBus();
  if (!b) return null;
  const ctx = b.node.context as AudioContext;
  b.node.disconnect();
  const out = ctx.createGain();
  out.gain.value = 0.5;
  out.connect(ctx.destination);
  return { ctx, out };
}
function closeVoice(v: Voice) {
  const now = v.ctx.currentTime;
  v.out.gain.cancelScheduledValues(now);
  v.out.gain.setValueAtTime(v.out.gain.value, now);
  v.out.gain.linearRampToValueAtTime(0, now + 0.08);
  window.setTimeout(() => v.out.disconnect(), 300);
}
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
/** 音を 作る（at は 音の 時計）。ton：太鼓（C は かけ声の カッ）・peta：きねが おもちに・picha：しろの ぬれた 手。スマホの 小さな スピーカーでも 聞こえる 高さ */
function sfx({ ctx, out }: Voice, kind: "ton" | "ka" | "peta" | "picha", at: number, v: number): AudioScheduledSourceNode[] {
  const env = (g: GainNode, peak: number, dec: number) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dec);
  };
  const osc = (f0: number, f1: number, dur: number, peak: number, type: OscillatorType = "sine") => {
    const [o, g] = [ctx.createOscillator(), ctx.createGain()];
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur * 0.6);
    env(g, peak, dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.02);
    return o;
  };
  const noise = (type: BiquadFilterType, f: number, q: number, dur: number, peak: number) => {
    let buf = noises.get(ctx);
    if (!buf) {
      buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = rand() * 2 - 1;
      noises.set(ctx, buf);
    }
    const [s, bq, g] = [ctx.createBufferSource(), ctx.createBiquadFilter(), ctx.createGain()];
    s.buffer = buf;
    [bq.type, bq.frequency.value, bq.Q.value] = [type, f, q];
    env(g, peak, dur);
    s.connect(bq).connect(g).connect(out);
    s.start(at);
    s.stop(at + dur + 0.02);
    return s;
  };
  if (kind === "ton") return [osc(230, 120, 0.18, 0.5 * v, "triangle"), noise("bandpass", 1300, 1.1, 0.03, 0.14 * v)];
  if (kind === "ka") return [osc(980, 820, 0.06, 0.22 * v), noise("bandpass", 2600, 2, 0.03, 0.2 * v)];
  if (kind === "peta") return [osc(170, 70, 0.17, 0.7 * v, "triangle"), noise("lowpass", 1300, 0.9, 0.08, 0.45 * v), osc(620, 300, 0.03, 0.14 * v)];
  return [noise("bandpass", 3200, 2, 0.09, 0.32 * v), osc(1700, 2900, 0.045, 0.06 * v, "triangle")];
}

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: Art | null = null;
  let [S, gone, baked, held, seen, cost] = [1, false, "", false, true, 0];
  let level: Level = getRec().level;
  let phase: Phase = "ready";
  let slots: Slot[] = [];
  /** from：判定を さがし はじめる 拍・passed：もう 来た 拍の 数・nextY：つぎに つく 拍の 時 */
  let [from, passed, phraseN, prevPhrase, nextY] = [0, 0, 0, BASIC, Infinity];
  /** 遊びの 時計（秒）：pBase（ミリ秒）の とき sBase。止めた あいだは すすまない */
  let [sBase, pBase, sNow] = [0, 0, 0];
  let [prog, made, streak, run, missRow, flip, best0, closing, overAt, raf, payT, games] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  /** きねが あたった 時と その 前の むき・おもちを かえした 時・できた 時と 色・しろの かお（0 ふつう 1 にこにこ 2 びっくり）と その おわり */
  let swing = { t: -9, from: TH.rest };
  let turnT = -9;
  let done = { t: -9, k: 0 };
  let face = { f: 0, until: -9 };
  let fx: Fx[] = [];
  const owe = { track: false, unlock: false, coin: false };
  let voice: Voice | null = null;
  const sched = new Set<Slot>();
  const nodes = new Map<Slot, AudioScheduledSourceNode[]>();
  /** 確かめる用：auto（その 拍の ちょうど + e 秒で おす。k は Y か S）・おした 数と さいごの きまり */
  let auto: { e: number; k: "Y" | "S" } | null = null;
  let [pounds, lastJ] = [0, ""];
  const lv = () => LV[level];
  const songAt = (perf: number) => (held || phase === "ready" ? sBase : sBase + (perf - pBase) / 1000);
  const color = () => made % SET;

  /* ── 拍を つくる ── */

  function more() {
    const p = phraseOf(level, phraseN++, rand, prevPhrase);
    prevPhrase = p;
    let t = slots[slots.length - 1]?.t ?? 0;
    for (const k of p) slots.push({ k: k === "Y" ? "Y" : "S", t: (t += lv().b), j: null });
  }
  /** かけ声 3 拍を k 番目の 前に 入れて、それから あとを ずらす（はじめと、止めた とき） */
  function countIn(k: number, s: number) {
    const [b, lead] = [lv().b, 0.45];
    const shift = s + lead + COUNT_IN * b - (slots[k]?.t ?? s + lead + COUNT_IN * b);
    for (let i = k; i < slots.length; i++) slots[i].t += shift;
    slots.splice(k, 0, ...Array.from({ length: COUNT_IN }, (_, c): Slot => ({ k: "C", t: s + lead + c * b, j: null })));
    [passed, from] = [k, Math.min(from, k)];
  }
  /** はじめる 前に 見せる 道（その はやさの はじめの ふし） */
  function preview() {
    [slots, from, passed, phraseN, prevPhrase, sBase, nextY] = [[], 0, 0, 0, BASIC, 0, Infinity];
    more();
    countIn(0, -0.45);
  }

  /* ── 音 ── */

  function stopAudio() {
    if (voice) closeVoice(voice);
    voice = null;
    sched.clear();
    nodes.clear();
  }
  function tapSound(j: Judge | null) {
    if (!getSaved().sound) return;
    if (!voice && audioReady()) voice = openVoice();
    if (voice) sfx(voice, "peta", voice.ctx.currentTime + 0.002, j === "danger" ? 0.5 : 1);
    if (j === "perfect") ring("pop", 0.22, [SCALE[color()] + 12]);
    if (j === "danger") ring("swish", 0.3, [0]);
  }
  /** これから 0.35 秒（と 音の おくれ）の 拍の 音を 予約 */
  function schedule(s: number) {
    if (!getSaved().sound) return void (voice && stopAudio());
    if (!voice && audioReady()) voice = openVoice();
    if (!voice) return;
    const { ctx } = voice;
    const look = 0.35 + (Number(ctx.outputLatency) || 0);
    for (let i = passed; i < slots.length && slots[i].t <= s + look; i++) {
      const x = slots[i];
      if (sched.has(x)) continue;
      sched.add(x);
      const at = acAt(ctx, pBase + (x.t - sBase) * 1000);
      if (at < ctx.currentTime) continue;
      sfx(voice, x.k === "C" ? "ka" : "ton", at, x.k === "S" ? 0.45 : 0.7);
      if (x.k === "S" && x.out === undefined) nodes.set(x, sfx(voice, "picha", at, 1));
    }
  }

  /* ── 描く ── */

  const say = (s: string, x: number, y: number, c: string, big = false) => fx.push({ t: sNow, x, y, s, c, big });
  const spark = (x: number, y: number, c: string, n = 10, drop = false) => !calm() && fx.push({ t: sNow, x, y, c, n, drop });
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    S = cv.width / W;
    draw();
  }
  /** うごかない 所（道の 帯・紅白の 幕・かべ・ござ・うす・おけ・三方）。テーマが かわった ときだけ */
  function paper(p: Pal) {
    const bg = new Uint32Array(W * H);
    const P = (x: number, y: number, c: number) => x >= 0 && y >= 0 && x < W && y < H && (bg[y * W + x] = abgr(c));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const curtain = y === BAND + 1 ? p.ink : y > BAND + 10 + ((x >> 3) % 2) ? p.paper : (x >> 3) % 2 ? hex(HEX[0]) : p.white;
        const floor = y === FLOOR ? mix(p.floor, p.ink, 0.5) : (x + (y % 2) * 2) % 4 === 0 ? p.weave : p.floor;
        P(x, y, y < BAND ? ((x - NX) ** 2 + (y - LY) ** 2 <= 90 ? p.spot : p.band) : y === BAND ? p.ink : y < BAND + 13 ? curtain : y < FLOOR ? (y % 12 === 6 ? p.rule : p.paper) : floor);
      }
    // うす（上が ひろく、まん中が くびれ、下が すこし ひろい。木の すじ）
    for (let y = RIM; y < FLOOR; y++) {
      const k = (y - RIM) / (FLOOR - RIM);
      const hw = Math.round(27 - 5 * Math.sin(k * Math.PI) + (k > 0.85 ? 1 : 0));
      for (let x = UX - hw; x <= UX + hw; x++)
        P(x, y, x === UX - hw || x === UX + hw || y === FLOOR - 1 ? p.ink : y === RIM + 3 ? mix(p.wood, p.ink, 0.3) : (x - UX + 40) % 8 === 0 ? p.woodD : p.wood);
    }
    for (let x = UX - 27; x <= UX + 27; x++) {
      P(x, RIM, p.ink);
      P(x, RIM + 1, Math.abs(x - UX) < 25 ? p.hollow : p.ink);
    }
    // 手水の おけ（しろの 前。水が 少し 見える）
    for (let y = 127; y < FLOOR; y++) for (let x = 146; x <= 161; x++) P(x, y, x === 146 || x === 161 || y === FLOOR - 1 || y === 127 ? p.ink : y === 128 ? p.water : y === 133 ? p.woodD : p.wood);
    // かべの たなと 三方（できた おもちを かさねる）
    for (let y = KT + 8; y <= KT + 16; y++)
      for (let x = 192; x < W; x++) if (y <= KT + 10 || x === 200 || x === 201 || x === 232 || x === 233) P(x, y, y === KT + 8 || y === KT + 10 || x === 192 || (y > KT + 10 && (x === 200 || x === 233)) ? p.ink : p.woodD);
    for (let y = KT; y < KT + 8; y++) {
      const hw = y < KT + 3 ? 16 : 12;
      for (let x = KX - hw; x <= KX + hw; x++) P(x, y, x === KX - hw || x === KX + hw || y === KT || y === KT + 2 ? p.ink : y > KT + 3 && Math.abs(x - KX) < 4 ? p.woodD : p.wood);
    }
    return bg;
  }
  /** 人の 絵（18 × 15〜18。f：しろの かお。-1 は あなた） */
  const figs = new Map<string, Uint32Array>();
  function figure(f: number, p: Pal) {
    const key = `${f}${p === DARK ? 1 : 0}`;
    const hit = figs.get(key);
    if (hit) return hit;
    const pal: Record<string, number> = { k: p.ink, w: p.white, l: p.light, d: p.hair, r: hex(HEX[0]), h: hex(HEX[7]) };
    const rows = f < 0 ? YOU : SHIRO[f];
    const out = new Uint32Array(18 * rows.length);
    rows.forEach((r, y) => [...r].forEach((ch, x) => pal[ch] !== undefined && (out[y * 18 + x] = abgr(pal[ch]))));
    figs.set(key, out);
    return out;
  }
  function text(s: string, x: number, y: number, size: number, fill: string, alpha = 1) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(11, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(2, Math.round(px * 0.2)), strokeStyle: NAVY, fillStyle: fill, globalAlpha: alpha });
    const half = c.measureText(s).width / 2 + 4;
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    const Y = Math.min(cv.height - px * 0.7, Math.max(px * 0.7, y * S));
    c.strokeText(s, X, Y);
    c.fillText(s, X, Y);
    c.globalAlpha = 1;
  }
  /** きねの むき（つく 拍が ちかづくと ふりあげる。ついた あとは もどる） */
  function kineTh(s: number) {
    let th = TH.rest;
    if (phase === "play" && !closing && !held && nextY < Infinity) {
      const lead = Math.min(0.42, 0.85 * lv().b);
      th = lerp(TH.rest, TH.up, ease(clamp((s - (nextY - lead)) / (lead - 0.04))));
    }
    const k = s - swing.t;
    return k >= 0 && k < 0.3 ? (k < 0.04 ? TH.hit : lerp(TH.hit, th, ease(clamp((k - 0.04) / 0.22)))) : th;
  }
  /** しろの 手の 入り（0 おけ・1 うすの 中）と、こねる ずれ */
  function handAt(s: number): [number, number] {
    let [amt, wig] = [0, 0];
    for (let i = Math.max(0, from - 2); i < slots.length && slots[i].t < s + 1; i++) {
      if (slots[i].k !== "S") continue;
      const [a, z] = handOf(slots, i, lv());
      const m = s < a ? (s - (a - 0.09)) / 0.09 : s <= z ? 1 : 1 - (s - z) / (slots[i].out !== undefined ? 0.05 : 0.12);
      if (m > amt) [amt, wig] = [m, s >= a && s <= z ? Math.sin(((s - slots[i].t) / lv().d) * Math.PI) : 0];
    }
    return [ease(clamp(amt)), wig];
  }
  function draw() {
    if (!art || S < 0.2) return;
    const t0 = clock();
    if (baked !== `${mqDark.matches}`) {
      baked = `${mqDark.matches}`;
      art.p = mqDark.matches ? DARK : LIGHT;
      art.bg = paper(art.p);
    }
    const s = sNow;
    const { c, pix, img, px, p, grid } = art;
    px.set(art.bg);
    const put = (x: number, y: number, col: number) => x >= 0 && y >= 0 && x < W && y < H && (px[(y | 0) * W + (x | 0)] = col);
    const ink = abgr(p.ink);
    const disc = (cx: number, cy: number, r: number, fill: number, edge = ink) => {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * 0.6) put(cx + i, cy + j, i * i + j * j > (r - 1) ** 2 + (r - 1) * 0.6 ? edge : fill);
    };
    const glyph = (rows: readonly string[], x0: number, y0: number, wood: number) =>
      rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== "." && put(x0 + x, y0 + y, ch === "k" ? ink : ch === "w" ? abgr(p.white) : ch === "T" ? abgr(p.woodD) : wood)));
    const blit = (spr: Uint32Array, rows: number, x0: number, y0: number, flipX: boolean) => {
      for (let i = 0; i < 18 * rows; i++) {
        if (!spr[i]) continue;
        const [X, Y] = [x0 + SC * (flipX ? 17 - (i % 18) : i % 18), y0 + SC * Math.floor(i / 18)];
        for (let k = 0; k < SC * SC; k++) put(X + (k % SC), Y + Math.floor(k / SC), spr[i]);
      }
    };
    const b = lv().b;
    const col = color();

    // 上の 道：これから くる 拍（きね＝あなた・手＝しろ・点＝かけ声）と、はねる 玉
    for (let i = Math.max(0, from - 4); i < slots.length && phase !== "over" && !closing; i++) {
      const x = slots[i];
      const cx = Math.round(NX + ((x.t - s) / b) * SP);
      if (cx > W + 8) break;
      if (cx < -8) continue;
      if (x.k === "C") {
        disc(cx, LY, 2, abgr(p.light), abgr(p.gray));
        continue;
      }
      const off = x.k === "Y" ? !!x.j && !isGood(x.j) : x.j === "danger";
      const rim = abgr(x.k === "Y" ? (off ? p.light : hex(HEX[col])) : x.j === "danger" ? hex(HEX[0]) : p.water);
      const inner = x.k === "Y" && isGood(x.j) ? rim : abgr(p.white);
      disc(cx, LY, 7, rim);
      disc(cx, LY, 5, inner, inner);
      glyph(x.k === "Y" ? KINE_G : HAND_G, cx - 3, LY - 3, abgr(off ? p.light : p.wood));
      if (x.j === "perfect") for (const [dx, dy] of [[-8, -6], [8, -6], [0, -9], [-9, 2], [9, 2]]) put(cx + dx, LY + dy, abgr(hex(HEX[2])));
    }
    {
      const k = Math.min(Math.max(passed, 1), slots.length - 1);
      const [ta, tb] = [slots[k - 1]?.t ?? s - b, slots[k]?.t ?? s + b];
      const u = phase === "play" && !held && !closing ? clamp((s - ta) / Math.max(0.05, tb - ta)) : 0;
      const by = Math.round(LY - 10 - 8 * 4 * u * (1 - u));
      disc(NX, by, 3, abgr(p.white));
      if (u < 0.08 || u > 0.92) for (const dx of [-4, 4]) put(NX + dx, by, ink);
    }

    // たなの かがみもち（できた じゅん。下から 大きい じゅん）と、とんでいる おもち
    const flyU = (s - done.t - 0.12) / 0.45;
    const onPlate = Math.min(SET, made - (made > 0 && flyU < 1 ? 1 : 0));
    const tier = (i: number) => KT - 4 - 3 * i;
    for (let i = 0; i < onPlate; i++) {
      const hw = Math.round(13 - i);
      const cc = hex(HEX[i]);
      for (let y = tier(i); y < tier(i) + 4; y++)
        for (let x = KX - hw; x <= KX + hw; x++) {
          const [side, cap] = [x === KX - hw || x === KX + hw, y === tier(i) || y === tier(i) + 3];
          if (!(side && cap)) put(x, y, abgr(side || cap ? p.ink : y === tier(i) + 1 ? mix(cc, 0xffffff, 0.45) : cc));
        }
    }
    if (onPlate >= SET && phase === "over") {
      disc(KX, tier(SET) - 2, 4, abgr(hex(HEX[1])));
      for (const [dx, dy, cc] of [[0, -7, 0x2f8f57], [1, -7, 0x2f8f57], [2, -8, 0x2f8f57], [-2, -3, 0xffffff]]) put(KX + dx, tier(SET) + dy, abgr(cc));
    }
    if (flyU > 0 && flyU < 1) {
      const [X, Y] = [Math.round(lerp(UX, KX, flyU)), Math.round(lerp(RIM - 8, tier(done.k) + 1, flyU) - 26 * 4 * flyU * (1 - flyU))];
      for (let j = -3; j <= 3; j++) for (let i = -6; i <= 6; i++) if (i * i * 0.25 + j * j <= 9.5) put(X + i, Y + j, abgr(i * i * 0.25 + j * j > 6 ? p.ink : hex(HEX[done.k])));
    }

    // うすの おもち（ついた あとは つぶれて もどる・しろが かえすと よれて、つぶつぶが 入れかわる・できたら その 色）
    {
      const k = s - done.t;
      const show = k < 0.12 ? 2 : k < 0.3 ? 0 : 1;
      if (show) {
        const ks = s - swing.t;
        const sq = ks >= 0 && ks < 0.32 ? (ks < 0.05 ? 1 : Math.exp(-(ks - 0.05) * 11) * Math.cos((ks - 0.05) * 26)) : 0;
        const fold = s - turnT >= 0 && s - turnT < 0.3 ? Math.sin(((s - turnT) / 0.3) * Math.PI) * 5 : 0;
        const [h, hw] = [11 * (1 - 0.45 * sq), 22 * (1 + 0.2 * sq)];
        const cc = show === 2 ? hex(HEX[done.k]) : p.white;
        const top = Math.floor(RIM - h);
        for (let y = top; y <= RIM; y++) {
          const v = (RIM - y) / h;
          const w = Math.round(hw * Math.sqrt(Math.max(0, 1 - v * v)));
          const dx = Math.round(fold * v);
          for (let x = UX - w + dx; x <= UX + w + dx; x++) put(x, y, abgr(x === UX - w + dx || x === UX + w + dx || y === top ? p.ink : y >= RIM - 1 ? mix(cc, p.light, 0.6) : cc));
        }
        if (show === 1) {
          for (let i = 0, n = Math.ceil(((NEED - prog) / NEED) * GRAINS.length); i < n; i++) {
            const [gu, gv] = GRAINS[i];
            const [x, y] = [Math.round(UX + (flip ? -gu : gu) * hw * Math.sqrt(1 - gv * gv) + fold * gv), Math.round(RIM - gv * h)];
            put(x, y, abgr(p.light));
            put(x + 1, y, abgr(p.light));
          }
          for (const dx of [-9, -8, -7]) put(UX + dx, top + 2, abgr(p.white));
        }
      } else {
        // あたらしい ごはんが ふってくる
        const y0 = Math.round(RIM - 9 - 22 * (1 - clamp((k - 0.12) / 0.18)));
        for (let j = 0; j < 8; j++) for (let i = -14 + j; i <= 14 - j; i++) put(UX + i, y0 + 7 - j, abgr(i === -14 + j || i === 14 - j || j === 7 ? p.ink : (i + j) % 3 ? p.white : p.light));
      }
    }

    // あなたと きね（ふりあげ → おすと ふりおろす。柄と 頭は 1 マスずつ しらべて 描く）
    const kk = s - swing.t;
    const th = kineTh(s);
    const gu = clamp((TH.hit - th) / (TH.hit - TH.up));
    const g = [lerp(G_HIT[0], G_UP[0], gu), lerp(G_HIT[1], G_UP[1], gu)];
    blit(figure(-1, p), 18, 6, FLOOR - 18 * SC + (kk >= 0 && kk < 0.08 ? 1 : 0), false);
    {
      const [ux, uy] = [Math.cos(th), Math.sin(th)];
      const [vx, vy] = [-uy, ux];
      const cs = [[-2, -3], [-2, 3], [KL + 8, -11], [KL + 8, 11]].map(([a, q]) => [g[0] + ux * a + vx * q, g[1] + uy * a + vy * q]);
      const [ox, oy] = [Math.floor(Math.min(...cs.map((q) => q[0]))) - 1, Math.floor(Math.min(...cs.map((q) => q[1]))) - 1];
      const [bw, bh] = [Math.min(88, Math.ceil(Math.max(...cs.map((q) => q[0]))) + 2 - ox), Math.min(88, Math.ceil(Math.max(...cs.map((q) => q[1]))) + 2 - oy)];
      for (let j = 0; j < bh; j++)
        for (let i = 0; i < bw; i++) {
          const [dx, dy] = [ox + i + 0.5 - g[0], oy + j + 0.5 - g[1]];
          const [a, q] = [dx * ux + dy * uy, dx * vx + dy * vy];
          grid[j * bw + i] = Math.abs(a - KL) <= 7 && Math.abs(q) <= 10 ? (Math.abs(q) > 8.4 ? 3 : q < -4 && q > -7 ? 4 : 2) : a >= -1 && a <= KL - 7 && Math.abs(q) <= 1.6 ? 1 : 0;
        }
      const has = (i: number, j: number) => i >= 0 && j >= 0 && i < bw && j < bh && grid[j * bw + i] > 0;
      const woods = [0, p.woodD, p.wood, mix(p.wood, p.ink, 0.3), mix(p.wood, 0xffffff, 0.35)];
      for (let j = 0; j < bh; j++)
        for (let i = 0; i < bw; i++) {
          const id = grid[j * bw + i];
          if (id) put(ox + i, oy + j, !has(i + 1, j) || !has(i - 1, j) || !has(i, j + 1) || !has(i, j - 1) ? ink : abgr(woods[id]));
        }
      // ふった すじ・うで（肩から 柄の 2 か所へ）
      if (kk >= 0 && kk < 0.07 && !calm())
        for (let a = swing.from; a > TH.hit; a -= 0.04) for (const r of [KL - 8, KL, KL + 8]) put(Math.round(g[0] + Math.cos(a) * r), Math.round(g[1] + Math.sin(a) * r), abgr(mix(p.light, p.paper, (kk / 0.07) * 0.8)));
      for (const at of [0, 11]) {
        const [hx, hy] = [g[0] + ux * at, g[1] + uy * at];
        for (let k = 0; k <= 14; k++) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) put(Math.round(lerp(YS[0], hx, k / 14)) + dx, Math.round(lerp(YS[1], hy, k / 14)) + dy, ink);
        disc(Math.round(hx), Math.round(hy), 3, abgr(p.white));
      }
    }

    // しろ（すわって、ぬれた 手で かえす。あぶない ときは びっくり）と 手
    const [amt, wig] = handAt(s);
    const f = s < face.until ? face.f : 0;
    blit(figure(f, p), 15, 164, FLOOR - 15 * SC, true);
    if (f === 2) for (const [dx, dy] of [[0, 0], [0, 1], [1, 1], [-1, 1], [0, 2], [1, 2], [-1, 2], [0, 3]]) put(212 + dx, 99 + dy, abgr(p.water));
    {
      const [hx, hy] = [Math.round(lerp(HAND_OUT[0], HAND_IN[0], amt) + wig * 4), Math.round(lerp(HAND_OUT[1], HAND_IN[1], amt) - 9 * Math.sin(amt * Math.PI))];
      const arm = (k: number) => [Math.round(lerp(SH[0], hx + 4, k / 16)), Math.round(lerp(SH[1], hy + 3, k / 16))];
      for (let k = 0; k <= 16; k++) for (let d = 0; d < 16; d++) put(arm(k)[0] + (d % 4) - 1, arm(k)[1] + Math.floor(d / 4) - 1, ink);
      for (let k = 0; k <= 16; k++) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(arm(k)[0] + dx, arm(k)[1] + dy, abgr(p.white));
      for (let j = -1; j <= 6; j++)
        for (let i = -1; i <= 8; i++) {
          const [sx, sy] = [i === -1 || i === 8, j === -1 || j === 6];
          if (!(sx && sy)) put(hx + i, hy + j, sx || sy ? ink : abgr((i === 1 || i === 2) && j === 1 ? p.water : p.white));
        }
    }

    // きらきら・しずく・かみふぶき
    for (const e of fx) {
      const age = s - e.t;
      if (e.conf) for (const [vx, vy, ci] of e.conf) put(Math.round(e.x + vx * age), Math.round(e.y + vy * age + 80 * age * age), abgr(hex(HEX[ci])));
      else if (!e.s && e.n && age < 0.45)
        for (let k = 0; k < e.n; k++) {
          const a = (k / e.n) * 6.28 + e.x;
          const r = 3 + age * (e.drop ? 30 : 44);
          put(Math.round(e.x + Math.cos(a) * r), Math.round(e.y + Math.sin(a) * r * (e.drop ? 0.6 : 1) + (e.drop ? 60 * age * age - 8 * age : 0)), abgr(hex(e.c)));
        }
    }
    pix.putImageData(img, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(pix.canvas, 0, 0, cv.width, cv.height);
    for (let i = fx.length - 1; i >= 0; i--) {
      const e = fx[i];
      const age = s - e.t;
      const life = e.conf ? 1.8 : e.s ? (e.big ? 1.2 : 0.7) : 0.45;
      if (age > life || age < -0.5) fx.splice(i, 1);
      else if (e.s) text(e.s, e.x, e.y - (calm() ? 0 : age * (e.big ? 6 : 14)), e.big ? 15 : 10, e.c, clamp((life - age) / (life * 0.35)));
    }
    cost = clock() - t0;
  }

  /* ── 時間 ── */

  const busy = () => (phase === "play" && !held) || fx.length > 0 || sNow - done.t < 0.8 || sNow - swing.t < 0.35;
  function kick() {
    if (raf || !art || gone || held || !seen || document.hidden) return;
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone || held || !seen) return;
    sNow = songAt(now);
    if (phase === "play") step(sNow);
    draw();
    if (busy() && !raf && !held) raf = window.requestAnimationFrame(loop);
  }
  function step(s: number) {
    const L = lv();
    if (auto && !closing)
      for (let i = Math.max(from, auto.k === "S" ? passed - 1 : 0); i < slots.length && slots[i].t < s + 1; i++)
        if (slots[i].k === auto.k && !slots[i].j && (auto.k === "Y" || slots[i].t + auto.e >= s - 0.05)) {
          if (s >= slots[i].t + auto.e) pound(slots[i].t + auto.e, slots[i].t + auto.e);
          break;
        }
    nextY = Infinity;
    for (let i = from; i < slots.length && slots[i].t < s + 3; i++) {
      const x = slots[i];
      if (x.k !== "Y" || x.j || closing) continue;
      if (zoneOf(slots, i, L)[1] < s) {
        x.j = "miss";
        judge("miss", s);
        if (++missRow >= 8) return void hold("rest");
      } else if (nextY === Infinity) nextY = x.t;
    }
    while (passed < slots.length && slots[passed].t <= s) beat(slots[passed++]);
    while (from < passed && slots[from].t < s - 2 * L.b - 0.3) from++;
    if (!closing && slots.length - passed < 16) more();
    if (!closing) schedule(s);
    else if (s >= closing) finish();
  }
  /** 拍が きた：かけ声・しろが かえす */
  function beat(x: Slot) {
    if (closing) return;
    if (x.k === "C") {
      const k = slots.indexOf(x);
      const left = slots.slice(k + 1, k + 3).filter((y) => y.k === "C").length;
      return void say(LABEL[2 - left], W / 2, 70, "#f7d03a", true);
    }
    if (x.k !== "S" || (x.out !== undefined && x.out <= x.t)) return;
    [turnT, flip] = [x.t, flip ^ 1];
    say("へいっ！", 180, 88, "#7fd0f5");
    spark(UX + 8, RIM - 10, HEX[4], 7, true);
  }

  /* ── できごと ── */

  /** τ に ついた（sTap は 絵の 時。real：人が おした＝くせを おぼえる） */
  function pound(tau: number, sTap: number, real = false) {
    const r = closing ? null : resolve(slots, from, tau, lv());
    swing = { t: sTap, from: kineTh(sTap) };
    [pounds, lastJ] = [pounds + 1, r?.j ?? "none"];
    tapSound(r?.j ?? null);
    if (!r) return;
    if (r.j === "danger") {
      pullBack(slots, r.i, tau, lv());
      for (const x of slots.slice(r.i, r.i + 2))
        for (const n of nodes.get(x) ?? [])
          try {
            n.stop();
          } catch {
            /* もう 止まっている */
          }
      [streak, missRow, face] = [0, 0, { f: 2, until: sTap + 0.9 }];
      say(WORD.danger[0], 182, 84, WORD.danger[1], true);
      hooks.ui({ streak });
      hooks.say("あぶない！ しろの 手が ある ときは、まってね。");
      return;
    }
    slots[r.i].j = r.j;
    if (real && Math.abs(r.e) < 0.25) bias = clamp(bias + 0.12 * r.e, -0.04, 0.12);
    missRow = 0;
    judge(r.j, sTap);
  }
  function judge(j: Judge, at: number) {
    say(WORD[j][0], UX, 84, WORD[j][1], j === "perfect");
    if (!isGood(j)) {
      streak = 0;
      return hooks.ui({ streak });
    }
    [streak, prog] = [streak + 1, prog + 1];
    run = Math.max(run, streak);
    if (j === "perfect") spark(UX, RIM - 12, "#f7d03a", 12);
    if (streak === GOAL) {
      owe.unlock = true;
      pay();
      hooks.say(`${nb(GOAL, "かい")} れんぞく！ ひみつ「もちつき名人」を 見つけた！`);
    }
    if (streak % 10 === 0) {
      say(streak >= GOAL ? `${nb(streak, "れんぞく")}！ めいじん！` : `${nb(streak, "れんぞく")}！`, W / 2, 46, "#f7d03a", true);
      ring("chip", 0.14, [12, 16, 19], 0.05);
      face = { f: 1, until: at + 0.8 };
    }
    if (prog >= NEED) mochi(at);
    hooks.ui({ prog, streak, made, tip: false });
  }
  /** おもちが 1 つ できた（その 回の 色に そまって 三方へ） */
  function mochi(at: number) {
    const k = color();
    [made, prog, done, face] = [made + 1, 0, { t: at, k }, { f: 1, until: at + 1 }];
    saveRec({ ...getRec(), total: getRec().total + 1, best: Math.max(getRec().best, run) });
    ring("bell", 0.32, [SCALE[k] + 12], 0, 0.04);
    say("できた！", UX, 64, lite(k), true);
    spark(UX, RIM - 8, HEX[k], 16);
    if (!tracked) {
      [tracked, owe.track] = [true, true];
      pay();
    }
    hooks.say(`${nb(made, "こ")}めの おもちが できた！ ${COLOR[k]}。`);
    if (made >= SET) {
      closing = at + 1.1;
      stopAudio();
    }
  }
  /** おしまい（8 つ できた・おわる）：記録・コイン・けっかの 札 */
  function finish() {
    closing = 0;
    const set = made >= SET;
    const coin = set && coinToday();
    const rec = getRec();
    saveRec({ ...rec, best: Math.max(rec.best, run), sets: set ? { ...rec.sets, [level]: rec.sets[level] + 1 } : rec.sets });
    [phase, overAt] = ["over", clock()];
    stopAudio();
    if (coin) {
      owe.coin = true;
      pay();
    }
    if (set) {
      ring("box", 0.32, [0, 4, 7, 12, 16], 0.09);
      ring("bell", 0.26, [24], 0, 0.5);
      if (!calm()) fx.push({ t: sNow, x: W / 2, y: 40, c: "", conf: Array.from({ length: 40 }, (_, i) => [(rand() - 0.5) * 220, -50 - rand() * 110, i % 8]) });
      face = { f: 1, until: sNow + 2 };
    }
    const result: Result = { made, run, record: run > best0, coin, level, set };
    hooks.ui({ phase, held: false, result, prog: 0, made, streak });
    hooks.say(`${set ? "かがみもちが できた！" : `おもちが ${nb(made, "こ")} できた。`} いちばん つづいた れんぞくは ${nb(run, "かい")}。${coin ? "夢中コイン 1\u00a0まい。" : ""}`);
    kick();
  }
  function start() {
    near();
    payOut();
    stopAudio();
    [fx, held, phase, closing, slots, from, passed, phraseN, prevPhrase, pounds] = [[], false, "play", 0, [], 0, 0, 0, BASIC, 0];
    [prog, made, streak, run, missRow, best0, flip] = [0, 0, 0, 0, 0, getRec().best, 0];
    [swing, turnT, done, face] = [{ t: -9, from: TH.rest }, -9, { t: -9, k: 0 }, { f: 0, until: -9 }];
    [sBase, pBase, sNow] = [0, clock(), 0];
    more();
    more();
    countIn(0, 0);
    hooks.ui({ phase, held, level, prog, made, streak, result: null, tip: true, games: ++games });
    hooks.say(`${LV[level].name}。いち、に、の、で ついてね。`);
    kick();
  }
  function pay() {
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  }
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.track) track("mochi");
    if (owe.coin) addCoins(1);
    if (owe.unlock) unlock("mochi");
    [owe.track, owe.unlock, owe.coin] = [false, false, false];
  }
  /** ページを はなれる：のこりの 記録と、ごほうびを すぐ */
  function leave() {
    if (closing) finish();
    if (run > getRec().best) saveRec({ ...getRec(), best: run });
    payOut();
  }

  /* ── 止める・つづける ── */

  /** 止める（rest：8 回 つかなかった）。つぎの 拍の 前に かけ声を 入れておく */
  function hold(why: "stop" | "rest" = "stop") {
    window.cancelAnimationFrame(raf);
    raf = 0;
    if (closing) return finish();
    if (phase !== "play" || held) return;
    const s = songAt(clock());
    [sBase, held, sNow, nextY, missRow] = [s, true, s, Infinity, 0];
    stopAudio();
    let k = passed;
    for (let i = from; i < passed; i++) if (slots[i].k === "Y" && !slots[i].j) k = Math.min(k, i);
    for (let i = from; i < k; i++) if (slots[i].k === "S" && slots[i].out === undefined && handOf(slots, i, lv())[1] > s) slots[i].out = s;
    // これから 来る かけ声は 入れなおす・かけ声の あとは あなたが つく 拍から
    slots = slots.filter((x, i) => i < k || x.k !== "C");
    while (slots[k]?.k === "S") slots.splice(k, 1);
    countIn(k, s);
    if (run > getRec().best) saveRec({ ...getRec(), best: run });
    hooks.ui({ held: true });
    if (why === "rest") hooks.say("おやすみ？ おすと つづきから。");
    draw();
  }
  function resume() {
    if (!held) return;
    [held, pBase] = [false, clock()];
    hooks.ui({ held: false });
    kick();
  }
  function near() {
    if (art || gone) return;
    const [c, pix] = [cv.getContext("2d"), Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d")];
    if (!c || !pix) return;
    const img = pix.createImageData(W, H);
    art = { c, pix, img, px: new Uint32Array(img.data.buffer), bg: new Uint32Array(W * H), grid: new Int8Array(88 * 88), font: getComputedStyle(cv).fontFamily || "sans-serif", p: LIGHT };
    if (phase === "ready") preview();
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "ぴったりいいねはやいおそいおっとあぶないへいっできためいじんれんぞくいちにの！0123456789").then(() => draw(), () => {});
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? hold() : kick());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    /** おした（ts は 知らせの 時刻。遊んでいる あいだは すぐ つく。ほかは はじめる・つづき・もういちど） */
    press(ts?: number) {
      near();
      if (phase === "ready") return start();
      if (phase === "over") return void (clock() - overAt > 900 && start());
      if (held) return resume();
      const now = clock();
      const s = songAt(ts !== undefined && Math.abs(ts - now) < 400 ? ts : now);
      pound(s - OFFSET - bias, Math.max(s, sNow), true);
      kick();
    },
    live: () => phase === "play" && !held,
    hold,
    /** おわる（止めて いる ときの ボタン） */
    end() {
      if (phase !== "play") return;
      if (held) [held, pBase] = [false, clock()];
      finish();
    },
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else hold();
    },
    setLevel(l: Level) {
      if (phase === "play") return;
      [level, phase, sNow, done, made, prog] = [l, "ready", 0, { t: -9, k: 0 }, 0, 0];
      preview();
      hooks.ui({ level, phase, result: null, made: 0, prog: 0, streak: 0 });
      draw();
    },
    destroy() {
      leave();
      [gone, art] = [true, null];
      window.cancelAnimationFrame(raf);
      window.clearTimeout(payT);
      stopAudio();
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ phase, level, held, seen, s: songAt(clock()), prog, made, streak, run, bias, pounds, lastJ, from, passed, n: slots.length, next: slots.slice(passed, passed + 10).map((x) => x.k).join(""), owe: { ...owe }, rec: getRec(), cost, raf: raf > 0, bus: !!voice, sched: sched.size, closing, tracked, ready: !!art, S }),
          start(l?: Level) {
            if (l) level = l;
            start();
            return phase;
          },
          press: () => (pound(songAt(clock()) - OFFSET - bias, songAt(clock())), kick(), streak),
          /** つく 拍（k＝"S" なら しろの 拍）ごとに ちょうど + e 秒で おす（null で やめる） */
          auto: (e: number | null, k: "Y" | "S" = "Y") => void ((auto = e === null ? null : { e, k }), kick()),
          made: (n: number) => ((made = n), hooks.ui({ made }), draw(), made),
          streak: (n: number) => ((streak = run = n), hooks.ui({ streak }), streak),
          hold: () => (hold(), held),
          bench: (k: number) => ((t1) => (Array.from({ length: k }, draw), (clock() - t1) / k))(clock()),
        }
      : null,
  };
}

/* ───── かがみもち（けっかの 札） ───── */

function Kagami({ n }: { n: number }) {
  const k = Math.min(SET, n);
  return (
    <svg className="hs-mo-kagami" viewBox="0 -5 44 51" aria-hidden="true">
      <path d="M6 37h32l-3 3H9zM10 40h24v5H10z" fill="#c99a52" stroke={NAVY} strokeWidth="1.2" strokeLinejoin="round" />
      {Array.from({ length: k }, (_, i) => {
        const w = 30 - i * 2.4;
        return <rect key={i} x={22 - w / 2} y={32.6 - i * 4} width={w} height={4.4} rx={2} fill={HEX[i]} stroke={NAVY} strokeWidth="0.9" />;
      })}
      {k >= SET && (
        <>
          <circle cx="22" cy="1.6" r="3" fill={HEX[1]} stroke={NAVY} strokeWidth="0.9" />
          <path d="M22 -1.4q2.4-1.6 4 0q-2 1.4-4 0z" fill="#2f8f57" />
        </>
      )}
      {!k && <ellipse cx="22" cy="34" rx="12" ry="3.4" fill="#ffffff" stroke={NAVY} strokeWidth="0.9" strokeDasharray="2 2" />}
    </svg>
  );
}

/* ───── 画面 ───── */

export function SecretMochi() {
  const rec = useRec();
  const { sound } = useSaved();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** 指・マウスで ちょんと おした（はなした ときに はじめる・つづき）・ボタンで ついた 時・キーで あそんでいる */
  const tap = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const downAt = useRef(-1e9);
  const kb = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)),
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
    if (DEV) wnd.__muchuMochi = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuMochi;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // はじめた：箱の 下が 画面の 下（スマホは 下の タブ）に かくれて いたら、見える 所まで
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.games && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.games]);
  // けっかが 出た：キーで あそんでいた 人は［もういちど］へ
  useEffect(() => {
    if (ui.result && kb.current) goRef.current?.focus({ preventScroll: true });
  }, [ui.result]);

  /** 遊ぶ所を おした（遊んでいる あいだは すぐ つく。ほかは はなした ときに＝ページを うごかす 指では はじまらない） */
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0) || (e.target as HTMLElement).closest("button, .hs-mo-card")) return;
    primeAudio();
    kb.current = false;
    if (document.activeElement !== stageRef.current) stageRef.current?.focus({ preventScroll: true });
    if (g.live()) {
      e.preventDefault();
      g.press(e.timeStamp);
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
    if (!g || e.altKey || e.ctrlKey || e.metaKey || (e.key !== " " && e.key !== "Enter") || (btn && btn !== goRef.current)) return;
    e.preventDefault();
    if (e.type !== "keydown" || e.repeat) return;
    primeAudio();
    [kb.current, downAt.current] = [true, clock()];
    g.press(e.timeStamp);
  };
  // 大きな ボタン（遊んでいる あいだは おした ときに つく。ほかは はじめる・つづき・もういちど）
  const bDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    if (!g || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    if (!g.live()) return;
    [kb.current, downAt.current] = [false, clock()];
    g.press(e.timeStamp);
  };
  const bClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (clock() - downAt.current < 700) return;
    primeAudio();
    kb.current = e.detail === 0;
    gameRef.current?.press();
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();
  const pick = (l: Level) => {
    saveRec({ ...getRec(), level: l });
    gameRef.current?.setLevel(l);
  };

  const level = ui.level ?? rec.level;
  const playing = ui.phase === "play";
  const live = playing && !ui.held;
  const r = ui.result;
  const col = ui.made % SET;
  const nth = Math.min(SET, ui.made + (ui.phase === "over" ? 0 : 1));
  const label = ui.held ? "つづき" : live ? "ぺったん！" : ui.phase === "over" ? "もういちど" : "はじめる";
  const nextLv = r?.set ? LEVELS[LEVELS.indexOf(r.level) + 1] : undefined;

  return (
    <section className="hm-sec hs-mo" aria-labelledby="hs-mo-h">
      <div className="hm-wrap">
        <h2 id="hs-mo-h" className="hm-h2 px-title">
          しろと<wbr />もちつき
        </h2>
        <p className="hm-lead">
          <span className="keep">{"ぺったん、へいっ！"}</span>
          <span className="keep">{"リズムに あわせて、おもちを つこう。"}</span>
        </p>

        <div className="hs-mo-game">
          <div className="hs-mo-lv" role="group" aria-label="はやさ">
            {LEVELS.map((id) => (
              <button key={id} type="button" aria-pressed={level === id} disabled={playing} onClick={() => pick(id)}>
                <span>{LV[id].name}</span>
                <small>{rec.sets[id] ? `かがみもち ${rec.sets[id]}` : SUB[id]}</small>
              </button>
            ))}
          </div>

          <div ref={boxRef} className={`hs-mo-box${live ? " is-live" : ""}`} onKeyDown={key} onKeyUp={key}>
            <div className="hs-mo-hud">
              <p className="hs-mo-pips" role="img" aria-label={`${nb(nth, "こ")}めの おもち：${nb(ui.prog, "かい")} ついた（${NEED}\u00a0かいで できる）`} style={{ "--c": HEX[col] } as CSSProperties}>
                <b aria-hidden="true">{nth}</b>
                {Array.from({ length: NEED }, (_, i) => <i key={i} className={i < ui.prog ? "is-on" : undefined} />)}
              </p>
              <p className="hs-mo-streak" role="img" aria-label={`れんぞく ${nb(ui.streak, "かい")}`}>
                <span aria-hidden="true">れんぞく</span>
                <b aria-hidden="true">{ui.streak}</b>
              </p>
              {playing && (
                <button type="button" className="hs-mo-stop" onClick={() => (ui.held ? gameRef.current?.end() : gameRef.current?.hold())}>
                  {ui.held ? "おわる" : "とめる"}
                </button>
              )}
            </div>
            <div
              ref={stageRef} className="hs-mo-stage" tabIndex={0} role="application" aria-describedby="hs-mo-keys"
              aria-label="もちつきの 遊ぶ所（おすと はじまる。上の 道の きねの しるしが 左の 玉に きたら おして つく。しろの 手の しるしの ときは まつ）"
              onPointerDown={down} onPointerUp={up} onPointerCancel={up} onContextMenu={noMenu}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`うすと おもち。できた おもち ${nb(ui.made, "こ")}`} />
              {(ui.held || ui.phase === "ready" || (ui.tip && live)) && (
                <span className={`hs-mo-tip${ui.held || ui.phase === "ready" ? "" : " is-low"}`} aria-hidden="true">
                  {ui.held ? "おすと つづき" : ui.phase === "ready" ? "おして はじめる" : "きねの 時に おす！"}
                </span>
              )}
              {r && (
                <div className="hs-mo-card" role="group" aria-label="けっか">
                  <p className="hs-mo-card-t px-title">{r.set ? "かがみもち できた！" : r.made ? `おもち ${nb(r.made, "こ")}！` : "また ついてね"}</p>
                  <Kagami n={r.made} />
                  <p className="hs-mo-tags">
                    <span className="keep">
                      {`れんぞく ${nb(r.run, "かい")}`}
                      {r.record && "（きろく！）"}
                    </span>
                    {r.coin && <em>{"コイン +1"}</em>}
                    {nextLv && <button type="button" onClick={() => pick(nextLv)}>{`「${LV[nextLv].name}」へ`}</button>}
                  </p>
                </div>
              )}
            </div>
            <button ref={goRef} type="button" className={`hs-mo-go${live ? " is-hit" : ""}`} onPointerDown={bDown} onClick={bClick} onContextMenu={noMenu}>
              {label}
            </button>
          </div>

          <div className="hs-mo-side">
            <ul className="hs-mo-how" aria-label="しるし">
              {([[KINE_G, HEX[col], "きね", "の 時に おす"], [HAND_G, "#7fd0f5", "しろの 手", "の 時は まつ"]] as const).map(([g, c, name, how]) => (
                <li key={name} style={{ "--c": c } as CSSProperties}>
                  <Pixels rows={g} size={21} />
                  <span>
                    <b>{name}</b>
                    {how}
                  </span>
                </li>
              ))}
            </ul>
            <p className="hs-mo-rec">
              {rec.total ? (
                <>
                  <span className="keep">{`ついた おもち ${nb(rec.total, "こ")}`}</span>
                  <span className="keep">{`れんぞく さいこう ${nb(rec.best, "かい")}`}</span>
                </>
              ) : (
                <span className="keep">きろく：未挑戦</span>
              )}
            </p>
            <SoundSwitch />
            {!sound && (
              <p className="hs-mo-note">
                <span className="keep">{"♪ 音を 出すと、"}</span>
                <span className="keep">{"太鼓の トンに あわせて つきやすいよ"}</span>
              </p>
            )}
            <p id="hs-mo-keys" className="hs-mo-keys">
              {["キーボードでも あそべます", "（スペースか Enter で つく）"].map((s) => <span key={s} className="keep">{s}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
