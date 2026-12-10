"use client";

/*
 * 白紙ひとふで（ひみつのホーム）。v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * 白い 紙に えんぴつで うすく かいた 図を、えんぴつを はなさずに ぜんぶの 線 1 回ずつ なぞる。図・決まり・とく 道具は secret-hitofude-data.ts
 * - 点を おすと スタート。点から 線に そって 指を すべらせる（または つぎの 点を おす）と、その 線が クレヨンの 色に なる。
 *   色は 1 本ごとに 赤 → オレンジ → … → ピンク（ド〜高いド の 音）。同じ 線は 2 回 なぞれない・とべない
 * - ［ひとつ もどる］［はじめから］［ヒント］（はじめは「ここから はじめると いいかも」の 点、そのあとは つぎの 線。とけない 所まで
 *   来ていたら、とける 所まで もどして から。1 回の あいだに 3 回まで。使うと「ヒントなし」には ならない）
 * - キーボード：紙を えらんで、矢印で 点（スタートの あとは つぎの 線）を えらび、Enter で スタート・なぞる。Backspace で もどる
 * - ぜんぶ なぞったら：かいた 順に にじいろで もう一度 さっと かいて（音も）、紙が 光り、しろが よろこぶ。［つぎへ］［もういちど］
 * - ほうび：記録と コインは できた とき（図ごとに、はじめて ヒントなしで できたら addCoins(1)＝ぜんぶで 30 まで・
 *   きょうの ひとふでは その日 はじめて できたら +2）。けっかの札が 出て 0.8 秒後（それより 早く ほかへ・ページを とじるなら そのとき）に、
 *   この ページで はじめての「できた」なら track("hitofude")、さいごの 図（8まいの 花）なら unlock("hitofude")
 * - 記録は その端末だけ（localStorage の muchu-hitofude。{ v: 1, solved: できた id, clean: ヒントなしで できた id, day: きょうの ひとふでが
 *   できた日, coinDay: きょうの ひとふでの コインを わたした日, coinN: ヒントなしの コインの 数, last: さいごに ひらいた id }）。
 *   読めない・書けない ブラウザでも あそべる。とちゅうの 線は、この 画面の あいだ 図ごとに のこる
 * - 指で 引いても ページが うごかないのは、点の 上から 引いた ときだけ（あいている 所からは、ページが うごく）。
 *   うごきは CSS だけ（rAF なし）。はじめは 箱だけ（図は 章が 近づいてから）。遠くへ はなれた・白紙の 演出が はじまったら、光る うごきを とめる
 * - 確かめる用（手元の 画面だけ）：window.__muchuHitofude（peek・open・tap・undo・reset・hint・solve・order・xy・along）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { useDay } from "./secret-day";
import { allD, canFinish, DAILY, dailyOf, degOf, dOf, FIG_IDS, FIGS, figOf, GROUPS, LAST_ID, nextOf, okStart, other, pointOn, samplesOf, SIZE, solve, startOf, type Fig, type Pt } from "./secret-hitofude-data";
import { makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-hitofude.css";

const DEV = process.env.NODE_ENV !== "production";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n} ${u}`;
/** 音（［音を出す］の 人だけ）。ns は 高さ（ド＝0）、gap 秒ずつ、at 秒 あとから */
const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0, bus?: Bus | null) => getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, bus, at + k * gap));

const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLOR = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;
const ORDER = [...FIG_IDS, DAILY];
const HINTS = 3;
const DAILY_COIN = 2;
/** ミリ秒：おねがいまで・札の ボタンを 押せるまで */
const T = { pay: 800, arm: 500 };
/** この ページで もう おねがいを 数えたか（1 回だけ） */
let tracked = false;

/* ───── その端末だけの 記録（localStorage の muchu-hitofude） ───── */

