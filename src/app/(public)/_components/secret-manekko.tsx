"use client";

/*
 * まねっこ ドレミ（ひみつのホーム）。v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * しろが 指揮ぼうを ふって、紙の すず（白い バンダナの 色。赤＝ド … ピンク＝たかい ド）を じゅんに ならす。
 * おなじ じゅんに おして まねする。1 回 できる ごとに 音が 1 つ ふえる（長く なるほど 少し はやく）。
 * - はじめは「れんしゅう」：すずを おすと、その 音が 鳴る。レベル（やさしい＝ド・ミ・ソ・たかい ド の 大きい 4 つ／ふつう 6 つ／むずかしい 8 つ）を おすと スタート
 * - しろの ばん：音は Web Audio の 時計で 予約し、光（紙が その 色に そまる）も その 時刻に 合わせる。鳴って いる あいだは おせない。
 *   あなたの ばん：おした 音が 上の 点に 色で 入る。まちがえたら「あれ？」。しろが ほんとうの すずを もういちど ならして おしまい
 *   （けっかの 札：まねできた 数・ベスト・まねできた 音の 色の ならび。［♪ きく］で その メロディ）。32 こ まで できたら「かんぺき」
 * - ごほうび（0.8 秒後。それより 早く はなれたら そのとき）：5 こ まねできたら track("manekko")（この 画面で 1 回）・12 こで unlock("manekko")・
 *   夢中コインは まねできた 数が 4 の 倍数（4・8・12…）に はじめて とどいたら 1 まい（レベル ごと。1 日 3 まいまで。おしまいの とき）
 * - 音を 出さない 設定の 人には、大きな［音を出して あそぶ］と［音なしで あそぶ］（光だけでも あそべる）
 * - キー：1〜8 か A S D F G H J K で すず（左上から じゅんに）・Esc で とめる（箱の 中に フォーカスが あるとき）
 * - とめる：ほかの タブ・白紙の 演出・あそぶ所が 見えない とき・Esc（［つづける］で、しろが はじめから ならし なおす）
 * - 記録は その端末だけ（localStorage の muchu-manekko。{ v: 1, best: { easy, normal, hard }（まねできた いちばん 長い 数。null は 未プレイ）,
 *   paid: { easy, normal, hard }（コインを わたした 4 の 倍数）, plays, level（さいごに えらんだ レベル）, coinDay, coinN }）。残せない ブラウザでも あそべる
 * - コマは 回さない（光・指揮ぼう・紙ふぶきは CSS）。確かめる用（手元の 画面だけ）：window.__muchuManekko
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { DressedShiro } from "./secret-shiro";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, setSound, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-manekko.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;

/* ───── 音と 色（ド＝0 … たかい ド＝7。白い バンダナの 8 色と 同じ じゅん） ───── */

const NOTE = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const SAY = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "たかい ド"] as const;
const CALL = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "たかい\u00a0ド"] as const;
const COLOR = ["あか", "オレンジ", "きいろ", "みどり", "みずいろ", "あお", "むらさき", "ピンク"] as const;
const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
/** 白に 色を まぜる（a＝色の わりあい）：鳴って いない すずの 紙と、下の ふち */
const mix = (hex: string, a: number) => `#${[1, 3, 5].map((i) => Math.round(255 + (parseInt(hex.slice(i, i + 2), 16) - 255) * a).toString(16).padStart(2, "0")).join("")}`;
const PAD_STYLE = HEX.map((c, i) => ({ "--c": c, "--t": mix(c, 0.2), "--b": mix(c, 0.6), ...(i === 0 || i === 5 ? { "--fg": "#ffffff" } : {}) }) as CSSProperties);
/** パソコンの キー（左上の すずから。1〜8 でも） */
const LETTERS = "asdfghjk";
const names = (q: readonly number[]) => q.map((n) => `${SAY[n]}（${COLOR[n]}）`).join("、");

type Level = "easy" | "normal" | "hard";
const LEVEL_IDS: readonly Level[] = ["easy", "normal", "hard"];
/** pads：ならべる すず（音）・gap：はじめの 音の あいだ（秒） */
const LEVELS: Record<Level, { name: string; sub: string; pads: readonly number[]; gap: number }> = {
  easy: { name: "やさしい", sub: "4\u00a0つの すず", pads: [0, 2, 4, 7], gap: 0.7 },
  normal: { name: "ふつう", sub: "6\u00a0つの すず", pads: [0, 1, 2, 4, 5, 7], gap: 0.64 },
  hard: { name: "むずかしい", sub: "8\u00a0つの すず", pads: [0, 1, 2, 3, 4, 5, 6, 7], gap: 0.6 },
};
/** いちばん 長い まねっこ（ここまで できたら おしまい） */
const MAX = 32;
/** 時間（秒）：鳴らし はじめ・しろの ばんの はじめの ま・いちばん みじかい あいだ・1 こ ごとに みじかく・光る 長さ（あいだの 何わり） */
const T = { lead: 0.08, pre: 0.35, min: 0.36, step: 0.02, on: 0.62 };
const gapOf = (lv: Level, len: number) => Math.max(T.min, LEVELS[lv].gap - (len - 1) * T.step);
/** コイン：この 数の 倍数に はじめて とどいたら 1 まい（1 日 max まいまで）・おねがい・ひみつ の 数 */
const COIN = { step: 4, max: 3 };
const GOAL = { track: 5, unlock: 12 };
/** おねがい（track）は、この 画面で 1 回だけ */
let trackedOnce = false;

