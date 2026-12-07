"use client";

/*
 * しろと かるた（ひみつのホーム）。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * お正月の かるた とり。しろが よみふだを よむ（はじめの 字が さきに 大きく 出て、のこりは 1 字ずつ）。
 * たたみの 上の とりふだ 12 まいから、同じ 字の ふだを、しろの 紙の 手より さきに 押して とる。よみふだ・くばり方・しろの はやさは secret-karuta-data.ts
 * - 1 回：12 まいを 12 回 よむ（よむ 順は ばらばら）。とった ふだが 多い ほうが かち。6 まいずつは ひきわけ
 * - むずかしさ：やさしい（ゆっくり・よみふだの 字も 色つき・ことばが 出おわると ふだが ひかる）／ふつう／つよい（はじめの 字だけで すぐ とりに くる）
 * - おてつき（ちがう ふだを 押す）：その よみの ふだは しろの もの（あなたの ふだは へらない）。しろの 手が 正しい ふだを とって 見せる
 * - ごほうび（さいごの ふだの あと、けっかが 出て 0.8 秒あと。それより 早く［もう一回］・ページを はなれたら その とき）：
 *   きょうの おねがい track("karuta")・かったら コイン addCoins（ふつう 1・つよい 2。1 日 3 回まで。記録の coinDay・coinN）・つよい で かったら ひみつ unlock("karuta")
 * - 記録は その端末だけ（localStorage の muchu-karuta。{ v: 1, level, best: { easy, normal, hard }, wins: { … }, plays, coinDay, coinN }。
 *   best は 1 回で とった いちばん 多い まい数。plays は さいごまで あそんだ 回数）。残せない ブラウザでも あそべる
 * - 音（［音を出す］の人だけ）：字が 出るたびに 小さい 音（母音で 高さが かわる）・とった 音・おてつき・けっか
 * - 時計は よむ あいだと とった あとだけ（rAF は 使わない）。ほかの タブ・白紙の 演出・章が 見えない あいだは 止める
 *   （よんでいる とちゅうなら、もどったときに その ふだを はじめから よみなおす）
 * - 押す：指・マウスは 押した とき（はなす のを またない）。キーは 1〜9・0 で 1〜10 まい目、矢印で えらんで Enter でも
 * - 確かめる用（手元の画面だけ）：window.__muchuKaruta（peek・take("right"|"wrong")・fast(倍)・shiro(false)・end(まい数)・hold・reset）
 */
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Pixels } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { CARDS, deal, HAND, LEVEL_IDS, LEVELS, rowOf, shiroAt, shuffle, steps, vowelOf, type Card, type LevelId } from "./secret-karuta-data";
import { DressedShiro } from "./secret-shiro";
import { playNote } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, todayKey, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-karuta.css";

const DEV = process.env.NODE_ENV !== "production";
const rand = () => Math.random();
const now = () => performance.now();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];
const nb = (n: number, u: string) => `${n}\u00a0${u}`;
const N = 12;
const COIN_MAX = 3;

/* ───── 色と 音 ───── */

/** はじめの 字の 行の 色（あ 赤・か オレンジ・さ 黄・た 緑・な 水色・は 青・ま 紫・や ピンク・ら オレンジ・わ 黄）。赤・青・紫は 白い 字 */
const TINT = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4", "#f39a2b", "#f7d03a"];
const LIGHT = new Set([0, 5, 6]);
const tintOf = (ch: string) => {
  const r = rowOf(ch);
  return { "--c": TINT[r] ?? "#c9d3e6", "--f": LIGHT.has(r) ? "#ffffff" : "#1f2547" } as CSSProperties;
};
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, undefined, at + k * gap));
}
/** 字の 音（母音で 高さを かえる） */
const VOW: Record<string, number> = { あ: 7, い: 12, う: 9, え: 14, お: 4 };
const pitch = (ch: string) => VOW[vowelOf(ch)] ?? 9;

const PICS = new Map<string, readonly string[]>();
const rowsOf = (c: Card) => {
  let x = PICS.get(c.k);
  if (!x) PICS.set(c.k, (x = c.w.p.split("/")));
  return x;
};
const SAMPLE = CARDS.find((c) => c.k === "いぬ") ?? CARDS[0];

/* ───── 記録（localStorage の muchu-karuta） ───── */

