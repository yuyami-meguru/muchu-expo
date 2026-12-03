"use client";

/*
 * 白紙リバーシ（ひみつのホーム）。v0.44.0（2026-12-03 ユーザー「14 周目も足す」）
 * 白い紙に えんぴつで ひいた 8 × 8 の盤で、白い紙（しろ）と バンダナの色の紙（あなた）を めくり合う。さいごに多いほうの勝ち
 * - しろと 対戦（つよさ 3 つ）と、ふたりで（1 台を 2 人で）。色は 8 色から。さきに置く人は選べて、［もう一回］のたびに かわる
 * - 置くと、はさんだ紙が 近い順に 1 まいずつ めくれて、数も 1 つずつ かわる（動きを減らす設定では いっぺんに）。さいごに置いた所に 赤えんぴつの丸
 * - ［置ける所を 出す］（はじめは 出す）。置ける所がなければ パス（盤の上の札と しろのことばで知らせて、ひとりでに つぎへ）。どちらも置けなければ おしまい
 * - ［ひとつ もどす］：やさしい・ふつうと、ふたりで のとき（つよい では もどせない。ボタンの下にも そう書く）。［やめる］と Esc は、たしかめてから
 * - しろの考え方（think。しろの番が来てから、盤だけを見て考える）：やさしい＝でたらめ（たくさん めくれる所を少し好む。5 回に 1 回は うっかり、わるい所に）／
 *   ふつう＝マスの値打ちで 2 手先まで（まよって、ときどき まちがえる）／つよい＝置ける所の数なども見て 4 手先まで、のこり 8 マスからは さいごまで。長くても 240 ミリ秒
 * - しろとの 1 回が終わって、けっかが出て 0.6 秒後（それより早くページを離れたら、そのとき）：
 *   きょうのおねがい track("reversi")。つよい に勝ったら、ひみつ「リバーシ名人」unlock("reversi")
 * - 記録はその端末だけ（localStorage の muchu-reversi。{ v: 1, plays: しろと さいごまで あそんだ回数, wins: { easy, normal, hard }, color: 0〜7 }）。
 *   読めない・書けないブラウザでも遊べる。とちゅうの盤は残さない
 * - 音（［音を出す］の人だけ）：置く・めくれる（だんだん高く）・角・パス・けっか
 * - 動かすのは、しろの番・めくれるあいだ・パスの setTimeout だけ（人の番は タイマーなし）。ほかのタブへ移る・［やめる］を たしかめているあいだは止める
 * - 確かめる用（手元の画面だけ）：window.__muchuReversi（set で盤を決める・near で あと 1 手・ai で AI に置かせる・auto・level・fast・peek）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-reversi.css";

/* ───── 押したとき・時計の中だけで呼ぶ道具（乱数・時刻・画面の設定・音） ───── */

const rand = () => Math.random();
const now = () => performance.now();
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DEV = process.env.NODE_ENV !== "production";
/** 音を鳴らす（［音を出す］の人だけ）。ns は高さ（ド＝0）。gap 秒ずつ ずらす・at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
/** バンダナの 8 色（ドレミファソラシドの順）と、その名前 */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLORS = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;

/* ───── 決まり（盤は 10 × 10。まわりの 1 マスは 3＝盤の外。0＝空き・1＝色の紙・2＝白い紙） ───── */

type Side = 1 | 2;
type Board = Int8Array;
type Level = "easy" | "normal" | "hard";
const SQ: readonly number[] = Array.from({ length: 64 }, (_, i) => 11 + (i >> 3) * 10 + (i & 7));
const RAY = [-11, -10, -9, -1, 1, 9, 10, 11] as const;
const CORNERS: readonly number[] = [11, 18, 81, 88];
const foeOf = (s: Side) => (3 - s) as Side;
function newBoard(): Board {
  const b = new Int8Array(100).fill(3);
  for (const p of SQ) b[p] = 0;
  b[44] = b[55] = 2;
  b[45] = b[54] = 1;
  return b;
}
/** s が p に置いたら めくれるマス（置けなければ空） */
function flipsOf(b: Board, p: number, s: Side): number[] {
  const out: number[] = [];
  if (b[p]) return out;
  for (const d of RAY) {
    const n = out.length;
    let q = p + d;
    for (; b[q] === 3 - s; q += d) out.push(q);
    if (b[q] !== s) out.length = n;
  }
  return out;
}
const movesOf = (b: Board, s: Side) => SQ.filter((p) => flipsOf(b, p, s).length > 0);
const countOf = (b: Board, s: Side) => SQ.reduce((n, p) => n + (b[p] === s ? 1 : 0), 0);

/* ───── しろの考え方 ───── */

/** マスの値打ち（左上の 4 × 4。ほかは鏡うつし） */
const Q4 = [100, -22, 12, 6, -22, -44, -4, -3, 12, -4, 4, 1, 6, -3, 1, 1];
const WORTH = new Int16Array(100);
for (const p of SQ) WORTH[p] = Q4[Math.min(Math.floor(p / 10) - 1, 8 - Math.floor(p / 10)) * 4 + Math.min((p % 10) - 1, 8 - (p % 10))];
/** 調べる順（値打ちの高い順） */
const ORDER = [...SQ].sort((a, b) => WORTH[b] - WORTH[a]);
/** 読む深さ・さいごまで読む のこりのマス・まよい（点のゆれ）・置ける所の数と 外がわの数の重み */
const BRAIN = { normal: { depth: 2, end: 0, jit: 50, mob: 0, rim: 0 }, hard: { depth: 4, end: 8, jit: 20, mob: 9, rim: 2 } };
/** 考えてよい時間（ミリ秒） */
const LIMIT = 240;
/** 読むための盤・めくったマスの記録・空きマス・しめきり */
const B = new Int8Array(100);
const turnedAt = new Uint8Array(4096);
let top = 0;
let open: number[] = [];
let mind = BRAIN.hard;
let seen = 0;
let due = 0;
let late = false;

