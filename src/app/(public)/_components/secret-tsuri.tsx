"use client";

/*
 * しろのつりぼり（ひみつのホーム）。v0.46.0（2026-12-05 ユーザー「16 周目も足す」）
 * 紙の さかなが およぐ 小さな池。しろが さんばしに すわって、つりを する。さかなは 16 しゅるい（secret-tsuri-data.ts）。
 * - なげる：［なげる］か、池を おす（そこへ なげる。指を すべらせたときは なげない）。キーは 池を えらんで スペースか Enter
 * - うきの まわりに さかなが 来て、つんつん（小さく しずむ）…のあと、ぐいっと しずむ「ひいてる！」。そのときに［つりあげる］。
 *   はやすぎ・おそすぎは にげる。かかったら、おしたり はなしたりして、さかなの しるしを 動く 緑の 中に（1.5〜3 秒。大きいほど むずかしい）
 * - 時間（朝・昼・夕方・夜）と 季節で、池の 色と 出やすい さかなが 少し かわる。金色の さかなは めったに 来ないが、つった数で 40 ひき目までには かならず
 * - つれたら 記録して、0.65 秒後に けっかの札、その 0.8 秒後（それより早く ページを離れたら、そのとき）に
 *   きょうのおねがい track("tsuri")（つれるたび）・はじめての しゅるいなら 夢中コイン addCoins（ふつう 1・めずらしい 2・とても めずらしい 3・まぼろし 10）・
 *   金色の さかななら ひみつ unlock("tsuri")
 * - 記録はその端末だけ（localStorage の muchu-tsuri。{ v: 1, got: { しゅるい: { n: つった数, best: いちばん大きい cm, day: はじめての日 } }, casts: なげた数, since: 金色の あとに つった数 }）
 * - コマを回すのは、動いているあいだだけ（さわらないで 40 秒たつと 休む）。ほかのタブ・白紙の演出・見えない所では止まる。
 *   はじめは絵も作らない（章が近づいたら 1 まい描く）。動きを減らす設定：波・うきの ゆれ・しぶきを 出さない
 * - 確かめる用（手元の画面だけ）：window.__muchuTsuri（peek・cast・bite・next・catchNow・win・lose・step・set・reset・time・sheet・press・release・again・phase）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { castable, COIN, DYES, FISH, fishPaths, fishSprite, FLOAT, GOLD_ID, GRIP, H, HAND, K, markOf, paintPond, RANK_NAME, SEAT, sceneOf, sizeOf, swimmable, W, weightOf, type Art } from "./secret-tsuri-data";
import { figureOf, getCloset } from "./secret-shiro";
import { audioReady, playNote } from "./secret-sound";
import { addCoins, emit, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-tsuri.css";

const clock = () => performance.now();
const rnd = () => Math.random();
const now = () => new Date();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const nb = (n: number, unit: string) => `${n}\u00a0${unit}`;
const dateText = (d: string) => (d ? `${Number(d.slice(5, 7))}\u00a0月 ${Number(d.slice(8, 10))}\u00a0日` : "");
/** つれてから：けっかの札・おねがいとコインとひみつ（ミリ秒）。さわらないで休むまで */
const [PANEL_MS, PAY_MS, SLEEP_MS] = [650, 800, 40_000];
/** 金色の さかなが かならず 来る 数（その前に つった数）・池に いる さかなの 数 */
const [SURE, POP] = [39, 5];

/* ───── その端末だけの記録（localStorage の muchu-tsuri） ───── */

