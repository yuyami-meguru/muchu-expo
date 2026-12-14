/*
 * おまけの演出「ちょうちん」：画面いっぱいの白紙に、上から 夜の すみが しみこんでいく（ふちは ぬれた すみの こい線）。
 * 紙の 白い ところが そのまま、ひもに ならんだ 8 この 白い ちょうちんに なって、しずかに ゆれる。下は 夜の 水。紙の ふねに しろが のっている。
 * ちょうちんが 1 こずつ、バンダナの 8 色に ともる（ドレミファソラシド。ともると 字が うかぶ）。あかりは 水に うつって ゆらゆら。
 * さいごに、しろの ふねの さおの 先の、白い バンダナを まいた ちょうちんが ともる（ド・ミ・ソ・ド）。しろは ぴょん。
 * ちょうちんが ひもから はなれて、ゆらゆら 空へ のぼっていく（しろの ちょうちんも。しろは 手を ふる）。
 * のぼった 先から あかりが 画面いっぱいに ひろがって、白紙に もどる。うすく 消えて、下のページが見える。
 * v0.51.0（2026-12-14 ユーザー「21 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜1100：上から 夜の すみが しみこむ（ちょうちん・ひも・ふね・しろは 白い 紙の まま 線だけ うかぶ）
 * - 1500〜：230 ミリ秒ごとに ちょうちんが ともる（左から ド … 高いド）。ぱっと ふくらんで、光の 輪と きらきら。水に うつる
 * - 3500：しろの ちょうちんが ともる（ド・ミ・ソ・ド）。しろは ばんざいで ぴょん
 * - 4300〜：まん中から じゅんに、ちょうちんが ひもから はなれて 空へ（1800 ミリ秒。小さく なりながら、上の まん中へ よっていく）。4500：しろの ちょうちんも。4650〜：しろは 手を ふる
 * - 5500〜6400：ちょうちんが のぼった 上から、あかりが ふんわり ひろがって 画面いっぱいに。6400〜6700：あかりの 色から 白紙の 色へ。6700〜7280：うすく 消えて、下のページが見える。7300 で終わり
 * - 動きを へらす 設定の 人（白紙の 演出の 部屋から 見たとき）には、ゆれる・のぼる・とぶ 動きを やめて、夜も あかりも じわっと 出して、じわっと 白紙に もどす
 *
 * 作り：
 * - 夜空・とおくの 山と 町の あかり・水・水の 光の すじ・紙の ざらつき（BG）は、はじめに 1 まい 描いておいて、画面の点の 1:1 で 置く
 *   （すきとおらないので、消して 紙を ぬる 手間も はぶける）。すみが しみこむ ところは、BG を 置いてから、すみが とどいていない 下の ところを、波の 形に 紙の 色で ぬる
 * - 画面いっぱいの グラデーションや、大きさを かえた 絵は、スマホでは 1 こまで 何ミリ秒も かかる。だから 毎こまは 使わない。
 *   さいごに ひろがる あかりも、やわらかい ふちの 帯（FL）を はじめに 描いておいて、1:1 で すべらせて「足す」（lighter）だけ
 * - ちょうちんは、白い 絵と ともった 絵（8 色・しろの ぶん）を はじめに 描いておいて、ひもの 点を じくに 回して 置く。字（ド…）は 毎こま 描く（字の 形が あとから 読みこまれても いいように）
 * - あかりの ぼんやりした 光（GLOW）も はじめに 描いておいて、回さずに・大きさも かえずに 1:1 で 置く。ぜんぶの 光を 先に 置いてから、ちょうちんを 置く（となりの 光で 色が にごらないように）
 * - しろは ドット絵（まわりに 1 マスの 白い ふち）。紙の ふねの へりの うしろに 立つ
 * - ぼかしの filter・shadowBlur は使わない。動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、星・町の あかり・ゆれ方が 少し変わる。終わったら dispose で 裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, lerp, mixHex, paperGrain, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const DUSK: [number, number] = [150, 1100]; // 上から 夜の すみが しみこむ
const SHOW: [number, number] = [200, 900]; // ちょうちんの 線が うかぶ
const LIGHT0 = 1500; // ここから LIGHT_GAP ごとに 1 こ ともる（ド … 高いド）
const LIGHT_GAP = 230;
const MINE = 3500; // しろの ちょうちんが ともる
const RISE0 = 4300; // ひもから はなれて 空へ（まん中から じゅんに）
const RISE_GAP = 90;
const RISE_LEN = 1800;
const MINE_RISE = 4500; // しろの ちょうちんも 空へ
const WAVE0 = 4650; // しろが 手を ふる
const FLOOD: [number, number] = [5500, 6400]; // あかりが 画面いっぱいに
const PAPER_BACK: [number, number] = [6400, 6700]; // あかりの 色から 白紙の 色へ
const FADE: [number, number] = [6700, 7280]; // うすく 消える
const TAU = Math.PI * 2;
const INK = "#1f2547";
const CAP = "#2b2236"; // ちょうちんの 上と下の わく
const GLOW_C = "#fff2d2"; // ひろがる あかり
const MINE_C = "#ffcf5a"; // しろの ちょうちん（金の 光）
const NAMES = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"];
const ORDER = [3, 4, 2, 5, 1, 6, 0, 7]; // 空へ のぼる じゅん（まん中から）

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];

/* しろのドット絵（hinode.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
/* 右手だけ 上げて ふる（A：手が まっすぐ 上・B：手が 外へ たおれる。左手は 下） */
const WAVE_A = [".kccccccccccccck.kk.", "kcckCCCCCCCCCCCk.kk.", "kck.kwwwwwwwwwwk.k..", ".k..kwwwkwwwkwwk.k..", "....kwwkwkwkwkwkk...", "....kwwwwwwwwwwk....", "....kwwwwkwkwwwk....", "...kkwwwwwkwwwwk....", "...kkwwwwwwwwwwk....", "....kllllllllllk....", "....kkkkkkkkkkkk...."];
const WAVE_B = ["kkccccccccccccck....", "kcckCCCCCCCCCCCk..kk", ".kk.kwwwwwwwwwwk..kk", "....kwwwkwwwkwwk.k..", "....kwwkwkwkwkwkk...", "....kwwwwwwwwwwk....", "....kwwwwkwkwwwk....", "...kkwwwwwkwwwwk....", "...kkwwwwwwwwwwk....", "....kllllllllllk....", "....kkkkkkkkkkkk...."];
/** 0・1 立つ（バンダナが ひらひら）・2・3 ばんざい・4・5 手を ふる */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...YAY_A, ...LEGS],
  [...HEAD, ...YAY_B, ...LEGS],
  [...HEAD, ...WAVE_A, ...LEGS],
  [...HEAD, ...WAVE_B, ...LEGS],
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
  x.fillStyle = rim;
  for (let j = -1; j <= rows.length; j++)
    for (let i = -1; i <= cols; i++) {
      if (on(i, j)) continue;
      if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1) || on(i - 1, j - 1) || on(i + 1, j + 1) || on(i - 1, j + 1) || on(i + 1, j - 1)) x.fillRect((i + 1) * k, (j + 1) * k, k, k);
    }
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const f = pal[row[i]];
      if (!f) continue;
      x.fillStyle = f;
      x.fillRect((i + 1) * k, (j + 1) * k, k, k);
    }
  });
  return c;
}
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
const rgbaHex = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp01(a).toFixed(3)})`;
};
/** "rgb(r,g,b)" を "#rrggbb" に（mixHex の 答えを もう一度 まぜるため） */
const toHex = (c: string) => {
  const m = c.match(/\d+/g);
  if (!m || m.length < 3) return c;
  return "#" + m.slice(0, 3).map((v) => (+v).toString(16).padStart(2, "0")).join("");
};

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
  const R0 = rng((env.seed + 53) * 6007 + 911);
  const font = mini ? env.font : env.pixelFont;
  try {
    void document.fonts?.load?.(`20px ${font}`, "ドレミファソラシ").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 大きさ ──
  const Yw = H * (mini ? 0.72 : tall ? 0.64 : 0.66); // 水の はじまり
  const Y0 = H * (mini ? 0.1 : tall ? 0.13 : 0.12); // ひもの 両はし
  const SAG = H * (mini ? 0.08 : tall ? 0.07 : 0.08); // ひもの たるみ
  const Lw = mini ? Math.min((W / 8.5) * 0.62, H * 0.12) : tall ? (W / 8.5) * 1.12 : Math.min((W / 8.5) * 0.58, H * 0.105); // ちょうちんの はば
  const Lh = Lw * 1.32;
  const HOOK = Lw * 0.1;
  const CAP_H = Lh * 0.065;
  const CAP_W = Lw * 0.56;
  const B0 = HOOK + CAP_H * 0.55; // 胴の 上（つり手から）
  const BH = Lh * 0.8; // 胴の 高さ
  const B1 = B0 + BH;
  const MID = B0 + BH * 0.5; // 胴の まん中
  const SPR_H = B1 + CAP_H * 0.45 + Lh * 0.15; // 絵の 高さ（ふさまで）
  const PAD = 2;
  const hw = (v: number) => (Lw / 2) * Math.sqrt(Math.max(0, 1 - ((v - 0.5) / 0.6) ** 2));
  const XS = Array.from({ length: 8 }, (_, k) => (W * (k + 0.75)) / 8.5);
  // ひもから つり手までの 長さ（たて長の 画面は、互いちがいに 長く して ぎざぎざに ならべる）
  const CORD = Array.from({ length: 8 }, (_, k) => H * 0.022 + (k % 2 ? (tall ? Lh * 1.02 : Lh * 0.3) : 0));
  const stringY = (x: number, t: number) => {
    const u = (2 * x) / W - 1;
    return Y0 + SAG * (1 - u * u) * (1 + (calm ? 0 : 0.04 * Math.sin(t / 1100))) + (calm ? 0 : H * 0.004 * Math.sin((x / W) * TAU * 1.3 + t / 800));
  };
  // ふねと さお
  const BOAT_W = mini ? W * 0.22 : Math.min(W * 0.3, H * 0.2);
  const BX = W * (mini ? 0.78 : tall ? 0.7 : 0.76); // ふねの まん中
  const BY = Yw + (H - Yw) * 0.42; // ふねの へり
  const TIP: [number, number] = [BX - BOAT_W * 0.88, Yw - H * (mini ? 0.15 : tall ? 0.085 : 0.1)]; // さおの 先
  const POLE0: [number, number] = [BX - BOAT_W * 0.36, BY + BOAT_W * 0.04]; // さおの 根もと
  const POLE_C: [number, number] = [POLE0[0] + BOAT_W * 0.02, TIP[1] - H * (tall ? 0.05 : 0.07)]; // さおの まがり

  // ── 2. 夜（BG）。はじめに 1 まい 描いておく ──
  const BG = canvas(W * dpr, H * dpr);
  const TOWN: [number, number][] = [];
  {
    const x = BG.getContext("2d");
    if (x) {
      // 空と 水は 画面の点で 端まで ぬる（すき間が あると、前の こまが 残って 見える）
      const g = x.createLinearGradient(0, 0, 0, BG.height);
      const yw = Yw / H;
      g.addColorStop(0, "#0b1230");
      g.addColorStop(yw * 0.7, "#16224f");
      g.addColorStop(yw, "#26356e");
      g.addColorStop(Math.min(1, yw + 0.005), "#1a2552");
      g.addColorStop(1, "#0b1129");
      x.fillStyle = g;
      x.fillRect(0, 0, BG.width, BG.height);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 小さな 星
      for (let i = 0; i < (mini ? 12 : 60); i++) {
        const s = Math.max(1, S * (0.0016 + 0.002 * R0()));
        x.fillStyle = `rgba(255,248,220,${(0.2 + 0.55 * R0()).toFixed(2)})`;
        x.fillRect(W * R0(), Yw * 0.92 * R0(), s, s);
      }
      // とおくの 山（水の きわ）と、町の 小さな あかり
      x.beginPath();
      x.moveTo(-4, Yw + 1);
      for (let i = 0; i <= 48; i++) {
        const px = (W * i) / 48;
        const h = S * (0.018 + 0.03 * (0.5 + 0.5 * Math.sin((px / W) * TAU * 1.2 + 1.1)) * (0.6 + 0.4 * Math.sin((px / W) * TAU * 3.1 + 0.4)));
        x.lineTo(px, Yw - h);
      }
      x.lineTo(W + 4, Yw + 1);
      x.closePath();
      x.fillStyle = "#121a3d";
      x.fill();
      for (let i = 0; i < (mini ? 4 : 18); i++) TOWN.push([W * R0(), Yw - S * 0.012 * R0() - 1.5]);
      x.fillStyle = "rgba(255,214,140,0.8)";
      for (const [px, py] of TOWN) x.fillRect(px, py, Math.max(1, S * 0.0028), Math.max(1, S * 0.0028));
      // 水の 光の すじ
      x.fillStyle = "rgba(180,200,255,0.16)";
      for (let i = 0; i < (mini ? 6 : 40); i++) {
        const py = Yw + (H - Yw) * (0.04 + 0.92 * R0() ** 1.4);
        const w = S * (0.02 + 0.06 * R0()) * (0.5 + (py - Yw) / (H - Yw));
        x.fillRect(W * R0() - w / 2, py, w, Math.max(1, S * 0.0022));
      }
      // 水の きわの 光の 線
      x.fillStyle = "rgba(170,190,255,0.22)";
      x.fillRect(0, Yw, W, Math.max(1, S * 0.002));
      if (!mini) {
        // 紙の ざらつき（画面の点の 1:1 で しきつめる）
        const p = x.createPattern(paperGrain(), "repeat");
        if (p) {
          x.setTransform(1, 0, 0, 1, 0, 0);
          x.globalAlpha = 0.85;
          x.fillStyle = p;
          x.fillRect(0, 0, BG.width, BG.height);
          x.globalAlpha = 1;
        }
      }
    }
  }

  // ── 3. ちょうちんの 絵（白い 絵・ともった 絵・ぼんやりした 光）──
  const SW = Math.ceil((Lw + PAD * 2) * dpr);
  const SH = Math.ceil((SPR_H + PAD * 2) * dpr);
  const bodyPath = (x: Ctx) => {
    x.beginPath();
    for (let i = 0; i <= 16; i++) {
      const v = i / 16;
      x.lineTo(hw(v), B0 + v * BH);
    }
    for (let i = 16; i >= 0; i--) {
      const v = i / 16;
      x.lineTo(-hw(v), B0 + v * BH);
    }
    x.closePath();
  };
  const roundRect = (x: Ctx, rx: number, ry: number, rw: number, rh: number, r: number) => {
    x.beginPath();
    x.moveTo(rx + r, ry);
    x.arcTo(rx + rw, ry, rx + rw, ry + rh, r);
    x.arcTo(rx + rw, ry + rh, rx, ry + rh, r);
    x.arcTo(rx, ry + rh, rx, ry, r);
    x.arcTo(rx, ry, rx + rw, ry, r);
    x.closePath();
  };
  /** k：0〜7 は 8 色、8 は しろの ちょうちん（白い バンダナを まいている） */
  const bakeLantern = (k: number, lit: boolean) => {
    const c = canvas(SW, SH);
    const x = c.getContext("2d");
    if (!x) return c;
    x.setTransform(dpr, 0, 0, dpr, (PAD + Lw / 2) * dpr, PAD * dpr);
    const dye = k < 8 ? dyes[k] : MINE_C;
    const lw = Math.max(0.8, Lw * 0.018);
    // つり手の 輪
    x.strokeStyle = CAP;
    x.lineWidth = Math.max(1, Lw * 0.035);
    x.beginPath();
    x.arc(0, HOOK * 0.55, HOOK * 0.42, 0, TAU);
    x.stroke();
    // 胴
    bodyPath(x);
    if (lit) {
      const g = x.createRadialGradient(-Lw * 0.06, MID, 0, -Lw * 0.06, MID, Lw * 0.66);
      g.addColorStop(0, k < 8 ? mixHex(dye, "#ffffff", 0.72) : "#fffdf2");
      g.addColorStop(0.55, k < 8 ? mixHex(dye, "#ffffff", 0.32) : "#ffe8a6");
      g.addColorStop(1, k < 8 ? dye : "#f4bd4c");
      x.fillStyle = g;
    } else {
      const g = x.createLinearGradient(-Lw / 2, 0, Lw / 2, 0);
      g.addColorStop(0, "#eef0f7");
      g.addColorStop(0.36, "#ffffff");
      g.addColorStop(1, "#cdd2e3");
      x.fillStyle = g;
    }
    x.fill();
    // ほね（よこの 線。少し 下に そらして 丸く 見せる）
    x.strokeStyle = lit ? rgbaHex(toHex(mixHex(dye, INK, 0.45)), 0.5) : "rgba(105,112,150,0.42)";
    x.lineWidth = lw;
    x.beginPath();
    for (let i = 1; i <= 9; i++) {
      const v = i / 10;
      const y = B0 + v * BH;
      const r = hw(v);
      x.moveTo(r, y);
      x.ellipse(0, y, r, Lh * 0.024, 0, 0, Math.PI);
    }
    x.stroke();
    // しろの ちょうちんの バンダナ（白い 帯・むすび目・はし）
    if (k === 8) {
      const v0 = 0.13;
      const v1 = 0.3;
      x.beginPath();
      for (let i = 0; i <= 8; i++) {
        const v = v0 + ((v1 - v0) * i) / 8;
        x.lineTo(hw(v) + 0.5, B0 + v * BH + Lh * 0.02);
      }
      for (let i = 8; i >= 0; i--) {
        const v = v0 + ((v1 - v0) * i) / 8;
        x.lineTo(-hw(v) - 0.5, B0 + v * BH + Lh * 0.02);
      }
      x.closePath();
      x.fillStyle = "#f7f9ff";
      x.fill();
      x.lineWidth = Math.max(1, Lw * 0.028);
      x.strokeStyle = INK;
      x.stroke();
      // 下の かげ
      x.strokeStyle = "#c9d3e6";
      x.lineWidth = Math.max(1, Lh * 0.02);
      x.beginPath();
      const yv = B0 + (v1 - 0.03) * BH;
      x.moveTo(hw(v1 - 0.03) - 1, yv);
      x.ellipse(0, yv, hw(v1 - 0.03) - 1, Lh * 0.02, 0, 0, Math.PI);
      x.stroke();
      // むすび目と はし（右の よこ）
      const kx = hw(0.22) + Lw * 0.02;
      const ky = B0 + 0.22 * BH + Lh * 0.02;
      x.fillStyle = "#f7f9ff";
      x.strokeStyle = INK;
      x.lineWidth = Math.max(1, Lw * 0.026);
      for (const [dx, dy] of [
        [Lw * 0.2, -Lh * 0.07],
        [Lw * 0.24, Lh * 0.05],
      ] as const) {
        x.beginPath();
        x.moveTo(kx, ky - Lh * 0.02);
        x.lineTo(kx + dx, ky + dy - Lh * 0.025);
        x.lineTo(kx + dx * 0.92, ky + dy + Lh * 0.03);
        x.lineTo(kx, ky + Lh * 0.02);
        x.closePath();
        x.fill();
        x.stroke();
      }
      roundRect(x, kx - Lw * 0.05, ky - Lh * 0.035, Lw * 0.1, Lh * 0.07, Lw * 0.03);
      x.fill();
      x.stroke();
    }
    // りんかく
    bodyPath(x);
    x.lineWidth = Math.max(1, Lw * 0.022);
    x.strokeStyle = lit ? rgbaHex(toHex(mixHex(dye, INK, 0.55)), 0.75) : "rgba(55,58,92,0.6)";
    x.stroke();
    // 上と下の わく
    x.fillStyle = CAP;
    roundRect(x, -CAP_W / 2, HOOK, CAP_W, CAP_H, CAP_H * 0.35);
    x.fill();
    roundRect(x, -CAP_W / 2, B1 - CAP_H * 0.55, CAP_W, CAP_H, CAP_H * 0.35);
    x.fill();
    x.fillStyle = "rgba(255,255,255,0.22)";
    x.fillRect(-CAP_W / 2 + CAP_H * 0.4, HOOK + CAP_H * 0.18, CAP_W - CAP_H * 0.8, Math.max(0.8, CAP_H * 0.16));
    x.fillRect(-CAP_W / 2 + CAP_H * 0.4, B1 - CAP_H * 0.37, CAP_W - CAP_H * 0.8, Math.max(0.8, CAP_H * 0.16));
    // ふさ
    const fy = B1 + CAP_H * 0.45;
    x.strokeStyle = CAP;
    x.lineWidth = Math.max(1, Lw * 0.025);
    x.beginPath();
    x.moveTo(0, fy);
    x.lineTo(0, fy + Lh * 0.05);
    x.stroke();
    x.fillStyle = lit ? (k < 8 ? mixHex(dye, INK, 0.2) : "#e0a63a") : "#d9ddea";
    x.beginPath();
    x.moveTo(-Lw * 0.035, fy + Lh * 0.05);
    x.lineTo(Lw * 0.035, fy + Lh * 0.05);
    x.lineTo(Lw * 0.06, fy + Lh * 0.14);
    x.lineTo(-Lw * 0.06, fy + Lh * 0.14);
    x.closePath();
    x.fill();
    return c;
  };
  // ともる 前の 白い 絵は、ひもの 8 こで 1 まいを つかいまわす
  const WHITE = bakeLantern(0, false);
  const UNLIT = [...Array.from({ length: 8 }, () => WHITE), bakeLantern(8, false)];
  const LIT = Array.from({ length: 9 }, (_, k) => bakeLantern(k, true));
  // ぼんやりした 光（回さずに 1:1 で 置く）
  const GD = Math.ceil(Lh * 1.8 * dpr);
  const GLOW = Array.from({ length: 9 }, (_, k) => {
    const c = canvas(GD, GD);
    const x = c.getContext("2d");
    if (!x) return c;
    const tint = toHex(mixHex(k < 8 ? dyes[k] : MINE_C, "#ffffff", 0.35));
    const g = x.createRadialGradient(GD / 2, GD / 2, 0, GD / 2, GD / 2, GD / 2);
    g.addColorStop(0, rgbaHex(tint, 0.62));
    g.addColorStop(0.3, rgbaHex(tint, 0.3));
    g.addColorStop(0.62, rgbaHex(tint, 0.09));
    g.addColorStop(1, rgbaHex(tint, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, GD, GD);
    return c;
  });
  // うつる 線の 行を、ちょうちんごとに ずらす（となりと そろわないように）
  const ROW = [0, 0.5, 0.25, 0.75, 0.1, 0.6, 0.35, 0.85, 0.4];
  const TINT = Array.from({ length: 9 }, (_, k) => toHex(mixHex(k < 8 ? dyes[k] : MINE_C, "#ffffff", 0.45)));

  // ── 4. 紙の ふね・しろ ──
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.012 : tall ? 0.0088 : 0.0064) * dpr));
  const CELL = cellPx / dpr;
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL, "#ffffff"));
  const BOAT = canvas((BOAT_W * 1.2 + 4) * dpr, (BOAT_W * 0.42 + 4) * dpr);
  {
    const x = BOAT.getContext("2d");
    if (x) {
      // 原点は へりの まん中
      x.setTransform(dpr, 0, 0, dpr, (BOAT_W * 0.6 + 2) * dpr, (BOAT_W * 0.1 + 2) * dpr);
      const b = BOAT_W;
      const hull = [
        [-0.58 * b, -0.09 * b],
        [-0.44 * b, 0],
        [0.44 * b, 0],
        [0.58 * b, -0.09 * b],
        [0.34 * b, 0.27 * b],
        [-0.34 * b, 0.27 * b],
      ];
      x.beginPath();
      hull.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
      x.closePath();
      x.fillStyle = "#f4f6fc";
      x.fill();
      // おり目の かげ（へさきの 三角と、下の 帯）
      x.fillStyle = "#d6dbea";
      for (const s of [-1, 1]) {
        x.beginPath();
        x.moveTo(s * 0.58 * b, -0.09 * b);
        x.lineTo(s * 0.44 * b, 0);
        x.lineTo(s * 0.34 * b, 0.27 * b);
        x.closePath();
        x.fill();
      }
      x.fillStyle = "rgba(160,170,205,0.35)";
      x.fillRect(-0.36 * b, 0.17 * b, 0.72 * b, 0.1 * b);
      x.strokeStyle = "rgba(31,37,71,0.75)";
      x.lineWidth = Math.max(1, b * 0.016);
      x.beginPath();
      hull.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
      x.closePath();
      x.stroke();
      x.strokeStyle = "rgba(31,37,71,0.3)";
      x.lineWidth = Math.max(1, b * 0.01);
      x.beginPath();
      x.moveTo(-0.44 * b, 0);
      x.lineTo(-0.34 * b, 0.27 * b);
      x.moveTo(0.44 * b, 0);
      x.lineTo(0.34 * b, 0.27 * b);
      x.moveTo(0, 0.02 * b);
      x.lineTo(0, 0.27 * b);
      x.stroke();
    }
  }

  // ── 5. 時刻ごとの 場所 ──
  const PH = Array.from({ length: 9 }, () => TAU * R0());
  const tl = (k: number) => (k < 8 ? LIGHT0 + k * LIGHT_GAP : MINE);
  // のぼる 先（上の まん中に 少し よる）
  const GX = Array.from({ length: 9 }, (_, k) => W / 2 + (k < 8 ? (k - 3.5) * W * (tall ? 0.07 : 0.04) : 0));
  const tr = (k: number) => (k < 8 ? RISE0 + ORDER.indexOf(k) * RISE_GAP : MINE_RISE);
  const bob = (t: number) => (calm ? 0 : Math.sin(t / 650) * S * 0.004);
  type Pose = { hx: number; hy: number; ang: number; sc: number; cord: number; up: number; sx: number; sy: number };
  const P: Pose[] = Array.from({ length: 9 }, () => ({ hx: 0, hy: 0, ang: 0, sc: 1, cord: 1, up: 0, sx: 0, sy: 0 }));
  /** ちょうちん k の つり手の 場所・かたむき・大きさ（のぼる ときは 小さく）。sx, sy は ひも（さお）の 点 */
  const poseAt = (k: number, t: number) => {
    const p = P[k];
    const T0 = tl(k);
    let ang = calm ? 0 : 0.05 * Math.sin(t / 820 + PH[k]);
    if (!calm && t > T0) ang += 0.12 * Math.exp(-(t - T0) / 420) * Math.sin((t - T0) / 85);
    let sx: number;
    let sy: number;
    let cord: number;
    if (k < 8) {
      sx = XS[k];
      sy = stringY(sx, t);
      cord = CORD[k];
    } else {
      sx = TIP[0];
      sy = TIP[1] + bob(t);
      cord = Lh * 0.12;
    }
    p.sx = sx;
    p.sy = sy;
    p.hx = sx + Math.sin(ang) * cord;
    p.hy = sy + Math.cos(ang) * cord;
    p.ang = ang;
    p.sc = 1;
    p.cord = 1;
    p.up = 0;
    if (!calm) {
      const R = tr(k);
      const e = span(t, R, R + RISE_LEN);
      if (t > R) {
        p.cord = 1 - span(t, R, R + 140);
        const lift = e ** 1.7 * (p.hy + Lh * 2.2);
        p.up = e;
        p.hy -= lift;
        p.hx = lerp(p.hx, GX[k], 0.72 * smooth(e)) + Math.sin((t - R) / 520 + PH[k]) * Lw * 0.3 * e;
        p.sc = 1 - 0.4 * e;
        p.ang = ang * (1 - e) + 0.08 * Math.sin((t - R) / 430 + PH[k]) * e;
      }
    }
    return p;
  };
  /** ともる ぐあい（0〜1） */
  const litAt = (k: number, t: number) => smooth(span(t, tl(k), tl(k) + (calm ? 420 : 160)));

  // しろ
  const SHX = BX + BOAT_W * 0.12;
  const shiroAt = (t: number): [number, number] => {
    // [かっこう, 足の 高さの ずれ]
    if (calm) return [t < MINE ? 0 : t < WAVE0 ? 2 : 4, 0];
    if (t < MINE) return [Math.floor(t / 320) % 2, 0];
    if (t < MINE + 700) {
      const e = span(t, MINE, MINE + 700);
      return [2 + (Math.floor((t - MINE) / 120) % 2), -Math.abs(Math.sin(e * Math.PI * 2)) * 3 * CELL];
    }
    if (t < MINE_RISE) return [Math.floor(t / 320) % 2, 0];
    if (t < WAVE0) return [2, 0];
    return [4 + (Math.floor((t - WAVE0) / 150) % 2), 0];
  };

  // 夜空で またたく 星
  const TWINKLES = Array.from({ length: mini ? 3 : 9 }, () => ({ x: W * R0(), y: Yw * (0.04 + 0.6 * R0()), r: S * (0.007 + 0.006 * R0()), ph: TAU * R0(), per: 380 + 300 * R0() }));
  // すみの ふち（波の 形）
  const EDGE_A = S * 0.035;
  const edgeY = (x: number, yf: number) => yf + EDGE_A * Math.sin((x / W) * TAU * 1.4 + 0.6) + EDGE_A * 0.5 * Math.sin((x / W) * TAU * 3.3 + 2.2);
  const EDGE_N = 28;
  // あかりの 光の 帯（FL）。画面の ずっと 上に 中心が ある 大きな 円の ふち（やわらかい グラデーション）を、
  // はじめに 1 まい 描いておく。毎こまは 1:1 で 上から 下へ すべらせて「足す」だけ（グラデーションを 毎こま ぬると 重い）
  const LIGHT = "rgb(255,205,128)"; // 夜の 紺に 足すと、あかりの 色に なる
  const FL_RV = Math.max(H * 0.9, W * 1.2); // 円の 中心は 帯の 上の はしから この 長さ 上
  const FL_A = Math.hypot(W / 2, FL_RV) - FL_RV + 2; // 帯の 上の はしは、どこも ぜんぶ 明るい
  const FL_WID = H * 0.45; // やわらかい ふちの はば
  const BAND = FL_A + FL_WID + 4;
  const FL = canvas(calm ? 1 : W * dpr, calm ? 1 : BAND * dpr);
  {
    const x = FL.getContext("2d");
    if (x && !calm) {
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      const r0 = FL_RV + FL_A;
      const r1 = r0 + FL_WID;
      const g = x.createRadialGradient(W / 2, -FL_RV, 0, W / 2, -FL_RV, r1);
      g.addColorStop(0, LIGHT);
      g.addColorStop(r0 / r1, LIGHT);
      g.addColorStop((r0 + FL_WID * 0.52) / r1, "rgba(235,120,150,0.6)");
      g.addColorStop(1, "rgba(235,120,150,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, W, BAND);
    }
  }
  const LPX = Math.max(9, Lw * 0.36);

  // ── 6. 音 ──
  const notes: Note[] = [];
  notes.push({ t: DUSK[0] + 150, kind: "swish", v: 0.12 });
  notes.push({ t: DUSK[0] + 350, n: -12, kind: "box", v: 0.14 });
  notes.push({ t: DUSK[0] + 650, n: -5, kind: "box", v: 0.12 });
  for (let k = 0; k < 8; k++) {
    notes.push({ t: tl(k), n: SCALE[k], kind: "box", v: 0.46 });
    notes.push({ t: tl(k) + 30, n: SCALE[k] + 12, kind: "bell", v: 0.1 });
  }
  notes.push({ t: MINE, n: 12, kind: "bell", v: 0.45 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: MINE + 60 + i * 70, n, kind: "box", v: 0.26 }));
  if (!calm) {
    notes.push({ t: MINE + 150, n: 19, kind: "pop", v: 0.2 });
    notes.push({ t: RISE0, kind: "swish", v: 0.2 });
    ORDER.forEach((k, i) => notes.push({ t: RISE0 + i * RISE_GAP + 40, n: SCALE[k] + 12, kind: "pluck", v: 0.07 }));
    for (let j = 0; j < 3; j++) notes.push({ t: WAVE0 + j * 300, n: j % 2 ? 19 : 24, kind: "pluck", v: 0.07 });
  }
  notes.push({ t: FLOOD[0], n: 24, kind: "bell", v: 0.22 });
  [24, 19, 16, 12].forEach((n, i) => notes.push({ t: FLOOD[0] + 250 + i * 110, n, kind: "box", v: 0.2 }));
  notes.push({ t: FADE[0], n: 12, kind: "bell", v: 0.2 });

  // 裏の絵を、ここで本当に描き終えておく。字も 1 回 描いておく（はじめて描く字は重い）
  for (const c of [BG, FL, BOAT, ...UNLIT, ...LIT, ...GLOW, ...SHIRO]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      x.font = `${Math.round(LPX)}px ${font}`;
      x.fillText("ドレミファソラシ", 0, 6);
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = tc.height = 0;
  }

  /** ちょうちん k を 置く（L：ともる ぐあい。pop：ふくらみ） */
  const drawLantern = (ctx: Ctx, k: number, p: Pose, L: number, pop: number, al: number) => {
    const sc = p.sc * pop;
    ctx.save();
    ctx.translate(p.hx, p.hy);
    ctx.rotate(p.ang);
    if (sc !== 1) {
      ctx.translate(0, MID);
      ctx.scale(sc, sc);
      ctx.translate(0, -MID);
    }
    const w = SW / dpr;
    const h = SH / dpr;
    if (L < 1) {
      ctx.globalAlpha = al;
      ctx.drawImage(UNLIT[k], -Lw / 2 - PAD, -PAD, w, h);
    }
    if (L > 0) {
      ctx.globalAlpha = al * L;
      ctx.drawImage(LIT[k], -Lw / 2 - PAD, -PAD, w, h);
      if (k < 8 && !mini) {
        ctx.font = `${Math.round(LPX * (NAMES[k].length > 1 ? 0.82 : 1))}px ${font}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = rgbaHex(INK, 0.82 * L * al);
        ctx.globalAlpha = 1;
        ctx.fillText(NAMES[k], 0, MID + LPX * 0.04);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  return {
    end: END,
    // カードの見本：ぜんぶ ともって、水に うつる
    preview: 4150,
    notes,
    dispose() {
      for (const c of [BG, FL, BOAT, ...UNLIT, ...LIT, ...GLOW, ...SHIRO]) {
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
      // あかりが 画面を おおったあとは、その 色だけ（あとは うすく 消える）
      if (t >= FLOOD[1]) {
        ctx.fillStyle = mixHex(GLOW_C, paper, smooth(span(t, PAPER_BACK[0], PAPER_BACK[1])));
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
      // 紙は すきとおらないので、消さずに 上から ぬる
      ctx.fillStyle = paper;
      if (t <= DUSK[0]) {
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // ── 夜（上から すみが しみこむ）──
      const dk = easeInOut(span(t, DUSK[0], DUSK[1]));
      let night = 1; // 夜の こさ（動きを へらす とき）
      let yf = H * 2; // すみの ふち
      if (calm) {
        night = smooth(span(t, DUSK[0], DUSK[1]));
        if (night < 1) ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = night;
        ctx.drawImage(BG, 0, 0);
        ctx.restore();
      } else if (dk < 1) {
        // 夜（BG）を 画面ぜんぶに 置いてから、すみが とどいていない 下の ところを 紙で ぬる
        // （さいしょに 画面ぜんぶを すきとおらない 絵で おおうので、前の こまに かかわらず 同じ 絵に なる）
        yf = lerp(-EDGE_A * 2, H + EDGE_A * 2, dk);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(BG, 0, 0);
        ctx.beginPath();
        for (let i = 0; i <= EDGE_N; i++) {
          const x = (W * i) / EDGE_N;
          ctx.lineTo(x * dpr, edgeY(x, yf) * dpr);
        }
        ctx.lineTo(BG.width, BG.height);
        ctx.lineTo(0, BG.height);
        ctx.closePath();
        ctx.fillStyle = paper;
        ctx.fill();
        // ぬれた すみの ふち（こい 線）
        ctx.beginPath();
        for (let i = 0; i <= EDGE_N; i++) {
          const x = (W * i) / EDGE_N;
          ctx.lineTo(x * dpr, edgeY(x, yf) * dpr);
        }
        ctx.strokeStyle = "rgba(9,14,42,0.55)";
        ctx.lineWidth = Math.max(1.5, S * 0.006 * dpr);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(BG, 0, 0);
        ctx.restore();
      }
      /** その 場所が もう 夜か（すみが しみこんだか） */
      const isNight = (x: number, y: number) => (calm ? night > 0.3 : y < edgeY(x, yf) - EDGE_A * 0.3);

      // ── またたく 星 ──
      ctx.fillStyle = "#fff6c8";
      for (const s of TWINKLES) {
        if (!isNight(s.x, s.y)) continue;
        ctx.globalAlpha = (calm ? night * 0.8 : 0.5 + 0.5 * Math.sin(t / s.per + s.ph)) * smooth(span(t, DUSK[0] + 300, DUSK[1] + 300));
        twinkle(ctx, s.x, s.y, s.r);
      }
      ctx.globalAlpha = 1;

      const show = smooth(span(t, SHOW[0], SHOW[1]));
      for (let k = 0; k < 9; k++) poseAt(k, t);

      // ── 水に うつる あかり（ゆらゆらの よこの 線）──
      for (let k = 0; k < 9; k++) {
        const p = P[k];
        const a = smooth(span(t, tl(k) + 60, tl(k) + 420)) * (1 - span(p.up, 0, 0.45));
        if (a <= 0.01) continue;
        const lx = p.hx + Math.sin(p.ang) * MID;
        ctx.fillStyle = TINT[k];
        const n = mini ? 3 : 6;
        for (let j = 0; j < n; j++) {
          const f = (j + ROW[k]) / n;
          const y = Yw + (H - Yw) * (0.03 + 0.66 * f ** 1.2);
          const sh = calm ? 0.75 : 0.6 + 0.4 * Math.sin(t / 210 + j * 1.9 + k * 0.7);
          const w = Lw * (0.62 - 0.3 * f) * sh;
          const ox = calm ? 0 : Math.sin(t / 330 + j * 2.3 + k) * Lw * 0.08;
          ctx.globalAlpha = a * (0.62 - 0.42 * f) * (k === 8 ? 1 : 0.9);
          ctx.fillRect(lx + ox - w / 2, y, w, Math.max(1, (H - Yw) * 0.009 * (1 + f)));
        }
      }
      ctx.globalAlpha = 1;

      // ── ひも ──
      const strA = show * (1 - smooth(span(t, RISE0 + 7 * RISE_GAP, RISE0 + 7 * RISE_GAP + 450)));
      if (strA > 0.01) {
        ctx.strokeStyle = rgbaHex(CAP, 0.85 * strA);
        ctx.lineWidth = Math.max(1, S * 0.0035);
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const x = -W * 0.03 + (W * 1.06 * i) / 24;
          ctx.lineTo(x, stringY(x, t));
        }
        ctx.stroke();
        // つりひも
        ctx.lineWidth = Math.max(1, S * 0.0026);
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const p = P[k];
          if (p.cord <= 0.01 || p.up > 0) continue;
          ctx.moveTo(p.sx, p.sy);
          ctx.lineTo(p.hx, p.hy);
        }
        ctx.stroke();
      }

      // ── さおと ふね（うしろの ぶん）──
      const by = bob(t);
      const boatA = show;
      ctx.globalAlpha = boatA;
      ctx.strokeStyle = "#5a4630";
      ctx.lineWidth = Math.max(2, S * 0.009);
      ctx.beginPath();
      ctx.moveTo(POLE0[0], POLE0[1] + by);
      ctx.quadraticCurveTo(POLE_C[0], POLE_C[1] + by, TIP[0], TIP[1] + by);
      ctx.stroke();
      ctx.strokeStyle = "#d8b878";
      ctx.lineWidth = Math.max(1, S * 0.0045);
      ctx.stroke();
      if (P[8].up <= 0) {
        // しろの ちょうちんの ひも
        ctx.strokeStyle = CAP;
        ctx.lineWidth = Math.max(1, S * 0.0026);
        ctx.beginPath();
        ctx.moveTo(P[8].sx, P[8].sy);
        ctx.lineTo(P[8].hx, P[8].hy);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // ── ぼんやりした 光（先に ぜんぶ）──
      for (let k = 0; k < 9; k++) {
        const L = litAt(k, t);
        if (L <= 0) continue;
        const p = P[k];
        const g = (calm ? L : easeOut(span(t, tl(k), tl(k) + 380), 2) * (0.9 + 0.06 * Math.sin(t / 95 + k * 1.3) + 0.04 * Math.sin(t / 37 + k))) * (k === 8 ? 1.1 : 1);
        const cx = p.hx - Math.sin(p.ang) * MID * p.sc;
        const cy = p.hy + Math.cos(p.ang) * MID * p.sc;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        // 大きさを かえて 置くと 重いので、いつも 1:1。のぼって 小さく なるときは、そのぶん うすく する
        ctx.globalAlpha = Math.min(1, g) * p.sc;
        ctx.drawImage(GLOW[k], Math.round(cx * dpr - GD / 2), Math.round(cy * dpr - GD / 2));
        ctx.restore();
      }

      // ── ちょうちん ──
      for (let k = 0; k < 9; k++) {
        const p = P[k];
        const L = litAt(k, t);
        const T0 = tl(k);
        // ともる 前に、中で 小さな 火が つく
        if (!calm && t > T0 - 150 && t < T0 + 60 && !mini) {
          const e = span(t, T0 - 150, T0 + 60);
          ctx.fillStyle = "#ffe9a0";
          ctx.globalAlpha = Math.sin(Math.PI * e);
          twinkle(ctx, p.hx - Math.sin(p.ang) * MID, p.hy + Math.cos(p.ang) * (B0 + BH * 0.85), Lw * 0.32 * e);
          ctx.globalAlpha = 1;
        }
        const pop = calm ? 1 : 1 + 0.1 * Math.sin(Math.PI * span(t, T0, T0 + 280));
        drawLantern(ctx, k, p, L, pop, show);
        // ともった ときの 輪と きらきら
        const e = span(t, T0, T0 + 460);
        if (!calm && e > 0 && e < 1 && !mini) {
          const cx = p.hx - Math.sin(p.ang) * MID;
          const cy = p.hy + Math.cos(p.ang) * MID;
          const col = k < 8 ? dyes[k] : MINE_C;
          ctx.strokeStyle = col;
          ctx.globalAlpha = 1 - e;
          ctx.lineWidth = Math.max(1, Lw * 0.06 * (1 - e));
          ctx.beginPath();
          ctx.arc(cx, cy, Lh * (0.55 + 0.75 * easeOut(e, 2)), 0, TAU);
          ctx.stroke();
          ctx.fillStyle = col;
          for (let j = 0; j < 4; j++) {
            const a = (j * TAU) / 4 + k * 0.7 + 0.4;
            const rr = Lh * (0.7 + 0.6 * easeOut(e, 2));
            twinkle(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, Lw * 0.2 * Math.sin(Math.PI * e));
          }
          ctx.globalAlpha = 1;
        }
      }

      // ── しろ と ふね（へりの うしろに 立つ）──
      {
        const [pose, dy] = shiroAt(t);
        const img = SHIRO[pose];
        const feet = BY + BOAT_W * 0.1 + by + dy;
        ctx.globalAlpha = show;
        ctx.drawImage(img, Math.round((SHX - 11 * CELL) * dpr) / dpr, Math.round((feet - img.height / dpr + CELL) * dpr) / dpr, img.width / dpr, img.height / dpr);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(BOAT, Math.round((BX - BOAT_W * 0.6 - 2) * dpr), Math.round((BY + by - BOAT_W * 0.1 - 2) * dpr));
        ctx.restore();
        // ふねの まわりの 小さな 波
        ctx.strokeStyle = "rgba(200,215,255,0.5)";
        ctx.lineWidth = Math.max(1, S * 0.003);
        ctx.beginPath();
        for (const s of [-1, 1]) {
          const x0 = BX + s * BOAT_W * (0.42 + (calm ? 0 : 0.03 * Math.sin(t / 500 + s)));
          const y0 = BY + BOAT_W * 0.27 + by * 0.5;
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(x0 + s * BOAT_W * 0.1, y0 - BOAT_W * 0.03, x0 + s * BOAT_W * 0.2, y0 + BOAT_W * 0.01);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // ── あかりが 画面いっぱいに（ちょうちんが のぼった 上から、ふんわり ひろがる）──
      if (t > FLOOD[0]) {
        const f = span(t, FLOOD[0], FLOOD[1]);
        if (calm) {
          // 動かさずに、画面ぜんたいに 光を 足していく（紫 → もも色 → あかりの 色。灰色に にごらない）
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.6 * smooth(span(f, 0, 0.5));
          ctx.fillStyle = "rgb(235,120,150)";
          ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = smooth(span(f, 0.3, 0.9));
          ctx.fillStyle = LIGHT;
          ctx.fillRect(0, 0, W, H);
          ctx.globalCompositeOperation = "source-over";
        } else {
          // 光は「足す」まぜ方（lighter）で 重ねる。夜の 青と 光の 黄が まざっても、にごった 灰色に ならず、
          // 紫 → もも色 → クリーム色と 明るく なっていく（夜の 紺に この 光を 足すと、ちょうど あかりの 色）
          const yd = Math.round(lerp(-BAND, H, f * f * (3 - 2 * f)) * dpr); // 帯の 上の はし（画面の点）
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = smooth(span(f, 0, 0.3));
          if (yd > 0) {
            ctx.fillStyle = LIGHT;
            ctx.fillRect(0, 0, BG.width, Math.min(yd, BG.height));
          }
          if (yd < BG.height) ctx.drawImage(FL, 0, yd);
          ctx.restore();
        }
        // さいごは 1 つの あかりの 色に そろえる
        const flat = smooth(span(f, 0.6, 1));
        if (flat > 0) {
          ctx.globalAlpha = flat;
          ctx.fillStyle = GLOW_C;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.globalAlpha = 1;
      }
    },
  };
};
