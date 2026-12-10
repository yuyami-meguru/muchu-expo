"use client";

/*
 * どこかな？（ひみつのホーム）。v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * にぎやかな ドット絵の なかから、8 つの さがしものを 見つける。絵は secret-dokoka-data.ts（8 つの ばしょと、日づけから 作る「きょうの どこかな？」）
 * - 絵は canvas 1 まい（1 マス 1 点で 1 回 描いて、CSS で 大きく する）。ゆび 1 本で うごかす・2 本で 大きく（1〜3 倍）・［＋］［−］・小さい 地図（おすと そこへ）。
 *   たてに なぞって 絵が その むきに もう うごかない ときは、ページを スクロール する（絵で ページが とまらないように）
 * - パソコンの ホイール：絵を おしたあと（か Ctrl・⌘ を おしながら）だけ 大きさを かえる。もう かわらない ときは ページの スクロールに もどす
 * - さがしものを おすと 8 色の 丸と ひとこと。ちがう ところは「ちがうみたい」だけ（罰は なし。4 びょうに 5 回 まちがえると 1.5 びょう おやすみ）
 * - ［ヒント］（1 まいに 3 回）：見つけていない もの 1 つの あたりに、やわらかい 丸（リストで えらんだ ものが あれば それ）
 * - キーボード：絵の 上で 矢印で わくを うごかし（Shift で ちょっとずつ）、Enter で「ここ！」。＋ − で 大きさ
 * - 8 こ ぜんぶで けっか（じかん・ヒント・スタンプ。ヒントなしは はなまる）
 * - ほうび：さがしものを この ページで 3 こ 見つけて 0.8 秒後（それより 早く 離れるなら そのとき）に きょうのおねがい track("dokoka")（1 回だけ）。
 *   はじめて さがしきった ばしょは addCoins(1)（8 まで）、きょうの どこかな？は その日 はじめて さがしきった とき +2。
 *   8 つの ばしょを ぜんぶ さがしきったら、けっかの札が 出て 0.8 秒後に ひみつ unlock("dokoka")
 * - 記録は その端末だけ（localStorage の muchu-dokoka。{ v: 1, done: { "1"〜"8": 1 できた・2 はなまる }, best: { 番号: 秒 }, day: きょうの どこかな？を
 *   さがしきった日, dayMark: その日の しるし, coinDay: きょうの コインを わたした日, coinN: ばしょの コインの 数, last: さいごに ひらいた ばしょ }）。
 *   読めない・書けない ブラウザでも 遊べる。とちゅうで 見つけた ものは、この 画面の あいだ ばしょごとに のこる
 * - じかんは、画面が かくれている・演出が はじまった・章が 見えない あいだは 止める。ずっと 動く うごき（rAF）は ない
 * - はじめは わくだけ（絵と リストの 絵は、章が 近づいてから 作る）
 * - 確かめる用（手元の画面だけ）：window.__muchuDokoka（peek・open・start・find・all・xy・hint・zoom）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { useDay } from "./secret-day";
import { buildScene, COLOR_NAMES, dailyOf, DYES, H, HEX, nameOf, rowsOf, SCENE_IDS, specOf, THEME_NAMES, toRGBA, W, type Art, type Scene, type Spec, type Target } from "./secret-dokoka-data";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-dokoka.css";

const DEV = process.env.NODE_ENV !== "production";
const ART: Art = SPRITES;
const clock = () => performance.now();
const rand = () => Math.random();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
/** キーボードで えらんだか（:focus-visible を 知らない 古い ブラウザでは false） */
const focusVisible = (el: Element) => {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
};
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;
const DAILY = "d";
const ORDER = [...SCENE_IDS, DAILY];
const HINTS = 3;
const ZMAX = 3;
/** キーボードの わく（画面の px） */
const FRAME = 34;
/** ミリ秒：ぜんぶ 見つけて けっかの札まで・おねがいと ひみつまで・札の ボタンを 押せるまで・ヒントの 丸・おやすみ */
const T = { show: 900, pay: 800, arm: 500, hint: 6500, cool: 1500 };
const MARK = ["未クリア", "できた", "はなまる"] as const;
const GLYPH = ["・", "○", "◎"] as const;
const ARROWS: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };

/* ───── その端末だけの記録（localStorage の muchu-dokoka） ───── */

