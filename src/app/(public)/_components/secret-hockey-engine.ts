/*
 * しろと ホッケー（secret-hockey.tsx）の うごきと、しろの 考え。画面の ことは なにも 知らない（node でも そのまま 読みこめる。強さの 調整は .work/agent-hockey/sim.mjs）
 * - 単位は「マス」（台は 120 × 180。y は 下むき）。1/240 秒ずつ すすめる＝60 Hz の 画面でも 120 Hz でも 同じ うごき
 * - 0 は 下（あなた・したの 人）、1 は 上（しろ・うえの 人）。マレットは ゆび（しろは 考えた 所）へ ばねで ついていく。はやさに 上限・じぶんの 半分から 出ない
 * - パックは マレットの はやさも のせて はね返る（スマッシュ）・かべで はね返る・少し まさつ・はやさに 上限。
 *   1 歩で すすむのは 半径より ずっと 小さい（すりぬけない）。マレットと かべに はさまったら、マレットの ほうを もどす
 * - すみ・はしで 止まった パックは、そっと その 半分の まん中へ おしだす。ゴールの 口で 止まりかけたら、ころんと 入る
 */

export const W = 120;
export const H = 180;
/** パック・マレットの 半径 */
export const PR = 6.5;
export const MR = 11;
/** ゴールの 口（x がこの あいだ） */
export const GX0 = 31;
export const GX1 = 89;
/** 1 歩の 時間（秒）・パックの いちばんの はやさ・何点で かち・人の マレットの いちばんの はやさ */
export const DT = 1 / 240;
export const VMAX = 400;
export const WIN = 5;
export const HAND = 720;
/** まさつ（1 秒に へる わりあい と へる はやさ）・はね返り（かべ・マレット）・マレットの ばね */
const [FRIC, DECEL, E_WALL, E_HIT, SPRING] = [0.2, 4, 0.86, 0.8, 48];
const POSTS = [[GX0, 0], [GX1, 0], [GX0, H], [GX1, H]] as const;

export type Side = 0 | 1;
/** e：パックの はね返り（しろの やさしい・ふつうは やわらかく うけとめる） */
export type Mallet = { x: number; y: number; vx: number; vy: number; tx: number; ty: number; max: number; e: number };
export type Puck = { x: number; y: number; vx: number; vy: number; on: boolean };
export type Ev =
  | { k: "hit"; s: Side; v: number; x: number; y: number }
  | { k: "wall"; v: number; x: number; y: number; side: boolean }
  | { k: "post"; v: number; x: number; y: number }
  /** by：入れた 人（bank：さいごに うった 人が、よこの かべに 当てて 入れた） */
  | { k: "goal"; by: Side; bank: boolean }
  | { k: "nudge" };
/**
 * うで（しろ・ためしの 人）。think：考えなおす 間（秒）・react：相手が うってから 気づくまで（秒）・speed：うごく はやさ・hit：うつ はやさ・
 * err：よみの ずれ（マス。はやい パック・かべに 当たる パックほど ずれる）・aim：ねらいの ずれ（ラジアン）・home：まつ 所（じぶんの ゴールから）・
 * shoot：ゴールを ねらう わりあい（ほかは 相手の 半分の よこの かべへ かえす）・bank：かべに 当てて ねらう わりあい・
 * lazy：ぼんやりする わりあい（考える たび。roam なら よそへ ふらっと いく）・lead：うごく パックの 先を よむ・soft：うけたときの はね返り・chase：まっすぐ パックへ（小さい 子の まね）
 */
