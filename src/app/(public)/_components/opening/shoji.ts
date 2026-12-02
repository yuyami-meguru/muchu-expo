/*
 * おまけの演出「しょうじ」：画面いっぱいの白紙が、しょうじになる（あたたかい木の色の組子が、すっと入る。紙は和紙の手ざわり）。
 * 紙に、小さな丸い穴が 1 つずつ、いろいろな所にぽこっとあいて（ドレミファソラシド）、穴から、向こうがわの
 * あたたかい光が見える（白いバンダナの 8 色）。さいごの穴からは、しろがのぞく（ドット絵の目。きょろきょろして、まばたき）。
 * しろがいなくなると、まん中のしょうじが少しあいて（コトッ）、左右へすーっとひらく（下のページが見える）。
 * v0.42.0（2026-12-02 ユーザー「12 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。120〜1080：和紙の手ざわりが出て、組子（わく・縦・横）が、木の色ですっと入る（さっ・コン）
 * - 1250〜3280：穴が 1 つずつあく（290 ミリ秒ごと。紙が少しふくらんでから、ぽこっ。赤＝ド … ピンク＝高いド）。
 *   穴のまわりの紙も、光でその色にほんのり明るい。紙のかけらが少し飛ぶ
 * - 3700：まん中の近くに、少し大きな穴。3850〜4850：しろの目がのぞく（右から来て、左・右を見て、まばたき。帰る）
 * - 4950：まん中の戸が少しあく（コトッ）。5150〜6950：戸が左右へひらく（4 まい・6 まいのときは、内がわの戸が外がわの戸の
 *   うしろへ入ってから、いっしょに画面の外へ。重なるたびにコトン）。7200 で終わり
 *
 * 作り：
 * - 戸の数は、画面の横と縦の割合で決める（たて長は 2 まい、横長は 4 まい、とても横長は 6 まい）。
 *   組子のます目は、戸 1 まいに 3 列。行の数は、ますがだいたい正方形になるように
 * - 和紙（紙の色・雲のようなむら・繊維・ざらつき）は、はじめに 1 まい（画面。100 万点まで）にしておき、戸ごとに切りぬいて置く
 * - 組子とわくは毎こま四角で描く（数十こ。くっきり）。穴・光・しろの顔は、はじめに小さな絵にしておく
 * - 穴の場所は、種で決める（ばらばらに、近すぎないように。しろの穴のまわりはあけない）。動きは全部、時刻の式（同じ時刻なら同じ絵）
 * - 終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { easeInOut, easeOut, fbm, grainOver, hash, mixHex, rgba, rng, SCALE, smooth, span } from "./util";

const END = 7200;
const LAT: [number, number] = [120, 1080]; // 組子が入る
const HOLE0 = 1250; // はじめの穴
const HOLE_GAP = 290; // つぎの穴まで
const NH = 8; // 色の穴の数（ドレミファソラシド）
const POKE = 150; // 穴があく前に、紙がふくらむ長さ
const SHIRO = 3700; // しろの穴
const EYE: [number, number] = [3850, 4850]; // しろの目が見える
const CRACK = 4950; // まん中の戸が、少しあく
const SLIDE: [number, number] = [5150, 6950]; // 戸がひらく
const INK = "#1f2547";
const WOOD = "#e3c393"; // 組子（ひのきのような、明るい木）
const WOOD_F = "#d9b47e"; // わく（少しこい）
const WOOD_HI = "#f6e3c2";
const WOOD_SH = "#b48857";
const WOOD_DK = "#8d6a43";
const TAU = Math.PI * 2;

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** 小さな絵（w, h は CSS px。基準はまん中） */
type Sprite = { c: HTMLCanvasElement; w: number; h: number };

