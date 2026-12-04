/*
 * おまけの演出「スクラッチ」：画面いっぱいの白紙は、スクラッチの紙（白い膜の下に、8 色のしまもよう）。
 * しろが、木のペンで、大きな星を 1 本の線でぐるりとけずる（けずった線から 8 色がのぞく。白いけずりかすが、くるくるはねる）。
 * 空から、大きな紙のコインが「ちゃりーん」。しろが飛びのって、ジグザグにすべると、はばの広い道で、白い膜がけずれていく
 * （星の上は、ぴょんととびこえる。星は白いまま）。8 色のしまが、上から順に、ドレミファソラシド …。
 * さいごに、しろが「ふーっ」とふくと、けずり終わった紙が、小さなかけらになって、ひらひら飛んでいって、下のページが見える。
 * v0.46.0（2026-12-05 ユーザー「16 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。140〜980：光が、紙の上をななめに走る。150〜520：うすい点線の星が出る。240〜640：しろが、上から落ちてくる
 * - 680〜2380：星を、1 本の線でけずる（10 本の辺。とがった所で、ドミソドミ）。下のくぼみで、しろが反対がわへ、ぴょん
 * - 2380〜2780：星ができて、きらり・ばんざい。2440〜2760：コインが、くるくる回りながら落ちてくる（ちゃりーん）
 * - 2800〜3050：しろが、コインにとびのる。3080〜4880：ジグザグにすべる（星の上は、とびこえる）。しまの色ごとに、ドレミ …
 * - 4930〜5330：白い星が、きらり。5000〜5700：しろが、すって「ふーっ」。5240〜7000：紙が、しろの所から順に、かけらになって飛んでいく
 * - 6480〜7080：しろとコインが、すべって出ていく。7200 で終わり
 *
 * 作り：
 * - 下の 8 色のしまは、はじめに 1 まいだけ描いておく（小さめのキャンバス。ななめのしまを、色の間をぼかして 2 回くり返す）。
 *   けずった所は、そのしまを「もよう（pattern）」にして、太い線で描くだけ（1 こまに、線を 5 本）。点ごとの計算はしない
 * - けずった線のかべ：同じ線を、まずかげの色で、つぎに少し右下へずらして細くした線を、しまの色で重ねる（左上のかべにだけ、細いかげ）
 * - コインの道は、星の中をよける（星のまわりだけを切りぬいて描く）。星の上を通るときは、コインとしろが、とびこえる。
 *   星の線の上にかかったコインの道のかべは、星の線のしまを、もう 1 回重ねて消す（どちらも同じ深さ）
 * - さいごに飛んでいくかけらは、けずり終わった紙の絵を 1 まい描いておいて（make のときに 1 回。しまの絵と合わせて、画面 2 まい分まで）、
 *   そこから四角く切り出して置く
 *   （切り出す所は、いつも整数の点。Safari がおそくならないように）。まだ飛んでいない所は、その絵を 1 回で描く
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵。けずりかすも、出る時刻と向きを先に決めておく）。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, grainOver, hexRgb, lerp, rng, SCALE, smooth, span } from "./util";

const END = 7200;
const SHEEN: [number, number] = [140, 980]; // 光が、紙の上を走る
const GUIDE: [number, number] = [150, 520]; // 点線の星が出る
const ENTER: [number, number] = [240, 640]; // しろが落ちてくる
const STAR: [number, number] = [680, 2380]; // 星をけずる
const NSEG = 10;
const YAY: [number, number] = [2380, 2780]; // 星ができて、ばんざい
const FALL: [number, number] = [2440, 2760]; // コインが落ちてくる
const HOPON: [number, number] = [2800, 3050]; // しろが、コインにとびのる
const SLED: [number, number] = [3080, 4880]; // ジグザグにすべる
const SHINE: [number, number] = [4930, 5330]; // 白い星が、きらり
const BLOW: [number, number] = [5000, 5700]; // すって、ふーっ（PUFF から）
const PUFF = 5200;
const FL0 = 5240; // かけらが飛びはじめる
const SPREAD = 800; // いちばん遠いかけらまでの、おくれ
const FLIGHT = 920; // 1 まいが飛んでいる長さ
const BYE: [number, number] = [6480, 7080]; // しろとコインが出ていく
const TAU = Math.PI * 2;
const INK = "#1f2547";
const inkA = (a: number) => `rgba(31,37,71,${clamp01(a).toFixed(3)})`;

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
/* しろのドット絵（kazaguruma.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
/** ふーっ（ほっぺをふくらませて、口をとがらせる） */
const PUFF_FACE = ["....kwwwwwkwwkwk..", "....kwwwwPPwwwPPk.", "....kwwwwwwwwwkkkk"];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** 0・1 歩く・2 立つ・3 とぶ・4・5 ばんざい・6 ふーっ・7 立つ（しっぽがはためく） */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...JUMP],
  [...HEAD, ...YAY_A, ...LEGS_A],
  [...HEAD, ...YAY_B, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...PUFF_FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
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
/** 2 色を混ぜて #rrggbb に */
const mixH = (a: string, b: string, t: number) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${[0, 1, 2].map((i) => Math.round(lerp(x[i], y[i], clamp01(t)) * 255).toString(16).padStart(2, "0")).join("")}`;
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

/** けずりかす：出る時刻・場所・はやさ（よこ・上）・とぶ長さ（秒）・まわる・形・大きさ */
type Bit = { t0: number; x: number; y: number; vx: number; vy: number; vz: number; life: number; rot: number; spin: number; k: number; sz: number };
/** 飛んでいくかけら：ます目の場所・まん中・絵から切り出す所（整数）・飛びはじめる時刻・向き・裏返り・回る・ゆれ */
type Flake = { i: number; j: number; x: number; y: number; sx: number; sy: number; sw: number; sh: number; t0: number; dx: number; dy: number; fl: number; ax: number; tw: number; sway: number; ph: number };

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const port = H >= W; // たて長：上から下へけずっていく（横長は、左から右へ）
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 53) * 7919 + 211);

  // ── 1. 星と、けずる太さ ──
  const SX = W / 2;
  const SY = H * (mini ? 0.5 : port ? 0.45 : 0.47);
  const RS = Math.min(S * (mini ? 0.4 : 0.35), Math.max(W, H) * 0.3); // とがった所までの長さ
  const RI = RS * 0.47; // くぼみまで
  const SV = new Float64Array((NSEG + 1) * 2); // 星の 10 の角（はじめの角を、さいごにもう一度）
  for (let k = 0; k <= NSEG; k++) {
    const a = -Math.PI / 2 + ((k % NSEG) * TAU) / NSEG;
    const r = k % 2 ? RI : RS;
    SV[k * 2] = SX + Math.cos(a) * r;
    SV[k * 2 + 1] = SY + Math.sin(a) * r;
  }
  const W1 = Math.max(3, S * 0.052); // 星の線のはば
  const RC = S * (mini ? 0.15 : 0.142); // コインの半径
  const W2 = RC * 2; // コインがけずる道のはば
  const FOOT = RC * 0.45; // しろが立つ所（コインのまん中より手前。上のはしでも、頭が見えるように）
  const SIG = Math.max(1, S * 0.0042); // 白い膜の厚さ（かべのかげのはば）
  // しろのドット絵の 1 マス（点の数は整数）。頭が画面の上に出ないように、足は YMIN より下
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.0125 : 0.0105) * dpr));
  const CELL = cellPx / dpr;
  const YMIN = 19 * CELL + 6;

  /** 星をけずるペン先（TX, TY）と、いまの辺 TK */
  let TX = 0;
  let TY = 0;
  let TK = 0;
  const SEG = (STAR[1] - STAR[0]) / NSEG;
  const starTip = (t: number) => {
    const u = clamp01((t - STAR[0]) / (STAR[1] - STAR[0])) * NSEG;
    const k = Math.min(NSEG - 1, Math.floor(u));
    const s = u - k;
    const f = lerp(s, easeInOut(s), 0.5);
    TK = k;
    TX = lerp(SV[k * 2], SV[k * 2 + 2], f);
    TY = lerp(SV[k * 2 + 1], SV[k * 2 + 3], f);
  };
  const inStar = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = NSEG - 1; i < NSEG; j = i++) {
      const xi = SV[i * 2];
      const yi = SV[i * 2 + 1];
      const xj = SV[j * 2];
      const yj = SV[j * 2 + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const starDist = (x: number, y: number) => {
    let d = Infinity;
    for (let i = 0; i < NSEG; i++) {
      const ax = SV[i * 2];
      const ay = SV[i * 2 + 1];
      const bx = SV[i * 2 + 2] - ax;
      const by = SV[i * 2 + 3] - ay;
      const u = clamp01(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by));
      d = Math.min(d, Math.hypot(x - ax - bx * u, y - ay - by * u));
    }
    return d;
  };

  // ── 2. コインの道（ジグザグ）──
  // たて長は、左右にゆれながら下へ。横長は、上下にゆれながら右へ。はじめとさいごは、まっすぐ横切る
  const CR = port ? W : H; // ゆれる向きの長さ
  const PR = port ? H : W; // 進む向きの長さ
  const xy = (c: number, p: number): [number, number] => (port ? [c, p] : [p, c]);
  const NZ = mini ? 5 : 9; // ななめの道の数
  const c0 = Math.max(CR * 0.11, port ? 0 : YMIN - FOOT);
  const c1 = CR * 0.89;
  const p0 = RC;
  const p1 = PR - RC;
  const TP: number[] = [];
  TP.push(...xy(c0, p0), ...xy(c1, p0));
  for (let k = 1; k <= NZ; k++) TP.push(...xy(k % 2 ? c0 : c1, lerp(p0, p1, k / NZ)));
  TP.push(...xy(NZ % 2 ? c1 : c0, p1));
  const nPass = TP.length / 2 - 1;
  const PL: number[] = [];
  let plen = 0;
  for (let k = 0; k < nPass; k++) {
    PL.push(Math.hypot(TP[k * 2 + 2] - TP[k * 2], TP[k * 2 + 3] - TP[k * 2 + 1]));
    plen += PL[k];
  }
  const PT0: number[] = [SLED[0]];
  for (let k = 0; k < nPass; k++) PT0.push(PT0[k] + ((SLED[1] - SLED[0]) * PL[k]) / plen);
  // 星の上を通る所（コインのまん中が、星にかかる所）は、とびこえる：[はじめ, おわり, 高さ]
  const HOPS: ([number, number, number] | null)[] = [];
  for (let k = 0; k < nPass; k++) {
    let a = -1;
    let b = -1;
    for (let j = 0; j <= 80; j++) {
      const s = j / 80;
      const x = lerp(TP[k * 2], TP[k * 2 + 2], s);
      const y = lerp(TP[k * 2 + 1], TP[k * 2 + 3], s);
      if (inStar(x, y) || starDist(x, y) < RC * 0.45) {
        if (a < 0) a = s;
        b = s;
      }
    }
    HOPS.push(a >= 0 ? [Math.max(0, a - 0.02), Math.min(1, b + 0.02), Math.max(S * 0.1, (b - a) * PL[k] * 0.32)] : null);
  }
  /** コインの場所（CX, CY）・高さ CZ・いまの道 CK・進む向き（CVX, CVY）と、はやさ CV（px / ミリ秒） */
  let CX = 0;
  let CY = 0;
  let CZ = 0;
  let CK = 0;
  let CVX = 0;
  let CVY = 0;
  let CV = 0;
  const sledAt = (t: number) => {
    let k = 0;
    while (k < nPass - 1 && t >= PT0[k + 1]) k++;
    const len = PT0[k + 1] - PT0[k];
    const u = clamp01((t - PT0[k]) / len);
    // 曲がる所で、少しゆっくり
    const s = lerp(u, easeInOut(u), 0.42);
    const ds = 0.58 + 0.42 * (u < 0.5 ? 4 * u : 4 * (1 - u));
    const ax = TP[k * 2];
    const ay = TP[k * 2 + 1];
    const dx = TP[k * 2 + 2] - ax;
    const dy = TP[k * 2 + 3] - ay;
    CK = k;
    CX = ax + dx * s;
    CY = ay + dy * s;
    CVX = dx / PL[k];
    CVY = dy / PL[k];
    CV = u >= 1 && k === nPass - 1 ? 0 : (PL[k] / len) * ds;
    CZ = 0;
    const h = HOPS[k];
    if (h && s > h[0] && s < h[1]) CZ = h[2] * Math.sin((Math.PI * (s - h[0])) / (h[1] - h[0]));
  };
  const EX = TP[nPass * 2];
  const EY = TP[nPass * 2 + 1];

  // ── 3. 下の 8 色のしま（1 まいだけ描いておく）──
  const pr = Math.min(1, Math.sqrt((mini ? 1.2e5 : 6e5) / (W * H)));
  const RAIN = canvas(W * pr, H * pr);
  const BETA = 0.36; // しまのかたむき
  const NX = port ? Math.sin(BETA) : Math.cos(BETA); // しまの番号が増える向き
  const NY = port ? Math.cos(BETA) : Math.sin(BETA);
  const SWD = S * 0.15; // しま 1 本のはば
  const NST = Math.max(8, Math.ceil((W * NX + H * NY) / SWD));
  const SOFT = dyes.map((d) => mixH(d, "#ffffff", 0.08));
  {
    const x = RAIN.getContext("2d");
    if (x) {
      x.setTransform(RAIN.width / W, 0, 0, RAIN.height / H, 0, 0);
      const g = x.createLinearGradient(0, 0, NX * NST * SWD, NY * NST * SWD);
      for (let i = 0; i < NST; i++) {
        const c = SOFT[i % 8];
        g.addColorStop(clamp01((i + 0.2) / NST), c);
        g.addColorStop(clamp01((i + 0.8) / NST), c);
      }
      x.fillStyle = g;
      x.fillRect(0, 0, W, H);
      // やわらかな光のむら（水彩のような）
      const R = rng(env.seed * 31 + 7);
      for (let i = 0; i < (mini ? 4 : 12); i++) {
        const cx = W * R();
        const cy = H * R();
        const r = Math.max(W, H) * (0.1 + 0.16 * R());
        const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
        rg.addColorStop(0, `rgba(255,255,255,${(0.16 + 0.14 * R()).toFixed(3)})`);
        rg.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = rg;
        x.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      if (!mini) grainOver(x, W, H, 0.7);
    }
  }
  // しまの「もよう」は、描くキャンバスごとに 1 つ（毎こまは作らない）
  const PATS = new WeakMap<Ctx, CanvasPattern | null>();
  const patOf = (ctx: Ctx) => {
    let p = PATS.get(ctx);
    if (p === undefined) {
      p = ctx.createPattern(RAIN, "no-repeat");
      if (p && (RAIN.width !== W || RAIN.height !== H) && typeof p.setTransform === "function" && typeof DOMMatrix !== "undefined") p.setTransform(new DOMMatrix([W / RAIN.width, 0, 0, H / RAIN.height, 0, 0]));
      PATS.set(ctx, p);
    }
    return p;
  };

  // ── 4. 白い膜と、けずった線 ──
  const GROOVE = "rgba(31,37,71,0.26)";
  const starPath = (ctx: Ctx, t: number, ox: number, oy: number) => {
    starTip(t);
    ctx.beginPath();
    ctx.moveTo(SV[0] + ox, SV[1] + oy);
    for (let k = 1; k <= TK; k++) ctx.lineTo(SV[k * 2] + ox, SV[k * 2 + 1] + oy);
    ctx.lineTo(TX + ox, TY + oy);
  };
  const swathPath = (ctx: Ctx, t: number, ox: number, oy: number) => {
    sledAt(t);
    ctx.beginPath();
    ctx.moveTo(TP[0] + ox, TP[1] + oy);
    for (let k = 1; k <= CK; k++) ctx.lineTo(TP[k * 2] + ox, TP[k * 2 + 1] + oy);
    ctx.lineTo(CX + ox, CY + oy);
  };
  const SHX = SIG * 0.55;
  const SHY = SIG * 0.84;
  /** けずった線：かげの色の線の上に、右下へずらして細くした、しまの線（左上のかべにだけ、かげが残る） */
  const groove = (ctx: Ctx, t: number, path: (ctx: Ctx, t: number, ox: number, oy: number) => void, w: number, pat: CanvasPattern) => {
    path(ctx, t, 0, 0);
    ctx.strokeStyle = GROOVE;
    ctx.lineWidth = w;
    ctx.stroke();
    path(ctx, t, SHX, SHY);
    ctx.strokeStyle = pat;
    ctx.lineWidth = w - 2 * SIG;
    ctx.stroke();
  };
  /** 星の外だけに描けるようにする（P：星の形） */
  const clipOut = (ctx: Ctx, P: Float64Array) => {
    ctx.beginPath();
    ctx.rect(-4, -4, W + 8, H + 8);
    ctx.moveTo(P[0], P[1]);
    for (let k = 1; k < NSEG; k++) ctx.lineTo(P[k * 2], P[k * 2 + 1]);
    ctx.closePath();
    ctx.clip("evenodd");
  };
  const DASH = [Math.max(2, S * 0.012), Math.max(3, S * 0.016)];
  /** スクラッチの紙（白い膜・光・点線・けずった所）。t の時刻の形 */
  const card = (ctx: Ctx, t: number) => {
    ctx.fillStyle = env.paper;
    ctx.fillRect(0, 0, W, H);
    const pat = patOf(ctx);
    // 光が、ななめに走る（白い膜のつや）
    const sh = span(t, SHEEN[0], SHEEN[1]);
    if (sh > 0 && sh < 1 && !mini) {
      const bw = (W + H) * 0.16;
      const pos = lerp(-bw, W + H + bw, easeInOut(sh));
      const g = ctx.createLinearGradient(pos - bw, 0, pos + bw, 0);
      const a = Math.sin(Math.PI * sh);
      g.addColorStop(0, "rgba(150,160,200,0)");
      g.addColorStop(0.36, `rgba(150,160,200,${(0.07 * a).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(255,255,255,${(0.9 * a).toFixed(3)})`);
      g.addColorStop(0.64, `rgba(150,160,200,${(0.07 * a).toFixed(3)})`);
      g.addColorStop(1, "rgba(150,160,200,0)");
      ctx.save();
      ctx.transform(1, 0, -0.6, 1, 0.6 * H * 0.5, 0);
      ctx.fillStyle = g;
      ctx.fillRect(pos - bw, 0, bw * 2, H);
      ctx.restore();
    }
    // 点線の星（なぞる所）
    const gd = smooth(span(t, GUIDE[0], GUIDE[1]));
    if (gd > 0 && t < STAR[1]) {
      ctx.save();
      ctx.setLineDash(DASH);
      ctx.lineDashOffset = -t * 0.012;
      ctx.beginPath();
      ctx.moveTo(SV[0], SV[1]);
      for (let k = 1; k < NSEG; k++) ctx.lineTo(SV[k * 2], SV[k * 2 + 1]);
      ctx.closePath();
      ctx.strokeStyle = inkA(0.3 * gd);
      ctx.lineWidth = Math.max(1, S * 0.004);
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    }
    if (!pat || t <= STAR[0]) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    groove(ctx, t, starPath, W1, pat);
    if (t > SLED[0]) {
      // コインの道は、星の外だけ
      ctx.save();
      clipOut(ctx, SV);
      groove(ctx, t, swathPath, W2, pat);
      ctx.restore();
      // 星の線の上にかかった、コインの道のかべ（と、切りぬいたさかい目）は消す（どちらも同じ深さにけずってある）
      starPath(ctx, t, SHX, SHY);
      ctx.strokeStyle = pat;
      ctx.lineWidth = W1 - 2 * SIG;
      ctx.stroke();
    }
  };

  // ── 5. さいごに飛んでいく、かけら ──
  // けずり終わった紙の絵（画面と同じこまかさ。大きな画面だけ、少しあらく。しまの絵と合わせて、画面 2 まい分まで）
  const pq = Math.min(dpr, Math.sqrt((mini ? 2.4e5 : 4.2e6) / (W * H)));
  const SNAP = canvas(W * pq, H * pq);
  {
    const x = SNAP.getContext("2d");
    if (x) {
      x.setTransform(SNAP.width / W, 0, 0, SNAP.height / H, 0, 0);
      card(x, FL0);
    }
  }
  const qx = SNAP.width / W;
  const qy = SNAP.height / H;
  const FCELL = Math.max(mini ? S * 0.2 : S * 0.075, Math.sqrt((W * H) / (mini ? 60 : 320)));
  const FC = Math.max(2, Math.round(W / FCELL));
  const FR = Math.max(2, Math.round(H / FCELL));
  const fw = W / FC;
  const fh = H / FR;
  // ふいた所（しろの口）から、遠いほどあとに
  const OX = EX + (EX < W / 2 ? 1 : -1) * RC * 0.4;
  const OY = EY + FOOT - S * 0.1;
  const DMAX = Math.max(Math.hypot(OX, OY), Math.hypot(W - OX, OY), Math.hypot(OX, H - OY), Math.hypot(W - OX, H - OY));
  const FLAKES: Flake[] = [];
  for (let i = 0; i < FC; i++)
    for (let j = 0; j < FR; j++) {
      const x = (i + 0.5) * fw;
      const y = (j + 0.5) * fh;
      const d = Math.hypot(x - OX, y - OY);
      const sx = Math.round(i * fw * qx);
      const sy = Math.round(j * fh * qy);
      // 飛ぶ向き：しろからはなれる向きに、少し上へ
      const ux = (x - OX) / Math.max(1, d);
      const uy = (y - OY) / Math.max(1, d) - 0.55;
      const r = (R0() - 0.5) * 0.7;
      const dx = ux * Math.cos(r) - uy * Math.sin(r);
      const dy = ux * Math.sin(r) + uy * Math.cos(r);
      const dl = Math.hypot(dx, dy) || 1;
      FLAKES.push({
        i,
        j,
        x,
        y,
        sx,
        sy,
        sw: Math.round((i + 1) * fw * qx) - sx,
        sh: Math.round((j + 1) * fh * qy) - sy,
        t0: FL0 + 40 + SPREAD * (d / DMAX) ** 0.85 + 90 * R0(),
        dx: dx / dl,
        dy: dy / dl,
        fl: (1.2 + 1.6 * R0()) * (R0() < 0.5 ? -1 : 1),
        ax: TAU * R0(),
        tw: (R0() - 0.5) * 5,
        sway: 0.04 + 0.06 * R0(),
        ph: TAU * R0(),
      });
    }
  FLAKES.sort((a, b) => b.t0 - a.t0); // あとに飛ぶものから描く（先に飛んだものが上に）
  const FLAST = FLAKES.reduce((m, f) => Math.max(m, f.t0), 0);
  const BACK = mixH(env.paper, "#ffffff", 0.5);

  // ── 6. しろ・ペン・コイン・けずりかす ──
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL));
  const shiro = (ctx: Ctx, k: number, x: number, y: number, flip: number, rot = 0, sq = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(flip * (2 - sq), sq);
    ctx.drawImage(SHIRO[k], -9 * CELL, -19 * CELL, 18 * CELL, 19 * CELL);
    ctx.restore();
  };
  // ペン：手（しろの前の手）から、ペン先へ
  const HANDX = 7.5 * CELL;
  const HANDY = -6.6 * CELL;
  const REACH = 15 * CELL; // しろのまん中から、ペン先まで
  const PEN = Math.max(1.4, CELL * 0.95);
  const pen = (ctx: Ctx, hx: number, hy: number, tx: number, ty: number) => {
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = INK;
    ctx.lineWidth = PEN + Math.max(1.2, CELL * 0.5);
    ctx.stroke();
    ctx.strokeStyle = "#e6b878";
    ctx.lineWidth = PEN;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(lerp(hx, tx, 0.78), lerp(hy, ty, 0.78));
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = "#9b6a3a";
    ctx.lineWidth = PEN * 0.8;
    ctx.stroke();
  };
  // コイン（上から見た、白い紙のコイン。ふちに 8 色の点・まん中に星）
  const FACEC = mixH(env.paper, "#ffffff", 0.6);
  const SIDE = mixH(env.paper, "#aab3cc", 0.4);
  const coin = (ctx: Ctx, x: number, y: number, z: number, sq: number, rot: number, al = 1) => {
    const ry = RC * 0.84 * Math.max(0.06, sq);
    const th = RC * 0.12 * (0.35 + 0.65 * sq);
    const hz = clamp01(z / (S * 0.6));
    ctx.globalAlpha = al * (1 - 0.6 * hz);
    ctx.fillStyle = inkA(0.17);
    ctx.beginPath();
    ctx.ellipse(x + z * 0.12, y + th * 0.9, RC * (1.02 - 0.3 * hz), RC * 0.84 * (1.02 - 0.3 * hz), 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = al;
    const cy = y - z;
    ctx.lineWidth = Math.max(1, RC * 0.035);
    ctx.strokeStyle = inkA(0.5);
    ctx.fillStyle = SIDE;
    ctx.beginPath();
    ctx.ellipse(x, cy + th, RC, ry, 0, 0, Math.PI);
    ctx.lineTo(x - RC, cy);
    ctx.ellipse(x, cy, RC, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = FACEC;
    ctx.beginPath();
    ctx.ellipse(x, cy, RC, ry, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    if (sq < 0.25) {
      ctx.globalAlpha = 1;
      return;
    }
    ctx.beginPath();
    ctx.ellipse(x, cy, RC * 0.8, ry * 0.8, 0, 0, TAU);
    ctx.strokeStyle = inkA(0.2);
    ctx.stroke();
    for (let m = 0; m < 8; m++) {
      const a = rot + (m * TAU) / 8;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * RC * 0.9, cy + Math.sin(a) * ry * 0.9, RC * 0.06, ry * 0.06, 0, 0, TAU);
      ctx.fillStyle = dyes[m];
      ctx.fill();
    }
    // まん中の星
    ctx.beginPath();
    for (let k = 0; k < NSEG; k++) {
      const a = rot - Math.PI / 2 + (k * TAU) / NSEG;
      const r = RC * (k % 2 ? 0.2 : 0.44);
      if (k) ctx.lineTo(x + Math.cos(a) * r, cy + Math.sin(a) * r * (ry / RC));
      else ctx.moveTo(x + Math.cos(a) * r, cy + Math.sin(a) * r * (ry / RC));
    }
    ctx.closePath();
    ctx.fillStyle = "#ffe68a";
    ctx.fill();
    ctx.strokeStyle = inkA(0.4);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  // けずりかす（白い、くるっとまいた紙）。3 つの形を、はじめに描いておく
  const curlR = Math.max(2.2, S * 0.017);
  const CURLS = (mini ? [] : [0, 1, 2]).map((i) => {
    const sz = curlR * 2 + 4;
    const c = canvas(sz * dpr, sz * dpr);
    const x = c.getContext("2d");
    if (!x) return c;
    x.scale(dpr, dpr);
    x.translate(sz / 2, sz / 2);
    x.beginPath();
    const turns = 1.15 + 0.3 * i;
    for (let j = 0; j <= 28; j++) {
      const a = (j / 28) * turns * TAU;
      const r = curlR * (0.15 + (0.85 * j) / 28);
      if (j) x.lineTo(Math.cos(a) * r, Math.sin(a) * r * (0.75 + 0.1 * i));
      else x.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    x.lineCap = "round";
    x.lineJoin = "round";
    x.strokeStyle = inkA(0.5);
    x.lineWidth = curlR * 0.42 + 1.5;
    x.stroke();
    x.strokeStyle = "#ffffff";
    x.lineWidth = curlR * 0.42;
    x.stroke();
    return c;
  });
  const BITS: Bit[] = [];
  if (!mini) {
    // 星をけずるとき：ペン先から、横へはねる
    for (let t0 = STAR[0] + 30; t0 < STAR[1]; t0 += 46) {
      starTip(t0);
      const k = TK;
      const mx = SV[k * 2 + 2] - SV[k * 2];
      const my = SV[k * 2 + 3] - SV[k * 2 + 1];
      const ml = Math.hypot(mx, my) || 1;
      const side = R0() < 0.5 ? -1 : 1;
      const sp = S * (0.25 + 0.35 * R0());
      const a = (R0() - 0.5) * 0.9;
      const nx = (-my / ml) * side;
      const ny = (mx / ml) * side;
      const vx = nx * Math.cos(a) - (mx / ml) * 0.55;
      const vy = ny * Math.cos(a) - (my / ml) * 0.55;
      BITS.push({ t0, x: TX, y: TY, vx: vx * sp, vy: vy * sp, vz: S * (0.3 + 0.3 * R0()), life: 0.7 + 0.35 * R0(), rot: TAU * R0(), spin: (R0() - 0.5) * 18, k: Math.floor(R0() * 3), sz: 0.75 + 0.4 * R0() });
    }
    // コインがすべるとき：コインのふちから、外へ
    for (let t0 = SLED[0] + 20; t0 < SLED[1]; t0 += 24) {
      sledAt(t0);
      if (CZ > 0) continue;
      const side = R0() < 0.5 ? -1 : 1;
      const nx = -CVY * side;
      const ny = CVX * side;
      const sp = S * (0.45 + 0.6 * R0());
      const a = (R0() - 0.5) * 1.1;
      const vx = nx * Math.cos(a) - CVX * 0.25 + CVX * Math.sin(a);
      const vy = ny * Math.cos(a) - CVY * 0.25 + CVY * Math.sin(a);
      BITS.push({ t0, x: CX + nx * RC * 0.85, y: CY + ny * RC * 0.85, vx: vx * sp, vy: vy * sp, vz: S * (0.4 + 0.5 * R0()), life: 0.55 + 0.3 * R0(), rot: TAU * R0(), spin: (R0() - 0.5) * 24, k: Math.floor(R0() * 3), sz: 0.9 + 0.6 * R0() });
    }
  }
  const GRAV = S * 3.2; // けずりかすの落ちる速さ（px / 秒²）
  const drawBits = (ctx: Ctx, t: number) => {
    for (const b of BITS) {
      const s = (t - b.t0) / 1000;
      if (s < 0 || s > b.life) continue;
      const im = CURLS[b.k];
      if (!im) continue;
      const fr = (1 - Math.exp(-3.2 * s)) / 3.2; // 進む長さ（だんだんゆっくり）
      const tz = (2 * b.vz) / GRAV; // 空中にいる時間
      const z = s < tz ? b.vz * s - 0.5 * GRAV * s * s : 0;
      const sz = ((im.width / dpr) * b.sz) / 2;
      ctx.globalAlpha = 1 - smooth((s - b.life * 0.55) / (b.life * 0.45));
      ctx.save();
      ctx.translate(b.x + b.vx * fr, b.y + b.vy * fr - z);
      ctx.rotate(b.rot + b.spin * Math.min(s, tz));
      ctx.drawImage(im, -sz, -sz, sz * 2, sz * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  };

  // ── 7. 音 ──
  const notes: Note[] = [];
  notes.push({ t: SHEEN[0] + 20, kind: "swish", v: 0.2 });
  notes.push({ t: ENTER[1] - 20, n: 7, kind: "pluck", v: 0.32 });
  // とがった所で、ドミソドミ（くぼみで、けずる音）
  [0, 4, 7, 12, 16].forEach((n, i) => {
    notes.push({ t: Math.round(STAR[0] + i * 2 * SEG), n, kind: "box", v: 0.4 });
    notes.push({ t: Math.round(STAR[0] + (i * 2 + 1) * SEG), n: 19 + (i % 2) * 2, kind: "chip", v: 0.12 });
  });
  notes.push({ t: STAR[1], n: 12, kind: "box", v: 0.42 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: STAR[1] + 40 + i * 45, n: n + 12, kind: "box", v: 0.3 }));
  notes.push({ t: STAR[1] + 60, n: 24, kind: "bell", v: 0.2 });
  notes.push({ t: FALL[1], n: 24, kind: "bell", v: 0.34 });
  notes.push({ t: FALL[1] + 90, n: 31, kind: "chip", v: 0.16 });
  notes.push({ t: FALL[1] + 170, n: 28, kind: "chip", v: 0.12 });
  notes.push({ t: HOPON[0], n: 12, kind: "pluck", v: 0.3 });
  notes.push({ t: SLED[0], kind: "swish", v: 0.36 });
  {
    // しまの色ごとに：コインが、はじめてそのしまに入ったとき（ドレミファソラシド …）
    let last = -1;
    for (let t = SLED[0]; t <= SLED[1]; t += 8) {
      sledAt(t);
      const k = Math.floor((CX * NX + CY * NY) / SWD);
      if (k > last && k >= 0) {
        // 2 回目の赤（ド）は、すぐ前のピンク（高いド）と同じ高さなので、鳴らさない
        for (let q = last + 1; q <= k; q++) if (q < 17 && q !== 8) notes.push({ t, n: SCALE[q % 8] + 12 * Math.floor(q / 8), kind: "box", v: 0.34 });
        last = k;
      }
    }
    for (let k = 0; k < nPass; k++) {
      const h = HOPS[k];
      if (h) notes.push({ t: Math.round(lerp(PT0[k], PT0[k + 1], (h[0] + h[1]) / 2)), n: 12, kind: "pop", v: 0.34 });
      else if (k > 0) notes.push({ t: Math.round(PT0[k]), kind: "swish", v: 0.14 });
    }
  }
  notes.push({ t: SHINE[0] + 40, n: 24, kind: "bell", v: 0.24 });
  notes.push({ t: PUFF, kind: "swish", v: 0.5 });
  notes.push({ t: PUFF + 420, kind: "swish", v: 0.34 });
  [12, 11, 9, 7, 5, 4, 2, 0].forEach((n, i) => notes.push({ t: Math.round(FL0 + 120 + i * 110), n: n + 12, kind: "chip", v: 0.13 }));
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: FL0 + 980 + i * 50, n, kind: "box", v: 0.32 }));
  notes.push({ t: BYE[0] + 20, n: 12, kind: "pluck", v: 0.3 });
  notes.push({ t: BYE[0] + 240, n: 7, kind: "pluck", v: 0.22 });

  // しろの場所：星をなぞるとき（右半分は、ペン先の左に・左半分は右に。下のくぼみで、とびこえる）
  const SW_AT = STAR[0] + 5 * SEG;
  const START_X = SV[0] - REACH;
  const START_Y = Math.max(YMIN, SV[1] - 0.5 * CELL);
  const DONE_X = SV[0] + REACH;
  const DONE_Y = Math.max(YMIN + 4 * CELL, SV[1] - 0.5 * CELL);
  const sparkT = (k: number) => STAR[0] + k * 2 * SEG;
  const FLY = Math.hypot(W, H);
  // 出ていく向き（まん中から、さいごの場所の向き）
  const EL = Math.hypot(EX - W / 2, EY - H / 2) || 1;
  const EVX = (EX - W / 2) / EL;
  const EVY = (EY - H / 2) / EL;

  return {
    end: END,
    // カードの見本：星ができて、コインですべっているところ
    preview: 4450,
    notes,
    dispose() {
      for (const c of [RAIN, SNAP, ...SHIRO, ...CURLS]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= SHEEN[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      const TM = ctx.getTransform();

      // ── 紙 ──
      if (t < FL0) card(ctx, t);
      else {
        // まだ飛んでいない所は、絵を 1 回で
        let n = 0;
        for (const f of FLAKES) if (f.t0 > t) n++;
        if (n) {
          ctx.save();
          if (n < FLAKES.length) {
            ctx.beginPath();
            for (const f of FLAKES) if (f.t0 > t) ctx.rect(f.i * fw, f.j * fh, fw, fh);
            ctx.clip();
          }
          ctx.drawImage(SNAP, 0, 0, W, H);
          ctx.restore();
        }
        // 飛んでいるかけら
        if (t < FLAST + FLIGHT) {
          for (const f of FLAKES) {
            const e = (t - f.t0) / FLIGHT;
            if (e < 0 || e >= 1) continue;
            const dist = FLY * (0.12 * e + 0.95 * e * e);
            const sw = Math.sin(f.ph + e * 7) * f.sway * FLY * e;
            const px = f.x + f.dx * dist - f.dy * sw;
            const py = f.y + f.dy * dist + f.dx * sw;
            const sc = 1 + 0.32 * Math.sin(Math.PI * Math.min(1, e * 1.6));
            const cf = Math.cos(f.fl * Math.PI * e);
            const th = f.ax * Math.min(1, e * 3) + f.tw * e;
            const ca = Math.cos(th);
            const sa = Math.sin(th);
            // 回して（th）、たて軸で裏返す（cf）
            const a = ca * sc * cf;
            const b = sa * sc * cf;
            const c = -sa * sc;
            const d = ca * sc;
            ctx.globalAlpha = 1 - smooth((e - 0.62) / 0.38);
            if (e < 0.45) {
              // 下のページに落ちる、かげ
              const lift = Math.sin(Math.PI * Math.min(1, e / 0.45)) * S * 0.03;
              ctx.setTransform(TM.a * a, TM.d * b, TM.a * c, TM.d * d, TM.a * (px + lift * 0.5) + TM.e, TM.d * (py + lift) + TM.f);
              ctx.fillStyle = inkA(0.1 * (1 - e / 0.45));
              ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
            }
            ctx.setTransform(TM.a * a, TM.d * b, TM.a * c, TM.d * d, TM.a * px + TM.e, TM.d * py + TM.f);
            if (cf >= 0) ctx.drawImage(SNAP, f.sx, f.sy, f.sw, f.sh, -fw / 2, -fh / 2, fw, fh);
            else {
              ctx.fillStyle = BACK;
              ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
            }
            const dk = 1 - Math.abs(cf);
            if (dk > 0.08) {
              ctx.fillStyle = inkA(0.16 * dk);
              ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
            }
          }
          ctx.setTransform(TM);
          ctx.globalAlpha = 1;
        }
      }

      // ── 星ができたときの、きらり ──
      if (!mini) {
        for (let k = 0; k < 5; k++) {
          const u = span(t, sparkT(k) - 20, sparkT(k) + 380);
          if (u <= 0 || u >= 1) continue;
          ctx.fillStyle = `rgba(255,255,255,${(0.95 * (1 - u)).toFixed(3)})`;
          twinkle(ctx, SV[k * 4], SV[k * 4 + 1], W1 * (0.6 + 1.4 * Math.sin(Math.PI * u)));
        }
        const y2 = span(t, YAY[0] - 20, YAY[0] + 520);
        if (y2 > 0 && y2 < 1)
          for (let k = 0; k < 5; k++) {
            const a = -Math.PI / 2 + (k * TAU) / 5;
            const r = RS * (1.08 + 0.18 * easeOut(y2, 2));
            ctx.fillStyle = dyes[(k * 3) % 8];
            ctx.globalAlpha = 1 - y2;
            twinkle(ctx, SX + Math.cos(a) * r, SY + Math.sin(a) * r, W1 * 0.9 * Math.sin(Math.PI * y2) + 1);
          }
        ctx.globalAlpha = 1;
      }
      // 白い星が、きらり（光の帯が、星の上を通る）
      const sn = span(t, SHINE[0], SHINE[1]);
      if (sn > 0 && sn < 1 && t < FL0 + 200) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(SV[0], SV[1]);
        for (let k = 1; k < NSEG; k++) ctx.lineTo(SV[k * 2], SV[k * 2 + 1]);
        ctx.closePath();
        ctx.clip();
        const bw = RS * 0.5;
        const pos = lerp(SX - RS * 1.6, SX + RS * 1.6, easeInOut(sn));
        const g = ctx.createLinearGradient(pos - bw, SY - bw, pos + bw, SY + bw);
        g.addColorStop(0, "rgba(255,240,180,0)");
        g.addColorStop(0.5, `rgba(255,240,180,${(0.7 * Math.sin(Math.PI * sn)).toFixed(3)})`);
        g.addColorStop(1, "rgba(255,240,180,0)");
        ctx.fillStyle = g;
        ctx.fillRect(SX - RS * 1.2, SY - RS * 1.2, RS * 2.4, RS * 2.4);
        ctx.restore();
        if (!mini) {
          ctx.fillStyle = `rgba(255,255,255,${(1 - sn).toFixed(3)})`;
          twinkle(ctx, SV[0], SV[1] - W1 * 0.2, W1 * 1.8 * Math.sin(Math.PI * sn));
          ctx.fillStyle = `rgba(255,230,140,${(1 - sn).toFixed(3)})`;
          twinkle(ctx, SV[4] + W1 * 0.2, SV[5], W1 * 1.1 * Math.sin(Math.PI * Math.min(1, sn * 1.4)));
        }
      }

      // ── けずりかす ──
      if (!mini && t < SLED[1] + 1200) drawBits(ctx, t);

      // ── コイン ──
      let onCoin = false;
      if (t > FALL[0] && t < BYE[1]) {
        if (t < FALL[1]) {
          // くるくる回りながら、落ちてくる
          const u = span(t, FALL[0], FALL[1]);
          coin(ctx, TP[0], TP[1], H * 0.75 * (1 - u * u), Math.abs(Math.cos(u * 9)), u * 3, smooth(u * 4));
        } else if (t < SLED[0]) {
          // ちゃりーん（ゆれながら、ねる）
          const s = (t - FALL[1]) / 300;
          const sq = s < 1 ? 1 - 0.45 * Math.abs(Math.cos(s * 13)) * (1 - s) : 1;
          coin(ctx, TP[0], TP[1], Math.max(0, Math.sin(s * Math.PI * 1.5) * (1 - s)) * RC * 0.25, sq, 0);
          onCoin = t >= HOPON[1];
        } else if (t < BYE[0]) {
          sledAt(t);
          // すべった向きの、うごきの線
          if (CV > 0.15 && !mini) {
            ctx.strokeStyle = "rgba(255,255,255,0.8)";
            ctx.lineWidth = Math.max(1.2, S * 0.006);
            ctx.lineCap = "round";
            ctx.beginPath();
            for (let j = -1; j <= 1; j++) {
              const ox = CX - CVX * RC * 1.15 - CVY * RC * 0.55 * j;
              const oy = CY - CZ - CVY * RC * 1.15 + CVX * RC * 0.55 * j;
              const l = Math.min(RC * 1.4, CV * 60) * (j ? 0.7 : 1);
              ctx.moveTo(ox, oy);
              ctx.lineTo(ox - CVX * l, oy - CVY * l);
            }
            ctx.stroke();
          }
          coin(ctx, CX, CY, CZ, 1, ((t - SLED[0]) / 1000) * 5 * (CVX >= 0 ? 1 : -1));
          onCoin = true;
        } else {
          // すべって、出ていく
          const u = span(t, BYE[0], BYE[1]);
          const d = FLY * 0.75 * u * u;
          coin(ctx, EX + EVX * d, EY + EVY * d, 0, 1, u * 4);
          onCoin = true;
        }
      }

      // ── しろ ──
      if (t > ENTER[0] && t < BYE[1]) {
        const tk = Math.floor(t / 110) % 2;
        if (t < ENTER[1]) {
          // 上から落ちてくる
          const u = span(t, ENTER[0], ENTER[1]);
          shiro(ctx, 3, START_X, lerp(-4 * CELL, START_Y, u * u), 1);
        } else if (t < STAR[0] + 10) {
          const s = t - ENTER[1];
          shiro(ctx, 2, START_X, START_Y, 1, 0, s < 90 ? 0.86 : 1);
          pen(ctx, START_X + HANDX, START_Y + HANDY, SV[0], SV[1]);
        } else if (t < STAR[1]) {
          starTip(t);
          const sw = span(t, SW_AT - 40, SW_AT + 120);
          if (sw > 0 && sw < 1) {
            // ペンの上を、とびこえて、反対がわへ
            shiro(ctx, 3, lerp(TX - REACH, TX + REACH, smooth(sw)), Math.max(YMIN, TY - 0.5 * CELL) - Math.sin(Math.PI * sw) * CELL * 9, sw < 0.5 ? 1 : -1);
          } else {
            const flip = sw < 0.5 ? 1 : -1;
            const x = TX - REACH * flip;
            const y = Math.max(YMIN, TY - 0.5 * CELL) - Math.abs(Math.sin(t / 70)) * CELL * 0.7;
            shiro(ctx, tk, x, y, flip);
            pen(ctx, x + HANDX * flip, y + HANDY, TX, TY);
          }
        } else if (t < HOPON[0]) {
          // ばんざい
          const s = t - STAR[1];
          const h = Math.abs(Math.sin((s / 340) * Math.PI)) * (s > 60 ? 1 : 0);
          shiro(ctx, 4 + (Math.floor(t / 170) % 2), DONE_X, DONE_Y - h * CELL * 4, -1);
        } else if (t < HOPON[1]) {
          // コインへ、とびのる
          const u = span(t, HOPON[0], HOPON[1]);
          const tx = TP[0];
          const ty = TP[1] + FOOT;
          // 弧の高さは、頭が画面の上に出ないくらいまで
          const arc = Math.max(CELL * 4, Math.min(S * 0.16, Math.min(DONE_Y, ty) - YMIN + CELL * 6));
          shiro(ctx, 3, lerp(DONE_X, tx, u), lerp(DONE_Y, ty, u) - 4 * u * (1 - u) * arc, tx < DONE_X ? -1 : 1);
        } else if (onCoin) {
          let x = TP[0];
          let y = TP[1] + FOOT;
          let flip = 1;
          let rot = 0;
          let pose = 7 - tk;
          let sq = 1;
          if (t < SLED[0]) {
            sq = t - HOPON[1] < 90 ? 0.86 : 1;
            pose = 2;
          } else if (t < BYE[0]) {
            sledAt(t);
            x = CX;
            y = CY - CZ + FOOT;
            flip = port ? (CVX >= 0 ? 1 : -1) : 1;
            rot = (port ? CVX : -CVY) * Math.min(0.11, CV * 0.03);
            if (CZ > 0) pose = 3;
            if (t >= SLED[1]) {
              // すって、ふーっ
              flip = EX < W / 2 ? 1 : -1;
              const s = t - SLED[1];
              pose = s < 60 ? 2 : 7 - tk;
              sq = s < 60 ? 0.9 : 1;
              if (t > BLOW[0] && t < PUFF) {
                pose = 2;
                sq = 1 + 0.07 * span(t, BLOW[0], PUFF);
              } else if (t >= PUFF && t < BLOW[1]) pose = 6;
              else if (t >= BLOW[1]) pose = 4 + (Math.floor(t / 170) % 2);
            }
          } else {
            const u = span(t, BYE[0], BYE[1]);
            const d = FLY * 0.75 * u * u;
            x = EX + EVX * d;
            y = EY + FOOT + EVY * d;
            flip = EVX >= 0 ? 1 : -1;
            pose = 4 + (Math.floor(t / 150) % 2);
          }
          shiro(ctx, pose, x, y, flip, rot, sq);
          // ふーっ（風の線と、小さな風のつぶ）：白い線に、うすい青のふち
          const bu = span(t, PUFF, BLOW[1] + 260);
          if (bu > 0 && bu < 1 && !mini) {
            const mx = x + flip * 8.5 * CELL;
            const my = y - 9 * CELL;
            const dx = W / 2 - mx;
            const dy = H * 0.42 - my;
            const dl = Math.hypot(dx, dy) || 1;
            const ux = dx / dl;
            const uy = dy / dl;
            const al = 1 - smooth((bu - 0.6) / 0.4);
            const LW = Math.max(1.6, CELL * 1.15);
            const wind = (j: number) => {
              const a0 = bu * 1.5 - 0.3 - Math.abs(j) * 0.1;
              const a1 = a0 + 0.42;
              ctx.beginPath();
              for (let q = 0; q <= 10; q++) {
                const dd = clamp01(lerp(Math.max(0, a0), Math.max(0, a1), q / 10)) * S * 0.62;
                const off = j * (CELL * 2.5 + dd * 0.26) + Math.sin(dd / (S * 0.05) + j * 1.7) * CELL * 1.5;
                const px = mx + ux * dd - uy * off;
                const py = my + uy * dd + ux * off;
                if (q) ctx.lineTo(px, py);
                else ctx.moveTo(px, py);
              }
            };
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            for (let j = -1; j <= 1; j++) {
              wind(j);
              ctx.strokeStyle = `rgba(80,110,190,${(0.55 * al).toFixed(3)})`;
              ctx.lineWidth = LW + 2.2;
              ctx.stroke();
              ctx.strokeStyle = `rgba(255,255,255,${(0.95 * al).toFixed(3)})`;
              ctx.lineWidth = LW;
              ctx.stroke();
            }
            for (let k = 0; k < 5; k++) {
              const dd = S * 0.62 * clamp01(bu * 1.3 - k * 0.09);
              if (dd <= 0) continue;
              const off = (k - 2) * CELL * 2.2 + (dd * (k - 2)) / 9;
              const r = CELL * (0.9 + 0.35 * (k % 3)) * (1 - 0.5 * bu);
              ctx.beginPath();
              ctx.arc(mx + ux * dd - uy * off, my + uy * dd + ux * off, r, 0, TAU);
              ctx.fillStyle = `rgba(255,255,255,${(0.95 * al).toFixed(3)})`;
              ctx.fill();
              ctx.strokeStyle = `rgba(80,110,190,${(0.5 * al).toFixed(3)})`;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }
        }
      }
    },
  };
};
