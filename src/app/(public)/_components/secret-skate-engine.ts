/*
 * しろの スケート（secret-skate.tsx）の うごき・ほしの ならべかた・「8 の じ」の 見つけかた。画面の ことは なにも 知らない
 * （node でも そのまま 読みこめる。ためしは .work/agent-v52-sk/sim.mjs）
 * - 単位は「マス」（リンクの 絵は 160 × 200。y は 下むき）。1/240 秒ずつ すすめる＝60 Hz でも 120 Hz でも 同じ うごき
 * - リンクは 角の まるい 四角（RINK）。ふちでは やわらかく はね返る。はやすぎて ぶつかると「すてん」（1 秒 すわる）
 * - しろは おしている 所へ すべっていく（ほしい はやさ＝きょり × GAIN。はやさを かえられるのは 1 秒に ACC まで）。はなすと すーっと すべる
 * - 8 の じ：すべった あとの むきの かわりを たしていき、「ひとまわりして もどってくる わ」の すぐあとに「はんたいまわりの わ」が よこに できたら
 */

export const W = 160;
export const H = 200;
export const DT = 1 / 240;
/** こおり（ふちの 板の 内がわ。角の まるい 四角）。上は 席を ひろく（しろは 足もとから 上に かくので、上の ふちに 来ても 頭が 絵の 外に 出ない） */
export const RINK = { x0: 6, y0: 18, x1: 154, y1: 194, r: 44 } as const;
/** いちばんの はやさ・はやさを かえる 力・ほしい はやさ（きょり × GAIN）・まさつ（1 秒に へる わりあい と へる はやさ）・ふちの はね返り・すてんする はやさ・すわる 秒・足の 大きさ */
export const VMAX = 150;
const [ACC, GAIN, DRAG, DECEL, E_WALL, SLIP, SIT, FOOT] = [330, 3.2, 0.42, 5, 0.45, 108, 1.05, 4];

export type Body = { x: number; y: number; vx: number; vy: number };
/** sit：すわっている のこりの 秒・stride：けりだしの すすみ（1 で 1 歩）・push：いま けっている・face：むき（1 みぎ） */
export type Skater = Body & { sit: number; stride: number; push: boolean; face: 1 | -1 };
/** five の とき しろは ペンギンと ハイタッチ */
export type Ev = { k: "bump"; v: number; x: number; y: number } | { k: "slip"; x: number; y: number } | { k: "five"; x: number; y: number };

/** ふちまでの きょり（中は マイナス）。N に そとむきの 向き */
const N = { x: 0, y: 0 };
export function rinkD(x: number, y: number) {
  const { x0, y0, x1, y1, r } = RINK;
  const dx = x - Math.min(x1 - r, Math.max(x0 + r, x));
  const dy = y - Math.min(y1 - r, Math.max(y0 + r, y));
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    N.x = 0;
    N.y = 0;
    return -r;
  }
  N.x = dx / d;
  N.y = dy / d;
  return d - r;
}

/** (x, y) を こおりの 中（ふちから m マス）へ */
export function clampIn(x: number, y: number, m: number): [number, number] {
  const d = rinkD(x, y);
  return d <= -m ? [x, y] : [x - N.x * (d + m), y - N.y * (d + m)];
}

export const newSkater = (): Skater => ({ x: W / 2, y: H * 0.72, vx: 0, vy: 0, sit: 0, stride: 0, push: false, face: 1 });

/** b を ゆびの 所へ（want：ほしい はやさ の 上限・acc：力） */
function pull(b: Body, tx: number, ty: number, max: number, gain: number, acc: number) {
  const [dx, dy] = [tx - b.x, ty - b.y];
  const d = Math.hypot(dx, dy);
  const want = d > 0.01 ? Math.min(max, d * gain) / d : 0;
  let ax = dx * want - b.vx;
  let ay = dy * want - b.vy;
  const a = Math.hypot(ax, ay);
  const cap = acc * DT;
  if (a > cap) {
    ax = (ax / a) * cap;
    ay = (ay / a) * cap;
  }
  b.vx += ax;
  b.vy += ay;
  return a > cap * 0.6 && ax * b.vx + ay * b.vy > 0;
}
/** まさつ（stop：すわっている あいだは よく とまる） */
function glide(b: Body, stop: boolean) {
  const sp = Math.hypot(b.vx, b.vy);
  if (sp <= 0) return;
  const k = Math.max(0, sp - (DRAG * sp + DECEL + (stop ? 220 : 0)) * DT) / sp;
  b.vx *= k;
  b.vy *= k;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
}

