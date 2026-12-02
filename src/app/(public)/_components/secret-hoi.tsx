"use client";

/*
 * あっちむいてホイ（ひみつのホーム）。v0.43.0（2026-12-02 ユーザー「13 周目も足す」）
 * しろと じゃんけんをして、勝った人が「あっち、むいて、ホイ！」で 上・下・左・右の どれかを ゆびさす。負けた人は、同じときに どれかを向く。
 * 同じなら、さした人に 1 点。ちがえば、点は無しで また じゃんけん。先に 3 点で勝ち（1 分くらい）
 * - じゃんけん：手を押すと「じゃん、けん、ぽん！」。ぽん までは手をかえられる。あいこは「あい、こで、しょ！」
 * - ホイ：勝ち負けが決まったときから「ホイ！」までに 方向を選ぶ（ホイ までは かえられる）。選ばなかったら、かわりに でたらめに選んで、そう言う。
 *   選べなかった人には、次から少し ゆっくり言う（選べたら、だんだん もとの速さに）
 * - 左・右は、いつも 画面の左・右（しろの顔も ゆびも、あなたの顔も）。ふたりでの遊びは作らない（1 台では、押すところが あいてに見えてしまう）
 * - しろの手と方向は、ことばが始まるときに決める（あなたが選んだ方向を、ホイ の前に見ることはない）
 *   やさしい＝いつも目が 2 マス うごく・前と同じものを くり返しやすい・ゆっくり ／ ふつう＝でたらめ。ときどき目が 1 マスだけ うごく ／
 *   つよい＝でたらめ・目は うごかない・はやい。ふつう と つよい は、回が進むと 少しずつ はやくなる
 * - 記録はその端末だけ（localStorage の muchu-hoi。{ v: 1, wins: 勝った回数, streak: いまの連勝, best: いちばん長い連勝, level }）。負けると連勝は 0。
 *   とちゅうで やめても、連勝は そのまま。読めない・書けないブラウザでも遊べる
 * - 勝って、結果が出てから 0.6 秒後：きょうのおねがい track("hoi")。3 連勝なら、ひみつ「あっちむいて名人」unlock("hoi")
 * - 音（［音を出す］の人だけ）：3 拍の音と、勝ち負けの音
 * - 動かすのは拍ごとの setTimeout だけ（コマを回さない。手を選ぶのを待つあいだ・はじめる前は、タイマーも無い）。
 *   ほかのタブへ移った・台が見えなくなった・白紙の演出が始まった・［とめる］・Esc で止める。つづけると、その じゃんけん（ホイ）の はじめから
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { DYES } from "./secret-paint-engine";
import { playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-hoi.css";

/* ───── 押したとき・タイマーの中だけで呼ぶ道具（乱数・画面の設定・音） ───── */

const rand = () => Math.random();
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 音（［音を出す］の人だけ。n は ド＝0 からの半音）。tones は、gap 秒ずつ ずらして ならべる */
const tone = (n: number, kind: NoteKind, v: number, delay = 0) => {
  if (getSaved().sound) playNote({ n, kind, v }, undefined, undefined, delay);
};
const tones = (ns: readonly number[], kind: NoteKind, v: number, gap: number, delay = 0) => ns.forEach((n, i) => tone(n, kind, v, delay + i * gap));

/* ───── ドット絵（1 文字 1 マス。sprites.tsx の色の文字＋「1」＝はちまき。しろは白、あなたは CSS の color。c は しろの ほっぺ） ───── */

type Rows = readonly string[];
/** 重ねる小さな絵（左・上のマスと絵） */
type Part = readonly [number, number, Rows];
type Dir = "l" | "u" | "d" | "r";
type Hand = 0 | 1 | 2;
const DIRS: readonly Dir[] = ["l", "u", "d", "r"];
const HANDS: readonly Hand[] = [0, 1, 2];
const DIR_NAME: Record<Dir, string> = { l: "ひだり", u: "うえ", d: "した", r: "みぎ" };
const HAND_NAME = ["グー", "チョキ", "パー"] as const;

const flip = (rows: Rows): Rows => rows.map((r) => [...r].reverse().join(""));
/** 右へ 90 度まわす */
const turn = (rows: Rows): Rows => [...rows[0]].map((_, x) => rows.map((r) => r[x]).reverse().join(""));
const around = (up: Rows): Record<Dir, Rows> => ({ u: up, r: turn(up), d: turn(turn(up)), l: turn(turn(turn(up))) });
/** 同じ絵を、左右に 1 つずつ */
const two = (y: number, x1: number, x2: number, a: Rows, b: Rows = a): Part[] => [[x1, y, a], [x2, y, b]];
const fill = (n: number, r: string): Rows => Array<string>(n).fill(r);

const EYE: Rows = [".kk.", "kwkk", "kwkk", "kkkk", ".kk."];
const WINK: Rows = [".kk.", "k..k", "k..k"];
const KNOT: Rows = ["..kkk", ".k11k", "k111k", ".kk1k", "k11kk", "k1k..", ".k..."];
const ARM: Rows = [".kkk", "kwww", "kwww", ".kkk"];
const SMILE: Rows = ["k..k", ".kk."];
const OPEN: Rows = ["kkkk", "krrk", ".kk."];
const OH: Rows = [".kk.", "krrk", "krrk", ".kk."];
const CHEEKS = two(17, 7, 20, ["ccc", "ccc"]);
/** うで（左に描いて、右は鏡うつし）：ふつう・ばんざい */
const armsOf = (x: number, y: number, a: Rows) => two(y, x, 30 - x - a[0].length, a, flip(a));
const ARMS = armsOf(2, 17, ARM);
const BANZAI = armsOf(1, 14, ["kkk..", "kwwk.", "kwwwk", ".kwww", "..kkk"]);

