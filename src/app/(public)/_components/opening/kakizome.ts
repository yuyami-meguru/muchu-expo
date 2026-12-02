/*
 * おまけの演出「かきぞめ」：画面いっぱいの白紙が、書きぞめの半紙になる。上に文鎮がことんと置かれて、
 * 筆が「夢」の字を、書き順どおりに 1 画ずつ書く（13 画。太い・細い、とめ・はね・はらい。はらいの先は、かすれる）。
 * 書き終わると、左下に赤いはんこ（しろ）をぽん。文鎮をどけると、字が上から順に白いバンダナの 8 色に染まって、
 * 半紙は下のはしからまるまりながら、上へ飛んでいく（下のページが見える）。
 * v0.42.0（2026-12-02 ユーザー「12 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。120〜420：紙に半紙の手ざわりが出て、上に文鎮が置かれる（ことん）
 * - 300〜：右上から筆が来て、560〜4380：「夢」を 13 画で書く（くさかんむり 3・あみがしら 5・わかんむり 2・夕 3）。
 *   画のはじめに、筆が紙につく音（琴のような弦。ドレミソラの音で、ふしになる）。長い画は、筆の「さっ」の音も
 * - 4380〜4710：筆が右上へ帰る。4560〜4760：はんこが上からおりてきて、4760 で、ぽん（左下に赤いはんこ「しろ」）
 * - 4900〜5250：文鎮をどける。5000〜5750：字が上から順に 8 色に染まる（ドレミファソラシド）
 * - 5800〜7080：半紙の下のはしがめくれて、まるまりながら上へ飛んでいく（下から、ページが見えてくる）。7300 で終わり
 *
 * 作り：
 * - 字は、1 画ずつ手で決めた筆の道（点の x・y・太さ・速さ）。点のあいだをなめらかな曲線（セントリペタルの Catmull-Rom）でつないで、
 *   細かい点にする。筆のあとは、その点ごとに筆の先の形（ななめ 45 度のだ円）をかさねた形（入り・とめ・はね・はらいの形は、点の太さで作る）
 * - 1 画ずつ、はじめに小さなキャンバスに書いておく（墨のにじみ＝ぼかした影・紙の繊維にそってにじむ細い線・
 *   墨だまり・かすれ＝乾いた所を、筆の毛のすじにそって消す）。毎こまは置くだけ。
 *   書いているとちゅうの画は、筆が通った所までのだ円で切りぬいて置く（速さは、点ごとの速さで決める。おさえる所はゆっくり）
 * - 8 色に染まった字・はんこ・半紙は、はじめに 1 まい（半紙）にまとめておき、飛ぶときは横長の帯に切って、
 *   帯ごとに少しずつ手前へ曲げて（遠近をつけて）置く。同じ時刻なら同じ絵
 * - 裏で使うキャンバス：画 13 まい（字の大きさ）・字 2 まい（黒と 8 色）・半紙 1 まい（画面。220 万点まで）・筆・文鎮・はんこ。
 *   終わったら dispose で 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, grainOver, hash, mixHex, noise, paperGrain, rgba, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const BUN: [number, number] = [120, 420]; // 文鎮が置かれる
const BRUSH_IN = 300; // 筆が来はじめる
const WRITE: [number, number] = [560, 4380]; // 13 画を書く
const BRUSH_OUT = 330; // 書き終わってから、筆が帰るまで
const SEAL: [number, number] = [4560, 4760]; // はんこがおりて、紙につく
const BUN_OFF: [number, number] = [4900, 5250]; // 文鎮をどける
const COLOR: [number, number] = [5000, 5750]; // 字が 8 色に染まる
const FLY: [number, number] = [5800, 7080]; // 半紙が飛んでいく
const KD = 0.68; // 字の大きさ（画面の短いほうに対する割合）
const CY = 0.47; // 字のまん中の高さ（画面の高さに対する割合）
const INK = "#16151b";
const TAU = Math.PI * 2;
// 筆の先の形：ななめ 45 度（左上〜右下）にのびただ円（穂先を左上に向けて、右下へおさえる。横と縦は太く、右下へ向かう線は細く）
const EA = 1.14; // 長いほうの半径（太さの半分に対する割合）
const EB = 0.6; // 短いほうの半径
const EROT = Math.PI / 4;
const EC = Math.cos(EROT);
const ES = Math.sin(EROT);
/** 筆の先の形を、向き (nx, ny) へ測った半分の幅（太さの半分 r のとき） */
const reachOf = (r: number, nx: number, ny: number) => r * Math.hypot(EA * (nx * EC + ny * ES), EB * (-nx * ES + ny * EC));

/**
 * 「夢」の 13 画。p は [x, y, 太さ, 速さ] のならび（x・y・太さは字の大きさに対する割合。左上が 0。
 * 速さは 1 がふつう。小さいほどゆっくり＝筆をおさえる所、大きいほど速く＝はらう所）。
 * 入りは左上から筆をおいて右下へおさえ、とめは右下へ少しおさえて止める。はね・はらいは、太さを 0 へ（速く）。
 * dry はかすれ（長さのどこから・どれくらい）。n は筆がつくときの音（ドからの半音）
 */
