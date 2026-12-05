"use client";

/*
 * しろと しりとり（ひみつのホーム）。v0.47.0（2026-12-05 ユーザー「17 周目も足す」）
 * 絵の 札で、しろと しりとり。字は 打たない：あなたの 番は 4 まいの 札から 1 まい えらぶ（つながる 札は 1〜2 まい。
 * ほかは はじめの 字が ちがう 札か、「ん」で おわる わな）。しろも 札で こたえる（すこし かんがえてから）。ことば・決まり・札の くばり方は secret-shiritori-data.ts
 * - はじめは「しりとり」の「り」から。つづいた かず＝あなたと しろの ことばを あわせた 数（「しりとり」は 数えない）
 * - はじめの 字が ちがう 札：× が ついて、しろが 字を おしえる（まけには ならない）。「ん」で おわる 札：まけ（おしまい）
 * - しろが 言える ことばが ない・20 こ から あとで つかれた とき：しろが「こまった…」で、あなたの かち
 * - 小さい 字・「ー」・てんてん・まるの 決まりは、つぎの 字の 下に やさしく 書く（つかった ときも ひとこと）
 * - ごほうび（1 回の あそびで 1 度ずつ。その 札が 出て 0.8 秒あと。それより 早く［はじめから］・ページを はなれたら そのとき）：
 *   5 こで きょうの おねがい track("shiritori")・10 こで コイン addCoins(2)（1 日 3 回まで。記録の coinDay・coinN）・20 こで ひみつ unlock("shiritori")
 * - 記録は その端末だけ（localStorage の muchu-shiritori。{ v: 1, best, plays, coinDay, coinN }。plays は 1 まい目を 出した 回数）。残せない ブラウザでも あそべる
 * - 音（［音を出す］の人だけ）：札を 出すと、はじめの 字の 行の 色の 音（あ ド 赤・か レ オレンジ・さ ミ 黄・た ファ 緑・な ソ 水色・
 *   は ラ 青・ま シ 紫・や 高いド ピンク・ら 高いレ オレンジ・わ 高いミ 黄）。札の はじめの 字も その色
 * - 時計は しろの 番だけ（rAF は 使わない）。ほかの タブ・白紙の 演出・章が 見えない あいだは 止める
 * - 確かめる用（手元の画面だけ）：window.__muchuShiritori（peek・go(かず)・pick(よみ)・fast(倍)・tired・reset）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { Pixels } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { deal, endsN, fits, headOf, needOf, rowOf, shiroPick, START, WORDS, type Cat, type Need, type Word } from "./secret-shiritori-data";
import { DressedShiro } from "./secret-shiro";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-shiritori.css";

const DEV = process.env.NODE_ENV !== "production";
const rand = () => Math.random();
const now = () => performance.now();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
/** めあて：5 こ おねがい・10 こ コイン・20 こ ひみつ */
const GOALS = [5, 10, 20] as const;
const COIN = 2;
const COIN_MAX = 3;

/* ───── 音と 色（はじめの 字の 行：あ か さ た な は ま や ら わ） ───── */

const NOTE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
const TINT = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4", "#f39a2b", "#f7d03a"];
/** 白い 字に する 行（赤・青・紫） */
const LIGHT_TEXT = new Set([0, 5, 6]);
const tintOf = (ch: string) => {
  const r = rowOf(ch);
  return { "--c": TINT[r] ?? "#c9d3e6", "--f": LIGHT_TEXT.has(r) ? "#ffffff" : "#1f2547" } as CSSProperties;
};
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
const soundWord = (k: string, shiro: boolean) => ring("box", shiro ? 0.3 : 0.42, [NOTE[rowOf(headOf(k))] ?? 0]);

/* ───── 絵 ───── */

