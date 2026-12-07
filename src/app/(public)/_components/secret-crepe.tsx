"use client";

/*
 * しろの クレープやさん（ひみつのホーム）。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * 紙の 屋台で しろが クレープやさん。紙の どうぶつ・人の おきゃくさんが 1 人ずつ 来て、ふきだしの 絵の クレープを たのむ。
 * - つくる：［やく］（生地が ひろがる）→ クリーム（しろ・チョコ）→ くだもの（8 色）→ しあげ（なくても よい）→［くるっと まく］→［わたす］。
 *   さきに 材料を おしても 生地は かってに やける。［やりなおし］で すてて はじめから。キーは 1〜8 で くだもの
 * - 1 日 8 人。あとの 人ほど 材料が おおい。まつ 時間（ふきだしの 下の ぼう）が なくなると、すこし しょんぼり かえる
 * - くらべる：ぴったり（クリーム・くだものの 数・しあげが ぜんぶ 同じ）・ちょっと ちがう（ちがいが 2 つまで）・ちがう
 * - おしまい：ぴったりの 数・うりあげ・ベストと、その日の クレープの 絵。じぶんの クレープ：すきに つくって 画像で 保存
 * - ごほうび（けっかが 出て 0.8 秒後。それより 早く ページを はなれたら そのとき）：その日 3 こ わたしたら track("crepe")（1 日 1 回）・
 *   ぴったりの チップで addCoins(1)（1 回の おみせで 8 まいまで。コインの 出る おみせは 1 日 3 回まで）・8 人 みんな ぴったりで unlock("crepe")
 * - 記録は その端末だけ（localStorage の muchu-crepe。{ v: 1, days, served, perfect, best, sales, coinDay, coinRuns, last, made }）
 * - 動きは CSS。時計は おきゃくさんが まつ あいだだけ（見えない・ほかの タブ・白紙の 演出で とまる）。確かめる用（手元だけ）：window.__muchuCrepe
 */
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import * as D from "./secret-crepe-data";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-crepe.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rnd = () => Math.random();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const pick = <V,>(a: readonly V[]) => a[Math.floor(rnd() * a.length)];
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
/** 時間（ミリ秒）：ひらく・来る・やく・まく・わたす・よろこぶ・かえる・出ていく・材料を つづけて のせる・ごほうび */
const T = { open: 700, enter: 900, pour: 900, roll: 700, give: 560, react: 2000, leave: 1700, exit: 650, drop: 150, pay: 800 };
/** のせられる くだもの（ぜんぶ・1 しゅるい）・チップ（1 回の おみせ）・コインの 出る おみせ（1 日。D.RUNS） */
const [MAX_ITEMS, MAX_EACH, TIP_MAX] = [12, 4, 8];

/* ───── その端末だけの 記録（localStorage の muchu-crepe） ───── */

type Rec = D.Rec;
const [KEY, NO_REC, clean] = ["muchu-crepe", D.NO_REC, D.cleanRec] as const;
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    return clean(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return NO_REC; // 読めない ブラウザでも 遊べる
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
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
/** この ページで その日に わたした 数（3 こで おねがいを 1 回） */
let handed = { day: "", n: 0, sent: false };

/* ───── しろ（顔だけ かえる） ───── */

type Me = D.Me;
const ME_ROWS = D.shiroFaces(SPRITES.shiro);

/* ───── お店の 中身（時間・材料・ごほうび） ───── */

type Stage = "empty" | "pour" | "flat" | "roll" | "rolled";
type Item = { id: number; f: number };
type Crepe = { stage: Stage; cream: number; items: readonly Item[]; sauce: boolean; spr: boolean; n: number };
const NO_CREPE: Crepe = { stage: "empty", cream: -1, items: [], sauce: false, spr: false, n: 0 };
const madeOf = (c: Crepe): D.Made => ({ cream: c.cream, fruits: c.items.map((x) => x.f).sort((a, b) => a - b), sauce: c.sauce, spr: c.spr });
type Mode = "idle" | "day" | "free";
type Phase = "none" | "enter" | "order" | "give" | "react" | "leave" | "exit" | "end" | "done";
type Mark = { g: D.Grade; m: D.Made | null };
type DayEnd = { perfect: number; sales: number; tips: number; marks: readonly Mark[]; best: boolean; first: boolean; master: boolean; noTip: boolean };
type Act = { kind: "cream" | "fruit" | "top"; i: number };
/** talk.by：-1 は しろ、0 いじょうは おきゃくさん */
type Ui = {
  mode: Mode; phase: Phase; k: number; who: number; order: D.Order | null; crepe: Crepe; face: D.Face; me: Me; talk: { by: number; t: string; n: number };
  marks: readonly Mark[]; fx: { g: D.Grade; n: number; coin: boolean } | null; nope: { at: string; n: number } | null; held: boolean;
  end: DayEnd | null; done: D.Made | null; games: number;
};
const UI0: Ui = {
  mode: "idle", phase: "none", k: 0, who: 0, order: null, crepe: NO_CREPE, face: "n", me: "n", talk: { by: -1, t: D.ME.idle, n: 0 },
  marks: [], fx: null, nope: null, held: false, end: null, done: null, games: 0,
};
const STAMP: Record<D.Grade, string> = { p: "ぴったり！", c: "ちょっと ちがう", x: "あれれ？", l: "またね…" };
const endText = (e: DayEnd) =>
  `おみせ おしまい。ぴったり ${e.perfect}\u00a0/\u00a08、うりあげ ${nb(e.sales, "えん")}。${e.master ? "みんな にっこり！ クレープ名人！" : e.best ? "ベスト こうしん！" : ""}${e.tips ? `夢中コイン ${nb(e.tips, "まい")}。` : ""}`;

type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; wait(f: number): void };
type Shop = ReturnType<typeof createShop>;
const GUEST_IDS = D.GUESTS.map((_, i) => i);

