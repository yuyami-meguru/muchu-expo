/*
 * 白紙ピンボール（secret-pinball.tsx）の うごきと きまり。画面のことは なにも知らない（node からも そのまま 読みこめる。確かめ：.work/agent-pinball/）
 * - 単位は「マス」（台は 180 × 280。y は下向き）。角度はラジアン
 * - 1/240 秒ずつ、中で 4 回に分けて進める。1 回に進むのは 1 マスより短いので、うすい壁も すりぬけない。いつも同じ結果（でたらめは使わない）
 * - 玉は 3 こ。台に出てから 5 秒は ボールセーブ（1 こに 1 回。落ちても もどってくる）。3 秒 ほとんど うごかなかったら、そっと おす
 * - バンパー（8 色）は 当たると 光って、そのまま 光りつづける（1 回の遊びのあいだ）。8 色 ぜんぶで 10,000 点
 */

export const [W, H, R] = [180, 280, 4];
export const DT = 1 / 240;
const SUB = 4;
/** 重さ（マス/秒²）・いちばん速い・はっしゃの速さ（強さ 0 と 1）・ボールセーブ（秒）・つぎの玉まで（秒） */
const [G, VMAX, V0, V1, SAVE, NEXT] = [300, 720, 260, 560, 5, 1.1];
/** フリッパー：長さ・回る速さ（上げる・下ろす。ラジアン/秒）・根もとと 先の太さ（半径） */
export const [FL, W_UP, W_DOWN, FR0, FR1] = [28, 24, 14, 4.5, 2.5];
/** バンパー・スリングショット・しろが はじく強さ（マス/秒） */
const [KICK_B, KICK_S, KICK_SHIRO] = [210, 250, 90];

export type Pt = readonly [number, number];
/** 上の まるい 天井（まん中 90, 88・半径 86）。左 (4, 88) から 右 (176, 88) まで */
const arc = (n: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => [90 + 86 * Math.cos(Math.PI * (1 - i / n)), 88 - 86 * Math.sin(Math.PI * (1 - i / n))]);
/** 台のふち（左下の 案内 → 左の壁（こぶ）→ 天井 → 右の壁 → はっしゃ台 → はっしゃの道の しきり） */
export const OUTER: readonly Pt[] = [[4, 200], [4, 124], [12, 112], [4, 100], ...arc(24), [176, 262], [160, 262], [160, 100]];
/** フリッパーへの 案内（根もとの 少し上を 通る）と、フリッパーの下の 落ちる道の かべ（左・右） */
export const GUIDES: readonly (readonly Pt[])[] = [[[4, 200], [46, 236]], [[160, 200], [118, 236]]];
export const DRAINS: readonly (readonly Pt[])[] = [[[46, 247], [46, 300]], [[118, 247], [118, 300]]];
/** スリングショット（三角。2 つめ → 0 つめ の辺が ゴムで、はじく）。右は 左を 82 の線で うつしたもの */
const mirror = (p: Pt): Pt => [164 - p[0], p[1]];
const SL: readonly Pt[] = [[20, 176], [20, 198], [36, 210]];
export const SLINGS: readonly (readonly Pt[])[] = [SL, SL.map(mirror)];
/** はっしゃの道の 出口の ふた（上からは 通さない）。玉が はっしゃを まつ所 */
export const GATE: readonly Pt[] = [[160, 100], [176, 92]];
export const BALL0: Pt = [168, 257];
/** 8 色の バンパー（しろを かこむ 輪。赤が いちばん上で、右回りに ドレミ…）・半径 */
export const RING = [82, 92, 44] as const;
export const BUMPERS: readonly Pt[] = Array.from({ length: 8 }, (_, i) => [RING[0] + RING[2] * Math.cos(-Math.PI / 2 + (i * Math.PI) / 4), RING[1] + RING[2] * Math.sin(-Math.PI / 2 + (i * Math.PI) / 4)]);
export const BR = 8;
/** まん中の しろ（x, y, 半径） */
export const SHIRO = [82, 92, 7] as const;
/** たおれる的「し」「ろ」「！」（左はし x・まん中 y。横 12・たて 8） */
export const TARGETS: readonly Pt[] = [[58, 25], [76, 25], [94, 25]];
/** フリッパー（根もと・下ろした向き・上げた向き） */
export const FLIPS = [
  { x: 48, y: 244, rest: 0.55, up: -0.5 },
  { x: 116, y: 244, rest: Math.PI - 0.55, up: Math.PI + 0.5 },
] as const;

