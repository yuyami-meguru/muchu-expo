/*
 * 紙けんだま（secret-kendama.tsx）の うごきと きまり。画面のことは なにも知らない（node からも そのまま 読みこめる。確かめ：.work/agent-kendama/）
 * - 単位は「マス」（遊ぶ所は 180 × 225。y は下向き）。角度はラジアンで、画面で 時計まわりが ＋
 * - 1/240 秒ずつ 進める（コマの はやさに よらず 同じ うごき。でたらめは 使わない）
 * - けん：指の 行き先（hx, hy）を ばねで 追う。手を はやく うごかすと、はんたいへ 少し ゆれる（ろうそくは 大きく）。
 *   face 1 で さかさ（中皿が 上）。糸の 根もと（皿胴の まん中）を 中心に くるっと まわる
 * - 紙の けん（この遊びの 形）：うで の 左に 大皿・右に 小皿（どちらも 上むき）、上に けんさき、下に 中皿（さかさに すると 上）
 * - 玉：糸（長さ L）より 遠くへは いけない。のる 所には 上から だけ ふれる（下から 来た 玉は、けんの 前を とおる）
 * - ひく（pull）・ポンと 上げる（pop）は、ねらう 所の 少し 上（lift）まで とぶ 速さに する（強さで 高さが かわる）
 * - のる：皿は ふちの 内がわに、ゆっくり（vmax より おそく）。けんさきは まん中 ±4.5 マスで、玉の あなが けんさきを むく（±32 度）
 * - ぶらさがった 玉は、くるっと ねじれて あなの むきが ゆっくり ゆれる（とめけんは、あなが 下を むいた ときに ひく）
 */

export const [W, H, R, L, G] = [180, 225, 9, 76, 640] as const;
export const DT = 1 / 240;
/** つくえ（玉の 下の はし が とまる 高さ） */
export const FLOOR = 214;
/** けん（糸の 根もと）が 行ける 所（左・右・上・下）と、はじめの 所 */
export const AREA = [30, 150, 70, 148] as const;
export const HOME = [92, 116] as const;
/** のる 所：0 大皿・1 小皿・2 中皿・3 けんさき */
export type Target = 0 | 1 | 2 | 3;
/** 皿（けんの 中の 位置・ふちの 高さ・ふちの 半はば・しずむ 深さ・のれる はば・のれる 速さ・下むき・こぼれる ずれ・もどる 強さ） */
type Cup = { x: number; rim: number; hw: number; sink: number; tol: number; vmax: number; down: boolean; out: number; k: number };
export const CUPS: readonly Cup[] = [
  { x: -25, rim: -16, hw: 13, sink: 4, tol: 11.5, vmax: 300, down: false, out: 9, k: 70 },
  { x: 25, rim: -14.5, hw: 9, sink: 2.5, tol: 6.5, vmax: 235, down: false, out: 5, k: 90 },
  { x: 0, rim: 44, hw: 11, sink: 3, tol: 8.5, vmax: 255, down: true, out: 6.5, k: 80 },
];
/** けんさきの 先（けんの 中の y）・のれる はば・速さ・あなの むきの ずれ（ラジアン） */
export const TIP = -37;
const SPIKE = { tol: 4.5, vmax: 250, hole: 0.56 };
/** ろうそく：中皿に この 速さより そっと */
export const SOFT = 125;
/** のる 所に ふれはじめる 高さ（玉の まん中。糸の 根もとから。その 所が 上を むいた けんで） */
const CONTACT = [-25, -23.5, -53, -45.5];

export type Ev =
  | { k: "pull" | "pop" | "miss" | "fall" | "turn" }
  | { k: "catch"; t: Target; v: number; from: number; swing: number }
  | { k: "bonk" | "rim"; t: Target; v: number; hole?: boolean }
  | { k: "tug" | "floor"; v: number };