/** 紙：上・左のはし、行ごとに細くするマス、かどの折れ目、下のかげの段。はちまき（左・右・上）・結び目・足 */
type Paper = { top?: number; l?: number; thin?: (y: number) => number; fold?: boolean; shade?: number; band?: readonly [number, number, number]; knot?: Part; legs?: readonly [number, number] };
/** 紙の子を 1 まい描く（30 × 30 マス。sprites.tsx の shiro と同じ形を、大きく） */
function kid({ top = 0, l = 5, thin = () => 0, fold = true, shade = 1, band = [4, 25, 6], knot = [0, band[2], KNOT], legs = [10, 18] }: Paper, parts: readonly Part[]): Rows {
  const r = 24;
  const g = Array.from({ length: 30 }, () => Array<string>(30).fill("."));
  const bar = (x0: number, x1: number, y: number, c: string) => g[y].fill(c, x0, x1 + 1);
  const put = ([x, y, art]: Part) => art.forEach((row, j) => [...row].forEach((c, i) => c !== "." && (g[y + j][x + i] = c)));
  for (let y = top; y <= 24; y++) {
    const k = thin(y);
    bar(l + k, r - k, y, y === top || y === 24 ? "k" : y > 23 - shade ? "l" : "w");
    two(y, l + k, r - k, ["k"]).forEach(put);
  }
  for (let i = 0; fold && i <= 4; i++) {
    bar(r - 4, r - 4 + i, top + i, i < 4 ? "l" : "k");
    bar(r - 3 + i, r, top + i, ".");
    two(top + i, r - 4, r - 4 + i, ["k"]).forEach(put);
  }
  const [x0, x1, by] = band;
  for (let i = 0; i < 4; i++) bar(x0, x1, by + i, i % 3 ? "1" : "k");
  for (let x = x0 + 3; x < x1; x += 5) g[by + 1][x] = "l";
  [...two(by + 1, x0, x1, ["k", "k"]), knot, ...two(25, ...legs, fill(4, "kk")), ...two(29, legs[0] - 1, legs[1], ["kkk"]), ...parts].forEach(put);
  return g.map((x) => x.join(""));
}
/** 前を向いた顔（dx・dy は目のずれ） */
const look = (dx: number, dy: number, mouth: Rows) => kid({}, [...ARMS, ...CHEEKS, ...two(11 + dy, 8 + dx, 18 + dx, EYE), [13, 18, mouth]]);
const RIGHT = kid({ l: 8, band: [7, 25, 6], knot: [2, 5, ["..kkkk", ".k111k", "k1111k", "k1kk1k", ".k.k1k", "...kk."]], legs: [12, 19] }, [
  [9, 1, fill(5, "ll")],
  [9, 10, fill(14, "ll")],
  [24, 14, ["kk.", "wwk", "wwk", "kk."]],
  [13, 17, ["ccc", "ccc"]],
  ...two(11, 15, 21, EYE, [".kk", "kwk", "kwk", "kkk", ".kk"]),
  [19, 19, SMILE],
]);
const FACES = {
  front: look(0, 0, SMILE),
  talk: look(0, 0, OPEN),
  smile: kid({}, [...ARMS, ...CHEEKS, ...two(13, 8, 18, WINK), [13, 18, OPEN]]),
  happy: kid({}, [...BANZAI, ...CHEEKS, ...two(13, 8, 18, WINK), [12, 17, ["kkkkkk", "krrrrk", ".krrk.", "..kk.."]]]),
  /** びっくり（あせ） */
  oh: kid({}, [...BANZAI, ...two(11, 7, 18, [".kkk.", "kwwwk", "kwkwk", "kwwwk", ".kkk."]), [13, 18, OH], [1, 0, ["..k.", ".ksk", "kssk", "kssk", ".kk."]]]),
  /** むむっ */
  mu: kid({}, [...ARMS, ...CHEEKS, ...two(11, 8, 18, ["kk..", "..kk", ".kkk", ".kkk"], ["..kk", "kk..", "kkk.", "kkk."]), [12, 19, [".kk.kk", "k..k.."]]]),
  /** おじぎ */
  bow: kid({ top: 9, thin: (y) => (y > 22 ? 2 : y > 19 ? 1 : 0), fold: false, band: [4, 25, 16] }, [[6, 10, fill(3, "l".repeat(18))], ...two(21, 10, 17, ["kkk"])]),
  l: flip(RIGHT),
  r: RIGHT,
  u: kid({ top: 2, thin: (y) => (y < 6 ? 1 : 0), fold: false, shade: 4, band: [6, 23, 2], knot: [2, 3, KNOT] }, [...armsOf(2, 16, ARM), ...two(11, 7, 20, ["ccc", "ccc"]), ...two(6, 7, 19, ["kwwk", "kwkk", "kkkk", "kkkk", ".kk."]), [13, 12, OH]]),
  d: kid({ top: 1, thin: (y) => (y > 21 ? 2 : y > 17 ? 1 : 0), band: [4, 25, 12] }, [...two(21, 7, 20, ["ccc"]), ...two(17, 9, 17, ["kkkk", "kkkk", "kwkk", ".kk."]), [14, 22, ["kk"]]]),
};
type Face = keyof typeof FACES;
const faceMap = (f: (rows: Rows) => Rows) => Object.fromEntries(Object.entries(FACES).map(([k, rows]) => [k, f(rows)])) as Record<Face, Rows>;
const white = (rows: Rows) => rows.map((r) => r.replace(/1/g, "w"));
const SHIRO = faceMap(white);
/** あなた（色のはちまきの紙の子） */
const YOU = faceMap((rows) => rows.map((r) => r.replace(/c/g, "l").replace(/1/g, "c")));
/** 目がうごいた しろ（1 マス＝ふつう・2 マス＝やさしい） */
const peekOf = (n: number): Record<Dir, Rows> => ({ l: white(look(-n, 0, OPEN)), r: white(look(n, 0, OPEN)), u: white(look(0, -n, OPEN)), d: white(look(0, n, OPEN)) });
const PEEK = { 1: peekOf(1), 2: peekOf(2) };

