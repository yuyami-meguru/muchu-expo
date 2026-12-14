"use client";

/*
 * 白紙おりがみ（ひみつのホーム）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * 白い 紙（同じ白から）を おり線に そって おって、8 この かたちを つくる。しあげで 顔が つき、えらんだ 色に そまる（それぞれの 色へ）
 * - おる：てんせん（谷おり＝てまえへ）・てんせんと 点（山おり＝うしろへ）の 線、うごく ところ（ひかる）、矢じるし、ゆび。
 *   ひかる ところを 線の むこうへ ひっぱる（さわるだけでも・［おる］でも・Enter でも）。2 つ ある ときは どちらから でも（矢じるしの キーで えらぶ）。
 *   ［もどす］で 1 つ もどる。紙の 計算は secret-origami-fold.ts、かたちは secret-origami-data.ts（確かめは .work/agent-origami/check.mjs）
 * - しあげ：おり おわると 顔が つく。8 色から えらぶと（［おまかせで そめる］でも）紙が その 色に そまる（うらの 白は 白の まま）。しろが よろこぶ
 * - たな：つくった かたちが その 色で ならぶ。おすと その かたちを おれる（つくった ものは はねて なく）。できた かたちを さわっても うごく
 * - ごほうび：かたちが できて（その 回で はじめて 色を えらび）色が そまりきった 0.8 秒あとに track("origami")（ページを はなれる ときは すぐ）。
 *   そのとき 8 こ ぜんぶ つくった ことが あれば、いっしょに unlock("origami")。addCoins は 使わない（コインは track と unlock の 中で）
 * - 記録は その端末だけ（localStorage の muchu-origami。{ v: 1, made: { [かたちの id]: 色の 番号 0〜7 } }）。残せない ブラウザでも あそべる
 * - コマを 回すのは おる・もどす・よる・そめる あいだだけ。ほかの タブ・白紙の演出・遊ぶ所が 見えない ときは 手を はなす（うごきは すぐ おわらせる）
 * - 確かめる用（手元の 画面だけ）：window.__muchuOrigami（peek・fold・finish(色)・model(番号か id)・undo・bench(回, s)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { easeInOut, SCALE } from "./opening/util";
import { MODELS, nameOf, stepsOf, type Deco, type Model, type Move } from "./secret-origami-data";
import { ap, bboxOf, commit, frontUp, inside, mul, plan, sheet, sideOf, squash, worldOf, type Face, type Mat, type Plan, type Pt } from "./secret-origami-fold";
import { DressedShiro, DYE_NAMES, DYES } from "./secret-shiro";
import { audioReady, playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-origami.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const anyDye = () => Math.floor(Math.random() * 8);
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const [INK, BACK, PURPLE, RED] = ["#1f2547", "#eef2f8", "#4c3ec9", "#e2453c"];
/** ことばの とちゅうで 折らない（あいだは 空白。「、」の あとは つめる） */
const keepAll = (ts: readonly string[]) => ts.flatMap((t, i) => [i && !/[、。）]$/.test(ts[i - 1]) && !t.startsWith("（") ? " " : "", <span key={t} className="keep">{t}</span>]);
const keepSay = (t: string) => keepAll(t.split("、").map((x, i, a) => (i < a.length - 1 ? `${x}、` : x)).filter(Boolean));
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0.08) {
  if (getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * gap));
}
/** かたちの 声（[音の 高さ, 秒]） */
function tune(notes: readonly (readonly [number, number])[], delay = 0) {
  if (getSaved().sound) for (const [n, t] of notes) playNote({ n, kind: "pop", v: 0.34 }, undefined, undefined, delay + t);
}

/* ───── その端末だけの 記録（localStorage の muchu-origami） ───── */

const KEY = "muchu-origami";
type Rec = { v: 1; made: Readonly<Record<string, number>> };
const NO_REC: Rec = { v: 1, made: {} };
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { made?: unknown } | null;
    const src = (o && typeof o === "object" && o.made && typeof o.made === "object" ? o.made : {}) as Record<string, unknown>;
    const made: Record<string, number> = {};
    for (const m of MODELS) {
      const c = src[m.id];
      if (typeof c === "number" && Number.isInteger(c) && c >= 0 && c < 8) made[m.id] = c;
    }
    return { v: 1, made };
  } catch {
    return NO_REC;
  }
}
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const getRec = () => (recNow ??= readRec());
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せない ブラウザでも、この 画面の あいだは のこる */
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
const colorOf = (r: Rec, id: string) => (typeof r.made[id] === "number" ? r.made[id] : -1);
const madeN = (r: Rec) => MODELS.filter((m) => colorOf(r, m.id) >= 0).length;
/** はじめに 出す かたち（つくって いない うちの いちばん はじめ） */
const firstOpen = (r: Rec) => Math.max(0, MODELS.findIndex((m) => colorOf(r, m.id) < 0));

/* ───── ごほうび（0.8 秒あと。ページを はなれる ときは すぐ） ───── */

let owe = { track: 0, unlock: false };
let payT = 0;
function payOut() {
  window.clearTimeout(payT);
  const o = owe;
  owe = { track: 0, unlock: false };
  for (let i = 0; i < o.track; i++) track("origami");
  if (o.unlock) unlock("origami");
}
function later(o: { track?: number; unlock?: boolean }) {
  owe = { track: owe.track + (o.track ?? 0), unlock: owe.unlock || !!o.unlock };
  window.clearTimeout(payT);
  payT = window.setTimeout(payOut, 800);
}

/* ───── 絵の 下ごしらえ（見る はんい・SVG の 線・ヒント） ───── */

