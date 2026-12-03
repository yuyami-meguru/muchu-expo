"use client";

/*
 * 夢中リズム（ひみつのホーム。v0.35.0）。上から落ちてくる音が、下の線に重なったときに押す、やさしい音楽ゲーム。
 * 2026-11-30 ユーザー「5 周目も足す」（「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」の 5 周目）
 * - 列は 4 つ。曲ごとに、白いバンダナの 8 色から 4 色（＝4 つの音。左ほど低い音）を使う。3 つの曲で、8 色ぜんぶが出る
 * - 曲は 3 つ（このページのために作った、ハ長調の明るい短い曲）：
 *   かんたん「白からはじまる」（ゆっくり・2 つ同時の音なし）・ふつう「夢中のマーチ」・むずかしい「にじいろパレード」（はやい・2 つ同時の音がある）
 * - ［スタート］で、3・2・1 と数えてから始まる。押した時刻と、音が線に重なる時刻の差で決める：
 *   ぴったり ±70 ミリ秒・いいね ±130・おしい ±190。押さずに通りすぎたらミス（コンボが 0 にもどる）
 * - ［音を出す］がオンなら、うまく押したとき、その列の音が鳴る（あなたが押した音で、曲が鳴る）。うしろで、低い伴奏も小さく鳴る。
 *   近くに音がないときに押しても鳴らない。遊んでいないときにボタンを押すと、その音が鳴る（ためし弾き）
 * - 押すのは、下の 4 つのボタン（落ちてくる列を、そのまま押してもよい）。パソコンはキーボードの D・F・J・K（1・2・3・4 でも）
 * - 30 コンボで、ひみつ「リズム名人」（secret-found.ts の rhythm）。ベストスコアは、むずかしさごとに、その端末だけに残す
 *   （localStorage の muchu-rhythm。残せないブラウザでも遊べる。記録が残らないだけ）
 * - 止める：［やめる］・ほかのタブやアプリへ移ったとき・遊ぶ所から大きくはなれたとき・白紙の演出が始まったとき
 * - 軽くするため、落ちてくる音は canvas に描く。React で描き直すのは、始める・止める・結果・10 コンボごとだけ。
 *   点数とコンボは、その文字だけを書きかえる
 * - 動きを減らす設定でも遊べる（自分で始めたときだけ動く）。はじける光・ゆれ・紙ふぶきは出さない
 * - v0.36.0（2026-11-30 ユーザー「6 周目も足す」）：4 つ目の「じぶんの曲」。上のオルゴール（secret-musicbox.tsx）で作った曲が、そのまま譜面になる。
 *   オルゴールに 8 こ以上ならべると選べる（それまでは押せない形で、オルゴールへ行くボタンを出す）。
 *   曲は、選んだとき・［スタート］を押したときのオルゴールから読む（作り方は makeMine）。さいごまで遊ぶと、ひみつ「自分の曲で」（mysong）。
 *   ベストは muchu-rhythm の mine に、どの曲の記録か（mineSong）といっしょに残し、同じ曲のときだけくらべる
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Pixels, Sprite } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { rgba, SCALE } from "./opening/util";
import { goTo } from "./secret-later-core";
import { currentBoxForRhythm, MINE_AT, RHYTHM_MINE_EVENT, RHYTHM_PLAY_EVENT, useBoxForRhythm, type BoxForRhythm } from "./secret-musicbox";
import { DYES } from "./secret-paint-engine";
import { audioReady, playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-rhythm.css";

/** 3 つの曲（むずかしさ）と、じぶんの曲（オルゴールで作った曲。2026-11-30「6 周目も足す」） */
type Level = Builtin | "mine";
type Builtin = "easy" | "normal" | "hard";
const LEVEL_IDS: readonly Builtin[] = ["easy", "normal", "hard"];

/** 音の名前（SCALE・DYES と同じ番号。8 つ目は高いド） */
const NAMES = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
/** 読み上げる名前 */
const SAY = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "高いド"] as const;
/** 白い字のほうが読みやすい色（赤・青） */
const DEEP = [true, false, false, false, false, true, false, false] as const;
/** パソコンのキー（左の列から） */
const KEYS = ["D", "F", "J", "K"] as const;

/* ───── 曲 ───── */

/** 遊ぶ曲（3 つの曲と、じぶんの曲に共通） */
type Tune = {
  /** むずかしさの名前 */
  name: string;
  /** 曲の名前 */
  title: string;
  /** はやさのことば */
  speed: string;
  /** 音が、上から線まで落ちてくる時間（ミリ秒。長いほどゆっくり） */
  fall: number;
  /** 4 つの列の音（SCALE・DYES の番号。左ほど低い）。じぶんの曲は、その列でいちばん多く使った音 */
  set: readonly [number, number, number, number];
  /** じぶんの曲だけ：オルゴールの曲の形（送るリンクと同じ。同じ曲のときだけ、ベストをくらべる） */
  code?: string;
};

/** このページのために作った 3 つの曲 */
type Song = Tune & {
  /** 1 分間の拍の数 */
  bpm: number;
  /** 伴奏をマーチのように「ズン・チャ」にする */
  pah: boolean;
  bars: readonly string[];
  chords: readonly string[];
};

/*
 * 曲（このページのために作った）。bars の 1 つが 1 小節で、8 分音符 8 つぶん。
 * c d e f g a b は ド レ ミ ファ ソ ラ シ、C は高いド、「-」は休み（または前の音をのばす）、「g+C」は 2 つ同時。
 * chords は伴奏の和音（1 小節に 1 つか、前半・後半の 2 つ）。伴奏は、低い音を 2 拍ごとに 1 つ鳴らすだけ
 */
const SONGS: Record<Builtin, Song> = {
  // ド・レ・ミ・ソ（赤・オレンジ・黄・水色）。4 分音符が中心。33 こ
  easy: {
    name: "かんたん",
    title: "白からはじまる",
    speed: "ゆっくり",
    bpm: 96,
    fall: 2000,
    set: [0, 1, 2, 4],
    pah: false,
    bars: [
      "c - e - g - - -",
      "g - e - d - - -",
      "c - e - g - g -",
      "e - d - - - - -",
      "c d e - e - - -",
      "d e d - g - - -",
      "e - g - e - c -",
      "d - - - g - - -",
      "g - e - d - e -",
      "g - d - c - - -",
    ],
    chords: ["C", "G", "C", "G", "Am", "G", "C", "G", "C", "G C"],
  },
  // ド・ミ・ファ・ソ（赤・黄・緑・水色）。8 分音符の行進。44 こ
  normal: {
    name: "ふつう",
    title: "夢中のマーチ",
    speed: "ふつう",
    bpm: 112,
    fall: 1650,
    set: [0, 2, 3, 4],
    pah: true,
    bars: [
      "c e g - g - e -",
      "f - e - c - - -",
      "c e g - g - f -",
      "e - f - g - - -",
      "g f e - f e c -",
      "e - f - g - - -",
      "g - e - f - c -",
      "f - - - e - - -",
      "g - g - e g - -",
      "f - e - g - - -",
      "c e g - f - g -",
      "c - - - - - - -",
    ],
    chords: ["C", "F C", "C", "C G", "C F", "C G", "C F", "G C", "C", "F G", "C G", "C"],
  },
  // ソ・ラ・シ・高いド（水色・青・紫・ピンク）。かけ上がる音と、2 つ同時の音（4 か所）。48 こ
  hard: {
    name: "むずかしい",
    title: "にじいろパレード",
    speed: "はやい",
    bpm: 128,
    fall: 1350,
    set: [4, 5, 6, 7],
    pah: true,
    bars: [
      "g a b C - - g -",
      "a b C - g+b - - -",
      "g a b C - - - -",
      "C b a - g - - -",
      "g - g a - a b -",
      "C - b - a - - -",
      "b - a - g - - -",
      "g+C - - - - - - -",
      "a C a C b - a -",
      "g - b - a - - -",
      "g a b C - - a+C -",
      "g+C - - - - - - -",
    ],
    chords: ["C", "F G", "C", "F G", "C", "F", "G", "C", "F", "G", "C F", "C"],
  },
};

/**
 * 落ちてくる音。p はその音（SCALE・DYES の番号。色と名前）、m は押したときに鳴らす音（1 << 番号 を合わせたもの。
 * じぶんの曲で、同じ列の 2 つの音が同時のときは 2 つ。2026-11-30「6 周目も足す」）
 */
