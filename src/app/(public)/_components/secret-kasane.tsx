"use client";

/*
 * いろかさね（ひみつのホーム）。v0.45.0（2026-12-03 ユーザー「15 周目も足す」）
 * 4 × 4 の おぼんの上で、紙を ぜんぶ いっしょに すべらせる。同じ色の紙が ぶつかると、かさなって つぎの色に なり、その色の音が鳴る。
 * 白 → 赤（ド）→ オレンジ（レ）→ 黄色（ミ）→ 緑（ファ）→ 水色（ソ）→ 青（ラ）→ 紫（シ）→ ピンク（高いド）→ にじいろ。
 * にじいろを 2 まい かさねると、色の光が ぜんぶ かさなって 白に もどる（「同じ白から、それぞれの色へ」を ひとまわり）。決まりは secret-kasane-engine.ts
 * - うごかし方：おぼんの上を なぞる（18px で 1 回。1 本の指で 1 方向。たたいただけでは うごかない）・下の矢印のボタン・矢印キーか W A S D
 *   （キーは、おぼんか その まわりのボタンを 選んでいるときだけ。ほかでは ふつうに ページが動く）。うごいている間に うごかした分は、順番まちに入る（4 つまで）
 * - 紙は、かさねた色が 下の ふちに 1 段ずつ見える（分厚くなる）。色だけに たよらないように、音の名前を書く
 * - ［ひとつ もどす］は 1 回の遊びで 3 回まで（おしまいのあとでも）。［はじめから］は、とちゅうなら 1 度 たしかめる
 * - 緑を はじめて つくると、きょうのおねがい track("kasane")（1 回の遊びで 1 度）。ピンクを はじめて つくると、お祝いが出て、
 *   かさなって 0.8 秒後に ひみつ unlock("kasane")（それより早く ページを離れたら、そのとき）
 * - 記録は その端末だけ（localStorage の muchu-kasane。{ v: 1, best: いちばん多い まい数, top: いちばん上の色 1〜10, plays: 遊んだ回数,
 *   game: 無し＝null か { cells, score, moves, undo: { left: もどせる回数, past: 前の盤（3 つまで） }, made: この回で つくった いちばん上の色 } }）。
 *   とちゅうの盤は 1 手ごとに残して、つぎに開いたときに つづきから。読めない・書けないブラウザでも遊べる
 * - はじめての人の盤は、よこに すべらせると すぐ かさなる形。動きは CSS だけ（待っているあいだは、タイマーも コマも 回さない）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { rng, SCALE } from "./opening/util";
import { canMove, deal, emptyOf, GREEN, PINK, RAINBOW, slide, spawn, type Cells, type Dir, type Slide } from "./secret-kasane-engine";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-kasane.css";

/* ───── 押したとき・時計の中だけで呼ぶ道具（乱数・画面の設定・音） ───── */

const DEV = process.env.NODE_ENV !== "production";
let dice: () => number = () => Math.random();
const rand = () => dice();
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）。gap 秒ずつ ずらす・at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}

/* ───── 色・音の名前・ことば（1 白〜10 にじいろ） ───── */

const COLORS = ["", "白", "赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク", "にじいろ"] as const;
/** 紙に書く字（ピンクには「高い」も書く） */
const NOTES = ["", "白", "ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド", "にじ"] as const;
/** 「赤（ド）」 */
const nameOf = (v: number) => (v < 2 || v >= RAINBOW ? COLORS[v] : `${COLORS[v]}（${v === PINK ? "高い ド" : NOTES[v]}）`);
const LADDER = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const DIR_NAME = ["左", "上", "右", "下"] as const;
const HELLO = "紙を すべらせて、かさねよう！";
const WOW = ["", "", "ド！ 赤い 紙に なったよ", "レ！ オレンジが できた", "ミ！ 黄色だ。いい 音！", "ファ！ 緑が できたよ！", "ソ！ 水色、きれいだね", "ラ！ 青まで きたよ！", "シ！ 紫だ。すごい！", "高い ド！ ピンクだ！", "わあ、にじいろだ！"] as const;
const CHEER = ["だいじょうぶ。かさなる 所を さがそう", "おちついて。ゆっくりで いいよ", "あと 少し！ がんばれ！"] as const;
const goalOf = (v: number) => (v >= RAINBOW ? "にじいろを もう 1 まい！" : `つぎは ${nameOf(v + 1)}！`);
const endOf = (v: number) => (v >= PINK ? "8\u00a0色 そろえたね。すごい！" : v === PINK - 1 ? "おしい！ ピンクまで あと 1\u00a0色" : v > GREEN ? "いい 音が いっぱい 鳴ったね" : "また あそぼうね！");
/** お祝い（9 ピンク・10 にじいろ・1 白に もどった） */
const PARTY: Record<number, readonly [title: string, a: string, b: string]> = {
  [PINK]: ["8\u00a0色 そろった！", "同じ白から、それぞれの色へ。", "つぎは、にじいろ！"],
  [RAINBOW]: ["にじいろ かんせい！", "ぜんぶの 色が、", "1 まいに なったよ。"],
  1: ["まっ白に もどった！", "色の 光が ぜんぶ かさなると、", "白に なるんだよ。"],
};

