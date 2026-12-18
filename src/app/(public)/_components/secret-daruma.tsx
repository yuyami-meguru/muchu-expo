"use client";

/*
 * だるまさんがころんだ（ひみつのホーム）。v0.42.0（2026-12-02 ユーザー「12 周目も足す」）
 * しろ（白紙の子）が木のほうを向いて「だ・る・ま・さ・ん・が・こ・ろ・ん・だ」と言うあいだに、おして近づく。
 * さいごの「だ」で、しろが「くるっ」とふり向く。少しの よゆう のあとも動いていたら「うごいた！」で、スタートにもどる。
 * - ひとりで：のこり（やさしい 5・ふつう 3・むずかしい 3）。しろにタッチでクリア（時間と、だるまさんの回数）。のこりが なくなったら おしまい。
 *   ふたりで：道が 2 本。先にタッチしたほうの勝ち。つかまっても、スタートにもどって続ける
 * - 動かし方：おしているあいだ あるく（はなすと止まる。はやさは いつも同じ）。大きなボタン・にわ（指・マウス）・
 *   スペースか Enter（ひとりで）・F と J（ふたりで）。ふたりでは、にわの左半分と右半分も、それぞれの道
 * - ことばの速さは回ごとに かわる（ふつう・ゆっくり・はやい・ゆっくりから はやい・とちゅうで休む・さいごだけ急に はやい）。
 *   1 回目は いつも ふつう。むずかしいでは「ちらっ」（うしろを向いたまま、目だけのぞく。ふり向いていないので、動いてもセーフ）
 * - 公平に：つかまえるのは、さいごの「だ」（ふり向き）が画面に出てから、よゆう（やさしい 0.62・ふつう 0.45・むずかしい 0.32 秒）が
 *   すぎたあとだけ。よゆうは、画面に出ていた時間で数える（コマ落ちしても、見えないうちには つかまえない）。
 *   1 回のふり向きで つかまるのは 1 回まで。止めたあとは、しろが「つづきから いくよ」と言ってから、ことばの最初から
 * - 記録はその端末だけ（localStorage の muchu-daruma。{ v: 1, best: { easy|normal|hard: ミリ秒 }, mode, level, color, color2 }。
 *   読めない・書けないブラウザでも遊べる）
 * - クリアの札が出てから：きょうのおねがい（track("daruma")。ひとりでのクリアと、ふたりでの勝ち）。
 *   ひとりで「むずかしい」にタッチしたら、ひみつ「だるまさん名人」（unlock("daruma")）
 * - 音（［音を出す］の人だけ）：ことばの音（ソソラソミミ・ソソミ・高いド）、ふり向く「ひゅっ」、つかまった低い音、クリアのファンファーレ
 * - 絵は DOM（ドット絵の SVG）。コマごとに動かすのは、あそぶ子の位置と、しろ・ふきだしの切りかえだけ（React の描き直しは、場面がかわるときだけ）。
 *   遊んでいないときは、コマを回さない。止めるのは：ほかのタブ・アプリへ移った・にわが見えなくなった・白紙の演出が始まった・［とめる］・Esc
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
import { SCALE } from "./opening/util";
import { COLOR_NAMES, DYES } from "./secret-paint-engine";
import { audioReady, playNote } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-daruma.css";

/* ───── 押したとき・コマの中だけで呼ぶ道具（時刻・乱数・画面の設定） ───── */

const stamp = () => performance.now();
const rand = () => Math.random();
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ───── ドット絵（1 文字 1 マス。「.」は透明。c は CSS の color：しろは ほっぺ、あそぶ子は バンダナの色） ───── */

type Rows = readonly string[];
const withRows = (rows: Rows, f: Record<number, string>): Rows => rows.map((r, i) => f[i] ?? r);
const flip = (rows: Rows): Rows => rows.map((r) => [...r].reverse().join(""));

/** しろ（前）。sprites.tsx の shiro と同じ形で、顔をまん中に */
const S_FRONT: Rows = [
  "....kkkkkkkkk.......",
  "....kwwwwwwwwk......",
  "....kwwwwwwwwlk.....",
  "..kkkkkkkkkkkkkk....",
  ".kwwwwwwwwwwwwwk....",
  "kwwklllllllllllk....",
  "kwk.kwwwwwwwwwwk....",
  ".k..kwwwwwwwwwwk....",
  "....kwwkwwwwkwwk....",
  "....kwwkwwwwkwwk....",
  "....kwcwwwwwwcwk....",
  "....kwwwwkkwwwwk....",
  "...kkwwwwwwwwwwkk...",
  "....kwwwwwwwwwwk....",
  "....kllllllllllk....",
  "....kkkkkkkkkkkk....",
  "......k....k........",
  "......k....k........",
  ".....kk....kk.......",
];
/** じーっ（あやしい） */
const S_SQ = withRows(S_FRONT, {
  7: "....kwkkwwwwkkwk....",
  8: "....kwwwwwwwwwwk....",
  9: "....kwkkwwwwkkwk....",
  11: "....kwwwkkkkwwwk....",
});
/** あっ！（びっくり） */
const S_OH = withRows(S_FRONT, {
  7: "....kwkkwwwwkkwk....",
  8: "....kwkkwwwwkkwk....",
  9: "....kwwwwwwwwwwk....",
  10: "....kwcwwkkwwcwk....",
  11: "...kkwwwwkkwwwwkk...",
  12: "..k.kwwwwwwwwwwk.k..",
});
/** にこっ（タッチされた・みーつけた） */
const S_HP = withRows(S_FRONT, {
  9: "....kwkwkwwkwkwk....",
  11: "....kwwwkwwkwwwk....",
  12: "...kkwwwwkkwwwwkk...",
});
/** うしろ（木に顔をつけて、手で目をかくす） */
const S_BACK = withRows(flip(S_FRONT), {
  6: "....kwwwwwwwwwwk.kwk",
  7: "..kkkwwwwwwwwwwkkkk.",
  8: "..k.kwwwwwwwwwwk.k..",
  9: "....kwwwwwwwwwwk....",
  10: "....kwwwwwwwwwwk....",
  11: "....kwwwwwwwwwwk....",
  12: "....kwwwwwwwwwwk....",
});
/** ちらっ（うしろのまま、目が 1 つだけ のぞく） */
const S_PEEK = withRows(S_BACK, {
  8: "..k.kwwwwwwwwkwk.k..",
  9: "....kwwwwwwwwkwk....",
  10: "....kwwwwwwwwwck....",
});
/** よこ（くるっ の とちゅう） */
const S_SIDE: Rows = [
  "......kkkkkkk.......",
  "......kwwwwwwk......",
  "......kwwwwwwlk.....",
  "..kk.kkkkkkkkkk.....",
  ".kwwkkwwwwwwwwk.....",
  ".kwkklllllllllk.....",
  "..kk.kwwwwwwwwk.....",
  ".....kwwwwwwwwk.....",
  ".....kwwwwwwkwk.....",
  ".....kwwwwwwkwk.....",
  ".....kwwwwwwwck.....",
  ".....kwwwwwwwwk.....",
  ".....kwwwwwwwwkk....",
  ".....kwwwwwwwwk.....",
  ".....kllllllllk.....",
  ".....kkkkkkkkkk.....",
  "........kk..........",
  "........kk..........",
  ".......kkkk.........",
];

