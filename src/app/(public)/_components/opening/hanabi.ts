/*
 * おまけの演出「はなび」：白紙が、上から夕方の色になり、夜空になる（紙のざらつきは残る）。星がまたたき、下から花火が上がって、
 * バンダナの 8 色の花火が、ドレミファソラシドの順にひらく。ひらいた花火の光で、まわりの紙がとけて、下のホームが見えてくる。
 * 最後は真ん中で大きな 8 色の花火がひらいて、のこりの紙をすっかり消す。
 * 2026-12-01 ユーザー「9 周目も足す」→ おまけの演出（v0.39.0）。ひとこと「白紙の夜空に、8 色の花火がひらく」
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙
 * - 250〜1500：紙が、上から夕方の色→夜空の色になる（とちゅう、下のほうに夕やけ）。星がまたたきはじめる
 * - 900〜：花火の玉が 1 つずつ上がる（ひゅう、と風の音。火の粉がこぼれる）。1700〜4500 に、8 色の花火が 400 ミリ秒ごとにひらく
 *   （赤＝ド … ピンク＝高いド。ひらくと、低い「ぽん」と、その色の高さの鐘）。形は、菊・牡丹・柳・輪・2 重の輪・♪。
 *   ひらいた所のまわりの紙は、白く光るふちと花火の色にふちどられて、でこぼこの丸にとける
 * - 4400〜：大きな花火と、左右の小さな花火が上がる。5200：真ん中で大きな 8 色の花火がひらく（ドミソドの鐘）。
 *   真ん中からの穴が広がって（ふちに 8 色の光の輪）、6400 までに紙がすっかり消える
 * - 〜7200：大きな花火の火の粉が、きらきらしながら落ちて消える（7300 で終わり）
 *
 * 作り：
 * - 夕方のとちゅうは画面に直接ぬる（紙の色→夕やけ→上から夜の色）。夜空（夜の色＋紙のざらつき）は、はじめに 1 回だけ描いておいて、
 *   夜になるころから、それを置くだけにする（毎こま、ざらつきを重ねぬりしない）。その上に星・花火の光
 * - 穴は、ふちが少しでこぼこの形（はじめに作る）を、花火の色の光と白いふちを足してから、destination-out でけずる。
 *   最後の大きな穴は、丸いグラデーションでけずる（CLEAR に画面のすみまで届く）
 * - 花火の玉の動きは式で決める（空気でおそくなる・重さで落ちる。同じ時刻なら同じ絵）。1 つの花火の線は、まとめて描く
 * - ひらく場所は、画面の上の 6 割に、前の花火からなるべくはなして決める（スマホのたて長でも、パソコンのよこ長でも）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, grainOver, hash, mixHex, rgba, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const DUSK: [number, number] = [250, 1500]; // 紙が夜空になる
const BURST0 = 1700; // はじめの花火がひらく
const GAP = 400; // 8 色の花火がひらく間
const FIN = 5200; // 大きな花火がひらく
const SIDE: [number, number] = [170, 330]; // 大きな花火のあと、左右の小さな花火がひらくまで
const CLEAR = 6400; // ここまでに、紙（夜空）がすっかり消える
const HOLE_LAG = 220; // ひらいてから、まわりの紙がとけはじめるまで
const HOLE_GROW = 1.7; // 穴が広がりきるまで（秒）
const SOFT = 0.22; // 穴のふちの、やわらかい所の幅（穴の半径に対する割合）
const EDGE_N = 256; // 穴のふちを、向きで何こに分けるか
const TAU = Math.PI * 2;

// 夜空の色（上・まん中・下）と、とちゅうの夕やけ・金・星
const NIGHT = ["#0e1432", "#1b2350", "#3a3568"];
const SUNSET = "#f2a07e";
const GOLD = "#ffd98a";
const STAR = "#fff6dc";

type Kind = "kiku" | "botan" | "yanagi" | "wa" | "onpu";
// 8 色の花火の形（色の順＝ドレミファソラシド）：菊・牡丹・柳・輪・菊（きらきら）・牡丹・2 重の輪・♪
const KINDS: Kind[] = ["kiku", "botan", "yanagi", "wa", "kiku", "botan", "wa", "onpu"];
// 形ごとの動き：空気でおそくなる強さ（1/秒）・重さ（大きさの何倍の px/秒²）・玉が消えるまで（秒）・尾の長さ（秒）・尾を何段で描くか・きらきら
const MOVE: Record<Kind, { drag: number; grav: number; life: number; trail: number; seg: number; tw: boolean }> = {
  kiku: { drag: 2.6, grav: 0.5, life: 1.55, trail: 0.16, seg: 3, tw: false },
  botan: { drag: 3, grav: 0.35, life: 1.35, trail: 0.05, seg: 1, tw: true },
  yanagi: { drag: 1.5, grav: 0.95, life: 2.3, trail: 0.5, seg: 4, tw: false },
  wa: { drag: 2.8, grav: 0.3, life: 1.5, trail: 0.1, seg: 2, tw: false },
  onpu: { drag: 3.4, grav: 0.16, life: 1.85, trail: 0.04, seg: 1, tw: true },
};

type Burst = {
  /** ひらく場所（px）と時刻 */
  x: number;
  y: number;
  t: number;
  /** 玉が上がりはじめる時刻（-1：玉は描かない） */
  t0: number;
  /** 玉が上がりはじめる所（画面の下）と、上がるときのゆれ（px） */
  x0: number;
  wob: number;
  rad: number;
  kind: Kind;
  /** 色：0〜7 はバンダナの色、8 は向きで 8 色、9 は金 */
  col: number;
  life: number;
  trail: number;
  seg: number;
  drag: number;
  grav: number;
  tw: boolean;
  n: number;
  /** 玉のはじめの速さ（px/秒） */
  vx: Float32Array;
  vy: Float32Array;
  /** 玉ごとの色（8 色の花火だけ） */
  pc: Uint8Array | null;
  /** まわりの紙をとかす大きさ（px。0：とかさない）と、穴の形の番号 */
  hole: number;
  ev: number;
  id: number;
};

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** 穴の形（白。ふちが少しでこぼこの丸。ふちの内側 SOFT の所は、だんだんうすく）。整数の回数の波を重ねる */
function makeHole(B: number, seed: number) {
  const r = rng(seed);
  const waves = [3, 5, 7, 11, 17].map((f, k) => ({ f, a: [1, 0.7, 0.5, 0.32, 0.2][k], p: r() * TAU }));
  const e = new Float32Array(EDGE_N);
  let mn = Infinity;
  let mx = -Infinity;
  for (let i = 0; i < EDGE_N; i++) {
    let s = 0;
    for (const w of waves) s += w.a * Math.sin(w.f * (i / EDGE_N) * TAU + w.p);
    e[i] = s;
    mn = Math.min(mn, s);
    mx = Math.max(mx, s);
  }
  for (let i = 0; i < EDGE_N; i++) e[i] = 0.8 + ((e[i] - mn) / (mx - mn || 1)) * 0.17;
  const c = canvas(B, B);
  const x = c.getContext("2d");
  if (!x) return c;
  const img = x.createImageData(B, B);
  const d = img.data;
  const h = B / 2;
  for (let j = 0; j < B; j++)
    for (let i = 0; i < B; i++) {
      const dx = (i + 0.5 - h) / h;
      const dy = (j + 0.5 - h) / h;
      const rho = Math.hypot(dx, dy);
      if (rho >= 1) continue;
      const ax = (Math.atan2(dy, dx) / TAU + 1) * EDGE_N;
      const ai = Math.floor(ax);
      const ed = e[ai % EDGE_N] * (1 - (ax - ai)) + e[(ai + 1) % EDGE_N] * (ax - ai);
      const a = 1 - smooth((rho - ed + SOFT) / SOFT);
      if (a <= 0) continue;
      const k = (j * B + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255;
      d[k + 3] = 255 * a;
    }
  x.putImageData(img, 0, 0);
  return c;
}

/** 白い形に色をつけたもの（穴のふちを、花火の色にする） */
function tinted(src: HTMLCanvasElement, color: string) {
  const c = canvas(src.width, src.height);
  const x = c.getContext("2d");
  if (!x) return c;
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

/** 球の上にむらなく並べた向き（少しかたむけて回し、画面に写す。ふちに近いほど玉がこむので、丸い花火に見える） */
function sphere(n: number, sp: number, R: () => number, vx: Float32Array, vy: Float32Array) {
  const ga = Math.PI * (3 - Math.sqrt(5));
  const tilt = R() * Math.PI;
  const rot = R() * TAU;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let j = 0; j < n; j++) {
    const z = 1 - (2 * (j + 0.5)) / n;
    const rr = Math.sqrt(1 - z * z);
    const px = rr * Math.cos(j * ga);
    const py = rr * Math.sin(j * ga) * ct - z * st;
    const s = sp * (0.92 + 0.16 * R());
    vx[j] = (px * cr - py * sr) * s;
    vy[j] = (px * sr + py * cr) * s;
  }
}

/** 輪（ななめにかたむけた輪。2 重のときは、かたむきを変えた小さな輪をもう 1 つ） */
function ring(n: number, sp: number, R: () => number, vx: Float32Array, vy: Float32Array, double: boolean) {
  const n1 = double ? Math.ceil(n * 0.58) : n;
  const parts: [number, number, number][] = [[0, n1, 1]];
  if (double) parts.push([n1, n, 0.6]);
  for (const [a, b, k] of parts) {
    const tilt = 0.85 + 0.5 * R();
    const rot = R() * Math.PI;
    const ct = Math.cos(tilt);
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const ph0 = R() * TAU;
    for (let j = a; j < b; j++) {
      const ph = ph0 + ((j - a) / (b - a)) * TAU;
      const px = Math.cos(ph);
      const py = Math.sin(ph) * ct;
      const s = sp * k * (0.97 + 0.06 * R());
      vx[j] = (px * cr - py * sr) * s;
      vy[j] = (px * sr + py * cr) * s;
    }
  }
}

/** ♪ の形（玉・ぼう・はた）のふちに、n この点をならべる（たて 1.2・よこ 0.9 ぐらい。真ん中が 0,0）。点は [x0, y0, x1, y1, …] */
function notePoints(n: number) {
  const lines: number[][] = [];
  // 玉（右上がりにかたむいた、だ円）
  const head: number[] = [];
  const c = Math.cos(-0.45);
  const s = Math.sin(-0.45);
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * TAU;
    const ex = 0.27 * Math.cos(a);
    const ey = 0.185 * Math.sin(a);
    head.push(-0.2 + ex * c - ey * s, 0.42 + ex * s + ey * c);
  }
  lines.push(head);
  // ぼう
  lines.push([0.05, 0.36, 0.05, -0.62]);
  // はた（ぼうの上から、右下へまがる）
  const flag: number[] = [];
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const v = 1 - u;
    flag.push(v * v * v * 0.05 + 3 * v * v * u * 0.1 + 3 * v * u * u * 0.46 + u * u * u * 0.36, v * v * v * -0.62 + 3 * v * v * u * -0.4 + 3 * v * u * u * -0.38 + u * u * u * -0.04);
  }
  lines.push(flag);
  // 線の長さにそって、同じ間で
  const segs: number[] = [];
  let total = 0;
  for (const l of lines)
    for (let i = 2; i < l.length; i += 2) {
      const len = Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]);
      segs.push(l[i - 2], l[i - 1], l[i], l[i + 1], len);
      total += len;
    }
  const out = new Float32Array(n * 2);
  let acc = 0;
  let si = 0;
  for (let j = 0; j < n; j++) {
    const want = ((j + 0.5) / n) * total;
    while (si < segs.length - 5 && acc + segs[si + 4] < want) {
      acc += segs[si + 4];
      si += 5;
    }
    const f = clamp01((want - acc) / (segs[si + 4] || 1));
    out[j * 2] = segs[si] + (segs[si + 2] - segs[si]) * f;
    out[j * 2 + 1] = segs[si + 1] + (segs[si + 3] - segs[si + 1]) * f;
  }
  return out;
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const R = rng((env.seed + 11) * 4099 + 337);
  const u = Math.max(0.75, S / 520); // 線の太さのもと（px）
  const NV = mini ? 1 : 2; // 穴の形の数
  const many = mini ? 0 : clamp01((S - 360) / 480); // 大きな画面ほど、玉を多く

  // ── 1. 花火 ──
  const bursts: Burst[] = [];
  const add = (x: number, y: number, t: number, kind: Kind, col: number, rad: number, n: number, opt: { rocket?: boolean; hole?: number; life?: number; double?: boolean; tw?: boolean } = {}) => {
    const mv = MOVE[kind];
    const vx = new Float32Array(n);
    const vy = new Float32Array(n);
    const sp = rad * mv.drag; // 止まるまでに、ちょうど rad 進む速さ
    if (kind === "wa") ring(n, sp, R, vx, vy, !!opt.double);
    else if (kind === "onpu") {
      const pts = notePoints(n);
      for (let j = 0; j < n; j++) {
        vx[j] = pts[j * 2] * sp;
        vy[j] = pts[j * 2 + 1] * sp;
      }
    } else sphere(n, kind === "yanagi" ? sp * 0.85 : sp, R, vx, vy);
    let pc: Uint8Array | null = null;
    if (col === 8) {
      // 8 色の花火：向きで色を分ける（ぐるりと虹のように）
      pc = new Uint8Array(n);
      const r0 = R();
      for (let j = 0; j < n; j++) pc[j] = Math.floor((((Math.atan2(vy[j], vx[j]) / TAU + 1 + r0) % 1) * 8)) % 8;
    }
    const rise = 560 + 360 * clamp01((H - y) / H);
    bursts.push({
      x,
      y,
      t,
      t0: opt.rocket ? t - rise : -1,
      x0: x + (R() - 0.5) * S * 0.12,
      wob: S * (0.004 + 0.006 * R()),
      rad,
      kind,
      col,
      life: opt.life ?? mv.life,
      trail: mv.trail,
      seg: mv.seg,
      drag: mv.drag,
      grav: rad * mv.grav,
      tw: opt.tw ?? mv.tw,
      n,
      vx,
      vy,
      pc,
      hole: opt.hole ?? 0,
      ev: bursts.length % NV,
      id: bursts.length + 1,
    });
  };

  // 8 色の花火のひらく場所：画面の上の 6 割に、前の花火（とくに、すぐ前の 2 つ）からなるべくはなして
  const rad0 = S * (mini ? 0.3 : 0.28);
  const xa = Math.min(W / 2, Math.max(W * 0.16, rad0 * 0.7));
  const xb = W - xa;
  const ya = Math.max(H * 0.1, rad0 * 0.75);
  const yb = Math.max(ya + 1, H * 0.6);
  const PX: number[] = [];
  const PY: number[] = [];
  for (let i = 0; i < 8; i++) {
    let bx = (xa + xb) / 2;
    let by = (ya + yb) / 2;
    let bd = -1;
    for (let c = 0; c < 16; c++) {
      const cx = xa + R() * (xb - xa);
      const cy = ya + R() * (yb - ya);
      let d = Infinity;
      for (let o = 0; o < i; o++) d = Math.min(d, Math.hypot(cx - PX[o], cy - PY[o]) * (o >= i - 2 ? 1 : 1.7));
      if (d > bd) {
        bd = d;
        bx = cx;
        by = cy;
      }
    }
    PX.push(bx);
    PY.push(by);
  }
  const NUM: Record<Kind, number> = mini
    ? { kiku: 22, botan: 20, yanagi: 16, wa: 20, onpu: 30 }
    : {
        kiku: Math.round(46 + 22 * many),
        botan: Math.round(40 + 16 * many),
        yanagi: Math.round(32 + 12 * many),
        wa: Math.round(36 + 12 * many),
        onpu: Math.round(46 + 10 * many),
      };
  for (let i = 0; i < 8; i++) {
    const kind = KINDS[i];
    const rad = rad0 * (0.92 + 0.16 * R()) * (kind === "onpu" ? 1.12 : kind === "yanagi" ? 1.05 : 1);
    add(PX[i], PY[i], BURST0 + i * GAP, kind, i, rad, NUM[kind], { rocket: true, hole: rad * 0.64, double: i === 6, tw: i === 4 ? true : undefined });
  }
  // 大きな花火（8 色の菊と、真ん中の金の牡丹）と、左右の小さな花火
  const FX = W * 0.5;
  const FY = H * (H > W ? 0.4 : 0.42);
  const radF = S * (mini ? 0.44 : 0.42);
  add(FX, FY, FIN, "kiku", 8, radF, mini ? 40 : Math.round(96 + 30 * many), { rocket: true, life: 2, tw: true });
  add(FX, FY, FIN + 40, "botan", 9, radF * 0.5, mini ? 14 : 40, { life: 1.5 });
  add(W * 0.2, H * (H > W ? 0.62 : 0.6), FIN + SIDE[0], "botan", 7, S * 0.17, mini ? 14 : 34, { rocket: true });
  add(W * 0.8, H * (H > W ? 0.56 : 0.55), FIN + SIDE[1], "botan", 4, S * 0.17, mini ? 14 : 34, { rocket: true });
  // 最後の穴が、画面のいちばん遠いすみまで届く大きさ
  const FR = Math.max(Math.hypot(FX, FY), Math.hypot(W - FX, FY), Math.hypot(FX, H - FY), Math.hypot(W - FX, H - FY)) + 2;

  // ── 2. 星 ──
  const NS = mini ? 14 : Math.round(28 + 40 * Math.min(1, (W * H) / 1.1e6));
  const SX = new Float64Array(NS);
  const SY = new Float64Array(NS);
  const SZ = new Float64Array(NS); // 大きさ（px）
  const SA = new Float64Array(NS); // 明るさ
  const SW = new Float64Array(NS); // またたく速さ（rad/秒）
  const SP = new Float64Array(NS);
  const SBIG = new Uint8Array(NS); // 十字に光る星
  for (let i = 0; i < NS; i++) {
    SX[i] = R() * W;
    SY[i] = H * 0.88 * R() ** 1.3;
    SZ[i] = u * (0.7 + 0.9 * R());
    SA[i] = 0.5 + 0.5 * R();
    SW[i] = 1.5 + 3 * R();
    SP[i] = R() * TAU;
    SBIG[i] = R() < 0.12 ? 1 : 0;
  }

  // ── 3. 色と、絵の部品（穴の形と、色をつけたふち）──
  const CORE = [...env.dyes.map((c) => mixHex(c, "#ffffff", 0.35)), "#ffffff", "#ffe6a8"];
  const GLOW = [...env.dyes, "#ffffff", "#ffc85a"];
  const HEAD = [...env.dyes.map((c) => mixHex(c, "#ffffff", 0.7)), "#ffffff", "#fff4d6"];
  const WILLOW = env.dyes.map((c) => mixHex(c, "#ffe7b0", 0.5));
  const FLASH = [...env.dyes, "#ffffff", GOLD];
  const HB = mini ? 64 : 128;
  const HOLE = Array.from({ length: NV }, (_, v) => makeHole(HB, env.seed * 41 + 13 + v * 577));
  const RIM = HOLE.map((h) => env.dyes.map((c) => tinted(h, c)));
  const HR = new Float64Array(bursts.length); // このこまの穴の半径（px）
  // 夜空の絵（夜の色と紙のざらつき）。はじめに 1 回だけ、画面の大きさ（CSS の px。大きな画面では 120 万画素まで）で描いておく
  // （毎こま、画面いっぱいにざらつきを重ねぬりすると重い。カードの見本は小さいので、ざらつきなしで毎こま描く）
  const sq = Math.min(1, Math.sqrt(1.2e6 / (W * H)));
  const SKY = mini ? null : canvas(W * sq, H * sq);
  const sctx = SKY?.getContext("2d");
  if (sctx) {
    sctx.setTransform(sq, 0, 0, sq, 0, 0);
    const g = sctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, NIGHT[0]);
    g.addColorStop(0.55, NIGHT[1]);
    g.addColorStop(1, NIGHT[2]);
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, W + 1, H + 1);
    grainOver(sctx, W + 1, H + 1, 0.9);
  }

  // ── 4. 音（上がるときの風の音、ひらくと低い「ぽん」と色の高さの鐘。最後はドミソド）──
  const notes: Note[] = [];
  for (const b of bursts) if (b.t0 >= 0) notes.push({ t: Math.round(b.t0), kind: "swish", v: b.col === 8 ? 0.3 : 0.18 });
  for (let i = 0; i < 8; i++) {
    const tb = BURST0 + i * GAP;
    notes.push({ t: tb, n: SCALE[i] - 24, kind: "pop", v: 0.5 }, { t: tb + 30, n: SCALE[i], kind: "bell", v: 0.3 });
  }
  notes.push({ t: FIN, n: -24, kind: "pop", v: 0.65 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: FIN + 40 + i * 110, n, kind: "bell", v: 0.3 }));
  notes.push({ t: FIN + SIDE[0], n: SCALE[7] - 12, kind: "pop", v: 0.35 }, { t: FIN + SIDE[0] + 25, n: SCALE[7] + 12, kind: "box", v: 0.2 });
  notes.push({ t: FIN + SIDE[1], n: SCALE[4] - 12, kind: "pop", v: 0.35 }, { t: FIN + SIDE[1] + 25, n: SCALE[4] + 12, kind: "box", v: 0.2 });
  // 火の粉がきらきら落ちるころ（高い音を、ぽつぽつ）
  [19, 24, 16].forEach((n, i) => notes.push({ t: FIN + 950 + i * 260, n, kind: "box", v: 0.13 }));

  /** 玉 b の、上がりはじめてから p（0〜1）の所（RK = [x, y]） */
  const RK = new Float64Array(2);
  const rocketAt = (b: Burst, p: number) => {
    RK[0] = b.x0 + (b.x - b.x0) * easeOut(p, 1.4) + b.wob * Math.sin(p * 13 + b.id) * (1 - p);
    RK[1] = H + 6 + (b.y - H - 6) * easeOut(p, 2.2);
  };

  /** 上がっていく玉（金の尾と、こぼれる火の粉） */
  const drawRocket = (ctx: CanvasRenderingContext2D, b: Burst, t: number) => {
    const dur = b.t - b.t0;
    const p = (t - b.t0) / dur;
    const fade = 1 - smooth((p - 0.88) / 0.12);
    ctx.fillStyle = GOLD;
    for (let s = 0; s < 8; s++) {
      const ps = (s + 0.5) / 8;
      if (ps > p) break;
      const age = ((p - ps) * dur) / 1000;
      if (age > 0.45) continue;
      rocketAt(b, ps);
      ctx.globalAlpha = (1 - age / 0.45) * 0.8;
      const sx = RK[0] + Math.sin(s * 2.3 + b.id) * S * 0.04 * age;
      const sy = RK[1] + 160 * age * age + S * 0.02 * age;
      ctx.fillRect(sx - 0.7 * u, sy - 0.7 * u, 1.4 * u, 1.4 * u);
    }
    ctx.beginPath();
    for (let s = 0; s <= 6; s++) {
      rocketAt(b, Math.max(0, p - s * 0.035));
      if (s === 0) ctx.moveTo(RK[0], RK[1]);
      else ctx.lineTo(RK[0], RK[1]);
    }
    ctx.globalAlpha = 0.5 * fade;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.5 * u;
    ctx.stroke();
    rocketAt(b, p);
    ctx.globalAlpha = 0.3 * fade;
    ctx.beginPath();
    ctx.arc(RK[0], RK[1], 4.5 * u, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = fade;
    ctx.fillStyle = "#fff8e8";
    ctx.beginPath();
    ctx.arc(RK[0], RK[1], 1.7 * u, 0, TAU);
    ctx.fill();
  };

  /** ひらいた花火（尾は古い所ほどうすく、新しい所は光がにじむ。玉の頭は、ひらいた直後は白く、終わりごろはきらきら） */
  const EK = new Float64Array(6);
  const GY = new Float64Array(6);
  const drawBurst = (ctx: CanvasRenderingContext2D, b: Burst, t: number) => {
    const tau = (t - b.t) / 1000;
    if (tau < 0 || tau >= b.life) return;
    const p = tau / b.life;
    const fade = p < 0.5 ? 1 : 1 - smooth((p - 0.5) / 0.5);
    const hot = 1 - smooth(tau / 0.25);
    const k = b.drag;
    const seg = b.seg;
    for (let s = 0; s <= seg; s++) {
      const ts = Math.max(0, tau - b.trail * (1 - s / seg));
      const ek = (1 - Math.exp(-k * ts)) / k;
      EK[s] = ek;
      GY[s] = (b.grav / k) * (ts - ek);
    }
    const sparkle = b.tw && p > 0.4;
    const tick = Math.floor(t / 70);
    const dots = b.trail < 0.08; // 点の花火（牡丹・♪）は、頭を大きく
    const hr = (1.3 + 1.1 * hot) * u * (dots ? 1.35 : 1);
    ctx.lineCap = "round";
    for (let g = 0; g < (b.pc ? 8 : 1); g++) {
      const ci = b.pc ? g : b.col;
      for (let s = 1; s <= seg; s++) {
        ctx.beginPath();
        for (let j = 0; j < b.n; j++) {
          if (b.pc && b.pc[j] !== g) continue;
          ctx.moveTo(b.x + b.vx[j] * EK[s - 1], b.y + b.vy[j] * EK[s - 1] + GY[s - 1]);
          ctx.lineTo(b.x + b.vx[j] * EK[s], b.y + b.vy[j] * EK[s] + GY[s]);
        }
        const w = s / seg;
        if (s >= seg - 1) {
          ctx.globalCompositeOperation = "screen";
          ctx.globalAlpha = fade * 0.32 * w;
          ctx.strokeStyle = GLOW[ci];
          ctx.lineWidth = 4.2 * u;
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.globalAlpha = fade * (0.3 + 0.7 * w);
        ctx.strokeStyle = b.kind === "yanagi" ? WILLOW[ci] : CORE[ci];
        ctx.lineWidth = (b.kind === "yanagi" ? 1.2 : 1.6) * u;
        ctx.stroke();
      }
      const head = new Path2D();
      const halo = new Path2D();
      for (let j = 0; j < b.n; j++) {
        if (b.pc && b.pc[j] !== g) continue;
        if (sparkle && hash(j * 31 + b.id * 977, tick) > 0.55) continue;
        const x = b.x + b.vx[j] * EK[seg];
        const y = b.y + b.vy[j] * EK[seg] + GY[seg];
        head.moveTo(x + hr, y);
        head.arc(x, y, hr, 0, TAU);
        if (dots) {
          halo.moveTo(x + hr * 2.6, y);
          halo.arc(x, y, hr * 2.6, 0, TAU);
        }
      }
      if (dots) {
        ctx.globalCompositeOperation = "screen";
        ctx.globalAlpha = fade * 0.35;
        ctx.fillStyle = GLOW[ci];
        ctx.fill(halo);
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.globalAlpha = fade;
      ctx.fillStyle = hot > 0.3 ? "#ffffff" : HEAD[ci];
      ctx.fill(head);
    }
    ctx.globalAlpha = 1;
  };

  return {
    end: END,
    // カードの見本：花火が 3 つひらいて、まわりの紙がとけはじめたころ
    preview: 2750,
    notes,
    // 終わったら、穴の形・夜空の絵のメモリを返す
    dispose() {
      for (const c of [...HOLE, ...RIM.flat(), ...(SKY ? [SKY] : [])]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;

      // ── 夜空（紙）。CLEAR のあとは、もう残っていない ──
      if (t < CLEAR) {
        const d = span(t, DUSK[0], DUSK[1]);
        // 夕方のとちゅうは毎こま描き、夜空になるころから、はじめに描いておいた夜空（ざらつきつき）に、ふわっと切りかえる
        const baked = SKY ? smooth(span(t, DUSK[1] - 350, DUSK[1])) : 0;
        if (baked < 1) {
          if (d < 1) {
            ctx.fillStyle = env.paper;
            ctx.fillRect(0, 0, W, H);
            // 夕やけ（とちゅうだけ、下のほうに）
            const sun = 0.5 * Math.sin(Math.PI * d);
            if (sun > 0.01) {
              const g = ctx.createLinearGradient(0, H * 0.3, 0, H);
              g.addColorStop(0, rgba(SUNSET, 0));
              g.addColorStop(1, rgba(SUNSET, sun));
              ctx.fillStyle = g;
              ctx.fillRect(0, 0, W, H);
            }
          }
          if (d > 0) {
            // 夜の色は、上からおりてくる
            const al = (y: number) => smooth(d * 1.45 - y * 0.45);
            const g = ctx.createLinearGradient(0, 0, 0, H);
            g.addColorStop(0, rgba(NIGHT[0], al(0)));
            g.addColorStop(0.55, rgba(NIGHT[1], al(0.55)));
            g.addColorStop(1, rgba(NIGHT[2], al(1)));
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
          }
        }
        if (SKY && baked > 0) {
          ctx.globalAlpha = baked;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "medium";
          ctx.drawImage(SKY, 0, 0, SKY.width / sq, SKY.height / sq);
          ctx.globalAlpha = 1;
        }

        // 星
        const sa = smooth((d - 0.45) / 0.55);
        if (sa > 0) {
          const ts = t / 1000;
          ctx.fillStyle = STAR;
          for (let i = 0; i < NS; i++) {
            ctx.globalAlpha = sa * SA[i] * (0.55 + 0.45 * Math.sin(SW[i] * ts + SP[i]));
            const r = SZ[i];
            ctx.fillRect(SX[i] - r / 2, SY[i] - r / 2, r, r);
            if (SBIG[i]) {
              ctx.fillRect(SX[i] - r * 2, SY[i] - r * 0.2, r * 4, r * 0.4);
              ctx.fillRect(SX[i] - r * 0.2, SY[i] - r * 2, r * 0.4, r * 4);
            }
          }
          ctx.globalAlpha = 1;
        }

        // ひらいた花火の光が、夜空をてらす
        ctx.globalCompositeOperation = "screen";
        for (const b of bursts) {
          const tau = (t - b.t) / 1000;
          if (tau < 0 || tau > 0.45 || b.col === 9) continue;
          const a = Math.exp(-tau / 0.16) * (b.col === 8 ? 0.6 : 0.42);
          const r = b.rad * (1.1 + 0.35 * easeOut(tau / 0.45, 2));
          const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
          g.addColorStop(0, rgba(FLASH[b.col], a));
          g.addColorStop(0.4, rgba(FLASH[b.col], a * 0.4));
          g.addColorStop(1, rgba(FLASH[b.col], 0));
          ctx.fillStyle = g;
          ctx.fillRect(b.x - r, b.y - r, 2 * r, 2 * r);
        }
        ctx.globalCompositeOperation = "source-over";

        // 花火のまわりの紙：花火の色の光と、白く光るふちでふちどって、とかす（光を足してから、まとめてけずる）
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < bursts.length; i++) {
          const b = bursts[i];
          const tau = (t - b.t - HOLE_LAG) / 1000;
          HR[i] = b.hole && tau > 0 ? b.hole * easeOut(tau / HOLE_GROW, 2.2) : 0;
          if (HR[i] <= 0) continue;
          const r1 = HR[i] * 1.24 + 2;
          ctx.globalAlpha = 0.3 + 0.4 * Math.exp(-tau / 0.8);
          ctx.drawImage(RIM[b.ev][b.col], b.x - r1, b.y - r1, 2 * r1, 2 * r1);
          const ea = Math.exp(-tau / 0.3);
          if (ea > 0.03) {
            const r2 = HR[i] * 1.07 + 1;
            ctx.globalAlpha = 0.6 * ea;
            ctx.drawImage(HOLE[b.ev], b.x - r2, b.y - r2, 2 * r2, 2 * r2);
          }
        }
        // 最後の穴：真ん中から広がる。ふちに 8 色の光の輪
        const fp = span(t, FIN + 100, CLEAR);
        const fr = FR * easeInOut(fp);
        const fso = S * 0.1 + fr * 0.1;
        if (fp > 0) {
          const rot = t / 1600;
          ctx.globalAlpha = 0.55 * (1 - fp) ** 0.7;
          ctx.lineWidth = fso * 0.22;
          for (let i = 0; i < 8; i++) {
            ctx.strokeStyle = env.dyes[i];
            ctx.beginPath();
            ctx.arc(FX, FY, fr + fso * 1.1, rot + (i * TAU) / 8, rot + ((i + 1) * TAU) / 8);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "destination-out";
        for (let i = 0; i < bursts.length; i++) {
          if (HR[i] <= 0) continue;
          const b = bursts[i];
          ctx.drawImage(HOLE[b.ev], b.x - HR[i], b.y - HR[i], 2 * HR[i], 2 * HR[i]);
        }
        if (fp > 0) {
          // 丸の外は、けずらない（ぬる所を、丸をかこむ四角だけにする）
          const rr = fr + fso;
          const g = ctx.createRadialGradient(FX, FY, 0, FX, FY, rr);
          g.addColorStop(0, "#000");
          g.addColorStop(fr / rr, "#000");
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          const x0 = Math.max(0, FX - rr);
          const y0 = Math.max(0, FY - rr);
          ctx.fillRect(x0, y0, Math.min(W, FX + rr) - x0, Math.min(H, FY + rr) - y0);
        }
        ctx.globalCompositeOperation = "source-over";
      }

      // ── 上がっていく玉と、ひらいた花火 ──
      for (const b of bursts) if (b.t0 >= 0 && t >= b.t0 && t < b.t) drawRocket(ctx, b, t);
      for (const b of bursts) drawBurst(ctx, b, t);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    },
  };
};