/* ───── 記録（localStorage の muchu-kasane） ───── */

const KEY = "muchu-kasane";
/** 1 回の遊びで もどせる回数 */
const UNDO = 3;
type Past = { cells: Cells; score: number; moves: number };
type Saved = Past & { undo: { left: number; past: readonly Past[] }; made: number };
type Rec = { v: 1; best: number; top: number; plays: number; game: Saved | null };
const NONE: Rec = { v: 1, best: 0, top: 0, plays: 0, game: null };
let rec: Rec | null = null;
/** 0〜max の整数なら その数、ちがえば −1 */
const num = (x: unknown, max = 9_999_999) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= max ? x : -1);

function readPast(o: unknown): Past | null {
  const p = o as Partial<Record<keyof Past, unknown>> | null;
  if (!p || typeof p !== "object" || !Array.isArray(p.cells) || p.cells.length !== 16 || !p.cells.every((v) => num(v, RAINBOW) >= 0) || !p.cells.some(Boolean)) return null;
  return { cells: p.cells as number[], score: Math.max(0, num(p.score)), moves: Math.max(0, num(p.moves)) };
}
function readGame(o: unknown): Saved | null {
  const p = readPast(o);
  if (!p || !canMove(p.cells)) return null;
  const { undo, made } = o as { undo?: { left?: unknown; past?: unknown } | null; made?: unknown };
  const left = Math.max(0, num(undo?.left, UNDO));
  const past = (Array.isArray(undo?.past) ? undo.past : []).map(readPast).filter((x): x is Past => !!x);
  // 盤にある色（赤より上は、つくらないと出ない）より 下には ならない
  const high = Math.max(...p.cells);
  return { ...p, undo: { left, past: past.slice(Math.max(0, past.length - left)) }, made: Math.max(1, num(made, RAINBOW), high > 2 ? high : 1) };
}
function getRec(): Rec {
  if (rec) return rec;
  rec = NONE;
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Record<keyof Rec, unknown>> | null;
    if (o && typeof o === "object") rec = { v: 1, best: Math.max(0, num(o.best)), top: Math.max(0, num(o.top, RAINBOW)), plays: Math.max(0, num(o.plays)), game: readGame(o.game) };
  } catch {
    /* 読めないブラウザでも遊べる */
  }
  return rec;
}
function saveRec(p: Partial<Rec>) {
  rec = { ...getRec(), ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは つづけられる */
  }
}

/* ───── ドット絵（しろの顔・矢印・指） ───── */

