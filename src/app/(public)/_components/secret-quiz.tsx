"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import { QUIZ, QUIZ_PER_GAME, type QuizQ, type QuizTag } from "./secret-quiz-data";
import { getSaved, primeAudio, track, unlock, useSaved } from "./secret-store";
import { playNote } from "./secret-sound";
import { SoundSwitch } from "./secret-theater";
import "../secret-quiz.css";

/*
 * v0.41.0（2026-12-01 ユーザー「11 周目も足す」）：夢中万博クイズ。あの日のことを、どれだけおぼえているか。
 * 問題は secret-quiz-data.ts（答えは、このサイトに載っていることだけ）。クイズ番組のように、白い紙の子「しろ」が司会台でマイクを持つ。
 * - はじめの画面：しろのひとことと［クイズを はじめる］。あそんだことがあれば、いちばんの点・あそんだ回数・出てきた問題の数
 * - 1 回に QUIZ_PER_GAME（10）問。出てきた回数の少ない問題から選ぶ（はじめての問題が先。同じなかま（tag）は、数に合わせた上限まで。
 *   片方の問い・ひとことが、もう片方の答えを言ってしまう組は、同じ回に出さない＝APART）。選択肢 4 つは毎回まぜる（データは a の 1 つ目が正解）
 * - 1 問ずつ：「3 / 10」・問い・大きな選択肢 4 つ（せまい画面は 1 列、広い画面は 2 × 2）。押すとすぐ ○ か ×。正解の選択肢に赤い ○、
 *   ひとこと（why）を出して［つぎへ］（読めるように、自動では進まない）。クイズの中を選んでいるときは、数字キー 1〜4 でえらべて、Enter で［つぎへ］
 * - さいご：点（8 / 10 など）と、点に合わせた呼び名（ぜんぶ正解で「あの日マスター」。わる口にしない）・ふりかえり（○× と正解）・［もう一回］。
 *   しろの白いバンダナが、点に合わせた色にそまる（ぜんぶ正解は 8 色をめぐる）。ぜんぶ正解は紙ふぶき（動きを減らす設定では出さない）
 * - ぜんぶ正解で、ひみつ「あの日マスター」（unlock("quiz")）。1 回の終わりに、その回の正解の数を、きょうのおねがいへ（track("quiz", n)）。
 *   どちらも、さいごの画面が出てから（とちゅうで知らせが出て、選択肢にかぶらないように）
 * - 音（［音を出す］の人だけ）：正解は「ピンポーン」、不正解はやわらかい低い音、さいごに 8 色の音（ドレミファソラシド）のファンファーレ
 * - 記録はその端末の localStorage（muchu-quiz。{ v: 1, best, plays, perfect, seen }）にだけ残す。読めない・書けないブラウザでも遊べる。
 *   とちゅうの問題は残さない（開き直すと、はじめの画面から）
 * - 読み上げ：正解・不正解は短く知らせる（aria-live）。つぎの問題では問いへ、答えたら［つぎへ］へ、さいごは点へ、フォーカスを移す
 */

type Rows = readonly string[];
/** でたらめ（描くときには呼ばない。押したときだけ） */
const rnd = () => Math.random();
/** 1 回ごとの番号 */
const newId = (() => {
  let n = 0;
  return () => ++n;
})();
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 文の中の「数と単位」のあいだの空白は、折り返さない空白に（「2026 年」「300 円」が行の終わりで切れないように） */
const nb = (s: string) => s.replace(/(\d) (?=\S)/g, "$1\u00a0");
/** 1 回の問題の数 */
const PER = Math.min(QUIZ_PER_GAME, QUIZ.length);

/* ───── 記録（localStorage） ───── */

const KEY = "muchu-quiz";
type Rec = {
  v: 1;
  /** いちばんの点 */
  best: number;
  /** さいごまで あそんだ回数 */
  plays: number;
  /** ぜんぶ正解の回数 */
  perfect: number;
  /** 問題ごとの、答えた回数（出てきた回数の少ない問題から出す） */
  seen: Record<string, number>;
};
const EMPTY: Rec = { v: 1, best: 0, plays: 0, perfect: 0, seen: {} };
const IDS = new Set(QUIZ.map((q) => q.id));
let rec: Rec = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

const count = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x > 0 ? Math.min(x, 1e9) : 0);