function createShop(hooks: Hooks) {
  let [mode, phase]: [Mode, Phase] = ["idle", "none"];
  let crepe = NO_CREPE;
  let order: D.Order | null = null;
  let [k, who, seq, sales, tips, games, left, total, lastT, tick, fxN, talkN, idleLeaves, payT, speed] = [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1];
  let [held, seen, gone, hurry, touched, pending] = [false, true, false, false, false, false];
  let line: number[] = [];
  let marks: Mark[] = [];
  let queue: Act[] = [];
  /** この おみせで チップを もらえるか（はじめての ぴったりで きめる） */
  let runCoin: boolean | null = null;
  let debt = { coins: 0, track: false, unlock: false };
  const timers = new Set<number>();
  const later = (ms: number, f: () => void) => {
    const t = window.setTimeout(() => (timers.delete(t), gone || f()), ms * speed);
    timers.add(t);
  };
  const quiet = () => (timers.forEach((t) => window.clearTimeout(t)), timers.clear(), stopClock());
  const talk = (by: number, t: string) => hooks.ui({ talk: { by, t, n: ++talkN } });
  const nope = (at: string, t?: string) => (hooks.ui({ nope: { at, n: ++fxN } }), t && talk(-1, t));
  const set = (c: Crepe) => hooks.ui({ crepe: (crepe = c) });
  const fresh = () => set({ ...NO_CREPE, n: crepe.n + 1 });
  const building = () => (mode === "day" && phase === "order") || (mode === "free" && phase === "none");

  /* ── まつ 時間（おきゃくさんが まっている あいだ・見えている ときだけ） ── */
  function runClock() {
    if (tick || gone || held || !seen || phase !== "order" || document.hidden) return;
    lastT = clock();
    tick = window.setTimeout(step, 250);
  }
  function stopClock() {
    window.clearTimeout(tick);
    tick = 0;
  }
  function step() {
    tick = 0;
    const t = clock();
    left -= Math.min(1000, t - lastT) / speed;
    lastT = t;
    hooks.wait(Math.max(0, left / total));
    if (!hurry && left < total * 0.3) {
      hurry = true;
      hooks.ui({ face: "hurry" });
      talk(who, pick(D.LINES.hurry));
      hooks.say(`${D.GUESTS[who]}が まっているよ。いそごう。`);
    }
    if (left <= 0) return leave();
    runClock();
  }

  /* ── ごほうび（けっかが 出て 0.8 秒後。はなれる ときは すぐ） ── */
  function owe(d: Partial<typeof debt>) {
    debt = { coins: debt.coins + (d.coins ?? 0), track: debt.track || !!d.track, unlock: debt.unlock || !!d.unlock };
    // あとから 足した ものも、けっかが 出てから 0.8 秒 たって わたす（まえの ぶんと いっしょに）
    window.clearTimeout(payT);
    payT = debt.coins || debt.track || debt.unlock ? window.setTimeout(pay, T.pay) : 0;
  }
  function pay() {
    window.clearTimeout(payT);
    payT = 0;
    const d = debt;
    debt = { coins: 0, track: false, unlock: false };
    if (d.track) track("crepe");
    if (d.unlock) unlock("crepe");
    if (d.coins) addCoins(d.coins);
  }

  /* ── 1 日の ながれ ── */
  function begin(m: Mode) {
    pay();
    quiet();
    [mode, phase, order, held, pending, queue, marks, k] = [m, "none", null, false, false, [], [], 0];
    fresh();
    hooks.ui({ mode, phase, order, held, end: null, done: null, fx: null, marks, k, me: m === "idle" ? "n" : "happy", games: m === "idle" ? games : ++games });
  }
  function open() {
    begin("day");
    [sales, tips, idleLeaves, runCoin] = [0, 0, 0, null];
    line = GUEST_IDS.map((i) => [rnd(), i] as const).sort((a, b) => a[0] - b[0]).slice(0, D.DAY).map(([, i]) => i);
    talk(-1, D.ME.open);
    hooks.say("おみせを ひらきました。おきゃくさんが 8\u00a0人 きます。");
    ring("bell", 0.28, [0, 4, 7, 12], 0.09);
    later(T.open, enter);
  }
  function enter() {
    phase = "enter";
    who = line[k];
    order = D.makeOrder(k, rnd, order);
    [hurry, touched, queue, left, total] = [false, false, [], D.patienceOf(order), D.patienceOf(order)];
    fresh();
    hooks.ui({ phase, k, who, order, face: "n", me: "n", fx: null });
    talk(who, pick(D.LINES.hello));
    ring("bell", 0.2, [12, 7], 0.16);
    later(T.enter, () => {
      phase = "order";
      hooks.ui({ phase });
      hooks.wait(1);
      if (k === 0 && getRec().days === 0) talk(-1, D.ME.look);
      hooks.say(`${nb(k + 1, "人め")}、${D.GUESTS[who]}。ちゅうもん：${D.sayOf(order as D.Order)}。`);
      runClock();
    });
  }
  /** 材料を おした（生地が まだなら、さきに やく） */
  function tap(a: Act) {
    if (!building()) return;
    touched = true;
    const at = `${a.kind}${a.i}`;
    if (crepe.stage === "roll" || crepe.stage === "rolled") return nope(at, D.ME.rolledNo);
    if (crepe.stage !== "flat") {
      queue.push(a);
      return bake();
    }
    const c = crepe;
    if (a.kind === "cream") {
      if (c.cream === a.i) return nope(at, "もう ぬったよ");
      set({ ...c, cream: a.i });
      ring("pop", 0.5, [a.i ? -5 : 0]);
      return hooks.say(`${D.CREAMS[a.i].say}を ぬりました。`);
    }
    if (a.kind === "top") {
      if (a.i ? c.spr : c.sauce) return nope(at, "もう かけたよ");
      set({ ...c, [a.i ? "spr" : "sauce"]: true });
      ring(a.i ? "chip" : "swish", 0.45, a.i ? [16, 19, 24] : [0], 0.06);
      return hooks.say(`${D.TOPS[a.i].say}を かけました。`);
    }
    const n = c.items.filter((x) => x.f === a.i).length;
    if (c.items.length >= MAX_ITEMS || n >= MAX_EACH) return nope(at, D.ME.full);
    set({ ...c, items: [...c.items, { id: ++seq, f: a.i }] });
    ring("box", 0.55, [SCALE[a.i]]);
    hooks.say(`${D.FRUITS[a.i].name}、いま ${nb(n + 1, "こ")}。`);
  }
  function bake() {
    if (crepe.stage !== "empty") return;
    touched = true;
    const n = crepe.n;
    set({ ...crepe, stage: "pour" });
    talk(-1, D.ME.bake);
    ring("swish", 0.5, [0]);
    hooks.say("きじを やいています。");
    later(T.pour, () => {
      if (crepe.n !== n) return;
      set({ ...crepe, stage: "flat" });
      ring("pop", 0.3, [7]);
      talk(-1, D.ME.baked);
      const q = queue;
      queue = [];
      q.forEach((a, i) => later(i * T.drop, () => crepe.n === n && crepe.stage === "flat" && tap(a)));
    });
  }
  function roll() {
    touched = true;
    const n = crepe.n;
    set({ ...crepe, stage: "roll" });
    talk(-1, D.ME.roll);
    ring("pluck", 0.45, [0, 4, 7], 0.09);
    later(T.roll, () => {
      if (crepe.n !== n) return;
      set({ ...crepe, stage: "rolled" });
      ring("pop", 0.4, [12]);
      talk(-1, mode === "free" ? D.ME.freeRolled : D.ME.rolled);
      hooks.say(mode === "free" ? "まきました。［できあがり］で しあげます。" : "まきました。［わたす］で わたします。");
    });
  }
  /** 大きな ボタン：やく・まく・わたす（じぶんの クレープは できあがり） */
  function main() {
    if (!building()) return;
    if (crepe.stage === "empty") bake();
    else if (crepe.stage === "flat") roll();
    else if (crepe.stage === "rolled") {
      if (mode === "free") return done();
      stopClock();
      phase = "give";
      idleLeaves = 0;
      hooks.ui({ phase });
      ring("swish", 0.35, [0]);
      later(T.give, react);
    }
  }
  function redo() {
    if (!building() || crepe.stage === "empty" || crepe.stage === "pour") return;
    touched = true;
    queue = [];
    fresh();
    talk(-1, D.ME.redo);
    ring("swish", 0.3, [0]);
    hooks.say("すてて、はじめから つくります。");
  }
  function react() {
    const m = madeOf(crepe);
    const g = D.gradeOf(D.diffOf(order as D.Order, m));
    marks = [...marks, { g, m }];
    sales += D.priceOf(m);
    let coin = false;
    if (g === "p") {
      if (runCoin === null) {
        const rec = getRec();
        const day = todayKey();
        const used = rec.coinDay === day ? rec.coinRuns : 0;
        runCoin = used < D.RUNS;
        if (runCoin) saveRec({ ...rec, coinDay: day, coinRuns: used + 1 });
      }
      coin = runCoin && tips < TIP_MAX;
      if (coin) tips++;
    }
    const rec = getRec();
    saveRec({ ...rec, served: rec.served + 1, perfect: rec.perfect + (g === "p" ? 1 : 0) });
    const day = todayKey();
    if (handed.day !== day) handed = { day, n: 0, sent: false };
    handed.n++;
    owe({ coins: +coin, track: handed.n >= 3 && !handed.sent });
    if (handed.n >= 3) handed.sent = true;
    phase = "react";
    hooks.ui({ phase, marks, face: g === "p" ? "happy" : g === "c" ? "smile" : "meh", me: g === "p" ? "wow" : g === "c" ? "happy" : "n", fx: { g, n: ++fxN, coin } });
    talk(who, pick(D.LINES[g]));
    if (g === "p") ring("bell", 0.24, [12, 16, 19, 24], 0.08);
    else ring("box", 0.4, g === "c" ? [7, 12] : [4, 0], 0.14);
    if (coin) ring("chip", 0.4, [19, 24], 0.07, 0.4);
    hooks.say(`${STAMP[g]}${g === "p" ? "" : `（ちゅうもんは ${D.sayOf(order as D.Order)}）`}${coin ? "夢中コイン 1\u00a0まい。" : ""}`);
    later(T.react, exit);
  }
  function leave() {
    stopClock();
    phase = "leave";
    marks = [...marks, { g: "l", m: null }];
    idleLeaves = touched ? 0 : idleLeaves + 1;
    queue = [];
    hooks.ui({ phase, marks, face: "sad", me: "sad", fx: { g: "l", n: ++fxN, coin: false } });
    talk(who, pick(D.LINES.l));
    ring("box", 0.35, [7, 3], 0.22);
    hooks.say(`${D.GUESTS[who]}は、まちくたびれて かえりました。`);
    later(T.leave, exit);
  }
  function exit() {
    phase = "exit";
    hooks.ui({ phase });
    later(T.exit, () => {
      fresh();
      if (++k >= D.DAY) return end();
      // さわらないで 2 人 かえったら、おやすみ（おすと つづき）
      if (idleLeaves >= 2) {
        pending = true;
        return hold();
      }
      enter();
    });
  }
  function end() {
    phase = "end";
    order = null;
    const perfect = marks.filter((x) => x.g === "p").length;
    const rec = getRec();
    const e: DayEnd = { perfect, sales, tips, marks, best: rec.best >= 0 && perfect > rec.best, first: rec.best < 0, master: perfect === D.DAY, noTip: runCoin === false };
    saveRec({ ...rec, days: rec.days + 1, best: Math.max(rec.best, perfect), sales: Math.max(rec.sales, sales), last: marks.map((x) => D.codeOf(x.g, x.m)) });
    hooks.ui({ phase, order, k, end: e, me: perfect >= 6 ? "wow" : "happy", fx: null });
    talk(-1, D.ME.end);
    ring("box", 0.4, [0, 4, 7, 12, 16], 0.1);
    if (e.master) {
      ring("bell", 0.24, [19, 24, 28, 31], 0.08, 0.6);
      owe({ unlock: true });
    }
    hooks.say(endText(e));
  }
  function done() {
    phase = "done";
    const rec = getRec();
    saveRec({ ...rec, made: rec.made + 1 });
    hooks.ui({ phase, done: madeOf(crepe), me: "wow" });
    talk(-1, D.ME.freeDone);
    ring("bell", 0.24, [12, 16, 19, 24], 0.08);
  }
  /** とめる（白紙の 演出・さわらないで 2 人 かえった）。おすと つづき */
  function hold() {
    if (held || mode !== "day" || phase === "end") return;
    held = true;
    stopClock();
    hooks.ui({ held });
    talk(-1, D.ME.held);
    hooks.say("おみせを とめました。［つづける］で つづきから。");
  }
  function resume() {
    if (!held) return;
    [held, idleLeaves] = [false, 0];
    hooks.ui({ held });
    if (pending) {
      pending = false;
      enter();
    } else runClock();
  }
  const onVis = () => (document.hidden ? stopClock() : runClock());
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", pay);

  return {
    open,
    free: () => (begin("free"), talk(-1, D.ME.free)),
    quit: () => (begin("idle"), talk(-1, D.ME.idle)),
    /** じぶんの クレープ：もう 1 こ */
    again: () => (([phase, queue] = ["none", []]), fresh(), hooks.ui({ phase, done: null, me: "happy" }), talk(-1, D.ME.free)),
    tap,
    main,
    redo,
    hold,
    resume,
    visible(v: boolean) {
      seen = v;
      if (v) runClock();
      else stopClock();
    },
    destroy() {
      pay();
      gone = true;
      quiet();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", pay);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ mode, phase, k, who, order, made: madeOf(crepe), stage: crepe.stage, left: Math.round(left), held, seen, idleLeaves, marks: marks.map((x) => x.g).join(""), sales, tips, runCoin, handed: { ...handed }, timers: timers.size, tick: tick > 0, rec: getRec() }),
          /** いまの ちゅうもんを つくって わたす（miss：ふやして ちがえる 数） */
          serve(miss = 0) {
            if (phase !== "order" || !order) return false;
            const f = [...order.fruits, ...Array.from({ length: miss }, (_, i) => i % 8)];
            set({ ...crepe, stage: "rolled", cream: order.cream, items: f.map((x) => ({ id: ++seq, f: x })), sauce: order.sauce, spr: order.spr });
            main();
            return true;
          },
          leaveNow: () => phase === "order" && ((left = 0), stopClock(), leave(), true),
          wait: (ms: number) => (left = ms),
          speed: (f: number) => (speed = f),
          set: (v: unknown) => saveRec(clean(v)),
          reset: () => ((handed = { day: "", n: 0, sent: false }), saveRec(NO_REC)),
        }
      : null,
  };
}

