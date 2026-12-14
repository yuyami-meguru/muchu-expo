"use client";

/*
 * 白紙はんこ（ひみつのホーム）。v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
 * けしゴム（10 × 10 マス）を 彫刻刀で ほって はんこを つくり、スタンプだいで インクを つけて 紙に おす。おすと 左右が はんたい
 * - どうぐ：ほる・うめる（なぞると つづけて）・もどす・ぜんぶ もどす。ほると けしかすが とんで けしゴムに のこる。
 *   ［はらう］で とばす（のこした まま おすと、はんこに 白い てんてん）
 * - おだい（8 つ。secret-hanko-data.ts）：紙の 左の おてほんと おなじ 形が 出るように ほる。はじめの 3 つは 左右 おなじ、あとの 5 つは はんたいに ほる。
 *   ［したがき］：トレーシングペーパーを うらがえして うつす（はんたいの 形の えんぴつの 線と、ほる 所に ななめ線。1 つめの まるは はじめから）。
 *   おして マスの 9 わり いじょうが あい、インクの 所と 白の 所も それぞれ 9 わり いじょう あえば はなまる（ぜんぶ あえば「ぴったり」）
 * - じゆう：はがきの すきな 所に なんども おす・うらがえす（2 めん）・しろの はんこ（ほれない）・あたらしい はがき・［ほぞん］で 画像
 * - インク：しゅいろと バンダナの 8 色。おすたびに うすく なる（かすれ）。つづけて 4 回 つけると つけすぎ（にじむ）
 * - ないしょ：ほらずに おす（しかく）・ぜんぶ ほって おす（白紙はんこ）・はがきに 12 こ おす（ねんがじょう）・はじめて 左右が はんたいの 形を おす（しろが びっくり）
 * - ごほうび（おした けっかが 出て 0.8 秒あと。それより 早く はなれたら その とき）：インクの ついた はんこを おすと track("hanko")（45 秒に 1 回まで）・
 *   おだいを はじめて はなまるに すると 夢中コイン +1（おだいごとに 1 回）・8 つ ぜんぶ はなまるで unlock("hanko")
 * - 記録は その端末だけ（localStorage の muchu-hanko：{ v: 1, done: はなまるの おだい, paid: コインを わたした おだい, at: いまの おだい,
 *   mode: "o" おだい | "j" じゆう, ink: インク 0〜8, wow: はんたいの ひとことを 見た, cut: おだいごとの ほりかけ, face: じゆうの 2 めん, side: 0 | 1 }。
 *   ほりかけは 100 マスを 25 けたの 16 しん（ほった マスが 1。ほって いなければ ""）。残せない ブラウザでも 遊べる
 * - うごくのは けしかすが とぶ あいだだけ（requestAnimationFrame）。おす うごきは CSS。ほかの タブ・白紙の 演出・遠くへ はなれたら、すぐ おわりまで
 * - 確かめる用（手元の 画面だけ）：window.__muchuHanko（state・solve(n)・wrong(n)・ink(c)・press(x, y)・score()・mode(m)・stamp(s)・guide()・brush()・bench()・png()）
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { rng } from "./opening/util";
import { INKS, inkOf, N, ODAI, SAY } from "./secret-hanko-data";
import { DressedShiro } from "./secret-shiro";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-hanko.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length) % a.length];
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const NN = N * N;
const COUNT = ODAI.length;
const TARGET = ODAI.map(inkOf);
/** 左右 はんたいの マス */
const mir = (i: number, n: number) => Math.floor(i / n) * n + (n - 1 - (i % n));
/** 左右 はんたいに すると ちがう マスの 数 */
const asym = (b: Uint8Array, n: number) => b.reduce((a, v, i) => a + (v !== b[mir(i, n)] ? 1 : 0), 0);
const flipBits = (b: Uint8Array, n: number) => Uint8Array.from(b, (_, i) => b[mir(i, n)]);
/** しろの はんこ（sprites の しろの 線。18 × 18）。けしゴムの 上では 左右 はんたい */
const SN = 18;
const SHIRO_INK = Uint8Array.from({ length: SN * SN }, (_, i) => (SPRITES.shiro[Math.floor(i / SN)]?.[i % SN] === "k" ? 1 : 0));
const SHIRO_FACE = flipBits(SHIRO_INK, SN);
/** 紙（はがき 148 × 100 mm）。おだいは 左に おてほん・右に おす 所 */
const PW = 148;
const PH = 100;
const SAMPLE = { x: 37, y: 50 };
const SPOT = { x: 111, y: 50 };
const SIZE_O = 52;
const SIZE_J = 30;
/** おす うごき（ミリ秒）：紙に つく・はなれる */
const LAND = 430;
const LIFT = 760;
const NENGA = 12;
const TRACK_GAP = 45_000;
const FILE = "hanko.png";
const GRADE = ["もう すこし！", "おしい！", "はなまる！", "ぴったり！ はなまる！"] as const;
const BLANK = new Uint8Array(NN);
/** はなまる（うずまきと わ。viewBox 0〜100） */
const HANA = (() => {
  const f = (v: number) => v.toFixed(1);
  let a = "";
  for (let k = 0; k <= 90; k++) {
    const t = k / 90;
    const th = t * Math.PI * 5.2 - Math.PI / 2;
    a += `${k ? "L" : "M"}${f(50 + Math.cos(th) * (3 + t * 19))} ${f(50 + Math.sin(th) * (3 + t * 19))}`;
  }
  let b = "";
  for (let k = 0; k <= 216; k++) {
    const t = (k / 216) * Math.PI * 2;
    b += `${k ? "L" : "M"}${f(50 + 33 * Math.cos(t) + 9 * Math.cos(8 * t))} ${f(50 + 33 * Math.sin(t) - 9 * Math.sin(8 * t))}`;
  }
  return [a, b] as const;
})();

function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0.08) {
  if (getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * gap));
}
/** ざくっ（ほる）・ぽん（おす）。secret-sound の AudioContext と バスを つかう */
let bus: Bus | null = null;
let hiss: AudioBuffer | null = null;
function sfx(kind: "zak" | "pon") {
  if (!getSaved().sound || !audioReady()) return;
  bus ??= makeBus();
  if (!bus) return;
  try {
    const ac = bus.node.context;
    const t = ac.currentTime + 0.005;
    const g = ac.createGain();
    g.connect(bus.node);
    if (kind === "zak") {
      if (!hiss || hiss.sampleRate !== ac.sampleRate) {
        hiss = ac.createBuffer(1, Math.round(ac.sampleRate * 0.08), ac.sampleRate);
        const ch = hiss.getChannelData(0);
        for (let i = 0; i < ch.length; i++) ch[i] = (rand() * 2 - 1) * (1 - i / ch.length);
      }
      const s = ac.createBufferSource();
      s.buffer = hiss;
      s.playbackRate.value = 0.75 + rand() * 0.5;
      const f = ac.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 2200 + rand() * 1400;
      f.Q.value = 1.3;
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      s.connect(f);
      f.connect(g);
      s.start(t);
      s.stop(t + 0.09);
    } else {
      const o = ac.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(200, t);
      o.frequency.exponentialRampToValueAtTime(62, t + 0.17);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.55, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.26);
    }
  } catch {
    /* 音が 出せなくても 遊べる */
  }
}

/* ───── その端末だけの 記録（localStorage の muchu-hanko） ───── */

