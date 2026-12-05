/*
 * おまけの演出「あぶりだし」：画面いっぱいの白紙に、しろが、紙で作った小さなおひさまを持ってくる。
 * ぽーんと上へなげると、おひさまが、ぽっと光って、紙の上をゆっくり行ったり来たり（あたたかい光の輪）。
 * あたたまった所から、かくれていた絵が、うすい茶色 → こい茶色に、じわじわ出てくる（手をふるしろと、「ありがとう」の字。ハート・星・音ぷ）。
 * 絵ができると、茶色の線から、8 色の水彩が、じわっとにじみだす（赤＝ド … ピンク＝高いド）。
 * おひさまが、しろの手にもどると、しろはおひさまにつかまって、ふわっと上へ。あたためられた紙は、
 * おひさまが通った所から、小さなかけらになって、ゆらゆら舞い上がっていく（下のページが見える）。
 * v0.47.0（2026-12-05 ユーザー「17 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜650：しろが、おひさまを頭の上に持って、左からぴょんぴょん来る
 * - 700〜1040：おひさまを、ぽーんと上へ（ぽっと光る）。1040〜3250：おひさまが、紙の上を 3 回、行ったり来たり
 *   （たて長は、上・まん中・字の行。横長は、しろの絵の上・下と、字の行）。しろは、下でおひさまを追いかける
 * - あたたまった所は、紙が少しクリーム色に（少しこげめのようなむら）。線は、あたたまってから 1 秒くらいで、こい茶色に（字は、左から順に出てくる）
 * - 3150〜：線から、8 色が順ににじみだす（「あ」赤・「り」オレンジ・「が」黄・「と」緑・「う」水色・音ぷ 青・星 むらさき・ハートとほっぺ ピンク）
 * - 3250〜3650：おひさまが、上のまん中へ。4450〜4900：しろの手にもどってくる
 * - 5000〜6500：しろが、おひさまにつかまって、だんだん速く上へ。紙は、おひさまが通る少し前から、かけらになって、ゆらゆら回りながら上へ
 *   （まん中から横のはしへ、少しずつおくれて）。7000 で終わり
 *
 * 作り：
 * - かくれた絵は、手で決めた線（M・L・Q・C の道。しろ・字・ハートなど）。毎こま、1 本の Path2D を 3 回なぞるだけ（にじみ・線・しん）
 * - 紙のあたたまり・線の出方・水彩は、4〜8px のます目で数えて（ます目ごとに、あたたまる時刻を、はじめに 1 回だけ数えておく。
 *   なめらかに変わるので、1 つおきのます目で数えて、あいだはまん中の値）、
 *   小さなキャンバス 2 まいにして、画面の大きさに広げて置く（広げるときにぼけるので、ふちがやわらかい）。
 *   1 まいは紙の色（下）、もう 1 まいは「まだあたたまっていない所」をかくす同じ色の紙（線の上）
 * - 水彩は、色ごとに、線からの道のり（色の線のまわりのます目だけ。いちばん近い線の上の点を、となりのます目からもらって広げる）を、はじめに 1 回数えておいて、
 *   毎こまは、広がった半径とくらべるだけ（ふちが少しこい・むら・ざらつき。重なった所は、絵の具のように色をかけ合わせる）
 * - 紙のざらつき（grainOver）は、毎こまだと重いので使わない（ます目のむらと、絵の具のざらつきだけ）
 * - さいごに舞い上がるかけらは、できあがった紙の絵を 1 まい描いておいて（make のときに 1 回。画面 1 まい分まで）、
 *   そこから四角く切り出して置く（切り出す所は、いつも整数の点。Safari がおそくならないように）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、紙のむら・かけらの動きが変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, fbm, hash, hexRgb, lerp, rng, SCALE, smooth, span } from "./util";

const END = 7000;
const IN: [number, number] = [150, 650]; // しろが、おひさまを持って来る
const TOSS: [number, number] = [700, 1040]; // おひさまを、ぽーんと上へ
const SWEEP: [number, number] = [1040, 3250]; // おひさまが、紙の上を行ったり来たり
const WARM_LEN = 520; // 紙が、クリーム色になるまで
const REV_LAG = 120; // あたたまってから、線が出はじめるまで
const REV_LEN = 950; // 線が、うすい茶色から、こい茶色になるまで
const BLOOM0 = 3150; // 色がにじみはじめる（ドから）
const BLOOM_GAP = 150;
const GROW = 1000; // 1 色が広がりきるまで
const TOP: [number, number] = [3250, 3650]; // おひさまが、上のまん中へ
const BACK: [number, number] = [4450, 4900]; // おひさまが、しろの手にもどる
const UP: [number, number] = [5000, 6500]; // しろが、おひさまにつかまって上へ（紙は、おひさまが通った所から、かけらになって舞い上がる）
const FL0 = UP[0];
const LEAD = 0.08; // おひさまより少し先（画面の高さの割合）から、舞いはじめる
const SIDE = 300; // まん中から横のはしまでの、おくれ
const FLIGHT = 1000; // 1 まいが舞っている長さ
const TAU = Math.PI * 2;
const INK = "#1f2547";
const TOAST = "#f3d7aa"; // あたたまった紙（クリーム色）
const BROWN: [number, number, number] = [140, 74, 28]; // あぶりだしの線（こげ茶）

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
/** 0・1 歩く・2 立つ・3 とぶ・4・5 ばんざい（おひさまを持つ）・6 立つ（しっぽがはためく） */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...JUMP],
  [...HEAD, ...YAY_A, ...LEGS],
  [...HEAD, ...YAY_B, ...LEGS],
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

