"use client";

/*
 * 夢中ジャンプ（ひみつのホーム。v0.38.0）。白紙のページを走って、8 色の絵の具を集める、1 つのボタンで遊ぶ横に進むゲーム。
 * 2026-12-01 ユーザー「8 周目も足す」（「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」の 8 周目）
 * - 走る子は「しろ」：白紙の紙に、白いバンダナをはちまきにした子（このページのために描いた）。
 *   集めた絵の具の色に、バンダナが染まる。色が付くと、白紙のページに、その色の足あとが残る（「同じ白から、それぞれの色へ。」）
 * - 押す（遊ぶ所を押す・スペース・↑・W）とジャンプ。長く押すほど高く跳ぶ。空中で、もう 1 回だけ跳べる（2 段ジャンプ）。
 *   着地の少し前（0.12 秒）に押しても、着地したときに跳ぶ
 * - 絵の具は、ド→レ→ミ…→高いドの順に流れてくる（8 色＝ドレミファソラシド）。取ると、その色の音（［音を出す］がオンのとき）。
 *   ドから高いドまで、1 こも落とさずに 8 こ続けて取ると「にじ」：+15 点・6 秒のあいだ、にじの帯が付いて、絵の具が 2 倍
 * - はじめの 8 こ（ドレミ…）は、床の上・小さなジャンプ・長いジャンプで取れる所に決めて置く（遊び方が自然にわかるように）。そのあとは乱数
 * - じゃまな物は、会場にあった物：紙の山・絵の具の缶・ブロック・だんボール・コーン・積んだブロック・紙ひこうき（低い・高い）。
 *   進むほど種類が増え、間がつまり、はやさも少しずつ上がる（1 秒に 92 マス → 54 秒ほどで 165 マス）
 * - 点：進んだ長さ 100 マスで 1 点・絵の具 1 こ 2 点（にじのあいだは 4 点）・にじ 15 点。
 *   はじめての人は 40〜70 点くらい、100 点は何回かやってとどくくらい（手元の「ためし遊び」で調べた。simMany）
 * - 100 点で、ひみつ「ジャンプ名人」（secret-found.ts の jump）。30 点で、きょうのおねがい「夢中ジャンプで 30 点」（track("jump")）。
 *   どちらも、とどいたときは遊ぶ所に「100 点！」などを出すだけにして、渡すのは、その回が終わったとき・止めたとき
 *   （知らせは画面の下に 3 秒ほど出るので、遊んでいるあいだだと、スマホでは走る子にかぶる）
 * - ベストと遊んだ回数は、その端末だけに残す（localStorage の muchu-jump。{ v: 1, best, plays }。残せないブラウザでも遊べる）
 * - 止める：［とめる］・Esc・ほかのタブやアプリへ移ったとき・遊ぶ所が見えなくなったとき・白紙の演出が始まったとき。
 *   画面を押すか［つづける］で、3・2・1 のあとに、つづきから
 * - キーは、遊ぶ所（と、その上のボタン）を選んでいるときだけ受け取る（ほかの所では、スペースキーでページが動くまま）
 * - 遊ぶ所の上だけ、指で押してもページが動いたり大きくなったりしない（touch-action。ほかの所は、ふつうに動く）
 * - 動きは 1/120 秒ずつ進める（画面が 1 秒に 60 回でも 120 回でも、同じはやさ・同じ高さ）。描くのは、そのあいだを補って
 * - canvas に、にじまないドット（imageSmoothingEnabled=false・画面の細かさに合わせる）。幅は 720px まで、320px の画面でも遊べる
 * - 動きを減らす設定：うしろの景色が動かない・画面がゆれない・絵の具や紙ひこうきがゆれない・字がはねない
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Pixels, SPRITES } from "@/components/pixel/sprites";
import { mixHex, SCALE } from "./opening/util";
import { DYES } from "./secret-paint-engine";
import { audioReady, playNote } from "./secret-sound";
import { emit, getSaved, on, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-jump.css";

type Rows = readonly string[];

/* ───── 大きさ・動き（単位は「マス」＝ゲームの 1 ドット。画面の幅に合わせて拡大する。高さは床から上向き） ───── */

/** 見える横の長さ（マス。どの画面でも同じ＝先の見え方が同じ） */
const VIEW_W = 180;
/** 床の厚さ（マス） */
const FLOOR = 16;
/** 走る子の左はし（マス） */
const PX = 28;
/** 1 回に進める時間（秒） */
const STEP = 1 / 120;

/** ジャンプのはやさ（マス/秒）・空中のジャンプ */
const JUMP_V = 250;
const AIR_V = 200;
/** 押しているあいだ（上がるとき）の重さ・はなした／落ちるときの重さ（マス/秒²） */
const G_HOLD = 700;
const G_FALL = 850;
/** はなしたら、上がるはやさをここまで落とす */
const CUT_V = 130;
/** すぐはなしても、この時間は押したことにする（いちばん低いジャンプでも、紙の山をこえられるように） */
const MIN_HOLD = 0.1;
/** 着地の少し前に押したら、着地したときに跳ぶ（秒） */
const BUFFER = 0.12;
/** 足は、これより上に行かない（2 段ジャンプでも、画面の中に収まるように） */
const CEIL = 74;

/** はやさ（マス/秒）：はじめ・1 秒ごとに増える・いちばん速い */
const V0 = 92;
const ACC = 1.35;
const VMAX = 165;

/** 点：進んだ長さ（マス）で 1 点・絵の具 1 こ・にじ */
const PER_POINT = 100;
const DROP_PTS = 2;
const RAINBOW_PTS = 15;
/** にじの時間（秒） */
const RAINBOW_TIME = 6;
/** ひみつ「ジャンプ名人」・きょうのおねがい */
const MASTER_AT = 100;
const WISH_AT = 30;

/** 絵の具の高さ（まん中。床の上・小さなジャンプ・長く押したジャンプ・2 段ジャンプ） */
const L0 = 7;
const L1 = 28;
const L2 = 60;
const L3 = 78;

/* ───── ドット絵（1 文字 1 マス。「.」は透明。色は PAL。c・C は、その時の色＝バンダナ・絵の具） ───── */

const PAL: Record<string, string> = {
  k: "#1f2547",
  w: "#ffffff",
  l: "#c9d3e6",
  m: "#8a93ab",
  g: "#5fbe85",
  G: "#2f8f57",
  o: "#f39a2b",
  O: "#c76a12",
  r: "#e2453c",
  y: "#f7d03a",
  b: "#3b5cc4",
  t: "#c99a52",
  T: "#8a5a22",
  p: "#8e7cf0",
  s: "#7fd0f5",
  P: "#f7a9c9",
};

/** 走る子「しろ」の頭（白紙の紙。右上の角が折れている）とバンダナ（c・C）。しっぽは 2 つの形で、走るとはためく */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS_STAND = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];

const RUN_A: Rows = [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A];
const RUN_B: Rows = [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B];
const STAND: Rows = [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_STAND];
/** ジャンプ：手を上げて、足をちぢめる */
const JUMP: Rows = [
  ...HEAD,
  ...TAIL_B,
  "...kkwwwwwkwwkwkk.",
  "...kkwwwwPwwwwPkk.",
  "....kwwwwwwkkwwk..",
  "....kwwwwwwwwwwk..",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  "......kk..kk......",
  ".....k....k.......",
  "..................",
];
/** ころんだ（ぎゅっと目をつぶって、しりもち） */
const OUCH: Rows = [
  ...HEAD,
  ".kccccccccccccck..",
  "kcckCCCCCCCCCCCk..",
  "kck.kwwwwwwwwwwk..",
  ".k..kwwwwwwwwwwk..",
  "....kwwwwkkwkkwk..",
  "....kwwwwPwwwwPk..",
  "....kwwwwwwkkwwk..",
  "...kkwwwwwwkkwwkk.",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  "...k..........k...",
  "..k............k..",
  ".kk............kk.",
];
type Frame = "stand" | "a" | "b" | "jump" | "ouch";
const FRAMES: Record<Frame, Rows> = { stand: STAND, a: RUN_A, b: RUN_B, jump: JUMP, ouch: OUCH };

/** 絵の具（しずく）。c はその色、C はかげ */
const DROP: Rows = ["...k...", "..kck..", ".kccck.", ".kwcck.", "kwcccck", "kwcccck", "kccccCk", ".kcCCk.", "..kkk.."];
/** 左上の「にじ」までの 8 つの印（小さなしずく） */
const MINI: Rows = ["..k..", ".kck.", "kcwck", "kccck", "kcCck", ".kkk."];