const KEY = "muchu-karuta";
type Lv3 = Readonly<Record<LevelId, number>>;
type Rec = { v: 1; level: LevelId; best: Lv3; wins: Lv3; plays: number; coinDay: string; coinN: number };
const Z: Lv3 = { easy: 0, normal: 0, hard: 0 };
const NO_REC: Rec = { v: 1, level: "easy", best: Z, wins: Z, plays: 0, coinDay: "", coinN: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown, max: number) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, max) : 0);
const lv3 = (o: unknown, max: number): Lv3 => {
  const x = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  return { easy: num(x.easy, max), normal: num(x.normal, max), hard: num(x.hard, max) };
};
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const day = typeof o.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.coinDay) ? o.coinDay : "";
    return { v: 1, level: LEVEL_IDS.find((x) => x === o.level) ?? "easy", best: lv3(o.best, N), wins: lv3(o.wins, 999_999), plays: num(o.plays, 999_999), coinDay: day, coinN: day ? num(o.coinN, COIN_MAX) : 0 };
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

/* ───── 1 回の あそび ───── */

type Phase = "idle" | "deal" | "read" | "gap" | "over";
type Who = "you" | "shiro";
type Face = "base" | "read" | "happy" | "oops";
/** しろの 手：rest まつ・go ふだへ のばす・slap おさえる（i：台の 何まい目・ms：うごく 時間。seq が かわるたびに 動かす） */
type Hand = { seq: number; mode: "rest" | "go" | "slap"; i: number; ms: number };
/** とった ふだ（つぎを よむまで、ふだが とんでいく） */
type Took = { c: Card; i: number; by: Who };
type End = { you: number; shiro: number; win: boolean; draw: boolean; best: boolean; coin: number; found: boolean };
const S0 = {
  phase: "idle" as Phase,
  level: "easy" as LevelId,
  table: [] as readonly (Card | null)[],
  order: [] as readonly Card[],
  /** いま よんでいる ふだ（order の 何まい目）・よみふだの 字を いくつ 見せたか */
  n: 0,
  shown: 0,
  you: [] as readonly Card[],
  shiro: [] as readonly Card[],
  /** おてつきの ふだ（この よみの あいだ） */
  oops: "",
  hint: false,
  hand: { seq: 0, mode: "rest", i: -1, ms: 0 } as Hand,
  took: null as Took | null,
  face: "base" as Face,
  say: "",
  live: "",
  end: null as End | null,
  round: 0,
  held: false,
};
type Snap = typeof S0;
/** 時間（ミリ秒）：deal ならべる・gap とった あと つぎを よむまで・oops おてつきから しろの 手が 出るまで・re もどってきて よみなおすまで・pay ごほうび */
const T = { deal: 1500, gap: 1300, oops: 500, re: 800, pay: 800 };
const YOU_SAY = ["はやい！", "うわっ、とられた〜", "すごい！ 見えなかった", "さすが！"];
const CLOSE_SAY = ["あぶなかった〜！", "ぎりぎり！ くやしい〜", "あと すこしだったのに！"];
const SHIRO_SAY = ["とった！", "ぱしっ！ ぼくの！", "えへへ、はやいでしょ", "この ふだ、すきなんだ"];