const PICS = new Map<string, readonly string[]>();
const rowsOf = (w: Word) => {
  let x = PICS.get(w.k);
  if (!x) PICS.set(w.k, (x = w.p.split("/")));
  return x;
};
/** はじめの 画面の 決まり（小さい 字・のばす 音・てんてん） */
const RULES = [
  ["でんしゃ", "や", "小さい 字は 大きく"],
  ["ぎたー", "あ", "「ー」は のばした 音"],
  ["かば", "は・ば", "てんてんは どちらでも"],
] as const;
/** はじめの 画面の れい（りんご → ごりら → らっぱ） */
const SAMPLE = ["りんご", "ごりら", "らっぱ"].map((k) => WORDS.find((w) => w.k === k)).filter((w): w is Word => !!w);

/* ───── 記録（localStorage の muchu-shiritori） ───── */

const KEY = "muchu-shiritori";
type Rec = { v: 1; best: number; plays: number; coinDay: string; coinN: number };
const NO_REC: Rec = { v: 1, best: 0, plays: 0, coinDay: "", coinN: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, max: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, max) : 0);
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return { v: 1, best: num(o.best, 999), plays: num(o.plays, 999_999), coinDay: day, coinN: day ? num(o.coinN, COIN_MAX) : 0 };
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
    /* 残せない ブラウザでも、この画面の あいだは 記録が 見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  recSubs.add(f);
  // ほかの タブで 変わったとき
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
/** 記録を 読む（サーバーで 描くときと、画面が 動き出す 前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── しろの ことば ───── */

const CAT_SAY: Record<Cat, readonly string[]> = {
  animal: ["どうぶつ だね！", "かわいい！"],
  food: ["おいしそう！", "おなか すいてきた。"],
  thing: ["なるほど〜！", "いいね！"],
  nature: ["きれいだね。", "いいね！"],
  ride: ["のってみたい！", "かっこいい！"],
  start: [""],
};
const THINK = ["うーん…", "えーっと…", "どれに しようかな…"];
const GOAL_SAY: Record<number, string> = { 5: "5\u00a0こ つづいた！", 10: "10\u00a0こ！ すごい！", 20: "20\u00a0こ！ しりとり名人だ！" };
/** 小さい 字・のばす 音の 決まり（つぎの 字の 下に 出す） */
function ruleOf(prev: string) {
  const d = needOf(prev);
  if (d.how === "small") return `「${d.from}」の 小さい「${[...d.from][1]}」は、大きい「${d.t}」に するよ。`;
  if (d.how === "long") return `「${d.from}」の「ー」は のばす 音。「${d.t}」から だよ。`;
  return "";
}
/** てんてん・まるを つけた（とった）ときの ひとこと */
function markOf(prev: string, next: string) {
  const t = needOf(prev).t;
  const h = headOf(next);
  if (t === h) return "";
  const dot = (c: string) => ("ぱぴぷぺぽ".includes(c) ? "まる" : "てんてん");
  const mark = (c: string) => c.normalize("NFD").length > 1;
  const why = mark(t) && mark(h) ? "てんてんも まるも、どちらでも いいよ。" : mark(t) ? `${dot(t)}は とっても いいよ。` : `${dot(h)}を つけても いいよ。`;
  return `「${t}」→「${h}」：${why}`;
}

/* ───── 1 回の あそび ───── */

type Phase = "idle" | "you" | "shiro" | "over";
type Step = { w: Word; by: "you" | "shiro" };
type Face = "base" | "think" | "happy" | "oops";
/** why：n「ん」で まけ・stuck しろの ことばが ない・tired しろが つかれた・none ことばが なくなった（ひきわけ） */
type End = { win: boolean; why: "n" | "stuck" | "tired" | "none"; n: number; best: boolean };
const S0 = {
  phase: "idle" as Phase,
  chain: [] as readonly Step[],
  hand: [] as readonly Word[],
  /** はじめの 字が ちがって × が ついた 札 */
  bad: [] as readonly string[],
  /** 「ん」で おわった 札 */
  lost: null as Word | null,
  say: "しりとり しよう！",
  face: "base" as Face,
  /** 決まりの ひとこと（字の 下） */
  tip: "",
  end: null as End | null,
  /** いま とどいた めあて（5・10・20。とどいた 札の あいだだけ）・この 回で コインを もらう・この 回で ひみつ */
  goal: 0,
  coin: false,
  found: false,
  live: "",
  /** 札を くばった 回数（札の 出る 動き・フォーカスに） */
  deal: 0,
};
type Snap = typeof S0;
/** 時間（ミリ秒）：look しろが ひとこと 言ってから かんがえる まで・think かんがえる（+ jit）・hand しろの 札の あと あなたの 札・stuck「うーん」の あと・pay ごほうび */
const T = { look: 700, think: 550, jit: 500, hand: 600, stuck: 1500, pay: 800 };