/** じゃま物（会場にあった物）。はじめの 1 つは、低い紙 2 まい（はじめての人でも、こえやすいように） */
const SHEETS: Rows = ["..kkkkkkkkkkk.", ".kwwwwwwwwwwlk", "kkkkkkkkkkkkkk", "kwwwwwwwwwwwlk", "kkkkkkkkkkkkkk"];
const PILE: Rows = [
  "...kkkkkkkkkkkk...",
  "...kwwwwwwwwwwk...",
  ".kkkkkkkkkkkkkkkk.",
  ".kwwwwwwwwwwwwwlk.",
  "kkkkkkkkkkkkkkkkkk",
  "kwwwwwwwwwwwwwwwlk",
  "kkkkkkkkkkkkkkkkkk",
];
const CAN: Rows = [
  ".kkkkkkkkk.",
  "kmlllllllmk",
  "kkkkkkkkkkk",
  "kccccccccCk",
  "kwcwccwcwlk",
  "kwcwwcwwwlk",
  "kwwwwcwwwlk",
  "kwwwwwwwwlk",
  "kccccccccCk",
  "kccccccccCk",
  "kwwwwwwwwlk",
  "kkkkkkkkkkk",
];
const CUBE: Rows = SPRITES.cube;
const STACK: Rows = [...SPRITES.cube, ...SPRITES.cube.slice(1)];
const BOX: Rows = [
  "kkkkkkkkkkkkkkk",
  "ktttttlllttttTk",
  "ktttttlllttttTk",
  "kkkkkkkkkkkkkkk",
  "kttttttttttttTk",
  "ktkktttttttttTk",
  "ktkktttttttttTk",
  "kttttttttttttTk",
  "ktttttwwwwwttTk",
  "ktttttwwwwwttTk",
  "kTTTTTTTTTTTTTk",
  "kkkkkkkkkkkkkkk",
];
const CONE: Rows = [
  "....kkk....",
  "....kok....",
  "...kooOk...",
  "...kwwlk...",
  "..kwwwwlk..",
  "..kooooOk..",
  "..kooooOk..",
  ".kwwwwwwlk.",
  ".kooooooOk.",
  "kooooooooOk",
  "kkkkkkkkkkk",
  "kOOOOOOOOOk",
  "kkkkkkkkkkk",
];
/** 紙ひこうき（左へ飛ぶ） */
const PLANE: Rows = [
  "..............kk",
  "...........kkkwk",
  "........kkkwwwwk",
  ".....kkkwwwwwwlk",
  "..kkkwwwwwwwwlk.",
  "kkwwwwwwllllkk..",
  "..kkkkkkkk......",
];

/** うしろの景色（えんぴつの落書きのような線。d 線・f 中） */
const CLOUD: Rows = [
  "........dddd............",
  "......ddffffd..ddd......",
  "..dddffffffffddfffd.....",
  ".dffffffffffffffffffd...",
  "dffffffffffffffffffffd..",
  "dffffffffffffffffffffd..",
  ".dddddddddddddddddddd...",
];
/** 学校（時計の塔と、3 段の窓） */
function schoolRows(): Rows {
  const out: string[] = [];
  const W = 36;
  const H = 24;
  for (let y = 0; y < H; y++) {
    let s = "";
    for (let x = 0; x < W; x++) {
      let ch = ".";
      if (x >= 13 && x <= 22 && y < 9) {
        ch = x === 13 || x === 22 || y === 0 ? "d" : "f";
        const r = Math.hypot(x - 17.5, y - 4.5);
        if (r < 2.6 && r > 1.5) ch = "d";
      }
      if (y >= 8) {
        ch = x === 0 || x === W - 1 || y === 8 || y === H - 1 ? "d" : "f";
        const wx = (x - 3) % 5;
        const wy = (y - 11) % 5;
        if (x >= 3 && x <= W - 4 && y >= 11 && y <= 21 && wx < 3 && wy < 2 && !(x >= 15 && x <= 20)) ch = "d";
        if (x >= 16 && x <= 19 && y >= 18) ch = x === 16 || x === 19 || y === 18 ? "d" : "f";
      }
      s += ch;
    }
    out.push(s);
  }
  return out;
}
const SCHOOL = schoolRows();
/** 出し物のテント（三角の屋根に、しま） */
const TENT: Rows = [
  "..........dd..........",
  "........ddffdd........",
  "......ddffddffdd......",
  "....ddffddffddffdd....",
  "..ddffddffddffddffdd..",
  "dddddddddddddddddddddd",
  ".d..................d.",
  ".d..................d.",
  ".d..ddddddddddddd...d.",
  ".d..dfffffffffffd...d.",
  ".d..dfffffffffffd...d.",
  ".d..ddddddddddddd...d.",
];
const TREE: Rows = [
  "...dddd...",
  ".ddffffdd.",
  "dffffffffd",
  "dffffffffd",
  "dffffffffd",
  ".ddffffdd.",
  "...dddd...",
  "....dd....",
  "....dd....",
  "....dd....",
  "...dddd...",
];

/* ───── じゃま物の形（当たる所は、絵より少し小さく。x・y は絵の左下から、w・h） ───── */

type Kind = "sheets" | "pile" | "can" | "cube" | "box" | "cone" | "stack" | "plane" | "high";
type Hit = readonly [number, number, number, number];
const KINDS: Record<Kind, { rows: Rows; hit: readonly Hit[]; fly?: number }> = {
  sheets: { rows: SHEETS, hit: [[1, 0, 12, 4]] },
  pile: { rows: PILE, hit: [[1, 0, 16, 6]] },
  can: { rows: CAN, hit: [[1, 0, 9, 11]] },
  cube: { rows: CUBE, hit: [[2, 0, 9, 12]] },
  box: { rows: BOX, hit: [[1, 0, 13, 11]] },
  cone: {
    rows: CONE,
    hit: [
      [0, 0, 11, 3],
      [3, 3, 5, 9],
    ],
  },
  stack: { rows: STACK, hit: [[2, 0, 9, 24]] },
  // 紙ひこうき：低い（足もと。跳びこえる）・高い（頭の上を通る。跳ぶと当たる）
  plane: { rows: PLANE, hit: [[1, 1, 14, 5]], fly: 3 },
  high: { rows: PLANE, hit: [[1, 1, 14, 5]], fly: 25 },
};
const sizeOf = (k: Kind) => ({ w: KINDS[k].rows[0].length, h: KINDS[k].rows.length });

/** じゃま物の組（[種類, 組のはじめからの場所]）。tier：出てくる段階（進んだ長さで 0〜3） */
type Pat = { tier: number; weight: number; items: readonly (readonly [Kind, number])[] };
const PATS: readonly Pat[] = [
  { tier: 0, weight: 1.5, items: [["sheets", 0]] },
  { tier: 0, weight: 3, items: [["pile", 0]] },
  { tier: 0, weight: 3, items: [["can", 0]] },
  { tier: 0, weight: 3, items: [["cube", 0]] },
  { tier: 1, weight: 2.4, items: [["box", 0]] },
  { tier: 1, weight: 2.4, items: [["cone", 0]] },
  {
    tier: 1,
    weight: 1.6,
    items: [
      ["pile", 0],
      ["pile", 24],
    ],
  },
  {
    tier: 1,
    weight: 1.4,
    items: [
      ["can", 0],
      ["can", 22],
    ],
  },
  { tier: 2, weight: 1.8, items: [["stack", 0]] },
  { tier: 2, weight: 1.8, items: [["plane", 0]] },
  {
    tier: 2,
    weight: 1.2,
    items: [
      ["cube", 0],
      ["box", 28],
    ],
  },
  {
    tier: 2,
    weight: 1.2,
    items: [
      ["cone", 0],
      ["cone", 26],
    ],
  },
  { tier: 3, weight: 1.3, items: [["high", 0]] },
  {
    tier: 3,
    weight: 1,
    items: [
      ["stack", 0],
      ["cube", 34],
    ],
  },
  {
    tier: 3,
    weight: 1,
    items: [
      ["pile", 0],
      ["cube", 26],
    ],
  },
];
/** 段階ごとの、組と組のあいだ（秒。この中から乱数で） */
const GAP: readonly (readonly [number, number])[] = [
  [1.5, 2.1],
  [1.15, 1.8],
  [0.95, 1.55],
  [0.85, 1.35],
];
/** いちばんせまい間（秒。着地して、もう 1 回跳べるだけ） */
const MIN_GAP = 0.78;
const tierAt = (x: number) => (x < 900 ? 0 : x < 2300 ? 1 : x < 4600 ? 2 : 3);
/** 世界の中の場所 x に、走る子が着くころのはやさ */
function speedAt(x: number) {
  const t = (-V0 + Math.sqrt(V0 * V0 + 2 * ACC * Math.max(0, x))) / ACC;
  return Math.min(VMAX, V0 + ACC * t);
}

/* ───── 1 回の遊び（画面に描くことと分けて、ここだけで進む。手元の「ためし遊び」でも同じものを使う） ───── */

/** じゃま物（x は世界の中の左はし、y は下はしの高さ） */
type Obs = { k: Kind; x: number; y: number; vx: number; c: number; ph: number };
/** 絵の具（x・y はまん中。n は音＝色 0〜7。got は取った時刻（取っていなければ -1）。miss は取らずに通りすぎた） */
type Drop = { x: number; y: number; n: number; got: number; miss: boolean };
/** その 1 歩で起きたこと（音・光・点の字に使う） */
type Ev = { k: "jump"; air: boolean } | { k: "drop"; n: number; x: number; y: number; pts: number } | { k: "break" } | { k: "rainbow" } | { k: "hit" };

type World = {
  rnd: () => number;
  /** 動きを減らす（紙ひこうきがゆれない） */
  calm: boolean;
  t: number;
  dist: number;
  speed: number;
  /** 足の高さ（0 が床）と、上向きのはやさ */
  y: number;
  vy: number;
  ground: boolean;
  /** 2 段ジャンプを使った */
  dbl: boolean;
  /** いまのジャンプを始めてからの時間 */
  jt: number;
  /** はなして、上がるはやさを落とした */
  cut: boolean;
  /** 押している */
  hold: boolean;
  /** 押した回数（次の 1 歩で跳ぶ） */
  press: number;
  /** 着地の少し前に押した（残りの秒） */
  buffer: number;
  obs: Obs[];
  drops: Drop[];
  nextAt: number;
  nextNote: number;
  /** 長さのほかの点（絵の具・にじ） */
  bonus: number;
  score: number;
  paint: number;
  /** ドから続けて取った数 */
  chain: number;
  rainbows: number;
  rainbowT: number;
  /** バンダナの色（さいごに取った絵の具。-1 は白） */
  band: number;
  dead: boolean;
  ev: Ev[];
};

/** 決まった乱数（遊びごとに種を決める。同じ種なら同じ並び） */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDrop(w: World, x: number, y: number) {
  w.drops.push({ x, y, n: w.nextNote, got: -1, miss: false });
  w.nextNote = (w.nextNote + 1) % 8;
}