/** 見る はんい（左上 x・y と 1 辺） */
type View = readonly [number, number, number];
const fitView = (b: readonly number[], k: number): View => {
  const s = Math.max(b[2] - b[0], b[3] - b[1]) * k;
  return [(b[0] + b[2] - s) / 2, (b[1] + b[3] - s) / 2, s];
};
const decoPts = (d: Deco): Pt[] => (d.k === "eye" || d.k === "dot" ? [[d.at[0] - d.r, d.at[1] - d.r], [d.at[0] + d.r, d.at[1] + d.r]] : d.pts);
const nextIdOf = (p: readonly Face[]) => p.reduce((n, f) => Math.max(n, f.id), 0) + 1;
/** 紙の 色（そめる 面か、おもて・うらの 白） */
const fillOf = (m: Model, mat: Mat, c: number) => {
  const up = frontUp(mat) ? "front" : "back";
  return c >= 0 ? (up === m.dye ? DYES[c] : "#ffffff") : up === "front" ? "#ffffff" : BACK;
};
const viewCache = new Map<number, { fold: View; done: View; last: Face[]; far: number }>();
/** おって いる ときの はんい（はじめから でき上がりまで ぜんぶ 入る）と、でき上がりの はんい（顔まで 入る）。far は でき上がりの まん中から いちばん 遠い 紙の 点まで */
function viewsOf(i: number) {
  let v = viewCache.get(i);
  if (!v) {
    const m = MODELS[i];
    const all = [sheet(m.start)];
    for (const st of m.steps)
      for (const f of st.folds) {
        const pl = plan(all[all.length - 1], f, nextIdOf(all[all.length - 1]));
        if (pl) all.push(commit(pl));
      }
    const last = all[all.length - 1];
    const done = fitView(bboxOf([...last.map(worldOf), ...m.deco.map(decoPts)]), 1.36);
    const [cx, cy] = [done[0] + done[2] / 2, done[1] + done[2] / 2];
    const far = Math.max(...last.flatMap((f) => worldOf(f).map((p) => Math.hypot(p[0] - cx, p[1] - cy))));
    v = { fold: fitView(bboxOf(all.flatMap((p) => p.map(worldOf))), 1.24), done, last, far };
    viewCache.set(i, v);
  }
  return v;
}
const mixView = (a: View, b: View, t: number): View => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const n3 = (v: number) => String(Math.round(v * 1000) / 1000);
const pt = (p: Pt) => `${n3(p[0])} ${n3(p[1])}`;
/** SVG の viewBox（正方形） */
const boxOf = (v: View) => `${n3(v[0])} ${n3(v[1])} ${n3(v[2])} ${n3(v[2])}`;
/** むきを そろえる（かさなった 面を 1 つの path に しても 穴に ならない） */
const ccw = (ps: readonly Pt[]) => (ps.reduce((s, a, i) => s + a[0] * ps[(i + 1) % ps.length][1] - ps[(i + 1) % ps.length][0] * a[1], 0) < 0 ? [...ps].reverse() : ps);
const polyD = (ps: readonly Pt[]) => `M${ccw(ps).map(pt).join("L")}Z`;
const lineD = (ps: readonly Pt[]) => `M${ps.map(pt).join("L")}`;
const ovalD = (x: number, y: number, rx: number, ry: number) => `M${n3(x - rx)} ${n3(y)}a${n3(rx)} ${n3(ry)} 0 1 0 ${n3(2 * rx)} 0a${n3(rx)} ${n3(ry)} 0 1 0 ${n3(-2 * rx)} 0Z`;
type Ink = { d: string; fill?: string; stroke?: string; w?: number };
/** 顔などの 絵（back＝紙の うしろ）。おなじ 見た目は 1 つの path に まとめる。ow は ふちの 太さ */
function decoInks(m: Model, back: boolean, c: number, ow: number): Ink[] {
  const by = new Map<string, Ink>();
  const add = (key: string, d: string, o: Omit<Ink, "d">) => {
    const x = by.get(key);
    if (x) x.d += d;
    else by.set(key, { d, ...o });
  };
  for (const d of m.deco) {
    if ((d.k !== "eye" && !!d.back) !== back) continue;
    if (d.k === "eye") {
      add("eye", ovalD(d.at[0], d.at[1], d.r * 0.8, d.r), { fill: INK });
      add("hi", ovalD(d.at[0] + d.r * 0.25, d.at[1] - d.r * 0.35, d.r * 0.3, d.r * 0.3), { fill: "#ffffff" });
      continue;
    }
    const col = d.c === "dye" ? (c >= 0 ? DYES[c] : "#ffffff") : d.c;
    if (d.k === "dot") add(`d${col}`, ovalD(d.at[0], d.at[1], d.r, d.r), col === "#ffffff" ? { fill: col, stroke: INK, w: ow } : { fill: col });
    else if (d.k === "line") add(`l${col}${d.w}`, lineD(d.pts), { stroke: col, w: d.w });
    else add(`p${col}`, polyD(d.pts), { fill: col, stroke: INK, w: ow });
  }
  return [...by.values()];
}
const picCache = new Map<string, { vb: string; inks: Ink[] }>();
/** 小さな 絵（でき上がり。c が −1 なら 白い まま・顔なし） */
function picOf(i: number, c: number) {
  const key = `${i}:${c}`;
  let p = picCache.get(key);
  if (!p) {
    const m = MODELS[i];
    const { done: v, last } = viewsOf(i);
    const ow = v[2] * 0.02;
    const paper: Ink[] = [];
    for (const f of last) {
      const [fill, d] = [fillOf(m, f.m, c), polyD(worldOf(f))];
      const prev = paper[paper.length - 1];
      if (prev && prev.fill === fill) prev.d += d;
      else paper.push({ d, fill, stroke: INK, w: ow });
    }
    p = { vb: boxOf(v), inks: c < 0 ? paper : [...decoInks(m, true, c, ow), ...paper, ...decoInks(m, false, c, ow)] };
    picCache.set(key, p);
  }
  return p;
}
const Inks = ({ inks }: { inks: readonly Ink[] }) =>
  inks.map((k, j) => <path key={j} d={k.d} fill={k.fill ?? "none"} stroke={k.stroke} strokeWidth={k.w} strokeLinecap="round" strokeLinejoin="round" />);
function Pic({ i, c, size }: { i: number; c: number; size: number }) {
  const p = picOf(i, c);
  return (
    <svg viewBox={p.vb} width={size} height={size} aria-hidden="true">
      <Inks inks={p.inks} />
    </svg>
  );
}

