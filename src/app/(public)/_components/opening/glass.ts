/*
 * おまけの演出「ステンドグラス」：画面いっぱいの白紙に、えんぴつの線が ひとりでに走って、ステンドグラスの まどの下絵になる
 * （とがった アーチ・上に 8 まいの花びらの まるいまど・まん中に しろの顔（バンダナは 8 色）・♪・下に 花。ふちは 8 色の小さな四角）。
 * 線が 上から 黒い なまりの線に かわると、うしろから あたたかい光：まず しろの顔から 白いガラスに 光が広がって、
 * 赤（ド）・オレンジ（レ）… ピンク（高いド）の順に、同じ色の ガラスが いっせいに ともる。上から ぼんやり光って、光の すじと、きらきらの ちり。
 * さいごは、まどが まん中から 2 まいの とびらになって、光の中へ ひらいて、下のページが見える。
 * v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜1950：えんぴつの線（ふち・アーチ → まるいまど → しろの顔 → ♪と花 → 光のすじの線 → ひし形と ふちの区切り）
 * - 1950〜2300：えんぴつの線が、上から なまりの線に（さかい目は あたたかく光る）。2300〜2900：しろの顔から、白いガラスに 光が広がる
 * - 2900〜4820：ドレミファソラシドの順に、240 ミリ秒ごとに 1 色ずつ ともる（ぱっと白く光って、色に おちつく）。2300〜：ちりが 舞う
 * - 4880〜5440：上から ぼんやり光って、光のすじ。5450〜7000：まん中から 2 まいの とびらが、むこうへ ひらく。7200 で終わり
 *
 * 作り：
 * - ガラスは 1 まいずつ「わくの線（点のならび）」で作る（中に べつの ガラスがあるときは、あな の線も）。同じ線から、
 *   えんぴつ（少し ゆらした点）・なまりの線・ガラスの絵・ともす所の形（Path2D。いつも evenodd）を作る。
 *   光のすじの線と輪は、絵と かさなる所を はじめに切って、とぎれとぎれの線にしておく（毎こま 切りぬかなくてよい）
 * - はじめに描いておく絵：ぜんぶ ともった ガラス（色・光のむら・あわ・なまりの線まで。GLASS）と、それを小さくしたもの（ぼんやり光る用）
 * - 毎こまの絵は、すきまのない 2 まい（MAIN・AUX）。中身は「すすみ」だけで決まる（先へは 足していく。もどるときは はじめから）：
 *   えんぴつの線は できたら MAIN に足す。なまりの線は 上から 列ごとに AUX（光の前の絵）から うつし、AUX のその帯には 白い光を つけておく。
 *   白い光は「外は MAIN・中は AUX」で円を広げ、広がりきったら 2 まいを入れかえる。色は MAIN に 1 だんずつ足す（いま ともる色だけ 毎こま 形で切って置く）。
 *   ぼんやり光るのも 上から 帯ごとに MAIN に描きこむ。帯の さかい目は いつも同じなので、いつ描いても 同じ絵になる
 * - 1 こまに 画面全体を 描くのは だいたい 1 回分（重いのは 絵を広げて置くことと、全面のグラデーション。毎こまは 使わない）。ぼかしの filter・shadowBlur も 使わない
 * - とびらは、MAIN を たての 細い帯に切って（切り出す所は 整数の点。Safari がおそくならないように）、帯ごとに 遠近の大きさで置く
 * - 種で、ひし形の色・ちりの場所・ガラスの むらが変わる。裏の絵は make の さいごに 本当に描き終えておく。終わったら dispose で 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, hash, lerp, mixHex, noise, rng, SCALE, smooth, span } from "./util";

const END = 7200;
const DRAW: [number, number] = [150, 1950]; // えんぴつ
const LEADT: [number, number] = [1950, 2300]; // なまりの線に（上から）
const WARM: [number, number] = [2300, 2900]; // 白いガラスに 光が広がる
const COL0 = 2900; // ド（ここから 240 ミリ秒ごとに 1 色）
const COL_GAP = 240;
const OPEN: [number, number] = [5450, 7000]; // とびらが ひらく
const TAU = Math.PI * 2;
const INK = "#1f2547";
const PENCIL = "rgba(64,66,84,0.62)";
const LEAD = "#2a2b37";

type Ctx = CanvasRenderingContext2D;
/** 線（点のならび）。clip：0 なし・1 アーチの中で、絵のない所だけ（光のすじの線）・2 アーチの外（ひし形）。t0・dur：えんぴつで描く時刻 */
type Loop = { p: Float32Array; cum: Float32Array; len: number; closed: boolean; clip: number; t0: number; dur: number; grp: number };
/** ガラス 1 まい。loops：わく（はじめ）と あな。k：色の番号（0〜7。8 は白いガラス）。kind：f 絵・s ふち・d ひし形 */
type Cell = { loops: number[]; k: number; col: string; kind: "f" | "s" | "d"; cx: number; cy: number; r: number };

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 59) * 7919 + 131);
  const tall = H >= W * 1.05;
  const STEP = mini ? 3 : 4; // 曲線の点の間かく（px）

  // ── 1. 線とガラス ──
  const LOOPS: Loop[] = [];
  const CELLS: Cell[] = [];
  /** 線を足す（pts：x, y, x, y …） */
  const addLoop = (pts: number[], closed: boolean, grp: number, clip = 0) => {
    const n = pts.length / 2;
    const p = new Float32Array(pts);
    const cum = new Float32Array(n + 1);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
    cum[n] = cum[n - 1] + (closed ? Math.hypot(p[0] - p[(n - 1) * 2], p[1] - p[(n - 1) * 2 + 1]) : 0);
    LOOPS.push({ p, cum, len: cum[n], closed, clip, t0: 0, dur: 0, grp });
    return LOOPS.length - 1;
  };
  const addCell = (loops: number[], k: number, col: string, kind: Cell["kind"]) => {
    const p = LOOPS[loops[0]].p;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i]);
      x1 = Math.max(x1, p[i]);
      y0 = Math.min(y0, p[i + 1]);
      y1 = Math.max(y1, p[i + 1]);
    }
    CELLS.push({ loops, k, col, kind, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, r: Math.max(2, Math.hypot(x1 - x0, y1 - y0) / 2) });
  };
  /** 円の弧の点（a0 → a1） */
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number, out: number[] = []) => {
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / STEP));
    for (let i = 0; i <= n; i++) {
      const a = lerp(a0, a1, i / n);
      out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    return out;
  };
  const ellPts = (cx: number, cy: number, rx: number, ry: number, rot: number) => {
    const out: number[] = [];
    const n = Math.max(8, Math.ceil((Math.PI * (rx + ry)) / STEP));
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      out.push(cx + x * c - y * s, cy + x * s + y * c);
    }
    return out;
  };
  /** 2 次の曲線の点 */
  const quadPts = (x0: number, y0: number, qx: number, qy: number, x1: number, y1: number, out: number[] = [], skipFirst = false) => {
    const n = Math.max(2, Math.ceil((Math.hypot(qx - x0, qy - y0) + Math.hypot(x1 - qx, y1 - qy)) / STEP));
    for (let i = skipFirst ? 1 : 0; i <= n; i++) {
      const u = i / n;
      const m = 1 - u;
      out.push(m * m * x0 + 2 * m * u * qx + u * u * x1, m * m * y0 + 2 * m * u * qy + u * u * y1);
    }
    return out;
  };
  const linePts = (x0: number, y0: number, x1: number, y1: number, out: number[] = [], skipFirst = false) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (STEP * 3)));
    for (let i = skipFirst ? 1 : 0; i <= n; i++) out.push(lerp(x0, x1, i / n), lerp(y0, y1, i / n));
    return out;
  };
  const rectPts = (x: number, y: number, w: number, h: number) => [...linePts(x, y, x + w, y), ...linePts(x + w, y, x + w, y + h, [], true), ...linePts(x + w, y + h, x, y + h, [], true), ...linePts(x, y + h, x, y, [], true).slice(0, -2)];
  const PALE = ["#fffaf0", "#f3f7ff", "#fff3dc"];

  // ふち（8 色の四角が、ぐるっと）
  const B = Math.max(mini ? 4 : 9, S * 0.045);
  const fx0 = B;
  const fy0 = B;
  const fx1 = W - B;
  const fy1 = H - B;
  const FW = fx1 - fx0;
  const FH = fy1 - fy0;
  {
    // 上・右・下・左の順に、角から（四角の大きさは、だいたい B × 1.3B）
    const sides: [number, number, number, number][] = [
      [0, 0, W, 0],
      [W, 0, W, H],
      [W, H, 0, H],
      [0, H, 0, 0],
    ];
    let idx = 0;
    for (const [x0, y0, x1, y1] of sides) {
      const L = Math.hypot(x1 - x0, y1 - y0) - B;
      const n = Math.max(2, Math.round(L / (B * 1.3)));
      const dx = (x1 - x0) / Math.hypot(x1 - x0, y1 - y0);
      const dy = (y1 - y0) / Math.hypot(x1 - x0, y1 - y0);
      // 角の四角、つぎに 辺の四角
      const corner = [x0, y0, x0 + dx * B, y0 + dy * B, x0 + dx * B - dy * B, y0 + dy * B + dx * B, x0 - dy * B, y0 + dx * B];
      addCell([addLoop(corner, true, 5)], idx % 8, dyes[idx % 8], "s");
      idx++;
      const segL = (Math.hypot(x1 - x0, y1 - y0) - B * 2) / (n - 1);
      for (let i = 0; i < n - 1; i++) {
        const s0 = B + i * segL;
        const s1 = s0 + segL;
        const q = [x0 + dx * s0, y0 + dy * s0, x0 + dx * s1, y0 + dy * s1, x0 + dx * s1 - dy * B, y0 + dy * s1 + dx * B, x0 + dx * s0 - dy * B, y0 + dy * s0 + dx * B];
        addCell([addLoop(q, true, 5)], idx % 8, dyes[idx % 8], "s");
        idx++;
      }
    }
  }

  // アーチ（とがった アーチ。外の線・中の線と、そのあいだの帯）
  const BW = Math.max(mini ? 3 : 6, S * 0.032);
  const A = tall ? FW : Math.min(FW * 0.5, (FH * 0.8) / 0.866);
  const ax0 = (W - A) / 2;
  const ax1 = ax0 + A;
  const apexY = fy0 + (tall ? 0 : FH * 0.02);
  const SY = apexY + A * 0.866; // アーチの曲がりはじめ
  const LCX = ax0 + A; // 左の弧の中心（右がわ）
  const RCX = ax0; // 右の弧の中心（左がわ）
  const Ri = A - BW;
  const apexA = Math.atan2(-Math.sqrt(A * A - (A / 2) ** 2), -A / 2); // 外の てっぺんの角度（左の弧）
  const apexAi = Math.atan2(-Math.sqrt(Ri * Ri - (A / 2) ** 2), -A / 2);
  // 左の弧：中心 (LCX, SY)、角度 π → (2π + apexA)。右の弧：中心 (RCX, SY)、角度 (π − apexA) → 2π（てっぺんから右下へ）
  const leftArc = (r: number, a1: number, out: number[], skipFirst = false) => {
    const pts = arcPts(LCX, SY, r, Math.PI, Math.PI * 2 + a1);
    for (let i = skipFirst ? 2 : 0; i < pts.length; i++) out.push(pts[i]);
  };
  const rightArc = (r: number, a1: number, out: number[], skipFirst = false) => {
    const pts = arcPts(RCX, SY, r, Math.PI - a1, Math.PI * 2);
    for (let i = skipFirst ? 2 : 0; i < pts.length; i++) out.push(pts[i]);
  };
  const OUTLINE: number[] = [];
  linePts(ax0, fy1, ax0, SY, OUTLINE);
  leftArc(A, apexA, OUTLINE, true);
  rightArc(A, apexA, OUTLINE, true);
  linePts(ax1, SY, ax1, fy1, OUTLINE, true);
  const INNER: number[] = [];
  linePts(ax0 + BW, fy1, ax0 + BW, SY, INNER);
  leftArc(Ri, apexAi, INNER, true);
  rightArc(Ri, apexAi, INNER, true);
  linePts(ax1 - BW, SY, ax1 - BW, fy1, INNER, true);
  const toPath = (pts: ArrayLike<number>, closed = true, P = new Path2D()) => {
    P.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) P.lineTo(pts[i], pts[i + 1]);
    if (closed) P.closePath();
    return P;
  };
  const cellPath = (c: Cell, P = new Path2D()) => {
    for (const l of c.loops) toPath(LOOPS[l].p, LOOPS[l].closed, P);
    return P;
  };
  const IN_PATH = toPath(INNER);
  const outArch = (x: number, y: number) => {
    if (x < ax0 || x > ax1) return true;
    if (y >= SY) return false;
    return Math.hypot(x - LCX, y - SY) > A || Math.hypot(x - RCX, y - SY) > A;
  };
  /** アーチの中（中の線の内がわ）か */
  const inArch = (x: number, y: number) => {
    if (x < ax0 + BW || x > ax1 - BW || y > fy1) return false;
    if (y >= SY) return true;
    return Math.hypot(x - LCX, y - SY) <= Ri && Math.hypot(x - RCX, y - SY) <= Ri;
  };
  addLoop(OUTLINE, false, 0);
  addLoop(INNER, false, 0);
  // 帯（青と 水色が かわりばんこ）
  {
    let j = 0;
    const band = (ptsO: number[], ptsI: number[]) => {
      const q = [...ptsO];
      for (let i = ptsI.length - 2; i >= 0; i -= 2) q.push(ptsI[i], ptsI[i + 1]);
      const k = j % 2 ? 4 : 5;
      addCell([addLoop(q, true, 5)], k, dyes[k], "s");
      j++;
    };
    const arcN = Math.max(3, Math.round((Math.abs(apexA + Math.PI) * A) / (BW * 3.4)));
    // 左の弧（π → 2π + apexA）
    for (let i = 0; i < arcN; i++) {
      const a0 = lerp(Math.PI, Math.PI * 2 + apexA, i / arcN);
      const a1 = lerp(Math.PI, Math.PI * 2 + apexA, (i + 1) / arcN);
      const b0 = lerp(Math.PI, Math.PI * 2 + apexAi, i / arcN);
      const b1 = lerp(Math.PI, Math.PI * 2 + apexAi, (i + 1) / arcN);
      band(arcPts(LCX, SY, A, a0, a1), arcPts(LCX, SY, Ri, b0, b1));
    }
    for (let i = 0; i < arcN; i++) {
      const a0 = lerp(Math.PI - apexA, Math.PI * 2, i / arcN);
      const a1 = lerp(Math.PI - apexA, Math.PI * 2, (i + 1) / arcN);
      const b0 = lerp(Math.PI - apexAi, Math.PI * 2, i / arcN);
      const b1 = lerp(Math.PI - apexAi, Math.PI * 2, (i + 1) / arcN);
      band(arcPts(RCX, SY, A, a0, a1), arcPts(RCX, SY, Ri, b0, b1));
    }
    // たての 辺
    const vn = Math.max(1, Math.round((fy1 - SY) / (BW * 3.4)));
    for (let i = 0; i < vn; i++) {
      const y0 = lerp(SY, fy1, i / vn);
      const y1 = lerp(SY, fy1, (i + 1) / vn);
      band(linePts(ax0, y0, ax0, y1), linePts(ax0 + BW, y0, ax0 + BW, y1));
      band(linePts(ax1, y1, ax1, y0), linePts(ax1 - BW, y1, ax1 - BW, y0));
    }
  }

  // ── 絵（アーチの中）──
  // 上：まるいまど（8 まいの花びら）
  const RR = A * (tall ? 0.27 : 0.21);
  const mg = Math.max(3, A * 0.02);
  const RCY = SY - Math.sqrt(Math.max(0, (Ri - RR - mg) ** 2 - (A / 2) ** 2));
  const RCXc = W / 2;
  {
    const r0 = RR * 0.3;
    const r1 = RR * 0.74;
    const a0 = -Math.PI / 2 - Math.PI / 8;
    const hub = arcPts(RCXc, RCY, r0, 0, TAU).slice(0, -2);
    addCell([addLoop(hub, true, 1)], 8, "#fff6dc", "f");
    for (let i = 0; i < 8; i++) {
      const s = a0 + (i * TAU) / 8;
      const e = s + TAU / 8;
      // 花びら（外がわは、少し ふくらむ）
      const q: number[] = [];
      const n = Math.max(6, Math.ceil(((e - s) * r1) / STEP));
      for (let j = 0; j <= n; j++) {
        const a = lerp(s, e, j / n);
        const rr = r1 * (0.9 + 0.1 * Math.sin((Math.PI * j) / n));
        q.push(RCXc + Math.cos(a) * rr, RCY + Math.sin(a) * rr);
      }
      arcPts(RCXc, RCY, r0, e, s, q);
      addCell([addLoop(q, true, 1)], i, dyes[i], "f");
      // 外の輪（2 つずつ）
      for (let h = 0; h < 2; h++) {
        const ss = s + (h * TAU) / 16;
        const ee = ss + TAU / 16;
        const o: number[] = arcPts(RCXc, RCY, RR, ss, ee);
        const n2 = Math.max(4, Math.ceil(((ee - ss) * r1) / STEP));
        for (let j = n2; j >= 0; j--) {
          const a = lerp(ss, ee, j / n2);
          const jj = (h * n2 + j) / (2 * n2);
          const rr = r1 * (0.9 + 0.1 * Math.sin(Math.PI * jj));
          o.push(RCXc + Math.cos(a) * rr, RCY + Math.sin(a) * rr);
        }
        addCell([addLoop(o, true, 1)], 8, PALE[(i * 2 + h) % 2], "f");
      }
    }
  }
  // まん中：しろの顔（紙の角が少し折れている。バンダナは 8 色）
  const fw = A * (tall ? 0.46 : 0.36);
  const fh = fw * 0.92;
  const FCX = W / 2;
  const FY0 = RCY + RR + Math.max(mg * 2, A * 0.035);
  const FY1 = FY0 + fh;
  const FCY = (FY0 + FY1) / 2;
  {
    const X0 = FCX - fw / 2;
    const X1 = FCX + fw / 2;
    const cr = fw * 0.12;
    const fd = fw * 0.17;
    const yb0 = FY0 + fh * 0.22;
    const yb1 = FY0 + fh * 0.4;
    // 上（バンダナの上）
    const top: number[] = [];
    linePts(X0, yb0, X0, FY0 + cr, top);
    arcPts(X0 + cr, FY0 + cr, cr, Math.PI, Math.PI * 1.5, top);
    linePts(X0 + cr, FY0, X1 - fd, FY0, top, true);
    linePts(X1 - fd, FY0, X1 - fd, FY0 + fd, top, true);
    linePts(X1 - fd, FY0 + fd, X1, FY0 + fd, top, true);
    linePts(X1, FY0 + fd, X1, yb0, top, true);
    linePts(X1, yb0, X0, yb0, top, true);
    addCell([addLoop(top.slice(0, -2), true, 2)], 8, "#ffffff", "f");
    addCell([addLoop([X1 - fd, FY0, X1, FY0 + fd, X1 - fd, FY0 + fd], true, 2)], 8, "#dfe6f3", "f");
    // バンダナ（8 色）
    for (let i = 0; i < 8; i++) {
      const x0 = lerp(X0, X1, i / 8);
      const x1 = lerp(X0, X1, (i + 1) / 8);
      addCell([addLoop(rectPts(x0, yb0, x1 - x0, yb1 - yb0), true, 2)], i, dyes[i], "f");
    }
    // バンダナの はし（左へ 2 まい。白）
    const tail = (ty: number, rot: number, len: number) => {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const w = len * 0.32;
      const q = quadPts(X0, ty - w * 0.5, X0 + (-len * 0.5) * c - -w * s, ty + -len * 0.5 * s + -w * c, X0 + -len * c, ty + -len * s);
      quadPts(X0 + -len * c, ty + -len * s, X0 + (-len * 0.5) * c - w * s, ty + -len * 0.5 * s + w * c, X0, ty + w * 0.5, q, true);
      addCell([addLoop(q.slice(0, -2), true, 2)], 8, "#f6f8ff", "f");
    };
    tail(yb0 + (yb1 - yb0) * 0.3, -0.42, fw * 0.26);
    tail(yb1 - (yb1 - yb0) * 0.2, 0.38, fw * 0.23);
    // 下（顔）：目・ほっぺの あな
    const eyes = [ellPts(FCX - fw * 0.17, yb1 + fh * 0.2, fw * 0.045, fw * 0.075, 0), ellPts(FCX + fw * 0.17, yb1 + fh * 0.2, fw * 0.045, fw * 0.075, 0)];
    const cheeks = [ellPts(FCX - fw * 0.31, yb1 + fh * 0.34, fw * 0.07, fw * 0.045, 0), ellPts(FCX + fw * 0.31, yb1 + fh * 0.34, fw * 0.07, fw * 0.045, 0)];
    const bot: number[] = [];
    linePts(X0, yb1, X1, yb1, bot);
    linePts(X1, yb1, X1, FY1 - cr, bot, true);
    arcPts(X1 - cr, FY1 - cr, cr, 0, Math.PI / 2, bot);
    linePts(X1 - cr, FY1, X0 + cr, FY1, bot, true);
    arcPts(X0 + cr, FY1 - cr, cr, Math.PI / 2, Math.PI, bot);
    linePts(X0, FY1 - cr, X0, yb1, bot, true);
    const eL = eyes.map((e) => addLoop(e, true, 2));
    const cL = cheeks.map((e) => addLoop(e, true, 2));
    addCell([addLoop(bot.slice(0, -2), true, 2), ...eL, ...cL], 8, "#ffffff", "f");
    for (const l of eL) addCell([l], 8, "#2b3270", "f");
    for (const l of cL) addCell([l], 7, dyes[7], "f");
    // 口（線だけ）
    addLoop(arcPts(FCX, yb1 + fh * 0.3, fw * 0.075, Math.PI * 0.15, Math.PI * 0.85), false, 2);
  }
  // ♪（顔の左右）
  const note = (nx: number, ny: number, s: number, k: number) => {
    const rx = s * 0.55;
    const ry = s * 0.4;
    addCell([addLoop(ellPts(nx, ny, rx, ry, -0.42), true, 3)], k, dyes[k], "f");
    const sx = nx + rx * 0.82;
    const top = ny - s * 2.3;
    addLoop(linePts(sx, ny - ry * 0.35, sx, top), false, 3);
    const q = quadPts(sx, top, sx + s * 0.9, top + s * 0.3, sx + s * 0.85, top + s * 1.25);
    quadPts(sx + s * 0.85, top + s * 1.25, sx + s * 0.45, top + s * 0.62, sx, top + s * 0.75, q, true);
    addCell([addLoop(q, true, 3)], k, dyes[k], "f");
  };
  {
    const side = (W / 2 - fw / 2 - (ax0 + BW)) / 2;
    const s = Math.min(side * 0.42, A * 0.066);
    note(ax0 + BW + side - s * 0.3, FCY + fh * 0.18, s, 6);
    note(W - (ax0 + BW + side) - s * 0.3, FCY - fh * 0.05, s, 5);
  }
  // 下：花（3 つ。花びら 5 まい・まん中・葉 2 まい・くき）
  {
    const fr = A * (tall ? 0.105 : 0.075);
    const room = fy1 - FY1;
    const fyc = FY1 + room * (tall ? 0.38 : 0.42);
    const flower = (x: number, y: number, k: number, rot: number) => {
      const r0 = fr * 0.32;
      addCell([addLoop(arcPts(x, y, r0, 0, TAU).slice(0, -2), true, 3)], 1, dyes[1], "f");
      for (let i = 0; i < 5; i++) {
        const s0 = rot + (i * TAU) / 5;
        const e0 = s0 + TAU / 5;
        const q: number[] = [];
        const n = Math.max(6, Math.ceil(((e0 - s0) * fr) / STEP));
        for (let j = 0; j <= n; j++) {
          const a = lerp(s0, e0, j / n);
          const rr = fr * (0.72 + 0.28 * Math.sin((Math.PI * j) / n));
          q.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        arcPts(x, y, r0, e0, s0, q);
        addCell([addLoop(q, true, 3)], k, dyes[k], "f");
      }
      // くき・葉
      const sy0 = y + fr * 0.72;
      addLoop(linePts(x, sy0, x, fy1), false, 3);
      for (const [d, ly] of [
        [-1, sy0 + (fy1 - sy0) * 0.3],
        [1, sy0 + (fy1 - sy0) * 0.55],
      ]) {
        const tx = x + d * fr * 1.25;
        const ty = ly - fr * 0.55;
        const q = quadPts(x, ly, x + d * fr * 0.45, ly - fr * 0.7, tx, ty);
        quadPts(tx, ty, x + d * fr * 0.85, ly + fr * 0.12, x, ly, q, true);
        addCell([addLoop(q.slice(0, -2), true, 3)], 3, dyes[3], "f");
      }
    };
    const gap = Math.min((A - BW * 2) / 3.2, fr * 3.1);
    flower(W / 2 - gap, fyc + fr * 0.35, 0, 0.3);
    flower(W / 2, fyc - fr * 0.25, 2, -0.2);
    flower(W / 2 + gap, fyc + fr * 0.35, 7, 0.1);
  }

  // 光のすじの線（顔のまん中から、アーチの中へ）と、輪。絵と かさなる所は 切って、とぎれとぎれの線にする（毎こま 切りぬかなくてよいように）
  const RAYS = mini ? 14 : 24;
  const FARR = Math.hypot(Math.max(FCX, W - FCX), Math.max(FCY, H - FCY));
  const RINGS = [A * 0.5, A * 0.8, A * 1.15].filter((r) => r < FARR * 0.92);
  {
    // 絵の所（1 点 1 マスの目印）
    const mw = Math.ceil(W);
    const mh = Math.ceil(H);
    const M = canvas(mw, mh);
    const mx = M.getContext("2d", { willReadFrequently: true });
    let md: Uint8ClampedArray | null = null;
    if (mx) {
      mx.fillStyle = "#000";
      for (const c of CELLS) if (c.kind === "f") mx.fill(cellPath(c), "evenodd");
      md = mx.getImageData(0, 0, mw, mh).data;
    }
    M.width = M.height = 0;
    const vis = (x: number, y: number) => inArch(x, y) && (!md || md[(Math.min(mh - 1, Math.max(0, Math.floor(y))) * mw + Math.min(mw - 1, Math.max(0, Math.floor(x)))) * 4 + 3] < 128);
    /** 線を 2 px ごとに しらべて、見える所だけの 線にして足す（keep：のこす点の間かく） */
    const runs = (at: (u: number) => [number, number], L: number, closed: boolean, grp: number, ok: (x: number, y: number) => boolean, straight: boolean) => {
      const n = Math.max(2, Math.ceil(L / 2));
      const vs: boolean[] = [];
      const ps: [number, number][] = [];
      for (let i = 0; i <= n; i++) {
        const q = at((i / n) * L);
        ps.push(q);
        vs.push(ok(q[0], q[1]));
      }
      if (closed && vs.every(Boolean)) {
        const out: number[] = [];
        for (let i = 0; i < n; i += straight ? n : 2) out.push(ps[i][0], ps[i][1]);
        addLoop(out, true, grp);
        return;
      }
      let i = 0;
      while (i <= n) {
        if (!vs[i]) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 <= n && vs[j + 1]) j++;
        // 1 つ外まで（絵の ふちの線の下に かくれる）
        const i0 = Math.max(0, i - 1);
        const j0 = Math.min(n, j + 1);
        const out: number[] = [];
        if (straight) out.push(ps[i0][0], ps[i0][1], ps[j0][0], ps[j0][1]);
        else {
          for (let k = i0; k < j0; k += 2) out.push(ps[k][0], ps[k][1]);
          out.push(ps[j0][0], ps[j0][1]);
        }
        if (j0 > i0) addLoop(out, false, grp);
        i = j + 1;
      }
    };
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * TAU + Math.PI / RAYS;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const r0 = fw * 0.3;
      runs((u) => [FCX + c * (r0 + u), FCY + s * (r0 + u)], FARR - r0, false, 4, vis, true);
    }
    for (const r of RINGS) runs((u) => [FCX + Math.cos(u / r) * r, FCY + Math.sin(u / r) * r], TAU * r, true, 4, vis, false);

    // アーチの外：ひし形（ほとんどは白いガラス。ななめの すじに 色）
    const D = Math.max(mini ? 12 : 22, S * 0.11);
    const inField = (x: number, y: number) => x >= fx0 - 0.5 && x <= fx1 + 0.5 && y >= fy0 - 0.5 && y <= fy1 + 0.5;
    const okD = (x: number, y: number) => inField(x, y) && outArch(x, y);
    const u0 = Math.floor((fx0 + fy0) / D) - 1;
    const u1 = Math.ceil((fx1 + fy1) / D) + 1;
    const v0 = Math.floor((fx0 - fy1) / D) - 1;
    const v1 = Math.ceil((fx1 - fy0) / D) + 1;
    for (let i = u0; i <= u1; i++)
      for (let j = v0; j <= v1; j++) {
        const cu = (i + 0.5) * D;
        const cv = (j + 0.5) * D;
        const cx = (cu + cv) / 2;
        const cy = (cu - cv) / 2;
        const cor: [number, number][] = [
          [cx, cy - D / 2],
          [cx + D / 2, cy],
          [cx, cy + D / 2],
          [cx - D / 2, cy],
        ];
        // アーチの外で、ふちの内がわに かかるものだけ
        if (![[cx, cy], ...cor].some(([x, y]) => x > fx0 && x < fx1 && y > fy0 && y < fy1 && outArch(x, y))) continue;
        // ななめの すじに 色（すじにそって ドレミファソラシド）。横長は 少なめ
        const colored = (((i - j) % 3) + 3) % 3 === 0 && (tall || (((i + j) % 2) + 2) % 2 === 0) && hash(i * 7 + env.seed, j * 13) < 0.92;
        const k = colored ? ((((i + j) >> 1) % 8) + 8) % 8 : 8;
        const col = colored ? dyes[k] : PALE[(((i + j) % 3) + 3) % 3];
        const cell = addLoop(cor.flat(), true, 5);
        LOOPS[cell].clip = 9; // 線は べつに作る（このわくは、ガラスの形だけに使う）
        addCell([cell], k, col, "d");
        // 線：まるごと見えるなら そのまま、かかるなら 辺ごとに 見える所だけ
        if (cor.every(([x, y]) => okD(x, y))) LOOPS[cell].clip = 0;
        else
          for (let e = 0; e < 4; e++) {
            const [ax, ay] = cor[e];
            const [bx, by] = cor[(e + 1) % 4];
            const L = Math.hypot(bx - ax, by - ay);
            runs((u) => [lerp(ax, bx, u / L), lerp(ay, by, u / L)], L, false, 5, okD, true);
          }
      }
  }

  // ── 2. えんぴつで描く 時刻（グループごとに、少しずつ ずらして）──
  // 線として描くもの（clip 9 は、ガラスの形だけの わく）
  const LINES = LOOPS.map((_, i) => i).filter((i) => LOOPS[i].clip !== 9);
  const GRP: [number, number][] = [
    [DRAW[0], 700],
    [450, 1100],
    [700, 1350],
    [1000, 1650],
    [1200, 1800],
    [1250, DRAW[1]],
  ];
  {
    const byG: number[][] = GRP.map(() => []);
    for (const i of LINES) byG[LOOPS[i].grp].push(i);
    byG.forEach((ids, g) => {
      const [g0, g1] = GRP[g];
      // ふちの四角・ひし形は、上から下へ（場所で ならべる）
      if (g === 5) ids.sort((a, b) => LOOPS[a].p[1] + LOOPS[a].p[0] * 0.3 - (LOOPS[b].p[1] + LOOPS[b].p[0] * 0.3));
      const n = ids.length;
      ids.forEach((id, j) => {
        const l = LOOPS[id];
        const t0 = g0 + (g1 - g0) * 0.62 * (n > 1 ? j / (n - 1) : 0) + (g === 5 ? 0 : 40 * R0());
        l.t0 = t0;
        l.dur = Math.max(60, Math.min(g1 - t0, Math.max(90, l.len / ((S * 1.1) / 1000))));
      });
    });
  }
  // できあがる順（えんぴつの たまりに足す順）
  const ORDER = LINES.slice().sort((a, b) => LOOPS[a].t0 + LOOPS[a].dur - (LOOPS[b].t0 + LOOPS[b].dur) || a - b);
  const ENDS = ORDER.map((i) => LOOPS[i].t0 + LOOPS[i].dur);

  // ── 3. ともす形（いつも evenodd）──
  const loopPath = (i: number, P: Path2D) => toPath(LOOPS[i].p, LOOPS[i].closed, P);
  // 白い光：アーチの中（絵の所は のぞく）＋ 白い絵 ＋ 白いひし形
  const W_IN = toPath(INNER);
  for (const c of CELLS) if (c.kind === "f") cellPath(c, W_IN);
  const W_F = new Path2D();
  const W_D = new Path2D();
  const K_S = Array.from({ length: 8 }, () => new Path2D());
  const K_D = Array.from({ length: 8 }, () => new Path2D());
  const K_F = Array.from({ length: 8 }, () => new Path2D()); // ぱっと光る所（切りぬかない）
  for (const c of CELLS) {
    if (c.k === 8) cellPath(c, c.kind === "d" ? W_D : W_F);
    else {
      cellPath(c, c.kind === "d" ? K_D[c.k] : K_S[c.k]);
      cellPath(c, K_F[c.k]);
    }
  }
  // アーチの外（ひし形を 切りぬく形）
  const SP = new Path2D();
  SP.rect(fx0, fy0, FW, FH);
  toPath(OUTLINE, true, SP);

  // ── 4. 絵 2 まい（ぜんぶ ともった ガラス・なまりの線）──
  const gq = mini ? dpr : Math.min(dpr, Math.sqrt(3.4e6 / (W * H)));
  const GLASS = canvas(W * gq, H * gq);
  const LEADC = canvas(W * gq, H * gq);
  const LW = Math.max(mini ? 1 : 1.6, S * 0.0085);
  const LEAD_P = new Path2D();
  for (const i of LINES) loopPath(i, LEAD_P);
  /** なまりの線（こい線と、まん中の 少し明るい線） */
  const strokeLead = (c: Ctx) => {
    c.lineJoin = "round";
    c.lineCap = "round";
    c.strokeStyle = LEAD;
    c.lineWidth = LW;
    c.stroke(LEAD_P);
    c.strokeStyle = "rgba(150,154,176,0.55)";
    c.lineWidth = LW * 0.32;
    c.stroke(LEAD_P);
  };
  const lit = (col: string, t: number) => mixHex(col, "#ffffff", t);
  {
    const x = GLASS.getContext("2d");
    if (x) {
      x.setTransform(GLASS.width / W, 0, 0, GLASS.height / H, 0, 0);
      x.fillStyle = "#fff6e4";
      x.fillRect(0, 0, W, H);
      const fillCell = (c: Cell) => {
        const g = x.createRadialGradient(c.cx - c.r * 0.35, c.cy - c.r * 0.4, c.r * 0.05, c.cx, c.cy, c.r * 1.15);
        const pale = c.k === 8 && c.col !== "#2b3270";
        g.addColorStop(0, lit(c.col, pale ? 0.6 : 0.5));
        g.addColorStop(0.5, pale ? c.col : lit(c.col, 0.08));
        g.addColorStop(1, mixHex(c.col, pale ? "#e9d2a8" : INK, pale ? 0.35 : 0.22));
        x.fillStyle = g;
        x.fill(cellPath(c), "evenodd");
      };
      for (const c of CELLS) if (c.kind === "s") fillCell(c);
      x.save();
      x.clip(SP, "evenodd");
      for (const c of CELLS) if (c.kind === "d") fillCell(c);
      x.restore();
      // アーチの中の白いガラス（光のすじの線と輪で 分かれた 1 まいずつ、少しずつ ちがう白）
      x.save();
      x.clip(IN_PATH);
      const rings = [0, ...RINGS, FARR * 1.1];
      for (let r = 0; r + 1 < rings.length; r++)
        for (let i = 0; i < RAYS; i++) {
          const a0 = (i / RAYS) * TAU + Math.PI / RAYS;
          const a1 = a0 + TAU / RAYS;
          const P = new Path2D();
          P.arc(FCX, FCY, rings[r + 1], a0, a1);
          P.arc(FCX, FCY, rings[r], a1, a0, true);
          P.closePath();
          const col = PALE[(i + r * 2) % 3];
          const g = x.createRadialGradient(FCX, FCY, rings[r], FCX, FCY, rings[r + 1]);
          g.addColorStop(0, lit(col, 0.7));
          g.addColorStop(1, mixHex(col, "#e8cf9f", 0.28));
          x.fillStyle = g;
          x.fill(P);
        }
      x.restore();
      for (const c of CELLS) if (c.kind === "f") fillCell(c);
      // ガラスの むら（ゆっくりした むらを、かけ算で）と、あわ・光のすじ
      if (!mini) {
        const T = canvas(128, 128);
        const tx = T.getContext("2d");
        if (tx) {
          const img = tx.createImageData(128, 128);
          for (let j = 0; j < 128; j++)
            for (let i = 0; i < 128; i++) {
              const v = noise(i / 18 + env.seed, j / 18) * 0.6 + noise(i / 6 + 3.1, j / 6 + env.seed) * 0.4;
              const o = (j * 128 + i) * 4;
              img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(205 + 50 * v);
              img.data[o + 3] = 255;
            }
          tx.putImageData(img, 0, 0);
          const pat = x.createPattern(T, "repeat");
          if (pat) {
            x.save();
            x.globalCompositeOperation = "multiply";
            x.globalAlpha = 0.55;
            x.fillStyle = pat;
            x.fillRect(0, 0, W, H);
            x.restore();
          }
          T.width = T.height = 0;
        }
        x.fillStyle = "rgba(255,255,255,0.55)";
        const nb = Math.round((W * H) / 2600);
        for (let i = 0; i < nb; i++) {
          x.beginPath();
          x.arc(W * R0(), H * R0(), 0.5 + R0() * 1.1, 0, TAU);
          x.fill();
        }
        x.strokeStyle = "rgba(255,255,255,0.16)";
        x.lineCap = "round";
        for (let i = 0; i < 26; i++) {
          const sx = W * R0();
          const sy = H * R0();
          const L = S * (0.05 + 0.12 * R0());
          x.lineWidth = 1 + R0() * 2.5;
          x.beginPath();
          x.moveTo(sx, sy);
          x.lineTo(sx + L * 0.55, sy + L * 0.83);
          x.stroke();
        }
      }
    }
    // なまりの線
    const y = LEADC.getContext("2d");
    if (y) {
      y.setTransform(LEADC.width / W, 0, 0, LEADC.height / H, 0, 0);
      strokeLead(y);
    }
  }
  // ぼんやり光る（なまりの線を のせる前の ガラスの絵を、小さくしたもの。さいごに 広げて lighter で）
  const BLOOM = canvas(Math.max(4, W / 14), Math.max(4, H / 14));
  {
    const x = BLOOM.getContext("2d");
    if (x) {
      x.imageSmoothingEnabled = true;
      x.drawImage(GLASS, 0, 0, BLOOM.width, BLOOM.height);
    }
  }
  // ガラスの絵に なまりの線も のせる（ガラスを 形で切って置くとき、ふちの線も いっしょに 置ける）
  {
    const g = GLASS.getContext("2d");
    g?.setTransform(1, 0, 0, 1, 0, 0);
    g?.drawImage(LEADC, 0, 0);
    LEADC.width = LEADC.height = 0;
  }
  /** 紙に、なまりの線だけ（光の前の絵） */
  const paintBase = (c: Ctx) => {
    c.setTransform(gq, 0, 0, gq, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.fillStyle = env.paper;
    c.fillRect(0, 0, W, H);
    strokeLead(c);
  };

  // ── 5. 絵 2 まい（どちらも すきまのない絵なので alpha なし。中身は「すすみ」だけで決まる）──
  // MAIN：いま見せる絵（えんぴつ → なまりの線（上から）→ 光のだん → ぼんやり光る（上から））
  // AUX：光の前の絵（なまりの線が上から できるあいだに、上から「白い光がついた絵」に かえておく。白い光が 広がるときの 中の絵）
  const CA = canvas(W * gq, H * gq);
  const CB = canvas(W * gq, H * gq);
  const CTX = new Map<HTMLCanvasElement, Ctx | null>([
    [CA, CA.getContext("2d", { alpha: false })],
    [CB, CB.getContext("2d", { alpha: false })],
  ]);
  let MAIN = CA;
  let AUX = CB;
  let auxBase = false; // AUX が「光の前の絵」そのものか
  const BH = CA.height;
  // えんぴつの線は、少し ゆらした点（はじめに 1 回 数える）
  const WOB = Math.max(0.4, S * 0.0018);
  const WP = LOOPS.map((l) => {
    const w = new Float32Array(l.p.length);
    for (let i = 0; i < l.p.length; i += 2) {
      const x = l.p[i];
      const y = l.p[i + 1];
      w[i] = x + (noise(x * 0.06, y * 0.06 + 7) - 0.5) * WOB * 2;
      w[i + 1] = y + (noise(x * 0.06 + 3, y * 0.06) - 0.5) * WOB * 2;
    }
    return w;
  });
  /** えんぴつの線（i 番の線の、はじめから upto まで）。先の点を返す */
  const pencil = (c: Ctx, i: number, upto: number): [number, number] => {
    const l = LOOPS[i];
    const w = WP[i];
    const n = l.p.length / 2;
    let px = w[0];
    let py = w[1];
    c.beginPath();
    c.moveTo(px, py);
    for (let j = 1; j <= n; j++) {
      if (j === n && !l.closed) break;
      const jj = (j % n) * 2;
      if (l.cum[j] <= upto) {
        px = w[jj];
        py = w[jj + 1];
      } else {
        const f = (upto - l.cum[j - 1]) / Math.max(1e-6, l.cum[j] - l.cum[j - 1]);
        px = lerp(px, w[jj], f);
        py = lerp(py, w[jj + 1], f);
        c.lineTo(px, py);
        break;
      }
      c.lineTo(px, py);
    }
    c.stroke();
    return [px, py];
  };
  const PW = Math.max(0.8, S * 0.0029);

  // ── 6. 光のすじ（ぼんやり光る だんで、上から描きこむ）・ちり ──
  const BEAM_A = Math.PI * 0.34; // ななめ（右下へ）
  const BEAMS = Array.from({ length: mini ? 2 : 3 }, (_, i) => ({ x: lerp(-0.05, 0.7, (i + R0() * 0.6) / 3), w: S * (0.1 + 0.12 * R0()), a: 0.6 + 0.4 * R0() }));
  const DUST = Array.from({ length: mini ? 0 : 46 }, () => ({ x: R0(), y: R0(), r: 0.8 + R0() * 1.6, ph: TAU * R0(), sp: 0.4 + R0() }));
  const DIAG = Math.hypot(W, H);
  // 光の じゅんばん：0 白い光・1〜8 ド〜高いド（できたら 絵に足す）。そのあと ぼんやり光る（上から）
  const STEPS = 9;
  const COL_END = COL0 + 8 * COL_GAP;
  const GLOWT: [number, number] = [COL_END + 60, COL_END + 620];
  const stepAt = (i: number): [number, number] => (i === 0 ? WARM : [COL0 + (i - 1) * COL_GAP, COL0 + i * COL_GAP]);
  /** 光の 1 だんの形（[形, ひし形か]） */
  const stepParts = (i: number): [Path2D, boolean][] => (i === 0 ? [
    [W_IN, false],
    [W_F, false],
    [W_D, true],
  ] : [
    [K_S[i - 1], false],
    [K_D[i - 1], true],
  ]);
  /** 光の 1 だんを置く（ガラスの絵を、その形で切って。al：こさ。ひし形は アーチの外だけ） */
  const drawStep = (c: Ctx, i: number, al: number) => {
    c.globalAlpha = al;
    for (const [P, clip] of stepParts(i)) {
      c.save();
      if (clip) c.clip(SP, "evenodd");
      c.clip(P, "evenodd");
      c.drawImage(GLASS, 0, 0, W, H);
      c.restore();
    }
    c.globalAlpha = 1;
  };
  /** たての r0〜r1 列（画面の点）だけに、f で描く */
  const inRows = (c: Ctx, r0: number, r1: number, f: () => void) => {
    if (r1 <= r0) return;
    c.save();
    c.beginPath();
    c.rect(0, r0 / gq, W, (r1 - r0) / gq);
    c.clip();
    f();
    c.restore();
  };
  /** ぼんやり光る・光のすじ */
  const glow = (c: Ctx) => {
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.08;
    c.drawImage(BLOOM, 0, 0, W, H);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "screen";
    for (const b of BEAMS) {
      c.save();
      c.translate(W * b.x, -S * 0.05);
      c.rotate(BEAM_A - Math.PI / 2);
      const g = c.createLinearGradient(-b.w, 0, b.w, 0);
      g.addColorStop(0, "rgba(255,240,200,0)");
      g.addColorStop(0.5, `rgba(255,244,214,${(0.24 * b.a).toFixed(3)})`);
      g.addColorStop(1, "rgba(255,240,200,0)");
      c.fillStyle = g;
      c.fillRect(-b.w, 0, b.w * 2, DIAG * 1.1);
      c.restore();
    }
    c.globalCompositeOperation = "source-over";
  };
  /**
   * すすみ（st, sv）：0 えんぴつ（できた線の数）・1 なまりの線に（上から何列）・2 白い光が広がる・3 光（できた だん）・4 ぼんやり光る（上から何列）。
   * 先へ すすむときは 足していく。もどるときは はじめから（同じ すすみなら、いつも同じ絵）
   */
  let st = -1;
  let sv = 0;
  let cb = 0; // AUX の、白い光をつけた帯の数
  // 帯（いつも同じ さかい目で分ける。帯ごとに 1 回で描くので、いつ描いても 同じ絵になる）
  const NB = mini ? 8 : 24;
  const bandS = (k: number) => Math.round((k * BH) / NB);
  const bandE = (k: number) => Math.round(((k + 1) * BH) / NB);
  const reach = (tst: number, tv: number) => {
    if (st < 0 || st > tst || (st === tst && sv > tv)) {
      const a0 = CTX.get(AUX);
      if (!auxBase && a0) paintBase(a0);
      auxBase = true;
      const m0 = CTX.get(MAIN);
      if (m0) {
        m0.setTransform(gq, 0, 0, gq, 0, 0);
        m0.globalAlpha = 1;
        m0.globalCompositeOperation = "source-over";
        m0.fillStyle = env.paper;
        m0.fillRect(0, 0, W, H);
      }
      st = 0;
      sv = 0;
      cb = 0;
    }
    while (st < tst || (st === tst && sv < tv)) {
      const m = CTX.get(MAIN);
      const x = CTX.get(AUX);
      if (!m || !x) return;
      m.setTransform(gq, 0, 0, gq, 0, 0);
      x.setTransform(gq, 0, 0, gq, 0, 0);
      if (st === 0) {
        const to = tst === 0 ? tv : ORDER.length;
        m.strokeStyle = PENCIL;
        m.lineWidth = PW;
        m.lineJoin = "round";
        m.lineCap = "round";
        for (; sv < to; sv++) pencil(m, ORDER[sv], LOOPS[ORDER[sv]].len);
        if (tst > 0) [st, sv] = [1, 0];
      } else if (st === 1) {
        // 上から：AUX（光の前の絵）の列を MAIN へ うつして、AUX の その列には 白い光を つけておく
        const to = tst === 1 ? tv : BH;
        if (to > sv) {
          m.drawImage(AUX, 0, sv, AUX.width, to - sv, 0, sv / gq, W, (to - sv) / gq);
          for (; cb < NB && bandE(cb) <= to; cb++) inRows(x, bandS(cb), bandE(cb), () => drawStep(x, 0, 1));
          auxBase = false;
        }
        sv = to;
        if (tst > 1) [st, sv] = [2, 0];
      } else if (st === 2) {
        // 白い光が 広がりきった：2 まいを入れかえる（MAIN が 白い光のついた絵、AUX は 光の前の絵）
        [MAIN, AUX] = [AUX, MAIN];
        auxBase = true;
        [st, sv] = [3, 1];
      } else if (st === 3) {
        const to = tst === 3 ? tv : STEPS;
        for (; sv < to; sv++) drawStep(m, sv, 1);
        if (tst > 3) [st, sv] = [4, 0];
      } else {
        for (; sv < tv; sv++) inRows(m, bandS(sv), bandE(sv), () => glow(m));
      }
    }
  };
  /** いちばん上から y（CSS px）までの 列の数（画面の点。整数） */
  const rowsTo = (y: number) => Math.max(0, Math.min(BH, Math.round(y * gq)));
  /** y（CSS px）より上で おわる帯の数 */
  const bandsTo = (y: number) => {
    const r = rowsTo(y);
    let k = 0;
    while (k < NB && bandE(k) <= r) k++;
    return k;
  };
  reach(0, 0); // 光の前の絵・白紙を、はじめに用意しておく
  // 裏の絵を、ここで本当に描き終えておく（ブラウザは、使うときまで 描くのを のばすことがある。とちゅうの 1 こまが 重くならないように）
  for (const c of [GLASS, BLOOM, CA, CB]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  // ちり（小さな 四角。ゆらゆら上へ）
  const dust = (ctx: Ctx, t: number, I: number) => {
    ctx.fillStyle = "#fff3d2";
    for (const d of DUST) {
      const x = (((d.x * W + Math.sin(t / (1300 * d.sp) + d.ph) * S * 0.04 + t * 0.006 * d.sp) % W) + W) % W;
      const y = (((d.y * H - t * 0.012 * d.sp) % H) + H) % H;
      const a = I * (0.3 + 0.7 * Math.max(0, Math.sin(t / (260 * d.sp) + d.ph)));
      if (a < 0.04) continue;
      ctx.globalAlpha = a;
      ctx.fillRect(x - d.r / 2, y - d.r / 2, d.r, d.r);
    }
    ctx.globalAlpha = 1;
  };
  // ぱっと光る所（ひし形は のぞく）・色の所（ひし形も）
  const K_FS = Array.from({ length: 8 }, () => new Path2D());
  for (const c of CELLS) if (c.k < 8 && c.kind !== "d") cellPath(c, K_FS[c.k]);

  // ── 7. 音 ──
  const notes: Note[] = [];
  for (let t = DRAW[0] + 60; t < DRAW[1]; t += 230) notes.push({ t, kind: "swish", v: 0.07 });
  notes.push({ t: LEADT[0] + 80, n: 0, kind: "bell", v: 0.2 });
  notes.push({ t: WARM[0] + 40, n: 12, kind: "bell", v: 0.3 });
  notes.push({ t: WARM[0] + 220, n: 19, kind: "chip", v: 0.1 });
  for (let k = 0; k < 8; k++) {
    notes.push({ t: COL0 + k * COL_GAP, n: SCALE[k], kind: "box", v: 0.44 });
    notes.push({ t: COL0 + k * COL_GAP + 20, n: SCALE[k] + 12, kind: "bell", v: 0.12 });
  }
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: COL_END + 120 + i * 70, n: n + 12, kind: "bell", v: 0.24 }));
  notes.push({ t: OPEN[0] + 60, kind: "swish", v: 0.4 });
  [12, 16, 19, 24].forEach((n, i) => notes.push({ t: OPEN[0] + 300 + i * 90, n, kind: "box", v: 0.28 }));

  const DOOR_F = Math.max(W, H) * 1.5;
  const STRIPS = mini ? 10 : Math.max(16, Math.min(40, Math.round(W / 16)));

  return {
    end: END,
    // カードの見本：8 色が ぜんぶ ともったところ（ぼんやり光る 前）
    preview: COL0 + 8 * COL_GAP + 40,
    notes,
    dispose() {
      for (const c of [GLASS, BLOOM, CA, CB]) {
        c.width = 0;
        c.height = 0;
      }
      st = -1;
      cb = 0;
      auxBase = false;
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= DRAW[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      if (t < LEADT[0]) {
        // ── えんぴつ（できた線は 1 まいの絵に。いま描いている線だけ 毎こま）──
        let n = 0;
        while (n < ENDS.length && ENDS[n] <= t) n++;
        reach(0, n);
        ctx.drawImage(MAIN, 0, 0, W, H);
        ctx.strokeStyle = PENCIL;
        ctx.lineWidth = PW;
        const tips: number[] = [];
        for (const i of LINES) {
          const l = LOOPS[i];
          if (t <= l.t0 || t >= l.t0 + l.dur) continue;
          const len = l.len * easeInOut((t - l.t0) / l.dur);
          const [px, py] = pencil(ctx, i, len);
          if (len > 6 && l.len > S * 0.12) tips.push(px, py);
        }
        // えんぴつの先（小さな 黒い点）
        ctx.fillStyle = "rgba(40,42,56,0.8)";
        for (let i = 0; i < tips.length; i += 2) {
          ctx.beginPath();
          ctx.arc(tips[i], tips[i + 1], PW * 1.3, 0, TAU);
          ctx.fill();
        }
        return;
      }
      if (t < LEADT[1]) {
        // ── えんぴつの線が、上から なまりの線に（ふちは あたたかく光る）──
        const y = lerp(-0.04, 1.04, easeInOut(span(t, LEADT[0], LEADT[1]))) * H;
        reach(1, rowsTo(y));
        ctx.drawImage(MAIN, 0, 0, W, H);
        const g = ctx.createLinearGradient(0, y - S * 0.06, 0, y + S * 0.01);
        g.addColorStop(0, "rgba(255,226,170,0)");
        g.addColorStop(0.8, "rgba(255,226,170,0.45)");
        g.addColorStop(1, "rgba(255,226,170,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, y - S * 0.06, W, S * 0.07);
        return;
      }

      // ── ガラスに 光（できた だんは 絵に。いま ともっている だんだけ 毎こま 形で切って置く）──
      let done = 0;
      while (done < STEPS && stepAt(done)[1] <= t) done++;
      const op = span(t, OPEN[0], OPEN[1]);
      const gl = span(t, GLOWT[0], GLOWT[1]);
      const gy = lerp(-0.06, 1.06, easeInOut(gl)) * H;
      if (done === 0) reach(2, 0);
      else if (done < STEPS || gl <= 0) reach(3, done);
      else reach(4, op > 0 ? NB : bandsTo(gy));
      if (op <= 0) {
        if (done === 0) {
          // 白い光が、顔から 広がる（外は 光の前の絵・中は 白い光のついた絵。ふちは あたたかく光る）
          const u = easeInOut(clamp01((t - WARM[0]) / (WARM[1] - WARM[0])));
          const r = Math.max(0.5, FARR * 1.02 * u);
          // （外の絵は、さかい目で 1.5 px 中まで かさねる。ふちが すけないように）
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, W, H);
          ctx.arc(FCX, FCY, Math.max(0, r - 1.5), 0, TAU);
          ctx.clip("evenodd");
          ctx.drawImage(MAIN, 0, 0, W, H);
          ctx.restore();
          ctx.save();
          ctx.beginPath();
          ctx.arc(FCX, FCY, r, 0, TAU);
          ctx.clip();
          ctx.drawImage(AUX, 0, 0, W, H);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(FCX, FCY, r, 0, TAU);
          ctx.strokeStyle = `rgba(255,232,180,${(0.32 * (1 - u * 0.6)).toFixed(3)})`;
          ctx.lineWidth = S * 0.14;
          ctx.stroke();
          ctx.strokeStyle = `rgba(255,248,226,${(0.55 * (1 - u * 0.6)).toFixed(3)})`;
          ctx.lineWidth = S * 0.04;
          ctx.stroke();
        } else {
          ctx.drawImage(MAIN, 0, 0, W, H);
          if (done < STEPS && t >= stepAt(done)[0]) {
            // その色の ガラスが ともる（ぱっと白く光って、色に おちつく）
            const [s0, s1] = stepAt(done);
            const e = clamp01((t - s0) / (s1 - s0));
            drawStep(ctx, done, smooth(Math.min(1, e * 1.3)));
            const f = 0.85 * (1 - smooth(e)) * smooth(e * 5);
            if (f > 0.01) {
              ctx.globalAlpha = f;
              ctx.fillStyle = "#fffdf4";
              ctx.fill(K_FS[done - 1], "evenodd");
              ctx.globalAlpha = 1;
            }
          }
        }
        // ぼんやり光る（上から おりてくる、光の ふち）
        if (gl > 0 && gl < 1) {
          const g = ctx.createLinearGradient(0, gy - S * 0.12, 0, gy + S * 0.02);
          g.addColorStop(0, "rgba(255,246,222,0)");
          g.addColorStop(0.85, "rgba(255,248,230,0.5)");
          g.addColorStop(1, "rgba(255,246,222,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, gy - S * 0.12, W, S * 0.14);
        }
      } else {
        // ── とびらが、まん中から むこうへ ひらく（帯に切って、遠近で）──
        const th = easeInOut(op) * Math.PI * 0.47;
        const half = W / 2;
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        const sw = MAIN.width / 2 / STRIPS;
        ctx.globalAlpha = 1 - smooth((op - 0.62) / 0.38);
        ctx.imageSmoothingEnabled = false;
        for (const side of [-1, 1]) {
          const hx = side < 0 ? 0 : W;
          for (let j = 0; j < STRIPS; j++) {
            const u0 = (j / STRIPS) * half;
            const u1 = ((j + 1) / STRIPS) * half;
            const k0 = DOOR_F / (DOOR_F + u0 * sn);
            const k1 = DOOR_F / (DOOR_F + u1 * sn);
            const x0 = hx - side * u0 * cs * k0;
            const x1 = hx - side * u1 * cs * k1;
            // 切り出す所（整数の点）
            const s0 = side < 0 ? Math.round(j * sw) : Math.round(MAIN.width - (j + 1) * sw);
            const s1 = side < 0 ? Math.round((j + 1) * sw) : Math.round(MAIN.width - j * sw);
            const dh = (H * (k0 + k1)) / 2;
            ctx.drawImage(MAIN, s0, 0, Math.max(1, s1 - s0), BH, Math.min(x0, x1), (H - dh) / 2, Math.abs(x1 - x0) + 0.6, dh);
          }
          // かげ（むこうへ 回るほど こく）
          const dk = 0.42 * sn;
          if (dk > 0.03) {
            const kf = DOOR_F / (DOOR_F + half * sn);
            const xf = hx - side * half * cs * kf;
            ctx.fillStyle = `rgba(30,26,40,${dk.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(hx, 0);
            ctx.lineTo(xf, (H - H * kf) / 2);
            ctx.lineTo(xf, (H + H * kf) / 2);
            ctx.lineTo(hx, H);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = 1;
        // まん中から さしこむ光
        const fl = Math.sin(Math.PI * Math.min(1, op * 1.6)) * (1 - op);
        if (fl > 0.01) {
          const gw = W * (0.05 + 0.22 * op);
          const g = ctx.createLinearGradient(W / 2 - gw, 0, W / 2 + gw, 0);
          g.addColorStop(0, "rgba(255,246,220,0)");
          g.addColorStop(0.5, `rgba(255,248,228,${(0.85 * fl).toFixed(3)})`);
          g.addColorStop(1, "rgba(255,246,220,0)");
          ctx.fillStyle = g;
          ctx.fillRect(W / 2 - gw, 0, gw * 2, H);
        }
      }
      // ── ちり ──
      const I = smooth(span(t, WARM[0], COL_END)) * (1 - smooth(op * 3));
      if (I > 0.01 && DUST.length) dust(ctx, t, I);
    },
  };
};