function addObs(w: World, k: Kind, x: number) {
  const fly = KINDS[k].fly ?? 0;
  w.obs.push({ k, x, y: fly, vx: fly ? -30 : 0, c: Math.floor(w.rnd() * 8), ph: w.rnd() * 6 });
}

function newWorld(seed: number, calm: boolean): World {
  const w: World = {
    rnd: mulberry(seed),
    calm,
    t: 0,
    dist: 0,
    speed: V0,
    y: 0,
    vy: 0,
    ground: true,
    dbl: false,
    jt: 0,
    cut: false,
    hold: false,
    press: 0,
    buffer: 0,
    obs: [],
    drops: [],
    nextAt: 0,
    nextNote: 0,
    bonus: 0,
    score: 0,
    paint: 0,
    chain: 0,
    rainbows: 0,
    rainbowT: 0,
    band: -1,
    dead: false,
    ev: [],
  };
  // はじめの 8 こ（ドから高いドまで）は決まった所に：ド・レ・ミは床の上（走るだけで取れる）→ 低い紙の上にファ（小さく跳ぶ）→
  // ソは床・ラは小さなジャンプ → 絵の具の缶の上にシ → 高いドは高い所（長く押す）。ぜんぶ取れたら、さっそく「にじ」
  for (const x of [96, 114, 132]) addDrop(w, x, L0);
  addObs(w, "sheets", 230);
  addDrop(w, 237, L1);
  addDrop(w, 300, L0);
  addDrop(w, 345, L1);
  addObs(w, "can", 420);
  addDrop(w, 425.5, L1);
  addDrop(w, 505, L2);
  w.nextAt = 610;
  return w;
}

/** 次の組を置く（その組の上と、うしろのすきまに、絵の具も） */
function spawn(w: World) {
  const r = w.rnd;
  let x0 = w.nextAt;
  const tier = tierAt(x0);
  const pool = PATS.filter((p) => p.tier <= tier);
  let sum = 0;
  for (const p of pool) sum += p.weight;
  let pick = r() * sum;
  let pat = pool[0];
  for (const p of pool) {
    pick -= p.weight;
    if (pick <= 0) {
      pat = p;
      break;
    }
  }
  const v = speedAt(x0);
  const flying = pat.items.some(([k]) => KINDS[k].fly);
  // 紙ひこうきは向こうからも飛んでくる（早く着く）ので、そのぶん先に置く
  if (flying) x0 += 0.3 * v;
  let right = x0;
  let top = 0;
  for (const [k, dx] of pat.items) {
    addObs(w, k, x0 + dx);
    const s = sizeOf(k);
    right = Math.max(right, x0 + dx + s.w);
    top = Math.max(top, (KINDS[k].fly ?? 0) + s.h);
  }
  // 上に絵の具（跳びこえながら取れる）。紙ひこうきの上には置かない
  if (!flying && r() < 0.55) addDrop(w, (x0 + right) / 2, top <= 15 ? L1 : L2);
  const [a, b] = GAP[tier];
  const gap = Math.max(MIN_GAP * v + 24, (a + (b - a) * r()) * v);
  gapDrops(w, right + 24, right + gap - 24, tier);
  w.nextAt = right + gap;
}

/** すきまの絵の具：床に 1〜3 こ・小さなジャンプ・山なり 3 こ（長く押す）・高い所・とても高い所（2 段ジャンプ） */
function gapDrops(w: World, g0: number, g1: number, tier: number) {
  const r = w.rnd;
  const len = g1 - g0;
  if (len < 24) return;
  const mid = (g0 + g1) / 2;
  const q = r();
  if (q < 0.12) return;
  if (q < 0.42) {
    const n = len > 70 ? 3 : len > 40 ? 2 : 1;
    for (let i = 0; i < n; i++) addDrop(w, mid + (i - (n - 1) / 2) * 16, L0);
  } else if (q < 0.62) addDrop(w, mid, L1);
  else if (q < 0.8 && len > 60) {
    addDrop(w, mid - 18, 34);
    addDrop(w, mid, 54);
    addDrop(w, mid + 18, 34);
  } else if (q < 0.92 || tier === 0) addDrop(w, mid, L2);
  else addDrop(w, mid, L3);
}

function jump(w: World, v: number, air: boolean) {
  w.vy = v;
  w.jt = 0;
  w.cut = false;
  w.ground = false;
  if (air) w.dbl = true;
  w.ev.push({ k: "jump", air });
}

function collect(w: World, d: Drop) {
  d.got = w.t;
  w.paint++;
  // ドから順に取ると続く（ドを取ると、そこから数え直し）
  w.chain = d.n === w.chain ? w.chain + 1 : d.n === 0 ? 1 : 0;
  const pts = DROP_PTS * (w.rainbowT > 0 ? 2 : 1);
  w.bonus += pts;
  w.band = d.n;
  w.ev.push({ k: "drop", n: d.n, x: d.x, y: d.y, pts });
  if (w.chain === 8) {
    w.chain = 0;
    w.rainbows++;
    w.rainbowT = RAINBOW_TIME;
    w.bonus += RAINBOW_PTS;
    w.ev.push({ k: "rainbow" });
  }
}

/** 1 歩（dt 秒）進める */
function stepWorld(w: World, dt: number) {
  if (w.dead) return;
  w.t += dt;
  w.speed = Math.min(VMAX, V0 + ACC * w.t);
  w.dist += w.speed * dt;
  while (w.nextAt < w.dist + VIEW_W + 40) spawn(w);

  // 押した：床なら跳ぶ・空中なら 2 段ジャンプ（使ったあとは、着地したときに跳ぶ）
  while (w.press > 0) {
    w.press--;
    if (w.ground) jump(w, JUMP_V, false);
    else if (!w.dbl) jump(w, AIR_V, true);
    else w.buffer = BUFFER;
  }
  if (!w.ground) {
    w.jt += dt;
    if (!w.cut && w.vy > 0 && !w.hold && w.jt >= MIN_HOLD) {
      w.cut = true;
      if (w.vy > CUT_V) w.vy = CUT_V;
    }
    w.vy -= (w.vy > 0 && !w.cut ? G_HOLD : G_FALL) * dt;
    w.y += w.vy * dt;
    if (w.y > CEIL) {
      w.y = CEIL;
      if (w.vy > 0) w.vy = 0;
    }
    if (w.y <= 0) {
      w.y = 0;
      w.vy = 0;
      w.ground = true;
      w.dbl = false;
      if (w.buffer > 0) {
        w.buffer = 0;
        jump(w, JUMP_V, false);
      }
    }
  }
  if (w.buffer > 0) w.buffer = Math.max(0, w.buffer - dt);

  // 紙ひこうきは、こちらへ飛んでくる（少し上下にゆれる）
  for (const o of w.obs) {
    if (!o.vx) continue;
    o.x += o.vx * dt;
    o.y = (KINDS[o.k].fly ?? 0) + (w.calm ? 0 : Math.sin(w.t * 5 + o.ph) * 1.5);
  }
  // 当たった（走る子の当たる所は、絵より小さく：横 8・高さ 14）
  const ax0 = w.dist + PX + 5;
  const ax1 = w.dist + PX + 13;
  const ay0 = w.y;
  const ay1 = w.y + 14;
  for (const o of w.obs) {
    for (const [hx, hy, hw, hh] of KINDS[o.k].hit) {
      const bx = o.x + hx;
      const by = o.y + hy;
      if (bx < ax1 && bx + hw > ax0 && by < ay1 && by + hh > ay0) {
        w.dead = true;
        w.ev.push({ k: "hit" });
        return;
      }
    }
  }
  // 絵の具を取る（取る所は、絵と同じくらい：横 14・高さ 19）。取らずに通りすぎたら、ドからの続きは 0 に
  const cx0 = w.dist + PX + 2;
  const cx1 = w.dist + PX + 16;
  const cy1 = w.y + 19;
  for (const d of w.drops) {
    if (d.got >= 0 || d.miss) continue;
    if (d.x - 4 < cx1 && d.x + 4 > cx0 && d.y - 4 < cy1 && d.y + 4 > w.y) collect(w, d);
    else if (d.x + 4 < cx0) {
      d.miss = true;
      if (w.chain > 0) {
        w.chain = 0;
        w.ev.push({ k: "break" });
      }
    }
  }
  // 通りすぎた物は消す
  while (w.obs.length && w.obs[0].x + 40 < w.dist) w.obs.shift();
  while (w.drops.length && w.drops[0].x + 40 < w.dist) w.drops.shift();
  if (w.rainbowT > 0) w.rainbowT = Math.max(0, w.rainbowT - dt);
  w.score = Math.floor(w.dist / PER_POINT) + w.bonus;
}

/* ───── その端末だけの記録（localStorage の muchu-jump。{ v: 1, best, plays }） ───── */

const REC_KEY = "muchu-jump";
type Rec = { v: 1; best: number; plays: number };
const NO_REC: Rec = { v: 1, best: 0, plays: 0 };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1e7;

