/*
 * おまけの演出「ゆき」：白紙に、ゆきがしずかにふってきて、紙の上に少しずつつもる。つもったゆきがとけると、
 * とけた所から白いバンダナの 8 色がじわっとにじみ出て、色の真ん中から紙もとけて、下のホームが見えてくる。
 * 2026-12-01 ユーザー「9 周目も足す」→ おまけの演出（v0.39.0）。ひとこと「白紙に雪がふって、とけると色が出てくる」
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙
 * - 120〜1300：紙が少しだけ、冬の朝のようなうすい青になる。小さなゆきがふりはじめる（おしまいまで、しずかにふりつづける）
 * - 120〜3700：大きなゆきの結晶が、ゆれながら紙へおりてきて、つもる。高い所（手前）ではぼけた丸で、紙に近づくと結晶の形が見え、
 *   紙の上のかげと重なったら着地。近くに 2〜4 こずつつもって、小さなゆきの山になる（山ができはじめると、高いオルゴールの音。近すぎる音は間引く）
 * - 2500〜5300：ゆきの山が 1 つずつとける。とけた所から色がにじみ出て（鐘の音。色＝音の高さで、はじめの 8 つはドレミファソラシド）、
 *   にじみの真ん中から紙がとけて穴になり、下のホームが見えてくる
 * - 5400〜6500：のこりの紙が一度にとける（穴がだんだん速く広がって、色はうすくなりながら外へ。ドミソドの鐘）
 * - 〜7300：小さなゆきだけが、まだ少しふっていて、消える
 *
 * 作り：
 * - ゆきの結晶・ぼけた丸いゆき・かげ・山・にじみ・穴の形は、はじめに小さな絵にして作っておき、毎こまは大きさを変えて置くだけ
 * - 紙は小さめのキャンバスに描いて（うすい青をまぜた紙の色→にじみの色をかけ合わせる→穴をけずる）、画面の大きさに広げる（ふちがやわらかくなる）。
 *   紙のざらつきは重ねない（画面いっぱいの重ねぬりは重い。ゆきが紙の手ざわりの代わり）
 * - 山は、画面をます目に分けて 1 ますに 1 つ。ますの真ん中寄りに置いて、となりの穴が、とける前の山に届かないようにする
 * - 最後に穴が広がる速さは、はじめに「時間までに紙が全部消えるか」を画面の点で確かめて決める（しゃぼん玉と同じ）
 * - ゆきの動きは式で決める（同じ時刻なら同じ絵）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeOut, hexRgb, noise, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const FALL0 = 120; // ゆきがふりはじめる
const TINT: [number, number] = [120, 1300]; // 紙がうすい青になる
const LAND0 = 900; // はじめの山に、はじめのゆきがつもる
const LAND1 = 2400; // さいごの山に、はじめのゆきがつもる
const LAND_GAP: [number, number] = [230, 380]; // 1 つの山に、つぎのゆきがつもるまで
const MELT0 = 2500; // はじめの山が、とけはじめる
const MELT1 = 4500; // さいごの山が、とけはじめる
const MELT = 800; // 山がとけきるまで
const BLOOM_LAG = 100; // とけはじめてから、色がにじみはじめるまで
const HOLE_LAG = 700; // とけはじめてから、紙に穴があきはじめるまで
const FIN = 5400; // のこりの紙が、一度にとけはじめる（山はもう全部とけている）
const CLEAR = 6500; // ここまでに、紙が全部とける
const FADE0 = CLEAR - 300; // 念のため、最後に残りをうすくする
const SNOW_OUT: [number, number] = [END - 900, END - 60]; // 小さなゆきが消える
const SOFT = 0.2; // 穴のふちの、やわらかい所の幅（穴の半径に対する割合）
const BLOOM_K = 1.3; // にじみの大きさ（穴の何倍か。色のふちが、穴の外に見えるように）
const MR = 0.66; // 山の絵の中の、山の半径（絵の半分に対する割合。まわりは、かげの分）
const EDGE_N = 256; // 形のふちを、向きで何こに分けるか
const TAU = Math.PI * 2;
// 山に当たる光（左上の手前から）
const LX = -0.42;
const LY = -0.56;
const LZ = 0.71;

// 山がとける順の色（はじめの 8 つはドレミファソラシド＝赤〜ピンク。あとはまぜて）
const MELT_COL = [0, 1, 2, 3, 4, 5, 6, 7, 4, 2, 6, 0, 5, 3, 7, 1, 2, 5];
// つもる音（SCALE の番号。ドレミソラを高い音で、しずかに）
const LAND_MEL = [4, 2, 0, 2, 4, 5, 4, 2, 7, 5, 4, 2, 0, 2, 4, 0, 7, 4];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** ふちが少しでこぼこの丸：向きごとのふちの位置（半径に対する割合。lo〜hi）。整数の回数の波を重ねる（ぐるりと 1 周でつながる） */
function makeEdge(seed: number, lo: number, hi: number) {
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
  for (let i = 0; i < EDGE_N; i++) e[i] = lo + ((e[i] - mn) / (mx - mn || 1)) * (hi - lo);
  return e;
}