type Seg = { ax: number; ay: number; ux: number; uy: number; nx: number; ny: number; len: number; e: number; kick: number; s: number; one: boolean; box: readonly number[] };
function segs(pts: readonly Pt[], e: number, kick = 0, s = -1, one = false): Seg[] {
  return pts.slice(1).map(([bx, by], i) => {
    const [ax, ay] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
    const m = R + 2;
    return { ax, ay, ux, uy, nx: uy, ny: -ux, len, e, kick, s, one, box: [Math.min(ax, bx) - m, Math.max(ax, bx) + m, Math.min(ay, by) - m, Math.max(ay, by) + m] };
  });
}
const SEGS: readonly Seg[] = [
  ...segs(OUTER, 0.45),
  ...[...GUIDES, ...DRAINS].flatMap((g) => segs(g, 0.45)),
  ...SLINGS.flatMap((t, s) => [...segs(t, 0.45), ...segs([t[2], t[0]], 0.6, KICK_S, s)]),
  ...segs(GATE, 0.3, 0, -1, true),
];

export type Ev =
  | { k: "bump"; i: number; first: boolean }
  | { k: "sling"; s: number }
  | { k: "drop"; i: number; all: boolean }
  | { k: "shiro" | "all8" | "up" | "launch" | "enter" | "back" | "save" | "drain" | "over" | "ready" | "nudge" };
/**
 * mode：ready はっしゃを まつ・live ころがっている・wait つぎの玉を まつ・over おしまい。
 * lit：光った バンパー・up：立っている的（reset に 立てなおす）・save：ボールセーブの おわり（saved：もう使った）。
 * fa・fw：フリッパーの向きと 回る速さ・spin：しろの かたむき・cool：はじいた時刻（バンパー 8・スリング 2・しろ）・box・boxT：うごかないかを見る わく
 */
export type World = {
  t: number; mode: "ready" | "live" | "wait" | "over"; x: number; y: number; vx: number; vy: number; px: number; py: number; roll: number;
  balls: number; score: number; lit: boolean[]; all8: boolean; up: boolean[]; reset: number; save: number; saved: boolean; inField: boolean;
  fa: number[]; fw: number[]; spin: number; spinV: number; cool: number[]; kicks: number; box: number[]; boxT: number; waitT: number; ev: Ev[];
};

export function newGame(): World {
  return {
    t: 0, mode: "ready", x: BALL0[0], y: BALL0[1], vx: 0, vy: 0, px: BALL0[0], py: BALL0[1], roll: 0,
    balls: 3, score: 0, lit: Array(8).fill(false), all8: false, up: [true, true, true], reset: 0, save: 0, saved: false, inField: false,
    fa: FLIPS.map((f) => f.rest), fw: [0, 0], spin: 0, spinV: 0, cool: Array(11).fill(-9), kicks: 0, box: [0, 0, 0, 0], boxT: 0, waitT: 0, ev: [],
  };
}

/** はっしゃ（強さ 0〜1）。はっしゃを まっているときだけ */
export function launch(w: World, p: number) {
  if (w.mode !== "ready") return false;
  Object.assign(w, { mode: "live", vx: 0, vy: -(V0 + (V1 - V0) * Math.min(1, Math.max(0, p))), box: [w.x, w.x, w.y, w.y], boxT: w.t });
  w.ev.push({ k: "launch" });
  return true;
}

function toReady(w: World, k: "back" | "save" | "ready") {
  Object.assign(w, { mode: "ready", x: BALL0[0], y: BALL0[1], vx: 0, vy: 0, inField: false, save: 0 });
  w.ev.push({ k });
}

/** n の向きの面で はね返る（面は sv で うごいている）。kick：はなれる速さを これ以上に。ぶつかった速さを返す */
function resolve(w: World, nx: number, ny: number, pen: number, e: number, kick = 0, svx = 0, svy = 0) {
  w.x += nx * pen;
  w.y += ny * pen;
  const vn = (w.vx - svx) * nx + (w.vy - svy) * ny;
  // ゆっくり ふれたときは はねない（止まれるように）
  const j = vn < 0 ? -(1 + (vn > -20 ? 0 : e)) * vn : 0;
  [w.vx, w.vy] = [w.vx + j * nx, w.vy + j * ny];
  if (kick) {
    const out = (w.vx - svx) * nx + (w.vy - svy) * ny;
    if (out < kick) [w.vx, w.vy] = [w.vx + (kick - out) * nx, w.vy + (kick - out) * ny];
    // ほんの少し 向きを ずらす（同じ所を まっすぐ 行ったり来たり しないように。いつも同じ ずらし方）
    const a = (w.kicks++ % 2 ? 1 : -1) * 0.03;
    [w.vx, w.vy] = [w.vx * Math.cos(a) - w.vy * Math.sin(a), w.vx * Math.sin(a) + w.vy * Math.cos(a)];
  }
  return -vn;
}

