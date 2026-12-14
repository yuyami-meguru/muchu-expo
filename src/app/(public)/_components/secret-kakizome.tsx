"use client";

/*
 * 白紙かきぞめ（ひみつのホーム）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * 赤い 毛せんの 上の 半紙（たて）に、ゆびや マウスで ふで書き。ぶんちん・すずり・ふで。ふでと すみは secret-kakizome-brush.ts、お手本は secret-kakizome-data.ts
 * - 太さは はやさで（ゆっくり＝ふとい）・止めると にじむ・はやく はなすと はらい・止めて はなすと とめ・すみが へると かすれる。すずりを おすと すみが つく（ちゃぽん）
 * - おてほん（16 まい。うすい 明朝の 字が 紙の 下から すける。［つぎ］）・じゆうに（白い 紙。点数 なし）
 * - ［できた！］：おてほんは すみと 字の かさなりで はなまる・まる・もう すこし。先生の 朱の ふでが 紙に はなまる（うずまきの 花）・まる・ぐるぐるを 描く。いつも やさしい ひとこと
 * - ［かざる］：かけじくに して しろの はんこ。画像で 保存（スマホは 共有の 画面 → だめなら 大きく 見せて 長押し、パソコンは ファイル kakizome.png）
 * - はじめて はなまるを もらうと「いろずみ」（白い バンダナの 8 色）。［ひとつ もどす］［かみを かえる］
 * - キーボード：［おてほんを なぞる］（じゆうには［しろに 書いてもらう］）で しろが ふでを うごかして 見せる（書き順も わかる）→［できた！］
 * - ないしょ：すずりを 5 回 つづけて おすと すみが はねる（しろの ほっぺに）・1 まいに 8 色 ぜんぶ つかうと にじいろ・ぶんちんを おすと ゆれる
 * - ほうび（けっかが 出て 0.8 秒あと。それより 早く ページを はなれたら その とき）：すみの ある 1 まいごとに track("kakizome")・
 *   お手本ごとの いちばん いい しるしが 上がったら 夢中コイン（まるで 1・はなまるで あわせて 3）・はなまるが ぜんぶで 8 こに なったら unlock("kakizome")
 * - 記録は その端末だけ（localStorage の muchu-kakizome。{ v: 1, hana: はなまるの 数, best: [お手本ごとの いちばん（0 未取組・1 書いた・2 まる・3 はなまる）],
 *   sheets: 書きあげた 紙, at: いまの お手本, mode: "o" おてほん | "j" じゆうに, c: すみの 色（0〜7・8 黒） }）。残せない ブラウザでも 遊べる
 * - コマを 回すのは 書いて いる・先生や しろの ふでが うごく あいだだけ。ほかの タブ・白紙の 演出・遠くへ はなれたら、書いている 線は はなし、うごきは さいごまで とばす
 * - 確かめる用（手元の 画面だけ）：window.__muchuKakizome（peek・last・trace(てぶれ, べつの字)・demo・ink(0〜1)・model(番号)・mode("o"|"j")・finish・score・scribble(本)・skip・bench(回)・kake・png）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import {
  drawGlyphs, glyphCells, glyphsOf, gradeOf, inkCells, INKS, judge, markOf, paperTile, pen, PW, replay, scrollCanvas, SHU, SUMI, tracesOf, walk, type Done, type Stroke,
} from "./secret-kakizome-brush";
import { INK_NAMES, MODELS, WORDS } from "./secret-kakizome-data";
import { DressedShiro } from "./secret-shiro";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-kakizome.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length) % a.length];
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const r2 = (v: number) => Math.round(v * 100) / 100;
const FILE = "kakizome.png";
const N = MODELS.length;
/** しるしの ねうち（コイン）・名前：0 未取組・1 書いた（もう すこし）・2 まる・3 はなまる */
const VAL = [0, 0, 1, 3];
const GRADE = ["", "もう すこし！", "まる！", "はなまる！"];
const BADGE = ["未取組", "書いた", "まる", "はなまる"];
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0.08) {
  if (getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * gap));
}

/* ───── その端末だけの 記録（localStorage の muchu-kakizome） ───── */

const KEY = "muchu-kakizome";
type Mode = "o" | "j";
type Rec = { v: 1; hana: number; best: number[]; sheets: number; at: number; mode: Mode; c: number };
const NO_REC: Rec = { v: 1, hana: 0, best: [], sheets: 0, at: 0, mode: "o", c: SUMI };
const int = (n: unknown, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= hi ? n : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const b = Array.isArray(o.best) ? (o.best as unknown[]) : [];
    const hana = int(o.hana, 1e6);
    return { v: 1, hana, best: MODELS.map((_, i) => int(b[i], 3)), sheets: int(o.sheets, 1e6), at: int(o.at, N - 1), mode: o.mode === "j" ? "j" : "o", c: hana > 0 && o.c !== undefined ? int(o.c, SUMI) : SUMI };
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
    /* 残せない ブラウザでも、この 画面の あいだは つづきが できる */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    recNow = readRec();
    f();
  };
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── ごほうび（0.8 秒あと。ページを はなれる ときは すぐ） ───── */

