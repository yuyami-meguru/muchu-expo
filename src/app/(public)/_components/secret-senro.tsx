"use client";

/*
 * 白紙せんろ（ひみつのホーム）。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * 白い紙に えんぴつで かいた せんろの マスを おして まわし、しろの 紙の でんしゃを スタートの えきから ゴールの えきまで はしらせる。
 * 決まり・ステージ・とく道具は secret-senro-data.ts（24 ステージ＝3 つの まとまり × 8 と、日づけから作る「きょうの せんろ」）
 * - マスを おすと 時計まわりに 90 度（キーボード：矢印で えらんで Enter か スペース）。ピンの マス・じゅうじ・木などは まわらない（ぷるっと ゆれる）。
 *   スタートの えきから つながった せんろは インクの 色に。ゴールまで つながると、ゴールの はたが 8 色になり［しゅっぱつ！］が はずむ
 * - ［しゅっぱつ！］：でんしゃが はしる。おきゃくさん（色の 丸）の マスを とおると その色の 音（ド〜高いド）が鳴り、車両が その色に（同じ白から、それぞれの色へ）。
 *   とぎれていたら そこで「あれれ？」と とまって スタートへ もどる。のせわすれが あっても もどる（まわした回数は そのまま）
 * - ［ヒント］：いまから いちばん 近い クリアの みちで、ちがう向きの マスを 1 つ なおす（1 ステージ 3 回。まわした回数に 入る・ほしは 2 つまで）
 * - クリア：まわした回数・めやす（いちばん すくない回数）・ほし（ヒントなしで めやす＋ゆとり 以内なら ★★★）・［つぎへ］［もういちど］
 * - ほうび：記録と コインは とうちゃくの とき（そのステージ はじめての ★★★ で addCoins(1)＝ぜんぶで 24 まで・きょうの せんろは その日 はじめての クリアで +2）。
 *   けっかの札が 出て 0.8 秒後（それより早く ほかへ・離れるなら、そのとき）に きょうのおねがい track("senro")、さいごの 3-8 なら ひみつ unlock("senro")
 * - 記録は その端末だけ（localStorage の muchu-senro。{ v: 1, stars: { id: 1〜3 }, moves: { id: いちばん すくない まわした回数 }, day: きょうの せんろを
 *   クリアした日, dayStars: その日の ほし, coinDay: きょうの せんろの コインを わたした日, coinN: ★★★ の コインの 数, last: さいごに ひらいた ステージ }）。
 *   読めない・書けないブラウザでも 遊べる。とちゅうの ならびは、この画面の あいだ ステージごとに のこる
 * - コマを回すのは、でんしゃが はしる あいだと 紙ふぶきの あいだだけ。ほかのタブ・章から 遠く はなれたら とまる（もどると つづき）。
 *   白紙の演出が はじまったら とまり、つぎに 画面を 押す・キー・ホイールで つづき
 * - はじめは 箱だけ（マスと 絵は、章が 近づいてから）
 * - 確かめる用（手元の画面だけ）：window.__muchuSenro（peek・open・tap・solve・go・hint・xy・near・bench）
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { NoteKind } from "./opening/types";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import { useDay } from "./secret-day";
import { armsOf, canSpin, dailyOf, DX, DY, flow, GROUPS, hintOf, LAST_ID, midOf, nameOf, pointOn, route, slackOf, solve, stageOf, STAGE_IDS, starsOf, trackOf, type Seg, type Stage, type Trip } from "./secret-senro-data";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-senro.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));

const NAVY = "#1f2547";
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLOR = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;
const SOL = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;
const SIDE = ["上", "右", "下", "左"] as const;
const KIND = { I: "まっすぐ", L: "カーブ", T: "Tじ", X: "じゅうじ", "#": "" } as const;
const DECO = ["木", "いわ", "いけ", "はな", "いえ"] as const;
const DAILY = "d";
const ORDER = [...STAGE_IDS, DAILY];
/** ヒントの回数・はしる はやさ（マス／秒）・もどる はやさ */
const [HINTS, SPEED, BACK] = [3, 3.1, 7];
/** ミリ秒：あれれの あいだ・けっかの札まで・おねがいまで・札の ボタンを 押せるまで */
const T = { oops: 1300, show: 650, pay: 800, arm: 500 };
/** スタートの えきの 外へ のばす 線（車両は 紙の 外から 来る） */
const LEAD = 6;

/* ───── その端末だけの記録（localStorage の muchu-senro） ───── */

