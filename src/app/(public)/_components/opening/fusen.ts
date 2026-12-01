/*
 * おまけの演出「ふうせん」：画面の下から、白いバンダナの 8 色のふうせんが、ドレミファソラシドの順にふわっと上がってきて、
 * ひもの先が白紙の下のふちにリボンでむすばれる（むすぶたびに、ひもがぴんとはじけて、その色の高さの弦の音）。
 * 8 つそろうと、みんなでぐいっと引いて、白紙がふわっと持ち上がる（ゆれて、少しかたむいて。持ち上がった所から下のページが見える）。
 * 白紙はふうせんといっしょに空へのぼっていき、とちゅうでふうせんが 1 つ「ぽん」とわれて紙ふぶき。さいごは空の遠くで見えなくなる。
 * v0.41.0（2026-12-01 ユーザー「11 周目も足す」）→ おまけの演出。ひとこと「8 色のふうせんが、白紙をもち上げて飛んでいく」
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙
 * - 180〜2940：ふうせんが 1 つずつ（220 ミリ秒ごと。赤＝ド … ピンク＝高いド）、下から上がってきて、白紙の上にうかぶ。
 *   ひもは下へたれていて、ふうせんが止まると、ひもの先が白紙の下のふちにとどいて、リボンでむすばれる（弦の音）
 * - 3060〜3290：みんな少し下がって（ため）、3290：ぐいっと上へ（風の音とドミソドの鐘）。白紙の下のふちがうき上がり、
 *   下のページと、白紙のかげが見える
 * - 3290〜：白紙が、ゆれながら少しうしろへかたむいて、空へのぼっていく（遠くの空の 1 点へ。だんだん速く小さくなる）
 * - 4760〜5000：ふうせんが 1 つ、ぷくっとふくらんで「ぽん」とわれる（8 色の紙ふぶき。ひもがだらんと下がって、白紙はその側へ少しかたむく）
 * - 6550〜7050：小さくなった白紙とふうせんが、うすくなって消える。紙ふぶきは、ひらひら落ちて消える（7300 で終わり）
 *
 * 作り：
 * - ふうせん・リボン・かげの絵は、はじめに色ごとに小さな絵にしておき、毎こまは置くだけ（のびちぢみ・かたむきは、置くときに）
 * - 白紙は、4 つの角を 3D で回して（うしろへのけぞる・左右に向きを変える・ゆれる）、遠近をつけて画面に写した四角。
 *   向きで少し明るさが変わる。持ち上がったあとは、下のページにかげ。空の 1 点（画面の上のほう）へ向かって、遠くなる
 *   （ふうせんも、白紙といっしょに小さくなる。だから、さいごまで白紙とふうせんがいっしょに見える）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。われるふうせん・それる向き・ふうせんの高さの並びは、種で変わる
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeOut, hexRgb, mixHex, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const RISE0 = 180; // はじめのふうせんが上がりはじめる
const RISE_GAP = 220; // つぎのふうせんまで
const RISE_DUR = 1220; // 画面の下から、うかぶ所まで（ちょうど、ひもの先が白紙のふちにとどく）
const TUG = 3290; // みんなで、ぐいっと引く（白紙がうき上がる）
const DIP = 230; // 引く前に、少し下がる（ため）
const HOP = 560; // はじめの「ふわっ」
const POP = 5000; // ふうせんが 1 つ、われる
const GONE = 7050; // ここまでに、白紙もふうせんも空の遠くへ（小さくなって消える）
const NB = 8;
const TAU = Math.PI * 2;
const INK = "#1f2547";

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** はじめに作っておく小さな絵（w, h は CSS px。ox, oy は、置くときの基準の点） */
type Sprite = { c: HTMLCanvasElement; w: number; h: number; ox: number; oy: number };