/** まるい物（中心・半径）に ぶつかったときの 向きと めりこみ（ぶつかっていなければ null） */
function touch(w: World, cx: number, cy: number, rr: number) {
  const [dx, dy] = [w.x - cx, w.y - cy];
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2);
  return d > 1e-6 ? ([dx / d, dy / d, rr - d] as const) : ([0, -1, rr] as const);
}

function hitSeg(w: World, s: Seg) {
  if (w.x < s.box[0] || w.x > s.box[1] || w.y < s.box[2] || w.y > s.box[3]) return false;
  if (s.one) {
    // 上からだけ（前の場所が 線の上なら、下へは 通さない）
    const sd = (w.x - s.ax) * s.nx + (w.y - s.ay) * s.ny;
    const t = (w.x - s.ax) * s.ux + (w.y - s.ay) * s.uy;
    if ((w.px - s.ax) * s.nx + (w.py - s.ay) * s.ny < 0 || sd >= R + 1 || t < 0 || t > s.len) return false;
    resolve(w, s.nx, s.ny, R + 1 - sd, s.e);
    return true;
  }
  const t = Math.min(s.len, Math.max(0, (w.x - s.ax) * s.ux + (w.y - s.ay) * s.uy));
  const h = touch(w, s.ax + s.ux * t, s.ay + s.uy * t, R + 1);
  if (!h) return false;
  const ok = s.kick > 0 && w.t - w.cool[8 + s.s] > 0.1;
  if (resolve(w, h[0], h[1], h[2], s.e, ok ? s.kick : 0) > 30 && ok) {
    [w.cool[8 + s.s], w.score] = [w.t, w.score + 10];
    w.ev.push({ k: "sling", s: s.s });
  }
  return true;
}

function hitBumper(w: World, i: number) {
  const h = touch(w, BUMPERS[i][0], BUMPERS[i][1], R + BR);
  if (!h) return false;
  const ok = w.t - w.cool[i] > 0.08;
  resolve(w, h[0], h[1], h[2], 0.8, ok ? KICK_B : 0);
  if (!ok) return true;
  const first = !w.lit[i];
  [w.cool[i], w.lit[i], w.score] = [w.t, true, w.score + (first ? 1000 : 100)];
  w.ev.push({ k: "bump", i, first });
  if (first && !w.all8 && w.lit.every(Boolean)) {
    w.all8 = true;
    w.score += 10000;
    w.ev.push({ k: "all8" });
  }
  return true;
}

function hitShiro(w: World) {
  const h = touch(w, SHIRO[0], SHIRO[1], R + SHIRO[2]);
  if (!h) return false;
  const ok = w.t - w.cool[10] > 0.15;
  // 当たった所と 向きで、回る向きが かわる
  const turn = h[0] * w.vy - h[1] * w.vx;
  const v = resolve(w, h[0], h[1], h[2], 0.6, ok ? KICK_SHIRO : 0);
  if (ok && v > 25) {
    w.cool[10] = w.t;
    w.score += 250;
    w.spinV = (turn >= 0 ? 1 : -1) * Math.min(32, 10 + v / 18);
    w.ev.push({ k: "shiro" });
  }
  return true;
}

/** 的（横 12・たて 8 の まるい はし）。ふれたら たおれる */
function hitTarget(w: World, i: number) {
  const [x, y] = TARGETS[i];
  const h = touch(w, Math.min(x + 8, Math.max(x + 4, w.x)), y, R + 4);
  if (!h) return false;
  resolve(w, h[0], h[1], h[2], 0.4);
  [w.up[i], w.score] = [false, w.score + 500];
  const all = w.up.every((u) => !u);
  if (all) [w.score, w.reset] = [w.score + 3000, w.t + 1.5];
  w.ev.push({ k: "drop", i, all });
  return true;
}

function hitFlipper(w: World, i: number) {
  const f = FLIPS[i];
  const [ux, uy] = [Math.cos(w.fa[i]), Math.sin(w.fa[i])];
  const t = Math.min(FL, Math.max(0, (w.x - f.x) * ux + (w.y - f.y) * uy));
  const [cx, cy] = [f.x + ux * t, f.y + uy * t];
  const h = touch(w, cx, cy, R + FR0 + ((FR1 - FR0) * t) / FL);
  if (!h) return false;
  // フリッパーの その所の 速さを、玉に わたす
  const om = w.fw[i];
  resolve(w, h[0], h[1], h[2], 0.25, 0, -om * (cy - f.y), om * (cx - f.x));
  return true;
}

