/*
 * 演出「五線譜」：「奏でる」を目に見えるようにした演出。
 * 白紙に、5 本いっしょに引けるペンが、左から右へ手書きの五線を引き、左はしにト音記号を描く。
 * そこへ自作の明るい曲に合わせて、音符が 1 つずつ、鳴るちょうどその時にならぶ（色は高さで決まる：ド＝赤 … 高いド＝ピンク）。
 * 曲は 3 つあって、開くたびに変わる。
 * 鳴った音符からは、細い音の輪がいくつか広がり、色のにじむ輪の内側から白紙が溶けて、下のホームが見えてくる。
 * 輪が重なって紙がなくなると、五線と音符も、すうっと消える。最後の音（高いド）は鐘の音で、いちばん大きく広がる。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」「限界まで面白さやギミックの追加を」
 *
 * しくみ：紙は小さなキャンバス（画面の 1/3〜1/6 の大きさ）に描き、輪の内側を消してから画面いっぱいに広げる（ふちがやわらかくなる）。
 * 輪のふちの形（少しゆがんだ丸）と、ふちのにじみは、はじめに 1 回だけ小さな絵にしておく。動きはどれも時刻からそのまま計算する。
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, fadeAt, fbm, mixHex, noise, rng, SCALE, smooth, span } from "./util";

const INK = "#1f2547"; // 五線とト音記号のインク（紺）

// 曲（どれも自作。ハ長調・ド〜高いド。4 分の 4 拍子で 2 小節半、最後は高いドの 2 分音符）。開くたびに、3 曲のどれかになる。
// notes：[拍（4 分音符 = 1）, 高さ（0 = ド … 7 = 高いド）, 長さ（拍）]。bass：低い音（伴奏）[拍, 高さ（ドから何半音。マイナスは低い音）]
type Tune = { notes: [number, number, number][]; bass: [number, number][] };
const TUNES: Tune[] = [
  {
    // 「ドミ ソ ド シラ｜ソラ ファ ミファ ソレ｜シ ド――」
    notes: [
      [0, 0, 0.5],
      [0.5, 2, 0.5],
      [1, 4, 1],
      [2, 7, 1],
      [3, 6, 0.5],
      [3.5, 5, 0.5],
      [4, 4, 0.5],
      [4.5, 5, 0.5],
      [5, 3, 1],
      [6, 2, 0.5],
      [6.5, 3, 0.5],
      [7, 4, 0.5],
      [7.5, 1, 0.5],
      [8, 6, 1],
      [9, 7, 2],
    ],
    bass: [
      [0, -12],
      [2, -15],
      [4, -19],
      [6, -17],
      [8, -17],
      [9, -12],
    ],
  },
  {
    // 「ソラ ソ ミド ミ｜ファソ ラ シラ ソ｜レシ ド――」
    notes: [
      [0, 4, 0.5],
      [0.5, 5, 0.5],
      [1, 4, 1],
      [2, 2, 0.5],
      [2.5, 0, 0.5],
      [3, 2, 1],
      [4, 3, 0.5],
      [4.5, 4, 0.5],
      [5, 5, 1],
      [6, 6, 0.5],
      [6.5, 5, 0.5],
      [7, 4, 1],
      [8, 1, 0.5],
      [8.5, 6, 0.5],
      [9, 7, 2],
    ],
    bass: [
      [0, -12],
      [2, -15],
      [4, -19],
      [6, -17],
      [8, -17],
      [9, -12],
    ],
  },
  {
    // 「ド シラ ソ ミソ｜ラ ソファ ミ レド｜ソシ ド――」
    notes: [
      [0, 7, 1],
      [1, 6, 0.5],
      [1.5, 5, 0.5],
      [2, 4, 1],
      [3, 2, 0.5],
      [3.5, 4, 0.5],
      [4, 5, 1],
      [5, 4, 0.5],
      [5.5, 3, 0.5],
      [6, 2, 1],
      [7, 1, 0.5],
      [7.5, 0, 0.5],
      [8, 4, 0.5],
      [8.5, 6, 0.5],
      [9, 7, 2],
    ],
    bass: [
      [0, -12],
      [2, -8],
      [4, -19],
      [6, -12],
      [8, -17],
      [9, -12],
    ],
  },
];
const BARS = [4, 8]; // 小節の区切り（拍）
const TOTAL = 11; // 曲の長さ（拍）

/**
 * ト音記号の形（五線の間かくを 1 とした座標。上が +、ソの線が 0、五線は -1〜3）。
 * うずの中心から外へ回り、ななめに上がって上の輪を作り、まっすぐ下りて、下の釣り針（最後に点）で終わる
 */