/** 紙の すず（11 × 10 マス。c は すずの 色＝currentColor。中の 玉は ふちの 上＝たかい ドの 点と まざらない ように） */
const BELL = ["....kkk....", "....k.k....", "...kkkkk...", "..kcwccck..", "..kcwccck..", "..kcwccck..", ".kcwccccck.", ".kccccccck.", "kcccckcccck", "kkkkkkkkkkk"];
function bellD(ch: string) {
  let d = "";
  BELL.forEach((r, y) => {
    for (let x = 0; x < r.length; ) {
      let n = 0;
      while (r[x + n] === ch) n++;
      if (n) d += `M${x} ${y}h${n}v1h-${n}z`;
      x += n || 1;
    }
  });
  return d;
}
const BELL_D = { k: bellD("k"), c: bellD("c"), w: bellD("w") };
/** 紙ふぶき（色・よこの 場所 %・おくれ ms） */
const FUBUKI = [0, 4, 2, 6, 1, 5, 3, 7, 2, 0, 6, 4].map((c, k) => ({ "--c": HEX[c], "--x": `${(k * 41 + 7) % 96}%`, "--d": `${(k % 4) * 90}ms` }) as CSSProperties);

/* ───── その端末だけの 記録（localStorage の muchu-manekko） ───── */

const KEY = "muchu-manekko";
type Per<V> = Record<Level, V>;
type Rec = { v: 1; best: Per<number | null>; paid: Per<number>; plays: number; level: Level; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, best: { easy: null, normal: null, hard: null }, paid: { easy: 0, normal: 0, hard: 0 }, plays: 0, level: "easy", coinDay: "", coinN: 0 };
const per = <V,>(f: (l: Level) => V): Per<V> => ({ easy: f("easy"), normal: f("normal"), hard: f("hard") });
const int = (n: unknown, max: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= max ? n : null);
const obj = (o: unknown) => (o && typeof o === "object" ? (o as Record<string, unknown>) : {});
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as unknown;
    if (!o || typeof o !== "object") return NO_REC;
    const { best, paid, plays, level, coinDay, coinN } = obj(o);
    const day = typeof coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(coinDay) ? coinDay : "";
    return {
      v: 1,
      best: per((l) => int(obj(best)[l], MAX)),
      paid: per((l) => {
        const n = int(obj(paid)[l], MAX) ?? 0;
        return n - (n % COIN.step);
      }),
      plays: int(plays, 1e7) ?? 0,
      level: LEVEL_IDS.find((l) => l === level) ?? "easy",
      coinDay: day,
      coinN: day ? (int(coinN, COIN.max) ?? 0) : 0,
    };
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
    /* 残せない ブラウザでも、この 画面の あいだは 記録が 見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  // ほかの タブで 変わったとき
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── あそびの 中身（時間と 音） ───── */

type Phase = "idle" | "show" | "input" | "good" | "oops" | "held" | "result";
type Lit = { note: number; kind: "show" | "tap" | "hint"; n: number };
/** しろ：休む・指揮（1 拍）・見まもる・よろこぶ・あれ？ */
type Act = "rest" | "beat" | "watch" | "yay" | "huh";
type Why = "stop" | "hidden" | "away" | "show";
type Result = { level: Level; got: number; best: number; better: boolean; first: boolean; coins: number; all: boolean; notes: readonly number[] };
type Ui = {
  phase: Phase; level: Level; seq: readonly number[]; shown: number; pos: number; got: number; lit: Lit | null; miss: { note: number; n: number } | null;
  act: Act; beat: number; bn: number; say: string; burst: number; result: Result | null; games: number; hum: number;
};
const UI0: Ui = { phase: "idle", level: "easy", seq: [], shown: 0, pos: 0, got: 0, lit: null, miss: null, act: "rest", beat: 0, bn: 0, say: "", burst: 0, result: null, games: 0, hum: -1 };
const HOLD: Record<Why, string> = { stop: "とめました。", hidden: "ほかの 画面に うつったので、とめました。", away: "あそぶ所が 見えなく なったので、とめました。", show: "白紙の 演出が はじまったので、とめました。" };
const cheerOf = (r: Result) =>
  r.all ? "ぜんぶ まねできた！ かんぺき！" : r.got >= GOAL.unlock ? `${nb(r.got, "こ")}！ ドレミの まねっこ名人！` : r.better ? `${nb(r.got, "こ")}！ ベスト こうしん！` : r.got >= GOAL.track ? `${nb(r.got, "こ")}！ よく おぼえたね` : r.got ? `${nb(r.got, "こ")} まねできた！` : "ドンマイ！ もういちど！";
