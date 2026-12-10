/*
 * 白紙だるまおとし（secret-otoshi.tsx）の うごき。画面の ことは なにも 知らない（node からも そのまま 読みこめる。調整は .work/agent-otoshi/tune.mjs）
 * - 長さは 絵の 1 マス。y は 上むき（0 は 台の 上の 面）・x は 台の まん中から。1/240 秒ずつ すすめる（30〜144 コマ/秒の どれでも 同じ うごき）
 * - たたいた だんは はやさを もらって すべる（上と 下の 面に まさつ）。上の かたまり（だんと だるまさん）は まさつで ひっぱられ、
 *   だんが ぬけると 1 だん おちる。おそいと ひっぱられて ずれる・かたむく。よわいと だんは とちゅうで 止まる
 * - 上の かたまりは 1 つの かたい 物：ささえの かどを 中心に ゆれる（重心が かどを こえると たおれる）。まっすぐに もどる ときに 少し 力が へる
 * - つよすぎ（hi より 上）は、ぬけた あとの かたまりにも つちが あたって、はねて かたむく
 * - つちは 左からも 右からも（右からは 左右を 入れかえて 計算する）。強さは「ぎりぎり ぬける はやさ」の 何倍か
 *   （どの だんを ねらっても メーターの 色が だいたい 同じ）。同じ がわから ばかり たたくと、上の かたまりが ずれて いく
 * - predict：その だんを その 強さで たたいたら どう なるか（強さの メーターの 色に つかう）
 * - つりあい（tune.mjs・1 しゅるい 400 回）：やさしいは でたらめに はなす 子でも 97%・ふつうは 子 74〜100%・おとな 100%・
 *   むずかしいは 子 8〜41%・がわを 気に しない おとな 66%・ずれを もどす がわから たたく おとな 99%
 */

export const DT = 1 / 240;
export const G = 1800;
/** 台の 高さ（台の 下が つくえ）・台の はみ出し・だるまさんの はばと 高さ（どの むずかしさも 同じ）・つくえの はし（まん中から） */
export const [BASE_H, BASE_OUT, DAR_W, DAR_H, WALL] = [10, 4, 42, 38, 86];
/** だるまさんの 重さ（だんは 1）・重心の 高さ（下から。下が 重い）・ささえる 底の はば・平らに おちた ときに はねる・はねる さいていの はやさ・まっすぐに もどる ときの へり方 */
const [M_DAR, DAR_CY, DAR_FOOT, BOUNCE, V_BOUNCE, E_MAT] = [1.25, 0.42, 0.62, 0.3, 90, 0.88];
/** つよすぎの とき（いちばん 強くて。むずかしさの sh 倍）：上へ はねる・つちの がわへ かたむく・むこうへ おす */
const [SH_UP, SH_ROT, SH_PUSH] = [90, 1.7, 12];

export type Mode = "easy" | "normal" | "hard" | "endless";
/**
 * n だん・はば bw・高さ bh・だるまさんの はばと 高さ・まさつ・強さ p の はやさ（ぎりぎり ぬける はやさの l0 + l1 p 倍。
 * どの だんを ねらっても メーターの 色が だいたい 同じに なる）・つよすぎの さかいと 強さ・メーターの 1 往復（秒）
 */
export type Spec = { n: number; bw: number; bh: number; dw: number; dh: number; mu: number; l0: number; l1: number; hi: number; sh: number; period: number };
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** むずかしさ（どこまで？ は 回ごとに 1 だんずつ 高く・ほそく・メーターが はやく） */
export function specOf(mode: Mode, round = 1): Spec {
  if (mode === "easy") return { n: 3, bw: 58, bh: 16, dw: DAR_W, dh: DAR_H, mu: 0.25, l0: 0.6, l1: 6, hi: 0.9, sh: 0.6, period: 2.4 };
  if (mode === "normal") return { n: 5, bw: 50, bh: 15, dw: DAR_W, dh: DAR_H, mu: 0.25, l0: 0.5, l1: 4.8, hi: 0.85, sh: 0.85, period: 1.8 };
  if (mode === "hard") return { n: 8, bw: 40, bh: 13, dw: DAR_W, dh: DAR_H, mu: 0.25, l0: 0.45, l1: 3.6, hi: 0.72, sh: 1, period: 1.1 };
  const r = Math.max(1, Math.floor(round)) - 1;
  return { n: Math.min(8, 3 + r), bw: Math.max(38, 58 - 3 * r), bh: Math.max(13, 16 - Math.floor(r / 2)), dw: DAR_W, dh: DAR_H, mu: 0.25, l0: 0.55, l1: Math.max(3.6, 6 - 0.4 * r), hi: Math.max(0.8, 0.9 - 0.02 * r), sh: Math.min(1, 0.6 + 0.08 * r), period: Math.max(1.1, 2.2 - 0.15 * r) };
}

