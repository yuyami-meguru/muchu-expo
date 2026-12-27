/*
 * しろと はつもうで（secret-hatsumode.tsx）の 絵。ぜんぶ 1 マス＝1 ドットの 四角で ぬる（小さな canvas に 描いてから、整数ばいに のばす）。v0.54.0
 * - bakeWorld(きせつ)：うごかない 絵（参道・てみずしゃ・拝殿・えまかけ・木…）と 空・山・とりい・おみせの 台を、はじめに 1 回だけ 作る
 * - paper()：しろと 紙の 子たち。1 まいの 紙が まがって おじぎを する（角度は なめらか、線は ドットの まま）
 * - washing()：てみずの 大きな 絵（しろの うしろから 見た ところ。左手は 左、右手は 右）
 * ほんとうに ある 場所を まねして いない。拝殿は とじた 障子だけ（神さまは 描かない）
 */
import { clamp01, hash, lerp, mixHex, smooth } from "./opening/util";
import { BIRD, CAT, COIN, EMA, HEX, KADOMATSU, SKY, STALLS, type Season } from "./secret-hatsumode-data";
import { aimOf, BASIN, CHEST, goodAim, HALL, handOf, hookAt, phaseOf, RACK, ROPE, STRIP, TORII, VH, type World } from "./secret-hatsumode-engine";

export type C2 = CanvasRenderingContext2D;
type Rows = readonly string[];
type Three = readonly [base: string, light: string, dark: string];
export const INK = "#1f2547";
const [WHITE, LIGHT, BLUSH] = ["#ffffff", "#c9d3e6", "#f4a6bf"];
const WOOD: Three = ["#c3935a", "#dcb27c", "#94673a"];
const STONE: Three = ["#c3c9d5", "#dde1ea", "#98a1b5"];
const TILE: Three = ["#5f6f97", "#8391b8", "#46547b"];
const RED: Three = ["#e4513f", "#f58468", "#b5362c"];
const PAL: Readonly<Record<string, string>> = { k: INK, w: WHITE, l: LIGHT, m: "#8a93ab", d: "#3b3f4f", g: "#5fbe85", G: "#2f8f57", o: "#f39a2b", O: "#c76a12", r: "#e2453c", y: "#f7d03a", b: "#3b5cc4", t: "#d9a866", T: "#a9743c", p: "#8e7cf0", s: "#7fd0f5", h: "#ee82b4" };

/* ───── 道具 ───── */

export const R = (c: C2, x: number, y: number, w: number, h: number, f: string) => {
  c.fillStyle = f;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
const B = (c: C2, x: number, y: number, w: number, h: number, f: string, line = INK) => (R(c, x, y, w, h, line), R(c, x + 1, y + 1, w - 2, h - 2, f));
/** 上に 明るい 線・下に 暗い 線の ある 箱 */
const beam = (c: C2, x: number, y: number, w: number, h: number, [a, b, d]: Three) => (B(c, x, y, w, h, a), R(c, x + 1, y + 1, w - 2, 1, b), R(c, x + 1, y + h - 2, w - 2, 1, d));
const post = (c: C2, x: number, y: number, w: number, h: number, [a, b, d]: Three) => (B(c, x, y, w, h, a), R(c, x + 1, y + 1, 1, h - 2, b), R(c, x + w - 3, y + 1, 2, h - 2, d));
/** 1 文字 1 マスの 絵（c は col の 色） */
export function rows(c: C2, rs: Rows, x: number, y: number, col = WHITE, flip = false) {
  rs.forEach((row, j) => {
    for (let i = 0; i < row.length; ) {
      let n = 1;
      while (row[i + n] === row[i]) n++;
      const f = row[i] === "c" ? col : PAL[row[i]];
      if (f) R(c, x + (flip ? row.length - i - n : i), y + j, n, 1, f);
      i += n;
    }
  });
}
/** 多角形（にじまない ように 1 行ずつ） */
export function poly(c: C2, p: readonly number[], f: string) {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 1; i < p.length; i += 2) [lo, hi] = [Math.min(lo, p[i]), Math.max(hi, p[i])];
  c.fillStyle = f;
  const xs: number[] = [];
  for (let y = Math.ceil(lo - 0.5); y + 0.5 <= hi; y++) {
    xs.length = 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[j + 1] <= y + 0.5 !== p[i + 1] <= y + 0.5) xs.push(p[j] + ((y + 0.5 - p[j + 1]) / (p[i + 1] - p[j + 1])) * (p[i] - p[j]));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.round(xs[k]);
      const w = Math.round(xs[k + 1]) - a;
      if (w > 0) c.fillRect(a, y, w, 1);
    }
  }
}
export function disc(c: C2, x: number, y: number, r: number, f: string, ry = r) {
  c.fillStyle = f;
  const [X, Y] = [Math.round(x), Math.round(y)];
  for (let j = -Math.floor(ry); j <= ry; j++) {
    const h = Math.round(r * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.35)) ** 2)));
    c.fillRect(X - h, Y + j, h * 2 + 1, 1);
  }
}
/** 太さ w の 線 */
export function line(c: C2, x0: number, y0: number, x1: number, y1: number, w: number, f: string) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  c.fillStyle = f;
  for (let i = 0; i <= n; i++) c.fillRect(Math.round(x0 + ((x1 - x0) * i) / n - w / 2), Math.round(y0 + ((y1 - y0) * i) / n - w / 2), w, w);
}
export function sheet(w: number, h: number, f: (c: C2) => void) {
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const c = cv.getContext("2d");
  if (c) f(c);
  return cv;
}

/* ───── しろと 紙の 子 ───── */

export type Look = {
  /** おじぎ（ラジアン。こしから まえへ） */
  lean?: number;
  /** のび ちぢみ（1 が ふつう） */
  tall?: number;
  eye?: "open" | "shut" | "glad" | "wow";
  mouth?: "smile" | "o" | "wide" | "flat" | "puff";
  blush?: boolean;
  /** おくの 手・手前の 手（足もとから。よこは 前が ＋、たては 上が −） */
  far?: readonly [number, number];
  near?: readonly [number, number];
  /** 歩いた 長さ（止まって いる ときは なし） */
  gait?: number;
  /** 足を そろえて うかぶ */
  air?: boolean;
  band?: string;
  back?: boolean;
  /** バンダナの ゆれ */
  flap?: number;
  /** ほっぺ（ふくらむ ほう。1 前・−1 うしろ） */
  cheek?: number;
};
/** 半分の はば・高さ・足・線の 太さ・手足の 太さ・目の はば・手の 大きさ */
type Size = { w: number; h: number; leg: number; u: number; limb: number; eye: number; hand: number };
const SHIRO: Size = { w: 9.5, h: 24, leg: 7, u: 1, limb: 2, eye: 2, hand: 2 };
const KID: Size = { w: 7, h: 17, leg: 5, u: 1, limb: 1, eye: 1, hand: 1 };
const BIG: Size = { w: 25, h: 62, leg: 16, u: 2, limb: 6, eye: 5, hand: 0 };
function hand(c: C2, x: number, y: number, r: number) {
  [x, y] = [Math.round(x), Math.round(y)];
  if (r < 2) return (R(c, x - 1, y - 1, 3, 3, INK), R(c, x, y, 1, 1, WHITE));
  R(c, x - 2, y - 1, 5, 3, INK);
  R(c, x - 1, y - 2, 3, 5, INK);
  R(c, x - 1, y - 1, 3, 3, WHITE);
}