/** 読むための盤に置く（めくった数を返す。0 なら置けない） */
function put(p: number, s: number) {
  const from = top;
  for (let k = 0; k < 8; k++) {
    const d = RAY[k];
    let q = p + d;
    if (B[q] !== 3 - s) continue;
    do q += d;
    while (B[q] === 3 - s);
    if (B[q] !== s) continue;
    for (q -= d; q !== p; q -= d) {
      B[q] = s;
      turnedAt[top++] = q;
    }
  }
  if (top > from) B[p] = s;
  return top - from;
}
function takeBack(p: number, s: number, n: number) {
  B[p] = 0;
  while (n-- > 0) B[turnedAt[--top]] = 3 - s;
}
/** 盤の点（s から見て）：マスの値打ち（角がうまったら、となりは ふつうのマス）・置ける所の数・外がわに出ている数 */
function judge(s: number) {
  let v = 0;
  for (const p of SQ) if (B[p]) v += B[p] === s ? WORTH[p] : -WORTH[p];
  for (const c of CORNERS) {
    if (!B[c]) continue;
    const dx = c % 10 === 1 ? 1 : -1;
    const dy = c < 50 ? 10 : -10;
    for (const q of [c + dx, c + dy, c + dx + dy]) if (B[q]) v += (B[q] === s ? 1 : -1) * ((B[q] === B[c] ? 14 : 0) - WORTH[q]);
  }
  if (!mind.mob) return v;
  let m = 0;
  let rim = 0;
  for (const p of open) {
    if (B[p]) continue;
    let mine = 0;
    let his = 0;
    for (let k = 0; k < 8; k++) {
      const d = RAY[k];
      let q = p + d;
      const x = B[q];
      if (x === 0 || x === 3) continue;
      rim += x === s ? -1 : 1;
      if (x === s ? his : mine) continue;
      do q += d;
      while (B[q] === x);
      if (B[q] !== 3 - x) continue;
      if (x === s) his = 1;
      else mine = 1;
    }
    m += mine - his;
  }
  return v + m * mind.mob + rim * mind.rim;
}
/** s の番の、いちばんよい点（アルファ・ベータ法） */
function search(s: number, depth: number, a: number, z: number, passed: boolean): number {
  if ((++seen & 255) === 0 && now() > due) late = true;
  if (late) return 0;
  if (depth <= 0) return judge(s);
  let any = false;
  for (const p of open) {
    if (B[p]) continue;
    const n = put(p, s);
    if (!n) continue;
    any = true;
    const v = -search(3 - s, depth - 1, -z, -a, false);
    takeBack(p, s, n);
    if (late) return 0;
    if (v > a) a = v;
    if (a >= z) return a;
  }
  if (any) return a;
  // どちらも置けない＝おしまい（まい数の差が点）
  if (passed) return SQ.reduce((d, p) => d + (B[p] ? (B[p] === s ? 1000 : -1000) : 0), 0);
  return -search(3 - s, depth, -z, -a, true);
}
/** s の置くマスを決める（浅い読みから、だんだん深く。時間が来たら、そこまでの いちばん） */
function think(b: Board, s: Side, level: Level): number {
  const moves = movesOf(b, s);
  if (level === "easy") {
    if (rand() < 0.2) return moves.reduce((x, p) => (WORTH[p] < WORTH[x] ? p : x), moves[0]);
    const w = moves.map((p) => 1 + 0.3 * flipsOf(b, p, s).length);
    let r = rand() * w.reduce((x, y) => x + y, 0);
    return moves.find((_, i) => (r -= w[i]) < 0) ?? moves[0];
  }
  if (moves.length < 2) return moves[0];
  mind = BRAIN[level];
  B.set(b);
  top = 0;
  seen = 0;
  late = false;
  due = now() + LIMIT;
  open = ORDER.filter((p) => !B[p]);
  let list = open.filter((p) => moves.includes(p)).map((p) => ({ p, j: (rand() * 2 - 1) * mind.jit, v: 0 }));
  let best = list[0].p;
  const max = open.length <= mind.end ? open.length : mind.depth;
  for (let d = 2; d <= max; d++) {
    let most = -1e9;
    let cand = best;
    for (const x of list) {
      const n = put(x.p, s);
      x.v = x.j - search(3 - s, d - 1, -1e9, x.j - most, false);
      takeBack(x.p, s, n);
      if (late) return best;
      if (x.v > most) {
        most = x.v;
        cand = x.p;
      }
    }
    best = cand;
    list = [...list].sort((x, y) => (y.p === cand ? 1e9 : y.v) - (x.p === cand ? 1e9 : x.v));
  }
  return best;
}

/* ───── 記録（localStorage の muchu-reversi） ───── */

const KEY = "muchu-reversi";
type Rec = { v: 1; plays: number; wins: Record<Level, number>; color: number };
const EMPTY: Rec = { v: 1, plays: 0, wins: { easy: 0, normal: 0, hard: 0 }, color: 0 };
let rec: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n > 0 ? Math.min(99_999, n) : 0);

function loadRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { plays?: unknown; wins?: Partial<Record<Level, unknown>> | null; color?: unknown } | null;
    if (!o || typeof o !== "object") return EMPTY;
    const w = o.wins && typeof o.wins === "object" ? o.wins : {};
    return { v: 1, plays: num(o.plays), wins: { easy: num(w.easy), normal: num(w.normal), hard: num(w.hard) }, color: num(o.color) < DYES.length ? num(o.color) : 0 };
  } catch {
    return EMPTY;
  }
}
const getRec = () => (rec ??= loadRec());
function saveRec(next: Rec) {
  rec = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  recSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    rec = loadRec();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => EMPTY);

