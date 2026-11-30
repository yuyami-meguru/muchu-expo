/*
 * 演出「しゃぼん玉」：白紙の上に、大小のしゃぼん玉がふわふわ浮かんでくる。はじけると、その所の紙がとけて丸い穴があき、
 * 穴はゆっくり広がってつながり、下のホームが見えてくる。最後は大きなしゃぼん玉がつづけてはじけて、残りの紙を消す。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙
 * - 100〜：下やよこから、しゃぼん玉がゆれながら浮かんでくる（まくはにじ色にうずまき、ふちはバンダナの 8 色がぐるりと回る）。
 *   3 つに 1 つは、中に音符が入っている
 * - 1300〜5300：しゃぼん玉が 1 つずつはじける（光の輪・しずく・音。中の音符は飛び出して消える）。
 *   はじけた所の紙がとけて穴になり、はじめはゆっくり、だんだん速く広がる。穴のふちには、そのしゃぼん玉の色が少し残る
 * - 5800〜6150：大きなしゃぼん玉が 4 つ、つづけてはじける（8 色の輪・ドミソドの音のあとに鐘）。穴が一気に広がり、
 *   小さなしゃぼん玉が生まれる
 * - 〜6900：紙がすっかり消える。小さなしゃぼん玉がぽつぽつ消えて、7600 で終わり
 *
 * 作り：
 * - しゃぼん玉の絵（まく・光）は、はじめに小さな絵にして作っておき、回したり、少しのばしたりして使う（毎こま描き直さない）
 * - 紙は小さめのキャンバスに描いて（紙の色でぬって、穴を丸くけずる）、画面の大きさに広げる。広げるので、ふちがやわらかくなる。
 *   穴は全部まとめて 1 回でけずり、ふちのやわらかい所は、うすさを変えた線を 4 本重ねる（重くならないように）
 * - 穴の広がる速さは、はじめに「時間までに紙が全部消えるか」を画面の点で確かめて決める。
 *   最後の大きなしゃぼん玉は、紙がいちばん残りそうな所へ浮かんでいって、はじける
 * - しゃぼん玉の動きは式で決める（同じ時刻なら同じ絵）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeOut, fbm, hexRgb, mixHex, rng, SCALE, smooth } from "./util";

const END = 7600;
const POP0 = 1300; // はじめのしゃぼん玉がはじける
const POP1 = 5300; // ふつうのしゃぼん玉は、ここまでにはじける
const FIN = 5800; // 大きなしゃぼん玉がはじけはじめる
const FIN_GAP = 115; // 大きなしゃぼん玉のはじける間
const CLEAR = FIN + 1100; // ここまでに紙が全部とける
const FADE0 = END - 350; // 念のため、最後に残りをうすくする
const LEFT = 0.42; // 大きなしゃぼん玉の前に残しておく紙の割合（見た目の穴の大きさで数える）
const OPEN = 0.25; // 穴が、しゃぼん玉の大きさまで開く長さ（秒）
const FSTEP = 4; // 穴のふちのやわらかい所を、何段で描くか
const TREMBLE = 350; // はじける前に、ぷるぷるする長さ
const TAU = Math.PI * 2;

// はじける順に鳴らす音（ドレミソラと高いドが中心。ときどきファ・シ）。色＝音の高さ
const MELODY = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 3, 4, 5, 4, 2, 4, 5, 6, 7, 5, 4, 2, 4, 5];
// 大きなしゃぼん玉（ドミソド）
const FIN_NOTES = [0, 2, 4, 7];
const GLYPHS = ["♪", "♫", "♪", "♬"];
const GLYPH_PX = 64; // 音符の字は、この大きさで描いてから縮める（字の大きさを毎こま作らない）

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** 8 色を輪にした、にじ色（h は 0〜1 でひと回り）。out に 0〜1 の rgb を入れる */
function rainbow(dy: [number, number, number][], h: number, out: Float64Array) {
  const x = (((h % 1) + 1) % 1) * 8;
  const i = Math.floor(x);
  const f = smooth(x - i);
  const a = dy[i % 8];
  const b = dy[(i + 1) % 8];
  out[0] = a[0] + (b[0] - a[0]) * f;
  out[1] = a[1] + (b[1] - a[1]) * f;
  out[2] = a[2] + (b[2] - a[2]) * f;
}

