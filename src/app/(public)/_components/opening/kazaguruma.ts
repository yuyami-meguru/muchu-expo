/*
 * おまけの演出「かざぐるま」：画面いっぱいの白紙から、まん中の正方形をはさみで切りぬくと、まわりの紙がはらりと落ちて、下のページが見える。
 * 正方形の紙に、角からまん中へ 4 本の切りこみ（チョキ）。角を 1 つずつ、まん中へくるんと曲げると（裏の色が見える）、
 * 表も色に染まって、8 色のかざぐるまになる（曲げて・染まって、で 2 音ずつ。ドレミファソラシド）。
 * しろが、ぼうを持って下から来て、まん中をピンでとめる。風がふくと、ゆっくり、だんだん速く回りだして、色紙のかけらがとぶ。
 * さいごは、しろをぶら下げたまま、ふわっとうき上がって、空の遠くへ飛んでいく。
 * v0.43.0（2026-12-02 ユーザー「13 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。180〜900：はさみが、まん中の正方形のまわりを、ぐるっと切る（切りくずが少しとぶ）
 * - 930〜1580：まわりの紙が、はらりと下へ落ちる（下のページが見える）。正方形の紙は、少しうき上がって、まん中に残る
 * - 1030〜1350：角からまん中へ、切る所の点線。1370〜1925：小さなはさみが 4 つ、順に切りこみを入れる（切れた角が少しうく）
 * - 1950〜3520：角を 1 つずつ（320 ミリ秒ごと）、まん中へくるんと曲げる。裏の色（赤・黄・水色・紫）が見えて、
 *   とまると、曲がった所から表へ色がうつる（オレンジ・緑・青・ピンク）。となりの角の上に、少し重なる
 * - 3440〜3860：しろが、ぼうを持って下から来る。3520〜3960：かざぐるまが、ぼうの先へ上がる（少しななめを向く）。4010：ピン（丸い玉）をぽん
 * - 4030〜：風の線。4130〜：ゆっくり回りはじめて、1.6 秒かけて速くなる（1 秒に 3.7 回まで）。4830〜：羽根の先から、色紙のかけら
 * - 5600〜5990：少し下がって（ため）から、〜7020：しろをぶら下げて、ななめ上の空へ。小さくなって消える。7300 で終わり
 *
 * 作り：
 * - 羽根 1 まいは、切りこみを入れた正方形の 4 分の 1（三角形）。角へ向かう線にそって、円い筒に巻くように曲げる（紙の長さは変わらない。
 *   角がまん中を少しこえて、とまる形を式で決めた）。平らな所・表が見える所・裏が見える所の 3 つの面にして、
 *   曲がり方で変わる明るさを、色のうつり変わり 1 本ずつで描く。3D で回して（かざぐるまの回転・かたむき）、遠近をつけて画面に写す
 * - 速く回るときの、ぶれ：かざぐるまを裏のキャンバスに 1 回描いて、少し右・少し左へ回したものを半分ずつのこさで重ねる。
 *   角度を半分にしながら 2〜3 回くり返す（4〜8 まい重ねたのと同じ。描くのは 1 回なので軽い）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、左右が入れかわる（回る向き・飛んでいく向き）・かけらの飛び方が変わる
 * - 裏で使うキャンバス：ぶれの下がき 2 まい（合わせて 160 万点まで）と、しろ・玉・かげの小さな絵。終わったら dispose で 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hexRgb, lerp, mixHex, rgba, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const CUT: [number, number] = [180, 900]; // 正方形を切りぬく
const DROP: [number, number] = [930, 1580]; // まわりの紙が落ちる
const CREASE: [number, number] = [1030, 1350]; // 切る所の点線
const SLIT0 = 1370; // はじめの切りこみ
const SLIT_GAP = 125;
const SLIT_LEN = 180;
const FOLD0 = 1950; // はじめの角を曲げる
const FOLD_GAP = 320;
const FOLD_LEN = 610;
const STICK: [number, number] = [3440, 3860]; // しろが、ぼうを持って来る
const RAISE: [number, number] = [3520, 3960]; // かざぐるまが、ぼうの先へ
const PIN = 4010; // ピンでとめる
const SPIN0 = 4130; // 回りはじめる
const SPIN_UP = 1.6; // いちばん速くなるまで（秒）
const OMEGA = 23; // いちばん速いときの、回る速さ（ラジアン/秒）
const FLY: [number, number] = [5800, 7020]; // 飛んでいく
const TAU = Math.PI * 2;
const INK = "#1f2547";
const WHITE = [255, 255, 255];

// 角の曲がり方（まん中から角まで＝ 1 として）。円い筒に巻くように曲がって、角がまん中にとどく
const BR = 0.104; // 曲がりの半径
const BD = 0.5; // 曲がりすぎ（π より、これだけ多く曲がって、角が下がる）
const OV = 0.05; // 角は、まん中を少しこえる（重なる）
const TH1 = Math.PI + BD;
const BL = BR * TH1; // 曲がる所の長さ
const D0 = (BR * Math.sin(BD) + (1 - BL) * Math.cos(BD) - OV) / (1 + Math.cos(BD)); // 曲がりはじめ
const SLIT = 0.2; // 切りこみの、まん中がわの終わり
const FOC = 3.6; // カメラまで

type Rows = readonly string[];
/* しろのドット絵（secret-jump.tsx・parapara.ts と同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BLINK = ["....kwwwwkkwkkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const HANG_TOP = ["...kkwwwwwkwwkwkk.", "...kkwwwwPwwwwPkk.", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const HANG_L1 = [".....kk....kk.....", "....k.....k.......", ".................."];
const HANG_L2 = ["......kk....kk....", "......k....k......", ".................."];
/** 0・1 立つ（しっぽ 2 つ）・2 まばたき・3・4 ぶら下がる（足 2 つ） */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_A, ...BLINK, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_A, ...HANG_TOP, ...HANG_L1],
  [...HEAD, ...TAIL_B, ...HANG_TOP, ...HANG_L2],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** 3×3 の行列のかけ算（B のあとに A） */
const mul3 = (A: readonly number[], B: readonly number[]) => {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]);
  return o;
};
const rotZ = (a: number) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const rotY = (a: number) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const rotX = (a: number) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];

const inkA = (a: number) => `rgba(31,37,71,${clamp01(a).toFixed(3)})`;

/** はさみ（先が右。(x, y) は刃の合わさる所）。op：ひらき具合 0〜1、L：刃の長さ */
function scissors(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, op: number, L: number, col: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.translate(-0.5 * L, 0);
  ctx.lineJoin = "round";
  for (const sg of [-1, 1]) {
    ctx.save();
    ctx.scale(1, sg);
    ctx.rotate(0.07 + 0.27 * op);
    // 持つ所
    ctx.strokeStyle = col;
    ctx.lineWidth = 0.1 * L;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-0.5 * L, -0.13 * L);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-0.72 * L, -0.2 * L, 0.22 * L, 0.14 * L, 0.25, 0, TAU);
    ctx.stroke();
    // 刃
    ctx.beginPath();
    ctx.moveTo(-0.1 * L, 0.065 * L);
    ctx.lineTo(0.68 * L, 0.055 * L);
    ctx.quadraticCurveTo(0.93 * L, 0.04 * L, L, -0.015 * L);
    ctx.lineTo(-0.1 * L, -0.055 * L);
    ctx.closePath();
    ctx.fillStyle = "#e3e9f4";
    ctx.fill();
    ctx.strokeStyle = inkA(0.6);
    ctx.lineWidth = Math.max(0.8, L * 0.025);
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 0.055 * L, 0, TAU);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.restore();
}

