"use client";

/*
 * 白紙ふくわらい（ひみつのホーム）。v0.40.0（2026-12-01 ユーザー「10 周目も足す」）。
 * お正月の「ふくわらい」。しろの大きな白い紙の顔（目・まゆ・はな・くち・ほっぺが無い、のっぺらぼう）に、パーツを 1 つずつおいていく。
 * - あそび方は 2 つ。
 *   「目かくし」：顔が少し動くので、3 秒よく見てから目かくし。そのあとは顔のりんかくも、おいたパーツも見えない（ただの白い紙。本物と同じく、どこにおいたか分からない）
 *   「みながら」：りんかくも、おいたパーツも見えたまま（小さい子むけ）
 * - パーツは 8 こ（まゆ 2・目 2・はな・くち・ほっぺ 2）。形は毎回、いくつかの中からおかしく選ぶ（ドット絵。色は紺とバンダナの 8 色）。
 *   下の台に 1 つずつ出てくる。顔の紙まで引っぱっておく・おきたい所を押す・キーボード（顔の紙をえらんで、矢印で動かし Enter）
 * - ぜんぶおいたら［目かくしをとる］（みながらは［できあがり！］）→ 顔があらわれる。もとの場所とのずれで 0〜100 点と、楽しい一言（わる口にならないもの）。
 *   点：パーツごとに、まん中どうしのずれが 2 マスまでは満点、15 マスで 0（2 つあるパーツは、近いほうどうしで組み合わせる）。8 こを平均して 100 点満点。
 *   マスは、置く所（64 × 64）の 1 マス（スマホで 5〜6px）。80 点は、ていねいにやれば届くが、てきとうでは届かないくらいに合わせた
 *   （手元で、人のずれ方をまねて何千回も試した：パーツのずれが平均 3 マスくらいなら 9 割が 80 点以上・4〜5 マスで半分ほど・8 マスくらいだと 1% ほどで、40〜70 点。
 *   ぜんぶ顔のまん中においても 45 点くらい。目かくしの前に顔が動くので、見ないで始めると届きにくい）
 * - ［もういちど］・［画像で保存］（8 色の小さなふち・「白紙ふくわらい」・顔・一言と点・日づけ）。保存のしかたは、あの日のフォトフレームと同じ（スマホは共有 → だめなら長押しの窓。パソコンはファイル）
 * - 記録は、その端末だけ（localStorage の muchu-fuku。{ v: 1, best：目かくしのいちばん, easy：みながらのいちばん（-1 は未記録）, plays }）
 * - 1 回あそび終わる（目かくしをとる・できあがり）たびに、きょうのおねがい track("fuku")。目かくしで 80 点以上なら、ひみつ「ふくわらい名人」（unlock("fuku")）。
 *   どちらも点が出てから（数え上げが終わったころ）。とちゅうで［もういちど］やページを離れても、取りこぼさない
 * - 音（［音を出す］の人だけ）：おくと「ぺた」（ドレミファソラシドの順）・目かくしをとると「じゃーん」・点に合わせた笑い声ふうの音（8 色の音）
 * - 置く所（顔の紙）の上だけ、あそんでいるあいだは指で引いてもページが動かない（touch-action）。ほかの所は、ふつうにスクロールできる
 * - 動きを減らす設定：顔があらわれる・パーツがとび出す・点の数え上げ・目かくしの帯の動きを、しない
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-fuku.css";

type Rows = readonly string[];
type Pos = { x: number; y: number };

/* ───── 大きさ（単位は「マス」。置く所＝白い紙は 64 × 64 マス） ───── */

const G = 64;
/** 顔の絵の中の、紙の左はし（その左は、バンダナの結び目としっぽ） */
const PX0 = 7;
/** 顔の紙のよこ・たて */
const FW = 34;
const FH = 42;
const ART_W = PX0 + FW;
/** はじめの顔の場所（顔の絵の左上）。紙が置く所のまん中に来る */
const FACE0: Pos = { x: 8, y: 11 };
/** 目かくしのとき、顔が動くはば（マス） */
const SHIFT = 3;
/** 目かくしの前に、よく見る秒数 */
const LOOK = 3;
/** 点：ずれが D0 マスまでは満点、D1 マスで 0 */
const D0 = 2;
const D1 = 15;
/** ひみつ「ふくわらい名人」の点 */
const MASTER = 80;
/** 点の数え上げ（目かくしをとってから、待つ時間・数える時間。ミリ秒） */
const COUNT_DELAY = 700;
const COUNT_MS = 700;
/** おねがい・ひみつを渡すまで（点が出たころ） */
const REWARD_MS = COUNT_DELAY + COUNT_MS + 200;
const FILE = "muchu-fuku.png";

const NAVY = "#1f2547";
const INK2 = "#434a74";
const PURPLE = "#4c3ec9";
const PAPER = "#fbfaf6";
/** 白いバンダナの 8 色（ドレミファソラシド） */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
/** ドット絵の色（sprites.tsx の PAL と同じ。c は、その回にえらんだ色） */
const PAL: Record<string, string> = {
  k: NAVY,
  w: "#ffffff",
  l: "#c9d3e6",
  r: "#e2453c",
  o: "#f39a2b",
  y: "#f7d03a",
};

/* ───── 小さな道具 ───── */

/** 乱数（あそびを始めたときと、一言をえらぶときだけ使う） */
const rnd = () => Math.random();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wOf = (rows: Rows) => Math.max(...rows.map((r) => r.length));
const flip = (rows: Rows): Rows => rows.map((r) => [...r].reverse().join(""));
/** a〜b の整数 */
const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pct = (v: number) => `${(v / G) * 100}%`;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/* ───── 顔（しろの大きな白い紙。右上の角が折れている。白いバンダナを、おでこに巻いて、左で結んでいる） ───── */

/** バンダナの結び目としっぽ（顔の絵の 7 行目から。左の 9 列。「 」はそのまま・「_」は消す） */
const KNOT = [
  "_______  ",
  "__kkkkkk ",
  "_kwwwkw  ",
  "kwwwwkw  ",
  "kwwwwkw  ",
  "_kwwwkl  ",
  "__kkkkkk ",
  "__kwkwk  ",
  "_kwkkwk  ",
  "_kwk_kwk ",
  "kwk__kwk ",
  "kk____kk ",
];

