"use client";

/*
 * 空の飾り（ひみつのホームの表紙）。見ている人の端末の時計で、朝・昼・夕方・夜と、季節・日にちで変わる。
 * 2026-11-30 ユーザー「3 周目も足す」（「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」の続き）
 * - 朝・昼（5〜16 時）：お日さま（ゆっくり光る）と、流れる雲。元日の朝は「初日の出」
 * - 夕方（16〜19 時）：低いオレンジの夕日と、あたたかい色の空
 * - 夜（19〜5 時）：三日月・またたく星・ときどき流れ星。クリスマス（12/24・25）の夜は、サンタのそりが空を横切る
 * - 季節・日にち（時刻の飾りに重ねる）：雪（12/1〜2 月末）・雪だるま（12/1〜1/31）・クリスマスツリー（12/20〜25）・
 *   桜の花びら（3/25〜4/15）・2027 年からの 11/27〜29 は「〇 周年」の旗と紙ふぶき
 * - 押せる：お日さま（光る。続けて 3 回でサングラス）・お月さま（三日月 → 半月 → 満月。流れ星が流れる）・
 *   雪だるま（マフラーが 8 色に変わる。音はドレミ）・ツリー（ライトが光って、ジングルベルを 1 節ずつ）・旗（紙ふぶき）。
 *   どれかを押すと、ひみつ「空のひみつ」。音は［音を出す］がオンのときだけ
 * 置き場所：題字・日付・手紙・札・小物と重ならない所を、画面で測って決める（スマホ〜パソコン、「文字を大きく」でも重ならない。
 *   入る所がないときは出さない）。雪・花びら・紙ふぶき・星・雲は、字の下の層（押せない）
 * サーバーは見る人の時刻を知らないので、サーバーでは何も描かない（画面が動き出してから決める。1 分ごとに見直す）
 * 手元（next dev）だけ：?hsSky=2026-12-24T21:00 のように、時刻を変えて見られる（撮って確かめるため）
 * v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）：本当の満月の夜（月の満ち欠けを計算。前後 1 日くらい）は、
 *   お月さまが はじめから満月（うさぎつき）で、知らせ「こんやは まんげつ！」と、かくれたひみつ「まんげつの よる」（mangetsu）
 * v0.54.0：お正月（1/1〜7）の「あけましておめでとう」は、表紙の 題字に なった（oshogatsu-parts.tsx）ので、空の 札は やめた。
 *   表紙の すぐ下に かざりだなが 出る あいだは、雪だるまは 手紙の 上に（地面が なくなるので）。見本の 時計にも あわせる
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent } from "react";
import { Pixels } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { previewNow, useNy } from "./oshogatsu-core";
import { DYES } from "./secret-paint-engine";
import { playNote } from "./secret-sound";
import { emit, getSaved, primeAudio, track, unlock } from "./secret-store";
import "../secret-sky.css";

/* ───── ドット絵（1 文字 = 1 マス。色の文字は components/pixel/sprites.tsx の PAL） ───── */

type Rows = readonly string[];
type Pt = readonly [number, number];

const grid = (w: number, h: number, f: (x: number, y: number) => string): Rows =>
  Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => f(x, y)).join(""));
const blank = (w: number, h: number) => grid(w, h, () => ".");

/** 決まったマスに色を置く */
function put(rows: Rows, pts: readonly Pt[], ch: string): Rows {
  const a = rows.map((r) => r.split(""));
  for (const [x, y] of pts) if (a[y]?.[x] !== undefined) a[y][x] = ch;
  return a.map((r) => r.join(""));
}

/** 形（中か外か）に、紺のふちを付けて描く */
function shape(w: number, h: number, inside: (x: number, y: number) => boolean, fill: (x: number, y: number) => string): Rows {
  return grid(w, h, (x, y) => {
    if (!inside(x, y)) return ".";
    const edge = !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1);
    return edge ? "k" : fill(x, y);
  });
}

// お日さま・お月さま（19×19。まん中は 9）
const N = 19;
const C = 9;

/** お日さまの丸（左上が光り、右下が濃い） */
function sunDisc(fill: string, shade: string, hi: string): Rows {
  return grid(N, N, (x, y) => {
    const dx = x - C;
    const dy = y - C;
    const d = Math.hypot(dx, dy);
    if (d > 6.4) return ".";
    if (d > 5.4) return "k";
    if (d > 4.1 && dx + dy > 3.5) return shade;
    if (d > 4.5 && dx + dy < -5) return hi;
    return fill;
  });
}

/** お日さまの光（a：たて・よこが長い、b：ななめが長い。かわるがわる出して、きらきらさせる） */
const RAY_A = put(blank(N, N), [[9, 0], [9, 1], [9, 17], [9, 18], [0, 9], [1, 9], [17, 9], [18, 9], [3, 3], [15, 3], [3, 15], [15, 15]], "o");
const RAY_B = put(blank(N, N), [[9, 1], [9, 17], [1, 9], [17, 9], [2, 2], [3, 3], [16, 2], [15, 3], [2, 16], [3, 15], [16, 16], [15, 15]], "o");