/** 飛びちるもの（切りくず・色紙のかけら） */
type Bit = { t0: number; x: number; y: number; vx: number; vy: number; s: number; rot: number; sp: number; fl: number; c: number; life: number; k: number; g: number };

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const sd = Math.abs(Math.round(env.seed));
  const R = rng((env.seed + 29) * 8123 + 317);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const mir = sd % 2 === 0; // 左右を入れかえる（回る向きも、飛んでいく向きも逆になる）

  // ── 1. 大きさと場所 ──
  const D = mini ? Math.min(W * 0.4, H * 0.4) : Math.min(W * 0.43, H * 0.3); // 回るときの、まん中から先まで
  const KA = 1.28; // 折っているときは、少し大きく
  const SC0 = D * KA;
  const A0 = SC0 / Math.SQRT2; // 正方形の一辺の半分
  const CX = W / 2;
  const CYA = mini ? H * 0.5 : H * 0.465; // 折る所
  const CYB = mini ? H * 0.44 : Math.max(D * 1.1, H * (H > W ? 0.375 : 0.36)); // 回る所
  const cellPx = Math.max(1, Math.round(D * 0.0205 * dpr)); // しろの 1 マスの、画面の点の数
  const CELL = cellPx / dpr;
  const LS = Math.min(D * 2, H * 0.95 - CYB - 7.2 * CELL); // ぼうの長さ（まん中から、しろの手まで）

  // ── 2. 色と光 ──
  const PAPER = hexRgb(env.paper).map((v) => v * 255);
  const DYE = dyes.map((c) => hexRgb(c).map((v) => v * 255));
  /** 羽根 b の、裏（曲げると見える）と表の色 */
  const BACKC = [0, 1, 2, 3].map((b) => DYE[2 * b]);
  const FRONTC = [0, 1, 2, 3].map((b) => DYE[2 * b + 1]);
  const ln = Math.hypot(0.42, 0.62, 0.66);
  const LX = ((mir ? 1 : -1) * 0.42) / ln;
  const LY = -0.62 / ln;
  const LZ = 0.66 / ln;
  /** かげの色（同じ色のまま、赤み・紫みによせて暗く。黄色が緑っぽくにごらないように） */
  const darkOf = (c: readonly number[]) => [c[0] * 0.66, c[1] * 0.52, c[2] * 0.55 + 18];
  const PAPERD = [116, 120, 150];
  const BACKD = BACKC.map(darkOf);
  const FRONTD = FRONTC.map(darkOf);
  /** 色 c に、明るさ f（1 がふつう）をつける。d はかげの色 */
  const lit = (c: readonly number[], d: readonly number[], f: number) => {
    const m = f < 1 ? Math.min(0.75, (1 - f) * 0.56) : Math.min(0.36, (f - 1) * 0.34);
    const r = f < 1 ? d : WHITE;
    return `rgb(${Math.round(c[0] + (r[0] - c[0]) * m)},${Math.round(c[1] + (r[1] - c[1]) * m)},${Math.round(c[2] + (r[2] - c[2]) * m)})`;
  };
  const EDGE = Math.max(0.8, D * 0.006); // 紙のふちの線の太さ

  // ── 3. 羽根の形 ──
  // 羽根 b：角の切りこみの線を u、それに直角で羽根の中へ向かう線を v とすると、(0,0)・(1,0)・(0,1) の三角形（1 ＝ まん中から角まで）。
  // u が D0 をこえた所が、筒に巻くように曲がる（u が同じ所は、同じ高さ・同じ向き）
  const UX = [0, 1, 2, 3].map((b) => Math.cos(-Math.PI / 4 + (b * Math.PI) / 2));
  const UY = [0, 1, 2, 3].map((b) => Math.sin(-Math.PI / 4 + (b * Math.PI) / 2));
  const VX = UY; // U を -90 度まわした向き
  const VY = UX.map((v) => -v);
  const NA = mini ? 8 : 14; // 曲がる所を、いくつの帯に分けるか
  const ST = new Float64Array(NA + 2); // 帯のさかいの s（NA+1 番目は、角の先）
  for (let j = 0; j <= NA; j++) ST[j] = D0 + (BL * j) / NA;
  ST[NA + 1] = 1;
  const PX = [0, 1, 2, 3].map(() => new Float64Array(NA + 2)); // さかいの、まん中からの長さ（u の向き）
  const PZ = [0, 1, 2, 3].map(() => new Float64Array(NA + 2)); // 高さ
  const PTH = new Float64Array(4); // 曲がった角度（全部で）
  const PP = new Float64Array(4).fill(-1); // いまの曲がり方（0〜1）
  const WIPE = new Float64Array(4); // 表の染まり方（0〜1）
  const SLT = new Float64Array(4); // 切りこみの進み（0〜1）
  /** 羽根 b を、曲がり方 p にする */
  const bend = (b: number, p: number) => {
    if (PP[b] === p) return;
    PP[b] = p;
    const th = TH1 * p;
    PTH[b] = th;
    const k = th / BL;
    const X = PX[b];
    const Z = PZ[b];
    for (let j = 0; j <= NA; j++) {
      const d = ST[j] - D0;
      X[j] = D0 + (k < 1e-4 ? d : Math.sin(k * d) / k);
      Z[j] = k < 1e-4 ? 0 : (1 - Math.cos(k * d)) / k;
    }
    const l = 1 - D0 - BL;
    X[NA + 1] = X[NA] + Math.cos(th) * l;
    Z[NA + 1] = Z[NA] + Math.sin(th) * l;
  };
  const tFold = (b: number): [number, number] => [FOLD0 + b * FOLD_GAP, FOLD0 + b * FOLD_GAP + FOLD_LEN];
  const tSlit = (k: number) => SLIT0 + k * SLIT_GAP;
  const pose = (t: number) => {
    for (let b = 0; b < 4; b++) {
      const [f0, f1] = tFold(b);
      // 切りこみが入ると、角が少しうく
      const lift = 0.05 * easeOut(span(t, tSlit(b) + SLIT_LEN, tSlit(b) + SLIT_LEN + 240), 2);
      bend(b, lerp(lift, 1, easeInOut(span(t, f0, f1))));
      WIPE[b] = easeOut(span(t, f1 - 150, f1 + 330), 1.5);
      SLT[b] = easeInOut(span(t, tSlit(b), tSlit(b) + SLIT_LEN));
    }
  };

  // ── 4. かざぐるまを描く（点を 3D で回して、遠近をつけて画面へ）──
  const AX = new Float64Array(NA + 2);
  const AY = new Float64Array(NA + 2);
  const BX = new Float64Array(NA + 2);
  const BY = new Float64Array(NA + 2);
  let M: readonly number[] = rotZ(0);
  let OX = 0;
  let OY = 0;
  let SC = 1;
  let QX = 0;
  let QY = 0;
  /** かざぐるまの点 (x, y, z) を、画面へ（結果は QX, QY） */
  const proj = (x: number, y: number, z: number) => {
    const k = (FOC / (FOC - (M[6] * x + M[7] * y + M[8] * z))) * SC;
    QX = OX + (M[0] * x + M[1] * y + M[2] * z) * k;
    QY = OY + (M[3] * x + M[4] * y + M[5] * z) * k;
  };
  /** 羽根 b の、曲がる所の点を全部、画面へ（A：切りこみのふち、B：外のふち） */
  const projBlade = (b: number) => {
    const X = PX[b];
    const Z = PZ[b];
    for (let j = 0; j <= NA + 1; j++) {
      const ux = UX[b] * X[j];
      const uy = UY[b] * X[j];
      const v = 1 - ST[j];
      proj(ux, uy, Z[j]);
      AX[j] = QX;
      AY[j] = QY;
      proj(ux + VX[b] * v, uy + VY[b] * v, Z[j]);
      BX[j] = QX;
      BY[j] = QY;
    }
  };
  const FB = new Float64Array(8); // 平らな所の 4 つの角
  /** 羽根 b の、平らな所（(0,0)・(D0,0)・(D0,1-D0)・(0,1)）を、画面へ */
  const projBase = (b: number) => {
    proj(0, 0, 0);
    FB[0] = QX;
    FB[1] = QY;
    proj(UX[b] * D0, UY[b] * D0, 0);
    FB[2] = QX;
    FB[3] = QY;
    proj(UX[b] * D0 + VX[b] * (1 - D0), UY[b] * D0 + VY[b] * (1 - D0), 0);
    FB[4] = QX;
    FB[5] = QY;
    proj(VX[b], VY[b], 0);
    FB[6] = QX;
    FB[7] = QY;
  };
  /** 四角を、いまの道に足す（まわる向きをそろえる。重なっても、うすい所ができないように） */
  const addQuad = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    const ar = (x2 - x0) * (y3 - y1) - (x3 - x1) * (y2 - y0);
    c.moveTo(x0, y0);
    if (ar >= 0) {
      c.lineTo(x1, y1);
      c.lineTo(x2, y2);
      c.lineTo(x3, y3);
    } else {
      c.lineTo(x3, y3);
      c.lineTo(x2, y2);
      c.lineTo(x1, y1);
    }
    c.closePath();
  };
  const WSOFT = 0.17; // 染まる所のさかいの、ぼかし
  /** 羽根 b の表の、u の所の染まり方（0〜1）。曲がった所（裏の色のそば）から、向こうの切りこみへ染まっていく */
  const wiped = (b: number, u: number) => (WIPE[b] <= 0 ? 0 : WIPE[b] >= 1 ? 1 : smooth((u - (D0 + BR) + WIPE[b] * (D0 + BR + WSOFT)) / WSOFT));
  /** 羽根 b の表の、u の所の色（明るさ f） */
  const frontAt = (b: number, u: number, f: number) => {
    const m = wiped(b, u);
    if (m <= 0) return lit(PAPER, PAPERD, f);
    if (m >= 1) return lit(FRONTC[b], FRONTD[b], f);
    return lit(
      PAPER.map((v, i) => v + (FRONTC[b][i] - v) * m),
      PAPERD.map((v, i) => v + (FRONTD[b][i] - v) * m),
      f,
    );
  };
  const GO = new Float64Array(NA + 2); // さかいの、色の変わる向きの位置
  const FACE = new Int8Array(NA + 1); // 帯の向き（1 表・-1 裏）
  let N2 = 0; // 面の向きの、画面の手前への長さ（マイナスなら裏が見える）
  let LAM = 0; // 光の当たり方（1 がふつう）
  /** 羽根 b の、曲がりはじめから角度 a だけ曲がった所の、面の向きと光（結果は N2, LAM） */
  const normal = (b: number, a: number) => {
    // u の向きに -sin、z の向きに cos
    const nu = -Math.sin(a);
    const nz = Math.cos(a);
    const wx = UX[b] * nu;
    const wy = UY[b] * nu;
    N2 = M[6] * wx + M[7] * wy + M[8] * nz;
    LAM = ((M[0] * wx + M[1] * wy + M[2] * nz) * LX + (M[3] * wx + M[4] * wy + M[5] * nz) * LY + N2 * LZ) / LZ;
  };
  /** さかい j の色 */
  const colAt = (b: number, j: number, face: number) => {
    normal(b, (PTH[b] * Math.min(j, NA)) / NA);
    if (face < 0) return lit(BACKC[b], BACKD[b], -LAM);
    return frontAt(b, PX[b][j], LAM);
  };
  /**
   * 羽根 b の、曲がる所を描く（表が見える所・裏が見える所を、それぞれ 1 まいずつ。明るさは、曲がる向きに変わる色で）。
   * edge は紙のふちの線のこさ。ds は画面の細かさ（0 より大きければ、ぼやけたかげをつける。かげのずれは、画面の点で決める）
   */
  const drawFlap = (c: CanvasRenderingContext2D, b: number, edge: number, ds: number) => {
    projBlade(b);
    const vl = Math.hypot(BX[0] - AX[0], BY[0] - AY[0]) || 1;
    const gx = (BY[0] - AY[0]) / vl;
    const gy = -(BX[0] - AX[0]) / vl;
    for (let j = 0; j <= NA + 1; j++) GO[j] = AX[j] * gx + AY[j] * gy;
    for (let j = 0; j <= NA; j++) {
      normal(b, j < NA ? (PTH[b] * (j + 0.5)) / NA : PTH[b]);
      FACE[j] = N2 > 0 ? 1 : -1;
    }
    for (let j0 = 0; j0 <= NA; ) {
      let j1 = j0 + 1;
      while (j1 <= NA && FACE[j1] === FACE[j0]) j1++;
      const len = GO[j1] - GO[j0];
      let fill: string | CanvasGradient = colAt(b, (j0 + j1) >> 1, FACE[j0]);
      if (Math.abs(len) > 0.6) {
        const g = c.createLinearGradient(AX[j0], AY[j0], AX[j0] + gx * len, AY[j0] + gy * len);
        let last = 0;
        for (let j = j0; j <= j1; j++) {
          last = Math.max(last, clamp01((GO[j] - GO[j0]) / len));
          g.addColorStop(last, colAt(b, j, FACE[j0]));
        }
        fill = g;
      }
      c.beginPath();
      c.moveTo(AX[j0], AY[j0]);
      for (let j = j0 + 1; j <= j1; j++) c.lineTo(AX[j], AY[j]);
      for (let j = j1; j >= j0; j--) c.lineTo(BX[j], BY[j]);
      c.closePath();
      c.fillStyle = fill;
      if (ds > 0 && j0 > 0) {
        // 裏が見える所の、下に落ちるかげ（角の高さで、ずれとぼけが変わる）
        const up = Math.max(0, PZ[b][NA + 1] - 0.03);
        const k = SC * ds;
        c.shadowColor = inkA(0.36 - 0.18 * smooth(up / 0.4));
        c.shadowBlur = k * (0.05 + 0.12 * up);
        c.shadowOffsetX = k * (0.018 + 0.13 * up);
        c.shadowOffsetY = k * (0.028 + 0.2 * up);
        c.fill();
        c.shadowColor = "rgba(0,0,0,0)";
        c.shadowBlur = c.shadowOffsetX = c.shadowOffsetY = 0;
      } else c.fill();
      if (edge > 0) {
        // となりの面とのすき間が見えないように、同じ色でふちどる
        c.strokeStyle = fill;
        c.lineWidth = 0.8;
        c.stroke();
        c.strokeStyle = inkA(edge);
        c.lineWidth = EDGE;
        c.beginPath();
        if (SLT[b] >= 1) {
          c.moveTo(AX[j0], AY[j0]);
          for (let j = j0 + 1; j <= j1; j++) c.lineTo(AX[j], AY[j]);
        }
        c.moveTo(BX[j0], BY[j0]);
        for (let j = j0 + 1; j <= j1; j++) c.lineTo(BX[j], BY[j]);
        c.stroke();
      }
      j0 = j1;
    }
  };
  const SA = new Float64Array((NA + 2) * 4); // かげの点（帯のさかいごとに、切りこみのふち x, y・外のふち x, y）
  /** 羽根 b の曲がった所が、紙に落とすかげ（速く回るとき。ぼかさない、軽いもの） */
  const flapShadow = (c: CanvasRenderingContext2D, b: number) => {
    const wx = M[0] * LX + M[3] * LY + M[6] * LZ;
    const wy = M[1] * LX + M[4] * LY + M[7] * LZ;
    const wz = Math.max(0.3, M[2] * LX + M[5] * LY + M[8] * LZ);
    const X = PX[b];
    const Z = PZ[b];
    c.beginPath();
    for (let j = 0; j <= NA + 1; j++) {
      const z = (Math.max(0, Z[j]) / wz) * 0.7;
      const v = 1 - ST[j];
      const x = UX[b] * X[j] - z * wx;
      const y = UY[b] * X[j] - z * wy;
      proj(x, y, 0);
      SA[4 * j] = QX;
      SA[4 * j + 1] = QY;
      proj(x + VX[b] * v, y + VY[b] * v, 0);
      SA[4 * j + 2] = QX;
      SA[4 * j + 3] = QY;
      if (j > 0) addQuad(c, SA[4 * j - 4], SA[4 * j - 3], SA[4 * j], SA[4 * j + 1], SA[4 * j + 2], SA[4 * j + 3], SA[4 * j - 2], SA[4 * j - 1]);
    }
    c.fillStyle = inkA(0.14);
    c.fill();
  };
  /** かざぐるま全体。edge：ふちの線のこさ。ds：画面の細かさ（0 なら、かげは軽いもの） */
  const drawWheel = (c: CanvasRenderingContext2D, edge: number, ds: number) => {
    c.lineJoin = "round";
    c.lineCap = "round";
    const f0 = (M[2] * LX + M[5] * LY + M[8] * LZ) / LZ;
    for (let b = 0; b < 4; b++) {
      projBase(b);
      let fill: string | CanvasGradient = frontAt(b, 0, f0);
      if (WIPE[b] > 0 && WIPE[b] < 1) {
        // 染まっているとちゅう：曲がった所から、向こうの切りこみへ
        const g = c.createLinearGradient(FB[2], FB[3], FB[0], FB[1]);
        for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, frontAt(b, D0 * (1 - i / 6), f0));
        fill = g;
      }
      c.beginPath();
      addQuad(c, FB[0], FB[1], FB[2], FB[3], FB[4], FB[5], FB[6], FB[7]);
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = fill;
      c.lineWidth = 0.8;
      c.stroke();
      if (edge > 0) {
        c.strokeStyle = inkA(edge);
        c.lineWidth = EDGE;
        c.beginPath();
        c.moveTo(FB[4], FB[5]);
        c.lineTo(FB[6], FB[7]);
        if (SLT[(b + 3) % 4] >= 1) {
          proj(VX[b] * SLIT, VY[b] * SLIT, 0);
          c.lineTo(QX, QY);
        }
        c.stroke();
      }
    }
    // 曲がっていない羽根 → 曲がった羽根（折った順に、上へ重なる）
    for (let k = 0; k < 2; k++)
      for (let b = 0; b < 4; b++) {
        if (PP[b] > 0.08 !== (k === 1)) continue;
        if (k === 1 && ds <= 0) flapShadow(c, b);
        drawFlap(c, b, edge, ds);
      }
  };

  // ── 5. 回る角度と、かざぐるまの場所・向き ──
  const spinA = OMEGA / (3 * SPIN_UP * SPIN_UP);
  const phiAt = (t: number) => {
    let a = -0.2 * easeInOut(span(t, RAISE[0] + 120, SPIN0));
    const s = (t - SPIN0) / 1000;
    if (s > 0) a += s < SPIN_UP ? spinA * s * s * s : spinA * SPIN_UP ** 3 + OMEGA * (s - SPIN_UP);
    return a;
  };
  const omegaAt = (t: number) => {
    const s = (t - SPIN0) / 1000;
    return s <= 0 ? 0 : s < SPIN_UP ? 3 * spinA * s * s : OMEGA;
  };
  // 飛ぶ道（まん中の場所）：少し下がって（ため）から、上へ
  const FP = [
    [CX, CYB],
    [CX - W * 0.12, CYB - H * 0.1],
    [W * 0.5, H * 0.16],
    [W * 0.84, H * 0.07],
  ];
  let YAW = 0;
  let PITCH = 0;
  let ROLL = 0;
  let SWING = 0; // ぼうと、しろの、ゆれ
  let GA = 1; // うすさ
  // ぼうと、しろ（もとの点と大きさ。飛ぶまでは、回る所に止まっている）
  let GX = 0;
  let GY = 0;
  let GS = 1;
  const place = (t: number) => {
    const q = easeInOut(span(t, RAISE[0], RAISE[1]));
    const pop = Math.sin(Math.PI * span(t, CUT[1] - 20, CUT[1] + 260));
    OX = CX;
    OY = lerp(CYA, CYB, q);
    SC = lerp(SC0, D, q) * (1 + 0.035 * pop);
    const sw = smooth(span(t, SPIN0, SPIN0 + 1200));
    const tt = t / 1000;
    YAW = -0.3 * q + 0.05 * sw * Math.sin(tt * 3.1);
    PITCH = 0.17 * q + 0.04 * sw * Math.sin(tt * 2.3 + 1);
    ROLL = 0.025 * sw * Math.sin(tt * 4.2);
    SWING = -0.02 * sw * Math.sin(tt * 4.2 - 0.8);
    GA = 1;
    // ピンでとめたとき、少し下がる
    OY += D * 0.03 * Math.sin(Math.PI * span(t, PIN, PIN + 180));
    GX = CX;
    GY = CYB;
    GS = 1;
    if (t >= FLY[0] - 200) {
      const u = span(t, FLY[0] + 40, FLY[1]);
      const s = u ** 1.6;
      const m = 1 - s;
      const bz = (k: 0 | 1) => m * m * m * FP[0][k] + 3 * m * m * s * FP[1][k] + 3 * m * s * s * FP[2][k] + s * s * s * FP[3][k];
      OX = bz(0);
      OY = bz(1) + D * 0.13 * Math.sin(Math.PI * span(t, FLY[0] - 200, FLY[0] + 190));
      SC = D * Math.exp(Math.log(0.035) * u ** 2.4);
      ROLL += -0.16 * Math.sin(Math.PI * smooth(u / 0.5)) + 0.42 * smooth((u - 0.25) / 0.6);
      SWING += 0.28 * Math.sin(u * 9) * smooth(u / 0.12) * (1 - 0.5 * u) + 0.14 * smooth(u / 0.2);
      PITCH += 0.22 * smooth(u / 0.5);
      GA = 1 - smooth(span(u, 0.88, 1));
      GX = OX;
      GY = OY;
      GS = SC / D;
    }
  };
  const setM = (phi: number) => {
    M = mul3(rotZ(ROLL), mul3(rotX(PITCH), mul3(rotY(YAW), rotZ(phi))));
  };

  // ── 6. はじめに作っておく絵：しろ・ピン・かげ・速く回るときの下がき ──
  const SHIRO = mini
    ? []
    : POSES.map((rows) => {
        const c = canvas(18 * cellPx, rows.length * cellPx);
        const x = c.getContext("2d");
        const pal: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
        if (x)
          rows.forEach((row, j) => {
            for (let i = 0; i < row.length; i++) {
              const f = pal[row[i]];
              if (!f) continue;
              x.fillStyle = f;
              x.fillRect(i * cellPx, j * cellPx, cellPx, cellPx);
            }
          });
        return c;
      });
  // ピン（丸い玉）
  const PR = Math.max(2, D * 0.062);
  const PINB = canvas((PR * 2 + 4) * dpr, (PR * 2 + 4) * dpr);
  {
    const x = PINB.getContext("2d");
    if (x) {
      x.scale(dpr, dpr);
      x.translate(PR + 2, PR + 2);
      const g = x.createRadialGradient(-PR * 0.35, -PR * 0.4, PR * 0.05, 0, 0, PR);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.28, "#fff0b8");
      g.addColorStop(0.7, mixHex(dyes[2], "#ffffff", 0.05));
      g.addColorStop(1, mixHex(dyes[2], "#7a4a10", 0.5));
      x.fillStyle = g;
      x.beginPath();
      x.arc(0, 0, PR, 0, TAU);
      x.fill();
      x.strokeStyle = rgba(INK, 0.45);
      x.lineWidth = Math.max(0.7, PR * 0.1);
      x.stroke();
    }
  }
  // 下のページに落ちる、ぼやけた丸いかげ
  const SHB = 96;
  const SHADE = canvas(SHB, SHB);
  {
    const x = SHADE.getContext("2d");
    if (x) {
      const g = x.createRadialGradient(SHB / 2, SHB / 2, 0, SHB / 2, SHB / 2, SHB / 2);
      g.addColorStop(0, "rgba(31,37,71,0.2)");
      g.addColorStop(0.6, "rgba(31,37,71,0.1)");
      g.addColorStop(1, "rgba(31,37,71,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, SHB, SHB);
    }
  }
  // 回るときの、ぶれ（動いているあいだの絵を重ねたもの）を作る下がき 2 まい：1 まいに描いて、少し右へ回したものと少し左へ回したものを
  // 半分のこさずつ、もう 1 まいに重ねる。回す角度を半分にしながら 2〜3 回くり返すと、4〜8 まい重ねたのと同じになる
  const BW = D * 2.4;
  const BKM = Math.min(dpr, Math.sqrt((mini ? 1.2e5 : 8e5) / (BW * BW)));
  const BUFS = [canvas(BW * BKM + 2, BW * BKM + 2), canvas(BW * BKM + 2, BW * BKM + 2)];
  const BCTX = BUFS.map((c) => c.getContext("2d"));
  /** ぶれたかざぐるまを (OX, OY) に置く。beta：ぶれの角度、passes：重ねる回数 */
  const drawBlurred = (ctx: CanvasRenderingContext2D, phi: number, beta: number, passes: number) => {
    const c0 = BCTX[0];
    const c1 = BCTX[1];
    if (!c0 || !c1) return;
    // 速いほど、粗くてよい（ぼやけて見えるので）
    const k = BKM * (1 - 0.4 * smooth((beta * SC - 6) / 22));
    const hb = SC * 1.19;
    const px = Math.min(BUFS[0].width, Math.ceil(2 * hb * k));
    const ox = OX;
    const oy = OY;
    c0.setTransform(1, 0, 0, 1, 0, 0);
    c0.globalCompositeOperation = "source-over";
    c0.globalAlpha = 1;
    c0.clearRect(0, 0, px + 2, px + 2);
    c0.setTransform(k, 0, 0, k, 0, 0);
    OX = hb;
    OY = hb;
    setM(phi);
    drawWheel(c0, 0, 0);
    OX = ox;
    OY = oy;
    // かざぐるまの面の中で a だけ回すのと同じ、画面の上の変形（面は、少しななめを向いている）
    const P = mul3(rotZ(ROLL), mul3(rotX(PITCH), rotY(YAW)));
    const det = P[0] * P[4] - P[1] * P[3] || 1;
    const m = hb * k;
    for (let i = 0; i < passes; i++) {
      const src = i % 2 ? c1 : c0;
      const dst = i % 2 ? c0 : c1;
      dst.setTransform(1, 0, 0, 1, 0, 0);
      dst.globalCompositeOperation = "source-over";
      dst.clearRect(0, 0, px + 2, px + 2);
      dst.globalCompositeOperation = "lighter";
      dst.globalAlpha = 0.5;
      const an = beta / 2 ** (i + 2);
      for (const sg of [-1, 1]) {
        const c = Math.cos(an);
        const n = Math.sin(an) * sg;
        // P R P^-1
        const a0 = P[0] * c + P[1] * n;
        const a1 = -P[0] * n + P[1] * c;
        const a3 = P[3] * c + P[4] * n;
        const a4 = -P[3] * n + P[4] * c;
        const A = (a0 * P[4] - a1 * P[3]) / det;
        const B = (-a0 * P[1] + a1 * P[0]) / det;
        const C = (a3 * P[4] - a4 * P[3]) / det;
        const E = (-a3 * P[1] + a4 * P[0]) / det;
        dst.setTransform(A, C, B, E, m - A * m - B * m, m - C * m - E * m);
        dst.drawImage(src.canvas, 0, 0, px, px, 0, 0, px, px);
      }
    }
    ctx.drawImage(BUFS[passes % 2], 0, 0, px, px, ox - hb, oy - hb, px / k, px / k);
  };

  // ── 7. 飛びちるもの：切りくず（白い紙）・色紙のかけら ──
  /** 正方形のふちの上の点（q＝0〜4。左上の角から、右まわり） */
  const sqAt = (q: number): [number, number] => {
    const k = Math.min(3, Math.floor(q));
    const f0 = q - k;
    const f = 0.3 * f0 + 0.7 * easeInOut(f0);
    const p = -A0 + 2 * A0 * f;
    return k === 0 ? [p, -A0] : k === 1 ? [A0, p] : k === 2 ? [-p, A0] : [-A0, -p];
  };
  const SCI = S * 0.085; // はさみの大きさ
  const CHIPS: Bit[] = [];
  const chip = (t0: number, x: number, y: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = R() * TAU;
      const v = S * (0.12 + 0.2 * R());
      CHIPS.push({ t0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - S * 0.16, s: S * (0.006 + 0.006 * R()), rot: R() * TAU, sp: (R() - 0.5) * 16, fl: 0, c: -1, life: 0.55 + 0.2 * R(), k: 1.2, g: S * 1.3 });
    }
  };
  if (!mini) {
    for (let i = 0; i < 8; i++) {
      const q = Math.min(3.95, 0.3 + i * 0.48);
      const [x, y] = sqAt(q);
      chip(lerp(CUT[0], CUT[1], q / 4), CX + x, CYA + y, 2);
    }
    for (let k = 0; k < 4; k++) chip(tSlit(k) + 60, CX + UX[k] * SC0 * 0.8, CYA + UY[k] * SC0 * 0.8, 4);
  }
  const BITS: Bit[] = [];
  {
    const n = mini ? 14 : 54;
    const a = SPIN0 + 700;
    const b = FLY[1] - 560;
    for (let i = 0; i < n; i++) {
      const t0 = a + (b - a) * ((i + R()) / n) ** 0.8;
      place(t0);
      const om = omegaAt(t0);
      const ang = phiAt(t0) - Math.PI / 4 + (Math.floor(R() * 4) * Math.PI) / 2;
      const rr = SC * (0.6 + 0.4 * R());
      const tv = om * rr * (0.1 + 0.1 * R());
      const ov = SC * (0.25 + 0.5 * R());
      BITS.push({
        t0,
        x: OX + Math.cos(ang) * rr,
        y: OY + Math.sin(ang) * rr,
        vx: -Math.sin(ang) * tv + Math.cos(ang) * ov,
        vy: Math.cos(ang) * tv + Math.sin(ang) * ov - D * 0.12,
        s: D * (0.026 + 0.026 * R()) * (mini ? 1.5 : 1) * (0.5 + (0.5 * SC) / D),
        rot: R() * TAU,
        sp: (R() - 0.5) * 14,
        fl: 5 + 8 * R(),
        c: i % 9 === 8 ? -1 : i % 8,
        life: Math.min(0.85 + 0.55 * R(), (END - 60 - t0) / 1000),
        k: 1.9 + R(),
        g: D * 0.9,
      });
    }
  }
  const drawBits = (ctx: CanvasRenderingContext2D, list: readonly Bit[], t: number) => {
    for (const b of list) {
      const s = (t - b.t0) / 1000;
      if (s <= 0 || s >= b.life) continue;
      const e = (1 - Math.exp(-b.k * s)) / b.k;
      const x = b.x + b.vx * e;
      const y = b.y + b.vy * e + 0.3 * b.g * s * s;
      const th = b.rot + b.sp * s;
      const hw = b.s * (b.fl ? 0.25 + 0.75 * Math.abs(Math.cos(b.fl * s + b.rot)) : 1);
      const hh = b.s * 0.62;
      const c = Math.cos(th);
      const n = Math.sin(th);
      ctx.globalAlpha = 1 - smooth((s / b.life - 0.55) / 0.45);
      ctx.beginPath();
      ctx.moveTo(x - hw * c + hh * n, y - hw * n - hh * c);
      ctx.lineTo(x + hw * c + hh * n, y + hw * n - hh * c);
      ctx.lineTo(x + hw * c - hh * n, y + hw * n + hh * c);
      if (b.fl) ctx.lineTo(x - hw * c - hh * n, y - hw * n + hh * c);
      ctx.closePath();
      ctx.fillStyle = b.c < 0 ? env.paper : dyes[b.c];
      ctx.fill();
      if (b.c < 0) {
        ctx.strokeStyle = inkA(0.4);
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  };

  // 風の線（左から右へ、かざぐるまのまわりを通る）
  const WINDS = Array.from({ length: mini ? 2 : 5 }, (_, i) => ({
    t0: PIN + 20 + i * 120 + 60 * R(),
    y: CYB + D * [-0.55, 0.2, -0.1, 0.62, -0.85][i % 5] + D * 0.1 * (R() - 0.5),
    len: D * (0.85 + 0.5 * R()),
    amp: D * (0.05 + 0.04 * R()),
    curl: i % 2 ? -1 : 1,
  }));
  /** 風の線（波うって、先がくるん） */
  const windLine = (ctx: CanvasRenderingContext2D, w: (typeof WINDS)[number], u: number) => {
    const head = lerp(CX - D * 1.5, CX + D * 1.15 + w.len, easeInOut(u));
    const tail = head - w.len;
    const N = 18;
    const yOf = (x: number) => w.y + Math.sin((x / D) * 3.4 + w.y) * w.amp - ((x - CX) / D) * w.amp * 0.5;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const x = lerp(tail, head, i / N);
      if (i === 0) ctx.moveTo(x, yOf(x));
      else ctx.lineTo(x, yOf(x));
    }
    // 先のくるん
    for (let j = 1; j <= 9; j++) {
      const a = (j / 9) * 4.6;
      const rr = w.amp * 1.5 * (1 - 0.06 * j);
      ctx.lineTo(head + Math.sin(a) * rr, yOf(head) - w.curl * (1 - Math.cos(a)) * rr);
    }
    ctx.globalAlpha = Math.sin(Math.PI * clamp01(u)) ** 0.7;
    ctx.strokeStyle = "rgba(112,146,204,0.8)";
    ctx.lineWidth = Math.max(1.2, D * 0.016);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  // ── 8. しろと、ぼう ──
  /** 下から来るときのずれ */
  const stickDy = (t: number) => (H - (CYB + LS) + 14 * CELL + D * 0.2) * (1 - easeOut(span(t, STICK[0], STICK[1]), 2.4));
  const drawStick = (ctx: CanvasRenderingContext2D) => {
    ctx.rotate(ROLL + SWING);
    const w = Math.max(1.6, D * 0.045) * GS;
    const len = (LS + CELL * 1.4) * GS;
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, "#f3dcae");
    g.addColorStop(0.45, "#e0bb82");
    g.addColorStop(1, "#a9804a");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -w * 0.4);
    ctx.lineTo(w / 2, -w * 0.4);
    ctx.lineTo(w / 2, len);
    ctx.arc(0, len, w / 2, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(90,62,30,0.45)";
    ctx.lineWidth = Math.max(0.6, w * 0.1);
    ctx.stroke();
  };
  const drawShiro = (ctx: CanvasRenderingContext2D, t: number) => {
    ctx.rotate(ROLL + SWING);
    ctx.translate(0, LS * GS);
    const fly = t > FLY[0] + 60;
    const tk = Math.floor(t / 130) % 2;
    const blink = !fly && ((t > 3980 && t < 4080) || (t > 5050 && t < 5150));
    const k = fly ? 3 + tk : blink ? 2 : t > SPIN0 - 40 ? tk : 0;
    if (fly) ctx.rotate(0.5 * SWING + 0.1 * Math.sin(t / 110));
    const img = SHIRO[k];
    const c = CELL * GS;
    // 右の手のマスが、ぼうに来るように
    ctx.drawImage(img, -16.2 * c, -(fly ? 9.6 : 11.4) * c, 18 * c, (img.height / cellPx) * c);
  };

  // ── 9. 音 ──
  const notes: Note[] = [];
  for (let k = 0; k < 4; k++) notes.push({ t: Math.round(lerp(CUT[0], CUT[1], k / 4)) + 10, n: 26 + (k % 2) * 3, kind: "chip", v: 0.12 });
  notes.push({ t: CUT[0] + 10, kind: "swish", v: 0.16 });
  notes.push({ t: DROP[0] + 20, kind: "swish", v: 0.34 });
  for (let k = 0; k < 4; k++) {
    notes.push({ t: tSlit(k), n: 24 + k * 2, kind: "chip", v: 0.18 });
    const [f0, f1] = tFold(k);
    notes.push({ t: f0 + 70, kind: "swish", v: 0.14 });
    notes.push({ t: f1 - 40, n: SCALE[2 * k], kind: "box", v: 0.5 });
    notes.push({ t: f1 + 120, n: SCALE[2 * k + 1], kind: "box", v: 0.42 });
  }
  notes.push({ t: STICK[0] + 30, kind: "swish", v: 0.16 });
  notes.push({ t: STICK[1] - 40, n: 7, kind: "pluck", v: 0.3 });
  notes.push({ t: PIN, n: 12, kind: "pop", v: 0.6 });
  notes.push({ t: PIN + 10, n: 24, kind: "bell", v: 0.22 });
  notes.push({ t: SPIN0 - 60, kind: "swish", v: 0.22 });
  [420, 760, 1020, 1230, 1400, 1550].forEach((d, i) => notes.push({ t: SPIN0 + d, kind: "swish", v: 0.16 + 0.035 * i }));
  [0, 4, 7, 12, 16, 19].forEach((n, i) => notes.push({ t: SPIN0 + 620 + i * 160, n: n + 12, kind: "box", v: 0.2 }));
  notes.push({ t: FLY[0] + 30, kind: "swish", v: 0.5 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: FLY[0] + 60 + i * 120, n: n + 12, kind: "bell", v: i === 3 ? 0.28 : 0.22 }));
  [19, 24].forEach((n, i) => notes.push({ t: FLY[0] + 720 + i * 220, n, kind: "box", v: 0.14 }));

  return {
    end: END,
    // カードの見本：8 色のかざぐるまが、ゆっくり回りはじめたところ
    preview: SPIN0 + 560,
    notes,
    dispose() {
      for (const c of [...SHIRO, PINB, SHADE, ...BUFS]) {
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
      const T0 = ctx.getTransform();
      if (mir) ctx.transform(-1, 0, 0, 1, W, 0);
      const T = ctx.getTransform();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.imageSmoothingEnabled = true;

      // ── まわりの紙（切りぬいたあとは、はらりと落ちる）──
      if (t < DROP[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
      } else if (t < DROP[1]) {
        const u = span(t, DROP[0], DROP[1]);
        const frame = (ox: number, oy: number) => {
          ctx.beginPath();
          ctx.rect(ox, oy, W, H);
          ctx.rect(CX - A0 + ox, CYA - A0 + oy, 2 * A0, 2 * A0);
        };
        ctx.translate(W / 2, H / 2 + H * 1.3 * u * u);
        ctx.rotate(0.14 * u ** 1.6);
        ctx.translate(-W / 2, -H / 2);
        if (!mini) {
          frame(S * 0.01, -S * 0.02);
          ctx.fillStyle = inkA(0.08);
          ctx.fill("evenodd");
        }
        frame(0, 0);
        ctx.fillStyle = env.paper;
        ctx.fill("evenodd");
        ctx.strokeStyle = inkA(0.22);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setTransform(T);
      }

      if (t < CUT[1]) {
        // ── 切っているところ：切った線と、先のきらっ ──
        const q = Math.min(3.9999, 4 * span(t, CUT[0], CUT[1]));
        const path = (d: number) => {
          ctx.beginPath();
          ctx.moveTo(CX - A0 + d, CYA - A0 + d);
          for (let k = 1; k <= Math.floor(q); k++) {
            const [x, y] = sqAt(k);
            ctx.lineTo(CX + x + d, CYA + y + d);
          }
          const [x, y] = sqAt(q);
          ctx.lineTo(CX + x + d, CYA + y + d);
        };
        path(1);
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        path(0);
        ctx.strokeStyle = inkA(0.42);
        ctx.lineWidth = Math.max(0.9, S * 0.0028);
        ctx.stroke();
        drawBits(ctx, CHIPS, t);
        if (!mini) {
          // はさみ（角で、くるっと向きをかえる）
          const [x, y] = sqAt(q);
          const k = Math.floor(q);
          const ang = (Math.PI / 2) * (k + smooth((q - k - 0.86) / 0.14));
          ctx.globalAlpha = smooth(span(t, CUT[0], CUT[0] + 70));
          scissors(ctx, CX + x, CYA + y, ang, 0.5 + 0.5 * Math.sin(t / 24), SCI, dyes[5]);
          ctx.globalAlpha = 1;
        }
        ctx.setTransform(T0);
        return;
      }

      pose(t);
      place(t);
      if (t >= FLY[1]) {
        drawBits(ctx, BITS, t);
        ctx.setTransform(T0);
        return;
      }
      const phi = phiAt(t);
      const beta = omegaAt(t) * 0.011; // 1 こまのあいだに回る角度（ぶれ）
      const bpx = beta * SC; // 羽根の先の、ぶれの長さ
      const passes = bpx < 2.4 ? 0 : bpx < 11 || mini ? 2 : 3;

      // ── うしろにあるもの：かげ・ぼう・風の線 ──
      if (t >= RAISE[0] && !mini) {
        // 下のページに落ちる、ぼやけたかげ
        const a = smooth(span(t, RAISE[0], RAISE[1])) * (1 - smooth(span(t, FLY[0], FLY[0] + 500)));
        if (a > 0.01) {
          const r = SC * 1.25;
          ctx.globalAlpha = a * 0.5;
          ctx.drawImage(SHADE, OX - r + D * 0.1, OY - r + D * 0.2, r * 2, r * 2);
          // しろの足もとのかげ
          ctx.globalAlpha = Math.min(1, a * span(t, STICK[0] + 200, STICK[1]) * 1.5);
          ctx.drawImage(SHADE, CX - 15 * CELL, CYB + LS + 4.9 * CELL, 16 * CELL, 3.6 * CELL);
          ctx.globalAlpha = 1;
        }
      }
      if (t > STICK[0]) {
        ctx.globalAlpha = GA;
        ctx.translate(GX, GY + stickDy(t));
        drawStick(ctx);
        ctx.setTransform(T);
        ctx.globalAlpha = 1;
      }
      for (const w of WINDS) {
        const u = span(t, w.t0, w.t0 + 780);
        if (u > 0 && u < 1) windLine(ctx, w, u);
      }

      // ── かざぐるま ──
      if (t < RAISE[0] && !mini) {
        // 下のページに落ちるかげ（折っているあいだは、紙の形のまま）
        setM(phi);
        ctx.translate(S * 0.012, S * 0.022);
        ctx.beginPath();
        for (let b = 0; b < 4; b++) {
          projBase(b);
          addQuad(ctx, FB[0], FB[1], FB[2], FB[3], FB[4], FB[5], FB[6], FB[7]);
          projBlade(b);
          for (let j = 0; j <= NA; j++) addQuad(ctx, AX[j], AY[j], AX[j + 1], AY[j + 1], BX[j + 1], BY[j + 1], BX[j], BY[j]);
        }
        ctx.fillStyle = inkA(0.11);
        ctx.fill();
        ctx.setTransform(T);
      }
      ctx.globalAlpha = GA;
      if (passes) drawBlurred(ctx, phi, beta, passes);
      setM(phi);
      if (!passes) drawWheel(ctx, mini ? 0.18 : 0.26, mini ? 0 : Math.abs(T.a));
      ctx.globalAlpha = 1;

      // ── 切る所の点線と、切りこみ ──
      if (t > CREASE[0] && t < FOLD0 + 3 * FOLD_GAP + 200) {
        const e = easeOut(span(t, CREASE[0], CREASE[1]), 1.6);
        for (let k = 0; k < 4; k++) {
          const gone = smooth(span(t, tFold(k)[0] - 40, tFold(k)[0] + 120));
          if (gone >= 1) continue;
          const cut = SLT[k];
          const r1 = 1 - cut * (1 - SLIT); // 切りこみの先
          ctx.globalAlpha = 1 - gone;
          // 点線（角から、まん中へ）
          ctx.setLineDash([S * 0.012, S * 0.012]);
          ctx.strokeStyle = inkA(0.34);
          ctx.lineWidth = Math.max(0.9, S * 0.0026);
          ctx.beginPath();
          ctx.moveTo(CX + UX[k] * SC0 * r1, CYA + UY[k] * SC0 * r1);
          const to = Math.min(r1, 1 - e * (1 - SLIT));
          ctx.lineTo(CX + UX[k] * SC0 * to, CYA + UY[k] * SC0 * to);
          ctx.stroke();
          ctx.setLineDash([]);
          if (cut > 0) {
            // 切りこみ（角の方が、少しひらく）
            const hw = 0.008 * SC0 * cut;
            ctx.beginPath();
            ctx.moveTo(CX + UX[k] * SC0 * r1, CYA + UY[k] * SC0 * r1);
            ctx.lineTo(CX + UX[k] * SC0 - VX[k] * hw, CYA + UY[k] * SC0 - VY[k] * hw);
            ctx.lineTo(CX + UX[k] * SC0 + VX[k] * hw, CYA + UY[k] * SC0 + VY[k] * hw);
            ctx.closePath();
            ctx.fillStyle = inkA(0.4);
            ctx.fill();

          }
          ctx.globalAlpha = 1;
        }
      }
      drawBits(ctx, CHIPS, t);
      // はさみ（切りこみを、角からまん中へ。チョキ）
      for (let k = 0; k < 4 && !mini; k++) {
        const a = span(t, tSlit(k) - 90, tSlit(k));
        const z = span(t, tSlit(k) + SLIT_LEN, tSlit(k) + SLIT_LEN + 130);
        if (a <= 0 || z >= 1) continue;
        const r1 = 1 + 0.14 * (1 - a) - SLT[k] * (1 - SLIT) + 0.2 * z;
        ctx.globalAlpha = smooth(a) * (1 - z);
        scissors(ctx, CX + UX[k] * SC0 * r1, CYA + UY[k] * SC0 * r1, Math.atan2(-UY[k], -UX[k]), a < 1 ? 1 : z > 0 ? z : 1 - SLT[k], SCI, dyes[(5 + k * 3) % 8]);
        ctx.globalAlpha = 1;
      }

      // ── 角がとまったときの、きらっ（まん中）──
      for (let b = 0; b < 4 && !mini; b++) {
        const u = span(t, tFold(b)[1] - 40, tFold(b)[1] + 300);
        if (u <= 0 || u >= 1) continue;
        ctx.strokeStyle = dyes[2 * b];
        ctx.globalAlpha = 1 - u;
        ctx.lineWidth = Math.max(1.2, S * 0.005);
        ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const a = (j / 8) * TAU + b * 0.2;
          const r1 = SC0 * (0.1 + 0.13 * easeOut(u, 2));
          const r2 = r1 + SC0 * 0.06 * (1 - u);
          ctx.moveTo(CX + Math.cos(a) * r1, CYA + Math.sin(a) * r1);
          ctx.lineTo(CX + Math.cos(a) * r2, CYA + Math.sin(a) * r2);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // ── ピン（丸い玉）──
      if (t > PIN - 150) {
        const u = span(t, PIN - 150, PIN);
        proj(0, 0, 0.1);
        const px = QX;
        const py = QY;
        const w = ((PR * 2 + 4) * lerp(2.6, 1, u * u) * SC) / D;
        ctx.globalAlpha = GA * smooth(u * 1.6);
        ctx.drawImage(PINB, px - w / 2, py - w / 2, w, w);
        const r = span(t, PIN, PIN + 420);
        if (r > 0 && r < 1 && !mini) {
          ctx.strokeStyle = dyes[2];
          ctx.globalAlpha = 0.8 * (1 - r);
          ctx.lineWidth = Math.max(1, D * 0.03) * (1 - r);
          ctx.beginPath();
          ctx.arc(px, py, PR * (1.2 + 3.2 * easeOut(r, 2)), 0, TAU);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // ── しろ ──
      if (t > STICK[0] && SHIRO.length) {
        ctx.globalAlpha = GA;
        ctx.translate(GX, GY + stickDy(t));
        drawShiro(ctx, t);
        ctx.setTransform(T);
        ctx.globalAlpha = 1;
      }

      // ── 色紙のかけら ──
      drawBits(ctx, BITS, t);
      ctx.setTransform(T0);
    },
  };
};