export type World = {
  /** 手の 行き先・けんの 位置・速さ・加速 */
  hx: number; hy: number; kx: number; ky: number; kvx: number; kvy: number; kax: number; kay: number;
  /** さかさ（1）・まわった 角度と その 行き先・回る 速さ・ゆれ・ゆれの 速さ・ゆれやすさ（ろうそくは 大きく） */
  face: 0 | 1; rot: number; rotTo: number; rv: number; tilt: number; tv: number; sway: number;
  /** 玉：位置・速さ・あなの むき（0 で 下）・回る 速さ・ぶらさがった ときの ねじれ */
  x: number; y: number; vx: number; vy: number; psi: number; spin: number; tw: number; twv: number;
  /** free：糸の 先で うごく・sit：のっている（on の 上。s は 皿の 中の ずれ）。air：ひいて（ポンと 上げて）とんでいる */
  mode: "free" | "sit"; air: boolean; on: Target; s: number; sv: number;
  /** とびはじめた 所（-1 は ぶらさがりから）・そのときの 玉の よこの ずれ（ふりけん） */
  from: number; swing: number;
  ev: Ev[];
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** 点を a だけ まわす */
export const turn = (x: number, y: number, a: number): [number, number] => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [c * x - s * y, s * x + c * y];
};
export const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** けんの いまの 角度（まわった ＋ ゆれ） */
export const angleOf = (w: World) => w.rot + w.tilt;
const lift = (p: number) => 10 + 48 * clamp(p, 0, 1);
/** とぶ 玉の いちばん 上（ねらう 所の lift 上。糸が ぴんと なる 高さ と 遊ぶ所の 上より 下。dx は 根もとからの よこの ずれ） */
const apexOf = (w: World, t: Target, up: number, dx: number) => Math.max(6, w.hy - Math.sqrt(Math.max(0, (L - 5) ** 2 - dx * dx)), w.hy + CONTACT[t] - up);

export function newWorld(): World {
  const [kx, ky] = HOME;
  return {
    hx: kx, hy: ky, kx, ky, kvx: 0, kvy: 0, kax: 0, kay: 0, face: 0, rot: 0, rotTo: 0, rv: 0, tilt: 0, tv: 0, sway: 1,
    x: kx, y: ky + L, vx: 0, vy: 0, psi: 0.9, spin: 0, tw: 0.9, twv: 0, mode: "free", air: false, on: 0, s: 0, sv: 0, from: -1, swing: 0, ev: [],
  };
}

/** のった 玉の まん中（けんの 中の 位置） */
export function seatOf(t: Target): [number, number] {
  if (t === 3) return [0, TIP + 3];
  const c = CUPS[t];
  return [c.x, c.down ? c.rim + R - c.sink : c.rim - R + c.sink];
}
/** ねらう 所が 上に なる けんの むき */
export const faceOf = (t: Target): 0 | 1 => (t === 2 ? 1 : 0);
export function setFace(w: World, f: 0 | 1) {
  if (f === w.face) return;
  w.face = f;
  w.rotTo += Math.PI;
  w.ev.push({ k: "turn" });
}

/** ひく（ぶらさがった 玉を、ねらう 所の 上まで）。skew は 指の ななめ（玉が 少し 回る） */
export function pull(w: World, power: number, target: Target, skew = 0): boolean {
  if (w.mode === "sit" || w.air) return false;
  const [dx, dy] = [w.x - w.kx, w.y - w.ky];
  if (dy < 12 || Math.hypot(dx, dy) < L - 22) return false;
  const apex = apexOf(w, target, lift(power), Math.max(Math.abs(dx), target < 2 ? 20 : 0));
  const rise = Math.max(18, w.y - apex);
  w.vy = -Math.sqrt(2 * G * rise);
  // 大皿・小皿は、けんが そのままなら その 皿に おちるように（ゆれの 半分は のこる）。けんさき・中皿は まっすぐ 上
  const T = Math.sqrt((2 * rise) / G) + Math.sqrt((2 * Math.max(4, w.hy + CONTACT[target] - apex)) / G);
  w.vx = w.vx * 0.5 + (target < 2 ? (w.hx + CUPS[target].x - w.x) / T : 0);
  Object.assign(w, { air: true, from: -1, swing: Math.abs(dx), psi: w.tw, spin: w.twv * 0.3 + clamp(skew, -1, 1) * 2.5 });
  w.ev.push({ k: "pull" });
  return true;
}