/** いま おれる ところ（どの おり方か・計算した ようす・うごく 側の むき・線から いちばん 遠い きょり・うごく 側の 点） */
type Opt = { fi: number; pl: Plan; sg: number; reach: number; m: Pt };
type Hint = { fi: number; kind: "valley" | "mountain"; flap: string; seg: string; arrow: string; head: string; from: Pt; to: Pt };
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 点から 多角形の ふちまでの きょり */
function edgeDist(poly: readonly Pt[], q: Pt) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, dist(q, [a[0] + dx * t, a[1] + dy * t]));
  }
  return best;
}
/** ヒントの 絵（ひかる ところ・紙の 上の 線・矢じるし・ゆびの 行き来） */
function hintOf(o: Opt, paper: readonly Face[], s: number): Hint {
  const { line } = o.pl;
  const polys = o.pl.moving.map(worldOf);
  let [H, far] = [polys[0][0], -Infinity];
  for (const p of polys)
    for (const q of p) {
      const d = o.sg * sideOf(line, q);
      if (d > far + 1e-6 || (d > far - 1e-6 && dist(q, o.m) < dist(H, o.m))) [H, far] = [q, Math.max(d, far)];
    }
  const H2 = ap(squash(line, -1), H);
  const along = (q: Pt) => (q[0] - line.p[0]) * line.d[0] + (q[1] - line.p[1]) * line.d[1];
  let [t0, t1, cx, cy, n] = [Infinity, -Infinity, 0, 0, 0];
  for (const f of paper) {
    const w = worldOf(f);
    w.forEach((a, i) => {
      const b = w[(i + 1) % w.length];
      const [da, db] = [sideOf(line, a), sideOf(line, b)];
      const hit = Math.abs(da) < 1e-7 ? a : da * db < 0 ? ([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)] as Pt) : null;
      if (hit) [t0, t1] = [Math.min(t0, along(hit)), Math.max(t1, along(hit))];
      [cx, cy, n] = [cx + a[0], cy + a[1], n + 1];
    });
  }
  const at = (t: number): Pt => [line.p[0] + line.d[0] * t, line.p[1] + line.d[1] * t];
  // 矢じるしは 紙の まん中から 遠い ほうへ ふくらむ
  const mid: Pt = [(H[0] + H2[0]) / 2, (H[1] + H2[1]) / 2];
  const u = along(mid) - along([cx / n, cy / n]) >= 0 ? 1 : -1;
  const C: Pt = [mid[0] + line.d[0] * u * 0.36 * dist(H, H2), mid[1] + line.d[1] * u * 0.36 * dist(H, H2)];
  const L = dist(C, H2) || 1;
  const [ex, ey, hs] = [(H2[0] - C[0]) / L, (H2[1] - C[1]) / L, s * 0.04];
  const head = polyD([H2, [H2[0] - ex * hs - ey * hs * 0.62, H2[1] - ey * hs + ex * hs * 0.62], [H2[0] - ex * hs + ey * hs * 0.62, H2[1] - ey * hs - ex * hs * 0.62]]);
  const end: Pt = [H2[0] - ex * hs * 0.7, H2[1] - ey * hs * 0.7];
  return { fi: o.fi, kind: o.pl.kind, flap: polys.map(polyD).join(""), seg: lineD([at(t0 - s * 0.04), at(t1 + s * 0.04)]), arrow: `M${pt(H)}Q${pt(C)} ${pt(end)}`, head, from: H, to: H2 };
}

/* ───── 遊びの 中身（canvas に 紙を 描く） ───── */

type Phase = "fold" | "pick" | "done";
type Ui = { mi: number; phase: Phase; step: number; opts: number[]; act: number; hints: Hint[]; view: View; px: number; busy: boolean; zoom: boolean; back: boolean; color: number; cheer: number };
type Hooks = { ui(u: Ui): void; say(t: string, sr?: string): void };
type Run = { hist: { pl: Plan; si: number; fi: number; paper: Face[] }[]; color: number };
type Anim =
  | { k: "fold" | "back"; t0: number; dur: number; p: number; o: Opt; s0: number; si: number }
  | { k: "undo"; t0: number; dur: number; p: number; pl: Plan }
  | { k: "zoom"; t0: number; dur: number; p: number; v0: View; v1: View }
  | { k: "dye"; t0: number; dur: number; p: number; from: number; first: boolean; fresh: boolean };