const resultText = (r: Result) =>
  `おしまい。${nb(r.got, "こ")} まねできました。${r.better ? "ベスト こうしん！" : r.first ? "" : `ベストは ${nb(r.best, "こ")}。`}${r.coins ? `夢中コイン ${nb(r.coins, "まい")}。` : ""}［もういちど］で また あそべます。`;

/** seen：あそぶ所が 2 わり 以上 見えているか（IntersectionObserver の 知らせが おくれても たしかめる） */
type Hooks = { ui(p: Partial<Ui>): void; off(n: number): void; say(t: string): void; seen(): boolean };
type Game = ReturnType<typeof createGame>;

function createGame(hooks: Hooks) {
  let phase: Phase = "idle";
  let level: Level = "easy";
  let seq: number[] = [];
  let [pos, got, banked, beat, flash, burst, games, payT, shownAt, speed] = [0, 0, -1, 0, 0, 0, 0, 0, 0, 1];
  let [gone, seen] = [false, true];
  /** とめた あと：おなじ ながさを もういちど（replay）か、1 つ ふやして（next） */
  let after: "replay" | "next" = "replay";
  /** まだ わたして いない ごほうび */
  const owe = { track: false, unlock: false, coins: 0 };
  let bus: Bus | null = null;
  const timers = new Set<number>();
  const later = (ms: number, f: () => void): void => {
    const t = window.setTimeout(() => (timers.delete(t), gone || f()), ms * speed);
    timers.add(t);
  };
  /** 予約した 光と 音を ぜんぶ やめる */
  const quiet = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers.clear();
    bus = (bus?.stop(), null);
  };
  const busy = () => phase === "show" || phase === "input" || phase === "good" || phase === "oops";
  /** いま ならんで いる すず（れんしゅうは さいごに えらんだ レベルの すず） */
  const pads = () => LEVELS[phase === "idle" ? getRec().level : level].pads;
  const tone = (note: number) => void (getSaved().sound && playNote({ n: SCALE[note], kind: "bell", v: 0.5 }));
  const ring = (kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) => void (getSaved().sound && ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap)));
  /** 音を 予約する 通り道（とめると 消える）と、その 時計（秒）・音が 耳に とどくまでの おくれ */
  function voice() {
    quiet();
    bus = getSaved().sound ? makeBus() : null;
    const ctx = bus?.node.context;
    const lat = ctx && "outputLatency" in ctx ? Number((ctx as AudioContext).outputLatency) || 0 : 0;
    return { base: (ctx?.currentTime ?? 0) + T.lead, lat, on: !!ctx };
  }
  const sched = (v: ReturnType<typeof voice>, note: number, t: number) => v.on && playNote({ n: SCALE[note], kind: "bell", v: 0.5 }, v.base + t, bus);
  /** ms 後に すずを 光らせ（しろは 1 拍 ふる）、len ミリ秒で けす */
  const light = (ms: number, note: number, kind: Lit["kind"], len: number, extra: Partial<Ui> = {}) =>
    later(ms, () => {
      const n = ++flash;
      hooks.ui({ lit: { note, kind, n }, beat: ++beat, bn: note, act: "beat", ...extra });
      later(len, () => hooks.off(n));
    });

  /** 音を 1 つ ふやす（同じ 音が 3 つ つづかない ように） */
  function grow() {
    const p = LEVELS[level].pads;
    let n = p[Math.floor(rand() * p.length)];
    const L = seq.length;
    if (L >= 2 && seq[L - 1] === n && seq[L - 2] === n) n = p[(p.indexOf(n) + 1 + Math.floor(rand() * (p.length - 1))) % p.length];
    seq = [...seq, n];
  }
  /** しろの ばん：いまの 音を ぜんぶ ならす（音を 出す 人は、音の じゅんびが できるまで 少し まつ。できなければ 光だけ） */
  function show(tries = 0) {
    quiet();
    phase = "show";
    if (!seen && !hooks.seen() && clock() - shownAt > 1200) return void hold("away");
    if (getSaved().sound && !audioReady() && tries < 10) return later(100, () => show(tries + 1));
    pos = 0;
    const L = seq.length;
    const gap = gapOf(level, L);
    const v = voice();
    seq.forEach((note, k) => {
      const t = T.pre + k * gap;
      sched(v, note, t);
      light((T.lead + t + v.lat) * 1000, note, "show", gap * T.on * 1000, { shown: k + 1 });
    });
    later((T.lead + T.pre + (L - 1 + T.on) * gap + v.lat) * 1000 + 120, () => {
      phase = "input";
      hooks.ui({ phase, pos, act: "watch", say: "あなたの ばん！" });
      hooks.say(`あなたの ばん。${nb(L, "こ")}、おなじ じゅんに：${names(seq)}。`);
    });
    hooks.ui({ phase, seq, shown: 0, pos, lit: null, miss: null, act: "rest", burst: 0, say: getSaved().sound ? "しろの ばん。よく きいてね♪" : "しろの ばん。よく 見てね" });
    hooks.say(`しろの ばん。${nb(L, "こ")}。`);
  }
  function press(note: number) {
    if (gone || !pads().includes(note)) return;
    if (phase === "idle") {
      tone(note);
      const n = ++flash;
      hooks.ui({ lit: { note, kind: "tap", n }, beat: ++beat, bn: note, act: "beat", say: getSaved().sound ? `${CALL[note]}！` : `${COLOR[note]}の すず！` });
      later(280, () => hooks.off(n));
      return hooks.say(`${SAY[note]}（${COLOR[note]}）`);
    }
    if (phase !== "input") return;
    tone(note);
    const n = ++flash;
    if (seq[pos] !== note) return miss(note, n);
    pos++;
    later(280, () => hooks.off(n));
    if (pos < seq.length) return hooks.ui({ pos, lit: { note, kind: "tap", n }, say: `あと ${nb(seq.length - pos, "こ")}` });
    good(note, n);
  }
  /** 1 回 まねできた：5 の 倍数で ファンファーレと 紙ふぶき。おねがい（5 こ）・ひみつ（12 こ）は 0.8 秒後 */
  function good(note: number, n: number) {
    phase = "good";
    got = seq.length;
    const five = got % 5 === 0;
    ring("box", 0.34, five ? [12, 16, 19, 24] : [SCALE[note] + 12, SCALE[note] + 19], five ? 0.09 : 0.07, 0.16);
    if (five) ring("bell", 0.2, [24, 28, 31], 0.08, 0.6);
    if (got === GOAL.track && !trackedOnce) owe.track = true;
    if (got === GOAL.unlock) owe.unlock = true;
    if (owe.track || owe.unlock) payLater();
    // ベストを こえた ところ（はじめて こえた 1 回だけ）
    const rb = getRec().best[level];
    const top = rb !== null && rb > 0 && got === rb + 1;
    hooks.ui({ phase, pos, got, lit: { note, kind: "tap", n }, act: "yay", burst: five ? ++burst : 0, say: top ? `きろく こうしん！ ${nb(got, "こ")}` : five ? `${nb(got, "こ")}！ すごい！` : `できた！ ${nb(got, "こ")}` });
    hooks.say(`できた！ ${nb(got, "こ")} まねできました。${top ? "きろく こうしん！" : five ? "すごい！" : ""}`);
    later(five ? 1600 : 1000, () => (got >= MAX ? finish() : (grow(), show())));
  }
  /** まちがえた：「あれ？」→ しろが ほんとうの すずを もういちど → おしまい */
  function miss(note: number, n: number) {
    phase = "oops";
    const want = seq[pos];
    ring("pop", 0.32, [9, 4], 0.16, 0.25);
    hooks.ui({ phase, miss: { note, n }, lit: null, act: "huh", say: "あれ？" });
    hooks.say(`あれ？ ほんとうは ${SAY[want]}（${COLOR[want]}）でした。`);
    const v = voice();
    sched(v, want, 0.7);
    const at = (T.lead + 0.7 + v.lat) * 1000;
    light(at, want, "hint", 1100, { say: `ほんとうは「${CALL[want]}」だよ` });
    later(at + 1500, finish);
  }
  /** 記録を のこす（おしまい・やめた・はなれた とき）。コインは 4 の 倍数の はじめて（レベル ごと・1 日 COIN.max まいまで） */
  function settle(): Result {
    const rec = getRec();
    const prev = rec.best[level];
    const day = todayKey();
    let n = rec.coinDay === day ? rec.coinN : 0;
    let paid = rec.paid[level];
    let coins = 0;
    for (; paid + COIN.step <= got && n < COIN.max; paid += COIN.step, n++) coins++;
    const best = Math.max(prev ?? 0, got);
    saveRec({ ...rec, best: { ...rec.best, [level]: best }, paid: { ...rec.paid, [level]: paid }, plays: rec.plays + (banked < 0 ? 1 : 0), level, ...(coins ? { coinDay: day, coinN: n } : {}) });
    banked = got;
    owe.coins += coins;
    return { level, got, best, better: prev !== null && got > prev, first: prev === null, coins, all: got >= MAX, notes: seq.slice(0, got) };
  }
  /** おしまい：記録は すぐ・ごほうびは けっかが 出て 0.8 秒後（pay） */
  function finish() {
    quiet();
    phase = "result";
    const r = settle();
    const yay = r.better || r.all;
    if (yay) ring("box", 0.4, [0, 4, 7, 12], 0.1, 0.15);
    if (yay) ring("bell", 0.22, [12, 16, 19, 24], 0.08, 0.6);
    hooks.ui({ phase, result: r, lit: null, act: yay || r.got >= GOAL.unlock ? "yay" : "rest", burst: yay ? ++burst : 0, hum: -1, say: cheerOf(r) });
    hooks.say(resultText(r));
    payLater();
  }
  function payLater() {
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, 800);
  }
  function pay() {
    window.clearTimeout(payT);
    const o = { ...owe };
    [owe.track, owe.unlock, owe.coins] = [false, false, 0];
    if (o.track) {
      trackedOnce = true;
      track("manekko");
    }
    if (o.unlock) unlock("manekko");
    if (o.coins) addCoins(o.coins);
  }
  /** はなれる・やめる とき：とちゅうまでの 記録と、まだの ごほうびを わたす */
  const leave = () => {
    if ((busy() || phase === "held") && got > Math.max(banked, 0)) settle();
    pay();
  };
  function start(lv: Level) {
    if (gone) return;
    if (busy() || phase === "held") leave();
    quiet();
    pay();
    [level, seq, pos, got, banked, shownAt] = [lv, [], 0, 0, -1, clock()];
    grow();
    phase = "show";
    const rec = getRec();
    if (rec.level !== lv) saveRec({ ...rec, level: lv });
    hooks.ui({ phase, level, seq, shown: 0, pos, got, lit: null, miss: null, act: "rest", burst: 0, result: null, hum: -1, say: "いくよ！ よく 見てね", games: ++games });
    hooks.say(`${LEVELS[lv].name}（${LEVELS[lv].sub}）。しろが ならす すずを、おなじ じゅんに まねしてね。`);
    later(900, () => show());
  }
  /** とめる（あそんで いる ときだけ。まちがえた あとなら、そのまま おしまい） */
  function hold(w: Why) {
    if (!busy()) return false;
    if (phase === "oops") return finish(), true;
    quiet();
    after = phase === "good" ? "next" : "replay";
    phase = "held";
    hooks.ui({ phase, lit: null, miss: null, act: "rest", shown: 0, pos: 0, say: "とめたよ" });
    hooks.say(`${HOLD[w]}［つづける］で、しろが もういちど はじめから ならします。`);
    return true;
  }
  function resume() {
    if (phase !== "held") return;
    shownAt = clock();
    if (after === "next" && got >= MAX) return finish();
    if (after === "next") grow();
    phase = "show";
    hooks.ui({ phase, seq, shown: 0, pos: 0, act: "rest", say: "もういちど いくよ！" });
    later(700, () => show());
  }
  /** けっかの 札：まねできた メロディを きく */
  function hum() {
    const notes = seq.slice(0, got);
    if (phase !== "result" || !notes.length) return;
    const v = voice();
    const gap = 0.34;
    notes.forEach((note, k) => {
      sched(v, note, k * gap);
      later((T.lead + k * gap + v.lat) * 1000, () => hooks.ui({ hum: k, beat: ++beat, bn: note, act: "beat" }));
    });
    later((T.lead + notes.length * gap + v.lat) * 1000 + 300, () => hooks.ui({ hum: -1, act: "rest" }));
    hooks.say(`まねできた ${nb(notes.length, "こ")}の メロディ：${names(notes)}。`);
  }
  const onVis = () => void (document.hidden && hold("hidden"));
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);

  return {
    start,
    press,
    /** キー（左上から k 番めの すず） */
    key: (k: number) => {
      const p = pads();
      if (k < p.length) press(p[k]);
    },
    hum,
    resume,
    playing: busy,
    hold,
    quit() {
      if (!busy() && phase !== "held") return;
      quiet();
      leave();
      phase = "idle";
      [seq, pos, got] = [[], 0, 0];
      hooks.ui({ phase, seq, shown: 0, pos, got, lit: null, miss: null, act: "rest", burst: 0, result: null, say: "" });
      hooks.say("やめました。すずを おすと、音が 出ます。");
    },
    /** けっかの 札を とじて、れんしゅうに もどる */
    close() {
      if (phase !== "result") return;
      quiet();
      pay();
      phase = "idle";
      [seq, pos, got] = [[], 0, 0];
      hooks.ui({ phase, seq, shown: 0, pos, got, lit: null, miss: null, act: "rest", burst: 0, result: null, hum: -1, say: "" });
      hooks.say("れんしゅうに もどりました。すずを おすと、音が 出ます。");
    },
    visible(v: boolean) {
      seen = v;
      if (!v && busy() && clock() - shownAt > 1200 && !hooks.seen()) hold("away");
    },
    destroy() {
      leave();
      gone = true;
      quiet();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
    },
    /** 確かめる用（手元の 画面だけ） */
    dev: DEV
      ? {
          peek: () => ({ phase, level, seq: [...seq], pos, got, banked, after, owe: { ...owe }, trackedOnce, seen, timers: timers.size, bus: !!bus, rec: getRec(), ready: audioReady() }),
          start: (lv: Level) => (start(lv), [...seq]),
          press,
          /** いまの ばんの のこりを ぜんぶ せいかい・まちがえる */
          right: () => phase === "input" && (seq.slice(pos).forEach(press), true),
          wrong: () => phase === "input" && (press(LEVELS[level].pads.find((x) => x !== seq[pos]) ?? 0), true),
          /** n こめの ばんへ とぶ（n - 1 こ まで できた ことに して、しろが n こ ならす） */
          jump(n: number) {
            if (!busy() && phase !== "held") start(level);
            while (seq.length < n) grow();
            seq = seq.slice(0, Math.max(1, Math.min(MAX, n)));
            got = seq.length - 1;
            shownAt = clock();
            show();
            return [...seq];
          },
          speed: (f: number) => (speed = f),
        }
      : null,
  };
}