let owe = { track: 0, unlock: false, coins: 0 };
let payT = 0;
function payOut() {
  window.clearTimeout(payT);
  const o = owe;
  owe = { track: 0, unlock: false, coins: 0 };
  for (let i = 0; i < o.track; i++) track("kakizome");
  if (o.coins) addCoins(o.coins);
  if (o.unlock) unlock("kakizome");
}

/* ───── 遊びの 中身（canvas に 描く。React の 外） ───── */

type Phase = "write" | "mark" | "done" | "kake";
type Ui = {
  ready: boolean; phase: Phase; n: number; ink: number; grade: number; msg: string; coins: number; sr: string; demo: boolean;
  say: string; sayN: number; wob: number; dip: number; splash: number; inky: boolean; rainbow: boolean; url: string; swap: number;
};
type Item = { st: Stroke; at: number };
type Anim = { list: Item[]; i: number; j: number; el: number; p: ReturnType<typeof pen> | null; to: "s" | "m"; done: () => void };
type Live = { id: number; st: Stroke; p: ReturnType<typeof pen>; t0: number; rect: DOMRect; last: number; x: number; y: number };

function createGame() {
  const subs = new Set<() => void>();
  let ui: Ui = { ready: false, phase: "write", n: 0, ink: 1, grade: 0, msg: "", coins: 0, sr: "", demo: false, say: "", sayN: 0, wob: 0, dip: 0, splash: 0, inky: false, rainbow: false, url: "", swap: 0 };
  const set = (p: Partial<Ui>) => {
    ui = { ...ui, ...p };
    for (const f of subs) f();
  };
  let stage: HTMLElement | null = null;
  let inkCv: HTMLCanvasElement | null = null;
  let modCv: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let tile: HTMLCanvasElement | null = null;
  let blob: Blob | null = null;
  let sc = 1;
  let L = 1;
  let seed = 1 + Math.floor(rand() * 1e9);
  let raf = 0;
  let last = 0;
  let sayAt = -1e9;
  let sayT = 0;
  let inkyT = 0;
  let taps: number[] = [];
  let strokes: Stroke[] = [];
  let marks: Stroke[] = [];
  let live: Live | null = null;
  let anim: Anim | null = null;
  const q = (v: number) => Math.round(v * 20) / 20;
  const model = () => MODELS[getRec().at];
  const sr = (t: string) => set({ sr: ui.sr === t ? `${t} ` : t });
  /** しろの ふきだし（同じ ころに たくさん 出さない。force は けっか） */
  function shiro(t: string, force = false) {
    const now = clock();
    if (!force && now - sayAt < 1600) return;
    sayAt = now;
    window.clearTimeout(sayT);
    set({ say: t, sayN: ui.sayN + 1 });
    sayT = window.setTimeout(() => set({ say: "" }), 2600);
  }
  function dropBlob() {
    if (!blob) return;
    URL.revokeObjectURL(ui.url);
    blob = null;
  }

  /* ── 描く ── */

  function paint() {
    if (!ctx || !inkCv) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, inkCv.width, inkCv.height);
    for (const st of strokes) replay(ctx, sc, st);
    for (const st of marks) replay(ctx, sc, st);
  }
  function paintModel() {
    const x = modCv?.getContext("2d");
    if (!x || !modCv) return;
    x.clearRect(0, 0, modCv.width, modCv.height);
    if (getRec().mode === "o") drawGlyphs(x, modCv.width / PW, glyphsOf(model()), "#2b3150", 4);
  }
  function fit() {
    if (!stage || !inkCv || !modCv || !ctx) return;
    const r = stage.getBoundingClientRect();
    if (r.width < 20) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const [w, h] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    if (inkCv.width === w && inkCv.height === h) return;
    release();
    for (const cv of [inkCv, modCv]) [cv.width, cv.height] = [w, h];
    sc = w / PW;
    paint();
    paintModel();
  }

  /* ── 時間（書いている・ふでが うごく あいだだけ） ── */

  function kick() {
    if (raf || document.hidden || (!live && !anim)) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    // ゆびが 止まって いても にじむ ように（止まった 点を 足す）
    if (live && now - live.last >= 45) add(live.x, live.y, now);
    if (anim) stepAnim(dt);
    if (live || anim) raf = window.requestAnimationFrame(loop);
  }
  function add(x: number, y: number, t: number) {
    const s = live;
    if (!s) return;
    const p = s.st.p;
    const tt = Math.round(Math.max(p.length ? p[p.length - 1] : 0, t - s.t0) * 10) / 10;
    const [rx, ry] = [r2(x), r2(y)];
    p.push(rx, ry, tt);
    s.p.feed(rx, ry, tt);
    [s.last, s.x, s.y] = [t, rx, ry];
  }
  function stepAnim(dt: number) {
    const a = anim;
    if (!a || !ctx) return;
    a.el += dt;
    while (anim === a && a.i < a.list.length) {
      const it = a.list[a.i];
      if (a.el < it.at) return;
      if (!a.p) {
        if (a.to === "s") {
          if (L < 0.45) dip(true);
          it.st.ink = L;
        } else ring("swish", 0.3, [0]);
        a.p = pen(ctx, sc, it.st);
        a.j = 0;
      }
      const st = it.st;
      for (; a.j < st.p.length && it.at + st.p[a.j + 2] <= a.el; a.j += 3) a.p.feed(st.p[a.j], st.p[a.j + 1], st.p[a.j + 2]);
      if (a.j < st.p.length) return;
      const d = a.p.end();
      a.p = null;
      a.i++;
      if (a.to === "m") marks.push(st);
      else {
        strokes.push(st);
        L = d.ink;
        set({ n: strokes.length, ink: q(L) });
      }
    }
    if (anim === a) {
      anim = null;
      a.done();
    }
  }
  /** うごきを さいごまで とばす */
  function skip() {
    if (anim) stepAnim(1e9);
  }
  function play(list: Item[], to: "s" | "m", done: () => void) {
    anim = { list, i: 0, j: 0, el: 0, p: null, to, done };
    if (to === "m" && calm()) skip();
    else kick();
  }
  /** 書いて いる 線を はなす・うごきを とばす（ほかの タブ・演出・遠く・大きさが かわる） */
  function release() {
    if (live) up(live.id);
    skip();
  }

  /* ── ゆび・マウス ── */

  // たて よこ 同じ ばいりつ（紙の 形が すこし ちがっても、ゆびの 下に 線が 出る）
  const toU = (e: { clientX: number; clientY: number }, r: DOMRect): [number, number] => [((e.clientX - r.left) / r.width) * PW, ((e.clientY - r.top) / r.width) * PW];
  function down(e: PointerEvent, el: HTMLElement) {
    if (!ctx || ui.phase !== "write" || anim || live || (e.pointerType === "mouse" && e.button !== 0)) return false;
    const rect = el.getBoundingClientRect();
    // ふでの 太さは お手本で かわる（こまかい 字は ほそめ。じゆうには 太ふで）
    const st: Stroke = { p: [], k: r2(rect.width / PW), ink: L, c: getRec().c, s: seed++, ...(getRec().mode === "o" && model().w !== 1 ? { m: model().w } : {}) };
    const [x, y] = toU(e, rect);
    live = { id: e.pointerId, st, p: pen(ctx, sc, st), t0: e.timeStamp, rect, last: e.timeStamp, x, y };
    add(x, y, e.timeStamp);
    kick();
    return true;
  }
  function move(e: PointerEvent) {
    const s = live;
    if (!s || e.pointerId !== s.id) return;
    const evs = e.getCoalescedEvents?.() ?? [];
    for (const ev of evs.length ? evs : [e]) {
      const [x, y] = toU(ev, s.rect);
      add(x, y, ev.timeStamp);
    }
  }
  function up(id: number) {
    const s = live;
    if (!s || id !== s.id) return;
    live = null;
    const d = s.p.end();
    strokes.push(s.st);
    L = d.ink;
    after(d);
  }
  /** 1 本 書いた あと（しろ・ぶんちん・にじいろ） */
  function after(d: Done) {
    set({ n: strokes.length, ink: q(L) });
    if (d.harai) ring("swish", 0.22, [5]);
    if (d.top < 34 || d.len > 170) set({ wob: ui.wob + 1 });
    const cs = new Set(strokes.map((s) => s.c));
    if (!ui.rainbow && [0, 1, 2, 3, 4, 5, 6, 7].every((c) => cs.has(c))) {
      set({ rainbow: true });
      ring("box", 0.3, SCALE, 0.07);
      shiro("にじいろの かきぞめ！", true);
    } else if (d.pool > 12) shiro("じわ〜っと にじんだね");
    else if ((d.harai && d.v > 1100) || d.len > 220) shiro(pick(["わあ、いきおい！", "すっごい 線！", "おお〜！"]));
    else if (L < 0.3 && L + 0.25 > 0.3) shiro("すみが へってきたよ");
  }

  /* ── ボタン ── */

  function dip(auto = false) {
    L = 1;
    set({ ink: 1, dip: ui.dip + 1 });
    ring("pop", 0.3, [-5, 2], 0.07);
    if (auto) return;
    const now = clock();
    taps = [...taps.filter((t) => now - t < 2500), now];
    if (taps.length < 5) return;
    // ないしょ：すずりを たくさん たたくと、すみが はねる
    taps = [];
    set({ splash: ui.splash + 1, inky: true });
    ring("pop", 0.25, [9, 4, 12, 7], 0.06);
    shiro("あっ、ほっぺに すみが…！", true);
    window.clearTimeout(inkyT);
    inkyT = window.setTimeout(() => set({ inky: false }), 5000);
  }
  /** 新しい 紙（入れかえの 見た目つき） */
  function fresh(msg = "") {
    skip();
    strokes = [];
    marks = [];
    paint();
    dropBlob();
    set({ phase: "write", n: 0, grade: 0, msg: "", coins: 0, demo: false, url: "", swap: ui.swap + 1, rainbow: false });
    if (msg) sr(msg);
  }
  function undo() {
    if (ui.phase !== "write" || anim || live || !strokes.length) return;
    L = strokes.pop()?.ink ?? L;
    paint();
    ring("pluck", 0.2, [-5]);
    set({ n: strokes.length, ink: q(L) });
    sr(`1 本 もどしたよ。のこり ${nb(strokes.length, "本")}。`);
  }
  function clear() {
    if (anim || live || (!strokes.length && ui.phase === "write")) return;
    ring("swish", 0.3, [0]);
    fresh("あたらしい 紙に したよ。");
  }
  function go(d: number) {
    if (anim || live) return;
    const at = (getRec().at + d + N * 4) % N;
    saveRec({ at });
    ring("chip", 0.2, [12]);
    fresh(`おてほん ${at + 1}：「${MODELS[at].ch}」（${MODELS[at].yomi}）。`);
    paintModel();
  }
  function setMode(mode: Mode) {
    if (anim || live || getRec().mode === mode) return;
    saveRec({ mode });
    ring("chip", 0.2, [mode === "o" ? 7 : 12]);
    fresh(mode === "o" ? `おてほん。「${model().ch}」を 書こう。` : "じゆうに。すきな 字を 書こう。");
    paintModel();
  }
  function setColor(c: number) {
    if (getRec().hana < 1 || anim || live || ui.phase !== "write") return;
    saveRec({ c });
    L = 1;
    set({ ink: 1, dip: ui.dip + 1 });
    ring("box", 0.3, [c < SUMI ? SCALE[c] : -12]);
    sr(`${INK_NAMES[c]}の すみを つけたよ。`);
  }
  /** しろが お手本を なぞって 見せる（じゆうには、お手本から 1 字 えらんで）。キーボードでも 遊べるように */
  function demo(jit = 2.4, now = false, other = -1) {
    if (ui.phase !== "write" || anim || live || !ctx) return;
    const free = getRec().mode === "j";
    const m = MODELS[other] ?? (free ? pick(MODELS) : model());
    if (strokes.length) fresh();
    const k = r2(stage ? stage.getBoundingClientRect().width / PW : 1.4) || 1.4;
    let at = 300;
    const list = tracesOf(m, jit, rand).map((tr) => {
      const p = walk(tr.p, k, tr.e, jit ? 0.9 + rand() * 0.2 : 1).map((v, i) => (i % 3 === 2 ? Math.round(v) : r2(v)));
      const it = { st: { p, k, ink: 1, c: getRec().c, s: seed++, ...(m.w !== 1 ? { m: m.w } : {}) }, at };
      at += p[p.length - 1] + 260;
      return it;
    });
    dip(true);
    set({ demo: true });
    shiro(free ? `「${m.ch}」を 書いてみるね` : "なぞって みるね", true);
    sr(free ? `しろが「${m.ch}」を 書くよ。` : "しろが おてほんを なぞるよ。");
    play(list, "s", () => {
      set({ demo: false });
      sr("書けたよ。［できた！］を おしてね。");
    });
    if (now) skip();
  }
  function finish() {
    if (ui.phase !== "write" || anim || live || !inkCv) return;
    if (!strokes.length) {
      shiro("紙に 書いてから おしてね", true);
      return sr("紙に 書いてから［できた！］を おしてね。");
    }
    const cells = inkCells(inkCv);
    if (!cells.some(Boolean)) {
      // すみの ない ふでで 書いた（紙が まっしろ）。見えない 線は すてて、すみを つける
      strokes = [];
      set({ n: 0 });
      dip(true);
      shiro("すみを つけたよ。もう いちど 書いてね", true);
      return sr("紙に すみが ついて いませんでした。ふでに すみを つけたので、もう いちど 書いてね。");
    }
    const r = getRec();
    const o = r.mode === "o";
    const j = o ? judge(cells, glyphCells(glyphsOf(model()), 6)) : null;
    const grade = j ? gradeOf(j.s, j.r) : 0;
    const old = r.best[r.at] ?? 0;
    const best = MODELS.map((_, i) => r.best[i] ?? 0);
    if (o) best[r.at] = Math.max(old, grade);
    const coins = o ? Math.max(0, VAL[grade] - VAL[old]) : 0;
    const hana = r.hana + (grade === 3 ? 1 : 0);
    saveRec({ hana, best, sheets: r.sheets + 1 });
    // すみが ほとんど ない ふでで 書いた 線が 多い ときは「すずりで すみを」
    const dry = strokes.filter((s) => s.ink < 0.25).length * 2 >= strokes.length;
    const msg = !j ? pick(WORDS.free) : grade === 3 ? pick(WORDS.hana) : grade === 2 ? pick(WORDS.maru) : dry ? WORDS.dry : WORDS[j.why];
    set({ phase: "mark", grade, demo: false });
    const show = () => {
      set({ phase: "done", msg, coins });
      sr(`${grade ? `${GRADE[grade]}　` : ""}${msg}${coins ? `夢中コイン +${coins}。` : ""}${grade === 3 && hana === 1 ? "いろずみが つかえるように なったよ。" : ""}`);
      if (grade === 3) ring("bell", 0.32, [0, 4, 7, 12], 0.12);
      else if (grade === 2) ring("bell", 0.3, [0, 7], 0.14);
      else ring("box", 0.28, grade ? [7, 4] : [0, 4, 7], 0.12);
      shiro(grade === 3 ? "はなまる！ やったね！" : grade === 2 ? "まる！ いいね！" : grade ? "がんばったね！" : "すてき！", true);
      owe = { track: owe.track + 1, unlock: owe.unlock || hana >= 8, coins: owe.coins + coins };
      window.clearTimeout(payT);
      payT = window.setTimeout(payOut, 800);
    };
    if (!o) return show();
    // 先生の 朱（はなまる・まるは 字の まん中に、ぐるぐるは 右上に）
    const [cx, cy] = grade === 1 ? [PW - 44, 64] : [PW / 2, 182];
    play([{ st: { p: markOf(grade, cx, cy), k: 1.6, ink: 1, c: SHU, s: seed++, m: grade === 2 ? 0.6 : 0.5 }, at: 280 }], "m", show);
  }
  async function kake() {
    if (ui.phase !== "done") return;
    const cv = scrollCanvas((tile ??= paperTile()), (x, s) => {
      for (const st of [...strokes, ...marks]) replay(x, s, st);
    });
    const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
    if (!b || ui.phase !== "done") return;
    dropBlob();
    blob = b;
    ring("pop", 0.4, [-12]);
    ring("bell", 0.28, [12, 19], 0.1);
    set({ phase: "kake", url: URL.createObjectURL(b) });
    sr("かけじくに したよ。しろの はんこつき。［画像で 保存する］で 保存できます。");
  }
  function back() {
    if (ui.phase !== "kake") return;
    dropBlob();
    set({ phase: "done", url: "" });
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => ui,
    /** 章が 近づいたら canvas を つかいはじめる */
    attach(st: HTMLElement, ink: HTMLCanvasElement, mod: HTMLCanvasElement) {
      [stage, inkCv, modCv] = [st, ink, mod];
      ctx = ink.getContext("2d");
      tile ??= paperTile();
      st.style.setProperty("--tile", `url(${tile.toDataURL()})`);
      const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
      ro?.observe(st);
      fit();
      set({ ready: true });
      return () => ro?.disconnect();
    },
    destroy() {
      live = null;
      anim = null;
      window.cancelAnimationFrame(raf);
      raf = 0;
      window.clearTimeout(sayT);
      window.clearTimeout(inkyT);
      dropBlob();
    },
    blob: () => blob,
    release,
    kick,
    down,
    move,
    up,
    dip,
    undo,
    clear,
    go,
    setMode,
    setColor,
    demo,
    finish,
    kake,
    back,
    again() {
      ring("swish", 0.3, [0]);
      fresh("おなじ おてほんで、もう いちど。");
    },
    next() {
      if (getRec().mode === "o") go(1);
      else clear();
    },
    wobble() {
      ring("pluck", 0.3, [-12]);
      set({ wob: ui.wob + 1 });
    },
    dev: DEV
      ? {
          peek: () => ({ ui, rec: getRec(), strokes: strokes.length, inks: strokes.map((s) => r2(s.ink)), marks: marks.length, ink: r2(L), owe: { ...owe }, sc, anim: !!anim, live: !!live, raf: raf > 0 }),
          /** さいごの 線の 点（[x, y, ミリ秒] の ならび）・はやさ（1 秒に 何 px） */
          last() {
            const st = strokes[strokes.length - 1];
            if (!st) return null;
            const p = st.p;
            let len = 0;
            for (let i = 3; i < p.length; i += 3) len += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]);
            return { pts: p.length / 3, ms: p[p.length - 1], len: Math.round(len), pxPerSec: Math.round((len * st.k * 1000) / Math.max(1, p[p.length - 1])), k: st.k };
          },
          /** お手本を すぐ なぞる（jit：てぶれ。0 で ぴったり・other：べつの お手本の 字を 書く） */
          trace(jit = 0, other = -1) {
            demo(jit, true, other);
            return strokes.length;
          },
          ink(v: number) {
            L = Math.max(0, Math.min(1, v));
            set({ ink: q(L) });
          },
          score() {
            if (!inkCv) return null;
            const j = judge(inkCells(inkCv), glyphCells(glyphsOf(model()), 6));
            return { s: r2(j.s), grade: gradeOf(j.s, j.r), why: j.why, r: r2(j.r), p: r2(j.p), q: r2(j.q), f: r2(j.f), raw: r2(j.raw) };
          },
          /** でたらめな 線（n 本） */
          scribble(n = 4) {
            if (!ctx || ui.phase !== "write") return 0;
            for (let i = 0; i < n; i++) {
              const st: Stroke = { p: [], k: 1.4, ink: L, c: getRec().c, s: seed++ };
              let [x, y] = [30 + rand() * 180, 50 + rand() * 260];
              for (let t = 0; t < 600; t += 16) {
                x = Math.max(5, Math.min(235, x + (rand() - 0.5) * 30));
                y = Math.max(5, Math.min(325, y + (rand() - 0.5) * 30));
                st.p.push(r2(x), r2(y), t);
              }
              L = replay(ctx, sc, st).ink;
              strokes.push(st);
            }
            set({ n: strokes.length, ink: q(L) });
            return strokes.length;
          },
          skip,
          /** 1 こまの 重さ（ミリ秒）：ふつうの はやさの 線を n 回 描いて 1 点（＝1 こま）あたり。repaintMs は 紙 ぜんぶを 描き直す 時間 */
          bench(n = 20) {
            if (!ctx) return null;
            const st: Stroke = { p: [], k: 1.4, ink: 1, c: SUMI, s: 7 };
            for (let t = 0, i = 0; t <= 1000; t += 16, i++) st.p.push(40 + i * 2.6, 120 + Math.sin(i / 9) * 60, t);
            const t0 = clock();
            for (let i = 0; i < n; i++) replay(ctx, sc, st);
            const per = (clock() - t0) / n / (st.p.length / 3);
            const t1 = clock();
            paint();
            return { perFrameMs: Math.round(per * 1000) / 1000, repaintMs: Math.round((clock() - t1) * 10) / 10, strokes: strokes.length, sc };
          },
          png() {
            const b = blob;
            if (!b) return Promise.resolve("");
            return new Promise<string>((ok) => {
              const fr = new FileReader();
              fr.onload = () => ok(String(fr.result));
              fr.readAsDataURL(b);
            });
          },
        }
      : null,
  };
}