const CLEF: [number, number][] = [
  [-0.18, 0.02],
  [-0.55, 0.12],
  [-0.42, 0.52],
  [0.12, 0.45],
  [0.32, -0.1],
  [0, -0.62],
  [-0.72, -0.6],
  [-1.18, 0],
  [-0.95, 0.85],
  [-0.2, 1.2],
  [0.52, 0.85],
  [0.78, 0],
  [0.48, -0.85],
  [-0.3, -1.22],
  [-1.12, -1],
  [-1.58, -0.15],
  [-1.45, 0.85],
  [-0.85, 1.75],
  [-0.15, 2.55],
  [0.35, 3.35],
  [0.55, 4.15],
  [0.35, 4.75],
  [-0.02, 4.6],
  [-0.18, 4],
  [-0.05, 3],
  [0.1, 1.6],
  [0.18, 0],
  [0.18, -1.5],
  [0.1, -2.3],
  [-0.2, -2.72],
  [-0.62, -2.58],
  [-0.68, -2.15],
];

// 時刻（ミリ秒）
const PEN0 = 150; // 1 本目の五線を引き始める
const PEN_GAP = 230; // 次の五線まで
const PEN_DUR = 950; // 1 本の五線を引く長さ
const CLEF_AFTER = 420; // 五線を引き始めてから、ト音記号を描き始めるまで
const CLEF_DUR = 700;
const NOTE0 = 1750; // 1 つ目の音符
const BEAT = 400; // 4 分音符 1 つの長さ
const GROW = 3200; // 紙を溶かす輪が広がりきるまで（はじめは速く、だんだんゆっくり）
const BLOOM = 0.17; // 1 つの音の輪の大きさ（画面の対角線に対する割合。となりの音の輪とつながるくらい）
const LAST_GROW = 1500; // 最後の音（鐘）の輪：残った紙をいっきに溶かす
const RING_LIFE = 2200; // 輪のふちの線が消えるまで
const RIM_A = 0.36; // 輪のふちに、にじむ色の濃さ
const PAPER_OUT: [number, number] = [6300, 6900]; // 念のため、残った紙を消す
const INK_OUT: [number, number] = [6200, 7200]; // 五線と音符が消える
const END = 7400;