type StrokeDef = { p: readonly number[]; dry: readonly [number, number]; n: number };
const YUME: readonly StrokeDef[] = [
  // くさかんむり：横（右上がり。おわりは右下へ少しおさえて、とめる）
  {
    p: [0.13, 0.158, 0.014, 0.5, 0.146, 0.172, 0.05, 0.35, 0.17, 0.179, 0.052, 0.6, 0.25, 0.173, 0.04, 1.1, 0.42, 0.162, 0.036, 1.3, 0.6, 0.152, 0.036, 1.3, 0.76, 0.144, 0.038, 1.0, 0.838, 0.14, 0.042, 0.6, 0.858, 0.145, 0.054, 0.32, 0.864, 0.153, 0.05, 0.4, 0.862, 0.158, 0.04, 0.6],
    dry: [0.55, 0.34],
    n: 7,
  },
  // くさかんむり：左の縦（下がまん中へ少し寄る）
  {
    p: [0.318, 0.07, 0.014, 0.5, 0.332, 0.083, 0.052, 0.35, 0.339, 0.099, 0.054, 0.6, 0.345, 0.15, 0.047, 1.1, 0.35, 0.205, 0.045, 1.0, 0.353, 0.228, 0.047, 0.5, 0.351, 0.238, 0.034, 0.6],
    dry: [0.9, 0.04],
    n: 9,
  },
  // くさかんむり：右の縦（下がまん中へ少し寄る）
  {
    p: [0.648, 0.066, 0.014, 0.5, 0.662, 0.079, 0.052, 0.35, 0.668, 0.096, 0.053, 0.6, 0.661, 0.15, 0.046, 1.1, 0.651, 0.205, 0.044, 1.0, 0.646, 0.228, 0.045, 0.5, 0.642, 0.238, 0.032, 0.6],
    dry: [0.9, 0.05],
    n: 12,
  },
  // あみがしら：左の縦
  {
    p: [0.198, 0.27, 0.014, 0.5, 0.211, 0.284, 0.052, 0.35, 0.217, 0.3, 0.052, 0.6, 0.224, 0.37, 0.046, 1.1, 0.231, 0.444, 0.043, 1.0, 0.234, 0.46, 0.042, 0.5, 0.232, 0.47, 0.03, 0.6],
    dry: [0.9, 0.05],
    n: 9,
  },
  // あみがしら：横から折れて縦（右上の角で、少し持ち上げてから、おさえる）
  {
    p: [
      0.214, 0.287, 0.014, 0.6, 0.232, 0.293, 0.034, 0.5, 0.3, 0.29, 0.032, 1.2, 0.5, 0.281, 0.03, 1.3, 0.7, 0.273, 0.032, 1.2, 0.764, 0.27, 0.033, 0.8, 0.781, 0.263, 0.028, 0.6, 0.797, 0.274,
      0.056, 0.3, 0.797, 0.294, 0.054, 0.4, 0.79, 0.35, 0.046, 1.0, 0.782, 0.42, 0.044, 1.0, 0.778, 0.458, 0.044, 0.6, 0.777, 0.47, 0.042, 0.5, 0.775, 0.478, 0.03, 0.6,
    ],
    dry: [0.8, 0.08],
    n: 7,
  },
  // あみがしら：中の左の縦
  {
    p: [0.392, 0.3, 0.012, 0.5, 0.403, 0.311, 0.042, 0.4, 0.407, 0.328, 0.043, 0.7, 0.41, 0.39, 0.037, 1.0, 0.412, 0.416, 0.038, 0.6, 0.411, 0.426, 0.028, 0.6],
    dry: [0.9, 0.04],
    n: 4,
  },
  // あみがしら：中の右の縦
  {
    p: [0.582, 0.298, 0.012, 0.5, 0.593, 0.309, 0.042, 0.4, 0.596, 0.326, 0.043, 0.7, 0.594, 0.39, 0.037, 1.0, 0.591, 0.416, 0.038, 0.6, 0.589, 0.426, 0.028, 0.6],
    dry: [0.9, 0.05],
    n: 7,
  },
  // あみがしら：下の横（箱をとじる）
  {
    p: [0.238, 0.444, 0.012, 0.6, 0.253, 0.452, 0.032, 0.5, 0.3, 0.452, 0.03, 1.2, 0.5, 0.447, 0.028, 1.3, 0.7, 0.441, 0.03, 1.2, 0.762, 0.439, 0.032, 0.7, 0.782, 0.443, 0.04, 0.4, 0.784, 0.449, 0.03, 0.6],
    dry: [0.55, 0.3],
    n: 9,
  },
  // わかんむり：左の点
  {
    p: [0.14, 0.5, 0.014, 0.5, 0.153, 0.514, 0.052, 0.35, 0.157, 0.534, 0.05, 0.6, 0.153, 0.565, 0.045, 0.9, 0.148, 0.586, 0.042, 0.6, 0.146, 0.595, 0.03, 0.6],
    dry: [0.9, 0.04],
    n: 12,
  },
  // わかんむり：横から折れて、左へはねる
  {
    p: [
      0.152, 0.528, 0.012, 0.6, 0.169, 0.535, 0.034, 0.5, 0.25, 0.533, 0.033, 1.2, 0.5, 0.522, 0.03, 1.4, 0.76, 0.511, 0.032, 1.2, 0.84, 0.507, 0.033, 0.8, 0.858, 0.5, 0.028, 0.6, 0.874, 0.511,
      0.056, 0.3, 0.872, 0.53, 0.052, 0.5, 0.866, 0.562, 0.047, 0.9, 0.86, 0.588, 0.05, 0.45, 0.856, 0.6, 0.056, 0.3, 0.84, 0.603, 0.046, 1.3, 0.814, 0.596, 0.022, 2.2, 0.784, 0.586, 0.002, 2.6,
    ],
    dry: [0.9, 0.1],
    n: 14,
  },
  // 夕：のの字のはらい（左下へ）
  {
    p: [0.432, 0.548, 0.012, 0.5, 0.446, 0.56, 0.042, 0.35, 0.448, 0.576, 0.04, 0.6, 0.427, 0.61, 0.036, 1.0, 0.39, 0.65, 0.031, 1.3, 0.34, 0.69, 0.025, 1.6, 0.28, 0.724, 0.016, 2.0, 0.212, 0.751, 0.003, 2.4],
    dry: [0.5, 0.7],
    n: 12,
  },
  // 夕：横から折れて、左下へ長くはらう
  {
    p: [
      0.388, 0.627, 0.012, 0.6, 0.403, 0.634, 0.03, 0.5, 0.46, 0.632, 0.03, 1.2, 0.58, 0.624, 0.03, 1.2, 0.66, 0.617, 0.032, 0.9, 0.678, 0.61, 0.027, 0.6, 0.694, 0.622, 0.05, 0.3, 0.69, 0.646,
      0.044, 0.6, 0.665, 0.69, 0.039, 1.0, 0.62, 0.745, 0.036, 1.2, 0.55, 0.8, 0.032, 1.5, 0.46, 0.855, 0.027, 1.8, 0.36, 0.9, 0.021, 2.0, 0.25, 0.935, 0.012, 2.3, 0.14, 0.958, 0.002, 2.6,
    ],
    dry: [0.5, 0.95],
    n: 9,
  },
  // 夕：点（右下へ、とめる）
  {
    p: [0.352, 0.692, 0.016, 0.6, 0.368, 0.703, 0.05, 0.6, 0.398, 0.728, 0.074, 0.8, 0.428, 0.753, 0.088, 0.6, 0.443, 0.77, 0.09, 0.35, 0.442, 0.78, 0.07, 0.5, 0.436, 0.785, 0.04, 0.6],
    dry: [0.9, 0],
    n: 12,
  },
];
/** 部首の区切り（この画を書いたあとで、筆に墨をつけなおす：かすれが少しもどる） */
const DIP = [2, 7, 9];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** 角の丸い四角を、いまの道に入れる（roundRect は古い iPhone にないので、arcTo で） */
function rrect(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  x.moveTo(l + k, t);
  x.arcTo(l + w, t, l + w, t + h, k);
  x.arcTo(l + w, t + h, l, t + h, k);
  x.arcTo(l, t + h, l, t, k);
  x.arcTo(l, t, l + w, t, k);
  x.closePath();
}