/** 和紙（紙の色・雲のようなむら・こうぞの繊維・ざらつき）。q は細かさ */
function makeWashi(W: number, H: number, q: number, paper: string, seed: number, mini: boolean) {
  const c = canvas(W * q, H * q);
  const x = c.getContext("2d");
  if (!x) return c;
  x.scale(q, q);
  x.fillStyle = paper;
  x.fillRect(0, 0, W, H);
  const R = rng(seed);
  // むら：小さなキャンバスに描いて、広げる（やわらかい）
  const mw = Math.max(6, Math.round(W / 16));
  const mh = Math.max(6, Math.round(H / 16));
  const m = canvas(mw, mh);
  const mx = m.getContext("2d");
  if (mx) {
    const img = mx.createImageData(mw, mh);
    const o1 = R() * 40;
    const o2 = R() * 40;
    for (let j = 0; j < mh; j++)
      for (let i = 0; i < mw; i++) {
        const v = fbm(i * 0.22 + o1, j * 0.22 + o2) - 0.5;
        const p = 4 * (j * mw + i);
        const lite = v > 0;
        img.data[p] = lite ? 255 : 196;
        img.data[p + 1] = lite ? 255 : 170;
        img.data[p + 2] = lite ? 250 : 128;
        img.data[p + 3] = Math.round(Math.min(1, Math.abs(v) * 2.2) * (lite ? 60 : 15));
      }
    mx.putImageData(img, 0, 0);
    x.imageSmoothingEnabled = true;
    x.drawImage(m, 0, 0, W, H);
    m.width = 0;
    m.height = 0;
  }
  if (!mini) {
    // こうぞの繊維（細い曲線。白いものと、少し茶色いもの）
    const S = Math.min(W, H);
    const n = Math.round(Math.min(900, Math.max(140, (W * H) / 1100)));
    for (const [col, lw, share] of [
      ["rgba(255,255,255,0.75)", 0.9, 0.55],
      ["rgba(150,118,72,0.1)", 0.6, 0.45],
    ] as const) {
      x.beginPath();
      for (let i = 0; i < n * share; i++) {
        const px = R() * W;
        const py = R() * H;
        const a = R() * TAU;
        const l = S * (0.012 + 0.05 * R() ** 2);
        const bend = (R() - 0.5) * l * 0.8;
        const ex = px + Math.cos(a) * l;
        const ey = py + Math.sin(a) * l;
        x.moveTo(px, py);
        x.quadraticCurveTo((px + ex) / 2 - Math.sin(a) * bend, (py + ey) / 2 + Math.cos(a) * bend, ex, ey);
      }
      x.strokeStyle = col;
      x.lineWidth = lw;
      x.stroke();
    }
    grainOver(x, W, H, 0.8);
  }
  return c;
}

/**
 * 穴（向こうの光が見える、紙のやぶれた丸い穴）。hr は穴の半径。基準はまん中。
 * 中はあたたかい光（まん中が明るい）、ふちに、やぶれた紙のひらひらと、こうぞの繊維
 */
function makeHole(hr: number, k: number, light: string, paper: string, seed: number, mini: boolean): Sprite {
  const B = hr * 2.7;
  const c = canvas(B * k, B * k);
  const x = c.getContext("2d");
  if (!x) return { c, w: B, h: B };
  x.scale(k, k);
  x.translate(B / 2, B / 2);
  const R = rng(seed);
  const N = 40;
  const p1 = R() * TAU;
  const p2 = R() * TAU;
  const rr = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * TAU;
    return hr * (1 + 0.08 * Math.sin(3 * a + p1) + 0.05 * Math.sin(7 * a + p2) + 0.08 * (R() - 0.5));
  });
  const edge = new Path2D();
  rr.forEach((r, i) => {
    const a = (i / N) * TAU;
    edge.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  });
  edge.closePath();
  // 穴のまわりの紙が、少しへこんだかげ
  x.save();
  x.scale(1.13, 1.13);
  x.fillStyle = "rgba(120,90,50,0.13)";
  x.fill(edge);
  x.restore();
  // 中：向こうの光
  const g = x.createRadialGradient(-hr * 0.15, -hr * 0.2, 0, 0, 0, hr * 1.1);
  g.addColorStop(0, mixHex(light, "#ffffff", 0.72));
  g.addColorStop(0.45, mixHex(light, "#ffffff", 0.25));
  g.addColorStop(1, mixHex(light, "#5a3a20", 0.18));
  x.fillStyle = g;
  x.fill(edge);
  if (!mini) {
    // やぶれた紙のひらひら（光がすけて、少しその色）
    const flap = mixHex(paper, light, 0.3);
    const nf = 3 + Math.floor(R() * 3);
    for (let f = 0; f < nf; f++) {
      const a = p1 + (f / nf) * TAU + (R() - 0.5) * 0.8;
      const wa = 0.28 + 0.25 * R();
      const l = hr * (0.22 + 0.28 * R());
      const i0 = Math.round(((a - wa / 2) / TAU) * N + N * 4) % N;
      const i1 = Math.round(((a + wa / 2) / TAU) * N + N * 4) % N;
      const a0 = (i0 / N) * TAU;
      const a1 = (i1 / N) * TAU;
      const tipA = a + (R() - 0.5) * 0.3;
      const tr = rr[Math.round((a / TAU) * N + N * 4) % N] - l;
      x.beginPath();
      x.moveTo(Math.cos(a0) * rr[i0] * 1.02, Math.sin(a0) * rr[i0] * 1.02);
      x.lineTo(Math.cos(tipA) * tr, Math.sin(tipA) * tr);
      x.lineTo(Math.cos(a1) * rr[i1] * 1.02, Math.sin(a1) * rr[i1] * 1.02);
      x.closePath();
      x.fillStyle = flap;
      x.fill();
      x.strokeStyle = "rgba(120,90,50,0.35)";
      x.lineWidth = Math.max(0.5, hr * 0.03);
      x.stroke();
    }
    // こうぞの繊維（ふちから、穴の中へ。光の前で、かげになって見える）
    x.save();
    x.clip(edge);
    x.beginPath();
    for (let i = 0; i < 26; i++) {
      const a = R() * TAU;
      const r0 = hr * 1.05;
      const l = hr * (0.1 + 0.25 * R());
      const tw = (R() - 0.5) * 0.9;
      x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      x.quadraticCurveTo(Math.cos(a + tw * 0.3) * (r0 - l * 0.6), Math.sin(a + tw * 0.3) * (r0 - l * 0.6), Math.cos(a + tw) * (r0 - l), Math.sin(a + tw) * (r0 - l));
    }
    x.strokeStyle = "rgba(110,80,45,0.4)";
    x.lineWidth = Math.max(0.4, hr * 0.022);
    x.stroke();
    x.restore();
  }
  // ふちの線
  x.strokeStyle = "rgba(130,100,60,0.45)";
  x.lineWidth = Math.max(0.5, hr * 0.035);
  x.stroke(edge);
  return { c, w: B, h: B };
}

