"use client";

/*
 * おせちの じゅうばこ（ひみつのホーム）。v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
 * 黒い うるしの じゅうばこ（n × n の マス）に、かたちの ちがう ごちそう（えび・たい・だてまき…）を すきまなく つめる パズル。
 * 決まり・ごちそうの 絵・ステージ・とく道具は secret-osechi-data.ts（8 つの はこ × 3 だん＝24 と、日づけから 作る「きょうの じゅうばこ」）
 * - ごちそうを トレーから はこへ ひっぱって いれる（マスに ぴたっと。おける ところが うすく 光る）。おすと 時計まわりに 90 度。
 *   ［うらがえす］は 左右が ちがう かたちだけ。はこの 外へ ひっぱると トレーへ もどる。いれると その ごちそうの いわれ（ひとこと）が 出る
 * - キーボード：ごちそうを えらんで Enter（はこの 上に 出る）→ 矢印で うごかす・R で まわす・F で うらがえす・Enter で おく・Esc で やめる。
 *   はこの ごちそうは Delete で トレーへ
 * - ［ヒント］：とく道具の とき方で、いちばん 左上の あきマスに 入る ごちそうを 1 つ いれる（いまの ならびで とけない ときは、あわない ものを トレーへ）
 * - できあがり：かかった じかん・ヒントの 回数・スタンプ（ヒントなしは はなまる）。3 だん ぜんぶ つめた はこは、ふたを して かさねた じゅうばこと あいさつ
 * - ほうび：記録と コインは つめおわった とき（ヒントなしで はじめて つめた ステージは addCoins(1)＝ぜんぶで 24 まで・きょうの じゅうばこは その日
 *   はじめての できあがりで +2）。けっかの札が 出て 0.8 秒後（それより早く ほかへ・離れるなら、そのとき）に きょうのおねがい track("osechi")、
 *   さいごの 8-3 なら ひみつ unlock("osechi")
 * - 記録は その端末だけ（localStorage の muchu-osechi。{ v: 1, marks: { id: 1 できた・2 ヒントなし }, best: { id: いちばん はやい 秒 }, day: きょうの
 *   じゅうばこを つめた日, dayMark: その日の しるし, coinDay: きょうの じゅうばこの コインを わたした日, coinN: ヒントなしの コインの 数, last: さいごに ひらいた ステージ }）。
 *   読めない・書けないブラウザでも 遊べる。とちゅうの ならびは、この画面の あいだ ステージごとに のこる
 * - うごきは CSS だけ（コマを 回しつづけない）。じかんは 画面が かくれている あいだ 止める
 * - はじめは 箱と トレーの わくだけ（ごちそうの 絵は、章が 近づいてから）
 * - 確かめる用（手元の画面だけ）：window.__muchuOsechi（peek・open・put・solve・hint・xy・cell）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { useDay } from "./secret-day";
import { BOX_SAY, BOXES, boxOf, cellsOf, chiral, dailyOf, foodName, foodSay, hintOf, hintsFor, LAST_ID, orient, pictureOf, solve, stackArt, stageOf, STAGE_IDS, tierOf, TIERS, type FoodId, type ShapeId, type Stage } from "./secret-osechi-data";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-osechi.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;
const DAILY = "d";
const ORDER = [...STAGE_IDS, DAILY];
/** ミリ秒：できあがりの 演出から けっかの札まで・おねがいまで・札の ボタンを 押せるまで */
const T = { show: 800, pay: 800, arm: 500 };
const MARK = ["未クリア", "できた", "はなまる"] as const;
const GLYPH = ["・", "○", "◎"] as const;
const ARROWS: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };

/* ───── その端末だけの記録（localStorage の muchu-osechi） ───── */