/** ふうせん（たまご形・左上に光・下にむすび目）。基準は、ふうせんの真ん中。k は細かさ（devicePixelRatio） */
function makeBalloon(R: number, k: number, col: string): Sprite {
  const pad = 2;
  const w = 2.1 * R + pad * 2;
  const h = 2.42 * R + pad * 2;
  const c = canvas(w * k, h * k);
  const x = c.getContext("2d");
  const ox = w / 2;
  const oy = pad + 1.14 * R;
  if (!x) return { c, w, h, ox, oy };
  x.scale(k, k);
  x.translate(ox, oy);
  const body = new Path2D();
  body.moveTo(0, -1.12 * R);
  body.bezierCurveTo(0.62 * R, -1.12 * R, 1.03 * R, -0.62 * R, R, -0.04 * R);
  body.bezierCurveTo(0.97 * R, 0.52 * R, 0.5 * R, R, 0, 1.12 * R);
  body.bezierCurveTo(-0.5 * R, R, -0.97 * R, 0.52 * R, -R, -0.04 * R);
  body.bezierCurveTo(-1.03 * R, -0.62 * R, -0.62 * R, -1.12 * R, 0, -1.12 * R);
  body.closePath();
  const g = x.createRadialGradient(-0.36 * R, -0.5 * R, 0.04 * R, -0.12 * R, -0.12 * R, 1.42 * R);
  g.addColorStop(0, mixHex(col, "#ffffff", 0.55));
  g.addColorStop(0.3, col);
  g.addColorStop(0.8, mixHex(col, INK, 0.14));
  g.addColorStop(1, mixHex(col, INK, 0.3));
  x.fillStyle = g;
  x.fill(body);
  // むすび目
  x.beginPath();
  x.moveTo(-0.09 * R, 1.06 * R);
  x.lineTo(0.09 * R, 1.06 * R);
  x.lineTo(0.15 * R, 1.24 * R);
  x.lineTo(-0.15 * R, 1.24 * R);
  x.closePath();
  x.fillStyle = mixHex(col, INK, 0.22);
  x.fill();
  // ふち（白い紙の上でも、黄色のふうせんが見えるように）
  x.lineWidth = Math.max(0.8, R * 0.045);
  x.strokeStyle = mixHex(col, INK, 0.4);
  x.globalAlpha = 0.5;
  x.stroke(body);
  x.globalAlpha = 1;
  // 光
  x.save();
  x.translate(-0.42 * R, -0.5 * R);
  x.rotate(0.55);
  x.beginPath();
  x.ellipse(0, 0, 0.15 * R, 0.31 * R, 0, 0, TAU);
  x.fillStyle = "rgba(255,255,255,0.78)";
  x.fill();
  x.restore();
  x.beginPath();
  x.arc(-0.1 * R, -0.86 * R, 0.07 * R, 0, TAU);
  x.fillStyle = "rgba(255,255,255,0.66)";
  x.fill();
  return { c, w, h, ox, oy };
}

/** リボン（2 つの輪と、2 本のたれ）。基準は、まん中のむすび目。b は、はばの半分 */
function makeBow(b: number, k: number, col: string): Sprite {
  const pad = 2;
  const w = 2.3 * b + pad * 2;
  const h = 1.95 * b + pad * 2;
  const c = canvas(w * k, h * k);
  const x = c.getContext("2d");
  const ox = w / 2;
  const oy = pad + 0.62 * b;
  if (!x) return { c, w, h, ox, oy };
  x.scale(k, k);
  x.translate(ox, oy);
  x.lineJoin = "round";
  x.lineWidth = Math.max(0.7, b * 0.1);
  x.strokeStyle = mixHex(col, INK, 0.42);
  x.fillStyle = col;
  // たれ（先は、V の字に切ってある）
  for (const s of [-1, 1]) {
    x.beginPath();
    x.moveTo(-0.06 * b * s, 0.04 * b);
    x.lineTo(-0.55 * b * s, 1.18 * b);
    x.lineTo(-0.36 * b * s, 1.04 * b);
    x.lineTo(-0.22 * b * s, 1.25 * b);
    x.lineTo(0.1 * b * s, 0.1 * b);
    x.closePath();
    x.fill();
    x.stroke();
  }
  // 輪
  for (const s of [-1, 1]) {
    x.beginPath();
    x.ellipse(0.52 * b * s, -0.06 * b, 0.5 * b, 0.32 * b, -0.32 * s, 0, TAU);
    x.fill();
    x.stroke();
    x.beginPath();
    x.ellipse(0.56 * b * s, -0.04 * b, 0.2 * b, 0.1 * b, -0.32 * s, 0, TAU);
    x.fillStyle = mixHex(col, INK, 0.3);
    x.fill();
    x.fillStyle = col;
  }
  // むすび目
  x.beginPath();
  x.ellipse(0, 0, 0.19 * b, 0.22 * b, 0, 0, TAU);
  x.fill();
  x.stroke();
  return { c, w, h, ox, oy };
}

