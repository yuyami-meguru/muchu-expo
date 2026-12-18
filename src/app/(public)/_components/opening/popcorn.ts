/*
 * おまけの演出「ポップコーン」：画面いっぱいの 白紙が、くしゃっ・くしゃっ・くしゃっと 上へ ちぢんで、小さな 白い つぶに ちぎれて、
 * ざーっと 紙の なべへ ふりそそぐ。そこへ しろが ふたに のって おちてきて「カポッ！」。
 * 火が つくと、カタ… カタカタ… ガタガタガタ！ …しーん（なべは すまし顔。ふたの 上の しろは きょろきょろ）。
 * 「ポン！」赤（ド）、「ポン！」オレンジ（レ）… だんだん はやく、8 色の ポップコーンが じゅんばんに とび出して、台に ならぶ
 * （かべの 白い はたも 1 つずつ その 色に そまる。しろは ポンの たびに、ふたの 上で ぴょん）。
 * なべが ぷくーっと ふくらんで…「ボンッ！」ふたも しろも とんでいって、ポップコーンが 画面いっぱいに つもる。
 * …しーん。まん中から「ぱくっ」。うまっていた しろが、食べながら 出てくる。なかまの しろたちも ぱくぱくと ぜんぶ 食べて、きれいな 白紙に。
 * さいごに のこった 1 つぶが「ポン！」と にじ色に はじけて、しろの 口へ ぱくっ。「ごちそうさま！」
 * v0.53.0（2026-12-18 ユーザー「23 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。100・290・480：くしゃっ（しわが ふえて、下の はしが 上がる。下から 台所と 紙の なべが 見える）
 * - 620〜1090：下の はしから じゅんに ちぎれて、つぶに なって なべへ。1500：ふたと しろが「カポッ！」
 * - 1690：火。1860・2060・2310：カタ・カタカタ・ガタガタガタ（だんだん 大きく）。2560〜2860：しーん「・・・」
 * - 2860・3170・3450・3700・3920・4110・4270・4400：ポン！（赤＝ド … ピンク＝高いド。間は 30 ミリ秒ずつ みじかく）
 * - 4520〜4900：なべが ふくらむ「！？」。4900：ボンッ！ 〜5790：画面いっぱいに つもる。しろも おちてきて、うまる
 * - 5890：もぐ。5970・6080・6190：ぱくっ（まん中に あなが あいて、しろ）。6260〜7110：なかまの しろたちが ぱくぱく
 * - 7150：のこりの 1 つぶが ポン！ 7350：ぱくっ。「ごちそうさま！」 7720〜8120：白紙が うすく 消えて、下のページが見える。8160 で終わり
 *
 * 作り：
 * - 白紙は 三角の 面の あつまり。しわは 面ごとの 明るさ（だんだん）で、色ごとに まとめて ぬる（いちばん 多い 明るさは、紙の 形を 1 回 ぬる だけ）。
 *   ちぎれた 面は、そのまま 小さな 白い つぶの 絵に なって、重さで おちながら なべの 口へ よっていく
 * - 台所・ポップコーン（8 色 × 形 × 大きさ）・しろ・画面いっぱいの ポップコーンは、はじめに 1 回だけ 描いておく
 * - つもる ところ：ます目の 場所が きまっていて、つもり おわった 段から 下は「画面いっぱいの 絵」を 四角で 置くだけ。うごいている 分だけ 1 つずつ
 * - 食べた あとは、四角と 丸を つないだ 形を 紙の 色で ぬる（歯がたの ぎざぎざ）
 * - 同じ 時刻なら 同じ 絵（うごきは ぜんぶ 式で きまる）。動きを へらす 設定の ときは、とんだり ゆれたり しないで、じわっと 入れかわる
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeOut, hash, lerp, paperGrain, rng, SCALE, smooth, span } from "./util";

const END = 8160;
const CR = [100, 290, 480] as const; // くしゃっ
const CR_LEN = 150;
const RAIN: [number, number] = [620, 1090]; // つぶに なって ちぎれる
const LAND = 1500; // ふたと しろが のる
const FIRE = 1690;
/** カタカタ：はじめ・おわり・強さ */
const RATTLE: [number, number, number][] = [
  [1860, 1975, 0.4],
  [2060, 2235, 0.62],
  [2310, 2560, 1],
];
const SHH = 2560; // しーん
const POP = [2860, 3170, 3450, 3700, 3920, 4110, 4270, 4400] as const;
const FLY = 400; // 台に おちるまで
const SWELL = 4520;
const BOOM = 4900;
const FILL0 = BOOM + 250; // いちばん 下の 段が つもりはじめる
const FILLEN = 560;
const FULL = 5790; // 画面いっぱい
const MOGU = 5890;
const BITE = [5970, 6080, 6190] as const;
const PARADE = 6260;
const SINK0 = 5170; // しろが 上から おちてくる
const SINK1 = 5450; // つもった 上に ぽふっ
const SINK2 = 5700;
const PLEN = 680;
const PGAP = 55;
const CLEAN = 7110; // ぜんぶ 食べた
const KPOP = 7150; // さいごの 1 つぶ
const GULP = 7350;
const FADE: [number, number] = [7720, 8120];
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

/* しろのドット絵（tree.ts などと同じ形。c・C はバンダナ、P はほっぺ、m は 口の中、t は した） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const YAY = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** おなか いっぱい */
const BELLY = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwkwwwkwwk..", "....kwwkwkwkwkwk..", "....kwPwwwwwwwPk..", "...kwwwwwkwkwwwwk.", "..kwwwwwwwkwwwwwwk", "..kwwwwwwwwwwwwwwk", "..kwwwwwwwwwwwwwwk", "..kllllllllllllllk", "...kkkkkkkkkkkkkk.", ".....kk....kk....."];
/** あーん（右へ 大きな 口） */
const OPEN = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwkwwwkwwk..", ".k..kwwkwkwkwkwk..", "....kwwwwwwwwwwk..", "....kwwwPwwkkkkkk.", "....kwwwwwkmmmmmk.", "....kwwwwkmmmmmk..", "....kwwwwkmmmmk...", "....kwwwwkmttttk..", "....kwwwwwkkkkkkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
/** もぐっ（ほっぺが ふくらむ） */
const SHUT = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwkwwwkwwk..", "....kwwkwkwkwkwkk.", "....kwwwwwwwwwwwwk", "....kwPPwwwwwwPPwk", "....kwPPwwkkwwPPwk", "....kwwwwwwwwwwwwk", "....kwwwwwwwwwwwk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const RUN_A = ["......k....k......", ".....k......k.....", "....kk......kk...."];
const RUN_B = [".......kk.k.......", "........kk........", ".......kkkk......."];
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS], // 0 立つ
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS], // 1 立つ（バンダナが ひらっ）
  [...HEAD, ...YAY, ...LEGS], // 2 ばんざい
  [...HEAD, ...JUMP], // 3 とぶ
  [...HEAD, ...BELLY], // 4 おなか いっぱい
  [...HEAD, ...OPEN, ...LEGS], // 5 あーん
  [...HEAD, ...SHUT, ...LEGS], // 6 もぐっ
];
const mirror = (rows: Rows) => {
  const n = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(n, ".").split("").reverse().join(""));
};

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
/** ばね：ぶつかった あとの ゆれ（はじめは ＋ に 大きく、だんだん 小さく） */
const spring = (tau: number, len = 1) => (tau <= 0 || tau > 700 * len ? 0 : Math.exp(-tau / (90 * len)) * Math.sin(tau / (26 * len)));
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