/** 紙の 子を 描く（X・Y は 足もとの まん中。s は むき 1 右・−1 左） */
export function paper(c: C2, X: number, Y: number, o: Look, s: 1 | -1 = 1, z: Size = SHIRO) {
  const q = o.lean ?? 0;
  const H = z.h * (o.tall ?? 1);
  const W = z.w / Math.sqrt(o.tall ?? 1);
  const { u, eye: e } = z;
  const g = o.gait === undefined ? null : (o.gait / (z === KID ? 18 : 24)) * Math.PI * 2;
  const bob = g === null ? 0 : Math.round(Math.abs(Math.sin(g)));
  X = Math.round(X - s * q * W * 0.3);
  Y = Math.round(Y);
  const base = Y - z.leg - bob;
  // こしから 上（hh より 上）だけ、まえの ほうの 点（pu）を 中心に まわる
  const [hh, pu, cs, sn] = [H * 0.2, W * 0.3, Math.cos(q), Math.sin(q)];
  const spot = (h: number, v: number): [number, number] => (h <= hh ? [X + s * v, base - h] : [X + s * (pu + (v - pu) * cs + (h - hh) * sn), base - hh - (h - hh) * cs + (v - pu) * sn]);
  const quad = (a: number, b: number, w: number, f: string) => poly(c, [...spot(a, -w), ...spot(a, w), ...spot(b, w), ...spot(b, -w)], f);
  const body = (k: number, f: string) => {
    quad(-k, hh, W + k, f);
    quad(hh + 0.01, H + k, W + k, f);
    if (q) poly(c, [...spot(hh, -W - k), ...spot(hh, pu), ...spot(hh + 0.01, -W - k)], f);
  };
  const arm = ([x, y]: readonly [number, number], from: number) => {
    if (z === BIG) return;
    line(c, ...spot(H * 0.36, from), X + s * x, Y + y - bob, z.limb, INK);
    hand(c, X + s * x, Y + y - bob, z.hand);
  };
  // 足
  for (const k of [-1, 1]) {
    const p = g === null ? 0 : g + (k > 0 ? 0 : Math.PI);
    const fx = X + k * W * (o.air ? 0.3 : 0.45) + s * Math.sin(p) * W * 0.42;
    const fy = Y - 1 - (g === null ? 0 : Math.max(0, Math.cos(p)) * 2) + (o.air ? 1 : 0);
    line(c, X + k * W * 0.45, base, fx, fy, z.limb, INK);
    const [a, b] = z === KID ? [3, 1] : [5, 2];
    R(c, fx - (s > 0 ? z.hand : a - 1 - z.hand), fy - b + 1, a, b, INK);
  }
  const swing = g === null ? 0 : Math.sin(g) * W * 0.42;
  const rest = [W + z.hand + 1, -(z.leg + H * 0.2)] as const;
  if (!o.back) arm(o.far ?? [-rest[0] + swing, rest[1]], -W * 0.9);
  if (o.cheek) for (const f of [INK, WHITE]) disc(c, ...spot(H * 0.3, W * (o.cheek > 0 ? 0.95 : -0.95)), H * 0.13 - (f === INK ? 0 : u), f);
  // 紙（線 → 白 → かげ）と、おった かど
  body(u, INK);
  body(0, WHITE);
  quad(0, H * 0.075, W, LIGHT);
  if (!o.back) quad(H * 0.6, H * 0.655, W, LIGHT);
  const [kx, ky] = spot(H - u, W - u);
  if (q < 0.2) R(c, kx - (s > 0 ? W * 0.3 : 0), ky, W * 0.3 + 1, H * 0.07 + 0.5, LIGHT);
  // バンダナ
  const col = o.band ?? WHITE;
  quad(H * 0.65, H * 0.87, W + 1 + u, INK);
  quad(H * 0.65 + u, H * 0.87 - u, W + 1, col);
  quad(H * 0.65 + u, H * 0.74, W + 1, o.band ? mixHex(col, INK, 0.25) : LIGHT);
  const sway = (o.flap ?? 0) + (g === null ? 0 : Math.sin(g * 2) * 0.8);
  const tail = (x: number, y: number, dx: number, len: number) => {
    line(c, x, y, x + dx, y + len, z.limb + u * 2, INK);
    line(c, x, y, x + dx * 0.9, y + len - u, z.limb, col);
  };
  if (o.back) {
    const [mx, my] = spot(H * 0.76, 0);
    const r = Math.round(W * 0.3);
    tail(mx - u, my + u, -W * 0.34 - sway * u, H * 0.32);
    tail(mx + u, my + u, W * 0.34 - sway * u, H * 0.29);
    disc(c, mx, my, r, INK);
    disc(c, mx, my, r - u, col);
    arm(o.far ?? [-rest[0], rest[1]], -W * 0.9);
    return arm(o.near ?? rest, W * 0.9);
  }
  tail(...spot(H * 0.75, -W - 1), -s * (W * 0.4 + sway * u), H * 0.29);
  // かお（かたむいたら 目や 口も いっしょに かたむく。w は よこ・t は たて）
  const mark = (h: number, v: number, w: number, t: number, f = INK) => {
    const [x, y] = spot(h * H, v * W);
    if (q < 0.2) return R(c, x - w / 2, y - t / 2, w, t, f);
    const n = Math.abs(w - t) / 2;
    const [dx, dy] = w >= t ? [cs * n * s, sn * n] : [sn * n * s, -cs * n];
    line(c, x - dx, y - dy, x + dx, y + dy, Math.min(w, t), f);
  };
  for (const v of [0.12, 0.64]) {
    if (o.eye === "shut") mark(0.44, v, e + u, u);
    else if (o.eye === "glad") {
      mark(0.49, v, e, u);
      for (const k of [-1, 1]) mark(0.49 - (0.5 * (u + e)) / H, v + (k * (e + u)) / 2 / W, u, e);
    } else mark(0.46, v, e + (o.eye === "wow" ? u : 0), e * 2 + (e < 2 ? 1 : 0));
  }
  const m = 0.38;
  if (o.mouth === "o") mark(0.27, m, e + u, e + u);
  else if (o.mouth === "wide") {
    mark(0.27, m, e * 2 + u, e + u);
    if (e > 1) mark(0.25, m, e + u, u, "#e2453c");
  } else if (o.mouth === "flat") mark(0.28, m, e + u, u);
  else if (o.mouth !== "puff") {
    mark(0.27, m, e + u, u);
    if (e > 1) for (const k of [-1, 1]) mark(0.27 + u / H, m + (k * (e / 2 + u)) / W, u, u);
  }
  if (o.blush || o.mouth === "puff") for (const v of [-0.22, 0.86]) mark(0.33, v, e + u, u, BLUSH);
  arm(o.near ?? [rest[0] - swing, rest[1]], W * 0.9);
}
export const kid = (c: C2, x: number, y: number, o: Look, s: 1 | -1 = 1) => paper(c, x, y, o, s, KID);
/** じゅんばんの 帯と ボタンの 小さな しろ（26 × 24。おじぎ・パン） */
export const POSE = {
  bow: (c: C2) => kid(c, 8, 23, { lean: 0.95, far: [1, -4], near: [5, -4], eye: "shut" }),
  clap(c: C2) {
    kid(c, 9, 23, { far: [11, -12], near: [11, -9], eye: "glad", mouth: "wide" });
    for (const [x, y, w, h] of [[19, 2, 2, 4], [23, 4, 2, 2], [22, 15, 3, 2]]) R(c, x, y, w, h, "#e2453c");
  },
} as const;

/* ───── きせつの 色 ───── */

type Mood = { ground: Three; leaf: readonly Three[]; hill: readonly [string, string]; wood: readonly Three[]; snow: boolean; bit: readonly string[] };
const GREEN: Three = ["#5fae72", "#93d08d", "#3f8a5f"];
const PINE: Three = ["#4c9468", "#7cbb80", "#326f52"];
const SAKURA: Three = ["#f6b3cc", "#fdd9e6", "#e58bb0"];
const MOMIJI: readonly Three[] = [["#e2583c", "#f58f5a", "#b53a31"], ["#ef9a33", "#f9c25a", "#cf7420"], ["#f0c638", "#fbe27e", "#d09a24"]];
const SNOWY: Three = ["#f4f8fd", "#ffffff", "#cbd8ea"];
export const MOOD: Readonly<Record<Season, Mood>> = {
  newyear: { ground: ["#e8e1d2", "#f5f0e4", "#d5cbb8"], leaf: [PINE], hill: ["#a7a3cf", "#8b8dbd"], wood: [["#5b9a72", "#86bd86", "#417c5d"], ["#4c8c69", "#74ad7d", "#386f55"]], snow: false, bit: [] },
  winter: { ground: ["#f1f6fc", "#ffffff", "#d9e4f1"], leaf: [SNOWY], hill: ["#dbe5f3", "#c3d2e6"], wood: [["#e8f0f9", "#ffffff", "#c2d1e5"], ["#d9e5f3", "#f4f8fd", "#b4c6de"]], snow: true, bit: ["#ffffff"] },
  spring: { ground: ["#e8e1d2", "#f5f0e4", "#d5cbb8"], leaf: [SAKURA], hill: ["#b9cde8", "#a9cfc0"], wood: [["#f3b9d0", "#fcdbe7", "#df93b6"], ["#86c48c", "#b0dca4", "#63a878"]], snow: false, bit: ["#f9c6d8", "#fbdde8", "#f3a6c3"] },
  summer: { ground: ["#e3e0c9", "#f1efdc", "#c9cba6"], leaf: [GREEN], hill: ["#8fc4d8", "#79b99c"], wood: [["#5cab74", "#8ccd8c", "#3f8b60"], ["#4c9a6a", "#77bb80", "#357955"]], snow: false, bit: [] },
  autumn: { ground: ["#e8dfcb", "#f5eedc", "#d3c4a6"], leaf: MOMIJI, hill: ["#b9bcd6", "#c9a08c"], wood: [["#e39a4a", "#f5c177", "#c07633"], ["#d9694a", "#f09a6c", "#b04a3a"]], snow: false, bit: ["#e2583c", "#ef9a33", "#f0c638"] },
};

/* ───── 木・石・建物 ───── */