// ── かくれた絵の線（M・L・Q・C だけの道。数は、それぞれの箱の中の位置）──
/** 道の 1 こま：[種類（0 M・1 L・2 Q・3 C）, 点 …] */
type Seg = number[];
const parse = (d: string): Seg[] => {
  const out: Seg[] = [];
  const re = /([MLQC])([^MLQC]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const k = "MLQC".indexOf(m[1]);
    const n = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const per = [2, 2, 4, 6][k];
    for (let i = 0; i + per <= n.length; i += per) out.push([k === 0 && i > 0 ? 1 : k, ...n.slice(i, i + per)]);
  }
  return out;
};
/** まる（cx, cy, r）の道 */
const ring = (cx: number, cy: number, r: number) => {
  const q = r * 0.5523;
  return `M${cx} ${cy - r}C${cx + q} ${cy - r} ${cx + r} ${cy - q} ${cx + r} ${cy}C${cx + r} ${cy + q} ${cx + q} ${cy + r} ${cx} ${cy + r}C${cx - q} ${cy + r} ${cx - r} ${cy + q} ${cx - r} ${cy}C${cx - r} ${cy - q} ${cx - q} ${cy - r} ${cx} ${cy - r}`;
};
/** 5 つのとがりの星（100 × 100 の中） */
const starPath = () => {
  let d = "";
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI / 2 + ((i % 10) * Math.PI) / 5;
    const r = i % 2 ? 19 : 44;
    d += `${i ? "L" : "M"}${(50 + Math.cos(a) * r).toFixed(1)} ${(54 + Math.sin(a) * r).toFixed(1)}`;
  }
  return d;
};
/** 「ありがとう」の字（100 × 100 の中。書き順の 1 画ずつ） */
const KANA: string[][] = [
  ["M24 27C40 27 58 25 73 22", "M44 9C42 34 43 62 52 85", "M70 41C64 58 48 80 32 82C18 84 18 66 34 60C54 52 84 54 87 70C89 83 76 91 62 93"],
  ["M30 16C27 32 26 50 31 63C33 58 37 52 41 46", "M62 14C71 28 74 48 69 66C64 82 52 91 38 96"],
  ["M14 40C30 39 50 34 62 35C73 36 74 50 70 64C66 78 60 88 52 86C49 85 46 82 43 78", "M38 17C37 44 31 66 19 86", "M74 32C80 41 84 51 86 62", "M80 9L84 20", "M90 6L94 17"],
  ["M38 15C40 28 43 38 48 46", "M72 30C56 38 30 52 30 70C30 88 52 90 78 87"],
  ["M34 12C44 15 54 17 62 18", "M26 44C38 38 58 32 70 42C82 56 68 82 40 94"],
];
/** 手をふるしろ（100 × 112 の中）。ほっぺだけ、ハートと同じピンクににじむ */
const SHIRO_LINES = [
  // からだ（紙。右上の角が少し折れている）
  "M30 18L66 18L78 30L78 88C78 94 75 97 69 97L31 97C25 97 22 94 22 88L22 26C22 21 25 18 30 18",
  "M66 18L66 30L78 30",
  // バンダナ（おでこの帯と、左に結んだはし）
  "M22 33C40 31 60 31 78 33",
  "M22 44C40 42 60 42 78 44",
  "M22 37C14 30 8 30 3 33C9 37 15 40 22 41",
  "M22 41C14 45 9 50 7 56C14 52 19 48 23 45",
  // 目・口
  "M42 54L42 60",
  "M59 54L59 60",
  "M45 66C48 70 53 70 56 66",
  // 手をふる（右手を上げて）・左手・足
  "M78 62C86 58 91 52 92 45",
  ring(93, 40, 4.5),
  "M101 30C105 35 105 43 101 48",
  "M107 25C113 33 113 46 107 53",
  "M22 64C16 68 13 74 12 80",
  "M38 97L38 106L33 106",
  "M62 97L62 106L67 106",
];
const CHEEKS = [ring(35, 62, 3.2), ring(66, 62, 3.2)];
const HEART = ["M50 34C50 20 30 14 22 28C14 42 34 60 50 74C66 60 86 42 78 28C70 14 50 20 50 34"];
const STAR = [starPath()];
const NOTE = [ring(36, 78, 9), ring(36, 78, 4), "M45 76L45 18", "M45 18C54 26 68 32 69 50"];

/** 絵の置き方（たて長・横長）。箱の大きさと、部品ごとの [左上 x, y, 大きさ]（字・ハートなどは 100 の箱を、その大きさに） */
type Layout = { bw: number; bh: number; shiro: [number, number, number]; kana: [number, number, number][]; heart: [number, number, number]; star: [number, number, number]; note: [number, number, number]; path: number[] };
const TALL: Layout = {
  bw: 122,
  bh: 152,
  shiro: [10, 0, 0.98],
  kana: [0, 1, 2, 3, 4].map((i) => [2 + i * 24, 126, 22] as [number, number, number]),
  heart: [-2, 4, 20],
  star: [100, 64, 18],
  note: [104, 0, 18],
  // おひさまの道（箱の中の点。上 → まん中 → 字の行）
  path: [-14, 30, 20, 16, 60, 14, 100, 20, 132, 40, 112, 76, 70, 84, 30, 78, -6, 96, -10, 124, 10, 138, 60, 136, 110, 138, 136, 128],
};
const WIDE: Layout = {
  bw: 252,
  bh: 112,
  shiro: [0, 0, 1],
  kana: [0, 1, 2, 3, 4].map((i) => [114 + i * 27.5, 42, 26] as [number, number, number]),
  heart: [218, 2, 22],
  star: [128, 6, 18],
  note: [102, 70, 18],
  // しろの絵の上 → 下 → 字の行（左から右へ）
  path: [-16, 26, 20, 10, 64, 8, 104, 22, 112, 58, 80, 96, 36, 100, 0, 84, 30, 60, 90, 58, 130, 54, 180, 56, 230, 54, 270, 50],
};

