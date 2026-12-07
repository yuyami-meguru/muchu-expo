"use client";

/*
 * 紙けんだま（ひみつのホーム）。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * 白い 紙で できた けんだま。けんを うごかして、糸の 先の 玉を 皿や けんさきに のせる。うごきと わざの きまりは secret-kendama-engine.ts
 * - うごかす：遊ぶ所を おして なぞると、けんが 指と 同じだけ うごく（少し なめらか）。上へ ピッと はやく なぞると 玉を ひく
 *   （のっている 玉は ポンと 上がる）。ちょんと おすだけでも ひける。キーは ← → で うごかす・スペースか ↑ で ひく（おしている あいだ けんが 上がる）・↓ で さげる
 * - 8 つの わざ（大皿・小皿・中皿・ろうそく・とめけん・もしかめ・日本一周・ふりけん）は、白い バンダナの 8 色（ド〜たかい ド）。
 *   できると、紙の けんの 1 か所が その 色に そまり（同じ白から、それぞれの色へ）、その 音が 鳴る。えらんだ わざで けんの むき（中皿は さかさ）と ねらう 所が かわる。
 *   えらんで いない わざも、できたら 数える。えらんだ わざが できたら、玉が おちた ときに つぎの わざへ
 * - はじめて できた わざ 1 つに 夢中コイン addCoins(1)（8 まいまで）。もしかめの れんぞくが さいこう きろく（2 回 以上）で おわったら addCoins(1)（1 日 3 回まで）
 * - この ページで はじめて わざが できた ときは きょうのおねがい track("kendama")、8 つ ぜんぶ できたら ひみつ unlock("kendama")。
 *   どれも できた 文字が 出て 0.8 秒後（それより 早く ページを はなれたら そのとき）
 * - 記録は その端末だけ（localStorage の muchu-kendama。{ v: 1, done: できた わざ（8 ビット）, best: もしかめの さいこう, coinDay, coinN }）。残せない ブラウザでも 遊べる
 * - コマを 回すのは、玉や けんが うごく あいだだけ。ほかの タブ・白紙の 演出・遊ぶ所が かくれたら 止める（さわると つづき）。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuKendama（peek・hand(x, y)・act(強さ)・select(わざ)・step(秒)・put(x, y, vx, vy)・cost()）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { angleOf, AREA, CUPS, drop, DT, FLOOR, faceOf, H, judge, L, newWorld, nextOf, pop, pull, R, resting, setFace, step, TIP, TRICKS, turn, W, type Ev, type Target } from "./secret-kendama-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-kendama.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}

/* ───── その端末だけの記録（localStorage の muchu-kendama） ───── */

const KEY = "muchu-kendama";
type Rec = { v: 1; done: number; best: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, done: 0, best: 0, coinDay: "", coinN: 0 };
/** もしかめの さいこう きろくで コインを もらえる 1 日の 回数 */
const COIN_TIMES = 3;
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return { v: 1, done: num(o.done, 255), best: num(o.best, 9999), coinDay: day, coinN: day ? num(o.coinN, COIN_TIMES) : 0 };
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
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
/** この ページで もう わざが できたか（きょうのおねがいは 1 回だけ） */
let tracked = false;
const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];
const countOf = (m: number) => EIGHT.filter((i) => m & (1 << i)).length;
/** まだ できて いない いちばん はじめの わざ（ぜんぶ できたら 大皿） */
const firstUndone = (done: number) => Math.max(0, EIGHT.findIndex((i) => !(done & (1 << i))));

/* ───── 色・絵 ───── */

const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const NOTE = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
const NAVY = "#1f2547";
const hex = (c: string) => parseInt(c.slice(1), 16);
const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((s, k) => s | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);
/** ImageData の 1 マス（ABGR の じゅん） */
const abgr = (c: number) => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
/** 紙・罫線・つくえ・つくえの ふち・白い 所・かげ・皿の 内がわ・線・あな・糸・とぶ先の 点。くらい画面でも 紙は 明るいまま（少し おさえる） */
type Pal = Record<"paper" | "rule" | "desk" | "edge" | "white" | "shade" | "rim" | "ink" | "hole" | "thread" | "guide", number>;
const LIGHT: Pal = { paper: 0xffffff, rule: 0xdcebf8, desk: 0xf3e3c6, edge: 0xc9a66f, white: 0xffffff, shade: 0xdde3ef, rim: 0xb5bfd6, ink: 0x1f2547, hole: 0x3a4266, thread: 0x4a5277, guide: 0xa9b2cc };
const DARK: Pal = { ...LIGHT, paper: 0xe9edf5, rule: 0xcfdaee, desk: 0xcdb58c, edge: 0x8f7447, white: 0xf5f7fb, shade: 0xccd3e2 };