const KEY = "muchu-hanko";
type Mode = "o" | "j";
type Rec = { v: 1; done: number[]; paid: number[]; at: number; mode: Mode; ink: number; wow: boolean; cut: string[]; face: string[]; side: number };
const NO_REC: Rec = { v: 1, done: [], paid: [], at: 0, mode: "o", ink: 0, wow: false, cut: [], face: [], side: 0 };
const HEX = "0123456789abcdef";
/** ほりかけ（100 マス）→ 25 けたの 16 しん（ほって いなければ ""） */
function pack(c: Uint8Array) {
  if (!c.some(Boolean)) return "";
  let s = "";
  for (let i = 0; i < NN; i += 4) s += HEX[c[i] | (c[i + 1] << 1) | (c[i + 2] << 2) | (c[i + 3] << 3)];
  return s;
}
function unpack(s: unknown): Uint8Array | null {
  if (typeof s !== "string" || !/^[0-9a-f]{25}$/.test(s)) return null;
  const c = new Uint8Array(NN);
  for (let k = 0; k < 25; k++) for (let b = 0; b < 4; b++) c[k * 4 + b] = (parseInt(s[k], 16) >> b) & 1;
  return c;
}
const ids = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((x): x is number => Number.isInteger(x) && x >= 0 && x < COUNT))].sort((p, q) => p - q) : []);
const int = (n: unknown, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
const cutOf = (s: unknown) => (typeof s === "string" && unpack(s) ? s : "");
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const cut = Array.isArray(o.cut) ? (o.cut as unknown[]) : [];
    const face = Array.isArray(o.face) ? (o.face as unknown[]) : [];
    return {
      v: 1,
      done: ids(o.done),
      paid: ids(o.paid),
      at: int(o.at, COUNT - 1),
      mode: o.mode === "j" ? "j" : "o",
      ink: int(o.ink, INKS.length - 1),
      wow: o.wow === true,
      cut: ODAI.map((_, i) => cutOf(cut[i])),
      face: [cutOf(face[0]), cutOf(face[1])],
      side: o.side === 1 ? 1 : 0,
    };
  } catch {
    return NO_REC;
  }
}
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const getRec = () => (recNow ??= readRec());
function saveRec(p: Partial<Rec>) {
  recNow = { ...getRec(), ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(recNow));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは つづきが できる */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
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

/* ───── ごほうび（0.8 秒あと。ページを はなれる ときは すぐ） ───── */

let owe = { track: 0, coins: 0, unlock: false };
let payT = 0;
/** さいごに track した 時（おすのは かんたんなので 45 秒に 1 回まで） */
let trackAt = -Infinity;
function payOut() {
  window.clearTimeout(payT);
  const o = owe;
  owe = { track: 0, coins: 0, unlock: false };
  if (o.track) track("hanko");
  if (o.coins) addCoins(o.coins);
  if (o.unlock) unlock("hanko");
}
function payLater() {
  window.clearTimeout(payT);
  payT = window.setTimeout(payOut, 800);
}

/* ───── 判定・紙と インク ───── */

/** おした 紙と おだいを くらべる（マスの 9 わり・インクの 所と 白の 所の あう わりあいの へいきんも 9 わり） */
function score(p: Uint8Array, t: Uint8Array) {
  let same = 0;
  let ink = 0;
  let inkOk = 0;
  let whOk = 0;
  for (let i = 0; i < NN; i++) {
    if (p[i] === t[i]) same++;
    if (t[i]) {
      ink++;
      if (p[i]) inkOk++;
    } else if (!p[i]) whOk++;
  }
  const wh = NN - ink;
  const total = same / NN;
  const bal = ((ink ? inkOk / ink : 1) + (wh ? whOk / wh : 1)) / 2;
  return { same, total, bal, pass: total >= 0.9 && bal >= 0.9 };
}

/** おした はんこ（場所と 大きさは mm。bits は 紙に 出る インク） */
type Print = { x: number; y: number; s: number; n: number; bits: Uint8Array; c: string; lv: number; seed: number; rot: number; blob: boolean; holes: [number, number][] };

let fiberCv: HTMLCanvasElement | null = null;
/** 紙の せんい（くり返す 小さな 模様） */
function fiber() {
  if (fiberCv) return fiberCv;
  const cv = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  const x = cv.getContext("2d");
  if (x) {
    const r = rng(52);
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI;
      const l = 4 + r() * 12;
      const px = r() * 128;
      const py = r() * 128;
      x.strokeStyle = r() < 0.5 ? "rgb(205 194 170 / 0.24)" : "rgb(255 255 255 / 0.75)";
      x.lineWidth = 0.6 + r() * 0.7;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
      x.stroke();
    }
  }
  return (fiberCv = cv);
}
function paperBg(x: CanvasRenderingContext2D, W: number, H: number, k: number, odai: boolean, nenga: boolean) {
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = "source-over";
  x.globalAlpha = 1;
  x.fillStyle = "#fbf8f0";
  x.fillRect(0, 0, W, H);
  const pat = x.createPattern(fiber(), "repeat");
  if (pat) {
    x.fillStyle = pat;
    x.fillRect(0, 0, W, H);
  }
  x.lineWidth = Math.max(1, k * 0.4);
  if (odai) {
    // まん中の 線と、おす 所の 点線
    x.setLineDash([k * 2, k * 2]);
    x.strokeStyle = "rgb(31 37 71 / 0.16)";
    x.beginPath();
    x.moveTo((PW / 2) * k, 8 * k);
    x.lineTo((PW / 2) * k, (PH - 8) * k);
    x.stroke();
    const h = (SIZE_O / 2 + 3) * k;
    x.strokeStyle = "rgb(216 56 31 / 0.5)";
    x.strokeRect(SPOT.x * k - h, SPOT.y * k - h, h * 2, h * 2);
    x.setLineDash([]);
  }
  if (nenga) {
    // ねんがじょうの わく（朱と 金）
    x.strokeStyle = "#d8381f";
    x.lineWidth = k * 1.3;
    x.strokeRect(4 * k, 4 * k, W - 8 * k, H - 8 * k);
    x.strokeStyle = "#e0b43c";
    x.lineWidth = k * 0.6;
    x.strokeRect(6.5 * k, 6.5 * k, W - 13 * k, H - 13 * k);
  }
}
let off: HTMLCanvasElement | null = null;
/** はんこを 1 こ 紙に おす（k は 1 mm の 画素。インクの むら・かすれ・けしかすの あと・つけすぎの にじみ） */
function drawPrint(x: CanvasRenderingContext2D, k: number, p: Print) {
  const px = p.s * k;
  const cell = px / p.n;
  const pad = Math.ceil(cell * 1.2);
  const size = Math.ceil(px + pad * 2);
  off ??= document.createElement("canvas");
  if (off.width < size) off.width = off.height = size;
  const o = off.getContext("2d");
  if (!o) return;
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.globalCompositeOperation = "source-over";
  o.globalAlpha = 1;
  // まえに 描いた 大きい はんこの のこりが ふちに にじまないよう、ぜんぶ 消す
  o.clearRect(0, 0, off.width, off.height);
  const r = rng(p.seed);
  o.fillStyle = p.c;
  if (p.blob) {
    o.shadowColor = p.c;
    o.shadowBlur = cell * 0.9;
  }
  const e = cell * 0.05;
  for (let i = 0; i < p.n * p.n; i++) {
    if (!p.bits[i]) continue;
    o.fillRect(pad + (i % p.n) * cell - e + (r() - 0.5) * e * 2, pad + Math.floor(i / p.n) * cell - e + (r() - 0.5) * e * 2, cell + e * 2, cell + e * 2);
  }
  o.shadowBlur = 0;
  o.shadowColor = "transparent";
  // かすれ（インクが うすいほど 多い）・けしかすの あと
  o.globalCompositeOperation = "destination-out";
  const dots = Math.round((12 + (1 - p.lv) * 150) * ((p.n * p.n) / NN) * (p.blob ? 0.25 : 1));
  for (let i = 0; i < dots; i++) {
    o.globalAlpha = 0.3 + r() * 0.7;
    o.beginPath();
    o.arc(pad + r() * px, pad + r() * px, cell * (0.05 + r() * (0.1 + (1 - p.lv) * 0.25)), 0, Math.PI * 2);
    o.fill();
  }
  o.globalAlpha = 1;
  for (const [hx, hy] of p.holes) {
    o.beginPath();
    o.ellipse(pad + hx * cell, pad + hy * cell, cell * 0.24, cell * 0.17, r() * 3, 0, Math.PI * 2);
    o.fill();
  }
  o.globalCompositeOperation = "source-over";
  x.save();
  x.translate(p.x * k, p.y * k);
  x.rotate(p.rot);
  x.globalAlpha = Math.min(0.95, 0.42 + p.lv * 0.53);
  x.globalCompositeOperation = "multiply";
  x.drawImage(off, 0, 0, size, size, -px / 2 - pad, -px / 2 - pad, size, size);
  x.restore();
}

/* ───── 遊びの 中身（canvas に 描く。React の 外） ───── */

type Tool = "cut" | "fill";
type Stamp = "mine" | "shiro";
/** grade：0 もう すこし・1 おしい・2 はなまる・3 ぴったり */
type Res = { grade: 0 | 1 | 2 | 3; flip: boolean; coin: boolean; all: boolean };
/** けしかす（場所は マスの 数。t は とんで いる あいだ 0→1・out は はらわれて とんで いく） */
type Crumb = { x: number; y: number; vx: number; vy: number; t: number; h: number; r: number; a: number; out: boolean };
type Ui = {
  ready: boolean; tool: Tool; stamp: Stamp; guide: boolean; ink: number; over: boolean; carved: number; undo: number; crumbs: number;
  pressing: boolean; pressed: number; res: Res | null; prints: number; nenga: boolean; say: string; sayN: number; sr: string; tray: boolean;
  fly: { x: number; y: number; s: number } | null; flyN: number; shake: number; flip: number; trace: number; pad: number; hana: number; cur: number; kbd: boolean;
};
/** したがきを はじめから 出す（1 つめの まるを はなまるに するまで） */
const autoGuide = () => getRec().mode === "o" && getRec().at === 0 && !getRec().done.includes(0);
const HATCH = [
  [0.12, 0.5, 0.5, 0.12],
  [0.12, 0.88, 0.88, 0.12],
  [0.5, 0.88, 0.88, 0.5],
] as const;