/* ───── 絵 ───── */

function P({ p }: { p: D.Paths }) {
  return p.map((x) => <path key={x.fill} fill={x.fill} d={x.d} />);
}
function Layers({ list }: { list: readonly D.Layer[] }) {
  return list.map((l, i) => (
    <g key={i} transform={l.at[0] || l.at[1] ? `translate(${l.at[0]} ${l.at[1]})` : undefined}><P p={l.p} /></g>
  ));
}
/** まいた クレープ（小さな 絵。けっかの ならび・できあがり） */
function ConePic({ m, size, label }: { m: D.Made; size: number; label?: string }) {
  return (
    <svg className="hs-cr-pic" viewBox="0 0 32 40" width={size} height={(size * 40) / 32} shapeRendering="crispEdges" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <Layers list={D.coneLayers(m)} />
    </svg>
  );
}
/** 話している 人の 顔（しろか、おきゃくさん） */
function Talker({ by }: { by: number }) {
  if (by < 0)
    return <svg viewBox="0 0 18 14" shapeRendering="crispEdges" aria-hidden="true"><P p={D.paint(SPRITES.shiro)} /></svg>;
  const g = D.guestBase[by];
  return (
    <svg viewBox={`0 ${Math.max(0, g.top - 3)} 24 ${Math.min(g.top, 3) + 15}`} shapeRendering="crispEdges" aria-hidden="true">
      <P p={g.paths} />
      <P p={D.faceOf("n", by)} />
    </svg>
  );
}