/* ───── ドット絵（しろの顔・えんぴつの線・丸い紙） ───── */

/** しろ（sprites.tsx の shiro。顔の 7 段だけ かえる。c は ほっぺ） */
const faceOf = (s: string) => [...SPRITES.shiro.slice(0, 6), ...s.split("/"), ...SPRITES.shiro.slice(13)];
const FACES = {
  base: faceOf("kwk.kwwwwwwwwwwk../.k..kwwwwwkwwkwk../....kwwwwwkwwkwk../....kwwwwcwwwwck../....kwwwwwwkkwwk../...kkwwwwwwwwwwkk./....kwwwwwwwwwwk.."),
  think: faceOf("kwk.kwwwwwkwwkwk../.k..kwwwwwkwwkwk../....kwwwwwwwwwwk../....kwwwwcwwwwck../....kwwwwwwwkkwk../...kkwwwwwwkwwwkk./....kwwwwwwwwwwk.."),
  happy: faceOf("kwk.kwwwwwwwwwwk../.k..kwwwkwwwkwwk../....kwwkwkwkwkwk../....kwcwwwwwwwck../....kwwwwkkkwwwk../..kkkwwwwkrkwwwkkk/....kwwwwwkwwwwk.."),
  smile: faceOf("kwk.kwwwwwwwwwwk../.k..kwwwwwwwwwwk../....kwwkwkwkwkwk../....kwckwwwkwwck../....kwwwwkwkwwwk../...kkwwwwwkwwwwkk./....kwwwwwwwwwwk.."),
  oh: faceOf("kwk.kwwkkwwkkwwk.s/.k..kwwkkwwkkwwkss/....kwwkkwwkkwwkss/....kcwwwwwwwwck../....kwwwwkkwwwwk../..kkkwwwkrrkwwwkkk/....kwwwwkkwwwwk.."),
  bow: faceOf("kwk.kwwwwwwwwwwk.s/.k..kwwwwwwwwwwkss/....kwkkkwwkkkwkss/....kcwwwwwwwwck../....kwwwwwwwwwwk../...kkwwwwkkwwwwkk./....kwwwwwwwwwwk.."),
};
type Face = keyof typeof FACES;

/** えんぴつの線（少しだけ ゆれて、はしが はみ出す。いつも同じ ゆれ。2 回なぞる） */
const pencil = (seed: number) => {
  let h = seed;
  const wob = () => ((h = (h * 16807) % 2147483647) / 2147483647 - 0.5) * 5;
  return Array.from({ length: 18 }, (_, k) => {
    const pts = [-9, 130, 270, 410, 550, 690, 809].map((t) => {
      const [x, y] = [(t + wob()).toFixed(1), ((k % 9) * 100 + wob()).toFixed(1)];
      return k < 9 ? `${x} ${y}` : `${y} ${x}`;
    });
    return `M${pts.join("L")}`;
  }).join("");
};
const LINES = [pencil(7), pencil(4242)];

/** 丸い紙（14 × 14 マス）：ふち・中・下のかげ・バンダナの水玉・白い紙の線 */
const OUT = "M4 0h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1h-6v-1h-2v-1h-1v-2h-1v-6h1v-2h1v-1h2z";
const IN = "M4 1h6v1h2v2h1v6h-1v2h-2v1h-6v-1h-2v-2h-1v-6h1v-2h2z";
const SHADE = "M2 10h2v1h6v-1h2v2h-2v1h-6v-1h-2z";
const DOTS = "M4 3h1v1h-1zM9 3h1v1h-1zM2 6h1v1h-1zM11 6h1v1h-1zM6 6h2v2h-2zM4 9h1v1h-1zM9 9h1v1h-1z";
const RULES = "M3 4h8v1h-8zM3 7h8v1h-8z";
function Disc({ s, fx = "" }: { s: Side; fx?: string }) {
  return (
    <svg className={`hs-rv-d ${s === 1 ? "is-c" : "is-w"}${fx}`} viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#1f2547" d={OUT} />
      <g className="gc"><path className="dye" d={IN} /><path fill="#ffffff" d={DOTS} /></g>
      <g className="gw"><path fill="#ffffff" d={IN} /><path fill="#c9d3e6" d={RULES} /></g>
      <path fill="#1f2547" opacity="0.18" d={SHADE} />
    </svg>
  );
}

/* ───── 1 回のようす ───── */

type Mode = "cpu" | "two";
/** turn：人の番・think：しろの番・move：めくれている・pass：パスの札・over：けっか */
type Phase = "idle" | "turn" | "think" | "move" | "pass" | "over";
type Res = { win: 0 | Side; c: number; w: number; tags: readonly string[] };
/** first：さきに置く人・last／turned：さいごに置いたマスと、そのとき めくれたマス・legal：人が置けるマス・say：しろのことば・pass：パスの札・said：読み上げ・undo：もどせる数 */
const START = {
  phase: "idle" as Phase,
  mode: "cpu" as Mode,
  level: "easy" as Level,
  first: 1 as Side,
  board: newBoard(),
  turn: 1 as Side,
  last: 0,
  turned: [] as readonly number[],
  legal: [] as readonly number[],
  face: "smile" as Face,
  say: "いっしょに あそぼ！",
  pass: "",
  said: "",
  undo: 0,
  ask: false,
  res: null as Res | null,
};
type Snap = typeof START;
type Opt = Partial<Pick<Snap, "mode" | "level" | "first">>;

