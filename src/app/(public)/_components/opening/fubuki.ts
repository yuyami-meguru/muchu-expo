/*
 * 演出「紙ふぶき」：白紙に細いひびが入り、紙がやぶれて、たくさんの紙きれになって舞う。
 * 紙きれは、表が白・裏がバンダナの 8 色のどれか。はがれると、くるりと裏返って色になり、ひらひらゆれながら落ちていく
 * （「同じ白から、それぞれの色へ。」）。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙（前の白紙と切れ目なくつながる）
 * - 260〜：真ん中の少し上から、細いひびがのびる（はじめはゆっくり、だんだん速く、画面のはしまで）
 * - 1000〜1450：真ん中の紙きれが、ぷるぷるふるえて少し浮く
 * - 1450：真ん中がはじける（紙きれが外へ飛び、小さな紙ふぶきがふき出す）
 * - 1450〜4400：ひびにかこまれた所から順に、紙きれが少し浮いて、はがれて飛ぶ（真ん中から外へ。下のホームが真ん中から見えてくる）。
 *   色が見えるたびに音が鳴り、ドレミソ…と上っていく。音を鳴らした紙きれの裏には、白い音符
 * - 〜7800：紙きれは、左右にゆれ、だんだん小さく（遠く）なりながら落ちて、画面の下へ消える（ド・ソ・ミ・ドと下りる音）
 *
 * 作り：
 * - 紙を、少しずらした格子（四角と、ときどき三角）に分ける。ふちは少しぎざぎざ。となりどうしで同じふちを使うので、すき間なくぴったり
 * - ひびは、はじまりの点から「ふちをたどった道のりが近い順」にのびる（道のりに少しむらを足す）。はがれる少し前に、ひびが開く（太く、こく）
 * - 飛ぶ紙きれの動きは、式で決める（空気でだんだんおそくなる・重さで落ちる・左右にゆれる）。同じ時刻なら同じ絵
 * - 裏返りは「ある向きの軸のまわりの回転」を、その向きに縮めて描く（cos）。光の当たり方で明るさを少し変える
 *   多くの紙きれは、1 回裏返ったら色の面を見せたまま、落ち葉のようにゆらゆら（ゆれる向きとかたむきをそろえる）。少しはくるくる回り続ける
 * - 色の文字列は前もって作っておく（1 こまごとに作らない）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, hexRgb, rng, SCALE, smooth, span } from "./util";

const END = 7800; // 終わり（紙きれがみんな画面の下へ消える）
const CRACK0 = 260; // ひびが入りはじめる
const BURST = 1450; // 真ん中がはじける
const SHAKE = 450; // はじける前に、真ん中がふるえる長さ
const LIFT = 240; // はがれる前に、紙きれが少し浮く長さ
const LIFTZ = 0.035; // そのときの浮き（1＋z 倍に見える）
const OPEN = 450; // はがれる前に、ひびが開いて見える長さ
const SHRINK = 0.44; // 落ちながら小さく（遠く）なる割合
const CRACK_POW = 0.7; // ひびののび方（1 より小さいと、はじめはゆっくり→だんだん速く）
const FADE0 = END - 300; // 念のため、最後に全部うすくする（ふつうは、もう画面に残っていない）

// 明るさの段（0.9〜1.12 を 0.02 ずつ。ちょうど 1＝そのままの色が 5 段目）。暗くしすぎると、色がにごる
const LV_LO = 0.9;
const LV_STEP = 0.02;
const LEVELS = 12;
const LV_FLAT = 5;
// 光（左上の手前から当たる）
const LX = -0.3;
const LY = -0.55;
const LZ = 0.78;
const AMB = 0.76;
const DIF = 0.24;
const FLAT = AMB + DIF * LZ; // 平らなときの明るさ（これで割るので、平らなら元の色）

// 紙きれが裏返って色が見えたときに鳴らす、上っていく旋律（ドレミソ・レミソラ・ミソラド・ソラド）
const RISE = [0, 1, 2, 4, 1, 2, 4, 5, 2, 4, 5, 7, 4, 5, 7];
const RISE_GAP = 175;
const GLYPHS = ["♪", "♫", "♪", "♬"];
const GLYPH_PX = 64; // 音符の字は、この大きさで描いてから縮める（字の大きさを毎こま作らない）
// 落ちていくときの、下りの音（高いド・ソ・ミ・ド）
const FALL: [number, number][] = [
  [4750, 7],
  [5150, 4],
  [5550, 2],
  [6050, 0],
];

/** 1 つの色の、明るさの段ごとの色の文字列（明るい所は白に近づける） */
function shades(hex: string): string[] {
  const [r, g, b] = hexRgb(hex);
  const out: string[] = [];
  for (let l = 0; l < LEVELS; l++) {
    const f = LV_LO + LV_STEP * l;
    const m = (c: number) => Math.round(255 * clamp01(f <= 1 ? c * f : c + (1 - c) * (f - 1) * 2.5));
    out.push(`rgb(${m(r)},${m(g)},${m(b)})`);
  }
  return out;
}

