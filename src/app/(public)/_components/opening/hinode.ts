/*
 * おまけの演出「ひので」：画面いっぱいの白紙から、切り紙の けしきが 下から 1 まいずつ せり上がってくる
 * （遠くの山・近くの山・5 まいの海・右の くさむら・しろの立つ 丘）。同時に、空の紙が 上の だんから 夜の紺色に そまっていく。
 * けしきの紙も、はじめは 白い紙。せり上がりながら 夜の色に そまる。星が またたいて、三日月が うかぶ。
 * 海の むこうが むらさき・ももいろに なって、紙の お日さまが のぼってくる。
 * お日さまから、8 色の 光の すじが 1 本ずつ のびる（赤＝ド … ピンク＝高いド）。すじが 出るたびに、丘に 同じ色の 花が さいて、海に その色の きらきら。
 * 空は 金色の 朝に。鳥が とんでいく。丘の上の しろが、旗を ふって「おはよう！」。
 * さいごは、お日さまが 大きく まぶしく なって、けしき ぜんぶが 光に とけて、お日さまの まん中から 下のページが見える。
 * 年の はじめの ことばは 使わない（いつ見ても いい 朝の 絵）
 * v0.50.0（2026-12-10 ユーザー「20 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜1060：空の紙が、上の だんから 1 まいずつ 夜の色へ。220〜1270：けしきの紙が 1 まいずつ せり上がって（少し 行きすぎて もどる）、夜の色に
 * - 850〜1400：星が 1 つずつ またたく。三日月。1100〜2100：海の むこうが むらさき・ももいろに
 * - 1900〜3000：お日さまが 海から のぼる（しろが ぴょん）。2750〜：190 ミリ秒ごとに 光の すじ（ド … 高いド。丘に 同じ色の 花、海に きらきら）
 * - 2100〜4300：空が 金色の 朝に（星は 消える）。2500〜：鳥が 4 わ。4250〜5100：しろが 旗を ふる。4350〜5250：「おはよう！」
 * - 4750〜5450：お日さまが 大きく まぶしく。けしきが 光に とける。5150〜6350：お日さまの まん中から 光が ひらいて、下のページが見える。6500 で終わり
 *
 * 作り：
 * - 毎こま、空の だん（なみの ふちから 次の ふちまでの 帯 14 まい）・山・海・丘を、道で ぬるだけ（色は 時刻で 変わるので、はじめに描いておかない）。
 *   下に ずらした かげ と、上に ずらした ふちの光（どちらも 同じ形を ぬる。線を引くより 軽い）で、切り紙の かさなりに 見せる。大きな グラデーションは 使わない（重い）
 * - 光の すじは、3 つに 切った 台形（外ほど うすい）。紙の ざらつきは、小さな もようを 画面の点の 1:1 で しきつめる
 * - しろは ドット絵（はじめに 5 まいと、夜の色の 5 まい）。旗・花・鳥・きらきら・字は 毎こま 道で描く
 * - さいごは、うすい光の色を 全面に かさねて、お日さまの まん中から destination-out の 輪を 広げる（ふちは 5 だんで うすく）
 * - ぼかしの filter・shadowBlur は使わない。動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、山の形・星・きらきらが少し変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, lerp, mixHex, paperGrain, rng, SCALE, smooth, span } from "./util";

const END = 6500;
const DIM0 = 150; // 空が 夜の色へ（上の だんから）
const RISE: [number, number] = [1900, 3000]; // お日さまが のぼる
const RAY0 = 2750; // 光の すじ（ここから RAY_GAP ごとに 1 本）
const RAY_GAP = 190;
const RAY_LEN = 520;
const CHEER: [number, number] = [4250, 5100]; // しろが 旗を ふる
const SAY: [number, number] = [4350, 5250]; // おはよう！
const BRIGHT: [number, number] = [4750, 5450]; // まぶしく
const REVEAL: [number, number] = [5150, 6350]; // お日さまの まん中から ひらく
/** 色の 時刻（白紙・夜・夜あけ前・夜あけ・朝） */
const KT = [200, 1100, 2100, 3100, 4300];
const TAU = Math.PI * 2;
const INK = "#1f2547";

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
type RGB = [number, number, number];
/** 時刻の色（白紙の色は 紙の色を使うので、ここは 夜・夜あけ前・夜あけ・朝 の 4 つ） */
type Tone = readonly RGB[];
const rgbOf = (hex: string): RGB => {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "fbfaf6", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixRGB = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const css = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const tone = (...hex: string[]): Tone => hex.map(rgbOf);

/* しろのドット絵（kazaguruma.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** 0・1 立つ（バンダナが ひらひら）・2・3 ばんざい・4 とぶ */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...YAY_A, ...LEGS],
  [...HEAD, ...YAY_B, ...LEGS],
  [...HEAD, ...JUMP],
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
/** 少し行きすぎて もどる */
const easeBack = (p: number) => {
  const x = clamp01(p) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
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

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const paper = env.paper;
  const PAPER = rgbOf(paper);
  const R0 = rng((env.seed + 71) * 5381 + 241);
  const tall = H >= W * 1.05;
  const font = mini ? env.font : env.pixelFont;
  try {
    void document.fonts?.load?.(`20px ${font}`, "おはよう！").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 時刻の色（白紙 → 夜 → 夜あけ前 → 夜あけ → 朝）──
  /** いまの だんかい（i）と、つぎへの すすみ（f）。i = -1 は 白紙のまま */
  const stage = (t: number): [number, number] => {
    if (t <= KT[0]) return [-1, 0];
    for (let i = 0; i < KT.length - 1; i++) if (t < KT[i + 1]) return [i, smooth((t - KT[i]) / (KT[i + 1] - KT[i]))];
    return [KT.length - 1, 0];
  };
  /** 時刻 t の色（tn：夜・夜あけ前・夜あけ・朝） */
  const toneRGB = (tn: Tone, t: number): RGB => {
    const [i, f] = stage(t);
    if (i < 0) return PAPER;
    if (i >= tn.length) return tn[tn.length - 1];
    return mixRGB(i === 0 ? PAPER : tn[i - 1], tn[i], f);
  };
  const LAV = rgbOf("#8b86c8");
  /** 白い紙が、t0 から len ミリ秒で 夜の色に そまる（とちゅうは 少し むらさき）。そまったあとは 時刻の色 */
  const dyed = (tn: Tone, t: number, t0: number, len: number) => {
    const p = smooth(span(t, t0, t0 + len));
    const c = toneRGB(tn, Math.max(t, KT[1]));
    return css(p >= 1 ? c : mixRGB(mixRGB(PAPER, c, p), LAV, 0.3 * Math.sin(Math.PI * p)));
  };
  /** 0〜1 の数を 時刻で（白紙・夜・夜あけ前・夜あけ・朝 の 5 つ） */
  const numAt = (v: readonly number[], t: number) => {
    const [i, f] = stage(t);
    if (i < 0) return v[0];
    if (i >= v.length - 1) return v[v.length - 1];
    return lerp(v[i], v[i + 1], f);
  };
  // 空（上・まん中・下）
  const SKY: [Tone, Tone, Tone] = [tone("#0e1534", "#17204a", "#34478a", "#9cc0e8"), tone("#18204a", "#3a3675", "#b46a92", "#f6d6ae"), tone("#283063", "#8c5a8c", "#f5a06c", "#fff0c2")];
  const skyTone = (v: number): Tone => {
    const [a, b, k] = v < 0.55 ? [SKY[0], SKY[1], v / 0.55] : [SKY[1], SKY[2], (v - 0.55) / 0.45];
    return a.map((c, i) => mixRGB(c, b[i], k));
  };
  const MT_A = tone("#1e2750", "#2e2f62", "#7a6496", "#a9b3dc");
  const MT_B = tone("#151c3c", "#232650", "#5b4f86", "#8696c8");
  const SEA: Tone[] = [
    tone("#273263", "#4d4580", "#d08a92", "#d6e8f4"),
    tone("#1f295a", "#3b3a72", "#9a729b", "#a7cbe9"),
    tone("#18224f", "#2d2f63", "#62609a", "#7eaedd"),
    tone("#121b44", "#222755", "#424d8a", "#5d90cc"),
    tone("#0d1538", "#191f48", "#2f3c79", "#4576b6"),
  ];
  const HILL = tone("#122a2a", "#1c3434", "#3d6a55", "#69bd78");
  const BUSH = tone("#0c1f22", "#14292b", "#2d5446", "#4f9f62");
  const SUN: Tone[] = [tone("#e8613a", "#e8613a", "#f07a3c", "#f7a93b"), tone("#f28a3a", "#f28a3a", "#f79a3a", "#f9c94f"), tone("#f9b860", "#f9b860", "#fbc96a", "#fff0a8")];
  const SUN_W = rgbOf("#fffdf2");

  // ── 2. けしきの形 ──
  const HY = H * (tall ? 0.6 : 0.62); // 水平線
  const SX = W * 0.6;
  const SR = S * (tall ? 0.1 : 0.085);
  const SY1 = HY - SR * (tall ? 2.5 : 2.1);
  const sunY = (t: number) => lerp(HY + SR * 1.15, SY1, easeOut(span(t, RISE[0], RISE[1]), 2.2));
  const STEP = mini ? W / 24 : Math.max(6, W / 64); // 線の点の間かく
  // 空の だん（下ほど こまかく。ふちは なみの形）
  const NB = mini ? 9 : 14;
  const BAND_Y = Array.from({ length: NB }, (_, i) => HY * (i / NB) ** 0.78);
  const BAND_PH = Array.from({ length: NB }, () => TAU * R0());
  const BAND_TONE = BAND_Y.map((y, i) => skyTone((y + (i < NB - 1 ? BAND_Y[i + 1] : HY)) / 2 / HY));
  // だんの ふち（毎こま、なみの 高さを 入れなおす）
  const SKS = W / (mini ? 12 : 30);
  const SKN = (mini ? 12 : 30) + 2;
  const EDGE = Array.from({ length: NB }, () => new Float32Array(SKN + 1));
  // 山（遠く・近く）：とがった山を いくつか かさねる。お日さまの所は ひくく
  const MA = H * (tall ? 0.09 : 0.12);
  type Peak = [number, number, number]; // x（W の 割合）・高さ（MA の 割合）・はば（W の 割合）
  const ridge = (peaks: Peak[], jag: number) => {
    const pts: number[] = [];
    for (let x = -STEP; x <= W + STEP; x += STEP) {
      let h = 0;
      for (const [px, ph, pw] of peaks) h = Math.max(h, ph * MA * Math.max(0, 1 - Math.abs(x / W - px) / pw) ** 1.25);
      h += jag * MA * (R0() - 0.5) * (h > 0 ? 1 : 0);
      pts.push(x, HY - h);
    }
    return pts;
  };
  const sh = (R0() - 0.5) * 0.06;
  const RA = ridge(
    [
      [0.08 + sh, 1.0, 0.2],
      [0.3 + sh, 0.62, 0.17],
      [0.86 - sh, 0.92, 0.2],
      [1.02, 0.7, 0.14],
    ],
    0.05,
  );
  const RB = ridge(
    [
      [-0.02, 0.62, 0.17],
      [0.18 + sh, 0.42, 0.14],
      [0.78 - sh, 0.38, 0.13],
      [0.97, 0.56, 0.15],
    ],
    0.04,
  );
  // 海の 5 まい（遠く → 近く）
  const SEA_D = [0, 0.07, 0.17, 0.33, 0.56];
  const SEA_A = [0.0015, 0.004, 0.007, 0.01, 0.014].map((k) => k * S);
  const SEA_L = [0.07, 0.11, 0.15, 0.21, 0.3].map((k) => (k * TAU) / W);
  const SEA_V = [0.00025, -0.0004, 0.0005, -0.0006, 0.0007];
  // 丘（左。しろが 立つ）と くさむら（右下）
  const HX = W * (tall ? 0.24 : 0.17);
  const HTOP = H * (tall ? 0.795 : 0.8);
  const hillPath = (c: Ctx, dy: number) => {
    c.beginPath();
    c.moveTo(-6, H * 0.85 + dy);
    c.quadraticCurveTo(HX - W * 0.14, HTOP - H * 0.004 + dy, HX, HTOP + dy);
    c.bezierCurveTo(HX + W * 0.16, HTOP + dy, W * 0.5, H * 0.93 + dy, W * (tall ? 0.74 : 0.6), H + 6);
    c.lineTo(-6, H + 6);
    c.closePath();
  };
  const bushPath = (c: Ctx, dy: number) => {
    c.beginPath();
    c.moveTo(W * (tall ? 0.5 : 0.62), H + 6);
    c.bezierCurveTo(W * 0.72, H * 0.95 + dy, W * 0.8, H * 0.9 + dy, W * 0.9, H * 0.9 + dy);
    c.quadraticCurveTo(W * 0.97, H * 0.9 + dy, W + 6, H * 0.875 + dy);
    c.lineTo(W + 6, H + 6);
    c.closePath();
  };
  // せり上がる紙（0 遠くの山・1 近くの山・2〜6 海・7 くさむら・8 丘）
  const LAYER_T = [220, 280, 340, 390, 440, 490, 540, 600, 650];
  const LIFT = 620;
  const liftAt = (i: number, t: number) => (1 - easeBack(span(t, LAYER_T[i], LAYER_T[i] + LIFT))) * H * 0.42;

  // 星・三日月
  const STARS = Array.from({ length: mini ? 6 : 16 }, (_, i) => {
    let x = W * R0();
    const y = HY * (0.06 + 0.5 * R0());
    if (Math.abs(x - SX) < SR * 1.6 && y > SY1 - SR * 2) x = (x + W * 0.4) % W;
    return { x, y, r: S * (0.008 + 0.008 * R0()), ph: TAU * R0(), t0: 850 + i * 32 + R0() * 60 };
  });
  const MOON: [number, number, number] = [W * (tall ? 0.2 : 0.18), H * (tall ? 0.12 : 0.15), S * 0.045];

  // 海の きらきら（お日さまの下。遠いほど せまい。k：-1 は 金・0〜7 は 光の すじの色）
  const GLINTS = Array.from({ length: mini ? 18 : 70 }, (_, i) => {
    const d = R0();
    return { d, xf: (R0() * 2 - 1) * (0.4 + 0.6 * R0()), w: 0.5 + R0(), ph: TAU * R0(), per: 140 + R0() * 160, k: i < (mini ? 8 : 24) ? i % 8 : -1 };
  });
  const NROAD = mini ? 6 : 15;
  const ROAD_A = rgbOf("#ffad6e");
  const ROAD_B = rgbOf("#ffe6a8");
  const ROAD = Array.from({ length: NROAD }, (_, i) => ({ d: (i + 0.3 + 0.4 * R0()) / NROAD, wf: 0.55 + 0.6 * R0(), xo: (R0() - 0.5) * 0.5, ph: TAU * R0() }));
  const glintPos = (d: number, xf: number): [number, number] => {
    const y = HY + 3 + d ** 1.35 * (H * 0.97 - HY);
    return [SX + xf * SR * (0.5 + 3.4 * d), y];
  };

  // 鳥（左から右へ）
  const BIRDS = (mini ? [0] : [0, 1, 2, 3]).map((i) => ({ t0: 2500 + i * 330 + R0() * 120, y: H * (0.1 + 0.09 * i + 0.04 * R0()) * (tall ? 0.9 : 1), v: (W + S * 0.3) / (3000 + R0() * 900), s: S * (0.026 + 0.01 * R0()) * (i === 1 ? 1.2 : 1), ph: TAU * R0() }));

  // 光の すじ（上の 半円に、左から ド … 右へ 高いド）
  const RAY_A = Array.from({ length: 8 }, (_, k) => Math.PI + ((k + 0.5) * Math.PI) / 8);
  const RAY_W = 0.036;
  const RAY_MAX = Math.hypot(W, H) * 0.95;

  // ── 3. しろ（ドット絵）と旗 ──
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.012 : tall ? 0.0088 : 0.0062) * dpr));
  const CELL = cellPx / dpr;
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL));
  const SHIRO_N = POSES.map((r) => bake(r, cellPx, Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, mixHex(v, "#1a2350", 0.5)]))));
  const FLAG = "#ee82b4";
  // 丘の 8 つの花（光の すじが 出ると、同じ色が さく。丘の ふちの 曲線の上に ならべる）
  const hillAt = (u: number): [number, number] => {
    if (u < 0.5) {
      const a = u * 2;
      const [x0, y0, cx, cy, x1, y1] = [-6, H * 0.85, HX - W * 0.14, HTOP - H * 0.004, HX, HTOP];
      return [(1 - a) ** 2 * x0 + 2 * (1 - a) * a * cx + a * a * x1, (1 - a) ** 2 * y0 + 2 * (1 - a) * a * cy + a * a * y1];
    }
    const a = (u - 0.5) * 2;
    const p = [HX, HTOP, HX + W * 0.16, HTOP, W * 0.5, H * 0.93, W * (tall ? 0.74 : 0.6), H + 6];
    const b = (i: number) => (1 - a) ** 3 * p[i] + 3 * (1 - a) ** 2 * a * p[i + 2] + 3 * (1 - a) * a * a * p[i + 4] + a ** 3 * p[i + 6];
    return [b(0), b(1)];
  };
  const FLOWERS = [0.12, 0.2, 0.28, 0.36, 0.6, 0.66, 0.72, 0.78].map((u, k) => {
    const [x, y] = hillAt(u);
    return { x, y: y + S * (0.016 + 0.01 * (k % 2)), k };
  });

  // ── 4. 音 ──
  const notes: Note[] = [];
  notes.push({ t: 320, kind: "swish", v: 0.16 });
  LAYER_T.forEach((t0, i) => notes.push({ t: t0 + LIFT * 0.55, n: [-12, -10, -8, -7, -5, -3, -1, 0, 2][i], kind: "pluck", v: 0.14 }));
  for (let i = 0; i < 5; i++) notes.push({ t: 900 + i * 110, n: [24, 28, 31, 26, 33][i], kind: "box", v: 0.13 });
  notes.push({ t: RISE[0] + 150, n: 0, kind: "bell", v: 0.3 });
  [0, 4, 7].forEach((n, i) => notes.push({ t: RISE[0] + 450 + i * 120, n, kind: "box", v: 0.24 }));
  for (let k = 0; k < 8; k++) {
    notes.push({ t: RAY0 + k * RAY_GAP, n: SCALE[k], kind: "box", v: 0.46 });
    notes.push({ t: RAY0 + k * RAY_GAP + 30, n: SCALE[k] + 12, kind: "bell", v: 0.12 });
  }
  for (const b of BIRDS) for (let j = 0; j < 2; j++) notes.push({ t: b.t0 + 500 + j * 130, n: 31 + j * 2, kind: "chip", v: 0.04 });
  notes.push({ t: SAY[0], n: 12, kind: "pop", v: 0.34 });
  [12, 16, 19].forEach((n, i) => notes.push({ t: SAY[0] + 60 + i * 70, n, kind: "box", v: 0.22 }));
  notes.push({ t: BRIGHT[0] + 100, n: 12, kind: "bell", v: 0.45 });
  [12, 16, 19, 24, 28].forEach((n, i) => notes.push({ t: BRIGHT[0] + 200 + i * 110, n, kind: "box", v: 0.26 }));
  notes.push({ t: REVEAL[0] + 100, kind: "swish", v: 0.3 });

  // ── 5. 描く道具 ──
  /** 線の点（なみ）で、上の ふちから 下の はしまで ぬる道 */
  const wave = (c: Ctx, y0: number, a: number, l: number, ph: number, bottom: number) => {
    c.beginPath();
    c.moveTo(-STEP, bottom);
    for (let x = -STEP; x <= W + STEP; x += STEP) c.lineTo(x, y0 + Math.sin(x * l + ph) * a);
    c.lineTo(W + STEP, bottom);
    c.closePath();
  };
  const ridgePath = (c: Ctx, pts: number[], dy: number) => {
    c.beginPath();
    c.moveTo(pts[0], pts[1] + dy);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1] + dy);
    c.lineTo(W + STEP, HY + 8 + dy);
    c.lineTo(-STEP, HY + 8 + dy);
    c.closePath();
  };
  /** 字（白いふちどり。まん中 x・下 y） */
  const LPX = Math.max(13, Math.min(S * 0.056, 30));
  let pat: CanvasPattern | null = null;
  let patCtx: Ctx | null = null;

  // 裏の絵を、ここで本当に描き終えておく。字も 1 回 描いておく（はじめて描く字は重い）
  for (const c of [...SHIRO, ...SHIRO_N]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  if (!mini) {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      x.font = `${Math.round(LPX)}px ${font}`;
      x.fillText("おはよう！", 0, 6);
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = tc.height = 0;
  }

  return {
    end: END,
    // カードの見本：8 本の 光の すじと、旗を ふる しろ
    preview: 4420,
    notes,
    dispose() {
      for (const c of [...SHIRO, ...SHIRO_N]) {
        c.width = 0;
        c.height = 0;
      }
      pat = null;
      patCtx = null;
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, W, H);
      if (t <= DIM0) return;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      const bright = smooth(span(t, BRIGHT[0], BRIGHT[1]));
      // かげの こさ・ふちの 光（まぶしく なると、光の色の下で 見えないので 描かない）
      const shA = numAt([0.15, 0.3, 0.26, 0.2, 0.14], t) * (bright > 0.97 ? 0 : 1 - bright);
      const hiA = numAt([0, 0.12, 0.16, 0.3, 0.42], t) * (1 - bright);

      // ── 空（上の だんから 夜の色へ。だんは、なみの ふちから 次の ふちまでの 帯。ふちに かげ）──
      for (let i = 1; i < NB; i++) {
        const e = EDGE[i];
        const l = (TAU / W) * (1.6 + (i % 3) * 0.7);
        const ph = BAND_PH[i] + t * 0.00012 * (i % 2 ? 1 : -1);
        for (let j = 0; j <= SKN; j++) e[j] = BAND_Y[i] + Math.sin((j * SKS - SKS) * l + ph) * S * 0.006;
      }
      ctx.fillStyle = dyed(BAND_TONE[0], t, DIM0, 380);
      ctx.fillRect(0, 0, W, HY + 10);
      for (let i = 1; i < NB; i++) {
        ctx.fillStyle = dyed(BAND_TONE[i], t, DIM0 + i * 40, 380);
        ctx.beginPath();
        for (let j = 0; j <= SKN; j++) {
          if (j) ctx.lineTo(j * SKS - SKS, EDGE[i][j]);
          else ctx.moveTo(-SKS, EDGE[i][0]);
        }
        if (i < NB - 1) for (let j = SKN; j >= 0; j--) ctx.lineTo(j * SKS - SKS, EDGE[i + 1][j] + 0.6);
        else {
          ctx.lineTo(W + SKS, HY + 10);
          ctx.lineTo(-SKS, HY + 10);
        }
        ctx.closePath();
        ctx.fill();
      }
      if (!mini && shA > 0.005) {
        // ふちの かげ（ふちの すぐ下の 細い帯。全部を 1 つの道で ぬる）
        const th = Math.max(1.2, S * 0.0045);
        ctx.beginPath();
        for (let i = 1; i < NB; i++) {
          for (let j = 0; j <= SKN; j++) {
            if (j) ctx.lineTo(j * SKS - SKS, EDGE[i][j]);
            else ctx.moveTo(-SKS, EDGE[i][0]);
          }
          for (let j = SKN; j >= 0; j--) ctx.lineTo(j * SKS - SKS, EDGE[i][j] + th);
          ctx.closePath();
        }
        ctx.fillStyle = `rgba(10,14,40,${(shA * 0.5).toFixed(3)})`;
        ctx.fill();
      }

      // ── 星と 三日月 ──
      const night = smooth(span(t, 800, 1300)) * (1 - smooth(span(t, 2300, 3300)));
      if (night > 0.01) {
        ctx.fillStyle = "#fff3b0";
        for (const s of STARS) {
          const a = smooth(span(t, s.t0, s.t0 + 200));
          if (a <= 0) continue;
          ctx.globalAlpha = night * a;
          twinkle(ctx, s.x, s.y, s.r * (0.75 + 0.35 * Math.sin(t / 260 + s.ph)) * (1 + 0.6 * (1 - a)));
        }
        const [mx, my, mr] = MOON;
        const yy = my + span(t, 900, 3300) * S * 0.05;
        ctx.globalAlpha = night * 0.95;
        ctx.beginPath();
        ctx.arc(mx, yy, mr, -Math.PI * 0.62, Math.PI * 0.62, true);
        ctx.arc(mx - mr * 0.55, yy - mr * 0.12, mr * 0.86, Math.PI * 0.5, -Math.PI * 0.62, false);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // ── お日さま（光の わ・光の すじ・紙の まる）──
      const sy = sunY(t);
      const grow = 1 + 1.3 * easeInOut(bright);
      const sr = SR * grow;
      if (t > RISE[0]) {
        const up = smooth(span(t, RISE[0], RISE[0] + 500));
        // 光の わ（あたたかい色を うすく 3 まい）
        for (let j = 3; j >= 1; j--) {
          ctx.globalAlpha = up * (0.12 + 0.05 * bright) * (4 - j) * 0.5;
          ctx.fillStyle = j === 3 ? "#ffd9a0" : "#fff0c8";
          ctx.beginPath();
          ctx.arc(SX, sy, sr * (1 + j * 0.55 + 0.08 * Math.sin(t / 300 + j)), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        // 光の すじ（3 だんで 外ほど うすい。光の 白い しん）
        for (let k = 0; k < 8; k++) {
          const t0 = RAY0 + k * RAY_GAP;
          if (t < t0) break;
          const e = easeOut(span(t, t0, t0 + RAY_LEN), 2.4);
          const a = RAY_A[k] + Math.sin(t / 900 + k) * 0.015;
          const r0 = sr * 1.25;
          const L = r0 + (RAY_MAX - r0) * e * (1 + 0.25 * bright);
          const wk = RAY_W * (1 + 0.5 * bright) * (0.6 + 0.4 * e);
          const col = mixHex(dyes[k], "#ffffff", bright * 0.5);
          const dx = Math.cos(a);
          const dy = Math.sin(a);
          const hw = (r: number) => Math.max(SR * 0.12, r * wk);
          ctx.fillStyle = col;
          for (let s = 0; s < 3; s++) {
            const ra = lerp(r0, L, s / 3);
            const rb = lerp(r0, L, (s + 1) / 3);
            ctx.globalAlpha = [0.62, 0.42, 0.22][s] * (1 - 0.4 * bright);
            ctx.beginPath();
            ctx.moveTo(SX + dx * ra + dy * hw(ra), sy + dy * ra - dx * hw(ra));
            ctx.lineTo(SX + dx * rb + dy * hw(rb), sy + dy * rb - dx * hw(rb));
            ctx.lineTo(SX + dx * rb - dy * hw(rb), sy + dy * rb + dx * hw(rb));
            ctx.lineTo(SX + dx * ra - dy * hw(ra), sy + dy * ra + dx * hw(ra));
            ctx.closePath();
            ctx.fill();
          }
          // 出たときの ぴかっ（すじの先）
          if (e < 1 && !mini) {
            ctx.globalAlpha = 0.9 * (1 - e);
            ctx.fillStyle = "#ffffff";
            twinkle(ctx, SX + Math.cos(a) * (r0 + (L - r0) * 0.55), sy + Math.sin(a) * (r0 + (L - r0) * 0.55), S * 0.03 * Math.sin(Math.PI * e));
          }
        }
        ctx.globalAlpha = 1;
        // 紙の お日さま（3 まい かさねた まる。少し ずらした かげ）
        ctx.fillStyle = `rgba(120,40,20,${(0.18 * (1 - bright)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(SX + S * 0.006, sy + S * 0.008, sr, 0, TAU);
        ctx.fill();
        for (let j = 0; j < 3; j++) {
          ctx.fillStyle = css(mixRGB(toneRGB(SUN[j], t), SUN_W, bright * 0.85));
          ctx.beginPath();
          ctx.arc(SX - j * sr * 0.05, sy - j * sr * 0.06, sr * [1, 0.8, 0.56][j], 0, TAU);
          ctx.fill();
        }
      }

      // ── 山（せり上がる紙。かげ・ぬる・ふちの光）──
      /** 紙 1 まい（下に ずらした かげ・上に ずらした ふちの光・紙。どれも 同じ形を ぬるだけ：線を引くより 軽い） */
      const sheet = (i: number, draw: (dy: number) => void, tone: Tone, hi = true) => {
        const dy = liftAt(i, t);
        if (dy >= H * 0.42 - 1) return;
        if (shA > 0.005) {
          ctx.fillStyle = `rgba(10,14,40,${shA.toFixed(3)})`;
          draw(dy + S * 0.007);
          ctx.fill();
        }
        if (hi && hiA > 0.01 && !mini) {
          ctx.fillStyle = `rgba(255,248,230,${hiA.toFixed(3)})`;
          draw(dy - Math.max(1, S * 0.003));
          ctx.fill();
        }
        ctx.fillStyle = dyed(tone, t, LAYER_T[i] + 180, 460);
        draw(dy);
        ctx.fill();
      };
      sheet(0, (dy) => ridgePath(ctx, RA, dy), MT_A);
      sheet(1, (dy) => ridgePath(ctx, RB, dy), MT_B);

      // ── 海（5 まい。なみは ゆっくり 動く）──
      const glow = smooth(span(t, RISE[0] + 200, RISE[1] + 400));
      for (let i = 0; i < 5; i++) {
        const y0 = HY + SEA_D[i] * (H - HY);
        const ph = t * SEA_V[i] + i * 1.7;
        sheet(2 + i, (dy) => wave(ctx, y0 + dy, SEA_A[i], SEA_L[i], ph, H + 10), SEA[i], i > 0);
      }
      // お日さまの 光の みち（水平線から 手前へ、はしの まるい 金の 紙きれ。ゆらゆら）
      if (glow > 0.01) {
        ctx.strokeStyle = css(mixRGB(ROAD_A, ROAD_B, smooth(span(t, 2500, 4000))));
        for (const r of ROAD) {
          const y = HY + 3 + r.d ** 1.5 * (H * 0.97 - HY);
          const w = SR * (0.4 + 2.1 * r.d) * r.wf * (0.85 + 0.15 * Math.sin(t / 240 + r.ph));
          const x = SX + r.xo * SR * (0.4 + 1.8 * r.d) + Math.sin(t / 330 + r.ph) * SR * 0.1;
          ctx.globalAlpha = glow * (0.6 - 0.34 * r.d) * (1 - bright * 0.4);
          ctx.lineWidth = Math.max(1.5, S * (0.004 + 0.009 * r.d));
          ctx.beginPath();
          ctx.moveTo(x - w, y);
          ctx.lineTo(x + w, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // きらきら（金と、光の すじの色）
      if (glow > 0.01) {
        for (const g of GLINTS) {
          const on = Math.sin(t / g.per + g.ph);
          if (on < 0.25) continue;
          let a = glow * smooth((on - 0.25) / 0.4);
          if (g.k >= 0) a *= smooth(span(t, RAY0 + g.k * RAY_GAP, RAY0 + g.k * RAY_GAP + 300));
          if (a <= 0.02) continue;
          const [x, y] = glintPos(g.d, g.k >= 0 ? g.xf * 1.5 : g.xf);
          const len = S * 0.018 * g.w * (0.6 + g.d);
          ctx.globalAlpha = a;
          ctx.fillStyle = g.k >= 0 ? dyes[g.k] : g.d < 0.5 ? "#fff6d0" : "#ffe7a0";
          ctx.fillRect(x - len / 2, y, len, Math.max(1.2, S * 0.0045 * (0.6 + g.d)));
          if (g.k >= 0 && on > 0.9 && !mini) {
            ctx.fillStyle = "#ffffff";
            twinkle(ctx, x, y, S * 0.012 * (on - 0.9) * 10);
          }
        }
        ctx.globalAlpha = 1;
      }

      // ── くさむら・丘・しろ ──
      sheet(7, (dy) => bushPath(ctx, dy), BUSH, false);
      sheet(8, (dy) => hillPath(ctx, dy), HILL);
      const hdy = liftAt(8, t);
      // 丘の花（光の すじと 同じ色。ぽんと さいて、ゆれる）
      if (!mini && hdy < H * 0.4 && t > RAY0) {
        const fr = S * 0.014;
        for (const f of FLOWERS) {
          const t0 = RAY0 + f.k * RAY_GAP + 140;
          if (t < t0) continue;
          const g = easeBack(span(t, t0, t0 + 300));
          const x = f.x + Math.sin(t / 380 + f.k) * fr * 0.25;
          const y = f.y + hdy;
          ctx.strokeStyle = "rgba(40,90,50,0.8)";
          ctx.lineWidth = Math.max(1, fr * 0.32);
          ctx.beginPath();
          ctx.moveTo(f.x, y + fr * 2.2);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.fillStyle = dyes[f.k];
          for (let j = 0; j < 5; j++) {
            const a = (j * TAU) / 5 + f.k;
            ctx.beginPath();
            ctx.arc(x + Math.cos(a) * fr * 0.62 * g, y + Math.sin(a) * fr * 0.62 * g, fr * 0.48 * g, 0, TAU);
            ctx.fill();
          }
          ctx.fillStyle = "#fff6c8";
          ctx.beginPath();
          ctx.arc(x, y, fr * 0.36 * g, 0, TAU);
          ctx.fill();
        }
      }
      if (hdy < H * 0.4) {
        // しろ（丘の上。お日さまが 出ると ぴょん、光の すじで ばんざい・旗を ふる）
        const cheer = t > CHEER[0] && t < CHEER[1];
        const hop = Math.sin(Math.PI * span(t, RISE[0] + 350, RISE[0] + 700)) + (cheer ? Math.abs(Math.sin((t - CHEER[0]) / 120)) * 0.6 : 0);
        const pose = cheer ? 2 + (Math.floor((t - CHEER[0]) / 120) % 2) : hop > 0.2 ? 4 : Math.floor(t / 420) % 2;
        const fx = Math.round(HX * dpr) / dpr;
        const fy = Math.round((HTOP + hdy - hop * 3 * CELL + CELL * 0.6) * dpr) / dpr;
        // 旗（右手の ぼう。ふると かたむく）
        const up = pose >= 2 && pose <= 3;
        const gx = fx + (up ? 8.6 : 7.8) * CELL;
        const gy = fy - (up ? 15.5 : 6.5) * CELL;
        const tilt = cheer ? Math.sin((t - CHEER[0]) / 110) * 0.32 : 0.04 * Math.sin(t / 500);
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(tilt);
        ctx.strokeStyle = "#8a5a22";
        ctx.lineWidth = Math.max(1.5, CELL * 0.75);
        ctx.beginPath();
        ctx.moveTo(0, CELL * 2);
        ctx.lineTo(0, -CELL * 15);
        ctx.stroke();
        const fw = CELL * 10;
        const fh = CELL * 6;
        const wv = Math.sin(t / 110) * CELL * 0.9;
        ctx.beginPath();
        ctx.moveTo(0, -CELL * 15);
        ctx.quadraticCurveTo(fw * 0.5, -CELL * 15 - CELL + wv, fw, -CELL * 15 + fh * 0.5 + wv * 0.6);
        ctx.quadraticCurveTo(fw * 0.5, -CELL * 15 + fh + wv * 0.4, 0, -CELL * 15 + fh);
        ctx.closePath();
        ctx.fillStyle = mixHex(FLAG, "#2a2650", numAt([0, 0.45, 0.35, 0.12, 0], t));
        ctx.fill();
        ctx.lineWidth = Math.max(1, CELL * 0.4);
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -CELL * 15.4, CELL * 0.8, 0, TAU);
        ctx.fillStyle = "#e8b84a";
        ctx.fill();
        ctx.restore();
        // 夜は、しろも 少し くらく（夜の色の しろを うすく かさねる）
        const sw = SHIRO[pose].width / dpr;
        const shh = SHIRO[pose].height / dpr;
        ctx.drawImage(SHIRO[pose], fx - 9 * CELL, fy - shh, sw, shh);
        const dim = numAt([0, 0.85, 0.7, 0.25, 0], t);
        if (dim > 0.01) {
          ctx.globalAlpha = dim;
          ctx.drawImage(SHIRO_N[pose], fx - 9 * CELL, fy - shh, sw, shh);
          ctx.globalAlpha = 1;
        }
        // おはよう！（ふきだし）
        if (!mini && t > SAY[0] && t < SAY[1]) {
          const a = span(t, SAY[0], SAY[0] + 180);
          const al = smooth(a * 1.5) * (1 - smooth(span(t, SAY[1] - 220, SAY[1])));
          const txt = "おはよう！";
          ctx.font = `${Math.round(LPX)}px ${font}`;
          const tw = ctx.measureText(txt).width;
          const bw = tw + LPX * 1.4;
          const bh = LPX * 2;
          const bx = Math.min(W - bw - 6, fx + 6 * CELL);
          const by = Math.max(6, fy - 19 * CELL - bh - LPX * 0.7 - (up ? 4 * CELL : 0));
          const sc = lerp(0.6, 1, easeBack(a));
          ctx.save();
          ctx.globalAlpha = al;
          ctx.translate(bx + bw / 2, by + bh / 2);
          ctx.scale(sc, sc);
          const x0 = -bw / 2;
          const y0 = -bh / 2;
          const r = bh * 0.45;
          const tx = Math.max(x0 + r, fx + 2 * CELL - (bx + bw / 2));
          ctx.beginPath();
          ctx.moveTo(x0 + r, y0);
          ctx.arcTo(x0 + bw, y0, x0 + bw, y0 + bh, r);
          ctx.arcTo(x0 + bw, y0 + bh, x0, y0 + bh, r);
          ctx.lineTo(tx + LPX * 0.5, y0 + bh);
          ctx.lineTo(tx - LPX * 0.1, y0 + bh + LPX * 0.7);
          ctx.lineTo(tx, y0 + bh);
          ctx.arcTo(x0, y0 + bh, x0, y0, r);
          ctx.arcTo(x0, y0, x0 + bw, y0, r);
          ctx.closePath();
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.lineWidth = Math.max(1.5, LPX * 0.12);
          ctx.strokeStyle = INK;
          ctx.stroke();
          ctx.fillStyle = INK;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(txt, 0, LPX * 0.06);
          ctx.restore();
        }
      }

      // ── 鳥（紙の 切りぬき。はばたく）──
      for (const b of BIRDS) {
        const tau = t - b.t0;
        if (tau < 0) continue;
        const x = -S * 0.15 + b.v * tau;
        if (x > W + S * 0.15) continue;
        const y = b.y + Math.sin(tau / 400 + b.ph) * S * 0.012;
        const f = Math.sin(tau / 85 + b.ph);
        const s = b.s;
        ctx.fillStyle = mixHex("#2a2f55", INK, 0.5);
        ctx.beginPath();
        ctx.moveTo(x - s, y - f * s * 0.55);
        ctx.quadraticCurveTo(x - s * 0.45, y - s * 0.25 - f * s * 0.2, x, y);
        ctx.quadraticCurveTo(x + s * 0.45, y - s * 0.25 - f * s * 0.2, x + s, y - f * s * 0.55);
        ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.02, x, y + s * 0.18);
        ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.02, x - s, y - f * s * 0.55);
        ctx.closePath();
        ctx.fill();
      }

      // ── 紙の ざらつき（画面の点の 1:1 で しきつめる）──
      if (!mini && bright < 0.97) {
        if (patCtx !== ctx) {
          pat = ctx.createPattern(paperGrain(), "repeat");
          patCtx = ctx;
        }
        if (pat) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = 0.9 * (1 - bright);
          ctx.fillStyle = pat;
          ctx.fillRect(0, 0, Math.ceil(W * dpr), Math.ceil(H * dpr));
          ctx.restore();
        }
      }

      // ── まぶしく（光の色を かさねて、お日さまの 白い まる）──
      if (bright > 0) {
        ctx.globalAlpha = 0.86 * bright;
        ctx.fillStyle = "#fff8e8";
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
        for (let j = 3; j >= 0; j--) {
          ctx.globalAlpha = j ? 0.22 * bright : bright;
          ctx.fillStyle = j ? "#fff2c8" : "#fffdf4";
          ctx.beginPath();
          ctx.arc(SX, sy, sr * (0.9 + j * 0.9 * bright), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // ── お日さまの まん中から ひらく（ふちは 5 だんで うすく）──
      const rv = span(t, REVEAL[0], REVEAL[1]);
      if (rv > 0) {
        const far = Math.max(Math.hypot(SX, sy), Math.hypot(W - SX, sy), Math.hypot(SX, H - sy), Math.hypot(W - SX, H - sy));
        const e = S * 0.045;
        const r = (far + e * 5) * (0.55 * rv + 0.45 * easeInOut(rv));
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = "#000000";
        if (r > e * 5) {
          ctx.beginPath();
          ctx.arc(SX, sy, r - e * 5, 0, TAU);
          ctx.fill();
        }
        for (let j = 0; j < 5; j++) {
          const ro = r - e * j;
          const ri = Math.max(0, r - e * (j + 1));
          if (ro <= 0) continue;
          ctx.globalAlpha = 0.18 * (j + 1) - (j === 4 ? 0.02 : 0);
          ctx.beginPath();
          ctx.arc(SX, sy, ro, 0, TAU);
          if (ri > 0) ctx.arc(SX, sy, ri, 0, TAU, true);
          ctx.fill();
        }
        ctx.restore();
      }
      // さいごは うすく（紙が残らないように）
      const fade = smooth(span(t, REVEAL[1] - 150, END - 20));
      if (fade > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        ctx.globalAlpha = fade;
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    },
  };
};