/** 1 画の筆の道（細かい点）。位置・半径・向き（法線）・進んだ長さ・時間の進み・かすれ・間引いた点 */
type Path = {
  n: number;
  X: Float32Array;
  Y: Float32Array;
  R: Float32Array;
  NX: Float32Array;
  NY: Float32Array;
  S: Float32Array;
  /** 筆が点 j に着く時刻（画のはじめ 0、おわり 1） */
  T: Float32Array;
  DRY: Float32Array;
  /** 間引いた点の番号（だ円をならべるとき） */
  K: Int32Array;
  len: number;
  /** 絵の箱（CSS px） */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

/** 筆の道を作る：点のあいだをセントリペタルの Catmull-Rom でつなぎ、0.6 px ごとの点にする */
function trace(def: StrokeDef, ox: number, oy: number, D: number, wk: number, pad: number, dryBase: number, seed: number): Path {
  const p = def.p;
  const m = p.length / 4;
  const ax = (i: number) => ox + p[4 * i] * D;
  const ay = (i: number) => oy + p[4 * i + 1] * D;
  // 両はしの外の点（まっすぐ延ばした所）
  const gx = (i: number) => (i < 0 ? 2 * ax(0) - ax(1) : i >= m ? 2 * ax(m - 1) - ax(m - 2) : ax(i));
  const gy = (i: number) => (i < 0 ? 2 * ay(0) - ay(1) : i >= m ? 2 * ay(m - 1) - ay(m - 2) : ay(i));
  const xs: number[] = [];
  const ys: number[] = [];
  const rs: number[] = [];
  const vs: number[] = [];
  for (let i = 0; i < m - 1; i++) {
    const x0 = gx(i - 1);
    const y0 = gy(i - 1);
    const x1 = gx(i);
    const y1 = gy(i);
    const x2 = gx(i + 1);
    const y2 = gy(i + 1);
    const x3 = gx(i + 2);
    const y3 = gy(i + 2);
    const k1 = Math.max(1e-3, Math.hypot(x1 - x0, y1 - y0) ** 0.5);
    const k2 = k1 + Math.max(1e-3, Math.hypot(x2 - x1, y2 - y1) ** 0.5);
    const k3 = k2 + Math.max(1e-3, Math.hypot(x3 - x2, y3 - y2) ** 0.5);
    const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.6));
    const w1 = p[4 * i + 2];
    const w2 = p[4 * i + 6];
    const v1 = p[4 * i + 3];
    const v2 = p[4 * i + 7];
    const last = i === m - 2;
    for (let s = 0; s < steps + (last ? 1 : 0); s++) {
      const f = s / steps;
      const u = k1 + (k2 - k1) * f;
      // Barry–Goldman の形（t0 = 0）
      const a1x = ((k1 - u) / k1) * x0 + (u / k1) * x1;
      const a1y = ((k1 - u) / k1) * y0 + (u / k1) * y1;
      const a2x = ((k2 - u) / (k2 - k1)) * x1 + ((u - k1) / (k2 - k1)) * x2;
      const a2y = ((k2 - u) / (k2 - k1)) * y1 + ((u - k1) / (k2 - k1)) * y2;
      const a3x = ((k3 - u) / (k3 - k2)) * x2 + ((u - k2) / (k3 - k2)) * x3;
      const a3y = ((k3 - u) / (k3 - k2)) * y2 + ((u - k2) / (k3 - k2)) * y3;
      const b1x = ((k2 - u) / k2) * a1x + (u / k2) * a2x;
      const b1y = ((k2 - u) / k2) * a1y + (u / k2) * a2y;
      const b2x = ((k3 - u) / (k3 - k1)) * a2x + ((u - k1) / (k3 - k1)) * a3x;
      const b2y = ((k3 - u) / (k3 - k1)) * a2y + ((u - k1) / (k3 - k1)) * a3y;
      xs.push(((k2 - u) / (k2 - k1)) * b1x + ((u - k1) / (k2 - k1)) * b2x);
      ys.push(((k2 - u) / (k2 - k1)) * b1y + ((u - k1) / (k2 - k1)) * b2y);
      // 太さは、なめらかにうつす
      const e = smooth(f) * 0.6 + f * 0.4;
      rs.push(Math.max(0.25, ((w1 + (w2 - w1) * e) * D * wk) / 2));
      vs.push(v1 + (v2 - v1) * f);
    }
  }
  const n = xs.length;
  const X = new Float32Array(xs);
  const Y = new Float32Array(ys);
  const R = new Float32Array(rs);
  const NX = new Float32Array(n);
  const NY = new Float32Array(n);
  const S = new Float32Array(n);
  const T = new Float32Array(n);
  const DRY = new Float32Array(n);
  let len = 0;
  let cost = 0;
  for (let j = 0; j < n; j++) {
    if (j > 0) {
      const ds = Math.hypot(X[j] - X[j - 1], Y[j] - Y[j - 1]);
      len += ds;
      cost += ds / Math.max(0.15, vs[j]);
    }
    S[j] = len;
    T[j] = cost;
    const a = Math.max(0, j - 2);
    const b = Math.min(n - 1, j + 2);
    const tx = X[b] - X[a];
    const ty = Y[b] - Y[a];
    const tl = Math.hypot(tx, ty) || 1;
    NX[j] = -ty / tl;
    NY[j] = tx / tl;
  }
  for (let j = 0; j < n; j++) {
    T[j] /= cost || 1;
    const f = S[j] / (len || 1);
    // 手の力の、小さなゆれ（長い画で、太さが少しだけ波うつ）
    R[j] *= 1 + 0.07 * (noise(S[j] / (D * 0.07) + seed * 7.1, seed * 3.3) - 0.5);
    // かすれ：決めた所から先で強くなる。速い所も少し乾く
    DRY[j] = clamp01(dryBase + def.dry[1] * smooth((f - def.dry[0]) / Math.max(0.05, 1 - def.dry[0])) + 0.12 * Math.max(0, vs[j] - 1.2));
  }
  // だ円をならべる点（となりとの間が、短いほうの半径の 2 割より広くならないように）
  const keep: number[] = [0];
  for (let j = 1; j < n; j++) {
    const i = keep[keep.length - 1];
    if (j === n - 1 || Math.hypot(X[j] - X[i], Y[j] - Y[i]) >= Math.max(0.45, 0.2 * EB * Math.min(R[i], R[j]))) keep.push(j);
  }
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let j = 0; j < n; j++) {
    const e = R[j] * EA;
    x0 = Math.min(x0, X[j] - e);
    y0 = Math.min(y0, Y[j] - e);
    x1 = Math.max(x1, X[j] + e);
    y1 = Math.max(y1, Y[j] + e);
  }
  return { n, X, Y, R, NX, NY, S, T, DRY, K: new Int32Array(keep), len, x0: Math.floor(x0 - pad), y0: Math.floor(y0 - pad), x1: Math.ceil(x1 + pad), y1: Math.ceil(y1 + pad) };
}

/** 筆の先の形を 1 つ、いまの道に入れる（太さの半分 r。add だけ大きく） */
function tip(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, add: number) {
  const a = r * EA + add;
  ctx.moveTo(x + a * EC, y + a * ES);
  ctx.ellipse(x, y, a, r * EB + add, EROT, 0, TAU);
}

/** 筆の先の形をならべた形（点 0〜upto まで）を、いまの道に入れる */
function stamps(ctx: CanvasRenderingContext2D, P: Path, upto: number, add: number) {
  const K = P.K;
  for (let i = 0; i < K.length; i++) {
    const j = K[i];
    if (j > upto) break;
    tip(ctx, P.X[j], P.Y[j], P.R[j], add);
  }
}

/**
 * 1 画を、小さなキャンバスに書く（q は細かさ）。墨のにじみ・繊維にそったにじみ・墨だまり・かすれ
 */
