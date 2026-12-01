/*
 * おまけの演出「くしゃくしゃ」：画面いっぱいの白紙に、くしゃっ・くしゃっ・くしゃっと 3 回しわが入り（かげの線と、光の当たり方がちがう面）、
 * まん中へ向かって、くしゃくしゃに縮んでいく（ふちはぎざぎざに内がわへ。縮んだ所から下のページが見える）。
 * 丸い紙のボールになると、ぽんと少し上がってから床に落ちて、はねる。はねるたびに 8 色の小さな紙ふぶきがこぼれて、
 * ドレミファソラシドと 1 つずつ高い音（はねる間は、だんだん短く）。さいごは、ころころ転がって画面の外へ。何も残らない。
 * v0.41.0（2026-12-01 ユーザー「11 周目も足す」）→ おまけの演出。ひとこと「白紙がくしゃっと丸まって、ころがっていく」
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙
 * - 260・620・960：くしゃっ（しわが 3 回に分けて入る。そのたびに紙が少しふるえて、ふちが少しよれる）
 * - 1150〜2560：まん中へ向かって縮んで（少し回りながら）、丸い紙のボールになる（ふちはぎざぎざ。まん中へ集まる折り目のかげ。だんだん丸く、立体に）
 * - 2560〜2740：ボールが、ぽんと形をととのえる
 * - 2740〜：少し上がって、床へ落ちる。8 回はねる（はねる間はだんだん短く。ドレミファソラシド。はねるたびに紙ふぶき）
 * - 〜6950：はねながら・転がりながら（回りながら）画面の外へ。紙ふぶきも消えて、7300 で終わり
 *
 * 作り：
 * - しわは「くしゃくしゃにして、広げた紙」の形：画面にばらまいた点に高さ（大きなうねり＋点ごとのでこぼこ）をつけて、
 *   三角形でつなぐ（ドロネー三角形分割）。三角形ごとの向きと光（左上の手前から）で明るさを決め、辺に光の線とかげの線。
 *   はじめに 1 回だけ、画面の細かさ（100 万点まで）で絵にしておき、くしゃっのたびに、こく重ねる
 * - 縮むときは、ふちの点（画面の 4 つの辺の上の点）が、それぞれ少しずつちがう速さで、でこぼこの丸の上へ動く
 *   （まん中から遠い点ほど速く。とちゅうは、ふちが内がわへ折れこんで、ぎざぎざ）。
 *   その形で切りぬいて、しわの絵を小さく（少しねじって）置き、玉のような光とかげ・ふちのかげ・まん中へ集まる折り目を重ねる
 * - ボールは、同じ形・同じしわの絵を回して置く（光とかげは回さない）。はねる・転がる動きは式で決める（同じ時刻なら同じ絵）。
 *   転がる向きは、種で変わる（右か左）。裏で使うのは、しわの絵 1 まいだけ（終わったら dispose で 0 にする）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, fbm, hash, hexRgb, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const CRUNCH = [260, 620, 960]; // くしゃっ（しわが入る）
const CRUNCH_LEN = 150;
const COL0 = 1150; // 縮みはじめる
const COL1 = 2560; // 丸いボールになる
const TOSS = 2740; // 少し上がって、落ちはじめる
const FALL = 560; // 床に着くまで
const EXIT = 6950; // ここまでに、画面の外へ
const NHIT = 8; // はねる回数（ドレミファソラシド）
const REST = 0.7; // はね返りの強さ
const SQUASH = 95; // はねたときに、つぶれてもどるまで
const TAU = Math.PI * 2;
const INK = [31, 37, 71];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
const rgbaOf = (c: readonly number[], a: number) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp01(a).toFixed(3)})`;

/**
 * ドロネー三角形分割（Bowyer–Watson）。P = [x0, y0, x1, y1, …] → 三角形の頂点の番号 [a, b, c, …]（反時計まわりとは限らない）
 */