/** 向き（dx, dy）のふちの位置 */
function edgeAt(e: Float32Array, dx: number, dy: number) {
  const x = (Math.atan2(dy, dx) / TAU + 1) * EDGE_N;
  const i = Math.floor(x);
  const f = x - i;
  return e[i % EDGE_N] * (1 - f) + e[(i + 1) % EDGE_N] * f;
}

/** 紙の穴の形（白。destination-out でけずる）。ふちの内側 SOFT の所は、だんだんうすく */
function makeHole(B: number, e: Float32Array) {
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
      const a = 1 - smooth((rho - edgeAt(e, dx, dy) + SOFT) / SOFT);
      if (a <= 0) continue;
      const k = (j * B + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255;
      d[k + 3] = 255 * a;
    }
  x.putImageData(img, 0, 0);
  return c;
}

/**
 * 色のにじみ（8 色。水彩のように、中はうすく、ふちに色がたまる。少しざらざら）。形は 1 回だけ数えて、色ごとに絵にする。
 * 紙の色にかけ合わせて（multiply）使う
 */
function makeBlooms(B: number, e: Float32Array, dyes: readonly [number, number, number][], gs: number) {
  const A = new Float32Array(B * B);
  const RIM = new Float32Array(B * B);
  const h = B / 2;
  for (let j = 0; j < B; j++)
    for (let i = 0; i < B; i++) {
      const dx = (i + 0.5 - h) / h;
      const dy = (j + 0.5 - h) / h;
      const rho = Math.hypot(dx, dy);
      if (rho >= 1) continue;
      const u = rho / edgeAt(e, dx, dy);
      if (u >= 1.03) continue;
      const out = 1 - smooth((u - 0.95) / 0.08);
      const rim = Math.exp(-(((u - 0.88) / 0.07) ** 2));
      const grain = 0.8 + 0.4 * noise(dx * 7 + gs, dy * 7 - gs);
      A[j * B + i] = clamp01((0.36 + 0.5 * rim) * grain) * out;
      RIM[j * B + i] = rim;
    }
  return dyes.map(([r, g, b]) => {
    const c = canvas(B, B);
    const x = c.getContext("2d");
    if (!x) return c;
    const img = x.createImageData(B, B);
    const d = img.data;
    for (let p = 0; p < B * B; p++) {
      const a = A[p];
      if (a <= 0.003) continue;
      const dk = 1 - 0.22 * RIM[p]; // ふちは少しこく
      d[p * 4] = 255 * r * dk;
      d[p * 4 + 1] = 255 * g * dk;
      d[p * 4 + 2] = 255 * b * dk;
      d[p * 4 + 3] = 255 * a;
    }
    x.putImageData(img, 0, 0);
    return c;
  });
}

/** ゆきの山（白くて、左上から光が当たる。右下の紙に、うすい青のかげ）。山の半径は、絵の半分の MR */
function makeMound(B: number, e: Float32Array) {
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
      // かげ：右下にずらした、ぼやけた形
      const sx = dx - 0.08;
      const sy = dy - 0.11;
      const se = edgeAt(e, sx, sy) * MR;
      const sa = 0.3 * (1 - smooth((Math.hypot(sx, sy) - se * 0.78) / (se * 0.4)));
      // 山：ふくらんだ形（ふちはやわらかく）
      const me = edgeAt(e, dx, dy) * MR;
      const rho = Math.hypot(dx, dy);
      const ma = 1 - smooth((rho - me * 0.9) / (me * 0.14));
      const a = ma + sa * (1 - ma);
      if (a <= 0.003) continue;
      let lr = 0;
      let lg = 0;
      let lb = 0;
      if (ma > 0) {
        const px = dx / me;
        const py = dy / me;
        const hz = Math.sqrt(Math.max(0, 1 - px * px - py * py));
        const nx = px * 0.7;
        const ny = py * 0.7;
        const nz = hz + 0.35;
        const lam = clamp01((nx * LX + ny * LY + nz * LZ) / Math.hypot(nx, ny, nz));
        // 光の当たる所は白、かげの所はうすい青
        const s = 0.3 + 0.7 * lam;
        lr = 0.76 + 0.24 * s;
        lg = 0.82 + 0.18 * s;
        lb = 0.92 + 0.08 * s;
      }
      const w = sa * (1 - ma);
      const k = (j * B + i) * 4;
      d[k] = (255 * (lr * ma + 0.42 * w)) / a;
      d[k + 1] = (255 * (lg * ma + 0.52 * w)) / a;
      d[k + 2] = (255 * (lb * ma + 0.7 * w)) / a;
      d[k + 3] = 255 * a;
    }
  x.putImageData(img, 0, 0);
  return c;
}