/** しろを 1 歩（on：おしている・(tx, ty)：ゆびの 所） */
export function stepSkater(s: Skater, on: boolean, tx: number, ty: number, ev: Ev[]) {
  s.push = false;
  if (s.sit > 0) s.sit = Math.max(0, s.sit - DT);
  else if (on) s.push = pull(s, tx, ty, VMAX, GAIN, ACC);
  if (s.push) s.stride += DT * 2.4;
  if (Math.abs(s.vx) > 10) s.face = s.vx > 0 ? 1 : -1;
  glide(s, s.sit > 0);
  const d = rinkD(s.x, s.y);
  if (d <= -FOOT) return;
  s.x -= N.x * (d + FOOT);
  s.y -= N.y * (d + FOOT);
  const vn = s.vx * N.x + s.vy * N.y;
  if (vn <= 0) return;
  if (vn > SLIP && s.sit === 0) {
    // すてん（はね返って すわる）
    s.vx = -N.x * 16;
    s.vy = -N.y * 16;
    s.sit = SIT;
    ev.push({ k: "slip", x: s.x, y: s.y });
    return;
  }
  s.vx = (s.vx - (1 + E_WALL) * vn * N.x) * 0.94;
  s.vy = (s.vy - (1 + E_WALL) * vn * N.y) * 0.94;
  ev.push({ k: "bump", v: vn, x: s.x + N.x * FOOT, y: s.y + N.y * FOOT });
}

/* ───── 紙の ペンギン（うしろで すべる。ときどき しろと ハイタッチ） ───── */

/** next：つぎに 行き先を きめる 時・five：つぎに ハイタッチ できる 時・go：しろの ほうへ 行く */
export type Peng = Body & { tx: number; ty: number; next: number; five: number; go: boolean; face: 1 | -1 };
export const newPeng = (): Peng => ({ x: 34, y: 40, vx: 0, vy: 0, tx: 34, ty: 40, next: 1.5, five: 6, go: false, face: 1 });

/** idle：しろが ひまに している（ペンギンも とまる） */
export function stepPeng(p: Peng, s: Skater, t: number, idle: boolean, rnd: () => number, ev: Ev[]) {
  if (idle) {
    p.tx = p.x;
    p.ty = p.y;
    p.go = false;
  } else if (t >= p.next) {
    p.go = t >= p.five && rnd() < 0.55;
    if (!p.go)
      for (let k = 0; k < 20; k++) {
        const [x, y] = [RINK.x0 + 16 + rnd() * (RINK.x1 - RINK.x0 - 32), RINK.y0 + 16 + rnd() * (RINK.y1 - RINK.y0 - 32)];
        if (rinkD(x, y) < -16 && Math.hypot(x - s.x, y - s.y) > 30) {
          p.tx = x;
          p.ty = y;
          break;
        }
      }
    p.next = t + (p.go ? 4 : 2 + rnd() * 3);
  }
  if (p.go) {
    p.tx = s.x;
    p.ty = s.y;
  }
  pull(p, p.tx, p.ty, 46, 1.6, 120);
  if (Math.abs(p.vx) > 6) p.face = p.vx > 0 ? 1 : -1;
  glide(p, false);
  const d = rinkD(p.x, p.y);
  if (d > -5) {
    p.x -= N.x * (d + 5);
    p.y -= N.y * (d + 5);
    const vn = p.vx * N.x + p.vy * N.y;
    if (vn > 0) {
      p.vx -= 1.5 * vn * N.x;
      p.vy -= 1.5 * vn * N.y;
    }
  }
  // ハイタッチ（しろが すわっていない とき。どちらから 近づいても）
  if (t >= p.five && s.sit === 0 && Math.hypot(p.x - s.x, p.y - s.y) < 12) {
    ev.push({ k: "five", x: (p.x + s.x) / 2, y: Math.min(p.y, s.y) - 14 });
    p.five = t + 11;
    p.go = false;
    p.next = t + 1.4;
    p.vx = (p.x - s.x) * 3;
    p.vy = (p.y - s.y) * 3;
  }
}

/* ───── ほし（ほしあつめ） ───── */

