/*
 * 白紙ころころ（secret-korokoro.tsx）の うごき。画面の ことは なにも 知らない（node からも そのまま 読みこめる。確かめ：.work/agent-korokoro/check.mjs）
 * - 長さは ボードの 1 マス（ボードは 360 × 480。y は 下むき）。1/240 秒ずつ すすめる。1 回に 2 マスより 動かないように こまかく わける
 *   （さかみちは うすいが、玉の 半径 9 より ずっと 小さい 歩はばなので すりぬけない）
 * - どの ブラウザでも 同じ うごき：計算は たし・ひき・かけ・わり と √ だけ（sin・cos は 15 度ごとの 表を √ から 作る）。でたらめも 使わない
 * - 玉は かべ・さかみち・カップに ぶつかると すこし はねて、ころがる（まさつで だんだん おそく）。くぎは よく はねる
 * - すずは さわると なる（玉は とおりぬける）。ばねは のった 玉を はねとばす。かぜは その中の 玉を おす。トンネルは 口から 入って、出口から 出る
 * - おわり：カップに 入る（goal）・下に おちる（fall）・とまる／同じ 所から うごかない／30 秒／同じ トンネルに 4 回（stuck）
 */

export const W = 360;
export const H = 480;
/** 玉の 半径・かべの 半分の あつさ・さかみちの 半分の あつさ・すずの 半径・トンネルの 半径・ばねの 板の 長さ */
export const [R, WALL_H, PLANK_H, BELL_R, PIPE_R, SPRING_L] = [9, 4, 3.5, 11, 13, 34];
/** カップ（そこの まん中から。はばの 半分・ふかさ） */
export const [CUP_W, CUP_D] = [18, 30];
export const DT = 1 / 240;
/** 重さ・いちばん はやい・1 回に 動く 長さ・はねない はやさ・まさつ・ばねの はやさ・トンネルの はやさ */
const [G, VMAX, STEP, V_BOUNCE, FRIC, V_SPRING, V_PIPE0, V_PIPE1] = [640, 760, 2, 45, 0.06, 560, 200, 420];
/** とまった（はやさ・秒）・同じ 所（はば・秒）・ながすぎ（秒）・トンネルを ぐるぐる（回） */
const [STILL_V, STILL_T, BOX, BOX_T, T_MAX, LOOPS] = [4, 0.8, 14, 2.5, 30, 3];

/* ───── 15 度ごとの 向き（√ だけで 作る＝どこでも 同じ 数） ───── */

const [S2, S3, S6] = [Math.sqrt(2), Math.sqrt(3), Math.sqrt(6)];
const Q = [1, (S6 + S2) / 4, S3 / 2, S2 / 2, 0.5, (S6 - S2) / 4, 0];
/** k × 15 度（k は 0〜23）の cos と sin */
export const COS = Array.from({ length: 24 }, (_, k) => (k <= 6 ? Q[k] : k <= 12 ? -Q[12 - k] : k <= 18 ? -Q[k - 12] : Q[24 - k]));
export const SIN = Array.from({ length: 24 }, (_, k) => COS[(k + 18) % 24]);

/* ───── コース ───── */