type Got = { n: number; best: number; day: string };
type Rec = { v: 1; got: Readonly<Record<string, Got>>; casts: number; since: number };
const KEY = "muchu-tsuri";
const NO_REC: Rec = { v: 1, got: {}, casts: 0, since: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const int = (n: unknown, lo: number, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi ? n : null);

/** 知らない形・こわれた記録は、分かる所だけ使う */
function clean(o: unknown): Rec {
  if (!o || typeof o !== "object") return NO_REC;
  const v = o as Record<string, unknown>;
  const src = (v.got && typeof v.got === "object" ? v.got : {}) as Record<string, Record<string, unknown> | undefined>;
  const got: Record<string, Got> = {};
  for (const f of FISH) {
    const g = src[f.id];
    const n = int(g?.n, 1, 1e6);
    const best = int(g?.best, 1, 999);
    if (g && n && best) got[f.id] = { n, best, day: typeof g.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(g.day) ? g.day : "" };
  }
  return { v: 1, got, casts: int(v.casts, 0, 1e7) ?? 0, since: int(v.since, 0, 999) ?? 0 };
}
function readRec(): Rec {
  try {
    return clean(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return NO_REC; // 読めないブラウザでも 遊べる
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
  recSubs.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    recNow = readRec();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
const kinds = (r: Rec) => FISH.filter((f) => r.got[f.id]).length;
const total = (r: Rec) => FISH.reduce((s, f) => s + (r.got[f.id]?.n ?? 0), 0);

/* ───── しろの顔（sprites.tsx の絵の、顔だけ かえる） ───── */

type Rows = readonly string[];
type Face = "n" | "happy" | "wow" | "sad" | "focus";
const withFace = (f: Record<number, string>): Rows => SPRITES.shiro.map((r, i) => f[i] ?? r);
const FACES: Record<Face, Rows> = {
  n: SPRITES.shiro,
  happy: withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwcwwwwwwcwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." }),
  wow: withFace({ 6: "kwk.kwwwwwwwwwwk.k", 7: ".k..kwkkwwwwkkwk.k", 8: "....kwkkwwwwkkwkk.", 10: "....kwcwwkkwwcwk..", 11: "...kkwwwwkkwwwwk..", 12: "..k.kwwwwwwwwwwk.." }),
  sad: withFace({ 6: "kwk.kwwwwwwwwwwks.", 7: ".k..kwwwwwwwwwwkss", 8: "....kwwkwwwwkwwk..", 9: "....kwwkwwwwkwwk..", 10: "....kwcwwkkwwcwk..", 11: "...kkwwwkwwkwwwkk." }),
  focus: withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwwwkkwkkwk..", 10: "....kwwwwwkkkkwk.." }),
};

/* ───── 遊びの中身（canvas に 1 マス 1 ドットで描いて、CSS で 大きくする） ───── */

type Phase = "idle" | "cast" | "wait" | "bite" | "reel" | "land" | "done";
type Mode = "in" | "out" | "swim" | "rest" | "look" | "come" | "nib" | "peek" | "hook" | "flee";
type Fishy = { sp: number; x: number; y: number; vx: number; vy: number; tx: number; ty: number; face: number; mode: Mode; t: number; a: number; wary: number; wag: number; stop: number };
type Fx = { k: "ring" | "drop"; x: number; y: number; t: number; life: number; vx: number; vy: number; big: number };
type Reel = { x: number; v: number; z: number; w: number; amp: number; f: number; ph: number; p: number; tin: number; tout: number; tug: number; t: number; tick: number; from: readonly [number, number]; col: string; easy: boolean };
type Plan = { nibs: number; next: number; win: number; end: number; cm: number };
type Catch = { sp: number; cm: number; first: boolean; best: boolean; prev: number; coins: number };
type Ui = { phase: Phase; text: string; face: Face; view: Catch | null; held: boolean; hold: boolean };
const UI0: Ui = { phase: "idle", text: "池を おすと、そこへ なげるよ", face: "n", view: null, held: false, hold: false };
type Pop = { text: string; x: number; y: number; big: boolean; n: number };
type Hooks = { ui(u: Ui): void; say(t: string, now?: boolean): void; pop(p: Pop | null): void };
type Game = ReturnType<typeof createGame>;

/** しろの ことば */
const TEXT = {
  idle: "どこに なげようかな？", cast: "それっ！", wait: "うきを 見ていてね", come: "あ、さかなが 来たよ", nib: "つんつん… がまん、がまん", bite: "ひいてる！ いま！",
  reel: "おしたり はなしたりして、さかなを 緑の 中へ！", early: "はやすぎた！ にげちゃった", late: "あっ、えさを とられちゃった", lost: "おしい！ にげられちゃった",
  empty: "いったん あげたよ", gold: "あれ？ きらきら ひかる さかなが いる！",
};
/** 金色の あとに つった数で、金色が 来やすくなる */
const goldBoost = (since: number) => (since >= 30 ? 10 : since >= 20 ? 4 : 1);
/** 大きさ（cm）を きめる（まん中が 出やすい） */
function rollCm(sp: number) {
  const [lo, hi] = FISH[sp].cm;
  const t = rnd() < 0.06 ? Math.sqrt(rnd()) : (rnd() + rnd()) / 2;
  return Math.round(lo + (hi - lo) * t);
}

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  let c: CanvasRenderingContext2D | null = null;
  let art: Art | null = null;
  let kid: { el: HTMLCanvasElement; x: number; y: number } | null = null;
  let scene = sceneOf(now());
  let forced: { slot: number; season: number } | null = null;
  let ui = UI0;
  let phase: Phase = "idle";
  let fish: Fishy[] = [];
  const fx: Fx[] = [];
  let taker: Fishy | null = null;
  let plan: Plan | null = null;
  let reel: Reel | null = null;
  let bait = { x: 66, y: 63 };
  let flight = { x0: 0, y0: 0, x1: 0, y1: 0, t: 0, dur: 0.5 };
  let landing = { t: 0, x: 0, y: 0, sp: 0 };
  let dip = 0;
  let holding = false;
  let owe: { coins: number; gold: boolean; colors: boolean } | null = null;
  let devNext: number | null = null;
  let seen = true;
  let held = false;
  let gone = false;
  /** 時計：コマ・前のコマ・遊びの時間・起きている時刻まで・つぎに さかなが 来る時刻・つぎに いれかわる時刻・波・タイマー */
  let [raf, last, gt, awake, refill, swap, wave, panelT, payT] = [0, 0, 0, 0, 0, 30, 0, 0, 0];

  const sync = (p: Partial<Ui>) => {
    ui = { ...ui, ...p, phase };
    hooks.ui(ui);
  };
  const night = () => (forced ?? scene).slot === 3;
  /** さおの さき（ひくと たわむ） */
  const tip = () => {
    const bend = phase === "bite" ? 7 : phase === "reel" && reel ? 3 + reel.x * 7 : phase === "wait" ? 2 : 0;
    return { x: GRIP.x + 22 + (phase === "idle" ? 0 : 3), y: GRIP.y - 26 + bend };
  };
  const pick = <T,>(list: readonly T[]): T | undefined => list[Math.floor(rnd() * list.length)];

  /* ── さかな ── */

  /** (nx, ny) から r の中の、およげる所 */
  function spot(nx: number, ny: number, r: number) {
    for (let k = 0; k < 12; k++) {
      const a = rnd() * Math.PI * 2;
      const d = r * Math.sqrt(rnd());
      const [x, y] = [nx + Math.cos(a) * d, ny + Math.sin(a) * d];
      if (swimmable(x, y)) return [x, y] as const;
    }
    return [100, 50] as const;
  }
  /** つぎに 来る さかな（時間・季節・金色の あとに つった数。池に いる しゅるいは 少し 出にくく） */
  function roll() {
    const { slot, season } = forced ?? scene;
    const boost = goldBoost(getRec().since);
    const ws = FISH.map((_, i) => weightOf(i, slot, season) * (i === GOLD_ID ? boost : 1) * (fish.some((f) => f.sp === i) ? 0.5 : 1));
    let t = rnd() * ws.reduce((s, w) => s + w, 0);
    return Math.max(0, ws.findIndex((w) => (t -= w) < 0));
  }
  function spawn(sp = roll(), at?: readonly [number, number], quiet = false) {
    const [x, y] = at ?? spot(100, 56, 60);
    const f: Fishy = { sp, x, y, vx: 0, vy: 0, tx: x, ty: y, face: rnd() < 0.5 ? 1 : -1, mode: quiet ? "swim" : "in", t: 0, a: quiet ? 1 : 0, wary: 0, wag: rnd() * 2, stop: 0 };
    [f.tx, f.ty] = spot(x, y, 44);
    fish.push(f);
    if (sp === GOLD_ID && !quiet && phase === "idle") {
      sync({ text: TEXT.gold, face: "wow" });
      hooks.say(TEXT.gold);
    }
    return f;
  }
  function steer(f: Fishy, dt: number, spd: number) {
    const [dx, dy] = [f.tx - f.x, f.ty - f.y];
    const d = Math.hypot(dx, dy) || 1;
    const want = Math.min(spd, d * 1.8);
    const k = Math.min(1, dt * 3);
    f.vx += ((dx / d) * want - f.vx) * k;
    f.vy += ((dy / d) * want - f.vy) * k * 0.8;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.mode !== "come" && f.mode !== "look") f.face = f.vx > 1 ? 1 : f.vx < -1 ? -1 : f.face;
    f.wag += dt * (1.6 + Math.hypot(f.vx, f.vy) * 0.45);
    return d;
  }
  /** 口が うきに とどく所 */
  const mouth = (f: Fishy) => [bait.x - f.face * (sizeOf(f.sp).w / 2 - 1), bait.y + 2] as const;
  function flee(f: Fishy, wary: number) {
    const d = Math.hypot(f.x - bait.x, f.y - bait.y) || 1;
    [f.tx, f.ty] = spot(f.x + ((f.x - bait.x) / d) * 34, f.y + ((f.y - bait.y) / d) * 20, 14);
    Object.assign(f, { mode: "flee", wary: gt + wary });
  }
  function moveFish(f: Fishy, dt: number) {
    switch (f.mode) {
      case "in":
      case "out":
        // 水の 中から すうっと 出てくる・しずんで いく
        f.a = Math.max(0, Math.min(1, f.a + (f.mode === "in" ? dt : -dt) / 1.2));
        steer(f, dt, 5);
        if (f.mode === "in" && f.a >= 1) Object.assign(f, f === taker ? { mode: "come", face: bait.x >= f.x ? 1 : -1 } : { mode: "swim" });
        break;
      case "swim":
        if (steer(f, dt, 7 + (f.sp % 3)) < 2) Object.assign(f, { mode: "rest", t: 0.6 + rnd() * 1.8 });
        break;
      case "rest":
        [f.vx, f.wag] = [f.vx * 0.9, f.wag + dt];
        f.x += f.vx * dt;
        if ((f.t -= dt) <= 0) [f.mode, f.tx, f.ty] = ["swim", ...spot(f.x, f.y, 44)];
        break;
      case "look": {
        // うきに 気づいて、ちょっと 止まる
        [f.vx, f.vy, f.wag] = [f.vx * 0.85, f.vy * 0.85, f.wag + dt * 2];
        if ((f.t -= dt) > 0) break;
        const d = Math.hypot(f.x - bait.x, f.y - bait.y) || 1;
        if (f === taker) f.mode = "come";
        else [f.mode, f.tx, f.ty] = ["peek", bait.x + ((f.x - bait.x) / d) * 13, bait.y + ((f.y - bait.y) / d) * 8];
        if (f === taker && phase === "wait") sync({ text: TEXT.come });
        break;
      }
      case "come": {
        // うきの そばで いちど 止まって、ようすを 見る
        [f.tx, f.ty] = mouth(f);
        const d = steer(f, dt, f.stop > gt ? 0 : Math.max(5, Math.min(22, Math.hypot(f.x - bait.x, f.y - bait.y) / 2.5)));
        if (!f.stop && d < 11) f.stop = gt + 0.4 + rnd() * 0.5;
        if (d < 0.8) Object.assign(f, { mode: "nib", vx: 0, vy: 0 });
        break;
      }
      case "nib":
        [f.x, f.y, f.wag] = [...mouth(f), f.wag + dt * 3];
        break;
      case "peek":
        if (steer(f, dt, 6) < 1.5) Object.assign(f, { mode: "rest", t: 1 + rnd() * 1.5 });
        break;
      case "flee":
        if (steer(f, dt, 24) < 3) Object.assign(f, { mode: "rest", t: 1 });
        break;
      case "hook":
        f.wag += dt * 9;
        break;
    }
  }
  /** うきが おちた：近くの さかなは びっくり、1 ぴき（taker）が 気づいて 来る。ほかにも 見に来る */
  function notice() {
    const rec = getRec();
    // はじめての人（1 ぴきも つっていない、3 回目までの なげ）には、近くの ふつうの さかなが すぐ 来る
    const fresh = rec.casts <= 3 && !kinds(rec);
    const want = devNext ?? (rec.since >= SURE ? GOLD_ID : null);
    devNext = null;
    const near = (f: Fishy) => Math.hypot(f.x - bait.x, (f.y - bait.y) * 1.4);
    const ok = fish.filter((f) => f.mode !== "out" && f.wary < gt);
    for (const f of ok) if (near(f) < 9) flee(f, 3);
    const free = ok.filter((f) => f.mode !== "flee");
    let t: Fishy | undefined;
    if (want !== null) t = fish.find((f) => f.sp === want && f.mode !== "out") ?? spawn(want, spot(bait.x, bait.y, 30));
    else if (fresh) t = free.filter((f) => !FISH[f.sp].rank).sort((a, b) => near(a) - near(b))[0];
    else {
      const ws = free.map((f) => [1, 0.85, 0.7, 1.6][FISH[f.sp].rank] * (Math.exp(-near(f) / 30) + 0.12));
      let r = rnd() * ws.reduce((s, w) => s + w, 0);
      t = free[ws.findIndex((w) => (r -= w) < 0)];
    }
    t ??= spawn(roll(), spot(bait.x, bait.y, 28));
    taker = t;
    t.face = bait.x >= t.x ? 1 : -1;
    t.stop = 0;
    if (t.mode === "in") [t.a, t.tx, t.ty] = [Math.max(t.a, 0.4), ...mouth(t)];
    else Object.assign(t, { mode: "look", t: 0.3 + rnd() * 0.7 });
    for (const f of free) if (f !== t && near(f) < 40 && rnd() < 0.5) Object.assign(f, { mode: "look", t: 0.5 + rnd() });
    const rank = FISH[t.sp].rank;
    plan = { nibs: fresh ? 0 : [0, 1, 1, 2][rank] + Math.floor(rnd() * (rank === 3 ? 2 : 3)), next: 0, win: (fresh ? 1.6 : [1.2, 1, 0.85, 0.8][rank]) + (total(rec) < 3 ? 0.4 : 0), end: 0, cm: rollCm(t.sp) };
  }

  /* ── なげる・ひく・つれる ── */

  function cast(x: number, y: number) {
    if (phase !== "idle" || ui.view) return;
    const s = sceneOf(now());
    if (s.slot !== scene.slot || s.season !== scene.season) {
      scene = s;
      bake();
    }
    // 池の 中へ（なげられない所なら、まん中の ほうへ）
    let [tx, ty] = [Math.max(20, Math.min(W - 14, x)), Math.max(20, Math.min(H - 16, y))];
    for (let k = 0; !castable(tx, ty) && k < 40; k++) [tx, ty] = [tx + (100 - tx) * 0.12, ty + (52 - ty) * 0.12];
    const p = tip();
    phase = "cast";
    flight = { x0: p.x, y0: p.y + 8, x1: tx, y1: ty, t: 0, dur: 0.38 + Math.hypot(tx - p.x, ty - p.y) / 170 };
    bait = { x: tx, y: ty };
    const rec = getRec();
    saveRec({ ...rec, casts: rec.casts + 1 });
    sync({ text: TEXT.cast, face: "n" });
    hooks.say("なげました。");
    ring("swish", 0.35, [0]);
  }
  /** ボタン・キーで なげる：さかなの 近くか、池の まん中のほう */
  function castSomewhere() {
    const f = pick(fish.filter((x) => x.mode !== "out"));
    cast(f ? f.x + f.face * 14 : 96 + rnd() * 30, f ? f.y - 2 : 40 + rnd() * 30);
  }
  function plop() {
    phase = "wait";
    dip = 0;
    addRing(bait.x, bait.y, 6, 0.9);
    drops(bait.x, bait.y, 5);
    ring("pop", 0.3, [-7]);
    notice();
    sync({ text: TEXT.wait });
  }
  function nibble() {
    dip = gt + 0.18;
    addRing(bait.x, bait.y, 3, 0.5);
    ring("pop", 0.16, [9]);
    hooks.pop({ text: "つん", x: bait.x / W, y: bait.y / H, big: false, n: gt });
    sync({ text: TEXT.nib });
  }
  function bite() {
    if (!plan) return;
    phase = "bite";
    plan.end = gt + plan.win;
    addRing(bait.x, bait.y, 9, 1);
    drops(bait.x, bait.y, 8);
    ring("chip", 0.4, [12, 7], 0.06);
    ring("pop", 0.35, [-5]);
    sync({ text: TEXT.bite, face: "wow" });
    hooks.say("ひいてる！ いま つりあげて！", true);
    hooks.pop({ text: "ひいてる！", x: bait.x / W, y: bait.y / H, big: true, n: gt });
  }
  /** にげた・やめた（wary：その さかなが しばらく 来ない 秒。0 は やめただけ） */
  function miss(text: string, wary: number, say: string) {
    if (taker && wary) flee(taker, wary);
    else if (taker) taker.mode = "swim";
    for (const f of fish) if (f.mode === "look" || f.mode === "peek") Object.assign(f, { mode: "rest", t: 0.5 });
    [taker, plan, reel, holding, phase] = [null, null, null, false, "idle"];
    hooks.pop(null);
    sync({ text, face: wary ? "sad" : "n", hold: false });
    hooks.say(say);
    if (wary) ring("pluck", 0.3, [4, 0, -5], 0.1);
    else ring("swish", 0.2, [5]);
  }
  function hookIt() {
    if (!taker || !plan) return;
    const sp = taker.sp;
    const rank = FISH[sp].rank;
    const [lo, hi] = FISH[sp].cm;
    const q = (plan.cm - lo) / Math.max(1, hi - lo);
    const easy = !kinds(getRec()) && getRec().casts <= 3;
    phase = "reel";
    taker.mode = "hook";
    holding = true;
    // むずかしさ（.work/agent-tsuri/sim2.mjs：ふつうの人で ふつう 1.5〜2 秒・めずらしい 2〜3.5 秒。大きいほど 緑が せまく、うごきが はやい）
    reel = {
      x: 0.5, v: 0, z: 0.5, w: easy ? 0.56 : [0.46, 0.4, 0.36, 0.32][rank] - 0.04 * q, amp: easy ? 0.08 : [0.12, 0.16, 0.2, 0.22][rank] + 0.04 * q, f: [0.7, 0.8, 0.9, 1][rank] + 0.2 * q, ph: rnd() * 6,
      p: 0.3, tin: (easy ? 1.5 : [1.9, 2.1, 2.3, 2.5][rank]) + 0.4 * q, tout: easy ? 8 : [7, 6, 5.5, 5][rank], tug: rank >= 2 || q > 0.8 ? 1.5 + rnd() : 99, t: 0, tick: 0, from: [taker.x, taker.y], col: markOf(sp), easy,
    };
    hooks.pop(null);
    ring("pluck", 0.4, [0, 7], 0.05);
    sync({ text: TEXT.reel, face: "focus", hold: true });
    hooks.say("かかった！ おしたり はなしたりして、さかなを 緑の 中へ。");
  }
  function moveReel(r: Reel, dt: number) {
    r.t += dt;
    const half = r.w / 2;
    // はじめての 1 ぴきは、緑が しるしの ほうへ 少し よってくる（まき方を おぼえる あいだ）
    const z = r.easy ? r.z + (r.x - r.z) * Math.min(1, dt * 1.2) : 0.5 + r.amp * (0.6 * Math.sin(r.t * r.f + r.ph) + 0.4 * Math.sin(r.t * r.f * 1.7 + r.ph * 2));
    r.z = Math.max(half, Math.min(1 - half, z));
    r.v += (holding ? 3 : -2.2) * dt;
    r.v *= 1 - Math.min(1, 4 * dt);
    // 大きい さかなは ときどき ぐいっと ひく
    if (r.t > r.tug) {
      r.v -= 0.35;
      r.tug = r.t + 2 + rnd() * 1.5;
      if (taker) addRing(taker.x, taker.y, 4, 0.5);
    }
    r.x += r.v * dt;
    if (r.x < 0 || r.x > 1) [r.x, r.v] = [Math.max(0, Math.min(1, r.x)), 0];
    if (Math.abs(r.x - r.z) <= half) r.p += dt / r.tin;
    else if (r.t > 0.5) r.p -= dt / r.tout;
    if (holding && (r.tick -= dt) <= 0) {
      r.tick = 0.12;
      ring("chip", 0.07, [Math.round(r.p * 12)]);
    }
    if (taker) {
      // まくほど、さんばしへ 近づく
      const k = Math.min(1, Math.max(0, r.p - 0.32) / 0.68) * 0.75;
      taker.face = r.from[0] > GRIP.x + 22 ? -1 : 1;
      taker.x = r.from[0] + (GRIP.x + 22 - r.from[0]) * k + (calm() ? 0 : Math.sin(r.t * 13) * 0.8);
      taker.y = r.from[1] + (82 - r.from[1]) * k;
      bait = { x: taker.x + taker.face * (sizeOf(taker.sp).w / 2 - 1), y: taker.y - 2 };
    }
    if (r.p >= 1) landIt();
    else if (r.p <= 0) miss(TEXT.lost, 10, "にげられちゃった。もう一度 なげてみよう。");
  }
  /** つれた：記録は すぐ・札は 少しあと・おねがいと コインと ひみつは 札の あと */
  function landIt(sp = taker?.sp ?? 0, cm = plan?.cm ?? rollCm(sp)) {
    const f = FISH[sp];
    const rec = getRec();
    const prev = rec.got[f.id];
    const colors = FISH.filter((x, i) => i < 8 && rec.got[x.id]).length;
    const got = { ...rec.got, [f.id]: { n: (prev?.n ?? 0) + 1, best: Math.max(prev?.best ?? 0, cm), day: prev?.day || todayKey() } };
    saveRec({ ...rec, got, since: sp === GOLD_ID ? 0 : Math.min(999, rec.since + 1) });
    const view: Catch = { sp, cm, first: !prev, best: !!prev && cm > prev.best, prev: prev?.best ?? 0, coins: prev ? 0 : COIN[f.rank] };
    owe = { coins: view.coins, gold: sp === GOLD_ID, colors: colors < 8 && FISH.every((x, i) => i >= 8 || got[x.id]) };
    const [x, y] = taker ? [taker.x, taker.y] : [bait.x, bait.y];
    fish = fish.filter((o) => o !== taker);
    refill = gt + 2 + rnd() * 3;
    [taker, plan, reel, holding, phase] = [null, null, null, false, "land"];
    landing = { t: gt, x, y, sp };
    drops(x, y, 10);
    addRing(x, y, 8, 1);
    ring("pop", 0.4, [0]);
    ring(view.first ? "bell" : "box", 0.4, sp === GOLD_ID ? [0, 4, 7, 12, 16, 19, 24] : view.first ? [12, 16, 19, 24] : [0, 4, 7, 12], 0.09, 0.15);
    sync({ text: "やったー！", face: "happy", hold: false });
    window.clearTimeout(panelT);
    panelT = window.setTimeout(() => {
      phase = "done";
      sync({ view });
      hooks.say(`${f.name}が つれました。${nb(cm, "センチ")}。${view.first ? "はじめての さかな！" : view.best ? "いちばん 大きい きろく！" : ""}${view.coins ? `夢中コイン ${nb(view.coins, "まい")}。` : ""}`);
      payT = window.setTimeout(pay, PAY_MS);
    }, PANEL_MS);
    kick();
  }
  function pay() {
    window.clearTimeout(payT);
    const o = owe;
    if (!o) return;
    owe = null;
    track("tsuri");
    if (o.coins) addCoins(o.coins);
    if (o.gold) unlock("tsuri");
    if (o.colors) emit({ type: "toast", title: "8\u00a0色の さかな、ぜんぶ そろった！", sub: "同じ白から、それぞれの色へ。", color: "#7fd0f5" });
  }

  /* ── 絵 ── */

  const box = (x: number, y: number, w: number, h: number, col: string) => {
    if (!c) return;
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const rows = (list: Rows, x: number, y: number, pal: Record<string, string>) => list.forEach((row, j) => [...row].forEach((ch, i) => pal[ch] && box(x + i, y + j, 1, 1, pal[ch])));
  /** 2 次の 線（a から b へ、m の ほうへ たわむ）を 1 ドットずつ */
  function curve(ax: number, ay: number, mx: number, my: number, bx: number, by: number, col: string) {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 1.3) + 1;
    for (let i = 0; i <= n; i++) {
      const [t, u] = [i / n, 1 - i / n];
      box(u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by, 1, 1, col);
    }
  }
  function addRing(x: number, y: number, big: number, life: number) {
    if (!calm()) fx.push({ k: "ring", x, y, t: gt, life, vx: 0, vy: 0, big });
  }
  function drops(x: number, y: number, n: number) {
    for (let i = 0; !calm() && i < n; i++) fx.push({ k: "drop", x, y, t: gt, life: 0.45, vx: (rnd() - 0.5) * 40, vy: -20 - rnd() * 25, big: 0 });
  }
  /** 池の 絵と、いま 着ている しろ */
  function bake() {
    art = paintPond((forced ?? scene).slot, (forced ?? scene).season, mqDark.matches);
    const f = figureOf(getCloset());
    const [x0, y0, x1, y1] = f.box;
    const el = Object.assign(document.createElement("canvas"), { width: x1 - x0, height: y1 - y0 });
    const g = el.getContext("2d");
    g?.translate(-x0, -y0);
    for (const p of g ? [...f.under, ...f.over] : []) {
      g!.fillStyle = p.fill;
      g!.fill(new Path2D(p.d));
    }
    kid = { el, x: x0, y: y0 };
  }
  function draw() {
    if (!c || !art) return;
    const dark = night();
    const white = dark ? "#c6d4f5" : "#ffffff";
    c.globalAlpha = 1;
    c.drawImage(art.bg, 0, 0);
    // 波（わ）
    for (const f of fx) {
      if (f.k !== "ring") continue;
      const age = (gt - f.t) / f.life;
      const r = 1 + f.big * age;
      c.globalAlpha = Math.max(0, 1 - age) * 0.8;
      for (let a = 0; a < 6.28; a += 0.5 / r) box(f.x + Math.cos(a) * r * 1.7, f.y + 1 + Math.sin(a) * r * 0.7, 1, 1, dark ? "#8fa6d6" : "#ffffff");
    }
    // さかな（かげ・からだ。おくに いるものから）
    for (const f of [...fish].sort((a, b) => a.y - b.y)) {
      const { w, h } = sizeOf(f.sp);
      const [x, y, frame] = [Math.round(f.x - w / 2), Math.round(f.y - h / 2), Math.floor(f.wag) % 2];
      c.globalAlpha = f.a * 0.18;
      c.drawImage(fishSprite(f.sp, frame, f.face, K), x + 1, y + 2);
      // 金色の さかなは、まわりが ぼんやり ひかる
      c.globalAlpha = f.a * (calm() ? 0.5 : 0.35 + 0.25 * Math.sin(gt * 4));
      for (const [dx, dy] of f.sp === GOLD_ID ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : []) c.drawImage(fishSprite(f.sp, frame, f.face, "#fff3b0"), x + dx, y + dy);
      c.globalAlpha = f.a * (dark ? 0.95 : 0.9);
      c.drawImage(fishSprite(f.sp, frame, f.face), x, y);
      const k = Math.floor(gt * 5);
      if (f.sp === GOLD_ID && !calm() && k % 3 === 0) box(x + ((k * 7) % w), y + ((k * 3) % h), 1, 1, "#ffffff");
    }
    c.globalAlpha = 1;
    c.drawImage(art.top, 0, 0);
    // しろ（さんばしに すわる。つれたら ぴょん）
    const since = gt - landing.t;
    const hop = (phase === "land" || phase === "done") && since < 1.4 && Math.floor(since * 6) % 2 ? -2 : 0;
    if (kid) c.drawImage(kid.el, SEAT.x + kid.x, SEAT.y + kid.y + hop);
    // さお・いと・うき
    const p = tip();
    const bend = phase === "bite" || phase === "reel" ? 5 : 1;
    curve(GRIP.x, GRIP.y, GRIP.x + 9 + bend, GRIP.y - 14 + bend, p.x, p.y, dark ? "#d9a86a" : "#5f3c14");
    const sway = calm() ? 0 : Math.round(Math.sin(gt * 1.6));
    let fl: { x: number; y: number; n: number } | null = null;
    if (phase === "idle") curve(p.x, p.y, p.x + sway / 2, p.y + 4, (fl = { x: p.x + sway, y: p.y + 7, n: 6 }).x, fl.y, white);
    else if (phase === "cast") {
      const t = Math.min(1, flight.t / flight.dur);
      const [x, y] = [flight.x0 + (flight.x1 - flight.x0) * t, flight.y0 + (flight.y1 - flight.y0) * t - Math.sin(t * Math.PI) * 18];
      curve(p.x, p.y, (p.x + x) / 2, (p.y + y) / 2, x, y, white);
      fl = { x, y: y - 2, n: 6 };
    } else if (phase !== "land" && phase !== "done") {
      const tight = phase === "reel" || phase === "bite";
      curve(p.x, p.y, (p.x + bait.x) / 2, Math.max(p.y, bait.y) + (tight ? 0 : 6), bait.x, bait.y - 2, white);
      const bob = calm() || phase !== "wait" ? 0 : Math.round(Math.sin(gt * 2.3) * 0.6);
      fl = tight ? { x: bait.x, y: bait.y, n: 2 } : { x: bait.x, y: bait.y - 3 + bob + (gt < dip ? 1 : 0), n: 4 };
    }
    if (fl) rows(FLOAT.slice(0, fl.n), fl.x - 2, Math.round(fl.y), { k: K, r: "#e2453c", w: "#ffffff" });
    // つれた さかな（池から とびだして、しろの 上へ）
    if (phase === "land" || phase === "done") {
      const t = calm() ? 1 : Math.min(1, since / 0.7);
      const { w, h } = sizeOf(landing.sp);
      const [ex, ey] = [SEAT.x + 9, SEAT.y - 8];
      const [x, y] = [landing.x + (ex - landing.x) * t, landing.y + (ey - landing.y) * t - Math.sin(t * Math.PI) * 22];
      curve(p.x, p.y, (p.x + x) / 2, (p.y + y) / 2 - 4, x, y - h / 2, white);
      c.globalAlpha = 0.22;
      c.drawImage(fishSprite(landing.sp, 0, 1, K), Math.round(x - w / 2), Math.round(y + 6 - h / 2));
      c.globalAlpha = 1;
      c.drawImage(fishSprite(landing.sp, Math.floor(gt * 8) % 2, Math.floor(gt * 3) % 2 ? 1 : -1), Math.round(x - w / 2), Math.round(y - h / 2));
      // しろの 上に 来たら、きらきら
      for (let k = 0; t >= 1 && !calm() && k < 4; k++) {
        const a = gt * 2 + k * 1.57;
        if (Math.floor(gt * 6 + k) % 3) box(x + Math.cos(a) * (w / 2 + 3), y + Math.sin(a) * (h / 2 + 3), 1, 1, k % 2 ? "#fff3b0" : "#ffffff");
      }
    }
    // しぶき
    for (const f of fx) {
      if (f.k !== "drop") continue;
      const age = gt - f.t;
      c.globalAlpha = Math.max(0, 1 - age / f.life);
      box(f.x + f.vx * age, f.y + f.vy * age + 60 * age * age, 1, 1, white);
    }
    c.globalAlpha = 1;
    if (reel) gauge(reel);
  }
  /** まく ときの 帯（上に）：さかなの しるしを 緑の 中に。下の 線は 8 色で たまる */
  function gauge(r: Reel) {
    const [gx, gy, gw] = [24, 4, 112];
    box(gx - 5, gy - 2, gw + 10, 17, K);
    box(gx - 4, gy - 1, gw + 8, 15, "#ffffff");
    box(gx, gy + 1, gw, 7, "#c9d3e6");
    const [z0, zw] = [gx + Math.round((r.z - r.w / 2) * gw), Math.round(r.w * gw)];
    box(z0, gy + 1, zw, 7, "#5fbe85");
    box(z0, gy + 1, 1, 7, "#2f8f57");
    box(z0 + zw - 1, gy + 1, 1, 7, "#2f8f57");
    for (let k = 0; k < 8; k++) box(gx + (k * gw) / 8, gy + 10, Math.round((Math.max(0, Math.min(1, r.p * 8 - k)) * gw) / 8), 2, DYES[k]);
    const inside = Math.abs(r.x - r.z) <= r.w / 2;
    rows(["...kkk..", "k.kccck.", "kkcccckk", "k.kccck.", "...kkk.."], gx + r.x * gw - 4, gy + 2, { k: K, c: inside || Math.floor(gt * 6) % 2 ? r.col : "#ffffff" });
  }

  /* ── 時間 ── */

  const stopped = () => document.hidden || !seen || held || !c || gone;
  const busy = () => !ui.view && (phase !== "idle" || clock() < awake || fx.length > 0);
  function kick() {
    if (raf || stopped()) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(t: number) {
    raf = 0;
    if (stopped()) return;
    step(Math.min(0.05, Math.max(0, (t - last) / 1000)));
    last = t;
    draw();
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }
  function step(dt: number) {
    gt += dt;
    for (const f of [...fish]) {
      moveFish(f, dt);
      if (f.mode === "out" && f.a <= 0) fish = fish.filter((x) => x !== f);
    }
    if (fish.length < POP && gt > refill) {
      spawn();
      refill = gt + 3 + rnd() * 4;
    }
    // ときどき、さかなが いれかわる
    if (phase === "idle" && gt > swap) {
      swap = gt + 25 + rnd() * 20;
      const f = pick(fish.filter((x) => (x.mode === "swim" || x.mode === "rest") && x.sp !== GOLD_ID));
      if (f) f.mode = "out";
    }
    if (!calm() && gt > wave && clock() < awake) {
      wave = gt + 0.8 + rnd() * 1.2;
      const [x, y] = spot(100, 56, 64);
      fx.push({ k: "ring", x, y, t: gt, life: 1.4, vx: 0, vy: 0, big: 3 });
    }
    for (let i = fx.length - 1; i >= 0; i--) if (gt - fx[i].t > fx[i].life) fx.splice(i, 1);
    if (phase === "cast" && (flight.t += dt) >= flight.dur) plop();
    else if (phase === "wait" && taker?.mode === "nib" && plan) {
      if (!plan.next) plan.next = gt + 0.3 + rnd() * 0.4;
      else if (gt >= plan.next) {
        if (plan.nibs-- > 0) {
          nibble();
          plan.next = gt + 0.45 + rnd() * 0.65;
        } else bite();
      }
    } else if (phase === "bite" && plan && gt > plan.end) miss(TEXT.late, 8, "おそかった。えさを とられちゃった。");
    else if (phase === "reel" && reel) moveReel(reel, dt);
  }

  /* ── 押す・はなす・とめる ── */

  /** とめる（白紙の演出が はじまった）：池は 休む。つりの とちゅうなら、つぎに 押すと つづき */
  function hold() {
    holding = false;
    awake = 0;
    if (held || phase === "idle" || phase === "done") return;
    held = true;
    sync({ held, hold: false });
  }
  /** 押した・さわった：見えている・起きる（とめていたら、それだけで つづき） */
  function touch() {
    [seen, awake] = [true, clock() + SLEEP_MS];
    if (!held) return false;
    held = false;
    sync({ held });
    kick();
    return true;
  }
  const onTheme = () => c && (bake(), draw());
  const onVis = () => {
    holding = false;
    if (!document.hidden) kick();
  };
  const onBlur = () => api.release();
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", pay);
  window.addEventListener("blur", onBlur);

  const api = {
    /** 章が近づいた：はじめて 絵を 用意して、1 まい描く */
    near() {
      if (c || gone) return;
      c = cv.getContext("2d");
      if (!c) return;
      bake();
      for (let k = 0; k < POP; k++) spawn(undefined, undefined, true);
      awake = clock() + SLEEP_MS;
      draw();
      kick();
    },
    visible(v: boolean) {
      [seen, holding] = [v, holding && v];
      if (v) awake = clock() + SLEEP_MS;
      kick();
    },
    phase: () => phase,
    /** さわった・マウスが 来た：池が 起きる（とめていたのを つづけるのは、押したときだけ） */
    poke() {
      [seen, awake] = [true, clock() + SLEEP_MS];
      kick();
    },
    /** 押した（ボタン・池・キー）：なげる・つりあげる・まく */
    press() {
      if (touch() || ui.view) return;
      if (phase === "idle") castSomewhere();
      else if (phase === "wait") {
        if (taker?.mode === "nib") miss(TEXT.early, 8, "はやすぎた。さかなが にげちゃった。");
        else miss(TEXT.empty, 0, "いったん あげました。");
      } else if (phase === "bite") hookIt();
      else if (phase === "reel" && !holding) {
        holding = true;
        sync({ hold: true });
      }
      kick();
    },
    release() {
      if (!holding) return;
      holding = false;
      if (phase === "reel") sync({ hold: false });
    },
    /** 池を おした（x, y は 池の ドット）：そこへ なげる */
    tap(x: number, y: number) {
      if (touch() || ui.view) return;
      cast(x, y);
      kick();
    },
    hold,
    /** 札を とじて、もう一度 */
    again() {
      if (!ui.view) return;
      pay();
      phase = "idle";
      sync({ view: null, text: TEXT.idle, face: "n" });
      touch();
      kick();
    },
    /** Esc：札を とじる・つりを やめる */
    escape() {
      if (ui.view) api.again();
      else if (phase === "wait" || phase === "bite") miss(TEXT.empty, 0, "つりを やめました。");
    },
    destroy() {
      pay();
      gone = true;
      c = null;
      window.clearTimeout(panelT);
      window.cancelAnimationFrame(raf);
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", pay);
      window.removeEventListener("blur", onBlur);
    },
    /** 確かめる用（手元の画面だけ） */
    dev:
      process.env.NODE_ENV === "production"
        ? null
        : {
            peek: () => ({ phase, gt: Math.round(gt * 100) / 100, raf: raf > 0, held, seen, holding, ready: !!c, awake: Math.round(awake - clock()), view: ui.view, text: ui.text, bait, taker: taker && { id: FISH[taker.sp].id, mode: taker.mode, x: Math.round(taker.x), y: Math.round(taker.y) }, plan, reel: reel && { x: reel.x, z: reel.z, w: reel.w, p: reel.p }, fish: fish.map((f) => [FISH[f.sp].id, f.mode, Math.round(f.x), Math.round(f.y)]), scene: forced ?? scene, rec: getRec() }),
            cast: (x?: number, y?: number) => (x === undefined || y === undefined ? castSomewhere() : cast(x, y)),
            /** すぐ ひかせる（なげていなければ、なげてから） */
            bite: () => {
              if (phase === "idle") castSomewhere();
              if (phase === "cast") plop();
              if (phase !== "wait" || !taker || !plan) return false;
              [taker.mode, taker.x, taker.y, plan.nibs] = ["nib", ...mouth(taker), 0];
              bite();
              return true;
            },
            next: (id: string) => void (devNext = FISH.findIndex((f) => f.id === id)),
            catchNow: (id?: string, cm?: number) => {
              const sp = id ? FISH.findIndex((f) => f.id === id) : roll();
              [fish, plan, reel] = [fish.filter((x) => x !== taker), null, null];
              landIt(sp, cm ?? rollCm(sp));
            },
            win: () => reel && (reel.p = 1),
            lose: () => reel && (reel.p = 0.001),
            step: (sec: number) => void (Array.from({ length: Math.round(sec * 60) }, () => step(1 / 60)), draw()),
            set: (v: unknown) => saveRec(clean(v)),
            reset: () => saveRec(NO_REC),
            time: (slot: number | null, season = 3) => void ((forced = slot === null ? null : { slot, season }), bake(), draw()),
            /** 16 しゅるいを 1 まいに（s 倍。画像の data URL） */
            sheet: (s = 6) => {
              const el = Object.assign(document.createElement("canvas"), { width: 136 * s, height: 64 * s });
              const g = el.getContext("2d");
              if (g) Object.assign(g, { imageSmoothingEnabled: false, fillStyle: "#9ad6f5" }).fillRect(0, 0, el.width, el.height);
              FISH.forEach((_, i) => g?.drawImage(fishSprite(i, 0, 1), ((i % 4) * 34 + (32 - sizeOf(i).w) / 2) * s, (Math.floor(i / 4) * 16 + (15 - sizeOf(i).h) / 2) * s, sizeOf(i).w * s, sizeOf(i).h * s));
              return el.toDataURL();
            },
          },
  };
  return api;
}

/* ───── 画面 ───── */

const KEYS = new Set([" ", "Spacebar", "Enter"]);
/** さかなの 絵（ずかん・つれた札。ghost は かげ） */
function FishPic({ sp, size, ghost = false }: { sp: number; size: number; ghost?: boolean }) {
  const { w, h } = sizeOf(sp);
  return (
    <svg className="hs-fs-pic" viewBox={`0 0 ${w} ${h}`} width={(size * w) / 16} height={(size * h) / 16} shapeRendering="crispEdges" aria-hidden="true">
      {fishPaths(sp, ghost).map((p) => <path key={p.fill} fill={p.fill} d={p.d} />)}
    </svg>
  );
}

export function SecretTsuri() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const [alert, setAlert] = useState("");
  const [pop, setPop] = useState<Pop | null>(null);
  const [open, setOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const resRef = useRef<HTMLButtonElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** おした 指・マウス（すべらせたら なにも しない。done は 押したときに もう うごいた） */
  const tapRef = useRef<{ id: number; x: number; y: number; t: number; far: boolean; done: boolean } | null>(null);
  /** さいごに キーボードで あそんだか */
  const byKey = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, { ui: setUi, say: (t, now) => (now ? setAlert : setSaid)(t), pop: setPop });
    gameRef.current = g;
    const off = on((e) => e.type === "play" && g.hold());
    // 章が近づいたら（手があいたときに）描く・見えなくなったら止める
    const soon = (v: boolean) => v && (typeof requestIdleCallback === "function" ? requestIdleCallback(g.near, { timeout: 400 }) : setTimeout(g.near, 60));
    const see = (f: (v: boolean) => void, rootMargin: string) => {
      if (typeof IntersectionObserver === "undefined") return void f(true);
      const io = new IntersectionObserver((es) => f(es[es.length - 1].isIntersecting), { rootMargin });
      io.observe(stage);
      return () => io.disconnect();
    };
    const eyes = [see(soon, "500px 0px"), see(g.visible, "0px")];
    const wnd = window as unknown as Record<string, unknown>;
    if (g.dev) wnd.__muchuTsuri = { ...g.dev, press: g.press, release: g.release, again: g.again, phase: g.phase };
    return () => {
      off();
      for (const close of eyes) close?.();
      if (g.dev) delete wnd.__muchuTsuri;
      g.destroy();
      gameRef.current = null;
    };
  }, []);
  // 札が出たら：キーボードで あそんでいる人は、札の ボタンへ
  useEffect(() => {
    if (ui.view && byKey.current) resRef.current?.focus({ preventScroll: true });
  }, [ui.view]);
  // ふきだしは 少しで 消す
  useEffect(() => {
    if (!pop) return;
    const t = window.setTimeout(() => setPop(null), pop.big ? 1400 : 500);
    return () => window.clearTimeout(t);
  }, [pop]);

  const start = (g: Game, key: boolean) => {
    byKey.current = key;
    primeAudio();
    g.near();
    g.poke();
  };
  /** 押したままの 指・マウスを つかまえる（はなすまで まく） */
  const grab = (e: ReactPointerEvent<HTMLElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
  };
  /**
   * 押した（ボタン・池）。「ひいてる！」と まく ときは、押した その時に（間に合うように・はなすまで まく）。
   * なげる・やめるは、はなした時に（ページを うごかそうと すべらせた ときは、なにも しない）
   */
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gameRef.current;
    if (!g || (e.pointerType === "mouse" && e.button !== 0)) return;
    start(g, false);
    const now = g.phase() === "bite" || g.phase() === "reel";
    tapRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, far: false, done: now };
    if (!now) return;
    g.press();
    grab(e);
  };
  const up = () => {
    if (!audioReady()) primeAudio();
    gameRef.current?.release();
  };
  /** ボタン・キーで はじめたら、箱を ぜんぶ 見えるように（スマホは 下の タブの 上まで） */
  const show = () => {
    const b = stageRef.current?.parentElement;
    const r = b?.getBoundingClientRect();
    if (b && r && (r.top < 56 || r.bottom > window.innerHeight - (window.innerWidth < 1024 ? 57 : 0))) b.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const t = tapRef.current;
    if (t && t.id === e.pointerId && Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) t.far = true;
    if (e.pointerType === "mouse") gameRef.current?.poke();
  };
  const lift = (e: ReactPointerEvent<HTMLElement>) => {
    const [g, t] = [gameRef.current, tapRef.current];
    tapRef.current = null;
    up();
    if (!g || !t || t.done || t.id !== e.pointerId || t.far || e.timeStamp - t.t > 700) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (e.currentTarget === stageRef.current && g.phase() === "idle") g.tap(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H);
    else {
      g.press();
      show();
    }
  };
  const keyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    const g = gameRef.current;
    if (!g || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") return g.escape();
    if (!KEYS.has(e.key)) return;
    e.preventDefault();
    start(g, true);
    if (e.repeat) return;
    g.press();
    show();
  };
  const keyUp = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!KEYS.has(e.key)) return;
    e.preventDefault();
    gameRef.current?.release();
  };
  const lost = () => {
    tapRef.current = null;
    up();
  };
  const again = (book: boolean, e: { detail: number }) => {
    gameRef.current?.again();
    if (book) {
      setOpen(true);
      requestAnimationFrame(() => bookRef.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }));
    } else if (e.detail === 0) requestAnimationFrame(() => goRef.current?.focus());
  };

  const v = ui.view;
  const label = { idle: "なげる", cast: "…", wait: "ひいたら おす", bite: "つりあげる！", reel: "おして まく", land: "やったー！", done: "やったー！" }[ui.phase];
  const colors = FISH.slice(0, 8).filter((f) => rec.got[f.id]).length;
  const n = kinds(rec);

  return (
    <section className="hm-sec hs-fs" aria-labelledby="hs-fs-h">
      <div className="hm-wrap">
        <h2 id="hs-fs-h" className="hm-h2 px-title">
          しろの<wbr />つりぼり
        </h2>
        <p className="hm-lead">
          <span className="keep">紙の さかなが およぐ 池で、</span>
          <span className="keep">しろと つりを しよう。</span>
          <span className="keep">{"8\u00a0色の さかなを あつめてね。"}</span>
        </p>

        <div className="hs-fs-game">
          <div className="hs-fs-box">
            <div className="hs-fs-talk">
              <span className="hs-fs-shiro"><Pixels rows={FACES[ui.face]} size={34} /></span>
              <p className="hs-fs-say">{ui.text}</p>
            </div>
            <div
              ref={stageRef} className="hs-fs-stage" tabIndex={0} role="application" aria-label="しろの つりぼりの 池。スペースキーで なげる・つりあげる・まく" aria-describedby="hs-fs-keys"
              onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lost} onLostPointerCapture={lost}
              onKeyDown={keyDown} onKeyUp={keyUp} onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} width={W} height={H} aria-hidden="true" />
              {rec.casts === 0 && ui.phase === "idle" && <span className="hs-fs-hint" aria-hidden="true"><Pixels rows={HAND} size={30} /></span>}
              {pop && <span key={pop.n} className={pop.big ? "hs-fs-pop is-big" : "hs-fs-pop"} style={{ left: `${pop.x * 100}%`, top: `${pop.y * 100}%` }} aria-hidden="true">{pop.text}</span>}
              {ui.held && <span className="hs-fs-held">おすと つづき</span>}
            </div>
            <div className="hs-fs-btns" inert={!!v}>
              <button
                ref={goRef} type="button" className={`hs-fs-go is-${ui.phase}${ui.hold ? " is-hold" : ""}`} aria-disabled={ui.phase === "cast" || undefined}
                onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lost} onLostPointerCapture={lost} onKeyDown={keyDown} onKeyUp={keyUp} onContextMenu={(e) => e.preventDefault()}
                onClick={(e) => {
                  // 読み上げソフトなどの「押す」（指・マウス・キーは 上で）
                  if (e.detail !== 0 || !gameRef.current) return;
                  gameRef.current.press();
                  window.setTimeout(() => gameRef.current?.release(), 250);
                }}
              >
                {label}
              </button>
            </div>
            {v && (
              <div className="hs-fs-panel" onKeyDown={(e) => e.key === "Escape" && again(false, { detail: 0 })}>
                <div className={`hs-fs-res${v.sp === GOLD_ID ? " is-gold" : ""}`} role="group" aria-label={`${FISH[v.sp].name}が つれた`}>
                  <p className="hs-fs-res-t px-title">{v.sp === GOLD_ID ? "まぼろしの さかな！" : v.first ? "はじめての さかな！" : "つれた！"}</p>
                  <div className="hs-fs-res-in">
                    <FishPic sp={v.sp} size={sizeOf(v.sp).w > 20 ? 66 : 88} />
                    <div>
                      <p className="hs-fs-name">{FISH[v.sp].name}</p>
                      <p className="hs-fs-big"><b>{v.cm}</b>{"\u00a0cm"}</p>
                      <p className="hs-fs-tags">
                        {FISH[v.sp].rank > 0 && <span className="hs-fs-tag">{RANK_NAME[FISH[v.sp].rank]}</span>}
                        {v.best && <span className="hs-fs-tag">{`きろく こうしん（前は ${nb(v.prev, "cm")}）`}</span>}
                        {v.coins > 0 && <span className="hs-fs-tag is-coin">{`コイン +${v.coins}`}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="hs-fs-go2">
                    <button ref={resRef} type="button" className="hm-btn hm-btn--main" onClick={(e) => again(false, e)}>もういちど</button>
                    <button type="button" className="hm-btn" onClick={(e) => again(true, e)}>ずかんを 見る</button>
                  </div>
                  {v.sp === GOLD_ID && (
                    <span className="hs-fs-conf" aria-hidden="true">
                      {[...DYES, ...DYES].map((col, i) => <i key={i} style={{ background: col, left: `${3 + i * 6}%`, animationDelay: `${((i * 7) % 5) / 10}s` }} />)}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="hs-fs-side">
            <div className="hs-fs-card">
              <p className="hs-fs-dots" role="img" aria-label={`8\u00a0色の さかなを ${nb(colors, "色")} あつめた`}>
                {DYES.map((col, i) => <i key={col} className={rec.got[FISH[i].id] ? "is-on" : undefined} style={{ "--c": col } as CSSProperties} />)}
              </p>
              <p className="hs-fs-sum">
                <span className="keep">{`8\u00a0色：${colors}\u00a0/\u00a08`}</span>
                <span className="keep">{`ずかん：${n}\u00a0/\u00a0${FISH.length}`}</span>
                <span className="keep">{`つった かず：${nb(total(rec), "ひき")}`}</span>
              </p>
            </div>
            <button type="button" className="hm-btn hs-fs-open" aria-expanded={open} aria-controls="hs-fs-book" onClick={() => setOpen(!open)}>
              {`さかな ずかん（${n}\u00a0/\u00a0${FISH.length}）`}
            </button>
            <SoundSwitch />
            <p id="hs-fs-keys" className="hs-fs-keys">
              {["キーボードでも あそべます", "（池を えらんで、", "スペースで なげる・", "つりあげる、", "おしている あいだ まく）"].map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
          </div>
        </div>

        <div ref={bookRef} id="hs-fs-book" className="hs-fs-book" hidden={!open}>
          {open && <Book rec={rec} />}
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
        <p className="sr-only" aria-live="assertive">{alert}</p>
      </div>
    </section>
  );
}

/** さかな ずかん（16 しゅるい。つっていない さかなは かげと ヒント） */
function Book({ rec }: { rec: Rec }) {
  return (
    <>
      <h3 className="hs-fs-h3">さかな ずかん</h3>
      <ul className="hs-fs-list">
        {FISH.map((f, i) => {
          const g = rec.got[f.id];
          return (
            <li key={f.id} className={g ? `is-got r${f.rank}` : `r${f.rank}`}>
              <FishPic sp={i} size={sizeOf(i).w > 20 ? 40 : 52} ghost={!g} />
              <b>{g ? f.name : "？？？"}</b>
              {g ? (
                <>
                  <small>{`いちばん 大きい ${nb(g.best, "cm")}・${nb(g.n, "ひき")}`}</small>
                  <small>{f.note}</small>
                  {g.day && <small>{`はじめて：${dateText(g.day)}`}</small>}
                </>
              ) : (
                <small>{`ヒント：${f.hint}`}</small>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