function readRec(): Rec {
  try {
    const raw = window.localStorage.getItem(REC_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return NO_REC;
    const o = v as Record<string, unknown>;
    return { v: 1, best: isCount(o.best) ? o.best : 0, plays: isCount(o.plays) ? o.plays : 0 };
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

/* ───── ことば・音 ───── */

type Why = "stop" | "hidden" | "away" | "show";
const WHY: Record<Why, string> = {
  stop: "止めました。",
  hidden: "ほかの画面に移ったので、止めました。",
  away: "遊ぶ所が見えなくなったので、止めました。",
  show: "白紙の演出が始まったので、止めました。",
};

type Result = { score: number; prev: number; better: boolean; first: boolean; paint: number; rainbows: number };

const fmt = (n: number) => n.toLocaleString("ja-JP");
const pt = (n: number) => `${fmt(n)} 点`;
const rankOf = (s: number) => (s >= MASTER_AT ? "ジャンプ名人！" : s >= 60 ? "すごい！" : s >= WISH_AT ? "いい調子！" : "もう一度ちょうせん！");

function resultText(r: Result) {
  const best = r.first ? "はじめての記録です。" : r.better ? "ベスト更新です！" : `ベストは ${pt(r.prev)}。`;
  return `おしまい。${rankOf(r.score)} スコア ${pt(r.score)}。絵の具 ${r.paint} こ${r.rainbows ? `、にじ ${r.rainbows} 回` : ""}。${best}`;
}

const soundOn = () => getSaved().sound;
function sndRainbow() {
  [0, 4, 7, 12, 16, 19].forEach((n, k) => playNote({ n, kind: "chip", v: 0.32 }, undefined, undefined, 0.06 + k * 0.06));
  playNote({ n: 12, kind: "bell", v: 0.3 }, undefined, undefined, 0.45);
}
function sndHit() {
  [7, 4, 0].forEach((n, k) => playNote({ n: n - 12, kind: "pluck", v: 0.34 }, undefined, undefined, k * 0.1));
}
function sndBest() {
  [0, 4, 7, 12].forEach((n, k) => playNote({ n, kind: "box", v: 0.4 }, undefined, undefined, 0.35 + k * 0.11));
  [12, 16, 19].forEach((n) => playNote({ n, kind: "bell", v: 0.26 }, undefined, undefined, 0.85));
}

/* ───── 色（ページの明るい・くらいに合わせる） ───── */

type Theme = {
  dark: boolean;
  paper: string;
  rule: string;
  margin: string;
  floor: string;
  floorLine: string;
  tick: string;
  doodle: string;
  doodleFill: string;
  /** くらい地では、紺のふちが地に溶けないよう、まわりに明るいふち */
  rim: string | null;
  empty: string;
  font: string;
};

function readTheme(cv: HTMLCanvasElement, dark: boolean): Theme {
  const font = getComputedStyle(cv).fontFamily || "sans-serif";
  return dark
    ? {
        dark,
        paper: "#15213c",
        rule: "#1e2c4c",
        margin: "#3d2b4d",
        floor: "#1b2847",
        floorLine: "#c9d3e6",
        tick: "#4b5b86",
        doodle: "#34476f",
        doodleFill: "#192643",
        rim: "rgba(201,211,230,0.6)",
        empty: "#5a6a95",
        font,
      }
    : {
        dark,
        paper: "#fbfaf6",
        rule: "#dfeaf5",
        margin: "#f6cad6",
        floor: "#f3efe4",
        floorLine: "#1f2547",
        tick: "#b9b29d",
        doodle: "#b9c7dc",
        doodleFill: "#f2f6fb",
        rim: null,
        empty: "#b6c0d4",
        font,
      };
}

/** ドット絵を、1 マス 1 ピクセルの小さな canvas にしておく（rim があれば、まわりに 1 マスのふち。data-pad="1"） */
function bake(rows: Rows, pal: Record<string, string>, rim: string | null): HTMLCanvasElement {
  const h = rows.length;
  const wd = Math.max(...rows.map((r) => r.length));
  const pad = rim ? 1 : 0;
  const cv = document.createElement("canvas");
  cv.width = wd + pad * 2;
  cv.height = h + pad * 2;
  cv.dataset.pad = String(pad);
  const g = cv.getContext("2d");
  if (!g) return cv;
  const solid = (x: number, y: number) => {
    const ch = rows[y]?.[x];
    return !!ch && ch !== "." && !!pal[ch];
  };
  if (rim) {
    g.fillStyle = rim;
    for (let y = -1; y <= h; y++)
      for (let x = -1; x <= wd; x++) if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) g.fillRect(x + pad, y + pad, 1, 1);
  }
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = row[x] === "." ? undefined : pal[row[x]];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x + pad, y + pad, 1, 1);
    }
  });
  return cv;
}

const shade = (hex: string) => mixHex(hex, "#1f2547", 0.3);
/** バンダナの色（-1 は白いバンダナ） */
const bandPal = (i: number) => (i < 0 ? { c: "#f4f6fb", C: "#c9d3e6" } : { c: DYES[i], C: shade(DYES[i]) });

/* ───── 遊びの中身（canvas に描く。部品が動き出したときに 1 つ作る） ───── */

type Mode = "idle" | "play" | "pause" | "end" | "over";
type Fx =
  | { k: "pts"; t: number; x: number; y: number; text: string; c: string }
  | { k: "burst"; t: number; x: number; y: number; c: string }
  | { k: "puff"; t: number; x: number; y: number }
  | { k: "msg"; t: number; text: string; rainbow: boolean; dur: number };

type Hooks = {
  /** 始まった・止まった（why・その時の点）・終わった（r） */
  phase(p: "idle" | "play" | "pause" | "over", info?: { r?: Result; why?: Why; score?: number }): void;
  /** 読み上げる文 */
  say(text: string): void;
};

type Game = {
  start(): void;
  pause(why: Why): void;
  /** 遊ぶ所が見えている・見えなくなった（見えなくなったら止める） */
  visible(v: boolean): void;
  resume(): void;
  /** 押した（src は指・キーごとの名前） */
  press(src: string, from: "key" | "pointer"): void;
  release(src: string): void;
  releaseAll(): void;
  mode(): Mode;
  /** 終わったあと、スペース・Enter で、もう一度を始めてよいか（ころんだすぐあとに押したキーで、始まらないように） */
  canRestart(): boolean;
  lastInput(): "key" | "pointer";
  /** 確かめる用（手元の画面だけ） */
  peek(): unknown;
  auto(p: BotOpt | null): void;
  bonus(n: number): void;
  destroy(): void;
};

/** つづきからのときの 3・2・1（秒） */
const COUNT = 1.2;
/** ころんでから、結果の札を出すまで（秒） */
const END_TIME = 0.75;

