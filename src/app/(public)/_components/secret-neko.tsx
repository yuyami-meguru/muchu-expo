"use client";

/*
 * ねこが ねてるよ（ひみつのホーム）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * ゆきの マスの 下で、かみの ねこが ねている。おすと ゆきが ふわっと どいて、まわり 8 マスの ねこの 数が 出る（0 なら まわりも いっしょに どく）。
 * ねこの いない ゆきを ぜんぶ どかしたら クリア：よるに なって、ねこたちに 8 色の ふとんが かかる。
 * - めん（ちいさい 8×8・ふつう 9×11・むずかしい 10×14・きょうの ねこ）は、数字だけで さいごまで とける ものだけ（「かん」は いらない。secret-neko-engine.ts）。
 *   はじめの 1 回は いつも だいじょうぶ（広く ひらく）。きょうの ねこ・おなじ めんは、あしあとの マスが はじまり（どこを おしても そこから）
 * - ふだ：ながおし（0.35 秒）・右クリック・［ふだ］・F キーで「ねこ」の ふだ。ふだの マスは どかない。ふだが そろった 数字を おすと、のこりの ゆきが いっぺんに どく。
 *   そろっていない 数字を おすと、かぞえる 8 マスを わくで 見せる
 * - ねこを おこしたら：「にゃ？」→ のび → おさんぽへ（あしあとが のこる）。［もういちど］は おなじ めん。ちいさい めんの 1 回目だけ、また ねてくれる（ふだが 立つ）
 * - ヒント：いまの 数字だけから わかる「だいじょうぶな ゆき」と、その わけの 数字が ひかる（わけに つかった ねこには ふだ）。時間 +10 秒
 * - おまけ：どかすと その 数字の 音（1＝ド … 8＝高い ド。数字の 色も バンダナの 8 色の じゅん）・みみや しっぽが ぴくっ（数字から もう わかる ねこ だけ。
 *   ひみつは ばらさない）・8 しゅるいの ねこを あつめる「ねこ ずかん」・ぜんぶ あつめると しろも いっしょに ねる・よるの ねこを おすと「むにゃ…」と ねがえり
 * - ほうび：記録は クリアした とき すぐ。よるの 絵が 出て 0.8 秒後（それより 早く つぎの めん・ページを はなれるなら そのとき）に track("neko")・
 *   その 大きさで はじめてなら addCoins(1)・きょうの ねこは 1 日 1 回 addCoins(1)・むずかしいなら unlock("neko")
 * - 記録は その端末だけ（localStorage の muchu-neko。{ v: 1, wins: { 大きさ: 回数 }, best: { 大きさ: ミリ秒 }, daily: { day, ms } | null, cats: 会った ねこ, paid: コインを わたした しるし }）。
 *   読めない・書けない ブラウザでも あそべる
 * - うごきは CSS と WAAPI だけ（rAF なし）。マスは 章が 近づいてから。遠く・かくれた タブ・白紙の 演出の あいだは 時計と くりかえす うごきを とめる
 * - キー：矢印・Home・End で えらぶ・Enter／Space で どかす・F で ふだ・H で ヒント
 * - 確かめる用（手元の 画面だけ）：window.__muchuNeko（state()・solveStep()・win()・size(name)・tap(i)・sign(i)・wake()・peek(i)）
 */
import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { useDay } from "./secret-day";
import { CATS, POSE, SIZES, castOf, dailyOf, hintOf, makeField, nearOf, rng, seatOf, sureCats, sweep, type Field, type SizeId } from "./secret-neko-engine";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-neko.css";

const DEV = process.env.NODE_ENV !== "production";
const now = () => performance.now();
const rand = () => Math.random();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** ながおしが きいた しるしに、ぶるっ（できる スマホだけ） */
const buzz = () => void (!calm() && navigator.userActivation?.hasBeenActive && navigator.vibrate?.(10));
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 1 ぴき・2 ひき・3 びき… */
const hiki = (n: number) => nb(n, n % 10 === 3 ? "びき" : n > 0 && [0, 1, 6, 8].includes(n % 10) ? "ぴき" : "ひき");
const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
/** 音（［音を出す］の 人だけ）。ns は 高さ（ド＝0）、gap 秒ずつ、at 秒 あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0, bus?: Bus | null) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, bus, at + k * gap));
}
/** こもりうた（この 遊びの ための ふし。[はく, 高さ]）と、ひくい 音 */
const SONG: readonly (readonly [number, number])[] = [[0, 7], [2, 4], [3, 2], [4, 4], [6, 9], [8, 7], [9, 4], [12, 5], [14, 2], [15, 4], [16, 0], [18, 2], [20, -1], [21, 0]];
const BASS = [-12, -5, -7, -12, -7, -12, -5, -12];

/** ミリ秒：ながおし・おきてから のび／あるく／また ねる・クリアから よる・おねがいまで・ボタンを 押せるまで・わくを 見せる・てが とまったら */
const T = { long: 350, stretch: 900, walk: 1750, nap: 1700, night: 1500, pay: 800, arm: 450, look: 2400, idle: 15_000 };
const HINT_MS = 10_000;
const MODES: readonly { id: SizeId; name: string[] }[] = [
  { id: "s", name: ["ちいさい"] },
  { id: "m", name: ["ふつう"] },
  { id: "l", name: ["むずか", "しい"] },
  { id: "d", name: ["きょうの", " ", "ねこ"] },
];
const NAMES: Record<SizeId, string> = { s: "ちいさい", m: "ふつう", l: "むずかしい", d: "きょうの ねこ" };

/* ───── その端末だけの 記録（localStorage の muchu-neko） ───── */

const KEY = "muchu-neko";
type Rec = { v: 1; wins: Record<string, number>; best: Record<string, number>; daily: { day: string; ms: number } | null; cats: number[]; paid: string[] };
const NO_REC: Rec = { v: 1, wins: {}, best: {}, daily: null, cats: [], paid: [] };
const isDaily = (p: string) => p.startsWith("daily:");
/** わたした しるし：きょうの ねこは 新しい 14 日ぶん だけ のこす */
const trim = (paid: readonly string[]) => [...paid.filter((p) => !isDaily(p)), ...paid.filter(isDaily).sort().slice(-14)];
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const isMs = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max;
    const nums = (x: unknown, max: number) => {
      const src = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
      const out: Record<string, number> = {};
      for (const id of Object.keys(SIZES)) {
        const v = src[id];
        if (isMs(v, max)) out[id] = v;
      }
      return out;
    };
    const d = (o.daily && typeof o.daily === "object" ? o.daily : {}) as { day?: unknown; ms?: unknown };
    const daily = typeof d.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.day) && isMs(d.ms, 36e5) ? { day: d.day, ms: d.ms } : null;
    const has = Array.isArray(o.cats) ? (o.cats as unknown[]) : [];
    const paid = (Array.isArray(o.paid) ? (o.paid as unknown[]) : []).filter((p): p is string => typeof p === "string" && /^(?:[sml]|daily:\d{4}-\d{2}-\d{2})$/.test(p));
    return { v: 1, wins: nums(o.wins, 1e6), best: nums(o.best, 36e5), daily, cats: CATS.map((_, i) => i).filter((i) => has.includes(i)), paid: trim([...new Set(paid)]) };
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
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 遊びの 中身 ───── */