const KEY = "muchu-dokoka";
type Rec = { v: 1; done: Record<string, number>; best: Record<string, number>; day: string; dayMark: number; coinDay: string; coinN: number; last: string };
const NO_REC: Rec = { v: 1, done: {}, best: {}, day: "", dayMark: 0, coinDay: "", coinN: 0, last: "" };
const int = (x: unknown, hi: number) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= hi ? x : 0);
const dayOf = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
const objOf = (x: unknown) => (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
const perScene = (x: unknown, hi: number) => Object.fromEntries(SCENE_IDS.map((id) => [id, int(objOf(x)[id], hi)]).filter(([, v]) => v));
function readRec(): Rec {
  try {
    const o = objOf(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
    const last = typeof o.last === "string" && ORDER.includes(o.last) ? o.last : "";
    return { v: 1, done: perScene(o.done, 2), best: perScene(o.best, 99_999), day: dayOf(o.day), dayMark: int(o.dayMark, 2), coinDay: dayOf(o.coinDay), coinN: int(o.coinN, SCENE_IDS.length), last };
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

/* ───── 絵（ばしょごとに 1 回だけ 作る）・リストの 小さい 絵 ───── */

const scenes = new Map<string, Scene>();
const specFor = (id: string, day: string): Spec => (id === DAILY ? dailyOf(day) : specOf(id));
const keyOf = (id: string, day: string) => (id === DAILY ? `d:${day}` : id);
function sceneFor(id: string, day: string) {
  let s = scenes.get(keyOf(id, day));
  if (!s) scenes.set(keyOf(id, day), (s = buildScene(specFor(id, day), ART)));
  return s;
}
const titleOf = (id: string) => (id === DAILY ? "きょうの どこかな？" : THEME_NAMES[Number(id) - 1]);
const imgs = new Map<string, string>();
/** 1 字 1 マスの 絵 → CSS の url（色ごとに 1 本の path） */
function imgOf(key: string) {
  let u = imgs.get(key);
  if (!u) {
    const rows = rowsOf(key, ART);
    const by = new Map<string, string>();
    rows.forEach((row, y) => {
      for (let x = 0, n = 1; x < row.length; x += n, n = 1) {
        while (row[x + n] === row[x]) n++;
        const f = HEX[row[x]];
        if (f) by.set(f, `${by.get(f) ?? ""}M${x} ${y}h${n}v1h-${n}z`);
      }
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(...rows.map((r) => r.length))} ${rows.length}" shape-rendering="crispEdges">${[...by].map(([f, d]) => `<path fill="${f}" d="${d}"/>`).join("")}</svg>`;
    imgs.set(key, (u = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`));
  }
  return u;
}
/** 絵の どの あたりか（ヒントの ことば） */
function areaOf(x: number, y: number) {
  const [h, v] = [["左", "", "右"][clamp(Math.floor((x / W) * 3), 0, 2)], ["上", "", "下"][clamp(Math.floor((y / H) * 3), 0, 2)]];
  return h && v ? `${h}${v}` : h ? `${h}がわ` : v ? `${v}の ほう` : "まん中";
}
const timeText = (sec: number) => (sec >= 60 ? `${nb(Math.floor(sec / 60), "ふん")} ${nb(sec % 60, "びょう")}` : nb(sec, "びょう"));
/** この ページで 見つけた 数（ばしょを またいで。3 こで きょうのおねがい） */
const session = { finds: 0, tracked: false };

/* ───── 遊びの中身 ───── */

type Phase = "ready" | "play" | "done";
type Result = { id: string; sec: number; hints: number; mark: number; first: boolean; best: boolean; coins: number; all: boolean };
/** pop：絵の 上の ひとこと（k は さがしもの の 番号。−1 は ちがう。low は 下に 出す）。n を かえて うごきを もう一度 */
type Pop = { t: string; s: string; k: number; n: number; low?: boolean };
type Snap = {
  id: string; day: string; phase: Phase; found: readonly number[]; pick: number; hints: number; hint: { x: number; y: number; r: number; k: number; n: number } | null;
  pop: Pop | null; miss: { x: number; y: number; n: number } | null; res: Result | null; armed: boolean; list: boolean; said: string; ready: boolean;
  zoom: "min" | "mid" | "max"; kb: { x: number; y: number } | null; cool: boolean; n: number;
};
/** ばしょごとの とちゅう（acc：かかった ミリ秒・run：はかりはじめた 時刻・on：はじめた） */
type Work = { found: number[]; hints: number; acc: number; run: number; on: boolean; done: boolean };
/** ゆび・マウス（tap：おしただけ・pan：うごかす・pinch：2 本で 大きさ・page：ページを スクロール）。lx ly は さいごの 画面の 座標 */
type Gesture = { kind: "tap" | "pan" | "pinch" | "page"; x0: number; y0: number; lx: number; ly: number; d0: number; z0: number; wx: number; wy: number; touch: boolean };

function createGame() {
  const subs = new Set<() => void>();
  const work = new Map<string, Work>();
  const owe = { track: false, unlock: false };
  const el = { view: null as HTMLDivElement | null, layer: null as HTMLElement | null, cv: null as HTMLCanvasElement | null, mini: null as HTMLCanvasElement | null, frame: null as HTMLElement | null };
  /** 絵の 見え方（z：大きさ・tx ty：ずらし・w h：わくの 大きさ・base：1 倍で わくを うめる 大きさ） */
  const v = { z: 1, tx: 0, ty: 0, w: 0, h: 0, base: 1 };
  const pts = new Map<number, [number, number]>();
  let gs: Gesture | null = null;
  let [misses, coolUntil, seen, painted] = [[] as number[], 0, true, ""];
  let [showT, payT, armT, trackT, hintT, animT, coolT] = [0, 0, 0, 0, 0, 0, 0];

  const fresh = (): Work => ({ found: [], hints: 0, acc: 0, run: 0, on: false, done: false });
  function snapOf(id: string, prev?: Snap, again = false): Snap {
    const day = id === DAILY ? todayKey() : "";
    let w = work.get(keyOf(id, day));
    if (!w || w.done || again) work.set(keyOf(id, day), (w = fresh()));
    const said = prev ? `${titleOf(id)}。さがしもの ${nb(8, "こ")}。` : "";
    return { id, day, phase: w.on ? "play" : "ready", found: w.found, pick: -1, hints: w.hints, hint: null, pop: null, miss: null, res: null, armed: false, list: false, said, ready: prev?.ready ?? false, zoom: "min", kb: null, cool: false, n: prev?.n ?? 0 };
  }
  const firstId = () => (typeof window === "undefined" ? "" : getRec().last) || SCENE_IDS[0];
  let snap = snapOf(firstId());
  const cur = () => work.get(keyOf(snap.id, snap.day));
  const set = (p: Partial<Snap>) => {
    snap = { ...snap, ...p };
    const w = cur();
    if (w) [w.found, w.hints] = [[...snap.found], snap.hints];
    for (const f of subs) f();
  };
  const say = (t: string) => set({ said: snap.said === t ? `${t} ` : t });
  const keys = () => specFor(snap.id, snap.day).keys;
  const scene = () => (snap.ready ? sceneFor(snap.id, snap.day) : null);
  const target = (k: number): Target | undefined => scene()?.targets.find((t) => t.key === keys()[k]);
  const popN = () => snap.n + 1;
  /** ひとことを 下に 出すか（その 点が わくの 上の ほうに 見えている とき） */
  const lowAt = (wy: number) => wy * sNow() + v.ty < v.h * 0.5;

  /* ── じかん（画面が かくれている・章が 見えない あいだは 止める） ── */
  function begin() {
    const w = cur();
    if (w?.on && !w.done && !w.run && !document.hidden && seen) w.run = clock();
  }
  function pause() {
    const w = cur();
    if (w?.run) [w.acc, w.run] = [w.acc + clock() - w.run, 0];
  }
  const onVis = () => (document.hidden ? pause() : begin());

  /* ── 見え方（大きさと ずらし。React を とおさず、要素に じかに 書く） ── */
  const sNow = () => v.base * v.z;
  function apply(anim = false) {
    const { layer, frame } = el;
    if (!layer) return;
    const s = sNow();
    v.tx = W * s <= v.w ? (v.w - W * s) / 2 : clamp(v.tx, v.w - W * s, 0);
    v.ty = H * s <= v.h ? (v.h - H * s) / 2 : clamp(v.ty, v.h - H * s, 0);
    if (anim && !calm()) {
      layer.classList.add("is-anim");
      frame?.classList.add("is-anim");
      window.clearTimeout(animT);
      animT = window.setTimeout(() => (layer.classList.remove("is-anim"), frame?.classList.remove("is-anim")), 300);
    }
    Object.assign(layer.style, { width: `${W * s}px`, height: `${H * s}px`, translate: `${v.tx}px ${v.ty}px` });
    if (frame) Object.assign(frame.style, { left: `${(-v.tx / s / W) * 100}%`, top: `${(-v.ty / s / H) * 100}%`, width: `${(v.w / s / W) * 100}%`, height: `${(v.h / s / H) * 100}%` });
    const zoom = v.z <= 1.001 ? "min" : v.z >= ZMAX - 0.001 ? "max" : "mid";
    if (zoom !== snap.zoom) set({ zoom });
  }
  /** わくの 大きさが かわった（まん中の 点は そのまま） */
  function measure() {
    const view = el.view;
    // かくれている（ばしょを えらぶ 札を ひらいている）ときは、はからない（見え方を そのまま のこす）
    if (!view?.clientWidth) return;
    const [cx, cy] = v.w ? [(v.w / 2 - v.tx) / sNow(), (v.h / 2 - v.ty) / sNow()] : [W / 2, H / 2];
    [v.w, v.h] = [view.clientWidth, view.clientHeight];
    v.base = Math.max(v.w / W, v.h / H) || 1;
    center(cx, cy, false);
  }
  function center(wx: number, wy: number, anim = true) {
    [v.tx, v.ty] = [v.w / 2 - wx * sNow(), v.h / 2 - wy * sNow()];
    apply(anim);
  }
  /** 大きさを かえる（わくの 中の 点 px, py が うごかないように） */
  function zoomTo(z: number, px = v.w / 2, py = v.h / 2, anim = false) {
    const [wx, wy] = [(px - v.tx) / sNow(), (py - v.ty) / sNow()];
    v.z = clamp(z, 1, ZMAX);
    [v.tx, v.ty] = [px - wx * sNow(), py - wy * sNow()];
    apply(anim);
  }
  function zoomBy(f: number) {
    if (snap.phase === "ready") return;
    const k = snap.kb;
    zoomTo(v.z * f, k ? k.x * sNow() + v.tx : undefined, k ? k.y * sNow() + v.ty : undefined, true);
    ring("pop", 0.06, [f > 1 ? 7 : 0]);
  }

  /* ── 絵を 描く（ばしょが かわったとき・章が 近づいたとき） ── */
  function paint() {
    const [sc, cv] = [scene(), el.cv];
    if (!sc || !cv || painted === keyOf(snap.id, snap.day)) return;
    painted = keyOf(snap.id, snap.day);
    cv.getContext("2d")?.putImageData(new ImageData(toRGBA(sc.px), W, H), 0, 0);
    const m = el.mini;
    const g = m?.getContext("2d");
    if (m && g) {
      g.imageSmoothingEnabled = true;
      g.clearRect(0, 0, m.width, m.height);
      g.drawImage(cv, 0, 0, m.width, m.height);
    }
  }

  /* ── さがす ── */
  function start() {
    const w = cur();
    if (snap.phase !== "ready" || !w) return;
    w.on = true;
    begin();
    ring("swish", 0.12, [0]);
    ring("bell", 0.16, [7, 12], 0.08, 0.1);
    set({ phase: "play" });
    say(`${titleOf(snap.id)}。さがしもの ${nb(8, "こ")}。絵は ひっぱると うごくよ。＋ や 2\u00a0本の ゆびで 大きく なるよ。`);
  }
  function find(wx: number, wy: number, tol: number) {
    const sc = scene();
    if (!sc || snap.phase !== "play" || clock() < coolUntil) return;
    begin();
    const own = sc.own[clamp(Math.floor(wy), 0, H - 1) * W + clamp(Math.floor(wx), 0, W - 1)];
    const dist = (t: Target) => (t.obj === own ? -1 : Math.hypot(Math.max(t.x0 - wx, 0, wx - t.x1 - 1), Math.max(t.y0 - wy, 0, wy - t.y1 - 1)));
    let [best, bd] = [-1, Infinity];
    keys().forEach((_, k) => {
      const t = target(k);
      const d = t && !snap.found.includes(k) ? dist(t) : Infinity;
      if (d <= tol && d < bd) [best, bd] = [k, d];
    });
    if (best >= 0) return hit(best);
    const again = snap.found.find((k) => {
      const t = target(k);
      return t && dist(t) <= tol;
    });
    if (again !== undefined) return show(again);
    miss(wx, wy);
  }
  function hit(k: number) {
    const t = target(k);
    if (!t) return;
    const found = [...snap.found, k];
    const n = found.length;
    ring("bell", 0.3, [SCALE[(n - 1) % 8]]);
    ring("pop", 0.1, [12 + SCALE[(n - 1) % 8]], 0, 0.06);
    if (++session.finds >= 3 && !session.tracked) {
      [session.tracked, owe.track] = [true, true];
      trackT = window.setTimeout(payTrack, T.pay);
    }
    set({ found, pick: snap.pick === k ? -1 : snap.pick, hint: snap.hint?.k === k ? null : snap.hint, miss: null, pop: { t: `${t.name}、みーつけた！`, s: t.note, k, n: popN(), low: lowAt(t.cy) }, n: popN() });
    say(`${t.name}、みーつけた！ ${t.note}${n < 8 ? ` のこり ${nb(8 - n, "こ")}。` : ""}`);
    if (n >= keys().length) complete();
  }
  /** 見つけた ものを もう一度（ひとことを 出す） */
  function show(k: number) {
    const t = target(k);
    if (t) set({ pop: { t: `${t.name}は ここだよ。`, s: t.note, k, n: popN(), low: lowAt(t.cy) }, n: popN() });
  }
  function miss(wx: number, wy: number) {
    const now = clock();
    misses = [...misses.filter((t) => now - t < 4000), now];
    if (misses.length >= 5) {
      [misses, coolUntil] = [[], now + T.cool];
      ring("pluck", 0.08, [-19]);
      set({ cool: true, miss: null, pop: { t: "ゆっくり さがしてね", s: "ちょっと ひと休み。", k: -1, n: popN() }, n: popN() });
      say("ゆっくり さがしてね。");
      window.clearTimeout(coolT);
      coolT = window.setTimeout(() => set({ cool: false }), T.cool);
      return;
    }
    ring("pluck", 0.07, [-17]);
    set({ miss: { x: wx, y: wy, n: popN() }, pop: { t: "ちがうみたい", s: "", k: -1, n: popN(), low: lowAt(wy) }, n: popN() });
    say("ちがうみたい。");
  }
  function hint() {
    const sc = scene();
    if (!sc || snap.phase !== "play" || snap.hints >= HINTS) return;
    begin();
    const k = snap.pick >= 0 && !snap.found.includes(snap.pick) ? snap.pick : keys().findIndex((_, i) => !snap.found.includes(i));
    const t = target(k);
    if (!t) return;
    // 丸の まん中は、わざと 少し ずらす（さがしものは かならず 丸の 中）
    const r = 30;
    const room = Math.max(0, r - Math.max(t.x1 - t.x0, t.y1 - t.y0) / 2 - 3);
    const [x, y] = [t.cx + (rand() * 2 - 1) * room * 0.7, t.cy + (rand() * 2 - 1) * room * 0.7];
    ring("bell", 0.2, [12, 19], 0.08);
    set({ hints: snap.hints + 1, hint: { x, y, r, k, n: popN() }, pick: k, n: popN() });
    v.z = Math.min(v.z, Math.max(1, (Math.min(v.w, v.h) * 0.8) / (2 * r) / v.base));
    center(x, y, true);
    say(`ヒント：${t.name}は、絵の ${areaOf(t.cx, t.cy)}の あたり。ヒントは のこり ${nb(HINTS - snap.hints, "回")}。`);
    window.clearTimeout(hintT);
    hintT = window.setTimeout(() => set({ hint: null }), T.hint);
  }

  /* ── ぜんぶ 見つけた：記録と コインは すぐ。けっかの札は 少しあと、ひみつは その 0.8 秒後 ── */
  function complete() {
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
      res = { id, sec, hints: snap.hints, mark, first: today && !prev, best: false, coins: pay ? 2 : 0, all: false };
      if (today) saveRec({ day, dayMark: Math.max(prev, mark), coinDay: pay ? day : rec.coinDay });
    } else {
      const [prev, was] = [rec.done[id] ?? 0, rec.best[id] ?? 0];
      const pay = !prev && rec.coinN < SCENE_IDS.length;
      const done = { ...rec.done, [id]: Math.max(prev, mark) };
      const all = SCENE_IDS.every((x) => done[x]);
      res = { id, sec, hints: snap.hints, mark, first: !prev, best: was > 0 && sec < was, coins: pay ? 1 : 0, all: all && !SCENE_IDS.every((x) => rec.done[x]) };
      saveRec({ done, best: { ...rec.best, [id]: was ? Math.min(was, sec) : sec }, coinN: rec.coinN + (pay ? 1 : 0) });
      owe.unlock = all;
    }
    if (res.coins) addCoins(res.coins);
    ring("box", 0.34, [0, 4, 7, 12], 0.09, 0.2);
    ring("bell", 0.26, [12, 16, 19], 0, 0.7);
    set({ phase: "done", pick: -1, kb: null, hint: null, miss: null });
    window.clearTimeout(showT);
    showT = window.setTimeout(
      () => {
        set({ res, armed: false, said: `ぜんぶ みつけた！ ${MARK[mark]}。じかん ${timeText(sec)}、ヒント ${nb(res.hints, "回")}。${res.coins ? `コイン +${res.coins}。` : ""}${res.all ? "8\u00a0つの ばしょを ぜんぶ さがしきった！" : ""}` });
        payT = window.setTimeout(payOut, T.pay);
        armT = window.setTimeout(() => set({ armed: true }), T.arm);
      },
      calm() ? 0 : T.show,
    );
  }
  function payTrack() {
    window.clearTimeout(trackT);
    if (owe.track) track("dokoka");
    owe.track = false;
  }
  function payOut() {
    window.clearTimeout(payT);
    payTrack();
    if (owe.unlock) unlock("dokoka");
    owe.unlock = false;
  }
  function stopAll() {
    payOut();
    pause();
    [showT, payT, armT, hintT, coolT].forEach(window.clearTimeout);
    [gs, coolUntil] = [null, 0];
    pts.clear();
  }
  function open(id: string, again = false) {
    stopAll();
    set(snapOf(id, snap, again));
    saveRec({ last: id });
    v.z = 1;
    center(W / 2, H / 2, false);
    paint();
    begin();
  }

  /* ── ゆびと マウス ── */
  const local = (x: number, y: number) => {
    const r = el.view?.getBoundingClientRect();
    return r ? [x - r.left, y - r.top] : [x, y];
  };
  function pinchStart() {
    const [a, b] = [...pts.values()];
    const [mx, my] = local((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    gs = { kind: "pinch", x0: 0, y0: 0, lx: 0, ly: 0, d0: Math.max(12, Math.hypot(a[0] - b[0], a[1] - b[1])), z0: v.z, wx: (mx - v.tx) / sNow(), wy: (my - v.ty) / sNow(), touch: true };
  }
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (snap.phase !== "play" || (e.pointerType === "mouse" && e.button !== 0)) return;
    primeAudio();
    begin();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* とらえられなくても、そのまま */
    }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) gs = { kind: "tap", x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, d0: 0, z0: v.z, wx: 0, wy: 0, touch: e.pointerType !== "mouse" };
    else if (pts.size === 2) pinchStart();
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (!gs || !pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (gs.kind === "pinch") {
      if (pts.size < 2) return;
      const [a, b] = [...pts.values()];
      const [mx, my] = local((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      v.z = clamp((gs.z0 * Math.hypot(a[0] - b[0], a[1] - b[1])) / gs.d0, 1, ZMAX);
      [v.tx, v.ty] = [mx - gs.wx * sNow(), my - gs.wy * sNow()];
      return apply();
    }
    if (gs.kind === "tap") {
      const [mx, my] = [e.clientX - gs.x0, e.clientY - gs.y0];
      if (Math.hypot(mx, my) < (gs.touch ? 10 : 5)) return;
      // たてに なぞって、絵が その むきに もう うごかない ときは、ページの スクロール
      const canY = my > 0 ? v.ty < -0.5 : v.ty > v.h - H * sNow() + 0.5;
      gs.kind = gs.touch && Math.abs(my) > Math.abs(mx) * 1.3 && !canY ? "page" : "pan";
      [gs.lx, gs.ly] = [gs.x0, gs.y0];
    }
    const [dx, dy] = [e.clientX - gs.lx, e.clientY - gs.ly];
    [gs.lx, gs.ly] = [e.clientX, e.clientY];
    if (gs.kind === "page") return window.scrollBy(0, -dy);
    [v.tx, v.ty] = [v.tx + dx, v.ty + dy];
    apply();
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    const g = gs;
    if (g?.kind === "tap" && e.type === "pointerup") {
      const [x, y] = local(e.clientX, e.clientY);
      find((x - v.tx) / sNow(), (y - v.ty) / sNow(), (g.touch ? 14 : 6) / sNow());
    }
    const rest = [...pts.values()][0];
    gs = rest && g?.kind === "pinch" ? { ...g, kind: "pan", lx: rest[0], ly: rest[1] } : pts.size ? gs : null;
  }
  /** ホイール：Ctrl・⌘ を おしながら か、絵を おしたあとだけ。もう かわらない ときは ページの スクロールに もどす */
  function wheel(e: WheelEvent) {
    if (snap.phase === "ready" || !el.view) return;
    const mod = e.ctrlKey || e.metaKey;
    if (!mod && document.activeElement !== el.view) return;
    // トラックパッドの ピンチ（Ctrl つき）は こまかく、マウスの 1 目もりは 1.5 倍まで
    const z = clamp(v.z * clamp(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.002)), 1 / 1.5, 1.5), 1, ZMAX);
    if (Math.abs(z - v.z) < 1e-3 && !mod) return;
    e.preventDefault();
    const [x, y] = local(e.clientX, e.clientY);
    zoomTo(z, x, y);
  }

  /* ── キーボード：わくを うごかして Enter ── */
  function onKey(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (snap.phase !== "play" || e.altKey || e.ctrlKey || e.metaKey) return false;
    const s = sNow();
    const kb = snap.kb ?? { x: (v.w / 2 - v.tx) / s, y: (v.h / 2 - v.ty) / s };
    const a = ARROWS[e.key];
    if (a) {
      const st = (e.shiftKey ? 6 : 26) / s;
      const p = { x: clamp(kb.x + a[0] * st, 0, W), y: clamp(kb.y + a[1] * st, 0, H) };
      const [px, py] = [p.x * s + v.tx, p.y * s + v.ty];
      v.tx += px < FRAME ? FRAME - px : px > v.w - FRAME ? v.w - FRAME - px : 0;
      v.ty += py < FRAME ? FRAME - py : py > v.h - FRAME ? v.h - FRAME - py : 0;
      apply();
      set({ kb: p });
      return true;
    }
    if (e.key === "Enter" || e.key === " ") {
      if (!snap.kb) set({ kb });
      else find(kb.x, kb.y, FRAME / 2 / s);
      return true;
    }
    if (e.key === "+" || e.key === "=" || e.key === "-") return zoomBy(e.key === "-" ? 1 / 1.5 : 1.5), true;
    if (e.key === "Escape" && snap.kb) return set({ kb: null }), true;
    return false;
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => snap,
    /** 要素を つなぐ（canvas が かわったら 描きなおす） */
    bind(k: "layer" | "cv" | "mini" | "frame", x: HTMLElement | null) {
      Object.assign(el, { [k]: x });
      if (k === "cv" || k === "mini") painted = "";
      if (x) {
        if (k === "layer" || k === "frame") apply();
        else paint();
      }
    },
    attach(view: HTMLDivElement) {
      el.view = view;
      measure();
      const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
      ro?.observe(view);
      view.addEventListener("wheel", wheel, { passive: false });
      document.addEventListener("visibilitychange", onVis);
      window.addEventListener("pagehide", payOut);
      const off = on((e) => void (e.type === "play" && pause()));
      return () => {
        stopAll();
        off();
        ro?.disconnect();
        view.removeEventListener("wheel", wheel);
        document.removeEventListener("visibilitychange", onVis);
        window.removeEventListener("pagehide", payOut);
        el.view = null;
      };
    },
    /** 章が 近づいた：絵を 作って 描く */
    near() {
      if (!snap.ready) set({ ready: true });
      paint();
    },
    /** 章が 見える・見えない（見えない あいだは じかんを 止める） */
    seen(vis: boolean) {
      seen = vis;
      if (vis) begin();
      else pause();
    },
    open,
    step: (d: number) => open(ORDER[(ORDER.indexOf(snap.id) + d + ORDER.length) % ORDER.length]),
    /** つぎへ：8 の つぎは きょうの どこかな？、その つぎは さがしきって いない いちばん 前の ばしょ */
    next() {
      const rec = getRec();
      open(snap.id === SCENE_IDS[SCENE_IDS.length - 1] ? DAILY : snap.id === DAILY ? (SCENE_IDS.find((id) => !rec.done[id]) ?? SCENE_IDS[0]) : ORDER[ORDER.indexOf(snap.id) + 1]);
    },
    list: (vis: boolean) => set({ list: vis }),
    start,
    hint,
    zoomBy,
    /** リストの さがしもの を おした（見つけた ものなら、その ばしょへ） */
    pick(k: number) {
      const t = target(k);
      if (snap.found.includes(k) && t) return center(t.cx, t.cy), show(k);
      const off = snap.pick === k;
      set({ pick: off ? -1 : k, pop: off ? null : { t: `${nameOf(keys()[k])}を さがそう！`, s: "", k, n: popN() }, n: popN() });
    },
    /** 小さい 地図を おした：そこを まん中に */
    mini(e: ReactPointerEvent<HTMLElement>) {
      if (snap.phase === "ready") return;
      const r = e.currentTarget.getBoundingClientRect();
      center(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H);
    },
    /** 絵に キーボードで きた：わくを まん中に 出す */
    focus(view: Element) {
      if (focusVisible(view) && snap.phase === "play" && !snap.kb) set({ kb: { x: (v.w / 2 - v.tx) / sNow(), y: (v.h / 2 - v.ty) / sNow() } });
    },
    down,
    move,
    up,
    onKey,
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ ...snap, view: { ...v }, work: cur(), owe: { ...owe }, rec: getRec(), session: { ...session }, targets: scene()?.targets, gs, pts: pts.size, cool: coolUntil - clock() }),
          find: (k: number) => !!target(k) && (find(target(k)?.cx ?? 0, target(k)?.cy ?? 0, 1), true),
          all: () => keys().forEach((_, k) => snap.found.includes(k) || find(target(k)?.cx ?? -9, target(k)?.cy ?? -9, 1)),
          /** さがしもの k の まん中の 画面の 座標（見えるように まん中へ。本物の ゆび・マウスで 押す用） */
          xy(k: number, go = true) {
            const t = target(k);
            if (t && go) {
              el.view?.scrollIntoView({ block: "center" });
              center(t.cx, t.cy, false);
            }
            const r = el.view?.getBoundingClientRect();
            return t && r ? [r.left + t.cx * sNow() + v.tx, r.top + t.cy * sNow() + v.ty] : null;
          },
          zoom: (z: number) => zoomTo(z),
        }
      : null,
  };
}

/* ───── 画面 ───── */

/** 名前を 字の まとまりで（空白で わけて、それぞれ 折り返さない。あいだの 空白は のこす） */
const keepWords = (t: string) => t.split(" ").flatMap((w, i) => [i ? " " : "", <span key={i} className="keep">{w}</span>]);

/** リストの 名前（バンダナの 子は みじかく。長い ことばは | の ところで 折れる。n は いちばん 長い まとまりの 字の 数＝字の 大きさを きめる） */
const WBR: Readonly<Record<string, string>> = { しょうぼうしゃ: "しょうぼう|しゃ", とうもろこし: "とうもろ|こし", チューリップ: "チュー|リップ", かみひこうき: "かみ|ひこうき", クリスマスツリー: "クリスマス|ツリー", むぎわらぼうし: "むぎわら|ぼうし" };
function itemName(key: string) {
  const words = (/^kid\d$/.test(key) ? `${COLOR_NAMES[Number(key[3])]} バンダナ` : nameOf(key)).split(" ").map((w) => (WBR[w] ?? w).split("|"));
  const n = Math.max(...words.flat().map((p) => [...p].length));
  return { n, el: words.flatMap((w, i) => [i ? " " : "", <span key={i} className="keep">{w.flatMap((p, j) => [j ? <wbr key={j} /> : "", p])}</span>]) };
}

export function SecretDokoka() {
  const rec = useRec();
  const today = useDay();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const [[layerRef, cvRef, miniRef, frameRef]] = useState(() => [
    (x: HTMLDivElement | null) => game.bind("layer", x),
    (x: HTMLCanvasElement | null) => game.bind("cv", x),
    (x: HTMLCanvasElement | null) => game.bind("mini", x),
    (x: HTMLElement | null) => game.bind("frame", x),
  ] as const);
  const viewRef = useRef<HTMLDivElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const detach = game.attach(el);
    // 章が 近づいたら（手が あいたときに）絵を 作る。見えない あいだは じかんを 止める
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(game.near, { timeout: 400 }) : setTimeout(game.near, 60));
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => es[es.length - 1].isIntersecting && soon(), { rootMargin: "600px 0px" });
    const io2 = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => game.seen(es[es.length - 1].isIntersecting));
    io?.observe(el);
    io2?.observe(el);
    if (!io) game.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuDokoka = { ...game.dev, open: game.open, start: game.start, hint: game.hint, next: game.next, near: game.near };
    return () => {
      io?.disconnect();
      io2?.disconnect();
      if (DEV) delete wnd.__muchuDokoka;
      detach();
    };
  }, [game]);

  // けっかの札が出たら、見える所へ（キーボードで あそんでいた人には［つぎへ］を えらんでおく）
  useEffect(() => {
    const el = resRef.current;
    if (!g.res || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    const a = document.activeElement;
    if (!a || a === document.body || el.closest(".hs-dk-game")?.contains(a)) el.querySelector("button")?.focus({ preventScroll: true });
  }, [g.res]);

  const spec = specFor(g.id, g.day);
  const sc = g.ready ? sceneFor(g.id, g.day) : null;
  const tOf = (k: number) => sc?.targets.find((t) => t.key === spec.keys[k]);
  const own = (id: string) => (id === DAILY ? (today && rec.day === today ? rec.dayMark : 0) : (rec.done[id] ?? 0));
  const play = g.phase === "play";
  const r = g.res;
  const mine = own(g.id);
  const left = HINTS - g.hints;
  const cleared = SCENE_IDS.filter((id) => rec.done[id]).length;
  const where = g.id === DAILY ? THEME_NAMES[spec.theme] : "";
  const press = (f: () => void) => () => (primeAudio(), f());
  /** ばしょを かえる（キーで えらんだら、ボタンが きえるので 名前を えらんでおく） */
  const choose = (f: () => void) => (e: { detail: number }) => {
    primeAudio();
    f();
    if (e.detail === 0 && !game.get().res) nameRef.current?.focus();
  };
  const at = (x: number, y: number, extra?: Record<string, string | number>) => ({ "--x": x, "--y": y, ...extra }) as CSSProperties;

  return (
    <section className="hm-sec hs-dk" aria-labelledby="hs-dk-h">
      <div className="hm-wrap">
        <h2 id="hs-dk-h" className="hm-h2 px-title">
          どこかな？
        </h2>
        <p className="hm-lead">
          <span className="keep">{"にぎやかな 絵の なかから、"}</span>
          <span className="keep">{"さがしものを 見つけよう。"}</span>
        </p>

        <div className="hs-dk-game">
          <div className="hs-dk-card">
            <div className="hs-dk-hud">
              <button type="button" className="hs-dk-nav" aria-label="まえの ばしょ" onClick={choose(() => game.step(-1))}>
                <i aria-hidden="true" />
              </button>
              <button ref={nameRef} type="button" className="hs-dk-name" aria-expanded={g.list} onClick={() => game.list(!g.list)}>
                <b>
                  {keepWords(titleOf(g.id))}
                  {where && <small className="keep">{`（${where}）`}</small>}
                </b>
                <small>
                  <span aria-hidden="true">{`${play ? `みつけた ${g.found.length} / 8` : mine ? `${GLYPH[mine]} ${MARK[mine]}` : g.id === DAILY ? "日がわり" : MARK[0]} ・ えらぶ ▾`}</span>
                  <span className="sr-only">{`${play ? `みつけた ${nb(g.found.length, "こ")}` : MARK[mine]}。ばしょを えらぶ`}</span>
                </small>
              </button>
              <button type="button" className="hs-dk-nav is-next" aria-label="つぎの ばしょ" onClick={choose(() => game.step(1))}>
                <i aria-hidden="true" />
              </button>
            </div>

            {g.list && (
              <div className="hs-dk-list">
                <button type="button" className="hs-dk-daily" aria-pressed={g.id === DAILY} onClick={choose(() => game.open(DAILY))}>
                  <b>きょうの どこかな？</b>
                  <small>{`${today ? THEME_NAMES[dailyOf(today).theme] : ""} ・ ${own(DAILY) ? `${GLYPH[own(DAILY)]} ${MARK[own(DAILY)]}` : "日がわり（だれでも おなじ 絵）"}`}</small>
                </button>
                <div className="hs-dk-ids">
                  {SCENE_IDS.map((id, i) => (
                    <button key={id} type="button" aria-pressed={id === g.id} aria-label={`${THEME_NAMES[i]}、${MARK[own(id)]}`} onClick={choose(() => game.open(id))}>
                      <b aria-hidden="true">{keepWords(THEME_NAMES[i])}</b>
                      <small aria-hidden="true" className={own(id) ? undefined : "is-none"}>
                        {`${GLYPH[own(id)]}${rec.best[id] ? ` ${timeText(rec.best[id])}` : ""}`}
                      </small>
                    </button>
                  ))}
                </div>
                <p className="hs-dk-count">{`さがしきった ばしょ ${cleared} / 8`}</p>
              </div>
            )}

            <div
              ref={viewRef}
              className={`hs-dk-stage is-${g.phase}${g.cool ? " is-cool" : ""}`}
              hidden={g.list}
              tabIndex={0}
              role="group"
              aria-label={`${titleOf(g.id)}の 絵。矢印キーで わくを うごかして、Enter で さがす。＋ と − で 大きさ`}
              onPointerDown={game.down}
              onPointerMove={game.move}
              onPointerUp={game.up}
              onPointerCancel={game.up}
              onLostPointerCapture={game.up}
              onKeyDown={(e) => game.onKey(e) && e.preventDefault()}
              onFocus={(e) => e.target === e.currentTarget && game.focus(e.currentTarget)}
            >
              <div ref={layerRef} className="hs-dk-layer">
                <canvas ref={cvRef} className="hs-dk-cv" width={W} height={H} />
                {g.found.map((k, n) => {
                  const t = tOf(k);
                  return t && <i key={k} className="hs-dk-ring" style={at(t.cx, t.cy, { "--d": Math.max(t.x1 - t.x0, t.y1 - t.y0) + 10, "--c": DYES[n % 8], "--k": n })} />;
                })}
                {g.hint && <i key={g.hint.n} className="hs-dk-hint" style={at(g.hint.x, g.hint.y, { "--d": g.hint.r * 2 })} />}
                {g.miss && <i key={g.miss.n} className="hs-dk-miss" style={at(g.miss.x, g.miss.y)} />}
                {g.kb && <i className="hs-dk-kb" style={at(g.kb.x, g.kb.y, { "--f": `${FRAME}px` })} />}
              </div>
              {g.pop && (
                <p key={g.pop.n} className={`hs-dk-pop${g.pop.k < 0 ? " is-soft" : ""}${g.pop.low ? " is-low" : ""}`} aria-hidden="true">
                  {g.pop.k >= 0 && <i style={{ "--img": imgOf(spec.keys[g.pop.k]) } as CSSProperties} />}
                  <span>
                    <b>{g.pop.t}</b>
                    {g.pop.s && <small>{g.pop.s}</small>}
                  </span>
                </p>
              )}
              {g.phase === "ready" && (
                <div className="hs-dk-veil" onClick={() => (primeAudio(), game.start())}>
                  <p className="hs-dk-veil-t px-title">{keepWords(where ? `きょうは ${where}` : titleOf(g.id))}</p>
                  <p className="hs-dk-veil-s">
                    <span className="keep">{`さがしものは ${nb(8, "こ")}。`}</span>
                    <span className="keep">絵は ひっぱると うごくよ。</span>
                    <span className="keep">{"＋ や 2\u00a0本の ゆびで 大きく なるよ。"}</span>
                  </p>
                  <button type="button" className="hm-btn hm-btn--main hs-dk-go" onClick={(e) => (primeAudio(), game.start(), e.detail === 0 && viewRef.current?.focus())}>
                    <Pixels rows={SPRITES.dokoka} size={30} />
                    さがす
                  </button>
                </div>
              )}
            </div>

            <div className="hs-dk-tools" hidden={g.list}>
              <button type="button" className="hm-btn hs-dk-hintb" aria-disabled={!play || left <= 0 || undefined} onClick={press(game.hint)}>
                ヒント<small>{`のこり\u00a0${left}`}</small>
              </button>
              <div className="hs-dk-zg">
                <button type="button" className="hm-btn hs-dk-z" aria-label="ちいさく する" aria-disabled={g.phase === "ready" || g.zoom === "min" || undefined} onClick={press(() => game.zoomBy(1 / 1.5))}>
                  <i aria-hidden="true" className="is-minus" />
                </button>
                <div className="hs-dk-mini" aria-hidden="true" onPointerDown={game.mini}>
                  <canvas ref={miniRef} width={100} height={75} />
                  <i ref={frameRef} className="hs-dk-frame" />
                  {g.found.map((k, n) => {
                    const t = tOf(k);
                    return t && <b key={k} style={at(t.cx, t.cy, { "--c": DYES[n % 8] })} />;
                  })}
                </div>
                <button type="button" className="hm-btn hs-dk-z" aria-label="おおきく する" aria-disabled={g.phase === "ready" || g.zoom === "max" || undefined} onClick={press(() => game.zoomBy(1.5))}>
                  <i aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="hs-dk-side">
            {r ? (
              <div ref={resRef} className="hs-dk-res" role="group" aria-labelledby="hs-dk-res-t">
                <Pixels rows={SPRITES.shiro} size={44} className="hs-dk-shiro" />
                <p id="hs-dk-res-t" className="hs-dk-res-t px-title">
                  {r.id === DAILY && <span className="keep">きょうの どこかな？、</span>}
                  <span className="keep">ぜんぶ みつけた！</span>
                </p>
                <p className={`hs-dk-stamp is-m${r.mark}`} role="img" aria-label={MARK[r.mark]}>
                  <span aria-hidden="true">{MARK[r.mark]}</span>
                </p>
                <dl>
                  {([["じかん", timeText(r.sec)], ["みつけた", "8 / 8"], ["ヒント", nb(r.hints, "回")]] as const).map(([t, val]) => (
                    <div key={t}>
                      <dt>{t}</dt>
                      <dd>{val}</dd>
                    </div>
                  ))}
                </dl>
                <p className="hs-dk-tags">
                  {r.first && <em>はじめて さがしきった！</em>}
                  {r.best && <em>ベスト こうしん！</em>}
                  {r.coins > 0 && <span className="keep">{`コイン +${r.coins}`}</span>}
                </p>
                {r.all && (
                  <p className="hs-dk-all">
                    <span className="keep">{"8\u00a0つの ばしょを"}</span> <span className="keep">ぜんぶ さがしきった！</span>
                  </p>
                )}
                {r.mark < 2 && <p className="hs-dk-aim">ヒントなしで さがしきると、はなまる！</p>}
                <div className="hs-dk-res-b">
                  <button type="button" className="hm-btn hm-btn--main" aria-disabled={!g.armed || undefined} onClick={choose(() => g.armed && game.next())}>
                    つぎへ
                  </button>
                  <button type="button" className="hm-btn" aria-disabled={!g.armed || undefined} onClick={choose(() => g.armed && game.open(r.id, true))}>
                    もういちど
                  </button>
                </div>
              </div>
            ) : (
              <ul className="hs-dk-items" aria-label={`さがすもの（みつけた ${g.found.length} / 8）`}>
                {spec.keys.map((key, k) => {
                  const n = g.found.indexOf(k);
                  const nm = itemName(key);
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        className={`hs-dk-item${n >= 0 ? " is-found" : ""}`}
                        aria-pressed={g.pick === k}
                        aria-label={`${nameOf(key)}${n >= 0 ? "（みつけた）" : ""}`}
                        style={{ "--img": g.ready ? imgOf(key) : "none", "--c": n >= 0 ? DYES[n % 8] : undefined, "--n": nm.n } as CSSProperties}
                        onClick={press(() => game.pick(k))}
                      >
                        <i aria-hidden="true" />
                        <span aria-hidden="true">{nm.el}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!r && (
              <p className="hs-dk-note">
                <span className="keep">見つけたら、絵の その ばしょを おしてね。</span>
                <span className="keep">リストで えらぶと、</span>
                <span className="keep">ヒントは それの あたりが 光るよ。</span>
              </p>
            )}
            <SoundSwitch />
            <p className="hs-dk-keys">
              キーボードでも あそべます（絵の 上で 矢印で わくを うごかし、Enter で さがす・＋ − で 大きさ）。ホイールで 大きく するのは、絵を おしたあとか、Ctrl を おしながら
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