/** うごかない 絵（空・メニュー・はしら・のき） */
const Backdrop = memo(function Backdrop() {
  return (
    <>
      <rect width={D.SW} height={D.SH} fill={D.PAL.v} />
      <P p={D.SKY} />
      <P p={D.MENU} />
      <P p={D.POSTS} />
      <P p={D.AWNING} />
    </>
  );
});
/** 舞台に 出る ものが かわった ときだけ 描きなおす（ことばだけ かわった ときは そのまま） */
const SCENE_KEYS = ["mode", "phase", "crepe", "marks", "who", "k", "face", "me", "fx"] as const;
/** お店の 舞台（160 × 104）。うごきは CSS（data-phase・data-stage） */
const Scene = memo(SceneView, (a, b) => SCENE_KEYS.every((x) => a.ui[x] === b.ui[x]));
function SceneView({ ui }: { ui: Ui }) {
  const { mode, phase, crepe, marks } = ui;
  const g = D.guestBase[ui.who];
  const guestOn = mode === "day" && phase !== "none" && phase !== "end";
  const items = [...crepe.items].sort((a, b) => a.f - b.f || a.id - b.id);
  const pos = D.layout(items.length);
  const m = madeOf(crepe);
  const last = marks.at(-1)?.m;
  const holding = (phase === "react" || phase === "exit") && last;
  const label = `しろの クレープやさん。${guestOn ? `${D.GUESTS[ui.who]}が きている。` : ""}やく台：${crepe.stage === "empty" ? "からっぽ" : crepe.stage === "pour" ? "きじを やいている" : `${D.sayOf(m)}${crepe.stage === "rolled" ? "（まいた）" : ""}`}`;
  return (
    <svg className="hs-cr-scene" viewBox={`0 0 ${D.SW} ${D.SH}`} shapeRendering="crispEdges" role="img" aria-label={label}>
      <Backdrop />
      {guestOn && (
        <g className="hs-cr-guest" data-phase={phase} key={`g${ui.k}`}>
          <g transform={`translate(${D.AT.guest[0]} ${D.AT.guest[1] - g.top})`}>
            <P p={g.paths} />
            <P p={D.faceOf(ui.face, ui.who)} />
          </g>
          {holding && <g transform={`translate(${D.AT.held[0]} ${D.AT.held[1]}) scale(0.7)`}><Layers list={D.coneLayers(last)} /></g>}
        </g>
      )}
      <g transform={`translate(${D.AT.me[0]} ${D.AT.me[1]}) scale(1.5)`}><g className="hs-cr-me" data-me={ui.me} key={`${ui.me}${ui.fx?.n ?? 0}`}><P p={D.paint(ME_ROWS[ui.me])} /></g></g>
      <P p={D.COUNTER} />
      {mode === "day" &&
        Array.from({ length: D.DAY }, (_, i) => {
          const now = i === ui.k && phase !== "end" && !marks[i];
          return <g key={i} transform={`translate(${D.tallyX(i)} 93)`} className={now ? "hs-cr-now" : undefined}><P p={D.TALLY[marks[i]?.g ?? (now ? "now" : "todo")]} /></g>;
        })}
      <g transform={`translate(${D.AT.grill[0]} ${D.AT.grill[1]})`}>
        <P p={D.GRIDDLE} />
        {crepe.stage !== "empty" && crepe.stage !== "rolled" && (
          <g className="hs-cr-crepe" data-stage={crepe.stage} key={crepe.n}>
            {crepe.stage === "pour" ? (
              <>
                <g className="hs-cr-raw"><P p={D.BATTER_RAW} /></g>
                <g className="hs-cr-cook"><P p={D.BATTER} /></g>
              </>
            ) : (
              <P p={D.BATTER} />
            )}
            {crepe.cream >= 0 && <g className="hs-cr-cream" key={`c${crepe.cream}`}><P p={D.CREAM[crepe.cream]} /></g>}
            {items.map((it, i) => (
              <g key={it.id} className="hs-cr-item" style={{ transform: `translate(${D.itemAt(pos[i]).join("px, ")}px)` }}><g className="hs-cr-drop"><P p={D.FRUIT_PATHS[it.f]} /></g></g>
            ))}
            {crepe.sauce && <g className="hs-cr-top"><P p={D.SAUCE} /></g>}
            {crepe.spr && <g className="hs-cr-top"><P p={D.SPRINKLES} /></g>}
          </g>
        )}
      </g>
      {crepe.stage === "rolled" && (phase === "order" || phase === "give" || mode === "free") && (
        <g className={phase === "give" ? "hs-cr-cone is-give" : "hs-cr-cone"} key={`k${crepe.n}`}><g className="hs-cr-pop"><Layers list={D.coneLayers(m)} /></g></g>
      )}
      {(crepe.stage === "pour" || crepe.stage === "flat") && (
        <g className="hs-cr-steam" key={`s${crepe.n}${crepe.stage}`}>
          {[86, 98, 110].map((x, i) => (
            <g key={x} transform={`translate(${x} ${11 + (i % 2) * 4})`}><g style={{ animationDelay: `${i * 0.35}s` }}><P p={D.STEAM} /></g></g>
          ))}
        </g>
      )}
      {ui.fx?.g === "p" && phase === "react" && (
        <g className="hs-cr-hearts" key={`h${ui.fx.n}`}>
          {[5, 14, 23].map((x, i) => (
            <g key={x} transform={`translate(${x} ${48 - (i % 2) * 5})`}><g style={{ animationDelay: `${i * 0.18}s` }}><P p={D.HEART} /></g></g>
          ))}
        </g>
      )}
    </svg>
  );
}