function createGame(cv: HTMLCanvasElement, el: { score: HTMLElement }, hooks: Hooks): Game {
  const ctx = cv.getContext("2d");
  /** 動かない絵（紙・罫線・床）は、大きさや色が変わったときだけ描いておく */
  const bg = document.createElement("canvas");
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let theme = readTheme(cv, mqDark.matches);
  let calm = mqCalm.matches;
  const cache = new Map<string, HTMLCanvasElement>();
  let Wd = 0;
  let Hd = 0;
  let dpr = 1;
  /** 1 マスが、canvas の中の何ピクセルか・CSS の何 px か */
  let S = 1;
  let Sc = 1;
  /** 床の線の、canvas の中の高さ。topY は、canvas のいちばん上が床から何マスか */
  let groundD = 0;
  let topY = 100;
  /** 画面のゆれ（canvas の中のピクセル） */
  let ox = 0;
  let oy = 0;
  let w = newWorld(1, calm);
  let mode: Mode = "idle";
  let raf = 0;
  let last = 0;
  let acc = 0;
  let prevDist = 0;
  let prevY = 0;
  let count = 0;
  /** ころんだあと：経った時間・うしろへはねる長さ・落ちる高さ */
  let endT = 0;
  let endX = 0;
  let endY = 0;
  let shake = 0;
  /** 始めた・つづけた時刻（見えなくなって止めるのは、少し待ってから） */
  let startAt = -1e9;
  let overAt = -1e9;
  let shown = -1;
  let tracked = false;
  let oweWish = false;
  let oweMaster = false;
  let unlocked = false;
  let passed = false;
  let prevBest = 0;
  let stride = 0;
  let lastIn: "key" | "pointer" = "pointer";
  /** 遊ぶ所が見えている（4 割より多く。IntersectionObserver から） */
  let seen = true;
  let bot: Bot | null = null;
  const held = new Set<string>();
  const fx: Fx[] = [];
  /** にじの帯（走る子の、少し前までの高さ） */
  const trail: number[] = [];
  /** 足あと（世界の中の場所と色） */
  const prints: { x: number; c: string }[] = [];

  const spr = (key: string, rows: Rows, over?: Record<string, string>, rim = true) => {
    const k = `${theme.dark ? "d" : "l"}:${key}`;
    let c = cache.get(k);
    if (!c) {
      c = bake(rows, over ? { ...PAL, ...over } : PAL, rim ? theme.rim : null);
      cache.set(k, c);
    }
    return c;
  };
  const doodle = (key: string, rows: Rows) => spr(key, rows, { d: theme.doodle, f: theme.doodleFill }, false);

  /** 絵を置く（xs は画面の左からのマス、yb は絵の下はしの、床からの高さ） */
  function blit(img: HTMLCanvasElement, xs: number, yb: number) {
    if (!ctx) return;
    const pad = img.dataset.pad === "1" ? 1 : 0;
    const h = img.height - pad * 2;
    ctx.drawImage(img, Math.round((xs - pad) * S) + ox, Math.round(groundD - (yb + h + pad) * S) + oy, Math.round(img.width * S), Math.round(img.height * S));
  }

  function paintBg() {
    bg.width = Wd;
    bg.height = Hd;
    const g = bg.getContext("2d");
    if (!g || !Wd) return;
    g.fillStyle = theme.paper;
    g.fillRect(0, 0, Wd, Hd);
    // ノートの罫線と、左の線（白紙のページ）
    const lw = Math.max(1, Math.round(S * 0.5));
    g.fillStyle = theme.rule;
    for (let y = 12; groundD - y * S > 0; y += 12) g.fillRect(0, Math.round(groundD - y * S), Wd, lw);
    g.fillStyle = theme.margin;
    g.fillRect(Math.round(14 * S), 0, lw, groundD);
    // 床
    g.fillStyle = theme.floor;
    g.fillRect(0, groundD, Wd, Hd - groundD);
    g.fillStyle = theme.floorLine;
    g.fillRect(0, groundD, Wd, Math.max(1, Math.round(S)));
  }

  function layout() {
    const r = cv.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    Wd = Math.round(r.width * dpr);
    Hd = Math.round(r.height * dpr);
    cv.width = Wd;
    cv.height = Hd;
    S = Wd / VIEW_W;
    Sc = r.width / VIEW_W;
    groundD = Math.round(Hd - FLOOR * S);
    topY = groundD / S;
    paintBg();
    draw(performance.now(), 1);
  }

  /** 字（xs・yb はまん中。size は CSS の px） */
  function text(str: string, xs: number, yb: number, size: number, fill: string | CanvasGradient, stroke: string) {
    if (!ctx) return;
    const c = ctx;
    const px = Math.round(size * dpr);
    c.font = `${px}px ${theme.font}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    c.lineWidth = Math.max(3, px * 0.2);
    c.strokeStyle = stroke;
    const X = Math.round(xs * S) + ox;
    const Y = Math.round(groundD - yb * S) + oy;
    c.strokeText(str, X, Y);
    c.fillStyle = fill;
    c.fillText(str, X, Y);
  }

  /** うしろの景色を、くり返して並べる（off は動いた長さ。動きを減らす設定では 0） */
  function tile(img: HTMLCanvasElement, base: number, period: number, off: number, yb: number) {
    let x = (((base - off) % period) + period) % period;
    x -= period;
    for (; x < VIEW_W + 4; x += period) if (x + img.width > -4) blit(img, x, yb);
  }

  function frameOf(): Frame {
    if (mode === "end" || mode === "over") return "ouch";
    if (mode === "idle") return "stand";
    if (!w.ground) return "jump";
    return Math.floor(w.dist / 10) % 2 ? "b" : "a";
  }

  function draw(now: number, alpha: number) {
    if (!ctx || !Wd) return;
    const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.imageSmoothingEnabled = false;
    const moving = mode === "play" && count <= 0;
    const dist = moving ? prevDist + (w.dist - prevDist) * alpha : w.dist;
    const py = mode === "end" || mode === "over" ? endY : moving ? prevY + (w.y - prevY) * alpha : w.y;
    ox = 0;
    oy = 0;
    if (shake > 0 && !calm) {
      const a = shake * 2.2 * S;
      ox = Math.round(Math.sin(now * 0.09) * a);
      oy = Math.round(Math.cos(now * 0.13) * a * 0.6);
    }
    c.fillStyle = theme.paper;
    c.fillRect(0, 0, Wd, Hd);
    c.drawImage(bg, ox, oy);

    // うしろの景色（遠くの学校・テント・木はゆっくり、雲は少しはやく。動きを減らす設定では動かない）
    const far = calm ? 0 : dist * 0.12;
    // （はじめの絵で、走る子のうしろに重ならない並び）
    tile(doodle("tent", TENT), 52, 300, far, 0);
    tile(doodle("tree", TREE), 92, 300, far, 0);
    tile(doodle("school", SCHOOL), 150, 300, far, 0);
    tile(doodle("tent", TENT), 246, 300, far, 0);
    const cl = calm ? 0 : dist * 0.3;
    const cloud = doodle("cloud", CLOUD);
    tile(cloud, 30, 280, cl, Math.min(topY - 26, 70));
    tile(cloud, 130, 280, cl, Math.min(topY - 40, 84));
    tile(cloud, 210, 280, cl, Math.min(topY - 30, 60));

    // 床の目もり（定規のように。いっしょに流れる）
    c.fillStyle = theme.tick;
    const tw = Math.max(1, Math.round(S * 0.6));
    for (let X = Math.floor(dist / 6) * 6; X < dist + VIEW_W + 6; X += 6) {
      const long = X % 30 === 0;
      c.fillRect(Math.round((X - dist) * S) + ox, groundD + Math.round(S * 1.5) + oy, tw, Math.round(S * (long ? 4 : 2)));
    }
    // 足あと（バンダナの色）
    for (const p of prints) {
      const xs = p.x - dist;
      if (xs < -4 || xs > VIEW_W) continue;
      c.fillStyle = p.c;
      c.fillRect(Math.round(xs * S) + ox, groundD + Math.round(S * 2) + oy, Math.round(S * 3), Math.max(1, Math.round(S * 1.2)));
    }

    // 絵の具（取らずに通りすぎたものは、灰色に）
    for (const d of w.drops) {
      if (d.got >= 0) continue;
      const xs = d.x - dist;
      if (xs < -8 || xs > VIEW_W + 8) continue;
      const bob = calm || d.miss ? 0 : Math.sin(now / 260 + d.x * 0.15);
      const img = d.miss ? spr("dropx", DROP, { c: theme.empty, C: theme.empty, w: theme.empty }) : spr(`drop${d.n}`, DROP, { c: DYES[d.n], C: shade(DYES[d.n]) });
      blit(img, xs - 3.5, d.y - 4.5 + bob);
    }
    // じゃま物
    for (const o of w.obs) {
      const xs = o.x - dist;
      if (xs < -30 || xs > VIEW_W + 4) continue;
      const img = o.k === "can" ? spr(`can${o.c}`, CAN, { c: DYES[o.c], C: shade(DYES[o.c]) }) : spr(o.k === "high" ? "plane" : o.k, KINDS[o.k].rows);
      blit(img, xs, o.y);
    }

    // にじの帯（走る子のうしろ。8 色）
    if (w.rainbowT > 0 && trail.length > 2 && mode === "play") {
      const fade = Math.min(1, w.rainbowT / 1.2);
      for (let i = trail.length - 1; i >= 0; i -= 2) {
        const age = (trail.length - 1 - i) * STEP;
        const xs = PX + 4 - age * w.speed;
        if (xs < -3) break;
        c.globalAlpha = fade * (1 - age / (trail.length * STEP)) * 0.9;
        for (let k = 0; k < 8; k++) {
          c.fillStyle = DYES[k];
          c.fillRect(Math.round(xs * S) + ox, Math.round(groundD - (trail[i] + 12.5 - k * 1.25) * S) + oy, Math.ceil(2 * S), Math.ceil(1.25 * S));
        }
      }
      c.globalAlpha = 1;
    }

    // 走る子（バンダナは、さいごに取った絵の具の色。にじのあいだは 8 色が回る）
    const fr = frameOf();
    const band = w.rainbowT > 0 && mode === "play" ? Math.floor(now / 110) % 8 : w.band;
    blit(spr(`run-${fr}-${band}`, FRAMES[fr], bandPal(band)), PX - endX, py);

    // 光・点の字・ことば
    const small = Sc >= 3 ? 24 : 16;
    const big = Sc >= 3 ? 40 : Sc >= 2 ? 32 : 24;
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (now - f.t) / 1000;
      if (f.k === "pts") {
        if (age > 0.7) {
          fx.splice(i, 1);
          continue;
        }
        c.globalAlpha = age < 0.45 ? 1 : 1 - (age - 0.45) / 0.25;
        text(f.text, f.x - dist, f.y + (calm ? 0 : age * 14), small, f.c, "#1f2547");
        c.globalAlpha = 1;
      } else if (f.k === "burst") {
        if (age > 0.35) {
          fx.splice(i, 1);
          continue;
        }
        if (calm) continue;
        c.fillStyle = f.c;
        const r = 3 + age * 40;
        const s = Math.max(1, Math.round(S * 1.5 * (1 - age / 0.35)));
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          c.fillRect(Math.round((f.x - dist + Math.cos(a) * r) * S) + ox, Math.round(groundD - (f.y + Math.sin(a) * r) * S) + oy, s, s);
        }
      } else if (f.k === "puff") {
        if (age > 0.3) {
          fx.splice(i, 1);
          continue;
        }
        // 2 段ジャンプの足もとに、白い小さな雲
        const r = 3 + age * 24;
        const s = Math.max(2, Math.round(S * 2));
        c.globalAlpha = 1 - age / 0.3;
        for (let k = 0; k < 4; k++) {
          const X = Math.round((f.x - dist + (k - 1.5) * (r / 1.5)) * S) + ox;
          const Y = Math.round(groundD - f.y * S) + oy;
          c.fillStyle = "#1f2547";
          c.fillRect(X - 1, Y - 1, s + 2, s + 2);
          c.fillStyle = "#ffffff";
          c.fillRect(X, Y, s, s);
        }
        c.globalAlpha = 1;
      } else {
        if (age > f.dur) {
          fx.splice(i, 1);
          continue;
        }
        const p = age / f.dur;
        const pop = calm ? 1 : p < 0.1 ? 1.35 - (p / 0.1) * 0.35 : 1;
        c.globalAlpha = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
        let fill: string | CanvasGradient = theme.dark ? "#ffffff" : "#1f2547";
        if (f.rainbow) {
          const g = c.createLinearGradient(Wd * 0.25, 0, Wd * 0.75, 0);
          DYES.forEach((d, k) => g.addColorStop(k / 7, d));
          fill = g;
        }
        text(f.text, VIEW_W / 2, topY - 26, big * pop, fill, f.rainbow || theme.dark ? "#1f2547" : "#ffffff");
        c.globalAlpha = 1;
      }
    }

    // 左上：にじまでの 8 つの印（ドから順に取ると、色が付く。次の色は点める）
    for (let i = 0; i < 8; i++) {
      const lit = i < w.chain || (w.rainbowT > 0 && mode === "play");
      const next = i === w.chain && !lit && (mode === "play" || mode === "idle");
      const on = lit || (next && (calm || Math.floor(now / 300) % 2 === 0));
      const img = on ? spr(`mini${i}`, MINI, { c: DYES[i], C: shade(DYES[i]) }) : spr("minix", MINI, { k: theme.empty, c: theme.paper, C: theme.paper, w: theme.paper }, false);
      if (next) c.globalAlpha = 0.8;
      blit(img, 4 + i * 7, topY - 11);
      c.globalAlpha = 1;
    }

    // つづきからの 3・2・1
    if (mode === "play" && count > 0) {
      const n = Math.max(1, Math.ceil(count / (COUNT / 3)));
      text(String(n), VIEW_W / 2, topY / 2 + 6, big * 1.5, DYES[(3 - n) * 2], "#1f2547");
    }
  }

  function kick() {
    if (!raf) raf = window.requestAnimationFrame(loop);
  }

  function loop(now: number) {
    raf = 0;
    // 遊ぶ所が見えなくなった（始めたすぐあとの 1 秒は待つ。画面が動いているあいだかもしれないので）
    if (mode === "play" && !seen && performance.now() - startAt > 1000) {
      pauseGame("away");
      return;
    }
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    // 止まっていた（ほかの画面・重い処理）あとは、少しずつ（遠くまで一気に進まないように）
    if (dt > 0.1) dt = 0.1;
    if (shake > 0) shake = Math.max(0, shake - dt / 0.3);
    if (mode === "play") {
      if (count > 0) {
        count -= dt;
        if (count <= 0) {
          count = 0;
          acc = 0;
          prevDist = w.dist;
          prevY = w.y;
        }
      } else {
        acc += dt;
        while (acc >= STEP && mode === "play") {
          prevDist = w.dist;
          prevY = w.y;
          if (process.env.NODE_ENV !== "production" && bot) botStep(bot, w);
          else w.hold = held.size > 0;
          stepWorld(w, STEP);
          acc -= STEP;
          trail.push(w.y);
          if (trail.length > 48) trail.shift();
          afterStep(now);
        }
      }
    } else if (mode === "end") {
      endT += dt;
      // ころんだ：少しうしろへはねて、床に落ちる
      endX = Math.min(5, endT * 30);
      endY = Math.max(0, endY - dt * 260);
      if (endT >= END_TIME) finish(now);
    }
    const alpha = mode === "play" && count <= 0 ? Math.min(1, acc / STEP) : 1;
    draw(now, alpha);
    if (mode === "play" || mode === "end") kick();
  }

  /** 1 歩ごとに：起きたことの音・光、点の字、足あと、ひみつ・おねがい */
  function afterStep(now: number) {
    const snd = soundOn();
    for (const e of w.ev) {
      if (e.k === "jump") {
        if (snd) playNote({ n: e.air ? 19 : 12, kind: "pop", v: e.air ? 0.2 : 0.13 });
        if (e.air) fx.push({ k: "puff", t: now, x: w.dist + PX + 9, y: w.y - 1 });
      } else if (e.k === "drop") {
        if (snd) playNote({ n: SCALE[e.n], kind: "chip", v: 0.5 });
        fx.push({ k: "burst", t: now, x: e.x, y: e.y, c: DYES[e.n] });
        // 点の字は、走る子の頭より上に（顔にかからないように）
        fx.push({ k: "pts", t: now, x: e.x, y: Math.max(e.y + 8, w.y + 26), text: `+${e.pts}`, c: DYES[e.n] });
      } else if (e.k === "rainbow") {
        if (snd) sndRainbow();
        fx.push({ k: "msg", t: now, text: `にじ！ +${RAINBOW_PTS}`, rainbow: true, dur: 1.5 });
        hooks.say(`にじ！ ${pt(RAINBOW_PTS)}のボーナス。しばらく、絵の具が 2 倍です。`);
      } else if (e.k === "hit") die(now);
    }
    w.ev.length = 0;
    // 足あと（色が付いてから。走っているときだけ）
    const s = Math.floor(w.dist / 10);
    if (s !== stride) {
      stride = s;
      const band = w.rainbowT > 0 ? s % 8 : w.band;
      if (w.ground && band >= 0 && mode === "play") {
        prints.push({ x: w.dist + PX + (s % 2 ? 5 : 11), c: DYES[band] });
        if (prints.length > 60) prints.shift();
      }
    }
    if (w.score !== shown) {
      const was = shown;
      shown = w.score;
      el.score.textContent = fmt(w.score);
      // きょうのおねがい「夢中ジャンプで 30 点」・ひみつ「ジャンプ名人」（渡すのは payOut。遊んでいるあいだは、ここで覚えるだけ）
      if (!tracked && w.score >= WISH_AT) {
        tracked = true;
        oweWish = true;
      }
      if (!unlocked && w.score >= MASTER_AT) {
        unlocked = true;
        oweMaster = true;
        fx.push({ k: "msg", t: now, text: `${MASTER_AT} 点！`, rainbow: true, dur: 1.4 });
      }
      if (prevBest > 0 && !passed && w.score > prevBest) {
        passed = true;
        fx.push({ k: "msg", t: now, text: "ベストこえた！", rainbow: false, dur: 1.3 });
        hooks.say("ベストをこえました！");
      } else if (was >= 0 && Math.floor(w.score / 25) > Math.floor(was / 25)) hooks.say(pt(Math.floor(w.score / 25) * 25));
    }
  }

  function die(now: number) {
    mode = "end";
    endT = 0;
    endX = 0;
    endY = w.y;
    shake = calm ? 0 : 1;
    held.clear();
    overAt = now + END_TIME * 1000;
    if (soundOn()) sndHit();
  }

  /**
   * 遊んでいるあいだに届いた「きょうのおねがい」「ひみつ」を渡す（終わったとき・止めたとき・部品が消えるとき）。
   * 知らせ（画面の下に 3 秒ほど出る）が、スマホでは遊ぶ所の下（走る子の所）にかぶって、ころぶもとになるため
   */
  function payOut() {
    if (oweWish) {
      oweWish = false;
      track("jump");
    }
    if (oweMaster) {
      oweMaster = false;
      unlock("jump");
    }
  }

  function finish(now: number) {
    mode = "over";
    overAt = now;
    payOut();
    const rec = getRec();
    const prev = rec.best;
    const better = w.score > prev;
    const r: Result = { score: w.score, prev, better, first: rec.plays === 0 && prev === 0, paint: w.paint, rainbows: w.rainbows };
    saveRec({ v: 1, best: Math.max(prev, w.score), plays: rec.plays + 1 });
    if (better && prev > 0) {
      emit({ type: "toast", title: "夢中ジャンプ、ベスト更新！", sub: `${pt(prev)} → ${pt(w.score)}`, color: "#7fd0f5" });
      if (soundOn()) sndBest();
    }
    hooks.phase("over", { r });
  }

  function pauseGame(why: Why) {
    if (mode !== "play") return;
    // 始めたすぐあと（画面が動いているあいだ）は、見えなくなっても止めない（1 秒たっても見えなければ、loop で止める）
    if (why === "away" && performance.now() - startAt < 1000) return;
    mode = "pause";
    window.cancelAnimationFrame(raf);
    raf = 0;
    held.clear();
    w.hold = false;
    draw(performance.now(), 1);
    hooks.phase("pause", { why, score: w.score });
    payOut();
  }

  const onTheme = () => {
    theme = readTheme(cv, mqDark.matches);
    cache.clear();
    paintBg();
    draw(performance.now(), 1);
  };
  const onCalm = () => {
    calm = mqCalm.matches;
    draw(performance.now(), 1);
  };
  mqDark.addEventListener?.("change", onTheme);
  mqCalm.addEventListener?.("change", onCalm);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => layout());
  if (ro) ro.observe(cv);
  else window.addEventListener("resize", layout);
  layout();
  // ドットの字（点・ことば・数字）を先に読みこんでおく（canvas の字は、読みこみを始めてくれないことがある）
  document.fonts?.load(`16px ${theme.font}`, "にじ！+0123456789ベストこえた点スタート").then(
    () => draw(performance.now(), 1),
    () => {},
  );

  return {
    start() {
      if (!ctx || mode === "play" || mode === "end") return;
      payOut();
      w = newWorld(Math.floor(Math.random() * 4294967296), calm);
      mode = "play";
      count = 0;
      acc = 0;
      prevDist = 0;
      prevY = 0;
      endX = 0;
      endY = 0;
      shake = 0;
      shown = -1;
      tracked = false;
      unlocked = false;
      passed = false;
      prevBest = getRec().best;
      stride = 0;
      fx.length = 0;
      trail.length = 0;
      prints.length = 0;
      held.clear();
      el.score.textContent = "0";
      startAt = performance.now();
      last = startAt;
      fx.push({ k: "msg", t: startAt, text: "スタート！", rainbow: false, dur: 1.3 });
      if (soundOn()) playNote({ n: 12, kind: "pop", v: 0.25 });
      hooks.phase("play");
      hooks.say("スタート！ 押すとジャンプ。長く押すと高く、空中でもう 1 回跳べます。");
      kick();
    },
    pause: pauseGame,
    visible(v) {
      seen = v;
      if (!v) pauseGame("away");
    },
    resume() {
      if (mode !== "pause") return;
      mode = "play";
      count = COUNT;
      startAt = performance.now();
      last = startAt;
      hooks.phase("play");
      hooks.say("3、2、1 のあとに、つづきから。");
      kick();
    },
    press(src, from) {
      lastIn = from;
      if (mode !== "play" || count > 0) return;
      held.add(src);
      w.press++;
    },
    release(src) {
      held.delete(src);
    },
    releaseAll() {
      held.clear();
    },
    mode: () => mode,
    canRestart: () => mode === "over" && performance.now() - overAt > 450,
    lastInput: () => lastIn,
    peek: () => ({
      mode,
      t: w.t,
      dist: w.dist,
      speed: w.speed,
      score: w.score,
      y: w.y,
      ground: w.ground,
      dbl: w.dbl,
      chain: w.chain,
      paint: w.paint,
      rainbows: w.rainbows,
      band: w.band,
      count,
      held: held.size,
      obs: w.obs.map((o) => ({ k: o.k, x: Math.round(o.x - w.dist), y: o.y })),
      drops: w.drops.map((d) => ({ x: Math.round(d.x - w.dist), y: d.y, n: d.n, got: d.got >= 0, miss: d.miss })),
      S,
      Sc,
      topY,
    }),
    auto(p) {
      bot = p ? newBot(p) : null;
    },
    bonus(n) {
      if (mode === "play") w.bonus += n;
    },
    destroy() {
      payOut();
      mode = "idle";
      window.cancelAnimationFrame(raf);
      raf = 0;
      ro?.disconnect();
      window.removeEventListener("resize", layout);
      mqDark.removeEventListener?.("change", onTheme);
      mqCalm.removeEventListener?.("change", onCalm);
    },
  };
}

/* ───── 手元だけ：決まった動きで遊ぶ「ためし遊び」（点の決め方を調べる。本番には入らない） ───── */

type BotOpt = { sigma?: number; miss?: number; greed?: number; seed?: number };
type Plan = { at: number; up: number; dbl: number; up2: number; did: 0 | 1 | 2 };
type Bot = { r: () => number; sigma: number; miss: number; greed: number; plan: Plan | null; tried: Set<Drop> };

function newBot(p: BotOpt): Bot {
  return { r: mulberry(p.seed ?? 7), sigma: p.sigma ?? 0.06, miss: p.miss ?? 0.04, greed: p.greed ?? 0.5, plan: null, tried: new Set() };
}

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());

/** 押す長さ hold 秒で跳んだとき、足が h より上にいる時間（押してからの秒）。dbl 秒で 2 段ジャンプ（hold2 秒押す） */
function airWindow(hold: number, h: number, dbl = -1, hold2 = 0): [number, number] | null {
  let y = 0;
  let vy = JUMP_V;
  let t = 0;
  let jt = 0;
  let cut = false;
  let used = false;
  let until = hold;
  let t1 = -1;
  for (let i = 0; i < 600; i++) {
    if (dbl >= 0 && !used && t >= dbl) {
      used = true;
      vy = AIR_V;
      jt = 0;
      cut = false;
      until = t + hold2;
    }
    const holding = t < until;
    t += STEP;
    jt += STEP;
    if (!cut && vy > 0 && !holding && jt >= MIN_HOLD) {
      cut = true;
      if (vy > CUT_V) vy = CUT_V;
    }
    vy -= (vy > 0 && !cut ? G_HOLD : G_FALL) * STEP;
    y += vy * STEP;
    if (y > CEIL) {
      y = CEIL;
      if (vy > 0) vy = 0;
    }
    if (y <= 0) break;
    if (y > h && t1 < 0) t1 = t;
    if (y <= h && t1 >= 0) return [t1, t];
  }
  return t1 >= 0 ? [t1, t] : null;
}

/** ためし遊びの 1 歩：次のじゃま物（近いものはまとめて）に合わせて、少しずれた時刻に押す。ときどき絵の具もねらう */
function botStep(b: Bot, w: World) {
  const p = b.plan;
  if (p) {
    if (p.did === 0 && w.t >= p.at) {
      if (w.ground) {
        w.press++;
        p.did = 1;
        p.at = w.t;
      } else p.at = w.t + STEP;
    }
    if (p.did === 1 && p.dbl >= 0 && w.t >= p.at + p.dbl) {
      w.press++;
      p.did = 2;
    }
    w.hold = (p.did === 1 && w.t < p.at + p.up) || (p.did === 2 && w.t < p.at + p.dbl + p.up2);
    if (p.did > 0 && w.ground && w.t > p.at + 0.06) b.plan = null;
    return;
  }
  w.hold = false;
  if (!w.ground) return;
  const front = w.dist + PX + 13;
  const back = w.dist + PX + 5;
  // 次のじゃま物（高い紙ひこうきは、跳ばずに通す）
  const ahead = w.obs
    .filter((o) => o.k !== "high")
    .map((o) => {
      const hs = KINDS[o.k].hit;
      const l = Math.min(...hs.map((h) => h[0]));
      const r = Math.max(...hs.map((h) => h[0] + h[2]));
      const top = Math.max(...hs.map((h) => o.y + h[1] + h[3]));
      return { o, l: o.x + l, r: o.x + r, top };
    })
    .filter((a) => a.r > back)
    .sort((a, z) => a.l - z.l);
  if (ahead.length) {
    const a = ahead[0];
    const closing = w.speed - a.o.vx;
    const tt = (a.l - front) / closing;
    if (tt < 1.0) {
      // すぐあとに続くもの（34 マスより近い）は、まとめて跳ぶ
      let r = a.r;
      let top = a.top;
      for (const z of ahead.slice(1)) {
        if (z.l - r > 34) break;
        r = Math.max(r, z.r);
        top = Math.max(top, z.top);
      }
      const dur = (r - a.l + 8) / closing;
      let hold = top <= 8 ? 0.12 : top <= 15 ? 0.2 : 0.42;
      let dbl = -1;
      let win = airWindow(hold, top + 0.5);
      if (!win || win[1] - win[0] < dur + 0.04) {
        hold = 0.42;
        dbl = 0.3;
        win = airWindow(hold, top + 0.5, dbl, 0.3);
      }
      if (!win) return;
      const P = (tt + dur - win[1] + tt - win[0]) / 2;
      let at = w.t + P + gauss(b.r) * b.sigma;
      if (b.r() < b.miss) at += 0.15 + b.r() * 0.25;
      b.plan = { at, up: hold, dbl, up2: 0.3, did: 0 };
      return;
    }
  }
  // 絵の具をねらう（じゃま物とぶつからないときだけ）
  for (const d of w.drops) {
    if (d.got >= 0 || d.miss || d.y < 16 || b.tried.has(d)) continue;
    const td = (d.x - 4 - (w.dist + PX + 16)) / w.speed;
    if (td < 0) continue;
    if (td > 0.7) break;
    b.tried.add(d);
    if (b.r() >= b.greed) return;
    if (ahead.some((a) => (a.l - front) / (w.speed - a.o.vx) < td + 0.9)) return;
    const hold = d.y <= 35 ? 0.14 : 0.42;
    const dbl = d.y > 60 ? 0.3 : -1;
    // 取る所（足から 19 マス）の上のはしが、しずくに届く高さ
    const win = airWindow(hold, d.y - 21, dbl, 0.3);
    if (!win) return;
    b.plan = { at: w.t + td - (win[0] + win[1]) / 2 + 0.05 + gauss(b.r) * b.sigma, up: hold, dbl, up2: 0.3, did: 0 };
    return;
  }
}

/** ためし遊びを n 回（点の散らばり方を返す） */
function simMany(o: BotOpt & { n?: number; maxT?: number } = {}) {
  const n = o.n ?? 200;
  const out: { score: number; t: number; paint: number; rb: number }[] = [];
  for (let i = 0; i < n; i++) {
    const w = newWorld((o.seed ?? 1) * 7919 + i * 104729, false);
    const b = newBot({ ...o, seed: (o.seed ?? 1) * 31 + i });
    while (!w.dead && w.t < (o.maxT ?? 400)) {
      botStep(b, w);
      stepWorld(w, STEP);
      w.ev.length = 0;
    }
    out.push({ score: w.score, t: Math.round(w.t), paint: w.paint, rb: w.rainbows });
  }
  const s = out.map((x) => x.score).sort((a, z) => a - z);
  const q = (k: number) => s[Math.min(s.length - 1, Math.floor(k * s.length))];
  const mean = (f: (x: (typeof out)[number]) => number) => Math.round((out.reduce((a, x) => a + f(x), 0) / out.length) * 10) / 10;
  return {
    n,
    mean: mean((x) => x.score),
    p10: q(0.1),
    p25: q(0.25),
    median: q(0.5),
    p75: q(0.75),
    p90: q(0.9),
    max: s[s.length - 1],
    over30: Math.round((s.filter((x) => x >= WISH_AT).length / n) * 100),
    over100: Math.round((s.filter((x) => x >= MASTER_AT).length / n) * 100),
    secs: mean((x) => x.t),
    paint: mean((x) => x.paint),
    rainbows: mean((x) => x.rb),
  };
}

/* ───── 画面 ───── */

type View = { k: "idle" } | { k: "play" } | { k: "pause"; why: Why; score: number } | { k: "over"; r: Result };

/** 遊び方の図（DOM のドット絵。c はバンダナの白） */
const ICON_RUN: Rows = JUMP.map((r) => r.replace(/C/g, "l").replace(/P/g, "w"));
const ICON_UP: Rows = ["....k....", "...kyk...", "..kyyyk..", ".kyyyyyk.", "kkkyyykkk", "..kyyyk..", "..kyyyk..", "..kyyyk..", "..kkkkk.."];
const ICON_TWO: Rows = ["....k....", "...kgk...", "..kgggk..", ".kggkggk.", "kgk...kgk", "kk..k..kk", "...kgk...", "..kgggk..", ".kggkggk.", "kgk...kgk", "kk.....kk"];
/** 8 色のしずく（ド→高いド。8 つ目のピンクは currentColor） */
const ICON_RAINBOW: Rows = MINI.map((row) =>
  "roygsbpc"
    .split("")
    .map((ch) => row.replace(/[cC]/g, ch))
    .join("."),
);

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** ジャンプのキー（日本語入力のときも、キーの場所で見る） */
const isJumpKey = (e: ReactKeyboardEvent) => e.key === " " || e.key === "Spacebar" || e.code === "Space" || e.key === "ArrowUp" || e.code === "KeyW" || e.key === "w" || e.key === "W";

export function SecretJump() {
  const rec = useRec();
  const { sound } = useSaved();
  const [view, setView] = useState<View>({ k: "idle" });
  const [said, setSaid] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef<HTMLElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    const score = scoreRef.current;
    if (!cv || !stage || !score) return;
    const g = createGame(
      cv,
      { score },
      {
        phase(p, info) {
          if (p === "play") setView({ k: "play" });
          else if (p === "pause") {
            const why = info?.why ?? "stop";
            setView({ k: "pause", why, score: info?.score ?? 0 });
            setSaid(`${WHY[why]}［つづける］か、遊ぶ所を押すと、つづきから遊べます。`);
          } else if (p === "over" && info?.r) {
            setView({ k: "over", r: info.r });
            setSaid(resultText(info.r));
          } else setView({ k: "idle" });
        },
        say: setSaid,
      },
    );
    gameRef.current = g;

    // 止める：ほかのタブ・アプリへ移った・ウィンドウから出た・白紙の演出が始まった・遊ぶ所が半分より多くかくれた
    const onVis = () => {
      if (document.hidden) g.pause("hidden");
    };
    const onBlur = () => {
      g.releaseAll();
      g.pause("hidden");
    };
    const off = on((e) => {
      if (e.type === "play") g.pause("show");
    });
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (es) => {
              const e = es[es.length - 1];
              if (e) g.visible(e.intersectionRatio >= 0.4);
            },
            { threshold: [0, 0.4, 0.8] },
          );
    io?.observe(stage);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);

    // 確かめる用（手元の画面だけ。本番には入れない）
    const w = window as unknown as Record<string, unknown>;
    if (process.env.NODE_ENV !== "production") w.__muchuJump = { peek: g.peek, auto: g.auto, bonus: g.bonus, sim: simMany };

    return () => {
      off();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      if (process.env.NODE_ENV !== "production") delete w.__muchuJump;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  /** 始める（もう一度も）。音の用意は、押したこのときに。遊ぶ所を選んで（スペースキーで跳べるように）、ぜんぶ見えるように */
  const begin = () => {
    primeAudio();
    const g = gameRef.current;
    if (!g) return;
    g.start();
    stageRef.current?.focus({ preventScroll: true });
    const box = boxRef.current;
    if (box) {
      const r = box.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) box.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    }
  };
  const goOn = () => {
    primeAudio();
    gameRef.current?.resume();
    stageRef.current?.focus({ preventScroll: true });
  };
  const stop = () => {
    gameRef.current?.pause("stop");
    // ［とめる］は消えるので、［つづける］を選んでおく（スペース・Enter で、つづきから）
    window.setTimeout(() => goRef.current?.focus({ preventScroll: true }), 60);
  };
  // 札のまわり（ボタンでない所）を押しても、始まる・つづく
  const panelClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (view.k === "idle") begin();
    else if (view.k === "pause") goOn();
  };

  // 遊ぶ所を押す（指・マウス）：押した瞬間に跳ぶ。はなすまで、高く
  const stageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const g = gameRef.current;
    if (!g) return;
    if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
    if (g.mode() !== "play") return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 指が外れたときなど */
    }
    g.press(`p${e.pointerId}`, "pointer");
  };
  const stageUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    gameRef.current?.release(`p${e.pointerId}`);
    // スマホは、指をはなしたときにしか音の用意ができない
    if (e.type === "pointerup" && !audioReady()) primeAudio();
  };
  // キー：遊ぶ所を選んでいるときだけ（ボタンの上のキーは、ボタンにまかせる）
  const stageKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const g = gameRef.current;
    if (!g) return;
    const m = g.mode();
    if (isJumpKey(e) || e.key === "Enter") {
      // 遊んでいるあいだの Enter は、なにもしない
      if (e.key === "Enter" && (m === "play" || m === "end")) return;
      e.preventDefault();
      if (!audioReady()) primeAudio();
      if (e.repeat) return;
      if (m === "play") g.press("key", "key");
      else if (m === "idle") begin();
      else if (m === "pause") goOn();
      else if (m === "over" && g.canRestart()) begin();
      return;
    }
    if (e.key === "Escape" && m === "play") {
      e.preventDefault();
      g.pause("stop");
    }
  };
  const stageKeyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (isJumpKey(e)) gameRef.current?.release("key");
  };
  // キーボードで遊んでいて、ほかの所へ移った（Tab）ときは止める
  const stageBlur = (e: ReactFocusEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (!g) return;
    g.release("key");
    if (e.relatedTarget && g.lastInput() === "key") g.pause("away");
  };

  const playing = view.k === "play";
  const r = view.k === "over" ? view.r : null;

  return (
    <section className="hm-sec hs-jp" aria-labelledby="hs-jp-h">
      <div className="hm-wrap">
        <h2 id="hs-jp-h" className="hm-h2 px-title">
          夢中ジャンプ
        </h2>
        <p className="hm-lead">
          <span className="keep">白紙のページを走って、</span>
          <span className="keep">{"8 色の絵の具を集めよう。"}</span>
          <span className="keep">画面を押す（スペースキー）と、</span>
          <span className="keep">ジャンプ。</span>
        </p>

        <div className="hs-jp-game">
          <div ref={boxRef} className="hs-jp-box">
            <div className="hs-jp-hud">
              <p className="hs-jp-stat">
                <span className="hs-jp-k">スコア</span>
                <b ref={scoreRef} />
              </p>
              <p className="hs-jp-stat hs-jp-best">
                <span className="hs-jp-k">ベスト</span>
                <b>{fmt(rec.best)}</b>
              </p>
              <button type="button" className="hs-jp-stop" onClick={stop} disabled={!playing}>
                とめる
              </button>
            </div>

            <div
              ref={stageRef}
              className="hs-jp-stage"
              tabIndex={0}
              role="group"
              aria-label="夢中ジャンプの遊ぶ所（押すと、ジャンプ）"
              aria-describedby="hs-jp-how"
              onPointerDown={stageDown}
              onPointerUp={stageUp}
              onPointerCancel={stageUp}
              onLostPointerCapture={stageUp}
              onKeyDown={stageKey}
              onKeyUp={stageKeyUp}
              onBlur={stageBlur}
              onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} aria-hidden="true" />
            </div>

            {view.k !== "play" && (
              <div className={`hs-jp-panel is-${view.k}`} onClick={panelClick}>
                {view.k === "idle" && (
                  <div className="hs-jp-card">
                    <p className="hs-jp-title">
                      <Pixels rows={ICON_RUN} size={30} />
                      <span>
                        <span className="keep">白紙のページを、</span>
                        <span className="keep">走ろう</span>
                      </span>
                    </p>
                    <button type="button" className="hm-btn hm-btn--main hs-jp-go" onClick={begin}>
                      <span aria-hidden="true">▶</span>
                      スタート
                    </button>
                    <p className="hs-jp-sub">{rec.plays > 0 ? `ベスト ${pt(rec.best)}・${fmt(rec.plays)} 回遊んだ` : "ベスト：未プレイ"}</p>
                    {!sound && <p className="hs-jp-mute">下の［音を出す］をオンにすると、取った絵の具の音が鳴ります</p>}
                  </div>
                )}
                {view.k === "pause" && (
                  <div className="hs-jp-card">
                    <p className="hs-jp-title">ひと休み</p>
                    <p className="hs-jp-why">{WHY[view.why]}</p>
                    <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-jp-go" onClick={goOn}>
                      <span aria-hidden="true">▶</span>
                      つづける
                    </button>
                    <p className="hs-jp-sub">{`いまのスコア ${pt(view.score)}`}</p>
                  </div>
                )}
                {r && (
                  <div className="hs-jp-card is-result">
                    <p className="hs-jp-rank px-title">{rankOf(r.score)}</p>
                    <p className="hs-jp-total">
                      <span className="hs-jp-k">スコア</span>
                      <b>{fmt(r.score)}</b>
                      <span className="hs-jp-u">点</span>
                    </p>
                    <p className="hs-jp-tags">
                      {r.first ? (
                        <span className="hs-jp-tag">はじめての記録</span>
                      ) : r.better ? (
                        <span className="hs-jp-tag is-rainbow">ベスト更新！</span>
                      ) : (
                        <span className="hs-jp-was">{`ベスト ${pt(r.prev)}`}</span>
                      )}
                    </p>
                    <ul className="hs-jp-sum">
                      <li>{`絵の具 ${r.paint} こ`}</li>
                      <li>{`にじ ${r.rainbows} 回`}</li>
                    </ul>
                    <button type="button" className="hm-btn hm-btn--main hs-jp-go" onClick={begin}>
                      もう一度
                    </button>
                    <p className="hs-jp-again-k">スペースキーでも、もう一度</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 遊び方の図（押す・長く押す・空中でもう 1 回・ドから順に 8 こで、にじ） */}
          <ul id="hs-jp-how" className="hs-jp-how">
            <li>
              <span className="hs-jp-how-i">
                <Pixels rows={ICON_RUN} size={26} />
              </span>
              <span>
                <span className="keep">押す→</span>
                <span className="keep">ジャンプ</span>
              </span>
            </li>
            <li>
              <span className="hs-jp-how-i">
                <Pixels rows={ICON_UP} size={16} />
              </span>
              <span>
                <span className="keep">長く押す→</span>
                <span className="keep">高く</span>
              </span>
            </li>
            <li>
              <span className="hs-jp-how-i">
                <Pixels rows={ICON_TWO} size={16} />
              </span>
              <span>
                <span className="keep">空中で</span>
                <span className="keep">{"もう 1 回"}</span>
              </span>
            </li>
            <li className="is-wide">
              <span className="hs-jp-how-i is-rainbow">
                <Pixels rows={ICON_RAINBOW} size={94} />
              </span>
              <span>
                <span className="keep">{"ドから順に 8 こで、"}</span>
                <span className="keep">{"にじ（+15 点）"}</span>
              </span>
            </li>
          </ul>

          <div className="hs-jp-bar">
            <SoundSwitch />
          </div>
          <p className="hs-jp-keys">キーボードでも遊べます（遊ぶ所を選んで、スペース・↑・W でジャンプ。Esc で止める）</p>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
