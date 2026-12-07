/*
 * おまけの演出「かみしばい」：画面いっぱいの白紙に、木のかみしばいの舞台（台つき。小さなとびらは しまっている）が、上から とんと下りてくる。
 * しろが、右から ぴょんぴょん来て、ひょうし木で「カチ、カチ」。舞台の とびら（上・左・右）が ひらくと、中は まっ白な紙。
 * しろが、紙を横へ 1 まいずつ ぬくと、ドット絵の おはなしが はじまる：
 *   1「8 いろの しずく」白い紙に、8 色の しずくが ぽつん、ぽつん（ドレミファソラシド。だんだん高く ならぶ）
 *   2「みんなの バンダナ」8 色のバンダナの 子どもたちが、じゅんに ぴょん
 *   3「夢中！」白いテントの前に、みんなと しろ。8 色の花火
 * さいごの 1 まいを ぬくと、まどの中は ほんとうのページ。しろが「はじまり はじまり〜」。まどに すいこまれるように 近づいて、ページが見える。
 * v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。120〜860：舞台が、台ごと上から下りてくる（ゆかに ついて、少し はねる）。260〜900：旗のひもが、上から下りてくる
 * - 700〜1200：しろが、右から ぴょんぴょん。1290・1490：ひょうし木で カチ、カチ
 * - 1560〜1860：上の とびら。1640〜2080：左右の とびら（ひらくと、中は白紙）
 * - 2260・3560・4860・6120：紙を ぬく（1 まい 440 ミリ秒。ぬいた紙の下に、うすい かげ）
 * - 2440〜：しずくが 1 つずつ落ちて、色の まるになる。3820〜：子どもたちが ぴょん。5080〜：花火（どれも ドレミファソラシド）
 * - 6330：「はじまり はじまり〜」。6700〜7400：まどを まん中に 大きくなって、うすく消える。7400 で終わり
 *
 * 作り：
 * - 舞台（わく・名ふだ・台・布）は、はじめに 1 まいの絵にしておく（まどは あな）。とびらは、毎こま、ちょうつがいの まわりに回した 遠近の四角
 * - 紙しばいの絵は、96 × 69 の小さなキャンバスに 1 マス 1 点で描いて、まどの大きさに広げて置く（ぼかさない。1 マスは、画面の点の 整数ばい）。
 *   動かない所（空・テントなど）は、はじめに 1 まいずつ描いておく。字は、ドットの書体で、広げたあとに描く（くっきり）
 * - 背景の紙は、まどの所だけ あけて ぬる（さいごに、まどから ページが見える）。さいごは、まどを まん中に 大きくして、うすく
 * - 裏の絵は make の さいごに 本当に描き終えておく。字も 1 回 描いておく（はじめて描く字は 重い）。毎こまの はじめに 線の形などを もとにもどす
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。終わったら dispose で 裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hash, lerp, mixHex, rng, SCALE, smooth, span } from "./util";

const END = 7400;
const DROP: [number, number] = [120, 860]; // 舞台が、上から下りてくる
const LANDU = 0.6; // DROP のうち、ゆかに つくところ
const GARL: [number, number] = [260, 900]; // 旗のひも
const HOP: [number, number] = [700, 1200]; // しろが来る
const CLAPS = [1290, 1490]; // カチ、カチ
const TOPD: [number, number] = [1560, 1860]; // 上の とびら
const SIDED: [number, number] = [1640, 2080]; // 左右の とびら
const PULLS = [2260, 3560, 4860, 6120]; // 紙を ぬく
const PULL_LEN = 440;
const DROPS0 = 2440; // しずく
const DROP_GAP = 105;
const FALL = 240;
const KIDS0 = 3820; // 子どもたちが ぴょん
const KID_GAP = 95;
const KID_HOP = 300;
const FIRE0 = 5080; // 花火
const FIRE_GAP = 115;
const FIRE_LEN = 640;
const YUME = 5160; // 「夢中！」が ぽん
const BUBBLE = 6330; // はじまり はじまり
const ZOOM: [number, number] = [6700, END];
const PW = 96; // 絵の マス
const PH = 69;
const TAU = Math.PI * 2;
const INK = "#1f2547";
const WOOD = "#a8733f";
const WOOD_L = "#c99a62";
const WOOD_D = "#6e4826";
const WOOD_K = "#43291a";
const BRASS = "#e8b84a";

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
/* しろのドット絵（kazaguruma.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** 0・1 歩く・2 立つ・3・4 ばんざい・5 とぶ */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...YAY_A, ...LEGS],
  [...HEAD, ...YAY_B, ...LEGS],
  [...HEAD, ...JUMP],
];
/* 紙しばいの中の 子ども（11 × 12 マス。c・C はバンダナ。2 まいで、バンダナのはしが ひらひら） */
const KID_TOP = ["..kkkkk....", ".kwwwwwk..."];
const KID_FACE = ["kwkwwwkwk..", "kPwwwwwPk..", "kwwwkwwwk..", ".kwwwwwk...", "kwwwwwwwk..", ".kwwwwwk...", "..k...k...."];
const KIDS: Rows[] = [
  [...KID_TOP, "kccccccckc.", "kCCCCCCCkCc", "kwwwwwwwk.C", ...KID_FACE],
  [...KID_TOP, "kccccccckcc", "kCCCCCCCkC.", "kwwwwwwwk..", ...KID_FACE],
];
/* しずく（5 × 7） */
const DROPR = ["..k..", "..k..", ".kck.", ".kck.", "kcwck", "kccck", ".kkk."];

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
/** ドットの まる（中心 cx, cy・半径 r。整数のマス） */
function disc(c: Ctx, cx: number, cy: number, r: number, col: string) {
  c.fillStyle = col;
  for (let j = -r; j <= r; j++) {
    const hw = Math.floor(Math.sqrt(Math.max(0, r * r - j * j + r * 0.8)));
    c.fillRect(cx - hw, cy + j, hw * 2 + 1, 1);
  }
}
/** ドットの輪 */
function ringPx(c: Ctx, cx: number, cy: number, r: number, col: string, n: number) {
  c.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    c.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
}
/** 角の丸い四角の道 */
function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + q, y);
  c.arcTo(x + w, y, x + w, y + h, q);
  c.arcTo(x + w, y + h, x, y + h, q);
  c.arcTo(x, y + h, x, y, q);
  c.arcTo(x, y, x + w, y, q);
  c.closePath();
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 97) * 5113 + 211);
  const tall = H >= W * 1.05;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const font = mini ? env.font : env.pixelFont;
  // 字の書体を、先に読みこんでおく（ふつうは、もう読みこんである）
  try {
    void document.fonts?.load?.(`20px ${font}`, "8いろのしずくみんなのバンダナ夢中！はじまりカチ〜").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 置き方（まど＝紙しばいの絵の大きさは、PW × PH マスの 整数ばい）──
  const maxWW = mini ? W * 0.5 : tall ? W * 0.74 : Math.min(W * 0.5, H * 0.5 * (PW / PH));
  const kd = Math.max(1, Math.floor((maxWW * dpr) / PW)); // 1 マスの、画面の点
  const K = kd / dpr;
  const ww = PW * K;
  const wh = PH * K;
  const fb = Math.max(mini ? 3 : 6, ww * 0.048); // わくの太さ（横）
  const ft = fb * 1.7; // 上（名ふだ）
  const fbb = fb * 1.25; // 下
  const topH = Math.max(2, fb * 0.8); // 台の板
  const legH = wh * (tall ? 0.5 : 0.36);
  const groupH = ft + wh + fbb + topH + legH;
  const by0 = snap(tall ? (H - groupH) * 0.47 : (H - groupH) * 0.6);
  const wx0 = snap(W / 2 - ww / 2);
  const wy0 = snap(by0 + ft);
  const wx1 = wx0 + ww;
  const wy1 = wy0 + wh;
  const CX = wx0 + ww / 2;
  const CY = wy0 + wh / 2;
  const bx0 = wx0 - fb;
  const bx1 = wx1 + fb;
  const bw = bx1 - bx0;
  const by1 = wy1 + fbb;
  const tY1 = by1 + topH;
  const floorY = tY1 + legH;

  // とびら（遠近。まどの まん中が 消える点）
  const FOC = ww * 3.2;
  const DW = ww / 2;
  const DH = wh * 0.34;
  const proj = (x: number, y: number, z: number): [number, number] => {
    const k = FOC / (FOC - z);
    return [CX + (x - CX) * k, CY + (y - CY) * k];
  };
  // 左右の とびらの ひらく角度（画面からはみ出さない所まで。たて長は、ほぼ まっすぐ前）
  let SIDE_A = Math.PI * 0.52;
  for (let d = 94; d <= 128; d += 2) {
    const a = (d * Math.PI) / 180;
    const [fx] = proj(wx0 + DW * Math.cos(a), CY, DW * Math.sin(a));
    if (fx < (mini ? 2 : 6)) break;
    SIDE_A = a;
  }
  const TOP_A = (150 * Math.PI) / 180;

  // しろ
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.017 : tall ? 0.0155 : 0.0125) * dpr));
  const CELL = cellPx / dpr;
  const [farX] = proj(wx1 - DW * Math.cos(SIDE_A), CY, DW * Math.sin(SIDE_A));
  // たて長は、舞台の右の手前（少し大きく見える所）。横長は、舞台の右
  const SX = tall ? Math.min(W - 9.5 * CELL, W * 0.74) : Math.min(W - 10 * CELL, Math.max(bx1 + 11 * CELL, farX + 6 * CELL));
  const SY = tall ? Math.min(H - 2 * CELL, floorY + (H - floorY) * 0.36) : Math.min(H - 2 * CELL, floorY + CELL); // 足の所
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL));
  const shiro = (ctx: Ctx, k: number, x: number, y: number, flip = 1, rot = 0, sq = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(flip * (2 - sq), sq);
    ctx.drawImage(SHIRO[k], -9 * CELL, -19 * CELL, 18 * CELL, 19 * CELL);
    ctx.restore();
  };

  // ── 2. 舞台（わく・名ふだ・台・布）を 1 まいに ──
  const pad = Math.ceil(fb * 1.5);
  const tX0 = bx0 - fb * 0.7;
  const tX1 = bx1 + fb * 0.7;
  const OX = Math.floor(tX0 - pad);
  const OY = Math.floor(by0 - pad);
  const BW = Math.ceil(tX1 + pad) - OX;
  const BH = Math.ceil(floorY + pad) - OY;
  const bq = mini ? dpr : Math.min(dpr, Math.sqrt(2.6e6 / (BW * BH)));
  const BOX = canvas(BW * bq, BH * bq);
  {
    const x = BOX.getContext("2d");
    if (x) {
      x.setTransform(BOX.width / BW, 0, 0, BOX.height / BH, -OX * (BOX.width / BW), -OY * (BOX.height / BH));
      // 足（2 本と、横の木）
      const legW = Math.max(2, fb * 0.8);
      const lx = [bx0 + bw * 0.17, bx1 - bw * 0.17];
      x.fillStyle = WOOD_D;
      x.fillRect(lx[0], tY1 + legH * 0.6, lx[1] - lx[0], legW * 0.6);
      for (const l of lx) {
        x.fillStyle = WOOD_D;
        x.fillRect(l - legW / 2, tY1, legW, legH);
        x.fillStyle = WOOD;
        x.fillRect(l - legW / 2, tY1, Math.max(1, legW * 0.3), legH);
        x.fillStyle = WOOD_K;
        x.fillRect(l - legW / 2 - legW * 0.15, floorY - legW * 0.4, legW * 1.3, legW * 0.4);
      }
      // 布（白い布に、8 色の三角）
      const cx0 = bx0 + fb * 0.4;
      const cw = bw - fb * 0.8;
      const ch = legH * 0.36;
      x.fillStyle = "#fffdf7";
      x.fillRect(cx0, tY1, cw, ch);
      x.fillStyle = "rgba(31,37,71,0.08)";
      for (let i = 1; i < 6; i++) x.fillRect(cx0 + (cw * i) / 6, tY1, Math.max(0.6, fb * 0.06), ch);
      const tw = cw / 8;
      for (let i = 0; i < 8; i++) {
        x.beginPath();
        x.moveTo(cx0 + i * tw, tY1 + ch);
        x.lineTo(cx0 + (i + 1) * tw, tY1 + ch);
        x.lineTo(cx0 + (i + 0.5) * tw, tY1 + ch + tw * 0.62);
        x.closePath();
        x.fillStyle = dyes[i];
        x.fill();
      }
      x.strokeStyle = "rgba(31,37,71,0.35)";
      x.lineWidth = Math.max(0.6, fb * 0.08);
      x.strokeRect(cx0, tY1, cw, ch);
      // 台の板
      rr(x, tX0, by1 - topH * 0.2, tX1 - tX0, topH * 1.2, topH * 0.3);
      x.fillStyle = WOOD_D;
      x.fill();
      x.fillStyle = WOOD;
      x.fillRect(tX0 + topH * 0.3, by1 - topH * 0.2, tX1 - tX0 - topH * 0.6, Math.max(1, topH * 0.3));
      // 箱（わく）
      const g = x.createLinearGradient(0, by0, 0, by1);
      g.addColorStop(0, WOOD_L);
      g.addColorStop(0.5, WOOD);
      g.addColorStop(1, "#97653a");
      rr(x, bx0, by0, bw, by1 - by0, fb * 0.35);
      x.fillStyle = g;
      x.fill();
      // 木目（わくの中に、うすい すじ）
      x.save();
      rr(x, bx0, by0, bw, by1 - by0, fb * 0.35);
      x.clip();
      x.lineWidth = Math.max(0.5, fb * 0.07);
      x.strokeStyle = "rgba(90,52,22,0.22)";
      const wav = (x0: number, y0: number, x1: number, y1: number, amp: number, ph: number) => {
        x.beginPath();
        const steps = 18;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const o = Math.sin(u * 9 + ph) * amp;
          const px = lerp(x0, x1, u) + (x0 === x1 ? o : 0);
          const py = lerp(y0, y1, u) + (x0 === x1 ? 0 : o);
          if (i) x.lineTo(px, py);
          else x.moveTo(px, py);
        }
        x.stroke();
      };
      for (let i = 0; i < 3; i++) {
        wav(bx0, by0 + ft * (0.25 + i * 0.25), bx1, by0 + ft * (0.25 + i * 0.25), fb * 0.06, R0() * 6);
        wav(bx0, wy1 + fbb * (0.3 + i * 0.22), bx1, wy1 + fbb * (0.3 + i * 0.22), fb * 0.06, R0() * 6);
      }
      for (let i = 0; i < 2; i++) {
        wav(bx0 + fb * (0.3 + i * 0.35), by0, bx0 + fb * (0.3 + i * 0.35), by1, fb * 0.05, R0() * 6);
        wav(wx1 + fb * (0.3 + i * 0.35), by0, wx1 + fb * (0.3 + i * 0.35), by1, fb * 0.05, R0() * 6);
      }
      x.restore();
      // ふち（上・左は明るく、下・右は くらく）
      const lw = Math.max(1, fb * 0.12);
      x.fillStyle = "rgba(255,236,200,0.55)";
      x.fillRect(bx0 + fb * 0.3, by0 + lw * 0.6, bw - fb * 0.6, lw);
      x.fillRect(bx0 + lw * 0.6, by0 + fb * 0.3, lw, by1 - by0 - fb * 0.6);
      x.fillStyle = "rgba(60,32,12,0.35)";
      x.fillRect(bx0 + fb * 0.3, by1 - lw * 1.6, bw - fb * 0.6, lw);
      x.fillRect(bx1 - lw * 1.6, by0 + fb * 0.3, lw, by1 - by0 - fb * 0.6);
      rr(x, bx0, by0, bw, by1 - by0, fb * 0.35);
      x.strokeStyle = WOOD_K;
      x.lineWidth = lw;
      x.stroke();
      // まど（あな。わくは、まどの ふちに少し かぶせる）
      const e = 0.75;
      x.clearRect(wx0 + e, wy0 + e, ww - e * 2, wh - e * 2);
      const el = Math.max(1, fb * 0.16);
      x.strokeStyle = WOOD_K;
      x.lineWidth = el;
      x.strokeRect(wx0 + e - el / 2, wy0 + e - el / 2, ww - e * 2 + el, wh - e * 2 + el);
      // まどの中の かげ（わくの かげが、紙に おちる）
      const gt = x.createLinearGradient(0, wy0, 0, wy0 + wh * 0.07);
      gt.addColorStop(0, "rgba(40,24,10,0.34)");
      gt.addColorStop(1, "rgba(40,24,10,0)");
      x.fillStyle = gt;
      x.fillRect(wx0 + e, wy0 + e, ww - e * 2, wh * 0.07);
      const gl = x.createLinearGradient(wx0, 0, wx0 + ww * 0.04, 0);
      gl.addColorStop(0, "rgba(40,24,10,0.24)");
      gl.addColorStop(1, "rgba(40,24,10,0)");
      x.fillStyle = gl;
      x.fillRect(wx0 + e, wy0 + e, ww * 0.04, wh - e * 2);
      // 角の金具
      const cs = fb * 0.62;
      for (const [ax, ay] of [
        [bx0, by0],
        [bx1 - cs, by0],
        [bx0, by1 - cs],
        [bx1 - cs, by1 - cs],
      ]) {
        rr(x, ax + lw * 0.5, ay + lw * 0.5, cs, cs, cs * 0.2);
        x.fillStyle = BRASS;
        x.fill();
        x.strokeStyle = "rgba(110,70,20,0.7)";
        x.lineWidth = Math.max(0.6, lw * 0.6);
        x.stroke();
        x.fillStyle = "rgba(110,70,20,0.8)";
        x.beginPath();
        x.arc(ax + lw * 0.5 + cs / 2, ay + lw * 0.5 + cs / 2, cs * 0.14, 0, TAU);
        x.fill();
      }
    }
  }

  // ── 3. 旗のひも（上の はし。2 本の たるんだ ひもに、8 色の三角）──
  const GH = Math.ceil(S * (tall ? 0.2 : 0.17));
  const GARLAND = canvas(W * dpr, GH * dpr);
  {
    const x = GARLAND.getContext("2d");
    if (x) {
      x.scale(dpr, dpr);
      const fs = Math.max(mini ? 5 : 9, S * 0.048);
      const sag = GH * 0.45;
      const y0 = GH * 0.12;
      const seg = (a: number, b: number, k0: number) => {
        const m0 = (a + b) / 2;
        x.beginPath();
        x.moveTo(a, y0);
        x.quadraticCurveTo(m0, y0 + sag * 2, b, y0);
        x.strokeStyle = "rgba(31,37,71,0.55)";
        x.lineWidth = Math.max(0.8, S * 0.003);
        x.stroke();
        const n = Math.max(3, Math.round((b - a) / (fs * 1.9)));
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n;
          const m = 1 - u;
          const px = m * m * a + 2 * m * u * m0 + u * u * b;
          const py = m * m * y0 + 2 * m * u * (y0 + sag * 2) + u * u * y0;
          const ang = Math.atan2(2 * m * sag * 2 - 2 * u * sag * 2, 2 * m * (m0 - a) + 2 * u * (b - m0));
          x.save();
          x.translate(px, py);
          x.rotate(ang);
          x.beginPath();
          x.moveTo(-fs * 0.5, 0);
          x.lineTo(fs * 0.5, 0);
          x.lineTo(0, fs * 1.05);
          x.closePath();
          x.fillStyle = dyes[(k0 + i) % 8];
          x.fill();
          x.strokeStyle = "rgba(31,37,71,0.28)";
          x.lineWidth = Math.max(0.6, fs * 0.06);
          x.stroke();
          x.restore();
        }
      };
      seg(-W * 0.02, W * 0.5, 0);
      seg(W * 0.5, W * 1.02, 4);
    }
  }

  // ── 4. 紙しばいの絵（96 × 69 マス）──
  const CARD_A = canvas(PW, PH);
  const CARD_B = canvas(PW, PH);
  const ca = CARD_A.getContext("2d");
  const cb = CARD_B.getContext("2d");
  const CARD_PAPER = mixHex(env.paper, "#ffffff", 0.6);
  // 子ども（色ごと・ひらひら 2 まい。8 は しろ＝白いバンダナ）
  const kidPal = (k: number): Record<string, string> => {
    const c = k < 8 ? dyes[k] : "#ffffff";
    return { k: INK, w: "#ffffff", P: "#f7a9c9", c, C: k < 8 ? mixHex(c, INK, 0.28) : "#c9d3e6" };
  };
  const KIDC = Array.from({ length: 9 }, (_, k) => KIDS.map((r) => bake(r, 1, kidPal(k))));
  const DROPC = dyes.map((d) => bake(DROPR, 1, { k: INK, c: d, w: "#ffffff" }));
  const BG = [canvas(PW, PH), canvas(PW, PH), canvas(PW, PH), canvas(PW, PH)];
  const RB = rng((env.seed + 13) * 911 + 7);
  {
    // 0：白紙・1：白い紙（しずくが落ちる）
    for (const i of [0, 1]) {
      const x = BG[i].getContext("2d");
      if (!x) continue;
      x.fillStyle = CARD_PAPER;
      x.fillRect(0, 0, PW, PH);
    }
    // 2：空と、草はら
    const x2 = BG[2].getContext("2d");
    if (x2) {
      const sky = ["#bfe4fb", "#c9e8fb", "#d3ecfc", "#ddf1fc", "#e7f5fd"];
      sky.forEach((c, i) => {
        x2.fillStyle = c;
        x2.fillRect(0, i * 10, PW, 10);
      });
      // ふちを、ドット絵の だんだらに
      for (let i = 1; i < sky.length; i++)
        for (let xx = 0; xx < PW; xx += 2) {
          x2.fillStyle = sky[i - 1];
          x2.fillRect(xx + (i % 2), i * 10, 1, 1);
        }
      // おひさま
      disc(x2, 84, 9, 5, "#f7d03a");
      disc(x2, 83, 8, 2, "#fff3a8");
      x2.fillStyle = "#f7d03a";
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        x2.fillRect(Math.round(84 + Math.cos(a) * 8), Math.round(9 + Math.sin(a) * 8), 1, 1);
      }
      // 雲
      for (const [cx, cy, s] of [
        [16, 10, 1],
        [52, 6, 0.8],
      ]) {
        x2.fillStyle = "#ffffff";
        x2.fillRect(Math.round(cx - 7 * s), cy, Math.round(15 * s), 3);
        x2.fillRect(Math.round(cx - 4 * s), cy - 2, Math.round(9 * s), 2);
        x2.fillRect(cx - 1, cy - 4, Math.round(5 * s), 2);
        x2.fillStyle = "#d6e6f3";
        x2.fillRect(Math.round(cx - 7 * s), cy + 3, Math.round(15 * s), 1);
      }
      // 遠くの おか
      x2.fillStyle = "#b7e0c3";
      for (let xx = 0; xx < PW; xx++) {
        const h = Math.round(4 + 3 * Math.sin(xx / 9) + 2 * Math.sin(xx / 4.3 + 1));
        x2.fillRect(xx, 47 - h, 1, h);
      }
      x2.fillStyle = "#8fd19e";
      x2.fillRect(0, 47, PW, PH - 47);
      x2.fillStyle = "#79c48e";
      for (let j = 0; j < 46; j++) {
        const gx = Math.floor(RB() * PW);
        const gy = 52 + Math.floor(RB() * (PH - 53));
        x2.fillRect(gx, gy, 1, 1);
        x2.fillRect(gx + 1, gy - 1, 1, 1);
      }
      x2.fillStyle = "#a9dcb5";
      x2.fillRect(0, 47, PW, 1);
    }
    // 3：夕方の空・星・白いテント・旗
    const x3 = BG[3].getContext("2d");
    if (x3) {
      const sky = ["#26305e", "#2f3a72", "#3d4688", "#574f9a", "#7a5aa4", "#a8649f", "#d47c92", "#ef9d84"];
      sky.forEach((c, i) => {
        x3.fillStyle = c;
        x3.fillRect(0, Math.round(i * 5.5), PW, 6);
      });
      for (let i = 1; i < sky.length; i++)
        for (let xx = 0; xx < PW; xx += 2) {
          x3.fillStyle = sky[i - 1];
          x3.fillRect(xx + (i % 2), Math.round(i * 5.5), 1, 1);
        }
      x3.fillStyle = "#ffffff";
      for (let j = 0; j < 16; j++) x3.fillRect(Math.floor(RB() * PW), Math.floor(RB() * 20), 1, 1);
      // 地面
      x3.fillStyle = "#39436a";
      x3.fillRect(0, 44, PW, PH - 44);
      x3.fillStyle = "#47527c";
      x3.fillRect(0, 44, PW, 1);
      // テント（白。中は うすい かげ）
      const T0 = 22;
      const T1 = 74;
      const top = 15;
      const eave = 27;
      x3.fillStyle = "#c3cbe2";
      x3.fillRect(T0 + 3, eave, T1 - T0 - 6, 54 - eave);
      x3.fillStyle = "#aeb7d3";
      x3.fillRect(T0 + 3, eave + 2, T1 - T0 - 6, 2);
      for (let y = top; y <= eave; y++) {
        const u = (y - top) / (eave - top);
        const hw = Math.round(2 + u * ((T1 - T0) / 2 - 2));
        x3.fillStyle = "#ffffff";
        x3.fillRect(48 - hw, y, hw * 2, 1);
        x3.fillStyle = "#e4e9f5";
        x3.fillRect(48, y, hw, 1);
        x3.fillStyle = INK;
        x3.fillRect(48 - hw - 1, y, 1, 1);
        x3.fillRect(48 + hw, y, 1, 1);
      }
      x3.fillStyle = INK;
      x3.fillRect(46, top - 1, 4, 1);
      // ひさし（なみなみ）
      for (let xx = T0; xx < T1; xx++) {
        const d = (xx - T0) % 6 < 3 ? 1 : 0;
        x3.fillStyle = "#ffffff";
        x3.fillRect(xx, eave + 1, 1, 2 + d);
        x3.fillStyle = INK;
        x3.fillRect(xx, eave + 3 + d, 1, 1);
      }
      x3.fillStyle = INK;
      x3.fillRect(T0 - 1, eave, T1 - T0 + 2, 1);
      // はしら
      for (const px of [T0 + 2, T1 - 3]) {
        x3.fillStyle = "#ffffff";
        x3.fillRect(px, eave + 4, 1, 54 - eave - 4);
        x3.fillStyle = INK;
        x3.fillRect(px + 1, eave + 4, 1, 54 - eave - 4);
      }
      // てっぺんの 旗（白）
      x3.fillStyle = INK;
      x3.fillRect(48, top - 6, 1, 6);
      x3.fillStyle = "#ffffff";
      x3.fillRect(49, top - 6, 4, 2);
      x3.fillRect(49, top - 4, 2, 1);
      // 旗のひも（テントの てっぺんから、左右へ。8 色）
      const flagsOn = (ax: number, ay: number, bx: number, by: number, k0: number) => {
        x3.fillStyle = "rgba(255,255,255,0.55)";
        for (let i = 0; i <= 24; i++) {
          const u = i / 24;
          x3.fillRect(Math.round(lerp(ax, bx, u)), Math.round(lerp(ay, by, u) + Math.sin(u * Math.PI) * 3), 1, 1);
        }
        for (let i = 0; i < 4; i++) {
          const u = (i + 0.6) / 4.4;
          const fx = Math.round(lerp(ax, bx, u));
          const fy = Math.round(lerp(ay, by, u) + Math.sin(u * Math.PI) * 3) + 1;
          x3.fillStyle = dyes[k0 + i];
          x3.fillRect(fx - 1, fy, 3, 2);
          x3.fillRect(fx, fy + 2, 1, 1);
        }
      };
      flagsOn(1, 7, 47, top - 4, 0);
      flagsOn(49, top - 4, 95, 7, 4);
    }
  }
  /** しずくの 落ちる所（左から右へ、だんだん高く） */
  const DX = (k: number) => 11 + Math.round(k * 10.6);
  const DY = (k: number) => 41 - Math.round(k * 2.9);
  const dropLand = (k: number) => DROPS0 + k * DROP_GAP + FALL;
  /** 花火の場所 */
  const FX = [10, 30, 20, 76, 55, 88, 40, 66];
  const FY = [14, 8, 21, 10, 17, 19, 6, 4];
  const fireAt = (k: number) => FIRE0 + k * FIRE_GAP;

  /** i まいめの絵（t の時刻）を、小さなキャンバスに */
  const paint = (c: Ctx, i: number, t: number) => {
    c.drawImage(BG[i], 0, 0);
    if (i === 1) {
      // しずく → 色の まる（しぶき・輪）
      for (let k = 0; k < 8; k++) {
        const t0 = DROPS0 + k * DROP_GAP;
        if (t < t0) continue;
        const tl = dropLand(k);
        const x = DX(k);
        const y = DY(k);
        if (t < tl) {
          const u = (t - t0) / FALL;
          c.drawImage(DROPC[k], x - 2, Math.round(lerp(-8, y - 6, u * u)));
          continue;
        }
        const e = t - tl;
        const r = e < 90 ? Math.round(1 + (e / 90) * 4) : e < 150 ? 5 : 4;
        disc(c, x, y + 1, r + 1, "rgba(31,37,71,0.13)");
        disc(c, x, y, r + 1, mixHex(dyes[k], INK, 0.3));
        disc(c, x, y, r, dyes[k]);
        if (r >= 3) {
          c.fillStyle = "rgba(255,255,255,0.85)";
          c.fillRect(x - 2, y - 2, 2, 1);
          c.fillRect(x - 2, y - 1, 1, 1);
        }
        if (e < 320) {
          // しぶき（4 つぶ）と、輪
          const s = e / 1000;
          c.fillStyle = dyes[k];
          for (const [vx, vy] of [
            [-22, 40],
            [22, 44],
            [-12, 58],
            [13, 54],
          ]) {
            const px = Math.round(x + vx * s);
            const py = Math.round(y - 2 - vy * s + 260 * s * s);
            if (py < y + 2) c.fillRect(px, py, 1, 1);
          }
          if (e < 240) ringPx(c, x, y, 5 + (e / 240) * 5, mixHex(dyes[k], "#ffffff", 0.35), 18);
        }
      }
    } else if (i === 2) {
      // 8 色のバンダナの 子ども（じゅんに ぴょん）
      for (let k = 0; k < 8; k++) {
        const h0 = KIDS0 + k * KID_GAP;
        let hop = 0;
        for (const hs of [h0, h0 + 820]) {
          const u = (t - hs) / KID_HOP;
          if (u > 0 && u < 1) hop = Math.max(hop, Math.sin(Math.PI * u));
        }
        const x = 4 + k * 11;
        const y = 37 - Math.round(hop * 5);
        const f = Math.floor((t + k * 60) / 130) % 2;
        if (hop < 0.2) {
          c.fillStyle = "rgba(31,37,71,0.18)";
          c.fillRect(x + 1, 49, 7, 1);
        }
        c.drawImage(KIDC[k][f], x, y);
      }
    } else if (i === 3) {
      // 花火（8 色。ドット）
      for (let k = 0; k < 8; k++) {
        const e = (t - fireAt(k)) / FIRE_LEN;
        if (e <= 0 || e >= 1) continue;
        const fx = FX[k];
        const fy = FY[k];
        if (e < 0.14) {
          // 上がっていく玉
          const u = e / 0.14;
          c.fillStyle = "#fff6d0";
          c.fillRect(fx, Math.round(lerp(44, fy, easeOut(u, 2))), 1, 2);
          continue;
        }
        const v = (e - 0.14) / 0.86;
        const d = 1.5 + 12 * easeOut(v, 2.4);
        const n = 12;
        for (let j = 0; j < n; j++) {
          const a = (j / n) * TAU + k;
          for (let q = 0; q < 3; q++) {
            const dd = d - q * 1.6;
            if (dd < 1) continue;
            // うすくなるときは、ドットを まびく
            if (v > 0.55 && hash(j * 7 + q, k * 13 + Math.floor(v * 10)) < (v - 0.55) * 2.2) continue;
            c.fillStyle = q === 0 && v < 0.35 ? "#ffffff" : q === 2 ? mixHex(dyes[k], "#26305e", 0.35) : dyes[k];
            c.fillRect(Math.round(fx + Math.cos(a) * dd), Math.round(fy + Math.sin(a) * dd * 0.9 + v * v * 3), 1, 1);
          }
        }
        if (v < 0.2) {
          c.fillStyle = "#ffffff";
          c.fillRect(fx - 1, fy, 3, 1);
          c.fillRect(fx, fy - 1, 1, 3);
        }
      }
      // みんなと しろ（まん中）
      for (let j = 0; j < 9; j++) {
        const k = j < 4 ? j : j === 4 ? 8 : j - 1;
        let hop = 0;
        const hs = k < 8 ? fireAt(k) + 80 : YUME;
        for (const h of [hs, hs + 700]) {
          const u = (t - h) / KID_HOP;
          if (u > 0 && u < 1) hop = Math.max(hop, Math.sin(Math.PI * u));
        }
        const x = 3 + j * 10;
        const y = 39 - Math.round(hop * 4);
        const f = Math.floor((t + j * 50) / 130) % 2;
        c.drawImage(KIDC[k][f], x, y);
      }
    }
  };
  const CAPS = ["", "8\u00a0いろの しずく", "みんなの バンダナ", "夢中！"];
  const CAP_AT = [0, DROPS0 - 60, KIDS0 - 120, YUME];

  // ── 5. 音 ──
  const notes: Note[] = [];
  notes.push({ t: DROP[0] + 40, kind: "swish", v: 0.24 });
  const LAND = Math.round(DROP[0] + LANDU * (DROP[1] - DROP[0]));
  notes.push({ t: LAND, n: -5, kind: "pop", v: 0.5 });
  notes.push({ t: LAND + 30, n: 0, kind: "pluck", v: 0.28 });
  [0, 1, 2].forEach((i) => notes.push({ t: HOP[0] + 60 + i * 160, n: [7, 9, 12][i], kind: "pluck", v: 0.24 }));
  for (const c of CLAPS) {
    notes.push({ t: c, n: 31, kind: "chip", v: 0.3 });
    notes.push({ t: c + 8, n: 24, kind: "pop", v: 0.34 });
  }
  notes.push({ t: TOPD[0] + 40, n: 12, kind: "pluck", v: 0.26 });
  notes.push({ t: SIDED[0] + 60, n: 16, kind: "pluck", v: 0.26 });
  notes.push({ t: SIDED[0] + 200, n: 19, kind: "pluck", v: 0.26 });
  notes.push({ t: SIDED[1] - 80, n: 24, kind: "bell", v: 0.3 });
  for (const p of PULLS) notes.push({ t: p + 40, kind: "swish", v: 0.3 });
  for (let k = 0; k < 8; k++) notes.push({ t: dropLand(k), n: SCALE[k], kind: "box", v: 0.42 });
  for (let k = 0; k < 8; k++) notes.push({ t: KIDS0 + k * KID_GAP, n: SCALE[k] + 12, kind: "pluck", v: 0.26 });
  for (let k = 0; k < 8; k++) {
    notes.push({ t: fireAt(k) + Math.round(FIRE_LEN * 0.14), n: SCALE[k] + 12, kind: "pop", v: 0.34 });
    notes.push({ t: fireAt(k) + Math.round(FIRE_LEN * 0.14) + 30, n: SCALE[k] + 24, kind: "chip", v: 0.1 });
  }
  notes.push({ t: YUME, n: 24, kind: "bell", v: 0.32 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: BUBBLE + 40 + i * 70, n: n + 12, kind: "box", v: 0.3 }));
  notes.push({ t: ZOOM[0] + 60, kind: "swish", v: 0.36 });

  // ── 6. 動き ──
  const DROPH = by0 + groupH + 40;
  /** 舞台の たての ずれ（上から落ちて、ゆかで少し はねる）と、つぶれ */
  const dropAt = (t: number): [number, number] => {
    const u = span(t, DROP[0], DROP[1]);
    if (u < LANDU) {
      const v = u / LANDU;
      return [-DROPH * (1 - v * v), 1];
    }
    const v = (u - LANDU) / (1 - LANDU);
    const b = Math.sin(Math.PI * Math.min(1, v * 1.6)) * (1 - v);
    return [-b * Math.max(4, wh * 0.05), v < 0.25 ? 1 - 0.05 * Math.sin(Math.PI * v * 4) : 1];
  };
  /** 紙を ぬく（i まいめが、右へ どれだけ動いたか。0〜1） */
  const pullAt = (i: number, t: number) => easeInOut(span(t, PULLS[i], PULLS[i] + PULL_LEN));
  /** いま、いちばん前の紙 */
  const topCard = (t: number) => {
    let i = 0;
    while (i < 4 && t >= PULLS[i] + PULL_LEN) i++;
    return i;
  };
  const SMAX = Math.max(CX / (ww / 2), (W - CX) / (ww / 2), CY / (wh / 2), (H - CY) / (wh / 2)) * 1.06;
  const capPx = Math.max(mini ? 7 : 12, Math.round(wh * 0.13));

  /** 4 つの点の道 */
  const quad = (ctx: Ctx, p: [number, number][]) => {
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
    ctx.closePath();
  };
  const doorLw = Math.max(1, fb * 0.12);
  /** 左右の とびら（side -1 左・1 右。a：ひらいた角度。90° をこえると 裏が見える） */
  const sideDoor = (ctx: Ctx, side: number, a: number) => {
    const hx = side < 0 ? wx0 : wx1;
    const at = (u: number, y: number) => proj(hx - side * u * Math.cos(a), y, u * Math.sin(a));
    const front = a < Math.PI / 2;
    const light = front ? 0.66 + 0.34 * Math.cos(a) : 0.72 + 0.28 * -Math.cos(a);
    quad(ctx, [at(0, wy0), at(DW, wy0), at(DW, wy1), at(0, wy1)]);
    ctx.fillStyle = mixHex(front ? WOOD : "#ddb27a", "#2a1a0c", 1 - light);
    ctx.fill();
    ctx.strokeStyle = WOOD_K;
    ctx.lineWidth = doorLw;
    ctx.stroke();
    // 中の板（表）・うすい わく（裏）
    quad(ctx, [at(DW * 0.16, wy0 + wh * 0.1), at(DW * 0.84, wy0 + wh * 0.1), at(DW * 0.84, wy1 - wh * 0.1), at(DW * 0.16, wy1 - wh * 0.1)]);
    if (front) {
      ctx.fillStyle = mixHex(WOOD_L, "#2a1a0c", 1 - light);
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(67,41,26,${front ? 0.75 : 0.3})`;
    ctx.lineWidth = doorLw * 0.8;
    ctx.stroke();
    if (front) {
      const [kx, ky] = at(DW * 0.9, CY);
      const k = FOC / (FOC - DW * 0.9 * Math.sin(a));
      ctx.beginPath();
      ctx.arc(kx, ky, Math.max(1.2, ww * 0.016 * k), 0, TAU);
      ctx.fillStyle = BRASS;
      ctx.fill();
      ctx.strokeStyle = "rgba(110,70,20,0.8)";
      ctx.lineWidth = doorLw * 0.6;
      ctx.stroke();
    }
  };
  /** 上の とびら */
  const topDoor = (ctx: Ctx, a: number) => {
    const at = (x: number, u: number) => proj(x, wy0 + u * Math.cos(a), u * Math.sin(a));
    const front = a < Math.PI / 2;
    const light = front ? 0.7 + 0.3 * Math.cos(a) : 0.72 + 0.28 * -Math.cos(a);
    quad(ctx, [at(wx0, 0), at(wx1, 0), at(wx1, DH), at(wx0, DH)]);
    ctx.fillStyle = mixHex(front ? "#b27b45" : "#ddb27a", "#2a1a0c", 1 - light);
    ctx.fill();
    ctx.strokeStyle = WOOD_K;
    ctx.lineWidth = doorLw;
    ctx.stroke();
    const k = FOC / (FOC - DH * 0.5 * Math.sin(a));
    if (front) {
      // 8 色の まる
      for (let i = 0; i < 8; i++) {
        const [px, py] = at(wx0 + (ww * (i + 1)) / 9, DH * 0.5);
        ctx.beginPath();
        ctx.ellipse(px, py, Math.max(0.8, ww * 0.026 * k), Math.max(0.5, ww * 0.026 * k * Math.max(0.15, Math.cos(a))), 0, 0, TAU);
        ctx.fillStyle = dyes[i];
        ctx.fill();
      }
    } else {
      // 裏は、看板「かみしばい」（たてに つぶれた分だけ、字も つぶす）
      const [, y0] = at(CX, 0);
      const [, y1] = at(CX, DH);
      const sy = (y0 - y1) / DH;
      if (sy > 0.12) {
        const [px, py] = at(CX, DH * 0.5);
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(k, sy);
        ctx.font = `${Math.round(DH * 0.52)}px ${font}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = WOOD_K;
        ctx.fillText("かみしばい", 0, DH * 0.03);
        ctx.restore();
      }
    }
  };

  /**
   * ひょうし木（2 本。ばんざいの 両手（ドット絵の 3・15 列）で にぎって、頭の上で 打ち合わせる）。
   * sep：はなれぐあい（0 で、先が頭の上で ぶつかる）。flip：しろの向き
   */
  const CLAP_L = 9; // ひょうし木の長さ（マス）
  const CLAP_HIT = Math.asin(6 / CLAP_L);
  const clappers = (ctx: Ctx, x: number, y: number, sep: number, al: number, flip: number) => {
    if (al <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= al;
    for (const [hx, s] of [
      [-5, 1],
      [7, -1],
    ]) {
      ctx.save();
      ctx.translate(x + flip * hx * CELL, y - 10.5 * CELL);
      ctx.rotate(flip * s * lerp(CLAP_HIT, -0.28, sep));
      ctx.fillStyle = "#c08a52";
      ctx.fillRect(-CELL, -CLAP_L * CELL, CELL * 2, (CLAP_L + 0.8) * CELL);
      ctx.fillStyle = "#e2b77d";
      ctx.fillRect(-CELL, -CLAP_L * CELL, CELL * 0.7, (CLAP_L + 0.8) * CELL);
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1, CELL * 0.5);
      ctx.strokeRect(-CELL, -CLAP_L * CELL, CELL * 2, (CLAP_L + 0.8) * CELL);
      ctx.restore();
    }
    ctx.restore();
  };
  /** 字（ふちどり。まん中 x・下 y） */
  const label = (ctx: Ctx, s: string, x: number, y: number, px: number, al: number, sc = 1) => {
    if (al <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= al;
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.font = `${Math.round(px)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2, px * 0.3);
    ctx.strokeText(s, 0, 0);
    ctx.fillStyle = INK;
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  /** 紙の字の大きさ（まどに入るように） */
  const capFit = (ctx: Ctx, s: string, px: number) => {
    ctx.font = `${Math.round(px)}px ${font}`;
    const w = ctx.measureText(s).width;
    return w > ww * 0.9 ? (px * ww * 0.9) / w : px;
  };

  // 裏の絵を、ここで本当に描き終えておく（ブラウザは、使うときまで 描くのを のばすことがある。とちゅうの 1 こまが 重くならないように）。
  // 字も、1 回 描いておく（はじめて描く字は 重い）
  for (const c of [BOX, GARLAND, ...BG, ...SHIRO, ...DROPC, ...KIDC.flat()]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      const bubblePx = Math.max(mini ? 7 : 13, Math.min(S * 0.05, CELL * 4.2));
      for (const [s, px] of [
        ["カチ", CELL * 6.2],
        ["かみしばい", DH * 0.52],
        ["はじまり はじまり〜", bubblePx],
        ...CAPS.slice(1).map((c, i) => [c, i === 2 ? capPx * 1.35 : capPx] as const),
      ] as const) {
        x.font = `${Math.round(px)}px ${font}`;
        x.fillText(s, 0, 6);
        x.strokeText(s, 0, 6);
      }
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = tc.height = 0;
  }

  return {
    end: END,
    // カードの見本：テントの前で、みんなが花火を見ているところ
    preview: 5700,
    notes,
    dispose() {
      for (const c of [BOX, GARLAND, CARD_A, CARD_B, ...BG, ...SHIRO, ...DROPC, ...KIDC.flat()]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.lineCap = "butt";
      ctx.lineJoin = "miter";
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= DROP[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      const TM = ctx.getTransform();
      // さいご：まどを まん中に、大きく・うすく
      const zu = span(t, ZOOM[0], ZOOM[1]);
      if (zu > 0) {
        const zs = 1 + (SMAX - 1) * zu ** 2.3;
        ctx.translate(CX, CY);
        ctx.scale(zs, zs);
        ctx.translate(-CX, -CY);
        ctx.globalAlpha = 1 - smooth((zu - 0.42) / 0.58);
      }
      const [dy, sq] = dropAt(t);

      // ── 背景の紙（まどの所だけ あける）──
      ctx.beginPath();
      ctx.rect(-W * 4, -H * 4, W * 9, H * 9);
      ctx.rect(wx0, wy0 + dy, ww, wh);
      ctx.fillStyle = env.paper;
      ctx.fill("evenodd");
      // 旗のひも
      const gu = easeOut(span(t, GARL[0], GARL[1]), 2.4);
      if (gu > 0) ctx.drawImage(GARLAND, 0, -GH * (1 - gu), W, GH);
      // ゆかの かげ
      {
        const near = clamp01(1 + dy / (H * 0.6));
        const rx = (tX1 - tX0) * 0.62 * (0.5 + 0.5 * near);
        const ry = Math.max(3, fb * 0.9) * (0.5 + 0.5 * near);
        ctx.save();
        ctx.translate(CX, floorY);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, `rgba(60,40,24,${(0.24 * near).toFixed(3)})`);
        g.addColorStop(1, "rgba(60,40,24,0)");
        ctx.fillStyle = g;
        ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
        ctx.restore();
      }

      // ゆかに ついたときの、ほこり（足の 2 か所）
      const pu = span(t, LAND, LAND + 380);
      if (pu > 0 && pu < 1) {
        ctx.fillStyle = `rgba(150,130,110,${(0.42 * (1 - pu)).toFixed(3)})`;
        for (const lx of [bx0 + bw * 0.17, bx1 - bw * 0.17])
          for (const s of [-1, 1]) {
            const r = fb * (0.5 + 0.9 * easeOut(pu, 2));
            ctx.beginPath();
            ctx.arc(lx + s * fb * (0.6 + 2.6 * easeOut(pu, 2)), floorY - r * 0.6, r, 0, TAU);
            ctx.fill();
          }
      }

      // ── 舞台（落ちてくる・つぶれる）──
      ctx.save();
      ctx.translate(CX, floorY + dy);
      ctx.scale(2 - sq, sq);
      ctx.translate(-CX, -floorY);
      // 紙しばいの紙（まどの中だけ）
      const top = topCard(t);
      if (top < 4 && ca && cb) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(wx0, wy0, ww, wh);
        ctx.clip();
        const p = pullAt(top, t);
        const moving = p > 0;
        const smoothWas = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = false;
        // 下の紙（ぬいている あいだだけ）
        if (moving && top + 1 < 4) {
          paint(cb, top + 1, t);
          ctx.drawImage(CARD_B, wx0, wy0, ww, wh);
        }
        paint(ca, top, t);
        const dx = snap(p * (ww + fb * 2));
        if (moving) {
          // ぬいている紙の、左の ふちの かげ
          const sw = ww * 0.06;
          const g = ctx.createLinearGradient(wx0 + dx - sw, 0, wx0 + dx, 0);
          g.addColorStop(0, "rgba(40,28,16,0)");
          g.addColorStop(1, "rgba(40,28,16,0.3)");
          ctx.fillStyle = g;
          ctx.fillRect(wx0 + dx - sw, wy0, sw, wh);
        }
        ctx.drawImage(CARD_A, wx0 + dx, wy0, ww, wh);
        ctx.imageSmoothingEnabled = smoothWas;
        if (moving) {
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.fillRect(wx0 + dx, wy0, Math.max(1, K * 0.6), wh);
        }
        // 字（紙といっしょに動く）
        const capY = wy1 - wh * 0.065;
        for (const [ci, ox] of [
          [top, dx],
          [top + 1, 0],
        ] as const) {
          if ((ci === top + 1 && !moving) || ci < 1 || ci > 3) continue;
          const ea = span(t, CAP_AT[ci], CAP_AT[ci] + 260);
          if (ea <= 0) continue;
          const px = capFit(ctx, CAPS[ci], ci === 3 ? capPx * 1.35 : capPx);
          const pop = ci === 3 ? 1 + 0.25 * Math.sin(Math.PI * Math.min(1, ea * 1.2)) : 1;
          label(ctx, CAPS[ci], CX + ox, capY, px, smooth(ea), lerp(0.7, 1, easeOut(ea, 2)) * pop);
        }
        ctx.restore();
      }
      // わく
      ctx.drawImage(BOX, OX, OY, BW, BH);
      // とびら
      const ta = TOP_A * easeInOut(span(t, TOPD[0], TOPD[1]));
      const sa = SIDE_A * easeInOut(span(t, SIDED[0], SIDED[1]));
      if (ta < Math.PI / 2) {
        sideDoor(ctx, -1, sa);
        sideDoor(ctx, 1, sa);
        topDoor(ctx, ta);
      } else {
        topDoor(ctx, ta);
        sideDoor(ctx, -1, sa);
        sideDoor(ctx, 1, sa);
      }
      ctx.restore();

      // ── しろ ──
      if (t > HOP[0]) {
        const tk = Math.floor(t / 130) % 2;
        let x = SX;
        const y = SY;
        let pose = 2;
        let rot = 0;
        let lift = 0;
        // ひょうし木を 持っている あいだ（カチ、カチ）
        const ck = span(t, HOP[1] - 40, HOP[1] + 60) * (1 - span(t, CLAPS[1] + 260, CLAPS[1] + 420));
        if (t < HOP[1]) {
          // 右から、ぴょんぴょん 3 回
          const u = span(t, HOP[0], HOP[1]);
          x = lerp(W + 10 * CELL, SX, easeOut(u, 1.4));
          lift = Math.abs(Math.sin(u * Math.PI * 3)) * CELL * 5 * (1 - u * 0.4);
          pose = lift > CELL * 0.8 ? 5 : 2;
        } else if (ck > 0) pose = 3;
        else {
          // 紙を ぬく（右へ 少し下がって、もどる）
          for (const p of PULLS) {
            const u = span(t, p - 60, p + PULL_LEN + 160);
            if (u > 0 && u < 1) {
              const s = Math.sin(Math.PI * u);
              x += s * CELL * 3;
              rot = s * 0.14;
              pose = tk;
            }
          }
          // 花火・はじまり：ばんざいで、はねる
          if ((t > YUME - 100 && t < PULLS[3] - 80) || t > BUBBLE - 60) {
            pose = 3 + (Math.floor(t / 160) % 2);
            lift = Math.abs(Math.sin((t - YUME) / 170)) * CELL * (t > BUBBLE ? 1.2 : 2);
          }
        }
        // 足もとの かげ
        const sr = CELL * 7 * (1 - Math.min(0.5, lift / (CELL * 12)));
        ctx.fillStyle = "rgba(60,40,24,0.16)";
        ctx.beginPath();
        ctx.ellipse(x + CELL * 0.5, y, sr, sr * 0.2, 0, 0, TAU);
        ctx.fill();
        shiro(ctx, pose, x, y - lift, -1, rot);
        if (ck > 0) {
          let sep = 1;
          for (const c of CLAPS) {
            const d = (t - c) / 70;
            if (d > -1.2 && d < 1.8) sep = Math.min(sep, d < 0 ? Math.abs(d) / 1.2 : Math.min(1, d / 1.8));
          }
          clappers(ctx, x, y, sep, ck, -1);
          // 打ち合わせる所（頭の上）
          const hx = x - CELL;
          const hy = y - (10.5 + CLAP_L * Math.cos(CLAP_HIT)) * CELL;
          for (let i = 0; i < CLAPS.length; i++) {
            const u = span(t, CLAPS[i], CLAPS[i] + 380);
            if (u <= 0 || u >= 1) continue;
            const pop = u < 0.25 ? lerp(0.6, 1.15, u / 0.25) : lerp(1.15, 1, Math.min(1, (u - 0.25) / 0.2));
            label(ctx, "カチ", hx + (i ? 1 : -1) * CELL * 4.5, hy - CELL * 3.4, CELL * 6.2, 1 - smooth((u - 0.6) / 0.4), pop);
            // 火花の線
            if (u < 0.45) {
              ctx.strokeStyle = `rgba(247,208,58,${(1 - u / 0.45).toFixed(3)})`;
              ctx.lineWidth = Math.max(1, CELL * 0.6);
              ctx.lineCap = "round";
              for (let j = 0; j < 7; j++) {
                const a = Math.PI + (j / 6) * Math.PI;
                const r0 = CELL * (1.4 + u * 4);
                ctx.beginPath();
                ctx.moveTo(hx + Math.cos(a) * r0, hy + Math.sin(a) * r0);
                ctx.lineTo(hx + Math.cos(a) * (r0 + CELL * 1.8), hy + Math.sin(a) * (r0 + CELL * 1.8));
                ctx.stroke();
              }
            }
          }
        }
      }

      // ── はじまり はじまり〜 ──
      const bu = span(t, BUBBLE, BUBBLE + 220);
      if (bu > 0) {
        const s = "はじまり はじまり〜";
        const px = Math.max(mini ? 7 : 13, Math.min(S * 0.05, CELL * 4.2));
        ctx.font = `${Math.round(px)}px ${font}`;
        const tw = ctx.measureText(s).width;
        const bwid = tw + px * 1.4;
        const bht = px * 2.1;
        let bx: number;
        let by: number;
        let tx: number;
        let ty: number;
        if (tall) {
          bx = Math.max(6, Math.min(W - bwid - 6, SX - 8.5 * CELL - bwid));
          by = SY - 17 * CELL - bht / 2;
          tx = SX - 8 * CELL;
          ty = SY - 12 * CELL;
        } else {
          bx = Math.max(6, Math.min(W - bwid - 6, SX - bwid * 0.7));
          by = SY - 21 * CELL - bht - CELL * 2;
          tx = SX - CELL * 2;
          ty = SY - 20 * CELL;
        }
        const pop = lerp(0.5, 1, easeOut(bu, 2)) + 0.08 * Math.sin(Math.PI * bu);
        const ox = bx + bwid / 2;
        const oy = by + bht / 2;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(pop, pop);
        ctx.translate(-ox, -oy);
        ctx.globalAlpha *= smooth(bu * 1.5);
        rr(ctx, bx, by, bwid, bht, bht * 0.42);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.beginPath();
        if (tall) {
          ctx.moveTo(bx + bwid - 1, oy - bht * 0.18);
          ctx.lineTo(tx, ty);
          ctx.lineTo(bx + bwid - 1, oy + bht * 0.18);
        } else {
          const mx = Math.max(bx + bht * 0.4, Math.min(bx + bwid - bht * 0.4, tx));
          ctx.moveTo(mx - bht * 0.2, by + bht - 1);
          ctx.lineTo(tx, ty);
          ctx.lineTo(mx + bht * 0.2, by + bht - 1);
        }
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.2, px * 0.12);
        rr(ctx, bx, by, bwid, bht, bht * 0.42);
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(s, ox, oy + px * 0.06);
        ctx.restore();
      }
      ctx.setTransform(TM);
      ctx.globalAlpha = 1;
    },
  };
};