/** だん（c：色 0〜7・x：まん中の 横の ずれ） */
export type Block = { c: number; x: number };
/** かたまりの 1 こ（c：色、-1 は だるまさん。qx, qy は 重心から 見た まん中・w, h 大きさ） */
export type Piece = { c: number; qx: number; qy: number; w: number; h: number };
/** ride：すべる だんの 上・air：とんでいる・rock：下の だんの 上で ゆれる・fall：たおれていく */
export type ColMode = "ride" | "air" | "rock" | "fall";
export type Col = {
  ps: Piece[]; M: number; I: number; H: number; bx: number; bw: number;
  mode: ColMode;
  /** まっすぐの ときの 重心の x・ささえの 高さと はば */
  ux: number; ys: number; sl: number; sr: number;
  /** 重心・かたむき（右へ たおれる むきが ＋）・まわる はやさ・横と たての はやさ */
  cx: number; cy: number; th: number; om: number; u: number; vy: number;
  e: number; kicked: boolean;
};
/** たおれた あとの ばらばらの こ（a：かたむき） */
export type Debris = { c: number; x: number; y: number; a: number; vx: number; vy: number; om: number; w: number; h: number };
export type Ev =
  | { k: "hit" | "out" | "stuck"; c: number; v: number; x: number; y: number }
  | { k: "land" | "tap"; v: number }
  | { k: "rest" | "fall" | "down" | "clear" };
export type World = {
  s: Spec; blocks: Block[]; dx: number;
  /** たたいた だん（の 下に 何だん のこるか）・すべっている だん・上の かたまり・たおれた こ */
  k: number; slide: { c: number; x: number; v: number } | null; col: Col | null; debris: Debris[];
  ev: Ev[]; out: number[]; state: "ready" | "move" | "down" | "clear";
  /** 右から たたいている（うごいている あいだは 左右を 入れかえて 計算する。絵は x と かたむきを 反対に） */
  mir: boolean;
  /** この 1 回で いちばん かたむいた（rad）・とちゅうで 止まった だんが あるか・上の かたまりが 横に ずれた ながさ */
  maxTh: number; stuck: boolean; drift: number; t: number;
};

export function newWorld(s: Spec, colors: readonly number[]): World {
  return { s, blocks: colors.slice(0, s.n).map((c) => ({ c, x: 0 })), dx: 0, k: 0, slide: null, col: null, debris: [], ev: [], out: [], state: "ready", mir: false, maxTh: 0, stuck: false, drift: 0, t: 0 };
}
export const clone = (w: World): World => ({ ...w, blocks: w.blocks.map((b) => ({ ...b })), slide: null, col: null, debris: [], ev: [], out: [...w.out] });

/** k だんめ（下から 0）の 下の 面の 高さ */
const yOf = (s: Spec, k: number) => k * s.bh;
/** k だんめの 下を ささえる 面（高さ・左・右） */
function under(w: World, k: number): [number, number, number] {
  const s = w.s;
  if (k <= 0) return [0, -s.bw / 2 - BASE_OUT, s.bw / 2 + BASE_OUT];
  const b = w.blocks[k - 1];
  return [yOf(s, k), b.x - s.bw / 2, b.x + s.bw / 2];
}

