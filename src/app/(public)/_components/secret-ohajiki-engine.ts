/*
 * しろと おはじき（secret-ohajiki.tsx）の うごきと、しろの ねらい方。画面は 使わない（node でも そのまま 動く。むずかしさの 調整は .work/agent-ohajiki/sim2.mjs・exp4.mjs）
 * - 単位は「マス」（紙は 184 × 184 マス。y は 下向き）。1/240 秒ずつ 進める＝同じ ならべ方と 同じ はじき方なら、いつも 同じ 結果
 * - おはじき 16 こ（8 色 × 2。d[2c] と d[2c+1] が 同じ 色 c）。まさつで だんだん 止まる・ガラスどうしは よく はね返る・紙の はしは 少し はね返る
 * - はじいた おはじきが さいしょに ふれたのが 同じ 色（ほかには ふれていない）なら、その 1 こを もらう（ok）
 * - えんぴつの 円の 外で 止まった おはじきは、円の ふちに もどす（なくならない）
 */

export const W = 184;
export const CX = 92;
export const CY = 92;
/** えんぴつの 円の 半径・おはじきの 半径 */
export const MAT = 74;
export const R = 9;
/** 1 歩の 時間（秒） */
export const DT = 1 / 240;
/** はじく 強さ 0〜1 で すべる 長さ（ぶつからなければ） */
export const D_MIN = 8;
export const D_MAX = 250;
/** 1 回の あそびで はじける 数（ふたり あわせて。それで おしまい） */
export const MAX_SHOTS = 40;
/** まさつ（1 秒に へる はやさ）・はね返り（ガラスどうし・紙の はし）・止まる はやさ */
const FRIC = 140;
const E_DISC = 0.9;
const E_WALL = 0.35;
const V_STOP = 2;

export type Disc = { c: number; x: number; y: number; vx: number; vy: number; on: boolean; out: boolean };
export type Ev =
  | { k: "hit"; a: number; b: number; v: number; x: number; y: number }
  | { k: "wall"; a: number; v: number }
  | { k: "first"; a: number; b: number; ok: boolean; x: number; y: number }
  | { k: "out"; a: number };
/** shooter：はじいた おはじき・first：さいしょに ふれた おはじき（-1 は ふれて いない）・ok：同じ 色に あてた・n：はじいてからの 歩数 */
export type World = { d: Disc[]; shooter: number; first: number; ok: boolean; moving: boolean; n: number; ev: Ev[] };
/** ねらえる はじき方（ang：ねらう むき・margin：ずれても よい はば〈ラジアン〉・s：あたるまで すべる 長さ） */
export type Shot = { i: number; ang: number; margin: number; s: number };
/** しろの うで（sd：むきの ぶれ〈度〉・sp：強さの ぶれ・top：いい はじき方 上から いくつの 中から えらぶか・rash：考えずに はじく わりあい） */
export type Arm = { sd: number; sp: number; top: number; rash: number };
export type Plan = { i: number; ang: number; pow: number };

export type Level = "easy" | "normal" | "hard";
/** むずかしさ ごとの しろの うで と、はじめから ねらいやすい 色の 数（ならべ方。つよい は 1 くみ だけ＝先に はじく ほうが 有利に なりすぎない。.work/agent-ohajiki/exp4.mjs） */
export const ARMS: Record<Level, Arm> = {
  easy: { sd: 7, sp: 0.25, top: 3, rash: 0.3 },
  normal: { sd: 3.2, sp: 0.12, top: 2, rash: 0 },
  hard: { sd: 1.2, sp: 0.07, top: 1, rash: 0 },
};
const OPEN: Record<Level, readonly [number, number]> = { easy: [2, 3], normal: [1, 2], hard: [1, 1] };

const clamp01 = (p: number) => Math.min(1, Math.max(0, p));
export const reachOf = (pow: number) => D_MIN + (D_MAX - D_MIN) * clamp01(pow);
export const powOf = (dist: number) => clamp01((dist - D_MIN) / (D_MAX - D_MIN));
const len = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** たねから いつも 同じ 数の ならび（mulberry32） */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (rnd: () => number) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

/** 同じ 色の もう 1 こ（円の 中に なければ -1） */
export const partner = (w: World, i: number) => (w.d[i]?.on && w.d[i ^ 1]?.on ? i ^ 1 : -1);
/** 同じ 色が のこっている くみの 数 */
export function pairsLeft(w: World) {
  let n = 0;
  for (let i = 0; i < w.d.length; i += 2) if (partner(w, i) >= 0) n++;
  return n;
}

