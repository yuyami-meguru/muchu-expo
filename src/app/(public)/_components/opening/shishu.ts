/*
 * おまけの演出「ししゅう」：画面いっぱいの 白紙が、すーっと なでられて、白い ぬの（あの日の 白い バンダナ）に なる。
 * そこへ 木の わくが とん、と はまって、ぬのが ぴんと はる。チャコの 点々で 花の 下絵。8 色の 糸まきが ならぶ。
 * 銀の はりが とんできて、ちくちく。はじめの 1 まい（赤）は ゆっくり：なみぬいで ふちを ぐるっと、サテンステッチで 中を うめる、玉どめ。
 * しろが 糸まきを ぴょんと 1 つずつ わたる たびに 色が かわって、8 まいの 花びらが じゅんばんに さいていく（ドレミファソラシド）。
 * まん中を 「きゅっ」と むすんで できあがり。糸の つやが 花びらを ぐるっと ひとまわりして、バンダナの 小さな もようの 花まで 8 色に そまる。
 * さいごは、はりが 糸の はしを ひっかけて、ぴん…と はって、しゅるるる！ 花が ほどけて、長い 1 本の 8 色の 糸に なって、わくの まわりを まわって とんでいく
 * （しろも 糸の はしに つかまって とんでいく）。のこった 白い ぬのを すーっと なでると、もとの 白紙。
 * v0.53.0（2026-12-18 ユーザー「23 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。120〜600：左から 右へ なでられて、ぬの目と バンダナの もようが 出る。410〜780：木の わくが おりてきて、とん（中の ぬのが ぴんと はる）
 * - 790〜：糸まきが ぽん ぽん。830〜1130：チャコの 下絵が くるっと ひとまわり。910〜1200：しろが 赤い 糸まきに ぴょん。930〜：はりが とんでくる
 * - 1200：1 まいめ（赤）。なみぬい「ちく」×4 → サテンステッチ → 玉どめ
 * - 2320・2860・3310・3710・4070・4400・4710：2 まいめから 8 まいめ（だんだん はやく。さいた ときに レ … 高いド）
 * - 5010〜：まん中の 小さな 玉。5410：「きゅっ」。5470〜：糸の つやが ひとまわり。5520〜：もようの 花も 8 色に。「できた！」
 * - 5950〜6110：はりが 糸の はしを ひっかける。6250：ぴんと はって「しゅるるる〜」。ピンクから 赤まで じゅんに ほどける（7110 で ぜんぶ）。しろ「あっ！」
 * - 7229：しろが 赤い 糸の はしに つかまって「わ〜い！」。7230〜7500：わくが はずれて、糸まきが おちる。7330〜7740：なでられて もとの 白紙
 * - 7760〜8100：白紙が うすく 消えて、下のページが見える。8140 で終わり
 * - 動きを へらす 設定の ときは、はりも 糸も とばさないで、花びらを 1 まいずつ じわっと 出して、じわっと 白紙に もどす（7260 で終わり）
 *
 * 作り：
 * - ぬの（CLOTH）と、わくを はめた ところ（SCENE）は、はじめに 1 回だけ 描いた 絵。あとは そのまま おくだけ（おり目は 小さく 描いて 引きのばして、ふんわり）
 * - 花びらは ふち・サテン・つや・できあがりの 絵。ぬい目 1 本ずつに かげと つやが ある。ぬう ときも ほどける ときも、はりの ところまでを 切りぬいて 見せる
 * - ほどけた 糸は、わくを ぐるっと まわる 1 本の 道の 上を ながれる。色ごとに「いま いる ところ」を 時刻から もとめて、ぬりわける（だから 8 色が つながった 1 本）
 * - 同じ 時刻なら 同じ 絵（うごきは ぜんぶ 式で きまる）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hash, lerp, paperGrain, rng, SCALE, smooth, span } from "./util";

const END = 8140;
const WOVEN: [number, number] = [120, 600]; // 白紙 → ぬの
const HOOP: [number, number] = [410, 780]; // わくが おりてくる
const SPOOL0 = 790; // 糸まきが ぽん ぽん
const CHALK: [number, number] = [830, 1130]; // チャコの 下絵
const NIN = 930; // はりが とんでくる
const P0 = 1200; // 1 まいめ
const DUR = [1120, 540, 450, 400, 360, 330, 310, 300]; // 花びら 1 まいの 時間（だんだん はやく）
const PS = DUR.map((_, k) => P0 + DUR.slice(0, k).reduce((a, b) => a + b, 0));
const SEWN = PS[7] + DUR[7]; // 5010：8 まい できた
const RLEN = 220; // まん中の 小さな 玉
const LAST = 5410; // きゅっ
const HOOK: [number, number] = [5950, 6110]; // はしを ひっかける
const TUG = 6250; // ぴんと はって、ここから しゅるるる
const UDUR = [80, 85, 90, 95, 100, 105, 115, 130]; // ほどける 時間（赤 … ピンク。ピンクから）
const UB = UDUR.map((_, k) => TUG + 60 + UDUR.slice(k).reduce((a, b) => a + b, 0)); // ほどけ おわり
const RE = UB[0]; // 7110：ぜんぶ ほどけた
const TF = 440; // 糸が 道の はしから はしまで ながれる 時間
const V0 = 0.08; // ぴんと はった とき、はりが いる 道の 上の 場所
const LIFT: [number, number] = [7230, 7500]; // わくが はずれる
const FLAT: [number, number] = [7330, 7740]; // なでて 白紙に
const FADE: [number, number] = [7760, 8100];
const TAU = Math.PI * 2;
const INK = "#1f2547";

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
type RGB = [number, number, number];
const rgbOf = (hex: string): RGB => {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "fbfaf6", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixRGB = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const css = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const WHITE: RGB = [255, 255, 255];
const INK3 = rgbOf(INK);

/* しろのドット絵（tree.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const YAY = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS], // 0 立つ
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS], // 1 立つ（バンダナが ひらっ）
  [...HEAD, ...YAY, ...LEGS], // 2 ばんざい
  [...HEAD, ...JUMP], // 3 とぶ
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** 1 マス k 点のドット絵。まわりに 1 マスの ふち（紙を 切りぬいた あと） */
function bake(rows: Rows, k: number, pal: Record<string, string>, rim: string) {
  const cols = Math.max(...rows.map((r) => r.length));
  const c = canvas((cols + 2) * k, (rows.length + 2) * k);
  const x = c.getContext("2d");
  if (!x) return c;
  const on = (i: number, j: number) => j >= 0 && j < rows.length && i >= 0 && i < rows[j].length && rows[j][i] !== ".";
  for (let j = -1; j <= rows.length; j++)
    for (let i = -1; i <= cols; i++) {
      let f = on(i, j) ? pal[rows[j][i]] : "";
      if (!f) for (let q = 0; q < 9 && !f; q++) if (on(i + (q % 3) - 1, j + Math.floor(q / 3) - 1)) f = rim;
      if (!f) continue;
      x.fillStyle = f;
      x.fillRect((i + 1) * k, (j + 1) * k, k, k);
    }
  return c;
}
/** 少し行きすぎて もどる */
const easeBack = (p: number) => {
  const x = clamp01(p) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};