/** k だんめから 上（と だるまさん）を 1 つの かたまりに する（k だんめの 下の 面の 高さ y0 に のっている） */
function column(w: World, from: number, y0: number): Col {
  const s = w.s;
  const raw = w.blocks.slice(from).map((b, i) => ({ c: b.c, x: b.x, y: y0 + (i + 0.5) * s.bh, my: y0 + (i + 0.5) * s.bh, w: s.bw, h: s.bh, m: 1 }));
  const top = y0 + raw.length * s.bh;
  raw.push({ c: -1, x: w.dx, y: top + s.dh / 2, my: top + s.dh * DAR_CY, w: s.dw * 0.86, h: s.dh, m: M_DAR });
  const M = raw.reduce((a, r) => a + r.m, 0);
  const cx = raw.reduce((a, r) => a + r.m * r.x, 0) / M;
  const cy = raw.reduce((a, r) => a + r.m * r.my, 0) / M;
  const I = raw.reduce((a, r) => a + r.m * ((r.w * r.w + r.h * r.h) / 12 + (r.x - cx) ** 2 + (r.my - cy) ** 2), 0);
  const low = raw[0];
  return {
    ps: raw.map((r) => ({ c: r.c, qx: r.x - cx, qy: r.y - cy, w: r.c < 0 ? s.dw : r.w, h: r.h })),
    M, I, H: cy - y0, bx: low.x - cx, bw: low.c < 0 ? s.dw * DAR_FOOT : s.bw,
    mode: "ride", ux: cx, ys: y0, sl: 0, sr: 0, cx, cy, th: 0, om: 0, u: 0, vy: 0, e: 0, kicked: false,
  };
}

/** 左右を 入れかえる（だん・だるまさん・ばらばらの こ） */
function flip(w: World) {
  for (const b of w.blocks) b.x = -b.x;
  w.dx = -w.dx;
  for (const d of w.debris) [d.x, d.a, d.vx, d.om] = [-d.x, -d.a, -d.vx, -d.om];
  w.mir = !w.mir;
}

/** k だんめを 強さ p で たたく（止まっている ときだけ。from：つちの がわ 1 左・-1 右）。たたけたら true */
export function hit(w: World, k: number, p: number, from: 1 | -1 = 1): boolean {
  const s = w.s;
  if (w.state !== "ready" || k < 0 || k >= w.blocks.length) return false;
  if (from < 0) flip(w);
  const [b] = w.blocks.splice(k, 1);
  const c = column(w, k, yOf(s, k + 1));
  // ぎりぎり ぬける はやさ（上と 下の まさつで へる はやさと、上の かたまりから ぬけるまでの きょり）
  const gap = c.ux + c.bx + c.bw / 2 - (b.x - s.bw / 2);
  const v = (s.l0 + s.l1 * clamp(p)) * Math.sqrt(2 * s.mu * G * (2 * c.M + 2) * Math.max(1, gap));
  [c.sl, c.sr, c.e] = [b.x - s.bw / 2, b.x + s.bw / 2, (s.sh * Math.max(0, clamp(p) - s.hi)) / (1 - s.hi)];
  Object.assign(w, { k, slide: { c: b.c, x: b.x, v }, col: c, state: "move", maxTh: 0, stuck: false, drift: c.ux });
  w.ev.push({ k: "hit", c: b.c, v, x: b.x, y: yOf(s, k) + s.bh / 2 });
  return true;
}

/** かたまりの 重心の 場所（まっすぐの 重心 ux・かたむき th・ささえ）から */
function place(c: Col, P: number) {
  const [dx, cs, sn] = [c.ux - P, Math.cos(c.th), Math.sin(c.th)];
  c.cx = P + dx * cs + c.H * sn;
  c.cy = c.ys - dx * sn + c.H * cs;
}

/**
 * ささえの 上で ゆれる（ride・rock・fall）。ac は ささえが かたまりを ひっぱる 横の 力（重さ 1 あたり）。
 * ささえが なくなったら false
 */