/** 手（17 × 17。行を / でつなぐ。下の 3 段は そでぐちのバンダナ＝CSS の color） */
const handOf = (art: string): Rows => [...art.split("/"), "....kccccccck....", "....kclccclck....", "....kkkkkkkkk...."];
const HAND_ART: Record<Hand, Rows> = {
  0: handOf("................./................./...kkkkkkkkkk..../..kwwkwwkwwkwk.../.kwwwkwwkwwkwwk../.kwwwkwwkwwkwwk../.kwwwkwwkwwkwwk../.kwwwkwwkwwkwwk../.kkkkkkkkkkkwwk../kwwwwwwwwwwkwwk../kwwwwwwwwwwkwwk../.kkkkkkkkkkwwlk../..kwwwwwwwwwlk.../...kkkkkkkkkk...."),
  1: handOf("..kk.......kk..../.kwwk.....kwwk.../.kwwk.....kwwk.../.kwwwk...kwwwk.../..kwwk...kwwk..../..kwwwk.kwwwk..../...kwwk.kwwk...../...kwwwkwwwkkkk../..kkwwwwwwkwwkwk./.kwwkwwwwwkwwkwk./.kwwwkkkwwkkkkwk./.kwwwwwwkwwwwwwk./..kwwwwwkwwwwlk../...kkkkkkkkkkk..."),
  2: handOf("........kk......./.....kkkwwkkk..../....kwwkwwkwwk.../....kwwkwwkwwkkk./....kwwkwwkwwkwwk/....kwwkwwkwwkwwk/.kk.kwwkwwkwwkwwk/kwwkkwwkwwkwwkwwk/kwwwkwwwwwwwwwwwk/.kwwwwwwwwwwwwwwk/..kwwwwwwwwwwwwlk/...kwwwwwwwwwwlk./....kwwwwwwwllk../....kkkkkkkkk...."),
};
/** ゆびさす手・矢印（4 つの向き） */
const POINT = around(handOf("......kkk......../.....kwwwk......./.....kwwwk......./.....kwwwk......./.....kwwwk......./.....kwwwk......./.....kwwwkkkkk.../..kkkkwwwkwwkwkk./.kwwkkwwwkwwkwwk./.kwwwkwwwkwwkwwk./.kwwwwwwwkkkkkkk./..kwwwwwwwwwwwk../...kwwwwwwwwwlk../....kkkkkkkkkk..."));
const ARROW = around([".....c.....", "....ccc....", "...ccccc...", "..ccccccc..", ".ccccccccc.", "ccccccccccc", ...fill(5, "....ccc....")]);

/* ───── むずかしさ・ことば ───── */

type LevelId = "easy" | "normal" | "hard";
/** beat：1 拍（ミリ秒）・min：回が進んだときの いちばん短い割合・hold：ぽん や ホイ のあと次まで・tell：目が うごく割合・shift：うごくマス・tellAt：「あっち」から何拍あと・habit：前と同じものを くり返す割合 */
type Level = { name: string; note: readonly [string, string]; beat: number; min: number; hold: number; tell: number; shift: 1 | 2; tellAt: number; habit: number };
const LEVELS: Record<LevelId, Level> = {
  easy: { name: "やさしい", note: ["目の うごきが", "ヒント"], beat: 620, min: 1, hold: 1100, tell: 1, shift: 2, tellAt: 0.5, habit: 0.4 },
  normal: { name: "ふつう", note: ["ヒントは", "ときどき"], beat: 500, min: 0.74, hold: 900, tell: 0.35, shift: 1, tellAt: 0.8, habit: 0 },
  hard: { name: "つよい", note: ["はやい！", "ヒントなし"], beat: 420, min: 0.74, hold: 750, tell: 0, shift: 1, tellAt: 1, habit: 0 },
};
const LEVEL_IDS: readonly LevelId[] = ["easy", "normal", "hard"];
const GOAL = 3;
/** この数だけ つづけて勝つと、ひみつ */
const MASTER = 3;
/** ことば（じゃんけん・あいこ・ホイ）と、その拍の音（ドからの半音） */
const WORDS = [["じゃん", "けん", "ぽん！"], ["あい", "こで", "しょ！"], ["あっち", "むいて", "ホイ！"]] as const;
const BEAT_N = [[0, 0, 7], [2, 2, 9], [4, 4, 12]] as const;
/** あいこのあと・さいごの 1 点のあと・つづきの前の間・もう一回を押せるまで・結果が出てから おねがいを数えるまで（ミリ秒） */
const MS = { aiko: 550, last: 1500, again: 700, arm: 900, reward: 600 };

/* ───── その端末だけの記録（localStorage の muchu-hoi） ───── */

type Rec = { v: 1; wins: number; streak: number; best: number; level: LevelId };
const KEY = "muchu-hoi";
const NO_REC: Rec = { v: 1, wins: 0, streak: 0, best: 0, level: "easy" };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const num = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n > 0 ? Math.min(99_999, n) : 0);

function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Record<keyof Rec, unknown>> | null;
    if (!o || typeof o !== "object") return NO_REC;
    const streak = num(o.streak);
    return { v: 1, wins: Math.max(num(o.wins), streak), streak, best: Math.max(num(o.best), streak), level: LEVEL_IDS.find((x) => x === o.level) ?? NO_REC.level };
  } catch {
    return NO_REC;
  }
}
function getRec(): Rec {
  if (recNow === null) recNow = readRec();
  return recNow;
}
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  recSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    recNow = readRec();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 遊びの中身（拍ごとに、画面に出すもの Snap を 1 つ作りかえる） ───── */

