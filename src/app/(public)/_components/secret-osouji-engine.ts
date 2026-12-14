/*
 * しろの おおそうじ（secret-osouji.tsx）の きまり。画面の ことは なにも 知らない（node からも そのまま 読みこめる。
 * 確かめ：.work/agent-v52-ok/check.mjs が 16 へやを ぜんぶ といて、めやす（par）と くらべる）
 * - へやは マスの ならび：# かべ・. ゆか・, ほこりの ある ゆか・@ しろ・小文字 おもちゃ・大文字 その色の はこ・c ねこ（ねている。とおれない）・空白 へやの そと。
 *   色は TOYS の じゅん（0 赤 〜 7 ピンク＝ド〜高いド）。どの おもちゃにも 同じ 色の はこが 1 つ
 * - しろは 1 マスずつ あるく。おもちゃは おすだけ（ひっぱれない）・1 こずつ（2 こ ならんでいたら うごかない）。はこに 入った おもちゃも また おせる
 * - どれも その色の はこに 入ったら かたづけ おわり
 * - solve：手数（あるく＋おす）が いちばん 少ない 答え（はばの ひろい さがし方。確かめと 手元の solve() 用）
 * - hint：いまから、おす 回数の いちばん 少ない 答えの つぎの 1 回（どこまで あるいて、どの おもちゃを どちらへ）。もう とけなければ "stuck"
 * - かどなどで もう はこへ はこべない 所（その おもちゃに とって）は live で わかる（ひっくりかえして ひっぱって しらべる）
 */

export type Dir = 0 | 1 | 2 | 3;
/** 0 上・1 右・2 下・3 左 */
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
/** おもちゃの 色（0 赤 ボール・1 オレンジ くるま・2 黄 あひる・3 緑 えほん・4 水色 つみき・5 青 ロボット・6 紫 くま・7 ピンク うさぎ） */
export const TOYS = "roygsbph";
/** マス：0 ゆか・1 かべ・2 へやの そと・3 ねこ */
export const [FLOOR, WALL, OUT, CAT] = [0, 1, 2, 3] as const;

export type RoomDef = { name: string; map: readonly string[]; par: number };
export type Level = {
  w: number;
  h: number;
  cell: Uint8Array;
  start: number;
  /** おもちゃの 色・はじめの 場所・はこ（どれも 同じ じゅん＝色の じゅん） */
  colors: number[];
  toys0: number[];
  spots: number[];
  cat: number;
  /** おもちゃごとに、そこから はこまで おしていける マス（1） */
  live: Uint8Array[];
  /** ほこり（へやの 字の ,。どれも とちゅうで しろが とおれる 所＝check.mjs で 確かめる） */
  dust: number[];
};
export type State = { at: number; toys: readonly number[] };

/** となりの マス（そとなら -1） */
export function next(lv: Level, c: number, d: number) {
  const [x, y] = [(c % lv.w) + DX[d], Math.floor(c / lv.w) + DY[d]];
  return x < 0 || y < 0 || x >= lv.w || y >= lv.h ? -1 : y * lv.w + x;
}
const back = (d: number) => ((d + 2) % 4) as Dir;
const open = (lv: Level, c: number) => c >= 0 && lv.cell[c] === FLOOR;