function faceArt(): Rows {
  const g: string[][] = Array.from({ length: FH }, () => Array<string>(ART_W).fill("."));
  const put = (x: number, y: number, c: string) => {
    if (x >= 0 && y >= 0 && x < ART_W && y < FH) g[y][x] = c;
  };
  const L = PX0;
  const R = PX0 + FW - 1;
  const B = FH - 1;
  /** 折れた角の大きさ */
  const F = 6;
  // 紙（右上の角は、折れて欠けている）
  for (let y = 0; y <= B; y++)
    for (let x = L; x <= R; x++) {
      const d = x - (R - F);
      if (d > 0 && d > y) continue;
      put(x, y, "w");
    }
  for (let y = 0; y <= B; y++) put(L, y, "k");
  for (let x = L; x <= R; x++) put(x, B, "k");
  for (let x = L; x <= R - F; x++) put(x, 0, "k");
  for (let y = F; y <= B; y++) put(R, y, "k");
  // 折れた角（うすい灰色の三角）
  for (let y = 0; y <= F; y++)
    for (let x = R - F; x <= R; x++) {
      const d = x - (R - F);
      if (d > y) continue;
      put(x, y, d === y || d === 0 || y === F ? "k" : "l");
    }
  // 紙の下のかげ
  for (let x = L + 1; x < R; x++) put(x, B - 1, "l");
  // バンダナ（8〜13 行。上のほうに、ぬい目の点線）
  const T = 8;
  const U = 13;
  for (let x = L - 3; x <= R; x++) {
    put(x, T, "k");
    put(x, U, "k");
  }
  for (let y = T + 1; y < U; y++) for (let x = L - 3; x < R; x++) put(x, y, y === U - 1 ? "l" : y === T + 2 && x % 3 === 0 ? "l" : "w");
  for (let y = T + 1; y < U; y++) put(L - 4, y, "k");
  KNOT.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] !== " ") put(i, 7 + j, row[i] === "_" ? "." : row[i]);
  });
  return g.map((r) => r.join(""));
}
const FACE = faceArt();

/* ───── パーツ（形は毎回えらぶ。2 つあるパーツの 2 つ目は、左右をかえした形） ───── */

type Slot = "mayu" | "me" | "hana" | "kuchi" | "hoppe";
/** tints：c の色（バンダナの 8 色の番号。この中から、その回にえらぶ） */
type Variant = { rows: Rows; tints?: readonly number[] };

const VARIANTS: Record<Slot, readonly Variant[]> = {
  // やま・ふと・おこり・まろ・にょろ・げじげじ
  mayu: [
    { rows: ["..kkkk..", ".kk..kk.", "kk....kk"] },
    { rows: [".kkkkkk.", "kkkkkkkk", ".kkkkkk."] },
    { rows: ["kkk.....", ".kkkk...", "...kkkk.", ".....kkk"] },
    { rows: [".kkk.", "kkkkk", ".kkk."] },
    { rows: [".kkk....", "k...k..k", ".....kk."] },
    { rows: ["k.k.k.k.", "kkkkkkkk", ".kkkkkk."] },
  ],
  // まる・てん・にっこり・ねむい・びっくり・ぐるぐる・きらきら・ハート
  me: [
    { rows: [".kkk.", "kwkkk", "kkkkk", "kkkkk", ".kkk."] },
    { rows: ["kk", "kk", "kk"] },
    { rows: [".kkkk.", "k....k", "k....k"] },
    { rows: ["kkkkkk", ".k..k."] },
    { rows: ["..kkk..", ".k...k.", "k.....k", "k..k..k", "k.....k", ".k...k.", "..kkk.."] },
    { rows: [".kkkkk.", "k.....k", "k.kkk.k", "k.k.k.k", "k.kkkk.", "k......", ".kkkkk."] },
    { rows: ["...k...", "..kyk..", ".kyyyk.", "kyyyyyk", ".kyyyk.", "..kyk..", "...k..."] },
    { rows: [".cc.cc.", "ccccccc", "ccccccc", ".ccccc.", "..ccc..", "...c..."], tints: [7, 0] },
  ],
  // あな・さんかく・まるい赤・よこ向き・ぶー・にんじん
  hana: [
    { rows: ["k..k", "k..k"] },
    { rows: ["..k..", ".k.k.", "k...k", "kkkkk"] },
    { rows: [".rr.", "rwrr", "rrrr", ".rr."] },
    { rows: ["..k.", ".k..", "k...", ".kkk"] },
    { rows: [".cccc.", "ckcckc", "ckcckc", ".cccc."], tints: [7] },
    { rows: ["oo....", "ooooo.", "oooooo", "ooooo.", "oo...."] },
  ],
  // にっこり・あーん・ねこ・ぎざぎざ・おちょぼ・にかっ・べー
  kuchi: [
    { rows: ["k.....k", ".k...k.", "..kkk.."] },
    { rows: [".kkkkk.", "krrrrrk", "krrrrrk", "krcccrk", ".kkkkk."], tints: [7] },
    { rows: ["k..k..k", ".kk.kk."] },
    { rows: ["k...k...", ".k.k.k.k", "..k...k."] },
    { rows: [".rr.", "r..r", "r..r", ".rr."] },
    { rows: ["kkkkkkkkk", "kwwwkwwwk", ".kwwkwwk.", "..kkkkk.."] },
    { rows: ["kkkkkkkkk", "....kcck.", "....kcck.", ".....kk.."], tints: [7] },
  ],
  // まる・ななめ線・ほし・ハート・ぽっ
  hoppe: [
    { rows: [".ccc.", "ccccc", ".ccc."], tints: [7, 0, 1, 6] },
    { rows: ["..c.c.c", ".c.c.c.", "c.c.c.."], tints: [7, 0, 1, 6] },
    { rows: ["..c..", ".ccc.", "ccccc", ".c.c.", "c...c"], tints: [7, 0, 1, 6] },
    { rows: ["cc.cc", "ccccc", ".ccc.", "..c.."], tints: [7, 0, 1, 6] },
    { rows: [".cccc.", "cwcccc", "cccccc", ".cccc."], tints: [7, 0, 1, 6] },
  ],
};
/** 左右をかえした形（はじめに 1 回だけ作る。同じ形は同じ配列＝ドット絵の組み立てを使い回せる） */
const MIRRORED = new Map<Rows, Rows>(Object.values(VARIANTS).flatMap((list) => list.map((v) => [v.rows, flip(v.rows)] as const)));

/** おく順（上から）。at は、紙の左上から見た、正しいまん中（マス） */
const SLOTS: { slot: Slot; name: string; at: readonly (readonly [number, number])[] }[] = [
  {
    slot: "mayu",
    name: "まゆ",
    at: [
      [9.5, 16.5],
      [24.5, 16.5],
    ],
  },
  {
    slot: "me",
    name: "目",
    at: [
      [9.5, 21.5],
      [24.5, 21.5],
    ],
  },
  { slot: "hana", name: "はな", at: [[17, 27.5]] },
  { slot: "kuchi", name: "くち", at: [[17, 33]] },
  {
    slot: "hoppe",
    name: "ほっぺ",
    at: [
      [6, 28],
      [28, 28],
    ],
  },
];
/** 目の正しい高さ・目と目のあいだ（一言をえらぶとき） */
const EYE_Y = 21.5;
const EYE_GAP = 15;

