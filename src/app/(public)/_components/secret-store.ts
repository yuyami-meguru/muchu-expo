"use client";

/*
 * ひみつのホームの「その端末だけの記録」と、部品どうしの合図。
 * - 記録（音を出すか・見た演出・見つけたひみつ・落としたしずくの数…）は、ブラウザの localStorage にだけ残す
 *   （サーバーには送らない。読めない・書けないブラウザでも、遊べる。記録が残らないだけ）
 * - 合図：［もう一度見る］→ 舞台（secret-opening.tsx）、ひみつを見つけた → 知らせ（secret-toast.tsx）
 */
import { useSyncExternalStore } from "react";
import { PUBLIC_PATTERNS, type PatternId } from "./opening/meta";
import { SECRETS, titleOf, UNLOCK_AT, type SecretId } from "./secret-found";
import { playNote, unlockAudio } from "./secret-sound";

const KEY = "muchu-secret";

export type Saved = {
  v: 1;
  /** 音を出す */
  sound: boolean;
  /** 開くたびに演出を見る（サーバーにはクッキー hs-every で伝える） */
  every: boolean;
  /** 演出のはやさ（0.6 ゆっくり・1 ふつう・1.6 はやい） */
  speed: number;
  /** 演出ごとの見た回数 */
  seen: Partial<Record<PatternId, number>>;
  /** 見つけたひみつ（見つけた時刻） */
  found: Partial<Record<SecretId, number>>;
  /** 白紙のキャンバスに落としたしずくの数 */
  drops: number;
  /** みくじで出た色（0〜7） */
  mikuji: number[];
  /** 押した小物 */
  toys: string[];
  /** 鳴らしたバンダナ（0〜7） */
  notes: number[];
  /** まねっこメロディの、いちばん長く続いた数（v0.33.0） */
  copyBest: number;
  /** このページに来た日（その端末の日づけ YYYY-MM-DD。新しい 60 日ぶん。v0.34.0 の毎日のスタンプ） */
  days: string[];
};

const EMPTY: Saved = { v: 1, sound: false, every: false, speed: 1, seen: {}, found: {}, drops: 0, mikuji: [], toys: [], notes: [], copyBest: 0, days: [] };

let state: Saved = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

function load(): Saved {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Saved>;
    if (!v || typeof v !== "object") return EMPTY;
    return {
      ...EMPTY,
      sound: v.sound === true,
      every: v.every === true,
      speed: v.speed === 0.6 || v.speed === 1.6 ? v.speed : 1,
      seen: v.seen && typeof v.seen === "object" ? v.seen : {},
      found: v.found && typeof v.found === "object" ? v.found : {},
      drops: Number.isFinite(v.drops) ? Number(v.drops) : 0,
      mikuji: Array.isArray(v.mikuji) ? v.mikuji.filter((x) => Number.isInteger(x)) : [],
      toys: Array.isArray(v.toys) ? v.toys.filter((x) => typeof x === "string") : [],
      notes: Array.isArray(v.notes) ? v.notes.filter((x) => Number.isInteger(x)) : [],
      copyBest: Number.isInteger(v.copyBest) ? Number(v.copyBest) : 0,
      days: Array.isArray(v.days) ? v.days.filter((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(-60) : [],
    };
  } catch {
    return EMPTY;
  }
}

function current(): Saved {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    state = load();
  }
  return state;
}

/** いまの記録（画面の部品の中では useSaved を使う） */
export const getSaved = current;

/** 記録を変える（fn は新しい記録を返す） */
export function update(fn: (s: Saved) => Saved) {
  state = fn(current());
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは使える */
  }
  for (const f of subs) f();
}

function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      state = load();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

/** 記録を読む（サーバーで描くときと、画面が動き出す前は、空の記録） */
export function useSaved(): Saved {
  return useSyncExternalStore(subscribe, current, () => EMPTY);
}

/* ───── 合図 ───── */

/** one：1 つ見る・seq：つづけて見る・jam：いっしょに奏でる（押すと光と音。押しても終わらない） */
export type PlayMode = "one" | "seq" | "jam";
export type StageEvent =
  | { type: "play"; ids: PatternId[]; mode: PlayMode; msg?: number }
  | { type: "toast"; title: string; sub?: string; color?: string }
  | { type: "found"; id: SecretId };