function createGame() {
  let s: Snap = S0;
  let used = new Set<string>();
  let prev = START.k;
  /** まだ わたしていない ごほうび */
  let owe = { track: false, coin: false, unlock: false };
  let payT = 0;
  /** はじめたときの さいこう きろく（こえたら「さいこう きろく！」） */
  let best0 = 0;
  /* 確かめる用：時間の 速さ・つぎの しろの 番で こまる */
  let rate = 1;
  let tiredNext = false;
  const subs = new Set<() => void>();
  const set = (p: Partial<Snap>) => {
    // 同じ 文が つづいても、読み上げるように
    s = { ...s, ...p, ...(p.live && p.live === s.live ? { live: `${p.live}\u00a0` } : null) };
    for (const f of subs) f();
  };

  /* 止められる 時計（ほかの タブ・白紙の 演出・章が 見えない あいだは 止める） */
  type Task = { f: () => void; left: number; due: number; h: number };
  const tasks = new Set<Task>();
  const holds = new Set<string>();
  const arm = (t: Task) => {
    t.due = now() + t.left;
    t.h = window.setTimeout(() => {
      tasks.delete(t);
      t.f();
    }, t.left);
  };
  const later = (ms: number, f: () => void) => {
    const t: Task = { f, left: ms * rate, due: 0, h: 0 };
    tasks.add(t);
    if (!holds.size) arm(t);
  };
  const hold = (why: string, on: boolean) => {
    const was = holds.size > 0;
    if (on) holds.add(why);
    else holds.delete(why);
    if (!was && holds.size)
      for (const t of tasks) {
        window.clearTimeout(t.h);
        t.left = Math.max(0, t.due - now());
      }
    else if (was && !holds.size) for (const t of tasks) arm(t);
  };
  const clear = () => {
    for (const t of tasks) window.clearTimeout(t.h);
    tasks.clear();
  };

  /** ごほうびを わたす（コインは 1 日 COIN_MAX 回まで） */
  const pay = () => {
    window.clearTimeout(payT);
    const o = owe;
    owe = { track: false, coin: false, unlock: false };
    if (o.track) track("shiritori");
    if (o.coin) {
      const r = getRec();
      const day = todayKey();
      const got = r.coinDay === day ? r.coinN : 0;
      if (got < COIN_MAX) {
        addCoins(COIN);
        saveRec({ ...r, coinDay: day, coinN: got + 1 });
      }
    }
    if (o.unlock) unlock("shiritori");
  };

  const count = () => s.chain.length;
  /** 札を おく。つづいた かずの めあて（ごほうびは 0.8 秒 あとに）・記録 */
  function place(w: Word, by: Step["by"]) {
    used.add(w.k);
    prev = w.k;
    const chain = [...s.chain, { w, by }];
    const k = chain.length;
    const r = getRec();
    if (k === 1 || k > r.best) saveRec({ ...r, plays: r.plays + (k === 1 ? 1 : 0), best: Math.max(r.best, k) });
    let coin = s.coin;
    if (k === 5) owe.track = true;
    if (k === 10 && (r.coinDay === todayKey() ? r.coinN : 0) < COIN_MAX) owe.coin = coin = true;
    if (k === 20) owe.unlock = true;
    const goal = (GOALS as readonly number[]).includes(k) ? k : 0;
    soundWord(w.k, by === "shiro");
    if (goal) {
      ring("bell", 0.26, [12, 16, 19, 24].slice(0, (GOALS as readonly number[]).indexOf(goal) + 2), 0.1, 0.25);
      window.clearTimeout(payT);
      payT = window.setTimeout(pay, T.pay);
    }
    set({ chain, goal, coin, found: s.found || k === 20 });
    return goal ? `${GOAL_SAY[goal]} ` : "";
  }

  /** あなたの 番（line：しろの ことば・mark：てんてんの ひとこと・said：まえの 読み上げ） */
  function yourTurn(line: string, mark = "", said = "") {
    const hand = deal(prev, used, count(), rand);
    if (!hand.length) return finish({ win: true, why: "none" }, "あれれ、もう つづく ことばが ないみたい。ひきわけ！", "oops");
    const d = needOf(prev);
    const tip = [mark, ruleOf(prev)].filter(Boolean).join(" ");
    set({ phase: "you", hand, bad: [], say: line || `つぎは「${d.t}」！ どの 札に する？`, tip, deal: s.deal + 1, live: `${said}${line}つぎは「${d.t}」から はじまる 札。${hand.map((w) => w.k).join("、")}。` });
  }

  /** しろの 番 */
  function shiroTurn() {
    const before = prev;
    const t = needOf(before).t;
    later(T.look, () => set({ face: "think", say: `${pick(THINK)}「${t}」から…` }));
    later(T.look + T.think + rand() * T.jit + Math.min(600, count() * 25), () => {
      const w = tiredNext ? null : shiroPick(before, used, count(), rand);
      tiredNext = false;
      if (!w) {
        set({ face: "oops", say: "うーん… うーん…" });
        later(T.stuck, () => finish({ win: true, why: count() >= 20 ? "tired" : "stuck" }, `こまった…「${t}」から はじまる ことば、もう おもいつかないよ。まいった！`, "oops"));
        return;
      }
      const goal = place(w, "shiro");
      const mark = markOf(before, w.k);
      set({ face: w.f ? "happy" : "base", say: `${goal}「${w.k}」！ ${w.s ?? pick(CAT_SAY[w.c])}`, tip: mark });
      later(T.hand, () => yourTurn("", mark, `しろ：「${w.k}」。${goal}つづいた かず ${count()}。`));
    });
  }

  function finish(e: Omit<End, "n" | "best">, say: string, face: Face) {
    clear();
    const k = count();
    const best = k > best0;
    set({ phase: "over", hand: [], face, say, tip: "", end: { ...e, n: k, best }, live: `${say} つづいた かず ${k}。${best ? "さいこう きろく！" : ""}` });
    if (e.win) {
      ring("box", 0.36, [0, 4, 7, 12], 0.1);
      ring("bell", 0.24, [12, 16, 19, 24], 0, 0.5);
    } else ring("pluck", 0.4, [-3, -8], 0.18);
  }

  /** あなたが 札を えらぶ */
  function choose(k: string) {
    const w = s.hand.find((x) => x.k === k);
    if (s.phase !== "you" || !w || s.bad.includes(k)) return;
    const d = needOf(prev);
    if (!fits(prev, w.k)) {
      const say = `「${w.k}」は「${headOf(w.k)}」から はじまるよ。「${d.t}」から はじまる 札を さがしてね。`;
      ring("pluck", 0.4, [-10]);
      return set({ bad: [...s.bad, k], face: "base", say, live: say });
    }
    if (endsN(w.k)) {
      used.add(w.k);
      soundWord(w.k, false);
      set({ lost: w });
      return finish({ win: false, why: "n" }, `あっ！「${w.k}」は「ん」で おわっちゃう！ しりとり、おしまい〜。`, "oops");
    }
    const mark = markOf(prev, w.k);
    const goal = place(w, "you");
    set({ phase: "shiro", hand: [], bad: [], face: "happy", say: `${goal}「${w.k}」！ ${w.s ?? pick(CAT_SAY[w.c])}`, tip: mark, live: `あなた：「${w.k}」。${goal}つづいた かず ${count()}。しろの 番。` });
    shiroTurn();
  }

  /** はじめる（もう一回・はじめから も） */
  function start() {
    clear();
    pay();
    used = new Set([START.k]);
    prev = START.k;
    best0 = getRec().best;
    set({ ...S0, deal: s.deal });
    ring("chip", 0.3, [0, 4, 7, 12], 0.07);
    yourTurn("「しりとり」の「り」から！ どの 札に する？");
  }

  return {
    get: () => s,
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    start,
    choose,
    hold,
    pay,
    destroy() {
      clear();
      pay();
    },
    /** 確かめる用（手元の画面だけ。本番には入れない） */
    dev: DEV
      ? {
          peek: () => ({ phase: s.phase, n: count(), chain: s.chain.map((x) => `${x.by === "you" ? "あ" : "し"}:${x.w.k}`), need: needOf(prev).t, hand: s.hand.map((w) => w.k), good: s.hand.filter((w) => fits(prev, w.k) && !endsN(w.k)).map((w) => w.k), trap: s.hand.filter((w) => fits(prev, w.k) && endsN(w.k)).map((w) => w.k), bad: s.bad, end: s.end, rec: getRec(), owe: { ...owe }, holds: [...holds], tasks: tasks.size, say: s.say, tip: s.tip, goal: s.goal }),
          /** つづいた かずを k に（ごほうびは なし）して、あなたの 番に */
          go(k: number) {
            clear();
            used = new Set([START.k]);
            prev = START.k;
            const chain: Step[] = [];
            while (chain.length < k) {
              const me = chain.length % 2 === 0;
              const w = me ? deal(prev, used, chain.length, rand).find((x) => fits(prev, x.k) && !endsN(x.k)) : shiroPick(prev, used, chain.length, rand);
              if (!w) break;
              used.add(w.k);
              prev = w.k;
              chain.push({ w, by: me ? "you" : "shiro" });
            }
            best0 = getRec().best;
            set({ ...S0, chain, deal: s.deal });
            yourTurn("");
            return chain.length;
          },
          /** つながる 札（good）・わな（n）・まちがい（bad）を 1 まい えらぶ。よみ でも */
          pick(k: "good" | "n" | "bad" | string) {
            const w = s.hand.find((x) => (k === "good" ? fits(prev, x.k) && !endsN(x.k) : k === "n" ? fits(prev, x.k) && endsN(x.k) : k === "bad" ? !fits(prev, x.k) && !s.bad.includes(x.k) : x.k === k));
            if (w) choose(w.k);
            return w?.k ?? null;
          },
          /** 時間の 速さ（0.05 で 20 倍。1 で もとどおり） */
          fast: (k = 0.05) => (rate = k),
          tired: () => (tiredNext = true),
          reset() {
            clear();
            owe = { track: false, coin: false, unlock: false };
            saveRec(NO_REC);
            set({ ...S0 });
          },
        }
      : undefined,
  };
}

