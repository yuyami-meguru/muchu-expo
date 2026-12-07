/*
 * 白紙せんろ（secret-senro.tsx）の 決まり・ステージ・とく道具。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * 画面も React も使わない（node からも読める。.work/agent-senro/check.mjs が、ぜんぶの ステージと たくさんの 日の「きょうの せんろ」を といて確かめる）
 * - マス：I まっすぐ・L カーブ・T Tじ・X じゅうじ・# とおれない（木・岩・池・花・家）。小文字は うごかない せんろ（まわせない）。
 *   おすと 時計まわりに 90 度（I は 2 回、L・T は 4 回で もとどおり）。X は まわしても おなじ（まわさない）
 * - でんしゃの すすみ方：I は まっすぐ・L は まがる・X は まっすぐ ぬける（たてと よこで 2 回 とおれる）・
 *   T は 3 つの はしの どこから 入っても、のこりの 2 つの どちらへも 行ける（えきへ つづく ほうを えらぶ）。おなじ せんろは 2 回 とおらない
 * - クリア：スタートの えきから 入って、おきゃくさん（色の 丸）の マスを ぜんぶ とおり、ゴールの えきへ 出る
 * - best：はじめの ならびから、いちばん すくない まわす回数（solve で もとめた。check.mjs が 字の best と おなじかを見る）
 * - ステージの 字：「/」で 行、空白で マス。マスは 字（I L T X #。小文字は うごかない）＋向き（0〜3。# は 絵の 番号）＋おきゃくさんの 色
 *   （r 赤・o オレンジ・y 黄・g 緑・s 水色・b 青・p 紫・h ピンク）。えきは「W1」＝左がわの 上から 2 だん目（0 から）・「N3」＝上がわの 左から 4 れつ目
 * - きょうの せんろ：日づけから 作る（だれでも おなじ）。作り方（makeStage・SPECS）を かえると、その日の せんろも かわるので かえない
 */

/** 0 上・1 右・2 下・3 左 */
export type Side = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
export const opp = (d: number) => ((d + 2) & 3) as Side;
const bit = (d: number) => 1 << d;
export const INF = 1e9;

export type Kind = "I" | "L" | "T" | "X" | "#";
const BASE: Record<Kind, number> = { I: 0b0101, L: 0b0011, T: 0b1110, X: 0b1111, "#": 0 };
/** 向き r の ときの せんろの はし（1 << Side の あつまり）。I0 たて・L0 上と右・T0 右と下と左 */
export function armsOf(k: Kind, r: number) {
  const [m, q] = [BASE[k], r & 3];
  return ((m << q) | (m >> (4 - q))) & 15;
}

/** 1 マス。fixed：うごかない・stop：おきゃくさんの 色（0 赤 … 7 ピンク。いなければ −1）・deco：とおれない マスの 絵（0〜4） */
export type Tile = { k: Kind; fixed: boolean; stop: number; deco: number };
/** えき：マス cell の side がわ（そとへ むかう 向き） */
export type Port = { cell: number; side: Side };
/** stops：おきゃくさんの いる マス（色の 順） */
export type Stage = { id: string; name: string; w: number; h: number; tiles: readonly Tile[]; rot0: readonly number[]; start: Port; goal: Port; stops: readonly number[]; best: number };
/** でんしゃが 1 マスを とおる：a がわから 入って b がわへ 出る */
export type Step = { c: number; a: Side; b: Side };

/** まわせる マス */
export const canSpin = (t: Tile) => !t.fixed && (t.k === "I" || t.k === "L" || t.k === "T");
/** マス t（いまの向き r）で、a と b を つなぐのに あと何回 まわすか（つなげないなら INF）。need は 2 つの はし */
export function costOf(t: Tile, r: number, need: number) {
  if (t.k === "#") return INF;
  if (t.k === "X") return need === 5 || need === 10 ? 0 : INF;
  for (let q = 0; q < (t.fixed ? 1 : 4); q++) if ((armsOf(t.k, r + q) & need) === need) return q;
  return INF;
}
/** となりの マス（そとなら −1） */
export function stepTo(st: { w: number; h: number }, c: number, d: number) {
  const [x, y] = [(c % st.w) + DX[d], Math.floor(c / st.w) + DY[d]];
  return x < 0 || y < 0 || x >= st.w || y >= st.h ? -1 : y * st.w + x;
}
/** とおった しるし：X は たて 1・よこ 2、ほかは いちど とおると おしまい（3） */
const passOf = (t: Tile, a: number) => (t.k === "X" ? (a & 1 ? 2 : 1) : 3);
const count = (m: number) => {
  let k = 0;
  for (; m; m &= m - 1) k++;
  return k;
};
function stopBits(st: Stage) {
  const sb = new Int32Array(st.w * st.h);
  st.stops.forEach((c, i) => (sb[c] = 1 << i));
  return sb;
}

