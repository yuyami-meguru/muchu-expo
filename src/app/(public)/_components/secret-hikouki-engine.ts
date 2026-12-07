/*
 * とべ！紙ひこうき（secret-hikouki.tsx）の うごきと コース。画面のことは なにも知らない（node からも そのまま 読みこめる。確かめ：.work/agent-hikouki/sim.mjs）
 * - 長さは m（x は 右へ・y は 上へ）。1/120 秒ずつ 進める（30〜144 コマ/秒の どれでも 同じ うごき。でたらめは 使わない）
 * - 紙ひこうきは 点として うごく：重さ・もちあげる 力（揚力）・空気の じゃま（抗力）。空気が うごく所（上昇気流・おいかぜ・下むきの 風）では、空気に たいする 速さで 力が かわる
 * - おしている あいだは 機首を 上げる（もちあげ係数 c が 大きく なる＝ゆっくり・上へ）。はなすと 少し 下むき（はやく なる）。おそく なりすぎると 失速（少し 言うことを きかない）
 * - ぶつかっても こわれない：天井・じゃまもの は はねて おそく なるだけ。地面や 屋根に ついたら すべって とまる（そこまでの きょり）
 */

export const DT = 1 / 120;
const G = 9.8;
/** c = 1 で 重さと つりあう 速さ（m/秒）・空気の じゃま（形・もちあげの ぶん）・いちばん 大きい 力（重さの 何ばい）・失速する 速さ・すべる まさつ */
const [VREF, CD0, KI, NMAX, VSTALL, MU] = [10, 0.04, 0.06, 2.4, 4.8, 0.55];
/** もちあげ係数：はなしている・おしている・失速。KD：上下の ゆれを おさえる（下むきで 少し 上げ、上むきで 少し 下げる） */
const [C_LO, C_HI, C_ST, KD] = [0.5, 1.7, 0.25, 1.5];
const K_C = 1 - Math.exp(-DT / 0.2);
/** なげる 速さ（強さ 0 と 1）・向き（下・上の はし。ラジアン） */
export const [V0, V1, ANG0, ANG1] = [7, 16, -0.26, 0.87];
/** ちょうどいい なげかた（Enter・［なげる］） */
export const GOOD = { ang: 0.17, pow: 0.72 } as const;

export type Pt = readonly [number, number];
/** なげる 所（しろの 手）。しろは つくえ（0〜6・高さ 7.2）の 上 */
export const START: Pt = [4.6, 9.4];
/** 教室の 天井（まどの 上の はし）と、教室の おわり（まど） */
export const [CEIL, WIN] = [18, 32];

/** 地面（x, y の 折れ線。同じ x が 2 つ ならぶ 所は かべ）。教室の 床 6 → まど → 校庭 0 → 町の 家 → はらっぱ・丘 */
export const GROUND: readonly Pt[] = [
  [-40, 6], [0, 6], [0, 7.2], [6, 7.2], [6, 6], [12, 6], [12, 7.2], [17, 7.2], [17, 6], [22, 6], [22, 7.2], [27, 7.2], [27, 6],
  [30.5, 6], [30.5, 7], [WIN, 7], [WIN, 0],
  [222, 0], [222, 5], [228, 8], [234, 5], [234, 0], [262, 0], [262, 7], [280, 7], [280, 0],
  [330, 0], [330, 14], [348, 14], [348, 0], [372, 0], [372, 22], [388, 22], [388, 0], [452, 0], [452, 5], [458, 8], [464, 5], [464, 0],
  [474, 0], [474, 6], [480, 9], [486, 6], [486, 0], [530, 0], [600, 4], [660, 1], [720, 8], [780, 22], [820, 14], [880, 34], [930, 24],
  [990, 42], [1040, 30], [1110, 50], [1170, 38], [1240, 58], [1300, 46], [1380, 70], [1500, 90], [2000, 90],
];
export function groundAt(x: number) {
  let i = 1;
  while (i < GROUND.length - 1 && GROUND[i][0] <= x) i++;
  const [[ax, ay], [bx, by]] = [GROUND[i - 1], GROUND[i]];
  return bx - ax < 1e-9 ? Math.max(ay, by) : ay + ((x - ax) / (bx - ax)) * (by - ay);
}