function paint(P: Path, q: number, D: number, seed: number, mini: boolean) {
  const c = canvas((P.x1 - P.x0) * q, (P.y1 - P.y0) * q);
  const x = c.getContext("2d");
  if (!x) return c;
  x.scale(q, q);
  x.translate(-P.x0, -P.y0);
  const bleed = Math.max(0.7, D * 0.0045);
  // 1. 筆のあと（筆の先の形をかさねた形）。影をぼかして、ふちを紙ににじませる
  x.beginPath();
  stamps(x, P, P.n, 0);
  x.fillStyle = rgba(INK, 0.95);
  x.shadowColor = rgba(INK, 0.55);
  x.shadowBlur = bleed * q;
  x.fill();
  x.shadowBlur = 0;
  x.shadowColor = "rgba(0,0,0,0)";
  // 2. 墨だまり（筆をおさえて、ゆっくりの所は、少しこい）。ゆっくり＝長さのわりに時間がかかる所。墨の上だけに
  x.globalCompositeOperation = "source-atop";
  {
    const step = Math.max(1, Math.floor(P.K.length / 60));
    for (let i = 0; i + step < P.K.length; i += step) {
      const j = P.K[i];
      const j2 = P.K[i + step];
      const ds = P.S[j2] - P.S[j];
      const slow = ds > 0 ? (P.T[j2] - P.T[j]) / (ds / (P.len || 1)) : 0; // 1 がふつう。大きいほどゆっくり
      const a = clamp01((slow - 1.3) * 0.25) * (1 - P.DRY[j]);
      if (a < 0.02) continue;
      const g = x.createRadialGradient(P.X[j], P.Y[j], 0, P.X[j], P.Y[j], P.R[j] * 1.05);
      g.addColorStop(0, rgba(INK, 0.5 * a));
      g.addColorStop(1, rgba(INK, 0));
      x.fillStyle = g;
      x.beginPath();
      x.arc(P.X[j], P.Y[j], P.R[j] * 1.05, 0, TAU);
      x.fill();
    }
  }
  x.globalCompositeOperation = "source-over";
  if (!mini) {
    // 3. 紙の繊維にそってにじむ、細く短い線（ぬれている所のふちから、外へ。ところどころ）
    const fz = Math.max(0.5, D * 0.0028);
    x.beginPath();
    for (let i = 0; i < P.K.length; i++) {
      const j = P.K[i];
      if (P.DRY[j] > 0.3 || P.R[j] < 1.2) continue;
      for (let sd = -1; sd <= 1; sd += 2) {
        if (hash(j * 2 + (sd > 0 ? 1 : 0), seed) > 0.1) continue;
        const nx = P.NX[j] * sd;
        const ny = P.NY[j] * sd;
        const tw = (hash(j + 3, seed + 9) - 0.5) * 1.6;
        const dx = nx * Math.cos(tw) - ny * Math.sin(tw);
        const dy = nx * Math.sin(tw) + ny * Math.cos(tw);
        const r0 = reachOf(P.R[j], nx, ny) * 0.92;
        const l = (0.4 + 1.6 * hash(j + 7, seed + 3) ** 2) * fz;
        const sx = P.X[j] + nx * r0;
        const sy = P.Y[j] + ny * r0;
        x.moveTo(sx, sy);
        x.quadraticCurveTo(sx + dx * l * 0.6 + dy * l * 0.25, sy + dy * l * 0.6 - dx * l * 0.25, sx + dx * l * 1.1, sy + dy * l * 1.1);
      }
    }
    x.strokeStyle = rgba(INK, 0.22);
    x.lineWidth = Math.max(0.35, D * 0.0013);
    x.lineCap = "round";
    x.stroke();
  }
  // 4. かすれ：乾いた所を、筆の毛のすじ（lanes 本。場所と太さはばらばら）にそって消す。ふちのすじほど早く乾く
  let rmax = 0;
  for (let j = 0; j < P.n; j++) rmax = Math.max(rmax, P.R[j]);
  const lanes = mini ? 5 : Math.round(Math.min(26, Math.max(8, (rmax * 2) / 1.5)));
  const fq = 1 / Math.max(3, D * 0.028);
  x.globalCompositeOperation = "destination-out";
  x.lineCap = "round";
  for (let L = 0; L < lanes; L++) {
    const ff = (hash(L * 11 + 5, seed) - 0.5) * 1.7; // -0.85〜0.85（筆のはばの、どこのすじか）
    const th = 0.3 + 0.6 * hash(L * 13 + 1, seed) - 0.25 * Math.abs(ff);
    const lw = 0.25 + 0.85 * hash(L * 7 + 3, seed) ** 1.5;
    const ph = hash(L * 5 + 2, seed) * 97;
    let px = 0;
    let py = 0;
    for (let j = 0; j < P.n; j += 2) {
      const sx = P.S[j] * fq + ph;
      const dd = P.DRY[j] * (0.5 + 0.7 * noise(sx, L * 3.7 + seed * 0.01) + 0.35 * noise(sx * 3.1, L * 5.3));
      const k = clamp01((dd - th) * 4);
      const hr = reachOf(P.R[j], P.NX[j], P.NY[j]);
      const qx = P.X[j] + P.NX[j] * ff * hr;
      const qy = P.Y[j] + P.NY[j] * ff * hr;
      if (k > 0.02 && j > 0) {
        x.globalAlpha = k;
        x.lineWidth = Math.max(0.3, ((2 * hr) / lanes) * lw);
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(qx, qy);
        x.stroke();
      }
      px = qx;
      py = qy;
    }
  }
  x.globalAlpha = 1;
  x.globalCompositeOperation = "source-over";
  return c;
}

/** 小さな絵（w, h は CSS px。ox, oy は置くときの基準の点） */
type Sprite = { c: HTMLCanvasElement; w: number; h: number; ox: number; oy: number };