function createGame() {
  let s: Snap = S0;
  let owe = { track: false, coin: 0, unlock: false };
  let payT = 0;
  /* 確かめる用：時間の 速さ・しろが 動かない */
  let rate = 1;
  let shiroOn = true;
  /** 読んでいる とちゅうで 止めた（もどったら、その ふだを はじめから） */
  let reread = false;
  const subs = new Set<() => void>();
  const set = (p: Partial<Snap>) => {
    // 同じ 文が つづいても、読み上げるように
    s = { ...s, ...p, ...(p.live && p.live === s.live ? { live: `${p.live}\u00a0` } : null) };
    for (const f of subs) f();
  };

  /* 止められる 時計 */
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
  const clear = () => {
    for (const t of tasks) window.clearTimeout(t.h);
    tasks.clear();
  };
  const hand = (mode: Hand["mode"], i = -1, ms = 0): Hand => ({ seq: s.hand.seq + 1, mode, i, ms: ms * rate });
  const cur = () => s.order[s.n];
  const slot = (c: Card | undefined) => (c ? s.table.findIndex((x) => x?.k === c.k) : -1);

  function hold(why: string, on: boolean) {
    const was = holds.size > 0;
    if (on) holds.add(why);
    else holds.delete(why);
    if (!was && holds.size) {
      if (s.phase === "read" && !s.oops) {
        clear();
        reread = true;
        return set({ held: true, hand: hand("rest") });
      }
      for (const t of tasks) {
        window.clearTimeout(t.h);
        t.left = Math.max(0, t.due - now());
      }
      set({ held: true });
    } else if (was && !holds.size) {
      set({ held: false });
      if (reread) {
        reread = false;
        later(T.re, () => read(true));
      } else for (const t of tasks) arm(t);
    }
  }

  /** ごほうびを わたす（コインは 1 日 COIN_MAX 回まで） */
  function pay() {
    window.clearTimeout(payT);
    const o = owe;
    owe = { track: false, coin: 0, unlock: false };
    if (o.track) track("karuta");
    if (o.coin) {
      const r = getRec();
      const day = todayKey();
      const got = r.coinDay === day ? r.coinN : 0;
      if (got < COIN_MAX) {
        addCoins(o.coin);
        saveRec({ ...r, coinDay: day, coinN: got + 1 });
      }
    }
    if (o.unlock) unlock("karuta");
  }

  /** n まい目を よむ（again：もどってきて よみなおす） */
  function read(again = false, n = s.n) {
    clear();
    const c = s.order[n];
    if (!c) return finish();
    const lv = LEVELS[s.level];
    const st = steps(c.y, lv.char);
    const lineMs = st[st.length - 1][0];
    const ch = [...c.y];
    set({ phase: "read", n, shown: 1, oops: "", hint: false, took: null, face: "read", say: again ? "もう いちど よむね。" : "", hand: hand("rest"), live: `${again ? "もう いちど。" : ""}${nb(n + 1, "まい目")}。「${c.h}」。${c.y}` });
    ring("bell", 0.24, [pitch(c.h) + 12]);
    for (const [t, k] of st.slice(1))
      later(t, () => {
        set({ shown: k });
        ring("pop", 0.13, [pitch(ch[k - 1])]);
      });
    if (lv.hint) later(lineMs + 900, () => set({ hint: true }));
    if (!shiroOn) return;
    const at = Math.max(lv.travel + 200, shiroAt(s.level, s.table.filter(Boolean).length, lineMs, rand));
    later(at - lv.travel, () => {
      set({ hand: hand("go", slot(c), lv.travel) });
      ring("swish", 0.1, [0]);
    });
    later(at, () => take("shiro"));
  }

  /** ふだを とる（あなた・しろ） */
  function take(by: Who) {
    clear();
    reread = false;
    const c = cur();
    if (!c) return;
    const i = slot(c);
    const you = by === "you" ? [...s.you, c] : s.you;
    const shiro = by === "shiro" ? [...s.shiro, c] : s.shiro;
    const close = by === "you" && s.hand.mode === "go";
    set({
      phase: "gap",
      table: s.table.map((x, j) => (j === i ? null : x)),
      you,
      shiro,
      shown: [...c.y].length,
      hint: false,
      took: i >= 0 ? { c, i, by } : null,
      face: by === "you" ? "oops" : "happy",
      say: by === "you" ? pick(close ? CLOSE_SAY : YOU_SAY) : s.oops ? "この ふだは もらうね。" : pick(SHIRO_SAY),
      hand: by === "shiro" ? hand("slap", i) : close ? hand("rest", -1, 320) : s.hand,
      live: `${by === "you" ? "あなた" : "しろ"}が「${c.h}」を とった。あなた ${nb(you.length, "まい")}、しろ ${nb(shiro.length, "まい")}。`,
    });
    if (by === "you") {
      ring("pop", 0.42, [19]);
      ring("box", 0.32, [12, 16, 19], 0.07, 0.05);
    } else {
      ring("pop", 0.36, [2]);
      ring("pluck", 0.3, [-5], 0, 0.04);
      later(480, () => set({ hand: hand("rest", -1, 380) }));
    }
    later(T.gap, () => (s.n + 1 >= s.order.length ? finish() : read(false, s.n + 1)));
  }

  /** 台の i まい目を 押した */
  function tap(i: number) {
    if (s.phase !== "read" || s.oops || holds.size) return;
    const c = cur();
    const t = s.table[i];
    if (!c || !t) return;
    if (t.k === c.k) return take("you");
    // おてつき：この よみの ふだは しろの もの（しろの 手が とって 見せる）
    clear();
    const ms = Math.max(560, LEVELS[s.level].travel);
    set({ oops: t.k, shown: [...c.y].length, hint: false, face: "happy", say: "おてつき〜！", hand: hand("rest"), live: `おてつき。「${t.h}」では なくて「${c.h}」の ふだ。しろが とるよ。` });
    ring("pluck", 0.34, [-12]);
    later(T.oops, () => set({ hand: hand("go", slot(c), ms) }));
    later(T.oops + ms, () => take("shiro"));
  }

  function finish() {
    clear();
    reread = false;
    const y = s.you.length;
    const sh = s.shiro.length;
    const lv = s.level;
    const win = y > sh;
    const draw = y === sh;
    const r = getRec();
    const day = todayKey();
    const coin = win && LEVELS[lv].coin && (r.coinDay === day ? r.coinN : 0) < COIN_MAX ? LEVELS[lv].coin : 0;
    const end: End = { you: y, shiro: sh, win, draw, best: y > r.best[lv], coin, found: win && lv === "hard" && !getSaved().found.karuta };
    saveRec({ ...r, best: { ...r.best, [lv]: Math.max(r.best[lv], y) }, wins: win ? { ...r.wins, [lv]: r.wins[lv] + 1 } : r.wins, plays: r.plays + 1 });
    owe = { track: true, coin, unlock: win && lv === "hard" };
    window.clearTimeout(payT);
    payT = window.setTimeout(pay, T.pay);
    const title = draw ? "ひきわけ" : win ? "あなたの かち" : "しろの かち";
    set({ phase: "over", end, took: null, hint: false, hand: hand("rest"), face: win ? "oops" : draw ? "base" : "happy", say: "", live: `${title}！ あなた ${nb(y, "まい")}、しろ ${nb(sh, "まい")}。${end.best ? "さいこう きろく！" : ""}${coin ? `コイン +${coin}。` : ""}` });
    if (win) {
      ring("box", 0.36, [0, 4, 7, 12], 0.1);
      ring("bell", 0.24, [12, 16, 19, 24], 0, 0.5);
    } else if (draw) ring("box", 0.32, [0, 7, 12], 0.12);
    else ring("pluck", 0.36, [-3, -8], 0.18);
  }

  /** はじめる（もう一回 も） */
  function start(level: LevelId) {
    clear();
    pay();
    reread = false;
    const table = deal(level, rand);
    set({ ...S0, level, table, order: shuffle([...table], rand), phase: "deal", round: s.round + 1, hand: hand("rest"), held: holds.size > 0, live: `${LEVELS[level].name}。ふだを ${nb(N, "まい")} ならべたよ。` });
    ring("chip", 0.28, [0, 4, 7, 12], 0.06);
    later(calm() ? 900 : T.deal, () => read());
  }

  return {
    get: () => s,
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    start,
    tap,
    hold,
    pay,
    stop() {
      clear();
      pay();
      reread = false;
      set({ ...S0, level: s.level, round: s.round, hand: hand("rest"), held: holds.size > 0, live: "やめました。" });
    },
    destroy() {
      clear();
      pay();
    },
    /** 確かめる用（手元の画面だけ。本番には入れない） */
    dev: DEV
      ? {
          peek: () => ({ phase: s.phase, level: s.level, n: s.n, target: cur()?.k, head: cur()?.h, slot: slot(cur()), table: s.table.map((x) => x?.k ?? null), you: s.you.map((c) => c.k), shiro: s.shiro.map((c) => c.k), shown: s.shown, oops: s.oops, hint: s.hint, hand: s.hand, end: s.end, rec: getRec(), owe: { ...owe }, holds: [...holds], tasks: tasks.size, say: s.say, held: s.held, reread }),
          /** right：正しい ふだ・wrong：ちがう ふだ を 押す（台の 何まい目かを 返す） */
          take(what: "right" | "wrong") {
            const c = cur();
            const i = what === "right" ? slot(c) : s.table.findIndex((x) => !!x && x.k !== c?.k);
            if (i >= 0) tap(i);
            return i;
          },
          /** 時間の 速さ（0.05 で 20 倍。1 で もとどおり） */
          fast: (k = 0.05) => (rate = k),
          shiro: (v: boolean) => (shiroOn = v),
          /** あなたが y まい とった ことに して、おわる */
          end(y: number, level: LevelId = s.level) {
            clear();
            const order = s.order.length ? s.order : shuffle(deal(level, rand), rand);
            set({ level, order, table: order.map(() => null), you: order.slice(0, y), shiro: order.slice(y), round: s.round + (s.order.length ? 0 : 1) });
            finish();
          },
          hold,
          reset() {
            clear();
            window.clearTimeout(payT);
            owe = { track: false, coin: 0, unlock: false };
            saveRec(NO_REC);
            set({ ...S0, round: s.round });
          },
        }
      : undefined,
  };
}