type Mode = "blind" | "see";
type Phase = "start" | "look" | "play" | "done" | "result";
/** その回のパーツ（nth：2 つあるパーツの何こ目か・of：いくつあるか・tint：c の色・at：正しいまん中） */
type Part = { slot: Slot; name: string; nth: number; of: number; rows: Rows; tint: string; at: readonly [number, number] };
/** その回（face：顔の絵の左上・placed：おいたパーツの左上） */
type Round = { id: number; mode: Mode; face: Pos; parts: readonly Part[]; placed: readonly Pos[] };
type Result = { id: number; mode: Mode; score: number; comment: string; prev: number; better: boolean };

function newRound(id: number, mode: Mode): Round {
  const parts: Part[] = [];
  for (const s of SLOTS) {
    const list = VARIANTS[s.slot];
    const v = list[Math.floor(rnd() * list.length)];
    const tints = v.tints ?? [7];
    const tint = DYES[tints[Math.floor(rnd() * tints.length)]];
    s.at.forEach((at, i) => parts.push({ slot: s.slot, name: s.name, nth: i, of: s.at.length, rows: i ? (MIRRORED.get(v.rows) ?? v.rows) : v.rows, tint, at }));
  }
  let face = FACE0;
  if (mode === "blind") {
    // 目かくしのときは、顔が少し動く（はじめと同じ場所のままにはしない）
    let dx = ri(-SHIFT, SHIFT);
    const dy = ri(-SHIFT, SHIFT);
    if (Math.abs(dx) + Math.abs(dy) < 2) dx = dx < 0 ? -SHIFT : SHIFT;
    face = { x: FACE0.x + dx, y: FACE0.y + dy };
  }
  return { id, mode, face, parts, placed: [] };
}

const labelOf = (p: Part) => (p.of > 1 ? `${p.name}（${p.nth ? "ふたつめ" : "ひとつめ"}）` : p.name);
/** パーツのまん中（左上 at においたとき） */
const centerOf = (p: Part, at: Pos): Pos => ({ x: at.x + wOf(p.rows) / 2, y: at.y + p.rows.length / 2 });
/** パーツの正しいまん中（置く所の上） */
const targetOf = (p: Part, face: Pos): Pos => ({ x: face.x + PX0 + p.at[0], y: face.y + p.at[1] });
/** まん中が (cx, cy) になる左上（マスにそろえる。まん中は置く所の中に収める） */
function topLeftAt(p: Part, cx: number, cy: number): Pos {
  const x = clamp(cx, 0, G);
  const y = clamp(cy, 0, G);
  return { x: Math.round(x - wOf(p.rows) / 2), y: Math.round(y - p.rows.length / 2) };
}

/* ───── 点と一言 ───── */

const partScore = (d: number) => clamp(1 - Math.max(0, d - D0) / (D1 - D0), 0, 1);

/** 0〜100 点。2 つあるパーツは、ずれの合計が小さくなるほうで組み合わせる（左右を入れかえても同じ点） */
function scoreOf(r: Round) {
  const dist = (i: number, j: number) => {
    const c = centerOf(r.parts[i], r.placed[i]);
    const t = targetOf(r.parts[j], r.face);
    return Math.hypot(c.x - t.x, c.y - t.y);
  };
  const per: number[] = [];
  for (let i = 0; i < r.parts.length; ) {
    if (r.parts[i].of === 2) {
      const keep = dist(i, i) + dist(i + 1, i + 1);
      const swap = dist(i, i + 1) + dist(i + 1, i);
      if (swap < keep) per.push(partScore(dist(i, i + 1)), partScore(dist(i + 1, i)));
      else per.push(partScore(dist(i, i)), partScore(dist(i + 1, i + 1)));
      i += 2;
    } else {
      per.push(partScore(dist(i, i)));
      i += 1;
    }
  }
  return Math.round((100 * per.reduce((a, b) => a + b, 0)) / per.length);
}

/** 楽しい一言（わる口にならないもの）。点が高いときは点で、そうでなければ、顔のようすで */
function commentOf(r: Round, score: number, pick: number): string {
  if (score >= 100) return "本物そっくり！";
  if (score >= 90) return "ほぼ本物！";
  if (score >= MASTER) return "ふくわらい名人！";
  const c = (slot: Slot, nth = 0) => {
    const i = r.parts.findIndex((p) => p.slot === slot && p.nth === nth);
    return centerOf(r.parts[i], r.placed[i]);
  };
  const e1 = c("me", 0);
  const e2 = c("me", 1);
  const mouth = c("kuchi");
  const eyeY = (e1.y + e2.y) / 2 - (r.face.y + EYE_Y);
  const gap = Math.abs(e1.x - e2.x);
  const l = r.face.x + PX0;
  const t = r.face.y;
  const out = r.parts.filter((p, i) => {
    const q = centerOf(p, r.placed[i]);
    return q.x < l || q.x > l + FW || q.y < t || q.y > t + FH;
  }).length;
  if (out >= 3) return "顔から とびだした！";
  if (mouth.y < Math.min(e1.y, e2.y) - 2) return "さかさまの しろ！";
  if (eyeY > 4) return "ちょっとねむそう";
  if (eyeY < -5) return "びっくり顔！";
  if (gap > EYE_GAP + 8) return "のびのびした顔";
  if (gap < EYE_GAP - 9) return "なかよしの目";
  if (score < 35) return "げいじゅつ作品！";
  if (score < 60) return pick < 0.5 ? "あいきょうたっぷり" : "ゆかいな顔！";
  return pick < 0.5 ? "いい顔！" : "なんだか たのしそう";
}

/* ───── その端末だけの記録（localStorage の muchu-fuku） ───── */

