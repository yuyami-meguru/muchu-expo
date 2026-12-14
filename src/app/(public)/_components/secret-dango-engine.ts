/*
 * しろの だんごや の 決まりと、とく 道具（画面 secret-dango.tsx と、手元の 道具 .work/agent-v52-dg/gen.mjs・check.mjs で 使う。import なし）
 * - くしは 下から 上への 文字の ならび（1 文字が だんご 1 こ）。1 本に CAP こまで。色の 文字は CH（r ド … h 高いド・w しろ＝はなみだんご）
 * - うごかす：上の おなじ 色の ひとかたまりを、から の くしか、上が おなじ 色で あいている くしへ（はいる だけ。のこりは もとの くしに）
 * - できあがり：CAP こ ぜんぶ おなじ 色。どの くしも から か できあがり なら クリア
 * - とく：A*。見つもり（est）は「かならず うごかす ひとかたまりの 数」なので、weight 1 なら いちばん 少ない 手が 出る。
 *   step(n) で 少しずつ すすめる（画面が かたまらないように。手元の 道具は 1 回で さいごまで）
 */
export const CAP = 4;
/** 色の 文字（ならびは バンダナの 8 色＝ドレミファソラシド。さいごの w は はなみだんごの しろ） */
export const CH = "roygsbphw";
export type Board = readonly string[];
export type Move = readonly [from: number, to: number];

const topOf = (s: string) => s[s.length - 1];
/** 上の おなじ 色の ひとかたまりの 数 */
export function runOf(s: string) {
  let k = 0;
  while (k < s.length && s[s.length - 1 - k] === s[s.length - 1]) k++;
  return k;
}
export const isDone = (s: string) => s.length === CAP && runOf(s) === CAP;
export const isClear = (b: Board) => b.every((s) => !s || isDone(s));
/** from の 上を to へ のせられるか（できあがった くしは うごかさない） */
export function canMove(b: Board, from: number, to: number) {
  const a = b[from];
  const t = b[to];
  return from !== to && !!a && !isDone(a) && t !== undefined && t.length < CAP && (!t || topOf(t) === topOf(a));
}
/** うごく だんごの 数 */
export const amountOf = (b: Board, from: number, to: number) => Math.min(runOf(b[from]), CAP - b[to].length);
export function apply(b: Board, from: number, to: number): string[] {
  const k = amountOf(b, from, to);
  const out = b.slice();
  out[to] = b[to] + b[from].slice(b[from].length - k);
  out[from] = b[from].slice(0, b[from].length - k);
  return out;
}
/** 意味の ある 手（ひと色だけの くしを から の くしへ うつす・2 本目からの から へ は、はぶく） */
export function movesOf(b: Board): Move[] {
  const out: Move[] = [];
  b.forEach((s, from) => {
    if (!s || isDone(s)) return;
    const one = runOf(s) === s.length;
    let empty = false;
    b.forEach((t, to) => {
      if (to === from || t.length >= CAP) return;
      if (!t) {
        if (one || empty) return;
        empty = true;
        out.push([from, to]);
      } else if (topOf(t) === topOf(s)) out.push([from, to]);
    });
  });
  return out;
}
/** うごかせる 手が 1 つも ない（もどす しか ない） */
export const isStuck = (b: Board) => !isClear(b) && b.every((_, from) => b.every((__, to) => !canMove(b, from, to)));
/** 見つもり：上に ほかの 色が のっている ひとかたまり（かならず 1 回 うごく）＋ いちばん 下に ある おなじ 色の かたまりの 2 つ目から */
export function est(b: Board) {
  let m = 0;
  const base = new Set<string>();
  for (const s of b) {
    if (!s) continue;
    for (let i = 1; i < s.length; i++) if (s[i] !== s[i - 1]) m++;
    if (base.has(s[0])) m++;
    else base.add(s[0]);
  }
  return m;
}
/** くしの ならびを 気に しない 形（おなじ 形を 2 回 しらべない） */
export const keyOf = (b: Board) => [...b].sort().join(",");

type Seen = { g: number; up: string; mv: Move | null; b: string[]; closed: boolean };
/**
 * A*（weight 1 で いちばん 少ない 手。2 より 大きいと はやいが 少し 遠まわり）。
 * step(n)：n こ しらべる。"found"（path() で 手の ならび）・"none"（どう しても とけない）・"go"（しらべている とちゅう）
 */