function rock(w: World, c: Col, ac: number): boolean {
  const colL = c.ux + c.bx - c.bw / 2;
  const [PL, PR] = [Math.max(colL, c.sl), Math.min(colL + c.bw, c.sr)];
  if (PL >= PR) return false;
  let side = c.th > 0 ? 1 : c.th < 0 ? -1 : c.om > 0 ? 1 : c.om < 0 ? -1 : 0;
  if (!side) {
    // 平らに のっている：重心（と ひっぱる 力）が かどの 外なら かたむきはじめる
    if (G * (c.ux - PR) - ac * c.H > 0) side = 1;
    else if (G * (c.ux - PL) - ac * c.H < 0) side = -1;
    else {
      [c.cx, c.cy] = [c.ux, c.ys + c.H];
      return true;
    }
  }
  const P = side > 0 ? PR : PL;
  const [dx, cs, sn] = [c.ux - P, Math.cos(c.th), Math.sin(c.th)];
  const [xr, h] = [dx * cs + c.H * sn, -dx * sn + c.H * cs];
  const IP = c.I + c.M * (dx * dx + c.H * c.H);
  c.om += ((c.M * (G * xr - ac * h)) / IP) * DT;
  const th0 = c.th;
  c.th += c.om * DT;
  if (c.mode === "fall") {
    if (Math.abs(c.th) > 1.25) toDebris(w, c, P);
  } else if (th0 !== 0 && Math.sign(c.th) !== Math.sign(th0)) {
    // まっすぐに もどって、反対の かどへ（少し 力が へる）
    const dQ = c.ux - (side > 0 ? PL : PR);
    const r = (c.I + c.M * (c.H * c.H + dx * dQ)) / (c.I + c.M * (c.H * c.H + dQ * dQ));
    w.ev.push({ k: "tap", v: Math.abs(c.om) });
    [c.th, c.om] = [0, c.om * E_MAT * clamp(r)];
  } else if (c.mode === "rock" && Math.abs(c.th) > 0.015 && Math.sign(xr) === Math.sign(c.th)) {
    // 重心が かどを こえた：もう もどらない
    c.mode = "fall";
    w.ev.push({ k: "fall" });
  }
  w.maxTh = Math.max(w.maxTh, Math.abs(c.th));
  place(c, P);
  return true;
}

/** とぶ（だんが ぬけた・はねた） */
function toAir(w: World, c: Col) {
  c.mode = "air";
  c.vy = 0;
  if (c.e > 0 && !c.kicked) {
    // つよすぎ：つちが かたまりの 下に あたる
    c.kicked = true;
    [c.vy, c.om, c.u] = [c.e * SH_UP, c.om - c.e * SH_ROT, c.u + c.e * SH_PUSH];
  }
  [c.ys, c.sl, c.sr] = under(w, w.k);
}

/** 下の 面に ついた（X：ふれた 所・lx：それが 底の どこか） */
function land(w: World, c: Col, X: number, lx: number) {
  const flat = Math.abs(c.th) < 0.015;
  w.ev.push({ k: "land", v: -c.vy });
  if (flat) {
    // 平らに ついた：横の はやさは まさつで 止まって、前の かどへ かたむく 力に
    const P = c.u > 0 ? Math.min(c.cx + c.bx + c.bw / 2, c.sr) : Math.max(c.cx + c.bx - c.bw / 2, c.sl);
    const dx = c.cx - P;
    const om = c.om + (c.M * c.H * c.u) / (c.I + c.M * (dx * dx + c.H * c.H));
    [c.ux, c.th, c.om, c.u] = [c.cx, 0, om, 0];
    if (c.vy < -V_BOUNCE) {
      [c.vy, c.cy] = [-c.vy * BOUNCE, c.ys + c.H + 0.01];
      return;
    }
  } else {
    // かどから ついた：ふれた 所の まわりの まわる 力は そのまま
    const [rx, ry] = [c.cx - X, c.cy - c.ys];
    c.ux = X - lx;
    const dx = c.ux - X;
    const L = c.I * c.om + c.M * (ry * c.u - rx * c.vy);
    [c.om, c.u] = [L / (c.I + c.M * (dx * dx + c.H * c.H)), 0];
  }
  [c.mode, c.vy] = ["rock", 0];
}

function air(w: World, c: Col) {
  c.vy -= G * DT;
  c.cx += c.u * DT;
  c.cy += c.vy * DT;
  c.th += c.om * DT;
  w.maxTh = Math.max(w.maxTh, Math.abs(c.th));
  const [cs, sn] = [Math.cos(c.th), Math.sin(c.th)];
  // 底の 両はしの かど（左・右）
  const [aL, aR] = [c.bx - c.bw / 2, c.bx + c.bw / 2];
  const [xL, yL, xR, yR] = [c.cx + aL * cs - c.H * sn, c.cy - aL * sn - c.H * cs, c.cx + aR * cs - c.H * sn, c.cy - aR * sn - c.H * cs];
  if (Math.min(yL, yR) > c.ys) return;
  // 下の だんに のらない（よこに ずれすぎた）・かたむきすぎ：そのまま たおれる
  if (Math.max(xL, xR) < c.sl || Math.min(xL, xR) > c.sr || Math.abs(c.th) > 0.8) {
    w.ev.push({ k: "fall" });
    return toDebris(w, c, c.cx);
  }
  // ささえに ふれた 所（かどが 外なら、ささえの はし）と、それが 底の どこか
  const X = clamp(yL < yR ? xL : xR, c.sl, c.sr);
  land(w, c, X, clamp((X - c.cx + c.H * sn) / (Math.abs(cs) > 0.2 ? cs : 0.2), aL, aR));
}