/** ゆきの結晶（6 本のうでに小さな枝。白い線に、うすい青のふちどり）。v で形を変える。半径 R px */
function makeCrystal(R: number, v: number, seed: number) {
  const B = 2 * Math.ceil(R) + 4;
  const c = canvas(B, B);
  const x = c.getContext("2d");
  if (!x) return c;
  const r = rng(seed);
  const h = B / 2;
  // 枝：うでの付け根からの位置と、長さ（半径に対する割合）
  const br: [number, number][] =
    v === 0
      ? [
          [0.36 + 0.06 * r(), 0.3 + 0.08 * r()],
          [0.64 + 0.06 * r(), 0.2 + 0.06 * r()],
        ]
      : v === 1
        ? [
            [0.3, 0.15],
            [0.52 + 0.05 * r(), 0.26 + 0.06 * r()],
            [0.74, 0.13],
          ]
        : [[0.55 + 0.08 * r(), 0.32 + 0.06 * r()]];
  const p = new Path2D();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU - Math.PI / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    p.moveTo(h, h);
    p.lineTo(h + ca * R * 0.9, h + sa * R * 0.9);
    for (const [at, len] of br) {
      const px = h + ca * R * at;
      const py = h + sa * R * at;
      for (const sg of [-1, 1]) {
        const b = a + (sg * Math.PI) / 3;
        p.moveTo(px, py);
        p.lineTo(px + Math.cos(b) * R * len, py + Math.sin(b) * R * len);
      }
    }
  }
  if (v === 2) {
    // 真ん中に、小さな六角形
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * TAU - Math.PI / 2;
      const px = h + Math.cos(a) * R * 0.22;
      const py = h + Math.sin(a) * R * 0.22;
      if (k === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    }
  }
  x.lineCap = "round";
  x.lineJoin = "round";
  x.strokeStyle = "rgba(86,116,168,0.5)";
  x.lineWidth = Math.max(1.5, R * 0.17);
  x.stroke(p);
  x.strokeStyle = "#ffffff";
  x.lineWidth = Math.max(0.8, R * 0.085);
  x.stroke(p);
  return c;
}