function load(): Rec {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Rec> | null;
    if (!v || typeof v !== "object") return EMPTY;
    const seen: Record<string, number> = {};
    if (v.seen && typeof v.seen === "object") {
      for (const [id, n] of Object.entries(v.seen)) if (IDS.has(id) && count(n)) seen[id] = count(n);
    }
    return { v: 1, best: Math.min(count(v.best), PER), plays: count(v.plays), perfect: count(v.perfect), seen };
  } catch {
    return EMPTY;
  }
}
function getRec() {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    rec = load();
  }
  return rec;
}
function save(next: Rec) {
  rec = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは記録のまま */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      rec = load();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
const useRec = () => useSyncExternalStore(subscribe, getRec, () => EMPTY);

/** 答えた（その問題の出てきた回数を 1 ふやす） */
function markSeen(id: string) {
  const cur = getRec();
  save({ ...cur, seen: { ...cur.seen, [id]: (cur.seen[id] ?? 0) + 1 } });
}
/** さいごまで あそんだ */
function markPlayed(score: number, total: number) {
  const cur = getRec();
  save({ ...cur, best: Math.max(cur.best, score), plays: cur.plays + 1, perfect: cur.perfect + (score >= total ? 1 : 0) });
}

/* ───── 問題をえらぶ ───── */

function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 同じ回に出さない組。片方の問いや ひとことに、もう片方の答えが入っているとき（下で自動で見る。
 * 例：焼きそばの ひとこと「鉄板で焼きたての…」と「焼きそばは、なにで 焼いた？」）と、ここに書いた組
 */
const APART_PAIRS: readonly (readonly [string, string])[] = [
  ["marche", "rice"], // 「マルシェの お米は いくら？」で、マルシェで売っていたものがわかる
  ["date", "secret"], // 「万博の次の日、11 月 29 日」で、あった日がわかる
  ["awards", "noaward"], // 賞の名前が、ほかの問いでわかる
  ["awards", "remember"],
  ["noaward", "remember"],
  ["insect", "kyoka"], // 「302 教室」が昆虫の展示とわかる
  ["oshibana", "oshibana-place"], // 押し花を 2 回きかない
];
function apartSet() {
  const set = new Set<string>();
  const plain = (s: string) => s.replace(/\u00a0/g, " ");
  const both = (a: string, b: string) => {
    set.add(`${a}|${b}`);
    set.add(`${b}|${a}`);
  };
  for (const [a, b] of APART_PAIRS) both(a, b);
  for (const x of QUIZ) {
    const ans = plain(x.a[0]);
    if (ans.length < 2) continue;
    for (const y of QUIZ) if (x !== y && plain(`${y.q} ${y.why}`).includes(ans)) both(x.id, y.id);
  }
  return set;
}
const APART = apartSet();

/**
 * 1 回ぶんの問題：出てきた回数の少ない問題から（同じ回数の中は、でたらめ）。
 * 同じなかま（tag）は「そのなかまの数 × 1 回の数 ÷ ぜんぶの数」（切り上げ）まで。同じ回に出さない組（APART）は、いっしょに出さない。
 * それで足りないときだけ、上限をはずす → 組もはずす
 */
function pickSet(seen: Record<string, number>): QuizQ[] {
  const size = new Map<QuizTag, number>();
  for (const q of QUIZ) size.set(q.tag, (size.get(q.tag) ?? 0) + 1);
  const cap = (t: QuizTag) => Math.max(1, Math.ceil(((size.get(t) ?? 0) * PER) / QUIZ.length));
  // shuffle のあとの sort は、同じ回数どうしの順（でたらめ）をそのまま残す
  const order = shuffle(QUIZ).sort((a, b) => (seen[a.id] ?? 0) - (seen[b.id] ?? 0));
  const out: QuizQ[] = [];
  const used = new Map<QuizTag, number>();
  const fill = (useCap: boolean, apart: boolean) => {
    for (const q of order) {
      if (out.length >= PER) return;
      if (out.includes(q)) continue;
      const u = used.get(q.tag) ?? 0;
      if (useCap && u >= cap(q.tag)) continue;
      if (apart && out.some((o) => APART.has(`${o.id}|${q.id}`))) continue;
      out.push(q);
      used.set(q.tag, u + 1);
    }
  };
  fill(true, true);
  fill(false, true);
  fill(false, false);
  return shuffle(out);
}

/* ───── 1 回のようす ───── */

type Game = {
  id: number;
  qs: readonly QuizQ[];
  /** 選択肢の並び（画面の上から。データの a の何番目か。0 が正解） */
  orders: readonly (readonly number[])[];
  /** えらんだ選択肢（画面の上から 0〜3。未回答は null） */
  picks: readonly (number | null)[];
  /** いまの問題（0 から） */
  i: number;
  /** さいごの画面 */
  done: boolean;
  /** はじめる前の、いちばんの点と、あそんだ回数（「こうしん！」を出すため） */
  prevBest: number;
  prevPlays: number;
};
const isRight = (g: Game, i: number) => {
  const p = g.picks[i];
  return p !== null && g.orders[i][p] === 0;
};
const scoreOf = (g: Game) => g.qs.reduce((n, _, i) => n + (isRight(g, i) ? 1 : 0), 0);

/** 点に合わせた呼び名（どれも、ほめる言葉。color はしろのバンダナの色。null は白のまま） */
type Tier = { name: string; msg: string; color: string | null; rainbow?: boolean };
function tierOf(score: number, total: number): Tier {
  if (score >= total) return { name: "あの日マスター", msg: "ぜんぶ 正解！ あの日の ことを、よく おぼえてるね。", color: "#ee82b4", rainbow: true };
  const r = score / total;
  if (r >= 0.8) return { name: "夢中はかせ", msg: "あと すこしで、ぜんぶ 正解！", color: "#8e7cf0" };
  if (r >= 0.6) return { name: "万博ものしり", msg: "たくさん おぼえてるね！", color: "#3b5cc4" };
  if (r >= 0.4) return { name: "思い出ハンター", msg: "答えを 読んで、もう一回。もっと 思い出せるよ！", color: "#5fbe85" };
  if (r >= 0.2) return { name: "のびしろ いっぱい", msg: "答えを 読んだら、もう くわしい人の なかま！", color: "#f39a2b" };
  return { name: "まっしろ スタート", msg: "同じ白から、それぞれの色へ。ここから 色を つけよう！", color: null };
}

const TAG_NAME: Record<QuizTag, string> = { day: "あの日", shop: "お店・出し物", stage: "ステージ発表", award: "夢中アワード", access: "行き方", home: "このページ" };
const OK_SAY = ["せいかい！", "おみごと！", "さすが！"];
const NG_SAY = ["ざんねん！", "ドンマイ！", "つぎ、いこう！"];

/* ───── 音（［音を出す］の人だけ） ───── */

const soundOn = () => getSaved().sound;
/** はじまり（ピコッと 3 つ） */
function soundStart() {
  if (!soundOn()) return;
  [0, 4, 7].forEach((n, k) => playNote({ n: n + 12, kind: "chip", v: 0.35 }, undefined, undefined, k * 0.07));
}
/** 正解：「ピンポーン」（高い音から、少し低い音へ） */
function soundOk() {
  if (!soundOn()) return;
  playNote({ n: 16, kind: "bell", v: 0.42 });
  playNote({ n: 12, kind: "bell", v: 0.42 }, undefined, undefined, 0.17);
}
/** 不正解：やわらかい、低い 2 つの音 */
function soundNg() {
  if (!soundOn()) return;
  playNote({ n: -8, kind: "pluck", v: 0.5 });
  playNote({ n: -13, kind: "pluck", v: 0.5 }, undefined, undefined, 0.2);
}
/** さいご：8 色の音（ドレミファソラシド）のファンファーレ。ぜんぶ正解は、高い和音をもう 1 回 */
function fanfare(perfect: boolean) {
  if (!soundOn()) return;
  [0, 2, 4, 5, 7, 9, 11, 12].forEach((n, k) => playNote({ n, kind: "box", v: 0.32 }, undefined, undefined, 0.05 + k * 0.09));
  const chord = perfect ? [12, 16, 19, 24] : [0, 4, 7, 12];
  chord.forEach((n) => playNote({ n, kind: "bell", v: 0.2 }, undefined, undefined, 0.85));
  if (perfect) chord.forEach((n) => playNote({ n: n + 7, kind: "bell", v: 0.16 }, undefined, undefined, 1.3));
}

/* ───── 紙ふぶき（ぜんぶ正解のとき。8 色） ───── */

const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
type Piece = { x: number; w: number; h: number; c: number; d: number; t: number; sx: number; rot: number };
function makePieces(n = 72): Piece[] {
  return Array.from({ length: n }, (_, k) => {
    const w = 6 + Math.floor(rnd() * 5);
    return {
      x: rnd() * 100,
      w,
      h: rnd() < 0.5 ? w : Math.round(w * 1.6),
      c: k % 8,
      d: Math.floor(rnd() * 1400),
      t: 2300 + Math.floor(rnd() * 1500),
      sx: Math.round((rnd() - 0.5) * 70),
      rot: Math.round((rnd() - 0.5) * 900),
    };
  });
}

/* ───── ドット絵（しろの司会・○・×） ───── */

/**
 * しろ（よこ 24・たて 24。顔は sprites.tsx の SHIRO と同じ形）。司会台のうしろに立って、右手にマイク。
 * c＝バンダナの上の段、C＝下の段（白いときは c→白・C→うすい灰。色がついたら 2 段とも CSS の color）
 */
const HOST_HEAD: Rows = [
  "......kkkkkkkkk.........",
  "......kwwwwwwwwk........",
  "......kwwwwwwwwlk.......",
  "....kkkkkkkkkkkkkk......",
  "...kccccccccccccck......",
  "..kcckCCCCCCCCCCCk......",
  "..kck.kwwwwwwwwwwk......",
];
type Mood = "talk" | "yay" | "oops";
/** 顔（7〜12 行目）。右（18〜23）は、マイクを持つ手 */
const HOST_FACE: Record<Mood, Rows> = {
  // ふつう（問いを読む）
  talk: [
    "...k..kwwwwwkwwkwk..kkk.",
    "......kwwwwwkwwkwk.kmlmk",
    "......kwwwwwwwwwwk.kmmmk",
    "......kwwwwwwkkwwk..kdk.",
    ".....kkwwwwwwwwwwkkkwdwk",
    "......kwwwwwwwwwwkkkkdk.",
  ],
  // にこにこ（正解）
  yay: [
    "...k..kwwwkwwwkwwk..kkk.",
    "......kwwkwkwkwkwk.kmlmk",
    "......kwwwwwwwwwwk.kmmmk",
    "......kwwwwkwkwwwk..kdk.",
    ".....kkwwwwwkwwwwkkkwdwk",
    "......kwwwwwwwwwwkkkkdk.",
  ],
  // あせあせ（不正解。マイクが下がる）
  oops: [
    "...k..kwwwkwwwwkwk......",
    "......kwwwwkwwkwwk......",
    "......kwwwkwwwwkwk..kkk.",
    "......kwwwwwwwwwwk.kmlmk",
    ".....kkwwwwwkwkwwkkkmmmk",
    "......kwwwwkwkwkwkkkkkk.",
  ],
};
/** 司会台（赤い天板・黄色い前に「？」） */
const HOST_DESK: Rows = [
  "..kkkkkkkkkkkkkkkkkkkk..",
  "..krrrrrrrrrrrrrrrrrrk..",
  "..kkkkkkkkkkkkkkkkkkkk..",
  "...kyyyyyyykkkkyyyyyk...",
  "...kyyyyyykkyykkyyyyk...",
  "...kyyyyyyyyykkyyyyyk...",
  "...kyyyyyyyykkyyyyyyk...",
  "...kyyyyyyyyyyyyyyyyk...",
  "...kyyyyyyyykkyyyyyyk...",
  "...kOOOOOOOOOOOOOOOOk...",
  "...kkkkkkkkkkkkkkkkkk...",
];
/** あせ（頭の右上に、水色のしずく） */
const DROP: Record<number, string> = { 0: "..k", 1: ".ksk", 2: "kssk", 3: "kssk", 4: ".kk" };
const withSweat = (rows: Rows): Rows =>
  rows.map((r, y) => {
    const d = DROP[y];
    if (!d) return r;
    const a = [...r];
    [...d].forEach((ch, i) => {
      if (ch !== ".") a[19 + i] = ch;
    });
    return a.join("");
  });
const whiteBand = (r: Rows): Rows => r.map((s) => s.replace(/c/g, "w").replace(/C/g, "l"));
const dyedBand = (r: Rows): Rows => r.map((s) => s.replace(/C/g, "c"));
const hostRows = (m: Mood): Rows => {
  const rows = [...HOST_HEAD, ...HOST_FACE[m], ...HOST_DESK];
  return m === "oops" ? withSweat(rows) : rows;
};
const HOST: Record<Mood, { w: Rows; c: Rows }> = {
  talk: { w: whiteBand(hostRows("talk")), c: dyedBand(hostRows("talk")) },
  yay: { w: whiteBand(hostRows("yay")), c: dyedBand(hostRows("yay")) },
  oops: { w: whiteBand(hostRows("oops")), c: dyedBand(hostRows("oops")) },
};

/** ○（正解。色は CSS の color） */
const MARU: Rows = [
  ".....ccccc.....",
  "...ccccccccc...",
  "..ccccccccccc..",
  ".ccccc...ccccc.",
  ".cccc.....cccc.",
  "cccc.......cccc",
  "ccc.........ccc",
  "ccc.........ccc",
  "ccc.........ccc",
  "cccc.......cccc",
  ".cccc.....cccc.",
  ".ccccc...ccccc.",
  "..ccccccccccc..",
  "...ccccccccc...",
  ".....ccccc.....",
];
/** ×（不正解） */
const BATSU: Rows = [
  "cc...........cc",
  "ccc.........ccc",
  ".ccc.......ccc.",
  "..ccc.....ccc..",
  "...ccc...ccc...",
  "....ccc.ccc....",
  ".....ccccc.....",
  "......ccc......",
  ".....ccccc.....",
  "....ccc.ccc....",
  "...ccc...ccc...",
  "..ccc.....ccc..",
  ".ccc.......ccc.",
  "ccc.........ccc",
  "cc...........cc",
];

/* ───── 画面の部品 ───── */

/**
 * クイズ番組のスタジオ（上に 8 色の電球。司会台のしろと、ふきだし。広い画面は、右に「？」のふきだしの飾り）。
 * 読み上げには出さない（同じことは下の紙に書いてある）。k が変わるたびに、しろの動き（はねる・ぷるぷる）を始めから
 */
function Studio({ mood, say, tint, rainbow, k }: { mood: Mood; say: string; tint?: string | null; rainbow?: boolean; k: string }) {
  const rows = tint ? HOST[mood].c : HOST[mood].w;
  return (
    <div className="hs-qz-studio" aria-hidden="true">
      <span key={k} className={`hs-qz-hostw is-${mood}`}>
        <Pixels rows={rows} size={96} className={rainbow ? "hs-qz-host is-rainbow" : "hs-qz-host"} style={tint ? { color: tint } : undefined} />
      </span>
      <p key={`s:${k}`} className="hs-qz-say">
        {say}
      </p>
      <span className="hs-qz-deco">
        <Sprite name="quiz" size={42} />
        <Sprite name="quiz" size={30} />
      </span>
    </div>
  );
}

/** 10 問のランプ（答えた問題は ○ か ×。いまの問題は、ちかちか） */
function Lamps({ g }: { g: Game }) {
  return (
    <span className="hs-qz-lamps" aria-hidden="true">
      {g.qs.map((q, i) => {
        const p = g.picks[i];
        const ok = isRight(g, i);
        const cls = p === null ? (i === g.i ? "is-now" : undefined) : ok ? "is-ok" : "is-ng";
        return (
          <i key={q.id} className={cls}>
            {p !== null && <Pixels rows={ok ? MARU : BATSU} size={12} />}
          </i>
        );
      })}
    </span>
  );
}

function Confetti({ pieces }: { pieces: readonly Piece[] }) {
  return (
    <div className="hs-qz-confetti" aria-hidden="true">
      {pieces.map((p, k) => (
        <i
          key={k}
          style={
            {
              left: `${p.x}%`,
              width: p.w,
              height: p.h,
              background: DYES[p.c],
              animationDelay: `${p.d}ms`,
              animationDuration: `${p.t}ms`,
              "--sx": `${p.sx}px`,
              "--rot": `${p.rot}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** けっか（点・呼び名・［もう一回］・ふりかえり） */
function Result({ g, resRef, onAgain }: { g: Game; resRef: RefObject<HTMLDivElement | null>; onAgain: () => void }) {
  const total = g.qs.length;
  const score = scoreOf(g);
  const t = tierOf(score, total);
  const badge = g.prevPlays === 0 ? "はじめての 記録！" : score > g.prevBest ? "いちばんの点を こうしん！" : "";
  return (
    <div className="hs-qz-result">
      <div ref={resRef} className="hs-qz-rhead" tabIndex={-1}>
        <p className="hs-qz-score">
          <span className="sr-only">{`${total} 問中 ${score} 問 正解。`}</span>
          <span aria-hidden="true">
            <b>{score}</b>
            {` / ${total}`}
          </span>
        </p>
        <p className={t.rainbow ? "hs-qz-title is-rainbow" : t.color ? "hs-qz-title" : "hs-qz-title is-white"} style={t.color ? ({ "--c": t.color } as CSSProperties) : undefined}>
          <Sprite name="bandana" size={30} className="hs-qz-title-i" />
          <span>{t.name}</span>
        </p>
        <p className="hs-qz-msg">{t.msg}</p>
        {badge && <p className="hs-qz-best">{badge}</p>}
      </div>
      <button type="button" className="hm-btn hm-btn--main hs-qz-again" onClick={onAgain}>
        もう一回
      </button>
      <div className="hs-qz-review">
        <h3 className="hs-qz-review-h">ふりかえり</h3>
        <ol>
          {g.qs.map((q, i) => {
            const ok = isRight(g, i);
            const p = g.picks[i];
            return (
              <li key={q.id} className={ok ? "is-ok" : "is-ng"}>
                <Pixels rows={ok ? MARU : BATSU} size={22} className="hs-qz-rv-mark" />
                <span className="hs-qz-rv-t">
                  <span className="hs-qz-rv-q">
                    <span className="sr-only">{ok ? "正解。" : "まちがい。"}</span>
                    {`${i + 1}. ${nb(q.q)}`}
                  </span>
                  <span className="hs-qz-rv-a">{`答え：${nb(q.a[0])}`}</span>
                  {!ok && p !== null && <span className="hs-qz-rv-you">{`えらんだ答え：${nb(q.a[g.orders[i][p]])}`}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/* ───── クイズ ───── */

function Quiz() {
  const r = useRec();
  const found = !!useSaved().found.quiz;
  const [game, setGame] = useState<Game | null>(null);
  const [party, setParty] = useState<Piece[] | null>(null);
  const [live, setLive] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const qRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  /** 描いたあとに、フォーカスを移す所（はじめに描いたときは移さない） */
  const want = useRef<"q" | "next" | "res" | null>(null);

  const playing = game && !game.done ? game : null;
  const picked = playing ? playing.picks[playing.i] : null;
  const stepKey = game ? `${game.id}:${game.i}:${picked ?? "-"}:${game.done ? "r" : "p"}` : "start";

  useEffect(() => {
    const w = want.current;
    if (!w) return;
    want.current = null;
    const box = boxRef.current;
    const el = w === "q" ? qRef.current : w === "next" ? nextRef.current : resRef.current;
    if (!box || !el) return;
    el.focus({ preventScroll: true });
    const behavior: ScrollBehavior = reduceMotion() ? "auto" : "smooth";
    if (w === "next") {
      // 答えたあと：［つぎへ］が画面の下（下のメニューのうら）に切れていたら、見える所まで
      if (el.getBoundingClientRect().bottom > window.innerHeight - 76) el.scrollIntoView({ block: "nearest", behavior });
      return;
    }
    // つぎの問題・けっか：クイズの上が画面の上に切れていたら（または、ずっと下にあったら）、クイズの上を画面の上へ。
    // 問題のとき、クイズが画面に入りきらない高さなら、問いを上へ（スタジオより、問いと選択肢を見せる）
    const b = box.getBoundingClientRect();
    if (b.top >= 64 && b.top <= window.innerHeight * 0.6) return;
    const target = w === "res" || b.height <= window.innerHeight - 150 ? box : el;
    target.scrollIntoView({ block: "start", behavior });
  }, [stepKey]);

  const start = () => {
    primeAudio();
    const cur = getRec();
    const qs = pickSet(cur.seen);
    setGame({ id: newId(), qs, orders: qs.map(() => shuffle([0, 1, 2, 3])), picks: qs.map(() => null), i: 0, done: false, prevBest: cur.best, prevPlays: cur.plays });
    setParty(null);
    setLive("");
    want.current = "q";
    soundStart();
  };

  const choose = (j: number) => {
    if (!playing || playing.picks[playing.i] !== null) return;
    const g = playing;
    const q = g.qs[g.i];
    if (j < 0 || j >= g.orders[g.i].length) return;
    primeAudio();
    const ok = g.orders[g.i][j] === 0;
    setGame({ ...g, picks: g.picks.map((p, k) => (k === g.i ? j : p)) });
    markSeen(q.id);
    setLive(ok ? `${g.i + 1} 問め、正解！` : `${g.i + 1} 問め、ざんねん。正解は「${q.a[0]}」`);
    want.current = "next";
    if (ok) soundOk();
    else soundNg();
  };

  const next = () => {
    if (!playing || playing.picks[playing.i] === null) return;
    const g = playing;
    primeAudio();
    if (g.i + 1 < g.qs.length) {
      setGame({ ...g, i: g.i + 1 });
      setLive("");
      want.current = "q";
      return;
    }
    // さいごの問題のあと：けっか
    const total = g.qs.length;
    const score = scoreOf(g);
    const perfect = score >= total;
    markPlayed(score, total);
    setGame({ ...g, done: true });
    setLive(`けっか。${total} 問中 ${score} 問 正解。${tierOf(score, total).name}`);
    want.current = "res";
    fanfare(perfect);
    if (perfect && !reduceMotion()) setParty(makePieces());
    // ひみつ・きょうのおねがいは、けっかの画面が出てから（知らせが、とちゅうの選択肢にかぶらないように）
    window.setTimeout(() => {
      track("quiz", score);
      if (perfect) unlock("quiz");
    }, 800);
  };

  // クイズの中を選んでいるときだけ：数字キー 1〜4 でえらぶ・Enter で［つぎへ］（押しっぱなしで先へ進みすぎないように、くり返しは見ない）
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!playing || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    if (e.repeat) {
      if (e.key === "Enter") e.preventDefault();
      return;
    }
    const answered = playing.picks[playing.i] !== null;
    if (e.key === "Enter") {
      if (!answered) return;
      e.preventDefault();
      next();
      return;
    }
    if (e.key.length !== 1 || answered) return;
    const n = "1234".indexOf(e.key);
    if (n < 0 || n >= playing.orders[playing.i].length) return;
    e.preventDefault();
    choose(n);
  };

  const met = QUIZ.filter((q) => r.seen[q.id]).length;

  // スタジオ（しろのようすと、ふきだし）
  let studio: { mood: Mood; say: string; tint?: string | null; rainbow?: boolean };
  if (!game) studio = { mood: "talk", say: "あの日のこと、どれだけ おぼえてる？" };
  else if (game.done) {
    const sc = scoreOf(game);
    const t = tierOf(sc, game.qs.length);
    studio = { mood: sc / game.qs.length >= 0.6 ? "yay" : "talk", say: t.rainbow ? "ぜんぶ せいかい！" : "けっか はっぴょう！", tint: t.color, rainbow: t.rainbow };
  } else if (picked === null) studio = { mood: "talk", say: game.i + 1 === game.qs.length ? "さいごの もんだい！" : `だい ${game.i + 1} もん！` };
  else if (isRight(game, game.i)) studio = { mood: "yay", say: OK_SAY[game.i % OK_SAY.length] };
  else studio = { mood: "oops", say: NG_SAY[game.i % NG_SAY.length] };

  return (
    <div ref={boxRef} className="hs-qz-box" onKeyDown={onKey}>
      <Studio {...studio} k={stepKey} />
      <div className="hs-qz-paper">
        {!game && (
          <div className="hs-qz-start">
            <p className="hs-qz-intro">
              <span className="keep">{`ぜんぶで ${PER} 問。`}</span>
              <span className="keep">{"4 つの 中から、"}</span>
              <span className="keep">答えを えらんでね。</span>
            </p>
            <button type="button" className="hm-btn hm-btn--main hs-qz-go" onClick={start}>
              クイズを はじめる
            </button>
            {r.plays > 0 && (
              <ul className="hs-qz-stats">
                <li>
                  <span>いちばんの点</span>
                  <b>{r.best}</b>
                  <small>{` / ${PER}`}</small>
                </li>
                <li>
                  <span>あそんだ回数</span>
                  <b>{r.plays}</b>
                  <small>回</small>
                </li>
                <li>
                  <span>出てきた問題</span>
                  <b>{met}</b>
                  <small>{` / ${QUIZ.length}`}</small>
                </li>
              </ul>
            )}
            {found ? (
              <p className="hs-qz-tease is-found">
                <Sprite name="sparkle" size={22} className="hs-qz-spark" />
                <span className="keep">ひみつ「あの日マスター」、</span>
                <span className="keep">見つけました！</span>
              </p>
            ) : (
              <p className="hs-qz-tease">
                <span className="keep">{`${PER} 問 ぜんぶ 正解で、`}</span>
                <span className="keep">{"ひみつが 1 つ 見つかるよ。"}</span>
              </p>
            )}
          </div>
        )}

        {playing && (
          <div key={`${playing.id}:${playing.i}`} className="hs-qz-play">
            <div ref={qRef} className="hs-qz-qbox" tabIndex={-1}>
              <p className="hs-qz-qhead">
                <span className="hs-qz-no" aria-hidden="true">
                  {playing.i + 1}
                  <small>{` / ${playing.qs.length}`}</small>
                </span>
                <span className="sr-only">{`だい ${playing.i + 1} もん（ぜんぶで ${playing.qs.length} もん）。`}</span>
                <span className="hs-qz-tag">{TAG_NAME[playing.qs[playing.i].tag]}</span>
                <Lamps g={playing} />
              </p>
              <p className="hs-qz-q">{nb(playing.qs[playing.i].q)}</p>
            </div>
            <ol className="hs-qz-choices">
              {playing.orders[playing.i].map((a, j) => {
                const q = playing.qs[playing.i];
                const answered = picked !== null;
                const right = answered && a === 0;
                const wrong = answered && j === picked && a !== 0;
                const cls = ["hs-qz-choice", right && "is-right", wrong && "is-wrong", answered && !right && !wrong && "is-dim"].filter(Boolean).join(" ");
                return (
                  <li key={a}>
                    <button type="button" className={cls} aria-disabled={answered || undefined} onClick={() => choose(j)}>
                      <span className="hs-qz-num" aria-hidden="true">
                        {j + 1}
                      </span>
                      <span className="hs-qz-label">{nb(q.a[a])}</span>
                      {right && <Pixels rows={MARU} size={30} className="hs-qz-cmark" />}
                      {wrong && <Pixels rows={BATSU} size={30} className="hs-qz-cmark" />}
                      {right && <span className="sr-only">（正解）</span>}
                      {wrong && <span className="sr-only">（えらんだ答え）</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
            {picked !== null && (
              <div className={isRight(playing, playing.i) ? "hs-qz-after is-ok" : "hs-qz-after is-ng"}>
                <Pixels rows={isRight(playing, playing.i) ? MARU : BATSU} size={48} className="hs-qz-mark" />
                <p className="hs-qz-verdict">{isRight(playing, playing.i) ? "正解！" : "ざんねん…"}</p>
                <p className="hs-qz-why">{nb(playing.qs[playing.i].why)}</p>
                <button ref={nextRef} type="button" className="hm-btn hm-btn--main hs-qz-next" onClick={next}>
                  {playing.i + 1 === playing.qs.length ? "けっかを 見る" : "つぎへ"}
                </button>
              </div>
            )}
          </div>
        )}

        {game && game.done && <Result g={game} resRef={resRef} onAgain={start} />}
      </div>
      {party && <Confetti key={game?.id ?? 0} pieces={party} />}
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </div>
  );
}

export function SecretQuiz() {
  return (
    <section className="hm-sec hs-qz" aria-labelledby="hs-qz-h">
      <div className="hm-wrap">
        <h2 id="hs-qz-h" className="hm-h2 px-title">
          夢中万博
          <wbr />
          クイズ
        </h2>
        <p className="hm-lead">
          <span className="keep">あの日の エンカレ夢中万博から、</span>
          <span className="keep">{`1 回 ${PER} 問の クイズ。`}</span>{" "}
          <span className="keep">答えは ぜんぶ、</span>
          <span className="keep">このサイトの 中に あります。</span>
        </p>
        <Quiz />
        <div className="hs-qz-foot">
          <p className="hs-qz-keys">数字キーの 1〜4 で えらんで、Enter で つぎへ。</p>
          <SoundSwitch className="hs-qz-sound" />
        </div>
      </div>
    </section>
  );
}