type Drag = { o: Opt; d0: number; D: number; s: number; at: Pt; moved: boolean; si: number };
const PRAISE = ["おれた！", "いいね！", "ぴったり！", "じょうず！"];

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const ms = (n: number) => (calm() ? Math.min(140, n) : n);
  let ctx: CanvasRenderingContext2D | null = null;
  let [gone, raf, mi, act, cheer, praise, cssW, dpr] = [false, 0, firstOpen(getRec()), 0, 0, 0, 0, 1];
  let view: View = [-0.8, -0.8, 1.6];
  const runs = new Map<number, Run>();
  let anim: Anim | null = null;
  let drag: Drag | null = null;
  let memo: { key: string; si: number; opts: Opt[] } | null = null;
  const M = () => MODELS[mi];
  const run = () => {
    let r = runs.get(mi);
    if (!r) runs.set(mi, (r = { hist: [], color: -1 }));
    return r;
  };
  const paperNow = () => {
    const h = run().hist;
    return h.length ? h[h.length - 1].paper : sheet(M().start);
  };
  /** いまの だんどりと、のこって いる おり方 */
  function now() {
    const r = run();
    const key = `${mi}:${r.hist.length}`;
    if (memo && memo.key === key) return memo;
    const done = new Set(r.hist.map((h) => `${h.si}:${h.fi}`));
    const paper = paperNow();
    const id = nextIdOf(paper);
    let [si, opts] = [M().steps.length, [] as Opt[]];
    for (const [i, st] of M().steps.entries()) {
      const left = st.folds.flatMap((f, fi) => (done.has(`${i}:${fi}`) ? [] : [{ f, fi }]));
      if (!left.length) continue;
      si = i;
      opts = left.flatMap(({ f, fi }) => {
        const pl = plan(paper, f, id);
        if (!pl) return [];
        const sg = sideOf(pl.line, f.m) < 0 ? -1 : 1;
        return [{ fi, pl, sg, m: f.m, reach: Math.max(...pl.moving.flatMap((x) => worldOf(x).map((q) => sg * sideOf(pl.line, q)))) }];
      });
      break;
    }
    memo = { key, si, opts };
    if (act >= opts.length) act = 0;
    return memo;
  }
  const phase = (): Phase => (now().opts.length ? "fold" : run().color < 0 ? "pick" : "done");
  const homeView = () => (phase() === "fold" ? viewsOf(mi).fold : viewsOf(mi).done);
  const say = (t: string, sr?: string) => hooks.say(t, sr);
  function sync() {
    const { si, opts } = now();
    const ph = phase();
    hooks.ui({
      mi, phase: ph, step: si, opts: opts.map((o) => o.fi), act, view, px: view[2] / (cssW || 320), busy: !!anim, zoom: anim?.k === "zoom", back: run().hist.length > 0, color: run().color, cheer,
      hints: !ctx || anim || drag || ph !== "fold" ? [] : opts.map((o) => hintOf(o, paperNow(), view[2])),
    });
  }

  /* ── 描く ── */

  function draw() {
    if (!ctx || gone) return;
    const c = ctx;
    const k = cv.width / view[2];
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(k, 0, 0, k, -view[0] * k, -view[1] * k);
    [c.lineJoin, c.lineWidth, c.strokeStyle] = ["round", (1.7 * dpr) / k, INK];
    const a = anim;
    let [pl, s] = [null as Plan | null, 1];
    if (drag) [pl, s] = [drag.o.pl, drag.s];
    else if (a && (a.k === "fold" || a.k === "back")) [pl, s] = [a.o.pl, a.s0 + ((a.k === "fold" ? -1 : 1) - a.s0) * easeInOut(a.p)];
    else if (a && a.k === "undo") [pl, s] = [a.pl, -1 + 2 * easeInOut(a.p)];
    const T = pl ? squash(pl.line, s) : null;
    const lift = pl ? 1 - Math.abs(s) : 0;
    // かさなり：ひらいて いる あいだは もとの じゅん、線を こえたら 谷は いちばん 上・山は いちばん 下（うごく 面は 逆じゅん）
    let items = paperNow().map((f) => ({ f, mv: false }));
    if (pl && s >= 0) items = pl.seq;
    else if (pl) {
      const mv = [...pl.moving].reverse().map((f) => ({ f, mv: true }));
      const st = pl.still.map((f) => ({ f, mv: false }));
      items = pl.kind === "mountain" ? [...mv, ...st] : [...st, ...mv];
    }
    const m = M();
    const col = run().color;
    const dye = a && a.k === "dye" ? a : null;
    // そめる：まん中から 色が ひろがる（さいごに 紙の いちばん 遠い 点まで とどく）
    const [ox, oy, R] = [view[0] + view[2] / 2, view[1] + view[2] / 2, dye ? easeInOut(dye.p) * viewsOf(mi).far * 1.04 : 0];
    for (const { f, mv } of items) {
      const mat = mv && T ? mul(T, f.m) : f.m;
      const pts = f.poly.map((p) => ap(mat, p));
      const trace = () => {
        c.beginPath();
        pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        c.closePath();
      };
      trace();
      const up = mv && lift > 0.02 && pl?.kind === "valley";
      [c.shadowColor, c.shadowBlur, c.shadowOffsetY] = up ? [`rgba(31,37,71,${(0.34 * lift).toFixed(3)})`, 16 * lift * dpr, 5 * lift * dpr] : ["rgba(31,37,71,0.16)", 3 * dpr, dpr];
      c.fillStyle = fillOf(m, mat, dye ? dye.from : col);
      c.fill();
      c.shadowColor = "transparent";
      if (dye) {
        c.save();
        c.beginPath();
        c.arc(ox, oy, R, 0, Math.PI * 2);
        c.clip();
        trace();
        c.fillStyle = fillOf(m, mat, col);
        c.fill();
        c.restore();
        trace();
      }
      if (mv && lift > 0.02) {
        c.fillStyle = `rgba(31,37,71,${(0.22 * lift).toFixed(3)})`;
        c.fill();
      }
      c.stroke();
    }
    // 山おり：うしろへ まわった ところを てんせんで すかして 見せる
    if (pl && T && pl.kind === "mountain" && s < 0.97) {
      c.save();
      c.setLineDash([(5 * dpr) / k, (4 * dpr) / k]);
      c.strokeStyle = "rgba(31,37,71,0.5)";
      for (const f of pl.moving) {
        c.beginPath();
        f.poly.forEach((p, i) => {
          const q = ap(mul(T, f.m), p);
          if (i) c.lineTo(q[0], q[1]);
          else c.moveTo(q[0], q[1]);
        });
        c.closePath();
        c.stroke();
      }
      c.restore();
    }
  }
  function fit() {
    const r = cv.getBoundingClientRect();
    if (!ctx || r.width < 20) return;
    [dpr, cssW] = [Math.min(2, window.devicePixelRatio || 1), r.width];
    cv.width = cv.height = Math.round(r.width * dpr);
    draw();
    sync();
  }

  /* ── 時間（うごいて いる あいだだけ） ── */

  function kick() {
    if (raf || gone || !ctx || !anim) return;
    raf = window.requestAnimationFrame(loop);
  }
  function loop(t: number) {
    raf = 0;
    const a = anim;
    if (!a || gone) return;
    a.p = Math.min(1, Math.max(0, (t - a.t0) / a.dur));
    if (a.k === "zoom") view = mixView(a.v0, a.v1, easeInOut(a.p));
    if (a.p >= 1) end();
    draw();
    if (anim) raf = window.requestAnimationFrame(loop);
  }
  /** うごきが おわった とき */
  function end() {
    const a = anim;
    if (!a) return;
    anim = null;
    if (a.k === "zoom") view = a.v1;
    else if (a.k === "fold") {
      const r = run();
      r.hist.push({ pl: a.o.pl, si: a.si, fi: a.o.fi, paper: commit(a.o.pl) });
      memo = null;
      ring("pluck", 0.32, [SCALE[(r.hist.length - 1) % 8]]);
      const { si, opts } = now();
      if (!opts.length) {
        anim = { k: "zoom", t0: clock(), dur: ms(650), p: 0, v0: view, v1: viewsOf(mi).done };
        ring("box", 0.3, [12, 16, 19], 0.09);
        say("できた！ いろを えらんでね", `おりおわりました。${nameOf(M())}の できあがり。すきな いろを えらんでね`);
      } else if (si !== a.si) say(PRAISE[praise++ % PRAISE.length], `おれた！ つぎは ${si + 1}\u00a0/\u00a0${stepsOf(M())}：${M().steps[si].say}`);
      else say("もう かたほうも！", "おれた！ もう かたほうも おろう");
    } else if (a.k === "dye") {
      cheer++;
      ring("bell", 0.3, [0, 4, 7, 12], 0.09);
      tune(M().play.notes, 0.45);
      const all = MODELS.every((x) => colorOf(getRec(), x.id) >= 0);
      if (a.first) later({ track: 1, unlock: all });
      // 「ぜんぶ」は、この かたちで 8 こ そろった ときだけ
      say(a.fresh && all ? "ぜんぶ できた！" : M().done, `${DYE_NAMES[run().color]}の ${nameOf(M())}が できました${a.fresh && all ? "。8\u00a0こ ぜんぶ できました" : ""}`);
    }
    sync();
  }
  /** うごきを すぐ おわらせる（つづきの うごきも） */
  function finish() {
    for (let i = 0; anim && i < 4; i++) {
      anim.p = 1;
      end();
    }
    window.cancelAnimationFrame(raf);
    raf = 0;
    draw();
  }
  function start(a: Anim) {
    anim = a;
    kick();
    sync();
  }
  const fold = (o: Opt, s0: number, si: number) => (ring("swish", 0.24, [0]), start({ k: "fold", t0: clock(), dur: ms(170 + 210 * (s0 + 1)), p: 0, o, s0, si }));
  const back = (o: Opt, s0: number, si: number) => start({ k: "back", t0: clock(), dur: ms(120 + 90 * (1 - s0)), p: 0, o, s0, si });

  /* ── ゆびで おる ── */

  const toWorld = (fx: number, fy: number): Pt => [view[0] + fx * view[2], view[1] + fy * view[2]];
  /** さわった ところに、おれる ところが あれば つかむ（ちかくでも よい） */
  function down(fx: number, fy: number) {
    if (!ctx || anim || drag || phase() !== "fold") return false;
    const P = toWorld(fx, fy);
    const { si, opts } = now();
    let [best, score] = [-1, view[2] * 0.11];
    opts.forEach((o, i) => {
      if (o.sg * sideOf(o.pl.line, P) < -view[2] * 0.02) return;
      const polys = o.pl.moving.map(worldOf);
      const d = (polys.some((p) => inside(p, P)) ? 0 : Math.min(...polys.map((p) => edgeDist(p, P)))) - (i === act ? 1e-4 : 0);
      if (d < score) [best, score] = [i, d];
    });
    if (best < 0) return false;
    act = best;
    const o = opts[best];
    const d0 = Math.max(0, o.sg * sideOf(o.pl.line, P));
    drag = { o, d0, D: Math.max(d0, o.reach * 0.5, view[2] * 0.04), s: 1, at: P, moved: false, si };
    sync();
    return true;
  }
  function move(fx: number, fy: number) {
    if (!drag) return;
    const P = toWorld(fx, fy);
    if (!drag.moved && dist(P, drag.at) > view[2] * 0.015) drag.moved = true;
    drag.s = Math.max(-1, Math.min(1, 1 - (drag.d0 - drag.o.sg * sideOf(drag.o.pl.line, P)) / drag.D));
    draw();
  }
  function up(cancel: boolean) {
    const d = drag;
    if (!d) return;
    drag = null;
    if (!cancel && (!d.moved || d.s < 0.2)) fold(d.o, d.s, d.si);
    else {
      back(d.o, d.s, d.si);
      if (!cancel) say("せんの むこうまで ひっぱってね");
    }
  }
  /** 手を はなした ことに（hard：うごきも すぐ おわらせる） */
  function release(hard = false) {
    if (drag) up(true);
    if (hard || document.hidden) finish();
    sync();
  }

  /* ── ボタン ── */

  function foldNow() {
    if (!ctx || anim || drag) return;
    const { si, opts } = now();
    const o = opts[act];
    if (o) fold(o, 1, si);
  }
  function undo() {
    if (!ctx || anim || drag) return;
    const r = run();
    const h = r.hist.pop();
    if (!h || r.color >= 0) return void (h && r.hist.push(h));
    memo = null;
    view = viewsOf(mi).fold;
    act = Math.max(0, now().opts.findIndex((o) => o.fi === h.fi));
    ring("swish", 0.16, [0]);
    start({ k: "undo", t0: clock(), dur: ms(420), p: 0, pl: h.pl });
  }
  function dye(c: number) {
    if (anim || drag) finish();
    if (!ctx || phase() === "fold" || !(c >= 0 && c < 8)) return;
    const r = run();
    const from = r.color;
    ring("bell", 0.26, [SCALE[c]]);
    if (from === c) return;
    r.color = c;
    const fresh = colorOf(getRec(), M().id) < 0;
    saveRec({ v: 1, made: { ...getRec().made, [M().id]: c } });
    start({ k: "dye", t0: clock(), dur: ms(760), p: 0, from, first: from < 0, fresh });
  }
  function choose(dir: number) {
    const { opts } = now();
    if (opts.length < 2 || anim || drag) return;
    const xs = opts.map((o) => o.m[0]);
    act = dir === 0 ? (act + 1) % opts.length : xs.indexOf(dir < 0 ? Math.min(...xs) : Math.max(...xs));
    ring("chip", 0.12, [SCALE[act ? 4 : 2]]);
    sync();
  }
  function model(i: number) {
    if (!(i >= 0 && i < MODELS.length)) return;
    finish();
    drag = null;
    [mi, memo, act] = [i, null, 0];
    view = homeView();
    draw();
    sync();
    say(phase() === "fold" ? `${nameOf(M())}を おろう！` : M().done, `${nameOf(M())}。${phase() === "fold" ? M().steps[now().si].say : ""}`);
  }
  function again() {
    finish();
    runs.set(mi, { hist: [], color: -1 });
    [memo, act] = [null, 0];
    view = viewsOf(mi).fold;
    draw();
    sync();
    say("もう いちど！", `${nameOf(M())}を もう いちど。${M().steps[0].say}`);
  }
  /** つぎの かたち（つくって いない ものから） */
  function nextModel() {
    const r = getRec();
    for (let j = 1; j <= MODELS.length; j++) if (colorOf(r, MODELS[(mi + j) % MODELS.length].id) < 0) return model((mi + j) % MODELS.length);
    model((mi + 1) % MODELS.length);
  }
  function near() {
    if (ctx || gone) return;
    ctx = cv.getContext("2d");
    if (!ctx) return;
    view = homeView();
    ro?.observe(cv);
    fit();
  }

  const onVis = () => document.hidden && release(true);
  const onBlur = () => release();
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);

  /** すぐ おる（確かめる用） */
  function quick() {
    finish();
    const { si, opts } = now();
    const o = opts[act];
    if (!o) return false;
    anim = { k: "fold", t0: 0, dur: 1, p: 1, o, s0: 1, si };
    finish();
    return true;
  }
  return {
    near, down, move, up, release, foldNow, undo, dye, choose, model, again, nextModel,
    destroy() {
      gone = true;
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
    },
    dev: DEV
      ? {
          peek: () => ({ model: M().id, mi, phase: phase(), step: now().si, opts: now().opts.map((o) => o.fi), act, folds: run().hist.length, faces: paperNow().length, color: run().color, view, anim: anim?.k ?? null, drag: !!drag, raf: raf > 0, rec: getRec(), owe: { ...owe } }),
          fold: quick,
          /** のこりを ぜんぶ おって、色 c に そめる */
          finish(c = 0) {
            while (quick());
            dye(c);
            finish();
            return phase();
          },
          model: (x: number | string) => model(typeof x === "number" ? x : MODELS.findIndex((m) => m.id === x)),
          undo,
          /** 描く 時間（ms。s を 渡すと おって いる とちゅうの 絵） */
          bench(n: number, s?: number) {
            const o = now().opts[act];
            if (s !== undefined && o) drag = { o, d0: 0, D: 1, s, at: [0, 0], moved: true, si: now().si };
            const t0 = clock();
            for (let i = 0; i < n; i++) draw();
            const t = (clock() - t0) / n;
            drag = null;
            draw();
            return t;
          },
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面 ───── */

/** たなや できた かたちを さわった ときの うごき */
const MOVES: Record<Move, string[]> = {
  wag: ["rotate(0deg)", "rotate(-10deg)", "rotate(9deg)", "rotate(-7deg)", "rotate(5deg)", "rotate(0deg)"],
  sway: ["rotate(0deg)", "rotate(7deg)", "rotate(-6deg)", "rotate(4deg)", "rotate(0deg)"],
  tilt: ["rotate(0deg)", "rotate(-13deg) translateY(-3%)", "rotate(-13deg) translateY(-3%)", "rotate(4deg)", "rotate(0deg)"],
  wobble: ["scale(1, 1)", "scale(1.14, 0.86)", "scale(0.9, 1.1)", "scale(1.05, 0.96)", "scale(1, 1)"],
  rock: ["rotate(0deg) translateY(0)", "rotate(-8deg) translateY(-3%)", "rotate(7deg) translateY(2%)", "rotate(-4deg) translateY(-1%)", "rotate(0deg) translateY(0)"],
  waddle: ["translateX(0) rotate(0deg)", "translateX(-7%) rotate(-9deg)", "translateX(0) rotate(0deg)", "translateX(7%) rotate(9deg)", "translateX(0) rotate(0deg)"],
  beat: ["scale(1)", "scale(1.18)", "scale(1)", "scale(1.12)", "scale(1)"],
  jump: ["translateY(0) scale(1, 1)", "translateY(0) scale(1.1, 0.9)", "translateY(-18%) scale(0.94, 1.06)", "translateY(0) scale(1.08, 0.92)", "translateY(0) scale(1, 1)"],
};
function bounce(el: Element | null, mv: Move) {
  if (el && typeof el.animate === "function" && !calm()) el.animate(MOVES[mv].map((transform) => ({ transform })), { duration: 900, easing: "ease-in-out" });
}
/** ゆび（ひとさしゆびの 先が 左から 5/12） */
const HAND = [
  "....kk......", "...kwwk.....", "...kwwk.....", "...kwwkkk...", "...kwwkwwkk.", ".kkkwwkwwkwk",
  "kwwkwwwwwwwk", "kwwwwwwwwwwk", ".kwwwwwwwwwk", "..kwwwwwwwk.", "...kwwwwwk..", "...kkkkkkk..",
];
/** できた ときの 紙ふぶき（8 色） */
const CONF = Array.from({ length: 12 }, (_, i) => {
  const [a, r] = [(i / 12) * Math.PI * 2 + 0.3, 30 + (i % 3) * 8];
  return { "--dx": `${(Math.cos(a) * r).toFixed(1)}cqw`, "--dy": `${(Math.sin(a) * r - 10).toFixed(1)}cqw`, "--r": `${(i * 67) % 360}deg`, "--c": DYES[i % 8], "--t": `${(i % 4) * 0.05}s` } as CSSProperties;
});
const SIDE: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 };

export function SecretOrigami() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui | null>(null);
  const [bubble, setBubble] = useState("");
  const [sr, setSr] = useState("");
  const [still, setStill] = useState(false);
  const [ready, setReady] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const ptrRef = useRef<number | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: setUi,
      say: (t, s) => {
        setBubble((b) => (b === t ? `${t} ` : t));
        if (s) setSr((x) => (x === s ? `${s} ` : s));
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.release(true)));
    const go = () => (g.near(), setReady(true));
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(go, { timeout: 400 }) : window.setTimeout(go, 60));
    const see = (fn: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => fn(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => (setStill(!e.isIntersecting), !e.isIntersecting && g.release(true)), { threshold: 0 })];
    const t = typeof IntersectionObserver === "undefined" ? window.setTimeout(go, 0) : 0;
    window.addEventListener("pagehide", payOut);
    const w = window as unknown as Record<string, unknown>;
    if (DEV) w.__muchuOrigami = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      window.clearTimeout(t);
      window.removeEventListener("pagehide", payOut);
      if (DEV) delete w.__muchuOrigami;
      g.destroy();
      gameRef.current = null;
      payOut();
    };
  }, []);
  useEffect(() => {
    if (!bubble) return;
    const t = window.setTimeout(() => setBubble(""), 1900);
    return () => window.clearTimeout(t);
  }, [bubble]);

  const g = () => gameRef.current;
  const mi = ui?.mi ?? firstOpen(rec);
  const m = MODELS[mi];
  const phase: Phase = ui?.phase ?? "fold";
  const total = stepsOf(m);
  const step = phase === "fold" ? (ui?.step ?? 0) + 1 : total;
  const color = ui?.color ?? -1;
  const made = madeN(rec);
  const v = ui?.view ?? [0, 0, 1];
  const vb = boxOf(v);
  const pc = (x: number, i: 0 | 1) => (((x - v[i]) / v[2]) * 100).toFixed(2);
  const act = ui?.hints[ui.act];
  const two = (ui?.opts.length ?? 0) > 1;
  const sideName = (i: number) => {
    const x = m.steps[ui?.step ?? 0]?.folds[ui?.opts[i] ?? 0]?.m[0] ?? 0;
    return x < -0.02 ? "ひだり" : x > 0.02 ? "みぎ" : "";
  };

  const toFrac = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
  };
  const react = () => (bounce(artRef.current, m.play.move), tune(m.play.notes));
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || phase !== "fold") return;
    // 2 本目の 指は つかわない。前の 指の はなしが とどかなかった ときは（あたらしい 1 本目）、前の ほうを はなす
    if (ptrRef.current !== null) {
      if (!e.isPrimary) return;
      ptrRef.current = null;
      g()?.release();
    }
    primeAudio();
    if (!g()?.down(...toFrac(e))) return;
    ptrRef.current = e.pointerId;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、遊ぶ所の 上なら うごく */
    }
  };
  /** おり おわった あとは、ふつうの おす（スクロールでは うごかない） */
  const onTap = () => {
    primeAudio();
    if (phase === "pick") setBubble("したの いろを えらんでね");
    else if (!ui?.busy) react();
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => void (e.pointerId === ptrRef.current && g()?.move(...toFrac(e)));
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== ptrRef.current) return;
    ptrRef.current = null;
    if (!audioReady()) primeAudio();
    if (e.type === "pointerup") g()?.move(...toFrac(e));
    g()?.up(e.type !== "pointerup");
  };
  const onMain = () => {
    primeAudio();
    if (phase === "fold") g()?.foldNow();
    else if (phase === "pick") g()?.dye(anyDye());
    else g()?.nextModel();
  };
  const onMainKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!(e.key in SIDE) || phase !== "fold" || !two) return;
    e.preventDefault();
    primeAudio();
    g()?.choose(SIDE[e.key]);
  };
  const onTile = (i: number, el: HTMLElement) => {
    primeAudio();
    const x = MODELS[i];
    if (colorOf(rec, x.id) >= 0) {
      bounce(el.querySelector("svg"), x.play.move);
      tune(x.play.notes);
    } else ring("chip", 0.14, [SCALE[i]]);
    if (i !== mi) g()?.model(i);
  };

  const cvLabel =
    phase === "fold" ? `${nameOf(m)}を おって いる 白い 紙（${step}\u00a0/\u00a0${total}）` : phase === "pick" ? `おりおわった 白い ${nameOf(m)}` : `${DYE_NAMES[color]}に そまった ${nameOf(m)}（さわると うごく）`;
  const mainT = { fold: "おる", pick: "おまかせで そめる", done: "つぎの かたち" }[phase];

  return (
    <section className="hm-sec hs-og" aria-labelledby="hs-og-h">
      <div className="hm-wrap">
        <h2 id="hs-og-h" className="hm-h2 px-title">
          白紙<wbr />おりがみ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"白い 紙を おって おって、"}</span>
          <span className="keep">{"なにが できるかな？"}</span>
        </p>

        <div className="hs-og-game">
          <div className="hs-og-box" data-phase={phase}>
            <div className="hs-og-hud">
              <p className="hs-og-name">
                <span className="hs-og-mini">{ready && <Pic i={mi} c={colorOf(rec, m.id)} size={36} />}</span>
                <b>{nameOf(m)}</b>
              </p>
              <p className="hs-og-steps">
                <b>
                  <span className="sr-only">だんどり </span>
                  {step}
                  <small>{`\u00a0/\u00a0${total}`}</small>
                </b>
                <span aria-hidden="true">
                  {Array.from({ length: total }, (_, i) => (
                    <i key={i} className={i < step - 1 || phase === "done" ? "is-on" : i === step - 1 ? "is-now" : undefined} />
                  ))}
                </span>
              </p>
            </div>
            <div
              ref={stageRef} className={still ? "hs-og-stage is-still" : "hs-og-stage"} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              onLostPointerCapture={onUp} onClick={phase === "fold" ? undefined : onTap} onContextMenu={(e) => e.preventDefault()}
            >
              <div ref={artRef} className="hs-og-art">
                {ui && phase !== "fold" && !ui.zoom && (
                  <svg className="hs-og-deco" viewBox={vb} aria-hidden="true">
                    <Inks inks={decoInks(m, true, color, ui.px * 1.7)} />
                  </svg>
                )}
                <canvas ref={cvRef} width={1} height={1} role="img" aria-label={cvLabel} />
                {ui && phase !== "fold" && !ui.zoom && (
                  <svg className="hs-og-deco" viewBox={vb} aria-hidden="true">
                    <Inks inks={decoInks(m, false, color, ui.px * 1.7)} />
                  </svg>
                )}
              </div>
              {ui && ui.hints.length > 0 && (
                <svg className="hs-og-hints" viewBox={vb} aria-hidden="true">
                  {ui.hints.map((h, j) => {
                    const [c, w] = [h.kind === "valley" ? PURPLE : RED, ui.px];
                    return (
                      <g key={h.fi} className={j === ui.act ? "is-on" : undefined} fill="none" strokeLinecap="round">
                        <path className="hs-og-flap" d={h.flap} fill={c} />
                        <path d={h.seg} stroke="#ffffff" strokeWidth={w * 5.5} opacity={0.75} />
                        <path d={h.seg} stroke={c} strokeWidth={w * 2.8} strokeLinecap="butt" strokeDasharray={h.kind === "valley" ? `${w * 9} ${w * 6}` : `${w * 13} ${w * 5} ${w * 3} ${w * 5}`} />
                        <path d={h.arrow} stroke="#ffffff" strokeWidth={w * 6.5} />
                        <path d={h.arrow} stroke={c} strokeWidth={w * 3.2} />
                        <path d={h.head} fill={c} stroke="#ffffff" strokeWidth={w * 1.6} strokeLinejoin="round" />
                      </g>
                    );
                  })}
                </svg>
              )}
              {act && (
                <span
                  key={`${ui?.mi}:${ui?.step}:${act.fi}`} className="hs-og-hand" aria-hidden="true"
                  style={{ "--x0": pc(act.from[0], 0), "--y0": pc(act.from[1], 1), "--x1": pc(act.to[0], 0), "--y1": pc(act.to[1], 1) } as CSSProperties}
                >
                  <Pixels rows={HAND} size={30} />
                </span>
              )}
              {ready && (
                <span key={`s${ui?.cheer ?? 0}`} className={`hs-og-shiro is-${phase}`} aria-hidden="true">
                  <DressedShiro size={44} />
                </span>
              )}
              {bubble && (
                <p className="hs-og-bub" aria-hidden="true">
                  {bubble}
                </p>
              )}
              {phase === "done" && (ui?.cheer ?? 0) > 0 && (
                <span key={`c${ui?.cheer}`} className="hs-og-pop" aria-hidden="true">
                  {CONF.map((s, i) => <i key={i} style={s} />)}
                </span>
              )}
            </div>

            <div className="hs-og-panel">
              {phase === "fold" ? (
                <p className="hs-og-say">{keepSay(m.steps[ui?.step ?? 0]?.say ?? "")}</p>
              ) : (
                <>
                  <p className="hs-og-ask">{phase === "pick" ? keepAll(["しあげ：", "すきな いろを えらんでね"]) : keepAll([`${DYE_NAMES[color]}の ${nameOf(m)}が できた！`, "（さわってみて）"])}</p>
                  <div className="hs-og-dyes" role="group" aria-label="そめる いろ">
                    {DYES.map((c, i) => (
                      <button key={c} type="button" className="hs-og-dye" aria-pressed={color === i} aria-label={DYE_NAMES[i]} title={DYE_NAMES[i]} style={{ "--c": c } as CSSProperties} onClick={() => (primeAudio(), g()?.dye(i))} />
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="hs-og-btns">
              <button
                type="button" className="hs-og-sub" aria-disabled={(phase !== "done" && !ui?.back) || ui?.busy || undefined}
                onClick={() => (primeAudio(), phase === "done" ? g()?.again() : g()?.undo())}
              >
                {phase === "done" ? "もういちど" : "もどす"}
              </button>
              <button
                type="button" className="hs-og-go" aria-disabled={!ui || (phase === "fold" && ui.busy) || undefined} aria-label={phase === "fold" && two ? `おる（${sideName(ui?.act ?? 0)}）` : undefined}
                aria-describedby={phase === "fold" && two ? "hs-og-two" : undefined} onClick={onMain} onKeyDown={onMainKey}
              >
                {mainT}
                {phase === "fold" && two && <small aria-hidden="true">{sideName(ui?.act ?? 0)}</small>}
              </button>
            </div>
          </div>

          <div className="hs-og-side">
            <div className="hs-og-shelf">
              <p className="hs-og-shelf-h">
                <b>たな</b>
                <span>{made ? `できた かたち ${made}\u00a0/\u00a0${MODELS.length}` : "できた かたち：未取組"}</span>
              </p>
              <ul className="hs-og-tiles">
                {MODELS.map((x, i) => {
                  const c = colorOf(rec, x.id);
                  return (
                    <li key={x.id}>
                      <button
                        type="button" className={c >= 0 ? "hs-og-tile is-made" : "hs-og-tile"} aria-current={i === mi ? "true" : undefined}
                        aria-label={`${nameOf(x)}（${c >= 0 ? `${DYE_NAMES[c]}で できた` : "未取組"}）`} onClick={(e) => onTile(i, e.currentTarget)}
                      >
                        {ready && <Pic i={i} c={c} size={46} />}
                        <span>{x.name.split("|").flatMap((t, j) => (j ? [<wbr key={j} />, t] : [t]))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <p className="hs-og-motto">{keepAll(["同じ白から、", "それぞれの色へ"])}</p>
            <SoundSwitch />
            <p className="hs-og-keys">{keepAll(["キーボードでも あそべます", "（Tab で ［おる］へ、", "Enter で おる。", "← → で どちらを おるか えらぶ）"])}</p>
            <p id="hs-og-two" className="sr-only">
              {"おれる ところが 2\u00a0つ あります。矢じるしの キーで どちらを おるか えらべます。"}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {sr}
        </p>
      </div>
    </section>
  );
}