/* ───── 画面の 部品 ───── */

/** ことば（head：はじめの 字に 行の 色・end：おわりの 字の 数だけ しるし） */
function Kana({ k, head = false, end = 0 }: { k: string; head?: boolean; end?: number }) {
  const s = [...k];
  const a = head ? 1 : 0;
  const b = Math.max(a, s.length - end);
  return (
    <>
      {head && (
        <b className="hs-sr-h1" style={tintOf(s[0])}>
          {s[0]}
        </b>
      )}
      {s.slice(a, b).join("")}
      {b < s.length && <b className="hs-sr-end">{s.slice(b).join("")}</b>}
    </>
  );
}

/** つづいた ことばの 列（いちばん 右が いま。つなぐ 字に しるし） */
function Strip({ chain, lost, listRef }: { chain: readonly Step[]; lost: Word | null; listRef: RefObject<HTMLOListElement | null> }) {
  const end = (k: string, i: number) => (i === chain.length && !lost ? needOf(k).from.length : 0);
  return (
    <ol ref={listRef} className="hs-sr-strip" aria-label={`つづいた ことば（${nb(chain.length, "こ")}）`}>
      {[{ w: START, by: "start" as const }, ...chain].map((x, i) => (
        <li key={x.w.k} className={`hs-sr-step is-${x.by}${end(x.w.k, i) ? " is-last" : ""}`}>
          <Pixels rows={rowsOf(x.w)} size={32} />
          <span className="hs-sr-sw">
            <Kana k={x.w.k} end={end(x.w.k, i)} />
          </span>
          {x.by !== "start" && <span className="sr-only">{x.by === "you" ? "（あなた）" : "（しろ）"}</span>}
        </li>
      ))}
      {lost && (
        <li className="hs-sr-step is-lost">
          <Pixels rows={rowsOf(lost)} size={32} />
          <span className="hs-sr-sw">
            <Kana k={lost.k} end={1} />
          </span>
          <span className="sr-only">（あなた。「ん」で おわった）</span>
        </li>
      )}
    </ol>
  );
}

