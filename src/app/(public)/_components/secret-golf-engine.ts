/*
 * 紙だまゴルフ（secret-golf.tsx）の、玉のうごき。画面は使わない（手元の node の道具 .work/agent-golf/ でも、そのまま動かす）。
 * - 1/240 秒ずつ進める（いつも同じ結果）。1 歩で進むのは 玉の半径（4 マス）の半分より短いので、うすい壁でも すりぬけない
 * - 単位は「マス」（紙は 180 × 240 マス。y は下向き）。角度はラジアン
 * - 玉の色で ころがり方がかわる（赤 よくはねる・水色 すべる。つぎの色をふむまで）。緑はその上だけ おそい。黄はふんだときに速くなる
 * - 動く物（じょうぎ・かざぐるま）が通る所では、玉は止まらない（物が来て、おし出してくれる）
 */

export const W = 180;
export const H = 240;
/** 玉の半径・カップの半径 */
export const R = 4;
export const CUP = 6.5;
/** 1 歩の時間（秒） */
export const DT = 1 / 240;
/** 1 ホールで打てる数 */
export const MAX_STROKES = 8;

/** 紙の上で 1 秒に へる はやさ・いちばん速い・打つ強さ（0〜1）で ころがる長さ（マス） */
const FRICTION = 120;
const V_CAP = 360;
const D_MIN = 14;
const D_MAX = 330;
/** カップに落ちる はやさ（まん中を通るとき。はしほど、ゆっくりでないと落ちない）・カップの ふちが引く強さ */
const V_DROP = 150;
const CUP_PULL = 620;
/** はね返り */
const BOUNCE = { wall: 0.78, pencil: 0.96, eraser: 0.84, ruler: 0.62, mill: 0.5 } as const;
const BOUNCE_RED = 1.02;
/** まさつの倍率：緑（しばふ）の上・水色の玉。黄にのったとき：はやさの倍率・いちばんおそくても */
const GRASS = 3.4;
const ICE = 0.36;
const BOOST = 1.35;
const BOOST_MIN = 170;
/** これより長くころがったら（秒）、だんだん止まりやすく */
const LONG = 5;

export type Pt = readonly [number, number];
/** 箱の形の物（x・y はまん中、w・h は横と縦、a はかたむき）。move：まん中から dx・dy だけ、T 秒で行ったり来たり */
export type Block = { k: "pencil" | "eraser" | "ruler"; x: number; y: number; w: number; h: number; a?: number; c?: number; move?: { dx: number; dy: number; T: number; ph?: number } };
/** かざぐるま（r は羽の長さ、om は 1 秒に回る角度） */
export type Mill = { x: number; y: number; r: number; om: number };
/** 絵の具（だ円）。c は 8 色の番号。紫は to へワープ */
export type Paint = { c: number; x: number; y: number; rx: number; ry: number; to?: Pt };
/** 坂（左上と大きさ。ax・ay は 1 秒に足される はやさ） */
export type Slope = { x: number; y: number; w: number; h: number; ax: number; ay: number };
/** テープの はし（この上では、下の絵の具に さわらない） */
export type Tape = { x: number; y: number; w: number; h: number; a?: number };
/** path：道のふち（x, y, x, y, …）・flag：旗の色（8 は にじ）・art：紙のすみの らくがき（絵の名前, 左上 x, y） */
export type Hole = {
  name: string; par: number; flag: number; tip: string; tee: Pt; cup: Pt; path: readonly number[];
  blocks?: readonly Block[]; mills?: readonly Mill[]; paints?: readonly Paint[]; slopes?: readonly Slope[]; tapes?: readonly Tape[];
  art?: readonly (readonly [string, number, number])[];
};

type On = "wall" | Block["k"] | "mill";
export type Ev =
  | { k: "hit"; on: On; v: number; x: number; y: number }
  | { k: "paint"; c: number; x: number; y: number }
  | { k: "warp"; x: number; y: number; tx: number; ty: number }
  | { k: "water" | "cup" | "lip" | "rest"; x: number; y: number };

type Edge = { x: number; y: number; dx: number; dy: number; len: number; nx: number; ny: number };
/** かたい物。om は回る速さ（まん中は ox・oy） */
type Solid = { x: number; y: number; hw: number; hh: number; cos: number; sin: number; vx: number; vy: number; om: number; ox: number; oy: number; on: On; b?: Block; m?: Mill; q: number };