/** ぼやけた丸いかげ（ふうせんが白紙に落とす）。基準は真ん中、半径 r */
function makeShade(r: number): Sprite {
  const B = 2 * Math.ceil(r) + 2;
  const c = canvas(B, B);
  const x = c.getContext("2d");
  if (x) {
    const g = x.createRadialGradient(B / 2, B / 2, 0, B / 2, B / 2, r);
    g.addColorStop(0, "rgba(31,37,71,0.2)");
    g.addColorStop(0.55, "rgba(31,37,71,0.11)");
    g.addColorStop(1, "rgba(31,37,71,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, B, B);
  }
  return { c, w: B, h: B, ox: B / 2, oy: B / 2 };
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const port = H >= W;
  const R = rng((env.seed + 13) * 7907 + 211);
  const sd = Math.abs(Math.round(env.seed));
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const PAPER = hexRgb(env.paper).map((v) => v * 255);

  // ── 1. ふうせん（8 つ）。リボンは白紙の下のふちに、左から順に（赤＝ド … ピンク＝高いド）。高い列・低い列を交互に ──
  const BR = Math.max(5, Math.min((W / NB) * (port ? 0.8 : 0.74), H * (port ? 0.056 : 0.078))); // ふうせんの半径（よこ）
  const yb = H - Math.max(8, H * 0.026); // リボンのむすび目（白紙の下のふちの、少し上）
  const BX = new Float64Array(NB); // むすぶ所（x）。うかぶ所も、この上
  const BY = new Float64Array(NB); // うかぶ所（ふうせんの真ん中の y）
  const BL = new Float64Array(NB); // ひもの長さ
  const TS = new Float64Array(NB); // 上がりはじめる時刻
  const TA = new Float64Array(NB); // ひもがむすばれる時刻
  const PH = new Float64Array(NB); // ゆれの位置
  const hiFirst = sd % 2;
  const mx = Math.min(W * 0.08, BR * 0.75); // 左右のはしのふうせんが、画面からはみ出さないように
  for (let k = 0; k < NB; k++) {
    BX[k] = mx + ((W - 2 * mx) * (k + 0.5)) / NB + (R() - 0.5) * ((W - 2 * mx) / NB) * 0.18;
    const hi = (k + hiFirst) % 2;
    BY[k] = H * (port ? 0.6 : 0.55) - hi * H * (port ? 0.1 : 0.12) - H * 0.04 * Math.sin((Math.PI * (k + 0.5)) / NB) + (R() - 0.5) * H * 0.02;
    BL[k] = yb - (BY[k] + 1.2 * BR);
    TS[k] = RISE0 + k * RISE_GAP;
    TA[k] = TS[k] + RISE_DUR;
    PH[k] = R() * TAU;
  }
  const KP = [2, 5, 3, 4, 1, 6][sd % 6]; // われるふうせん
  const DIR = (sd >> 1) % 2 ? 1 : -1; // のぼりながら、少しそれる向き
  const Y0 = H + 1.3 * BR + 4; // 上がりはじめる所（画面の下の外）

  // ── 2. 絵の部品（はじめに 1 回だけ）──
  const BALL = dyes.map((c) => makeBalloon(BR, dpr, c));
  const bowB = Math.max(2.5, BR * 0.34);
  const BOW = mini ? [] : dyes.map((c) => makeBow(bowB, dpr, c));
  const SHADE = mini ? null : makeShade(BR * 1.15);
  const STR = dyes.map((c) => mixHex(c, INK, 0.28)); // ひもの色
  const strW = Math.max(0.8, BR * 0.05);

  // ── 3. 白紙の動き（下のふちのまん中を A として、大きさ SC・ゆれ PHI・うしろへのけぞり PSI・向き CHI）──
  const F = 2.4 * Math.max(W, H); // 遠近の強さ
  let AX = W / 2;
  let AY = H;
  let SC = 1;
  let PHI = 0;
  let PSI = 0;
  let CHI = 0;
  const popSide = BX[KP] < W / 2 ? -1 : 1;
  const VPX = W / 2 + DIR * W * 0.12; // 白紙とふうせんが、遠くなって消えていく所（空の 1 点）
  const VPY = H * (port ? 0.06 : 0.08);
  const pose = (t: number) => {
    const tl = t - TUG;
    if (tl <= 0) {
      AX = W / 2;
      AY = H;
      SC = 1;
      PHI = 0;
      PSI = 0;
      CHI = 0;
      return;
    }
    const sw = smooth(tl / 700);
    // 遠くへ（空の 1 点 VP へ）。はじめはゆっくり、だんだん速く小さくなる
    const s = tl / 1000;
    SC = Math.exp(-(0.12 * s + 0.06 * s * s + 0.028 * s * s * s));
    const hop = H * 0.06 * easeOut(tl / HOP, 2.2);
    AX = VPX + (W / 2 - VPX) * SC + W * 0.016 * Math.sin((TAU * tl) / 2300) * sw * SC;
    AY = VPY + (H - hop - VPY) * SC;
    const tp = (t - POP) / 1000;
    const tilt = tp > 0 ? popSide * 0.11 * smooth(tp / 0.3) * Math.exp(-tp / 1.5) : 0;
    PHI = 0.04 * Math.sin((TAU * tl) / 1800 + 0.4) * sw + tilt;
    PSI = 0.17 * sw + 0.05 * Math.sin((TAU * tl) / 1500) * sw;
    CHI = 0.12 * Math.sin((TAU * tl) / 2100 + 1.1) * sw;
  };
  /** 白紙の上の点（下のふちのまん中から u, v。v は上がマイナス）を、画面へ（結果は P） */
  const P = new Float64Array(2);
  const proj = (u: number, v: number) => {
    const y1 = v * Math.cos(PSI);
    const z1 = v * Math.sin(PSI);
    const cc = Math.cos(CHI);
    const sc = Math.sin(CHI);
    const x2 = u * cc + z1 * sc;
    const z2 = -u * sc + z1 * cc;
    const cp = Math.cos(PHI);
    const sp = Math.sin(PHI);
    const k = (F / (F - z2 * SC)) * SC;
    P[0] = AX + (x2 * cp - y1 * sp) * k;
    P[1] = AY + (x2 * sp + y1 * cp) * k;
  };
  /** 白紙につながったもの（ふうせん）の点：ゆれ・大きさだけ（3D の向きは使わない） */
  const flat = (u: number, v: number) => {
    const cp = Math.cos(PHI);
    const sp = Math.sin(PHI);
    P[0] = AX + (u * cp - v * sp) * SC;
    P[1] = AY + (u * sp + v * cp) * SC;
  };
  /** 白紙の明るさ（向きで変わる。左上の手前から光） */
  const LL = Math.hypot(0.4, 0.55, 0.73);
  const paperColor = () => {
    const cps = Math.cos(PSI);
    const sps = Math.sin(PSI);
    const nx0 = cps * Math.sin(CHI);
    const nz = cps * Math.cos(CHI);
    const nx = nx0 * Math.cos(PHI) + sps * Math.sin(PHI);
    const ny = nx0 * Math.sin(PHI) - sps * Math.cos(PHI);
    const b = (-0.4 * nx - 0.55 * ny + 0.73 * nz) / LL / (0.73 / LL);
    const m = b >= 1 ? Math.min(0.5, (b - 1) * 1.6) : Math.min(0.3, (1 - b) * 1.2);
    const to = b >= 1 ? [255, 255, 255] : [150, 150, 165];
    return `rgb(${PAPER.map((v, i) => Math.round(v + (to[i] - v) * m)).join(",")})`;
  };

  // ── 4. ふうせんの、このこまの様子 ──
  const QX = new Float64Array(NB); // 真ん中
  const QY = new Float64Array(NB);
  const QR = new Float64Array(NB); // かたむき
  const QS = new Float64Array(NB); // 大きさ（白紙が遠くなると小さく）
  const QW = new Float64Array(NB); // よこ・たてののび
  const QH = new Float64Array(NB);
  const balloonAt = (k: number, t: number) => {
    const p = span(t, TS[k], TA[k]);
    const e = easeOut(p, 2.6);
    const amp = BR * 0.42 * (1 - smooth(p));
    const wob = amp * Math.sin((TAU * (t - TS[k])) / 1150 + PH[k]);
    // うかんでからの、ふわふわ
    const ta = t - TA[k];
    const bobOn = ta > 0 ? smooth(ta / 500) : 0;
    const bx = BX[k] + wob + S * 0.005 * Math.sin((TAU * ta) / 2500 + PH[k] * 1.7) * bobOn;
    let by = Y0 + (BY[k] - Y0) * e + S * 0.006 * Math.sin((TAU * ta) / 1800 + PH[k]) * bobOn;
    // ため（少し下がる）と、ぐいっと（のびる）
    const dip = Math.sin(Math.PI * span(t, TUG - DIP, TUG));
    const yank = Math.sin(Math.PI * span(t, TUG, TUG + 380));
    by += S * 0.014 * dip - S * 0.01 * yank;
    QW[k] = 1 + 0.06 * dip - 0.05 * yank;
    QH[k] = 1 - 0.05 * dip + 0.07 * yank;
    QR[k] = -0.2 * (amp / BR) * Math.cos((TAU * (t - TS[k])) / 1150 + PH[k]) + 0.05 * Math.sin((TAU * ta) / 2500 + PH[k] * 1.7) * bobOn;
    if (t <= TUG) {
      QX[k] = bx;
      QY[k] = by;
      QS[k] = 1;
      return;
    }
    flat(bx - W / 2, by - H);
    QX[k] = P[0];
    QY[k] = P[1];
    QS[k] = SC;
    QR[k] += PHI;
  };

  // ── 5. 紙ふぶき（われたふうせんから。8 色）。はじめに、われる所を決めておく ──
  pose(POP);
  balloonAt(KP, POP);
  const popX = QX[KP];
  const popY = QY[KP];
  const popS = QS[KP];
  const NC = mini ? 16 : 46;
  const CX0 = new Float64Array(NC);
  const CY0 = new Float64Array(NC);
  const CVX = new Float64Array(NC);
  const CVY = new Float64Array(NC);
  const CK = new Float64Array(NC); // 空気でおそくなる強さ
  const CG = new Float64Array(NC); // 重さ
  const CW = new Float64Array(NC); // 大きさ
  const CH = new Float64Array(NC);
  const CR0 = new Float64Array(NC); // 向き・回る速さ・裏返る速さ
  const CSP = new Float64Array(NC);
  const CFL = new Float64Array(NC);
  const CFP = new Float64Array(NC);
  const CSW = new Float64Array(NC); // ゆれ
  const CSF = new Float64Array(NC);
  const CC = new Uint8Array(NC); // 色
  for (let i = 0; i < NC; i++) {
    const a = (TAU * i) / NC + R() * 0.6;
    const sp = S * (0.3 + 0.6 * R()) * (mini ? 0.8 : 1);
    CX0[i] = popX + Math.cos(a) * BR * popS * 0.5;
    CY0[i] = popY + Math.sin(a) * BR * popS * 0.6;
    CVX[i] = Math.cos(a) * sp;
    CVY[i] = Math.sin(a) * sp - S * 0.28;
    CK[i] = 2.2 + 1.4 * R();
    CG[i] = CK[i] * S * (0.2 + 0.12 * R());
    CW[i] = S * (0.011 + 0.008 * R()) * (mini ? 1.5 : 1);
    CH[i] = CW[i] * (0.45 + 0.25 * R());
    CR0[i] = R() * TAU;
    CSP[i] = (R() - 0.5) * 9;
    CFL[i] = 6 + 8 * R();
    CFP[i] = R() * TAU;
    CSW[i] = S * (0.01 + 0.02 * R());
    CSF[i] = 2 + 3 * R();
    CC[i] = i % 8;
  }
  const CP = Array.from({ length: 8 }, () => [] as number[]); // 色ごとの、このこまの四角（まとめて描く）

  // ── 6. 音：上がりはじめに、そよ風。ひもがむすばれるたびに、その色の高さの弦（ドレミファソラシド）。引くと風の音とドミソドの鐘。
  //    われると「ぽん」と、紙ふぶきのきらきら。のぼっていくと風の音、見えなくなるころ高いドの鐘 ──
  const notes: Note[] = [{ t: RISE0 + 40, kind: "swish", v: 0.16 }];
  for (let k = 0; k < NB; k++) notes.push({ t: Math.round(TA[k]), n: SCALE[k], kind: "pluck", v: 0.5 });
  notes.push({ t: TUG - 90, kind: "swish", v: 0.32 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: TUG + 60 + i * 120, n: n + 12, kind: "bell", v: i === 3 ? 0.28 : 0.22 }));
  notes.push({ t: POP, n: SCALE[KP], kind: "pop", v: 0.7 });
  [24, 19, 28, 21].forEach((n, i) => notes.push({ t: POP + 120 + i * 140, n, kind: "box", v: 0.15 }));
  notes.push({ t: 5950, kind: "swish", v: 0.2 });
  notes.push({ t: GONE - 280, n: 24, kind: "bell", v: 0.2 });

  /** 白紙の 4 つの角（画面） */
  const C4 = new Float64Array(8);
  const quad = () => {
    proj(-W / 2, -H);
    C4[0] = P[0];
    C4[1] = P[1];
    proj(W / 2, -H);
    C4[2] = P[0];
    C4[3] = P[1];
    proj(W / 2, 0);
    C4[4] = P[0];
    C4[5] = P[1];
    proj(-W / 2, 0);
    C4[6] = P[0];
    C4[7] = P[1];
  };
  const quadPath = (ctx: CanvasRenderingContext2D, dx = 0, dy = 0) => {
    ctx.beginPath();
    ctx.moveTo(C4[0] + dx, C4[1] + dy);
    ctx.lineTo(C4[2] + dx, C4[3] + dy);
    ctx.lineTo(C4[4] + dx, C4[5] + dy);
    ctx.lineTo(C4[6] + dx, C4[7] + dy);
    ctx.closePath();
  };
  /** 絵を、点 (x, y) に、回して・大きさを変えて置く（あとで setTransform でもどす） */
  const put = (ctx: CanvasRenderingContext2D, sp: Sprite, x: number, y: number, rot: number, sx: number, sy: number) => {
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale(sx, sy);
    ctx.drawImage(sp.c, -sp.ox, -sp.oy, sp.w, sp.h);
  };

  return {
    end: END,
    // カードの見本：白紙が持ち上がって、下のページが見えはじめたころ
    preview: 4300,
    notes,
    dispose() {
      for (const s of [...BALL, ...BOW, ...(SHADE ? [SHADE] : [])]) {
        s.c.width = 0;
        s.c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      const T = ctx.getTransform();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      pose(t);
      const lifted = t > TUG;
      // 遠くなって、さいごは見えなくなる（白紙・ひも・ふうせん）
      const ga = 1 - smooth(span(t, GONE - 500, GONE));

      // ── 白紙（持ち上がる前は、画面いっぱい）──
      if (!lifted) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
      } else if (ga > 0) {
        ctx.globalAlpha = ga;
        quad();
        // 下のページに落ちるかげ（持ち上がったばかりのときは近く、高くなると、うすく遠く）
        const near = smooth((t - TUG) / 600) * (1 - smooth(span(t, TUG + 1300, TUG + 2600)));
        if (near > 0.01 && !mini) {
          for (let j = 1; j <= 3; j++) {
            quadPath(ctx, S * 0.012 * j * (0.6 + near), S * 0.02 * j * (0.6 + near));
            ctx.fillStyle = `rgba(31,37,71,${(0.05 * near).toFixed(3)})`;
            ctx.fill();
          }
        }
        quadPath(ctx);
        ctx.fillStyle = paperColor();
        ctx.fill();
        ctx.strokeStyle = "rgba(31,37,71,0.16)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.globalAlpha = ga;

      // ── ふうせんの様子 ──
      for (let k = 0; k < NB; k++) if (t >= TS[k]) balloonAt(k, t);
      const popped = t >= POP;

      // ふうせんが白紙に落とすかげ（白紙が近いあいだだけ）
      if (SHADE) {
        const sa = 1 - smooth(span(t, TUG + 200, TUG + 900));
        if (sa > 0.01) {
          ctx.globalAlpha = sa * ga;
          for (let k = 0; k < NB; k++) {
            if (t < TS[k]) continue;
            const s = (BR * 1.05 * QS[k]) / (BR * 1.15);
            put(ctx, SHADE, QX[k] + S * 0.03 * QS[k], QY[k] + S * 0.045 * QS[k], 0, s, s * 1.08);
            ctx.setTransform(T);
          }
          ctx.globalAlpha = ga;
        }
      }

      // ── ひも ──
      for (let k = 0; k < NB; k++) {
        if (t < TS[k] || (k === KP && popped)) continue;
        // ひもの上の先（ふうせんのむすび目）
        const kx = QX[k] - Math.sin(QR[k]) * BR * 1.22 * QS[k] * QH[k];
        const ky = QY[k] + Math.cos(QR[k]) * BR * 1.22 * QS[k] * QH[k];
        let ex: number;
        let ey: number;
        let cx: number;
        let cy: number;
        if (t < TA[k]) {
          // まだむすばれていない：ふうせんの下に、ゆれながらたれている（下の先は、少しおくれてついてくる）
          const p = span(t, TS[k], TA[k]);
          const lagAt = (lag: number) => {
            const pl = span(t - lag, TS[k], TA[k]);
            return BX[k] + BR * 0.42 * (1 - smooth(pl)) * Math.sin((TAU * (t - lag - TS[k])) / 1150 + PH[k]);
          };
          ex = lagAt(200);
          ey = ky + BL[k] * (1 - 0.04 * (1 - p));
          cx = 2 * lagAt(100) - (kx + ex) / 2;
          cy = (ky + ey) / 2;
        } else {
          // むすばれた：白紙の上のリボンから、ふうせんへ（むすんだとき・引いたときに、ぴんとはじける）
          proj(BX[k] - W / 2, yb - H);
          ex = P[0];
          ey = P[1];
          const tv = t - TA[k];
          const tg = t - TUG;
          let vib = tv < 700 ? S * 0.016 * Math.sin((TAU * tv) / 85) * Math.exp(-tv / 170) : 0;
          if (tg > 0 && tg < 700) vib += S * 0.01 * Math.sin((TAU * tg) / 75) * Math.exp(-tg / 150);
          // ためのときは、少したるむ
          const slack = S * 0.03 * Math.sin(Math.PI * span(t, TUG - DIP, TUG + 60));
          const dx = kx - ex;
          const dy = ky - ey;
          const dl = Math.hypot(dx, dy) || 1;
          cx = (kx + ex) / 2 + (-dy / dl) * (vib + slack * 0.5);
          cy = (ky + ey) / 2 + (dx / dl) * (vib + slack * 0.5) + slack * 0.3;
        }
        ctx.strokeStyle = STR[k];
        ctx.lineWidth = strW * QS[k];
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.quadraticCurveTo(cx, cy, kx, ky);
        ctx.stroke();
      }
      // われたふうせんのひも：リボンから、だらんと下がる（ゆれながら）
      if (popped) {
        const tp = (t - POP) / 1000;
        proj(BX[KP] - W / 2, yb - H);
        const bx = P[0];
        const by = P[1];
        const a = popSide * (Math.PI - Math.PI * Math.exp(-tp / 0.2) * Math.cos(TAU * tp * 1.1)) + PHI;
        const L = BL[KP] * 0.7 * SC;
        const ex = bx + Math.sin(a) * L;
        const ey = by - Math.cos(a) * L;
        const sag = L * 0.28 * Math.abs(Math.sin(a)) + L * 0.06;
        ctx.strokeStyle = STR[KP];
        ctx.lineWidth = strW * SC;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo((bx + ex) / 2 + popSide * L * 0.05, (by + ey) / 2 + sag, ex, ey);
        ctx.stroke();
      }

      // ── リボン（むすばれた瞬間に、ぽんと大きくなる）──
      for (let k = 0; k < NB; k++) {
        if (t < TA[k]) continue;
        proj(BX[k] - W / 2, yb - H);
        const tv = (t - TA[k]) / 1000;
        const grow = tv < 0.3 ? easeOut(tv / 0.16, 2) * (1 + 0.25 * Math.sin(Math.PI * clamp01((tv - 0.08) / 0.22))) : 1;
        if (BOW.length) {
          put(ctx, BOW[k], P[0], P[1], PHI + 0.08 * Math.sin(PH[k]), grow * SC, grow * SC);
          ctx.setTransform(T);
          // むすんだときの、小さな光
          if (tv < 0.32) {
            const e = tv / 0.32;
            ctx.strokeStyle = dyes[k];
            ctx.globalAlpha = (1 - e) * ga;
            ctx.lineWidth = Math.max(1, BR * 0.06);
            ctx.beginPath();
            for (let j = 0; j < 4; j++) {
              const an = -Math.PI / 2 + (j - 1.5) * 0.55;
              const r1 = bowB * (1.3 + 0.8 * e);
              const r2 = r1 + bowB * 0.55 * (1 - e);
              ctx.moveTo(P[0] + Math.cos(an) * r1, P[1] + Math.sin(an) * r1);
              ctx.lineTo(P[0] + Math.cos(an) * r2, P[1] + Math.sin(an) * r2);
            }
            ctx.stroke();
            ctx.globalAlpha = ga;
          }
        } else {
          ctx.fillStyle = dyes[k];
          ctx.beginPath();
          ctx.arc(P[0], P[1], Math.max(1.2, bowB * 0.5) * grow * SC, 0, TAU);
          ctx.fill();
        }
      }

      // ── ふうせん ──
      for (let k = 0; k < NB; k++) {
        if (t < TS[k] || (k === KP && popped)) continue;
        // われるふうせんは、その前に、ぷくっとふくらむ
        const pre = k === KP ? 1 + 0.08 * smooth(span(t, POP - 260, POP)) : 1;
        put(ctx, BALL[k], QX[k], QY[k], QR[k], QS[k] * QW[k] * pre, QS[k] * QH[k] * pre);
        ctx.setTransform(T);
      }

      ctx.globalAlpha = 1;

      // ── われたところ：光の線と、紙ふぶき ──
      if (popped) {
        const tp = (t - POP) / 1000;
        if (tp < 0.3) {
          const e = tp / 0.3;
          ctx.strokeStyle = dyes[KP];
          ctx.globalAlpha = 1 - e;
          ctx.lineWidth = Math.max(1.2, BR * popS * 0.09);
          ctx.beginPath();
          for (let j = 0; j < 10; j++) {
            const an = (TAU * j) / 10 + 0.3;
            const r1 = BR * popS * (0.7 + 1.1 * easeOut(e, 2));
            const r2 = r1 + BR * popS * 0.5 * (1 - e);
            ctx.moveTo(popX + Math.cos(an) * r1, popY + Math.sin(an) * r1);
            ctx.lineTo(popX + Math.cos(an) * r2, popY + Math.sin(an) * r2);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const fade = 1 - smooth(span(t, END - 650, END - 80));
        if (fade > 0) {
          for (const a of CP) a.length = 0;
          for (let i = 0; i < NC; i++) {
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
          ctx.globalAlpha = fade;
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
      }
      ctx.setTransform(T);
    },
  };
};