/** あそぶ子（うしろ姿。紙の子が、バンダナをまいている） */
const P_STAND: Rows = [
  "....kkkkkk....",
  "...klwwwwwk...",
  "..kkkkkkkkkkk.",
  "..kccccccccckk",
  "..kkkkkkkkkkcc",
  "...kwwwwwwk.k.",
  "...kwwwwwwk...",
  "...kwwwwwwk...",
  "..kkwwwwwwkk..",
  "...kwwwwwwk...",
  "...kllllllk...",
  "...kkkkkkkk...",
  ".....k..k.....",
  ".....k..k.....",
  "....kk..kk....",
];
const P_WA = withRows(P_STAND, { 7: "..kkwwwwwwk...", 8: "...kwwwwwwkk..", 13: "....kk..k.....", 14: "........kk...." });
const P_WB = withRows(P_STAND, { 7: "...kwwwwwwkk..", 8: "..kkwwwwwwk...", 13: ".....k..kk....", 14: "....kk........" });
/** ピタッ（かた足で、うでを広げる） */
const P_FA = withRows(P_STAND, { 7: "kkkkwwwwwwkkkk", 8: "...kwwwwwwk...", 13: ".....k.kk.....", 14: "....kk........" });
/** ピタッ（気をつけ） */
const P_FB = withRows(P_STAND, {
  5: "..kkwwwwwwkkk.",
  6: "..kkwwwwwwkk..",
  8: "...kwwwwwwk...",
  12: "......kk......",
  13: "......kk......",
  14: ".....kkkk.....",
});
/** やった！（タッチ） */
const P_YAY = withRows(P_STAND, { 3: "k.kccccccccckk", 4: "kkkkkkkkkkkkcc", 5: "...kwwwwwwkkk.", 6: "...kwwwwwwk.kk", 8: "...kwwwwwwk..." });
/** 前（つかまって、スタートへもどる。あせ） */
const P_RA = withRows(flip(P_STAND), {
  4: "cckkkkkkkkkkss",
  5: ".k.kwwwwwwk.s.",
  6: "...kwkwwkwk...",
  8: "..kkwwkkwwkk..",
  13: ".....kk.k.....",
  14: ".......kk.....",
});
const P_RB = withRows(P_RA, { 13: ".....k.kk.....", 14: ".....kk......." });

type Pose = "stand" | "wa" | "wb" | "fa" | "fb" | "ra" | "rb" | "yay";
const POSES: [Pose, Rows][] = [
  ["stand", P_STAND],
  ["wa", P_WA],
  ["wb", P_WB],
  ["fa", P_FA],
  ["fb", P_FB],
  ["ra", P_RA],
  ["rb", P_RB],
  ["yay", P_YAY],
];

/** 雪のつもった木（計算で描く。幅 32） */
const TREE: Rows = (() => {
  const blobs = [
    [16, 13, 10],
    [8.5, 17.5, 6.6],
    [23.5, 17.5, 6.6],
    [16, 7.5, 7.2],
    [11, 10, 5.5],
    [21, 10, 5.5],
  ];
  const inside = (x: number, y: number) => blobs.some(([cx, cy, r]) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r);
  const rows: string[] = [];
  for (let y = 0; y < 33; y++) {
    let s = "";
    for (let x = 0; x < 32; x++) {
      if (y < 25 && inside(x, y)) {
        const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
        if (edge) s += "k";
        else if (!inside(x, y - 2)) s += "w";
        else if (!inside(x, y - 3)) s += "l";
        else if (!inside(x + 2, y + 1) || !inside(x + 1, y + 2)) s += "G";
        else s += (((x * 73856093) ^ (y * 19349663)) >>> 0) % 9 === 0 ? "G" : "g";
      } else if (x >= 13 && x <= 18 && y >= 21 && y <= 31) s += x === 13 || x === 18 ? "k" : x === 17 || (x === 14 && y % 3 === 0) ? "T" : "t";
      else if (y === 32 && x >= 11 && x <= 20) s += "k";
      else if (y === 31 && (x === 12 || x === 19)) s += "k";
      else if (y === 31 && x > 12 && x < 19) s += "t";
      else s += ".";
    }
    rows.push(s);
  }
  return rows;
})();

/* ───── むずかしさ・ことば ───── */

type Side = 0 | 1;
type Mode = "one" | "two";
type LevelId = "easy" | "normal" | "hard";
type Trick = "normal" | "slow" | "fast" | "slowfast" | "pause" | "rush" | "glance";
type Level = {
  name: string;
  /** 1 字の長さ（秒） */
  beat: number;
  /** ふり向いてから、つかまえるまでの よゆう（秒。画面に出ていた時間で数える） */
  grace: number;
  /** じーっと見る時間（秒。この間でばらばら） */
  stare: readonly [number, number];
  lives: number;
  /** 2 回目からの、ことばの速さ（同じものは続けない） */
  tricks: readonly Trick[];
};
const LEVELS: Record<LevelId, Level> = {
  easy: { name: "やさしい", beat: 0.34, grace: 0.62, stare: [1, 1.6], lives: 5, tricks: ["normal", "slow", "slowfast"] },
  normal: { name: "ふつう", beat: 0.27, grace: 0.45, stare: [1, 2], lives: 3, tricks: ["normal", "fast", "slowfast", "pause", "rush"] },
  hard: { name: "むずかしい", beat: 0.21, grace: 0.32, stare: [1.2, 2.5], lives: 3, tricks: ["fast", "slowfast", "pause", "rush", "glance", "glance"] },
};
const LEVEL_IDS: readonly LevelId[] = ["easy", "normal", "hard"];

const CHANT = ["だ", "る", "ま", "さ", "ん", "が", "こ", "ろ", "ん", "だ"] as const;
/** ことばの音（ドからの半音。ソソラソミミ・ソソミ・高いド） */
const MELODY = [7, 7, 9, 7, 4, 4, 7, 7, 4, 12] as const;

/** あるく はやさ（1 秒に、道の何分の 1。いつも同じ） */
const WALK = 0.085;
/** 「いくよー！」・木のほうへ向く・1 字目までの間・よこ向きの絵を出す時間（秒） */
const INTRO = 0.85;
const TURN_T = 0.3;
const LEAD = 0.25;
const SIDE_T = 0.12;
/** タッチしてから、結果の札まで（秒） */
const DONE = 1.1;
/** よゆうとして数える 1 コマの長さの上限（秒。コマ落ちしたぶんは数えない） */
const SEEN_MAX = 0.05;
/** 結果のあと、次を始められるまで（ミリ秒。おしっぱなしの指やキーで、すぐ始まらないように） */
const ARM_MS = 1100;
/** 道（にわの幅・高さに対する割合）。x0・Y0 がスタート、x1・Y1 がしろの前（しろの足もとは CSS の top: 40%） */
const LANES: Record<Mode, readonly { x0: number; x1: number }[]> = {
  one: [{ x0: 0.5, x1: 0.5 }],
  two: [
    { x0: 0.27, x1: 0.41 },
    { x0: 0.73, x1: 0.59 },
  ],
};
const Y0 = 0.92;
const Y1 = 0.5;
/** 足を 1 歩ふみかえる道のり */
const STEP_P = 0.022;
const SIDE_NAME = ["ひだり", "みぎ"] as const;

type Plan = { trick: Trick; times: number[]; glance: { at: number; d: number } | null };

/** 1 回ぶんの ことばの時間割（字が出る時刻。秒） */
function makePlan(lv: Level, round: number, prev: Trick, forced: Trick | null): Plan {
  const pool = round <= 1 ? (["normal"] as const) : lv.tricks.filter((t) => t !== prev);
  const trick: Trick = forced ?? pool[Math.floor(rand() * pool.length)] ?? "normal";
  const beat = lv.beat * (0.94 + rand() * 0.12);
  const mul = (i: number) => {
    if (trick === "slow") return 1.35;
    if (trick === "fast") return 0.68;
    if (trick === "slowfast") return i <= 5 ? 1.45 : 0.62;
    if (trick === "rush") return i <= 6 ? 1.05 : 0.42;
    if (trick === "glance") return 0.9;
    return 1;
  };
  const times: number[] = [];
  let glance: Plan["glance"] = null;
  let t = LEAD;
  for (let i = 0; i < CHANT.length; i++) {
    if (i > 0) t += beat * mul(i) * (0.95 + rand() * 0.1);
    // 「だるまさんが……ころんだ！」（とちゅうで休む）
    if (i === 6 && trick === "pause") t += 0.7 + rand() * 0.8;
    // 「が」のあとに、ちらっ（うしろのまま、目だけ。そのあいだ ことばは止まる）
    if (i === 6 && trick === "glance") {
      const at = times[5] + beat * 0.6;
      const d = 0.75 + rand() * 0.35;
      glance = { at, d };
      t = at + d + beat * 0.5;
    }
    times.push(t);
  }
  return { trick, times, glance };
}