/** ready：はじめの 1 回を まつ・nap：おきたけど また ねる・woke：おこしちゃった・won：ねこが 見える・done：よる */
type Phase = "ready" | "play" | "nap" | "woke" | "won" | "done";
type Mark = { n: number; i: number };
type Res = { ms: number; better: boolean; coin: boolean; fresh: number[]; full: boolean };
type Snap = {
  near: boolean; away: boolean; round: number;
  size: SizeId; day: string; f: Field | null; kind: Int8Array | null;
  /** 見えている 数字（ゆきは -1）・ふだ・どいた じゅん（うごきの おくれ） */
  seen: Int8Array; sign: Uint8Array; wave: Int16Array;
  phase: Phase; tool: "sweep" | "sign"; pardon: boolean; hints: number; res: Res | null; armed: boolean;
  say: string; mood: "" | "happy" | "oh" | "zzz"; live: string;
  /** ひかる ゆき（ヒント）と わけの 数字・8 マスの わく・だめの ゆれ・みみや しっぽ・おきた ねこ・ふわっ（つぶ）・ヒントを すすめる */
  glow: { cells: number[]; by: number[] } | null; look: Mark | null; shake: Mark | null; peek: (Mark & { tail: boolean }) | null;
  wake: { i: number; step: 0 | 1 | 2 } | null; puff: { n: number; cells: { i: number; d: number }[] } | null; nudge: boolean;
};
const CHAT = ["ねこは ゆきの 下が あったかいんだって", "かどの 数字は、3\u00a0マス だけ かぞえるよ", "ふだを 立てると、うっかり しないよ", "8\u00a0しゅるいの ねこに 会えるかな", "しーっ… みみを すまして ごらん"];
const HELLO = "しーっ！ すきな ゆきを おしてね";
const PAW = "あしあとの ゆきから はじめよう";
/** 音の 高さ（ひろがる ゆき） */
const DRIFT = [0, 2, 4, 7, 9, 12, 14, 16, 19];