/** ポップコーンの 形（半径 1 の 中）：ふくらみ 8 つ [x, y, r]・くるんと した 線 [x, y, r, はじめ, おわり]・こげ茶の 皮 [x, y, かたむき] */
const SHAPES: { l: [number, number, number][]; c: [number, number, number, number, number][]; h: [number, number, number] }[] = [
  {
    l: [
      [0.02, 0.06, 0.5],
      [-0.42, -0.34, 0.46],
      [0.1, -0.62, 0.3],
      [0.46, -0.36, 0.4],
      [0.66, 0.1, 0.26],
      [0.3, 0.34, 0.38],
      [-0.1, 0.6, 0.3],
      [-0.52, 0.26, 0.32],
    ],
    c: [
      [-0.2, -0.02, 0.34, 2.7, 5],
      [0.3, 0.06, 0.3, 3.5, 5.6],
      [-0.24, 0.36, 0.22, 3.2, 5.3],
    ],
    h: [0.2, 0.5, -0.5],
  },
  {
    l: [
      [0, 0.02, 0.5],
      [-0.6, -0.08, 0.32],
      [-0.28, -0.52, 0.36],
      [0.3, -0.4, 0.5],
      [0.64, 0.16, 0.3],
      [0.36, 0.54, 0.3],
      [-0.14, 0.5, 0.42],
      [-0.56, 0.34, 0.26],
    ],
    c: [
      [0.14, -0.02, 0.36, 2.9, 5.2],
      [-0.3, 0.02, 0.26, 2.6, 4.8],
      [0.2, 0.36, 0.22, 3.4, 5.6],
    ],
    h: [-0.44, 0.46, 0.7],
  },
  {
    l: [
      [0, 0, 0.5],
      [-0.5, 0.02, 0.42],
      [-0.36, -0.52, 0.3],
      [0.06, -0.5, 0.42],
      [0.54, -0.24, 0.36],
      [0.52, 0.26, 0.34],
      [0.14, 0.58, 0.32],
      [-0.34, 0.52, 0.32],
    ],
    c: [
      [-0.14, -0.04, 0.32, 3, 5.3],
      [0.3, 0.04, 0.26, 3.3, 5.4],
      [-0.04, 0.36, 0.24, 2.9, 5.1],
    ],
    h: [0.42, 0.5, -0.7],
  },
];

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
    void document.fonts?.load?.(`20px ${font}`, "ポンカタガタボッ！？・カポッもぐぱくっごちそうさま").catch(() => {});
  } catch {
    /* 読めなくても ふつうの字で出る */
  }
  const R0 = rng((env.seed + 53) * 6007 + 911);
  /** この 演出の 1（390px の スマホで 1px） */
  const U = mini ? S / 312 : tall ? Math.min(W / 390, H / 680) : Math.min(H / 560, W / 760);
  const LW = Math.max(1, 2.4 * U); // りんかくの 太さ
  const PX = W / 2; // なべの まん中
  const TY = H * (mini ? 0.79 : tall ? 0.665 : 0.695); // こんろの 足もと
  const PB = TY - 35 * U; // なべの 底
  const RIM = PB - 92 * U; // なべの ふち
  const ROWY = mini ? H * 0.97 : tall ? Math.min(TY + 116 * U, H * 0.87) : Math.min(TY + 102 * U, H * 0.94); // ならぶ ポップコーンの 足もと
  const CB = TY - 24 * U; // 台の おく
  const CF = ROWY + 14 * U; // 台の 手前
  const RP = 34 * U; // つもる ポップコーンの 半径
  const RM = 23.5 * U; // ならぶ ポップコーンの 半径
  const RS = 15 * U; // とんでいる とちゅう（小さい）
  const PA = 75 * U; // なべの 口の 半分
  const PBW = 63 * U; // 底の 半分
  const PH = 92 * U;
  const LIDH = 25 * U; // ふたの 高さ（しろの 足もと）
  const ALL: HTMLCanvasElement[] = [];
  const dev = (v: number) => Math.round(v * dpr);

  // ── 2. ポップコーン（8 色 × 形 × 3 つの 大きさ）──
  const CREAM: RGB = [255, 250, 236];
  /** dye(i)：i こ目の ふくらみの 色（many：ふくらみごとに ちがう 色） */
  const bakePop = (r: number, v: number, dye: (i: number) => RGB, many = false) => {
    const rot = [0, 0.5, -0.6, 2.4, -2.2, 1.5][v % 6];
    const rc = Math.cos(rot);
    const rs = Math.sin(rot);
    const pad = Math.ceil(r * 1.08 + 1.5);
    const c = canvas(pad * 2 * dpr, pad * 2 * dpr);
    const x = c.getContext("2d");
    if (!x) return c;
    x.setTransform(dpr, 0, 0, dpr, c.width / 2, c.height / 2);
    x.lineCap = "round";
    const s = SHAPES[v % 3];
    /** ふくらみを ぜんぶ（k：大きさの 倍率・add：足す 太さ・dx, dy：ずらし） */
    const puffs = (k: number, add: number, dx: number, dy: number, f: (d: RGB) => RGB) => {
      const g = new Path2D();
      s.l.forEach(([ax, ay, lr], i) => {
        const lx = ax * rc - ay * rs;
        const ly = ax * rs + ay * rc;
        const p = many ? new Path2D() : g;
        const q = lr * r * k + add;
        p.moveTo((lx + dx) * r + q, (ly + dy) * r);
        p.arc((lx + dx) * r, (ly + dy) * r, q, 0, TAU);
        if (many) {
          x.fillStyle = css(f(dye(i)));
          x.fill(p);
        }
      });
      if (many) return;
      x.fillStyle = css(f(dye(0)));
      x.fill(g);
    };
    puffs(1, Math.max(0.7, r * 0.075), 0, 0, (d) => mixRGB(d, INK3, 0.55));
    puffs(1, 0, 0, 0, (d) => mixRGB(d, INK3, 0.16));
    puffs(0.9, 0, -0.03, -0.05, (d) => mixRGB(d, WHITE, 0.04));
    puffs(0.64, 0, -0.07, -0.12, (d) => mixRGB(d, CREAM, 0.28));
    puffs(0.34, 0, -0.1, -0.17, (d) => mixRGB(d, CREAM, 0.56));
    if (r > 6) {
      // くるんと した 線
      x.lineWidth = r * 0.06;
      s.c.forEach(([cx, cy, cr, a, b], i) => {
        x.strokeStyle = css(mixRGB(dye(i + 3), INK3, 0.36));
        x.beginPath();
        x.arc((cx * rc - cy * rs) * r, (cx * rs + cy * rc) * r, cr * r, a, b);
        x.stroke();
      });
      // はじけた つぶの 皮
      x.translate((s.h[0] * rc - s.h[1] * rs) * r, (s.h[0] * rs + s.h[1] * rc) * r);
      x.rotate(s.h[2] + rot);
      x.fillStyle = "#8f5426";
      x.beginPath();
      x.ellipse(0, 0, r * 0.16, r * 0.085, 0, 0, TAU);
      x.fill();
      x.fillStyle = "#f0bd5c";
      x.beginPath();
      x.ellipse(-r * 0.02, -r * 0.02, r * 0.1, r * 0.04, 0, 0, TAU);
      x.fill();
    }
    return c;
  };
  const popSet = (r: number, n: number) => Array.from({ length: 8 }, (_, k) => Array.from({ length: n }, (_v, v) => bakePop(r, v, () => DYE[k])));
  const NV6 = mini ? 3 : 6;
  const POPF = popSet(RP, NV6);
  const POPM = popSet(RM, 3);
  const POPS = popSet(RS, 3);
  const RAINBOW = bakePop(RM, 0, (i) => DYE[(i * 5 + 2) % 8], true);
  for (const set of [POPF, POPM, POPS]) for (const a of set) ALL.push(...a);
  ALL.push(RAINBOW);

  // ── 3. しろ（ふつう・左右 ぎゃく）と、大きな なかま ──
  const CELL = Math.max(1, Math.round(U * 3.5 * dpr)); // 1 マス（画面の 点）
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6", m: "#8c2f4a", t: "#f08fa4" };
  const SHIRO = POSES.map((r) => bake(r, CELL, PAL, "#ffffff"));
  const SHIRO_L = [0, 1].map((i) => bake(mirror(POSES[i]), CELL, PAL, "#ffffff"));
  const NB = mini ? 2 : tall ? (H / W > 1.95 ? 4 : 3) : 3; // なかまの 列
  const BH = H / NB;
  const BCELL = Math.max(1, Math.round((BH * 1.12 * dpr) / 22));
  const BIG = [
    [bake([...HEAD, ...OPEN, ...RUN_A], BCELL, PAL, "#ffffff"), bake([...HEAD, ...SHUT, ...RUN_B], BCELL, PAL, "#ffffff")],
    [bake(mirror([...HEAD, ...OPEN, ...RUN_A]), BCELL, PAL, "#ffffff"), bake(mirror([...HEAD, ...SHUT, ...RUN_B]), BCELL, PAL, "#ffffff")],
  ];
  /** まん中で 食べる しろ（大きめ） */
  const CELL2 = Math.max(1, Math.round(U * 5 * dpr));
  const NEAR = POSES.map((r) => bake(r, CELL2, PAL, "#ffffff"));
  ALL.push(...SHIRO, ...SHIRO_L, ...NEAR, ...BIG[0], ...BIG[1]);
  const SH = (19 * CELL) / dpr; // しろの 高さ
  const SH2 = (19 * CELL2) / dpr;
  /** 足もと (x, y) に しろ。まわす・つぶす ときだけ 変形する */
  const drawShiro = (ctx: Ctx, img: HTMLCanvasElement, x: number, y: number, rot = 0, sx = 1, sy = 1) => {
    const ox = img.width / 2;
    const oy = img.height - img.width / 20;
    ctx.save();
    if (rot === 0 && sx === 1 && sy === 1) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(img, Math.round(x * dpr - ox), Math.round(y * dpr - oy));
    } else {
      ctx.translate(x, y);
      if (rot !== 0) {
        ctx.translate(0, -SH * 0.45);
        ctx.rotate(rot);
        ctx.translate(0, SH * 0.45);
      }
      ctx.scale(sx / dpr, sy / dpr);
      ctx.drawImage(img, -ox, -oy);
    }
    ctx.restore();
  };

  // ── 4. 台所（はじめに 1 回だけ）──
  const BG = canvas(W * dpr, H * dpr);
  ALL.push(BG);
  {
    const x = BG.getContext("2d", { alpha: false });
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.lineJoin = "round";
      x.lineCap = "round";
      // かべの タイル
      const g = x.createLinearGradient(0, 0, 0, CB);
      g.addColorStop(0, "#cfe6ef");
      g.addColorStop(1, "#eaf6f4");
      x.fillStyle = g;
      x.fillRect(0, 0, W, CB + 2);
      const TI = 46 * U;
      const x0 = W / 2 - Math.ceil(W / 2 / TI) * TI;
      const n = Math.ceil((W - x0) / TI);
      const rows = Math.ceil(CB / TI);
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < n; i++) {
          const h = hash(i + 31, j + 7);
          if (h > 0.72) {
            x.fillStyle = h > 0.87 ? "rgba(255,255,255,0.4)" : "rgba(150,195,212,0.16)";
            x.fillRect(x0 + i * TI, CB - (j + 1) * TI, TI, TI);
          }
        }
      x.strokeStyle = "rgba(255,255,255,0.85)";
      x.lineWidth = Math.max(1, 2 * U);
      x.beginPath();
      for (let i = 0; i <= n; i++) {
        x.moveTo(x0 + i * TI, 0);
        x.lineTo(x0 + i * TI, CB);
      }
      for (let j = 1; j <= rows; j++) {
        x.moveTo(0, CB - j * TI);
        x.lineTo(W, CB - j * TI);
      }
      x.stroke();
      if (!mini) {
        const D1 = "#b3d0dc";
        const D2 = "#c6dee6";
        // かべに かけた 道具（左）
        const rx0 = tall ? W * 0.05 : W * 0.1;
        const rx1 = tall ? W * 0.4 : W * 0.31;
        const ry = H * (tall ? 0.275 : 0.24);
        x.strokeStyle = D1;
        x.lineWidth = 5 * U;
        x.beginPath();
        x.moveTo(rx0, ry);
        x.lineTo(rx1, ry);
        x.stroke();
        const hang = (px: number, draw: () => void) => {
          x.save();
          x.translate(px, ry);
          x.strokeStyle = D1;
          x.fillStyle = D1;
          x.lineWidth = 3 * U;
          x.beginPath();
          x.arc(0, 6 * U, 5 * U, Math.PI, TAU);
          x.stroke();
          draw();
          x.restore();
        };
        const w3 = (rx1 - rx0) / 3;
        hang(rx0 + w3 * 0.5, () => {
          // おたま
          x.lineWidth = 5 * U;
          x.beginPath();
          x.moveTo(0, 12 * U);
          x.lineTo(0, 62 * U);
          x.stroke();
          x.beginPath();
          x.arc(0, 70 * U, 15 * U, 0, Math.PI);
          x.closePath();
          x.fill();
        });
        hang(rx0 + w3 * 1.5, () => {
          // フライがえし
          x.lineWidth = 5 * U;
          x.beginPath();
          x.moveTo(0, 12 * U);
          x.lineTo(0, 50 * U);
          x.stroke();
          x.beginPath();
          x.moveTo(-11 * U, 50 * U);
          x.lineTo(11 * U, 50 * U);
          x.lineTo(14 * U, 82 * U);
          x.lineTo(-14 * U, 82 * U);
          x.closePath();
          x.fill();
          x.strokeStyle = "#dcebf0";
          x.lineWidth = 3 * U;
          x.beginPath();
          for (const q of [-5, 0, 5]) {
            x.moveTo(q * U, 57 * U);
            x.lineTo(q * 1.15 * U, 76 * U);
          }
          x.stroke();
        });
        hang(rx0 + w3 * 2.5, () => {
          // あわだてき
          x.lineWidth = 6 * U;
          x.beginPath();
          x.moveTo(0, 12 * U);
          x.lineTo(0, 40 * U);
          x.stroke();
          x.lineWidth = 2.2 * U;
          for (const q of [14, 8, 2.5]) {
            x.beginPath();
            x.moveTo(0, 40 * U);
            x.bezierCurveTo(q * 1.5 * U, 58 * U, q * 1.2 * U, 86 * U, 0, 86 * U);
            x.bezierCurveTo(-q * 1.2 * U, 86 * U, -q * 1.5 * U, 58 * U, 0, 40 * U);
            x.stroke();
          }
        });
        // たな（右）：びんと はち
        const sx0 = tall ? W * 0.62 : W * 0.7;
        const sx1 = tall ? W * 0.96 : W * 0.9;
        const sy = H * (tall ? 0.37 : 0.4);
        x.fillStyle = D1;
        x.fillRect(sx0, sy, sx1 - sx0, 7 * U);
        x.fillRect(sx0 + 10 * U, sy + 7 * U, 5 * U, 11 * U);
        x.fillRect(sx1 - 15 * U, sy + 7 * U, 5 * U, 11 * U);
        const sw = sx1 - sx0;
        const jar = (cx: number, w: number, h: number) => {
          x.fillStyle = D2;
          x.beginPath();
          x.roundRect(cx - w / 2, sy - h, w, h, 5 * U);
          x.fill();
          x.fillStyle = D1;
          x.fillRect(cx - w * 0.4, sy - h - 7 * U, w * 0.8, 8 * U);
          x.fillStyle = "#e3f0f3";
          x.fillRect(cx - w * 0.28, sy - h * 0.62, w * 0.56, h * 0.3);
        };
        jar(sx0 + sw * 0.18, 28 * U, 40 * U);
        jar(sx0 + sw * 0.45, 24 * U, 29 * U);
        // はちうえ
        const fx = sx0 + sw * 0.78;
        x.fillStyle = D1;
        x.beginPath();
        x.moveTo(fx - 14 * U, sy - 20 * U);
        x.lineTo(fx + 14 * U, sy - 20 * U);
        x.lineTo(fx + 10 * U, sy);
        x.lineTo(fx - 10 * U, sy);
        x.closePath();
        x.fill();
        x.fillStyle = D2;
        for (const [a, l] of [
          [-0.75, 25],
          [0, 32],
          [0.75, 25],
        ] as const) {
          x.save();
          x.translate(fx, sy - 19 * U);
          x.rotate(a);
          x.beginPath();
          x.ellipse(0, -l * 0.6 * U, 6.5 * U, l * 0.55 * U, 0, 0, TAU);
          x.fill();
          x.restore();
        }
      }
      // 台（木の 板）
      x.fillStyle = "#ffe7c6";
      x.fillRect(0, CB, W, H - CB);
      x.fillStyle = "#fff3dd";
      x.fillRect(0, CB, W, 5 * U);
      x.strokeStyle = "#f5d4a6";
      x.lineWidth = Math.max(1, 1.6 * U);
      x.beginPath();
      const pl = (CF - CB) / (mini ? 2 : 4);
      for (let i = 1; CB + pl * i < CF - 2; i++) {
        const y = CB + pl * i;
        x.moveTo(0, y);
        x.lineTo(W, y);
        for (let q = 0; q < 3; q++) {
          const px = W * ((q + hash(q, i + 3)) / 3);
          x.moveTo(px, y - pl);
          x.lineTo(px, y);
        }
      }
      x.stroke();
      // 手前に たれた ぬの（チェック）と レース
      if (CF < H) {
        x.fillStyle = "#fff6ea";
        x.fillRect(0, CF, W, H - CF);
        const q = 24 * U;
        x.fillStyle = "rgba(247,176,120,0.28)";
        for (let px = W / 2 - Math.ceil(W / 2 / q / 2) * 2 * q - q / 2; px < W; px += q * 2) x.fillRect(px, CF, q, H - CF);
        for (let py = CF + q * 0.9; py < H; py += q * 2) x.fillRect(0, py, W, q);
        x.fillStyle = "rgba(150,90,50,0.10)";
        x.fillRect(0, CF, W, 16 * U);
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.rect(0, CF - 2 * U, W, 6 * U);
        const lr = 11 * U;
        for (let px = W / 2 - Math.ceil(W / 2 / lr / 2) * 2 * lr; px < W + lr; px += lr * 2) {
          x.moveTo(px + lr, CF + 3 * U);
          x.arc(px, CF + 3 * U, lr, 0, TAU);
        }
        x.fill();
        x.strokeStyle = "#f0cfa4";
        x.lineWidth = Math.max(1, 1.4 * U);
        x.beginPath();
        for (let px = W / 2 - Math.ceil(W / 2 / lr / 2) * 2 * lr; px < W + lr; px += lr * 2) {
          x.moveTo(px + lr, CF + 3 * U);
          x.arc(px, CF + 3 * U, lr, 0, Math.PI);
        }
        x.stroke();
      }
      // こんろ（かげ → 本体 → つまみ → ごとく）
      x.fillStyle = "rgba(150,100,50,0.20)";
      x.beginPath();
      x.ellipse(PX, TY + 1 * U, 112 * U, 10 * U, 0, 0, TAU);
      x.fill();
      x.lineWidth = LW;
      x.strokeStyle = INK;
      for (const s of [-1, 1]) {
        x.fillStyle = "#7485ab";
        x.beginPath();
        x.roundRect(PX + s * 78 * U - 9 * U, TY - 7 * U, 18 * U, 8 * U, 3 * U);
        x.fill();
        x.stroke();
      }
      x.fillStyle = "#a9b9d8";
      x.beginPath();
      x.roundRect(PX - 97 * U, TY - 22 * U, 194 * U, 18 * U, 7 * U);
      x.fill();
      x.fillStyle = "#c9d5ea";
      x.fillRect(PX - 92 * U, TY - 20.5 * U, 184 * U, 5 * U);
      x.beginPath();
      x.roundRect(PX - 97 * U, TY - 22 * U, 194 * U, 18 * U, 7 * U);
      x.stroke();
      x.fillStyle = "#5c6c94";
      for (const s of [-1, 1]) {
        x.beginPath();
        x.roundRect(PX + s * 50 * U - 5 * U, TY - 37 * U, 10 * U, 16 * U, 2 * U);
        x.fill();
        x.stroke();
      }
      // 紙の ざらつき
      const pat = x.createPattern(paperGrain(), "repeat");
      if (pat) {
        x.globalAlpha = 0.45;
        x.fillStyle = pat;
        x.fillRect(0, 0, W, H);
        x.globalAlpha = 1;
      }
    }
  }

  // ── 5. 白紙（三角の 面の あつまり）と つぶ ──
  const CEL = Math.sqrt((W * H) / (mini ? 40 : 165));
  const MX = Math.max(3, Math.round(W / CEL));
  const MY = Math.max(3, Math.round(H / CEL));
  const KF = mini ? 0.3 : tall ? 0.36 : 0.34; // くしゃくしゃの あとの たての 長さ
  const NV = (MX + 1) * (MY + 1);
  const VX = new Float32Array(NV);
  const VY = new Float32Array(NV);
  const DX = new Float32Array(NV);
  const DY = new Float32Array(NV);
  const VZ = new Float32Array(NV);
  for (let j = 0; j <= MY; j++)
    for (let i = 0; i <= MX; i++) {
      const v = j * (MX + 1) + i;
      const a = R0();
      const b = R0();
      const ex = i === 0 ? -0.1 - 0.4 * a : i === MX ? 0.1 + 0.4 * a : (a - 0.5) * 0.62;
      const ey = j === 0 ? -0.1 - 0.4 * b : j === MY ? 0.1 + 0.6 * b : (b - 0.5) * 0.62;
      VX[v] = (W * i) / MX + ex * CEL;
      VY[v] = (H * j) / MY + ey * CEL;
      DX[v] = i === 0 || i === MX ? 0 : (R0() - 0.5) * CEL * 0.7;
      DY[v] = (R0() - 0.5) * CEL * (j === MY ? 0.7 : 0.42);
      VZ[v] = R0() * CEL * 0.42;
    }
  const TR: number[] = [];
  for (let j = 0; j < MY; j++)
    for (let i = 0; i < MX; i++) {
      const a = j * (MX + 1) + i;
      const b = a + 1;
      const c = a + MX + 1;
      const d = c + 1;
      if (R0() < 0.5) TR.push(a, b, d, a, d, c);
      else TR.push(a, b, c, b, d, c);
    }
  const NT = TR.length / 3;
  const LV = 7; // 明るさの だん
  const TL = new Uint8Array(NT);
  const TT = new Float32Array(NT); // ちぎれる 時刻
  const TD = new Float32Array(NT); // なべまでの 時間
  const TX = new Float32Array(NT); // ちぎれた 面の まん中
  const TYY = new Float32Array(NT);
  const TG = new Float32Array(NT); // 入る ところ（口の 中の よこ）
  const TA0 = new Float32Array(NT);
  const TAV = new Float32Array(NT);
  const fx1 = (v: number) => VX[v] + DX[v];
  const fy1 = (v: number) => VY[v] * KF + DY[v];
  for (let q = 0; q < NT; q++) {
    const a = TR[q * 3];
    const b = TR[q * 3 + 1];
    const c = TR[q * 3 + 2];
    const ux = fx1(b) - fx1(a);
    const uy = fy1(b) - fy1(a);
    const uz = VZ[b] - VZ[a];
    const vx = fx1(c) - fx1(a);
    const vy = fy1(c) - fy1(a);
    const vz = VZ[c] - VZ[a];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    const lam = (nx * -0.42 + ny * -0.62 + nz * 0.66) / nl;
    TL[q] = Math.max(0, Math.min(LV - 1, Math.floor(clamp01((lam + 0.25) / 1.2) * LV)));
    const cx = (fx1(a) + fx1(b) + fx1(c)) / 3;
    const cy = (fy1(a) + fy1(b) + fy1(c)) / 3;
    TX[q] = cx;
    TYY[q] = cy;
    const v = clamp01(cy / (H * KF));
    TT[q] = RAIN[0] + (RAIN[1] - RAIN[0] - 40) * (1 - v) + 40 * R0();
    TD[q] = 170 + 170 * Math.sqrt(clamp01((RIM - cy) / Math.max(1, RIM)));
    TG[q] = PX + (clamp01(cx / W) * 2 - 1) * PA * 0.62 + (R0() - 0.5) * PA * 0.45;
    TA0[q] = R0() * TAU;
    TAV[q] = (R0() - 0.5) * 16;
  }
  /** この 段（よこ 1 列）で いちばん はやく ちぎれる 時刻 */
  const ROWMIN = Array.from({ length: MY }, (_, j) => {
    let m = 1e9;
    for (let q = j * MX * 2; q < (j + 1) * MX * 2; q++) m = Math.min(m, TT[q]);
    return m;
  });
  const PXV = new Float32Array(NV); // この こまの 点の 場所
  const PYV = new Float32Array(NV);
  const LEVEL: RGB[] = Array.from({ length: LV }, (_, i) => {
    const k = i / (LV - 1);
    return k < 0.75 ? mixRGB(mixRGB(PAPER, [112, 125, 172], 0.78), PAPER, (k / 0.75) ** 0.8) : mixRGB(PAPER, WHITE, (k - 0.75) / 0.25);
  });
  /** いちばん 多い 明るさ（下ぬりと 同じ 色に して、描く 面を へらす） */
  const BASE = (() => {
    const n = new Array<number>(LV).fill(0);
    for (let q = 0; q < NT; q++) n[TL[q]]++;
    return n.indexOf(Math.max(...n));
  })();
  /** くしゃくしゃの すすみ（0〜1。3 回で） */
  const crumple = (t: number) => {
    const e = (i: number) => easeBack(span(t, CR[i], CR[i] + CR_LEN));
    return 0.18 * e(0) + 0.34 * e(1) + 0.48 * e(2);
  };
  const crease = (t: number) => {
    const e = (i: number) => easeOut(span(t, CR[i], CR[i] + CR_LEN), 2);
    return 0.42 * e(0) + 0.28 * e(1) + 0.3 * e(2);
  };
  /** なべの 中の つぶの 山 */
  const HEAP = Array.from({ length: mini ? 9 : 24 }, (_, i) => {
    const a = R0() * 2 - 1;
    return { x: a * PA * 0.8, y: -(1 - a * a) * 11 * U + (i % 3) * 4 * U + R0() * 3 * U, a: R0() * TAU };
  });
  /** つぶ 1 つ（丸い 三角）を path に 足す */
  const kernel = (ctx: Ctx, x: number, y: number, a: number, r: number) => {
    ctx.moveTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25);
    ctx.lineTo(x + Math.cos(a + 2.3) * r, y + Math.sin(a + 2.3) * r);
    ctx.lineTo(x + Math.cos(a - 2.3) * r, y + Math.sin(a - 2.3) * r);
    ctx.closePath();
  };
  const KR = 4.1 * U;
  const paintKernels = (ctx: Ctx) => {
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#8b99c0";
    ctx.lineWidth = KR * 1.3 + Math.max(1.2, 2.2 * U);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = KR * 1.3;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  };
  /** つぶの 絵（16 の 向き） */
  const KERN = Array.from({ length: 16 }, (_, i) => {
    const z = Math.ceil((KR * 4.2 + 4) * dpr);
    const c = canvas(z, z);
    const x = c.getContext("2d");
    if (x) {
      x.setTransform(dpr, 0, 0, dpr, z / 2, z / 2);
      x.beginPath();
      kernel(x, 0, 0, (i * TAU) / 16, KR);
      paintKernels(x);
    }
    return c;
  });
  ALL.push(...KERN);
  const kern = (a: number) => KERN[((Math.round((a * 16) / TAU) % 16) + 16) % 16];
  /** ふっている つぶ（なべの 口の 中へ）。ちぎれた ばかりは 紙きれ、あとは つぶの 絵 */
  const drawRain = (ctx: Ctx, t: number) => {
    let any = false;
    ctx.beginPath();
    for (const late of [false, true]) {
      if (late) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      for (let q = 0; q < NT; q++) {
        const tau = t - TT[q];
        if (tau < 0 || tau > TD[q]) continue;
        const p = tau / TD[q];
        const k = p / 0.3;
        if (k >= 1 !== late) continue;
        const x = lerp(TX[q], TG[q], p * (0.35 + 0.65 * p));
        const y = lerp(TYY[q], RIM + 16 * U, p * p) - 10 * U * Math.sin(Math.PI * Math.min(1, p * 3));
        const an = TA0[q] + (TAV[q] * tau) / 1000;
        if (late) {
          const c = kern(an);
          ctx.drawImage(c, Math.round(x * dpr - c.width / 2), Math.round(y * dpr - c.height / 2));
          continue;
        }
        any = true;
        for (let e = 0; e < 3; e++) {
          const v = TR[q * 3 + e];
          const aa = an + (e === 0 ? 0 : e === 1 ? 2.3 : -2.3);
          const rr = e === 0 ? KR * 1.6 : KR * 1.35;
          const vx = x + lerp((fx1(v) - TX[q]) * 0.86, Math.cos(aa) * rr, smooth(k));
          const vy = y + lerp((fy1(v) - TYY[q]) * 0.86, Math.sin(aa) * rr, smooth(k));
          if (e === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
      }
      if (late) ctx.restore();
      else if (any) {
        ctx.strokeStyle = "#8b99c0";
        ctx.lineWidth = Math.max(1.6, 3 * U);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }
    }
  };
  /** 白紙（ちぎれていない ところ） */
  const tri = (ctx: Ctx, q: number) => {
    const a = TR[q * 3];
    let b = TR[q * 3 + 1];
    let c = TR[q * 3 + 2];
    // 回る 向きを そろえる（重なった ところに あなが あかないように）
    if ((PXV[b] - PXV[a]) * (PYV[c] - PYV[a]) - (PYV[b] - PYV[a]) * (PXV[c] - PXV[a]) < 0) {
      const z = b;
      b = c;
      c = z;
    }
    ctx.moveTo(PXV[a], PYV[a]);
    ctx.lineTo(PXV[b], PYV[b]);
    ctx.lineTo(PXV[c], PYV[c]);
    ctx.closePath();
  };
  /** ちぎれていない 段の 数と、その 下の はしで いちばん 高い ところ */
  const sheet = { rows: MY, top: H, c: 0, wr: 0 };
  const sheetAt = (t: number) => {
    const c = crumple(t);
    const K = 1 - (1 - KF) * c;
    let sh = 0;
    for (const a of CR) sh += t > a ? Math.sin((t - a) / 17) * Math.exp(-(t - a) / 70) : 0;
    sh += t > RAIN[0] ? Math.sin(t / 15) * 0.3 : 0;
    for (let v = 0; v < NV; v++) {
      PXV[v] = VX[v] + DX[v] * c + sh * 2.6 * U;
      PYV[v] = VY[v] * K + DY[v] * c;
    }
    let n = MY;
    while (n > 0 && t >= ROWMIN[n - 1]) n--;
    let top = H;
    for (let i = 0; i <= MX; i++) top = Math.min(top, PYV[n * (MX + 1) + i]);
    sheet.rows = n;
    sheet.top = Math.max(0, top);
    sheet.c = c;
    sheet.wr = crease(t);
  };
  const drawSheet = (ctx: Ctx, t: number) => {
    const { rows: n, c, wr } = sheet;
    const low = n * (MX + 1); // 下の はしの 点
    const q0 = n * MX * 2; // ここから あとの 面は、のこっていたら 1 まいずつ
    const edge = (dy: number) => {
      ctx.lineTo(W + 20, PYV[low + MX] + dy);
      for (let i = MX; i >= 0; i--) ctx.lineTo(PXV[low + i], PYV[low + i] + dy);
      ctx.lineTo(-20, PYV[low] + dy);
    };
    // かべに おちる かげ → ふちの 線
    if (c > 0.02) {
      const d = 9 * U * Math.min(1, c * 2);
      ctx.beginPath();
      if (n) {
        ctx.moveTo(-20, sheet.top - 2);
        ctx.lineTo(W + 20, sheet.top - 2);
        edge(d);
        ctx.closePath();
      }
      ctx.fillStyle = "rgba(40,60,110,0.13)";
      ctx.fill();
      ctx.beginPath();
      if (n) {
        ctx.moveTo(W + 20, PYV[low + MX]);
        edge(0);
      }
      for (let q = q0; q < NT; q++) if (t < TT[q]) tri(ctx, q);
      ctx.strokeStyle = "#93a1c6";
      ctx.lineWidth = Math.max(1.5, 4 * U);
      ctx.stroke();
    }
    // 下ぬり → 明るさごとに
    if (n) {
      ctx.beginPath();
      ctx.moveTo(-20, -20);
      ctx.lineTo(W + 20, -20);
      edge(0);
      ctx.closePath();
      ctx.fillStyle = css(mixRGB(PAPER, LEVEL[BASE], wr));
      ctx.fill();
    }
    for (let l = 0; l < LV; l++) {
      ctx.beginPath();
      for (let q = l === BASE ? q0 : 0; q < NT; q++) if (TL[q] === l && t < TT[q]) tri(ctx, q);
      ctx.fillStyle = css(mixRGB(PAPER, LEVEL[l], wr));
      ctx.fill();
    }
  };

  // ── 6. うごき（時刻だけで きまる）──
  /** カタカタの 強さ */
  const rattle = (t: number) => {
    for (const [a, b, v] of RATTLE) if (t >= a && t < b) return v * Math.min(1, (b - t) / 26) * (0.65 + 0.35 * span(t, a, b));
    return 0;
  };
  const side = (k: number) => (k < 4 ? -1 : 1);
  const swell = (t: number) => (calm || t < SWELL || t >= BOOM ? 0 : easeOut(span(t, SWELL, BOOM - 30), 1.5));
  const pot = { sx: 1, sy: 1, rot: 0, dx: 0, dy: 0, rim: RIM };
  const potAt = (t: number) => {
    let sx = 1;
    let sy = 1;
    let rot = 0;
    let dx = 0;
    let dy = 0;
    if (!calm) {
      const ld = spring(t - LAND, 1.1);
      sy -= 0.26 * ld;
      sx += 0.15 * ld;
      const rn = span(t, 940, 1040) * (1 - span(t, 1470, 1560));
      dx += rn * Math.sin(t / 10) * 0.9 * U;
      const a = rattle(t);
      rot += a * 0.042 * Math.sin((t * TAU) / 62);
      dx += a * 1.6 * U * Math.sin((t * TAU) / 41);
      dy -= a * 3.5 * U * Math.abs(Math.sin((t * TAU) / 62 + 0.6));
      for (let k = 0; k < 8; k++) {
        const s = spring(t - POP[k], 0.85);
        sy -= 0.13 * s;
        sx += 0.08 * s;
      }
      const w = swell(t);
      sx += 0.15 * w;
      sy += 0.1 * w;
      dx += w * 1.5 * U * Math.sin(t / 8);
      const bm = spring(t - BOOM, 1.3);
      sy -= 0.42 * bm;
      sx += 0.26 * bm;
    }
    pot.sx = sx;
    pot.sy = sy;
    pot.rot = rot;
    pot.dx = dx;
    pot.dy = dy;
    pot.rim = PB + dy - PH * sy;
  };
  const lid = { on: false, x: PX, y: RIM, rot: 0 };
  const lidAt = (t: number) => {
    lid.on = calm || t > LAND - 250;
    lid.x = PX;
    lid.y = pot.rim;
    lid.rot = 0;
    if (calm) return;
    if (t < LAND) {
      const p = span(t, LAND - 250, LAND);
      lid.y = lerp(-70 * U, RIM, p * p);
      lid.rot = 0.22 * (1 - p) * Math.sin(p * 9);
      return;
    }
    if (t < BOOM) {
      const h = span(t, LAND + 40, LAND + 170);
      lid.y -= 9 * U * Math.sin(Math.PI * h);
      lid.rot += 0.05 * Math.sin(Math.PI * h);
      const a = rattle(t);
      lid.y -= a * 7 * U * Math.abs(Math.sin((t * TAU) / 62 + 1.4));
      lid.rot += a * 0.08 * Math.sin((t * TAU) / 62 + 1.4);
      lid.x += pot.dx;
      for (let k = 0; k < 8; k++) {
        const q = (t - POP[k]) / 150;
        if (q <= 0 || q >= 1) continue;
        lid.y -= 16 * U * Math.sin(Math.PI * q);
        lid.rot -= side(k) * 0.17 * Math.sin(Math.PI * q);
      }
      const w = swell(t);
      lid.y -= 27 * U * w;
      lid.rot += w * 0.035 * Math.sin(t / 13);
      return;
    }
    const s = (t - BOOM) / 1000;
    lid.x = PX - 440 * U * s;
    lid.y = pot.rim - 27 * U - (2500 * s - 1100 * s * s) * U;
    lid.rot = -0.42 * smooth(s * 8);
    lid.on = lid.y > -140 * U && s < 0.8;
  };
  const man = { on: false, img: SHIRO[0], x: PX, y: 0, rot: 0, sx: 1, sy: 1 };
  const manAt = (t: number) => {
    man.on = lid.on;
    man.img = SHIRO[Math.floor(t / 170) % 2];
    man.x = lid.x + Math.sin(lid.rot) * LIDH;
    man.y = lid.y - Math.cos(lid.rot) * LIDH;
    man.rot = 0;
    man.sx = 1;
    man.sy = 1;
    if (calm) return;
    if (t < LAND) {
      man.img = SHIRO[3];
      return;
    }
    if (t < SHH) {
      const q = span(t, LAND, LAND + 150);
      if (q < 1) {
        man.sy = 1 - 0.28 * Math.sin(Math.PI * q);
        man.sx = 1 + 0.16 * Math.sin(Math.PI * q);
      }
      const a = rattle(t);
      if (a > 0) {
        man.y -= a * 9 * U * Math.abs(Math.sin((t * TAU) / 62 + 2));
        man.x += a * 2 * U * Math.sin((t * TAU) / 47);
        if (a > 0.3) man.img = SHIRO[3];
      }
      return;
    }
    if (t < POP[0]) {
      // きょろ・きょろ
      const u = t - SHH;
      man.img = u > 95 && u < 190 ? SHIRO_L[0] : SHIRO[0];
      return;
    }
    if (t < SWELL) {
      let k = 7;
      while (k > 0 && t < POP[k]) k--;
      const D = (k < 7 ? POP[k + 1] : SWELL + 40) - POP[k];
      const q = clamp01((t - POP[k]) / D);
      man.y -= 46 * U * (D / 310) ** 1.15 * 4 * q * (1 - q);
      man.img = k === 0 ? SHIRO[3] : q > 0.1 && q < 0.9 ? SHIRO[2] : SHIRO[0];
      return;
    }
    if (t < BOOM) {
      man.img = SHIRO[3];
      man.x += 1.8 * U * Math.sin(t / 7);
      return;
    }
    const s = (t - BOOM) / 1000;
    if (s < 0.5) {
      man.on = true;
      man.img = SHIRO[3];
      man.x = PX + 130 * U * s;
      man.y = pot.rim - 52 * U - (2100 * s - 900 * s * s) * U;
      man.rot = 7 * s;
      if (man.y < -10 * U) man.on = false;
      return;
    }
    // 上から おちてきて、つもった 上に ぽふっ → うまる
    man.on = t > SINK0 && t < SINK2;
    man.img = t < SINK1 ? SHIRO[3] : SHIRO[2];
    man.x = PX + 112 * U;
    const p = span(t, SINK0, SINK1);
    const y1 = surf(SINK1 + 60);
    man.y = lerp(-4 * U, y1, p * (0.4 + 0.6 * p));
    if (t >= SINK1) {
      const q = spring(t - SINK1, 0.9);
      man.sy = 1 - 0.3 * q;
      man.sx = 1 + 0.18 * q;
    } else man.rot = 0.28 * Math.sin(t / 42);
  };
  // ならぶ ポップコーン
  const SPC = Math.min(48 * U, (W - 3 * U) / 8);
  const rowX = (k: number) => PX + (k - 3.5) * SPC;
  const ROWC = ROWY - RM * 0.86; // まん中の 高さ
  const bit = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  const popAt = (k: number, t: number) => {
    const tau = t - POP[k];
    const sd = side(k);
    const x0 = PX + sd * PA * 0.96;
    const y0 = RIM - 8 * U;
    const p = clamp01(tau / FLY);
    const up = (74 + 9 * (k % 3)) * U;
    const grow = easeBack(span(tau, 0, 150));
    bit.sx = bit.sy = 0.35 + 0.65 * grow;
    if (p < 1) {
      bit.x = lerp(x0, rowX(k), p);
      // はじめ 上へ、あとは おちる
      const r = up / Math.max(1, ROWC - y0);
      const a = Math.sqrt(r) / (Math.sqrt(r) + Math.sqrt(1 + r)); // いちばん 高い ところの 時
      bit.y = p < a ? y0 - up * (1 - (1 - p / a) ** 2) : y0 - up + (up + ROWC - y0) * ((p - a) / (1 - a)) ** 2;
      bit.rot = sd * TAU * 1.25 * (1 - p);
      return;
    }
    bit.x = rowX(k);
    const b = tau - FLY;
    const h1 = span(b, 0, 190);
    const h2 = span(b, 190, 300);
    bit.y = ROWC - 20 * U * 4 * h1 * (1 - h1) - 6 * U * 4 * h2 * (1 - h2);
    bit.rot = 0;
    const s = spring(b, 0.7) + 0.5 * spring(b - 190, 0.6);
    bit.sy = 1 - 0.3 * s;
    bit.sx = 1 + 0.2 * s;
  };

  // ── 7. 描く 道具 ──
  const blit = (ctx: Ctx, img: HTMLCanvasElement, x: number, y: number) => ctx.drawImage(img, Math.round(x * dpr - img.width / 2), Math.round(y * dpr - img.height / 2));
  /** ポップコーン 1 つ（まわす・のびちぢみ） */
  const drawPop = (ctx: Ctx, img: HTMLCanvasElement, x: number, y: number, rot: number, sx: number, sy: number) => {
    ctx.save();
    if (rot === 0 && Math.abs(sx - 1) < 0.004 && Math.abs(sy - 1) < 0.004) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      blit(ctx, img, x, y);
    } else {
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(sx / dpr, sy / dpr);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
    }
    ctx.restore();
  };
  const word = (ctx: Ctx, txt: string, x: number, y: number, px: number, col: string, al: number, sc: number, rot: number) => {
    const z = al * sc; // うすく すると ふちが すけるので、小さく なって 消える
    if (z < 0.04) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(z, z);
    ctx.font = `${Math.round(px)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = px * (col === "#ffffff" ? 0.26 : 0.46);
    ctx.strokeText(txt, 0, 0);
    if (col !== "#ffffff") {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = px * 0.27;
      ctx.strokeText(txt, 0, 0);
    }
    ctx.fillStyle = col;
    ctx.fillText(txt, 0, 0);
    ctx.restore();
  };
  const LPX = Math.max(12, 21 * U);
  /** ふきだし（w：字の はばの もと。字が ふえても 大きさが かわらないように） */
  const bubble = (ctx: Ctx, txt: string, wide: string, ax: number, ay: number, al: number, sc: number, dots = 0) => {
    ctx.font = `${Math.round(LPX)}px ${font}`;
    const tw = ctx.measureText(wide).width;
    const bw = tw + LPX * 1.3;
    const bh = LPX * 1.9;
    const bx = Math.max(6, Math.min(W - bw - 6, ax - bw * 0.2));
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
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    if (dots) {
      ctx.beginPath();
      for (let i = 0; i < dots; i++) {
        const x = (i - 1) * LPX * 0.78;
        ctx.moveTo(x + LPX * 0.17, 0);
        ctx.arc(x, 0, LPX * 0.17, 0, TAU);
      }
      ctx.fill();
    } else ctx.fillText(txt, -tw / 2, LPX * 0.06);
    ctx.restore();
  };
  /** ポン！の 字の 場所（なべの 口の まん中から） */
  const WORDX = [120, 104, 136, 104, 104, 136, 104, 136];
  const WORDY = [140, 126, 172, 126, 126, 172, 126, 210];
  // ガーランド（白い はた 8 まい）
  const FGX = tall || mini ? W * 0.5 : Math.min(W * 0.4, 330 * U);
  const FGY = H * (mini ? 0.05 : tall ? 0.115 : 0.07);
  const SAG = (tall ? 34 : 40) * U;
  const garY = (x: number) => FGY + SAG * (1 - ((x - PX) / FGX) ** 2);
  const FGW = Math.min(17 * U, (FGX * 2) / 8 / 2.3);
  const drawGarland = (ctx: Ctx, t: number) => {
    ctx.strokeStyle = "#8fa3c6";
    ctx.lineWidth = Math.max(1, 1.8 * U);
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const x = PX - FGX + (FGX * 2 * i) / 20;
      if (i) ctx.lineTo(x, garY(x));
      else ctx.moveTo(x, garY(x));
    }
    ctx.stroke();
    for (let k = 0; k < 8; k++) {
      const x = PX + ((k - 3.5) * FGX * 2) / 8;
      const y = garY(x);
      const T = POPT(k) + 30;
      const tau = t - T;
      const hh = FGW * 2.1;
      let rot = -((x - PX) / FGX) * 0.12;
      if (!calm && tau > 0 && tau < 1100) rot += 0.5 * Math.exp(-tau / 260) * Math.sin(tau / 52);
      if (!calm && t > BOOM && t < BOOM + 900) rot += 0.4 * Math.exp(-(t - BOOM) / 260) * Math.sin((t - BOOM) / 40 + k);
      const q = calm ? smooth(span(tau, 0, 260)) : easeOut(span(tau, 0, 190), 2);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(-FGW, 0);
      ctx.lineTo(FGW, 0);
      ctx.lineTo(0, hh);
      ctx.closePath();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      if (q > 0) {
        ctx.beginPath();
        ctx.moveTo(-FGW, 0);
        ctx.lineTo(FGW, 0);
        ctx.lineTo(FGW * (1 - q), hh * q);
        ctx.lineTo(-FGW * (1 - q), hh * q);
        ctx.closePath();
        ctx.fillStyle = dyes[k];
        ctx.fill();
      }
      ctx.fillStyle = "rgba(60,80,140,0.13)";
      ctx.beginPath();
      ctx.moveTo(FGW * 0.3, 0);
      ctx.lineTo(FGW, 0);
      ctx.lineTo(0, hh);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-FGW, 0);
      ctx.lineTo(FGW, 0);
      ctx.lineTo(0, hh);
      ctx.closePath();
      ctx.strokeStyle = "#7f93ba";
      ctx.lineWidth = Math.max(1, 1.6 * U);
      ctx.stroke();
      ctx.restore();
    }
  };
  const drawFlame = (ctx: Ctx, t: number) => {
    const on = calm ? 1 : span(t, FIRE, FIRE + 40);
    if (on <= 0) return;
    const fl = calm ? 1 : 1 + 1.5 * Math.exp(-(t - FIRE) / 80) + 0.5 * swell(t);
    for (const [col, kh, kw] of [
      ["#4ea7f0", 1, 1],
      ["#d9f4ff", 0.55, 0.5],
    ] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const x = PX + (i - 4) * 14.5 * U;
        const wob = calm ? 0.9 : 0.8 + 0.2 * Math.sin(t / 37 + i * 2.1) + 0.12 * Math.sin(t / 19 + i * 4.3);
        const h = (15 + 2.4 * Math.abs(i - 4)) * U * wob * fl * kh * on;
        const w = 5.6 * U * kw;
        const y = TY - 21 * U;
        ctx.moveTo(x - w, y);
        ctx.quadraticCurveTo(x - w * 1.1, y - h * 0.55, x + (i - 4) * 0.7 * U, y - h);
        ctx.quadraticCurveTo(x + w * 1.1, y - h * 0.55, x + w, y);
        ctx.closePath();
      }
      ctx.fill();
    }
  };
  /** なべの よこの はしの 場所（y は 底から 上が マイナス） */
  const hw = (y: number) => lerp(PBW, PA, -y / PH);
  const potShape = (ctx: Ctx) => {
    const r = 20 * U;
    ctx.beginPath();
    ctx.moveTo(-PA, -PH);
    ctx.lineTo(-hw(-r), -r);
    ctx.quadraticCurveTo(-PBW, 0, -PBW + r, 0);
    ctx.lineTo(PBW - r, 0);
    ctx.quadraticCurveTo(PBW, 0, hw(-r), -r);
    ctx.lineTo(PA, -PH);
    ctx.ellipse(0, -PH, PA, 8 * U, 0, 0, Math.PI);
    ctx.closePath();
  };
  const inPot = (ctx: Ctx, f: () => void) => {
    ctx.save();
    ctx.translate(PX + pot.dx, PB + pot.dy);
    ctx.rotate(pot.rot);
    ctx.scale(pot.sx, pot.sy);
    f();
    ctx.restore();
  };
  const drawPotBack = (ctx: Ctx, t: number) =>
    inPot(ctx, () => {
      // 取っ手
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * hw(-70 * U), -72 * U);
        ctx.bezierCurveTo(s * (PA + 27 * U), -78 * U, s * (PA + 27 * U), -40 * U, s * hw(-46 * U), -46 * U);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 9 * U + LW * 2;
        ctx.stroke();
        ctx.strokeStyle = s < 0 ? "#f4f7fd" : "#dbe4f3";
        ctx.lineWidth = 9 * U;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, -PH, PA, 8 * U, 0, 0, TAU);
      ctx.fillStyle = "#7c8bb4";
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = LW;
      ctx.stroke();
      // たまった つぶ
      const f = calm ? 1 : smooth(span(t, 980, 1480));
      if (f > 0) {
        for (const h of HEAP) {
          const c = kern(h.a);
          ctx.drawImage(c, h.x - c.width / dpr / 2, -PH + h.y + (1 - f) * 24 * U - c.height / dpr / 2, c.width / dpr, c.height / dpr);
        }
      }
    });
  /** 顔：0 にこ・1 わーい・2 ぎゅっ（> <）・3 すまし・4 びっくり・5 ドカン */
  const faceAt = (t: number) => {
    if (calm) return 1;
    if (t < 820) return 0;
    if (t < LAND) return 1;
    if (t < LAND + 170) return 2;
    if (t < FIRE) return 0;
    if (t < FIRE + 110) return 4;
    if (t < SHH) return rattle(t) > 0 ? 2 : 0;
    if (t < POP[0]) return 3;
    if (t < SWELL) {
      let k = 7;
      while (k > 0 && t < POP[k]) k--;
      return t - POP[k] < 105 ? 4 : 1;
    }
    return t < BOOM ? 2 : 5;
  };
  const drawPotFront = (ctx: Ctx, t: number) =>
    inPot(ctx, () => {
      potShape(ctx);
      ctx.fillStyle = "#fbfcff";
      ctx.fill();
      // 右と 下の かげ
      ctx.fillStyle = "#dfe6f4";
      ctx.beginPath();
      ctx.moveTo(PA * 0.7, -PH + 6 * U);
      ctx.lineTo(PA, -PH);
      ctx.lineTo(hw(-20 * U), -20 * U);
      ctx.quadraticCurveTo(PBW, 0, PBW - 20 * U, 0);
      ctx.lineTo(-PBW + 20 * U, 0);
      ctx.quadraticCurveTo(-PBW + 4 * U, -2 * U, -hw(-12 * U) + 2 * U, -12 * U);
      ctx.quadraticCurveTo(PBW * 0.5, -8 * U, PBW * 0.72, -30 * U);
      ctx.closePath();
      ctx.fill();
      // 紙の 折りめ
      ctx.fillStyle = "#eef2fa";
      ctx.beginPath();
      ctx.moveTo(-PA * 0.96, -PH + 6 * U);
      ctx.lineTo(-PA * 0.5, -PH + 9 * U);
      ctx.lineTo(-PBW * 0.95, -22 * U);
      ctx.closePath();
      ctx.fill();
      // 火で あたたまる
      const heat = calm ? 0.3 : 0.55 * smooth(span(t, FIRE, SHH)) + 0.45 * swell(t);
      if (heat > 0.01) {
        ctx.fillStyle = `rgba(255,150,110,${(0.34 * heat).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(-hw(-26 * U), -26 * U);
        ctx.lineTo(-hw(-20 * U), -20 * U);
        ctx.quadraticCurveTo(-PBW, 0, -PBW + 20 * U, 0);
        ctx.lineTo(PBW - 20 * U, 0);
        ctx.quadraticCurveTo(PBW, 0, hw(-20 * U), -20 * U);
        ctx.lineTo(hw(-26 * U), -26 * U);
        ctx.quadraticCurveTo(0, -12 * U, -hw(-26 * U), -26 * U);
        ctx.fill();
      }
      // バンダナ
      const b0 = -81 * U;
      const b1 = -65 * U;
      ctx.beginPath();
      ctx.moveTo(-hw(b0), b0);
      ctx.quadraticCurveTo(0, b0 + 9 * U, hw(b0), b0);
      ctx.lineTo(hw(b1), b1);
      ctx.quadraticCurveTo(0, b1 + 9 * U, -hw(b1), b1);
      ctx.closePath();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = LW * 0.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-hw(b1) + 3 * U, b1 - 4 * U);
      ctx.quadraticCurveTo(0, b1 + 5 * U, hw(b1) - 3 * U, b1 - 4 * U);
      ctx.strokeStyle = "#c9d3e6";
      ctx.lineWidth = 3 * U;
      ctx.stroke();
      potShape(ctx);
      ctx.strokeStyle = INK;
      ctx.lineWidth = LW;
      ctx.stroke();
      // むすび目（右）と はし
      const nx = PA * 0.74;
      const ny = -72 * U;
      const fl = calm ? 0 : Math.sin(t / 60) * (0.06 + 0.5 * rattle(t) + 0.3 * swell(t));
      for (const [a, l] of [
        [1.05 + fl, 25],
        [0.45 + fl * 1.2, 22],
      ] as const) {
        const ex = nx + Math.cos(a) * l * U;
        const ey = ny + Math.sin(a) * l * U;
        const px = -Math.sin(a) * 6 * U;
        const py = Math.cos(a) * 6 * U;
        ctx.beginPath();
        ctx.moveTo(nx + px * 0.5, ny + py * 0.5);
        ctx.lineTo(ex + px, ey + py);
        ctx.lineTo(ex - px * 0.2 - Math.cos(a) * 4 * U, ey - py * 0.2 - Math.sin(a) * 4 * U);
        ctx.lineTo(ex - px, ey - py);
        ctx.lineTo(nx - px * 0.5, ny - py * 0.5);
        ctx.closePath();
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = LW * 0.8;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(nx, ny, 7 * U, 8 * U, 0.2, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.stroke();
      // 顔
      const f = faceAt(t);
      const ex = 21 * U;
      const ey = -40 * U;
      const puff = calm ? 0 : 0.5 * rattle(t) + swell(t);
      ctx.fillStyle = `rgba(247,140,170,${(0.55 + 0.4 * Math.min(1, puff)).toFixed(3)})`;
      ctx.beginPath();
      for (const s of [-1, 1]) {
        ctx.moveTo(s * 36 * U + (8 + 4 * puff) * U, ey + 11 * U);
        ctx.ellipse(s * 36 * U, ey + 11 * U, (8 + 4 * puff) * U, (5 + 3.5 * puff) * U, 0, 0, TAU);
      }
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.fillStyle = INK;
      ctx.lineWidth = 3.4 * U;
      if (f === 4 || f === 5) {
        const r = (f === 5 ? 8 : 6.4) * U;
        ctx.fillStyle = "#ffffff";
        ctx.lineWidth = 2.6 * U;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(s * ex, ey, r, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = INK;
        ctx.beginPath();
        for (const s of [-1, 1]) {
          ctx.moveTo(s * ex + 2.6 * U, ey);
          ctx.arc(s * ex, ey, 2.6 * U, 0, TAU);
        }
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, ey + 15 * U, (f === 5 ? 9 : 5) * U, (f === 5 ? 11 : 6) * U, 0, 0, TAU);
        ctx.fillStyle = "#8c2f4a";
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        for (const s of [-1, 1]) {
          if (f === 0 || f === 3) {
            ctx.moveTo(s * ex + 4 * U, ey);
            ctx.arc(s * ex, ey, 4 * U, 0, TAU);
          }
        }
        ctx.fill();
        ctx.beginPath();
        if (f === 1) {
          for (const s of [-1, 1]) {
            ctx.moveTo(s * ex - 7 * U, ey + 3 * U);
            ctx.quadraticCurveTo(s * ex, ey - 8 * U, s * ex + 7 * U, ey + 3 * U);
          }
        } else if (f === 2) {
          for (const s of [-1, 1]) {
            ctx.moveTo(s * (ex + 6 * U), ey - 6 * U);
            ctx.lineTo(s * (ex - 5 * U), ey);
            ctx.lineTo(s * (ex + 6 * U), ey + 6 * U);
          }
          ctx.moveTo(-8 * U, ey + 13 * U);
          ctx.quadraticCurveTo(-4 * U, ey + 8 * U, 0, ey + 13 * U);
          ctx.quadraticCurveTo(4 * U, ey + 18 * U, 8 * U, ey + 13 * U);
        } else if (f === 0) {
          ctx.moveTo(-7 * U, ey + 10 * U);
          ctx.quadraticCurveTo(0, ey + 17 * U, 7 * U, ey + 10 * U);
        } else {
          ctx.moveTo(-5 * U, ey + 13 * U);
          ctx.lineTo(5 * U, ey + 13 * U);
        }
        ctx.stroke();
        if (f === 1) {
          ctx.beginPath();
          ctx.moveTo(-8 * U, ey + 9 * U);
          ctx.quadraticCurveTo(0, ey + 11 * U, 8 * U, ey + 9 * U);
          ctx.quadraticCurveTo(6 * U, ey + 21 * U, 0, ey + 21 * U);
          ctx.quadraticCurveTo(-6 * U, ey + 21 * U, -8 * U, ey + 9 * U);
          ctx.fillStyle = "#8c2f4a";
          ctx.fill();
          ctx.lineWidth = 2.6 * U;
          ctx.stroke();
        }
        ctx.fillStyle = "#ffffff";
        if (f === 0 || f === 3) {
          ctx.beginPath();
          for (const s of [-1, 1]) {
            ctx.moveTo(s * ex, ey - 1.6 * U);
            ctx.arc(s * ex - 1.2 * U, ey - 1.6 * U, 1.4 * U, 0, TAU);
          }
          ctx.fill();
        }
      }
    });
  const drawLid = (ctx: Ctx) => {
    if (!lid.on) return;
    const a = PA + 5 * U;
    const h = LIDH;
    ctx.save();
    ctx.translate(lid.x, lid.y);
    ctx.rotate(lid.rot);
    const dome = () => {
      ctx.beginPath();
      ctx.moveTo(-a, 0);
      ctx.bezierCurveTo(-a * 0.96, -h * 0.75, -a * 0.6, -h, -a * 0.36, -h);
      ctx.lineTo(a * 0.36, -h);
      ctx.bezierCurveTo(a * 0.6, -h, a * 0.96, -h * 0.75, a, 0);
      ctx.quadraticCurveTo(0, 11 * U, -a, 0);
      ctx.closePath();
    };
    dome();
    ctx.fillStyle = "#fbfcff";
    ctx.fill();
    ctx.fillStyle = "#dfe6f4";
    ctx.beginPath();
    ctx.moveTo(a * 0.3, -h);
    ctx.bezierCurveTo(a * 0.6, -h, a * 0.96, -h * 0.75, a, 0);
    ctx.quadraticCurveTo(0, 11 * U, -a, 0);
    ctx.quadraticCurveTo(a * 0.2, 2 * U, a * 0.5, -h * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#eef2fa";
    ctx.beginPath();
    ctx.moveTo(-a * 0.8, -h * 0.5);
    ctx.lineTo(-a * 0.3, -h * 0.96);
    ctx.lineTo(-a * 0.34, -h * 0.1);
    ctx.closePath();
    ctx.fill();
    dome();
    ctx.strokeStyle = INK;
    ctx.lineWidth = LW;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-a * 0.96, -5 * U);
    ctx.quadraticCurveTo(0, 6 * U, a * 0.96, -5 * U);
    ctx.strokeStyle = "#b3c0dc";
    ctx.lineWidth = Math.max(1, 1.6 * U);
    ctx.stroke();
    ctx.restore();
  };

  /** ボンッ！ と とんでいく ふた。こちらへ かたむいて、まるい 上の 面と つまみが 見える（よこ向きの 細い 形には しない） */
  const drawLidTop = (ctx: Ctx, t: number) => {
    if (!lid.on) return;
    const a = PA + 5 * U;
    const f = 0.34 + 0.56 * Math.sin(Math.PI * clamp01((t - BOOM) / 260)); // たての つぶれ方
    const up = LIDH * 1.25 * Math.sqrt(1 - f * f); // 上の 面が ずれる 分（ふたの 高さ）
    ctx.save();
    ctx.translate(lid.x, lid.y);
    ctx.rotate(lid.rot);
    const disc = (k: number, dy: number, fill: string, line = INK, w = LW) => {
      ctx.beginPath();
      ctx.ellipse(0, dy, a * k, a * k * f, 0, 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
      if (!w) return;
      ctx.strokeStyle = line;
      ctx.lineWidth = w;
      ctx.stroke();
    };
    const thin = Math.max(1, 1.6 * U);
    disc(1, 5 * U, "#b9c6e2");
    disc(1, 0, "#fbfcff");
    disc(0.86, -up * 0.2, "#eef2fa", "#b3c0dc", thin);
    disc(0.5, -up, "#fbfcff", "#b3c0dc", thin);
    // 紙の 面の かげ
    ctx.beginPath();
    ctx.moveTo(a * 0.5, -up);
    ctx.lineTo(a * 0.82, a * 0.16 * f - up * 0.2);
    ctx.lineTo(a * 0.36, a * 0.7 * f - up * 0.2);
    ctx.lineTo(a * 0.28, a * 0.4 * f - up);
    ctx.closePath();
    ctx.fillStyle = "#dfe6f4";
    ctx.fill();
    // つまみ
    disc(0.17, -up, "#b9c6e2");
    disc(0.17, -up - 6 * U, "#ffffff");
    ctx.restore();
  };

  // ── 8. つもる ポップコーン（ます目の 場所・おりる 時刻）と、画面いっぱいの 絵 ──
  const CDX = RP * 1.36;
  const CDY = RP * 1.08;
  const NR = Math.ceil((H + RP * 0.6) / CDY) + 1;
  const NC = Math.ceil((W + CDX) / CDX) + 1;
  type Cell = { x: number; y: number; c: number; v: number; t: number; f: number; x0: number; h: number };
  const CELLS: Cell[][] = [];
  const rowY = (r: number) => H + RP * 0.2 - (NR - 1 - r) * CDY;
  for (let r = 0; r < NR; r++) {
    const row: Cell[] = [];
    const y = rowY(r);
    for (let i = 0; i < NC; i++) {
      const x = (i - (r % 2 ? 0.5 : 0)) * CDX + (R0() - 0.5) * RP * 0.34;
      const cy = y + (R0() - 0.5) * RP * 0.42;
      const left = i ? row[i - 1].c : -1;
      const up0 = r ? CELLS[r - 1][i].c : -1;
      const up1 = r ? CELLS[r - 1][Math.max(0, Math.min(NC - 1, r % 2 ? i - 1 : i + 1))].c : -1;
      let c = Math.floor(R0() * 8);
      while (c === left || c === up0 || c === up1) c = (c + 3) % 8;
      const bump = 60 * Math.sin(x / (S * 0.16) + 1.3) * Math.sin(x / (S * 0.09) + env.seed) - 70 * Math.exp(-(((x - PX) / (S * 0.3)) ** 2));
      const at = FILL0 + FILLEN * clamp01(1 - y / H) + bump * 0.6 + (R0() - 0.5) * 70;
      const tt = Math.max(FILL0 - 20, Math.min(FULL - 12, at));
      row.push({ x, y: cy, c, v: Math.floor(R0() * NV6), t: tt, f: Math.min(tt - BOOM - 70 * R0(), 320 + 90 * R0()), x0: (R0() - 0.5) * PA * 1.3, h: H * (0.16 + 0.2 * R0()) });
    }
    CELLS.push(row);
  }
  const ROWT = CELLS.map((row) => Math.max(...row.map((c) => c.t))); // この 段が つもり おわる
  const PILE = canvas(W * dpr, H * dpr);
  ALL.push(PILE);
  {
    const x = PILE.getContext("2d", { alpha: false });
    if (x) {
      x.fillStyle = "#8a5a6a";
      x.fillRect(0, 0, PILE.width, PILE.height);
      for (const row of CELLS) for (const c of row) blit(x, POPF[c.c][c.v], c.x, c.y);
    }
  }
  const surf = (t: number) => H * (1 - clamp01((t - FILL0) / FILLEN));
  /** ぜんぶ つもった 段の いちばん 上（ここから 下は 絵を 置くだけ） */
  const settled = (t: number) => {
    let R = NR;
    while (R > 0 && t >= ROWT[R - 1]) R--;
    return R;
  };
  const drawPile = (ctx: Ctx, t: number, R: number) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let r = 0; r <= Math.min(R, NR - 1); r++) for (const c of CELLS[r]) if (t >= c.t) blit(ctx, POPF[c.c][c.v], c.x, c.y);
    if (R < NR) {
      const y = Math.max(0, dev(rowY(R)));
      if (y < PILE.height) ctx.drawImage(PILE, 0, y, PILE.width, PILE.height - y, 0, y, PILE.width, PILE.height - y);
    }
    ctx.restore();
  };
  /** とんでいる もの（はじめは 小さく、ふってくると 大きく） */
  const drawFlying = (ctx: Ctx, t: number, R: number) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let r = 0; r < R; r++)
      for (const c of CELLS[r]) {
        const tau = t - (c.t - c.f);
        if (tau <= 0 || t >= c.t) continue;
        const p = tau / c.f;
        const ys = Math.min(RIM - 6 * U, surf(c.t - c.f) + RP * 0.4);
        const x = lerp(PX + c.x0, c.x, p);
        const y = lerp(ys, c.y, p) - 4 * c.h * p * (1 - p);
        if (y < -RP) continue;
        const v = c.v + Math.floor(tau / 70);
        blit(ctx, p < 0.22 ? POPS[c.c][v % 3] : p < 0.72 ? POPM[c.c][v % 3] : POPF[c.c][v % NV6], x, y);
      }
    ctx.restore();
  };

  // ── 9. ぱくぱく ──
  const HX = W / 2;
  const HY = H * 0.5;
  const HFEET = HY + SH2 * 0.5;
  const HR = [0.76 * SH2, 1 * SH2, 1.24 * SH2];
  const EW = BIG[0][0].width / dpr;
  const CH = 120; // ぱく 1 回
  const NBITE = Math.ceil(PLEN / CH);
  const bandT = (b: number) => PARADE + b * PGAP;
  const bandX = (b: number, t: number) => {
    const p = (t - bandT(b)) / PLEN;
    const x = lerp(-EW * 0.62, W + EW * 0.62, p);
    return b % 2 === 0 ? x : W - x;
  };
  const CRUMB = Array.from({ length: NB * NBITE * (mini ? 2 : 6) }, () => ({ vx: 0.3 + 0.9 * R0(), vy: -0.9 + 1.2 * R0(), r: 2.6 + 4.6 * R0(), c: Math.floor(R0() * 8), y: R0() - 0.5 }));
  const eatenPath = (ctx: Ctx, t: number) => {
    ctx.beginPath();
    // まん中の あな（歯がた）
    let n = 0;
    while (n < 3 && t >= BITE[n]) n++;
    if (n) {
      const r = HR[n - 1] * (0.86 + 0.14 * easeBack(span(t, BITE[n - 1], BITE[n - 1] + 70)));
      ctx.moveTo(HX + r * 0.82, HY);
      ctx.arc(HX, HY, r * 0.82, 0, TAU);
      for (let i = 0; i < 10; i++) {
        const a = (i * TAU) / 10 + n * 0.5;
        const q = r * (0.28 + 0.05 * hash(i, n));
        const cx = HX + Math.cos(a) * r * 0.78;
        const cy = HY + Math.sin(a) * r * 0.78;
        ctx.moveTo(cx + q, cy);
        ctx.arc(cx, cy, q, 0, TAU);
      }
    }
    for (let b = 0; b < NB; b++) {
      const dir = b % 2 === 0 ? 1 : -1;
      const y0 = b * BH;
      const dn = Math.min(NBITE, Math.floor((t - bandT(b)) / CH + 0.5));
      if (dn <= 0) continue;
      const front = (q: number) => bandX(b, bandT(b) + (q + 0.5) * CH) + dir * EW * 0.34;
      const f = front(dn - 1);
      const back = f - dir * BH * 0.34;
      const x0 = dir > 0 ? -20 : W + 20;
      const a0 = Math.min(x0, back);
      const a1 = Math.max(x0, back);
      if (dir > 0 ? back > x0 : back < x0) ctx.rect(a0, y0 - 1, a1 - a0, BH + 2);
      for (const [dx, dy, r] of [
        [0.3, 0.5, 0.31],
        [0.33, 0.17, 0.21],
        [0.33, 0.83, 0.21],
      ] as const) {
        const cx = f - dir * BH * dx;
        const cy = y0 + BH * dy;
        ctx.moveTo(cx + BH * r, cy);
        ctx.arc(cx, cy, BH * r, 0, TAU);
      }
      // 上と 下の はしも ぎざぎざ
      for (let q = 0; q < dn; q++)
        for (const j of [0, 1]) {
          const cx = front(q) - dir * BH * (0.36 + j * 0.3);
          for (const yy of [y0, y0 + BH]) {
            const r = BH * (0.075 + 0.04 * hash(q * 2 + j, b + (yy > y0 ? 9 : 4)));
            ctx.moveTo(cx + r, yy);
            ctx.arc(cx, yy, r, 0, TAU);
          }
        }
    }
  };
  /** さいごに のこった 1 つぶ */
  const KX = HX + 88 * U;
  const KY = HFEET - 8 * U;
  const drawLast = (ctx: Ctx, t: number) => {
    const j = span(t, KPOP - 190, KPOP);
    const w = j > 0 ? Math.sin(t / 7) * 2.2 * U * j : 0;
    ctx.fillStyle = "rgba(60,75,120,0.14)";
    ctx.beginPath();
    ctx.ellipse(KX, HFEET, 11 * U, 2.6 * U, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    kernel(ctx, KX + w, KY - Math.abs(w) * 0.8, -1.2 + w * 0.05, 6.2 * U);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8.6 * U;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4.6 * U;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  };
  const drawEaters = (ctx: Ctx, t: number) => {
    // こぼれる かけら
    if (!mini)
      for (let c = 0; c < 8; c++) {
        ctx.beginPath();
        let any = false;
        for (let i = 0; i < CRUMB.length; i++) {
          const q = CRUMB[i];
          if (q.c !== c) continue;
          const per = CRUMB.length / (NB * NBITE);
          const id = Math.floor(i / per);
          const b = Math.floor(id / NBITE);
          const at = bandT(b) + ((id % NBITE) + 0.5) * CH;
          const tau = (t - at) / 1000;
          if (tau <= 0 || tau > 0.42) continue;
          const dir = b % 2 === 0 ? 1 : -1;
          const x = bandX(b, at) + dir * EW * 0.28 - dir * q.vx * S * 0.6 * tau;
          const y = (b + 0.5 + q.y * 0.4) * BH + (q.vy * S * 0.7 + S * 2.2 * tau) * tau;
          const r = q.r * U * (1 - (tau / 0.42) ** 2);
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
          any = true;
        }
        if (any) {
          ctx.fillStyle = dyes[c];
          ctx.fill();
        }
      }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let b = 0; b < NB; b++) {
      const u = t - bandT(b);
      if (u < 0 || u > PLEN) continue;
      const ph = (u / CH) % 1;
      const img = BIG[b % 2][ph < 0.5 ? 0 : 1];
      const bob = Math.abs(Math.sin(ph * Math.PI)) * BH * 0.03;
      ctx.drawImage(img, Math.round(bandX(b, t) * dpr - img.width / 2), Math.round(((b + 1) * BH - bob) * dpr - img.height + BCELL * 2));
    }
    ctx.restore();
  };

  // ── 10. 音 ──
  const notes: Note[] = [];
  function POPT(k: number) {
    return calm ? 1300 + k * 420 : POP[k];
  }
  if (!calm) {
    CR.forEach((c, i) => notes.push({ t: c, kind: "swish", v: 0.3 + 0.08 * i }));
    // つぶが ざーっ
    for (let i = 0; i < 12; i++) notes.push({ t: 900 + i * 52, n: [12, 16, 19, 21, 24][(i * 3) % 5], kind: "chip", v: 0.08 + 0.02 * (i % 3) });
    notes.push({ t: LAND, n: -8, kind: "box", v: 0.6 });
    notes.push({ t: LAND, n: -5, kind: "pop", v: 0.5 });
    notes.push({ t: FIRE, kind: "swish", v: 0.4 });
    // カタカタ
    RATTLE.forEach(([a, b, v], i) => {
      for (let q = a, j = 0; q < b - 20; q += 62, j++) notes.push({ t: q, n: (j % 2 ? -5 : -12) + i * 2, kind: "box", v: 0.16 + 0.2 * v });
    });
  }
  for (let k = 0; k < 8; k++) {
    notes.push({ t: POPT(k), n: SCALE[k], kind: "pop", v: 0.6 });
    notes.push({ t: POPT(k) + 8, n: SCALE[k], kind: "box", v: 0.45 });
  }
  if (calm) {
    [0, 4, 7, 12].forEach((n, i) => notes.push({ t: 4700 + i * 60, n, kind: "box", v: 0.4 }));
  } else {
    for (let q = 0; q < 4; q++) notes.push({ t: SWELL + q * 52, n: -12 + q * 3, kind: "pluck", v: 0.3 });
    // ボンッ！（和音）→ あふれる
    [-12, 0, 4, 7].forEach((n) => notes.push({ t: BOOM, n, kind: n < 0 ? "pop" : "box", v: n < 0 ? 0.8 : 0.46 }));
    notes.push({ t: BOOM + 45, n: 12, kind: "box", v: 0.4 });
    notes.push({ t: BOOM + 46, kind: "swish", v: 0.6 });
    for (let i = 0; i < 18; i++) notes.push({ t: FILL0 + i * 38, n: SCALE[(i * 3) % 8] + (i > 8 ? 12 : 0), kind: "pop", v: 0.3 });
    // ぱくっ
    notes.push({ t: MOGU, n: -12, kind: "pop", v: 0.2 });
    BITE.forEach((b, i) => notes.push({ t: b, n: -5 + i * 2, kind: "pop", v: 0.55 }));
    // なかまの ぱくぱく（はずむ ふし）
    for (let i = 0; i < 8; i++) {
      const at = PARADE + 60 + i * 120;
      if (at > CLEAN - 40) break;
      notes.push({ t: at, n: [0, 7, 4, 7, 5, 9, 7, 12][i], kind: "pluck", v: 0.42 });
      notes.push({ t: at, n: i % 2 ? -5 : -12, kind: "pop", v: 0.3 });
    }
    [0, 4, 7, 12, 16].forEach((n, i) => notes.push({ t: KPOP + i * 16, n: n + 12, kind: "box", v: 0.34 }));
    notes.push({ t: GULP, n: -5, kind: "pop", v: 0.5 });
  }
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: (calm ? 6500 : GULP + 90) + i * 70, n, kind: "box", v: 0.42 }));
  notes.sort((a, b) => a.t - b.t);

  // はじめの こまが おそく ならないように、描いておいた 絵を ここで できあがらせる
  for (const c of ALL) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      x.font = `${Math.round(LPX)}px ${font}`;
      x.fillText("ポンカタガボッ！？・カポッもぐぱくごちそうさま", 0, 8);
      x.getImageData(0, 0, 1, 1);
    }
  }

  // ── 11. 台所の 場面 ──
  /** top より 上・bottom より 下は ほかの ものに かくれる */
  const drawKitchen = (ctx: Ctx, t: number, top: number, bottom: number) => {
    // うしろの 絵（つもった ポップコーンに かくれる ところは 描かない）
    const by = Math.max(0, Math.min(BG.height - 1, Math.floor(top * dpr) - 2));
    const bh = Math.max(1, Math.min(BG.height, Math.ceil(bottom * dpr)) - by);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(BG, 0, by, BG.width, bh, 0, by, BG.width, bh);
    ctx.restore();
    if (top < FGY + SAG + FGW * 2.2) drawGarland(ctx, t);
    if (top > TY) return;
    potAt(t);
    lidAt(t);
    manAt(t);
    // ボンッ！の 光
    if (!calm && t >= BOOM && t < BOOM + 260) {
      const p = (t - BOOM) / 260;
      const r = (90 + 260 * easeOut(p, 3)) * U;
      ctx.globalAlpha = 1 - smooth(p);
      ctx.fillStyle = "#fffbe6";
      ctx.beginPath();
      for (let i = 0; i < 28; i++) {
        const a = (i * TAU) / 28 + 0.1;
        const q = i % 2 ? r * 0.56 : r * (0.9 + 0.25 * hash(i, 3));
        const x = PX + Math.cos(a) * q;
        const y = RIM + Math.sin(a) * q;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    drawFlame(ctx, t);
    drawPotBack(ctx, t);
    if (!calm && t > RAIN[0] && t < LAND) drawRain(ctx, t);
    // ふくらんで、ふちから もこもこ
    const w = swell(t);
    if (w > 0)
      for (let i = 0; i < 8; i++) {
        const j = (i * 3) % 8;
        const x = PX + pot.dx + (j - 3.5) * 19.5 * U;
        drawPop(ctx, POPM[j][j % 3], x, pot.rim + (8 - 25 * w) * U + Math.abs(j - 3.5) * 1.6 * U, 0.2 * Math.sin(t / 20 + j), 0.45 + 0.55 * w, 0.45 + 0.55 * w);
      }
    drawPotFront(ctx, t);
    // けむり（カタカタの ときに、ふたの すき間から）
    if (!mini && !calm)
      for (let i = 0; i < RATTLE.length; i++) {
        const [a, b, v] = RATTLE[i];
        ctx.fillStyle = "#ffffff";
        for (let q = 0; q < 2 + i * 2; q++) {
          const at = a + 20 + (q * (b - a)) / (2 + i * 2);
          const p = (t - at) / 420;
          if (p <= 0 || p >= 1) continue;
          const s = q % 2 ? 1 : -1;
          const x = PX + s * (PA + (10 + 38 * easeOut(p, 2)) * U);
          const y = RIM - (2 + 34 * p) * U;
          const r = (5 + 9 * p) * U * (0.7 + 0.4 * v);
          ctx.globalAlpha = 0.85 * (1 - p);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, TAU);
          ctx.arc(x + s * r * 0.9, y - r * 0.3, r * 0.7, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    if (t >= BOOM && !calm) drawLidTop(ctx, t);
    else drawLid(ctx);
    // ならぶ ポップコーン
    for (let k = 0; k < 8; k++) {
      const T = POPT(k);
      if (t < T) break;
      if (calm) {
        ctx.globalAlpha = smooth(span(t, T, T + 280));
        drawPop(ctx, POPM[k][k % 3], rowX(k), ROWC, 0, 1, 1);
        ctx.globalAlpha = 1;
        continue;
      }
      popAt(k, t);
      // 台の 上の かげ
      const up = clamp01((ROWC - bit.y) / (120 * U));
      ctx.fillStyle = `rgba(150,95,45,${(0.24 * (1 - 0.8 * up)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(bit.x, ROWY - 1 * U, RM * (0.9 - 0.4 * up), 4.5 * U * (1 - 0.4 * up), 0, 0, TAU);
      ctx.fill();
      drawPop(ctx, POPM[k][k % 3], bit.x, bit.y, bit.rot, bit.sx, bit.sy);
    }
    if (man.on && t < SINK0) drawShiro(ctx, man.img, man.x, man.y, man.rot, man.sx, man.sy);
    if (calm) return;
    // ── 字と きらきら ──
    // カポッ！
    if (t > LAND && t < LAND + 420) {
      const e = span(t, LAND, LAND + 420);
      word(ctx, "カポッ！", PX + 118 * U, RIM - 44 * U, 28 * U, "#ffffff", 1 - smooth(span(e, 0.8, 1)), lerp(0.5, 1, easeBack(span(e, 0, 0.3))), 0.12);
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 1 - e;
      ctx.beginPath();
      for (const s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          const x = PX + s * (PA + (8 + (22 + j * 10) * easeOut(e, 2)) * U);
          const y = RIM - (j * 9 * easeOut(e, 2) - 2) * U;
          const r = (6 - j) * U * (1 - e * 0.6);
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
        }
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    RATTLE.forEach(([a, b], i) => {
      const e = span(t, a, b + 70);
      if (e <= 0 || e >= 1) return;
      const al = 1 - smooth(span(t, b, b + 70));
      const j = t < b ? Math.sin(t / 8) * 1.6 * U : 0;
      const txt = ["カタ", "カタカタ", "ガタガタガタ！"][i];
      const s = i % 2 ? 1 : -1;
      const px = (23 + i * 4) * U;
      const x = i === 2 ? PX + j : PX + s * (i ? 124 : 118) * U + j;
      const y = i === 2 ? RIM - 148 * U : RIM - (40 - i * 4) * U;
      word(ctx, txt, x, y, px, "#ffffff", al, lerp(0.7, 1, easeBack(span(e, 0, 0.35))), s * -0.08 + j * 0.01);
    });
    // しーん（・ が 1 つずつ）
    if (t > SHH + 30 && t < POP[0]) {
      const n = Math.min(3, 1 + Math.floor((t - SHH - 30) / 80));
      bubble(ctx, "", "・・・", man.x + 30 * U, man.y - SH * 0.92, 1, lerp(0.7, 1, easeBack(span(t, SHH + 30, SHH + 130))), n);
    }
    // ポン！
    for (let k = 0; k < 8; k++) {
      const tau = t - POP[k];
      if (tau < 0) break;
      const sd = side(k);
      const x0 = PX + sd * PA;
      const y0 = RIM - 6 * U;
      const e = span(tau, 0, 300);
      if (e < 1) {
        ctx.strokeStyle = dyes[k];
        ctx.globalAlpha = 1 - e;
        ctx.lineWidth = Math.max(1, 6 * U * (1 - e));
        ctx.beginPath();
        ctx.arc(x0, y0, (8 + 40 * easeOut(e, 2)) * U, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = dyes[k];
        for (let j = 0; j < 5; j++) {
          const a = (j * TAU) / 5 + k * 0.7 + 0.4;
          const rr = (14 + 46 * easeOut(e, 2)) * U;
          twinkle(ctx, x0 + Math.cos(a) * rr, y0 + Math.sin(a) * rr, 9 * U * Math.sin(Math.PI * e));
        }
        ctx.globalAlpha = 1;
      }
      const w2 = span(tau, 10, k === 0 ? 520 : 360);
      if (w2 > 0 && w2 < 1 && !mini) {
        const px = (k === 0 ? 40 : 30) * U;
        word(ctx, "ポン！", PX + sd * WORDX[k] * U, RIM - WORDY[k] * U - 12 * U * w2, px, dyes[k], 1 - smooth(span(w2, 0.86, 1)), lerp(0.4, 1, easeBack(span(w2, 0, 0.28))), sd * (0.1 + 0.05 * (k % 2)));
      }
    }
    // びっくり
    if (t > POP[0] && t < POP[0] + 330) word(ctx, "！", man.x + 2 * U, man.y - SH - 14 * U, 30 * U, "#ffffff", 1 - smooth(span(t, POP[0] + 230, POP[0] + 330)), lerp(0.4, 1, easeBack(span(t, POP[0], POP[0] + 110))), 0.1);
    if (t > SWELL + 30 && t < BOOM) word(ctx, "！？", man.x + 2 * U, man.y - SH - 14 * U, 27 * U, "#ffffff", 1, lerp(0.4, 1, easeBack(span(t, SWELL + 30, SWELL + 130))), 0.05 * Math.sin(t / 15));
  };

  return {
    end: END,
    // カードの見本：8 色が ならんで、なべが はちきれそうな ところ（右上は「送る」の ボタンで かくれる）
    preview: calm ? 4300 : 4870,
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
      if (t <= (calm ? 200 : CR[0])) {
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (calm) {
        // ── 動きを へらす：じわっと 入れかわる だけ ──
        if (t < 5500) drawKitchen(ctx, t, 0, H);
        const pile = smooth(span(t, 4700, 5500));
        if (pile > 0) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = pile;
          ctx.drawImage(PILE, 0, 0);
          ctx.restore();
        }
        const wh = Math.max(1 - smooth(span(t, 200, 900)), smooth(span(t, 5900, 6700)));
        if (wh > 0) {
          ctx.globalAlpha = wh;
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = 1;
        }
        const me = smooth(span(t, 6500, 6800));
        if (me > 0) {
          ctx.globalAlpha = me;
          drawShiro(ctx, NEAR[4], HX, HFEET);
          ctx.globalAlpha = 1;
          bubble(ctx, "ごちそうさま！", "ごちそうさま！", HX + 18 * U, HFEET - SH2 * 1.02, me, 1);
        }
      } else if (t < FULL) {
        // ── 台所 → つもる ──
        const R = t > BOOM ? settled(t) : NR;
        const paperOn = t < RAIN[1] + 20;
        if (paperOn) sheetAt(t);
        drawKitchen(ctx, t, paperOn ? sheet.top : 0, R < NR ? Math.max(1, rowY(R) + 1) : H);
        if (paperOn) drawSheet(ctx, t);
        if (t > BOOM) {
          // おちてくる しろは いちばん 手前。のった あとは だんだん うまる
          const me = t > SINK0 && man.on;
          const top = t < SINK1 + 110;
          if (me && !top) drawShiro(ctx, man.img, man.x, man.y, man.rot, man.sx, man.sy);
          drawPile(ctx, t, R);
          drawFlying(ctx, t, R);
          if (me && top) drawShiro(ctx, man.img, man.x, man.y, man.rot, man.sx, man.sy);
        }
        // ボンッ！
        if (t >= BOOM && t < BOOM + 640 && !mini) {
          word(ctx, "ボンッ！", PX, RIM - 92 * U, 56 * U, "#ffffff", 1 - smooth(span(t, BOOM + 400, BOOM + 480)), lerp(0.3, 1, easeBack(span(t, BOOM, BOOM + 120))), -0.06);
        }
      } else if (t < CLEAN) {
        // ── 画面いっぱい → ぱくぱく ──
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(PILE, 0, 0);
        if (t > MOGU && t < BITE[0]) {
          // もぞもぞ
          const j = Math.sin((t - MOGU) / 9) * 3 * U;
          for (const row of CELLS) for (const c of row) if (Math.hypot(c.x - HX, c.y - HY) < HR[0] * 1.15) blit(ctx, POPF[c.c][c.v], c.x + j * (hash(c.c, c.v) > 0.5 ? 1 : -1), c.y + j * 0.6);
        }
        ctx.restore();
        if (t >= BITE[0]) {
          eatenPath(ctx, t);
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.max(2, 5.5 * U);
          ctx.stroke();
          ctx.fillStyle = paper;
          ctx.fill();
          if (t >= BITE[2]) drawLast(ctx, t);
          drawEaters(ctx, t);
          // まん中の しろ（なかまの 前で、うれしくて ぴょん ぴょん）
          let n = 2;
          while (n > 0 && t < BITE[n]) n--;
          const u = t - BITE[n];
          const joy = t - BITE[2] - 130;
          const img = NEAR[joy < 0 ? (u < 52 ? 5 : 6) : t > KPOP - 190 || Math.floor(joy / 150) % 2 ? 0 : 2];
          const hop = joy < 0 || t > KPOP - 190 ? 0 : 14 * U * Math.abs(Math.sin((joy / 150) * Math.PI));
          drawShiro(ctx, img, HX, HFEET - hop);
          if (u < 260 && !mini) word(ctx, "ぱくっ", HX + (n % 2 ? -1 : 1) * 92 * U, HY - SH2 * 0.62 - 8 * U, 34 * U, "#ffffff", 1 - smooth(span(u, 160, 260)), lerp(0.5, 1, easeBack(span(u, 0, 90))), n % 2 ? -0.12 : 0.12);
        } else if (t > MOGU + 10 && !mini) word(ctx, "もぐ", HX + 4 * U, HY - 6 * U, 34 * U, "#ffffff", 1, 1, 0.05 * Math.sin(t / 14));
      } else {
        // ── 白紙に のこった しろと 1 つぶ ──
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, W, H);
        const pop = t - KPOP;
        const mx = HX + (3.2 * CELL2) / dpr;
        const my = HFEET - (7.5 * CELL2) / dpr;
        const gl = t >= GULP;
        const img = NEAR[gl ? (t < GULP + 150 ? 6 : 4) : pop < 0 ? 0 : pop < 90 ? 3 : 5];
        // かげ
        ctx.fillStyle = "rgba(60,75,120,0.14)";
        ctx.beginPath();
        ctx.ellipse(HX, HFEET, 42 * U, 6 * U, 0, 0, TAU);
        ctx.fill();
        drawShiro(ctx, img, HX, HFEET - (pop < 90 ? 10 * U * Math.sin((Math.PI * Math.max(0, pop)) / 90) : 0));
        const e = span(pop, 0, 300);
        if (e > 0 && e < 1) {
          for (let j = 0; j < 8; j++) {
            const a = (j * TAU) / 8 + 0.2;
            const rr = (14 + 50 * easeOut(e, 2)) * U;
            ctx.fillStyle = dyes[j];
            twinkle(ctx, KX + Math.cos(a) * rr, KY + Math.sin(a) * rr, 10 * U * Math.sin(Math.PI * e));
          }
          if (!mini) word(ctx, "ポン！", KX + 26 * U, KY - 92 * U, 36 * U, dyes[7], 1 - smooth(span(e, 0.66, 0.8)), lerp(0.4, 1, easeBack(span(e, 0, 0.3))), 0.12);
        }
        if (pop < 0) drawLast(ctx, t);
        else if (!gl) {
          const p = span(pop, 0, GULP - KPOP);
          const x = lerp(KX, mx, p);
          const y = lerp(KY, my, p) - 4 * 104 * U * p * (1 - p);
          const sc = p < 0.75 ? 0.3 + 0.7 * easeBack(span(pop, 0, 90)) : lerp(1, 0.4, (p - 0.75) / 0.25);
          drawPop(ctx, RAINBOW, x, y, -3 * p, sc, sc);
        }
        if (t > GULP + 90 && !mini) bubble(ctx, "ごちそうさま！", "ごちそうさま！", HX + 18 * U, HFEET - SH2 * 1.02, smooth(span(t, GULP + 90, GULP + 160)), lerp(0.6, 1, easeBack(span(t, GULP + 90, GULP + 220))));
      }
      // ── 白紙が うすく 消えて、下の ページが 見える ──
      const fade = smooth(span(t, FADE[0], FADE[1]));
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