/**
 * corners：道の中へ出ている角・tick：はじめからの歩数（動く物の場所が決まる）・c：玉の色（-1 は白）・live：ころがっている・
 * n・roll：打ってからの歩数・ころがった長さ・wet：いま乗っている絵の具（なければ -1）・lock：ワープから出たばかりの絵の具・
 * ax・ay・an：動いていないかを見る印
 */
export type World = {
  h: Hole; edges: Edge[]; corners: Pt[]; solids: Solid[]; tick: number; ev: Ev[];
  x: number; y: number; vx: number; vy: number; c: number; live: boolean; n: number; roll: number;
  wet: number; lock: number; inCup: boolean; ax: number; ay: number; an: number;
};

export const moving = (h: Hole) => !!h.mills?.length || !!h.blocks?.some((b) => b.move);
export const speedOf = (p: number) => Math.sqrt(2 * FRICTION * (D_MIN + (D_MAX - D_MIN) * Math.min(1, Math.max(0, p))));

export function inPath(p: readonly number[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  return hit;
}
/** 道のふちまでの長さ（7 マスより遠い所は 9） */
export function edgeDist(p: readonly number[], x: number, y: number) {
  let best = 81;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const dx = p[i] - p[j];
    const dy = p[i + 1] - p[j + 1];
    if (Math.abs(x - p[j] - dx / 2) > Math.abs(dx) / 2 + 7 || Math.abs(y - p[j + 1] - dy / 2) > Math.abs(dy) / 2 + 7) continue;
    const t = Math.min(1, Math.max(0, ((x - p[j]) * dx + (y - p[j + 1]) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, (x - p[j] - t * dx) ** 2 + (y - p[j + 1] - t * dy) ** 2);
  }
  return Math.sqrt(best);
}
/** 箱の中の場所（まん中から。かたむきを もどして） */
export function local(b: { x: number; y: number; a?: number }, x: number, y: number): Pt {
  const c = Math.cos(b.a ?? 0);
  const s = Math.sin(b.a ?? 0);
  return [(x - b.x) * c + (y - b.y) * s, (y - b.y) * c - (x - b.x) * s];
}
export const onTape = (h: Hole, x: number, y: number) =>
  !!h.tapes?.some((t) => {
    const [u, v] = local(t, x, y);
    return Math.abs(u) <= t.w / 2 && Math.abs(v) <= t.h / 2;
  });
/** その場所の絵の具（番号。なければ -1） */
export function paintAt(h: Hole, x: number, y: number) {
  if (!h.paints || onTape(h, x, y)) return -1;
  return h.paints.findLastIndex((p) => ((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2 < 1);
}

/** 動く物を、いまの時刻の場所に */
function place(w: World) {
  const t = w.tick * DT;
  for (const s of w.solids) {
    const mv = s.b?.move;
    if (s.b && mv) {
      const a = (2 * Math.PI * t) / mv.T + (mv.ph ?? 0);
      const v = (Math.cos(a) * 2 * Math.PI) / mv.T;
      s.x = s.b.x + mv.dx * Math.sin(a);
      s.y = s.b.y + mv.dy * Math.sin(a);
      s.vx = mv.dx * v;
      s.vy = mv.dy * v;
    } else if (s.m) {
      const a = s.m.om * t + (s.q * Math.PI) / 2;
      s.cos = Math.cos(a);
      s.sin = Math.sin(a);
      s.x = s.m.x + (s.cos * s.m.r) / 2;
      s.y = s.m.y + (s.sin * s.m.r) / 2;
    }
  }
}

export function newWorld(h: Hole, tick = 0): World {
  const p = h.path;
  const n = p.length / 2;
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1];
  const dir = area > 0 ? 1 : -1;
  const edges: Edge[] = Array.from({ length: n }, (_, i) => {
    const j = (i + 1) % n;
    const dx = p[j * 2] - p[i * 2];
    const dy = p[j * 2 + 1] - p[i * 2 + 1];
    const len = Math.hypot(dx, dy);
    return { x: p[i * 2], y: p[i * 2 + 1], dx: dx / len, dy: dy / len, len, nx: (-dy / len) * dir, ny: (dx / len) * dir };
  });
  const corners = edges.flatMap((b, i): Pt[] => {
    const a = edges[(i + n - 1) % n];
    return (a.dx * b.dy - a.dy * b.dx) * dir < 0 ? [[b.x, b.y]] : [];
  });
  const zero = { vx: 0, vy: 0, om: 0, ox: 0, oy: 0, q: 0 };
  const solids: Solid[] = (h.blocks ?? []).map((b) => ({ ...zero, x: b.x, y: b.y, hw: b.w / 2, hh: b.h / 2, cos: Math.cos(b.a ?? 0), sin: Math.sin(b.a ?? 0), on: b.k, b }));
  for (const m of h.mills ?? []) for (let q = 0; q < 4; q++) solids.push({ ...zero, x: 0, y: 0, hw: m.r / 2, hh: 2.6, cos: 1, sin: 0, om: m.om, ox: m.x, oy: m.y, on: "mill", m, q });
  const [x, y] = h.tee;
  const w: World = { h, edges, corners, solids, tick, x, y, vx: 0, vy: 0, c: -1, live: false, n: 0, roll: 0, wet: paintAt(h, x, y), lock: -1, inCup: false, ax: 0, ay: 0, an: 0, ev: [] };
  place(w);
  return w;
}

/** 打つ（角度と、強さ 0〜1） */
export function shoot(w: World, ang: number, power: number) {
  const v = speedOf(power);
  Object.assign(w, { vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, live: true, n: 0, inCup: false, ax: w.x, ay: w.y, an: 0 });
}

/** 動く物が通る所か */
const inSweep = (w: World) =>
  w.solids.some((s) => {
    if (s.m) return Math.hypot(w.x - s.m.x, w.y - s.m.y) < s.m.r + R - 0.5;
    const m = s.b?.move;
    return !!s.b && !!m && Math.hypot(Math.max(0, Math.abs(w.x - s.b.x) - s.hw - Math.abs(m.dx)), Math.max(0, Math.abs(w.y - s.b.y) - s.hh - Math.abs(m.dy))) < R - 0.5;
  });

/** n の向きの面で はね返る（面は sv で動いている） */
function bounce(w: World, nx: number, ny: number, svx: number, svy: number, on: On) {
  const un = (w.vx - svx) * nx + (w.vy - svy) * ny;
  if (un >= 0) return;
  const e = un > -14 ? 0 : w.c === 0 ? BOUNCE_RED : BOUNCE[on];
  w.vx -= (1 + e) * un * nx;
  w.vy -= (1 + e) * un * ny;
  if (un < -10) w.ev.push({ k: "hit", on, v: -un, x: w.x - nx * R, y: w.y - ny * R });
}

function hitSolid(w: World, s: Solid) {
  const dx = w.x - s.x;
  const dy = w.y - s.y;
  const lx = dx * s.cos + dy * s.sin;
  const ly = dy * s.cos - dx * s.sin;
  let nx = lx - Math.min(s.hw, Math.max(-s.hw, lx));
  let ny = ly - Math.min(s.hh, Math.max(-s.hh, ly));
  const d = Math.hypot(nx, ny);
  if (d >= R) return false;
  let pen = R - d;
  if (d > 1e-9) {
    nx /= d;
    ny /= d;
  } else {
    // 中に入ってしまったら、いちばん近い面へ出す
    const px = s.hw - Math.abs(lx);
    const py = s.hh - Math.abs(ly);
    nx = px < py ? (lx < 0 ? -1 : 1) : 0;
    ny = px < py ? 0 : ly < 0 ? -1 : 1;
    pen = Math.min(px, py) + R;
  }
  const gx = nx * s.cos - ny * s.sin;
  const gy = nx * s.sin + ny * s.cos;
  w.x += gx * pen;
  w.y += gy * pen;
  bounce(w, gx, gy, s.vx - s.om * (w.y - gy * R - s.oy), s.vy + s.om * (w.x - gx * R - s.ox), s.on);
  return true;
}

function hitWalls(w: World) {
  let hit = false;
  for (const e of w.edges) {
    const t = (w.x - e.x) * e.dx + (w.y - e.y) * e.dy;
    const sd = (w.x - e.x) * e.nx + (w.y - e.y) * e.ny;
    if (t < 0 || t > e.len || sd >= R || sd < -R * 1.5) continue;
    w.x += e.nx * (R - sd);
    w.y += e.ny * (R - sd);
    bounce(w, e.nx, e.ny, 0, 0, "wall");
    hit = true;
  }
  for (const [cx, cy] of w.corners) {
    const dx = w.x - cx;
    const dy = w.y - cy;
    const d = Math.hypot(dx, dy);
    if (d >= R || d < 1e-6) continue;
    w.x = cx + (dx / d) * R;
    w.y = cy + (dy / d) * R;
    bounce(w, dx / d, dy / d, 0, 0, "wall");
    hit = true;
  }
  return hit;
}

function stop(w: World, k: "water" | "cup" | "rest") {
  w.vx = w.vy = 0;
  w.live = false;
  w.ev.push({ k, x: w.x, y: w.y });
}

/** 絵の具に のった・出た（池に落ちたら true） */
function soak(w: World): boolean {
  const at = paintAt(w.h, w.x, w.y);
  if (at === w.wet) return false;
  w.wet = at;
  if (at !== w.lock) w.lock = -1;
  const p = at >= 0 && at !== w.lock ? w.h.paints?.[at] : undefined;
  if (!p) return false;
  if (p.c === 5) return true;
  if (w.c !== p.c || p.c === 2) w.ev.push({ k: "paint", c: p.c, x: w.x, y: w.y });
  w.c = p.c;
  const sp = Math.hypot(w.vx, w.vy);
  if (p.c === 2 && sp > 1) {
    const k = Math.max(BOOST_MIN, sp * BOOST) / sp;
    w.vx *= k;
    w.vy *= k;
  } else if (p.c === 6 && p.to) {
    w.ev.push({ k: "warp", x: w.x, y: w.y, tx: p.to[0], ty: p.to[1] });
    [w.x, w.y] = p.to;
    w.wet = w.lock = paintAt(w.h, w.x, w.y);
    w.an = w.n;
  }
  return false;
}

/** 1 歩（1/240 秒）進める。ころがっていないときは、動く物だけ */
export function step(w: World) {
  w.tick++;
  place(w);
  if (!w.live) return;
  w.n++;
  const h = w.h;
  // 坂・まさつ
  for (const s of h.slopes ?? []) {
    if (w.x < s.x || w.x > s.x + s.w || w.y < s.y || w.y > s.y + s.h) continue;
    w.vx += s.ax * DT;
    w.vy += s.ay * DT;
  }
  const grass = w.wet >= 0 && h.paints?.[w.wet].c === 3;
  const f = FRICTION * (grass ? GRASS : w.c === 4 ? ICE : 1) * Math.max(1, 1 + w.n * DT - LONG) * DT;
  let sp = Math.hypot(w.vx, w.vy);
  const k = sp <= f ? 0 : (Math.min(sp, V_CAP) - f) / sp;
  w.vx *= k;
  w.vy *= k;
  // カップのふちが引く
  const cx = h.cup[0] - w.x;
  const cy = h.cup[1] - w.y;
  const cd = Math.hypot(cx, cy);
  if (cd < CUP && cd > 0.01) {
    w.vx += (cx / cd) * CUP_PULL * DT;
    w.vy += (cy / cd) * CUP_PULL * DT;
  }
  const px = w.x;
  const py = w.y;
  w.x += w.vx * DT;
  w.y += w.vy * DT;
  // ぶつかる（壁をさいごに。はさまれても、外へは出さない）
  for (let i = 0; i < 3; i++) {
    let any = false;
    for (const s of w.solids) any = hitSolid(w, s) || any;
    any = hitWalls(w) || any;
    if (!any) break;
  }
  if (!inPath(h.path, w.x, w.y)) Object.assign(w, { x: px, y: py, vx: w.vx * -0.4, vy: w.vy * -0.4 });
  w.roll += Math.hypot(w.x - px, w.y - py);
  if (soak(w)) return stop(w, "water");
  // カップ
  const d = Math.hypot(h.cup[0] - w.x, h.cup[1] - w.y);
  sp = Math.hypot(w.vx, w.vy);
  if (d < CUP - 1 && sp < V_DROP * (1.1 - (0.5 * d) / CUP)) return stop(w, "cup");
  if (d < CUP - 1) w.inCup = true;
  else if (w.inCup && d > CUP) {
    w.inCup = false;
    w.ev.push({ k: "lip", x: w.x, y: w.y });
  }
  // 止まった
  if (Math.abs(w.x - w.ax) + Math.abs(w.y - w.ay) > 0.6) {
    w.ax = w.x;
    w.ay = w.y;
    w.an = w.n;
  }
  if ((sp === 0 || w.n - w.an > 96) && d >= CUP - 1 && (w.n * DT > 20 || !inSweep(w))) stop(w, "rest");
}

/** 打ったときの、はじめのほうの道すじ（ねらいの点線。len マスまで） */
export function preview(from: World, ang: number, power: number, len: number): number[] {
  const w: World = { ...from, solids: from.solids.map((s) => ({ ...s })), ev: [] };
  shoot(w, ang, power);
  const out: number[] = [];
  for (let next = 9, i = 0; i < 400 && w.live && w.roll - from.roll < len; i++) {
    step(w);
    if (w.ev.some((e) => e.k !== "hit" && e.k !== "paint")) break;
    if (w.roll - from.roll < next) continue;
    out.push(w.x, w.y);
    next += 7;
  }
  return out;
}
