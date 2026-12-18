"use client";

/*
 * 白紙まんげきょう（ひみつのホーム）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * まっしろな 紙の つつに、8 色 × 8 つの 形の 紙を いれて、くるくる まわして 見る
 * - いれる：形を おすと、紙が とんで いって まん中から 花の ように ひらく（24 まいまで）。色を えらぶまでは、ドレミの 順に かわる。
 *   ［おまかせ］（きれいな くみあわせ）・［さいごの 1 こを だす］・［からっぽに する］（まちがえたら もどせる）
 * - まわす：まるい 所を ゆびで くるっと（はなしても すこし まわる）・← → キー・クリックした あとの ホイール・［くるくる］。
 *   ちょんと おすと、そこから 紙が はねる（かがみに うつった ぜんぶの 所で）
 * - ひかり：あさ・ゆうやけ・よる（えらぶ まえは、ダークモードなら よる）。かがみ：3・4・6 まい（もようの くりかえしは 6・8・12）
 * - ［しゃしんを とる］：もようを とめて 紙の わくに。しかく（1080 × 1080）と スマホの かべがみ（1080 × 2340）で ほぞん。
 *   アルバムに 8 まいまで のこる（絵では なく 紙の ならびだけ。あとから つつに もどせる）
 * - ないしょ：しろの かおを いれて まわすと、ときどき まん中に しろが でる・8 色 そろうと 虹が ひらく（いちど くずすまで 1 回）・はやく ふると きらきら
 * - ごほうび（けっかが 出て 0.8 秒あと。それより 早く はなれたら その とき）：しゃしんを とると track("mangekyo")・
 *   8 色 ぜんぶ 入れたまま あわせて 1 まわり すると unlock("mangekyo")・はじめての しゃしんと はじめての 8 色で 夢中コイン +1 ずつ
 * - 記録は その端末だけ（localStorage の muchu-mangekyo：{ v: 1, pieces: [形 0〜7, 色 0〜7][], mirrors: 6 | 8 | 12, light: "" | "asa" | "yuu" | "yoru",
 *   album: しゃしん 8 まいまで（secret-mangekyo-engine.ts の Shot）, paid: コインを わたした もの（"photo"・"eight"） }）。残せない ブラウザでも 遊べる
 * - うごいて いる あいだだけ 描く（requestAnimationFrame）。ほかの タブ・白紙の 演出・画面の 外では とめる。うごいて いる あいだは すこし あらく
 *   （おそい 端末では もっと あらく）、とまったら いちばん こまかく 描きなおす
 * - うごきを へらす 設定：はなすと すぐ とまる・［まわす］で 1 だんずつ
 * - 確かめる用（手元の 画面だけ）：window.__muchuMangekyo（state()・fill(n)・turn(rad)・shake()・shiro()・bench(n)・png(kind)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { clamp01, SCALE } from "./opening/util";
import { allColors, BORN, createScope, createTube, decode, drawPhoto, drawRound, drawWall, encode, FACE, HEAD, isShot, LIGHTS, MAX, MIRRORS, nameOf, PATHS, SHAPE_N, type Light, type Look, type Mirrors, type Scope, type Shot } from "./secret-mangekyo-engine";
import { DressedShiro, DYE_NAMES, DYES } from "./secret-shiro";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-mangekyo.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length) % a.length];
const seedNow = () => Math.floor(rand() * 1e9);
const QUIET = "(prefers-reduced-motion: reduce)";
const DARK = "(prefers-color-scheme: dark)";
const calm = () => window.matchMedia(QUIET).matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const TAU = Math.PI * 2;
/** 紙が とんで いく 時間（ミリ秒）・［くるくる］の はやさ（1 秒の 角）・キー 1 回の 角・アルバムの 数 */
const FLY = 430;
const AUTO = 0.6;
const STEP = Math.PI / 12;
const ALBUM = 8;
const SHAPES = ["さんかく", "しかく", "まる", "ほし", "はな", "しずく", "せん", "しろの かお"] as const;
const LIGHT_NAME: Record<Light, string> = { asa: "あさ", yuu: "ゆうやけ", yoru: "よる" };
const MIRROR_NUM: Record<Mirrors, number> = { 6: 3, 8: 4, 12: 6 };
/** おまかせの 色の くみあわせ（8 色 ぜんぶは ないしょの たのしみに とっておく） */
const SETS: readonly (readonly number[])[] = [[7, 6, 4], [4, 5, 3], [0, 1, 2], [6, 5, 7], [2, 3, 4], [0, 7, 2], [5, 4, 2], [1, 7, 6], [3, 2, 7, 4], [0, 1, 7, 6], [6, 4, 2, 7]];
const SAY = {
  first: "すきな かたちを おしてね",
  turn: "くるっと まわしてみて！",
  wow: ["わあ、きれい！", "もっと いれてみよう", "すてきな もよう！"],
  more: ["いい かんじ！", "ふえた ふえた！", "いい 色！"],
  snap: "しゃしんも とれるよ",
  full: `${nb(MAX, "まい")}で いっぱいだよ`,
  empty: "まっしろに もどったよ",
  undo: "おかえり！",
  eight: `${nb(8, "色")} そろった！`,
  round: "ぐるっと まわして！",
  lap: `${nb(8, "色で")} ひとまわり！ すごい！`,
  glit: "キラキラ〜！",
  peek: "ばあ！",
  shot: "きれいに とれたね",
  both: "しろも いっしょに うつった！",
  tips: [
    `${nb(8, "色")} ぜんぶ いれると…？`,
    "左右に はやく ふってみて！",
    "しろの かおを いれて まわすと…？",
    "もようを ちょんと おしてみて",
    "ひかりを よるに すると 光るよ",
    "かがみの かずを かえてみて",
    "しゃしんは かべがみにも できるよ",
  ],
} as const;

function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0.08) {
  if (getSaved().sound) ns.forEach((n, i) => playNote({ n, kind, v }, undefined, undefined, i * gap));
}
/** かさっ（紙が すべる）・カシャ（しゃしん）。secret-sound の AudioContext と バスを つかう */
let bus: Bus | null = null;
let hiss: AudioBuffer | null = null;
function sfx(kind: "kasa" | "pasha", v: number) {
  if (!getSaved().sound || !audioReady()) return;
  bus ??= makeBus();
  if (!bus) return;
  try {
    const ac = bus.node.context;
    if (!hiss || hiss.sampleRate !== ac.sampleRate) {
      hiss = ac.createBuffer(1, Math.round(ac.sampleRate * 0.12), ac.sampleRate);
      const ch = hiss.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (rand() * 2 - 1) * (rand() < 0.25 ? 1 : 0.3);
    }
    for (let i = 0; i < 2; i++) {
      const soft = kind === "kasa";
      const t = ac.currentTime + 0.005 + (soft ? i * rand() * 0.04 : i * 0.085);
      const len = soft ? 0.05 + rand() * 0.05 : 0.05;
      const s = ac.createBufferSource();
      s.buffer = hiss;
      s.playbackRate.value = 0.8 + rand() * 0.5;
      const f = ac.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = soft ? 3200 + rand() * 2600 : i ? 2400 : 4200;
      f.Q.value = soft ? 0.9 : 1.6;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(f);
      f.connect(g);
      g.connect(bus.node);
      s.start(t);
      s.stop(t + len + 0.02);
    }
  } catch {
    /* 音が 出せなくても 遊べる */
  }
}