/** のっている 玉を ポンと 上げる（つぎに ねらう 所の 上まで。けんの むきも かえる）。aim で その 所へ とばす（1 つだけの わざ） */
export function pop(w: World, power: number, target: Target, aim = false): boolean {
  if (w.mode !== "sit") return false;
  setFace(w, faceOf(target));
  const apex = apexOf(w, target, lift(power) * 0.8, Math.abs(w.x - w.hx));
  const rise = Math.max(16, w.y - apex);
  const t = Math.sqrt((2 * rise) / G) + Math.sqrt((2 * Math.max(4, w.hy + CONTACT[target] - apex)) / G);
  const gx = w.hx + (target < 2 ? CUPS[target].x : 0);
  // けんさきへは あなの むきを そのまま（皿の 中では 下むき）。皿へは くるっと 回る
  Object.assign(w, { mode: "free", air: true, from: w.on, swing: 0, vx: aim ? (gx - w.x) / t : w.kvx * 0.5, vy: -Math.sqrt(2 * G * rise), spin: target === 3 ? 0 : w.kvx >= 0 ? 6 : -6, s: 0, sv: 0 });
  w.ev.push({ k: "pop" });
  return true;
}

/** のっている 玉を、そっと おろす（ぶらさがりに もどす） */
export function drop(w: World) {
  if (w.mode !== "sit") return;
  Object.assign(w, { mode: "free", air: false, vx: w.kvx + (w.x < w.kx ? -45 : 45), vy: w.kvy - 50, tw: wrap(w.psi), twv: 0 });
  w.ev.push({ k: "fall" });
}

/** 皿に ふれた（上から）。のる・はねる・ふちに 当たる */
function cup(w: World, i: 0 | 1 | 2, a: number, av: number) {
  const c = CUPS[i];
  const sg = c.down ? -1 : 1;
  const [rx, ry] = [w.x - w.kx, w.y - w.ky];
  const [bx, by] = turn(rx, ry, -a);
  let [u, h] = [(bx - c.x) * sg, (c.rim - by) * sg];
  if (h < 0 || h > R + 2 || Math.abs(u) > c.hw + R) return;
  // けんの その 所の 速さ（うごく ＋ まわる）から 見た 玉の 速さ
  const [sx, sy] = [w.kvx - av * ry, w.kvy + av * rx];
  const [vbx, vby] = turn(w.vx - sx, w.vy - sy, -a);
  let [vu, vh] = [vbx * sg, -vby * sg];
  // 上から おちて くる 玉だけ（下から 来た 玉は、けんの 前を とおる）
  if (vh >= 0) return;
  if (Math.abs(u) <= c.hw - 1) {
    // ふちの 内がわ：いま 入ってきた ときだけ
    if (h > R || h < R + vh * DT - 1.2) return;
    if (-vh <= c.vmax && Math.abs(u) <= c.tol) {
      Object.assign(w, { mode: "sit", on: i, air: false, s: clamp(u, -c.out + 1, c.out - 1), sv: vu * 0.35 });
      w.ev.push({ k: "catch", t: i, v: -vh, from: w.from, swing: w.swing });
      return;
    }
    w.ev.push({ k: "bonk", t: i, v: -vh });
    [vh, vu, h] = [-vh * 0.42, vu * 0.7 + (u < 0 ? -28 : 28), R];
  } else {
    // ふち（はしの 点）に 当たる
    const ex = u - Math.sign(u) * c.hw;
    const d = Math.hypot(ex, h);
    if (d >= R || d < 1e-6) return;
    const [nx, nh] = [ex / d, h / d];
    const vn = vu * nx + vh * nh;
    if (vn >= 0) return;
    if (vn < -30) w.ev.push({ k: "rim", t: i, v: -vn });
    [vu, vh, u, h] = [vu - 1.5 * vn * nx, vh - 1.5 * vn * nh, Math.sign(u) * c.hw + nx * R, nh * R];
  }
  const [px, py] = turn(c.x + u * sg, c.rim - h * sg, a);
  const [qx, qy] = turn(vu * sg, -vh * sg, a);
  Object.assign(w, { x: w.kx + px, y: w.ky + py, vx: qx + sx, vy: qy + sy });
}