const LEVELS: Record<Level, { name: string; note: string }> = {
  easy: { name: "やさしい", note: "のんびり" },
  normal: { name: "ふつう", note: "かどに 注意" },
  hard: { name: "つよい", note: "手ごわい" },
};
const LEVEL_IDS: readonly Level[] = ["easy", "normal", "hard"];
/** 時間（ミリ秒）。look は、しろが 考えはじめるまで（ひとことを 読む間） */
const T = { put: 240, flip: 110, after: 380, look: 950, pass: 2000, reward: 600, think: { easy: 650, normal: 800, hard: 1000 } };
const THINK = ["うーん…", "考えているよ…", "どこに しようかな…"];
const YOURS = ["あなたの 番だよ", "どこに 置く？", "つぎは、あなた！"];
/** やさしい のときの ひとこと（あなたが置いた数ごと） */
const TIPS: Record<number, string> = { 1: "かどに 置くと、もう めくられないよ", 3: "たくさん めくるより、場所が だいじ！", 5: "かどの となりは、気をつけて", 8: "はしっこも、つよい 場所だよ" };
const WON: Record<Level, string> = { easy: "わあ、まけちゃった。じょうずだね！", normal: "まいりました！ つよいね！", hard: "まいりました！ リバーシ名人だ！" };

/** マスの場所（左から・上から）と、名前 */
const cellName = (p: number) => `左から\u00a0${p % 10}・上から\u00a0${Math.floor(p / 10)}`;
const nameOf = (mode: Mode, s: Side) => (mode === "cpu" ? (s === 1 ? "あなた" : "しろ") : s === 1 ? COLORS[getRec().color] : "白");