type Side = "you" | "shiro";
type Why = "stop" | "hidden" | "away" | "show";
/** ready＝手を待つ・janken＝じゃん、けん・shown＝ぽん のあと・hoi＝あっち、むいて・judge＝ホイ のあと */
type Phase = "idle" | "ready" | "janken" | "shown" | "hoi" | "judge" | "pause" | "over";
/** 台に出しているもの：fist＝2 人とも グー・hands＝じゃんけんの手・aim＝かまえ・point＝ゆびと顔 */
type Show = "start" | "fist" | "hands" | "aim" | "point" | "end";
const START = {
  phase: "idle" as Phase,
  show: "start" as Show,
  /** 何拍目（−1 は、言い始める前）・ことば（0 じゃんけん・1 あいこ・2 ホイ） */
  beat: -1,
  words: 2 as 0 | 1 | 2,
  level: "easy" as LevelId,
  color: 0,
  /** あなた・しろ */
  score: [0, 0] as readonly [number, number],
  hand: null as Hand | null,
  foe: null as Hand | null,
  /** じゃんけんに勝って、さす人（あいこは null） */
  lead: null as Side | null,
  dir: null as Dir | null,
  foeDir: null as Dir | null,
  /** 選ばなかったので、かわりに選んだ */
  auto: false,
  hit: false,
  /** あたり！・はずれ！・つられた！・セーフ！ */
  stamp: "",
  face: "happy" as Face,
  /** しろの目が うごいている方 */
  tell: null as Dir | null,
  /** しろの ふきだし・下の 1 行・読み上げ */
  bub: "あそぼ！",
  cap: "先に 3\u00a0点 とったら 勝ち！",
  said: "",
  why: "stop" as Why,
  res: null as { won: boolean; streak: number; newBest: boolean } | null,
  armed: true,
};
type Snap = typeof START;
const WHY: Record<Why, string> = { stop: "ひと休み。", hidden: "ほかの画面に移ったので、止めました。", away: "台が見えなくなったので、止めました。", show: "白紙の演出が始まったので、止めました。" };
const AIM: Record<Side, string> = { you: "しろが むく ほうを さそう！", shiro: "ゆびと ちがう ほうを むこう！" };
/** 選ばなかったとき（下の 1 行・読み上げ） */
const AUTO_CAP = "かわりに えらんだよ。";
const AUTO_SAID = "（えらばなかったので、かわりに えらびました）";
/** 時間が すすんでいる（止めるもの） */
const isTimed = (p: Phase) => p === "janken" || p === "shown" || p === "hoi" || p === "judge";