function createGame() {
  const subs = new Set<() => void>();
  const owe = { track: false, unlock: false, coin: "" };
  const holds = new Set<string>();
  /** 時計（ためた ミリ秒・うごきはじめた 時刻）・しるしの 番号・さいごに おした マス */
  let [acc, since, ev, at] = [0, 0, 0, 0];
  let timers: number[] = [];
  let [payT, lookT, peekT, idleT] = [0, 0, 0, 0];
  let bus: Bus | null = null;

  const blank = (size: SizeId, prev?: Snap): Snap => {
    const n = SIZES[size].w * SIZES[size].h;
    const day = size === "d" ? todayKey() : "";
    const daily = day ? dailyOf(day) : null;
    return {
      near: prev?.near ?? false, away: prev?.away ?? false, round: prev ? prev.round + 1 : 0,
      size, day, f: daily?.f ?? null, kind: daily?.kind ?? null, seen: new Int8Array(n).fill(-1), sign: new Uint8Array(n), wave: new Int16Array(n),
      phase: "ready", tool: "sweep", pardon: false, hints: 0, res: null, armed: false, say: HELLO, mood: "", live: "",
      glow: null, look: null, shake: null, peek: null, wake: null, puff: null, nudge: false,
    };
  };
  let snap = blank(getRec().wins.s ? "m" : "s");
  const set = (p: Partial<Snap>) => {
    snap = { ...snap, ...p };
    for (const f of subs) f();
  };
  /** ふきだしと、読みあげ（なければ おなじ ことば） */
  const tell = (say: string, live = say, mood: Snap["mood"] = "") => set({ say, mood, live: snap.live === live ? `${live}\u00a0` : live });
  const wait = (ms: number, f: () => void) => void timers.push(window.setTimeout(f, calm() ? Math.min(ms, 400) : ms));
  function hush() {
    bus?.stop();
    bus = null;
  }

  /* 時計：あそんでいる あいだだけ。遠く・かくれた タブ・白紙の 演出では とまる */
  const running = () => snap.phase === "play" && !holds.size;
  const time = () => Math.min(3_599_000, acc + (since ? now() - since : 0));
  function tick() {
    if (running() && !since) since = now();
    if (!running() && since) {
      acc = time();
      since = 0;
    }
  }
  function hold(why: string, v: boolean) {
    if (v) holds.add(why);
    else holds.delete(why);
    tick();
    if (snap.away !== holds.size > 0) set({ away: holds.size > 0 });
    idle();
  }
  /** しばらく てが とまったら、ヒントの ボタンを ゆらす。みみも ぴくっ */
  function idle() {
    window.clearTimeout(idleT);
    if (!running()) return;
    idleT = window.setTimeout(() => {
      if (!snap.nudge && !snap.glow) {
        set({ nudge: true });
        tell("こまったら、ヒントを おしてね");
      }
      peek(at, 99);
      idle();
    }, T.idle);
  }

  const left = () => (snap.f ? snap.seen.length - snap.f.cats - snap.seen.reduce((a, v) => a + (v >= 0 ? 1 : 0), 0) : 99);
  const around = (i: number) => nearOf(SIZES[snap.size].w, SIZES[snap.size].h)[i];

  /** みみ・しっぽが ぴくっ：i の ちかく（r マス）の、数字から もう わかる ねこ だけ（ふだの ない もの） */
  function peek(i: number, r: number) {
    const { f, seen, sign } = snap;
    if (!f || !running() || calm()) return;
    const far = (j: number) => Math.max(Math.abs((j % f.w) - (i % f.w)), Math.abs(Math.floor(j / f.w) - Math.floor(i / f.w)));
    const list = sureCats(f, seen).filter((j) => !sign[j] && far(j) <= r);
    if (list.length) set({ peek: { n: ++ev, i: list[Math.floor(rand() * list.length)], tail: rand() < 0.35 } });
  }

  /** はじめの 1 回：めんが なければ つくって、はじまりの マスから ひらく */
  function begin(i: number) {
    let { f, kind } = snap;
    if (!f) {
      const r = rng(Math.floor(rand() * 2 ** 32));
      f = makeField(snap.size, i, r).f;
      kind = seatOf(f, castOf(SIZES[snap.size].cast, getRec().cats, r), r);
    }
    acc = since = 0;
    set({ f, kind, phase: "play" });
    tick();
    open([f.start]);
  }
  /** ゆきを どかす（ねこの いない マス だけ） */
  function open(cells: readonly number[]) {
    const f = snap.f;
    if (!f) return;
    const first = snap.seen.every((v) => v < 0);
    const [seen, wave] = [snap.seen.slice(), snap.wave.slice()];
    const out = cells.flatMap((c) => sweep(f, seen, c, snap.sign));
    if (!out.length) return;
    for (const q of out) wave[q.i] = q.d;
    at = cells[0];
    const far = Math.max(...out.map((q) => q.d));
    // ヒントの ひかりは、のこりの ゆきにだけ
    const led = !!snap.glow;
    const lit = snap.glow?.cells.filter((c) => seen[c] < 0);
    set({ seen, wave, puff: { n: ++ev, cells: out }, glow: snap.glow && lit?.length ? { ...snap.glow, cells: lit } : null, look: null, nudge: false });
    ring("swish", 0.16, [0]);
    ring("box", 0.26, [...new Set(cells.map((c) => seen[c]).filter((v) => v > 0))].slice(0, 4).map((v) => SCALE[v - 1]), 0.07);
    if (far) ring("pop", 0.14, DRIFT.slice(0, far), 0.05, 0.04);
    const n = left();
    if (!n) return win();
    const news = out.length > 1 ? `${nb(out.length, "まい")} どいたよ。` : `${seen[at]}。まわりに ねこが ${hiki(seen[at])}。`;
    if (first && snap.size === "s" && !getRec().wins.s) teach();
    else if (n <= 3) tell(`あと ${nb(n, "まい")}！ そーっとね`);
    else if (first || out.length > 11) tell("ふわーっ！", news, "happy");
    else if (led && !snap.glow) tell("その ちょうし！", news, "happy");
    else set({ live: news });
    window.clearTimeout(peekT);
    if (rand() < 0.6) peekT = window.setTimeout(() => peek(at, 3), 700);
    idle();
  }
  /** はじめての 人に：すぐ わかる 数字（まわりの ゆきが ちょうど その 数）を 1 つ えらんで、かぞえる 8 マスを 見せる */
  function teach() {
    const i = snap.seen.findIndex((v, j) => v > 0 && around(j).filter((k) => snap.seen[k] < 0).length === v);
    const say = "数字は、まわり 8\u00a0マスに いる ねこの 数だよ";
    tell(say);
    if (i < 0) return;
    wait(1600, () => {
      // もう あそびはじめていたら、じゃまを しない
      if (snap.phase !== "play" || snap.say !== say) return;
      look(i);
      tell(`この ${snap.seen[i]} の まわりには、ねこが ${hiki(snap.seen[i])}！`);
    });
  }
  function look(i: number) {
    window.clearTimeout(lookT);
    set({ look: { n: ++ev, i } });
    lookT = window.setTimeout(() => set({ look: null }), T.look);
  }
  /** ひらいた 数字を おした：ふだが そろっていれば のこりを いっぺんに、そうでなければ かぞえる マスを 見せる */
  function number(i: number) {
    const { f, seen } = snap;
    const v = seen[i];
    const snow = around(i).filter((j) => seen[j] < 0);
    if (v < 1 || !f || !snow.length) return;
    const rest = snow.filter((j) => !snap.sign[j]);
    const signs = snow.length - rest.length;
    if (signs === v && rest.length) {
      const cat = rest.find((j) => f.cat[j]);
      return cat === undefined ? open(rest) : wakeUp(cat);
    }
    ring("box", 0.18, [SCALE[v - 1]]);
    look(i);
    if (signs > v) tell(`${v} なのに、ふだが ${nb(signs, "まい")}。1\u00a0まい ちがうかも？`);
    else tell(rest.length ? `まわりの ${nb(around(i).length, "マス")}に、ねこが ${hiki(v)} いるよ` : "ここは もう ばっちり！");
  }
  function sign(i: number) {
    if (snap.phase !== "play" || snap.seen[i] >= 0) return;
    const next = snap.sign.slice();
    next[i] = next[i] ? 0 : 1;
    at = i;
    ring("pluck", 0.3, next[i] ? [7, 12] : [5, 0], 0.06);
    // ヒントの ひかりは、その マスに 立てた ときだけ きえる
    set({ sign: next, nudge: false, glow: snap.glow?.cells.includes(i) ? null : snap.glow });
    if (next[i]) tell("ここに ねこが いるんだね", "ふだを 立てたよ。");
    else tell("ふだを とったよ");
    idle();
  }
  function tap(i: number) {
    if (snap.phase === "ready") return begin(i);
    if (snap.phase !== "play" || !snap.f) return;
    if (snap.seen[i] >= 0) return number(i);
    if (snap.tool === "sign") return sign(i);
    if (snap.sign[i]) {
      ring("chip", 0.12, [-5]);
      set({ shake: { n: ++ev, i } });
      return tell("ふだが あるよ。ながおしで とれるよ");
    }
    if (snap.f.cat[i]) return wakeUp(i);
    open([i]);
  }
  /** ねこを おこした（ちいさい めんの 1 回目は、また ねてくれる） */
  function wakeUp(i: number) {
    const pardon = snap.size === "s" && !snap.pardon;
    at = i;
    window.clearTimeout(peekT);
    window.clearTimeout(idleT);
    set({ phase: pardon ? "nap" : "woke", wake: { i, step: 0 }, glow: null, look: null, peek: null, armed: false });
    tick();
    ring("pluck", 0.4, [9, 14, 12], 0.07);
    if (pardon) {
      tell("あっ…！ しーっ、しーっ…", "ねこが おきた！", "oh");
      wait(T.stretch, () => {
        set({ wake: { i, step: 1 } });
        ring("box", 0.2, [7, 4, 2, 0], 0.16);
      });
      wait(T.nap, () => {
        const s = snap.sign.slice();
        s[i] = 1;
        set({ phase: "play", wake: null, sign: s, pardon: true });
        tick();
        tell("ふぅ… また ねちゃった。つぎは きを つけて！", "ねこは また ねたよ。ふだを 立てておいたよ。");
        idle();
      });
      return;
    }
    tell("あっ、おきちゃった！", "ねこが おきちゃった。おさんぽに いくよ。", "oh");
    wait(T.arm, () => set({ armed: true }));
    wait(T.stretch, () => {
      set({ wake: { i, step: 1 } });
      ring("pluck", 0.22, [0, 4, 9], 0.12);
    });
    wait(T.walk, () => {
      set({ wake: { i, step: 2 }, say: "おさんぽに いったよ。\nもういちど やってみる？", mood: "" });
      ring("pop", 0.12, [0, 4, 0, 4, 0, 4], 0.22);
    });
  }
  function win() {
    const { f, kind, size, day } = snap;
    if (!f || !kind) return;
    const ms = Math.max(1, Math.round(time()));
    const rec = getRec();
    const fresh = CATS.map((_, k) => k).filter((k) => kind.includes(k) && !rec.cats.includes(k));
    const cats = [...rec.cats, ...fresh].sort((a, b) => a - b);
    const key = size === "d" ? `daily:${day}` : size;
    const was = size !== "d" ? (rec.best[size] ?? 0) : rec.daily?.day === day ? rec.daily.ms : 0;
    owe.track = true;
    owe.unlock = size === "l";
    owe.coin = rec.paid.includes(key) ? "" : key;
    saveRec({
      wins: { ...rec.wins, [size]: (rec.wins[size] ?? 0) + 1 },
      best: { ...rec.best, [size]: Math.min(rec.best[size] ?? ms, ms) },
      daily: size === "d" ? { day, ms: was ? Math.min(was, ms) : ms } : rec.daily,
      cats,
    });
    // のこった ゆきも、さいごの マスから 近い じゅんに どく（下から ねこが 見える）
    const wave = snap.wave.slice();
    const off = (j: number) => ((j % f.w) - (at % f.w)) ** 2 + (Math.floor(j / f.w) - Math.floor(at / f.w)) ** 2;
    [...f.cat.keys()].filter((j) => f.cat[j]).sort((a, b) => off(a) - off(b)).forEach((j, k) => (wave[j] = k));
    window.clearTimeout(idleT);
    window.clearTimeout(peekT);
    set({ phase: "won", wave, peek: null, res: { ms, better: !!was && ms < was, coin: !!owe.coin, fresh, full: cats.length === CATS.length } });
    tick();
    tell("ゆきが ぜんぶ どいた！ みんな ねてる…", "クリア！", "happy");
    ring("box", 0.28, [0, 4, 7, 12, 16], 0.09, 0.1);
    wait(T.night, night);
  }
  function night() {
    const r = snap.res;
    if (snap.phase !== "won" || !r) return;
    set({ phase: "done" });
    const news = `${r.better ? "さいこう きろく！" : ""}${r.fresh.length ? `あたらしい ねこ：${r.fresh.map((k) => CATS[k].name).join("・")}。` : ""}${r.coin ? "コイン +1。" : ""}`;
    tell(r.full ? "しろも いっしょに ねちゃおう…" : "しーっ… いい ゆめを", `みんな ぐっすり。じかんは ${mmss(r.ms)}。${news}`, "zzz");
    hush();
    bus = getSaved().sound ? makeBus() : null;
    if (bus) {
      for (const [b, n] of SONG) ring("box", 0.24, [n], 0, 0.5 + b * 0.32, bus);
      ring("pluck", 0.16, BASS, 0.96, 0.5, bus);
    }
    wait(T.arm, () => set({ armed: true }));
    payT = window.setTimeout(payOut, T.pay);
  }
  function payOut() {
    window.clearTimeout(payT);
    if (!owe.track) return;
    track("neko");
    const key = owe.coin;
    if (key && !getRec().paid.includes(key)) {
      saveRec({ paid: trim([...getRec().paid, key]) });
      addCoins(1);
    }
    if (owe.unlock) unlock("neko");
    owe.track = owe.unlock = false;
    owe.coin = "";
  }
  function stopAll() {
    payOut();
    for (const t of [...timers, lookT, peekT, idleT]) window.clearTimeout(t);
    timers = [];
    hush();
    acc = since = 0;
  }
  /** あたらしい めん（きょうの ねこは その日の めん）。again なら おなじ めんを はじめから */
  function start(size: SizeId, again = false) {
    const same = again && snap.f ? { f: snap.f, kind: snap.kind, day: snap.day } : {};
    stopAll();
    snap = { ...blank(size, snap), ...same };
    const [, m, d] = snap.day.split("-").map(Number);
    tell(m ? `${nb(m, "月")} ${nb(d, "日")}の ねこ。\nあしあとから どうぞ！` : snap.f ? PAW : HELLO);
  }
  /** 白紙の 演出の あいだは とめる（つぎに 押す・キー・ホイールで つづき） */
  const WAKE = ["pointerdown", "keydown", "wheel"] as const;
  function resume() {
    for (const t of WAKE) window.removeEventListener(t, resume, { capture: true });
    hold("show", false);
  }

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get: () => snap,
    time,
    attach() {
      const hide = () => {
        const v = document.visibilityState !== "visible";
        if (v) hush();
        hold("hide", v);
      };
      window.addEventListener("pagehide", payOut);
      document.addEventListener("visibilitychange", hide);
      const off = on((e) => {
        if (e.type !== "play") return;
        hush();
        if (!holds.has("show")) for (const t of WAKE) window.addEventListener(t, resume, { capture: true, passive: true });
        hold("show", true);
      });
      return () => {
        stopAll();
        off();
        resume();
        window.removeEventListener("pagehide", payOut);
        document.removeEventListener("visibilitychange", hide);
      };
    },
    /** 章が 近づいた：マスを ならべる */
    near: () => void (snap.near || set({ near: true })),
    seen: (v: boolean) => hold("away", !v),
    tap,
    start,
    /** ながおし：ゆきは ふだ。はじめの 1 回と、ひらいた 数字は ふつうに おしたのと おなじ */
    long: (i: number) => (snap.phase === "ready" || snap.seen[i] >= 0 ? tap(i) : sign(i)),
    tool(v: Snap["tool"]) {
      if (snap.phase !== "play" && snap.phase !== "ready") return;
      ring("pop", 0.16, [v === "sign" ? 7 : 4]);
      if (snap.phase === "ready") return tell(snap.f ? PAW : "さいしょは ほうきで。どこでも だいじょうぶ！");
      set({ tool: v, nudge: false });
      tell(v === "sign" ? "ねこが いそうな ゆきに、ふだを 立てよう" : "ねこの いない ゆきを どかそう");
    },
    hint() {
      const f = snap.f;
      if (snap.phase === "ready") return tell(f ? "あしあとの ゆきは、ぜったい だいじょうぶ" : "さいしょは どこでも だいじょうぶ！");
      const h = f && snap.phase === "play" ? hintOf(f, snap.seen, at) : null;
      if (!h) return;
      // ひかっている あいだは、なんど おしても 時間は ふえない
      if (snap.glow) return tell("ひかって いる ゆきを おしてね");
      const s = snap.sign.slice();
      const wrong = h.cells.some((j) => s[j]);
      for (const j of h.cats) s[j] = 1;
      for (const j of h.cells) s[j] = 0;
      acc += HINT_MS;
      ring("chip", 0.16, [7, 12], 0.07);
      set({ sign: s, glow: { cells: h.cells, by: h.by }, hints: snap.hints + 1, nudge: false, look: null });
      const [a, b] = h.by.map((j) => snap.seen[j]);
      const why = wrong ? "その ふだは ちがうかも。" : h.rule === "one" ? `${a} の ねこは もう いる。` : h.rule === "two" ? `${a} と ${b} を くらべると…` : "ねこは ぜんぶ みつけた。";
      tell(`${why}\nひかる ゆきは ねこ なし！`);
      idle();
    },
    /** しろに はなしかける（おまけ） */
    chat() {
      ring("pop", 0.2, [12, 16], 0.08);
      if (snap.phase === "play" || snap.phase === "ready") tell(CHAT[++ev % CHAT.length], undefined, "happy");
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          state: () => ({
            size: snap.size, phase: snap.phase, near: snap.near, away: snap.away, round: snap.round, w: SIZES[snap.size].w, h: SIZES[snap.size].h, cats: SIZES[snap.size].cats,
            start: snap.f?.start ?? -1, cat: snap.f ? [...snap.f.cat.keys()].filter((i) => snap.f?.cat[i]) : [], seen: [...snap.seen], sign: [...snap.sign.keys()].filter((i) => snap.sign[i]),
            left: left(), tool: snap.tool, pardon: snap.pardon, hints: snap.hints, glow: snap.glow, look: snap.look, peek: snap.peek, wake: snap.wake, say: snap.say, live: snap.live,
            nudge: snap.nudge, ms: Math.round(time()), run: running(), res: snap.res, armed: snap.armed, rec: getRec(), owe: { ...owe },
          }),
          /** 数字だけから わかる 1 手（はじめの 1 回も） */
          solveStep() {
            if (snap.phase === "ready") return void tap(snap.f?.start ?? Math.floor(snap.seen.length / 2));
            const h = snap.f && snap.phase === "play" ? hintOf(snap.f, snap.seen, at) : null;
            if (h) open(h.cells);
            return h;
          },
          win() {
            for (let k = 0; k < 300 && (snap.phase === "ready" || snap.phase === "play"); k++) this.solveStep();
            return snap.phase;
          },
          size: (name: string) => start((Object.keys(NAMES) as SizeId[]).find((k) => k === name || NAMES[k] === name) ?? "s"),
          tap,
          sign,
          wake: () => snap.f && wakeUp([...snap.f.cat.keys()].find((i) => snap.f?.cat[i] && !snap.sign[i]) ?? 0),
          peek: (i: number, tail = false) => set({ peek: { n: ++ev, i, tail } }),
        }
      : null,
  };
}
type Game = ReturnType<typeof createGame>;

