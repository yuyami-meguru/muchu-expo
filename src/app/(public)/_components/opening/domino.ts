/*
 * おまけの演出「ドミノ」：画面いっぱいの白紙が、パタパタと立ち上がって、ならんだ白い札（ドミノ）になる。
 * しろが、札の上をぴょんぴょんとんで来て、1 まいに飛びのると、その札がたおれて、つぎの札へ、つぎの札へ。
 * たおれた札の裏は色。しろの所から、8 色（赤＝ド … ピンク＝高いド）の輪の波が、画面のはしまで広がっていく。
 * しろは、波を追いかけて、色から色へとんでいく。全部たおれると、8 色の弧に、白い「夢中」の 2 文字。
 * さいごに、もう 1 回の波。札がつぎつぎ落ちて、下のページが見える。しろも、ぴょんと下りていく。
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜1000：まん中から、奥へねていた札が立ち上がる（行きすぎて、少しもどる）
 * - 1150〜1480：しろが、左から、立った札の上をとんで来る。1500〜2100：飛びのった札が、しろを乗せたまま、ゆっくりたおれる
 * - 1900〜4700：波（はじめの札から遠いほど、あとにたおれる）。1 まいは 480 ミリ秒。おされて急に動きだし、つぎの札にもたれながら止まる
 * - 2600〜：しろが、色の弧を 1 つずつとんで（着くと、輪と音ぷ）、画面の下のまん中へ。ばんざい
 * - 4700〜5500：「夢中」。光が絵の上を横切る。5560〜6750：はじめの札の所から、札が 1 まいずつ落ちる（奥がしずんで、下へ）。7000 で終わり
 *
 * 作り：
 * - カメラは、手前のずっと上（画面の 2 つ分下）から見おろす。床のますは、どこも同じ大きさで、高さのある物だけ、奥へのびて見える
 *   （カメラから遠い奥の札ほど、表がよく見える）。札は高さが、ますの 1.62 倍。ねると、つぎの札に少しのりかかる（ドミノのたおれた形）
 * - 札は、手前へたおれる（横の軸で回る）だけなので、どの面も、上下のふちが水平な台形。白い表（上の切り口・点）は 6 とおりの小さな絵、
 *   色の裏は、画面 1 まい分の絵（8 色の弧と「夢中」）から切り出して、たてにちぢめて置く（切り出す所は、いつも整数の点。Safari がおそくならないように）
 * - 描く順：外の列から、まん中の列へ。列の中では、表が見える札は奥から手前へ、裏が見える札は手前から奥へ（奥の札が、上にのる）。
 *   たおれ終わってつながった札は、列ごとにまとめて 1 回で置く（毎こまの重さは、動いている札の数だけ）
 * - 「夢中」は、丸い線で描いた形（書体の読みこみに左右されない）。たて長の画面は、たてに 2 文字
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、札の点・たおれるときの小さなかたむきが変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, grainOver, hexRgb, lerp, rng, SCALE, smooth, span } from "./util";

const END = 7000;
const UP: [number, number] = [150, 1000]; // 札が立ち上がる
const UP_LEN = 400;
const T0 = 1500; // はじめの 1 まいがたおれる
const CHAIN = 2780; // さいごの 1 まいがたおれはじめるまで
const FIRST = 600; // はじめの札は、しろが乗って、ゆっくりたおれる
const FALL = 480; // 1 まいがたおれる長さ（つぎの札に当たりながら、だんだんゆっくり）
const SETTLE = 160; // たおれたあとの、小さなはね返り
const DROP: [number, number] = [5560, 6720]; // 札が落ちていく
const DROP_LEN = 380;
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
const BLINK = ["....kwwwwkkwkkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP_TOP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS_J = ["......kk..kk......", ".....k....k.......", ".................."];
/** 0・1 立つ（しっぽ 2 つ）・2 まばたき・3 とぶ・4・5 ばんざい */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_A, ...BLINK, ...BODY, ...LEGS],
  [...HEAD, ...JUMP_TOP, ...LEGS_J],
  [...HEAD, ...YAY_A, ...LEGS_A],
  [...HEAD, ...YAY_B, ...LEGS_A],
];
/** 音ぷ（c は、とんだ所の色） */
const NOTE: Rows = ["....kkkk", "....kcck", "....kck.", "....kck.", "....kck.", ".kkkkck.", "kcccck..", "kcccck..", ".kkkk..."];
/** 札の点（1〜6。まん中を 0 として、よこ・たて） */
const PIPS: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]],
  [[-1, -1], [1, 1]],
  [[-1, -1], [0, 0], [1, 1]],
  [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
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

/** 「夢」「中」の形（100 × 100 の中の線。太さは別に決める） */
const yume = (x: Ctx) => {
  const L = (...p: number[]) => {
    x.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]);
  };
  x.beginPath();
  L(7, 13, 93, 13);
  L(32, 4, 32, 21);
  L(68, 4, 68, 21);
  L(17, 29, 83, 29, 83, 46, 17, 46, 17, 29, 20, 29);
  L(39, 29, 39, 46);
  L(61, 29, 61, 46);
  L(9, 70, 9, 58, 91, 58, 91, 70);
  x.moveTo(48, 63);
  x.quadraticCurveTo(40, 78, 16, 87);
  L(40, 72, 74, 72);
  x.quadraticCurveTo(67, 91, 22, 98);
  L(36, 80, 54, 90);
};
const naka = (x: Ctx) => {
  x.beginPath();
  x.moveTo(15, 29);
  x.lineTo(85, 29);
  x.lineTo(85, 63);
  x.lineTo(15, 63);
  x.closePath();
  x.moveTo(50, 7);
  x.lineTo(50, 97);
};

