/*
 * おまけの演出「ジグソー」：画面いっぱいの白紙に、細いパズルの線が走って、白紙がジグソーパズルになる。
 * ピースが少し浮いて（すき間に、かげ）、ななめの波で、くるんと裏返ると、裏は 8 色（赤＝ド … ピンク＝高いド。ななめの にじ）。
 * しろが、ぴょんとまん中へ。ピースは、ふわっと浮かんで、しろのまわりを うずをまいて回る（2 本のうで。どちらも内がわから にじの順）。
 * もどってくるとき、星のついた 1 まいだけ、しろの頭に「ぽこっ」。しろがそれを持って、ジャンプして、まん中の穴に「カチッ」。パズルのできあがり。
 * 光がさっと走って、ピースは、まん中から順に、ひらひら飛んでいって、下のページが見える。しろも、ぴょんと下りていく。
 * v0.46.0（2026-12-05 ユーザー「16 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜1000：パズルの線が、横と たてに、かわりばんこに走る（線の先に、小さな光）
 * - 990〜1560：ピースが少し浮く（まん中から）。1155〜2370：ななめの波で裏返る（色ごとに、ドレミファソラシド）
 * - 2250〜2560：しろが、下からまん中へ。2560〜3500：ピースが浮かんで、しろのまわりの うずへ（下の台も、すっと消える）
 * - 3950〜4860：ピースがもどってくる（まん中から順に）。4380：星の 1 まいが、しろの頭に、ぽこっ。穴には、白い点線
 * - 4700〜4960：しろがジャンプして、カチッ（4900）。4960〜5400：光が走る
 * - 5380〜6810：まん中から順に、ピースがひらひら飛んでいく。6450〜6950：しろが下りていく。7000 で終わり
 *
 * 作り：
 * - ピースの形は、はじめに 1 回だけ作る（となりのピースと同じ線を使う。でっぱりは 3 本のベジェ曲線。少しずつ形がちがう）。
 *   1 まいずつ Path2D にしておいて、毎こまは、うつす向き（回す・裏返す・大きさ）を変えて、ぬるだけ。裏のキャンバスは、しろの絵だけ
 * - 裏の色は、色ごとに 1 つのグラデーション（ピースのまん中が 0 の座標。左上が明るい）。ふちは、表はパズルの線の太さ・裏は画面の 1 点の細い線（軽い）
 * - 裏返すときは、ななめの波の向きにちぢめる（裏も、表と同じ形で描く。となりと、ぴったり合うように）。そのあいだ、すき間からは、少しくらい台が見える
 * - うずとのあいだは、しろからの角度と長さで動かす（いつも同じ向きに、半回り〜1 回り分）。ピースは、ちょうど 1 まいずつの場所（色の順）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、でっぱりの向きや形が変わる。終わったら dispose で、しろの絵のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hexRgb, lerp, rng, SCALE, smooth, span } from "./util";

const END = 7000;
const CUT: [number, number] = [150, 1000]; // パズルの線が走る
const CUT_LEN = 520; // 1 本の線が走る長さ
const LIFT0 = 990; // 少し浮く（線が走り終わってから）
const LIFT_SPREAD = 240;
const LIFT_LEN = 300;
const FLIP0 = 1200; // 裏返る
const FLIP_SPREAD = 760;
const FLIP_LEN = 360;
const IN: [number, number] = [2250, 2560]; // しろが来る
const FLOAT0 = 2560; // 浮かんで、輪へ
const FLOAT_SPREAD = 260;
const FLOAT_LEN = 640;
const BOARD: [number, number] = [2620, 3000]; // 台が消える
const ORB0 = 3460; // 輪の動きのもと（この時刻の角度が、slot の角度）
const RET0 = 3950; // もどってくる
const RET_SPREAD = 320;
const RET_LEN = 560;
const BONK = 4380; // しろの頭に、ぽこっ
const JUMP: [number, number] = [4700, 4960];
const FIT = 4900; // カチッ
const GLOW: [number, number] = [4960, 5400];
const FLY0 = 5380; // 飛んでいく
const FLY_SPREAD = 380;
const FLY_LEN = 1000;
const BYE: [number, number] = [6450, 6950];
const TAU = Math.PI * 2;
const INK = "#1f2547";
const inkA = (a: number) => `rgba(31,37,71,${clamp01(a).toFixed(3)})`;

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
/* しろのドット絵（kazaguruma.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const OUCH = ["....kwwwwkkwkkwk..", "....kwwwwPwwwwPk..", "....kwwwwwkkkkwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP_ROWS = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** 0・1 立つ（しっぽ 2 つ）・2 とぶ・3・4 ばんざい・5 いたっ */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...JUMP_ROWS],
  [...HEAD, ...YAY_A, ...LEGS_A],
  [...HEAD, ...YAY_B, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...OUCH, ...BODY, ...LEGS],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** 1 マス k 点のドット絵 */