function createGame() {
  let s: Snap = START;
  /** 止めたときの 形 */
  let back: Snap | null = null;
  let round = 0;
  /** 選べなかった人への ゆっくり（1 がふつう） */
  let ease = 1;
  let rate = 1;
  let aiko = false;
  let foe: Hand = 0;
  let foeDir: Dir = "l";
  let lastFoe: Hand | null = null;
  let lastDir: Dir | null = null;
  let reward: (() => void) | null = null;
  let rewardT = 0;
  const forced: { hand?: Hand; dir?: Dir; tell?: boolean } = {};
  const subs = new Set<() => void>();
  const timers = new Set<number>();

  const set = (p: Partial<Snap>) => {
    // 同じ文が続いても、読み上げるように
    s = { ...s, ...p, ...(p.said && p.said === s.said ? { said: `${p.said}\u00a0` } : null) };
    for (const f of subs) f();
  };
  const later = (ms: number, f: () => void) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      f();
    }, ms * rate);
    timers.add(t);
  };
  const clear = () => {
    for (const t of timers) window.clearTimeout(t);
    timers.clear();
  };
  const lv = () => LEVELS[s.level];
  const beatMs = () => lv().beat * Math.max(lv().min, 1 - 0.03 * round) * ease;
  const beat = (i: 0 | 1 | 2) => {
    const n = BEAT_N[s.words][i];
    tone(n, i === 2 ? "bell" : "box", i === 2 ? 0.4 : 0.3);
    if (i === 2) tone(n + 12, "chip", 0.16);
  };
  const done = (score: readonly number[]) => Math.max(...score) >= GOAL;
  /** 勝って 0.6 秒たったら（とちゅうで ページを離れたら、すぐ）、おねがいと ひみつを数える */
  const giveReward = () => {
    window.clearTimeout(rewardT);
    const f = reward;
    reward = null;
    f?.();
  };
  /** 手を待つ */
  const ready = (p: Partial<Snap>) => set({ phase: "ready", hand: null, ...p });

  function janken(hand: Hand | null) {
    clear();
    if (!aiko) round++;
    foe = forced.hand ?? (lastFoe !== null && rand() < lv().habit ? lastFoe : pick(HANDS));
    lastFoe = foe;
    const ms = beatMs();
    set({ phase: "janken", show: "fist", words: aiko ? 1 : 0, beat: 0, hand, foe: null, lead: null, dir: null, foeDir: null, auto: false, hit: false, stamp: "", face: "talk", bub: "", cap: aiko ? "あい、こで…" : "じゃん、けん…" });
    beat(0);
    later(ms, () => {
      set({ beat: 1 });
      beat(1);
    });
    later(ms * 2, pon);
  }

  function pon() {
    const auto = s.hand === null;
    const hand = s.hand ?? pick(HANDS);
    // 0 あいこ・1 負け・2 勝ち（グー 0・チョキ 1・パー 2）
    const r = (hand - foe + 3) % 3;
    const lead: Side | null = r === 0 ? null : r === 2 ? "you" : "shiro";
    const text = lead ? `${lead === "you" ? "あなた" : "しろ"}の 勝ち！ ${AIM[lead]}` : "あいこ！ もういちど！";
    beat(2);
    if (lead) tones(lead === "you" ? [12, 16, 19] : [4, 0], lead === "you" ? "chip" : "pluck", 0.26, 0.09, 0.2);
    else tones([7, 7], "pop", 0.26, 0.12, 0.2);
    aiko = !lead;
    const said = `${WORDS[s.words].join("、")} しろは ${HAND_NAME[foe]}、あなたは ${HAND_NAME[hand]}${auto ? AUTO_SAID : ""}。${text}`;
    set({ phase: "shown", show: "hands", beat: 2, hand, foe, lead, auto, face: lead === "you" ? "mu" : lead ? "smile" : "talk", bub: lead === "you" ? "まけた！" : lead ? "かった！" : "あいこ！", cap: (auto ? AUTO_CAP : "") + text, said });
    if (lead) later(lv().hold, () => hoi(0));
    else later(MS.aiko, () => ready({ hand: s.hand, bub: "もう\nいちど！" }));
  }

  /** あっち、むいて…（wait は、言い始めるまで） */
  function hoi(wait: number) {
    clear();
    foeDir = forced.dir ?? (lastDir && rand() < lv().habit ? lastDir : pick(DIRS));
    lastDir = foeDir;
    const tell = forced.tell ?? rand() < lv().tell;
    const ms = beatMs();
    const lead = s.lead ?? "you";
    set({ phase: "hoi", show: "aim", words: 2, beat: -1, face: "talk", tell: null, bub: ease > 1.2 ? "ゆっくり\nいくね" : lead === "you" ? "どっち？" : "いくよ！", cap: AIM[lead] });
    const say = (i: 0 | 1) => {
      set({ beat: i });
      beat(i);
    };
    if (wait) later(wait, () => say(0));
    else say(0);
    if (tell) later(wait + ms * lv().tellAt, () => set({ tell: foeDir }));
    later(wait + ms, () => say(1));
    later(wait + ms * 2, point);
  }

  function point() {
    const auto = s.dir === null;
    const dir = s.dir ?? pick(DIRS);
    const hit = dir === foeDir;
    const you = s.lead === "you";
    const score: [number, number] = [s.score[0] + (hit && you ? 1 : 0), s.score[1] + (hit && !you ? 1 : 0)];
    ease = auto ? Math.min(1.9, ease + 0.3) : Math.max(1, ease - 0.15);
    const stamp = you ? (hit ? "あたり！" : "はずれ！") : hit ? "つられた！" : "セーフ！";
    const cap = `${auto ? AUTO_CAP : ""}${stamp} ${hit ? `${you ? "あなた" : "しろ"}に 1\u00a0点` : you ? `しろは ${DIR_NAME[foeDir]}` : "よけたね"}`;
    beat(2);
    if (you) tones(hit ? [7, 12, 16, 19] : [0, -3], hit ? "box" : "pluck", 0.32, 0.08, 0.22);
    else tones(hit ? [4, 0, -5] : [12, 14], hit ? "pluck" : "chip", 0.28, 0.11, 0.22);
    const a = `あなたは ${DIR_NAME[dir]}を ${you ? "さした" : "むいた"}${auto ? AUTO_SAID : ""}。`;
    const b = `しろは ${DIR_NAME[foeDir]}を ${you ? "むいた" : "さした"}。`;
    const said = `${WORDS[2].join("、")} ${you ? a + b : b + a}${stamp} あなた ${score[0]}\u00a0点、しろ ${score[1]}\u00a0点。`;
    set({ phase: "judge", show: "point", beat: 2, dir, foeDir, auto, hit, stamp, score, tell: null, face: you ? foeDir : "talk", bub: "", cap, said });
    aiko = false;
    if (done(score)) later(MS.last, finish);
    else later(lv().hold * 0.75, after);
  }

  /** ホイ のあとの ひとこと。つぎの手を待つ */
  function after() {
    const you = s.lead === "you";
    const [a, b] = s.score;
    const next = a === GOAL - 1 && b === GOAL - 1 ? "つぎの 1\u00a0点で きまる！" : a === GOAL - 1 ? "あと 1\u00a0点で 勝ち！" : b === GOAL - 1 ? "しろは あと 1\u00a0点！" : "つぎの じゃんけん！";
    const cap = `${next} 手を えらんでね`;
    ready({ face: s.hit ? (you ? "oh" : "happy") : you ? "happy" : "mu", bub: s.hit ? (you ? "やられた！" : "やったー！") : you ? "へへーん！" : "おしい！", cap, said: cap });
  }

  function finish() {
    const won = s.score[0] > s.score[1];
    const r = getRec();
    const streak = won ? r.streak + 1 : 0;
    saveRec({ ...r, wins: r.wins + (won ? 1 : 0), streak, best: Math.max(r.best, streak) });
    if (won) {
      tones(SCALE, "chip", 0.26, 0.07);
      tones([0, 4, 7, 12], "box", 0.32, 0, 0.62);
    } else tones([-5, -8, -12], "pluck", 0.28, 0.16);
    const cap = won ? "しろは「まいりました」と おじぎ" : s.score[0] === GOAL - 1 ? "おしい！ もう一回 しょうぶ！" : "また ちょうせんしてね";
    const said = `${won ? "あなた" : "しろ"}の 勝ち！ ${s.score[0]} 対 ${s.score[1]}。${streak > 1 ? `${streak}\u00a0連勝！ ` : ""}${cap}。`;
    set({ phase: "over", show: "end", face: won ? "bow" : "happy", bub: won ? "まいり\nました！" : "また\nあそぼ！", res: { won, streak, newBest: streak > r.best }, armed: false, cap, said });
    later(MS.arm, () => set({ armed: true }));
    if (!won) return;
    giveReward();
    reward = () => {
      track("hoi");
      if (streak >= MASTER) unlock("hoi");
    };
    rewardT = window.setTimeout(giveReward, MS.reward);
  }

  return {
    get: () => s,
    subscribe(f: () => void) {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    /** 始める（もう一回も）。はちまきの色は、勝つたびに かわる */
    start(level: LevelId) {
      if (s.phase !== "idle" && !(s.phase === "over" && s.armed)) return false;
      clear();
      round = 0;
      ease = 1;
      aiko = false;
      const cap = "さいしょは グー！ 手を えらんでね";
      set({ ...START, level, color: getRec().wins % DYES.length, phase: "ready", show: "fist", words: 0, face: "talk", bub: "さいしょは\nグー！", cap, said: `はじまるよ。${cap}（キーは 1・2・3。方向は 矢印）` });
      tones([0, 4, 7], "box", 0.3, 0.1);
      return true;
    },
    /** 手を選ぶ（null は、選ばないで言い始める）。now は、押したとき（はなす前）：言っているあいだだけ */
    hand(h: Hand | null, now = false) {
      if (s.phase === "janken" && h !== null) {
        set({ hand: h });
        return true;
      }
      if (now || s.phase !== "ready") return false;
      janken(h);
      return true;
    },
    dir(d: Dir) {
      if (!((s.phase === "shown" && s.lead) || s.phase === "hoi")) return false;
      set({ dir: d });
      return true;
    },
    pause(why: Why) {
      if (!isTimed(s.phase) && !(why === "stop" && s.phase === "ready")) return;
      clear();
      back = s;
      set({ phase: "pause", why, face: "front", tell: null, bub: "ひと休み", cap: WHY[why], said: `${WHY[why]}［つづける］で、つづきから あそべます。` });
    },
    resume() {
      const b = back;
      if (s.phase !== "pause" || !b) return;
      back = null;
      set({ ...b, tell: null, said: "つづきから はじめます。" });
      if (b.phase === "janken") ready({ beat: -1, bub: aiko ? "もう\nいちど！" : "いくよ！", cap: "つづきから！ 手を えらんでね" });
      else if (b.phase === "shown" && !b.lead) ready({ hand: b.hand, bub: "もう\nいちど！" });
      else if (b.phase === "hoi" || b.phase === "shown") {
        set({ dir: null });
        hoi(MS.again);
      } else if (b.phase === "judge") {
        if (done(b.score)) finish();
        else after();
      }
    },
    quit() {
      clear();
      back = null;
      set({ ...START, said: "やめました。［はじめる］で、また あそべます。" });
    },
    destroy() {
      clear();
      giveReward();
    },
    /** 確かめる用（手元の画面だけ） */
    dev: {
      peek: () => ({ ...s, plan: [foe, foeDir], round, ease, aiko, timers: timers.size, beatMs: beatMs() }),
      force: (f: { hand?: Hand; dir?: Dir; tell?: boolean }) => Object.assign(forced, f),
      speed(k: number) {
        rate = k > 0 ? 1 / k : 1;
      },
      score: (a: number, b: number) => set({ score: [a, b] }),
    },
  };
}

