/*
 * おまけの演出「ツリー」：画面いっぱいの白紙に、おり線（上と下の よこ線・たての じゃばらの線）と ツリーの形が うかんで、
 * 上と下の紙が うしろへ ぱたんと 折れる（紙の うしろは、冬の夜）。のこった 帯が たての じゃばらに なって、上の だんから つまんだように 3 だんの ツリーに
 * （おり目は、光の 当たる面と かげの面。下の ふちは ぎざぎざ）。雪が しずかに ふる。
 * 白い紙の ツリーが、みき → 下の だん → 上の だんの じゅんに 緑に そまる。8 色の かざりが 1 こずつ ぽんと ついて ゆれる（ドレミファソラシド）。
 * 小さな あかりが 下の だんから 上へ ともって、またたく。うしろから 金の 星が 回りながら のぼって、てっぺんで ぴかっ（8 色の 光の つぶ）。
 * しろが ツリーの うしろから そっと のぞいて、ひっこんで、「ばあ！」と 前へ とびだして、手を ふる。
 * さいごは、ツリーが ひらいて 白紙に もどる（おり目の あとと、8 色の かざりの 点と、星が うすく のこる）。うすく 消えて、下のページが見える。
 * v0.51.0（2026-12-14 ユーザー「21 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。120〜420：おり線と ツリーの形（点線）が うかぶ
 * - 380〜870：上と下の紙が うしろへ 折れる（かたむくほど くらく、遠い ふちは 少し せまく）。紙の うしろに 冬の夜が 見える
 * - 720〜1260：たての じゃばらに 折れて、帯が せまくなる。1120〜：上の だんから 110 ミリ秒ずつ、つまんで ツリーの形に（少し 行きすぎて もどる）
 * - 900〜：雪。1600〜2360：みき → 下の だんから 緑に そまる
 * - 2250〜：165 ミリ秒ごとに かざり（下の だん 左から → まん中の だん 右から → 上の だん。ド … 高いド）
 * - 3500〜3800：あかりが 下から 上へ ともる。3800〜4250：星が ツリーの うしろから のぼる。4250：ぴかっ（かざりも ゆれる）
 * - 4650〜4900：しろが のぞく。5050〜5170：ひっこむ。5300〜5600：「ばあ！」と 前へ とびだす。5800〜：手を ふる
 * - 6450〜7000：ツリーが ひらいて、白紙に もどる（しろは ぴょんと はねて 消える）。6980〜7290：うすく 消えて、下のページが見える。7300 で終わり
 * - 動きを へらす 設定の 人（白紙の 演出の 部屋から 見たとき）には、折る・とぶ・ゆれる・ふる 動きを やめて、じわっと 出して じわっと 消す
 *
 * 作り：
 * - ツリーは 1 まいの帯（りんかくの 高さ TH）を 4 つ（3 だん と みき）に 分けた もの。どの だんも、たての おり線 N 本で 細い 面に 分かれる。
 *   毎こま、だんの 上と下の はば・高さを 時刻から 決めて、面を 1 まいずつ ぬる（面の 明るさは、帯が どれだけ ちぢんだか＝おり目の かたむきで 決める）。
 *   すき間が 見えないように、先に だん全体を まん中の色で ぬってから 面を のせる。だんの かげは、同じ形を ずらして うすく ぬるだけ
 * - 夜空・遠くの 山・小さな 紙の 木・雪の 地面（BG）は、はじめに 1 まい 描いておいて、画面の点の 1:1 で 置く（すきとおらないので、消して 紙を ぬる 手間も はぶける）。
 *   みきの 足もとの 雪（MOUND）は、地面の 一部だけを もう一度 ツリーの 前に 置く
 * - ツリーが 止まっている あいだ（そまり終えてから ひらくまで）は、BG ＋ できあがりの ツリー ＋ 足もとの 雪 ＋ 紙の ざらつきを 1 まいにした 絵（SCENE）を 置くだけ。
 *   うしろから のぞく しろと、のぼる 星は、ツリーの りんかくの 外だけに 描く（clip）。紙の ざらつきは、BG と SCENE に はじめから 入れておく
 * - しろは ドット絵（まわりに 1 マスの 白い ふち。夜空でも 形が 見える）。手を ふる 2 まいは、右手だけ 上げた 形
 * - ぼかしの filter・shadowBlur は使わない。動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、雪・星・遠くの 木が 少し変わる。終わったら dispose で 裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, lerp, mixHex, paperGrain, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const DASH: [number, number] = [120, 420]; // おり線が うかぶ
const FLAP_T: [number, number] = [380, 800]; // 上の紙が うしろへ
const FLAP_B: [number, number] = [450, 870]; // 下の紙が うしろへ
const PLEAT: [number, number] = [720, 1260]; // じゃばらに 折る
const PINCH0 = 1120; // 上の だんから、つまんで ツリーの形に
const PINCH_GAP = 110;
const PINCH_LEN = 540;
const SNOW0 = 900; // 雪
const DYE0 = 1600; // みき → 下の だんから 緑に
const DYE_GAP = 120;
const DYE_LEN = 400;
const ORN0 = 2250; // かざり（ここから ORN_GAP ごとに 1 こ。ド … 高いド）
const ORN_GAP = 165;
const LIGHTS: [number, number] = [3500, 3800]; // あかりが 下から ともる
const STAR: [number, number] = [3800, 4250]; // 星が のぼる
const SHINE = 4250; // ぴかっ
const PEEK: [number, number] = [4650, 4900]; // しろが のぞく
const HIDE: [number, number] = [5050, 5170]; // ひっこむ
const BAA: [number, number] = [5300, 5600]; // 「ばあ！」と とびだす
const SAY: [number, number] = [5380, 6300]; // ふきだし
const WAVE0 = 5800; // 手を ふる
const UNFOLD: [number, number] = [6450, 7000]; // ひらいて 白紙に
const FADE: [number, number] = [6980, 7290]; // うすく 消える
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

/* しろのドット絵（hinode.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/* 右手だけ 上げて ふる（A：手が まっすぐ 上・B：手が 外へ たおれる。左手は 下） */
const WAVE_A = [".kccccccccccccck.kk.", "kcckCCCCCCCCCCCk.kk.", "kck.kwwwwwwwwwwk.k..", ".k..kwwwkwwwkwwk.k..", "....kwwkwkwkwkwkk...", "....kwwwwwwwwwwk....", "....kwwwwkwkwwwk....", "...kkwwwwwkwwwwk....", "...kkwwwwwwwwwwk....", "....kllllllllllk....", "....kkkkkkkkkkkk...."];
const WAVE_B = ["kkccccccccccccck....", "kcckCCCCCCCCCCCk..kk", ".kk.kwwwwwwwwwwk..kk", "....kwwwkwwwkwwk.k..", "....kwwkwkwkwkwkk...", "....kwwwwwwwwwwk....", "....kwwwwkwkwwwk....", "...kkwwwwwkwwwwk....", "...kkwwwwwwwwwwk....", "....kllllllllllk....", "....kkkkkkkkkkkk...."];
/** 0・1 立つ（バンダナが ひらひら）・2・3 ばんざい・4 とぶ・5・6 手を ふる */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...YAY_A, ...LEGS],
  [...HEAD, ...YAY_B, ...LEGS],
  [...HEAD, ...JUMP],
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

