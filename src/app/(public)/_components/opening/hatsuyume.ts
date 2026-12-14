/*
 * おまけの演出「はつゆめ」：画面いっぱいの白紙に、まん中の おり目が うかんで、紙が 観音開きの とびらのように 手前へ ひらく。
 * 紙の むこうは、星の 夜空と 雲の 海（はつゆめの 中）。雲の 海から、雪を かぶった 大きな 山が ぐんと せり上がって、てっぺんが きらっ。
 * 左から たかが すーっと とんできて、山の 上に 大きな 弧を えがく。たかの うしろに 8 色の おびが のびて、山に かかる にじに なる（ドレミファソラシド）。
 * たかは ぐるっと もどってきて（ピーヒョロロ）、空に うかぶ。右から なすびが ぽよん・ぽよん・ぽよんと はねてきて、雲の 上で ぷるぷる。ウインク。
 * 夜が あけて、空が ももいろ・だいだい・金色に（星は 消えて、山の 雪も 雲の 海も ももいろに）。
 * さいごは、とびらが しまって 白紙に もどる。うすく 消えて、下のページが見える。山の 名前の 字は 出さない（どこにでも ある 雪の 山）
 * v0.52.0（2026-12-15 ユーザー「22 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。140〜420：まん中に おり目が うかぶ。380〜1120：紙が 2 まいの とびらに なって 手前へ ひらく（かたむくほど くらく、手前の ふちは 少し 大きく）
 * - 560〜：星が 1 つずつ またたく。1000〜1800：山が 雲の 海から せり上がる（少し 行きすぎて もどる）。1800：てっぺんが きらっ
 * - 2050〜3450：たかが 左から 右へ 弧を えがいて とぶ。うしろに 8 色の にじ（とおるたびに ド … 高いド）
 * - 3550〜4450：たかが 右から もどってきて、左上で うかぶ。3700〜4410：なすびが 右から 3 回 はねて とまる（ぷるぷる）。4680：ウインク
 * - 4700〜5900：夜あけ。6000〜6700：とびらが しまる。6700〜7000：おり目が 消えて 白紙。6980〜7280：うすく 消えて、下のページが見える。7300 で終わり
 * - 動きを へらす 設定の 人（白紙の 演出の 部屋から 見たとき）には、ひらく・とぶ・はねる 動きを やめて、じわっと 出して じわっと 白紙に もどす
 *
 * 作り：
 * - 毎こま、道で ぬるだけ（裏の キャンバスは 使わない）。空は 横の 帯 12 まい（ドット絵の 空の ような だん）。色は 夜 と 朝の あいだを 時刻で まぜる
 * - 山は りんかく・かげの 面・雪・雪の かげ の 4 まいの 道（形は はじめに 1 回 計算）。せり上がりは ずらして ぬるだけ。雲の 海の 前に あるので、すそは かくれる
 * - にじは、8 本の だ円の おび（外が 赤 … 内が ピンク）。たかの しっぽの 所まで ぬる。たかは にじの まん中の だ円の 上を とぶ
 * - たか・なすびは、100 を 大きさの 単位に した 道で描いて、大きさ・向き・つぶれを 変えて 置く（ふちどりは、少し 太い 線を 先に 引いて から ぬる）
 * - ぼかしの filter・shadowBlur・大きな グラデーションは 使わない。動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、星・雲・雪の ふちが 少し変わる
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, lerp, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const CREASE: [number, number] = [140, 420]; // まん中の おり目が うかぶ
const OPEN: [number, number] = [380, 1120]; // とびらが ひらく
const STAR0 = 560; // 星（ここから 1 つずつ）
const RISE: [number, number] = [1000, 1800]; // 山が せり上がる
const ARC: [number, number] = [2050, 3450]; // たかが にじを えがく
const BACK: [number, number] = [3550, 4450]; // たかが もどってきて 空に うかぶ
const HOPS = [3700, 3990, 4230, 4410]; // なすびが はねる（3 回で とまる）
const WINK: [number, number] = [4680, 4980];
const DAWN: [number, number] = [4700, 5900]; // 夜あけ
const CLOSE: [number, number] = [6000, 6700]; // とびらが しまる
const FADE: [number, number] = [6980, 7280];
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];
const rgbOf = (hex: string): RGB => {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "fbfaf6", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixRGB = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const css = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
/** 夜の 色・朝の 色 の くみ */
const pair = (a: string, b: string): [RGB, RGB] => [rgbOf(a), rgbOf(b)];
const at = (p: [RGB, RGB], d: number) => css(mixRGB(p[0], p[1], d));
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
/** だ円を 道に 足す（前の 点と 線で つながないように、はじまりの 点へ とんでから） */
function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot));
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}
/** 点の ならび（x, y, x, y …）を 道に */
function poly(ctx: Ctx, p: readonly number[], close = true) {
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  if (close) ctx.closePath();
}

