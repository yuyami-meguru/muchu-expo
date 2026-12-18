/*
 * しろの かげえ（secret-kagee.tsx）の 形と 計算。React も document も 使わない（node からも 読める）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * - 形（Poly）は x, y が こうごに ならぶ 点。絵は よこ 100 × たて 100 の 紙に、だ円・まるい 四角・なめらかな 線で かく
 * - cutUp：かげに なる 形を、はさみで 切るように 何回か まっすぐ 切って、5〜12 まいの かけらに する（はなれた 島は べつの かけら）
 * - 1 まいずつ ちがう 奥ゆき z と、かたむき（a, b）を つける。紙の 上の 点 (u, v) は 奥ゆき w = z + a(u - cu) + b(v - cv) に ある。
 *   正しい むきでは w が かげに 出ないので、かげは ぴったり 絵に なる。ほかの むきでは ばらばらに ずれる
 * - むきは よこ yaw・たて pitch・ひねり twist（度）。R = Rx(pitch)・Ry(yaw)・Rz(twist)。かげは ランプの むきに まっすぐ うつす
 * - うらから 見た むき（yaw 180）も、左右が さかさまの 同じ 絵に なるので せいかい。sym が ある 絵（ほしは 5）は、ひねりの その 分も せいかい
 */

/** 多角形（x, y が こうごに ならぶ） */
export type Poly = number[];
const RAD = Math.PI / 180;

/* ───── 形を つくる 道具 ───── */

/** だ円（rot は 度） */
export function el(cx: number, cy: number, rx: number, ry = rx, rot = 0): Poly {
  const n = Math.max(14, Math.min(44, Math.round(10 + Math.max(rx, ry) * 1.1)));
  const [c, s] = [Math.cos(rot * RAD), Math.sin(rot * RAD)];
  const out: Poly = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = [Math.cos((i / n) * 2 * Math.PI) * rx, Math.sin((i / n) * 2 * Math.PI) * ry];
    out.push(cx + x * c - y * s, cy + x * s + y * c);
  }
  return out;
}

/** かどの まるい 四角 */
export function rr(x: number, y: number, w: number, h: number, r = 0): Poly {
  if (!r) return [x, y, x + w, y, x + w, y + h, x, y + h];
  const out: Poly = [];
  const at = [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]];
  for (const [cx, cy, a] of at) for (let i = 0; i <= 4; i++) out.push(cx + r * Math.cos((a + i * 22.5) * RAD), cy + r * Math.sin((a + i * 22.5) * RAD));
  return out;
}

/** まっすぐな 線の 多角形 */
export const pl = (...p: number[]): Poly => p;

/** まわす（度） */
export function turn(p: Poly, cx: number, cy: number, deg: number): Poly {
  const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  const out: Poly = [];
  for (let i = 0; i < p.length; i += 2) out.push(cx + (p[i] - cx) * c - (p[i + 1] - cy) * s, cy + (p[i] - cx) * s + (p[i + 1] - cy) * c);
  return out;
}

type Knot = { x: number; y: number; hard: boolean };
/** "x,y x,y! …"（! は とがった かど） */
const knots = (s: string): Knot[] =>
  s
    .trim()
    .split(/\s+/)
    .map((q) => {
      const [x, y] = q.split(",");
      return { x: Number(x), y: parseFloat(y), hard: q.endsWith("!") };
    });