/** 木の 葉の かたまり（[よこ, たて, 半径]） */
function leaves(c: C2, list: readonly (readonly [number, number, number])[], [a, b, d]: Three, edge: string | null = INK) {
  if (edge) for (const [x, y, r] of list) disc(c, x, y, r + 1, edge);
  for (const [x, y, r] of list) disc(c, x, y, r, d);
  for (const [x, y, r] of list) disc(c, x - r * 0.1, y - r * 0.16, r * 0.86, a);
  for (const [x, y, r] of list) disc(c, x - r * 0.3, y - r * 0.42, r * 0.42, b);
}
const ROUND = [[0, -0.76, 0.24], [-0.27, -0.6, 0.23], [0.27, -0.58, 0.24], [-0.13, -0.42, 0.2], [0.15, -0.4, 0.21]] as const;
function tree(c: C2, x: number, y: number, size: number, col: Three) {
  poly(c, [x - 5, y, x - 3, y - size * 0.46, x + 3, y - size * 0.46, x + 5, y], INK);
  poly(c, [x - 4, y - 1, x - 2, y - size * 0.46, x + 2, y - size * 0.46, x + 4, y - 1], WOOD[2]);
  R(c, x - 2, y - size * 0.4, 1, size * 0.38, WOOD[0]);
  leaves(c, ROUND.map(([u, v, r]) => [x + u * size, y + v * size, r * size] as const), col);
}
/** とがった 木（冬は 雪を のせる） */
function fir(c: C2, x: number, y: number, size: number, col: Three, snow: boolean) {
  B(c, x - 3, y - 9, 6, 9, WOOD[2]);
  for (let k = 0; k < 3; k++) {
    const [b, t, w] = [y - 7 - k * size * 0.24, y - size * (0.52 + k * 0.24), size * (0.36 - k * 0.075)];
    poly(c, [x - w - 2, b + 1, x, t - 2, x + w + 2, b + 1], INK);
    poly(c, [x - w, b, x, t, x + w, b], col[0]);
    poly(c, [x + w * 0.1, b, x, t, x + w, b], col[2]);
    if (snow) poly(c, [x - w * 0.62, t + (b - t) * 0.62, x, t, x + w * 0.62, t + (b - t) * 0.62, x + w * 0.3, t + (b - t) * 0.5, x, t + (b - t) * 0.72, x - w * 0.3, t + (b - t) * 0.5], WHITE);
  }
}
/** 石の 灯ろう（高さ 48） */
function toro(c: C2, x: number, y: number, snow: boolean, flat = false) {
  beam(c, x - 9, y - 5, 18, 5, STONE);
  beam(c, x - 7, y - 9, 14, 5, STONE);
  post(c, x - 4, y - 25, 8, 17, STONE);
  beam(c, x - 8, y - 30, 16, 6, STONE);
  B(c, x - 6, y - 40, 12, 11, STONE[0]);
  R(c, x - 3, y - 37, 6, 6, "#ffe08a");
  R(c, x - 1, y - 37, 1, 6, STONE[2]);
  poly(c, [x - 13, y - 39, x - 7, y - 47, x + 7, y - 47, x + 13, y - 39], INK);
  poly(c, [x - 11, y - 40, x - 6, y - 46, x + 6, y - 46, x + 11, y - 40], snow ? WHITE : STONE[0]);
  R(c, x - 10, y - 41, 20, 1, snow ? "#cbd8ea" : STONE[2]);
  if (flat) return;
  disc(c, x, y - 49, 3, INK);
  disc(c, x, y - 49, 2, snow ? WHITE : STONE[1]);
}
/** しめなわ（ひもの まん中が たれる。白い 紙の かざりつき） */
function rope(c: C2, x0: number, x1: number, y: number, sag: number, n: number, fat = 4) {
  const yy = (x: number) => y + Math.round(sag * (1 - ((x - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 2));
  for (let k = 0; k < n; k++) {
    const x = Math.round(x0 + ((k + 0.5) * (x1 - x0)) / n);
    for (const [dx, dy] of [[0, 0], [2, 4], [-1, 8]]) {
      B(c, x - 3 + dx, yy(x) + fat - 1 + dy, 6, 6, WHITE);
      R(c, x - 2 + dx, yy(x) + fat + 3 + dy, 4, 1, LIGHT);
    }
  }
  for (let x = x0; x <= x1; x++) R(c, x, yy(x) - 1, 1, fat + 2, INK);
  for (let x = x0; x <= x1; x++) {
    R(c, x, yy(x), 1, fat, "#ecd9a2");
    R(c, x, yy(x) + ((x * 2) % (fat + 2)), 1, 1, "#b89650");
  }
}
/** かわらの 屋根（half(k) は 上から 0〜1 の ところの 半分の はば） */
function roof(c: C2, x: number, top: number, h: number, half: (k: number) => number, snow: boolean) {
  for (let j = -1; j <= h; j++) R(c, x - half(clamp01(j / h)) - 1, top + j, half(clamp01(j / h)) * 2 + 2, 1, INK);
  for (let j = 0; j < h; j++) {
    const w = half(j / h);
    R(c, x - w, top + j, w * 2, 1, j >= h - 2 ? TILE[2] : TILE[0]);
    for (let k = -12; k <= 12; k++) R(c, x + (k / 12) * (w - 1), top + j, 1, 1, k % 2 ? TILE[2] : TILE[1]);
  }
  R(c, x - half(1), top + h - 3, half(1) * 2, 1, TILE[1]);
  if (!snow) return;
  for (let j = 0; j < h * 0.62; j++) R(c, x - half(j / h), top + j, half(j / h) * 2, 1, WHITE);
  for (let i = -half(0.6); i < half(0.6); i += 5) R(c, x + i, top + h * 0.6, 4, 1 + Math.round(hash(Math.round(i), 7) * 3), WHITE);
}

/** とりい（まえの 柱は しろの まえに 出るので、べつの 絵） */
function torii(c: C2, s: Season) {
  const { x, y, half } = TORII;
  for (const k of [-1, 1]) {
    const px = x + k * (half + 4) - 5;
    post(c, px, 26, 10, y - 26, RED);
    B(c, px - 1, y - 11, 12, 11, "#343a56");
    R(c, px, y - 10, 10, 1, "#565e82");
  }
  B(c, x - 6, 26, 12, 17, RED[0]);
  beam(c, x - half - 18, 40, (half + 18) * 2, 9, RED);
  for (const k of [-1, 1]) B(c, x + k * (half + 11) - 3, 38, 6, 5, RED[2]);
  // 上の 横木（はしが そりあがる）
  const up = (d: number) => Math.round((Math.abs(d) / 58) ** 2.2 * 6);
  for (let d = -59; d <= 59; d++) {
    const t = 17 - up(d);
    const cap = Math.abs(d) > 54;
    R(c, x + d, t - 1, 1, cap ? 6 : 14, INK);
    if (Math.abs(d) > 58) continue;
    R(c, x + d, t, 1, 4, s === "winter" ? WHITE : "#3b4262");
    R(c, x + d, t + (s === "winter" ? 3 : 0), 1, 1, s === "winter" ? "#cbd8ea" : "#6a7399");
    if (Math.abs(d) > 53) continue;
    R(c, x + d, t + 5, 1, 7, RED[0]);
    R(c, x + d, t + 5, 1, 1, RED[1]);
    R(c, x + d, t + 10, 1, 2, RED[2]);
  }
  // まん中の 白い 紙（なにも 書いて いない）
  B(c, x - 7, 26, 14, 16, "#d9a52f");
  B(c, x - 5, 28, 10, 12, WHITE, "#a97418");
  R(c, x + 2, 36, 2, 3, LIGHT);
  rope(c, x - half + 1, x + half - 1, 53, 6, 4);
  if (s === "winter") R(c, x - half - 17, 40, (half + 17) * 2, 2, WHITE);
  if (s !== "newyear") return;
  rows(c, KADOMATSU, x - half - 29, y - 22);
  rows(c, KADOMATSU, x + half + 12, y - 22, WHITE, true);
}

/** てみずしゃ */
function pavilion(c: C2, m: Mood) {
  const x = BASIN;
  const y = 92;
  for (const k of [-1, 1]) R(c, x + k * 30 - 2, 44, 4, 42, WOOD[2]);
  R(c, x - 46, 44, 92, 3, WOOD[2]);
  // 竹の つつと 水
  B(c, x + 9, 56, 22, 5, "#7fb35c");
  R(c, x + 16, 57, 1, 3, "#4d7d3a");
  R(c, x + 10, 60, 2, 10, "#8fd6f2");
  // 石の 水ばち
  beam(c, x - 27, 74, 54, 18, STONE);
  for (let k = 0; k < 14; k++) R(c, x - 24 + hash(k, 3) * 48, 78 + hash(k, 5) * 11, 2, 1, k % 2 ? STONE[1] : STONE[2]);
  B(c, x - 31, 68, 62, 8, STONE[1]);
  R(c, x - 28, 70, 56, 4, "#7cc9ee");
  R(c, x - 28, 70, 56, 1, "#4fa3d4");
  for (const k of [-20, -4, 14]) {
    B(c, x + k - 9, 65, 6, 6, WOOD[1]);
    R(c, x + k - 3, 67, 16, 2, INK);
    R(c, x + k - 3, 67, 15, 1, WOOD[0]);
  }
  for (const k of [-1, 1]) post(c, x + k * 42 - 3, 42, 7, y - 42, WOOD);
  beam(c, x - 48, 42, 96, 6, WOOD);
  roof(c, x, 24, 19, (k) => 36 + 20 * k ** 1.5, m.snow);
  beam(c, x - 39, 20, 78, 6, TILE);
}

/** 拝殿（とじた 障子。中は 見えない） */
function hall(c: C2, s: Season, m: Mood) {
  const x = HALL;
  beam(c, x - 84, 86, 168, 8, STONE);
  // かべ
  B(c, x - 72, 34, 144, 48, "#f3e8d0");
  for (const k of [-1, 1]) {
    const l = x + k * 49 - 16;
    B(c, l, 60, 32, 21, WOOD[0]);
    for (let i = 5; i < 32; i += 6) R(c, l + i, 61, 1, 19, WOOD[2]);
    B(c, l + 3, 43, 26, 15, "#fff7e2", WOOD[2]);
    for (const i of [6, 12, 18]) R(c, l + 4 + i, 44, 1, 13, WOOD[0]);
    R(c, l + 4, 50, 24, 1, WOOD[0]);
  }
  // まん中の 障子 4 まい（あさの 光）
  B(c, x - 27, 41, 54, 41, WOOD[2]);
  for (let k = 0; k < 4; k++) {
    const l = x - 26 + k * 13;
    R(c, l + 1, 43, 11, 28, "#fffaf0");
    for (const i of [5, 9]) R(c, l + (i === 5 ? 4 : 8), 43, 1, 28, "#dcc08f");
    for (const j of [50, 57, 64]) R(c, l + 1, j, 11, 1, "#dcc08f");
    R(c, l + 1, 72, 11, 8, WOOD[0]);
  }
  for (const k of [-68, -31, 31, 68]) post(c, x + k - 4, 34, 8, 48, WOOD);
  // ゆかと 石の だん
  beam(c, x - 78, 80, 156, 7, WOOD);
  beam(c, x - 32, 86, 64, 5, STONE);
  beam(c, x - 38, 90, 76, 5, STONE);
  beam(c, x - 76, 32, 152, 6, WOOD);
  for (let k = -5; k <= 5; k++) B(c, x + k * 14 - 3, 29, 6, 4, WOOD[1]);
  roof(c, x, 4, 26, (k) => 54 + 42 * k ** 1.7, m.snow);
  beam(c, x - 58, 0, 116, 6, TILE);
  for (const k of [-1, 1]) disc(c, x + k * 55, 3, 2, "#f7d03a");
  // まん中の 三角の 屋根
  poly(c, [x - 34, 31, x - 14, 17, x, 7, x + 14, 17, x + 34, 31], INK);
  poly(c, [x - 30, 30, x - 13, 18, x, 9, x + 13, 18, x + 30, 30], m.snow ? WHITE : TILE[1]);
  poly(c, [x - 21, 31, x - 9, 21, x, 14, x + 9, 21, x + 21, 31], INK);
  poly(c, [x - 18, 30, x - 8, 22, x, 16, x + 8, 22, x + 18, 30], "#f3e8d0");
  R(c, x - 1, 16, 2, 14, WOOD[0]);
  disc(c, x, 24, 3, "#f7d03a");
  // ちょうちん
  for (const k of [-1, 1]) {
    const l = x + k * 49;
    R(c, l, 36, 1, 4, INK);
    disc(c, l, 46, 6, INK, 8);
    disc(c, l, 46, 5, "#fff3cf", 7);
    R(c, l - 4, 45, 9, 3, HEX[k < 0 ? 0 : 5]);
    for (const j of [40, 52]) R(c, l - 3, j, 7, 1, "#d9bd84");
  }
  rope(c, x - 30, x + 30, 38, 4, 4, 5);
  if (s === "newyear") for (const k of [-1, 1]) rows(c, KADOMATSU, x + k * 62 - 8, 73, WHITE, k > 0);
}
/** さいせんばこ */
function chest(c: C2) {
  const { l, r, top, y } = CHEST;
  poly(c, [l + 3, top - 4, r - 3, top - 4, r + 3, top + 4, l - 3, top + 4], INK);
  poly(c, [l + 4, top - 3, r - 4, top - 3, r + 1, top + 3, l - 1, top + 3], "#5a3f22");
  for (let k = 0; k <= 8; k++) line(c, l + 5 + (k * (r - l - 10)) / 8, top - 3, l + 1 + (k * (r - l - 2)) / 8, top + 2, 2, WOOD[1]);
  beam(c, l - 3, top + 3, r - l + 6, y - top - 2, WOOD);
  for (let k = 1; k < 6; k++) R(c, l - 2 + (k * (r - l + 4)) / 6, top + 5, 1, y - top - 5, WOOD[2]);
  disc(c, (l + r) / 2, top + 9, 4, WOOD[2]);
  disc(c, (l + r) / 2, top + 9, 3, "#f7d03a");
}

/** えまを かける 台 */
function rack(c: C2, m: Mood) {
  const { x, y, dy } = RACK;
  B(c, x - 63, y - 6, 126, 56, "#f1e4c8", WOOD[2]);
  for (let k = 0; k < 6; k++) R(c, x - 62, y + 3 + k * 9, 124, 1, "#e6d5b2");
  for (let k = 0; k < 3; k++) {
    beam(c, x - 65, y - 2 + k * dy, 130, 4, WOOD);
    for (let i = 0; i < 8; i++) R(c, x + (i - 3.5) * RACK.dx, y + 1 + k * dy, 1, 3, INK);
  }
  for (const k of [-1, 1]) post(c, x + k * 66 - 3, y - 12, 7, 92 - y + 12, WOOD);
  roof(c, x, 16, 11, (k) => 62 + 14 * k ** 1.3, m.snow);
  beam(c, x - 65, 12, 130, 6, TILE);
}

/** きせつの 広場（てみずしゃと 拝殿の あいだ） */
function plaza(c: C2, s: Season) {
  if (s === "summer") {
    // ふうりんの 台
    for (const x of [392, 540]) post(c, x - 3, 36, 7, 56, WOOD);
    beam(c, 384, 38, 164, 6, WOOD);
    beam(c, 390, 48, 152, 4, WOOD);
  } else if (s === "spring" || s === "autumn") {
    // 赤い かさと えんだい
    line(c, 470, 30, 470, 91, 4, INK);
    line(c, 470, 30, 470, 90, 2, WOOD[2]);
    poly(c, [432, 47, 446, 31, 470, 24, 494, 31, 508, 47], INK);
    poly(c, [435, 45, 448, 32, 470, 26, 492, 32, 505, 45], RED[0]);
    for (const k of [-1, 1]) poly(c, [470 + k * 6, 45, 470, 26, 470 + k * 20, 45], k < 0 ? RED[1] : RED[2]);
    R(c, 435, 44, 70, 2, WHITE);
    beam(c, 444, 76, 56, 6, RED);
    R(c, 446, 82, 52, 3, RED[2]);
    for (const x of [448, 492]) B(c, x, 81, 5, 12, WOOD[2]);
  }
}

/* ───── 地面・道 ───── */

function pave(c: C2, x0: number, y0: number, x1: number, y1: number, wide: number, seed: number, [a, b, d]: Three, down = false) {
  R(c, x0, y0, x1 - x0, y1 - y0, d);
  const [from, to] = down ? [y0, y1] : [x0, x1];
  for (let p = from - Math.round(hash(seed, 9) * wide), k = 0; p < to; k++) {
    const w = wide + Math.round(hash(k, seed) * 7);
    const [p0, p1] = [Math.max(from, p), Math.min(to, p + w - 1)];
    const f = hash(k + 31, seed) > 0.7 ? b : a;
    if (p1 > p0) {
      const [x, y, len] = down ? [x0, p0, x1 - x0 - 1] : [p0, y0, p1 - p0];
      R(c, x, y, len, down ? p1 - p0 : y1 - y0 - 1, f);
      R(c, x, y, len, 1, b);
    }
    p += w;
  }
}
const [SIDE, MID]: readonly Three[] = [["#d2d6df", "#dfe3ea", "#b3b9c8"], ["#eef1f6", "#fbfcfe", "#c6ccd9"]];
/** 絵の 左の はし・よこの 長さ */
export const [LEFT, LONG] = [-40, 1060];

export type Baked = { sky: HTMLCanvasElement | null; key: string; far: HTMLCanvasElement; woods: HTMLCanvasElement; main: HTMLCanvasElement; gate: HTMLCanvasElement; carts: HTMLCanvasElement[] };
/** うごかない 絵を ぜんぶ 作る */
export function bakeWorld(s: Season): Baked {
  const m = MOOD[s];
  const main = sheet(LONG, VH, (c) => {
    c.translate(-LEFT, 0);
    const end = LEFT + LONG;
    R(c, LEFT, 84, LONG, VH - 84, m.ground[0]);
    for (let k = 0; k < 1500; k++) R(c, LEFT + hash(k, 1) * LONG, 85 + hash(k, 2) * 49, 1 + Math.round(hash(k, 3)), 1, m.ground[k % 3 ? 2 : 1]);
    // 石の さく と 草
    for (const y of [79, 84]) R(c, LEFT, y, LONG, 2, STONE[2]);
    for (let x = LEFT; x < end; x += 9) {
      R(c, x, 75, 6, 13, "#8c95ab");
      R(c, x, 75, 5, 12, m.snow ? "#dfe6f0" : STONE[0]);
      R(c, x, 75, 5, m.snow ? 2 : 1, m.snow ? WHITE : STONE[1]);
    }
    const tuft = m.snow ? SNOWY : s === "autumn" ? (["#c9a24e", "#e3c479", "#a07b34"] as Three) : (["#7dbb77", "#a5d795", "#579a63"] as Three);
    for (let k = 0; k < 210; k++) {
      const [x, y] = [LEFT + hash(k, 21) * LONG, k % 3 ? 88 + hash(k, 22) * 3 : 127 + hash(k, 23) * 7];
      R(c, x, y, 5, 2, tuft[0]);
      R(c, x + 1, y - 2, 1, 2, tuft[1]);
      R(c, x + 3, y - 1, 1, 1, tuft[2]);
    }
    if (m.bit.length && !m.snow) for (let k = 0; k < 420; k++) R(c, LEFT + hash(k, 41) * LONG, 86 + hash(k, 42) * 48, 2, 1 + (k % 2), m.bit[k % m.bit.length]);
    // 参道：とりいの 下から 上へ、まがって 右へ。まんなかの 石は 明るい
    const { x, half } = TORII;
    const l = x - half;
    R(c, l - 1, 93, end - l + 1, 33, "#939bb0");
    pave(c, l, 94, end, 100, 24, 1, SIDE);
    pave(c, l, 100, end, STRIP.top, 21, 2, SIDE);
    pave(c, l, STRIP.top, end, STRIP.bottom + 1, 17, 3, MID);
    pave(c, x + half, STRIP.bottom + 1, end, 119, 22, 4, SIDE);
    pave(c, x + half, 119, end, 125, 25, 5, SIDE);
    R(c, l - 1, 114, half * 2 + 2, 20, "#939bb0");
    for (let k = 0; k < 4; k++) pave(c, l + [0, 12, 33, 45][k], 114, l + [12, 24, 45, 56][k], VH, 15, 6 + k, SIDE, true);
    pave(c, l + 24, STRIP.top, l + 33, VH, 14, 11, MID, true);
    pave(c, HALL - 78, 88, HALL + 78, 94, 20, 12, SIDE);
    if (m.snow) for (let k = 0; k < 90; k++) R(c, l + hash(k, 51) * (end - l), k % 2 ? 93 : 123, 6 + hash(k, 52) * 9, 2 + (k % 2), WHITE);
    // 木（きせつの 色）
    const pick = (k: number) => m.leaf[k % m.leaf.length];
    TREES.forEach(([tx, size], k) => {
      if (s === "newyear" || (s === "winter" && k % 2)) fir(c, tx, 92, size + 4, PINE, m.snow);
      else tree(c, tx, 92, size + 8, pick(k));
    });
    pavilion(c, m);
    hall(c, s, m);
    chest(c);
    rack(c, m);
    plaza(c, s);
    toro(c, 184, 93, m.snow, true);
    toro(c, 350, 93, m.snow);
    toro(c, 584, 93, m.snow);
    toro(c, 770, 93, m.snow);
  });
  return {
    sky: null,
    key: "",
    main,
    gate: sheet(150, VH, (c) => (c.translate(75 - TORII.x, 0), torii(c, s))),
    far: sheet(420, 60, (c) => {
      for (const [k, f] of m.hill.entries())
        for (let x = 0; x < 420; x++) {
          const low = 1 - 0.62 * Math.exp(-(((x - 88) / 30) ** 2));
          const h = low * (k ? 13 + 6 * Math.sin(x / 29 + 1) + 3 * Math.sin(x / 11) : 25 + 9 * Math.sin(x / 47) + 4 * Math.sin(x / 17 + 2));
          R(c, x, 60 - h, 1, h, f);
          if (m.snow || (s === "newyear" && !k)) R(c, x, 60 - h, 1, Math.max(0, h - (k ? 18 : 29)) + (m.snow ? 2 : 0), WHITE);
        }
    }),
    woods: sheet(700, 60, (c) => {
      // とりいの むこうは 空が 見える ように、ひくく
      for (let k = 0; k < 74; k++) {
        const x = k * 10 - 4;
        const low = x < 150;
        const r = low ? 4 + hash(k, 61) * 3 : 10 + hash(k, 61) * 6;
        const y = low ? 58 : 34 + hash(k, 62) * 12;
        leaves(c, [[x, y, r], [x + 4, y + r, r]], m.wood[hash(k, 63) > 0.62 ? 0 : 1], null);
        if (!low) R(c, x - 6, y + r, 20, 60 - y - r, m.wood[1][2]);
      }
    }),
    carts: s === "newyear" ? STALLS.map((_, i) => sheet(56, 66, (c) => cart(c, i))) : [],
  };
}
/** おみせの 台と 屋根（中の 子の まえに 出る。56 × 66、足もとは 66） */
function cart(c: C2, i: number) {
  const col = HEX[STALLS[i].c];
  for (const x of [2, 49]) post(c, x, 24, 5, 42, WOOD);
  // 台
  B(c, 1, 44, 54, 21, WHITE);
  for (let k = 0; k < 6; k++) R(c, 2 + k * 9, 48, k === 5 ? 7 : 5, 16, col);
  beam(c, 0, 42, 56, 6, WOOD);
  // 品もの（まん中は なかの 子の かお）
  const sides = [7, 14, 41, 48];
  if (i === 0)
    for (const x of [6, 13, 20, 34, 41, 48]) {
      disc(c, x + 1, 39, 3, INK);
      disc(c, x + 1, 39, 2, "#d98f3f");
      R(c, x, 37, 2, 1, x % 2 ? "#5a3f22" : "#5fbe85");
    }
  else if (i === 1)
    for (const [k, f] of ["#f9c3d9", "#bfe6f7"].entries()) {
      R(c, 11 + k * 33, 34, 2, 9, WOOD[2]);
      disc(c, 11 + k * 33, 32, 7, INK, 6);
      disc(c, 11 + k * 33, 32, 6, f, 5);
      disc(c, 9 + k * 33, 30, 2, WHITE);
    }
  else
    for (const x of sides) {
      R(c, x, 26, 1, 17, WOOD[2]);
      for (const [j, f] of ["#f4a6bf", "#ffffff", "#8fcf8f"].entries()) {
        disc(c, x, 28 + j * 5, 3, INK);
        disc(c, x, 28 + j * 5, 2, f);
      }
    }
  // のき（しましま）と 看板（字は あとから）
  for (let k = 0; k < 8; k++) {
    const f = k % 2 ? WHITE : col;
    B(c, k * 7, 14, 8, 9, f);
    disc(c, k * 7 + 3, 22, 3, INK);
    disc(c, k * 7 + 3, 21, 3, f);
  }
  R(c, 0, 14, 57, 1, INK);
  B(c, 4, 1, 48, 14, WHITE);
}

/* ───── うごく もの ───── */

/** 紙の 子（お正月は みんな、ほかの きせつは 3 人）。back は うしろ向き */
export const KIDS: readonly { x: number; y: number; c: number; s: 1 | -1; back?: boolean; all?: boolean }[] = [
  { x: 157, y: 122, c: 3, s: -1, all: true },
  { x: 17, y: 120, c: 7, s: 1 },
  { x: 212, y: 121, c: 5, s: 1 },
  { x: 366, y: 122, c: 0, s: 1 },
  { x: 424, y: 119, c: 4, s: 1, back: true },
  { x: 486, y: 120, c: 2, s: 1, back: true, all: true },
  { x: 503, y: 121, c: 6, s: -1 },
  { x: 562, y: 120, c: 1, s: -1 },
  { x: 588, y: 122, c: 7, s: 1 },
  { x: 746, y: 121, c: 3, s: -1, all: true },
  { x: 764, y: 122, c: 0, s: -1 },
  { x: 866, y: 121, c: 1, s: 1 },
  { x: 928, y: 122, c: 4, s: -1 },
];
/** すずめの とまる ところ・ふうりん（夏）・ゆきだるま（冬）・ねこ */
export const PERCH = [[121, 16], [352, 41]] as const;
/** 木（[よこ, 高さ]） */
export const TREES = [[-14, 62], [24, 46], [216, 60], [366, 58], [572, 62], [792, 56], [982, 66]] as const;
export const chimeAt = (k: number) => 400 + k * 19;
export const MAN = [470, 92] as const;
export const CATAT = [184, 46] as const;

export type Part = { x: number; y: number; vx: number; vy: number; g: number; t: number; d: number; c: string; s: number; k?: "sway" | "star" };
export type View = {
  w: World;
  s: Season;
  W: number;
  H: number;
  /** 絵の 左の はし（道の ドット） */
  left: number;
  /** あけがた 0 → あさ 1 */
  day: number;
  /** 絵の 時計（秒） */
  t: number;
  /** かかって いる えま（ふるい じゅん） */
  hung: readonly number[];
  /** さわった 時刻（"kid3" など） */
  poke: Readonly<Record<string, number>>;
  man: number;
  parts: readonly Part[];
  /** てみず：指で もって いる ひしゃく（まん中の 下から） */
  drag: readonly [number, number] | null;
};
const since = (v: View, k: string) => v.t - (v.poke[k] ?? -99);
/** ぴょん（a 秒めの 高さ） */
export const hop = (a: number, h: number, d: number) => (a < 0 || a > d ? 0 : 4 * h * (a / d) * (1 - a / d));
const shadow = (c: C2, x: number, y: number, w: number) => {
  c.globalAlpha = 0.16;
  R(c, x - w, y - 1, w * 2 + 1, 3, INK);
  R(c, x - w - 2, y, w * 2 + 5, 1, INK);
  c.globalAlpha = 1;
};

function sky(c: C2, bk: Baked, v: View) {
  const { W, H, s, t, w } = v;
  const oy = H - VH;
  const still = w.calm;
  const key = `${W}:${H}:${Math.round(v.day * 30)}`;
  if (bk.key !== key) {
    bk.key = key;
    bk.sky = sheet(W, H, (b) => {
      const f = SKY[s][0].map((x, i) => mixHex(x, SKY[s][1][i], v.day));
      const h = (oy + 90) / 7;
      f.forEach((x, i) => {
        R(b, 0, Math.round(i * h), W, H, x);
        if (i) for (let k = 0; k < W; k += 2) R(b, k, Math.round(i * h) - 1, 1, 1, x);
      });
    });
  }
  if (bk.sky) c.drawImage(bk.sky, 0, 0);
  // おひさま（とりいの むこうから のぼる）
  const [x, y] = [lerp(W * 0.5, W * 0.17, smooth(v.day)), oy + lerp(66, 27, smooth(v.day))];
  const r = s === "newyear" ? 13 : 10;
  if (v.day > 0.9 || s === "newyear")
    for (let k = 0; k < 8; k++) {
      const a = (still ? 0 : t * 0.05) + (k / 8) * Math.PI * 2;
      const n = 190;
      c.globalAlpha = 0.13 + 0.1 * clamp01((v.day - 0.9) * 10);
      poly(c, [x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a - 0.17) * n, y + Math.sin(a - 0.17) * n, x + Math.cos(a + 0.17) * n, y + Math.sin(a + 0.17) * n], "#fff6cf");
    }
  c.globalAlpha = 0.35;
  disc(c, x, y, r + 4, "#fff1b8");
  c.globalAlpha = 1;
  disc(c, x, y, r, s === "newyear" ? mixHex("#ff7a45", "#ffd766", v.day) : mixHex("#ffc46b", "#fff0a8", v.day));
  disc(c, x - r * 0.25, y - r * 0.3, r * 0.45, mixHex("#ffb27a", "#fff8d8", v.day));
  // 雲
  for (let k = 0; k < 4; k++) {
    const cx = ((((k * 83 + 20 + (still ? 0 : t * 1.4) - v.left * 0.08) % (W + 60)) + W + 60) % (W + 60)) - 30;
    const cy = oy + 12 + ((k * 17) % 31);
    for (const [dx, dy, a] of [[-8, 2, 4], [0, 0, 6], [8, 2, 4]]) disc(c, cx + dx, cy + dy, a, WHITE, a * 0.7);
    R(c, cx - 13, cy + 3, 27, 2, WHITE);
  }
}

/** すずと つな（a は かたむき。下ほど おくれて ゆれる） */
function bell(c: C2, { a, v }: World["rope"]) {
  const x = HALL + a * 5;
  R(c, x - 1, 32, 2, 5, INK);
  disc(c, x, 41, 7, INK);
  disc(c, x, 41, 6, "#f7d03a");
  disc(c, x + 1, 43, 4, "#e2ad2c", 3);
  disc(c, x - 2, 38, 2, "#fff2ac");
  R(c, x - 5, 43, 11, 1, INK);
  disc(c, x, 45, 1, INK);
  let [px, py] = [x, ROPE.y + 1];
  const pts: number[][] = [];
  for (let k = 0; k <= ROPE.len; k++) {
    const q = a * (0.7 + (0.5 * k) / ROPE.len) - v * 0.035 * Math.sin((k / ROPE.len) * Math.PI);
    pts.push([px, py]);
    px += Math.sin(q);
    py += Math.cos(q);
  }
  for (const [qx, qy] of pts) R(c, qx - 3, qy - 1, 7, 3, INK);
  pts.forEach(([qx, qy], k) => {
    for (let i = 0; i < 5; i++) {
      const n = Math.floor((k + i) / 3);
      R(c, qx - 2 + i, qy, 1, 1, n % 2 ? WHITE : HEX[(n / 2) % 8]);
    }
  });
  B(c, px - 5, py - 1, 11, 5, "#f7d03a");
  for (let k = 0; k < 5; k++) R(c, px - 4 + k * 2, py + 3, 1, 5, k % 2 ? HEX[0] : INK);
}
/** つなの はし */
const ropeEnd = ({ a }: World["rope"]) => [HALL + a * 5 + Math.sin(a) * ROPE.len, ROPE.y + 1 + Math.cos(a) * ROPE.len] as const;

function chimes(c: C2, v: View) {
  for (let k = 0; k < 8; k++) {
    const a = since(v, `chime${k}`);
    const x = chimeAt(k);
    const q = (a < 2.5 ? Math.sin(a * 9) * 3.4 * (1 - a / 2.5) : 0) + (v.w.calm ? 0 : Math.sin(v.t * 1.1 + k) * 0.7);
    R(c, x, 52, 1, 3, INK);
    disc(c, x, 58, 5, INK);
    disc(c, x, 58, 4, HEX[k]);
    R(c, x - 4, 61, 9, 2, INK);
    R(c, x - 3, 61, 7, 1, mixHex(HEX[k], WHITE, 0.6));
    R(c, x - 2, 55, 2, 2, WHITE);
    line(c, x, 63, x + q, 68, 1, INK);
    B(c, x + q - 2, 68, 5, 10, WHITE);
    R(c, x + q, 70, 1, 5, HEX[k]);
  }
}
function snowman(c: C2, v: View) {
  const y = MAN[1] - hop(since(v, "man"), 9, 0.45);
  const x = MAN[0];
  shadow(c, x, MAN[1], 11);
  disc(c, x, y - 11, 12, INK, 11);
  disc(c, x, y - 11, 11, WHITE, 10);
  disc(c, x, y - 27, 10, INK, 9);
  disc(c, x, y - 27, 9, WHITE, 8);
  R(c, x - 7, y - 5, 14, 2, LIGHT);
  for (const k of [-3, 3]) R(c, x + k - 1, y - 28, 2, 3, INK);
  poly(c, [x, y - 26, x + 8, y - 24, x, y - 22], "#f39a2b");
  B(c, x - 9, y - 21, 19, 5, HEX[v.man]);
  B(c, x + 3, y - 18, 5, 9, HEX[v.man]);
  B(c, x - 6, y - 41, 13, 7, HEX[(v.man + 4) % 8]);
  for (const k of [9, 13]) R(c, x - 1, y - k, 2, 2, INK);
}

/** 紙の 子 1 人（しろが 近くを とおると 手を ふる） */
function child(c: C2, v: View, i: number) {
  const k = KIDS[i];
  const a = since(v, `kid${i}`);
  const end = v.w.scene === "end";
  const glad = a < 1.3 || end;
  const see = glad || (Math.abs(v.w.x - k.x) < 30 && v.w.scene === "walk");
  const jump = v.w.calm ? 0 : hop(a, 9, 0.42) + (end ? hop((v.t + i * 0.23) % 0.9, 7, 0.45) : 0);
  const wave = see ? (v.w.calm ? 0 : Math.sin(v.t * 14 + i) * 2) : 0;
  shadow(c, k.x, k.y, 6);
  const o: Look = { band: HEX[k.c], air: jump > 1, eye: glad ? "glad" : (v.t * 0.9 + i * 0.7) % 4 < 0.12 ? "shut" : "open", mouth: glad ? "wide" : "smile", flap: v.w.calm ? 0 : Math.sin(v.t * 1.5 + i) * 0.7, back: k.back && !glad };
  if (see) Object.assign(o, { near: [10 + wave, -20], ...(glad && { far: [-10 - wave, -20] }) });
  kid(c, k.x, k.y - jump, o, k.s);
}
function stall(c: C2, bk: Baked, v: View, i: number) {
  const a = since(v, `cart${i}`);
  const up = v.w.calm ? 0 : hop(a, 3, 0.25);
  const { x, kid: col } = STALLS[i];
  const hot = a < 1.6;
  const near = hot || (v.w.scene === "walk" && Math.abs(v.w.x - x - 28) < 40);
  const wave = near && !v.w.calm ? Math.sin(v.t * 13) * 2 : 0;
  kid(c, x + 28, 74 - hop(a, 4, 0.35), { band: HEX[col], eye: hot ? "glad" : (v.t + i) % 3.6 < 0.12 ? "shut" : "open", mouth: near ? "wide" : "smile", ...(near && { near: [9 + wave, -16] }) }, i === 1 ? -1 : 1);
  c.drawImage(bk.carts[i], x, 26 - up);
  if (i === 0 && !v.w.calm)
    // ゆげ
    for (let k = 0; k < 3; k++) {
      const p = (v.t * 0.5 + k / 3) % 1;
      c.globalAlpha = 0.7 * (1 - p);
      R(c, x + 12 + k * 14 + Math.sin(p * 7 + k) * 2, 62 - p * 14, 2, 2, WHITE);
      c.globalAlpha = 1;
    }
}
/** すずめ：とまって いる → とんで いく */
function bird(c: C2, v: View, i: number) {
  const a = since(v, `bird${i}`);
  const [x, y] = PERCH[i];
  if (a > 3) return rows(c, BIRD[!v.w.calm && (v.t * 0.7 + i) % 3 < 0.5 ? 1 : 0], x - 4, y - 6);
  if (a > 1.4) return;
  rows(c, BIRD[a < 0.12 ? 0 : 2 + (Math.floor(a * 16) % 2)], x - 4 - a * (30 + a * 50), y - 6 - hop(a, 5, 0.24) - a * a * 34);
}

/* ───── しろ ───── */

const EMAW = EMA[0].length;
export const plaque = (c: C2, x: number, y: number, k: number) => rows(c, EMA, Math.round(x - EMAW / 2), Math.round(y), HEX[k]);
/** まんなかに ぴょん：[よこ, たて, うき] */
export function midAt(w: World): readonly [number, number, number] {
  if (w.mid < 0) return [0, 0, 0];
  const k = w.mid < 0.6 ? smooth(clamp01(w.mid / 0.25)) : 1 - smooth(clamp01((w.mid - 0.85) / 0.25));
  const up = hop(w.mid, 8, 0.25) + hop(w.mid - 0.85, 8, 0.25);
  return w.y > 103 ? [k * 15, 0, up] : [0, k * 10, up];
}
const REST: readonly [number, number] = [12.5, -12];
const to = (a: readonly [number, number], b: readonly [number, number], k: number): [number, number] => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
function shiro(c: C2, v: View) {
  const { w, t } = v;
  const [mx, my, up] = midAt(w);
  const [x, y] = [w.x + mx, w.y + my];
  const calm = w.calm;
  const o: Look = { eye: t % 3.7 < 0.13 ? "shut" : "open", flap: calm ? 0 : Math.sin(t * 1.4) * 0.6 };
  let lift = up;
  /** まえで そろえた 手（k は ひらき） */
  const palms = (k: number) => Object.assign(o, { far: [11 + k * 1.5, -19 - k * 4.5], near: [13 + k * 3, -18 + k * 3.5] } satisfies Look);
  const bow = (p: number, deep: number, hold = 0.45) => {
    const k = p < 0.26 ? smooth(p / 0.26) : 1 - smooth(clamp01((p - 0.26 - hold) / (0.74 - hold)));
    Object.assign(o, { lean: k * deep, far: to([-REST[0], REST[1]], [1, -8], k), near: to(REST, [7, -7], k), eye: k > 0.3 ? "shut" : o.eye });
  };
  const p = (k: Parameters<typeof phaseOf>[1]) => phaseOf(w, k);
  const s = w.scene;
  const card = w.color;
  let ema: readonly [number, number] | null = null;
  if (w.mid >= 0) Object.assign(o, { eye: "wow", mouth: "o", air: up > 1 } satisfies Look);
  else if (s === "walk" && w.stay <= 0) o.gait = w.gone;
  if (p("bow") >= 0) bow(p("bow"), w.pray === 5 ? 1.12 : 1);
  else if (p("clap") >= 0) {
    const k = p("clap");
    palms(k < 0.24 ? Math.sin((k / 0.24) * Math.PI) : k > 0.6 ? 0.25 : 0);
  } else if (p("puff") >= 0) {
    // パン！と してから「あれれ？」
    const k = p("puff");
    palms(k < 0.1 ? 1 : 0);
    if (k > 0.2) Object.assign(o, { eye: "wow", mouth: "o", far: [-14, -22], near: [15, -22] } satisfies Look);
  } else if (p("bonk") >= 0) {
    // おじぎの いきおいが つきすぎて、ごつん
    const k = p("bonk");
    if (k < 0.3) bow(k * 1.4, 1.1, 0.1);
    else Object.assign(o, { lean: 0, eye: k < 0.8 ? "shut" : "open", mouth: "flat", near: k < 0.8 ? [9, -28] : REST, tall: 1 - 0.1 * Math.max(0, Math.sin((k - 0.3) * 12)) } satisfies Look);
  } else if (p("hush") >= 0 || s === "wish") {
    palms(0);
    Object.assign(o, { eye: "shut", mouth: "smile" } satisfies Look);
    const k = p("wish");
    if (k >= 0) {
      Object.assign(o, { eye: "glad", mouth: "wide", far: to([11, -19], [-9, -36], smooth(k * 3)), near: to([13, -18], [11, -36], smooth(k * 3)) } satisfies Look);
      lift = calm ? 0 : hop((k * 1.9) % 0.6, 5, 0.4);
      ema = [0, -47];
    }
  } else if (s === "coin") {
    const k = p("toss");
    if (w.coin) Object.assign(o, { near: w.coin.i ? REST : [15, -33], eye: "wow", mouth: w.coin.i && !w.coin.ok ? "o" : "smile" } satisfies Look);
    else if (k >= 0) o.near = to([13, -25], [-6, -30], k);
    else if (p("in") >= 0) {
      Object.assign(o, { eye: "glad", mouth: "wide", blush: true, far: [-13, -29], near: [14, -30] } satisfies Look);
      lift = calm ? 0 : hop((p("in") * 1.3) % 0.5, 8, 0.42);
    } else if (p("pick") >= 0) bow(p("pick"), 0.8, 0.2);
    else o.near = [13, -25];
  } else if (s === "rope") {
    const [rx, ry] = ropeEnd(w.rope);
    const k = p("rung");
    if (k < 0.25) Object.assign(o, { near: [rx - x - 1, ry - y - 1], mouth: Math.abs(w.rope.v) > 1 ? "wide" : "smile" } satisfies Look);
    else Object.assign(o, { eye: "glad", mouth: "wide", blush: true } satisfies Look);
    if (k < 0.25) o.lean = calm ? 0 : Math.max(0, w.rope.a * 0.3);
  } else if (s === "hang" || (s === "walk" && w.to === "hang")) {
    const k = p("hang");
    if (k < 0) {
      Object.assign(o, { near: [10, -13], far: [-1, -13] } satisfies Look);
      ema = [5, -24];
    } else Object.assign(o, { near: [12, -34], eye: "glad", mouth: "wide" } satisfies Look);
    if (p("look") >= 0) Object.assign(o, { eye: "glad", mouth: "wide", near: [13, -30] } satisfies Look);
  } else if (s === "end") {
    const wave = calm ? 0 : Math.sin(t * 12) * 2;
    Object.assign(o, { eye: "glad", mouth: "wide", blush: true, far: [-13 - wave, -30], near: [14 + wave, -30] } satisfies Look);
    lift = calm ? 0 : hop(t % 0.95, 10, 0.5);
  }
  if (lift > 1) o.air = true;
  shadow(c, x, y, 9);
  paper(c, x, y - lift, o);
  if (ema) plaque(c, x + ema[0], y - lift + ema[1], card);
  // あせ・ほし
  const bump = p("bonk");
  if (bump > 0.28 && bump < 0.85) for (let k = 0; k < 3; k++) star(c, x + 12 + Math.cos(t * 7 + k * 2.1) * 11, y - 36 + Math.sin(t * 7 + k * 2.1) * 4, HEX[2]);
  if (p("puff") > 0.2) {
    disc(c, x - 12, y - 33 + p("puff") * 3, 2, INK);
    R(c, x - 13, y - 34 + p("puff") * 3, 2, 3, "#7fd0f5");
  }
}
export function star(c: C2, x: number, y: number, f: string) {
  R(c, x - 2, y, 5, 1, f);
  R(c, x, y - 2, 1, 5, f);
  R(c, x - 1, y - 1, 3, 3, f);
}

/* ───── おさいせんの 矢じるし・おかね ───── */

function coins(c: C2, v: View) {
  const { w, t } = v;
  if (w.scene !== "coin") return;
  if (w.coin) return rows(c, COIN[w.calm ? 0 : Math.floor(t * 14) % 3], w.coin.x - 3, w.coin.y - 3);
  if (w.act?.k === "in") return;
  const [hx, hy] = handOf(w);
  if (w.act) return rows(c, COIN[0], hx - 3 - (w.act.k === "toss" ? 14 * (w.act.t / w.act.d) : 0), hy - 4);
  // ねらう ところ：点の 山なり → はこの 上の 矢じるし
  const x = aimOf(w);
  const ok = goodAim(x, w.tries);
  const f = ok ? "#2f8f57" : INK;
  for (let k = 1; k < 9; k++) {
    const p = k / 9;
    R(c, lerp(hx, x, p) - 1, lerp(hy, CHEST.top - 18, p) - 4 * 20 * p * (1 - p) - 1, 2, 2, ok ? "#ffffff" : "#fff1b8");
  }
  c.globalAlpha = 0.9;
  if (ok) R(c, CHEST.l - 1, CHEST.top - 3, CHEST.r - CHEST.l + 2, 6, "#fff1a0");
  c.globalAlpha = 1;
  const y = CHEST.top - 17 - (w.calm ? 0 : Math.round(Math.abs(Math.sin(t * 6)) * 2));
  poly(c, [x - 7, y + 4, x + 7, y + 4, x, y + 13], INK);
  R(c, x - 3, y - 2, 6, 7, INK);
  poly(c, [x - 5, y + 5, x + 5, y + 5, x, y + 11], ok ? "#7fe0a2" : "#f7d03a");
  R(c, x - 2, y - 1, 4, 7, ok ? "#7fe0a2" : "#f7d03a");
  rows(c, COIN[0], x - 3, y - 10);
  if (ok) for (const k of [-1, 1]) line(c, x + k * 9, y - 7, x + k * 12, y - 9, 1, f);
  rows(c, COIN[0], hx - 3, hy - 4);
}

/* ───── ぜんぶ ───── */

function weather(c: C2, v: View) {
  const { W, H, s, t, w } = v;
  const col = MOOD[s].bit;
  if (!col.length || w.calm) return;
  for (let k = 0; k < 26; k++) {
    const vy = s === "winter" ? 9 + (k % 4) * 3 : 12 + (k % 5) * 3;
    const y = (hash(k, 71) * (H + 10) + t * vy) % (H + 10);
    const x = (((hash(k, 72) * W + Math.sin(t * 0.9 + k * 2) * 7 - t * (s === "winter" ? 3 : 7) - v.left * 0.9) % W) + W) % W;
    const f = col[k % col.length];
    const flat = Math.sin(t * 3 + k) > 0;
    if (s === "winter") {
      R(c, x, y - 5, 1 + (k % 2), 1 + (k % 2), f);
      continue;
    }
    R(c, x, y - 5, flat ? 3 : 1, flat ? 1 : 3, f);
    R(c, x + 1, y - 4, flat ? 2 : 1, flat ? 1 : 2, f);
  }
}
export function bits(c: C2, v: View, wash: boolean) {
  for (const p of v.parts) {
    const a = v.t - p.t;
    const k = a / p.d;
    if (k < 0 || k >= 1) continue;
    const x = p.x + p.vx * a + (p.k === "sway" ? Math.sin(a * 4 + p.x) * 3 : 0);
    const y = p.y + p.vy * a + (p.g * a * a) / 2;
    c.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1;
    if (p.k === "star") star(c, x, y, p.c);
    else if (p.k === "sway") {
      const [thin, flat] = [p.s > 3 ? 2 : 1, Math.sin(a * 9 + p.y) > 0];
      R(c, x, y, flat ? p.s : thin, flat ? thin : p.s, p.c);
    }
    else R(c, x, y, p.s, p.s, p.c);
  }
  c.globalAlpha = 1;
  if (!wash) weather(c, v);
}
/** 道の 絵を 描く（W × H の canvas へ） */
export function paintWorld(c: C2, bk: Baked, v: View) {
  const { w, W, H, left, s } = v;
  const oy = H - VH;
  c.setTransform(1, 0, 0, 1, 0, 0);
  sky(c, bk, v);
  for (const [img, k] of [[bk.far, 0.2], [bk.woods, 0.6]] as const) for (let x = -Math.round(Math.max(0, left + 20) * k) % img.width; x < W; x += img.width) c.drawImage(img, x, oy + 28);
  c.drawImage(bk.main, LEFT - left, oy);
  c.setTransform(1, 0, 0, 1, -left, oy);
  const on = (x: number, r: number) => x + r > left && x - r < left + W;
  if (on(RACK.x, 70)) {
    // いま かけた えまは、しばらく ゆれる
    const a = since(v, "ema");
    v.hung.forEach((k, i) => {
      const [hx, hy] = hookAt(i);
      plaque(c, hx + (i === v.hung.length - 1 && a < 3 && !w.calm ? Math.sin(a * 11) * 2.4 * Math.exp(-a * 1.3) : 0), hy, k);
    });
    const p = phaseOf(w, "hang");
    if (p >= 0) {
      const [hx, hy] = hookAt(Math.min(v.hung.length, RACK.max - 1));
      const k = smooth(clamp01(p * 1.15));
      plaque(c, lerp(w.x + 13, hx, k), lerp(w.y - 44, hy, k) - 26 * k * (1 - k) * 4 * 0.6, w.color);
    }
  }
  if (on(HALL, 40)) bell(c, w.rope);
  if (on(CATAT[0], 14)) {
    const up = since(v, "cat") < 2.6;
    rows(c, CAT[up ? 1 : 0], CATAT[0] - 9, CATAT[1] - 8);
    if (!up && !w.calm) for (let k = 0; k < 2; k++) (R(c, CATAT[0] - 12 - ((v.t * 0.5 + k / 2) % 1) * 5, CATAT[1] - 9 - ((v.t * 0.5 + k / 2) % 1) * 9, 2 - k, 2 - k, WHITE));
  }
  if (s === "summer" && on(466, 90)) chimes(c, v);
  if (s === "winter" && on(MAN[0], 20)) snowman(c, v);
  if (bk.carts.length) STALLS.forEach((k, i) => on(k.x + 28, 36) && stall(c, bk, v, i));
  // おくから じゅんに
  const list: [number, () => void][] = [[w.y + midAt(w)[1], () => shiro(c, v)]];
  KIDS.forEach((k, i) => on(k.x, 20) && (s === "newyear" || k.all) && list.push([k.y, () => child(c, v, i)]));
  if (on(TORII.x, 76)) list.push([TORII.y, () => (c.drawImage(bk.gate, TORII.x - 75, 0), bird(c, v, 0))]);
  if (on(PERCH[1][0], 60)) list.push([90, () => bird(c, v, 1)]);
  for (const [, f] of list.sort((a, b) => a[0] - b[0])) f();
  coins(c, v);
  bits(c, v, false);
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (w.scene !== "end") return;
  // おわり：あさの 光が ななめに さす
  c.globalAlpha = 0.17 * Math.min(1, w.t);
  for (const [k, n] of [[0, 26], [46, 15], [82, 34]]) {
    const x = W * 0.05 + k + (w.calm ? 0 : Math.sin(v.t * 0.4 + k) * 4);
    poly(c, [x, 0, x + n, 0, x + n + H * 0.55, H, x + H * 0.55 - n * 0.4, H], "#fff3b0");
  }
  c.globalAlpha = 1;
}

/* ───── てみず（しろの うしろから） ───── */

/** うしろの 絵（きせつの 木・柱・竹の つつ・石の 水ばち）。まん中が 130 */
export const bakeWash = (s: Season) =>
  sheet(260, VH, (c) => {
    const m = MOOD[s];
    R(c, 0, 0, 260, VH, m.wood[1][0]);
    for (let k = 0; k < 26; k++) leaves(c, [[(k * 47) % 270, 12 + ((k * 19) % 30), 13 + (k % 4) * 2]], m.wood[k % 3 ? 1 : 0], null);
    for (const x of [30, 222]) post(c, x, 8, 9, 50, WOOD);
    beam(c, -2, -3, 264, 13, WOOD);
    R(c, 0, 10, 260, 2, WOOD[2]);
    // 竹の つつ
    B(c, 166, 25, 96, 10, "#8abf63");
    R(c, 167, 26, 94, 2, "#b5db8b");
    for (const x of [188, 222]) R(c, x, 25, 3, 10, "#5c8f43");
    disc(c, 167, 30, 3, INK, 4);
    // 水ばち
    R(c, 20, 38, 220, 6, INK);
    R(c, 20, 39, 220, 4, STONE[1]);
    R(c, 0, 43, 260, 18, "#74c5ee");
    R(c, 0, 43, 260, 2, "#3f94cb");
    R(c, 0, 45, 260, 1, "#5db3e2");
    beam(c, -2, 60, 264, 9, STONE);
    R(c, 0, 69, 260, 45, STONE[0]);
    R(c, 0, 69, 260, 2, STONE[2]);
    for (let k = 0; k < 90; k++) R(c, hash(k, 81) * 260, 73 + hash(k, 82) * 38, 2 + (k % 3), 1, k % 2 ? STONE[1] : STONE[2]);
    R(c, 0, 112, 260, 2, INK);
    R(c, 0, 114, 260, 20, m.ground[2]);
    for (let k = 0; k < 44; k++) {
      const [x, y] = [(k * 23) % 264, 117 + ((k * 7) % 16)];
      disc(c, x, y, 4, STONE[2], 3);
      disc(c, x, y - 1, 4, k % 3 ? STONE[0] : STONE[1], 2);
    }
  });

/** ひかる ところ（まん中・いちばん 下から） */
export const washSpot = (i: number): readonly [number, number] => ([[-46, -60], [46, -60], [-45, -40], [32, -82]] as const)[Math.min(3, i)];
/** ひしゃく（x・y は まん中、a は えの むき、d は 上の むき） */
function ladle(c: C2, x: number, y: number, a: number, d: 1 | -1, fill: boolean) {
  const [hx, hy] = [Math.cos(a), Math.sin(a)];
  const [nx, ny] = [d * hy, -d * hx];
  const p = (u: number, n: number) => [x + hx * u + nx * n, y + hy * u + ny * n];
  line(c, ...(p(4, -1) as [number, number]), ...(p(74, -1) as [number, number]), 5, INK);
  line(c, ...(p(4, -1) as [number, number]), ...(p(73, -1) as [number, number]), 3, WOOD[1]);
  poly(c, [...p(-11, 9), ...p(11, 9), ...p(10, -9), ...p(-10, -9)], INK);
  poly(c, [...p(-9, 7), ...p(9, 7), ...p(8, -7), ...p(-8, -7)], WOOD[0]);
  poly(c, [...p(-9, -2), ...p(9, -2), ...p(9, -4), ...p(-9, -4)], WOOD[2]);
  poly(c, [...p(-9, 7), ...p(9, 7), ...p(9, 3), ...p(-9, 3)], fill ? "#9fdcf8" : WOOD[2]);
}
const flower = (c: C2, x: number, y: number, f: string) => {
  for (const [col, k] of [[INK, 1], [f, 0]] as const) for (const [dx, dy] of [[-2, 0], [2, 0], [0, -1], [0, 1]]) R(c, x + dx - 1 - k, y + dy - 1 - k, 3 + k * 2, 2 + k * 2, col);
  R(c, x - 1, y - 1, 2, 2, "#fff6c8");
};
/** 大きな 手（side は おやゆびの むき。grip は にぎった 手） */
function palm(c: C2, x: number, y: number, side: number, grip: boolean) {
  [x, y] = [Math.round(x), Math.round(y)];
  const at = grip ? ([[0, 0, 7]] as const) : ([[0, 1, 6], [-5, -6, 2], [0, -8, 2], [5, -6, 2], [side * 8, 0, 2], [-3, -3, 3], [3, -3, 3]] as const);
  for (const [dx, dy, r] of at) disc(c, x + dx, y + dy, r + 2, INK);
  for (const [dx, dy, r] of at) disc(c, x + dx, y + dy, r, WHITE);
  if (grip) for (const k of [-3, 1, 5]) R(c, x + k - 1, y - 4, 1, 7, INK);
  else for (const k of [-3, 2]) R(c, x + k, y - 7, 1, 4, INK);
  R(c, x - 4, y + 5, 9, 1, LIGHT);
}
/** ながれる 水（上から 下へ） */
function stream(c: C2, x: number, y0: number, y1: number, w: number, t: number) {
  R(c, x - w, y0, w * 2 + 1, y1 - y0, "#8fd6f7");
  for (let y = Math.round(y0); y < y1; y++) if ((y - Math.floor(t * 60)) % 7 === 0) R(c, x - w + (Math.abs(y * 3) % (w * 2)), y, 1, 4, WHITE);
}
export function paintWash(c: C2, back: HTMLCanvasElement, v: View) {
  const { w, W, H, t } = v;
  const [cx, oy] = [Math.round(W / 2), H - VH];
  c.setTransform(1, 0, 0, 1, 0, 0);
  // 高い 画面では、屋根の うらの たる木が 見える
  R(c, 0, 0, W, oy, "#7d5730");
  for (let x = (cx % 24) - 24; x < W; x += 24) {
    R(c, x, 0, 9, oy, INK);
    R(c, x + 1, 0, 7, oy, WOOD[2]);
    R(c, x + 1, 0, 2, oy, WOOD[0]);
  }
  c.drawImage(back, cx - 130, oy);
  c.setTransform(1, 0, 0, 1, cx, H);
  const calm = w.calm;
  // つつの 水・うかぶ 花
  stream(c, 37, -99, -86, 1, calm ? 0 : t);
  for (const k of [0, 1]) {
    const p = calm ? 0.5 : (t * 0.8 + k / 2) % 1;
    c.globalAlpha = 1 - p;
    disc(c, 37, -85, 3 + p * 12, "#c9ecfb", 1 + p * 2);
    c.globalAlpha = 1;
  }
  for (let k = 0; k < 8; k++) flower(c, -78 + k * 21 + (calm ? 0 : Math.sin(t * 0.6 + k) * 3), -86 + ((k * 5) % 11), HEX[k]);
  const i = w.wash;
  const p = phaseOf(w, "pour");
  const k = p < 0 ? 0 : p;
  const d = i === 1 ? -1 : 1;
  const mouth = i === 2;
  /** 水が 出て いる あいだ */
  const wet = p >= 0 && (mouth ? k > 0.16 && k < 0.36 : k > 0.24 && k < 0.8);
  let [x, y, a] = [-8 * d, -84, 0];
  if (i === 3 && p >= 0) {
    const m = smooth(clamp01(k / 0.22));
    [x, y, a] = [lerp(-8, 50, m), lerp(-84, -108, m), (m * Math.PI) / 2];
  } else if (p >= 0) {
    const [q0, q1] = mouth ? [0.14, 0.4] : [0.2, 0.82];
    const m = smooth(clamp01(k / q0)) * (1 - smooth(clamp01((k - q1) / 0.16)));
    const [tx, ty] = mouth ? [-36, -68] : [-35 * d, -88];
    [x, y] = [lerp(x, tx, m), lerp(y, ty, m) - Math.sin(m * Math.PI) * 6];
    a = -0.34 * smooth(clamp01((k - q0 * 0.8) / 0.08)) * (1 - smooth(clamp01((k - q1 + 0.04) / 0.08)));
  } else if (v.drag && i < 4) [x, y] = [Math.max(-W / 2 + 12, Math.min(W / 2 - 12, v.drag[0])), Math.max(-120, Math.min(-50, v.drag[1]))];
  const ang = d > 0 ? a : Math.PI - a;
  const [gx, gy] = [x + Math.cos(ang) * 64, y + Math.sin(ang) * 64 + 1];
  const rub = wet && !calm ? Math.sin(t * 22) * 2 : 0;
  const free: [number, number] = i >= 4 ? [-44, -70 + (calm ? 0 : Math.sin(t * 9) * 2)] : mouth ? to([-45, -36], [-12, 3], smooth(clamp01((k - 0.36) / 0.1)) * (1 - smooth(clamp01((k - 0.52) / 0.1)))) : [-46 * d + rub, -60];
  const FEET = 22;
  const reach = (hx: number, hy: number, side: number, grip = false) => {
    line(c, side * 23, -34, hx, hy, BIG.limb, INK);
    palm(c, hx, hy, -side, grip);
  };
  const dirt = (hx: number, hy: number, n: number, grip = false) => {
    if (i > n || (i === n && k > 0.55)) return;
    for (const [dx, dy] of grip ? [[-4, 4], [0, 5], [4, 3]] : [[-3, -2], [2, 1], [-1, 3]]) R(c, hx + dx, hy + dy, 2, 2, "#b08f63");
  };
  const turned = mouth;
  const holder = () => {
    if (i >= 4) return (ladle(c, -6, -76, 0, 1, false), reach(44, free[1], 1));
    ladle(c, x, y, ang, d, !(p >= 0 && (i === 3 ? k > 0.8 : k > (mouth ? 0.3 : 0.7))));
    // えを つたう 水
    if (i === 3 && wet) stream(c, x - 1, y + 9, Math.min(-6, y + 9 + (k - 0.24) * 420), 2, t);
    reach(gx, gy, d, true);
    dirt(gx, gy, d > 0 ? 1 : 0, true);
  };
  const other = () => {
    reach(free[0], free[1], i >= 4 ? -1 : -d);
    if (!mouth) dirt(free[0], free[1], d > 0 ? 0 : 1);
    if (mouth && k > 0.2 && k < 0.48) disc(c, free[0], free[1] - 1, 5, "#8fd6f7", 2);
  };
  holder();
  if (i === 3 && k < 0.55) for (const [dx, dy] of [[-8, 0], [-3, 1], [3, 0], [7, 1]]) R(c, 32 + dx, -85 + dy, 3, 2, "#6d4a24");
  if (!turned) other();
  const rinse = mouth && k > 0.54 && k < 0.86;
  const look: Look = turned
    ? { eye: rinse || (k > 0.42 && k < 0.54) ? "shut" : k >= 0.86 ? "glad" : "open", mouth: rinse ? "puff" : k > 0.36 && k < 0.54 ? "o" : k >= 0.86 ? "wide" : "smile", cheek: rinse ? (Math.floor(t * (calm ? 2 : 6)) % 2 ? 1 : -1) : 0, near: [-30, 0], far: [-30, 0] }
    : { back: true, flap: calm ? 0 : Math.sin(t * 1.4) * 0.6 };
  paper(c, turned ? 4 : 0, FEET + (wet && !calm ? Math.round(Math.sin(t * 12)) : 0), look, turned ? -1 : 1, BIG);
  if (turned) other();
  if (wet && i < 3) {
    const lx = x + Math.cos(ang) * -9 + (d > 0 ? -3 : 3);
    stream(c, lx, y + 1, free[1] - 5, 2, t);
  }
  bits(c, v, true);
  c.setTransform(1, 0, 0, 1, 0, 0);
}
