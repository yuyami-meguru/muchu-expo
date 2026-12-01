/*
 * おまけの演出「かみひこうき」：画面いっぱいの白紙が、上の角を折る → ななめのふちを 2 回折る → 半分に折る → つばさを折る、と
 * 順に 8 回折りたたまれて紙ひこうきになり、8 色の飛行機雲をのこして、すーっと飛んでいく。
 * v0.40.0（2026-12-01 ユーザー「10 周目も足す」）→ おまけの演出。ひとこと「白紙を折って、ひこうきに。すーっと飛んでいく」（カードで「紙｜ひこうき」と折れたので、言いかえた）
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙
 * - 380〜1180：上の左右の角を、まん中へ折る（折り目を軸に手前へめくれて、裏の色が見える。紙がなくなった角から、下のページが見える）
 * - 1250〜2030：ななめのふちを、まん中へ折る
 * - 2100〜2880：ななめのふちを、もう一度まん中へ折る（先がとがって、細長い三角になる）
 * - 2980〜3780：まん中で半分に折る（左の半分が、右の半分の上へ）
 * - 3880〜4560：つばさを折る（上の 1 まいを、左へ折りかえす。上から見た紙ひこうきの形になる）
 * - 4560〜5360：つばさが少しひらいて、紙からうき上がる（下のページに、かげ）。まん中へ動いて、少し手前へ引く
 * - 5360〜7000：すーっと飛んでいく。しっぽから 8 色の飛行機雲（すぐ消える）。小さくなって消える（7300 で終わり）
 * 8 回の折り目には、折った順に 8 色の線（赤＝ド、オレンジ＝レ…ピンク＝高いド）。折るたびに、その色の高さのオルゴール（と風の音）。
 *
 * 作り：
 * - 紙は、折り目で分けた多角形。はじめに 1 回だけ、折る順に切り分けて「どの折りで動くか」「重なりの順」を覚えておく
 * - 毎こま、1 まいずつ、折り目を軸に回して（3D）、遠近をつけて画面に写す。面の向きで表（紙の色）か裏（少し暗い色）、光の当たり方で明るさを変える
 * - 重なりの順：平らなうちは覚えておいた順。うき上がってからは、竜骨・つばさの面とカメラの位置で決める
 * - 横長の画面では、紙を 90 度まわして考える（ひこうきの先が右）
 * - 開くたびに少しちがう：たて長の画面では、種で左右を入れかえることがある（右の角から折って、左上へ飛ぶ）。飛ぶ道の曲がり方も少し変わる
 * - 裏のキャンバスは使わない（毎こま、多角形を 20 こほど描くだけ）。同じ時刻なら同じ絵（動きは全部、時刻の式）
 */
import type { MakeScene, Note } from "./types";
import { easeInOut, hexRgb, lerp, SCALE, smooth, span } from "./util";

const END = 7300;
/** 折る時刻（ミリ秒）：左上の角・右上の角・左のふち・右のふち・左のふち（もう一度）・右のふち（もう一度）・半分・つばさ */
const FT: readonly (readonly [number, number])[] = [
  [380, 1000],
  [560, 1180],
  [1250, 1850],
  [1430, 2030],
  [2100, 2700],
  [2280, 2880],
  [2980, 3780],
  [3880, 4560],
];
const SPINE = 6; // 半分に折る（ここで左右の半分が決まる）
const WINGF = 7; // つばさを折る（ここで竜骨とつばさが決まる）
const LIFT: [number, number] = [4560, 5160]; // つばさがひらいて、うき上がる
const WIND: [number, number] = [5060, 5360]; // 少し手前へ引く
const FLY: [number, number] = [5360, 7000]; // 飛んでいく
const TRAIL = 420; // 飛行機雲の長さ（ミリ秒ぶん）
const SG_H = 0.76; // うき上がったときの大きさ（はじめの紙に対する割合）
const SG_E = 0.022; // 見えなくなるときの大きさ
const S8 = Math.sin(Math.PI / 8);
const C8 = Math.cos(Math.PI / 8);
const S16 = Math.sin(Math.PI / 16);
const C16 = Math.cos(Math.PI / 16);
const INK: [number, number, number] = [31, 37, 71];
const SHD: [number, number, number] = [62, 60, 82]; // 光の当たらない紙の色（少しあたたかい、こい灰）

