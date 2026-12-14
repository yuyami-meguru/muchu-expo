/*
 * 白紙おりがみの「紙を おる」計算（画面を 使わない。secret-origami.tsx と 手元の 確かめ .work/agent-origami/check.mjs から 使う）。
 * - 紙は 平らな 多角形（面）の あつまり。面ごとに「はじめの 紙の どこか」（紙の 座標の 多角形）と、いまの 置き場所（紙 → 机の 座標の 変換）を もつ。
 *   ならびは 下 → 上。変換の むき（行列式の 符号）で、紙の おもて・うらの どちらが 上を むいて いるかが わかる
 * - おる：おり線で 面を 切り、うごく 側を おり線で 鏡うつしに する。うごく 面は かさなりが 逆に なり、
 *   谷おり（てまえへ）は いちばん 上へ、山おり（うしろへ）は いちばん 下へ。
 *   ぜんぶの 紙を おるか、ある 点の 上から（下から）n まいだけ おるか。n まいの ときは、うごく 側で その 面と
 *   つながって いる 面（おり線の 上で ない 辺を ともに する 面）も いっしょに うごく（紙が やぶれない ように）
 */

export type Pt = readonly [number, number];
/** 平面の 変換（canvas の setTransform と 同じ ならび a b c d e f：x' = a x + c y + e、y' = b x + d y + f） */
export type Mat = readonly [number, number, number, number, number, number];
export type Face = { readonly id: number; readonly poly: readonly Pt[]; readonly m: Mat };
/** 下 → 上 */
export type Paper = readonly Face[];
export type Line = { readonly p: Pt; readonly d: Pt };
/** おり方：線（2 点）・うごく 側の 点・谷（てまえ）か 山（うしろ）か・まい数（top か bottom と at） */
export type Fold = { a: Pt; b: Pt; m: Pt; kind?: "valley" | "mountain"; top?: number; bottom?: number; at?: Pt };
/** おる 前の ようす（線・うごかない 面・うごく 面＝切った あと・もとの かさなりの じゅん） */
export type Plan = { line: Line; kind: "valley" | "mountain"; still: Face[]; moving: Face[]; seq: { f: Face; mv: boolean }[]; nextId: number };

const [EPS, THIN] = [1e-6, 1e-5];
export const ap = (m: Mat, p: Pt): Pt => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export const mul = (p: Mat, q: Mat): Mat => [
  p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
];
export const worldOf = (f: Face): Pt[] => f.poly.map((p) => ap(f.m, p));
/** 紙の おもて（はじめに 上を むいて いた 面）が 上を むいて いるか */
export const frontUp = (m: Mat) => m[0] * m[3] - m[1] * m[2] > 0;
export function lineOf(a: Pt, b: Pt): Line {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { p: a, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
}
/** 線の どちら側か（左右で 符号が かわる。線からの きょり） */
export const sideOf = (l: Line, q: Pt) => l.d[0] * (q[1] - l.p[1]) - l.d[1] * (q[0] - l.p[0]);
/** 線に そって、線と 直角の むきだけ s ばい（1 → そのまま、0 → 線の 上に つぶれる、−1 → 鏡うつし） */
export function squash(l: Line, s: number): Mat {
  const [dx, dy] = l.d;
  const [nx, ny] = [-dy, dx];
  const [a, b, d] = [dx * dx + s * nx * nx, dx * dy + s * nx * ny, dy * dy + s * ny * ny];
  const [px, py] = l.p;
  return [a, b, b, d, px - (a * px + b * py), py - (b * px + d * py)];
}
export function area(poly: readonly Pt[]) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(s) / 2;
}
/** 点が 多角形の 中か（ふちも 中） */
export function inside(poly: readonly Pt[], q: Pt) {
  let pos = false;
  let neg = false;
  for (let i = 0; i < poly.length; i++) {
    const [p, r] = [poly[i], poly[(i + 1) % poly.length]];
    const c = (r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0]);
    if (c > 1e-7) pos = true;
    else if (c < -1e-7) neg = true;
  }
  return !(pos && neg);
}
export function bboxOf(polys: readonly (readonly Pt[])[]): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of polys)
    for (const [x, y] of p) [b[0], b[1], b[2], b[3]] = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
  return b;
}

/** 多角形を 線で 切った 片がわ（g：点ごとの 線からの きょり。0 以上の 側を のこす） */
function cut(poly: readonly Pt[], g: readonly number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    if (g[i] >= 0) out.push(poly[i]);
    if ((g[i] > 0 && g[j] < 0) || (g[i] < 0 && g[j] > 0)) {
      const t = g[i] / (g[i] - g[j]);
      out.push([poly[i][0] + (poly[j][0] - poly[i][0]) * t, poly[i][1] + (poly[j][1] - poly[i][1]) * t]);
    }
  }
  return out.filter((p, i) => Math.hypot(p[0] - out[(i + 1) % out.length][0], p[1] - out[(i + 1) % out.length][1]) > 1e-9);
}