/** c：色（0 赤〜7 ピンク）・gold：金の ほし（3 こぶん）・t0：出た 時・ttl：きえる までの 秒・n：ならびの 番（8 の じの ほし。-1 ふつう・-2 ペンギンの おくりもの）・hide：ほかの 8 の じの ほしが なくなるまで かくれている */
export type Star = { x: number; y: number; c: number; gold: boolean; t0: number; ttl: number; n: number; hide: boolean };
/** 8 の じの ならび：まん中（ED）から 上の わ（みぎまわり）→ まん中 → 下の わ（ひだりまわり）→ まん中。r は わの 大きさ */
export const ED = { x: W / 2, y: H / 2, r: 24 } as const;
export type WaveKind = "one" | "two" | "line" | "ring" | "eight";
/** 8 の じの ほしは じゅんばんに しか とれない：いま とれる ばん（ない ときは -1）。かくれた さいごの ほしは、ほかが なくなったら 出す */
export function nextOf(stars: Star[], t: number) {
  let n = 99;
  for (const q of stars) if (q.n >= 0 && !q.hide) n = Math.min(n, q.n);
  if (n === 99)
    for (const q of stars)
      if (q.hide) {
        q.hide = false;
        q.t0 = t;
        n = Math.min(n, q.n);
      }
  return n === 99 ? -1 : n;
}
/** ほしを おける 所か（ふちから m マス・ほかの ほしから 13 マス） */
const fits = (x: number, y: number, m: number, has: readonly Star[]) => rinkD(x, y) <= -m && has.every((q) => Math.hypot(q.x - x, q.y - y) > 13);
/** あいている 所（しろから near〜far マス） */
function spot(rnd: () => number, sx: number, sy: number, near: number, far: number, has: readonly Star[]): [number, number] {
  for (let k = 0; k < 60; k++) {
    const [x, y] = [RINK.x0 + 10 + rnd() * (RINK.x1 - RINK.x0 - 20), RINK.y0 + 10 + rnd() * (RINK.y1 - RINK.y0 - 20)];
    const d = Math.hypot(x - sx, y - sy);
    if (d >= near && d <= far && fits(x, y, 11, has)) return [x, y];
  }
  return [W / 2, H / 2];
}

/** つぎの ならび（n：何ばんめ・t：はじまってからの 秒・can8：8 の じの ならびを 出して よい＝この 回は 出していなくて、ほしを 8 こ とった） */
export function pickWave(n: number, t: number, can8: boolean, rnd: () => number): WaveKind {
  if (n === 0) return "one";
  if (can8 && t >= 17 && t <= 32) return "eight";
  if (t < 8) return rnd() < 0.55 ? "one" : "two";
  const r = rnd();
  return r < 0.22 ? "two" : r < 0.52 ? "line" : r < 0.8 ? "ring" : "one";
}

/** ならびを つくる（(sx, sy)：しろの 所。金の ほしが まじる ことも） */
export function makeWave(kind: WaveKind, sx: number, sy: number, t: number, rnd: () => number): Star[] {
  const out: Star[] = [];
  const c0 = Math.floor(rnd() * 8);
  const add = (x: number, y: number, c: number, ttl: number, n = -1) => out.push({ x, y, c: c % 8, gold: false, t0: t, ttl, n, hide: false });
  if (kind === "eight") {
    // ド（まん中）→ 上の わを みぎまわりに レ・ミ・ファ → まん中を とおって 下の わを ひだりまわりに ソ・ラ・シ → まん中の たかい ド（さいごに 出る）
    const { x, y, r } = ED;
    add(x, y, 0, 15, 0);
    [[-r, -r], [0, -2 * r], [r, -r], [-r, r], [0, 2 * r], [r, r]].forEach(([dx, dy], k) => add(x + dx, y + dy, k + 1, 15, k + 1));
    add(x, y, 7, 6, 7);
    out[7].hide = true;
    return out;
  }
  const n = kind === "one" ? 1 : kind === "two" ? 2 : kind === "line" ? 3 + Math.floor(rnd() * 2) : 6;
  const ttl = kind === "ring" ? 9 : kind === "line" ? 7.5 : 6.5;
  for (let tries = 0; tries < 30 && out.length < n; tries++) {
    out.length = 0;
    const [cx, cy] = spot(rnd, sx, sy, kind === "one" ? 34 : 44, 150, out);
    const a = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const [x, y] =
        kind === "ring"
          ? [cx + Math.cos(a + (i * Math.PI) / 3) * 24, cy + Math.sin(a + (i * Math.PI) / 3) * 24]
          : [cx + Math.cos(a) * (i - (n - 1) / 2) * (kind === "two" ? 26 : 16), cy + Math.sin(a) * (i - (n - 1) / 2) * (kind === "two" ? 26 : 16)];
      if (!fits(x, y, 10, out)) break;
      add(x, y, c0 + i, ttl);
    }
  }
  if (out.length < n) {
    out.length = 0;
    const [x, y] = spot(rnd, sx, sy, 30, 150, out);
    add(x, y, c0, ttl);
  }
  if (t > 6 && rnd() < 0.16) {
    const [x, y] = spot(rnd, sx, sy, 50, 150, out);
    out.push({ x, y, c: 2, gold: true, t0: t, ttl: 6, n: -1, hide: false });
  }
  return out;
}