/** 多角形（[x0, y0, x1, y1, …]）と、辺ごとの印（-1：紙のはし、0〜7：折り目の色） */
type Part = { p: number[]; tg: number[] };
type Facet = Part & {
  /** この面を動かした折り（順に） */
  chain: number[];
  /** 0：左の半分・1：右の半分（半分に折るまでは -1） */
  half: number;
  /** つばさを折ったあと：0 左の竜骨・1 右の竜骨・2 左のつばさ・3 右のつばさ */
  grp: number;
  /** 元の紙 → いまの平らな形（2D のアフィン [a, b, c, d, e, f]） */
  M: number[];
  /** 折るたびの、重なりの順（下から） */
  hist: number[];
};
/** 折り：直線（点 A と、動く側を向いた法線 n）・折り目の色・右の半分の色・動く半分（-1：全部）・鏡うつし R・回す軸 (rx, ry, 0) */
type Fold = { ax: number; ay: number; nx: number; ny: number; c: number; col: number; colR: number; only: number; R: number[]; rx: number; ry: number };

const mapPts = (M: number[], p: number[]) => {
  const o: number[] = [];
  for (let i = 0; i < p.length; i += 2) o.push(M[0] * p[i] + M[2] * p[i + 1] + M[4], M[1] * p[i] + M[3] * p[i + 1] + M[5]);
  return o;
};
/** A ∘ B（B のあとに A） */
const mul = (A: number[], B: number[]) => [
  A[0] * B[0] + A[2] * B[1],
  A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3],
  A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4],
  A[1] * B[4] + A[3] * B[5] + A[5],
];
const inv = (M: number[]) => {
  const d = M[0] * M[3] - M[1] * M[2];
  return [M[3] / d, -M[1] / d, -M[2] / d, M[0] / d, (M[2] * M[5] - M[3] * M[4]) / d, (M[1] * M[4] - M[0] * M[5]) / d];
};

/** 多角形を直線 a x + b y + c = 0 で切って、0 以上の側を返す。切り口の辺には tag の印 */
function cut(p: number[], tg: number[], a: number, b: number, c: number, tag: number): Part | null {
  const n = p.length / 2;
  const d: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = a * p[2 * i] + b * p[2 * i + 1] + c;
    d.push(Math.abs(v) < 1e-4 ? 0 : v);
  }
  const op: number[] = [];
  const ot: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const di = d[i];
    const dj = d[j];
    if (di >= 0) {
      op.push(p[2 * i], p[2 * i + 1]);
      if (dj < 0 && di > 0) {
        const u = di / (di - dj);
        op.push(p[2 * i] + (p[2 * j] - p[2 * i]) * u, p[2 * i + 1] + (p[2 * j + 1] - p[2 * i + 1]) * u);
        ot.push(tg[i], tag);
      } else ot.push(dj < 0 ? tag : tg[i]);
    } else if (dj > 0) {
      const u = di / (di - dj);
      op.push(p[2 * i] + (p[2 * j] - p[2 * i]) * u, p[2 * i + 1] + (p[2 * j + 1] - p[2 * i + 1]) * u);
      ot.push(tg[i]);
    }
  }
  const m = op.length / 2;
  let ar = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    ar += op[2 * i] * op[2 * j + 1] - op[2 * j] * op[2 * i + 1];
  }
  return m >= 3 && Math.abs(ar) > 2 ? { p: op, tg: ot } : null;
}

/** 折り：A から B への直線で、点 Q の側を手前へ折る */
function mkFold(ax: number, ay: number, bx: number, by: number, qx: number, qy: number, col: number, colR = col, only = -1): Fold {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const dx = (bx - ax) / len;
  const dy = (by - ay) / len;
  const sg = -dy * (qx - ax) + dx * (qy - ay) < 0 ? -1 : 1;
  const nx = -dy * sg;
  const ny = dx * sg;
  const m00 = 2 * dx * dx - 1;
  const m01 = 2 * dx * dy;
  const m11 = 2 * dy * dy - 1;
  return {
    ax,
    ay,
    nx,
    ny,
    c: -(nx * ax + ny * ay),
    col,
    colR,
    only,
    R: [m00, m01, m01, m11, ax - (m00 * ax + m01 * ay), ay - (m01 * ax + m11 * ay)],
    rx: ny,
    ry: -nx,
  };
}