function delaunay(P0: readonly number[]) {
  const n = P0.length / 2;
  const P = P0.slice();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, P[2 * i]);
    x1 = Math.max(x1, P[2 * i]);
    y0 = Math.min(y0, P[2 * i + 1]);
    y1 = Math.max(y1, P[2 * i + 1]);
  }
  const d = Math.max(x1 - x0, y1 - y0) * 20;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  P.push(mx - d, my - d, mx, my + d, mx + d, my - d);
  let tris = [n, n + 1, n + 2];
  const ax = (i: number) => P[2 * i];
  const ay = (i: number) => P[2 * i + 1];
  for (let i = 0; i < n; i++) {
    const px = ax(i);
    const py = ay(i);
    const keep: number[] = [];
    const edges = new Map<number, number>(); // 辺（小さい番号 × 大きな数 ＋ 大きい番号）→ 出てきた回数
    const ends: number[] = [];
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t];
      const b = tris[t + 1];
      const c = tris[t + 2];
      // 外接円の中に点があるか
      const bx = ax(b) - ax(a);
      const by = ay(b) - ay(a);
      const cx = ax(c) - ax(a);
      const cy = ay(c) - ay(a);
      const dd = 2 * (bx * cy - by * cx);
      const ux = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / dd;
      const uy = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / dd;
      const qx = px - ax(a) - ux;
      const qy = py - ay(a) - uy;
      if (qx * qx + qy * qy < ux * ux + uy * uy) {
        for (const [u, v] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          const key = Math.min(u, v) * 100000 + Math.max(u, v);
          if (!edges.has(key)) ends.push(u, v);
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      } else keep.push(a, b, c);
    }
    for (let e = 0; e < ends.length; e += 2) {
      const u = ends[e];
      const v = ends[e + 1];
      if (edges.get(Math.min(u, v) * 100000 + Math.max(u, v)) === 1) keep.push(u, v, i);
    }
    tris = keep;
  }
  const out: number[] = [];
  for (let t = 0; t < tris.length; t += 3) if (tris[t] < n && tris[t + 1] < n && tris[t + 2] < n) out.push(tris[t], tris[t + 1], tris[t + 2]);
  return out;
}

// 光（左上の手前から）
const LX = -0.45;
const LY = -0.6;
const LZ = 0.66;
const LN = Math.hypot(LX, LY, LZ);

/**
 * しわの絵（くしゃくしゃにして、広げた紙）。q は細かさ（CSS px あたりの点の数）。
 * 画面にばらまいた点に、なめらかなむら＋ばらばらの高さをつけて、三角形でつなぐ（面ごとに向きが少しずつちがう）
 */