export type Arm = {
  think: number;
  react: number;
  speed: number;
  hit: number;
  err: number;
  aim: number;
  home: number;
  shoot: number;
  bank: number;
  lazy: number;
  lead: number;
  soft?: number;
  roam?: boolean;
  chase?: boolean;
};
/** seen：気づいた 相手の 1 球（その 時）・e：その 1 球の よみの ずれ（-2〜2 くらい） */
export type Brain = { arm: Arm; rnd: () => number; next: number; wait: number; nap: number; seen: number; e: number };
/** last：さいごに うった 人・hits：この 1 点で うった 数（色）・banks：うってから よこの かべに 当たった 数・still：止まっている 時間・touch：さいごに ふれた 時・hitT：さいごに うった 時 */
export type World = {
  p: Puck;
  m: [Mallet, Mallet];
  ev: Ev[];
  last: Side | -1;
  hits: number;
  banks: number;
  still: number;
  t: number;
  brain: [Brain | null, Brain | null];
  touch: [number, number];
  hitT: number;
};

export type Level = "easy" | "normal" | "hard";
export const LEVELS: readonly Level[] = ["easy", "normal", "hard"];
/** しろの つよさ（やさしいは 6 さいの 子が かてる・つよいは おとなが がんばると かてる。.work/agent-hockey/sim.mjs） */
export const ARMS: Record<Level, Arm> = {
  easy: { think: 0.34, react: 0.45, speed: 75, hit: 55, err: 14, aim: 0.5, home: 26, shoot: 0.1, bank: 0, lazy: 0.12, lead: 0, soft: 0.45, roam: true },
  normal: { think: 0.15, react: 0.26, speed: 150, hit: 100, err: 7, aim: 0.2, home: 26, shoot: 0.6, bank: 0.12, lazy: 0.015, lead: 0.5, soft: 0.6, roam: true },
  hard: { think: 0.1, react: 0.22, speed: 200, hit: 210, err: 4.5, aim: 0.1, home: 26, shoot: 1, bank: 0.3, lazy: 0, lead: 1 },
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** マレットが いられる 所（じぶんの 半分。マレットの はしが まん中の 線まで） */
export function inHalf(s: Side, x: number, y: number): [number, number] {
  return [clamp(x, MR, W - MR), s ? clamp(y, MR, H / 2 - MR) : clamp(y, H / 2 + MR, H - MR)];
}
export const brain = (arm: Arm, rnd: () => number): Brain => ({ arm, rnd, next: 0, wait: 0, nap: 0, seen: -1, e: 0 });
/** s を brain に まかせる（null：人が うごかす） */
export function setBrain(w: World, s: Side, b: Brain | null) {
  w.brain[s] = b;
  Object.assign(w.m[s], { e: b?.arm.soft ?? E_HIT, max: b ? b.arm.speed : HAND });
}

export function newWorld(): World {
  const m = (s: Side): Mallet => ({ x: W / 2, y: s ? 22 : H - 22, vx: 0, vy: 0, tx: W / 2, ty: s ? 22 : H - 22, max: HAND, e: E_HIT });
  const w: World = { p: { x: W / 2, y: 0, vx: 0, vy: 0, on: true }, m: [m(0), m(1)], ev: [], last: -1, hits: 0, banks: 0, still: 0, t: 0, brain: [null, null], touch: [-9, -9], hitT: -9 };
  serve(w, 0);
  return w;
}

/** s の 半分の まん中に パックを おく（マレットと かさならない 所）。しろは 少し まってから うつ */
export function serve(w: World, s: Side) {
  const y = s ? H * 0.27 : H * 0.73;
  const x = [0, -28, 28, -42, 42].map((d) => W / 2 + d).find((x) => w.m.every((m) => Math.hypot(m.x - x, m.y - y) > PR + MR + 3)) ?? W / 2;
  Object.assign(w.p, { x, y, vx: 0, vy: 0, on: true });
  Object.assign(w, { last: -1, hits: 0, banks: 0, still: 0 });
  const b = w.brain[s];
  if (b) b.wait = w.t + 0.45 + b.arm.think * 3;
}

/** 1 歩 すすめる */
export function step(w: World) {
  w.t += DT;
  think(w, 0);
  think(w, 1);
  for (const s of [0, 1] as const) {
    const m = w.m[s];
    const [tx, ty] = inHalf(s, m.tx, m.ty);
    let [vx, vy] = [(tx - m.x) * SPRING, (ty - m.y) * SPRING];
    const sp = Math.hypot(vx, vy);
    if (sp > m.max) [vx, vy] = [(vx * m.max) / sp, (vy * m.max) / sp];
    const [x, y] = inHalf(s, m.x + vx * DT, m.y + vy * DT);
    Object.assign(m, { vx: (x - m.x) / DT, vy: (y - m.y) / DT, x, y });
  }
  const p = w.p;
  if (!p.on) return;
  let sp = Math.hypot(p.vx, p.vy);
  if (sp > 0) {
    const k = Math.max(0, sp * (1 - FRIC * DT) - DECEL * DT) / sp;
    [p.vx, p.vy] = [p.vx * k, p.vy * k];
  }
  // ゴールの 口に はみだしたら、ころんと 入る
  if (p.x > GX0 && p.x < GX1 && (p.y < PR || p.y > H - PR)) p.vy += (p.y < PR ? -90 : 90) * DT;
  p.x += p.vx * DT;
  p.y += p.vy * DT;
  hit(w, 0);
  hit(w, 1);
  walls(w);
  unpin(w, 0);
  unpin(w, 1);
  sp = Math.hypot(p.vx, p.vy);
  if (sp > VMAX) [p.vx, p.vy] = [(p.vx * VMAX) / sp, (p.vy * VMAX) / sp];
  // ゴール（まん中が 線を こえた。口の ほかは かべで こえられない）
  if (p.y > H || p.y < 0) {
    const by: Side = p.y < 0 ? 0 : 1;
    p.on = false;
    w.ev.push({ k: "goal", by, bank: w.last === by && w.banks > 0 });
    return;
  }
  // 止まった ままに しない（すみは すぐ、ほかは 3 秒。その 半分の まん中の 近くなら そのまま）
  w.still = sp < 12 ? w.still + DT : 0;
  const cy = p.y < H / 2 ? H / 4 : (3 * H) / 4;
  const far = Math.hypot(p.x - W / 2, p.y - cy);
  const corner = (p.x < PR + 9 || p.x > W - PR - 9) && (p.y < PR + 12 || p.y > H - PR - 12);
  if (far > 16 && w.still > (corner ? 0.7 : 3)) {
    [p.vx, p.vy, w.still] = [((W / 2 - p.x) / far) * 60, ((cy - p.y) / far) * 60, 0];
    w.ev.push({ k: "nudge" });
  }
}

/** マレット s と パック（マレットは うごかない かべと 同じ。マレットの はやさが のる） */
function hit(w: World, s: Side) {
  const [p, m] = [w.p, w.m[s]];
  const R = PR + MR;
  let [dx, dy] = [p.x - m.x, p.y - m.y];
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2);
  [dx, dy] = d > 1e-6 ? [dx / d, dy / d] : [0, s ? 1 : -1];
  [p.x, p.y] = [m.x + dx * R, m.y + dy * R];
  const vn = (p.vx - m.vx) * dx + (p.vy - m.vy) * dy;
  if (vn >= 0) return;
  p.vx -= (1 + m.e) * vn * dx;
  p.vy -= (1 + m.e) * vn * dy;
  // うった（ふれた ままの あいだ・2 つの マレットに はさまれて ぶるぶる する あいだは 数えない）
  if (-vn > 12 && w.t - w.touch[s] > 0.06 && w.t - w.hitT > 0.05) {
    [w.hits, w.last, w.banks, w.hitT] = [w.hits + 1, s, 0, w.t];
    w.ev.push({ k: "hit", s, v: -vn, x: m.x + dx * MR, y: m.y + dy * MR });
  }
  w.touch[s] = w.t;
}