/* ───── 画面の 部品 ───── */

/** よみふだ（はじめの 字は 大きく さきに。のこりは 1 字ずつ。まだの 字は 見えないまま 場所を とる） */
function Yomi({ g }: { g: Snap }) {
  const c = g.phase === "read" || g.phase === "gap" ? g.order[g.n] : undefined;
  let big = "か";
  let text = "かるた しよう！ ぼくが よむよ。";
  let say = g.say;
  if (g.phase === "idle") say = "むずかしさを えらんで、はじめてね。";
  else if (g.phase === "deal") [big, text, say] = ["？", "ふだを ならべるよ。", "ふだの ばしょを おぼえてね。"];
  else if (c) [big, text] = [c.h, c.y];
  else if (g.end) [big, text] = g.end.draw ? ["ひ", "ひきわけ！ おなじ まいすうだね。"] : g.end.win ? ["ま", "まいった〜！ あなたの かち！"] : ["や", "やった！ しろの かち。"];
  const ch = [...text];
  const shown = c ? g.shown : ch.length;
  const tint = c && LEVELS[g.level].tint ? tintOf(c.h) : undefined;
  return (
    <div className={c ? "hs-kt-yomi is-card" : "hs-kt-yomi"}>
      {g.phase === "idle" ? (
        <span className="hs-kt-big is-me" aria-hidden="true">
          <DressedShiro size={46} />
        </span>
      ) : (
        <b key={`${g.round}-${g.n}-${big}`} className={tint ? "hs-kt-big is-tint" : "hs-kt-big"} style={tint}>
          {big}
        </b>
      )}
      <p className="hs-kt-line">
        <span>{ch.slice(0, shown).join("")}</span>
        <span className="hs-kt-rest" aria-hidden="true">
          {ch.slice(shown).join("")}
        </span>
      </p>
      <p className="hs-kt-say">
        <span>{say}</span>
        {c && <span className="hs-kt-count">{`${g.n + 1}/${N}`}</span>}
      </p>
    </div>
  );
}