/* ───── 8 の じ ─────
 * すべった あとを 3 マス ごとの 点に して、むきの かわり（dt）を おぼえる。
 * 新しい 点が、前の どこかの 点の 近くに もどってきて、その あいだで TURN より 多く まわっていたら「輪」（いちばん 短い 輪を とる）。
 * 輪が とじた すぐあとに、はんたいまわりの 輪が つづけて とじ、2 つが よこに ならんでいたら 8 の じ。
 * はね返り（むきが いっぺんに JUMP より かわる）・とまっている（GAP 秒 すすまない）と はじめから */
const [SEG, JUMP, REV, TURN, TURN2, D_MIN, GAP, ROUND, NEAR, LONG, CAP] = [3, 1.7, 0.75, (250 / 180) * Math.PI, (420 / 180) * Math.PI, 26, 1, 0.22, 8, 260, 700];
/** 輪：点 k〜e・まん中・大きさ・まわる むき（1 みぎまわり） */
type Loop = { k: number; e: number; cx: number; cy: number; size: number; dir: number };
/** at：さいごに 点を 入れた 時・head：さいごの すすむ むき・loops：さいきん とじた 輪 */
export type Eight = { xs: number[]; ys: number[]; dt: number[]; at: number; head: number; loops: Loop[] };
export const newEight = (): Eight => ({ xs: [], ys: [], dt: [], at: -9, head: NaN, loops: [] });
export function resetEight(e: Eight) {
  e.xs.length = 0;
  e.ys.length = 0;
  e.dt.length = 0;
  e.loops.length = 0;
  e.head = NaN;
}
const tol = (size: number) => Math.max(8, size * 0.4);
/** 点 a〜b を つないだ 輪の 広さ（ほそながい ヘアピンは 小さい） */
function area(e: Eight, a: number, b: number) {
  let s = 0;
  for (let i = a, j = b; i <= b; j = i++) s += e.xs[j] * e.ys[i] - e.xs[i] * e.ys[j];
  return Math.abs(s / 2);
}
/** (x, y) が 点 a〜b を つないだ 輪の 中か */
function inside(e: Eight, a: number, b: number, x: number, y: number) {
  let n = false;
  for (let i = a, j = b; i <= b; j = i++) {
    const [xi, yi, xj, yj] = [e.xs[i], e.ys[i], e.xs[j], e.ys[j]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) n = !n;
  }
  return n;
}
/** 点 a〜b の まん中 */
function mid(e: Eight, a: number, b: number): [number, number] {
  let [x, y] = [0, 0];
  for (let i = a; i <= b; i++) {
    x += e.xs[i];
    y += e.ys[i];
  }
  return [x / (b - a + 1), y / (b - a + 1)];
}
/** 点 i で とじる 輪（もどって、まわった 量が TURN〜TURN2 の あいだで いちばん 近づいた 点まで） */
function closing(e: Eight, i: number): Loop | null {
  let [turn, x0, x1, y0, y1, k0, near, size, sgn, peak] = [0, e.xs[i], e.xs[i], e.ys[i], e.ys[i], -1, Infinity, 0, 0, 0];
  for (let k = i - 1; k >= Math.max(0, i - LONG); k--) {
    if (k + 2 <= i) turn += e.dt[k + 2];
    x0 = Math.min(x0, e.xs[k]);
    x1 = Math.max(x1, e.xs[k]);
    y0 = Math.min(y0, e.ys[k]);
    y1 = Math.max(y1, e.ys[k]);
    // まわる むきが きまったあと、REV より もどったら はんたいまわりの 所（そこから 前は この 輪では ない）
    if (!sgn && Math.abs(turn) > 0.5) sgn = Math.sign(turn);
    peak = Math.max(peak, sgn * turn);
    const a = sgn * turn;
    if (a > TURN2 || peak - a > REV || (a < TURN && k0 >= 0)) break;
    const d = Math.hypot(e.xs[k] - e.xs[i], e.ys[k] - e.ys[i]);
    if (a >= TURN && d < near) [k0, near, size] = [k, d, Math.max(x1 - x0, y1 - y0)];
  }
  if (k0 < 0 || size < D_MIN || near > tol(size) || area(e, k0, i) < ROUND * size * size) return null;
  let t = 0;
  for (let j = k0 + 2; j <= i; j++) t += e.dt[j];
  const [cx, cy] = mid(e, k0, i);
  return { k: k0, e: i, cx, cy, size, dir: Math.sign(t) };
}
/** 2 つの 輪が 8 の じ（a の すぐあとに b・まわる むきが はんたい・大きさが にていて となりあう（はなれすぎない）・どちらの まん中も もう 1 つの 輪の 外・ぜんたいは 大きい 輪より ずっと 大きい） */
function pair(e: Eight, a: Loop, b: Loop) {
  if (a.dir !== -b.dir || b.k < a.k || b.k - a.e > NEAR) return false;
  const big = Math.max(a.size, b.size);
  const gap = Math.hypot(a.cx - b.cx, a.cy - b.cy) / ((a.size + b.size) / 2);
  if (big > Math.min(a.size, b.size) * 3.5 || gap < 0.4 || gap > 1.6) return false;
  if (inside(e, a.k, a.e, b.cx, b.cy) || inside(e, b.k, b.e, a.cx, a.cy)) return false;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let j = a.k; j <= b.e; j++) {
    x0 = Math.min(x0, e.xs[j]);
    x1 = Math.max(x1, e.xs[j]);
    y0 = Math.min(y0, e.ys[j]);
    y1 = Math.max(y1, e.ys[j]);
  }
  return Math.max(x1 - x0, y1 - y0) >= big * 1.25;
}