/** しゃぼん玉のまく（にじ色のうずまき＋ふち）。半径 rr px の絵（まわりに少しすき間） */
function makeFilm(rr: number, dy: [number, number, number][], seed: number) {
  const B = 2 * Math.ceil(rr * 1.02) + 4;
  const c = canvas(B, B);
  const x = c.getContext("2d");
  if (!x) return c;
  const img = x.createImageData(B, B);
  const d = img.data;
  const half = B / 2;
  const s1 = 3.1 + seed * 7.13;
  const s2 = 1.7 + seed * 3.71;
  const film = new Float64Array(3);
  const rim = new Float64Array(3);
  for (let j = 0; j < B; j++)
    for (let i = 0; i < B; i++) {
      const dx = (i + 0.5 - half) / rr;
      const dyy = (j + 0.5 - half) / rr;
      const rho = Math.hypot(dx, dyy);
      const aa = clamp01((1 - rho) * rr + 0.5);
      if (aa <= 0) continue;
      const th = Math.atan2(dyy, dx);
      // うずまき（内側ほど強くねじる）
      const sw = 2.4 * (1 - rho * rho);
      const cs = Math.cos(sw);
      const sn = Math.sin(sw);
      const ux = dx * cs - dyy * sn;
      const uy = dx * sn + dyy * cs;
      const thick = fbm(ux * 1.6 + s1, uy * 1.6 + s2) + 0.35 * dyy;
      rainbow(dy, thick * 1.5 + (0.08 * th) / TAU, film);
      const bands = 0.5 + 0.5 * Math.sin(thick * 14);
      const af = (0.015 + 0.24 * smooth((rho - 0.5) / 0.5)) * (0.45 + 0.55 * bands);
      // ふち：まわりをぐるりと 8 色
      const rw = smooth((rho - 0.88) / 0.12);
      rainbow(dy, th / TAU + 0.12 * thick, rim);
      const ew = smooth((rho - 0.955) / 0.045); // いちばん外の、少しこい線（白い紙の上でも見えるように）
      const k = j * B * 4 + i * 4;
      const dark = 1 - 0.32 * ew;
      d[k] = 255 * (film[0] + (rim[0] - film[0]) * rw) * dark;
      d[k + 1] = 255 * (film[1] + (rim[1] - film[1]) * rw) * dark;
      d[k + 2] = 255 * (film[2] + (rim[2] - film[2]) * rw) * dark;
      d[k + 3] = 255 * aa * Math.min(0.86, 0.02 + af * (1 - rw) + 0.6 * rw + 0.22 * ew);
    }
  x.putImageData(img, 0, 0);
  return c;
}