/* ───── いまの ならびで、でんしゃは どこまで 行けるか ───── */

/** スタートの えきから つながっている せんろ（ink：マスごとの つながった はし）・goal：ゴールの えきまで つながった */
export function flow(st: Stage, rots: readonly number[]) {
  const ink = new Uint8Array(st.w * st.h);
  let goal = false;
  const q = [st.start.cell * 4 + st.start.side];
  while (q.length) {
    const s = q.pop() as number;
    const [c, a] = [s >> 2, s & 3];
    const t = st.tiles[c];
    const m = armsOf(t.k, rots[c]);
    if (!(m & bit(a))) continue;
    const arms = t.k === "X" ? bit(a) | bit(opp(a)) : m;
    if ((ink[c] & arms) === arms) continue;
    ink[c] |= arms;
    for (let b = 0; b < 4; b++) {
      if (b === a || !(arms & bit(b))) continue;
      if (c === st.goal.cell && b === st.goal.side) goal = true;
      else if (stepTo(st, c, b) >= 0) q.push(stepTo(st, c, b) * 4 + opp(b));
    }
  }
  return { ink, goal };
}

/** でんしゃの たび：path とおる マス・ok クリア・arrive ゴールの えきに ついた（のせわすれが あっても）・got おきゃくさんを のせた マス（のせた順） */
export type Trip = { path: Step[]; ok: boolean; arrive: boolean; got: number[] };
/**
 * いまの ならびで、でんしゃが すすむ みち（まわさない）。クリアできる みちが あれば それ。なければ、おきゃくさんを いちばん 多く のせて、
 * ゴールに つく みち → いちばん 長い みち（とまった ところが「あれれ？」）
 */
export function route(st: Stage, rots: readonly number[]): Trip {
  const used = new Uint8Array(st.w * st.h);
  const sb = stopBits(st);
  const full = (1 << st.stops.length) - 1;
  const path: Step[] = [];
  let [best, score] = [{ path: [] as Step[], arrive: false, mask: 0 }, -1];
  const take = (arrive: boolean, mask: number) => {
    const sc = count(mask) * 1e4 + (arrive ? 5e3 : 0) + path.length;
    if (sc > score) [score, best] = [sc, { path: path.slice(), arrive, mask }];
  };
  const fits = (c: number, a: number) => c >= 0 && (armsOf(st.tiles[c].k, rots[c]) & bit(a)) !== 0 && !(used[c] & passOf(st.tiles[c], a));
  const go = (c: number, a: number, mask: number): boolean => {
    const t = st.tiles[c];
    const u = passOf(t, a);
    used[c] |= u;
    for (let b = 0; b < 4; b++) {
      if (b === a || costOf(t, rots[c], bit(a) | bit(b)) !== 0) continue;
      path.push({ c, a: a as Side, b: b as Side });
      if (c === st.goal.cell && b === st.goal.side) {
        take(true, mask);
        if (mask === full) return true;
      } else {
        const nc = stepTo(st, c, b);
        if (!fits(nc, opp(b))) take(false, mask);
        else if (go(nc, opp(b), mask | sb[nc])) return true;
      }
      path.pop();
    }
    used[c] &= ~u;
    return false;
  };
  if (fits(st.start.cell, st.start.side)) go(st.start.cell, st.start.side, sb[st.start.cell]);
  else take(false, 0);
  const got: number[] = [];
  for (const s of best.path) if (st.tiles[s.c].stop >= 0 && !got.includes(s.c)) got.push(s.c);
  return { path: best.path, ok: best.arrive && best.mask === full, arrive: best.arrive, got };
}

/* ───── いちばん すくない まわし方（ヒント・best・きょうの せんろ） ───── */