/** つづいた かずと めあて（5・10・20） */
function Meter({ n, best, goal, coin }: { n: number; best: number; goal: number; coin: boolean }) {
  return (
    <div className="hs-sr-meter">
      <p className="hs-sr-count">
        <span>つづいた かず</span> <b key={n} className={goal ? "is-goal" : undefined}>{n}</b>
      </p>
      <ol className="hs-sr-goals" aria-label={"めあて（5\u00a0こ・10\u00a0こ・20\u00a0こ）"}>
        {GOALS.map((x) => (
          <li key={x} className={n >= x ? "is-on" : undefined}>
            {x}
            {x === 10 && coin && <i className="hs-sr-coin">{`+${COIN}`}</i>}
            <span className="sr-only">{n >= x ? "（とどいた）" : ""}</span>
          </li>
        ))}
      </ol>
      {best > 0 && <p className="hs-sr-best">{`さいこう ${best}`}</p>}
    </div>
  );
}

/** つぎの 字（あなたの 番・しろの 番） */
function NeedBox({ d, you, tip }: { d: Need; you: boolean; tip: string }) {
  return (
    <div className="hs-sr-need">
      <p className="hs-sr-need-m">
        <span>{you ? "つぎは" : "しろは"}</span>
        <b style={tintOf(d.t)}>{d.t}</b>
        <span>から</span>
        {!you && (
          <span className="hs-sr-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </p>
      <p className="hs-sr-tip">
        {d.ok.length > 1 && <span className="keep">{`「${d.ok.slice(1).join("」「")}」でも OK。`}</span>}
        {tip && <span>{tip}</span>}
      </p>
    </div>
  );
}

/** あなたの 札（しろの 番は うらがえし） */
function Hand({ g, onPick }: { g: Snap; onPick: (k: string, byKey: boolean) => void }) {
  if (g.phase !== "you")
    return (
      <ul className="hs-sr-hand is-wait" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <li key={i}>
            <span className="hs-sr-back" />
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="hs-sr-hand" aria-label={"あなたの 札（1\u00a0まい えらぶ）"}>
      {g.hand.map((w, i) => {
        const bad = g.bad.includes(w.k);
        return (
          <li key={`${g.deal}-${w.k}`} style={{ "--i": i } as CSSProperties}>
            <button type="button" className={bad ? "hs-sr-card is-bad" : "hs-sr-card"} data-k={w.k} aria-disabled={bad || undefined} onClick={(e) => onPick(w.k, e.detail === 0)}>
              <Pixels rows={rowsOf(w)} size={64} />
              <span className="hs-sr-word" style={{ "--n": [...w.k].length } as CSSProperties}>
                <Kana k={w.k} head />
              </span>
              {bad && <span className="sr-only">（つながらない）</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** おしまいの 札 */
function Result({ e, coin, found, onAgain }: { e: End; coin: boolean; found: boolean; onAgain: (byKey: boolean) => void }) {
  const title = e.why === "n" ? "「ん」が ついた！" : e.why === "none" ? "ひきわけ！" : "あなたの かち！";
  const why = e.why === "n" ? "「ん」で おわると、まけ。" : e.why === "none" ? "つづく ことばが なくなったよ。" : "しろが こまっちゃった！";
  return (
    <div className={e.win ? "hs-sr-res is-win" : "hs-sr-res"}>
      <p className="hs-sr-res-h" tabIndex={-1}>
        {title}
      </p>
      <p className="hs-sr-why">{why}</p>
      <p className="hs-sr-res-n">
        <span>つづいた かず</span> <b>{e.n}</b>
      </p>
      {(e.best || coin || found) && (
        <p className="hs-sr-tags">
          {e.best && <span className="is-gold">さいこう きろく！</span>}
          {coin && <span>{`コイン +${COIN}`}</span>}
          {found && <span>ひみつ「しりとり名人」</span>}
        </p>
      )}
      <button type="button" className="hm-btn hm-btn--main hs-sr-go" onClick={(ev) => onAgain(ev.detail === 0)}>
        もう一回
      </button>
    </div>
  );
}

/** はじめの 画面：れいと 決まり・［はじめる］ */
function Intro({ r, found, onStart }: { r: Rec; found: boolean; onStart: (byKey: boolean) => void }) {
  return (
    <div className="hs-sr-intro">
      <ol className="hs-sr-sample" aria-label="れい：りんご、ごりら、らっぱ">
        {SAMPLE.map((w, i) => (
          <li key={w.k} aria-hidden="true">
            <Pixels rows={rowsOf(w)} size={40} />
            <span className="hs-sr-sw">
              <Kana k={w.k} head={i > 0} end={i < SAMPLE.length - 1 ? 1 : 0} />
            </span>
          </li>
        ))}
      </ol>
      <p className="hs-sr-rule">
        <span className="keep">まえの ことばの</span> <span className="keep">おわりの 字から</span> <span className="keep">はじまる 札を</span> <span className="keep">えらんでね。</span>
        <span className="keep">「ん」で おわる 札は</span> <span className="keep">まけ！</span>
      </p>
      <button type="button" className="hm-btn hm-btn--main hs-sr-go" onClick={(e) => onStart(e.detail === 0)}>
        <span aria-hidden="true">▶</span>はじめる
      </button>
      <ul className="hs-sr-rules" aria-label="とくべつな 字">
        {RULES.map(([w, t, text]) => (
          <li key={w}>
            <span className="hs-sr-ex">
              <span className="hs-sr-sw">
                <Kana k={w} end={needOf(w).from.length} />
              </span>
              <span aria-hidden="true">→</span>
              <b>{t}</b>
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <p className={found ? "hs-sr-note is-found" : "hs-sr-note"}>
        {r.plays > 0 && <span className="keep">{`さいこう ${nb(r.best, "こ")}・あそんだ ${nb(r.plays, "回")}。`}</span>}
        <span className="keep">{found ? "ひみつ「しりとり名人」、見つけました！" : "20\u00a0こ つづけると、ひみつが 見つかるよ。"}</span>
      </p>
    </div>
  );
}

/** ［はじめから］（2 回 押すと。4 秒で もとに もどる） */
function Reset({ onReset }: { onReset: (byKey: boolean) => void }) {
  const [ask, setAsk] = useState(false);
  const bag = useRef({ t: 0 });
  useEffect(() => {
    const b = bag.current;
    return () => window.clearTimeout(b.t);
  }, []);
  const press = (byKey: boolean) => {
    window.clearTimeout(bag.current.t);
    if (!ask) {
      setAsk(true);
      bag.current.t = window.setTimeout(() => setAsk(false), 4000);
      return;
    }
    setAsk(false);
    onReset(byKey);
  };
  return (
    <button type="button" className={ask ? "hs-sr-b is-ask" : "hs-sr-b"} onClick={(e) => press(e.detail === 0)}>
      {ask ? (
        <>
          <span className="keep">もう一度 おすと、</span>
          <span className="keep">はじめから</span>
        </>
      ) : (
        "はじめから"
      )}
    </button>
  );
}

/* ───── しろと しりとり ───── */

export function SecretShiritori() {
  const r = useRec();
  const found = !!useSaved().found.shiritori;
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const boxRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLOListElement>(null);
  /** キーで 押した（つぎの 札・けっかへ フォーカスを うつす） */
  const kb = useRef(false);

  useEffect(() => {
    const box = boxRef.current;
    const onVis = () => game.hold("hidden", document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", game.pay);
    // 白紙の 演出が はじまったら 止める（おわったら つづき）
    let poll = 0;
    const off = on((e) => {
      if (e.type !== "play") return;
      game.hold("show", true);
      window.clearInterval(poll);
      poll = window.setInterval(() => {
        if (document.querySelector(".hs-open")) return;
        window.clearInterval(poll);
        game.hold("show", false);
      }, 500);
    });
    // 章が 見えない あいだは 止める
    const io = !box || typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((es) => game.hold("away", !es[es.length - 1].isIntersecting), { rootMargin: "160px 0px" });
    if (box) io?.observe(box);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuShiritori = game.dev;
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", game.pay);
      off();
      window.clearInterval(poll);
      io?.disconnect();
      if (DEV) delete wnd.__muchuShiritori;
      game.destroy();
    };
  }, [game]);

  // 札が ふえたら、列の いちばん 右（いま）まで
  const len = g.chain.length + (g.lost ? 1 : 0);
  useEffect(() => {
    const el = stripRef.current;
    if (el && len) el.scrollTo({ left: el.scrollWidth, behavior: calm() ? "auto" : "smooth" });
  }, [len]);
  // キーで あそんでいる 人：あなたの 番は はじめの 札・しろの 番は 箱・おしまいは けっかへ
  useEffect(() => {
    const box = boxRef.current;
    if (!kb.current || !box) return;
    const to = g.phase === "you" ? box.querySelector<HTMLElement>(".hs-sr-card:not([aria-disabled])") : g.phase === "over" ? box.querySelector<HTMLElement>(".hs-sr-res-h") : g.phase === "shiro" ? box : null;
    to?.focus({ preventScroll: true });
  }, [g.phase, g.deal]);

  /** はじめる（もう一回・はじめから も）。箱が 見える 所へ */
  const begin = (byKey: boolean) => {
    primeAudio();
    kb.current = byKey;
    game.start();
    window.requestAnimationFrame(() => {
      const b = boxRef.current?.getBoundingClientRect();
      if (b && (b.top < 56 || b.bottom > window.innerHeight - 64)) boxRef.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
    });
  };
  const choose = (k: string, byKey: boolean) => {
    primeAudio();
    kb.current = byKey;
    game.choose(k);
  };

  const last = g.chain[g.chain.length - 1]?.w.k ?? START.k;
  const playing = g.phase === "you" || g.phase === "shiro";
  return (
    <section className="hm-sec hs-sr" aria-labelledby="hs-sr-h">
      <div className="hm-wrap">
        <h2 id="hs-sr-h" className="hm-h2 px-title">
          しろと<wbr />しりとり
        </h2>
        <p className="hm-lead">
          <span className="keep">{"絵の 札で、"}</span>
          <span className="keep">{"しろと しりとり。"}</span>
          <span className="keep">{"「ん」で おわらないようにね。"}</span>
        </p>
        <div ref={boxRef} className={`hs-sr-box is-${g.phase}`} tabIndex={-1} data-phase={g.phase}>
          <div className="hs-sr-top">
            <span key={g.say} className={`hs-sr-me is-${g.face}`} aria-hidden="true">
              <DressedShiro size={54} />
            </span>
            <p className="hs-sr-say">{g.say}</p>
          </div>
          {g.phase === "idle" ? (
            <Intro r={r} found={found} onStart={begin} />
          ) : (
            <>
              <Meter n={g.chain.length} best={r.best} goal={g.goal} coin={g.coin} />
              <Strip chain={g.chain} lost={g.lost} listRef={stripRef} />
              {g.end ? (
                <Result e={g.end} coin={g.coin} found={g.found} onAgain={begin} />
              ) : (
                <div className="hs-sr-turn">
                  {/* しろが 札を 出したら（あなたの 札が くばられる まえでも）「つぎは」 */}
                  <NeedBox d={needOf(last)} you={g.phase === "you" || g.chain[g.chain.length - 1]?.by === "shiro"} tip={g.tip} />
                  <Hand g={g} onPick={choose} />
                </div>
              )}
            </>
          )}
        </div>
        <div className="hs-sr-foot">
          {playing && <Reset onReset={begin} />}
          <SoundSwitch className="hs-sr-sound" />
        </div>
        <p className="sr-only" aria-live="polite">
          {g.live}
        </p>
      </div>
    </section>
  );
}