/** にこにこの顔（目・口・ほっぺ）。sleepy は、ねむそうな目 */
function smile(rows: Rows, eyes: "open" | "sleepy"): Rows {
  const r = put(rows, eyes === "open" ? [[7, 7], [7, 8], [11, 7], [11, 8]] : [[6, 8], [7, 8], [11, 8], [12, 8]], "k");
  return put(put(r, [[7, 11], [8, 12], [9, 12], [10, 12], [11, 11]], "k"), [[5, 10], [13, 10]], "r");
}

const SUN = smile(sunDisc("y", "o", "w"), "open");
/** 夕日（オレンジ。ねむそうな目） */
const SUN_EVE = smile(sunDisc("o", "r", "y"), "sleepy");
/** サングラス（お日さまを続けて 3 回押すと） */
const SHADES = put(
  put(blank(N, N), [[4, 7], [5, 7], [6, 7], [7, 7], [8, 7], [9, 7], [10, 7], [11, 7], [12, 7], [13, 7], [14, 7], [5, 8], [7, 8], [8, 8], [10, 8], [12, 8], [13, 8], [6, 9], [7, 9], [11, 9], [12, 9]], "k"),
  [[6, 8], [11, 8]],
  "w",
);

const inMoon = (x: number, y: number) => Math.hypot(x - C, y - C) <= 6.9;
/** お月さま 3 つの形（三日月 → 半月 → 満月）。三日月と半月はねむっていて、満月で目をさます */
const MOONS: readonly Rows[] = [
  [
    "...................",
    ".......kkkk........",
    ".....kkyyk.........",
    "....kyyyk..........",
    "...kyyyk...........",
    "...kyyyk...........",
    "..kyyyyk...........",
    "..kyyyyk...........",
    "..kykkyk...........",
    "..kyyryk...........",
    "..kyyyyyk..........",
    "..kyyyyyk..........",
    "...kyyyyyk.........",
    "...kyyyyyyk........",
    "....kyyyyyykkkk....",
    ".....kkyyoooook....",
    ".......kkkkkkk.....",
    "...................",
    "...................",
  ],
  put(
    put(
      shape(N, N, (x, y) => inMoon(x, y) && x >= C, (x, y) => (x - C + (y - C) > 6 ? "o" : "y")),
      [[11, 8], [12, 8], [12, 11], [13, 12], [14, 11]],
      "k",
    ),
    [[14, 9]],
    "r",
  ),
  smile(
    shape(N, N, inMoon, (x, y) => (x - C + (y - C) > 6.5 ? "o" : "y")),
    "open",
  ),
];

/** 満月に乗ってくる、うさぎ（白。耳の中は CSS の color） */
const BUNNY: Rows = [".k.k....", "kwkwk...", "kckck...", "kckck...", "kwwwkk..", "kwkwwk..", "kwwwwwk.", "kwwwwwwk", ".kwwwwk.", "..kkkk.."];

/** 雪だるま（17×22。バケツの帽子・にんじんの鼻。マフラーは CSS の color で 8 色に） */
const SNOWMAN: Rows = (() => {
  const head = (x: number, y: number) => Math.hypot(x - 8, y - 8.6) <= 4.4;
  const body = (x: number, y: number) => Math.hypot(x - 8, y - 15.6) <= 6.1 && y <= 21;
  let r = shape(17, 22, (x, y) => head(x, y) || body(x, y), (x, y) => (x - 8 + (y - 15.6) > 4.5 && y > 12 ? "l" : "w"));
  r = put(r, [[6, 1], [7, 1], [8, 1], [9, 1], [10, 1], [5, 2], [5, 3], [5, 4], [11, 2], [11, 3], [11, 4], [4, 5], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5], [10, 5], [11, 5], [12, 5]], "k");
  r = put(r, [[6, 2], [7, 2], [8, 2], [9, 2], [6, 3], [7, 3], [8, 3], [9, 3], [6, 4], [7, 4], [8, 4], [9, 4]], "b");
  r = put(r, [[10, 2], [10, 3], [10, 4]], "B");
  r = put(r, [[6, 8], [10, 8], [8, 15], [8, 17], [8, 19]], "k");
  r = put(r, [[8, 9], [9, 9]], "o");
  r = put(r, [[5, 10], [11, 10]], "r");
  // マフラー（首に巻いて、右にたれる）
  r = put(r, [[4, 12], [5, 12], [6, 12], [7, 12], [8, 12], [9, 12], [10, 12], [11, 12], [12, 12], [5, 13], [6, 13], [7, 13], [8, 13], [9, 13], [10, 13], [11, 13], [10, 14], [11, 14], [10, 15], [11, 15], [10, 16], [11, 16]], "c");
  // 枝の手
  return put(r, [[2, 13], [1, 12], [0, 11], [1, 14], [14, 13], [15, 12], [16, 11], [15, 14]], "T");
})();

