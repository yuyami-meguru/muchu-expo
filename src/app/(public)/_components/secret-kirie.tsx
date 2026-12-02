"use client";

/*
 * 白紙きりえ（ひみつのホーム）。v0.42.0（2026-12-02 ユーザー「12 周目も足す」）。
 * 白い紙を おって、はさみ・かたぬきで切って、ひらくと もようが あらわれる（きりえ・雪の結晶の切り紙）。
 * - おり方は 4 つ。N つ折り＝紙が N まい重なる＝1 回切ると、ひらいたとき N こに ふえる（鏡うつしと回転）。
 *   2 つ折り（左右おなじ）・4 つ折り・6 つ折り（雪の結晶。六角の紙）・8 つ折り。はじめは 6 つ折りで、12 月は「おすすめ」の札
 * - 紙の色は 白（はじめ）か、白いバンダナの 8 色。台は夜空の紺（青い紙だけ、明るい台）
 * - 流れ：えらぶ →［おる］（おれていく動き）→ 切る →［ひらく！］（1 だんずつ ひらく動き。1.5〜1.9 秒）→ できあがり（保存・もう一度・かざる）
 * - 切り方：はさみ（ぐるっとかこむ。はなすと自動で閉じて、かこんだ所が切りとれる）・かたぬき（7 つの形 × 小中大。押した所をぬく。
 *   形は紙のまん中から外向きに自動でまわり、［まわす］で 45 度ずつ）。［もどす］［やりなおす］［おまかせ］（きれいな もようを自動で）。［ひらく！］に、ひらいた形が小さく見える
 * - 切った形は、おりめ 2 本のあいだ（扇形）の中だけに切りぬく。おりめの外へ少しだけ広げて、ひらいたとき境目に うすい紙の線が残らないように
 * - キーボード：切る所をえらんで、矢印キーで動かし（Shift で大きく）、Enter で ぬく。Backspace か Ctrl+Z で もどす
 * - ひらく動きが終わったとき（動きを減らす設定では、すぐ）：きょうのおねがい track("kirie")（ひらくたび）。
 *   4 つのおり方を 1 回ずつ ひらいたら、ひみつ「きりえ職人」unlock("kirie")。とちゅうでページを離れても渡す
 * - 記録（その端末の localStorage の muchu-kirie）：{ v: 1, done: ひらいたおり方, g: かざったきりえ（新しい順に 6 まいまで）[{ f: おり方, c: 色（0 白・1〜8）, k: 切った形 }] }。
 *   切った形は、紙のまん中が 0・はしが 1000 の整数の多角形（点を間引いたもの）。画像では残さず、絵は毎回ここから描き直す。読めない・書けないブラウザでも遊べる
 * - 音（［音を出す］の人だけ）：切る「ちょき」・ぬく「ぽん」・ひらく「しゃらん」・かざる と 保存の鐘
 * - 切る所（キャンバス）の上だけ、切っているあいだは指で引いてもページが動かない（touch-action）。絵は、さわったときと動きのあいだだけ描く
 * - 動きを減らす設定：おる・ひらくの動き、きらきら、かざりのゆれを しない
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { clamp01, easeInOut, mixHex, SCALE } from "./opening/util";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-kirie.css";

type P = [number, number];
/** 平面の変換（canvas の setTransform と同じ並び a b c d e f） */
type Af = [number, number, number, number, number, number];
/** 切った形（紙のまん中が 0・はしが 1000 の整数。x0, y0, x1, y1, …） */
type Cut = number[];
type FoldN = 2 | 4 | 6 | 8;
type Piece = { f: FoldN; c: number; k: Cut[] };
type Phase = "flat" | "fold" | "cut" | "open" | "done";

const Q = 1000;
const R3 = Math.sqrt(3) / 2;
/** 台のまわりの余白（台の幅に対する割合） */
const PAD = 0.08;
const MAX_CUTS = 80;
const HANG = 6;
const FILE = "muchu-kirie.png";
const NAVY = "#1f2547";
const I: Af = [1, 0, 0, 1, 0, 0];
/** かたぬきの大きさ（紙のはしまでを 1 とした半径。おり方ごとに ps をかける） */
const SIZES = [0.075, 0.11, 0.155];
/** 白いバンダナの 8 色（ドレミファソラシド） */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const PAPERS = [{ name: "白", hex: "#ffffff" }, ...["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"].map((name, i) => ({ name, hex: DYES[i] }))];
/** 紙をおく台の色（青い紙だけ、明るい台） */
const matOf = (c: number) => (c === 6 ? "#fbfaf6" : NAVY);

/* ───── 小さな道具（乱数・時刻・画面の設定は、押したときと動きの中だけで呼ぶ） ───── */

const rnd = () => Math.random();
const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const dprOf = () => Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
const rad = (d: number) => (d * Math.PI) / 180;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const inDec = () => todayKey().slice(5, 7) === "12";
const noSub = () => () => {};
const fontOf = (h: HTMLElement | null) => (h ? getComputedStyle(h).fontFamily : "") || "sans-serif";
/** 音（［音を出す］の人だけ。n は ド＝0 からの半音） */
const tone = (n: number, kind: NoteKind, v: number, delay = 0) => {
  if (getSaved().sound) playNote({ n, kind, v }, undefined, undefined, delay);
};

/** A∘B（B のあとに A） */
const mul = (A: Af, B: Af): Af => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
/** まん中を通る角度 deg の線で、紙をかえす（s：1 そのまま → 0 真横 → −1 鏡うつし） */
function flip(deg: number, s = -1): Af {
  const c = Math.cos(rad(deg));
  const n = Math.sin(rad(deg));
  return [c * c + s * n * n, (1 - s) * c * n, (1 - s) * c * n, n * n + s * c * c, 0, 0];
}
const pairs = (a: number[]): P[] => Array.from({ length: a.length / 2 }, (_, i) => [a[2 * i], a[2 * i + 1]]);
/** 形の囲み [x0, y0, x1, y1]（mats で写した形すべて） */
function bbOf(poly: number[], mats: readonly Af[] = [I]) {
  const pts = mats.flatMap((m) => pairs(poly).map(([x, y]) => [m[0] * x + m[2] * y, m[1] * x + m[3] * y]));
  return [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...pts.map((p) => p[i % 2])));
}
/** 囲み bb を、W × W の台のまん中に入れる変換 */
function fit(bb: readonly number[], W: number): Af {
  const s = (W * (1 - 2 * PAD)) / Math.max(bb[2] - bb[0], bb[3] - bb[1]);
  return [s, 0, 0, s, W / 2 - (s * (bb[0] + bb[2])) / 2, W / 2 - (s * (bb[1] + bb[3])) / 2];
}
const svgD = (pts: P[]) => `M${pts.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L")}Z`;
const ring = (n: number, r: number, cx: number, cy: number, a0: number, a1: number) => Array.from({ length: n }, (_, i): P => [cx + r * Math.cos(a0 + ((a1 - a0) * i) / (n - 1)), cy + r * Math.sin(a0 + ((a1 - a0) * i) / (n - 1))]);

/* ───── おり方（紙のまん中が 0・はしが 1。y は下向き） ─────
 * outline：ひらいた紙の形・wedge：おったあとの形（切る所）・steps：ひらく順の おりめの角度（同じ段の 2 本は いっしょに）・lines：ひらいた紙の おりめ・
 * arc：切る所の両はし（おりめ）の角度・inR：まん中から紙のはしまでの いちばん近い長さ・ps：かたぬきの大きさの倍率・say：ひらいたときの しろのひとこと */