export function parse(def: RoomDef): Level {
  const h = def.map.length;
  const w = Math.max(...def.map.map((r) => r.length));
  if (w * h > 64) throw new Error(`${def.name}：へやが 大きすぎる`);
  const cell = new Uint8Array(w * h).fill(OUT);
  const [toyAt, spotAt] = [new Array<number>(8).fill(-1), new Array<number>(8).fill(-1)];
  let [start, cat] = [-1, -1];
  const dust: number[] = [];
  def.map.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const [ch, i] = [row[x] ?? " ", y * w + x];
      const t = TOYS.indexOf(ch.toLowerCase());
      if (ch === "#") cell[i] = WALL;
      else if (ch === "c") cell[i] = CAT;
      else if (ch !== " ") cell[i] = FLOOR;
      if (ch === "c") cat = i;
      else if (ch === ",") dust.push(i);
      else if (ch === "@") start = i;
      else if (t >= 0 && ch === TOYS[t]) toyAt[t] = i;
      else if (t >= 0) spotAt[t] = i;
      else if (!"#. ".includes(ch)) throw new Error(`${def.name}：しらない 字 ${ch}`);
    }
  });
  const colors = toyAt.map((p, c) => (p >= 0 ? c : -1)).filter((c) => c >= 0);
  if (start < 0 || !colors.length || colors.length > 5 || toyAt.some((p, c) => (p >= 0) !== (spotAt[c] >= 0))) throw new Error(`${def.name}：しろ・おもちゃ・はこが あわない`);
  const lv: Level = { w, h, cell, start, colors, toys0: colors.map((c) => toyAt[c]), spots: colors.map((c) => spotAt[c]), cat, live: [], dust };
  lv.live = lv.spots.map((s) => liveFrom(lv, s));
  return lv;
}

/** はこ s へ おしていける マス（はこから ぎゃくに ひっぱって しらべる） */
function liveFrom(lv: Level, s: number) {
  const live = new Uint8Array(lv.w * lv.h);
  const q = [s];
  live[s] = 1;
  for (let qi = 0; qi < q.length; qi++)
    for (let d = 0; d < 4; d++) {
      // おもちゃが p から q[qi] へ（しろは p の うしろ）
      const p = next(lv, q[qi], back(d));
      if (!open(lv, p) || live[p] || !open(lv, next(lv, p, back(d)))) continue;
      live[p] = 1;
      q.push(p);
    }
  return live;
}

/** しろが あるいて いける マス（おもちゃは よける） */
export function flood(lv: Level, toys: readonly number[], at: number) {
  const reach = new Uint8Array(lv.w * lv.h);
  const q = [at];
  reach[at] = 1;
  for (let qi = 0; qi < q.length; qi++)
    for (let d = 0; d < 4; d++) {
      const n = next(lv, q[qi], d);
      if (!open(lv, n) || reach[n] || toys.includes(n)) continue;
      reach[n] = 1;
      q.push(n);
    }
  return reach;
}

/** しろを d へ 1 マス（おもちゃが あれば おす）。うごけなければ null。push は おした おもちゃの 番号（-1 は あるいた だけ） */
export function move(lv: Level, st: State, d: number): { st: State; push: number } | null {
  const n = next(lv, st.at, d);
  if (!open(lv, n)) return null;
  const i = st.toys.indexOf(n);
  if (i < 0) return { st: { at: n, toys: st.toys }, push: -1 };
  const m = next(lv, n, d);
  if (!open(lv, m) || st.toys.includes(m)) return null;
  const toys = st.toys.slice();
  toys[i] = m;
  return { st: { at: n, toys }, push: i };
}

export const solved = (lv: Level, toys: readonly number[]) => toys.every((p, i) => p === lv.spots[i]);
/** もう はこへ はこべない おもちゃ（-1 は なし） */
export const stuckToy = (lv: Level, toys: readonly number[]) => toys.findIndex((p, i) => !lv.live[i][p]);

/** しろの 場所と おもちゃの 場所を 1 つの 数に（64 マスまで・おもちゃ 5 こまで） */
const enc = (at: number, toys: readonly number[]) => toys.reduceRight((k, p) => k * 64 + p, 0) * 64 + at;
function dec(k: number, n: number): State {
  const at = k % 64;
  const toys: number[] = [];
  let r = (k - at) / 64;
  for (let i = 0; i < n; i++) {
    toys.push(r % 64);
    r = (r - (r % 64)) / 64;
  }
  return { at, toys };
}

