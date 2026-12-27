"use client";

/*
 * しろと はつもうで（ひみつのホーム）。v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）
 * しろと 小さな 参道を 歩いて、7 つの 場面を やりながら おまいりの しかたを おぼえる（すすみかたは secret-hatsumode-engine.ts・絵は -art.ts・ことばは -data.ts）
 * - とりいで おじぎ → てみず（ひだり手・みぎ手・口・ひしゃくの え）→ おさいせん（3 回目は かならず はいる）→ すず → おじぎ 2・パン 2 → ねがいごとの えまを えらぶ → おじぎ → えまを かける
 * - する ことは いつも 1 つ。大きな ボタンは いつも 同じ 場所で、名前だけ かわる。絵の ほうを おしても 引いても できる。まちがえても 何も なくならない
 * - 絵は きせつで かわる（todayKey()。1 月 1〜7 日は 日の出・かどまつ・おみせ・8 色の 紙の 子たち）。ねこ・すずめ・おみせ・紙の 子・ふうりん・ゆきだるま・木は さわると こたえる
 * - 神さまは 描かない・名前も 出さない。ほんとうに ある 場所を まねして いない。しかたは ところに よって ちがうので、きまりとは 書かない
 * - ごほうび（えまが かかって 0.8 秒あと。それより 早く ページを はなれた・タブを かえた・［もういちど］なら その とき）：
 *   おまいり 1 回 → きょうの おねがい track("hatsumode")・はじめての おまいり → ひみつ unlock("hatsumode")・
 *   はじめての おまいりと、8 色 ぜんぶ かけた とき → 夢中コイン 1 まいずつ（それぞれ 1 回だけ。paid には かかった ときに 書く）。しろの おさいせんは しろの もの（夢中コインは つかわない）
 * - 記録は その端末だけ（localStorage の muchu-hatsumode。{ v: 1, n: おまいりの 数, ema: [{ d: "YYYY-MM-DD", c: 色 0〜7 }]（ふるい じゅんに 24 まいまで）, hung: かけた ことの ある 色, paid }）
 * - コマを 回すのは うごいている あいだと、さわってから 25 秒まで。ほかの タブ・白紙の 演出・絵が かくれたら 止める。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuHatsumode（state()・press()・clap()・goto(場面)・auto(on)・step(秒)・season(きせつ)・color(色)・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { clamp01, SCALE, smooth } from "./opening/util";
import { useDay } from "./secret-day";
import { bakeWash, bakeWorld, CATAT, chimeAt, hop, KIDS, MAN, midAt, paintWash, paintWorld, PERCH, POSE, rows, TREES, washSpot, type Baked, type C2, type Part, type View } from "./secret-hatsumode-art";
import { ASK, CHEERS, COLORS, DO, EMA, HEX, HELLO, ICONS, OOPS, RITES, seasonOf, SHORT, STALLS, STOPS, stopOf, WASHED, WASHES, WISHES, type Season } from "./secret-hatsumode-data";
import { HALL, hookAt, linger, middle, newWorld, press as pressWorld, pull, RACK, right, RITE, ROPE, step, STRIP, TORII, VH, type Btn, type Ev, type Scene } from "./secret-hatsumode-engine";
import { goTo } from "./secret-later-core";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-hatsumode.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const NAVY = "#1f2547";
/** ねがいごとを 2 行に（さいごの くぎりで 折る） */
const twoLines = (t: string) => t.replace(/ (?=[^ ]*$)/, "\n");

/* ───── その端末だけの記録（localStorage の muchu-hatsumode） ───── */

const KEY = "muchu-hatsumode";
type Ema = { d: string; c: number };
type Rec = { v: 1; n: number; ema: readonly Ema[]; hung: readonly number[]; paid: readonly string[] };
const NO_REC: Rec = { v: 1, n: 0, ema: [], hung: [], paid: [] };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const isColor = (c: unknown): c is number => typeof c === "number" && Number.isInteger(c) && c >= 0 && c < 8;
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
    const ema = list(o.ema).flatMap((e) => {
      const { d, c } = (e ?? {}) as Record<string, unknown>;
      return typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && isColor(c) ? [{ d, c }] : [];
    });
    const n = typeof o.n === "number" && Number.isInteger(o.n) && o.n > 0 ? Math.min(o.n, 99_999) : 0;
    return { v: 1, n, ema: ema.slice(-RACK.max), hung: [...new Set(list(o.hung).filter(isColor))], paid: ["first", "all8"].filter((p) => list(o.paid).includes(p)) };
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
/** はじめに えらばれて いる 色：かけた ことの ない 色（ぜんぶ あれば、さいごの つぎ） */
const nextColor = ({ hung, ema }: Rec) => {
  const c = HEX.findIndex((_, i) => !hung.includes(i));
  return c >= 0 ? c : ((ema[ema.length - 1]?.c ?? -1) + 1) % 8;
};
/** 2027-01-01 → 1 月 1 日 */
const dateOf = (d: string) => `${nb(Number(d.slice(5, 7)), "月")} ${nb(Number(d.slice(8)), "日")}`;

/* ───── 音（通り道は secret-sound.ts の makeBus()。［音を出す］の 人だけ） ───── */

function voice() {
  let bus: Bus | null = null;
  let buf: AudioBuffer | null = null;
  const out = () => (getSaved().sound ? ((bus ??= makeBus())?.node ?? null) : null);
  /** f Hz の 音（g Hz へ すべる。at 秒あとに dur 秒） */
  function tone(f: number, v: number, dur: number, at = 0, type: OscillatorType = "sine", g = f) {
    const to = out();
    if (!to) return;
    const c = to.context;
    const t = c.currentTime + 0.005 + at;
    const o = c.createOscillator();
    const a = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (g !== f) o.frequency.exponentialRampToValueAtTime(g, t + dur);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.004);
    a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(a).connect(to);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  /** 雑音（hz の まわりだけ） */
  function hiss(hz: number, v: number, dur: number, at = 0, q = 1.1, g = hz) {
    const to = out();
    if (!to) return;
    const c = to.context;
    const t = c.currentTime + 0.005 + at;
    if (!buf) {
      buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = rand() * 2 - 1;
    }
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const a = c.createGain();
    s.buffer = buf;
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(hz, t);
    if (g !== hz) f.frequency.exponentialRampToValueAtTime(g, t + dur);
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.003);
    a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(a).connect(to);
    s.start(t, rand() * 0.6);
    s.stop(t + dur + 0.02);
  }
  /** 小さな 金の 音（おかね） */
  const clink = (v: number, at = 0, k = 1) => [[3140, 1, 0.16], [4720, 0.6, 0.12], [6910, 0.3, 0.07]].forEach(([f, p, d]) => tone(f * k, v * p, d, at));
  /** オルゴールなどの 音。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
  const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => void (out() && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, bus, at + k * gap)));
  return {
    ring,
    clink,
    step: (snow: boolean, k: number) => (snow ? hiss(2300 + k * 500, 0.07, 0.09) : (hiss(620 + k * 160, 0.08, 0.05), tone(150 + k * 20, 0.05, 0.05))),
    bow: () => hiss(500, 0.07, 0.3, 0, 0.8, 260),
    /** パン！（こだまも 少し） */
    clap: (at = 0) => [[0, 0.6], [0.011, 0.45], [0.15, 0.07], [0.27, 0.035]].forEach(([d, v]) => (hiss(1500, v, 0.05, at + d, 0.6), hiss(2900, v * 0.4, 0.03, at + d, 0.8))),
    pour(from: number, to: number) {
      for (let t = from; t < to; t += 0.075) hiss(1100 + rand() * 1700, 0.045 + rand() * 0.03, 0.12, t, 0.9);
      for (let t = from; t < to; t += 0.11 + rand() * 0.1) tone(620 + rand() * 900, 0.035, 0.07, t, "sine", 1500 + rand() * 900);
    },
    gargle: (at: number) => [0, 0.2, 0.4, 0.6].forEach((d) => (tone(380, 0.08, 0.08, at + d, "sine", 760), tone(520, 0.07, 0.08, at + d + 0.09, "sine", 300))),
    drop: () => tone(900, 0.09, 0.12, 0, "sine", 1900),
    /** チャリン（はこの 中で ころころ） */
    coin: () => (clink(0.13), clink(0.1, 0.08, 1.06), tone(240, 0.12, 0.07, 0.02, "triangle"), [0.2, 0.31, 0.39, 0.45].forEach((d, k) => (clink(0.05 - k * 0.01, d, 0.9 + k * 0.03), tone(300 + k * 30, 0.05, 0.05, d, "triangle")))),
    roll: () => [0, 0.09, 0.17, 0.24, 0.3, 0.35].forEach((d, k) => clink(0.035 - k * 0.004, d, 1.1)),
    /** ガラン（大きな すずの 中の 玉が、なんども あたる） */
    gong(n: number) {
      [0, 0.07, 0.15, 0.24, 0.36, 0.5].slice(0, 3 + n).forEach((d, k) => {
        const v = 0.15 * 0.76 ** k;
        const f = 415 * (k % 2 ? 1.05 : 1);
        for (const [m, p, s] of [[1, 1, 0.55], [1.53, 0.6, 0.42], [2.24, 0.55, 0.34], [3.17, 0.4, 0.24], [4.6, 0.28, 0.15], [6.3, 0.16, 0.09]]) tone(f * m, v * p, s, d, "sine", f * m * 0.995);
        hiss(3600, v * 0.35, 0.03, d);
      });
    },
    knock: (at = 0) => (tone(610, 0.2, 0.07, at, "triangle", 520), tone(1180, 0.08, 0.04, at, "triangle"), hiss(1700, 0.1, 0.02, at)),
    bonk: () => (tone(210, 0.3, 0.14, 0.42, "triangle", 95), hiss(700, 0.12, 0.04, 0.42)),
    meow: () => (tone(540, 0.09, 0.16, 0, "triangle", 860), tone(860, 0.08, 0.24, 0.15, "triangle", 500)),
    tweet: () => [0, 0.09, 0.2].forEach((d) => tone(3300, 0.05, 0.06, d, "sine", 4500)),
    stop() {
      bus?.stop();
      bus = null;
    },
  };
}