/** 光の当たり方（面の向き）から、明るさの段 */
const levelOf = (lum: number) => {
  const f = (AMB + DIF * Math.max(0, lum)) / FLAT;
  return Math.min(LEVELS - 1, Math.max(0, Math.round((f - LV_LO) / LV_STEP)));
};

/** 0 から上がって 1 になり、また下がる山（tau 秒・k 秒で頂上） */
const hump = (tau: number, k: number) => (tau / k) * Math.exp(1 - tau / k);

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const u = Math.max(0.5, S / 800); // 線の太さ・かげのずれのもと（px）
  const R = rng((env.seed + 1) * 7919 + 1201);

  // ── 1. 紙を、少しずらした格子に分ける ──
  const cell = Math.min(84, Math.max(8, Math.sqrt((W * H) / 210)));
  const cols = Math.max(3, Math.round(W / cell));
  const rows = Math.max(3, Math.round(H / cell));
  const cw = W / cols;
  const chh = H / rows;
  const csz = Math.min(cw, chh);
  const NV = (cols + 1) * (rows + 1);
  const vid = (i: number, j: number) => j * (cols + 1) + i;
  // ひびのはじまり（真ん中の少し上。種で少し動く）。その点はずらさない
  const oi = Math.min(cols - 1, Math.max(1, Math.round((W * (0.5 + (R() - 0.5) * 0.1)) / cw)));
  const oj = Math.min(rows - 1, Math.max(1, Math.round((H * (0.45 + (R() - 0.5) * 0.06)) / chh)));
  const ov = vid(oi, oj);
  const VX = new Float64Array(NV);
  const VY = new Float64Array(NV);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const v = vid(i, j);
      const inX = i > 0 && i < cols && v !== ov;
      const inY = j > 0 && j < rows && v !== ov;
      VX[v] = i === cols ? W : i * cw + (inX ? (R() - 0.5) * 0.42 * cw : 0);
      VY[v] = j === rows ? H : j * chh + (inY ? (R() - 0.5) * 0.42 * chh : 0);
    }
  const OX = VX[ov];
  const OY = VY[ov];

  // ふち（2 つの点を結ぶ、少しぎざぎざの線）。となりの紙きれと同じものを使う
  const SUB = mini ? 2 : 4; // 1 本のふちを何本の短い線で描くか
  const NPT = SUB + 1;
  const jag = csz * 0.055;
  const eKey = new Map<number, number>();
  const eLo: number[] = [];
  const eHi: number[] = [];
  const ePts: Float32Array[] = [];
  const eCum: Float32Array[] = [];
  const eBorder: boolean[] = [];
  const ePc: number[][] = []; // そのふちを持つ紙きれ（画面のはしなら 1 つ、ほかは 2 つ）
  const edge = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = lo * NV + hi;
    const got = eKey.get(key);
    if (got !== undefined) return got;
    const ax = VX[lo];
    const ay = VY[lo];
    const dx = VX[hi] - ax;
    const dy = VY[hi] - ay;
    const border = (dx === 0 && (ax === 0 || ax === W)) || (dy === 0 && (ay === 0 || ay === H));
    const L = Math.hypot(dx, dy) || 1;
    const pts = new Float32Array(NPT * 2);
    const cum = new Float32Array(NPT);
    for (let k = 0; k < NPT; k++) {
      const inner = k > 0 && k < SUB;
      const f = k / SUB + (inner ? (R() - 0.5) * (0.4 / SUB) : 0);
      const off = inner && !border ? (R() - 0.5) * 2 * jag : 0;
      pts[k * 2] = ax + dx * f - (dy / L) * off;
      pts[k * 2 + 1] = ay + dy * f + (dx / L) * off;
      if (k > 0) cum[k] = cum[k - 1] + Math.hypot(pts[k * 2] - pts[k * 2 - 2], pts[k * 2 + 1] - pts[k * 2 - 1]);
    }
    const id = eLo.length;
    eKey.set(key, id);
    eLo.push(lo);
    eHi.push(hi);
    ePts.push(pts);
    eCum.push(cum);
    eBorder.push(border);
    ePc.push([]);
    return id;
  };

  // 紙きれ（四角か三角。はじまりの点のまわりは、その点を通る線で三角に分けて、ひびが星の形に出るように）
  const shapes: number[][] = [];
  const split = (a: number, b: number, c: number, d: number, viaA: boolean) => {
    if (viaA) shapes.push([a, b, c], [a, c, d]);
    else shapes.push([b, c, d], [b, d, a]);
  };
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = vid(i, j);
      const b = vid(i + 1, j);
      const c = vid(i + 1, j + 1);
      const d = vid(i, j + 1);
      if (a === ov || b === ov || c === ov || d === ov) split(a, b, c, d, a === ov || c === ov);
      else if (R() < 0.15) split(a, b, c, d, Math.hypot(VX[a] - VX[c], VY[a] - VY[c]) < Math.hypot(VX[b] - VX[d], VY[b] - VY[d]));
      else shapes.push([a, b, c, d]);
    }
  const NP = shapes.length;
  const CX = new Float64Array(NP);
  const CY = new Float64Array(NP);
  const RAD = new Float64Array(NP); // 重心から、いちばん遠い角まで
  const ABS: Float32Array[] = []; // 形（画面の上の点）
  const LOC: Float32Array[] = []; // 形（重心からの点）
  const PATH: Path2D[] = []; // 形（重心からの点。浮く・飛ぶときに使う）
  const pEdges: number[][] = [];
  const isBurst = new Uint8Array(NP);
  for (let p = 0; p < NP; p++) {
    const cs = shapes[p];
    const n = cs.length;
    const abs = new Float32Array(n * SUB * 2);
    const es: number[] = [];
    let m = 0;
    for (let k = 0; k < n; k++) {
      const from = cs[k];
      const e = edge(from, cs[(k + 1) % n]);
      es.push(e);
      ePc[e].push(p);
      const pts = ePts[e];
      const fwd = eLo[e] === from;
      for (let q = 0; q < SUB; q++) {
        const ix = fwd ? q : SUB - q;
        abs[m++] = pts[ix * 2];
        abs[m++] = pts[ix * 2 + 1];
      }
      if (from === ov) isBurst[p] = 1;
    }
    // 重心（面積で重みをつける）
    const cnt = m / 2;
    let a2 = 0;
    let gx = 0;
    let gy = 0;
    let sx = 0;
    let sy = 0;
    for (let k = 0; k < cnt; k++) {
      const k2 = (k + 1) % cnt;
      const x0 = abs[k * 2];
      const y0 = abs[k * 2 + 1];
      const x1 = abs[k2 * 2];
      const y1 = abs[k2 * 2 + 1];
      const cr = x0 * y1 - x1 * y0;
      a2 += cr;
      gx += (x0 + x1) * cr;
      gy += (y0 + y1) * cr;
      sx += x0;
      sy += y0;
    }
    const cx = Math.abs(a2) > 1e-6 ? gx / (3 * a2) : sx / cnt;
    const cy = Math.abs(a2) > 1e-6 ? gy / (3 * a2) : sy / cnt;
    const loc = new Float32Array(m);
    const path = new Path2D();
    let rad = 0;
    for (let k = 0; k < cnt; k++) {
      loc[k * 2] = abs[k * 2] - cx;
      loc[k * 2 + 1] = abs[k * 2 + 1] - cy;
      rad = Math.max(rad, Math.hypot(loc[k * 2], loc[k * 2 + 1]));
      if (k === 0) path.moveTo(loc[0], loc[1]);
      else path.lineTo(loc[k * 2], loc[k * 2 + 1]);
    }
    path.closePath();
    CX[p] = cx;
    CY[p] = cy;
    RAD[p] = rad;
    ABS.push(abs);
    LOC.push(loc);
    PATH.push(path);
    pEdges.push(es);
  }
  const NE = eLo.length;

  // ── 2. ひびののびる時刻（はじまりの点から、ふちをたどった道のり。少しむらあり）──
  const EW = new Float64Array(NE);
  const adj: number[][] = [];
  for (let v = 0; v < NV; v++) adj.push([]);
  for (let e = 0; e < NE; e++) {
    if (eBorder[e]) continue;
    EW[e] = eCum[e][SUB] * (0.75 + 0.6 * R());
    adj[eLo[e]].push(e);
    adj[eHi[e]].push(e);
  }
  const D = new Float64Array(NV).fill(Infinity);
  const doneV = new Uint8Array(NV);
  D[ov] = 0;
  for (let it = 0; it < NV; it++) {
    let best = -1;
    let bd = Infinity;
    for (let v = 0; v < NV; v++)
      if (!doneV[v] && D[v] < bd) {
        bd = D[v];
        best = v;
      }
    if (best < 0) break;
    doneV[best] = 1;
    for (const e of adj[best]) {
      const o = eLo[e] === best ? eHi[e] : eLo[e];
      if (bd + EW[e] < D[o]) D[o] = bd + EW[e];
    }
  }
  // ひびは、先に届いた方のはしから、もう一方へのびる
  const eFwd = new Uint8Array(NE); // 1：lo から hi へ
  const eD0 = new Float64Array(NE);
  const eD1 = new Float64Array(NE);
  for (let e = 0; e < NE; e++) {
    if (eBorder[e]) continue;
    eFwd[e] = D[eLo[e]] <= D[eHi[e]] ? 1 : 0;
    eD0[e] = Math.min(D[eLo[e]], D[eHi[e]]);
    eD1[e] = eD0[e] + EW[e];
  }
  // 真ん中の紙きれのひびが、はじける少し前にそろうように、道のりを時刻に直す
  let dB = 1e-6;
  for (let p = 0; p < NP; p++) if (isBurst[p]) for (const e of pEdges[p]) if (!eBorder[e]) dB = Math.max(dB, eD1[e]);
  const Tc = (d: number) => CRACK0 + (BURST - 130 - CRACK0) * Math.pow(Math.max(0, d) / dB, CRACK_POW);
  const TS = new Float64Array(NE);
  const TE = new Float64Array(NE);
  for (let e = 0; e < NE; e++) {
    if (eBorder[e]) continue;
    TS[e] = Tc(eD0[e]);
    TE[e] = Tc(eD1[e]);
  }

  // ── 3. はがれる時刻と、飛び方（式で決める）──
  const TD = new Float64Array(NP);
  for (let p = 0; p < NP; p++) {
    if (isBurst[p]) {
      TD[p] = BURST + 50 * R();
      continue;
    }
    let te = 0;
    for (const e of pEdges[p]) if (!eBorder[e]) te = Math.max(te, TE[e]);
    TD[p] = Math.max(BURST + 120, te + 200 + 340 * R());
  }
  let lastTd = 0;
  for (let p = 0; p < NP; p++) lastTd = Math.max(lastTd, TD[p]);
  // ひびのとなりの紙きれが、先にはがれる時刻（ひびが開くのを決める）
  const eTD = new Float64Array(NE);
  for (let e = 0; e < NE; e++) eTD[e] = ePc[e].length > 1 ? Math.min(TD[ePc[e][0]], TD[ePc[e][1]]) : TD[ePc[e][0]];

  const VX0 = new Float64Array(NP); // はじめの速さ（px/秒）
  const VY0 = new Float64Array(NP);
  const KD = new Float64Array(NP); // 空気でおそくなる強さ（1/秒）
  const VT = new Float64Array(NP); // 落ちる速さ（いちばん速いとき。px/秒）
  const FA = new Float64Array(NP); // 左右のゆれ（px）
  const FW = new Float64Array(NP); // ゆれの速さ（rad/秒）
  const FP = new Float64Array(NP);
  const BETA = new Float64Array(NP); // 裏返る軸の向き
  const CB = new Float64Array(NP); // その cos・sin
  const SB = new Float64Array(NP);
  const TUMBLE = new Uint8Array(NP); // 1：くるくる回り続ける、0：1 回裏返って、色の面のままゆらゆら
  const SGN = new Float64Array(NP); // 裏返る向き（±1）
  const T1 = new Float64Array(NP); // 裏返るまでの長さ（秒）
  const RA = new Float64Array(NP); // ゆらゆらのかたむき（rad）
  const WPHI = new Float64Array(NP); // くるくるの速さ（rad/秒）
  const WTH = new Float64Array(NP); // 回る速さ（rad/秒）
  const ZP = new Float64Array(NP); // 手前へ浮き上がる大きさ（はじめだけ）
  for (let p = 0; p < NP; p++) {
    let dx = CX[p] - OX;
    let dy = CY[p] - OY;
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl;
    dy /= dl;
    const pop = !isBurst[p] && R() < 0.3 && (TD[p] < 3200 || CY[p] > H * 0.45);
    let sp: number;
    if (isBurst[p]) {
      sp = S * (0.8 + 0.5 * R());
      VY0[p] = dy * sp - S * 0.3;
      KD[p] = 2.4 + 0.6 * R();
      ZP[p] = 0.22;
    } else {
      sp = S * (0.14 + 0.26 * R());
      VY0[p] = dy * sp - (pop ? S * (0.4 + 0.45 * R()) : S * 0.05 * R());
      KD[p] = 1.6 + 0.8 * R();
      ZP[p] = pop ? 0.14 : 0.04;
    }
    VX0[p] = dx * sp;
    VT[p] = H * (0.24 + 0.14 * R());
    FA[p] = csz * (0.35 + 0.6 * R());
    FW[p] = 2.2 + 2.2 * R();
    FP[p] = R() * Math.PI * 2;
    const beta = R() * Math.PI;
    BETA[p] = beta;
    CB[p] = Math.cos(beta);
    SB[p] = Math.sin(beta);
    TUMBLE[p] = !isBurst[p] && R() < 0.35 ? 1 : 0;
    SGN[p] = R() < 0.5 ? -1 : 1;
    T1[p] = isBurst[p] ? 0.28 + 0.12 * R() : 0.45 + 0.4 * R();
    RA[p] = 0.45 + 0.4 * R();
    WPHI[p] = 3 + 3 * R();
    WTH[p] = (R() - 0.5) * 2;
    // 終わりまでに画面の下へ出るように、おそすぎる紙きれは落ちる速さを上げる
    const tau = (END - 140 - TD[p]) / 1000;
    const ek = (1 - Math.exp(-KD[p] * tau)) / KD[p];
    const margin = RAD[p] * (1 + LIFTZ + ZP[p]) + csz * (LIFTZ + ZP[p] + 0.05) * 1.4 + 4 * u;
    const need = (H + margin - CY[p] - VY0[p] * ek) / Math.max(0.05, tau - ek);
    VT[p] = Math.max(VT[p], need);
  }
  // 重なり：先にはがれた紙きれほど手前（あとで描く）
  const ORDER = Array.from({ length: NP }, (_, i) => i).sort((a, b) => TD[b] - TD[a]);

  /** 紙きれ p の、はがれてから tau 秒の裏返りの角度 */
  const phiOf = (p: number, tau: number) => {
    if (TUMBLE[p]) return SGN[p] * WPHI[p] * (tau - 0.12 * (1 - Math.exp(-tau / 0.12)));
    const q = smooth(tau / T1[p]);
    return SGN[p] * q * (Math.PI + RA[p] * Math.sin(FW[p] * tau + FP[p]));
  };

  // ── 4. 色（8 色を同じ数ずつ、ばらばらに）と、色が見えたときの音 ──
  const COL = new Uint8Array(NP);
  const NOTE = new Uint8Array(NP); // 音を鳴らす紙きれ：裏に音符がかいてある（0：なし、1〜：GLYPHS の番号＋1）
  {
    const bag: number[] = [];
    for (let p = 0; p < NP; p++) bag.push(p % 8);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      const tmp = bag[i];
      bag[i] = bag[j];
      bag[j] = tmp;
    }
    for (let p = 0; p < NP; p++) COL[p] = bag[p];
  }
  // 初めて裏（色）が見える時刻＝裏返りが 90 度になる時
  const REV = new Float64Array(NP);
  for (let p = 0; p < NP; p++) {
    let tau = 0;
    while (tau < 3 && Math.abs(phiOf(p, tau)) < Math.PI / 2) tau += 0.005;
    REV[p] = TD[p] + tau * 1000;
  }
  const notes: Note[] = [
    { t: CRACK0 + 40, kind: "swish", v: 0.18 },
    { t: BURST, kind: "swish", v: 0.55 },
    { t: BURST + 10, n: SCALE[0], kind: "pluck", v: 0.45 },
    { t: BURST + 30, n: SCALE[4], kind: "pluck", v: 0.35 },
  ];
  {
    const used = new Uint8Array(NP);
    RISE.forEach((ci, k) => {
      const want = BURST + 300 + k * RISE_GAP;
      let best = -1;
      let bd = Infinity;
      for (let p = 0; p < NP; p++) {
        if (used[p] || isBurst[p] || TUMBLE[p]) continue;
        const d = Math.abs(REV[p] - want);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (best < 0) return;
      used[best] = 1;
      COL[best] = ci;
      NOTE[best] = 1 + (k % GLYPHS.length);
      notes.push({ t: Math.round(REV[best]), n: SCALE[ci], kind: "pluck", v: 0.42 });
    });
  }
  for (const [t, ci] of FALL) notes.push({ t, n: SCALE[ci], kind: "box", v: 0.32 });

  const FRONT = shades(env.paper);
  const BACK = env.dyes.map((c) => shades(c));

  // ── 5. 小さな紙ふぶき（真ん中から、はじけるときにふき出す）──
  const NB = mini ? 46 : Math.round(100 + 50 * Math.min(1.5, (W * H) / 1e6));
  const BT = new Float64Array(NB); // 出る時刻
  const BX0 = new Float64Array(NB);
  const BY0 = new Float64Array(NB);
  const BVX = new Float64Array(NB);
  const BVY = new Float64Array(NB);
  const BK = new Float64Array(NB);
  const BVT = new Float64Array(NB);
  const BFA = new Float64Array(NB);
  const BFW = new Float64Array(NB);
  const BFP = new Float64Array(NB);
  const BW = new Float64Array(NB); // 大きさ（半分の幅・高さ）
  const BH = new Float64Array(NB);
  const BPHI = new Float64Array(NB);
  const BTH0 = new Float64Array(NB);
  const BWTH = new Float64Array(NB);
  for (let b = 0; b < NB; b++) {
    BT[b] = BURST + 90 * R();
    BX0[b] = OX + (R() - 0.5) * csz * 0.8;
    BY0[b] = OY + (R() - 0.5) * csz * 0.8;
    const ang = R() < 0.7 ? -Math.PI / 2 + (R() - 0.5) * 2.4 : R() * Math.PI * 2;
    const sp = S * (0.8 + 1.5 * R());
    BVX[b] = Math.cos(ang) * sp;
    BVY[b] = Math.sin(ang) * sp;
    BK[b] = 2.8 + R();
    BFA[b] = S * 0.018 * (0.5 + R());
    BFW[b] = 3 + 3 * R();
    BFP[b] = R() * Math.PI * 2;
    const len = Math.max(1.6, S * 0.014 * (0.7 + 0.6 * R()));
    BW[b] = len / 2;
    BH[b] = (len * (0.38 + 0.25 * R())) / 2;
    BPHI[b] = (R() < 0.5 ? -1 : 1) * (5 + 6 * R());
    BTH0[b] = R() * Math.PI * 2;
    BWTH[b] = (R() - 0.5) * 6;
    const tau = (END - 140 - BT[b]) / 1000;
    const ek = (1 - Math.exp(-BK[b] * tau)) / BK[b];
    const need = (H + len - BY0[b] - BVY[b] * ek) / Math.max(0.05, tau - ek);
    BVT[b] = Math.max(H * (0.13 + 0.1 * R()), need);
  }
  // 色は b % 8（8 色を同じ数ずつ）。正面に近いときと、ななめのときの 2 段
  const BITC = BACK.map((s) => [s[LV_FLAT], s[1]]);
  // 1 こまごとの紙ふぶきの角（場所は前もって作っておく）
  const BQ = new Float32Array(NB * 8);
  const BL = new Int8Array(NB); // -1：描かない、0・1：明るさ

  const SHADOW = "rgba(31,37,71,0.085)";
  const OUTLINE = "rgba(31,37,71,0.2)";
  const lineW = Math.max(0.6, 0.9 * u);
  const FONT = `700 ${GLYPH_PX}px ${env.font}`;
  const glyphK = (csz * 0.5) / GLYPH_PX;
  const EDGE_SHADOW = "rgba(31,37,71,0.12)";

  /** 紙きれ p の t の時の形（画面への変換）。PM[p*9…] = [a, b, c, d, x, y, かげのずれ x, かげのずれ y, 光]（1 こまに 1 回だけ数える） */
  const PM = new Float64Array(NP * 9);
  const VIS = new Uint8Array(NP); // このこまで描くか
  const pose = (p: number, t: number) => {
    const o = p * 9;
    const tau = (t - TD[p]) / 1000;
    const k = KD[p];
    const ek = (1 - Math.exp(-k * tau)) / k;
    const sw = FW[p] * tau + FP[p];
    const ramp = 1 - Math.exp(-2.2 * tau);
    // ゆれは、かたむき（裏返りのゆらゆら）とそろえる：かたむいた向きへすべる
    const x = CX[p] + VX0[p] * ek + FA[p] * (Math.cos(FP[p]) - Math.cos(sw)) * ramp;
    const y = CY[p] + VT[p] * tau + (VY0[p] - VT[p]) * ek;
    const zh = ZP[p] * hump(tau, 0.35);
    const sg = 1 + LIFTZ * Math.exp(-tau / 0.3) + zh - SHRINK * (1 - Math.exp(-tau / 1.2));
    const hgt = LIFTZ + zh + 0.05 * (1 - Math.exp(-tau / 0.3));
    const phi = phiOf(p, tau);
    const cf = Math.cos(phi);
    const sf = Math.sin(phi);
    const th = WTH[p] * tau;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    const cb = CB[p];
    const sb = SB[p];
    // 回す（th）→ 軸（beta）の向きにそろえて cos(phi) で縮める → もどす
    const cg = ct * cb + st * sb;
    const sgm = st * cb - ct * sb;
    PM[o] = sg * (cb * cg - cf * sb * sgm);
    PM[o + 1] = sg * (sb * cg + cf * cb * sgm);
    PM[o + 2] = sg * (-cb * sgm - cf * sb * cg);
    PM[o + 3] = sg * (-sb * sgm + cf * cb * cg);
    PM[o + 4] = x;
    PM[o + 5] = y;
    PM[o + 6] = csz * hgt * 0.9 + 0.6 * u;
    PM[o + 7] = csz * hgt * 1.4 + u;
    // 見えている面の向きと、光の当たり方
    const sgn = cf >= 0 ? 1 : -1;
    PM[o + 8] = sgn * (LX * sf * sb - LY * sf * cb + LZ * cf);
  };

  return {
    end: END,
    preview: 3100,
    notes,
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
      const shake = smooth(span(t, BURST - SHAKE, BURST));

      // ── まだはがれていない紙 ──
      if (t < BURST - SHAKE) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
      } else if (t < lastTd) {
        const pp = new Path2D();
        for (let p = 0; p < NP; p++) {
          if (TD[p] - t < LIFT || (isBurst[p] && shake > 0)) continue;
          const a = ABS[p];
          pp.moveTo(a[0], a[1]);
          for (let k = 2; k < a.length; k += 2) pp.lineTo(a[k], a[k + 1]);
          pp.closePath();
        }
        // 紙のふちのかげ（はがれた所に落ちる）
        ctx.setTransform(ka, 0, 0, kd, ke + ka * 1.2 * u, kf + kd * 2.2 * u);
        ctx.fillStyle = EDGE_SHADOW;
        ctx.fill(pp);
        ctx.setTransform(T);
        ctx.fillStyle = env.paper;
        ctx.fill(pp);
        // はがれる少し前の紙きれ（少し浮いて、かげができる。真ん中の紙きれは、ぷるぷるふるえる）
        for (let p = 0; p < NP; p++) {
          const left = TD[p] - t;
          if (left <= 0) continue;
          let k: number;
          let ox = 0;
          let oy = 0;
          if (isBurst[p]) {
            if (shake <= 0) continue;
            k = shake;
            const j = u * 1.4 * shake;
            ox = j * Math.sin(t * 0.083 + p * 2.1);
            oy = j * Math.cos(t * 0.071 + p * 1.3);
          } else {
            if (left >= LIFT) continue;
            k = smooth(1 - left / LIFT);
          }
          const sg = 1 + LIFTZ * k;
          const shx = (csz * LIFTZ * 0.9 + 0.6 * u) * k;
          const shy = (csz * LIFTZ * 1.4 + u) * k;
          ctx.setTransform(ka * sg, 0, 0, kd * sg, ka * (CX[p] + ox + shx) + ke, kd * (CY[p] + oy + shy) + kf);
          ctx.fillStyle = EDGE_SHADOW;
          ctx.fill(PATH[p]);
          ctx.setTransform(ka * sg, 0, 0, kd * sg, ka * (CX[p] + ox) + ke, kd * (CY[p] + oy) + kf);
          ctx.fillStyle = FRONT[LV_FLAT];
          ctx.fill(PATH[p]);
        }
        ctx.setTransform(T);
      }

      // ── ひび（のびている所まで。はがれる少し前は開いて見える。両側の紙きれが飛んだら消す）──
      if (t > CRACK0 && t < lastTd) {
        const thin = new Path2D();
        const open = new Path2D();
        for (let e = 0; e < NE; e++) {
          if (eBorder[e] || TS[e] >= t) continue;
          const pc = ePc[e];
          if (TD[pc[0]] <= t && (pc.length < 2 || TD[pc[1]] <= t)) continue;
          const cp = eTD[e] - t < OPEN ? open : thin;
          const pts = ePts[e];
          const cum = eCum[e];
          const L = cum[SUB];
          const want = L * Math.min(1, (t - TS[e]) / Math.max(1, TE[e] - TS[e]));
          if (want <= 0) continue;
          if (eFwd[e]) {
            cp.moveTo(pts[0], pts[1]);
            for (let k = 1; k <= SUB; k++) {
              if (cum[k] <= want) cp.lineTo(pts[k * 2], pts[k * 2 + 1]);
              else {
                const f = (want - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
                cp.lineTo(pts[k * 2 - 2] + (pts[k * 2] - pts[k * 2 - 2]) * f, pts[k * 2 - 1] + (pts[k * 2 + 1] - pts[k * 2 - 1]) * f);
                break;
              }
            }
          } else {
            cp.moveTo(pts[SUB * 2], pts[SUB * 2 + 1]);
            for (let k = SUB - 1; k >= 0; k--) {
              const dk = L - cum[k];
              if (dk <= want) cp.lineTo(pts[k * 2], pts[k * 2 + 1]);
              else {
                const d1 = L - cum[k + 1];
                const f = (want - d1) / Math.max(1e-6, dk - d1);
                cp.lineTo(pts[k * 2 + 2] + (pts[k * 2] - pts[k * 2 + 2]) * f, pts[k * 2 + 3] + (pts[k * 2 + 1] - pts[k * 2 + 3]) * f);
                break;
              }
            }
          }
        }
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        // 小さな見本では、ひびをうすく（細かい線が多すぎて、あみのように見えるので）
        ctx.globalAlpha = mini ? 0.55 : 1;
        ctx.strokeStyle = "rgba(40,44,72,0.13)";
        ctx.lineWidth = 3.4 * u;
        ctx.stroke(open);
        ctx.strokeStyle = "rgba(62,66,96,0.42)";
        ctx.lineWidth = 0.9 * u;
        ctx.stroke(thin);
        ctx.strokeStyle = "rgba(48,52,84,0.62)";
        ctx.lineWidth = 1.35 * u;
        ctx.stroke(open);
        ctx.globalAlpha = 1;
        if (!mini) {
          ctx.setTransform(ka, 0, 0, kd, ke + ka * 0.9 * u, kf + kd * 0.9 * u);
          ctx.strokeStyle = "rgba(255,255,255,0.9)";
          ctx.lineWidth = 0.9 * u;
          ctx.stroke(thin);
          ctx.stroke(open);
          ctx.setTransform(T);
        }
      }

      if (t < BURST) return;
      ctx.globalAlpha = t > FADE0 ? clamp01((END - t) / (END - FADE0)) : 1;

      // ── 飛んでいる紙きれのかげ（まとめて 1 回でぬる）──
      ctx.beginPath();
      for (let p = 0; p < NP; p++) {
        VIS[p] = 0;
        if (TD[p] > t) continue;
        pose(p, t);
        const o = p * 9;
        const r = RAD[p] * (1 + LIFTZ + ZP[p]);
        const x = PM[o + 4];
        const y = PM[o + 5];
        const sx = x + PM[o + 6];
        const sy = y + PM[o + 7];
        if (sy - r > H || sx + r < 0 || x - r > W || sy + r < 0) continue;
        VIS[p] = 1;
        const lc = LOC[p];
        const a = PM[o];
        const b = PM[o + 1];
        const c = PM[o + 2];
        const d = PM[o + 3];
        ctx.moveTo(a * lc[0] + c * lc[1] + sx, b * lc[0] + d * lc[1] + sy);
        for (let k = 2; k < lc.length; k += 2) ctx.lineTo(a * lc[k] + c * lc[k + 1] + sx, b * lc[k] + d * lc[k + 1] + sy);
        ctx.closePath();
      }
      ctx.fillStyle = SHADOW;
      ctx.fill();

      // ── 飛んでいる紙きれ（表は白、裏はその紙きれの色。うすい紺のふちどりで、白い紙の上でも見える）──
      ctx.lineJoin = "round";
      ctx.lineWidth = lineW;
      ctx.strokeStyle = OUTLINE;
      ctx.font = FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let q = 0; q < NP; q++) {
        const p = ORDER[q];
        if (!VIS[p]) continue;
        const o = p * 9;
        const a = PM[o];
        const b = PM[o + 1];
        const c = PM[o + 2];
        const d = PM[o + 3];
        const x = PM[o + 4];
        const y = PM[o + 5];
        const det = a * d - b * c;
        if (Math.abs(det) < 1e-4) continue;
        const lv = levelOf(PM[o + 8]);
        const lc = LOC[p];
        ctx.beginPath();
        ctx.moveTo(a * lc[0] + c * lc[1] + x, b * lc[0] + d * lc[1] + y);
        for (let k = 2; k < lc.length; k += 2) ctx.lineTo(a * lc[k] + c * lc[k + 1] + x, b * lc[k] + d * lc[k + 1] + y);
        ctx.closePath();
        ctx.fillStyle = det > 0 ? FRONT[lv] : BACK[COL[p]][lv];
        ctx.fill();
        ctx.stroke();
        // 音を鳴らした紙きれの裏には、白い音符（裏から見たときに、字が裏返しにならないように直す）
        if (NOTE[p] && det < 0 && !mini) {
          const g = WTH[p] * ((t - TD[p]) / 1000) - BETA[p];
          ctx.setTransform(ka * a, kd * b, ka * c, kd * d, ka * x + ke, kd * y + kf);
          ctx.rotate(-g);
          ctx.scale(glyphK, -glyphK);
          ctx.rotate(g);
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.fillText(GLYPHS[NOTE[p] - 1], 0, 0);
          ctx.setTransform(T);
        }
      }

      // ── 小さな紙ふぶき（色ごと・明るさごとにまとめてぬる）──
      for (let b = 0; b < NB; b++) {
        BL[b] = -1;
        if (BT[b] > t) continue;
        const tau = (t - BT[b]) / 1000;
        const k = BK[b];
        const ek = (1 - Math.exp(-k * tau)) / k;
        const x = BX0[b] + BVX[b] * ek + BFA[b] * (Math.sin(BFW[b] * tau + BFP[b]) - Math.sin(BFP[b])) * (1 - Math.exp(-3 * tau));
        const y = BY0[b] + BVT[b] * tau + (BVY[b] - BVT[b]) * ek;
        const hw = BW[b];
        if (y - hw > H || x + hw < 0 || x - hw > W || y + hw < 0) continue;
        const cf = Math.cos(BPHI[b] * tau);
        const hh = BH[b] * cf;
        const th = BTH0[b] + BWTH[b] * tau;
        const ct = Math.cos(th);
        const st = Math.sin(th);
        const o = b * 8;
        BQ[o] = x + ct * hw - st * hh;
        BQ[o + 1] = y + st * hw + ct * hh;
        BQ[o + 2] = x - ct * hw - st * hh;
        BQ[o + 3] = y - st * hw + ct * hh;
        BQ[o + 4] = x - ct * hw + st * hh;
        BQ[o + 5] = y - st * hw - ct * hh;
        BQ[o + 6] = x + ct * hw + st * hh;
        BQ[o + 7] = y + st * hw - ct * hh;
        BL[b] = Math.abs(cf) > 0.45 ? 0 : 1;
      }
      for (let ci = 0; ci < 8; ci++)
        for (let lv = 0; lv < 2; lv++) {
          ctx.beginPath();
          let any = false;
          for (let b = ci; b < NB; b += 8) {
            if (BL[b] !== lv) continue;
            const o = b * 8;
            ctx.moveTo(BQ[o], BQ[o + 1]);
            ctx.lineTo(BQ[o + 2], BQ[o + 3]);
            ctx.lineTo(BQ[o + 4], BQ[o + 5]);
            ctx.lineTo(BQ[o + 6], BQ[o + 7]);
            ctx.closePath();
            any = true;
          }
          if (!any) continue;
          ctx.fillStyle = BITC[ci][lv];
          ctx.fill();
        }
      ctx.globalAlpha = 1;
    },
  };
};
