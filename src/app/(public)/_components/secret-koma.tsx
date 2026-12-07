"use client";

/*
 * 白紙ごま（ひみつのホーム）。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * 白い 紙の こま（じくは えんぴつ）に 色を ぬって まわすと、色が まざって 見える。色と 絵の 決まりは secret-koma-art.ts
 * - ぬる：上から 見た こまを おす・なぞる（2 つの わ × 8 マス。8 色と 白）。もよう 4 つで すぐ はじめられる
 * - まわす：［まわす！］か、まんなかの えんぴつを よこに シュッと はらう（はやいほど つよい）。たおれた あとは どこを はらっても また まわる。
 *   だんだん おそくなって ふらふらし、くたっと たおれる。えんぴつの 先は 紙に あとを かく
 * - まわっている あいだは、わごとに 色が ならされて 見える。たおれたら「まぜると… ○○！」と まわった 時間
 * - お題 8 つ（2 色を まぜた 色。2 色 いじょう ぬった わが にていれば できた）。はじめて できた お題 1 つに 夢中コイン 1 まい
 * - けっかが 出て 0.8 秒後（それより早く ページを はなれたら そのとき）に、色を ぬった こまなら きょうのおねがい track("koma")、
 *   8 色 ぜんぶ つかった こまなら ひみつ unlock("koma")、はじめての お題の 数だけ addCoins
 * - 記録は その端末だけ（localStorage の muchu-koma。{ v: 1, cells, done, best, spins }。best は 0.1 秒）。残せない ブラウザでも 遊べる
 * - コマを 回すのは、こまや 見る 向きが うごく あいだだけ。ほかのタブ・白紙の演出・遊ぶ所が かくれたら 止める（おすと つづき）。はじめは 絵も 作らない
 * - 確かめる用（手元の 画面だけ）：window.__muchuKoma（peek・set(cells)・spin(はやさ, 向き)・skip(秒)・stop・back）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { allEight, blank, cellAt, createArt, DYE_NAMES, DYES, H, hexOf, minis, nameOf, ODAI, ODAI_IDS, PATTERNS, shownOf, solvedBy, TOUCH, W, type Cells } from "./secret-koma-art";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-koma.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const TAU = Math.PI * 2;
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const noteOf = (c: number) => (c ? SCALE[c - 1] : -7);

/* ───── その端末だけの記録（localStorage の muchu-koma） ───── */

const KEY = "muchu-koma";
type Rec = { v: 1; cells: number[]; done: string[]; best: number; spins: number };
const NO_REC: Rec = { v: 1, cells: blank(), done: [], best: 0, spins: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, hi = 1e7) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const c = o.cells;
    const cells = Array.isArray(c) && c.length === 16 && c.every((x) => Number.isInteger(x) && x >= 0 && x <= 8) ? (c as number[]) : blank();
    const done = Array.isArray(o.done) ? ODAI_IDS.filter((id) => (o.done as unknown[]).includes(id)) : [];
    return { v: 1, cells, done, best: num(o.best, 36_000), spins: num(o.spins) };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは 記録が 見える */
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

/* ───── こまの うごき（canvas に 描く） ───── */

type Phase = "paint" | "spin" | "fall" | "rest" | "stand";
type Mix = { names: readonly [string, string]; colors: readonly [string, string] };
type Result = Mix & { secs: number; better: boolean; fresh: string[]; again: string[]; all8: boolean; painted: boolean; wow: string };
type Ui = { phase: Phase; held: boolean; mix: Mix | null; result: Result | null; pop: boolean; kuta: boolean };
const UI0: Ui = { phase: "paint", held: false, mix: null, result: null, pop: false, kuta: false };
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void };
type Pt = { x: number; y: number; w: number; h: number };
type Why = "hidden" | "away" | "show";
const HOLD: Record<Why, string> = { hidden: "ほかの 画面に うつったので、とめました。", away: "こまが 見えなくなったので、とめました。", show: "白紙の演出が はじまったので、とめました。" };
/** まさつ（1 秒に へる はやさ：A ＋ B × はやさ）・たおれる はやさ（1 秒に 何回転）・目に のこる 時間（秒） */
const [DRAG_A, DRAG_B, W_FALL, T_EYE] = [0.55, 0.12, 2.2, 0.1];
const nameLine = (m: Mix) => (m.names[0] === m.names[1] ? m.names[0] : `そとは ${m.names[0]}、なかは ${m.names[1]}`);
const odaiNames = (ids: readonly string[]) => ids.map((id) => ODAI.find((o) => o.id === id)?.name ?? "");
const swatch = (m: Mix | null): CSSProperties => ({ background: m ? `radial-gradient(circle closest-side, #1f2547 0 10%, #ffffff 10% 22%, ${m.colors[1]} 22% 58%, ${m.colors[0]} 58%)` : undefined });

