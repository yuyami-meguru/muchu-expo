/*
 * おまけの演出「ひつじ」（2027 年は ひつじ年）：画面いっぱいの白紙が、ぽこぽこ ふくらんで もこもこの 毛に なる。
 * 毛に なった 紙は、まん中へ ぎゅっと 集まって まるい 体に（まわりから、春の 空と 草原が 見えてくる）。
 * 顔・足・しっぽが ぽんと 出て、白い バンダナを まいた ひつじが 立ち上がる（「メェ〜」）。草原に 白い 紙の さくが 立つ。
 * ひつじが 走りだして、さくを 1 こずつ ぴょんと とびこえる。とびこえた さくは バンダナの 8 色に そまって、数が うかぶ（1 … 8。ドレミファソラシド）。
 * 8 こ とびこえたら、空へ 大きく ジャンプ。毛が ほどけて 8 色の ひつじ雲に なり、ふわふわ はなれていく。
 * 雲は ふくらんで 画面いっぱいに つながり、白紙に もどる。うすく 消えて、下のページが見える。
 * v0.52.0（2026-12-15 ユーザー「22 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。120〜640：紙が ぽこぽこ ふくらんで、毛の もように
 * - 430〜1290：毛の 紙が まん中へ 集まって、まるい 体に（ふちは もこもこ）。草原に ぽよんと おりる
 * - 1310：顔が ぽん。1380〜：足が 出て 立ち上がる。1450：しっぽ。1460〜：白い さくが ぽこぽこ 立つ。1500〜2150：「メェ〜」
 * - 1850〜：走りだす。2350〜：340 ミリ秒ごとに さくを とびこえる（さくが 上から 8 色に そまって、上に 1 … 8）
 * - 4880〜5300：ゆっくり 止まる（目は にこにこ）。5320〜：かがんで、5460〜：空へ ジャンプ
 * - 5900：毛が ほどけて 8 つの 雲に（雲の 色は 8 色の パステル）。雲は はなれて、ふくらんで、6950 には 画面いっぱいの 白紙。
 *   6980〜7280：うすく 消える。7300 で終わり
 * - 動きを へらす 設定の 人（白紙の 演出の 部屋から 見たとき）には、走る・とぶ・集まる 動きを やめる。白紙から じわっと 草原の ひつじに なり、
 *   手前に ならんだ 8 この さくが 1 こずつ 色に そまって 数が ならぶ。さいごは じわっと 白紙に もどる
 *
 * 作り：
 * - 毛は「まるの あつまり」。しん（だ円）と、ふちに ならべた まると、中の まる（6 角の ます目）。
 *   線の色で 少し 大きく ぬって（りんかく）→ かげの色で ぬって → 左上に ずらした 少し 小さな まるを 白で ぬる（右下に かげが のこって もこもこに 見える）
 * - 紙から 体へ 集まる ところは、しんを「四角に 近い 形 → だ円」に かえながら 小さく する（ふちの まるは、まわりの 長さで 毎こま ならべなおす）
 * - 空（BG）は はじめに 1 まい。遠くの 丘（HILLS）は 横に 長い 1 まいを すこし ずらして、草原（GROUND）は つなぎ目の ない 1 まいを ならべて 置く。
 *   どれも 画面の点の 1:1 で 置く（大きさを かえて 置くと 重い）。さくも、白い 絵と 8 色の 絵を はじめに 描いておく
 * - さいごの 雲は、画面を おおう 6 角の ます目の まるが、8 つの 雲から 出て ふくらむ。かぶさりきる 少し 前から、紙の 色を うすく かさねて すき間を なくす
 * - ぼかしの filter・shadowBlur は使わない。動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、丘の 形・雲・草が 少し変わる。終わったら dispose で 裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, lerp, paperGrain, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const FLUFF: [number, number] = [120, 640]; // 紙が ふくらんで 毛の もように
const GATHER: [number, number] = [430, 1290]; // まん中へ 集まって まるい 体に
const HEAD_T = 1310; // 顔が ぽん
const LEGS_T = 1380; // 足が 出て 立ち上がる
const TAIL_T = 1450; // しっぽ
const FENCE0 = 1460; // さくが 立つ（FENCE_GAP ごと）
const FENCE_GAP = 60;
const MEE: [number, number] = [1500, 2150]; // 「メェ〜」
const BLINKS = [1780, 3480];
const RUN0 = 1850; // 走りだす
const ACC = 300; // はやく なるまで
const HOP0 = 2350; // 1 こ目の さくの 真上（ここから BEAT ごと）
const BEAT = 340;
const HOP_LEN = 290; // 1 回の ジャンプの 長さ
const LAST = HOP0 + 7 * BEAT;
const DEC0 = LAST + 150; // ゆっくり 止まる
const DEC = 420;
const CROUCH: [number, number] = [5320, 5460]; // かがむ
const LEAP: [number, number] = [5460, 6000]; // 空へ ジャンプ
const POOF = 5900; // 毛が ほどけて 雲に
const DRIFT = 600; // 雲が はなれる 長さ
const SWELL0 = 300; // 雲が ふくらみはじめる（POOF から）
const SWELL_LEN = 340;
const WHITE = 6950; // 画面いっぱいの 白紙
const FADE: [number, number] = [6980, 7280]; // うすく 消える
const TAU = Math.PI * 2;
const INK = "#1f2547";
const FACE = "#433b55"; // 顔と 足
const FACE_FAR = "#332d42"; // むこうがわの 耳と 足
const FACE_L = "#5d5472";
const HOOF = "#2b2638";
const WOOL_HI = "#ffffff";
const WOOL_SH = "#d5dbea";
const WOOL_LN = "#8b94b5";

type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
const rgbOf = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixRGB = (a: RGB, b: RGB, t: number): RGB => {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
const css = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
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
  const tall = H >= W * 1.05;
  // 動きを へらす 設定（自動の 演出には 出ないので、ここに 来るのは 白紙の 演出の 部屋から 見たとき だけ）
  let calm = false;
  try {
    calm = !mini && typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    /* 分からなければ、ふつうの 動き */
  }
  const dyes = env.dyes;
  const paper = env.paper;
  const PAPER = rgbOf(/^#[0-9a-f]{6}$/i.test(paper) ? paper : "#fbfaf6");
  const DYE = dyes.map((d) => rgbOf(d));
  const HI = rgbOf(WOOL_HI);
  const SH = rgbOf(WOOL_SH);
  const LN = rgbOf(WOOL_LN);
  const R0 = rng((env.seed + 29) * 7577 + 613);
  const font = mini ? env.font : env.pixelFont;
  try {
    void document.fonts?.load?.(`20px ${font}`, "メェ〜12345678").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 大きさ（bh：体の たての 半分）──
  const GY = H * (mini ? 0.8 : tall ? 0.73 : 0.78); // 地面
  const bh = mini ? H * 0.16 : tall ? Math.min(W * 0.15, H * 0.085) : Math.min(H * 0.1, W * 0.075);
  const bw = bh * 1.42;
  const LL = bh * 0.56; // 足の 見える 長さ
  const FOOT = bh * 0.74 + LL; // 体の まん中から 足の 下まで
  const SX = calm ? W * 0.5 : W * (mini ? 0.34 : tall ? 0.4 : 0.33); // ひつじの 場所（体の まん中）
  const SY = GY - FOOT; // 立っている ときの 体の まん中
  const BALL_Y = GY - bh * 0.93; // 足が 出る 前（毛の まりが 草に のっている）
  const FH = bh * 0.95; // さくの 高さ
  const FW = bh * 1.3;
  const HH = bh * 1.4; // とぶ 高さ
  const D = bw * 2.4; // さくの 間かく
  const V = D / BEAT; // 走る はやさ（1 ミリ秒の 点）
  const LW = Math.max(1.5, bh * 0.19); // 足の 太さ
  const LINE = Math.max(1, bh * 0.035); // りんかくの 太さ
  const NPX = mini ? Math.max(10, bh * 0.7) : Math.max(16, Math.min(bh * 0.75, 46)); // 数の 字
  const LPX = Math.max(13, Math.min(S * 0.05, 28)); // ふきだしの 字
  const NUM_Y = SY - HH - bh * 1.1 - NPX * 0.75; // 数が うかぶ 高さ（ジャンプの いちばん 上の ひつじより 上）

  // ── 2. 走った きょり（ゆっくり 走りだして、さいごは ゆっくり 止まる）──
  const G0 = (t: number) => {
    if (t <= RUN0) return 0;
    const a1 = RUN0 + ACC;
    if (t < a1) return (t - RUN0) ** 2 / (2 * ACC);
    if (t < DEC0) return ACC / 2 + (t - a1);
    const g2 = ACC / 2 + (DEC0 - a1);
    if (t < DEC0 + DEC) {
      const u = t - DEC0;
      return g2 + u - (u * u) / (2 * DEC);
    }
    return g2 + DEC / 2;
  };
  /** 走る はやさの わりあい（0〜1） */
  const speedAt = (t: number) => (calm || t <= RUN0 ? 0 : t < RUN0 + ACC ? (t - RUN0) / ACC : t < DEC0 ? 1 : 1 - clamp01((t - DEC0) / DEC));
  const scroll = (t: number) => (calm ? 0 : V * G0(t));
  const TOTAL = calm ? 0 : V * G0(END);
  // さく k の 場所（世界の x）。HOP0 + k×BEAT に ひつじの 真下に くる
  const X0 = SX + V * G0(HOP0);
  const hopT = (k: number) => HOP0 + k * BEAT;
  // 動きを へらす ときは、さくを 手前の 草原に ならべておく（少し 小さく）
  const CALM_K = Math.min(0.62, (((0.8 * W) / 7) * 0.85) / FW);
  const calmFX = (k: number) => W * (0.1 + (0.8 * k) / 7);
  const CALM_Y = GY + (H - GY) * 0.55;

  // ── 3. 空・丘・草原・雲（はじめに 描いておく）──
  const grainOn = (x: Ctx, w: number, h: number) => {
    const p = x.createPattern(paperGrain(), "repeat");
    if (!p) return;
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 0.85;
    x.fillStyle = p;
    x.fillRect(0, 0, w, h);
    x.restore();
  };
  const BG = canvas(W * dpr, H * dpr);
  {
    const x = BG.getContext("2d");
    if (x) {
      const g = x.createLinearGradient(0, 0, 0, GY * dpr);
      g.addColorStop(0, "#8fcdf6");
      g.addColorStop(0.55, "#c4e6fb");
      g.addColorStop(1, "#eef8ff");
      x.fillStyle = g;
      x.fillRect(0, 0, BG.width, BG.height);
      if (!mini) grainOn(x, BG.width, BG.height);
    }
  }
  // 遠くの 丘（2 れつ）と、小さな 紙の 木。横に 長い 1 まい
  const PAR = 0.22;
  const HILL_H = H * (mini ? 0.2 : tall ? 0.15 : 0.2);
  const HW = W + PAR * TOTAL + 8;
  const HILLS = canvas(HW * dpr, (HILL_H + 4) * dpr);
  {
    const x = HILLS.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ph = [TAU * R0(), TAU * R0(), TAU * R0(), TAU * R0()];
      const k1 = TAU / (S * 1.3);
      const k2 = TAU / (S * 0.47);
      const k3 = TAU / (S * 0.9);
      const k4 = TAU / (S * 0.33);
      const near = (px: number) => HILL_H + 2 - HILL_H * 0.55 * (0.55 + 0.3 * Math.sin(px * k3 + ph[2]) + 0.15 * Math.sin(px * k4 + ph[3]));
      x.beginPath();
      x.moveTo(0, HILL_H + 4);
      for (let px = 0; px <= HW + 6; px += 6) x.lineTo(px, HILL_H + 2 - HILL_H * 0.95 * (0.55 + 0.3 * Math.sin(px * k1 + ph[0]) + 0.15 * Math.sin(px * k2 + ph[1])));
      x.lineTo(HW + 6, HILL_H + 4);
      x.closePath();
      x.fillStyle = "#c6e7cf";
      x.fill();
      // 小さな 紙の 木（遠くの 丘の 上。まるい 頭と、みき）
      const nT = Math.max(2, Math.round(HW / (S * 0.3)));
      for (let i = 0; i < nT; i++) {
        const px = (HW * (i + 0.3 + 0.4 * R0())) / nT;
        const s = S * (mini ? 0.03 : 0.022 + 0.01 * R0());
        const by = near(px) + s * 0.4;
        x.fillStyle = "#94876a";
        x.fillRect(px - s * 0.12, by - s * 0.9, s * 0.24, s * 0.9);
        x.fillStyle = "#8fcf97";
        x.beginPath();
        x.arc(px, by - s * 1.3, s * 0.72, 0, TAU);
        x.fill();
        x.fillStyle = "#b0dfb3";
        x.beginPath();
        x.arc(px - s * 0.22, by - s * 1.48, s * 0.36, 0, TAU);
        x.fill();
      }
      x.beginPath();
      x.moveTo(0, HILL_H + 4);
      for (let px = 0; px <= HW + 6; px += 6) x.lineTo(px, near(px));
      x.lineTo(HW + 6, HILL_H + 4);
      x.closePath();
      x.fillStyle = "#a8d9b0";
      x.fill();
      if (!mini) grainOn(x, HILLS.width, HILLS.height);
    }
  }
  // 草原（つなぎ目の ない 1 まい。横に ならべて 置く）
  const TW = Math.max(64, 2 * Math.round(S * 0.31));
  const GH = H - GY + 2;
  const GROUND = canvas(TW * dpr, GH * dpr);
  {
    const x = GROUND.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.fillStyle = "#8fd089";
      x.fillRect(0, 0, TW, GH);
      x.fillStyle = "#84c77e";
      x.fillRect(0, GH * 0.42, TW, GH);
      x.fillStyle = "#79bd74";
      x.fillRect(0, GH * 0.78, TW, GH);
      x.fillStyle = "#b5e5aa";
      x.fillRect(0, 0, TW, Math.max(2, S * 0.008));
      // 草の「w」と 小さな 花（はしを またぐ ものは 両がわに 描く：つなぎ目を 見せない）
      x.strokeStyle = "#5fae68";
      x.lineWidth = Math.max(1, S * 0.004);
      x.lineJoin = "round";
      x.lineCap = "round";
      const nG = mini ? 3 : 9;
      for (let i = 0; i < nG; i++) {
        const px = TW * R0();
        const py = GH * (0.18 + 0.7 * R0());
        const s = S * (0.008 + 0.006 * R0()) * (0.7 + py / GH);
        for (const o of [-TW, 0, TW]) {
          x.beginPath();
          x.moveTo(px + o - s, py);
          x.lineTo(px + o - s * 0.5, py - s * 1.1);
          x.lineTo(px + o, py);
          x.lineTo(px + o + s * 0.5, py - s * 1.1);
          x.lineTo(px + o + s, py);
          x.stroke();
        }
      }
      const nF = mini ? 2 : 5;
      for (let i = 0; i < nF; i++) {
        const px = TW * R0();
        const py = GH * (0.15 + 0.6 * R0());
        const s = Math.max(1.2, S * 0.0065);
        for (const o of [-TW, 0, TW]) {
          x.fillStyle = "#ffffff";
          for (let j = 0; j < 4; j++) {
            x.beginPath();
            x.arc(px + o + Math.cos((j * TAU) / 4) * s, py + Math.sin((j * TAU) / 4) * s, s * 0.75, 0, TAU);
            x.fill();
          }
          x.fillStyle = "#f7d03a";
          x.beginPath();
          x.arc(px + o, py, s * 0.6, 0, TAU);
          x.fill();
        }
      }
      if (!mini) grainOn(x, GROUND.width, GROUND.height);
    }
  }
  // 空の 雲（ひつじ雲と 同じ 形。2 つの 大きさ）
  const PUFF = [
    [-0.62, 0.12, 0.55],
    [-0.05, -0.3, 0.72],
    [0.58, 0.02, 0.6],
    [0.22, 0.34, 0.5],
    [-0.3, 0.38, 0.48],
  ];
  const cloudSprite = (r: number) => {
    const c = canvas(r * 3.2 * dpr, r * 2.4 * dpr);
    const x = c.getContext("2d");
    if (!x) return c;
    x.setTransform(dpr, 0, 0, dpr, r * 1.6 * dpr, r * 1.2 * dpr);
    const fill = (dx: number, dy: number, k: number, col: string) => {
      x.beginPath();
      for (const [px, py, pr] of PUFF) {
        x.moveTo((px + dx) * r + pr * r * k, (py + dy) * r);
        x.arc((px + dx) * r, (py + dy) * r, pr * r * k, 0, TAU);
      }
      x.fillStyle = col;
      x.fill();
    };
    fill(0, 0, 1, "#d3e3f3");
    fill(-0.08, -0.1, 0.84, "#ffffff");
    return c;
  };
  const CL_S = [cloudSprite(S * (mini ? 0.07 : 0.05)), cloudSprite(S * (mini ? 0.09 : 0.07))];
  const NCL = mini ? 2 : tall ? 4 : 5;
  const CLOUDS = Array.from({ length: NCL }, (_, i) => ({ x: (W + S * 0.6) * ((i + 0.2 + 0.6 * R0()) / NCL), y: (GY - HILL_H) * (0.12 + 0.55 * R0()), k: i % 2, v: calm ? 0 : 0.003 + 0.004 * R0() }));

  // ── 4. さく（白い 紙の 絵と、8 色の 絵）──
  const FP = Math.ceil(Math.max(2, LINE * 2)); // まわりの すき間
  const FCW = Math.ceil((FW + FP * 2) * dpr);
  const FCH = Math.ceil((FH * 1.1 + FP * 2) * dpr);
  const F_OX = FW / 2 + FP; // 絵の 中の 根もとの 場所
  const F_OY = FH * 1.1 + FP;
  const bakeFence = (k: number) => {
    const c = canvas(FCW, FCH);
    const x = c.getContext("2d");
    if (!x) return c;
    x.setTransform(dpr, 0, 0, dpr, F_OX * dpr, F_OY * dpr);
    const col = k < 0 ? css(mixRGB(PAPER, HI, 0.6)) : dyes[k];
    const dark = k < 0 ? "#d2d7e6" : css(mixRGB(DYE[k], rgbOf(INK), 0.28));
    const line = k < 0 ? "rgba(110,118,150,0.85)" : css(mixRGB(DYE[k], rgbOf(INK), 0.6));
    const pw = FW * 0.17; // くいの はば
    const rh = FH * 0.17; // よこ木の 高さ
    const lw = Math.max(1, LINE);
    x.lineJoin = "round";
    // よこ木（2 本。下に かげ）
    for (const y of [-FH * 0.78, -FH * 0.4]) {
      x.fillStyle = col;
      x.strokeStyle = line;
      x.lineWidth = lw;
      x.beginPath();
      x.rect(-FW * 0.5, y, FW, rh);
      x.fill();
      x.stroke();
      x.fillStyle = dark;
      x.fillRect(-FW * 0.5 + lw / 2, y + rh * 0.62, FW - lw, rh * 0.38 - lw / 2);
    }
    // くい（2 本。上は とがって、右に かげ）
    for (const px of [-FW * 0.34, FW * 0.34]) {
      x.beginPath();
      x.moveTo(px - pw / 2, 0);
      x.lineTo(px - pw / 2, -FH * 0.94);
      x.lineTo(px, -FH * 1.06);
      x.lineTo(px + pw / 2, -FH * 0.94);
      x.lineTo(px + pw / 2, 0);
      x.closePath();
      x.fillStyle = col;
      x.fill();
      x.fillStyle = dark;
      x.fillRect(px + pw * 0.12, -FH * 0.92, pw * 0.38 - lw / 2, FH * 0.92);
      x.strokeStyle = line;
      x.lineWidth = lw;
      x.stroke();
    }
    // 光（左）
    if (k >= 0) {
      x.fillStyle = "rgba(255,255,255,0.45)";
      for (const px of [-FW * 0.34, FW * 0.34]) x.fillRect(px - pw * 0.32, -FH * 0.88, Math.max(1, pw * 0.18), FH * 0.8);
    }
    return c;
  };
  const F_WHITE = bakeFence(-1);
  const F_COL = Array.from({ length: 8 }, (_, k) => bakeFence(k));

  // ── 5. 毛（まるの あつまり）。紙 → 体 へ 形を かえる ──
  const RBF = bh * 0.27; // 体の ふちの まるの 大きさ
  const AXF = bw - RBF; // 体の しん（だ円）
  const AYF = bh - RBF;
  const NB = Math.max(10, Math.round((TAU * Math.sqrt((AXF * AXF + AYF * AYF) / 2)) / (RBF / 0.74)));
  const M = mini ? 48 : 96;
  const CXs = new Float32Array(M);
  const CYs = new Float32Array(M);
  const CLs = new Float32Array(M + 1);
  const BPX = new Float32Array(NB);
  const BPY = new Float32Array(NB);
  const wool = { rb: 0 };
  /** しん（n が 大きいほど 四角に 近い）と、ふちの まるの 場所を きめる */
  const buildWool = (cx: number, cy: number, ax: number, ay: number, n: number) => {
    const p = 2 / n;
    let L = 0;
    let px = 0;
    let py = 0;
    for (let i = 0; i <= M; i++) {
      const a = (TAU * i) / M;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const x = cx + ax * Math.sign(c) * Math.abs(c) ** p;
      const y = cy + ay * Math.sign(s) * Math.abs(s) ** p;
      if (i < M) {
        CXs[i] = x;
        CYs[i] = y;
      }
      if (i) L += Math.hypot(x - px, y - py);
      CLs[i] = L;
      px = x;
      py = y;
    }
    // ふちの まるは、まわりの 長さで 同じ 間かくに
    const step = L / NB;
    let j = 0;
    for (let k = 0; k < NB; k++) {
      const target = (k + 0.5) * step;
      while (j < M - 1 && CLs[j + 1] < target) j++;
      const f = (target - CLs[j]) / Math.max(1e-6, CLs[j + 1] - CLs[j]);
      const j1 = (j + 1) % M;
      BPX[k] = lerp(CXs[j], CXs[j1], f);
      BPY[k] = lerp(CYs[j], CYs[j1], f);
    }
    wool.rb = step * 0.74;
  };
  const corePath = (ctx: Ctx) => {
    ctx.moveTo(CXs[0], CYs[0]);
    for (let i = 1; i < M; i++) ctx.lineTo(CXs[i], CYs[i]);
    ctx.closePath();
  };
  /** ふちの まる（k：大きさの 倍率・add：足す 太さ・dx, dy：ずらし） */
  const rimPath = (ctx: Ctx, k: number, add: number, dx: number, dy: number) => {
    const rb = wool.rb;
    const r = rb * k + add;
    for (let i = 0; i < NB; i++) {
      const x = BPX[i] + rb * dx;
      const y = BPY[i] + rb * dy;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
  };

  // 体の 毛は 形が かわらないので、はじめに 1 まい 描いておく（毎こまは この 絵を 置くだけ）。中は 6 角の ます目の まるで うめる
  const BPAD = Math.ceil(RBF * 1.1 + LINE * 2 + 2);
  const BODY_W = Math.ceil((AXF + BPAD) * 2);
  const BODY_H = Math.ceil((AYF + BPAD) * 2);
  const BODY = canvas(BODY_W * dpr, BODY_H * dpr);
  {
    const x = BODY.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, (BODY_W / 2) * dpr, (BODY_H / 2) * dpr);
      buildWool(0, 0, AXF, AYF, 2);
      x.beginPath();
      corePath(x);
      rimPath(x, 1, LINE, 0, 0);
      x.fillStyle = WOOL_LN;
      x.fill();
      x.beginPath();
      corePath(x);
      rimPath(x, 1, 0, 0, 0);
      x.fillStyle = WOOL_SH;
      x.fill();
      x.beginPath();
      rimPath(x, 0.8, 0, -0.13, -0.16);
      const sp = AXF * (mini ? 0.3 : 0.15);
      const ri = sp * 0.74;
      const nr = Math.ceil(AYF / (sp * 0.866)) + 1;
      const nc = Math.ceil(AXF / sp) + 1;
      for (let r = -nr; r <= nr; r++)
        for (let c = -nc; c <= nc; c++) {
          const px = (c + (r & 1 ? 0.5 : 0)) * sp;
          const py = r * sp * 0.866;
          const rr = ri * clamp01((1.02 - Math.hypot(px / AXF, py / AYF)) / 0.14);
          if (rr < 0.3) continue;
          x.moveTo(px - rr * 0.13 + rr, py - rr * 0.16);
          x.arc(px - rr * 0.13, py - rr * 0.16, rr, 0, TAU);
        }
      x.fillStyle = WOOL_HI;
      x.fill();
    }
  }

  // 紙の 毛の もよう（つなぎ目なく ならべられる 小さな 絵 TILE）。6 角の ます目に「少し 上に かげの まる → 白い まる」を
  // 上の 行から ならべる（下の 行が 上の 行に かさなり、まるの 上の ふちに かげの 線が 出て、もこもこの 段に なる）。パターンで ぬる
  const R_SHEET = Math.max(W, H) * 0.57; // 紙の 毛の 形の 大きさ（画面より 少し 大きい）
  const TWX = Math.max(8, 2 * Math.round((Math.max(W, H) * (mini ? 0.15 : 0.065) * dpr) / 2)); // 横の 間かく（画面の点・偶数）
  const THX = 2 * Math.round(TWX * 0.866); // 2 行ぶんの 高さ
  const BUMP = 0.6; // まるの 大きさ（間かくに 対して。0.58 より 大きいと すき間が ない）
  const TILE_SH = css(mixRGB(HI, SH, 0.8));
  /** 毛の まる 1 段（at：まん中・R：まるの 大きさ）を、かげ → 白 の 2 回で */
  const bumpRow = (x: Ctx, n: number, at: (i: number) => [number, number], R: number) => {
    x.beginPath();
    for (let i = 0; i < n; i++) {
      const [px, py] = at(i);
      x.moveTo(px + R * 0.04 + R, py - R * 0.17);
      x.arc(px + R * 0.04, py - R * 0.17, R, 0, TAU);
    }
    x.fillStyle = TILE_SH;
    x.fill();
    x.beginPath();
    for (let i = 0; i < n; i++) {
      const [px, py] = at(i);
      x.moveTo(px + R, py);
      x.arc(px, py, R, 0, TAU);
    }
    x.fillStyle = WOOL_HI;
    x.fill();
  };
  const TILE = canvas(TWX, THX);
  {
    const x = TILE.getContext("2d");
    if (x) {
      x.fillStyle = TILE_SH;
      x.fillRect(0, 0, TWX, THX);
      for (let r = -1; r <= 3; r++) {
        const off = r & 1 ? TWX / 2 : 0;
        bumpRow(x, 5, (i) => [(i - 2) * TWX + off, (r * THX) / 2], TWX * BUMP);
      }
    }
  }
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  let pat: CanvasPattern | null = null;
  let patCtx: Ctx | null = null;
  /** 紙の 毛の もよう（ます目の 原点 ox, oy・大きさ k） */
  const woolPattern = (ctx: Ctx, ox: number, oy: number, k: number) => {
    if (patCtx !== ctx) {
      pat = ctx.createPattern(TILE, "repeat");
      patCtx = ctx;
    }
    if (!pat) return null;
    pat.setTransform(new DOMMatrix([k / dpr, 0, 0, k / dpr, ox, oy]));
    return pat;
  };
  // もようを うすく ぬるときは、もようを こく ぬってから 上に 色を うすく かさねる（もようを うすく ぬるより ずっと 軽い）
  /** 画面いっぱいの 紙の 毛（f：毛の 色の こさ） */
  const flatWool = (ctx: Ctx, f: number) => {
    const pt = f > 0.003 ? woolPattern(ctx, snap(W / 2), snap(H / 2), 1) : null;
    if (pt) {
      ctx.fillStyle = pt;
      ctx.fillRect(0, 0, W, H);
    }
    if (pt && f > 0.997) return;
    ctx.globalAlpha = pt ? 1 - f : 1;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  };
  // 動きを へらすときの 紙の 毛（うすく 消えていくので、画面ぶんの 絵に 描いておく）
  const CALM_WOOL = canvas(calm && !mini ? W * dpr : 1, calm && !mini ? H * dpr : 1);
  if (calm && !mini) {
    const x = CALM_WOOL.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      flatWool(x, 1);
    }
  }
  // ぽこっと ふくらむ まる（ます目の 場所と 時刻）
  const POPS: { c: number; r: number; t0: number }[] = [];
  {
    const rows = Math.max(1, Math.floor((H / 2 - TWX / dpr) / (THX / 2 / dpr)));
    const cols = Math.max(1, Math.floor((W / 2 - TWX / dpr) / (TWX / dpr)));
    const n = mini ? 5 : 18;
    for (let i = 0; i < n; i++) POPS.push({ c: Math.round((R0() * 2 - 1) * cols), r: Math.round((R0() * 2 - 1) * rows), t0: FLUFF[0] + 30 + 300 * R0() });
  }
  const POP_LEN = 240;
  const POP_X = new Float32Array(POPS.length);
  const POP_Y = new Float32Array(POPS.length);
  const POP_R = new Float32Array(POPS.length);
  const drawPops = (ctx: Ctx, t: number, f: number, ox: number, oy: number, k: number) => {
    if (calm || t > FLUFF[0] + 30 + 300 + POP_LEN) return;
    const rr = (TWX * BUMP * k) / dpr;
    let n = 0;
    for (const p of POPS) {
      const e = span(t, p.t0, p.t0 + POP_LEN);
      if (e <= 0 || e >= 1) continue;
      POP_X[n] = ox + ((p.c * TWX + (p.r & 1 ? TWX / 2 : 0)) * k) / dpr;
      POP_Y[n] = oy + (((p.r * THX) / 2) * k) / dpr;
      POP_R[n] = rr * (1 + 0.3 * Math.sin(Math.PI * e));
      n++;
    }
    if (!n) return;
    ctx.globalAlpha = f;
    for (let i = 0; i < n; i++) bumpRow(ctx, 1, () => [POP_X[i], POP_Y[i]], POP_R[i]);
    ctx.globalAlpha = 1;
  };
  // 集まるときの 形（画面ぜんぶ → まるい 体）
  const SHP = { cx: 0, cy: 0, ax: 1, ay: 1, n: 2 };
  const sheetShape = (gg: number) => {
    SHP.n = 2 + 9 * (1 - gg) ** 2;
    SHP.cx = lerp(W / 2, SX, gg);
    SHP.cy = lerp(H / 2, BALL_Y, gg);
    SHP.ax = lerp(R_SHEET * (W / Math.max(W, H)), AXF, gg);
    SHP.ay = lerp(R_SHEET * (H / Math.max(W, H)), AYF, gg);
  };
  /** 形が 画面を ぜんぶ おおっている（うしろの 空と 草原を 描かなくてよい） */
  const sheetCovers = () => {
    const q = (x: number, y: number) => Math.abs((x - SHP.cx) / SHP.ax) ** SHP.n + Math.abs((y - SHP.cy) / SHP.ay) ** SHP.n;
    return q(0, 0) < 0.95 && q(W, 0) < 0.95 && q(0, H) < 0.95 && q(W, H) < 0.95;
  };
  /** 集まっている とちゅうの 紙の 毛（りんかく → かげ → ふちの 白 → しん（もよう）→ ぽこっ） */
  const drawSheet = (ctx: Ctx, t: number, gg: number, f: number, covered: boolean) => {
    buildWool(SHP.cx, SHP.cy, SHP.ax, SHP.ay, SHP.n);
    const top = css(mixRGB(PAPER, HI, f));
    if (!covered) {
      ctx.beginPath();
      rimPath(ctx, 1, LINE, 0, 0);
      ctx.fillStyle = css(mixRGB(PAPER, LN, f));
      ctx.fill();
      ctx.beginPath();
      rimPath(ctx, 1, 0, 0, 0);
      ctx.fillStyle = css(mixRGB(PAPER, SH, f));
      ctx.fill();
    }
    ctx.beginPath();
    rimPath(ctx, 0.8, 0, -0.13, -0.16);
    ctx.fillStyle = top;
    ctx.fill();
    // しん：もようは 画面に 止めたまま（大きさを かえて ぬると 重い）。集まりはじめると すぐ 消えて、まっ白な 毛に
    const tex = f * (1 - smooth((gg - 0.04) / 0.32));
    const ox = snap(W / 2);
    const oy = snap(H / 2);
    ctx.beginPath();
    corePath(ctx);
    const pt = tex > 0.003 ? woolPattern(ctx, ox, oy, 1) : null;
    if (pt) {
      ctx.fillStyle = pt;
      ctx.fill();
    }
    if (!pt || tex < 0.997) {
      ctx.globalAlpha = pt ? 1 - tex : 1;
      ctx.fillStyle = top;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (tex > 0.01) drawPops(ctx, t, tex, ox, oy, 1);
  };

  // ── 6. ひつじの かっこう（時刻ごと）──
  type Pose = { y: number; sx: number; sy: number; rot: number; air: number; ph: number; ls: number; hs: number; ts: number; eye: number; al: number; sp: number; nod: number };
  const P: Pose = { y: SY, sx: 1, sy: 1, rot: 0, air: 0, ph: 0, ls: 1, hs: 1, ts: 1, eye: 0, al: 1, sp: 0, nod: 0 };
  const STRIDE = bh * 0.95;
  const LEAP_Y = Math.min(SY - bh, Math.max(bh * 1.6, H * (tall ? 0.3 : 0.32))); // ジャンプの いちばん 上（体の まん中）
  /** とんでいる 高さ（0〜1）と、とびはじめからの すすみ */
  const hopH = (t: number): [number, number] => {
    if (calm) return [0, 0];
    const k = Math.round((t - HOP0) / BEAT);
    if (k < 0 || k > 7) return [0, 0];
    const p = (t - hopT(k)) / HOP_LEN + 0.5;
    if (p <= 0 || p >= 1) return [0, 0];
    return [4 * p * (1 - p), p];
  };
  /** いちばん 近い 着地・ふみきりからの ずれ（ミリ秒。そこで ぎゅっと ちぢむ） */
  const landGap = (t: number) => {
    let best = 1e9;
    for (let k = 0; k < 8; k++) {
      best = Math.min(best, Math.abs(t - (hopT(k) + HOP_LEN / 2)), Math.abs(t - (hopT(k) - HOP_LEN / 2 - 25)));
    }
    return best;
  };
  const poseAt = (t: number) => {
    P.sx = 1;
    P.sy = 1;
    P.rot = 0;
    P.air = 0;
    P.al = 1;
    P.nod = 0;
    P.sp = speedAt(t);
    P.ph = (Math.PI * scroll(t)) / STRIDE;
    P.eye = 0;
    for (const b of BLINKS) if (t > b && t < b + 130) P.eye = 1;
    if (t > DEC0 + 120) P.eye = 2;
    // 出てくる（顔・足・しっぽ）
    if (calm) {
      P.hs = 1;
      P.ts = 1;
      P.ls = 1;
      P.y = SY;
      return P;
    }
    P.hs = easeBack(span(t, HEAD_T, HEAD_T + 240));
    P.ts = easeBack(span(t, TAIL_T, TAIL_T + 220));
    const up = easeBack(span(t, LEGS_T, LEGS_T + 260));
    P.ls = clamp01(up * 1.05);
    P.y = lerp(BALL_Y, SY, up);
    // 草に ぽよんと おりた ときの ゆれ
    const land = span(t, GATHER[1], GATHER[1] + 340);
    if (land > 0 && land < 1) {
      const w = Math.sin(land * Math.PI * 2.5) * (1 - land) * 0.12;
      P.sy *= 1 - w;
      P.sx *= 1 + w * 0.7;
    }
    const [h, hp] = hopH(t);
    if (h > 0) {
      // ぴょん（足を たたんで、体は 少し のびる）
      P.y -= h * HH;
      P.air = Math.sin(Math.PI * hp) ** 0.6;
      P.rot = -0.16 * Math.cos(Math.PI * hp);
      P.sy *= 1 + 0.07 * Math.sin(Math.PI * hp);
      P.sx *= 1 - 0.05 * Math.sin(Math.PI * hp);
    } else if (P.sp > 0) {
      // とことこ
      P.y -= Math.abs(Math.sin(P.ph)) * bh * 0.05 * P.sp;
      P.nod = Math.sin(P.ph * 2) * 0.05 * P.sp;
    }
    if (t > HOP0 - HOP_LEN && t < LAST + HOP_LEN) {
      const q = Math.exp(-((landGap(t) / 38) ** 2)) * 0.13;
      P.sy *= 1 - q;
      P.sx *= 1 + q * 0.6;
    }
    // かがんで、空へ ジャンプ
    if (t > CROUCH[0]) {
      const c = smooth(span(t, CROUCH[0], CROUCH[1])) * (1 - smooth(span(t, LEAP[0], LEAP[0] + 90)));
      P.sy *= 1 - 0.2 * c;
      P.sx *= 1 + 0.1 * c;
      if (t > LEAP[0]) {
        const e = span(t, LEAP[0], LEAP[1]);
        P.y = lerp(SY, LEAP_Y, easeOut(e, 2.6));
        P.air = smooth(e * 4);
        P.rot = -0.22 * Math.sin(Math.PI * Math.min(1, e * 1.4));
        P.sy *= 1 + 0.12 * Math.sin(Math.PI * Math.min(1, e * 2));
        P.sx *= 1 - 0.07 * Math.sin(Math.PI * Math.min(1, e * 2));
      }
    }
    P.al = 1 - span(t, POOF, POOF + 160);
    return P;
  };

  // ── 7. 雲（さいご）。8 つの 雲が はなれて、ます目の まるが ふくらんで 画面を おおう ──
  const POOF_Y = poseAt(POOF).y;
  const CLUMP: { x: number; y: number; sx: number; sy: number; c: number }[] = [];
  {
    // はなれていく 先（たて長は 2 れつ × 4 だん、横長は 4 れつ × 2 だん）
    const cols = tall ? 2 : 4;
    const rows = 8 / cols;
    const order = [0, 5, 2, 7, 4, 1, 6, 3]; // となりどうしの 色が にないように
    for (let i = 0; i < 8; i++) {
      const cx = i % cols;
      const cy = Math.floor(i / cols);
      const x = W * ((cx + 0.5) / cols) + (R0() - 0.5) * (W / cols) * 0.35;
      const y = H * (0.12 + (0.6 * (cy + 0.5)) / rows) + (R0() - 0.5) * (H / rows) * 0.2;
      const a = (TAU * i) / 8 + 0.4;
      CLUMP.push({ x, y, sx: SX + Math.cos(a) * bw * 0.45, sy: POOF_Y + Math.sin(a) * bh * 0.45, c: order[i] });
    }
  }
  // ます目の まる（画面を おおう）。いちばん 近い 雲から 出て、遠いものほど あとで ふくらむ
  const CD = Math.max(W, H) * (mini ? 0.3 : tall ? 0.19 : 0.16);
  const COV: { x: number; y: number; c: number; j: number; s: number }[] = [];
  {
    const rows = Math.ceil(H / (CD * 0.866)) + 2;
    const cols = Math.ceil(W / CD) + 2;
    const cnt = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let r = -1; r < rows - 1; r++)
      for (let c = -1; c < cols - 1; c++) {
        const x = (c + (r & 1 ? 0.5 : 0)) * CD;
        const y = r * CD * 0.866;
        let best = 0;
        let bd = 1e18;
        for (let i = 0; i < 8; i++) {
          const d = (CLUMP[i].x - x) ** 2 + (CLUMP[i].y - y) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        COV.push({ x, y, c: best, j: cnt[best]++, s: Math.sqrt(bd) });
      }
    // 雲の 形には まるが 5 こ いる（たりない 雲には、その場で ふくらむ まるを 足す）
    for (let i = 0; i < 8; i++) while (cnt[i] < PUFF.length) COV.push({ x: CLUMP[i].x, y: CLUMP[i].y, c: i, j: cnt[i]++, s: 0 });
    let far = 1;
    for (const p of COV) far = Math.max(far, p.s);
    for (const p of COV) p.s = SWELL0 + 200 * (p.s / far) + 30 * R0();
  }
  let SWELL_DONE = 0; // ぜんぶ ふくらみきる（画面が 雲で うまる）
  for (const p of COV) SWELL_DONE = Math.max(SWELL_DONE, p.s + SWELL_LEN);
  const BYC: number[][] = Array.from({ length: 8 }, () => []);
  COV.forEach((p, i) => BYC[p.c].push(i));
  const ALLC = COV.map((_, i) => i);
  const RF = CD * 0.72; // ふくらみきった まる（上の 白い まる＝0.86 倍が、ます目の 間かくの 0.58 より 大きければ すき間が ない）
  const RC0 = bh * 0.5; // はなれはじめの 雲の 大きさ
  const RC1 = S * (mini ? 0.14 : 0.11);
  const CX8 = new Float32Array(COV.length);
  const CY8 = new Float32Array(COV.length);
  const CR8 = new Float32Array(COV.length);

  // ── 8. 音 ──
  const notes: Note[] = [];
  notes.push({ t: FLUFF[0] + 80, kind: "swish", v: 0.12 });
  [12, 16, 14, 19, 17, 21].forEach((n, i) => notes.push({ t: FLUFF[0] + 120 + i * 70, n, kind: "pop", v: 0.1 }));
  if (!calm) notes.push({ t: GATHER[0] + 120, kind: "swish", v: 0.2 });
  [-12, -8, -5, 0].forEach((n, i) => notes.push({ t: GATHER[0] + 260 + i * 150, n, kind: "pluck", v: 0.14 }));
  notes.push({ t: GATHER[1], n: -5, kind: "pop", v: 0.22 });
  notes.push({ t: HEAD_T + 40, n: 12, kind: "pop", v: 0.26 });
  notes.push({ t: LEGS_T + 40, n: 7, kind: "pop", v: 0.22 });
  notes.push({ t: TAIL_T + 40, n: 16, kind: "pop", v: 0.18 });
  // メェ〜（ふるえる 3 つの 音）
  [16, 15, 16].forEach((n, i) => notes.push({ t: MEE[0] + 30 + i * 75, n, kind: "pluck", v: 0.16 }));
  if (!calm) {
    for (let k = 0; k < 3; k++) notes.push({ t: FENCE0 + k * FENCE_GAP + 60, n: 24 + k * 2, kind: "chip", v: 0.04 });
    notes.push({ t: RUN0 + 40, kind: "swish", v: 0.12 });
  }
  for (let k = 0; k < 8; k++) {
    notes.push({ t: hopT(k), n: SCALE[k], kind: "box", v: 0.46 });
    notes.push({ t: hopT(k) + 30, n: SCALE[k] + 12, kind: "bell", v: 0.1 });
  }
  [12, 16, 19].forEach((n, i) => notes.push({ t: DEC0 + 280 + i * 70, n, kind: "box", v: 0.18 }));
  if (!calm) {
    notes.push({ t: LEAP[0] + 20, kind: "swish", v: 0.22 });
    for (let j = 0; j < 4; j++) notes.push({ t: LEAP[0] + 40 + j * 60, n: 19 + j * 2, kind: "chip", v: 0.05 });
    notes.push({ t: POOF, n: 24, kind: "pop", v: 0.3 });
    notes.push({ t: POOF + 30, n: 12, kind: "bell", v: 0.4 });
    for (let k = 0; k < 8; k++) notes.push({ t: POOF + 120 + k * 45, n: SCALE[7 - k] + 12, kind: "box", v: 0.12 });
  }
  [24, 19, 16, 12].forEach((n, i) => notes.push({ t: WHITE - 420 + i * 110, n, kind: "box", v: 0.18 }));
  notes.push({ t: FADE[0] + 20, n: 12, kind: "bell", v: 0.2 });

  // 裏の絵を、ここで本当に描き終えておく。字も 1 回 描いておく（はじめて描く字は重い）
  const ALL = [BG, HILLS, GROUND, BODY, TILE, CALM_WOOL, ...CL_S, F_WHITE, ...F_COL];
  for (const c of ALL) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      x.font = `${Math.round(NPX)}px ${font}`;
      x.fillText("12345678", 0, 6);
      x.font = `${Math.round(LPX)}px ${font}`;
      x.fillText("メェ〜", 0, 6);
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = 0;
    tc.height = 0;
  }

  /** 空と 丘と 草原（ずらして 1:1 で 置く） */
  const drawScene = (ctx: Ctx, t: number) => {
    const s = scroll(t);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const gy = Math.round(GY * dpr);
    ctx.drawImage(BG, 0, 0, BG.width, gy, 0, 0, BG.width, gy);
    // 空の 雲（ゆっくり ながれる）
    const wrap = W + S * 0.6;
    for (const c of CLOUDS) {
      const img = CL_S[c.k];
      const x = ((((c.x - s * 0.08 - t * c.v) % wrap) + wrap) % wrap) - S * 0.3;
      ctx.drawImage(img, Math.round(x * dpr - img.width / 2), Math.round(c.y * dpr - img.height / 2));
    }
    ctx.drawImage(HILLS, -Math.round(s * PAR * dpr), Math.round((GY - HILL_H - 2) * dpr));
    const tw = GROUND.width;
    for (let x = -(Math.round(s * dpr) % tw); x < W * dpr; x += tw) ctx.drawImage(GROUND, x, gy);
    ctx.restore();
  };
  /** さく k（x：根もとの まん中・y：根もと）。pk：上から そまる ぐあい・rise：立ち上がり */
  const drawFence = (ctx: Ctx, k: number, x: number, y: number, pk: number, rise: number) => {
    if (rise <= 0.001) return;
    ctx.fillStyle = "rgba(40,90,50,0.18)";
    ctx.beginPath();
    ctx.ellipse(x + FW * 0.06, y + 1, FW * 0.6 * Math.min(1, rise), FH * 0.08, 0, 0, TAU);
    ctx.fill();
    if (rise === 1) {
      // ふだんは 1:1（画面の点の 整数の 場所）
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const dx = Math.round((x - F_OX) * dpr);
      const dy = Math.round((y - F_OY) * dpr);
      if (pk < 1) ctx.drawImage(F_WHITE, dx, dy);
      if (pk > 0) {
        const ch = Math.max(1, Math.round(FCH * pk));
        ctx.drawImage(F_COL[k], 0, 0, FCW, ch, dx, dy, FCW, ch);
      }
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, rise);
    ctx.drawImage(F_WHITE, -F_OX, -F_OY, FCW / dpr, FCH / dpr);
    ctx.restore();
  };
  /** 動きを へらす ときの さく（手前に 小さく。色は じわっと） */
  const drawFenceCalm = (ctx: Ctx, k: number, pk: number, al: number) => {
    if (al <= 0.01) return;
    const x = calmFX(k);
    ctx.save();
    ctx.globalAlpha = al;
    ctx.fillStyle = "rgba(40,90,50,0.18)";
    ctx.beginPath();
    ctx.ellipse(x + FW * 0.06 * CALM_K, CALM_Y + 1, FW * 0.6 * CALM_K, FH * 0.08 * CALM_K, 0, 0, TAU);
    ctx.fill();
    ctx.translate(x, CALM_Y);
    ctx.scale(CALM_K, CALM_K);
    ctx.drawImage(F_WHITE, -F_OX, -F_OY, FCW / dpr, FCH / dpr);
    if (pk > 0) {
      ctx.globalAlpha = al * pk;
      ctx.drawImage(F_COL[k], -F_OX, -F_OY, FCW / dpr, FCH / dpr);
    }
    ctx.restore();
  };
  /** 数（1 … 8）。ふちどりの ある 字 */
  const drawNum = (ctx: Ctx, k: number, x: number, y: number, al: number, sc: number) => {
    if (al <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = al;
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.font = `${Math.round(NPX)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, NPX * 0.3);
    ctx.strokeStyle = "#ffffff";
    ctx.strokeText(String(k + 1), 0, 0);
    ctx.lineWidth = Math.max(1, NPX * 0.1);
    ctx.strokeStyle = css(mixRGB(DYE[k], rgbOf(INK), 0.55));
    ctx.strokeText(String(k + 1), 0, 0);
    ctx.fillStyle = dyes[k];
    ctx.fillText(String(k + 1), 0, 0);
    ctx.restore();
  };
  /** ふきだし（「メェ〜」） */
  const bubble = (ctx: Ctx, txt: string, ax: number, ay: number, al: number, sc: number) => {
    ctx.save();
    ctx.font = `${Math.round(LPX)}px ${font}`;
    const bw2 = ctx.measureText(txt).width + LPX * 1.3;
    const bh2 = LPX * 1.9;
    const bx = Math.max(6, Math.min(W - bw2 - 6, ax - bw2 * 0.25));
    const by = Math.max(6, ay - bh2 - LPX * 0.7);
    ctx.globalAlpha = al;
    ctx.translate(bx + bw2 / 2, by + bh2 / 2);
    ctx.scale(sc, sc);
    const x0 = -bw2 / 2;
    const y0 = -bh2 / 2;
    const r = bh2 * 0.45;
    const tx = Math.max(x0 + r, Math.min(x0 + bw2 - r - LPX * 0.5, ax - (bx + bw2 / 2)));
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + bw2, y0, x0 + bw2, y0 + bh2, r);
    ctx.arcTo(x0 + bw2, y0 + bh2, x0, y0 + bh2, r);
    ctx.lineTo(tx + LPX * 0.5, y0 + bh2);
    ctx.lineTo(tx - LPX * 0.1, y0 + bh2 + LPX * 0.7);
    ctx.lineTo(tx, y0 + bh2);
    ctx.arcTo(x0, y0 + bh2, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + bw2, y0, r);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, LPX * 0.12);
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(txt, 0, LPX * 0.06);
    ctx.restore();
  };
  // 頭の 毛（もこっ）の まる
  const TUFT = [
    [-0.62, -0.62, 0.38],
    [-0.15, -0.86, 0.44],
    [0.32, -0.82, 0.36],
  ];
  const CURLS = [
    [-0.45, -0.2],
    [0.05, 0.12],
    [0.4, -0.38],
    [-0.15, 0.5],
    [-0.7, 0.25],
  ];
  const wig = calm ? 0 : 1; // 耳・しっぽ・バンダナの ゆれ（動きを へらす ときは 止める）
  /** ひつじ（体の まん中を 原点に。足 → しっぽ → 毛 → 顔） */
  const drawSheep = (ctx: Ctx, t: number, p: Pose) => {
    const pa = p.al;
    ctx.save();
    ctx.translate(SX, p.y);
    ctx.rotate(p.rot);
    ctx.translate(0, FOOT);
    ctx.scale(p.sx, p.sy);
    ctx.translate(0, -FOOT);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalAlpha = pa;
    // 足（むこうの 2 本は くらく）。体の 下から 出す
    if (p.ls > 0.01) {
      const len = (LL + bh * 0.2) * p.ls;
      const A = 0.5 * p.sp * (1 - p.air);
      const legs: [number, number, number, boolean][] = [
        [bw * 0.5, bh * 0.52, A * Math.sin(p.ph + Math.PI) + 0.85 * p.air, true],
        [-bw * 0.36, bh * 0.52, A * Math.sin(p.ph) - 0.75 * p.air, true],
        [bw * 0.38, bh * 0.55, A * Math.sin(p.ph) + 0.7 * p.air, false],
        [-bw * 0.5, bh * 0.55, A * Math.sin(p.ph + Math.PI) - 0.62 * p.air, false],
      ];
      ctx.lineWidth = LW;
      for (const [lx, ly, a, far] of legs) {
        const fx = lx + Math.sin(a) * len;
        const fy = ly + Math.cos(a) * len;
        ctx.strokeStyle = far ? FACE_FAR : FACE;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        ctx.strokeStyle = HOOF;
        ctx.beginPath();
        ctx.moveTo(lerp(lx, fx, 0.84), lerp(ly, fy, 0.84));
        ctx.lineTo(fx, fy);
        ctx.stroke();
      }
    }
    // しっぽ（ぴこぴこ）
    if (p.ts > 0.01) {
      ctx.save();
      ctx.translate(-bw * 0.9, -bh * 0.18);
      ctx.rotate(Math.sin(t / 70) * 0.35 * (0.3 + p.sp) * wig);
      ctx.scale(p.ts, p.ts);
      const r = bh * 0.2;
      ctx.fillStyle = WOOL_LN;
      ctx.beginPath();
      ctx.arc(-r * 0.7, 0, r + LINE, 0, TAU);
      ctx.fill();
      ctx.fillStyle = WOOL_SH;
      ctx.beginPath();
      ctx.arc(-r * 0.7, 0, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = WOOL_HI;
      ctx.beginPath();
      ctx.arc(-r * 0.8, -r * 0.12, r * 0.8, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // 体の 毛（描いておいた 絵）
    ctx.drawImage(BODY, -BODY_W / 2, -BODY_H / 2, BODY_W, BODY_H);
    // 毛の くるくる（少しだけ）
    if (!mini) {
      ctx.globalAlpha = pa * smooth(span(t, GATHER[1], GATHER[1] + 260));
      ctx.strokeStyle = "rgba(160,170,200,0.7)";
      ctx.lineWidth = Math.max(1, bh * 0.03);
      ctx.beginPath();
      for (const [cx, cy] of CURLS) {
        const r = bh * 0.09;
        const x = cx * bw;
        const y = cy * bh;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 1.4);
      }
      ctx.stroke();
      ctx.globalAlpha = pa;
    }
    // 顔（首の つけねから ぽん）
    if (p.hs > 0.01) {
      const hrx = bh * 0.36;
      const hry = bh * 0.44;
      ctx.save();
      ctx.translate(bw * 0.74, -bh * 0.18);
      ctx.scale(p.hs, p.hs);
      ctx.translate(bw * 0.18, -bh * 0.2);
      ctx.rotate(0.28 + p.nod - 0.1 * p.air);
      const flap = (Math.sin(t / 85) * 0.18 * (0.2 + p.sp) - p.air * 0.3) * wig;
      // 耳（むこうがわ）
      const ear = (dx: number, dy: number, rot: number, near: boolean) => {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(rot);
        ctx.fillStyle = near ? FACE : FACE_FAR;
        ctx.beginPath();
        ctx.ellipse(-hrx * 0.5, 0, hrx * 0.55, hry * 0.19, 0, 0, TAU);
        ctx.fill();
        if (near) {
          ctx.fillStyle = "#e7a3c0";
          ctx.beginPath();
          ctx.ellipse(-hrx * 0.52, 0, hrx * 0.34, hry * 0.08, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      };
      ear(-hrx * 0.35, -hry * 0.28, -0.55 + flap, false);
      // 顔
      ctx.fillStyle = FACE;
      ctx.beginPath();
      ctx.ellipse(0, 0, hrx, hry, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = FACE_L;
      ctx.beginPath();
      ctx.ellipse(hrx * 0.32, hry * 0.3, hrx * 0.55, hry * 0.5, 0, 0, TAU);
      ctx.fill();
      // 頭の 毛
      const tuft = (col: string, k: number, add: number, dx: number, dy: number) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        for (const [x, y, r] of TUFT) {
          const cx = x * hrx + dx;
          const cy = y * hry + dy;
          const rr = r * hrx * k + add;
          ctx.moveTo(cx + rr, cy);
          ctx.arc(cx, cy, rr, 0, TAU);
        }
        ctx.fill();
      };
      tuft(WOOL_LN, 1, LINE, 0, 0);
      tuft(WOOL_SH, 1, 0, 0, 0);
      tuft(WOOL_HI, 0.8, 0, -hrx * 0.05, -hrx * 0.06);
      // 白い バンダナ（おでこの 帯・うしろの むすび目と はし。走ると なびく）
      const by0 = -hry * 0.4;
      const bandW = hry * 0.27;
      const kx = -hrx * 0.98;
      const ky = by0 + hry * 0.06;
      const tail = (a: number, len: number) => {
        const ex = kx - Math.cos(a) * len;
        const ey = ky + Math.sin(a) * len;
        const nx = -Math.sin(a) * bandW * 0.5;
        const ny = -Math.cos(a) * bandW * 0.5;
        ctx.beginPath();
        ctx.moveTo(kx + nx, ky + ny);
        ctx.lineTo(ex + nx * 0.6, ey + ny * 0.6);
        ctx.lineTo(ex - nx * 0.9, ey - ny * 0.9 + bandW * 0.2);
        ctx.lineTo(kx - nx, ky - ny);
        ctx.closePath();
        ctx.fillStyle = "#f7f9ff";
        ctx.fill();
        ctx.lineWidth = Math.max(1, LINE * 0.9);
        ctx.strokeStyle = INK;
        ctx.stroke();
      };
      const blow = Math.max(p.sp, p.air);
      const st = lerp(1.0, 0.25, blow) + Math.sin(t / 65) * 0.16 * (0.25 + blow) * wig;
      tail(st + 0.28, hrx * 0.95);
      tail(st - 0.12, hrx * 0.78);
      const band = () => {
        ctx.beginPath();
        ctx.moveTo(kx, ky);
        ctx.quadraticCurveTo(0, by0 - hry * 0.2, hrx * 0.88, by0 + hry * 0.02);
      };
      band();
      ctx.lineWidth = bandW + Math.max(2, LINE * 2);
      ctx.strokeStyle = INK;
      ctx.stroke();
      band();
      ctx.lineWidth = bandW;
      ctx.strokeStyle = "#f7f9ff";
      ctx.stroke();
      ctx.lineWidth = Math.max(1, bandW * 0.3);
      ctx.strokeStyle = "#c9d3e6";
      ctx.beginPath();
      ctx.moveTo(kx + hrx * 0.08, ky + bandW * 0.28);
      ctx.quadraticCurveTo(0, by0 - hry * 0.2 + bandW * 0.3, hrx * 0.8, by0 + hry * 0.02 + bandW * 0.28);
      ctx.stroke();
      // むすび目
      ctx.fillStyle = "#f7f9ff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1, LINE * 0.9);
      ctx.beginPath();
      ctx.arc(kx, ky, bandW * 0.55, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // 目（白目と 黒目。まばたき・にこにこ）
      const ex = hrx * 0.3;
      const ey = -hry * 0.02;
      if (p.eye === 0) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(ex, ey, hrx * 0.25, hry * 0.22, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(ex + hrx * 0.07, ey + hry * 0.02, hrx * 0.15, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(ex + hrx * 0.02, ey - hry * 0.06, Math.max(0.8, hrx * 0.055), 0, TAU);
        ctx.fill();
      } else {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1.2, hrx * 0.11);
        ctx.beginPath();
        if (p.eye === 1) {
          ctx.moveTo(ex - hrx * 0.2, ey + hry * 0.04);
          ctx.quadraticCurveTo(ex, ey + hry * 0.12, ex + hrx * 0.2, ey + hry * 0.04);
        } else {
          ctx.moveTo(ex - hrx * 0.2, ey + hry * 0.06);
          ctx.quadraticCurveTo(ex, ey - hry * 0.18, ex + hrx * 0.2, ey + hry * 0.06);
        }
        ctx.stroke();
      }
      // ほっぺ・口
      ctx.fillStyle = "rgba(247,160,196,0.85)";
      ctx.beginPath();
      ctx.ellipse(hrx * 0.08, hry * 0.32, hrx * 0.2, hry * 0.11, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#d8cfe4";
      ctx.lineWidth = Math.max(1, hrx * 0.07);
      ctx.beginPath();
      ctx.moveTo(hrx * 0.5, hry * 0.46);
      ctx.quadraticCurveTo(hrx * 0.62, hry * (p.eye === 2 ? 0.66 : 0.56), hrx * 0.76, hry * 0.44);
      ctx.stroke();
      // 耳（手前）
      ear(-hrx * 0.42, -hry * 0.12, -0.15 + flap * 1.2, true);
      ctx.restore();
    }
    ctx.restore();
  };

  return {
    end: END,
    // カードの見本：5 こ目の さくを とびこえて、5 が うかぶ
    preview: hopT(4) + 60,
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
      if (t >= END) {
        ctx.clearRect(0, 0, W, H);
        return;
      }
      // さいごは 白紙（うすく 消える）
      if (t >= WHITE - 10) {
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, W, H);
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
      if (t <= FLUFF[0]) {
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const f = smooth(span(t, FLUFF[0], calm ? 520 : FLUFF[1]));
      const g = calm ? 0 : easeInOut(span(t, GATHER[0], GATHER[1]));
      // 集まりはじめる 前は、紙の 毛だけ（画面を おおっている）
      if (calm ? t <= 520 : g <= 0) {
        flatWool(ctx, f);
        drawPops(ctx, t, f, snap(W / 2), snap(H / 2), 1);
        return;
      }
      const gathering = !calm && t < GATHER[1];
      if (gathering) sheetShape(g);
      const covered = gathering && sheetCovers();
      // さいごの 雲が 画面を うめたら、うしろは 描かない
      const cloudsCover = !calm && t >= POOF + SWELL_DONE;
      if (!covered && !cloudsCover) drawScene(ctx, t);
      const s = scroll(t);
      // ── さく ──
      for (let k = 0; k < 8; k++) {
        const T = hopT(k);
        if (calm) {
          drawFenceCalm(ctx, k, smooth(span(t, T, T + 300)), smooth(span(t, 900 + k * 60, 1300 + k * 60)));
          continue;
        }
        const x = X0 + k * D - s;
        if (x < -FW || x > W + FW) continue;
        const rise = easeBack(span(t, FENCE0 + k * FENCE_GAP, FENCE0 + k * FENCE_GAP + 260));
        drawFence(ctx, k, x, GY, easeOut(span(t, T - 30, T + 170), 2), rise);
      }
      // ── ひつじ ──
      const p = poseAt(t);
      // 草の 上の かげ（おりてくると こく、とぶと 小さく うすく）
      const up = clamp01((SY - p.y) / (HH * 1.2));
      const sa = 0.22 * (1 - 0.6 * up) * p.al * (calm ? 1 : smooth(span(t, GATHER[1] - 200, GATHER[1] + 60)));
      if (sa > 0.005 && !covered) {
        ctx.fillStyle = `rgba(40,90,50,${sa.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(SX + bw * 0.08, GY + 1, bw * 0.95 * (1 - 0.45 * up), bh * 0.13 * (1 - 0.45 * up), 0, 0, TAU);
        ctx.fill();
      }
      if (gathering) {
        // 集まっている とちゅうは、紙の 毛のまま
        drawSheet(ctx, t, g, f, covered);
      } else if (p.al > 0.01) drawSheep(ctx, t, p);
      // ── そまった ときの 輪と きらきら・数 ──
      for (let k = 0; k < 8; k++) {
        const T = hopT(k);
        if (t < T - 30) break;
        if (calm) {
          drawNum(ctx, k, calmFX(k), CALM_Y - FH * 1.1 * CALM_K - NPX * 0.75, smooth(span(t, T, T + 250)) * (1 - smooth(span(t, 5600, 6400))), 1);
          continue;
        }
        const fx = X0 + k * D - s;
        const e = span(t, T - 20, T + 440);
        if (e > 0 && e < 1 && !mini) {
          const cy = GY - FH * 0.55;
          ctx.strokeStyle = dyes[k];
          ctx.globalAlpha = 1 - e;
          ctx.lineWidth = Math.max(1, FH * 0.08 * (1 - e));
          ctx.beginPath();
          ctx.arc(fx, cy, FH * (0.6 + 0.9 * easeOut(e, 2)), 0, TAU);
          ctx.stroke();
          ctx.fillStyle = dyes[k];
          for (let j = 0; j < 4; j++) {
            const a = (j * TAU) / 4 + k * 0.7 + 0.4;
            const rr = FH * (0.75 + 0.8 * easeOut(e, 2));
            twinkle(ctx, fx + Math.cos(a) * rr, cy + Math.sin(a) * rr, FH * 0.2 * Math.sin(Math.PI * e));
          }
          ctx.globalAlpha = 1;
        }
        // 数（ひつじの 上に うかんで、ゆっくり うしろへ ながれて 消える。前の 数が 左に ならぶ）
        const ne = span(t, T, T + 660);
        if (ne > 0 && ne < 1) {
          const al = smooth(ne * 8) * (1 - smooth(span(ne, 0.55, 1)));
          const x = SX + bw * 0.1 - (s - scroll(T)) * 0.35;
          const y = Math.max(NPX * 0.7, NUM_Y - easeOut(ne, 2) * (mini ? 0 : bh * 0.45));
          drawNum(ctx, k, x, y, al, lerp(0.5, 1, easeBack(span(ne, 0, 0.3))));
        }
      }
      // ── メェ〜 ──
      if (!mini && t > MEE[0] && t < MEE[1]) {
        const a = span(t, MEE[0], MEE[0] + 180);
        const al = smooth(a * 1.5) * (1 - smooth(span(t, MEE[1] - 220, MEE[1])));
        bubble(ctx, "メェ〜", SX + bw * 1.05, p.y - bh * 1.15, al, calm ? 1 : lerp(0.6, 1, easeBack(a)));
      }
      // ── 毛が ほどけて 雲に（さいご）──
      if (!calm && t >= POOF) {
        const tau = t - POOF;
        // ぽふっ（白い 輪と 8 色の きらきら）
        const e = span(tau, 0, 520);
        if (e < 1 && !mini) {
          ctx.strokeStyle = "#ffffff";
          ctx.globalAlpha = 1 - e;
          ctx.lineWidth = Math.max(1.5, bh * 0.1 * (1 - e));
          ctx.beginPath();
          ctx.arc(SX, POOF_Y, bw * (0.8 + 1.4 * easeOut(e, 2)), 0, TAU);
          ctx.stroke();
          for (let k = 0; k < 8; k++) {
            const a = (k * TAU) / 8 + 0.2;
            const rr = bw * (0.9 + 1.6 * easeOut(e, 2));
            ctx.fillStyle = dyes[k];
            twinkle(ctx, SX + Math.cos(a) * rr, POOF_Y + Math.sin(a) * rr, bh * 0.22 * Math.sin(Math.PI * e));
          }
          ctx.globalAlpha = 1;
        }
        // まるの 場所と 大きさ（はじめは 雲の 形。ふくらむと ます目の 場所へ）
        const de = easeOut(span(tau, 0, DRIFT), 2.4);
        const kr = lerp(RC0, RC1, de);
        for (let i = 0; i < COV.length; i++) {
          const c = COV[i];
          const k = CLUMP[c.c];
          const kx = lerp(k.sx, k.x, de);
          const ky = lerp(k.sy, k.y, de) + Math.sin(tau / 260 + c.c) * S * 0.006 * de;
          const inCloud = c.j < PUFF.length;
          const pf = PUFF[c.j % PUFF.length];
          const sw = easeInOut(span(tau, c.s, c.s + SWELL_LEN));
          CX8[i] = lerp(kx + (inCloud ? pf[0] * kr : 0), c.x, sw);
          CY8[i] = lerp(ky + (inCloud ? pf[1] * kr : 0), c.y, sw);
          CR8[i] = lerp((inCloud ? pf[2] : 0.45) * kr, RF, sw);
        }
        // 色：雲は 8 色の パステル。ふくらむと 白紙の 色へ
        const tint = smooth(span(tau, 0, 160)) * (1 - smooth(span(tau, 360, 640)));
        const settle = smooth(span(tau, 520, WHITE - POOF - 60));
        const lw = LINE * (1 - smooth(span(tau, 420, 760)));
        // りんかくは 8 つ いっしょに（雲どうしが かさなった ところは 線なしで くっつく）
        if (lw > 0.05) {
          ctx.beginPath();
          for (let i = 0; i < COV.length; i++) {
            ctx.moveTo(CX8[i] + CR8[i] + lw, CY8[i]);
            ctx.arc(CX8[i], CY8[i], CR8[i] + lw, 0, TAU);
          }
          ctx.fillStyle = css(mixRGB(LN, PAPER, settle));
          ctx.fill();
        }
        // 色が 消えたら、8 つの 雲を いっしょに ぬる
        const groups = tint > 0.001 ? BYC : [ALLC];
        for (let c = 0; c < groups.length; c++) {
          const ids = groups[c];
          if (!ids.length) continue;
          const dye = groups.length > 1 ? DYE[CLUMP[c].c] : HI;
          ctx.beginPath();
          for (const i of ids) {
            ctx.moveTo(CX8[i] + CR8[i], CY8[i]);
            ctx.arc(CX8[i], CY8[i], CR8[i], 0, TAU);
          }
          ctx.fillStyle = css(mixRGB(mixRGB(SH, dye, 0.5 * tint), PAPER, settle));
          ctx.fill();
          ctx.beginPath();
          for (const i of ids) {
            const r = CR8[i] * 0.86;
            const x = CX8[i] - CR8[i] * 0.1;
            const y = CY8[i] - CR8[i] * 0.12;
            ctx.moveTo(x + r, y);
            ctx.arc(x, y, r, 0, TAU);
          }
          ctx.fillStyle = css(mixRGB(mixRGB(HI, dye, 0.22 * tint), PAPER, settle));
          ctx.fill();
        }
        // かぶさりきる 前から、紙の 色を うすく かさねる（すき間を 残さない）
        const cover = smooth(span(tau, WHITE - POOF - 260, WHITE - POOF - 10));
        if (cover > 0) {
          ctx.globalAlpha = cover;
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = 1;
        }
      }
      // ── 動きを へらす：紙の 毛が じわっと 消えて、さいごは じわっと 白紙に ──
      if (calm) {
        const a = 1 - smooth(span(t, 520, 1300));
        if (a > 0) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = a;
          ctx.drawImage(CALM_WOOL, 0, 0);
          ctx.restore();
        }
        const w = smooth(span(t, 5600, WHITE - 40));
        if (w > 0) {
          ctx.globalAlpha = w;
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = 1;
        }
      }
    },
  };
};