export type P2 = readonly [number, number];
export type Fan = { x: number; y: number; w: number; h: number; d: 0 | 1 | 2 | 3; s: number };
export type Course = {
  id: string;
  name: string;
  /** 玉の 場所と ころがる 向き（スタートの 台は ここから 作る） */
  start: { x: number; y: number; d: 1 | -1 };
  /** ゴールの カップ（そこの まん中） */
  cup: P2;
  /** 紙の かべ（x0, y0, x1, y1）・くぎ（x, y, 半径）・すず（x, y, 色 0〜7） */
  walls?: readonly (readonly [number, number, number, number])[];
  pegs?: readonly (readonly [number, number, number])[];
  bells: readonly (readonly [number, number, number])[];
  /** ばね（x, y, はねる 向き：15 度ごと・0 が 上、右まわり）・かぜ・トンネル（はじめの 点が 入口、さいごが 出口） */
  springs?: readonly (readonly [number, number, number])[];
  fans?: readonly Fan[];
  pipes?: readonly (readonly P2[])[];
  /** トレーの さかみち（長さ） */
  planks: readonly number[];
  /** 答えの 1 つ（さかみちごとに x, y, 向き a：a × 15 度） */
  ref: readonly (readonly [number, number, number])[];
  /** メロディ（この 順に すずが なったら、カップで song を ならす） */
  tune?: { order: readonly number[]; song: readonly number[] };
  /** しろが 玉に のる */
  shiro?: boolean;
};
/** ボードに おいた さかみち（a は 0〜11。a × 15 度＝右はしが 下がる 向きに まわる） */
export type Plank = { x: number; y: number; a: number; len: number };

/** さかみちの 両はし */
export function ends(p: Plank): [number, number, number, number] {
  const [c, s] = [(COS[p.a % 12] * p.len) / 2, (SIN[p.a % 12] * p.len) / 2];
  return [p.x - c, p.y - s, p.x + c, p.y + s];
}
/** スタートの 台（床と うしろの かべ）。玉が 床の 上に のる ように */
export function chuteOf(c: Course): [number, number, number, number][] {
  const { x, y, d } = c.start;
  const [cx, cy] = [x - d * Q[5] * (R + WALL_H), y + Q[1] * (R + WALL_H)];
  const [ux, uy] = [d * Q[1], Q[5]];
  const [fx, fy] = [cx - ux * 18, cy - uy * 18];
  return [
    [fx, fy, cx + ux * 40, cy + uy * 40],
    [fx, fy, fx, fy - 32],
  ];
}
/** カップ（左の かべ・そこ・右の かべ） */
export function cupOf(c: Course): [number, number, number, number][] {
  const [x, y] = c.cup;
  return [
    [x - CUP_W, y - CUP_D, x - CUP_W, y],
    [x - CUP_W, y, x + CUP_W, y],
    [x + CUP_W, y, x + CUP_W, y - CUP_D],
  ];
}
/** ばねの 板（両はし）と はねる 向き */
export function springOf(sp: readonly [number, number, number]): { e: [number, number, number, number]; nx: number; ny: number } {
  const k = ((sp[2] % 24) + 24) % 24;
  const [nx, ny] = [SIN[k], -COS[k]];
  const [hx, hy] = [(-ny * SPRING_L) / 2, (nx * SPRING_L) / 2];
  return { e: [sp[0] - hx, sp[1] - hy, sp[0] + hx, sp[1] + hy], nx, ny };
}
const FAN_D: readonly P2[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/* ───── うごき ───── */

/** k：0 かべ・1 さかみち・2 カップ・3 ばね・4 トンネル（i：何番め。j：トンネルの 何本め） */
type Seg = { ax: number; ay: number; dx: number; dy: number; l2: number; h: number; e: number; k: number; i: number; j: number; nx: number; ny: number };
type Peg = { x: number; y: number; r: number };
export type Ev =
  | { k: "bell"; i: number; first: boolean }
  | { k: "hit"; v: number; on: "wall" | "plank" | "peg" | "cup" }
  | { k: "spring"; i: number }
  | { k: "pipe"; i: number; out: boolean }
  | { k: "goal" | "fall" | "stuck" };
export type State = "ready" | "run" | "goal" | "fall" | "stuck";
export type World = {
  c: Course; segs: Seg[]; pegs: Peg[]; pipes: { pts: readonly P2[]; cum: number[] }[];
  t: number; x: number; y: number; vx: number; vy: number; roll: number; state: State;
  /** すず：光った・いま さわっている・はじめて なった 順 */
  lit: boolean[]; inside: boolean[]; order: number[];
  /** トンネルの 中（何番め・すすんだ 長さ・はやさ） */
  pipe: { i: number; s: number; v: number } | null;
  loops: number[];
  still: number; box: [number, number, number, number]; boxT: number; steps: number;
  /** 通った あと（x, y を 1/60 秒ごと） */
  trail: number[];
  ev: Ev[];
};

function seg(x0: number, y0: number, x1: number, y1: number, h: number, e: number, k: number, i = 0, j = 0, nx = 0, ny = 0): Seg {
  const [dx, dy] = [x1 - x0, y1 - y0];
  return { ax: x0, ay: y0, dx, dy, l2: Math.max(1e-9, dx * dx + dy * dy), h, e, k, i, j, nx, ny };
}

export function newWorld(c: Course, planks: readonly Plank[]): World {
  const segs: Seg[] = [
    // 紙の ふち（左・右・上。下は あいている）
    seg(-WALL_H, -60, -WALL_H, H + 80, WALL_H, 0.32, 0),
    seg(W + WALL_H, -60, W + WALL_H, H + 80, WALL_H, 0.32, 0),
    seg(-60, -WALL_H, W + 60, -WALL_H, WALL_H, 0.32, 0),
    ...chuteOf(c).map((s) => seg(...s, WALL_H, 0.25, 0)),
    ...(c.walls ?? []).map((s) => seg(...s, WALL_H, 0.32, 0)),
    ...cupOf(c).map((s) => seg(...s, 3, 0.2, 2)),
    ...planks.map((p, i) => seg(...ends(p), PLANK_H, 0.15, 1, i)),
    ...(c.springs ?? []).map((sp, i) => {
      const { e, nx, ny } = springOf(sp);
      return seg(...e, 4, 0.3, 3, i, 0, nx, ny);
    }),
    ...(c.pipes ?? []).flatMap((p, i) => p.slice(1).map((b, j) => seg(p[j][0], p[j][1], b[0], b[1], PIPE_R, 0.3, 4, i, j))),
  ];
  const pipes = (c.pipes ?? []).map((pts) => {
    const cum = [0];
    for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + Math.sqrt((pts[j][0] - pts[j - 1][0]) ** 2 + (pts[j][1] - pts[j - 1][1]) ** 2));
    return { pts, cum };
  });
  const { x, y } = c.start;
  const nb = c.bells.length;
  return {
    c, segs, pegs: (c.pegs ?? []).map(([px, py, r]) => ({ x: px, y: py, r })), pipes,
    t: 0, x, y, vx: 0, vy: 0, roll: 0, state: "ready",
    lit: Array.from({ length: nb }, () => false), inside: Array.from({ length: nb }, () => false), order: [],
    pipe: null, loops: (c.pipes ?? []).map(() => 0), still: 0, box: [x, x, y, y], boxT: 0, steps: 0, trail: [x, y], ev: [],
  };
}