/** 点を とおる なめらかな 線（とじる か、ひらいた まま） */
function smoothLine(k: Knot[], closed: boolean): Poly {
  const n = k.length;
  const at = (i: number) => k[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  const len = (a: Knot, b: Knot) => Math.hypot(b.x - a.x, b.y - a.y) || 1e-6;
  const out: Poly = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const l = len(b, c);
    const f1 = b.hard ? 0 : l / (len(a, b) + l) / 2.7;
    const f2 = c.hard ? 0 : l / (len(c, d) + l) / 2.7;
    const [p1x, p1y] = b.hard ? [b.x + (c.x - b.x) / 3, b.y + (c.y - b.y) / 3] : [b.x + (c.x - a.x) * f1, b.y + (c.y - a.y) * f1];
    const [p2x, p2y] = c.hard ? [c.x - (c.x - b.x) / 3, c.y - (c.y - b.y) / 3] : [c.x - (d.x - b.x) * f2, c.y - (d.y - b.y) * f2];
    const m = b.hard && c.hard ? 1 : Math.max(2, Math.min(9, Math.ceil(l / 3.4)));
    for (let j = 0; j < m; j++) {
      const t = j / m;
      const q = 1 - t;
      const [w0, w1, w2, w3] = [q * q * q, 3 * q * q * t, 3 * q * t * t, t * t * t];
      out.push(b.x * w0 + p1x * w1 + p2x * w2 + c.x * w3, b.y * w0 + p1y * w1 + p2y * w2 + c.y * w3);
    }
  }
  if (!closed) out.push(k[n - 1].x, k[n - 1].y);
  return out;
}
/** 点を とおる なめらかな 形 */
export const cv = (s: string): Poly => smoothLine(knots(s), true);
/** 太さの ある 線（w から w2 へ ほそく・太く。はしは まるい） */
export function ln(w: number, s: string, w2 = w): Poly {
  const c = smoothLine(knots(s), false);
  const n = c.length / 2;
  const [left, right]: [Poly, Poly] = [[], []];
  for (let i = 0; i < n; i++) {
    const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
    const [dx, dy] = [c[b * 2] - c[a * 2], c[b * 2 + 1] - c[a * 2 + 1]];
    const l = Math.hypot(dx, dy) || 1;
    const h = (w + (w2 - w) * (i / Math.max(1, n - 1))) / 2;
    left.push(c[i * 2] + (dy / l) * h, c[i * 2 + 1] - (dx / l) * h);
    right.unshift(c[i * 2] - (dy / l) * h, c[i * 2 + 1] + (dx / l) * h);
  }
  const cap = (i: number, h: number, from: number): Poly => {
    const out: Poly = [];
    for (let j = 1; j < 5; j++) out.push(c[i * 2] + h * Math.cos(from + (j / 5) * Math.PI), c[i * 2 + 1] + h * Math.sin(from + (j / 5) * Math.PI));
    return out;
  };
  const end = Math.atan2(c[n * 2 - 1] - c[n * 2 - 3], c[n * 2 - 2] - c[n * 2 - 4]);
  const start = Math.atan2(c[3] - c[1], c[2] - c[0]);
  return [...left, ...cap(n - 1, w2 / 2, end - Math.PI / 2), ...right, ...cap(0, w / 2, start + Math.PI / 2)];
}

/* ───── 多角形の 計算 ───── */