/** 8 色の わ（赤 → ピンク。まん中 x, y・たての 半分）。くぐると その色の すじが ひこうきに つく */
export const RINGS: readonly { x: number; y: number; r: number }[] = [
  { x: 13, y: 11.6, r: 2.6 },
  { x: 25, y: 13.4, r: 2.4 },
  { x: 70, y: 8, r: 2.4 },
  { x: 146, y: 24, r: 2.4 },
  { x: 214, y: 12.5, r: 2.4 },
  { x: 316, y: 33, r: 2.4 },
  { x: 472, y: 50, r: 2.4 },
  { x: 640, y: 64, r: 2.4 },
];
/** 上昇気流（x0〜x1・つよさ m/秒・上の はし）。おひさまで あたたまった 校庭・おふろやさんの えんとつ・公園・雲の 下・丘 */
export const LIFTS: readonly { x0: number; x1: number; w: number; top: number }[] = [
  { x0: 80, x1: 128, w: 7, top: 28 },
  { x0: 252, x1: 296, w: 7.5, top: 38 },
  { x0: 400, x1: 444, w: 7.5, top: 56 },
  { x0: 540, x1: 584, w: 7.5, top: 76 },
  { x0: 690, x1: 726, w: 6.5, top: 70 },
  { x0: 940, x1: 975, w: 6.5, top: 72 },
];
/** おいかぜ（x0〜x1・y0〜y1・つよさ m/秒。ふいたり やんだり する） */
export const GUSTS: readonly { x0: number; x1: number; y0: number; y1: number; w: number }[] = [
  { x0: 300, x1: 400, y0: 24, y1: 60, w: 3.5 },
  { x0: 650, x1: 900, y0: 60, y1: 100, w: 3 },
];
/** やわらかい じゃまもの（まん中・半径・ゆれる はば）。教室の 電灯・木・鳥・ふうせん */
export const BUMPS: readonly { x: number; y: number; r: number; k: "lamp" | "tree" | "bird" | "balloon"; a?: number }[] = [
  { x: 19, y: 16.4, r: 1, k: "lamp" },
  { x: 140, y: 5, r: 3.4, k: "tree" },
  { x: 196, y: 6, r: 3.6, k: "tree" },
  { x: 352, y: 42, r: 1, k: "bird", a: 3 },
  { x: 520, y: 42, r: 1.2, k: "balloon", a: 2 },
  { x: 610, y: 84, r: 1, k: "bird", a: 3 },
  { x: 700, y: 62, r: 1.2, k: "balloon", a: 2 },
];
/** 場所の 名前の さかい（x）：つくえ・きょうしつ・まどの そと・まちの 空・雲の 上 */
export const ZONES = [-1e9, 8, WIN, 214, 500] as const;
export const zoneAt = (x: number) => ZONES.filter((z) => x >= z).length - 1;
/** ゆれる じゃまものの いまの 高さ */
export const bumpY = (i: number, t: number) => BUMPS[i].y + (BUMPS[i].a ?? 0) * Math.sin(t * 0.9 + i * 1.7);
/** おいかぜの いまの つよさ（0〜1） */
export const gustNow = (t: number, i: number) => 0.62 + 0.38 * Math.sin((t * Math.PI) / 3 + i * 2);

/** ある 所の 空気の うごき（右・上 m/秒） */
export function airAt(x: number, y: number, t: number): [number, number] {
  let [wx, wy] = [0, 0];
  for (const l of LIFTS) {
    if (x <= l.x0 || x >= l.x1 || y >= l.top) continue;
    // はしの 6 m は だんだん・上の はしの 8 m も だんだん 弱く
    wy += l.w * Math.min(1, (x - l.x0) / 6, (l.x1 - x) / 6, (l.top - y) / 8);
  }
  GUSTS.forEach((u, i) => {
    if (x <= u.x0 || x >= u.x1 || y <= u.y0 || y >= u.y1) return;
    const e = Math.min(1, (x - u.x0) / 8, (u.x1 - x) / 8, (y - u.y0) / 4, (u.y1 - y) / 4);
    wx += u.w * e * gustNow(t, i);
  });
  return [wx, wy];
}