/* ───── 画面 ───── */

const ARROW_KEYS: Record<string, Dir> = { ArrowLeft: "l", ArrowUp: "u", ArrowDown: "d", ArrowRight: "r" };
const keyHand = (e: ReactKeyboardEvent): Hand | null => {
  const m = /^(?:Digit|Numpad)([123])$/.exec(e.code) ?? /^([123])$/.exec(e.key);
  return m ? HANDS[Number(m[1]) - 1] : null;
};
/** 遊び方の図（はじめる前。絵と その色が 2 つ、ことばが 2 つ） */
const HOW: readonly (readonly [Rows, string, Rows, string, string, string])[] = [
  [HAND_ART[0], "#ffffff", HAND_ART[2], DYES[0], "まずは", "じゃんけん！"],
  [POINT.r, DYES[0], SHIRO.r, "#f7a9c9", "勝ったら ゆびさす。", "おなじなら 1\u00a0点"],
  [POINT.r, "#ffffff", YOU.l, DYES[0], "負けたら、ちがう", "ほうを むこう"],
];

/** 名前と、とった点（3 まいの バンダナ） */
function Who({ name, n, color }: { name: string; n: number; color: string }) {
  return (
    <p className="hs-ah-who">
      <span>{name}</span>
      <span className="hs-ah-marks" style={{ color }} aria-hidden="true">
        {Array.from({ length: GOAL }, (_, i) => (
          <i key={i} className={i < n ? "is-on" : undefined}>
            <Sprite name="bandana" size={20} />
          </i>
        ))}
      </span>
      <span className="sr-only">{`${n}\u00a0点`}</span>
    </p>
  );
}