/** ならべる（たね seed から いつも 同じ）。同じ 色は はなす・すきまを あける・はじめから ねらいやすい 色の 数は むずかしさで きまる */
export function newWorld(seed: number, level: Level = "easy"): World {
  const rnd = rng(seed);
  const [lo, hi] = OPEN[level];
  let [best, far] = [blank(), Infinity];
  for (let t = 0; t < 80 && far > 0; t++) {
    const w = blank();
    if (!place(w, rnd)) continue;
    const easy = new Set(shots(w).filter((s) => s.margin > 0.05).map((s) => s.i >> 1)).size;
    const f = Math.max(lo - easy, easy - hi, 0);
    if (f < far) [best, far] = [w, f];
  }
  return best;
}
function blank(): World {
  return { d: Array.from({ length: 16 }, (_, i) => ({ c: i >> 1, x: CX, y: CY, vx: 0, vy: 0, on: true, out: false })), shooter: -1, first: -1, ok: false, moving: false, n: 0, ev: [] };
}
function place(w: World, rnd: () => number) {
  for (let i = 0; i < w.d.length; i++) {
    let ok = false;
    for (let t = 0; t < 400 && !ok; t++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * (MAT - R - 5);
      const [x, y] = [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
      ok = w.d.slice(0, i).every((e, k) => len(e.x - x, e.y - y) >= (k >> 1 === i >> 1 ? 55 : 2 * R + 6));
      if (ok) Object.assign(w.d[i], { x, y });
    }
    if (!ok) return false;
  }
  return true;
}

/** i を ang の むきに はじいた とき、さいしょに ふれる おはじき j と、そこまで すべる 長さ s（ふれなければ j = -1） */
export function rayHit(w: World, i: number, ang: number) {
  const a = w.d[i];
  const [ux, uy] = [Math.cos(ang), Math.sin(ang)];
  let [j, s] = [-1, Infinity];
  w.d.forEach((b, k) => {
    if (k === i || !b.on) return;
    const [qx, qy] = [b.x - a.x, b.y - a.y];
    const t = qx * ux + qy * uy;
    const p2 = qx * qx + qy * qy - t * t;
    if (t <= 0 || p2 >= 4 * R * R) return;
    const sk = t - Math.sqrt(4 * R * R - p2);
    if (sk < s) [j, s] = [k, sk];
  });
  return { j, s };
}

/** ねらえる はじき方の 一覧（いい じゅん）。i から 同じ 色へ まっすぐ とどく むきの、いちばん 広い はばの まん中 */
export function shots(w: World): Shot[] {
  const out: Shot[] = [];
  const N = 36;
  for (let i = 0; i < w.d.length; i++) {
    const j = partner(w, i);
    if (j < 0) continue;
    const [a, b] = [w.d[i], w.d[j]];
    const th = Math.atan2(b.y - a.y, b.x - a.x);
    const half = Math.asin(Math.min(1, (2 * R) / len(b.x - a.x, b.y - a.y)));
    let [run, best, end] = [0, 0, 0];
    for (let n = 0; n <= N; n++) {
      const h = rayHit(w, i, th - half + (2 * half * n) / N);
      run = h.j === j && h.s < D_MAX - 40 ? run + 1 : 0;
      if (run > best) [best, end] = [run, n];
    }
    if (!best) continue;
    const ang = th - half + (2 * half * (end - (best - 1) / 2)) / N;
    out.push({ i, ang, margin: ((best - 1) * half) / N, s: rayHit(w, i, ang).s });
  }
  return out.sort((p, q) => q.margin - p.margin || p.s - q.s);
}

/** しろの はじき方（arm の うでで。ねらえる くみが なければ、のこっている 色を 同じ 色の まん中へ） */
export function plan(w: World, arm: Arm, rnd: () => number): Plan | null {
  const all = shots(w);
  let pick: { i: number; ang: number; s: number } | undefined = all[Math.floor(rnd() * Math.min(arm.top, all.length))];
  if (!pick || rnd() < arm.rash) {
    const ids = w.d.map((_, i) => i).filter((i) => partner(w, i) >= 0);
    if (!ids.length) return null;
    const i = ids[Math.floor(rnd() * ids.length)];
    const [a, b] = [w.d[i], w.d[i ^ 1]];
    pick = { i, ang: Math.atan2(b.y - a.y, b.x - a.x), s: len(b.x - a.x, b.y - a.y) - 2 * R };
  }
  const ang = pick.ang + (gauss(rnd) * arm.sd * Math.PI) / 180;
  const pow = Math.min(1, Math.max(0.06, powOf(pick.s * 1.15 + 36) * (1 + gauss(rnd) * arm.sp)));
  return { i: pick.i, ang, pow };
}

/** はじく（pow：強さ 0〜1） */
export function flick(w: World, i: number, ang: number, pow: number) {
  const v = Math.sqrt(2 * FRIC * reachOf(pow));
  Object.assign(w.d[i], { vx: Math.cos(ang) * v, vy: Math.sin(ang) * v });
  Object.assign(w, { shooter: i, first: -1, ok: false, moving: true, n: 0 });
  for (const d of w.d) d.out = false;
}

/** 1 歩 すすめる */
export function step(w: World) {
  const ds = w.d;
  let moving = false;
  ds.forEach((d, i) => {
    if (!d.on || (d.vx === 0 && d.vy === 0)) return;
    const sp = len(d.vx, d.vy);
    const dv = FRIC * DT;
    if (sp <= dv || sp < V_STOP) return void Object.assign(d, { vx: 0, vy: 0 });
    d.vx *= (sp - dv) / sp;
    d.vy *= (sp - dv) / sp;
    d.x += d.vx * DT;
    d.y += d.vy * DT;
    moving = true;
    // 紙の はし（少し はね返る）
    for (const [p, v] of [["x", "vx"], ["y", "vy"]] as const) {
      const lo = d[p] < R;
      if (!lo && d[p] <= W - R) continue;
      d[p] = lo ? R : W - R;
      if (lo ? d[v] < 0 : d[v] > 0) {
        w.ev.push({ k: "wall", a: i, v: Math.abs(d[v]) });
        d[v] *= -E_WALL;
      }
    }
    if (!d.out && len(d.x - CX, d.y - CY) > MAT) {
      d.out = true;
      w.ev.push({ k: "out", a: i });
    }
  });
  // ぶつかる（同じ 重さ。重なりは ほどく）。はじいた おはじきが さいしょに ふれた 相手を 見る
  let touch: number[] | null = null;
  for (let i = 0; i < ds.length; i++) {
    const a = ds[i];
    if (!a.on) continue;
    for (let j = i + 1; j < ds.length; j++) {
      const b = ds[j];
      if (!b.on || (a.vx === 0 && a.vy === 0 && b.vx === 0 && b.vy === 0)) continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      if (dx * dx + dy * dy >= 4 * R * R) continue;
      const dist = len(dx, dy) || 1e-6;
      const [nx, ny] = [dx / dist, dy / dist];
      const over = R - dist / 2;
      Object.assign(a, { x: a.x - nx * over, y: a.y - ny * over });
      Object.assign(b, { x: b.x + nx * over, y: b.y + ny * over });
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        const jn = (-(1 + E_DISC) * vn) / 2;
        Object.assign(a, { vx: a.vx - jn * nx, vy: a.vy - jn * ny });
        Object.assign(b, { vx: b.vx + jn * nx, vy: b.vy + jn * ny });
        w.ev.push({ k: "hit", a: i, b: j, v: -vn, x: a.x + nx * R, y: a.y + ny * R });
        moving = true;
      }
      if (w.first < 0 && (i === w.shooter || j === w.shooter)) (touch ??= []).push(i === w.shooter ? j : i);
    }
  }
  if (touch) {
    const s = ds[w.shooter];
    const same = touch.find((k) => ds[k].c === s.c);
    w.ok = same !== undefined && touch.length === 1;
    w.first = same ?? touch[0];
    const f = ds[w.first];
    w.ev.push({ k: "first", a: w.shooter, b: w.first, ok: w.ok, x: (s.x + f.x) / 2, y: (s.y + f.y) / 2 });
  }
  w.n++;
  // 長く すべりすぎたら（12 秒）止める
  w.moving = moving && w.n < 12 / DT;
}

