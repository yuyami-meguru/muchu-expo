"use client";

/*
 * しろと ホッケー（ひみつのホーム）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * たての 紙の 台（スマホ 1 画面）。下が あなたの ゴール、上が しろの ゴール。うごきと しろの 考えは secret-hockey-engine.ts
 * - あおい マレットは ゆび・マウス（しあいの あいだは おさなくても ついてくる）・やじるしキー（WASD でも）で うごかす。じぶんの 半分だけ。
 *   白い 紙の パックは、はじく たびに ふちの 色が 8 色（ド〜たかい ド）を すすみ、その 音が なる。5 点 先に とったら かち
 * - しろ（やさしい・ふつう・つよい）：マレットに しろの かお（入れられると びっくり→しょんぼり・入れると にこにこ・ねらう・ぼんやり）。
 *   ふたりで：1 台を むかいあって（上の 人は ピンク。それぞれの 半分で さわった 指に ついていく。上の 帯と 字は さかさま。上の 人の キーは WASD）
 * - たのしい こと：ゴールで 8 色の 紙ふぶき・あと 1 点で きまる シュートは スロー・パックの あとは いまの 色・かべに 当てて 入れたら「ナイス！」・
 *   はやい 球は「スマッシュ！」・8 回 つづくと「にじいろ！」
 * - ごほうび（どれも その 字が 出て 0.8 秒あと。それより 早く ページを はなれたら その とき）：
 *   しろから 1 点 とる → きょうの おねがい track("hockey")（この ページで 1 回）・「つよい」しろに かつ → ひみつ unlock("hockey")。夢中コインは わたさない
 * - 記録は その端末だけ（localStorage の muchu-hockey。{ v: 1, wins: { easy, normal, hard } }＝しろに かった 回数）。残せない ブラウザでも 遊べる
 * - 台の 上だけ ページが うごかない（touch-action: none）。台の まわり・上と 下の 帯では ページを うごかせる
 * - コマを 回すのは うごいている あいだだけ。ほかの タブ・白紙の 演出・台が かくれたら 止める（おすと つづき。少し ゆっくりから）。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuHockey（peek・score(下, 上)・puck(x, y, vx, vy)・mallet(どっち, x, y)・mode(l)・step(秒)・auto(on)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { ARMS, brain, DT, GX0, GX1, H, inHalf, LEVELS, MR, newWorld, PR, reach, serve, setBrain, step, VMAX, W, WIN, type Ev, type Level, type Side } from "./secret-hockey-engine";
import { audioReady, playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-hockey.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}

const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const NAVY = "#1f2547";
const NAME: Record<Level, string> = { easy: "やさしい", normal: "ふつう", hard: "つよい" };
/** 1 人の ときの WASD は やじるしと 同じ */
const WASD: Record<string, string> = { w: "ArrowUp", a: "ArrowLeft", s: "ArrowDown", d: "ArrowRight" };
/** つよい しろと 同じ 考えで、あなたの マレットを うごかす（確かめる用） */
const AUTO = { ...ARMS.hard, speed: 330, hit: 520, react: 0.18 };

/* ───── その端末だけの記録（localStorage の muchu-hockey） ───── */

const KEY = "muchu-hockey";
type Rec = { v: 1; wins: Readonly<Record<Level, number>> };
const NO_REC: Rec = { v: 1, wins: { easy: 0, normal: 0, hard: 0 } };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, 99999) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const w = (o.wins && typeof o.wins === "object" ? o.wins : {}) as Record<string, unknown>;
    return { v: 1, wins: { easy: num(w.easy), normal: num(w.normal), hard: num(w.hard) } };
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
/** この ページで もう しろから 1 点 とったか（きょうの おねがいは 1 回だけ） */
let tracked = false;

/* ───── 絵（canvas。120 × 180 マスの 紙の 台。台と こまは 先に 作って、のばして 見せる） ───── */

type Mode = Level | "duo";
type Phase = "ready" | "live" | "goal" | "over";
/** しろの かお：0 ふつう・1 ねらう・2 びっくり・3 にこにこ・4 しょんぼり・5 ぼんやり */
type Mood = 0 | 1 | 2 | 3 | 4 | 5;
type Result = { win: Side; score: readonly [number, number]; mode: Mode; wins: number; secret: boolean };
type Ui = { phase: Phase; held: boolean; mode: Mode | null; score: readonly [number, number]; mood: Mood; result: Result | null; tip: boolean };
const UI0: Ui = { phase: "ready", held: false, mode: null, score: [0, 0], mood: 0, result: null, tip: true };
/** began：しあいが はじまった（スマホなら 台が ぜんぶ 見える ように） */
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; began(): void };
/** 字・きらきら（n こ）・なみ・紙ふぶき（[vx, vy, 色, ずれ]）・ゴールの 口の ひかり */
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; n?: number; wave?: boolean; slot?: boolean; conf?: number[][] };
type Game = ReturnType<typeof createGame>;
type Art = { c: CanvasRenderingContext2D; bg: HTMLCanvasElement; spr: Record<string, HTMLCanvasElement>; font: string };