type ChartNote = { t: number; lane: number; chord: boolean; p: number; m: number };
type Backing = { t: number; n: number; kind: NoteKind; v: number };
/** 曲を、時刻（ミリ秒。1 小節目の 1 拍目が 0）の並びにしたもの。end を過ぎたら結果を出す。lead は［スタート］から 0 までの時間 */
type Chart = { beat: number; notes: readonly ChartNote[]; backing: readonly Backing[]; end: number; lead: number };

const LETTERS = "cdefgabC";
/** 伴奏の低い音（ド＝C5 から何半音か。鳴るのは、その 1 オクターブ下が中心） */
const ROOTS: Record<string, number> = { C: -12, F: -7, G: -5, Am: -3 };

function makeChart(s: Song): Chart {
  const beat = 60000 / s.bpm;
  const notes: ChartNote[] = [];
  s.bars.forEach((bar, b) =>
    bar
      .trim()
      .split(/\s+/)
      .forEach((tok, k) => {
        if (tok === "-") return;
        const lanes = tok.split("+").map((x) => s.set.indexOf(LETTERS.indexOf(x)));
        for (const lane of lanes) if (lane >= 0) notes.push({ t: (b * 4 + k / 2) * beat, lane, chord: lanes.length > 1, p: s.set[lane], m: 1 << s.set[lane] });
      }),
  );
  notes.sort((a, z) => a.t - z.t || a.lane - z.lane);
  const last = notes.length ? notes[notes.length - 1].t : 0;
  const backing: Backing[] = [];
  // 3・2・1（数えるたびに、ぽん。1 は少し高く）
  [12, 12, 19].forEach((n, i) => backing.push({ t: (i - 3) * beat, n, kind: "pop", v: 0.3 }));
  s.chords.forEach((c, b) => {
    const [a, z = a] = c.split(" ");
    [a, z].forEach((ch, h) => {
      const root = ROOTS[ch];
      const t = (b * 4 + h * 2) * beat;
      if (root === undefined || t > last) return;
      backing.push({ t, n: root, kind: "pluck", v: 0.34 });
      // マーチの「ズン・チャ」：あいだの拍に、1 オクターブ上を小さく（最後の音のあとは鳴らさない）
      if (s.pah && t + beat < last) backing.push({ t: t + beat, n: root + 12, kind: "pluck", v: 0.17 });
    });
  });
  // 終わりの和音（ドミソ）
  [0, 4, 7].forEach((n) => backing.push({ t: last, n, kind: "bell", v: 0.15 }));
  backing.sort((a, z) => a.t - z.t);
  // 1 拍おいてから 3・2・1、そのあとが 1 小節目
  return { beat, notes, backing, end: last + 1400, lead: 4 * beat };
}

const CHARTS: Record<Builtin, Chart> = { easy: makeChart(SONGS.easy), normal: makeChart(SONGS.normal), hard: makeChart(SONGS.hard) };

/* ───── じぶんの曲（2026-11-30 ユーザー「6 周目も足す」。上のオルゴールで作った曲で遊ぶ） ───── */

/** 落ちてくる時間（ふつうと同じ） */
const MINE_FALL = SONGS.normal.fall;
/** オルゴールの 16 拍を、何回くり返すか（1 回だけだと短いので 2 回） */
const MINE_LOOPS = 2;

/** いちばん低い音（m は 1 << 番号 を合わせたもの。0 ではないこと） */
function lowest(m: number) {
  let r = 0;
  while (!((m >> r) & 1)) r++;
  return r;
}

/**
 * オルゴールの曲を、譜面にする。
 * - オルゴールの 1 拍（マス 1 列）ずつ、オルゴールのはやさ（1 拍 ゆっくり 340・ふつう 250・はやい 180 ミリ秒）で進む。16 拍を 2 回くり返して終わる
 * - 列は音の高さで 4 つに分ける：ド・レ → 1 列目、ミ・ファ → 2、ソ・ラ → 3、シ・高いド → 4
 * - 列の色は、その列の 2 つの音のうち、多く使ったほうの色（同じ数なら低い音）。落ちてくる音は、その音の色と名前。押すと、その音が鳴る
 * - 同じ拍で、同じ列に 2 つ（ドとレ など）：1 つの音にする（色は列の色。押すと 2 つとも鳴る）
 * - 同じ拍で、ちがう列：2 つ同時の音。3 列以上のときは、いちばん低い列と高い列だけ（まん中の列の音は、伴奏で小さく鳴らす）
 * - 伴奏：4 拍ごとに、その拍に音があれば、いちばん低い音を 1 オクターブ下で小さく。3・2・1 と拍の線は、オルゴールの 2 拍を 1 拍として数える
 */
function makeMine(b: BoxForRhythm): { tune: Tune; chart: Chart } {
  const n = b.steps.length;
  const used = Array.from({ length: 8 }, (_, r) => b.steps.filter((m) => (m >> r) & 1).length);
  const main = (l: number) => (used[l * 2 + 1] > used[l * 2] ? l * 2 + 1 : l * 2);
  const set = [main(0), main(1), main(2), main(3)] as const;
  const notes: ChartNote[] = [];
  const backing: Backing[] = [];
  for (let k = 0; k < n * MINE_LOOPS; k++) {
    const m = b.steps[k % n] & 255;
    if (!m) continue;
    const t = k * b.ms;
    const lanes = [0, 1, 2, 3].filter((l) => (m >> (l * 2)) & 3);
    const keep = lanes.length > 2 ? [lanes[0], lanes[lanes.length - 1]] : lanes;
    for (const l of lanes) {
      const two = (m >> (l * 2)) & 3;
      if (keep.includes(l)) notes.push({ t, lane: l, chord: keep.length > 1, p: two === 3 ? set[l] : l * 2 + (two >> 1), m: two << (l * 2) });
      else for (const r of [l * 2, l * 2 + 1]) if ((m >> r) & 1) backing.push({ t, n: SCALE[r], kind: "box", v: 0.3 });
    }
    if (k % 4 === 0) backing.push({ t, n: SCALE[lowest(m)] - 12, kind: "pluck", v: 0.3 });
  }
  const beat = b.ms * 2;
  const last = notes.length ? notes[notes.length - 1].t : 0;
  [12, 12, 19].forEach((x, i) => backing.push({ t: (i - 3) * beat, n: x, kind: "pop", v: 0.3 }));
  [0, 4, 7].forEach((x) => backing.push({ t: last, n: x, kind: "bell", v: 0.15 }));
  backing.sort((a, z) => a.t - z.t);
  return {
    tune: { name: "じぶんの曲", title: "オルゴールで作った曲", speed: b.speed, fall: MINE_FALL, set, code: b.code },
    // はやい曲でも、はじめの音が上から落ちてくるのが見えるように、始めるまでを少し長めに
    chart: { beat, notes, backing, end: last + 1400, lead: Math.max(4 * beat, MINE_FALL + 400) },
  };
}

/** 同じ曲なら、作り直さない（遊ぶ所と、画面の札で同じものを使う） */
let mineMemo: { code: string; tune: Tune; chart: Chart } | null = null;
function mineOf(b: BoxForRhythm) {
  if (mineMemo?.code !== b.code) mineMemo = { code: b.code, ...makeMine(b) };
  return mineMemo;
}

/** 曲と譜面。じぶんの曲は、オルゴールの曲から作る（box を渡さなければ、いまのオルゴールを読む） */
function songOf(l: Level, box?: BoxForRhythm): { tune: Tune; chart: Chart } {
  return l === "mine" ? mineOf(box ?? currentBoxForRhythm()) : { tune: SONGS[l], chart: CHARTS[l] };
}

/** オルゴールの小さな絵（木の箱と、上のねじ。箱の前は、色の音がならんだ紙） */
const BOX_ICON = [
  ".......kk.kk.",
  "......kyykyyk",
  ".......kkkkk.",
  ".........k...",
  "kkkkkkkkkkkkk",
  "kttttttttttTk",
  "kkkkkkkkkkkkk",
  "ktwwwwwwwwwtk",
  "ktwrwwwwpwwtk",
  "ktwwwywwwwstk",
  "ktwwwwwgwwwtk",
  "kttttttttttTk",
  "kkkkkkkkkkkkk",
] as const;

/*
 * ───── その端末だけの記録（localStorage の muchu-rhythm。{ easy: ベストスコア, … }） ─────
 * じぶんの曲は { mine: ベストスコア, mineSong: その曲の形 }。曲が変わったら、前の曲の記録とはくらべない（2026-11-30「6 周目も足す」）
 */