/** しゃぼん玉の光（左上の大きな光・小さな光・ふちの光）。回さないで使う */
function makeShine(rr: number) {
  const B = 2 * Math.ceil(rr * 1.02) + 4;
  const c = canvas(B, B);
  const x = c.getContext("2d");
  if (!x) return c;
  const h = B / 2;
  const ell = (cx: number, cy: number, rx: number, ry: number, rot: number, a0: number) => {
    x.save();
    x.translate(h + cx * rr, h + cy * rr);
    x.rotate(rot);
    x.scale(1, ry / rx);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, rx * rr);
    g.addColorStop(0, `rgba(255,255,255,${a0})`);
    g.addColorStop(0.5, `rgba(255,255,255,${a0 * 0.42})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.beginPath();
    x.arc(0, 0, rx * rr, 0, TAU);
    x.fill();
    x.restore();
  };
  // 右下の、少しくらい映りこみ（白い紙の上でも、丸くふくらんで見えるように）
  x.save();
  x.beginPath();
  x.arc(h, h, rr * 0.99, 0, TAU);
  x.clip();
  const sh = x.createRadialGradient(h - 0.25 * rr, h - 0.3 * rr, 0, h - 0.25 * rr, h - 0.3 * rr, 1.3 * rr);
  sh.addColorStop(0, "rgba(31,37,71,0)");
  sh.addColorStop(0.72, "rgba(31,37,71,0)");
  sh.addColorStop(1, "rgba(31,37,71,0.09)");
  x.fillStyle = sh;
  x.fillRect(0, 0, B, B);
  x.restore();
  ell(-0.38, -0.42, 0.32, 0.17, -0.8, 0.85);
  ell(-0.47, -0.5, 0.075, 0.05, -0.8, 1);
  ell(0.45, 0.5, 0.15, 0.065, -0.8, 0.5);
  x.lineCap = "round";
  x.strokeStyle = "rgba(255,255,255,0.5)";
  x.lineWidth = Math.max(1, 0.045 * rr);
  x.beginPath();
  x.arc(h, h, 0.85 * rr, 3.45, 4.5);
  x.stroke();
  x.strokeStyle = "rgba(255,255,255,0.25)";
  x.lineWidth = Math.max(1, 0.035 * rr);
  x.beginPath();
  x.arc(h, h, 0.87 * rr, 0.3, 1.25);
  x.stroke();
  return c;
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const R = rng((env.seed + 3) * 9173 + 5003);
  const dyes = env.dyes.map((c) => hexRgb(c));
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);

  // ── 1. ふつうのしゃぼん玉：はじける場所を、画面にむらなく散らす ──
  const area = (W * H) / (S * S); // 正方形の何こぶんか
  const NN = mini ? 12 : Math.round(Math.min(26, Math.max(14, 11 * area)));
  const NF = mini ? 3 : 4; // 最後の大きなしゃぼん玉
  const NB = NN + NF;
  const PX = new Float64Array(NB); // はじける場所（px）
  const PY = new Float64Array(NB);
  const TP = new Float64Array(NB); // はじける時刻（ミリ秒）
  const BR = new Float64Array(NB); // 半径（px）
  const VX = new Float64Array(NB); // 浮かぶ速さ（px/秒）
  const VY = new Float64Array(NB);
  const AX = new Float64Array(NB); // ゆれ（px・rad/秒・はじめの位置）
  const WX = new Float64Array(NB);
  const QX = new Float64Array(NB);
  const AY = new Float64Array(NB);
  const WY = new Float64Array(NB);
  const QY = new Float64Array(NB);
  const ROT0 = new Float64Array(NB); // まくの回り
  const ROTW = new Float64Array(NB);
  const WA = new Float64Array(NB); // のび（ぷるぷる）
  const WW = new Float64Array(NB);
  const WP = new Float64Array(NB);
  const PSI = new Float64Array(NB);
  const FV = new Uint8Array(NB); // まくの絵の番号
  const COL = new Uint8Array(NB); // 色（＝音の高さ）
  const TIN = new Float64Array(NB); // 画面に入ってくる時刻
  const GL = new Uint8Array(NB); // 中に入っている音符（0：なし、1〜：GLYPHS の番号＋1）

  {
    // 画面をます目に分けて、1 ますに 1 つずつ（ます目より少し多い数は、あいた所へ）
    const gc = Math.max(2, Math.round(Math.sqrt((NN * W) / H)));
    const gr = Math.max(2, Math.ceil(NN / gc));
    const cells: number[] = [];
    for (let i = 0; i < gc * gr; i++) cells.push(i);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      const tmp = cells[i];
      cells[i] = cells[j];
      cells[j] = tmp;
    }
    for (let b = 0; b < NN; b++) {
      const cell = cells[b % cells.length];
      const ci = cell % gc;
      const cj = Math.floor(cell / gc);
      PX[b] = ((ci + 0.15 + 0.7 * R()) / gc) * W;
      PY[b] = ((cj + 0.15 + 0.7 * R()) / gr) * H;
      BR[b] = S * (0.028 + 0.062 * Math.pow(R(), 1.5));
    }
  }
  for (let b = NN; b < NB; b++) BR[b] = S * (0.11 + 0.02 * R());

  // ゆれ・回り（どのしゃぼん玉も）
  for (let b = 0; b < NB; b++) {
    AX[b] = S * (0.012 + 0.025 * R());
    WX[b] = 1.1 + 1.1 * R();
    QX[b] = R() * TAU;
    AY[b] = S * (0.006 + 0.01 * R());
    WY[b] = 1.4 + 1.2 * R();
    QY[b] = R() * TAU;
    ROT0[b] = R() * TAU;
    ROTW[b] = (R() < 0.5 ? -1 : 1) * (0.25 + 0.35 * R());
    WA[b] = 0.022 + 0.02 * R();
    WW[b] = 2.2 + 1.8 * R();
    WP[b] = R() * TAU;
    PSI[b] = R() * TAU;
    FV[b] = b % 3;
  }

  /** 画面の外から、はじける場所まで来るのにかかる時間（秒）。速さが決まってから数える */
  const travel = (b: number) => {
    const m = BR[b] * 1.15 + AX[b] + AY[b] + 2;
    let tt = Infinity;
    if (VY[b] < 0) tt = Math.min(tt, (H + m - PY[b]) / -VY[b]);
    if (VX[b] > 0) tt = Math.min(tt, (PX[b] + m) / VX[b]);
    if (VX[b] < 0) tt = Math.min(tt, (W + m - PX[b]) / -VX[b]);
    return tt;
  };

  // ふつうのしゃぼん玉の速さ：下から（多い）か、よこのはしの近くはよこから
  for (let b = 0; b < NN; b++) {
    const big = BR[b] / S;
    const side = R();
    if (PX[b] < W * 0.28 && side < 0.45) {
      VX[b] = W * (0.07 + 0.05 * R());
      VY[b] = -H * (0.04 + 0.05 * R());
    } else if (PX[b] > W * 0.72 && side < 0.45) {
      VX[b] = -W * (0.07 + 0.05 * R());
      VY[b] = -H * (0.04 + 0.05 * R());
    } else {
      VX[b] = (R() - 0.5) * 0.05 * W;
      VY[b] = -H * (0.17 + 0.1 * R()) * (1.15 - 2 * big);
    }
  }
  // はじける時刻：画面に入るのが 0.1 秒より後になるように。早く来られるものから順に、POP0〜POP1 にならべる
  {
    const ord = Array.from({ length: NN }, (_, i) => i);
    const early = ord.map((b) => 100 + 1000 * travel(b));
    ord.sort((a, b) => early[a] - early[b]);
    ord.forEach((b, k) => {
      const slot = POP0 + (k / Math.max(1, NN - 1)) * (POP1 - POP0) + (R() - 0.5) * 120;
      // 間に合わないときは、少し速く浮かばせる
      if (early[b] > POP1) {
        const f = (early[b] - 100) / (POP1 - 100);
        VX[b] *= f;
        VY[b] *= f;
      }
      TP[b] = Math.max(Math.min(early[b], POP1), slot);
    });
    // 色（＝音）は、はじける順に旋律をたどる
    ord.sort((a, b) => TP[a] - TP[b]);
    ord.forEach((b, k) => {
      COL[b] = MELODY[k % MELODY.length];
      // 3 つに 1 つのしゃぼん玉には、音符が入っている（はじけると、音符が飛び出して消える）
      if (k % 3 === 1) GL[b] = 1 + (k % GLYPHS.length);
    });
  }

  // ── 2. 穴の広がり方 ──
  // 穴の半径（必ず紙が消えている所の半径。px）：はじけてすぐ、しゃぼん玉の大きさまで開き、そのあとゆっくり広がる
  const HG = new Float64Array(NB); // 広がる速さ（倍率をかける前）
  for (let b = 0; b < NN; b++) HG[b] = S * 0.05 * (0.8 + 0.4 * R());
  for (let b = NN; b < NB; b++) HG[b] = S * 0.24 * (0.85 + 0.3 * R());
  let G = 1; // ふつうの穴の倍率
  let GF = 1; // 大きなしゃぼん玉の穴の倍率
  const holeR = (b: number, t: number) => {
    const tau = (t - TP[b]) / 1000;
    if (tau <= 0) return 0;
    // ふつうの穴は、はじめはゆっくり、だんだん速く広がる（じわじわ）。大きなしゃぼん玉の穴は、はじめに一気に広がる
    return BR[b] * easeOut(tau / OPEN, 3) + (b < NN ? G * HG[b] * tau * Math.sqrt(tau) : GF * HG[b] * Math.pow(tau, 0.7));
  };
  const WF = 0.018 * S + 2; // 穴のふちの、やわらかい所の幅（px）
  // 確かめる点（はしも入れる）
  const step = S / (mini ? 9 : 15);
  const gxN = Math.ceil(W / step) + 1;
  const gyN = Math.ceil(H / step) + 1;
  const NS = gxN * gyN;
  const SX = new Float64Array(NS);
  const SY = new Float64Array(NS);
  for (let j = 0; j < gyN; j++)
    for (let i = 0; i < gxN; i++) {
      SX[j * gxN + i] = (i / (gxN - 1)) * W;
      SY[j * gxN + i] = (j / (gyN - 1)) * H;
    }
  /** 時刻 t に、まだ紙が残っている点の数（穴は 0〜nb-1 番。穴の半径に add px を足して数える。マイナスなら、その分だけ内側まで消えていること） */
  const leftAt = (t: number, nb: number, add = 0, stopAt = Infinity) => {
    for (let b = 0; b < nb; b++) {
      const r0 = holeR(b, t);
      RT[b] = r0 > 0 ? Math.max(0, r0 + add) : -1;
    }
    let n = 0;
    for (let s = 0; s < NS; s++) {
      let ok = false;
      for (let b = 0; b < nb && !ok; b++) ok = RT[b] >= 0 && D2[s * NB + b] <= RT[b] * RT[b];
      if (!ok && ++n > stopAt) return n;
    }
    return n;
  };
  // 点と穴の真ん中のきょり（2 乗。大きなしゃぼん玉の分は、場所が決まってから入れる）
  const D2 = new Float64Array(NS * NB);
  const RT = new Float64Array(NB);
  const fillD2 = (b: number) => {
    for (let s = 0; s < NS; s++) D2[s * NB + b] = (SX[s] - PX[b]) ** 2 + (SY[s] - PY[b]) ** 2;
  };
  for (let b = 0; b < NN; b++) fillD2(b);
  // ふつうの穴：大きなしゃぼん玉の時刻に、紙が LEFT ぐらい残るように
  {
    let lo = 0.02;
    let hi = 12;
    for (let it = 0; it < 22; it++) {
      G = (lo + hi) / 2;
      if (leftAt(FIN, NN, WF * 0.6) > NS * LEFT) lo = G;
      else hi = G;
    }
    G = (lo + hi) / 2;
  }
  // 大きなしゃぼん玉：紙がいちばん残りそうな所（穴のふちからいちばん遠い点）へ
  for (let f = 0; f < NF; f++) {
    const b = NN + f;
    TP[b] = FIN + f * FIN_GAP;
    let best = -1;
    let bd = -Infinity;
    for (let s = 0; s < NS; s++) {
      let dmin = Infinity;
      for (let o = 0; o < b; o++) {
        const r = o < NN ? holeR(o, FIN + 300) : BR[o] * 2.2;
        dmin = Math.min(dmin, Math.hypot(SX[s] - PX[o], SY[s] - PY[o]) - r);
      }
      if (dmin > bd) {
        bd = dmin;
        best = s;
      }
    }
    // しゃぼん玉が画面からはみ出さない所まで、内側へ寄せる
    const m = BR[b] * 1.15;
    PX[b] = Math.min(W - m, Math.max(m, SX[best]));
    PY[b] = Math.min(H - m, Math.max(m, SY[best]));
    fillD2(b);
    COL[b] = FIN_NOTES[f % FIN_NOTES.length];
    GL[b] = 1 + (f % GLYPHS.length);
    // 下から、ゆっくり大きく浮かんでくる（間に合う速さで）
    VX[b] = (R() - 0.5) * 0.03 * W;
    VY[b] = -H * 0.13;
    const need = travel(b) * 1000 + 150;
    if (need > TP[b]) VY[b] *= need / TP[b];
  }
  // 大きなしゃぼん玉の穴：CLEAR までに紙が全部消えるように
  {
    let lo = 0.05;
    let hi = 40;
    for (let it = 0; it < 22; it++) {
      GF = (lo + hi) / 2;
      // 点と点のあいだに紙が残らないように、点のまわりまで消えていることを確かめる
      if (leftAt(CLEAR, NB, -0.75 * step, 0) > 0) lo = GF;
      else hi = GF;
    }
    GF = hi;
  }
  for (let b = 0; b < NB; b++) TIN[b] = TP[b] - travel(b) * 1000;
  let firstPop = Infinity;
  for (let b = 0; b < NB; b++) firstPop = Math.min(firstPop, TP[b]);
  // 描く順：大きいものを先に（小さいものが手前）
  const ORDER = Array.from({ length: NB }, (_, i) => i).sort((a, b) => BR[b] - BR[a]);

  // ── 3. 音（はじけるたびに、その色の音。最後は鐘）──
  const notes: Note[] = [];
  for (let b = 0; b < NB; b++) notes.push({ t: Math.round(TP[b]), n: SCALE[COL[b]], kind: "pop", v: b < NN ? 0.42 + 0.06 * R() : 0.55 });
  notes.push({ t: FIN + 330, n: SCALE[0], kind: "bell", v: 0.32 });
  notes.push({ t: FIN + 480, n: SCALE[4], kind: "bell", v: 0.28 });
  notes.push({ t: FIN + 640, n: SCALE[7], kind: "bell", v: 0.34 });

  // ── 4. 絵の部品（はじめに 1 回だけ作る）──
  let maxR = 0;
  for (let b = 0; b < NB; b++) maxR = Math.max(maxR, BR[b]);
  const RR = Math.min(160, Math.max(14, Math.ceil(maxR * dpr))); // しゃぼん玉の絵の半径（px）
  const FILM = [0, 1, 2].map((v) => makeFilm(RR, dyes, v + env.seed * 0.37));
  const SHINE = makeShine(RR);
  const FB = FILM[0].width;

  // 紙を描く小さなキャンバス（18 万画素ぐらい。パソコンでは画面の 4 割ぐらいの細かさ。広げるとふちがやわらかくなる）
  const q = Math.min(1, Math.sqrt(180000 / (W * H)));
  const mw = Math.ceil(W * q);
  const mh = Math.ceil(H * q);
  const PC = canvas(mw, mh);
  const pctx = PC.getContext("2d");
  const HR = new Float64Array(NB); // このこまの穴の半径（px）
  const HON = new Uint8Array(NB); // このこまで描く穴（ほかの穴にすっぽり入った穴は描かない）

  // しずく（はじけたときに、まわりへ飛ぶ小さな玉）
  const ND = mini ? 6 : 12;
  const DA = new Float64Array(NB * ND); // 向き
  const DV = new Float64Array(NB * ND); // 速さ（px/秒）
  const DS = new Float64Array(NB * ND); // 大きさ（px）
  for (let b = 0; b < NB; b++)
    for (let k = 0; k < ND; k++) {
      DA[b * ND + k] = ((k + 0.5 * R()) / ND) * TAU;
      DV[b * ND + k] = BR[b] * (2.4 + 1.8 * R()) + S * 0.12;
      DS[b * ND + k] = Math.max(0.8, S * 0.0042 * (0.6 + 0.8 * R()) * (b < NN ? 1 : 1.4));
    }
  const DROP = env.dyes.map((c) => mixHex(c, "#ffffff", 0.2));

  // 大きなしゃぼん玉がはじけると、小さなしゃぼん玉が生まれる（しばらく浮かんで、ぽつぽつ消える）
  const KPER = mini ? 2 : 5;
  const NK = NF * KPER;
  const KB = new Uint8Array(NK); // 生んだしゃぼん玉
  const KX = new Float64Array(NK);
  const KY = new Float64Array(NK);
  const KVX = new Float64Array(NK);
  const KVY = new Float64Array(NK);
  const KR = new Float64Array(NK);
  const KT1 = new Float64Array(NK); // 消える時刻
  const KAX = new Float64Array(NK);
  const KWX = new Float64Array(NK);
  const KQX = new Float64Array(NK);
  const KCOL = new Uint8Array(NK);
  for (let i = 0; i < NK; i++) {
    const b = NN + Math.floor(i / KPER);
    const a = R() * TAU;
    const d = BR[b] * (0.15 + 0.5 * R());
    KB[i] = b;
    KX[i] = PX[b] + Math.cos(a) * d;
    KY[i] = PY[b] + Math.sin(a) * d;
    KVX[i] = Math.cos(a) * S * (0.05 + 0.08 * R());
    KVY[i] = Math.sin(a) * S * 0.05 - H * (0.04 + 0.05 * R());
    KR[i] = S * (0.011 + 0.012 * R());
    KT1[i] = Math.min(END - 260, TP[b] + 700 + 850 * R());
    KAX[i] = S * 0.01 * (0.5 + R());
    KWX[i] = 2 + 2 * R();
    KQX[i] = R() * TAU;
    KCOL[i] = Math.floor(R() * 8);
  }
  const K2 = new Float64Array(2);
  const kidAt = (i: number, t: number) => {
    const tau = (t - TP[KB[i]]) / 1000;
    K2[0] = KX[i] + KVX[i] * tau + KAX[i] * (Math.sin(KWX[i] * tau + KQX[i]) - Math.sin(KQX[i]));
    K2[1] = KY[i] + KVY[i] * tau;
  };
  const FLASH = env.dyes.map((c) => mixHex(c, "#ffffff", 0.1));
  const FONT = `700 ${GLYPH_PX}px ${env.font}`;
  /** 音符を描く（x, y が真ん中、size は高さ px、rot は回り） */
  const glyph = (ctx: CanvasRenderingContext2D, T: DOMMatrix, g: number, x: number, y: number, size: number, rot: number) => {
    const k = size / GLYPH_PX;
    const c = Math.cos(rot) * k;
    const s = Math.sin(rot) * k;
    ctx.setTransform(T.a * c, T.d * s, -T.a * s, T.d * c, T.a * x + T.e, T.d * y + T.f);
    ctx.fillText(GLYPHS[g - 1], 0, 0);
  };

  /** しゃぼん玉 b の、時刻 t の場所（out[0], out[1]） */
  const P2 = new Float64Array(2);
  const posAt = (b: number, t: number) => {
    const tau = (t - TP[b]) / 1000;
    const ts = t / 1000;
    const tp = TP[b] / 1000;
    P2[0] = PX[b] + VX[b] * tau + AX[b] * (Math.sin(WX[b] * ts + QX[b]) - Math.sin(WX[b] * tp + QX[b]));
    P2[1] = PY[b] + VY[b] * tau + AY[b] * (Math.sin(WY[b] * ts + QY[b]) - Math.sin(WY[b] * tp + QY[b]));
  };

  return {
    end: END,
    preview: 3500,
    notes,
    // 終わったら、しゃぼん玉のまく・光・紙の絵のメモリを返す（v0.32.2）
    dispose() {
      for (const c of [...FILM, SHINE, PC]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      const T = ctx.getTransform();
      const ka = T.a;
      const kd = T.d;
      const ke = T.e;
      const kf = T.f;

      // ── 紙（穴があく前は、そのままぬる）──
      if (t < firstPop) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
      } else if (pctx && t < CLEAR) {
        // CLEAR のあとは、紙はもう残っていない（はじめに点で確かめてある）
        pctx.setTransform(1, 0, 0, 1, 0, 0);
        pctx.globalAlpha = 1;
        pctx.globalCompositeOperation = "source-over";
        pctx.clearRect(0, 0, mw, mh);
        pctx.fillStyle = env.paper;
        pctx.fillRect(0, 0, mw, mh);
        // このこまの穴の大きさ。ほかの穴の、必ず消える所にすっぽり入る穴は描かない（重さを減らす）
        for (let b = 0; b < NB; b++) HR[b] = holeR(b, t);
        for (let b = 0; b < NB; b++) {
          HON[b] = HR[b] > 0 ? 1 : 0;
          for (let o = 0; o < NB && HON[b]; o++) {
            if (o === b || HR[o] <= HR[b]) continue;
            if (Math.hypot(PX[b] - PX[o], PY[b] - PY[o]) + HR[b] + WF * 1.3 <= HR[o]) HON[b] = 0;
          }
        }
        // 穴をけずる：必ず消える所は、全部の穴をまとめて 1 回でぬる
        pctx.globalCompositeOperation = "destination-out";
        pctx.fillStyle = "#000";
        pctx.strokeStyle = "#000";
        pctx.beginPath();
        for (let b = 0; b < NB; b++) {
          if (!HON[b]) continue;
          pctx.moveTo(q * (PX[b] + HR[b]), q * PY[b]);
          pctx.arc(q * PX[b], q * PY[b], q * HR[b], 0, TAU);
        }
        pctx.fill();
        // ふちのやわらかい所（外へ行くほど、うすく消す）
        pctx.lineWidth = (q * WF) / FSTEP + 0.6;
        for (let st = 0; st < FSTEP; st++) {
          const off = (WF * (st + 0.5)) / FSTEP;
          pctx.globalAlpha = 1 - (st + 0.5) / FSTEP;
          pctx.beginPath();
          for (let b = 0; b < NB; b++) {
            if (!HON[b]) continue;
            pctx.moveTo(q * (PX[b] + HR[b] + off), q * PY[b]);
            pctx.arc(q * PX[b], q * PY[b], q * (HR[b] + off), 0, TAU);
          }
          pctx.stroke();
        }
        // 穴のふちに残る、しゃぼん玉の色（紙の上だけ）
        pctx.globalCompositeOperation = "source-atop";
        pctx.lineWidth = q * WF * 1.3;
        for (let b = 0; b < NB; b++) {
          if (!HON[b]) continue;
          const tau = (t - TP[b]) / 1000;
          const a = smooth(tau / 0.12) * Math.exp(-tau / (b < NN ? 1.3 : 0.7)) * (b < NN ? 0.7 : 0.6);
          if (a < 0.03) continue;
          pctx.globalAlpha = a;
          pctx.strokeStyle = env.dyes[COL[b]];
          pctx.beginPath();
          pctx.arc(q * PX[b], q * PY[b], q * (HR[b] + WF * 0.55), 0, TAU);
          pctx.stroke();
        }
        pctx.globalAlpha = 1;
        pctx.globalCompositeOperation = "source-over";
        pctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = t > FADE0 ? clamp01((END - t) / (END - FADE0)) : 1;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(PC, 0, 0, mw / q, mh / q);
        ctx.globalAlpha = 1;
      }

      // ── しゃぼん玉 ──
      ctx.font = FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let n = 0; n < NB; n++) {
        const b = ORDER[n];
        if (t >= TP[b] || t < TIN[b]) continue;
        posAt(b, t);
        const x = P2[0];
        const y = P2[1];
        const r = BR[b];
        if (x + r * 1.2 < 0 || x - r * 1.2 > W || y + r * 1.2 < 0 || y - r * 1.2 > H) continue;
        const ts = t / 1000;
        // のび（ゆっくりぷるぷる。はじける前は強く）
        const left = TP[b] - t;
        const tr = left < TREMBLE ? smooth(1 - left / TREMBLE) : 0;
        const e = WA[b] * Math.sin(WW[b] * ts + WP[b]) + 0.06 * tr * Math.sin(t * 0.055 + b * 1.7);
        const psi = PSI[b] + 0.6 * ts;
        const c2 = Math.cos(2 * psi);
        const s2 = Math.sin(2 * psi);
        const k = r / RR;
        // 中の音符（まくの向こうで、ゆらゆら）
        if (GL[b]) {
          ctx.globalAlpha = 0.78;
          ctx.fillStyle = env.dyes[COL[b]];
          glyph(ctx, T, GL[b], x, y + Math.sin(ts * 2.1 + b) * r * 0.06, r * 0.85, 0.2 * Math.sin(ts * 1.3 + b * 0.7));
          ctx.globalAlpha = 1;
        }
        // まく（回る）
        const th = ROT0[b] + ROTW[b] * ts;
        const ct = Math.cos(th);
        const st = Math.sin(th);
        const m00 = ((1 + e * c2) * ct + e * s2 * st) * k;
        const m01 = (-(1 + e * c2) * st + e * s2 * ct) * k;
        const m10 = (e * s2 * ct + (1 - e * c2) * st) * k;
        const m11 = (-e * s2 * st + (1 - e * c2) * ct) * k;
        ctx.setTransform(ka * m00, kd * m10, ka * m01, kd * m11, ka * x + ke, kd * y + kf);
        ctx.drawImage(FILM[FV[b]], -FB / 2, -FB / 2);
        // 光（回さない）
        ctx.setTransform(ka * (1 + e * c2) * k, kd * e * s2 * k, ka * e * s2 * k, kd * (1 - e * c2) * k, ka * x + ke, kd * y + kf);
        ctx.drawImage(SHINE, -FB / 2, -FB / 2);
      }
      ctx.setTransform(T);

      // ── はじけて飛び出した音符（上へのぼって消える）──
      for (let b = 0; b < NB; b++) {
        if (!GL[b]) continue;
        const tau = (t - TP[b]) / 1000;
        if (tau < 0 || tau > 1) continue;
        const r = BR[b];
        ctx.globalAlpha = 0.9 * (1 - tau) * (1 - tau);
        ctx.fillStyle = env.dyes[COL[b]];
        glyph(ctx, T, GL[b], PX[b] + r * 0.15 * Math.sin(tau * 5), PY[b] - r * 1.1 * easeOut(tau, 2.2), r * (0.85 + 0.3 * tau), 0.25 * Math.sin(tau * 4));
      }
      ctx.setTransform(T);
      ctx.globalAlpha = 1;

      // ── 小さなしゃぼん玉（生まれてふくらみ、しばらく浮かぶ）──
      for (let i = 0; i < NK; i++) {
        const b = KB[i];
        if (t < TP[b] || t >= KT1[i]) continue;
        kidAt(i, t);
        const tau = (t - TP[b]) / 1000;
        const k = (KR[i] * (0.25 + 0.75 * easeOut(tau / 0.3, 2))) / RR;
        const th = ROT0[b] + i * 1.3 + 0.8 * tau;
        const ct = Math.cos(th) * k;
        const st = Math.sin(th) * k;
        ctx.setTransform(ka * ct, kd * st, -ka * st, kd * ct, ka * K2[0] + ke, kd * K2[1] + kf);
        ctx.drawImage(FILM[i % 3], -FB / 2, -FB / 2);
        ctx.setTransform(ka * k, 0, 0, kd * k, ka * K2[0] + ke, kd * K2[1] + kf);
        ctx.drawImage(SHINE, -FB / 2, -FB / 2);
      }
      ctx.setTransform(T);
      for (let i = 0; i < NK; i++) {
        const tau = (t - KT1[i]) / 1000;
        if (tau < 0 || tau > 0.22) continue;
        kidAt(i, KT1[i]);
        const p = tau / 0.22;
        ctx.globalAlpha = (1 - p) * (1 - p);
        ctx.strokeStyle = FLASH[KCOL[i]];
        ctx.lineWidth = Math.max(0.6, KR[i] * 0.12 * (1 - p));
        ctx.beginPath();
        ctx.arc(K2[0], K2[1], KR[i] * (1 + 0.45 * easeOut(p, 2)), 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // ── はじけた光の輪と、しずく ──
      for (let b = 0; b < NB; b++) {
        const tau = (t - TP[b]) / 1000;
        if (tau < 0 || tau > 0.7) continue;
        const r = BR[b];
        const x = PX[b];
        const y = PY[b];
        if (b >= NN && tau < 0.45) {
          // 大きなしゃぼん玉：8 色の輪が広がる
          const p = tau / 0.45;
          const rr = r * (1.05 + 0.55 * easeOut(p, 2.5));
          ctx.globalAlpha = (1 - p) * (1 - p) * 0.9;
          ctx.lineWidth = Math.max(1, r * 0.09 * (1 - p));
          for (let i = 0; i < 8; i++) {
            ctx.strokeStyle = env.dyes[i];
            ctx.beginPath();
            ctx.arc(x, y, rr, ROT0[b] + (i * TAU) / 8, ROT0[b] + ((i + 1) * TAU) / 8);
            ctx.stroke();
          }
        }
        if (tau < 0.3) {
          const p = tau / 0.3;
          const rr = r * (1 + 0.32 * easeOut(p, 2));
          ctx.globalAlpha = (1 - p) * (1 - p);
          ctx.lineWidth = Math.max(0.8, r * 0.07 * (1 - p));
          ctx.strokeStyle = FLASH[COL[b]];
          ctx.beginPath();
          ctx.arc(x, y, rr * 1.04, 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = Math.max(0.6, r * 0.04 * (1 - p));
          ctx.beginPath();
          ctx.arc(x, y, rr, 0, TAU);
          ctx.stroke();
        }
        if (tau < 0.65) {
          const life = 1 - tau / 0.65;
          const kd2 = 3.5;
          const ek = (1 - Math.exp(-kd2 * tau)) / kd2;
          const fall = ((S * 1.4) / kd2) * (tau - ek);
          ctx.globalAlpha = life * life * 0.95;
          // ふつうはそのしゃぼん玉の色。大きなしゃぼん玉は 8 色のしずく
          const nc = b < NN ? 1 : 8;
          for (let c = 0; c < nc; c++) {
            ctx.fillStyle = DROP[b < NN ? COL[b] : c];
            ctx.beginPath();
            for (let k = c; k < ND; k += nc) {
              const i = b * ND + k;
              const a = DA[i];
              const d = r * 0.95 + DV[i] * ek;
              const dx = x + Math.cos(a) * d;
              const dy = y + Math.sin(a) * d + fall;
              const s = DS[i] * (0.5 + 0.5 * life);
              ctx.moveTo(dx + s, dy);
              ctx.arc(dx, dy, s, 0, TAU);
            }
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    },
  };
};