/** 色の 字 → [r, g, b, a]（#rrggbb と rgba(…)） */
const rgbaOf = new Map<string, number[]>();
function rgba(col: string) {
  let v = rgbaOf.get(col);
  if (!v) {
    const n: number[] = (col.match(/[\d.]+/g) ?? []).map(Number);
    v = col[0] === "#" ? [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)).concat(255) : [n[0], n[1], n[2], Math.round((n[3] ?? 1) * 255)];
    rgbaOf.set(col, v);
  }
  return v;
}
/** マス目の 絵を 作る（f が 色を かえす マスだけ ぬる。1 まいの ImageData に 書いて いちどに おく） */
function bake(w: number, h: number, f: (x: number, y: number) => string | null) {
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const c = cv.getContext("2d");
  if (!c) return cv;
  const img = c.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const col = f(x, y);
      if (col) img.data.set(rgba(col), (y * w + x) * 4);
    }
  c.putImageData(img, 0, 0);
  return cv;
}
/** まるい 絵（d マス。r は まん中からの きょり） */
function disc(d: number, f: (x: number, y: number, r: number) => string | null) {
  return bake(d, d, (x, y) => {
    const r = Math.hypot(x + 0.5 - d / 2, y + 0.5 - d / 2);
    return r > d / 2 ? null : f(x, y, r);
  });
}
/** しろの かおの マス（22 マスの マレットの 上。紺・s あせ（水色）・h ほっぺ（ピンク））。Mood の じゅん */
const FACES: readonly (readonly (readonly [number, number, string?])[])[] = [
  [[8, 11], [8, 12], [13, 11], [13, 12], [10, 15], [11, 15]],
  [[7, 9], [8, 10], [14, 9], [13, 10], [8, 12], [13, 12], [9, 15], [10, 15], [11, 15], [12, 15]],
  [[7, 11], [8, 11], [7, 12], [8, 12], [13, 11], [14, 11], [13, 12], [14, 12], [10, 15], [11, 15], [10, 16], [11, 16]],
  [[7, 12], [8, 11], [9, 12], [12, 12], [13, 11], [14, 12], [9, 15], [10, 16], [11, 16], [12, 15], [5, 14, "h"], [6, 14, "h"], [15, 14, "h"], [16, 14, "h"]],
  [[7, 9], [8, 8], [14, 9], [13, 8], [8, 11], [8, 12], [13, 11], [13, 12], [9, 16], [10, 15], [11, 15], [12, 16], [17, 10, "s"], [17, 11, "s"], [16, 11, "s"]],
  [[7, 12], [8, 12], [13, 12], [14, 12], [10, 15], [11, 15]],
];