type Tier = { fa: number; fb: number; a: number; b: number; wt: number; wb: number };
/**
 * 帯（りんかくの 高さ 0〜1）の 4 つ：上・まん中・下の だん と みき。
 * fa〜fb：平らな ときの 場所（すき間なく ならぶ）、a〜b：ツリーの ときの 場所（上の だんが 下の だんに かさなる）、wt・wb：上と下の はば（Bw の 何倍）
 */
const TIERS: readonly Tier[] = [
  { fa: 0, fb: 0.3, a: 0, b: 0.38, wt: 0, wb: 0.56 },
  { fa: 0.3, fb: 0.58, a: 0.26, b: 0.66, wt: 0.3, wb: 0.8 },
  { fa: 0.58, fb: 0.88, a: 0.53, b: 0.92, wt: 0.44, wb: 1 },
  { fa: 0.88, fb: 1, a: 0.84, b: 1, wt: 0.13, wb: 0.15 },
];
/** かざり（だん・よこの 場所 -0.5〜0.5・ひもを かける 高さ 0〜1）。下の だん 左から → まん中の だん 右から → 上の だん（ド … 高いド） */
const ORN: readonly (readonly [number, number, number])[] = [
  [2, -0.34, 0.6],
  [2, -0.02, 0.62],
  [2, 0.3, 0.6],
  [1, 0.3, 0.58],
  [1, 0.0, 0.6],
  [1, -0.3, 0.58],
  [0, -0.25, 0.62],
  [0, 0.25, 0.62],
];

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
  const PAPER = rgbOf(paper);
  const R0 = rng((env.seed + 41) * 7919 + 337);
  const font = mini ? env.font : env.pixelFont;
  try {
    void document.fonts?.load?.(`20px ${font}`, "ばあ！").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 大きさ（TH：ツリーの 高さ。Bw：いちばん下の だんの はば）──
  const Yg = H * (mini ? 0.93 : tall ? 0.81 : 0.87); // 地面（みきの 下）
  const TH = mini ? H * 0.8 : tall ? Math.min(H * 0.52, W * 1.02) : H * 0.7;
  const Bw = TH * 0.68;
  const Ya = Yg - TH; // てっぺん
  const cx = mini ? W * 0.42 : tall ? W * 0.45 : W * 0.47;
  const N = mini ? 8 : 14; // じゃばらの 面の 数
  const Wp = Bw * 0.74; // じゃばらに 折った 帯の はば（つまむ 前）
  const ZIG = TH * 0.014; // 下の ふちの ぎざぎざ
  const yOf = (v: number) => Ya + v * TH;

  // ── 2. 色 ──
  const P_L = mixRGB(PAPER, [255, 255, 255], 0.75);
  const P_D = mixRGB(PAPER, rgbOf("#8e9bc2"), 0.5);
  const GREEN = [rgbOf("#4aa873"), rgbOf("#93dcab"), rgbOf("#1c6642")] as const; // まん中・明るい面・かげの面
  const BROWN = [rgbOf("#9a653a"), rgbOf("#cf9e66"), rgbOf("#5b371c")] as const;
  const DARK = dyes.map((d) => mixHex(d, INK, 0.34));

  // ── 3. 時刻ごとの 形（折る・つまむ・そまる。さいごは もどる）──
  const pk = [0, 0, 0, 0]; // つまむ（だんごと）
  const dye = [0, 0, 0, 0];
  const st = { u: 0, pleat: 0, Wb: W, bcx: W / 2, ft: 0, fb: 0, night: 0, appear: 1 };
  const stateAt = (t: number) => {
    for (let k = 0; k < 4; k++) {
      const d0 = DYE0 + (3 - k) * DYE_GAP;
      dye[k] = smooth(span(t, d0, d0 + DYE_LEN));
    }
    if (calm) {
      // 動きを へらす：はじめから ツリーの形。夜が じわっと 出る（白い ツリーが うかぶ）。さいごは 紙の色を かさねて 消す
      st.u = 0;
      st.pleat = 1;
      st.Wb = Wp;
      st.bcx = cx;
      st.ft = st.fb = 1;
      st.night = smooth(span(t, 150, 1300));
      st.appear = st.night;
      for (let k = 0; k < 4; k++) pk[k] = 1;
      return;
    }
    const u = easeInOut(span(t, UNFOLD[0], UNFOLD[1]));
    const uf = easeInOut(span(t, UNFOLD[0] + 180, UNFOLD[1]));
    st.u = u;
    st.pleat = easeInOut(span(t, PLEAT[0], PLEAT[1])) * (1 - u);
    st.Wb = lerp(W, Wp, st.pleat);
    st.bcx = lerp(W / 2, cx, st.pleat);
    st.ft = easeInOut(span(t, FLAP_T[0], FLAP_T[1])) * (1 - uf);
    st.fb = easeInOut(span(t, FLAP_B[0], FLAP_B[1])) * (1 - uf);
    // 夜は 紙の うしろに ずっと ある（紙が 折れると 見える）
    st.night = t > DASH[0] ? 1 : 0;
    st.appear = 1;
    for (let k = 0; k < 4; k++) {
      const t0 = PINCH0 + k * PINCH_GAP;
      pk[k] = (t < t0 ? 0 : easeBack(span(t, t0, t0 + PINCH_LEN))) * (1 - u);
      dye[k] *= 1 - u;
    }
  };
  // だんの 形（おり線 N+1 本の 上と下の 点。s：面の かたむき 0〜1）
  const G = TIERS.map(() => ({ xt: new Float32Array(N + 1), yt: 0, xb: new Float32Array(N + 1), yb: new Float32Array(N + 1), s: 0, pc: 0 }));
  const geomAt = () => {
    for (let k = 0; k < 4; k++) {
      const T = TIERS[k];
      const g = G[k];
      const p = pk[k];
      const pc = clamp01(p);
      const a = lerp(T.fa, T.a, pc);
      const b = lerp(T.fb, T.b, pc);
      const wt = Math.max(0, lerp(st.Wb, T.wt * Bw, p));
      const wb = Math.max(0, lerp(st.Wb, T.wb * Bw, p));
      const c = Math.min(1, (wt + wb) / 2 / W);
      g.s = Math.sqrt(1 - c * c) * st.appear;
      g.pc = pc;
      const z = ZIG * g.s * pc * pc;
      // 下の だんは 上へ 1 点 のばす（となりの だんとの すき間を 見せない）
      g.yt = yOf(a) - (k ? 1 : 0);
      const yb = yOf(b);
      for (let j = 0; j <= N; j++) {
        const f = j / N - 0.5;
        g.xt[j] = st.bcx + f * wt;
        g.xb[j] = st.bcx + f * wb;
        g.yb[j] = yb + (j % 2 ? z : -z);
      }
    }
  };
  /** だんの りんかく（dx, dy ずらす） */
  const outline = (ctx: Ctx, k: number, dx = 0, dy = 0) => {
    const g = G[k];
    ctx.beginPath();
    ctx.moveTo(g.xt[0] + dx, g.yt + dy);
    ctx.lineTo(g.xt[N] + dx, g.yt + dy);
    for (let j = N; j >= 0; j--) ctx.lineTo(g.xb[j] + dx, g.yb[j] + dy);
    ctx.closePath();
  };
  const facetCol = (k: number, i: number, s: number) => {
    const C = k === 3 ? BROWN : GREEN;
    const d = dye[k];
    const m = mixRGB(PAPER, C[0], d);
    const side = 0.5 - (i + 0.5) / N; // 左ほど 明るい（光は 左上から）
    const v = ((i % 2 ? -0.6 : 0.5) + side * 0.44) * s;
    return css(v >= 0 ? mixRGB(m, mixRGB(P_L, C[1], d), v) : mixRGB(m, mixRGB(P_D, C[2], d), -v));
  };
  const drawTier = (ctx: Ctx, k: number) => {
    const g = G[k];
    const C = k === 3 ? BROWN : GREEN;
    // かげ（下の だんと、うしろの 夜空に）
    if (k < 3 && g.pc > 0.02) {
      ctx.fillStyle = `rgba(6,16,36,${(0.3 * g.pc * st.appear).toFixed(3)})`;
      outline(ctx, k, TH * 0.008, TH * 0.022);
      ctx.fill();
    }
    // 先に まん中の色で ぬって（面の あいだの すき間を 見せない）、面を 1 まいずつ
    ctx.fillStyle = css(mixRGB(PAPER, C[0], dye[k]));
    outline(ctx, k);
    ctx.fill();
    if (g.s < 0.01) return;
    for (let i = 0; i < N; i++) {
      ctx.fillStyle = facetCol(k, i, g.s);
      ctx.beginPath();
      ctx.moveTo(g.xt[i], g.yt);
      ctx.lineTo(g.xt[i + 1], g.yt);
      ctx.lineTo(g.xb[i + 1], g.yb[i + 1]);
      ctx.lineTo(g.xb[i], g.yb[i]);
      ctx.closePath();
      ctx.fill();
    }
    // おり目（山は 光の 線、谷は かげの 線）と、下の ふち
    ctx.lineWidth = Math.max(1, TH * 0.0026);
    ctx.beginPath();
    for (let j = 1; j < N; j += 2) {
      ctx.moveTo(g.xt[j], g.yt);
      ctx.lineTo(g.xb[j], g.yb[j]);
    }
    ctx.strokeStyle = `rgba(255,255,255,${(0.42 * g.s).toFixed(3)})`;
    ctx.stroke();
    ctx.beginPath();
    for (let j = 2; j < N; j += 2) {
      ctx.moveTo(g.xt[j], g.yt);
      ctx.lineTo(g.xb[j], g.yb[j]);
    }
    ctx.moveTo(g.xb[0], g.yb[0]);
    for (let j = 1; j <= N; j++) ctx.lineTo(g.xb[j], g.yb[j]);
    ctx.strokeStyle = `rgba(10,30,30,${(0.3 * g.s).toFixed(3)})`;
    ctx.stroke();
  };
  /** 上・下の 紙（ちょうつがい hy。うしろへ a×90 度。遠い ふちは 少し せまく、かたむくほど くらく） */
  const drawFlap = (ctx: Ctx, hy: number, far: number, a: number) => {
    if (a >= 0.999 || Math.abs(far - hy) < 1) return;
    const th = (a * Math.PI) / 2;
    const yf = hy + (far - hy) * Math.cos(th);
    const h0 = st.Wb / 2;
    const h1 = h0 * (1 - 0.16 * Math.sin(th));
    const dir = far < hy ? 1 : -1; // ちょうつがいの 1 点 おく まで（すき間を 見せない）
    const gr = ctx.createLinearGradient(0, hy, 0, yf);
    gr.addColorStop(0, css(mixRGB(PAPER, P_D, 0.45 * Math.sin(th))));
    gr.addColorStop(1, css(mixRGB(PAPER, P_D, 0.85 * Math.sin(th))));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(st.bcx - h0, hy + dir);
    ctx.lineTo(st.bcx + h0, hy + dir);
    ctx.lineTo(st.bcx + h1, yf);
    ctx.lineTo(st.bcx - h1, yf);
    ctx.closePath();
    ctx.fill();
    // おり目（ちょうつがい）
    ctx.fillStyle = `rgba(31,37,71,${(0.22 * Math.sin(th)).toFixed(3)})`;
    ctx.fillRect(st.bcx - h0, hy - 0.75, h0 * 2, 1.5);
  };

  // ── 4. 夜空と 雪の 地面（BG）。はじめに 1 まい 描いておく ──
  const MOUND_H = TH * 0.035;
  const FGY = Math.floor(Yg - MOUND_H - TH * 0.02);
  const GY = Math.round(FGY * dpr);
  const snowTop = (px: number) => Yg - TH * 0.004 - MOUND_H * Math.exp(-(((px - cx) / (Bw * 0.4)) ** 2)) + Math.sin(px * 0.021 + 1.3) * TH * 0.004;
  const SPARK = Array.from({ length: mini ? 4 : 26 }, () => {
    const px = W * R0();
    return [px, snowTop(px) + (H - snowTop(px)) * (0.15 + 0.8 * R0())] as const;
  });
  /** 雪の 地面（ツリーの 足もとは 少し もり上がる。青い かげと、きらきら） */
  const drawGround = (x: Ctx) => {
    x.beginPath();
    x.moveTo(-4, H + 4);
    for (let i = 0; i <= 64; i++) x.lineTo((W * i) / 64, snowTop((W * i) / 64));
    x.lineTo(W + 4, H + 4);
    x.closePath();
    x.fillStyle = "#d9e2f5";
    x.fill();
    x.lineWidth = Math.max(1, TH * 0.004);
    x.strokeStyle = "rgba(255,255,255,0.85)";
    x.stroke();
    x.fillStyle = "rgba(150,168,214,0.45)";
    x.beginPath();
    x.ellipse(cx + Bw * 0.06, Yg + TH * 0.02, Bw * 0.34, TH * 0.02, 0, 0, TAU);
    x.fill();
    x.fillStyle = "rgba(255,255,255,0.9)";
    const sz = Math.max(1, S * 0.003);
    for (const [px, py] of SPARK) x.fillRect(px, py, sz, sz);
  };
  const BG = canvas(W * dpr, H * dpr);
  {
    const x = BG.getContext("2d");
    if (x) {
      // 空は 画面の点で 端まで ぬる（すき間が あると、前の こまが 残って 見える）
      const g = x.createLinearGradient(0, 0, 0, Yg * dpr);
      g.addColorStop(0, "#0e1739");
      g.addColorStop(0.62, "#1d2a5e");
      g.addColorStop(1, "#36468a");
      x.fillStyle = g;
      x.fillRect(0, 0, BG.width, BG.height);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 小さな 星
      for (let i = 0; i < (mini ? 10 : 46); i++) {
        const s = Math.max(1, S * (0.0018 + 0.0022 * R0()));
        x.fillStyle = `rgba(255,248,220,${(0.25 + 0.55 * R0()).toFixed(2)})`;
        x.fillRect(W * R0(), Yg * 0.78 * R0(), s, s);
      }
      // 遠くの 雪の 山（2 まい）
      const hill = (base: number, amp: number, k: number, ph: number, col: string) => {
        x.beginPath();
        x.moveTo(-4, H);
        for (let i = 0; i <= 40; i++) {
          const px = (W * i) / 40;
          x.lineTo(px, base - amp * (0.55 + 0.45 * Math.sin((px / W) * TAU * k + ph)) * (0.7 + 0.3 * Math.sin((px / W) * TAU * 2.7 + ph * 2)));
        }
        x.lineTo(W + 4, H);
        x.closePath();
        x.fillStyle = col;
        x.fill();
      };
      hill(Yg - TH * 0.1, TH * 0.16, 1.1, TAU * R0(), "#3e4f8f");
      hill(Yg - TH * 0.02, TH * 0.12, 1.6, TAU * R0(), "#5868a6");
      // 遠くの 小さな 紙の 木（2 色の 三角。まん中の ツリーの まわりは よける）
      const nT = mini ? 3 : tall ? 5 : 9;
      for (let i = 0; i < nT; i++) {
        let px = W * ((i + 0.2 + 0.6 * R0()) / nT);
        if (Math.abs(px - cx) < Bw * 0.62) px = px < cx ? cx - Bw * 0.62 - S * 0.03 * (1 + R0()) : cx + Bw * 0.62 + S * 0.03 * (1 + R0());
        const h = TH * (0.12 + 0.1 * R0());
        const by = Yg - TH * (0.03 + 0.05 * R0());
        for (const [side, col] of [
          [-1, "#8a99cc"],
          [1, "#6e7fb9"],
        ] as const) {
          x.beginPath();
          x.moveTo(px, by - h);
          x.lineTo(px + side * h * 0.34, by);
          x.lineTo(px, by);
          x.closePath();
          x.fillStyle = col;
          x.fill();
        }
      }
      drawGround(x);
    }
  }
  // みきの 足もとの 雪（地面の この 四角だけを、ツリーの 前に もう一度 置く）
  const MX0 = Math.max(0, Math.floor((cx - Bw * 0.3) * dpr));
  const MX1 = Math.min(BG.width, Math.ceil((cx + Bw * 0.3) * dpr));
  const MOUND = canvas(Math.max(1, MX1 - MX0), Math.max(1, BG.height - GY));
  {
    const x = MOUND.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, -MX0, -GY);
      drawGround(x);
    }
  }

  // ── 5. 星・あかり・かざり・雪・しろ ──
  const RS = TH * (mini ? 0.1 : 0.085);
  const SY = Ya - RS * 0.42; // 星の まん中（とまる 所）
  const SY0 = yOf(0.42); // のぼりはじめ（まん中の だんの うしろ）
  const STAR_L = "#ffe47a";
  const STAR_D = "#f2b136";
  const drawStar = (ctx: Ctx, x: number, y: number, r: number, rot: number) => {
    for (const side of [0, 1]) {
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = rot - Math.PI / 2 + (k * TAU) / 5;
        const b = a + (side ? 1 : -1) * (Math.PI / 5);
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.lineTo(x + Math.cos(b) * r * 0.47, y + Math.sin(b) * r * 0.47);
        ctx.closePath();
      }
      ctx.fillStyle = side ? STAR_D : STAR_L;
      ctx.fill();
    }
  };
  /** ツリーの 形の とき、だん k の 中の 場所（よこ 0〜1・たて 0〜1） */
  const onTier = (k: number, uu: number, vl: number): [number, number] => {
    const T = TIERS[k];
    const v = T.a + vl * (T.b - T.a);
    const w = (T.wt + (T.wb - T.wt) * vl) * Bw;
    return [cx + (uu - 0.5) * w, yOf(v)];
  };
  // あかり（だんの 上の ゆるい ひも。下の だんから 上へ じゅんに ともる）
  const LIGHT_N = mini ? [2, 3, 4] : [3, 6, 8];
  type Light = { x: number; y: number; t0: number; ph: number; per: number };
  const LIGHT: Light[] = [];
  const GARLAND: number[][] = [];
  {
    let idx = 0;
    const total = LIGHT_N[0] + LIGHT_N[1] + LIGHT_N[2];
    for (const k of [2, 1, 0]) {
      const vAt = (uu: number) => (k ? 0.28 : 0.4) + (k ? 0.22 : 0.14) * 4 * uu * (1 - uu);
      const path: number[] = [];
      for (let i = 0; i <= 12; i++) {
        const uu = 0.03 + (0.94 * i) / 12;
        const [px, py] = onTier(k, uu, vAt(uu));
        path.push(px, py);
      }
      GARLAND.push(path);
      const n = LIGHT_N[k];
      for (let i = 0; i < n; i++) {
        const o = k === 1 ? n - 1 - i : i; // まん中の だんは 右から
        const uu = 0.03 + 0.94 * ((o + 0.5) / n);
        const [px, py] = onTier(k, uu, vAt(uu));
        LIGHT.push({ x: px, y: py, t0: LIGHTS[0] + ((LIGHTS[1] - LIGHTS[0]) * idx) / total, ph: TAU * R0(), per: 220 + 200 * R0() });
        idx++;
      }
    }
  }
  const RL = Math.max(1.1, TH * 0.0068);
  const RO = TH * (mini ? 0.05 : 0.034); // かざりの 大きさ
  const LS = TH * 0.026; // かざりの ひも
  // 雪（奥：ツリーの うしろ・手前：いちばん前）
  type Flake = { x: number; y: number; v: number; a: number; w: number; ph: number; r: number };
  const flakes = (n: number, near: boolean): Flake[] =>
    Array.from({ length: n }, () => ({
      x: W * R0(),
      y: (H + 20) * R0(),
      v: H * (near ? 0.00021 : 0.00012) * (0.75 + 0.5 * R0()),
      a: S * (near ? 0.02 : 0.012) * (0.5 + R0()),
      w: 1 / (700 + 700 * R0()),
      ph: TAU * R0(),
      r: S * (near ? 0.0052 : 0.0026) * (0.7 + 0.6 * R0()),
    }));
  const FAR = flakes(mini ? 8 : tall ? 34 : 52, false);
  const NEAR = flakes(mini ? 4 : tall ? 14 : 22, true);
  const drawSnow = (ctx: Ctx, list: Flake[], t: number, al: number) => {
    if (al <= 0.01) return;
    const tt = calm ? 0 : t;
    ctx.beginPath();
    for (const f of list) {
      const y = ((f.y + f.v * tt) % (H + 20)) - 10;
      const x = ((((f.x + Math.sin(tt * f.w + f.ph) * f.a + tt * S * 0.000006) % (W + 10)) + W + 10) % (W + 10)) - 5;
      ctx.moveTo(x + f.r, y);
      ctx.arc(x, y, f.r, 0, TAU);
    }
    ctx.globalAlpha = al;
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  // 夜空で またたく 星（大きめ）
  const TWINKLES = Array.from({ length: mini ? 2 : 7 }, () => {
    let x = W * R0();
    if (Math.abs(x - cx) < RS * 3) x = (x + W * 0.45) % W;
    return { x, y: Math.max(RS * 0.5, Ya - RS * 2.2) * (0.15 + 0.85 * R0()), r: S * (0.007 + 0.006 * R0()), ph: TAU * R0(), per: 380 + 300 * R0() };
  });

  // しろ（ドット絵）
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.012 : tall ? 0.0088 : 0.0064) * dpr));
  const CELL = cellPx / dpr;
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL, "#ffffff"));
  /** 下の だんの 右の ふちまでの はば（その 高さで） */
  const halfAt = (y: number) => {
    const T = TIERS[2];
    const vl = clamp01((y - yOf(T.a)) / ((T.b - T.a) * TH));
    return ((T.wt + (T.wb - T.wt) * vl) * Bw) / 2;
  };
  // うしろ（足もとは 下の だんの 中）・のぞく 所・前（とびだした所）。x は 体の まん中、y は 足の下
  const SHY_B = Yg - TH * 0.13;
  const SX_HIDE = cx + halfAt(SHY_B - 21 * CELL) - 7.5 * CELL;
  const SX_PEEK = cx + halfAt(SHY_B - 10.5 * CELL) + 1.5 * CELL;
  const SHY_F = Yg + CELL * 0.6;
  const SX_OUT = Math.min(W - 11.5 * CELL, cx + Bw * 0.5 + 8 * CELL);
  type Shiro = { x: number; y: number; pose: number; rot: number; front: boolean; al: number };
  const sh: Shiro = { x: 0, y: 0, pose: 0, rot: 0, front: false, al: 1 };
  const shiroAt = (t: number): Shiro | null => {
    sh.rot = 0;
    sh.al = 1;
    if (calm) {
      if (t < BAA[0]) return null;
      sh.x = SX_OUT;
      sh.y = SHY_F;
      sh.pose = t < WAVE0 ? 2 : 5;
      sh.front = true;
      sh.al = smooth(span(t, BAA[0], BAA[1]));
      return sh;
    }
    if (t < PEEK[0]) return null;
    sh.y = SHY_B;
    sh.front = false;
    sh.pose = Math.floor(t / 300) % 2;
    if (t < HIDE[0]) {
      // そっと のぞく（体を 右へ かたむける）
      const e = easeOut(span(t, PEEK[0], PEEK[1]), 2);
      sh.x = lerp(SX_HIDE, SX_PEEK, e);
      sh.rot = 0.12 * e + (t > PEEK[1] ? 0.035 * Math.sin((t - PEEK[1]) / 70) : 0);
      return sh;
    }
    if (t < BAA[0]) {
      const e = easeInOut(span(t, HIDE[0], HIDE[1]));
      if (e >= 1) return null;
      sh.x = lerp(SX_PEEK, SX_HIDE, e);
      sh.rot = 0.12 * (1 - e);
      return sh;
    }
    if (t < BAA[1]) {
      // ばあ！（うしろから 前へ とびだす。とちゅうで 前に 出る）
      const e = span(t, BAA[0], BAA[1]);
      sh.x = lerp(SX_HIDE, SX_OUT, easeOut(e, 1.6));
      sh.y = lerp(SHY_B, SHY_F, e) - Math.sin(Math.PI * e) * TH * 0.2;
      sh.pose = e < 0.85 ? 4 : 2;
      sh.front = e > 0.5;
      return sh;
    }
    sh.x = SX_OUT;
    sh.y = SHY_F;
    sh.front = true;
    if (t < WAVE0) {
      // ばんざいで ぴょん
      const e = span(t, BAA[1], WAVE0);
      sh.y -= Math.abs(Math.sin(e * Math.PI * 2)) * 2.5 * CELL;
      sh.pose = 2 + (Math.floor((t - BAA[1]) / 120) % 2);
      return sh;
    }
    if (t < UNFOLD[0]) {
      sh.pose = 5 + (Math.floor((t - WAVE0) / 150) % 2);
      return sh;
    }
    // さいごは ぴょんと はねて、うすく 消える
    const e = span(t, UNFOLD[0], UNFOLD[0] + 380);
    if (e >= 1) return null;
    sh.y -= Math.sin(Math.PI * e) * 5 * CELL;
    sh.pose = 4;
    sh.al = 1 - smooth(span(e, 0.3, 1));
    return sh;
  };
  const drawShiro = (ctx: Ctx, s: Shiro) => {
    const img = SHIRO[s.pose];
    const w = img.width / dpr;
    const h = img.height / dpr;
    ctx.globalAlpha = s.al;
    if (s.rot) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.drawImage(img, -11 * CELL, -h + CELL, w, h);
      ctx.restore();
    } else ctx.drawImage(img, Math.round((s.x - 11 * CELL) * dpr) / dpr, Math.round((s.y - h + CELL) * dpr) / dpr, w, h);
    ctx.globalAlpha = 1;
  };
  const LPX = Math.max(13, Math.min(S * 0.052, 30));
  const bubble = (ctx: Ctx, txt: string, ax: number, ay: number, al: number, sc: number) => {
    ctx.font = `${Math.round(LPX)}px ${font}`;
    const bw = ctx.measureText(txt).width + LPX * 1.3;
    const bh = LPX * 1.9;
    const bx = Math.max(6, Math.min(W - bw - 6, ax - bw * 0.78));
    const by = Math.max(6, ay - bh - LPX * 0.7);
    ctx.save();
    ctx.globalAlpha = al;
    ctx.translate(bx + bw / 2, by + bh / 2);
    ctx.scale(sc, sc);
    const x0 = -bw / 2;
    const y0 = -bh / 2;
    const r = bh * 0.45;
    const tx = Math.max(x0 + r, Math.min(x0 + bw - r - LPX * 0.5, ax - (bx + bw / 2)));
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + bw, y0, x0 + bw, y0 + bh, r);
    ctx.arcTo(x0 + bw, y0 + bh, x0, y0 + bh, r);
    ctx.lineTo(tx + LPX * 0.5, y0 + bh);
    ctx.lineTo(tx + LPX * 0.2, y0 + bh + LPX * 0.7);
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
  };
  // できあがりの 形（はじめに 点線で うかぶ。外がわの りんかく）
  const SIL: number[] = [];
  {
    const right: number[] = [];
    right.push(cx, yOf(0));
    for (let k = 0; k < 3; k++) {
      const T = TIERS[k];
      right.push(cx + (T.wb * Bw) / 2, yOf(T.b));
      const N2 = TIERS[k + 1];
      const vl = clamp01((T.b - N2.a) / (N2.b - N2.a));
      right.push(cx + ((k < 2 ? N2.wt + (N2.wb - N2.wt) * vl : N2.wt) * Bw) / 2, yOf(T.b));
    }
    right.push(cx + (TIERS[3].wb * Bw) / 2, Yg);
    for (let i = 0; i < right.length; i += 2) SIL.push(right[i], right[i + 1]);
    for (let i = right.length - 2; i >= 0; i -= 2) SIL.push(2 * cx - right[i], right[i + 1]);
  }

  // ── 6. 音 ──
  const notes: Note[] = [];
  if (!calm) {
    notes.push({ t: FLAP_T[0] + 140, kind: "swish", v: 0.2 });
    notes.push({ t: FLAP_B[0] + 140, kind: "swish", v: 0.14 });
    for (let j = 0; j < 7; j++) notes.push({ t: PLEAT[0] + 40 + j * 72, n: SCALE[j] - 12, kind: "pluck", v: 0.12 });
    for (let k = 0; k < 3; k++) notes.push({ t: PINCH0 + k * PINCH_GAP + 200, n: [7, 4, 0][k], kind: "pop", v: 0.3 });
  }
  [-12, -5, 0].forEach((n, i) => notes.push({ t: DYE0 + 120 + i * 120, n, kind: "box", v: 0.16 }));
  for (let k = 0; k < 8; k++) {
    notes.push({ t: ORN0 + k * ORN_GAP, n: SCALE[k], kind: "box", v: 0.46 });
    notes.push({ t: ORN0 + k * ORN_GAP + 30, n: SCALE[k] + 12, kind: "bell", v: 0.1 });
  }
  for (let j = 0; j < 6; j++) notes.push({ t: LIGHTS[0] + j * 55, n: 24 + [0, 4, 7, 12, 16, 19][j], kind: "chip", v: 0.05 });
  if (!calm) notes.push({ t: STAR[0] + 60, kind: "swish", v: 0.18 });
  notes.push({ t: SHINE, n: 12, kind: "bell", v: 0.5 });
  [12, 16, 19, 24].forEach((n, i) => notes.push({ t: SHINE + 90 + i * 85, n, kind: "box", v: 0.24 }));
  if (!calm) {
    notes.push({ t: PEEK[0] + 160, n: 19, kind: "pop", v: 0.18 });
    notes.push({ t: HIDE[0] + 40, n: 12, kind: "pop", v: 0.14 });
  }
  notes.push({ t: BAA[0] + 120, n: 7, kind: "pop", v: 0.3 });
  [12, 16, 19].forEach((n, i) => notes.push({ t: SAY[0] + 20 + i * 70, n, kind: "box", v: 0.26 }));
  if (!calm) for (let j = 0; j < 4; j++) notes.push({ t: WAVE0 + j * 150, n: j % 2 ? 19 : 24, kind: "pluck", v: 0.08 });
  notes.push({ t: UNFOLD[0] + 40, kind: "swish", v: 0.28 });
  [24, 19, 16, 12].forEach((n, i) => notes.push({ t: UNFOLD[0] + 160 + i * 110, n, kind: "box", v: 0.2 }));
  notes.push({ t: FADE[0] + 40, n: 12, kind: "bell", v: 0.22 });

  // ── 7. できあがりの 絵（SCENE：夜空 ＋ ツリー ＋ 足もとの 雪 ＋ 紙の ざらつき）。ツリーが 止まっている あいだは、これを 1 まい 置くだけ ──
  const STEADY = DYE0 + 3 * DYE_GAP + DYE_LEN; // つまむ・そまるが 全部 おわる
  /** 紙の ざらつき（画面の点の 1:1 で しきつめる） */
  const grain = (x: Ctx, w: number, h: number) => {
    const p = x.createPattern(paperGrain(), "repeat");
    if (!p) return;
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 0.85;
    x.fillStyle = p;
    x.fillRect(0, 0, w, h);
    x.restore();
  };
  const SCENE = canvas(W * dpr, H * dpr);
  {
    const x = SCENE.getContext("2d");
    if (x) {
      x.drawImage(BG, 0, 0);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.lineCap = "round";
      x.lineJoin = "round";
      stateAt(STEADY + 600);
      geomAt();
      for (const k of [3, 2, 1, 0]) drawTier(x, k);
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.drawImage(MOUND, MX0, GY);
      if (!mini) grain(x, SCENE.width, SCENE.height);
    }
  }
  if (!mini) {
    const x = BG.getContext("2d");
    if (x) grain(x, BG.width, BG.height);
  }
  /** ツリーの うしろ：四角（x, y, w, h）の 中の、ツリーの りんかくの 外だけに 描く */
  const behind = (ctx: Ctx, x: number, y: number, w: number, h: number, draw: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.moveTo(SIL[0], SIL[1]);
    for (let i = 2; i < SIL.length; i += 2) ctx.lineTo(SIL[i], SIL[i + 1]);
    ctx.closePath();
    ctx.clip("evenodd");
    draw();
    ctx.restore();
  };

  // 裏の絵を、ここで本当に描き終えておく。字も 1 回 描いておく（はじめて描く字は重い）
  for (const c of [BG, MOUND, SCENE, ...SHIRO]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  if (!mini) {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      x.font = `${Math.round(LPX)}px ${font}`;
      x.fillText("ばあ！", 0, 6);
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = tc.height = 0;
  }

  return {
    end: END,
    // カードの見本：星が ひかって、しろが 手を ふる
    preview: 5900,
    notes,
    dispose() {
      for (const c of [BG, MOUND, SCENE, ...SHIRO]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      if (t >= END || t <= DASH[0]) {
        ctx.clearRect(0, 0, W, H);
        if (t < END) {
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, W, H);
        }
        return;
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      stateAt(t);
      geomAt();
      const u = st.u;
      // ツリーが 止まっている あいだ（できあがりの 絵を 置く）
      const steady = t >= STEADY && (calm || t < UNFOLD[0]);
      // 夜空が 見えるか（はじめと さいごは、紙が 画面を おおっている）
      const bgOn = calm ? st.night > 0.005 : t >= FLAP_T[0] && t < UNFOLD[1];

      // ── 夜空と 雪の 地面（紙の うしろ）──
      if (steady) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(SCENE, 0, 0);
        ctx.restore();
      } else {
        // 夜空が すきとおらずに 画面を おおうときは、消して 紙を ぬる 手間を はぶく
        if (!bgOn || st.night < 1) {
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, W, H);
        }
        if (bgOn) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = st.night;
          ctx.drawImage(BG, 0, 0);
          ctx.restore();
        }
      }
      if (bgOn) {
        ctx.fillStyle = "#fff6c8";
        for (const s of TWINKLES) {
          ctx.globalAlpha = st.night * (0.5 + 0.5 * (calm ? 0.6 : Math.sin(t / s.per + s.ph)));
          twinkle(ctx, s.x, s.y, s.r);
        }
        ctx.globalAlpha = 1;
      }
      const snowA = bgOn ? st.night * smooth(span(t, calm ? 600 : SNOW0, calm ? 1400 : SNOW0 + 700)) * (1 - smooth(span(t, UNFOLD[0], UNFOLD[0] + 300))) : 0;
      drawSnow(ctx, FAR, t, snowA * 0.6);

      // ── ツリー（みき → 下の だん → しろ・星（うしろ）→ まん中・上の だん）──
      const s = shiroAt(t);
      let sx = cx;
      let sy = SY;
      let srot = 0;
      if (!calm) {
        const e = span(t, STAR[0], STAR[1]);
        sy = lerp(SY0, SY, easeBack(e));
        srot = -(1 - easeOut(e, 3)) * TAU * 0.6;
      }
      const starOn = calm ? smooth(span(t, STAR[0], STAR[1])) : t > STAR[0] ? 1 : 0;
      const front = calm || sy < Ya - RS * 0.1;
      if (steady) {
        // ツリーは 絵の 中。うしろの しろと 星は、ツリーの りんかくの 外だけに 描く
        if (s && !s.front) behind(ctx, s.x - 14 * CELL, s.y - 24 * CELL, 28 * CELL, 27 * CELL, () => drawShiro(ctx, s));
        if (starOn > 0 && !front) behind(ctx, sx - RS * 1.2, sy - RS * 1.2, RS * 2.4, RS * 2.4, () => drawStar(ctx, sx, sy, RS, srot));
      } else if (bgOn) {
        // 上と下の 紙（うしろへ 折れる）
        drawFlap(ctx, Ya, 0, st.ft);
        drawFlap(ctx, Yg, H, st.fb);
        drawTier(ctx, 3);
        if (s && !s.front) drawShiro(ctx, s);
        drawTier(ctx, 2);
        if (starOn > 0 && !front && u <= 0) drawStar(ctx, sx, sy, RS, srot);
        drawTier(ctx, 1);
        drawTier(ctx, 0);
      }

      if (!steady) {
        // ── おり線と できあがりの 形（はじめ）──
        const da = calm ? 0 : smooth(span(t, DASH[0], DASH[1])) * (1 - smooth(span(t, FLAP_T[0] + 60, PLEAT[0] + 160)));
        if (da > 0.01 && !mini) {
          ctx.save();
          ctx.setLineDash([S * 0.016, S * 0.012]);
          ctx.lineWidth = Math.max(1, S * 0.0028);
          ctx.strokeStyle = `rgba(31,37,71,${(0.36 * da).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(0, Ya);
          ctx.lineTo(W, Ya);
          ctx.moveTo(0, Yg);
          ctx.lineTo(W, Yg);
          for (let j = 1; j < N; j++) {
            const px = st.bcx + (j / N - 0.5) * st.Wb;
            ctx.moveTo(px, Ya + 3);
            ctx.lineTo(px, Yg - 3);
          }
          ctx.stroke();
          ctx.strokeStyle = `rgba(47,143,87,${(0.72 * da).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.5, S * 0.004);
          ctx.beginPath();
          ctx.moveTo(SIL[0], SIL[1]);
          for (let i = 2; i < SIL.length; i += 2) ctx.lineTo(SIL[i], SIL[i + 1]);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }
        // ── みきの 足もとの 雪（ツリーの 前）──
        const ma = (calm ? st.night : smooth(span(t, PINCH0 + 3 * PINCH_GAP + 200, PINCH0 + 3 * PINCH_GAP + PINCH_LEN))) * (1 - smooth(span(t, UNFOLD[0], UNFOLD[0] + 250)));
        if (bgOn && ma > 0.005) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = ma;
          ctx.drawImage(MOUND, MX0, GY);
          ctx.restore();
        }
      }

      // ── あかり（ゆるい ひもの 上。またたく）──
      const la = (calm ? smooth(span(t, LIGHTS[0], LIGHTS[1] + 200)) : t > LIGHTS[0] - 160 ? 1 : 0) * (1 - smooth(span(t, UNFOLD[0], UNFOLD[0] + 260)));
      const flash = calm || t < SHINE ? 0 : Math.exp(-(t - SHINE) / 260);
      if (la > 0.01) {
        const ga = calm ? la : la * smooth(span(t, LIGHTS[0] - 160, LIGHTS[0] + 120));
        ctx.strokeStyle = `rgba(255,236,190,${(0.45 * ga).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, TH * 0.0028);
        ctx.beginPath();
        for (const p of GARLAND) {
          ctx.moveTo(p[0], p[1]);
          for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
        }
        ctx.stroke();
        for (const l of LIGHT) {
          const on = (calm ? 1 : smooth(span(t, l.t0, l.t0 + 90))) * la;
          if (on <= 0.01) continue;
          const tw = calm ? 0.8 : 0.55 + 0.45 * Math.sin(t / l.per + l.ph);
          ctx.globalAlpha = on * (0.16 + 0.14 * tw + 0.18 * flash);
          ctx.fillStyle = "#ffe7a0";
          ctx.beginPath();
          ctx.arc(l.x, l.y, RL * (3 + flash * 1.2), 0, TAU);
          ctx.fill();
          ctx.globalAlpha = on;
          ctx.fillStyle = "#fffbe6";
          ctx.beginPath();
          ctx.arc(l.x, l.y, RL * (0.85 + 0.3 * tw), 0, TAU);
          ctx.fill();
          if (tw > 0.94 && !mini) twinkle(ctx, l.x, l.y, RL * 3.2 * (tw - 0.94) * 16);
        }
        ctx.globalAlpha = 1;
      }

      // ── かざり（ぽんと ついて、ゆれる。さいごは 紙の 上の 点に）──
      for (let k = 0; k < 8; k++) {
        const t0 = ORN0 + k * ORN_GAP;
        if (t < t0) break;
        const [ti, ou, ov] = ORN[k];
        const g = G[ti];
        const jf = (ou + 0.5) * N;
        const j0 = Math.min(N - 1, Math.floor(jf));
        const fr = jf - j0;
        const tx = lerp(g.xt[j0], g.xt[j0 + 1], fr);
        const hx = lerp(tx, lerp(g.xb[j0], g.xb[j0 + 1], fr), ov);
        const hy = lerp(g.yt, lerp(g.yb[j0], g.yb[j0 + 1], fr), ov);
        const flat = calm ? 0 : u;
        const sc = calm ? 1 : easeBack(span(t, t0, t0 + 280));
        const al = calm ? smooth(span(t, t0, t0 + 300)) * (1 - smooth(span(t, UNFOLD[0], UNFOLD[1]))) : 1;
        let ang = 0;
        if (!calm) {
          ang = 0.55 * Math.exp(-(t - t0) / 520) * Math.sin((t - t0) / 95) + 0.06 * Math.sin(t / 820 + k * 1.7);
          if (t > SHINE) ang += 0.3 * Math.exp(-(t - SHINE) / 420) * Math.sin((t - SHINE) / 90 + k);
        }
        const r = RO * sc * (1 - 0.45 * flat);
        const L = (LS + RO) * (1 - flat);
        const ox = hx + Math.sin(ang) * L;
        const oy = hy + Math.cos(ang) * L;
        ctx.globalAlpha = al;
        if (flat < 0.98) {
          ctx.strokeStyle = `rgba(255,240,200,${(0.85 * (1 - flat)).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, TH * 0.0024);
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(ox - Math.sin(ang) * r, oy - Math.cos(ang) * r);
          ctx.stroke();
          // 金の ふた
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(-ang);
          ctx.fillStyle = "#e8b84a";
          ctx.fillRect(-r * 0.3, -r * 1.12, r * 0.6, r * 0.34);
          ctx.restore();
        }
        ctx.fillStyle = DARK[k];
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = dyes[k];
        ctx.beginPath();
        ctx.arc(ox - r * 0.13, oy - r * 0.13, r * 0.83, 0, TAU);
        ctx.fill();
        // ふちを 明るく（緑の ツリーの 上の 緑でも 見えるように）
        ctx.strokeStyle = "rgba(255,250,232,0.55)";
        ctx.lineWidth = Math.max(1, r * 0.1);
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, TAU);
        ctx.stroke();
        if (flat < 0.98) {
          ctx.globalAlpha = al * 0.8 * (1 - flat);
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(ox - r * 0.36, oy - r * 0.38, r * 0.22, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        // ついた ときの 輪と きらきら
        const e = span(t, t0, t0 + 440);
        if (!calm && e > 0 && e < 1 && !mini) {
          ctx.strokeStyle = dyes[k];
          ctx.globalAlpha = 1 - e;
          ctx.lineWidth = Math.max(1, RO * 0.16 * (1 - e));
          ctx.beginPath();
          ctx.arc(ox, oy, RO * (1.2 + 1.9 * easeOut(e, 2)), 0, TAU);
          ctx.stroke();
          ctx.fillStyle = dyes[k];
          for (let j = 0; j < 4; j++) {
            const a = (j * TAU) / 4 + k;
            const rr = RO * (1.5 + 1.8 * easeOut(e, 2));
            twinkle(ctx, ox + Math.cos(a) * rr, oy + Math.sin(a) * rr, RO * 0.42 * Math.sin(Math.PI * e));
          }
          ctx.globalAlpha = 1;
        }
      }

      // ── 星（てっぺん。ぴかっと ひかる）──
      if (starOn > 0 && (front || u > 0)) {
        const shine = calm ? starOn : smooth(span(t, SHINE - 60, SHINE + 300)) * (1 - u);
        sx = lerp(sx, st.bcx, calm ? 0 : u);
        if (shine > 0.01) {
          // 光の わ
          for (let j = 3; j >= 1; j--) {
            ctx.globalAlpha = shine * [0, 0.17, 0.1, 0.055][j];
            ctx.fillStyle = "#ffe9a8";
            ctx.beginPath();
            ctx.arc(sx, sy, RS * [0, 1.3, 1.85, 2.55][j] * (1 + (calm ? 0 : 0.05 * Math.sin(t / 260 + j))), 0, TAU);
            ctx.fill();
          }
          // 光の すじ（ゆっくり 回る）
          ctx.globalAlpha = shine * 0.5;
          ctx.fillStyle = "#fff4c4";
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k * TAU) / 8 + (calm ? 0 : t * 0.00032);
            const L = RS * (k % 2 ? 1.7 : 2.6) * (1 + (calm ? 0 : 0.12 * Math.sin(t / 300 + k)));
            const wd = RS * 0.1;
            ctx.moveTo(sx + Math.cos(a + Math.PI / 2) * wd, sy + Math.sin(a + Math.PI / 2) * wd);
            ctx.lineTo(sx + Math.cos(a) * L, sy + Math.sin(a) * L);
            ctx.lineTo(sx - Math.cos(a + Math.PI / 2) * wd, sy - Math.sin(a + Math.PI / 2) * wd);
            ctx.closePath();
          }
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.globalAlpha = calm ? starOn * (1 - smooth(span(t, UNFOLD[0], UNFOLD[1]))) : 1 - 0.45 * u;
        drawStar(ctx, sx, sy, RS * (1 - 0.3 * u), srot);
        ctx.globalAlpha = 1;
        // ぴかっ（8 色の 光の つぶが とびちる）
        const e = span(t, SHINE, SHINE + 760);
        if (!calm && e > 0 && e < 1) {
          ctx.strokeStyle = "#fff6d0";
          ctx.globalAlpha = 1 - e;
          ctx.lineWidth = Math.max(1.5, RS * 0.12 * (1 - e));
          ctx.beginPath();
          ctx.arc(sx, sy, RS * (1.1 + 3.2 * easeOut(e, 2)), 0, TAU);
          ctx.stroke();
          for (let k = 0; k < 8; k++) {
            const a = -Math.PI / 2 + ((k - 3.5) * Math.PI) / 7.5;
            const rr = RS * (1.3 + 3.4 * easeOut(e, 2.2));
            ctx.fillStyle = dyes[k];
            twinkle(ctx, sx + Math.cos(a) * rr, sy + Math.sin(a) * rr + e * e * RS, RS * 0.36 * Math.sin(Math.PI * Math.min(1, e * 1.3)));
          }
          ctx.globalAlpha = 1;
        }
      }

      // ── しろ（前）と ふきだし ──
      if (s && s.front) drawShiro(ctx, s);
      if (!mini && t > SAY[0] && t < SAY[1] && s) {
        const a = span(t, SAY[0], SAY[0] + 180);
        const al = smooth(a * 1.5) * (1 - smooth(span(t, SAY[1] - 220, SAY[1])));
        bubble(ctx, "ばあ！", s.x, s.y - 21 * CELL, al * s.al, calm ? 1 : lerp(0.6, 1, easeBack(a)));
      }
      drawSnow(ctx, NEAR, t, snowA * 0.9);

      // ── ひらいた 紙の おり目の あと ──
      if (u > 0.01) {
        ctx.strokeStyle = `rgba(31,37,71,${(0.12 * u).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let j = 1; j < N; j++) {
          const px = st.bcx + (j / N - 0.5) * st.Wb;
          ctx.moveTo(px, Ya);
          ctx.lineTo(px, Yg);
        }
        ctx.moveTo(0, Ya);
        ctx.lineTo(W, Ya);
        ctx.moveTo(0, Yg);
        ctx.lineTo(W, Yg);
        ctx.stroke();
      }


      // 動きを へらす：紙の色を かさねて、白紙に もどす
      if (calm) {
        const w = smooth(span(t, UNFOLD[0], UNFOLD[1]));
        if (w > 0) {
          ctx.globalAlpha = w;
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = 1;
        }
      }
      // さいごは うすく（紙が残らないように）
      const fade = smooth(span(t, FADE[0], FADE[1]));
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