export function area(p: Poly): number {
  let s = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1];
  return s / 2;
}
/** まわる むきを そろえる（s が 1 なら 紙・-1 なら 穴） */
export function facing(p: Poly, s: number): Poly {
  if (area(p) * s >= 0) return p;
  const out: Poly = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
}
export function inside(p: Poly, x: number, y: number): boolean {
  let on = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on;
  }
  return on;
}
/** まっすぐ 切って、nx・x + ny・y < d の がわだけ のこす（へこんだ 形は、いくつかに わかれる） */
function halfOf(p: Poly, nx: number, ny: number, d: number): Poly[] {
  const n = p.length / 2;
  const h: number[] = [];
  for (let i = 0; i < n; i++) h.push(p[i * 2] * nx + p[i * 2 + 1] * ny - d + 1e-7);
  if (h.every((v) => v < 0)) return [p];
  const first = h.findIndex((v, i) => v >= 0 && h[(i + 1) % n] < 0);
  if (first < 0) return [];
  // 外 → 中 → 外 の ひとつづき（run）に わけて、切り口の ならびで つなぐ
  const runs: { pts: Poly; a: number; b: number }[] = [];
  const cross = (i: number, j: number) => {
    const t = h[i] / (h[i] - h[j]);
    return [p[i * 2] + (p[j * 2] - p[i * 2]) * t, p[i * 2 + 1] + (p[j * 2 + 1] - p[i * 2 + 1]) * t];
  };
  const along = (q: number[]) => -q[0] * ny + q[1] * nx;
  let run: { pts: Poly; a: number; b: number } | null = null;
  for (let s = 0; s < n; s++) {
    const i = (first + s) % n;
    const j = (i + 1) % n;
    if (h[i] >= 0 && h[j] < 0) {
      const q = cross(i, j);
      run = { pts: [q[0], q[1]], a: along(q), b: 0 };
    }
    if (run && h[j] < 0) run.pts.push(p[j * 2], p[j * 2 + 1]);
    if (run && h[i] < 0 && h[j] >= 0) {
      const q = cross(i, j);
      run.pts.push(q[0], q[1]);
      run.b = along(q);
      runs.push(run);
      run = null;
    }
  }
  const cuts = runs.flatMap((r, k) => [{ at: r.a, k, end: false }, { at: r.b, k, end: true }]).sort((x, y) => x.at - y.at);
  const next: number[] = [];
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const [x, y] = [cuts[i], cuts[i + 1]];
    if (x.end !== y.end) next[x.end ? x.k : y.k] = x.end ? y.k : x.k;
  }
  const used = new Set<number>();
  const out: Poly[] = [];
  for (let k = 0; k < runs.length; k++) {
    const pts: Poly = [];
    for (let q: number | undefined = k; q !== undefined && !used.has(q); q = next[q]) {
      used.add(q);
      pts.push(...runs[q].pts);
    }
    if (pts.length >= 6) out.push(pts);
  }
  return out;
}

/* ───── かけらに 切る ───── */

/** かけら：ps は 紙（時計まわり）と 穴（はんたい）。z・a・b は 奥ゆきと かたむき（c は うらの 色の 番号） */
export type Piece = { ps: Poly[]; cu: number; cv: number; z: number; a: number; b: number; c: number };
type Scrap = { ps: Poly[]; area: number };

/** 決まった 乱数 */
export function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 2 つの 紙が かさなっているか */
function touch(a: Poly, b: Poly): boolean {
  for (let i = 0; i < a.length; i += 2) if (inside(b, a[i], a[i + 1])) return true;
  for (let i = 0; i < b.length; i += 2) if (inside(a, b[i], b[i + 1])) return true;
  for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
    const [ax, ay, bx, by] = [a[j], a[j + 1], a[i], a[i + 1]];
    for (let k = 0, m = b.length - 2; k < b.length; m = k, k += 2) {
      const [cx, cy, dx, dy] = [b[m], b[m + 1], b[k], b[k + 1]];
      const [p, q] = [(bx - ax) * (cy - ay) - (by - ay) * (cx - ax), (bx - ax) * (dy - ay) - (by - ay) * (dx - ax)];
      const [r, s] = [(dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), (dx - cx) * (by - cy) - (dy - cy) * (bx - cx)];
      if (p * q < 0 && r * s < 0) return true;
    }
  }
  return false;
}
/** はなれた 島ごとに わける */
function islands(ps: Poly[]): Scrap[] {
  const solid = ps.filter((p) => area(p) > 0.4);
  const holes = ps.filter((p) => area(p) < -0.1);
  const id = solid.map((_, i) => i);
  const root = (i: number): number => (id[i] === i ? i : (id[i] = root(id[i])));
  for (let i = 0; i < solid.length; i++) for (let j = 0; j < i; j++) if (root(i) !== root(j) && touch(solid[i], solid[j])) id[root(i)] = root(j);
  const groups = new Map<number, Poly[]>();
  solid.forEach((p, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), p]));
  return [...groups.values()].map((g) => {
    const mine = holes.filter((h) => g.some((p) => inside(p, (h[0] + h[2] + h[4]) / 3, (h[1] + h[3] + h[5]) / 3)));
    return { ps: [...g, ...mine], area: [...g, ...mine].reduce((s, p) => s + area(p), 0) };
  });
}
/** 広さの まん中と、ながい むき */
function shapeOf(ps: Poly[]) {
  let [s, x, y, xx, yy, xy] = [0, 0, 0, 0, 0, 0];
  for (const p of ps)
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const w = (p[j] * p[i + 1] - p[i] * p[j + 1]) / 2;
      const [mx, my] = [(p[j] + p[i]) / 3, (p[j + 1] + p[i + 1]) / 3];
      s += w;
      x += w * mx;
      y += w * my;
      xx += (w * (p[j] * p[j] + p[j] * p[i] + p[i] * p[i])) / 6;
      yy += (w * (p[j + 1] * p[j + 1] + p[j + 1] * p[i + 1] + p[i + 1] * p[i + 1])) / 6;
      xy += (w * (2 * p[j] * p[j + 1] + p[j] * p[i + 1] + p[i] * p[j + 1] + 2 * p[i] * p[i + 1])) / 12;
    }
  const [cx, cy] = [x / s, y / s];
  return { cx, cy, ang: 0.5 * Math.atan2(2 * (xy / s - cx * cy), xx / s - cx * cx - (yy / s - cy * cy)) };
}