/** なめらかな線にする（点と点のあいだを sub 個に分ける） */
function catmull(pts: [number, number][], sub: number) {
  const out: [number, number][] = [];
  const f = (a: number, b: number, c: number, d: number, t: number) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < sub; s++) out.push([f(p0[0], p1[0], p2[0], p3[0], s / sub), f(p0[1], p1[1], p2[1], p3[1], s / sub)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

type Bar = { x: number; y0: number; y1: number };
type Mark = {
  k: number; // 何本目の五線か
  x: number;
  y: number;
  p: number; // 高さ（0〜7）
  t: number; // 鳴る時刻
  open: boolean; // 2 分音符（白い符頭）
  up: boolean; // 棒が上向き
  sx: number; // 棒の x
  tip: number; // 棒の先の y
  pair: number; // 連桁（はた）でつながる相手（なければ -1）
  first: boolean; // 連桁の前の音
  col: string;
  dark: string;
  rot: number; // 輪の形の向き
  v: number; // 輪の形（3 通り）
  big: boolean; // 最後の音（大きく広がる）
};

export const make: MakeScene = (W, H, env) => {
  const { notes: TUNE, bass: BASS } = TUNES[Math.abs(env.seed) % TUNES.length];
  const portrait = W < H * 0.9;
  const lines: [number, number][] = portrait
    ? [
        [0, 4],
        [4, 8],
        [8, TOTAL],
      ]
    : [
        [0, 6],
        [6, TOTAL],
      ];
  const yFrac = portrait ? [0.25, 0.5, 0.75] : [0.36, 0.69];
  const nS = lines.length;
  const gap = portrait ? Math.min(W * 0.034, H * 0.02) : Math.min(H * 0.027, W * 0.02); // 五線の間かく
  const L = W * (portrait ? 0.06 : 0.08);
  const Rr = W * (portrait ? 0.94 : 0.92);
  const xs = L + gap * 4.3; // 音符を置き始める所（ト音記号の右）
  const xe = Rr - gap * 1.2;
  const inkW = Math.max(0.9, gap * 0.075);
  const rx = gap * 0.68; // 符頭の横の半径
  const ry = gap * 0.47;
  const ROT = -0.38; // 符頭の傾き
  const diag = Math.hypot(W, H);
  const seed = (env.seed % 97) * 0.731;
  const yc = yFrac.map((f) => f * H);

  // 五線の手書きのゆれ（その五線ぜんぶが一緒にゆれる分）
  const wob = (k: number, x: number) => (noise(x / (gap * 16) + k * 5.3 + seed, 1.7 + k) - 0.5) * gap * 0.5;
  const beatX = (k: number, b: number) => xs + ((b - lines[k][0] + 0.45) / (lines[k][1] - lines[k][0] + 0.45)) * (xe - xs);

  // ---- 五線（5 本の線の点）・小節の線・ト音記号
  const NP = Math.max(16, Math.round((Rr - L) / (gap * 1.3)));
  const px = new Float32Array(NP);
  for (let j = 0; j < NP; j++) px[j] = L + ((Rr - L) * j) / (NP - 1);
  const ly = new Float32Array(nS * 5 * NP);
  for (let k = 0; k < nS; k++) {
    for (let l = 0; l < 5; l++) {
      for (let j = 0; j < NP; j++) {
        ly[(k * 5 + l) * NP + j] = yc[k] + (l - 2) * gap + wob(k, px[j]) + (noise(px[j] / (gap * 5) + l * 3.1 + k * 11 + seed, 9.3) - 0.5) * gap * 0.07;
      }
    }
  }
  const bars: Bar[][] = lines.map(([b0, b1], k) => {
    const list = BARS.filter((b) => b > b0 && b < b1).map((b) => beatX(k, b - 0.28));
    list.push(Rr);
    return list.map((x) => ({ x, y0: yc[k] - 2 * gap + wob(k, x), y1: yc[k] + 2 * gap + wob(k, x) }));
  });
  // できあがった五線（線と小節の線）は 1 本の道にしておく
  const staffDone = lines.map((_, k) => {
    const p = new Path2D();
    for (let l = 0; l < 5; l++) {
      const o = (k * 5 + l) * NP;
      p.moveTo(px[0], ly[o]);
      for (let j = 1; j < NP; j++) p.lineTo(px[j], ly[o + j]);
    }
    for (const b of bars[k]) {
      const x = k === nS - 1 && b.x === Rr ? Rr - gap * 0.55 : b.x;
      p.moveTo(x, b.y0);
      p.lineTo(x, b.y1);
    }
    return p;
  });
  const clefX = L + gap * 2.1;
  const curve = catmull(CLEF, 8);
  const clefPts = lines.map((_, k) => {
    const yG = yc[k] + gap + wob(k, clefX);
    const a = new Float32Array(curve.length * 2);
    curve.forEach(([x, y], i) => {
      a[i * 2] = clefX + x * gap;
      a[i * 2 + 1] = yG - y * gap;
    });
    return a;
  });
  const clefN = curve.length;
  const clefDone = clefPts.map((a) => {
    const p = new Path2D();
    p.moveTo(a[0], a[1]);
    for (let i = 1; i < clefN; i++) p.lineTo(a[i * 2], a[i * 2 + 1]);
    return p;
  });
  const clefW = Math.max(1.1, gap * 0.19);

  // ---- 音符
  const R = rng(env.seed * 131 + 977);
  const marks: Mark[] = TUNE.map(([b, p, d], i) => {
    const k = Math.max(0, lines.findIndex(([b0, b1]) => b >= b0 && b < b1));
    const x = beatX(k, b);
    const y = yc[k] + 3 * gap - (p * gap) / 2 + wob(k, x);
    return { k, x, y, p, t: NOTE0 + b * BEAT, open: d >= 2, up: p < 6, sx: 0, tip: 0, pair: -1, first: false, col: env.dyes[p], dark: mixHex(env.dyes[p], INK, 0.32), rot: R() * Math.PI * 2, v: i % 3, big: i === TUNE.length - 1 };
  });
  // 8 分音符が 2 つ、拍の頭からならぶ所は、連桁（はた）でつなぐ
  for (let i = 0; i + 1 < TUNE.length; i++) {
    const [b, , d] = TUNE[i];
    const [b2, , d2] = TUNE[i + 1];
    if (d === 0.5 && d2 === 0.5 && b % 1 === 0 && b2 === b + 0.5) {
      const up = (marks[i].p + marks[i + 1].p) / 2 < 6;
      marks[i].pair = i + 1;
      marks[i].first = true;
      marks[i + 1].pair = i;
      marks[i].up = marks[i + 1].up = up;
    }
  }
  const STEM = gap * 3.3;
  for (const m of marks) {
    m.sx = m.up ? m.x + rx * 0.84 : m.x - rx * 0.84;
    m.tip = m.up ? m.y - STEM : m.y + STEM;
  }
  // 連桁の高さ：傾きをおさえて、棒が短くなりすぎないように
  for (const a of marks) {
    if (!a.first) continue;
    const b = marks[a.pair];
    const sg = a.up ? 1 : -1;
    const dy = Math.max(-gap * 0.6, Math.min(gap * 0.6, b.tip - a.tip));
    let ya = a.tip;
    let yb = a.tip + dy;
    const need = Math.max(sg * (ya - (a.y - sg * gap * 2.6)), sg * (yb - (b.y - sg * gap * 2.6)), 0);
    ya -= sg * need;
    yb -= sg * need;
    a.tip = ya;
    b.tip = yb;
  }
  const beamT = gap * 0.5; // 連桁の太さ
  const stemW = Math.max(0.9, gap * 0.1);

  // ---- 紙（小さなキャンバス）と、輪のふちの絵（3 通りの形）
  const q = Math.max(3, Math.round(Math.min(W, H) / 140));
  const lw = Math.ceil(W / q) + 1;
  const lh = Math.ceil(H / q) + 1;
  const low = document.createElement("canvas");
  low.width = lw;
  low.height = lh;
  const lctx = low.getContext("2d");
  const SP = env.mini ? 48 : 128; // 輪の絵の大きさ（点）
  const EDGE = 1 / 1.16; // 輪の絵の中で、ふちがある所（半径に対する割合）
  const HARM = [2, 3, 5, 8];
  const HAMP = [0.05, 0.04, 0.025, 0.015];
  const shapes = [0, 1, 2].map((v) => {
    const r = rng(env.seed * 17 + v * 389 + 5);
    return HARM.map(() => r() * Math.PI * 2);
  });
  const shapeK = (v: number, th: number) => {
    let s = 1;
    for (let h = 0; h < HARM.length; h++) s += HAMP[h] * Math.sin(HARM[h] * th + shapes[v][h]);
    return s;
  };
  const eraseImg: HTMLCanvasElement[] = [];
  const rimMask: HTMLCanvasElement[] = [];
  for (let v = 0; v < 3; v++) {
    const ec = document.createElement("canvas");
    const rc = document.createElement("canvas");
    ec.width = ec.height = rc.width = rc.height = SP;
    const ex = ec.getContext("2d");
    const rx2 = rc.getContext("2d");
    if (ex && rx2) {
      const ei = ex.createImageData(SP, SP);
      const ri = rx2.createImageData(SP, SP);
      const R0 = (SP / 2) * EDGE;
      for (let y = 0; y < SP; y++) {
        for (let x = 0; x < SP; x++) {
          const dx = x + 0.5 - SP / 2;
          const dy = y + 0.5 - SP / 2;
          const e = Math.hypot(dx, dy) / (R0 * shapeK(v, Math.atan2(dy, dx)));
          const j = (y * SP + x) * 4;
          ei.data[j] = ei.data[j + 1] = ei.data[j + 2] = 255;
          ei.data[j + 3] = (1 - smooth((e - 0.8) / 0.2)) * 255;
          const prof = e < 1 ? smooth((e - 0.9) / 0.1) : 1 - smooth((e - 1) / 0.13);
          const gran = 0.62 + 0.76 * fbm(x * 0.11 + v * 13.7, y * 0.11 + 4.1);
          ri.data[j] = ri.data[j + 1] = ri.data[j + 2] = 255;
          ri.data[j + 3] = clamp01(prof * gran) * 255;
        }
      }
      ex.putImageData(ei, 0, 0);
      rx2.putImageData(ri, 0, 0);
    }
    eraseImg.push(ec);
    rimMask.push(rc);
  }
  // 音符ごとの、色の付いたふち
  const rimImg = marks.map((m) => {
    const c = document.createElement("canvas");
    c.width = c.height = SP;
    const cx = c.getContext("2d");
    if (cx) {
      cx.fillStyle = m.col;
      cx.fillRect(0, 0, SP, SP);
      cx.globalCompositeOperation = "destination-in";
      cx.drawImage(rimMask[m.v], 0, 0);
    }
    return c;
  });
  // 輪のふちの線（形に合わせた 64 点。半径 1 のとき）
  const RN = 64;
  const ringU = marks.map((m) => {
    const a = new Float32Array(RN * 2);
    for (let i = 0; i < RN; i++) {
      const th = (i / RN) * Math.PI * 2;
      const k = shapeK(m.v, th);
      a[i * 2] = Math.cos(th + m.rot) * k;
      a[i * 2 + 1] = Math.sin(th + m.rot) * k;
    }
    return a;
  });
  /** 紙を溶かす輪の半径（その音が鳴ってから tau ミリ秒） */
  const bloomR = (m: Mark, tau: number) => rx * 1.1 + (m.big ? diag * easeInOut(tau / LAST_GROW) : diag * BLOOM * easeOut(tau / GROW, 1.6));

  // 連桁の色（2 つの音の色をつなぐ）。描く相手のキャンバスが変わったら作り直す
  let gradFor: CanvasRenderingContext2D | null = null;
  const beamFill: (CanvasGradient | string)[] = marks.map((m) => m.dark);

  // ---- 音：五線を引くペンの音、曲（オルゴール）、伴奏、最後は鐘の和音
  const notes: Note[] = [{ t: PEN0 + 40, v: 0.3, kind: "swish" }];
  TUNE.forEach(([b, p, d]) => notes.push({ t: NOTE0 + b * BEAT, n: SCALE[p], v: d >= 2 ? 0.55 : 0.48, kind: d >= 2 ? "bell" : "box" }));
  BASS.forEach(([b, n]) => notes.push({ t: NOTE0 + b * BEAT, n, v: 0.3, kind: "box" }));
  const tEnd = NOTE0 + TUNE[TUNE.length - 1][0] * BEAT;
  notes.push({ t: tEnd, n: 4, v: 0.28, kind: "bell" }, { t: tEnd, n: 7, v: 0.24, kind: "bell" });

  // インクの下に紙の色のふちを付けて描く（暗い画面の上でも、線や音符が見えるように。紙の上では見えない）
  const HALO = 0.6;
  function inkStroke(ctx: CanvasRenderingContext2D, w: number, a: number, path: Path2D | null) {
    ctx.strokeStyle = env.paper;
    ctx.globalAlpha = HALO * a;
    ctx.lineWidth = w + Math.max(2, w * 1.6);
    if (path) ctx.stroke(path);
    else ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.globalAlpha = a;
    ctx.lineWidth = w;
    if (path) ctx.stroke(path);
    else ctx.stroke();
  }
  function haloFill(ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, a: number) {
    ctx.strokeStyle = env.paper;
    ctx.globalAlpha = HALO * a;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.globalAlpha = a;
    ctx.fill();
  }
  function head(ctx: CanvasRenderingContext2D, m: Mark, sc: number, a: number) {
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, rx * sc, ry * sc, ROT, 0, Math.PI * 2);
    if (m.open) {
      // 2 分音符：まん中が白くぬけた符頭
      ctx.moveTo(m.x + Math.cos(ROT - 0.25) * rx * 0.62 * sc, m.y + Math.sin(ROT - 0.25) * rx * 0.62 * sc);
      ctx.ellipse(m.x, m.y, rx * 0.62 * sc, ry * 0.42 * sc, ROT - 0.25, 0, Math.PI * 2, true);
    }
    const lw = Math.max(0.8, gap * 0.08);
    ctx.strokeStyle = env.paper;
    ctx.globalAlpha = HALO * a;
    ctx.lineWidth = lw + 2;
    ctx.stroke();
    ctx.globalAlpha = a;
    ctx.fillStyle = m.col;
    ctx.fill("evenodd");
    ctx.lineWidth = lw;
    ctx.strokeStyle = m.dark;
    ctx.stroke();
  }

  return {
    end: END,
    notes,
    // カードの見本：曲の終わりごろ（音符がならび、色の輪がいくつも広がって、紙が溶けている）
    preview: NOTE0 + BEAT * 7.8,
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (gradFor !== ctx) {
        gradFor = ctx;
        for (const a of marks) {
          if (!a.first) continue;
          const b = marks[a.pair];
          const g = ctx.createLinearGradient(a.sx, a.tip, b.sx, b.tip);
          g.addColorStop(0, a.dark);
          g.addColorStop(1, b.dark);
          beamFill[a.pair] = beamFill[marks.indexOf(a)] = g;
        }
      }
      const inkK = fadeAt(t, INK_OUT[0], INK_OUT[1]);

      // 1) 紙：小さなキャンバスに紙をぬり、鳴った音符の輪の内側を消して、ふちに色をにじませる
      const paperK = fadeAt(t, PAPER_OUT[0], PAPER_OUT[1]);
      if (lctx && paperK > 0) {
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.globalCompositeOperation = "source-over";
        lctx.globalAlpha = 1;
        lctx.fillStyle = env.paper;
        lctx.fillRect(0, 0, lw, lh);
        for (let pass = 0; pass < 2; pass++) {
          lctx.globalCompositeOperation = pass === 0 ? "destination-out" : "source-atop";
          for (let i = 0; i < marks.length; i++) {
            const m = marks[i];
            const tau = t - m.t;
            if (tau <= 0) continue;
            // ふちの色は、輪が広がるあいだだけ。広がりきるころに、うすくなって消える
            const rimA = pass === 0 ? 1 : RIM_A * fadeAt(tau, (m.big ? LAST_GROW : GROW) * 0.55, (m.big ? LAST_GROW : GROW) * 1.25);
            if (rimA <= 0) continue;
            lctx.globalAlpha = rimA;
            const D = ((bloomR(m, tau) / EDGE) * 2) / q;
            lctx.setTransform(1, 0, 0, 1, m.x / q, m.y / q);
            lctx.rotate(m.rot);
            lctx.drawImage(pass === 0 ? eraseImg[m.v] : rimImg[i], -D / 2, -D / 2, D, D);
          }
        }
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = paperK;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(low, 0, 0, lw * q, lh * q);
        ctx.globalAlpha = 1;
      }

      // 2) 輪：紙を溶かす輪のふちの細い線と、音の輪（すぐ消える細い輪がいくつか）
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        const tau = t - m.t;
        if (tau <= 0) continue;
        const ra = 0.42 * (1 - clamp01(tau / RING_LIFE)) ** 1.4 * inkK;
        if (ra > 0.01) {
          const r = bloomR(m, tau);
          const u = ringU[i];
          ctx.beginPath();
          ctx.moveTo(m.x + u[0] * r, m.y + u[1] * r);
          for (let j = 1; j < RN; j++) ctx.lineTo(m.x + u[j * 2] * r, m.y + u[j * 2 + 1] * r);
          ctx.closePath();
          ctx.globalAlpha = ra;
          ctx.strokeStyle = m.col;
          ctx.lineWidth = Math.max(1, gap * 0.16);
          ctx.stroke();
        }
        const nr = m.big ? 5 : 3;
        for (let j = 0; j < nr; j++) {
          const life = (m.big ? 1500 : 1000) + j * 180;
          const qq = (tau - j * 130) / life;
          if (qq <= 0 || qq >= 1) continue;
          const reach = gap * (m.big ? 9 + 4 * j : 5 + 2.5 * j);
          ctx.beginPath();
          ctx.arc(m.x, m.y, rx * 1.3 + reach * easeOut(qq, 1.7), 0, Math.PI * 2);
          ctx.globalAlpha = 0.75 * (1 - qq) * (1 - qq) * inkK;
          ctx.strokeStyle = m.col;
          ctx.lineWidth = Math.max(0.8, gap * (0.14 - j * 0.02));
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      if (inkK <= 0) return;

      // 3) 五線とト音記号（ペンで左から右へ）
      for (let k = 0; k < nS; k++) {
        const t0 = PEN0 + k * PEN_GAP;
        const pp = easeInOut(span(t, t0, t0 + PEN_DUR));
        if (pp <= 0) continue;
        if (pp >= 1) {
          inkStroke(ctx, inkW, 0.78 * inkK, staffDone[k]);
          if (k === nS - 1) {
            // 終わりの線（細い線と太い線）
            const b = bars[k][bars[k].length - 1];
            ctx.fillStyle = env.paper;
            ctx.globalAlpha = HALO * inkK;
            ctx.fillRect(Rr - gap * 0.32 - 1.5, b.y0 - 1.5, gap * 0.32 + 3, b.y1 - b.y0 + 3);
            ctx.fillStyle = INK;
            ctx.globalAlpha = 0.78 * inkK;
            ctx.fillRect(Rr - gap * 0.32, b.y0, gap * 0.32, b.y1 - b.y0);
          }
        } else {
          const xr = L + (Rr - L) * pp;
          const jEnd = Math.min(NP - 2, Math.floor(((xr - L) / (Rr - L)) * (NP - 1)));
          const fr = (xr - px[jEnd]) / (px[jEnd + 1] - px[jEnd]);
          ctx.beginPath();
          for (let l = 0; l < 5; l++) {
            const o = (k * 5 + l) * NP;
            ctx.moveTo(px[0], ly[o]);
            for (let j = 1; j <= jEnd; j++) ctx.lineTo(px[j], ly[o + j]);
            ctx.lineTo(xr, ly[o + jEnd] + (ly[o + jEnd + 1] - ly[o + jEnd]) * fr);
          }
          for (const b of bars[k]) {
            if (b.x > xr || b.x === Rr) continue;
            ctx.moveTo(b.x, b.y0);
            ctx.lineTo(b.x, b.y1);
          }
          inkStroke(ctx, inkW, 0.78 * inkK, null);
          // ペン先（5 つのインクの点と、ペンの柄）
          ctx.fillStyle = INK;
          ctx.globalAlpha = 0.55 * inkK;
          const yT = yc[k] - 2 * gap + wob(k, xr);
          ctx.fillRect(xr + gap * 0.3, yT - gap * 0.7, Math.max(1, gap * 0.12), gap * 5.4);
          ctx.globalAlpha = 0.9 * inkK;
          for (let l = 0; l < 5; l++) {
            ctx.beginPath();
            ctx.arc(xr, yT + l * gap, inkW * 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // ト音記号
        const cp = easeInOut(span(t, t0 + CLEF_AFTER, t0 + CLEF_AFTER + CLEF_DUR));
        if (cp <= 0) continue;
        const a = clefPts[k];
        if (cp >= 1) inkStroke(ctx, clefW, 0.86 * inkK, clefDone[k]);
        else {
          const nEnd = Math.max(1, Math.floor(cp * (clefN - 1)));
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          for (let i = 1; i <= nEnd; i++) ctx.lineTo(a[i * 2], a[i * 2 + 1]);
          inkStroke(ctx, clefW, 0.86 * inkK, null);
        }
        if (cp >= 1) {
          const dx = a[(clefN - 1) * 2];
          const dy = a[(clefN - 1) * 2 + 1];
          ctx.beginPath();
          ctx.arc(dx, dy, gap * 0.3 + 1.5, 0, Math.PI * 2);
          ctx.fillStyle = env.paper;
          ctx.globalAlpha = HALO * inkK;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(dx, dy, gap * 0.3, 0, Math.PI * 2);
          ctx.fillStyle = INK;
          ctx.globalAlpha = 0.86 * inkK;
          ctx.fill();
        }
      }

      // 4) 音符（鳴る時刻に、ぽんと置かれる）
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        const tau = t - m.t;
        if (tau < 0) continue;
        const a = Math.min(1, tau / 60) * inkK;
        const sc = tau < 220 ? 1 + 0.55 * (1 - easeOut(tau / 220, 3)) : 1;
        // 加線（ドの音）
        if (m.p === 0) {
          ctx.beginPath();
          const yl = yc[m.k] + 3 * gap + wob(m.k, m.x);
          ctx.moveTo(m.x - rx * 1.55, yl);
          ctx.lineTo(m.x + rx * 1.55, yl);
          inkStroke(ctx, inkW, a, null);
        }
        // 棒
        const partner = m.pair >= 0 ? marks[m.pair] : null;
        const beamed = partner !== null && t >= Math.max(m.t, partner.t);
        const y0 = m.y + (m.up ? -ry * 0.3 : ry * 0.3);
        const sy = Math.min(y0, m.tip);
        const sh = Math.abs(m.tip - y0) + (beamed ? beamT * 0.5 : 0);
        ctx.fillStyle = env.paper;
        ctx.globalAlpha = HALO * a;
        ctx.fillRect(m.sx - stemW / 2 - 1, sy - 1, stemW + 2, sh + 2);
        ctx.fillStyle = m.dark;
        ctx.globalAlpha = a;
        ctx.fillRect(m.sx - stemW / 2, sy, stemW, sh);
        // 旗（相手がまだ鳴っていない 8 分音符）・連桁（2 つそろったら）
        if (partner && !beamed && m.first) {
          const sg = m.up ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(m.sx, m.tip);
          ctx.bezierCurveTo(m.sx + gap * 0.1, m.tip + sg * gap * 0.9, m.sx + gap * 1.2, m.tip + sg * gap * 1.2, m.sx + gap * 0.85, m.tip + sg * gap * 2.6);
          ctx.bezierCurveTo(m.sx + gap * 1.0, m.tip + sg * gap * 1.6, m.sx + gap * 0.3, m.tip + sg * gap * 1.3, m.sx, m.tip + sg * gap * 1.15);
          ctx.closePath();
          haloFill(ctx, m.dark, a);
        }
        if (beamed && m.first && partner) {
          const sg = m.up ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(m.sx - stemW / 2, m.tip);
          ctx.lineTo(partner.sx + stemW / 2, partner.tip);
          ctx.lineTo(partner.sx + stemW / 2, partner.tip + sg * beamT);
          ctx.lineTo(m.sx - stemW / 2, m.tip + sg * beamT);
          ctx.closePath();
          haloFill(ctx, beamFill[i], Math.min(1, (t - partner.t) / 60) * inkK);
        }
        head(ctx, m, sc, a);
      }
      ctx.globalAlpha = 1;
    },
  };
};