function createKoma(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: ReturnType<typeof createArt> = null;
  let gone = false;
  let cells = [...getRec().cells];
  let pen = 1;
  let phase: Phase = "paint";
  let [held, seen, cam, camGoal] = [false, true, 0, 0];
  const top = { th: 0, thV: 0, ph: 0, phV: 0, al: 0, w: 0, dir: 1, x: 0, y: 0, nut: 0, t: 0, secs: 0, fallT: 0, touched: false, settled: false };
  let trail: number[] = [];
  /** 立てたあとに まわす はやさ・向き */
  let next: { w: number; dir: number } | null = null;
  let [hover, cursor, keyHot] = [-1, 8, false];
  let owe = { track: false, unlock: false, ids: [] as string[] };
  let run = { fresh: [] as string[], ids: [] as string[], all8: false, painted: false };
  let mix: Mix | null = null;
  let mixShown = false;
  let stroke: { id: number; flick: boolean; pts: [number, number, number][]; px: number; py: number } | null = null;
  let [raf, last, awayT, payT, popT, tickT, noteT] = [0, 0, 0, 0, 0, 0, 0];

  const sync = (p: Partial<Ui>) => hooks.ui(p);
  const moving = () => phase === "spin" || phase === "fall" || phase === "stand";
  const blurOf = () => (phase === "spin" ? (calm() ? TAU : top.w * TAU * T_EYE) : phase === "fall" ? top.w * TAU * T_EYE : 0);
  const turn = (a: number, dt: number) => (((a + top.dir * TAU * top.w * dt) % TAU) + TAU) % TAU;

  function draw(now = clock()) {
    if (!art) return;
    const blur = blurOf();
    art.draw({
      cam, th: top.th + (calm() ? 0 : top.nut * Math.sin(top.t * 24)), ph: top.ph, al: top.al, x: top.x, y: top.y, blur, dir: top.dir, cells,
      hot: phase === "paint" && cam === 0 ? (keyHot ? cursor : hover) : -1, trail, dark: mqDark.matches, glow: run.all8 && phase === "spin" && blur >= TAU ? 1 : 0, now,
    });
  }
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    [cv.width, cv.height] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    draw();
  }

  /* ── 時間 ── */

  function kick() {
    if (raf || !art || gone || document.hidden) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!held && moving() && !seen) {
      awayT ||= now;
      if (now - awayT > 1000) hold("away");
    } else awayT = 0;
    if (!held) {
      cam = calm() ? camGoal : cam + Math.max(-dt / 0.5, Math.min(dt / 0.5, camGoal - cam));
      // 動きを へらす 設定では、まわる 時間を 4 ばいの はやさで すすめる（絵は うごかさない）
      if (phase === "spin") stepSpin(calm() ? dt * 4 : dt);
      else if (phase === "fall") stepFall(dt);
      else if (phase === "stand") stepStand(dt);
    }
    draw(now);
    if (!held && (moving() || cam !== camGoal)) raf = window.requestAnimationFrame(loop);
  }
  /** 先が 紙の 上を ころがる（かたむいた 向きの よこへ。絵から 出ない はんい）。あとを のこす */
  function roll(dt: number, sp: number) {
    if (calm()) return;
    top.x = Math.max(-20, Math.min(20, top.x + (-Math.sin(top.ph) * top.dir * sp - 0.12 * top.x) * dt));
    top.y = Math.max(-6, Math.min(6, top.y + (Math.cos(top.ph) * top.dir * sp - 0.5 * top.y) * dt));
    const n = trail.length;
    if (n < 4000 && Math.hypot(top.x - trail[n - 2], top.y - trail[n - 1]) > 0.35) trail.push(top.x, top.y);
  }
  function stepSpin(dt: number) {
    top.t += dt;
    top.w = Math.max(0, top.w - (DRAG_A + DRAG_B * top.w) * dt);
    if (!calm()) {
      // おそくなるほど かたむいて、ふらふら（みそすり）が はやくなる
      top.th += (0.03 + 1.5 / Math.max(0.5, top.w * top.w) - top.th) * Math.min(1, dt * 2.5);
      top.nut *= Math.exp(-dt * 1.1);
      top.ph += (top.dir * 5.5 * dt) / Math.max(1, top.w);
      top.al = turn(top.al, dt);
    }
    roll(dt, 10 * top.w * Math.sin(top.th));
    if (!mixShown && mix && blurOf() >= TAU * 0.9) {
      mixShown = true;
      sync({ mix });
      hooks.say(`${nameLine(mix)}に 見える！`);
    }
    // くるくるの 音（はやさで 高さと 間が かわる）
    if (getSaved().sound && (tickT -= dt) <= 0) {
      tickT = Math.min(0.42, Math.max(0.11, 1.4 / Math.max(1, top.w)));
      ring("pop", 0.06 + Math.min(0.1, top.w * 0.006), [Math.round(-14 + top.w * 0.9)]);
    }
    if (top.w > W_FALL) return;
    [phase, top.secs] = ["fall", top.t];
    // たおれる 向きは 手前がわ（ぬった 面が 見えるように）。そこまで ふらふら まわってから
    let k = 0.4 + rand() * 0.8;
    while (k < 7 && Math.sin(top.ph + top.dir * k) > -0.3) k += 0.05;
    [top.phV, top.thV, top.nut, top.fallT] = [k * 2.2, 0.2, 0, 0];
    sync({ phase, mix });
    if (calm()) toRest();
  }
  function stepFall(dt: number) {
    top.fallT += dt;
    top.thV += 16 * Math.sin(top.th + 0.08) * dt;
    top.th += top.thV * dt;
    if (top.th >= TOUCH) {
      top.th = TOUCH;
      if (!top.touched) {
        top.touched = true;
        ring("pluck", 0.32, [4, 0, -5], 0.07);
        sync({ kuta: true });
      }
      if (top.thV > 0.8) {
        top.thV *= -0.32;
        ring("pop", 0.16, [-10]);
      } else [top.thV, top.settled] = [0, true];
    }
    top.phV *= Math.exp(-2.2 * dt);
    top.ph += top.dir * top.phV * dt;
    top.w *= Math.exp(-2.8 * dt);
    top.al = turn(top.al, dt);
    roll(dt, 4 * top.w * Math.sin(top.th));
    if ((top.settled && top.phV < 0.15) || top.fallT > 2.6) toRest();
  }
  function stepStand(dt: number) {
    const e = calm() ? 1 : 1 - Math.exp(-dt * 9);
    const goal = top.al > Math.PI ? TAU : 0;
    [top.th, top.x, top.y, top.al] = [top.th * (1 - e), top.x * (1 - e), top.y * (1 - e), top.al + (goal - top.al) * e];
    if (top.th > 0.004 || Math.hypot(top.x, top.y) > 0.06 || Math.abs(goal - top.al) > 0.01 || (!next && cam !== camGoal)) return;
    Object.assign(top, { th: 0, x: 0, y: 0, al: 0 });
    const n = next;
    next = null;
    if (n) return begin(n.w, n.dir);
    phase = "paint";
    sync({ phase });
  }

  /* ── まわす・たおれる・ぬる ── */

  function begin(w0: number, dir: number) {
    const rec = getRec();
    const snap = cells.slice();
    const ids = solvedBy(snap);
    run = { ids, fresh: ids.filter((id) => !rec.done.includes(id)), all8: allEight(snap), painted: snap.some((c) => c > 0) };
    owe = { track: run.painted, unlock: run.all8, ids: run.fresh };
    mix = { names: [nameOf(snap, 1), nameOf(snap, 0)], colors: [hexOf(shownOf(snap, 1)), hexOf(shownOf(snap, 0))] };
    mixShown = false;
    Object.assign(top, { th: 0.02, thV: 0, ph: rand() * TAU, phV: 0, w: w0, dir, x: 0, y: 0, nut: calm() ? 0 : 0.08, t: 0, secs: 0, fallT: 0, touched: false, settled: false });
    trail = [0, 0];
    [phase, held, camGoal, tickT] = ["spin", false, 1, 0.3];
    ring("swish", 0.55, [0]);
    ring("pluck", 0.22, [-12]);
    sync({ phase, held: false, mix: null, result: null, pop: false, kuta: false });
    hooks.say("まわした！");
    kick();
  }
  function launch(w0: number, dir: number) {
    if (gone || held || phase === "spin" || phase === "fall") return;
    payOut();
    if (phase === "paint" && top.th === 0 && cam === 0) return begin(w0, dir);
    [phase, camGoal, next] = ["stand", 1, { w: w0, dir }];
    sync({ phase, result: null, pop: false, kuta: false });
    kick();
  }
  function toRest() {
    [phase, top.w, top.thV, top.phV, top.th] = ["rest", 0, 0, 0, TOUCH];
    const rec = getRec();
    const secs = Math.round(top.secs * 10);
    saveRec({ ...rec, best: Math.max(rec.best, secs), spins: rec.spins + 1 });
    const m = mix ?? { names: ["白", "白"], colors: ["#ffffff", "#ffffff"] };
    const wow = ODAI.find((o) => o.wow && run.ids.includes(o.id))?.wow ?? "";
    const r: Result = { ...m, secs: secs / 10, better: rec.spins > 0 && secs > rec.best, fresh: run.fresh, again: run.ids.filter((id) => !run.fresh.includes(id)), all8: run.all8, painted: run.painted, wow };
    const pop = r.fresh.length > 0 || r.all8;
    sync({ phase, result: r, mix: m, pop });
    hooks.say(
      `くたっ。まぜると… ${nameLine(m)}！ ${nb(r.secs.toFixed(1), "びょう")} まわった。${r.better ? "きろく こうしん！" : ""}` +
        `${r.fresh.length ? `お題「${odaiNames(r.fresh).join("・")}」が できた！ 夢中コイン ${nb(r.fresh.length, "まい")}。` : r.again.length ? `お題「${odaiNames(r.again).join("・")}」の 色。` : ""}` +
        `${r.all8 ? "8\u00a0色 ぜんぶで、白に もどった！" : ""}${wow}${r.painted ? "" : "色を ぬると、かわるよ。"}`,
    );
    if (r.all8) ring("bell", 0.3, SCALE, 0.09, 0.25);
    else if (r.fresh.length) ring("bell", 0.32, [12, 16, 19, 24], 0.09, 0.25);
    else if (r.better) ring("chip", 0.26, [0, 4, 7, 12], 0.07, 0.25);
    [payT, popT].forEach(window.clearTimeout);
    payT = window.setTimeout(payOut, 800);
    if (pop) popT = window.setTimeout(() => sync({ pop: false }), calm() ? 4000 : 3200);
    kick();
  }
  function payOut() {
    window.clearTimeout(payT);
    const o = owe;
    owe = { track: false, unlock: false, ids: [] };
    if (o.track) track("koma");
    if (o.unlock) unlock("koma");
    const rec = getRec();
    const add = o.ids.filter((id) => !rec.done.includes(id));
    if (!add.length) return;
    saveRec({ ...rec, done: ODAI_IDS.filter((id) => rec.done.includes(id) || add.includes(id)) });
    addCoins(add.length);
  }
  function toPaint() {
    if (phase !== "rest") return false;
    payOut();
    window.clearTimeout(popT);
    [phase, camGoal, next] = ["stand", 0, null];
    sync({ phase, result: null, mix: null, pop: false, kuta: false });
    kick();
    return true;
  }
  function stop() {
    if (phase !== "spin" || held) return false;
    top.w = Math.min(top.w, W_FALL);
    hooks.say("とめた。");
    kick();
    return true;
  }
  function hold(why: Why) {
    if (held || !moving()) return false;
    held = true;
    sync({ held });
    hooks.say(`${HOLD[why]} おすと つづきから。`);
    draw();
    return true;
  }
  function resume() {
    if (!held) return false;
    held = false;
    sync({ held });
    hooks.say("つづきから。");
    kick();
    return true;
  }

  /* ── ぬる ── */

  const canPaint = () => phase === "paint" && cam === 0 && !held;
  function paint(i: number) {
    if (i < 0 || cells[i] === pen) return;
    cells[i] = pen;
    if (clock() - noteT > 60) ring("pop", 0.24, [noteOf(pen)]);
    noteT = clock();
    draw();
  }
  const saveCells = () => saveRec({ ...getRec(), cells: [...cells] });
  function setCells(c: Cells, say: string) {
    cells = [...c];
    saveCells();
    hooks.say(say);
    draw();
  }
  const lowOf = (p: Pt) => [(p.x / p.w) * W, (p.y / p.h) * H] as const;
  function near() {
    if (art || gone) return;
    art = createArt(cv);
    ro?.observe(cv);
    layout();
  }

  const onTheme = () => draw();
  const onVis = () => (document.hidden ? hold("hidden") : kick());
  const leave = () => payOut();
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    hold,
    visible(v: boolean) {
      seen = v;
      if (v) kick();
    },
    setPen(c: number) {
      pen = c;
      ring("pop", 0.22, [noteOf(c)]);
      toPaint();
    },
    primary() {
      if (!resume() && (phase === "paint" || phase === "rest")) launch(14 + rand() * 4, 1);
    },
    secondary: () => resume() || stop() || toPaint(),
    pattern(id: string) {
      const p = PATTERNS.find((x) => x.id === id);
      if (!p || held || moving()) return;
      toPaint();
      setCells(p.cells, `もよう「${p.name}」に した。［まわす！］で まわしてみよう。`);
    },
    clear() {
      if (held || moving()) return;
      toPaint();
      setCells(blank(), "まっしろに もどした。");
    },
    /** 指・マウス（p は 遊ぶ所の 中の 場所。CSS の px）。ぬる ときは なぞる、まんなか（たおれた あとは どこでも）は シュッと はらうと まわる */
    down(id: number, p: Pt) {
      if (gone || stroke) return;
      near();
      keyHot = false;
      if (resume()) return;
      const [px, py] = lowOf(p);
      const flick = phase === "rest" || (phase === "paint" && cellAt(px, py) === -2);
      if (!flick && !canPaint()) return;
      stroke = { id, flick, pts: [[p.x, p.y, clock()]], px, py };
      if (!flick) paint(cellAt(px, py));
    },
    move(id: number, p: Pt, pressed: boolean) {
      const [px, py] = lowOf(p);
      if (!stroke || stroke.id !== id) {
        // マウスを のせた マスに しるし
        const h = !pressed && canPaint() ? cellAt(px, py) : -1;
        if (h === hover && !keyHot) return;
        [hover, keyHot] = [h, false];
        return draw();
      }
      if (stroke.flick) return void (stroke.pts.push([p.x, p.y, clock()]) > 12 && stroke.pts.shift());
      // とちゅうの マスも ぬる（はやく なぞっても とばさない）
      const n = Math.max(1, Math.ceil(Math.hypot(px - stroke.px, py - stroke.py) / 1.5));
      for (let k = 1; k <= n; k++) paint(cellAt(stroke.px + ((px - stroke.px) * k) / n, stroke.py + ((py - stroke.py) * k) / n));
      [stroke.px, stroke.py] = [px, py];
    },
    up(id: number, p: Pt, cancel: boolean) {
      const s = stroke;
      if (!s || s.id !== id) return;
      stroke = null;
      if (!s.flick) return saveCells();
      if (cancel) return;
      s.pts.push([p.x, p.y, clock()]);
      const end = s.pts[s.pts.length - 1];
      const from = s.pts.find((q) => end[2] - q[2] <= 100) ?? s.pts[0];
      const [dx, dy, dt] = [end[0] - from[0], end[1] - from[1], Math.max(16, end[2] - from[2]) / 1000];
      const speed = Math.hypot(dx, dy) / dt;
      const total = Math.hypot(end[0] - s.pts[0][0], end[1] - s.pts[0][1]);
      if (speed >= 300 && total >= 18 && Math.abs(dx) >= Math.abs(dy) * 0.5) {
        const w0 = Math.max(6, Math.min(30, 5 + speed / 110));
        hooks.say(`シュッ！ つよさ ${Math.round((w0 / 30) * 100)}。`);
        launch(w0, dx >= 0 ? 1 : -1);
      } else if (phase === "rest" && total < 10) toPaint();
    },
    /** キー：矢じるしで マスを えらぶ（← → まわり・↑ そと・↓ なか） */
    cursor(dx: number, dy: number) {
      if (moving() || held) return "";
      toPaint();
      keyHot = true;
      const [r, s] = [dy > 0 ? 1 : dy < 0 ? 0 : cursor >> 3, ((cursor & 7) + dx + 8) % 8];
      cursor = r * 8 + s;
      draw();
      return `${r ? "そと" : "なか"}の わの ${s + 1} ばんめ（${DYE_NAMES[cells[cursor]]}）`;
    },
    keyPaint() {
      if (!canPaint()) return "";
      keyHot = true;
      paint(cursor);
      saveCells();
      return `${DYE_NAMES[pen]}で ぬった。`;
    },
    destroy() {
      payOut();
      [gone, art] = [true, null];
      [payT, popT].forEach(window.clearTimeout);
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
    },
    dev: DEV
      ? {
          peek: () => ({ phase, held, seen, cam, camGoal, raf: raf > 0, ready: !!art, top: { ...top }, trail: trail.length / 2, cells: [...cells], pen, owe: { ...owe }, run: { ...run }, rec: getRec() }),
          set: (c: number[]) => setCells(c, "dev"),
          spin: (w: number, dir = 1) => launch(w, dir),
          skip(sec: number) {
            for (let t = 0; t < sec && !gone; t += 1 / 60) {
              if (phase === "spin") stepSpin(1 / 60);
              else if (phase === "fall") stepFall(1 / 60);
              else if (phase === "stand") stepStand(1 / 60);
              cam += Math.max(-1 / 30, Math.min(1 / 30, camGoal - cam));
            }
            draw();
            return phase;
          },
          stop,
          back: toPaint,
        }
      : null,
  };
}
type Koma = ReturnType<typeof createKoma>;