function createGame() {
  let s: Snap = START;
  let b = newBoard();
  let past: { b: Board; turn: Side; last: number }[] = [];
  let reward: (() => void) | null = null;
  let rewardT = 0;
  /* 確かめる用：時間の速さ・人の番も AI に */
  let rate = 1;
  let auto: Level | null = null;
  const subs = new Set<() => void>();
  const set = (p: Partial<Snap>) => {
    // 同じ文が続いても、読み上げるように
    s = { ...s, ...p, ...(p.said && p.said === s.said ? { said: `${p.said}\u00a0` } : null) };
    for (const f of subs) f();
  };

  /* 止められる時計（ほかのタブへ移ったとき・［やめる］を たしかめているあいだは止める） */
  type Task = { f: () => void; left: number; due: number; h: number };
  const tasks = new Set<Task>();
  const holds = new Set<string>();
  const arm = (t: Task) => {
    t.due = now() + t.left;
    t.h = window.setTimeout(() => {
      tasks.delete(t);
      t.f();
    }, t.left);
  };
  const later = (ms: number, f: () => void) => {
    const t: Task = { f, left: ms * rate, due: 0, h: 0 };
    tasks.add(t);
    if (!holds.size) arm(t);
  };
  const hold = (why: string, on: boolean) => {
    const was = holds.size > 0;
    if (on) holds.add(why);
    else holds.delete(why);
    if (!was && holds.size) {
      for (const t of tasks) {
        window.clearTimeout(t.h);
        t.left = Math.max(0, t.due - now());
      }
    } else if (was && !holds.size) for (const t of tasks) arm(t);
  };
  const clear = () => {
    for (const t of tasks) window.clearTimeout(t.h);
    tasks.clear();
    holds.delete("ask");
  };
  /** けっかのあとの、おねがいと ひみつ（［もう一回］でも取り消さない。とちゅうでページを離れたら、すぐ） */
  const giveReward = () => {
    window.clearTimeout(rewardT);
    const f = reward;
    reward = null;
    f?.();
  };

  const name = (x: Side) => nameOf(s.mode, x);
  const score = () => `${name(1)} ${countOf(b, 1)}、${name(2)} ${countOf(b, 2)}。`;

  /** 番を始める。told は、いま置いた手の読み上げ。line・face は、いま置いた手への ひとこと（なければ、ふつうのことば） */
  function begin(told = "", line = "", face: Face = "base") {
    const { turn, mode, level } = s;
    const legal = movesOf(b, turn);
    if (!legal.length) {
      if (movesOf(b, foeOf(turn)).length) pass(told);
      else finish(told);
      return;
    }
    if (mode === "cpu" && turn === 2) {
      const look = line ? T.look : 0;
      set({ phase: "think", legal: [], face: line ? face : "think", say: line || pick(THINK), said: `${told}しろの 番。` });
      if (line) later(look, () => set({ face: "think", say: pick(THINK) }));
      later(look + T.think[level] + rand() * 300, () => move(think(b, 2, level)));
      return;
    }
    const n = past.length;
    const usual = mode === "two" ? `${name(turn)}の 番だよ` : (level === "easy" && TIPS[n]) || YOURS[n % YOURS.length];
    set({ phase: "turn", legal, undo: n, face, say: line || usual, said: `${told}${name(turn)}の 番。${score()}` });
    if (DEV && auto) later(60, () => place(think(b, turn, auto ?? "easy")));
  }

  function pass(told: string) {
    const who = s.turn;
    const cpu = s.mode === "cpu";
    const text = `${name(who)}は、置ける所が ないので パス。もう一回 ${name(foeOf(who))}の 番！`;
    const say = !cpu ? `${name(who)}は パス！` : who === 2 ? "置ける所が ないや。パス！" : "あなたは パスだね。もう一回 しろが 置くよ";
    set({ phase: "pass", legal: [], face: cpu && who === 2 ? "oh" : "smile", say, pass: text, said: told + text });
    ring("pluck", 0.4, [-3, -8], 0.18);
    later(T.pass, () => {
      set({ turn: foeOf(who), pass: "" });
      begin("", cpu && who === 1 ? "" : "もう一回、どうぞ！", "smile");
    });
  }

  /** 人が置く（置けないときは、そう言う。しろが考えているときは、まってもらう） */
  function place(p: number) {
    if (s.phase === "think" && !s.ask) set({ say: "ちょっと まってね…", face: "think" });
    if (s.phase !== "turn" || s.ask) return;
    if (!s.legal.includes(p)) {
      const why = b[p] ? "そこには、もう 紙が あるよ" : "そこは はさめないから、置けないよ";
      set({ say: why, face: "base", said: why });
      ring("pluck", 0.2, [-12]);
      return;
    }
    past.push({ b: b.slice(), turn: s.turn, last: s.last });
    move(p);
  }

  /** 置いて、近い順に 1 まいずつ めくる */
  function move(p: number) {
    const who = s.turn;
    const far = (q: number) => Math.max(Math.abs((q % 10) - (p % 10)), Math.abs(Math.floor(q / 10) - Math.floor(p / 10)));
    const fl = flipsOf(b, p, who).sort((x, y) => far(x) - far(y));
    if (!fl.length) return;
    b[p] = who;
    set({ phase: "move", board: b.slice(), last: p, turned: [], legal: [], undo: 0 });
    ring("box", 0.34, [who === 1 ? 0 : 5]);
    const still = calm();
    const flip = (k: number) => {
      const end = still ? fl.length : k + 1;
      for (const q of fl.slice(k, end)) b[q] = who;
      set({ board: b.slice(), turned: fl.slice(0, end) });
      ring("pop", 0.34, [SCALE[k % 8] + (who === 1 ? 0 : -5) + (k > 7 ? 12 : 0)]);
      if (end < fl.length) later(Math.min(T.flip, 800 / fl.length), () => flip(end));
      else later(T.after, () => settle(p, who, fl.length));
    };
    later(still ? 60 : T.put, () => flip(0));
  }

  /** 置いたあとの ひとこと（角・たくさん）。つぎの番へ */
  function settle(p: number, who: Side, n: number) {
    const corner = CORNERS.includes(p);
    let line = "";
    let face: Face = "base";
    if (corner || n >= 7) {
      face = who === 2 || s.mode === "two" ? "happy" : "oh";
      if (s.mode === "two") line = corner ? `${name(who)}が かどを とった！` : `すごい！ ${n}\u00a0まいも めくれた！`;
      else if (who === 2) line = corner ? "やった、かどを もらったよ！" : "わーい、いっぱい めくれた！";
      else line = corner ? "わっ、かどを とられた！" : "わあ、いっぱい めくられた！";
      if (corner) ring("bell", 0.26, [12, 16], 0.1);
    }
    set({ turn: foeOf(who) });
    begin(`${name(who)}が ${cellName(p)} に 置いて、${n}\u00a0まい めくった。`, line, face);
  }

  function finish(told: string) {
    const { mode, level } = s;
    const c = countOf(b, 1);
    const w = countOf(b, 2);
    const win = c > w ? 1 : c < w ? 2 : 0;
    const r = getRec();
    const tags: string[] = [];
    if (mode === "cpu") {
      if (win === 1 && !r.wins[level]) tags.push(`はじめて「${LEVELS[level].name}」に 勝った！`);
      saveRec({ ...r, plays: r.plays + 1, wins: win === 1 ? { ...r.wins, [level]: r.wins[level] + 1 } : r.wins });
    }
    if (win && !Math.min(c, w)) tags.push("ぜんぶ めくった！");
    else if (win && Math.abs(c - w) <= 4) tags.push("いい しょうぶ！");
    const title = win ? `${name(win)}の 勝ち！` : "ひきわけ！";
    const sad = mode === "cpu" && win === 1;
    const say = !win ? "ひきわけ！ なかよしだね" : sad ? WON[level] : mode === "cpu" ? "やったー！ また あそぼうね" : `${name(win)}の 勝ち！ いい しょうぶだったね`;
    set({ phase: "over", legal: [], turned: [], undo: 0, face: !win ? "smile" : sad ? "bow" : "happy", say, res: { win, c, w, tags }, said: `${told}おしまい。${score()}${title}${tags.join("")}` });
    if (win === 2 && mode === "cpu") ring("pluck", 0.36, [-1, -3, -5, -8], 0.17);
    else {
      ring("box", 0.34, win ? SCALE : [0, 4, 0, 4], win ? 0.08 : 0.16);
      ring("bell", 0.24, [0, 4, 7, 12], 0, 0.75);
    }
    if (mode !== "cpu") return;
    giveReward();
    reward = () => {
      track("reversi");
      if (win === 1 && level === "hard") unlock("reversi");
    };
    rewardT = window.setTimeout(giveReward, T.reward);
  }

  const setBoard = (rows: readonly string[], turn: Side = 1) => {
    clear();
    rows.forEach((row, r) => [...row].forEach((x, c) => (b[11 + r * 10 + c] = ".cw".indexOf(x))));
    past = [];
    set({ board: b.slice(), turn, last: 0, turned: [], res: null, ask: false, pass: "", undo: 0 });
    begin();
  };

  return {
    get: () => s,
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    /** はじめる前の えらび方（あそび方・つよさ・さきに置く人） */
    opt(p: Opt) {
      if (s.phase === "idle") set(p);
    },
    start(p: Opt = {}) {
      const { mode, level, first } = { ...s, ...p };
      clear();
      b = newBoard();
      past = [];
      set({ ...START, mode, level, first, turn: first, board: b.slice() });
      ring("chip", 0.3, [0, 4, 7, 12], 0.07);
      const hello = mode === "cpu" && first === 2 ? "よろしくね！ しろから いくよ" : `よろしくね！ ${name(first)}から どうぞ`;
      begin(`はじまるよ。${mode === "cpu" ? `あなたは ${COLORS[getRec().color]}の 紙、しろは 白い 紙。` : ""}`, hello, "happy");
    },
    place,
    undo() {
      if (s.phase !== "turn" || s.ask || (s.mode === "cpu" && s.level === "hard")) return;
      const x = past.pop();
      if (!x) return;
      b = x.b;
      set({ board: b.slice(), turn: x.turn, last: x.last, turned: [] });
      ring("swish", 0.3, [0]);
      begin("ひとつ もどしました。", s.mode === "cpu" ? "いいよ。もう一回 考えてね" : `もどしたよ。${name(x.turn)}の 番`, "smile");
    },
    /** ［やめる］・Esc：たしかめる（そのあいだ、時計を止める） */
    ask(on: boolean) {
      if (s.phase === "idle" || s.phase === "over" || s.ask === on) return;
      hold("ask", on);
      set({ ask: on, said: on ? "とちゅうで やめますか？" : "つづけます。" });
    },
    quit() {
      const { mode, level, first, phase } = s;
      clear();
      set({ ...START, mode, level, first, said: phase === "over" ? "" : "やめました。［はじめる］で、また あそべます。" });
    },
    hold,
    destroy() {
      clear();
      giveReward();
    },
    /** 確かめる用（手元の画面だけ。本番には入れない） */
    dev: DEV ? {
      peek: () => ({ ...s, rows: EIGHT.map((r) => EIGHT.map((c) => ".cw"[b[11 + r * 10 + c]]).join("")), past: past.length, tasks: tasks.size, holds: [...holds] }),
      /** 盤を決める（8 行。. 空き・c 色・w 白）。turn の番から */
      set: setBoard,
      /** あと 1 手（右下から 2 段目の右はし）で あなたが勝つ盤 */
      near: () => setBoard([...EIGHT.slice(2).map(() => "cccccccc"), "cwwwwww.", "wwwwwwww"]),
      /** 人の番の手を、AI に置かせる（auto は、さいごまで ずっと。null で やめる） */
      ai: (level: Level = "normal") => place(think(b, s.turn, level)),
      auto(level: Level | null = "normal") {
        auto = level;
        if (level && s.phase === "turn") place(think(b, s.turn, level));
      },
      level: (level: Level) => set({ level }),
      /** 時間の速さ（0.02 で 50 倍。1 で もとどおり） */
      fast: (k = 0.02) => (rate = k),
      think: (level: Level) => think(b, s.turn, level),
    } : undefined,
  };
}