/** 色の文字（r, g, b は 0〜255） */
const rgbStr = (r: number, g: number, b: number) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
const inkA = (a: number) => `rgba(${INK[0]},${INK[1]},${INK[2]},${a.toFixed(3)})`;

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const port = H >= W;
  const w = port ? W : H; // 紙の短い辺（ひこうきの幅のもと）
  const l = port ? H : W; // 長い辺（ひこうきの長さ）
  const cx = w / 2;
  const cy = l / 2;
  const FOC = 1.5 * l; // カメラまでの長さ（遠近の強さ）
  // 竜骨の深さ（しっぽのところで）：しっぽの所の、半分の紙のはばの 28%（残りがつばさ）
  const kap = 0.28 * Math.min(w / 2, l * Math.tan(Math.PI / 16));
  // 開くたびに少しちがう形（種で決める）：たて長の画面では、左右を入れかえることがある（右の角から折って、左へ飛ぶ）。飛ぶ道の曲がり方も少し変える
  const mir = port && Math.abs(env.seed) % 2 === 1;
  const lat = port ? 1 : -1; // 飛ぶときに少しそれる向き（紙の座標で。たて長は右へ・左右を入れかえたら左へ、横長は上へ）
  const bend = 0.75 + 0.5 * ((Math.abs(env.seed) * 0.618) % 1);

  // ── 1. 折り（紙の上の座標。先が上＝ y が小さい方）──
  const FOLDS: Fold[] = [
    mkFold(w / 2, 0, 0, w / 2, 0, 0, 0),
    mkFold(w / 2, 0, w, w / 2, w, 0, 1),
    mkFold(w / 2, 0, w / 2 - S8 * l, C8 * l, 0, 0.6 * w, 2),
    mkFold(w / 2, 0, w / 2 + S8 * l, C8 * l, w, 0.6 * w, 3),
    mkFold(w / 2, 0, w / 2 - S16 * l, C16 * l, -w, l / 2, 4),
    mkFold(w / 2, 0, w / 2 + S16 * l, C16 * l, 2 * w, l / 2, 5),
    mkFold(w / 2, 0, w / 2, l, 0, l / 2, 6),
    mkFold(w / 2, 0, w / 2 + kap, l, w, l / 2, 7, 7, 0),
  ];
  const NF = FOLDS.length;

  // ── 2. 紙を、折る順に切り分ける（重なりの順も、折るたびに覚える）──
  let stack: Facet[] = [{ p: [0, 0, w, 0, w, l, 0, l], tg: [-1, -1, -1, -1], chain: [], half: -1, grp: -1, M: [1, 0, 0, 1, 0, 0], hist: [0] }];
  for (let k = 0; k < NF; k++) {
    const fd = FOLDS[k];
    const stay: Facet[] = [];
    const go: Facet[] = [];
    for (const f of stack) {
      const cur = mapPts(f.M, f.p);
      const tag = f.half === 1 ? fd.colR : fd.col;
      const pos = cut(cur, f.tg, fd.nx, fd.ny, fd.c, tag);
      const neg = cut(cur, f.tg, -fd.nx, -fd.ny, -fd.c, tag);
      const mi = inv(f.M);
      const canGo = fd.only < 0 || f.half === fd.only;
      const child = (part: Part, outer: boolean): Facet => {
        const goes = outer && canGo;
        return {
          p: mapPts(mi, part.p),
          tg: part.tg,
          chain: goes ? [...f.chain, k] : f.chain,
          half: k === SPINE ? (outer ? 0 : 1) : f.half,
          grp: k === WINGF ? (f.half === 0 ? (outer ? 2 : 0) : outer ? 3 : 1) : f.grp,
          M: goes ? mul(fd.R, f.M) : f.M,
          hist: f.hist.slice(),
        };
      };
      if (neg) stay.push(child(neg, false));
      if (pos) (canGo ? go : stay).push(child(pos, true));
    }
    stack = [...stay, ...go.reverse()];
    stack.forEach((f, i) => {
      f.hist[k + 1] = i;
    });
  }
  const FC = stack;
  const N = FC.length;
  const NV = FC.map((f) => f.p.length / 2);
  /** MV[k][i]：面 i が折り k で動くか */
  const MV = FOLDS.map((_, k) => FC.map((f) => f.chain.includes(k)));
  /** ORDER[s]：s 回折ったときの、重なりの順（下から） */
  const ORDER = Array.from({ length: NF + 1 }, (_, s) => FC.map((_, i) => i).sort((a, b) => FC[a].hist[s] - FC[b].hist[s] || a - b));
  const WING_L = ORDER[NF].filter((i) => FC[i].grp === 2);
  const WING_R = ORDER[NF].filter((i) => FC[i].grp === 3);
  const KEEL = ORDER[NF].filter((i) => FC[i].grp <= 1);
  const X3 = FC.map((_, i) => new Float64Array(NV[i] * 3)); // このこまの、3D の頂点
  const X2 = FC.map((_, i) => new Float64Array(NV[i] * 2)); // 画面の頂点
  const KS = new Float64Array(N); // 面ごとの遠近の大きさ（線の太さに使う）
  const moving = new Uint8Array(N);

  // ── 3. ひこうきの体（つばさを折ったときの、平らな形で）：O0＝つばさの折り目の 47% の所、f0＝先へ、r0＝右、上＝手前 ──
  const L6 = Math.hypot(kap, l);
  const f0x = -kap / L6;
  const f0y = -l / L6;
  const r0x = -f0y;
  const r0y = f0x;
  const O0x = w / 2 + 0.47 * kap;
  const O0y = 0.47 * l;
  const PSI0 = Math.atan2(f0x, -f0y);
  const TAILY = -0.53 * L6; // しっぽ（体の座標）
  /** 体の座標（つばさを折ったときの平らな形から）。3 こずつ [右, 先, 上] */
  const LB = FC.map((f) => {
    const q = mapPts(f.M, f.p);
    const o = new Float64Array((q.length / 2) * 3);
    for (let v = 0; v < q.length / 2; v++) {
      const dx = q[2 * v] - O0x;
      const dy = q[2 * v + 1] - O0y;
      o[3 * v] = dx * r0x + dy * r0y;
      o[3 * v + 1] = dx * f0x + dy * f0y;
    }
    return o;
  });

  // ── 4. 色・光・線 ──
  const PAPER = hexRgb(env.paper).map((v) => v * 255);
  const BACK = PAPER.map((v, i) => v + ([143, 135, 116][i] - v) * 0.13); // 紙の裏（少し暗い）
  const PAPER_S = rgbStr(PAPER[0], PAPER[1], PAPER[2]);
  const DYE_RGB = env.dyes.map((c) => hexRgb(c).map((v) => Math.round(v * 255)));
  // 光（画面の左上の手前から）。横長では紙の座標へまわし、左右を入れかえるときは光も入れかえて計算する（画面では、いつも左上から）
  const ls = [-0.42, -0.62, 0.66];
  const ln = Math.hypot(ls[0], ls[1], ls[2]);
  const LX = (port ? (mir ? -ls[0] : ls[0]) : ls[1]) / ln;
  const LY = (port ? ls[1] : -ls[0]) / ln;
  const LZ = ls[2] / ln;
  const Smin = Math.min(W, H);
  const CW = mini ? 0.9 : Math.min(2.4, Math.max(1.2, Smin * 0.0042)); // 折り目の線の太さ
  const RAW = mini ? 0.6 : 1; // 紙のはしの線の太さ

  /** 色 tag（＝折りの番号）の折り目の線のこさ（折りの後半から出る） */
  const creaseA = (tag: number, t: number) => {
    const [a, b] = FT[tag];
    return 0.85 * smooth(span(t, (a + b) / 2, b + 140));
  };
  const theta = (k: number, t: number) => Math.PI * easeInOut(span(t, FT[k][0], FT[k][1]));
  /** 面 i が、もう一度でも動きはじめたか */
  const moved = (i: number, t: number) => FC[i].chain.length > 0 && t > FT[FC[i].chain[0]][0];

  /** 紙の座標 → 画面（横長は 90 度まわす。左右を入れかえるときは、さいごに画面で入れかえる） */
  const sx = (x: number, y: number) => (port ? (mir ? W - x : x) : W - y);
  const sy = (x: number, y: number) => (port ? y : x);

  /** 3D の頂点 X3[i] を、遠近をつけて画面へ（X2[i]） */
  const project = (i: number) => {
    const a = X3[i];
    const o = X2[i];
    let ks = 0;
    for (let v = 0; v < NV[i]; v++) {
      const k = FOC / Math.max(1, FOC - a[3 * v + 2]);
      const px = cx + (a[3 * v] - cx) * k;
      const py = cy + (a[3 * v + 1] - cy) * k;
      o[2 * v] = sx(px, py);
      o[2 * v + 1] = sy(px, py);
      ks += k;
    }
    KS[i] = ks / NV[i];
  };

  // 折り目のまわりに回す（結果は V）
  const V = new Float64Array(3);
  const rot = (fd: Fold, x: number, y: number, z: number, th: number) => {
    const vx = x - fd.ax;
    const vy = y - fd.ay;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const dot = (fd.rx * vx + fd.ry * vy) * (1 - c);
    V[0] = fd.ax + vx * c + fd.ry * z * s + fd.rx * dot;
    V[1] = fd.ay + vy * c - fd.rx * z * s + fd.ry * dot;
    V[2] = z * c + (fd.rx * vy - fd.ry * vx) * s;
  };

  /** 折っているあいだ（うき上がる前）の 1 まい：折りを順に当てる */
  const pose1 = (i: number, t: number) => {
    const f = FC[i];
    const o = X3[i];
    for (let v = 0; v < NV[i]; v++) {
      let x = f.p[2 * v];
      let y = f.p[2 * v + 1];
      let z = 0;
      for (const k of f.chain) {
        const th = theta(k, t);
        if (th <= 0) break;
        rot(FOLDS[k], x, y, z, th);
        x = V[0];
        y = V[1];
        z = V[2];
      }
      o[3 * v] = x;
      o[3 * v + 1] = y;
      o[3 * v + 2] = z;
    }
    project(i);
  };

  /** 1 まいを描く（表か裏か・光の当たり方で色を決める）。raw：紙のはしの線のこさ */
  const drawFacet = (ctx: CanvasRenderingContext2D, i: number, t: number, raw: number) => {
    const n = NV[i];
    const a = X3[i];
    const p = X2[i];
    // 面の向き（Newell）
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let v = 0; v < n; v++) {
      const j = (v + 1) % n;
      nx += (a[3 * v + 1] - a[3 * j + 1]) * (a[3 * v + 2] + a[3 * j + 2]);
      ny += (a[3 * v + 2] - a[3 * j + 2]) * (a[3 * v] + a[3 * j]);
      nz += (a[3 * v] - a[3 * j]) * (a[3 * v + 1] + a[3 * j + 1]);
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    const front = nx * (cx - a[0]) + ny * (cy - a[1]) + nz * (FOC - a[2]) > 0;
    const lam = ((nx * LX + ny * LY + nz * LZ) * (front ? 1 : -1)) / nl - LZ;
    const base = front ? PAPER : BACK;
    let r = base[0];
    let g = base[1];
    let b = base[2];
    if (lam < 0) {
      const m = Math.min(0.34, -lam * 0.24);
      r += (SHD[0] - r) * m;
      g += (SHD[1] - g) * m;
      b += (SHD[2] - b) * m;
    } else if (lam > 0) {
      const m = Math.min(0.6, lam * 2);
      r += (255 - r) * m;
      g += (255 - g) * m;
      b += (255 - b) * m;
    }
    const col = rgbStr(r, g, b);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let v = 1; v < n; v++) ctx.lineTo(p[2 * v], p[2 * v + 1]);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    // となりの面とのすき間が見えないように、同じ色でふちどる
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.stroke();
    // 折り目（色の線）と、紙のはし（うすい線）
    const tg = FC[i].tg;
    const ks = KS[i];
    for (let v = 0; v < n; v++) {
      const tag = tg[v];
      const j = (v + 1) % n;
      if (tag >= 0) {
        const ca = creaseA(tag, t);
        if (ca <= 0.01) continue;
        const c = DYE_RGB[tag];
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${ca.toFixed(3)})`;
        ctx.lineWidth = CW * ks;
      } else {
        if (raw <= 0.01) continue;
        ctx.strokeStyle = inkA(0.18 * raw);
        ctx.lineWidth = RAW * ks;
      }
      ctx.beginPath();
      ctx.moveTo(p[2 * v], p[2 * v + 1]);
      ctx.lineTo(p[2 * j], p[2 * j + 1]);
      ctx.stroke();
    }
  };

  /** 点の列（x, y, x, y …）を、いまの道（path）に足す。まわる向きをそろえる（かげを重ねても、うすい所ができないように） */
  const addRing = (ctx: CanvasRenderingContext2D, q: Float64Array | number[], n: number, dx = 0, dy = 0) => {
    let ar = 0;
    for (let v = 0; v < n; v++) {
      const j = (v + 1) % n;
      ar += q[2 * v] * q[2 * j + 1] - q[2 * j] * q[2 * v + 1];
    }
    for (let s = 0; s < n; s++) {
      const v = ar >= 0 ? s : n - 1 - s;
      if (s === 0) ctx.moveTo(q[2 * v] + dx, q[2 * v + 1] + dy);
      else ctx.lineTo(q[2 * v] + dx, q[2 * v + 1] + dy);
    }
    ctx.closePath();
  };
  const SH = new Float64Array(64);

  // ── 5. 体の動き（うき上がる・引く・飛ぶ）。B＝体の位置と向き ──
  const B = { ox: 0, oy: 0, oz: 0, r: [1, 0, 0], f: [0, -1, 0], u: [0, 0, 1] };
  const SG_W = SG_H * 1.05;
  // 飛ぶ道（画面に写った位置。紙の座標）：まっすぐ先へ出て、少しそれながら、遠くへ
  const P0x = cx;
  const P0y = cy + 0.03 * l;
  const P1x = cx;
  const P1y = cy - 0.2 * l;
  const P2x = cx + lat * 0.3 * w * bend;
  const P2y = 0.24 * l;
  const P3x = cx + lat * 0.2 * w * bend;
  const P3y = 0.09 * l;
  const bez = (s: number, a0: number, a1: number, a2: number, a3: number) => {
    const m = 1 - s;
    return m * m * m * a0 + 3 * m * m * s * a1 + 3 * m * s * s * a2 + s * s * s * a3;
  };
  const head = (s: number) => {
    const m = 1 - s;
    const tx = 3 * (m * m * (P1x - P0x) + 2 * m * s * (P2x - P1x) + s * s * (P3x - P2x));
    const ty = 3 * (m * m * (P1y - P0y) + 2 * m * s * (P2y - P1y) + s * s * (P3y - P2y));
    return Math.atan2(tx, -ty);
  };
  const bodyAt = (t: number) => {
    let px: number;
    let py: number;
    let sg: number;
    let psi: number;
    let al: number;
    let ph = 0;
    if (t < FLY[0]) {
      const q = easeInOut(span(t, LIFT[0], LIFT[1]));
      const wd = easeInOut(span(t, WIND[0], WIND[1]));
      px = lerp(O0x, P0x, q);
      py = lerp(O0y, cy, q) + 0.03 * l * wd;
      sg = lerp(1, SG_H, q) * (1 + 0.05 * wd);
      psi = PSI0 * (1 - q);
      al = -0.12 * wd;
      // うかんでいるあいだ、少しだけかたむいて、もどる（竜骨が見えて、立体だとわかるように）
      ph = 0.16 * Math.sin(Math.PI * span(t, LIFT[0], FLY[0]));
    } else {
      const s = span(t, FLY[0], FLY[1]) ** 1.35;
      px = bez(s, P0x, P1x, P2x, P3x);
      py = bez(s, P0y, P1y, P2y, P3y);
      sg = SG_W * (SG_E / SG_W) ** s;
      psi = head(s);
      al = lerp(-0.12, 0.85, smooth(s / 0.3));
      const dpsi = (head(Math.min(1, s + 0.01)) - psi) / 0.01;
      ph = Math.max(-0.5, Math.min(0.5, dpsi * 0.35)) * smooth(s / 0.12);
    }
    // 向き：かたむき（φ）→ 先を奥へ（α）→ 向きを変える（ψ）
    const cf = Math.cos(ph);
    const sf = Math.sin(ph);
    const ca = Math.cos(al);
    const sa = Math.sin(al);
    const cp = Math.cos(psi);
    const sp = Math.sin(psi);
    const set = (o: number[], x: number, y: number, z: number) => {
      const y2 = y * ca - z * sa;
      o[0] = x * cp - y2 * sp;
      o[1] = x * sp + y2 * cp;
      o[2] = y * sa + z * ca;
    };
    set(B.r, cf, 0, -sf);
    set(B.f, 0, -1, 0);
    set(B.u, sf, 0, cf);
    B.ox = cx + (px - cx) / sg;
    B.oy = cy + (py - cy) / sg;
    B.oz = FOC * (1 - 1 / sg);
  };

  /** うき上がってからの 1 まい：竜骨を奥へ・つばさを少し手前へ（体の座標で、つばさの折り目のまわりに回す）→ 体の位置へ */
  const pose2 = (i: number, beta: number, dlt: number) => {
    const g = FC[i].grp;
    const src = LB[i];
    const o = X3[i];
    const an = g <= 1 ? -beta : dlt;
    const c = Math.cos(an);
    const s = Math.sin(an);
    const inner = g !== 3; // 折り目より左（竜骨と、折りかえした左のつばさ）
    for (let v = 0; v < NV[i]; v++) {
      const x = src[3 * v];
      const y = src[3 * v + 1];
      const z = src[3 * v + 2];
      const x2 = inner ? x * c + z * s : x * c - z * s;
      const z2 = inner ? -x * s + z * c : x * s + z * c;
      o[3 * v] = B.ox + x2 * B.r[0] + y * B.f[0] + z2 * B.u[0];
      o[3 * v + 1] = B.oy + x2 * B.r[1] + y * B.f[1] + z2 * B.u[1];
      o[3 * v + 2] = B.oz + x2 * B.r[2] + y * B.f[2] + z2 * B.u[2];
    }
    project(i);
  };

  // ── 6. 音：折りおわるたびに、その色の高さのオルゴール（ドレミファソラシド）。左右の 1 組・半分・つばさのはじめに風の音。
  //    飛ぶと、大きな風の音とドミソドの鐘、飛行機雲がのびるあいだに高い音をぽつぽつ ──
  const notes: Note[] = [];
  FT.forEach(([a, b], k) => {
    if (k % 2 === 0 || k >= SPINE) notes.push({ t: a + 40, kind: "swish", v: k === SPINE ? 0.3 : 0.18 });
    notes.push({ t: b - 40, n: SCALE[k], kind: "box", v: 0.42 });
  });
  notes.push({ t: FLY[0] + 20, kind: "swish", v: 0.5 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: FLY[0] + 60 + i * 120, n: n + 12, kind: "bell", v: i === 3 ? 0.3 : 0.24 }));
  [19, 24].forEach((n, i) => notes.push({ t: FLY[0] + 760 + i * 260, n, kind: "box", v: 0.14 }));

  // 飛行機雲（8 色の帯）の、はばと、時刻をさかのぼる数
  const SW = (0.17 * w) / 8;
  const TJ = mini ? 6 : 10;
  const RB = new Float64Array((TJ + 1) * 9 * 2); // 帯のふちの点（画面）

  return {
    end: END,
    // カードの見本：紙ひこうきが、8 色の飛行機雲をのこして飛んでいくところ
    preview: 5750,
    notes,
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      if (t <= FT[0][0]) {
        // まだ折りはじめる前：ただの白紙
        ctx.fillStyle = PAPER_S;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      if (t < LIFT[0]) {
        // ── 折っているあいだ ──
        let st = 0;
        while (st < NF && t >= FT[st][1]) st++;
        moving.fill(0);
        for (let k = 0; k < NF; k++) if (t > FT[k][0] && t < FT[k][1]) for (let i = 0; i < N; i++) if (MV[k][i]) moving[i] = 1;
        for (let i = 0; i < N; i++) pose1(i, t);
        const order = ORDER[st];
        // まだ一度も動いていない紙（いちばん下の 1 まい）：まとめて 1 回でぬる（面と面のすき間から、下のページが透けないように）
        ctx.beginPath();
        for (const i of order) if (!moved(i, t)) addRing(ctx, X2[i], NV[i]);
        ctx.fillStyle = PAPER_S;
        ctx.fill();
        // 折ったことのある紙（重なりの順に）
        for (const i of order) if (!moving[i] && moved(i, t)) drawFacet(ctx, i, t, 1);
        // 折っている紙：下の紙とページに落ちるかげ → 紙（半分より向こうへ回ったら、重なりが逆になる）
        for (let k = 0; k < NF; k++) {
          if (!(t > FT[k][0] && t < FT[k][1])) continue;
          const th = theta(k, t);
          ctx.beginPath();
          for (const i of order) {
            if (!MV[k][i]) continue;
            const a = X3[i];
            for (let v = 0; v < NV[i]; v++) {
              const z = Math.max(0, a[3 * v + 2]);
              const px = a[3 * v] - (z / LZ) * LX;
              const py = a[3 * v + 1] - (z / LZ) * LY;
              SH[2 * v] = sx(px, py);
              SH[2 * v + 1] = sy(px, py);
            }
            addRing(ctx, SH, NV[i]);
          }
          ctx.fillStyle = inkA(0.16 * Math.sin(th));
          ctx.fill();
          const asc = th <= Math.PI / 2;
          for (let j = 0; j < N; j++) {
            const i = order[asc ? j : N - 1 - j];
            if (MV[k][i]) drawFacet(ctx, i, t, 1);
          }
        }
        return;
      }

      // ── うき上がって、飛んでいく ──
      const beta = (Math.PI / 2) * easeInOut(span(t, LIFT[0], LIFT[0] + 520));
      const dlt = 0.26 * easeInOut(span(t, LIFT[0] + 150, LIFT[1]));
      bodyAt(t);
      for (let i = 0; i < N; i++) pose2(i, beta, dlt);
      // カメラが、竜骨・つばさの面のどちらの側にいるか（体の座標で）
      const qx = cx - B.ox;
      const qy = cy - B.oy;
      const qz = FOC - B.oz;
      const cbx = qx * B.r[0] + qy * B.r[1] + qz * B.r[2];
      const cbz = qx * B.u[0] + qy * B.u[1] + qz * B.u[2];
      const sk = -cbx * Math.sin(beta) + cbz * Math.cos(beta) > 0; // 左のつばさの側
      const sl = cbx * Math.sin(dlt) + cbz * Math.cos(dlt) > 0;
      const sr = -cbx * Math.sin(dlt) + cbz * Math.cos(dlt) > 0;
      const lift = smooth(span(t, LIFT[0], LIFT[1]));
      const planeA = 1 - smooth(span(t, FLY[1] - 380, FLY[1]));

      // かげ（下のページに。飛びはじめると消える）
      const sa = 0.14 * lift * (1 - smooth(span(t, FLY[0], FLY[0] + 450)));
      if (sa > 0.005 && !mini) {
        const ox = lift * Smin * 0.04;
        const oy = lift * Smin * 0.07;
        ctx.beginPath();
        for (let i = 0; i < N; i++) addRing(ctx, X2[i], NV[i], ox, oy);
        ctx.fillStyle = inkA(sa);
        ctx.fill();
      }

      // 飛行機雲：しっぽの、少し前の時刻の位置をつないだ 8 色の帯（古い所ほどうすく）。B は、ここから先は使わない
      const trailA = 0.8 * (1 - smooth(span(t, FLY[1] - 500, FLY[1] + 250)));
      if (t > FLY[0] + 16 && trailA > 0.01) {
        for (let j = 0; j <= TJ; j++) {
          bodyAt(Math.max(FLY[0], t - (TRAIL * j) / TJ));
          const tx = B.ox + TAILY * B.f[0];
          const ty = B.oy + TAILY * B.f[1];
          const tz = B.oz + TAILY * B.f[2];
          for (let e = 0; e <= 8; e++) {
            const off = (e - 4) * SW;
            const x = tx + off * B.r[0];
            const y = ty + off * B.r[1];
            const z = tz + off * B.r[2];
            const k = FOC / Math.max(1, FOC - z);
            const px = cx + (x - cx) * k;
            const py = cy + (y - cy) * k;
            RB[(j * 9 + e) * 2] = sx(px, py);
            RB[(j * 9 + e) * 2 + 1] = sy(px, py);
          }
        }
        const hx = (RB[8] + RB[10]) / 2;
        const hy = (RB[9] + RB[11]) / 2;
        const ex = (RB[(TJ * 9 + 4) * 2] + RB[(TJ * 9 + 5) * 2]) / 2;
        const ey = (RB[(TJ * 9 + 4) * 2 + 1] + RB[(TJ * 9 + 5) * 2 + 1]) / 2;
        for (let e = 0; e < 8; e++) {
          ctx.beginPath();
          for (let j = 0; j <= TJ; j++) {
            const q = (j * 9 + e) * 2;
            if (j === 0) ctx.moveTo(RB[q], RB[q + 1]);
            else ctx.lineTo(RB[q], RB[q + 1]);
          }
          for (let j = TJ; j >= 0; j--) {
            const q = (j * 9 + e + 1) * 2;
            ctx.lineTo(RB[q], RB[q + 1]);
          }
          ctx.closePath();
          const c = DYE_RGB[e];
          const gr = ctx.createLinearGradient(hx, hy, ex, ey);
          gr.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${trailA.toFixed(3)})`);
          gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
          ctx.fillStyle = gr;
          ctx.fill();
        }
      }

      // ひこうき：遠い方のつばさ → 竜骨 → 近い方のつばさ（それぞれ、カメラの側から見た重なりの順）
      ctx.globalAlpha = planeA;
      const raw = smooth(span(t, LIFT[0], LIFT[0] + 250));
      const group = (list: number[], asc: boolean) => {
        for (let j = 0; j < list.length; j++) drawFacet(ctx, list[asc ? j : list.length - 1 - j], t, raw);
      };
      if (sk) {
        group(WING_R, sr);
        group(KEEL, true);
        group(WING_L, sl);
      } else {
        group(WING_L, sl);
        group(KEEL, false);
        group(WING_R, sr);
      }
      ctx.globalAlpha = 1;
    },
  };
};