const listeners = new Set<(e: StageEvent) => void>();
export function on(f: (e: StageEvent) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
export function emit(e: StageEvent) {
  for (const f of listeners) f(e);
}

/** 音を出す設定にしているなら、押したこのときに音の用意をする（押した中で呼ぶこと） */
export function primeAudio() {
  if (current().sound) unlockAudio();
}

/** 演出を流す（押したボタンから呼ぶ） */
export function requestPlay(ids: PatternId[], mode: PlayMode = "one", msg?: number) {
  primeAudio();
  emit({ type: "play", ids, mode, msg });
}

/** その端末の今日の日づけ（YYYY-MM-DD） */
export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 来た日を記録する（1 日 1 回。ちがう日に 3 回来たら、ひみつ「また来たよ」）。v0.34.0 */
export function recordVisit() {
  const day = todayKey();
  const s = current();
  if (!s.days.includes(day)) update((x) => ({ ...x, days: [...x.days, day].slice(-60) }));
  if (current().days.length >= 3) unlock("days3");
}

/** 音を出す・出さないを切りかえる（押した中で呼ぶ） */
export function setSound(on: boolean) {
  if (on && unlockAudio()) playNote({ n: 12, kind: "bell", v: 0.4 });
  update((s) => ({ ...s, sound: on }));
  if (on) emit({ type: "toast", title: "音を出します", sub: "スマホが消音（マナーモード）のときは、鳴らないことがあります" });
}

/** ［開くたびに演出を見る］を切りかえる（サーバーは、クッキー hs-every を見て演出を出す） */
export function setEvery(on: boolean, cookieName: string) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = on ? `${cookieName}=1; path=/; max-age=31536000; SameSite=Lax${secure}` : `${cookieName}=; path=/; max-age=0; SameSite=Lax${secure}`;
  update((s) => ({ ...s, every: on }));
}

/** ［開くたびに］にしている人のクッキーを書き直す（Safari は、ページが書いたクッキーを 7 日で消すため。開くたびに呼ぶ） */
export function syncEveryCookie(cookieName: string) {
  if (!current().every) return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${cookieName}=1; path=/; max-age=31536000; SameSite=Lax${secure}`;
}

/** ひみつを見つけた（はじめてのときだけ知らせる） */
export function unlock(id: SecretId) {
  const s = current();
  if (s.found[id]) return;
  const found = { ...s.found, [id]: Date.now() };
  update((x) => ({ ...x, found }));
  const def = SECRETS.find((x) => x.id === id);
  // 数えるのは、いまのノートにあるひみつだけ（前の版の知らない印は数えない。foundCount と同じ）
  const n = SECRETS.filter((x) => found[x.id]).length;
  emit({ type: "found", id });
  emit({ type: "toast", title: `ひみつを見つけた！「${def?.name ?? id}」`, sub: n >= UNLOCK_AT && n - 1 < UNLOCK_AT ? "9 つ目の演出が開きました（白紙の演出の、いちばん下）" : `${n} / ${SECRETS.length}` });
  // 称号が上がったとき（v0.36.0）
  const before = titleOf(n - 1, SECRETS.length).name;
  const after = titleOf(n, SECRETS.length).name;
  if (after !== before) emit({ type: "toast", title: `称号が「${after}」になりました！`, sub: "ひみつのノートで見られます" });
  // 全部見つけたとき
  if (SECRETS.every((x) => found[x.id])) emit({ type: "toast", title: "ひみつのノート、コンプリート！", sub: `${SECRETS.length} こ、ぜんぶ見つけました。ありがとう！` });
}

/** いくつ見つけたか */
export const foundCount = (s: Saved) => SECRETS.filter((x) => s.found[x.id]).length;
export const ninthOpen = (s: Saved) => foundCount(s) >= UNLOCK_AT;

/** 演出を見た（始まったとき） */
export function markSeen(id: PatternId) {
  update((s) => ({ ...s, seen: { ...s.seen, [id]: (s.seen[id] ?? 0) + 1 } }));
  unlock("first");
  const s = current();
  if (PUBLIC_PATTERNS.every((p) => (s.seen[p.id] ?? 0) > 0)) unlock("all8");
}