/** けんさきに ふれた（上から）。ささる・はじかれる */
function spike(w: World, a: number, av: number) {
  const [rx, ry] = [w.x - w.kx, w.y - w.ky];
  const [u, by] = turn(rx, ry, -a);
  const h = TIP - by;
  const d = Math.hypot(u, h);
  if (h <= 0 || d >= R || d < 1e-6) return;
  const [sx, sy] = [w.kvx - av * ry, w.kvy + av * rx];
  const [vu0, vby] = turn(w.vx - sx, w.vy - sy, -a);
  const [nx, nh] = [u / d, h / d];
  const vn = vu0 * nx - vby * nh;
  if (vby <= 0 || vn >= 0 || d < R + vn * DT - 1.2) return;
  if (Math.abs(u) <= SPIKE.tol && vby <= SPIKE.vmax && Math.abs(wrap(w.psi - a)) <= SPIKE.hole) {
    Object.assign(w, { mode: "sit", on: 3, air: false, s: 0, sv: 0 });
    w.ev.push({ k: "catch", t: 3, v: vby, from: w.from, swing: w.swing });
    return;
  }
  // あなが けんさきを むいて いなかった（まん中で ゆっくり 来たのに）ときは、そう 知らせる
  if (vn < -25) w.ev.push({ k: "rim", t: 3, v: -vn, hole: Math.abs(u) <= SPIKE.tol && vby <= SPIKE.vmax });
  const [vu, vh] = [vu0 - 1.5 * vn * nx, -vby - 1.5 * vn * nh];
  const [px, py] = turn(nx * R, TIP - nh * R, a);
  const [qx, qy] = turn(vu, -vh, a);
  Object.assign(w, { x: w.kx + px, y: w.ky + py, vx: qx + sx, vy: qy + sy, spin: w.spin + vu * 0.12 });
}

/** のっている 玉（皿の 中で ころころ。ずれすぎると こぼれる） */
function sit(w: World, a: number, av: number) {
  const t = w.on;
  const [sx, sy] = seatOf(t);
  const [tx, ny] = t === 2 ? [-1, 1] : [1, -1];
  let target = a;
  if (t !== 3) {
    const c = CUPS[t];
    const [ux, uy] = turn(tx, 0, a);
    w.sv += (-c.k * w.s - 6 * w.sv - (w.kax * ux + w.kay * uy) * 0.3 + G * uy) * DT;
    w.s += w.sv * DT;
    target = (t === 2 ? a + Math.PI : a) + w.s / R;
  }
  const [px, py] = turn(sx + tx * w.s, sy + ny * 0.04 * w.s * w.s, a);
  const [lx, ly] = turn(tx * w.sv, 0, a);
  Object.assign(w, { x: w.kx + px, y: w.ky + py, vx: w.kvx - av * py + lx, vy: w.kvy + av * px + ly });
  w.psi += wrap(target - w.psi) * Math.min(1, 10 * DT);
  // こぼれる（ずれすぎ・皿や けんさきが 60 度より かたむいた）
  if ((t !== 3 && Math.abs(w.s) > CUPS[t].out) || (t === 2 ? -1 : 1) * Math.cos(a) < 0.5) {
    Object.assign(w, { mode: "free", air: false, vx: w.vx + lx * 0.4, vy: w.vy + ly * 0.4 - 40, tw: wrap(w.psi), twv: 0 });
    w.ev.push({ k: "fall" });
  }
}