function createGame() {
  const subs = new Set<() => void>();
  let ui: Ui = {
    ready: false, tool: "cut", stamp: "mine", guide: false, ink: 0, over: false, carved: 0, undo: 0, crumbs: 0, pressing: false, pressed: 0, res: null, prints: 0, nenga: false,
    say: "", sayN: 0, sr: "", tray: false, fly: null, flyN: 0, shake: 0, flip: 0, trace: 0, pad: 0, hana: 0, cur: 44, kbd: false,
  };
  const set = (p: Partial<Ui>) => {
    ui = { ...ui, ...p };
    for (const f of subs) f();
  };
  let board: HTMLCanvasElement | null = null;
  let bx: CanvasRenderingContext2D | null = null;
  let sheet: HTMLCanvasElement | null = null;
  let sx: CanvasRenderingContext2D | null = null;
  let flyCv: HTMLCanvasElement | null = null;
  let pk = 1;
  let cuts: Uint8Array[] = [];
  let faces: Uint8Array[] = [];
  let past: Uint8Array[] = [];
  let drag: { id: number; last: number; was: Uint8Array; n: number; rect: DOMRect } | null = null;
  let crumbs: Crumb[] = [];
  let raf = 0;
  let last = 0;
  let prints: Print[] = [];
  let lastO: Print | null = null;
  let job: (() => void) | null = null;
  let sayAt = -1e9;
  let sayT = 0;
  let flipT = 0;
  let zakAt = 0;
  let chatAt = 0;
  let dips: number[] = [];
  const told = { crumbs: false, many: false, faint: false };

  const odai = () => getRec().mode === "o";
  const shiroOn = () => !odai() && ui.stamp === "shiro";
  const face = () => (odai() ? cuts[getRec().at] : faces[getRec().side]) ?? BLANK;
  const sr = (t: string) => set({ sr: ui.sr === t ? `${t}\u00a0` : t });
  const sync = (p: Partial<Ui> = {}) => set({ carved: face().reduce((a, b) => a + b, 0), undo: past.length, crumbs: crumbs.length, ...p });
  /** しろの ふきだし（つづけて 出しすぎない。force は けっか など） */
  function say(t: string, force = false) {
    const now = clock();
    if (!force && now - sayAt < 1800) return;
    sayAt = now;
    window.clearTimeout(sayT);
    set({ say: t, sayN: ui.sayN + 1 });
    sayT = window.setTimeout(() => set({ say: "" }), 3200);
  }
  /** ほりかけを 残す */
  function keep() {
    const r = getRec();
    if (odai()) {
      const cut = ODAI.map((_, i) => r.cut[i] ?? "");
      cut[r.at] = pack(face());
      saveRec({ cut });
    } else {
      const f = [r.face[0] ?? "", r.face[1] ?? ""];
      f[r.side] = pack(face());
      saveRec({ face: f });
    }
  }

  /* ── けしゴム（board）を 描く ── */

  function paintBoard() {
    const x = bx;
    if (!x || !board) return;
    const W = board.width;
    const sh = shiroOn();
    const n = sh ? SN : N;
    const c = W / n;
    const f = face();
    const cut = sh ? (i: number) => !SHIRO_FACE[i] : (i: number) => f[i] === 1;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.fillStyle = "#fbfaf5";
    x.fillRect(0, 0, W, W);
    // ほった 所は へこむ（左上から 光：上と 左の かべは かげ、下と 右は 明るい）
    const k = c * 0.2;
    for (let i = 0; i < n * n; i++) {
      if (!cut(i)) continue;
      const cx = (i % n) * c;
      const cy = Math.floor(i / n) * c;
      x.fillStyle = "#ddd5c4";
      x.fillRect(cx, cy, c, c);
      x.fillStyle = "rgb(110 86 50 / 0.3)";
      if (i >= n && !cut(i - n)) x.fillRect(cx, cy, c, k);
      if (i % n > 0 && !cut(i - 1)) x.fillRect(cx, cy, k * 0.8, c);
      x.fillStyle = "rgb(255 255 255 / 0.6)";
      if (i < n * (n - 1) && !cut(i + n)) x.fillRect(cx, cy + c - k * 0.55, c, k * 0.55);
      if (i % n < n - 1 && !cut(i + 1)) x.fillRect(cx + c - k * 0.55, cy, k * 0.55, c);
    }
    // インク（のこった 所だけに つく）
    if (ui.ink > 0.02) {
      x.fillStyle = INKS[getRec().ink].c;
      x.globalAlpha = ui.over ? 0.95 : 0.22 + ui.ink * 0.55;
      for (let i = 0; i < n * n; i++) if (!cut(i)) x.fillRect((i % n) * c, Math.floor(i / n) * c, c, c);
      x.globalAlpha = 1;
      if (ui.over) {
        x.fillStyle = "rgb(255 255 255 / 0.4)";
        const r = rng(9);
        for (let i = 0; i < n * n; i++) if (!cut(i) && r() < 0.25) x.fillRect((i % n + 0.2) * c, (Math.floor(i / n) + 0.25) * c, c * 0.35, c * 0.12);
      }
    }
    // マスの 線（しろの はんこは なし）
    if (!sh) {
      x.strokeStyle = "rgb(31 37 71 / 0.1)";
      x.lineWidth = Math.max(1, c * 0.03);
      x.beginPath();
      for (let j = 1; j < n; j++) {
        x.moveTo(j * c, 0);
        x.lineTo(j * c, W);
        x.moveTo(0, j * c);
        x.lineTo(W, j * c);
      }
      x.stroke();
    }
    // したがき：のこす 形の えんぴつの 線（はんたい）と、ほる 所の ななめ線
    if (odai() && ui.guide) {
      const t = TARGET[getRec().at];
      const keepAt = (i: number) => t[mir(i, N)] === 1;
      x.lineCap = "round";
      x.strokeStyle = "rgb(70 74 92 / 0.42)";
      x.lineWidth = Math.max(1, c * 0.05);
      x.beginPath();
      for (let i = 0; i < NN; i++) {
        if (keepAt(i) || cut(i)) continue;
        const cx = (i % N) * c;
        const cy = Math.floor(i / N) * c;
        for (const [a, b, p, q] of HATCH) {
          x.moveTo(cx + a * c, cy + b * c);
          x.lineTo(cx + p * c, cy + q * c);
        }
      }
      x.stroke();
      x.strokeStyle = "rgb(55 58 76 / 0.8)";
      x.lineWidth = Math.max(1.5, c * 0.08);
      x.beginPath();
      const edge = (ax: number, ay: number, ex: number, ey: number) => {
        x.moveTo(ax * c, ay * c);
        x.lineTo(ex * c, ey * c);
      };
      for (let i = 0; i < NN; i++) {
        if (!keepAt(i)) continue;
        const gx = i % N;
        const gy = Math.floor(i / N);
        if (gy === 0 || !keepAt(i - N)) edge(gx, gy, gx + 1, gy);
        if (gy === N - 1 || !keepAt(i + N)) edge(gx, gy + 1, gx + 1, gy + 1);
        if (gx === 0 || !keepAt(i - 1)) edge(gx, gy, gx, gy + 1);
        if (gx === N - 1 || !keepAt(i + 1)) edge(gx + 1, gy, gx + 1, gy + 1);
      }
      x.stroke();
    }
    // けしかす
    const u = W / N;
    for (const m of crumbs) {
      const z = m.out ? 0.25 : 4 * m.t * (1 - m.t) * m.h;
      const r = m.r * u;
      x.fillStyle = "rgb(60 50 30 / 0.18)";
      x.fillRect(m.x * u - r + z * u * 0.12, m.y * u - r * 0.5 + z * u * 0.3, r * 2, r);
      x.save();
      x.translate(m.x * u, m.y * u - z * u * 0.35);
      x.rotate(m.a);
      x.fillStyle = "#f1ede4";
      x.strokeStyle = "#bdb3a0";
      x.lineWidth = Math.max(1, u * 0.025);
      x.fillRect(-r, -r * 0.7, r * 2, r * 1.4);
      x.strokeRect(-r, -r * 0.7, r * 2, r * 1.4);
      x.restore();
    }
    // キーボードの いま いる マス
    if (ui.kbd && !sh) {
      const lw = Math.max(2, c * 0.1);
      x.strokeStyle = "#4c3ec9";
      x.lineWidth = lw;
      x.strokeRect((ui.cur % N) * c + lw / 2, Math.floor(ui.cur / N) * c + lw / 2, c - lw, c - lw);
    }
  }

  /* ── 紙（sheet）を 描く ── */

  const sampleOf = (at: number): Print => ({ x: SAMPLE.x, y: SAMPLE.y, s: SIZE_O, n: N, bits: TARGET[at], c: INKS[0].c, lv: 0.95, seed: 11 + at * 7, rot: -0.02, blob: false, holes: [] });
  function paintSheet() {
    if (!sx || !sheet) return;
    const o = odai();
    paperBg(sx, sheet.width, sheet.height, pk, o, !o && ui.nenga);
    if (o) {
      drawPrint(sx, pk, sampleOf(getRec().at));
      if (lastO) drawPrint(sx, pk, lastO);
    } else for (const p of prints) drawPrint(sx, pk, p);
  }
  /** おす とき 空を とぶ はんこ（けしゴムから 見た 形。うらがえると 左右が はんたいに 見える） */
  function paintFly() {
    const x = flyCv?.getContext("2d");
    if (!x || !flyCv) return;
    const W = flyCv.width;
    const sh = shiroOn();
    const n = sh ? SN : N;
    const c = W / n;
    const f = face();
    x.clearRect(0, 0, W, W);
    x.fillStyle = "#e2dccd";
    x.fillRect(0, 0, W, W);
    x.fillStyle = INKS[getRec().ink].c;
    x.globalAlpha = 0.35 + ui.ink * 0.6;
    for (let i = 0; i < n * n; i++) if (sh ? SHIRO_FACE[i] : !f[i]) x.fillRect((i % n) * c, Math.floor(i / n) * c, c + 0.5, c + 0.5);
    x.globalAlpha = 1;
  }
  function fit() {
    if (!board || !sheet) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const b = board.getBoundingClientRect();
    if (b.width >= 20) {
      const w = Math.round(b.width * dpr);
      if (board.width !== w) {
        board.width = board.height = w;
        paintBoard();
      }
    }
    const q = sheet.getBoundingClientRect();
    if (q.width >= 20) {
      const sw = Math.round(q.width * dpr);
      const sh = Math.round((sw * PH) / PW);
      if (sheet.width !== sw || sheet.height !== sh) {
        sheet.width = sw;
        sheet.height = sh;
        pk = sw / PW;
        paintSheet();
      }
    }
  }

  /* ── けしかす（とぶ あいだだけ コマを 回す） ── */

  function spawn(i: number) {
    const still = calm();
    const k = still ? 1 : 2 + (rand() < 0.4 ? 1 : 0);
    for (let j = 0; j < k; j++) {
      crumbs.push({ x: (i % N) + 0.3 + rand() * 0.4, y: Math.floor(i / N) + 0.3 + rand() * 0.4, vx: (rand() - 0.5) * 3.4, vy: (rand() - 0.5) * 3.4, t: still ? 1 : 0, h: 0.5 + rand() * 0.8, r: 0.06 + rand() * 0.06, a: rand() * 3, out: false });
    }
    if (crumbs.length > 90) crumbs.splice(0, crumbs.length - 90);
    kick();
  }
  const moving = () => crumbs.some((m) => m.out || m.t < 1);
  function kick() {
    if (raf || document.hidden || !moving()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    const n0 = crumbs.length;
    for (const m of crumbs) {
      if (m.out) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.a += dt * 9;
      } else if (m.t < 1) {
        m.t = Math.min(1, m.t + dt / 0.3);
        m.x = clampN(m.x + m.vx * dt, 0.1, N - 0.1);
        m.y = clampN(m.y + m.vy * dt, 0.1, N - 0.1);
        m.a += dt * 6;
      }
    }
    crumbs = crumbs.filter((m) => !m.out || (m.x < N + 1 && m.y > -1 && m.y < N + 1));
    paintBoard();
    if (moving() && !document.hidden) raf = window.requestAnimationFrame(loop);
    // 画面（ボタンの ようす）は うごきが おわった ときに 1 回だけ
    else if (crumbs.length !== n0 || ui.crumbs !== crumbs.length) set({ crumbs: crumbs.length });
  }
  /** とんで いる けしかすを すぐ おとす（はらった ものは きえる） */
  function settle() {
    window.cancelAnimationFrame(raf);
    raf = 0;
    crumbs = crumbs.filter((m) => !m.out);
    for (const m of crumbs) m.t = 1;
  }

  /* ── ほる・うめる ── */

  function hit(i: number, tool: Tool) {
    const f = face();
    const to = tool === "cut" ? 1 : 0;
    if (i < 0 || f[i] === to) return false;
    f[i] = to;
    const now = clock();
    if (to) {
      spawn(i);
      if (now - zakAt > 45) sfx("zak");
    } else if (now - zakAt > 45) ring("pop", 0.16, [7 + Math.floor(rand() * 5)]);
    zakAt = now;
    return true;
  }
  /** 2 つの マスの あいだを うめる（すばやく なぞっても とばない） */
  function line(a: number, b: number, fn: (i: number) => void) {
    let x0 = a % N;
    let y0 = Math.floor(a / N);
    const x1 = b % N;
    const y1 = Math.floor(b / N);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const stx = x0 < x1 ? 1 : -1;
    const sty = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 40; guard++) {
      fn(y0 * N + x0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += stx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sty;
      }
    }
  }
  const cellAt = (e: { clientX: number; clientY: number }, r: DOMRect) => {
    const gx = Math.floor(((e.clientX - r.left) / r.width) * N);
    const gy = Math.floor(((e.clientY - r.top) / r.height) * N);
    return gx < 0 || gy < 0 || gx >= N || gy >= N ? -1 : gy * N + gx;
  };
  function down(e: PointerEvent, el: Element) {
    if (!ui.ready || drag || (e.pointerType === "mouse" && e.button !== 0)) return false;
    if (shiroOn()) {
      say(SAY.noCut, true);
      return false;
    }
    const rect = el.getBoundingClientRect();
    const i = cellAt(e, rect);
    if (i < 0) return false;
    drag = { id: e.pointerId, last: i, was: face().slice(), n: 0, rect };
    if (hit(i, ui.tool)) drag.n++;
    if (ui.kbd || ui.cur !== i) set({ kbd: false, cur: i });
    paintBoard();
    return true;
  }
  function move(e: PointerEvent) {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    const evs = e.getCoalescedEvents?.() ?? [];
    let n = 0;
    for (const ev of evs.length ? evs : [e]) {
      const i = cellAt(ev, d.rect);
      if (i === d.last) continue;
      if (i >= 0 && d.last >= 0) line(d.last, i, (j) => void (n += hit(j, ui.tool) ? 1 : 0));
      else if (i >= 0) n += hit(i, ui.tool) ? 1 : 0;
      d.last = i;
    }
    if (!n) return;
    d.n += n;
    paintBoard();
  }
  function up(id: number) {
    const d = drag;
    if (!d || id !== d.id) return;
    drag = null;
    if (!d.n) return;
    past = [...past.slice(-79), d.was];
    keep();
    sync();
    chat();
  }
  /** ほった あとの しろ（ときどき） */
  function chat() {
    const now = clock();
    if (crumbs.length >= 60 && !told.many) {
      told.many = true;
      say(SAY.many, true);
    } else if (ui.tool === "cut" && now - chatAt > 9000 && rand() < 0.35) {
      chatAt = now;
      say(pick(SAY.carve));
    }
  }
  const cellName = (i: number) => `${nb(Math.floor(i / N) + 1, "だんめ")}、${nb((i % N) + 1, "れつめ")}`;
  function tell(i: number) {
    const mark = odai() && ui.guide ? (TARGET[getRec().at][mir(i, N)] ? "、のこす しるし" : "、ほる しるし") : "";
    sr(`${cellName(i)}：${face()[i] ? "ほった" : "ほって いない"}${mark}`);
  }
  /** キーボードから 1 マス */
  function apply(i: number, tool: Tool) {
    if (shiroOn()) return say(SAY.noCut, true);
    const was = face().slice();
    if (hit(i, tool)) {
      past = [...past.slice(-79), was];
      keep();
      sync();
      paintBoard();
    }
    tell(i);
  }
  function undo() {
    const was = past[past.length - 1];
    if (!was || shiroOn()) return;
    past = past.slice(0, -1);
    face().set(was);
    keep();
    sync();
    paintBoard();
    ring("pluck", 0.2, [-5]);
    sr(`ひとつ もどしたよ。ほった マス ${nb(ui.carved, "こ")}。`);
  }
  function reset() {
    if (!face().some(Boolean) || shiroOn()) return;
    past = [...past.slice(-79), face().slice()];
    face().fill(0);
    crumbs = [];
    settle();
    keep();
    sync();
    paintBoard();
    ring("swish", 0.3, [0]);
    sr("けしゴムを ぜんぶ もとに もどしたよ。［もどす］で やりなおせます。");
  }

  /* ── インク ── */

  function dip(c?: number) {
    if (!ui.ready || ui.pressing) return;
    if (c !== undefined) saveRec({ ink: c });
    const now = clock();
    dips = [...dips.filter((t) => now - t < 1800), now];
    const over = ui.over || (ui.ink >= 0.99 && dips.length >= 4);
    if (over && !ui.over) {
      dips = [];
      say(SAY.over, true);
      ring("pop", 0.25, [9, 4, 12], 0.06);
    } else ring("pop", 0.26, [-7, -2], 0.09);
    told.faint = false;
    set({ ink: 1, over, pad: ui.pad + 1, tray: false });
    paintBoard();
    sr(`${INKS[getRec().ink].name}の インクを つけたよ。${odai() ? "紙の「ここに おす」を おしてね。" : "はがきの すきな ところを おしてね。"}`);
  }

  /* ── おす ── */

  function press(at: { x: number; y: number } | null, instant = false): Print | null {
    if (!ui.ready || ui.pressing) return null;
    const o = odai();
    if (ui.ink <= 0.02) {
      say(SAY.noInk, true);
      set({ pad: ui.pad + 1 });
      ring("pluck", 0.2, [-12]);
      sr("はんこに インクが ついて いません。スタンプだいを おしてから、紙に おしてね。");
      return null;
    }
    const sh = shiroOn();
    const n = sh ? SN : N;
    const f = face();
    const bits = Uint8Array.from({ length: n * n }, (_, i) => (sh ? SHIRO_FACE[mir(i, n)] : 1 - f[mir(i, n)]));
    // のこった 所に ついた けしかすは、紙に 白い てんてん（はんたいの 場所）
    const holes: [number, number][] = [];
    if (!sh) for (const m of crumbs) if (!m.out && !f[Math.floor(m.y) * N + Math.floor(m.x)]) holes.push([N - m.x, m.y]);
    const s = o ? SIZE_O : SIZE_J;
    let px = SPOT.x;
    let py = SPOT.y;
    if (!o && at) {
      px = clampN(at.x, s * 0.3, PW - s * 0.3);
      py = clampN(at.y, s * 0.3, PH - s * 0.3);
    } else if (!o) {
      const k = prints.length % 12;
      px = 22 + (k % 4) * 34.7 + (rand() - 0.5) * 4;
      py = 20 + Math.floor(k / 4) * 30 + (rand() - 0.5) * 4;
    }
    const pr: Print = { x: px, y: py, s, n, bits, c: INKS[getRec().ink].c, lv: ui.ink, seed: Math.floor(rand() * 1e9), rot: (rand() - 0.5) * (o ? 0.04 : 0.14), blob: ui.over, holes };
    const quick = instant || calm() || document.hidden;
    if (!quick) paintFly();
    set({ pressing: true, fly: quick ? null : { x: (px / PW) * 100, y: (py / PH) * 100, s: (s / PW) * 100 }, flyN: ui.flyN + 1, res: o ? null : ui.res, hana: 0, tray: false });
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      if (o) {
        lastO = pr;
        paintSheet();
      } else {
        prints.push(pr);
        if (prints.length > 240) prints.shift();
        if (sx) drawPrint(sx, pk, pr);
      }
      sfx("pon");
      ring("pop", 0.3, [-12]);
      // けしかすは 紙に ついて いく・インクは へる
      if (holes.length) crumbs = crumbs.filter((m) => m.out || f[Math.floor(m.y) * N + Math.floor(m.x)] === 1);
      set({ ink: Math.max(0, ui.ink - (sh ? 0.2 : 0.25)), over: false, shake: ui.shake + 1, prints: prints.length, pressed: ui.pressed + 1, crumbs: crumbs.length });
      paintBoard();
      if (clock() - trackAt >= TRACK_GAP) {
        trackAt = clock();
        owe.track++;
      }
    };
    const lift = () => {
      job = null;
      set({ pressing: false, fly: null });
      if (o) judge(pr);
      else after(pr, holes.length > 0, sh);
      payLater();
    };
    if (quick) {
      land();
      lift();
      return pr;
    }
    const t1 = window.setTimeout(land, LAND);
    const t2 = window.setTimeout(lift, LIFT);
    job = () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      land();
      lift();
    };
    return pr;
  }
  /** はじめて 左右が はんたいの 形を おした */
  function wow(p: Print) {
    if (getRec().wow || asym(p.bits, p.n) < 8) return false;
    saveRec({ wow: true });
    say(SAY.wow, true);
    ring("box", 0.3, [7, 4, 0, 12], 0.1);
    return true;
  }
  function judge(p: Print) {
    const at = getRec().at;
    const t = TARGET[at];
    const a = score(p.bits, t);
    const grade: Res["grade"] = a.same === NN ? 3 : a.pass ? 2 : a.total >= 0.8 && a.bal >= 0.75 ? 1 : 0;
    const flip = grade < 2 && score(flipBits(p.bits, N), t).pass;
    let coin = false;
    let all = false;
    if (grade >= 2) {
      const r = getRec();
      coin = !r.paid.includes(at);
      const done = r.done.includes(at) ? r.done : [...r.done, at].sort((x, y) => x - y);
      all = done.length === COUNT && r.done.length < COUNT;
      saveRec({ done, paid: coin ? [...r.paid, at].sort((x, y) => x - y) : r.paid });
      if (coin) owe.coins++;
      if (done.length === COUNT) owe.unlock = true;
    }
    set({ res: { grade, flip, coin, all }, hana: grade >= 2 ? ui.hana + 1 : 0 });
    if (grade >= 2) ring("bell", 0.32, all ? [0, 4, 7, 12, 16, 19] : [0, 4, 7, 12], 0.1);
    else ring("box", 0.26, [7, 4], 0.12);
    const inked = p.bits.reduce((v, b) => v + b, 0);
    if (!wow(p)) {
      const line = all ? SAY.all : grade === 3 ? SAY.hana[1] : grade === 2 ? pick([SAY.hana[0], SAY.hana[2]]) : !inked ? SAY.blank : inked === NN ? SAY.full : flip ? SAY.flip : SAY.near[grade === 1 ? 0 : 1];
      say(line, true);
    }
    const name = ODAI[at].name;
    const more = grade >= 2 ? `「${name}」が できたよ。${coin ? "夢中コイン +1。" : ""}${all ? "おだいが ぜんぶ できました！" : ""}` : flip ? "むきが はんたいに なって いるかも。［したがき］を ためしてね。" : "おてほんと くらべて、ほって、また おしてね。";
    sr(`${GRADE[grade]}${more}`);
  }
  /** じゆうに おした あと（しろの ひとこと・ねんがじょう） */
  function after(p: Print, holed: boolean, sh: boolean) {
    const inked = p.bits.reduce((v, b) => v + b, 0);
    if (prints.length === NENGA && !ui.nenga) {
      set({ nenga: true });
      paintSheet();
      say(SAY.nenga, true);
      ring("bell", 0.3, [0, 4, 7, 12, 16], 0.09);
    } else if (holed && !told.crumbs) {
      told.crumbs = true;
      say(SAY.crumbs, true);
    } else if (!inked) say(SAY.blank, true);
    else if (inked === p.n * p.n) say(SAY.full, true);
    else if (!wow(p)) {
      if (sh) say(pick(SAY.shiro));
      else if (ui.ink < 0.3 && !told.faint) {
        told.faint = true;
        say(SAY.faint);
      }
    }
    sr(`ぽん！ はがきに ${nb(prints.length, "こ")} おしたよ。`);
  }

  /* ── ボタン ── */

  function fresh() {
    job?.();
    past = [];
    crumbs = [];
    settle();
    lastO = null;
    set({ res: null, hana: 0, ink: 0, over: false, tray: false, guide: autoGuide() });
    sync();
    paintBoard();
    paintSheet();
  }
  function go(d: number) {
    if (!ui.ready) return;
    const at = (getRec().at + d + COUNT * 2) % COUNT;
    saveRec({ at });
    fresh();
    ring("chip", 0.2, [12]);
    sr(`おだい ${at + 1}：${ODAI[at].name}。${ODAI[at].kind === "haku" ? "白い 字の はんこ。字の ところを ほろう。" : "形の まわりを ほろう。"}`);
  }
  function setMode(m: Mode) {
    if (!ui.ready || getRec().mode === m) return;
    saveRec({ mode: m });
    fresh();
    ring("chip", 0.2, [m === "o" ? 7 : 12]);
    sr(m === "o" ? "おだい。紙の 左の おてほんと おなじ 形が 出るように ほろう。" : "じゆう。すきな 形に ほって、はがきに なんども おそう。");
  }
  function setStamp(s: Stamp) {
    if (!ui.ready || odai() || ui.stamp === s) return;
    job?.();
    past = [];
    crumbs = [];
    settle();
    set({ stamp: s, ink: 0, over: false });
    sync();
    paintBoard();
    ring("chip", 0.2, [s === "shiro" ? 16 : 12]);
    if (s === "shiro") say(SAY.hello, true);
    sr(s === "shiro" ? "しろの はんこ。インクを つけて おしてね。" : "じぶんの はんこ。");
  }
  function guide() {
    if (!ui.ready || !odai()) return;
    const on = !ui.guide;
    set({ guide: on, trace: on && !calm() ? ui.trace + 1 : ui.trace });
    paintBoard();
    ring(on ? "swish" : "pluck", 0.25, [on ? 0 : -5]);
    if (on) {
      say(SAY.guide, true);
      sr("したがきを うつしたよ。はんたいに うつったね。ななめ線の ところを ほろう。");
    } else sr("したがきを けしたよ。");
  }
  function flipFace() {
    if (!ui.ready || odai() || shiroOn()) return;
    job?.();
    const side = getRec().side === 1 ? 0 : 1;
    saveRec({ side });
    past = [];
    crumbs = [];
    settle();
    set({ flip: ui.flip + 1, ink: 0, over: false });
    sync();
    window.clearTimeout(flipT);
    if (calm()) paintBoard();
    else flipT = window.setTimeout(paintBoard, 170);
    ring("swish", 0.28, [0]);
    sr(`けしゴムを うらがえしたよ（${side ? "うら" : "おもて"}）。`);
  }
  function brush() {
    if (!crumbs.length) return;
    ring("swish", 0.28, [0]);
    if (calm()) {
      crumbs = [];
      paintBoard();
      set({ crumbs: 0 });
    } else {
      for (const m of crumbs) {
        m.out = true;
        m.vx = 9 + rand() * 8;
        m.vy = (rand() - 0.5) * 5;
      }
      kick();
    }
    sr("けしかすを はらったよ。");
  }
  function clearPaper() {
    if (!prints.length) return;
    job?.();
    prints = [];
    set({ prints: 0, nenga: false });
    paintSheet();
    ring("swish", 0.3, [0]);
    sr("あたらしい はがきに したよ。");
  }
  /** はがきを 画像に（1 mm を 8 画素） */
  function png(): Promise<Blob | null> {
    const k = 8;
    const cv = Object.assign(document.createElement("canvas"), { width: PW * k, height: PH * k });
    const x = cv.getContext("2d");
    if (!x) return Promise.resolve(null);
    paperBg(x, cv.width, cv.height, k, false, ui.nenga);
    for (const p of prints) drawPrint(x, k, p);
    return new Promise((ok) => cv.toBlob(ok, "image/png"));
  }
  /** ほかの タブ・演出・遠く：なぞりを はなす・おす うごきと けしかすは すぐ おわりまで */
  function release() {
    if (drag) up(drag.id);
    job?.();
    if (raf || moving()) {
      settle();
      paintBoard();
      set({ crumbs: crumbs.length });
    }
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => ui,
    attach(b: HTMLCanvasElement, s: HTMLCanvasElement, f: HTMLCanvasElement) {
      board = b;
      sheet = s;
      flyCv = f;
      bx = b.getContext("2d");
      sx = s.getContext("2d");
      const r = getRec();
      cuts = ODAI.map((_, i) => unpack(r.cut[i]) ?? new Uint8Array(NN));
      faces = [0, 1].map((k) => unpack(r.face[k]) ?? new Uint8Array(NN));
      f.width = f.height = 120;
      const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
      ro?.observe(b);
      ro?.observe(s);
      sync({ ready: true, guide: autoGuide() });
      fit();
      paintBoard();
      paintSheet();
      return () => ro?.disconnect();
    },
    destroy() {
      job?.();
      drag = null;
      window.cancelAnimationFrame(raf);
      raf = 0;
      window.clearTimeout(sayT);
      window.clearTimeout(flipT);
    },
    release,
    kick,
    down,
    move,
    up,
    dip,
    press,
    undo,
    reset,
    go,
    setMode,
    setStamp,
    guide,
    flipFace,
    brush,
    clearPaper,
    png,
    setTool(t: Tool) {
      if (ui.tool === t || shiroOn()) return;
      set({ tool: t });
      ring("chip", 0.18, [t === "cut" ? 7 : 4]);
      sr(t === "cut" ? "ほる どうぐ（彫刻刀）に したよ。" : "うめる どうぐに したよ。ほった マスを もとに もどせます。");
    },
    toggleTray: () => set({ tray: !ui.tray }),
    closeTray: () => void (ui.tray && set({ tray: false })),
    /** キーボード（つかったら true） */
    key(e: KeyboardEvent) {
      if (!ui.ready) return false;
      const k = e.key;
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "z") {
        undo();
        return true;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return false;
      const d = k === "ArrowLeft" ? [-1, 0] : k === "ArrowRight" ? [1, 0] : k === "ArrowUp" ? [0, -1] : k === "ArrowDown" ? [0, 1] : null;
      if (d) {
        const cur = clampN(Math.floor(ui.cur / N) + d[1], 0, N - 1) * N + clampN((ui.cur % N) + d[0], 0, N - 1);
        set({ cur, kbd: true });
        if (e.shiftKey) apply(cur, ui.tool);
        else {
          paintBoard();
          tell(cur);
        }
        return true;
      }
      if (k === " " || k === "Enter") {
        if (!e.repeat) apply(ui.cur, face()[ui.cur] ? "fill" : "cut");
        return true;
      }
      if (k === "Backspace" || k === "Delete") {
        apply(ui.cur, "fill");
        return true;
      }
      return false;
    },
    focus(kbd: boolean) {
      if (!kbd || ui.kbd || !ui.ready) return;
      set({ kbd: true });
      paintBoard();
      tell(ui.cur);
    },
    blur() {
      if (!ui.kbd) return;
      set({ kbd: false });
      paintBoard();
    },
    dev: DEV
      ? {
          state: () => ({ ...ui, rec: getRec(), raf: raf > 0, job: !!job, face: pack(face()), crumbsOut: crumbs.filter((m) => m.out).length, last: lastO ? score(lastO.bits, TARGET[getRec().at]) : null }),
          /** おだい n の こたえ（左右 はんたい）を ほる。mirrored を false に すると おてほんの まま（まちがい） */
          solve(n: number, mirrored = true) {
            if (!ui.ready) return -1;
            if (!odai()) setMode("o");
            if (getRec().at !== n) go(n - getRec().at);
            const t = TARGET[n];
            face().set(Uint8Array.from(t, (_, i) => 1 - t[mirrored ? mir(i, N) : i]));
            past = [];
            crumbs = [];
            keep();
            sync();
            paintBoard();
            return ui.carved;
          },
          score: () => (lastO ? score(lastO.bits, TARGET[getRec().at]) : null),
          /** 描く 重さ（ミリ秒） */
          bench(times = 20) {
            const t0 = clock();
            for (let i = 0; i < times; i++) paintBoard();
            const t1 = clock();
            for (let i = 0; i < times; i++) paintSheet();
            const t2 = clock();
            return { boardMs: Math.round(((t1 - t0) / times) * 100) / 100, sheetMs: Math.round(((t2 - t1) / times) * 100) / 100, prints: prints.length, w: board?.width ?? 0 };
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

/** キーボードで えらんだか（:focus-visible を しらない ブラウザでは false） */
const focusVisible = (el: Element) => {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
};
/** したがきを うつす トレーシングペーパー（おてほんの 形。うらがえると はんたい） */
function Trace({ at }: { at: number }) {
  const t = TARGET[at];
  let d = "";
  for (let i = 0; i < NN; i++) if (t[i]) d += `M${i % N} ${Math.floor(i / N)}h1v1h-1z`;
  return (
    <svg viewBox={`0 0 ${N} ${N}`} shapeRendering="crispEdges">
      <rect width={N} height={N} fill="rgb(250 250 246 / 0.8)" />
      <path d={d} fill="rgb(70 74 92 / 0.5)" />
    </svg>
  );
}

export function SecretHanko() {
  const rec = useRec();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLCanvasElement>(null);
  const flyRef = useRef<HTMLCanvasElement>(null);
  const iroRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  // しろの 絵は 1 回だけ 作る（ふきだしが かわる たびに 描きなおさない。着がえは secret-shiro が 知らせる）
  const shiro = useMemo(() => <DressedShiro size={40} />, []);

  useEffect(() => {
    const box = boxRef.current;
    const b = boardRef.current;
    const s = sheetRef.current;
    const f = flyRef.current;
    if (!box || !b || !s || !f) return;
    let detach: (() => void) | null = null;
    let idle = 0;
    const ready = () => void (detach ??= game.attach(b, s, f));
    const soon = () => {
      if (detach || idle) return;
      idle = typeof requestIdleCallback === "function" ? requestIdleCallback(ready, { timeout: 400 }) : window.setTimeout(ready, 60);
    };
    const see = (fn: (e: IntersectionObserverEntry) => void, init: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => fn(es[es.length - 1]), init);
      io.observe(box);
      return io;
    };
    const eyes = [see((e) => void (e.isIntersecting && soon()), { rootMargin: "600px 0px" }), see((e) => void (!e.isIntersecting && game.release()), { threshold: 0 })];
    if (typeof IntersectionObserver === "undefined") soon();
    const off = on((e) => void (e.type === "play" && game.release()));
    const onVis = () => (document.hidden ? game.release() : game.kick());
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", payOut);
    const w = window as unknown as Record<string, unknown>;
    if (DEV && game.dev) {
      const dev = game.dev;
      w.__muchuHanko = {
        ...dev,
        wrong: (n: number) => dev.solve(n, false),
        ink: (c?: number) => game.dip(c),
        press: (x?: number, y?: number) => game.press(x === undefined || y === undefined ? null : { x, y }, true)?.bits.reduce((a, v) => a + v, 0) ?? null,
        mode: game.setMode,
        stamp: game.setStamp,
        guide: game.guide,
        brush: game.brush,
        png: async () => (await game.png())?.size ?? 0,
      };
    }
    return () => {
      for (const io of eyes) io?.disconnect();
      if (idle && typeof cancelIdleCallback === "function") cancelIdleCallback(idle);
      window.clearTimeout(idle);
      off();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", payOut);
      if (DEV) delete w.__muchuHanko;
      detach?.();
      game.destroy();
      payOut();
    };
  }, [game]);
  // いろの トレーは、ほかの 所を おすと とじる
  useEffect(() => {
    if (!g.tray) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(".hs-hc-tray, .hs-hc-iro")) game.closeTray();
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [g.tray, game]);
  useEffect(() => {
    if (!shown) return;
    return () => URL.revokeObjectURL(shown);
  }, [shown]);

  const press = (fn: () => void) => () => {
    primeAudio();
    fn();
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    primeAudio();
    game.closeTray();
    if (!game.down(e.nativeEvent, e.currentTarget)) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、けしゴムの 上なら ほれる */
    }
  };
  const onPaper = (e: ReactMouseEvent<HTMLButtonElement>) => {
    primeAudio();
    const r = e.currentTarget.getBoundingClientRect();
    if (e.detail === 0 || r.width < 1) return void game.press(null);
    game.press({ x: ((e.clientX - r.left) / r.width) * PW, y: ((e.clientY - r.top) / r.height) * PH });
  };
  const pickInk = (i: number) => {
    primeAudio();
    game.dip(i);
    iroRef.current?.focus();
  };
  const save = async () => {
    if (busy || !g.prints) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const b = await game.png();
      if (!b) throw new Error("png");
      const file = typeof File === "function" ? new File([b], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "白紙はんこ" });
          setSaid("画像を、共有の 画面に 出しました。");
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setShown(URL.createObjectURL(b));
        setSaid("画像を 出しました。長押しして 保存してね。");
        return;
      }
      const url = URL.createObjectURL(b);
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.35, [0, 7, 12]);
      setSaid(`画像を 保存しました（${FILE}）。`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setBusy(false);
    }
  };
  const closeShown = () => {
    setShown(null);
    saveRef.current?.focus();
  };

  const o = rec.mode === "o";
  const at = rec.at;
  const od = ODAI[at] ?? ODAI[0];
  const ink = INKS[rec.ink] ?? INKS[0];
  const sh = !o && g.stamp === "shiro";
  const res = o ? g.res : null;
  const step = !g.ready || g.pressing || res ? 0 : g.ink <= 0.02 ? (g.carved || sh || !o ? 1 : 0) : 2;
  const first = g.ready && !g.carved && !g.pressed && !sh;
  const tip = first ? (o ? (od.kind === "haku" ? "字の ところを ほろう" : "なぞって ほろう") : "すきな 形に ほろう") : "";
  const hint = !g.ready
    ? ""
    : g.pressing
      ? "ぽん！"
      : res
        ? GRADE[res.grade]
        : first && o
          ? od.hint
          : step === 1
            ? o
              ? "ほれたら ① インクを つけよう"
              : "① インクを つけよう"
            : step === 2
              ? o
                ? "② 紙の「ここに おす」を おそう"
                : "② はがきの すきな ところを おそう"
              : "けしゴムを ほって、はんこを つくろう";
  const sub = res ? (res.grade >= 2 ? `「${od.name}」が できたよ！` : res.flip ? "むきが はんたい かも？［したがき］を ためしてね" : "おてほんと くらべて、また おしてね") : "";
  const tags = res && res.grade >= 2 ? [res.coin ? "夢中コイン +1" : "", res.all ? "ぜんぶ できた！" : ""].filter(Boolean) : [];
  const nextAt = o && res && res.grade >= 2 ? [1, 2, 3, 4, 5, 6, 7].map((d) => (at + d) % COUNT).find((i) => !rec.done.includes(i)) ?? -1 : -1;
  const boardLabel = sh
    ? "しろの はんこ（けしゴムの 上では 左右が はんたい。ほれません）"
    : `けしゴム（${N}\u00a0×\u00a0${N}\u00a0マス）。ほった マス ${nb(g.carved, "こ")}。なぞると ${g.tool === "cut" ? "ほる" : "うめる"}。矢印キーで うごいて、スペースで ほる・うめる`;
  const paperLabel = o
    ? `紙。左に おてほん「${od.name}」。右の「ここに おす」に はんこを おします${res ? `。いまの けっか：${GRADE[res.grade]}` : ""}`
    : `はがき。おした はんこ ${nb(g.prints, "こ")}。おすと はんこを おします（キーボードでは じゅんに ならべます）`;
  const flyStyle = g.fly ? ({ "--x": `${g.fly.x}%`, "--y": `${g.fly.y}%`, "--s": `${g.fly.s}%` } as CSSProperties) : undefined;

  return (
    <section className="hm-sec hs-hc" aria-labelledby="hs-hc-h">
      <div className="hm-wrap">
        <h2 id="hs-hc-h" className="hm-h2 px-title">
          白紙<wbr />はんこ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"けしゴムを ほって、"}</span>
          <span className="keep">{"はんこを つくろう。"}</span>
          <span className="keep">{"おすと、むきが はんたいに なるよ。"}</span>
        </p>

        <div className="hs-hc-game">
          <div ref={boxRef} className={`hs-hc-stage is-${rec.mode}`}>
            <div className="hs-hc-hud">
              {o ? (
                <div className="hs-hc-nav">
                  <button type="button" className="hs-hc-arrow" aria-label="まえの おだい" onClick={press(() => game.go(-1))}>
                    <i aria-hidden="true" />
                  </button>
                  <p className="hs-hc-card">
                    <b>{`${at + 1}. ${od.name}`}</b>
                    <span className="hs-hc-marks" role="img" aria-label={`はなまるの おだい ${nb(rec.done.length, "こ")}（ぜんぶで ${nb(COUNT, "こ")}）`}>
                      {ODAI.map((x, i) => (
                        <i key={x.name} className={`${rec.done.includes(i) ? "is-done" : ""}${i === at ? " is-at" : ""}`} />
                      ))}
                    </span>
                  </p>
                  <button type="button" className="hs-hc-arrow is-next" aria-label="つぎの おだい" onClick={press(() => game.go(1))}>
                    <i aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="hs-hc-seg" role="group" aria-label="おす はんこ">
                  <button type="button" aria-pressed={!sh} onClick={press(() => game.setStamp("mine"))}>
                    じぶんの はんこ
                  </button>
                  <button type="button" aria-pressed={sh} onClick={press(() => game.setStamp("shiro"))}>
                    しろの はんこ
                  </button>
                </div>
              )}
            </div>

            <div className="hs-hc-carve">
              <div
                className={`hs-hc-eraser${g.flip ? ` is-fl${g.flip % 2}` : ""}${sh ? " is-shiro" : ""}`}
                tabIndex={0}
                role="application"
                aria-label={boardLabel}
                aria-describedby="hs-hc-keys"
                onPointerDown={onDown}
                onPointerMove={(e) => game.move(e.nativeEvent)}
                onPointerUp={(e) => game.up(e.pointerId)}
                onPointerCancel={(e) => game.up(e.pointerId)}
                onLostPointerCapture={(e) => game.up(e.pointerId)}
                onKeyDown={(e) => void (game.key(e.nativeEvent) && e.preventDefault())}
                onFocus={(e) => game.focus(focusVisible(e.currentTarget))}
                onBlur={() => game.blur()}
                onContextMenu={(e) => e.preventDefault()}
              >
                <canvas ref={boardRef} className="hs-hc-board" width={1} height={1} />
                {o && g.trace > 0 && (
                  <span key={g.trace} className="hs-hc-trace" aria-hidden="true">
                    <Trace at={at} />
                  </span>
                )}
                {tip && (
                  <span className="hs-hc-tip" aria-hidden="true">
                    {tip}
                  </span>
                )}
              </div>
              <div className="hs-hc-tools" role="group" aria-label="どうぐ">
                <button type="button" className="hs-hc-tool is-cut" aria-pressed={g.tool === "cut"} aria-disabled={sh || undefined} onClick={press(() => game.setTool("cut"))}>
                  <i aria-hidden="true" />
                  <span>ほる</span>
                </button>
                <button type="button" className="hs-hc-tool is-fill" aria-pressed={g.tool === "fill"} aria-disabled={sh || undefined} onClick={press(() => game.setTool("fill"))}>
                  <i aria-hidden="true" />
                  <span>うめる</span>
                </button>
                <button type="button" className="hs-hc-tool is-undo" aria-disabled={sh || !g.undo || undefined} onClick={press(game.undo)}>
                  <i aria-hidden="true" />
                  <span>もどす</span>
                </button>
                <button type="button" className="hs-hc-tool is-reset" aria-label="ぜんぶ もどす" aria-disabled={sh || !g.carved || undefined} onClick={press(game.reset)}>
                  <i aria-hidden="true" />
                  <span aria-hidden="true">ぜんぶ</span>
                </button>
                {o ? (
                  <button type="button" className={`hs-hc-tool is-guide${res?.flip ? " is-call" : ""}`} aria-pressed={g.guide} onClick={press(game.guide)}>
                    <i aria-hidden="true" />
                    <span>したがき</span>
                  </button>
                ) : (
                  <button type="button" className="hs-hc-tool is-flip" aria-label={`けしゴムを うらがえす（いまは ${rec.side ? "うら" : "おもて"}）`} aria-disabled={sh || undefined} onClick={press(game.flipFace)}>
                    <i aria-hidden="true" />
                    <span aria-hidden="true">{rec.side ? "おもてへ" : "うらへ"}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="hs-hc-press">
              <div className="hs-hc-inks">
                <button type="button" className={`hs-hc-pad${step === 1 ? " is-call" : ""}`} style={{ "--c": ink.c } as CSSProperties} aria-label={`スタンプだい（${ink.name}）。おすと はんこに インクが つきます`} onClick={press(() => game.dip())}>
                  <i key={g.pad} className={g.pad ? "is-dip" : undefined} aria-hidden="true" />
                  <span aria-hidden="true">インク</span>
                  <b className="hs-hc-step" aria-hidden="true">
                    1
                  </b>
                </button>
                <button ref={iroRef} type="button" className="hs-hc-iro" aria-expanded={g.tray} aria-controls="hs-hc-tray" onClick={press(game.toggleTray)} onKeyDown={(e) => void (e.key === "Escape" && game.closeTray())}>
                  いろ
                </button>
                {g.tray && (
                  <div id="hs-hc-tray" className="hs-hc-tray" role="group" aria-label="インクの いろ" onKeyDown={(e) => void (e.key === "Escape" && (game.closeTray(), iroRef.current?.focus()))}>
                    {INKS.map((x, i) => (
                      <button key={x.c} type="button" style={{ "--c": x.c } as CSSProperties} aria-pressed={rec.ink === i} aria-label={x.name} onClick={() => pickInk(i)} />
                    ))}
                  </div>
                )}
                <button type="button" className={`hs-hc-brush${g.crumbs >= 30 ? " is-call" : ""}`} aria-disabled={!g.crumbs || undefined} onClick={press(game.brush)}>
                  はらう
                </button>
              </div>
              <button type="button" className={`hs-hc-paper${g.shake ? ` is-sh${g.shake % 2}` : ""}${step === 2 ? " is-call" : ""}`} aria-label={paperLabel} onClick={onPaper}>
                <canvas ref={sheetRef} className="hs-hc-sheet" width={1} height={1} />
                {o && (
                  <span className="hs-hc-lbl is-l" aria-hidden="true">
                    おてほん
                  </span>
                )}
                {o && !res && !g.pressing && (
                  <span className="hs-hc-lbl is-r" aria-hidden="true">
                    ここに おす
                  </span>
                )}
                <span className={`hs-hc-fly${g.fly ? ` is-go${g.flyN % 2}` : ""}`} style={flyStyle} aria-hidden="true">
                  <canvas ref={flyRef} width={1} height={1} />
                </span>
                {o && g.hana > 0 && (
                  <svg key={g.hana} className="hs-hc-hana" viewBox="0 0 100 100" aria-hidden="true">
                    <path d={HANA[0]} pathLength={1} />
                    <path d={HANA[1]} pathLength={1} />
                  </svg>
                )}
                <b className="hs-hc-step" aria-hidden="true">
                  2
                </b>
              </button>
            </div>

            <div className={`hs-hc-talk${res ? ` is-g${res.grade}` : ""}`}>
              {g.ready && (
                <span className={`hs-hc-shiro${g.say ? ` is-h${g.sayN % 2}` : ""}`} aria-hidden="true">
                  {shiro}
                </span>
              )}
              <p className="hs-hc-bub">
                {g.say ? (
                  <span key={g.sayN} className="hs-hc-say">
                    {g.say}
                  </span>
                ) : (
                  <>
                    <b>{hint}</b>
                    {sub && <small>{sub}</small>}
                  </>
                )}
              </p>
              {tags.length > 0 && (
                <span className="hs-hc-tags">
                  {tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </span>
              )}
              {nextAt >= 0 && (
                <button type="button" className="hm-btn hm-btn--main hs-hc-next" onClick={press(() => game.go(nextAt - at))}>
                  つぎの おだい
                </button>
              )}
            </div>
          </div>

          <div className="hs-hc-side">
            <div className="hs-hc-side-a">
              <div className="hs-hc-seg hs-hc-modes" role="group" aria-label="あそびかた">
                <button type="button" aria-pressed={o} onClick={press(() => game.setMode("o"))}>
                  おだい
                </button>
                <button type="button" aria-pressed={!o} onClick={press(() => game.setMode("j"))}>
                  じゆう
                </button>
              </div>
              {!o && (
                <div className="hs-hc-free">
                  <button ref={saveRef} type="button" className="hm-btn hm-btn--main" aria-disabled={!g.prints || busy || undefined} aria-busy={busy} onClick={() => void save()}>
                    {busy ? "つくっています…" : "ほぞん"}
                  </button>
                  <button type="button" className="hm-btn" aria-disabled={!g.prints || undefined} onClick={press(game.clearPaper)}>
                    あたらしい はがき
                  </button>
                  {said && (
                    <p className="hs-hc-said" aria-live="polite">
                      {said}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="hs-hc-side-b">
              <p className="hs-hc-stat">
                <span className="keep">{`はなまる ${rec.done.length}\u00a0/\u00a0${COUNT}`}</span>
                {!o && <span className="keep">{`おした はんこ ${nb(g.prints, "こ")}`}</span>}
              </p>
              <SoundSwitch />
              <p className="hs-hc-note">
                <span className="keep">けしゴムに のこった ところに</span> <span className="keep">インクが ついて、</span>
                <span className="keep">紙には 左右 はんたいに うつるよ。</span>
              </p>
              <p id="hs-hc-keys" className="hs-hc-keys">
                <span className="keep">キーボードでは 矢印で うごいて、</span>
                <span className="keep">スペースで ほる・うめる。</span>
                <span className="keep">Shift＋矢印で つづけて ほる。</span>
                <span className="keep">Ctrl＋Z で もどす</span>
              </p>
            </div>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {g.sr}
        </p>

        {shown && (
          <div className="hs-hc-shown" role="dialog" aria-modal="true" aria-label="保存する 画像" onKeyDown={(e) => void (e.key === "Escape" && closeShown())}>
            <div className="hs-hc-shown-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL） */}
              <img src={shown} alt="白紙はんこで おした はがきの 画像" />
              <p>
                <span className="keep">画像を 長押しして、</span>
                <span className="keep">「写真に 保存」などを えらんでね。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closeShown}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