const KEY = "muchu-senro";
type Rec = { v: 1; stars: Record<string, number>; moves: Record<string, number>; day: string; dayStars: number; coinDay: string; coinN: number; last: string };
const NO_REC: Rec = { v: 1, stars: {}, moves: {}, day: "", dayStars: 0, coinDay: "", coinN: 0, last: "" };
const int = (x: unknown, hi: number) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= hi ? x : 0);
const dayOf = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
const objOf = (x: unknown) => (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
/** ステージごとの 数（知らない id・はんいの 外は すてる） */
const perStage = (x: unknown, hi: number) => Object.fromEntries(STAGE_IDS.map((id) => [id, int(objOf(x)[id], hi)]).filter(([, v]) => v));
function readRec(): Rec {
  try {
    const o = objOf(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
    const last = typeof o.last === "string" && ORDER.includes(o.last) ? o.last : "";
    return { v: 1, stars: perStage(o.stars, 3), moves: perStage(o.moves, 9999), day: dayOf(o.day), dayStars: int(o.dayStars, 3), coinDay: dayOf(o.coinDay), coinN: int(o.coinN, 24), last };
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
    /* 残せないブラウザでも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── ステージの 見方 ───── */

const stageFor = (id: string, day: string): Stage => (id === DAILY ? dailyOf(day) : (stageOf(id) ?? (stageOf(STAGE_IDS[0]) as Stage)));
/** 紙の ふち（上・右・下・左。えきの ある がわは 0.62 マス、ない がわは 0.14 マス） */
const marginsOf = (st: Stage) => [0, 1, 2, 3].map((d) => (st.start.side === d || st.goal.side === d ? 0.62 : 0.14));
const starText = (n: number) => "★★★".slice(0, n) + "☆☆☆".slice(n);
const cellName = (st: Stage, c: number) => `上から ${nb(Math.floor(c / st.w) + 1, "だん目")}、左から ${nb((c % st.w) + 1, "れつ目")}`;
const portName = (st: Stage, p: Stage["start"]) => `${SIDE[p.side]}がわの ${p.side % 2 ? `上から ${nb(Math.floor(p.cell / st.w) + 1, "だん目")}` : `左から ${nb((p.cell % st.w) + 1, "れつ目")}`}`;
const armsText = (st: Stage, c: number, r: number) => SIDE.filter((_, d) => armsOf(st.tiles[c].k, r) & (1 << d)).join("と");
function tileText(st: Stage, c: number, r: number, got: readonly number[], inked: boolean) {
  const t = st.tiles[c];
  const what = t.k === "#" ? `${DECO[t.deco]}（とおれない）` : t.k === "X" ? "じゅうじ（まわらない）" : `${KIND[t.k]}（${armsText(st, c, r)}）${t.fixed ? "、ピンで とめてある" : ""}`;
  const who = t.stop >= 0 ? `、${COLOR[t.stop]}の おきゃくさん${got.includes(c) ? "（のった）" : ""}` : "";
  return `${cellName(st, c)}：${what}${who}${inked ? "、えきから つながっている" : ""}`;
}

/* ───── 遊びの中身（ようすと、canvas の でんしゃ） ───── */

type Phase = "play" | "run" | "done";
type Result = { id: string; moves: number; best: number; stars: number; hints: number; coins: number; better: boolean; first: boolean };
/** cur：えらんでいる マス・bump／flash：ゆらす マス・光らせる マス（n を かえて、うごきを もう一度）・list：ステージを えらぶ 札 */
type Snap = { id: string; day: string; rots: readonly number[]; spin: readonly number[]; moves: number; hints: number; phase: Phase; got: readonly number[]; cur: number; bump: number; bumpN: number; flash: number; flashN: number; res: Result | null; armed: boolean; ready: boolean; list: boolean; said: string };
type Work = { rots: readonly number[]; spin: readonly number[]; moves: number; hints: number; done: boolean };
/** はしっている でんしゃ（s：先頭の 位置・end：とまる 位置・ev：おきゃくさんの 位置・seg：ことこと 鳴らした マス・paint：車両の 色） */
type Anim = { st: Stage; trip: Trip; track: Seg[]; s: number; s0: number; end: number; ev: { s: number; c: number }[]; next: number; seg: number; paint: number[]; mode: "go" | "oops" | "back" | "here" };
type Bit = { x: number; y: number; vx: number; vy: number; r: number; vr: number; c: string; t: number };

function createGame() {
  const subs = new Set<() => void>();
  const work = new Map<string, Work>();
  const owe = { track: false, unlock: false };
  let cv: HTMLCanvasElement | null = null;
  let c: CanvasRenderingContext2D | null = null;
  let ro: ResizeObserver | null = null;
  let [font, seen, held, raf, last, k] = ["sans-serif", true, false, 0, 0, 1];
  let anim: Anim | null = null;
  let bits: Bit[] = [];
  let [oopsT, showT, payT, armT] = [0, 0, 0, 0];

  const keyOf = (id: string, day: string) => (id === DAILY ? `d:${day}` : id);
  /** はじめの ならび（まえの spin が あれば、時計まわりに もどす） */
  const fresh = (st: Stage, old?: Work): Work => ({ rots: st.rot0, spin: old ? old.spin.map((v, i) => v + ((st.rot0[i] - old.rots[i] + 4) & 3)) : st.rot0, moves: 0, hints: 0, done: false });
  function snapOf(id: string, quiet: boolean, again = false, prev?: Snap): Snap {
    const day = id === DAILY ? todayKey() : "";
    const st = stageFor(id, day);
    let w = work.get(keyOf(id, day));
    if (!w || w.done || again) work.set(keyOf(id, day), (w = fresh(st, w)));
    const said = quiet ? (prev?.said ?? "") : `${id === DAILY ? "きょうの せんろ" : `${id} ${nameOf(id)}`}（${st.w} × ${st.h}）。スタートは ${portName(st, st.start)}、ゴールは ${portName(st, st.goal)}。おきゃくさん ${nb(st.stops.length, "人")}。`;
    return { id, day, rots: w.rots, spin: w.spin, moves: w.moves, hints: w.hints, phase: "play", got: [], cur: st.tiles.findIndex(canSpin), bump: -1, bumpN: prev?.bumpN ?? 0, flash: -1, flashN: prev?.flashN ?? 0, res: null, armed: false, ready: prev?.ready ?? false, list: false, said };
  }
  let snap = snapOf(typeof window === "undefined" ? STAGE_IDS[0] : getRec().last || STAGE_IDS[0], true);
  const set = (p: Partial<Snap>) => {
    snap = { ...snap, ...p };
    const w = work.get(keyOf(snap.id, snap.day));
    if (w) Object.assign(w, { rots: snap.rots, spin: snap.spin, moves: snap.moves, hints: snap.hints });
    for (const f of subs) f();
  };
  const say = (t: string) => set({ said: snap.said === t ? `${t} ` : t });
  const stage = () => stageFor(snap.id, snap.day);

  /* ── 描く（マスの 大きさを 1 とした 座標で。いちばん 左上の マスの 左上が 0, 0） ── */

  const line = (g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  /** 角の 丸い 四角を いまの 道に（roundRect は 古い iPhone に ないので arcTo で。r は 左上から 時計まわり） */
  function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | readonly number[]) {
    const [a, b, e, f] = (typeof r === "number" ? [r, r, r, r] : r).map((v) => Math.max(0, Math.min(v, w / 2, h / 2)));
    g.moveTo(x + a, y);
    g.arcTo(x + w, y, x + w, y + h, b);
    g.arcTo(x + w, y + h, x, y + h, e);
    g.arcTo(x, y + h, x, y, f);
    g.arcTo(x, y, x + w, y, a);
    g.closePath();
  }
  /** えきの 外の せんろ（マスの 絵と おなじ はば・まくら木） */
  function ladder(g: CanvasRenderingContext2D, x0: number, y0: number, dx: number, dy: number, len: number, inked: boolean) {
    const [px, py] = [-dy, dx];
    Object.assign(g, { strokeStyle: inked ? "#c99a52" : "#b3b8c9", lineWidth: 0.07 });
    for (let s = 0.125; s < len; s += 0.25) line(g, x0 + dx * s - px * 0.23, y0 + dy * s - py * 0.23, x0 + dx * s + px * 0.23, y0 + dy * s + py * 0.23);
    Object.assign(g, { strokeStyle: inked ? NAVY : "#5d6380", lineWidth: 0.055 });
    for (const o of [-0.125, 0.125]) line(g, x0 + px * o, y0 + py * o, x0 + dx * len + px * o, y0 + dy * len + py * o);
  }
  /** えき：せんろ・ホーム・しるし（スタートは しろの かお、ゴールは はた。ゴールまで つながると 8 色） */
  function station(g: CanvasRenderingContext2D, st: Stage, start: boolean, lit: boolean, m: readonly number[]) {
    const p = start ? st.start : st.goal;
    const [ex, ey] = midOf(st, p.cell, p.side);
    const [dx, dy, depth] = [DX[p.side], DY[p.side], m[p.side]];
    ladder(g, ex, ey, dx, dy, depth + 0.1, start || lit);
    const along = p.side % 2 ? Math.floor(p.cell / st.w) + 0.5 - st.h / 2 : (p.cell % st.w) + 0.5 - st.w / 2;
    const [px, py] = p.side % 2 ? [0, along > 0 ? -1 : 1] : [along > 0 ? -1 : 1, 0];
    const [cx, cy] = [ex + dx * depth * 0.5 + px * 0.42, ey + dy * depth * 0.5 + py * 0.42];
    const [hw, hh] = p.side % 2 ? [depth * 0.42, 0.1] : [0.1, depth * 0.42];
    Object.assign(g, { fillStyle: "#e3e5ee", strokeStyle: NAVY, lineWidth: 0.03 });
    g.beginPath();
    rr(g, cx - hw, cy - hh, hw * 2, hh * 2, 0.04);
    g.fill();
    g.stroke();
    const [sx, sy] = [cx + px * 0.24, cy + py * 0.24];
    if (start) {
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(sx, sy, 0.13, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = NAVY;
      for (const e of [-0.045, 0.045]) g.fillRect(sx + e - 0.016, sy - 0.02, 0.032, 0.04);
      return;
    }
    line(g, sx - 0.12, sy + 0.16, sx - 0.12, sy - 0.22);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = lit ? DYES[i] : i % 2 ? "#ffffff" : "#eef0f6";
      g.fillRect(sx - 0.1, sy - 0.22 + i * 0.026, 0.3, 0.027);
    }
    g.strokeRect(sx - 0.1, sy - 0.22, 0.3, 0.208);
  }
  /** 車両 1 つ（col は 色。−1 は 白）。先頭は えんとつ・まど・しろの かお */
  function car(g: CanvasRenderingContext2D, L: number, col: number, loco: boolean) {
    Object.assign(g, { fillStyle: col >= 0 ? DYES[col] : "#ffffff", strokeStyle: NAVY, lineWidth: 0.035 });
    g.beginPath();
    rr(g, -L / 2, -0.17, L, 0.34, loco ? [0.05, 0.16, 0.16, 0.05] : 0.07);
    g.fill();
    g.stroke();
    if (!loco) {
      Object.assign(g, { strokeStyle: "rgba(31,37,71,0.3)", lineWidth: 0.03 });
      line(g, -L / 2 + 0.09, 0, L / 2 - 0.09, 0);
      return;
    }
    g.fillStyle = NAVY;
    g.beginPath();
    g.arc(L / 2 - 0.17, 0, 0.055, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#d3effc";
    g.fillRect(-L / 2 + 0.05, -0.13, 0.2, 0.26);
    g.strokeRect(-L / 2 + 0.05, -0.13, 0.2, 0.26);
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(-L / 2 + 0.15, 0, 0.085, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = NAVY;
    for (const e of [-0.035, 0.035]) g.fillRect(-L / 2 + 0.18, e - 0.012, 0.026, 0.024);
  }
  /** でんしゃ（先頭が tr の s。うしろの 車両は 線に そって） */
  function train(g: CanvasRenderingContext2D, tr: readonly Seg[], s: number, n: number, paint: readonly number[]) {
    const parts: [number, number][] = [[s - 0.29, 0.58]];
    for (let i = 0, b = s - 0.65; i < n; i++, b -= 0.57) parts.push([b - 0.25, 0.5]);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = pointOn(tr, parts[i][0]);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.ang);
      car(g, parts[i][1], i ? (paint[i - 1] ?? -1) : -1, !i);
      g.restore();
    }
  }
  function draw() {
    if (!c || !cv || cv.width < 40) return;
    const st = anim?.st ?? stage();
    const m = marginsOf(st);
    k = cv.width / (st.w + m[1] + m[3]);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(k, 0, 0, k, m[3] * k, m[0] * k);
    Object.assign(c, { lineCap: "round", lineJoin: "round", globalAlpha: 1 });
    station(c, st, false, flow(st, snap.rots).goal, m);
    station(c, st, true, true, m);
    train(c, anim?.track ?? trackOf(st, [], false, LEAD, 0), anim?.s ?? LEAD - 0.05, st.stops.length, anim?.paint ?? []);
    c.setTransform(1, 0, 0, 1, 0, 0);
    // あれれ？（とまった 先頭の 上に。紙から はみださない）
    if (anim?.mode === "oops") {
      const p = pointOn(anim.track, anim.s);
      const [x, y, px] = [(p.x + m[3]) * k, (p.y + m[0]) * k, Math.round(Math.max(14, k * 0.34))];
      c.font = `${px}px ${font}`;
      const w = c.measureText("あれれ？").width + px;
      const [bx, by] = [Math.min(cv.width - w - 4, Math.max(4, x - w / 2)), Math.max(4, y - px * 2.6)];
      const tx = Math.min(Math.max(x, bx + px), bx + w - px);
      Object.assign(c, { fillStyle: "#ffffff", strokeStyle: NAVY, lineWidth: Math.max(2, k * 0.05), textAlign: "center", textBaseline: "middle" });
      c.beginPath();
      rr(c, bx, by, w, px * 1.6, px * 0.5);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(tx - px * 0.3, by + px * 1.6 - 1);
      c.lineTo(x, Math.max(by + px * 1.7, y - px * 0.5));
      c.lineTo(tx + px * 0.3, by + px * 1.6 - 1);
      c.fill();
      c.stroke();
      c.fillStyle = NAVY;
      c.fillText("あれれ？", bx + w / 2, by + px * 0.82);
    }
    for (const q of bits) {
      c.setTransform(Math.cos(q.r), Math.sin(q.r), -Math.sin(q.r), Math.cos(q.r), q.x, q.y);
      c.fillStyle = q.c;
      c.fillRect(-k * 0.06, -k * 0.09, k * 0.12, k * 0.18);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ── 時間 ── */

  const busy = () => !!anim && (anim.mode === "go" || anim.mode === "back" || bits.length > 0);
  function kick() {
    if (raf || held || !c || !seen || document.hidden || !busy()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!c || !cv) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    const [W, H] = [cv.width, cv.height];
    last = now;
    const a = anim;
    if (a?.mode === "go") {
      a.s = Math.min(a.end, a.s + SPEED * dt);
      // マスに 入る ごとに「ことこと」・おきゃくさんの マスで のせる
      for (let s = a.track[0].len, i = 1; i < a.track.length && s <= a.s; s += a.track[i++].len) if (i > a.seg) ring("pop", 0.03, [(a.seg = i) % 2 ? -12 : -10]);
      while (a.next < a.ev.length && a.s >= a.ev[a.next].s) board(a, a.ev[a.next++].c);
      if (a.s >= a.end) arrive(a);
    } else if (a?.mode === "back") {
      a.s = Math.max(a.s0, a.s - BACK * dt);
      if (a.s <= a.s0) home();
    }
    for (const q of bits) {
      q.t += dt;
      q.vy = Math.min(H * 0.5, q.vy + H * 0.35 * dt);
      [q.x, q.y, q.r] = [q.x + (q.vx + Math.sin(q.t * 6) * W * 0.05) * dt, q.y + q.vy * dt, q.r + q.vr * dt];
    }
    bits = bits.filter((q) => q.y < H + 20 && q.t < 4);
    draw();
    kick();
  }
  function board(a: Anim, cell: number) {
    const col = a.st.tiles[cell].stop;
    a.paint.push(col);
    ring("box", 0.42, [SCALE[col]]);
    ring("bell", 0.2, [SCALE[col] + 12], 0, 0.05);
    set({ got: [...snap.got, cell], said: `${COLOR[col]}の おきゃくさんが のった（${SOL[col]}）。` });
  }
  /** とまった：クリアなら とうちゃく、ちがえば「あれれ？」の あと スタートへ */
  function arrive(a: Anim) {
    if (a.trip.ok) return finish(a);
    a.mode = "oops";
    ring("pluck", 0.16, [-3, -8], 0.15);
    const miss = a.st.stops.filter((s) => !a.trip.got.includes(s)).map((s) => COLOR[a.st.tiles[s].stop]);
    const e = a.trip.path[a.trip.path.length - 1];
    say(a.trip.arrive ? `あれれ？ のっていない おきゃくさんが いるよ（${miss.join("・")}）。スタートに もどるね。` : `あれれ？ せんろが とぎれてる（${e ? `${cellName(a.st, e.c)}の ${SIDE[e.b]}` : "スタートの えきの すぐ 先"}）。スタートに もどるね。`);
    window.clearTimeout(oopsT);
    oopsT = window.setTimeout(() => {
      if (anim !== a) return;
      a.mode = "back";
      if (calm() || !seen) home();
      else kick();
    }, T.oops);
    draw();
  }
  function home() {
    anim = null;
    set({ phase: "play", got: [] });
    draw();
  }
  /** とうちゃく：記録と コインは すぐ。けっかの札は 少しあと（紙ふぶき）、おねがい・ひみつは その 0.8 秒後 */
  function finish(a: Anim) {
    a.mode = "here";
    const [rec, day, id] = [getRec(), todayKey(), snap.id];
    const stars = starsOf(snap.moves, a.st.best, snap.hints);
    let res: Result;
    if (id === DAILY) {
      const today = snap.day === day;
      const pay = today && rec.coinDay !== day;
      const prev = today && rec.day === day ? rec.dayStars : 0;
      res = { id, moves: snap.moves, best: a.st.best, stars, hints: snap.hints, coins: pay ? 2 : 0, better: prev > 0 && stars > prev, first: today && !prev };
      if (today) saveRec({ day, dayStars: Math.max(prev, stars), coinDay: pay ? day : rec.coinDay });
    } else {
      const [prev, was] = [rec.stars[id] ?? 0, rec.moves[id] ?? 0];
      const pay = stars === 3 && prev < 3 && rec.coinN < 24;
      res = { id, moves: snap.moves, best: a.st.best, stars, hints: snap.hints, coins: pay ? 1 : 0, better: was > 0 && snap.moves < was, first: !prev };
      saveRec({ stars: { ...rec.stars, [id]: Math.max(prev, stars) }, moves: { ...rec.moves, [id]: was ? Math.min(was, snap.moves) : snap.moves }, coinN: rec.coinN + (pay ? 1 : 0) });
    }
    if (res.coins) addCoins(res.coins);
    const w = work.get(keyOf(snap.id, snap.day));
    if (w) w.done = true;
    [owe.track, owe.unlock] = [true, id === LAST_ID];
    ring("box", 0.36, [0, 4, 7, 12], 0.09, 0.08);
    ring("bell", 0.28, [12, 16, 19], 0, 0.5);
    const el = cv;
    if (!calm() && el) bits = Array.from({ length: 64 }, (_, i) => ({ x: rand() * el.width, y: -rand() * el.height * 0.5, vx: (rand() - 0.5) * el.width * 0.3, vy: el.height * (0.1 + rand() * 0.25), r: rand() * 6, vr: (rand() - 0.5) * 12, c: DYES[i % 8], t: 0 }));
    say(`とうちゃく！ おきゃくさん ${nb(a.st.stops.length, "人")}、みんな のせたよ。`);
    window.clearTimeout(showT);
    showT = window.setTimeout(
      () => {
        if (anim !== a) return;
        set({ phase: "done", res, armed: false, said: `とうちゃく！ ほし ${res.stars}。まわした ${nb(res.moves, "回")}、めやすは ${nb(res.best, "回")}。${res.coins ? `コイン +${res.coins}。` : ""}` });
        payT = window.setTimeout(payOut, T.pay);
        armT = window.setTimeout(() => set({ armed: true }), T.arm);
      },
      calm() ? 0 : T.show,
    );
    draw();
    kick();
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("senro");
    if (owe.unlock) unlock("senro");
    owe.track = owe.unlock = false;
  }
  /** 先頭を とまる 所まで すすめる（動きを減らす設定） */
  function jump(a: Anim) {
    a.s = a.end;
    while (a.next < a.ev.length) board(a, a.ev[a.next++].c);
    arrive(a);
  }
  /** 白紙の演出の あいだは でんしゃを 止める（つぎに 押す・キー・ホイールで つづき） */
  const WAKE = ["pointerdown", "keydown", "wheel"] as const;
  function wake() {
    held = false;
    for (const t of WAKE) window.removeEventListener(t, wake, { capture: true });
    kick();
  }
  function hold() {
    if (!anim || held) return;
    held = true;
    window.cancelAnimationFrame(raf);
    raf = 0;
    for (const t of WAKE) window.addEventListener(t, wake, { capture: true, passive: true });
  }
  function stopAll() {
    if (held) wake();
    payOut();
    [oopsT, showT, payT, armT].forEach(window.clearTimeout);
    window.cancelAnimationFrame(raf);
    [raf, anim, bits] = [0, null, []];
  }
  function layout() {
    if (!cv || !c) return;
    const r = cv.getBoundingClientRect();
    const d = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(r.width * d), Math.round(r.height * d)];
    if (w < 40 || h < 40) return;
    if (w !== cv.width || h !== cv.height) [cv.width, cv.height] = [w, h];
    draw();
  }
  const onVis = () => (document.hidden ? (window.cancelAnimationFrame(raf), (raf = 0)) : kick());

  function open(id: string, how: "keep" | "again" = "keep") {
    stopAll();
    set(snapOf(id, false, how === "again", snap));
    saveRec({ last: id });
    draw();
  }
  function tap(cell: number, byKey: boolean) {
    seen = true;
    if (snap.phase !== "play") return kick();
    const st = stage();
    const t = st.tiles[cell];
    if (!canSpin(t)) {
      ring("pluck", 0.1, [-17]);
      set({ cur: cell, bump: cell, bumpN: snap.bumpN + 1 });
      if (byKey || t.fixed) say(t.k === "#" ? `ここは ${DECO[t.deco]}。せんろは ないよ。` : t.k === "X" ? "じゅうじは、まわしても おなじ。" : "この せんろは ピンで とめてあって、まわらないよ。");
      return;
    }
    const [rots, spin] = [snap.rots.slice(), snap.spin.slice()];
    rots[cell] = (rots[cell] + 1) & 3;
    spin[cell]++;
    const joined = !flow(st, snap.rots).goal && flow(st, rots).goal;
    ring("pop", 0.08, [spin[cell] % 2 ? -5 : -7]);
    if (joined) ring("bell", 0.16, [12, 19], 0.09, 0.05);
    set({ rots, spin, moves: snap.moves + 1, cur: cell });
    if (joined) say("ゴールの えきまで つながった！「しゅっぱつ！」を おしてみよう。");
    else if (byKey) say(`${KIND[t.k]}（${armsText(st, cell, rots[cell])}）`);
    draw();
  }
  function go() {
    seen = true;
    if (snap.phase !== "play" || !c) return kick();
    const st = stage();
    const trip = route(st, snap.rots);
    const tr = trackOf(st, trip.path, trip.arrive, LEAD, marginsOf(st)[st.goal.side] - 0.04);
    const total = tr.reduce((s, g) => s + g.len, 0);
    const ev: Anim["ev"] = [];
    for (let i = 1, s = LEAD; i < tr.length; s += tr[i++].len) if (tr[i].c >= 0 && st.tiles[tr[i].c].stop >= 0 && !ev.some((e) => e.c === tr[i].c)) ev.push({ s: s + tr[i].len / 2, c: tr[i].c });
    const s0 = LEAD - 0.05;
    const a: Anim = { st, trip, track: tr, s: s0, s0, end: Math.max(s0, trip.arrive ? total - 0.02 : total - 0.12), ev, next: 0, seg: 0, paint: [], mode: "go" };
    anim = a;
    set({ phase: "run", got: [], list: false });
    say("しゅっぱつ しんこう！");
    ring("chip", 0.2, [7, 12], 0.14);
    if (calm()) jump(a);
    else kick();
  }
  function hint() {
    if (snap.phase !== "play" || snap.hints >= HINTS) return;
    const st = stage();
    if (route(st, snap.rots).ok) return say("もう つながってるよ。「しゅっぱつ！」を おしてみよう。");
    const h = hintOf(st, snap.rots);
    if (!h || h.cell < 0) return;
    const [rots, spin] = [snap.rots.slice(), snap.spin.slice()];
    [rots[h.cell], spin[h.cell]] = [h.to, spin[h.cell] + h.taps];
    ring("swish", 0.2, [0]);
    set({ rots, spin, moves: snap.moves + h.taps, hints: snap.hints + 1, cur: h.cell, flash: h.cell, flashN: snap.flashN + 1 });
    say(`ヒント：${cellName(st, h.cell)}を まわしたよ（のこり ${nb(HINTS - snap.hints, "回")}）。`);
    draw();
  }
  function reset() {
    if (snap.phase !== "play") return;
    const st = stage();
    ring("swish", 0.16, [0]);
    set({ rots: st.rot0, spin: snap.spin.map((v, i) => v + ((st.rot0[i] - snap.rots[i] + 4) & 3)), moves: 0, hints: 0 });
    say("はじめの ならびに もどしたよ。");
    draw();
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => snap,
    attach(el: HTMLCanvasElement) {
      cv = el;
      document.addEventListener("visibilitychange", onVis);
      window.addEventListener("pagehide", payOut);
      const off = on((e) => void (e.type === "play" && hold()));
      return () => {
        stopAll();
        off();
        ro?.disconnect();
        [ro, c, cv] = [null, null, null];
        document.removeEventListener("visibilitychange", onVis);
        window.removeEventListener("pagehide", payOut);
      };
    },
    /** 章が 近づいた：絵の 用意（マスも ここから） */
    near() {
      if (c || !cv || !(c = cv.getContext("2d"))) return;
      font = getComputedStyle(cv).fontFamily || font;
      ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);
      ro?.observe(cv);
      set({ ready: true });
      layout();
      document.fonts?.load(`16px ${font}`, "あれれ？").then(draw, () => {});
    },
    visible(v: boolean) {
      seen = v;
      if (v) kick();
    },
    open,
    step: (d: number) => open(ORDER[(ORDER.indexOf(snap.id) + d + ORDER.length) % ORDER.length]),
    /** つぎへ：3-8 の つぎは きょうの せんろ、きょうの せんろの つぎは ★3 で ない いちばん 前の ステージ */
    next() {
      const rec = getRec();
      open(snap.id === LAST_ID ? DAILY : snap.id === DAILY ? (STAGE_IDS.find((id) => (rec.stars[id] ?? 0) < 3) ?? STAGE_IDS[0]) : ORDER[ORDER.indexOf(snap.id) + 1]);
    },
    list: (v: boolean) => set({ list: v }),
    focus: (cell: number) => set({ cur: cell }),
    tap,
    go,
    hint,
    reset,
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => {
            const st = stage();
            return { ...snap, best: st.best, w: st.w, h: st.h, linked: flow(st, snap.rots).goal, ok: route(st, snap.rots).ok, anim: anim && { mode: anim.mode, s: anim.s, end: anim.end, paint: anim.paint }, raf: raf > 0, seen, bits: bits.length, owe: { ...owe }, rec: getRec(), k };
          },
          /** いちばん すくない まわし方に そろえる（count：まわした回数に 入れる） */
          solve(count = true) {
            const p = solve(stage(), snap.rots);
            if (!p) return -1;
            set({ rots: p.rots, spin: snap.spin.map((v, i) => v + ((p.rots[i] - snap.rots[i] + 4) & 3)), moves: snap.moves + (count ? p.cost : 0) });
            draw();
            return p.cost;
          },
          /** マスの まん中の 画面の座標（本物の指・マウスで 押す用） */
          xy(cell: number) {
            const r = document.querySelector<HTMLElement>(`.hs-sn-t[data-c="${cell}"]`)?.getBoundingClientRect();
            return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
          },
          /** 1 コマを描く 時間（ミリ秒） */
          bench(n = 60) {
            const t0 = clock();
            for (let i = 0; i < n; i++) draw();
            return (clock() - t0) / n;
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

const ARROWS: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };

export function SecretSenro() {
  const rec = useRec();
  const today = useDay();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const st = stageFor(g.id, g.day);
  const fl = useMemo(() => flow(st, g.rots), [st, g.rots]);
  const boxRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const [cv, box] = [cvRef.current, boxRef.current];
    if (!cv || !box) return;
    const detach = game.attach(cv);
    // 章が近づいたら（手があいたときに）マスと 絵を 用意・遠くへ はなれたら でんしゃを 止める
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(game.near, { timeout: 400 }) : setTimeout(game.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(box);
      return io;
    };
    const eye = see((e) => (game.visible(e.isIntersecting), e.isIntersecting && soon()), { rootMargin: "600px 0px" });
    if (!eye) game.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuSenro = { ...game.dev, near: game.near, open: game.open, tap: (cell: number) => game.tap(cell, false), go: game.go, hint: game.hint };
    return () => {
      eye?.disconnect();
      if (DEV) delete wnd.__muchuSenro;
      detach();
    };
  }, [game]);

  // けっかの札が出たら、見える所へ（キーボードで あそんでいた人には［つぎへ］を えらんでおく）
  useEffect(() => {
    const el = resRef.current;
    if (!g.res || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    const a = document.activeElement;
    if (!a || a === document.body || el.parentElement?.parentElement?.contains(a)) el.querySelector("button")?.focus({ preventScroll: true });
  }, [g.res]);

  const m = marginsOf(st);
  const own = (id: string) => (id === DAILY ? (today && rec.day === today ? rec.dayStars : 0) : (rec.stars[id] ?? 0));
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const d = ARROWS[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const [x, y] = [(g.cur % st.w) + d[0], Math.floor(g.cur / st.w) + d[1]];
    if (x < 0 || y < 0 || x >= st.w || y >= st.h) return;
    game.focus(y * st.w + x);
    e.currentTarget.querySelector<HTMLElement>(`[data-c="${y * st.w + x}"]`)?.focus();
  };
  const press = (f: () => void) => () => {
    primeAudio();
    f();
  };
  /** ステージを かえる（キーで えらんだら、ボタンが きえるので 名前を えらんでおく） */
  const pick = (f: () => void) => (e: { detail: number }) => {
    primeAudio();
    f();
    if (e.detail === 0 && !game.get().res) nameRef.current?.focus();
  };
  const r = g.res;
  const live = g.phase === "play";
  const paint = g.got.map((cell) => st.tiles[cell].stop);
  const mine = own(g.id);

  return (
    <section className="hm-sec hs-sn" aria-labelledby="hs-sn-h">
      <div className="hm-wrap">
        <h2 id="hs-sn-h" className="hm-h2 px-title">
          白紙<wbr />せんろ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"せんろを まわして つないで、"}</span>
          <span className="keep">{"しろの でんしゃを えきまで。"}</span>
        </p>

        <div className="hs-sn-game">
          <div ref={boxRef} className="hs-sn-box">
            <div className="hs-sn-hud">
              <button type="button" className="hs-sn-nav" aria-label="まえの ステージ" onClick={() => game.step(-1)}><i aria-hidden="true" /></button>
              <button ref={nameRef} type="button" className="hs-sn-name" aria-expanded={g.list} onClick={() => game.list(!g.list)}>
                <b>{g.id === DAILY ? "きょうの せんろ" : <><span className="keep">{g.id}</span> <span className="keep">{nameOf(g.id)}</span></>}</b>
                <small>
                  <span aria-hidden="true">{`${mine ? starText(mine) : g.id === DAILY ? "日がわり" : "未クリア"} ・ えらぶ ▾`}</span>
                  <span className="sr-only">{`${mine ? `ほし ${mine}` : ""}。ステージを えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-sn-nav is-next" aria-label="つぎの ステージ" onClick={() => game.step(1)}><i aria-hidden="true" /></button>
            </div>
            {g.list && (
              <div className="hs-sn-list">
                <button type="button" className="hs-sn-daily" aria-pressed={g.id === DAILY} onClick={pick(() => game.open(DAILY))}>
                  <b>きょうの せんろ</b>
                  <small>{own(DAILY) ? starText(own(DAILY)) : "日がわり（だれでも おなじ）"}</small>
                </button>
                {GROUPS.map((gr, gi) => (
                  <div key={gr.name} className="hs-sn-grp" role="group" aria-labelledby={`hs-sn-g${gi}`}>
                    <p id={`hs-sn-g${gi}`} className="hs-sn-gh">
                      {`${gi + 1}. ${gr.name}`} <small>{`★ ${gr.ids.reduce((s, id) => s + own(id), 0)} / 24`}</small>
                    </p>
                    <div className="hs-sn-ids">
                      {gr.ids.map((id) => (
                        <button key={id} type="button" aria-pressed={id === g.id} aria-label={`${id} ${nameOf(id)}、${own(id) ? `ほし ${own(id)}` : "未クリア"}`} onClick={pick(() => game.open(id))}>
                          <b>{id.slice(2)}</b>
                          <small aria-hidden="true">{starText(own(id))}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="hs-sn-stage" hidden={g.list} style={{ "--cw": st.w + m[1] + m[3], "--ch": st.h + m[0] + m[2] } as CSSProperties}>
              <div
                className={`hs-sn-board is-${g.phase}`}
                role="group"
                aria-label={`せんろの マス（${st.w} × ${st.h}）。スタートの えきは ${portName(st, st.start)}、ゴールの えきは ${portName(st, st.goal)}。矢印キーで えらんで、Enter で まわす`}
                style={{ "--w": st.w, "--ml": m[3], "--mt": m[0] } as CSSProperties}
                onKeyDown={onKey}
              >
                {g.ready &&
                  st.tiles.map((t, cell) => {
                    const ink = fl.ink[cell];
                    const cls = `hs-sn-t is-${t.k === "#" ? `B is-d${t.deco}` : t.k}${t.fixed ? " is-pin" : ""}${t.k === "X" ? `${ink & 10 ? " is-h" : ""}${ink & 5 ? " is-v" : ""}` : ink ? " is-on" : ""}${t.stop >= 0 ? " is-stop" : ""}${g.got.includes(cell) ? " is-got" : ""}${g.bump === cell ? ` is-bump${g.bumpN % 2}` : ""}${g.flash === cell ? ` is-flash${g.flashN % 2}` : ""}`;
                    return (
                      <button
                        key={`${g.id}${g.day}${cell}`}
                        type="button"
                        className={cls}
                        data-c={cell}
                        tabIndex={cell === g.cur ? 0 : -1}
                        style={{ "--r": g.spin[cell], "--c": t.stop >= 0 ? DYES[t.stop] : undefined } as CSSProperties}
                        aria-label={tileText(st, cell, g.rots[cell], g.got, ink > 0)}
                        aria-disabled={!live || !canSpin(t) || undefined}
                        onFocus={() => cell !== g.cur && game.focus(cell)}
                        onClick={(e) => {
                          primeAudio();
                          game.tap(cell, e.detail === 0);
                        }}
                      />
                    );
                  })}
              </div>
              <canvas ref={cvRef} className="hs-sn-cv" width={1} height={1} aria-hidden="true" />
              {g.ready && g.id === STAGE_IDS[0] && !g.moves && !rec.stars[g.id] && <span className="hs-sn-tip" aria-hidden="true">マスを おすと まわるよ</span>}
            </div>
            <div className="hs-sn-meta">
              <span className="keep">まわした <b>{nb(g.moves, "回")}</b></span>
              <span className="keep">めやす <b>{nb(st.best, "回")}</b></span>
              <span className="hs-sn-cars" role="img" aria-label={`のった おきゃくさん ${g.got.length} / ${st.stops.length}`}>
                {st.stops.map((s, i) => {
                  const col = paint[st.stops.length - 1 - i];
                  return <i key={s} style={col === undefined ? undefined : ({ "--c": DYES[col] } as CSSProperties)} />;
                })}
                <i className="is-loco" />
              </span>
            </div>
          </div>

          <div className="hs-sn-side">
            {r ? (
              <div ref={resRef} className="hs-sn-res" role="group" aria-labelledby="hs-sn-res-t">
                <Pixels rows={SPRITES.shiro} size={44} className="hs-sn-shiro" />
                <p id="hs-sn-res-t" className="hs-sn-res-t px-title">{r.id === DAILY && <span className="keep">きょうの せんろ、</span>}<span className="keep">とうちゃく！</span></p>
                <p className="hs-sn-big" role="img" aria-label={`ほし ${r.stars}`}>{starText(r.stars)}</p>
                <dl>{([["まわした", r.moves], ["めやす", r.best]] as const).map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{nb(v, "回")}</dd></div>)}</dl>
                <p className="hs-sn-tags">
                  {r.first && <em>はじめての クリア！</em>}
                  {r.better && <em>{r.id === DAILY ? "ほしが ふえた！" : "ベスト こうしん！"}</em>}
                  {r.coins > 0 && <span className="keep">{`コイン +${r.coins}`}</span>}
                  {r.hints > 0 && <span className="keep">{`ヒント ${nb(r.hints, "回")}`}</span>}
                </p>
                {r.stars < 3 && (
                  <p className="hs-sn-aim">
                    <span className="keep">{"★3\u00a0つは、ヒントなしで"}</span> <span className="keep">{`${nb(r.best + slackOf(r.best), "回")}まで`}</span>
                  </p>
                )}
                <div className="hs-sn-res-b">
                  <button type="button" className="hm-btn hm-btn--main" aria-disabled={!g.armed || undefined} onClick={pick(() => g.armed && game.next())}>つぎへ</button>
                  <button type="button" className="hm-btn" aria-disabled={!g.armed || undefined} onClick={pick(() => g.armed && game.open(r.id, "again"))}>もういちど</button>
                </div>
              </div>
            ) : (
              <div className="hs-sn-ctl">
                <button type="button" className={`hm-btn hm-btn--main hs-sn-go${fl.goal && live ? " is-ready" : ""}`} aria-disabled={!live || undefined} onClick={press(game.go)}>しゅっぱつ！</button>
                <button type="button" className="hm-btn" aria-disabled={!live || g.hints >= HINTS || undefined} onClick={press(game.hint)}>ヒント<small>{`のこり\u00a0${HINTS - g.hints}`}</small></button>
                <button type="button" className="hm-btn" aria-disabled={!live || !g.moves || undefined} onClick={press(game.reset)}>はじめから</button>
              </div>
            )}
            <p className="hs-sn-note">
              <span className="keep">マスを おすと、</span>
              <span className="keep">せんろが まわるよ。</span>
              <span className="keep">色の 丸の おきゃくさんを</span>
              <span className="keep">ぜんぶ のせて、</span>
              <span className="keep">ゴールの はたまで！</span>
            </p>
            <SoundSwitch />
            <p className="hs-sn-keys">
              <span className="keep">キーボードでも</span> <span className="keep">あそべます</span>
              <span className="keep">（矢印キーで えらんで、</span>
              <span className="keep">Enter で まわす）</span>
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{g.said}</p>
      </div>
    </section>
  );
}