/* ───── その端末だけの 記録（localStorage の muchu-mangekyo） ───── */

const KEY = "muchu-mangekyo";
type SC = readonly [number, number];
type Rec = { v: 1; pieces: readonly SC[]; mirrors: Mirrors; light: Light | ""; album: readonly Shot[]; paid: readonly string[] };
const NO_REC: Rec = { v: 1, pieces: [], mirrors: 6, light: "", album: [], paid: [] };
const PAID = ["photo", "eight"];
const isSC = (x: unknown): x is SC => Array.isArray(x) && x.length === 2 && x.every((n) => Number.isInteger(n) && n >= 0 && n < 8);
const idOf = (e: Shot) => [e.d, e.m, e.l, e.q, e.f, e.p].join();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const list = (a: unknown) => (Array.isArray(a) ? (a as unknown[]) : []);
    const album = new Map(list(o.album).filter(isShot).map((e) => [idOf(e), { d: e.d, m: e.m, l: e.l, q: e.q, p: e.p, f: e.f }]));
    return {
      v: 1,
      pieces: list(o.pieces).filter(isSC).slice(0, MAX),
      mirrors: MIRRORS.find((m) => m === o.mirrors) ?? 6,
      light: LIGHTS.find((l) => l === o.light) ?? "",
      album: [...album.values()].slice(0, ALBUM),
      paid: PAID.filter((p) => list(o.paid).includes(p)),
    };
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
    /* 残せない ブラウザでも、この 画面の あいだは 遊べる */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    // ほかの タブで 遊んだ とき：つつの 中みは この タブの まま（アルバムと コインの しるしだけ そろえる）
    const { pieces, mirrors, light } = getRec();
    recNow = { ...readRec(), pieces, mirrors, light };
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
function useMedia(q: string) {
  return useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(q);
      m.addEventListener?.("change", f);
      return () => m.removeEventListener?.("change", f);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}
const lightNow = (): Light => getRec().light || (window.matchMedia(DARK).matches ? "yoru" : "asa");

/* ───── ごほうび（0.8 秒あと。ページを はなれる ときは すぐ） ───── */

let owe = { track: false, unlock: false, coins: 0 };
let payT = 0;
function payOut() {
  window.clearTimeout(payT);
  const o = owe;
  owe = { track: false, unlock: false, coins: 0 };
  if (o.track) track("mangekyo");
  if (o.coins) addCoins(o.coins);
  if (o.unlock) unlock("mangekyo");
}
function payLater() {
  window.clearTimeout(payT);
  payT = window.setTimeout(payOut, 800);
}
/** はじめての ごほうび（1 回だけ 夢中コイン +1） */
function first(id: string) {
  if (getRec().paid.includes(id)) return false;
  saveRec({ paid: [...getRec().paid, id] });
  owe.coins++;
  payLater();
  return true;
}

/* ───── 遊びの 中身（canvas に 描く。React の 外） ───── */

type Ui = {
  ready: boolean; color: number; auto: boolean; say: string; sayN: number; sr: string; deg: number;
  /** てほどき：0 かたちを おす・1 まわす・2 おわり */
  hint: 0 | 1 | 2;
  shot: Shot | null; fresh: boolean; coin: boolean; flash: number; undo: readonly SC[] | null;
};