/* ───── 音（［音を出す］の人だけ） ───── */

const sounding = () => getSaved().sound && audioReady();
function sndChar(i: number) {
  if (!sounding()) return;
  const end = i === CHANT.length - 1;
  playNote({ n: MELODY[i], kind: end ? "bell" : "box", v: end ? 0.4 : 0.26 });
}
function sndTurn() {
  if (sounding()) playNote({ n: 0, kind: "swish", v: 0.6 });
}
function sndGlance() {
  if (sounding()) playNote({ n: 16, kind: "pop", v: 0.3 });
}
/** つかまった：やわらかい低い音 */
function sndCaught() {
  if (!sounding()) return;
  playNote({ n: -5, kind: "pluck", v: 0.34 });
  playNote({ n: -12, kind: "pluck", v: 0.3 }, undefined, undefined, 0.15);
}
/** タッチ：8 色の音（ドレミファソラシド）をかけ上がって、ドミソド */
function sndWin() {
  if (!sounding()) return;
  SCALE.forEach((n, k) => playNote({ n, kind: "chip", v: 0.28 }, undefined, undefined, k * 0.07));
  [0, 4, 7, 12].forEach((n) => playNote({ n, kind: "box", v: 0.34 }, undefined, undefined, 0.62));
  playNote({ n: 12, kind: "bell", v: 0.26 }, undefined, undefined, 0.62);
}
function sndFail() {
  if (!sounding()) return;
  [7, 4, 0].forEach((n, k) => playNote({ n: n - 12, kind: "pluck", v: 0.28 }, undefined, undefined, k * 0.16));
}

/* ───── その端末だけの記録（localStorage の muchu-daruma。{ v: 1, … }） ───── */