/** まわす回数を 気にしない「近道」（おきゃくさん・2 回 とおらない を 気にしない）で、ゴールまで あと何回か（下から おさえる めやす） */
function relaxed(st: Stage, rots: readonly number[]) {
  const n = st.w * st.h * 4;
  const d = new Float64Array(n).fill(INF);
  const done = new Uint8Array(n);
  const { cell: gc, side: gs } = st.goal;
  for (let a = 0; a < 4; a++) if (a !== gs) d[gc * 4 + a] = costOf(st.tiles[gc], rots[gc], bit(a) | bit(gs));
  for (;;) {
    let s = -1;
    for (let i = 0; i < n; i++) if (!done[i] && d[i] < INF && (s < 0 || d[i] < d[s])) s = i;
    if (s < 0) break;
    done[s] = 1;
    const p = stepTo(st, s >> 2, s & 3);
    if (p < 0) continue;
    const b = opp(s & 3);
    for (let a = 0; a < 4; a++) if (a !== b) d[p * 4 + a] = Math.min(d[p * 4 + a], d[s] + costOf(st.tiles[p], rots[p], bit(a) | bit(b)));
  }
  return d;
}

/** cost：あと何回・rots：そのときの 向き・path：でんしゃの みち・exact：さいごまで しらべた（budget で とちゅうなら false） */
export type Plan = { cost: number; rots: number[]; path: Step[]; exact: boolean };
/** いまの ならび rots から、いちばん すくない回数で クリアできる まわし方（できなければ null） */
export function solve(st: Stage, rots: readonly number[], budget = 4e5): Plan | null {
  const hh = relaxed(st, rots);
  const sb = stopBits(st);
  const full = (1 << st.stops.length) - 1;
  const used = new Uint8Array(st.w * st.h);
  const path: Step[] = [];
  const { cell: gc, side: gs } = st.goal;
  let [best, won, left] = [INF, [] as Step[], budget];
  const go = (c: number, a: number, mask: number, cost: number) => {
    if (left-- <= 0 || cost + hh[c * 4 + a] >= best) return;
    const t = st.tiles[c];
    const u = passOf(t, a);
    if (used[c] & u) return;
    const opts: [number, number, number][] = [];
    for (let b = 0; b < 4; b++) {
      const w = b === a ? INF : costOf(t, rots[c], bit(a) | bit(b));
      if (w >= INF) continue;
      if (c === gc && b === gs) {
        if (mask === full) opts.push([b, w, w]);
      } else if (stepTo(st, c, b) >= 0) opts.push([b, w, w + hh[stepTo(st, c, b) * 4 + opp(b)]]);
    }
    opts.sort((x, y) => x[2] - y[2]);
    used[c] |= u;
    for (const [b, w, e] of opts) {
      if (cost + e >= best) break;
      path.push({ c, a: a as Side, b: b as Side });
      if (c === gc && b === gs) [best, won] = [cost + w, path.slice()];
      else go(stepTo(st, c, b), opp(b), mask | sb[stepTo(st, c, b)], cost + w);
      path.pop();
    }
    used[c] &= ~u;
  };
  go(st.start.cell, st.start.side, sb[st.start.cell], 0);
  if (best >= INF) return null;
  const out = rots.slice();
  for (const s of won) if (canSpin(st.tiles[s.c])) out[s.c] = (rots[s.c] + costOf(st.tiles[s.c], rots[s.c], bit(s.a) | bit(s.b))) & 3;
  return { cost: best, rots: out, path: won, exact: left > 0 };
}

/** ヒント：いまから いちばん 近い クリアの みちで、いまの 向きが ちがう マス（スタートに 近い ほうから 1 つ）。to はその向き・taps は まわす回数 */
export function hintOf(st: Stage, rots: readonly number[]) {
  const p = solve(st, rots, 2e5);
  if (!p) return null;
  const s = p.path.find((x) => p.rots[x.c] !== rots[x.c]);
  return s ? { cell: s.c, to: p.rots[s.c], taps: (p.rots[s.c] - rots[s.c] + 4) & 3 } : { cell: -1, to: 0, taps: 0 };
}

/** ほし：ヒントなしで best＋ゆとり 以内なら 3・best の 2 倍＋4 以内なら 2・ほかは 1 */
export const slackOf = (best: number) => 4 + Math.floor(best / 10);
export const starsOf = (moves: number, best: number, hints: number) => (hints === 0 && moves <= best + slackOf(best) ? 3 : moves <= best * 2 + 4 ? 2 : 1);

/* ───── でんしゃの とおる 線（マスの 大きさを 1 とした 座標。左上の マスの 左上が 0, 0） ───── */