function walls(w: World) {
  const p = w.p;
  if (p.x < PR || p.x > W - PR) {
    const lo = p.x < PR;
    p.x = lo ? PR : W - PR;
    if (lo ? p.vx < 0 : p.vx > 0) {
      w.ev.push({ k: "wall", v: Math.abs(p.vx), x: lo ? 0 : W, y: p.y, side: true });
      p.vx *= -E_WALL;
      if (w.last >= 0) w.banks++;
    }
  }
  if ((p.y < PR || p.y > H - PR) && (p.x <= GX0 || p.x >= GX1)) {
    const lo = p.y < PR;
    p.y = lo ? PR : H - PR;
    if (lo ? p.vy < 0 : p.vy > 0) {
      w.ev.push({ k: "wall", v: Math.abs(p.vy), x: p.x, y: lo ? 0 : H, side: false });
      p.vy *= -E_WALL;
    }
  }
  // ゴールの はしら（点）
  for (const [qx, qy] of POSTS) {
    let [dx, dy] = [p.x - qx, p.y - qy];
    const d = Math.hypot(dx, dy);
    if (d >= PR || d < 1e-6) continue;
    [dx, dy] = [dx / d, dy / d];
    [p.x, p.y] = [qx + dx * PR, qy + dy * PR];
    const vn = p.vx * dx + p.vy * dy;
    if (vn < 0) {
      p.vx -= (1 + E_WALL) * vn * dx;
      p.vy -= (1 + E_WALL) * vn * dy;
      w.ev.push({ k: "post", v: -vn, x: qx, y: qy });
    }
  }
}