function mkFold(n: FoldN, cap: string, outline: number[], wedge: number[], steps: number[][], lines: number[], arc: [number, number], inR: number, ps: number, say: readonly string[]) {
  // 段ごとの重なり（0 がおったまま 1 まい、最後が ひらいた N まい）
  let S: Af[] = [I];
  const stages = [S];
  for (const st of steps) {
    const prev = S;
    S = [...prev, ...st.flatMap((d) => prev.map((m) => mul(flip(d), m)))];
    stages.push(S);
  }
  const pts = pairs(wedge);
  const mid = [0, 1].map((i) => pts.reduce((a, p) => a + p[i], 0) / pts.length) as P;
  // 切りぬく形：おりめ 2 本のあいだ（扇形）を、おりめの外へ E だけ広げて、紙のはしより ずっと遠くまで
  // （ひらいたとき となりの切りぬきと少し重なり、紙のはしとは重ならないので、境目に うすい紙の線が残らない）
  const E = 0.008;
  let clip = [-E, -4, 4, -4, 4, 4, -E, 4];
  if (arc[1] - arc[0] < 180) {
    const [A, B] = arc.map(rad);
    const M = (A + B) / 2;
    const nrm = (t: number): P => (Math.sin(t - M) < 0 ? [Math.sin(t), -Math.cos(t)] : [-Math.sin(t), Math.cos(t)]);
    const [a, b] = [nrm(A), nrm(B)];
    const det = a[0] * b[1] - a[1] * b[0];
    const ap: P = [(E * (b[1] - a[1])) / det, (E * (a[0] - b[0])) / det];
    clip = [ap, ...[A, M, B].map((t, i): P => [ap[0] + (i === 1 ? 4.5 : 4) * Math.cos(t), ap[1] + (i === 1 ? 4.5 : 4) * Math.sin(t)])].flat();
  }
  const end = (d: number, k: number) => `${(Math.cos(rad(d)) * k).toFixed(3)} ${(Math.sin(rad(d)) * k).toFixed(3)}`;
  const icon = [svgD(pairs(outline)), svgD(pts), lines.map((d) => `M${end(d, -1.15)}L${end(d, 1.15)}`).join("")];
  return { n, cap, outline, wedge, steps, lines, arc, inR, ps, say, stages, bbs: stages.map((s) => bbOf(wedge, s)), clip, mid, icon };
}
type Fold = ReturnType<typeof mkFold>;

const SQUARE = [-1, -1, 1, -1, 1, 1, -1, 1];
const HEX = [1, 0, 0.5, R3, -0.5, R3, -1, 0, -0.5, -R3, 0.5, -R3];
const FOLDS: readonly Fold[] = [
  mkFold(2, "左右おなじ", SQUARE, [0, -1, 1, -1, 1, 1, 0, 1], [[90]], [90], [-90, 90], 1, 1.3, ["左右が そっくり！", "ぴったり おなじ形！"]),
  mkFold(4, "レース", SQUARE, [0, 0, 0, -1, 1, -1, 1, 0], [[0], [90]], [0, 90], [-90, 0], 1, 1.1, ["レースみたい！", "まどの もようみたい！"]),
  mkFold(6, "雪の結晶", HEX, [0, 0, -0.5, -R3, 0.5, -R3], [[-60, -120], [0]], [0, 60, 120], [-120, -60], R3, 0.9, ["わあ、雪みたい！", "雪の結晶だ！"]),
  mkFold(8, "お花", SQUARE, [0, 0, 0, -1, 1, -1], [[-45], [0], [90]], [0, 45, 90, 135], [-90, -45], 1, 0.95, ["お花みたい！", "きらきら もよう！"]),
];
const foldOf = (n: FoldN) => FOLDS.find((f) => f.n === n) ?? FOLDS[2];

/* ───── かたぬきの形（半径 1。とがった所・ハートのふくらみが上＝外向き） ───── */

/** ハートの右半分（上のくぼみ → 右のふくらみ → 下の先。左右をかえして、ハート） */
const HALF: P[] = [...ring(20, 0.52, 0.5, -0.32, rad(-164.1), rad(43.9)), [0, 0.95]];
const HEART = [...HALF, ...HALF.map(([x, y]): P => [-x, y]).reverse()];
const DROP = Math.asin(0.6 / 1.4);
const SHAPES = (
  [
    ["まる", ring(29, 1, 0, 0, 0, Math.PI * 2)],
    ["しかく", pairs([-0.82, -0.82, 0.82, -0.82, 0.82, 0.82, -0.82, 0.82])],
    ["さんかく", pairs([0, -1.05, 0.95, 0.6, -0.95, 0.6])],
    ["ハート", HEART],
    ["ほし", Array.from({ length: 10 }, (_, i): P => [(i % 2 ? 0.45 : 1.05) * Math.cos(-Math.PI / 2 + (i * Math.PI) / 5), (i % 2 ? 0.45 : 1.05) * Math.sin(-Math.PI / 2 + (i * Math.PI) / 5) + 0.08])],
    ["しずく", [[0, -1], ...ring(17, 0.6, 0, 0.4, -DROP, Math.PI + DROP)]],
    ["つき", [...ring(17, 1, 0, -0.39, -0.227, Math.PI + 0.227), ...ring(15, 1, 0, -0.84, Math.PI - 0.227, 0.227)]],
  ] as [string, P[]][]
).map(([name, pts]) => ({ name, pts, d: svgD(pts) }));
/** はさみ（ドット絵） */
const SCISSORS = ["k..........k", "kl........lk", ".kl......lk.", "..kl....lk..", "...kl..lk...", "....kllk....", ".....kk.....", "....kkkk....", "..kkk..kkk..", ".krrrk.krrrk", ".kr.rk.kr.rk", ".krrrk.krrrk", "..kkk..kkk.."];

/** 形 i を、まん中 c・半径 r・回転 rot で紙の上へ */
function shapePts(i: number, [cx, cy]: P, r: number, rot: number): P[] {
  const co = Math.cos(rot);
  const si = Math.sin(rot);
  return SHAPES[i].pts.map(([x, y]) => [cx + r * (x * co - y * si), cy + r * (x * si + y * co)]);
}
/** かたぬきの向き：紙のまん中から外向き（2 つ折りは、まっすぐ上） */
const aim = (f: Fold, [x, y]: P) => (f.n === 2 ? 0 : (Math.hypot(x, y) < 0.03 ? rad((f.arc[0] + f.arc[1]) / 2) : Math.atan2(y, x)) + Math.PI / 2);

/* ───── 切った形を作る（扇形で切りぬいて、点を間引いて、整数に） ───── */