/** まっすぐ（x0,y0 → x1,y1）か、まがる（中心 x0,y0・半径 0.5・角度 t0 から dt だけ）。c は マス（えきの 線は −1） */
export type Seg = { len: number; c: number; line: boolean; x0: number; y0: number; x1: number; y1: number; t0: number; dt: number };
const MID = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] as const;
/** マス c の side がわの まん中 */
export const midOf = (st: { w: number }, c: number, side: number) => [(c % st.w) + MID[side][0], Math.floor(c / st.w) + MID[side][1]] as const;
const lineSeg = (x0: number, y0: number, x1: number, y1: number, c: number): Seg => ({ len: Math.hypot(x1 - x0, y1 - y0), c, line: true, x0, y0, x1, y1, t0: 0, dt: 0 });
/** でんしゃの 線：スタートの えきの 外 lead から → マスを とおって → ゴールの えきの 外 tail まで（arrive でなければ、とまった はしまで） */
export function trackOf(st: Stage, path: readonly Step[], arrive: boolean, lead: number, tail: number): Seg[] {
  const out: Seg[] = [];
  const [sx, sy] = midOf(st, st.start.cell, st.start.side);
  out.push(lineSeg(sx + DX[st.start.side] * lead, sy + DY[st.start.side] * lead, sx, sy, -1));
  for (const { c, a, b } of path) {
    const [ax, ay] = midOf(st, c, a);
    const [bx, by] = midOf(st, c, b);
    if (b === opp(a)) {
      out.push(lineSeg(ax, ay, bx, by, c));
      continue;
    }
    const cx = (c % st.w) + (a === 1 || b === 1 ? 1 : 0);
    const cy = Math.floor(c / st.w) + (a === 2 || b === 2 ? 1 : 0);
    const t0 = Math.atan2(ay - cy, ax - cx);
    let dt = Math.atan2(by - cy, bx - cx) - t0;
    if (dt > Math.PI) dt -= 2 * Math.PI;
    if (dt < -Math.PI) dt += 2 * Math.PI;
    out.push({ len: Math.PI / 4, c, line: false, x0: cx, y0: cy, x1: bx, y1: by, t0, dt });
  }
  if (arrive) {
    const [gx, gy] = midOf(st, st.goal.cell, st.goal.side);
    out.push(lineSeg(gx, gy, gx + DX[st.goal.side] * tail, gy + DY[st.goal.side] * tail, -1));
  }
  return out;
}
/** 線の はじめから s の ところ（x, y と すすむ向き ang）。はじめより 前・おわりより 先は、まっすぐ のばす */
export function pointOn(track: readonly Seg[], s: number) {
  let i = 0;
  if (s < 0) i = 0;
  else for (; i < track.length - 1 && s > track[i].len; i++) s -= track[i].len;
  const g = track[i];
  if (g.line || s < 0 || s > g.len) {
    if (!g.line) {
      // まがる 線の 先：はしの 向きへ まっすぐ
      const e = s < 0 ? 0 : 1;
      const t = g.t0 + g.dt * e;
      const ang = t + Math.sign(g.dt) * (Math.PI / 2);
      const u = s < 0 ? s : s - g.len;
      return { x: g.x0 + 0.5 * Math.cos(t) + Math.cos(ang) * u, y: g.y0 + 0.5 * Math.sin(t) + Math.sin(ang) * u, ang };
    }
    const ang = Math.atan2(g.y1 - g.y0, g.x1 - g.x0);
    return { x: g.x0 + Math.cos(ang) * s, y: g.y0 + Math.sin(ang) * s, ang };
  }
  const t = g.t0 + g.dt * (s / g.len);
  return { x: g.x0 + 0.5 * Math.cos(t), y: g.y0 + 0.5 * Math.sin(t), ang: t + Math.sign(g.dt) * (Math.PI / 2) };
}

/* ───── ステージの 字を 読む ───── */