const BEST_KEY = "muchu-rhythm";
type Best = Partial<Record<Level, number>> & { mineSong?: string };
const NO_BEST: Best = {};
let bestNow: Best | null = null;
const bestSubs = new Set<() => void>();

const isScore = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

function readBest(): Best {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return NO_BEST;
    const o = v as Record<string, unknown>;
    const out: Best = {};
    for (const l of LEVEL_IDS) if (isScore(o[l])) out[l] = o[l];
    if (isScore(o.mine) && typeof o.mineSong === "string") {
      out.mine = o.mine;
      out.mineSong = o.mineSong;
    }
    return out;
  } catch {
    return NO_BEST;
  }
}

function getBest(): Best {
  if (bestNow === null) bestNow = readBest();
  return bestNow;
}

function saveBest(next: Best) {
  bestNow = next;
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of bestSubs) f();
}

function subscribeBest(f: () => void) {
  bestSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === BEST_KEY) {
      bestNow = readBest();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    bestSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useBest = () => useSyncExternalStore(subscribeBest, getBest, () => NO_BEST);

/* ───── 決め方・点数・ことば ───── */

/** 決める幅（ミリ秒）：ぴったり・いいね・おしい */
const WIN = [70, 130, 190] as const;
/** ミスにするまで、少し待つ（押した合図が、描く時刻より少しおくれて届くことがあるため） */
const GRACE = 40;
/** 1 つの音の点（ぴったり・いいね・おしい・ミス）。このほかに、コンボ × 5 点（100 コンボまで） */
const POINTS = [300, 200, 100, 0] as const;
const WORDS = ["ぴったり！", "いいね！", "おしい", "ミス"] as const;
/** 結果の表の見出し */
const COUNT_NAMES = ["ぴったり", "いいね", "おしい", "ミス"] as const;
/** 伴奏を先に予約しておく長さ（ミリ秒。タイマーが少しおくれても、音の間がずれないように） */
const AHEAD = 120;

type Why = "stop" | "hidden" | "away" | "show";
const WHY: Record<Why, string> = {
  stop: "とちゅうでやめました。",
  hidden: "ほかの画面に移ったので、止めました。",
  away: "遊ぶ所が見えなくなったので、止めました。",
  show: "白紙の演出が始まったので、止めました。",
};

type Result = {
  level: Level;
  score: number;
  counts: readonly [number, number, number, number];
  total: number;
  maxCombo: number;
  /** できた割合（ぴったり 1・いいね 0.7・おしい 0.4 として） */
  acc: number;
  prev?: number;
  better: boolean;
};

const fmt = (n: number) => n.toLocaleString("ja-JP");

/** やさしい言い方の評価 */
const rankOf = (acc: number) => (acc >= 0.9 ? "すばらしい！" : acc >= 0.7 ? "よくできました" : acc >= 0.45 ? "いい調子！" : "もう一度ちょうせん！");

function resultText(r: Result) {
  const tag = r.counts[0] === r.total ? "パーフェクト！" : r.counts[3] === 0 ? "フルコンボ！" : "";
  const best = r.prev === undefined ? "はじめての記録です。" : r.better ? "ベスト更新です！" : `ベストは ${fmt(r.prev)}。`;
  return `${rankOf(r.acc)} スコア ${fmt(r.score)}。ぴったり ${r.counts[0]}、いいね ${r.counts[1]}、おしい ${r.counts[2]}、ミス ${r.counts[3]}。最大コンボ ${r.maxCombo}。${tag}${best}`;
}

/** 結果のファンファーレ（音を出す設定のとき） */
function fanfare(r: Result) {
  const d = 0.3;
  if (r.acc >= 0.7) {
    [0, 4, 7, 12].forEach((n, k) => playNote({ n, kind: "box", v: 0.42 }, undefined, undefined, d + k * 0.11));
    [12, 16, 19].forEach((n) => playNote({ n, kind: "bell", v: 0.28 }, undefined, undefined, d + 0.5));
  } else {
    [0, 4, 7].forEach((n, k) => playNote({ n, kind: "box", v: 0.36 }, undefined, undefined, d + k * 0.14));
  }
  if (r.better && r.prev !== undefined) [19, 24].forEach((n, k) => playNote({ n, kind: "chip", v: 0.2 }, undefined, undefined, d + 0.85 + k * 0.1));
}

/* ───── 押したとき・タイマーの中だけで呼ぶ道具（乱数・画面の設定） ───── */

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** パソコンのキー → 列（D F J K と 1 2 3 4。日本語入力のときも、キーの場所で見る） */
const KEY_CODES: Record<string, number> = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3, Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };
const KEY_CHARS = ["d1", "f2", "j3", "k4"];
function keyLane(e: KeyboardEvent) {
  const c = KEY_CODES[e.code];
  if (c !== undefined) return c;
  const k = e.key.length === 1 ? e.key.toLowerCase() : "";
  return k ? KEY_CHARS.findIndex((s) => s.includes(k)) : -1;
}

/** ドット絵の四角（角を 1 段けずる。ページの .px-box と同じ形） */
function pxRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number) {
  c.beginPath();
  c.moveTo(x + n, y);
  c.lineTo(x + w - n, y);
  c.lineTo(x + w - n, y + n);
  c.lineTo(x + w, y + n);
  c.lineTo(x + w, y + h - n);
  c.lineTo(x + w - n, y + h - n);
  c.lineTo(x + w - n, y + h);
  c.lineTo(x + n, y + h);
  c.lineTo(x + n, y + h - n);
  c.lineTo(x, y + h - n);
  c.lineTo(x, y + n);
  c.lineTo(x + n, y + n);
  c.closePath();
}

/* ───── 遊びの中身（canvas に描く。部品が動き出したときに 1 つ作る） ───── */

/** j：-1 未判定（このあと来る音）・0 ぴったり・1 いいね・2 おしい・3 ミス。at は決めた時刻（描く用） */
type Live = ChartNote & { j: number; at: number };
const fresh = (c: Chart): Live[] => c.notes.map((n) => ({ ...n, j: -1, at: 0 }));

type Bit = { x: number; y: number; vx: number; vy: number; s: number; c: string; r: number; vr: number };
type Fx =
  | { k: "ring"; t: number; lane: number }
  | { k: "bits"; t: number; bits: Bit[] }
  | { k: "word"; t: number; lane: number; j: number }
  | { k: "mile"; t: number; text: string }
  | { k: "conf"; t: number; bits: Bit[] };

type Colors = { dark: boolean; surface: string; surface2: string; ink: string; line: string; words: readonly string[]; edge: string; miss: string; font: string };

/** 色はページの色（ダークモードで変わる）から読む */
function readColors(cv: HTMLCanvasElement, dark: boolean): Colors {
  const cs = getComputedStyle(cv);
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  return {
    dark,
    surface: v("--surface", "#ffffff"),
    surface2: v("--surface-2", "#e4f3fd"),
    ink: v("--ink", "#1f2547"),
    line: v("--line", "#9fcdee"),
    words: [v("--date", "#4c3ec9"), v("--primary", "#1d6b41"), v("--ink-2", "#434a74"), v("--ink-3", "#565d86")],
    edge: "#1f2547",
    miss: dark ? "#56628a" : "#aab2c8",
    font: cs.fontFamily || "sans-serif",
  };
}

type Hooks = {
  /** 始まった・止まった（why）・終わった（r） */
  phase(p: "idle" | "play" | "result", r?: Result, why?: Why): void;
  /** 読み上げる文 */
  say(text: string): void;
};

type Game = {
  setLevel(l: Level): void;
  start(l: Level): void;
  stop(why: Why): void;
  /** 列を押した（at は押した時刻。イベントの timeStamp） */
  tap(lane: number, at: number): void;
  /** 押したまま（key は指・キーごとの名前）。ボタンを押しこんだ形にする */
  hold(key: string, lane: number, down: boolean): void;
  releaseAll(): void;
  running(): boolean;
  /** 確かめる用（手元の画面だけ） */
  peek(): unknown;
  destroy(): void;
};