/* ───── あそびの 本体 ───── */

/** 画面の 字・ボタンに いる もの（nudge：しばらく おして いない ときに ゆれる ボタン・got：この おまいりで もらった コイン） */
type Ui = { s: Scene; to: Scene; wash: number; tries: number; gong: number; pray: number; color: number; act: string; nudge: Btn | null; got: { coins: number; all: boolean } | null };
const UI0: Ui = { s: "torii", to: "torii", wash: 0, tries: 0, gong: 0, pray: 0, color: 0, act: "", nudge: null, got: null };
type Hooks = { ui: (p: Partial<Ui>) => void; say: (t: string) => void; show: () => void };
type Game = ReturnType<typeof createGame>;
type Pop = { x: number; y: number; s: string; c: string; t: number; d: number; size: number };
/** canvas で つかう 字（フォントを 先に よむ） */
const CHARS = [...new Set([...STALLS.flatMap((s) => [s.name, ...s.say]), ...OOPS.bow, ...OOPS.clap, ...WASHES, ...WASHED, ...WISHES, ...Object.values(HELLO).flat(), ...CHEERS, ...COLORS].join(""))].join("");

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  let w = newWorld(nextColor(getRec()), calm());
  let season: Season = seasonOf(todayKey());
  let art: { c: CanvasRenderingContext2D; lo: CanvasRenderingContext2D; lo2: CanvasRenderingContext2D; bk: Baked; back: HTMLCanvasElement | null; font: string } | null = null;
  /** 1 ドットが 画面の 何ピクセルか・絵の よこと たて（ドット）・CSS の 1px が 何ピクセルか */
  let [S, W, H, dpr] = [0, 178, VH, 1];
  const cam = { x: TORII.x as number, y: VH / 2, z: 1 };
  let [day, iris, veil] = [0, 0, 0];
  let [raf, last, lively, payT, watchT, cost] = [0, 0, 0, 0, 0, 0];
  let [seen, held, gone, auto, frame] = [false, false, false, false, 0];
  const parts: Part[] = [];
  const drops: Part[] = [];
  const pops: Pop[] = [];
  const poke: Record<string, number> = {};
  let man = 2;
  let bubble: { x: number; y: number; s: string; t: number; d: number; who?: "shiro" } | null = null;
  let drag: [number, number] | null = null;
  let grab: { x: number; a: number; moved: boolean } | null = null;
  const owe = { track: false, unlock: false, coins: 0 };
  let sent = "";
  let pressedAt = 0;
  const snd = voice();

  /* ── 絵 ── */

  function layout() {
    if (!art) return;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    const [cw, ch] = [Math.round(cv.clientWidth * dpr), Math.round(cv.clientHeight * dpr)];
    if (!cw || !ch) return;
    if (cv.width !== cw) cv.width = cw;
    if (cv.height !== ch) cv.height = ch;
    S = Math.max(1, Math.min(Math.round(cw / 152), Math.floor(ch / 130)));
    W = Math.ceil(cw / S);
    H = Math.ceil(ch / S);
    for (const c of [art.lo, art.lo2]) Object.assign(c.canvas, { width: W, height: H });
    draw();
  }
  /** a × b ドットが ちょうど 入る ばいりつ（1 ドットが 画面の 何ピクセルか、に なおして きりすて） */
  const fit = (a: number, b: number) => Math.max(S, Math.floor(Math.min(cv.width / a, cv.height / b) + 0.02)) / S;
  /** 見る ところ（まん中の よこ・たて・大きさ）。おさいせんから 先は、近くで */
  function goal(): [number, number, number] {
    const s = w.scene === "walk" && (w.to === "rope" || w.to === "pray") ? w.to : w.scene;
    if (s === "torii") return [TORII.x, 67, 1];
    if (s === "walk") return [w.to === "hang" ? Math.min(RACK.x - 7, w.x + 59) : Math.max(TORII.x, w.x + 26), 67, 1];
    if (s === "wash") return [w.x + 26, 67, 1];
    if (s === "coin") return [670, 64, fit(128, 100)];
    if (s === "rope") return [674, 66, fit(78, 84)];
    if (s === "pray" || s === "wish") return [661, 62, fit(98, 90)];
    return [RACK.x - 7, 67, 1];
  }
  /** 画面に 見えて いる ところ：[1 ドットの 大きさ, 左の はし, 上の はし]（絵の ドット） */
  function lens(): [number, number, number, number] {
    const D = Math.abs(cam.z - goal()[2]) < 0.02 ? Math.round(S * cam.z) : S * cam.z;
    const left = Math.round(cam.x - W / 2);
    const [vw, vh] = [cv.width / D, cv.height / D];
    const x = cam.x - left - vw / 2;
    const y = Math.max(0, Math.min(cv.height / S - vh, H - VH + cam.y - vh / 2));
    return [D, Math.max(0, x), y, left];
  }
  const view = (left: number): View => ({ w, s: season, W, H, left, day, t: w.now, hung: getRec().ema.map((e) => e.c), poke, man, parts: iris >= 1 ? drops : parts, drag });
  function draw() {
    if (!art || !S) return;
    const t0 = clock();
    const { c, lo, lo2 } = art;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    const [D, sx, sy, left] = lens();
    const v = view(left);
    if (iris < 1) {
      paintWorld(lo, art.bk, { ...v, parts });
      const [x0, y0] = [Math.floor(sx), Math.floor(sy)];
      const [nx, ny] = [Math.ceil(cv.width / D) + 1, Math.ceil(cv.height / D) + 1];
      c.drawImage(lo.canvas, x0, y0, nx, ny, -Math.round((sx - x0) * D), -Math.round((sy - y0) * D), Math.round(nx * D), Math.round(ny * D));
      worldText(([x, y]) => [(x - left - sx) * D, (y + H - VH - sy) * D], D);
    }
    if (iris > 0) {
      // てみずの 大きな 絵が、まるく ひらく
      art.back ??= bakeWash(season);
      paintWash(lo2, art.back, { ...v, parts: drops });
      c.save();
      if (iris < 1) {
        c.beginPath();
        c.arc(cv.width * 0.45, cv.height * 0.6, smooth(iris) * Math.hypot(cv.width, cv.height) * 0.75, 0, Math.PI * 2);
        Object.assign(c, { strokeStyle: NAVY, lineWidth: 8 * dpr });
        c.stroke();
        c.clip();
      }
      c.drawImage(lo2.canvas, 0, 0, W * S, H * S);
      c.restore();
      if (iris >= 1) washText();
    }
    if (veil > 0) {
      c.globalAlpha = veil;
      Object.assign(c, { fillStyle: "#ffffff" }).fillRect(0, 0, cv.width, cv.height);
      c.globalAlpha = 1;
    }
    cost = clock() - t0;
  }

  /* ── 字・ふきだし（画面の こまかさで） ── */

  function font(px: number) {
    if (art) art.c.font = `${Math.round(px)}px ${art.font}`;
  }
  /** 紺の ふちどりの 字 */
  function text(s: string, X: number, Y: number, px: number, fill: string) {
    if (!art) return;
    const { c } = art;
    font(px);
    Object.assign(c, { textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.3), strokeStyle: NAVY, fillStyle: fill });
    const half = c.measureText(s).width / 2 + px * 0.2;
    const x = Math.min(cv.width - half, Math.max(half, X));
    const y = Math.max(px * 0.7, Y);
    c.strokeText(s, x, y);
    c.fillText(s, x, y);
  }
  /** ふきだし（X・Y は しっぽの 先） */
  function speech(s: string, X: number, Y: number, k = 1, bg = "#ffffff") {
    if (!art) return;
    const { c } = art;
    const px = Math.max(14.5 * dpr, Math.min(20 * dpr, cv.width * 0.041));
    const list = s.split("\n");
    font(px);
    const bw = Math.max(...list.map((l) => c.measureText(l).width)) + px * 1.2;
    const bh = list.length * px * 1.24 + px * 0.55;
    const tail = px * 0.5;
    const x = Math.min(cv.width - bw / 2 - 4 * dpr, Math.max(bw / 2 + 4 * dpr, X));
    const y = Math.max(bh / 2 + 4 * dpr, Y - tail - bh / 2);
    c.save();
    c.translate(X, y + bh / 2 + tail);
    c.scale(k, k);
    c.translate(-X, -(y + bh / 2 + tail));
    const box = new Path2D();
    if (box.roundRect) box.roundRect(x - bw / 2, y - bh / 2, bw, bh, px * 0.55);
    else box.rect(x - bw / 2, y - bh / 2, bw, bh);
    const tx = Math.min(x + bw / 2 - px, Math.max(x - bw / 2 + px, X));
    const tip = new Path2D(`M${tx - px * 0.4} ${y + bh / 2 - 2}L${tx} ${y + bh / 2 + tail}L${tx + px * 0.4} ${y + bh / 2 - 2}z`);
    Object.assign(c, { fillStyle: bg, strokeStyle: NAVY, lineWidth: 4.4 * dpr, lineJoin: "round", textAlign: "center", textBaseline: "middle" });
    for (const p of [box, tip]) c.stroke(p);
    for (const p of [box, tip]) c.fill(p);
    c.fillStyle = NAVY;
    list.forEach((l, i) => c.fillText(l, x, y + (i - (list.length - 1) / 2) * px * 1.24 + px * 0.06));
    c.restore();
  }
  function worldText(at: (p: readonly [number, number]) => [number, number], D: number) {
    if (!art) return;
    const { c } = art;
    // おみせの 看板
    if (season === "newyear")
      STALLS.forEach((s, i) => {
        const [x, y] = at([s.x + 28, 34.5 - (w.calm ? 0 : hop(w.now - (poke[`cart${i}`] ?? -9), 3, 0.25))]);
        if (x < -40 * D || x > cv.width + 40 * D) return;
        font(10.5 * D);
        Object.assign(c, { textAlign: "center", textBaseline: "middle", fillStyle: ["#c22f27", "#c4558f", "#2f8f57"][i] });
        c.fillText(s.name, x, y);
      });
    for (const p of pops) {
      const a = (w.now - p.t) / p.d;
      const [x, y] = at([p.x, p.y - (w.calm ? 0 : 7 * (1 - (1 - a) ** 2))]);
      text(p.s, x, y, p.size * dpr * (w.calm ? 1 : 1 + 0.5 * Math.max(0, 1 - a / 0.12) - 0.4 * Math.max(0, a - 0.85) * 6), p.c);
    }
    if (bubble) {
      const a = w.now - bubble.t;
      const [mx, my, up] = midAt(w);
      const [x, y] = at(bubble.who ? [w.x + mx + 2, w.y + my - up - 35] : [bubble.x, bubble.y]);
      speech(bubble.s, x, y, w.calm ? 1 : Math.min(1, 0.6 + a * 4));
    } else if (!w.act && !w.coin && w.mid < 0 && w.t > 0.7) hint(at, D);
  }
  /** ここを さわってね（黄色い 矢じるし） */
  function hint(at: (p: readonly [number, number]) => [number, number], D: number) {
    if (!art) return;
    const { c } = art;
    const b = w.calm ? 0 : Math.abs(Math.sin(w.now * 4)) * 4;
    const mark = (x: number, y: number, turn: number) => {
      c.save();
      c.translate(x, y);
      c.rotate(turn);
      const k = Math.max(2.1 * dpr, D * 0.62);
      Object.assign(c, { strokeStyle: NAVY, lineWidth: k * 1.6, lineJoin: "round", fillStyle: "#f7d03a" });
      const p = new Path2D(`M${-2 * k} ${-7 * k}h${4 * k}v${4 * k}h${3 * k}L0 ${3 * k}L${-5 * k} ${-3 * k}h${3 * k}z`);
      c.stroke(p);
      c.fill(p);
      c.restore();
    };
    if (w.scene === "torii") mark(...at([w.x, w.y - 40 - b]), 0);
    else if (w.scene === "rope" && w.rope.n < 3 && !grab) {
      mark(...at([HALL - 14 - b, 62]), Math.PI / 2);
      mark(...at([HALL + 14 + b, 62]), -Math.PI / 2);
    } else if (w.scene === "hang") {
      const [hx, hy] = hookAt(Math.min(getRec().ema.length, RACK.max - 1));
      mark(...at([hx, hy - 4 - b]), 0);
    }
  }
  /** てみず：ひかる わと 名前 */
  function washText() {
    if (!art) return;
    const { c } = art;
    const [ox, oy] = [Math.round(W / 2) * S, H * S];
    const big = Math.max(15 * dpr, Math.min(22 * dpr, cv.width * 0.045));
    if (w.wash < 4 && !w.act) {
      const [x, y] = washSpot(w.wash);
      const k = w.calm ? 0.5 : (w.now * 0.9) % 1;
      const r = 17 * S;
      for (const [q, a] of [[1, 1], [1 + k * 0.45, 1 - k]] as const) {
        c.globalAlpha = a;
        for (const [col, lw] of [[NAVY, 7], ["#f7d03a", 4]] as const) {
          Object.assign(c, { strokeStyle: col, lineWidth: lw * dpr });
          c.beginPath();
          c.arc(ox + x * S, oy + y * S, r * q, 0, Math.PI * 2);
          c.stroke();
        }
      }
      c.globalAlpha = 1;
      speech(WASHES[w.wash], ox + x * S, oy + y * S - r - 2 * dpr, 1, "#fff6c9");
    }
    for (const p of pops) {
      const a = (w.now - p.t) / p.d;
      text(p.s, ox + p.x * S, oy + (p.y - (w.calm ? 0 : 7 * (1 - (1 - a) ** 2))) * S, Math.max(big, p.size * dpr), p.c);
    }
  }

  /* ── つぶ・ひとこと ── */

  const bit = (list: Part[], x: number, y: number, o: Partial<Part>) => void (list.length < 170 && list.push({ x, y, vx: 0, vy: 0, g: 0, t: w.now, d: 0.7, c: "#ffffff", s: 2, ...o }));
  /** ぱっと ちる */
  function burst(list: Part[], x: number, y: number, n: number, v: number, o: (k: number) => Partial<Part>) {
    if (w.calm) return;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rand();
      bit(list, x, y, { vx: Math.cos(a) * v * (0.5 + rand() * 0.7), vy: Math.sin(a) * v * (0.5 + rand() * 0.7), ...o(k) });
    }
  }
  const stars = (list: Part[], x: number, y: number, n: number, c?: string) => burst(list, x, y, n, 46, (k) => ({ k: "star", c: c ?? HEX[k % 8], d: 0.65, g: 30 }));
  const pop = (s: string, x: number, y: number, c = "#ffffff", size = 22, d = 0.9) => void pops.push({ s, x, y, c, size, d, t: w.now });
  function talk(s: string, x = 0, y = 0, d = 1.8) {
    bubble = { s, x, y, d, t: w.now, who: x ? undefined : "shiro" };
  }

  /* ── できごと ── */

  function happen(e: Ev) {
    if (e.k === "scene") return enter(e.s);
    if (e.k === "step") {
      // 夏の ふうりんは、とおった じゅんに ドレミ…と 鳴る
      if (season === "summer" && w.to === "coin") for (let k = 0; k < 8; k++) if (Math.abs(w.x + 6 - chimeAt(k)) < 7 && w.now - (poke[`chime${k}`] ?? -9) > 1) chime(k);
      if (!w.calm) for (const k of [-1, 1]) bit(parts, w.x + k * 3, w.y, { vx: k * 9 - 6, vy: -8, d: 0.35, c: season === "winter" ? "#ffffff" : "#cfc6b4", s: 1 });
      return snd.step(season === "winter", Math.floor(w.gone / 12) % 2);
    }
    if (e.k === "dash") return snd.ring("pop", 0.12, [4, 9], 0.06);
    if (e.k === "mid") {
      snd.ring("pluck", 0.2, [7, 4], 0.09);
      talk("おっと、\nまんなかは\nあけておこう", 0, 0, 1.7);
      return hooks.say("おっと、まんなかは あけておこう。");
    }
    if (e.k === "bow") {
      snd.bow();
      snd.ring("box", 0.24, [e.i < 0 ? 0 : [0, 4, 0, 0, 0, 12][e.i]], 0, 0.32);
      if (e.i >= 0) later(0.3, () => pop("ぺこり", w.x + 20, w.y - 30, "#ffffff", 20, 0.8));
      return;
    }
    if (e.k === "clap") {
      snd.clap(0.12);
      snd.ring("bell", 0.12, [e.i === 2 ? 7 : 12], 0, 0.16);
      return later(0.13, () => {
        pop("パン！", w.x + 22, w.y - 36, HEX[e.i === 2 ? 1 : 2], 30, 0.7);
        burst(parts, w.x + 14, w.y - 18, 9, 60, () => ({ c: "#fff1a0", d: 0.3, s: 1 }));
      });
    }
    if (e.k === "pour") return pour(e.i);
    if (e.k === "washed") {
      const [x, y] = e.i === 2 ? [-14, -20] : washSpot(e.i);
      stars(drops, x, y, 8, "#fff6c9");
      snd.ring("chip", 0.16, [[0, 4], [4, 7], [7, 11], [9, 12]][e.i].map((n) => n + 12), 0.08);
      pop(WASHED[e.i], x, y - 18, "#fff6c9", 18, 1.1);
      return hooks.say(`${WASHED[e.i]} ${ASK.wash[e.i + 1]}`);
    }
    if (e.k === "clean") {
      snd.ring("box", 0.2, [12, 16, 19, 24], 0.08, 0.1);
      for (const x of [-44, 44]) stars(drops, x, -72, 6);
      return;
    }
    if (e.k === "toss") return (snd.ring("pop", 0.16, [12]), snd.clink(0.05));
    if (e.k === "clink") {
      if (w.coin) burst(parts, w.coin.x, w.coin.y, 4, 26, () => ({ c: HEX[2], d: 0.3, s: 1 }));
      return snd.clink(0.09, 0, 0.94);
    }
    if (e.k === "roll") return snd.roll();
    if (e.k === "in") {
      snd.coin();
      snd.ring("box", 0.22, [12, 16, 19], 0.08, 0.35);
      stars(parts, HALL, 78, 9, HEX[2]);
      pop("チャリン！", HALL, 62, HEX[2], 27, 1.1);
      return hooks.say("おさいせん、はいったね！");
    }
    if (e.k === "back") {
      talk(w.tries < 2 ? "ころころ…" : "もう 1\u00a0かい！", 0, 0, 1.1);
      snd.ring("pluck", 0.18, [-3, 0], 0.1);
      return hooks.say(ASK.coin[Math.min(2, w.tries)]);
    }
    if (e.k === "gong") {
      snd.gong(e.n);
      const side = w.rope.v > 0 || w.rope.a > 0 ? 1 : -1;
      pop("ガラン！", HALL + side * 17, 50 - e.n * 2, HEX[(e.n * 3 + 1) % 8], 21 + e.n * 4, 0.9);
      burst(parts, HALL, 42, 5 + e.n * 2, 58, (k) => ({ k: "star", c: HEX[(k * 3 + e.n) % 8], d: 0.5 }));
      return e.n < 3 ? hooks.say(ASK.rope[e.n]) : undefined;
    }
    if (e.k === "rung") return (snd.ring("box", 0.2, [12, 19, 24], 0.09, 0.45), hooks.say("ガラン ガラン！ いい 音だね。"));
    if (e.k === "hush") return snd.ring("bell", 0.1, [7, 12, 16], 0.2);
    if (e.k === "wish") {
      snd.ring("box", 0.22, [0, 4, 7, 12].map((n) => n + SCALE[w.color]), 0.09);
      return stars(parts, w.x, w.y - 44, 8, HEX[w.color]);
    }
    if (e.k === "oops") {
      const s = OOPS[e.want][e.n % 3];
      if (e.want === "bow") {
        snd.clap(0.05);
        snd.ring("pluck", 0.18, [2, -1], 0.14, 0.4);
        if (e.n % 3 === 1) later(0.5, snd.meow);
      } else {
        snd.bow();
        snd.bonk();
      }
      later(e.want === "bow" ? 0.3 : 0.45, () => talk(s, 0, 0, 1.5));
      return hooks.say(s.replaceAll("\n", " "));
    }
    if (e.k === "hang") return snd.ring("swish", 0.14, [4]);
    if (e.k === "hung") hung();
  }
  const due: { at: number; f: () => void }[] = [];
  const later = (sec: number, f: () => void) => void due.push({ at: w.now + sec, f });
  /** 水を かける 音・しぶき */
  function pour(i: number) {
    const [from, to] = [[0.32, 1.15], [0.32, 1.15], [0.4, 0.9], [0.4, 1.35]][i];
    snd.pour(from, to);
    if (i === 2) {
      snd.gargle(1.25);
      later(1.25, () => pop("くちゅくちゅ", 26, -44, "#bfe9fb", 19, 0.85));
    }
  }
  function splash() {
    // 手や えに あたって はねる 水
    const p = w.act?.k === "pour" ? w.act.t / w.act.d : -1;
    if (w.calm || p < 0.26 || p > (w.wash === 2 ? 0.36 : 0.78)) return;
    const [x, y] = w.wash === 3 ? [50, -10] : w.wash === 2 ? [-45, -40] : washSpot(w.wash);
    bit(drops, x + rand() * 14 - 7, y - 2, { vx: rand() * 70 - 35, vy: -30 - rand() * 40, g: 260, d: 0.5, c: rand() < 0.3 ? "#ffffff" : "#8fd6f7", s: 2 });
    if (w.wash !== 2) bit(drops, x + rand() * 8 - 4, y + 8, { vy: 60, g: 300, d: 0.34, c: "#8fd6f7", s: 2 });
  }
  function enter(s: Scene) {
    bubble = null;
    if (s !== "walk") pops.length = 0;
    if (s === "walk" && w.to === "wash") hooks.say(ASK.toWash);
    else if (s === "walk" && w.to === "coin") hooks.say(ASK.toCoin[season]);
    else if (s === "walk" && w.to === "hang") {
      snd.ring("box", 0.2, [12, 16, 19, 24], 0.07);
      hooks.say(ASK.toHang);
    } else if (s === "wash") hooks.say(ASK.wash[0]);
    else if (s === "coin") hooks.say(ASK.coin[0]);
    else if (s === "rope") hooks.say(ASK.rope[0]);
    else if (s === "pray") hooks.say(w.pray ? ASK.pray[5] : `${ASK.toPray} ${ASK.pray[0]}`);
    else if (s === "wish") hooks.say(ASK.wish);
    else if (s === "hang") hooks.say(ASK.hang);
    else if (s === "end") finale();
  }
  /** えまが かかった：記録は すぐ、ごほうびは 0.8 秒あと */
  function hung() {
    const rec = getRec();
    const i = Math.min(rec.ema.length, RACK.max - 1);
    const all = [...new Set([...rec.hung, w.color])].sort((a, b) => a - b);
    const paid = [...rec.paid];
    if (!paid.includes("first")) paid.push("first");
    if (all.length === 8 && !paid.includes("all8")) paid.push("all8");
    owe.coins += paid.length - rec.paid.length;
    owe.track = true;
    if (!getSaved().found.hatsumode) owe.unlock = true;
    hooks.ui({ got: { coins: paid.length - rec.paid.length, all: paid.includes("all8") && !rec.paid.includes("all8") } });
    saveRec({ v: 1, n: rec.n + 1, ema: [...rec.ema, { d: todayKey(), c: w.color }].slice(-RACK.max), hung: all, paid });
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
    const [x, y] = hookAt(i);
    poke.ema = w.now;
    snd.knock();
    snd.knock(0.11);
    snd.ring("box", 0.26, [SCALE[w.color], SCALE[w.color] + 12], 0.06, 0.05);
    stars(parts, x, y + 6, 9, HEX[w.color]);
    pop("コトン", x, y - 5, HEX[w.color], 20, 0.8);
  }
  function finale() {
    snd.ring("box", 0.26, SCALE, 0.09, 0.05);
    snd.ring("bell", 0.2, [12, 16, 19, 24], 0.05, 0.85);
    hooks.say(`${todayKey().slice(5, 7) === "01" ? CHEERS[0] : CHEERS[1]}。 ${ASK.end}`);
    const [x, y] = hookAt(Math.max(0, getRec().ema.length - 1));
    later(0.9, () => talk(twoLines(WISHES[w.color]), x, y - 1, 3.6));
    if (!w.calm) for (let k = 0; k < 130; k++) later(k * 0.02, () => bit(parts, RACK.x - 7 + (rand() - 0.5) * W, VH - H - 4 - rand() * 12, { vx: rand() * 14 - 7, vy: 28 + rand() * 26, d: 4.2, c: HEX[k % 8], s: k % 3 ? 4 : 3, k: "sway" }));
  }
  /** ごほうびを わたす */
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.unlock) unlock("hatsumode");
    if (owe.track) track("hatsumode");
    if (owe.coins) addCoins(owe.coins);
    owe.track = owe.unlock = false;
    owe.coins = 0;
  }

  /* ── さわる ── */

  function chime(k: number) {
    poke[`chime${k}`] = w.now;
    snd.ring("bell", 0.2, [SCALE[k] + 12]);
    bit(parts, chimeAt(k), 50, { vy: -14, d: 0.8, c: HEX[k], k: "star" });
  }
  /** 絵の 中の 小さな もの。さわったら true */
  function toy(x: number, y: number): boolean {
    const hit = (key: string, s?: string, sx = x, sy = y) => {
      poke[key] = w.now;
      linger(w, 1.5);
      if (s) talk(s, sx, sy, 1.5);
      return true;
    };
    const i = KIDS.findIndex((k) => (season === "newyear" || k.all) && Math.abs(x - k.x) < 11 && y > k.y - 26 && y < k.y + 3);
    if (i >= 0) {
      const { c } = KIDS[i];
      const words = HELLO[season === "newyear" ? "newyear" : "other"];
      snd.ring("chip", 0.17, [SCALE[c] + 12, SCALE[c] + 19], 0.09);
      burst(parts, KIDS[i].x, KIDS[i].y - 24, 6, 34, () => ({ c: HEX[c], d: 0.5, s: 2 }));
      return hit(`kid${i}`, words[(i + Math.floor(w.now)) % words.length], KIDS[i].x, KIDS[i].y - 27);
    }
    if (Math.abs(x - CATAT[0]) < 14 && y > 32 && y < 52) return (snd.meow(), hit("cat", "にゃ？", CATAT[0] - 6, 36));
    const b = PERCH.findIndex(([px, py], k) => Math.abs(x - px) < 11 && Math.abs(y - py + 3) < 11 && w.now - (poke[`bird${k}`] ?? -9) > 3);
    if (b >= 0) return (snd.tweet(), hit(`bird${b}`, "チュン！", PERCH[b][0], PERCH[b][1] - 8));
    if (season === "newyear") {
      const j = STALLS.findIndex((s) => x > s.x && x < s.x + 56 && y > 24 && y < 93);
      if (j >= 0) {
        const s = STALLS[j];
        snd.ring("pop", 0.16, [0, 4, 7].map((n) => n + j * 3), 0.08);
        burst(parts, s.x + 28, 60, 8, 46, (k) => ({ c: [["#d98f3f", "#ffffff"], ["#f9c3d9", "#bfe6f7"], ["#f4a6bf", "#8fcf8f"]][j][k % 2], d: 0.6, g: 80, s: 3 }));
        return hit(`cart${j}`, s.say[Math.floor(w.now * 3) % 3], s.x + 28, 48);
      }
    }
    if (season === "summer" && y > 44 && y < 82) {
      const k = Math.round((x - chimeAt(0)) / 19);
      if (k >= 0 && k < 8) return (chime(k), linger(w, 0.5), true);
    }
    if (season === "winter" && Math.abs(x - MAN[0]) < 14 && y > 48 && y < 94) {
      man = (man + 1) % 8;
      snd.ring("bell", 0.2, [SCALE[man] + 12, SCALE[man] + 16], 0.08);
      burst(parts, MAN[0], 60, 8, 40, () => ({ c: "#ffffff", d: 0.5, g: 60 }));
      return hit("man");
    }
    const t = TREES.find(([tx, size]) => Math.hypot(x - tx, y - 92 + size * 0.62) < size * 0.42);
    if (!t) return false;
    const col = { newyear: ["#5fae72", "#8ccd8c"], winter: ["#ffffff", "#e3ecf7"], spring: ["#f9c6d8", "#f3a6c3"], summer: ["#8ccd8c", "#4c9a6a"], autumn: ["#e2583c", "#f0c638", "#ef9a33"] }[season];
    if (!w.calm) for (let k = 0; k < 12; k++) bit(parts, t[0] + (rand() - 0.5) * t[1] * 0.8, 92 - t[1] * (0.4 + rand() * 0.4), { vy: 16 + rand() * 16, d: 1.7, c: col[k % col.length], s: 3, k: "sway" });
    snd.ring("swish", 0.12, [7]);
    linger(w, 0.8);
    return true;
  }
  /** 画面の 場所 → 絵の 場所 */
  function spot(px: number, py: number): [number, number] {
    const [D, sx, sy, left] = lens();
    return [(px * dpr) / D + sx + left, (py * dpr) / D + sy - (H - VH)];
  }
  const onShiro = (x: number, y: number) => Math.abs(x - w.x) < 12 && y > w.y - 42 && y < w.y + 6;
  /** 絵を おした（指を はなした とき） */
  function tap(px: number, py: number) {
    if (w.scene === "wash" || w.scene === "rope") return;
    const [x, y] = spot(px, py);
    if (w.scene === "coin") return go("main");
    if (w.scene === "hang" || w.scene === "end") {
      const i = getRec().ema.findIndex((_, k) => Math.abs(x - hookAt(k)[0]) < 7.5 && y > hookAt(k)[1] - 2 && y < hookAt(k)[1] + 14);
      if (i >= 0) {
        const e = getRec().ema[i];
        snd.ring("box", 0.24, [SCALE[e.c]]);
        return talk(`${dateOf(e.d)}\n${twoLines(WISHES[e.c])}`, hookAt(i)[0], hookAt(i)[1] - 2, 2.4);
      }
    }
    if (w.scene === "hang" && Math.abs(x - RACK.x) < 72 && y > 10 && y < 94) return go("main");
    if (toy(x, y)) return;
    if (onShiro(x, y) && w.scene !== "end" && w.scene !== "wish") return go(right(w) ?? "main");
    const onMid = x > 118 ? y > STRIP.top - 4 && y < STRIP.bottom + 5 : Math.abs(x - TORII.x) < 11 && y > 98;
    if (onMid && middle(w)) return;
    if (w.scene === "pray" && Math.abs(x - HALL) < 30 && y > 30) return go(right(w) ?? "main");
    burst(parts, x, y, 4, 20, () => ({ c: "#fff6c9", d: 0.3, s: 1 }));
  }
  /** ひしゃくを はこぶ。ひかる ところに 入ったら、水を かける */
  function carry(px: number, py: number) {
    const [x, y] = [(px * dpr) / S - Math.round(W / 2), (py * dpr) / S - H];
    const [tx, ty] = washSpot(w.wash);
    const hit = w.wash < 4 && !w.act && Math.hypot(x - tx, y - ty) < Math.max(18, (26 * dpr) / S);
    drag = hit ? null : [x, y];
    if (hit) go("main");
  }
  function go(b: Btn) {
    lively = clock() + 25_000;
    pressedAt = w.now;
    if (w.scene === "end") return w.t > 0.8 ? restart() : undefined;
    if (w.scene === "torii") hooks.show();
    pressWorld(w, b);
  }
  function restart() {
    payOut();
    pressedAt = 0;
    w = newWorld(nextColor(getRec()), calm());
    for (const k of Object.keys(poke)) delete poke[k];
    parts.length = drops.length = pops.length = due.length = 0;
    [bubble, drag, grab] = [null, null, null];
    [day, iris, veil] = [0, 0, w.calm ? 0 : 1];
    Object.assign(cam, { x: TORII.x, y: VH / 2, z: 1 });
    hooks.ui({ got: null });
    hooks.say(ASK.torii);
  }

  /* ── 時間 ── */

  function tick(dt: number) {
    for (let left = dt; left > 1e-6; left -= 1 / 120) step(w, Math.min(left, 1 / 120));
    for (let j = 0; j < w.ev.length; j++) happen(w.ev[j]);
    w.ev.length = 0;
    for (let j = 0; j < due.length; j++) if (w.now >= due[j].at) due.splice(j--, 1)[0].f();
    if (auto) {
      const b = right(w);
      if (b && w.t > 0.5) pressWorld(w, b);
    }
    splash();
    for (const list of [parts, drops, pops]) for (let j = list.length - 1; j >= 0; j--) if (w.now - list[j].t > list[j].d) list.splice(j, 1);
    if (bubble && w.now - bubble.t > bubble.d) bubble = null;
    // すずめは しろが 近づくと とんで いく
    if (w.scene === "walk" && w.to === "coin" && Math.abs(w.x - PERCH[1][0]) < 26 && w.now - (poke.bird1 ?? -99) > 60) {
      snd.tweet();
      poke.bird1 = w.now;
    }
    const [gx, gy, gz] = goal();
    const k = w.calm ? 1 : 1 - Math.exp(-dt * (w.dash ? 7 : 4));
    cam.x += (gx - cam.x) * k;
    cam.y += (gy - cam.y) * k;
    cam.z += (gz - cam.z) * k;
    if (Math.abs(cam.x - gx) < 0.3) cam.x = gx;
    if (Math.abs(cam.z - gz) < 0.01) cam.z = gz;
    const noon = [0, 0.18, 0.36, 0.5, 0.6, 0.72, 0.86, 1][stopOf(w.scene, w.to)];
    day += (noon - day) * (w.calm ? 1 : 1 - Math.exp(-dt * 1.2));
    const open = w.scene === "wash" ? 1 : 0;
    iris = w.calm ? open : clamp01(iris + (open ? dt / 0.4 : -dt / 0.4));
    veil = Math.max(0, veil - dt / 0.5);
    tell();
  }
  /** 画面の 字に つたえる（かわった ときだけ） */
  function tell() {
    const wait = !w.act && !w.coin && w.scene !== "walk" && w.now - pressedAt > 5 && w.t > 4;
    const p: Partial<Ui> = { s: w.scene, to: w.to, wash: w.wash, tries: w.tries, gong: w.rope.n, pray: w.pray, color: w.color, act: w.act?.k ?? "", nudge: wait ? (w.scene === "pray" && RITE[w.pray] === "clap" ? "clap" : "main") : null };
    const key = Object.values(p).join();
    if (key === sent) return;
    sent = key;
    hooks.ui(p);
  }
  const moving = () => !!w.act || !!w.coin || !!grab || w.scene === "walk" || w.mid >= 0 || iris % 1 > 0 || veil > 0 || parts.length > 0 || drops.length > 0 || pops.length > 0 || due.length > 0 || !!bubble || cam.x !== goal()[0];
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
    frame++;
    tick(dt);
    draw();
    if ((moving() || clock() < lively) && !raf) raf = window.requestAnimationFrame(loop);
  }
  function hold() {
    window.cancelAnimationFrame(raf);
    raf = 0;
    snd.stop();
    [drag, grab] = [null, null];
    pull(w, null);
  }
  /** 白紙の 演出の あいだは 止める。おわったら つづき */
  function pause() {
    hold();
    held = true;
    window.clearInterval(watchT);
    watchT = window.setInterval(() => {
      if (document.querySelector(".hs-open")) return;
      window.clearInterval(watchT);
      held = false;
      kick();
    }, 600);
  }
  function near() {
    if (art || gone) return;
    const c = cv.getContext("2d");
    const [lo, lo2] = [0, 1].map(() => document.createElement("canvas").getContext("2d"));
    if (!c || !lo || !lo2) return;
    art = { c, lo, lo2, bk: bakeWorld(season), back: null, font: getComputedStyle(cv).fontFamily || "sans-serif" };
    layout();
    ro?.observe(cv);
    document.fonts?.load(`16px ${art.font}`, CHARS).then(() => draw(), () => {});
    tell();
    kick();
  }
  const awake = () => {
    near();
    lively = clock() + 25_000;
    kick();
  };
  const onVis = () => {
    if (!document.hidden) return kick();
    hold();
    // スマホは タブを かえた まま 閉じられる ことが あるので、ごほうびは ここで わたしておく
    payOut();
  };
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", payOut);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    pause,
    /** 大きな ボタン・［パン！］ */
    press(b: Btn) {
      awake();
      go(b);
    },
    /** さいしょの とりいから */
    again() {
      restart();
      awake();
      tell();
      draw();
      hooks.show();
    },
    choose(c: number) {
      awake();
      if (w.scene !== "wish" || w.act) return;
      w.color = c;
      snd.ring("box", 0.28, [SCALE[c]]);
      tell();
    },
    tap(x: number, y: number) {
      awake();
      tap(x, y);
    },
    /** ふれた とたんに つかむ（てみずの ひしゃく・すずの つな）。つかんだら true */
    grab(px: number, py: number) {
      if (w.scene !== "rope" && (w.scene !== "wash" || iris < 0.6)) return false;
      awake();
      if (w.scene === "rope") {
        grab = { x: px, a: w.rope.a, moved: false };
        return true;
      }
      snd.drop();
      carry(px, py);
      if (drag) burst(drops, drag[0], drag[1], 5, 40, () => ({ c: "#8fd6f7", d: 0.4, g: 160 }));
      return true;
    },
    move(px: number, py: number) {
      lively = clock() + 25_000;
      if (!grab) return void (w.scene === "wash" && carry(px, py));
      if (Math.abs(px - grab.x) > 6) grab.moved = true;
      if (grab.moved) pull(w, grab.a + (((px - grab.x) * dpr) / (lens()[0] * ROPE.len)) * 1.2);
    },
    release() {
      if (grab && !grab.moved) go("main");
      if (grab) pull(w, null);
      [drag, grab] = [null, null];
      kick();
    },
    visible(v: boolean) {
      seen = v;
      if (!v) return hold();
      lively = Math.max(lively, clock() + 12_000);
      kick();
    },
    setSeason(s: Season) {
      if (s === season) return;
      season = s;
      if (!art) return;
      art.bk = bakeWorld(s);
      art.back = null;
      draw();
    },
    destroy() {
      hold();
      payOut();
      gone = true;
      art = null;
      window.clearInterval(watchT);
      ro?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", payOut);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          state: () => ({ scene: w.scene, to: w.to, t: w.t, x: w.x, y: w.y, wash: w.wash, tries: w.tries, gong: w.rope.n, pray: w.pray, color: w.color, act: w.act?.k ?? null, coin: !!w.coin, mid: w.mid, season, S, W, H, cam: { ...cam }, day, iris, cost, frame, raf: raf > 0, seen, held, ready: !!art, owe: { ...owe }, rec: getRec(), parts: parts.length, aim: right(w) }),
          press: () => (awake(), go("main"), w.scene),
          clap: () => (awake(), go("clap"), w.scene),
          auto: (v = true) => ((auto = v), awake(), auto),
          step(sec: number) {
            for (let k = 0; k < sec * 60; k++) tick(1 / 60);
            draw();
            return w.scene;
          },
          /** その 場面まで ひとりで すすめる（n は てみず・おまいりの 何番め） */
          goto(s: Scene, n = 0) {
            near();
            const there = () => w.scene === s && !w.act && (s !== "wash" || w.wash >= n) && (s !== "pray" || w.pray >= n);
            for (let k = 0; k < 9000 && !there(); k++) {
              const b = right(w);
              if (b && w.t > 0.2) pressWorld(w, b);
              tick(1 / 60);
            }
            for (let k = 0; k < 60; k++) tick(1 / 60);
            lively = clock() + 25_000;
            draw();
            kick();
            return w.scene;
          },
          season: (s: Season) => ((season = s), art && ((art.bk = bakeWorld(s)), (art.back = null)), draw(), season),
          color: (c: number) => ((w.color = c), tell(), c),
          /** 絵の 場所 → 画面の 場所（CSS の px） */
          at: (x: number, y: number) => (([D, sx, sy, left]) => [((x - left - sx) * D) / dpr, ((y + H - VH - sy) * D) / dpr])(lens()),
          washAt: (i: number) => [((washSpot(i)[0] + Math.round(W / 2)) * S) / dpr, ((washSpot(i)[1] + H) * S) / dpr],
          /** 1 まい 描く 時間（ミリ秒） */
          bench: (k: number) => ((t1) => (Array.from({ length: k }, draw), (clock() - t1) / k))(clock()),
        }
      : null,
  };
}