function createGame() {
  const subs = new Set<() => void>();
  let ui: Ui = { ready: false, color: 0, auto: false, say: "", sayN: 0, sr: "", deg: 0, hint: 2, shot: null, fresh: false, coin: false, flash: 0, undo: null };
  const set = (p: Partial<Ui>) => {
    ui = { ...ui, ...p };
    for (const f of subs) f();
  };
  const tube = createTube(seedNow());
  let cv: HTMLCanvasElement | null = null;
  let cx: CanvasRenderingContext2D | null = null;
  let ringEl: HTMLElement | null = null;
  /** 絵の どうぐ（うごいて いる あいだ用と、とまった とき用の 2 つまで）・まるい 所の はば */
  let pens: Scope[] = [];
  let wide = 0;
  let crispT = 0;
  let raf = 0;
  let last = 0;
  /** 見えて いる・白紙の 演出の あいだは おやすみ */
  let seen = false;
  let held = false;
  /** うごいて いる あいだの 画素の わりあい（おそい 端末では へらす）・1 こまの 絵の 時間・おそかった こまの 数 */
  let fine = 1;
  let cost = 0;
  let slow = 0;
  let frames = 0;
  let drag: { id: number; x: number; y: number; t0: number; at: number; far: number; lx: number; ly: number; rect: DOMRect } | null = null;
  /** つぎの こまで まわす 角・紙を ゆらす つよさ・まわる いきおい・キーで のこって いる 角・［くるくる］の はやさと 向き */
  let pend = 0;
  let jig = 0;
  let om = 0;
  let goal = 0;
  let spin = 0;
  let dir = 1;
  /** ふった とき（むきを かえた 時刻） */
  let turns: number[] = [];
  let bloom = 0;
  let gt = -1;
  let wave: Look["wave"] = null;
  let shT = -1;
  let shNext = 3;
  /** まわした 角（てほどき・8 色 そろえて から・しろが 出て から） */
  let total = 0;
  let lap = 0;
  let sinceShiro = 0;
  /** 8 色 そろったら ひらく（ひらいたら false）・そろえて ひとまわり した */
  let ripe = true;
  let lapped = false;
  /** 色を じぶんで えらんだ（それまでは ドレミの 順に かわる） */
  let chose = false;
  let kasaAt = 0;
  let noteAt = 0;
  let sayT = 0;
  const timers = new Set<number>();
  const later = (f: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      f();
    }, ms);
    timers.add(t);
  };

  const sr = (t: string) => set({ sr: ui.sr === t ? `${t}\u00a0` : t });
  function say(t: string, ms = 3200) {
    window.clearTimeout(sayT);
    set({ say: t, sayN: ui.sayN + 1 });
    sayT = window.setTimeout(() => set({ say: "" }), ms);
  }
  const degNow = () => Math.round((((tube.th % TAU) + TAU) % TAU) * (180 / Math.PI)) % 360;
  const glitNow = () => (gt < 0 ? 0 : clamp01(1.25 - gt / 2));
  const shiroNow = () => (shT < 0 ? 0 : shT < 0.28 ? Math.sin((shT / 0.28) * 1.9) * 1.06 : clamp01((2.75 - shT) / 0.25));
  /** 1 まい 描く。うごいて いる あいだは 2 倍まで、とまったら 3 倍までの 画素で */
  function paint(crisp: boolean) {
    if (!cx || !cv || !wide) return;
    const px = Math.min(1080, Math.round(wide * Math.min(crisp ? 3 : 2, Math.max(1, window.devicePixelRatio || 1)) * (crisp ? 1 : fine)));
    let pen = pens.find((p) => p.R * 2 === px);
    if (!pen) {
      pens.push((pen = createScope(px / 2)));
      if (pens.length > 2) pens.shift()?.dispose();
    }
    if (cv.width !== px) cv.width = cv.height = px;
    pen.draw(cx, px / 2, px / 2, {
      ps: tube.pieces, size: tube.size, m: tube.mirrors, th: tube.th, light: lightNow(), rainbow: !ripe, glit: glitNow(), gt: Math.max(0, gt), bloom, shiro: shiroNow(), wave,
    });
    if (ringEl) ringEl.style.transform = `rotate(${tube.th.toFixed(4)}rad)`;
  }
  /** 描いて、そのまま とまって いたら くっきり 描きなおす */
  function draw() {
    paint(false);
    window.clearTimeout(crispT);
    crispT = window.setTimeout(() => raf || paint(true), 160);
  }
  function fit() {
    if (!cv || cv.offsetWidth < 20 || cv.offsetWidth === wide) return;
    wide = cv.offsetWidth;
    draw();
  }
  /** ふわっと ひろがる（かがみ・もどした とき） */
  const puff = () => {
    if (!calm()) cv?.animate?.([{ transform: "scale(0.9)", filter: "brightness(1.3)" }, { transform: "scale(1.02)", offset: 0.6 }, { transform: "none", filter: "none" }], { duration: 380, easing: "ease-out" });
  };
  const still = () => {
    pend = jig = om = goal = spin = 0;
    drag = null;
  };
  const stop = () => {
    window.cancelAnimationFrame(raf);
    raf = 0;
  };

  /* ── こま ── */

  const busy = () => pend !== 0 || jig > 0 || om !== 0 || goal !== 0 || spin !== 0 || ui.auto || tube.moving > 0 || bloom > 0 || gt >= 0 || wave !== null || shT >= 0;
  /** しゃしんを 見て いる あいだも とめる（とじると、とった ときの もようから つづく） */
  const next = () => {
    if (!raf && !held && seen && !document.hidden && ui.ready && !ui.shot) raf = window.requestAnimationFrame(loop);
  };
  function kick() {
    if (raf) return;
    last = clock();
    frames = cost = 0;
    next();
  }
  /** まわした あとの いろいろ（てほどき・8 色で ひとまわり・しろ） */
  function turned(d: number) {
    const a = Math.abs(d);
    if (!a) return;
    total += a;
    if (ui.hint === 1 && total > 0.9) {
      set({ hint: 2 });
      say(pick(SAY.wow));
    }
    if (!ripe && !lapped && (lap += a) >= TAU) {
      lapped = true;
      owe.unlock = true;
      payLater();
      say(SAY.lap, 4200);
      sr(SAY.lap);
      ring("bell", 0.3, [0, 4, 7, 12, 16], 0.1);
      burst();
    }
    if (getRec().pieces.some((p) => p[0] === FACE) && (sinceShiro += a) > shNext && shT < 0) peek();
  }
  /** まん中に しろ（ばあ！） */
  function peek() {
    sinceShiro = 0;
    shNext = 5 + rand() * 6;
    shT = 0;
    ring("pop", 0.35, [7, 12], 0.09);
    // ほかの ことばの とちゅうなら、しろは だまって 出る
    if (!ui.say) say(SAY.peek, 2200);
    if (!calm()) return kick();
    shT = 1;
    draw();
    later(() => {
      shT = -1;
      draw();
    }, 2600);
  }
  /** きらきら（ふった とき・8 色で ひとまわり した とき） */
  function burst() {
    if (gt >= 0 && gt < 0.6) return;
    gt = 0;
    ring("chip", 0.16, [12, 16, 19, 24, 28], 0.055);
    if (!calm()) return kick();
    gt = 0.3;
    draw();
    later(() => {
      gt = -1;
      draw();
    }, 1800);
  }
  function noises(speed: number) {
    const now = clock();
    const hits = tube.drain();
    if (hits.length && now > noteAt) {
      noteAt = now + 150 + rand() * 260;
      ring("box", 0.18 + rand() * 0.12, [SCALE[pick(hits)] + (rand() < 0.25 ? 12 : 0)]);
    }
    if (tube.moving > 1 && speed > 0.15 && now > kasaAt) {
      kasaAt = now + 70 + rand() * 90;
      sfx("kasa", Math.min(0.11, 0.02 + speed * 0.018 + tube.moving * 0.002));
    }
  }
  function loop(now: number) {
    raf = 0;
    const gap = (now - last) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, gap));
    last = now;
    let d = 0;
    if (drag) {
      d = Math.min(0.7, Math.max(-0.7, pend));
      pend -= d;
      om += (d / dt - om) * Math.min(1, dt * 16);
    } else {
      d = om * dt;
      om = Math.sign(om) * Math.max(0, Math.abs(om) * Math.exp(-dt / 0.9) - 0.16 * dt);
    }
    if (goal) {
      const g = Math.abs(goal) < 0.004 ? goal : goal * (1 - Math.exp(-dt * 9));
      d += g;
      goal -= g;
    }
    spin += ((ui.auto && !drag ? AUTO * dir : 0) - spin) * Math.min(1, dt * 3);
    if (Math.abs(spin) < 0.004) spin = 0;
    d += spin * dt;
    const n = Math.max(1, Math.ceil(dt * 60 - 0.2));
    for (let i = 0; i < n; i++) tube.step(dt / n, d / n, jig / n);
    jig = 0;
    turned(d);
    noises(Math.abs(d) / dt);
    if (bloom > 0 && (bloom += dt / 2) >= 1) bloom = 0;
    if (gt >= 0 && (gt += dt) > 2.5) gt = -1;
    if (wave && (wave = { ...wave, p: wave.p + dt / 0.6 }).p >= 1) wave = null;
    if (shT >= 0 && (shT += dt) > 2.75) shT = -1;
    const t0 = clock();
    draw();
    // おそい 端末（絵に 5 ミリ秒より 長く かかる・1 秒に 25 こまより 少ない ことが つづく）：うごいて いる あいだの 画素を へらす
    if (++frames > 8) {
      cost += (clock() - t0 - cost) * 0.2;
      slow = gap > 0.04 ? slow + 1 : Math.max(0, slow - 0.5);
    }
    if (frames > 24 && ((cost > 5 && fine > 0.7) || (slow > 20 && fine > 0.5))) {
      fine *= 0.8;
      frames = cost = slow = 0;
    }
    if (busy()) next();
    else set({ deg: degNow() });
  }
  /** うごきを 見せずに まわす（うごきを へらす 設定・確かめる用） */
  function stepBy(rad: number) {
    const n = Math.max(1, Math.ceil(Math.abs(rad) / 0.05));
    for (let i = 0; i < n; i++) tube.step(1 / 60, rad / n);
    tube.settle();
    turned(rad);
    draw();
    set({ deg: degNow() });
  }
  function turnBy(rad: number) {
    if (calm()) return stepBy(rad);
    goal = Math.min(2.5, Math.max(-2.5, goal + rad));
    kick();
  }
  /** さわった：白紙の 演出の あとでも うごきだす。しゃしんを 見て いる ときは false */
  function wake() {
    if (!ui.ready || ui.shot) return false;
    held = false;
    seen = true;
    return true;
  }
  /** 紙を うごかした あと：へらす 設定なら すぐ とめて 描く */
  function go() {
    if (calm()) tube.settle();
    draw();
    kick();
  }

  /* ── 紙を いれる・だす ── */

  /** 8 色が そろったか（そろった ときに 虹が ひらく。くずれたら また ひらける） */
  function colors(quiet = false) {
    const all = allColors(getRec().pieces.map((p) => p[1]));
    if (!all) ripe = true;
    if (!all || !ripe) return;
    ripe = false;
    lap = 0;
    lapped = false;
    if (quiet) return;
    const t = SAY.eight + (first("eight") ? "（夢中コイン +1）" : "");
    say(t, 3000);
    // ことばが 長いと もようが かくれる ので、2 つに わける（ほかの ことばに かわって いたら 出さない）
    later(() => ui.say === t && !lapped && say(SAY.round, 3600), 2900);
    sr(`${t} ${SAY.round}`);
    ring("box", 0.34, SCALE, 0.085);
    if (!calm()) bloom = 0.001;
    draw();
    kick();
  }
  /** さわった 所から まん中へ とぶ 紙（絵だけ） */
  function flyFrom(el: Element, c: number) {
    const svg = el.querySelector("svg");
    const host = cv?.closest(".hs-my-game");
    if (!svg || !host || !cv || typeof svg.animate !== "function") return;
    const a = svg.getBoundingClientRect();
    const b = cv.getBoundingClientRect();
    const h = host.getBoundingClientRect();
    const f = svg.cloneNode(true) as SVGElement;
    f.setAttribute("class", "hs-my-fly");
    f.style.cssText = `left:${a.left - h.left}px;top:${a.top - h.top}px;width:${a.width}px;height:${a.height}px;color:${DYES[c]}`;
    host.appendChild(f);
    const x = b.left + b.width / 2 - (a.left + a.width / 2);
    const y = b.top + b.height / 2 - (a.top + a.height / 2);
    const an = f.animate(
      [
        { transform: "translate(0, 0) scale(1) rotate(0deg)" },
        { transform: `translate(${x * 0.45}px, ${y * 0.5 - 26}px) scale(1.7) rotate(160deg)`, offset: 0.5 },
        { transform: `translate(${x}px, ${y}px) scale(0.5) rotate(330deg)` },
      ],
      { duration: FLY, easing: "ease-in" },
    );
    an.onfinish = an.oncancel = () => f.remove();
  }
  function add(s: number, el: Element | null) {
    if (!wake()) return;
    const list = getRec().pieces;
    if (list.length >= MAX) {
      say(SAY.full);
      sr(SAY.full);
      ring("pluck", 0.3, [-5]);
      return;
    }
    const c = ui.color;
    const n = list.length + 1;
    const quick = calm() || !el;
    tube.put(s, c, quick ? BORN : -FLY / 1000);
    saveRec({ pieces: [...list, [s, c]] });
    set({ undo: null, ...(chose ? {} : { color: (c + 1) % 8 }) });
    const land = () => {
      if (getRec().pieces.length < n) return;
      ring("box", 0.4, [SCALE[c], SCALE[c] + 12], 0.07);
      sr(`${DYE_NAMES[c]}の ${SHAPES[s]}が 入りました。${nb(n, "まい")}`);
      if (ui.hint === 0) {
        total = 0;
        set({ hint: 1 });
      } else if (n === 12 && !getRec().album.length) say(SAY.snap);
      else if (n % 4 === 0 && !ui.say) say(pick(SAY.more), 1800);
      colors();
    };
    if (quick) {
      go();
      return land();
    }
    ring("pop", 0.2, [SCALE[c]]);
    if (el) flyFrom(el, c);
    later(land, FLY);
    kick();
  }
  /** なかみを まるごと 入れかえる（あたらしい 紙は すこしずつ おくれて ひらく） */
  function swap(list: readonly SC[]) {
    tube.clear();
    list.forEach(([s, c], i) => tube.put(s, c, -0.12 - i * 0.045));
    saveRec({ pieces: list });
    ripe = true;
    go();
  }

  /* ── さわる ── */

  /** 画面の 場所（中心が 0・ふちが 1）→ くさびの 中の 場所（かがみに うつった 所も、もとの 所へ） */
  function fold(px: number, py: number) {
    const A = TAU / tube.mirrors;
    const q = Math.hypot(px, py);
    const a = (((Math.atan2(py, px) - tube.th + Math.PI / 2) % TAU) + TAU) % TAU;
    const k = Math.floor(a / A);
    const b = k % 2 ? (k + 1) * A - a : a - k * A;
    return { x: q * Math.cos(b), y: q * Math.sin(b) };
  }
  function tap(x: number, y: number) {
    const p = fold(x, y);
    tube.poke(p.x, p.y, 1.5);
    ring("pluck", 0.22, [SCALE[Math.floor(rand() * 8)]]);
    if (!calm()) wave = { ...p, p: 0 };
    go();
  }
  function shaken() {
    tube.shake();
    say(SAY.glit, 2200);
    burst();
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => ui,
    attach(canvas: HTMLCanvasElement, r: HTMLElement | null) {
      cv = canvas;
      cx = canvas.getContext("2d");
      ringEl = r;
      if (!ui.ready) {
        const rec = getRec();
        tube.setMirrors(rec.mirrors);
        for (const [s, c] of rec.pieces) tube.put(s, c, BORN);
        tube.settle();
        colors(true);
        set({ ready: true, hint: rec.pieces.length || rec.album.length ? 2 : 0 });
      }
      fit();
      kick();
    },
    fit,
    draw,
    visible(v: boolean) {
      seen = v;
      if (v && busy()) return kick();
      if (v) return;
      stop();
      still();
    },
    /** 白紙の 演出が はじまった：さわるまで とめる */
    hold() {
      stop();
      still();
      held = true;
      if (ui.auto) set({ auto: false });
    },
    /** ほかの タブから もどった */
    back: () => busy() && kick(),
    color(c: number) {
      chose = true;
      ring("box", 0.3, [SCALE[c]]);
      set({ color: c });
    },
    add,
    pull() {
      if (!wake()) return;
      const p = tube.pull();
      if (!p) return;
      saveRec({ pieces: getRec().pieces.slice(0, -1) });
      ring("pop", 0.28, [SCALE[p.c]]);
      sr(`${DYE_NAMES[p.c]}の ${SHAPES[p.s]}を だしました。${nb(getRec().pieces.length, "まい")}`);
      colors();
      go();
    },
    /** からっぽに する（からっぽの ときは、さっきの なかみに もどす） */
    clear() {
      if (!wake()) return;
      const was = getRec().pieces;
      if (!was.length) {
        if (!ui.undo) return;
        swap(ui.undo);
        set({ undo: null });
        ring("box", 0.3, [0, 4, 7]);
        say(SAY.undo);
        sr("さっきの なかみに もどしました。");
        return later(colors, 1500);
      }
      swap([]);
      set({ undo: was });
      ring("swish", 0.3, [0]);
      say(SAY.empty);
      sr(SAY.empty);
    },
    fill() {
      if (!wake()) return;
      const cols = pick(SETS);
      const shapes = [0, 1, 2, 3, 4, 5].sort(() => rand() - 0.5).slice(0, 3);
      const n = 9 + Math.floor(rand() * 7);
      const list = Array.from({ length: n }, (_, i): SC => [i % 6 === 5 ? 6 : shapes[i % 3], cols[Math.floor(rand() ** 1.3 * cols.length)]]);
      if (rand() < 0.3) list[n - 1] = [FACE, cols[0]];
      swap(list);
      set({ undo: null });
      if (ui.hint === 0) {
        total = 0;
        set({ hint: 1 });
      }
      ring("box", 0.34, [...cols.map((c) => SCALE[c]), 12], 0.1);
      sr(`おまかせで ${nb(n, "まい")} 入れました。`);
    },
    mirrors() {
      if (!wake()) return;
      const m = MIRRORS[(MIRRORS.indexOf(tube.mirrors) + 1) % 3];
      tube.setMirrors(m);
      saveRec({ mirrors: m });
      ring("chip", 0.3, [0, MIRROR_NUM[m] * 2]);
      sr(`かがみ ${nb(MIRROR_NUM[m], "まい")}`);
      puff();
      go();
    },
    light() {
      if (!wake()) return;
      const l = LIGHTS[(LIGHTS.indexOf(lightNow()) + 1) % 3];
      saveRec({ light: l });
      ring("bell", 0.26, l === "asa" ? [7, 12] : l === "yuu" ? [4, 0] : [-5, 0, 7], 0.12);
      sr(`ひかり：${LIGHT_NAME[l]}`);
      if (!calm()) cv?.animate?.([{ filter: "brightness(1.7) blur(3px)" }, { filter: "none" }], { duration: 520, easing: "ease-out" });
      draw();
    },
    auto() {
      if (!wake()) return;
      if (calm()) return stepBy(Math.PI / 6);
      set({ auto: !ui.auto });
      ring("pluck", 0.3, ui.auto ? [0, 7] : [7, 0]);
      kick();
    },
    tip() {
      ring("pop", 0.3, [12]);
      const t = pick(SAY.tips.filter((x) => x !== ui.say));
      say(t, 4200);
      sr(t);
    },

    /* ── しゃしん ── */
    snap() {
      if (!wake()) return;
      const both = shiroNow() > 0.6;
      const shot = encode(tube, lightNow(), todayKey(), (both ? 1 : 0) + (glitNow() > 0.25 ? 2 : 0));
      stop();
      still();
      sfx("pasha", 0.4);
      ring("bell", 0.24, [12, 19], 0.14);
      saveRec({ album: [shot, ...getRec().album.filter((e) => idOf(e) !== idOf(shot))].slice(0, ALBUM) });
      const coin = first("photo");
      owe.track = true;
      payLater();
      set({ auto: false, shot, fresh: true, coin, flash: ui.flash + 1, say: "" });
      sr(`しゃしんを とりました。「${nameOf(shot)}」${both ? SAY.both : ""}`);
    },
    open(shot: Shot) {
      stop();
      still();
      set({ auto: false, shot, fresh: false, coin: false, say: "" });
      ring("chip", 0.22, [7]);
    },
    close() {
      set({ shot: null });
      kick();
    },
    /** アルバムの もようを つつに もどす */
    restore(e: Shot) {
      const ps = decode(e);
      tube.load(ps, e.m, e.q);
      saveRec({ pieces: ps.map((p) => [p.s, p.c] as const), mirrors: e.m, light: e.l });
      set({ shot: null, undo: null, hint: 2, deg: degNow() });
      ripe = true;
      colors(true);
      ring("box", 0.3, [0, 4, 7]);
      sr("つつに もどしました。");
      puff();
      draw();
    },

    /* ── まわす ── */
    down(e: PointerEvent) {
      if (drag || (e.pointerType === "mouse" && e.button !== 0) || !cv || !wake()) return false;
      const now = clock();
      still();
      turns = [];
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: now, at: now, far: 0, lx: 0, ly: 0, rect: cv.getBoundingClientRect() };
      return true;
    },
    move(e: PointerEvent) {
      const g = drag;
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!dx && !dy) return;
      const R = g.rect.width / 2;
      const len = Math.hypot(dx, dy);
      const rx = (g.x + e.clientX) / 2 - g.rect.left - R;
      const ry = (g.y + e.clientY) / 2 - g.rect.top - R;
      // まん中の 近くでも いきなり 大きく まわらない ように
      const a = (rx * dy - ry * dx) / Math.max(rx * rx + ry * ry, (R * 0.42) ** 2);
      g.x = e.clientX;
      g.y = e.clientY;
      g.at = clock();
      g.far += len;
      pend += a;
      // まっすぐ ひいた ときも、紙は ゆれる
      jig += Math.max(0, len / R - Math.abs(a) * 0.8) * 0.6;
      // はやく 行ったり 来たり（ふる）
      if (dx * g.lx + dy * g.ly < 0) {
        if (Math.hypot(g.lx, g.ly) > R * 0.22) turns = [...turns.filter((t) => g.at - t < 1300), g.at];
        g.lx = g.ly = 0;
        if (turns.length > 4) {
          turns = [];
          shaken();
        }
      }
      g.lx += dx;
      g.ly += dy;
      kick();
    },
    up(id: number, cancel: boolean) {
      const g = drag;
      if (!g || id !== g.id) return;
      drag = null;
      pend = 0;
      const now = clock();
      const R = g.rect.width / 2;
      if (!cancel && g.far < 8 && now - g.t0 < 420) return tap((g.x - g.rect.left) / R - 1, (g.y - g.rect.top) / R - 1);
      om = now - g.at > 90 || calm() ? 0 : Math.min(11, Math.max(-11, om));
      if (Math.abs(om) > 0.4) dir = Math.sign(om);
      go();
    },
    /** やじるしキー・ホイール（角）と、スペース（はねる） */
    turnBy: (rad: number) => void (wake() && turnBy(rad)),
    hop() {
      if (!wake()) return;
      const a = rand() * TAU;
      tap(Math.cos(a) * 0.45, Math.sin(a) * 0.45);
    },
    destroy() {
      payOut();
      stop();
      still();
      for (const t of timers) window.clearTimeout(t);
      timers.clear();
      window.clearTimeout(sayT);
      window.clearTimeout(crispT);
      for (const p of pens) p.dispose();
      pens = [];
      wide = 0;
      cv = cx = ringEl = null;
      // もういちど つながった とき（開発の 二重の 実行）は、はじめから
      tube.reset(seedNow());
      ui = { ...ui, ready: false };
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          state: () => ({
            n: tube.inside().length, all: tube.pieces.length, mirrors: tube.mirrors, th: tube.th, light: lightNow(), moving: tube.moving, raf: raf > 0, seen, held, auto: ui.auto, hint: ui.hint, color: ui.color,
            om, total, lap, ripe, lapped, bloom, gt, shT, fine, px: cv?.width ?? 0, rec: getRec(), owe: { ...owe }, shot: ui.shot,
          }),
          /** n まい いれる（形も 色も じゅんばんに） */
          fill(n: number) {
            const list = getRec().pieces.slice();
            for (let i = 0; i < n && list.length < MAX; i++) {
              const p: SC = [list.length % SHAPE_N, list.length % 8];
              tube.put(p[0], p[1], BORN);
              list.push(p);
            }
            saveRec({ pieces: list });
            tube.settle();
            colors();
            draw();
            return list.length;
          },
          turn: (rad: number) => (stepBy(rad), tube.th),
          shake: shaken,
          shiro: peek,
          /** 1 こまの 時間（ミリ秒。描きおわるまで） */
          bench(n: number) {
            const t = clock();
            for (let i = 0; i < n; i++) {
              tube.step(1 / 60, 0.02);
              draw();
              cx?.getImageData(0, 0, 1, 1);
            }
            return (clock() - t) / n;
          },
          png: async (kind: "sq" | "wall", font = "sans-serif", f = 0) => (await picture(encode(tube, lightNow(), todayKey(), f), kind, font)).toDataURL(),
        }
      : null,
  };
}