export type Ev =
  | { k: "ring" | "miss" | "bump" | "lift" | "zone"; i: number }
  | { k: "toss" | "wall" | "stall" | "touch" | "stop" | "all8" };
/**
 * mode：ready なげるのを まつ・fly とんでいる・slide すべっている・done とまった。
 * c：もちあげ係数・stall：失速の のこり 秒・rings：くぐった わ（ビット）・lift：いる 上昇気流（-1 なし）・cool：じゃまものに 当たった 時刻・
 * pitch：機首の 向き（見た目）・wob：ゆれ・top：いちばん 高かった 所・path：とんだ 道（0.25 秒ごとの x, y）
 */
export type Flight = {
  t: number; mode: "ready" | "fly" | "slide" | "done"; x: number; y: number; vx: number; vy: number; c: number; stall: number;
  rings: number; lift: number; zone: number; cool: number[]; pitch: number; wob: number; top: number; path: number[]; ev: Ev[];
};
export const newFlight = (): Flight => ({ t: 0, mode: "ready", x: START[0], y: START[1], vx: 0, vy: 0, c: C_LO, stall: 0, rings: 0, lift: -1, zone: 0, cool: BUMPS.map(() => -9), pitch: 0, wob: 0, top: START[1], path: [...START], ev: [] });

/** なげる（向き ラジアン・強さ 0〜1） */
export function toss(f: Flight, ang: number, pow: number) {
  if (f.mode !== "ready") return false;
  const [a, v] = [Math.min(ANG1, Math.max(ANG0, ang)), V0 + (V1 - V0) * Math.min(1, Math.max(0, pow))];
  Object.assign(f, { mode: "fly", vx: v * Math.cos(a), vy: v * Math.sin(a), pitch: a });
  f.ev.push({ k: "toss" });
  return true;
}

