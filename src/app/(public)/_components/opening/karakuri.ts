/*
 * おまけの演出「からくりどけい」：画面いっぱいの白紙に、とけいの塔の「おり線」が うかんで、紙が 下の だんから 1 だんずつ ぱたんと おき上がる
 * （台 → はぐるまの へや → にんぎょうの ぶたい → とけい → やね → かねの やぐら）。おき上がった紙に、木と紙の色が つく。
 * はぐるまの へやは、紙を やぶったような まど。中で はぐるまが回り、ふりこが ゆれて「チク タク」。
 * はりが くるくる回って 12 時に なると、かねが「カーン」。ぶたいの 小さな とびらが ひらいて、白い紙の にんぎょうが 1 人ずつ 出てくる。
 * じぶんの所に つくと、小さな かねを ならして（ドレミファソラシド）、くるっと回ると バンダナの色に なる（赤 … むらさき。さいごの 1 人は しろ。かねは ピンクの 高いド）。
 * みんなで チリリン と ならして ぴょん。左の とびらへ 帰っていく（しろは さいごに ふりかえって、手を ふる）。
 * さいごは、文字ばんが まどのように 2 まいに ひらいて、まどの中へ 近づいていくと、下のページが見える。
 * v0.50.0（2026-12-10 ユーザー「20 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜480：塔の形の おり線（点線）が うかぶ
 * - 420〜：165 ミリ秒ごとに 1 だん、紙が おり線から おき上がって（少し行きすぎて もどる）、色が つく。6 だんで 1660 ごろ できあがり
 * - 1250〜：ふりこ。550 ミリ秒ごとに チク・タク（はぐるまも 1 こまずつ）。1750〜2500：はりが くるくる（はぐるまも 速く）。2540：カーン
 * - 2660〜2860：とびらが ひらく。2760〜：にんぎょうが 右の とびらから 1 人ずつ。3600〜：160 ミリ秒ごとに ド … 高いド（つくと ならして、くるっと回って 色に）
 * - 4950：みんなで チリリン・ぴょん。5200〜：左の とびらへ。しろは とびらの前で ふりかえって 手を ふる（5570〜5830）。とびらが しまる
 * - 5960〜6360：文字ばんが 2 まいの まどに ひらいて（8 色の 紙ふぶき）、下のページが見える。6200〜7100：まどの中へ 近づいて（大きくして）、うすく消える。7150 で終わり
 * - 横に広い画面では、やねの はしから 画面の はしへ、8 色の 旗の ひも（やねに 色が つくと 出る）
 *
 * 作り：
 * - 塔は、はじめに 1 まいの絵にしておく（TOWER。かげ・木・紙・文字ばん・ぶたい・やぶれた まどの おく）。
 *   おき上がるときは、TOWER を だんごとの 横の帯に切って（切る所は 整数の点）、帯の下の はしを じくに、たてに のばして置く。はじめは 白い紙の形（道で ぬる）で、色の帯を だんだん こく重ねる
 * - 毎こま描くのは：はぐるま（歯の形の道を 回して ぬる。やぶれた まどで 切る）・ふりこ・とびら・かね・はり・にんぎょう・ぶたいの ふち・字
 * - にんぎょうは、しろと同じ ドット絵（服と バンダナの色だけ ちがう）。紙の にんぎょうらしく 1 マスの 白い ふち。8 人 × 5 つの かっこう（歩く 2・立つ・ばんざい・うら）を 1 まいに ならべておく
 * - さいごは、文字ばんの丸を destination-out で あけて（まどが 大きく なったら、まどの 外だけに 描く clip に 切りかえる。消す所が 広いと 重いので）、文字ばんの絵（FACE）を 左右の半分に切って、ちょうつがいの まわりに 回して置く。近づくときは 全体を 大きくして置くだけ
 * - 塔の絵は、ふだんは 画面の点の 1:1 で置く（大きさを 変えて置くと、同じ大きさでも 何倍も 重い）
 * - ぼかしの filter・shadowBlur は使わない。動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、やぶれた まどの形が少し変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, lerp, mixHex, rng, SCALE, smooth, span } from "./util";

const END = 7150;
const DASH: [number, number] = [150, 480]; // おり線が うかぶ
const POP0 = 420; // 下の だんから、紙が おき上がる
const POP_GAP = 165;
const POP_LEN = 380;
const TINT = 170; // おき上がりはじめてから、色が つきはじめるまで
const TINT_LEN = 230;
const TICK0 = 1250; // ふりこ
const TICK_GAP = 550; // チク・タク
const SPIN: [number, number] = [1750, 2500]; // はりが くるくる
const BONG = 2540; // カーン
const DOORS: [number, number] = [2660, 2860]; // とびらが ひらく
const RING0 = 3600; // ド（ここから RING_GAP ごとに 1 人ずつ）
const RING_GAP = 160;
const ARR = 70; // じぶんの所に ついてから、ならすまで
const TURN = 320; // くるっと回る
const ALL = 4950; // みんなで チリリン・ぴょん
const MARCH = 5200; // 左の とびらへ
const WAVE = 260; // しろが ふりかえって 手を ふる
const OPEN: [number, number] = [5960, 6360]; // 文字ばんが ひらく
const ZOOM: [number, number] = [6200, 7100]; // まどの中へ
const TAU = Math.PI * 2;
const INK = "#1f2547";
const WOOD = "#b07a44";
const WOOD_L = "#d3a46b";
const WOOD_D = "#7a4f2a";
const WOOD_K = "#4a2e1a";
const BRASS = "#e8b84a";
const BRASS_D = "#b08427";
const CREAM = "#fff6e4";
const SHU = "#cc5a3c"; // しゅいろ（やね）
const SHU_D = "#9c3e27";
const NIGHT = "#2c3166"; // ぶたいの おく
const DOOR_IN = "#161936";

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];

/* しろのドット絵（kazaguruma.ts などと同じ形。c・C はバンダナ、P はほっぺ。b・d は服：しろは白、にんぎょうは 色） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE_R = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkbbbbbbbbbbkk.", "....kbbbbbbbbbbk..", "....kddddddddddk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
const YAY = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kbbbbbbbbbbk..", "....kddddddddddk..", "....kkkkkkkkkkkk.."];
/** 0・1 歩く・2 立つ・3 ばんざい（4 は うら：立つ形の 白い紙） */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE_R, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE_R, ...BODY, ...LEGS_B],
  [...HEAD, ...TAIL_A, ...FACE_R, ...BODY, ...LEGS],
  [...HEAD, ...YAY, ...LEGS],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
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
/** 上が まるい とびらの形（x0〜x1・上 y0・下 y1） */
function arch(P: Path2D | Ctx, x0: number, x1: number, y0: number, y1: number) {
  const r = (x1 - x0) / 2;
  P.moveTo(x0, y1);
  P.lineTo(x0, y0 + r);
  P.arc(x0 + r, y0 + r, r, Math.PI, TAU);
  P.lineTo(x1, y1);
  P.closePath();
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const q = dpr;
  const dyes = env.dyes;
  const R0 = rng((env.seed + 23) * 7477 + 613);
  const font = mini ? env.font : env.pixelFont;
  try {
    void document.fonts?.load?.(`20px ${font}`, "チクタクカーン").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 大きさ（塔のはば 100u。たてに長い画面では、はぐるまの へやを 長くして ふりこを入れる）──
  let u: number;
  let B = 40; // はぐるまの へやの 高さ（u）
  // カードの見本は、やねの 下から ぶたいまで（にんぎょうが 見えるように 大きめ）
  if (mini) u = Math.min((W * 0.95) / 116, (H * 0.95) / 112);
  else {
    const uw = (W * 0.95) / 116;
    B = 40 + Math.max(0, Math.min(18, (H * 0.92) / uw - 204));
    u = Math.min(uw, (H * 0.92) / (164 + B));
  }
  const Y_CLK = 48.5; // とけいの へや
  const Y_STG = 112; // ぶたい
  const Y_RAIL = 144; // にんぎょうの 足
  const Y_BODY = 150; // はぐるまの へや
  const Y_BASE = Y_BODY + B; // 台
  const Y_END = Y_BASE + 14;
  const OX = (W - 100 * u) / 2;
  const OY = mini ? H * 0.02 - 38 * u : (H - (Y_END + 2) * u) / 2 + 1 * u;
  // 文字ばん
  const FC: [number, number] = [50, 80.3];
  const RF = 22.5;
  // 画面の点（CSS）
  const X = (x: number) => OX + x * u;
  const Y = (y: number) => OY + y * u;

  // ── 2. 塔の形 ──
  const roofPath = () => {
    const P = new Path2D();
    P.moveTo(-8, 47);
    P.quadraticCurveTo(22, 45, 50, 23);
    P.quadraticCurveTo(78, 45, 108, 47);
    P.lineTo(108, 48.5);
    P.lineTo(-8, 48.5);
    P.closePath();
    return P;
  };
  const rectP = (x: number, y: number, w: number, h: number) => {
    const P = new Path2D();
    P.rect(x, y, w, h);
    return P;
  };
  // だん（0 やぐら・1 やね・2 とけい・3 ぶたい・4 はぐるま・5 台）の上下と、白い紙の形
  const BT = [-2, 24, Y_CLK, Y_STG, Y_BODY, Y_BASE];
  const BB = [24, Y_CLK, Y_STG, Y_BODY, Y_BASE, Y_END + 4];
  const BELF = new Path2D();
  BELF.moveTo(33, 9.5);
  BELF.lineTo(50, 1);
  BELF.lineTo(67, 9.5);
  BELF.closePath();
  BELF.rect(37.5, 9, 25, 15);
  const CLK_SH = rectP(4, Y_CLK, 92, Y_STG - Y_CLK);
  CLK_SH.moveTo(FC[0] + RF + 4, FC[1]);
  CLK_SH.arc(FC[0], FC[1], RF + 4, 0, TAU);
  const BAND_SH: Path2D[] = [BELF, roofPath(), CLK_SH, rectP(-2, Y_STG, 104, Y_BODY - Y_STG), rectP(6, Y_BODY, 88, B), rectP(-4, Y_BASE, 108, 14)];
  const SIL = new Path2D();
  for (const P of BAND_SH) SIL.addPath(P);
  // やぶれた まど（はぐるまの へや）
  const WX0 = 14;
  const WX1 = 86;
  const WY0 = Y_BODY + 6;
  const WY1 = Y_BASE - 6;
  const WIN = new Path2D();
  {
    const pts: number[] = [];
    const side = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
      const L = Math.hypot(bx - ax, by - ay);
      const n = Math.max(3, Math.round(L / (mini ? 6 : 3)));
      for (let i = 0; i < n; i++) {
        const e = i / n;
        const j = (R0() - 0.5) * 1.8 + (i % 2 ? 0.5 : -0.3);
        pts.push(lerp(ax, bx, e) + nx * j, lerp(ay, by, e) + ny * j);
      }
    };
    side(WX0 + 2, WY0, WX1 - 2, WY0, 0, 1);
    side(WX1, WY0 + 2, WX1, WY1 - 2, -1, 0);
    side(WX1 - 2, WY1, WX0 + 2, WY1, 0, -1);
    side(WX0, WY1 - 2, WX0, WY0 + 2, 1, 0);
    WIN.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) WIN.lineTo(pts[i], pts[i + 1]);
    WIN.closePath();
  }
  const DOOR_L: [number, number] = [3.5, 16.5];
  const DOOR_R: [number, number] = [83.5, 96.5];
  const DOOR_Y: [number, number] = [120, Y_RAIL];

  // ── 3. 塔の絵（TOWER）。画面の点の 整数ばいに合わせて置く ──
  const TX0 = Math.floor((OX - 12 * u) * q) / q;
  const TY0 = Math.floor((OY - 3 * u) * q) / q;
  const TWc = Math.ceil((124 * u + 2) * q);
  const THc = Math.ceil(((Y_END + 9) * u + 2) * q);
  const TOWER = canvas(TWc, THc);
  /** u の y を、TOWER の行（整数）に */
  const rowOf = (y: number) => Math.max(0, Math.min(THc, Math.round((OY + y * u - TY0) * q)));
  {
    const x = TOWER.getContext("2d");
    if (x) {
      x.setTransform(u * q, 0, 0, u * q, (OX - TX0) * q, (OY - TY0) * q);
      x.lineJoin = "round";
      x.lineCap = "round";
      const box = (bx: number, by: number, bw: number, bh: number, fill: string, lw = 0.7) => {
        x.fillStyle = fill;
        x.fillRect(bx, by, bw, bh);
        x.lineWidth = lw;
        x.strokeStyle = INK;
        x.strokeRect(bx, by, bw, bh);
      };
      // かげ（紙の塔が、うしろの紙に落とす）
      x.save();
      x.translate(2.6, 2.2);
      x.fillStyle = "rgba(31,37,71,0.11)";
      x.fill(SIL);
      x.restore();
      // 台
      box(1, Y_BASE, 98, 6, WOOD_D);
      box(-4, Y_BASE + 6, 108, 8, WOOD);
      x.fillStyle = "rgba(255,255,255,0.25)";
      x.fillRect(-3.4, Y_BASE + 6.6, 106.8, 1.2);
      for (let i = 0; i < 6; i++) {
        x.beginPath();
        x.arc(8 + i * 16.8, Y_BASE + 10.2, 1.1, 0, TAU);
        x.fillStyle = BRASS;
        x.fill();
      }
      // はぐるまの へや（木のわく・紙・やぶれた まどの おく）
      box(6, Y_BODY, 88, B, WOOD);
      box(10, Y_BODY + 3, 80, B - 6, CREAM, 0.5);
      x.fillStyle = "#3a2a22";
      x.fill(WIN);
      x.save();
      x.clip(WIN);
      x.strokeStyle = "rgba(255,255,255,0.05)";
      x.lineWidth = 0.6;
      for (let gx = WX0 + 3; gx < WX1; gx += 4.5) {
        x.beginPath();
        x.moveTo(gx, WY0);
        x.lineTo(gx + 1.2, WY1);
        x.stroke();
      }
      x.restore();
      // ぶたい（おくは夜空の色に 金の星。上に しゅいろの まく）
      box(2, Y_STG, 96, Y_RAIL - Y_STG, NIGHT, 0.6);
      for (let i = 0; i < 9; i++) {
        const sx = 22 + ((i * 37) % 56) + (i % 2) * 3;
        const sy = 122 + ((i * 11) % 17);
        x.fillStyle = i % 3 ? "rgba(255,226,150,0.75)" : "rgba(255,255,255,0.6)";
        twinkle(x, sx, sy, i % 3 ? 1.3 : 0.9);
      }
      for (const [a, b] of [DOOR_L, DOOR_R]) {
        x.beginPath();
        arch(x, a, b, DOOR_Y[0], DOOR_Y[1]);
        x.fillStyle = DOOR_IN;
        x.fill();
        x.lineWidth = 1.6;
        x.strokeStyle = WOOD_L;
        x.stroke();
        x.lineWidth = 0.45;
        x.strokeStyle = INK;
        x.stroke();
      }
      // まく（ぎざぎざの すそ）
      x.beginPath();
      x.moveTo(2, Y_STG);
      x.lineTo(98, Y_STG);
      x.lineTo(98, Y_STG + 4);
      const nsc = 12;
      for (let i = 0; i < nsc; i++) {
        const xa = 98 - (96 * i) / nsc;
        const xb = 98 - (96 * (i + 1)) / nsc;
        x.quadraticCurveTo((xa + xb) / 2, Y_STG + 9, xb, Y_STG + 4);
      }
      x.closePath();
      x.fillStyle = SHU;
      x.fill();
      x.lineWidth = 0.5;
      x.strokeStyle = INK;
      x.stroke();
      x.fillStyle = BRASS;
      x.fillRect(2, Y_STG + 1.6, 96, 1);
      box(0, Y_STG, 3, Y_RAIL - Y_STG, WOOD, 0.5);
      box(97, Y_STG, 3, Y_RAIL - Y_STG, WOOD, 0.5);
      // レール（にんぎょうが立つ 木の たな）
      box(-2, Y_RAIL, 104, 4.5, WOOD_L, 0.6);
      x.fillStyle = "rgba(255,255,255,0.35)";
      x.fillRect(-1.5, Y_RAIL + 0.5, 103, 0.9);
      x.fillStyle = "rgba(31,37,71,0.18)";
      x.fillRect(-2, Y_RAIL + 4.5, 104, 1.5);
      // とけいの へや（木のわく・紙・文字ばん）
      box(4, Y_CLK, 92, Y_STG - Y_CLK, WOOD);
      box(8, Y_CLK + 3.5, 84, Y_STG - Y_CLK - 6.5, CREAM, 0.5);
      for (const [cx, cy] of [
        [14, 56],
        [86, 56],
        [14, 105],
        [86, 105],
      ]) {
        for (let k = 0; k < 4; k++) {
          x.beginPath();
          x.arc(cx + Math.cos((k * TAU) / 4) * 1.6, cy + Math.sin((k * TAU) / 4) * 1.6, 1.3, 0, TAU);
          x.fillStyle = dyes[(k + (cx > 50 ? 2 : 0) + (cy > 80 ? 4 : 0)) % 8];
          x.fill();
        }
        x.beginPath();
        x.arc(cx, cy, 0.9, 0, TAU);
        x.fillStyle = BRASS;
        x.fill();
      }
      x.beginPath();
      x.arc(FC[0], FC[1], RF + 4, 0, TAU);
      x.fillStyle = BRASS;
      x.fill();
      x.lineWidth = 0.7;
      x.strokeStyle = INK;
      x.stroke();
      x.beginPath();
      x.arc(FC[0], FC[1], RF + 2.2, 0, TAU);
      x.strokeStyle = BRASS_D;
      x.lineWidth = 0.6;
      x.stroke();
      // やね（しゅいろ。うろこの かわら・のき・まるい まど）
      const roof = roofPath();
      x.fillStyle = SHU;
      x.fill(roof);
      x.save();
      x.clip(roof);
      x.strokeStyle = SHU_D;
      x.lineWidth = 0.55;
      for (let r = 0; r < 6; r++) {
        const yy = 28 + r * 3.6;
        for (let cx = -8 + (r % 2) * 2.4; cx < 110; cx += 4.8) {
          x.beginPath();
          x.arc(cx, yy, 2.4, 0, Math.PI);
          x.stroke();
        }
      }
      x.restore();
      x.lineWidth = 0.7;
      x.strokeStyle = INK;
      x.stroke(roof);
      box(-9, 46, 118, 2.5, WOOD_D, 0.5);
      for (let k = 0; k < 8; k++) {
        x.beginPath();
        x.moveTo(50, 37);
        x.arc(50, 37, 4.4, -Math.PI / 2 + (k * TAU) / 8, -Math.PI / 2 + ((k + 1) * TAU) / 8);
        x.closePath();
        x.fillStyle = dyes[k];
        x.fill();
      }
      x.beginPath();
      x.arc(50, 37, 4.6, 0, TAU);
      x.lineWidth = 1.1;
      x.strokeStyle = WOOD_D;
      x.stroke();
      x.beginPath();
      x.arc(50, 37, 1.2, 0, TAU);
      x.fillStyle = "#ffffff";
      x.fill();
      // かねの やぐら
      box(39, 9, 2.6, 13, WOOD, 0.45);
      box(58.4, 9, 2.6, 13, WOOD, 0.45);
      box(35, 21, 30, 3, WOOD_D, 0.5);
      x.beginPath();
      x.moveTo(33, 9.8);
      x.lineTo(50, 1.4);
      x.lineTo(67, 9.8);
      x.closePath();
      x.fillStyle = SHU;
      x.fill();
      x.lineWidth = 0.6;
      x.strokeStyle = INK;
      x.stroke();
      x.beginPath();
      x.arc(50, 1.2, 1.5, 0, TAU);
      x.fillStyle = BRASS;
      x.fill();
      x.stroke();
    }
  }
  // 文字ばん（はじめに 1 まい。さいごは、左右の半分に切って まどの とびら）
  const FPX = Math.max(2, Math.ceil(RF * u * q) * 2 + 4); // たても横も（偶数）
  const FACE = canvas(FPX, FPX);
  const faceDraw = (x: Ctx) => {
    x.lineCap = "round";
    x.beginPath();
    x.arc(0, 0, RF, 0, TAU);
    x.fillStyle = "#fffdf7";
    x.fill();
    for (let k = 0; k < 8; k++) {
      x.beginPath();
      x.arc(0, 0, 18.9, -Math.PI / 2 + (k * TAU) / 8 + 0.05, -Math.PI / 2 + ((k + 1) * TAU) / 8 - 0.05);
      x.strokeStyle = dyes[k];
      x.lineWidth = 2.2;
      x.stroke();
    }
    for (let k = 0; k < 12; k++) {
      const a = (k * TAU) / 12;
      const big = k % 3 === 0;
      x.beginPath();
      x.moveTo(Math.sin(a) * (big ? 12.6 : 13.8), -Math.cos(a) * (big ? 12.6 : 13.8));
      x.lineTo(Math.sin(a) * 16.2, -Math.cos(a) * 16.2);
      x.strokeStyle = INK;
      x.lineWidth = big ? 1.5 : 0.8;
      x.stroke();
    }
    x.beginPath();
    x.arc(0, 0, RF, 0, TAU);
    x.lineWidth = 0.6;
    x.strokeStyle = INK;
    x.stroke();
  };
  {
    const x = FACE.getContext("2d");
    if (x) {
      x.setTransform(u * q, 0, 0, u * q, FPX / 2, FPX / 2);
      faceDraw(x);
    }
    const t = TOWER.getContext("2d");
    if (t) {
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.drawImage(FACE, Math.round((X(FC[0]) - TX0) * q - FPX / 2), Math.round((Y(FC[1]) - TY0) * q - FPX / 2));
    }
  }
  // 文字ばんを置く所（CSS。整数の点に合わせた FACE の左上）
  const FX0 = TX0 + Math.round((X(FC[0]) - TX0) * q - FPX / 2) / q;
  const FY0 = TY0 + Math.round((Y(FC[1]) - TY0) * q - FPX / 2) / q;
  const FW = FPX / q;

  // ── 4. にんぎょう（8 人 × 5 つの かっこう。1 マス dc 点・まわりに 1 マスの 白い ふち）──
  const dc = Math.max(1, Math.round(0.75 * u * q));
  const DC = dc / q;
  const CW = 20 * dc;
  const CH = 22 * dc;
  const DOLLS = canvas(CW * 5, CH * 8);
  {
    const x = DOLLS.getContext("2d");
    if (x) {
      const palOf = (k: number): Record<string, string> => {
        const base = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9" };
        if (k === 7) return { ...base, c: "#f7f9ff", C: "#c9d3e6", b: "#ffffff", d: "#c9d3e6" };
        const d = dyes[k];
        return { ...base, c: mixHex(d, "#ffffff", 0.22), C: d, b: mixHex(d, "#ffffff", 0.38), d };
      };
      for (let k = 0; k < 8; k++) {
        const pal = palOf(k);
        for (let p = 0; p < 5; p++) {
          const rows = POSES[p === 4 ? 2 : p];
          const ox = p * CW + dc;
          const oy = k * CH + dc;
          const on = (i: number, j: number) => j >= 0 && j < rows.length && i >= 0 && i < 18 && rows[j][i] !== ".";
          // 白い ふち（紙を 切りぬいた あと）
          x.fillStyle = p === 4 ? "#cfc9bb" : "#ffffff";
          for (let j = -1; j <= rows.length; j++)
            for (let i = -1; i <= 18; i++) {
              if (on(i, j)) continue;
              if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1) || on(i - 1, j - 1) || on(i + 1, j + 1) || on(i - 1, j + 1) || on(i + 1, j - 1)) x.fillRect(ox + i * dc, oy + j * dc, dc, dc);
            }
          for (let j = 0; j < rows.length; j++)
            for (let i = 0; i < 18; i++) {
              const ch = rows[j][i];
              if (ch === ".") continue;
              // うら：白い紙（ふちだけ少し こく）
              const f = p === 4 ? "#f6f3ec" : pal[ch];
              if (!f) continue;
              x.fillStyle = f;
              x.fillRect(ox + i * dc, oy + j * dc, dc, dc);
            }
        }
      }
    }
  }

  // ── 5. 動き ──
  // はり（分の はりの 角度。0 が 12 時・時計回り。9:20 から 3 時間 くるくる回って 12:00）
  const M0 = (TAU * 20) / 60;
  const M1 = TAU * 3;
  const minuteAt = (t: number) => {
    if (t < SPIN[0]) return M0;
    if (t < SPIN[1]) return lerp(M0, M1, easeInOut(span(t, SPIN[0], SPIN[1])));
    const e = (t - SPIN[1]) / 1000;
    return M1 + 0.07 * Math.sin(e * 40) * Math.exp(-e * 9);
  };
  /** ふりこの チク・タクの数（はぐるまが 1 こまずつ進む） */
  const ticks = (t: number) => {
    const a = t - TICK0 - TICK_GAP / 2;
    if (a < 0) return 0;
    const n = Math.floor(a / TICK_GAP);
    return n + smooth((a - n * TICK_GAP) / 90);
  };
  const swingAt = (t: number) => (t < TICK0 ? 0 : 0.26 * Math.sin((TAU * (t - TICK0)) / (TICK_GAP * 2)) * smooth(span(t, TICK0, TICK0 + 300)));
  const PIV: [number, number] = [50, WY0 + 7]; // ふりこの じく
  const PL = Math.max(11, WY1 - 7.5 - PIV[1]);
  // はぐるま（中心・歯の数。かみあう はぐるまは、前の はぐるまの角度から 決まる）
  const MOD = 1.5;
  type Gear = { x: number; y: number; n: number; r: number; from: number; phi: number; col: string; dots: boolean };
  const GEARS: Gear[] = [];
  {
    const add = (n: number, from: number, phi: number, col: string, dots = false, at?: [number, number]) => {
      const r = (n * MOD) / 2;
      let gx = at ? at[0] : 0;
      let gy = at ? at[1] : 0;
      if (!at) {
        const g = GEARS[from];
        gx = g.x + Math.cos(phi) * (g.r + r);
        gy = g.y + Math.sin(phi) * (g.r + r);
      }
      GEARS.push({ x: gx, y: gy, n, r, from, phi, col, dots });
    };
    add(16, -1, 0, "#e9cf9f", true, [33, WY0 + 13.5]);
    add(12, 0, -0.38, BRASS);
    add(8, 1, 0.55, "#fffaf0");
    add(14, 2, -0.62, WOOD_L);
  }
  const gearAngles = (t: number) => {
    const a: number[] = [];
    for (let i = 0; i < GEARS.length; i++) {
      const g = GEARS[i];
      if (g.from < 0) a.push(-0.55 * (minuteAt(t) - M0) - (Math.PI / g.n) * ticks(t));
      else {
        const p = GEARS[g.from];
        const k = p.n / g.n;
        a.push(g.phi * (1 + k) + Math.PI - Math.PI / g.n - a[g.from] * k);
      }
    }
    return a;
  };
  /** かねの ゆれ */
  const bellAt = (t: number) => (t < BONG ? 0 : 0.5 * Math.exp(-(t - BONG) / 520) * Math.sin((t - BONG) / 75));
  // にんぎょう
  const SPOT = Array.from({ length: 8 }, (_, i) => 50 + (i - 3.5) * 10.5);
  const XR = (DOOR_R[0] + DOOR_R[1]) / 2;
  const XL = (DOOR_L[0] + DOOR_L[1]) / 2;
  const V1 = 0.1; // 出てくる はやさ（u / ミリ秒）
  const V2 = 0.18; // 帰る はやさ
  const RT = (i: number) => RING0 + i * RING_GAP;
  const EXIT = (i: number) => RT(i) - ARR - (XR - SPOT[i]) / V1;
  const XSTOP = XL + 9.5;
  const SH_ARR = MARCH + (SPOT[7] - XSTOP) / V2; // しろが 左の とびらの前に つく
  const SH_IN = SH_ARR + WAVE; // しろが 入る
  const SHUT_R: [number, number] = [EXIT(7) + 150, EXIT(7) + 290];
  const SHUT_L: [number, number] = [SH_IN + 120, SH_IN + 250];
  type Doll = { x: number; y: number; sx: number; pose: number; k: number; al: number; lift: number; rot: number };
  const dollAt = (i: number, t: number): Doll | null => {
    const e = EXIT(i);
    if (t < e) return null;
    const step = (t0: number) => Math.floor((t - t0) / 110) % 2;
    const d: Doll = { x: SPOT[i], y: Y_RAIL, sx: -1, pose: 2, k: 7, al: 1, lift: 0, rot: 0 };
    const tr = RT(i);
    if (t < tr - ARR) {
      // 右の とびらから 出てくる（はじめは うす暗い とびらの中）
      d.x = XR - V1 * (t - e);
      d.pose = step(e);
      d.y -= Math.abs(Math.sin(((t - e) / 110) * Math.PI)) * 0.7;
      d.al = smooth((XR - d.x) / 7);
      d.rot = Math.sin(((t - e) / 220) * Math.PI) * 0.05;
      return d;
    }
    // くるっと回って 色に（しろは 白のまま）
    const p = span(t, tr - 40, tr - 40 + TURN);
    if (i < 7 && p >= 0.5) d.k = i;
    if (p > 0 && p < 1) {
      d.sx = -Math.cos(TAU * p);
      if (p > 0.25 && p < 0.75) d.pose = 4;
    }
    d.lift = Math.sin(Math.PI * span(t, tr - 60, tr + 420));
    d.rot = 0;
    if (t < MARCH) {
      // みんなで ぴょん
      const j = span(t, ALL, ALL + 300);
      if (j > 0 && j < 1) {
        d.y -= Math.sin(Math.PI * j) * 5;
        d.pose = 3;
        d.lift = Math.max(d.lift, Math.sin(Math.PI * span(t, ALL - 60, ALL + 360)));
      } else if (t > tr + 300) d.y -= Math.abs(Math.sin((t - tr) / 260)) * 0.5;
      return d;
    }
    // 左の とびらへ
    if (i < 7) {
      d.x = SPOT[i] - V2 * (t - MARCH);
      if (d.x < XL - 1.5) return null;
      d.pose = step(MARCH);
      d.y -= Math.abs(Math.sin(((t - MARCH) / 110) * Math.PI)) * 0.7;
      d.al = smooth((d.x - XL + 1.5) / 7);
      return d;
    }
    if (t < SH_ARR) {
      d.x = SPOT[7] - V2 * (t - MARCH);
      d.pose = step(MARCH);
      d.y -= Math.abs(Math.sin(((t - MARCH) / 110) * Math.PI)) * 0.7;
      return d;
    }
    if (t < SH_IN) {
      // ふりかえって、手を ふる
      d.x = XSTOP;
      d.sx = -Math.cos(Math.PI * span(t, SH_ARR, SH_ARR + 110));
      d.pose = t > SH_ARR + 90 ? (Math.floor((t - SH_ARR) / 120) % 2 ? 3 : 2) : 2;
      d.y -= t > SH_ARR + 90 ? Math.abs(Math.sin((t - SH_ARR) / 76)) * 1.2 : 0;
      return d;
    }
    d.sx = -Math.cos(Math.PI * (1 - span(t, SH_IN, SH_IN + 100)));
    d.x = XSTOP - V1 * 1.4 * Math.max(0, t - SH_IN - 60);
    if (d.x < XL - 1.5) return null;
    d.pose = step(SH_IN);
    d.al = smooth((d.x - XL + 1.5) / 7);
    return d;
  };
  // だんが おき上がる（f：たての のび・c：色の こさ）
  const popOf = (b: number, t: number): [number, number] => {
    const t0 = POP0 + (5 - b) * POP_GAP;
    return [t < t0 ? 0 : easeBack(span(t, t0, t0 + POP_LEN)), smooth(span(t, t0 + TINT, t0 + TINT + TINT_LEN))];
  };
  const BUILT = POP0 + 5 * POP_GAP + Math.max(POP_LEN, TINT + TINT_LEN);
  // 文字ばんが ひらく・近づく
  const openAt = (t: number) => easeInOut(span(t, OPEN[0], OPEN[1]));
  const zoomAt = (t: number) => easeInOut(span(t, ZOOM[0], ZOOM[1]));
  const FCX = X(FC[0]);
  const FCY = Y(FC[1]);
  const ZK = (1.08 * Math.hypot(W, H)) / 2 / (RF * u); // まどの丸が、画面をおおう大きさ
  // 旗の ひも（やねの はしから、画面の はしの 少し上へ。短すぎるときは 出さない）
  const FLAGS: { side: number; ax: number; ay: number; bx: number; by: number; sag: number; n: number; w: number }[] = [];
  for (const side of mini ? [] : [-1, 1]) {
    const ax = X(side < 0 ? -8 : 108);
    const ay = Y(46.5);
    const bx = side < 0 ? -4 : W + 4;
    const by = Y(30);
    const L = Math.abs(bx - ax);
    const w = Math.max(9, 4.6 * u);
    if (L < w * 4) continue;
    FLAGS.push({ side, ax, ay, bx, by, sag: L * 0.13, n: Math.floor(L / (w * 1.45)), w });
  }
  // まどから 出る 紙ふぶき（色ごとに ならべる）
  const CONF = Array.from({ length: mini ? 16 : 48 }, (_, i) => ({ k: i % 8, a: TAU * R0(), sp: 0.05 + 0.07 * R0(), ph: TAU * R0(), spin: (R0() - 0.5) * 0.02, t0: OPEN[0] + 150 + R0() * 90 })).sort((a, b) => a.k - b.k);

  // ── 6. 音 ──
  const notes: Note[] = [];
  for (let b = 5; b >= 0; b--) notes.push({ t: POP0 + (5 - b) * POP_GAP + 90, n: [-5, -1, 2, 5, 9, 12][5 - b], kind: "pop", v: 0.34 });
  for (let j = 0; TICK0 + TICK_GAP / 2 + j * TICK_GAP < OPEN[0]; j++) {
    const tt = TICK0 + TICK_GAP / 2 + j * TICK_GAP;
    if (Math.abs(tt - BONG) < 200) continue;
    notes.push({ t: tt, n: j % 2 ? 19 : 24, kind: "chip", v: 0.09 });
  }
  notes.push({ t: SPIN[0], kind: "swish", v: 0.22 });
  for (let j = 0; j < 9; j++) notes.push({ t: SPIN[0] + 120 + j * 64, n: 26 + (j % 3), kind: "chip", v: 0.04 });
  notes.push({ t: BONG, n: 0, kind: "bell", v: 0.72 });
  notes.push({ t: BONG + 10, n: -12, kind: "bell", v: 0.42 });
  notes.push({ t: DOORS[0] + 40, n: 7, kind: "pop", v: 0.3 });
  notes.push({ t: DOORS[0] + 110, n: 12, kind: "pop", v: 0.3 });
  for (let i = 0; i < 8; i++) {
    notes.push({ t: RT(i), n: SCALE[i] + 12, kind: "bell", v: 0.42 });
    notes.push({ t: RT(i) + 120, kind: "swish", v: 0.05 });
  }
  [12, 16, 19, 24].forEach((n, i) => notes.push({ t: ALL + i * 35, n, kind: "bell", v: 0.26 }));
  for (let i = 0; i < 7; i++) notes.push({ t: MARCH + (SPOT[i] - XL) / V2, n: SCALE[i] + 12, kind: "pluck", v: 0.1 });
  notes.push({ t: SH_ARR + 120, n: 24, kind: "box", v: 0.26 });
  notes.push({ t: SHUT_R[1], n: 0, kind: "pop", v: 0.24 });
  notes.push({ t: SHUT_L[1], n: 0, kind: "pop", v: 0.28 });
  notes.push({ t: OPEN[0] + 40, kind: "swish", v: 0.34 });
  [12, 16, 19, 24, 28].forEach((n, i) => notes.push({ t: OPEN[0] + 120 + i * 85, n, kind: "box", v: 0.28 }));

  // ── 7. 描く道具 ──
  const LPX = Math.max(12, Math.min(S * 0.05, 9 * u));
  /** 字（白いふちどり。まん中 x・下 y） */
  const label = (ctx: Ctx, s: string, x: number, y: number, px: number, al: number, sc = 1, rot = 0) => {
    if (al <= 0.01 || mini) return;
    ctx.save();
    ctx.globalAlpha = al;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.font = `${Math.round(px)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2.5, px * 0.3);
    ctx.strokeText(s, 0, 0);
    ctx.fillStyle = INK;
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  /** ポンと出て、少しして消える字の こさ・大きさ */
  const popIn = (t: number, t0: number, hold: number): [number, number] => {
    const a = span(t, t0, t0 + 140);
    return [smooth(a * 1.6) * (1 - smooth(span(t, t0 + hold, t0 + hold + 160))), lerp(0.5, 1, easeBack(a))];
  };
  /** ♪（玉の まん中 x, y・大きさ s） */
  const noteGlyph = (ctx: Ctx, x: number, y: number, s: number, col: string) => {
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.56, s * 0.4, -0.42, 0, TAU);
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, s * 0.17);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + s * 0.47, y - s * 0.12);
    ctx.lineTo(x + s * 0.47, y - s * 1.75);
    ctx.quadraticCurveTo(x + s * 1.15, y - s * 1.35, x + s * 1.02, y - s * 0.78);
    ctx.stroke();
  };
  /** はぐるま（u の まま） */
  const gear = (ctx: Ctx, g: Gear, a: number) => {
    const n = g.n;
    const p = TAU / n;
    const r0 = g.r - MOD * 0.62;
    const r1 = g.r + MOD * 0.62;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const c = a + k * p;
      for (const [r, da] of [
        [r0, -0.3],
        [r1, -0.15],
        [r1, 0.15],
        [r0, 0.3],
      ]) {
        const px = g.x + Math.cos(c + da * p) * r;
        const py = g.y + Math.sin(c + da * p) * r;
        if (k === 0 && da === -0.3) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
    ctx.fillStyle = g.col;
    ctx.fill();
    ctx.lineWidth = 0.45;
    ctx.strokeStyle = WOOD_K;
    ctx.stroke();
    // 中の あな・色の 点・まん中の じく
    const ri = g.r * 0.58;
    if (g.dots)
      for (let k = 0; k < 8; k++) {
        ctx.beginPath();
        ctx.arc(g.x + Math.cos(a + (k * TAU) / 8) * ri, g.y + Math.sin(a + (k * TAU) / 8) * ri, g.r * 0.14, 0, TAU);
        ctx.fillStyle = dyes[k];
        ctx.fill();
      }
    else
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.arc(g.x + Math.cos(a + (k * TAU) / 4 + 0.4) * ri, g.y + Math.sin(a + (k * TAU) / 4 + 0.4) * ri, g.r * 0.18, 0, TAU);
        ctx.fillStyle = "rgba(58,42,34,0.85)";
        ctx.fill();
      }
    ctx.beginPath();
    ctx.arc(g.x, g.y, Math.max(1, g.r * 0.2), 0, TAU);
    ctx.fillStyle = BRASS_D;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(g.x, g.y, Math.max(0.5, g.r * 0.08), 0, TAU);
    ctx.fillStyle = WOOD_K;
    ctx.fill();
  };
  /** とびら（u。dir：-1 左の とびら（ちょうつがいは 左）・1 右の とびら。a：ひらく 0〜1） */
  const door = (ctx: Ctx, d: [number, number], dir: number, a: number) => {
    const th = a * Math.PI * 0.78;
    const k = Math.cos(th);
    const hx = dir < 0 ? d[0] : d[1];
    ctx.save();
    ctx.translate(hx, 0);
    ctx.scale(Math.abs(k) < 0.002 ? 0.002 : k, 1);
    ctx.translate(-hx, 0);
    ctx.beginPath();
    arch(ctx, d[0], d[1], DOOR_Y[0], DOOR_Y[1]);
    ctx.fillStyle = k >= 0 ? WOOD_L : WOOD_D;
    ctx.fill();
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    if (k >= 0) {
      ctx.beginPath();
      arch(ctx, d[0] + 2.2, d[1] - 2.2, DOOR_Y[0] + 2.2, DOOR_Y[1] - 2.2);
      ctx.lineWidth = 0.5;
      ctx.strokeStyle = WOOD_D;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(dir < 0 ? d[1] - 2.4 : d[0] + 2.4, (DOOR_Y[0] + DOOR_Y[1]) / 2 + 2, 0.9, 0, TAU);
      ctx.fillStyle = BRASS;
      ctx.fill();
    }
    ctx.restore();
  };
  /** 手に持つ 小さな かね（x, y：にぎる所・s：大きさ・rot：かたむき） */
  const handBell = (ctx: Ctx, x: number, y: number, s: number, col: string, rot: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = WOOD_D;
    ctx.fillRect(-0.13 * s, -0.55 * s, 0.26 * s, 0.62 * s);
    ctx.beginPath();
    ctx.moveTo(-0.16 * s, 0.05 * s);
    ctx.quadraticCurveTo(-0.52 * s, 0.1 * s, -0.5 * s, 0.62 * s);
    ctx.lineTo(-0.66 * s, 0.8 * s);
    ctx.lineTo(0.66 * s, 0.8 * s);
    ctx.lineTo(0.5 * s, 0.62 * s);
    ctx.quadraticCurveTo(0.52 * s, 0.1 * s, 0.16 * s, 0.05 * s);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = Math.max(0.8, 0.09 * s);
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0.86 * s, 0.17 * s, 0, TAU);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fillRect(-0.32 * s, 0.25 * s, 0.12 * s, 0.4 * s);
    ctx.restore();
  };
  /** にんぎょうを描く（足の まん中 X(d.x), Y(d.y)） */
  const drawDoll = (ctx: Ctx, i: number, d: Doll, t: number) => {
    const fx = Math.round(X(d.x) * q) / q;
    const fy = Math.round(Y(d.y) * q) / q;
    ctx.globalAlpha = d.al;
    ctx.save();
    ctx.translate(fx, fy);
    if (d.rot) ctx.rotate(d.rot);
    ctx.scale(d.sx, 1);
    // かね（前の手に。ならすときは 上へ あげて ゆらす。うらの ときは 見えない）
    const bx = (7.6 + d.lift * 0.6) * DC;
    const by = -(7.8 + d.lift * 7.5) * DC;
    const sw = d.lift * Math.sin((t - RT(i)) / 42) * 0.55;
    const back = d.pose === 4;
    if (!back && d.lift > 0.3) handBell(ctx, bx, by, 4.4 * DC, dyes[i], sw + 0.25);
    ctx.drawImage(DOLLS, d.pose * CW, d.k * CH, CW, CH, -10 * DC, -20 * DC, 20 * DC, 22 * DC);
    if (!back && d.lift <= 0.3) handBell(ctx, bx, by, 4.4 * DC, dyes[i], 0.35 + sw);
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  // 裏の絵を、ここで本当に描き終えておく。字も 1 回 描いておく（はじめて描く字は重い）
  for (const c of [TOWER, FACE, DOLLS]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  if (!mini) {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      for (const [s, px] of [
        ["チク", LPX],
        ["タク", LPX],
        ["カーン", LPX * 1.5],
      ] as const) {
        x.font = `${Math.round(px)}px ${font}`;
        x.strokeText(s, 0, 6);
        x.fillText(s, 0, 6);
      }
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = tc.height = 0;
  }

  return {
    end: END,
    // カードの見本：8 人が ならんで、みんなで チリリン
    preview: ALL + 60,
    notes,
    dispose() {
      for (const c of [TOWER, FACE, DOLLS]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      const op = openAt(t);
      ctx.fillStyle = env.paper;
      if (op <= 0) ctx.fillRect(0, 0, W, H);
      if (t <= DASH[0]) return;
      ctx.imageSmoothingEnabled = true;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // 近づく（まどの まん中を、画面の まん中へ）
      const z = zoomAt(t);
      const zs = 1 + (ZK - 1) * z * z;
      // まどが 大きく なったら、まどの 外だけに 描く（小さいうちは、あとで まどを 消すほうが 軽い）
      const cut = op > 0 && RF * u * zs > 0.2 * Math.hypot(W, H);
      ctx.save();
      if (z > 0) {
        ctx.translate(lerp(FCX, W / 2, z), lerp(FCY, H / 2, z));
        ctx.scale(zs, zs);
        ctx.translate(-FCX, -FCY);
      }
      if (op > 0 && !cut) ctx.fillRect(-1e5, -1e5, 2e5, 2e5);
      if (cut) {
        // 文字ばんが ひらいたら、まどの 外だけに 描く（まどの中は 下のページ。あとから 消すより 軽い）
        ctx.save();
        ctx.beginPath();
        ctx.rect(-1e5, -1e5, 2e5, 2e5);
        ctx.arc(FCX, FCY, RF * u + 0.5, 0, TAU, true);
        ctx.clip();
        ctx.fillRect(-1e5, -1e5, 2e5, 2e5);
      }

      // ── 塔（おき上がる だんは、帯に切って のばす）──
      if (t >= BUILT) {
        if (z > 0) ctx.drawImage(TOWER, TX0, TY0, TWc / q, THc / q);
        else {
          // 画面の点の 1:1 で置く（大きさを 変えて置くと、同じ大きさでも 何倍も 重い）
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(TOWER, Math.round(TX0 * q), Math.round(TY0 * q));
          ctx.restore();
        }
      } else {
        // おり線（まだ おき上がっていない だん）
        const da = smooth(span(t, DASH[0], DASH[1]));
        ctx.save();
        ctx.translate(OX, OY);
        ctx.scale(u, u);
        ctx.setLineDash([2.2, 1.8]);
        ctx.lineWidth = 0.45;
        ctx.strokeStyle = `rgba(31,37,71,${(0.42 * da).toFixed(3)})`;
        for (let b = 0; b < 6; b++) {
          if (popOf(b, t)[0] > 0) continue;
          ctx.stroke(BAND_SH[b]);
          ctx.beginPath();
          ctx.moveTo(-10, BB[b]);
          ctx.lineTo(110, BB[b]);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
        for (let b = 5; b >= 0; b--) {
          const [f, c] = popOf(b, t);
          if (f <= 0.001) continue;
          const r0 = rowOf(BT[b]);
          const r1 = rowOf(BB[b]);
          const yb = TY0 + r1 / q;
          ctx.save();
          ctx.translate(0, yb);
          ctx.scale(1, f);
          ctx.translate(0, -yb);
          if (c < 1) {
            // 白い紙
            ctx.save();
            ctx.translate(OX, OY);
            ctx.scale(u, u);
            ctx.fillStyle = "#ffffff";
            ctx.fill(BAND_SH[b]);
            ctx.lineWidth = 0.45;
            ctx.strokeStyle = "rgba(31,37,71,0.4)";
            ctx.stroke(BAND_SH[b]);
            ctx.restore();
          }
          if (c > 0 && r1 > r0) {
            ctx.globalAlpha = c;
            if (f === 1) {
              // おき上がり終わった だんは、画面の点の 1:1 で置く（軽い）
              ctx.setTransform(1, 0, 0, 1, 0, 0);
              ctx.drawImage(TOWER, 0, r0, TWc, r1 - r0, Math.round(TX0 * q), Math.round(TY0 * q) + r0, TWc, r1 - r0);
            } else ctx.drawImage(TOWER, 0, r0, TWc, r1 - r0, TX0, TY0 + r0 / q, TWc / q, (r1 - r0) / q);
            ctx.globalAlpha = 1;
          }
          ctx.restore();
        }
      }

      // ── 旗の ひも（横に広い画面だけ。やねの はしから 画面の はしへ。やねに 色が つくと 出る）──
      const fa = t >= BUILT ? 1 : popOf(1, t)[1];
      if (fa > 0.01 && FLAGS.length) {
        ctx.globalAlpha = fa;
        for (const f of FLAGS) {
          const cx = (f.ax + f.bx) / 2;
          const cy = (f.ay + f.by) / 2 + f.sag;
          ctx.strokeStyle = "rgba(31,37,71,0.55)";
          ctx.lineWidth = Math.max(1, 0.35 * u);
          ctx.beginPath();
          ctx.moveTo(f.ax, f.ay);
          ctx.quadraticCurveTo(cx, cy, f.bx, f.by);
          ctx.stroke();
          for (let k = 0; k < f.n; k++) {
            const s = (k + 0.5) / f.n;
            const px = (1 - s) * (1 - s) * f.ax + 2 * (1 - s) * s * cx + s * s * f.bx;
            const py = (1 - s) * (1 - s) * f.ay + 2 * (1 - s) * s * cy + s * s * f.by;
            const tx = 2 * (1 - s) * (cx - f.ax) + 2 * s * (f.bx - cx);
            const ty = 2 * (1 - s) * (cy - f.ay) + 2 * s * (f.by - cy);
            const L = Math.hypot(tx, ty) || 1;
            const a = Math.atan2(ty / L, tx / L) + Math.sin(t / 260 + k * 0.9) * 0.12;
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(a);
            ctx.beginPath();
            ctx.moveTo(-f.w / 2, 0);
            ctx.lineTo(f.w / 2, 0);
            ctx.lineTo(0, f.w * 1.15 * (f.side < 0 ? -1 : 1)); // 下へ たれる（左の ひもは 向きが さかさ）
            ctx.closePath();
            ctx.fillStyle = dyes[(k + (f.side < 0 ? 0 : 4)) % 8];
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
      }

      // 毎こま描く物は、u の まま（おき上がる だんの のびと、色の こさに 合わせる）
      ctx.save();
      ctx.translate(OX, OY);
      ctx.scale(u, u);
      const inBand = (b: number, fn: () => void) => {
        const [f, c] = t >= BUILT ? [1, 1] : popOf(b, t);
        if (c <= 0.01) return;
        ctx.save();
        if (f !== 1) {
          ctx.translate(0, BB[b]);
          ctx.scale(1, f);
          ctx.translate(0, -BB[b]);
        }
        ctx.globalAlpha = c;
        fn();
        ctx.restore();
      };

      // ── はぐるま・ふりこ（やぶれた まどの中）──
      inBand(4, () => {
        const a = gearAngles(t);
        ctx.save();
        ctx.clip(WIN);
        // ふりこ（はぐるまの うしろから さがる）
        const th = swingAt(t);
        const bx = PIV[0] + Math.sin(th) * PL;
        const by = PIV[1] + Math.cos(th) * PL;
        ctx.strokeStyle = BRASS_D;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(PIV[0], PIV[1]);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 5.4, 0, TAU);
        ctx.fillStyle = BRASS;
        ctx.fill();
        ctx.lineWidth = 0.5;
        ctx.strokeStyle = INK;
        ctx.stroke();
        for (let k = 0; k < 8; k++) {
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.arc(bx, by, 3.6, th + (k * TAU) / 8, th + ((k + 1) * TAU) / 8);
          ctx.closePath();
          ctx.fillStyle = dyes[k];
          ctx.fill();
        }
        for (let i = GEARS.length - 1; i >= 0; i--) gear(ctx, GEARS[i], a[i]);
        ctx.restore();
        // やぶれた紙の ふち
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke(WIN);
        ctx.lineWidth = 0.32;
        ctx.strokeStyle = "rgba(31,37,71,0.55)";
        ctx.stroke(WIN);
      });

      // ── とびら ──
      inBand(3, () => {
        const op = smooth(span(t, DOORS[0], DOORS[1]));
        door(ctx, DOOR_L, -1, op * (1 - smooth(span(t, SHUT_L[0], SHUT_L[1]))));
        door(ctx, DOOR_R, 1, op * (1 - smooth(span(t, SHUT_R[0], SHUT_R[1]))));
      });

      // ── かね（やぐら）──
      inBand(0, () => {
        const b = bellAt(t);
        ctx.save();
        ctx.translate(50, 10.2);
        ctx.rotate(b);
        ctx.beginPath();
        ctx.moveTo(-1.6, 0);
        ctx.quadraticCurveTo(-5.2, 0.6, -5.2, 6.6);
        ctx.lineTo(-6.4, 8.6);
        ctx.lineTo(6.4, 8.6);
        ctx.lineTo(5.2, 6.6);
        ctx.quadraticCurveTo(5.2, 0.6, 1.6, 0);
        ctx.closePath();
        ctx.fillStyle = "#f2c14e";
        ctx.fill();
        ctx.lineWidth = 0.55;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.fillRect(-3.6, 2.4, 1, 4.6);
        ctx.beginPath();
        ctx.arc(Math.sin(-b * 1.6) * 1.2, 9.4, 1.3, 0, TAU);
        ctx.fillStyle = BRASS_D;
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = WOOD_D;
        ctx.fillRect(41.5, 9.2, 17, 1.2);
      });

      // ── はり ──
      if (op <= 0)
        inBand(2, () => {
          const m = minuteAt(t);
          const h = (TAU * (9 + m / TAU)) / 12;
          ctx.strokeStyle = INK;
          ctx.fillStyle = INK;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(FC[0], FC[1]);
          ctx.lineTo(FC[0] + Math.sin(h) * 10.5, FC[1] - Math.cos(h) * 10.5);
          ctx.stroke();
          ctx.save();
          ctx.translate(FC[0] + Math.sin(h) * 11.6, FC[1] - Math.cos(h) * 11.6);
          ctx.rotate(h);
          ctx.beginPath();
          ctx.moveTo(0, -2.4);
          ctx.lineTo(1.7, 0.4);
          ctx.lineTo(-1.7, 0.4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(FC[0] - Math.sin(m) * 3, FC[1] + Math.cos(m) * 3);
          ctx.lineTo(FC[0] + Math.sin(m) * 17.5, FC[1] - Math.cos(m) * 17.5);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(FC[0], FC[1], 2.3, 0, TAU);
          ctx.fillStyle = BRASS;
          ctx.fill();
          ctx.lineWidth = 0.45;
          ctx.stroke();
        });
      ctx.restore();

      // ── にんぎょう（左から右へ 重ねる：バンダナの はしは、右の となりの うしろに）──
      if (t > EXIT(0) && t < SH_IN + 400) {
        for (let i = 0; i < 8; i++) {
          const d = dollAt(i, t);
          if (d) drawDoll(ctx, i, d, t);
        }
        // レールの ふち（足の下を かくす）
        ctx.fillStyle = WOOD_L;
        ctx.fillRect(X(-2), Y(Y_RAIL), 104 * u, 4.5 * u);
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(X(-1.5), Y(Y_RAIL + 0.5), 103 * u, 0.9 * u);
        ctx.lineWidth = Math.max(1, 0.6 * u);
        ctx.strokeStyle = INK;
        ctx.strokeRect(X(-2), Y(Y_RAIL), 104 * u, 4.5 * u);
        // 色が つく ときの きらきら（くるっと回った まん中で）
        for (let i = 0; i < 8; i++) {
          const e = span(t, RT(i) - 40 + TURN / 2, RT(i) - 40 + TURN / 2 + 380);
          if (e <= 0 || e >= 1) continue;
          ctx.fillStyle = dyes[i];
          ctx.globalAlpha = 1 - e * e;
          for (let j = 0; j < 5; j++) {
            const a = -Math.PI / 2 + (j - 2) * 0.62;
            const r = (5 + 8 * easeOut(e, 2)) * u;
            twinkle(ctx, X(SPOT[i]) + Math.cos(a) * r, Y(Y_RAIL - 8) + Math.sin(a) * r * 0.9, (0.6 + 1.4 * Math.sin(Math.PI * e)) * u);
          }
        }
        ctx.globalAlpha = 1;
        // ♪（ならした色で、上へ）
        if (!mini)
          for (let i = 0; i < 8; i++)
            for (const t0 of [RT(i), ALL + i * 20]) {
              const e = (t - t0) / 900;
              if (e <= 0 || e >= 1) continue;
              const d = dollAt(i, t0);
              if (!d) continue;
              ctx.globalAlpha = smooth(e * 6) * (1 - smooth((e - 0.55) / 0.45));
              noteGlyph(ctx, X(d.x) + Math.sin(e * 6 + i) * 2.2 * u, Y(d.y - 19 - e * 14), 3.3 * u, dyes[i]);
            }
        ctx.globalAlpha = 1;
      }

      // ── 文字ばんが まどに ひらく（下のページが見える）──
      if (op > 0) {
        if (cut) ctx.restore(); // まどの 外だけ、を やめる（とびらは まどの上にも 出る）
        else {
          ctx.save();
          ctx.globalCompositeOperation = "destination-out";
          ctx.beginPath();
          ctx.arc(FCX, FCY, RF * u + 0.5, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        const th = op * Math.PI * 0.62;
        const k = Math.cos(th);
        const half = FPX / 2;
        for (const side of [-1, 1]) {
          const hx = FCX + side * RF * u;
          ctx.save();
          ctx.translate(hx, 0);
          ctx.scale(Math.abs(k) < 0.002 ? 0.002 : k, 1);
          ctx.translate(-hx, 0);
          if (k > 0) {
            ctx.drawImage(FACE, side < 0 ? 0 : half, 0, half, FPX, FX0 + (side < 0 ? 0 : FW / 2), FY0, FW / 2, FW);
            if (side < 0) {
              // はり（12 時。左の とびらに ついていく）
              ctx.strokeStyle = INK;
              ctx.lineWidth = 1.2 * u;
              ctx.beginPath();
              ctx.moveTo(FCX, FCY + 3 * u);
              ctx.lineTo(FCX, FCY - 17.5 * u);
              ctx.stroke();
            }
          } else {
            ctx.beginPath();
            ctx.arc(FCX, FCY, RF * u, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2);
            ctx.closePath();
            ctx.fillStyle = "#efe3cc";
            ctx.fill();
            ctx.lineWidth = Math.max(1, 0.5 * u);
            ctx.strokeStyle = INK;
            ctx.stroke();
          }
          ctx.restore();
        }
        // まどから 8 色の 紙ふぶき
        let last = -1;
        for (const c of CONF) {
          const tau = t - c.t0;
          if (tau < 0) continue;
          const dk = 1 - Math.exp(-tau / 320);
          const r = (RF * 0.35 + c.sp * 320 * dk) * u;
          const x = FCX + Math.cos(c.a) * r + Math.sin(tau * 0.01 + c.ph) * 1.2 * u;
          const y = FCY + Math.sin(c.a) * r + 0.5 * 0.00009 * u * tau * tau;
          if (c.k !== last) {
            ctx.fillStyle = dyes[c.k];
            last = c.k;
          }
          const fl = Math.cos(tau * 0.012 + c.ph);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(c.ph + tau * c.spin);
          ctx.fillRect(-1.3 * u, -0.75 * u * Math.abs(fl), 2.6 * u, 1.5 * u * Math.abs(fl) + 0.2);
          ctx.restore();
        }
      }
      ctx.restore();

      // ── 字 ──
      if (!mini && z <= 0) {
        // チク・タク（はじめの 2 回）
        for (let j = 0; j < 2; j++) {
          const t0 = TICK0 + TICK_GAP / 2 + j * TICK_GAP;
          if (t < t0 || t > t0 + 420) continue;
          const [al, sc] = popIn(t, t0, 260);
          label(ctx, j ? "タク" : "チク", X(j ? 78 : 22), Y(Y_BODY - 3.5) + LPX * 0.2, LPX, al, sc, j ? 0.12 : -0.12);
        }
        // カーン（かねの よこに。音の 輪）
        if (t > BONG && t < BONG + 900) {
          const [al, sc] = popIn(t, BONG, 620);
          label(ctx, "カーン", Math.min(W - LPX * 2.4, X(82)), Math.max(LPX * 1.6, Y(10)), LPX * 1.5, al, sc * (1 + 0.08 * Math.sin(Math.PI * span(t, BONG, BONG + 200))), 0.1);
          for (let j = 0; j < 3; j++) {
            const e = span(t, BONG + j * 120, BONG + j * 120 + 520);
            if (e <= 0 || e >= 1) continue;
            ctx.strokeStyle = `rgba(232,184,74,${(0.9 * (1 - e)).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.5, 0.9 * u);
            for (const sg of [-1, 1]) {
              ctx.beginPath();
              ctx.arc(X(50), Y(15), (9 + 15 * easeOut(e, 2)) * u, sg < 0 ? Math.PI * 0.8 : -Math.PI * 0.2, sg < 0 ? Math.PI * 1.2 : Math.PI * 0.2);
              ctx.stroke();
            }
          }
        }
        // みんなで チリリン（8 色の きらきら）
        if (t > ALL && t < ALL + 620) {
          for (let i = 0; i < 16; i++) {
            const e = span(t, ALL + (i % 8) * 18, ALL + (i % 8) * 18 + 520);
            if (e <= 0 || e >= 1) continue;
            const a = -Math.PI / 2 + (i - 7.5) * 0.2;
            const rr = (8 + 22 * easeOut(e, 2)) * u;
            ctx.fillStyle = dyes[i % 8];
            ctx.globalAlpha = 1 - e;
            twinkle(ctx, X(50) + Math.cos(a) * rr * 1.6, Y(128) + Math.sin(a) * rr, (1.2 + 1.6 * Math.sin(Math.PI * e)) * u);
          }
          ctx.globalAlpha = 1;
        }
      }

      // さいごは うすく（紙が残らないように）
      const fade = smooth(span(t, ZOOM[1] - 250, END - 20));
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
