"use client";

/*
 * しろの おおそうじ（ひみつのホーム）。v0.52.0（2026-12-15 ユーザー「22 周目も足す」）
 * 年の くれの おおそうじ。しろの いえの 16 へやで、おもちゃを おして、おなじ 色の はこに しまう（おすだけ・ひっぱれない・1 こずつ）。
 * きまりと 答えさがしは secret-osouji-engine.ts、へやは secret-osouji-data.ts（どの へやも とけることと めやすは .work/agent-v52-ok/check.mjs で 確かめる）
 * - うごかし方：あそぶ所を なぞる（1 マスぶん なぞるごとに 1 歩）・となりの マスを おす・とおくの ゆかを おすと そこまで あるく（おもちゃは おさない。
 *   とおくの おもちゃを おすと その となりまで）・下の やじるし（おしたままで つづけて）・矢印キーか W A S D（Z もどす・R はじめから・H ヒント）
 * - ［もどす］は なんかいでも。［はじめから］の すぐ あとの［もどす］で もとに もどる。［ヒント］は いまから とける つぎの 1 回（あるく みちと おす 向き）。
 *   もう とけない ときは「はじめから やりなおそう」。もう はこへ はこべない 所（かどなど）へ おした おもちゃには「？」
 * - しかけ：ほこりは しろが とおると きえる（ぜんぶで ピカピカ）・しろは ほうきで はく・おもちゃが はこに 入ると その 色の 音（ド〜高いド）・
 *   ねている ねこは となりに おもちゃが くると おきる・かたづくと キラキラ・しろが よろこぶ・ファンファーレ。
 *   さいごの へや（しろの おへや）を かたづけると しめかざり・ドレミの うた。それからは しろの バンダナが にじいろ
 * - ★：手数（あるく＋おす）が めやす（いちばん 少ない 数）いか ★★★・1.5 ばい いか ★★・それより 多いと ★。へやの 一覧に ★と「ピカピカ」の はんこ。
 *   つぎの へやは、まえの へやを かたづけると ひらく
 * - ごほうび（けっかが 出て 0.8 秒あと。それより 早く へやを かえる・ページを はなれる ときは その とき）：この ページで はじめて かたづけたら
 *   きょうの おねがい track("osouji")（1 ページ 1 回）・その へやを はじめて かたづけたら コイン addCoins(1)（paid で 1 へや 1 回）・へや 16 で ひみつ unlock("osouji")
 * - 記録は その端末だけ（localStorage の muchu-osouji。{ v: 1, cleared: かたづけた へやの 番号, best: { 番号: いちばん 少ない 手数 }, paid: コインを わたした へや }）。
 *   残せない ブラウザでも あそべる
 * - コマを 回すのは うごく ときと キラキラの あいだだけ。ほかの タブ・白紙の 演出・あそぶ所が 見えない ときは 止める。はじめは 絵も 作らない（章が 近づいたら）
 * - 確かめる用（手元の 画面だけ）：window.__muchuOsouji（state()・room(n)・solve()・fast(ms)・go(向き)・hint()・xy(マス)・bench(回)・cost()）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { mixHex, SCALE } from "./opening/util";
import { ROOMS } from "./secret-osouji-data";
import { CAT, FLOOR, hint, move, next, OUT, parse, solve, solved, stuckToy, walk, WALL, type Dir, type Level, type State } from "./secret-osouji-engine";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-osouji.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 確かめる用に いそいで うごかす ときは 音を 出さない */
let hush = false;
/** 音（［音を出す］の人だけ）。ns は 高さ（ド＝0）、gap 秒ずつ、at 秒 あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (!hush && getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const N = ROOMS.length;
const NAVY = "#1f2547";
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const IRO = ["あか", "オレンジ", "きいろ", "みどり", "みずいろ", "あお", "むらさき", "ピンク"] as const;
const TOY = ["ボール", "くるま", "あひる", "えほん", "つみき", "ロボット", "くま", "うさぎ"] as const;
const DO = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const MUKI = ["うえ", "みぎ", "した", "ひだり"] as const;
/** ミリ秒：1 マス うごく 絵・あるいて いく 1 マス・けっかの 札まで・ごほうびまで・ねこが おきている・ヒントが 光る・ひとことが きえる */
const T = { step: 110, walk: 105, show: 1100, pay: 800, cat: 2200, hint: 2400, tip: 4200 };
const toyName = (c: number) => `${IRO[c]}の ${TOY[c]}`;
const WARN = "あれ？ もう はこに 入らないかも。［もどす］で もどろう";
const starsOf = (moves: number, par: number) => (moves <= par ? 3 : moves <= par * 1.5 ? 2 : 1);
const starText = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);

/* ───── 記録（その端末だけ） ───── */