/**
 * かげに なる 形（紙と 穴）を n まいの かけらに 切って、奥ゆきと かたむきを つける。
 * lean：かたむきの 大きさ・deep：奥ゆきの はんぶん（どちらも 大きい ほど、ほかの むきの かげが ばらばらに なる）
 */
export function cutUp(shapes: Poly[], n: number, seed: number, lean = 0.75, deep = 44): Piece[] {
  const rnd = rngOf(seed);
  let scraps = islands(shapes);
  const least = (scraps.reduce((s, p) => s + p.area, 0) / n) * 0.3;
  for (let guard = 0; scraps.length < n && guard < 60; guard++) {
    scraps.sort((a, b) => b.area - a.area);
    const big = scraps[0];
    const { cx, cy, ang } = shapeOf(big.ps);
    const t = ang + (rnd() - 0.5) * 1.1;
    const [nx, ny] = [Math.cos(t), Math.sin(t)];
    const d = cx * nx + cy * ny + (rnd() - 0.5) * Math.sqrt(big.area) * 0.16;
    // ほんの 少し かさねて 切る（ぴったりの むきで、切り口に 光が もれない）
    const parts = [big.ps.flatMap((p) => halfOf(p, nx, ny, d + 0.12)), big.ps.flatMap((p) => halfOf(p, -nx, -ny, -d + 0.12))].flatMap(islands);
    if (parts.length < 2 || parts.some((p) => p.area < (guard < 40 ? least : 10))) continue;
    scraps = [...scraps.slice(1), ...parts];
  }
  // となりどうしが ちがう 奥ゆきに なる ならびを、いくつか ためして えらぶ
  const at = scraps.map((s) => shapeOf(s.ps));
  const m = scraps.length;
  let best: { z: number[]; a: number[]; b: number[]; score: number } | null = null;
  for (let tries = 0; tries < 60; tries++) {
    const order = at.map((_, i) => i);
    for (let i = m - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const [p, q] = [order[i], order[j]];
      order[i] = q;
      order[j] = p;
    }
    const z = order.map((o) => (m < 2 ? 0 : ((o / (m - 1)) * 2 - 1) * deep + (rnd() - 0.5) * 6));
    const dir = at.map(() => rnd() * 2 * Math.PI);
    const a = dir.map((r) => Math.cos(r) * lean * (0.55 + rnd() * 0.45));
    const b = dir.map((r) => Math.sin(r) * lean * (0.55 + rnd() * 0.45));
    let score = 0;
    for (let i = 0; i < m; i++) for (let j = 0; j < i; j++) score -= 1 / ((1 + Math.abs(z[i] - z[j]) / 14) * (6 + Math.hypot(at[i].cx - at[j].cx, at[i].cy - at[j].cy)));
    if (!best || score > best.score) best = { z, a, b, score };
  }
  const { z, a, b } = best!;
  return scraps.map((s, i) => ({ ps: s.ps, cu: at[i].cx, cv: at[i].cy, z: z[i], a: a[i], b: b[i], c: i % 8 }));
}