/** ほぞんする 画像（しかく 1080 × 1080・かべがみ 1080 × 2340） */
async function picture(e: Shot, kind: "sq" | "wall", font: string) {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = kind === "sq" ? 1080 : 2340;
  const x = c.getContext("2d");
  if (!x) throw new Error("no canvas");
  if (kind === "wall") drawWall(x, c.width, c.height, e);
  else {
    try {
      await Promise.race([document.fonts.load(`50px ${font}`, `${nameOf(e)}白紙まんげきょう　0123456789.`), new Promise((ok) => window.setTimeout(ok, 1500))]);
    } catch {
      /* 字が 読みこめなくても、ふつうの 字で */
    }
    drawPhoto(x, c.width, e, font);
  }
  return c;
}
/** 手が あいた ときに（とりけせる） */
function idle(f: () => void) {
  if (typeof requestIdleCallback !== "function") {
    const t = window.setTimeout(f, 60);
    return () => window.clearTimeout(t);
  }
  const t = requestIdleCallback(f, { timeout: 500 });
  return () => cancelIdleCallback(t);
}

/* ───── 画面 ───── */

/** 形の 小さな 図（いまの 色） */
function Shape({ s }: { s: number }) {
  return (
    <svg viewBox="-1.35 -1.35 2.7 2.7" aria-hidden="true">
      {s === FACE ? (
        <>
          <path d={HEAD} fill="#fff" stroke="#1f2547" strokeWidth=".11" />
          <path d="M-.8-.28L-1.28-.5L-1.12-.06ZM-.83-.44H.83V-.14H-.83Z" fill="currentColor" stroke="#1f2547" strokeWidth=".07" strokeLinejoin="round" />
          <path d="M-.28 .1V.32M.28 .1V.32M-.14 .48Q0 .62 .14 .48" fill="none" stroke="#1f2547" strokeWidth=".12" strokeLinecap="round" />
        </>
      ) : (
        <path d={PATHS[s]} transform={s === 6 ? "rotate(-45) scale(.74 1.35)" : undefined} fill="currentColor" stroke="#1f2547" strokeWidth=".1" strokeLinejoin="round" />
      )}
    </svg>
  );
}
/** すみの ボタンの しるし（ひかり・かがみ・くるくる） */
const ICON: Record<Light | "kuru", string> = {
  asa: "M12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1",
  yuu: "M7 16a5 5 0 0 1 10 0M1.5 16h21M5 20.5h14M12 4v3.5M4.2 8.2l2 2M19.8 8.2l-2 2",
  yoru: "M19.5 14.5A8.5 8.5 0 1 1 10 3.5a6.8 6.8 0 0 0 9.5 11zM18 3v4M16 5h4",
  kuru: "M20 11.5A8.2 8.2 0 1 0 18 17.6M20.8 5.8v6h-6",
};
const fan = (n: number) => {
  const p = Array.from({ length: n }, (_, i) => `${(12 + 10.5 * Math.sin((TAU * i) / n)).toFixed(1)} ${(12.5 - 10.5 * Math.cos((TAU * i) / n)).toFixed(1)}`);
  return `M${p.join("L")}Z${p.map((v) => `M12 12.5L${v}`).join("")}`;
};
const FAN: Record<Mirrors, string> = { 6: fan(3), 8: fan(4), 12: fan(6) };
/** てほどきの やじるし（つつの ふちに そって） */
const ARROWS = "M18.9 18.9A44 44 0 0 1 81.1 18.9M81.5 9.5V19.3H71.7M81.1 81.1A44 44 0 0 1 18.9 81.1M18.5 90.5V80.7H28.3";
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** アルバムの 1 まい */
function Thumb({ e, ready }: { e: Shot; ready: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ready) return;
    return idle(() => {
      const cv = ref.current;
      const x = cv?.getContext("2d");
      if (!cv || !x) return;
      cv.width = cv.height = 184;
      drawRound(x, 184, e);
    });
  }, [e, ready]);
  return <canvas ref={ref} width={1} height={1} aria-hidden="true" />;
}