const KEY = "muchu-osouji";
type Rec = { v: 1; cleared: readonly number[]; best: Readonly<Record<string, number>>; paid: readonly number[] };
const NO_REC: Rec = { v: 1, cleared: [], best: {}, paid: [] };
const isRoom = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= N;
const roomList = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter(isRoom))].sort((a, b) => a - b) : []);
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const src = o.best && typeof o.best === "object" ? (o.best as Record<string, unknown>) : {};
    const best: Record<string, number> = {};
    for (let k = 1; k <= N; k++) {
      const v = src[k];
      if (typeof v === "number" && Number.isInteger(v) && v > 0 && v < 100_000) best[k] = v;
    }
    return { v: 1, cleared: roomList(o.cleared), best, paid: roomList(o.paid) };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(r: Rec) {
  recNow = r;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは 記録が 見える */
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
/** へや k に 入れるか（1・かたづけた へや・かたづけた へやの つぎ） */
const isOpen = (r: Rec, k: number) => k === 1 || r.cleared.includes(k) || r.cleared.includes(k - 1);
/** はじめに 開く へや（入れる へやで、かたづけていない いちばん 前。ぜんぶ なら さいご） */
function firstRoom(r: Rec) {
  for (let k = 1; k <= N; k++) if (isOpen(r, k) && !r.cleared.includes(k)) return k;
  return N;
}

/* ───── ドット絵（1 字 1 マス。k 紺・おもちゃは c その色・d こい・l うすい） ───── */

type Rows = readonly string[];
const TOYS_ART: readonly Rows[] = [
  // ボール
  ["....kkkk....", "..kkcccckk..", ".kcwwccccck.", ".kcwcccccck.", "kcccccccccck", "kwwwwwwwwwwk", "kwwwwwwwwwwk", "kccccccccdck", ".kccccccddk.", ".kcccccdddk.", "..kkddddkk..", "....kkkk...."],
  // くるま
  ["............", "............", "...kkkkk....", "..kssksssk..", ".kcssksssck.", "kcccccccccck", "kcwcccccccyk", "kddkkddkkddk", "..kwwkkwwk..", "...kk..kk...", "............", "............"],
  // あひる
  ["............", "...kkkk.....", "..kcccck....", "..kckcck....", "kookcccck...", ".kkcccckkkk.", "..kcccccccck", ".kcccwwwccck", ".kccccwwccck", ".kdccccccddk", "..kddddddkk.", "...kkkkkk..."],
  // えほん
  ["............", ".kkkkkkkkkk.", ".kdccccccck.", ".kdcwwwwwck.", ".kdcwwwwwck.", ".kdccccccck.", ".kdcccyccck.", ".kdccyyycck.", ".kdcccyccck.", ".kdccccccck.", ".kwwwwwwwwk.", ".kkkkkkkkkk."],
  // つみき
  ["............", ".kkkkkkkkkk.", ".kllllllllk.", ".kllllllllk.", ".kcccccccdk.", ".kcccwcccdk.", ".kccwwwccdk.", ".kcccwcccdk.", ".kcccccccdk.", ".kddddddddk.", ".kkkkkkkkkk.", "............"],
  // ロボット
  [".....kk.....", "....kyyk....", ".....kk.....", "..kkkkkkkk..", ".kcccccccck.", ".kcwwccwwck.", ".kcwkccwkck.", ".kcccccccck.", ".kccwwwwcck.", ".kddddddddk.", "..kkkkkkkk..", "..kk....kk.."],
  // くま
  [".kkk....kkk.", "kclck..kclck", "kcckkkkkkcck", ".kcccccccck.", "kcckcccckcck", "kcccccccccck", "kcccllllccck", "kccllkkllcck", ".kccllllcck.", "..kkcccckk..", "....kkkk....", "............"],
  // うさぎ
  ["..kk....kk..", ".kck....kck.", ".klk....klk.", ".klk....klk.", ".kckkkkkkck.", "kcccccccccck", "kcckcccckcck", "kcccckkcccck", "kcpccccccpck", ".kcccccccck.", "..kkkkkkkk..", "............"],
];
/** へやの 中の かべ（家具）：はちうえ・ほんだな・だんボール・バケツ・ちゃぶだい */
const FURNI: readonly Rows[] = [
  ["...kk..kk...", "..kggkkggk..", ".kgGggggGgk.", ".kggGggGggk.", "..kgggggGk..", "...kkggkk...", "....kGGk....", "..kkkkkkkk..", "..kOOOOOOk..", "...kooook...", "...kooook...", "....kkkk...."],
  ["kkkkkkkkkkkk", "kTkkkkkkkkTk", "kTrrbbyyggTk", "kTrrbbyyggTk", "kTrrbbyyggTk", "kTTTTTTTTTTk", "kTkkkkkkkkTk", "kTvvssoohhTk", "kTvvssoohhTk", "kTvvssoohhTk", "kTTTTTTTTTTk", "kkkkkkkkkkkk"],
  ["............", ".kkkkkkkkkk.", ".kttttutttk.", ".kttttutttk.", ".kkkkkkkkkk.", ".kTTTTuTTTk.", ".kTTTTuTTTk.", ".kTTTTuTTTk.", ".kTTTTTTTTk.", ".kTTTTTTTTk.", ".kkkkkkkkkk.", "............"],
  ["....kkkk....", "...k....k...", "..k......k..", ".kkkkkkkkkk.", ".kssbbbbbbk.", ".kssbbbbbbk.", "..ksbbbbbk..", "..ksbbbbbk..", "..kbbbbbbk..", "..kbbbbbbk..", "...kkkkkk...", "............"],
  ["............", "............", "...kkkkkk...", ".kkTTTTTTkk.", "kTTttttttTTk", "kTttttttttTk", ".kkTTTTTTkk.", "..kkkkkkkk..", "...k....k...", "...k....k...", "..kk....kk..", "............"],
];
/** ゆかごとの 家具（いた・たたみ・タイル） */
const FURNI_OF = { wood: [0, 1, 2], tatami: [4, 0, 2], tile: [3, 0, 2] } as const;
const CAT_ART: Rows = ["..k...k.......", ".kwk.kwk......", ".kwwkwwk......", "kwwwwwwwk.....", "kwkkwkkwkkkkk.", "kwwwpwwwwwwwwk", ".kwwwwwwwwwwwk", "..kwwwwwwwwwwk", "...kkkkkkkkwwk", "...........kk."];
const CAT_UP: Rows = CAT_ART.map((r, i) => (i === 4 ? "kwkwwkwwkkkkk." : r));
const DUST: Rows = ["..m.m.m..", ".mmmmmmm.", "mmlmmmmmm", ".mlmmmmm.", "mmmmmmmmm", ".mmmmmmm.", "..m.m.m.."];
/** しろの えがお（目を ほそく・ほっぺ） */
const FACE: Record<number, string> = { 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwpwwwwwwpwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." };
const HAPPY: Rows = SPRITES.shiro.map((r, i) => FACE[i] ?? r);
const PAL: Record<string, string> = {
  k: NAVY, w: "#ffffff", l: "#c9d3e6", m: "#9aa2b8", y: "#f7d03a", o: "#f39a2b", O: "#c76a12", r: "#e2453c", g: "#5fbe85", G: "#2f8f57", b: "#3b5cc4",
  s: "#bfe6f8", v: "#8e7cf0", p: "#e2689e", h: "#ee82b4", T: "#b98545", t: "#e3b878", u: "#f6e7c5",
};
function bake(rows: Rows, extra: Readonly<Record<string, string>> = {}, at?: (ch: string, x: number, y: number) => string | undefined) {
  const el = document.createElement("canvas");
  el.width = Math.max(...rows.map((r) => r.length));
  el.height = rows.length;
  const g = el.getContext("2d");
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const col = at?.(ch, x, y) ?? extra[ch] ?? PAL[ch];
      if (!g || ch === "." || !col) return;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }),
  );
  return el;
}
/** にじいろの バンダナ（上の 6 行と 左の はし） */
const rainbowOf = (rows: Rows) => bake(rows, {}, (ch, x, y) => ((y < 6 || (y === 6 && x < 3)) && (ch === "w" || ch === "l") ? HEX[Math.min(7, Math.floor((x / 16) * 8))] : undefined));

/* ───── ゲーム（canvas 1 まい） ───── */