/** 多角形 pts を、ふくらんだ多角形 poly の中だけに切りぬく（Sutherland–Hodgman） */
function clipTo(pts: P[], poly: number[]): P[] {
  const L = poly.length;
  let area = 0;
  for (let i = 0; i < L; i += 2) area += poly[i] * poly[(i + 3) % L] - poly[(i + 2) % L] * poly[i + 1];
  let out = pts;
  for (let i = 0; i < L && out.length > 2; i += 2) {
    const [ax, ay, bx, by] = [poly[i], poly[i + 1], poly[(i + 2) % L], poly[(i + 3) % L]];
    const side = (p: P) => Math.sign(area) * ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax));
    const src = out;
    out = [];
    src.forEach((p, j) => {
      const q = src[(j + 1) % src.length];
      const [sp, sq] = [side(p), side(q)];
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) out.push([p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)]);
    });
  }
  return out;
}
/** 点を間引く（Ramer–Douglas–Peucker。線分までの きょりで はかるので、はじめと終わりが同じ点＝ぐるっと一周でも大丈夫） */
function simplify(pts: P[], eps: number): P[] {
  const keep = pts.map((_, i) => i === 0 || i === pts.length - 1);
  const st: [number, number][] = [[0, pts.length - 1]];
  for (let top = st.pop(); top; top = st.pop()) {
    const [a, b] = top;
    const [ax, ay] = pts[a];
    const [dx, dy] = [pts[b][0] - ax, pts[b][1] - ay];
    const L2 = dx * dx + dy * dy;
    let [md, mi] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const t = L2 ? clamp01(((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / L2) : 0;
      const d = Math.hypot(pts[i][0] - ax - t * dx, pts[i][1] - ay - t * dy);
      if (d > md) [md, mi] = [d, i];
    }
    if (md > eps) {
      keep[mi] = true;
      st.push([a, mi], [mi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
/** なだらかに まがる所だけ、角をまるめる（とがった角は そのまま。はさみの線が カクカクしないように） */
const soften = (p: P[]) =>
  p.flatMap((b, i): P[] => {
    const a = p[(i + p.length - 1) % p.length];
    const c = p[(i + 1) % p.length];
    const turn = Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]));
    return Math.abs(turn) > 0.9 ? [b] : [a, c].map((q): P => [b[0] * 0.75 + q[0] * 0.25, b[1] * 0.75 + q[1] * 0.25]);
  });
/** 切った形（扇形の外は切りぬいて、整数に。小さすぎる・紙の外だけ のときは null） */
function toCut(pts: P[], f: Fold): Cut | null {
  const k: number[] = [];
  for (const [x, y] of clipTo(pts, f.clip)) {
    const [a, b] = [Math.round(x * Q), Math.round(y * Q)];
    if (!k.length || a !== k[k.length - 2] || b !== k[k.length - 1]) k.push(a, b);
  }
  while (k.length > 4 && k[0] === k[k.length - 2] && k[1] === k[k.length - 1]) k.length -= 2;
  let area = 0;
  for (let i = 0; i < k.length; i += 2) area += k[i] * k[(i + 3) % k.length] - k[(i + 2) % k.length] * k[i + 1];
  return k.length >= 6 && k.length <= 800 && Math.abs(area) / 2 > 300 ? k : null;
}

/* ───── おまかせ（まわりの花びら・波・ぎざぎざ、まん中、おりめの上、あいだ） ───── */

/** おり方ごとの、よく合う形（SHAPES の番号） */
const THEMES: Record<FoldN, number[]> = { 2: [3, 0, 5, 6], 4: [5, 3, 1, 0], 6: [4, 5, 0, 2], 8: [3, 5, 0, 4] };

/** 6 つ折り：雪の結晶（おりめを じくにした 6 本の えだ・または、切りこみの入った板）。左右を そろえて切るので、6 方向とも同じ形になる */
function snow(f: Fold): Cut[] {
  const out: Cut[] = [];
  const add = (pts: P[]) => {
    const k = toCut(pts, f);
    if (k) out.push(k);
  };
  /** s：おりめに そった長さ・q：おりめから内がわへの はば → 紙の上（左のおりめ。右は mir で鏡うつし） */
  const at = ([s, q]: P): P => [-0.5 * s + R3 * q, -R3 * s - 0.5 * q];
  const mir = (pts: P[]) => pts.map(([x, y]): P => [-x, y]);
  const duo = (pts: P[]) => [pts, mir(pts)].forEach(add);
  const c = 0.22 + rnd() * 0.14; // まん中の板の大きさ
  if (rnd() < 0.62) {
    // えだ：まん中から 6 本。60 度に のびる小えだ（長さは、六角の紙と となりのえだに かからないように）
    const [a, h, n, k] = [0.042 + rnd() * 0.035, 0.024 + rnd() * 0.014, ri(2, 4), 0.72 + rnd() * 0.22];
    const arm: P[] = rnd() < 0.5 ? [[0.98, 0], [0.89, 0.07], [0.83, a]] : [[0.98, 0], [0.88, a]];
    for (let i = 0; i < n; i++) {
      const t = 0.77 - ((0.66 - c) * i) / (n - 1);
      const l = Math.min(1 - t - 0.58 * a - 0.012, t - 1.73 * a - 0.06) * k;
      arm.push([t + 1.155 * h, a], [t + l / 2 + 0.866 * h, a + 0.866 * l - h / 2], [t + l / 2 + 0.7 * h, a + 0.866 * l + 1.2 * h], [t + l / 2 - 0.866 * h, a + 0.866 * l + h / 2], [t - 1.155 * h, a]);
    }
    const half = [...arm, [c - a / 1.732, a] as P].map(at);
    add([...half, [0, -0.866 * c], ...mir(half).reverse(), [1.76, -2.45], [0, -4], [-1.76, -2.45]]);
    // えだの じくの ひし形
    if (a > 0.055) for (let t = c + 0.02; t < 0.8; t += 0.17) duo(([[t, -0.03], [t + 0.05, a * 0.6], [t + 0.1, -0.03]] as P[]).map(at));
  } else {
    // 板：外の辺から V、かどのそばの切れこみ、おりめからの三角
    const v = 0.1 + rnd() * 0.12;
    add([[-v, -1.1], [0, -0.5 - rnd() * 0.18], [v, -1.1]]);
    const nick = rnd() < 0.6;
    if (nick) duo([[-0.62, -0.95], [-0.33 - rnd() * 0.04, -0.72], [-0.3, -0.95]]);
    for (const t of nick ? [0.27, 0.48] : [0.27, 0.46, 0.66].slice(0, ri(2, 3))) duo(([[t, -0.03], [t + 0.1 + rnd() * 0.04, -0.03], [t + rnd() * 0.12, 0.577 * t * (0.42 + rnd() * 0.22)]] as P[]).map(at));
  }
  // まん中：六角の穴か、6 つの先がある星（先は、おりめの上か、あいだ）。板が大きいときは、花びらも
  const [r1, r2] = [[0.28, 0.2425], [0.32, 0.15], [0.16, 0.3]][ri(0, 2)].map((r) => r * c);
  add([at([r1, -0.05]), [0, -r2], ...mir([at([r1, -0.05])]), [0, 0.3]]);
  if (c > 0.28) add(shapePts(ri(0, 1) ? 5 : 0, [0, -0.56 * c], 0.21 * c, 0));
  return out;
}

function omakase(f: Fold): Cut[] {
  if (f.n === 6 && rnd() < 0.85) return snow(f);
  const out: Cut[] = [];
  const [A, B] = f.arc.map(rad);
  const pol = (u: number, r: number): P => [r * Math.cos(A + (B - A) * u), r * Math.sin(A + (B - A) * u)];
  const placed: number[][] = [];
  let edge = f.inR * 0.95;
  const add = (k: Cut | null) => k && out.push(k);
  const put = (shape: number, p: P, r: number, rot = aim(f, p)) => {
    if (Math.hypot(p[0], p[1]) + r * 1.05 > edge - 0.03 || placed.some(([x, y, q]) => Math.hypot(p[0] - x, p[1] - y) < q + r + 0.04)) return;
    if (add(toCut(shapePts(shape, p, r, rot), f))) placed.push([p[0], p[1], r]);
  };
  const kindOf = rnd();
  if (f.n === 2 && kindOf < 0.3) {
    // 2 つ折りは、ちょうちょ（上と下の羽は円。もようは、羽のまん中に）
    const wing: P[] = [[0, -0.37], [0.05, -0.35], ...ring(24, 0.44, 0.49, -0.47, rad(157), rad(435)), ...ring(18, 0.36, 0.42, 0.34, rad(-62), rad(150)), [0.06, 0.62], [0, 0.68]];
    add(toCut(soften([...wing, [-0.05, 0.68], [-0.05, 3], [3, 3], [3, -3], [-0.05, -3], [-0.05, -0.37]]), f));
    const th = THEMES[2];
    put(th[ri(0, 3)], [0.5, -0.5], 0.14 + rnd() * 0.06);
    put(th[ri(0, 3)], [0.43, 0.36], 0.11 + rnd() * 0.05);
    for (const p of [[0.2, -0.34], [0.2, 0.24], [0.74, -0.24], [0.3, -0.74]] as P[]) put(0, p, 0.045 + rnd() * 0.03);
    return out;
  }
  if (f.n === 2 && kindOf < 0.65) {
    // 2 つ折りは、ときどき大きなハート（紙がハートの形に。おりめの上は、少し外まで切る）
    add(toCut(soften([...HALF.map(([x, y]): P => [x * 0.97, y]), [-0.05, 0.95], [-0.05, 3], [3, 3], [3, -3], [-0.05, -3], [-0.05, -0.46]]), f));
    edge = 0.62;
    placed.push([0, -0.46, 0.08]); // くぼみのそばは、あける
  } else if (f.n === 6 || rnd() < 0.94) {
    // まわり：花びら・波・ぎざぎざ（おりめの所で、となりと なめらかにつながる形）
    const j = f.n === 2 ? ri(2, 4) : f.n === 4 ? ri(1, 3) : ri(1, 2);
    const kind = ri(0, 2);
    const amp = 0.1 + rnd() * 0.14;
    const g = (u: number) => (kind === 0 ? 1 - Math.abs(Math.cos(Math.PI * j * u)) : kind === 1 ? Math.abs(Math.sin(Math.PI * j * u)) : 1 - Math.abs(1 - 2 * ((((j * u) % 1) + 1) % 1)));
    const curve = Array.from({ length: 65 }, (_, i) => pol(-0.03 + (1.06 * i) / 64, edge * (1 - amp * g(-0.03 + (1.06 * i) / 64))));
    add(toCut([...curve, ...Array.from({ length: 9 }, (_, i) => pol(1.03 - (1.06 * i) / 8, 3))], f));
    edge *= 1 - amp;
  }
  const th = THEMES[f.n];
  const [s1, s2] = [th[ri(0, th.length - 1)], th[ri(0, th.length - 1)]];
  // まん中（どの向きでも、ひらくと花のような形）
  if (rnd() < 0.7) put([4, 0, 5, 3][ri(0, 3)], [0, 0], (0.08 + rnd() * 0.06) * f.ps);
  // おりめの上（ひらくと、左右がつながった形に。6 つ折りは、2 本のおりめを そろえる）
  const radii = rnd() < 0.5 ? [0.5 + rnd() * 0.15] : [0.36, 0.7];
  const [z0, z1] = [0.065 + rnd() * 0.05, 0.065 + rnd() * 0.05];
  for (const u of [0, 1]) for (const r of f.n === 2 && u ? [0.3 + rnd() * 0.45] : radii) put(s1, pol(u, edge * r), (f.n === 6 || !u ? z0 : z1) * f.ps);
  // あいだ（おりめに かからない大きさ）
  const half = rad(f.arc[1] - f.arc[0]) / 2;
  for (const u of f.n === 2 ? [0.3, 0.7] : [0.5]) for (const r of [0.52, 0.82]) put(s2, pol(u, edge * r), Math.min((0.065 + rnd() * 0.05) * f.ps, edge * r * Math.sin(Math.min(half * Math.min(u, 1 - u) * 2, 1.2)) * 0.7));
  return out;
}

/* ───── その端末だけの記録（localStorage の muchu-kirie） ───── */

const KEY = "muchu-kirie";
type Rec = { v: 1; done: FoldN[]; g: Piece[] };
const NONE: Rec = { v: 1, done: [], g: [] };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const isCut = (k: unknown): k is Cut => Array.isArray(k) && k.length >= 6 && k.length <= 800 && k.length % 2 === 0 && k.every((v) => Number.isInteger(v) && Math.abs(v) <= 5000);

function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { done?: unknown; g?: unknown } | null;
    if (!o || typeof o !== "object") return NONE;
    const done = FOLDS.map((f) => f.n).filter((n) => Array.isArray(o.done) && o.done.includes(n));
    const g = (Array.isArray(o.g) ? o.g : []).flatMap((x): Piece[] => {
      const p = (x ?? {}) as { f?: unknown; c?: unknown; k?: unknown };
      const f = FOLDS.find((d) => d.n === p.f)?.n;
      return f && typeof p.c === "number" && Number.isInteger(p.c) && p.c >= 0 && p.c <= 8 && Array.isArray(p.k) ? [{ f, c: p.c, k: p.k.filter(isCut).slice(0, MAX_CUTS) }] : [];
    });
    return { v: 1, done, g: g.slice(0, HANG) };
  } catch {
    return NONE;
  }
}
function getRec(): Rec {
  if (recNow === null) recNow = readRec();
  return recNow;
}
function saveRec(next: Rec) {
  recNow = next;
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
    recNow = readRec();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NONE);

/** ひらいた（ひらく動きが終わったとき）：きょうのおねがい。4 つのおり方を ぜんぶひらいたら、ひみつ */
function reward(n: FoldN) {
  const r0 = getRec();
  const done = FOLDS.map((f) => f.n).filter((m) => m === n || r0.done.includes(m));
  if (done.length !== r0.done.length) saveRec({ ...r0, done });
  track("kirie");
  if (done.length === FOLDS.length) unlock("kirie");
}

/* ───── 描く（紙は canvas に。台＝紺か明るい色、紙＝少しだけ まん中が明るい） ───── */

function polyPath(x: CanvasRenderingContext2D, poly: number[], begin = true) {
  if (begin) x.beginPath();
  pairs(poly).forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  x.closePath();
}
/** まん中を通る線（おりめ） */
function linesPath(x: CanvasRenderingContext2D, lines: number[]) {
  x.beginPath();
  for (const d of lines) {
    x.moveTo(-Math.cos(rad(d)) * 1.5, -Math.sin(rad(d)) * 1.5);
    x.lineTo(Math.cos(rad(d)) * 1.5, Math.sin(rad(d)) * 1.5);
  }
}
const paths = new WeakMap<Cut, Path2D>();
function pathOf(k: Cut) {
  const hit = paths.get(k);
  if (hit) return hit;
  const p = new Path2D();
  pairs(k).forEach(([a, b], i) => (i ? p.lineTo(a, b) : p.moveTo(a, b)));
  p.closePath();
  paths.set(k, p);
  return p;
}
const free = (cv: HTMLCanvasElement) => Object.assign(cv, { width: 0, height: 0 });
function drawMat(x: CanvasRenderingContext2D, W: number, H: number, c: number, r: number) {
  x.fillStyle = matOf(c);
  x.fillRect(0, 0, W, H);
  x.fillStyle = matOf(c) === NAVY ? "rgba(255,255,255,.08)" : "rgba(31,37,71,.08)";
  const [g, d] = [22 * r, Math.max(1, Math.round(1.5 * r))];
  for (let y = g / 2; y < H; y += g) for (let i = g / 2; i < W; i += g) x.fillRect(Math.round(i), Math.round(y), d, d);
}
/**
 * 紙だけの絵（w × h。V は紙 → 絵の変換）。full：ひらいた紙（N まいぶんの切りぬき・うすい おりめ）／でなければ、おった形 1 まい。
 * 使い終わったら、呼んだ側で大きさを 0 にする（iPhone の canvas のメモリ）
 */
function paperLayer(w: number, h: number, V: Af, f: Fold, c: number, cuts: readonly Cut[], full: boolean) {
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const x = cv.getContext("2d");
  if (!x) return cv;
  x.setTransform(...V);
  const hex = c ? DYES[c - 1] : "#ffffff";
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 1.5);
  g.addColorStop(0, mixHex(hex, "#ffffff", 0.2));
  g.addColorStop(1, mixHex(hex, NAVY, 0.1));
  x.fillStyle = g;
  polyPath(x, full ? f.outline : f.wedge);
  x.fill();
  if (full) {
    x.globalCompositeOperation = "source-atop";
    linesPath(x, f.lines);
    x.strokeStyle = "rgba(31,37,71,.12)";
    x.lineWidth = 1.5 / V[0];
    x.stroke();
  }
  x.globalCompositeOperation = "destination-out";
  for (const m of full ? f.stages[f.stages.length - 1] : [I]) {
    x.save();
    x.transform(...m);
    x.scale(1 / Q, 1 / Q);
    x.lineWidth = Q / V[0];
    for (const k of cuts) {
      // 1 つずつぬる（重ねて 1 本にすると、向きのちがう形の重なりが残ってしまう）
      x.fill(pathOf(k));
      // 小さな絵では、ふちも 0.5px ぶん消す（おりめに、うすい紙の線が残らないように）
      if (V[0] < 150) x.stroke(pathOf(k));
    }
    x.restore();
  }
  return cv;
}
/** 紙を台にのせる（紺の台では光のふち、明るい台では かげ） */
function drawLift(x: CanvasRenderingContext2D, layer: HTMLCanvasElement, night: boolean, r: number) {
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  Object.assign(x, { shadowColor: night ? "rgba(214,232,255,.26)" : "rgba(20,26,60,.38)", shadowBlur: (night ? 9 : 8) * r, shadowOffsetY: night ? 0 : 4 * r });
  x.drawImage(layer, 0, 0);
  x.restore();
  free(layer);
}