/** いちばん 手数の 少ない 答え（あるく＋おす）。見つからなければ null（cap は しらべる 数の 上限） */
export function solve(lv: Level, st: State, cap = 6_000_000): Dir[] | null {
  if (solved(lv, st.toys)) return [];
  if (stuckToy(lv, st.toys) >= 0) return null;
  const k0 = enc(st.at, st.toys);
  const prev = new Map<number, number>([[k0, -1]]);
  const q = [k0];
  for (let qi = 0; qi < q.length; qi++) {
    const s = dec(q[qi], st.toys.length);
    for (let d = 0; d < 4; d++) {
      const r = move(lv, s, d);
      if (!r || (r.push >= 0 && !lv.live[r.push][r.st.toys[r.push]])) continue;
      const k = enc(r.st.at, r.st.toys);
      if (prev.has(k)) continue;
      prev.set(k, q[qi] * 4 + d);
      if (r.push >= 0 && solved(lv, r.st.toys)) {
        const out: Dir[] = [];
        for (let c = k; c !== k0; ) {
          const v = prev.get(c) ?? 0;
          out.push((v % 4) as Dir);
          c = (v - (v % 4)) / 4;
        }
        return out.reverse();
      }
      if (prev.size > cap) return null;
      q.push(k);
    }
  }
  return null;
}

/** しろが at から targets の どれかまで あるく みち（おもちゃは おさない）。いけなければ null */
export function walk(lv: Level, st: State, targets: readonly number[]): Dir[] | null {
  if (targets.includes(st.at)) return [];
  const from = new Int16Array(lv.w * lv.h).fill(-1);
  const q = [st.at];
  from[st.at] = 4;
  for (let qi = 0; qi < q.length; qi++)
    for (let d = 0; d < 4; d++) {
      const n = next(lv, q[qi], d);
      if (!open(lv, n) || from[n] >= 0 || st.toys.includes(n)) continue;
      from[n] = d;
      if (targets.includes(n)) {
        const out: Dir[] = [];
        for (let c = n; c !== st.at; c = next(lv, c, back(from[c]))) out.push(from[c] as Dir);
        return out.reverse();
      }
      q.push(n);
    }
  return null;
}

export type Hint = { path: Dir[]; toy: number; d: Dir; pushes: number };
/**
 * つぎに おす 1 回（おす 回数が いちばん 少ない 答えの はじめ）。
 * "done" もう かたづいた・"stuck" もう とけない（はじめから）・"big" しらべきれない
 */
export function hint(lv: Level, st: State, cap = 600_000): Hint | "done" | "stuck" | "big" {
  if (solved(lv, st.toys)) return "done";
  if (stuckToy(lv, st.toys) >= 0) return "stuck";
  type Node = { at: number; toys: readonly number[]; first: number; n: number };
  const seen = new Set<number>();
  const q: Node[] = [{ at: st.at, toys: st.toys, first: -1, n: 0 }];
  for (let qi = 0; qi < q.length; qi++) {
    const { at, toys, first, n } = q[qi];
    const reach = flood(lv, toys, at);
    const key = enc(reach.indexOf(1), toys);
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > cap) return "big";
    for (let i = 0; i < toys.length; i++)
      for (let d = 0; d < 4; d++) {
        const [b, m] = [next(lv, toys[i], back(d)), next(lv, toys[i], d)];
        if (b < 0 || !reach[b] || !open(lv, m) || toys.includes(m) || !lv.live[i][m]) continue;
        const nt = toys.slice();
        nt[i] = m;
        const f = first < 0 ? i * 4 + d : first;
        if (solved(lv, nt)) {
          const [toy, dd] = [Math.floor(f / 4), (f % 4) as Dir];
          return { path: walk(lv, st, [next(lv, st.toys[toy], back(dd))]) ?? [], toy, d: dd, pushes: n + 1 };
        }
        q.push({ at: toys[i], toys: nt, first: f, n: n + 1 });
      }
  }
  return "stuck";
}

/** 答えの 字（U R D L）⇄ 向き */
export const DIR_CH = "URDL";
export const toText = (ds: readonly Dir[]) => ds.map((d) => DIR_CH[d]).join("");
export const fromText = (t: string) => [...t].map((ch) => DIR_CH.indexOf(ch.toUpperCase())).filter((d): d is Dir => d >= 0);