function createGame(cv: HTMLCanvasElement, hooks: Hooks, first: Mode) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: Art | null = null;
  let [S, gone, held, seen, baked] = [1, false, false, true, ""];
  let mode = first;
  let phase: Phase = "ready";
  let w = newWorld();
  const score: [number, number] = [0, 0];
  /** gt：遊びの 時計（秒。止めた あいだは すすまない）・shakeAt：ゆれた 時・napSaid：「ふわぁ」と いった 時 */
  let [gt, raf, last, acc, slowAt, payT, overAt, cost, shakeAt, tickN, napSaid] = [0, 0, 0, 0, -9, 0, 0, 0, -9, 0, -9];
  /** slowmo：きまる シュートの スロー・mood：しろの かお（moodHold を moodTo まで） */
  let [slowmo, mood, moodHold, moodTo] = [false, 0 as Mood, 0 as Mood, -9];
  let [autoOn, tipOn] = [false, true];
  let bubble = { s: "", t: -9 };
  const trail: number[] = [];
  const fx: Fx[] = [];
  const due: { at: number; f: () => void }[] = [];
  /** おしている キー（やじるし＝下・ふたりでの wasd＝上）と おしはじめた 時 */
  const keys = new Map<string, number>();
  const owe = { track: false, unlock: false };
  const duo = () => mode === "duo";

  /* ── 描く ── */

  const later = (sec: number, f: () => void) => void due.push({ at: gt + sec, f });
  const say = (s: string) => (bubble = { s, t: gt });
  const popText = (x: number, y: number, s: string, c: string, big = false) => fx.push({ t: gt, x, y, s, c, big });
  const spark = (x: number, y: number, c: string, n = 8) => fx.push({ t: gt, x, y, c, n: calm() ? Math.min(n, 4) : n });
  function confetti(x: number, y: number, down: boolean, n = 44) {
    if (!calm()) fx.push({ t: gt, x, y, c: "", conf: Array.from({ length: n }, (_, i) => [(rand() - 0.5) * 150, (down ? 1 : -1) * (40 + rand() * 110), i % 8, rand() * 9]) });
  }
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    S = cv.width / W;
    draw();
  }
  /** 紙の 台（罫線・まん中の 線と 8 色の 点・ゴールの まえ・わく・ゴールの 口） */
  function table(dark: boolean) {
    const [paper, rule] = dark ? ["#e9edf5", "#d4deee"] : ["#ffffff", "#e3eef9"];
    const tint = [dark ? "#e1e7f4" : "#eef1fb", duo() ? (dark ? "#f2e2ec" : "#fdeef5") : dark ? "#e4e8f0" : "#f1f3f8"];
    const dots = HEX.map((_, k) => [W / 2 + Math.cos((k / 8) * Math.PI * 2 - Math.PI / 2) * 16, H / 2 + Math.sin((k / 8) * Math.PI * 2 - Math.PI / 2) * 16]);
    return bake(W, H, (x, y) => {
      const [cx, cy] = [x + 0.5, y + 0.5];
      if (x < 2 || x >= W - 2) return NAVY;
      if (y < 2 || y >= H - 2) return cx > GX0 && cx < GX1 && y !== 0 && y !== H - 1 ? "#3b3f4f" : NAVY;
      if ((Math.abs(cx - GX0) < 2 || Math.abs(cx - GX1) < 2) && (y < 4 || y >= H - 4)) return NAVY;
      const k = dots.findIndex(([dx, dy]) => Math.abs(cx - dx) < 1.6 && Math.abs(cy - dy) < 1.6);
      if (k >= 0) return HEX[k];
      if (Math.abs(Math.hypot(cx - W / 2, cy - H / 2) - 16) < 0.6 && Math.floor(Math.atan2(cy - H / 2, cx - W / 2) * 9) & 1) return "#9aa4c2";
      if (y === H / 2 && x % 6 < 4) return "#9aa4c2";
      for (const s of [0, 1] as const) {
        const d = Math.hypot(cx - W / 2, cy - (s ? 0 : H));
        if (Math.abs(d - 26) < 0.6 && x % 3 < 2) return "#b9c3db";
        if (d < 26) return tint[s];
      }
      return y % 10 === 5 ? rule : paper;
    });
  }
  /** パック（0 はじめの 灰色・1〜8 は 8 色の ふち）・マレット（あおい・ピンク・しろの かお 6 つ）・かげ */
  function sprites() {
    const spr: Record<string, HTMLCanvasElement> = {};
    ["#c9d3e6", ...HEX].forEach((col, k) => (spr[`p${k}`] = disc(13, (x, y, r) => (r > 5.6 ? NAVY : r > 3.5 ? col : x === 5 && y === 4 ? "#dfe7f7" : "#ffffff"))));
    for (const [id, body, dark, knob, lite] of [["you", "#3b5cc4", "#25398a", "#6f8de6", "#b4c6f5"], ["duo", "#ee82b4", "#c4568a", "#f5a8cc", "#ffe3f0"]] as const)
      spr[id] = disc(22, (x, y, r) => (r > 10.2 ? NAVY : r > 9 ? (x + y > 23 ? dark : body) : r > 6.6 ? body : r > 5.4 ? NAVY : x + y < 19 && r < 4 ? lite : knob));
    FACES.forEach((face, k) => {
      const map = new Map(face.map(([x, y, t]) => [`${x},${y}`, t === "s" ? "#7fd0f5" : t === "h" ? "#f7b5d2" : NAVY]));
      spr[`s${k}`] = disc(22, (x, y, r) => (r > 10.2 ? NAVY : (map.get(`${x},${y}`) ?? (y === 4 || y === 7 ? NAVY : y === 5 || y === 6 ? "#c9d3e6" : r > 8.4 && x + y > 24 ? "#e3e8f2" : "#ffffff"))));
    });
    spr.sh22 = disc(22, () => "rgba(31, 37, 71, 0.2)");
    spr.sh13 = disc(13, () => "rgba(31, 37, 71, 0.2)");
    return spr;
  }
  function text(s: string, x: number, y: number, size: number, fill: string, alpha = 1) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(12, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.3), strokeStyle: NAVY, fillStyle: fill, globalAlpha: alpha });
    const half = c.measureText(s).width / 2 + 4;
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    const Y = Math.min(cv.height - px * 0.7, Math.max(px * 0.7, y * S));
    c.strokeText(s, X, Y);
    c.fillText(s, X, Y);
    c.globalAlpha = 1;
  }
  /** しろの ふきだし（マレットの よこ。入らなければ 反対がわ・下） */
  function balloon(s: string, mx: number, my: number, alpha: number) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(12, Math.round(6.5 * S));
    c.font = `${px}px ${font}`;
    const [bw, bh] = [c.measureText(s).width + px, px * 1.6];
    const room = (MR + 2) * S + bw / 2;
    const fits = (x: number) => x - bw / 2 >= 4 && x + bw / 2 <= cv.width - 4;
    const sides = mx < W / 2 ? [1, -1] : [-1, 1];
    const k = sides.find((d) => fits(mx * S + d * room));
    const X = k ? mx * S + k * room : Math.min(cv.width - bw / 2 - 4, Math.max(bw / 2 + 4, mx * S));
    const Y = k ? my * S : (my + MR + 7) * S;
    Object.assign(c, { globalAlpha: alpha, fillStyle: "#ffffff", strokeStyle: NAVY, lineWidth: Math.max(2, S * 0.7), textAlign: "center", textBaseline: "middle" });
    c.beginPath();
    if (c.roundRect) c.roundRect(X - bw / 2, Y - bh / 2, bw, bh, bh / 2);
    else c.rect(X - bw / 2, Y - bh / 2, bw, bh);
    c.fill();
    c.stroke();
    c.fillStyle = NAVY;
    c.fillText(s, X, Y + px * 0.05);
    c.globalAlpha = 1;
  }
  function draw() {
    if (!art || S < 0.2) return;
    const t0 = clock();
    const key = `${mqDark.matches}${duo()}`;
    if (baked !== key) [baked, art.bg] = [key, table(mqDark.matches)];
    const { c, bg, spr } = art;
    const k = gt - shakeAt;
    const amp = !calm() && k < 0.32 ? (1 - k / 0.32) * 1.6 * S : 0;
    c.setTransform(1, 0, 0, 1, Math.round((rand() - 0.5) * amp), Math.round((rand() - 0.5) * amp));
    c.imageSmoothingEnabled = false;
    c.drawImage(bg, 0, 0, cv.width, cv.height);
    const sq = (x: number, y: number, d: number, col: string, a = 1) => {
      c.globalAlpha = a;
      c.fillStyle = col;
      c.fillRect(Math.round((x - d / 2) * S), Math.round((y - d / 2) * S), Math.ceil(d * S), Math.ceil(d * S));
      c.globalAlpha = 1;
    };
    const put = (img: HTMLCanvasElement, x: number, y: number, r: number) => c.drawImage(img, Math.round((x - r) * S), Math.round((y - r) * S), Math.round(2 * r * S), Math.round(2 * r * S));
    // ゴールの 口の ひかり（入れた パックの 色。ちかちか）
    for (const f of fx)
      if (f.slot && Math.floor((gt - f.t) * 8) % 2 === 0) {
        c.fillStyle = f.c;
        c.fillRect(Math.round(GX0 * S), Math.round((f.y < H / 2 ? 0 : H - 2) * S), Math.round((GX1 - GX0) * S), Math.ceil(2 * S));
      }
    // パックの あと（いまの 色）
    const col = w.hits ? HEX[(w.hits - 1) % 8] : "#b9c3db";
    for (let i = 0, L = trail.length / 2; i < L; i++) sq(trail[2 * i], trail[2 * i + 1], 3 + (6 * i) / L, col, 0.08 + (0.4 * i) / L);
    // かげ・パック・マレット
    const p = w.p;
    if (p.on) put(spr.sh13, p.x + 0.9, p.y + 1.3, PR);
    for (const m of w.m) put(spr.sh22, m.x + 1, m.y + 1.6, MR);
    if (p.on) put(spr[`p${w.hits ? ((w.hits - 1) % 8) + 1 : 0}`], p.x, p.y, PR);
    put(spr.you, w.m[0].x, w.m[0].y, MR);
    put(duo() ? spr.duo : spr[`s${mood}`], w.m[1].x, w.m[1].y, MR);
    // きらきら・なみ・紙ふぶき
    for (const f of fx) {
      const a = gt - f.t;
      if (f.conf)
        for (const [vx, vy, ci, ph] of f.conf) {
          const flip = Math.floor(a * 12 + ph) % 2;
          c.fillStyle = HEX[ci];
          c.fillRect(Math.round((f.x + vx * a * (1 - a * 0.25)) * S), Math.round((f.y + vy * a + 46 * a * a) * S), Math.ceil((flip ? 2 : 1) * S), Math.ceil((flip ? 1 : 2) * S));
        }
      else if (f.wave && a < 0.5) {
        Object.assign(c, { globalAlpha: 1 - a / 0.5, strokeStyle: f.c, lineWidth: Math.ceil(S) });
        c.beginPath();
        c.arc(f.x * S, f.y * S, (6 + a * 70) * S, 0, Math.PI * 2);
        c.stroke();
        c.globalAlpha = 1;
      } else if (f.n && a < 0.4) for (let i = 0; i < f.n; i++) sq(f.x + Math.cos((i / f.n) * 6.283 + f.t) * (3 + a * 40), f.y + Math.sin((i / f.n) * 6.283 + f.t) * (3 + a * 40), 1.4, f.c, 1 - a / 0.4);
    }
    // 字（ことば）・しろの ふきだし
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const a = gt - f.t;
      if (a > (f.conf ? 2.2 : f.slot ? 0.7 : f.s ? (f.big ? 1.3 : 0.8) : 0.5)) fx.splice(i, 1);
      else if (f.s) text(f.s, f.x, f.y - (calm() ? 0 : a * (f.big ? 4 : 10)), f.big ? 16 : 8, f.c, a < (f.big ? 1.05 : 0.6) ? 1 : 0.45);
    }
    const ba = gt - bubble.t;
    if (!duo() && bubble.s && ba < 1.4) balloon(bubble.s, w.m[1].x, w.m[1].y, ba < 1.1 ? 1 : 0.45);
    c.setTransform(1, 0, 0, 1, 0, 0);
    cost = clock() - t0;
  }

  /* ── 時間（1/240 秒ずつ。止めた あいだは すすまない） ── */

  const live = () => phase === "live" || phase === "goal";
  const moving = () =>
    w.m.some((m, s) => {
      const [x, y] = inHalf(s as Side, m.tx, m.ty);
      return Math.abs(x - m.x) + Math.abs(y - m.y) > 0.05;
    }) ||
    (w.p.on && Math.hypot(w.p.vx, w.p.vy) > 0.5);
  const busy = () => live() || due.length > 0 || fx.length > 0 || keys.size > 0 || moving() || gt - bubble.t < 1.45;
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
    // 止めて つづけた ときは 少し ゆっくりから・きまる シュートは スロー
    acc += dt * (slowmo ? (calm() ? 0.5 : 0.28) : 1) * Math.min(1, 0.35 + (gt - slowAt) / 0.8);
    for (; acc >= DT; acc -= DT) tick();
    draw();
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }
  function tick() {
    gt += DT;
    for (let i = 0; i < due.length; i++) if (gt >= due[i].at) due.splice(i--, 1)[0].f();
    steer();
    step(w);
    for (const e of w.ev.splice(0)) happen(e);
    if (tickN++ % 2 === 0) {
      if (w.p.on) trail.push(w.p.x, w.p.y);
      if (trail.length > 20 || (!w.p.on && trail.length)) trail.splice(0, 2);
    }
    watch();
  }
  /** キーで マレットを うごかす（おしている あいだ。だんだん はやく） */
  function steer() {
    for (const s of [0, 1] as const) {
      const on = (s ? ["w", "a", "s", "d"] : ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"]).map((k) => keys.get(k) ?? -1);
      if (on.every((t) => t < 0)) continue;
      const [dx, dy] = [(on[3] >= 0 ? 1 : 0) - (on[1] >= 0 ? 1 : 0), (on[2] >= 0 ? 1 : 0) - (on[0] >= 0 ? 1 : 0)];
      const v = 110 + 150 * Math.min(1, (gt - Math.max(...on)) / 0.35);
      const d = Math.hypot(dx, dy) || 1;
      const m = w.m[s];
      [m.tx, m.ty] = inHalf(s, m.tx + (dx / d) * v * DT, m.ty + (dy / d) * v * DT);
    }
  }
  /** スロー（あと 1 点で きまる シュートが、まもりの いない ゴールへ）と しろの かお */
  function watch() {
    slowmo = false;
    const p = w.p;
    if (phase === "live" && p.on)
      for (const s of [0, 1] as const) {
        const ly = s ? H - PR : PR;
        if (score[s] !== WIN - 1 || (s ? p.vy : -p.vy) < 90) continue;
        const [x, n, t] = reach(p.x, p.y, p.vx, p.vy, ly);
        if (t < 0 || t > 0.32 || n > 0 || x < GX0 + 3 || x > GX1 - 3) continue;
        const m = w.m[1 - s];
        const [ex, ey] = [x - p.x, ly - p.y];
        const k = Math.min(1, Math.max(0, ((m.x - p.x) * ex + (m.y - p.y) * ey) / (ex * ex + ey * ey || 1)));
        if (Math.hypot(p.x + ex * k - m.x, p.y + ey * k - m.y) > MR + PR + 1) slowmo = true;
      }
    if (duo()) return;
    const b = w.brain[1];
    const nap = !!b && w.t < b.nap;
    if (nap && gt - napSaid > 6 && phase === "live") {
      napSaid = gt;
      say("ふわぁ…");
    }
    const m: Mood = gt < moodTo ? moodHold : nap ? 5 : phase === "live" && p.on && p.y < H / 2 ? 1 : 0;
    if (m !== mood) hooks.ui({ mood: (mood = m) });
  }
  const feel = (m: Mood, sec: number) => ([moodHold, moodTo] = [m, gt + sec]);

  /* ── できごと ── */

  function happen(e: Ev) {
    if (e.k === "hit") {
      if (phase === "ready") begin();
      const c = (w.hits - 1) % 8;
      const sp = Math.hypot(w.p.vx, w.p.vy);
      ring("pop", 0.18 + Math.min(0.2, e.v / 1600), [SCALE[c] + 12]);
      ring("box", 0.26, [SCALE[c]]);
      spark(e.x, e.y, HEX[c], sp > 220 ? 10 : 6);
      if (sp > VMAX * 0.86 && (e.s === 0 || duo())) {
        popText(e.x, e.y + (e.s ? 12 : -12), "スマッシュ！", "#ffffff");
        ring("bell", 0.12, [SCALE[c] + 12], 0, 0.02);
      }
      if (w.hits === 8) {
        popText(W / 2, H / 2 - 22, "にじいろ！", "#f7d03a", true);
        ring("chip", 0.18, SCALE, 0.04, 0.1);
        for (let i = 0; i < 8; i++) spark(W / 2 + Math.cos(i * 0.785) * 22, H / 2 + Math.sin(i * 0.785) * 22, HEX[i], 5);
      }
      // しろの かけ声（ときどき）
      if (e.s === 1 && !duo() && sp > 200 && gt - bubble.t > 3 && rand() < 0.4) {
        feel(1, 0.4);
        say(rand() < 0.5 ? "えいっ！" : "それっ！");
      }
      if (tipOn) hooks.ui({ tip: (tipOn = false) });
    } else if (e.k === "wall") {
      if (e.v > 60) ring("chip", Math.min(0.12, e.v / 3200), [-12]);
    } else if (e.k === "post") {
      ring("box", 0.18, [-5]);
      spark(e.x, e.y, "#9aa4c2", 5);
    } else if (e.k === "nudge") {
      ring("swish", 0.08, [0]);
      spark(w.p.x, w.p.y, "#b9c3db", 6);
    } else if (e.k === "goal") {
      // はじく 前に そっと おしこんだ ときも、しあいは はじまっている
      if (phase === "ready") begin();
      goal(e.by, e.bank);
    }
  }
  /** 入った（by：入れた 人。上の ゴールに 入ったら 0） */
  function goal(by: Side, bank: boolean) {
    score[by]++;
    [phase, slowmo, shakeAt] = ["goal", false, gt];
    const gy = by === 0 ? 0 : H;
    const c = w.hits ? (w.hits - 1) % 8 : 0;
    fx.push({ t: gt, x: W / 2, y: gy, c: HEX[c], slot: true }, { t: gt, x: Math.max(GX0, Math.min(GX1, w.p.x)), y: gy, c: HEX[c], wave: true });
    confetti(W / 2, gy, by === 0);
    const mine = duo() || by === 0;
    popText(W / 2, by === 0 ? 46 : H - 46, mine ? "ゴール！" : "しろの 1\u00a0点", mine ? "#f7d03a" : "#ffffff", true);
    if (bank && mine) later(0.35, () => popText(W / 2, by === 0 ? 64 : H - 64, "ナイス！", "#7fd0f5", true));
    ring("box", 0.3, mine ? [0, 4, 7, 12] : [7, 4, 0], 0.08);
    if (mine) ring("bell", 0.22, [19], 0, 0.36);
    if (!duo() && by === 0) {
      feel(2, 0.7);
      later(0.7, () => feel(4, 0.9));
      say(rand() < 0.5 ? "あっ！" : "やられた〜");
    } else if (!duo()) {
      feel(3, 1.4);
      say(rand() < 0.5 ? "やったー！" : "えへへ");
    }
    hooks.ui({ score: [score[0], score[1]], phase });
    const who = duo() ? (by ? "うえの 人" : "したの 人") : by ? "しろ" : "あなた";
    hooks.say(`${who}の 1\u00a0点${bank && mine ? "、ナイス！" : "！"} ${duo() ? `したの 人 ${score[0]}、うえの 人 ${score[1]}` : `あなた ${score[0]}、しろ ${score[1]}`}。`);
    if (by === 0 && !duo() && !tracked) {
      // 組み立ての圧縮が「[a, obj.b] = …」の obj.b を定数に変えてしまうので、ふつうの代入にする（v0.51.0）
      tracked = true;
      owe.track = true;
      pay();
    }
    if (score[by] >= WIN) later(1.1, finish);
    else later(1.35, () => next((1 - by) as Side));
  }
  /** つぎの 1 点（入れられた ほうの 半分に パック） */
  function next(s: Side) {
    serve(w, s);
    trail.length = 0;
    phase = "live";
    spark(w.p.x, w.p.y, "#9aa4c2", 6);
    ring("pop", 0.16, [12]);
    if (score[0] === WIN - 1 || score[1] === WIN - 1) {
      popText(W / 2, H / 2, "マッチポイント！", "#f39a2b", true);
      if (!duo()) say(score[1] === WIN - 1 && score[0] < WIN - 1 ? "あと 1\u00a0点！" : "まけないぞ〜");
    } else if (s === 1 && !duo()) say("いくよ！");
    hooks.ui({ phase });
  }
  function finish() {
    const win: Side = score[0] >= WIN ? 0 : 1;
    [phase, overAt] = ["over", clock()];
    w.p.on = false;
    let [wins, secret] = [0, false];
    const happy = duo() || win === 0;
    if (!duo()) {
      const lv = mode as Level;
      if (win === 0) {
        const rec = getRec();
        wins = rec.wins[lv] + 1;
        saveRec({ v: 1, wins: { ...rec.wins, [lv]: wins } });
        if (lv === "hard") {
          owe.unlock = true;
          secret = true;
          pay();
        }
      }
      feel(win === 0 ? 4 : 3, 3);
      say(win === 0 ? "まいった〜" : "えへへ、かった！");
    }
    if (happy) {
      confetti(W / 2, win ? H * 0.75 : H * 0.25, false, 60);
      confetti(W * 0.25, H / 2, false, 20);
      confetti(W * 0.75, H / 2, false, 20);
    }
    ring(happy ? "box" : "pluck", 0.32, happy ? [0, 4, 7, 12, 16, 19, 24] : [7, 4, 0], happy ? 0.08 : 0.14);
    hooks.ui({ phase, result: { win, score: [score[0], score[1]], mode, wins, secret } });
    hooks.say(
      duo()
        ? `${win ? "うえの 人" : "したの 人"}の かち！ ${score[0]} たい ${score[1]}。`
        : `${win ? "しろの かち！" : "あなたの かち！"} あなた ${score[0]}、しろ ${score[1]}。${secret ? " ひみつ「ホッケー名人」を 見つけた！" : ""}`,
    );
  }
  /** しあいを はじめる（はじめて パックを はじいた・［はじめる］） */
  function begin() {
    if (phase !== "ready") return;
    phase = "live";
    if (!duo()) setBrain(w, 1, brain(ARMS[mode as Level], rand));
    hooks.ui({ phase });
    hooks.began();
    kick();
  }
  /** はじめから（パックは あなたの 半分。しろは 考えはじめない） */
  function reset() {
    w = newWorld();
    if (autoOn) setBrain(w, 0, brain(AUTO, rand));
    score[0] = score[1] = 0;
    [phase, slowmo, tipOn, bubble] = ["ready", false, true, { s: "", t: -9 }];
    due.length = fx.length = trail.length = 0;
    keys.clear();
    feel(0, 0);
    hooks.ui({ mode, phase, held: false, score: [0, 0], result: null, tip: true, mood: (mood = 0) });
    draw();
  }
  /** ［はじめる］［とめる］［つづき］［もういちど］ */
  function press() {
    near();
    if (held) return resume();
    if (phase === "ready") return begin();
    if (phase === "over") {
      // けっかが 出てすぐの 押しまちがいは 数えない（ほんとうの 時計で）
      if (clock() - overAt > 600) {
        leave();
        reset();
      }
      return;
    }
    hold();
  }
  function pay() {
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  }
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.track) track("hockey");
    if (owe.unlock) unlock("hockey");
    owe.track = false;
    owe.unlock = false;
  }
  /** ページを はなれる：ごほうびを すぐ わたす */
  const leave = () => payOut();

  /* ── 止める・つづける ── */

  function hold() {
    window.cancelAnimationFrame(raf);
    raf = 0;
    keys.clear();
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
    const c = cv.getContext("2d");
    if (!c) return;
    art = { c, bg: table(mqDark.matches), spr: sprites(), font: getComputedStyle(cv).fontFamily || "sans-serif" };
    baked = `${mqDark.matches}${duo()}`;
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "ゴール！ナイススマッシュにじいろマッチポイントしろの点あっやられたえへへかったまいったいくよふわぁまけないぞあと1それっえいっ…").then(() => draw(), () => {});
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? hold() : kick());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);
  /** 画面の 所 → 台の マス */
  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = cv.getBoundingClientRect();
    return [((cx - r.left) / Math.max(1, r.width)) * W, ((cy - r.top) / Math.max(1, r.height)) * H];
  };

  return {
    near,
    press,
    hold,
    /** うごいている しあいの とちゅう（止めて いない） */
    live: () => live() && !held,
    /** さわった 所の ほうの マレット（ふたりでの ときだけ 上も） */
    sideAt: (cy: number): Side => (duo() && toWorld(0, cy)[1] < H / 2 ? 1 : 0),
    /** side の マレットを 画面の (cx, cy) へ（down：さわった とき。止めて いれば つづき） */
    aim(side: Side, cx: number, cy: number, down: boolean) {
      near();
      if (down && held) resume();
      if (held || gone) return;
      const m = w.m[side];
      [m.tx, m.ty] = inHalf(side, ...toWorld(cx, cy));
      kick();
    },
    /** キー（やじるし・wasd）を おした・はなした */
    key(k: string, down: boolean) {
      const raw = k.length === 1 ? k.toLowerCase() : k;
      const id = !duo() && WASD[raw] ? WASD[raw] : raw;
      if (!down) return void keys.delete(id);
      if (held || keys.has(id)) return;
      const s: Side = id.startsWith("Arrow") ? 0 : 1;
      const m = w.m[s];
      // はじめて おした キー：ねらいを いまの 所から
      if (![...keys.keys()].some((x) => x.startsWith("Arrow") === (s === 0))) [m.tx, m.ty] = [m.x, m.y];
      keys.set(id, gt);
      kick();
    },
    keysOff: () => keys.clear(),
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else hold();
    },
    /** あいてを かえる（しろの つよさ・ふたりで）。しあいの とちゅうなら はじめから */
    setMode(m: Mode) {
      leave();
      [mode, held] = [m, false];
      reset();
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
          peek: () => ({
            mode, phase, score: [...score], held, seen, slowmo, mood, hits: w.hits, t: w.t, gt, raf: raf > 0, ready: !!art, S, fx: fx.length, due: due.length, keys: [...keys.keys()],
            puck: { ...w.p }, m: w.m.map((m) => ({ x: m.x, y: m.y, tx: m.tx, ty: m.ty })), brain: w.brain.map((b) => !!b), owe: { ...owe }, rec: getRec(), tracked, cost,
          }),
          score: (a: number, b: number) => ((score[0] = a), (score[1] = b), hooks.ui({ score: [a, b] }), draw()),
          /** パックを おく（はじめる 前なら しあいも はじめる） */
          puck: (x: number, y: number, vx = 0, vy = 0) => (near(), begin(), Object.assign(w.p, { x, y, vx, vy, on: true }), kick()),
          mallet: (s: Side, x: number, y: number) => ((w.m[s].tx = x), (w.m[s].ty = y), kick()),
          mode: (m: Mode) => (near(), (mode = m), reset()),
          step: (sec: number) => (Array.from({ length: Math.round(sec / DT) }, tick), draw(), phase),
          /** あなたの マレットを つよい しろと 同じ 考えで うごかす（しあいの 流れを 見る） */
          auto: (v: boolean) => ((autoOn = v), setBrain(w, 0, v ? brain(AUTO, rand) : null), kick()),
          /** 1 まい 描く 時間（ミリ秒） */
          bench: (k: number) => ((t1) => (Array.from({ length: k }, draw), (clock() - t1) / k))(clock()),
        }
      : null,
  };
}