/** とった ふだ（上が しろ、下が あなた。しろの ほうは しろの 絵つき。よみふだの 字が ふえても 描きなおさない） */
const Pile = memo(function Pile({ who, cards, took, face, faceKey, listRef }: { who: Who; cards: readonly Card[]; took: Took | null; face?: Face; faceKey?: string; listRef: RefObject<HTMLOListElement | null> }) {
  const name = who === "you" ? "あなた" : "しろ";
  return (
    <div className={`hs-kt-bar is-${who}`}>
      {face ? (
        <span key={faceKey} className={`hs-kt-me is-${face}`} aria-hidden="true">
          <DressedShiro size={40} />
        </span>
      ) : (
        <span className="hs-kt-who">{name}</span>
      )}
      <ol ref={listRef} className="hs-kt-pile" aria-label={`${name}の ふだ ${nb(cards.length, "まい")}`}>
        {cards.map((c) => (
          <li key={c.k} className={took?.c.k === c.k ? "is-new" : undefined} style={tintOf(c.h)}>
            {c.h}
          </li>
        ))}
      </ol>
      <b key={cards.length} className="hs-kt-num">
        {cards.length}
        <small>まい</small>
      </b>
    </div>
  );
});

type TableProps = {
  table: readonly (Card | null)[];
  round: number;
  dealing: boolean;
  active: boolean;
  oops: string;
  hint: string;
  took: Took | null;
  cur: number;
  hand: Hand;
  tableRef: RefObject<HTMLDivElement | null>;
  handRef: RefObject<HTMLSpanElement | null>;
  onDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onClick: (e: ReactMouseEvent<HTMLDivElement>) => void;
  onKey: (e: ReactKeyboardEvent<HTMLDivElement>) => void;
};
/** たたみの 上の とりふだ（よみふだの 字が 1 字 ふえても 描きなおさない） */
const Table = memo(function Table({ table, round, dealing, active, oops, hint, took, cur, hand, tableRef, handRef, onDown, onClick, onKey }: TableProps) {
  return (
    <div
      ref={tableRef}
      className={dealing ? "hs-kt-table is-deal" : "hs-kt-table"}
      role="group"
      aria-label={`とりふだ（のこり ${nb(table.filter(Boolean).length, "まい")}。1〜9・0 の キーでも とれる）`}
      onPointerDown={onDown}
      onClick={onClick}
      onKeyDown={onKey}
    >
      {table.map((c, i) => {
        const fly = !c && took?.i === i ? took : null;
        const face = c ?? fly?.c;
        const cls = `hs-kt-card${c ? "" : " is-empty"}${fly ? ` is-took is-${fly.by}` : ""}${c && c.k === oops ? " is-oops" : ""}${c && c.k === hint ? " is-hint" : ""}`;
        const label = c ? `「${c.h}」${c.k}${c.k === oops ? "（おてつき）" : ""}` : fly ? `「${fly.c.h}」（${fly.by === "you" ? "あなた" : "しろ"}が とった）` : "（とった あと）";
        return (
          <button key={`${round}-${i}`} type="button" className={cls} data-i={i} tabIndex={i === cur ? 0 : -1} aria-disabled={!active || !c || undefined} aria-label={label}>
            {face && (
              <span className={fly ? `hs-kt-face is-fly is-${fly.by}` : "hs-kt-face"} style={{ "--i": i } as CSSProperties}>
                <b className="hs-kt-kana" style={tintOf(face.h)}>
                  {face.h}
                </b>
                <Pixels rows={rowsOf(face)} size={64} />
              </span>
            )}
            {fly && (
              <span className={`hs-kt-pa is-${fly.by}`} aria-hidden="true">
                ぱしっ！
              </span>
            )}
            {c && i < 10 && (
              <i className="hs-kt-no" aria-hidden="true">
                {(i + 1) % 10}
              </i>
            )}
          </button>
        );
      })}
      <span ref={handRef} className={`hs-kt-hand is-${hand.mode}`} aria-hidden="true">
        <span>
          <Pixels rows={HAND} size={56} />
        </span>
      </span>
    </div>
  );
});