/** 1 こま（DT 秒）すすめる。できごとは w.ev に たまる */
export function step(w: World) {
  // けん：ばね（ω 30）で 行き先へ
  w.hx = clamp(w.hx, AREA[0], AREA[1]);
  w.hy = clamp(w.hy, AREA[2], AREA[3]);
  const om = 30;
  w.kax = om * om * (w.hx - w.kx) - 2 * om * w.kvx;
  w.kay = om * om * (w.hy - w.ky) - 2 * om * w.kvy;
  w.kvx += w.kax * DT;
  w.kvy += w.kay * DT;
  w.kx += w.kvx * DT;
  w.ky += w.kvy * DT;
  // まわる（さかさに する）・ゆれる
  w.rv += (289 * (w.rotTo - w.rot) - 34 * w.rv) * DT;
  w.rot += w.rv * DT;
  if (Math.abs(w.rotTo - w.rot) < 1e-4 && Math.abs(w.rv) < 1e-3 && Math.abs(w.rotTo) > 6) [w.rot, w.rotTo] = [wrap(w.rotTo), wrap(w.rotTo)];
  w.tv += (-190 * w.tilt - 14 * w.tv - 0.012 * w.sway * w.kax) * DT;
  w.tilt = clamp(w.tilt + w.tv * DT, -0.5, 0.5);
  const [a, av] = [w.rot + w.tilt, w.rv + w.tv];
  if (w.mode === "sit") return sit(w, a, av);

  // 玉：おちる
  w.vy += G * DT;
  // とんでいる 玉は ねらいどおりに（空気の じゃまは、ぶらさがって いる ときだけ）
  if (!w.air) [w.vx, w.vy] = [w.vx * (1 - 0.12 * DT), w.vy * (1 - 0.12 * DT)];
  w.x += w.vx * DT;
  w.y += w.vy * DT;
  if (w.air) w.psi += w.spin * DT;
  else {
    // ぶらさがった 玉の ねじれ（手を うごかすと ゆれて、ゆっくり もどる）
    w.twv += (-5.8 * w.tw - 0.6 * w.twv - 0.004 * w.kax) * DT;
    w.tw += w.twv * DT;
    if (Math.abs(w.tw) < 0.1 && Math.abs(w.twv) < 0.1 && Math.abs(w.kax) < 1) w.tw *= 0.995;
    w.psi = w.tw;
  }

  // 糸：ぴんと はる
  const [dx, dy] = [w.x - w.kx, w.y - w.ky];
  const d = Math.hypot(dx, dy);
  if (d > L) {
    const [nx, ny] = [dx / d, dy / d];
    [w.x, w.y] = [w.kx + nx * L, w.ky + ny * L];
    const [rvx, rvy] = [w.vx - w.kvx, w.vy - w.kvy];
    const vr = rvx * nx + rvy * ny;
    if (vr > 0) {
      w.vx -= nx * vr * 1.04;
      w.vy -= ny * vr * 1.04;
      if (vr > 90) w.ev.push({ k: "tug", v: vr });
    }
    if (w.air && dy > 12) {
      Object.assign(w, { air: false, tw: wrap(w.psi), twv: w.spin * 0.4 });
      w.ev.push({ k: "miss" });
    }
    if (!w.air) {
      // ぶらさがり：ふれる はばが 少しずつ 小さく（とても ゆっくりなら とめる）
      const vt = -rvx * ny + rvy * nx;
      const k = Math.abs(vt) < 4 && Math.abs(dx) < 1.5 && Math.abs(w.kvx) + Math.abs(w.kvy) < 1 ? 1 : 0.22 * DT;
      w.vx += ny * vt * k;
      w.vy -= nx * vt * k;
      Object.assign(w, { from: -1, swing: Math.abs(dx) });
    }
  }

  // のる 所（その 所が 上を むいている とき）
  const up = Math.cos(a);
  const sat = () => (w.mode as World["mode"]) === "sit";
  if (up > 0.77 && w.face === 0) {
    cup(w, 0, a, av);
    if (!sat()) cup(w, 1, a, av);
    if (!sat()) spike(w, a, av);
  } else if (up < -0.77 && w.face === 1) cup(w, 2, a, av);
  if (sat()) return;

  // つくえ・かべ
  if (w.y > FLOOR - R) {
    w.y = FLOOR - R;
    if (w.vy > 0) {
      if (w.vy > 70) w.ev.push({ k: "floor", v: w.vy });
      w.vy = w.vy < 30 ? 0 : -w.vy * 0.3;
    }
    w.vx *= 1 - 4 * DT;
    if (w.air) {
      Object.assign(w, { air: false, tw: wrap(w.psi), twv: 0 });
      w.ev.push({ k: "miss" });
    }
  }
  if (w.x < R + 1 || w.x > W - R - 1) {
    w.x = clamp(w.x, R + 1, W - R - 1);
    w.vx = (w.x < W / 2 ? 1 : -1) * Math.abs(w.vx) * 0.5;
  }
  if (w.y < R - 40) [w.y, w.vy] = [R - 40, Math.abs(w.vy) * 0.3];
}