/** ころがす（スタートの 台から すこし おして） */
export function launch(w: World) {
  if (w.state !== "ready") return false;
  w.state = "run";
  w.vx = w.c.start.d * 50;
  return true;
}

/** めりこんだ 分だけ もどして、はねる（ゆっくり ふれた ときは はねない）。ぶつかった はやさを 返す */
function bounce(w: World, nx: number, ny: number, pen: number, e: number) {
  w.x += nx * pen;
  w.y += ny * pen;
  const vn = w.vx * nx + w.vy * ny;
  if (vn >= 0) return 0;
  const dv = -vn * (1 + (vn > -V_BOUNCE ? 0 : e));
  const [tx, ty] = [w.vx - vn * nx, w.vy - vn * ny];
  const vt = Math.sqrt(tx * tx + ty * ty);
  // まさつ（ころがる ほうへの はやさを 少し へらす）
  const keep = vt > 1e-9 ? Math.max(0, vt - FRIC * dv) / vt : 0;
  w.vx = tx * keep + nx * (vn + dv);
  w.vy = ty * keep + ny * (vn + dv);
  return -vn;
}

const HIT_ON = ["wall", "plank", "cup"] as const;
function collide(w: World) {
  for (const s of w.segs) {
    const [px, py] = [w.x - s.ax, w.y - s.ay];
    const t = Math.min(1, Math.max(0, (px * s.dx + py * s.dy) / s.l2));
    const [qx, qy] = [px - t * s.dx, py - t * s.dy];
    const r = R + s.h;
    const d2 = qx * qx + qy * qy;
    if (d2 >= r * r) continue;
    const d = Math.sqrt(d2);
    // まん中が 線の 上（ほとんど ない）：線の 左がわへ
    const [nx, ny] = d > 1e-9 ? [qx / d, qy / d] : [-s.dy / Math.sqrt(s.l2), s.dx / Math.sqrt(s.l2)];
    if (s.k === 4 && s.j === 0 && t <= 0) {
      // トンネルの 入口
      const v = Math.sqrt(w.vx * w.vx + w.vy * w.vy);
      w.pipe = { i: s.i, s: 0, v: Math.min(V_PIPE1, Math.max(V_PIPE0, v)) };
      w.loops[s.i]++;
      w.ev.push({ k: "pipe", i: s.i, out: false });
      return;
    }
    if (s.k === 3 && nx * s.nx + ny * s.ny > 0.5 && w.vx * s.nx + w.vy * s.ny < 30) {
      // ばね：のった 玉を はねとばす（よこの はやさは すこし のこす）
      w.x += nx * (r - d);
      w.y += ny * (r - d);
      const vn = w.vx * s.nx + w.vy * s.ny;
      w.vx = (w.vx - vn * s.nx) * 0.6 + s.nx * V_SPRING;
      w.vy = (w.vy - vn * s.ny) * 0.6 + s.ny * V_SPRING;
      w.ev.push({ k: "spring", i: s.i });
      continue;
    }
    const v = bounce(w, nx, ny, r - d, s.e);
    if (v > 60) w.ev.push({ k: "hit", v, on: s.k === 3 || s.k === 4 ? "wall" : HIT_ON[s.k] });
  }
  for (const p of w.pegs) {
    const [qx, qy] = [w.x - p.x, w.y - p.y];
    const r = R + p.r;
    const d2 = qx * qx + qy * qy;
    if (d2 >= r * r) continue;
    const d = Math.sqrt(d2);
    const [nx, ny] = d > 1e-9 ? [qx / d, qy / d] : [0, -1];
    const v = bounce(w, nx, ny, r - d, 0.5);
    if (v > 60) w.ev.push({ k: "hit", v, on: "peg" });
  }
}