/** 2 つの 面が、紙の 座標で 辺を ともに して いるか（その 辺が 机の 上で おり線に のって いれば、つながりに 数えない） */
export function shared(a: Face, b: Face, l?: Line): [Pt, Pt] | null {
  for (let i = 0; i < a.poly.length; i++) {
    const [p, q] = [a.poly[i], a.poly[(i + 1) % a.poly.length]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [ux, uy] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    for (let j = 0; j < b.poly.length; j++) {
      const [r, s] = [b.poly[j], b.poly[(j + 1) % b.poly.length]];
      const off = (x: Pt) => Math.abs(ux * (x[1] - p[1]) - uy * (x[0] - p[0]));
      if (off(r) > 1e-7 || off(s) > 1e-7) continue;
      const t = (x: Pt) => ux * (x[0] - p[0]) + uy * (x[1] - p[1]);
      const [lo, hi] = [Math.max(0, Math.min(t(r), t(s))), Math.min(len, Math.max(t(r), t(s)))];
      if (hi - lo < 1e-6) continue;
      const seg: [Pt, Pt] = [[p[0] + ux * lo, p[1] + uy * lo], [p[0] + ux * hi, p[1] + uy * hi]];
      if (l && seg.every((x) => Math.abs(sideOf(l, ap(a.m, x))) < 1e-7)) continue;
      return seg;
    }
  }
  return null;
}

/** おる 前の ようすを つくる（うごく 面が なければ null） */
export function plan(paper: Paper, f: Fold, nextId: number): Plan | null {
  const line = lineOf(f.a, f.b);
  const sg = sideOf(line, f.m) < 0 ? -1 : 1;
  const parts = paper.map((face) => {
    // 線に とても 近い 点は 線の 上（ほそすぎる 切れはしを つくらない）
    const g = face.poly.map((p) => {
      const v = sg * sideOf(line, ap(face.m, p));
      return Math.abs(v) < EPS ? 0 : v;
    });
    if (Math.max(...g) < THIN) return { face, mov: null, still: face };
    if (Math.min(...g) > -THIN) return { face, mov: face, still: null };
    const [mp, sp] = [cut(face.poly, g), cut(face.poly, g.map((v) => -v))];
    if (area(mp) < 1e-9) return { face, mov: null, still: face };
    if (area(sp) < 1e-9) return { face, mov: face, still: null };
    return { face, mov: { id: nextId++, poly: mp, m: face.m } as Face, still: { id: face.id, poly: sp, m: face.m } as Face };
  });
  const cand = parts.filter((p) => p.mov);
  let pick = new Set(cand);
  if (f.top || f.bottom) {
    const at = f.at ?? f.m;
    const under = cand.filter((p) => p.mov && inside(worldOf(p.mov), at));
    const seeds = f.top ? under.slice(-f.top) : under.slice(0, f.bottom);
    pick = new Set(seeds);
    // うごく 側で つながって いる 面も いっしょに（紙が やぶれない ように）
    for (let grew = true; grew; ) {
      grew = false;
      for (const c of cand)
        if (!pick.has(c) && [...pick].some((s) => s.mov && c.mov && shared(s.mov, c.mov, line))) {
          pick.add(c);
          grew = true;
        }
    }
  }
  const [still, moving, seq]: [Face[], Face[], Plan["seq"]] = [[], [], []];
  for (const p of parts) {
    if (p.mov && pick.has(p)) {
      if (p.still) {
        still.push(p.still);
        seq.push({ f: p.still, mv: false });
      }
      moving.push(p.mov);
      seq.push({ f: p.mov, mv: true });
    } else {
      still.push(p.face);
      seq.push({ f: p.face, mv: false });
    }
  }
  return moving.length ? { line, kind: f.kind ?? "valley", still, moving, seq, nextId } : null;
}

/** おり おわった 紙（うごく 面を 鏡うつしに して、かさなりを 逆に。谷は 上へ・山は 下へ） */
export function commit(pl: Plan): Face[] {
  const R = squash(pl.line, -1);
  const moved = pl.moving.map((f) => ({ ...f, m: mul(R, f.m) })).reverse();
  return pl.kind === "mountain" ? [...moved, ...pl.still] : [...pl.still, ...moved];
}

/** はじめの 紙（1 辺 1。square＝まっすぐ・diamond＝45 度 まわした ひしがた。まん中が 0） */
export function sheet(start: "square" | "diamond"): Face[] {
  const c = Math.SQRT1_2;
  const m: Mat = start === "square" ? [1, 0, 0, 1, -0.5, -0.5] : [c, c, -c, c, 0, -c];
  return [{ id: 0, poly: [[0, 0], [1, 0], [1, 1], [0, 1]], m }];
}