/** 小さな 絵（1 マス＝1 ドットの canvas。c は えまの 色）。おじぎ・パンは 小さな しろ（26 × 24） */
function Dots({ art, c }: { art: readonly string[] | ((k: C2) => void); c?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const isPose = typeof art === "function";
  useEffect(() => {
    const k = ref.current?.getContext("2d");
    if (!k) return;
    k.clearRect(0, 0, 99, 99);
    if (typeof art === "function") art(k);
    else rows(k, art, 0, 0, c);
  }, [art, c]);
  return <canvas ref={ref} className={isPose ? "is-pose" : undefined} width={isPose ? 26 : art[0].length} height={isPose ? 24 : art.length} aria-hidden="true" />;
}
/** いま する こと */
function askOf(u: Ui, season: Season): string {
  if (u.s === "walk") return u.to === "wash" ? ASK.toWash : u.to === "coin" ? ASK.toCoin[season] : u.to === "rope" ? ASK.toRope : u.to === "pray" ? ASK.toPray : ASK.toHang;
  if (u.s === "wash") return ASK.wash[u.wash];
  if (u.s === "coin") return u.act === "in" ? ASK.toRope : ASK.coin[Math.min(2, u.tries)];
  if (u.s === "rope") return ASK.rope[u.gong];
  return u.s === "pray" ? ASK.pray[u.pray] : ASK[u.s];
}

export function SecretHatsumode() {
  const rec = useRec();
  const day = useDay();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** 指で つかんで いる（その あとの click は 数えない）・［パン！］を キーで おした */
  const held = useRef(false);
  const kb = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((x) => (x === t ? `${t} ` : t)),
      show: () => {
        // 箱が ぜんぶ 見えて いなければ、上を そろえる（上の 帯・下の タブと 右下の［メニュー］の ぶんも。横向きの スマホでは 上の 帯は ついて こない）
        const r = boxRef.current?.getBoundingClientRect();
        if (!r) return;
        const flat = window.matchMedia("(orientation: landscape) and (max-height: 500px)").matches;
        const wide = window.innerWidth >= 1024;
        const [lo, hi] = [flat ? 6 : wide ? 76 : 64, window.innerHeight - (wide ? 8 : flat ? 50 : 65)];
        const by = r.top < lo || r.bottom > hi ? r.top - lo - Math.max(0, Math.min(8, hi - lo - r.height)) : 0;
        if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: calm() ? "auto" : "smooth" });
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.pause()));
    const see = (f: (e: IntersectionObserverEntry, io: IntersectionObserver) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1], io), o);
      io.observe(cv);
      return io;
    };
    const eyes = [
      // 章が 近づいたら（手が あいた ときに）絵を 作る・絵が かくれたら 止める
      see((e, io) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        if (typeof requestIdleCallback === "function") requestIdleCallback(g.near, { timeout: 400 });
        else setTimeout(g.near, 60);
      }, { rootMargin: "600px 0px" }),
      see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] }),
    ];
    if (typeof IntersectionObserver === "undefined") g.visible(true);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuHatsumode = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuHatsumode;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  const season = seasonOf(day || "2026-12-27");
  useEffect(() => {
    if (day) gameRef.current?.setSeason(season);
  }, [day, season]);

  const end = ui.s === "end";
  const praying = ui.s === "pray" || ui.s === "wish";
  // ［パン！］が なくなった とき、キーの 人は 大きな ボタンへ
  useEffect(() => {
    if (ui.s === "pray" || !kb.current) return;
    kb.current = false;
    goRef.current?.focus({ preventScroll: true });
  }, [ui.s]);

  const press = (b: Btn, e: ReactMouseEvent) => {
    primeAudio();
    kb.current = b === "clap" && e.detail === 0;
    gameRef.current?.press(b);
  };
  /** キーを おしっぱなしに しても、1 回だけ */
  const once = (e: ReactKeyboardEvent) => void (e.repeat && (e.key === "Enter" || e.key === " ") && e.preventDefault());

  /* 絵：てみずと すずは 指で 引ける。ほかは はなした ときに（上で ページを うごかせる ように） */
  const at = (e: ReactMouseEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    held.current = false;
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    held.current = !!gameRef.current?.grab(...at(e));
    if (!held.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* もう はなれて いる 指 */
    }
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => void (held.current && e.isPrimary && e.buttons !== 0 && gameRef.current?.move(...at(e)));
  const up = (e: ReactPointerEvent) => {
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    if (held.current && e.isPrimary) gameRef.current?.release();
  };
  const click = (e: ReactMouseEvent) => {
    if (held.current) return void (held.current = false);
    primeAudio();
    gameRef.current?.tap(...at(e));
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const stop = stopOf(ui.s, ui.to);
  const cheer = day.slice(5, 7) === "01" ? CHEERS[0] : CHEERS[1];
  const last = rec.ema[rec.ema.length - 1];
  const rest = 8 - rec.hung.length;

  return (
    <section className="hm-sec hs-hm" aria-labelledby="hs-hm-h">
      <div className="hm-wrap">
        <h2 id="hs-hm-h" className="hm-h2 px-title">
          しろと<wbr />はつもうで
        </h2>
        <p className="hm-lead">
          <span className="keep">{"とりいを くぐって、"}</span>
          <span className="keep">{"しろと おまいりしよう。"}</span>
        </p>

        <div className="hs-hm-game">
          <div ref={boxRef} className="hs-hm-box">
            <div className="hs-hm-top">
              <ol className="hs-hm-map" aria-label="おまいりの 場面" hidden={praying}>
                {STOPS.map((name, i) => (
                  <li key={name} className={i < stop ? "is-done" : i === stop ? "is-now" : undefined} aria-current={i === stop ? "step" : undefined}>
                    <Dots art={ICONS[i]} />
                    <span className="sr-only">{name}</span>
                  </li>
                ))}
              </ol>
              {praying && (
                <ol className="hs-hm-rite" aria-label="おまいりの じゅんばん">
                  {RITES.map((name, i) => (
                    <li key={i} className={`is-${RITE[i]}${i < ui.pray ? " is-done" : i === ui.pray ? " is-now" : ""}`} aria-current={i === ui.pray ? "step" : undefined}>
                      <Dots art={RITE[i] === "wish" ? ICONS[5] : POSE[RITE[i] === "clap" ? "clap" : "bow"]} />
                      {name}
                    </li>
                  ))}
                </ol>
              )}
              <p className="hs-hm-ask">
                <span>{askOf(ui, season)}</span>
              </p>
            </div>

            <div className={`hs-hm-stage${ui.s === "wash" || ui.s === "rope" ? " is-hold" : ""}`} role="group" aria-label="参道の 絵" onContextMenu={noMenu}>
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`しろの はつもうで。いまは ${end ? "おわり" : STOPS[stop]}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} />
              {ui.s === "wish" && ui.act !== "wish" && (
                <div className="hs-hm-pick" style={{ "--c": HEX[ui.color] } as CSSProperties}>
                  <div role="radiogroup" aria-label="えまの ねがいごと">
                    {WISHES.map((t, i) => (
                      <label key={t} className={`${i === ui.color ? "is-on" : ""}${rec.hung.includes(i) ? " is-hung" : ""}`}>
                        <input type="radio" name="hs-hm-wish" checked={i === ui.color} aria-label={`${COLORS[i]}：${t}${rec.hung.includes(i) ? "（かけた ことが あるよ）" : ""}`} onChange={() => (primeAudio(), gameRef.current?.choose(i))} />
                        <Dots art={EMA} c={HEX[i]} />
                        <span aria-hidden="true">{SHORT[i]}</span>
                      </label>
                    ))}
                  </div>
                  <p className="hs-hm-wish">
                    <span>{WISHES[ui.color]}</span>
                  </p>
                </div>
              )}
              {end && (
                <div className="hs-hm-fin">
                  <p className="hs-hm-cheer" role="img" aria-label={cheer}>
                    {cheer.split(" ").map((word, j, all) => (
                      <span key={word}>
                        {[...word].map((ch, k) => {
                          const n = all.slice(0, j).join("").length + k;
                          return (
                            <i key={k} className={[0, 5, 6].includes(n % 8) ? "is-dark" : undefined} style={{ "--c": HEX[n % 8], "--d": `${0.1 + n * 0.07}s` } as CSSProperties}>
                              {ch}
                            </i>
                          );
                        })}
                      </span>
                    ))}
                  </p>
                  {ui.got && ui.got.coins > 0 && (
                    <p className="hs-hm-tags">
                      <span>{ui.got.all ? "8\u00a0色 ぜんぶ かけた！" : "はじめての おまいり！"}</span>
                      <span>{`コイン +${ui.got.coins}`}</span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="hs-hm-bar" onKeyDown={once}>
              <button ref={goRef} type="button" className={`hs-hm-go${ui.s === "walk" ? " is-soft" : ""}${ui.nudge === "main" ? " is-nudge" : ""}`} onClick={(e) => press("main", e)} onContextMenu={noMenu}>
                {ui.s === "pray" && <Dots art={POSE.bow} />}
                {ui.s === "wash" ? DO.wash[ui.wash] : DO[ui.s]}
              </button>
              {ui.s === "pray" ? (
                <button type="button" className={`hs-hm-go is-clap${ui.nudge === "clap" ? " is-nudge" : ""}`} onClick={(e) => press("clap", e)} onContextMenu={noMenu}>
                  <Dots art={POSE.clap} />
                  パン！
                </button>
              ) : end ? (
                <button type="button" className="hs-hm-go is-soft" onClick={() => goTo("hs-mk-h")}>
                  みくじを ひく
                </button>
              ) : (
                <p className="hs-hm-tip" aria-hidden="true">
                  <span className="keep">{ui.s === "wash" ? "ひかる ところを" : ui.s === "rope" ? "つなを もって" : ui.s === "wish" ? "えまを" : "絵も"}</span>{" "}
                  <span className="keep">{ui.s === "wash" ? "さわっても いいよ" : ui.s === "rope" ? "ゆらしても いいよ" : ui.s === "wish" ? "さわって えらぼう" : "さわれるよ"}</span>
                </p>
              )}
            </div>
          </div>

          <div className="hs-hm-side">
            <div className="hs-hm-rec" role="group" aria-label="えまかけの 記録（この 端末だけ）">
              <p className="hs-hm-rec-t">えまかけ</p>
              <ul>
                {COLORS.map((name, i) => {
                  const e = rec.ema.filter((x) => x.c === i).pop();
                  const hung = rec.hung.includes(i);
                  return (
                    <li key={name} className={hung ? "is-on" : undefined}>
                      <Dots art={EMA} c={HEX[i]} />
                      <span aria-label={`${name} ${e ? dateOf(e.d) : hung ? "かけた ことが あるよ" : "これから"}`} role="img">
                        {e ? `${Number(e.d.slice(5, 7))}/${Number(e.d.slice(8))}` : hung ? "✓" : "・"}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="hs-hm-rec-n">
                <span className="keep">{rec.n ? `おまいり ${nb(rec.n, "回")}` : "かけた えまは、"}</span>
                {last && "・"}
                <span className="keep">{!last ? "ここに のこるよ" : rest ? `あと ${nb(rest, "色")}で ぜんぶ` : `${nb(8, "色")} ぜんぶ かけたよ！`}</span>
              </p>
            </div>
            <div className="hs-hm-btns">
              <SoundSwitch />
              <button type="button" className="hm-btn" onClick={() => (primeAudio(), gameRef.current?.again())}>
                とりいから はじめる
              </button>
            </div>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