/** けんの 形（けんの 中の 位置 → 0 大皿・1 小皿・2 中皿・3 柄・4 けんさき・5 皿胴。-1 は 外。8 を 足すと 皿の 内がわの 色） */
function partAt(x: number, y: number): number {
  if (y >= -16 && y <= -8) {
    const t = (y + 16) / 8;
    if (Math.abs(x + 25) <= 13 - 7 * t * t) return y < -14.8 ? 8 : 0;
  }
  if (y >= -14.5 && y <= -8) {
    const t = (y + 14.5) / 6.5;
    if (Math.abs(x - 25) <= 9 - 4.5 * t * t) return y < -13.3 ? 9 : 1;
  }
  if (y >= -9 && y <= 0) {
    const e = Math.abs(x) - 20;
    if (e <= 0 || e * e + (y + 4.5) ** 2 <= 20.25) return 5;
  }
  if (y >= TIP && y < -20) return Math.abs(x) <= (3.6 * (y - TIP)) / 17 ? 4 : -1;
  if (y >= -20 && y <= 36 && Math.abs(x) <= 3.5) return 3;
  if (y > 36 && y <= 44) {
    const t = (44 - y) / 8;
    if (Math.abs(x) <= 11 - 6 * t * t) return y > 42.8 ? 10 : 2;
  }
  return -1;
}

/* ───── 遊びの中身（canvas に描く） ───── */