const KEY = "muchu-osechi";
type Rec = { v: 1; marks: Record<string, number>; best: Record<string, number>; day: string; dayMark: number; coinDay: string; coinN: number; last: string };
const NO_REC: Rec = { v: 1, marks: {}, best: {}, day: "", dayMark: 0, coinDay: "", coinN: 0, last: "" };
const int = (x: unknown, hi: number) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= hi ? x : 0);
const dayOf = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
const objOf = (x: unknown) => (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
/** ステージごとの 数（知らない id・はんいの 外は すてる） */
const perStage = (x: unknown, hi: number) => Object.fromEntries(STAGE_IDS.map((id) => [id, int(objOf(x)[id], hi)]).filter(([, v]) => v));
function readRec(): Rec {
  try {
    const o = objOf(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
    const last = typeof o.last === "string" && ORDER.includes(o.last) ? o.last : "";
    return { v: 1, marks: perStage(o.marks, 2), best: perStage(o.best, 99_999), day: dayOf(o.day), dayMark: int(o.dayMark, 2), coinDay: dayOf(o.coinDay), coinN: int(o.coinN, STAGE_IDS.length), last };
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
    /* 残せないブラウザでも、この画面のあいだは記録が見える */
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

/* ───── ステージの 見方 ───── */

const dailies = new Map<string, Stage>();
const stageFor = (id: string, day: string): Stage => {
  if (id !== DAILY) return stageOf(id) ?? (stageOf(STAGE_IDS[0]) as Stage);
  let s = dailies.get(day);
  if (!s) dailies.set(day, (s = dailyOf(day)));
  return s;
};
const boxIds = (b: number) => TIERS.map((_, t) => `${b + 1}-${t + 1}`);
const imgs = new Map<string, string>();
const urlOf = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const imgOf = (f: FoodId, s: ShapeId) => {
  let u = imgs.get(f + s);
  if (!u) imgs.set(f + s, (u = urlOf(pictureOf(f, s))));
  return u;
};
const where = (x: number, y: number) => `上から ${nb(y + 1, "だん目")}、左から ${nb(x + 1, "れつ目")}`;
const timeText = (sec: number) => (sec >= 60 ? `${nb(Math.floor(sec / 60), "ふん")} ${nb(sec % 60, "びょう")}` : nb(sec, "びょう"));
/** ごちそうの いちばん 長い ところ（トレーの わくの 大きさ） */
const longOf = (st: Stage, i: number) => {
  const o = orient(st.pieces[i].s, 0, 0);
  return Math.max(o.w, o.h);
};
/** くるっと まわる 向きの 数を、いまの 数から いちばん 近く */
const nearSpin = (spin: number, r: number) => {
  const d = (((r - spin) % 4) + 4) % 4;
  return spin + (d === 3 ? -1 : d);
};

/* ───── 遊びの中身 ───── */

type Spot = { x: number; y: number };
type PS = { at: Spot | null; r: number; g: number; spin: number };
type Phase = "play" | "fill" | "done";
type Result = { id: string; sec: number; hints: number; mark: number; first: boolean; best: boolean; coins: number; box: number };
type Tip = { f: FoodId | null; s?: ShapeId; t: string };
/** sel：えらんでいる ごちそう・drag：ひっぱっている ごちそう・ghost：おける ところ・kb：キーボードで うごかしている ところ・bump／pop／flash：ゆらす／おいた／ヒントの ごちそう（n を かえて うごきを もう一度） */
type Snap = {
  id: string; day: string; ps: readonly PS[]; sel: number; hints: number; phase: Phase; res: Result | null; armed: boolean; list: boolean; said: string; tip: Tip;
  drag: number; ghost: Spot | null; kb: Spot | null; bump: number; bumpN: number; pop: number; popN: number; flash: number; flashN: number; ready: boolean; focus: number; focusN: number;
};
/** ステージごとの とちゅう（acc：かかった ミリ秒・run：いま はかりはじめた 時刻・on：うごかしはじめた） */
type Work = { ps: readonly PS[]; hints: number; done: boolean; acc: number; run: number; on: boolean };
type Drag = { pi: number; id: number; x0: number; y0: number; moved: boolean; box: boolean; el: HTMLElement; gx: number; gy: number; lift: number };
const HELLO: Tip = { f: null, t: "ごちそうを はこへ ひっぱって いれよう。おすと まわるよ。" };

function createGame() {
  const subs = new Set<() => void>();
  const work = new Map<string, Work>();
  const owe = { track: false, unlock: false };
  let root: HTMLElement | null = null;
  let flyEl: HTMLElement | null = null;
  let fly = [0, 0];
  let drag: Drag | null = null;
  let [showT, payT, armT] = [0, 0, 0];

  const keyOf = (id: string, day: string) => (id === DAILY ? `d:${day}` : id);
  const fresh = (st: Stage, old?: readonly PS[]): Work => ({ ps: st.pieces.map((p, i) => ({ at: null, r: p.r, g: p.g, spin: old?.[i] ? nearSpin(old[i].spin, p.r) : p.r })), hints: 0, done: false, acc: 0, run: 0, on: false });
  function snapOf(id: string, quiet: boolean, again = false, prev?: Snap): Snap {
    const day = id === DAILY ? todayKey() : "";
    const st = stageFor(id, day);
    let w = work.get(keyOf(id, day));
    if (!w || w.done || again) work.set(keyOf(id, day), (w = fresh(st, w?.ps)));
    const said = quiet ? (prev?.said ?? "") : `${id === DAILY ? "きょうの じゅうばこ" : `${BOXES[boxOf(id)].name}、${TIERS[tierOf(id)]}`}（${st.n} × ${nb(st.n, "マス")}）。ごちそう ${nb(st.pieces.length, "こ")}。`;
    const n = (k: "bumpN" | "popN" | "flashN" | "focusN") => prev?.[k] ?? 0;
    return { id, day, ps: w.ps, sel: -1, hints: w.hints, phase: "play", res: null, armed: false, list: false, said, tip: HELLO, drag: -1, ghost: null, kb: null, bump: -1, bumpN: n("bumpN"), pop: -1, popN: n("popN"), flash: -1, flashN: n("flashN"), ready: prev?.ready ?? false, focus: -1, focusN: n("focusN") };
  }
  /** はじめに ひらく ステージ（さいごに ひらいた もの。きょうの じゅうばこは 作るのに 手間が かかるので、ひらくまで 作らない） */
  const firstId = () => {
    const last = typeof window === "undefined" ? "" : getRec().last;
    return last && last !== DAILY ? last : STAGE_IDS[0];
  };
  let snap = snapOf(firstId(), true);
  const cur = () => work.get(keyOf(snap.id, snap.day));
  const set = (p: Partial<Snap>) => {
    snap = { ...snap, ...p };
    const w = cur();
    if (w) Object.assign(w, { ps: snap.ps, hints: snap.hints });
    for (const f of subs) f();
  };
  const say = (t: string) => set({ said: snap.said === t ? `${t} ` : t });
  const stage = () => stageFor(snap.id, snap.day);
  const nameOf = (pi: number) => foodName(stage().pieces[pi].f);

  /* ── じかん（画面が かくれている あいだは 止める） ── */
  function begin() {
    const w = cur();
    if (!w || w.done) return;
    w.on = true;
    if (!w.run && !document.hidden) w.run = clock();
  }
  function pause() {
    const w = cur();
    if (w?.run) [w.acc, w.run] = [w.acc + clock() - w.run, 0];
  }
  const onVis = () => (document.hidden ? pause() : cur()?.on && begin());

  /* ── はこの マス ── */
  /** マスごとの ごちそうの 番号（skip は かぞえない。−1 は あき） */
  function occ(st: Stage, ps: readonly PS[], skip = -1) {
    const o = new Int16Array(st.n * st.n).fill(-1);
    ps.forEach((p, i) => {
      if (i !== skip && p.at) for (const c of cellsOf(st.n, st.pieces[i].s, { ...p.at, r: p.r, g: p.g }) ?? []) o[c] = i;
    });
    return o;
  }
  function fits(st: Stage, pi: number, at: Spot, r: number, g: number) {
    const cs = cellsOf(st.n, st.pieces[pi].s, { ...at, r, g });
    if (!cs) return false;
    const o = occ(st, snap.ps, pi);
    return cs.every((c) => o[c] < 0);
  }
  /** (fx, fy) に いちばん 近い おける ところ（rad マスまで さがす） */
  function nearest(st: Stage, pi: number, r: number, g: number, fx: number, fy: number, rad: number) {
    let best: { at: Spot; d: number } | null = null;
    for (let dy = -rad; dy <= rad; dy++)
      for (let dx = -rad; dx <= rad; dx++) {
        const at = { x: Math.round(fx) + dx, y: Math.round(fy) + dy };
        const d = (at.x - fx) ** 2 + (at.y - fy) ** 2;
        if ((!best || d < best.d) && fits(st, pi, at, r, g)) best = { at, d };
      }
    return best?.at ?? null;
  }

  /* ── おく・もどす・まわす ── */
  function put(pi: number, at: Spot) {
    const st = stage();
    const ps = snap.ps.slice();
    ps[pi] = { ...ps[pi], at };
    const f = st.pieces[pi].f;
    ring("box", 0.3, [SCALE[pi % 8]]);
    ring("pop", 0.08, [12 + SCALE[pi % 8]], 0, 0.05);
    set({ ps, sel: pi, kb: null, pop: pi, popN: snap.popN + 1, tip: { f, s: st.pieces[pi].s, t: foodSay(f) } });
    say(`${foodName(f)}を いれたよ（${where(at.x, at.y)}）。${foodSay(f)}。`);
    if (ps.every((p) => p.at)) fill();
  }
  function home(pi: number) {
    const ps = snap.ps.slice();
    ps[pi] = { ...ps[pi], at: null };
    ring("swish", 0.1, [0]);
    set({ ps, sel: pi, kb: null });
    say(`${nameOf(pi)}を トレーに もどしたよ。`);
  }
  function bump(pi: number, t: string) {
    ring("pluck", 0.1, [-17]);
    set({ bump: pi, bumpN: snap.bumpN + 1, tip: { f: null, t } });
    say(t);
  }
  /** まわす（flip なら うらがえす）。はこの 中なら、まわりの あいた ところに ずらして おさめる */
  function turn(pi: number, flip: boolean) {
    if (snap.phase !== "play") return;
    begin();
    const st = stage();
    const pc = st.pieces[pi];
    const p = snap.ps[pi];
    if (flip && !chiral(pc.s)) return bump(pi, "この かたちは、うらがえしても おなじだよ。");
    const d = p.g ? -1 : 1;
    const [r, g, spin] = flip ? [p.r, p.g ^ 1, p.spin] : [(p.r + d) & 3, p.g, p.spin + d];
    const [o, old] = [orient(pc.s, r, g), orient(pc.s, p.r, p.g)];
    const kb = snap.kb && snap.sel === pi ? snap.kb : null;
    const base = kb ?? p.at;
    let at = p.at;
    if (base) {
      const [cx, cy] = [base.x + (old.w - o.w) / 2, base.y + (old.h - o.h) / 2];
      if (kb) at = { x: clamp(Math.round(cx), 0, st.n - o.w), y: clamp(Math.round(cy), 0, st.n - o.h) };
      else if (!(at = nearest(st, pi, r, g, cx, cy, 2))) return bump(pi, "ここでは まわせないよ。トレーに もどして まわしてね。");
    }
    const ps = snap.ps.slice();
    ps[pi] = { at: kb ? p.at : at, r, g, spin };
    ring(flip ? "swish" : "pop", 0.1, [flip ? 5 : spin % 2 ? -5 : -7]);
    set({ ps, sel: pi, ...(kb ? { kb: at } : {}) });
    say(`${nameOf(pi)}を ${flip ? "うらがえした" : "まわした"}よ。`);
  }

  /* ── キーボード：はこの 上に だして うごかす ── */
  function lift(pi: number) {
    if (snap.phase !== "play") return;
    begin();
    const st = stage();
    const p = snap.ps[pi];
    const o = orient(st.pieces[pi].s, p.r, p.g);
    let at = p.at;
    for (let c = 0; !at && c < st.n * st.n; c++) {
      const s = { x: c % st.n, y: Math.floor(c / st.n) };
      if (fits(st, pi, s, p.r, p.g)) at = s;
    }
    at ??= { x: 0, y: 0 };
    at = { x: clamp(at.x, 0, st.n - o.w), y: clamp(at.y, 0, st.n - o.h) };
    ring("pop", 0.08, [7]);
    set({ sel: pi, kb: at });
    say(`${nameOf(pi)}を はこの 上に だしたよ（${where(at.x, at.y)}）。矢印で うごかして、Enter で おく。R で まわす${chiral(st.pieces[pi].s) ? "・F で うらがえす" : ""}。Esc で やめる。`);
  }
  function nudge(dx: number, dy: number) {
    const st = stage();
    const [pi, k] = [snap.sel, snap.kb];
    if (!k || pi < 0) return;
    const p = snap.ps[pi];
    const o = orient(st.pieces[pi].s, p.r, p.g);
    const at = { x: clamp(k.x + dx, 0, st.n - o.w), y: clamp(k.y + dy, 0, st.n - o.h) };
    if (at.x === k.x && at.y === k.y) return ring("pluck", 0.08, [-17]);
    set({ kb: at });
    say(`${where(at.x, at.y)}${fits(st, pi, at, p.r, p.g) ? "" : "（ほかの ごちそうと かさなる）"}`);
  }
  function drop() {
    const [pi, k] = [snap.sel, snap.kb];
    if (!k || pi < 0) return;
    const p = snap.ps[pi];
    if (!fits(stage(), pi, k, p.r, p.g)) return bump(pi, "ここには はいらないよ。ほかの ごちそうと かさなるよ。");
    put(pi, k);
    // つぎは トレーに のこっている ごちそうへ
    const nx = snap.ps.findIndex((q) => !q.at);
    if (nx >= 0 && snap.phase === "play") set({ focus: nx, focusN: snap.focusN + 1 });
  }
  const stopKb = () => snap.kb && set({ kb: null });
  /** ボタンを キーボードで おした（Enter・スペース。読み上げの「おす」も） */
  function act(pi: number) {
    if (snap.phase !== "play") return;
    if (snap.kb && snap.sel === pi) return drop();
    stopKb();
    lift(pi);
  }
  /** キー（矢印・R・F・Esc・Delete）。うけとったら true */
  function keys(k: string, focus: number) {
    if (snap.phase !== "play") return false;
    const pi = snap.kb ? snap.sel : focus;
    if (pi < 0) return false;
    const a = ARROWS[k];
    if (a) {
      if (!snap.kb) {
        const was = snap.ps[pi].at;
        lift(pi);
        if (!was) return true;
      }
      nudge(a[0], a[1]);
      return true;
    }
    if (k === "r" || k === "R") return turn(pi, false), true;
    if (k === "f" || k === "F") return turn(pi, true), true;
    if (k === "Escape" && snap.kb) return stopKb(), say("やめたよ。"), true;
    if ((k === "Delete" || k === "Backspace") && snap.ps[pi].at) return stopKb(), home(pi), true;
    return false;
  }

  /* ── ゆびと マウス：ひっぱる・おす ── */
  function measure() {
    const grid = root?.querySelector<HTMLElement>(".hs-os-grid");
    if (!root || !grid) return null;
    const b = grid.getBoundingClientRect();
    return { a: root.getBoundingClientRect(), b, t: b.width / stage().n };
  }
  function endDrag() {
    drag = null;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
  }
  function down(e: ReactPointerEvent<HTMLElement>, pi: number) {
    if (snap.phase !== "play" || drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    stopKb();
    begin();
    drag = { pi, id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, box: !!snap.ps[pi].at, el: e.currentTarget, gx: 0, gy: 0, lift: e.pointerType === "mouse" ? 0 : 1 };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }
  function move(e: PointerEvent) {
    const [d, m] = [drag, measure()];
    if (!d || e.pointerId !== d.id || !m) return;
    const st = stage();
    const p = snap.ps[d.pi];
    const o = orient(st.pieces[d.pi].s, p.r, p.g);
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.lift ? 10 : 6)) return;
      // つかんだ ところが ゆびの 下に くるように（トレーの 小さい 絵からでも、はこの 大きさで）。ゆびなら 少し 上に うかせる
      const r = (d.box ? d.el : (d.el.querySelector(".hs-os-art") ?? d.el)).getBoundingClientRect();
      [d.gx, d.gy] = [clamp((d.x0 - r.left) / r.width, 0, 1) * o.w * m.t, clamp((d.y0 - r.top) / r.height, 0, 1) * o.h * m.t];
      d.lift = d.lift ? Math.min(m.t * 0.85, 52) : 0;
      d.moved = true;
      ring("pop", 0.08, [7]);
      set({ drag: d.pi, sel: d.pi });
    }
    const [x, y] = [e.clientX - d.gx, e.clientY - d.gy - d.lift];
    fly = [x - m.a.left, y - m.a.top];
    if (flyEl) flyEl.style.translate = `${fly[0]}px ${fly[1]}px`;
    const [fx, fy] = [(x - m.b.left) / m.t, (y - m.b.top) / m.t];
    const [cx, cy] = [fx + o.w / 2, fy + o.h / 2];
    const gh = cx > -0.4 && cy > -0.4 && cx < st.n + 0.4 && cy < st.n + 0.4 ? nearest(st, d.pi, p.r, p.g, fx, fy, 1) : null;
    if (gh?.x !== snap.ghost?.x || gh?.y !== snap.ghost?.y) set({ ghost: gh });
  }
  function up(e: PointerEvent) {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    endDrag();
    primeAudio();
    if (!d.moved) return void (e.type === "pointerup" && turn(d.pi, false));
    const gh = snap.ghost;
    const b = measure()?.b;
    set({ drag: -1, ghost: null });
    if (e.type === "pointercancel") return;
    if (gh) return put(d.pi, gh);
    const over = b && e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom;
    if (over) return bump(d.pi, "ここには はいらないよ。あいている ところを さがしてね。");
    if (d.box) home(d.pi);
    else ring("swish", 0.06, [0]);
  }
  /** ひっぱっている ごちそうの 要素（出たら、いまの ゆびの 所へ） */
  function flyTo(el: HTMLDivElement | null) {
    flyEl = el;
    if (el) el.style.translate = `${fly[0]}px ${fly[1]}px`;
  }

  /* ── ヒント・やりなおし ── */
  function hint() {
    const st = stage();
    if (snap.phase !== "play" || snap.hints >= hintsFor(st)) return;
    stopKb();
    begin();
    const h = hintOf(st, snap.ps.map((p) => (p.at ? { ...p.at, r: p.r, g: p.g } : null)));
    if (!h || h.pi < 0) return;
    const ps = snap.ps.slice();
    for (const i of h.drop) ps[i] = { ...ps[i], at: null };
    ps[h.pi] = { at: { x: h.at.x, y: h.at.y }, r: h.at.r, g: h.at.g, spin: nearSpin(ps[h.pi].spin, h.at.r) };
    const left = hintsFor(st) - snap.hints - 1;
    const f = st.pieces[h.pi].f;
    ring("bell", 0.2, [12, 19], 0.08);
    set({ ps, hints: snap.hints + 1, sel: h.pi, flash: h.pi, flashN: snap.flashN + 1, tip: { f, s: st.pieces[h.pi].s, t: foodSay(f) } });
    say(`ヒント：${foodName(f)}を いれたよ（${where(h.at.x, h.at.y)}）。${h.drop.length ? `${h.drop.map(nameOf).join("と ")}は トレーに もどしたよ。` : ""}のこり ${nb(left, "回")}。`);
    if (ps.every((p) => p.at)) fill();
  }
  function reset() {
    if (snap.phase !== "play") return;
    const st = stage();
    const w = fresh(st, snap.ps);
    work.set(keyOf(snap.id, snap.day), w);
    ring("swish", 0.14, [0]);
    set({ ps: w.ps, hints: 0, sel: -1, kb: null, tip: HELLO });
    say("ぜんぶ トレーに もどしたよ。");
  }

  /* ── できあがり：記録と コインは すぐ。けっかの札は 少しあと、おねがい・ひみつは その 0.8 秒後 ── */
  function fill() {
    const w = cur();
    pause();
    const sec = Math.max(1, Math.round((w?.acc ?? 0) / 1000));
    if (w) w.done = true;
    const [rec, day, id, mark] = [getRec(), todayKey(), snap.id, snap.hints ? 1 : 2];
    let res: Result;
    if (id === DAILY) {
      const today = snap.day === day;
      const pay = today && rec.coinDay !== day;
      const prev = today && rec.day === day ? rec.dayMark : 0;
      res = { id, sec, hints: snap.hints, mark, first: today && !prev, best: false, coins: pay ? 2 : 0, box: -1 };
      if (today) saveRec({ day, dayMark: Math.max(prev, mark), coinDay: pay ? day : rec.coinDay });
    } else {
      const [prev, was, b] = [rec.marks[id] ?? 0, rec.best[id] ?? 0, boxOf(id)];
      const pay = mark === 2 && prev < 2 && rec.coinN < STAGE_IDS.length;
      const marks = { ...rec.marks, [id]: Math.max(prev, mark) };
      const box = boxIds(b).every((x) => marks[x]) && !boxIds(b).every((x) => rec.marks[x]) ? b : -1;
      res = { id, sec, hints: snap.hints, mark, first: !prev, best: was > 0 && sec < was, coins: pay ? 1 : 0, box };
      saveRec({ marks, best: { ...rec.best, [id]: was ? Math.min(was, sec) : sec }, coinN: rec.coinN + (pay ? 1 : 0) });
    }
    if (res.coins) addCoins(res.coins);
    [owe.track, owe.unlock] = [true, id === LAST_ID];
    ring("box", 0.34, [0, 4, 7, 12], 0.09, 0.12);
    ring("bell", 0.26, [12, 16, 19], 0, 0.6);
    if (res.box >= 0) ring("bell", 0.24, [19, 24], 0.2, 1.2);
    set({ phase: "fill", sel: -1, kb: null, ghost: null, drag: -1, tip: { f: null, t: "できあがり！ すきまなく つめられたね。" } });
    say("できあがり！ すきまなく つめられたね。");
    window.clearTimeout(showT);
    showT = window.setTimeout(
      () => {
        set({ phase: "done", res, armed: false, said: `できあがり！ ${MARK[mark]}。じかん ${timeText(sec)}、ヒント ${nb(res.hints, "回")}。${res.coins ? `コイン +${res.coins}。` : ""}${res.box >= 0 ? `${BOXES[res.box].name}、かんせい！ ${BOX_SAY[res.box]}` : ""}` });
        payT = window.setTimeout(payOut, T.pay);
        armT = window.setTimeout(() => set({ armed: true }), T.arm);
      },
      calm() ? 0 : T.show,
    );
  }
  function payOut() {
    window.clearTimeout(payT);
    if (owe.track) track("osechi");
    if (owe.unlock) unlock("osechi");
    owe.track = owe.unlock = false;
  }
  function stopAll() {
    if (drag) endDrag();
    payOut();
    pause();
    [showT, payT, armT].forEach(window.clearTimeout);
  }
  function open(id: string, how: "keep" | "again" = "keep") {
    stopAll();
    set(snapOf(id, false, how === "again", snap));
    saveRec({ last: id });
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => snap,
    attach(el: HTMLElement) {
      root = el;
      document.addEventListener("visibilitychange", onVis);
      window.addEventListener("pagehide", payOut);
      const off = on((e) => void (e.type === "play" && pause()));
      return () => {
        stopAll();
        off();
        root = null;
        document.removeEventListener("visibilitychange", onVis);
        window.removeEventListener("pagehide", payOut);
      };
    },
    /** 章が 近づいた：ごちそうの 絵を 出す */
    near() {
      if (!snap.ready) set({ ready: true });
    },
    open,
    step: (d: number) => open(ORDER[(ORDER.indexOf(snap.id) + d + ORDER.length) % ORDER.length]),
    /** つぎへ：8-3 の つぎは きょうの じゅうばこ、その つぎは はなまるで ない いちばん 前の ステージ */
    next() {
      const rec = getRec();
      open(snap.id === LAST_ID ? DAILY : snap.id === DAILY ? (STAGE_IDS.find((id) => (rec.marks[id] ?? 0) < 2) ?? STAGE_IDS[0]) : ORDER[ORDER.indexOf(snap.id) + 1]);
    },
    list: (v: boolean) => set({ list: v }),
    focus(pi: number) {
      if (snap.sel !== pi && !snap.kb) set({ sel: pi });
    },
    down,
    act,
    keys,
    turn: (flip: boolean) => {
      const pi = snap.sel >= 0 ? snap.sel : snap.ps.findIndex((p) => !p.at);
      if (pi >= 0) turn(pi, flip);
    },
    hint,
    reset,
    flyTo,
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ ...snap, st: stage(), work: cur(), owe: { ...owe }, rec: getRec(), dragging: drag && { pi: drag.pi, moved: drag.moved } }),
          /** ごちそう pi を (x, y) に（向き r, g で）おく（おけなければ false） */
          put(pi: number, x: number, y: number, r?: number, g?: number) {
            const p = snap.ps[pi];
            const [rr, gg] = [r ?? p.r, g ?? p.g];
            if (snap.phase !== "play" || !fits(stage(), pi, { x, y }, rr, gg)) return false;
            const ps = snap.ps.slice();
            ps[pi] = { ...p, r: rr, g: gg, spin: nearSpin(p.spin, rr) };
            set({ ps });
            begin();
            put(pi, { x, y });
            return true;
          },
          /** はじめの とき方で つめる（leave こ だけ トレーに のこす） */
          solve(leave = 0) {
            const sol = solve(stage(), [], 1).first;
            if (!sol || snap.phase !== "play") return false;
            const keep = snap.ps.length - leave;
            const ps = snap.ps.map((p, i) => (i < keep ? { at: { x: sol[i].x, y: sol[i].y }, r: sol[i].r, g: sol[i].g, spin: nearSpin(p.spin, sol[i].r) } : { ...p, at: null }));
            begin();
            set({ ps });
            if (ps.every((p) => p.at)) fill();
            return sol;
          },
          /** トレーの ごちそう（はこの 中なら その 1 マス目）・はこの マスの まん中の 画面の 座標（本物の 指・マウスで 押す用） */
          xy(pi: number) {
            const el = root?.querySelector<HTMLElement>(`.hs-os-pc[data-pi="${pi}"] .hs-os-hit`) ?? root?.querySelector<HTMLElement>(`.hs-os-slot[data-pi="${pi}"] .hs-os-art`);
            const r = el?.getBoundingClientRect();
            return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
          },
          cell(x: number, y: number) {
            const m = measure();
            return m ? [m.b.left + (x + 0.5) * m.t, m.b.top + (y + 0.5) * m.t] : null;
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

const stacks = new Map<number, { lid: string; tier: string }>();
const stackOf = (b: number) => {
  let s = stacks.get(b);
  if (!s) {
    const a = stackArt(BOXES[b].color);
    stacks.set(b, (s = { lid: urlOf(a.lid), tier: urlOf(a.tier) }));
  }
  return s;
};

export function SecretOsechi() {
  const rec = useRec();
  const today = useDay();
  const [game] = useState(createGame);
  const [flyRef] = useState(() => (el: HTMLDivElement | null) => game.flyTo(el));
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const st = stageFor(g.id, g.day);
  const stageRef = useRef<HTMLDivElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const detach = game.attach(el);
    // 章が近づいたら（手があいたときに）ごちそうの 絵を 出す
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(game.near, { timeout: 400 }) : setTimeout(game.near, 60));
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => es[es.length - 1].isIntersecting && soon(), { rootMargin: "600px 0px" });
    io?.observe(el);
    if (!io) game.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuOsechi = { ...game.dev, near: game.near, open: game.open, hint: game.hint, next: game.next };
    return () => {
      io?.disconnect();
      if (DEV) delete wnd.__muchuOsechi;
      detach();
    };
  }, [game]);

  // キーボードで おいたあと：つぎの ごちそうへ
  useEffect(() => {
    if (g.focus >= 0) stageRef.current?.querySelector<HTMLElement>(`.hs-os-slot[data-pi="${g.focus}"]`)?.focus();
  }, [g.focus, g.focusN]);

  // けっかの札が出たら、見える所へ（キーボードで あそんでいた人には［つぎへ］を えらんでおく）
  useEffect(() => {
    const el = resRef.current;
    if (!g.res || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    const a = document.activeElement;
    if (!a || a === document.body || el.closest(".hs-os-game")?.contains(a)) el.querySelector("button")?.focus({ preventScroll: true });
  }, [g.res]);

  const own = (id: string) => (id === DAILY ? (today && rec.day === today ? rec.dayMark : 0) : (rec.marks[id] ?? 0));
  const live = g.phase === "play";
  const r = g.res;
  const longs = st.pieces.map((_, i) => longOf(st, i));
  /** トレーの 行の めやす（はこの マスの 大きさを、画面の たかさから きめる ため） */
  const [md, rows] = [Math.max(...longs), longs.length > 3 ? 2 : 1];
  const free = st.n * st.n - g.ps.reduce((s, p, i) => s + (p.at ? orient(st.pieces[i].s, 0, 0).cells.length : 0), 0);
  const left = hintsFor(st) - g.hints;
  const selS = g.sel >= 0 ? st.pieces[g.sel]?.s : undefined;
  const mine = own(g.id);
  const tipF = g.tip.f;
  /** キーボードで うごかしている ごちそうが、ほかと かさなっているか */
  const kbBad = (() => {
    if (!g.kb || g.sel < 0) return false;
    const mine = new Set(cellsOf(st.n, st.pieces[g.sel].s, { ...g.kb, r: g.ps[g.sel].r, g: g.ps[g.sel].g }) ?? []);
    return g.ps.some((p, i) => i !== g.sel && p.at && (cellsOf(st.n, st.pieces[i].s, { ...p.at, r: p.r, g: p.g }) ?? []).some((c) => mine.has(c)));
  })();
  /** ごちそうの 絵の 大きさ・向き（--t は はこ・トレーで かわる） */
  const art = (i: number): CSSProperties => {
    const p = g.ps[i];
    const { f, s } = st.pieces[i];
    const [b, o] = [orient(s, 0, 0), orient(s, p.r, p.g)];
    return { "--bw": b.w, "--bh": b.h, "--w": o.w, "--h": o.h, "--rot": p.spin, "--fx": p.g ? -1 : 1, "--img": g.ready ? imgOf(f, s) : "none" } as CSSProperties;
  };
  const press = (f: () => void) => () => {
    primeAudio();
    f();
  };
  /** ステージを かえる（キーで えらんだら、ボタンが きえるので 名前を えらんでおく） */
  const pick = (f: () => void) => (e: { detail: number }) => {
    primeAudio();
    f();
    if (e.detail === 0 && !game.get().res) nameRef.current?.focus();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Tab") return void game.keys("Escape", -1);
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-pi]");
    if (game.keys(e.key, el ? Number(el.dataset.pi) : -1)) e.preventDefault();
  };

  return (
    <section className="hm-sec hs-os" aria-labelledby="hs-os-h">
      <div className="hm-wrap">
        <h2 id="hs-os-h" className="hm-h2 px-title">
          おせちの<wbr />じゅうばこ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"ごちそうを ぴったり"}</span>{" "}
          <span className="keep">{"つめられるかな？"}</span>
        </p>

        <div className="hs-os-game">
          <div className="hs-os-main">
            <div className="hs-os-card">
            <div className="hs-os-hud">
              <button type="button" className="hs-os-nav" aria-label="まえの ステージ" onClick={pick(() => game.step(-1))}>
                <i aria-hidden="true" />
              </button>
              <button ref={nameRef} type="button" className="hs-os-name" aria-expanded={g.list} onClick={() => game.list(!g.list)}>
                <b>
                  {g.id === DAILY ? (
                    "きょうの じゅうばこ"
                  ) : (
                    <>
                      <span className="keep">{`${BOXES[boxOf(g.id)].name}・`}</span>
                      <span className="keep">{TIERS[tierOf(g.id)]}</span>
                    </>
                  )}
                </b>
                <small>
                  <span aria-hidden="true">{`${mine ? `${GLYPH[mine]} ${MARK[mine]}` : g.id === DAILY ? "日がわり" : MARK[0]} ・ えらぶ ▾`}</span>
                  <span className="sr-only">{`${MARK[mine]}。ステージを えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-os-nav is-next" aria-label="つぎの ステージ" onClick={pick(() => game.step(1))}>
                <i aria-hidden="true" />
              </button>
            </div>

            {g.list && (
              <div className="hs-os-list">
                <button type="button" className="hs-os-daily" aria-pressed={g.id === DAILY} onClick={pick(() => game.open(DAILY))}>
                  <b>きょうの じゅうばこ</b>
                  <small>{own(DAILY) ? `${GLYPH[own(DAILY)]} ${MARK[own(DAILY)]}` : "日がわり（だれでも おなじ）"}</small>
                </button>
                {BOXES.map((bx, b) => {
                  const done = boxIds(b).every((id) => own(id));
                  return (
                    <div key={bx.name} className="hs-os-row" role="group" aria-label={`${bx.name}${done ? "（かんせい）" : ""}`} style={{ "--c": bx.color } as CSSProperties}>
                      <p className="hs-os-rh" aria-hidden="true">
                        <i className={done ? "is-done" : undefined} />
                        {bx.name}
                      </p>
                      {boxIds(b).map((id, t) => (
                        <button key={id} type="button" aria-pressed={id === g.id} aria-label={`${TIERS[t]}、${MARK[own(id)]}`} onClick={pick(() => game.open(id))}>
                          <b aria-hidden="true">{["いち", "に", "さん"][t]}</b>
                          <small aria-hidden="true" className={own(id) ? undefined : "is-none"}>{GLYPH[own(id)]}</small>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}

            <div
              ref={stageRef}
              className={`hs-os-stage${g.drag >= 0 ? " is-drag" : ""}`}
              hidden={g.list}
              style={{ "--n": st.n, "--md": md, "--su": longs.reduce((a, b) => a + b, 0), "--np": longs.length, "--hd": st.n + 0.42 * rows * md, "--hc": `${rows > 1 ? 413 : 393}px` } as CSSProperties}
              onKeyDown={onKey}
            >
              <div className={`hs-os-box is-${g.phase}`} style={{ "--c": g.id === DAILY ? "#d4a93a" : BOXES[boxOf(g.id)].color } as CSSProperties}>
                <div className="hs-os-grid" role="group" aria-label={`じゅうばこ（${st.n} × ${nb(st.n, "マス")}）。あいている マス ${free}。ごちそうを えらんで Enter で だし、矢印で うごかして Enter で おく`}>
                  {g.ghost && g.drag >= 0 && (
                    <div className="hs-os-ghost" style={{ "--x": g.ghost.x, "--y": g.ghost.y } as CSSProperties} aria-hidden="true">
                      {orient(st.pieces[g.drag].s, g.ps[g.drag].r, g.ps[g.drag].g).cells.map(([x, y]) => (
                        <b key={`${x},${y}`} style={{ "--cx": x, "--cy": y } as CSSProperties} />
                      ))}
                    </div>
                  )}
                  {g.ready &&
                    st.pieces.map((pc, i) => {
                      const p = g.ps[i];
                      const kb = g.kb && g.sel === i ? g.kb : null;
                      const at = kb ?? p.at;
                      if (!at) return null;
                      const o = orient(pc.s, p.r, p.g);
                      const cls = `hs-os-pc${i === g.sel ? " is-sel" : ""}${kb ? ` is-kb${kbBad ? " is-bad" : ""}` : ""}${g.drag === i ? " is-lift" : ""}${g.pop === i ? ` is-pop${g.popN % 2}` : ""}${g.bump === i ? ` is-bump${g.bumpN % 2}` : ""}${g.flash === i ? ` is-flash${g.flashN % 2}` : ""}`;
                      return (
                        <button
                          key={`${g.id}${g.day}${i}`}
                          type="button"
                          className={cls}
                          data-pi={i}
                          style={{ ...art(i), "--x": at.x, "--y": at.y, "--k": i } as CSSProperties}
                          aria-label={`${foodName(pc.f)}、${where(at.x, at.y)}${kb ? "（うごかしている。Enter で おく）" : ""}`}
                          aria-disabled={!live || undefined}
                          onPointerDown={(e) => game.down(e, i)}
                          onFocus={() => game.focus(i)}
                          onClick={(e) => e.detail === 0 && (primeAudio(), game.act(i))}
                        >
                          <i className="hs-os-art" aria-hidden="true" />
                          {o.cells.map(([x, y]) => (
                            <b key={`${x},${y}`} className="hs-os-hit" style={{ "--cx": x, "--cy": y } as CSSProperties} />
                          ))}
                        </button>
                      );
                    })}
                </div>
              </div>

              <p className="hs-os-say" aria-hidden="true">
                {tipF && g.tip.s ? <i className="hs-os-say-i" style={{ "--img": imgOf(tipF, g.tip.s) } as CSSProperties} /> : <Pixels rows={SPRITES.shiro} size={22} className="hs-os-say-i" />}
                <span>
                  {tipF && <b>{foodName(tipF)}</b>}
                  {g.tip.t}
                </span>
              </p>

              <div className="hs-os-tray" role="group" aria-label="トレー（はこに いれる ごちそう）">
                {st.pieces.map((pc, i) => {
                  const p = g.ps[i];
                  const out = !!p.at || (g.kb !== null && g.sel === i) || g.drag === i;
                  return (
                    <button
                      key={`${g.id}${g.day}${i}`}
                      type="button"
                      className={`hs-os-slot${out ? " is-out" : ""}${i === g.sel && !p.at ? " is-sel" : ""}${g.bump === i && !p.at ? ` is-bump${g.bumpN % 2}` : ""}`}
                      data-pi={i}
                      tabIndex={p.at ? -1 : 0}
                      style={{ ...art(i), "--m": longs[i] } as CSSProperties}
                      aria-label={`${foodName(pc.f)}（${nb(orient(pc.s, 0, 0).cells.length, "マス")}）${p.at ? "、はこの 中" : ""}`}
                      aria-disabled={!live || !!p.at || undefined}
                      onPointerDown={(e) => !p.at && game.down(e, i)}
                      onFocus={() => !p.at && game.focus(i)}
                      onClick={(e) => e.detail === 0 && !p.at && (primeAudio(), game.act(i))}
                    >
                      <i className="hs-os-art" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>

              <div className="hs-os-flyer" aria-hidden="true">
                {g.drag >= 0 && (
                  <div ref={flyRef} className="hs-os-fly" style={art(g.drag)}>
                    <i className="hs-os-art" />
                  </div>
                )}
              </div>
              {g.ready && g.id === STAGE_IDS[0] && !rec.marks[g.id] && g.ps.every((p) => !p.at) && g.drag < 0 && (
                <span className="hs-os-tip" aria-hidden="true">
                  ひっぱって はこへ！
                </span>
              )}
            </div>
            </div>

            {!r && (
              <div className="hs-os-ctl" hidden={g.list}>
                <button type="button" className="hm-btn" aria-disabled={!live || g.sel < 0 || undefined} onClick={press(() => game.turn(false))}>
                  <i className="hs-os-ic is-turn" aria-hidden="true" />
                  まわす
                </button>
                <button type="button" className="hm-btn" aria-disabled={!live || !selS || !chiral(selS) || undefined} onClick={press(() => game.turn(true))}>
                  <i className="hs-os-ic is-flip" aria-hidden="true" />
                  うらがえす
                </button>
                <button type="button" className="hm-btn" aria-disabled={!live || left <= 0 || undefined} onClick={press(game.hint)}>
                  ヒント<small>{`のこり\u00a0${left}`}</small>
                </button>
                <button type="button" className="hm-btn" aria-disabled={!live || g.ps.every((p) => !p.at) || undefined} onClick={press(game.reset)}>
                  やりなおし
                </button>
              </div>
            )}
          </div>

          <div className="hs-os-side">
            {r ? (
              <div ref={resRef} className="hs-os-res" role="group" aria-labelledby="hs-os-res-t">
                {r.box >= 0 ? (
                  <div className="hs-os-stack" role="img" aria-label={`${BOXES[r.box].name}の じゅうばこ。ふたを して 3\u00a0だん かさねた`} style={{ "--lid": stackOf(r.box).lid, "--tier": stackOf(r.box).tier } as CSSProperties}>
                    <i className="is-lid" />
                    <i style={{ "--k": 2 } as CSSProperties} />
                    <i style={{ "--k": 1 } as CSSProperties} />
                    <i style={{ "--k": 0 } as CSSProperties} />
                  </div>
                ) : (
                  <Pixels rows={SPRITES.shiro} size={44} className="hs-os-shiro" />
                )}
                <p id="hs-os-res-t" className="hs-os-res-t px-title">
                  {r.box >= 0 ? (
                    <>
                      <span className="keep">{`${BOXES[r.box].name}、`}</span>
                      <span className="keep">かんせい！</span>
                    </>
                  ) : (
                    <>
                      {r.id === DAILY && <span className="keep">きょうの じゅうばこ、</span>}
                      <span className="keep">できあがり！</span>
                    </>
                  )}
                </p>
                {r.box >= 0 && <p className="hs-os-wish">{BOX_SAY[r.box]}</p>}
                <p className={`hs-os-stamp is-m${r.mark}`} role="img" aria-label={MARK[r.mark]}>
                  <span aria-hidden="true">{r.mark === 2 ? "はなまる" : "できた"}</span>
                </p>
                <dl>
                  {([["じかん", timeText(r.sec)], ["ヒント", nb(r.hints, "回")]] as const).map(([t, v]) => (
                    <div key={t}>
                      <dt>{t}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="hs-os-tags">
                  {r.first && <em>はじめての できあがり！</em>}
                  {r.best && <em>ベスト こうしん！</em>}
                  {r.coins > 0 && <span className="keep">{`コイン +${r.coins}`}</span>}
                </p>
                {r.mark < 2 && <p className="hs-os-aim">ヒントなしで つめると、はなまる！</p>}
                <div className="hs-os-res-b">
                  <button type="button" className="hm-btn hm-btn--main" aria-disabled={!g.armed || undefined} onClick={pick(() => g.armed && game.next())}>
                    つぎへ
                  </button>
                  <button type="button" className="hm-btn" aria-disabled={!g.armed || undefined} onClick={pick(() => g.armed && game.open(r.id, "again"))}>
                    もういちど
                  </button>
                </div>
              </div>
            ) : (
              <p className="hs-os-note">
                <span className="keep">ごちそうを はこへ ひっぱって、</span>
                <span className="keep">すきまなく つめよう。</span>
                <span className="keep">おすと まわるよ。</span>
                <span className="keep">はこの 外へ ひっぱると</span>
                <span className="keep">トレーに もどるよ。</span>
              </p>
            )}
            <SoundSwitch />
            <p className="hs-os-keys">
              <span className="keep">キーボードでも あそべます</span>
              <span className="keep">（Enter で だす・矢印で うごかす・</span>
              <span className="keep">R で まわす・F で うらがえす・</span>
              <span className="keep">Enter で おく）</span>
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {g.said}
        </p>
      </div>
    </section>
  );
}