/** 穴のまわりの、光のにじみ（紙をすけて、ほんのりその色に）。基準はまん中、半径 1（置くときに広げる） */
function makeGlow(col: string, k: number): Sprite {
  const B = 64;
  const c = canvas(B * k, B * k);
  const x = c.getContext("2d");
  if (x) {
    x.scale(k, k);
    const g = x.createRadialGradient(B / 2, B / 2, 0, B / 2, B / 2, B / 2);
    g.addColorStop(0, rgba(col, 0.8));
    g.addColorStop(0.3, rgba(col, 0.42));
    g.addColorStop(0.65, rgba(col, 0.13));
    g.addColorStop(1, rgba(col, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, B, B);
  }
  return { c, w: B, h: B };
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const R = rng((env.seed + 41) * 9173 + 227);
  const sd = Math.abs(Math.round(env.seed));
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;

  // ── 1. 戸と組子の寸法 ──
  const NP = Math.max(2, Math.min(6, 2 * Math.round(W / (H * 0.42) / 2))); // 戸の数（いつも偶数）
  const H2 = NP / 2;
  const PW = W / NP; // 戸 1 まいの幅
  const FW = Math.max(2, S * 0.026); // 縦のわく
  const FT = Math.max(2, S * 0.03); // 上のわく
  const FB = Math.max(3, S * 0.046); // 下のわく
  const KW = Math.max(1.2, S * 0.0095); // 組子の太さ
  const COLS = 3;
  const cellW = (PW - 2 * FW - (COLS - 1) * KW) / COLS;
  const innerH = H - FT - FB;
  const ROWS = Math.max(3, Math.round(innerH / (cellW * 1.1)));
  const cellH = (innerH - (ROWS - 1) * KW) / ROWS;
  /** ます (p, c, r) の左上（戸の中の x と、y） */
  const cellX = (c: number) => FW + c * (cellW + KW);
  const cellY = (r: number) => FT + r * (cellH + KW);

  // ── 2. 穴の場所（しろの穴は、まん中の戸の、まん中寄りのます。色の穴は、ばらばらに）──
  const ps = H2 - 1;
  const rs = Math.min(ROWS - 1, Math.max(0, Math.round(ROWS * 0.42 - 0.5)));
  const cm = Math.min(cellW, cellH);
  const SH_R = cm * 0.36;
  const SH_P = ps;
  const SH_X = cellX(COLS - 1) + cellW * 0.56;
  const SH_Y = cellY(rs) + cellH * 0.5;
  type Hole = { p: number; x: number; y: number; r: number; t: number; col: string; k: number };
  const holes: Hole[] = [];
  {
    const cand: [number, number, number][] = [];
    for (let p = 0; p < NP; p++)
      for (let c = 0; c < COLS; c++)
        for (let r = 0; r < ROWS; r++) {
          // しろの穴のまわりと、いちばん上・下の行はあけない
          if (p === ps && Math.abs(r - rs) <= 1 && c >= COLS - 2) continue;
          if (p === ps + 1 && Math.abs(r - rs) <= 1 && c === 0) continue;
          if ((r === 0 || r === ROWS - 1) && ROWS > 4) continue;
          cand.push([p, c, r]);
        }
    // 混ぜる（種で）
    for (let i = cand.length - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      [cand[i], cand[j]] = [cand[j], cand[i]];
    }
    const pos = (q: [number, number, number]) => [q[0] * PW + cellX(q[1]) + cellW / 2, cellY(q[2]) + cellH / 2];
    const pick: [number, number, number][] = [];
    let dmin = Math.hypot(W, H) * 0.24;
    while (pick.length < NH && dmin > 1) {
      for (const q of cand) {
        if (pick.length >= NH) break;
        if (pick.includes(q)) continue;
        const [x, y] = pos(q);
        if (pick.every((o) => Math.hypot(pos(o)[0] - x, pos(o)[1] - y) >= dmin)) pick.push(q);
      }
      dmin *= 0.8;
    }
    // あく順：つぎの穴は、前の穴から遠めの所へ（あちこちに）
    const order: [number, number, number][] = [];
    let cur = pick[Math.floor(R() * pick.length)];
    while (pick.length) {
      pick.splice(pick.indexOf(cur), 1);
      order.push(cur);
      if (!pick.length) break;
      const [cx, cy] = pos(cur);
      let best = pick[0];
      let bs = -1;
      for (const q of pick) {
        const [x, y] = pos(q);
        const sc = Math.hypot(x - cx, y - cy) * (0.6 + 0.8 * R());
        if (sc > bs) {
          bs = sc;
          best = q;
        }
      }
      cur = best;
    }
    order.forEach(([p, c, r], k) => {
      const hr = cm * (0.25 + 0.08 * R());
      const mxr = cellW / 2 - hr - KW * 0.4;
      const myr = cellH / 2 - hr - KW * 0.4;
      holes.push({
        p,
        x: cellX(c) + cellW / 2 + (R() - 0.5) * 2 * Math.max(0, mxr) * 0.8,
        y: cellY(r) + cellH / 2 + (R() - 0.5) * 2 * Math.max(0, myr) * 0.8,
        r: hr,
        t: HOLE0 + k * HOLE_GAP,
        col: dyes[k % dyes.length],
        k,
      });
    });
  }
  const GOLD = "#fbe08e"; // しろの穴の、あたたかい光（#rrggbb で。mixHex は rgb() を返すので使わない）
  const shiro: Hole = { p: SH_P, x: SH_X, y: SH_Y, r: SH_R, t: SHIRO, col: GOLD, k: NH };
  const ALL = [...holes, shiro];

  // ── 3. はじめに作っておく絵 ──
  const qp = Math.max(0.5, Math.min(dpr, Math.sqrt((mini ? 2e5 : 1.0e6) / (W * H))));
  const WASHI = makeWashi(W, H, qp, env.paper, sd * 977 + 13, mini);
  const HOLE_SP = ALL.map((h, i) => makeHole(h.r, dpr, h.col, env.paper, sd * 31 + i * 7 + 1, mini));
  const GLOW = ALL.map((h) => makeGlow(h.col, Math.min(1, dpr)));
  // しろの顔（ドット絵）：w 白・k 目・P ほっぺ。目は 2×3 マス（左上に光）、とじると 2×1
  const PX = SH_R / 3.2; // 1 マス
  const EYE_OPEN = ["Wk", "kk", "kk"];
  const pixel = (ctx: CanvasRenderingContext2D, ox: number, oy: number, rows: readonly string[]) => {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch === ".") continue;
        ctx.fillStyle = ch === "k" ? INK : ch === "P" ? "#f7a9c9" : "#ffffff";
        ctx.fillRect(ox + i * PX, oy + j * PX, PX + 0.3, PX + 0.3);
      }
    });
  };

  // ── 4. 組子とわくの四角（戸の中の座標）。描きはじめ・描き終わりの時刻と、のびる向き ──
  type Bar = { x: number; y: number; w: number; h: number; t0: number; t1: number; vert: boolean; frame: boolean };
  const BARS: Bar[][] = [];
  for (let p = 0; p < NP; p++) {
    const bars: Bar[] = [];
    const L0 = LAT[0];
    const pd = p * 35;
    // わく：縦は上から下へ、横は左から右へ
    bars.push({ x: 0, y: 0, w: FW, h: H, t0: L0 + pd, t1: L0 + pd + 330, vert: true, frame: true });
    bars.push({ x: PW - FW, y: 0, w: FW, h: H, t0: L0 + pd + 40, t1: L0 + pd + 370, vert: true, frame: true });
    bars.push({ x: FW, y: 0, w: PW - 2 * FW, h: FT, t0: L0 + pd + 90, t1: L0 + pd + 360, vert: false, frame: true });
    bars.push({ x: FW, y: H - FB, w: PW - 2 * FW, h: FB, t0: L0 + pd + 120, t1: L0 + pd + 390, vert: false, frame: true });
    // 組子：縦（上から）
    for (let c = 1; c < COLS; c++) bars.push({ x: cellX(c) - KW, y: FT, w: KW, h: innerH, t0: L0 + 230 + pd + c * 50, t1: L0 + 560 + pd + c * 50, vert: true, frame: false });
    // 組子：横（上の行から順に、左から）
    for (let r = 1; r < ROWS; r++) {
      const t0 = L0 + 330 + ((r - 1) / Math.max(1, ROWS - 2)) * 330 + pd * 0.5;
      bars.push({ x: FW, y: cellY(r) - KW, w: PW - 2 * FW, h: KW, t0, t1: t0 + 280, vert: false, frame: false });
    }
    BARS.push(bars);
  }
  // わくの木目（戸ごとに、決まった線）
  const GRAIN: number[][] = Array.from({ length: NP }, (_, p) => {
    const g: number[] = [];
    const rr = rng(sd * 53 + p * 11 + 7);
    for (let i = 0; i < 4; i++) g.push(0.15 + 0.7 * rr(), rr() * TAU, 0.5 + rr());
    return g;
  });

  // ── 5. 戸のひらき方 ──
  // 左の戸 j（0 が外がわ・H2-1 が内がわ）。段 s で、j >= H2-1-s の戸が、戸 1 まいぶん左へ（さいごの段で、画面の外へ）
  const NST = H2;
  const STG: [number, number][] = [];
  {
    const len = SLIDE[1] - SLIDE[0];
    const each = len / (NST - 0.18 * (NST - 1));
    for (let s = 0; s < NST; s++) {
      const a = SLIDE[0] + s * each * 0.82;
      STG.push([a, Math.min(SLIDE[1], a + each)]);
    }
  }
  const crackW = Math.min(PW * 0.18, S * 0.028);
  const margin = S * 0.08 + 4; // さいごは、かげごと画面の外へ
  /** 左の戸 j が、左へ動いた長さ */
  const shift = (j: number, t: number) => {
    let d = 0;
    for (let s = 0; s < NST; s++) {
      if (j < H2 - 1 - s) continue;
      const e = easeInOut(span(t, STG[s][0], STG[s][1]));
      const last = s === NST - 1;
      if (s === 0) {
        const ck = smooth(span(t, CRACK, CRACK + 170)) * (1 - 0.15 * Math.sin(Math.PI * span(t, CRACK + 120, CRACK + 300)));
        d += crackW * ck * (1 - e) + (PW + (last ? margin : 0)) * e;
      } else d += (PW + (last ? margin : 0)) * e;
    }
    return d;
  };

  // ── 6. 音 ──
  const notes: Note[] = [];
  notes.push({ t: LAT[0] + 30, kind: "swish", v: 0.22 });
  notes.push({ t: LAT[0] + 380, n: -5, kind: "pluck", v: 0.3 });
  notes.push({ t: LAT[1] - 60, n: 0, kind: "pluck", v: 0.36 });
  holes.forEach((h, k) => notes.push({ t: h.t, n: SCALE[k], kind: "pop", v: 0.55 }));
  notes.push({ t: SHIRO, n: 16, kind: "pop", v: 0.5 });
  notes.push({ t: EYE[0] + 120, n: 19, kind: "chip", v: 0.32 });
  notes.push({ t: EYE[0] + 640, n: 24, kind: "chip", v: 0.22 });
  notes.push({ t: EYE[1] - 120, kind: "swish", v: 0.1 });
  notes.push({ t: CRACK, n: -12, kind: "pluck", v: 0.55 });
  notes.push({ t: CRACK + 15, n: -5, kind: "pop", v: 0.25 });
  notes.push({ t: SLIDE[0] + 20, kind: "swish", v: 0.3 });
  for (let s = 0; s < NST - 1; s++) notes.push({ t: Math.round(STG[s][1] - 40), n: -7 + s * 2, kind: "pluck", v: 0.42 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: Math.round(SLIDE[1] - 420 + i * 110), n: n + 12, kind: "bell", v: i === 3 ? 0.24 : 0.18 }));

  // ── 7. 紙のかけら（穴があくときに、少し飛ぶ）──
  const NB = mini ? 0 : 5;
  const BITS = ALL.map((h, i) =>
    Array.from({ length: NB }, (_, b) => {
      const a = -Math.PI / 2 + (hash(i * 7 + b, sd + 3) - 0.5) * 2.6;
      const sp = h.r * (2.2 + 2.5 * hash(i * 5 + b, sd + 9));
      return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: h.r * (0.12 + 0.1 * hash(b, i + 1)), rot: hash(i + b * 3, sd) * TAU, spin: (hash(b, i + 7) - 0.5) * 14 };
    }),
  );

  /** 戸 p の中身を描く（戸の中の座標。いまの ctx は戸の左上に合わせてある） */
  const drawPanel = (ctx: CanvasRenderingContext2D, p: number, t: number) => {
    const T = ctx.getTransform();
    // 和紙
    const tex = smooth(span(t, LAT[0], LAT[0] + 600));
    if (tex < 1) {
      ctx.fillStyle = env.paper;
      ctx.fillRect(0, 0, PW, H);
    }
    if (tex > 0.01) {
      ctx.globalAlpha = tex;
      ctx.drawImage(WASHI, p * PW * qp, 0, PW * qp, H * qp, 0, 0, PW, H);
      ctx.globalAlpha = 1;
    }
    // 穴と光
    ALL.forEach((h, i) => {
      if (h.p !== p || t < h.t - POKE) return;
      if (t < h.t) {
        // 紙が、ぷくっとふくらむ（左上が明るく、右下にかげ）
        const e = span(t, h.t - POKE, h.t);
        const r = h.r * (0.5 + 0.7 * e);
        const g = ctx.createRadialGradient(h.x - r * 0.3, h.y - r * 0.35, 0, h.x, h.y, r * 1.2);
        g.addColorStop(0, `rgba(255,255,255,${(0.7 * e).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(255,255,255,0)`);
        g.addColorStop(0.8, `rgba(120,90,50,${(0.16 * e).toFixed(3)})`);
        g.addColorStop(1, "rgba(120,90,50,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(h.x, h.y, r * 1.2, 0, TAU);
        ctx.fill();
        return;
      }
      const tp = t - h.t;
      const e = span(tp, 0, 150);
      const s = 0.35 + 0.65 * easeOut(e, 3) + 0.12 * Math.sin(Math.PI * e);
      // 光のにじみ（ゆらゆら）
      const fl = 0.88 + 0.12 * Math.sin(t / 190 + i * 1.7) * Math.sin(t / 310 + i);
      const gr = h.r * (3.4 + 0.8 * (1 - smooth(tp / 500))) * Math.min(1, s);
      ctx.globalAlpha = Math.min(1, 0.62 + 0.38 * (1 - smooth(tp / 700))) * fl;
      ctx.drawImage(GLOW[i].c, h.x - gr, h.y - gr, gr * 2, gr * 2);
      ctx.globalAlpha = 1;
      // 穴
      const sp = HOLE_SP[i];
      ctx.translate(h.x, h.y);
      ctx.scale(s, s);
      ctx.drawImage(sp.c, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
      ctx.setTransform(T);
      // あいたときの光の輪
      if (tp < 300 && !mini) {
        const q = tp / 300;
        ctx.strokeStyle = h.col;
        ctx.globalAlpha = 0.7 * (1 - q);
        ctx.lineWidth = Math.max(1, h.r * 0.12) * (1 - q);
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r * (1.1 + 1.3 * easeOut(q, 2)), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // 紙のかけら
      if (tp < 650 && NB) {
        const tt = tp / 1000;
        ctx.fillStyle = mixHex(env.paper, "#d8c8a8", 0.25);
        ctx.strokeStyle = "rgba(120,90,50,0.45)";
        ctx.lineWidth = 0.6;
        ctx.globalAlpha = 1 - smooth(tp / 650);
        for (const b of BITS[i]) {
          const bx = h.x + b.vx * tt * 1.6;
          const by = h.y + b.vy * tt * 1.6 + 0.5 * h.r * 30 * tt * tt;
          ctx.translate(bx, by);
          ctx.rotate(b.rot + b.spin * tt);
          ctx.fillRect(-b.s, -b.s * 0.6, b.s * 2, b.s * 1.2);
          ctx.strokeRect(-b.s, -b.s * 0.6, b.s * 2, b.s * 1.2);
          ctx.setTransform(T);
        }
        ctx.globalAlpha = 1;
      }
      // しろの目
      if (h === shiro && !mini && t >= EYE[0] && t < EYE[1]) {
        const tin = easeOut(span(t, EYE[0], EYE[0] + 220), 2.2);
        const tout = easeInOut(span(t, EYE[1] - 200, EYE[1]));
        const off = (1 - tin) * h.r * 2.6 + tout * h.r * 2.6; // 右から来て、右へ帰る
        ctx.save();
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r * 0.93, 0, TAU);
        ctx.clip();
        const fx = h.x + off;
        // 顔（白）と、顔のふち（黒い線。来るとき・帰るときに見える）
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(fx - h.r * 1.05, h.y - h.r * 1.2, h.r * 4, h.r * 2.4);
        ctx.fillStyle = INK;
        ctx.fillRect(fx - h.r * 1.05 - PX, h.y - h.r * 1.2, PX, h.r * 2.4);
        // 目：左を見る → 右を見る → まばたき → まん中
        const tt = t - EYE[0];
        const look = tt < 300 ? 0 : tt < 480 ? -1 : tt < 600 ? 0 : tt < 780 ? 1 : 0;
        const blink = (tt > 560 && tt < 660) || (tt > 900 && tt < 960);
        const ex = fx - PX * 1.2 + look * PX * 0.9;
        const ey = h.y - PX * 1.8;
        if (blink) pixel(ctx, ex, ey + PX, ["kk"]);
        else pixel(ctx, ex, ey, EYE_OPEN);
        // ほっぺ
        pixel(ctx, fx + PX * 1.6, h.y + PX * 1.4, ["PP"]);
        // 顔のかげ（穴のふち）
        const g = ctx.createRadialGradient(h.x, h.y, h.r * 0.5, h.x, h.y, h.r * 0.95);
        g.addColorStop(0, "rgba(0,0,0,0)");
        g.addColorStop(1, "rgba(120,90,50,0.25)");
        ctx.fillStyle = g;
        ctx.fillRect(h.x - h.r, h.y - h.r, h.r * 2, h.r * 2);
        ctx.restore();
      }
    });
    // 組子とわく（かげ → 木 → 光の線・かげの線）
    const bars = BARS[p];
    const grow = (b: Bar) => (t >= b.t1 ? 1 : easeOut(span(t, b.t0, b.t1), 2.4));
    const rect = (b: Bar, g: number, dx: number, dy: number) => {
      if (b.vert) ctx.rect(b.x + dx, b.y + dy, b.w, b.h * g);
      else ctx.rect(b.x + dx, b.y + dy, b.w * g, b.h);
    };
    if (t < LAT[0]) return;
    // 組子のかげ（紙の上）
    ctx.beginPath();
    for (const b of bars) {
      if (b.frame) continue;
      const g = grow(b);
      if (g > 0) rect(b, g, KW * 0.35, KW * 0.55);
    }
    ctx.fillStyle = "rgba(110,80,40,0.12)";
    ctx.fill();
    // 木
    for (const frame of [false, true]) {
      ctx.beginPath();
      for (const b of bars) {
        if (b.frame !== frame) continue;
        const g = grow(b);
        if (g > 0) rect(b, g, 0, 0);
      }
      ctx.fillStyle = frame ? WOOD_F : WOOD;
      ctx.fill();
    }
    // 光の線（左・上）とかげの線（右・下）
    const lw = Math.max(0.6, KW * 0.2);
    ctx.beginPath();
    for (const b of bars) {
      const g = grow(b);
      if (g <= 0) continue;
      if (b.vert) ctx.rect(b.x, b.y, lw, b.h * g);
      else ctx.rect(b.x, b.y, b.w * g, lw);
    }
    ctx.fillStyle = WOOD_HI;
    ctx.fill();
    ctx.beginPath();
    for (const b of bars) {
      const g = grow(b);
      if (g <= 0) continue;
      if (b.vert) ctx.rect(b.x + b.w - lw, b.y, lw, b.h * g);
      else ctx.rect(b.x, b.y + b.h - lw, b.w * g, lw);
    }
    ctx.fillStyle = WOOD_SH;
    ctx.fill();
    // わくの木目（わくが入ってから）
    const gf = smooth(span(t, LAT[0] + 250, LAT[0] + 600));
    if (gf > 0.01 && !mini) {
      const gr = GRAIN[p];
      ctx.beginPath();
      for (let i = 0; i < gr.length; i += 3) {
        const f = gr[i];
        const ph = gr[i + 1];
        const fq = gr[i + 2];
        // 縦のわく（左・右）
        for (const x0 of [0, PW - FW]) {
          const xx = x0 + FW * f;
          ctx.moveTo(xx, 0);
          for (let y = 0; y <= H; y += H / 12) ctx.lineTo(xx + Math.sin(ph + (y / H) * 6 * fq) * FW * 0.08, y);
        }
        // 横のわく（上・下）
        for (const [y0, hh] of [
          [0, FT],
          [H - FB, FB],
        ]) {
          const yy = y0 + hh * f;
          ctx.moveTo(FW, yy);
          for (let x = FW; x <= PW - FW; x += (PW - 2 * FW) / 6) ctx.lineTo(x, yy + Math.sin(ph + (x / PW) * 5 * fq) * hh * 0.06);
        }
      }
      ctx.strokeStyle = rgba(WOOD_DK, 0.16 * gf);
      ctx.lineWidth = Math.max(0.5, S * 0.0012);
      ctx.stroke();
    }
    // わくの内がわのかげ（紙が、わくより少し奥）
    const fr = grow(bars[3]);
    if (fr > 0.5) {
      ctx.fillStyle = `rgba(110,80,40,${(0.1 * (fr - 0.5) * 2).toFixed(3)})`;
      ctx.fillRect(FW, FT, PW - 2 * FW, Math.max(1, KW * 0.5));
      ctx.fillRect(FW, FT, Math.max(1, KW * 0.5), innerH);
    }
  };

  return {
    end: END,
    // カードの見本：まん中の戸が、ひらきはじめたところ（両がわに、色の穴）
    preview: Math.round(STG[0][0] + (STG[0][1] - STG[0][0]) * 0.45),
    notes,
    dispose() {
      for (const c of [WASHI, ...HOLE_SP.map((s) => s.c), ...GLOW.map((s) => s.c)]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      const T = ctx.getTransform();
      if (t < LAT[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      const opening = t >= CRACK;
      // 内がわの戸から先に（外がわの戸の、うしろへ入る）
      for (let j = H2 - 1; j >= 0; j--) {
        const d = opening ? shift(j, t) : 0;
        for (const side of [0, 1]) {
          const p = side === 0 ? j : NP - 1 - j;
          const x0 = p * PW + (side === 0 ? -d : d);
          if (x0 >= W || x0 + PW <= 0) continue;
          // 下のページに落ちるかげ（あいた所のがわ）
          if (d > 0.5 && !mini) {
            const sw = S * 0.05;
            const ex = side === 0 ? x0 + PW : x0;
            const g = ctx.createLinearGradient(ex, 0, side === 0 ? ex + sw : ex - sw, 0);
            g.addColorStop(0, "rgba(31,37,71,0.2)");
            g.addColorStop(1, "rgba(31,37,71,0)");
            ctx.fillStyle = g;
            ctx.fillRect(side === 0 ? ex : ex - sw, 0, sw, H);
          }
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0, 0, PW, H);
          ctx.clip();
          ctx.translate(x0, 0);
          drawPanel(ctx, p, t);
          ctx.restore();
          ctx.setTransform(T);
        }
      }
    },
  };
};