/** 台のキャンバス（えらぶ・切る・できあがり）。えらぶときは おりめと残る所、切るときは おりめを点線と「おりめ」の字で */
function paintStage(cv: HTMLCanvasElement, box: number, phase: Phase, f: Fold, c: number, cuts: readonly Cut[], font: string) {
  const r = dprOf();
  const W = Math.round(box * r);
  if (cv.width !== W) cv.width = cv.height = W;
  const x = cv.getContext("2d");
  if (!x) return;
  x.setTransform(1, 0, 0, 1, 0, 0);
  drawMat(x, W, W, c, r);
  const cut = phase === "cut";
  const V = fit(f.bbs[cut ? 0 : f.bbs.length - 1], W);
  drawLift(x, paperLayer(W, W, V, f, c, phase === "flat" ? [] : cuts, !cut), matOf(c) === NAVY, r);
  if (phase === "done") return;
  x.setTransform(...V);
  const u = r / V[0];
  const dash = () => {
    x.lineWidth = 4 * u;
    x.strokeStyle = "rgba(255,255,255,.9)";
    x.stroke();
    x.setLineDash([7 * u, 5 * u]);
    x.lineWidth = 2 * u;
    x.strokeStyle = "#4c3ec9";
    x.stroke();
    x.setLineDash([]);
  };
  if (!cut) {
    // えらぶとき：おったあとに残る所のほかを少しくらく、おりめを点線に
    x.save();
    polyPath(x, f.outline);
    x.clip();
    polyPath(x, f.outline);
    polyPath(x, f.wedge, false);
    x.fillStyle = "rgba(31,37,71,.1)";
    x.fill("evenodd");
    linesPath(x, f.lines);
    dash();
    x.restore();
    return;
  }
  // 切るとき：おりめ（まん中を通る辺）を点線に。外がわに「おりめ」の字
  const w = pairs(f.wedge);
  const folds = w.map((a, i): [P, P] => [a, w[(i + 1) % w.length]]).filter(([a, b]) => Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-6);
  x.beginPath();
  for (const [a, b] of folds) {
    x.moveTo(a[0], a[1]);
    x.lineTo(b[0], b[1]);
  }
  dash();
  x.setTransform(1, 0, 0, 1, 0, 0);
  Object.assign(x, { font: `${Math.round(12 * r)}px ${font}`, textAlign: "center", textBaseline: "middle", fillStyle: matOf(c) === NAVY ? "rgba(238,244,255,.85)" : "rgba(31,37,71,.8)" });
  for (const [a, b] of folds) {
    const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // 外向き（くさびのまん中から はなれる向き）に 13px
    const k = ((mx - f.mid[0]) * (a[1] - b[1]) + (my - f.mid[1]) * (b[0] - a[0]) < 0 ? -13 : 13) * (r / len);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    x.save();
    x.translate(V[4] + mx * V[0] + (a[1] - b[1]) * k, V[5] + my * V[0] + (b[0] - a[0]) * k);
    x.rotate(ang > Math.PI / 2 ? ang - Math.PI : ang < -Math.PI / 2 ? ang + Math.PI : ang);
    x.fillText("おりめ", 0, 0);
    x.restore();
  }
}