/** クリスマスツリー（15×20）。ライトは別の 2 枚（a・b）を、かわるがわる光らせる */
const TREE: Rows = [
  ".......y.......",
  "......yyy......",
  ".......y.......",
  "......kgk......",
  ".....kgggk.....",
  "....kgggGGk....",
  "...kgggggGGk...",
  "....kkgggkk....",
  "....kggggGk....",
  "...kgggggGGk...",
  "..kgggggggGGk..",
  "...kkgggggkk...",
  "...kggggggGk...",
  "..kgggggggGGk..",
  ".kgggggggggGGk.",
  "kgggggggggggGGk",
  "kkkkkkkkkkkkkkk",
  "......kTk......",
  "......kTk......",
  "......kkk......",
];
const LIGHTS_A = put(put(put(blank(15, 20), [[6, 5], [9, 10], [4, 14]], "r"), [[8, 8], [5, 12], [11, 14]], "s"), [[7, 13], [3, 10]], "y");
const LIGHTS_B = put(put(put(blank(15, 20), [[8, 5], [5, 9], [9, 13]], "y"), [[6, 10], [2, 15], [12, 15]], "p"), [[10, 11], [7, 15]], "r");
/** てっぺんの星が光る（押したとき） */
const TREE_STAR = put(blank(15, 20), [[7, 0], [6, 1], [7, 1], [8, 1], [7, 2], [5, 1], [9, 1], [7, 3]], "w");

/** 雲（26×12）。昼：白・ふちはうすい水色。夕方：夕焼け（ふちは紫・下はオレンジ・中は CSS の color） */
function cloud(edge: string, top: string, bottom: string): Rows {
  const blobs = [
    [6.5, 7.2, 4.2],
    [12.5, 5.3, 5.2],
    [19, 7, 4.4],
  ] as const;
  const inside = (x: number, y: number) => y <= 10 && blobs.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) <= r);
  return grid(26, 12, (x, y) => {
    if (!inside(x, y)) return ".";
    const e = !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1);
    return e ? edge : y >= 9 ? bottom : top;
  });
}
const CLOUD = cloud("s", "w", "l");
const CLOUD_EVE = cloud("p", "c", "o");

/** サンタのそり（左へ飛ぶ。トナカイの鼻は赤） */
const SANTA: Rows = [
  "..k.k...........................",
  "..kkk...................rr......",
  ".kkk...................rrrrw....",
  "rkkk..................kwwwk.....",
  "..kkkkkkk............kwwwwk.....",
  "..kkkkkkkkkkkkk......krrrrrrk...",
  ".k.k...k.k....k....krrrrrrrrk...",
  "k...k.k...k....kkkkkkkkkkkkkkkk.",
  "...............kkrrrrrrrrrrrrk..",
  "................kkkkkkkkkkkkkk..",
];

/** 星（紺のふち。昼の色の空でも見える） */
const STAR: Rows = ["..k..", ".kyk.", "kywyk", ".kyk.", "..k.."];
/** 流れ星（左下へ流れる。頭が左下） */
const SHOOT: Rows = ["...........ll", ".........ll..", ".......yy....", ".....yy......", "..kyy........", ".kwyk........", "kwwk.........", ".kk.........."];
const FLAKE: Rows = ["...w...", ".w.w.w.", "..www..", "wwwwwww", "..www..", ".w.w.w.", "...w..."];
const FLAKE_S: Rows = [".w.", "www", ".w."];
/** 桜の花びら（色は CSS の color） */
const PETAL: Rows = ["c.c..", "cccc.", "ccccc", ".cccc", "..cc."];

/* ───── いつ・何を出すか ───── */

type Time = "day" | "eve" | "night";
type Scene = {
  time: Time;
  snow: boolean;
  snowman: boolean;
  xmas: boolean;
  sakura: boolean;
  /** 何周年か（0 は出さない） */
  years: number;
  /** 元日の朝（初日の出） */
  hatsuhi: boolean;
  /** クリスマス（12/24・25）の夜は、サンタのそりが飛ぶ */
  santa: boolean;
  /** v0.48.0：本当の満月の夜（はじめから満月で、うさぎも乗っている。かくれたひみつ「まんげつの よる」） */
  full: boolean;
};

/** 月の満ち欠け（0 新月 … 0.5 満月 … 1 新月）。2000-01-06 18:14（世界時）の新月から、平均の長さ（29.53 日）で数える。ずれは半日くらい */
const SYNODIC_DAYS = 29.530588853;
const NEW_MOON_2000 = Date.UTC(2000, 0, 6, 18, 14);
export function moonPhase(d: Date): number {
  const days = (d.getTime() - NEW_MOON_2000) / 86_400_000;
  return (((days / SYNODIC_DAYS) % 1) + 1) % 1;
}
/** その時刻に、お月さまの光って見える割合（0〜1）。0.985 より大きいと「まんげつ」（満月の前後 1 日くらい） */
export const moonLit = (d: Date) => (1 - Math.cos(2 * Math.PI * moonPhase(d))) / 2;