/* ───── 画面 ───── */

export function SecretKakizome() {
  const rec = useRec();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const modRef = useRef<HTMLCanvasElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const demoRef = useRef<HTMLButtonElement>(null);
  const was = useRef<Phase>("write");
  const m = MODELS[rec.at] ?? MODELS[0];
  const o = rec.mode === "o";

  useEffect(() => {
    const [box, st, ink, mod] = [boxRef.current, stageRef.current, inkRef.current, modRef.current];
    if (!box || !st || !ink || !mod) return;
    let detach: (() => void) | null = null;
    let idle = 0;
    const ready = () => void (detach ??= game.attach(st, ink, mod));
    const soon = () => {
      if (detach || idle) return;
      idle = typeof requestIdleCallback === "function" ? requestIdleCallback(ready, { timeout: 400 }) : window.setTimeout(ready, 60);
    };
    const see = (fn: (e: IntersectionObserverEntry) => void, init: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => fn(es[es.length - 1]), init);
      io.observe(box);
      return io;
    };
    const eyes = [see((e) => void (e.isIntersecting && soon()), { rootMargin: "600px 0px" }), see((e) => void (!e.isIntersecting && game.release()), { threshold: 0 })];
    if (typeof IntersectionObserver === "undefined") soon();
    const off = on((e) => void (e.type === "play" && game.release()));
    const onVis = () => (document.hidden ? game.release() : game.kick());
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", payOut);
    const w = window as unknown as Record<string, unknown>;
    if (DEV) w.__muchuKakizome = { ...game.dev, demo: () => game.demo(), model: (i: number) => game.go(i - getRec().at), mode: game.setMode, finish: game.finish, kake: game.kake };
    return () => {
      for (const io of eyes) io?.disconnect();
      if (idle && typeof cancelIdleCallback === "function") cancelIdleCallback(idle);
      window.clearTimeout(idle);
      off();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", payOut);
      if (DEV) delete w.__muchuKakizome;
      detach?.();
      game.destroy();
      payOut();
    };
  }, [game]);
  useEffect(() => {
    if (!shown) return;
    return () => URL.revokeObjectURL(shown);
  }, [shown]);
  // けっか・かけじく・新しい 紙を 見える 所へ（キーボードの 人には つぎに おす ボタンを えらんでおく）
  useEffect(() => {
    const before = was.current;
    was.current = g.phase;
    const box = boxRef.current;
    if (!box) return;
    const a = document.activeElement;
    const mine = !a || a === document.body || !!box.closest(".hs-kg-game")?.contains(a);
    const see = (el: HTMLElement | null, to: HTMLElement | null | undefined) => {
      el?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
      if (mine) to?.focus({ preventScroll: true });
    };
    if (g.phase === "done") see(resRef.current, resRef.current?.querySelector("button"));
    else if (g.phase === "kake") see(box, saveRef.current);
    else if (g.phase === "write" && (before === "done" || before === "kake")) see(box, demoRef.current);
  }, [g.phase]);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    primeAudio();
    if ((e.target as HTMLElement).closest(".hs-kg-bun")) return game.wobble();
    if (!game.down(e.nativeEvent, e.currentTarget)) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、紙の 上なら 書ける */
    }
  };
  const press = (fn: () => void) => () => {
    primeAudio();
    fn();
  };
  const save = async () => {
    const b = game.blob();
    if (busy || !b) return;
    primeAudio();
    setBusy(true);
    setSaid("");
    try {
      const file = typeof File === "function" ? new File([b], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "白紙かきぞめ" });
          setSaid("画像を、共有の 画面に 出しました。");
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      if (touch) {
        setShown(URL.createObjectURL(b));
        setSaid("画像を 出しました。長押しして 保存してね。");
        return;
      }
      const url = URL.createObjectURL(b);
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.35, [0, 7, 12]);
      setSaid(`画像を 保存しました（${FILE}）。`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setBusy(false);
    }
  };
  const closeShown = () => {
    setShown(null);
    saveRef.current?.focus();
  };

  const write = g.phase === "write";
  const lock = !write || g.demo;
  const best = rec.best[rec.at] ?? 0;
  const color = INKS[rec.c] ?? INKS[SUMI];
  const tip = g.ready && write && !g.n && !g.demo ? (o ? (rec.sheets ? "" : "うすい 字を なぞってね") : "すきな 字を 書いてね") : "";
  const low = g.ready && write && !g.demo && g.ink < 0.3;
  const label = `半紙${o ? `（おてほん「${m.ch}」）` : "（じゆうに）"}。${g.n ? `書いた 線 ${nb(g.n, "本")}。` : "まっしろ。"}${write ? "" : GRADE[g.grade] || "できあがり"}`;

  return (
    <section className="hm-sec hs-kg" aria-labelledby="hs-kg-h">
      <div className="hm-wrap">
        <h2 id="hs-kg-h" className="hm-h2 px-title">
          白紙<wbr />かきぞめ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"ふでに すみを つけて、"}</span>
          <span className="keep">{"白い 紙に 書いてみよう。"}</span>
        </p>

        <div className="hs-kg-game">
          <div ref={boxRef} className={`hs-kg-box is-${g.phase}`}>
            <div className={`hs-kg-hud${o ? "" : " is-free"}`}>
              {o ? (
                <>
                  <button type="button" className="hs-kg-nav" aria-label="まえの おてほん" aria-disabled={lock || undefined} onClick={press(() => void (!lock && game.go(-1)))}>
                    <i aria-hidden="true" />
                  </button>
                  <p className="hs-kg-name">
                    <b lang="ja">{m.ch}</b>
                    <small>
                      <span className="keep">{`${m.yomi}・${rec.at + 1}/${N}`}</span> <span className={`hs-kg-badge is-${best}`}>{BADGE[best]}</span>
                    </small>
                  </p>
                  <button type="button" className="hs-kg-nav is-next" aria-label="つぎの おてほん" aria-disabled={lock || undefined} onClick={press(() => void (!lock && game.go(1)))}>
                    <span aria-hidden="true">つぎ</span>
                    <i aria-hidden="true" />
                  </button>
                </>
              ) : (
                <p className="hs-kg-name">
                  <b>じゆうに</b>
                  <small>すきな 字を 書こう</small>
                </p>
              )}
            </div>
            <div className="hs-kg-desk" hidden={g.phase === "kake"}>
              <div
                ref={stageRef}
                className={`hs-kg-stage${write && !g.demo ? " is-live" : ""}`}
                onPointerDown={onDown}
                onPointerMove={(e) => game.move(e.nativeEvent)}
                onPointerUp={(e) => game.up(e.pointerId)}
                onPointerCancel={(e) => game.up(e.pointerId)}
                onLostPointerCapture={(e) => game.up(e.pointerId)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <canvas ref={modRef} className="hs-kg-model" width={1} height={1} aria-hidden="true" />
                <canvas ref={inkRef} className="hs-kg-ink" width={1} height={1} role="img" aria-label={label} />
                {g.swap > 0 && <span key={g.swap} className="hs-kg-swap" aria-hidden="true" />}
                <span key={`w${g.wob}`} className={`hs-kg-bun${g.wob ? " is-wob" : ""}`} aria-hidden="true" />
                {tip && (
                  <span className="hs-kg-tip" aria-hidden="true">
                    {tip}
                  </span>
                )}
                {g.rainbow && <span className="hs-kg-rainbow" aria-hidden="true" />}
              </div>
              <div className="hs-kg-tools">
                <span className={`hs-kg-fude${g.demo ? " is-up" : ""}`} style={{ "--c": color, "--lv": g.ink } as CSSProperties} aria-hidden="true" />
                <button
                  type="button"
                  className={`hs-kg-suzuri${low ? " is-low" : ""}`}
                  style={{ "--c": color } as CSSProperties}
                  aria-label={`すずり（おすと、ふでに ${INK_NAMES[rec.c] ?? "黒"}の すみが つきます）`}
                  onClick={press(() => game.dip())}
                >
                  <i key={g.dip} className={g.dip ? "is-dip" : undefined} />
                  {low && (
                    <span className="hs-kg-low" aria-hidden="true">
                      すみを つけよう
                    </span>
                  )}
                </button>
                {g.ready && (
                  <span className={`hs-kg-shiro${g.inky ? " is-inky" : ""}${g.say ? " is-up" : ""}`} aria-hidden="true">
                    {g.say && <b key={g.sayN}>{g.say}</b>}
                    <span key={`s${g.sayN}`} className="hs-kg-shiro-in">
                      <DressedShiro size={36} />
                    </span>
                  </span>
                )}
              </div>
            </div>
            {g.phase === "kake" && g.url && (
              // eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL）
              <img className="hs-kg-scroll" src={g.url} alt={`かけじくに した かきぞめ${o ? `「${m.ch}」` : ""}。しろの はんこつき`} />
            )}
            {g.splash > 0 && <span key={g.splash} className="hs-kg-drops" aria-hidden="true" />}
          </div>

          <div className="hs-kg-side">
            {g.phase === "done" || g.phase === "mark" ? (
              <div ref={resRef} className={`hs-kg-res is-${g.grade}`} role="group" aria-labelledby="hs-kg-res-t">
                <p id="hs-kg-res-t" className="hs-kg-res-t">
                  {g.phase === "mark" ? "先生が 見ているよ…" : GRADE[g.grade] || "できあがり！"}
                </p>
                {g.phase === "done" && (
                  <>
                    <p className="hs-kg-res-m">{g.msg}</p>
                    {(g.coins > 0 || (g.grade === 3 && rec.hana === 1)) && (
                      <p className="hs-kg-tags">
                        {g.coins > 0 && <span>{`夢中コイン +${g.coins}`}</span>}
                        {g.grade === 3 && rec.hana === 1 && <span>いろずみが つかえるよ！</span>}
                      </p>
                    )}
                    <div className="hs-kg-res-b">
                      <button type="button" className="hm-btn hm-btn--main" onClick={press(() => void game.kake())}>
                        かざる
                      </button>
                      <button type="button" className="hm-btn" onClick={press(game.next)}>
                        {o ? "つぎの おてほん" : "もう 1\u00a0まい"}
                      </button>
                      {o && (
                        <button type="button" className="hm-btn" onClick={press(game.again)}>
                          もう いちど
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : g.phase === "kake" ? (
              <div className="hs-kg-res is-kake">
                <button ref={saveRef} type="button" className="hm-btn hm-btn--main" onClick={() => void save()} aria-busy={busy}>
                  {busy ? "つくっています…" : "画像で 保存する"}
                </button>
                <p className="hs-kg-res-m" aria-live="polite">
                  {said || (
                    <>
                      <span className="keep">かけじくに したよ。</span>
                      <span className="keep">しろの はんこつき！</span>
                    </>
                  )}
                </p>
                <button type="button" className="hm-btn" onClick={press(game.back)}>
                  もどる
                </button>
              </div>
            ) : (
              <>
                <div className="hs-kg-ctl">
                  <button type="button" className="hm-btn" aria-disabled={lock || !g.n || undefined} onClick={press(game.undo)}>
                    <span className="keep">ひとつ</span>
                    <wbr />
                    <span className="keep">もどす</span>
                  </button>
                  <button type="button" className="hm-btn" aria-disabled={lock || !g.n || undefined} onClick={press(game.clear)}>
                    <span className="keep">かみを</span>
                    <wbr />
                    <span className="keep">かえる</span>
                  </button>
                  <button type="button" className={`hm-btn hm-btn--main${g.n && !g.demo ? " is-call" : ""}`} aria-disabled={g.demo || undefined} onClick={press(game.finish)}>
                    できた！
                  </button>
                </div>
                <div className="hs-kg-modes" role="group" aria-label="書きかた">
                  <button type="button" aria-pressed={o} onClick={press(() => game.setMode("o"))}>
                    おてほん
                  </button>
                  <button type="button" aria-pressed={!o} onClick={press(() => game.setMode("j"))}>
                    じゆうに
                  </button>
                </div>
                <button ref={demoRef} type="button" className="hm-btn hs-kg-demo" aria-disabled={g.demo || undefined} onClick={press(() => game.demo())}>
                  {g.demo ? "しろが 書いているよ…" : o ? "おてほんを なぞる" : "しろに 書いてもらう"}
                </button>
              </>
            )}
            {rec.hana > 0 ? (
              <div className="hs-kg-iro" role="group" aria-label="すみの 色（いろずみ）">
                {[SUMI, 0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
                  <button
                    key={c}
                    type="button"
                    style={{ "--c": INKS[c] } as CSSProperties}
                    aria-pressed={rec.c === c}
                    aria-label={`${INK_NAMES[c]}の すみ`}
                    aria-disabled={lock || undefined}
                    onClick={press(() => void (!lock && game.setColor(c)))}
                  />
                ))}
              </div>
            ) : (
              <p className="hs-kg-teaser">
                <i aria-hidden="true" />
                <span>
                  <span className="keep">はなまるを もらうと、</span>
                  <span className="keep">{"いろずみ（8\u00a0色）が"}</span>
                  <span className="keep">つかえるよ</span>
                </span>
              </p>
            )}
            <p className="hs-kg-stat">
              <span className="keep">{`はなまる ${nb(rec.hana, "こ")}`}</span>
              <span className="keep">{`書いた 紙 ${nb(rec.sheets, "まい")}`}</span>
              {g.ready && (
                <span className="hs-kg-dots" aria-hidden="true">
                  {MODELS.map((x, i) => (
                    <i key={x.ch + i} className={`is-${rec.best[i] ?? 0}${o && i === rec.at ? " is-at" : ""}`} />
                  ))}
                </span>
              )}
            </p>
            <SoundSwitch />
            <p className="hs-kg-note">
              <span className="keep">ゆっくり 書くと ふとく、</span>
              <span className="keep">はやく 書くと ほそく なるよ。</span> <span className="keep">とめて はなすと「とめ」、</span>
              <span className="keep">さっと はなすと「はらい」。</span> <span className="keep">すみが へったら</span>{" "}
              <span className="keep">すずりを おしてね。</span>
            </p>
            <p className="hs-kg-keys">
              <span className="keep">キーボードでは</span> <span className="keep">［{o ? "おてほんを なぞる" : "しろに 書いてもらう"}］で</span>{" "}
              <span className="keep">しろが 書いて 見せるよ</span>
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {g.sr}
        </p>

        {shown && (
          <div className="hs-kg-shown" role="dialog" aria-modal="true" aria-label="保存する 画像" onKeyDown={(e) => void (e.key === "Escape" && closeShown())}>
            <div className="hs-kg-shown-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（blob の URL） */}
              <img src={shown} alt="白紙かきぞめで 作った かけじくの 画像" />
              <p>
                <span className="keep">画像を 長押しして、</span>
                <span className="keep">「写真に 保存」などを えらんでね。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closeShown}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