export function SecretHoi() {
  const rec = useRec();
  const [game] = useState(createGame);
  const g = useSyncExternalStore(game.subscribe, game.get, game.get);
  const playRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const { phase, show, lead, res } = g;

  // 止める：ほかのタブ・アプリへ移った・台が 4 分の 3 より多くかくれた・白紙の演出が始まった
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onVis = () => {
      if (document.hidden) game.pause("hidden");
    };
    const off = on((e) => {
      if (e.type === "play") game.pause("show");
    });
    const onSeen: IntersectionObserverCallback = (es) => {
      if (es[es.length - 1].intersectionRatio < 0.25) game.pause("away");
    };
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(onSeen, { threshold: [0, 0.25, 0.6] });
    io?.observe(stage);
    document.addEventListener("visibilitychange", onVis);
    // 確かめる用（手元の画面だけ。本番には入れない）
    const wnd = window as unknown as Record<string, unknown>;
    if (process.env.NODE_ENV !== "production") wnd.__muchuHoi = game.dev;
    return () => {
      off();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      if (process.env.NODE_ENV !== "production") delete wnd.__muchuHoi;
      game.destroy();
    };
  }, [game]);

  // 札が出たら（押していた手・矢印のボタンは かくれるので）、ここを選んでいる人には、札のボタンを選んでおく
  useLayoutEffect(() => {
    if ((phase === "pause" || phase === "over") && playRef.current?.contains(document.activeElement)) goRef.current?.focus({ preventScroll: true });
  }, [phase]);

  /** 始める（もう一回も）。音の用意は、押したこのときに。キーで遊べるように台を選んで、（札がボタンにかわってから）下のボタンまで見えるように */
  const begin = (level: LevelId = rec.level) => {
    primeAudio();
    const el = playRef.current;
    if (!game.start(level) || !el) return;
    el.focus({ preventScroll: true });
    window.requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      if (r.top < 60 || r.bottom > window.innerHeight - 64) el.scrollIntoView({ block: r.height > window.innerHeight - 130 ? "end" : "nearest", behavior: calm() ? "auto" : "smooth" });
    });
  };
  /** 手を選んで、じゃんけん。台が かくれているときは、見えるところへ動かす */
  const throwHand = (h: Hand | null) => {
    const r = stageRef.current?.getBoundingClientRect();
    if (r && (r.top < -r.height * 0.4 || r.bottom > window.innerHeight + r.height * 0.4)) stageRef.current?.scrollIntoView({ block: "nearest" });
    return game.hand(h);
  };
  const goOn = () => {
    primeAudio();
    game.resume();
    playRef.current?.focus({ preventScroll: true });
  };
  const quit = () => {
    game.quit();
    playRef.current?.focus({ preventScroll: true });
  };
  const pickLevel = (level: LevelId) => saveRec({ ...getRec(), level });

  const inMatch = phase === "ready" || isTimed(phase);
  const handOn = phase === "ready" || phase === "janken";
  const dirOn = (phase === "shown" && lead !== null) || phase === "hoi";

  /* 手・方向のボタン：言っているあいだは、押したとき（はなす前）に選ぶ */
  const down = (e: ReactPointerEvent<HTMLButtonElement>, f: () => boolean) => {
    const el = e.currentTarget;
    delete el.dataset.done;
    if (e.isPrimary && e.button === 0 && f()) el.dataset.done = "1";
  };
  const click = (e: ReactMouseEvent<HTMLButtonElement>, f: () => boolean) => {
    const did = e.detail !== 0 && e.currentTarget.dataset.done === "1";
    delete e.currentTarget.dataset.done;
    primeAudio();
    if (!did) f();
  };

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") {
      if (!inMatch && phase !== "pause") return;
      e.preventDefault();
      if (phase === "pause") quit();
      else game.pause("stop");
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      // 押せるボタンの上では、そのボタンにまかせる
      const b = (e.target as HTMLElement).closest("button");
      if (b && b.getAttribute("aria-disabled") !== "true") return;
      e.preventDefault();
      if (e.repeat) return;
      primeAudio();
      if (phase === "idle" || phase === "over") begin();
      else if (phase === "pause") goOn();
      else throwHand(null);
      return;
    }
    const h = keyHand(e);
    const d = ARROW_KEYS[e.key];
    if (!inMatch || (h === null && !d)) return;
    // 矢印でページが動かない・1〜3 で 白いバンダナが鳴らないように
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    primeAudio();
    if (h !== null) throwHand(h);
    else game.dir(d);
  };

  const you = lead === "you";
  const dye = DYES[phase === "idle" ? rec.wins % DYES.length : g.color];
  const hands = show === "hands";
  const points = show === "point";
  const beating = phase === "janken" || (phase === "hoi" && g.beat >= 0);
  const opened = phase === "shown" || phase === "judge";
  const aimed = phase === "judge" ? (you ? g.dir : g.foeDir) : null;
  const locked = inMatch || phase === "pause";
  const level = locked ? g.level : rec.level;
  /** 結果の札の、もう 1 つのボタン（勝ったら つぎの むずかしさ・負けたら やさしい） */
  const nextLv = !res || rec.level !== g.level ? undefined : res.won ? LEVEL_IDS[LEVEL_IDS.indexOf(g.level) + 1] : LEVEL_IDS.find((x) => x === "easy" && g.level !== x);

  // しろの手（左下）：はじめは手をふる。じゃんけんの手・ゆび。向く番のときは、顔で答えるので出さない
  let foeArt: Rows | null = HAND_ART[0];
  if (show === "start") foeArt = HAND_ART[2];
  else if (show === "end") foeArt = res?.won ? null : HAND_ART[1];
  else if (hands && g.foe !== null) foeArt = HAND_ART[g.foe];
  else if ((show === "aim" || points) && you) foeArt = null;
  else if (points && g.foeDir) foeArt = POINT[g.foeDir];
  // あなた（右下）：じゃんけんの手・ゆび。向く番のときは、あなたの顔（ホイ のあとは、よろこぶ・びっくり）
  const isFace = show === "start" || show === "end" || (!you && (show === "aim" || points));
  let youArt: Rows = HAND_ART[0];
  if (isFace) youArt = YOU[points ? (phase === "judge" ? (g.dir ?? "front") : g.hit ? "oh" : "happy") : show === "end" && res?.won ? "happy" : "front"];
  else if (hands && g.hand !== null) youArt = HAND_ART[g.hand];
  else if (points && g.dir) youArt = POINT[g.dir];
  const word = (h: Hand | null, d: Dir | null) => (hands && h !== null ? HAND_NAME[h] : points && d ? DIR_NAME[d] : "");
  const foeWord = word(g.foe, g.foeDir);
  const youWord = word(g.hand, g.dir);
  /** 拍ごとに はねる・ひらく動き（k がかわるたびに、動きを始めから） */
  const move = (bob: boolean) => (bob && beating ? " is-bob" : opened ? " is-pop" : "");
  const k = `${phase}${g.beat}`;

  return (
    <section className="hm-sec hs-ah" aria-labelledby="hs-ah-h">
      <div className="hm-wrap">
        <h2 id="hs-ah-h" className="hm-h2 px-title">
          あっちむいてホイ
        </h2>
        <p className="hm-lead">
          <span className="keep">じゃんけんで 勝ったら、</span>
          <span className="keep">「あっち むいて ホイ！」で ゆびさそう。</span>
          <span className="keep">{"しろが おなじ ほうを むいたら 1\u00a0点！"}</span>
        </p>

        <div className="hs-ah-game">
          <div className="hs-ah-seg" role="group" aria-label="むずかしさ">
            {LEVEL_IDS.map((id) => (
              <button key={id} type="button" aria-pressed={level === id} disabled={locked} onClick={() => pickLevel(id)}>
                <span>{LEVELS[id].name}</span>
                <small>
                  <span className="keep">{LEVELS[id].note[0]}</span>
                  <span className="keep">{LEVELS[id].note[1]}</span>
                </small>
              </button>
            ))}
          </div>

          <div ref={playRef} className="hs-ah-play" tabIndex={-1} role="group" aria-label="あっちむいてホイの台" onKeyDown={onKey}>
            <div className="hs-ah-box">
              <div className="hs-ah-hud">
                <Who name="しろ" n={g.score[1]} color="#ffffff" />
                <button type="button" className="hs-ah-stop" disabled={!inMatch} onClick={() => game.pause("stop")}>
                  とめる
                </button>
                <Who name="あなた" n={g.score[0]} color={dye} />
              </div>

              <div ref={stageRef} className={points && you && g.hit ? "hs-ah-stage is-hit" : "hs-ah-stage"} aria-hidden="true">
                {res ? (
                  <p className="hs-ah-title px-title">{res.won ? "あなたの 勝ち！" : "しろの 勝ち！"}</p>
                ) : (
                  <p className={show === "start" ? "hs-ah-chant is-rest" : "hs-ah-chant"}>
                    {WORDS[g.words].map((w, i) => (
                      <span key={i} className={i > g.beat ? undefined : i === g.beat ? "is-now" : "is-on"}>
                        {w}
                      </span>
                    ))}
                  </p>
                )}
                {aimed && (
                  <span className="hs-ah-aim" data-d={aimed} style={{ color: you ? dye : "#ffffff" }}>
                    <Pixels rows={ARROW[aimed]} size={44} />
                    <Pixels rows={ARROW[aimed]} size={44} />
                  </span>
                )}
                <div className={`hs-ah-shiro is-${g.face}`}>
                  <span key={k} className={`hs-ah-move${move(true)}`}>
                    <Pixels rows={g.tell ? PEEK[LEVELS[g.level].shift][g.tell] : SHIRO[g.face]} size={180} />
                  </span>
                </div>
                {g.bub && (
                  <p key={g.bub} className="hs-ah-bub">
                    {g.bub}
                  </p>
                )}
                {(foeArt || foeWord) && (
                  <div className="hs-ah-slot is-l" data-tell={!you && g.tell ? g.tell : undefined}>
                    {foeArt && (
                      <span key={k} className={`hs-ah-hand${move(true)}${hands && lead === "shiro" ? " is-win" : ""}`}>
                        <Pixels rows={foeArt} size={80} />
                      </span>
                    )}
                    {foeWord && <b>{foeWord}</b>}
                    <small>しろ</small>
                  </div>
                )}
                <div className="hs-ah-slot is-r" style={{ color: dye }}>
                  <span key={`${k}${isFace}`} className={`hs-ah-hand${isFace ? " is-face" : ""}${move(!isFace)}${hands && you ? " is-win" : ""}`}>
                    <Pixels rows={youArt} size={90} />
                  </span>
                  {youWord && (
                    <b>
                      {youWord}
                      {g.auto && <i>おまかせ</i>}
                    </b>
                  )}
                  <small>あなた</small>
                </div>
                {points && (
                  <p key={g.stamp} className={g.hit === you ? "hs-ah-stamp is-good" : "hs-ah-stamp"}>
                    {g.stamp}
                  </p>
                )}
                {res?.won && (
                  <span className="hs-ah-conf">
                    {DYES.map((c) => (
                      <i key={c} style={{ background: c }} />
                    ))}
                  </span>
                )}
              </div>
            </div>

            <p className="hs-ah-cap">{g.cap}</p>

            {/* 下の台：手と矢印のボタン。はじめる前・ひと休み・結果のときは、札を重ねる */}
            <div className="hs-ah-deck">
              {phase !== "idle" && (
                <div className={inMatch ? "hs-ah-pads" : "hs-ah-pads is-off"} inert={!inMatch}>
                  <div className={handOn ? "hs-ah-pad is-hand is-on" : "hs-ah-pad is-hand"} role="group" aria-label="じゃんけんの 手">
                    {HANDS.map((h) => (
                      <button key={h} type="button" aria-disabled={!handOn} aria-pressed={(phase === "janken" || phase === "shown") && g.hand === h} onPointerDown={(e) => down(e, () => game.hand(h, true))} onClick={(e) => click(e, () => throwHand(h))}>
                        <Pixels rows={HAND_ART[h]} size={51} style={{ color: dye }} />
                        <span>{HAND_NAME[h]}</span>
                        <kbd aria-hidden="true">{h + 1}</kbd>
                      </button>
                    ))}
                  </div>
                  <div className={dirOn ? "hs-ah-pad is-dir is-on" : "hs-ah-pad is-dir"} role="group" aria-label={lead === "shiro" ? "むく ほう" : "ゆびさす ほう"}>
                    {DIRS.map((d) => (
                      <button key={d} type="button" aria-disabled={!dirOn} aria-pressed={(dirOn || phase === "judge") && g.dir === d} onPointerDown={(e) => down(e, () => game.dir(d))} onClick={(e) => click(e, () => game.dir(d))}>
                        <Pixels rows={ARROW[d]} size={33} />
                        <span>{DIR_NAME[d]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!inMatch && (
                <div className="hs-ah-panel">
                  {res && (
                    <p className="hs-ah-tags">
                      {res.won ? <span className="hs-ah-tag is-gold">{res.streak > 1 ? `${res.streak}\u00a0連勝！` : "まず 1\u00a0勝！"}</span> : <span className="hs-ah-tag">{`しろ ${g.score[1]} − ${g.score[0]} あなた`}</span>}
                      {res.won && g.score[1] === 0 && <span className="hs-ah-tag">かんぺき！</span>}
                      {res.newBest && res.streak > 1 && <span className="hs-ah-tag">新記録！</span>}
                      {res.streak >= MASTER && <span className="hs-ah-tag is-rainbow">あっちむいて名人！</span>}
                      {res.won && res.streak < MASTER && <span className="hs-ah-tag">{`${MASTER}\u00a0連勝まで あと ${MASTER - res.streak}\u00a0回`}</span>}
                    </p>
                  )}
                  <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-ah-go" aria-disabled={!g.armed} onClick={() => (phase === "pause" ? goOn() : begin())}>
                    {phase !== "over" && <span aria-hidden="true">▶</span>}
                    {phase === "over" ? "もう一回" : phase === "pause" ? "つづける" : "はじめる"}
                  </button>
                  {phase === "pause" && (
                    <button type="button" className="hm-btn" onClick={quit}>
                      やめる
                    </button>
                  )}
                  {nextLv && (
                    <button
                      type="button"
                      className="hm-btn"
                      aria-disabled={!g.armed}
                      onClick={() => {
                        if (!g.armed) return;
                        pickLevel(nextLv);
                        begin(nextLv);
                      }}
                    >
                      {res?.won ? `つぎは「${LEVELS[nextLv].name}」` : `「${LEVELS[nextLv].name}」で あそぶ`}
                    </button>
                  )}
                  {phase === "idle" && (
                    <ul className="hs-ah-how">
                      {HOW.map(([a, ac, b, bc, t1, t2]) => (
                        <li key={t1}>
                          <span className="hs-ah-how-i">
                            <Pixels rows={a} size={34} style={{ color: ac }} />
                            <Pixels rows={b} size={b.length > 17 ? 45 : 34} style={{ color: bc }} />
                          </span>
                          <span>
                            <span className="keep">{t1}</span>
                            <span className="keep">{t2}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <p className="sr-only" aria-live="polite">
              {g.said}
            </p>
          </div>

          <ul className="hs-ah-rec" aria-label="記録">
            <li>
              いまの 連勝 <b>{rec.streak}</b>
            </li>
            <li>
              さいこう <b>{rec.best}</b>
            </li>
            <li>
              勝った回数 <b>{rec.wins}</b>
            </li>
          </ul>
          <div className="hs-ah-bar">
            <SoundSwitch />
          </div>
          <p className="hs-ah-keys">キーボードでも あそべます（1・2・3 で グー・チョキ・パー、矢印キーで 方向、Enter か スペースで すすむ、Esc で とめる）</p>
        </div>
      </div>
    </section>
  );
}