/** はじめの 画面：れい・決まり・［はじめる］ */
function Intro({ rec, found, onStart }: { rec: Rec; found: boolean; onStart: (byKey: boolean) => void }) {
  return (
    <div className="hs-kt-intro">
      <div className="hs-kt-how" aria-hidden="true">
        <span className="hs-kt-how-y">
          <b>{SAMPLE.h}</b>
          {`${SAMPLE.y.split(" ").slice(0, 2).join(" ")}…`}
        </span>
        <span className="hs-kt-how-a">→</span>
        <span className="hs-kt-how-c">
          <b style={tintOf(SAMPLE.h)}>{SAMPLE.h}</b>
          <Pixels rows={rowsOf(SAMPLE)} size={44} />
        </span>
      </div>
      <p className="hs-kt-rule">
        <span className="keep">しろが よむ ふだの</span> <span className="keep">はじめの 字を 見て、</span> <span className="keep">おなじ 字の ふだを</span> <span className="keep">しろの 手より はやく</span> <span className="keep">おして とろう！</span>
      </p>
      <p className="hs-kt-rule is-sub">
        <span className="keep">ちがう ふだを おすと</span> <span className="keep">「おてつき」。</span> <span className="keep">その ふだは</span> <span className="keep">しろの ものに なるよ。</span>
      </p>
      <button type="button" className="hm-btn hm-btn--main hs-kt-go" onClick={(e) => onStart(e.detail === 0)}>
        <span aria-hidden="true">▶</span>はじめる
      </button>
      <p className={found ? "hs-kt-note is-found" : "hs-kt-note"}>
        {rec.plays > 0 && <span className="keep">{`さいこう：やさしい ${rec.best.easy}・ふつう ${rec.best.normal}・つよい ${nb(rec.best.hard, "まい")}`}</span>}{" "}
        <span className="keep">{found ? "ひみつ「かるた名人」、見つけました！" : "「つよい」しろに かつと、ひみつが 見つかるよ。"}</span>
      </p>
    </div>
  );
}

/** おしまい：まい数・ごほうび・もう一回（かったら 1 つ むずかしく・まけたら 1 つ やさしく も えらべる） */
function Result({ e, level, best, onAgain }: { e: End; level: LevelId; best: number; onAgain: (byKey: boolean, lv?: LevelId) => void }) {
  const k = LEVEL_IDS.indexOf(level);
  const next = e.win ? LEVEL_IDS[k + 1] : !e.draw && k > 0 ? LEVEL_IDS[k - 1] : undefined;
  return (
    <div className={`hs-kt-res${e.win ? " is-win" : e.draw ? " is-draw" : ""}`}>
      <p className="hs-kt-res-h" tabIndex={-1}>
        {e.draw ? "ひきわけ！" : e.win ? "あなたの かち！" : "しろの かち！"}
      </p>
      <p className="hs-kt-res-n">
        <span>あなた</span>
        <b>{e.you}</b>
        <span className="hs-kt-vs">たい</span>
        <b>{e.shiro}</b>
        <span>しろ</span>
      </p>
      {(e.best || e.coin > 0 || e.found) && (
        <p className="hs-kt-tags">
          {e.best && <span className="is-gold">さいこう きろく！</span>}
          {e.coin > 0 && <span>{`コイン +${e.coin}`}</span>}
          {e.found && <span>ひみつ「かるた名人」</span>}
        </p>
      )}
      <p className="hs-kt-res-rec">{`${LEVELS[level].name}の さいこう：${nb(best, "まい")}`}</p>
      <div className="hs-kt-res-go">
        <button type="button" className="hm-btn hm-btn--main" onClick={(ev) => onAgain(ev.detail === 0)}>
          もう一回
        </button>
        {next && (
          <button type="button" className="hm-btn" onClick={(ev) => onAgain(ev.detail === 0, next)}>
            {`「${LEVELS[next].name}」で`}
          </button>
        )}
      </div>
    </div>
  );
}