/** まるい光の絵（真ん中から、まわりへうすく）。stops は [位置, rgba の文字] */
function makeDot(R: number, stops: [number, string][]) {
  const B = 2 * Math.ceil(R) + 2;
  const c = canvas(B, B);
  const x = c.getContext("2d");
  if (!x) return c;
  const h = B / 2;
  const g = x.createRadialGradient(h, h, 0, h, h, R);
  for (const [at, col] of stops) g.addColorStop(at, col);
  x.fillStyle = g;
  x.fillRect(0, 0, B, B);
  return c;
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const R = rng((env.seed + 5) * 6151 + 911);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes.map((c) => hexRgb(c));
  const NV = mini ? 1 : 2; // 形（山・にじみ・穴）の数

  // ── 1. ゆきの山（つもる所）：画面をます目に分けて、1 ますに 1 つ（ますの真ん中寄りに）。並んだ順に、つもって・とける ──
  const K = mini ? 7 : Math.round(Math.min(16, Math.max(10, (W * H) / (S * 0.36) ** 2)));
  const gc = Math.max(2, Math.round(Math.sqrt((K * W) / H)));
  const gr = Math.max(2, Math.ceil(K / gc));
  const cw = W / gc;
  const ch = H / gr;
  const cm = Math.min(cw, ch);
  const MX = new Float64Array(K); // 山の真ん中（px）
  const MY = new Float64Array(K);
  const RM = new Float64Array(K); // 山がいちばん大きくなったときの半径（px）
  const NF = new Uint8Array(K); // つもるゆきの数
  const F0 = new Uint16Array(K); // その山につもるゆきの、はじめの番号
  const MT = new Float64Array(K); // とけはじめる時刻
  const COL = new Uint8Array(K); // にじむ色（＝鐘の音の高さ）
  const HR0 = new Float64Array(K); // 穴の大きさ（最後に一度にとける前。px）
  const BLR = new Float64Array(K); // にじみの大きさ（px）
  const VAR = new Uint8Array(K); // 形の番号
  {
    const cells = Array.from({ length: gc * gr }, (_, i) => i);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      const tmp = cells[i];
      cells[i] = cells[j];
      cells[j] = tmp;
    }
    for (let k = 0; k < K; k++) {
      const c = cells[k];
      MX[k] = ((c % gc) + 0.25 + 0.5 * R()) * cw;
      MY[k] = (Math.floor(c / gc) + 0.25 + 0.5 * R()) * ch;
      RM[k] = cm * (0.1 + 0.03 * R());
      NF[k] = mini ? 2 : 2 + (R() < 0.6 ? 1 : 0) + (R() < 0.25 ? 1 : 0);
      HR0[k] = cm * (0.28 + 0.04 * R());
      BLR[k] = cm * (0.56 + 0.1 * R());
      COL[k] = MELT_COL[k % MELT_COL.length];
      VAR[k] = k % NV;
    }
  }

  // ── 2. つもるゆき（山ごとに 2〜4 こ）。手前の高い所からおりてきて、山の上に着地する ──
  let NL = 0;
  for (let k = 0; k < K; k++) {
    F0[k] = NL;
    NL += NF[k];
  }
  const FX = new Float64Array(NL); // 着地する場所（px）
  const FY = new Float64Array(NL);
  const FT = new Float64Array(NL); // 着地する時刻
  const FD = new Float64Array(NL); // いちばん高い所から、紙までおりる長さ（ミリ秒）
  const FS = new Float64Array(NL); // 見えはじめる時刻
  const FDY = new Float64Array(NL); // おりる間に、画面の上で下へ進む長さ（px）
  const FWX = new Float64Array(NL); // 風で、よこへ流れる長さ（px）
  const FSA = new Float64Array(NL); // ゆれ（px・rad/秒・はじめの位置）
  const FSW = new Float64Array(NL);
  const FSP = new Float64Array(NL);
  const FR0 = new Float64Array(NL); // 着地したときの向き
  const FSPIN = new Float64Array(NL); // おりる間に回る角度
  const FSZ = new Float64Array(NL); // 結晶の半径（着地したとき。px）
  const FV = new Uint8Array(NL); // 結晶の形の番号
  for (let k = 0; k < K; k++) {
    const rank = K > 1 ? k / (K - 1) : 0;
    let lt = LAND0 + rank * (LAND1 - LAND0) + (R() - 0.5) * 120;
    for (let j = 0; j < NF[k]; j++) {
      const f = F0[k] + j;
      if (j > 0) lt += LAND_GAP[0] + (LAND_GAP[1] - LAND_GAP[0]) * R();
      FT[f] = lt;
      const a = R() * TAU;
      const d = RM[k] * 0.5 * Math.sqrt(R());
      FX[f] = MX[k] + Math.cos(a) * d;
      FY[f] = MY[k] + Math.sin(a) * d * 0.8;
      FD[f] = 1500 + 800 * R();
      // 始まってすぐ着地するゆきは、とちゅうの高さから見えはじめる（t = 0 は、ただの白紙）
      FS[f] = Math.max(FALL0 + 80 * R(), lt - FD[f]);
      FDY[f] = H * (0.14 + 0.1 * R());
      FWX[f] = S * (0.03 + 0.05 * R()) * (R() < 0.5 ? -1 : 1);
      FSA[f] = S * (0.012 + 0.016 * R());
      FSW[f] = 1.3 + 1.1 * R();
      FSP[f] = R() * TAU;
      FR0[f] = R() * TAU;
      FSPIN[f] = (R() - 0.5) * 3.2;
      FSZ[f] = cm * (0.05 + 0.022 * R()) * (mini ? 1.4 : 1);
      FV[f] = f % 3;
    }
    // さいごのゆきがつもって、少したってからとける（同じ間で。はじめの 8 つの鐘が、ドレミファソラシドと順に鳴るように）
    MT[k] = Math.max(MELT0 + rank * (MELT1 - MELT0), lt + 380);
  }
  let firstBloom = Infinity;
  for (let k = 0; k < K; k++) firstBloom = Math.min(firstBloom, MT[k] + BLOOM_LAG);

  // ── 3. 小さなゆき（遠くで、ずっとふっている。紙にはつもらない）──
  const NA = mini ? 7 : Math.round(Math.min(40, Math.max(18, (W * H) / 26000)));
  const AX = new Float64Array(NA);
  const AY = new Float64Array(NA); // はじめの高さ（0〜1）
  const AV = new Float64Array(NA); // 落ちる速さ（px/秒）
  const AA = new Float64Array(NA); // ゆれ
  const AW = new Float64Array(NA);
  const AP = new Float64Array(NA);
  const AZ = new Float64Array(NA); // 半径（px）
  const AK = new Uint8Array(NA); // 0：ぼけた丸、1〜3：結晶（形の番号＋1）
  const AR = new Float64Array(NA); // 回る速さ（rad/秒）
  const AL = new Float64Array(NA); // こさ
  for (let i = 0; i < NA; i++) {
    const big = R();
    AX[i] = R() * W;
    AY[i] = R();
    AZ[i] = S * (0.004 + 0.009 * big * big) * (mini ? 1.6 : 1);
    AV[i] = H * (0.07 + 0.06 * R()) + AZ[i] * 6;
    AA[i] = S * (0.01 + 0.02 * R());
    AW[i] = 0.8 + 1.2 * R();
    AP[i] = R() * TAU;
    AK[i] = big > 0.65 ? 1 + (i % 3) : 0;
    AR[i] = (R() - 0.5) * 1.2;
    AL[i] = 0.55 + 0.35 * R();
  }
  const AM = S * 0.04 + 4; // 画面の上下の外の余白（ここで、上へもどる）

  // ── 4. 絵の部品（はじめに 1 回だけ作る）──
  const EDGES = Array.from({ length: NV }, (_, v) => makeEdge(env.seed * 37 + 101 + v * 977, 0.8, 0.95));
  let CERT = 1; // 穴の、必ず紙が消えている所の半径（穴の半径に対する割合）
  for (const e of EDGES) for (const v of e) CERT = Math.min(CERT, v - SOFT);
  const SB = mini ? 64 : 128; // にじみ・穴の絵の大きさ
  const HOLES = EDGES.map((e) => makeHole(SB, e));
  const BLOOMS = EDGES.map((e, v) => makeBlooms(SB, e, dyes, v * 17.3 + 3.7));
  let maxRM = 0;
  for (let k = 0; k < K; k++) maxRM = Math.max(maxRM, RM[k]);
  const MB = Math.min(160, Math.max(24, Math.ceil((2 * maxRM * dpr) / MR)));
  const MOUNDS = Array.from({ length: NV }, (_, v) => makeMound(MB, makeEdge(env.seed * 53 + 7 + v * 331, 0.84, 1)));
  let maxSZ = 0;
  for (let f = 0; f < NL; f++) maxSZ = Math.max(maxSZ, FSZ[f]);
  for (let i = 0; i < NA; i++) if (AK[i]) maxSZ = Math.max(maxSZ, AZ[i]);
  const CR = Math.min(64, Math.max(8, Math.ceil(maxSZ * dpr * 2))); // 結晶の絵の半径（px）
  const CRYS = [0, 1, 2].map((v) => makeCrystal(CR, v, env.seed * 13 + 29 + v * 71));
  const CB = CRYS[0].width;
  const DR = 32; // ぼけた丸・かげの絵の半径（px。広げてもきれい）
  const SOFTC = makeDot(DR, [
    [0, "rgba(255,255,255,0.96)"],
    [0.45, "rgba(255,255,255,0.86)"],
    [0.75, "rgba(205,219,240,0.5)"],
    [1, "rgba(205,219,240,0)"],
  ]);
  const SHADE = makeDot(DR, [
    [0, "rgba(58,82,128,0.5)"],
    [0.5, "rgba(58,82,128,0.26)"],
    [1, "rgba(58,82,128,0)"],
  ]);
  const DB = SOFTC.width;

  // 紙を描く小さなキャンバス（18 万画素ぐらい。カードの見本では、こまかく）
  const q = mini ? dpr : Math.min(1, Math.sqrt(180000 / (W * H)));
  const mw = Math.ceil(W * q);
  const mh = Math.ceil(H * q);
  const PC = canvas(mw, mh);
  const pctx = PC.getContext("2d");

  // ── 5. 穴の広がり方：とけた山のまわりで少し開き、FIN から一気に広がる ──
  let GF = 1; // 最後に一気に広がる速さ（倍率）
  const holeR = (k: number, t: number) => {
    const tau = (t - MT[k] - HOLE_LAG) / 1000;
    if (tau <= 0) return 0;
    return HR0[k] * easeOut(tau / 1.6, 2) + (t > FIN ? GF * S * ((t - FIN) / 1000) ** 2 : 0);
  };
  {
    // CLEAR に、画面の点がどれも、どれかの穴の「必ず消える所」に入るように（点と点のあいだも消えるように、少し内側まで）
    const step = S / (mini ? 8 : 14);
    const gx = Math.ceil(W / step) + 1;
    const gy = Math.ceil(H / step) + 1;
    const RT = new Float64Array(K);
    const covered = () => {
      for (let k = 0; k < K; k++) RT[k] = CERT * holeR(k, CLEAR) - 0.75 * step;
      for (let j = 0; j < gy; j++)
        for (let i = 0; i < gx; i++) {
          const px = (i / (gx - 1)) * W;
          const py = (j / (gy - 1)) * H;
          let ok = false;
          for (let k = 0; k < K && !ok; k++) ok = RT[k] > 0 && (px - MX[k]) ** 2 + (py - MY[k]) ** 2 <= RT[k] * RT[k];
          if (!ok) return false;
        }
      return true;
    };
    let lo = 0.01;
    let hi = 30;
    for (let it = 0; it < 24; it++) {
      GF = (lo + hi) / 2;
      if (covered()) hi = GF;
      else lo = GF;
    }
    GF = hi;
  }
  const HRt = new Float64Array(K); // このこまの穴・にじみの半径（px）
  const BLt = new Float64Array(K);
  const HON = new Uint8Array(K); // このこまで描くか（ほかの穴にすっぽり入ったものは描かない）
  const BON = new Uint8Array(K);

  // ── 6. 音（つもると高いオルゴール、とけると色の高さの鐘。近すぎる音は間引く）──
  const notes: Note[] = [];
  {
    const byLand = Array.from({ length: K }, (_, k) => k).sort((a, b) => FT[F0[a]] - FT[F0[b]]);
    let last = -Infinity;
    byLand.forEach((k, i) => {
      const tt = Math.round(FT[F0[k]]);
      if (tt - last < 210) return;
      last = tt;
      notes.push({ t: tt, n: SCALE[LAND_MEL[i % LAND_MEL.length]] + 12, kind: "box", v: 0.2 });
    });
    const byMelt = Array.from({ length: K }, (_, k) => k).sort((a, b) => MT[a] - MT[b]);
    last = -Infinity;
    for (const k of byMelt) {
      const tm = Math.round(MT[k] + BLOOM_LAG);
      if (tm - last < 110) continue;
      last = tm;
      notes.push({ t: tm, n: SCALE[COL[k]], kind: "bell", v: 0.26 });
    }
    // 最後：ドミソド
    [0, 4, 7, 12].forEach((n, i) => notes.push({ t: FIN + i * 170 + (i === 3 ? 80 : 0), n, kind: "bell", v: i === 3 ? 0.34 : 0.28 }));
  }

  /** 紙（紙の色に、うすい青を tint だけまぜた色で、1 回でぬる。重ねてぬるより軽い）。w, h はぬる大きさ */
  const P0 = hexRgb(env.paper);
  const tinted = (k: number, r: number, g: number, b: number) =>
    `rgb(${Math.round(255 * P0[0] + (r - 255 * P0[0]) * k)},${Math.round(255 * P0[1] + (g - 255 * P0[1]) * k)},${Math.round(255 * P0[2] + (b - 255 * P0[2]) * k)})`;
  const paper = (c: CanvasRenderingContext2D, tint: number, w: number, h: number) => {
    if (tint <= 0) {
      c.fillStyle = env.paper;
    } else {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, tinted(0.24 * tint, 140, 170, 220));
      g.addColorStop(1, tinted(0.1 * tint, 170, 194, 232));
      c.fillStyle = g;
    }
    c.fillRect(0, 0, w, h);
  };

  /** おりているゆき f の、時刻 t の様子（FL = [x, y, 高さ 0〜1, 向き, こさ]） */
  const FL = new Float64Array(5);
  const fall = (f: number, t: number) => {
    const z = (1 - clamp01((t - FT[f] + FD[f]) / FD[f])) ** 1.5;
    FL[0] = FX[f] + FWX[f] * z + FSA[f] * z * Math.sin((FSW[f] * t) / 1000 + FSP[f]);
    FL[1] = FY[f] - FDY[f] * z;
    FL[2] = z;
    FL[3] = FR0[f] + FSPIN[f] * z;
    FL[4] = smooth((t - FS[f]) / 380);
  };

  return {
    end: END,
    // カードの見本：山がいくつかとけて色が出て、穴があきはじめたころ（まだゆきもふっている）
    preview: 4300,
    notes,
    // 終わったら、絵の部品と紙のキャンバスのメモリを返す
    dispose() {
      for (const c of [...HOLES, ...BLOOMS.flat(), ...MOUNDS, ...CRYS, SOFTC, SHADE, PC]) {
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

      // ── 紙 ──
      if (t < CLEAR) {
        const tint = smooth(span(t, TINT[0], TINT[1]));
        const fade = t > FADE0 ? clamp01((CLEAR - t) / (CLEAR - FADE0)) : 1;
        if (t < firstBloom || !pctx) {
          // まだ色が出ていないときは、画面に直接ぬる
          paper(ctx, tint, W, H);
        } else {
          // 小さなキャンバスは、はしの 1 列まで紙でぬりつぶす（前のこまが残らないように。同じ時刻なら同じ絵）
          pctx.setTransform(q, 0, 0, q, 0, 0);
          pctx.globalAlpha = 1;
          pctx.globalCompositeOperation = "source-over";
          paper(pctx, tint, mw / q + 1, mh / q + 1);
          for (let k = 0; k < K; k++) {
            HRt[k] = holeR(k, t);
            const tb = t - MT[k] - BLOOM_LAG;
            // にじみ：とけた山の大きさから、じわじわ広がる（穴が広がるときは、穴の外に色のふちが残るように）
            BLt[k] = tb > 0 ? Math.max(RM[k] * 0.7 + (BLR[k] - RM[k] * 0.7) * easeOut(tb / 2200, 2.2), BLOOM_K * HRt[k] + 3) : 0;
          }
          // ほかの穴の「必ず消える所」にすっぽり入るものは描かない（重さを減らす）
          for (let k = 0; k < K; k++) {
            HON[k] = HRt[k] > 0 ? 1 : 0;
            BON[k] = BLt[k] > 0 ? 1 : 0;
            for (let o = 0; o < K && (HON[k] || BON[k]); o++) {
              if (o === k || HRt[o] <= 0) continue;
              const dd = Math.hypot(MX[k] - MX[o], MY[k] - MY[o]);
              const c = CERT * HRt[o];
              if (dd + HRt[k] <= c) HON[k] = 0;
              if (dd + BLt[k] <= c) BON[k] = 0;
            }
          }
          // にじみ（紙の色にかけ合わせる。重なると、絵の具のようにまざる）。
          // 最後に穴といっしょに大きく広がるときは、うすくする（重なりすぎて、にごった色にならないように）
          pctx.globalCompositeOperation = "multiply";
          for (let k = 0; k < K; k++) {
            if (!BON[k]) continue;
            const r = BLt[k];
            pctx.globalAlpha = smooth((t - MT[k] - BLOOM_LAG) / 350) * Math.min(1, (BLR[k] * 1.1) / r) ** 1.6;
            pctx.drawImage(BLOOMS[VAR[k]][COL[k]], MX[k] - r, MY[k] - r, 2 * r, 2 * r);
          }
          // 穴（にじみの真ん中から、紙がとける）
          pctx.globalAlpha = 1;
          pctx.globalCompositeOperation = "destination-out";
          for (let k = 0; k < K; k++) {
            if (!HON[k]) continue;
            const r = HRt[k];
            pctx.drawImage(HOLES[VAR[k]], MX[k] - r, MY[k] - r, 2 * r, 2 * r);
          }
          pctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = fade;
          // 広げる絵はやわらかいので、ふつうの細かさで足りる（high は重い）
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "medium";
          ctx.drawImage(PC, 0, 0, mw / q, mh / q);
          ctx.globalAlpha = 1;
        }
      }

      // ── おりているゆきのかげ（紙の上。高いほど、うすく大きく、右下へずれる）──
      for (let f = 0; f < NL; f++) {
        if (t < FS[f] || t >= FT[f]) continue;
        fall(f, t);
        const z = FL[2];
        const k = (FSZ[f] * (1 + 0.9 * z) * 1.1) / DR;
        ctx.globalAlpha = FL[4] * 0.32 * (1 - 0.7 * z);
        ctx.setTransform(ka * k, 0, 0, kd * k, ka * (FL[0] + S * 0.03 * z + 0.8) + ke, kd * (FL[1] + S * 0.045 * z + 1.2) + kf);
        ctx.drawImage(SHADE, -DB / 2, -DB / 2);
      }

      // ── ゆきの山（つもるたびに大きく。とけると、小さく・うすくなって、下の色が見える）──
      for (let k = 0; k < K; k++) {
        const m = smooth((t - MT[k]) / MELT);
        if (m >= 1) continue;
        let amt = 0;
        for (let j = 0; j < NF[k]; j++) amt += smooth((t - FT[F0[k] + j] + 40) / 380);
        if (amt <= 0.01) continue;
        const s = (RM[k] * Math.sqrt(amt / NF[k]) * (1 - 0.7 * m)) / ((MR * MB) / 2);
        ctx.globalAlpha = (1 - m) ** 1.2;
        ctx.setTransform(ka * s, 0, 0, kd * s, ka * MX[k] + ke, kd * MY[k] + kf);
        ctx.drawImage(MOUNDS[VAR[k]], -MB / 2, -MB / 2);
      }

      // ── おりてくるゆき（高い所ではぼけた丸、紙に近づくと結晶。着地したら、少しして山にとけこむ）──
      for (let f = 0; f < NL; f++) {
        if (t < FS[f]) continue;
        let x = FX[f];
        let y = FY[f];
        let z = 0;
        let rot = FR0[f];
        let a: number;
        if (t < FT[f]) {
          fall(f, t);
          x = FL[0];
          y = FL[1];
          z = FL[2];
          rot = FL[3];
          a = FL[4];
        } else {
          a = 1 - smooth((t - FT[f] - 200) / 600);
          if (a <= 0) continue;
        }
        const r = FSZ[f] * (1 + 1.3 * z);
        const kb = smooth((z - 0.3) / 0.45); // ぼけた丸の割合
        if (kb > 0.01) {
          const k = (r * 1.15) / DR;
          ctx.globalAlpha = a * kb * 0.92;
          ctx.setTransform(ka * k, 0, 0, kd * k, ka * x + ke, kd * y + kf);
          ctx.drawImage(SOFTC, -DB / 2, -DB / 2);
        }
        if (kb < 0.99) {
          const k = r / CR;
          const c = Math.cos(rot) * k;
          const s = Math.sin(rot) * k;
          ctx.globalAlpha = a * (1 - kb);
          ctx.setTransform(ka * c, kd * s, -ka * s, kd * c, ka * x + ke, kd * y + kf);
          ctx.drawImage(CRYS[FV[f]], -CB / 2, -CB / 2);
        }
      }

      // ── 小さなゆき（画面の上から下へ、しずかに。下まで行ったら上へもどる）──
      const aIn = smooth(span(t, FALL0, FALL0 + 900)) * (1 - smooth(span(t, SNOW_OUT[0], SNOW_OUT[1])));
      if (aIn > 0) {
        const ts = t / 1000;
        const loop = H + 2 * AM;
        for (let i = 0; i < NA; i++) {
          const y = ((AY[i] * loop + AV[i] * ts) % loop) - AM;
          const x = AX[i] + AA[i] * Math.sin(AW[i] * ts + AP[i]);
          ctx.globalAlpha = aIn * AL[i];
          if (AK[i]) {
            const k = AZ[i] / CR;
            const th = AP[i] + AR[i] * ts;
            const c = Math.cos(th) * k;
            const s = Math.sin(th) * k;
            ctx.setTransform(ka * c, kd * s, -ka * s, kd * c, ka * x + ke, kd * y + kf);
            ctx.drawImage(CRYS[AK[i] - 1], -CB / 2, -CB / 2);
          } else {
            const k = AZ[i] / DR;
            ctx.setTransform(ka * k, 0, 0, kd * k, ka * x + ke, kd * y + kf);
            ctx.drawImage(SOFTC, -DB / 2, -DB / 2);
          }
        }
      }
      ctx.setTransform(T);
      ctx.globalAlpha = 1;
    },
  };
};