/** 止まった あと：もらう おはじき（ok の とき。円から のぞく）と、円の 外から ふちへ もどす おはじき（back。もとの 所と 行き先） */
export function endShot(w: World) {
  const taken = w.ok ? w.first : -1;
  if (taken >= 0) w.d[taken].on = false;
  const back: { i: number; x: number; y: number; tx: number; ty: number }[] = [];
  w.d.forEach((d, i) => {
    if (!d.on || len(d.x - CX, d.y - CY) <= MAT) return;
    const base = Math.atan2(d.y - CY, d.x - CX);
    for (let k = 0; k < 240; k++) {
      const rr = MAT - R - 1.5 - Math.floor(k / 60) * (2 * R + 1);
      const a = base + (k % 2 ? 1 : -1) * Math.ceil((k % 60) / 2) * 0.08;
      const [x, y] = [CX + Math.cos(a) * rr, CY + Math.sin(a) * rr];
      if (!w.d.every((e, m) => m === i || !e.on || len(e.x - x, e.y - y) >= 2 * R + 1)) continue;
      back.push({ i, x: d.x, y: d.y, tx: x, ty: y });
      Object.assign(d, { x, y });
      break;
    }
  });
  for (const d of w.d) Object.assign(d, { vx: 0, vy: 0, out: false });
  w.moving = false;
  return { ok: w.ok, first: w.first, taken, back };
}
