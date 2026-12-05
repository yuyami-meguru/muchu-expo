/*
 * 白紙めいろ（secret-meiro.tsx）の めいろを作る決まり。v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
 * 画面もブラウザも使わない（node からも読める＝.work/agent-meiro/check-gen.mjs で、たくさん作って確かめた）。同じ種なら、いつも同じめいろ
 * - 穴をほる：のびる木（新しい所から 7〜8 割・どこかから のこり。大きいほど 長い みちに）→ 輪を少し足す（まちがえても もどりやすく。
 *   いきどまりから あける。2 × 2 の 広場は作らない・出口への みちを 8 割より 短くしない）。みちが みじかすぎたら、作り直す
 * - 入口（家）と 出口（旗）は、向かいあう すみ（どのすみかは 種で）。出口は、外がわの線が あいている
 * - しずく 8 つ：入口から出口への いちばん短い みちを 8 つに分けて、それぞれ 1 つ（みちの上か、すこし わき道の いきどまり）。
 *   みちを進んで 出会う順に 赤（ド）→ … → ピンク（高いド）
 * - きょうの めいろ：日づけから（だれでも 同じ）。11 × 11 か 13 × 13
 */

/** 0 上・1 右・2 下・3 左 */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
export const turn = (d: Dir) => ((d + 2) % 4) as Dir;
const DIRS = [0, 1, 2, 3] as const;

export type Maze = {
  seed: number;
  /** n × n マス（マスの番号は y * n + x） */
  n: number;
  /** マスごとの あいている向き（1 << Dir） */
  open: readonly number[];
  start: number;
  exit: number;
  /** 出口の 外がわの 向き（線が あいている） */
  out: Dir;
  /** しずく 8 つ（色の順：0 赤 … 7 ピンク） */
  drops: readonly number[];
  /** 入口から出口への いちばん短い みち */
  path: readonly number[];
};
type Grid = { n: number; open: readonly number[] };

/** 決まった乱数（0 以上 1 未満） */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 字から 種を作る */
export function seedOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export const canGo = (m: Grid, c: number, d: Dir) => (m.open[c] & (1 << d)) !== 0;
export const stepOf = (m: Grid, c: number, d: Dir) => c + DX[d] + DY[d] * m.n;
/** あいている向き */
export const waysOf = (m: Grid, c: number) => DIRS.filter((d) => canGo(m, c, d));
/** となりの マスへの向き（となりでなければ −1） */
export const dirTo = (m: Grid, a: number, b: number): Dir | -1 => DIRS.find((d) => DX[d] === (b % m.n) - (a % m.n) && DY[d] === Math.floor(b / m.n) - Math.floor(a / m.n)) ?? -1;

/** from から 歩いて いくつか（行けなければ −1）と、1 つ前のマス */
export function walk(m: Grid, from: number) {
  const [dist, prev] = [new Array<number>(m.n * m.n).fill(-1), new Array<number>(m.n * m.n).fill(-1)];
  const q = [from];
  dist[from] = 0;
  for (let i = 0; i < q.length; i++)
    for (const d of waysOf(m, q[i])) {
      const b = stepOf(m, q[i], d);
      if (dist[b] >= 0) continue;
      [dist[b], prev[b]] = [dist[q[i]] + 1, q[i]];
      q.push(b);
    }
  return { dist, prev };
}
/** from から to への いちばん短い みち（行けなければ []） */
export function pathOf(m: Grid, from: number, to: number): number[] {
  const { dist, prev } = walk(m, from);
  if (dist[to] < 0) return [];
  const p = [to];
  while (p[0] !== from) p.unshift(prev[p[0]]);
  return p;
}

/** 穴をほる（のびる木。P は 新しい所から ほる わりあい） */
function carve(n: number, r: () => number, from: number, P: number) {
  const [open, seen, live] = [new Array<number>(n * n).fill(0), new Uint8Array(n * n), [from]];
  seen[from] = 1;
  while (live.length) {
    const k = r() < P ? live.length - 1 : Math.floor(r() * live.length);
    const [c, x, y] = [live[k], live[k] % n, Math.floor(live[k] / n)];
    const ds = DIRS.filter((d) => x + DX[d] >= 0 && y + DY[d] >= 0 && x + DX[d] < n && y + DY[d] < n && !seen[c + DX[d] + DY[d] * n]);
    if (!ds.length) {
      live.splice(k, 1);
      continue;
    }
    const d = ds[Math.floor(r() * ds.length)];
    const b = c + DX[d] + DY[d] * n;
    [open[c], open[b], seen[b]] = [open[c] | (1 << d), open[b] | (1 << turn(d)), 1];
    live.push(b);
  }
  return open;
}