/** 出した しゃしんと ボタンが、上の 帯と 下の タブの あいだに 見える ところまで 画面を うごかす（入りきらない ときは ボタンが さき） */
function bring(cv: HTMLCanvasElement, end: HTMLElement) {
  const box = cv.parentElement;
  if (!box) return;
  const css = getComputedStyle(document.documentElement);
  const lo = (parseFloat(css.scrollPaddingTop) || 72) - 8;
  const hi = window.innerHeight - (parseFloat(css.scrollPaddingBottom) || 72) + 8;
  // しゃしんは とびだす うごきの とちゅう なので、箱からの 位置で はかる
  const top = box.getBoundingClientRect().top + cv.offsetTop - box.scrollTop;
  const bot = Math.max(end.getBoundingClientRect().bottom, top + cv.offsetHeight) + 6;
  const d = bot > hi ? bot - hi : Math.min(0, Math.max(top - lo, bot - hi));
  if (Math.abs(d) > 2) window.scrollBy({ top: d, behavior: calm() ? "auto" : "smooth" });
}

export function SecretMangekyo() {
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const rec = useRec();
  const dark = useMedia(DARK);
  const quiet = useMedia(QUIET);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  /** 長押しで 保存する 画像（スマホ） */
  const [shown, setShown] = useState<{ url: string; tall: boolean } | null>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const photoRef = useRef<HTMLCanvasElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  /** しゃしんを とじた あと、フォーカスを もどす 所 */
  const backRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const lens = lensRef.current;
    const cv = cvRef.current;
    if (!lens || !cv) return;
    let soon: (() => void) | null = null;
    const ready = () => (soon ??= idle(() => game.attach(cv, ringRef.current)));
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => game.get().ready && game.fit());
    ro?.observe(cv);
    const eyes: IntersectionObserver[] = [];
    const watch = (f: (v: boolean) => void, rootMargin: string) => {
      const io = new IntersectionObserver((es) => f(es[es.length - 1].isIntersecting), { rootMargin });
      io.observe(lens);
      eyes.push(io);
    };
    if (typeof IntersectionObserver === "undefined") {
      ready();
      game.visible(true);
    } else {
      watch((v) => v && ready(), "600px 0px");
      watch((v) => game.visible(v), "0px");
    }
    const off = on((e) => void (e.type === "play" && game.hold()));
    const onVis = () => void (!document.hidden && game.back());
    let used = -1e9;
    const touch = () => void (used = clock());
    const onWheel = (e: WheelEvent) => {
      // ページの スクロールを とめない ように、まるい 所を つかって いる あいだ（さわって 5 秒）だけ
      if (document.activeElement !== lens || e.ctrlKey || clock() - used > 5000) return;
      e.preventDefault();
      touch();
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      game.turnBy(Math.min(0.4, Math.max(-0.4, (e.deltaMode === 1 ? d * 18 : d) * 0.0026)));
    };
    const mq = window.matchMedia(DARK);
    const redraw = () => game.draw();
    mq.addEventListener?.("change", redraw);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", payOut);
    lens.addEventListener("wheel", onWheel, { passive: false });
    for (const t of ["pointerdown", "pointerup", "keydown"]) lens.addEventListener(t, touch);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuMangekyo = game.dev;
    return () => {
      soon?.();
      ro?.disconnect();
      for (const io of eyes) io.disconnect();
      off();
      mq.removeEventListener?.("change", redraw);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", payOut);
      lens.removeEventListener("wheel", onWheel);
      for (const t of ["pointerdown", "pointerup", "keydown"]) lens.removeEventListener(t, touch);
      if (DEV) delete wnd.__muchuMangekyo;
      game.destroy();
    };
  }, [game]);

  // しゃしんを 大きく 出す（ドットの 字が 読めたら もういちど）。とじたら もとの 所へ
  const shot = g.shot;
  useEffect(() => {
    const cv = photoRef.current;
    const x = cv?.getContext("2d");
    if (!shot || !cv || !x || !headRef.current) {
      const b = backRef.current;
      backRef.current = null;
      if (b?.isConnected) {
        b.focus({ preventScroll: true });
        // しゃしんの ために うごかした ぶん、もとの 所が 見える ところまで もどす
        b.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
      }
      return;
    }
    const font = getComputedStyle(headRef.current).fontFamily;
    let gone = false;
    drawPhoto(x, cv.width, shot, font);
    document.fonts?.load(`50px ${font}`, nameOf(shot)).then(() => !gone && drawPhoto(x, cv.width, shot, font), () => {});
    nextRef.current?.focus({ preventScroll: true });
    if (nextRef.current) bring(cv, nextRef.current);
    return () => {
      gone = true;
    };
  }, [shot]);
  useEffect(() => {
    if (shown) return () => URL.revokeObjectURL(shown.url);
  }, [shown]);

  const light: Light = rec.light || (dark ? "yoru" : "asa");
  const n = rec.pieces.length;
  const has = rec.pieces.reduce((a, p) => a | (1 << p[1]), 0);
  const line = g.say || (g.hint === 0 ? SAY.first : g.hint === 1 ? SAY.turn : "");

  const gest = (f: () => void) => () => {
    primeAudio();
    f();
  };
  /** しゃしんを 出す（見える ところへ うごかすのは、出てから＝bring） */
  const openShot = (f: () => void) => {
    backRef.current = document.activeElement as HTMLElement | null;
    setSaid("");
    primeAudio();
    f();
  };
  /** 長押しの 画面を とじる（フォーカスは しゃしんの 箱へ） */
  const hide = () => {
    setShown(null);
    window.setTimeout(() => nextRef.current?.focus({ preventScroll: true }));
  };
  const putBack = () => {
    if (!shot) return;
    primeAudio();
    backRef.current = lensRef.current;
    game.restore(shot);
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    primeAudio();
    if (!game.down(e.nativeEvent)) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても まわせる */
    }
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!audioReady()) primeAudio();
    game.up(e.pointerId, e.type !== "pointerup");
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!d && e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    primeAudio();
    if (d) game.turnBy(d * STEP * (e.shiftKey ? 3 : 1));
    else if (!e.repeat) game.hop();
  };
  async function save(kind: "sq" | "wall") {
    if (busy || !shot || !headRef.current) return;
    const file = kind === "sq" ? "mangekyo.png" : "mangekyo-kabegami.png";
    setBusy(true);
    setSaid("");
    try {
      const cv = await picture(shot, kind, getComputedStyle(headRef.current).fontFamily);
      const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
      cv.width = cv.height = 0;
      if (!blob) throw new Error("no image");
      const touch = window.matchMedia("(pointer: coarse)").matches;
      const f = typeof File === "function" ? new File([blob], file, { type: "image/png" }) : null;
      if (f && touch && navigator.canShare?.({ files: [f] })) {
        try {
          await navigator.share({ files: [f], title: "白紙まんげきょう" });
          setSaid("画像を、共有の 画面に 出しました。");
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      if (touch) {
        setShown({ url, tall: kind === "wall" });
        return;
      }
      const a = document.createElement("a");
      a.href = url;
      a.download = file;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setSaid(`画像を 保存しました（${file}）。`);
    } catch {
      setSaid("保存できませんでした。もう一度 おしてみてね。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="hm-sec hs-my" aria-labelledby="hs-my-h">
      <div className="hm-wrap">
        <h2 id="hs-my-h" ref={headRef} className="hm-h2 px-title">
          白紙<wbr />まんげきょう
        </h2>
        <p className="hm-lead">
          <span className="keep">{"色の 紙を いれて、"}</span>
          <span className="keep">{"くるくる まわしてみよう。"}</span>
        </p>

        <div className={`hs-my-game is-${light}`}>
          <div className="hs-my-stage">
            <div className="hs-my-view" inert={!!shot}>
              <div
                ref={lensRef}
                className="hs-my-lens"
                role="slider"
                tabIndex={0}
                aria-label="まんげきょう（左右の やじるしキーで まわす）"
                aria-valuemin={0}
                aria-valuemax={359}
                aria-valuenow={g.deg}
                aria-valuetext={`${nb(g.deg, "ど")}、紙 ${nb(n, "まい")}、ひかりは ${LIGHT_NAME[light]}`}
                onPointerDown={onDown}
                onPointerMove={(e) => game.move(e.nativeEvent)}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onLostPointerCapture={onUp}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={onKey}
              >
                <span ref={ringRef} className="hs-my-ring" aria-hidden="true">
                  {DYES.map((c, i) => (
                    <i key={c} className={has & (1 << i) ? "is-in" : undefined} style={{ "--c": c, "--k": i } as CSSProperties} />
                  ))}
                </span>
                <canvas ref={cvRef} width={1} height={1} aria-hidden="true" />
                <span className="hs-my-glass" aria-hidden="true" />
                {g.hint === 1 && (
                  <svg className="hs-my-turn" viewBox="0 0 100 100" aria-hidden="true">
                    <path d={ARROWS} />
                    <path d={ARROWS} />
                  </svg>
                )}
                {g.flash > 0 && <span key={g.flash} className="hs-my-flash" aria-hidden="true" />}
              </div>
              <button type="button" className="hs-my-co is-tl" onClick={gest(game.light)} aria-label={`ひかりを かえる（いまは ${LIGHT_NAME[light]}）`}>
                <Icon d={ICON[light]} />
                {LIGHT_NAME[light]}
              </button>
              <button type="button" className="hs-my-co is-tr" onClick={gest(game.mirrors)} aria-label={`かがみの かずを かえる（いまは ${nb(MIRROR_NUM[rec.mirrors], "まい")}）`}>
                <Icon d={FAN[rec.mirrors]} />
                {`かがみ\u00a0${MIRROR_NUM[rec.mirrors]}`}
              </button>
              <button type="button" className="hs-my-co is-bl" onClick={gest(game.auto)} aria-pressed={quiet ? undefined : g.auto}>
                <Icon d={ICON.kuru} />
                {quiet ? "まわす" : "くるくる"}
              </button>
              <button type="button" className="hs-my-shiro" onClick={gest(game.tip)} aria-label="しろに きく">
                <span key={g.sayN} className={g.say ? "is-hop" : undefined}>
                  <DressedShiro size={46} fit />
                </span>
              </button>
              {line && (
                <p key={g.say ? g.sayN : `h${g.hint}`} className="hs-my-say" aria-hidden="true">
                  {line}
                </p>
              )}
            </div>

            <div className="hs-my-panel" inert={!!shot}>
              <div className="hs-my-cols" role="group" aria-label="紙の 色">
                {DYES.map((c, i) => (
                  <button key={c} type="button" style={{ "--c": c } as CSSProperties} aria-pressed={g.color === i} aria-label={DYE_NAMES[i]} onClick={gest(() => game.color(i))} />
                ))}
              </div>
              <div className={g.hint === 0 ? "hs-my-shps is-call" : "hs-my-shps"} role="group" aria-label="紙の かたち（おすと つつに 入る）" style={{ "--c": DYES[g.color] } as CSSProperties}>
                {SHAPES.map((name, s) => (
                  <button
                    key={name}
                    type="button"
                    style={{ "--k": s } as CSSProperties}
                    aria-label={`${name}を いれる`}
                    onClick={(e) => {
                      primeAudio();
                      game.add(s, e.currentTarget);
                    }}
                  >
                    <Shape s={s} />
                  </button>
                ))}
              </div>
              <div className="hs-my-main">
                <button type="button" className="hm-btn hm-btn--main" onClick={() => openShot(game.snap)}>
                  <Sprite name="camera" size={26} />
                  しゃしんを とる
                </button>
                <button type="button" className="hm-btn" onClick={gest(game.fill)}>
                  おまかせ
                </button>
              </div>
              <div className="hs-my-sub">
                <button type="button" aria-disabled={!n} onClick={gest(game.pull)}>
                  {`さいごの ${nb(1, "こを")} だす`}
                </button>
                <b>{`${n} / ${nb(MAX, "まい")}`}</b>
                <button type="button" aria-disabled={!n && !g.undo} onClick={gest(game.clear)}>
                  {!n && g.undo ? "さっきのに もどす" : "からっぽに する"}
                </button>
              </div>
            </div>

            {shot && (
              <div className="hs-my-photo" role="dialog" aria-label={`しゃしん「${nameOf(shot)}」`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), game.close())}>
                <canvas ref={photoRef} width={720} height={720} className={g.fresh ? "is-new" : undefined} role="img" aria-label={`${nameOf(shot)}（${shot.d.replaceAll("-", ".")}）`} />
                <p aria-live="polite">{said || (g.coin ? `${SAY.shot}（夢中コイン +1）` : g.fresh ? (shot.f & 1 ? SAY.both : SAY.shot) : "")}</p>
                <div className="hs-my-saves">
                  <button type="button" className="hm-btn" aria-disabled={busy} onClick={() => void save("sq")}>
                    しかくで ほぞん
                  </button>
                  <button type="button" className="hm-btn" aria-disabled={busy} onClick={() => void save("wall")}>
                    かべがみで ほぞん
                  </button>
                  {!g.fresh && (
                    <button type="button" className="hm-btn" onClick={putBack}>
                      つつに もどす
                    </button>
                  )}
                  <button ref={nextRef} type="button" className="hm-btn hm-btn--main" onClick={game.close}>
                    {g.fresh ? "つづける" : "とじる"}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="hs-my-side">
            <h3>アルバム</h3>
            <ol>
              {rec.album.map((e) => (
                <li key={idOf(e)}>
                  <button type="button" onClick={() => openShot(() => game.open(e))} aria-label={`${nameOf(e)}（${e.d.replaceAll("-", ".")}）を 見る`}>
                    <Thumb e={e} ready={g.ready} />
                  </button>
                </li>
              ))}
            </ol>
            <p>
              <span className="keep">しゃしんは、</span>
              <span className="keep">{`あたらしい ${nb(ALBUM, "まい")}が のこります。`}</span>
              <span className="keep">この 端末だけの 記録です。</span>
              <span className="hs-my-keys">
                <span className="keep">まるい 所を クリックすると、</span>
                <span className="keep">← → キーや ホイールでも まわせます。</span>
              </span>
            </p>
            <SoundSwitch />
          </div>
          <p className="sr-only" aria-live="polite">
            {g.sr}
          </p>
        </div>

        {shown && (
          <div className="hs-my-shown" role="dialog" aria-modal="true" aria-label="画像の ほぞん" onClick={hide} onKeyDown={(e) => (e.key === "Escape" ? hide() : e.key === "Tab" && e.preventDefault())}>
            <div onClick={(e) => e.stopPropagation()}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 手もとで 作った 画像（URL は この 画面だけ） */}
              <img src={shown.url} className={shown.tall ? "is-tall" : undefined} alt="白紙まんげきょうの しゃしん" />
              <p>
                <span className="keep">画像を 長押しして、</span>
                <span className="keep">「写真に 保存」などを えらんでね。</span>
              </p>
              <button type="button" className="hm-btn" autoFocus onClick={hide}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