const REC_KEY = "muchu-fuku";
/** best：目かくしのいちばん・easy：みながらのいちばん（-1 は未記録）・plays：あそび終わった回数 */
type Rec = { v: 1; best: number; easy: number; plays: number };
const NO_REC: Rec = { v: 1, best: -1, easy: -1, plays: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const isScore = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= -1 && n <= 100;
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1e7;

function readRec(): Rec {
  try {
    const raw = window.localStorage.getItem(REC_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return NO_REC;
    const o = v as Record<string, unknown>;
    return { v: 1, best: isScore(o.best) ? o.best : -1, easy: isScore(o.easy) ? o.easy : -1, plays: isCount(o.plays) ? o.plays : 0 };
  } catch {
    return NO_REC;
  }
}
function getRec(): Rec {
  if (recNow === null) recNow = readRec();
  return recNow;
}
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(REC_KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  recSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === REC_KEY) {
      recNow = readRec();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 音（［音を出す］の人だけ。8 色＝ドレミファソラシド） ───── */

const soundOn = () => getSaved().sound;
/** ぺた（i こ目のパーツ → ド・レ・ミ…） */
function petaSound(i: number) {
  if (!soundOn()) return;
  const n = SCALE[i % SCALE.length];
  playNote({ n, kind: "pop", v: 0.55 });
  playNote({ n, kind: "box", v: 0.22 }, undefined, undefined, 0.03);
}
/** 目かくしをした（布がかぶさる） */
function blindSound() {
  if (soundOn()) playNote({ kind: "swish", v: 0.45 });
}
/** じゃーん（目かくしをとった） */
function janSound(blind: boolean) {
  if (!soundOn()) return;
  if (blind) playNote({ kind: "swish", v: 0.5 });
  [0, 4, 7, 12].forEach((n) => playNote({ n, kind: "bell", v: 0.32 }, undefined, undefined, blind ? 0.16 : 0.02));
}
/** 点に合わせた笑い声ふうの音（delay 秒あとから） */
function laughSound(score: number, delay: number) {
  if (!soundOn()) return;
  const seq: [number, number, "pop" | "chip" | "bell"][] =
    score >= MASTER
      ? // うふふ♪（上がって、鐘）
        [
          [7, 0, "pop"],
          [9, 0.11, "pop"],
          [11, 0.22, "pop"],
          [12, 0.36, "bell"],
        ]
      : score >= 50
        ? // ふふふふ
          [
            [9, 0, "chip"],
            [7, 0.1, "chip"],
            [9, 0.2, "chip"],
            [7, 0.3, "chip"],
            [4, 0.44, "pop"],
          ]
        : // あははは（下がっていく）
          [
            [12, 0, "chip"],
            [11, 0.1, "chip"],
            [9, 0.2, "chip"],
            [7, 0.3, "chip"],
            [5, 0.4, "chip"],
            [4, 0.5, "chip"],
            [2, 0.6, "chip"],
            [0, 0.72, "pop"],
          ];
  seq.forEach(([n, t, kind], k) => playNote({ n, kind, v: kind === "chip" ? (k % 2 ? 0.3 : 0.42) : 0.4 }, undefined, undefined, delay + t));
}

/* ───── 保存する画像（canvas。1080 × 1340） ───── */

const CW = 1080;
const CH = 1340;
/** 画像の中の、置く所の 1 マス（64 × 14 = 896px） */
const CELL = 14;
const SX = (CW - G * CELL) / 2;
const SY = 168;

/** ドット絵を描く（横に続く同じ色は、まとめて 1 つの四角に） */
function drawRows(x: CanvasRenderingContext2D, rows: Rows, l: number, t: number, cell: number, tint: string) {
  rows.forEach((row, j) => {
    let i = 0;
    while (i < row.length) {
      const ch = row[i];
      let n = 1;
      while (i + n < row.length && row[i + n] === ch) n++;
      const col = ch === "c" ? tint : PAL[ch];
      if (ch !== "." && col) {
        x.fillStyle = col;
        x.fillRect(l + i * cell, t + j * cell, n * cell, cell);
      }
      i += n;
    }
  });
}

function drawCard(x: CanvasRenderingContext2D, r: Round, res: Result, font: string, day: string) {
  const text = (s: string, cy: number, size: number, color: string, maxW = CW - 120) => {
    let px = size;
    x.font = `${px}px ${font}`;
    const w = x.measureText(s).width;
    if (w > maxW) {
      px = Math.max(12, Math.floor((size * maxW) / w));
      x.font = `${px}px ${font}`;
    }
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = color;
    x.fillText(s, CW / 2, cy);
  };
  x.fillStyle = PAPER;
  x.fillRect(0, 0, CW, CH);
  // 8 色の小さなふち（タイル）と、紺の線
  const T = 20;
  for (let i = 0; i * T < CW; i++) {
    x.fillStyle = DYES[i % 8];
    x.fillRect(i * T, 0, T, T);
    x.fillStyle = DYES[(i + 4) % 8];
    x.fillRect(i * T, CH - T, T, T);
  }
  for (let j = 1; (j + 1) * T <= CH; j++) {
    x.fillStyle = DYES[(j + 2) % 8];
    x.fillRect(0, j * T, T, T);
    x.fillStyle = DYES[(j + 6) % 8];
    x.fillRect(CW - T, j * T, T, T);
  }
  x.fillStyle = NAVY;
  x.fillRect(T, T, CW - T * 2, 6);
  x.fillRect(T, CH - T - 6, CW - T * 2, 6);
  x.fillRect(T, T, 6, CH - T * 2);
  x.fillRect(CW - T - 6, T, 6, CH - T * 2);
  // 題
  text("白紙ふくわらい", 98, 66, NAVY);
  // 置く所（白い紙）と、顔・パーツ
  const S = G * CELL;
  x.fillStyle = NAVY;
  x.fillRect(SX - 6, SY - 6, S + 12, S + 12);
  x.fillStyle = "#ffffff";
  x.fillRect(SX, SY, S, S);
  x.save();
  x.beginPath();
  x.rect(SX, SY, S, S);
  x.clip();
  drawRows(x, FACE, SX + r.face.x * CELL, SY + r.face.y * CELL, CELL, "#ffffff");
  r.parts.forEach((p, i) => {
    const at = r.placed[i];
    if (at) drawRows(x, p.rows, SX + at.x * CELL, SY + at.y * CELL, CELL, p.tint);
  });
  x.restore();
  // 一言と点・日づけ
  const y0 = SY + S + 6;
  text(`「${res.comment}」`, y0 + 66, 56, NAVY);
  text(`${res.score} 点（${res.mode === "blind" ? "目かくし" : "みながら"}）`, y0 + 134, 44, PURPLE);
  text(`${day}　エンカレ夢中万博`, CH - 64, 30, INK2);
}

/* ───── 画面の小さな絵 ───── */

/** みながら（目） */
const I_EYE: Rows = ["..kkkk..", ".k....k.", "k..kk..k", "k..kk..k", ".k....k.", "..kkkk.."];

/* ───── 画面 ───── */

/** 引いているパーツ（from：台から・置く所から。moved：台から少し動かしたか） */
type Drag = { pid: number; from: "tray" | "stage"; x0: number; y0: number; moved: boolean };
/** 手に持っているパーツ（画面の左上からの位置と、1 マスの大きさ。px） */
type Ghost = { left: number; top: number; cell: number };
type Pop = { id: number; x: number; y: number };

export function SecretFuku() {
  const rec = useRec();
  const headRef = useRef<HTMLHeadingElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const holdRef = useRef<HTMLButtonElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const revealRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<Drag | null>(null);
  /** 台から引いたあと、ブラウザが出す click を無視する時刻まで（指で引いたときは click が出ないので、回数ではなく時間で） */
  const skipClickRef = useRef(0);
  const seqRef = useRef(0);
  /** 渡していない、おねがい・ひみつ（点が出たら渡す。とちゅうで次へ進んだら、すぐ渡す） */
  const rewardRef = useRef<{ t: number; fn: (() => void) | null }>({ t: 0, fn: null });

  const [phase, setPhase] = useState<Phase>("start");
  const [round, setRound] = useState<Round | null>(null);
  const [look, setLook] = useState(LOOK);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  /** キーボードで動かす所（パーツのまん中。マス） */
  const [cursor, setCursor] = useState<Pos>({ x: G / 2, y: G / 2 });
  const [kbd, setKbd] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pops, setPops] = useState<Pop[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [shown, setShown] = useState(0);
  const [answer, setAnswer] = useState(false);
  const [tipBump, setTipBump] = useState(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [sr, setSr] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);

  const cur = phase === "play" && round ? round.parts[round.placed.length] : undefined;
  const blind = round?.mode === "blind";

  // 目かくしの前の「よく見て」（1 秒ずつ数えて、0 で目かくし）
  useEffect(() => {
    if (phase !== "look") return;
    const t = window.setTimeout(() => {
      if (look > 1) {
        setLook(look - 1);
        return;
      }
      setPhase("play");
      blindSound();
      if (round) setSr(`目かくしをしました。${labelOf(round.parts[0])}を、おいてください。`);
      requestAnimationFrame(() => {
        const ae = document.activeElement;
        if (!ae || ae === document.body || sideRef.current?.contains(ae)) holdRef.current?.focus({ preventScroll: true });
      });
    }, 1000);
    return () => window.clearTimeout(t);
  }, [phase, look, round]);

  // 点の数え上げ（動きを減らす設定では、すぐに出す）
  useEffect(() => {
    if (!result) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = still ? 1 : clamp((t - t0 - COUNT_DELAY) / COUNT_MS, 0, 1);
      setShown(Math.round(result.score * k));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [result]);

  // ページを離れるとき、渡していないおねがい・ひみつを渡す
  useEffect(() => {
    const box = rewardRef.current;
    return () => {
      const fn = box.fn;
      if (!fn) return;
      box.fn = null;
      window.clearTimeout(box.t);
      fn();
    };
  }, []);

  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  /* ── おねがい・ひみつ ── */

  const flushReward = () => {
    const box = rewardRef.current;
    const fn = box.fn;
    if (!fn) return;
    box.fn = null;
    window.clearTimeout(box.t);
    fn();
  };
  const scheduleReward = (fn: () => void) => {
    flushReward();
    const box = rewardRef.current;
    box.fn = fn;
    box.t = window.setTimeout(() => {
      box.fn = null;
      fn();
    }, REWARD_MS);
  };

  /** 画面がかわったあと、キーボードで使っている人が迷わないように、次のボタンへ（ページの中のほかの所にいるときは、動かさない） */
  const focusSoon = (get: () => HTMLElement | null) => {
    requestAnimationFrame(() => {
      const ae = document.activeElement;
      if (!ae || ae === document.body || sideRef.current?.contains(ae) || ae === stageRef.current) get()?.focus({ preventScroll: true });
    });
  };

  /* ── はじめる・やめる ── */

  const reset = () => {
    flushReward();
    dragRef.current = null;
    setGhost(null);
    setPops([]);
    setResult(null);
    setAnswer(false);
    setSaid("");
    setKbd(false);
  };

  const start = (mode: Mode) => {
    primeAudio();
    reset();
    const r = newRound(++seqRef.current, mode);
    setRound(r);
    setCursor({ x: G / 2, y: G / 2 });
    if (mode === "blind") {
      setLook(LOOK);
      setPhase("look");
      setSr(`顔が動きました。顔の場所を、よく見てください。${LOOK} 秒で目かくしになります。`);
      focusSoon(() => goRef.current);
    } else {
      setPhase("play");
      setSr(`みながら、あそびます。${labelOf(r.parts[0])}を、おいてください。`);
      focusSoon(() => holdRef.current);
    }
  };

  /** ［目かくしをする］（数え終わるのを待たずに） */
  const blindNow = () => {
    if (phase !== "look" || !round) return;
    primeAudio();
    setPhase("play");
    blindSound();
    setSr(`目かくしをしました。${labelOf(round.parts[0])}を、おいてください。`);
    focusSoon(() => holdRef.current);
  };

  const quit = () => {
    reset();
    setRound(null);
    setPhase("start");
    setSr("はじめの画面にもどりました。");
    focusSoon(() => goRef.current);
  };

  /* ── おく ── */

  const place = (tl: Pos) => {
    if (phase !== "play" || !round || !cur) return;
    primeAudio();
    const i = round.placed.length;
    const placed = [...round.placed, tl];
    setRound({ ...round, placed });
    petaSound(i);
    if (round.mode === "blind") {
      const c = centerOf(cur, tl);
      setPops((list) => [...list.slice(-2), { id: round.id * 10 + i, x: c.x, y: c.y }]);
    }
    const next = round.parts[placed.length];
    if (next) {
      setSr(`${labelOf(cur)}を、おきました（${placed.length} / ${round.parts.length}）。つぎは、${labelOf(next)}。`);
      return;
    }
    setPhase("done");
    setSr(round.mode === "blind" ? "ぜんぶ、おけました。［目かくしをとる］を押すと、顔があらわれます。" : "ぜんぶ、おけました。［できあがり！］を押すと、点が出ます。");
    focusSoon(() => revealRef.current);
  };

  /** 置く所の上の、パーツの左上（置く所の外なら null） */
  const cellAt = (clientX: number, clientY: number): { tl: Pos; cell: number; ox: number; oy: number } | null => {
    const st = stageRef.current;
    if (!st || !cur) return null;
    const r = st.getBoundingClientRect();
    const ox = r.left + st.clientLeft;
    const oy = r.top + st.clientTop;
    const cell = st.clientWidth / G;
    if (clientX < ox || clientY < oy || clientX > ox + st.clientWidth || clientY > oy + st.clientHeight) return null;
    return { tl: topLeftAt(cur, (clientX - ox) / cell, (clientY - oy) / cell), cell, ox, oy };
  };

  /** 手に持っているパーツを動かす（置く所の上では、マスにそろえて見せる） */
  const moveGhost = (clientX: number, clientY: number) => {
    const st = stageRef.current;
    if (!st || !cur) return;
    const hit = cellAt(clientX, clientY);
    if (hit) {
      setGhost({ left: hit.ox + hit.tl.x * hit.cell, top: hit.oy + hit.tl.y * hit.cell, cell: hit.cell });
      return;
    }
    const cell = st.clientWidth / G;
    setGhost({ left: clientX - (wOf(cur.rows) * cell) / 2, top: clientY - (cur.rows.length * cell) / 2, cell });
  };

  /* ── 指・マウス ── */

  const stageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== "play" || !cur || dragRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // 文字をえらんだり、フォーカスが動いたりしないように
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、置く所の上なら動かせる */
    }
    dragRef.current = { pid: e.pointerId, from: "stage", x0: e.clientX, y0: e.clientY, moved: true };
    setKbd(false);
    moveGhost(e.clientX, e.clientY);
  };

  const trayDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (phase !== "play" || !cur || dragRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、ボタンの上なら動かせる */
    }
    dragRef.current = { pid: e.pointerId, from: "tray", x0: e.clientX, y0: e.clientY, moved: false };
    setKbd(false);
  };

  /** 置く所の上：引いているとき＋マウスをのせているとき（マウスは、押さなくてもパーツがついてくる。押した所における） */
  const stageMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current && e.pointerType === "mouse" && phase === "play" && cur) {
      setKbd(false);
      moveGhost(e.clientX, e.clientY);
      return;
    }
    onMove(e);
  };

  const stageLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current && e.pointerType === "mouse") setGhost(null);
  };

  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pid !== e.pointerId) return;
    // 台から：少し動かしてから持ち上げる（押しただけでは、持ち上げない）
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      dragRef.current = { ...d, moved: true };
    }
    moveGhost(e.clientX, e.clientY);
  };

  const onUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pid !== e.pointerId) return;
    dragRef.current = null;
    setGhost(null);
    if (!d.moved) return;
    if (d.from === "tray") skipClickRef.current = e.timeStamp + 500;
    const hit = cellAt(e.clientX, e.clientY);
    if (hit) place(hit.tl);
    else if (d.from === "tray") setTipBump((n) => n + 1);
  };

  const onCancel = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pid !== e.pointerId) return;
    dragRef.current = null;
    setGhost(null);
  };

  /** 台のパーツを押した：キーボード（Enter・スペース）なら置く所へ。指・マウスで押しただけなら、使い方をゆらす */
  const trayClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (e.timeStamp < skipClickRef.current) return;
    if (e.detail === 0) {
      setKbd(true);
      stageRef.current?.focus();
      return;
    }
    setTipBump((n) => n + 1);
  };

  /* ── キーボード（置く所をえらんで、矢印で動かし、Enter・スペースでおく） ── */

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (phase !== "play" || !cur) return;
    const step = e.shiftKey ? 4 : 1;
    const move = (dx: number, dy: number) => setCursor((c) => ({ x: clamp(c.x + dx, 0, G), y: clamp(c.y + dy, 0, G) }));
    switch (e.key) {
      case "ArrowLeft":
        move(-step, 0);
        break;
      case "ArrowRight":
        move(step, 0);
        break;
      case "ArrowUp":
        move(0, -step);
        break;
      case "ArrowDown":
        move(0, step);
        break;
      case "Enter":
      case " ":
        if (!e.repeat) place(topLeftAt(cur, cursor.x, cursor.y));
        break;
      default:
        return;
    }
    e.preventDefault();
    setKbd(true);
  };

  /* ── 目かくしをとる ── */

  const reveal = () => {
    if (phase !== "done" || !round) return;
    primeAudio();
    const score = scoreOf(round);
    const comment = commentOf(round, score, rnd());
    const isBlind = round.mode === "blind";
    const r0 = getRec();
    const prev = isBlind ? r0.best : r0.easy;
    saveRec({
      v: 1,
      best: isBlind ? Math.max(r0.best, score) : r0.best,
      easy: isBlind ? r0.easy : Math.max(r0.easy, score),
      plays: r0.plays + 1,
    });
    setShown(0);
    setResult({ id: round.id, mode: round.mode, score, comment, prev, better: score > prev });
    setAnswer(false);
    setSaid("");
    setPhase("result");
    janSound(isBlind);
    laughSound(score, (COUNT_DELAY + COUNT_MS) / 1000);
    setSr(`${isBlind ? "目かくしをとりました。" : ""}${score} 点。${comment}`);
    // おねがい・ひみつは、点が出てから
    scheduleReward(() => {
      track("fuku");
      if (isBlind && score >= MASTER) unlock("fuku");
    });
    focusSoon(() => againRef.current);
  };

  /* ── 保存（あの日のフォトフレームと同じ流れ） ── */

  const save = async () => {
    if (busy || !round || !result) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const h = headRef.current;
      const font = (h ? getComputedStyle(h).fontFamily : "") || "sans-serif";
      const day = todayKey().replace(/-/g, ".");
      try {
        await Promise.race([document.fonts.load(`48px ${font}`, `白紙ふくわらい「」${result.comment}0123456789点（）目かくしみながら.エンカレ夢中万博`), wait(1500)]);
      } catch {
        /* 字が読みこめなくても、ふつうの字で描く */
      }
      const cv = document.createElement("canvas");
      cv.width = CW;
      cv.height = CH;
      const x = cv.getContext("2d");
      if (!x) throw new Error("no canvas");
      drawCard(x, round, result, font, day);
      const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
      cv.width = 0;
      cv.height = 0;
      if (!blob) throw new Error("no image");
      // スマホ（さわる画面）は、写真に残せるように「共有」から。できなければ、画像を大きく見せて長押しで保存。パソコンはファイルで保存
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "白紙ふくわらい" });
          setSaid("画像を、共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setPreview(URL.createObjectURL(blob));
        setSaid("画像を出しました。長押しして保存してください。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setFlash((f) => f + 1);
      if (soundOn()) [0, 7, 12].forEach((n, k) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, k * 0.08));
      setSaid(`画像を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };

  const closePreview = () => {
    setPreview(null);
    saveRef.current?.focus();
  };

  /* ── 見た目 ── */

  const face = round?.face ?? FACE0;
  const seeing = round?.mode === "see";
  const showFace = phase === "start" || phase === "look" || phase === "result" || (seeing && (phase === "play" || phase === "done"));
  const showParts = phase === "result" || (seeing && (phase === "play" || phase === "done"));
  const covered = blind && (phase === "play" || phase === "done");
  const revealing = phase === "result" && result?.mode === "blind";
  const cursorTl = cur && kbd && focused ? topLeftAt(cur, cursor.x, cursor.y) : null;
  const total = round?.parts.length ?? 8;
  const done = round?.placed.length ?? 0;
  const best = rec.best < 0 ? "未記録" : `${rec.best} 点`;
  const bestEasy = rec.easy < 0 ? "未記録" : `${rec.easy} 点`;
  const modeTag = (m: Mode) => <span className={m === "blind" ? "hs-fk-mode is-blind" : "hs-fk-mode"}>{m === "blind" ? "目かくし" : "みながら"}</span>;

  const stageLabel =
    phase === "play"
      ? `顔の紙（パーツをおく所）${blind ? "。目かくし中なので、なにも見えません" : ""}`
      : phase === "done"
        ? blind
          ? "目かくし中の、白い紙"
          : "パーツをぜんぶおいた、しろの顔"
        : phase === "result" && result
          ? `できた顔（${result.score} 点・${result.comment}）`
          : "しろの顔。目・まゆ・はな・くち・ほっぺが無い、のっぺらぼう";

  const stageCls = ["hs-fk-stage", `is-${phase}`, covered ? "is-covered" : "", revealing ? "is-reveal" : "", phase === "result" && seeing ? "is-ta" : ""].filter(Boolean).join(" ");

  const partStyle = (p: Part, at: Pos, i = 0): CSSProperties =>
    ({ left: pct(at.x), top: pct(at.y), width: pct(wOf(p.rows)), height: pct(p.rows.length), "--i": i }) as CSSProperties;

  return (
    <section className="hm-sec hs-fk" aria-labelledby="hs-fk-h">
      <div className="hm-wrap">
        <h2 id="hs-fk-h" ref={headRef} className="hm-h2 px-title">
          白紙
          <wbr />
          ふくわらい
        </h2>
        <p className="hm-lead">
          <span className="keep">お正月のあそび「ふくわらい」。</span>
          <span className="keep">目かくしをして、</span>
          <span className="keep">しろの顔に</span>
          <span className="keep">まゆ・目・はな・くち・ほっぺを</span>
          <span className="keep">おいていこう。</span>
          <span className="keep">どんな顔になるかな？</span>
        </p>

        <div className="hs-fk-game">
          <div className="hs-fk-left">
            <div
              ref={stageRef}
              className={stageCls}
              role={phase === "play" ? "application" : "img"}
              aria-label={stageLabel}
              aria-describedby={phase === "play" ? "hs-fk-kbd" : undefined}
              tabIndex={phase === "play" ? 0 : undefined}
              onPointerDown={stageDown}
              onPointerMove={stageMove}
              onPointerLeave={stageLeave}
              onPointerUp={onUp}
              onPointerCancel={onCancel}
              onLostPointerCapture={onCancel}
              onKeyDown={onKey}
              onFocus={(e) => {
                setFocused(true);
                if (e.currentTarget.matches(":focus-visible")) setKbd(true);
              }}
              onBlur={() => setFocused(false)}
              onContextMenu={phase === "play" ? (e) => e.preventDefault() : undefined}
            >
              {showFace && (
                <span className="hs-fk-px hs-fk-face" style={{ left: pct(face.x), top: pct(face.y), width: pct(ART_W), height: pct(FH) }} aria-hidden="true">
                  <Pixels rows={FACE} size={ART_W * 6} className="hs-fk-svg" />
                </span>
              )}
              {answer &&
                phase === "result" &&
                round?.parts.map((p, i) => {
                  const t = targetOf(p, round.face);
                  return (
                    <span key={`a${i}`} className="hs-fk-px hs-fk-ans" style={partStyle(p, topLeftAt(p, t.x, t.y))} aria-hidden="true">
                      <Pixels rows={p.rows} size={wOf(p.rows) * 6} className="hs-fk-svg" style={{ color: p.tint }} />
                    </span>
                  );
                })}
              {showParts &&
                round?.placed.map((at, i) => {
                  const p = round.parts[i];
                  return (
                    <span key={`${round.id}-${i}`} className="hs-fk-px hs-fk-part" style={partStyle(p, at, i)} aria-hidden="true">
                      <Pixels rows={p.rows} size={wOf(p.rows) * 6} className="hs-fk-svg" style={{ color: p.tint }} />
                    </span>
                  );
                })}
              {cur && cursorTl && (
                <span className="hs-fk-px hs-fk-cur" style={partStyle(cur, cursorTl)} aria-hidden="true">
                  <Pixels rows={cur.rows} size={wOf(cur.rows) * 6} className="hs-fk-svg" style={{ color: cur.tint }} />
                </span>
              )}
              {pops.map((p) => (
                <span
                  key={p.id}
                  className="hs-fk-pop"
                  style={{ left: pct(p.x), top: pct(p.y) }}
                  aria-hidden="true"
                  onAnimationEnd={() => setPops((list) => list.filter((q) => q.id !== p.id))}
                >
                  ぺた！
                </span>
              ))}
              {phase === "start" && (
                <span className="hs-fk-bubble" aria-hidden="true">
                  かおを つくって！
                </span>
              )}
              {phase === "look" && (
                <span className="hs-fk-lookb" aria-hidden="true">
                  よく見て！<b key={look}>{look}</b>
                </span>
              )}
              {(covered || revealing) && (
                <span key={revealing ? "off" : "on"} className={revealing ? "hs-fk-rib is-off" : "hs-fk-rib"} aria-hidden="true">
                  <Sprite name="bandana" size={24} style={{ color: "#ffffff" }} />
                  目かくし中
                </span>
              )}
              {flash > 0 && <span key={flash} className="hs-fk-flash" aria-hidden="true" />}
            </div>
          </div>

          <div ref={sideRef} className="hs-fk-side">
            {phase === "start" && (
              <div className="hs-fk-panel hs-fk-start">
                <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-fk-go" onClick={() => start("blind")}>
                  <Sprite name="bandana" size={30} style={{ color: "#ffffff" }} />
                  目かくしで あそぶ
                </button>
                <button type="button" className="hm-btn hs-fk-go" onClick={() => start("see")}>
                  <Pixels rows={I_EYE} size={30} className="hs-fk-eye" />
                  みながら あそぶ
                </button>
                <p className="hs-fk-note">
                  <span className="keep">「みながら」は、</span>
                  <span className="keep">顔を見ながら</span>
                  <span className="keep">おけます</span>
                  <span className="keep">（小さい子むけ）。</span>
                </p>
                <dl className="hs-fk-rec">
                  <div>
                    <dt>目かくしの いちばん</dt>
                    <dd>{best}</dd>
                  </div>
                  <div>
                    <dt>みながらの いちばん</dt>
                    <dd>{bestEasy}</dd>
                  </div>
                  <div>
                    <dt>あそんだ回数</dt>
                    <dd>{`${rec.plays} 回`}</dd>
                  </div>
                </dl>
              </div>
            )}

            {phase === "look" && (
              <div className="hs-fk-panel hs-fk-look">
                <p className="hs-fk-big">
                  <span className="keep">顔の場所を、</span>
                  <span className="keep">よく見て！</span>
                </p>
                <p className="hs-fk-sub">
                  <span className="keep">{`${look} 秒で`}</span>
                  <span className="keep">目かくしになります。</span>
                </p>
                <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-fk-go" onClick={blindNow}>
                  <Sprite name="bandana" size={30} style={{ color: "#ffffff" }} />
                  目かくしをする
                </button>
              </div>
            )}

            {phase === "play" && cur && round && (
              <div className="hs-fk-panel hs-fk-play">
                <div className="hs-fk-tray">
                  <button
                    ref={holdRef}
                    type="button"
                    className={ghost ? "hs-fk-hold is-out" : "hs-fk-hold"}
                    aria-label={`いまのパーツ：${labelOf(cur)}。押すと、顔の紙をえらびます（矢印キーで動かして、Enter キーでおく）`}
                    onPointerDown={trayDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={onCancel}
                    onLostPointerCapture={onCancel}
                    onClick={trayClick}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <span key={done} className="hs-fk-hold-in">
                      <Pixels rows={cur.rows} size={Math.min(66, wOf(cur.rows) * 8)} className="hs-fk-tsvg" style={{ color: cur.tint }} />
                    </span>
                  </button>
                  <div className="hs-fk-what">
                    <p className="hs-fk-name">
                      {cur.name}
                      {cur.of > 1 && <small>{cur.nth ? "（ふたつめ）" : "（ひとつめ）"}</small>}
                    </p>
                    <p className="hs-fk-count">
                      <b>{done + 1}</b>
                      <span>{` / ${total}`}</span>
                    </p>
                    <ol className="hs-fk-dots" aria-hidden="true">
                      {DYES.map((c, i) => (
                        <li key={c} className={i < done ? "is-done" : i === done ? "is-now" : undefined} style={{ "--c": c } as CSSProperties} />
                      ))}
                    </ol>
                  </div>
                </div>
                <p key={tipBump} className={tipBump ? "hs-fk-tip is-bump" : "hs-fk-tip"}>
                  <span className="keep">パーツを、</span>
                  <span className="keep">顔の紙まで</span>
                  <span className="keep">引っぱって</span>
                  <span className="keep">おこう。</span>
                  <span className="keep">おきたい所を</span>
                  <span className="keep">押しても</span>
                  <span className="keep">おけます。</span>
                </p>
                <div className="hs-fk-row">
                  {modeTag(round.mode)}
                  <button type="button" className="hm-btn hs-fk-sm" onClick={quit}>
                    やめる
                  </button>
                </div>
              </div>
            )}

            {phase === "done" && round && (
              <div className="hs-fk-panel hs-fk-done">
                <p className="hs-fk-big">ぜんぶ おけた！</p>
                <button ref={revealRef} type="button" className="hm-btn hm-btn--main hs-fk-go hs-fk-reveal" onClick={reveal}>
                  {blind ? (
                    <>
                      <Sprite name="bandana" size={30} style={{ color: "#ffffff" }} />
                      目かくしをとる
                    </>
                  ) : (
                    <>
                      <Sprite name="sparkle" size={28} />
                      できあがり！
                    </>
                  )}
                </button>
                <div className="hs-fk-row">
                  {modeTag(round.mode)}
                  <button type="button" className="hm-btn hs-fk-sm" onClick={quit}>
                    やめる
                  </button>
                </div>
              </div>
            )}

            {phase === "result" && result && (
              <div className="hs-fk-panel hs-fk-res">
                <p className="hs-fk-score" aria-hidden="true">
                  <b>{shown}</b>
                  <span>点</span>
                </p>
                <p className="hs-fk-say" aria-hidden="true">
                  {result.comment}
                </p>
                <p className="hs-fk-tags">
                  {modeTag(result.mode)}
                  {result.better && <span className="hs-fk-tag">ベスト更新！</span>}
                </p>
                <p className="hs-fk-best">{result.mode === "blind" ? `目かくしの いちばん：${best}` : `みながらの いちばん：${bestEasy}`}</p>
                {result.mode === "see" && (
                  <p className="hs-fk-next">
                    <span className="keep">つぎは「目かくし」でも</span>
                    <span className="keep">ためしてみよう！</span>
                  </p>
                )}
                <div className="hs-fk-acts">
                  <button ref={againRef} type="button" className="hm-btn hm-btn--main hs-fk-go" onClick={() => start(result.mode)}>
                    もういちど
                  </button>
                  <button ref={saveRef} type="button" className="hm-btn hs-fk-go" onClick={save} aria-busy={busy}>
                    {busy ? "保存中…" : "画像で保存"}
                  </button>
                </div>
                <div className="hs-fk-row">
                  <button type="button" className="hs-fk-chip" aria-pressed={answer} onClick={() => setAnswer((a) => !a)}>
                    こたえを見る
                  </button>
                  <button type="button" className="hs-fk-chip" onClick={quit}>
                    あそびかたを えらぶ
                  </button>
                </div>
                <p className="hs-fk-said" aria-live="polite">
                  {said}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="hs-fk-bar">
          <SoundSwitch />
        </div>
        <p className="hs-fk-keys">
          <span className="keep">キーボードでも：</span>
          <span className="keep">顔の紙をえらんで、</span>
          <span className="keep">矢印キーで動かし、</span>
          <span className="keep">Enter キーでおく</span>
          <span className="keep">（Shift キーで大きく動く）</span>
        </p>
        <p id="hs-fk-kbd" className="sr-only">
          矢印キーで、いまのパーツを動かします（Shift キーといっしょだと大きく動きます）。Enter キーかスペースキーで、おきます。
        </p>
        <p className="sr-only" aria-live="polite">
          {sr}
        </p>

        {preview && (
          <div
            className="hs-fk-preview"
            role="dialog"
            aria-modal="true"
            aria-label="保存する画像"
            onKeyDown={(e) => {
              if (e.key === "Escape") closePreview();
            }}
          >
            <div className="hs-fk-preview-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
              <img src={preview} alt="白紙ふくわらいでできた顔の画像" />
              <p>
                <span className="keep">画像を長押しして、</span>
                <span className="keep">「写真に保存」などを選んでください。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
      {ghost &&
        cur &&
        createPortal(
          <span
            className="hs-fk-ghost"
            style={{ left: ghost.left, top: ghost.top, width: wOf(cur.rows) * ghost.cell, height: cur.rows.length * ghost.cell }}
            aria-hidden="true"
          >
            <Pixels rows={cur.rows} size={wOf(cur.rows) * 6} className="hs-fk-svg" style={{ color: cur.tint }} />
          </span>,
          document.body,
        )}
    </section>
  );
}