/* ───── しろの かお（上の 帯と けっかの 札） ───── */

function ShiroFace({ mood }: { mood: Mood }) {
  const ln = { fill: "none", stroke: NAVY, strokeWidth: 1.4, strokeLinecap: "round" } as const;
  const eyes = ["M9 12.6v1.6M15 12.6v1.6", "M7.6 10.4l2 1.1M16.4 10.4l-2 1.1M9 13.4v1M15 13.4v1", "", "M7.8 14q1.2-1.8 2.4 0M13.8 14q1.2-1.8 2.4 0", "M7.4 11.4l2.4-1.1M16.6 11.4l-2.4-1.1M9 13.2v1.4M15 13.2v1.4", "M7.8 13.8h2.4M13.8 13.8h2.4"][mood];
  const mouth = ["M11 17.6h2", "M10.4 17.6h3.2", "", "M10 17q2 2.2 4 0", "M10.4 18.6q1.6-1.4 3.2 0", "M11.2 17.6h1.6"][mood];
  return (
    <svg className="hs-hy-face" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke={NAVY} strokeWidth="1.5" />
      <path d="M2.8 6.6h18.4v2.8H2.8z" fill="#c9d3e6" stroke={NAVY} strokeWidth="1" />
      {mood === 2 ? (
        <path d="M7.8 13.4a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M13.8 13.4a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M10.8 18a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0" {...ln} />
      ) : (
        <path d={eyes + mouth} {...ln} strokeWidth={mood < 2 ? 1.8 : 1.4} />
      )}
    </svg>
  );
}