/** ひらいた紙を、小さなキャンバスに（［ひらく！］の中・かざったきりえ。台は CSS の色） */
function paintPiece(cv: HTMLCanvasElement | null | undefined, css: number, p: Piece) {
  const x = cv?.getContext("2d");
  if (!cv || !x) return;
  const r = dprOf();
  const W = Math.round(css * r);
  if (cv.width !== W) cv.width = cv.height = W;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, W, W);
  const f = foldOf(p.f);
  drawLift(x, paperLayer(W, W, fit(f.bbs[f.bbs.length - 1], W), f, p.c, p.k, true), true, r * 0.45);
}

/* ───── おる・ひらく動き（おった形 1 まいの絵＝タイルを、段ごとに鏡うつしで かえしていく） ───── */

/** dark：同じ形の 紺一色（かえしている紙の くらさと、かげに。毎こま ぼかすより、ずっと軽い） */
type Tile = { cv: HTMLCanvasElement; dark: HTMLCanvasElement; inv: Af };
type Frame = { facets: { m: Af; k: number }[]; bb: number[]; e: number };

function makeTile(f: Fold, c: number, cuts: readonly Cut[], W: number): Tile {
  const [x0, y0, x1, y1] = f.bbs[0];
  const s = fit(f.bbs[0], W)[0];
  const m = 0.03;
  const cv = paperLayer(Math.ceil((x1 - x0 + 2 * m) * s), Math.ceil((y1 - y0 + 2 * m) * s), [s, 0, 0, s, (m - x0) * s, (m - y0) * s], f, c, cuts, false);
  const dark = Object.assign(document.createElement("canvas"), { width: cv.width, height: cv.height });
  const x = dark.getContext("2d");
  if (x) {
    x.drawImage(cv, 0, 0);
    Object.assign(x, { globalCompositeOperation: "source-in", fillStyle: NAVY });
    x.fillRect(0, 0, dark.width, dark.height);
  }
  return { cv, dark, inv: [1 / s, 0, 0, 1 / s, x0 - m, y0 - m] };
}

/** ひらく動きの時間割（sp：はやさの倍率。おるときは、これを逆に流す） */
function timeline(f: Fold, sp: number) {
  const durs = f.steps.map(() => (f.n === 2 ? 1500 : f.n === 8 ? 620 : 800) * sp);
  const total = durs.reduce((a, b) => a + b, 0);
  const at = (t: number): Frame => {
    let [j, t0] = [0, 0];
    while (j < durs.length - 1 && t > t0 + durs[j]) t0 += durs[j++];
    const p = clamp01((t - t0) / durs[j]);
    const S = f.stages[j];
    const cr = f.steps[j];
    const facets = S.map((m) => ({ m, k: 1 }));
    cr.forEach((d, ci) => {
      const s = Math.cos(Math.PI * easeInOut(clamp01((p - ci * 0.22) / (1 - 0.22 * (cr.length - 1)))));
      for (const m of S) facets.push({ m: mul(flip(d, s), m), k: 0.72 + 0.28 * Math.abs(s) });
    });
    const e = easeInOut(p);
    return { facets, bb: f.bbs[j].map((v, i) => v + (f.bbs[j + 1][i] - v) * e), e: (t0 + p * durs[j]) / total };
  };
  return { total, durs, at };
}

function drawFrame(cv: HTMLCanvasElement, t: Tile, c: number, fr: Frame, r: number) {
  const x = cv.getContext("2d");
  if (!x) return;
  const W = cv.width;
  x.setTransform(1, 0, 0, 1, 0, 0);
  drawMat(x, W, W, c, r);
  // ひらきながら、少しだけ ゆらっとまわる
  const a = 0.2 * Math.sin(Math.PI * fr.e);
  const [co, si, h] = [Math.cos(a), Math.sin(a), W / 2];
  const V = mul([co, si, -si, co, h - co * h + si * h, h - si * h - co * h], fit(fr.bb, W));
  const put = (img: HTMLCanvasElement, M: Af, alpha: number, dy = 0) => {
    x.globalAlpha = alpha;
    x.setTransform(M[0], M[1], M[2], M[3], M[4], M[5] + dy);
    x.drawImage(img, 0, 0);
  };
  for (const { m, k } of fr.facets) {
    const M = mul(V, mul(m, t.inv));
    // かえしている紙（k < 1）：下に かげ・上から少しくらく
    if (k < 1) put(t.dark, M, (1 - k) * 0.8, 30 * r * (1 - k));
    put(t.cv, M, 1);
    if (k < 1) put(t.dark, M, 1 - k);
  }
  x.globalAlpha = 1;
}

/* ───── 保存する画像（canvas。1080 × 1350。白紙ふくわらいと同じ 8 色のふち） ───── */

async function cardBlob(p: Piece, font: string): Promise<Blob> {
  const [CW, CH, T] = [1080, 1350, 20];
  const f = foldOf(p.f);
  const day = todayKey().replace(/-/g, ".");
  const cap = `${f.n}\u00a0つ折り（${f.cap}）`;
  try {
    await Promise.race([document.fonts.load(`48px ${font}`, `白紙きりえ${cap}${day}エンカレ夢中万博`), wait(1500)]);
  } catch {
    /* 字が読みこめなくても、ふつうの字で描く */
  }
  const cv = Object.assign(document.createElement("canvas"), { width: CW, height: CH });
  const x = cv.getContext("2d");
  if (!x) throw new Error("no canvas");
  const night = matOf(p.c) === NAVY;
  drawMat(x, CW, CH, p.c, 2);
  const sq = (k: number, X: number, Y: number) => {
    x.fillStyle = DYES[k % 8];
    x.fillRect(X, Y, T, T);
  };
  for (let i = 0; i * T < CW; i++) for (const [k, Y] of [[i, 0], [i + 4, CH - T]]) sq(k, i * T, Y);
  for (let j = 1; (j + 1) * T <= CH; j++) for (const [k, X] of [[j + 2, 0], [j + 6, CW - T]]) sq(k, X, j * T);
  const text = (s: string, cy: number, size: number, color: string) => {
    x.font = `${size}px ${font}`;
    const w = x.measureText(s).width;
    Object.assign(x, { textAlign: "center", textBaseline: "middle", fillStyle: color, font: w > CW - 140 ? `${Math.floor((size * (CW - 140)) / w)}px ${font}` : x.font });
    x.fillText(s, CW / 2, cy);
  };
  text("白紙きりえ", 112, 68, night ? "#eef4ff" : NAVY);
  drawLift(x, paperLayer(CW, CH, [420, 0, 0, 420, CW / 2, 640], f, p.c, p.k, true), night, 2.2);
  text(cap, 1150, 46, night ? "#f7d03a" : "#4c3ec9");
  text(`${day}　エンカレ夢中万博`, CH - 74, 30, night ? "#bfcbe6" : "#434a74");
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
  free(cv);
  if (!blob) throw new Error("no image");
  return blob;
}

/* ───── 画面 ───── */

type Drag = { id: number; lasso: boolean; pts: P[]; d: string; lx: number; ly: number };
type Work = { cuts: Cut[]; hist: Cut[][] };
const FRESH: Work = { cuts: [], hist: [] };
const push = (w: Work, cuts: Cut[]): Work => ({ cuts, hist: [...w.hist, w.cuts].slice(-40) });