/** 色のにじみ 1 つ：色・はじまる時刻・広がりきる半径・ます目の箱（x0, y0, はば, 高さ）と、線からの道のり・きらりの場所 */
type Bloom = { k: number; t0: number; rb: number; x0: number; y0: number; bw: number; bh: number; d: Float32Array; cx: number; cy: number };
/** 舞い上がるかけら：ます目の場所・まん中・絵から切り出す所（整数）・舞いはじめる時刻・ゆれ・回る・裏返る・横へ */
type Flake = { i: number; j: number; x: number; y: number; sx: number; sy: number; sw: number; sh: number; t0: number; sway: number; ph: number; rot: number; fl: number; dx: number };

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 71) * 7351 + 389);

  // ── 1. しろ（ドット絵）と、おひさまの大きさ ──
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.0125 : 0.0105) * dpr));
  const CELL = cellPx / dpr;
  const SH = 19 * CELL; // しろの高さ
  const SR = Math.max(mini ? 6 : 9, S * (mini ? 0.075 : 0.058)); // おひさまの丸の半径
  const RAY = SR * 1.62; // 光の先まで

  // ── 2. 絵の置き方 ──
  const tall = H >= W * 1.05;
  const L = tall ? TALL : WIDE;
  const bandB = SH + CELL * 4 + (tall ? H * 0.02 : 0); // 下の、しろの通る所
  const padT = Math.max(RAY * 1.2, H * (tall ? 0.06 : 0.05));
  const availW = W * (mini ? 0.9 : tall ? 0.86 : 0.84);
  const availH = H - padT - bandB - H * 0.02;
  const K = Math.max(0.2, Math.min(availW / L.bw, availH / L.bh)); // 1 の大きさ（px）
  const OX = (W - L.bw * K) / 2;
  const OY = padT + Math.max(0, (availH - L.bh * K) / 2);
  const LW = Math.max(mini ? 1.1 : 1.6, K * (mini ? 2.6 : 2.3)); // 線のはば
  const FY = H - CELL * 3 - (tall ? H * 0.02 : 0); // しろの足の高さ

  // 部品を、画面の点に（道を Path2D に足す・色の部品は、線の上の点も）
  const LINES = new Path2D();
  const seeds: number[][] = Array.from({ length: 8 }, () => []); // 色ごとの、線の上の点
  const centers: number[][] = Array.from({ length: 8 }, () => []);
  const STEP = mini ? 3 : 2.5;
  // 線のある所（かくす紙は、ここだけに置く）
  let LX0 = W;
  let LY0 = H;
  let LX1 = 0;
  let LY1 = 0;
  const place = (paths: string[], ox: number, oy: number, k: number, g: number) => {
    const X = (v: number) => {
      const x = OX + (ox + v * k) * K;
      LX0 = Math.min(LX0, x);
      LX1 = Math.max(LX1, x);
      return x;
    };
    const Y = (v: number) => {
      const y = OY + (oy + v * k) * K;
      LY0 = Math.min(LY0, y);
      LY1 = Math.max(LY1, y);
      return y;
    };
    for (const d of paths) {
      let cx = 0;
      let cy = 0;
      for (const s of parse(d)) {
        const n = s.length;
        const ex = X(s[n - 2]);
        const ey = Y(s[n - 1]);
        if (s[0] === 0) LINES.moveTo(ex, ey);
        else if (s[0] === 1) LINES.lineTo(ex, ey);
        else if (s[0] === 2) LINES.quadraticCurveTo(X(s[1]), Y(s[2]), ex, ey);
        else LINES.bezierCurveTo(X(s[1]), Y(s[2]), X(s[3]), Y(s[4]), ex, ey);
        if (g >= 0 && s[0] !== 0) {
          // 線の上の点（色がにじみだす所）
          const p = s.slice(1).map((v, i) => (i % 2 ? Y(v) : X(v)));
          const len = Math.hypot(ex - cx, ey - cy) + (s[0] >= 2 ? Math.hypot(p[0] - cx, p[1] - cy) : 0);
          const ns = Math.max(2, Math.ceil(len / STEP));
          for (let q = 0; q <= ns; q++) {
            const u = q / ns;
            const m = 1 - u;
            let x: number;
            let y: number;
            if (s[0] === 1) {
              x = lerp(cx, ex, u);
              y = lerp(cy, ey, u);
            } else if (s[0] === 2) {
              x = m * m * cx + 2 * m * u * p[0] + u * u * ex;
              y = m * m * cy + 2 * m * u * p[1] + u * u * ey;
            } else {
              x = m * m * m * cx + 3 * m * m * u * p[0] + 3 * m * u * u * p[2] + u * u * u * ex;
              y = m * m * m * cy + 3 * m * m * u * p[1] + 3 * m * u * u * p[3] + u * u * u * ey;
            }
            seeds[g].push(x, y);
          }
        }
        cx = ex;
        cy = ey;
      }
    }
    if (g >= 0) centers[g].push(X(50), Y(50));
  };
  const [sx0, sy0, sk] = L.shiro;
  place(SHIRO_LINES, sx0, sy0, sk, -1);
  place(CHEEKS, sx0, sy0, sk, 7);
  L.kana.forEach(([x, y, s], i) => place(KANA[i], x, y, s / 100, i));
  place(NOTE, L.note[0], L.note[1], L.note[2] / 100, 5);
  place(STAR, L.star[0], L.star[1], L.star[2] / 100, 6);
  place(HEART, L.heart[0], L.heart[1], L.heart[2] / 100, 7);
  const KS = L.kana[0][2] * K; // 字の大きさ（px）

  // ── 3. おひさまの道（Catmull-Rom でなめらかに。道のりで、同じ速さに）──
  const WP: number[] = [];
  for (let i = 0; i < L.path.length; i += 2) WP.push(OX + L.path[i] * K, OY + L.path[i + 1] * K);
  // 画面の外に出すぎないように
  for (let i = 0; i < WP.length; i += 2) {
    WP[i] = Math.min(W - RAY * 0.9, Math.max(RAY * 0.9, WP[i]));
    WP[i + 1] = Math.min(H - bandB, Math.max(RAY, WP[i + 1]));
  }
  const NPW = WP.length / 2;
  const PP: number[] = []; // こまかい点
  for (let i = 0; i < NPW - 1; i++) {
    const g = (j: number) => Math.min(NPW - 1, Math.max(0, j)) * 2;
    const a = g(i - 1);
    const b = g(i);
    const c = g(i + 1);
    const d = g(i + 2);
    for (let q = 0; q < 16; q++) {
      const u = q / 16;
      const u2 = u * u;
      const u3 = u2 * u;
      for (let z = 0; z < 2; z++) PP.push(0.5 * (2 * WP[b + z] + (-WP[a + z] + WP[c + z]) * u + (2 * WP[a + z] - 5 * WP[b + z] + 4 * WP[c + z] - WP[d + z]) * u2 + (-WP[a + z] + 3 * WP[b + z] - 3 * WP[c + z] + WP[d + z]) * u3));
    }
  }
  PP.push(WP[(NPW - 1) * 2], WP[(NPW - 1) * 2 + 1]);
  const NP = PP.length / 2;
  const AL = new Float64Array(NP);
  for (let i = 1; i < NP; i++) AL[i] = AL[i - 1] + Math.hypot(PP[i * 2] - PP[i * 2 - 2], PP[i * 2 + 1] - PP[i * 2 - 1]);
  const PLEN = AL[NP - 1] || 1;
  /** 道の上の、道のり u（0〜1）の点 */
  const pathAt = (u: number): [number, number] => {
    const L0 = clamp01(u) * PLEN;
    let lo = 0;
    let hi = NP - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (AL[mid] <= L0) lo = mid;
      else hi = mid;
    }
    const f = (L0 - AL[lo]) / Math.max(1e-6, AL[hi] - AL[lo]);
    return [lerp(PP[lo * 2], PP[hi * 2], f), lerp(PP[lo * 2 + 1], PP[hi * 2 + 1], f)];
  };
  const sweepU = (t: number) => {
    const s = span(t, SWEEP[0], SWEEP[1]);
    return lerp(s, easeInOut(s), 0.4);
  };

  // ── 4. しろの場所（下で、おひさまを追いかける）と、おひさまの場所 ──
  const MARG = 9 * CELL + 4;
  const X0 = Math.max(MARG, Math.min(W * 0.3, WP[0] + RAY)); // なげる所
  const TOPX = W / 2;
  const TOPY = Math.max(RAY * 1.15, Math.min(OY * 0.5, H * 0.12));
  const clampX = (x: number) => Math.min(W - MARG, Math.max(MARG, x));
  const HY = FY - SH - SR * 0.85; // しろが持っているときの、おひさまの高さ
  /** しろの x（おひさまの少しあとを追う） */
  const shiroX = (t: number): number => {
    if (t < IN[1]) return lerp(-MARG, X0, easeOut(span(t, IN[0], IN[1]), 1.6));
    if (t < SWEEP[0] + 300) return X0;
    if (t < BACK[1]) {
      const s = span(t, SWEEP[0] + 300, SWEEP[0] + 700);
      return lerp(X0, clampX(sunAt(t - 300)[0]), smooth(s));
    }
    return clampX(TOPX);
  };
  /** しろ（足の所）が、おひさまと上へ（だんだん速く） */
  const RT = FY + SH + SR * 3;
  const UPK = 1.7;
  const upAt = (t: number): [number, number] => {
    const u = span(t, UP[0], UP[1]);
    return [clampX(TOPX) + Math.sin(u * Math.PI * 2) * S * 0.04 * u, FY - RT * u ** UPK];
  };
  /** おひさまの場所（持ってくる・なげる・道・上・もどる・しろと上へ） */
  function sunAt(t: number): [number, number] {
    if (t < TOSS[0]) {
      const x = t < IN[1] ? lerp(-MARG, X0, easeOut(span(t, IN[0], IN[1]), 1.6)) : X0;
      return [x, HY - Math.abs(Math.sin(t / 90)) * CELL * (t < IN[1] ? 3 : 0)];
    }
    if (t < SWEEP[0]) {
      const u = span(t, TOSS[0], TOSS[1]);
      const [px, py] = pathAt(0);
      return [lerp(X0, px, easeInOut(u)), lerp(HY, py, easeOut(u, 2.2)) - Math.sin(Math.PI * u) * S * 0.08];
    }
    if (t < TOP[0]) return pathAt(sweepU(t));
    if (t < BACK[0]) {
      const [ex, ey] = pathAt(1);
      const u = easeInOut(span(t, TOP[0], TOP[1]));
      const bob = Math.sin((t - TOP[0]) / 260) * S * 0.008;
      return [lerp(ex, TOPX, u), lerp(ey, TOPY, u) - Math.sin(Math.PI * u) * S * 0.05 + bob];
    }
    if (t < BACK[1]) {
      const u = span(t, BACK[0], BACK[1]);
      return [lerp(TOPX, clampX(TOPX), easeInOut(u)), lerp(TOPY, HY, u * u) - Math.sin(Math.PI * u) * S * 0.04];
    }
    if (t < UP[0]) return [clampX(TOPX), HY - Math.sin(Math.PI * span(t, BACK[1], UP[0])) * CELL * 1.5];
    const [x, y] = upAt(t);
    return [x, y - SH - SR * 0.85];
  }

  // ── 5. ます目（あたたまる時刻・むら・ざらつき）──
  const CS = Math.max(mini ? 3 : 4, Math.ceil(Math.max(W, H) / (mini ? 110 : 240)));
  const gw = Math.ceil(W / CS) + 2;
  const gh = Math.ceil(H / CS) + 2;
  const NC = gw * gh;
  const TW = new Float32Array(NC); // あたたまりはじめる時刻
  const NZ = new Float32Array(NC); // むら（-0.5〜0.5）
  const NZ2 = new Float32Array(NC); // こまかいむら（水彩のふちの、ぎざぎざ）
  const GR = new Float32Array(NC); // 絵の具のざらつき
  const RH = Math.max(S * 0.2, KS * 1.15); // おひさまの光で、すぐあたたまる半径
  const VD = (S * 0.22) / 1000; // あたたまりが広がる速さ（px / ミリ秒）
  {
    const NS = 72;
    const PX = new Float64Array(NS);
    const PY = new Float64Array(NS);
    const PT = new Float64Array(NS);
    for (let i = 0; i < NS; i++) {
      const t = lerp(SWEEP[0], SWEEP[1], i / (NS - 1));
      const [x, y] = pathAt(sweepU(t));
      PX[i] = x;
      PY[i] = y;
      PT[i] = t;
    }
    const sc = 1 / Math.max(60, S * 0.32);
    const ox = env.seed * 7.31;
    // あたたまる時刻（道のどこかで、光がとどく所 → いちばん早い時刻。時刻の順に見て、それより早くならなくなったら、やめる）
    const at = (x: number, y: number, nz: number) => {
      let best = SWEEP[1] - 260 + nz * 300;
      for (let i = 0; i < NS; i++) {
        if (PT[i] >= best) break;
        const d = Math.hypot(x - PX[i], y - PY[i]) * (1 + nz * 0.5);
        const tt = PT[i] + Math.max(0, d - RH) / VD;
        if (tt < best) best = tt;
      }
      return best;
    };
    // むらと、あたたまる時刻は、なめらかに変わるので、1 つおきのます目で数えて、あいだはまん中の値に
    for (let gy = 0; gy < gh; gy += 2)
      for (let gx = 0; gx < gw; gx += 2) {
        const c = gy * gw + gx;
        const x = gx * CS;
        const y = gy * CS;
        const nz = fbm(x * sc + ox, y * sc + 3.1) - 0.5;
        NZ[c] = nz;
        NZ2[c] = fbm(x * sc * 4.3 + 11.7, y * sc * 4.3 + ox) - 0.5;
        TW[c] = at(x, y, nz);
      }
    for (const A of [NZ, NZ2, TW]) {
      for (let gy = 0; gy < gh; gy += 2)
        for (let gx = 1; gx < gw; gx += 2) {
          const c = gy * gw + gx;
          A[c] = gx + 1 < gw ? (A[c - 1] + A[c + 1]) / 2 : A[c - 1];
        }
      for (let gy = 1; gy < gh; gy += 2)
        for (let gx = 0; gx < gw; gx++) {
          const c = gy * gw + gx;
          A[c] = gy + 1 < gh ? (A[c - gw] + A[c + gw]) / 2 : A[c - gw];
        }
    }
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) GR[gy * gw + gx] = mini ? 1 : 0.88 + 0.24 * hash(gx * 7 + 3, gy * 13 + env.seed);
  }

  // ── 6. 色のにじみ（色ごとに、線のまわりの、ます目の道のり）──
  const BLOOMS: Bloom[] = [];
  for (let k = 0; k < 8; k++) {
    const P = seeds[k];
    if (!P.length) continue;
    const rb = k < 5 ? KS * 0.6 : Math.max(KS * 0.45, (k === 7 ? L.heart[2] : k === 6 ? L.star[2] : L.note[2]) * K * 0.5);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < P.length; i += 2) {
      x0 = Math.min(x0, P[i]);
      x1 = Math.max(x1, P[i]);
      y0 = Math.min(y0, P[i + 1]);
      y1 = Math.max(y1, P[i + 1]);
    }
    const m = rb * 1.6 + CS * 2;
    const bx0 = Math.max(0, Math.floor((x0 - m) / CS));
    const by0 = Math.max(0, Math.floor((y0 - m) / CS));
    const bx1 = Math.min(gw - 1, Math.ceil((x1 + m) / CS));
    const by1 = Math.min(gh - 1, Math.ceil((y1 + m) / CS));
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;
    // ます目ごとに、いちばん近い線の上の点を覚えて、まわりへ 2 回なでて広げる（近い点を、となりからもらう。道のりは、本当の長さ）
    const d = new Float32Array(bw * bh).fill(1e9);
    const nx = new Float32Array(bw * bh);
    const ny = new Float32Array(bw * bh);
    for (let i = 0; i < P.length; i += 2) {
      const gx = Math.round(P[i] / CS) - bx0;
      const gy = Math.round(P[i + 1] / CS) - by0;
      if (gx < 0 || gy < 0 || gx >= bw || gy >= bh) continue;
      const v = Math.hypot(P[i] - (gx + bx0) * CS, P[i + 1] - (gy + by0) * CS);
      const c = gy * bw + gx;
      if (v < d[c]) {
        d[c] = v;
        nx[c] = P[i];
        ny[c] = P[i + 1];
      }
    }
    const take = (c: number, o: number, px: number, py: number) => {
      if (d[o] >= 1e9) return;
      const v = Math.hypot(px - nx[o], py - ny[o]);
      if (v < d[c]) {
        d[c] = v;
        nx[c] = nx[o];
        ny[c] = ny[o];
      }
    };
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        const c = y * bw + x;
        const px = (x + bx0) * CS;
        const py = (y + by0) * CS;
        if (x > 0) take(c, c - 1, px, py);
        if (y > 0) {
          take(c, c - bw, px, py);
          if (x > 0) take(c, c - bw - 1, px, py);
          if (x < bw - 1) take(c, c - bw + 1, px, py);
        }
      }
    for (let y = bh - 1; y >= 0; y--)
      for (let x = bw - 1; x >= 0; x--) {
        const c = y * bw + x;
        const px = (x + bx0) * CS;
        const py = (y + by0) * CS;
        if (x < bw - 1) take(c, c + 1, px, py);
        if (y < bh - 1) {
          take(c, c + bw, px, py);
          if (x < bw - 1) take(c, c + bw + 1, px, py);
          if (x > 0) take(c, c + bw - 1, px, py);
        }
      }
    const C = centers[k];
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < C.length; i += 2) {
      cx += C[i] / (C.length / 2);
      cy += C[i + 1] / (C.length / 2);
    }
    BLOOMS.push({ k, t0: BLOOM0 + k * BLOOM_GAP, rb, x0: bx0, y0: by0, bw, bh, d, cx, cy });
  }
  const DYE = dyes.map(hexRgb);

  // ── 7. 紙の色の、小さな絵 2 まい（毎こま、ます目ごとに数えて置く）──
  const PAINT = canvas(gw, gh);
  const COVER = canvas(gw, gh);
  const pctx = PAINT.getContext("2d");
  const cctx = COVER.getContext("2d");
  const pimg = pctx?.createImageData(gw, gh);
  const cimg = cctx?.createImageData(gw, gh);
  const LR = new Float32Array(NC);
  const LG = new Float32Array(NC);
  const LB = new Float32Array(NC);
  const PAP = hexRgb(env.paper);
  const TST = hexRgb(TOAST);
  const FEATHER = CS * 1.2;
  /** t の時刻の紙（あたたまり・水彩）と、線をかくす紙を作る。線がまだかくれている所があれば true */
  const field = (t: number) => {
    if (!pimg || !cimg || !pctx || !cctx) return false;
    LR.fill(1);
    LG.fill(1);
    LB.fill(1);
    for (const b of BLOOMS) {
      const e = (t - b.t0) / GROW;
      if (e <= 0) continue;
      const R = b.rb * easeOut(e, 2.2);
      const [cr, cg, cb] = DYE[b.k];
      const nzA = b.rb * 0.5;
      const nzB = b.rb * 0.22;
      const rimC = Math.max(CS * 0.8, b.rb * 0.1);
      const rimW = Math.max(CS * 1.6, b.rb * 0.22);
      for (let y = 0; y < b.bh; y++) {
        const row = (y + b.y0) * gw + b.x0;
        for (let x = 0; x < b.bw; x++) {
          const dd = b.d[y * b.bw + x];
          if (dd > b.rb * 1.6) continue;
          const c = row + x;
          const ins = R - dd + NZ[c] * nzA + NZ2[c] * nzB;
          if (ins < -FEATHER) continue;
          // 線の近くほどこく、外へ行くほどうすい。広がっているふちに、少しこいたまり
          const f = smooth((ins + FEATHER) / (2 * FEATHER));
          const body = 0.23 + 0.3 * (1 - smooth(dd / b.rb));
          const q = (ins - rimC) / rimW;
          const rim = q * q < 1 ? (1 - q * q) * (1 - q * q) : 0;
          const a = Math.min(0.85, f * (body + 0.16 * rim) * GR[c]);
          if (a <= 0.003) continue;
          LR[c] *= 1 - a * (1 - cr);
          LG[c] *= 1 - a * (1 - cg);
          LB[c] *= 1 - a * (1 - cb);
        }
      }
    }
    const P = pimg.data;
    const Cv = cimg.data;
    let hidden = false;
    for (let c = 0, j = 0; c < NC; c++, j += 4) {
      const tw = TW[c];
      const wa = 0.34 * smooth((t - tw) / WARM_LEN);
      // あたたまった紙は、少しむらに（こげめのような、うすいむら）
      const sh = 255 * (1 - wa * NZ2[c] * 0.09);
      const r = (PAP[0] + (TST[0] - PAP[0]) * wa) * LR[c] * sh;
      const g = (PAP[1] + (TST[1] - PAP[1]) * wa) * LG[c] * sh;
      const b = (PAP[2] + (TST[2] - PAP[2]) * wa) * LB[c] * sh;
      P[j] = Cv[j] = r;
      P[j + 1] = Cv[j + 1] = g;
      P[j + 2] = Cv[j + 2] = b;
      P[j + 3] = 255;
      const rv = smooth((t - tw - REV_LAG) / REV_LEN);
      Cv[j + 3] = (1 - rv) * 255;
      if (rv < 0.998) hidden = true;
    }
    pctx.putImageData(pimg, 0, 0);
    cctx.putImageData(cimg, 0, 0);
    return hidden;
  };
  const GW = gw * CS;
  const GH = gh * CS;
  /** 線（にじみ・線・しん） */
  const drawLines = (ctx: Ctx) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = `rgba(${BROWN[0] + 20},${BROWN[1] + 16},${BROWN[2] + 10},0.16)`;
    ctx.lineWidth = LW * 2.3;
    ctx.stroke(LINES);
    ctx.strokeStyle = `rgba(${BROWN[0]},${BROWN[1]},${BROWN[2]},0.9)`;
    ctx.lineWidth = LW;
    ctx.stroke(LINES);
    if (!mini) {
      ctx.strokeStyle = "rgba(96,44,14,0.32)";
      ctx.lineWidth = LW * 0.42;
      ctx.stroke(LINES);
    }
  };
  // かくす紙を置く所（ます目の整数の範囲。線のふちのにじみも入れて）
  const m0 = LW * 1.6 + CS * 2;
  const CX0 = Math.max(0, Math.floor((LX0 - m0) / CS));
  const CY0 = Math.max(0, Math.floor((LY0 - m0) / CS));
  const CW = Math.max(1, Math.min(gw, Math.ceil((LX1 + m0) / CS)) - CX0);
  const CH = Math.max(1, Math.min(gh, Math.ceil((LY1 + m0) / CS)) - CY0);
  /** 紙（t の時刻）。紙の色の絵は、すきまのない色なので、白紙の上に重ねなくてよい */
  const sheet = (ctx: Ctx, t: number) => {
    const hidden = field(t);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(PAINT, 0, 0, GW, GH);
    drawLines(ctx);
    if (hidden) ctx.drawImage(COVER, CX0, CY0, CW, CH, CX0 * CS, CY0 * CS, CW * CS, CH * CS);
  };

  // ── 8. 舞い上がるかけら（できあがった紙を 1 まい描いておく）──
  const pq = Math.min(dpr, Math.sqrt((mini ? 2.4e5 : 4.2e6) / (W * H)));
  const SNAP = canvas(W * pq, H * pq);
  {
    const x = SNAP.getContext("2d");
    if (x) {
      x.setTransform(SNAP.width / W, 0, 0, SNAP.height / H, 0, 0);
      sheet(x, FL0);
    }
  }
  const qx = SNAP.width / W;
  const qy = SNAP.height / H;
  const FCELL = Math.max(mini ? S * 0.16 : S * 0.062, Math.sqrt((W * H) / (mini ? 70 : 420)));
  const FC = Math.max(2, Math.round(W / FCELL));
  const FR = Math.max(2, Math.round(H / FCELL));
  const fw = W / FC;
  const fh = H / FR;
  // おひさまが、その高さを通る時刻（少し先から）。横は、まん中から遠いほど少しあとに
  const OXF = clampX(TOPX);
  const FLAKES: Flake[] = [];
  for (let i = 0; i < FC; i++)
    for (let j = 0; j < FR; j++) {
      const x = (i + 0.5) * fw;
      const y = (j + 0.5) * fh;
      const up = clamp01((HY - y - H * LEAD) / RT) ** (1 / UPK);
      const sx = Math.round(i * fw * qx);
      const sy = Math.round(j * fh * qy);
      FLAKES.push({
        i,
        j,
        x,
        y,
        sx,
        sy,
        sw: Math.round((i + 1) * fw * qx) - sx,
        sh: Math.round((j + 1) * fh * qy) - sy,
        t0: UP[0] + 60 + up * (UP[1] - UP[0]) + SIDE * Math.min(1, Math.abs(x - OXF) / Math.max(W - OXF, OXF)) + 70 * R0(),
        sway: 0.02 + 0.04 * R0(),
        ph: TAU * R0(),
        rot: (R0() - 0.5) * 2.4,
        fl: (0.25 + 0.5 * R0()) * (R0() < 0.5 ? -1 : 1),
        dx: (x - OXF) / Math.max(OXF, W - OXF),
      });
    }
  FLAKES.sort((a, b) => b.t0 - a.t0); // あとに舞うものから描く（先に舞ったものが上に）
  const FLAST = FLAKES.reduce((m, f) => Math.max(m, f.t0), 0);
  const BACKC = "#f6e6c8"; // かけらの裏（あたたまった紙の裏）

  // ── 9. しろと、おひさまの絵 ──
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
  // おひさま（紙で作った、光のぎざぎざ 12 本と、顔）。光は回すので、顔とは別の絵に
  const SUNPX = Math.ceil(RAY * 2 + 4);
  const RAYS = canvas(SUNPX * dpr, SUNPX * dpr);
  const FACEC = canvas(SUNPX * dpr, SUNPX * dpr);
  {
    const x = RAYS.getContext("2d");
    if (x) {
      x.scale(dpr, dpr);
      x.translate(SUNPX / 2, SUNPX / 2);
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12;
        const r1 = i % 2 ? RAY * 0.86 : RAY;
        const hw = (TAU / 12) * 0.42;
        x.beginPath();
        x.moveTo(Math.cos(a - hw) * SR * 0.9, Math.sin(a - hw) * SR * 0.9);
        x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        x.lineTo(Math.cos(a + hw) * SR * 0.9, Math.sin(a + hw) * SR * 0.9);
        x.closePath();
        x.fillStyle = i % 2 ? "#ffcf4a" : "#f7a432";
        x.fill();
        x.strokeStyle = "rgba(150,80,20,0.5)";
        x.lineWidth = Math.max(0.8, SR * 0.06);
        x.lineJoin = "round";
        x.stroke();
      }
    }
    const f = FACEC.getContext("2d");
    if (f) {
      f.scale(dpr, dpr);
      f.translate(SUNPX / 2, SUNPX / 2);
      const g = f.createRadialGradient(-SR * 0.3, -SR * 0.35, SR * 0.1, 0, 0, SR);
      g.addColorStop(0, "#fff3b0");
      g.addColorStop(0.6, "#ffd95c");
      g.addColorStop(1, "#ffbe3d");
      f.beginPath();
      f.arc(0, 0, SR, 0, TAU);
      f.fillStyle = g;
      f.fill();
      f.strokeStyle = "rgba(150,80,20,0.55)";
      f.lineWidth = Math.max(1, SR * 0.07);
      f.stroke();
      // 顔（目・ほっぺ・にっこり）
      f.fillStyle = INK;
      f.beginPath();
      f.ellipse(-SR * 0.32, -SR * 0.12, SR * 0.09, SR * 0.14, 0, 0, TAU);
      f.ellipse(SR * 0.32, -SR * 0.12, SR * 0.09, SR * 0.14, 0, 0, TAU);
      f.fill();
      f.fillStyle = "rgba(240,120,110,0.55)";
      f.beginPath();
      f.ellipse(-SR * 0.55, SR * 0.2, SR * 0.15, SR * 0.1, 0, 0, TAU);
      f.ellipse(SR * 0.55, SR * 0.2, SR * 0.15, SR * 0.1, 0, 0, TAU);
      f.fill();
      f.beginPath();
      f.arc(0, SR * 0.12, SR * 0.26, 0.15 * Math.PI, 0.85 * Math.PI);
      f.strokeStyle = INK;
      f.lineWidth = Math.max(1, SR * 0.09);
      f.lineCap = "round";
      f.stroke();
    }
  }
  const sun = (ctx: Ctx, x: number, y: number, t: number, sc = 1) => {
    const s = (SUNPX / 2) * sc;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t / 1400);
    ctx.drawImage(RAYS, -s, -s, s * 2, s * 2);
    ctx.restore();
    ctx.drawImage(FACEC, x - s, y - s, s * 2, s * 2);
  };
  /** あたたかい光（おひさまのまわり） */
  const RG = Math.max(S * 0.42, RH * 1.6);
  const glow = (ctx: Ctx, x: number, y: number, a: number) => {
    if (a <= 0.01) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, RG);
    g.addColorStop(0, `rgba(255,214,140,${(0.5 * a).toFixed(3)})`);
    g.addColorStop(0.35, `rgba(255,196,110,${(0.26 * a).toFixed(3)})`);
    g.addColorStop(1, "rgba(255,190,100,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - RG, y - RG, RG * 2, RG * 2);
  };

  // ── 10. 音 ──
  const notes: Note[] = [];
  [0, 1, 2, 3].forEach((i) => notes.push({ t: IN[0] + 40 + i * 140, n: [7, 12, 7, 12][i], kind: "pluck", v: 0.26 }));
  notes.push({ t: TOSS[0], kind: "swish", v: 0.24 });
  notes.push({ t: TOSS[1] - 20, n: 24, kind: "bell", v: 0.32 });
  notes.push({ t: TOSS[1] + 40, n: 31, kind: "chip", v: 0.14 });
  notes.push({ t: SWEEP[0] + 60, kind: "swish", v: 0.18 });
  // 字が出てくる（おひさまが、その字の上に来たとき）：やさしい弦
  {
    const kx = L.kana.map(([x, y, s]) => [OX + (x + s / 2) * K, OY + (y + s / 2) * K]);
    const got = new Set<number>();
    for (let t = SWEEP[0]; t <= SWEEP[1]; t += 20) {
      const [x, y] = pathAt(sweepU(t));
      kx.forEach(([cx, cy], i) => {
        if (!got.has(i) && Math.hypot(x - cx, y - cy) < KS * 0.7) {
          got.add(i);
          notes.push({ t: t + 260, n: [12, 14, 16, 19, 21][i], kind: "pluck", v: 0.22 });
        }
      });
    }
  }
  for (const b of BLOOMS) notes.push({ t: b.t0 + 40, n: SCALE[b.k], kind: "box", v: 0.42 });
  notes.push({ t: TOP[1], n: 24, kind: "bell", v: 0.2 });
  notes.push({ t: BACK[1] - 30, n: 12, kind: "pluck", v: 0.3 });
  notes.push({ t: FL0 + 20, kind: "swish", v: 0.42 });
  [12, 14, 16, 19, 21, 24, 26, 28].forEach((n, i) => notes.push({ t: Math.round(FL0 + 160 + i * 115), n, kind: "chip", v: 0.11 }));
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: UP[0] + 40 + i * 60, n: n + 12, kind: "box", v: 0.3 }));
  notes.push({ t: UP[0] + 420, n: 24, kind: "bell", v: 0.2 });

  const FLY = Math.hypot(W, H);

  return {
    end: END,
    // カードの見本：8 色がにじんで、おひさまが上で光っているところ
    preview: 4600,
    notes,
    dispose() {
      for (const c of [PAINT, COVER, SNAP, RAYS, FACEC, ...SHIRO]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= IN[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      const TM = ctx.getTransform();

      // ── 紙 ──
      if (t < FL0) sheet(ctx, t);
      else {
        // まだ舞っていない所は、絵を 1 回で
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
        // 舞い上がるかけら（上へ。ゆらゆら・くるん）
        if (t < FLAST + FLIGHT) {
          for (const f of FLAKES) {
            const e = (t - f.t0) / FLIGHT;
            if (e < 0 || e >= 1) continue;
            // 上へ（だんだん速く）。遠くへ行くように、小さく
            const rise = FLY * (0.08 * e + 0.7 * e * e);
            const sw = Math.sin(f.ph + e * 6) * f.sway * FLY * e;
            const px = f.x + f.dx * FLY * 0.1 * e + sw;
            const py = f.y - rise;
            const sc = (1 + 0.14 * Math.sin(Math.PI * Math.min(1, e * 2.2))) * (1 - 0.45 * e);
            const cf = Math.cos(f.fl * Math.PI * e);
            const th = f.rot * e + Math.sin(f.ph + e * 4) * 0.35 * e;
            const ca = Math.cos(th);
            const sa = Math.sin(th);
            const a = ca * sc * cf;
            const b = sa * sc * cf;
            const c = -sa * sc;
            const d = ca * sc;
            ctx.globalAlpha = 1 - smooth((e - 0.42) / 0.58);
            ctx.setTransform(TM.a * a, TM.d * b, TM.a * c, TM.d * d, TM.a * px + TM.e, TM.d * py + TM.f);
            if (cf >= 0) ctx.drawImage(SNAP, f.sx, f.sy, f.sw, f.sh, -fw / 2, -fh / 2, fw, fh);
            else {
              ctx.fillStyle = BACKC;
              ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
            }
            const dk = 1 - Math.abs(cf);
            if (dk > 0.08) {
              ctx.fillStyle = `rgba(150,80,20,${(0.18 * dk).toFixed(3)})`;
              ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
            }
          }
          ctx.setTransform(TM);
          ctx.globalAlpha = 1;
        }
      }

      // ── あたたかい光と、おひさま ──
      const [ux, uy] = sunAt(t);
      const lit = smooth(span(t, TOSS[0] + 120, TOSS[1] + 200)) * (1 - 0.55 * smooth(span(t, BACK[0], BACK[1])));
      glow(ctx, ux, uy, lit * (0.85 + 0.15 * Math.sin(t / 210)));
      // 色がにじみはじめるときの、きらり
      if (!mini)
        for (const b of BLOOMS) {
          const u = span(t, b.t0 - 30, b.t0 + 420);
          if (u <= 0 || u >= 1) continue;
          ctx.fillStyle = `rgba(255,255,255,${(0.95 * (1 - u)).toFixed(3)})`;
          twinkle(ctx, b.cx + KS * 0.42, b.cy - KS * 0.42, KS * 0.2 * Math.sin(Math.PI * u) + 1);
          ctx.fillStyle = dyes[b.k];
          ctx.globalAlpha = 1 - u;
          twinkle(ctx, b.cx + KS * 0.42, b.cy - KS * 0.42, KS * 0.1 * Math.sin(Math.PI * u) + 0.5);
          ctx.globalAlpha = 1;
        }
      // ぽっと光るとき・上で光っているときは、少し大きく
      const pop = 1 + 0.25 * Math.sin(Math.PI * span(t, TOSS[1] - 60, TOSS[1] + 260)) + 0.08 * Math.sin(Math.PI * span(t, TOP[1] - 100, TOP[1] + 400));
      sun(ctx, ux, uy, t, pop);

      // ── しろ ──
      const tk = Math.floor(t / 120) % 2;
      if (t < UP[0]) {
        const x = shiroX(t);
        const x2 = shiroX(t + 40);
        const moving = Math.abs(x2 - x) > 0.25;
        const flip = t > SWEEP[0] + 300 && x2 < x - 0.25 ? -1 : 1;
        let pose = moving ? tk : 6;
        let y = FY;
        let sq = 1;
        if (t < TOSS[0]) {
          // おひさまを頭の上に持って、ぴょんぴょん
          pose = 4 + tk;
          y = FY - (t < IN[1] ? Math.abs(Math.sin(t / 90)) * CELL * 3 : 0);
        } else if (t < TOSS[1]) {
          const u = span(t, TOSS[0], TOSS[1]);
          pose = u < 0.35 ? 2 : 4 + tk;
          sq = u < 0.35 ? 1 - 0.12 * Math.sin((Math.PI * u) / 0.35) : 1;
          y = FY - (u > 0.3 ? Math.sin(Math.PI * clamp01((u - 0.3) / 0.7)) * CELL * 5 : 0);
        } else if (t >= BACK[0]) pose = 4 + (Math.floor(t / 160) % 2);
        else if (!moving && t > TOP[0]) {
          // 色がにじむのを見て、ぴょん
          const h = Math.abs(Math.sin((t - TOP[0]) / 210));
          y = FY - h * CELL * 2.5;
          pose = h > 0.3 ? 3 : 6;
        }
        shiro(ctx, pose, x, y, flip, 0, sq);
      } else {
        const [x, y] = upAt(t);
        shiro(ctx, 4 + (Math.floor(t / 150) % 2), x, y, 1, Math.sin(t / 260) * 0.08);
      }
    },
  };
};