/* ───── 画面の部品 ───── */

const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];
/** 矢印キーなどで動く［上下・左右］のマス */
const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -8], End: [0, 8] };

/** ならんだボタンから 1 つ選ぶ */
function Seg<V extends string | number>({ label, items, value, onPick }: { label: string; items: readonly (readonly [V, string, string?])[]; value: V; onPick: (v: V) => void }) {
  return (
    <div className="hs-rv-seg" role="group" aria-label={label}>
      {items.map(([v, t, note]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>
          <span>{t}</span>
          {note && <small>{note}</small>}
        </button>
      ))}
    </div>
  );
}

/** 盤（8 × 8 のボタン。Tab で入るのは 1 つで、矢印キーで動く） */
function BoardView({ g, hints, names, cur, onCur, onTap }: { g: Snap; hints: boolean; names: readonly [string, string]; cur: number; onCur: (i: number) => void; onTap: (p: number) => void }) {
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // 押しっぱなしで つづけて置かない
    if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
    const d = ARROWS[e.key];
    if (!d) return;
    e.preventDefault();
    const at = (v: number, k: number) => Math.min(7, Math.max(0, v + k));
    const i = at(cur >> 3, d[0]) * 8 + at(cur & 7, d[1]);
    e.currentTarget.querySelector<HTMLElement>(`[data-i="${i}"]`)?.focus();
  };
  return (
    <div className={`hs-rv-grid is-${g.phase}`} role="grid" aria-label="リバーシの 盤（8 × 8）" inert={g.phase === "idle"} onKeyDown={onKey}>
      {EIGHT.map((r) => (
        <div key={r} role="row" className="hs-rv-row">
          {EIGHT.map((c) => {
            const i = r * 8 + c;
            const p = SQ[i];
            const v = g.board[p];
            const ok = hints && g.legal.includes(p);
            const fx = g.turned.includes(p) ? " is-turn" : g.last === p && g.phase === "move" ? " is-put" : "";
            return (
              <div key={c} role="gridcell" className="hs-rv-cell">
                <button
                  type="button"
                  data-i={i}
                  tabIndex={i === cur ? 0 : -1}
                  className={ok ? "is-ok" : undefined}
                  aria-label={`${cellName(p)}、${v ? names[v - 1] : "空き"}${ok ? "、置ける" : ""}${g.last === p ? "、さいごに 置いた所" : ""}`}
                  onFocus={() => onCur(i)}
                  onClick={() => onTap(p)}
                >
                  {v > 0 && <Disc s={v as Side} fx={fx} />}
                  {ok && <i className="hs-rv-hint" />}
                  {g.last === p && (
                    <svg className="hs-rv-ring" viewBox="0 0 40 40" aria-hidden="true">
                      <path d="M22 2.5C10 1.5 2 10 2.5 21S12 38 21.5 37.5 38 29 37.5 19 28 2 16 4" />
                    </svg>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ───── 白紙リバーシ ───── */

export function SecretReversi() {
  const r = useRec();
  const found = !!useSaved().found.reversi;
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const [hints, setHints] = useState(true);
  /** 盤で選んでいるマス（0〜63） */
  const [cur, setCur] = useState(19);
  const playRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const { phase, mode, level, first, res } = g;
  const idle = phase === "idle";
  const cpu = mode === "cpu";

  useEffect(() => {
    // ほかのタブ・アプリへ移ったら、時計を止める（もどったら、続きから）
    const onVis = () => game.hold("hidden", document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    // 確かめる用（手元の画面だけ。本番には入れない）
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuReversi = game.dev;
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (DEV) delete wnd.__muchuReversi;
      game.destroy();
    };
  }, [game]);

  // けっかが出たら見える所へ（この中を選んでいる人には、けっかを選んでおく）。［やめる］を たしかめるときは［つづける］を
  useEffect(() => {
    const el = endRef.current;
    if (phase !== "over" || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    if (playRef.current?.contains(document.activeElement)) el.querySelector<HTMLElement>(".hs-rv-res-h")?.focus({ preventScroll: true });
  }, [phase]);
  useEffect(() => {
    if (g.ask) keepRef.current?.focus();
  }, [g.ask]);

  const focusCell = () => boardRef.current?.querySelector<HTMLElement>(`[data-i="${cur}"]`)?.focus({ preventScroll: true });
  /** 始める（もう一回も）。上の数から盤の下まで見えるように */
  const begin = (byKey: boolean, p: Opt = {}) => {
    primeAudio();
    game.start(p);
    window.requestAnimationFrame(() => {
      const top = playRef.current?.getBoundingClientRect().top ?? 0;
      const end = boardRef.current?.getBoundingClientRect().bottom ?? 0;
      if (top < 64 || end > window.innerHeight - 60) playRef.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
      if (byKey) focusCell();
    });
  };
  const toSetup = (byKey: boolean) => {
    game.quit();
    if (byKey) window.requestAnimationFrame(() => goRef.current?.focus({ preventScroll: true }));
  };
  const keepOn = () => {
    game.ask(false);
    focusCell();
  };
  const undo = () => {
    primeAudio();
    game.undo();
  };
  const tap = (p: number) => {
    primeAudio();
    game.place(p);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape" || idle || res) return;
    e.preventDefault();
    if (g.ask) keepOn();
    else game.ask(true);
  };

  const c = countOf(g.board, 1);
  const w = countOf(g.board, 2);
  const color = COLORS[r.color];
  const names: readonly [string, string] = cpu ? ["あなた", "しろ"] : [color, "白"];
  const noUndo = cpu && level === "hard";
  const other = foeOf(first);
  const next = !cpu || !res ? undefined : res.win === 1 ? LEVEL_IDS[LEVEL_IDS.indexOf(level) + 1] : res.win === 2 && level !== "easy" ? LEVEL_IDS[0] : undefined;
  const chip = (s: Side, n: number) => {
    const on = !idle && !res && g.turn === s;
    return (
      <p className={`hs-rv-chip is-${s}${on ? " is-now" : ""}${res?.win === s ? " is-win" : ""}`}>
        <Disc s={s} />
        <span className="hs-rv-chip-n">{names[s - 1]}</span>
        <b>{n}</b>
        <span className="sr-only">{`\u00a0まい${on ? "、いまの 番" : ""}`}</span>
        {on && <span className="hs-rv-ban" aria-hidden="true">番</span>}
      </p>
    );
  };
  const how = (
    <p className="hs-rv-how">
      <span className="hs-rv-how-i" aria-hidden="true">
        <Disc s={1} /><Disc s={2} /><Disc s={2} /><i className="hs-rv-hint" />
        <b>→</b>
        {[0, 1, 2, 3].map((k) => <Disc key={k} s={1} />)}
      </span>
      <span>はさむと、めくれる！</span>
    </p>
  );
  const hintBtn = (
    <button type="button" className="hs-rv-b" aria-pressed={hints} onClick={() => setHints(!hints)}>
      <span className="hs-rv-check" aria-hidden="true">{hints ? "✓" : ""}</span>
      <span><span className="keep">置ける所を</span> <span className="keep">出す</span></span>
    </button>
  );

  return (
    <section className="hm-sec hs-rv" aria-labelledby="hs-rv-h">
      <div className="hm-wrap">
        <h2 id="hs-rv-h" className="hm-h2 px-title">白紙リバーシ</h2>
        <p className="hm-lead">
          <span className="keep">はさんだ 紙を めくって、</span>
          <span className="keep">自分の 色を ふやそう。</span>
          <span className="keep">さいごに 多い ほうが 勝ち！</span>
        </p>

        <div ref={playRef} className="hs-rv-play" style={{ "--c": DYES[r.color] } as CSSProperties} onKeyDown={onKey}>
          {/* しろの ことばと、まい数 */}
          <div className="hs-rv-hud">
            <div className="hs-rv-top">
              <span key={g.face} className={`hs-rv-face is-${g.face}`} aria-hidden="true">
                <Pixels rows={FACES[g.face]} size={54} />
              </span>
              <p className="hs-rv-say">{g.say}</p>
            </div>
            <div className="hs-rv-score">
              {chip(2, w)}
              <span className="hs-rv-ratio" aria-hidden="true">
                <i style={{ width: `${(w / (c + w || 1)) * 100}%` }} />
              </span>
              {chip(1, c)}
            </div>
          </div>

          <div ref={boardRef} className="hs-rv-board" style={{ "--t": g.turn === 1 ? DYES[r.color] : "#ffffff" } as CSSProperties}>
            <svg className="hs-rv-lines" viewBox="-10 -10 820 820" aria-hidden="true">
              {LINES.map((d, i) => <path key={i} d={d} opacity={i ? 0.45 : 1} vectorEffect="non-scaling-stroke" />)}
              {[200, 600].map((x) => [200, 600].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="9" />))}
            </svg>
            <BoardView g={g} hints={hints} names={names} cur={cur} onCur={setCur} onTap={tap} />
            {idle && (
              <div className="hs-rv-cover">
                {how}
                <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-rv-go" onClick={(e) => begin(e.detail === 0)}><span aria-hidden="true">▶</span>はじめる</button>
              </div>
            )}
            {phase === "pass" && <p className="hs-rv-pass" aria-hidden="true"><b>パス！</b><span>{g.pass}</span></p>}
            {res && (res.win === 1 || (!cpu && res.win === 2)) && (
              <span className="hs-rv-conf" aria-hidden="true">
                {[...DYES, ...DYES].map((x, k) => <i key={k} style={{ background: x, animationDelay: `${((k * 5) % 8) * 0.12}s` }} />)}
              </span>
            )}
          </div>

          {idle && (
            <div className="hs-rv-panel">
              <Seg label="あそび方" items={[["cpu", "しろと 対戦"], ["two", "ふたりで"]] as const} value={mode} onPick={(v) => game.opt({ mode: v })} />
              {cpu && <Seg label="つよさ" items={LEVEL_IDS.map((x) => [x, LEVELS[x].name, r.wins[x] ? `勝ち ${r.wins[x]}\u00a0回` : LEVELS[x].note] as const)} value={level} onPick={(v) => game.opt({ level: v })} />}
              <Seg label="さきに 置く人" items={[[1, `${names[0]}が さき`], [2, `${names[1]}が さき`]] as const} value={first} onPick={(v) => game.opt({ first: v })} />
              <div className="hs-rv-dyes" role="group" aria-label="バンダナの 色">
                <span aria-hidden="true">{`バンダナの 色：${color}`}</span>
                {DYES.map((x, i) => (
                  <button key={x} type="button" aria-label={COLORS[i]} aria-pressed={i === r.color} style={{ "--c": x } as CSSProperties} onClick={() => saveRec({ ...getRec(), color: i })}><Disc s={1} /></button>
                ))}
              </div>
              <p className={found ? "hs-rv-note is-found" : "hs-rv-note"}>
                {r.plays > 0 && <span className="keep">{`しろと あそんだ 回数 ${r.plays}\u00a0回。`}</span>}
                <span className="keep">{found ? "ひみつ「リバーシ名人」、見つけました！" : "「つよい」に 勝つと、ひみつが 見つかるよ。"}</span>
              </p>
            </div>
          )}

          {!idle && !res && (
            <div className="hs-rv-panel">
              {g.ask ? (
                <div className="hs-rv-ask" role="group" aria-labelledby="hs-rv-ask-t">
                  <p id="hs-rv-ask-t">
                    <span className="keep">とちゅうで やめますか？</span> <span className="keep">いまの 盤は きえます。</span>
                  </p>
                  <button ref={keepRef} type="button" className="hm-btn hm-btn--main" onClick={keepOn}>つづける</button>
                  <button type="button" className="hm-btn" onClick={(e) => toSetup(e.detail === 0)}>やめる</button>
                </div>
              ) : (
                <div className="hs-rv-bar">
                  <button type="button" className="hs-rv-b" aria-disabled={noUndo || !g.undo || undefined} onClick={undo}>
                    <span><span className="keep">ひとつ</span> <span className="keep">もどす</span></span>
                  </button>
                  {hintBtn}
                  <button type="button" className="hs-rv-b" onClick={() => game.ask(true)}>やめる</button>
                </div>
              )}
              <p className="hs-rv-note">
                {noUndo ? <><span className="keep">「つよい」では、</span><span className="keep">［ひとつ もどす］は 使えません。</span></> : cpu ? `「${LEVELS[level].name}」の しろと 対戦中。` : "1\u00a0台を、こうたいで 使ってね。"}
              </p>
              {how}
            </div>
          )}

          {res && (
            <div ref={endRef} className="hs-rv-panel hs-rv-res">
              <p className="hs-rv-res-h" tabIndex={-1}>{res.win ? `${names[res.win - 1]}の 勝ち！` : "ひきわけ！"}</p>
              <p className="hs-rv-res-n"><Disc s={2} /><b>{res.w}</b><span>対</span><b>{res.c}</b><Disc s={1} /></p>
              {(cpu || res.tags.length > 0) && (
                <p className="hs-rv-tags">
                  {cpu && <span>{`つよさ：${LEVELS[level].name}`}</span>}
                  {res.tags.map((t) => <span key={t} className="is-gold">{t}</span>)}
                </p>
              )}
              <div className="hs-rv-res-b">
                <button type="button" className="hm-btn hm-btn--main" onClick={(e) => begin(e.detail === 0, { first: other })}>
                  <span>もう一回</span>
                  <small>{`つぎは ${names[other - 1]}が さき`}</small>
                </button>
                {next && (
                  <button type="button" className="hm-btn" onClick={(e) => begin(e.detail === 0, { level: next, first: other })}>
                    {res.win === 1 ? `つぎは「${LEVELS[next].name}」` : `「${LEVELS[next].name}」で あそぶ`}
                  </button>
                )}
                <button type="button" className="hm-btn" onClick={(e) => toSetup(e.detail === 0)}>えらびなおす</button>
              </div>
            </div>
          )}
          <p className="sr-only" aria-live="polite">{g.said}</p>
        </div>

        <div className="hs-rv-foot">
          <p className="hs-rv-keys">
            <span className="keep">キーボードでも あそべます</span>
            <span className="keep">（矢印キーで 動かして、</span>
            <span className="keep">Enter か スペースで 置く。</span>
            <span className="keep">Esc で やめる）</span>
          </p>
          <SoundSwitch />
        </div>
      </div>
    </section>
  );
}
