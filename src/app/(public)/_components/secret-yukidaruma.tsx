"use client";

/*
 * しろの ゆきだるま（ひみつのホーム）。v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * 白い 紙ふぶきの ゆきの のはら（同じ白から）で、ゆきだまを ころがして 大きくし、つんで、かざって、しろと しゃしん。絵と うごきは secret-yukidaruma-art.ts
 * - ころがす：のはらを おした ほうへ ゆきだまが ころがる（矢じるしの キーでも）。白い 所を とおると 大きくなり、とおった あとは 地面が 出る。
 *   木・はし・ほかの たまに ぶつかると とまる。しろが うしろから おす。からだ → あたま（→ もう 1 こ）。大きさは「しろの ○ ばい」（直径 ÷ しろの せ）
 * - つむ：まって いる たまを おす（ひっぱって のせても・Enter でも）と、しろが「よいしょ」。下より 小さくないと ぐらぐら して ころがりおちる（［いれかえる］）
 * - かざる：め 2・はな 2・くち・ぼうし 2・バンダナ・マフラー・うで・てぶくろ・ボタン。おすと つく・ゆびで うごかす（遠くへ ひっぱると とれる）・いろ・とる
 * - できた！：しろが となりに 来て しゃしん。画像で 保存（スマホは 共有の 画面 → だめなら 大きく 見せて 長押し、パソコンは ファイル yukidaruma.png）
 * - ゆきだるまは のこる。1 日ごとに すこし 小さく なる（6 わりまで。きえない）。［ゆきを たす］で もとどおり
 * - ごほうび：［できた！］（2 だん いじょう つんで かざり 1 つ いじょう）の 0.8 秒あと（それより 早く ページを はなれたら その とき）に、
 *   この ページで 1 回だけ track("yukidaruma")。しろの 3 ばいより 高ければ unlock("yukidaruma")。しゃしんを 保存すると 夢中コイン +1（1 日 2 まいまで）
 * - 記録は その端末だけ（localStorage の muchu-yukidaruma。{ v: 1, man: { r: [はんけい（しろの せ＝1・下から）], items: [{ k, c, x, y }] } | null,
 *   savedDay（つくった 日）, careDay（ゆきを たした 日）, best（いちばん 高い ばい）, made（つくった 数）, coinDay, coinN }）。残せない ブラウザでも あそべる
 * - コマを 回すのは ころがす・うごきの あいだだけ。ほかの タブ・白紙の演出・遊ぶ所が 見えない ときは 手を はなした ことに。ふる ゆきは CSS（へらす 設定では ふらない）
 * - 確かめる用（手元の 画面だけ）：window.__muchuYukidaruma（peek・roll(x, y, 秒)・grow(ばい)・next・more・lift(i)・swap・place(k)・finish・png・days(日)・bench(回)・fresh）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, Sprite, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import {
  centers, clamp, COLOR_NAMES, colorOf, drawField, drawScene, H, heightOf, itemIcon, itemOf, itemSpots, layout, makeKit, newField, photoBlob, PHOTO_TEXT,
  rollStep, RMAX, snowLeft, spawn, times, V, type Field, type Fonts, type ItemId, type Kit, type Lay, type Placed, type Scene, type Walker,
} from "./secret-yukidaruma-art";
import "../secret-yukidaruma.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const seedOf = () => 1 + Math.floor(Math.random() * 2 ** 30);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const [FILE, COIN_DAY, DT] = ["yukidaruma.png", 2, 1 / 60];
/** ことばの とちゅうで 折らない（あいだは 空白。「、」の あとと「（」の まえは つめる） */
const keepAll = (ts: readonly string[]) => ts.flatMap((t, i) => [i && !/[、。）]$/.test(ts[i - 1]) && !t.startsWith("（") ? " " : "", <span key={t} className="keep">{t}</span>]);
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0.08) {
  if (getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * gap));
}

/* ───── その端末だけの 記録（localStorage の muchu-yukidaruma） ───── */

const KEY = "muchu-yukidaruma";
type Man = { r: number[]; items: Placed[] };
type Rec = { v: 1; man: Man | null; savedDay: string; careDay: string; best: number; made: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, man: null, savedDay: "", careDay: "", best: 0, made: 0, coinDay: "", coinN: 0 };
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const num = (n: unknown, lo: number, hi: number) => (typeof n === "number" && Number.isFinite(n) ? clamp(n, lo, hi) : lo);
function cleanMan(m: unknown): Man | null {
  const o = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
  const r = Array.isArray(o.r) ? o.r.filter((x): x is number => typeof x === "number" && x >= 0.1 && x <= 1.5) : [];
  if (r.length < 2 || r.length > 3) return null;
  const items: Placed[] = [];
  for (const q of Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : []) {
    const def = q && typeof q.k === "string" ? itemOf(q.k) : undefined;
    if (!def || items.some((p) => itemOf(p.k)?.slot === def.slot)) continue;
    const c = def.c === undefined ? 0 : Number.isInteger(q.c) && Number(q.c) >= 0 && Number(q.c) <= (def.c === 8 ? 8 : 7) ? Number(q.c) : def.c;
    items.push({ k: def.k, c, x: num(q.x, -1.2, 1.2), y: num(q.y, -1.2, 1.2) });
  }
  return { r, items };
}
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const man = cleanMan(o.man);
    const day = isDay(o.coinDay) ? o.coinDay : "";
    return {
      v: 1, man, savedDay: man && isDay(o.savedDay) ? o.savedDay : "", careDay: man && isDay(o.careDay) ? o.careDay : "", best: num(o.best, 0, 20),
      made: Math.round(num(o.made, 0, 1e6)), coinDay: day, coinN: day ? Math.round(num(o.coinN, 0, COIN_DAY)) : 0,
    };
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
const dayNo = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
/** その 日から 何日 */
const ago = (d: string) => (isDay(d) ? Math.max(0, Math.round(dayNo(todayKey()) - dayNo(d))) : 0);
/** とけぐあい（ゆきを たした 日から 1 日ごとに 5％。6 わりまで） */
const meltOf = (r: Rec) => Math.max(0.6, 1 - 0.05 * ago(r.careDay));
/** できた 絵の ならび（うでか てぶくろが あれば、その ぶん あける） */
const doneLay = (sc: Scene) => layout(sc.r, sc.stack, [], true, sc.items.some((p) => p.k === "eda" || p.k === "tebukuro"));

/* ───── ごほうび（0.8 秒あと。ページを はなれる ときは すぐ） ───── */