type Rec = {
  v: 1;
  /** いちばんはやいクリア（ミリ秒。ひとりで・むずかしさごと） */
  best: Partial<Record<LevelId, number>>;
  /** さいごに選んだ遊び方・むずかしさ・バンダナの色（0〜7。ひとり・ふたりの左／ふたりの右） */
  mode: Mode;
  level: LevelId;
  color: number;
  color2: number;
};
const REC_KEY = "muchu-daruma";
const NO_REC: Rec = { v: 1, best: {}, mode: "one", level: "easy", color: 0, color2: 5 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const isColor = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 8;
const isLevel = (x: unknown): x is LevelId => x === "easy" || x === "normal" || x === "hard";
const isMs = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n < 36e5;

function readRec(): Rec {
  try {
    const raw = window.localStorage.getItem(REC_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return NO_REC;
    const o = v as Record<string, unknown>;
    const b = (o.best && typeof o.best === "object" ? o.best : {}) as Record<string, unknown>;
    const best: Partial<Record<LevelId, number>> = {};
    for (const id of LEVEL_IDS) {
      const x = b[id];
      if (isMs(x)) best[id] = x;
    }
    const color = isColor(o.color) ? o.color : NO_REC.color;
    const color2 = isColor(o.color2) && o.color2 !== color ? o.color2 : color === NO_REC.color2 ? NO_REC.color : NO_REC.color2;
    return { v: 1, best, mode: o.mode === "two" ? "two" : "one", level: isLevel(o.level) ? o.level : NO_REC.level, color, color2 };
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
    window.localStorage.setItem(REC_KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  recSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === REC_KEY) {
      recNow = readRec();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

/* ───── 遊びの中身（部品が動き出したときに 1 つ作る。絵は DOM を直接かえる） ───── */

type Phase = "idle" | "play" | "pause" | "over";
type Why = "stop" | "hidden" | "away" | "show";
/** しろ：intro＝いくよー（前）・turnback＝木のほうへ・chant＝言っている・glance＝ちらっ・turn＝ふり向いた（よゆう）・look＝じーっ・done＝おわり */
type St = "intro" | "turnback" | "chant" | "glance" | "turn" | "look" | "done";
type Cfg = { mode: Mode; level: LevelId };
type Result =
  | { k: "clear"; level: LevelId; ms: number; rounds: number; lives: number; prev?: number; better: boolean }
  | { k: "fail"; level: LevelId; rounds: number; far: number }
  | { k: "two"; winner: Side; rounds: number; score: [number, number] };
type Els = {
  field: HTMLElement;
  shiro: HTMLElement;
  bub: HTMLElement;
  msg: HTMLElement;
  fx: HTMLElement;
  chars: HTMLElement[];
  movers: (HTMLElement | null)[];
  sprites: (HTMLElement | null)[];
  pops: (HTMLElement | null)[];
  time: HTMLElement | null;
  round: HTMLElement | null;
};
type Hooks = {
  phase(p: Phase, info?: { r?: Result; why?: Why }): void;
  say(text: string): void;
  lives(n: number): void;
};
type Pl = {
  p: number;
  /** おしているもの（キー・指。1 つでもあれば あるく） */
  hold: Set<string>;
  /** つかまったあと、次のことばまで動かない */
  lock: boolean;
  /** スタートへもどっているとき（経った秒。-1 は もどっていない） */
  backT: number;
  backFrom: number;
  backDur: number;
  fz: "fa" | "fb";
  moving: boolean;
  far: number;
  popUntil: number;
  /** 画面に出したもの（同じなら書かない） */
  pose: string;
  dx: number;
  dy: number;
  popOn: boolean;
};
const newPl = (): Pl => ({ p: 0, hold: new Set(), lock: false, backT: -1, backFrom: 0, backDur: 0, fz: "fa", moving: false, far: 0, popUntil: 0, pose: "", dx: NaN, dy: NaN, popOn: false });

type Game = {
  setup(c: Cfg): void;
  start(c: Cfg): void;
  pause(why: Why): void;
  resume(): void;
  quit(): void;
  press(s: Side, id: string): void;
  release(id: string): void;
  visible(v: boolean): void;
  phase(): Phase;
  destroy(): void;
  /** 確かめる用（手元の画面だけ） */
  dev: { peek(): unknown; warp(s: Side, p: number): void; turn(): void; speed(k: number): void; trick(t: Trick): void };
};

function createGame(els: Els, hooks: Hooks): Game {
  let cfg: Cfg = { mode: "one", level: "easy" };
  let phase: Phase = "idle";
  let st: St = "intro";
  let stT = 0;
  let raf = 0;
  let last = 0;
  let startAt = 0;
  let seen = true;
  let dead = false;
  /** 遊んだ時間（秒。はじめの「いくよー」と、止めていたあいだは数えない） */
  let clock = 0;
  let round = 0;
  /** つづきから（だるまさんの回数を増やさない） */
  let again = false;
  let plan: Plan = { trick: "normal", times: [], glance: null };
  let chantT = 0;
  let shown = 0;
  let glanced = false;
  let seenT = 0;
  let lookT = 0;
  let stare = 1.5;
  /** つかまえたとき、びっくり顔をやめる時刻（look の中の秒。-1 は、この回はつかまえていない） */
  let ohUntil = -1;
  let squinted = false;
  let doneFor = DONE;
  let lives = 3;
  let winner: Side | -1 = -1;
  let failed = false;
  let walkK = 1;
  let forced: Trick | null = null;
  let W = 0;
  let H = 0;
  const score: [number, number] = [0, 0];
  const pls: [Pl, Pl] = [newPl(), newPl()];
  let fxN = 0;
  let fxUntil = 0;
  let sPose = "";
  let sFace = "";
  let bMode = "";
  let bText: string | null = null;
  let bShown = -1;
  let tenths = -1;
  let roundShown = -1;

  const count = () => (cfg.mode === "two" ? 2 : 1);
  const setSt = (s: St) => {
    st = s;
    stT = 0;
  };

  /* 絵 */
  function shiroLook(): [string, string] {
    if (phase === "idle" || st === "intro") return ["front", "n"];
    if (st === "turnback") return [stT < SIDE_T ? "side" : "back", "n"];
    if (st === "chant") return ["back", "n"];
    if (st === "glance") return ["peek", "n"];
    if (st === "turn") return [stT < SIDE_T ? "side" : "front", "n"];
    if (st === "look") return ["front", lookT < ohUntil ? "oh" : squinted || ohUntil > 0 ? "sq" : "n"];
    if (failed) return ["front", "hp"];
    return [stT < SIDE_T && winner !== -1 ? "side" : "front", stT < 0.55 ? "oh" : "hp"];
  }
  function bubble(): [string, string, number] {
    if (phase === "idle") return ["msg", "あそぼ！", 0];
    if (st === "intro") return ["msg", again ? "つづきから\nいくよ！" : "いくよー！", 0];
    if (st === "turnback") return ["chant", "", 0];
    if (st === "look" && ohUntil > 0) return ["msg", "うごいた！", 0];
    if (st === "done") return ["msg", failed ? "みーつけた！" : "わっ！\nおみごと！", 0];
    return ["chant", "", shown];
  }
  function poseOf(pl: Pl, s: Side): string {
    if (pl.backT >= 0) return Math.floor(pl.backT / 0.14) % 2 ? "rb" : "ra";
    if (phase === "idle") return "stand";
    if (st === "done" && winner === s) return "yay";
    if (pl.moving) return Math.floor(pl.p / STEP_P) % 2 ? "wb" : "wa";
    if (st === "turn" || st === "look" || (st === "done" && failed)) return pl.fz;
    return "stand";
  }
  function showFx(text: string, now: number) {
    els.fx.textContent = text;
    fxN++;
    els.fx.dataset.n = String(fxN % 2);
    els.fx.classList.add("is-on");
    fxUntil = now + 950;
  }
  function render(now: number) {
    const [pose, face] = shiroLook();
    if (pose !== sPose) els.shiro.dataset.pose = sPose = pose;
    if (face !== sFace) els.shiro.dataset.face = sFace = face;
    const [mode, text, k] = bubble();
    if (mode !== bMode) els.bub.dataset.mode = bMode = mode;
    if (text !== bText) els.msg.textContent = bText = text;
    if (k !== bShown) {
      bShown = k;
      els.chars.forEach((c, i) => c.classList.toggle("is-on", i < k));
    }
    if (fxUntil && now > fxUntil) {
      fxUntil = 0;
      els.fx.classList.remove("is-on");
    }
    const lanes = LANES[cfg.mode];
    for (let i = 0; i < 2; i++) {
      const s = i as Side;
      const pl = pls[s];
      const mv = els.movers[s];
      const sp = els.sprites[s];
      const lane = lanes[s];
      if (!mv || !sp || !lane) continue;
      const dx = Math.round((lane.x1 - lane.x0) * pl.p * W * 10) / 10;
      const dy = Math.round((Y1 - Y0) * pl.p * H * 10) / 10;
      if (dx !== pl.dx || dy !== pl.dy) {
        pl.dx = dx;
        pl.dy = dy;
        mv.style.transform = dx || dy ? `translate3d(${dx}px, ${dy}px, 0)` : "";
      }
      const ps = poseOf(pl, s);
      if (ps !== pl.pose) sp.dataset.pose = pl.pose = ps;
      const pop = els.pops[s];
      const popOn = now < pl.popUntil;
      if (pop && popOn !== pl.popOn) {
        pl.popOn = popOn;
        pop.classList.toggle("is-on", popOn);
      }
    }
    const t = Math.floor(clock * 10);
    if (t !== tenths && els.time) {
      tenths = t;
      els.time.textContent = `${(t / 10).toFixed(1)}\u00a0秒`;
    }
    if (round !== roundShown && els.round) {
      roundShown = round;
      els.round.textContent = round > 0 ? `だるまさん ${round}\u00a0回目` : "";
    }
  }

  /* 動き */
  function reset() {
    setSt("intro");
    clock = 0;
    round = 0;
    again = false;
    shown = 0;
    chantT = 0;
    glanced = false;
    winner = -1;
    failed = false;
    ohUntil = -1;
    squinted = false;
    lives = LEVELS[cfg.level].lives;
    pls[0] = newPl();
    pls[1] = newPl();
    fxUntil = 0;
    els.fx.classList.remove("is-on");
  }
  function beginChant() {
    if (!again) round++;
    again = false;
    plan = makePlan(LEVELS[cfg.level], round, plan.trick, forced);
    forced = null;
    chantT = 0;
    shown = 0;
    glanced = false;
    for (const pl of pls) {
      pl.lock = false;
      pl.fz = rand() < 0.5 ? "fa" : "fb";
    }
    setSt("chant");
  }
  function turn(now: number) {
    setSt("turn");
    seenT = 0;
    lookT = 0;
    ohUntil = -1;
    squinted = false;
    const lv = LEVELS[cfg.level];
    stare = lv.stare[0] + rand() * (lv.stare[1] - lv.stare[0]);
    showFx("くるっ", now);
    sndTurn();
    hooks.say("しろが ふり向いた！");
  }
  function caught(s: Side, now: number) {
    const pl = pls[s];
    pl.lock = true;
    pl.backFrom = pl.p;
    pl.backT = 0;
    pl.backDur = 0.4 + 0.8 * pl.p;
    pl.popUntil = now + 1100;
    ohUntil = lookT + 0.8;
    stare = Math.max(stare, lookT + 1.1);
    showFx("あっ！", now);
    sndCaught();
    if (cfg.mode === "two") {
      hooks.say(`${SIDE_NAME[s]}の人が うごいた！ スタートに もどります`);
      return;
    }
    lives = Math.max(0, lives - 1);
    hooks.lives(lives);
    if (lives > 0) {
      hooks.say(`うごいた！ スタートに もどります。のこり ${lives}\u00a0回`);
      return;
    }
    failed = true;
    doneFor = pl.backDur + 0.5;
    setSt("done");
    hooks.say("うごいた！ のこりが なくなりました");
  }
  function touch(s: Side, now: number) {
    winner = s;
    pls[s].p = 1;
    doneFor = DONE;
    setSt("done");
    showFx("タッチ！", now);
    sndWin();
    for (const pl of pls) pl.hold.clear();
    hooks.say(cfg.mode === "two" ? `${SIDE_NAME[s]}の人が タッチ！` : "タッチ！");
  }
  function finish() {
    phase = "over";
    window.cancelAnimationFrame(raf);
    raf = 0;
    for (const pl of pls) {
      pl.hold.clear();
      pl.moving = false;
    }
    let r: Result;
    if (failed) {
      r = { k: "fail", level: cfg.level, rounds: round, far: pls[0].far };
      sndFail();
    } else if (cfg.mode === "two" && winner !== -1) {
      score[winner]++;
      r = { k: "two", winner, rounds: round, score: [score[0], score[1]] };
    } else {
      const ms = Math.max(100, Math.round(clock * 1000));
      const rec = getRec();
      const prev = rec.best[cfg.level];
      const better = prev === undefined || ms < prev;
      if (better) saveRec({ ...rec, best: { ...rec.best, [cfg.level]: ms } });
      r = { k: "clear", level: cfg.level, ms, rounds: round, lives, prev, better };
    }
    render(stamp());
    hooks.phase("over", { r });
  }

  function tick(dt: number, vis: number, now: number) {
    stT += dt;
    if (st !== "intro" && st !== "done") clock += dt;
    if (st === "intro") {
      if (stT >= INTRO) setSt("turnback");
    } else if (st === "turnback") {
      if (stT >= TURN_T) beginChant();
    } else if (st === "chant" || st === "glance") {
      chantT += dt;
      const g = plan.glance;
      if (g && !glanced && chantT >= g.at) {
        glanced = true;
        setSt("glance");
        showFx("ちらっ", now);
        sndGlance();
        hooks.say("しろが ちらっと見た。ふり向いていないので、セーフ");
      }
      if (st === "glance" && g && chantT >= g.at + g.d) setSt("chant");
      while (st === "chant" && shown < CHANT.length && chantT >= plan.times[shown]) {
        sndChar(shown);
        shown++;
        if (shown === CHANT.length) turn(now);
      }
    } else if (st === "turn") {
      // よゆうは、画面に出ていた時間で数える
      seenT += vis;
      if (seenT >= LEVELS[cfg.level].grace) {
        setSt("look");
        lookT = 0;
      }
    } else if (st === "look") {
      lookT += dt;
      if (!squinted && ohUntil < 0 && lookT >= 0.5) {
        squinted = true;
        showFx("じーっ", now);
      }
      if (lookT >= stare) {
        setSt("turnback");
        hooks.say("しろが うしろを向いた。いまのうちに すすもう");
      }
    } else if (stT >= doneFor) {
      finish();
      return;
    }
    // あそぶ子
    for (let i = 0; i < count(); i++) {
      const s = i as Side;
      const pl = pls[s];
      pl.moving = false;
      if (pl.backT >= 0) {
        pl.backT += dt;
        const k = Math.min(1, pl.backT / pl.backDur);
        pl.p = pl.backFrom * (1 - k * k * (3 - 2 * k));
        if (k >= 1) {
          pl.backT = -1;
          pl.p = 0;
        }
        continue;
      }
      if (st === "done" || st === "intro" || pl.lock || pl.hold.size === 0) continue;
      // しろが見ているときに動いた
      if (st === "look") {
        caught(s, now);
        continue;
      }
      pl.p = Math.min(1, pl.p + WALK * walkK * dt);
      pl.far = Math.max(pl.far, pl.p);
      pl.moving = true;
      if (pl.p >= 1) {
        touch(s, now);
        break;
      }
    }
  }

  function kick() {
    if (!raf && phase === "play" && !dead) raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (phase !== "play" || dead) return;
    // にわが見えなくなったら止める（タッチのあとは、結果の札まで そのまま）
    if (!seen && st !== "done" && now - startAt > 800) {
      pauseGame("away");
      return;
    }
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    tick(dt, Math.min(dt, SEEN_MAX), now);
    if (phase !== "play") return;
    render(now);
    kick();
  }

  function pauseGame(why: Why) {
    if (phase !== "play" || st === "done") return;
    if (why === "away" && stamp() - startAt < 800) return;
    phase = "pause";
    window.cancelAnimationFrame(raf);
    raf = 0;
    for (const pl of pls) {
      pl.hold.clear();
      pl.moving = false;
      if (pl.backT >= 0) {
        pl.backT = -1;
        pl.p = 0;
      }
    }
    render(stamp());
    hooks.phase("pause", { why });
  }

  const ro =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((es) => {
          const r = es[es.length - 1]?.contentRect;
          if (!r) return;
          W = r.width;
          H = r.height;
          render(stamp());
        });
  const onResize = () => {
    W = els.field.clientWidth;
    H = els.field.clientHeight;
    render(stamp());
  };
  if (ro) ro.observe(els.field);
  else window.addEventListener("resize", onResize);
  onResize();

  return {
    setup(c) {
      if (phase === "play" || phase === "pause") return;
      cfg = c;
      phase = "idle";
      reset();
      render(stamp());
    },
    start(c) {
      if (dead || phase === "play" || phase === "pause") return;
      cfg = c;
      reset();
      phase = "play";
      startAt = stamp();
      last = startAt;
      hooks.lives(lives);
      hooks.phase("play");
      hooks.say("はじまるよ。しろが うしろを向いているあいだに、おして すすもう");
      render(startAt);
      kick();
    },
    pause: pauseGame,
    resume() {
      if (phase !== "pause") return;
      phase = "play";
      again = round > 0;
      setSt("intro");
      startAt = stamp();
      last = startAt;
      hooks.phase("play");
      render(startAt);
      kick();
    },
    quit() {
      if (phase !== "pause") return;
      phase = "idle";
      reset();
      render(stamp());
      hooks.phase("idle");
    },
    press(s, id) {
      if (dead || (s === 1 && cfg.mode === "one")) return;
      pls[s].hold.add(id);
    },
    release(id) {
      for (const pl of pls) pl.hold.delete(id);
    },
    visible(v) {
      seen = v;
      if (!v) pauseGame("away");
    },
    phase: () => phase,
    destroy() {
      dead = true;
      phase = "idle";
      window.cancelAnimationFrame(raf);
      raf = 0;
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
    },
    dev: {
      peek: () => ({
        phase,
        loop: raf !== 0,
        st,
        round,
        shown,
        trick: plan.trick,
        clock: Math.round(clock * 100) / 100,
        grace: LEVELS[cfg.level].grace,
        lives,
        mode: cfg.mode,
        level: cfg.level,
        size: [Math.round(W), Math.round(H)],
        players: pls.slice(0, count()).map((pl) => ({ p: Math.round(pl.p * 1000) / 1000, hold: [...pl.hold], lock: pl.lock, back: pl.backT >= 0, pose: pl.pose })),
      }),
      warp(s, p) {
        const pl = pls[s];
        if (!pl || pl.backT >= 0) return;
        pl.p = Math.max(0, Math.min(0.999, p));
        pl.far = Math.max(pl.far, pl.p);
        render(stamp());
      },
      turn() {
        if (phase !== "play" || (st !== "chant" && st !== "glance")) return;
        shown = CHANT.length;
        turn(stamp());
      },
      speed(k) {
        walkK = k > 0 ? k : 1;
      },
      trick(t) {
        forced = t;
      },
    },
  };
}

/* ───── 画面 ───── */

type View = { k: "idle" } | { k: "play" } | { k: "pause"; why: Why } | { k: "over"; r: Result };

const WHY: Record<Why, string> = {
  stop: "止めました。",
  hidden: "ほかの画面に移ったので、止めました。",
  away: "にわが見えなくなったので、止めました。",
  show: "白紙の演出が始まったので、止めました。",
};
/** 時間（ミリ秒）を「12.3 秒」「1 分 5.2 秒」に */
function secText(ms: number) {
  const s = Math.floor(ms / 100) / 10;
  return s < 60 ? `${s.toFixed(1)}\u00a0秒` : `${Math.floor(s / 60)}\u00a0分 ${(s % 60).toFixed(1)}\u00a0秒`;
}
function resultText(r: Result) {
  if (r.k === "clear") {
    const rec = r.prev === undefined ? "はじめてのクリアです。" : r.better ? "新記録です！" : `ベストは ${secText(r.prev)}。`;
    return `クリア！ ${secText(r.ms)}。だるまさん ${r.rounds}\u00a0回。${rec}`;
  }
  if (r.k === "fail") return `みつかっちゃった！ ${r.far >= 0.75 ? "あと すこしでした。" : ""}もう一回 あそべます。`;
  return `${SIDE_NAME[r.winner]}の人の かち！ ひだり ${r.score[0]}\u00a0勝・みぎ ${r.score[1]}\u00a0勝。`;
}
const pct = (v: number) => `${(v * 100).toFixed(2)}%`;

/** バンダナの色を選ぶ札（8 色。ふたりでは、ひだり・みぎの 2 列） */
function ColorRow({ label, sel, other, disabled, onPick }: { label: string; sel: number; other: number | null; disabled: boolean; onPick: (i: number) => void }) {
  return (
    <div className="hs-dr-cl" role="group" aria-label={label}>
      <p className="hs-dr-cl-h" aria-hidden="true">
        {label}
      </p>
      <div className="hs-dr-sws">
        {DYES.map((c, i) => (
          <button
            key={c}
            type="button"
            className={i === other ? "hs-dr-sw is-other" : "hs-dr-sw"}
            style={{ color: c }}
            aria-pressed={sel === i}
            aria-label={i === other ? `${COLOR_NAMES[i]}（あいての色。えらぶと 入れかわります）` : COLOR_NAMES[i]}
            disabled={disabled}
            onClick={() => onPick(i)}
          >
            <Sprite name="bandana" size={30} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function SecretDaruma() {
  const rec = useRec();
  const { sound } = useSaved();
  const [view, setView] = useState<View>({ k: "idle" });
  const [said, setSaid] = useState("");
  const [lives, setLives] = useState(0);
  const [armed, setArmed] = useState(true);
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const gameRef = useRef<Game | null>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const shiroRef = useRef<HTMLDivElement>(null);
  const bubRef = useRef<HTMLDivElement>(null);
  const msgRef = useRef<HTMLSpanElement>(null);
  const fxRef = useRef<HTMLSpanElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const roundRef = useRef<HTMLSpanElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const charRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const mvRefs = useRef<(HTMLDivElement | null)[]>([null, null]);
  const plRefs = useRef<(HTMLDivElement | null)[]>([null, null]);
  const popRefs = useRef<(HTMLSpanElement | null)[]>([null, null]);
  const timers = useRef<number[]>([]);

  const { mode, level } = rec;
  const c0 = rec.color;
  const c1 = rec.color2;

  useEffect(() => {
    const field = fieldRef.current;
    const shiro = shiroRef.current;
    const bub = bubRef.current;
    const msg = msgRef.current;
    const fx = fxRef.current;
    if (!field || !shiro || !bub || !msg || !fx) return;
    const tm = timers.current;
    const g = createGame(
      {
        field,
        shiro,
        bub,
        msg,
        fx,
        chars: charRefs.current.filter((x): x is HTMLSpanElement => !!x),
        movers: [...mvRefs.current],
        sprites: [...plRefs.current],
        pops: [...popRefs.current],
        time: timeRef.current,
        round: roundRef.current,
      },
      {
        phase(p, info) {
          if (p === "play") setView({ k: "play" });
          else if (p === "pause") {
            const why = info?.why ?? "stop";
            setView({ k: "pause", why });
            setSaid(`${WHY[why]}［つづける］で、しろが また言いはじめます。`);
          } else if (p === "over" && info?.r) {
            const r = info.r;
            setView({ k: "over", r });
            setSaid(resultText(r));
            if (r.k === "two") setScore(r.score);
            setArmed(false);
            tm.push(window.setTimeout(() => setArmed(true), ARM_MS));
            // きょうのおねがい・ひみつは、結果の札が出てから（遊んでいる所に、知らせがかぶらないように）
            if (r.k !== "fail")
              tm.push(
                window.setTimeout(() => {
                  track("daruma");
                  if (r.k === "clear" && r.level === "hard") unlock("daruma");
                }, 600),
              );
          } else {
            setView({ k: "idle" });
            setSaid("やめました。［はじめる］で、また あそべます。");
          }
        },
        say: setSaid,
        lives: setLives,
      },
    );
    gameRef.current = g;

    // 止める：ほかのタブ・アプリへ移った・ウィンドウから出た・白紙の演出が始まった・にわが 4 分の 3 より多くかくれた
    const onVis = () => {
      if (document.hidden) g.pause("hidden");
    };
    const onBlur = () => g.pause("hidden");
    // キーをはなしたのは、どこにいても受けとる（おしっぱなしにならないように）
    const onKeyUp = (e: KeyboardEvent) => g.release(`k${e.code || e.key.toLowerCase()}`);
    const off = on((e) => {
      if (e.type === "play") g.pause("show");
    });
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (es) => {
              const e = es[es.length - 1];
              if (e) g.visible(e.intersectionRatio >= 0.25);
            },
            { threshold: [0, 0.25, 0.6] },
          );
    io?.observe(field);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    window.addEventListener("keyup", onKeyUp);

    // 確かめる用（手元の画面だけ。本番には入れない）
    const wnd = window as unknown as Record<string, unknown>;
    if (process.env.NODE_ENV !== "production") wnd.__muchuDaruma = g.dev;

    return () => {
      off();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keyup", onKeyUp);
      for (const t of tm) window.clearTimeout(t);
      if (process.env.NODE_ENV !== "production") delete wnd.__muchuDaruma;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // 遊び方・むずかしさが変わったら、にわを はじめの形に
  useEffect(() => {
    gameRef.current?.setup({ mode, level });
  }, [mode, level]);

  const busy = view.k === "play" || view.k === "pause";
  const playing = view.k === "play";

  /** 始める（もう一回も）。音の用意は、押したこのときに。にわを選んで（キーで あるけるように）、ボタンまで見えるように */
  const begin = (lv: LevelId = level) => {
    primeAudio();
    const g = gameRef.current;
    if (!g) return false;
    if (view.k === "over" && !armed) return false;
    g.start({ mode, level: lv });
    fieldRef.current?.focus({ preventScroll: true });
    const b = playRef.current;
    if (b) {
      const r = b.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) b.scrollIntoView({ block: r.height > window.innerHeight ? "start" : "nearest", behavior: calm() ? "auto" : "smooth" });
    }
    return true;
  };
  const goOn = () => {
    primeAudio();
    gameRef.current?.resume();
    fieldRef.current?.focus({ preventScroll: true });
  };
  const stop = () => {
    gameRef.current?.pause("stop");
    timers.current.push(window.setTimeout(() => goRef.current?.focus({ preventScroll: true }), 60));
  };
  /** 遊んでいないときは、始める・つづける（始められなければ false） */
  const wake = () => {
    const g = gameRef.current;
    if (!g) return false;
    primeAudio();
    const ph = g.phase();
    if (ph === "pause") goOn();
    else if (ph === "idle" || ph === "over") return begin();
    return true;
  };

  const pickMode = (m: Mode) => {
    if (busy) return;
    if (view.k === "over") setView({ k: "idle" });
    gameRef.current?.setup({ mode: m, level });
    saveRec({ ...getRec(), mode: m });
  };
  const pickLevel = (id: LevelId) => {
    if (busy) return;
    if (view.k === "over") setView({ k: "idle" });
    gameRef.current?.setup({ mode, level: id });
    saveRec({ ...getRec(), level: id });
  };
  /** むずかしさをかえて、すぐ始める（結果の札から） */
  const playLevel = (id: LevelId) => {
    if (!armed) return;
    saveRec({ ...getRec(), level: id });
    begin(id);
  };
  const pickColor = (which: Side, i: number) => {
    if (busy) return;
    const r = getRec();
    if (which === 0) saveRec({ ...r, color: i, color2: r.color2 === i ? r.color : r.color2 });
    else saveRec({ ...r, color2: i, color: r.color === i ? r.color2 : r.color });
  };

  // 札のまわり（ボタンでない所）を押しても、始まる・つづく
  const panelClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (view.k === "idle") begin();
    else if (view.k === "pause") goOn();
  };

  /* 指・マウス：おしているあいだ あるく（ボタンの外へ指がずれても、はなすまで） */
  const holdDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const g = gameRef.current;
    if (!g) return;
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 古いブラウザ */
    }
    el.dataset.down = "1";
    if (!wake()) return;
    g.press(el.dataset.side === "1" ? 1 : 0, `p${e.pointerId}`);
  };
  const fieldDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const g = gameRef.current;
    if (!g || g.phase() !== "play") return;
    primeAudio();
    const el = e.currentTarget;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 古いブラウザ */
    }
    const r = el.getBoundingClientRect();
    g.press(mode === "two" && e.clientX >= r.left + r.width / 2 ? 1 : 0, `p${e.pointerId}`);
  };
  const ptrUp = (e: ReactPointerEvent<HTMLElement>) => {
    delete e.currentTarget.dataset.down;
    gameRef.current?.release(`p${e.pointerId}`);
    // スマホは、指をはなしたときにしか音の用意ができない
    if (e.type === "pointerup" && !audioReady()) primeAudio();
  };

  /* キー：にわ・大きなボタンを選んでいるとき（ほかのボタンの上のスペース・Enter は、そのボタンにまかせる） */
  const keyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const g = gameRef.current;
    if (!g) return;
    const key = e.key.toLowerCase();
    if (key === "escape") {
      if (g.phase() === "play") {
        e.preventDefault();
        g.pause("stop");
      }
      return;
    }
    const t = e.target as HTMLElement;
    const hold = t.closest<HTMLElement>(".hs-dr-hold");
    const onField = t === fieldRef.current;
    const isF = e.code === "KeyF" || key === "f";
    const isJ = e.code === "KeyJ" || key === "j";
    const isGo = e.code === "Space" || key === " " || key === "spacebar" || key === "enter";
    let side: Side | null = null;
    if (isF || isJ) side = mode === "two" && isJ ? 1 : 0;
    else if (isGo && hold) side = hold.dataset.side === "1" ? 1 : 0;
    else if (isGo && onField) side = mode === "one" ? 0 : null;
    else return;
    e.preventDefault();
    if (e.repeat || !wake()) return;
    if (side !== null) g.press(side, `k${e.code || key}`);
  };

  const r = view.k === "over" ? view.r : null;
  const lv = LEVELS[level];
  const shownLives = view.k === "idle" ? lv.lives : lives;
  const maxLives = r && r.k !== "two" ? LEVELS[r.level].lives : lv.lives;
  const nextLv = LEVEL_IDS[LEVEL_IDS.indexOf(level) + 1];

  return (
    <section className="hm-sec hs-dr" aria-labelledby="hs-dr-h">
      <div className="hm-wrap">
        <h2 id="hs-dr-h" className="hm-h2 px-title">
          だるまさんがころんだ
        </h2>
        <p className="hm-lead">
          <span className="keep">しろが うしろを 向いている あいだに、</span>
          <span className="keep">そーっと 近づこう。</span>
          <span className="keep">ふり向いたら、</span>
          <span className="keep">ピタッと とまってね。</span>
        </p>

        <div className={sound ? "hs-dr-game is-sound" : "hs-dr-game"}>
          <div className="hs-dr-setup">
            <div className="hs-dr-seg is-mode" role="group" aria-label="あそびかた">
              <button type="button" aria-pressed={mode === "one"} disabled={busy} onClick={() => pickMode("one")}>
                <span>ひとりで</span>
                <small>しろに タッチ</small>
              </button>
              <button type="button" aria-pressed={mode === "two"} disabled={busy} onClick={() => pickMode("two")}>
                <span>ふたりで</span>
                <small>
                  <span className="keep">どっちが</span>
                  <span className="keep">はやい？</span>
                </small>
              </button>
            </div>
            <div className="hs-dr-seg is-level" role="group" aria-label="むずかしさ">
              {LEVEL_IDS.map((id) => {
                const b = rec.best[id];
                return (
                  <button key={id} type="button" aria-pressed={level === id} disabled={busy} onClick={() => pickLevel(id)}>
                    <span>{LEVELS[id].name}</span>
                    <small>{b !== undefined ? `ベスト ${secText(b)}` : "未クリア"}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div ref={playRef} className="hs-dr-play" onKeyDown={keyDown}>
            <div className="hs-dr-box">
              <div className={`hs-dr-hud is-${mode}`}>
                <div className="hs-dr-hud-l">
                  {mode === "one" ? (
                    <p className="hs-dr-lives" style={{ color: DYES[c0] }}>
                      {Array.from({ length: maxLives }, (_, i) => (
                        <span key={i} className={i < shownLives ? "is-on" : undefined}>
                          <Sprite name="bandana" size={16} />
                        </span>
                      ))}
                      <span className="sr-only">{`のこり ${shownLives}\u00a0回`}</span>
                    </p>
                  ) : (
                    <p className="hs-dr-who" style={{ "--c": DYES[c0] } as CSSProperties}>
                      <i aria-hidden="true" />
                      <span>ひだり</span>
                      <b>
                        <span aria-hidden="true">{score[0]}</span>
                        <span className="sr-only">{`${score[0]}\u00a0勝`}</span>
                      </b>
                    </p>
                  )}
                </div>
                <button type="button" className="hs-dr-stop" onClick={stop} disabled={!playing}>
                  とめる
                </button>
                <div className="hs-dr-hud-r">
                  {mode === "two" && (
                    <p className="hs-dr-who is-r" style={{ "--c": DYES[c1] } as CSSProperties}>
                      <b>
                        <span aria-hidden="true">{score[1]}</span>
                        <span className="sr-only">{`${score[1]}\u00a0勝`}</span>
                      </b>
                      <span>みぎ</span>
                      <i aria-hidden="true" />
                    </p>
                  )}
                  <p className="hs-dr-clock">
                    <span ref={timeRef} className="hs-dr-time" />
                    <span ref={roundRef} className="hs-dr-round" />
                  </p>
                </div>
              </div>

              <div
                ref={fieldRef}
                className={`hs-dr-field is-${mode}${playing ? " is-live" : ""}`}
                tabIndex={0}
                role="group"
                aria-label={mode === "two" ? "にわ（左半分と右半分が、それぞれの道。おしているあいだ あるく）" : "にわ（おしているあいだ あるく）"}
                aria-describedby="hs-dr-how"
                onPointerDown={fieldDown}
                onPointerUp={ptrUp}
                onPointerCancel={ptrUp}
                onLostPointerCapture={ptrUp}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span className="hs-dr-startline" style={{ top: pct(Y0) }} aria-hidden="true">
                  <span>スタート</span>
                </span>
                <Pixels rows={TREE} size={96} className="hs-dr-tree" />
                <div ref={shiroRef} className="hs-dr-shiro" data-pose="front" data-face="n" aria-hidden="true">
                  <Pixels rows={S_BACK} size={60} className="is-back" />
                  <Pixels rows={S_PEEK} size={60} className="is-peek" />
                  <Pixels rows={S_SIDE} size={60} className="is-side" />
                  <Pixels rows={S_FRONT} size={60} className="is-n" />
                  <Pixels rows={S_SQ} size={60} className="is-sq" />
                  <Pixels rows={S_OH} size={60} className="is-oh" />
                  <Pixels rows={S_HP} size={60} className="is-hp" />
                </div>
                <span ref={fxRef} className="hs-dr-fx" aria-hidden="true" />
                <div ref={bubRef} className="hs-dr-bub" data-mode="msg" aria-hidden="true">
                  <span ref={msgRef} className="hs-dr-msg" />
                  <span className="hs-dr-say">
                    {[CHANT.slice(0, 6), CHANT.slice(6)].map((part, j) => (
                      <span key={j} className="hs-dr-w">
                        {part.map((ch, k) => {
                          const i = j * 6 + k;
                          return (
                            <span
                              key={i}
                              ref={(el) => {
                                charRefs.current[i] = el;
                              }}
                              className={i === CHANT.length - 1 ? "hs-dr-ch is-end" : "hs-dr-ch"}
                            >
                              <b>{ch}</b>
                              <i>♪</i>
                            </span>
                          );
                        })}
                        {j === 1 && <span className="hs-dr-ex">！</span>}
                      </span>
                    ))}
                  </span>
                </div>
                {([0, 1] as const).map((i) => {
                  const lane = LANES[mode][i] ?? LANES.two[i];
                  return (
                    <div
                      key={i}
                      ref={(el) => {
                        mvRefs.current[i] = el;
                      }}
                      className={i === 1 && mode === "one" ? "hs-dr-mv is-off" : "hs-dr-mv"}
                      style={{ left: pct(lane.x0), top: pct(Y0), color: DYES[i ? c1 : c0] }}
                    >
                      <div
                        ref={(el) => {
                          plRefs.current[i] = el;
                        }}
                        className="hs-dr-pl"
                        data-pose="stand"
                      >
                        {POSES.map(([k, rows]) => (
                          <Pixels key={k} rows={rows} size={42} className={`is-${k}`} />
                        ))}
                      </div>
                      <span
                        ref={(el) => {
                          popRefs.current[i] = el;
                        }}
                        className="hs-dr-pop"
                        aria-hidden="true"
                      >
                        ！
                      </span>
                    </div>
                  );
                })}
                {view.k !== "play" && (
                  <div className={`hs-dr-panel is-${view.k}`} onClick={panelClick}>
                    {view.k === "idle" && (
                      <div className="hs-dr-card">
                        <button type="button" className="hm-btn hm-btn--main hs-dr-go" onClick={() => begin()}>
                          <span aria-hidden="true">▶</span>
                          はじめる
                        </button>
                        <p className="hs-dr-sub">
                          {mode === "two" ? (
                            <>
                              <span className="keep">先に しろに</span>
                              <span className="keep">タッチしたほうの かち</span>
                            </>
                          ) : (
                            <>
                              <span className="keep">しろに タッチできたら</span>
                              <span className="keep">クリア！</span>
                            </>
                          )}
                        </p>
                      </div>
                    )}
                    {view.k === "pause" && (
                      <div className="hs-dr-card">
                        <p className="hs-dr-title">ひと休み</p>
                        <p className="hs-dr-why">{WHY[view.why]}</p>
                        <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-dr-go" onClick={goOn}>
                          <span aria-hidden="true">▶</span>
                          つづける
                        </button>
                        <button type="button" className="hs-dr-quit" onClick={() => gameRef.current?.quit()}>
                          やめる
                        </button>
                      </div>
                    )}
                    {r && (
                      <div className={`hs-dr-card is-result${r.k === "fail" ? "" : " is-win"}`}>
                        {r.k !== "fail" && (
                          <span className="hs-dr-conf" aria-hidden="true">
                            {DYES.map((c) => (
                              <i key={c} style={{ background: c }} />
                            ))}
                          </span>
                        )}
                        {r.k === "clear" && (
                          <>
                            <p className="hs-dr-res px-title">クリア！</p>
                            <p className="hs-dr-big">{secText(r.ms)}</p>
                            <p className="hs-dr-rec">
                              <span className="keep">{`だるまさん ${r.rounds}\u00a0回`}</span>
                              <span className="keep">{`のこり ${r.lives}\u00a0回`}</span>
                            </p>
                            <p className="hs-dr-tags">
                              {r.prev === undefined ? (
                                <span className="hs-dr-tag is-gold">はじめてのクリア！</span>
                              ) : r.better ? (
                                <>
                                  <span className="hs-dr-tag is-gold">新記録！</span>
                                  <span className="hs-dr-was">{`これまで ${secText(r.prev)}`}</span>
                                </>
                              ) : (
                                <span className="hs-dr-was">{`ベスト ${secText(r.prev)}`}</span>
                              )}
                              {r.level === "hard" && <span className="hs-dr-tag is-gold">だるまさん名人！</span>}
                            </p>
                          </>
                        )}
                        {r.k === "fail" && (
                          <>
                            <p className="hs-dr-res">みつかっちゃった！</p>
                            <p className="hs-dr-rec">{r.far >= 0.75 ? "あと すこし！" : "また ちょうせんしてね"}</p>
                            <p className="hs-dr-far" aria-hidden="true">
                              <i style={{ width: pct(r.far) }} />
                            </p>
                          </>
                        )}
                        {r.k === "two" && (
                          <>
                            <p className="hs-dr-res px-title">
                              <span className="hs-dr-win-i" style={{ color: DYES[r.winner ? c1 : c0] }}>
                                <Sprite name="bandana" size={26} />
                              </span>
                              {`${SIDE_NAME[r.winner]}の人の かち！`}
                            </p>
                            <p className="hs-dr-score">
                              <span>ひだり</span>
                              <b>{r.score[0]}</b>
                              <span aria-hidden="true">−</span>
                              <b>{r.score[1]}</b>
                              <span>みぎ</span>
                            </p>
                            <p className="hs-dr-rec">{`だるまさん ${r.rounds}\u00a0回`}</p>
                          </>
                        )}
                        <div className="hs-dr-btns">
                          <button type="button" className="hm-btn hm-btn--main hs-dr-go" aria-disabled={!armed} onClick={() => armed && begin()}>
                            もう一回
                          </button>
                          {r.k === "clear" && nextLv && (
                            <button type="button" className="hm-btn hs-dr-next" aria-disabled={!armed} onClick={() => playLevel(nextLv)}>
                              {`つぎは「${LEVELS[nextLv].name}」`}
                            </button>
                          )}
                          {r.k === "fail" && level !== "easy" && (
                            <button type="button" className="hm-btn hs-dr-next" aria-disabled={!armed} onClick={() => playLevel("easy")}>
                              「やさしい」で あそぶ
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

            </div>

            {/* おしているあいだ あるく（ふたりでは 2 つ。指を 2 本使っても、それぞれ べつに数える） */}
            <div className={`hs-dr-holds is-${mode}`}>
              {(mode === "two" ? ([0, 1] as const) : ([0] as const)).map((i) => (
                <button
                  key={`${mode}${i}`}
                  type="button"
                  className="hs-dr-hold"
                  data-side={i}
                  style={{ "--c": DYES[i ? c1 : c0] } as CSSProperties}
                  aria-label={mode === "two" ? `${SIDE_NAME[i]}の人：おしているあいだ あるく（キーは ${i ? "J" : "F"}）` : "おしているあいだ あるく（スペースキーでも）"}
                  onPointerDown={holdDown}
                  onPointerUp={ptrUp}
                  onPointerCancel={ptrUp}
                  onLostPointerCapture={ptrUp}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <Pixels rows={P_WA} size={30} className="hs-dr-hold-i" />
                  {mode === "two" ? (
                    <span className="hs-dr-hold-t">
                      <span className="keep">{SIDE_NAME[i]}</span>
                      <kbd aria-hidden="true">{i ? "J" : "F"}</kbd>
                    </span>
                  ) : (
                    <span className="hs-dr-hold-t">
                      <span className="keep">おしているあいだ</span>
                      <span className="keep">あるく</span>
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* バンダナの色 */}
          <div className={`hs-dr-colors is-${mode}`}>
            {mode === "one" ? (
              <ColorRow label="バンダナの色" sel={c0} other={null} disabled={busy} onPick={(i) => pickColor(0, i)} />
            ) : (
              <>
                <ColorRow label="ひだりの人の バンダナ" sel={c0} other={c1} disabled={busy} onPick={(i) => pickColor(0, i)} />
                <ColorRow label="みぎの人の バンダナ" sel={c1} other={c0} disabled={busy} onPick={(i) => pickColor(1, i)} />
              </>
            )}
          </div>

          {/* 遊び方の図（おす→あるく・ふり向いたら→ピタッ・タッチ→クリア） */}
          <ul id="hs-dr-how" className="hs-dr-how">
            <li>
              <span className="hs-dr-how-i" style={{ color: DYES[c0] }}>
                <Pixels rows={P_WA} size={28} />
              </span>
              <span>
                <span className="keep">おしているあいだ</span>
                <span className="keep">あるく</span>
              </span>
            </li>
            <li>
              <span className="hs-dr-how-i is-shiro">
                <Pixels rows={S_SQ} size={34} />
              </span>
              <span>
                <span className="keep">ふり向いたら</span>
                <span className="keep">ピタッ！</span>
              </span>
            </li>
            <li>
              <span className="hs-dr-how-i" style={{ color: DYES[c0] }}>
                <Pixels rows={P_YAY} size={28} />
              </span>
              <span>
                <span className="keep">しろに タッチで</span>
                <span className="keep">クリア</span>
              </span>
            </li>
          </ul>
          {level === "hard" && (
            <p className="hs-dr-tip">
              <span className="keep">むずかしいでは、</span>
              <span className="keep">しろが「ちらっ」と 見ることも。</span>
              <span className="keep">ふり向いていないので、</span>
              <span className="keep">うごいても セーフ！</span>
            </p>
          )}

          <div className="hs-dr-bar">
            <SoundSwitch />
          </div>
          <p className="hs-dr-keys">
            {mode === "two"
              ? "キーボードでも あそべます（にわを選んで、ひだりの人は F・みぎの人は J を おしているあいだ あるく。Esc で とめる）"
              : "キーボードでも あそべます（にわを選んで、スペースか Enter を おしているあいだ あるく。Esc で とめる）"}
          </p>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