/** ちゅうもんの ふきだし（平らな クレープの 絵と、まつ 時間の ぼう） */
const Bubble = memo(function Bubble({ order, barRef }: { order: D.Order; barRef: (el: HTMLElement | null) => void }) {
  return (
    <div className="hs-cr-bubble" role="img" aria-label={`ちゅうもん：${D.sayOf(order)}`}>
      <svg viewBox="5 5 54 54" shapeRendering="crispEdges" aria-hidden="true"><Layers list={D.flatLayers(order)} /></svg>
      <i className="hs-cr-wait" aria-hidden="true"><b ref={barRef} /></i>
    </div>
  );
});
/** ボタンの 小さな 絵 */
function Icon({ p, w = 9, h = 9 }: { p: D.Paths; w?: number; h?: number }) {
  return <svg className="hs-cr-icon" viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" aria-hidden="true"><P p={p} /></svg>;
}

/** 材料の ボタン（かわった ボタンだけ 描きなおす） */
type IngProps = { kind: Act["kind"]; i: number; name: string; icon: D.Paths; say: string; c?: string; n?: number; on?: boolean; hint: boolean; off: boolean; shake: number; onTap(a: Act): void };
const Ing = memo(function Ing({ kind, i, name, icon, say, c, n, on, hint, off, shake, onTap }: IngProps) {
  return (
    <button
      type="button" className="hs-cr-ing" data-kind={kind} data-hint={hint || undefined} style={c ? ({ "--c": c } as CSSProperties) : undefined}
      aria-label={`${say}${n ? `（いま ${nb(n, "こ")}）` : on ? "（のせた）" : ""}`} aria-disabled={off || undefined} aria-keyshortcuts={kind === "fruit" ? `${i + 1}` : undefined}
      onClick={() => onTap({ kind, i })}
    >
      <span key={`s${shake}`} className={shake ? "hs-cr-ing-in is-no" : "hs-cr-ing-in"}>
        <Icon p={icon} h={kind === "fruit" ? 9 : 8} />
        <span className="hs-cr-ing-t">{name === "ブルーベリー" ? <>ブルー<wbr />ベリー</> : name}</span>
      </span>
      {n ? <b className="hs-cr-n">{n}</b> : on ? <b className="hs-cr-n is-on">✓</b> : null}
    </button>
  );
});
const CREAM_ICONS = D.CREAMS.map((c) => D.paint(c.icon));
const TOP_ICONS = D.TOPS.map((t) => D.paint(t.icon));