/** 筆（先が下、柄が上の絵）。基準は穂の先。L は全体の長さ（CSS px）。k は細かさ */
function makeBrush(L: number, k: number, red: string): Sprite {
  const hw = L * 0.06; // 絵の幅の半分
  const pad = 3;
  const w = 2 * hw + 2 * pad;
  const h = L + 2 * pad;
  const c = canvas(w * k, h * k);
  const x = c.getContext("2d");
  const ox = w / 2;
  const oy = h - pad;
  if (!x) return { c, w, h, ox, oy };
  x.scale(k, k);
  x.translate(ox, oy);
  const tuft = L * 0.24; // 穂の長さ
  const tw = L * 0.046; // 穂のいちばん太い所の半分
  const rod = L * 0.028; // 柄の太さの半分
  // 柄（竹。左が明るく、右がくらい）
  const g = x.createLinearGradient(-rod, 0, rod, 0);
  g.addColorStop(0, "#f1dca6");
  g.addColorStop(0.45, "#d9b871");
  g.addColorStop(1, "#a9874a");
  x.fillStyle = g;
  x.beginPath();
  rrect(x, -rod, -L, rod * 2, L - tuft + rod, rod * 0.8);
  x.fill();
  // 竹の節
  for (const fy of [0.5, 0.8]) {
    x.fillStyle = "rgba(110,80,40,0.5)";
    x.fillRect(-rod, -L * fy, rod * 2, Math.max(0.8, L * 0.008));
    x.fillStyle = "rgba(255,245,220,0.6)";
    x.fillRect(-rod, -L * fy + Math.max(0.8, L * 0.008), rod * 2, Math.max(0.6, L * 0.005));
  }
  // 柄の上のはし（こい色）と、赤いひも（お正月）
  x.fillStyle = "#4a3426";
  x.beginPath();
  rrect(x, -rod * 1.05, -L, rod * 2.1, L * 0.05, rod * 0.5);
  x.fill();
  x.fillStyle = red;
  x.fillRect(-rod * 1.05, -L * 0.93, rod * 2.1, Math.max(1, L * 0.018));
  // 穂の根もと（黒いぬり）
  x.fillStyle = "#2a1f1a";
  x.beginPath();
  rrect(x, -rod * 1.15, -tuft - L * 0.05, rod * 2.3, L * 0.06, rod * 0.4);
  x.fill();
  // 穂（しずくの形。根もとは白っぽく、先は墨で黒い）
  const body = new Path2D();
  body.moveTo(0, 0);
  body.bezierCurveTo(tw * 0.55, -tuft * 0.2, tw * 1.05, -tuft * 0.55, rod * 1.05, -tuft);
  body.lineTo(-rod * 1.05, -tuft);
  body.bezierCurveTo(-tw * 1.05, -tuft * 0.55, -tw * 0.55, -tuft * 0.2, 0, 0);
  body.closePath();
  const hg = x.createLinearGradient(0, -tuft, 0, 0);
  hg.addColorStop(0, "#efe7d4");
  hg.addColorStop(0.28, "#cfc3aa");
  hg.addColorStop(0.42, "#3a3438");
  hg.addColorStop(1, "#121116");
  x.fillStyle = hg;
  x.fill(body);
  // 毛のすじ
  x.save();
  x.clip(body);
  x.strokeStyle = "rgba(255,255,255,0.18)";
  x.lineWidth = Math.max(0.4, L * 0.0035);
  x.beginPath();
  for (let i = -3; i <= 3; i++) {
    x.moveTo(i * tw * 0.22, -tuft);
    x.quadraticCurveTo(i * tw * 0.26, -tuft * 0.45, i * tw * 0.05, 0);
  }
  x.stroke();
  x.restore();
  return { c, w, h, ox, oy };
}

/** ぼかしたかげ（形 draw を、遠くに描いて、かげだけをキャンバスに落とす） */
function makeShadow(w: number, h: number, k: number, blur: number, draw: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = canvas(w * k, h * k);
  const x = c.getContext("2d");
  if (!x) return c;
  const far = 4000;
  x.shadowColor = "rgba(31,37,71,1)";
  x.shadowBlur = blur * k;
  x.shadowOffsetX = far * k;
  x.scale(k, k);
  x.translate(-far, 0);
  draw(x);
  return c;
}

/** 文鎮（黒い鉄の棒）。基準はまん中 */
function makeBunchin(bw: number, bh: number, k: number, red: string): Sprite {
  const pad = 2;
  const w = bw + pad * 2;
  const h = bh + pad * 2;
  const c = canvas(w * k, h * k);
  const x = c.getContext("2d");
  if (!x) return { c, w, h, ox: w / 2, oy: h / 2 };
  x.scale(k, k);
  x.translate(pad, pad);
  const g = x.createLinearGradient(0, 0, 0, bh);
  g.addColorStop(0, "#6b6872");
  g.addColorStop(0.18, "#3b3940");
  g.addColorStop(0.7, "#222127");
  g.addColorStop(1, "#141318");
  x.fillStyle = g;
  x.beginPath();
  rrect(x, 0, 0, bw, bh, bh * 0.28);
  x.fill();
  // 光のすじ
  x.fillStyle = "rgba(255,255,255,0.22)";
  x.fillRect(bh * 0.4, bh * 0.14, bw - bh * 0.8, Math.max(0.6, bh * 0.08));
  // まん中の小さなかざり（赤い丸。お正月）
  x.fillStyle = red;
  x.beginPath();
  x.arc(bw / 2, bh / 2, bh * 0.2, 0, TAU);
  x.fill();
  x.strokeStyle = "rgba(255,255,255,0.35)";
  x.lineWidth = Math.max(0.5, bh * 0.05);
  x.stroke();
  return { c, w, h, ox: w / 2, oy: h / 2 };
}