/** トンネルの 中を すすむ（出口まで 来たら、出口の 向きに とびだす） */
function inPipe(w: World, pp: NonNullable<World["pipe"]>) {
  const { pts, cum } = w.pipes[pp.i];
  pp.s += pp.v * DT;
  const L = cum[cum.length - 1];
  if (pp.s < L) {
    let j = 1;
    while (j < cum.length - 1 && cum[j] < pp.s) j++;
    const u = (pp.s - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]);
    w.x = pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * u;
    w.y = pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * u;
    return;
  }
  const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]];
  const l = cum[cum.length - 1] - cum[cum.length - 2];
  const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  w.x = b[0] + ux * (PIPE_R + R + 1);
  w.y = b[1] + uy * (PIPE_R + R + 1);
  w.vx = ux * pp.v;
  w.vy = uy * pp.v;
  w.pipe = null;
  w.box = [w.x, w.x, w.y, w.y];
  w.boxT = w.t;
  w.ev.push({ k: "pipe", i: pp.i, out: true });
}

function end(w: World, k: "goal" | "fall" | "stuck") {
  w.state = k;
  w.ev.push({ k });
}

/** 1/240 秒 すすめる */
export function step(w: World) {
  if (w.state !== "run") return;
  w.t += DT;
  w.steps++;
  if (w.pipe) inPipe(w, w.pipe);
  else {
    let [ax, ay] = [0, G];
    for (const f of w.c.fans ?? [])
      if (w.x >= f.x && w.x <= f.x + f.w && w.y >= f.y && w.y <= f.y + f.h) {
        ax += FAN_D[f.d][0] * f.s;
        ay += FAN_D[f.d][1] * f.s;
      }
    w.vx += ax * DT;
    w.vy += ay * DT;
    let sp = Math.sqrt(w.vx * w.vx + w.vy * w.vy);
    if (sp > VMAX) {
      w.vx *= VMAX / sp;
      w.vy *= VMAX / sp;
      sp = VMAX;
    }
    const n = Math.max(1, Math.ceil((sp * DT) / STEP));
    for (let i = 0; i < n && !w.pipe; i++) {
      w.x += (w.vx * DT) / n;
      w.y += (w.vy * DT) / n;
      collide(w);
    }
    w.roll += (w.vx * DT) / R;
  }
  if (w.steps % 4 === 0) w.trail.push(w.x, w.y);
  // すず（さわった ときに 1 回 なる。はなれたら また なる）
  if (!w.pipe)
    w.c.bells.forEach(([bx, by], i) => {
      const d2 = (w.x - bx) ** 2 + (w.y - by) ** 2;
      const near = d2 < (R + BELL_R) ** 2;
      if (near && !w.inside[i]) {
        const first = !w.lit[i];
        if (first) w.order.push(i);
        w.lit[i] = true;
        w.ev.push({ k: "bell", i, first });
      }
      if (near || d2 > (R + BELL_R + 6) ** 2) w.inside[i] = near;
    });
  // カップ・おちた・とまった
  const [cx, cy] = w.c.cup;
  if (!w.pipe && w.x > cx - CUP_W + 2 && w.x < cx + CUP_W - 2 && w.y > cy - CUP_D + 4 && w.y < cy + 2) return end(w, "goal");
  if (w.y > H + 2 * R) return end(w, "fall");
  const sp2 = w.vx * w.vx + w.vy * w.vy;
  w.still = !w.pipe && sp2 < STILL_V * STILL_V ? w.still + DT : 0;
  const b = w.box;
  [b[0], b[1], b[2], b[3]] = [Math.min(b[0], w.x), Math.max(b[1], w.x), Math.min(b[2], w.y), Math.max(b[3], w.y)];
  if (b[1] - b[0] > BOX || b[3] - b[2] > BOX) [w.box, w.boxT] = [[w.x, w.x, w.y, w.y], w.t];
  if (w.still > STILL_T || (!w.pipe && w.t - w.boxT > BOX_T) || w.t > T_MAX || w.loops.some((n) => n > LOOPS)) end(w, "stuck");
}

/* ───── けっか ───── */

/** ほし（カップに 入って ★、すずを はんぶん 以上で ★★、ぜんぶで ★★★） */
export const starsOf = (c: Course, rung: number) => (c.bells.length ? 1 + (rung * 2 >= c.bells.length ? 1 : 0) + (rung === c.bells.length ? 1 : 0) : 3);
/** メロディの 順に なったか */
export const tuneOk = (c: Course, order: readonly number[]) => !!c.tune && c.tune.order.every((b, i) => order[i] === b);
/** さいごまで（node の 確かめ・画面の「答えを 見る」用） */
export function simulate(c: Course, planks: readonly Plank[]) {
  const w = newWorld(c, planks);
  launch(w);
  while (w.state === "run") step(w);
  const rung = w.lit.filter(Boolean).length;
  return { state: w.state, t: w.t, x: w.x, y: w.y, order: w.order, rung, stars: w.state === "goal" ? starsOf(c, rung) : 0, tune: w.state === "goal" && tuneOk(c, w.order) };
}
/** 答えの さかみち（トレーの 順） */
export const refPlanks = (c: Course): Plank[] => c.ref.map(([x, y, a], i) => ({ x, y, a, len: c.planks[i] }));