function createGame(cv: HTMLCanvasElement, el: { score: HTMLElement; combo: HTMLElement; pads: HTMLElement }, hooks: Hooks): Game {
  const ctx = cv.getContext("2d");
  /** 動かない絵（列の地・線・受け口）は、大きさや色が変わったときだけ描いておく */
  const bg = document.createElement("canvas");
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  let col = readColors(cv, mqDark.matches);
  let W = 0;
  let H = 0;
  let dpr = 1;
  let laneW = 0;
  let padX = 0;
  let noteW = 0;
  let noteH = 20;
  let hitY = 0;
  let rainbow: CanvasGradient | null = null;
  let level: Level = "easy";
  let song: Tune = SONGS.easy;
  let chart = CHARTS.easy;
  let notes = fresh(chart);
  let mode: "idle" | "play" | "result" = "idle";
  /** 1 小節目の 1 拍目の時刻（performance.now の時計） */
  let t0 = 0;
  let raf = 0;
  let pump = 0;
  /** 次に予約する伴奏 */
  let bIdx = 0;
  /** 未判定の音のうち、いちばん前（ここより前は、ぜんぶ判定ずみ） */
  let missIdx = 0;
  /** 描くのは、ここから */
  let drawFrom = 0;
  let combo = 0;
  let maxCombo = 0;
  let score = 0;
  let counts: [number, number, number, number] = [0, 0, 0, 0];
  let got30 = false;
  /** 最後の音まで決まった（「フィニッシュ！」を出した） */
  let ended = false;
  let still = reducedMotion();
  const fx: Fx[] = [];
  /** 列を押した時刻（受け口が光る） */
  const flash = [-1e9, -1e9, -1e9, -1e9];
  const holds = new Map<string, number>();

  const laneColor = (i: number) => DYES[song.set[i]];
  const isHeld = (lane: number) => {
    for (const v of holds.values()) if (v === lane) return true;
    return false;
  };
  /** 線からの高さ：音の時刻 t が、いま（曲の中の時刻 sn）からどれだけ先か */
  const yOf = (t: number, sn: number) => hitY - ((t - sn) / song.fall) * (hitY + noteH);
  const idleAt = () => (chart.notes[0]?.t ?? 0) - song.fall * 0.5;

  function paintBg() {
    bg.width = cv.width;
    bg.height = cv.height;
    const g = bg.getContext("2d");
    if (!g || !W) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = col.surface;
    g.fillRect(0, 0, W, H);
    // 列の地（その列の色を、うすく）
    g.globalAlpha = col.dark ? 0.13 : 0.11;
    for (let i = 0; i < 4; i++) {
      g.fillStyle = laneColor(i);
      g.fillRect(i * laneW, 0, laneW, H);
    }
    // 線の下（通りすぎた所）は、少しこく
    g.globalAlpha = col.dark ? 0.55 : 0.7;
    g.fillStyle = col.surface2;
    g.fillRect(0, hitY, W, H - hitY);
    g.globalAlpha = 1;
    // 列のさかい（点線）
    g.strokeStyle = col.line;
    g.lineWidth = 2;
    g.setLineDash([6, 6]);
    for (let i = 1; i < 4; i++) {
      const x = Math.round(i * laneW);
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
    }
    g.setLineDash([]);
    // 線（ここに重なったら押す）
    g.fillStyle = col.ink;
    g.fillRect(0, hitY - 2, W, 4);
    // 受け口（音と同じ形のわく。その列の色）
    for (let i = 0; i < 4; i++) {
      pxRect(g, Math.round(i * laneW + padX), hitY - noteH / 2, noteW, noteH, 3);
      g.fillStyle = col.surface;
      g.fill();
      g.globalAlpha = col.dark ? 0.5 : 0.35;
      g.fillStyle = laneColor(i);
      g.fill();
      g.globalAlpha = 1;
      g.lineWidth = 3;
      g.strokeStyle = col.ink;
      g.stroke();
    }
  }

  function layout() {
    const r = cv.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return;
    W = r.width;
    H = r.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    laneW = W / 4;
    padX = Math.max(5, Math.round(laneW * 0.09));
    noteW = Math.round(laneW - padX * 2);
    noteH = Math.round(Math.min(28, Math.max(18, laneW * 0.27)));
    hitY = Math.round(H - noteH / 2 - 16);
    if (ctx) {
      const g = ctx.createLinearGradient(0, 0, W, 0);
      DYES.forEach((c, i) => g.addColorStop(i / (DYES.length - 1), c));
      rainbow = g;
    }
    paintBg();
    draw(performance.now());
  }

  /** 音を 1 つ描く（p はその音の番号。色と名前。3 つの曲では、列の音と同じ） */
  function drawNote(c: CanvasRenderingContext2D, lane: number, y: number, gray: boolean, p: number) {
    const x = Math.round(lane * laneW + padX);
    const top = Math.round(y - noteH / 2);
    pxRect(c, x, top, noteW, noteH, 3);
    c.fillStyle = gray ? col.miss : DYES[p];
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = col.edge;
    c.stroke();
    if (gray) return;
    // 左上に光、下にかげ（オルゴールのマスと同じ）
    c.fillStyle = "rgba(255,255,255,0.75)";
    c.fillRect(x + 5, top + 4, 6, 3);
    c.fillStyle = "rgba(0,0,0,0.16)";
    c.fillRect(x + 4, top + noteH - 6, noteW - 8, 3);
    // 音の名前（音が大きいときだけ。ドットの字がにじまない 16px で）
    if (noteH >= 24 && noteW >= 48) {
      c.font = `16px ${col.font}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = DEEP[p] ? "#ffffff" : "#1f2547";
      c.fillText(NAMES[p], x + noteW / 2, top + noteH / 2 + 1);
    }
  }

  function draw(now: number) {
    if (!ctx || !W) return;
    const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.drawImage(bg, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sn = mode === "play" ? now - t0 : mode === "idle" ? idleAt() : chart.end;
    const b = chart.beat;

    // 拍の線（いっしょに流れてくる。小節のはじめは太く）
    if (mode !== "result") {
      c.fillStyle = col.line;
      const k0 = Math.max(-3, Math.ceil((sn - 200) / b));
      const k1 = Math.floor(Math.min(sn + song.fall, chart.end) / b);
      for (let k = k0; k <= k1; k++) {
        const y = Math.round(yOf(k * b, sn));
        if (y < 7 || y > hitY - 4) continue;
        const bar = k % 4 === 0;
        c.globalAlpha = bar ? 0.95 : 0.5;
        c.fillRect(0, bar ? y - 1 : y, W, bar ? 2 : 1);
      }
      c.globalAlpha = 1;
    }

    // 曲の進み具合（いちばん上。8 色）
    if (mode !== "idle") {
      c.globalAlpha = 0.4;
      c.fillStyle = col.line;
      c.fillRect(0, 0, W, 5);
      c.globalAlpha = 1;
      if (rainbow) {
        c.fillStyle = rainbow;
        c.fillRect(0, 0, W * Math.min(1, Math.max(0, sn / (chart.end - 1000))), 5);
      }
    }

    // 押した列：受け口がその色で光る（動きを減らす設定でなければ、光の柱も）
    for (let i = 0; i < 4; i++) {
      const age = now - flash[i];
      let a = isHeld(i) ? 0.5 : 0;
      if (age < 200) a = Math.max(a, 0.9 * (1 - age / 200));
      if (a <= 0.01) continue;
      const lc = laneColor(i);
      if (!still) {
        const top = hitY - H * 0.55;
        const g = c.createLinearGradient(0, hitY, 0, top);
        g.addColorStop(0, rgba(lc, 0.4 * a));
        g.addColorStop(1, rgba(lc, 0));
        c.fillStyle = g;
        c.fillRect(i * laneW + 3, top, laneW - 6, hitY - top);
      }
      pxRect(c, Math.round(i * laneW + padX), hitY - noteH / 2, noteW, noteH, 3);
      c.globalAlpha = a;
      c.fillStyle = lc;
      c.fill();
      c.globalAlpha = 1;
      c.lineWidth = 3;
      c.strokeStyle = col.ink;
      c.stroke();
    }

    // 落ちてくる音
    if (mode !== "result") {
      while (drawFrom < notes.length) {
        const n = notes[drawFrom];
        if (n.j < 0 || (n.j === 3 && now - n.at < 700)) break;
        drawFrom++;
      }
      // 2 つ同時の音は、横の棒でつなぐ（音より先に描く）
      let prev: Live | null = null;
      for (let i = drawFrom; i < notes.length; i++) {
        const n = notes[i];
        if (n.t - sn > song.fall) break;
        if (prev && n.chord && prev.chord && prev.t === n.t && n.j < 0 && prev.j < 0) {
          const y = Math.round(yOf(n.t, sn));
          const x1 = Math.round((prev.lane + 0.5) * laneW);
          const x2 = Math.round((n.lane + 0.5) * laneW);
          c.fillStyle = col.edge;
          c.fillRect(x1, y - 3, x2 - x1, 6);
          c.fillStyle = "#ffffff";
          c.fillRect(x1, y - 1, x2 - x1, 2);
        }
        prev = n;
      }
      for (let i = drawFrom; i < notes.length; i++) {
        const n = notes[i];
        if (n.t - sn > song.fall) break;
        if (n.j >= 0 && n.j < 3) continue;
        const y = yOf(n.t, sn);
        if (y > H + noteH) continue;
        if (n.j === 3) {
          // ミスした音は、灰色になって下へ消える
          c.globalAlpha = Math.max(0, 0.6 * (1 - (now - n.at) / 700));
          drawNote(c, n.lane, y, true, n.p);
          c.globalAlpha = 1;
        } else drawNote(c, n.lane, y, false, n.p);
      }
    }

    // はじける光・ことば・コンボ・紙ふぶき
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = now - f.t;
      if (f.k === "ring") {
        const p = age / 280;
        if (p >= 1) {
          fx.splice(i, 1);
          continue;
        }
        const w = noteW * (1 + 0.45 * p);
        const h = noteH * (1 + 1.4 * p);
        c.globalAlpha = 1 - p;
        pxRect(c, (f.lane + 0.5) * laneW - w / 2, hitY - h / 2, w, h, 3);
        c.lineWidth = 3;
        c.strokeStyle = laneColor(f.lane);
        c.stroke();
        c.globalAlpha = 1;
      } else if (f.k === "bits") {
        if (age >= 560) {
          fx.splice(i, 1);
          continue;
        }
        const s = age / 1000;
        c.globalAlpha = 1 - (age / 560) ** 2;
        for (const p of f.bits) {
          const x = Math.round(p.x + p.vx * s - p.s / 2);
          const y = Math.round(p.y + p.vy * s + 450 * s * s - p.s / 2);
          c.fillStyle = col.edge;
          c.fillRect(x - 1, y - 1, p.s + 2, p.s + 2);
          c.fillStyle = p.c;
          c.fillRect(x, y, p.s, p.s);
        }
        c.globalAlpha = 1;
      } else if (f.k === "word") {
        const dur = f.j === 3 ? 480 : 600;
        const p = age / dur;
        if (p >= 1) {
          fx.splice(i, 1);
          continue;
        }
        const text = WORDS[f.j];
        const fs = Math.min(22, Math.max(13, laneW * 0.2)) * (f.j === 3 ? 0.85 : 1);
        const pop = still ? 1 : p < 0.12 ? 1.3 - (p / 0.12) * 0.3 : 1;
        c.font = `${Math.round(fs * pop)}px ${col.font}`;
        const tw = c.measureText(text).width;
        const x = Math.min(W - tw / 2 - 4, Math.max(tw / 2 + 4, (f.lane + 0.5) * laneW));
        const y = hitY - noteH / 2 - fs * 0.95 - (still ? 0 : 22 * (1 - (1 - p) ** 2));
        c.globalAlpha = p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineJoin = "round";
        c.lineWidth = 5;
        c.strokeStyle = col.surface;
        c.strokeText(text, x, y);
        c.fillStyle = col.words[f.j];
        c.fillText(text, x, y);
        c.globalAlpha = 1;
      } else if (f.k === "mile") {
        // 10 コンボごと・曲の終わり：8 色の字に、紺のふち（3・2・1 と同じ形）
        const p = age / 1200;
        if (p >= 1) {
          fx.splice(i, 1);
          continue;
        }
        const fs = Math.min(W * 0.1, 40);
        const pop = still ? 1 : p < 0.1 ? 1.4 - (p / 0.1) * 0.4 : 1;
        c.font = `${Math.round(fs * pop)}px ${col.font}`;
        c.globalAlpha = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineJoin = "round";
        c.lineWidth = Math.max(5, fs * 0.2);
        c.strokeStyle = col.edge;
        const y = H * 0.3 - (still ? 0 : 12 * p);
        const tw = c.measureText(f.text).width;
        const g = c.createLinearGradient(W / 2 - tw / 2, 0, W / 2 + tw / 2, 0);
        DYES.forEach((d, k) => g.addColorStop(k / (DYES.length - 1), d));
        c.strokeText(f.text, W / 2, y);
        c.fillStyle = g;
        c.fillText(f.text, W / 2, y);
        c.globalAlpha = 1;
      } else {
        // 紙ふぶき（結果のとき）
        if (age >= 2200) {
          fx.splice(i, 1);
          continue;
        }
        const s = age / 1000;
        c.globalAlpha = age > 1700 ? (2200 - age) / 500 : 1;
        for (const p of f.bits) {
          c.save();
          c.translate(p.x + p.vx * s + Math.sin(s * 3 + p.r) * 12, p.y + p.vy * s);
          c.rotate(p.r + p.vr * s);
          c.fillStyle = p.c;
          c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
          c.restore();
        }
        c.globalAlpha = 1;
      }
    }

    // 3・2・1（拍ごとに、ぽんと出る）
    if (mode === "play" && sn < 0 && sn >= -3 * b) {
      const n = Math.ceil(-sn / b);
      const p = 1 - (-sn - (n - 1) * b) / b;
      const fs = Math.min(W * 0.36, 150) * (still ? 1 : p < 0.15 ? 1.3 - (p / 0.15) * 0.3 : 1);
      c.font = `${Math.round(fs)}px ${col.font}`;
      c.globalAlpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineJoin = "round";
      c.lineWidth = Math.max(6, fs * 0.07);
      c.strokeStyle = col.edge;
      c.strokeText(String(n), W / 2, H * 0.4);
      c.fillStyle = laneColor(3 - n);
      c.fillText(String(n), W / 2, H * 0.4);
      c.globalAlpha = 1;
    }
  }

  function kick() {
    if (!raf) raf = window.requestAnimationFrame(frame);
  }

  function frame(now: number) {
    raf = 0;
    if (mode === "play") {
      const sn = now - t0;
      scan(sn, now);
      if (missIdx >= notes.length) {
        // 最後の音まで決まった：結果の札が出る前に、ひとこと
        if (!ended) {
          ended = true;
          // 「○ コンボ！」と重ならないように、先に消す
          for (let i = fx.length - 1; i >= 0; i--) if (fx[i].k === "mile") fx.splice(i, 1);
          fx.push({ k: "mile", t: now, text: counts[0] === notes.length ? "パーフェクト！" : counts[3] === 0 ? "フルコンボ！" : "フィニッシュ！" });
        }
        if (sn > chart.end) finish(now);
      }
    }
    draw(now);
    if (mode === "play" || fx.length > 0 || holds.size > 0 || flash.some((f) => now - f < 220)) kick();
  }

  /** 点数とコンボの文字だけを書きかえる（React で描き直さない） */
  function hud(bump: boolean) {
    el.score.textContent = fmt(score);
    el.combo.textContent = String(combo);
    el.combo.parentElement?.classList.toggle("is-hot", combo >= 10);
    if (bump && !still && combo > 1) el.combo.animate?.([{ transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 180, easing: "steps(3, end)" });
  }

  /** 通りすぎた音を、ミスにする */
  function scan(sn: number, now: number) {
    while (missIdx < notes.length) {
      const n = notes[missIdx];
      if (n.j < 0) {
        if (sn - n.t <= WIN[2] + GRACE) break;
        n.j = 3;
        n.at = now;
        counts[3]++;
        // コンボが切れた：数がゆれる
        if (combo >= 5 && !still)
          el.combo.parentElement?.animate?.([{ transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], {
            duration: 280,
            easing: "steps(4, end)",
          });
        combo = 0;
        hud(false);
        fx.push({ k: "word", t: now, lane: n.lane, j: 3 });
      }
      missIdx++;
    }
  }

  function judge(n: Live, d: number, now: number) {
    const j = d <= WIN[0] ? 0 : d <= WIN[1] ? 1 : 2;
    n.j = j;
    n.at = now;
    counts[j]++;
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    score += POINTS[j] + 5 * Math.min(combo, 100);
    // あなたが押した音で、曲が鳴る（じぶんの曲で、同じ列の 2 つの音が同時のときは、2 つとも少し小さく）
    if (getSaved().sound) {
      const v = (j === 0 ? 0.6 : j === 1 ? 0.52 : 0.44) * (n.m & (n.m - 1) ? 0.8 : 1);
      for (let r = 0; r < 8; r++) if ((n.m >> r) & 1) playNote({ n: SCALE[r], kind: "box", v });
    }
    fx.push({ k: "word", t: now, lane: n.lane, j });
    if (!still) {
      fx.push({ k: "ring", t: now, lane: n.lane });
      const cx = (n.lane + 0.5) * laneW;
      const lc = DYES[n.p];
      const bits: Bit[] = [];
      for (let i = 0, m = j === 0 ? 10 : j === 1 ? 7 : 4; i < m; i++) {
        // 上向き（左上〜右上）に飛ぶ
        const a = rand(Math.PI * 1.08, Math.PI * 1.92);
        const sp = rand(140, 300);
        bits.push({ x: cx + rand(-noteW / 3, noteW / 3), y: hitY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: Math.round(rand(4, 7)), c: lc, r: 0, vr: 0 });
      }
      fx.push({ k: "bits", t: now, bits });
    }
    hud(true);
    if (combo >= 30 && !got30) {
      got30 = true;
      unlock("rhythm");
    }
    if (combo % 10 === 0) {
      fx.push({ k: "mile", t: now, text: `${combo} コンボ！` });
      hooks.say(`${combo} コンボ！`);
    }
  }

  function finish(now: number) {
    mode = "result";
    window.clearInterval(pump);
    pump = 0;
    const total = notes.length;
    const acc = total ? (counts[0] + counts[1] * 0.7 + counts[2] * 0.4) / total : 0;
    const all = getBest();
    // じぶんの曲は、同じ曲（オルゴールの形が同じ）の記録とだけくらべる。ちがう曲なら、この曲の記録にかえる
    const mine = level === "mine";
    const prev = mine ? (all.mineSong === song.code ? all.mine : undefined) : all[level];
    const better = prev === undefined || score > prev;
    if (better) saveBest(mine ? { ...all, mine: score, mineSong: song.code } : { ...all, [level]: score });
    // じぶんの曲を、さいごまで遊んだ：ひみつ「自分の曲で」（2026-11-30「6 周目も足す」）
    if (mine) unlock("mysong");
    // きょうのおねがい「夢中リズムを 1 曲さいごまで」（v0.37.0）
    track("rhythm");
    const r: Result = { level, score, counts: [counts[0], counts[1], counts[2], counts[3]], total, maxCombo, acc, prev, better };
    if (!still && acc >= 0.45) {
      // 紙ふぶき（8 色）
      const bits: Bit[] = [];
      for (let i = 0; i < 44; i++) bits.push({ x: rand(0, W), y: rand(-80, -10), vx: rand(-30, 30), vy: rand(110, 230), s: Math.round(rand(8, 13)), c: DYES[i % 8], r: rand(0, 6), vr: rand(-5, 5) });
      fx.push({ k: "conf", t: now, bits });
    }
    if (getSaved().sound) fanfare(r);
    holds.clear();
    syncPads();
    hooks.phase("result", r);
  }

  /** 伴奏と 3・2・1 の音を、少し先まで予約する（音を出す設定のとき） */
  function schedule() {
    if (mode !== "play") return;
    const now = performance.now();
    const sound = getSaved().sound;
    while (bIdx < chart.backing.length) {
      const s = chart.backing[bIdx];
      const at = t0 + s.t;
      if (at > now + AHEAD) break;
      bIdx++;
      // 過ぎてしまった音（タイマーが大きくおくれたとき）は鳴らさない
      if (sound && at > now - 30) playNote({ n: s.n, kind: s.kind, v: s.v }, undefined, undefined, Math.max(0, (at - now) / 1000));
    }
  }

  /** ボタンの押しこんだ形（data-down）を、押している指・キーに合わせる */
  function syncPads() {
    el.pads.querySelectorAll<HTMLElement>("[data-lane]").forEach((btn) => {
      const down = isHeld(Number(btn.dataset.lane));
      if (down !== btn.hasAttribute("data-down")) btn.toggleAttribute("data-down", down);
    });
  }

  /** 曲を選ぶ（遊ぶ前の形にもどす）。じぶんの曲は、このときのオルゴールの曲から作る */
  function pick(l: Level) {
    level = l;
    ({ tune: song, chart } = songOf(l));
    notes = fresh(chart);
    missIdx = 0;
    drawFrom = 0;
    paintBg();
  }

  function reset() {
    combo = 0;
    maxCombo = 0;
    score = 0;
    counts = [0, 0, 0, 0];
    got30 = false;
    ended = false;
    bIdx = 0;
    fx.length = 0;
    hud(false);
  }

  const onTheme = () => {
    col = readColors(cv, mqDark.matches);
    paintBg();
    draw(performance.now());
  };
  mqDark.addEventListener?.("change", onTheme);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => layout());
  if (ro) ro.observe(cv);
  else window.addEventListener("resize", layout);
  layout();
  hud(false);
  // ドットの字（ことば・数字）を先に読みこんでおく（canvas の字は、読みこみを始めてくれないことがある）
  document.fonts?.load(`20px ${col.font}`, "ぴったり！いいね！おしいミスコンボ0123456789ドレミファソラシ").then(
    () => draw(performance.now()),
    () => {},
  );

  return {
    setLevel(l) {
      if (mode === "play") return;
      mode = "idle";
      pick(l);
      reset();
      draw(performance.now());
    },
    start(l) {
      // 音のない曲（白紙のオルゴール）では始めない
      if (!ctx || mode === "play" || !songOf(l).chart.notes.length) return;
      pick(l);
      reset();
      still = reducedMotion();
      // 1 拍おいてから 3・2・1、そのあとが 1 小節目（chart.lead。じぶんの曲は少し長めのことがある）
      t0 = performance.now() + chart.lead;
      mode = "play";
      window.clearInterval(pump);
      pump = window.setInterval(schedule, 25);
      schedule();
      kick();
      hooks.phase("play");
      hooks.say(`「${song.title}」（${song.name}）を始めます。3、2、1 のあとに、落ちてくる音に合わせて押してください。`);
    },
    stop(why) {
      if (mode !== "play") return;
      mode = "idle";
      window.clearInterval(pump);
      pump = 0;
      holds.clear();
      syncPads();
      pick(level);
      reset();
      draw(performance.now());
      hooks.phase("idle", undefined, why);
    },
    tap(lane, at) {
      const now = performance.now();
      // 押した時刻が、ほかの時計で来るブラウザ（古いもの）では、いまの時刻にする
      const when = Math.abs(at - now) < 1000 ? at : now;
      flash[lane] = now;
      if (mode !== "play") {
        // 遊んでいないとき：その列の音だけ鳴らす（ためし弾き）
        if (getSaved().sound) playNote({ n: SCALE[song.set[lane]], kind: "box", v: 0.5 });
        kick();
        return;
      }
      const sn = when - t0;
      // その列の未判定の音のうち、幅（±190 ミリ秒）に入るもの。ふつうは早い方。
      // 早い方が「おしい」ほどずれていて、次の音のほうが近いときは、次の音にする（次の音をぴったりで押したのに、前の音の「おしい」にならないように）
      let a = -1;
      let z = -1;
      for (let i = missIdx; i < notes.length; i++) {
        const n = notes[i];
        if (n.t - sn > WIN[2]) break;
        if (n.lane !== lane || n.j >= 0 || sn - n.t > WIN[2]) continue;
        if (a < 0) a = i;
        else {
          z = i;
          break;
        }
      }
      if (a >= 0) {
        const da = Math.abs(sn - notes[a].t);
        const k = z >= 0 && da > WIN[1] && Math.abs(sn - notes[z].t) < da ? z : a;
        judge(notes[k], Math.abs(sn - notes[k].t), now);
      }
      // 近くに音がないときは、鳴らさない（受け口が光るだけ）
      kick();
    },
    hold(key, lane, down) {
      if (down) holds.set(key, lane);
      else if (!holds.delete(key)) return;
      syncPads();
      kick();
    },
    releaseAll() {
      if (!holds.size) return;
      holds.clear();
      syncPads();
      kick();
    },
    running: () => mode === "play",
    peek: () => ({ mode, level, t0, beat: chart.beat, set: [...song.set], notes: notes.map((n) => ({ t: n.t, lane: n.lane, j: n.j, p: n.p, m: n.m })), combo, maxCombo, score, counts: [...counts] }),
    destroy() {
      mode = "idle";
      window.cancelAnimationFrame(raf);
      raf = 0;
      window.clearInterval(pump);
      pump = 0;
      ro?.disconnect();
      window.removeEventListener("resize", layout);
      mqDark.removeEventListener?.("change", onTheme);
    },
  };
}

/* ───── 画面 ───── */

type View = { k: "idle"; why?: Why } | { k: "play" } | { k: "result"; r: Result };

/** 曲を選んだときに読み上げる文 */
const pickedText = (t: Tune) => `${t.name}「${t.title}」を選びました。`;

export function SecretRhythm() {
  const best = useBest();
  const { sound } = useSaved();
  /** 上のオルゴールのいまの曲（じぶんの曲。2026-11-30「6 周目も足す」） */
  const box = useBoxForRhythm();
  const [level, setLevel] = useState<Level>("easy");
  const [view, setView] = useState<View>({ k: "idle" });
  const [said, setSaid] = useState("");
  /** じぶんの曲を始めたときのオルゴールの曲（遊んでいるあいだと結果のあいだは、オルゴールが変わっても、ボタンの色と音はこの曲のまま） */
  const [played, setPlayed] = useState<BoxForRhythm | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef<HTMLElement>(null);
  const comboRef = useRef<HTMLElement>(null);
  const padsRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** キーボードで始めた・やめた（結果が出たら［もう一度］、やめたら［スタート］を選んでおく） */
  const byKey = useRef(false);
  /** スペース・Enter で押した時刻（そのあとに来る「クリック」で、2 回押したことにしない） */
  const keyAt = useRef(-1e9);

  useEffect(() => {
    const cv = cvRef.current;
    const score = scoreRef.current;
    const combo = comboRef.current;
    const pads = padsRef.current;
    const stage = stageRef.current;
    if (!cv || !score || !combo || !pads || !stage) return;
    const later = (f: () => void) => window.setTimeout(f, 80);
    const g = createGame(
      cv,
      { score, combo, pads },
      {
        phase(p, r, why) {
          if (p === "play") {
            setView({ k: "play" });
            return;
          }
          if (p === "result" && r) {
            setView({ k: "result", r });
            setSaid(resultText(r));
            if (byKey.current) later(() => againRef.current?.focus({ preventScroll: true }));
            return;
          }
          setView({ k: "idle", why });
          setSaid(why ? WHY[why] : "");
          if (byKey.current && why === "stop") later(() => startRef.current?.focus({ preventScroll: true }));
        },
        say: setSaid,
      },
    );
    gameRef.current = g;

    // 止める：ほかのタブ・アプリへ移った・白紙の演出が始まった・遊ぶ所から大きくはなれた
    const onVis = () => {
      if (document.hidden) g.stop("hidden");
    };
    const off = on((e) => {
      if (e.type === "play") g.stop("show");
    });
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (es) => {
              const e = es[es.length - 1];
              if (e && !e.isIntersecting) g.stop("away");
            },
            { rootMargin: "30% 0px" },
          );
    io?.observe(stage);

    // キーボード：D F J K・1 2 3 4（遊んでいるあいだだけ。白いバンダナの 1〜8 のキーと重ならないように、ここで受け止める）
    const onKeyDown = (e: KeyboardEvent) => {
      if (!g.running() || e.metaKey || e.ctrlKey || e.altKey) return;
      // Esc でやめる（［スタート］を選んでおく）
      if (e.key === "Escape") {
        e.preventDefault();
        byKey.current = true;
        g.stop("stop");
        return;
      }
      const lane = keyLane(e);
      if (lane < 0) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      g.tap(lane, e.timeStamp);
      g.hold(`k${e.code || e.key}`, lane, true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (keyLane(e) >= 0) g.hold(`k${e.code || e.key}`, -1, false);
    };
    const onBlur = () => g.releaseAll();
    // オルゴールの［この曲で夢中リズム］：じぶんの曲を選ぶ（遊んでいたら止めてから。画面は、オルゴールの側でこの見出しまで動かす）。
    // 2026-11-30「6 周目も足す」
    const fromBox = () => {
      if (currentBoxForRhythm().notes < MINE_AT) return;
      if (g.running()) g.stop("stop");
      setLevel("mine");
      setView({ k: "idle" });
      g.setLevel("mine");
      setSaid(`${pickedText(songOf("mine").tune)}［スタート］で始まります。`);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener(RHYTHM_MINE_EVENT, fromBox);

    // 確かめる用（手元の画面だけ。本番には入れない）：落ちてくる音の時刻を読む
    const w = window as unknown as Record<string, unknown>;
    if (process.env.NODE_ENV !== "production") w.__muchuRhythm = g.peek;

    return () => {
      off();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener(RHYTHM_MINE_EVENT, fromBox);
      if (process.env.NODE_ENV !== "production") delete w.__muchuRhythm;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // じぶんの曲を選んでいるあいだに、オルゴールの曲が変わったら、遊ぶ前の絵（列の色・はじめの音）も新しい曲にする
  useEffect(() => {
    if (level === "mine" && view.k === "idle") gameRef.current?.setLevel("mine");
  }, [level, view.k, box.code]);

  const playing = view.k === "play";
  const { tune: song, chart } = songOf(level, view.k !== "idle" && played ? played : box);
  const total = chart.notes.length;
  /** じぶんの曲を遊べる（オルゴールに 8 こ以上） */
  const mineOk = box.notes >= MINE_AT;
  /** いまのオルゴールの曲のベスト（ちがう曲の記録は出さない） */
  const mineBest = best.mineSong === box.code ? best.mine : undefined;
  /** じぶんの曲を選んでいるのに、オルゴールの音が 8 こより少なくなった */
  const mineShort = level === "mine" && !mineOk;

  /** 曲（むずかしさ・じぶんの曲）を選ぶ */
  const pick = (l: Level) => {
    if (playing || l === level) return;
    if (l === "mine" && currentBoxForRhythm().notes < MINE_AT) return;
    setLevel(l);
    setView({ k: "idle" });
    gameRef.current?.setLevel(l);
    setSaid(pickedText(songOf(l).tune));
  };

  const start = (e: ReactMouseEvent) => {
    // 音の用意は、押したこのときに（ブラウザの決まり）
    primeAudio();
    byKey.current = e.detail === 0;
    const g = gameRef.current;
    if (!g) return;
    // じぶんの曲は、押したこのときのオルゴールの曲で始める（8 こより少なければ始めない）
    if (level === "mine" && currentBoxForRhythm().notes < MINE_AT) return;
    if (level === "mine") setPlayed(currentBoxForRhythm());
    g.start(level);
    // 鳴らしているオルゴールは止める（音が重ならないように。2026-11-30「6 周目も足す」）
    window.dispatchEvent(new CustomEvent(RHYTHM_PLAY_EVENT));
    // 遊ぶ所が、ぜんぶ見えるように
    const st = stageRef.current;
    st?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    if (byKey.current) st?.focus({ preventScroll: true });
  };

  const quit = (e: ReactMouseEvent) => {
    byKey.current = e.detail === 0;
    gameRef.current?.stop("stop");
  };

  // 指・マウスは、押した瞬間（pointerdown）の時刻で決める（はなすまで待たない）
  const padDown = (e: ReactPointerEvent, i: number) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const g = gameRef.current;
    g?.tap(i, e.timeStamp);
    g?.hold(`p${e.pointerId}`, i, true);
  };
  const padUp = (e: ReactPointerEvent) => {
    gameRef.current?.hold(`p${e.pointerId}`, -1, false);
    // スマホは、指をはなしたときにしか音の用意ができない（ためし弾きの 1 回目など）
    if (e.type === "pointerup" && !audioReady()) primeAudio();
  };
  // ボタンを選んで、スペース・Enter で押したとき
  const padKey = (e: ReactKeyboardEvent, i: number) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (e.repeat) return;
    keyAt.current = e.timeStamp;
    if (!audioReady()) primeAudio();
    gameRef.current?.tap(i, e.timeStamp);
  };
  // 読み上げソフトなどで押したとき（指・マウス・キーは、上で決めている）
  const padClick = (e: ReactMouseEvent, i: number) => {
    if (e.detail !== 0 || e.timeStamp - keyAt.current < 700) return;
    if (!audioReady()) primeAudio();
    gameRef.current?.tap(i, e.timeStamp);
  };
  // 遊んでいるあいだは、落ちてくる列をそのまま押してもよい
  const fieldDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g || !g.running() || (e.pointerType === "mouse" && e.button !== 0)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.min(3, Math.max(0, Math.floor(((e.clientX - r.left) / Math.max(1, r.width)) * 4)));
    g.tap(i, e.timeStamp);
    g.hold(`p${e.pointerId}`, i, true);
  };

  const r = view.k === "result" ? view.r : null;
  const next: Builtin | null = level === "easy" ? "normal" : level === "normal" ? "hard" : null;
  /** オルゴールへ（じぶんの曲を作る・かえる） */
  const toBox = () => goTo("hs-mb-h");

  return (
    <section className={playing ? "hm-sec hs-rh is-playing" : "hm-sec hs-rh"} aria-labelledby="hs-rh-h">
      <div className="hm-wrap">
        <h2 id="hs-rh-h" className="hm-h2 px-title">
          夢中リズム
        </h2>
        <p className="hm-lead">
          <span className="keep">落ちてくる音が線に重なったら押そう。</span>
          <span className="keep">あなたが押した音で、</span>
          <span className="keep">曲が鳴ります。</span>
        </p>

        <div className="hs-rh-game">
          <div className="hs-rh-levels" role="group" aria-label="むずかしさ（曲）">
            {LEVEL_IDS.map((l) => {
              const b = best[l];
              return (
                <button key={l} type="button" className="hs-rh-lv" aria-pressed={level === l} disabled={playing} onClick={() => pick(l)}>
                  <span className="hs-rh-lv-t">{SONGS[l].name}</span>
                  <span className="hs-rh-lv-s">{b === undefined ? "未プレイ" : `ベスト ${fmt(b)}`}</span>
                  {b !== undefined && (
                    <span className="hs-rh-lv-ok">
                      <Sprite name="crown" size={26} />
                    </span>
                  )}
                </button>
              );
            })}
            {/* じぶんの曲（横長の 4 つ目。オルゴールに 8 こ以上で押せる。2026-11-30「6 周目も足す」） */}
            <button
              type="button"
              className="hs-rh-lv is-mine"
              aria-pressed={level === "mine"}
              aria-describedby={mineOk ? undefined : "hs-rh-mine-why"}
              disabled={playing || !mineOk}
              onClick={() => pick("mine")}
            >
              <span className="hs-rh-lv-i">
                <Pixels rows={BOX_ICON} size={26} />
              </span>
              <span className="hs-rh-lv-t">じぶんの曲</span>
              <span className="hs-rh-lv-s">
                {!mineOk ? `あと ${MINE_AT - box.notes}\u00a0こ` : mineBest !== undefined ? `ベスト ${fmt(mineBest)}` : best.mine !== undefined ? "新しい曲" : "未プレイ"}
              </span>
              {mineOk && mineBest !== undefined && (
                <span className="hs-rh-lv-ok">
                  <Sprite name="crown" size={26} />
                </span>
              )}
            </button>
          </div>
          {!mineOk && (
            <p className="hs-rh-mine-help">
              <span id="hs-rh-mine-why">
                <span className="keep">{"オルゴールで 8\u00a0こ以上ならべると、"}</span>
                <span className="keep">遊べます</span>
              </span>
              <button type="button" className="hs-rh-tobox" onClick={toBox}>
                オルゴールへ
              </button>
            </p>
          )}

          <div ref={stageRef} className="hs-rh-stage" role="group" aria-label="夢中リズムの遊ぶ所" tabIndex={-1} onContextMenu={(e) => e.preventDefault()}>
            <div className="hs-rh-hud">
              <p className="hs-rh-stat">
                <span className="hs-rh-k">スコア</span>
                <b ref={scoreRef} />
              </p>
              <p className="hs-rh-stat hs-rh-combo">
                <b ref={comboRef} />
                <span className="hs-rh-k">コンボ</span>
              </p>
              <button type="button" className="hs-rh-stop" onClick={quit} disabled={!playing}>
                やめる
              </button>
            </div>

            {/* 結果の札は、落ちてくる所とボタンの上に重ねる（せまい画面でも、札がはみ出さないように） */}
            <div className="hs-rh-body">
              <div className="hs-rh-field" onPointerDown={fieldDown} onPointerUp={padUp} onPointerCancel={padUp}>
                <canvas ref={cvRef} aria-hidden="true" />
                {view.k === "idle" && (
                  <div className="hs-rh-panel">
                    <div className="hs-rh-card">
                      <p className="hs-rh-title">
                        {level === "mine" ? <Pixels rows={BOX_ICON} size={26} /> : <Sprite name="note" size={22} />}
                        {song.title}
                      </p>
                      <p className="hs-rh-info">
                        {mineShort ? `${song.name}・オルゴールの音 ${box.notes}\u00a0こ（8\u00a0こ以上で遊べます）` : `${song.name}・音 ${total} こ・${song.speed}`}
                        {!mineShort && chart.notes.some((n) => n.chord) && <span className="keep">・2 つ同時の音もあり</span>}
                      </p>
                      {view.why && <p className="hs-rh-why">{WHY[view.why]}</p>}
                      <button ref={startRef} type="button" className="hm-btn hm-btn--main hs-rh-start" onClick={start} disabled={mineShort}>
                        <span aria-hidden="true">▶</span>
                        スタート
                      </button>
                      {!sound && <p className="hs-rh-mute">下の［音を出す］をオンにすると、押した音で曲が鳴ります</p>}
                    </div>
                  </div>
                )}
              </div>

              <div ref={padsRef} className="hs-rh-pads" role="group" aria-label="押すボタン（左ほど低い音）">
                {song.set.map((idx, i) => (
                  <button
                    key={i}
                    type="button"
                    className={DEEP[idx] ? "hs-rh-pad is-deep" : "hs-rh-pad"}
                    data-lane={i}
                    style={{ "--c": DYES[idx] } as CSSProperties}
                    aria-label={`${SAY[idx]}（キー ${KEYS[i]}）`}
                    onPointerDown={(e) => padDown(e, i)}
                    onPointerUp={padUp}
                    onPointerCancel={padUp}
                    onPointerLeave={padUp}
                    onKeyDown={(e) => padKey(e, i)}
                    onClick={(e) => padClick(e, i)}
                  >
                    <span className="hs-rh-pad-n">{NAMES[idx]}</span>
                    <span className="hs-rh-pad-k" aria-hidden="true">
                      {KEYS[i]}
                    </span>
                  </button>
                ))}
              </div>

              {r && (
                <div className="hs-rh-panel is-result">
                  <div className="hs-rh-card is-result">
                    <p className="hs-rh-rank px-title">{rankOf(r.acc)}</p>
                    <p className="hs-rh-total">
                      <span className="hs-rh-k">スコア</span>
                      <b>{fmt(r.score)}</b>
                    </p>
                    <p className="hs-rh-tags">
                      {r.counts[0] === r.total ? (
                        <span className="hs-rh-tag is-rainbow">パーフェクト！</span>
                      ) : r.counts[3] === 0 ? (
                        <span className="hs-rh-tag is-rainbow">フルコンボ！</span>
                      ) : null}
                      {r.prev === undefined ? (
                        <span className="hs-rh-tag">はじめての記録</span>
                      ) : r.better ? (
                        <span className="hs-rh-tag">ベスト更新！</span>
                      ) : (
                        <span className="hs-rh-was">ベスト {fmt(r.prev)}</span>
                      )}
                    </p>
                    <ul className="hs-rh-counts">
                      {COUNT_NAMES.map((name, j) => (
                        <li key={name} className={`is-j${j}`}>
                          <span>{name}</span>
                          <b>{r.counts[j]}</b>
                        </li>
                      ))}
                    </ul>
                    <p className="hs-rh-max">
                      最大コンボ <b>{r.maxCombo}</b> / {r.total}
                    </p>
                    <div className="hs-rh-again">
                      <button ref={againRef} type="button" className="hm-btn hm-btn--main" onClick={start} disabled={mineShort}>
                        もう一度
                      </button>
                      {level === "mine" ? (
                        <button type="button" className="hm-btn" onClick={toBox}>
                          オルゴールで曲をかえる
                        </button>
                      ) : (
                        next && (
                          <button type="button" className="hm-btn" onClick={() => pick(next)}>
                            つぎは「{SONGS[next].name}」
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="hs-rh-bar">
            <SoundSwitch />
          </div>
          <p className="hs-rh-keys">キーボードでも遊べます（左から D・F・J・K。1・2・3・4 でも。Esc でやめる）</p>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