/** たおれた：ばらばらに なって つくえへ */
function toDebris(w: World, c: Col, P: number) {
  const [cs, sn] = [Math.cos(c.th), Math.sin(c.th)];
  w.debris = c.ps.map((q) => {
    const [x, y] = [c.cx + q.qx * cs + q.qy * sn, c.cy - q.qx * sn + q.qy * cs];
    const [rx, ry] = [x - P, y - c.ys];
    return { c: q.c, x, y, a: c.th, vx: c.mode === "air" ? c.u : c.om * ry, vy: c.mode === "air" ? c.vy : -c.om * rx, om: c.om, w: q.w, h: q.h };
  });
  w.col = null;
  w.blocks = w.blocks.slice(0, w.k + (w.stuck ? 1 : 0));
  if (w.mir) flip(w);
  w.state = "down";
  w.ev.push({ k: "down" });
}

/** ばらばらの こが つくえに おちる（はしで はねかえる。だんは ひらたく、だるまさんは 横に ねる） */
function debrisStep(w: World) {
  const floor = -BASE_H;
  for (const d of w.debris) {
    d.vy -= G * DT;
    d.x += d.vx * DT;
    d.y += d.vy * DT;
    d.a += d.om * DT;
    const half = Math.abs((d.h / 2) * Math.cos(d.a)) + Math.abs((d.w / 2) * Math.sin(d.a));
    const side = Math.abs((d.w / 2) * Math.cos(d.a)) + Math.abs((d.h / 2) * Math.sin(d.a));
    if (Math.abs(d.x) > WALL - side) [d.x, d.vx] = [Math.sign(d.x) * (WALL - side), -d.vx * 0.4];
    if (d.y - half > floor) continue;
    d.y = floor + half;
    const slow = Math.abs(d.vy) < 60;
    [d.vy, d.vx, d.om] = [slow ? 0 : -d.vy * 0.25, d.vx * (slow ? 0.9 : 0.6), d.om * 0.5];
    if (!slow) continue;
    [d.a, d.om] = [d.a + (lie(d) - d.a) * 0.12, 0];
  }
}
/** ねる 向き（だんは 0 か 180 度・だるまさんは たおれた がわへ 90 度） */
const lie = (d: Debris) => (d.c < 0 ? (Math.sign(d.a || d.vx || 1) * Math.PI) / 2 : Math.round(d.a / Math.PI) * Math.PI);

/** すべる だん（上に かたまりが のっていれば ひっぱり あう）。かたまりへの 横の 力を かえす */
function slideStep(w: World, c: Col | null): number {
  const s = w.s;
  const b = w.slide;
  if (!b) return 0;
  const riding = !!c && c.mode === "ride";
  let ac = 0;
  if (c && riding) {
    const N = c.M * G;
    const [ft, fb] = [s.mu * N, s.mu * (N + G)];
    if (b.v - c.u > 1e-9) {
      let [vb, uc] = [b.v - (ft + fb) * DT, c.u + (ft / c.M) * DT];
      // はやさが そろった：いっしょに すべる
      if (vb <= uc) vb = uc = Math.max(0, (b.v + c.M * c.u) / (1 + c.M) - s.mu * G * DT);
      ac = (uc - c.u) / DT;
      [b.v, c.u] = [vb, uc];
    } else {
      const V = Math.max(0, b.v - s.mu * G * DT);
      ac = (V - c.u) / DT;
      b.v = c.u = V;
    }
    c.ux += c.u * DT;
  } else b.v = Math.max(0, b.v - s.mu * G * DT);
  b.x += b.v * DT;
  if (c && riding) [c.sl, c.sr] = [b.x - s.bw / 2, b.x + s.bw / 2];
  return ac;
}