/** しろ（sprites.tsx の shiro。顔の 7 段だけ かえる） */
const FACES = {
  base: "kwk.kwwwwwwwwwwk../.k..kwwwwwkwwkwk../....kwwwwwkwwkwk../....kwwwwhwwwwhk../....kwwwwwwkkwwk../...kkwwwwwwwwwwkk./....kwwwwwwwwwwk..",
  smile: "kwk.kwwwwwwwwwwk../.k..kwwwwwwwwwwk../....kwwkwkwkwkwk../....kwhkwwwkwwhk../....kwwwwkwkkwwk../...kkwwwwwkwwwwkk./....kwwwwwwwwwwk..",
  happy: "kwk.kwwwwwwwwwwk../.k..kwwwkwwwkwwk../....kwwkwkwkwkwk../....kwhwwwwwwwhk../....kwwwwkkkwwwk../..kkkwwwwkrkwwwkkk/....kwwwwwkwwwwk..",
  oh: "kwk.kwwkkwwkkwwk.s/.k..kwwkkwwkkwkss/....kwwkkwwkkwkss/....khwwwwwwwwhk../....kwwwwkkwwwwk../..kkkwwwkrrkwwwkkk/....kwwwwkkwwwwk..",
};
type Face = keyof typeof FACES;
const LETTER = "wwroygsbph";
const shiros = new Map<string, readonly string[]>();
/** はちまきを、色 v に そめた しろ（布のかげは CSS の color。にじいろは たてじま） */
function shiroOf(face: Face, v: number) {
  const key = `${face}${v}`;
  let rows = shiros.get(key);
  if (!rows) {
    const dye = (x: number) => (v < RAINBOW ? LETTER[v] : LETTER[2 + Math.min(7, x >> 1)]);
    const paint = (c: string, x: number, y: number) => {
      if (c === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1))) return dye(x);
      return c === "l" && y === 5 && v > 1 ? (v < RAINBOW ? "c" : dye(x)) : c;
    };
    rows = [...SPRITES.shiro.slice(0, 6), ...FACES[face].split("/"), ...SPRITES.shiro.slice(13)].map((r, y) => [...r].map((c, x) => paint(c, x, y)).join(""));
    shiros.set(key, rows);
  }
  return rows;
}
const ARROW = ["....c....", "...ccc...", "..ccccc..", ".ccccccc.", "ccccccccc", "...ccc...", "...ccc...", "...ccc...", "...ccc..."];
const FINGER = ["....kk......", "...kwwk.....", "...kwwk.....", "...kwwkkk...", "...kwwkwwkk.", ".kkkwwkwwkwk", "kwwkwwwwwwwk", "kwwwwwwwwwwk", ".kwwwwwwwwwk", "..kwwwwwwwwk", "..kwwwwwwwk.", "...kkkkkkkk."];

/* ───── 1 回のようす ───── */

/** 紙 1 まい。fx：new 新しく出た・pop かさなった・first はじめての色 */
type Tile = { id: number; v: number; at: number; fx: "" | "new" | "pop" | "first" };
/** slide：すべっている・wait：もう動けない（けっかの前）・party：お祝い・over：けっか */
type Phase = "play" | "slide" | "wait" | "party" | "over";
/** はじめての人の盤（よこに すべらせると かさなる） */
const FIRST: Cells = Array.from({ length: 16 }, (_, i) => (i === 5 || i === 6 ? 1 : 0));
/**
 * made：この回で つくった いちばん上の色・left：もどせる回数・back：もどせる盤がある・gain：いま かさねた まい数・ms：すべる長さ・
 * party：お祝いの色・record：新記録・first：はじめての盤・armed：札のボタンを押せる（出てすぐの 押しまちがいを ふせぐ）
 */
const START = {
  phase: "play" as Phase,
  cells: FIRST,
  tiles: FIRST.flatMap((v, at): Tile[] => (v ? [{ id: at, v, at, fx: "" }] : [])),
  ...{ score: 0, moves: 0, made: 1, left: UNDO, gain: 0, ms: 0, best: 0, top: 0, party: 0 },
  ...{ back: false, ask: false, armed: true, record: false, first: true },
  face: "smile" as Face,
  say: "紙を よこに すべらせてみて！",
  said: "",
};
type Snap = typeof START;
/** 時間（ミリ秒）：すべる・順番まちがあるとき・けっかまで・ひみつまで・札のボタンを押せるまで */
const T = { slide: 120, fast: 75, over: 750, reward: 800, arm: 700 };