/** 1 コマ（DT 秒）すすめる。hold：おしているか */
export function step(f: Flight, hold: boolean) {
  if (f.mode === "ready" || f.mode === "done") return;
  f.t += DT;
  f.wob = Math.max(0, f.wob - DT);
  const [x0, y0] = [f.x, f.y];
  if (f.mode === "slide") {
    f.vx = Math.max(0, f.vx - MU * G * DT);
    const x = f.x + f.vx * DT;
    const gy = groundAt(x);
    if (gy > f.y + 0.3) f.vx = 0;
    else if (gy < f.y - 0.4) f.mode = "fly";
    else [f.x, f.y] = [x, gy];
    f.pitch *= 0.9;
    if (f.vx <= 0 && f.mode === "slide") {
      f.mode = "done";
      f.ev.push({ k: "stop" });
    }
    return;
  }
  // 速さ（vx, vy は 空気に たいする 速さ。うごく 空気は ひこうきを そのまま はこぶ）
  const [wx, wy] = airAt(f.x, f.y, f.t);
  const v = Math.hypot(f.vx, f.vy) || 1e-6;
  const [ux, uy] = [f.vx / v, f.vy / v];
  f.stall = Math.max(0, f.stall - DT);
  if (f.stall <= 0 && v < VSTALL && f.t > 0.3) {
    [f.stall, f.wob] = [0.9, 0.9];
    f.ev.push({ k: "stall" });
  }
  // 機首が 上を 向きすぎたら もちあげない（宙返りしない）
  const target = f.stall > 0 ? C_ST : uy > 0.8 ? 0 : Math.max(0.2, (hold ? C_HI : C_LO) - KD * uy);
  f.c += (target - f.c) * K_C;
  const q = (v / VREF) ** 2;
  const c = Math.min(f.c, NMAX / q);
  const [lift, drag] = [G * c * q, G * (CD0 + KI * c * c) * q];
  f.vx += (-lift * uy - drag * ux) * DT;
  f.vy += (lift * ux - drag * uy - G) * DT;
  f.x += (f.vx + wx) * DT;
  f.y += (f.vy + wy) * DT;
  // 見た目の 機首（空気に たいする 向き ＋ 少し 上むき。失速は 下へ ふらふら）
  const want = Math.atan2(uy, ux) + 0.09 * f.c - (f.stall > 0 ? 0.5 : 0);
  f.pitch += (want - f.pitch) * 0.12;
  // 天井（教室）：こつんと はねて おそく なる
  if (f.x < WIN && f.y > CEIL - 0.4) {
    f.y = CEIL - 0.4;
    [f.vx, f.vy] = [f.vx * 0.8, -Math.abs(f.vy) * 0.3];
    if (f.wob <= 0) f.ev.push({ k: "wall" });
    f.wob = Math.max(f.wob, 0.3);
  }
  // じゃまもの：はねて おそく なる
  BUMPS.forEach((b, i) => {
    const [dx, dy] = [f.x - b.x, f.y - bumpY(i, f.t)];
    const d = Math.hypot(dx, dy);
    if (d > b.r + 0.6 || f.t - f.cool[i] < 0.6) return;
    f.cool[i] = f.t;
    const [nx, ny] = [dx / (d || 1), dy / (d || 1)];
    const into = f.vx * nx + f.vy * ny;
    if (into < 0) [f.vx, f.vy] = [f.vx - 1.3 * into * nx, f.vy - 1.3 * into * ny];
    [f.vx, f.vy, f.wob] = [Math.max(0.5, f.vx * 0.7), f.vy * 0.7, 0.6];
    f.ev.push({ k: "bump", i });
  });
  // 地面・かべ
  const gy = groundAt(f.x);
  if (f.y <= gy) {
    const g0 = groundAt(x0);
    if (gy - g0 > 0.5 && y0 > g0) {
      // かべに こつん：その場で 下へ
      if (f.stall < 0.5) f.ev.push({ k: "wall" });
      [f.x, f.vx, f.stall] = [x0, 0, 0.9];
    } else {
      [f.y, f.mode, f.pitch] = [gy, "slide", 0];
      f.vx = Math.max(0, f.vx) * (f.vy < -6 ? 0.5 : 0.85);
      f.vy = 0;
      f.ev.push({ k: "touch" });
    }
  }
  // わ：まん中の x を こえた とき、たての 中なら くぐった
  RINGS.forEach((r, i) => {
    if (x0 >= r.x || f.x < r.x || f.rings & (1 << i)) return;
    const y = y0 + ((f.y - y0) * (r.x - x0)) / (f.x - x0 || 1);
    if (Math.abs(y - r.y) <= r.r) {
      f.rings |= 1 << i;
      f.ev.push({ k: "ring", i });
      if (f.rings === 255) f.ev.push({ k: "all8" });
    } else if (Math.abs(y - r.y) <= r.r + 2.5) f.ev.push({ k: "miss", i });
  });
  // いる 上昇気流・場所の 名前・高さ・とんだ 道
  const li = LIFTS.findIndex((l) => f.x > l.x0 && f.x < l.x1 && f.y < l.top - 2);
  if (li >= 0 && li !== f.lift) f.ev.push({ k: "lift", i: li });
  f.lift = li;
  const z = zoneAt(f.x);
  if (z > f.zone) f.ev.push({ k: "zone", i: (f.zone = z) });
  f.top = Math.max(f.top, f.y);
  if (Math.round(f.t / DT) % 30 === 0) f.path.push(Math.round(f.x * 10) / 10, Math.round(f.y * 10) / 10);
}

/** なげる 前の 点線（はじめの 0.9 秒。おさない まま） */
export function preview(ang: number, pow: number) {
  const f = newFlight();
  toss(f, ang, pow);
  const pts: number[] = [];
  for (let k = 1; k <= 108 && f.mode === "fly"; k++) {
    step(f, false);
    if (k % 9 === 0) pts.push(f.x, f.y);
  }
  return pts;
}