/** その時刻の空（端末の時計の、その土地の時刻で） */
function sceneOf(d: Date): Scene {
  const h = d.getHours();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const time: Time = h >= 5 && h < 16 ? "day" : h >= 16 && h < 19 ? "eve" : "night";
  return {
    time,
    // 2 月は 29 日（うるう年）も雪
    snow: m === 12 || m <= 2,
    snowman: m === 12 || m === 1,
    xmas: m === 12 && day >= 20 && day <= 25,
    sakura: (m === 3 && day >= 25) || (m === 4 && day <= 15),
    // 開催日（2026-11-28）から何年。2027 年から、毎年 11/27〜29 の 3 日間
    years: m === 11 && day >= 27 && day <= 29 && d.getFullYear() >= 2027 ? d.getFullYear() - 2026 : 0,
    hatsuhi: m === 1 && day === 1 && time === "day",
    santa: m === 12 && (day === 24 || day === 25) && time === "night",
    full: time === "night" && moonLit(d) >= 0.985,
  };
}

/** いまの時刻（手元だけ、?hsSky= で変えられる） */
function clock(): Date {
  const pv = previewNow();
  if (pv !== null) return new Date(pv);
  if (process.env.NODE_ENV !== "production") {
    const q = new URLSearchParams(window.location.search).get("hsSky");
    const t = q ? Date.parse(q) : NaN;
    if (!Number.isNaN(t)) return new Date(t);
  }
  return new Date();
}

// 空の形を文字にして渡す（同じ空なら同じ文字なので、描き直さない）
const snapshot = () => JSON.stringify(sceneOf(clock()));
/** 1 分ごとと、タブに戻ってきたときに見直す（開いたままでも、昼から夜へ変わる） */
function subscribe(fn: () => void) {
  const t = window.setInterval(fn, 60_000);
  document.addEventListener("visibilitychange", fn);
  return () => {
    window.clearInterval(t);
    document.removeEventListener("visibilitychange", fn);
  };
}

/* ───── 降るもの（雪・花びら・紙ふぶき）。いつも同じ並び（Math.random は使わない） ───── */