// 空の 帯（上 → 下）。夜 と 朝
const NIGHT = ["#070b26", "#0a1030", "#0d153a", "#111a44", "#15204d", "#1a2656", "#1f2c5f", "#243267", "#2a386e", "#303f76", "#37467d", "#3f4f85"].map(rgbOf);
const MORN = ["#262c6a", "#343478", "#463c86", "#5c448f", "#764c96", "#92549a", "#ae5d99", "#c86894", "#de788c", "#ee8c82", "#f7a67a", "#fcc47c"].map(rgbOf);
// 山・雪・雲の 海（夜・朝）
const MT_LIT = pair("#31408a", "#a3739f");
const MT_SHD = pair("#222b68", "#6e4d8e");
const SNOW = pair("#e3e9ff", "#ffe8d8");
const SNOW_SHD = pair("#a4b0e0", "#eab2c2");
const CL_BACK = pair("#283266", "#b57599");
const CL_BACK_HI = pair("#36427a", "#d08fa8");
const CL_FRONT = pair("#3a4682", "#e49cad");
const CL_FRONT_HI = pair("#56649f", "#ffd3c4");
// たか
const HK = { wingD: "#5b371d", wing: "#7d4b27", cov: "#a97540", body: "#8e5b30", belly: "#f4e4bf", beak: "#f2b53a", ink: "#24160d" };
// なすび
const EGG = { ink: "#2a1540", body: "#5d2e92", hi: "#8f64cf", calyx: "#43a052", stem: "#2f7a3a", cheek: "#ff9fc4" };
/** たかの つばさ（つけね → 前の ふち → 先の 4 本の 羽 → うしろの ふち。y は 上が マイナス） */
const WING = [8, -2, 6, -20, 0, -34, -10, -48, -14, -54, -18, -46, -24, -52, -26, -44, -32, -48, -31, -40, -38, -41, -30, -30, -20, -16, -12, -2];
const COVERT = [8, -2, 6, -20, 0, -34, -6, -30, -4, -16, -2, -2];
const TAIL = [-22, -2, -44, -9, -50, -2, -49, 6, -44, 10, -22, 5];
const BEAK = [31, -12, 40, -10, 41, -5, 38, -2, 37, -5, 32, -5];
const SEPALS = [
  [-7, -95, -10, -80, 0, -92],
  [1, -94, 4, -78, 11, -92],
  [12, -93, 20, -80, 22, -93],
  [19, -96, 29, -89, 23, -99],
];

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const tall = H >= W * 1.05;
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const paper = env.paper;
  const PAPER = rgbOf(paper);
  const R0 = rng((env.seed + 43) * 7919 + 577);
  let calm = false;
  try {
    calm = !mini && typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    calm = false;
  }
  const snap = (v: number) => Math.round(v * dpr) / dpr;

  // ── 1. 場所と 大きさ ──
  const HZ = H * (tall || mini ? 0.72 : 0.74); // 雲の 海の 上の ふち
  const MH = mini ? H * 0.36 : tall ? Math.min(H * 0.25, W * 0.6) : H * 0.34; // 山の 高さ（雲の 上に 出ている ぶん）
  const PX = W / 2;
  const PY = HZ - MH; // てっぺん
  const BASE = HZ + MH * 0.3; // すそ（雲の 下に かくれる）
  const TOTAL_H = BASE - PY;
  const MBX = MH * 2.1; // すその 半分の はば
  const PW = MH * 0.1; // てっぺんの 平らな ところ（半分）
  /** 山の ふちの 高さ（まん中からの きょり dx）。すそほど なだらか */
  const ridgeY = (dx: number) => {
    const a = Math.abs(dx);
    if (a <= PW) return PY + MH * 0.025 * (1 + Math.cos((Math.PI * a) / PW)) * 0.5;
    const s = Math.min(1, (a - PW) / (MBX - PW));
    return BASE - TOTAL_H * (1 - s) ** 1.7;
  };
  /** 高さ y での 山の 半分の はば */
  const halfAt = (y: number) => PW + (1 - clamp01((BASE - y) / TOTAL_H) ** (1 / 1.7)) * (MBX - PW);

  // 山の りんかく（左の すそ → てっぺん → 右の すそ）
  const NM = mini ? 28 : 64;
  const MT: number[] = [];
  for (let i = 0; i <= NM; i++) {
    const v = (i / NM) * 2 - 1;
    const dx = MBX * Math.sign(v) * Math.abs(v) ** 1.35;
    MT.push(PX + dx, ridgeY(dx));
  }
  const DEEP = H + MH * 2; // 下へ ずらしても 切れない ところ
  const MT_PATH = [...MT, PX + MBX, DEEP, PX - MBX, DEEP];
  // かげの 面（てっぺんの 少し 右から、2 回 おれる 線で 右の すそへ）
  const TOPX = PX + PW * 0.2;
  const TOPY = ridgeY(PW * 0.2);
  const RL = [TOPX, TOPY, lerp(TOPX, PX + MBX * 0.3, 0.45) + MBX * 0.03, lerp(TOPY, BASE, 0.45), lerp(TOPX, PX + MBX * 0.3, 0.75) - MBX * 0.015, lerp(TOPY, BASE, 0.75), PX + MBX * 0.3, BASE + MH * 0.4];
  const SHD_PATH: number[] = [TOPX, TOPY];
  for (let i = 0; i < MT.length; i += 2) if (MT[i] > TOPX) SHD_PATH.push(MT[i], MT[i + 1]);
  SHD_PATH.push(PX + MBX, DEEP, PX + MBX * 0.3, DEEP);
  for (let i = RL.length - 2; i >= 2; i -= 2) SHD_PATH.push(RL[i], RL[i + 1]);
  // 雪（てっぺんから 4 わり 弱。下の ふちは ぎざぎざ）
  const YS = PY + MH * 0.36;
  const HWS = halfAt(YS);
  const NT = mini ? 4 : 6;
  const ZZ: number[] = []; // 右 → 左
  for (let j = 1; j < 2 * NT; j++) {
    const x = PX + HWS - (HWS * j) / NT;
    const dep = j % 2 === 1 ? MH * (0.07 + 0.06 * R0()) : -MH * (0.01 + 0.02 * R0());
    ZZ.push(x, YS + dep);
  }
  const SNOW_PATH: number[] = [PX - HWS, YS];
  for (let i = 0; i < MT.length; i += 2) if (MT[i + 1] < YS && Math.abs(MT[i] - PX) < HWS) SNOW_PATH.push(MT[i], MT[i + 1]);
  SNOW_PATH.push(PX + HWS, YS, ...ZZ);
  // 雪の かげ（雪の うち、かげの 線より 右）
  const rlx = (y: number) => lerp(TOPX, RL[2], (y - TOPY) / (RL[3] - TOPY));
  const SNOW_SHD_PATH: number[] = [TOPX, TOPY];
  for (let i = 0; i < MT.length; i += 2) if (MT[i] > TOPX && MT[i + 1] < YS && MT[i] - PX < HWS) SNOW_SHD_PATH.push(MT[i], MT[i + 1]);
  SNOW_SHD_PATH.push(PX + HWS, YS);
  for (let j = 0; j < ZZ.length; j += 2) {
    if (ZZ[j] <= rlx(ZZ[j + 1])) break;
    SNOW_SHD_PATH.push(ZZ[j], ZZ[j + 1]);
  }
  {
    const ly = SNOW_SHD_PATH[SNOW_SHD_PATH.length - 1];
    SNOW_SHD_PATH.push(rlx(ly), ly);
  }

  // にじ（外が 赤 … 内が ピンク）。たかは まん中の だ円の 上を とぶ
  const RBW = S * (mini ? 0.03 : tall ? 0.024 : 0.022); // 1 色の はば
  const RCX = W / 2;
  const RCY = HZ + H * 0.02;
  const RY0 = RCY - PY + H * (mini ? 0.04 : 0.05) + 8 * RBW; // いちばん 外の たての 半径
  const RX0 = W / 2 + S * 0.3;
  const RTOP = RCY - RY0;
  const RXM = RX0 - 4 * RBW;
  const RYM = RY0 - 4 * RBW;

  // たか（L：つばさの 大きさの 目安）と なすび（EH：高さ）
  const L = S * (mini ? 0.26 : tall ? 0.2 : 0.17);
  const HOV_X = W * (tall ? 0.3 : 0.22);
  const HOV_Y = Math.max(L * 0.55, Math.min(RTOP * 0.5, H * 0.18));
  // 弧の はじめと おわり（画面の 外で たかが 見えなくなる 角度）
  const offA = (() => {
    const c = -(RCX + L * 0.75) / RXM;
    return c <= -1 ? Math.PI : TAU - Math.acos(c);
  })();
  const offB = 3 * Math.PI - offA;
  const EH = S * (mini ? 0.3 : tall ? 0.19 : 0.17);
  const EX = W * (tall ? 0.74 : 0.78);
  const EG = HZ + (H - HZ) * 0.3; // なすびが のる 雲の 高さ
  const EGG_X = [W + EH * 1.2, EX + EH * 1.9, EX + EH * 0.7, EX];
  const EGG_UP = [EH * 1.5, EH * 1.0, EH * 0.45];

  // 空の 帯（下ほど うすい だん）
  const NBAND = NIGHT.length;
  const BAND_Y = Array.from({ length: NBAND + 1 }, (_, i) => (i === NBAND ? HZ + 4 : snap(HZ * (i / NBAND) ** 0.85)));
  // 星
  const CELL = Math.max(1, Math.round(S * (mini ? 0.012 : 0.0065) * dpr)) / dpr;
  const STARS = Array.from({ length: mini ? 10 : tall ? 34 : 46 }, (_, i) => ({
    x: snap(W * R0()),
    y: snap(HZ * 0.9 * R0() ** 1.15),
    k: R0() < 0.2 ? 2 : 1,
    ph: TAU * R0(),
    per: 260 + 420 * R0(),
    t0: STAR0 + i * 22 + 90 * R0(),
    big: i < (mini ? 2 : 5),
  }));
  // 雲の 海（後ろの 列は 左へ、前の 列は 右へ ゆっくり）
  const CB_R = S * (mini ? 0.08 : 0.07);
  const CF_R = S * (mini ? 0.11 : 0.1);
  const CF_Y = HZ + (H - HZ) * 0.36;
  const row = (r: number, sp: number, y: number) => {
    const n = Math.ceil((W + 4 * sp) / sp);
    return { sp, span: n * sp, items: Array.from({ length: n }, (_, i) => ({ x: i * sp + sp * 0.3 * (R0() - 0.5), y: y + r * 0.35 * (R0() - 0.5), r: r * (0.8 + 0.4 * R0()) })) };
  };
  const ROW_B = row(CB_R, CB_R * 1.25, HZ);
  const ROW_F = row(CF_R, CF_R * 1.4, CF_Y);
  const VB = calm ? 0 : -S * 0.000012;
  const VF = calm ? 0 : S * 0.00002;
  // にじの きらきら（できあがってから）
  const SPARKS = Array.from({ length: mini ? 3 : 7 }, (_, i) => ({ a: lerp(offA + 0.15, offB - 0.15, (i + 0.5) / (mini ? 3 : 7)) + (R0() - 0.5) * 0.1, k: Math.floor(R0() * 8), ph: TAU * R0(), per: 170 + 150 * R0(), t0: ARC[1] + 80 + i * 90 }));

  // ── 2. 音 ──
  const notes: Note[] = [];
  notes.push({ t: CREASE[0] + 60, n: 24, kind: "box", v: 0.12 });
  if (!calm) notes.push({ t: OPEN[0] + 80, kind: "swish", v: 0.24 });
  [-12, -5, 0, 4].forEach((n, i) => notes.push({ t: OPEN[0] + 200 + i * 110, n, kind: "pluck", v: 0.15 }));
  [12, 16, 19, 14, 21, 24].forEach((n, i) => notes.push({ t: STAR0 + 140 + i * 95, n, kind: "box", v: 0.12 }));
  if (!calm) notes.push({ t: RISE[0] + 60, kind: "swish", v: 0.18 });
  [-12, -7, -5, 0].forEach((n, i) => notes.push({ t: RISE[0] + 150 + i * 140, n, kind: "pluck", v: 0.16 }));
  notes.push({ t: RISE[1], n: 12, kind: "bell", v: 0.3 });
  if (!calm) notes.push({ t: ARC[0] + 100, kind: "swish", v: 0.2 });
  for (let k = 0; k < 8; k++) {
    const tk = calm ? ARC[0] + k * 140 + 120 : ARC[0] + ((ARC[1] - ARC[0]) * (k + 0.5)) / 8;
    notes.push({ t: tk, n: SCALE[k], kind: "box", v: 0.44 });
    notes.push({ t: tk + 30, n: SCALE[k] + 12, kind: "bell", v: 0.12 });
  }
  // ピーヒョロロ
  [19, 14, 16, 14].forEach((n, i) => notes.push({ t: BACK[0] + 260 + [0, 170, 240, 310][i], n, kind: "chip", v: i ? 0.12 : 0.16 }));
  if (!calm) [7, 4, 0].forEach((n, i) => notes.push({ t: HOPS[i + 1], n, kind: "pop", v: 0.32 }));
  else notes.push({ t: HOPS[1], n: 4, kind: "pop", v: 0.26 });
  notes.push({ t: WINK[0] + 60, n: 24, kind: "chip", v: 0.14 });
  notes.push({ t: DAWN[0] + 200, n: 0, kind: "bell", v: 0.32 });
  [12, 16, 19, 24].forEach((n, i) => notes.push({ t: DAWN[0] + 400 + i * 150, n, kind: "box", v: 0.22 }));
  if (!calm) notes.push({ t: CLOSE[0] + 80, kind: "swish", v: 0.24 });
  [12, 7, 4, 0].forEach((n, i) => notes.push({ t: CLOSE[0] + 150 + i * 120, n, kind: "pluck", v: 0.15 }));
  notes.push({ t: CLOSE[1] + 20, n: 12, kind: "bell", v: 0.3 });

  // ── 3. 描く道具 ──
  const SHADE = rgbOf("#8a8fa8");
  const EDGE = css(mixRGB(PAPER, SHADE, 0.55));
  const LW = Math.max(1 / dpr, snap(S * 0.004));
  /** まん中の おり目 */
  const drawCrease = (ctx: Ctx, a: number) => {
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    ctx.fillStyle = EDGE;
    ctx.fillRect(snap(W / 2 - LW / 2), 0, LW, H);
    ctx.globalAlpha = a * 0.3;
    ctx.fillRect(snap(W / 2 + LW / 2), 0, snap(S * 0.014), H);
    ctx.globalAlpha = 1;
  };
  /** 2 まいの とびら（th：0 しまっている → 1 ひらききる） */
  const drawDoors = (ctx: Ctx, th: number) => {
    const a = (th * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const hw = (W / 2) * c;
    if (hw < 0.3) return;
    const dy = H * 0.05 * s; // 手前に くる ふちは 少し 大きく
    for (const side of [0, 1]) {
      const x0 = side ? W + 1 : -1;
      const x1 = side ? W - hw : hw;
      ctx.fillStyle = css(mixRGB(PAPER, SHADE, (side ? 0.38 : 0.22) * s));
      ctx.beginPath();
      ctx.moveTo(x0, -1);
      ctx.lineTo(x1, -dy - 1);
      ctx.lineTo(x1, H + dy + 1);
      ctx.lineTo(x0, H + 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = EDGE;
      ctx.fillRect(side ? x1 : x1 - LW, -dy - 1, LW, H + 2 * dy + 2);
    }
  };
  /** 空の 帯と 星 */
  const drawSky = (ctx: Ctx, t: number, d: number) => {
    for (let i = 0; i < NBAND; i++) {
      ctx.fillStyle = css(mixRGB(NIGHT[i], MORN[i], d));
      ctx.fillRect(0, BAND_Y[i], W, BAND_Y[i + 1] - BAND_Y[i] + 1 / dpr);
    }
    const sa = 1 - smooth(span(t, DAWN[0], DAWN[0] + 900));
    if (sa <= 0.01) return;
    ctx.fillStyle = "#fff6d8";
    for (const s of STARS) {
      const on = smooth(span(t, s.t0, s.t0 + 220));
      if (on <= 0) continue;
      const a = on * sa * (calm ? 0.85 : 0.55 + 0.45 * Math.sin(t / s.per + s.ph));
      if (a < 0.02) continue;
      ctx.globalAlpha = a;
      if (s.big) twinkle(ctx, s.x, s.y, CELL * (2.2 + 1.4 * (calm ? 0.5 : 0.5 + 0.5 * Math.sin(t / s.per + s.ph))));
      else ctx.fillRect(s.x, s.y, CELL * s.k, CELL * s.k);
    }
    ctx.globalAlpha = 1;
  };
  /** にじ（th：ここまで ぬる 角度。al：色ごとの こさ） */
  const drawRainbow = (ctx: Ctx, th: number, al: (k: number) => number) => {
    if (th <= Math.PI + 0.001) return;
    for (let k = 0; k < 8; k++) {
      const a = al(k);
      if (a <= 0.01) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = dyes[k];
      ctx.beginPath();
      ctx.ellipse(RCX, RCY, RX0 - k * RBW, RY0 - k * RBW, 0, Math.PI, th, false);
      ctx.ellipse(RCX, RCY, RX0 - (k + 1) * RBW + 0.4, RY0 - (k + 1) * RBW + 0.4, 0, th, Math.PI, true);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  const drawMountain = (ctx: Ctx, dy: number, d: number, a: number) => {
    ctx.save();
    ctx.translate(0, dy);
    ctx.globalAlpha = a;
    const parts: [readonly number[], [RGB, RGB]][] = [
      [MT_PATH, MT_LIT],
      [SHD_PATH, MT_SHD],
      [SNOW_PATH, SNOW],
      [SNOW_SHD_PATH, SNOW_SHD],
    ];
    for (const [p, c] of parts) {
      ctx.fillStyle = at(c, d);
      ctx.beginPath();
      poly(ctx, p);
      ctx.fill();
    }
    ctx.restore();
  };
  /** 雲の 1 列（まる → 上に 明るい まる） */
  const cloudRow = (ctx: Ctx, r: ReturnType<typeof row>, off: number, base: string, hi: string) => {
    const pos = (x: number) => (((x + off) % r.span) + r.span) % r.span - 2 * r.sp;
    ctx.fillStyle = base;
    ctx.beginPath();
    for (const c of r.items) oval(ctx, pos(c.x), c.y, c.r, c.r);
    ctx.fill();
    ctx.fillStyle = hi;
    ctx.beginPath();
    for (const c of r.items) oval(ctx, pos(c.x) - c.r * 0.12, c.y - c.r * 0.2, c.r * 0.78, c.r * 0.72);
    ctx.fill();
  };
  const drawClouds = (ctx: Ctx, t: number, d: number) => {
    ctx.fillStyle = at(CL_BACK, d);
    ctx.fillRect(0, HZ, W, H - HZ);
    cloudRow(ctx, ROW_B, VB * t, at(CL_BACK, d), at(CL_BACK_HI, d));
    ctx.fillStyle = at(CL_FRONT, d);
    ctx.fillRect(0, CF_Y, W, H - CF_Y);
    cloudRow(ctx, ROW_F, VF * t, at(CL_FRONT, d), at(CL_FRONT_HI, d));
  };

  /** たか（face：1 右むき・-1 左むき。e：つばさの 上がりぐあい） */
  const drawHawk = (ctx: Ctx, x: number, y: number, face: number, ang: number, e: number, al: number) => {
    if (al <= 0.01) return;
    const k = L / 100;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(face * k, k);
    ctx.rotate(ang);
    ctx.globalAlpha = al;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = HK.ink;
    ctx.lineWidth = mini ? 5 : 3.4;
    const wing = (dx: number, sc: number, pts: readonly number[]) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const px = dx + pts[i] * sc;
        const py = pts[i + 1] * sc * e;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.closePath();
    };
    // 向こうの つばさ
    wing(10, 0.86, WING);
    ctx.stroke();
    ctx.fillStyle = HK.wingD;
    ctx.fill();
    // ふちどり（しっぽ・体・頭・くちばし を まとめて）→ ぬる
    ctx.beginPath();
    poly(ctx, TAIL);
    oval(ctx, 0, 0, 27, 11.5, -0.06);
    oval(ctx, 24, -8, 11, 11);
    poly(ctx, BEAK);
    ctx.stroke();
    ctx.fillStyle = HK.wing;
    ctx.beginPath();
    poly(ctx, TAIL);
    ctx.fill();
    ctx.fillStyle = HK.body;
    ctx.beginPath();
    oval(ctx, 0, 0, 27, 11.5, -0.06);
    oval(ctx, 24, -8, 11, 11);
    ctx.fill();
    ctx.fillStyle = HK.belly;
    ctx.beginPath();
    oval(ctx, 3, 5, 19, 5.5, -0.06);
    oval(ctx, 28, -4, 6.5, 4);
    ctx.fill();
    ctx.fillStyle = HK.beak;
    ctx.beginPath();
    poly(ctx, BEAK);
    ctx.fill();
    ctx.fillStyle = HK.ink;
    ctx.beginPath();
    oval(ctx, 26.5, -11, 3.4, 3.4);
    ctx.fill();
    if (!mini) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      oval(ctx, 27.6, -12.2, 1.1, 1.1);
      ctx.fill();
    }
    // 手前の つばさ
    wing(0, 1, WING);
    ctx.stroke();
    ctx.fillStyle = HK.wing;
    ctx.fill();
    wing(0, 1, COVERT);
    ctx.fillStyle = HK.cov;
    ctx.fill();
    ctx.restore();
  };
  /** たかの いる所（x, y, 向き, かたむき, つばさ, こさ） */
  const HAWK = { x: 0, y: 0, face: 1, ang: 0, e: 1, al: 0 };
  const hawkAt = (t: number) => {
    HAWK.al = 0;
    if (calm) {
      HAWK.al = smooth(span(t, ARC[1] - 300, ARC[1] + 300));
      HAWK.x = HOV_X;
      HAWK.y = HOV_Y;
      HAWK.face = -1;
      HAWK.ang = 0;
      HAWK.e = 1;
      return;
    }
    if (t < ARC[0]) return;
    if (t <= ARC[1]) {
      const th = lerp(offA, offB, span(t, ARC[0], ARC[1]));
      HAWK.x = RCX + RXM * Math.cos(th);
      HAWK.y = RCY + RYM * Math.sin(th);
      HAWK.face = 1;
      HAWK.ang = Math.atan2(RYM * Math.cos(th), -RXM * Math.sin(th)) * 0.85;
      const u = t - ARC[0];
      HAWK.e = u < 420 ? 0.68 + 0.32 * Math.cos(u / 34) : 1; // はじめに 2 回 はばたいて、あとは すーっと
      HAWK.al = 1;
      return;
    }
    if (t < BACK[0]) return;
    const pos = (tt: number): [number, number] => {
      if (tt >= BACK[1]) {
        const q = tt - BACK[1];
        return [HOV_X + L * 0.12 * Math.sin(q / 620), HOV_Y + L * 0.06 * Math.sin(q / 330)];
      }
      const u = easeOut(span(tt, BACK[0], BACK[1]), 2.2);
      return [lerp(W + L * 0.8, HOV_X, u), lerp(HOV_Y + L * 0.9, HOV_Y, u) - Math.sin(Math.PI * u) * L * 0.6];
    };
    const [x, y] = pos(t);
    const [x2, y2] = pos(t + 16);
    HAWK.x = x;
    HAWK.y = y;
    HAWK.face = -1;
    HAWK.ang = Math.atan2(y2 - y, Math.max(0.5, Math.abs(x2 - x))) * 0.7;
    HAWK.e = t < BACK[1] ? 0.62 + 0.38 * Math.cos(t / 70) : 0.8 + 0.2 * Math.cos(t / 150);
    HAWK.al = 1;
  };

  /** なすび（x, y：下の まん中。sx, sy：つぶれ。face：0 にこにこ・1 とんでる・2 ぎゅっ・3 ウインク） */
  const drawEgg = (ctx: Ctx, x: number, y: number, sx: number, sy: number, rot: number, face: number, al: number) => {
    if (al <= 0.01) return;
    const k = EH / 100;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(k * sx, k * sy);
    ctx.globalAlpha = al;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    // へた の じく（体の うしろ）
    ctx.strokeStyle = EGG.ink;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(9, -96);
    ctx.quadraticCurveTo(10, -108, 16, -113);
    ctx.stroke();
    ctx.strokeStyle = EGG.stem;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    // 体（ふちどり → むらさき）
    ctx.fillStyle = EGG.ink;
    ctx.beginPath();
    oval(ctx, 0, -40, 44, 44);
    oval(ctx, 5, -72, 28, 30, 0.18);
    ctx.fill();
    ctx.fillStyle = EGG.body;
    ctx.beginPath();
    oval(ctx, 0, -40, 40, 40);
    oval(ctx, 5, -72, 24, 26, 0.18);
    ctx.fill();
    ctx.fillStyle = EGG.hi;
    ctx.beginPath();
    oval(ctx, -19, -47, 7, 15, 0.35);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    oval(ctx, -21, -63, 3, 3.6);
    ctx.fill();
    // へた
    ctx.strokeStyle = EGG.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    oval(ctx, 8, -95, 16, 6.5, 0.1);
    for (const sp of SEPALS) poly(ctx, sp);
    ctx.stroke();
    ctx.fillStyle = EGG.calyx;
    ctx.fill();
    // かお
    ctx.fillStyle = EGG.cheek;
    ctx.beginPath();
    oval(ctx, -19, -28, 6, 3.4);
    oval(ctx, 23, -28, 6, 3.4);
    ctx.fill();
    ctx.fillStyle = EGG.ink;
    ctx.strokeStyle = EGG.ink;
    ctx.lineWidth = 3;
    const eye = (ex: number) => {
      ctx.beginPath();
      oval(ctx, ex, -37, 3.6, 4.8);
      ctx.fill();
      if (!mini) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        oval(ctx, ex + 1, -39, 1.3, 1.3);
        ctx.fill();
        ctx.fillStyle = EGG.ink;
      }
    };
    if (face === 2) {
      ctx.beginPath();
      poly(ctx, [-13, -41, -7, -37, -13, -33], false);
      poly(ctx, [16, -41, 10, -37, 16, -33], false);
      ctx.stroke();
    } else {
      eye(-10);
      if (face === 3) {
        ctx.beginPath();
        poly(ctx, [9, -35, 13, -40, 17, -35], false);
        ctx.stroke();
      } else eye(13);
    }
    ctx.beginPath();
    if (face === 1) {
      oval(ctx, 2, -27, 3.2, 4.2);
      ctx.fill();
    } else if (face === 2) {
      ctx.moveTo(-4, -30);
      ctx.ellipse(2, -30, 6, 5, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.arc(2, -32, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  };
  /** なすびの いる所 */
  const EGGS = { x: 0, y: 0, sx: 1, sy: 1, rot: 0, face: 0, up: 0, al: 0 };
  const eggAt = (t: number) => {
    EGGS.al = 0;
    EGGS.sx = 1;
    EGGS.sy = 1;
    EGGS.rot = 0;
    EGGS.up = 0;
    EGGS.face = t >= WINK[0] && t < WINK[1] ? 3 : 0;
    if (calm) {
      EGGS.al = smooth(span(t, HOPS[0], HOPS[3]));
      EGGS.x = EX;
      EGGS.y = EG;
      return;
    }
    if (t < HOPS[0]) return;
    EGGS.al = 1;
    if (t < HOPS[3]) {
      const h = t < HOPS[1] ? 0 : t < HOPS[2] ? 1 : 2;
      const u = span(t, HOPS[h], HOPS[h + 1]);
      EGGS.x = lerp(EGG_X[h], EGG_X[h + 1], u);
      EGGS.up = EGG_UP[h] * 4 * u * (1 - u);
      EGGS.y = EG - EGGS.up;
      // とんでいる あいだは たてに のびる。はねた すぐあとは ぎゅっ
      const st = 0.12 * Math.abs(1 - 2 * u);
      const tau = t - HOPS[h];
      const q = h > 0 ? 0.3 * Math.exp(-tau / 55) : 0;
      EGGS.sx = 1 - st * 0.6 + q;
      EGGS.sy = 1 + st - q;
      EGGS.rot = -0.22 * Math.sin(Math.PI * u);
      EGGS.face = h > 0 && tau < 90 ? 2 : 1;
      return;
    }
    // とまって ぷるぷる
    const tau = t - HOPS[3];
    const q = 0.32 * Math.exp(-tau / 140) * Math.cos(tau / 48);
    EGGS.x = EX;
    EGGS.y = EG;
    EGGS.sx = 1 + q;
    EGGS.sy = 1 - q;
    EGGS.rot = 0.16 * Math.exp(-tau / 260) * Math.sin(tau / 70);
    if (tau < 200) EGGS.face = 2;
  };

  return {
    end: END,
    // カードの見本：にじ・空に うかぶ たか・なすび・ももいろに なりはじめた 空
    preview: 5200,
    notes,
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      if (t >= END) {
        ctx.clearRect(0, 0, W, H);
        return;
      }
      // しまっている あいだは 白紙（はじめは おり目が うかぶ。さいごは おり目が 消えて、うすく 消える）
      if (t <= OPEN[0] || t >= CLOSE[1]) {
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, W, H);
        if (!calm) drawCrease(ctx, t <= OPEN[0] ? smooth(span(t, CREASE[0], CREASE[1])) : 1 - smooth(span(t, CLOSE[1] + 60, CLOSE[1] + 300)));
        const fade = smooth(span(t, FADE[0], FADE[1]));
        if (fade > 0) {
          ctx.globalCompositeOperation = "destination-out";
          ctx.globalAlpha = fade;
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, W, H);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
        }
        return;
      }
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      const d = smooth(span(t, DAWN[0], DAWN[1]));
      drawSky(ctx, t, d);
      // ── にじ ──
      if (calm) {
        drawRainbow(ctx, TAU, (k) => smooth(span(t, ARC[0] + k * 140, ARC[0] + k * 140 + 320)));
      } else if (t >= ARC[0]) {
        let th = TAU;
        if (t < ARC[1]) {
          const hth = lerp(offA, offB, span(t, ARC[0], ARC[1]));
          // たかの しっぽの 所まで
          th = hth - (L * 0.4) / Math.max(1, Math.hypot(RXM * Math.sin(hth), RYM * Math.cos(hth)));
        }
        drawRainbow(ctx, th, () => 1);
      }
      // ── 山（雲の 海から せり上がる）──
      if (t >= RISE[0]) {
        const rise = calm ? 0 : (1 - easeBack(span(t, RISE[0], RISE[1]))) * MH * 1.35;
        drawMountain(ctx, rise, d, calm ? smooth(span(t, RISE[0], RISE[1])) : 1);
        // てっぺんが きらっ
        const e = span(t, RISE[1] - 120, RISE[1] + 420);
        if (e > 0 && e < 1) {
          ctx.fillStyle = "#ffffff";
          twinkle(ctx, PX - PW * 0.4, PY + rise - MH * 0.02, S * 0.05 * Math.sin(Math.PI * e));
          if (!mini) {
            twinkle(ctx, PX + PW * 1.6, PY + rise + MH * 0.08, S * 0.022 * Math.sin(Math.PI * clamp01(e * 1.4 - 0.2)));
            twinkle(ctx, PX - PW * 2.2, PY + rise + MH * 0.14, S * 0.018 * Math.sin(Math.PI * clamp01(e * 1.4 - 0.4)));
          }
        }
      }
      // ── 雲の 海 ──
      drawClouds(ctx, t, d);
      // ── なすび（雲の 上の かげ → なすび）──
      eggAt(t);
      if (EGGS.al > 0.01) {
        const up = clamp01(EGGS.up / (EH * 1.5));
        ctx.globalAlpha = EGGS.al * 0.35 * (1 - 0.5 * up);
        ctx.fillStyle = at(CL_BACK, d);
        ctx.beginPath();
        oval(ctx, EGGS.x, EG + EH * 0.02, EH * 0.42 * (1 - 0.4 * up), EH * 0.08 * (1 - 0.4 * up));
        ctx.fill();
        ctx.globalAlpha = 1;
        drawEgg(ctx, EGGS.x, EGGS.y, EGGS.sx, EGGS.sy, EGGS.rot, EGGS.face, EGGS.al);
      }
      // ── たか ──
      hawkAt(t);
      drawHawk(ctx, HAWK.x, HAWK.y, HAWK.face, HAWK.ang, HAWK.e, HAWK.al);
      // ── にじの きらきら ──
      if (t > ARC[1] && !mini) {
        ctx.fillStyle = "#ffffff";
        for (const s of SPARKS) {
          const on = smooth(span(t, s.t0, s.t0 + 200));
          if (on <= 0) continue;
          const r = RBW * 1.3 * on * (calm ? 0.6 : (0.5 + 0.5 * Math.sin(t / s.per + s.ph)) ** 2);
          const rx = RX0 - (s.k + 0.5) * RBW;
          const ry = RY0 - (s.k + 0.5) * RBW;
          twinkle(ctx, RCX + rx * Math.cos(s.a), RCY + ry * Math.sin(s.a), r);
        }
      }
      // ── とびら（動きを へらすときは、紙を うすく かさねる）──
      if (calm) {
        const p = Math.max(1 - smooth(span(t, OPEN[0], OPEN[1])), smooth(span(t, CLOSE[0], CLOSE[1])));
        if (p > 0.003) {
          ctx.globalAlpha = p;
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = 1;
        }
      } else {
        const th = easeInOut(span(t, OPEN[0], OPEN[1])) * (1 - easeInOut(span(t, CLOSE[0], CLOSE[1])));
        if (th < 0.999) drawDoors(ctx, th);
      }
    },
  };
};