/** 左上が (x, y) の 2 × 2 が、ぜんぶ つながった 広場か */
const plaza = (n: number, o: readonly number[], x: number, y: number, c = y * n + x) => x >= 0 && y >= 0 && x < n - 1 && y < n - 1 && !!(o[c] & 2) && !!(o[c] & 4) && !!(o[c + 1] & 4) && !!(o[c + n] & 2);
/** 輪を足す（いきどまりの 線を 1 本 けす。広場ができる・入口から出口への みちが min より 短くなるなら やめる） */
function addLoops(n: number, open: number[], r: () => number, count: number, ends2: [number, number], min: number) {
  for (let tries = 0, added = 0; added < count && tries < count * 60; tries++) {
    const ends = open.flatMap((v, c) => (v && (v & (v - 1)) === 0 ? [c] : []));
    const c = ends.length && r() < 0.8 ? ends[Math.floor(r() * ends.length)] : Math.floor(r() * n * n);
    const [x, y, d] = [c % n, Math.floor(c / n), Math.floor(r() * 4) as Dir];
    const [nx, ny] = [x + DX[d], y + DY[d]];
    if (nx < 0 || ny < 0 || nx >= n || ny >= n || open[c] & (1 << d)) continue;
    const b = ny * n + nx;
    const flip = () => ([open[c], open[b]] = [open[c] ^ (1 << d), open[b] ^ (1 << turn(d))]);
    flip();
    const [ax, ay] = [Math.min(x, nx), Math.min(y, ny)];
    const wide = d % 2 ? plaza(n, open, ax, ay - 1) || plaza(n, open, ax, ay) : plaza(n, open, ax - 1, ay) || plaza(n, open, ax, ay);
    if (wide || pathOf({ n, open }, ...ends2).length - 1 < min) flip();
    else added++;
  }
}

/** しずく 8 つの 場所（みちを 8 つに分けて 1 つずつ。出会う順に ならべる） */
function placeDrops(m: Omit<Maze, "drops">, r: () => number): number[] {
  const { n, start, exit, path } = m;
  const N = n * n;
  // root：どの みちの マスから わかれたか・depth：みちから いくつ はなれているか
  const [root, depth, q] = [new Array<number>(N).fill(-1), new Array<number>(N).fill(-1), [...path]];
  path.forEach((c, i) => ([root[c], depth[c]] = [i, 0]));
  for (let i = 0; i < q.length; i++)
    for (const d of waysOf(m, q[i])) {
      const b = stepOf(m, q[i], d);
      if (depth[b] >= 0) continue;
      [depth[b], root[b]] = [depth[q[i]] + 1, root[q[i]]];
      q.push(b);
    }
  const far = (a: number, b: number) => Math.abs((a % n) - (b % n)) + Math.abs(Math.floor(a / n) - Math.floor(b / n)) >= 2;
  const [maxDepth, got, L] = [n <= 7 ? 2 : n <= 11 ? 3 : 4, [] as number[], path.length - 2];
  const fine = (c: number) => c !== exit && far(c, start) && got.every((o) => far(o, c));
  for (let k = 0; k < 8; k++) {
    const [lo, hi] = [1 + Math.floor((k * L) / 8), 1 + Math.floor(((k + 1) * L) / 8)];
    const cand = Array.from({ length: N }, (_, c) => c).filter((c) => root[c] >= lo && root[c] < hi && depth[c] <= maxDepth && fine(c));
    const [side, on] = [cand.filter((c) => depth[c] > 0), cand.filter((c) => depth[c] === 0)];
    const ends = side.filter((c) => waysOf(m, c).length === 1);
    const pool = r() < 0.45 && side.length ? (ends.length ? ends : side) : on.length ? on : side;
    if (pool.length) got.push(pool[Math.floor(r() * pool.length)]);
  }
  // 足りないとき（ほとんど ない）：どこでも
  for (let c = 0, s = Math.floor(r() * N); got.length < 8 && c < N; c++) if (fine((s + c) % N)) got.push((s + c) % N);
  return got.sort((a, b) => root[a] - root[b] || depth[a] - depth[b]);
}

/** n × n の めいろ（種 seed） */
export function makeMaze(n: number, seed: number): Maze {
  const corners = [0, n - 1, n * n - 1, n * (n - 1)];
  for (let t = 0; ; t++) {
    const r = rng(seed + t * 7919);
    const k = Math.floor(r() * 4);
    const [start, exit] = [corners[k], corners[(k + 2) % 4]];
    const open = carve(n, r, start, n <= 7 ? 0.72 : n <= 11 ? 0.8 : n <= 13 ? 0.82 : 0.86);
    addLoops(n, open, r, Math.round((n * n) / 26), [start, exit], Math.ceil((pathOf({ n, open }, start, exit).length - 1) * 0.8));
    const path = pathOf({ n, open }, start, exit);
    // みちが みじかすぎる（すみを まっすぐ 行けてしまう）なら、作り直す（10 回まで）
    if (path.length - 1 < 2.5 * (n - 1) && t < 10) continue;
    const base = { seed, n, open, start, exit, out: (exit % n === n - 1 ? 1 : 3) as Dir, path };
    return { ...base, drops: placeDrops(base, r) };
  }
}

/** きょうの めいろ（日づけから。だれでも 同じ） */
export function dailyOf(day: string) {
  const seed = seedOf(`meiro#${day}`);
  return { n: seed % 2 ? 13 : 11, seed };
}