function flip(w: World, i: number, on: boolean, h: number) {
  const f = FLIPS[i];
  const m = (on ? W_UP : W_DOWN) * h;
  const da = Math.max(-m, Math.min(m, (on ? f.up : f.rest) - w.fa[i]));
  w.fa[i] += da;
  w.fw[i] = da / h;
}

function move(w: World, h: number) {
  w.vy += G * h;
  const sp = Math.hypot(w.vx, w.vy);
  if (sp > VMAX) {
    w.vx *= VMAX / sp;
    w.vy *= VMAX / sp;
  }
  [w.px, w.py] = [w.x, w.y];
  w.x += w.vx * h;
  w.y += w.vy * h;
  w.roll += Math.min(sp, VMAX) * h;
  // ぶつかる（壁を さいごに。はさまれても、外へは 出さない）
  for (let k = 0; k < 2; k++) {
    let hit = false;
    for (let i = 0; i < 2; i++) hit = hitFlipper(w, i) || hit;
    for (let i = 0; i < 8; i++) hit = hitBumper(w, i) || hit;
    hit = hitShiro(w) || hit;
    for (let i = 0; i < 3; i++) if (w.up[i]) hit = hitTarget(w, i) || hit;
    for (const s of SEGS) hit = hitSeg(w, s) || hit;
    if (!hit) break;
  }
}

/** 玉が 的の ある所に いるか（立てなおす前に みる） */
const onTargets = (w: World) => w.mode === "live" && w.y < 25 + 4 + R + 2 && w.x > 58 - R - 2 && w.x < 106 + R + 2;

/** 1 歩（1/240 秒）。l・r：フリッパーを 押しているか */
export function step(w: World, l: boolean, r: boolean) {
  w.t += DT;
  if (w.spinV) {
    w.spin += w.spinV * DT;
    w.spinV = Math.abs(w.spinV) < 0.4 ? 0 : w.spinV * (1 - 2.4 * DT);
  }
  if (w.reset && w.t >= w.reset && !onTargets(w)) {
    [w.up, w.reset] = [[true, true, true], 0];
    w.ev.push({ k: "up" });
  }
  if (w.mode === "wait" && w.t >= w.waitT) toReady(w, "ready");
  const h = DT / SUB;
  for (let s = 0; s < SUB; s++) {
    flip(w, 0, l, h);
    flip(w, 1, r, h);
    if (w.mode === "live") move(w, h);
  }
  if (w.mode !== "live") return;
  // へんな所へ 行ってしまったら（ないはず）、はっしゃ台へ
  if (!Number.isFinite(w.x + w.y + w.vx + w.vy) || w.x < -20 || w.x > W + 20 || w.y < -20) return toReady(w, "back");
  if (!w.inField && w.x < 157) {
    w.inField = true;
    if (!w.saved) w.save = w.t + SAVE;
    w.ev.push({ k: "enter" });
  }
  // はっしゃの道を もどってきた
  if (w.x > 160 && w.y >= 253 && w.vy >= 0) return toReady(w, "back");
  if (w.y > H + R) {
    if (w.t < w.save) {
      w.saved = true;
      return toReady(w, "save");
    }
    w.balls--;
    w.saved = false;
    w.ev.push({ k: "drain" });
    if (w.balls > 0) Object.assign(w, { mode: "wait", waitT: w.t + NEXT });
    else {
      w.mode = "over";
      w.ev.push({ k: "over" });
    }
    return;
  }
  // 3 秒 ほとんど うごかない（フリッパーで かかえている ときは べつ）→ そっと おす
  const b = w.box;
  [b[0], b[1], b[2], b[3]] = [Math.min(b[0], w.x), Math.max(b[1], w.x), Math.min(b[2], w.y), Math.max(b[3], w.y)];
  const cradle = (l || r) && w.y > 214 && w.y < 252 && (w.x < 64 || w.x > 100);
  if (cradle || b[1] - b[0] > 16 || b[3] - b[2] > 16) Object.assign(w, { box: [w.x, w.x, w.y, w.y], boxT: w.t });
  else if (w.t - w.boxT > 3) {
    Object.assign(w, { vx: w.kicks++ % 2 ? 60 : -60, vy: -170, box: [w.x, w.x, w.y, w.y], boxT: w.t });
    w.ev.push({ k: "nudge" });
  }
}