/** しろの 足の 所（t：秒）を 入れる。8 の じが できたら、その 2 つの 輪の 点（x, y, x, y, …）を かえす */
export function feedEight(e: Eight, x: number, y: number, t: number): number[] | null {
  if (e.xs.length && t - e.at > GAP) resetEight(e);
  const L = e.xs.length;
  if (L && Math.hypot(x - e.xs[L - 1], y - e.ys[L - 1]) < SEG) return null;
  e.at = t;
  let d = 0;
  if (L) {
    const h = Math.atan2(y - e.ys[L - 1], x - e.xs[L - 1]);
    if (!Number.isNaN(e.head)) {
      d = h - e.head;
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    }
    if (Math.abs(d) > JUMP) {
      // かくっと まがった：その 1 つ 前の 点から はじめる
      const [px, py] = [e.xs[L - 1], e.ys[L - 1]];
      resetEight(e);
      e.xs.push(px);
      e.ys.push(py);
      e.dt.push(0);
      d = 0;
    }
    e.head = h;
  }
  e.xs.push(x);
  e.ys.push(y);
  e.dt.push(d);
  if (e.xs.length > CAP) shift(e, CAP - LONG);
  const lp = closing(e, e.xs.length - 1);
  if (!lp) return null;
  const last = e.loops[e.loops.length - 1];
  // 同じ 輪が とじつづけている（とじた 所を すぎる あいだ）：おわりを のばす
  if (last && last.dir === lp.dir && lp.k <= last.e) {
    e.loops[e.loops.length - 1] = lp.k < last.k ? { ...lp, k: last.k } : lp;
    return null;
  }
  if (last && pair(e, last, lp)) {
    const pts: number[] = [];
    for (let j = last.k; j <= lp.e; j++) pts.push(e.xs[j], e.ys[j]);
    resetEight(e);
    return pts;
  }
  e.loops.push(lp);
  if (e.loops.length > 3) e.loops.shift();
  return null;
}
/** 古い 点を すてる（番号を ずらす） */
function shift(e: Eight, n: number) {
  e.xs.splice(0, n);
  e.ys.splice(0, n);
  e.dt.splice(0, n);
  e.loops = e.loops.filter((l) => l.k >= n).map((l) => ({ ...l, k: l.k - n, e: l.e - n }));
}