const COLORS = "roygsbph";
const SIDES = "NESW";
function portOf(s: string, w: number, h: number): Port {
  const [side, k] = [SIDES.indexOf(s[0]) as Side, Number(s.slice(1))];
  return { side, cell: side === 0 ? k : side === 2 ? (h - 1) * w + k : side === 3 ? k * w : k * w + w - 1 };
}
/** ステージの 字 → Stage（字が おかしければ 投げる。check.mjs で 確かめる） */
export function parseStage(id: string, name: string, sp: string, gp: string, grid: string, best: number): Stage {
  const rows = grid.split("/").map((r) => r.trim().split(/\s+/));
  const [h, w] = [rows.length, rows[0].length];
  const tiles: Tile[] = [];
  const rot0: number[] = [];
  for (const row of rows) {
    if (row.length !== w) throw new Error(`${id}: row length`);
    for (const tok of row) {
      const m = /^([ILTX#ilt])([0-4]?)([roygsbph]?)$/.exec(tok);
      const k = (m?.[1].toUpperCase() ?? "#") as Kind;
      const r = Number(m?.[2] || 0);
      if (!m || (k !== "#" && r > 3)) throw new Error(`${id}: bad cell ${tok}`);
      tiles.push({ k, fixed: m[1] !== k, stop: m[3] ? COLORS.indexOf(m[3]) : -1, deco: k === "#" ? r : 0 });
      rot0.push(k === "#" || k === "X" ? 0 : r);
    }
  }
  const stops = tiles.map((t, c) => [t.stop, c]).filter(([k]) => k >= 0).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
  return { id, name, w, h, tiles, rot0, start: portOf(sp, w, h), goal: portOf(gp, w, h), stops, best };
}
/** Stage → 字（作る道具・確かめる道具で 使う） */
export function gridText(st: Stage, rots: readonly number[] = st.rot0) {
  return Array.from({ length: st.h }, (_, y) =>
    Array.from({ length: st.w }, (_, x) => {
      const [t, r] = [st.tiles[y * st.w + x], rots[y * st.w + x]];
      return `${t.fixed ? t.k.toLowerCase() : t.k}${t.k === "#" ? t.deco : t.k === "X" ? "" : r}${t.stop >= 0 ? COLORS[t.stop] : ""}`;
    }).join(" "),
  ).join("/");
}
export const portText = (st: { w: number; h: number }, p: Port) => `${SIDES[p.side]}${p.side % 2 ? Math.floor(p.cell / st.w) : p.cell % st.w}`;

/* ───── ステージ 24（3 つの まとまり × 8） ───── */

export type Group = { name: string; ids: readonly string[] };
/** [id, 名前, スタート, ゴール, マス, best] */
const RAW: readonly (readonly [string, string, string, string, string, number])[] = [
  // 1：はじめて（I・L だけ。1-1〜1-3 は 手で 作った）
  ["1-1", "まっすぐ", "W1", "E1", "#0 #3 #0/I0 I1r I0/#3 #0 #4", 2],
  ["1-2", "まがりかど", "W0", "S2", "I0 I1o L0/#0 L1 I1/#3 #1 I0", 4],
  ["1-3", "くねくね", "W0", "E2", "L1 #0 I0/L2 I0y L3/#3 L1 L0", 7],
  ["1-4", "ふたりの おきゃくさん", "E1", "W0", "I0 L0 L3 L3/I1 L3p L1r L0/L3 #0 L3 L2", 8],
  ["1-5", "もりの みち", "W1", "N2", "L3 L1o L3h L1/L3 L3 L1 I2/#0 L2 L3 L1/L2 #0 #3 #0", 10],
  ["1-6", "うごかない せんろ", "N1", "E3", "l1 L2 L3 i2/L3r L0 L0 L1b/L1 L2 L2 i2/L1 I1 #0 l0", 9],
  ["1-7", "ジグザグ", "N2", "S2", "I1 L2 l0 L3/L0b L1 L3 L2/I3 L0r L3 L0/L3 I2 L1 L3", 12],
  ["1-8", "ぐるっと", "W2", "S0", "L3 I3 L1 L0/L3y L1 I3p #2/I0 L2 I1 L2/L0 I2 L2h #3", 12],
  // 2：えきめぐり（T じ・じゅうじ。2-3・2-7 は じゅうじを 2 回 とおる）
  ["2-1", "わかれみち", "S1", "W2", "I1 L0 I2 T2o/t3 T3p L2 l3/L2 T2 T1 L0/T2 T2 L0 #0", 12],
  ["2-2", "じゅうじ", "E1", "N2", "X I1 I0 L1/L2 L0g L2 L0/L0 L1 L3 L1/L3r X L2 L0", 12],
  ["2-3", "8\u00a0の じ", "S1", "W1", "L3 T3 l1 L0/L1p L3 X L2/I3 L0 L1o I2/I2 T0 l2r L2/T1 L1 L2 L1", 15],
  ["2-4", "みずうみ", "W3", "S4", "I0 #2 #2 #2 #0/L3o i3 L1 #2 X/l0 L1 L3 L1s T3/L1 L3 L2 i2 #2/L3 T3 L0r L1 T0", 16],
  ["2-5", "まちかど", "W2", "S2", "T3 T3 L0 L0 T2/X L1 i3 I3 I1/L1 I3 L0 L0b I1/T1 I2r T0 L2 I3/#4 #4 L0 I2p T1", 17],
  ["2-6", "とおまわり", "S0", "N3", "I3 T2b L0 L3 T3/T2 I1 L3 T0h I1/T1 L3 T1 L3 L2/L2 L0 I1o L0 L0/I2 L3 L2 I3 L2", 19],
  ["2-7", "こうさてん", "W1", "S1", "T0 T3 L2s L1g T0/T3 X L3 X L1/L1r T2 l1 L2 I3/L0 T1 L1 l1 L1/I3 L2 I1p L2 L1", 20],
  ["2-8", "えきめぐり", "W4", "N3", "T3 T2h T0 T2 I1/#1 L2 L0 T1 T3/T2r T3 T1 I0 L1/L2 X T3 L3 t1g/T3 L2 L3 T3 L2o", 18],
  // 3：ながい たび（3-8 は 8 色。とおる順に ドレミファソラシド）
  ["3-1", "もりの おく", "W4", "E1", "T2 I3 I0 L1h t1/I1b L1 L1 L2 I2/L3 L2 T3 T2y T2/#0 #0 t0 L1 #0/I0 I2 T0 T3 #3/#0 #0 #0 #3 X", 17],
  ["3-2", "やまの ふもと", "S3", "N3", "L2 #1 L2 L2 T0 l2y/L0 L0 L2 L0 L1 T1/L0b T3p l1 L2 L0r L2/L3 I0 L1 T3 T1 L1/T1 #1 X I3 L0 #0", 20],
  ["3-3", "はらっぱ", "S2", "N5", "#3 L3 T3 L0 T2 I1/L0 L0 I0h I2 I3 L1/#3 X I1 L0 T3 l2/L2 L2 T2 L2y L0 L0g/T1b I0 X I0 L2 L2/#0 L2 I0 T0 I0 #3", 22],
  ["3-4", "ゆうやけ", "S5", "N5", "#2 T2 T2g L2 I1 L1/L0 T0 T3 X l2 I2/l0 I2 L1b I1 L2 L1y/L2 L0 L3p T3 T2 I0/L0 #1 #0 L1 L1 L1/X T3 X I3 L1 L1", 25],
  ["3-5", "ほしぞら", "N4", "S3", "L0 I0 L1 T3 L1 I3/L3s T3 T0 l0 L1r t2/#3 I3 L2 L3g I2 i0/i2 T2 L3 L3 X L1/#1 T3h T2 I0 T0y T3/T2 L1 L3 L0 L0 L0", 27],
  ["3-6", "ゆきの みち", "N2", "S1", "L3 X L3 L0 #0 I0/L2 L2 #1 T2 L1o I2/#0 L3p T0 L1 I0 T0/T1h L0 L3 L1 I3 I1/T1 T1 i2s L0 X T3/t2 I3 T1 T0 L3 L1g", 26],
  ["3-7", "にじの はし", "N0", "S1", "L3 L0 l2 L3 L0p L3/L0 L2r T2 L0 L2 I3/I1 T1 L1 T2 L3 Xb/I2 L0 T3 I1 L3 L0/L1g T2 L1s X l3 T1/L2 L0h I2 L3 L0 L0", 30],
  ["3-8", "8\u00a0色の えき", "N4", "S4", "L0y I3 L1 L0 L2 #4/T3 L1g l0 X T2 I0/L3 L1 L2 L2r T0o I1/I3s t0 L2 X l1 L1/L3 L1 L1 L2 l3p T0/I3 T0 T2 L2b T1 L2h", 28],
];

export const GROUPS: readonly Group[] = [
  { name: "はじめて", ids: RAW.slice(0, 8).map((r) => r[0]) },
  { name: "えきめぐり", ids: RAW.slice(8, 16).map((r) => r[0]) },
  { name: "ながい たび", ids: RAW.slice(16, 24).map((r) => r[0]) },
];
export const STAGE_IDS: readonly string[] = RAW.map((r) => r[0]);
export const LAST_ID = RAW.length ? RAW[RAW.length - 1][0] : "";
export const nameOf = (id: string) => RAW.find((r) => r[0] === id)?.[1] ?? "";
const parsed = new Map<string, Stage>();
/** ステージ（はじめて ひらいたときに 読む） */
export function stageOf(id: string): Stage | null {
  const raw = RAW.find((r) => r[0] === id);
  if (!raw) return null;
  let st = parsed.get(id);
  if (!st) parsed.set(id, (st = parseStage(...raw)));
  return st;
}

/* ───── 作る道具（きょうの せんろ。ステージの 下書きにも 使った） ───── */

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
/** まぜる（どの ブラウザでも おなじ 順に なるように、sort は 使わない） */
function shuffle<T>(R: () => number, a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** 字から 種を作る */
export function seedOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 作り方：w × h・おきゃくさん stops 人・みちの 長さ len・best の はんい・T の わりあい pT・みちの X pX・じゅうじで 交わる 回数 cross・
 * うごかない マスの わりあい pin・とおれない マスの わりあい rock
 */
export type Spec = { w: number; h: number; stops: number; len: readonly [number, number]; best: readonly [number, number]; pT: number; pX: number; cross: number; pin: number; rock: number };

/** スタートから ゴールまでの でたらめな みち（長さ lo〜hi。cross 回まで、まっすぐ どうしで 交わってよい） */
function walk(R: () => number, w: number, h: number, sp: Port, gp: Port, lo: number, hi: number, cross: number): Step[] | null {
  const used = new Uint8Array(w * h);
  const path: Step[] = [];
  const [gx, gy] = [gp.cell % w, Math.floor(gp.cell / w)];
  let [left, crossed] = [2500, 0];
  const go = (c: number, a: number): boolean => {
    if (left-- <= 0) return false;
    const thru = used[c] !== 0;
    const outs = thru ? [opp(a)] : shuffle(R, [0, 1, 2, 3].filter((b) => b !== a));
    for (const b of outs) {
      const n = path.length + 1;
      const was = used[c];
      used[c] = thru ? 3 : b === opp(a) ? (a & 1 ? 2 : 1) : 3;
      path.push({ c, a: a as Side, b: b as Side });
      if (c === gp.cell && b === gp.side) {
        if (n >= lo) return true;
      } else {
        const nc = stepTo({ w, h }, c, b);
        const far = nc < 0 ? INF : Math.abs((nc % w) - gx) + Math.abs(Math.floor(nc / w) - gy) + 1;
        const ok = nc >= 0 && n + far <= hi && (!used[nc] || (used[nc] !== 3 && used[nc] !== (b & 1 ? 2 : 1) && crossed < cross && nc !== gp.cell && nc !== sp.cell));
        if (ok) {
          const x = used[nc] ? 1 : 0;
          crossed += x;
          if (go(nc, opp(b))) return true;
          crossed -= x;
        }
      }
      path.pop();
      used[c] = was;
    }
    return false;
  };
  return go(sp.cell, sp.side) ? path : null;
}

/** 種 seed と 作り方 sp から 1 まい（作れなければ null） */
export function makeStage(seed: number, sp: Spec, id = "d", name = "きょうの せんろ"): Stage | null {
  const R = rng(seed);
  const { w, h } = sp;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(R() * a.length)];
  // 6 れつの ステージは、えきを 上と下だけに（スマホで 左右に えきの ばしょが ないので）
  const sides: Side[] = w >= 6 ? [0, 2] : [0, 1, 2, 3];
  for (let tries = 0; tries < 40; tries++) {
    const s0 = pick(sides);
    const g0 = pick(sides.filter((s) => s !== s0));
    const portAt = (side: Side) => portOf(`${SIDES[side]}${Math.floor(R() * (side % 2 ? h : w))}`, w, h);
    const [start, goal] = [portAt(s0), portAt(g0)];
    if (start.cell === goal.cell) continue;
    const path = walk(R, w, h, start, goal, sp.len[0], sp.len[1], sp.cross);
    if (!path) continue;
    // みちの マス：どう とおるか
    const pass = new Map<number, Step[]>();
    for (const s of path) pass.set(s.c, [...(pass.get(s.c) ?? []), s]);
    const tiles: Tile[] = [];
    const want: number[] = [];
    for (let c = 0; c < w * h; c++) {
      const ps = pass.get(c);
      let k: Kind;
      if (!ps) {
        const v = R();
        k = v < sp.rock ? "#" : v < sp.rock + (sp.pX || sp.cross ? 0.07 : 0) ? "X" : pick(sp.pT ? (["I", "I", "L", "L", "L", "T", "T"] as const) : (["I", "I", "L", "L", "L"] as const));
      } else if (ps.length === 2) k = "X";
      else if (ps[0].b === opp(ps[0].a)) k = R() < sp.pX ? "X" : R() < sp.pT ? "T" : "I";
      else k = R() < sp.pT ? "T" : "L";
      // その みちに あう 向き（T は 2 つの うちから）
      const need = ps?.length === 1 ? bit(ps[0].a) | bit(ps[0].b) : 0;
      const fits = [0, 1, 2, 3].filter((r) => need && (armsOf(k, r) & need) === need);
      want.push(fits.length ? pick(fits) : Math.floor(R() * 4));
      const pinned = k !== "#" && k !== "X" && R() < (ps ? sp.pin : sp.pin * 0.6);
      tiles.push({ k, fixed: pinned, stop: -1, deco: k === "#" ? Math.floor(R() * 5) : 0 });
    }
    // おきゃくさん：みちを stops に 分けて、それぞれ 1 人（色は、とおる順に 低い音から）
    const cells = [...new Set(path.map((s) => s.c))].filter((c) => c !== start.cell || path.length < 4);
    const cols = shuffle(R, [0, 1, 2, 3, 4, 5, 6, 7]).slice(0, sp.stops).sort((a, b) => a - b);
    if (cells.length < sp.stops) continue;
    for (let i = 0; i < sp.stops; i++) {
      const [a, b] = [Math.floor((i * cells.length) / sp.stops), Math.floor(((i + 1) * cells.length) / sp.stops)];
      tiles[cells[a + Math.floor(R() * Math.max(1, b - a))]].stop = cols[i];
    }
    const stops = tiles.map((t, c) => [t.stop, c]).filter(([k]) => k >= 0).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
    // まぜる（みちの マスは 8 わりくらい ちがう向きに）
    for (let mix = 0; mix < 12; mix++) {
      const rot0 = tiles.map((t, c) => {
        if (!canSpin(t)) return t.k === "#" || t.k === "X" ? 0 : want[c];
        const r = Math.floor(R() * 4);
        return pass.has(c) && (armsOf(t.k, r) & armsOf(t.k, want[c])) === armsOf(t.k, want[c]) && R() < 0.8 ? (r + 1 + Math.floor(R() * 3)) & 3 : r;
      });
      const st: Stage = { id, name, w, h, tiles, rot0, start, goal, stops, best: 0 };
      if (route(st, rot0).ok) continue;
      const p = solve(st, rot0, 2e6);
      if (!p || !p.exact || p.cost < sp.best[0] || p.cost > sp.best[1]) continue;
      return { ...st, best: p.cost };
    }
  }
  return null;
}

/** きょうの せんろの 作り方（日づけの 種で 1 つ） */
const SPECS: readonly Spec[] = [
  { w: 5, h: 5, stops: 3, len: [11, 16], best: [9, 22], pT: 0.25, pX: 0.08, cross: 1, pin: 0.12, rock: 0.14 },
  { w: 5, h: 6, stops: 3, len: [13, 19], best: [10, 24], pT: 0.25, pX: 0.08, cross: 1, pin: 0.12, rock: 0.14 },
  { w: 6, h: 5, stops: 4, len: [13, 19], best: [10, 24], pT: 0.25, pX: 0.08, cross: 1, pin: 0.12, rock: 0.12 },
  { w: 6, h: 6, stops: 4, len: [15, 22], best: [12, 26], pT: 0.25, pX: 0.08, cross: 1, pin: 0.1, rock: 0.12 },
];
const daily = new Map<string, Stage>();
/** きょうの せんろ（日づけ YYYY-MM-DD から。だれでも おなじ） */
export function dailyOf(day: string): Stage {
  const hit = daily.get(day);
  if (hit) return hit;
  const seed = seedOf(`senro#${day}`);
  const sp = SPECS[(seed >>> 3) % SPECS.length];
  let st: Stage | null = null;
  for (let k = 0; !st && k < 40; k++) st = makeStage((seed + k * 0x9e3779b1) >>> 0, sp);
  // 作れなかったとき（check.mjs で、起きないことを 確かめた）は、さいごの ステージ
  const out = st ?? { ...(stageOf(LAST_ID) as Stage), id: "d", name: "きょうの せんろ" };
  daily.set(day, out);
  return out;
}