/** はんこ（赤い四角に、白い字「しろ」）。基準はまん中。sz は一辺 */
function makeSeal(sz: number, k: number, red: string, font: string, seed: number, mini: boolean): Sprite {
  const pad = 2;
  const w = sz + pad * 2;
  const c = canvas(w * k, w * k);
  const x = c.getContext("2d");
  if (!x) return { c, w, h: w, ox: w / 2, oy: w / 2 };
  x.scale(k, k);
  x.translate(pad, pad);
  const R = rng(seed);
  // 少しでこぼこの四角
  x.beginPath();
  const n = 7;
  const j = sz * 0.018;
  const pt = (px: number, py: number) => x.lineTo(px + (R() - 0.5) * j, py + (R() - 0.5) * j);
  for (let i = 0; i < n; i++) pt((sz * i) / n, 0);
  for (let i = 0; i < n; i++) pt(sz, (sz * i) / n);
  for (let i = 0; i < n; i++) pt(sz - (sz * i) / n, sz);
  for (let i = 0; i < n; i++) pt(0, sz - (sz * i) / n);
  x.closePath();
  x.fillStyle = red;
  x.fill();
  if (mini) {
    // 小さな見本：内がわの白い枠だけ（はんこに見えるように）
    x.strokeStyle = "rgba(255,255,255,0.85)";
    x.lineWidth = Math.max(0.5, sz * 0.09);
    x.strokeRect(sz * 0.2, sz * 0.2, sz * 0.6, sz * 0.6);
  } else {
    // 字（白くぬく）：しろ（たて書き）と、内がわの白い枠
    x.globalCompositeOperation = "destination-out";
    x.fillStyle = "#000";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `900 ${Math.round(sz * 0.4)}px ${font}`;
    x.fillText("し", sz / 2, sz * 0.29);
    x.fillText("ろ", sz / 2, sz * 0.71);
    x.lineWidth = Math.max(0.6, sz * 0.045);
    x.strokeStyle = "#000";
    x.strokeRect(sz * 0.08, sz * 0.08, sz * 0.84, sz * 0.84);
    // 朱肉のむら（小さな白い点）
    x.globalAlpha = 0.55;
    for (let i = 0; i < 26; i++) {
      x.beginPath();
      x.arc(R() * sz, R() * sz, sz * (0.006 + 0.016 * R()), 0, TAU);
      x.fill();
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
  }
  return { c, w, h: w, ox: w / 2, oy: w / 2 };
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const sd = Math.abs(Math.round(env.seed));
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;

  // ── 1. 字の場所（画面のまん中。字の大きさ D の四角）──
  const D = Math.max(20, S * KD);
  const ox = W / 2 - D / 2;
  const oy = H * CY - D / 2;
  const wk = 1.18; // 太さの倍率

  // ── 2. 筆の道と、1 画ずつの絵 ──
  const q = dpr;
  const pad = Math.ceil(Math.max(2, D * 0.02));
  const NSK = YUME.length;
  const PATHS: Path[] = [];
  let ink = 0; // 墨をつけてから書いた画の数（多いほど乾く）
  for (let k = 0; k < NSK; k++) {
    PATHS.push(trace(YUME[k], ox, oy, D, wk, pad, 0.02 * ink, k + 1));
    ink = DIP.includes(k) ? 0 : ink + 1;
  }
  const CACHE = PATHS.map((P, k) => paint(P, q, D, sd * 131 + k * 17 + 5, mini));

  // ── 3. 書く時刻：画の長さと、筆が空中を動く長さで、WRITE のあいだに分ける ──
  const TS = new Float64Array(NSK); // 画のはじめ
  const TE = new Float64Array(NSK); // 画のおわり
  {
    const dur = PATHS.map((P, k) => 95 + (330 * P.len) / D + (YUME[k].dry[1] > 0.6 ? 40 : 0));
    const gap = PATHS.map((P, k) => (k + 1 < NSK ? 70 + (150 * Math.hypot(PATHS[k + 1].X[0] - P.X[P.n - 1], PATHS[k + 1].Y[0] - P.Y[P.n - 1])) / D : 0));
    let tot = 0;
    for (let k = 0; k < NSK; k++) tot += dur[k] + gap[k];
    const f = (WRITE[1] - WRITE[0]) / tot;
    let t = WRITE[0];
    for (let k = 0; k < NSK; k++) {
      TS[k] = t;
      TE[k] = t + dur[k] * f;
      t = TE[k] + gap[k] * f;
    }
  }
  /** 画 k の、時刻 t で筆が着いている点の番号（t が画のおわり以後なら最後の点） */
  const reach = (k: number, t: number) => {
    const P = PATHS[k];
    const tau = clamp01((t - TS[k]) / (TE[k] - TS[k]));
    if (tau >= 1) return P.n - 1;
    let lo = 0;
    let hi = P.n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (P.T[mid] < tau) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  // ── 4. 書き終わった字（黒と、8 色）と、はんこ・半紙 ──
  let gx0 = Infinity;
  let gy0 = Infinity;
  let gx1 = -Infinity;
  let gy1 = -Infinity;
  for (const P of PATHS) {
    gx0 = Math.min(gx0, P.x0);
    gy0 = Math.min(gy0, P.y0);
    gx1 = Math.max(gx1, P.x1);
    gy1 = Math.max(gy1, P.y1);
  }
  const GW = gx1 - gx0;
  const GH = gy1 - gy0;
  const GLYPH = canvas(GW * q, GH * q);
  const GCOL = canvas(GW * q, GH * q);
  for (const [cv, colored] of [
    [GLYPH, false],
    [GCOL, true],
  ] as const) {
    const x = cv.getContext("2d");
    if (!x) continue;
    PATHS.forEach((P, k) => x.drawImage(CACHE[k], (P.x0 - gx0) * q, (P.y0 - gy0) * q));
    if (colored) {
      // 上から順に、バンダナの 8 色（少しこくして、白い紙の上でも読めるように）
      x.globalCompositeOperation = "source-atop";
      const g = x.createLinearGradient(0, (oy + D * 0.06 - gy0) * q, 0, (oy + D * 0.95 - gy0) * q);
      dyes.forEach((c, i) => g.addColorStop(i / (dyes.length - 1), mixHex(c, INK, i === 2 || i === 4 ? 0.26 : 0.16)));
      x.fillStyle = g;
      x.fillRect(0, 0, cv.width, cv.height);
      x.globalCompositeOperation = "source-over";
    }
  }
  const RED = mixHex(dyes[0], "#6a0f12", 0.22);
  const SZ = Math.max(7, D * 0.11);
  const SEAL_X = ox + D * 0.07 - (W > H * 1.1 ? D * 0.06 : 0) - SZ / 2; // はんこのまん中
  const SEAL_Y = oy + D * 0.93 - SZ / 2;
  const SEAL_A = -0.05;
  const SEAL_SP = makeSeal(SZ, q, RED, env.font, sd * 7 + 3, mini);
  /** 半紙の手ざわり（紙のざらつき）の、こさ */
  const grainAt = (t: number) => (mini ? 0 : smooth(span(t, BUN[0], BUN[1] + 200)));
  // 紙の色に、ざらつきを重ねた小さな絵（96 px。毎こま、これをしきつめる。画面いっぱいの重ねぬりより軽い）
  const TILE = canvas(96, 96);
  {
    const x = TILE.getContext("2d");
    if (x) {
      x.fillStyle = env.paper;
      x.fillRect(0, 0, 96, 96);
      x.drawImage(paperGrain(), 0, 0);
    }
  }
  let patCtx: CanvasRenderingContext2D | null = null;
  let pat: CanvasPattern | null = null;

  // 半紙（飛ぶときの絵）：紙の色・ざらつき・8 色の字・はんこ
  const qs = Math.max(0.35, Math.min(dpr, Math.sqrt((mini ? 4e5 : 2.2e6) / (W * H))));
  const SHEET = canvas(W * qs, H * qs);
  {
    const x = SHEET.getContext("2d");
    if (x) {
      x.scale(qs, qs);
      x.fillStyle = env.paper;
      x.fillRect(0, 0, W, H);
      if (!mini) grainOver(x, W, H, grainAt(END));
      x.drawImage(GCOL, gx0, gy0, GW, GH);
      x.translate(SEAL_X, SEAL_Y);
      x.rotate(SEAL_A);
      x.drawImage(SEAL_SP.c, -SEAL_SP.ox, -SEAL_SP.oy, SEAL_SP.w, SEAL_SP.h);
    }
  }

  // ── 5. 筆と文鎮 ──
  const BL = D * 0.62; // 筆の長さ
  const BRUSH = mini ? null : makeBrush(BL, q, RED);
  const BRUSH_SH = mini
    ? null
    : makeShadow(BL * 0.2 + 8, BL + 8, q, Math.max(2, D * 0.012), (x) => {
        x.translate(BL * 0.1 + 4, BL + 4);
        x.beginPath();
        rrect(x, -BL * 0.028, -BL, BL * 0.056, BL * 0.78, BL * 0.02);
        x.moveTo(BL * 0.04, -BL * 0.12);
        x.ellipse(0, -BL * 0.12, BL * 0.04, BL * 0.12, 0, 0, TAU);
        x.fill();
      });
  const BA = 0.48; // 筆のかたむき（柄が右上）
  const BUN_W = Math.min(W * 0.72, D * 0.74);
  const BUN_H = Math.max(4, D * 0.052);
  const BUN_X = W / 2;
  const BUN_Y = Math.min(oy + D * 0.02 - BUN_H * 1.4, H * 0.075 + BUN_H / 2);
  const BUNCHIN = mini ? null : makeBunchin(BUN_W, BUN_H, q, RED);
  const BUN_SH = mini
    ? null
    : makeShadow(BUN_W + 24, BUN_H + 24, Math.min(1, q), Math.max(2, BUN_H * 0.35), (x) => {
        x.beginPath();
        rrect(x, 12, 12, BUN_W, BUN_H, BUN_H * 0.28);
        x.fill();
      });

  /** 筆の様子（BX, BY：穂の先・LIFT：持ち上げ 0〜1） */
  let BX = 0;
  let BY = 0;
  let LIFT = 1;
  const HOME_X = W + BL * 0.2;
  const HOME_Y = oy - D * 0.15;
  const brushAt = (t: number) => {
    const P0 = PATHS[0];
    const PL = PATHS[NSK - 1];
    if (t < TS[0]) {
      // 右上から、1 画目の入りへ
      const e = easeInOut(span(t, BRUSH_IN, TS[0]));
      BX = HOME_X + (P0.X[0] - HOME_X) * e;
      BY = HOME_Y + (P0.Y[0] - HOME_Y) * e - D * 0.06 * Math.sin(Math.PI * e);
      LIFT = 1 - smooth(span(t, TS[0] - 120, TS[0]));
      return;
    }
    if (t >= TE[NSK - 1]) {
      // 右上へ帰る
      const e = easeInOut(span(t, TE[NSK - 1], TE[NSK - 1] + BRUSH_OUT));
      BX = PL.X[PL.n - 1] + (HOME_X + BL * 0.3 - PL.X[PL.n - 1]) * e;
      BY = PL.Y[PL.n - 1] + (HOME_Y - D * 0.2 - PL.Y[PL.n - 1]) * e;
      LIFT = smooth(span(t, TE[NSK - 1], TE[NSK - 1] + 100));
      return;
    }
    let k = NSK - 1;
    while (k > 0 && t < TS[k]) k--;
    const P = PATHS[k];
    if (t <= TE[k]) {
      const j = reach(k, t);
      BX = P.X[j];
      BY = P.Y[j];
      LIFT = 0;
      return;
    }
    // 空中：画 k のおわりから、画 k+1 のはじめへ
    const N = PATHS[k + 1];
    const e = easeInOut(span(t, TE[k], TS[k + 1]));
    const ax = P.X[P.n - 1];
    const ay = P.Y[P.n - 1];
    const dist = Math.hypot(N.X[0] - ax, N.Y[0] - ay);
    BX = ax + (N.X[0] - ax) * e;
    BY = ay + (N.Y[0] - ay) * e - dist * 0.12 * Math.sin(Math.PI * e);
    LIFT = Math.sin(Math.PI * e) * Math.min(1, 0.35 + dist / D);
  };

  // ── 6. 飛ぶ半紙：横長の帯に切って、帯ごとに手前へ曲げる。少しずつ遠くへ（小さく）なりながら、上へ ──
  const NS = mini ? 12 : 44;
  const FY = new Float64Array(NS + 1); // 帯のさかいの、画面の y
  const FS = new Float64Array(NS + 1); // 大きさ（遠近）
  const FA = new Float64Array(NS + 1); // 曲がり（0〜）
  const F = 2.3 * Math.max(W, H);
  const DIRX = sd % 2 ? 1 : -1;
  let FX = W / 2; // 半紙のまん中の x
  let FROT = 0; // かたむき
  const flyAt = (u: number) => {
    const lift = H * (0.035 * smooth(u / 0.22) + 1.5 * u ** 1.85); // 上へ
    const away = F * 0.42 * smooth(u / 0.65); // 遠くへ
    const curl = 0.9 * smooth(u / 0.45) * (1 - 0.35 * smooth((u - 0.5) / 0.5)); // 下のはしが、手前へまるまる
    const tilt = 0.22 * smooth(u / 0.5); // 下が手前に来るように、かたむく
    let y = -lift;
    let z = -away;
    const dv = H / NS;
    for (let i = 0; i <= NS; i++) {
      if (i > 0) {
        const v = (i - 0.5) / NS;
        const a = tilt + curl * smooth((v - 0.35) / 0.65) ** 1.4;
        y += dv * Math.cos(a);
        z += dv * Math.sin(a);
        FA[i] = a;
      } else FA[i] = tilt;
      const s = F / (F - z);
      FS[i] = s;
      FY[i] = H / 2 + (y - H / 2) * s;
    }
    FX = W / 2 + DIRX * W * 0.06 * Math.sin(Math.PI * u) * u;
    FROT = DIRX * 0.06 * Math.sin(Math.PI * 1.2 * u) * smooth(u / 0.3);
  };

  // ── 7. 音 ──
  const notes: Note[] = [];
  notes.push({ t: BUN[1] - 20, n: -12, kind: "pluck", v: 0.55 });
  notes.push({ t: BUN[1] - 15, n: 7, kind: "box", v: 0.12 });
  for (let k = 0; k < NSK; k++) {
    notes.push({ t: Math.round(TS[k]), n: YUME[k].n, kind: "pluck", v: 0.34 });
    if (PATHS[k].len > D * 0.5) notes.push({ t: Math.round(TS[k] + 30), kind: "swish", v: 0.1 + (YUME[k].dry[1] > 0.6 ? 0.06 : 0) });
  }
  notes.push({ t: SEAL[1], n: 0, kind: "pop", v: 0.6 });
  notes.push({ t: SEAL[1] + 10, n: 12, kind: "box", v: 0.3 });
  notes.push({ t: BUN_OFF[0] + 40, kind: "swish", v: 0.12 });
  for (let i = 0; i < 8; i++) notes.push({ t: Math.round(COLOR[0] + 60 + i * 85), n: SCALE[i] + 12, kind: "box", v: 0.3 });
  notes.push({ t: FLY[0] + 60, kind: "swish", v: 0.34 });
  notes.push({ t: FLY[0] + 420, n: 24, kind: "bell", v: 0.22 });
  notes.push({ t: FLY[0] + 640, n: 19, kind: "bell", v: 0.16 });

  /** 置く（あとで setTransform でもどす） */
  const put = (ctx: CanvasRenderingContext2D, sp: Sprite, x: number, y: number, rot: number, s: number) => {
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (s !== 1) ctx.scale(s, s);
    ctx.drawImage(sp.c, -sp.ox, -sp.oy, sp.w, sp.h);
  };

  return {
    end: END,
    // カードの見本：8 色に染まった「夢」とはんこ
    preview: COLOR[1] + 20,
    notes,
    dispose() {
      for (const c of [...CACHE, GLYPH, GCOL, SHEET, TILE, SEAL_SP.c, BRUSH?.c, BRUSH_SH, BUNCHIN?.c, BUN_SH]) {
        if (!c) continue;
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END || t >= FLY[1]) return;
      const T = ctx.getTransform();

      // ── 飛ぶ半紙 ──
      if (t >= FLY[0]) {
        const u = span(t, FLY[0], FLY[1]);
        flyAt(u);
        const cyr = (FY[0] + FY[NS]) / 2;
        const outline = (dx: number, dy: number, grow: number) => {
          ctx.beginPath();
          for (let i = 0; i <= NS; i++) ctx.lineTo(FX + dx - (W * FS[i] * grow) / 2, FY[i] + dy);
          for (let i = NS; i >= 0; i--) ctx.lineTo(FX + dx + (W * FS[i] * grow) / 2, FY[i] + dy);
          ctx.closePath();
        };
        ctx.translate(FX, cyr);
        ctx.rotate(FROT);
        ctx.translate(-FX, -cyr);
        // 下のページに落ちるかげ（うき上がるほど、ずれて、うすく）
        const near = smooth(u / 0.25) * (1 - smooth(span(u, 0.35, 0.85)));
        if (near > 0.01 && !mini) {
          for (let j = 1; j <= 3; j++) {
            outline(S * 0.012 * j * (0.5 + near), S * 0.022 * j * (0.5 + near), 1);
            ctx.fillStyle = `rgba(31,37,71,${(0.045 * near).toFixed(3)})`;
            ctx.fill();
          }
        }
        ctx.imageSmoothingEnabled = true;
        const sh = SHEET.height / NS;
        for (let i = 0; i < NS; i++) {
          const y0 = FY[i];
          const y1 = FY[i + 1];
          if (y1 < -S * 0.2 || y0 > H + S * 0.2) continue;
          const s = (FS[i] + FS[i + 1]) / 2;
          const w = W * s;
          ctx.drawImage(SHEET, 0, i * sh, SHEET.width, sh, FX - w / 2, y0, w, y1 - y0 + 0.6);
          // 手前へまるまった所は、上からの光で少し明るく
          const lt = 0.16 * Math.sin(Math.max(0, (FA[i] + FA[i + 1]) / 2 - FA[0]));
          if (lt > 0.004) {
            ctx.fillStyle = `rgba(255,255,255,${lt.toFixed(3)})`;
            ctx.fillRect(FX - w / 2, y0, w, y1 - y0 + 0.6);
          }
        }
        // ふち（ページの白いカードの上でも、半紙の形がわかるように）と、下のはしの紙のあつみ
        outline(0, 0, 1);
        ctx.strokeStyle = "rgba(31,37,71,0.25)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setTransform(T);
        return;
      }

      // ── 半紙（画面いっぱい）──
      const ga = grainAt(t);
      if (ga < 1) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
      }
      if (ga > 0.01) {
        if (patCtx !== ctx) {
          pat = ctx.createPattern(TILE, "repeat");
          patCtx = ctx;
        }
        if (pat) {
          ctx.globalAlpha = ga;
          ctx.fillStyle = pat;
          ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = 1;
        }
      }

      // ── 字 ──
      if (t >= TE[NSK - 1]) {
        ctx.drawImage(GLYPH, gx0, gy0, GW, GH);
        if (t > COLOR[0]) {
          // 上から順に 8 色に（染まる所のさかいは、4 段でやわらかく）
          const e = easeInOut(span(t, COLOR[0], COLOR[1]));
          const soft = D * 0.08;
          const yb = oy + D * 0.02 + (D * 0.98 + soft) * e;
          for (let b = 0; b < 4; b++) {
            const top = b === 3 ? gy0 : Math.max(gy0, yb - soft * ((b + 1) / 4));
            const bot = Math.min(gy1, yb - soft * (b / 4));
            if (bot <= top) continue;
            ctx.save();
            ctx.beginPath();
            ctx.rect(gx0, top, GW, bot - top);
            ctx.clip();
            ctx.globalAlpha = (b + 1) / 4;
            ctx.drawImage(GCOL, gx0, gy0, GW, GH);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        }
      } else {
        for (let k = 0; k < NSK; k++) {
          if (t < TS[k]) break;
          const P = PATHS[k];
          if (t >= TE[k]) {
            ctx.drawImage(CACHE[k], P.x0, P.y0, P.x1 - P.x0, P.y1 - P.y0);
            continue;
          }
          // 書いているとちゅう：筆が通った所まで
          const j = reach(k, t);
          ctx.save();
          ctx.beginPath();
          stamps(ctx, P, j, pad);
          tip(ctx, P.X[j], P.Y[j], P.R[j], pad);
          ctx.clip();
          ctx.drawImage(CACHE[k], P.x0, P.y0, P.x1 - P.x0, P.y1 - P.y0);
          ctx.restore();
        }
      }

      // ── はんこ ──
      if (t >= SEAL[0]) {
        const p = span(t, SEAL[0], SEAL[1]);
        if (p < 1) {
          // 上からおりてくる（大きく・うすく → 紙について、こく）
          const e = easeOut(p, 2) * 0.35 + p * p * 0.65;
          const s = 1.55 - 0.55 * e;
          if (!mini) {
            ctx.globalAlpha = 0.18 * e;
            ctx.fillStyle = "#1f2547";
            ctx.translate(SEAL_X + SZ * 0.12 * (1 - e), SEAL_Y + SZ * 0.18 * (1 - e));
            ctx.rotate(SEAL_A);
            ctx.fillRect((-SZ / 2) * s, (-SZ / 2) * s, SZ * s, SZ * s);
            ctx.setTransform(T);
          }
          ctx.globalAlpha = 0.25 + 0.5 * e;
          put(ctx, SEAL_SP, SEAL_X, SEAL_Y - SZ * 0.3 * (1 - e), SEAL_A, s);
          ctx.setTransform(T);
          ctx.globalAlpha = 1;
        } else {
          put(ctx, SEAL_SP, SEAL_X, SEAL_Y, SEAL_A, 1);
          ctx.setTransform(T);
          // ついたときの、小さな輪
          const r = span(t, SEAL[1], SEAL[1] + 380);
          if (r < 1 && !mini) {
            ctx.strokeStyle = RED;
            ctx.globalAlpha = 0.5 * (1 - r);
            ctx.lineWidth = Math.max(1, SZ * 0.06) * (1 - r);
            ctx.beginPath();
            ctx.arc(SEAL_X, SEAL_Y, SZ * (0.75 + 0.6 * easeOut(r, 2)), 0, TAU);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
      }

      // ── 文鎮（置く・どける）──
      if (BUNCHIN && BUN_SH && t >= BUN[0] && t < BUN_OFF[1]) {
        const pin = easeOut(span(t, BUN[0], BUN[1]), 2.2);
        const up = easeInOut(span(t, BUN_OFF[0], BUN_OFF[1]));
        const land = 1 - pin;
        const h = land * 0.9 + up * 0.25; // 紙からの高さ
        const away = up * (BUN_Y + BUN_H * 3); // どけるとき、上へ
        const yy = BUN_Y - land * D * 0.06 - away;
        const s = 1 + 0.1 * h;
        ctx.globalAlpha = (0.55 - 0.35 * h) * smooth(pin * 3);
        ctx.drawImage(BUN_SH, BUN_X - (BUN_W + 24) / 2 + D * 0.012 + h * D * 0.03, BUN_Y - (BUN_H + 24) / 2 + D * 0.016 + h * D * 0.04 - away, BUN_W + 24, BUN_H + 24);
        ctx.globalAlpha = smooth(pin * 2.5);
        put(ctx, BUNCHIN, BUN_X, yy, 0, s);
        ctx.setTransform(T);
        ctx.globalAlpha = 1;
      }

      // ── 筆 ──
      if (BRUSH && BRUSH_SH && t >= BRUSH_IN && t < TE[NSK - 1] + BRUSH_OUT) {
        brushAt(t);
        const lift = LIFT;
        const hx = D * 0.02 + lift * D * 0.05;
        const hy = D * 0.03 + lift * D * 0.07;
        ctx.globalAlpha = 0.16 * (1 - 0.4 * lift);
        ctx.translate(BX + hx, BY + hy);
        ctx.rotate(BA + 0.06);
        ctx.drawImage(BRUSH_SH, -(BL * 0.1 + 4), -(BL + 4), BL * 0.2 + 8, BL + 8);
        ctx.setTransform(T);
        ctx.globalAlpha = 1;
        put(ctx, BRUSH, BX - lift * D * 0.01, BY - lift * D * 0.035, BA - 0.05 * lift, 1 + 0.05 * lift);
        ctx.setTransform(T);
      }
    },
  };
};