/** ばね：ぶつかった あとの ゆれ */
const spring = (tau: number, len = 1) => (tau <= 0 || tau > 700 * len ? 0 : Math.exp(-tau / (90 * len)) * Math.sin(tau / (26 * len)));
/** 山の 形に 0 → 1 → 0 */
const bump = (t: number, a: number, b: number) => Math.sin(Math.PI * span(t, a, b));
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
function disc(ctx: Ctx, x: number, y: number, r: number, f: string) {
  ctx.fillStyle = f;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, TAU);
  ctx.fill();
}
function seg(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, col: string) {
  ctx.strokeStyle = col;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

export const make: MakeScene = (W0, H0, env) => {
  // ── 1. 大きさ ──
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const tall = H >= W * 1.05;
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  let calm = false;
  try {
    calm = !mini && typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    calm = false;
  }
  const dyes = env.dyes;
  const DYE = Array.from({ length: 8 }, (_, k) => rgbOf(dyes[k % dyes.length]));
  const paper = env.paper;
  const PAPER = rgbOf(paper);
  const font = mini ? env.font : env.pixelFont;
  try {
    void document.fonts?.load?.(`20px ${font}`, "ちくきゅっしるる〜！").catch(() => {});
  } catch {
    /* 読めなくても ふつうの字で出る */
  }
  const R0 = rng((env.seed + 71) * 5021 + 133);
  /** この 演出の 1（390px の スマホで 1px） */
  const U = mini ? S / 330 : tall ? Math.min(W / 390, H / 700) : Math.min(H / 600, W / 760);
  const CX = W * (mini ? 0.385 : 0.5); // わくの まん中（カードでは、右上の「送る」の ボタンに かくれない ように 左へ）
  const R = mini ? H * 0.345 : tall ? Math.min(W * 0.4, H * 0.265) : Math.min(H * 0.31, W * 0.3); // わくの 内がわ
  const CY = H * (mini ? 0.42 : tall ? 0.425 : 0.395);
  const HW = R * 0.088; // わくの はば
  const SPY = mini ? H * 0.965 : tall ? Math.min(CY + R + 178 * U, H * 0.88) : H * 0.94; // 糸まきの 足もと
  const SPS = Math.min((tall ? 45 : 60) * U, (W - 12 * U) / 8);
  const SPH = 40 * U; // 糸まきの 高さ
  const spx = (k: number) => W / 2 + (k - 3.5) * SPS;
  const WX = tall ? CX : Math.min(CX + R + 170 * U, W - 112 * U); // 大きな 字の 場所
  const WY = tall ? CY - R - HW - 46 * U : CY - R * 0.2;
  const ALL: HTMLCanvasElement[] = [];
  const dev = (v: number) => Math.round(v * dpr);
  const blit = (ctx: Ctx, img: HTMLCanvasElement, x: number, y: number) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(img, x, y);
    ctx.restore();
  };

  // ── 2. ぬの（はじめに 1 回だけ）──
  /** 平織り：たて糸と よこ糸が 1 本ずつ 上に 出る */
  const weave = (x: Ctx) => {
    const q = dpr >= 1.5 ? 3 : 2;
    const c = canvas(q * 2, q * 2);
    const y = c.getContext("2d");
    if (!y) return;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const up = (i + j) % 2 === 0;
        y.fillStyle = up ? "rgba(255,255,255,0.8)" : "rgba(84,98,146,0.06)";
        y.fillRect(i * q, j * q, q, q);
        y.fillStyle = "rgba(78,92,140,0.11)";
        if (up) y.fillRect(i * q + q - 1, j * q, 1, q);
        else y.fillRect(i * q, j * q + q - 1, q, 1);
      }
    const p = x.createPattern(c, "repeat");
    if (!p) return;
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = p;
    x.fillRect(0, 0, x.canvas.width, x.canvas.height);
    x.restore();
    // ところどころ 太い 糸
    for (let i = 0; i < (mini ? 8 : 46); i++) {
      const a = R0();
      const b = R0();
      const l = (0.08 + 0.25 * R0()) * S;
      x.fillStyle = i % 3 ? "rgba(84,98,146,0.04)" : "rgba(255,255,255,0.45)";
      if (i % 2) x.fillRect(a * W, b * H, l, 1);
      else x.fillRect(a * W, b * H, 1, l);
    }
  };
  /** ゆるい しわ：小さく 描いて、大きく のばす（ふわっと ぼける）。暗い 谷の となりに 明るい 山 */
  const folds = (x: Ctx) => {
    const q = 0.1;
    const n = mini ? 3 : 7;
    const ux = Math.cos(1.0);
    const uy = Math.sin(1.0);
    const across = W * uy + H * ux;
    const F = Array.from({ length: n }, (_, i) => {
      const c = ((i + 0.5 + (R0() - 0.5) * 0.6) / n - 0.5) * across;
      const m = (R0() - 0.5) * 0.5 * S;
      return { x: W / 2 - uy * c + ux * m, y: H / 2 + ux * c + uy * m, l: (0.32 + 0.4 * R0()) * S, w: (0.1 + 0.08 * R0()) * S, b: (R0() - 0.5) * 0.5 };
    });
    for (const [off, rgb, al] of [
      [0, "64,82,142", 0.15],
      [0.62, "255,255,255", 0.8],
    ] as const) {
      const c = canvas(W * q, H * q);
      const y = c.getContext("2d");
      if (!y) return;
      y.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
      y.lineCap = "round";
      y.strokeStyle = `rgba(${rgb},0.2)`;
      for (const f of F)
        for (let k = 0; k < 6; k++) {
          const l = f.l * (1 - k * 0.06);
          const at = (v: number, h: number): [number, number] => [f.x + ux * l * v - uy * (off * f.w + h * l), f.y + uy * l * v + ux * (off * f.w + h * l)];
          y.lineWidth = f.w * (1 - k / 6.4);
          y.beginPath();
          y.moveTo(...at(-1, 0));
          y.bezierCurveTo(...at(-0.4, f.b), ...at(0.4, -f.b), ...at(1, 0));
          y.stroke();
        }
      x.save();
      x.globalAlpha = al;
      x.drawImage(c, 0, 0, W, H);
      x.restore();
    }
  };
  const drop = (x: Ctx, a: number, b: number, r: number, th: number) => {
    x.save();
    x.translate(a, b);
    x.rotate(th);
    x.beginPath();
    x.moveTo(0, -r * 1.5);
    x.bezierCurveTo(r * 1.5, -r * 0.4, r * 0.9, r, 0, r);
    x.bezierCurveTo(-r * 0.9, r, -r * 1.1, -r * 0.2, 0, -r * 1.5);
    x.fill();
    x.restore();
  };
  /** もようの 小さな 花 */
  const bloom = (x: Ctx, a: number, b: number, r: number) => {
    for (let i = 0; i < 8; i++) drop(x, a + Math.cos((i * TAU) / 8) * r * 0.62, b + Math.sin((i * TAU) / 8) * r * 0.62, r * 0.23, (i * TAU) / 8 - Math.PI / 2);
    x.beginPath();
    x.arc(a, b, r * 0.18, 0, TAU);
    x.fill();
  };
  const BR = [10 * U, 17 * U]; // 小さな 花の 大きさ（ちらし・すみ）
  /** わくの そとの 小さな 花（できあがると、1 つずつ 8 色に そまる） */
  const BLM: { x: number; y: number; big: number; k: number; d: number }[] = [];
  const addBloom = (x: Ctx, a: number, b: number, big: number, k: number) => {
    bloom(x, a, b, BR[big]);
    const d = Math.hypot(a - CX, b - CY);
    const hid = b > SPY - 50 * U && b < SPY + 14 * U && Math.abs(a - W / 2) < SPS * 4 + 8 * U; // 糸まきの うしろ
    if (d > R + HW + BR[big] * 1.3 && !hid) BLM.push({ x: a, y: b, big, k: ((k % 8) + 8) % 8, d });
  };
  /** バンダナの もよう（白い ぬのに うすい 青：しずく・つぶつぶ・小さな 花） */
  const print = (x: Ctx) => {
    if (mini) return;
    x.fillStyle = "rgba(112,132,196,0.15)";
    const dot = (a: number, b: number, r: number) => {
      x.beginPath();
      x.arc(a, b, r, 0, TAU);
      x.fill();
    };
    // ふちの 帯
    const b = 31 * U;
    for (const [len, put] of [
      [W, (v: number, q: number) => [v, q]],
      [H, (v: number, q: number) => [q, v]],
    ] as const) {
      const n = Math.max(4, Math.round((len - b * 2) / (15 * U)));
      const far = len === W ? H : W;
      for (let i = 1; i < n; i++)
        for (const q of [b, far - b]) {
          const [c, d] = put(b + ((len - b * 2) * i) / n, q);
          if (i % 2) dot(c, d, 1.7 * U);
          else drop(x, c, d, 3.6 * U, i % 4 ? 0.5 : 0.5 + Math.PI);
        }
    }
    for (let i = 0; i < 4; i++) addBloom(x, i % 2 ? W - b - 4 * U : b + 4 * U, i < 2 ? b + 4 * U : H - b - 4 * U, 1, [7, 3, 5, 1][i]);
    // まん中の ちらし
    const g = 56 * U;
    const ni = Math.ceil(W / g / 2) + 1;
    const nj = Math.ceil(H / g / 2) + 1;
    for (let j = -nj; j <= nj; j++)
      for (let i = -ni; i <= ni; i++) {
        const c = CX + (i + (j % 2 ? 0.5 : 0)) * g;
        const d = CY + j * g * 0.86;
        if (c < b + 26 * U || c > W - b - 26 * U || d < b + 26 * U || d > H - b - 26 * U) continue;
        if ((i + (j >> 1)) % 2) dot(c, d, 1.9 * U);
        else addBloom(x, c, d, 0, i * 3 + j * 5);
      }
  };
  /** バンダナの ふちの ぬい目 */
  const hem = (x: Ctx) => {
    const m = (mini ? 10 : 15) * U;
    x.strokeStyle = "rgba(78,92,140,0.20)";
    x.lineWidth = Math.max(1, 1.2 * U);
    x.strokeRect(m, m, W - m * 2, H - m * 2);
    if (mini) return;
    const q = m - 5 * U;
    x.lineCap = "butt";
    for (const [dy, col, w] of [
      [0.9, "rgba(78,92,140,0.30)", 2.4],
      [0, "#ffffff", 2],
    ] as const) {
      x.setLineDash([6 * U, 4.4 * U]);
      x.strokeStyle = col;
      x.lineWidth = w * U;
      x.strokeRect(q, q + dy * U, W - q * 2, H - q * 2);
    }
    x.setLineDash([]);
    x.lineCap = "round";
  };
  const ring = (x: Ctx, r: number, w: number, col: string, a0 = 0, a1 = TAU) => {
    x.strokeStyle = col;
    x.lineWidth = w;
    x.beginPath();
    x.arc(0, 0, r, a0, a1);
    x.stroke();
  };
  /** はしが すーっと 消える 弧（同じ 弧を 少しずつ 短くして かさねる） */
  const softArc = (x: Ctx, r: number, w: number, rgb: string, al: number, mid: number, half: number, n = 9) => {
    x.lineCap = "butt";
    for (let i = 0; i < n; i++) ring(x, r, w, `rgba(${rgb},${(al / n).toFixed(4)})`, mid - half * (1 - i / (n + 2)), mid + half * (1 - i / (n + 2)));
    x.lineCap = "round";
  };
  const GRAIN = Array.from({ length: mini ? 0 : 52 }, () => [R0(), R0() * TAU, 0.15 + 0.5 * R0(), R0()] as const);
  /** 木の わく（まん中が 原点）。fine：木目も */
  const hoop = (x: Ctx, fine: boolean) => {
    const rm = R + HW / 2;
    x.lineCap = "round";
    ring(x, rm, HW + 3 * U, "#80512a");
    ring(x, rm, HW, "#dcab6b");
    ring(x, R + HW * 0.7, HW * 0.46, "#eec88d");
    ring(x, R + HW * 0.14, HW * 0.28, "#bf8846");
    if (fine)
      for (const [p, a, l, c] of GRAIN) ring(x, R + HW * (0.3 + 0.62 * p), Math.max(0.6, 0.8 * U), c > 0.5 ? "rgba(140,88,36,0.30)" : "rgba(255,240,205,0.45)", a, a + l);
    if (fine) {
      softArc(x, R + HW * 0.8, HW * 0.22, "255,250,232", 0.95, 4.0, 1.5);
      softArc(x, R + HW * 0.8, HW * 0.16, "255,250,232", 0.6, 0.7, 0.8);
      softArc(x, R + HW * 0.5, HW * 0.94, "110,62,20", 0.26, 0.85, 1.7);
    } else softArc(x, R + HW * 0.8, HW * 0.22, "255,250,232", 0.9, 4.0, 1.5, 4);
    ring(x, R - 1 * U, 2.2 * U, "#80512a");
    // 上の 金具（ねじ）
    const y = -(R + HW + 5 * U);
    const box = (bx: number, by: number, w: number, h: number, r: number, f: string) => {
      x.beginPath();
      x.roundRect(bx, by, w, h, r);
      x.fillStyle = f;
      x.fill();
      x.strokeStyle = "#6f4c17";
      x.lineWidth = Math.max(1, 1.8 * U);
      x.stroke();
    };
    box(-16 * U, y - 3.4 * U, 40 * U, 6 * U, 2 * U, "#d7a73f");
    for (const s of [-1, 1]) box(s * 8 * U - 4.5 * U, y - 9 * U, 9 * U, 20 * U, 2 * U, "#f0cd6c");
    box(22 * U, y - 8 * U, 11 * U, 15 * U, 3 * U, "#f0cd6c");
    x.fillStyle = "#b58527";
    for (const q of [25, 28, 31]) x.fillRect(q * U - 0.6 * U, y - 5.5 * U, 1.3 * U, 10 * U);
  };
  const CLOTH = canvas(W * dpr, H * dpr); // ふわっと した ぬの
  const SCENE = canvas(W * dpr, H * dpr); // わくに はった ぬの
  ALL.push(CLOTH, SCENE);
  {
    const x = CLOTH.getContext("2d", { alpha: false });
    const y = SCENE.getContext("2d", { alpha: false });
    if (x && y) {
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.fillStyle = paper;
      x.fillRect(0, 0, W, H);
      weave(x);
      const flat = canvas(CLOTH.width, CLOTH.height); // しわの ない 絵
      flat.getContext("2d")?.drawImage(CLOTH, 0, 0);
      print(x);
      folds(x);
      hem(x);
      const pat = x.createPattern(paperGrain(), "repeat");
      if (pat) {
        x.globalAlpha = 0.35;
        x.fillStyle = pat;
        x.fillRect(0, 0, W, H);
        x.globalAlpha = 1;
      }
      y.drawImage(CLOTH, 0, 0);
      y.setTransform(dpr, 0, 0, dpr, 0, 0);
      // わくの 中は ぴんと
      y.save();
      y.beginPath();
      y.arc(CX, CY, R + HW * 0.5, 0, TAU);
      y.clip();
      y.setTransform(1, 0, 0, 1, 0, 0);
      y.drawImage(flat, 0, 0);
      y.restore();
      const g = y.createRadialGradient(CX, CY, R * 0.62, CX, CY, R);
      g.addColorStop(0, "rgba(70,84,130,0)");
      g.addColorStop(0.8, "rgba(70,84,130,0.05)");
      g.addColorStop(1, "rgba(70,84,130,0.17)");
      y.fillStyle = g;
      y.beginPath();
      y.arc(CX, CY, R + HW * 0.5, 0, TAU);
      y.fill();
      // わくの かげ（左上から 光）
      y.save();
      y.translate(CX, CY);
      for (let i = 0; i < 5; i++) softArc(y, R - i * 2.4 * U, 5 * U, "66,62,84", 0.1, 4.0, 1.9 - i * 0.14);
      y.restore();
      // 外の かげ と、ひっぱられた しわ
      y.save();
      y.translate(CX + 3 * U, CY + 6 * U);
      for (let i = 0; i < 6; i++) ring(y, R + HW * 0.6, HW + (3 + i * 4) * U, "rgba(70,60,70,0.035)");
      y.restore();
      y.save();
      y.translate(CX, CY);
      y.lineCap = "round";
      for (let i = 0; i < (mini ? 0 : 34); i++) {
        const a = ((i + R0() * 0.8) * TAU) / 34;
        const r0 = R + HW * 1.1;
        const r1 = r0 + (16 + 34 * R0()) * U;
        const da = (0.012 + 0.018 * R0()) * (i % 2 ? 1 : 1.3);
        y.fillStyle = i % 2 ? "rgba(74,90,146,0.07)" : "rgba(255,255,255,0.32)";
        y.beginPath();
        y.moveTo(Math.cos(a - da) * r0, Math.sin(a - da) * r0);
        y.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        y.lineTo(Math.cos(a + da) * r0, Math.sin(a + da) * r0);
        y.fill();
      }
      hoop(y, true);
      y.restore();
      flat.width = flat.height = 0;
    }
  }
  const TINT = BR.map((r) =>
    DYE.map((D) => {
      const c = canvas(mini ? 1 : r * 2.9 * dpr, mini ? 1 : r * 2.9 * dpr);
      const x = c.getContext("2d");
      if (x && !mini) {
        x.setTransform(dpr, 0, 0, dpr, c.width / 2, c.height / 2);
        x.fillStyle = css(mixRGB(D, INK3, 0.3));
        bloom(x, 0.6 * U, 1.2 * U, r * 1.22);
        x.fillStyle = css(mixRGB(D, WHITE, 0.12));
        bloom(x, 0, 0, r * 1.22);
        x.fillStyle = css(mixRGB(D, WHITE, 0.6));
        x.beginPath();
        x.arc(0, 0, r * 0.2, 0, TAU);
        x.fill();
      }
      ALL.push(c);
      return c;
    }),
  );
  /** 小さな 花が、まん中から じゅんに 色づいて（on）、糸が ほどけると その 色から 白に もどる（off） */
  const drawBlooms = (ctx: Ctx, t: number) => {
    const far = Math.max(1, Math.hypot(W / 2, Math.max(CY, H - CY)) - R);
    for (const b of BLM) {
      const on = LAST + 110 + (320 * (b.d - R)) / far;
      const z = easeBack(span(t, on, on + 210)) * (1 - smooth(span(t, UB[b.k] - UDUR[b.k], UB[b.k] + 50)));
      if (t > on) drawKnot(ctx, TINT[b.big][b.k], b.x, b.y, z);
    }
  };
  /** なでる ときの ぼかし（右へ すすむ 帯）：A は ぬの → 紙、B は 紙 → ぬの */
  const BAND = Math.ceil(Math.min(W * 0.34, 150 * U) * dpr);
  const bands = [0, 1].map((i) => {
    const c = canvas(BAND, 4);
    const x = c.getContext("2d");
    if (x) {
      const g = x.createLinearGradient(0, 0, BAND, 0);
      for (let q = 0; q <= 8; q++) {
        const a = smooth(q / 8);
        g.addColorStop(q / 8, `rgba(${PAPER[0]},${PAPER[1]},${PAPER[2]},${(i ? 1 - a : a).toFixed(3)})`);
      }
      x.fillStyle = g;
      x.fillRect(0, 0, BAND, 4);
    }
    return c;
  });
  /** なでる 手の 前に できる ぬのの 山（右へ すすむ） */
  const RIDGE = canvas(Math.ceil(150 * U * dpr), 4);
  ALL.push(...bands, RIDGE);
  {
    const x = RIDGE.getContext("2d");
    const w = RIDGE.width;
    if (x)
      for (let i = 0; i < w; i++) {
        const u = i / w;
        const dark = 0.15 * Math.sin(Math.PI * clamp01(u / 0.56)) ** 2 + 0.07 * Math.sin(Math.PI * clamp01((u - 0.66) / 0.34)) ** 2;
        const lite = 0.8 * Math.sin(Math.PI * clamp01((u - 0.4) / 0.36)) ** 2;
        x.fillStyle = `rgba(74,90,146,${dark.toFixed(3)})`;
        x.fillRect(i, 0, 1, 4);
        x.fillStyle = `rgba(255,255,255,${lite.toFixed(3)})`;
        x.fillRect(i, 0, 1, 4);
      }
  }

  // ── 3. 花（花びら 8 まい。上が 赤で、時計まわり）──
  const PR0 = R * 0.155; // つけね
  const PL = R * 0.6; // 長さ
  const PW = R * 0.166; // はばの 半分
  const T = Math.max(mini ? 1.15 : 1.9, R * 0.0185); // 糸の 太さ
  const OFF = R * 0.027; // ふちの なみぬいまでの すき間
  const CS = Math.cos(0.3); // サテンの かたむき
  const SN = Math.sin(0.3);
  const wid = (s: number) => (s <= 0 || s >= 1 ? 0 : PW * Math.sin(Math.PI * s ** 1.42) ** 0.74);
  const NS = Math.max(8, Math.round(PL / (T * 0.9)));
  const DASH = Math.max(3, 8.2 * (R / 156));
  const GAP = Math.max(2, 4.8 * (R / 156));
  type Petal = {
    a: number;
    ax: number;
    ay: number;
    nx: number;
    ny: number;
    dx: number;
    dy: number;
    ox: number;
    oy: number;
    dash: number[][]; // x0, y0, x1, y1
    out: HTMLCanvasElement; // ふち
    sat: HTMLCanvasElement[]; // 中（ふつう・つや）
    done: HTMLCanvasElement; // ふち＋中
    kx: number; // 玉どめ
    ky: number;
  };
  /** 花びらの 中の 場所（s：つけね → 先、o：よこ） */
  const px = (p: Petal, s: number, o: number) => CX + p.ax * (PR0 + PL * s) + p.nx * o;
  const py = (p: Petal, s: number, o: number) => CY + p.ay * (PR0 + PL * s) + p.ny * o;
  /** ななめの 糸の はしまで（sg：−1 左・1 右） */
  const reach = (s: number, sg: number) => {
    let u = wid(s) / CS;
    for (let i = 0; i < 12; i++) u = (u + wid(s + (sg * u * SN) / PL) / CS) / 2;
    return u;
  };
  const inPetal = (p: Petal, w: number, h: number, draw: (x: Ctx) => void) => {
    const c = canvas(w, h);
    const x = c.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, -p.ox, -p.oy);
      x.lineCap = "round";
      x.lineJoin = "round";
      draw(x);
    }
    ALL.push(c);
    return c;
  };
  const none = canvas(1, 1);
  const PET = Array.from({ length: 8 }, (_, k): Petal => {
    const a = -Math.PI / 2 + (k * TAU) / 8;
    const p: Petal = { a, ax: Math.cos(a), ay: Math.sin(a), nx: -Math.sin(a), ny: Math.cos(a), dx: 0, dy: 0, ox: 0, oy: 0, dash: [], out: none, sat: [], done: none, kx: 0, ky: 0 };
    p.dx = p.nx * CS + p.ax * SN;
    p.dy = p.ny * CS + p.ay * SN;
    p.kx = CX + Math.cos(a + TAU / 16) * R * 0.79;
    p.ky = CY + Math.sin(a + TAU / 16) * R * 0.79;
    // ふちの 道：つけね → 左 → 先 → 右 → つけね
    const path: number[][] = [];
    const M = 40;
    for (let i = 0; i <= M * 2; i++) {
      const s = i <= M ? i / M : 2 - i / M;
      const sg = i <= M ? -1 : 1;
      const s2 = s + ((s - 0.5) * 2 * OFF) / PL;
      path.push([px(p, s2, sg * (wid(s) + OFF * Math.min(1, Math.sin(Math.PI * s) * 4))), py(p, s2, sg * (wid(s) + OFF * Math.min(1, Math.sin(Math.PI * s) * 4)))]);
    }
    const acc = [0];
    for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const total = acc[acc.length - 1];
    const on = (d: number) => {
      let i = 1;
      while (i < acc.length - 1 && acc[i] < d) i++;
      const q = clamp01((d - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]));
      return [lerp(path[i - 1][0], path[i][0], q), lerp(path[i - 1][1], path[i][1], q)];
    };
    const nd = Math.max(6, Math.round(total / (DASH + GAP)));
    for (let i = 0; i < nd; i++) {
      const u = (i * total) / nd;
      p.dash.push([...on(u + GAP * 0.5), ...on(u + total / nd - GAP * 0.5)]);
    }
    const xs = path.map((q) => q[0]);
    const ys = path.map((q) => q[1]);
    const m = T * 2 + 3;
    p.ox = Math.floor((Math.min(...xs) - m) * dpr);
    p.oy = Math.floor((Math.min(...ys) - m) * dpr);
    const w = Math.ceil((Math.max(...xs) + m) * dpr) - p.ox;
    const h = Math.ceil((Math.max(...ys) + m) * dpr) - p.oy;
    p.out = inPetal(p, w, h, (x) => p.dash.forEach((d) => stitch(x, d, k)));
    p.sat = (mini ? [0.42] : [0.4, 0.66]).map((c0) =>
      inPetal(p, w, h, (x) => {
        const D = DYE[k];
        for (let i = 0; i < NS; i++) {
          const s = 0.012 + (0.976 * (i + 0.5)) / NS;
          const j = hash(i * 7 + k, 3);
          const j2 = hash(i + 5, k + 11);
          const ul = reach(s, -1) + (j - 0.5) * T * 0.3;
          const ur = reach(s, 1) + (j2 - 0.5) * T * 0.3;
          if (ul + ur < T * 0.8) continue;
          const bx = px(p, s, 0);
          const by = py(p, s, 0);
          /** 糸の 上の 場所（0：左の はし … 1：右の はし） */
          const at = (f: number) => lerp(-ul, ur, f);
          const part = (f0: number, f1: number, lw: number, col: RGB) => seg(x, bx + p.dx * at(f0), by + p.dy * at(f0), bx + p.dx * at(f1), by + p.dy * at(f1), lw, css(col));
          const deep = 0.22 * (1 - s) ** 2 + 0.09 * (j - 0.5);
          part(0, 1, T * 1.16, mixRGB(D, INK3, 0.46));
          part(0.02, 0.98, T * 0.8, mixRGB(D, INK3, 0.2 + deep));
          part(0.1, 0.9, T * 0.76, mixRGB(D, INK3, Math.max(0, 0.04 + deep)));
          const c = c0 + 0.12 * (j2 - 0.5);
          const l = 0.17 + 0.07 * j;
          part(c - l, c + l, T * 0.5, mixRGB(D, WHITE, c0 > 0.5 ? 0.46 : 0.34));
          part(c - l * 0.45, c + l * 0.45, T * 0.34, mixRGB(D, WHITE, c0 > 0.5 ? 0.86 : 0.68));
        }
      }),
    );
    p.done = canvas(w, h);
    const d = p.done.getContext("2d");
    d?.drawImage(p.out, 0, 0);
    d?.drawImage(p.sat[0], 0, 0);
    ALL.push(p.done);
    return p;
  });
  /** なみぬいの 1 目 */
  function stitch(x: Ctx, d: readonly number[], k: number) {
    const [x0, y0, x1, y1] = d;
    const D = DYE[k];
    disc(x, x0, y0, T * 0.72, "rgba(50,58,100,0.22)");
    disc(x, x1, y1, T * 0.72, "rgba(50,58,100,0.22)");
    seg(x, x0 + T * 0.16, y0 + T * 0.34, x1 + T * 0.16, y1 + T * 0.34, T * 1.05, "rgba(50,58,100,0.20)");
    seg(x, x0, y0, x1, y1, T * 1.12, css(mixRGB(D, INK3, 0.46)));
    seg(x, x0, y0, x1, y1, T * 0.74, css(mixRGB(D, INK3, 0.06)));
    seg(x, lerp(x0, x1, 0.3), lerp(y0, y1, 0.3) - T * 0.12, lerp(x0, x1, 0.64), lerp(y0, y1, 0.64) - T * 0.12, T * 0.32, css(mixRGB(D, WHITE, 0.62)));
  }
  /** 玉どめ（糸を くるくる まいた 玉） */
  const knot = (r: number, dye: (i: number) => RGB, many = false) => {
    const pad = r * 1.6 + 2;
    const c = canvas(pad * 2 * dpr, pad * 2 * dpr);
    const x = c.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, c.width / 2, c.height / 2);
      x.lineCap = "round";
      disc(x, r * 0.16, r * 0.34, r * 1.12, "rgba(50,58,100,0.20)");
      disc(x, 0, 0, r * 1.1, css(mixRGB(dye(0), INK3, 0.5)));
      disc(x, 0, 0, r * 0.92, css(mixRGB(dye(0), INK3, 0.1)));
      if (many)
        for (let i = 0; i < 8; i++) {
          const a = -Math.PI / 2 + (i * TAU) / 8;
          x.strokeStyle = css(dye(i));
          x.lineWidth = r * 0.34;
          x.beginPath();
          x.arc(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, r * 0.36, a - 0.9, a + 1.1);
          x.stroke();
        }
      else
        for (let i = 0; i < 3; i++) {
          x.strokeStyle = css(mixRGB(dye(0), i === 1 ? WHITE : INK3, i === 1 ? 0.4 : 0.3));
          x.lineWidth = r * 0.2;
          x.beginPath();
          x.arc(-r * 0.05 * i, -r * 0.05 * i, r * (0.74 - 0.23 * i), -2.6 + i * 2.1, 0.9 + i * 2.1);
          x.stroke();
        }
      disc(x, -r * 0.34, -r * 0.4, r * 0.2, "rgba(255,255,255,0.88)");
    }
    ALL.push(c);
    return c;
  };
  const KNOT = DYE.map((d) => knot(R * 0.034, () => d));
  const DOT = DYE.map((d) => knot(R * 0.027, () => d));
  const CORE = knot(R * 0.062, (i) => DYE[i % 8], true);
  const drawKnot = (ctx: Ctx, img: HTMLCanvasElement, x: number, y: number, s = 1) => {
    if (s <= 0.02) return;
    if (s > 0.995 && s < 1.005) {
      blit(ctx, img, dev(x) - Math.floor(img.width / 2), dev(y) - Math.floor(img.height / 2));
      return;
    }
    const w = (img.width / dpr) * s;
    const h = (img.height / dpr) * s;
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  };
  const dotX = (k: number) => CX + PET[k].ax * R * 0.096;
  const dotY = (k: number) => CY + PET[k].ay * R * 0.096;
  // チャコの 下絵（花 1 つ分）
  const GS = Math.ceil(R * 1.8 * dpr);
  const GUIDE = canvas(GS, GS);
  ALL.push(GUIDE);
  {
    const x = GUIDE.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, GS / 2 - CX * dpr, GS / 2 - CY * dpr);
      x.fillStyle = "#8fb0ea";
      x.beginPath();
      const r = Math.max(0.6, 1.15 * (R / 156));
      const dot = (a: number, b: number, q: number) => {
        x.moveTo(a + q, b);
        x.arc(a, b, q, 0, TAU);
      };
      for (const p of PET) {
        for (const d of p.dash) {
          dot(d[0], d[1], r);
          dot((d[0] + d[2]) / 2, (d[1] + d[3]) / 2, r);
        }
        dot(p.kx, p.ky, r * 1.8);
      }
      for (let i = 0; i < 12; i++) dot(CX + Math.cos((i * TAU) / 12) * R * 0.1, CY + Math.sin((i * TAU) / 12) * R * 0.1, r);
      x.fill();
    }
  }
  /** 花びらを つけねから s までに 切りぬく（切り口は 糸の 向き） */
  const clipTo = (ctx: Ctx, p: Petal, s: number) => {
    const x = px(p, s, 0);
    const y = py(p, s, 0);
    ctx.beginPath();
    ctx.moveTo(x + p.dx * R, y + p.dy * R);
    ctx.lineTo(x - p.dx * R, y - p.dy * R);
    ctx.lineTo(x - p.dx * R - p.ax * R, y - p.dy * R - p.ay * R);
    ctx.lineTo(x + p.dx * R - p.ax * R, y + p.dy * R - p.ay * R);
    ctx.closePath();
    ctx.clip();
  };

  // ── 4. 糸まき・しろ ──
  const spool = (x: Ctx, k: number, cx: number, base: number, fill: number, spin: number) => {
    const D = DYE[k];
    const w = lerp(7.5, 12.5, fill) * U;
    const y0 = base - 33 * U;
    const y1 = base - 6.5 * U;
    x.fillStyle = "rgba(60,60,80,0.15)";
    x.beginPath();
    x.ellipse(cx + 2 * U, base, 18 * U, 4.2 * U, 0, 0, TAU);
    x.fill();
    // しん → まいた 糸
    x.fillStyle = css(mixRGB(D, INK3, 0.5));
    x.beginPath();
    x.roundRect(cx - w - 1.5 * U, y0, (w + 1.5 * U) * 2, y1 - y0, 3 * U);
    x.fill();
    x.save();
    x.beginPath();
    x.roundRect(cx - w, y0, w * 2, y1 - y0, 2.4 * U);
    x.clip();
    x.fillStyle = css(D);
    x.fillRect(cx - w, y0, w * 2, y1 - y0);
    x.fillStyle = css(mixRGB(D, WHITE, 0.42));
    x.fillRect(cx - w * 0.62, y0, w * 0.5, y1 - y0);
    x.fillStyle = css(mixRGB(D, INK3, 0.18));
    x.fillRect(cx + w * 0.5, y0, w * 0.5, y1 - y0);
    const st = 3.6 * U;
    for (let y = y0 - st + (spin % 1) * st; y < y1 + st; y += st) seg(x, cx - w - 1, y + 1.2 * U, cx + w + 1, y - 1.2 * U, Math.max(0.7, 0.9 * U), css(mixRGB(D, INK3, 0.34)));
    x.restore();
    // 木の ふた（上・下）
    for (const y of [base - 40 * U, base - 7 * U]) {
      x.beginPath();
      x.roundRect(cx - 16 * U, y, 32 * U, 7 * U, 2.6 * U);
      x.fillStyle = "#dcab6b";
      x.fill();
      x.fillStyle = "#f3d3a0";
      x.fillRect(cx - 13 * U, y + 1.2 * U, 26 * U, 2 * U);
      x.strokeStyle = "#80512a";
      x.lineWidth = Math.max(1, 1.8 * U);
      x.stroke();
    }
  };
  const SPW = Math.ceil(42 * U * dpr);
  const SPT = Math.ceil(48 * U * dpr);
  const SPOOL = [1, 0.15].map((f) =>
    DYE.map((_, k) => {
      const c = canvas(SPW, SPT);
      const x = c.getContext("2d");
      if (x) {
        x.setTransform(dpr, 0, 0, dpr, SPW / 2, SPT - 6 * U * dpr);
        x.lineCap = "round";
        spool(x, k, 0, 0, f, 0);
      }
      ALL.push(c);
      return c;
    }),
  );
  const CELL = Math.max(1, Math.round(U * 3.4 * dpr));
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, CELL, PAL, "#ffffff"));
  ALL.push(...SHIRO);
  const SH = (19 * CELL) / dpr;
  /** 足もと (x, y) に しろ。まわす・つぶす ときだけ 変形する */
  const drawShiro = (ctx: Ctx, img: HTMLCanvasElement, x: number, y: number, rot = 0, sx = 1, sy = 1) => {
    const ox = img.width / 2;
    const oy = img.height - CELL;
    if (rot === 0 && sx === 1 && sy === 1) {
      blit(ctx, img, Math.round(x * dpr - ox), Math.round(y * dpr - oy));
      return;
    }
    ctx.save();
    ctx.translate(x, y - SH);
    ctx.rotate(rot);
    ctx.translate(0, SH);
    ctx.scale(sx / dpr, sy / dpr);
    ctx.drawImage(img, -ox, -oy);
    ctx.restore();
  };

  // ── 5. はりと 糸 ──
  const NL = R * 0.5; // はりの 長さ
  const NW = Math.max(1.3, R * 0.0145); // 太さの 半分
  const nd = { on: false, x: 0, y: 0, a: 0, d: 0, h: 0 }; // あな（先）の 場所・おしりの 向き・ささっている 長さ・高さ
  const eyeX = () => nd.x + Math.cos(nd.a) * (NL * 0.9 - nd.d);
  const eyeY = () => nd.y + Math.sin(nd.a) * (NL * 0.9 - nd.d);
  const drawNeedle = (ctx: Ctx) => {
    if (!nd.on) return;
    const d = Math.max(0, nd.d);
    const L = NL - d;
    const k = Math.max(0, NL * 0.32 - d);
    const w0 = NW * Math.min(1, d / (NL * 0.32));
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(0, -w0);
      ctx.lineTo(k, -NW);
      ctx.lineTo(L - NW * 1.4, -NW * 1.18);
      ctx.quadraticCurveTo(L + NW * 0.6, 0, L - NW * 1.4, NW * 1.18);
      ctx.lineTo(k, NW);
      ctx.lineTo(0, w0);
      ctx.closePath();
    };
    ctx.save();
    ctx.translate(nd.x + 2 * U + nd.h * 0.34, nd.y + 3.4 * U + nd.h * 0.6);
    ctx.rotate(nd.a);
    body();
    ctx.fillStyle = "rgba(50,58,100,0.20)";
    ctx.fill();
    ctx.restore();
    if (d > 0.5) {
      // ささった ところの くぼみ
      ctx.fillStyle = "rgba(50,58,100,0.13)";
      ctx.beginPath();
      ctx.ellipse(nd.x, nd.y, NW * 4.2, NW * 3, nd.a, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(40,46,86,0.55)";
      ctx.beginPath();
      ctx.ellipse(nd.x, nd.y, NW * 1.5, NW * 1.1, nd.a, 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(nd.x, nd.y);
    ctx.rotate(nd.a);
    body();
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.2, 2.6 * U);
    ctx.stroke();
    ctx.fillStyle = "#b4c0d8";
    ctx.fill();
    seg(ctx, Math.min(k, L) + 1, -NW * 0.42, L - NW * 2, -NW * 0.5, NW * 0.62, "#ffffff");
    seg(ctx, Math.min(k, L) + 1, NW * 0.6, L - NW * 2, NW * 0.66, NW * 0.4, "#7d8cb0");
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(L - NL * 0.1, 0, NL * 0.05, NW * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  };
  /** 糸 1 本：こい ふち → 色 → より目（明るい 点線）。path は 道を 引く */
  const thread = (ctx: Ctx, path: () => void, col: RGB, w: number, phase = 0) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    path();
    ctx.strokeStyle = css(mixRGB(col, INK3, 0.48));
    ctx.lineWidth = w;
    ctx.stroke();
    ctx.strokeStyle = css(col);
    ctx.lineWidth = w * 0.64;
    ctx.stroke();
    if (mini) return;
    ctx.setLineDash([w * 0.8, w * 1.5]);
    ctx.lineDashOffset = -phase;
    ctx.strokeStyle = css(mixRGB(col, WHITE, 0.62));
    ctx.lineWidth = w * 0.3;
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const TW = Math.max(1.6, R * 0.0165); // ゆるい 糸の 太さ

  // ── 6. はりの うごき（時刻だけで きまる）──
  const NX = [5, 4, 4, 3, 3, 3, 3, 3]; // サテンで 左右に わたる 回数
  const NO = 5; // 1 まいめの ふちで ささる 回数
  /** 花びら k の 中の 区切り：はじめの 移動・ふち・サテン の おわり */
  const cuts = (k: number) => (k ? ([0.15, 0.15, 0.85] as const) : ([0.02, 0.44, 0.9] as const));
  const tailDir = (k: number) => PET[k].a + 1.15;
  /** 花びらが さいた 時刻（ここで 音が なる） */
  const BLOOM = PS.map((a, k) => a + DUR[k] * cuts(k)[2]);
  const set = (x: number, y: number, a: number, d: number, h: number) => {
    nd.x = x;
    nd.y = y;
    nd.a = a;
    nd.d = d;
    nd.h = h;
  };
  /** 1 まいめの ふち：どこまで ぬえたか（目の 数） */
  const sewnDash = (t: number) => {
    const [, q2] = cuts(0);
    const f = span((t - PS[0]) / DUR[0], cuts(0)[0], q2) * NO;
    const i = Math.floor(f);
    return ((i + smooth(span(f - i, 0.35, 1))) / NO) * PET[0].dash.length;
  };
  /** サテンの すすみ（0〜1） */
  const sewnTo = (k: number, t: number) => {
    const [, q2, q3] = cuts(k);
    const f = span((t - PS[k]) / DUR[k], q2, q3) * NX[k];
    const i = Math.min(NX[k] - 1, Math.floor(f));
    return (i + smooth(span(f - i, 0.25, 1))) / NX[k];
  };
  const needleAt = (t: number) => {
    nd.on = t >= NIN && t < TUG + TF * (1 - V0);
    if (!nd.on) return;
    const d0 = PET[0].dash[0];
    if (t < PS[0]) {
      const p = easeInOut(span(t, NIN, PS[0] + DUR[0] * 0.02));
      set(lerp(CX + R * 1.5, d0[0], p), lerp(CY - R * 1.7, d0[1], p) - Math.sin(Math.PI * p) * R * 0.1, lerp(tailDir(0) - 1.5, tailDir(0), p), 0, lerp(40, 5, p) * U);
      return;
    }
    if (t < SEWN) {
      let k = 7;
      while (k > 0 && t < PS[k]) k--;
      const p = PET[k];
      const q = (t - PS[k]) / DUR[k];
      const [q1, q2, q3] = cuts(k);
      const a = tailDir(k);
      const sx = px(p, 0.02, 0);
      const sy = py(p, 0.02, 0);
      if (q < q1) {
        if (!k) {
          set(d0[0], d0[1], a, 0, 4 * U);
          return;
        }
        const e = smooth(q / q1);
        const o = PET[k - 1];
        set(lerp(o.kx, sx, e), lerp(o.ky, sy, e), lerp(tailDir(k - 1), a, e), 0, (4 + 14 * Math.sin(Math.PI * e)) * U);
      } else if (q < q2) {
        // なみぬい：ささって、すくって、つぎの ところへ
        const f = span(q, q1, q2) * NO;
        const i = Math.floor(f);
        const r = f - i;
        const n = p.dash.length;
        const u0 = (i * n) / NO;
        const u1 = ((i + 1) * n) / NO;
        const u = lerp(u0, u1, smooth(span(r, 0.35, 1)));
        const j = Math.min(n - 1, Math.floor(u));
        const c = p.dash[j];
        const g = clamp01(u - j);
        set(lerp(c[0], c[2], g), lerp(c[1], c[3], g), a + 0.25 * Math.sin(u * 0.5), NL * 0.42 * Math.sin(Math.PI * span(r, 0, 0.4)), 9 * U * Math.sin(Math.PI * span(r, 0.35, 1)));
      } else if (q < q3) {
        // サテン：左 → 右 → 左
        const f = span(q, q2, q3) * NX[k];
        const i = Math.min(NX[k] - 1, Math.floor(f));
        const r = f - i;
        const sg = i % 2 ? 1 : -1;
        const m = smooth(span(r, 0.3, 1));
        const s = Math.min(0.97, (i + m) / NX[k]);
        const o = lerp(sg * reach(i / NX[k], sg), -sg * reach(s, -sg), m);
        const b = PET[k];
        set(px(b, s, 0) + b.dx * o, py(b, s, 0) + b.dy * o, a, NL * (k ? 0.34 : 0.45) * Math.sin(Math.PI * span(r, 0, 0.38)), (2 + 12 * Math.sin(Math.PI * span(r, 0.3, 1))) * U);
      } else {
        // 玉どめへ
        const e = smooth(span(q, q3, lerp(q3, 1, 0.5)));
        set(lerp(px(p, 0.97, 0), p.kx, e), lerp(py(p, 0.97, 0), p.ky, e), a, NL * 0.3 * Math.sin(Math.PI * span(q, lerp(q3, 1, 0.5), 1)), 10 * U * Math.sin(Math.PI * e));
      }
      return;
    }
    const a7 = tailDir(7);
    if (t < SEWN + RLEN) {
      const f = span(t, SEWN, SEWN + RLEN);
      const a = PET[0].a + f * TAU * 0.96;
      const rr = lerp(R * 0.4, R * 0.096, Math.min(1, f * 6));
      set(CX + Math.cos(a) * rr, CY + Math.sin(a) * rr, a7 + f * 2.2, NL * 0.12 * Math.abs(Math.sin(f * 8 * Math.PI)), 5 * U);
      return;
    }
    const aR = a7 + 2.2;
    if (t < LAST) {
      // くるっと まいて むすぶ
      const e = smooth(span(t, SEWN + RLEN, LAST));
      set(CX, CY, aR + e * TAU, NL * 0.3 * Math.sin(Math.PI * Math.min(1, e * 1.1)), 3 * U);
      return;
    }
    const restX = CX + R * 0.66;
    const restY = CY - R * 0.98;
    const restA = aR + TAU + 0.5;
    if (t < HOOK[0]) {
      const e = easeOut(span(t, LAST, LAST + 220), 3);
      set(lerp(CX, restX, e), lerp(CY, restY, e) + Math.sin(t / 110) * 2 * U * e, lerp(aR + TAU, restA, e), 0, 16 * U * e);
      return;
    }
    if (t < TUG) {
      // あなを 糸の はしへ → ひっぱって ぴん
      flow(TUG);
      const gx = fx(V0);
      const gy = fy(V0);
      const back = Math.atan2(CY - gy, CX - gx);
      const a = back + Math.round((restA - back) / TAU) * TAU;
      const e = easeInOut(span(t, HOOK[0], HOOK[1]));
      const g = easeOut(span(t, HOOK[1], HOOK[1] + 80), 2);
      const jig = t > HOOK[1] + 80 ? Math.sin(t / 8) * 1.3 * U : 0;
      const hx = endX - Math.cos(a) * NL * 0.9;
      const hy = endY - Math.sin(a) * NL * 0.9;
      set(lerp(lerp(restX, hx, e), gx, g) + jig, lerp(lerp(restY, hy, e), gy, g) + jig * 0.6, lerp(restA, a, e), 0, lerp(16, 5, e) * U + g * 8 * U);
      return;
    }
    const v = clamp01(V0 + (t - TUG) / TF);
    flow(t);
    const x = fx(v);
    const y = fy(v);
    const u = Math.max(0, v - 0.05);
    set(x, y, Math.atan2(fy(u) - y, fx(u) - x), 0, 13 * U);
  };
  const endX = CX + 13 * U; // むすんだ あとの 糸の はし
  const endY = CY - 15 * U;

  // ── 7. ほどけた 糸の 道（わくの まわりを ぐるっと まわって、右上へ）──
  const NF = 126;
  const FXV = new Float32Array(NF + 1);
  const FYV = new Float32Array(NF + 1);
  /** ほどけている 場所（いまの 花びら k・つけねからの s） */
  const rip = { k: 7, s: 1, x: CX, y: CY };
  const ripAt = (t: number) => {
    let k = 7;
    while (k > 0 && t >= UB[k]) k--;
    const a = UB[k] - UDUR[k];
    rip.k = k;
    rip.s = t < a ? 1.05 : 1 - span(t, a, UB[k]);
    const p = PET[k];
    rip.x = t < a ? CX : px(p, rip.s, 0);
    rip.y = t < a ? CY : py(p, rip.s, 0);
  };
  const ROUTE = [
    [1.1, 0.34],
    [0.8, 1.14],
    [-0.15, 1.4],
    [-1.0, 0.92],
    [-1.16, -0.32],
    [-0.62, -1.3],
  ];
  const flow = (t: number) => {
    ripAt(Math.min(t, RE));
    const P: number[][] = [[rip.x, rip.y], ...ROUTE.map(([a, b]) => [CX + a * R, CY + b * R]), [W + 40 * U, tall ? CY - R * 2.1 : -30 * U]];
    const n = P.length - 1;
    for (let i = 0; i <= NF; i++) {
      const v = i / NF;
      const f = Math.min(n - 1e-6, v * n);
      const j = Math.floor(f);
      const q = f - j;
      const a = P[Math.max(0, j - 1)];
      const b = P[j];
      const c = P[j + 1];
      const d = P[Math.min(n, j + 2)];
      const cr = (z: number) => 0.5 * (2 * b[z] + (c[z] - a[z]) * q + (2 * a[z] - 5 * b[z] + 4 * c[z] - d[z]) * q * q + (3 * b[z] - a[z] - 3 * c[z] + d[z]) * q * q * q);
      const wv = 8 * U * Math.sin(TAU * (v * 3.4 - t / 190)) * Math.sin(Math.PI * Math.min(1, v * 1.4 + 0.02));
      const th = Math.atan2(c[1] - b[1], c[0] - b[0]);
      FXV[i] = cr(0) - Math.sin(th) * wv;
      FYV[i] = cr(1) + Math.cos(th) * wv;
    }
  };
  const fAt = (A: Float32Array, v: number) => {
    const f = clamp01(v) * NF;
    const i = Math.min(NF - 1, Math.floor(f));
    return lerp(A[i], A[i + 1], f - i);
  };
  const fx = (v: number) => fAt(FXV, v);
  const fy = (v: number) => fAt(FYV, v);
  const fPath = (ctx: Ctx, v0: number, v1: number, dx = 0, dy = 0) => {
    ctx.moveTo(fx(v0) + dx, fy(v0) + dy);
    for (let i = Math.floor(v0 * NF) + 1; i < v1 * NF; i++) ctx.lineTo(FXV[i] + dx, FYV[i] + dy);
    ctx.lineTo(fx(v1) + dx, fy(v1) + dy);
  };
  const drawFlow = (ctx: Ctx, t: number) => {
    const v0 = clamp01((t - RE) / TF);
    const v1 = clamp01(V0 + (t - TUG) / TF);
    if (v1 <= v0) return;
    ctx.beginPath();
    fPath(ctx, v0, v1, 5 * U, 11 * U);
    ctx.lineJoin = "bevel";
    ctx.strokeStyle = "rgba(50,58,100,0.13)";
    ctx.lineWidth = TW * 1.5;
    ctx.stroke();
    ctx.beginPath();
    fPath(ctx, v0, v1);
    ctx.strokeStyle = css(mixRGB(DYE[rip.k], INK3, 0.62));
    ctx.lineWidth = TW * 1.5;
    ctx.stroke();
    ctx.lineWidth = TW * 0.98;
    for (let k = 0; k < 8; k++) {
      // この 色の 糸が いま いる ところ
      const a = clamp01((t - UB[k]) / TF);
      const b = k === 7 ? v1 : clamp01((t - UB[k] + UDUR[k]) / TF);
      if (b <= a) continue;
      ctx.beginPath();
      fPath(ctx, a, b);
      ctx.strokeStyle = dyes[k % dyes.length];
      ctx.stroke();
    }
    // より目
    ctx.beginPath();
    fPath(ctx, v0, v1);
    ctx.lineCap = "butt";
    ctx.setLineDash([TW * 1.6, TW * 2]);
    ctx.lineDashOffset = -((t * 0.9) % 1000);
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = TW * 0.42;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "round";
  };

  // ── 8. しろ（糸まきを わたる → 糸に つかまる）──
  const CATCH = RE + TF * 0.27;
  const man = { on: false, img: SHIRO[0], x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  const manAt = (t: number) => {
    const top = SPY - SPH;
    man.on = t > SPOOL0 + 120;
    man.img = SHIRO[Math.floor(t / 190) % 2];
    man.rot = 0;
    man.sx = 1;
    man.sy = 1;
    man.y = top;
    let k = 7;
    while (k > 0 && t < PS[k]) k--;
    if (t < PS[0]) {
      // 左から ぴょん
      const p = span(t, SPOOL0 + 120, PS[0]);
      man.x = lerp(spx(0) - 60 * U, spx(0), p);
      man.y = top + 30 * U * (1 - p) - 4 * 62 * U * p * (1 - p);
      man.img = SHIRO[3];
      return;
    }
    man.x = spx(k);
    const land = spring(t - PS[k], 0.75);
    man.sy = 1 - 0.2 * land;
    man.sx = 1 + 0.12 * land;
    if (k < 7) {
      const len = Math.min(230, DUR[k] * 0.62);
      const p = span(t, PS[k + 1] - len, PS[k + 1]);
      if (p > 0) {
        man.x = lerp(spx(k), spx(k + 1), p);
        man.y = top - 4 * 30 * U * p * (1 - p);
        man.img = SHIRO[3];
        man.sx = man.sy = 1;
      }
      return;
    }
    if (t < HOOK[0]) {
      if (t > LAST) {
        const u = (t - LAST) / 190;
        man.img = SHIRO[2];
        man.y = top - 15 * U * Math.abs(Math.sin(Math.PI * Math.min(2, u)));
      }
      return;
    }
    if (t < CATCH - 210) {
      // ほどけてる！ と あわてる
      if (t > TUG + 40) {
        man.y = top - 9 * U * Math.abs(Math.sin((t - TUG) / 52));
        man.img = SHIRO[Math.floor(t / 80) % 2 ? 3 : 0];
        man.x = spx(7) + Math.sin(t / 38) * 3 * U;
      }
      return;
    }
    if (t < CATCH) {
      const p = span(t, CATCH - 210, CATCH);
      flow(CATCH);
      const x1 = fx(0.27);
      const y1 = fy(0.27) + SH;
      man.x = lerp(spx(7), x1, p);
      man.y = lerp(top, y1, p) - 4 * 26 * U * p * (1 - p);
      man.img = SHIRO[p < 0.6 ? 3 : 2];
      return;
    }
    const v = (t - RE) / TF;
    man.on = v < 1;
    man.img = SHIRO[2];
    man.x = fx(v);
    man.y = fy(v) + SH;
    man.rot = 0.5 * Math.sin((t - CATCH) / 46) + (fx(Math.min(1, v + 0.03)) < fx(v) ? -0.5 : 0.4);
  };

  // ── 9. 字 ──
  const word = (ctx: Ctx, txt: string, x: number, y: number, size: number, col: string, sc: number, rot: number) => {
    if (sc < 0.04) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.font = `${Math.round(size)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = size * 0.42;
    ctx.strokeText(txt, 0, 0);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = size * 0.25;
    ctx.strokeText(txt, 0, 0);
    ctx.fillStyle = col;
    ctx.fillText(txt, 0, 0);
    ctx.restore();
  };
  /** ぽんと 出て、しゅっと 小さく なって 消える 字 */
  const say = (ctx: Ctx, t: number, a: number, b: number, txt: string, x: number, y: number, size: number, col: string, rot: number) => {
    if (t > a && t < b) word(ctx, txt, x, y, size, col, lerp(0.35, 1, easeBack(span(t, a, a + 120))) * (1 - smooth(span(t, b - 80, b))), rot);
  };

  // ── 10. 音 ──
  const POPT = (k: number) => 1300 + k * 420; // 動きを へらす とき：花びらが あらわれる 時刻
  const notes: Note[] = [];
  for (let k = 0; k < 8; k++) notes.push({ t: calm ? POPT(k) : BLOOM[k], n: SCALE[k], kind: "box", v: 0.58 });
  if (calm) {
    [0, 4, 7, 12].forEach((n, i) => notes.push({ t: 4760 + i * 70, n, kind: "box", v: 0.4 }));
  } else {
    notes.push({ t: WOVEN[0], kind: "swish", v: 0.3 });
    notes.push({ t: HOOP[1], n: -12, kind: "box", v: 0.5 });
    notes.push({ t: HOOP[1] + 2, n: -17, kind: "pop", v: 0.45 });
    for (let k = 0; k < 8; k++) notes.push({ t: SPOOL0 + k * 34 + 60, n: 12 + (k % 4), kind: "pop", v: 0.1 });
    // ちくちく
    for (let i = 0; i < NO; i++) notes.push({ t: PS[0] + DUR[0] * lerp(cuts(0)[0], cuts(0)[1], (i + 0.2) / NO) + 30, n: i % 2 ? 19 : 16, kind: "pluck", v: 0.16 });
    for (let k = 0; k < 8; k++) {
      const [, q2, q3] = cuts(k);
      for (let i = 0; i < NX[k]; i++) notes.push({ t: PS[k] + DUR[k] * lerp(q2, q3, (i + 0.5) / NX[k]), n: SCALE[k] + (i % 2 ? 7 : 12), kind: "pluck", v: 0.13 });
      notes.push({ t: PS[k] + DUR[k] * 0.95, n: SCALE[k] + 12, kind: "pop", v: 0.22 });
    }
    for (let i = 0; i < 8; i += 2) notes.push({ t: SEWN + 14 + i * 27, n: SCALE[i] + 12, kind: "pop", v: 0.16 });
    [0, 7, 12, 16].forEach((n, i) => notes.push({ t: LAST + i * 14, n, kind: i ? "box" : "bell", v: 0.4 }));
    for (let k = 0; k < 8; k++) notes.push({ t: LAST + 90 + k * 34, n: SCALE[k] + 12, kind: "box", v: 0.16 });
    notes.push({ t: HOOK[1], n: 4, kind: "pluck", v: 0.4 });
    // しゅるるる（高い ド → ド）
    notes.push({ t: TUG, kind: "swish", v: 0.6 });
    notes.push({ t: TUG + 420, kind: "swish", v: 0.5 });
    for (let k = 7; k >= 0; k--) notes.push({ t: UB[k] - UDUR[k], n: SCALE[k], kind: "pluck", v: 0.5 });
    notes.push({ t: CATCH, n: 12, kind: "pop", v: 0.4 });
    notes.push({ t: FLAT[0], kind: "swish", v: 0.3 });
  }
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: (calm ? 6800 : FLAT[1] - 120) + i * 60, n, kind: "box", v: 0.36 }));
  notes.sort((a, b) => a.t - b.t);

  // はじめの こまが おそく ならないように、描いておいた 絵と 字を ここで できあがらせる
  {
    const x = canvas(8, 8).getContext("2d");
    if (x) {
      for (const c of ALL) x.drawImage(c, 0, 0, 1, 1);
      x.font = `${Math.round(34 * U)}px ${font}`;
      x.fillText("ちくきゅっしるる〜できたあ！", 0, 8);
      x.getImageData(0, 0, 1, 1);
    }
  }

  // ── 11. 花（どこまで できたか）──
  const drawPetal = (ctx: Ctx, k: number, t: number) => {
    const p = PET[k];
    const put = (c: HTMLCanvasElement) => blit(ctx, c, p.ox, p.oy);
    if (t >= TUG) {
      // ほどけていく
      const s = 1 - span(t, UB[k] - UDUR[k], UB[k]);
      if (s <= 0) return;
      if (s >= 1) {
        put(p.done);
        drawKnot(ctx, KNOT[k], p.kx, p.ky);
        return;
      }
      ctx.save();
      clipTo(ctx, p, s * 1.04);
      put(p.done);
      ctx.restore();
      return;
    }
    const [, q2, q3] = cuts(k);
    const q = (t - PS[k]) / DUR[k];
    if (q <= 0) return;
    const s = sewnTo(k, t);
    // ふち
    if (k === 0 && q < q2) {
      const n = sewnDash(t);
      ctx.lineCap = "round";
      for (let i = 0; i < n; i++) {
        const d = p.dash[i];
        const g = clamp01(n - i);
        stitch(ctx, [d[0], d[1], lerp(d[0], d[2], g), lerp(d[1], d[3], g)], k);
      }
      return;
    }
    if (q < q3 && s < 1) {
      if (k) {
        ctx.save();
        clipTo(ctx, p, s + 0.16 * span(q, cuts(k)[0] * 0.9, cuts(k)[0] * 1.6));
        put(p.out);
        ctx.restore();
      } else put(p.out);
      if (s > 0) {
        ctx.save();
        clipTo(ctx, p, Math.ceil(s * NS) / NS);
        put(p.sat[0]);
        ctx.restore();
      }
      return;
    }
    // つや：さいた とき と、ぜんぶ できた とき
    const g = Math.max(bump(t, BLOOM[k] - 30, BLOOM[k] + 260), bump(t, LAST + 60 + k * 36, LAST + 340 + k * 36));
    // さいた とき、ぷくっと ふくらむ
    const z = 1 + 0.09 * bump(t, BLOOM[k], BLOOM[k] + 170) + 0.05 * bump(t, LAST, LAST + 190);
    ctx.save();
    if (z > 1.003) {
      const mx = px(p, 0.3, 0);
      const my = py(p, 0.3, 0);
      ctx.translate(mx, my);
      ctx.scale(z, z);
      ctx.translate(-mx, -my);
    }
    const lay = (c: HTMLCanvasElement) => (z > 1.003 ? ctx.drawImage(c, p.ox / dpr, p.oy / dpr, c.width / dpr, c.height / dpr) : put(c));
    lay(p.done);
    if (g > 0.02 && p.sat[1]) {
      ctx.globalAlpha = g;
      lay(p.sat[1]);
    }
    ctx.restore();
    const kn = easeBack(span(q, 0.93, 1.05));
    if (q > 0.93) drawKnot(ctx, KNOT[k], p.kx, p.ky, kn);
  };
  const drawFlower = (ctx: Ctx, t: number) => {
    for (let k = 0; k < 8; k++) drawPetal(ctx, k, t);
    if (t > SEWN && t < TUG + 100) {
      for (let i = 0; i < 8; i++) {
        const a = SEWN + (i * RLEN) / 8 + 14;
        if (t > a) drawKnot(ctx, DOT[i], dotX(i), dotY(i), easeBack(span(t, a, a + 90)) * (1 - span(t, TUG + 10 + (7 - i) * 6, TUG + 50 + (7 - i) * 6)));
      }
      const c = span(t, SEWN + RLEN + 40, LAST);
      if (c > 0) drawKnot(ctx, CORE, CX, CY, easeBack(c) * (1 + 0.3 * bump(t, LAST, LAST + 150)) * (1 - span(t, TUG, TUG + 50)));
    }
  };

  // ── 12. 糸まき ──
  const drawSpools = (ctx: Ctx, t: number) => {
    const out = span(t, LIFT[0] - 60, LIFT[1]);
    for (let k = 0; k < 8; k++) {
      const p = calm ? 1 : span(t, SPOOL0 + k * 34, SPOOL0 + k * 34 + 170);
      if (p <= 0) continue;
      const x = spx(k);
      const go = out > 0 ? (H - SPY + 60 * U) * clamp01(out * 1.35 - k * 0.04) ** 2 : 0;
      if (go > H - SPY + 50 * U) continue;
      const y = SPY + go;
      const act = !calm && t >= PS[k] && t < (k < 7 ? PS[k + 1] : LAST);
      const sq = spring(t - PS[k], 0.75);
      if (act || p < 1) {
        const f = act ? lerp(1, 0.15, span(t, PS[k], k < 7 ? PS[k + 1] : SEWN)) : 1;
        const sc = p < 1 ? easeBack(p) : 1;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(sc * (1 + 0.1 * sq), sc * (1 - 0.16 * sq));
        ctx.lineCap = "round";
        spool(ctx, k, 0, 0, f, (t - PS[k]) / 26);
        ctx.restore();
      } else {
        const img = SPOOL[t >= (calm ? POPT(k) + 300 : PS[k] + DUR[k]) ? 1 : 0][k];
        blit(ctx, img, dev(x) - Math.floor(SPW / 2), dev(y + 6 * U) - SPT);
      }
    }
  };
  /** 糸まき → はりの あな → さいごの ぬい目 */
  const drawSupply = (ctx: Ctx, t: number) => {
    if (t < PS[0] - 120 || t >= LAST) return;
    let k = 7;
    while (k > 0 && t < PS[k]) k--;
    const x0 = spx(k) + 9 * U;
    const y0 = SPY - 30 * U;
    const ex = eyeX();
    const ey = eyeY();
    const sw = Math.sin(t / 90) * 6 * U;
    const c1x = x0 + 16 * U + sw;
    const c1y = y0 - 70 * U;
    const c2x = ex + Math.cos(nd.a) * 70 * U - sw;
    const c2y = ey + Math.sin(nd.a) * 50 * U + 46 * U;
    const p = clamp01((t - (PS[k] - (k ? 0 : 120))) / (k ? 70 : 120));
    // のびてくる：曲線の はじめの p だけ
    const q = 1 - (1 - p) ** 2;
    const a1x = lerp(x0, c1x, q);
    const a1y = lerp(y0, c1y, q);
    const mx = lerp(c1x, c2x, q);
    const my = lerp(c1y, c2y, q);
    const a2x = lerp(a1x, mx, q);
    const a2y = lerp(a1y, my, q);
    const b1x = lerp(mx, lerp(c2x, ex, q), q);
    const b1y = lerp(my, lerp(c2y, ey, q), q);
    const tx = lerp(a2x, b1x, q);
    const ty = lerp(a2y, b1y, q);
    ctx.strokeStyle = "rgba(50,58,100,0.12)";
    ctx.lineWidth = TW * 1.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0 + 4 * U, y0 + 6 * U);
    ctx.bezierCurveTo(a1x + 4 * U, a1y + 9 * U, a2x + 4 * U, a2y + 10 * U, tx + 4 * U, ty + 9 * U);
    ctx.stroke();
    thread(
      ctx,
      () => {
        ctx.moveTo(x0, y0);
        ctx.bezierCurveTo(a1x, a1y, a2x, a2y, tx, ty);
      },
      DYE[k],
      TW,
      t * 0.12,
    );
    if (t < PS[k] + DUR[k] * cuts(k)[0] || p < 1) return;
    // あな → ぬい目（ゆるく たるむ）
    const lx = nd.x;
    const ly = nd.y;
    const sag = (5 + nd.h * 1.1) * 1.2;
    thread(
      ctx,
      () => {
        ctx.moveTo(ex, ey);
        ctx.quadraticCurveTo((ex + lx) / 2 - Math.sin(nd.a) * sag, (ey + ly) / 2 + Math.cos(nd.a) * sag, lx, ly);
      },
      DYE[k],
      TW,
    );
  };

  const end = calm ? 7260 : END;
  const off: [number, number] = calm ? [6860, 7220] : FADE;
  return {
    end,
    // カードの見本：8 まい さいて、きゅっと むすんだ ところ
    preview: calm ? 5400 : LAST + 210,
    notes,
    dispose() {
      for (const c of ALL) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash([]);
      if (t >= end) {
        ctx.clearRect(0, 0, W, H);
        return;
      }
      const cw = CLOTH.width;
      const ch = CLOTH.height;
      const white = () => {
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, W, H);
      };
      if (t <= WOVEN[0]) {
        white();
        return;
      }
      if (calm) {
        // ── 動きを へらす：じわっと 入れかわる だけ ──
        if (t < 6700) {
          blit(ctx, SCENE, 0, 0);
          blit(ctx, GUIDE, dev(CX) - Math.floor(GS / 2), dev(CY) - Math.floor(GS / 2));
          for (let k = 0; k < 8; k++) {
            const g = smooth(span(t, POPT(k), POPT(k) + 340));
            if (g <= 0) break;
            ctx.globalAlpha = g;
            blit(ctx, PET[k].done, PET[k].ox, PET[k].oy);
            drawKnot(ctx, KNOT[k], PET[k].kx, PET[k].ky);
            drawKnot(ctx, DOT[k], dotX(k), dotY(k));
          }
          const g = smooth(span(t, 4700, 5050));
          if (g > 0) {
            ctx.globalAlpha = g;
            drawKnot(ctx, CORE, CX, CY);
            for (const b of BLM) drawKnot(ctx, TINT[b.big][b.k], b.x, b.y);
          }
          ctx.globalAlpha = 1;
          drawSpools(ctx, t);
          drawShiro(ctx, SHIRO[t > 4700 ? 2 : 0], spx(7), SPY - SPH);
        }
        const wh = Math.max(1 - smooth(span(t, 200, 900)), smooth(span(t, 5900, 6700)));
        if (wh > 0) {
          ctx.globalAlpha = wh;
          white();
          ctx.globalAlpha = 1;
        }
      } else {
        // ── ぬの ──
        const edge = (e: [number, number]) => Math.round(lerp(-BAND, cw, easeInOut(span(t, e[0], e[1]))));
        if (t < WOVEN[1] || t >= FLAT[0]) {
          // すーっと なでると、うしろが ぬのに（さいごは 紙に）なる
          const back = t >= FLAT[0];
          const x = edge(back ? FLAT : WOVEN);
          const l = Math.max(0, x);
          const r = Math.min(cw, x + BAND);
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.imageSmoothingEnabled = false; // たてに のばす だけ
          ctx.fillStyle = paper;
          if (back) {
            if (l < cw) ctx.drawImage(CLOTH, l, 0, cw - l, ch, l, 0, cw - l, ch);
            if (l > 0) ctx.fillRect(0, 0, l, ch);
          } else {
            if (r > 0) ctx.drawImage(CLOTH, 0, 0, r, ch, 0, 0, r, ch);
            if (r < cw) ctx.fillRect(Math.max(0, r), 0, cw, ch);
          }
          if (x < cw) {
            ctx.drawImage(bands[back ? 1 : 0], x, 0, BAND, ch);
            ctx.drawImage(RIDGE, x + Math.round(BAND * (back ? 0.5 : 0.2)), 0, RIDGE.width, ch);
          }
          ctx.restore();
        } else if (t < HOOP[1] || t >= LIFT[0]) blit(ctx, CLOTH, 0, 0);
        else blit(ctx, SCENE, 0, 0);
        // わくが おりてくる・はずれる
        if (t > HOOP[0] && t < HOOP[1]) {
          const p = span(t, HOOP[0], HOOP[1]);
          const e = p * p * (3 - 2 * p);
          const up = (1 - e) * 70 * U;
          ctx.save();
          ctx.globalAlpha = 0.14 * e;
          ctx.translate(CX + 4 * U + up * 0.5, CY + 6 * U + up);
          ring(ctx, R + HW / 2, HW * (1 + (1 - e) * 0.6), "#3a3550");
          ctx.restore();
          ctx.save();
          ctx.globalAlpha = smooth(p * 2.2);
          ctx.translate(CX, CY - up * 0.6);
          ctx.scale(1 + 0.2 * (1 - e), 1 + 0.2 * (1 - e));
          hoop(ctx, false);
          ctx.restore();
        }
        if (t >= LIFT[0] && t < LIFT[1]) {
          const p = span(t, LIFT[0], LIFT[1]);
          ctx.save();
          ctx.globalAlpha = 1 - smooth(p);
          ctx.translate(CX, CY - 60 * U * p * p);
          ctx.scale(1 + 0.22 * p * p, 1 + 0.22 * p * p);
          hoop(ctx, false);
          ctx.restore();
        }
        // チャコの 下絵（くるっと 1 まわりで あらわれる）
        const ga = t < CHALK[0] ? 0 : 1 - smooth(span(t, RE + 60, RE + 260));
        if (ga > 0) {
          const g = span(t, CHALK[0], CHALK[1]);
          ctx.save();
          if (g < 1) {
            ctx.beginPath();
            ctx.moveTo(CX, CY);
            ctx.arc(CX, CY, R, -Math.PI / 2, -Math.PI / 2 + TAU * easeInOut(g));
            ctx.closePath();
            ctx.clip();
          }
          ctx.globalAlpha = ga;
          blit(ctx, GUIDE, dev(CX) - Math.floor(GS / 2), dev(CY) - Math.floor(GS / 2));
          ctx.restore();
        }
        needleAt(t);
        if (t > LAST && t < RE + 60) drawBlooms(ctx, t);
        if (t > PS[0] && t < RE) drawFlower(ctx, t);
        // わくが はまった ときの 光
        if (t >= HOOP[1] && t < HOOP[1] + 260) {
          const e = span(t, HOOP[1], HOOP[1] + 260);
          ctx.globalAlpha = 1 - e;
          ctx.save();
          ctx.translate(CX, CY);
          ring(ctx, R * lerp(1.1, 1.28, easeOut(e, 2)), 5 * U * (1 - e), "#ffffff");
          ctx.restore();
          ctx.fillStyle = "#f3c34c";
          twinkle(ctx, CX + 27 * U, CY - R - HW - 6 * U, 17 * U * Math.sin(Math.PI * e));
          ctx.globalAlpha = 1;
        }
        drawSpools(ctx, t);
        // むすんだ あとの 糸の はし（ちょろっ）
        if (t > LAST && t < TUG) {
          const hk = t >= HOOK[1];
          const ex = hk ? eyeX() : endX;
          const ey = hk ? eyeY() : endY + Math.sin(t / 120) * U;
          thread(
            ctx,
            () => {
              ctx.moveTo(CX, CY);
              if (hk) ctx.quadraticCurveTo((CX + ex) / 2, (CY + ey) / 2 + 3 * U, ex, ey);
              else ctx.bezierCurveTo(CX + 4 * U, CY - 16 * U, CX + 16 * U, CY - 4 * U, ex, ey);
            },
            DYE[7],
            TW,
          );
        }
        if (t >= TUG && t < RE + TF) {
          flow(t);
          drawFlow(ctx, t);
        }
        drawSupply(ctx, t);
        manAt(t);
        if (man.on) drawShiro(ctx, man.img, man.x, man.y, man.rot, man.sx, man.sy);
        drawNeedle(ctx);
        // ── 字と きらきら ──
        if (!mini) {
          for (let i = 0; i < 4; i++) {
            const a = PS[0] + 70 + i * 250;
            say(ctx, t, a, a + 270, "ちく", CX + (i % 2 ? 1 : -1) * R * (0.5 + 0.05 * i), CY - R * (0.64 - 0.11 * i), 24 * U, dyes[0], (i % 2 ? 1 : -1) * 0.12);
          }
          say(ctx, t, LAST, LAST + 400, "きゅっ", WX, WY, 38 * U, dyes[7], -0.05);
          const clampX = (v: number, m: number) => Math.max(m * U, Math.min(W - m * U, v));
          const sx = clampX(spx(7), 56);
          const sy = SPY - SPH - SH - 32 * U;
          say(ctx, t, LAST + 120, HOOK[0] + 120, "できた！", sx - 10 * U, sy - 4 * U, 25 * U, dyes[0], -0.05);
          say(ctx, t, TUG + 40, TUG + 460, "あっ！", sx - 4 * U, sy, 27 * U, dyes[5], 0.06);
          say(ctx, t, CATCH + 30, RE + TF * 0.97, "わ〜い！", clampX(man.x + 8 * U, 56), man.y - SH - 26 * U, 24 * U, dyes[0], 0.05);
          say(ctx, t, TUG + 20, RE, "しゅるるる〜", WX, WY, 34 * U, dyes[rip.k], Math.floor(t / 70) % 2 ? -0.07 : -0.03);
        }
        if (t > LAST && t < LAST + 460) {
          const e = span(t, LAST, LAST + 460);
          for (let i = 0; i < 8; i++) {
            const rr = R * (0.3 + 0.62 * easeOut(e, 2));
            ctx.fillStyle = dyes[i];
            const a = PET[i].a + TAU / 16;
            twinkle(ctx, CX + Math.cos(a) * rr, CY + Math.sin(a) * rr, R * 0.085 * Math.sin(Math.PI * e));
          }
        }
      }
      // ── 白紙が うすく 消えて、下の ページが 見える ──
      const fade = smooth(span(t, off[0], off[1]));
      if (fade > 0) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.globalAlpha = fade;
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
    },
  };
};