function makeWrinkles(W: number, H: number, q: number, paper: readonly number[], seed: number, mini: boolean) {
  const c = canvas(W * q, H * q);
  const x = c.getContext("2d");
  if (!x) return c;
  x.scale(q, q);
  const R = rng(seed);
  const S = Math.min(W, H);
  // 点：ずらした格子（ほとんどばらばら）＋ 画面のふちと角
  const sp = S * (mini ? 0.16 : 0.085);
  const P: number[] = [];
  const m = sp * 0.6; // 画面の少し外まで（ふちに三角形のすき間ができないように）
  for (let yy = -m; yy < H + m; yy += sp)
    for (let xx = -m; xx < W + m; xx += sp) P.push(xx + sp * (0.05 + 0.9 * R()), yy + sp * (0.05 + 0.9 * R()));
  const nb = Math.ceil((W + 2 * m) / sp);
  const nh = Math.ceil((H + 2 * m) / sp);
  for (let i = 0; i <= nb; i++) P.push(-m + ((W + 2 * m) * i) / nb, -m, -m + ((W + 2 * m) * i) / nb, H + m);
  for (let j = 1; j < nh; j++) P.push(-m, -m + ((H + 2 * m) * j) / nh, W + m, -m + ((H + 2 * m) * j) / nh);
  const n = P.length / 2;
  // 高さ：大きなうねり（なめらか）＋ 小さなでこぼこ（点ごと）
  const Z = new Float64Array(n);
  const o1 = R() * 50;
  const o2 = R() * 50;
  for (let i = 0; i < n; i++) {
    const u = P[2 * i] / (S * 0.42);
    const v = P[2 * i + 1] / (S * 0.42);
    Z[i] = S * (0.085 * (fbm(u + o1, v + o2) - 0.5) + 0.016 * (R() - 0.5));
  }
  const T = delaunay(P);
  const SHD = [112, 118, 150]; // かげの色（少し青い灰色）
  const BASE = paper.map((v) => v * 0.985);
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t];
    const b = T[t + 1];
    const cc = T[t + 2];
    const ux = P[2 * b] - P[2 * a];
    const uy = P[2 * b + 1] - P[2 * a + 1];
    const uz = Z[b] - Z[a];
    const vx = P[2 * cc] - P[2 * a];
    const vy = P[2 * cc + 1] - P[2 * a + 1];
    const vz = Z[cc] - Z[a];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    const lam = (nx * LX + ny * LY + nz * LZ) / nl / LN / (LZ / LN);
    const k = lam >= 1 ? Math.min(0.85, (lam - 1) * 2.4) : Math.min(0.5, (1 - lam) * 1.25);
    const to = lam >= 1 ? [255, 255, 255] : SHD;
    const col = `rgb(${BASE.map((v, i) => Math.round(v + (to[i] - v) * k)).join(",")})`;
    x.beginPath();
    x.moveTo(P[2 * a], P[2 * a + 1]);
    x.lineTo(P[2 * b], P[2 * b + 1]);
    x.lineTo(P[2 * cc], P[2 * cc + 1]);
    x.closePath();
    x.fillStyle = col;
    x.fill();
    // となりの三角形とのすき間が見えないように、同じ色でふちどる
    x.strokeStyle = col;
    x.lineWidth = 0.7;
    x.stroke();
  }
  // 折り目の線（三角形の辺。光の線と、かげの線）
  x.lineJoin = "round";
  x.beginPath();
  for (let t = 0; t < T.length; t += 3) {
    x.moveTo(P[2 * T[t]], P[2 * T[t] + 1]);
    x.lineTo(P[2 * T[t + 1]], P[2 * T[t + 1] + 1]);
    x.lineTo(P[2 * T[t + 2]], P[2 * T[t + 2] + 1]);
    x.closePath();
  }
  x.save();
  x.translate(-0.6, -0.6);
  x.strokeStyle = "rgba(255,255,255,0.35)";
  x.lineWidth = 0.9;
  x.stroke();
  x.restore();
  x.strokeStyle = rgbaOf(INK, 0.06);
  x.lineWidth = 0.8;
  x.stroke();
  return c;
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const R = rng((env.seed + 17) * 6967 + 101);
  const sd = Math.abs(Math.round(env.seed));
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const PAPER = hexRgb(env.paper).map((v) => v * 255);

  // ── 1. ボールの大きさと、縮む先（画面のまん中の少し上）──
  const RB = Math.max(6, Math.min(S * 0.15, 112)); // ボールの半径
  const CX = W / 2;
  const CY = H * 0.46;
  const SIG = Math.min(1, (1.3 * RB) / (S / 2)); // ボールになったときの、しわの絵の大きさ（ボールの中が、しわの絵の外にならないように）

  // ── 2. ふちの点（画面の 4 つの辺の上。角もふくむ）と、ボールになったときの位置（でこぼこの丸）──
  const N = mini ? 48 : 120;
  const per = 2 * (W + H);
  const QX: number[] = [];
  const QY: number[] = [];
  {
    const sides: [number, number, number, number][] = [
      [0, 0, W, 0],
      [W, 0, W, H],
      [W, H, 0, H],
      [0, H, 0, 0],
    ];
    for (const [ax, ay, bx, by] of sides) {
      const len = Math.hypot(bx - ax, by - ay);
      const n = Math.max(2, Math.round((N * len) / per));
      for (let i = 0; i < n; i++) {
        QX.push(ax + ((bx - ax) * i) / n - CX);
        QY.push(ay + ((by - ay) * i) / n - CY);
      }
    }
  }
  const NP = QX.length;
  const FX = new Float64Array(NP); // ボールのふち（まん中から）
  const FY = new Float64Array(NP);
  const DL = new Float64Array(NP); // 動きはじめのおくれ（0〜0.32）
  const JR = new Float64Array(NP); // とちゅうのぎざぎざ（中へ・よこへ）
  const JT = new Float64Array(NP);
  const RQ = new Float64Array(NP); // まん中から遠い点ほど、速く縮む（早く丸くなるように）
  const p1 = R() * TAU;
  const p2 = R() * TAU;
  const p3 = R() * TAU;
  for (let i = 0; i < NP; i++) {
    const a = Math.atan2(QY[i], QX[i]);
    const r = RB * (1 + 0.07 * Math.sin(3 * a + p1) + 0.05 * Math.sin(5 * a + p2) + 0.03 * Math.sin(9 * a + p3) + 0.05 * (hash(i, sd + 3) - 0.5));
    FX[i] = Math.cos(a) * r;
    FY[i] = Math.sin(a) * r;
    DL[i] = 0.26 * (0.8 * (0.5 + 0.5 * Math.sin(a * 4 + p2) * Math.cos(a * 7 + p1)) + 0.2 * hash(i * 7 + 1, sd + 11));
    // ぎざぎざは、となりの点と少しにている（とげとげにならないように）
    JR[i] = 0.65 * (0.5 + 0.5 * Math.sin(a * 6 + p3) * Math.cos(a * 11 + p1)) + 0.35 * hash(i * 3 + 2, sd + 5);
    JT[i] = (hash(i * 5 + 4, sd + 7) - 0.5) * 2;
    RQ[i] = Math.pow(Math.hypot(QX[i], QY[i]) / (S / 2), 0.5);
  }
  // まん中へ集まる折り目（ふちの点の番号）
  const NF = mini ? 0 : 13;
  const FOLD = Array.from({ length: NF }, (_, j) => Math.floor(((j + 0.5 * hash(j, sd + 21)) / NF) * NP) % NP);

  // ── 3. ボールの動き：少し上がって落ちる → 8 回はねる（はね返るたびに REST 倍）→ 転がる ──
  const floorY = H - Math.max(5, Math.min(H * 0.035, 34)); // 床（ボールの下が着く所）
  const yF = floorY - RB;
  const v0 = -S * 0.55; // 上がるはやさ（px/秒）
  const tf = FALL / 1000;
  const G = (2 * (yF - CY - v0 * tf)) / (tf * tf); // 重さ（px/秒²）
  const HIT = new Float64Array(NHIT); // はねる時刻
  const UP = new Float64Array(NHIT); // はね返るはやさ
  const POW = new Float64Array(NHIT); // はねる強さ（はじめ＝1）
  {
    const v1 = v0 + G * tf;
    let v = v1;
    HIT[0] = TOSS + FALL;
    for (let k = 0; k < NHIT; k++) {
      POW[k] = v / v1;
      UP[k] = REST * v;
      if (k + 1 < NHIT) HIT[k + 1] = HIT[k] + ((2 * UP[k]) / G) * 1000;
      v = UP[k];
    }
  }
  const DIRX = sd % 2 ? 1 : -1; // 転がっていく向き
  // よこの動き：はねているあいだはゆっくり、さいごは速く転がって、EXIT に画面の外へ
  const XD = DIRX * (W / 2 + RB * 1.5);
  const XT = (EXIT - TOSS) / 1000;
  const xAt = (tt: number) => CX + XD * (tt / XT) ** 1.8;
  const vxAt = (tt: number) => (1.8 * XD * (Math.max(0.001, tt) / XT) ** 0.8) / XT;
  /** ボールの、このこまの様子（BX, BY：まん中・BT：回った角度・BSX, BSY：つぶれ） */
  let BX = CX;
  let BY = CY;
  let BT = 0;
  let BSX = 1;
  let BSY = 1;
  const ball = (t: number) => {
    BX = CX;
    BY = CY;
    BT = 0;
    BSX = 1;
    BSY = 1;
    // 形をととのえる「ぽん」
    const pon = Math.sin(Math.PI * span(t, COL1 - 90, COL1 + 170));
    BSX = BSY = 1 + 0.06 * pon;
    if (t < TOSS) return;
    const tt = (t - TOSS) / 1000;
    BX = xAt(tt);
    BT = (BX - CX) / RB;
    if (t < HIT[0]) {
      BY = CY + v0 * tt + 0.5 * G * tt * tt;
      // 落ちるときは、少したてにのびる
      const st = clamp01((BY - CY) / (yF - CY)) * 0.06;
      BSX = 1 - st;
      BSY = 1 + st;
      return;
    }
    let k = NHIT - 1;
    while (k > 0 && t < HIT[k]) k--;
    const tk = (t - HIT[k]) / 1000;
    const air = k + 1 < NHIT ? UP[k] * tk - 0.5 * G * tk * tk : 0;
    BY = yF - Math.max(0, air);
    // はねた直後は、つぶれて、もどる（下は床についたまま）
    const gap = k + 1 < NHIT ? HIT[k + 1] - HIT[k] : SQUASH * 2;
    const sq = 0.24 * POW[k] * Math.sin(Math.PI * clamp01((t - HIT[k]) / Math.min(SQUASH, gap * 0.8)));
    BSX = 1 + sq;
    BSY = 1 - sq;
    BY += RB * sq;
  };

  // ── 4. 紙ふぶき（はねるたびに、床から。はねた音の色が多めで、8 色）──
  const NCK = Array.from({ length: NHIT }, (_, k) => (mini ? Math.max(2, 5 - (k >> 1)) : Math.max(6, Math.round(18 - k * 1.6))));
  let NC = 0;
  for (const n of NCK) NC += n;
  const CT = new Float64Array(NC); // こぼれる時刻
  const CX0 = new Float64Array(NC);
  const CY0 = new Float64Array(NC);
  const CVX = new Float64Array(NC);
  const CVY = new Float64Array(NC);
  const CK = new Float64Array(NC);
  const CG = new Float64Array(NC);
  const CW = new Float64Array(NC);
  const CH = new Float64Array(NC);
  const CR0 = new Float64Array(NC);
  const CSP = new Float64Array(NC);
  const CFL = new Float64Array(NC);
  const CFP = new Float64Array(NC);
  const CSW = new Float64Array(NC);
  const CSF = new Float64Array(NC);
  const CC = new Uint8Array(NC);
  {
    let i = 0;
    for (let k = 0; k < NHIT; k++) {
      ball(HIT[k]);
      const px = BX;
      const pw = Math.sqrt(POW[k]);
      for (let j = 0; j < NCK[k]; j++, i++) {
        const a = -Math.PI / 2 + (R() - 0.5) * 2.2 - DIRX * 0.15;
        const sp = S * (0.45 + 0.6 * R()) * (0.45 + 0.55 * pw);
        CT[i] = HIT[k];
        CX0[i] = px + (R() - 0.5) * RB * 1.2;
        CY0[i] = floorY - RB * 0.15 * R();
        CVX[i] = Math.cos(a) * sp + vxAt((HIT[k] - TOSS) / 1000) * 0.5;
        CVY[i] = Math.sin(a) * sp;
        CK[i] = 2.3 + 1.4 * R();
        CG[i] = CK[i] * S * (0.18 + 0.12 * R());
        CW[i] = S * (0.016 + 0.01 * R()) * (mini ? 1.4 : 1);
        CH[i] = CW[i] * (0.45 + 0.25 * R());
        CR0[i] = R() * TAU;
        CSP[i] = (R() - 0.5) * 10;
        CFL[i] = 6 + 8 * R();
        CFP[i] = R() * TAU;
        CSW[i] = S * (0.006 + 0.014 * R());
        CSF[i] = 2 + 3 * R();
        CC[i] = j % 2 === 0 ? k : (k + 1 + j) % 8;
      }
    }
  }
  const CP = Array.from({ length: 8 }, () => [] as number[]);

  // ── 5. しわの絵（はじめに 1 回だけ。画面の細かさで、100 万点まで）──
  const q = Math.max(0.5, Math.min(dpr, Math.sqrt(1.0e6 / (W * H))));
  const TEX = makeWrinkles(W, H, q, PAPER, env.seed * 131 + 7, mini);

  // ── 6. 音：くしゃっ（風の音）×3、縮むあいだも。ボールになると「ぽん」。はねるたびにドレミファソラシド。
  //    転がっていくと、ころころ（高い音を 2 つ）と、風の音 ──
  const notes: Note[] = [];
  CRUNCH.forEach((c, i) => notes.push({ t: c, kind: "swish", v: 0.22 + i * 0.05 }));
  [COL0 + 60, COL0 + 560, COL0 + 1060].forEach((c, i) => notes.push({ t: c, kind: "swish", v: 0.34 - i * 0.06 }));
  notes.push({ t: COL1 - 40, n: 7, kind: "pop", v: 0.45 });
  for (let k = 0; k < NHIT; k++) {
    notes.push({ t: Math.round(HIT[k]), n: SCALE[k], kind: "box", v: 0.5 - k * 0.02 });
    if (k < 2) notes.push({ t: Math.round(HIT[k]), n: SCALE[k] - 12, kind: "pop", v: 0.32 - k * 0.1 });
  }
  const last = HIT[NHIT - 1];
  [19, 16, 19, 24].forEach((n, i) => notes.push({ t: Math.round(last + 260 + i * 170), n, kind: "box", v: 0.14 }));
  notes.push({ t: Math.round(last + 500), kind: "swish", v: 0.16 });

  // ── 7. このこまの形 ──
  const PX = new Float64Array(NP); // ふちの点（画面）
  const PY = new Float64Array(NP);
  /** しわの入り方（0〜1。3 回で入る）と、ふちのよれ */
  const crunchAt = (t: number) => {
    let a = 0;
    CRUNCH.forEach((c) => {
      a += easeOut(span(t, c, c + CRUNCH_LEN), 2);
    });
    return a / CRUNCH.length;
  };
  /** 縮み方（0〜1） */
  const collapseAt = (t: number) => 0.05 * crunchAt(t) + 0.95 * easeInOut(span(t, COL0, COL1));
  /** ふるえ（くしゃっのとき） */
  const shake = (t: number) => {
    let s = 0;
    for (const c of CRUNCH) {
      const u = (t - c) / 130;
      if (u > 0 && u < 1) s += Math.sin(u * Math.PI * 5) * (1 - u);
    }
    return s;
  };

  return {
    end: END,
    // カードの見本：くしゃくしゃに縮んでいくところ（まわりに下のページが見える）
    preview: 1880,
    notes,
    dispose() {
      TEX.width = 0;
      TEX.height = 0;
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      const T = ctx.getTransform();
      if (t <= CRUNCH[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      const wr = crunchAt(t); // しわのこさ
      const E = collapseAt(t);
      ball(t);
      const sh = shake(t) * S * 0.006;
      const cx = BX + sh;
      const cy = BY + sh * 0.6;
      // まるめるときに、紙ごと少し回る（ボールになってからは、転がって回る）
      const tw0 = DIRX * 0.25 * smooth(E);
      const cs = Math.cos(BT + tw0);
      const sn = Math.sin(BT + tw0);
      // ふちの点（まん中から → 回して → つぶして → 画面へ）
      let rsum = 0;
      for (let i = 0; i < NP; i++) {
        const e = clamp01((E - DL[i]) / (1 - DL[i]));
        const g = 1 - (1 - easeInOut(e)) ** RQ[i];
        const bump = 4 * e * (1 - e);
        let x = QX[i] + (FX[i] - QX[i]) * g;
        let y = QY[i] + (FY[i] - QY[i]) * g;
        const d = Math.hypot(x, y) || 1;
        // とちゅうのぎざぎざ（ふちが内がわへ折れこむ・少しよこへ）
        const jr = -JR[i] * 0.11 * bump * Math.min(d, S * 0.5);
        const jt = JT[i] * 0.012 * bump * Math.min(d, S * 0.5);
        x += (x / d) * jr - (y / d) * jt;
        y += (y / d) * jr + (x / d) * jt;
        rsum += Math.hypot(x, y);
        PX[i] = cx + (x * cs - y * sn) * BSX;
        PY[i] = cy + (x * sn + y * cs) * BSY;
      }
      const reff = rsum / NP; // いまの、だいたいの大きさ（半径）
      const ballk = smooth(span(E, 0.35, 1)); // 玉らしさ
      const ring = () => {
        ctx.beginPath();
        ctx.moveTo(PX[0], PY[0]);
        for (let i = 1; i < NP; i++) ctx.lineTo(PX[i], PY[i]);
        ctx.closePath();
      };

      // ── 床のかげ（ボールが落ちはじめてから）──
      if (t > TOSS - 150 && !mini) {
        const hN = clamp01((yF - BY) / (yF - CY + 1));
        const a = smooth((t - TOSS + 150) / 350) * 0.18 * (1 - 0.75 * hN);
        if (a > 0.005) {
          ctx.fillStyle = rgbaOf(INK, a);
          ctx.beginPath();
          ctx.ellipse(BX, floorY + RB * 0.04, RB * (1 - 0.45 * hN), RB * 0.17 * (1 - 0.4 * hN), 0, 0, TAU);
          ctx.fill();
        }
      }
      // ── 紙のかげ（ページから少しうき上がる）──
      const lift = t < COL0 ? 0 : smooth(E / 0.4) * (1 - smooth(span(t, TOSS, TOSS + 300)));
      if (lift > 0.01 && !mini) {
        ctx.save();
        ctx.translate(S * 0.01, S * 0.02);
        ring();
        ctx.fillStyle = rgbaOf(INK, 0.08 * lift);
        ctx.fill();
        ctx.restore();
      }

      // ── 紙（切りぬいて、しわの絵・玉の光とかげ・ふちのかげ）。縮みはじめる前は、画面いっぱいなので切りぬかない ──
      const full = t < COL0;
      ctx.save();
      if (!full) {
        ring();
        ctx.clip();
      }
      ctx.fillStyle = env.paper;
      ctx.fillRect(0, 0, W, H);
      if (wr > 0.001) {
        // しわの絵：縮むにつれて小さく、少しねじる
        const sg = 1 - (1 - SIG) * easeInOut(E);
        const tw = tw0 + DIRX * 0.12 * smooth(E);
        ctx.globalAlpha = wr;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "medium";
        ctx.translate(cx, cy);
        ctx.scale(BSX, BSY);
        ctx.rotate(BT + tw);
        ctx.scale(sg, sg);
        ctx.translate(-CX, -CY);
        ctx.drawImage(TEX, 0, 0, W, H);
        ctx.setTransform(T);
        ctx.globalAlpha = 1;
      }
      if (ballk > 0.001) {
        // 玉の光（左上）とかげ（右下）。回さない
        const r = reff * Math.max(BSX, BSY);
        const g = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.05, cx - r * 0.1, cy - r * 0.1, r * 1.25);
        g.addColorStop(0, `rgba(255,255,255,${(0.5 * ballk).toFixed(3)})`);
        g.addColorStop(0.35, "rgba(255,255,255,0)");
        g.addColorStop(0.62, rgbaOf(INK, 0.04 * ballk));
        g.addColorStop(1, rgbaOf(INK, 0.32 * ballk));
        ctx.fillStyle = g;
        ctx.fillRect(cx - r * 1.4, cy - r * 1.4, r * 2.8, r * 2.8);
      }
      // ふちのかげ（ふちが、まるまって立ち上がる）
      const rim = full ? 0 : smooth(E / 0.25);
      if (rim > 0.01) {
        ring();
        ctx.strokeStyle = rgbaOf(INK, 0.14 * rim);
        ctx.lineWidth = Math.max(2, Math.min(reff * 0.16, S * 0.035)) * rim;
        ctx.lineJoin = "round";
        ctx.stroke();
      }
      // まん中へ集まる折り目のかげ（縮んでいるあいだ）
      const fa = 0.2 * Math.sin(Math.PI * clamp01((E - 0.03) / 0.9));
      if (NF && fa > 0.01 && !full) {
        ctx.beginPath();
        for (const i of FOLD) {
          const vx = PX[i] - cx;
          const vy = PY[i] - cy;
          const z = (hash(i, 31) - 0.5) * 0.16;
          ctx.moveTo(PX[i], PY[i]);
          ctx.lineTo(cx + vx * 0.68 - vy * z, cy + vy * 0.68 + vx * z);
          ctx.lineTo(cx + vx * 0.42 + vy * z * 0.8, cy + vy * 0.42 - vx * z * 0.8);
          ctx.lineTo(cx + vx * 0.2, cy + vy * 0.2);
        }
        ctx.strokeStyle = rgbaOf(INK, fa);
        ctx.lineWidth = Math.max(1, S * 0.003);
        ctx.stroke();
      }
      ctx.restore();
      // 紙のふち（ページの白いカードの上でも、紙の形がわかるように）
      if (!full && E > 0.01) {
        ring();
        ctx.strokeStyle = rgbaOf(INK, 0.2 * smooth(E / 0.1));
        ctx.lineWidth = 1;
        ctx.lineJoin = "round";
        ctx.stroke();
      }

      // ── 紙ふぶき ──
      if (t > HIT[0]) {
        for (const a of CP) a.length = 0;
        const fadeAll = 1 - smooth(span(t, END - 500, END - 60));
        for (let i = 0; i < NC; i++) {
          const tp = (t - CT[i]) / 1000;
          if (tp <= 0) continue;
          const ek = 1 - Math.exp(-CK[i] * tp);
          const x = CX0[i] + (CVX[i] * ek) / CK[i] + CSW[i] * Math.sin(CSF[i] * tp + CFP[i]) * smooth(tp / 0.4);
          const y = CY0[i] + (CG[i] / CK[i]) * tp + ((CVY[i] - CG[i] / CK[i]) * ek) / CK[i];
          if (y > H + CW[i] * 2) continue;
          const th = CR0[i] + CSP[i] * tp;
          const fl = Math.cos(CFL[i] * tp + CFP[i]);
          const hw = (CW[i] / 2) * (0.25 + 0.75 * Math.abs(fl));
          const hh = CH[i] / 2;
          const c = Math.cos(th);
          const s = Math.sin(th);
          CP[CC[i]].push(x - hw * c + hh * s, y - hw * s - hh * c, x + hw * c + hh * s, y + hw * s - hh * c, x + hw * c - hh * s, y + hw * s + hh * c, x - hw * c - hh * s, y - hw * s + hh * c);
        }
        ctx.globalAlpha = fadeAll;
        for (let c = 0; c < 8; c++) {
          const a = CP[c];
          if (!a.length) continue;
          ctx.beginPath();
          for (let j = 0; j < a.length; j += 8) {
            ctx.moveTo(a[j], a[j + 1]);
            ctx.lineTo(a[j + 2], a[j + 3]);
            ctx.lineTo(a[j + 4], a[j + 5]);
            ctx.lineTo(a[j + 6], a[j + 7]);
            ctx.closePath();
          }
          ctx.fillStyle = dyes[c];
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    },
  };
};