/** あそびかたの 小さな 図（うごかす・はじく・5 点） */
const HOW = [
  ["うごかす", "ゆびで マレットを", <><circle key="a" cx="13" cy="14" r="8" fill="#3b5cc4" stroke={NAVY} strokeWidth="1.6" /><path key="b" d="M26 7l4-3.5L34 7M30 4v13" fill="none" stroke={NAVY} strokeWidth="1.8" strokeLinecap="round" /></>],
  ["はじく", "あたると 色と 音", <><circle key="a" cx="21" cy="12" r="6.5" fill="#ffffff" stroke="#f39a2b" strokeWidth="3.2" /><path key="b" d="M5 20l5-3M4 12h6M31 4l3-3M33 12h4" stroke={NAVY} strokeWidth="1.8" strokeLinecap="round" /></>],
  ["5\u00a0点で かち", "かべに あてても OK", <><path key="a" d="M5 3h28v6H5z" fill="#3b3f4f" stroke={NAVY} strokeWidth="1.4" /><path key="b" d="M19 22v-10M14.5 16.5l4.5-4.5 4.5 4.5" fill="none" stroke="#e2453c" strokeWidth="2.2" strokeLinecap="round" /></>],
] as const;

/* ───── 画面 ───── */

export function SecretHockey() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  /** さいごに えらんだ しろの つよさ（ふたりでから もどったとき） */
  const [lv, setLv] = useState<Level>("easy");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** 指・マウス → どっちの マレット・キーで あそんでいる */
  const fingers = useRef(new Map<number, Side>());
  const kb = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(
      cv,
      {
        ui: (p) => setUi((u) => ({ ...u, ...p })),
        say: (t) => setSaid((s) => (s === t ? `${t} ` : t)),
        began: () => {
          // 箱の 上か 下が かくれていたら、ぜんぶ 見える ように（上の 帯・下の タブの ぶんも。入りきらなければ 上を そろえる）
          const r = boxRef.current?.getBoundingClientRect();
          if (!r) return;
          const [lo, hi] = [64, window.innerHeight - (window.innerWidth < 1024 ? 57 : 0) - 8];
          const by = r.top < lo || r.height > hi - lo ? r.top - lo : r.bottom > hi ? r.bottom - hi : 0;
          if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        },
      },
      "easy",
    );
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    // 章が 近づいたら（手が あいた ときに）描く・台が かくれたら 止める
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
    if (DEV) wnd.__muchuHockey = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuHockey;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // けっかが 出た：キーで あそんでいた 人は［もういちど］へ
  useEffect(() => {
    if (ui.result && kb.current) boxRef.current?.querySelector<HTMLButtonElement>(".hs-hy-again")?.focus({ preventScroll: true });
  }, [ui.result]);

  /** 台を さわった：その 指の ほうの マレットが ついてくる（ふたりでは 上と 下 べつべつ） */
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0) || (e.target as HTMLElement).closest("button, .hs-hy-card")) return;
    e.preventDefault();
    primeAudio();
    kb.current = false;
    if (document.activeElement !== stageRef.current) stageRef.current?.focus({ preventScroll: true });
    const side = g.sideAt(e.clientY);
    for (const [id, s] of fingers.current) if (s === side) fingers.current.delete(id);
    fingers.current.set(e.pointerId, side);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* とらえられなくても、台の 上なら うごく */
    }
    g.aim(side, e.clientX, e.clientY, true);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g) return;
    const side = fingers.current.get(e.pointerId);
    if (side !== undefined) g.aim(side, e.clientX, e.clientY, false);
    // マウスは おさなくても ついてくる（1 人で、しあいの とちゅう）
    else if (e.pointerType === "mouse" && g.live() && g.sideAt(e.clientY) === 0 && !(e.target as HTMLElement).closest(".hs-hy-card")) g.aim(0, e.clientX, e.clientY, false);
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const onStage = e.target === stageRef.current;
    const k = e.key;
    if (onStage && (/^Arrow(Up|Down|Left|Right)$/.test(k) || /^[wasdWASD]$/.test(k))) {
      e.preventDefault();
      kb.current = true;
      if (e.type === "keydown") primeAudio();
      return g.key(k, e.type === "keydown");
    }
    if (e.type !== "keydown" || e.repeat) return;
    if (onStage && (k === "Enter" || k === " ")) {
      e.preventDefault();
      primeAudio();
      kb.current = true;
      g.press();
    } else if ((k === "p" || k === "P" || k === "Escape") && g.live()) {
      e.preventDefault();
      g.hold();
    }
  };
  /** 大きな ボタン（はじめる・とめる・つづき・もういちど）。キーで おしたら 台へ */
  const go = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    if (!g) return;
    primeAudio();
    kb.current = e.detail === 0;
    g.press();
    if (kb.current && ui.phase !== "over") stageRef.current?.focus({ preventScroll: true });
  };
  const choose = (m: Mode) => {
    if (m !== "duo") setLv(m);
    gameRef.current?.setMode(m);
  };
  const again = () => {
    primeAudio();
    gameRef.current?.press();
    stageRef.current?.focus({ preventScroll: true });
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const mode: Mode = ui.mode ?? "easy";
  const duo = mode === "duo";
  const level: Level = duo ? lv : mode;
  const live = (ui.phase === "live" || ui.phase === "goal") && !ui.held;
  const r = ui.result;
  const label = ui.held ? "つづき" : live ? "とめる" : ui.phase === "over" ? "もういちど" : "はじめる";
  const nextLv = r && !duo && r.win === 0 ? LEVELS[LEVELS.indexOf(level) + 1] : undefined;
  const pts = (s: Side, who: string) => (
    <p className="hs-hy-pts" role="img" aria-label={`${who} ${nb(ui.score[s], "点")}`}>
      <b key={ui.score[s]} className={ui.score[s] ? "is-new" : undefined}>
        {ui.score[s]}
      </b>
    </p>
  );

  return (
    <section className="hm-sec hs-hy" aria-labelledby="hs-hy-h">
      <div className="hm-wrap">
        <h2 id="hs-hy-h" className="hm-h2 px-title">
          しろと<wbr />ホッケー
        </h2>
        <p className="hm-lead">
          <span className="keep">{"白い パックを はじいて、"}</span>
          <span className="keep">{"しろの ゴールに いれよう。"}</span>
        </p>

        <div className="hs-hy-game">
          <div className="hs-hy-pick">
            <div className="hs-hy-seg" role="group" aria-label="あいて">
              {([[false, "しろと", "1\u00a0人で"], [true, "ふたりで", "むかいあって"]] as const).map(([d, name, note]) => (
                <button key={name} type="button" aria-pressed={duo === d} disabled={live} onClick={() => choose(d ? "duo" : level)}>
                  <span>{name}</span>
                  <small>{note}</small>
                </button>
              ))}
            </div>
            {!duo && (
              <div className="hs-hy-seg is-lv" role="group" aria-label="しろの つよさ">
                {LEVELS.map((id) => (
                  <button key={id} type="button" aria-pressed={level === id} disabled={live} onClick={() => choose(id)}>
                    <span>{NAME[id]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div ref={boxRef} className={`hs-hy-box${live ? " is-live" : ""}${duo ? " is-duo" : ""}`} onKeyDown={key} onKeyUp={key}>
            <div className="hs-hy-bar is-top">
              {duo ? (
                <button type="button" className="hs-hy-go" onClick={go} onContextMenu={noMenu}>
                  {label}
                </button>
              ) : (
                <ShiroFace mood={ui.mood} />
              )}
              <p className="hs-hy-who">
                {duo ? (
                  <>
                    <i className="hs-hy-dot is-pink" />
                    {"うえの 人"}
                  </>
                ) : (
                  <>
                    {"しろ"}
                    <small>{NAME[level]}</small>
                  </>
                )}
              </p>
              {pts(1, duo ? "うえの 人" : "しろ")}
            </div>
            <div
              ref={stageRef}
              className="hs-hy-stage"
              tabIndex={0}
              role="application"
              aria-describedby="hs-hy-keys"
              aria-label={duo ? "ホッケーの 台（上と 下の 人が、それぞれ じぶんの 半分を ゆびで うごかす）" : "ホッケーの 台（ゆび・マウス・やじるしキーで あおい マレットを うごかす）"}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onLostPointerCapture={up}
              onContextMenu={noMenu}
              onBlur={() => gameRef.current?.keysOff()}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`ホッケーの 台の 絵。${duo ? "したの 人" : "あなた"} ${nb(ui.score[0], "点")}、${duo ? "うえの 人" : "しろ"} ${nb(ui.score[1], "点")}`} />
              {ui.held ? (
                <span className="hs-hy-tip is-mid" aria-hidden="true">
                  {"おすと つづき"}
                </span>
              ) : (
                ui.tip &&
                ui.phase !== "over" && (
                  <>
                    {!duo && (
                      <span className="hs-hy-tip is-goal" aria-hidden="true">
                        {"しろの ゴールに いれよう"}
                      </span>
                    )}
                    <span className="hs-hy-tip" aria-hidden="true">
                      {duo ? "ゆびで うごかして はじこう" : "ゆびで うごかして、はじこう！"}
                    </span>
                    {duo && (
                      <span className="hs-hy-tip is-flip" aria-hidden="true">
                        {"ゆびで うごかして はじこう"}
                      </span>
                    )}
                  </>
                )
              )}
              {r && (
                <div className={`hs-hy-card${duo ? " is-duo" : ""}`} role="group" aria-label="けっか">
                  {duo ? (
                    ([1, 0] as const).map((s) => (
                      <p key={s} className={`hs-hy-half${s ? " is-flip" : ""}`}>
                        <b className="px-title">{r.win === s ? "かち！" : "おしい！"}</b>
                        <span>{`${r.score[s]} たい ${r.score[1 - s]}`}</span>
                      </p>
                    ))
                  ) : (
                    <>
                      <p className="hs-hy-card-t px-title">{r.win === 0 ? "あなたの かち！" : "しろの かち！"}</p>
                      <div className="hs-hy-vs">
                        <ShiroFace mood={r.win === 0 ? 4 : 3} />
                        <b>{`しろ ${r.score[1]} たい ${r.score[0]} あなた`}</b>
                      </div>
                      <p className="hs-hy-tags">
                        {r.secret && <em>{"ひみつ「ホッケー名人」"}</em>}
                        {r.win === 0 && <span className="keep">{`「${NAME[level]}」で ${nb(r.wins, "回")} かち`}</span>}
                        {nextLv && (
                          <button type="button" onClick={() => (choose(nextLv), stageRef.current?.focus({ preventScroll: true }))}>
                            {`「${NAME[nextLv]}」へ`}
                          </button>
                        )}
                      </p>
                    </>
                  )}
                  <button type="button" className="hs-hy-again" onClick={again}>
                    {"もういちど"}
                  </button>
                </div>
              )}
            </div>
            <div className="hs-hy-bar">
              <button type="button" className={`hs-hy-go${live ? " is-stop" : ""}`} onClick={go} onContextMenu={noMenu}>
                {label}
              </button>
              <p className="hs-hy-who">
                <i className="hs-hy-dot" />
                {duo ? "したの 人" : "あなた"}
              </p>
              {pts(0, duo ? "したの 人" : "あなた")}
            </div>
          </div>

          <div className="hs-hy-side">
            <ol className="hs-hy-how" aria-label="あそびかた">
              {HOW.map(([a, b, g], i) => (
                <li key={a} style={{ "--c": HEX[[5, 1, 0][i]] } as CSSProperties}>
                  <svg viewBox="0 0 38 24" aria-hidden="true">
                    {g}
                  </svg>
                  <span>
                    <b>{a}</b>
                    {b}
                  </span>
                </li>
              ))}
            </ol>
            <p className="hs-hy-rec">
              <span className="keep">{"しろに かった 回数"}</span>
              <span>
                {LEVELS.map((id, i) => (
                  <span key={id} className="keep">{`${NAME[id]} ${rec.wins[id]}${i < LEVELS.length - 1 ? "・" : ""}`}</span>
                ))}
              </span>
            </p>
            <SoundSwitch />
            <p id="hs-hy-keys" className="hs-hy-keys">
              {["やじるしキーで うごかす", "Enter で はじめる", "P で とめる", ...(duo ? ["うえの 人は W A S D"] : [])].map((s) => (
                <span key={s} className="keep">
                  {s}
                </span>
              ))}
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