export function SecretKirie() {
  const rec = useRec();
  const dec = useSyncExternalStore(noSub, inDec, () => false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const lassoRef = useRef<SVGPathElement>(null);
  const ghostRef = useRef<SVGPathElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const thumbRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const drag = useRef<Drag | null>(null);
  /** キーボードの、かたぬきの場所（紙の上） */
  const kb = useRef<P | null>(null);
  const lastShape = useRef(3);
  const opener = useRef<HTMLElement | null>(null);
  /** さいごに、キーボードで押したか（マウス・指なら、フォーカスを動かさない＝矢印やスペースで、ページを動かせるまま） */
  const byKey = useRef(false);
  const anim = useRef<{ raf: number; tiles: HTMLCanvasElement[]; end: (() => void) | null; reward: (() => void) | null }>({ raf: 0, tiles: [], end: null, reward: null });

  const [phase, setPhase] = useState<Phase>("flat");
  const [fold, setFold] = useState<FoldN>(6);
  const [color, setColor] = useState(0);
  const [work, setWork] = useState<Work>(FRESH);
  /** −1：はさみ・0〜6：かたぬきの形 */
  const [tool, setTool] = useState(-1);
  const [size, setSize] = useState(1);
  const [turn, setTurn] = useState(0);
  const [box, setBox] = useState(0);
  const [react, setReact] = useState("");
  const [hung, setHung] = useState(false);
  /** 使い方の札（n：ゆらした回数・text：切れなかったわけ） */
  const [tip, setTip] = useState({ n: 0, text: "" });
  const [msg, setMsg] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState<{ url: string; p: Piece; long: boolean } | null>(null);

  const f = foldOf(fold);
  const cuts = work.cuts;

  // 台の大きさ（かわったら描き直す）。この章が画面の近くに来てから、はじめて はかる（開いたときに、遠くの絵を描かない）
  useEffect(() => {
    const el = cvRef.current;
    if (!el || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver((es) => {
      const w = Math.round(es[0]?.contentRect.width ?? 0);
      if (w) setBox(w);
    });
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        ro.observe(el);
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, []);
  // 台の絵（動いているあいだは、動きの側で描く）
  useEffect(() => {
    if (cvRef.current && box && phase !== "fold" && phase !== "open") paintStage(cvRef.current, box, phase, foldOf(fold), color, cuts, fontOf(headRef.current));
  }, [box, phase, fold, color, cuts]);
  // ［ひらく！］の中の、ひらいた形
  useEffect(() => {
    if (phase === "cut") paintPiece(miniRef.current, 40, { f: fold, c: color, k: cuts });
  }, [phase, fold, color, cuts]);
  // かざったきりえ
  useEffect(() => {
    if (box) rec.g.forEach((p, i) => paintPiece(thumbRefs.current[i], 80, p));
  }, [box, rec.g]);
  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!big) return;
    const url = big.url;
    return () => URL.revokeObjectURL(url);
  }, [big]);
  // ページを離れるとき：動きを止めて、渡していない おねがい・ひみつを渡す
  useEffect(() => {
    const a = anim.current;
    return () => {
      cancelAnimationFrame(a.raf);
      a.tiles.forEach(free);
      const rw = a.reward;
      a.reward = a.end = null;
      rw?.();
    };
  }, []);

  /* ── 小さな道具 ── */

  /** 画面がかわったあと、キーボードで使っている人が迷わないように、次の所へ（ページのほかの所にいるときは、動かさない） */
  const focusSoon = (get: () => HTMLElement | null) =>
    requestAnimationFrame(() => {
      const ae = document.activeElement;
      if (byKey.current && (!ae || ae === document.body || sideRef.current?.contains(ae) || ae === cvRef.current)) get()?.focus({ preventScroll: true });
    });
  const showStage = () => stageRef.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
  /** 切る所の、紙 → 画面（CSS px）の変換 */
  const viewCss = () => fit(f.bbs[0], box);
  const lassoTo = (d: string) => lassoRef.current?.setAttribute("d", d);
  /** かたぬきの「ここにぬくよ」の形 */
  const showGhost = (p: P | null, shape = tool) => {
    const v = viewCss();
    const pts = p && shape >= 0 ? shapePts(shape, p, SIZES[size] * f.ps, aim(f, p) + (turn * Math.PI) / 4) : null;
    ghostRef.current?.setAttribute("d", pts ? svgD(pts.map(([x, y]): P => [v[4] + x * v[0], v[5] + y * v[0]])) : "");
  };
  const clearOverlay = () => {
    drag.current = kb.current = null;
    lassoTo("");
    showGhost(null);
  };
  /** 読み上げ（warn：使い方の札も ゆらして、わけを出す） */
  const say = (s: string, warn = false) => {
    setMsg(s);
    setTip((t) => ({ n: t.n + (warn ? 1 : 0), text: warn ? s : "" }));
  };

  /* ── おる・ひらく動き ── */

  const finishAnim = () => {
    const a = anim.current;
    cancelAnimationFrame(a.raf);
    a.tiles.forEach(free);
    const { end, reward: rw } = a;
    Object.assign(a, { raf: 0, tiles: [], end: null, reward: null });
    rw?.();
    end?.();
  };
  const run = (open: boolean, fd: Fold, cs: readonly Cut[], end: () => void, rw?: () => void) => {
    finishAnim();
    const cv = cvRef.current;
    if (!cv || !box || still()) {
      rw?.();
      end();
      return;
    }
    const tl = timeline(fd, open ? 1 : 0.5);
    // 動きのあいだは、少し粗いキャンバスで（なめらかに動くように。止まったら、また細かく描く）
    const r = Math.min(1.5, dprOf());
    cv.width = cv.height = Math.round(box * r);
    const tile = makeTile(fd, color, cs, cv.width);
    const a = anim.current;
    Object.assign(a, { tiles: [tile.cv, tile.dark], end, reward: rw ?? null });
    if (open)
      tl.durs.reduce((t, d, j) => {
        tone(0, "swish", 0.3, t / 1000);
        tone(SCALE[(j * 2 + 2) % 8] + 12, "box", 0.32, (t + d * 0.65) / 1000);
        return t + d;
      }, 0);
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(tl.total, now - t0);
      drawFrame(cv, tile, color, tl.at(open ? t : tl.total - t), r);
      if (t < tl.total) a.raf = requestAnimationFrame(tick);
      else finishAnim();
    };
    a.raf = requestAnimationFrame(tick);
  };

  /** ［おる］（もう一度も、ここから） */
  const startFold = () => {
    primeAudio();
    clearOverlay();
    setWork(FRESH);
    setHung(false);
    setSaid("");
    setPhase("fold");
    say(`紙を ${fold}\u00a0つ折りに おっています`);
    tone(0, "swish", 0.3);
    showStage();
    run(false, f, [], () => {
      setPhase("cut");
      say(`${fold}\u00a0つ折りに なりました。紙の上を ぐるっと かこむと、そこが 切りとれます。ひらくと ${fold}\u00a0こに ふえます`);
      focusSoon(() => cvRef.current);
    });
  };
  /** ［ひらく！］ */
  const openUp = () => {
    if (phase !== "cut") return;
    if (!cuts.length) return say("まず、紙を 切ってみよう", true);
    primeAudio();
    clearOverlay();
    const line = f.say[Math.floor(rnd() * f.say.length)];
    setReact(line);
    setHung(false);
    setSaid("");
    setPhase("open");
    say("ひらいています…");
    showStage();
    const n = fold;
    const shown = () => {
      setPhase("done");
      [0, 4, 7, 12, 16].forEach((m, k) => tone(m + 12, "bell", 0.26, k * 0.07));
      say(`ひらきました！ しろ「${line}」`);
      focusSoon(() => saveRef.current);
    };
    run(true, f, cuts, shown, () => reward(n));
  };
  /** えらぶ所へもどる */
  const toFlat = () => {
    finishAnim();
    clearOverlay();
    setWork(FRESH);
    setPhase("flat");
    say("おり方と 紙の色を えらんで、［おる］を押してね");
    focusSoon(() => goRef.current);
  };

  /* ── 切る ── */

  const addCut = (k: Cut | null, kind: "lasso" | number) => {
    if (cuts.length >= MAX_CUTS) return say("もう いっぱい！［ひらく！］を押してみよう", true);
    if (!k) return say(kind === "lasso" ? "紙の上を、ぐるっと かこんでね" : "紙の上を おしてね", true);
    const i = cuts.length;
    setWork((w) => push(w, [...w.cuts, k]));
    if (kind === "lasso") {
      tone(SCALE[i % 8] + 12, "chip", 0.2);
      tone(SCALE[i % 8] + 19, "pop", 0.4, 0.06);
    } else tone(SCALE[i % 8], "pop", 0.55);
    say(`${kind === "lasso" ? "切りました" : `「${SHAPES[kind].name}」で ぬきました`}（${i + 1}\u00a0か所め）`);
  };
  const punch = (p: P, shape = tool) => {
    if (shape >= 0) addCut(toCut(shapePts(shape, p, SIZES[size] * f.ps, aim(f, p) + (turn * Math.PI) / 4), f), shape);
  };
  const finishLasso = (pts: P[]) => {
    let s = simplify(pts, 0.004);
    for (let e = 0.006; s.length > 140; e *= 1.5) s = simplify(pts, e);
    addCut(s.length >= 3 ? toCut(soften(s), f) : null, "lasso");
  };
  const undo = () => {
    if (phase !== "cut" || !work.hist.length) return;
    setWork((w) => ({ cuts: w.hist[w.hist.length - 1] ?? [], hist: w.hist.slice(0, -1) }));
    say("ひとつ もどしました");
  };
  const clearAll = () => {
    if (phase !== "cut" || !cuts.length) return;
    setWork((w) => push(w, []));
    say("まっさらな紙に もどしました（［もどす］で もとにもどせます）");
  };
  const auto = () => {
    if (phase !== "cut") return;
    primeAudio();
    const k = omakase(f);
    setWork((w) => push(w, k));
    k.slice(0, 6).forEach((_, i) => tone(SCALE[i] + 12, "chip", 0.18, i * 0.07));
    say(`おまかせで ${k.length}\u00a0か所 切りました。［ひらく！］を押してみよう`);
  };
  const pickTool = (i: number) => {
    setTool(i);
    if (i >= 0) lastShape.current = i;
    showGhost(null);
    say(i < 0 ? "はさみ：紙の上を ぐるっと かこむと、そこが 切りとれます" : `かたぬき「${SHAPES[i].name}」：おした所が ぬけます`);
  };

  /* ── 指・マウス（はさみ：引いた線でかこむ／かたぬき：はなした所でぬく） ── */

  const local = (e: ReactPointerEvent<HTMLCanvasElement>): P => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const toPaper = (e: ReactPointerEvent<HTMLCanvasElement>): P => {
    const v = viewCss();
    const [lx, ly] = local(e);
    return [(lx - v[4]) / v[0], (ly - v[5]) / v[0]];
  };
  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (phase !== "cut" || drag.current || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、キャンバスの上なら切れる */
    }
    primeAudio();
    kb.current = null;
    const [lx, ly] = local(e);
    drag.current = { id: e.pointerId, lasso: tool < 0, pts: [toPaper(e)], d: `M${lx.toFixed(1)} ${ly.toFixed(1)}`, lx, ly };
    if (tool < 0) lassoTo(drag.current.d);
    else showGhost(drag.current.pts[0]);
  };
  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) {
      if (phase === "cut" && e.pointerType === "mouse" && tool >= 0) showGhost(toPaper(e));
      return;
    }
    if (d.id !== e.pointerId) return;
    if (!d.lasso) {
      d.pts = [toPaper(e)];
      showGhost(d.pts[0]);
      return;
    }
    const [lx, ly] = local(e);
    if (Math.hypot(lx - d.lx, ly - d.ly) < 3) return;
    d.pts.push(toPaper(e));
    Object.assign(d, { lx, ly, d: `${d.d}L${lx.toFixed(1)} ${ly.toFixed(1)}` });
    lassoTo(`${d.d}Z`);
  };
  const onUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.lasso) {
      lassoTo("");
      finishLasso(d.pts);
      return;
    }
    punch(d.pts[0]);
    if (e.pointerType !== "mouse") showGhost(null);
  };
  const onCancel = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    lassoTo("");
    showGhost(null);
  };

  /* ── キーボード（矢印で動かし、Enter・スペースで ぬく。Backspace・Ctrl+Z で もどす） ── */

  const onKey = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (phase !== "cut") return;
    const k = e.key;
    if (k === "Backspace" || k === "Delete" || ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "z")) {
      e.preventDefault();
      undo();
      return;
    }
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, P>)[k];
    const shape = tool < 0 ? lastShape.current : tool;
    const cur = kb.current ?? f.mid;
    if (dir) {
      const [x0, y0, x1, y1] = f.bbs[0];
      const st = e.shiftKey ? 0.12 : 0.03;
      kb.current = [Math.min(x1, Math.max(x0, cur[0] + dir[0] * st)), Math.min(y1, Math.max(y0, cur[1] + dir[1] * st))];
    } else if (k === "Enter" || k === " ") {
      kb.current = cur;
      if (!e.repeat) punch(cur, shape);
    } else return;
    e.preventDefault();
    if (tool < 0) {
      setTool(shape);
      say(`キーボードでは かたぬき「${SHAPES[shape].name}」で切ります。Enter で ぬきます`);
    }
    showGhost(kb.current, shape);
  };

  /* ── できあがり：かざる・保存・大きく見る ── */

  const hang = () => {
    if (phase !== "done" || hung) return;
    primeAudio();
    const r0 = getRec();
    saveRec({ ...r0, g: [{ f: fold, c: color, k: cuts }, ...r0.g].slice(0, HANG) });
    setHung(true);
    [7, 12].forEach((n, i) => tone(n, "bell", 0.3, i * 0.1));
    say("かざりました！ 下の「かざったきりえ」に ならんでいます");
  };
  /** 保存（白紙ふくわらいと同じ：スマホは「共有」から → できなければ画像を大きく見せて長押し。パソコンはファイル） */
  const save = async (p: Piece, from: HTMLElement | null) => {
    if (busy) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const blob = await cardBlob(p, fontOf(headRef.current));
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "白紙きりえ" });
          setSaid("画像を、共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        if (!big) opener.current = from;
        setBig({ url: URL.createObjectURL(blob), p, long: true });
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
      [0, 7, 12].forEach((n, k) => tone(n, "bell", 0.35, k * 0.08));
      setSaid(`画像を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };
  /** かざったきりえを、大きく見る（そこから保存もできる） */
  const showBig = async (p: Piece, from: HTMLElement) => {
    if (busy) return;
    opener.current = from;
    setBusy(true);
    setSaid("");
    try {
      setBig({ url: URL.createObjectURL(await cardBlob(p, fontOf(headRef.current))), p, long: false });
    } catch {
      say("うまく出せませんでした。もう一度押してみてください");
    } finally {
      setBusy(false);
    }
  };
  const closeBig = () => {
    setBig(null);
    opener.current?.focus();
  };

  /* ── 見た目 ── */

  const step = phase === "flat" || phase === "fold" ? 0 : phase === "cut" ? 1 : 2;
  const cutting = phase === "cut";
  const ready = phase === "done";
  const paper = PAPERS[color].name;
  const nameOf = (p: Piece) => `${p.f}\u00a0つ折り・${PAPERS[p.c].name}の きりえ`;
  const stageLabel = {
    flat: `${paper}の紙。点線の所で ${fold}\u00a0つ折りに します`,
    fold: "紙を おっています",
    cut: `${fold}\u00a0つ折りにした紙（切る所）。${cuts.length}\u00a0か所 切りました`,
    open: "紙を ひらいています",
    done: `ひらいた ${nameOf({ f: fold, c: color, k: cuts })}`,
  }[phase];

  return (
    <section className="hm-sec hs-kr" aria-labelledby="hs-kr-h">
      <div className="hm-wrap">
        <h2 id="hs-kr-h" ref={headRef} className="hm-h2 px-title">白紙きりえ</h2>
        <p className="hm-lead">
          <span className="keep">白い紙を おって、</span>
          <span className="keep">はさみで 切って、</span>
          <span className="keep">ひらいてみよう。</span>
          <span className="keep">どんな もようが できるかな？</span>
        </p>

        <div className="hs-kr-game" onClickCapture={(e) => void (byKey.current = e.detail === 0)}>
          <div ref={stageRef} className={`hs-kr-stage is-${phase}`}>
            <canvas
              ref={cvRef}
              className="hs-kr-cv"
              role={cutting ? "application" : "img"}
              aria-label={stageLabel}
              aria-describedby={cutting ? "hs-kr-kbd" : undefined}
              tabIndex={cutting ? 0 : -1}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onCancel}
              onLostPointerCapture={onCancel}
              onPointerLeave={(e) => {
                if (!drag.current && e.pointerType === "mouse" && !kb.current) showGhost(null);
              }}
              onKeyDown={onKey}
              onBlur={() => {
                kb.current = null;
                showGhost(null);
              }}
              onClick={phase === "flat" ? startFold : undefined}
              onContextMenu={cutting ? (e) => e.preventDefault() : undefined}
            />
            <svg className="hs-kr-over" viewBox={`0 0 ${box || 1} ${box || 1}`} aria-hidden="true">
              <path ref={lassoRef} className="hs-kr-lasso" />
              <path ref={ghostRef} className="hs-kr-ghost" />
            </svg>
            {phase === "flat" && (
              <span className="hs-kr-tap" aria-hidden="true">紙を おすと おれるよ</span>
            )}
            {ready && (
              <span aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Sprite key={i} name="sparkle" size={24} className={`hs-kr-sp s${i}`} />
                ))}
              </span>
            )}
          </div>

          <div ref={sideRef} className="hs-kr-panel">
            <ol className="hs-kr-steps" aria-hidden="true">
              {["おる", "切る", "ひらく"].map((s, i) => (
                <li key={s} className={i === step ? "is-now" : i < step ? "is-done" : undefined}>
                  <b>{i + 1}</b>
                  {s}
                </li>
              ))}
            </ol>

            {phase === "flat" && (
              <>
                <p className="hs-kr-h3">おり方</p>
                <div className="hs-kr-folds" role="group" aria-label="おり方">
                  {FOLDS.map((d) => (
                    <button key={d.n} type="button" className="hs-kr-fold" aria-pressed={fold === d.n} onClick={() => setFold(d.n)}>
                      <svg viewBox="-1.25 -1.25 2.5 2.5" className="hs-kr-ficon" aria-hidden="true">
                        {d.icon.map((p, i) => (
                          <path key={i} d={p} className={`hs-kr-fi${i}`} />
                        ))}
                      </svg>
                      <span>
                        <b>{`${d.n}\u00a0つ折り`}</b>
                        <small>{d.cap}</small>
                      </span>
                      {dec && d.n === 6 && <span className="hs-kr-badge">{"12\u00a0月の おすすめ"}</span>}
                      {rec.done.includes(d.n) && (
                        <span className="hs-kr-ok" title="ひらいたことがある">
                          ✓<span className="sr-only">（ひらいたことがある）</span>
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <p className="hs-kr-h3">紙の色</p>
                <div className="hs-kr-colors" role="group" aria-label="紙の色">
                  {PAPERS.map((p, i) => (
                    <button key={p.name} type="button" className="hs-kr-color" aria-pressed={color === i} aria-label={p.name} title={p.name} style={{ "--c": p.hex } as CSSProperties} onClick={() => setColor(i)} />
                  ))}
                </div>
                <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-kr-go" onClick={startFold}>
                  <Sprite name="kirie" size={28} />
                  おる
                </button>
                <p className="hs-kr-note">
                  <span className="keep">{"1\u00a0回 切ると、"}</span>
                  <span className="keep">{`ひらいたとき ${fold}\u00a0こに ふえるよ`}</span>
                </p>
              </>
            )}

            {(phase === "fold" || cutting) && (
              <>
                <div className="hs-kr-tools" role="group" aria-label="切る道具">
                  <button type="button" className="hs-kr-tool" aria-pressed={tool < 0} disabled={!cutting} onClick={() => pickTool(-1)}>
                    <Pixels rows={SCISSORS} size={22} className="hs-kr-sc" />
                    はさみ
                  </button>
                  {SHAPES.map((s, i) => (
                    <button key={s.name} type="button" className="hs-kr-tool" aria-pressed={tool === i} aria-label={`かたぬき：${s.name}`} disabled={!cutting} onClick={() => pickTool(i)}>
                      <svg viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true">
                        <path d={s.d} />
                      </svg>
                      <span aria-hidden="true">{s.name}</span>
                    </button>
                  ))}
                </div>
                {tool >= 0 && (
                  <div className="hs-kr-sizes" role="group" aria-label="かたぬきの大きさ">
                    {["小", "中", "大"].map((s, i) => (
                      <button key={s} type="button" className="hs-kr-size" aria-pressed={size === i} disabled={!cutting} onClick={() => setSize(i)}>
                        {s}
                      </button>
                    ))}
                    <button type="button" className="hs-kr-size hs-kr-turn" aria-label={`形をまわす（いま ${turn * 45}\u00a0度）`} disabled={!cutting} onClick={() => setTurn((t) => (t + 1) % 8)}>
                      <svg viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true">
                        <path d={SHAPES[tool].d} transform={`rotate(${turn * 45})`} />
                      </svg>
                      まわす
                    </button>
                  </div>
                )}
                <p key={tip.n} className={tip.text ? "hs-kr-tip is-bump" : "hs-kr-tip"}>
                  {tip.text ? (
                    tip.text
                  ) : tool < 0 ? (
                    <>
                      <span className="keep">紙の上を ぐるっと かこむと、</span>
                      <span className="keep">そこが 切りとれるよ</span>
                    </>
                  ) : (
                    <>
                      <span className="keep">おした所が、</span>
                      <span className="keep">その形で ぬけるよ</span>
                    </>
                  )}
                </p>
                <div className="hs-kr-acts">
                  <button type="button" className="hm-btn hs-kr-act" disabled={!cutting || !work.hist.length} onClick={undo}>もどす</button>
                  <button type="button" className="hm-btn hs-kr-act" disabled={!cutting || !cuts.length} onClick={clearAll}>やりなおす</button>
                  <button type="button" className="hm-btn hs-kr-act" disabled={!cutting} onClick={auto}>おまかせ</button>
                </div>
                <button type="button" className="hm-btn hm-btn--main hs-kr-go" disabled={!cutting} aria-disabled={!cuts.length || undefined} onClick={openUp}>
                  {cutting && <canvas ref={miniRef} className="hs-kr-mini" aria-hidden="true" />}
                  ひらく！
                </button>
                <button type="button" className="hs-kr-chip" onClick={toFlat}>おり方・色を えらぶ</button>
              </>
            )}

            {(phase === "open" || ready) && (
              <>
                <div className="hs-kr-say">
                  <Sprite name="shiro" size={52} />
                  <p className={ready ? "hs-kr-bubble" : "hs-kr-bubble is-wait"}>{ready ? react : "…"}</p>
                </div>
                <div className="hs-kr-acts3">
                  <button ref={saveRef} type="button" className="hm-btn hm-btn--main" disabled={!ready} aria-busy={busy} onClick={(e) => void save({ f: fold, c: color, k: cuts }, e.currentTarget)}>
                    {busy ? "保存中…" : "保存"}
                  </button>
                  <button type="button" className="hm-btn" disabled={!ready} onClick={startFold}>もう一度</button>
                  <button type="button" className="hm-btn" disabled={!ready} aria-disabled={hung || undefined} onClick={hang}>{hung ? "かざった" : "かざる"}</button>
                </div>
                <p className="hs-kr-said" aria-live="polite">{said}</p>
                <button type="button" className="hs-kr-chip" onClick={toFlat}>おり方・色を えらぶ</button>
              </>
            )}
          </div>
        </div>

        <div className="hs-kr-wall">
          <h3 className="hs-kr-wall-h">かざったきりえ</h3>
          {rec.g.length ? (
            <ul className="hs-kr-line">
              {rec.g.map((p, i) => (
                <li key={i} style={{ "--i": i, "--pin": DYES[(i * 3) % 8] } as CSSProperties}>
                  <button type="button" className="hs-kr-hang" aria-label={`${nameOf(p)}（大きく見る）`} onClick={(e) => void showBig(p, e.currentTarget)}>
                    <canvas
                      ref={(el) => {
                        thumbRefs.current[i] = el;
                      }}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hs-kr-empty">
              <span className="keep">できた きりえを</span>
              <span className="keep">［かざる］と、</span>
              <span className="keep">ここに ならぶよ</span>
            </p>
          )}
        </div>

        <div className="hs-kr-bar">
          <SoundSwitch />
        </div>
        <p className="hs-kr-keys">
          <span className="keep">キーボードでも：</span>
          <span className="keep">切る所をえらんで、</span>
          <span className="keep">矢印キーで動かし、</span>
          <span className="keep">Enter キーで ぬく</span>
          <span className="keep">（Backspace で もどす）</span>
        </p>
        <p id="hs-kr-kbd" className="sr-only">矢印キーで、かたぬきの場所を動かします（Shift キーといっしょだと大きく動きます）。Enter キーかスペースキーで ぬきます。Backspace キーか、Ctrl キーと Z キーで、ひとつ もどします。</p>
        <p className="sr-only" aria-live="polite">{msg}</p>

        {big && (
          <div
            className="hs-kr-big"
            role="dialog"
            aria-modal="true"
            aria-label="きりえの画像"
            onKeyDown={(e) => {
              if (e.key === "Escape") closeBig();
              if (e.key !== "Tab") return;
              // Tab は、窓の中のボタンだけをまわる
              const b = [...e.currentTarget.querySelectorAll("button")];
              e.preventDefault();
              b[(b.findIndex((x) => x === document.activeElement) + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus();
            }}
          >
            <div className="hs-kr-big-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
              <img src={big.url} alt={nameOf(big.p)} />
              {big.long && (
                <p>
                  <span className="keep">画像を長押しして、</span>
                  <span className="keep">「写真に保存」などを選んでください。</span>
                </p>
              )}
              <div className="hs-kr-big-bar">
                {!big.long && (
                  <button type="button" className="hm-btn" aria-busy={busy} onClick={(e) => void save(big.p, e.currentTarget)}>
                    {busy ? "保存中…" : "保存"}
                  </button>
                )}
                <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closeBig}>とじる</button>
              </div>
              {!big.long && (
                <p className="hs-kr-said" aria-live="polite">{said}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