/** ［やめる］（2 回 押すと。4 秒で もとに もどる） */
function Stop({ onStop }: { onStop: (byKey: boolean) => void }) {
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
    onStop(byKey);
  };
  return (
    <button type="button" className={ask ? "hs-kt-b is-ask" : "hs-kt-b"} onClick={(e) => press(e.detail === 0)}>
      {ask ? (
        <>
          <span className="keep">もう一度 おすと、</span>
          <span className="keep">やめる</span>
        </>
      ) : (
        "やめる"
      )}
    </button>
  );
}

/* ───── しろと かるた ───── */

export function SecretKaruta() {
  const rec = useRec();
  const found = !!useSaved().found.karuta;
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const boxRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const handRef = useRef<HTMLSpanElement>(null);
  const youRef = useRef<HTMLOListElement>(null);
  const shiroRef = useRef<HTMLOListElement>(null);
  const animRef = useRef<Animation | null>(null);
  /** キーで 押した（つぎの ふだ・けっかへ フォーカスを うつす）・指や マウスで 押した 時（あとの click は 見ない） */
  const kb = useRef(false);
  const downAt = useRef(-1e9);
  /** キーで えらんでいる ふだ（矢印で うごく） */
  const [cur, setCur] = useState(0);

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
    if (DEV) wnd.__muchuKaruta = game.dev;
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", game.pay);
      off();
      window.clearInterval(poll);
      io?.disconnect();
      if (DEV) delete wnd.__muchuKaruta;
      game.destroy();
    };
  }, [game]);

  // しろの 手：ふだの 上へ のばす・おさえる・もどる（Web Animations。止めている あいだは 止める）
  useLayoutEffect(() => {
    const el = handRef.current;
    const box = tableRef.current;
    if (!el || !box) return;
    const h = g.hand;
    const hw = el.offsetWidth;
    const hh = el.offsetHeight;
    let x = box.clientWidth * 0.1;
    let y = -hh * 0.7;
    const t = h.mode === "rest" ? null : box.querySelector<HTMLElement>(`[data-i="${h.i}"]`);
    if (t) [x, y] = [t.offsetLeft + t.offsetWidth * 0.62 - hw * 0.5, t.offsetTop + t.offsetHeight * 0.94 - hh];
    const to = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    const from = getComputedStyle(el).transform;
    animRef.current?.cancel();
    animRef.current = null;
    el.style.transform = to;
    if (h.ms > 0 && !calm() && from && from !== "none") {
      animRef.current = el.animate([{ transform: from }, { transform: to }], { duration: h.ms, easing: h.mode === "go" ? "cubic-bezier(.45,0,.6,1)" : "ease-out" });
      if (game.get().held) animRef.current.pause();
    }
  }, [g.hand, game]);
  useEffect(() => {
    const a = animRef.current;
    if (!a) return;
    if (g.held) a.pause();
    else if (a.playState === "paused") a.play();
  }, [g.held]);

  // とった ふだが、とった 人の ふだの ところへ とんでいく
  useLayoutEffect(() => {
    const t = g.took;
    const face = t && tableRef.current?.querySelector<HTMLElement>(".hs-kt-face.is-fly");
    const pile = t && (t.by === "you" ? youRef : shiroRef).current;
    const dest = (pile?.lastElementChild as HTMLElement | null) ?? pile;
    if (!t || !face || !dest || calm()) return;
    const a = face.getBoundingClientRect();
    const b = dest.getBoundingClientRect();
    const dx = Math.round(b.left + b.width / 2 - a.left - a.width / 2);
    const dy = Math.round(b.top + b.height / 2 - a.top - a.height / 2);
    face.animate(
      [
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
        { transform: "translate(0, -6px) scale(1.12) rotate(-4deg)", opacity: 1, offset: 0.22 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.24) rotate(${t.by === "you" ? 12 : -12}deg)`, opacity: 0.25 },
      ],
      { duration: 640, delay: 110, easing: "cubic-bezier(.45,0,.75,.35)", fill: "forwards" },
    );
  }, [g.took]);

  // キーで あそんでいる 人：ならべたら えらんでいる ふだ・おしまいは けっか・やめたら［はじめる］へ
  useEffect(() => {
    const box = boxRef.current;
    if (!kb.current || !box) return;
    const sel = g.phase === "deal" ? '.hs-kt-card[tabindex="0"]' : g.phase === "over" ? ".hs-kt-res-h" : g.phase === "idle" ? ".hs-kt-go" : "";
    if (sel) box.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
  }, [g.phase, g.round]);

  /** はじめる（もう一回 も）。台が 見える 所へ */
  const begin = (byKey: boolean, level: LevelId = getRec().level) => {
    primeAudio();
    kb.current = byKey;
    setCur(0);
    if (level !== getRec().level) saveRec({ ...getRec(), level });
    game.start(level);
    window.requestAnimationFrame(() => {
      const b = boxRef.current?.getBoundingClientRect();
      if (b && (b.top < 8 || b.bottom > window.innerHeight)) boxRef.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
    });
  };
  const stop = (byKey: boolean) => {
    kb.current = byKey;
    game.stop();
  };
  const tapAt = useCallback(
    (i: number, byKey: boolean) => {
      primeAudio();
      kb.current = byKey;
      setCur(i);
      game.tap(i);
    },
    [game],
  );
  // 指・マウスは 押した ときに とる（はなすのを またない）。キーと 読み上げの 押す は click で
  const onDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-i]");
      if (!b || e.button !== 0 || !e.isPrimary) return;
      downAt.current = now();
      tapAt(Number(b.dataset.i), false);
    },
    [tapAt],
  );
  const onClick = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-i]");
      if (!b || (e.detail > 0 && now() - downAt.current < 2500)) return;
      tapAt(Number(b.dataset.i), e.detail === 0);
    },
    [tapAt],
  );
  // 矢印で えらぶ・1〜9・0 で とる（白いバンダナの 音や ページの スクロールに ならないように）
  const onKey = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const btns = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-i]")];
      const at = Math.max(0, btns.findIndex((b) => b === document.activeElement));
      const cols = getComputedStyle(e.currentTarget).gridTemplateColumns.split(" ").length || 4;
      const move: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + cols, ArrowUp: at - cols, Home: 0, End: btns.length - 1 };
      const digit = /^[0-9]$/.test(e.key) ? (Number(e.key) + 9) % 10 : -1;
      const to = digit >= 0 ? digit : move[e.key];
      if (to === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      if (to < 0 || to >= btns.length || e.repeat) return;
      setCur(to);
      btns[to].focus();
      if (digit >= 0) tapAt(digit, true);
    },
    [tapAt],
  );

  const playing = g.phase === "deal" || g.phase === "read" || g.phase === "gap";
  const level = playing ? g.level : rec.level;
  const target = g.order[g.n];
  return (
    <section className="hm-sec hs-kt" aria-labelledby="hs-kt-h">
      <div className="hm-wrap">
        <h2 id="hs-kt-h" className="hm-h2 px-title">
          しろと<wbr />かるた
        </h2>
        <p className="hm-lead">
          <span className="keep">{"しろが よむ ふだを、"}</span>
          <span className="keep">{"しろより はやく とろう！"}</span>
        </p>
        <div className="hs-kt-seg" role="group" aria-label="むずかしさ">
          {LEVEL_IDS.map((id) => (
            <button key={id} type="button" aria-pressed={level === id} disabled={playing} onClick={() => saveRec({ ...getRec(), level: id })}>
              <span>{LEVELS[id].name}</span>
              <small>
                <span className="keep">{LEVELS[id].note[0]}</span>
                <span className="keep">{LEVELS[id].note[1]}</span>
              </small>
            </button>
          ))}
        </div>
        <div ref={boxRef} className={`hs-kt-stage is-${g.phase}`} tabIndex={-1} data-phase={g.phase}>
          <Yomi g={g} />
          {g.phase === "idle" ? (
            <Intro rec={rec} found={found} onStart={begin} />
          ) : (
            <div className="hs-kt-mid">
              <Pile who="shiro" cards={g.shiro} took={g.took} face={g.face} faceKey={`${g.face}-${g.round}-${g.n}`} listRef={shiroRef} />
              {g.end ? (
                <Result e={g.end} level={g.level} best={rec.best[g.level]} onAgain={begin} />
              ) : (
                <Table
                  table={g.table}
                  round={g.round}
                  dealing={g.phase === "deal"}
                  active={g.phase === "read" && !g.oops && !g.held}
                  oops={g.oops}
                  hint={g.hint && target ? target.k : ""}
                  took={g.took}
                  cur={cur}
                  hand={g.hand}
                  tableRef={tableRef}
                  handRef={handRef}
                  onDown={onDown}
                  onClick={onClick}
                  onKey={onKey}
                />
              )}
              <Pile who="you" cards={g.you} took={g.took} listRef={youRef} />
            </div>
          )}
        </div>
        <div className="hs-kt-foot">
          {playing && <Stop onStop={stop} />}
          <SoundSwitch className="hs-kt-sound" />
        </div>
        <p className="sr-only" aria-live="polite">
          {g.live}
        </p>
      </div>
    </section>
  );
}