/** まっすぐ 立てば 止まる（重心が ささえの 中） */
function steady(c: Col) {
  const colL = c.ux + c.bx - c.bw / 2;
  return c.ux > Math.max(colL, c.sl) && c.ux < Math.min(colL + c.bw, c.sr);
}

/** かたまりが 止まった：だんに もどす */
function settle(w: World, c: Col) {
  const below = w.k + (w.stuck ? 1 : 0);
  w.drift = Math.abs(c.ux - w.drift);
  const mine = c.ps.filter((q) => q.c >= 0).map((q) => ({ c: q.c, x: c.ux + q.qx }));
  w.blocks = [...w.blocks.slice(0, below), ...mine];
  w.dx = c.ux + (c.ps[c.ps.length - 1]?.qx ?? 0);
  w.col = null;
  if (w.mir) flip(w);
  w.state = w.blocks.length ? "ready" : "clear";
  w.ev.push({ k: "rest" });
  if (!w.blocks.length) w.ev.push({ k: "clear" });
}

/** 1 こま（DT 秒）すすめる */
export function step(w: World) {
  w.t += DT;
  if (w.state === "down") return debrisStep(w);
  const c = w.col;
  if (w.state !== "move" || !c) return;
  const ac = slideStep(w, c);
  const b = w.slide;
  if (c.mode === "ride") {
    // 上の かたまりと はなれた だんは とんでいく
    if (!rock(w, c, ac) || Math.abs(c.th) > 0.5) {
      if (b) w.ev.push({ k: "out", c: b.c, v: b.v, x: b.x, y: yOf(w.s, w.k) + w.s.bh / 2 });
      w.out.push(b?.c ?? 0);
      w.slide = null;
      toAir(w, c);
    } else if (b && b.v <= 0) {
      // だんが とちゅうで 止まった：その だんの 上で ゆれる
      w.blocks.splice(w.k, 0, { c: b.c, x: b.x });
      [w.slide, w.stuck, c.mode, c.u] = [null, true, "rock", 0];
      w.ev.push({ k: "stuck", c: b.c, v: 0, x: b.x, y: yOf(w.s, w.k) + w.s.bh / 2 });
    }
  } else if (c.mode === "air") air(w, c);
  else if (!rock(w, c, 0)) {
    w.ev.push({ k: "fall" });
    toDebris(w, c, c.cx);
  }
  else if (c.mode === "rock" && Math.abs(c.th) < 0.003 && Math.abs(c.om) < (c.th ? 0.15 : 0.35) && steady(c)) {
    // ほぼ まっすぐで ほぼ 止まった（1 こまの ゆれより 小さい）：止める
    [c.th, c.om] = [0, 0];
    place(c, c.ux);
    settle(w, c);
  }
}

/** 止まって いれば true（たおれた こが ころがって いる あいだは false） */
export const still = (w: World) =>
  w.state === "ready" || w.state === "clear" || (w.state === "down" && w.debris.every((d) => d.vy === 0 && Math.abs(d.vx) < 1 && Math.abs(d.om) < 0.05 && Math.abs(lie(d) - d.a) < 0.01));

/** 0 よわい（だんが のこる）・1 ちょうど・2 ぐらぐら（ぬけるが 大きく ゆれる か ずれる）・3 たおれる */
export type Outcome = 0 | 1 | 2 | 3;
/** k だんめを 強さ p で たたいたら（いまの 形から。5 秒で 打ち切り。ゆれが calm rad 未満・ずれが はばの 7% 未満なら ちょうど） */
export function predict(w0: World, k: number, p: number, from: 1 | -1 = 1, calm = 0.07): Outcome {
  const w = clone(w0);
  if (!hit(w, k, p, from)) return 0;
  for (let i = 0; i < 1200 && w.state === "move"; i++) {
    step(w);
    w.ev.length = 0;
  }
  if (w.state === "down" || w.state === "move") return 3;
  if (w.stuck) return 0;
  return w.maxTh < calm && w.drift < 0.07 * w.s.bw ? 1 : 2;
}
/** メーターの 色（強さ 0〜1 を n こに 分けて） */
export const bands = (w: World, k: number, from: 1 | -1 = 1, n = 33): Outcome[] => Array.from({ length: n }, (_, i) => predict(w, k, i / (n - 1), from));