export function search(start: Board, weight = 1) {
  const seen = new Map<string, Seen>();
  // ヒープ（f の 小さい 順・おなじ なら 深い 順）
  const heap: { f: number; g: number; k: string }[] = [];
  const less = (a: number, b: number) => heap[a].f < heap[b].f || (heap[a].f === heap[b].f && heap[a].g > heap[b].g);
  const swap = (a: number, b: number) => {
    const t = heap[a];
    heap[a] = heap[b];
    heap[b] = t;
  };
  const push = (f: number, g: number, k: string) => {
    heap.push({ f, g, k });
    for (let i = heap.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!less(i, p)) break;
      swap(i, p);
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length && last) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [i * 2 + 1, i * 2 + 2];
        let m = i;
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === i) break;
        swap(i, m);
        i = m;
      }
    }
    return top;
  };
  const k0 = keyOf(start);
  seen.set(k0, { g: 0, up: "", mv: null, b: start.slice(), closed: false });
  push(est(start) * weight, 0, k0);
  let goal = "";
  let expanded = 0;
  return {
    step(n: number): "found" | "none" | "go" {
      if (goal) return "found";
      for (let i = 0; i < n; i++) {
        const top = heap.length ? pop() : null;
        if (!top) return "none";
        const s = seen.get(top.k);
        if (!s || s.closed || top.g > s.g) continue;
        s.closed = true;
        expanded++;
        if (isClear(s.b)) {
          goal = top.k;
          return "found";
        }
        for (const mv of movesOf(s.b)) {
          const nb = apply(s.b, mv[0], mv[1]);
          const k = keyOf(nb);
          const old = seen.get(k);
          const g = s.g + 1;
          if (old && (old.closed || old.g <= g)) continue;
          seen.set(k, { g, up: top.k, mv, b: nb, closed: false });
          push(g + est(nb) * weight, g, k);
        }
      }
      return "go";
    },
    /** 見つけた 手の ならび（はじめの くしの ならびで） */
    path(): Move[] {
      const out: Move[] = [];
      for (let s = seen.get(goal); s?.mv; s = seen.get(s.up)) out.push(s.mv);
      return out.reverse();
    },
    get expanded() {
      return expanded;
    },
    get size() {
      return seen.size;
    },
  };
}
/** さいごまで とく（手元の 道具・小さい だんごや 用）。とけなければ null */
export function solve(b: Board, weight = 1, budget = Infinity) {
  const s = search(b, weight);
  let r: "found" | "none" | "go" = "go";
  for (let used = 0; r === "go" && used < budget; used += 4096) r = s.step(Math.min(4096, budget - used));
  return r === "found" ? s.path() : null;
}

/* ───── 作る（たねから いつも おなじ だんごや） ───── */

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/**
 * colors の 色を 4 こずつ まぜて、n 本の くしに くばる（さいごの empty 本は から）。
 * のこりの くしが ちょうど うまる ときは ぜんぶ 4 こ、あまる ときは ばらばらの 高さ。はじめから できあがりの くしは 作らない
 */
export function deal(seed: number, colors: string, n: number, empty: number): string[] {
  const r = rng(seed);
  for (let tries = 0; ; tries++) {
    const bag = [...colors].flatMap((c) => Array<string>(CAP).fill(c));
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = bag[i];
      bag[i] = bag[j];
      bag[j] = t;
    }
    const use = n - empty;
    const out: string[] = Array<string>(n).fill("");
    if (bag.length === use * CAP) bag.forEach((c, i) => (out[Math.floor(i / CAP)] += c));
    else
      for (const c of bag) {
        const open = out.slice(0, use).flatMap((s, i) => (s.length < CAP ? [i] : []));
        out[open[Math.floor(r() * open.length)]] += c;
      }
    if (tries > 50 || !out.some(isDone)) return out;
  }
}

/**
 * きょうの だんご（日づけ YYYY-MM-DD から いつも おなじ）。色は 4〜6・から の くし 2 本。
 * とけて、てほんが 色の 数 × 2 ＋ 3 手 いじょう の ものを たねを かえながら さがす。てほんは いちばん 少ない 手、
 * ちゅうもんは てほんの 手で さいしょに できあがる 色（かならず かなえられる）
 */
export function dailyOf(day: string): { board: string[]; par: number; order: string } {
  const h = hashOf(`dango:${day}`);
  const r = rng(h);
  const k = 4 + Math.floor(r() * 3);
  const pool = [...CH.slice(0, 8)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = pool[i];
    pool[i] = pool[j];
    pool[j] = t;
  }
  const cols = pool
    .slice(0, k)
    .sort((a, b) => CH.indexOf(a) - CH.indexOf(b))
    .join("");
  for (let t = 0; t < 400; t++) {
    const b = t < 399 ? deal(h + t * 7919, cols, k + 2, 2) : ["yrrb", "ygby", "bbyg", "rrgg", "", ""];
    if (t < 60 && b.some((x) => x && runOf(x) >= 3)) continue;
    const p = solve(b, 1, 60000);
    if (!p || (t < 60 && p.length < k * 2 + 3)) continue;
    let x: Board = b;
    let order = "";
    for (const [f, to] of p) {
      x = apply(x, f, to);
      order = x.find(isDone)?.[0] ?? "";
      if (order) break;
    }
    return { board: b, par: p.length, order };
  }
  return { board: ["yrrb", "ygby", "bbyg", "rrgg", "", ""], par: 9, order: "g" };
}