function createGame() {
  let s: Snap = START;
  let loaded = false;
  let id = 100;
  let past: readonly Past[] = [];
  let queue: Dir[] = [];
  /** すべり終わったときに すること・これから渡す ひみつ・ひとことを出しておく手の数 */
  let pend: (() => void) | null = null;
  let reward: (() => void) | null = null;
  let keep = 0;
  const timers = new Set<number>();
  const subs = new Set<() => void>();
  const set = (p: Partial<Snap>) => {
    // 同じ文が続いても、読み上げるように
    s = { ...s, ...p, ...(p.said && p.said === s.said ? { said: `${p.said} ` } : null) };
    for (const f of subs) f();
  };
  const later = (ms: number, f: () => void) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      f();
    }, ms);
    timers.add(t);
  };
  const clear = () => {
    for (const t of timers) window.clearTimeout(t);
    timers.clear();
    pend = null;
    queue = [];
  };
  const flush = () => {
    const f = pend;
    pend = null;
    f?.();
  };
  const giveReward = () => {
    const f = reward;
    reward = null;
    f?.();
  };
  const tilesOf = (cells: Cells, fx: Tile["fx"] = ""): Tile[] => cells.flatMap((v, at) => (v ? [{ id: ++id, v, at, fx }] : []));
  const persist = (p: Past, made: number, left: number) => saveRec({ top: Math.max(getRec().top, made), game: { ...p, undo: { left, past }, made } });
  /** 記録から（とちゅうの盤があれば つづき） */
  const load = (): Snap => {
    loaded = true;
    clear();
    const { best, top, plays, game } = getRec();
    const base = { ...START, best, top, first: false, say: HELLO };
    past = game?.undo.past ?? [];
    if (game) return { ...base, cells: game.cells, tiles: tilesOf(game.cells), score: game.score, moves: game.moves, made: game.made, left: game.undo.left, back: past.length > 0, say: game.moves ? "おかえり！ つづきから どうぞ" : HELLO };
    if (!plays) return { ...START, best, top };
    const cells = deal(rand);
    return { ...base, cells, tiles: tilesOf(cells) };
  };
  const get = () => {
    if (!loaded) s = load();
    return s;
  };

  /** うごかす（うごかせなければ false）。記録・音・ごほうびは ここで、見た目は すべり終わってから（settle） */
  function go(dir: Dir): boolean {
    const r = slide(s.cells, dir);
    const x = r.moved ? spawn(r.cells, rand) : null;
    if (!x) return false;
    const ms = calm() ? 0 : queue.length ? T.fast : T.slide;
    const was = s.made;
    const made = Math.max(was, ...r.made.map((m) => m.v));
    const now: Past = { cells: r.cells.map((v, i) => (i === x.at ? x.v : v)), score: s.score + r.gain, moves: s.moves + 1 };
    if (!s.moves && s.left === UNDO) saveRec({ plays: getRec().plays + 1 });
    past = s.left ? [...past, { cells: s.cells, score: s.score, moves: s.moves }].slice(-s.left) : [];
    persist(now, made, s.left);
    sing(r, was, ms / 1000);
    if (was < GREEN && made >= GREEN) track("kasane");
    if (was < PINK && made >= PINK) {
      reward = () => unlock("kasane");
      window.setTimeout(giveReward, ms + T.reward);
    }
    const to = new Map(r.steps.map((p) => [p.from, p.to]));
    set({ phase: "slide", ms, first: false, tiles: s.tiles.map((t) => ({ ...t, at: to.get(t.at) ?? t.at, fx: "" })) });
    pend = () => settle(dir, r, x, now, made);
    if (ms) later(ms, flush);
    else flush();
    return true;
  }

  /** すべり終わった：かさなった紙・新しい紙を出す */
  function settle(dir: Dir, r: Slide, x: { at: number; v: number }, now: Past, made: number) {
    const was = s.made;
    const gone = new Set(r.made.map((m) => m.at));
    const tiles: Tile[] = [...s.tiles.filter((t) => !gone.has(t.at)), ...r.made.map((m): Tile => ({ id: ++id, ...m, fx: m.v > was ? "first" : "pop" })), { id: ++id, ...x, fx: "new" }];
    const free = emptyOf(now.cells).length;
    const n = r.made.length;
    const party = r.made.some((m) => m.v === 1) ? 1 : made > was && made >= PINK ? made : 0;
    const stuck = !canMove(now.cells);
    let { say, face } = s;
    if (made > was) [say, face, keep] = [WOW[made], "happy", 3];
    else if (stuck) [say, face] = ["あれ？ もう うごかせない…", "oh"];
    else if (n > 2) [say, face, keep] = [`わあ、${n} くみも かさなった！`, "happy", 2];
    else if (free < 3) [say, face, keep] = [face === "oh" ? say : pick(CHEER), "oh", 0];
    else if (--keep < 0) [say, face] = [goalOf(made), "base"];
    const told = `${DIR_NAME[dir]}。${n ? `${r.made.map((m) => nameOf(m.v)).join("、")}が できた。` : ""}${party ? `${PARTY[party].join("")}［つづける］で つづき。` : `あき ${free}。`}`;
    set({ ...now, tiles, phase: party ? "party" : stuck ? "wait" : "play", made, top: Math.max(s.top, made), gain: r.gain, back: past.length > 0, party, armed: !party, face, say, said: told });
    if (party) {
      queue = [];
      later(T.arm, () => set({ armed: true }));
    } else if (stuck) later(T.over, finish);
    else if (queue.length) later(calm() ? 0 : 24, next);
  }
  /** 順番まちの つぎ（うごかせない向きは とばす） */
  function next() {
    while (s.phase === "play" && queue.length) if (go(queue.shift() as Dir)) return;
  }

  /** かさなった紙の音（いくつもなら和音）。はじめての色は、鐘も */
  function sing(r: Slide, was: number, at: number) {
    const vs = [...new Set(r.made.map((m) => m.v))].sort((a, b) => a - b);
    const high = vs[vs.length - 1];
    if (!vs.length) return ring("pop", 0.1, [-8], 0, at);
    if (vs[0] === 1) return ring("bell", 0.3, [0, 4, 7, 12, 16, 19, 24], 0.12, at);
    if (high === RAINBOW && was < RAINBOW) return ring("box", 0.36, [...SCALE, 16, 19, 24], 0.09, at);
    ring("box", 0.44 / Math.sqrt(vs.length), vs.slice(-4).map((v) => (v < RAINBOW ? SCALE[v - 2] : 16)), 0, at);
    ring("pop", 0.16, [SCALE[Math.min(7, high - 2)] - 12], 0, at);
    if (high > was) ring("bell", 0.2, [SCALE[high - 2] + 12], 0, at + 0.1);
    if (high !== PINK || was >= PINK) return;
    // ピンク：ドレミファソラシド、さいごに和音
    ring("box", 0.36, SCALE, 0.12, at + 0.4);
    ring("bell", 0.24, [0, 4, 7, 12], 0, at + 1.4);
  }

  function finish() {
    if (s.phase !== "wait") return;
    const was = getRec().best;
    const best = Math.max(was, s.score);
    saveRec({ best, game: null });
    const say = endOf(s.made);
    set({ phase: "over", record: was > 0 && s.score > was, best, armed: false, face: "smile", say, said: `もう うごかせません。かさねた 紙 ${s.score} まい。いちばん上の色は ${nameOf(s.made)}。${say}` });
    ring("pluck", 0.32, [7, 5, 4, 0], 0.16);
    later(T.arm, () => set({ armed: true }));
  }

  /** 盤を 新しく出して、残す */
  function fresh(cells: Cells, p: Partial<Snap> = {}) {
    clear();
    past = [];
    const { best, top } = getRec();
    set({ ...START, first: false, best, top, cells, tiles: tilesOf(cells, "new"), say: HELLO, ...p });
    persist({ cells, score: s.score, moves: s.moves }, s.made, s.left);
  }

  return {
    get,
    server: () => START,
    subscribe(f: () => void) {
      subs.add(f);
      // ほかのタブで変わったとき（盤も、そのタブの つづきに）
      const onStorage = (e: StorageEvent) => {
        if (e.key !== KEY) return;
        rec = null;
        s = load();
        f();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        subs.delete(f);
        window.removeEventListener("storage", onStorage);
      };
    },
    /** うごかす（うごかせない向きなら "stuck"） */
    move(dir: Dir): "" | "stuck" {
      get();
      if (s.ask || (s.phase !== "play" && s.phase !== "slide")) return "";
      if (s.phase === "slide" || queue.length) {
        if (queue.length < 4) queue.push(dir);
        return "";
      }
      if (go(dir)) return "";
      set({ said: `${DIR_NAME[dir]}へは うごかせません。` });
      ring("pluck", 0.14, [-12]);
      return "stuck";
    },
    undo() {
      flush();
      const p = past[past.length - 1];
      if (!p || !s.left || s.ask || s.phase === "party") return;
      clear();
      const left = s.left - 1;
      past = left ? past.slice(0, -1).slice(-left) : [];
      persist(p, s.made, left);
      keep = 1;
      set({ ...p, phase: "play", tiles: tilesOf(p.cells), left, back: past.length > 0, gain: 0, face: "smile", say: "ひとつ もどしたよ", said: `ひとつ もどしました。あと ${left} 回。` });
      ring("swish", 0.26, [0]);
    },
    /** ［はじめから］を たしかめる */
    ask(on: boolean) {
      flush();
      queue = [];
      if (s.phase === "party" || s.phase === "over") return;
      set({ ask: on, said: on ? "はじめから に しますか？ いまの 紙は きえます。" : "つづけます。" });
    },
    /** はじめから（もういちど） */
    restart() {
      if (!s.armed) return false;
      flush();
      saveRec({ best: Math.max(getRec().best, s.score) });
      fresh(deal(rand), { said: "はじまるよ。紙は 2 まい。" });
      ring("chip", 0.26, [0, 4, 7, 12], 0.07);
      return true;
    },
    /** お祝いの ［つづける］ */
    cont() {
      if (s.phase !== "party" || !s.armed) return false;
      const stuck = !canMove(s.cells);
      keep = 0;
      set({ phase: stuck ? "wait" : "play", party: 0, say: goalOf(s.made), face: "smile", said: "つづきから どうぞ。" });
      if (stuck) later(T.over, finish);
      return true;
    },
    giveReward,
    destroy() {
      flush();
      clear();
      giveReward();
    },
    /** 確かめる用（手元の画面だけ。本番には入れない） */
    dev: DEV
      ? {
          peek: () => ({ ...get(), queue: [...queue], past, timers: timers.size, rec: getRec() }),
          /** 盤を決める（16 この数。0 空き・1 白 … 10 にじいろ） */
          set: (cells: Cells, p: Partial<Snap> = {}) => fresh(cells, { made: Math.max(...cells) > 2 ? Math.max(...cells) : 1, ...p }),
          seed(n: number) {
            dice = rng(n);
          },
        }
      : undefined,
  };
}