type Phase = "play" | "clear" | "end";
type End = { stars: number; moves: number; par: number; first: boolean; better: boolean; coin: number; dust: boolean; last: boolean };
type Ui = { ready: boolean; room: number; list: boolean; phase: Phase; moves: number; filled: number; of: number; back: boolean; end: End | null; tip: string; tipTop: boolean; warn: boolean; where: string };
const UI0: Ui = { ready: false, room: 0, list: false, phase: "play", moves: 0, filled: 0, of: 1, back: false, end: null, tip: "", tipTop: false, warn: false, where: "" };
type Hooks = { ui: (p: Partial<Ui>) => void; live: (t: string) => void };
/** 絵の うごき：t0 は はじめる 時刻。x, y は マス（小数） */
type Fx = { t0: number; k: "spark" | "puff" | "text" | "conf" | "x"; x: number; y: number; col: string; text?: string; vx?: number; vy?: number; big?: boolean };
type Art = { g: CanvasRenderingContext2D; base: HTMLCanvasElement; font: string; toys: HTMLCanvasElement[]; furni: HTMLCanvasElement[]; cat: HTMLCanvasElement; catUp: HTMLCanvasElement; dust: HTMLCanvasElement; shiro: HTMLCanvasElement[]; happy: HTMLCanvasElement[]; broom: HTMLCanvasElement };
type Snap = { st: State; hist: State[]; dust: Set<number>; swept: boolean };

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const levels: Level[] = [];
  let n = 1;
  let lv: Level = parse(ROOMS[0]);
  let st: State = { at: lv.start, toys: lv.toys0 };
  let hist: State[] = [];
  /** ［はじめから］の すぐ あとの［もどす］で もどる 所 */
  let redo: Snap | null = null;
  let dust = new Set<number>();
  let swept = false;
  let phase: Phase = "play";
  let listOpen = false;
  let art: Art | null = null;
  let [cs, ox, oy, dpr] = [10, 0, 0, 1];
  let [gone, seen, held, raf, cost, walkMs] = [false, false, false, 0, 0, T.walk];
  /** うごいている 絵（しろ・おした おもちゃ） */
  let mv: { t0: number; at0: number; toys0: readonly number[]; push: number } | null = null;
  let [bumpT, bumpD, catT, clearT, face, steps, waveT] = [-1e9, 0, -1e9, -1e9, 1, 0, -1e9];
  let queue: Dir[] = [];
  let [lastAuto, lastKey, aim, warn] = [0, -1e9, -1, -1];
  let [tip, tipT] = ["", 0];
  let showHint: { t0: number; cells: number[]; toy: number; d: Dir } | null = null;
  let end: End | null = null;
  const fx: Fx[] = [];
  const owe = { track: false, unlock: false, coin: 0 };
  let [tracked, showT, payT] = [false, 0, 0];

  const col = (c: number) => c % lv.w;
  const row = (c: number) => Math.floor(c / lv.w);
  const mid = (c: number) => [col(c) + 0.5, row(c) + 0.5] as const;
  const filled = () => st.toys.filter((p, i) => p === lv.spots[i]).length;
  /** 読み上げ用：しろの まわりと のこりの おもちゃ */
  function where() {
    const around = [0, 1, 2, 3].map((d) => {
      const c = next(lv, st.at, d);
      const i = st.toys.indexOf(c);
      return `${MUKI[d]} ${c < 0 || lv.cell[c] === WALL || lv.cell[c] === OUT ? "かべ" : lv.cell[c] === CAT ? "ねこ" : i >= 0 ? toyName(lv.colors[i]) : "ゆか"}`;
    });
    const left = st.toys.flatMap((p, i) => {
      if (p === lv.spots[i]) return [];
      const [dx, dy] = [col(lv.spots[i]) - col(p), row(lv.spots[i]) - row(p)];
      const way = [dx ? `${dx > 0 ? "みぎ" : "ひだり"} ${dx > 0 ? dx : -dx}` : "", dy ? `${dy > 0 ? "した" : "うえ"} ${dy > 0 ? dy : -dy}` : ""].filter(Boolean).join("・");
      return [`${toyName(lv.colors[i])}（はこは ${way}）`];
    });
    return `へや ${n}。しろの まわり：${around.join("、")}。${left.length ? `のこり：${left.join("、")}。` : "ぜんぶ かたづいた。"}`;
  }
  const sync = (p: Partial<Ui> = {}) =>
    hooks.ui({ phase, moves: hist.length, filled: filled(), of: lv.colors.length, back: hist.length > 0 || !!redo, tip, tipTop: row(st.at) >= lv.h / 2, warn: warn >= 0, where: where(), ...p });
  /** ひとこと（ms たつと きえる。0 は きえない） */
  function say(t: string, ms = T.tip) {
    tip = t;
    window.clearTimeout(tipT);
    if (t && ms)
      tipT = window.setTimeout(() => {
        tip = "";
        sync();
      }, ms);
  }
  function kick() {
    if (!raf && art && !gone) raf = window.requestAnimationFrame(frame);
  }

  /* ───── 絵 ───── */

  const X = (c: number) => ox + col(c) * cs;
  const Y = (c: number) => oy + row(c) * cs;
  const walkable = (c: number) => c >= 0 && (lv.cell[c] === FLOOR || lv.cell[c] === CAT);
  /** へやの 中の かべ（まわり 8 マスに そとや はしが ない）は 家具 */
  function furniture(c: number) {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const [x, y] = [col(c) + dx, row(c) + dy];
        if (x < 0 || y < 0 || x >= lv.w || y >= lv.h || lv.cell[y * lv.w + x] === OUT) return false;
      }
    return true;
  }
  function sprite(g: CanvasRenderingContext2D, el: HTMLCanvasElement, x: number, y: number, w: number, flip = false) {
    const h = (w * el.height) / el.width;
    if (!flip) return g.drawImage(el, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    g.save();
    g.translate(Math.round(x + w), Math.round(y));
    g.scale(-1, 1);
    g.drawImage(el, 0, 0, Math.round(w), Math.round(h));
    g.restore();
  }
  function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }
  function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
    g.beginPath();
    g.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
    g.fill();
  }
  function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
    if (r <= 0.5) return;
    g.fillStyle = fill;
    g.strokeStyle = NAVY;
    g.lineWidth = Math.max(1, r / 5);
    g.beginPath();
    for (let j = 0; j < 8; j++) {
      const [a, rr] = [(j * Math.PI) / 4 - Math.PI / 2, j % 2 ? r * 0.38 : r];
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
  function label(g: CanvasRenderingContext2D, t: string, x: number, y: number, fill: string) {
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.strokeStyle = "#ffffff";
    g.lineWidth = Math.max(2, cs / 10);
    g.strokeText(t, x, y);
    g.fillStyle = fill;
    g.fillText(t, x, y);
  }
  /** はこの 前の ふち（おもちゃが 入ると、この 上に もう 1 回 かく） */
  function rim(g: CanvasRenderingContext2D, x: number, y: number, c: number) {
    const m = cs * 0.1;
    g.fillStyle = HEX[c];
    g.fillRect(x + m, y + cs * 0.64, cs - 2 * m, cs * 0.26);
    g.strokeStyle = NAVY;
    g.lineWidth = Math.max(1.5, cs / 22);
    g.strokeRect(x + m, y + cs * 0.64, cs - 2 * m, cs * 0.26);
  }
  function floorAt(g: CanvasRenderingContext2D, x: number, y: number, c: number) {
    const kind = ROOMS[n - 1].floor;
    const lw = Math.max(1, cs / 26);
    g.lineWidth = lw;
    if (kind === "tatami") {
      g.fillStyle = (col(c) + row(c)) % 2 ? "#e2e6b0" : "#e9ebc0";
      g.fillRect(x, y, cs, cs);
      g.strokeStyle = "rgb(150 150 90 / 0.22)";
      for (let k = 1; k < 6; k++) line(g, x + 2, y + (cs * k) / 6, x + cs - 2, y + (cs * k) / 6);
      g.strokeStyle = "rgb(110 110 50 / 0.5)";
      g.strokeRect(x + lw / 2, y + lw / 2, cs - lw, cs - lw);
    } else if (kind === "tile") {
      g.fillStyle = "#eef6fb";
      g.fillRect(x, y, cs, cs);
      g.strokeStyle = "rgb(120 160 190 / 0.45)";
      g.strokeRect(x + lw / 2, y + lw / 2, cs - lw, cs - lw);
      line(g, x + cs / 2, y, x + cs / 2, y + cs);
      line(g, x, y + cs / 2, x + cs, y + cs / 2);
    } else {
      g.fillStyle = "#f5e7cb";
      g.fillRect(x, y, cs, cs);
      g.strokeStyle = "rgb(170 120 60 / 0.3)";
      line(g, x, y + cs / 2, x + cs, y + cs / 2);
      line(g, x, y + cs, x + cs, y + cs);
      const j = (row(c) % 2) * 0.4 + 0.3;
      line(g, x + cs * j, y, x + cs * j, y + cs / 2);
      line(g, x + cs * (1.2 - j), y + cs / 2, x + cs * (1.2 - j), y + cs);
    }
  }
  /** うごかない もの（紙・ゆか・かべ・家具・からの はこ）は 1 まいに まとめて おく */
  function bakeBase() {
    const a = art;
    if (!a) return;
    a.base.width = cv.width;
    a.base.height = cv.height;
    const g = a.base.getContext("2d");
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.fillStyle = mqDark.matches ? "#eeede7" : "#fbfaf6";
    g.fillRect(0, 0, cv.width, cv.height);
    // 紙の 罫線
    g.strokeStyle = "rgb(110 150 215 / 0.18)";
    g.lineWidth = Math.max(1, dpr);
    for (let y = cs * 0.75; y < cv.height; y += cs * 0.75) line(g, 0, y, cv.width, y);
    const lw = Math.max(1.5, cs / 18);
    const set = FURNI_OF[ROOMS[n - 1].floor];
    for (let c = 0; c < lv.w * lv.h; c++) {
      const [x, y, k] = [X(c), Y(c), lv.cell[c]];
      if (k === FLOOR || k === CAT) floorAt(g, x, y, c);
      else if (k === WALL && furniture(c)) {
        floorAt(g, x, y, c);
        sprite(g, a.furni[set[(col(c) * 7 + row(c) * 3 + n) % set.length]], x + cs * 0.06, y + cs * 0.04, cs * 0.88);
      } else if (k === WALL) {
        // かべ：紙に えんぴつの ななめ線（となりの かべと つながる）
        g.save();
        g.beginPath();
        g.rect(x, y, cs, cs);
        g.clip();
        g.fillStyle = "#eef1f7";
        g.fillRect(x, y, cs, cs);
        g.strokeStyle = "rgb(80 100 150 / 0.32)";
        g.lineWidth = Math.max(1, cs / 32);
        for (let t = -cs; t < cs; t += cs / 4) line(g, x + t, y + cs, x + t + cs, y);
        g.restore();
      }
    }
    // かべと ゆかの さかい（紺の 線）
    g.strokeStyle = NAVY;
    g.lineWidth = lw;
    g.lineCap = "round";
    for (let c = 0; c < lv.w * lv.h; c++) {
      if (lv.cell[c] !== WALL || furniture(c)) continue;
      const [x, y] = [X(c), Y(c)];
      for (let d = 0; d < 4; d++) {
        const o = next(lv, c, d);
        if (!walkable(o) && !(o >= 0 && lv.cell[o] === WALL && furniture(o))) continue;
        if (d === 0) line(g, x, y, x + cs, y);
        else if (d === 1) line(g, x + cs, y, x + cs, y + cs);
        else if (d === 2) line(g, x, y + cs, x + cs, y + cs);
        else line(g, x, y, x, y + cs);
      }
    }
    // からの はこ（その 色。中に おもちゃの かげ）
    lv.spots.forEach((s, i) => {
      const [x, y, c] = [X(s), Y(s), lv.colors[i]];
      const m = cs * 0.1;
      g.fillStyle = mixHex(HEX[c], "#ffffff", 0.7);
      g.fillRect(x + m, y + m, cs - 2 * m, cs - 2 * m);
      g.strokeStyle = HEX[c];
      g.lineWidth = Math.max(2, cs / 14);
      g.strokeRect(x + m, y + m, cs - 2 * m, cs - 2 * m);
      g.globalAlpha = 0.28;
      sprite(g, a.toys[c], x + cs * 0.24, y + cs * 0.12, cs * 0.52);
      g.globalAlpha = 1;
      rim(g, x, y, c);
    });
  }
  /** おす 向きの やじるし（おもちゃの 上に） */
  function arrow(g: CanvasRenderingContext2D, x: number, y: number, d: Dir) {
    g.save();
    g.translate(x, y);
    g.rotate((d * Math.PI) / 2);
    g.fillStyle = "#3b5cc4";
    g.strokeStyle = "#ffffff";
    g.lineWidth = Math.max(2, cs / 14);
    g.beginPath();
    for (const [u, v] of [[-0.14, 0.34], [-0.14, -0.02], [-0.3, -0.02], [0, -0.42], [0.3, -0.02], [0.14, -0.02], [0.14, 0.34]]) g.lineTo(u * cs, v * cs);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
  }
  /** しめかざり（さいごの へやを かたづけた ごほうび） */
  function shime(g: CanvasRenderingContext2D, x: number, y: number) {
    g.save();
    g.translate(x, y);
    g.strokeStyle = "#c99a52";
    g.lineWidth = cs * 0.14;
    g.lineCap = "round";
    g.beginPath();
    g.arc(0, 0, cs * 0.3, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "#e2453c";
    g.fillRect(-cs * 0.1, cs * 0.22, cs * 0.2, cs * 0.26);
    g.fillStyle = "#ffffff";
    g.strokeStyle = NAVY;
    g.lineWidth = Math.max(1, cs / 30);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * cs * 0.1, cs * 0.26);
      g.lineTo(s * cs * 0.28, cs * 0.38);
      g.lineTo(s * cs * 0.15, cs * 0.44);
      g.lineTo(s * cs * 0.28, cs * 0.56);
      g.lineTo(s * cs * 0.08, cs * 0.5);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.fillStyle = "#f39a2b";
    dot(g, 0, -cs * 0.03, cs * 0.11);
    g.restore();
  }

  function draw(now = clock()) {
    const a = art;
    if (!a) return;
    const t0 = clock();
    const { g } = a;
    const q = mqCalm.matches;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.globalAlpha = 1;
    g.drawImage(a.base, 0, 0);
    const e = mv && !q ? Math.min(1, (now - mv.t0) / T.step) : 1;
    const ease = e * e * (3 - 2 * e);
    const at = (p: number, b: number) => [X(p) + (X(b) - X(p)) * ease, Y(p) + (Y(b) - Y(p)) * ease] as const;
    for (const c of dust) sprite(g, a.dust, X(c) + cs * 0.25, Y(c) + cs * 0.4, cs * 0.5);
    // ヒント（あるく みちの 点と 立つ 所。おす 向きの やじるしは おもちゃの 上に あとで）
    if (showHint) {
      const last = showHint.cells[showHint.cells.length - 1];
      g.fillStyle = "rgb(59 92 196 / 0.55)";
      for (const c of showHint.cells) if (c !== last) dot(g, X(c) + cs / 2, Y(c) + cs / 2, cs * 0.1);
      if (last !== undefined) {
        g.strokeStyle = "rgb(59 92 196 / 0.8)";
        g.lineWidth = Math.max(2, cs / 14);
        g.strokeRect(X(last) + cs * 0.12, Y(last) + cs * 0.12, cs * 0.76, cs * 0.76);
      }
    }
    // とおくを おした 所
    if (aim >= 0 && queue.length) {
      g.strokeStyle = "rgb(59 92 196 / 0.7)";
      g.lineWidth = Math.max(2, cs / 16);
      g.strokeRect(X(aim) + cs * 0.2, Y(aim) + cs * 0.2, cs * 0.6, cs * 0.6);
    }
    // へや 1 の はじめ：ボールから はこへ 点線
    if (n === 1 && !hist.length && phase === "play" && !getRec().cleared.includes(1)) {
      g.setLineDash([cs * 0.12, cs * 0.12]);
      g.strokeStyle = "rgb(226 69 60 / 0.8)";
      g.lineWidth = Math.max(2, cs / 14);
      line(g, X(st.toys[0]) + cs * 0.92, Y(st.toys[0]) + cs / 2, X(lv.spots[0]) + cs * 0.1, Y(lv.spots[0]) + cs / 2);
      g.setLineDash([]);
    }
    // おもちゃ（はこに 入ると 小さく、前の ふちの うしろに）
    g.font = `bold ${Math.round(cs * 0.42)}px ${a.font}`;
    st.toys.forEach((p, i) => {
      const c = lv.colors[i];
      const [x, y] = mv && mv.push === i ? at(mv.toys0[i], p) : [X(p), Y(p)];
      if (p === lv.spots[i] && e >= 1) {
        sprite(g, a.toys[c], x + cs * 0.17, y + cs * 0.06, cs * 0.66);
        rim(g, x, y, c);
        const tw = (now / 1000 + i * 0.7) % 2.4;
        if (!q && tw < 0.5) star(g, x + cs * 0.82, y + cs * 0.2, cs * 0.12 * Math.sin((tw / 0.5) * Math.PI), "#ffffff");
      } else sprite(g, a.toys[c], x + cs * 0.1, y + cs * 0.06, cs * 0.8);
      if (i === warn && phase === "play") label(g, "？", x + cs * 0.84, y + cs * 0.16, "#e2453c");
    });
    // ヒントの やじるし（おす 向き。はじめの うちは その 向きへ ゆれる）
    if (showHint) {
      const k = (now - showHint.t0) / T.hint;
      const nudge = q || k >= 1 ? 0 : Math.abs(Math.sin(k * Math.PI * 6)) * cs * 0.12;
      const tp = st.toys[showHint.toy];
      arrow(g, X(tp) + cs / 2 + [0, 1, 0, -1][showHint.d] * nudge, Y(tp) + cs / 2 + [-1, 0, 1, 0][showHint.d] * nudge, showHint.d);
    }
    // ねこ（ねている／となりに おもちゃが きて おきた）
    if (lv.cat >= 0) {
      const up = now - catT < T.cat;
      const hop = up && !q && now - catT < 480 ? Math.sin(((now - catT) / 240) * Math.PI) * cs * 0.08 : 0;
      sprite(g, up ? a.catUp : a.cat, X(lv.cat) + cs * 0.04, Y(lv.cat) + cs * 0.26 - Math.abs(hop), cs * 0.92);
      if (!up) {
        g.font = `${Math.round(cs * 0.26)}px ${a.font}`;
        g.globalAlpha = 0.6;
        label(g, "z", X(lv.cat) + cs * 0.76, Y(lv.cat) + cs * 0.18, NAVY);
        label(g, "z", X(lv.cat) + cs * 0.92, Y(lv.cat) + cs * 0.04, NAVY);
        g.globalAlpha = 1;
      }
    }
    // しろ（ほうきを もって。かたづいたら ぴょんぴょん）
    const [sx, sy0] = mv ? at(mv.at0, st.at) : [X(st.at), Y(st.at)];
    const party = phase !== "play" && now - clearT < 2400;
    const hop = party && !q ? Math.abs(Math.sin(((now - clearT) / 1000) * 7)) * cs * 0.16 : 0;
    const bump = now - bumpT < 220 && !q ? Math.sin(((now - bumpT) / 220) * Math.PI) * cs * 0.08 : 0;
    const [bx, by] = [bump * [0, 1, 0, -1][bumpD], bump * [-1, 0, 1, 0][bumpD]];
    const sy = sy0 - hop + by;
    const sweep = (mv && e < 1 ? Math.sin(e * Math.PI) * 0.5 : 0) + (party && !q ? Math.sin((now - clearT) / 90) * 0.3 : 0) + (!q && now - waveT < 600 ? Math.sin((now - waveT) / 70) * 0.4 : 0);
    g.save();
    g.translate(sx + bx + cs * (face > 0 ? 0.8 : 0.2), sy + cs * 0.4);
    g.rotate(-face * (0.3 + sweep));
    sprite(g, a.broom, -cs * 0.62 * (face > 0 ? 5.5 / 13 : 7.5 / 13), 0, cs * 0.62, face < 0);
    g.restore();
    const rb = getRec().cleared.includes(N) ? 1 : 0;
    sprite(g, (party || phase === "end" ? a.happy : a.shiro)[rb], sx + bx + cs * 0.06, sy - cs * 0.16, cs * 0.88, face < 0);
    // さいごの へや：しめかざり（かたづけた あとは ずっと）
    if (n === N && (phase !== "play" || rb)) shime(g, ox + (lv.w * cs) / 2, oy + cs * 0.45);
    // かたづいた ときの ひかりの おび
    if (phase !== "play" && !q && now - clearT < 1000) {
      const p = (now - clearT) / 1000;
      const gx = ox - cs * 2 + p * (lv.w + 4) * cs;
      const grad = g.createLinearGradient(gx - cs, 0, gx + cs, 0);
      grad.addColorStop(0, "rgb(255 255 255 / 0)");
      grad.addColorStop(0.5, "rgb(255 255 255 / 0.55)");
      grad.addColorStop(1, "rgb(255 255 255 / 0)");
      g.fillStyle = grad;
      g.fillRect(ox, oy, lv.w * cs, lv.h * cs);
    }
    // ポップ・ほこりの けむり・キラッ・紙ふぶき
    for (const f of fx) {
      const s = (now - f.t0) / 1000;
      if (s < 0) continue;
      const [x, y] = [ox + f.x * cs, oy + f.y * cs];
      if (f.k === "text") {
        g.globalAlpha = Math.max(0, 1 - s / (f.big ? 1.6 : 0.9));
        g.font = `bold ${Math.round(cs * (f.big ? 0.62 : 0.36))}px ${a.font}`;
        label(g, f.text ?? "", x, y - (q ? 0 : s * cs * 0.6), f.col);
      } else if (f.k === "puff") {
        g.globalAlpha = Math.max(0, 0.7 - s / 0.45);
        g.fillStyle = "#c3c9d8";
        for (let j = 0; j < 4; j++) dot(g, x + Math.cos(j * 1.6) * s * cs * 0.9, y + Math.sin(j * 1.6) * s * cs * 0.6 - s * cs * 0.3, cs * (0.1 + s * 0.2));
      } else if (f.k === "spark") {
        g.globalAlpha = 1;
        star(g, x, y - (q ? 0 : s * cs * 0.3), cs * 0.22 * Math.sin(Math.min(1, s / 0.7) * Math.PI), f.col);
      } else if (f.k === "x") {
        g.globalAlpha = Math.max(0, 1 - s / 0.45);
        g.strokeStyle = "#e2453c";
        g.lineWidth = Math.max(2, cs / 12);
        const r = cs * 0.16;
        line(g, x - r, y - r, x + r, y + r);
        line(g, x + r, y - r, x - r, y + r);
      } else {
        g.globalAlpha = Math.max(0, 1 - s / 1.6);
        g.fillStyle = f.col;
        g.save();
        g.translate(x + (f.vx ?? 0) * s * cs, y + ((f.vy ?? 0) * s + 4 * s * s) * cs);
        g.rotate(s * 9 + f.x);
        g.fillRect(-cs * 0.07, -cs * 0.035, cs * 0.14, cs * 0.07);
        g.restore();
      }
    }
    g.globalAlpha = 1;
    cost = Math.max(cost, clock() - t0);
  }

  function frame(now: number) {
    raf = 0;
    if (!art || gone || held || !seen || document.hidden) return;
    // あるいて いく（1 マスずつ）
    if (phase === "play" && queue.length && now - lastAuto >= walkMs) {
      lastAuto = now;
      const d = queue.shift();
      if (d !== undefined) step(d, "auto");
      if (!queue.length) aim = -1;
    }
    for (let j = fx.length - 1; j >= 0; j--) if (now - fx[j].t0 > (fx[j].k === "conf" || fx[j].big ? 1700 : 950)) fx.splice(j, 1);
    draw(now);
    const busy =
      (mv !== null && now - mv.t0 < T.step + 20) ||
      queue.length > 0 ||
      fx.length > 0 ||
      now - catT < T.cat + 50 ||
      now - bumpT < 260 ||
      now - waveT < 620 ||
      (showHint !== null && now - showHint.t0 < T.hint + 300) ||
      (phase !== "play" && now - clearT < 2500);
    if (busy && !raf) raf = window.requestAnimationFrame(frame);
  }

  /* ───── うごかす ───── */

  const pop = (x: number, y: number, text: string, color: string, big = false) => fx.push({ t0: clock(), k: "text", x, y, text, col: color, big });
  function bump(d: number) {
    bumpT = clock();
    bumpD = d;
    ring("pop", 0.16, [-10]);
    kick();
  }
  /** 1 歩（おもちゃが あれば おす）。auto（あるいて いく 途中）の ほかは、あるいて いくのを やめる */
  function step(d: Dir, src: "key" | "pad" | "swipe" | "tap" | "auto") {
    if (phase !== "play" || !art || listOpen) return false;
    if (src !== "auto") {
      queue = [];
      aim = -1;
    }
    if (d === 1 || d === 3) face = d === 1 ? 1 : -1;
    const r = move(lv, st, d);
    if (!r) {
      bump(d);
      return false;
    }
    hist.push(st);
    redo = null;
    const before = st;
    st = r.st;
    steps++;
    mv = { t0: clock(), at0: before.at, toys0: before.toys, push: r.push };
    showHint = null;
    if (tip && warn < 0) say("");
    if (dust.has(st.at)) {
      dust.delete(st.at);
      fx.push({ t0: clock(), k: "puff", x: col(st.at) + 0.5, y: row(st.at) + 0.65, col: "" });
      ring("swish", 0.12, [0]);
      if (!dust.size) {
        swept = true;
        const [x, y] = mid(st.at);
        pop(x, y - 0.6, "ピカピカ！", "#3b5cc4");
        for (let j = 0; j < 5; j++) fx.push({ t0: clock() + j * 70, k: "spark", x: x + Math.cos(j * 1.3) * 0.7, y: y + Math.sin(j * 1.3) * 0.5, col: "#fff6c9" });
        ring("chip", 0.22, [12, 16, 19], 0.06);
        hooks.live("ほこりを ぜんぶ はいた！");
      }
    }
    if (r.push >= 0) {
      const i = r.push;
      const c = lv.colors[i];
      const [inNow, was] = [st.toys[i] === lv.spots[i], before.toys[i] === lv.spots[i]];
      const [x, y] = mid(st.toys[i]);
      if (inNow) {
        ring("bell", 0.42, [SCALE[c]]);
        pop(x, y - 0.5, `${DO[c]}♪`, HEX[c]);
        for (let j = 0; j < 4; j++) fx.push({ t0: clock() + j * 60, k: "spark", x: x + [-0.4, 0.4, -0.3, 0.35][j], y: y + [-0.3, -0.35, 0.3, 0.25][j], col: HEX[c] });
        hooks.live(`${toyName(c)}が はこに 入った！ ${DO[c]}♪`);
      } else if (was) ring("pop", 0.22, [SCALE[c] - 5]);
      else ring("pluck", 0.16, [-12]);
      // ねこ：となりに おもちゃが きたら おきる
      if (lv.cat >= 0 && [0, 1, 2, 3].some((k) => next(lv, lv.cat, k) === st.toys[i])) {
        catT = clock();
        const [cx, cy] = mid(lv.cat);
        pop(cx, cy - 0.55, inNow ? "にゃ〜♪" : "にゃっ！", NAVY);
        ring("pop", 0.3, [16, 21], 0.08);
        hooks.live(inNow ? "ねこが よろこんだ！" : "ねこが おきちゃった！");
      }
      const w0 = warn;
      warn = stuckToy(lv, st.toys);
      if (warn >= 0 && w0 < 0) {
        say(WARN, 0);
        hooks.live(`${toyName(lv.colors[warn])}は もう はこに 入らないかも。もどすで もどろう。`);
      }
      if (solved(lv, st.toys)) clear();
    }
    sync();
    kick();
    return true;
  }
  function clear() {
    phase = "clear";
    queue = [];
    aim = -1;
    clearT = clock();
    say("");
    const moves = hist.length;
    const par = ROOMS[n - 1].par;
    const stars = starsOf(moves, par);
    const r = getRec();
    const first = !r.cleared.includes(n);
    const prev = r.best[n] ?? 0;
    const coin = r.paid.includes(n) ? 0 : 1;
    saveRec({
      v: 1,
      cleared: first ? [...r.cleared, n].sort((p, q) => p - q) : r.cleared,
      best: { ...r.best, [n]: prev ? Math.min(prev, moves) : moves },
      paid: coin ? [...r.paid, n].sort((p, q) => p - q) : r.paid,
    });
    if (!tracked) tracked = owe.track = true;
    owe.coin += coin;
    owe.unlock ||= n === N;
    end = { stars, moves, par, first, better: prev > 0 && moves < prev, coin, dust: swept, last: n === N };
    // ほこりも きえる・はこが キラキラ・紙ふぶき・ピカピカ！
    for (const c of dust) fx.push({ t0: clock() + 150, k: "puff", x: col(c) + 0.5, y: row(c) + 0.65, col: "" });
    dust.clear();
    lv.spots.forEach((s, i) => {
      for (let j = 0; j < 3; j++) fx.push({ t0: clock() + 120 + i * 140 + j * 90, k: "spark", x: col(s) + 0.5 + [-0.35, 0.4, 0][j], y: row(s) + [0.2, 0.3, -0.1][j], col: j === 2 ? "#ffffff" : HEX[lv.colors[i]] });
    });
    if (!mqCalm.matches)
      for (let j = 0; j < 30; j++) fx.push({ t0: clock() + 200, k: "conf", x: lv.w / 2 + Math.cos(j * 2.4) * 0.6, y: lv.h * 0.4, col: HEX[j % 8], vx: Math.cos(j * 2.4) * (1.2 + (j % 5) * 0.5), vy: -2.6 - (j % 7) * 0.35 });
    pop(lv.w / 2, lv.h * 0.42, n === N ? "よいおとしを！" : "ピカピカ！", n === N ? "#e2453c" : "#3b5cc4", true);
    // ねこも おきて よろこぶ
    if (lv.cat >= 0) {
      catT = clock() + 300;
      const [cx, cy] = mid(lv.cat);
      fx.push({ t0: clock() + 300, k: "text", x: cx, y: cy - 0.55, text: "にゃ〜♪", col: NAVY });
    }
    ring("chip", 0.4, [0, 4, 7, 12], 0.08);
    ring("bell", 0.28, lv.colors.map((c) => SCALE[c]), 0.12, 0.45);
    if (n === N) ring("box", 0.4, [...SCALE, 7, 12], 0.16, 1.1);
    hooks.live(`へや ${n}、かたづいた！ ほし ${stars}。${nb(moves, "て")}（めやす ${par}）。${coin ? "コイン プラス 1。" : ""}`);
    window.clearTimeout(showT);
    showT = window.setTimeout(() => {
      if (phase !== "clear") return;
      phase = "end";
      sync({ end });
      window.clearTimeout(payT);
      payT = window.setTimeout(pay, T.pay);
    }, T.show);
  }
  function pay() {
    window.clearTimeout(payT);
    const o = { ...owe };
    owe.track = owe.unlock = false;
    owe.coin = 0;
    if (o.track) track("osouji");
    if (o.coin) addCoins(o.coin);
    if (o.unlock) unlock("osouji");
  }
  function open(k: number, quiet = false) {
    n = Math.min(N, Math.max(1, Math.round(k)));
    lv = levels[n - 1] ??= parse(ROOMS[n - 1]);
    st = { at: lv.start, toys: lv.toys0 };
    hist = [];
    redo = null;
    dust = new Set(lv.dust);
    swept = false;
    phase = "play";
    listOpen = false;
    mv = null;
    queue = [];
    aim = -1;
    fx.length = 0;
    showHint = null;
    warn = -1;
    catT = -1e9;
    face = 1;
    end = null;
    window.clearTimeout(showT);
    // けっかを 見る 前に へやを かえた：ごほうびは すぐ
    if (owe.track || owe.coin || owe.unlock) {
      window.clearTimeout(payT);
      payT = window.setTimeout(pay, T.pay);
    }
    say(n === 1 && !getRec().cleared.includes(1) ? "やじるしで しろが うごくよ。ボールを おして、あかい はこへ！" : "", 0);
    layout();
    sync({ room: n, list: false, end: null });
    if (!quiet) hooks.live(`へや ${n}「${ROOMS[n - 1].name}」。おもちゃ ${nb(lv.colors.length, "こ")}。めやすは ${nb(ROOMS[n - 1].par, "て")}。`);
  }
  /** はじめから（すぐ あとの［もどす］で もどせる） */
  function restart() {
    if (!art || phase === "clear" || listOpen) return;
    const keep: Snap | null = phase === "play" && hist.length ? { st, hist, dust: new Set(dust), swept } : redo;
    open(n, true);
    redo = keep;
    fx.push({ t0: clock(), k: "puff", x: col(st.at) + 0.5, y: row(st.at) + 0.6, col: "" });
    ring("swish", 0.16, [0]);
    hooks.live(`はじめから。${keep ? "もどすで まえに もどれるよ。" : ""}`);
    sync();
    kick();
  }
  function undo() {
    if (!art || phase === "clear" || listOpen) return;
    queue = [];
    aim = -1;
    const prev = hist.pop();
    if (!prev && !redo) return bump(face > 0 ? 1 : 3);
    if (phase === "end") {
      phase = "play";
      end = null;
    }
    if (prev) {
      mv = { t0: clock(), at0: st.at, toys0: st.toys, push: st.toys.findIndex((p, j) => p !== prev.toys[j]) };
      st = prev;
    } else if (redo) {
      st = redo.st;
      hist = redo.hist;
      dust = redo.dust;
      swept = redo.swept;
      redo = null;
      mv = null;
    }
    showHint = null;
    warn = stuckToy(lv, st.toys);
    say(warn >= 0 ? WARN : "", 0);
    ring("pop", 0.18, [-3]);
    sync({ end: null });
    kick();
  }
  function doHint() {
    if (!art || phase !== "play" || listOpen) return;
    queue = [];
    aim = -1;
    const h = hint(lv, st);
    if (h === "stuck") {
      showHint = null;
      say("もう かたづかないみたい。［はじめから］ やりなおそう", 0);
      ring("pop", 0.2, [-5, -9], 0.12);
      hooks.live("もう かたづかないみたい。はじめから やりなおそう。");
    } else if (typeof h === "object") {
      const cells: number[] = [];
      let c = st.at;
      for (const d of h.path) cells.push((c = next(lv, c, d)));
      showHint = { t0: clock(), cells, toy: h.toy, d: h.d };
      const t = `${toyName(lv.colors[h.toy])}を ${MUKI[h.d]}へ おそう`;
      say(`ヒント：${t}`);
      ring("swish", 0.18, [5]);
      hooks.live(`ヒント。${h.path.length ? `${nb(h.path.length, "ほ")} あるいて、` : ""}${t}。あと おす のは ${nb(h.pushes, "かい")}。`);
    }
    sync();
    kick();
  }
  /** あそぶ所の 画面の 座標 → マス（そとなら -1） */
  function cellAt(x: number, y: number) {
    const r = cv.getBoundingClientRect();
    const [px, py] = [((x - r.left) * cv.width) / Math.max(1, r.width), ((y - r.top) * cv.height) / Math.max(1, r.height)];
    const [cx, cy] = [Math.floor((px - ox) / cs), Math.floor((py - oy) / cs)];
    return cx < 0 || cy < 0 || cx >= lv.w || cy >= lv.h ? -1 : cy * lv.w + cx;
  }
  function tap(x: number, y: number) {
    if (phase !== "play" || !art || listOpen) return;
    const c = cellAt(x, y);
    if (c < 0) return;
    // しろを おすと ほうきで さっさっ・ねこを おすと おきる
    if (c === st.at || c === lv.cat) {
      if (c === st.at) waveT = clock();
      else {
        catT = clock();
        const [cx, cy] = mid(c);
        pop(cx, cy - 0.55, "にゃ？", NAVY);
      }
      ring(c === st.at ? "swish" : "pop", 0.2, c === st.at ? [0, 4] : [16, 21], 0.12);
      return kick();
    }
    const [dx, dy] = [col(c) - col(st.at), row(c) - row(st.at)];
    if (Math.abs(dx) + Math.abs(dy) === 1) return void step((dx ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0) as Dir, "tap");
    const i = st.toys.indexOf(c);
    const goal = i >= 0 ? [0, 1, 2, 3].map((d) => next(lv, c, d)).filter((p) => p >= 0 && lv.cell[p] === FLOOR && !st.toys.includes(p)) : lv.cell[c] === FLOOR ? [c] : [];
    const path = goal.length ? walk(lv, st, goal) : null;
    if (!path?.length) {
      fx.push({ t0: clock(), k: "x", x: col(c) + 0.5, y: row(c) + 0.5, col: "" });
      ring("pop", 0.14, [-12]);
      return kick();
    }
    queue = path;
    aim = i >= 0 ? -1 : c;
    lastAuto = clock();
    const d = queue.shift();
    if (d !== undefined) step(d, "auto");
    kick();
  }

  function layout() {
    if (!art) return;
    const r = cv.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const [pw, ph] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    if (pw !== cv.width || ph !== cv.height) {
      cv.width = pw;
      cv.height = ph;
    }
    cs = Math.max(4, Math.floor(Math.min(pw / lv.w, ph / lv.h)));
    ox = Math.floor((pw - cs * lv.w) / 2);
    oy = Math.floor((ph - cs * lv.h) / 2);
    reBake();
  }
  function reBake() {
    bakeBase();
    draw();
  }
  const onVis = () => !document.hidden && kick();
  mqDark.addEventListener?.("change", reBake);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", pay);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => layout());

  return {
    /** 章が 近づいた：絵を 用意して 1 まい 描く */
    near() {
      if (art || gone) return;
      const g = cv.getContext("2d");
      if (!g) return;
      art = {
        g,
        base: document.createElement("canvas"),
        font: getComputedStyle(cv).fontFamily || "sans-serif",
        toys: TOYS_ART.map((rows, c) => bake(rows, { c: HEX[c], d: mixHex(HEX[c], NAVY, 0.35), l: mixHex(HEX[c], "#ffffff", 0.55) })),
        furni: FURNI.map((rows) => bake(rows)),
        cat: bake(CAT_ART),
        catUp: bake(CAT_UP),
        dust: bake(DUST),
        shiro: [bake(SPRITES.shiro), rainbowOf(SPRITES.shiro)],
        happy: [bake(HAPPY), rainbowOf(HAPPY)],
        broom: bake(SPRITES.houki),
      };
      ro?.observe(cv);
      open(firstRoom(getRec()), true);
      hooks.ui({ ready: true });
      document.fonts?.load(`12px ${art.font}`, "ドレミファソラシ♪にゃっ〜！ピカピカよいおとしを？z").then(reBake, () => {});
    },
    visible(v: boolean) {
      seen = v;
      kick();
    },
    hold(v: boolean) {
      held = v;
      kick();
    },
    open(k: number) {
      if (art && isOpen(getRec(), k)) open(k);
    },
    list(v: boolean) {
      if (!art || (v && phase === "clear")) return;
      listOpen = v;
      queue = [];
      hooks.ui({ list: v });
    },
    next() {
      if (art && n < N && isOpen(getRec(), n + 1)) open(n + 1);
    },
    prev() {
      if (art && n > 1 && isOpen(getRec(), n - 1)) open(n - 1);
    },
    /** やじるし（rep：キーを おしつづけて いる） */
    press(d: Dir, rep: boolean, src: "key" | "pad" | "swipe") {
      if (rep && clock() - lastKey < 95) return;
      lastKey = clock();
      step(d, src);
    },
    tap,
    undo,
    restart,
    hint: doHint,
    /** 1 マスの 大きさ（画面の 点） */
    cellPx: () => cs / dpr,
    destroy() {
      pay();
      gone = true;
      art = null;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(showT);
      window.clearTimeout(payT);
      window.clearTimeout(tipT);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", reBake);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", pay);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          state: () => ({ room: n, phase, at: st.at, toys: [...st.toys], spots: [...lv.spots], colors: [...lv.colors], cat: lv.cat, w: lv.w, h: lv.h, moves: hist.length, steps, dust: [...dust], swept, warn, tip, wave: Math.round(clock() - waveT), queue: queue.length, raf: raf > 0, seen, held, ready: !!art, list: listOpen, rec: getRec(), owe: { ...owe }, tracked, end, cs, dpr }),
          room: (k: number) => (art ? (open(k), n) : -1),
          /** いまから いちばん 少ない 手数で かたづける（1 マスずつ うごく。音は 出さない） */
          solve() {
            const sol = phase === "play" ? solve(lv, st, 1_500_000) : null;
            if (!sol) return null;
            hush = true;
            queue = sol;
            lastAuto = 0;
            kick();
            window.setTimeout(() => (hush = false), sol.length * walkMs + 400);
            return sol.length;
          },
          fast: (ms = 40) => (walkMs = ms),
          go: (d: Dir) => step(d, "key"),
          hint: doHint,
          /** マスの まん中の 画面の 座標（本物の 指・マウスで おす 用） */
          xy(c: number) {
            const r = cv.getBoundingClientRect();
            const k = r.width / Math.max(1, cv.width);
            return [r.left + (X(c) + cs / 2) * k, r.top + (Y(c) + cs / 2) * k];
          },
          /** 1 コマを 描く 時間（ミリ秒） */
          bench(k = 60) {
            const t0 = clock();
            for (let i = 0; i < k; i++) draw();
            return (clock() - t0) / k;
          },
          /** いちばん 長かった 1 コマ（ミリ秒。読むと 0 に もどる） */
          cost() {
            const c = cost;
            cost = 0;
            return c;
          },
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面 ───── */

const KEYS: Record<string, Dir> = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3 };
/** やじるしの ならび（うえ・ひだり・した・みぎ） */
const PAD: readonly Dir[] = [0, 3, 2, 1];

export function SecretOsouji() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  const touch = useRef<{ id: number; x: number; y: number; t: number; moved: boolean } | null>(null);
  const holdT = useRef(0);
  const lastPad = useRef(-1e9);
  /** キーで あそんでいる（けっかの 札・へやの 一覧へ フォーカスを うつす） */
  const kbUse = useRef(false);

  useEffect(() => {
    const [cv, stage] = [cvRef.current, stageRef.current];
    if (!cv || !stage) return;
    const g = createGame(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), live: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)) });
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
    // 章が 近づいたら（手が あいた ときに）描く・あそぶ所が かくれたら 止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : window.setTimeout(g.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.isIntersecting && e.intersectionRatio > 0.05), { threshold: [0, 0.06, 0.4] })];
    const t = typeof IntersectionObserver === "undefined" ? window.setTimeout(() => (g.near(), g.visible(true)), 0) : 0;
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuOsouji = g.dev;
    return () => {
      off();
      window.clearInterval(poll);
      window.clearTimeout(t);
      window.clearTimeout(holdT.current);
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuOsouji;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // けっかの 札：見える 所へ（キーで あそんで いたら フォーカスも）
  useEffect(() => {
    const el = resRef.current;
    if (!ui.end || !el) return;
    if (kbUse.current) (el.querySelector<HTMLButtonElement>(".hm-btn--main") ?? el).focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.end]);
  // へやの 一覧：キーで ひらいたら いまの へやへ
  useEffect(() => {
    if (ui.list && kbUse.current) listRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  }, [ui.list]);

  const act = (e: ReactMouseEvent, f: (g: Game) => unknown, focusStage = false) => {
    kbUse.current = e.detail === 0;
    primeAudio();
    if (gameRef.current) f(gameRef.current);
    if (focusStage && kbUse.current) window.requestAnimationFrame(() => stageRef.current?.focus({ preventScroll: true }));
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    kbUse.current = false;
    primeAudio();
    if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture?.(e.pointerId);
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: clock(), moved: false };
  };
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = touch.current;
    if (!p || p.id !== e.pointerId) return;
    const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
    const cell = gameRef.current?.cellPx() ?? 40;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < (p.moved ? cell * 0.8 : Math.min(22, cell * 0.45))) return;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved = true;
    gameRef.current?.press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0, false, "swipe");
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = touch.current;
    if (!p || p.id !== e.pointerId) return;
    touch.current = null;
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    if (!p.moved && clock() - p.t < 600) gameRef.current?.tap(e.clientX, e.clientY);
  };
  const lost = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (touch.current?.id === e.pointerId) touch.current = null;
  };
  const padDown = (d: Dir) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    kbUse.current = false;
    primeAudio();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    lastPad.current = clock();
    gameRef.current?.press(d, false, "pad");
    window.clearTimeout(holdT.current);
    // おしたままなら つづけて あるく
    const rep = () => {
      gameRef.current?.press(d, false, "pad");
      holdT.current = window.setTimeout(rep, 150);
    };
    holdT.current = window.setTimeout(rep, 380);
  };
  const padUp = () => {
    window.clearTimeout(holdT.current);
    lastPad.current = clock();
    if (!audioReady()) primeAudio();
  };
  // やじるしを キー・読み上げで おした（指・マウスは padDown で もう うごいた）
  const padClick = (d: Dir) => () => {
    if (clock() - lastPad.current < 700) return;
    kbUse.current = true;
    primeAudio();
    gameRef.current?.press(d, false, "pad");
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    const tg = e.target as HTMLElement;
    if (!g || e.altKey || e.ctrlKey || e.metaKey || !tg.closest(".hs-ok-stage, .hs-ok-pad, .hs-ok-tools")) return;
    const d = KEYS[e.code] ?? KEYS[e.key];
    const f = d !== undefined ? () => g.press(d, e.repeat, "key") : e.code === "KeyZ" || e.key === "Backspace" ? g.undo : e.code === "KeyR" ? g.restart : e.code === "KeyH" ? g.hint : null;
    if (!f) return;
    e.preventDefault();
    kbUse.current = true;
    primeAudio();
    f();
  };
  const listKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    gameRef.current?.list(false);
    nameRef.current?.focus();
  };

  const k = ui.room || firstRoom(rec);
  const room = ROOMS[k - 1];
  const mine = rec.best[k];
  const got = mine ? starsOf(mine, room.par) : 0;
  const play = ui.ready && ui.phase === "play" && !ui.list;
  const r = ui.end;
  const canNext = k < N && isOpen(rec, k + 1);
  const total = ROOMS.reduce((s, x, i) => s + (rec.best[i + 1] ? starsOf(rec.best[i + 1], x.par) : 0), 0);

  return (
    <section className="hm-sec hs-ok" aria-labelledby="hs-ok-h">
      <div className="hm-wrap">
        <h2 id="hs-ok-h" className="hm-h2 px-title">
          しろの<wbr />おおそうじ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"おもちゃを おして、"}</span>
          <span className="keep">{"おなじ 色の はこに しまおう。"}</span>
        </p>

        <div className="hs-ok-game" onKeyDown={key}>
          <div className="hs-ok-box">
            <div className="hs-ok-hud">
              <button type="button" className="hs-ok-nav" aria-label="まえの へや" aria-disabled={k <= 1 || !ui.ready || undefined} onClick={(e) => act(e, (g) => g.prev())}>
                <i aria-hidden="true" />
              </button>
              <button ref={nameRef} type="button" className="hs-ok-name" aria-expanded={ui.list} onClick={(e) => act(e, (g) => g.list(!ui.list))}>
                <b>
                  <span className="keep">{`へや ${k}`}</span> <span className="keep">{room.name}</span>
                </b>
                <small>
                  <span aria-hidden="true">{`${starText(got)} えらぶ ▾`}</span>
                  <span className="sr-only">{`${got ? `ほし ${got}` : "未達成"}。へやを えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-ok-nav is-next" aria-label="つぎの へや" aria-disabled={!canNext || !ui.ready || undefined} onClick={(e) => act(e, (g) => g.next())}>
                <i aria-hidden="true" />
              </button>
            </div>
            {ui.list && (
              <div ref={listRef} className="hs-ok-list" role="group" aria-label="へやを えらぶ" onKeyDown={listKey}>
                <p className="hs-ok-lh">
                  <span className="keep">{`かたづけた へや ${rec.cleared.length}/${N}`}</span> <span className="keep">{`★ ${total}/${N * 3}`}</span>
                </p>
                <div className="hs-ok-ids">
                  {ROOMS.map((x, i) => {
                    const j = i + 1;
                    const ok = isOpen(rec, j);
                    const b = rec.best[j];
                    const s = b ? starsOf(b, x.par) : 0;
                    return (
                      <button
                        key={j}
                        type="button"
                        className={b ? "is-done" : undefined}
                        aria-current={j === k || undefined}
                        aria-disabled={!ok || undefined}
                        aria-label={`へや ${j} ${x.name}。${b ? `ピカピカ、ほし ${s}` : ok ? "未達成" : "かぎが かかっている（まえの へやを かたづけると ひらく）"}`}
                        onClick={(e) => ok && act(e, (g) => g.open(j), true)}
                      >
                        <b>{j}</b>
                        {ok ? (
                          <small aria-hidden="true">{starText(s)}</small>
                        ) : (
                          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                            <path d="M8 11V8a4 4 0 0 1 8 0v3M6 11h12v9H6z" />
                          </svg>
                        )}
                        {b ? (
                          <i className="hs-ok-stamp" aria-hidden="true">
                            ピカピカ
                          </i>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div
              ref={stageRef}
              className={`hs-ok-stage is-${ui.phase}`}
              hidden={ui.list}
              tabIndex={0}
              role="group"
              aria-label="おおそうじの へや（矢印キーで しろが うごく）"
              aria-describedby="hs-ok-where"
              onPointerDown={down}
              onPointerMove={drag}
              onPointerUp={up}
              onPointerCancel={lost}
              onLostPointerCapture={lost}
              onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={`へや ${k}「${room.name}」の 絵。おもちゃ ${nb(ui.of, "こ")}、はこに 入ったのは ${nb(ui.filled, "こ")}`} />
              {ui.tip && ui.phase === "play" && (
                <p className={`hs-ok-tip${ui.tipTop ? " is-top" : ""}${ui.warn ? " is-warn" : ""}`} aria-hidden="true">
                  {ui.tip}
                </p>
              )}
            </div>
            <div className={`hs-ok-tools${ui.warn && ui.phase === "play" ? " is-warn" : ""}`}>
              <button type="button" className="is-undo" aria-disabled={!ui.back || ui.phase === "clear" || ui.list || undefined} onClick={(e) => act(e, (g) => g.undo())}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d="M9 4 4 9l5 5M4 9h10a6 6 0 0 1 0 12h-4" />
                </svg>
                もどす
              </button>
              <button type="button" aria-disabled={!ui.ready || ui.phase === "clear" || ui.list || (!ui.moves && ui.phase === "play") || undefined} onClick={(e) => act(e, (g) => g.restart())}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d="M4 12a8 8 0 1 0 2.6-5.9M4 3v5h5" />
                </svg>
                <span>
                  はじめ<wbr />から
                </span>
              </button>
              <button type="button" className="is-hint" aria-disabled={!play || undefined} onClick={(e) => act(e, (g) => g.hint())}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z" />
                </svg>
                ヒント
              </button>
            </div>
          </div>

          <div className="hs-ok-side">
            {r ? (
              <div ref={resRef} className="hs-ok-res" role="group" aria-labelledby="hs-ok-res-t" tabIndex={-1}>
                <p id="hs-ok-res-t" className="hs-ok-res-t px-title">
                  {r.last ? (
                    <>
                      <span className="keep">おおそうじ、</span>
                      <span className="keep">ぜんぶ おわり！</span>
                    </>
                  ) : (
                    <>
                      <span className="keep">{`へや ${k}、`}</span>
                      <span className="keep">ピカピカ！</span>
                    </>
                  )}
                </p>
                <p className="hs-ok-big" role="img" aria-label={`ほし ${r.stars}`}>
                  {starText(r.stars)}
                </p>
                <p className="hs-ok-num">
                  <span className="keep">{nb(r.moves, "て")}</span> <span className="keep">{`（めやす ${nb(r.par, "て")}）`}</span>
                </p>
                <p className="hs-ok-tags">
                  {r.first && <em>はじめての かたづけ！</em>}
                  {r.moves <= r.par && <em>めやす どおり！</em>}
                  {r.better && <em>てかずが へった！</em>}
                  {r.dust && <em>ほこりも ぜんぶ！</em>}
                  {r.last && <em>しろも おおよろこび！</em>}
                  {r.coin > 0 && <span className="keep">コイン +1</span>}
                </p>
                <div className="hs-ok-res-b">
                  {canNext ? (
                    <button type="button" className="hm-btn hm-btn--main" onClick={(e) => act(e, (g) => g.next(), true)}>
                      つぎの へや
                    </button>
                  ) : (
                    <button type="button" className="hm-btn hm-btn--main" onClick={(e) => act(e, (g) => g.list(true))}>
                      へやを えらぶ
                    </button>
                  )}
                  <button type="button" className="hm-btn" onClick={(e) => act(e, (g) => g.restart(), true)}>
                    もういちど
                  </button>
                </div>
              </div>
            ) : (
              <div className="hs-ok-pad" role="group" aria-label="しろを うごかす ボタン">
                <p className="hs-ok-count" aria-hidden="true">
                  <b>{ui.moves}</b>
                  <small>{`めやす ${room.par}`}</small>
                </p>
                <p className="hs-ok-left" aria-hidden="true">
                  <b>{`${ui.filled}/${ui.of}`}</b>
                  <small>はこ</small>
                </p>
                {PAD.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`is-${d}`}
                    aria-label={`${MUKI[d]}へ`}
                    aria-disabled={!play || undefined}
                    onPointerDown={padDown(d)}
                    onPointerUp={padUp}
                    onPointerCancel={padUp}
                    onLostPointerCapture={padUp}
                    onClick={padClick(d)}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                      <path d="M12 4 4 13h5v7h6v-7h5z" />
                    </svg>
                  </button>
                ))}
              </div>
            )}
            <p className="hs-ok-note">
              <span className="keep">おもちゃは おすだけ。</span>
              <span className="keep">ひっぱれないよ。</span>
              <span className="keep">こまったら［もどす］か</span>
              <span className="keep">［ヒント］。</span>
            </p>
            <SoundSwitch />
            <p className="hs-ok-keys">
              <span className="keep">キーボード：</span>
              <span className="keep">矢印か W・A・S・D で あるく・</span>
              <span className="keep">Z もどす・</span>
              <span className="keep">R はじめから・</span>
              <span className="keep">H ヒント</span>
            </p>
          </div>
        </div>
        <p id="hs-ok-where" className="sr-only">
          {ui.where}
        </p>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