/* ───── 画面 ───── */

const FILE = "shiro-crepe.png";
type Want = "" | "main" | "again" | "open" | "save";
export function SecretCrepe() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const gameRef = useRef<Shop | null>(null);
  const want = useRef<Want>("");
  const mainRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const g = createShop({
      ui: (p) => {
        // けっかが 出る：ボタンが かわるので、フォーカスは［もう 1 日］へ
        if (p.phase === "end" || p.phase === "done") {
          const a = document.activeElement;
          if (!a || a === document.body || box.contains(a)) want.current = p.phase === "end" ? "again" : "save";
        }
        setUi((u) => ({ ...u, ...p }));
      },
      say: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)),
      wait: (f) => {
        const b = barRef.current;
        if (!b) return;
        b.style.transform = `scaleX(${f.toFixed(3)})`;
        b.dataset.low = f < 0.3 ? "2" : f < 0.6 ? "1" : "0";
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    // 見えない ときは 時計も CSS の 動きも とめる（data-away）
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((es) => {
            const v = es[es.length - 1].isIntersecting;
            box.toggleAttribute("data-away", !v);
            g.visible(v);
          });
    io?.observe(box);
    const wnd = window as unknown as Record<string, unknown>;
    if (g.dev) wnd.__muchuCrepe = { ...g.dev, open: g.open, free: g.free, quit: g.quit, tap: g.tap, main: g.main, redo: g.redo, hold: g.hold, resume: g.resume };
    return () => {
      off();
      io?.disconnect();
      if (g.dev) delete wnd.__muchuCrepe;
      g.destroy();
      gameRef.current = null;
    };
  }, []);
  // はじめた：箱が ぜんぶ 見えるように（スマホは 下の タブの 上まで）
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!ui.games || !r) return;
    const down = Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60);
    if (down > 0) window.scrollBy({ top: down, behavior: calm() ? "auto" : "smooth" });
  }, [ui.games]);
  useEffect(() => {
    const w = want.current;
    if (!w) return;
    want.current = "";
    ({ main: mainRef, again: againRef, open: openRef, save: saveRef })[w].current?.focus({ preventScroll: true });
  }, [ui.mode, ui.phase, ui.games, ui.held]);
  // 見せていた 画像を しまったら、URL を 片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  /** ボタンを おした（押した 中で 音の 用意をして、つぎに フォーカスを 置く 所を おぼえる） */
  const go = (f: (g: Shop) => void, then: Want = "") => {
    primeAudio();
    const g = gameRef.current;
    if (!g) return;
    if (then) want.current = then;
    f(g);
  };
  /** 材料を おした・ふきだしの ぼう（いつも 同じ 関数。ボタンを 描きなおさない ため） */
  const onTap = useCallback((a: Act) => {
    primeAudio();
    gameRef.current?.tap(a);
  }, []);
  const setBar = useCallback((el: HTMLElement | null) => {
    barRef.current = el;
  }, []);
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^[1-8]$/.test(e.key)) return;
    e.preventDefault();
    if (e.repeat) return;
    primeAudio();
    gameRef.current?.tap({ kind: "fruit", i: Number(e.key) - 1 });
  };
  /** じぶんの クレープを 画像に（スマホは 共有 → できなければ 長押しで 保存。パソコンは ファイル） */
  const save = async (m: D.Made) => {
    if (busy) return;
    primeAudio();
    setBusy(true);
    try {
      const h = boxRef.current?.closest("section")?.querySelector("h2");
      const d = new Date();
      const cv = D.cardCanvas(m, "しろの クレープやさん", [`${d.getMonth() + 1}\u00a0月 ${d.getDate()}\u00a0日の じぶんの クレープ`, D.sayOf(m)], (h ? getComputedStyle(h).fontFamily : "") || "sans-serif");
      const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
      if (!blob) throw new Error("no image");
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (x: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "しろの クレープやさん" });
          return setSaid("クレープの 画像を、共有の 画面に 出しました。");
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      if (touch) {
        setPreview(url);
        return setSaid("画像を 出しました。長押しして 保存してください。");
      }
      const a = Object.assign(document.createElement("a"), { href: url, download: FILE });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      ring("bell", 0.3, [0, 7, 12], 0.08);
      setSaid(`画像を 保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう いちど おしてみてください");
    } finally {
      setBusy(false);
    }
  };

  const { mode, phase, crepe, order } = ui;
  const building = (mode === "day" && phase === "order") || (mode === "free" && phase === "none");
  const counts = D.FRUITS.map((_, f) => crepe.items.filter((x) => x.f === f).length);
  // はじめての 日の 2 人めまでは、つぎに おす 材料を そっと 光らせる
  const hint =
    !building || mode !== "day" || rec.days > 0 || ui.k > 1 || !order || crepe.stage !== "flat"
      ? ""
      : crepe.cream !== order.cream
        ? `cream${order.cream}`
        : (D.FRUITS.map((_, f) => (counts[f] < D.countOf(order, f) ? `fruit${f}` : "")).find(Boolean) ?? "");
  const mainLabel = { empty: "やく", pour: "やいてるよ…", flat: "くるっと まく", roll: "まいてるよ…", rolled: mode === "free" ? "できあがり！" : "わたす" }[crepe.stage];
  const mainOk = building && (crepe.stage === "empty" || crepe.stage === "flat" || crepe.stage === "rolled");
  const pulse = mainOk && (crepe.stage !== "flat" || crepe.items.length > 0);
  const e = ui.end;
  const shake = (at: string) => (ui.nope?.at === at ? ui.nope.n : 0);
  const off = !building;
  return (
    <section className="hm-sec hs-cr" aria-labelledby="hs-cr-h">
      <div className="hm-wrap">
        <h2 id="hs-cr-h" className="hm-h2 px-title">しろの<wbr />クレープやさん</h2>
        <p className="hm-lead">
          <span className="keep">{"お客さんの ちゅうもんどおりに、"}</span>
          <span className="keep">{"クレープを つくろう。"}</span>
        </p>

        <div className="hs-cr-game">
          <div ref={boxRef} className="hs-cr-box" data-mode={mode} data-phase={phase} data-held={ui.held || undefined} onKeyDown={onKey}>
            <div className="hs-cr-talk">
              <span className="hs-cr-face" key={`f${ui.talk.by}`}><Talker by={ui.talk.by} /></span>
              <p className="hs-cr-say" key={`t${ui.talk.n}`}>{ui.talk.t}</p>
              {mode === "day" && <p className="hs-cr-count"><b>{Math.min(ui.k + 1, D.DAY)}</b>{"/8"}<span className="sr-only">人め</span></p>}
            </div>

            <div className="hs-cr-stage">
              <Scene ui={ui} />
              {order && (phase === "order" || phase === "give") && <Bubble key={`b${ui.k}`} order={order} barRef={setBar} />}
              {ui.fx && (phase === "react" || phase === "leave") && <p className="hs-cr-stamp" data-g={ui.fx.g} key={`x${ui.fx.n}`} aria-hidden="true">{STAMP[ui.fx.g]}{ui.fx.coin && <small>コイン +1</small>}</p>}
              {ui.held && <div className="hs-cr-held"><button type="button" className="hs-cr-big" onClick={() => go((g) => g.resume(), "main")}>つづける</button></div>}
            </div>

            <div className="hs-cr-desk" inert={ui.held || undefined}>
              {mode === "idle" ? (
                <div className="hs-cr-idle">
                  <button ref={openRef} type="button" className="hs-cr-big hs-cr-open" onClick={() => go((g) => g.open(), "main")}>
                    <Icon p={D.paint(SPRITES.crepe)} w={13} h={13} />
                    おみせを ひらく
                  </button>
                  <button type="button" className="hs-cr-sub" onClick={() => go((g) => g.free(), "main")}>じぶんの クレープを つくる</button>
                  <p className="hs-cr-note">
                    <span className="keep">{"おきゃくさんは 1\u00a0日 8\u00a0人。"}</span>
                    <span className="keep">ふきだしの えと おなじ クレープを つくってね。</span>
                  </p>
                </div>
              ) : phase === "end" && e ? (
                <div className="hs-cr-end" role="group" aria-label="きょうの けっか">
                  <p className="hs-cr-end-t px-title">{e.master ? "みんな にっこり！" : "おみせ おしまい！"}</p>
                  <ul className="hs-cr-row">
                    {e.marks.map((x, i) => (
                      <li key={i} data-g={x.g} style={{ animationDelay: `${i * 0.08}s` }}>
                        {x.m ? <ConePic m={x.m} size={30} label={`${nb(i + 1, "人め")}：${STAMP[x.g]}`} /> : <span className="hs-cr-gone" role="img" aria-label={`${nb(i + 1, "人め")}：かえった`} />}
                        <i aria-hidden="true">{x.g === "p" ? "♥" : x.g === "c" ? "○" : x.g === "x" ? "△" : "×"}</i>
                      </li>
                    ))}
                  </ul>
                  <p className="hs-cr-sum">
                    <span className="keep">{"ぴったり "}<b>{e.perfect}</b>{"\u00a0/\u00a08"}</span>
                    <span className="keep">{"うりあげ "}<b>{e.sales.toLocaleString("ja-JP")}</b>{"\u00a0えん"}</span>
                  </p>
                  <p className="hs-cr-tags">
                    {e.master ? <em>クレープ名人！</em> : e.best ? <em>ベスト こうしん！</em> : e.first ? <em>はじめての おみせ</em> : <span className="keep">{`ベスト ぴったり ${Math.max(0, rec.best)}\u00a0人`}</span>}
                    {e.tips > 0 && <span className="hs-cr-coin">{`コイン +${e.tips}`}</span>}
                    {e.noTip && e.perfect > 0 && <span className="keep">きょうの チップは おしまい</span>}
                  </p>
                  <div className="hs-cr-end-go">
                    <button ref={againRef} type="button" className="hs-cr-big" onClick={() => go((g) => g.open(), "main")}>{"もう 1\u00a0日"}</button>
                    <button type="button" className="hs-cr-sub" onClick={() => go((g) => g.quit(), "open")}>おしまい</button>
                  </div>
                </div>
              ) : phase === "done" && ui.done ? (
                <div className="hs-cr-end is-free" role="group" aria-label="できあがった クレープ">
                  <p className="hs-cr-end-t px-title">できあがり！</p>
                  <ConePic m={ui.done} size={72} label={`じぶんの クレープ：${D.sayOf(ui.done)}`} />
                  <div className="hs-cr-end-go">
                    <button ref={saveRef} type="button" className="hs-cr-big" aria-disabled={busy || undefined} onClick={() => ui.done && void save(ui.done)}>がぞうで ほぞん</button>
                    <button type="button" className="hs-cr-sub" onClick={() => go((g) => g.again(), "main")}>{"もう 1\u00a0こ"}</button>
                    <button type="button" className="hs-cr-sub" onClick={() => go((g) => g.quit(), "open")}>おしまい</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="hs-cr-tray" role="group" aria-label="ざいりょう">
                    {D.CREAMS.map((c, i) => <Ing key={`c${i}`} kind="cream" i={i} name={c.name} icon={CREAM_ICONS[i]} say={c.say} on={crepe.cream === i} hint={hint === `cream${i}`} off={off} shake={shake(`cream${i}`)} onTap={onTap} />)}
                    {D.TOPS.map((t, i) => <Ing key={`t${i}`} kind="top" i={i} name={t.name} icon={TOP_ICONS[i]} say={t.say} on={i ? crepe.spr : crepe.sauce} hint={false} off={off} shake={shake(`top${i}`)} onTap={onTap} />)}
                    {D.FRUITS.map((f, i) => <Ing key={`f${i}`} kind="fruit" i={i} name={f.name} icon={D.FRUIT_PATHS[i]} say={f.say} c={D.HEX[i]} n={counts[i]} hint={hint === `fruit${i}`} off={off} shake={shake(`fruit${i}`)} onTap={onTap} />)}
                  </div>
                  <div className="hs-cr-acts">
                    <button type="button" className="hs-cr-redo" aria-disabled={!building || crepe.stage === "empty" || crepe.stage === "pour" || undefined} onClick={() => go((g) => g.redo())}>
                      <Icon p={D.ICON.redo} />
                      やりなおし
                    </button>
                    <button ref={mainRef} type="button" className="hs-cr-main" data-step={crepe.stage} data-pulse={pulse || undefined} aria-disabled={!mainOk || undefined} onClick={() => go((g) => g.main())}>
                      {crepe.stage === "rolled" ? <Icon p={D.ICON.give} /> : crepe.stage === "flat" || crepe.stage === "roll" ? <ConePic m={madeOf(crepe)} size={20} /> : <Icon p={D.ICON.bake} />}
                      {mainLabel}
                    </button>
                  </div>
                </>
              )}
            </div>
            {preview && (
              <div className="hs-cr-preview">
                {/* eslint-disable-next-line @next/next/no-img-element -- その場で 作った 画像（長押しで 保存） */}
                <img src={preview} alt="じぶんの クレープの 画像（長押しで 保存）" />
                <button type="button" className="hs-cr-sub" onClick={() => setPreview(null)}>とじる</button>
              </div>
            )}
          </div>

          <div className="hs-cr-side">
            <p className="hs-cr-rec">
              {(rec.days || rec.served || rec.made
                ? [`おみせ ${nb(rec.days, "回")}`, `わたした クレープ ${nb(rec.served, "こ")}`, `ベスト ぴったり ${rec.best < 0 ? "未取組" : `${rec.best}\u00a0/\u00a08`}`, ...(rec.made ? [`じぶんの クレープ ${nb(rec.made, "こ")}`] : [])]
                : ["きろく：未取組"]
              ).map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
            {mode !== "idle" && <button type="button" className="hs-cr-sub" onClick={() => go((g) => g.quit(), "open")}>{mode === "day" ? "おみせを しめる" : "じぶんの クレープを おわる"}</button>}
            <SoundSwitch />
            <p className="hs-cr-kb">
              {["キーボードでも あそべます", "（ボタンを えらんで Enter、", "1〜8 で くだもの）"].map((t) => <span key={t} className="keep">{t}</span>)}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