type Ui = { sel: number; streak: number; tip: boolean; held: boolean };
const UI0: Ui = { sel: -1, streak: 0, tip: true, held: false };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Fx = { t: number; x: number; y: number; c: string; s?: string; big?: boolean; n?: number; dust?: boolean };
type Game = ReturnType<typeof createGame>;
const CATCH = ["のった！", "のった！", "のった！", "ささった！"];
const PLACE = ["大皿", "小皿", "中皿", "けんさき"];

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: { c: CanvasRenderingContext2D; pix: CanvasRenderingContext2D; img: ImageData; px: Uint32Array; bg: Uint32Array; ids: Int8Array; font: string; p: Pal } | null = null;
  let [S, gone, baked, woke, held, seen] = [1, false, "", false, false, true];
  const w = newWorld();
  let sel = firstUndone(getRec().done);
  let chain: Target[] = [];
  /** lift：キーで 上げ下げした ぶん（マス。スペースで すぐ -12、はなすと ゆっくり 0。↓ で ゆっくり +16）と その 行き先 */
  let [streak, pending, keyDir, lift, liftTo] = [0, -1, 0, 0, 0];
  const fx: Fx[] = [];
  let [raf, last, acc, payT, cheerT, sadT, flashT, flashI, wigT, rimT, cost] = [0, 0, 0, 0, -1e9, -1e9, -1e9, -1, -1e9, -1e9, 0];
  let bubble = { s: "", t: -1e9 };
  /** しろの はちまきの 色（さいごに できた わざ。-1 は できた いちばん 先の わざ） */
  let band = -1;
  const owe = { track: false, unlock: false, coins: 0 };
  const shiroCache = new Map<number, Uint32Array>();
  const keys = new Set<number>();
  // はじめの わざの むき（中皿・ろうそくは さかさ）
  w.sway = sel === 3 ? 2.4 : 1;
  w.face = faceOf(nextOf(sel, []));
  w.rot = w.rotTo = w.face * Math.PI;

  /* ── 描く ── */

  const say = (s: string) => (bubble = { s, t: clock() });
  const popText = (x: number, y: number, s: string, c = NAVY, big = false) => fx.push({ t: clock(), x, y, s, c, big });
  const spark = (x: number, y: number, c: string, n = 10) => fx.push({ t: clock(), x, y, c, n: calm() ? 0 : n });
  const dust = (x: number, y: number) => fx.push({ t: clock(), x, y, c: "#a9b2cc", n: calm() ? 0 : 6, dust: true });
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    S = cv.width / W;
    draw();
  }
  /** 紙と 罫線と つくえ（テーマが かわった ときだけ 作りなおす） */
  function paper(p: Pal) {
    const bg = new Uint32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) bg[y * W + x] = abgr(y >= FLOOR ? (y === FLOOR ? p.edge : (x + y) % 5 === 0 ? mix(p.desk, p.edge, 0.3) : p.desk) : y % 12 === 8 ? p.rule : p.paper);
    return bg;
  }
  /** しろ（はちまきの 色を かえる。-1 は 白） */
  function shiro(col: number, p: Pal) {
    const key = col * 2 + (p === DARK ? 1 : 0);
    const hit = shiroCache.get(key);
    if (hit) return hit;
    const band = col < 0 ? p.white : hex(HEX[col]);
    const pal: Record<string, number> = { k: p.ink, w: p.white, l: 0xc9d3e6, B: band, b: col < 0 ? 0xc9d3e6 : mix(band, p.ink, 0.3) };
    const out = new Uint32Array(18 * 18);
    SPRITES.shiro.forEach((r, y) =>
      [...r].forEach((ch, x) => {
        const c = ch === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1)) ? "B" : ch === "l" && y === 5 ? "b" : ch;
        if (pal[c] !== undefined) out[y * 18 + x] = abgr(pal[c]);
      }),
    );
    shiroCache.set(key, out);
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
  function draw(now = clock()) {
    if (!art || S < 0.2) return;
    const t0 = clock();
    if (baked !== `${mqDark.matches}`) {
      baked = `${mqDark.matches}`;
      art.p = mqDark.matches ? DARK : LIGHT;
      art.bg = paper(art.p);
    }
    const { c, pix, img, px, bg, ids, p } = art;
    const done = getRec().done;
    px.set(bg);
    const put = (x: number, y: number, col: number) => x >= 0 && y >= 0 && x < W && y < H && (px[y * W + x] = col);
    const a = angleOf(w);
    // とんでいる 玉の 下に 点線（おちる 所の めやす）
    if (w.air && w.vy > -120) for (let y = Math.round(w.y + R + 3); y < Math.min(FLOOR, w.y + R + 40); y += 3) put(Math.floor(w.x), y, abgr(p.guide));
    // しろ（左下。わざが できると ぴょん。はちまきは いちばん 先の できた わざの 色）
    const top = band >= 0 ? band : 31 - Math.clz32(done);
    const hop = !calm() && clock() - cheerT < 600 ? Math.round(Math.sin(((clock() - cheerT) / 300) * Math.PI) ** 2 * 4) : 0;
    const sp = shiro(top, p);
    for (let i = 0; i < 18 * 18; i++) if (sp[i]) put(5 + (i % 18), FLOOR - 18 - hop + Math.floor(i / 18), sp[i]);
    if (clock() - sadT < 900) [[23, FLOOR - 16], [23, FLOOR - 15], [24, FLOOR - 15]].forEach(([x, y]) => put(x, y, abgr(0x7fd0f5)));
    // けん（ぐるっと まわして、1 マスずつ 形を しらべる。ふちは 線、右と 下は かげ）
    const B = 50;
    const n = B * 2;
    const [ox, oy, ca, sa] = [Math.round(w.kx) - B, Math.round(w.ky) - B, Math.cos(a), Math.sin(a)];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [dx, dy] = [ox + i + 0.5 - w.kx, oy + j + 0.5 - w.ky];
        ids[j * n + i] = partAt(ca * dx + sa * dy, -sa * dx + ca * dy);
      }
    // 所ごとの 色（そまった 所は その 色。できた しゅんかんは ちかちか）：ぬり・かげ・皿の 内がわ
    const fl = clock() - flashT < 700 && Math.floor((clock() - flashT) / 120) % 2 === 0 && !calm() ? flashI : -1;
    const tone = EIGHT.map((q) => {
      const on = done & (1 << q) && fl !== q;
      const base = on ? hex(HEX[q]) : p.white;
      return [base, on ? mix(base, p.ink, 0.2) : p.shade, on ? mix(base, p.ink, 0.38) : p.rim].map(abgr);
    });
    const ink = abgr(p.ink);
    const at = (i: number, j: number) => (i < 0 || j < 0 || i >= n || j >= n ? -1 : ids[j * n + i]);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const id = ids[j * n + i];
        if (id < 0) continue;
        const q = id & 7;
        const [r, d] = [at(i + 1, j), at(i, j + 1)];
        const edge = r < 0 || d < 0 || at(i - 1, j) < 0 || at(i, j - 1) < 0 || (r & 7) !== q || (d & 7) !== q;
        put(ox + i, oy + j, edge ? ink : tone[q][id >= 8 ? 2 : at(i + 2, j) < 0 || at(i, j + 2) < 0 ? 1 : 0]);
      }
    // ねらう 所の しるし（▼。わざの 色）
    const goal = nextOf(sel, chain);
    if (faceOf(goal) === w.face && Math.abs(w.rotTo - w.rot) < 0.2 && !(w.mode === "sit" && w.on === goal)) {
      const [gx, gy] = goal === 3 ? [0, TIP - 4] : [CUPS[goal].x, CUPS[goal].down ? CUPS[goal].rim + 4 : CUPS[goal].rim - 4];
      const [mx, my] = turn(gx, gy, a);
      const [X, Y] = [Math.round(w.kx + mx), Math.round(w.ky + my) - 4];
      for (let k = -3; k <= 3; k++) for (let m = 0; m <= 3 - Math.abs(k); m++) put(X + k, Y - 3 + m, abgr(m === 3 - Math.abs(k) || m === 0 ? p.ink : hex(HEX[sel])));
    }
    // 糸（ゆるむと たるむ）と 玉
    const [hx, hy] = [w.x + Math.sin(w.psi) * R, w.y - Math.cos(w.psi) * R];
    const D = Math.hypot(hx - w.kx, hy - w.ky);
    const Ls = L - R;
    const sag = D >= Ls - 0.3 ? 0 : 0.42 * Math.sqrt(Ls * Ls - D * D);
    const wig = clock() - wigT < 220 && !calm() ? Math.sin((clock() - wigT) / 18) * (1 - (clock() - wigT) / 220) * 3 : 0;
    const [mx, my] = [(w.kx + hx) / 2 + wig, (w.ky + hy) / 2 + 2 * sag];
    const th = abgr(done & 64 ? hex(HEX[6]) : p.thread);
    for (let k = 0, m = Math.ceil((D + 3 * sag) * 1.6) + 2; k <= m; k++) {
      const [t, u] = [k / m, 1 - k / m];
      put(Math.floor(u * u * w.kx + 2 * u * t * mx + t * t * hx), Math.floor(u * u * w.ky + 2 * u * t * my + t * t * hy), th);
    }
    const [cp, spn] = [Math.cos(w.psi), Math.sin(w.psi)];
    const b0 = done & 128 && fl !== 7 ? hex(HEX[7]) : p.white;
    const [ball, inner, crease, shade, shine] = [b0, p.hole, mix(b0, p.ink, 0.16), mix(b0, p.ink, 0.13), mix(b0, 0xffffff, 0.7)].map(abgr);
    for (let j = -10; j <= 10; j++)
      for (let i = -10; i <= 10; i++) {
        const [X, Y] = [Math.floor(w.x) + i, Math.floor(w.y) + j];
        const [fx2, fy2] = [X + 0.5 - w.x, Y + 0.5 - w.y];
        const dd = Math.hypot(fx2, fy2);
        if (dd > R) continue;
        const [lx, ly] = [cp * fx2 + spn * fy2, -spn * fx2 + cp * fy2];
        const hole = Math.hypot(lx, ly - 6.3);
        let col = dd > R - 1.15 ? ink : hole < 3.1 ? (hole < 2 ? ink : inner) : Math.abs(lx) < 0.8 && ly < -6.2 ? ink : Math.abs(lx * 0.6 + ly * 0.8 + 1.2) < 0.5 && dd < R - 2.6 ? crease : fx2 + fy2 > 4.4 ? shade : ball;
        if (Math.hypot(fx2 + 3.3, fy2 + 3.6) < 1.5 && col === ball) col = shine;
        put(X, Y, col);
      }
    // きらきら・ほこり（小さな 四角）
    for (const f of fx) {
      const age = (now - f.t) / 1000;
      if (f.s || !f.n || age > 0.45) continue;
      const col = abgr(hex(f.c));
      for (let k = 0; k < f.n; k++) {
        const ang = (k / f.n) * 6.28 + f.x;
        const rr = (f.dust ? 3 : 5) + age * (f.dust ? 22 : 50);
        const [X, Y] = [Math.round(f.x + Math.cos(ang) * rr), Math.round(f.y + Math.sin(ang) * rr * (f.dust ? 0.5 : 1) - (f.dust ? age * 10 : 0))];
        put(X, Y, col);
        if (!f.dust) put(X + 1, Y, col);
      }
    }
    pix.putImageData(img, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(pix.canvas, 0, 0, cv.width, cv.height);
    // 見える 大きさの 字（ことば・しろの ふきだし）
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (now - f.t) / 1000;
      if (age > (f.s ? (f.big ? 1.7 : 0.8) : 0.45)) fx.splice(i, 1);
      else if (f.s) text(f.s, f.x, f.y - (calm() ? 0 : age * (f.big ? 5 : 14)), f.big ? 13 : 8.5, f.c, age < (f.big ? 1.4 : 0.55) ? 1 : 0.4);
    }
    if (bubble.s && now - bubble.t < 1500) text(bubble.s, 30, FLOOR - 25, 7, "#ffffff", now - bubble.t < 1200 ? 1 : 0.4);
    cost = clock() - t0;
  }

  /* ── 時間 ── */

  const busy = (now: number) => !resting(w) || keyDir !== 0 || lift !== liftTo || fx.length > 0 || now - cheerT < 650 || now - sadT < 950 || now - flashT < 750 || (bubble.s !== "" && now - bubble.t < 1550);
  function kick() {
    if (raf || !art || gone || held || !seen || !woke || document.hidden) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone || held || !seen) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (keyDir) w.hx += keyDir * 120 * dt;
    // キーで 上げ下げ（ゆっくり：おちてくる 玉に あわせて さげると、そっと のる）
    const d = Math.max(-85 * dt, Math.min(85 * dt, liftTo - lift));
    [lift, w.hy] = [lift + d, w.hy + d];
    for (acc += dt; acc >= DT; acc -= DT) {
      step(w);
      pump();
    }
    draw(now);
    if (busy(now)) raf = window.requestAnimationFrame(loop);
  }

  /* ── できごと ── */

  const pump = () => w.ev.length > 0 && w.ev.splice(0).forEach(happen);
  function happen(e: Ev) {
    const now = clock();
    if (e.k === "pull") {
      ring("swish", 0.26, [0]);
      hooks.ui({ tip: false });
    } else if (e.k === "pop") ring("pop", 0.28, [12]);
    else if (e.k === "turn") ring("chip", 0.14, [7, 12], 0.05);
    else if (e.k === "tug") {
      wigT = now;
      if (e.v > 150) ring("pluck", Math.min(0.24, e.v / 1200), [-12]);
    } else if (e.k === "floor") {
      ring("pluck", 0.12, [-17]);
      dust(w.x, FLOOR - 1);
    } else if (e.k === "bonk") {
      ring("pluck", 0.24, [-5]);
      dust(w.x, w.y + R);
      popText(w.x, w.y - 14, "つよすぎ！");
      hooks.say(`つよすぎて ${PLACE[e.t]}で はねた。ふわっと うけよう。`);
    } else if (e.k === "rim") {
      ring("chip", 0.18, [e.t === 3 ? 19 : 14]);
      // はねかえりが つづいても、ことばは 1 回
      if (now - rimT < 1200) return;
      rimT = now;
      if (e.hole) {
        popText(w.x, w.y - 14, "あなが よこ！");
        hooks.say("あなが けんさきを むいて いなかった。あなが 下を むいた ときに ひこう。");
      } else if (e.v > 60) popText(w.x, w.y - 14, e.t === 3 ? "カチッ" : "おしい！");
    } else if (e.k === "catch") caught(e);
    else if (e.k === "miss" || e.k === "fall") dropped(e.k === "miss");
  }
  function caught(e: Extract<Ev, { k: "catch" }>) {
    const now = clock();
    chain.push(e.t);
    const r = judge(sel, chain, e);
    streak = r.streak;
    ring(e.t === 3 ? "chip" : "box", 0.34, [[0, 2, 4, 7][e.t]]);
    spark(w.x, w.y + (e.t === 3 ? 2 : 7), e.t === 3 ? HEX[4] : "#f7d03a", 8);
    const rec = getRec();
    const mask = r.done.reduce((m, i) => m | (1 << i), rec.done);
    const fresh = r.done.filter((i) => !(rec.done & (1 << i)));
    // 大きく 知らせるのは、えらんだ わざと はじめての わざ（もしかめの あいだの 大皿・中皿は、回数だけ）
    const big = r.done.filter((i) => i === sel || fresh.includes(i));
    const more = sel === 5 && streak >= 2;
    if (more || !big.length) popText(w.x, w.y - 15, more ? `${streak}！` : CATCH[e.t], NAVY);
    // えらんだ わざの ための ひとこと（ろうそくは もっと そっと・ふりけんは もっと ゆらす・日本一周の つぎ）
    const tip = sel === 3 && e.t === 2 && !r.done.includes(3) ? "もっと そっと！" : sel === 7 && e.t === 3 && !r.done.includes(7) ? "もっと ゆらして！" : sel === 6 && !r.done.includes(6) && nextOf(6, chain) !== 1 ? `つぎは ${PLACE[nextOf(6, chain)]}！` : "";
    if (tip) popText(90, 60, tip, HEX[sel], true);
    const hint = tip === "もっと そっと！" ? `${tip} おちてくる ときに、けんを 下げながら うけよう。` : tip === "もっと ゆらして！" ? `${tip} けんを よこに うごかして、玉が ゆれた まま ひこう。` : tip;
    if (r.done.length) {
      // できた（はじめての わざは コイン。この ページで はじめてなら きょうのおねがい・8 つ ぜんぶなら ひみつ）
      if (mask !== rec.done) saveRec({ ...rec, done: mask });
      owe.track ||= !tracked;
      tracked = true;
      owe.coins += fresh.length;
      owe.unlock ||= mask === 255;
      later();
      // えらんだ わざが できたら、玉が おちた ときに つぎの 未挑戦の わざへ（つづけて いる あいだは そのまま）
      if (r.done.includes(sel) && mask !== 255) pending = EIGHT.map((k) => (sel + 1 + k) % 8).find((k) => !(mask & (1 << k))) ?? -1;
    }
    hooks.ui({ streak });
    if (!big.length) return hooks.say(`${PLACE[e.t]}に ${CATCH[e.t]}${more ? ` れんぞく ${nb(streak, "回")}。` : ""}${hint ? ` ${hint}` : ""}`);
    const main = big.includes(sel) ? sel : Math.max(...big);
    [cheerT, flashT, flashI, band] = [now, now, main, main];
    ring("bell", 0.4, [SCALE[main] + 12], 0, 0.08);
    if (fresh.length) ring("box", 0.3, [SCALE[main], SCALE[main] + 7, SCALE[main] + 12], 0.07, 0.2);
    spark(w.x, w.y, HEX[main], 14);
    popText(90, 40, `${TRICKS[main].name}！`, HEX[main], true);
    say(fresh.length ? "やったね！" : "いいね！");
    hooks.say(`${TRICKS[main].name}、できた！${fresh.length ? ` はじめて！ 夢中コイン ${nb(fresh.length, "まい")}。` : ""}${mask === 255 ? " 8\u00a0つ ぜんぶ できた！ けんだま名人！" : ` できた わざ ${countOf(mask)} / 8。`}${hint ? ` ${hint}` : ""}`);
  }
  /** 玉が おちた（miss：とんだ 玉が のらなかった。つづきは おしまい。もしかめの きろく・つぎの わざへ） */
  function dropped(miss: boolean) {
    const had = miss || chain.length > 0;
    endStreak();
    chain = [];
    if (pending >= 0) select(pending, false);
    else setFace(w, faceOf(nextOf(sel, chain)));
    if (had) {
      sadT = clock();
      say(["おしい！", "もういっかい！", "ドンマイ！"][Math.floor(clock() / 997) % 3]);
    }
    hooks.ui({ streak: 0 });
  }
  /** もしかめの れんぞくが おわった（さいこう きろくなら 記録と コイン） */
  function endStreak() {
    const s = streak;
    streak = 0;
    const rec = getRec();
    if (sel !== 5 || s < 2 || s <= rec.best) return;
    const day = todayKey();
    const got = rec.coinDay === day ? rec.coinN : 0;
    const coin = got < COIN_TIMES;
    saveRec({ ...rec, best: s, ...(coin ? { coinDay: day, coinN: got + 1 } : {}) });
    if (coin) owe.coins += 1;
    popText(90, 58, `もしかめ ${nb(s, "回")}！`, HEX[5], true);
    hooks.say(`もしかめ ${nb(s, "回")}、さいこう きろく！${coin ? " 夢中コイン 1\u00a0まい。" : ""}`);
    later();
  }
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.track) track("kendama");
    if (owe.coins) addCoins(owe.coins);
    if (owe.unlock) unlock("kendama");
    [owe.track, owe.unlock, owe.coins] = [false, false, 0];
  }
  const later = () => {
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  };
  /** わざを えらぶ（user：ならびから。keep：のった まま つぎへ。むきは ポンと 上げる ときに かえる） */
  function select(i: number, user = true, keep = false) {
    endStreak();
    [sel, pending, chain] = [i, -1, []];
    w.sway = i === 3 ? 2.4 : 1;
    const f = faceOf(nextOf(i, chain));
    if (keep && w.mode === "sit") return void hooks.ui({ sel: i, streak: 0 });
    // のっている 皿が さかさに なるなら、玉は おちる
    if (w.mode === "sit" && f !== w.face) Object.assign(w, { mode: "free", air: false, tw: 0.4, twv: 0 });
    setFace(w, f);
    pump();
    hooks.ui({ sel: i, streak: 0 });
    if (user) hooks.say(`${TRICKS[i].name}：${TRICKS[i].how}`);
    else popText(90, 74, `つぎは ${TRICKS[i].name}`, HEX[i], true);
    kick();
  }

  /* ── 手 ── */

  function wake() {
    // はじめて さわった：画面の「いまの わざ」を、この 遊びの わざに そろえる（記録が かわっても とちゅうで かわらない）
    if (!woke) hooks.ui({ sel });
    woke = true;
    if (held) {
      held = false;
      hooks.ui({ held: false });
    }
    near();
  }
  function act(power: number, skew = 0) {
    wake();
    // できた わざの つぎへ（もしかめの れんぞく中は そのまま）
    if (pending >= 0 && w.mode === "sit" && sel !== 5) {
      select(pending, false, true);
      popText(90, 74, `つぎは ${TRICKS[sel].name}`, HEX[sel], true);
    }
    const t = nextOf(sel, chain);
    if (w.mode === "sit" && (sel === 4 || sel === 7)) {
      // とめけん・ふりけんは、ぶらさがった 玉から
      chain = [];
      drop(w);
      popText(90, 60, "ぶらさげて から！", HEX[sel], true);
    } else if (w.mode === "sit") pop(w, power, t, sel < 5);
    else pull(w, power, t, skew);
    pump();
    kick();
  }
  function near() {
    if (art || gone) return;
    const [c, pix] = [cv.getContext("2d"), Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d")];
    if (!c || !pix) return;
    const img = pix.createImageData(W, H);
    art = { c, pix, img, px: new Uint32Array(img.data.buffer), bg: new Uint32Array(W * H), ids: new Int8Array(100 * 100), font: getComputedStyle(cv).fontFamily || "sans-serif", p: LIGHT };
    ro?.observe(cv);
    layout();
    document.fonts?.load(`16px ${art.font}`, "のった！ささったつよすぎおしいカチッ大皿小皿中皿ろうそくとめけんもしかめ日本一周ふりけんやったねいいドンマイもういっかいつぎはさいこうきろく回0123456789").then(() => draw(), () => {});
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? release() : kick());
  const leave = () => (endStreak(), payOut());
  function release() {
    keyDir = 0;
    keys.clear();
    [w.hy, lift, liftTo] = [w.hy - lift, 0, 0];
  }
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", release);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    act,
    select: (i: number) => (wake(), select(i)),
    /** 白紙の 演出が はじまった：止めて、さわると つづき */
    hold() {
      release();
      if (held || resting(w)) return;
      held = true;
      window.cancelAnimationFrame(raf);
      raf = 0;
      hooks.ui({ held: true });
    },
    visible(v: boolean) {
      seen = v;
      if (v) kick();
      else release();
    },
    /** 指で なぞった（マス） */
    move(dx: number, dy: number) {
      wake();
      w.hx = Math.min(AREA[1], Math.max(AREA[0], w.hx + dx));
      w.hy = Math.min(AREA[3], Math.max(AREA[2], w.hy + dy));
      kick();
    },
    /** ← → のキー・ボタン（おしている あいだ） */
    key(dir: -1 | 1, down: boolean) {
      wake();
      if (down) keys.add(dir);
      else keys.delete(dir);
      keyDir = keys.has(-1) === keys.has(1) ? 0 : keys.has(-1) ? -1 : 1;
      kick();
    },
    /** ひく（スペース・↑・［ひく］。おすと けんが ぐっと 上がり、はなすと ゆっくり もどる） */
    lift(down: boolean) {
      if (down && liftTo >= 0) {
        [w.hy, lift, liftTo] = [w.hy - 12 - lift, -12, -12];
        act(0.22);
      } else if (!down && liftTo < 0) liftTo = 0;
      kick();
    },
    /** さげる（↓。おしている あいだ ゆっくり さがる） */
    lower(down: boolean) {
      wake();
      liftTo = down ? 16 : 0;
      kick();
    },
    destroy() {
      leave();
      [gone, art] = [true, null];
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", release);
      window.removeEventListener("pagehide", leave);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ sel, chain: [...chain], streak, pending, mode: w.mode, air: w.air, on: w.on, x: w.x, y: w.y, vx: w.vx, vy: w.vy, kx: w.kx, ky: w.ky, hx: w.hx, hy: w.hy, face: w.face, a: angleOf(w), psi: w.psi, tw: w.tw, raf: raf > 0, held, seen, woke, ready: !!art, S, fx: fx.length, owe: { ...owe }, rec: getRec(), rest: resting(w) }),
          hand: (x: number, y: number) => (wake(), Object.assign(w, { hx: x, hy: y }), kick()),
          act: (p: number, skew = 0) => act(p, skew),
          select: (i: number) => (wake(), select(i)),
          step: (sec: number) => {
            for (let i = 0; i < Math.round(sec / DT); i++) {
              step(w);
              pump();
            }
            draw();
            return w.mode;
          },
          put: (x: number, y: number, vx = 0, vy = 0, tw = 0) => (wake(), Object.assign(w, { x, y, vx, vy, tw, twv: 0, psi: tw, mode: "free", air: false }), kick()),
          cost: () => cost,
        }
      : null,
  };
}