const KEY = "muchu-hitofude";
type Rec = { v: 1; solved: string[]; clean: string[]; day: string; coinDay: string; coinN: number; last: string };
const NO_REC: Rec = { v: 1, solved: [], clean: [], day: "", coinDay: "", coinN: 0, last: "" };
const dayOf = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const ids = (x: unknown) => (Array.isArray(x) ? FIG_IDS.filter((id) => x.includes(id)) : []);
    const n = o.coinN;
    return { v: 1, solved: ids(o.solved), clean: ids(o.clean), day: dayOf(o.day), coinDay: dayOf(o.coinDay), coinN: typeof n === "number" && Number.isInteger(n) && n > 0 ? Math.min(FIGS.length, n) : 0, last: typeof o.last === "string" && ORDER.includes(o.last) ? o.last : "" };
  } catch {
    return NO_REC;
  }
}
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const getRec = () => (recNow ??= readRec());
function saveRec(p: Partial<Rec>) {
  recNow = { ...getRec(), ...p };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(recNow));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは 記録が 見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => void (e.key === KEY && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 図の 見方 ───── */

const figFor = (id: string, day: string): Fig => (id === DAILY ? dailyOf(day || todayKey()) : (figOf(id) ?? FIGS[0]));
const numOf = (id: string) => FIG_IDS.indexOf(id) + 1;
const nameOf = (id: string, f: Fig) => (id === DAILY ? "きょうの ひとふで" : `${numOf(id)}. ${f.name}`);
/** えんぴつの いる 点（はじめる 前は −1） */
function penOf(f: Fig, start: number, path: readonly number[]) {
  let at = start;
  for (const e of path) at = other(f.es[e], at);
  return at;
}
const usedOf = (f: Fig, path: readonly number[]) => f.es.map((_, i) => path.includes(i));
/** なぞった 線の d（なぞった 向きで） */
function inksOf(f: Fig, start: number, path: readonly number[]) {
  let at = start;
  return path.map((i) => {
    const d = dOf(f, i, at);
    at = other(f.es[i], at);
    return d;
  });
}
/** 点の 場所の ことば（左上・まん中・右下…） */
function where([x, y]: Pt) {
  const col = x < 3.7 ? "左" : x > 6.3 ? "右" : "";
  const row = y < 3.7 ? "上" : y > 6.3 ? "下" : "";
  return col || row ? `${col}${row}` : "まん中";
}
/** 線の はじめの 向き（from から 少し 行った 所） */
const headOf = (f: Fig, i: number, from: number): Pt => {
  const [p, q] = [f.pts[from], pointOn(f, i, 0.25, from)];
  return [q[0] - p[0], q[1] - p[1]];
};
const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** キーボードの はじめの 点（まん中に いちばん 近い 点） */
const middle = (f: Fig) => f.pts.reduce((b, p, i) => (dist(p, [5, 5]) < dist(f.pts[b], [5, 5]) ? i : b), 0);

/* ───── 遊びの 中身 ───── */

type Phase = "play" | "clear" | "done";
/** ヒント：e が −1 なら はじめる 点 v、そうでなければ つぎの 線 e（v は その 先の 点） */
type Hint = { v: number; e: number } | null;
type Result = { id: string; name: string; first: boolean; clean: boolean; coins: number; n: number };
type Snap = {
  id: string; day: string; start: number; path: readonly number[]; hints: number; hint: Hint; phase: Phase; res: Result | null; armed: boolean;
  ready: boolean; list: boolean; said: string; tip: string; stuck: boolean; cur: number; sel: number; bump: number; bumpN: number; away: boolean;
};
type Work = { start: number; path: readonly number[]; hints: number; done: boolean };
/** 指で なぞっている ところ（trail：いまの 点を 出てからの あと・over：いま ふれている 点・ra：点に ついたと みる 半径） */
type Drag = { pid: number; last: Pt; trail: Pt[]; over: number; ra: number };

function createGame() {
  const subs = new Set<() => void>();
  const work = new Map<string, Work>();
  const owe = { track: false, unlock: false };
  let [showT, payT, armT] = [0, 0, 0];
  let [far, held] = [false, false];
  let bus: Bus | null = null;
  let lastArrow = "";

  const keyOf = (id: string, day: string) => (id === DAILY ? `d:${day}` : id);
  function snapOf(id: string, again: boolean, prev?: Snap): Snap {
    const day = id === DAILY ? todayKey() : "";
    let w = work.get(keyOf(id, day));
    if (!w || w.done || again) work.set(keyOf(id, day), (w = { start: -1, path: [], hints: 0, done: false }));
    const f = figFor(id, day);
    return {
      id, day, start: w.start, path: w.path, hints: w.hints, hint: null, phase: "play", res: null, armed: false, ready: prev?.ready ?? false, list: false,
      said: prev ? `${nameOf(id, f)}。点 ${nb(f.pts.length, "こ")}、線 ${nb(f.es.length, "本")}。` : "", tip: "", stuck: false, cur: -1, sel: -1, bump: -1, bumpN: prev?.bumpN ?? 0, away: prev?.away ?? false,
    };
  }
  let snap = snapOf(typeof window === "undefined" ? FIG_IDS[0] : getRec().last || FIG_IDS[0], false);
  const set = (p: Partial<Snap>) => {
    snap = { ...snap, ...p };
    const w = work.get(keyOf(snap.id, snap.day));
    if (w) Object.assign(w, { start: snap.start, path: snap.path, hints: snap.hints });
    for (const f of subs) f();
  };
  const say = (said: string, tip = snap.tip) => set({ said: snap.said === said ? `${said} ` : said, tip });
  const fig = () => figFor(snap.id, snap.day);
  const pen = () => (snap.start < 0 ? -1 : penOf(fig(), snap.start, snap.path));
  const live = () => snap.phase === "play" && snap.ready && !snap.list;
  const joins = (f: Fig, a: number, v: number) => f.es.flatMap((e, i) => ((e.a === a && e.b === v) || (e.b === a && e.a === v) ? [i] : []));
  /** a と v を むすぶ 線で、なぞっていない もの */
  const open2 = (f: Fig, a: number, v: number) => joins(f, a, v).filter((i) => !snap.path.includes(i));
  const nope = (f: Fig, a: number, v: number) => (joins(f, a, v).length ? "その 線は もう なぞったよ" : "線で つながって いないよ");

  function begin(v: number) {
    ring("pop", 0.22, [12]);
    set({ start: v, path: [], hint: null, stuck: false, cur: v, sel: -1 });
    say(`${where(fig().pts[v])}の 点から スタート。`, "スタート！ 線を なぞってね");
  }
  function draw(i: number) {
    const f = fig();
    const k = snap.path.length;
    const path = [...snap.path, i];
    const at = penOf(f, snap.start, path);
    ring("box", 0.34, [SCALE[k % 8]]);
    const left = f.es.length - path.length;
    const stuck = left > 0 && !f.es.some((e, j) => !path.includes(j) && (e.a === at || e.b === at));
    set({ path, hint: null, stuck, cur: at, sel: -1 });
    if (!left) return clearNow();
    if (stuck) {
      ring("pluck", 0.16, [-3, -8], 0.14, 0.12);
      return say(`いきどまり！ ここからは すすめないよ。のこり ${nb(left, "本")}。「ひとつ もどる」か「はじめから」。`, "いきどまり！ もどってみよう");
    }
    say(`${COLOR[k % 8]}の 線。のこり ${nb(left, "本")}。`, "");
  }
  /** だめな 点（ゆらす） */
  function reject(v: number, why: string) {
    ring("pluck", 0.12, [-5]);
    set({ bump: v, bumpN: snap.bumpN + 1 });
    say(why, why);
  }
  /** 点を おした（キーの Enter も） */
  function tap(v: number) {
    if (snap.phase !== "play") return;
    const f = fig();
    const at = pen();
    if (at < 0) return begin(v);
    if (v === at) return;
    const can = open2(f, at, v);
    if (can.length) return draw(can.includes(snap.sel) ? snap.sel : can[0]);
    if (!snap.path.length) return begin(v);
    reject(v, nope(f, at, v));
  }
  /** なぞった 指が 点 v に ついた（同じ 2 つの 点の 線が 2 本 あれば、指の あとに 近い ほう） */
  function arrive(v: number, d: Drag) {
    const f = fig();
    const at = pen();
    const can = open2(f, at, v);
    if (!can.length) return reject(v, nope(f, at, v));
    const S = samplesOf(f);
    const score = (i: number) => d.trail.reduce((s, p) => s + Math.min(...S[i].map((q) => dist(p, q))), 0);
    draw(can.reduce((b, i) => (score(i) < score(b) ? i : b)));
    d.trail = [f.pts[v]];
  }
  function clearNow() {
    const f = fig();
    const [rec, id, n] = [getRec(), snap.id, snap.path.length];
    const clean = snap.hints === 0;
    let res: Result;
    if (id === DAILY) {
      const today = snap.day === todayKey();
      const pay = today && rec.coinDay !== snap.day;
      res = { id, name: f.name, first: today && rec.day !== snap.day, clean, coins: pay ? DAILY_COIN : 0, n };
      if (today) saveRec({ day: snap.day, coinDay: pay ? snap.day : rec.coinDay });
    } else {
      const first = !rec.solved.includes(id);
      const coin = clean && !rec.clean.includes(id) && rec.coinN < FIGS.length;
      res = { id, name: f.name, first, clean, coins: coin ? 1 : 0, n };
      saveRec({ solved: first ? [...rec.solved, id] : rec.solved, clean: clean && !rec.clean.includes(id) ? [...rec.clean, id] : rec.clean, coinN: rec.coinN + (coin ? 1 : 0) });
    }
    if (res.coins) addCoins(res.coins);
    const w = work.get(keyOf(id, snap.day));
    if (w) w.done = true;
    [owe.track, owe.unlock] = [!tracked, id === LAST_ID];
    tracked = true;
    // かいた 順に にじいろで さっと（音も）。さいごに 和音
    const gap = Math.min(0.11, 1.5 / n);
    bus?.stop();
    bus = getSaved().sound ? makeBus() : null;
    ring("chip", 0.2, snap.path.map((_, k) => SCALE[k % 8]), gap, 0.15, bus);
    ring("bell", 0.32, [12, 16, 19], 0, 0.3 + n * gap, bus);
    set({ phase: "clear", res, hint: null, stuck: false, sel: -1, said: `できた！ 「${f.name}」、ぜんぶの 線を なぞったよ。`, tip: "できた！" });
    window.clearTimeout(showT);
    showT = window.setTimeout(finishClear, calm() ? 150 : (0.5 + n * gap) * 1000 + 500);
  }
  function finishClear() {
    window.clearTimeout(showT);
    if (snap.phase !== "clear") return;
    const r = snap.res;
    set({ phase: "done", armed: false, said: r ? `できた！ 「${r.name}」。${r.first ? "はじめて できた！" : ""}${r.clean ? "ヒントなし！" : ""}${r.coins ? `コイン +${r.coins}。` : ""}` : snap.said });
    payT = window.setTimeout(payOut, T.pay);
    armT = window.setTimeout(() => set({ armed: true }), T.arm);
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("hitofude");
    if (owe.unlock) unlock("hitofude");
    owe.track = owe.unlock = false;
  }
  function stopAll() {
    finishClear();
    payOut();
    [showT, payT, armT].forEach(window.clearTimeout);
    bus?.stop();
    bus = null;
  }
  function open(id: string, again = false) {
    if (!ORDER.includes(id)) return;
    stopAll();
    set(snapOf(id, again, snap));
    saveRec({ last: id });
  }
  /** 遠く・白紙の 演出の あいだは、光る うごきを とめる（つぎに 押す・キー・ホイールで つづき） */
  const WAKE = ["pointerdown", "keydown", "wheel"] as const;
  const pause = () => snap.away !== (far || held) && set({ away: far || held });
  function wake() {
    held = false;
    for (const t of WAKE) window.removeEventListener(t, wake, { capture: true });
    pause();
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => snap,
    attach() {
      window.addEventListener("pagehide", payOut);
      const off = on((e) => {
        if (e.type !== "play") return;
        bus?.stop();
        bus = null;
        finishClear();
        if (!held) for (const t of WAKE) window.addEventListener(t, wake, { capture: true, passive: true });
        held = true;
        pause();
      });
      return () => {
        stopAll();
        wake();
        off();
        window.removeEventListener("pagehide", payOut);
      };
    },
    near: () => void (!snap.ready && set({ ready: true })),
    seen(v: boolean) {
      far = !v;
      pause();
    },
    open,
    step: (d: number) => open(ORDER[(ORDER.indexOf(snap.id) + d + ORDER.length) % ORDER.length]),
    /** つぎへ：さいごの 図の つぎは きょうの ひとふで、その つぎは できていない いちばん 前の 図 */
    next() {
      const rec = getRec();
      open(snap.id === DAILY ? (FIG_IDS.find((id) => !rec.solved.includes(id)) ?? FIG_IDS[0]) : ORDER[ORDER.indexOf(snap.id) + 1]);
    },
    list: (v: boolean) => set({ list: v }),
    /** (x, y) から r の 中で いちばん 近い 点（なければ −1） */
    hit(x: number, y: number, r: number) {
      if (!live()) return -1;
      let [best, bd] = [-1, r];
      fig().pts.forEach((p, v) => dist(p, [x, y]) < bd && ([best, bd] = [v, dist(p, [x, y])]));
      return best;
    },
    pen,
    tap,
    /** 指が (x, y) まで うごいた（点に ついたら、その 線を かく） */
    trace(x: number, y: number, d: Drag) {
      if (snap.phase !== "play" || pen() < 0) return;
      d.trail.push([x, y]);
      if (d.trail.length > 48) d.trail.shift();
      const v = fig().pts.findIndex((p) => dist(p, [x, y]) < d.ra);
      if (v < 0 || v === pen()) d.over = -1;
      else if (v !== d.over) {
        d.over = v;
        arrive(v, d);
      }
    },
    undo() {
      if (snap.phase !== "play" || snap.start < 0) return;
      ring("swish", 0.16, [0]);
      if (!snap.path.length) {
        set({ start: -1, hint: null, stuck: false, cur: snap.start, sel: -1 });
        return say("スタートを やめたよ。すきな 点から はじめてね。", "すきな 点から スタート");
      }
      const path = snap.path.slice(0, -1);
      const at = penOf(fig(), snap.start, path);
      set({ path, hint: null, stuck: false, cur: at, sel: -1 });
      say(`${nb(1, "本")} もどしたよ。のこり ${nb(fig().es.length - path.length, "本")}。`, `${nb(1, "本")} もどしたよ`);
    },
    reset() {
      if (snap.phase !== "play" || snap.start < 0) return;
      ring("swish", 0.16, [0, 7], 0.08);
      set({ start: -1, path: [], hint: null, stuck: false, cur: -1, sel: -1 });
      say("はじめから。すきな 点から スタートしてね。", "すきな 点から スタート");
    },
    /** ヒント：はじめる 点 → つぎの 線（とけない 所まで 来ていたら、とける 所まで もどしてから） */
    hint() {
      if (snap.phase !== "play" || snap.hints >= HINTS) return;
      const f = fig();
      let [start, path] = [snap.start, snap.path];
      if (start >= 0 && !okStart(f, start)) [start, path] = [-1, []];
      let k = path.length;
      while (start >= 0 && k > 0 && !canFinish(f, usedOf(f, path.slice(0, k)), penOf(f, start, path.slice(0, k)))) k--;
      const back = start !== snap.start || k < snap.path.length;
      path = path.slice(0, k);
      ring("swish", 0.2, [7, 12], 0.08);
      const left = `（のこり ${nb(HINTS - snap.hints - 1, "回")}）`;
      if (start < 0) {
        const v = startOf(f);
        set({ start: -1, path: [], hints: snap.hints + 1, hint: { v, e: -1 }, stuck: false, cur: v, sel: -1 });
        return say(`ヒント：${where(f.pts[v])}の 点から はじめると いいかも${left}。`, "ここから はじめると いいかも");
      }
      const at = penOf(f, start, path);
      const e = nextOf(f, usedOf(f, path), at);
      set({ start, path, hints: snap.hints + 1, hint: { v: other(f.es[e], at), e }, stuck: false, cur: at, sel: e });
      say(`ヒント：${back ? "とける ところまで もどしたよ。" : ""}${where(f.pts[other(f.es[e], at)])}の 点への 線を なぞってみて${left}。`, back ? "ここまで もどしたよ。光る 線を なぞってみて" : "光る 線を なぞってみて");
    },
    /** 矢印キー：スタートの 前は 点を、あとは つぎの 線を えらぶ（同じ 向きを もう一度 押すと、つぎの こうほ） */
    arrow(key: string, [dx, dy]: Pt) {
      if (!live()) return;
      const f = fig();
      const at = pen();
      const from = at >= 0 ? at : snap.cur;
      if (from < 0) {
        const v = middle(f);
        set({ cur: v });
        return say(`${where(f.pts[v])}の 点。Enter で ここから スタート。`);
      }
      const ang = (i: number) => {
        const [hx, hy] = headOf(f, i, from);
        return Math.acos(Math.max(-1, Math.min(1, (hx * dx + hy * dy) / (Math.hypot(hx, hy) || 1))));
      };
      const can = f.es.flatMap((e, i) => ((e.a === from || e.b === from) && !snap.path.includes(i) && ang(i) < 1.45 ? [i] : [])).sort((a, b) => ang(a) - ang(b));
      if (!can.length) {
        ring("pluck", 0.1, [-7]);
        return say(at >= 0 ? "その 向きには、なぞれる 線が ないよ。" : "その 向きには、点が ないよ。");
      }
      const k = lastArrow === key && snap.sel >= 0 ? (can.indexOf(snap.sel) + 1) % can.length : 0;
      lastArrow = key;
      const v = other(f.es[can[k]], from);
      set({ cur: v, sel: at >= 0 ? can[k] : -1 });
      say(at >= 0 ? `${where(f.pts[v])}の 点への 線。Enter で なぞる。` : `${where(f.pts[v])}の 点。Enter で ここから スタート。`);
    },
    enter() {
      if (!live()) return;
      const at = pen();
      if (at < 0) return tap(snap.cur >= 0 ? snap.cur : middle(fig()));
      if (snap.sel >= 0 && !snap.path.includes(snap.sel)) return draw(snap.sel);
      if (snap.cur >= 0 && snap.cur !== at) return tap(snap.cur);
      say("矢印キーで つぎの 線を えらんでね。");
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ ...snap, pen: pen(), rec: getRec(), owe: { ...owe }, tracked, far, held, edges: fig().es.length }),
          /** n 本 なぞる（とけない ときは はじめから） */
          solve(n = Infinity) {
            const f = fig();
            if (snap.phase !== "play") return snap.phase;
            if (snap.start < 0 || !canFinish(f, usedOf(f, snap.path), pen())) set({ start: startOf(f), path: [] });
            for (let k = 0; k < n && snap.phase === "play"; k++) draw(nextOf(f, usedOf(f, snap.path), pen()));
            return snap.phase;
          },
          /** こたえ（線の 順 e と、点の 順 v） */
          order() {
            const f = fig();
            const e = solve(f) ?? [];
            let at = startOf(f);
            return { e, v: [at, ...e.map((i) => (at = other(f.es[i], at)))] };
          },
          /** 点 v の 画面の 座標（本物の 指・マウスで 押す 用） */
          xy(v: number) {
            const p = fig().pts[v];
            const r = document.querySelector(".hs-hf-svg")?.getBoundingClientRect();
            return p && r ? [r.left + (p[0] / SIZE) * r.width, r.top + (p[1] / SIZE) * r.height] : null;
          },
          /** 線 i を from から なぞる 画面の 点（n こ） */
          along(i: number, from: number, n = 12) {
            const r = document.querySelector(".hs-hf-svg")?.getBoundingClientRect();
            return r ? Array.from({ length: n + 1 }, (_, k) => pointOn(fig(), i, k / n, from)).map(([x, y]) => [r.left + (x / SIZE) * r.width, r.top + (y / SIZE) * r.height]) : null;
          },
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面 ───── */

const ARROWS: Record<string, Pt> = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };
/** えんぴつ（先が 0, 0。右へ のびる） */
const PENCIL = { tip: "0,0 0.13,-0.05 0.13,0.05", wood: "0,0 0.42,-0.15 0.42,0.15", body: "0.42,-0.15 1.5,-0.15 1.5,0.15 0.42,0.15" };
/** えんぴつの 向き（紙から はみださず、点の 線と いちばん かさならない 向き。右上が さいしょ） */
function penAngle(f: Fig, at: number) {
  const dirs = f.es.flatMap((e, i) => {
    if (e.a !== at && e.b !== at) return [];
    const [hx, hy] = headOf(f, i, at);
    return [Math.atan2(hy, hx)];
  });
  const [x, y] = f.pts[at];
  const score = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    const [ex, ey] = [x + 1.9 * Math.cos(a), y + 1.9 * Math.sin(a)];
    const inside = ex > 0.15 && ex < SIZE - 0.15 && ey > 0.15 && ey < SIZE - 0.15;
    return Math.min(Math.PI, ...dirs.map((d) => Math.abs(((a - d + 3 * Math.PI) % (2 * Math.PI)) - Math.PI))) + (inside ? 4 : 0);
  };
  return [-45, -135, 45, 135, 0, 180, -90, 90].reduce((b, a) => (score(a) > score(b) + 0.05 ? a : b));
}
/** クレヨンの ざらざら（1.3 × 1.3 の 中に 小さい つぶ。いつも 同じ 場所） */
const GRAIN = Array.from({ length: 26 }, (_, i) => {
  const [x, y, r] = [((i * 0.6180339) % 1) * 1.3, ((i * 0.7548776 + 0.31) % 1) * 1.3, 0.012 + ((i * 7) % 5) * 0.006];
  return `M${(x - r).toFixed(3)} ${y.toFixed(3)}a${r.toFixed(3)} ${(r * 0.7).toFixed(3)} 0 1 0 ${(2 * r).toFixed(3)} 0a${r.toFixed(3)} ${(r * 0.7).toFixed(3)} 0 1 0 ${(-2 * r).toFixed(3)} 0`;
}).join("");
/** きらきら（台の 上の 場所・色） */
const SPARKS = [[1.2, 1.4, 7], [5, 0.5, 2], [8.8, 1.3, 4], [9.4, 5.2, 0], [8.6, 8.9, 6], [4.6, 9.5, 3], [0.7, 8.4, 5], [0.5, 4.8, 1]] as const;
const STAR = "M0 -0.42L0.11 -0.11L0.42 0L0.11 0.11L0 0.42L-0.11 0.11L-0.42 0L-0.11 -0.11Z";
/** よろこぶ しろ（目が にっこり） */
const FACE: Record<number, string> = { 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwwwwwwwwwwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." };
const HAPPY = SPRITES.shiro.map((r, i) => FACE[i] ?? r);

export function SecretHitofude() {
  const rec = useRec();
  const today = useDay();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const bandRef = useRef<SVGLineElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  const f = figFor(g.id, g.day);
  const daily = g.id === DAILY;
  const own = (id: string) => (id === DAILY ? (today && rec.day === today ? "☆" : "") : rec.clean.includes(id) ? "★" : rec.solved.includes(id) ? "☆" : "");

  useEffect(() => {
    const [box, svg] = [boxRef.current, svgRef.current];
    if (!box || !svg) return;
    const detach = game.attach();
    // 章が 近づいたら（手が あいたときに）図を 出す・遠くへ はなれたら 光る うごきを とめる
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(game.near, { timeout: 400 }) : setTimeout(game.near, 60));
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (es) => {
              const on = es[es.length - 1].isIntersecting;
              game.seen(on);
              if (on) soon();
            },
            { rootMargin: "600px 0px" },
          );
    io?.observe(box);
    if (!io) game.near();
    // 点の 上から 指で 引いたときだけ、ページを うごかさない（あいている 所からは、うごく）
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      const r = svg.getBoundingClientRect();
      const k = r.width / SIZE;
      if (e.touches.length === 1 && game.hit(((t.clientX - r.left) / r.width) * SIZE, ((t.clientY - r.top) / r.height) * SIZE, Math.max(22 / k, 0.62)) >= 0) e.preventDefault();
    };
    svg.addEventListener("touchstart", onTouch, { passive: false });
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuHitofude = { ...game.dev, open: game.open, tap: game.tap, undo: game.undo, reset: game.reset, hint: game.hint };
    return () => {
      io?.disconnect();
      svg.removeEventListener("touchstart", onTouch);
      if (DEV) delete wnd.__muchuHitofude;
      detach();
    };
  }, [game]);

  // けっかの札が 出たら、見える 所へ（キーボードで あそんでいた 人には［つぎへ］を えらんでおく）
  useEffect(() => {
    const el = resRef.current;
    if (g.phase !== "done" || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    const a = document.activeElement;
    if (!a || a === document.body || boxRef.current?.contains(a)) el.querySelector("button")?.focus({ preventScroll: true });
  }, [g.phase]);

  /* 指・マウス（点の 上から はじめる。うごかした あとは、とちゅうの 点も 1 つずつ ひろう） */
  const toU = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current?.getBoundingClientRect();
    return r ? [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE] : [0, 0];
  };
  /** えんぴつから 指までの 細い 線（React を とおさずに） */
  const band = (p?: Pt) => {
    const el = bandRef.current;
    const at = game.pen();
    if (!el) return;
    if (!p || at < 0) return el.setAttribute("visibility", "hidden");
    const s = game.get();
    const q = figFor(s.id, s.day).pts[at];
    for (const [k, v] of [["x1", q[0]], ["y1", q[1]], ["x2", p[0]], ["y2", p[1]]] as const) el.setAttribute(k, v.toFixed(3));
    el.style.stroke = DYES[s.path.length % 8];
    el.setAttribute("visibility", "visible");
  };
  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (drag.current || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    const k = (svgRef.current?.getBoundingClientRect().width ?? 300) / SIZE;
    const p = toU(e);
    const v = game.hit(p[0], p[1], Math.max(22 / k, 0.62));
    if (v < 0) return;
    primeAudio();
    game.tap(v);
    if (game.pen() !== v || game.get().phase !== "play") return;
    drag.current = { pid: e.pointerId, last: p, trail: [p], over: -1, ra: Math.max(16 / k, 0.5) };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、台の 中なら なぞれる */
    }
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.pid !== e.pointerId) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of evs.length ? evs : [e.nativeEvent]) {
      // はやく なぞっても 点を とばさないように、0.2 ずつ たどる
      const p = toU(ev);
      const n = Math.ceil(dist(p, d.last) / 0.2);
      for (let s = 1; s <= n; s++) game.trace(d.last[0] + ((p[0] - d.last[0]) * s) / n, d.last[1] + ((p[1] - d.last[1]) * s) / n, d);
      d.last = p;
    }
    band(game.get().phase === "play" ? d.last : undefined);
  };
  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (drag.current?.pid !== e.pointerId) return;
    drag.current = null;
    band();
  };
  const onKey = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const d = ARROWS[e.key];
    const k = e.key.toLowerCase();
    if (!d && e.key !== "Enter" && e.key !== " " && e.key !== "Backspace" && e.key !== "Delete" && k !== "z") return;
    e.preventDefault();
    primeAudio();
    if (d) game.arrow(e.key, d);
    else if (e.key === "Enter" || e.key === " ") game.enter();
    else game.undo();
  };
  /** 図を かえる（キーで えらんだら、ボタンが きえるので 名前を えらんでおく） */
  const pick = (fn: () => void) => (e: { detail: number }) => {
    primeAudio();
    fn();
    if (e.detail === 0 && game.get().phase === "play") nameRef.current?.focus();
  };

  const at = g.start < 0 || g.phase !== "play" ? -1 : penOf(f, g.start, g.path);
  const deg = g.ready ? degOf(f, usedOf(f, g.path)) : [];
  const inks = inksOf(f, g.start, g.path);
  const left = f.es.length - g.path.length;
  const gap = Math.min(0.11, 1.5 / Math.max(1, g.path.length));
  const hint = g.hint;
  const hp = hint ? f.pts[hint.v] : null;
  const mark = own(g.id);
  const first = g.ready && g.phase === "play" && g.start < 0 && g.id === FIG_IDS[0] && !rec.solved.length && !hint;

  return (
    <section className="hm-sec hs-hf" aria-labelledby="hs-hf-h">
      <div className="hm-wrap">
        <h2 id="hs-hf-h" className="hm-h2 px-title">
          白紙<wbr />ひとふで
        </h2>
        <p className="hm-lead">
          <span className="keep">{"えんぴつを はなさずに、"}</span>
          <span className="keep">{"ぜんぶの 線を"}</span>{" "}
          <span className="keep">{"なぞれるかな？"}</span>
        </p>

        <div className="hs-hf-game">
          <div ref={boxRef} className={`hs-hf-box${g.away ? " is-away" : ""}`}>
            <div className="hs-hf-hud">
              <button type="button" className="hs-hf-nav" aria-label="まえの 図" onClick={pick(() => game.step(-1))}><i aria-hidden="true" /></button>
              <button ref={nameRef} type="button" className="hs-hf-name" aria-expanded={g.list} onClick={() => game.list(!g.list)}>
                <b>{nameOf(g.id, f)}</b>
                <small>
                  <span aria-hidden="true">
                    <span className="keep">{mark === "★" ? "★ ヒントなし" : mark ? "☆ できた" : daily ? "日がわり" : "未取組"}</span> <span className="keep">・ えらぶ ▾</span>
                  </span>
                  <span className="sr-only">{`${mark === "★" ? "ヒントなしで できた。" : mark ? "できた。" : daily ? "" : "未取組。"}図を えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-hf-nav is-next" aria-label="つぎの 図" onClick={pick(() => game.step(1))}><i aria-hidden="true" /></button>
            </div>
            {g.list && (
              <div className="hs-hf-list">
                <button type="button" className="hs-hf-daily" aria-pressed={daily} onClick={pick(() => game.open(DAILY))}>
                  <b>きょうの ひとふで</b>
                  <small>{own(DAILY) ? "☆ きょうは できた" : "日がわり（だれでも おなじ）"}</small>
                </button>
                {GROUPS.map((name, gi) => {
                  const list = FIGS.filter((x) => x.g === gi);
                  return (
                    <div key={name} className="hs-hf-grp" role="group" aria-labelledby={`hs-hf-g${gi}`}>
                      <p id={`hs-hf-g${gi}`} className="hs-hf-gh">
                        {name} <small>{`できた ${list.filter((x) => rec.solved.includes(x.id)).length} / ${list.length}`}</small>
                      </p>
                      <div className="hs-hf-ids">
                        {list.map((x) => (
                          <button key={x.id} type="button" className={rec.solved.includes(x.id) ? "is-done" : undefined} aria-pressed={x.id === g.id} aria-label={`${numOf(x.id)}. ${x.name}、${rec.clean.includes(x.id) ? "ヒントなしで できた" : rec.solved.includes(x.id) ? "できた" : "未取組"}`} onClick={pick(() => game.open(x.id))}>
                            <svg viewBox="0 0 10 10" aria-hidden="true">
                              <path d={allD(x)} />
                            </svg>
                            <small aria-hidden="true">
                              {numOf(x.id)}
                              <em>{own(x.id)}</em>
                            </small>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="hs-hf-stage" hidden={g.list}>
              <svg
                ref={svgRef}
                className={`hs-hf-svg is-${g.phase}`}
                viewBox={`0 0 ${SIZE} ${SIZE}`}
                role="application"
                tabIndex={0}
                aria-label={`ひとふでの 紙「${daily ? "きょうの ひとふで" : f.name}」。点 ${nb(f.pts.length, "こ")}、線 ${nb(f.es.length, "本")}。矢印キーで えらんで、Enter で スタート・なぞる。Backspace で ひとつ もどる`}
                style={{ "--gap": `${gap}s` } as CSSProperties}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onKeyDown={onKey}
              >
                {g.ready && (
                  <>
                    {f.deco.map((d, k) => <ellipse key={k} className="hs-hf-deco" cx={d.x} cy={d.y} rx={d.rx} ry={d.ry} fill={d.fill} />)}
                    <g className="hs-hf-lines">{f.es.map((_, i) => <path key={i} d={dOf(f, i)} />)}</g>
                    {/* クレヨンの ざらざら（紙の 白が ところどころ 見える。1 つの マスクを 台 ぜんぶに） */}
                    <defs>
                      <pattern id="hs-hf-grain" width="1.3" height="1.3" patternUnits="userSpaceOnUse">
                        <rect width="1.3" height="1.3" fill="#fff" />
                        <path d={GRAIN} fill="#777" />
                      </pattern>
                      <mask id="hs-hf-crayon" maskUnits="userSpaceOnUse" x="0" y="0" width={SIZE} height={SIZE}>
                        <rect width={SIZE} height={SIZE} fill="url(#hs-hf-grain)" />
                      </mask>
                    </defs>
                    <g className="hs-hf-inks" mask="url(#hs-hf-crayon)">
                      {inks.map((d, k) => <path key={`${k}-${g.path[k]}`} d={d} pathLength={1} style={{ "--c": DYES[k % 8], "--k": k } as CSSProperties} />)}
                    </g>
                    {hint && hint.e >= 0 && <path className="hs-hf-hintline" d={dOf(f, hint.e, at)} style={{ "--c": DYES[g.path.length % 8] } as CSSProperties} />}
                    {g.sel >= 0 && g.phase === "play" && <path className="hs-hf-sel" d={dOf(f, g.sel, at)} />}
                    <line ref={bandRef} className="hs-hf-band" visibility="hidden" />
                    <g className="hs-hf-dots">
                      {f.pts.map((p, v) => (
                        <circle
                          key={`${g.id}${v}`}
                          className={`${v === at ? "is-pen" : !deg[v] && g.start >= 0 ? "is-full" : ""}${g.bump === v ? ` is-bump${g.bumpN % 2}` : ""}${v === at && g.stuck ? " is-stuck" : ""}`}
                          cx={p[0]}
                          cy={p[1]}
                          r={v === at ? 0.3 : 0.22}
                          style={v === at ? ({ "--c": DYES[g.path.length % 8] } as CSSProperties) : undefined}
                        />
                      ))}
                    </g>
                    {hp && <circle className="hs-hf-hintdot" cx={hp[0]} cy={hp[1]} r={0.62} />}
                    {g.cur >= 0 && g.phase === "play" && <circle className="hs-hf-cur" cx={f.pts[g.cur][0]} cy={f.pts[g.cur][1]} r={0.5} />}
                    {at >= 0 && g.phase === "play" && (
                      <g className="hs-hf-pen" transform={`translate(${f.pts[at][0]} ${f.pts[at][1]}) rotate(${penAngle(f, at)}) translate(0.36 0)`} style={{ "--c": DYES[g.path.length % 8] } as CSSProperties} aria-hidden="true">
                        <polygon className="is-body" points={PENCIL.body} />
                        <polygon className="is-wood" points={PENCIL.wood} />
                        <polygon className="is-tip" points={PENCIL.tip} />
                      </g>
                    )}
                    {g.phase === "done" && SPARKS.map(([x, y, c], k) => <path key={k} className="hs-hf-spark" d={STAR} transform={`translate(${x} ${y})`} style={{ "--c": DYES[c], "--d": `${k * 0.07}s` } as CSSProperties} />)}
                  </>
                )}
              </svg>
              {hint && hint.e < 0 && hp && (
                <span className={`hs-hf-bubble${hp[1] < 3 ? " is-below" : ""}`} style={{ left: `${hp[0] * 10}%`, top: `${hp[1] * 10}%`, "--x": `${-hp[0] * 10}%` } as CSSProperties} aria-hidden="true">
                  ここから はじめると いいかも
                </span>
              )}
              {first && <span className="hs-hf-tip" aria-hidden="true">点から 線を なぞってね</span>}
              {g.phase !== "play" && (
                <span className="hs-hf-cheer" aria-hidden="true">
                  <b>やったね！</b>
                  <Pixels rows={HAPPY} size={40} />
                </span>
              )}
            </div>
            <p className="hs-hf-msg" hidden={g.list} aria-hidden="true">
              <span className="keep">{g.start < 0 ? `線 ${nb(f.es.length, "本")}` : `のこり ${nb(left, "本")}`}</span>
              <span className={`hs-hf-tipline${g.stuck ? " is-stuck" : ""}`}>{g.tip || (g.start < 0 ? "すきな 点から スタート" : "")}</span>
            </p>
          </div>

          <Side game={game} g={g} resRef={resRef} nameRef={nameRef} />
        </div>
        <p className="sr-only" aria-live="polite">{g.said}</p>
      </div>
    </section>
  );
}

/** よこ（ボタン・けっか・ひとこと・音・キーの 案内） */
function Side({ game, g, resRef, nameRef }: { game: Game; g: Snap; resRef: RefObject<HTMLDivElement | null>; nameRef: RefObject<HTMLButtonElement | null> }) {
  const press = (fn: () => void) => () => {
    primeAudio();
    fn();
  };
  /** けっかの札の ボタン（キーで 押したら、札が きえるので 図の 名前を えらんでおく） */
  const go = (fn: () => void) => (e: { detail: number }) => {
    if (!g.armed) return;
    primeAudio();
    fn();
    if (e.detail === 0) nameRef.current?.focus();
  };
  const live = g.phase === "play";
  const r = g.res;
  return (
    <div className="hs-hf-side">
      {g.phase === "done" && r ? (
        <div ref={resRef} className="hs-hf-res" role="group" aria-labelledby="hs-hf-res-t">
          <p id="hs-hf-res-t" className="hs-hf-res-t px-title">
            <span className="keep">できた！</span> <span className="keep">{`「${r.name}」`}</span>
          </p>
          <p className="hs-hf-tags">
            {r.first && <em>はじめて できた！</em>}
            {r.clean && <em>ヒントなし！</em>}
            {r.coins > 0 && <span className="keep">{`コイン +${r.coins}`}</span>}
            <span className="keep">{`線 ${nb(r.n, "本")}`}</span>
          </p>
          {r.id === LAST_ID && (
            <p className="hs-hf-aim">
              <span className="keep">さいごの もんだいまで、</span>
              <span className="keep">とけたね。</span>
            </p>
          )}
          <div className="hs-hf-res-b">
            <button type="button" className="hm-btn hm-btn--main" aria-disabled={!g.armed || undefined} onClick={go(game.next)}>
              つぎへ
            </button>
            <button type="button" className="hm-btn" aria-disabled={!g.armed || undefined} onClick={go(() => game.open(r.id, true))}>
              もういちど
            </button>
          </div>
        </div>
      ) : (
        <div className="hs-hf-ctl">
          <button type="button" className={`hm-btn hm-btn--main${g.stuck ? " is-call" : ""}`} aria-disabled={!live || g.start < 0 || undefined} onClick={press(game.undo)}>
            ひとつ<wbr />もどる
          </button>
          <button type="button" className="hm-btn" aria-disabled={!live || g.start < 0 || undefined} onClick={press(game.reset)}>
            はじめ<wbr />から
          </button>
          <button type="button" className="hm-btn" aria-disabled={!live || g.hints >= HINTS || undefined} onClick={press(game.hint)}>
            ヒント<small>{`のこり ${HINTS - g.hints}`}</small>
          </button>
        </div>
      )}
      <p className="hs-hf-note">
        <span className="keep">点から 線に そって なぞると、</span>
        <span className="keep">クレヨンの 色に なるよ。</span>{" "}
        <span className="keep">{"おなじ 線は 2\u00a0回 なぞれない。"}</span>
        <span className="keep">ぜんぶ なぞれたら できあがり！</span>
      </p>
      <SoundSwitch />
      <p className="hs-hf-keys">
        <span className="keep">キーボードでも</span> <span className="keep">あそべます</span>
        <span className="keep">（紙を えらんで、</span>
        <span className="keep">矢印で えらぶ・</span>
        <span className="keep">Enter で なぞる・</span>
        <span className="keep">Backspace で もどる）</span>
      </p>
    </div>
  );
}