/** かべに おされて、マレットに めりこんだ ままなら、マレットを もどす（はさんで つぶさない） */
function unpin(w: World, s: Side) {
  const [p, m] = [w.p, w.m[s]];
  const [dx, dy] = [m.x - p.x, m.y - p.y];
  const d = Math.hypot(dx, dy);
  const R = PR + MR;
  if (d >= R - 0.01 || d < 1e-6) return;
  const [x, y] = inHalf(s, p.x + (dx / d) * R, p.y + (dy / d) * R);
  Object.assign(m, { x, y, vx: 0, vy: 0 });
}

/** (px, py) から (vx, vy) で すすむ パックが、y = ly を とおる x・よこの かべに 当たる 数・かかる 秒（とどかない ときは t = -1） */
export function reach(px: number, py: number, vx: number, vy: number, ly: number): [number, number, number] {
  const t = (ly - py) / vy;
  if (!(t > 0) || t > 3) return [px, 0, -1];
  const span = W - 2 * PR;
  const u = px - PR + vx * t;
  const n = Math.floor(u / span);
  const x = u - n * span;
  return [PR + (n % 2 ? span - x : x), Math.abs(n), t];
}

/**
 * s を うごかす 考え（brain が ある ときだけ。think 秒ごとに 考えなおす）。じぶんの ゴールを 上に した 向きで 考える
 * - 相手が うったら、react 秒 たってから 気づく。その 1 球の よみの ずれ e を きめる（はやい・かべに 当たる・遠い ほど 大きい）
 * - パックが 相手の 半分：ゴールの まえで まつ（こっちへ くるなら、くる 所を よむ）
 * - こっちへ はやく くる：くる 所で ふせぐ ／ はやく 出ていく：まつ
 * - こっちの 半分で ゆっくり：パックの うしろ（ゴールがわ）へ まわって、相手の ゴールへ うつ（ときどき かべに 当てて）
 */