/* ───── 画面 ───── */

export function SecretKendama() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** 指の あと（なぞった 速さで「ピッ」を 見つける） */
  const drag = useRef<{ id: number; x: number; y: number; t0: number; far: number; fired: boolean; hist: [number, number, number][] } | null>(null);
  const lastIn = useRef(-1e9);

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
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.15), { threshold: [0, 0.15, 0.4] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuKendama = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuKendama;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  /** 遊ぶ所を おした・なぞった・はなした（なぞると けんが うごく。上へ はやく なぞると ひく。ちょんと おしても ひく） */
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    primeAudio();
    if (document.activeElement !== stageRef.current) stageRef.current?.focus({ preventScroll: true });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: e.timeStamp, far: 0, fired: false, hist: [[e.timeStamp, e.clientX, e.clientY]] };
    gameRef.current?.move(0, 0);
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    const g = gameRef.current;
    if (!d || !g || e.pointerId !== d.id) return;
    const k = W / Math.max(1, e.currentTarget.getBoundingClientRect().width);
    g.move((e.clientX - d.x) * k, (e.clientY - d.y) * k);
    [d.x, d.y] = [e.clientX, e.clientY];
    d.far = Math.max(d.far, Math.hypot(e.clientX - d.hist[0][1], e.clientY - d.hist[0][2]));
    d.hist.push([e.timeStamp, e.clientX, e.clientY]);
    while (d.hist.length > 2 && e.timeStamp - d.hist[1][0] > 90) d.hist.shift();
    const [t, x, y] = d.hist[0];
    if (e.timeStamp - t < 14) return;
    // 上への 速さ（マス/秒）。ピッと 速ければ ひく（1 回 ひいたら、ゆっくりに なるまで つぎは ひかない）
    const vUp = (((y - e.clientY) * k) / (e.timeStamp - t)) * 1000;
    if (!d.fired && vUp > 220 && (y - e.clientY) * k > 6) {
      d.fired = true;
      g.act((vUp - 220) / 900, ((e.clientX - x) * k * 1000) / (e.timeStamp - t) / Math.max(vUp, 1));
    } else if (d.fired && vUp < 100) d.fired = false;
  };
  const up = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    if (e.type === "pointerup" && !d.fired && d.far < 8 && e.timeStamp - d.t0 < 350) gameRef.current?.act(0.22);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const isDown = e.type === "keydown";
    const k = e.key;
    // ボタンの 上の スペース・Enter は、その ボタン
    if ((k === " " || k === "Enter") && (e.target as HTMLElement).closest("button")) return;
    if (k === "ArrowLeft" || k === "ArrowRight") g.key(k === "ArrowLeft" ? -1 : 1, isDown);
    else if (k === " " || k === "Spacebar" || k === "ArrowUp") {
      if (isDown && !e.repeat) primeAudio();
      if (!e.repeat) g.lift(isDown);
    } else if (k === "ArrowDown") g.lower(isDown);
    else return;
    e.preventDefault();
    lastIn.current = clock();
  };
  /** 下の ボタン（◀・ひく・▶。data-kd が -1・0・1）。おしている あいだ */
  const dirOf = (el: HTMLElement) => Number(el.dataset.kd) as -1 | 0 | 1;
  const press = (el: HTMLElement, on: boolean) => {
    const dir = dirOf(el);
    if (dir) gameRef.current?.key(dir, on);
    else gameRef.current?.lift(on);
  };
  const bDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    primeAudio();
    lastIn.current = clock();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
    press(e.currentTarget, true);
  };
  const bUp = (e: ReactPointerEvent<HTMLButtonElement>) => press(e.currentTarget, false);
  // 読み上げの道具・キーで ボタンを おした（指・マウスは もう おしている）
  const bClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const g = gameRef.current;
    const dir = dirOf(e.currentTarget);
    if (!g || e.detail !== 0 || clock() - lastIn.current < 600) return;
    primeAudio();
    if (!dir) return g.act(0.22);
    g.key(dir, true);
    window.setTimeout(() => gameRef.current?.key(dir, false), 180);
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const sel = ui.sel >= 0 ? ui.sel : firstUndone(rec.done);
  const t = TRICKS[sel];
  const n = countOf(rec.done);

  return (
    <section className="hm-sec hs-kd" aria-labelledby="hs-kd-h">
      <div className="hm-wrap">
        <h2 id="hs-kd-h" className="hm-h2 px-title">
          紙けんだま
        </h2>
        <p className="hm-lead">
          <span className="keep">{"ふって、のせて、"}</span>
          <span className="keep">{"8\u00a0つの わざに ちょうせん！"}</span>
        </p>

        <div className="hs-kd-game">
          <div className="hs-kd-box" onKeyDown={key} onKeyUp={key}>
            <div className="hs-kd-hud" style={{ "--c": HEX[sel] } as CSSProperties}>
              <b className={`hs-kd-note${rec.done & (1 << sel) ? " is-done" : ""}`} aria-hidden="true">{NOTE[sel]}</b>
              <p className="hs-kd-goal">
                <span className="hs-kd-name">{t.name}</span>
                <span className="hs-kd-how">{t.how}</span>
              </p>
              {sel === 5 && (
                <p className="hs-kd-count" role="img" aria-label={`れんぞく ${nb(ui.streak, "回")}`}>
                  <b>{ui.streak}</b>回
                </p>
              )}
            </div>
            <div ref={stageRef} className="hs-kd-stage" tabIndex={0} role="group" aria-describedby="hs-kd-keys" aria-label="けんだまの 遊ぶ所（おして なぞると けんが うごく。上へ ピッと なぞるか、ちょんと おすと 玉を ひく）">
              <canvas
                ref={cvRef} width={1} height={1} role="img" aria-label={`紙けんだまの 絵。いまの わざは ${t.name}。できた わざ ${n} / 8`}
                onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={noMenu}
              />
              {(ui.tip || ui.held) && (
                <span className="hs-kd-tip" aria-hidden="true">
                  {(ui.held ? ["さわると つづき"] : ["なぞって うごかす・", "上へ ピッ！で ひく"]).map((x) => <span key={x} className="keep">{x}</span>)}
                </span>
              )}
            </div>
            <div className="hs-kd-btns">
              {([[-1, "けんを 左へ", "◀"], [0, undefined, "ひく！"], [1, "けんを 右へ", "▶"]] as const).map(([d, label, s]) => (
                <button key={d} type="button" className={d ? undefined : "hs-kd-pull"} aria-label={label} data-kd={d} onPointerDown={bDown} onPointerUp={bUp} onPointerCancel={bUp} onLostPointerCapture={bUp} onClick={bClick} onContextMenu={noMenu}>
                  {d ? <span aria-hidden="true">{s}</span> : s}
                </button>
              ))}
            </div>
          </div>

          <div className="hs-kd-side">
            <ol className="hs-kd-list" aria-label={"8\u00a0つの わざ"}>
              {TRICKS.map((x, i) => (
                <li key={x.name}>
                  <button type="button" aria-pressed={sel === i} className={rec.done & (1 << i) ? "is-done" : undefined} style={{ "--c": HEX[i] } as CSSProperties} onClick={() => gameRef.current?.select(i)}>
                    <b aria-hidden="true">{NOTE[i]}</b>
                    <span>{x.name}</span>
                    <small>{rec.done & (1 << i) ? "できた！" : "未挑戦"}</small>
                  </button>
                </li>
              ))}
            </ol>
            <p className="hs-kd-rec">
              <span className="keep">{`できた わざ ${n} / 8`}</span>
              <span className="keep">{rec.best ? `もしかめ さいこう ${nb(rec.best, "回")}` : "もしかめ：未挑戦"}</span>
            </p>
            <SoundSwitch />
            <p id="hs-kd-keys" className="hs-kd-keys">
              {["キーボードでも あそべます", "（← → で うごかす、", "スペースか ↑ で ひく、", "↓ で さげる）"].map((s) => <span key={s} className="keep">{s}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