function seq(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Drop = { x: number; d: number; dl: number; sw: number; sd: number; k: number; sy: number };
/** n こ。横の位置は、前から何こ取ってもばらける並び（スマホでは前の半分ほどだけ出す。secret-sky.css） */
function drops(n: number, seed: number, d0: number, d1: number): Drop[] {
  const r = seq(seed);
  return Array.from({ length: n }, (_, i) => {
    const d = d0 + r() * (d1 - d0);
    return { x: ((i * 0.618034 + r() * 0.06) % 1) * 96 + 2, d, dl: -r() * d, sw: 6 + r() * 16, sd: 2.4 + r() * 2.6, k: r() < 0.4 ? 1 : 0, sy: 6 + r() * 88 };
  });
}
const SNOWS = drops(22, 7, 10, 17);
const PETALS = drops(16, 11, 11, 17);
const CONFETTI = drops(24, 5, 6, 10);
/** 旗を押したときの紙ふぶき（1 回だけ降る） */
const BURST = drops(18, 23, 2.2, 3.4);

/** 星の場所（横 %・たて %・大きさ px）。題字・手紙の多い左とまん中は少なめ */
const STARS: readonly (readonly [number, number, number])[] = [
  [44, 5, 12],
  [55, 12, 9],
  [81, 3, 10],
  [93, 19, 12],
  [88, 45, 9],
  [62, 31, 10],
  [97, 63, 8],
  [27, 91, 10],
  [52, 96, 8],
  [74, 88, 11],
  [35, 72, 9],
  [9, 62, 9],
];

/* ───── 音 ───── */

/** ジングルベル（1 回押すごとに 1 節。[音の高さ, 秒]） */
const JINGLE: readonly (readonly Pt[])[] = [
  [[4, 0], [4, 0.17], [4, 0.34]],
  [[4, 0], [4, 0.17], [4, 0.34]],
  [[4, 0], [7, 0.17], [0, 0.34], [2, 0.51], [4, 0.72]],
  [[5, 0], [5, 0.17], [5, 0.34], [5, 0.51], [5, 0.68], [4, 0.85], [4, 1.02], [4, 1.19]],
  [[4, 0], [2, 0.17], [2, 0.34], [4, 0.51], [2, 0.72], [7, 1.0]],
];

type ItemId = "sun" | "moon" | "man" | "tree" | "flag";

function ring(id: ItemId, step: number) {
  if (!getSaved().sound) return;
  const at = (n: number, t: number, kind: "bell" | "box" | "pop", v: number) => playNote({ n, kind, v }, undefined, undefined, t);
  switch (id) {
    case "sun": // きらりーん（ドミソド）
      [12, 16, 19, 24].forEach((n, i) => at(n, i * 0.08, "bell", 0.36));
      break;
    case "moon": // 満月は鐘で駆け上がる。ほかは、きらきらと下りる
      if (step === 2) [7, 12, 16, 19, 24].forEach((n, i) => at(n, i * 0.1, "bell", 0.34));
      else [19, 16, 12, 7].forEach((n, i) => at(n, i * 0.12, "box", 0.4));
      break;
    case "man": // マフラーの色の音（赤＝ド … ピンク＝高いド。白いバンダナと同じ）
      at(-12, 0, "pop", 0.45);
      at(SCALE[step % 8], 0.04, "box", 0.55);
      break;
    case "tree":
      for (const [n, t] of JINGLE[step % JINGLE.length]) at(n, t, "box", 0.5);
      break;
    case "flag": // ファンファーレ
      [0, 4, 7, 12, 16].forEach((n, i) => at(n, i * 0.09, "box", 0.5));
      at(24, 0.5, "bell", 0.34);
      break;
  }
}

/* ───── 置き場所（画面で測って、題字・日付・手紙・札・小物と重ならない所へ） ───── */

type Box = { x: number; y: number; r: number; b: number };
const mk = (x: number, y: number, w: number, h: number): Box => ({ x, y, r: x + w, b: y + h });
/** a と o が、横 mx・たて my の すき間をとっても重なるか */
const meets = (a: Box, o: Box, mx: number, my = mx) => a.x < o.r + mx && a.r > o.x - mx && a.y < o.b + my && a.b > o.y - my;

/**
 * 前の層の飾り（data-slot）を置く。順に、お日さま・お月さま → 旗（〇 周年）→ 雪だるま → ツリー。
 * 入る所がなければ出さない（data-place="none"）。お日さま・お月さまの場所は、うしろの層の流れ星の出どころにも使う
 */
function layout(hero: HTMLElement, front: HTMLElement, back: HTMLElement | null, eve: boolean) {
  const hr = hero.getBoundingClientRect();
  const W = hr.width;
  const H = hr.height;
  if (W < 40 || H < 40) return;
  const rel = (e: Element | null): Box | null => {
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return r.width > 2 && r.height > 2 ? { x: r.left - hr.left, y: r.top - hr.top, r: r.right - hr.left, b: r.bottom - hr.top } : null;
  };
  // よけるもの：文字の箱の中の、字のある所（題字と日付の行は 1 つずつ。行の箱は横いっぱいなので）と、小物
  const words: Box[] = [];
  const inner = hero.querySelector(".hs-hero-in");
  for (const c of inner ? [...inner.children] : []) {
    for (const p of c.matches(".hs-title, .hs-when") ? [...c.children] : [c]) {
      const b = rel(p);
      if (b) words.push(b);
    }
  }
  const toys = [...hero.querySelectorAll(".hs-toy")].map(rel).filter((b): b is Box => !!b);
  const badge = rel(hero.querySelector(".hs-badge"));
  const letter = rel(hero.querySelector(".hs-letter"));
  const t1 = rel(hero.querySelector(".hs-title .t1"));
  const taken: Box[] = [];
  /** feet：下のはしを、これだけ重ねてよい（手紙・題字の上に立つとき） */
  const ok = (b: Box, feet = 0) => {
    const t = { ...b, b: b.b - feet };
    return (
      b.x >= 4 &&
      b.r <= W - 4 &&
      b.y >= 4 &&
      b.b <= H - 2 &&
      !words.some((o) => meets(t, o, 8)) &&
      // 小物は、はねる（8px 上下する）ぶんも、たてに空ける
      !toys.some((o) => meets(t, o, 6, 12)) &&
      !taken.some((o) => meets(t, o, 10))
    );
  };
  /** 高さ y で、from から左右へ 2px ずつずらした候補（lo〜hi の中だけ。せまいすき間も見のがさない） */
  const scan = (y: number, w: number, h: number, from: number, lo: number, hi: number) => {
    const out: Box[] = [];
    for (let d = 0; d <= W; d += 2) for (const x of d ? [from + d, from - d] : [from]) if (x >= lo && x + w <= hi) out.push(mk(x, y, w, h));
    return out;
  };
  const pick = (list: Box[], feet = 0) => list.find((b) => ok(b, feet)) ?? null;

  for (const el of front.querySelectorAll<HTMLElement>("[data-slot]")) {
    const slot = el.dataset.slot;
    let at: Box | null = null;
    let width = 0;
    if (slot === "orb") {
      // お日さま・お月さま：上の空（右寄り）。夕日は、広い画面では少し低く。入らなければ、小さくして探す
      // v0.35.0（見直し）：文字を大きくしたスマホで入らず、空のひみつが取れなかった → 36px と、手紙の下・いちばん下も探す
      for (const s of [W < 360 ? 46 : W < 760 ? 56 : W < 1100 ? 80 : 92, 44, 36]) {
        const more = [letter ? Math.round(letter.b + 12) : -1, Math.round(H - s - 10)].filter((y) => y > 0);
        for (const y of [...(eve && W >= 760 ? [50, 14] : [14]), ...more]) {
          at = pick([...[0.68, 0.72, 0.64, 0.76, 0.6, 0.8].map((f) => mk(f * W - s / 2, y, s, s)), ...scan(y, s, s, 0.68 * W - s / 2, 4, W - 4)]);
          if (at) break;
        }
        if (at) {
          width = s;
          break;
        }
      }
      back?.style.setProperty("--hs-sky-ox", at ? `${Math.round((at.x + at.r) / 2)}px` : "75%");
      back?.style.setProperty("--hs-sky-oy", at ? `${Math.round((at.y + at.b) / 2)}px` : "12%");
    } else if (slot === "sign") {
      // 札：「ひみつのホーム」の札の右 → 手紙の上 → いちばん下。1 行で入らなければ 2 行で
      for (const two of [false, true]) {
        el.classList.toggle("is-2", two);
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const list: Box[] = [];
        if (badge) list.push(...scan(Math.round(badge.y + (badge.b - badge.y - h) / 2), w, h, badge.r + 16, badge.r + 16, W - 4));
        if (letter) list.push(...scan(letter.y - h - 8, w, h, letter.r - w - 8, 4, letter.r));
        list.push(...scan(H - h - 8, w, h, W / 2 - w / 2, 4, W - 4));
        at = pick(list);
        if (at) break;
      }
    } else if (slot === "man" || slot === "tree") {
      // 雪だるま・ツリー：いちばん下（地面）→ 手紙の上に乗る → 題字（1 行目）の上に乗る
      const w = W < 760 ? 40 : W < 1100 ? 48 : 54;
      const h = Math.round(w * Number(el.dataset.ar ?? 1.3));
      width = w;
      // お正月の かざりだなが 下に 出て いる あいだは、地面が ないので 手紙の 上に
      if (!hero.classList.contains("has-dana")) at = pick(scan(H - h - 4, w, h, (slot === "man" ? 0.5 : 0.62) * W - w / 2, 4, W - 4));
      if (!at && letter) at = pick(scan(letter.y + 3 - h, w, h, letter.r - w - 12, letter.x + 8, letter.r - 8), 12);
      if (!at && t1) {
        // 題字の字の上のはし（行の箱の上から 1 割ほど下）に足をのせる
        const foot = t1.y + Math.round((t1.b - t1.y) * 0.1);
        at = pick(scan(foot - h, w, h, t1.r - w - 8, t1.x + 8, t1.r - 4), 16);
      }
    }
    if (!at) {
      el.dataset.place = "none";
      continue;
    }
    el.style.left = `${Math.round(at.x)}px`;
    el.style.top = `${Math.round(at.y)}px`;
    if (width) el.style.width = `${width}px`;
    el.dataset.place = "ok";
    taken.push(at);
  }
}

/* ───── 画面の部品 ───── */

export function SecretSky() {
  const key = useSyncExternalStore(subscribe, snapshot, () => null);
  const { on, phase } = useNy();
  // サーバーと、画面が動き出す前は描かない（見る人の時刻が分からないので）
  if (!key) return null;
  // 空が変わったら（昼 → 夕方 など）・お正月の かざりが 出たり しまわれたり したら、作り直す（置き場所も 決め直す）
  return <Sky key={`${key}${on ? phase : ""}`} scene={JSON.parse(key) as Scene} />;
}

const vars = (o: Record<string, string | number>) => o as CSSProperties;
/** 押すたびに、動きを始めからにする（同じ動きを 0・1 の 2 つの名前でかわるがわる。中の絵は作り直さない） */
const act = (base: string, n: number | undefined) => (n ? `hs-sky-in ${base}${n % 2}` : "hs-sky-in");

function Sky({ scene }: { scene: Scene }) {
  const back = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  /** 押した回数 */
  const [acts, setActs] = useState<Partial<Record<ItemId | "burst", number>>>({});
  /** お月さまの形（0 三日月・1 半月・2 満月）。本当の満月の夜は、はじめから満月 */
  const [moon, setMoon] = useState(scene.full ? 2 : 0);
  /** マフラーの色（8 色の何番目） */
  const [scarf, setScarf] = useState(0);
  /** サングラスをかけた回数 */
  const [cool, setCool] = useState(0);
  const sunTaps = useRef({ n: 0, t: -1e9 });
  const song = useRef(0);
  // 続けて速く押しても、1 つずつ進むように（形・色の番号は、押した中でも持っておく）
  const moonNo = useRef(scene.full ? 2 : 0);
  const scarfNo = useRef(0);
  const { time } = scene;
  const eve = time === "eve";

  // v0.48.0：本当の満月の夜は、知らせと、かくれたひみつ「まんげつの よる」（この空が出たとき 1 回）
  useEffect(() => {
    if (!scene.full) return;
    const t = window.setTimeout(() => {
      emit({ type: "toast", title: "こんやは まんげつ！", sub: "空の お月さまに、うさぎが のっているよ", color: "#f7d03a" });
      unlock("mangetsu");
    }, 1500);
    return () => window.clearTimeout(t);
  }, [scene.full]);

  // 置き場所を決める（はじめ・画面や字の大きさが変わったとき・字の形が読みこめたとき）。描く前に決めるので、飾りは跳ばない
  useLayoutEffect(() => {
    const fr = front.current;
    const hero = fr?.parentElement;
    if (!fr || !hero) return;
    const run = () => layout(hero, fr, back.current, eve);
    run();
    // ResizeObserver のない古いブラウザは、画面の大きさが変わったときだけ
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(run);
    ro?.observe(hero);
    const inner = hero.querySelector(".hs-hero-in");
    if (inner) ro?.observe(inner);
    if (!ro) window.addEventListener("resize", run);
    let alive = true;
    void document.fonts?.ready.then(() => {
      if (alive) run();
    });
    return () => {
      alive = false;
      ro?.disconnect();
      window.removeEventListener("resize", run);
    };
  }, [eve]);

  // 表紙が見えていないときは、動きを止める（電池のため）
  useEffect(() => {
    const bk = back.current;
    const fr = front.current;
    if (!bk || !fr || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => {
      bk.toggleAttribute("data-off", !e.isIntersecting);
      fr.toggleAttribute("data-off", !e.isIntersecting);
    });
    io.observe(bk);
    return () => io.disconnect();
  }, []);

  const bump = (id: ItemId | "burst") => setActs((a) => ({ ...a, [id]: (a[id] ?? 0) + 1 }));
  const tapSun = (e: MouseEvent) => {
    primeAudio();
    bump("sun");
    // 続けて（1.6 秒以内に）3 回押すと、サングラス
    const t = sunTaps.current;
    t.n = e.timeStamp - t.t < 1600 ? t.n + 1 : 1;
    t.t = e.timeStamp;
    if (t.n >= 3) {
      t.n = 0;
      setCool((c) => c + 1);
    }
    ring("sun", 0);
    unlock("sky");
    track("sky");
  };
  const tapMoon = () => {
    primeAudio();
    const next = (moonNo.current + 1) % 3;
    moonNo.current = next;
    setMoon(next);
    bump("moon");
    ring("moon", next);
    unlock("sky");
    track("sky");
  };
  const tapMan = () => {
    primeAudio();
    const next = (scarfNo.current + 1) % 8;
    scarfNo.current = next;
    setScarf(next);
    bump("man");
    ring("man", next);
    unlock("sky");
    track("sky");
  };
  const tapTree = () => {
    primeAudio();
    bump("tree");
    ring("tree", song.current++);
    unlock("sky");
    track("sky");
  };
  const tapFlag = () => {
    primeAudio();
    bump("flag");
    bump("burst");
    ring("flag", 0);
    unlock("sky");
    track("sky");
  };

  const sunLabel = scene.hatsuhi ? "初日の出（押すと光る）" : eve ? "夕日（押すと光る）" : "お日さま（押すと光る）";
  const fall = scene.snow ? "snow" : scene.sakura ? "petal" : null;
  const dropVars = (p: Drop) => vars({ "--x": `${p.x}%`, "--d": `${p.d}s`, "--dl": `${p.dl}s`, "--sw": `${p.sw}px`, "--sd": `${p.sd}s`, "--sy": `${p.sy}%` });

  return (
    <>
      {/* うしろの層（字の下・押せない）：空の色・雲・星・流れ星・雪・花びら・紙ふぶき */}
      <div ref={back} className={`hs-sky-back hs-sky--${time}${scene.snow ? " is-snow" : ""}`} aria-hidden="true">
        <div className="hs-sky-tint" />
        {time !== "night" && (
          <span className="hs-sky-cloud hs-sky-cloud--1">
            <Pixels rows={eve ? CLOUD_EVE : CLOUD} size={104} />
          </span>
        )}
        {time === "day" && (
          <span className="hs-sky-cloud hs-sky-cloud--2">
            <Pixels rows={CLOUD} size={104} />
          </span>
        )}
        {time === "night" && (
          <>
            {STARS.map(([x, y, s], i) => (
              <span key={i} className="hs-sky-star" style={vars({ left: `${x}%`, top: `${y}%`, "--tw": `${2.2 + (i % 4) * 0.7}s`, "--tl": `${-i * 0.9}s` })}>
                <Pixels rows={STAR} size={s} />
              </span>
            ))}
            <span className="hs-sky-shoot hs-sky-shoot--1">
              <Pixels rows={SHOOT} size={52} />
            </span>
            <span className="hs-sky-shoot hs-sky-shoot--2">
              <Pixels rows={SHOOT} size={44} />
            </span>
            {scene.santa && (
              <span className="hs-sky-santa">
                <Pixels rows={SANTA} size={64} />
              </span>
            )}
            {/* お月さまを押したとき（3 つ、1 回だけ流れる） */}
            {!!acts.moon && (
              <span key={acts.moon} className="hs-sky-wish">
                {[0, 1, 2].map((i) => (
                  <i key={i} style={vars({ "--i": i })}>
                    <Pixels rows={SHOOT} size={48} />
                  </i>
                ))}
              </span>
            )}
          </>
        )}
        {fall && (
          <div className={`hs-sky-fall hs-sky-fall--${fall}`}>
            {(fall === "snow" ? SNOWS : PETALS).map((p, i) => (
              <span key={i} className="hs-sky-drop" style={dropVars(p)}>
                <i className={p.k ? "is-b" : undefined}>
                  {fall === "snow" ? <Pixels rows={p.k ? FLAKE : FLAKE_S} size={p.k ? 14 : 6} /> : <Pixels rows={PETAL} size={10} />}
                </i>
              </span>
            ))}
          </div>
        )}
        {scene.years > 0 && (
          <div className="hs-sky-fall hs-sky-fall--confetti">
            {CONFETTI.map((p, i) => (
              <span key={i} className="hs-sky-drop" style={dropVars(p)}>
                <i style={{ background: DYES[i % 8] }} />
              </span>
            ))}
            {/* 旗を押したとき（1 回だけ、たくさん降る） */}
            {!!acts.burst && (
              <div key={acts.burst} className="hs-sky-burst">
                {BURST.map((p, i) => (
                  <span key={i} className="hs-sky-drop" style={vars({ "--x": `${p.x}%`, "--d": `${p.d}s`, "--dl": `${(i % 6) * 0.08}s`, "--sw": `${p.sw}px`, "--sd": `${p.sd}s` })}>
                    <i style={{ background: DYES[(i + 3) % 8] }} />
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 前の層（字の箱より上）：押せる飾りだけ。層そのものは押せない（下の字・札を押せるように） */}
      <div ref={front} className={`hs-sky-front hs-sky--${time}`}>
        {time === "night" ? (
          <button type="button" className="hs-sky-item hs-sky-orb hs-sky-orb--moon" data-slot="orb" data-moon={moon} aria-label="お月さま（押すと形が変わる）" onClick={tapMoon}>
            <span className="hs-sky-glow" />
            <span className={act("act-moon", acts.moon)}>
              <Pixels rows={MOONS[moon]} size={56} />
              {moon === 2 && <Pixels rows={BUNNY} size={20} className="hs-sky-bunny" />}
            </span>
            {moon < 2 && (
              <span className="hs-sky-zz">
                <i>z</i>
                <i>z</i>
              </span>
            )}
          </button>
        ) : (
          <button type="button" className={`hs-sky-item hs-sky-orb hs-sky-orb--${time}`} data-slot="orb" aria-label={sunLabel} onClick={tapSun}>
            <span className="hs-sky-glow" />
            <span className={act("act-sun", acts.sun)}>
              <Pixels rows={eve ? SUN_EVE : SUN} size={56} />
              {!eve && <Pixels rows={RAY_A} size={56} className="hs-sky-ray hs-sky-ray--a" />}
              {!eve && <Pixels rows={RAY_B} size={56} className="hs-sky-ray hs-sky-ray--b" />}
              {cool > 0 && <Pixels key={cool} rows={SHADES} size={56} className="hs-sky-shades" />}
            </span>
          </button>
        )}

        {scene.years > 0 && (
          <button type="button" className="hs-sky-item hs-sky-sign hs-sky-flag" data-slot="sign" aria-label={`${scene.years} 周年の旗（押すと紙ふぶき）`} onClick={tapFlag}>
            <span className={act("act-flag", acts.flag)}>
              <b>祝</b>
              {scene.years} 周年
            </span>
          </button>
        )}

        {scene.snowman && (
          <button
            type="button"
            className="hs-sky-item hs-sky-man"
            data-slot="man"
            data-ar={22 / 17}
            aria-label="雪だるま（押すとマフラーの色が変わる）"
            style={{ color: DYES[scarf] }}
            onClick={tapMan}
          >
            <span className={act("act-man", acts.man)}>
              <Pixels rows={SNOWMAN} size={40} />
            </span>
          </button>
        )}
        {scene.xmas && (
          <button type="button" className="hs-sky-item hs-sky-tree" data-slot="tree" data-ar={20 / 15} aria-label="クリスマスツリー（押すとライトが光る）" onClick={tapTree}>
            <span className={act("act-tree", acts.tree)}>
              <Pixels rows={TREE} size={40} />
              <Pixels rows={LIGHTS_A} size={40} className="hs-sky-lit hs-sky-lit--a" />
              <Pixels rows={LIGHTS_B} size={40} className="hs-sky-lit hs-sky-lit--b" />
              {!!acts.tree && <Pixels key={acts.tree} rows={TREE_STAR} size={40} className="hs-sky-lit hs-sky-tstar" />}
            </span>
          </button>
        )}
      </div>
    </>
  );
}