/** なにも うごいていない（コマを 止めて いい） */
export function resting(w: World) {
  const still = Math.abs(w.hx - w.kx) + Math.abs(w.hy - w.ky) < 0.05 && Math.abs(w.kvx) + Math.abs(w.kvy) < 0.3 && Math.abs(w.rotTo - w.rot) < 0.002 && Math.abs(w.tilt) + Math.abs(w.tv) < 0.004;
  if (!still) return false;
  if (w.mode === "sit") return Math.abs(w.s) + Math.abs(w.sv) < 0.05 && Math.abs(wrap(w.psi - (w.on === 2 ? w.rot + Math.PI : w.rot))) < 0.02;
  return !w.air && Math.hypot(w.vx, w.vy) < 1.5 && Math.abs(w.tw) + Math.abs(w.twv) < 0.03;
}

/* ───── 8 つの わざ（白い バンダナの 8 色の じゅん。赤＝ド … ピンク＝たかい ド） ───── */

export const TRICKS = [
  { name: "大皿", kana: "おおざら", how: "玉を ひいて、大皿に のせる" },
  { name: "小皿", kana: "こざら", how: "小さな 小皿に のせる" },
  { name: "中皿", kana: "ちゅうざら", how: "さかさの けんの 中皿に のせる" },
  { name: "ろうそく", kana: "ろうそく", how: "ゆれる けんの 中皿に、そっと のせる" },
  { name: "とめけん", kana: "とめけん", how: "あなが 下を むいたら ひいて、けんさきに さす" },
  { name: "もしかめ", kana: "もしかめ", how: "大皿と 中皿に、こうごに 5\u00a0回" },
  { name: "日本一周", kana: "にっぽんいっしゅう", how: "小皿 → 大皿 → けんさき の じゅんに" },
  { name: "ふりけん", kana: "ふりけん", how: "玉を ふって、ゆれた まま ひいて けんさきに" },
] as const;
/** もしかめの 回数・ふりけんの ゆれ（玉の よこの ずれ） */
export const [MOSHI, FURI] = [5, 20];

/** いまの わざで、つぎに ねらう 所（chain は いま つづいて のった 所） */
export function nextOf(sel: number, chain: readonly Target[]): Target {
  const [p, q] = [chain[chain.length - 1], chain[chain.length - 2]];
  if (sel === 5) return p === 0 ? 2 : 0;
  if (sel === 6) return p === 1 ? 0 : p === 0 && q === 1 ? 3 : 1;
  return ([0, 1, 2, 2, 3, 0, 1, 3] as const)[sel];
}

/** のった（chain の さいごが いま）：できた わざの ばんごう と、もしかめの れんぞく */
export function judge(sel: number, chain: readonly Target[], e: { t: Target; v: number; from: number; swing: number }) {
  const done: number[] = [];
  if (e.t < 3) done.push(e.t);
  if (e.t === 2 && sel === 3 && e.v <= SOFT) done.push(3);
  if (e.t === 3 && e.from === -1) done.push(...(e.swing >= FURI ? [4, 7] : [4]));
  let streak = 0;
  for (let i = chain.length - 1; i >= 0 && (chain[i] === 0 || chain[i] === 2) && (i === chain.length - 1 || chain[i] !== chain[i + 1]); i--) streak++;
  if (sel === 5 && streak >= MOSHI) done.push(5);
  if (chain.slice(-3).join() === "1,0,3") done.push(6);
  return { done, streak: sel === 5 ? streak : 0 };
}