function bake(rows: Rows, k: number, pal: Record<string, string>) {
  const c = canvas(Math.max(...rows.map((r) => r.length)) * k, rows.length * k);
  const x = c.getContext("2d");
  if (!x) return c;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const f = pal[row[i]];
      if (!f) continue;
      x.fillStyle = f;
      x.fillRect(i * k, j * k, k, k);
    }
  });
  return c;
}
/** 2 色を混ぜて #rrggbb に */
const mixH = (a: string, b: string, t: number) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${[0, 1, 2].map((i) => Math.round(lerp(x[i], y[i], clamp01(t)) * 255).toString(16).padStart(2, "0")).join("")}`;
};
/** 4 つの角の光 */
function twinkle(ctx: Ctx, x: number, y: number, r: number) {
  if (r < 0.4) return;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}
/** ベジェ曲線の上の点 */
const bez = (a: number, b: number, c: number, d: number, s: number) => {
  const m = 1 - s;
  return m * m * m * a + 3 * m * m * s * b + 3 * m * s * s * c + s * s * s * d;
};
/** パズルのでっぱり（長さ 1 の辺の上の 10 の点。u：辺にそって・v：直角に）。j：形のゆれ */
const TAB = 0.1;
const tabPts = (R: () => number, j: number) => {
  const q = () => (R() * 2 - 1) * j;
  const a = q();
  const b = q();
  const c = q();
  const d = q();
  const e = q();
  const t = TAB;
  return [0, 0, 0.2, a, 0.5 + b + d, -t + c, 0.5 - t + b, t + c, 0.5 - 2 * t + b - d, 3 * t + c, 0.5 + 2 * t + b - d, 3 * t + c, 0.5 + t + b, t + c, 0.5 + b + d, -t + c, 0.8, e, 1, 0];
};

/**
 * ピース：ます目の場所（c, r）・まん中（x, y）・形（path）・色（k）
 * ・浮く/裏返る/浮かぶ/もどる/飛ぶ 時刻のずれ・うずの中の場所（大きさ・角度・半径・回る速さ）・ゆれの種
 */
type Piece = {
  c: number;
  r: number;
  x: number;
  y: number;
  path: Path2D;
  k: number;
  lift: number;
  flip: number;
  fd: number;
  rd: number;
  yd: number;
  os: number;
  th: number;
  rad: number;
  om: number;
  m: number;
  spin: number;
  ph: number;
  dx: number;
  dy: number;
  fl: number;
  tw: number;
};

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 61) * 6389 + 173);

  // ── 1. ます目と、ピースの形 ──
  const target = mini ? S / 2.8 : S < 600 ? S / 5.3 : S / 6.2; // スマホは 5〜6 列・パソコンは 9〜12 列
  const cols = Math.max(mini ? 4 : 5, Math.min(mini ? 6 : 12, Math.round(W / target)));
  const pw = W / cols;
  const rows = Math.max(mini ? 3 : 4, Math.round(H / pw));
  const ph = H / rows;
  const PS = Math.min(pw, ph); // でっぱりの大きさのもと
  // となりあう辺：横の線（rows-1 本 × cols）・たての線（cols-1 本 × rows）。点は画面の座標
  const HE: number[][] = []; // HE[(r-1)*cols + c]：上の段と下の段のあいだ（左 → 右）
  const VE: number[][] = []; // VE[(c-1)*rows + r]：左と右のあいだ（上 → 下）
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / L;
    const uy = (y1 - y0) / L;
    const f = R0() < 0.5 ? -1 : 1;
    const T = tabPts(R0, 0.035);
    const P: number[] = [];
    for (let i = 0; i < 20; i += 2) {
      const u = T[i] * L;
      const v = T[i + 1] * PS * f;
      P.push(x0 + ux * u - uy * v, y0 + uy * u + ux * v);
    }
    return P;
  };
  for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) HE.push(edge(c * pw, r * ph, (c + 1) * pw, r * ph));
  for (let c = 1; c < cols; c++) for (let r = 0; r < rows; r++) VE.push(edge(c * pw, r * ph, c * pw, (r + 1) * ph));
  /** 辺を、path に足す（rev：逆向きに） */
  const addEdge = (p: Path2D, P: number[], ox: number, oy: number, rev: boolean) => {
    if (!rev)
      for (let s = 0; s < 3; s++) {
        const i = s * 6;
        p.bezierCurveTo(P[i + 2] - ox, P[i + 3] - oy, P[i + 4] - ox, P[i + 5] - oy, P[i + 6] - ox, P[i + 7] - oy);
      }
    else
      for (let s = 2; s >= 0; s--) {
        const i = s * 6;
        p.bezierCurveTo(P[i + 4] - ox, P[i + 5] - oy, P[i + 2] - ox, P[i + 3] - oy, P[i] - ox, P[i + 1] - oy);
      }
  };

  // ── 2. しろと、カチッとはめる 1 まい ──
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.0135 : 0.0105) * dpr));
  const CELL = cellPx / dpr;
  const JH = Math.max(CELL * 8, S * 0.105); // ジャンプの高さ（持ったピースの上に、穴が見えるくらい）
  // 穴の下に立つしろの頭の上で持って、ジャンプすると、ちょうど穴に入る所
  const HOLD = 19 * CELL + ph * 0.36; // 足から、持ったピースのまん中まで
  const PC = Math.floor((cols - 1) / 2 + (cols % 2 ? 0 : R0() < 0.5 ? 0 : 1));
  const PR = Math.max(0, Math.min(rows - 1, Math.round((H / 2 - (HOLD + JH) / 2) / ph - 0.5)));
  const FX = (PC + 0.5) * pw; // しろの立つ所
  const FY = (PR + 0.5) * ph + HOLD + JH;
  const CX = FX; // 輪のまん中（しろの体のまん中）
  const CY = FY - 9.5 * CELL;

  // ── 3. ピース ──
  const N = cols * rows;
  // うずの大きさ（たて長は、たてにのびた楕円）
  const EX = Math.min(CX, W - CX) * 0.86;
  const EY = Math.min(CY, H - CY) * 0.86;
  const DMAX = Math.hypot(Math.max(FX, W - FX), Math.max(FY - JH - HOLD, H - FY + JH + HOLD));
  const PIECES: Piece[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * pw;
      const y = (r + 0.5) * ph;
      const p = new Path2D();
      const x0 = c * pw - x;
      const y0 = r * ph - y;
      p.moveTo(x0, y0);
      if (r === 0) p.lineTo(x0 + pw, y0);
      else addEdge(p, HE[(r - 1) * cols + c], x, y, false);
      if (c === cols - 1) p.lineTo(x0 + pw, y0 + ph);
      else addEdge(p, VE[c * rows + r], x, y, false);
      if (r === rows - 1) p.lineTo(x0, y0 + ph);
      else addEdge(p, HE[r * cols + c], x, y, true);
      if (c === 0) p.lineTo(x0, y0);
      else addEdge(p, VE[(c - 1) * rows + r], x, y, true);
      p.closePath();
      // 色：ななめの にじ（左上が赤、右下がピンク。左上と右下のピースが、ちょうど 0 と 1）
      const dg = (c / Math.max(1, cols - 1) + r / Math.max(1, rows - 1)) / 2;
      const k = Math.min(7, Math.floor(dg * 8));
      const dc = Math.hypot(x - FX, y - (FY - HOLD - JH));
      const a = Math.atan2(y - CY, x - CX);
      PIECES.push({
        c,
        r,
        x,
        y,
        path: p,
        k,
        lift: LIFT0 + LIFT_SPREAD * (dc / DMAX) + 30 * R0(),
        flip: FLIP0 + FLIP_SPREAD * dg + 90 * (R0() - 0.5),
        fd: FLOAT_SPREAD * (dc / DMAX) + 40 * R0(),
        rd: RET_SPREAD * (dc / DMAX) + 30 * R0(),
        yd: FLY_SPREAD * (dc / DMAX) ** 0.9 + 50 * R0(),
        os: 0,
        th: 0,
        rad: 0,
        om: 0,
        m: 0,
        spin: (R0() - 0.5) * 1.6,
        ph: TAU * R0(),
        dx: Math.cos(a),
        dy: Math.sin(a),
        fl: (1.2 + 1.4 * R0()) * (R0() < 0.5 ? -1 : 1),
        tw: (R0() - 0.5) * 6,
      });
    }
  const P_I = PR * cols + PC; // カチッとはめる 1 まい
  const PP = PIECES[P_I];
  // うずの中の場所：2 本のうでの、うず巻き。どちらのうでも、内がわから赤 … ピンク（ピースを色の順にならべて、かわりばんこに）
  const OSC = mini ? 0.5 : Math.min(0.56, Math.max(0.4, (S * 0.125) / PS)); // うずの中の大きさ
  {
    const byColor = PIECES.map((_, i) => i).sort((a, b) => PIECES[a].k - PIECES[b].k || PIECES[a].r + PIECES[a].c - (PIECES[b].r + PIECES[b].c));
    const th0 = R0() * TAU;
    const nArm = [Math.ceil(N / 2), Math.floor(N / 2)];
    byColor.forEach((pi, j) => {
      const arm = j % 2;
      const q = Math.floor(j / 2) / Math.max(1, nArm[arm] - 1);
      const p = PIECES[pi];
      p.rad = lerp(0.3, 1, q ** 0.85);
      p.th = th0 + arm * Math.PI + q * Math.PI * 1.35;
      p.os = OSC * (0.78 + 0.32 * q); // 外ほど、大きく
      p.om = (0.95 - 0.35 * q) * (1 + 0.04 * (R0() - 0.5)); // 内がわほど、はやく回る（ラジアン / 秒）
    });
  }
  /** 輪の中の角度（t の時刻） */
  const orbA = (p: Piece, t: number) => p.th + (p.om * (t - ORB0)) / 1000;
  // うずをまく向き：いつも、回る向きに 0.5〜2.5 回り分（π）だけ進む
  for (const p of PIECES) {
    const a0 = Math.atan2((p.y - CY) / EY, (p.x - CX) / EX);
    const tEnd = FLOAT0 + p.fd + FLOAT_LEN;
    let d = orbA(p, tEnd) - a0;
    while (d < Math.PI * 0.5) d += TAU;
    while (d >= Math.PI * 2.5) d -= TAU;
    p.m = d - (orbA(p, tEnd) - a0); // 2π の倍数
  }

  // ── 4. パズルの線（走るとき用に、点にしておく）──
  type Line = { pts: number[]; t0: number };
  const LINES: Line[] = [];
  {
    const sample = (P: number[], out: number[], first: boolean) => {
      for (let s = 0; s < 3; s++) {
        const i = s * 6;
        for (let q = first && s === 0 ? 0 : 1; q <= 6; q++) {
          const u = q / 6;
          out.push(bez(P[i], P[i + 2], P[i + 4], P[i + 6], u), bez(P[i + 1], P[i + 3], P[i + 5], P[i + 7], u));
        }
        first = false;
      }
    };
    const nl = rows - 1 + cols - 1;
    let n = 0;
    // 横の線と、たての線を、かわりばんこに
    const hs = Array.from({ length: rows - 1 }, (_, i) => i + 1);
    const vs = Array.from({ length: cols - 1 }, (_, i) => i + 1);
    while (hs.length || vs.length) {
      for (const kind of [0, 1]) {
        const list = kind ? vs : hs;
        if (!list.length) continue;
        const i = list.splice(list.length > 1 && n % 2 ? list.length - 1 : 0, 1)[0];
        const pts: number[] = [];
        if (kind === 0) for (let c = 0; c < cols; c++) sample(HE[(i - 1) * cols + c], pts, c === 0);
        else for (let r = 0; r < rows; r++) sample(VE[(i - 1) * rows + r], pts, r === 0);
        LINES.push({ pts, t0: CUT[0] + ((CUT[1] - CUT_LEN - CUT[0]) * n) / Math.max(1, nl - 1) });
        n++;
      }
    }
  }
  const LW = Math.max(1.1, S * 0.0038); // パズルの線のはば

  // ── 5. 色 ──
  const BACK = dyes.map((d) => mixH(d, "#ffffff", 0.06));
  const EDGE = dyes.map((d) => mixH(d, INK, 0.34));
  const LIGHT = dyes.map((d) => mixH(d, "#ffffff", 0.45));
  const FRONT_EDGE = inkA(0.36);
  const BOARDC = mixH(env.paper, "#c3c8d8", 0.3);
  const STAR = new Path2D();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = PS * (i % 2 ? 0.11 : 0.25);
    if (i) STAR.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else STAR.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  STAR.closePath();

  // ── 6. しろ ──
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL));
  const shiro = (ctx: Ctx, k: number, x: number, y: number, flip = 1, rot = 0, sq = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(flip * (2 - sq), sq);
    ctx.drawImage(SHIRO[k], -9 * CELL, -19 * CELL, 18 * CELL, 19 * CELL);
    ctx.restore();
  };

  // ── 7. ピースの動き（t の時刻の、場所・回り・大きさ・裏返り・高さ）──
  let QX = 0;
  let QY = 0;
  let QS = 1; // 大きさ
  let QR = 0; // 回り
  let QF = 1; // 裏返り（1 表・-1 裏。あいだは、ちぢむ）
  let QZ = 0; // 高さ（0〜1）
  let QA = 1; // こさ
  let QU = 0; // ちぢめる向き（角度）
  const ell = (rad: number, a: number): [number, number] => [CX + Math.cos(a) * rad * EX, CY + Math.sin(a) * rad * EY];
  const toPolar = (x: number, y: number): [number, number] => {
    const nx = (x - CX) / EX;
    const ny = (y - CY) / EY;
    return [Math.hypot(nx, ny), Math.atan2(ny, nx)];
  };
  const state = (p: Piece, t: number) => {
    QX = p.x;
    QY = p.y;
    QS = 1;
    QR = 0;
    QF = 1;
    QZ = 0;
    QA = 1;
    QU = 0;
    // 浮く
    const lu = smooth(span(t, p.lift, p.lift + LIFT_LEN));
    QS = 1 - 0.045 * lu;
    QZ = 0.16 * lu;
    // 裏返る
    const fu = span(t, p.flip, p.flip + FLIP_LEN);
    if (fu > 0) {
      // 少し持ち上がって、波の前の線にそった軸で、くるん（ブラインドのように）
      QF = Math.cos(Math.PI * easeInOut(fu));
      QZ += 0.6 * Math.sin(Math.PI * fu);
      QS *= 1 + 0.16 * Math.sin(Math.PI * fu);
      QU = Math.PI / 4; // ななめの軸で（波の向きに、ちぢむ）
    }
    const isP = p === PP;
    // 浮かんで、輪へ
    const f0 = FLOAT0 + p.fd;
    if (t > f0) {
      const u = span(t, f0, f0 + FLOAT_LEN);
      const e = easeInOut(u);
      const [r0, a0] = toPolar(p.x, p.y);
      const a1 = orbA(p, t) + p.m;
      const rr = lerp(r0, p.rad, e) * (1 + 0.12 * Math.sin(Math.PI * e));
      const aa = lerp(a0, a1, e);
      [QX, QY] = ell(rr, aa);
      QS = lerp(0.955, p.os, e) * (1 + 0.16 * Math.sin(Math.PI * Math.min(1, u * 1.6)));
      QZ = lerp(0.16, 1, smooth(u * 1.8));
      QR = p.spin * e + 0.12 * Math.sin(t / 380 + p.ph) * e;
      QF = -Math.cos(0.4 * Math.sin(t / 300 + p.ph) * e);
      QU = aa + Math.PI / 2;
    }
    // もどる（P だけは、しろの頭へ → しろが、はめる）
    if (isP && t > RET0) {
      if (t < FIT) pState(t);
      else {
        QX = p.x;
        QY = p.y;
        QS = 1 + 0.06 * Math.sin(Math.PI * span(t, FIT, FIT + 160));
        QZ = 0;
        QR = 0;
        QF = -1;
        QU = 0;
      }
    }
    const r0t = RET0 + p.rd;
    if (t > r0t && !isP) {
      const u = span(t, r0t, r0t + RET_LEN);
      const e = easeInOut(u);
      const ao = orbA(p, r0t) + p.m;
      const [rg, ag0] = toPolar(p.x, p.y);
      let ag = ag0;
      while (ag - ao < Math.PI * 0.5) ag += TAU;
      while (ag - ao >= Math.PI * 2.5) ag -= TAU;
      const a = lerp(orbA(p, t) + p.m, ag, e);
      const rr = lerp(p.rad, rg, e) * (1 + 0.1 * Math.sin(Math.PI * e));
      [QX, QY] = ell(rr, a);
      if (u >= 1) {
        QX = p.x;
        QY = p.y;
      }
      const land = span(u, 0.82, 1);
      QS = lerp(p.os, 1, e) * (1 + 0.05 * Math.sin(Math.PI * land));
      QZ = 1 - smooth(u * 1.15);
      QR = (p.spin + 0.12 * Math.sin(t / 380 + p.ph)) * (1 - e);
      QF = -Math.cos(0.4 * Math.sin(t / 300 + p.ph) * (1 - e));
      QU = a + Math.PI / 2;
    }
    // 飛んでいく
    const y0 = FLY0 + p.yd;
    if (t > y0) {
      // ふわっと持ち上がってから、外へ。ひらひら（少しかたむく・回る）
      const u = (t - y0) / FLY_LEN;
      const dist = DMAX * (0.1 * u + 1.15 * u * u);
      const fall = S * 0.32 * u * u;
      const sw = Math.sin(p.ph + u * 6) * S * 0.04 * u;
      QX = p.x + p.dx * dist - p.dy * sw;
      QY = p.y + p.dy * dist + p.dx * sw + fall;
      QS = 1 + 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.3));
      QZ = Math.min(1, u * 3);
      QR = p.tw * 0.3 * u * u + p.spin * 0.4 * u;
      QF = -Math.cos(Math.sign(p.fl) * 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.2)));
      QU = Math.atan2(p.dy, p.dx) + Math.PI / 2;
      QA = 1 - smooth((u - 0.6) / 0.4);
    }
  };

  // P（カチッとはめる 1 まい）：輪から落ちて、しろの頭に → 持ち上げて → ジャンプして、穴へ
  const HX = FX;
  const HY = FY - 19 * CELL; // しろの頭の上
  const pState = (t: number) => {
    const p = PP;
    const [ox, oy] = ell(p.rad, orbA(p, RET0) + p.m);
    QU = 0;
    QZ = 1;
    QA = 1;
    if (t < BONK) {
      // 輪から、しろの頭へ（上へはねてから、落ちる）
      const u = span(t, RET0, BONK);
      QX = lerp(ox, HX, u);
      QY = lerp(oy, HY - ph * 0.3 * p.os, u) - Math.sin(Math.PI * u) * S * 0.12;
      QS = p.os;
      QR = (p.spin + 0.12 * Math.sin(t / 380 + p.ph)) * (1 - u) + 4 * u;
      QF = -1;
      return;
    }
    const sx = shiroY(t);
    if (t < JUMP[0]) {
      // ぽこっ：少しはねて、しろが持ち上げる
      const u = span(t, BONK, BONK + 220);
      const v = span(t, BONK + 160, JUMP[0] - 60);
      QX = HX;
      QY = lerp(HY - ph * 0.3 * p.os - Math.sin(Math.PI * u) * S * 0.06, sx - HOLD, smooth(v));
      QS = lerp(p.os, 0.9, smooth(v));
      QR = 4 * (1 - u) * (1 - smooth(u));
      QF = -1;
      return;
    }
    // ジャンプして、穴へ（カチッ）
    const v = span(t, JUMP[0] + 60, FIT);
    QX = lerp(HX, p.x, smooth(v));
    QY = lerp(sx - HOLD, p.y, smooth(v));
    const k = span(t, FIT, FIT + 160);
    QS = lerp(0.9, 1, smooth(v)) * (1 + 0.06 * Math.sin(Math.PI * k));
    QR = 0;
    QF = -1;
    QZ = 1 - smooth(span(t, FIT - 60, FIT + 60));
  };
  /** しろの足の高さ（ジャンプも入れて） */
  function shiroY(t: number) {
    const u = span(t, JUMP[0], JUMP[1]);
    return FY - JH * Math.sin(Math.PI * u) * (u > 0 && u < 1 ? 1 : 0);
  }

  // 裏の色：ふっくら見せるもよう（左上を明るく、右下を少しくらく）。ピースのまん中が 0 の座標で、色ごとに 1 つ（描くキャンバスごとに作る）
  const PUFFS = new WeakMap<Ctx, CanvasGradient[]>();
  const backFill = (ctx: Ctx, k: number) => {
    let gs = PUFFS.get(ctx);
    if (!gs) {
      gs = dyes.map((d) => {
        const g = ctx.createLinearGradient(-pw * 0.55, -ph * 0.55, pw * 0.55, ph * 0.55);
        g.addColorStop(0, mixH(d, "#ffffff", 0.36));
        g.addColorStop(0.42, mixH(d, "#ffffff", 0.1));
        g.addColorStop(0.62, mixH(d, "#ffffff", 0.06));
        g.addColorStop(1, mixH(d, INK, 0.12));
        return g;
      });
      PUFFS.set(ctx, gs);
    }
    return gs[k];
  };
  /** ピースを描く。face：0 かげ・1 ピース */
  let TM: DOMMatrix | null = null;
  const put = (ctx: Ctx, p: Piece, pass: number) => {
    if (!TM || QA <= 0.003) return;
    const s = QS;
    const fa = Math.max(0.12, Math.abs(QF));
    // 回して（QR）、QU の向きに fa だけちぢめる
    const cu = Math.cos(QU - QR);
    const su = Math.sin(QU - QR);
    const k = fa - 1;
    const m11 = 1 + k * cu * cu;
    const m12 = k * cu * su;
    const m22 = 1 + k * su * su;
    const cr = Math.cos(QR) * s;
    const sr = Math.sin(QR) * s;
    // M = R(QR)·S·A（A：ちぢめる）
    const a = cr * m11 - sr * m12;
    const b = sr * m11 + cr * m12;
    const c = cr * m12 - sr * m22;
    const d = sr * m12 + cr * m22;
    let x = QX;
    let y = QY;
    if (pass === 0) {
      x += S * (0.008 + 0.03 * QZ);
      y += S * (0.012 + 0.046 * QZ);
    }
    // 画面の外は描かない
    const ext = Math.max(pw, ph) * 0.75 * s;
    if (x < -ext || x > W + ext || y < -ext || y > H + ext) return;
    ctx.setTransform(TM.a * a + TM.c * b, TM.b * a + TM.d * b, TM.a * c + TM.c * d, TM.b * c + TM.d * d, TM.a * x + TM.c * y + TM.e, TM.b * x + TM.d * y + TM.f);
    if (pass === 0) {
      ctx.globalAlpha = QA * (0.1 + 0.08 * (1 - QZ)) * Math.min(1, QZ * 6) * (0.4 + 0.6 * fa);
      ctx.fillStyle = INK;
      ctx.fill(p.path);
      return;
    }
    ctx.globalAlpha = QA;
    const back = QF < 0;
    ctx.fillStyle = back ? (mini ? BACK[p.k] : backFill(ctx, p.k)) : env.paper;
    ctx.fill(p.path);
    // ふち：白い表は、パズルの線と同じ太さ。色の裏は、画面の 1 点の細い線（軽い）
    ctx.lineWidth = back ? 1 / (Math.abs(TM.a) * Math.max(0.3, s)) : LW / Math.max(0.3, s);
    ctx.strokeStyle = back ? EDGE[p.k] : FRONT_EDGE;
    ctx.stroke(p.path);
    // カチッとはめる 1 まいには、白い星
    if (p === PP && back) {
      ctx.fillStyle = "#ffffff";
      ctx.fill(STAR);
      ctx.lineWidth = LW / Math.max(0.3, s);
      ctx.strokeStyle = EDGE[p.k];
      ctx.stroke(STAR);
    }
    // 横を向くほど、くらく
    const dk = 1 - fa;
    if (dk > 0.04) {
      ctx.fillStyle = inkA(0.3 * dk);
      ctx.fill(p.path);
    }
  };

  // ── 8. 音 ──
  const notes: Note[] = [];
  LINES.forEach((l, i) => {
    if (i % 2 === 0 || i === LINES.length - 1) notes.push({ t: Math.round(l.t0 + CUT_LEN), n: [12, 14, 16, 19, 21, 24][Math.min(5, Math.floor((i / LINES.length) * 6))], kind: "chip", v: 0.12 });
  });
  notes.push({ t: CUT[0] + 10, kind: "swish", v: 0.18 });
  notes.push({ t: LIFT0 + 40, n: 7, kind: "pop", v: 0.3 });
  {
    // 色が出る：その色のピースが、はじめて裏返ったとき
    const first = new Array(8).fill(Infinity);
    for (const p of PIECES) first[p.k] = Math.min(first[p.k], p.flip + FLIP_LEN * 0.5);
    first.forEach((tt, k) => {
      if (Number.isFinite(tt)) notes.push({ t: Math.round(tt), n: SCALE[k], kind: "box", v: 0.42 });
    });
  }
  notes.push({ t: IN[0], n: 7, kind: "pluck", v: 0.3 });
  notes.push({ t: IN[1] - 20, n: 12, kind: "pluck", v: 0.34 });
  notes.push({ t: FLOAT0 + 20, kind: "swish", v: 0.4 });
  [0, 4, 7, 12, 16].forEach((n, i) => notes.push({ t: FLOAT0 + 260 + i * 90, n: n + 12, kind: "bell", v: 0.12 }));
  notes.push({ t: RET0 + 10, kind: "swish", v: 0.3 });
  for (let i = 0; i < 10; i++) notes.push({ t: Math.round(RET0 + RET_LEN * 0.85 + (RET_SPREAD * i) / 9), n: 24 - SCALE[i % 8], kind: "chip", v: 0.1 });
  notes.push({ t: BONK, n: 0, kind: "pop", v: 0.45 });
  notes.push({ t: BONK + 60, n: 19, kind: "chip", v: 0.16 });
  notes.push({ t: JUMP[0], n: 7, kind: "pluck", v: 0.34 });
  notes.push({ t: FIT, n: 12, kind: "pop", v: 0.55 });
  notes.push({ t: FIT + 10, n: 24, kind: "chip", v: 0.2 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: FIT + 60 + i * 50, n, kind: "box", v: 0.4 }));
  notes.push({ t: FIT + 80, n: 24, kind: "bell", v: 0.26 });
  notes.push({ t: FLY0 + 20, kind: "swish", v: 0.46 });
  [12, 11, 9, 7, 5, 4, 2, 0].forEach((n, i) => notes.push({ t: FLY0 + 120 + i * 100, n: n + 12, kind: "chip", v: 0.12 }));
  notes.push({ t: BYE[0] + 20, n: 12, kind: "pluck", v: 0.3 });
  notes.push({ t: BYE[0] + 240, n: 7, kind: "pluck", v: 0.22 });

  const ORDER = PIECES.map((_, i) => i);
  const ZS = new Float64Array(PIECES.length); // 描く順を決める高さ（毎こま使い回す）
  const FIRST = PIECES.reduce((m, p) => Math.min(m, p.lift), Infinity); // はじめに浮くピース

  return {
    end: END,
    // カードの見本：8 色のピースが、しろのまわりを回っているところ
    preview: 3700,
    notes,
    dispose() {
      for (const c of SHIRO) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= CUT[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      TM = ctx.getTransform();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.imageSmoothingEnabled = true;

      // ── パズルの線が走る（まだ 1 まいの紙）──
      if (t < FIRST) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = FRONT_EDGE;
        ctx.lineWidth = LW;
        ctx.beginPath();
        const heads: number[] = [];
        for (const l of LINES) {
          const u = span(t, l.t0, l.t0 + CUT_LEN);
          if (u <= 0) continue;
          const n = l.pts.length / 2;
          const f = easeInOut(u) * (n - 1);
          const i = Math.floor(f);
          ctx.moveTo(l.pts[0], l.pts[1]);
          for (let q = 1; q <= i; q++) ctx.lineTo(l.pts[q * 2], l.pts[q * 2 + 1]);
          if (i < n - 1) {
            const s = f - i;
            const hx = lerp(l.pts[i * 2], l.pts[i * 2 + 2], s);
            const hy = lerp(l.pts[i * 2 + 1], l.pts[i * 2 + 3], s);
            ctx.lineTo(hx, hy);
            heads.push(hx, hy, u);
          }
        }
        ctx.stroke();
        // 線の先の、小さな光
        if (!mini)
          for (let i = 0; i < heads.length; i += 3) {
            const a = Math.sin(Math.PI * heads[i + 2]);
            ctx.fillStyle = `rgba(255,255,255,${(0.95 * a).toFixed(3)})`;
            twinkle(ctx, heads[i], heads[i + 1], S * 0.022 * a + 1);
            ctx.fillStyle = `rgba(247,208,58,${(0.9 * a).toFixed(3)})`;
            twinkle(ctx, heads[i], heads[i + 1], S * 0.011 * a + 0.5);
          }
        return;
      }

      // ── パズルの台（すき間から見える、少しくらい紙）。ピースが浮かぶと、消える ──
      const bd = 1 - smooth(span(t, BOARD[0], BOARD[1]));
      if (bd > 0) {
        ctx.globalAlpha = bd;
        ctx.fillStyle = BOARDC;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
      // ── ピース ──
      // 高さの順に（低いものから）。P は、しろの手の中では、しろの上に
      const holding = t > RET0 && t < FIT;
      for (let i = 0; i < PIECES.length; i++) {
        const p = PIECES[i];
        if (p === PP && holding) ZS[i] = 2;
        else {
          state(p, t);
          ZS[i] = QZ + (QA < 1 ? 0.5 : 0);
        }
      }
      ORDER.sort((a, b) => ZS[a] - ZS[b] || a - b);
      for (let pass = 0; pass < 2; pass++) {
        for (const i of ORDER) {
          const p = PIECES[i];
          if (p === PP && holding) continue;
          state(p, t);
          if (pass === 0 && QZ < 0.01) continue;
          put(ctx, p, pass);
        }
        ctx.setTransform(TM);
        ctx.globalAlpha = 1;
      }

      // ── まだ空いている穴（P の形に、うすいかげと、白い点線）──
      const hole = span(t, RET0 + 260, RET0 + 520) * (1 - span(t, FIT - 80, FIT));
      if (hole > 0 && TM) {
        ctx.setTransform(TM.a, TM.b, TM.c, TM.d, TM.a * PP.x + TM.c * PP.y + TM.e, TM.b * PP.x + TM.d * PP.y + TM.f);
        ctx.globalAlpha = hole;
        ctx.fillStyle = inkA(0.16);
        ctx.fill(PP.path);
        ctx.setLineDash([LW * 2.6, LW * 2.2]);
        ctx.lineDashOffset = -t * 0.02;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = LW * 1.4;
        ctx.stroke(PP.path);
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.setTransform(TM);
      }
      // ── できあがりの光 ──
      const gl = span(t, GLOW[0], GLOW[1]);
      if (gl > 0 && gl < 1) {
        const bw = (W + H) * 0.14;
        const pos = lerp(-bw, W + H + bw, easeInOut(gl));
        const g = ctx.createLinearGradient(pos - bw, 0, pos + bw, 0);
        g.addColorStop(0, "rgba(255,255,255,0)");
        g.addColorStop(0.5, "rgba(255,255,255,0.62)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.transform(1, 0, -0.55, 1, 0.55 * H * 0.5, 0);
        ctx.fillStyle = g;
        ctx.fillRect(pos - bw, 0, bw * 2, H);
        ctx.restore();
      }

      // ── しろ ──
      if (t > IN[0] && t < BYE[1]) {
        const tk = Math.floor(t / 150) % 2;
        if (t < IN[1]) {
          // 下から、ぴょんとまん中へ
          const u = span(t, IN[0], IN[1]);
          const y = lerp(H + 4 * CELL, FY, u) - Math.sin(Math.PI * u) * S * 0.14;
          shiro(ctx, 2, FX, y);
        } else if (t < BONK) {
          const s = t - IN[1];
          shiro(ctx, s < 90 ? 0 : tk, FX, FY, 1, 0, s < 90 ? 0.88 : 1);
        } else if (t < JUMP[0]) {
          // ぽこっ（いたっ）→ 持ち上げる
          const s = t - BONK;
          const hold = s > 220;
          shiro(ctx, hold ? 3 + (Math.floor(t / 130) % 2) : 5, FX, FY, 1, hold ? 0 : 0.06 * Math.sin(s / 25) * (1 - s / 220), s < 120 ? 0.9 : 1);
          if (!mini && s < 520) {
            // 頭のまわりの、小さな星
            ctx.fillStyle = dyes[2];
            for (let j = 0; j < 3; j++) {
              const a = s / 140 + (j * TAU) / 3;
              twinkle(ctx, FX + Math.cos(a) * CELL * 7, FY - 20 * CELL + Math.sin(a) * CELL * 2, CELL * 1.6 * (1 - s / 520));
            }
          }
        } else if (t < BYE[0]) {
          const y = shiroY(t);
          const u = span(t, JUMP[0], JUMP[1]);
          const air = u > 0 && u < 1;
          shiro(ctx, air ? 3 : t < FIT + 600 ? 3 + (Math.floor(t / 170) % 2) : tk, FX, y, 1, 0, !air && t < JUMP[1] + 90 ? 0.9 : 1);
        } else {
          // ぴょんと、下へ
          const u = span(t, BYE[0], BYE[1]);
          const up = S * 0.1;
          const fall = H - FY + 22 * CELL;
          const a = 2 * (fall + up + Math.sqrt(up * (fall + up)) * 2);
          const v = Math.sqrt(2 * a * up);
          shiro(ctx, u < 0.45 ? 3 + (Math.floor(t / 130) % 2) : 2, FX + S * 0.06 * u, FY - v * u + 0.5 * a * u * u, 1, 0.2 * u * u);
        }
      }
      // P（しろが持っている・はめるとき）
      if (holding) {
        pState(t);
        put(ctx, PP, 1);
        ctx.setTransform(TM);
        ctx.globalAlpha = 1;
      }
      // カチッ（輪と、光）
      const kc = span(t, FIT - 20, FIT + 420);
      if (kc > 0 && kc < 1) {
        ctx.globalAlpha = 1 - kc;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1.5, S * 0.008) * (1 - kc) + 0.5;
        ctx.beginPath();
        ctx.ellipse(PP.x, PP.y, pw * (0.4 + 0.5 * easeOut(kc, 2)), ph * (0.4 + 0.5 * easeOut(kc, 2)), 0, 0, TAU);
        ctx.stroke();
        if (!mini) {
          ctx.beginPath();
          for (let j = 0; j < 8; j++) {
            const a = (j / 8) * TAU + 0.2;
            const r1 = Math.max(pw, ph) * (0.62 + 0.3 * easeOut(kc, 2));
            const r2 = r1 + Math.max(pw, ph) * 0.22 * (1 - kc);
            ctx.moveTo(PP.x + Math.cos(a) * r1, PP.y + Math.sin(a) * r1);
            ctx.lineTo(PP.x + Math.cos(a) * r2, PP.y + Math.sin(a) * r2);
          }
          ctx.strokeStyle = LIGHT[2];
          ctx.lineWidth = Math.max(1.5, S * 0.009);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // 輪を回っているあいだの、きらきら
      if (!mini && t > ORB0 - 200 && t < RET0 + 300) {
        const a = smooth(span(t, ORB0 - 200, ORB0 + 100)) * (1 - smooth(span(t, RET0, RET0 + 300)));
        for (let j = 0; j < 6; j++) {
          const u = (((t / 900 + j / 6) % 1) + 1) % 1;
          const [x, y] = ell(0.45 + 0.1 * j + 0.1 * u, (j * TAU) / 6 + t / 700);
          ctx.fillStyle = `rgba(255,255,255,${(0.9 * a * Math.sin(Math.PI * u)).toFixed(3)})`;
          twinkle(ctx, x, y, S * 0.02 * Math.sin(Math.PI * u));
        }
      }
    },
  };
};