let tracked = false;
let owe = { track: false, unlock: false, coins: 0 };
let payT = 0;
function payOut() {
  window.clearTimeout(payT);
  const o = owe;
  owe = { track: false, unlock: false, coins: 0 };
  if (o.track) track("yukidaruma");
  if (o.unlock) unlock("yukidaruma");
  if (o.coins) addCoins(o.coins);
}
function later(o: Partial<typeof owe>) {
  owe = { track: owe.track || !!o.track, unlock: owe.unlock || !!o.unlock, coins: owe.coins + (o.coins ?? 0) };
  window.clearTimeout(payT);
  payT = window.setTimeout(payOut, 800);
}

/* ───── 遊びの 中身（canvas に 描く） ───── */

type Phase = "roll" | "stack" | "dress" | "done";
type Mark = { key: string; n: number; label: string; box: number[] };
type Ui = { phase: Phase; sizes: number[]; cur: number; ok: boolean; tall: number; fail: boolean; busy: boolean; items: Placed[]; sel: number; marks: Mark[]; melt: number; snap: number; fresh: boolean };
type Hooks = { ui(u: Ui): void; say(t: string, sr?: boolean): void; hud(t: string): void };
type Anim = { k: "lift" | "wob" | "off" | "back" | "walk" | "grow"; i: number; t0: number; x0: number; y0: number; m0: number };
type Drag = { k: "ball" | "item"; i: number; px: number; py: number; ox: number; oy: number; bx: number; by: number; R: number; moved: boolean; nx: number; ny: number };
const DUR = { lift: 560, wob: 900, off: 640, back: 260, walk: 950, grow: 1100 };
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const manScene = (m: Man, melt: number): Scene => ({ r: m.r.map((x) => x * H), stack: m.r.map((_, i) => i), wait: [], items: m.items.map((p) => ({ ...p })), melt, fly: null, shiro: { dx: 0, hop: 0, show: true } });
const NO_SCENE: Scene = { r: [], stack: [], wait: [], items: [], melt: 1, fly: null, shiro: { dx: 0, hop: 0, show: true } };
const BALL_NAMES = ["からだ", "あたま", "もう 1\u00a0こ"];

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const dur = (k: keyof typeof DUR) => (mqCalm.matches ? 140 : DUR[k]);
  let art: { c: CanvasRenderingContext2D; g: CanvasRenderingContext2D; kit: Kit } | null = null;
  const fonts: Fonts = { dot: "monospace", maru: "sans-serif" };
  let [gone, raf, last, acc, snap, fresh, made, fail, sel, grewTo, tick, emptyT, hudT, syncT, bumpT, sayT, dressT] = [false, 0, 0, 0, 0, true, false, false, -1, 0, 0, 0, 0, 0, 0, -1e9, 0];
  const rec0 = getRec();
  let phase: Phase = rec0.man ? "done" : "roll";
  let f: Field = newField(seedOf());
  let sc: Scene = rec0.man ? manScene(rec0.man, meltOf(rec0)) : NO_SCENE;
  let lay: Lay | null = rec0.man ? doneLay(sc) : null;
  const sh: Walker = { x: f.balls[0].x + 15, y: f.balls[0].y + 8, flip: true, bob: 0 };
  let walked = 0;
  let target: [number, number] | null = null;
  const keys = new Set<string>();
  let anim: Anim | null = null;
  let drag: Drag | null = null;
  const say = (t: string, sr = false) => hooks.say(t, sr);

  /* ── 画面に 出す 中身 ── */

  const pc = (v: number) => Math.round((v / V) * 1000) / 10;
  function marks(): Mark[] {
    if (!lay || anim) return [];
    const L = lay;
    if (phase === "stack")
      return sc.wait.map((i) => {
        const [R, x] = [sc.r[i] * L.u, L.ox + L.slot[i] * L.u];
        return { key: `b${i}`, n: i, label: `${BALL_NAMES[i]}の たま（しろの ${times(2 * sc.r[i])}\u00a0ばい）を のせる`, box: [pc(x - R), pc(L.gy - 2 * R), pc(2 * R), pc(2 * R)] };
      });
    if (phase !== "dress") return [];
    return itemSpots(sc, L).flatMap((s) => {
      if (!s) return [];
      const [x0, y0, x1, y1] = [Math.min(...s.rects.map((r) => r[0])), Math.min(...s.rects.map((r) => r[1])), Math.max(...s.rects.map((r) => r[2])), Math.max(...s.rects.map((r) => r[3]))];
      return [{ key: s.p.k, n: s.n, label: `つけた かざり：${itemOf(s.p.k)?.name}`, box: [pc(x0), pc(y0), pc(x1 - x0), pc(y1 - y0)] }];
    });
  }
  const tallNow = () => (sc.stack.length ? heightOf(sc.stack.map((i) => sc.r[i] * sc.melt)) / H : 0);
  function sync() {
    syncT = clock();
    const r = phase === "roll" ? f.balls.map((b) => b.r) : sc.r;
    hooks.ui({
      phase, sizes: r.map((x) => (2 * x) / H), cur: phase === "roll" ? f.cur : -1, ok: phase === "roll" && f.balls[f.cur].r >= 5, tall: tallNow(), fail, busy: !!anim,
      items: sc.items.map((p) => ({ ...p })), sel, marks: marks(), melt: sc.melt, snap, fresh,
    });
    hooks.hud(phase === "roll" ? times(2 * f.balls[f.cur].r) : tallNow().toFixed(1));
  }

  /* ── 描く ── */

  function draw() {
    if (!art || gone) return;
    const { c, g, kit } = art;
    if (phase === "roll") drawField(g, f, kit, sh, mqDark.matches);
    else if (lay) drawScene(g, kit, sc, lay, mqDark.matches);
    c.imageSmoothingEnabled = false;
    c.drawImage(g.canvas, 0, 0, V, V, 0, 0, cv.width, cv.height);
  }
  const show = () => (draw(), sync());
  function fit() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 20) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    draw();
  }

  /* ── 時間 ── */

  const moving = () => {
    const b = f.balls[f.cur];
    const [gx, gy] = shGoal();
    return !!target || keys.size > 0 || Math.hypot(b.vx, b.vy) > 0.6 || Math.hypot(sh.x - gx, sh.y - gy) > 1.5;
  };
  const busy = () => (phase === "roll" ? moving() : !!anim);
  function kick() {
    if (raf || !art || gone || document.hidden || !busy()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (phase === "roll") {
      for (acc += dt; acc >= DT; acc -= DT) rollOnce(now);
      walk(dt);
      if (now - hudT > 100) [hudT] = [now, hooks.hud(times(2 * f.balls[f.cur].r))];
      if (now - syncT > 300) sync();
    } else if (anim) animate(now);
    draw();
    if (busy()) raf = window.requestAnimationFrame(loop);
    else sync();
  }
  /** ころがす 1 こま（ゆびの ほう・キーの むきへ） */
  function rollOnce(now: number) {
    const b = f.balls[f.cur];
    let [ux, uy] = [0, 0];
    if (target) {
      const [dx, dy] = [target[0] - b.x, target[1] - b.y];
      const d = Math.hypot(dx, dy);
      if (d > 0.8) [ux, uy] = [(dx / d) * Math.min(1, d / 8), (dy / d) * Math.min(1, d / 8)];
    } else for (const k of keys) [ux, uy] = [ux + (ARROWS[k]?.[0] ?? 0), uy + (ARROWS[k]?.[1] ?? 0)];
    const m = Math.hypot(ux, uy);
    if (m > 1) [ux, uy] = [ux / m, uy / m];
    const { got, bump } = rollStep(f, ux, uy, DT);
    if (got) fresh = false;
    const speed = Math.hypot(b.vx, b.vy);
    if (bump && now - bumpT > 1600) {
      bumpT = now;
      ring("chip", 0.18, [-5]);
      say("とまった！");
    }
    emptyT = got || speed < 6 ? 0 : emptyT + DT;
    if (emptyT > 1.4 && now - sayT > 5000) [sayT] = [now, say("しろい ところを ころがそう", true)];
    if (got && (tick -= DT) <= 0) [tick] = [0.2 - Math.min(0.1, speed / 500), ring("pop", 0.07, [Math.round(-2 - b.r / 4)])];
    const step = Math.floor((4 * b.r) / H);
    if (step > grewTo) {
      grewTo = step;
      if (step >= 2) {
        ring("bell", 0.3, [SCALE[Math.min(7, step - 2)]]);
        say(b.r >= RMAX - 0.01 ? "もう いっぱい！" : `しろの ${times(2 * b.r)}\u00a0ばい！`, step % 2 === 0);
      }
    }
  }
  /** しろ（ゆきだまの うしろから おす） */
  function shGoal(): [number, number] {
    const b = f.balls[f.cur];
    const v = Math.hypot(b.vx, b.vy);
    const [ux, uy] = v > 3 ? [b.vx / v, b.vy / v] : [sh.x < b.x ? 1 : -1, 0];
    return [clamp(b.x - ux * (b.r + 7), 9, V - 9), clamp(b.y - uy * (b.r + 6) + 7, 18, V - 1)];
  }
  function walk(dt: number) {
    const [gx, gy] = shGoal();
    const d = Math.hypot(gx - sh.x, gy - sh.y);
    const s = Math.min(d, (52 + d * 3) * dt);
    if (d > 0.5) {
      [sh.x, sh.y] = [sh.x + ((gx - sh.x) / d) * s, sh.y + ((gy - sh.y) / d) * s];
      if (Math.abs(gx - sh.x) > 1) sh.flip = gx < sh.x;
      walked += s;
    }
    sh.bob = d > 1 && !mqCalm.matches ? Math.floor(walked / 4) % 2 : 0;
    if (d <= 1) sh.flip = f.balls[f.cur].x < sh.x;
  }
  /** たまの 場所（絵の マス）：まつ 所・つむ 所 */
  const slotAt = (i: number, L: Lay): [number, number] => [L.ox + L.slot[i] * L.u, L.gy - sc.r[i] * L.u];
  function topAt(i: number, L: Lay): [number, number] {
    const t = centers(sc, L).at(-1);
    const R = sc.r[i] * sc.melt * L.u;
    return t ? [L.ox, t.y - 0.92 * (t.R + R)] : [L.ox, L.gy - R];
  }
  function animate(now: number) {
    const a = anim;
    if (!a || !lay) return;
    const p = Math.min(1, (now - a.t0) / dur(a.k));
    const e = p * p * (3 - 2 * p);
    if (a.k === "lift") {
      const [tx, ty] = topAt(a.i, lay);
      sc.fly = { i: a.i, x: a.x0 + (tx - a.x0) * e, y: a.y0 + (ty - a.y0) * e - Math.sin(Math.PI * p) * 20, a: p * 5 };
      sc.shiro.hop = p < 0.5 && !mqCalm.matches ? Math.sin(p * 2 * Math.PI) * 5 : 0;
      if (p >= 1) landed(a.i);
    } else if (a.k === "wob") {
      const [tx, ty] = topAt(a.i, lay);
      const w = mqCalm.matches ? 0 : Math.sin(p * 21) * (1 + p * 3);
      sc.fly = { i: a.i, x: tx + w, y: ty + Math.abs(w) * 0.3, a: w * 0.3 };
      if (p >= 1) {
        anim = { ...a, k: "off", t0: now, x0: tx, y0: ty };
        ring("pluck", 0.24, [4, 0, -5], 0.1);
        say("ころん…");
      }
    } else if (a.k === "off" || a.k === "back") {
      const [sx, sy] = slotAt(a.i, lay);
      sc.fly = { i: a.i, x: a.x0 + (sx - a.x0) * p, y: a.y0 + (sy - a.y0) * (a.k === "off" ? p * p : p), a: -p * 7 };
      if (p >= 1) {
        [sc.fly, anim] = [null, null];
        if (a.k === "off") [fail] = [true, say("あたまは、したの たまより 小さく しよう", true)];
        sync();
      }
    } else if (a.k === "walk") {
      sc.shiro.dx = (1 - e) * 46;
      sc.shiro.hop = p < 1 && !mqCalm.matches ? Math.floor(p * 12) % 2 : 0;
      if (p >= 1) {
        anim = null;
        snap++;
        ring("chip", 0.3, [12, 19], 0.05);
        say("はい、ちーず！", true);
        sync();
      }
    } else if (a.k === "grow") {
      sc.melt = a.m0 + (1 - a.m0) * e;
      if (p >= 1) {
        anim = null;
        sync();
      }
    }
  }
  function landed(i: number) {
    const top = sc.stack[sc.stack.length - 1];
    anim = null;
    if (sc.r[i] >= sc.r[top] * 0.97) {
      anim = { k: "wob", i, t0: clock(), x0: 0, y0: 0, m0: 0 };
      ring("pluck", 0.2, [7, 6, 7, 6], 0.12);
      say("ぐらぐら…");
      return;
    }
    sc.stack.push(i);
    sc.wait = sc.wait.filter((j) => j !== i);
    [sc.fly, sc.shiro.hop, fail] = [null, 0, false];
    ring("pop", 0.4, [SCALE[Math.min(7, sc.stack.length + 2)], SCALE[Math.min(7, sc.stack.length + 4)]], 0.07);
    say(sc.wait.length ? "のった！" : "できた！ かざりを つけよう", true);
    if (!sc.wait.length) dressT = window.setTimeout(toDress, mqCalm.matches ? 200 : 900);
    sync();
  }

  /* ── すすめる ── */

  function next() {
    if (phase !== "roll") return;
    if (f.balls[f.cur].r < 5) return say("もうすこし ころがして 大きく しよう", true);
    if (f.balls.length === 1) return more();
    target = null;
    keys.clear();
    sc = { ...NO_SCENE, r: f.balls.map((b) => b.r), stack: [0], wait: f.balls.slice(1).map((_, k) => k + 1), items: [], shiro: { dx: 0, hop: 0, show: true } };
    lay = layout(sc.r, sc.stack, sc.wait, false);
    [phase, made, fail] = ["stack", true, false];
    ring("box", 0.35, [0, 7], 0.1);
    say("たまを おすと、しろが のせるよ", true);
    show();
  }
  function more() {
    if (phase !== "roll" || f.balls.length >= 3) return;
    if (f.balls[f.cur].r < 5) return say("もうすこし ころがして 大きく しよう", true);
    [target, grewTo] = [null, 0];
    keys.clear();
    spawn(f);
    ring("box", 0.3, [7, 12], 0.08);
    say(f.balls.length === 2 ? "つぎは あたま！" : "もう 1\u00a0こ！", true);
    kick();
    show();
  }
  function lift(i: number) {
    if (phase !== "stack" || !lay || (anim && anim.k !== "back") || !sc.wait.includes(i)) return;
    const [x0, y0] = sc.fly?.i === i ? [sc.fly.x, sc.fly.y] : slotAt(i, lay);
    anim = { k: "lift", i, t0: clock(), x0, y0, m0: 0 };
    ring("swish", 0.36, [0]);
    say("よいしょ！");
    kick();
    sync();
  }
  function swap() {
    if (phase !== "stack" || anim) return;
    const all = [...sc.stack, ...sc.wait].sort((a, b) => sc.r[b] - sc.r[a]);
    [sc.stack, sc.wait, fail] = [[all[0]], all.slice(1), false];
    lay = layout(sc.r, sc.stack, sc.wait, false);
    ring("chip", 0.24, [0, 4, 7], 0.06);
    say("大きい たまを したに したよ", true);
    show();
  }
  function toDress() {
    if (phase !== "stack" || sc.wait.length) return;
    [phase, sel] = ["dress", -1];
    lay = layout(sc.r, sc.stack, [], true);
    show();
  }
  function place(k: ItemId) {
    const def = itemOf(k);
    if (phase !== "dress" || !def) return;
    const at = sc.items.findIndex((p) => itemOf(p.k)?.slot === def.slot);
    const keepC = at >= 0 && sc.items[at].k === k ? sc.items[at].c : def.c ?? 0;
    if (at >= 0) sc.items.splice(at, 1);
    sc.items.push({ k, c: keepC, x: 0, y: 0 });
    sel = sc.items.length - 1;
    ring("pop", 0.36, [def.c !== undefined && keepC < 8 ? SCALE[keepC] : 12]);
    say(k === "bandana" ? "しろと おそろい！" : ["にあう！", "いいね！", "かわいい！"][sc.items.length % 3]);
    show();
  }
  function recolor(n: number) {
    const p = sc.items[n];
    const def = p && itemOf(p.k);
    if (!def || def.c === undefined) return;
    p.c = def.c === 8 ? (p.c === 8 ? 0 : p.c === 7 ? 8 : p.c + 1) : (p.c + 1) % 8;
    ring("pop", 0.3, [p.c < 8 ? SCALE[p.c] : 12]);
    say(`${COLOR_NAMES[p.c]}に した`, true);
    show();
  }
  function remove(n: number, t = "とったよ") {
    if (!sc.items[n]) return;
    sc.items.splice(n, 1);
    sel = -1;
    ring("swish", 0.3, [7]);
    say(t, true);
    show();
  }
  function nudge(n: number, dx: number, dy: number) {
    const p = sc.items[n];
    if (!p) return;
    [p.x, p.y, sel] = [clamp(p.x + dx, -1.2, 1.2), clamp(p.y + dy, -1.2, 1.2), n];
    show();
  }
  function finish() {
    if (phase !== "dress" || sc.stack.length < 2) return;
    if (!sc.items.length) return say("なにか 1\u00a0つ かざってね", true);
    const rec = getRec();
    const day = todayKey();
    const tall = tallNow();
    const man: Man = { r: sc.stack.map((i) => Math.round((sc.r[i] / H) * 1000) / 1000), items: sc.items.map((p) => ({ ...p, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 })) };
    saveRec({ ...rec, man, savedDay: made || !rec.savedDay ? day : rec.savedDay, careDay: made || !rec.careDay ? day : rec.careDay, best: Math.max(rec.best, Math.round(tall * 100) / 100), made: rec.made + (made ? 1 : 0) });
    sc = manScene(man, made ? 1 : sc.melt);
    lay = doneLay(sc);
    [phase, sel, made] = ["done", -1, false];
    sc.shiro.dx = 46;
    anim = { k: "walk", i: 0, t0: clock(), x0: 0, y0: 0, m0: 0 };
    ring("bell", 0.32, [0, 4, 7, 12]);
    hooks.say(`できた！ しろの ${tall.toFixed(1)}\u00a0ばいの ゆきだるま。${tall > 3 ? "とっても 大きい！" : ""}［しゃしんを ほぞん］で 画像に できます。`, true);
    if (!tracked) [tracked] = [true, later({ track: true })];
    if (tall > 3) later({ unlock: true });
    kick();
    sync();
  }
  function addSnow() {
    if (phase !== "done" || sc.melt >= 1 || anim) return;
    anim = { k: "grow", i: 0, t0: clock(), x0: 0, y0: 0, m0: sc.melt };
    saveRec({ ...getRec(), careDay: todayKey() });
    ring("pluck", 0.3, [0, 4, 7, 12, 16], 0.07);
    say("ゆきを たしたよ！ もとどおり", true);
    kick();
  }
  function restart() {
    window.clearTimeout(dressT);
    f = newField(seedOf());
    [phase, fresh, made, fail, sel, grewTo, anim, drag, target, sc, lay] = ["roll", true, false, false, -1, 0, null, null, null, NO_SCENE, null];
    keys.clear();
    Object.assign(sh, { x: f.balls[0].x + 15, y: f.balls[0].y + 8, flip: true, bob: 0 });
    show();
    say("ゆびで おした ほうへ ころがるよ", true);
  }
  function edit() {
    if (phase !== "done" || anim) return;
    [phase, sel] = ["dress", -1];
    lay = layout(sc.r, sc.stack, [], true);
    show();
  }
  function unselect() {
    sel = -1;
    sync();
  }
  /** ゆびを はなした ことに（ほかの タブ・演出・見えない） */
  function release() {
    [target, drag] = [null, null];
    keys.clear();
    if (sc.fly && !anim && lay) anim = { k: "back", i: sc.fly.i, t0: clock(), x0: sc.fly.x, y0: sc.fly.y, m0: 0 };
    sc.drag = undefined;
    kick();
  }

  /* ── ゆび・キー（x, y は 絵の マス） ── */

  function down(x: number, y: number) {
    if (gone || !art) return false;
    if (phase === "roll") {
      target = [x, y];
      fresh = false;
      kick();
      sync();
      return true;
    }
    if (!lay || (anim && anim.k !== "back")) return false;
    const L = lay;
    if (phase === "stack") {
      const i = sc.wait.find((j) => Math.hypot(x - slotAt(j, L)[0], y - slotAt(j, L)[1]) < sc.r[j] * L.u + 4);
      if (i === undefined) return false;
      anim = null;
      const [bx, by] = slotAt(i, L);
      drag = { k: "ball", i, px: x, py: y, ox: 0, oy: 0, bx, by, R: sc.r[i] * L.u, moved: false, nx: 0, ny: 0 };
      sc.fly = { i, x: bx, y: by, a: 0 };
      draw();
      return true;
    }
    if (phase !== "dress") return false;
    // さわった かざり（小さい ものを さきに）
    const hit = itemSpots(sc, L)
      .flatMap((s) => (s ? s.rects.filter((r) => x > r[0] - 2 && x < r[2] + 2 && y > r[1] - 2 && y < r[3] + 2).map((r) => ({ s, a: (r[2] - r[0]) * (r[3] - r[1]) })) : []))
      .sort((a, b) => a.a - b.a)[0]?.s;
    if (!hit) {
      if (sel >= 0) unselect();
      return false;
    }
    sel = hit.n;
    drag = { k: "item", i: hit.n, px: x, py: y, ox: hit.p.x, oy: hit.p.y, bx: hit.x - hit.p.x * hit.R, by: hit.y - hit.p.y * hit.R, R: hit.R, moved: false, nx: hit.p.x, ny: hit.p.y };
    sync();
    return true;
  }
  function move(x: number, y: number) {
    if (phase === "roll") return void (target && (target = [x, y]));
    const d = drag;
    if (!d || !lay) return;
    if (Math.hypot(x - d.px, y - d.py) > 3) d.moved = true;
    if (d.k === "ball") sc.fly = { i: d.i, x: clamp(d.bx + x - d.px, 2, V - 2), y: clamp(d.by + y - d.py, 2, lay.gy - d.R), a: (x - d.px) / Math.max(4, d.R) };
    else {
      const [nx, ny] = [d.ox + (x - d.px) / d.R, d.oy + (y - d.py) / d.R];
      const off = Math.hypot(nx, ny) > 1.9;
      [d.nx, d.ny] = [clamp(nx, -1.2, 1.2), clamp(ny, -1.2, 1.2)];
      const def = itemOf(sc.items[d.i]?.k ?? "");
      const [ax, ay] = def ? def.at : [0, 0];
      sc.drag = { i: d.i, x: d.bx + (ax + (off ? nx : d.nx)) * d.R, y: d.by + (ay + (off ? ny : d.ny)) * d.R, off };
    }
    draw();
  }
  function up(x: number, y: number, cancel: boolean) {
    if (phase === "roll") return void ((target = null), kick());
    const d = drag;
    drag = null;
    if (!d || !lay) return;
    if (d.k === "ball") {
      const [tx, ty] = topAt(d.i, lay);
      const near = Math.abs(x - tx) < d.R + 14 && y < ty + d.R + 10;
      if (!cancel && (!d.moved || near)) return lift(d.i);
      anim = sc.fly ? { k: "back", i: d.i, t0: clock(), x0: sc.fly.x, y0: sc.fly.y, m0: 0 } : null;
      return kick();
    }
    const p = sc.items[d.i];
    if (sc.drag?.off && !cancel) remove(d.i, "ぽい！ とったよ");
    else if (p && d.moved && !cancel) [p.x, p.y] = [d.nx, d.ny];
    sc.drag = undefined;
    show();
  }
  function key(k: string, isDown: boolean, repeat: boolean) {
    if (phase === "roll" && ARROWS[k]) {
      if (isDown) keys.add(k);
      else keys.delete(k);
      if (isDown && fresh) {
        fresh = false;
        sync();
      }
      kick();
      return true;
    }
    if (!isDown || repeat) return false;
    if (k === "Enter" && phase === "roll") return next(), true;
    if (k === "Enter" && phase === "stack" && sc.wait.length) return lift(sc.wait[0]), true;
    if (k === "Escape" && sel >= 0) return unselect(), true;
    return false;
  }
  function near() {
    if (art || gone) return;
    const c = cv.getContext("2d");
    const g = Object.assign(document.createElement("canvas"), { width: V, height: V }).getContext("2d");
    if (!c || !g) return;
    art = { c, g, kit: makeKit(SPRITES.shiro) };
    ro?.observe(cv);
    fit();
    sync();
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? release() : kick());
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", release);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);

  return {
    near, down, move, up, key, next, more, lift, swap, place, recolor, remove, nudge, finish, addSnow, restart, edit, release, fonts,
    select(n: number) {
      sel = sel === n ? -1 : n;
      sync();
    },
    kit: () => art?.kit ?? null,
    /** しゃしんの 中身（しろが となりに いる 絵） */
    photo: () => (lay && phase === "done" ? { sc: { ...sc, fly: null, drag: undefined, shiro: { dx: 0, hop: 0, show: true } }, lay, tall: tallNow() } : null),
    destroy() {
      gone = true;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(dressT);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", release);
    },
    dev: DEV
      ? {
          peek: () => ({ phase, cur: f.cur, balls: f.balls.map((b) => ({ x: b.x, y: b.y, r: b.r, d: (2 * b.r) / H })), left: snowLeft(f), sc: { r: sc.r, stack: sc.stack, wait: sc.wait, items: sc.items, melt: sc.melt }, tall: tallNow(), anim: anim?.k ?? null, raf: raf > 0, sel, fail, rec: getRec(), owe: { ...owe }, tracked }),
          /** (x, y) へ 秒 だけ ころがす（すぐ） */
          roll(x: number, y: number, sec: number) {
            target = [x, y];
            for (let t = 0; t < sec && phase === "roll"; t += DT) rollOnce(clock());
            [target] = [null, show()];
            return (2 * f.balls[f.cur].r) / H;
          },
          /** いまの たまを しろの d ばいに */
          grow(d: number) {
            const b = f.balls[f.cur];
            b.r = clamp((d * H) / 2, 1, RMAX);
            [b.vol] = [(4 / 3) * Math.PI * b.r ** 3, show()];
          },
          /** ゆきを たした 日を n 日 まえに */
          days(n: number) {
            saveRec({ ...getRec(), careDay: new Date((dayNo(todayKey()) - n) * 864e5).toISOString().slice(0, 10) });
            sc.melt = meltOf(getRec());
            show();
          },
          bench: (n: number, t0 = clock()) => (Array.from({ length: n }, draw), (clock() - t0) / n),
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 画面 ───── */

const STEPS: readonly [Phase, string][] = [["roll", "ころがす"], ["stack", "つむ"], ["dress", "かざる"], ["done", "しゃしん"]];
const TABS: readonly [string, ItemId[]][] = [["かお", ["sumi", "botan", "ninjin", "mikan", "kuchi"]], ["あたま", ["baketsu", "nitto", "bandana"]], ["からだ", ["mafura", "eda", "tebukuro", "ishi"]]];
/** ふる ゆき（CSS。左からの 場所・おくれ・はやさ・大きさ） */
const FLAKES = Array.from({ length: 12 }, (_, i) => ({ "--x": `${(i * 37 + 5) % 96}%`, "--d": `${-((i * 1.9) % 9).toFixed(1)}s`, "--t": `${7 + ((i * 2.3) % 5)}s`, "--s": `${4 + (i % 3)}px` }) as CSSProperties);
const ROLL_ICON = ["....kkk.....", "..kkwwwkk...", ".kwwwwwllk..", ".kwwwwwwlk..", "kwwwwwwwllk.", "kwwwwwwwllk.", ".kwwwwwllk..", "..kkllllk...", "....kkkk....", "............", "sss.sss.sss."];
const icons = new Map<string, string>();
const iconOf = (kit: Kit, k: ItemId, c: number) => {
  const key = `${k}:${c}`;
  if (!icons.has(key)) icons.set(key, itemIcon(kit, k, c));
  return icons.get(key) ?? "";
};

export function SecretYukidaruma() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui | null>(null);
  const [bubble, setBubble] = useState("");
  const [sr, setSr] = useState("");
  const [tab, setTab] = useState(0);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [kit, setKit] = useState<Kit | null>(null);
  const [still, setStill] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const leadRef = useRef<HTMLParagraphElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  const ptrRef = useRef<number | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      ui: setUi,
      say: (t, s) => (setBubble((b) => (b === t ? `${t} ` : t)), s && setSr((x) => (x === t ? `${t} ` : t))),
      hud: (t) => void (sizeRef.current && (sizeRef.current.textContent = t)),
    });
    gameRef.current = g;
    const fam = (el: Element | null, fb: string) => (el && getComputedStyle(el).fontFamily) || fb;
    Object.assign(g.fonts, { dot: fam(headRef.current, "monospace"), maru: fam(leadRef.current, "sans-serif") });
    const off = on((e) => void (e.type === "play" && g.release()));
    const ready = () => (g.near(), setKit(g.kit()));
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(ready, { timeout: 400 }) : window.setTimeout(ready, 60));
    const see = (fn: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => fn(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => (setStill(!e.isIntersecting), !e.isIntersecting && g.release()), { threshold: 0 })];
    const t = typeof IntersectionObserver === "undefined" ? window.setTimeout(ready, 0) : 0;
    window.addEventListener("pagehide", payOut);
    const w = window as unknown as Record<string, unknown>;
    if (DEV) w.__muchuYukidaruma = { ...g.dev, next: g.next, more: g.more, lift: g.lift, swap: g.swap, place: g.place, finish: g.finish, fresh: g.restart, png: () => photoURL(g) };
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      window.clearTimeout(t);
      window.removeEventListener("pagehide", payOut);
      if (DEV) delete w.__muchuYukidaruma;
      g.destroy();
      gameRef.current = null;
      payOut();
    };
  }, []);
  useEffect(() => {
    if (!bubble) return;
    const t = window.setTimeout(() => setBubble(""), 2600);
    return () => window.clearTimeout(t);
  }, [bubble]);
  useEffect(() => {
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), 2600);
    return () => window.clearTimeout(t);
  }, [sure]);
  useEffect(() => {
    if (!shown) return;
    return () => URL.revokeObjectURL(shown);
  }, [shown]);

  const phase: Phase = ui?.phase ?? (rec.man ? "done" : "roll");
  const g = () => gameRef.current;
  const sel = ui && ui.sel >= 0 ? ui.items[ui.sel] : undefined;
  const selDef = sel && itemOf(sel.k);
  const today = rec.coinDay === todayKey() ? rec.coinN : 0;
  const tall = ui?.tall ?? (rec.man ? heightOf(rec.man.r.map((r) => r * meltOf(rec))) : 0);
  const toBuf = (e: ReactPointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * V, ((e.clientY - r.top) / r.height) * V] as const;
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || ptrRef.current !== null) return;
    primeAudio();
    if (!g()?.down(...toBuf(e))) return;
    ptrRef.current = e.pointerId;
    e.preventDefault();
    if (e.pointerType === "mouse") e.currentTarget.focus({ preventScroll: true });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、遊ぶ所の 上なら うごく */
    }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => void (e.pointerId === ptrRef.current && g()?.move(...toBuf(e)));
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== ptrRef.current) return;
    ptrRef.current = null;
    if (!audioReady()) primeAudio();
    g()?.up(...toBuf(e), e.type !== "pointerup");
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest("button")) return;
    if (e.type === "keydown") primeAudio();
    if (g()?.key(e.key, e.type === "keydown", e.repeat)) e.preventDefault();
  };
  const onMarkKey = (e: ReactKeyboardEvent<HTMLButtonElement>, n: number) => {
    const a = ARROWS[e.key];
    const step = e.shiftKey ? 0.2 : 0.06;
    if (phase !== "dress") return;
    if (a) g()?.nudge(n, a[0] * step, a[1] * step);
    else if (e.key === "c" || e.key === "C") g()?.recolor(n);
    else if (e.key === "Delete" || e.key === "Backspace") void (g()?.remove(n), stageRef.current?.focus({ preventScroll: true }));
    else return;
    e.preventDefault();
  };
  const restart = () => {
    if (phase === "roll" && (ui?.fresh ?? true)) return;
    if (!sure) return setSure(true);
    setSure(false);
    g()?.restart();
  };

  /* ── しゃしん ── */

  const saved = (msg: string) => {
    const r = getRec();
    const day = todayKey();
    const n = r.coinDay === day ? r.coinN : 0;
    const coin = n < COIN_DAY;
    saveRec({ ...r, coinDay: day, coinN: coin ? n + 1 : n });
    if (coin) later({ coins: 1 });
    setSaid(coin ? `${msg}　夢中コイン +1` : msg);
  };
  const save = async () => {
    const gm = g();
    if (busy || !gm) return;
    setBusy(true);
    setSaid("");
    try {
      const blob = await photoOf(gm);
      if (!blob) throw new Error("no image");
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろの ゆきだるま" });
          return saved("しゃしんを、共有の 画面に 出しました。");
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setShown(URL.createObjectURL(blob));
        return saved("しゃしんを 出しました。長押しして 保存してね。");
      }
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.35, [0, 7, 12]);
      saved(`しゃしんを 保存しました（${FILE}）。`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setBusy(false);
    }
  };

  /* ── 見た目 ── */

  const sizes = ui?.sizes ?? rec.man?.r.map((r) => 2 * r) ?? [];
  const stageLabel = {
    roll: "ゆきの のはら。おした ほうへ ゆきだまが ころがる（矢じるしの キーでも。Enter で つぎへ）",
    stack: "ゆきだまを つむ ところ。まって いる たまを おすと のせる（Enter でも）",
    dress: "ゆきだるまを かざる ところ。つけた かざりを ゆびで うごかせる",
    done: "できた ゆきだるまと しろ",
  }[phase];
  const cvLabel =
    phase === "roll"
      ? `ゆきの のはら。ゆきだま：${sizes.map((d, i) => `${BALL_NAMES[i]} しろの ${d.toFixed(1)}\u00a0ばい`).join("・")}`
      : `ゆきだるま（しろの ${tall.toFixed(1)}\u00a0ばい）。${ui?.items.length ? `かざり：${ui.items.map((p) => itemOf(p.k)?.name).join("・")}` : "かざりは なし"}`;
  const mainT = { roll: sizes.length < 2 ? "あたまを つくる" : "つむ", stack: "のせる", dress: "できた！", done: busy ? "つくっています…" : "しゃしんを ほぞん" }[phase];
  const mainOff = { roll: !ui?.ok, stack: !ui?.marks.length, dress: !ui?.items.length, done: busy }[phase];
  const onMain = () => {
    primeAudio();
    const gm = g();
    if (phase === "roll") gm?.next();
    else if (phase === "stack") gm?.lift(ui?.marks[0]?.n ?? -1);
    else if (phase === "dress") gm?.finish();
    else void save();
  };
  const days = ago(rec.savedDay);
  const melted = (ui?.melt ?? 1) < 0.995;

  return (
    <section className="hm-sec hs-yd" aria-labelledby="hs-yd-h">
      <div className="hm-wrap">
        <h2 id="hs-yd-h" ref={headRef} className="hm-h2 px-title">
          しろの<wbr />ゆきだるま
        </h2>
        <p ref={leadRef} className="hm-lead">
          <span className="keep">{"ゆきだまを ころがして、"}</span>
          <span className="keep">{"ゆきだるまを つくろう。"}</span>
        </p>

        <div className="hs-yd-game">
          <div className="hs-yd-box" data-phase={phase}>
            <div className="hs-yd-hud">
              <p className="hs-yd-steps">
                <b>{STEPS.find(([p]) => p === phase)?.[1]}</b>
                <span aria-hidden="true">{STEPS.map(([p]) => <i key={p} className={p === phase ? "is-on" : undefined} />)}</span>
              </p>
              {phase === "dress" && sel && selDef ? (
                <div className="hs-yd-tools" role="group" aria-label={`えらんだ かざり（${selDef.name}）`}>
                  {selDef.c !== undefined && (
                    <button type="button" className="hs-yd-tool" aria-label={`いろ（いまは ${COLOR_NAMES[sel.c]}）`} onClick={() => g()?.recolor(ui?.sel ?? -1)}>
                      <i style={{ background: colorOf(sel.c) }} />
                      いろ
                    </button>
                  )}
                  <button type="button" className="hs-yd-tool is-del" onClick={() => g()?.remove(ui?.sel ?? -1)}>
                    とる
                  </button>
                </div>
              ) : (
                <p className="hs-yd-size">
                  <small>しろの</small>
                  <b ref={sizeRef}>{phase === "roll" ? (sizes[sizes.length - 1] ?? 0.4).toFixed(1) : tall.toFixed(1)}</b>
                  <small>ばい</small>
                </p>
              )}
            </div>
            <div
              ref={stageRef} className="hs-yd-stage" tabIndex={0} role="application" aria-label={stageLabel} aria-describedby="hs-yd-keys"
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={onUp} onKeyDown={onKey} onKeyUp={onKey}
              onContextMenu={phase === "done" ? undefined : (e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={1} height={1} role="img" aria-label={cvLabel} />
              {kit && (
                <div className={still ? "hs-yd-snow is-still" : "hs-yd-snow"} aria-hidden="true">
                  {FLAKES.map((s, i) => <i key={i} style={s} />)}
                </div>
              )}
              {ui?.marks.map((m) => (
                <button
                  key={m.key} type="button" className="hs-yd-mark" aria-pressed={phase === "dress" ? ui.sel === m.n : undefined} aria-label={m.label} aria-describedby={phase === "dress" ? "hs-yd-mk" : undefined}
                  style={{ left: `${m.box[0]}%`, top: `${m.box[1]}%`, width: `${m.box[2]}%`, height: `${m.box[3]}%` }}
                  onClick={() => (primeAudio(), phase === "stack" ? g()?.lift(m.n) : g()?.select(m.n))} onKeyDown={(e) => onMarkKey(e, m.n)}
                />
              ))}
              {bubble && <p className="hs-yd-say" aria-hidden="true">{bubble}</p>}
              {phase === "roll" && (ui?.fresh ?? true) && !bubble && <span className="hs-yd-tip" aria-hidden="true">ゆびで おして ころがそう</span>}
              {phase === "done" && (ui?.snap ?? 0) > 0 && <i key={ui?.snap} className="hs-yd-flash" aria-hidden="true" />}
            </div>

            <div className="hs-yd-panel">
              {(phase === "roll" || phase === "stack") && (
                <>
                  <ol className="hs-yd-chips" aria-label="ゆきだま">
                    {[0, 1, 2].map((i) =>
                      i < sizes.length ? (
                        <li key={i} className={ui?.cur === i ? "is-now" : undefined}>
                          <i style={{ "--d": `${Math.min(30, 8 + sizes[i] * 9)}px` } as CSSProperties} aria-hidden="true" />
                          <span>{BALL_NAMES[i]}</span>
                          <b>{`${sizes[i].toFixed(1)}\u00a0ばい`}</b>
                        </li>
                      ) : i === 2 && sizes.length === 2 && phase === "roll" ? (
                        <li key={i}>
                          <button type="button" className="hs-yd-more" aria-disabled={!ui?.ok} onClick={() => (primeAudio(), g()?.more())}>
                            {"＋ もう 1\u00a0こ"}
                          </button>
                        </li>
                      ) : (
                        <li key={i} className="is-ghost">
                          <span>{i < 2 ? BALL_NAMES[i] : ""}</span>
                        </li>
                      ),
                    )}
                  </ol>
                  {phase === "stack" && ui?.fail ? (
                    <button type="button" className="hm-btn hs-yd-swap" onClick={() => (primeAudio(), g()?.swap())}>
                      いれかえる
                    </button>
                  ) : (
                    <p className="hs-yd-hint">{keepAll(phase === "roll" ? ["白い ところを ころがすと", "大きく なるよ"] : ["たまを おすか、", "上へ ひっぱって のせよう"])}</p>
                  )}
                </>
              )}
              {phase === "dress" && (
                <>
                  <div className="hs-yd-tabs" role="group" aria-label="かざりの しゅるい">
                    {TABS.map(([t], i) => (
                      <button key={t} type="button" className="hs-yd-tab" aria-pressed={tab === i} aria-controls="hs-yd-tray" onClick={() => setTab(i)}>
                        {t}
                      </button>
                    ))}
                  </div>
                  <div id="hs-yd-tray" className="hs-yd-tray" role="group" aria-label="かざり（おすと つく）">
                    {TABS[tab][1].map((k) => {
                      const on = ui?.items.find((p) => p.k === k);
                      const def = itemOf(k);
                      return (
                        <button key={k} type="button" className="hs-yd-it" aria-pressed={!!on} aria-label={def?.name} title={def?.name} onClick={() => (primeAudio(), g()?.place(k))}>
                          {kit && (
                            // eslint-disable-next-line @next/next/no-img-element -- その場で 描いた 小さな 絵（data URL）
                            <img src={iconOf(kit, k, on?.c ?? def?.c ?? 0)} alt="" width={22} height={22} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {phase === "done" && (
                <>
                  <p className="hs-yd-hint" aria-live="polite">
                    {said || keepAll([rec.man ? (days ? `${days}\u00a0日まえに つくった` : "きょう つくった") : "できた", melted ? "ゆきだるま（すこし とけた）" : "ゆきだるま"])}
                  </p>
                  <div className="hs-yd-row">
                    {melted && (
                      <button type="button" className="hm-btn hs-yd-sm" onClick={() => (primeAudio(), g()?.addSnow())}>
                        ゆきを たす
                      </button>
                    )}
                    <button type="button" className="hm-btn hs-yd-sm" onClick={() => (primeAudio(), g()?.restart())}>
                      あたらしく つくる
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="hs-yd-btns">
              <button type="button" className="hs-yd-sub" onClick={phase === "done" ? () => g()?.edit() : restart} aria-disabled={(phase === "roll" && (ui?.fresh ?? true)) || undefined}>
                {phase === "done" ? "なおす" : sure ? "ほんとに？" : "さいしょから"}
              </button>
              <button ref={saveRef} type="button" className="hs-yd-go" aria-disabled={mainOff || undefined} aria-busy={phase === "done" ? busy : undefined} onClick={onMain}>
                {phase === "done" && <Sprite name="camera" size={26} />}
                {mainT}
              </button>
            </div>
          </div>

          <div className="hs-yd-side">
            <ol className="hs-yd-how" aria-label="あそびかた">
              {STEPS.map(([p, t], i) => (
                <li key={p} className={p === phase ? "is-on" : undefined}>
                  {i === 0 ? <Pixels rows={ROLL_ICON} size={30} /> : <Sprite name={(["yuki", "hat", "camera"] as const)[i - 1]} size={i === 1 ? 26 : 30} />}
                  <span>{t}</span>
                </li>
              ))}
            </ol>
            <p className="hs-yd-rec">{keepAll(rec.made ? [`つくった ゆきだるま ${rec.made}\u00a0こ`, `いちばん 大きい：しろの ${rec.best.toFixed(1)}\u00a0ばい`] : ["ゆきだるま：未取組"])}</p>
            <p className="hs-yd-coin">{keepAll(today < COIN_DAY ? ["しゃしんを 保存すると 夢中コイン +1", `（きょうは あと ${COIN_DAY - today}\u00a0まい）`] : ["きょうの コインは もらいました"])}</p>
            <SoundSwitch />
            <p id="hs-yd-keys" className="hs-yd-keys">
              {keepAll(["キーボードでも あそべます", "（矢じるしで ころがす、", "Enter で つぎへ・のせる。", "かざりは Tab で えらんで", "矢じるしで うごかす）"])}
            </p>
            <p id="hs-yd-mk" className="sr-only">
              矢じるしの キーで うごかせます（Shift キーと いっしょだと 大きく）。C キーで いろ、Delete キーで とれます。
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {sr}
        </p>

        {shown && (
          <div className="hs-yd-shown" role="dialog" aria-modal="true" aria-label="保存する しゃしん" onKeyDown={(e) => void (e.key === "Escape" && (setShown(null), saveRef.current?.focus()))}>
            <div className="hs-yd-shown-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL） */}
              <img src={shown} alt="しろと ゆきだるまの しゃしん" />
              <p>{keepAll(["しゃしんを 長押しして、", "「写真に 保存」などを えらんでね。"])}</p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={() => (setShown(null), saveRef.current?.focus())}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/** しゃしん（字が 読みこめるのを すこし まつ） */
async function photoOf(gm: Game) {
  const p = gm.photo();
  const kit = gm.kit();
  if (!p || !kit) return null;
  try {
    await Promise.race([Promise.all([document.fonts.load(`400 78px ${gm.fonts.dot}`, PHOTO_TEXT), document.fonts.load(`700 46px ${gm.fonts.maru}`, PHOTO_TEXT)]), wait(1500)]);
  } catch {
    /* 字が 読めなくても、ふつうの 字で 描く */
  }
  const d = todayKey();
  return photoBlob(kit, p.sc, p.lay, gm.fonts, `しろの ${p.tall.toFixed(1)}\u00a0ばい`, `${d.slice(0, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`);
}
async function photoURL(gm: Game) {
  const b = await photoOf(gm);
  if (!b) return "";
  return new Promise<string>((ok) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result));
    fr.readAsDataURL(b);
  });
}