type Card = { c: number; r: number; t0: number; len: number; a0: number; d0: number; lean: number; pip: number };

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const R0 = rng((env.seed + 47) * 5779 + 131);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const tall = H > W * 1.05;
  const snap = (v: number) => Math.round(v * dpr) / dpr;

  // ── 1. ます目と、カメラ ──
  // ななめ上（手前の、ずっと上）から見おろす。床のますは、どこも同じ大きさ。高さのある物は、カメラから遠ざかる向きに（奥へ）のびて見える
  const N0 = mini ? 50 : tall ? 162 : 196;
  const cols = Math.max(mini ? 5 : 6, Math.min(20, Math.round(W / Math.sqrt((W * H) / N0))));
  const cw = W / cols;
  const rowsV = Math.max(2, Math.round(H / (cw * 0.96))); // 画面に見える行
  const ch = H / rowsV;
  const rows = rowsV + 3;
  const HT = 1.62; // 札の高さ（ますのはばを 1 として）
  const TK = 0.14; // 厚み
  const U0 = 0.03; // 左右のすき間
  const V0 = -0.18; // はじめの行の、もとの線
  const NX = cols / 2; // カメラの真下
  const NY = rowsV * 2;
  const HC = HT * (NY / 1.42 + 1); // カメラの高さ
  let X0 = 0;
  let X1 = 0;
  let Y = 0;
  /** 列 c の札の、(v, z) の所の、左はし X0・右はし X1・画面の高さ Y */
  const pr = (c: number, v: number, z: number) => {
    const k = HC / (HC - z);
    X0 = (NX + (c + U0 - NX) * k) * cw;
    X1 = (NX + (c + 1 - U0 - NX) * k) * cw;
    Y = (NY + (v - NY) * k) * ch;
  };
  const PREST = Math.PI / 2 - Math.atan(TK * 1.04); // ねたときの角度（つぎの札に、少しのりかかる）
  const SP = Math.sin(PREST);
  const CP = Math.cos(PREST);

  // 動かない所の場所を、先に計算しておく
  const sX0 = new Float64Array(cols); // 立っている札の、下
  const sX1 = new Float64Array(cols);
  const tX0 = new Float64Array(cols); // 立っている札の、上
  const tX1 = new Float64Array(cols);
  const rX0 = new Float64Array(cols); // ねた札
  const rX1 = new Float64Array(cols);
  const xs = Array.from({ length: cols + 1 }, (_, i) => snap(i * cw));
  for (let c = 0; c < cols; c++) {
    pr(c, 0, 0);
    sX0[c] = X0;
    sX1[c] = X1;
    pr(c, 0, HT);
    tX0[c] = X0;
    tX1[c] = X1;
    pr(c, 0, TK + HT * CP * 0.5);
    rX0[c] = X0;
    rX1[c] = X1;
  }
  const sYb = new Float64Array(rows); // 立っている札：下・上の手前のふち・上の奥のふち
  const sYt = new Float64Array(rows);
  const sYk = new Float64Array(rows);
  const rY0 = new Float64Array(rows); // ねた札：奥・手前のふち・その下のふち
  const rY1 = new Float64Array(rows);
  const rY2 = new Float64Array(rows);
  const EDGE = new Float64Array(rows); // この角度より立っていると、表（白）が見える
  for (let r = 0; r < rows; r++) {
    const v = r + V0;
    pr(0, v, 0);
    sYb[r] = Y;
    pr(0, v, HT);
    sYt[r] = Y;
    pr(0, v - TK, HT);
    sYk[r] = Y;
    pr(0, v - TK * CP, TK * SP);
    rY0[r] = Y;
    pr(0, v + HT * SP - TK * CP, HT * CP + TK * SP);
    rY1[r] = Y;
    pr(0, v + HT * SP, HT * CP);
    rY2[r] = Y;
    EDGE[r] = Math.atan2(NY - v, HC);
  }

  // ── 2. しろの大きさと、はじめの札 ──
  const S = Math.min(W, H);
  const cellPx = Math.max(1, Math.round(Math.max(Math.min(cw * 0.088, S * 0.011), S * 0.0094) * (mini ? 1.15 : 1) * dpr));
  const CELL = cellPx / dpr;
  const c0 = Math.min(cols - 2, Math.max(1, Math.round(cols * 0.13)));
  let r0 = 1;
  while (r0 < rows - 2 && sYt[r0] < CELL * 18 + (mini ? 1 : 10)) r0++;
  // 波のまん中（はじめの札が、たおれた所）
  const PX = (c0 + 0.5) * cw;
  const PY = (r0 + V0 + 0.85) * ch;
  const DMAX = Math.max(Math.hypot(W - PX, H - PY), Math.hypot(PX, H - PY)) * 0.99;

  // ── 3. 札と、時刻 ──
  const waveT = (d: number) => {
    const q = Math.min(1.06, d / DMAX);
    return T0 + 300 * (1 - Math.exp(-d / (cw * 0.8))) + (CHAIN - 300) * q;
  };
  const CARDS: Card[] = [];
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      const d = Math.hypot((c + 0.5) * cw - PX, (r + V0 + 0.85) * ch - PY);
      const first = c === c0 && r === r0;
      const t0 = first ? T0 : waveT(d) + 34 * (R0() - 0.5) + 40;
      const e = Math.hypot((c + 0.5) * cw - W / 2, (r - 0.4) * ch - H / 2) / Math.hypot(W / 2, H / 2);
      CARDS.push({
        c,
        r,
        t0,
        len: first ? FIRST : FALL,
        a0: UP[0] + (UP[1] - UP[0] - UP_LEN) * clamp01(e) * 0.94 + 30 * R0(),
        d0: DROP[0] + ((t0 - T0) / (CHAIN + 120)) * (DROP[1] - DROP[0] - DROP_LEN),
        lean: (R0() - 0.5) * cw * 0.16,
        pip: Math.floor(R0() * 36),
      });
    }
  const at = (c: number, r: number) => CARDS[c * rows + r];

  // ── 4. 絵：しろの所からの 8 色の弧と、「夢中」 ──
  const pq = Math.min(dpr, Math.sqrt((mini ? 4e5 : 2.6e6) / (W * H)));
  const PIC = canvas(W * pq, H * pq);
  // 切り出す所は、いつも整数の点にする（Safari は、はんぱな所から切り出すと、とてもおそい）
  const iX = (v: number) => Math.round(Math.min(W, Math.max(0, v)) * pq);
  const iY = (v: number) => Math.round(Math.min(H, Math.max(0, v)) * pq);
  const gX0 = Array.from(rX0, iX); // 列ごと
  const gX1 = Array.from(rX1, iX);
  const gY0 = Array.from(rY0, iY); // 行ごと：奥・手前のふち・その下のふち
  const gY1 = Array.from(rY1, iY);
  const gY2 = Array.from(rY2, iY);
  const SOFT = dyes.map((d) => mixH(d, "#ffffff", 0.07));
  {
    const x = PIC.getContext("2d");
    if (x) {
      x.scale(pq, pq);
      for (let k = 7; k >= 0; k--) {
        x.beginPath();
        if (k === 7) x.rect(0, 0, W, H);
        else x.arc(PX, PY, (DMAX * (k + 1)) / 8, 0, TAU);
        x.fillStyle = SOFT[k];
        x.fill();
        if (k < 7) {
          x.strokeStyle = "rgba(255,253,248,0.75)";
          x.lineWidth = Math.max(1.4, cw * 0.05);
          x.stroke();
        }
      }
      // 「夢中」（たて長の画面は、たてに 2 文字）
      const fs = tall ? Math.min(W * 0.76, H * 0.335) : Math.min(W * 0.36, H * 0.6);
      const gap = fs * 0.1;
      const put = (glyph: (c: Ctx) => void, ox: number, oy: number, lw: number) => {
        x.save();
        x.translate(ox, oy);
        x.scale(fs / 100, fs / 100);
        x.lineCap = "round";
        x.lineJoin = "round";
        x.translate(1.6, 2.2);
        glyph(x);
        x.strokeStyle = inkA(0.26);
        x.lineWidth = lw + 2.4;
        x.stroke();
        x.translate(-1.6, -2.2);
        glyph(x);
        x.strokeStyle = inkA(0.34);
        x.lineWidth = lw + 2.6;
        x.stroke();
        glyph(x);
        x.strokeStyle = "#fffdf8";
        x.lineWidth = lw;
        x.stroke();
        x.restore();
      };
      const oy = H * (tall ? 0.492 : 0.49);
      if (tall) {
        put(yume, W / 2 - fs / 2, oy - gap / 2 - fs, 9.4);
        put(naka, W / 2 - fs / 2, oy + gap / 2, 11.5);
      } else {
        put(yume, W / 2 - gap / 2 - fs, oy - fs / 2, 9.4);
        put(naka, W / 2 + gap / 2, oy - fs / 2, 11.5);
      }
      grainOver(x, W, H, 0.55);
    }
  }

  // ── 5. 立っている札の絵（上の切り口・点のある表）を、6 とおり ──
  const P = hexRgb(env.paper);
  /** 紙の色を、明るく（1 より大きい）・暗く（1 より小さい） */
  const shade = (f: number) => {
    const d = [92 / 255, 90 / 255, 122 / 255];
    const m = f < 1 ? 1 - f : 0;
    const w = f > 1 ? f - 1 : 0;
    return `rgb(${[0, 1, 2].map((i) => Math.round(255 * (P[i] + (d[i] - P[i]) * m + (1 - P[i]) * w))).join(",")})`;
  };
  const FW = tX1[0] - tX0[0];
  const FT = Math.max(1, Math.round((sYt[0] - sYk[0]) * dpr)) / dpr; // 切り口の高さ
  const FH = Math.max(1, Math.round((sYb[0] - sYt[0]) * dpr)) / dpr; // 表の高さ
  const fTop = Math.round(FT * dpr); // 絵の中の、切り口の点の数
  const FR = Array.from({ length: mini ? 2 : 6 }, (_, n) => {
    const cv = canvas(Math.round(FW * dpr), Math.round((FT + FH) * dpr));
    const x = cv.getContext("2d");
    if (!x) return cv;
    x.scale(cv.width / FW, cv.height / (FT + FH));
    const g = x.createLinearGradient(0, FT, 0, FT + FH);
    g.addColorStop(0, shade(1.25));
    g.addColorStop(0.24, shade(1));
    g.addColorStop(0.55, shade(0.92));
    g.addColorStop(1, shade(0.75));
    x.fillStyle = g;
    x.fillRect(0, FT, FW, FH);
    // まん中の線と、点（半分ずつ）
    x.strokeStyle = inkA(0.17);
    x.lineWidth = Math.max(0.8, FW * 0.024);
    x.beginPath();
    x.moveTo(FW * 0.15, FT + FH * 0.39);
    x.lineTo(FW * 0.85, FT + FH * 0.39);
    x.stroke();
    x.fillStyle = inkA(0.2);
    for (const [k, cy] of [
      [(n * 5 + 2) % 6, 0.2],
      [(n * 3 + 4) % 6, 0.585],
    ] as const)
      for (const [px, py] of PIPS[k]) {
        x.beginPath();
        x.ellipse(FW * (0.5 + 0.23 * px), FT + FH * (cy + 0.105 * py), FW * 0.06, FW * 0.055, 0, 0, TAU);
        x.fill();
      }
    // 上の切り口
    x.fillStyle = shade(1.9);
    x.fillRect(0, 0, FW, FT);
    x.strokeStyle = inkA(0.2);
    x.lineWidth = Math.max(0.7, FW * 0.018);
    x.strokeRect(x.lineWidth / 2, x.lineWidth / 2, FW - x.lineWidth, FT + FH - x.lineWidth);
    x.beginPath();
    x.moveTo(0, FT);
    x.lineTo(FW, FT);
    x.stroke();
    return cv;
  });
  const EDGEA = 0.5; // ねた札の切り口の、白さ
  const EDGEC = `rgba(255,253,248,${EDGEA})`;
  const SHDC = inkA(0.2);
  const SHD = Math.max(1, cw * 0.05); // その下の、かげの高さ

  // ── 6. 札を描く ──
  let TM: DOMMatrix | null = null;
  const standing = (ctx: Ctx, b: Card) => {
    if (!TM) return;
    const im = FR[b.pip % FR.length];
    const c = b.c;
    const top = (tX0[c] + tX1[c]) / 2;
    const bot = (sX0[c] + sX1[c]) / 2;
    const w = (tX1[c] - tX0[c] + sX1[c] - sX0[c]) / 2;
    const h = sYb[b.r] - sYk[b.r];
    if (sYk[b.r] > H || sYb[b.r] < 0) return;
    const a = w / im.width;
    const sh = (bot - top) / im.height;
    ctx.setTransform(TM.a * a, 0, TM.a * sh, (TM.d * h) / im.height, TM.a * (top - w / 2) + TM.e, TM.d * sYk[b.r] + TM.f);
    ctx.drawImage(im, 0, 0);
    ctx.setTransform(TM);
  };
  /**
   * 動いている札。(v, z) はもとの線の場所・phi はたおれた角度（-90 度 奥へねる・0 立つ・90 度 手前へねる）・tip は先の横のずれ
   */
  const moving = (ctx: Ctx, b: Card, v: number, z: number, phi: number, tip: number) => {
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    pr(b.c, v, z);
    const ax0 = X0;
    const ax1 = X1;
    const ay = Y;
    pr(b.c, v + HT * sp, z + HT * cp);
    const bx0 = X0 + tip;
    const bx1 = X1 + tip;
    const by = Y;
    pr(b.c, v - TK * cp, z + TK * sp);
    const cx0 = X0;
    const cx1 = X1;
    const cy = Y;
    pr(b.c, v + HT * sp - TK * cp, z + HT * cp + TK * sp);
    const dx0 = X0 + tip;
    const dx1 = X1 + tip;
    const dy = Y;
    if (!TM || Math.min(ay, by, cy, dy) > H || Math.max(ay, by, cy, dy) + SHD < 0) return;
    if (by < ay) {
      // 表（白）
      const im = FR[b.pip % FR.length];
      const top = (bx0 + bx1) / 2;
      const bot = (ax0 + ax1) / 2;
      const w = (bx1 - bx0 + ax1 - ax0) / 2;
      const ih = im.height - fTop;
      ctx.setTransform((TM.a * w) / im.width, 0, (TM.a * (bot - top)) / ih, (TM.d * (ay - by)) / ih, TM.a * (top - w / 2) + TM.e, TM.d * by + TM.f);
      ctx.drawImage(im, 0, fTop, im.width, ih, 0, 0, im.width, ih);
      if (phi > 0.05) {
        ctx.fillStyle = inkA(0.3 * Math.min(1, sp * 1.3));
        ctx.fillRect(0, 0, im.width, ih);
      }
      ctx.setTransform(TM);
    }
    const gx = gX0[b.c];
    const gw = gX1[b.c] - gx;
    const lie = smooth((phi - 1) / (PREST - 1)); // ねぐあい
    if (dy > cy && gw > 0) {
      // 裏（色）。ねた札の絵を、たてにちぢめて・横にずらして置く
      const ty = rY0[b.r];
      const th = rY1[b.r] - ty;
      const rw = rX1[b.c] - rX0[b.c];
      const cut = Math.max(0, -ty); // 画面の上にはみ出す長さ（絵のいちばん上の行をのばす）
      const top = (cx0 + cx1) / 2;
      const bot = (dx0 + dx1) / 2;
      const w = (cx1 - cx0 + dx1 - dx0) / 2;
      ctx.setTransform((TM.a * w) / rw, 0, (TM.a * (bot - top)) / th, (TM.d * (dy - cy)) / th, TM.a * (top - w / 2) + TM.e, TM.d * cy + TM.f);
      if (cut > 0) ctx.drawImage(PIC, gx, 0, gw, 1, gx / pq - rX0[b.c], 0, gw / pq, Math.min(th, cut) + 0.5);
      const gy = gY0[b.r];
      const gh = gY1[b.r] - gy;
      if (gh > 0) ctx.drawImage(PIC, gx, gy, gw, gh, gx / pq - rX0[b.c], gy / pq - ty, gw / pq, gh / pq);
      // 立っているほど暗い
      const dk = 0.42 * clamp01((PREST - phi) / 0.95);
      if (dk > 0.01) {
        ctx.fillStyle = inkA(dk);
        ctx.fillRect(0, 0, rw, th);
      }
      ctx.setTransform(TM);
      if (lie > 0) {
        // 手前の札に落ちる、かげ
        ctx.fillStyle = inkA(0.2 * lie);
        ctx.fillRect(bx0, by, bx1 - bx0, SHD);
      }
    }
    // 切り口（ねると、絵の色がすける）
    const ex = (dx0 + bx0) / 2;
    const ew = (dx1 + bx1) / 2 - ex;
    if (lie <= 0) {
      const im = FR[b.pip % FR.length];
      ctx.drawImage(im, 0, 0, im.width, fTop, ex, dy, ew, by - dy);
      return;
    }
    const gh = gY2[b.r] - gY1[b.r];
    if (gh > 0 && gw > 0) ctx.drawImage(PIC, gx, gY1[b.r], gw, gh, ex, dy, ew, by - dy);
    ctx.fillStyle = `rgba(255,253,248,${lerp(1, EDGEA, lie).toFixed(3)})`;
    ctx.fillRect(ex, dy, ew, by - dy);
  };
  /** ねている札（列 c の、行 a〜b をまとめて）：絵と、手前の切り口・かげ */
  const resting = (ctx: Ctx, c: number, a: number, b: number) => {
    const gx = gX0[c];
    const gw = gX1[c] - gx;
    const gy = gY0[a];
    const gh = gY2[b] - gy;
    if (gh <= 0 || gw <= 0) return;
    const x = gx / pq;
    const w = gw / pq;
    ctx.drawImage(PIC, gx, gy, gw, gh, x, gy / pq, w, gh / pq);
    ctx.fillStyle = EDGEC;
    for (let r = a; r <= b; r++) if (gY2[r] > gY1[r]) ctx.fillRect(x, gY1[r] / pq, w, (gY2[r] - gY1[r]) / pq);
    ctx.fillStyle = SHDC;
    for (let r = a; r <= b; r++) if (gY2[r] > gY1[r]) ctx.fillRect(x, gY2[r] / pq, w, SHD);
  };
  const phiAt = (b: Card, t: number) => {
    if (t < b.t0) {
      const u = span(t, b.a0, b.a0 + UP_LEN);
      if (u >= 1) return 0;
      // 奥へねた紙が、立ち上がる（行きすぎて、少しもどる）
      return (-Math.PI / 2) * ((1 - u) ** 2 * Math.cos(u * 4.6));
    }
    const u = (t - b.t0) / b.len;
    if (u >= 1) {
      const s = (t - b.t0 - b.len) / SETTLE;
      return s >= 1 ? PREST : PREST - 0.035 * Math.sin(s * Math.PI) * (1 - s);
    }
    // 1 まい前の札が 38 度かたむくと、つぎの札に当たる（高さが、ますの 1.62 倍なので）。ドミノは、おされて急に動きだして、もたれながら止まる
    return PREST * (b.len === FIRST ? 0.16 * u + 0.84 * u ** 2.7 : 1 - (1 - u) ** 1.7);
  };
  const isRest = (b: Card, t: number) => t >= b.t0 + b.len + SETTLE;

  // ── 7. しろ：札の上をとんで来て、はじめの札に乗ってたおす。波を追いかけて、8 つの色を順にとぶ ──
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL));
  const nCell = Math.max(1, Math.round(cellPx * 0.8));
  const NOTES = dyes.map((c) => bake(NOTE, nCell, { k: INK, c }));
  type Hop = { t: number; x: number; y: number };
  const HOPS: Hop[] = []; // 着く時刻と場所
  const topX = (c: number) => (tX0[Math.max(0, Math.min(cols - 1, c))] + tX1[Math.max(0, Math.min(cols - 1, c))]) / 2 + (c < 0 ? c * cw : 0);
  const topY = sYt[r0] - (sYt[r0] - sYk[r0]) * 0.4;
  const RUN = 800; // 左から来る
  for (let c = -2; c <= c0; c++) HOPS.push({ t: lerp(RUN, T0 - 20, (c + 2) / (c0 + 2)), x: topX(c), y: topY });
  const ENDX = W * 0.5;
  const ENDY = H - Math.max(ch * 0.3, 10);
  {
    const d1 = Math.hypot(ENDX - PX, ENDY - PY);
    const k1 = Math.min(7, Math.floor((d1 / DMAX) * 8));
    pr(c0, r0 + V0 + HT * SP, HT * CP + TK);
    HOPS.push({ t: T0 + FIRST, x: (X0 + X1) / 2, y: Y }); // はじめの札に乗ったまま、たおれる
    for (let k = 1; k <= k1; k++) {
      const d = k === k1 ? d1 : (DMAX * (k + 0.5)) / 8;
      const f = Math.min(1, d / d1);
      // はじめの場所（札の先）から、さいごの場所へ
      HOPS.push({ t: waveT(d) + FALL + 130, x: lerp((X0 + X1) / 2, ENDX, f), y: lerp(Y, ENDY, f) });
    }
  }
  const RIDE = c0 + 3; // 札に乗って、たおれる（HOPS の番号）
  const LAST = HOPS.length - 1;
  /** 着いたときの輪と、音ぷ（赤 … の順） */
  const LANDS = HOPS.slice(RIDE).map((h, k) => ({ ...h, k }));
  const OFF = DROP[1] - 420; // 下りていく
  let KX = 0;
  let KY = 0;
  let KP = 0;
  let KS = 1;
  let KR = 0;
  const shiroAt = (t: number) => {
    KS = 1;
    KR = 0;
    const tk = Math.floor(t / 130) % 2;
    if (t >= OFF) {
      // ぴょんと上がって、下へ
      const u = (t - OFF) / 620;
      KX = HOPS[LAST].x + W * 0.05 * u;
      KY = HOPS[LAST].y - CELL * 26 * 4 * u * (0.62 - u) * 1.6;
      KP = u < 0.5 ? 4 + tk : 3;
      KR = u > 0.35 ? (u - 0.35) * 0.9 : 0;
      return;
    }
    let i = 0;
    while (i < LAST && t >= HOPS[i + 1].t) i++;
    const A = HOPS[i];
    if (i === LAST) {
      // ばんざい
      const s = t - A.t;
      KX = A.x;
      const h = Math.abs(Math.sin((s / 460) * Math.PI)) * (s > 120 ? 1 : 0);
      KY = A.y - CELL * 5 * h;
      KP = 4 + (Math.floor(t / 200) % 2);
      KS = h < 0.12 ? 0.93 : 1;
      return;
    }
    const B = HOPS[i + 1];
    if (i + 1 === RIDE) {
      // 札に乗って、たおれる
      const b = at(c0, r0);
      const phi = phiAt(b, t);
      pr(c0, r0 + V0 + HT * Math.sin(phi), HT * Math.cos(phi) + TK * Math.sin(phi));
      KX = (X0 + X1) / 2;
      KY = Y;
      KP = 4 + (Math.floor(t / 110) % 2);
      KR = 0.12 * Math.sin(t / 60) * (1 - span(t, T0 + 300, T0 + FIRST));
      return;
    }
    // ひととび：着いて少し休んでから
    const len = Math.min(B.t - A.t, 330);
    const s = B.t - len;
    if (t < s) {
      KX = A.x;
      KY = A.y;
      KP = t - A.t < 90 ? 2 : tk;
      KS = t - A.t < 90 ? 0.88 : s - t < 70 ? 0.9 : 1;
      return;
    }
    const u = (t - s) / len;
    KX = lerp(A.x, B.x, u);
    KY = lerp(A.y, B.y, u) - 4 * u * (1 - u) * CELL * (i < RIDE ? 7 : 11);
    KP = 3;
  };

  // ── 8. 音 ──（たおれる波は、色ごとに 3 つずつ。ドミソ・レファラ … と上がっていく）
  const notes: Note[] = [];
  /** ハ長調の n 番目の音（0 がド） */
  const deg = (n: number) => 12 * Math.floor(n / 7) + [0, 2, 4, 5, 7, 9, 11][n % 7];
  notes.push({ t: UP[0] + 30, kind: "swish", v: 0.3 });
  for (let i = 1; i <= c0 + 2; i++) if (HOPS[i].x > 0) notes.push({ t: HOPS[i].t, n: i === c0 + 2 ? 0 : -8 + 3 * (i - 1), kind: "pluck", v: i === c0 + 2 ? 0.42 : 0.28 });
  for (let j = 0; j < 24; j++) notes.push({ t: Math.round(waveT((DMAX * (j + 0.5)) / 24) + FALL * 0.85), n: deg(Math.floor(j / 3) + 2 * (j % 3)), kind: j % 3 ? "chip" : "pluck", v: j % 3 ? 0.2 : 0.42 });
  for (const l of LANDS) if (l.k > 0) notes.push({ t: l.t, n: SCALE[l.k] + 12, kind: "box", v: 0.26 });
  const done = T0 + CHAIN + FALL;
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: done + 60 + i * 40, n, kind: "box", v: 0.36 }));
  notes.push({ t: done + 90, n: 24, kind: "bell", v: 0.24 });
  notes.push({ t: DROP[0] + 20, kind: "swish", v: 0.36 });
  for (let j = 0; j < 4; j++) notes.push({ t: DROP[0] + 140 + j * 190, n: deg(11 - 2 * j), kind: "chip", v: 0.14 });
  notes.push({ t: OFF + 10, n: 12, kind: "pluck", v: 0.3 });

  const COLS = Array.from({ length: cols }, (_, j) => (j % 2 ? cols - 1 - (j >> 1) : j >> 1)); // 外の列から、まん中へ

  return {
    end: END,
    // カードの見本：もう少しで「夢中」がそろうところ（右に、まだ立っている白い札）
    preview: 4150,
    notes,
    dispose() {
      for (const c of [PIC, ...FR, ...SHIRO, ...NOTES]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= UP[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      TM = ctx.getTransform();
      ctx.lineJoin = "round";
      ctx.imageSmoothingEnabled = true;
      // ── 床（白紙）。落ちた札の所は、もうない ──
      ctx.fillStyle = env.paper;
      if (t < DROP[0]) ctx.fillRect(0, 0, W, H);
      else if (t < DROP[1]) {
        ctx.beginPath();
        for (const b of CARDS) {
          if (t >= b.d0) continue;
          const y0 = b.r === 0 ? 0 : rY1[b.r - 1];
          ctx.rect(xs[b.c], y0, xs[b.c + 1] - xs[b.c], rY1[b.r] + 0.5 - y0);
        }
        ctx.fill();
      }
      const ORDER: number[] = [];
      for (const c of COLS) {
        // 列の中の順：表（白）が見える札は奥から手前へ、裏（色）が見える札は手前から奥へ（奥の札が、手前の札の上にのる）
        ORDER.length = 0;
        for (let r = 0; r < rows; ) {
          let e = r;
          while (e + 1 < rows) {
            const b = at(c, e + 1);
            if (t < b.t0 || phiAt(b, t) <= EDGE[e + 1]) break;
            e++;
          }
          for (let q = e; q >= r; q--) ORDER.push(q);
          r = e + 1;
        }
        for (let i = 0; i < ORDER.length; i++) {
          const r = ORDER[i];
          const b = at(c, r);
          if (t >= b.d0) {
            // 落ちる：手前のふちを軸に、奥がしずんで、下へ
            const u = span(t, b.d0, b.d0 + DROP_LEN);
            if (u >= 1) continue;
            const phi = lerp(PREST, EDGE[r] - 0.05, u * u);
            const z = HT * CP - HT * Math.cos(phi) - 9 * u * u * u;
            ctx.globalAlpha = 1 - smooth((u - 0.72) / 0.28);
            moving(ctx, b, r + V0 + HT * SP - HT * Math.sin(phi), z, phi, b.lean * u);
            ctx.globalAlpha = 1;
          } else if (isRest(b, t)) {
            let j = i;
            while (j + 1 < ORDER.length && ORDER[j + 1] === ORDER[j] - 1 && isRest(at(c, ORDER[j + 1]), t) && t < at(c, ORDER[j + 1]).d0) j++;
            resting(ctx, c, ORDER[j], r);
            i = j;
          } else if (t >= b.t0) moving(ctx, b, r + V0, 0, phiAt(b, t), b.lean * Math.sin(Math.PI * span(t, b.t0, b.t0 + b.len)));
          else if (t >= b.a0 + UP_LEN) standing(ctx, b);
          else if (t > b.a0) {
            ctx.globalAlpha = smooth(span(t, b.a0, b.a0 + UP_LEN * 0.5));
            moving(ctx, b, r + V0, 0, phiAt(b, t), 0);
            ctx.globalAlpha = 1;
          }
        }
      }
      // ── 光が、絵の上を横切る ──
      const gl = span(t, T0 + CHAIN + FALL - 60, T0 + CHAIN + FALL + 640);
      if (gl > 0 && gl < 1 && !mini) {
        const bw = (W + H * 0.5) * 0.17; // 光の帯のはば
        const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
        g.addColorStop(0, "rgba(255,255,255,0)");
        g.addColorStop(0.5, "rgba(255,255,255,0.42)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.translate(lerp(-bw, W + H * 0.5 + bw, easeInOut(gl)), 0);
        ctx.rotate(0.42);
        ctx.fillStyle = g;
        ctx.fillRect(-bw / 2, -H * 0.3 - W * 0.2, bw, H * 1.7 + W * 0.4);
        ctx.setTransform(TM);
      }
      // ── 札に飛びのったとき・色へとんだときの、輪と音ぷ ──
      if (!mini) {
        const hit = span(t, T0 - 30, T0 + 300);
        if (hit > 0 && hit < 1) {
          const h = HOPS[RIDE - 1];
          ctx.beginPath();
          for (let j = 0; j < 7; j++) {
            const a = Math.PI * (1.08 + (0.84 * j) / 6);
            const r1 = CELL * (12 + 6 * easeOut(hit, 2));
            const r2 = r1 + CELL * 5 * (1 - hit);
            ctx.moveTo(h.x + Math.cos(a) * r1, h.y - CELL * 4 + Math.sin(a) * r1);
            ctx.lineTo(h.x + Math.cos(a) * r2, h.y - CELL * 4 + Math.sin(a) * r2);
          }
          ctx.globalAlpha = 1 - hit;
          ctx.strokeStyle = dyes[1];
          ctx.lineWidth = Math.max(1.4, CELL * 0.8);
          ctx.lineCap = "round";
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        for (const l of LANDS) {
          const u = span(t, l.t - 20, l.t + 760);
          if (u <= 0 || u >= 1 || t >= DROP[0]) continue;
          const e = easeOut(u, 2);
          if (u < 0.6) {
            ctx.globalAlpha = 0.85 * (1 - u / 0.6);
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = Math.max(1, CELL * 0.8 * (1 - u));
            ctx.beginPath();
            ctx.ellipse(l.x, l.y, CELL * (5 + 12 * e), CELL * (1.6 + 4 * e), 0, 0, TAU);
            ctx.stroke();
          }
          ctx.globalAlpha = 1 - smooth((u - 0.6) / 0.4);
          const im = NOTES[l.k];
          const w = im.width / dpr;
          const h = im.height / dpr;
          ctx.drawImage(im, l.x + CELL * (7 + 1.6 * Math.sin(u * 7)), l.y - CELL * (13 + 13 * e), w, h);
          ctx.globalAlpha = 1;
        }
      }
      // ── しろ ──
      if (t > RUN - 300 && t < OFF + 620) {
        shiroAt(t);
        ctx.fillStyle = inkA(0.16);
        ctx.beginPath();
        if (t < OFF) {
          ctx.ellipse(KX, KY + CELL * 0.2, CELL * 5.4, CELL * 1.2, 0, 0, TAU);
          ctx.fill();
        }
        ctx.save();
        ctx.translate(KX, KY);
        ctx.rotate(KR);
        ctx.scale(2 - KS, KS);
        ctx.drawImage(SHIRO[KP], -9 * CELL, -18 * CELL, 18 * CELL, 18 * CELL);
        ctx.restore();
      }
    },
  };
};