/* ───── 画面 ───── */

export function SecretManekko() {
  const rec = useRec();
  const { sound } = useSaved();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  /** 音を 出さずに あそぶ（光だけ）を えらんだ */
  const [lite, setLite] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** つぎに フォーカスを 置く ボタン（おした ボタンが 消える とき） */
  const want = useRef<"" | "pad" | "again" | "resume" | "level">("");
  const padsRef = useRef<HTMLDivElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const levelRef = useRef<HTMLButtonElement>(null);
  const muteRef = useRef<HTMLButtonElement>(null);
  const lastMouse = useRef(-1e9);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const g = createGame({
      ui: (p) => {
        // けっか・とめた：おした ボタンが 消えるので、フォーカスは［もういちど］・［つづける］へ
        if (p.phase === "result" || p.phase === "held") {
          const a = document.activeElement;
          if (!a || a === document.body || box.contains(a)) want.current = p.phase === "result" ? "again" : "resume";
        }
        setUi((u) => ({ ...u, ...p }));
      },
      off: (n) => setUi((u) => (u.lit?.n === n ? { ...u, lit: null } : u)),
      say: (t) => setSaid((s) => (s === t ? `${t}\u00a0` : t)),
      seen: () => {
        const r = box.getBoundingClientRect();
        return Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0) >= r.height * 0.2;
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold("show")));
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => g.visible(es[es.length - 1].intersectionRatio >= 0.2), { threshold: [0, 0.2, 0.5] });
    io?.observe(box);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuManekko = g.dev;
    return () => {
      off();
      io?.disconnect();
      if (DEV) delete wnd.__muchuManekko;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // はじめた：箱の 下が 下の タブに かくれて いたら、上の 帯に かからない 所まで 下へ
  useEffect(() => {
    const r = boxRef.current?.getBoundingClientRect();
    const down = r ? Math.min(r.bottom - window.innerHeight + (window.innerWidth < 1024 ? 57 : 0) + 8, r.top - 60) : 0;
    if (ui.games && down > 0) window.scrollBy({ top: down, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ui.games]);
  useEffect(() => {
    const w = want.current;
    if (!w) return;
    want.current = "";
    const el = w === "pad" ? padsRef.current?.querySelector("button") : w === "again" ? againRef.current : w === "resume" ? resumeRef.current : (levelRef.current ?? muteRef.current);
    el?.focus({ preventScroll: true });
  }, [ui.phase, ui.games, sound, lite]);

  const begin = (lv: Level) => {
    primeAudio();
    want.current = "pad";
    gameRef.current?.start(lv);
  };
  // すず：マウスは おした とき・指と キーは click（なぞって ページを 動かした ときは 鳴らない）
  const padDown = (e: ReactPointerEvent<HTMLButtonElement>, note: number) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    lastMouse.current = clock();
    primeAudio();
    gameRef.current?.press(note);
  };
  const padClick = (e: ReactMouseEvent<HTMLButtonElement>, note: number) => {
    if (e.detail > 0 && clock() - lastMouse.current < 1000) return;
    primeAudio();
    gameRef.current?.press(note);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const i = /^[1-8]$/.test(k) ? Number(k) - 1 : k.length === 1 ? LETTERS.indexOf(k) : -1;
    if (i < 0 && !(k === "Escape" && g.playing())) return;
    e.preventDefault();
    if (e.repeat) return;
    primeAudio();
    if (i >= 0) g.key(i);
    else g.hold("stop");
  };

  const { phase } = ui;
  const playing = phase !== "idle" && phase !== "result";
  const r = ui.result;
  const lv = phase === "idle" ? rec.level : ui.level;
  const pads = LEVELS[lv].pads;
  const cover = phase === "held" || !!r;
  const ask = !sound && !lite;
  const top = Math.max(0, ...LEVEL_IDS.map((l) => rec.best[l] ?? 0));
  const say = ui.say || (sound ? "すきな すずを ならしてみて！" : lite ? "光る すずを よく 見てね" : "音を 出して あそぼう！");
  const dot = (k: number) =>
    phase === "show" ? (k < ui.shown ? "is-on" : undefined)
    : phase === "input" ? (k < ui.pos ? "is-got" : k === ui.pos ? "is-next" : undefined)
    : phase === "good" ? "is-got"
    : phase === "oops" ? (k < ui.pos ? "is-got" : k === ui.pos ? "is-miss" : undefined)
    : undefined;

  return (
    <section className="hm-sec hs-mn" aria-labelledby="hs-mn-h">
      <div className="hm-wrap">
        <h2 id="hs-mn-h" className="hm-h2 px-title">
          まねっこ<wbr />ドレミ
        </h2>
        <p className="hm-lead">
          <span className="keep">{"しろが ならした 音を、"}</span>
          <span className="keep">{"おなじ じゅんに まねしてね。"}</span>
        </p>

        <div className="hs-mn-game">
          <div ref={boxRef} className="hs-mn-box" data-phase={phase} onKeyDown={onKey}>
            <div className="hs-mn-hud">
              <p className="hs-mn-mode">{playing || r ? LEVELS[ui.level].name : "れんしゅう"}</p>
              {playing || r ? (
                <p className="hs-mn-stat">
                  <span>{r ? "おしまい" : <>{"ながさ "}<b>{ui.seq.length}</b></>}</span>
                  <span>{"ベスト "}<b>{Math.max(rec.best[ui.level] ?? 0, ui.got)}</b></span>
                </p>
              ) : (
                <p className="hs-mn-tip">{sound ? "すずを おすと 鳴るよ" : lite ? "音なし（光だけ）" : "いまは 音なし"}</p>
              )}
            </div>

            <div className="hs-mn-stage" data-act={ui.act} data-swing={ui.beat % 2 ? "a" : "b"}>
              <div className="hs-mn-top">
                <span className="hs-mn-me" aria-hidden="true">
                  <DressedShiro size={60} />
                  <i key={ui.beat} className="hs-mn-baton" />
                  {ui.act === "beat" && <i key={`n${ui.beat}`} className="hs-mn-note" style={PAD_STYLE[ui.bn]}>♪</i>}
                  {ui.act === "huh" && <i className="hs-mn-huh">？</i>}
                </span>
                <p className="hs-mn-say">{say}</p>
              </div>

              {/* まねっこの 点（けっかの ときは 札に まとめる） */}
              {!r && (
                <div className="hs-mn-row">
                  {playing ? (
                    <ol className="hs-mn-dots" aria-hidden="true">
                      {ui.seq.map((n, k) => {
                        const c = dot(k);
                        return <li key={k} className={c} style={c === "is-got" || c === "is-miss" ? ({ ...PAD_STYLE[n], "--k": k } as CSSProperties) : undefined} />;
                      })}
                    </ol>
                  ) : (
                    <p className="hs-mn-hint">
                      {ask ? (
                        <>
                          <span className="keep">↓ 下の スイッチで 音を 出してね。</span>
                          <span className="keep">スマホの 消音（マナーモード）は 切ってね</span>
                        </>
                      ) : (
                        <>
                          <span className="keep">すずで れんしゅう。</span>
                          <span className="keep">下の レベルを えらぶと スタート！</span>
                        </>
                      )}
                    </p>
                  )}
                </div>
              )}

              <div className="hs-mn-field" data-cover={cover || undefined}>
                <svg className="hs-mn-defs" width="0" height="0" aria-hidden="true">
                  <defs>
                    <g id="hs-mn-bell">
                      <path fill="currentColor" d={BELL_D.c} />
                      <path fill="#ffffff" fillOpacity={0.8} d={BELL_D.w} />
                      <path fill="#1f2547" d={BELL_D.k} />
                    </g>
                  </defs>
                </svg>
                <div ref={padsRef} className="hs-mn-pads" data-n={pads.length} role="group" aria-label={`${nb(pads.length, "つ")}の すず（${pads.map((n) => SAY[n]).join("・")}）`} inert={cover}>
                  {pads.map((note, k) => {
                    const lit = ui.lit?.note === note ? ui.lit : null;
                    const oops = ui.miss?.note === note ? ui.miss.n : 0;
                    return (
                      <button
                        key={note} type="button" className="hs-mn-pad" style={PAD_STYLE[note]} data-lit={lit?.kind} data-key={k + 1} data-hi={note === 7 || undefined}
                        aria-label={`${SAY[note]}（${COLOR[note]}）`} aria-disabled={(playing && phase !== "input") || undefined} aria-keyshortcuts={`${k + 1} ${LETTERS[k].toUpperCase()}`}
                        onPointerDown={(e) => padDown(e, note)} onClick={(e) => padClick(e, note)}
                      >
                        <svg className="hs-mn-bell" viewBox="0 0 11 10" shapeRendering="crispEdges" aria-hidden="true">
                          <use href="#hs-mn-bell" />
                        </svg>
                        <b key={oops} className={oops ? "is-miss" : undefined}>{NOTE[note]}</b>
                        {lit && <i key={lit.n} className="hs-mn-glow" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>

                {phase === "held" && (
                  <div className="hs-mn-over">
                    <div className="hs-mn-card">
                      <p className="hs-mn-card-t">とめたよ</p>
                      <button ref={resumeRef} type="button" className="hs-mn-big" onClick={() => (primeAudio(), (want.current = "pad"), gameRef.current?.resume())}>
                        つづける
                      </button>
                      <p className="hs-mn-card-s">
                        <span className="keep">しろが はじめから</span>
                        <span className="keep">もういちど ならすよ</span>
                      </p>
                    </div>
                  </div>
                )}
                {r && (
                  <div className="hs-mn-over">
                    <div className="hs-mn-card" role="group" aria-label="けっか">
                      <p className="hs-mn-res-t">
                        {r.all ? "ぜんぶ " : "まねできた "}
                        <b>{r.got}</b>
                        {"\u00a0こ"}
                      </p>
                      <p className="hs-mn-tags">
                        {r.all ? <em>かんぺき！</em> : r.better ? <em>ベスト こうしん！</em> : r.first ? <em>はじめての きろく</em> : <span className="keep">{`ベスト\u00a0${nb(r.best, "こ")}`}</span>}
                        {r.coins > 0 && <span className="hs-mn-coin">{`コイン +${r.coins}`}</span>}
                      </p>
                      {r.notes.length > 0 && (
                        <div className="hs-mn-mel">
                          <span className="hs-mn-mel-d" role="img" aria-label={`まねできた 音：${names(r.notes)}`}>
                            {r.notes.map((n, k) => <i key={k} className={ui.hum === k ? "is-hum" : undefined} style={PAD_STYLE[n]} />)}
                          </span>
                          {sound && (
                            <button type="button" className="hs-mn-hum" onClick={() => (primeAudio(), gameRef.current?.hum())}>
                              ♪ きく
                            </button>
                          )}
                        </div>
                      )}
                      <div className="hs-mn-res-b">
                        <button ref={againRef} type="button" className="hs-mn-big" onClick={() => begin(r.level)}>
                          もういちど
                        </button>
                        <button type="button" className="hs-mn-close" onClick={() => ((want.current = "level"), gameRef.current?.close())}>
                          とじる
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              {ui.burst > 0 && (
                <span key={ui.burst} className="hs-mn-fubuki" aria-hidden="true">
                  {FUBUKI.map((s, k) => <i key={k} style={s} />)}
                </span>
              )}
            </div>

            <div className="hs-mn-foot">
              {playing ? (
                <button type="button" className="hs-mn-quit" onClick={() => ((want.current = "level"), gameRef.current?.quit())}>
                  やめる
                </button>
              ) : ask ? (
                <div className="hs-mn-mute">
                  <button ref={muteRef} type="button" className="hs-mn-on" onClick={() => ((want.current = "level"), setSound(true))}>
                    <span className="hs-mn-tog" aria-hidden="true" />
                    {"音を出して あそぶ"}
                  </button>
                  <button type="button" className="hs-mn-lite" onClick={() => ((want.current = "level"), setLite(true))}>
                    音なしで あそぶ（光だけ）
                  </button>
                </div>
              ) : (
                <div className="hs-mn-levels" role="group" aria-label="まねっこを はじめる">
                  {LEVEL_IDS.map((id) => (
                    <button key={id} ref={id === lv ? levelRef : undefined} type="button" className="hs-mn-lv" data-lv={id} onClick={() => begin(id)}>
                      <b>{LEVELS[id].name}</b>
                      <small>{LEVELS[id].sub}</small>
                      <small className="hs-mn-lv-best">{rec.best[id] === null ? "未プレイ" : `ベスト ${rec.best[id]}`}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="hs-mn-side">
            <p className="hs-mn-rec">
              {(rec.plays ? [`あそんだ ${nb(rec.plays, "回")}`, `いちばん ながく ${nb(top, "こ")}`] : ["きろく：未プレイ"]).map((t) => (
                <span key={t} className="keep">{t}</span>
              ))}
            </p>
            <SoundSwitch />
            {sound && (
              <p className="hs-mn-hear">
                <span className="keep">音が 聞こえない ときは、</span>
                <span className="keep">スマホの 消音（マナーモード）を 切ってね。</span>
              </p>
            )}
            <p className="hs-mn-kb">
              {["キーボードでも あそべます", "（すずの 数字 1〜8 か A S D F G H J K、", "Esc で とめる）"].map((t) => (
                <span key={t} className="keep">{t}</span>
              ))}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{said}</p>
      </div>
    </section>
  );
}