/* ───── 絵 ───── */

type Rows = readonly string[];
const face = (f: Record<number, string>): Rows => SPRITES.shiro.map((r, i) => f[i] ?? r);
/** しろの かお：にこにこ・びっくり・すやすや */
const SHIRO: Record<Snap["mood"], Rows> = {
  "": SPRITES.shiro,
  happy: face({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwhwwwwwwhwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." }),
  oh: face({ 7: ".k..kwwkwwwwkwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwwwwwwwwwwk..", 10: "....kwwwwkkwwwwk..", 11: "...kkwwwkhhkwwwkk.", 12: "....kwwwwkkwwwwk.." }),
  zzz: face({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwwwwwwwwwk..", 9: "....kwkkkwwkkkwk..", 10: "....kwhwwwwwwhwk..", 11: "...kkwwwwkkwwwwkk." }),
};
const BULB = "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z";
const Cat = ({ k, size = 36 }: { k: number; size?: number }) => <Pixels rows={CATS[k].rows} size={size} style={{ color: CATS[k].color }} className="hs-nk-cat" />;
const Fuda = () => (
  <span className="hs-nk-fuda" aria-hidden="true">
    ねこ
  </span>
);

type CellProps = { i: number; w: number; v: number; sign: boolean; d: number; cat: number; tab: boolean; mark: string; peek: string };
/** 1 マス。peek は「ears か tail : しゅるい : 番号」 */
const Cell = memo(function Cell({ i, w, v, sign, d, cat, tab, mark, peek }: CellProps) {
  const what = cat >= 0 ? `${CATS[cat].name}（ねている）` : v > 0 ? `まわりに ねこ ${hiki(v)}` : v === 0 ? "からっぽ" : sign ? "ゆき、ねこの ふだ" : mark === "paw" ? "ゆき、はじまりの あしあと" : mark === "glow" ? "ゆき、ひかっている" : "ゆき";
  const [how, kind] = peek.split(":");
  return (
    <div
      role="gridcell"
      data-i={i}
      tabIndex={tab ? 0 : -1}
      aria-label={`たて ${Math.floor(i / w) + 1}・よこ ${(i % w) + 1}、${what}`}
      className={`hs-nk-c${v >= 0 || cat >= 0 ? " is-open" : ""}${mark ? ` is-${mark}` : ""}`}
      style={{ "--d": d } as CSSProperties}
    >
      {v > 0 && <b data-n={v}>{v}</b>}
      {cat >= 0 && <Cat k={cat} />}
      {v < 0 && cat < 0 && sign && <Fuda />}
      {mark === "paw" && <Pixels rows={POSE.paw} size={16} className="hs-nk-foot" />}
      {v < 0 && peek && (
        <span key={peek} className={`hs-nk-peek is-${how}`}>
          <Pixels rows={how === "tail" ? POSE.tail : POSE.ears} size={20} style={{ color: CATS[Number(kind)].color }} />
        </span>
      )}
    </div>
  );
});

/** せつめいの 小さな 絵（3 × 3 マス。# ゆき・* ふわっ・c ねこ・f ふだ）。on まで 中は からっぽ（大きさは おなじ） */
const Mini = ({ map, on }: { map: string; on: boolean }) => (
  <span className="hs-nk-mini" aria-hidden="true">
    {on &&
      [...map].map((c, k) => (
        <i key={k} data-k={c}>
          {c === "c" ? <Cat k={1} size={22} /> : c === "f" ? <Fuda /> : c > "0" && c < "9" ? <b data-n={c}>{c}</b> : null}
        </i>
      ))}
  </span>
);

/** 時計（うごいている あいだだけ 0.25 秒ごとに 見る） */
function Clock({ game, run }: { game: Game; run: boolean }) {
  const [text, setText] = useState(() => mmss(game.time()));
  useEffect(() => {
    const look = () => setText(mmss(game.time()));
    const t0 = window.setTimeout(look, 0);
    const t = run ? window.setInterval(look, 250) : 0;
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(t);
    };
  }, [game, run]);
  return <b>{text}</b>;
}

/** クリアの よる：ねこたちが ならんで、ふとんが かかる。おすと「むにゃ…」と ねがえり（おまけ） */
function Night({ g, r }: { g: Snap; r: Res }) {
  const [roll, setRoll] = useState<{ at: string; n: number; flip: readonly string[] }>({ at: "", n: 0, flip: [] });
  const turn = (e: { target: EventTarget }) => {
    const at = (e.target as HTMLElement).closest<HTMLElement>("[data-z]")?.dataset.z;
    if (!at) return;
    primeAudio();
    ring("pluck", 0.16, [4, 2, 4], 0.12);
    setRoll((p) => ({ at, n: p.n + 1, flip: p.flip.includes(at) ? p.flip.filter((x) => x !== at) : [...p.flip, at] }));
  };
  const per = { s: 3, m: 4, l: 5, d: 4 }[g.size];
  // -1 は しろ（ずかんが そろった 人だけ）
  const all = [...[...(g.kind ?? [])].filter((k) => k >= 0), ...(r.full ? [-1] : [])];
  const beds = Array.from({ length: Math.ceil(all.length / per) }, (_, y) => all.slice(y * per, y * per + per));
  return (
    <div className="hs-nk-night" style={{ "--per": per, "--beds": beds.length } as CSSProperties} aria-hidden="true">
      <p className="hs-nk-title">
        <b>みんな ぐっすり</b>
        <span>{mmss(r.ms)}</span>
        {r.better && <em>さいこう きろく！</em>}
        {r.coin && <em>コイン +1</em>}
      </p>
      <div className="hs-nk-beds" onClick={turn}>
        {beds.map((row, y) => (
          <div key={y} className="hs-nk-bed" style={{ "--k": y } as CSSProperties}>
            {row.map((k, x) => {
              const at = `${y}-${x}`;
              return (
                <span key={x} data-z={at} className={`${k < 0 ? "is-shiro" : ""}${roll.flip.includes(at) ? " is-flip" : ""}`}>
                  {k < 0 ? <Pixels rows={SHIRO.zzz} size={30} className="hs-nk-cat" /> : <Cat k={k} />}
                  {roll.at === at && <b key={roll.n}>{k < 0 ? "すぴー…" : "むにゃ…"}</b>}
                </span>
              );
            })}
            <i />
            {y < 2 && <em className={`hs-nk-su is-${y + 1}`}>すぅ…</em>}
          </div>
        ))}
      </div>
      {!!r.fresh.length && (
        <p className="hs-nk-new">
          <span className="keep">はじめまして！</span>
          {r.fresh.map((k) => (
            <em key={k}>
              <Cat k={k} size={27} />
              {CATS[k].name}
            </em>
          ))}
        </p>
      )}
    </div>
  );
}

/** おわった あとの ボタン 2 つ（大きさ・おなじ めん か・字・小さい 字） */
function endsOf(size: SizeId, woke: boolean) {
  const base = size === "d" ? "m" : size;
  const up = size === "s" ? "m" : size === "m" ? "l" : null;
  const again = { size, same: true, name: "もういちど", sub: "おなじ めん" };
  const other = { size: base, same: false, name: woke ? "あたらしい めん" : "つぎの めん", sub: NAMES[base] } as const;
  return woke ? [again, other] : [other, up ? ({ size: up, same: false, name: `${NAMES[up]}へ`, sub: `ねこ ${hiki(SIZES[up].cats)}` } as const) : again];
}

/* ───── 画面 ───── */

export function SecretNeko() {
  const rec = useRec();
  const today = useDay();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const [cur, setCur] = useState(0);
  const [pat, setPat] = useState<{ k: number; n: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  /** キーで あそんでいる（けっかの ボタンや マスへ フォーカスを うつす） */
  const kb = useRef(false);
  const press = useRef<{ i: number; id: number; x: number; y: number; el: HTMLElement; t: number } | null>(null);
  const finger = useRef(false);
  const upAt = useRef(0);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const detach = game.attach();
    const soon = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(game.near, { timeout: 400 }) : window.setTimeout(game.near, 60));
    const has = typeof IntersectionObserver !== "undefined";
    const near = has ? new IntersectionObserver((es) => void (es[es.length - 1].isIntersecting && soon()), { rootMargin: "600px 0px" }) : null;
    const seen = has ? new IntersectionObserver((es) => game.seen(es[es.length - 1].intersectionRatio >= 0.2), { threshold: [0, 0.2, 0.4] }) : null;
    near?.observe(box);
    seen?.observe(box);
    if (!has) game.near();
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuNeko = game.dev;
    return () => {
      near?.disconnect();
      seen?.disconnect();
      if (DEV) delete wnd.__muchuNeko;
      detach();
    };
  }, [game]);

  // ゆきの つぶが ふわっ（おした マスは 多め。ひろがる マスは 少しずつ）
  useEffect(() => {
    const fx = fxRef.current;
    if (!g.puff || !fx || calm() || typeof fx.animate !== "function") return;
    const { cells } = g.puff;
    const w = SIZES[g.size].w;
    const every = Math.max(1, Math.ceil(cells.length / 16));
    cells.forEach((q, k) => {
      if (k % every) return;
      for (let j = 0; j < (k ? 2 : 7); j++) {
        const p = document.createElement("i");
        p.style.setProperty("--x", `${q.i % w}`);
        p.style.setProperty("--y", `${Math.floor(q.i / w)}`);
        fx.appendChild(p);
        const a = rand() * Math.PI * 2;
        const r = 12 + rand() * (k ? 14 : 24);
        const [dx, dy] = [Math.cos(a) * r, Math.sin(a) * r * 0.8];
        p.animate(
          [
            { transform: "translate(0, 0) scale(1)", opacity: 1 },
            { transform: `translate(${dx}px, ${dy - 8}px) scale(1.2)`, opacity: 1, offset: 0.45 },
            { transform: `translate(${dx * 1.25}px, ${dy + 10}px) scale(0.5)`, opacity: 0 },
          ],
          { duration: 460 + rand() * 260, delay: q.d * 34, easing: "ease-out", fill: "both" },
        ).onfinish = () => p.remove();
      }
    });
  }, [g.puff, g.size]);

  // だめ：ふだの マスを ふるふる
  useEffect(() => {
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-i="${g.shake?.i}"]`);
    if (!g.shake || !el || calm() || typeof el.animate !== "function") return;
    el.animate([{ transform: "none" }, { transform: "translateX(-3px)" }, { transform: "translateX(3px)" }, { transform: "translateX(-2px)" }, { transform: "none" }], { duration: 260 });
  }, [g.shake]);

  // おわったら、ボタンが 見える 所へ。キーボードの 人には、はじめの ボタン（あたらしい めんでは マス）を えらんでおく
  const over = g.phase === "done" || g.phase === "woke";
  useEffect(() => {
    const el = toolsRef.current;
    if (!over || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    if (kb.current) el.querySelector("button")?.focus({ preventScroll: true });
  }, [over]);
  useEffect(() => {
    if (g.round && kb.current) gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [g.round]);

  const { w, h } = SIZES[g.size];
  const cats = g.f?.cats ?? SIZES[g.size].cats;
  const show = g.phase === "won" || g.phase === "done";
  const busy = g.phase !== "play" && g.phase !== "ready";
  const dayDone = !!today && rec.daily?.day === today;
  const focusI = Math.min(cur, w * h - 1);
  const wk = g.wake;
  const who = Math.max(0, wk && g.kind ? g.kind[wk.i] : 0);
  /** ちかい ほうの はしから 外へ（go マス ぶん あるく） */
  const toLeft = !!wk && wk.i % w < w / 2;
  const go = wk ? (toLeft ? (wk.i % w) + 2 : w - (wk.i % w) + 1) : 0;
  const around = nearOf(w, h);
  /** マスの しるし。数字は、ready＝ふだが そろって のこりが ある（おせる）・fin＝まわりが ぜんぶ わかった・over＝ふだが 多い */
  const markOf = (i: number) => {
    if (wk?.i === i) return "hole";
    if (g.phase === "ready") return g.f?.start === i ? "paw" : "";
    if (g.glow?.cells.includes(i)) return "glow";
    if (g.glow?.by.includes(i)) return "by";
    if (g.seen[i] < 1 || show) return "";
    const snow = around[i].filter((j) => g.seen[j] < 0);
    const more = snow.filter((j) => g.sign[j]).length - g.seen[i];
    return more > 0 ? "over" : more < 0 ? "" : snow.length > g.seen[i] ? "ready" : "fin";
  };
  const pos = (i: number) => ({ "--x": i % w, "--y": Math.floor(i / w) });

  /** ボタン（キーで おしたら、あとで けっかの ボタンへ） */
  const act = (e: { detail: number }, f: (x: Game) => unknown) => {
    kb.current = e.detail === 0;
    primeAudio();
    f(game);
  };
  const fresh = (e: { detail: number }, size: SizeId, again = false) =>
    act(e, (x) => {
      x.start(size, again);
      setCur(x.get().f?.start ?? 0);
    });
  const cellOf = (t: EventTarget) => (t as HTMLElement).closest<HTMLElement>("[data-i]");
  const drop = () => {
    const p = press.current;
    if (!p) return;
    window.clearTimeout(p.t);
    delete p.el.dataset.down;
    press.current = null;
  };
  /** おす：8px より うごいたら（スクロール）やめる・0.35 秒 おしたままなら ふだ */
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    drop();
    finger.current = e.pointerType !== "mouse";
    const el = cellOf(e.target);
    if (!el || !e.isPrimary || e.button !== 0 || e.ctrlKey) return;
    const i = Number(el.dataset.i);
    kb.current = false;
    primeAudio();
    el.dataset.down = "";
    const t = window.setTimeout(() => {
      drop();
      setCur(i);
      game.long(i);
      if (finger.current) buzz();
    }, T.long);
    press.current = { i, id: e.pointerId, x: e.clientX, y: e.clientY, el, t };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 8) drop();
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = press.current;
    upAt.current = now();
    if (!p || p.id !== e.pointerId) return;
    drop();
    // iPhone は、ゆびを はなした ときに 音の 用意が できる
    if (!audioReady()) primeAudio();
    setCur(p.i);
    game.tap(p.i);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const [x, y] = [focusI % w, Math.floor(focusI / w)];
    const to: Record<string, number> = {
      ArrowLeft: y * w + Math.max(0, x - 1), ArrowRight: y * w + Math.min(w - 1, x + 1), ArrowUp: Math.max(0, y - 1) * w + x, ArrowDown: Math.min(h - 1, y + 1) * w + x, Home: y * w, End: y * w + w - 1,
    };
    const k = e.key.toLowerCase();
    if (!(e.key in to) && !["enter", " ", "f", "h"].includes(k)) return;
    e.preventDefault();
    kb.current = true;
    if (e.key in to) {
      setCur(to[e.key]);
      gridRef.current?.querySelector<HTMLElement>(`[data-i="${to[e.key]}"]`)?.focus();
      return;
    }
    if (e.repeat) return;
    primeAudio();
    if (k === "f") game.long(focusI);
    else if (k === "h") game.hint();
    else game.tap(focusI);
  };

  const met = (k: number) => rec.cats.includes(k);
  const note = pat
    ? met(pat.k)
      ? `${CATS[pat.k].name}（${CATS[pat.k].look}）… ごろごろ♪`
      : "ふとんを かけて あげると、ここに くるよ"
    : rec.cats.length === CATS.length
      ? "ずかん かんせい！ みんな なかよし"
      : "ふとんを かけて あげた ねこが ならぶよ";

  return (
    <section className="hm-sec hs-nk" aria-labelledby="hs-nk-h">
      <div className="hm-wrap">
        <h2 id="hs-nk-h" className="hm-h2 px-title">
          ねこが<wbr />ねてるよ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"しーっ！"}</span>
          <span className="keep">{"数字を ヒントに、"}</span>
          <span className="keep">{"ねこを おこさずに"}</span>{" "}
          <span className="keep">{"ゆきを どかそう。"}</span>
        </p>

        <div className={`hs-nk-game${g.away ? " is-away" : ""}`}>
          <div className="hs-nk-modes" role="group" aria-label="めんの 大きさ">
            {MODES.map((m) => {
              const ms = m.id === "d" ? (dayDone ? rec.daily?.ms : 0) : rec.best[m.id];
              return (
                <button key={m.id} type="button" aria-pressed={g.size === m.id} onClick={(e) => fresh(e, m.id)}>
                  <b>
                    {m.name.map((p) =>
                      p === " " ? (
                        p
                      ) : (
                        <span key={p} className="keep">
                          {p}
                        </span>
                      ),
                    )}
                  </b>
                  <small>{ms ? `✓ ${mmss(ms)}` : m.id === "d" ? "日がわり" : `ねこ ${SIZES[m.id].cats}`}</small>
                </button>
              );
            })}
          </div>

          <div ref={boxRef} className={`hs-nk-stage is-${g.phase}`} data-size={g.size} style={{ "--w": w, "--h": h } as CSSProperties}>
            <div className="hs-nk-hud">
              <button type="button" className={`hs-nk-me is-${g.mood || "plain"}`} aria-label="しろに はなしかける" onClick={(e) => act(e, (x) => x.chat())}>
                <Pixels rows={SHIRO[g.mood]} size={40} />
              </button>
              <p className="hs-nk-say" aria-hidden="true">
                {g.say}
              </p>
              <p className="hs-nk-nums">
                <span>
                  <Cat k={1} size={26} />
                  <span className="sr-only">のこりの ねこ</span>
                  <b>{show ? 0 : Math.max(0, cats - g.sign.reduce((a, v) => a + v, 0))}</b>
                </span>
                <span>
                  <i aria-hidden="true" />
                  <span className="sr-only">じかん</span>
                  <Clock key={`${g.round}-${g.hints}`} game={game} run={g.phase === "play" && !g.away} />
                  {g.hints > 0 && g.phase === "play" && (
                    <em key={g.hints} aria-hidden="true">
                      +10
                    </em>
                  )}
                </span>
              </p>
            </div>
            <p className="sr-only" role="status">
              {g.live}
            </p>

            <div className="hs-nk-field">
              <div className="hs-nk-board">
                {g.near && (
                  <div
                    key={`g${g.round}`}
                    ref={gridRef}
                    className={`hs-nk-grid${g.round ? " is-new" : ""}`}
                    role="grid"
                    aria-label={`ゆきの マス。たて ${h}・よこ ${w}。ねこが ${hiki(cats)}`}
                    onPointerDown={onDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={drop}
                    onPointerLeave={drop}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      const el = cellOf(e.target);
                      // 右クリック だけ（ゆびの ながおしは、上の 0.35 秒で もう 立てている）
                      if (el && !finger.current) game.long(Number(el.dataset.i));
                    }}
                    onClick={(e) => {
                      // 画面を 読みあげる 道具から おした とき（ゆび・マウスは onUp で すんでいる）
                      const el = cellOf(e.target);
                      if (el && e.detail === 0 && now() - upAt.current > 700) game.tap(Number(el.dataset.i));
                    }}
                    onKeyDown={onKey}
                  >
                    {Array.from({ length: h }, (_, y) => (
                      <div key={y} role="row">
                        {Array.from({ length: w }, (__, x) => {
                          const i = y * w + x;
                          return (
                            <Cell
                              key={i}
                              i={i}
                              w={w}
                              v={g.seen[i]}
                              sign={!!g.sign[i]}
                              d={g.wave[i]}
                              cat={show && g.kind ? g.kind[i] : -1}
                              tab={i === focusI}
                              mark={markOf(i)}
                              peek={g.peek?.i === i ? `${g.peek.tail ? "tail" : "ears"}:${Math.max(0, g.kind?.[i] ?? 0)}:${g.peek.n}` : ""}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
                {g.look && <i key={`l${g.look.n}`} className="hs-nk-look" style={pos(g.look.i) as CSSProperties} />}
                {wk && (
                  <div key={`a${g.round}`} className={`hs-nk-actor${toLeft ? "" : " is-right"}${wk.i < w ? " is-top" : ""}`} style={{ ...pos(wk.i), "--go": toLeft ? -go : go, "--n": go } as CSSProperties} aria-hidden="true">
                    {wk.step === 2 && Array.from({ length: Math.min(go, w) }, (_, k) => <Pixels key={k} rows={POSE.paw} size={12} className="hs-nk-step" style={{ "--k": k } as CSSProperties} />)}
                    <div className={`hs-nk-body is-${wk.step}`} style={{ color: CATS[who].color }}>
                      {wk.step === 0 && <Pixels rows={POSE.wake} size={32} />}
                      {wk.step === 1 && (g.phase === "nap" ? <Cat k={who} /> : <Pixels rows={POSE.stretch} size={36} />)}
                      {wk.step === 2 && [POSE.walk1, POSE.walk2].map((p, k) => <Pixels key={k} rows={p} size={36} />)}
                    </div>
                    {wk.step < 2 && <em key={wk.step}>{wk.step === 0 ? "にゃ？" : g.phase === "nap" ? "…すぅ" : "の〜び"}</em>}
                  </div>
                )}
                <div ref={fxRef} className="hs-nk-fx" aria-hidden="true" />
              </div>
              {g.phase === "done" && g.res && <Night g={g} r={g.res} />}
            </div>

            <div ref={toolsRef} className="hs-nk-tools">
              {over ? (
                endsOf(g.size, g.phase === "woke").map((x, k) => (
                  <button key={`${g.phase}${k}`} type="button" className={`hm-btn${k ? "" : " hm-btn--main"}`} aria-disabled={!g.armed} onClick={(e) => g.armed && fresh(e, x.size, x.same)}>
                    <b>{x.name}</b>
                    <small>{x.sub}</small>
                  </button>
                ))
              ) : (
                <>
                  <div className="hs-nk-tool" role="group" aria-label="おした ときに する こと">
                    <button type="button" aria-pressed={g.tool === "sweep"} aria-disabled={busy} onClick={(e) => act(e, (x) => x.tool("sweep"))}>
                      <Pixels rows={POSE.broom} size={24} />
                      <b>ほうき</b>
                    </button>
                    <button type="button" aria-pressed={g.tool === "sign"} aria-disabled={busy} onClick={(e) => act(e, (x) => x.tool("sign"))}>
                      <Fuda />
                      <b>ふだ</b>
                    </button>
                  </div>
                  <button type="button" className={`hs-nk-hint${g.nudge ? " is-glow" : ""}`} aria-disabled={busy} onClick={(e) => act(e, (x) => x.hint())}>
                    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                      <path d={BULB} />
                    </svg>
                    <span>
                      <b>ヒント</b>
                      <small>{nb("+10", "びょう")}</small>
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="hs-nk-side">
            <div className="hs-nk-zukan" role="group" aria-label={`ねこ ずかん。${CATS.length}\u00a0しゅるいの うち ${nb(rec.cats.length, "しゅるい")} あつめた`}>
              <p>
                <b>ねこ ずかん</b> <span>{`${rec.cats.length} / ${CATS.length}`}</span>
              </p>
              <div>
                {CATS.map((c, k) => (
                  <button
                    key={c.name}
                    type="button"
                    className={met(k) ? "is-met" : undefined}
                    aria-label={met(k) ? `${c.name}を なでる` : "会っていない ねこ"}
                    onClick={() => {
                      primeAudio();
                      if (met(k)) ring("pluck", 0.3, [SCALE[k], SCALE[k] + 4], 0.08);
                      setPat({ k, n: (pat?.n ?? 0) + 1 });
                    }}
                  >
                    {/* 絵は、近くに 来てから（はじめの 組み立てを 軽く。ボタンの 大きさは 決めてあるので 動かない） */}
                    {met(k)
                      ? g.near && (
                          <span key={pat?.k === k ? pat.n : 0} className={pat?.k === k ? "is-pat" : undefined}>
                            <Cat k={k} size={45} />
                          </span>
                        )
                      : "？"}
                  </button>
                ))}
              </div>
              <p role="status">{note}</p>
            </div>

            <ul className="hs-nk-help">
              <li>
                <Mini map=".c..2.c.." on={g.near} />
                {"数字は、まわり 8\u00a0マスの ねこの 数"}
              </li>
              <li>
                <Mini map="####f####" on={g.near} />
                {"ながおしで 「ねこ」の ふだ"}
              </li>
              <li>
                <Mini map="f***1****" on={g.near} />
                {"ふだが そろった 数字を おすと、のこりが どくよ"}
              </li>
            </ul>
            <SoundSwitch />
            <p className="hs-nk-keys">{"マウスの 右クリックでも ふだ。キーは、矢印・Enter・F（ふだ）・H（ヒント）"}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