/* ───── 画面 ───── */

/** その わの 色の かず（「赤 4・黄色 4」） */
function describe(c: Cells, r: number) {
  const n = new Map<number, number>();
  for (const v of c.slice(r * 8, r * 8 + 8)) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].map(([v, k]) => (k === 8 ? `ぜんぶ ${DYE_NAMES[v]}` : `${DYE_NAMES[v]} ${k}`)).join("・");
}
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const keepAll = (ts: readonly string[]) => ts.map((t) => <span key={t} className="keep">{t}</span>);

export function SecretKoma() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const [pen, setPen] = useState(1);
  const [goal, setGoal] = useState("");
  const [sure, setSure] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Koma | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createKoma(cv, { ui: (p) => setUi((u) => ({ ...u, ...p })), say: (t) => setSaid((s) => (s === t ? `${t} ` : t)) });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold("show")));
    // 章が 近づいたら（手が あいた ときに）絵を 用意する・遊ぶ所が かくれたら 止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : setTimeout(g.near, 60));
    const see = (f: (e: IntersectionObserverEntry) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1]), o);
      io.observe(stage);
      return io;
    };
    const eyes = [see((e) => soon(e.isIntersecting), { rootMargin: "600px 0px" }), see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] })];
    if (typeof IntersectionObserver === "undefined") g.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuKoma = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      if (DEV) delete wnd.__muchuKoma;
      g.destroy();
      gameRef.current = null;
    };
  }, []);
  // ［まっしろに］は 2 回 おす（1 回目から 2.6 秒）
  useEffect(() => {
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), 2600);
    return () => window.clearTimeout(t);
  }, [sure]);

  const pt = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    primeAudio();
    gameRef.current?.down(e.pointerId, pt(e));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が はなれた ときなど */
    }
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => gameRef.current?.move(e.pointerId, pt(e), e.buttons !== 0 || e.pointerType !== "mouse");
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    // スマホは、指を はなした ときにしか 音の 用意が できない
    if (!audioReady()) primeAudio();
    gameRef.current?.up(e.pointerId, pt(e), e.type === "pointercancel");
  };
  const pick = (c: number) => {
    setPen(c);
    gameRef.current?.setPen(c);
  };
  const painted = rec.cells.some((c) => c > 0);
  const clear = () => {
    setSure(!sure && painted);
    if (sure || !painted) gameRef.current?.clear();
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (/^[0-8]$/.test(k)) pick(Number(k));
    else if (ARROWS[k]) setSaid(g.cursor(...ARROWS[k]) || said);
    else if (k === " " || k === "Spacebar") setSaid(g.keyPaint() || said);
    else if (k === "Enter") g.primary();
    else if (k === "Escape") g.secondary();
    else return;
    e.preventDefault();
  };

  const { phase, held, mix, result: r } = ui;
  const busy = phase === "spin" || phase === "fall" || phase === "stand";
  const g0 = ODAI.find((o) => o.id === goal);
  const primary = held ? "つづける" : phase === "rest" ? "もういちど" : busy ? "くるくる…" : "まわす！";
  const secondary = held ? "つづける" : phase === "spin" ? "とめる" : phase === "paint" ? (sure ? "ほんとに けす？" : "まっしろに") : "ぬる";
  const tip = held ? "おすと つづき" : phase === "paint" && !painted ? "ゆびで なぞって ぬろう" : phase === "rest" && !ui.pop ? "よこに シュッ！で また まわる" : "";

  return (
    <section className="hm-sec hs-gm" aria-labelledby="hs-gm-h">
      <div className="hm-wrap">
        <h2 id="hs-gm-h" className="hm-h2 px-title">
          白紙ごま
        </h2>
        <p className="hm-lead">
          <span className="keep">{"白い こまに 色を ぬって、"}</span>
          <span className="keep">{"まわしてみよう。"}</span>
          <span className="keep">{"どんな 色に 見えるかな？"}</span>
        </p>

        <div className="hs-gm-game">
          <div className="hs-gm-box">
            <div
              ref={stageRef} className="hs-gm-stage" data-phase={phase} tabIndex={0} role="application" aria-describedby="hs-gm-keys" aria-label="白紙ごま（上から 見た こまを なぞると ぬれる。まんなかを よこに はらうと まわる）"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onPointerLeave={move} onKeyDown={key} onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={W} height={H} role="img" aria-label={`こまの 絵。そとの わ：${describe(rec.cells, 1)}。なかの わ：${describe(rec.cells, 0)}。`} />
              {tip && <span className={`hs-gm-tip${held ? "" : phase === "paint" ? " is-mid" : " is-top"}`} aria-hidden="true">{tip}</span>}
              {ui.kuta && !held && (phase === "fall" || phase === "rest") && <span className="hs-gm-kuta" aria-hidden="true">くたっ</span>}
              {r && ui.pop && (
                <span className="hs-gm-pop" aria-hidden="true">
                  {r.all8 && <b className="is-rb">{"8\u00a0色で 白に もどった！"}</b>}
                  {odaiNames(r.fresh).map((n) => <b key={n}>{`お題「${n}」 できた！`}</b>)}
                </span>
              )}
            </div>

            <div className="hs-gm-mix" aria-hidden="true">
              <i className={mix ? "is-on" : undefined} style={swatch(mix)} />
              <p>
                {held ? (
                  <b>とまっています</b>
                ) : r ? (
                  <>
                    <b>{`まぜると… ${nameLine(r)}！`}</b>
                    <small>
                      <span className="keep">{`${nb(r.secs.toFixed(1), "びょう")} まわった`}</span>
                      {r.better && <span className="keep is-hi">きろく こうしん！</span>}
                      {r.fresh.length > 0 && <span className="keep is-hi">{`コイン +${r.fresh.length}`}</span>}
                      {!r.painted && <span className="keep">色を ぬると かわるよ</span>}
                    </small>
                  </>
                ) : mix ? (
                  <b>{`${nameLine(mix)}に 見える！`}</b>
                ) : phase === "spin" || phase === "fall" ? (
                  <b>くるくる…</b>
                ) : (
                  <>
                    <b>{g0 ? `めあて：${g0.name}` : "まわすと 何色に 見える？"}</b>
                    <small>{g0 ? g0.hint : "まんなかを よこに シュッ！でも まわるよ"}</small>
                  </>
                )}
              </p>
              {g0 && <i className="is-goal" style={{ background: hexOf(g0.target) }} />}
            </div>

            <div className="hs-gm-pal" role="group" aria-label="ぬる 色">
              {DYES.map((_, i) => {
                const v = (i + 1) % 9;
                return <button key={v} type="button" className={v ? "hs-gm-pen" : "hs-gm-pen is-white"} style={{ "--c": DYES[v] } as CSSProperties} aria-pressed={pen === v} aria-label={DYE_NAMES[v]} title={DYE_NAMES[v]} onClick={() => pick(v)} />;
              })}
            </div>

            <div className="hs-gm-acts">
              <button type="button" className="hm-btn hs-gm-sub" aria-disabled={(!held && (phase === "fall" || phase === "stand")) || undefined} onClick={() => (phase === "paint" && !held ? clear() : gameRef.current?.secondary())}>
                {secondary}
              </button>
              <button type="button" className="hm-btn hm-btn--main hs-gm-go" aria-disabled={(!held && busy) || undefined} onClick={() => gameRef.current?.primary()}>
                {primary}
              </button>
            </div>
          </div>

          <div className="hs-gm-side">
            <div className="hs-gm-card">
              <p className="hs-gm-h3">
                <b>お題</b>
                <span className="keep">{`できた ${rec.done.length} / ${ODAI.length}`}</span>
              </p>
              <ol className="hs-gm-odai">
                {ODAI.map((o) => {
                  const done = rec.done.includes(o.id);
                  return (
                    <li key={o.id}>
                      <button type="button" className={done ? "is-done" : undefined} style={{ "--c": hexOf(o.target) } as CSSProperties} data-no-phrase="" aria-pressed={goal === o.id} aria-label={`${o.name}${done ? "（できた）" : ""}`} onClick={() => setGoal((x) => (x === o.id ? "" : o.id))}>
                        {o.name.length > 4 ? o.name.replace(/(いろ|みどり)$/, "\u200b$1") : o.name}
                      </button>
                    </li>
                  );
                })}
              </ol>
              <p className="hs-gm-hint">{g0 ? keepAll([`${g0.name}に 見える こまを つくろう。`, `ヒント：${g0.hint}`]) : "お題を おすと ヒントが 出るよ。2\u00a0色 いじょう まぜてね。"}</p>
            </div>
            <p className="hs-gm-h3">
              <b>もよう</b>
              <span className="keep">おすと すぐ ためせる</span>
            </p>
            <div className="hs-gm-pats" role="group" aria-label="もようから はじめる">
              {PATTERNS.map((p) => {
                const m = minis(p.cells);
                return (
                  <button key={p.id} type="button" className="hs-gm-pat" aria-disabled={busy || undefined} onClick={() => gameRef.current?.pattern(p.id)}>
                    <span className="hs-gm-mini" style={{ background: m.outer }}>
                      <span style={{ background: m.inner }} />
                    </span>
                    {p.name}
                  </button>
                );
              })}
            </div>
            <p className="hs-gm-rec">{keepAll(rec.spins ? [`いちばん ながく ${nb((rec.best / 10).toFixed(1), "びょう")}`, `まわした ${nb(rec.spins, "回")}`] : ["きろく：未取組"])}</p>
            <SoundSwitch />
            <p id="hs-gm-keys" className="hs-gm-keys">
              {keepAll(["キーボードでも あそべます", "（矢じるしで マス、スペースで ぬる、", "1〜8 と 0 で 色、Enter で まわす）"])}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