function think(w: World, s: Side) {
  const b = w.brain[s];
  if (!b || w.t < b.next) return;
  const { arm: A, rnd: r } = b;
  const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  b.next = w.t + A.think * (0.7 + 0.6 * r());
  const [m, p] = [w.m[s], w.p];
  const L = (y: number) => (s ? y : H - y);
  const go = (x: number, y: number, max: number) => void Object.assign(m, { tx: x, ty: L(y), max });
  if (!p.on || w.t < b.wait) return go(W / 2, A.home, A.speed * 0.7);
  if (w.last === 1 - s && b.seen !== w.hitT) {
    if (w.t < w.hitT + A.react) return void (b.next = w.hitT + A.react);
    [b.seen, b.e] = [w.hitT, clamp(g(), -2.2, 2.2)];
  }
  if (w.t < b.nap) return;
  if (r() < A.lazy) {
    b.nap = w.t + 0.35 + 0.5 * r();
    if (A.roam) go(MR + r() * (W - 2 * MR), MR + r() * (H / 2 - 2 * MR), A.speed * 0.6);
    return;
  }
  const [px, py, vx, vy] = [p.x, L(p.y), p.vx, s ? p.vy : -p.vy];
  const my = L(m.y);
  const sp = Math.hypot(vx, vy);
  const guard = (x: number) => clamp(x, GX0 - 6, GX1 + 6);
  const block = () => {
    const [x, n, t] = reach(px, py, vx, vy, A.home);
    return guard(x + b.e * A.err * (0.5 + sp / 200) * (1 + n) * clamp(t / 0.35, 0.3, 1));
  };
  if (py > H / 2 + PR) return go(vy < -30 ? block() : guard(W / 2 + (px - W / 2) * 0.5), A.home, A.speed);
  if (vy < -45 && py > my + 2) return go(block(), A.home, A.speed);
  if (vy > 70) return go(W / 2 + (px - W / 2) * 0.5, A.home, A.speed);
  if (A.chase) return go(px + g() * A.err, py + g() * A.err * 0.5, A.hit);
  // うつ：ねらう 所（相手の ゴール。ときどき むこうの かべに 当てて）
  const lead = A.lead * Math.min(0.3, Math.hypot(m.x - px, my - py) / A.speed);
  const [qx, qy] = [px + vx * lead, py + vy * lead];
  const shoot = r() < A.shoot;
  let gx = shoot ? W / 2 + (r() * 2 - 1) * (GX1 - GX0) * 0.32 : r() < 0.5 ? PR : W - PR;
  if (shoot && r() < A.bank) gx = qx < W / 2 ? 2 * (W - PR) - gx : 2 * PR - gx;
  const a = Math.atan2((shoot ? H + 6 : H * 0.62) - qy, gx - qx) + g() * A.aim;
  let [ux, uy] = [Math.cos(a), Math.sin(a)];
  const back = MR + PR + 2;
  // ゴールの 線に ちかすぎて うしろに 立てない：よこから まん中へ はたく
  if (qy - uy * back < MR + 1) [ux, uy] = [qx < W / 2 ? 0.94 : -0.94, 0.34];
  let [bx, by] = [qx - ux * back, qy - uy * back];
  // うしろが かべ：いられる 所から うつ（じぶんの ゴールの ほうへ はたくなら、うたずに まつ。すみの パックは そっと おしだされる）
  const [cx, cy] = [clamp(bx, MR, W - MR), clamp(by, MR, H / 2 - MR)];
  if (cx !== bx || cy !== by) {
    const d = Math.hypot(qx - cx, qy - cy) || 1;
    [bx, by, ux, uy] = [cx, cy, (qx - cx) / d, (qy - cy) / d];
    if (uy < 0.1) return go(guard(W / 2 + (qx - W / 2) * 0.5), A.home, A.speed);
  }
  const [ex, ey] = [bx - m.x, by - my];
  const el = Math.hypot(ex, ey);
  if (el > 4) {
    // まっすぐ いくと パックに ぶつかる：パックの よこを まわる
    const k = clamp(((qx - m.x) * ex + (qy - my) * ey) / (el * el), 0, 1);
    let [nx, ny] = [m.x + ex * k - qx, my + ey * k - qy];
    const nd = Math.hypot(nx, ny);
    const R = MR + PR + 2;
    if (nd >= R) return go(bx, by, A.speed);
    [nx, ny] = nd > 0.5 ? [nx / nd, ny / nd] : [-ey / el, ex / el];
    let [vx2, vy2] = [qx + nx * (R + 4), qy + ny * (R + 4)];
    if (vx2 < MR || vx2 > W - MR || vy2 < MR || vy2 > H / 2 - MR) [vx2, vy2] = [qx - nx * (R + 4), qy - ny * (R + 4)];
    return go(vx2, vy2, A.speed);
  }
  b.next = w.t + 0.2;
  go(qx + ux * 26, qy + uy * 26, A.hit);
}