/* ───── むき ───── */

/** 3 × 3 の ならび（よこの 行が 3 つ） */
export type Mat = readonly number[];
export type Pose = { yaw: number; pitch: number; twist: number };
export function matOf(yaw: number, pitch: number, twist: number): Mat {
  const [cy, sy, cp, sp, ct, st] = [Math.cos(yaw * RAD), Math.sin(yaw * RAD), Math.cos(pitch * RAD), Math.sin(pitch * RAD), Math.cos(twist * RAD), Math.sin(twist * RAD)];
  // ひねり：絵の まま 時計まわり → よこ：手前が 右へ → たて：手前が 下へ（画面は y が 下）
  return [cy * ct, -cy * st, sy, cp * st - sp * sy * ct, cp * ct + sp * sy * st, sp * cy, -sp * st - cp * sy * ct, -sp * ct + cp * sy * st, cp * cy];
}
export const mul = (a: Mat, b: Mat): Mat => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));
/** 2 つの むきの あいだの 角度（度） */
export function apart(a: Mat, b: Mat): number {
  let t = 0;
  for (let i = 0; i < 9; i++) t += a[i] * b[i];
  return Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) / RAD;
}
/** -180〜180 に なおす */
export const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** いちばん 近い せいかい（mir は うらから 見た、左右が さかさまの 絵） */
export type Goal = Pose & { err: number; mir: boolean };
/** sym：ひねっても 同じに 見える 数（ふつうは 1・5 つの かどの ほしは 5） */
export function goalOf(p: Pose, sym: number): Goal {
  const now = matOf(p.yaw, p.pitch, p.twist);
  let best: Goal | null = null;
  for (const half of [0, 180])
    for (let k = 0; k < sym; k++) {
      const yaw = p.yaw + wrap(half - p.yaw);
      const twist = p.twist + wrap((k * 360) / sym - p.twist);
      const err = apart(now, matOf(yaw, 0, twist));
      if (!best || err < best.err - 1e-9) best = { yaw, pitch: 0, twist, err, mir: half === 180 };
    }
  return best!;
}

/* ───── うつす ───── */

/** かけら 1 まいの、紙の 上（u, v）→ うつした 先（x, y, w）の 式。x = m[0]u + m[1]v + m[2]、y = m[3]u + m[4]v + m[5]、w（手前）= m[6]u + m[7]v + m[8]。flat は 0 で ひらたく */
export function planeOf(p: Piece, r: Mat, flat = 1): number[] {
  const [a, b] = [p.a * flat, p.b * flat];
  const c = p.z * flat - a * p.cu - b * p.cv;
  const out: number[] = [];
  for (let i = 0; i < 3; i++) {
    const [x, y, w] = [r[i * 3], r[i * 3 + 1], r[i * 3 + 2]];
    out.push(x + w * a, y + w * b, -50 * x - 50 * y + w * c);
  }
  return out;
}
/** うつした 形を 1 本の 線に（うらがえった かけらは まわる むきを なおすので、かさなっても 穴に ならない） */
export function trace(g: Pick<CanvasRenderingContext2D, "moveTo" | "lineTo" | "closePath">, p: Piece, m: number[], s: number, ox: number, oy: number) {
  const back = m[0] * m[4] - m[1] * m[3] < 0;
  for (const q of p.ps) {
    const n = q.length;
    for (let k = 0; k < n; k += 2) {
      const i = back ? n - 2 - k : k;
      const x = ox + (m[0] * q[i] + m[1] * q[i + 1] + m[2]) * s;
      const y = oy + (m[3] * q[i] + m[4] * q[i + 1] + m[5]) * s;
      if (k) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
  }
}