/* ───── いろかさね ───── */

const KEYS: Record<string, Dir> = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, KeyA: 0, KeyW: 1, KeyD: 2, KeyS: 3 };
/** 指を これだけ（px）うごかしたら、1 回 */
const SWIPE = 18;
const cellText = (cells: Cells) => [0, 4, 8, 12].map((r) => `${r / 4 + 1} だん目：${cells.slice(r, r + 4).map((v) => (v ? nameOf(v) : "あき")).join("、")}`).join("。");

/** 紙（色の面と、下の ふち） */
function Sheet({ v, fx = "" }: { v: number; fx?: string }) {
  return (
    <span className={`hs-ks-s v${v}${fx && ` is-${fx}`}`}>
      <b className={NOTES[v].length > 1 ? "is-2" : undefined}>
        {v === PINK && <small>高い</small>}
        {NOTES[v]}
      </b>
    </span>
  );
}

export function SecretKasane() {
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.server);
  const playRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const { phase, ask } = g;
  /** おぼんの上の札：たしかめ・お祝い・けっか */
  const card = ask ? "ask" : phase === "party" || phase === "over" ? phase : "";

  useEffect(() => {
    // ページを離れるとき：これから渡す ひみつが あれば、すぐ渡す
    window.addEventListener("pagehide", game.giveReward);
    // 確かめる用（手元の画面だけ。本番には入れない）
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuKasane = { ...game.dev, move: game.move, undo: game.undo };
    return () => {
      window.removeEventListener("pagehide", game.giveReward);
      if (DEV) delete wnd.__muchuKasane;
      game.destroy();
    };
  }, [game]);

  // 札が出たら見える所へ。この中を選んでいる人には、札のボタンを選んでおく
  useEffect(() => {
    const el = cardRef.current;
    if (!card || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    if (playRef.current?.contains(document.activeElement)) el.querySelector("button")?.focus({ preventScroll: true });
  }, [card]);

  const toBoard = () => boardRef.current?.focus({ preventScroll: true });
  const move = (d: Dir) => {
    primeAudio();
    if (game.move(d) !== "stuck" || calm()) return;
    // うごかせない：かべの ほうへ 少しだけ
    const k = d < 2 ? -5 : 5;
    layerRef.current?.animate([{ transform: "none" }, { transform: d % 2 ? `translateY(${k}px)` : `translateX(${k}px)` }, { transform: "none" }], 140);
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    primeAudio();
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = swipe.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    swipe.current = null;
    move(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 2) : dy < 0 ? 1 : 3);
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    drag(e);
    swipe.current = null;
    primeAudio();
  };
  const cancel = () => {
    swipe.current = null;
  };
  const askOff = () => {
    game.ask(false);
    toBoard();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape" && ask) return askOff();
    const d = KEYS[e.key] ?? KEYS[e.code];
    if (d === undefined || ask || phase === "over") return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) move(d);
  };
  const undo = () => {
    primeAudio();
    game.undo();
    toBoard();
  };
  const restart = () => {
    primeAudio();
    if (game.restart()) toBoard();
  };
  const cont = () => {
    if (game.cont()) toBoard();
  };

  const reach = Math.max(g.made, ...g.cells);
  const best = Math.max(g.best, g.score);
  const top = Math.max(g.top, g.made);
  const held = ask || phase === "party";
  const noUndo = held || !g.left || !g.back;
  const undoLabel = `あと ${g.left} 回`;

  return (
    <section className="hm-sec hs-ks" aria-labelledby="hs-ks-h">
      <div className="hm-wrap">
        <h2 id="hs-ks-h" className="hm-h2 px-title">いろかさね</h2>
        <p className="hm-lead">
          <span className="keep">同じ色の 紙を かさねると、</span>
          <span className="keep">つぎの 色に かわるよ。</span>
        </p>

        <div ref={playRef} className="hs-ks-play" onKeyDown={onKey}>
          <div className="hs-ks-hud">
            <div className="hs-ks-top">
              <span key={g.face} className={`hs-ks-shiro v${reach} is-${g.face}`} aria-hidden="true">
                <Pixels rows={shiroOf(g.face, reach)} size={54} />
              </span>
              <p className="hs-ks-say">{g.say}</p>
            </div>
            <dl className="hs-ks-stat">
              <div>
                <dt>かさねた</dt>
                <dd>
                  <b>{g.score}</b> まい
                  {g.gain > 0 && <span key={g.moves} className="hs-ks-plus" aria-hidden="true">{`+${g.gain}`}</span>}
                </dd>
              </div>
              <div><dt>うごかした</dt><dd><b>{g.moves}</b> 回</dd></div>
              <div>
                <dt>さいこう</dt>
                <dd>
                  <b>{best}</b> まい
                  {top > 1 && <i className={`v${top}`} role="img" aria-label={`いちばん上の色 ${nameOf(top)}`} />}
                </dd>
              </div>
            </dl>
            <ol className={phase === "party" ? "hs-ks-lad is-party" : "hs-ks-lad"} aria-hidden="true">
              {LADDER.map((v, i) => (
                <li key={v} className={`v${v}${v <= reach ? " is-on" : v === reach + 1 ? " is-next" : ""}`} style={{ "--i": i } as CSSProperties}>
                  {NOTES[v]}
                </li>
              ))}
            </ol>
          </div>

          <div className="hs-ks-box">
            <div
              ref={boardRef}
              className="hs-ks-board"
              role="group"
              tabIndex={0}
              aria-label="いろかさねの おぼん（4 × 4）。矢印キーで すべらせます"
              aria-describedby="hs-ks-cells"
              onPointerDown={down}
              onPointerMove={drag}
              onPointerUp={up}
              onPointerCancel={cancel}
            >
              <div ref={layerRef} className="hs-ks-layer" aria-hidden="true" style={{ "--ms": `${g.ms}ms` } as CSSProperties}>
                {g.tiles.map((t) => (
                  <div key={t.id} className="hs-ks-t" style={{ "--x": t.at % 4, "--y": t.at >> 2 } as CSSProperties}>
                    <Sheet v={t.v} fx={t.fx} />
                  </div>
                ))}
              </div>
              {g.first && (
                <span className="hs-ks-hint" aria-hidden="true">
                  <Pixels rows={FINGER} size={40} />
                </span>
              )}
            </div>
            {card && (
              <div ref={cardRef} key={card} className={`hs-ks-card is-${card}`} role="group" aria-labelledby="hs-ks-card-t">
                {card === "party" && (
                  <span className="hs-ks-conf" aria-hidden="true">
                    {[...LADDER, ...LADDER, ...LADDER].map((v, k) => (
                      <i key={k} className={`v${v}`} style={{ left: `${(k * 37) % 100}%`, animationDelay: `${((k * 5) % 9) * 0.13}s` }} />
                    ))}
                  </span>
                )}
                <p id="hs-ks-card-t" className="hs-ks-card-t px-title">
                  {card === "ask" ? "はじめから にする？" : card === "over" ? "ここまで！" : PARTY[g.party]?.[0]}
                </p>
                {card !== "ask" && (
                  <span className={card === "party" && g.party === PINK ? "hs-ks-row" : "hs-ks-row is-big"} aria-hidden="true">
                    {(card === "over" ? [reach] : g.party === PINK ? LADDER.slice(0, 8) : [g.party]).map((v, i) => (
                      <span key={v} style={{ "--i": i } as CSSProperties}><Sheet v={v} /></span>
                    ))}
                  </span>
                )}
                {card === "over" ? (
                  <p>
                    <span className="keep">{`いちばん上の 色：${nameOf(reach)}`}</span>
                    <span className="keep">かさねた 紙 <b>{g.score}</b> まい</span>
                    <span className="keep">{g.record ? <em>新記録！</em> : `さいこう ${best} まい`}</span>
                  </p>
                ) : (
                  <p>
                    <span className="keep">{card === "ask" ? "いまの 紙は、きえるよ。" : PARTY[g.party]?.[1]}</span>
                    {card === "party" && <span className="keep">{PARTY[g.party]?.[2]}</span>}
                  </p>
                )}
                <div className="hs-ks-card-b">
                  <button type="button" className="hm-btn hm-btn--main" aria-disabled={!g.armed || undefined} onClick={card === "ask" ? askOff : card === "over" ? restart : cont}>
                    {card === "over" ? "もういちど" : "つづける"}
                  </button>
                  {card === "ask" && <button type="button" className="hm-btn" onClick={restart}>はじめから</button>}
                  {card === "over" && !noUndo && (
                    <button type="button" className="hm-btn" onClick={undo}><span>ひとつ もどす</span><small>{undoLabel}</small></button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="hs-ks-pad">
            <div className="hs-ks-dirs" role="group" aria-label="すべらせる ほう">
              {([0, 1, 3, 2] as const).map((d) => (
                <button key={d} type="button" className={`is-${d}`} aria-label={`${DIR_NAME[d]}へ すべらせる`} onClick={() => move(d)}>
                  <Pixels rows={ARROW} size={26} />
                </button>
              ))}
            </div>
            <button type="button" className="hs-ks-b" aria-disabled={noUndo || undefined} onClick={() => !noUndo && undo()}>
              <span>ひとつ もどす</span>
              <small>{undoLabel}</small>
            </button>
            <button type="button" className="hs-ks-b" aria-disabled={held || undefined} onClick={() => !held && (g.moves && phase !== "over" ? game.ask(true) : restart())}>
              はじめから
            </button>
          </div>
          <p id="hs-ks-cells" className="sr-only">{cellText(g.cells)}</p>
          <p className="sr-only" aria-live="polite">{g.said}</p>
        </div>

        <div className="hs-ks-foot">
          <p className="hs-ks-keys">
            <span className="keep">キーボードでも あそべます</span>
            <span className="keep">（おぼんを 選んで、矢印キーか W・A・S・D）</span>
          </p>
          <SoundSwitch />
        </div>
      </div>
    </section>
  );
}
