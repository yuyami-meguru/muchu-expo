/*
 * v0.41.0（2026-12-01 ユーザー「11 周目も足す」）：まちがいさがし（secret-machigai.tsx）の絵の表と、絵を組み立てる道具。
 * - 場面は 5 つ（あの日の会場：小食堂の茶屋・知育館 2 階のステージ・大食堂・エンカレマルシェ・冬の夜の会場）。どれにも「しろ」が出てくる
 * - 1 場面＝横 84・たて 56 マスの方眼。地（かべ・床・空…）を塗ってから、絵（prop）を順に重ねる。1 文字＝1 マス、「.」は透明
 * - 色の文字は sprites.tsx の PAL と同じ文字は同じ色（k 紺の線・w 白・l 明るい灰・m 灰・d こい灰・g 緑・G こい緑・o オレンジ・O こいオレンジ・
 *   r 赤・y 黄・b 青・B こい青・t 木・T こい木・p 紫・s 水色）。ここで足した色（ピンク・かべ・床・夜空・雪など）は下の PAL。
 *   c と C は、その絵ごとに色を決める文字（prop の c・C）
 * - まちがい：もとの絵の prop を 1 つ変える（絵を取りかえる・色を変える・向きを変える・消す）か、まちがいの絵にだけ 1 つ足す。
 *   当たりの四角は、もとの絵と「そのまちがいだけを入れた絵」をくらべて、ちがうマスを囲んで決める（手で数えない。絵を直しても、ずれない）
 * - しろのぼうけん（secret-story-data.ts）と 12 月のまど（secret-advent-art.ts）の絵も使う（変えない）
 */
import { SNOWMAN } from "./secret-advent-art";
import { ART, SHIRO } from "./secret-story-data";

export type Rows = readonly string[];

/** 場面の大きさ（マス） */
export const W = 84;
export const H = 56;

/** 色（1 文字 1 色） */
export const PAL: Readonly<Record<string, string>> = {
  // sprites.tsx の PAL と同じ
  k: "#1f2547",
  w: "#ffffff",
  l: "#c9d3e6",
  m: "#8a93ab",
  d: "#3b3f4f",
  g: "#5fbe85",
  G: "#2f8f57",
  o: "#f39a2b",
  O: "#c76a12",
  r: "#e2453c",
  y: "#f7d03a",
  b: "#3b5cc4",
  B: "#25398a",
  t: "#c99a52",
  T: "#8a5a22",
  p: "#8e7cf0",
  s: "#7fd0f5",
  // ここで足した色
  P: "#ee82b4", // ピンク（バンダナの 8 色の 8 つ目）
  e: "#f9cfe2", // うすいピンク（桜）
  R: "#a8322b", // こい赤（まく）
  Y: "#fff2a8", // うすい黄（明かり）
  q: "#a8ddb9", // うすい緑（草）
  a: "#e6f5fe", // 空（下のほう）
  A: "#c6e8fc", // 空（上のほう）
  W: "#f8f0de", // かべ（クリーム）
  V: "#f1e5c9", // かべのしま
  M: "#e4f1e9", // かべ（うすい緑）
  Z: "#d5eadf", // かべのしま
  F: "#e5c48c", // 床
  E: "#d3ad70", // 床の板の目
  H: "#a8763b", // はばき（かべと床のさかい）
  u: "#3a3f73", // ステージのかべ
  U: "#262a52", // 客席
  j: "#4f5590", // スポットライトの光（かべ）
  J: "#f6edc4", // スポットライトの光（床）
  n: "#141c44", // 夜空
  N: "#1f2a5e", // 夜空（地面の近く）
  x: "#eef4ff", // 雪
  X: "#c9d6ec", // 雪のかげ
};

/* ───── 絵 ───── */

/** のれん（茶屋のオレンジ。4 まいに白い花。flowers で、どの花があるか） */
function noren(flowers: readonly boolean[]): Rows {
  const join = (f: (i: number) => string) => [0, 1, 2, 3].map(f).join(".");
  const plain = () => "koooook";
  return [
    "k".repeat(31),
    `k${"T".repeat(29)}k`,
    "k".repeat(31),
    join(plain),
    join(plain),
    join((i) => (flowers[i] ? "koowook" : "koooook")),
    join((i) => (flowers[i] ? "kowywok" : "koooook")),
    join((i) => (flowers[i] ? "koowook" : "koooook")),
    join(plain),
    join(plain),
    join(() => "kkkkkkk"),
  ];
}

/** ちょうちん（赤） */
const LANTERN: Rows = [
  "...k...",
  "..kkk..",
  ".kkkkk.",
  "krrrrrk",
  "krwrrrk",
  "kRRRRRk",
  "krwrrrk",
  "krrrrrk",
  "kRRRRRk",
  "krrrrrk",
  ".kkkkk.",
  "..kkk..",
  "...k...",
];

/** かべの時計（9 時。もとの ART.CLOCK は 3 時） */
const CLOCK9: Rows = ["..kkkkk..", ".kwwwwwk.", "kwwwkwwwk", "kwwwkwwwk", "kwkkkwwwk", "kwwwwwwwk", "kwwwwwwwk", ".kwwwwwk.", "..kkkkk.."];

/** つくえ（幅 w・足の長さ legs） */
function table(w: number, legs: number): Rows {
  const mid = ".".repeat(w - 8);
  return ["k".repeat(w), `k${"t".repeat(w - 2)}k`, "k".repeat(w), ...Array.from({ length: legs - 1 }, () => `.kTk${mid}kTk.`), `.kkk${mid}kkk.`];
}

/** 三色団子（ピンク・白・緑。さらの上） */
const DANGO3: Rows = ["...kkk.kkk.kkk.....", "..kPPPkwwwkgggk....", "TTkPePkwwlkgqgkTTTT", "..kPPPkwllkgggk....", "...kkk.kkk.kkk....."];
/** 団子が 2 つ（緑がない） */
const DANGO2: Rows = ["...kkk.kkk.........", "..kPPPkwwwk........", "TTkPePkwwlkTTTTTTTT", "..kPPPkwllk........", "...kkk.kkk........."];
/** さら（幅 w） */
const plate = (w: number): Rows => ["k".repeat(w), `.k${"w".repeat(w - 4)}k.`, `..${"k".repeat(w - 4)}..`];
/** お品書き（字のかわりに線） */
const MENU: Rows = ["...k.k...", "..k...k..", "kkkkkkkkk", "kwwwwwwwk", "kwkkkwkwk", "kwwwwwwwk", "kwkkwkkwk", "kwwwwwwwk", "kkkkkkkkk"];
/** 湯のみ（c と C） */
const CUP: Rows = ["kkkkkk", "kcccCk", "kcwcCk", "kcccCk", "kcccCk", ".kkkk."];
/** ステージのライト（レンズの色は c） */
const LIGHT: Rows = ["..k..", ".kkk.", "kdddk", "kdmdk", "kcwck", ".kkk."];
/** スピーカー */
const SPEAKER: Rows = [
  "kkkkkkkkk",
  "kdddddddk",
  "kddkkkddk",
  "kdkmmmkdk",
  "kdkmkmkdk",
  "kdkmmmkdk",
  "kddkkkddk",
  "kdddddddk",
  "kddkkkddk",
  "kddkmkddk",
  "kddkkkddk",
  "kkkkkkkkk",
];
/** 音符（♪。色は c。sprites.tsx の note と同じ形） */
const NOTE: Rows = ["....kkkk", "....kcck", "....kck.", "....kck.", "....kck.", ".kkkkck.", "kcccck..", "kccck...", ".kkk...."];
/** ギター（sprites.tsx の guitar と同じ形） */
const GUITAR: Rows = [
  "..........kk",
  ".........ktk",
  "........ktk.",
  ".......ktk..",
  "......ktk...",
  "..kkkktk....",
  ".ktttwkk....",
  "kttkwktk....",
  "ktkkkttk....",
  "kttktttk....",
  ".ktttTk.....",
  "..kkkk......",
];
/** きらっ（色は c） */
const SPARK: Rows = ["..c..", "..c..", "ccwcc", "..c..", "..c.."];

/** 三角の旗（色は c） */
const FLAG: Rows = ["kkkkkkk", "kccccck", ".kccck.", ".kccck.", "..kck..", "...k..."];
/** 景品のたな */
const SHELF: Rows = ["k".repeat(23), `k${"T".repeat(21)}k`, "k".repeat(23), "..kk...............kk..", "..k.................k.."];
/** 景品の箱（色は c。黄色のリボン） */
const GIFT: Rows = [".kyk.", "kkykk", "kcyck", "kcyck", "kkkkk"];
/** ぺろぺろキャンディ（色は c） */
const LOLLY: Rows = [".kkk.", "kcwck", "kccck", ".kkk.", "..k..", "..k.."];
/** 玉を入れるかご */
const BASKET: Rows = ["kkkkkkkkkkkkk", "ktTtTtTtTtTtk", "kTtTtTtTtTtTk", ".ktTtTtTtTtk.", ".kkkkkkkkkkk."];
/** まど（cols 列 × rows 段のガラス。幅 13・高さ 11） */
function windowRows(cols: 2 | 3): Rows {
  const w = 13;
  const h = 11;
  const bars = cols === 2 ? [6] : [4, 8];
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    let s = "";
    for (let x = 0; x < w; x++) {
      if (y === 0 || y === h - 1 || y === 5 || x === 0 || x === w - 1 || bars.includes(x)) s += "k";
      else {
        // ガラスの光（左上のななめ）
        const lx = bars.filter((b) => b < x).pop() ?? 0;
        const ly = y < 5 ? 0 : 5;
        const dx = x - lx;
        const dy = y - ly;
        s += (dx === 1 && dy === 2) || (dx === 2 && dy === 1) ? "w" : "s";
      }
    }
    out.push(s);
  }
  return out;
}
/** 花びん（青） */
const VASE: Rows = ["..kkk..", ".kbbbk.", "kbwbbbk", "kbwbbbk", ".kbbbk.", "..kkk.."];

/** お米のふくろ（ラベルの色は c） */
const RICE: Rows = [
  "..kkkkk..",
  "...kwk...",
  "..kwwwk..",
  ".kwwwwwk.",
  "kwwwwwwwk",
  "kwcccccwk",
  "kwcwwwcwk",
  "kwcccccwk",
  "kwwwwwwwk",
  "kwwwwwwlk",
  ".kkkkkkk.",
];
/** のぼり（布の色は c。白い印は字のかわり） */
const NOBORI: Rows = [
  "kkkkkk",
  "kkcccck",
  "kkcwcck",
  "kkcccck",
  "kkcwwck",
  "kkcccck",
  "kkccwck",
  "kkcccck",
  "kkcwcck",
  "kkcccck",
  "kkkkkkk",
  "k......",
  "k......",
  "k......",
  "k......",
  "k......",
  "k......",
  "kk.....",
].map((r) => r.padEnd(7, "."));
/** 木の箱 */
const CRATE: Rows = ["k".repeat(19), `k${"t".repeat(17)}k`, `k${"T".repeat(17)}k`, `k${"t".repeat(17)}k`, `k${"T".repeat(17)}k`, "k".repeat(19)];
/** 雲（ART.CLOUD の右のふくらみが大きい形） */
const CLOUD2: Rows = [".....wwww...ww..", "...wwwwwwwwwwww.", "..wwwwwwwwwwwww.", "wwwwwwwwwwwwwwww", ".llllllllllllll."];
/** 鳥 */
const BIRD: Rows = [".k...k.", "k.k.k.k", "...k..."];
/** 小さな花（色は c） */
const POSY: Rows = [".c.", "cyc", ".c.", ".G.", "GG."];

/** 三日月（右が欠けた形。左右をかえると、向きがちがう） */
const MOON: Rows = [
  "....YYY....",
  "..YYYYy....",
  ".YYYy......",
  ".YYy.......",
  "YYYy.......",
  "YYYy.......",
  "YYYy.......",
  ".YYy.......",
  ".YYYy......",
  "..YYYYy....",
  "....YYY....",
];
/** 星（色は c） */
const STAR: Rows = ["..c..", ".cwc.", "..c.."];
/** 雪をかぶったもみの木 */
const PINE: Rows = [
  "....k....",
  "...kxk...",
  "..kxGGk..",
  "..kGGGk..",
  ".kxxGGGk.",
  ".kGGGGGk.",
  "kxxGGGGGk",
  "kGGGGGGGk",
  "kkkkkkkkk",
  "...kTk...",
  "...kTk...",
];
/** 街灯（明かりは c） */
const LAMP: Rows = [
  ".kkkkk.",
  "kcccccK",
  "kcwcccK",
  "kcccccK",
  ".kkkkk.",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "...m...",
  "..mmm..",
  ".kkkkk.",
].map((s) => s.replace(/K/g, "k"));
/** 知育館の夜（ART.SCHOOL のかべを灰に、屋根に雪、まどに明かり。dark に入れたまどは暗い。[階（上から 0）, 列（左から 0）]） */
function schoolNight(dark: readonly (readonly [number, number])[]): Rows {
  const winRows = [
    [5, 6],
    [10, 11],
    [15, 16],
  ];
  const winCols = [4, 9, 14, 19, 24];
  return ART.SCHOOL.map((row, y) =>
    [...row]
      .map((ch, x) => {
        if (y === 1 && ch === "m") return "x";
        if (ch === "w") return "l";
        if (ch !== "s") return ch;
        const f = winRows.findIndex((r) => r.includes(y));
        const c = winCols.findIndex((cx) => x === cx || x === cx + 1);
        return dark.some(([df, dc]) => df === f && dc === c) ? "B" : "Y";
      })
      .join(""),
  );
}

/* ───── 場面 ───── */

/** 絵 1 つ。x・y は左上のマス（y の代わりに b＝いちばん下の行でもよい）。c・C はその絵の c・C の色。key はまちがいで使う名前 */
export type Prop = { a: Rows; x: number; y?: number; b?: number; c?: string; C?: string; flip?: boolean; key?: string };
/** まちがい：key の絵を変える（set）か、まちがいの絵にだけ足す（add） */
export type DiffDef = { name: string; key?: string; set?: { a?: Rows; c?: string; flip?: boolean; hide?: boolean }; add?: Prop };
export type Bg = "chaya" | "stage" | "shokudo" | "marche" | "night";
export type SceneId = Bg;
export type SceneDef = {
  id: SceneId;
  /** 一覧の名前（短く） */
  name: string;
  /** 場所（絵の上の札。数と単位のあいだは、折り返さない空白） */
  place: string;
  props: readonly Prop[];
  diffs: readonly DiffDef[];
};

const shiroW = SHIRO.stand.w;

export const SCENES: readonly SceneDef[] = [
  {
    id: "chaya",
    name: "茶屋",
    place: "小食堂の茶屋",
    props: [
      { a: noren([true, true, true, true]), x: 27, y: 0, key: "noren" },
      { a: LANTERN, x: 18, y: 1 },
      { a: LANTERN, x: 60, y: 1 },
      { a: ART.WINDOW, x: 3, y: 12 },
      { a: MENU, x: 26, y: 15 },
      { a: ART.CLOCK, x: 71, y: 14, key: "clock" },
      // しろは、カウンターの向こう（カウンターより先に描く）
      { a: shiroW, x: 38, b: 42 },
      { a: table(80, 8), x: 2, b: 46 },
      { a: ART.KETTLE, x: 3, b: 35 },
      { a: ART.STEAM, x: 18, y: 21, c: "l" },
      { a: CUP, x: 22, b: 35, c: "g", C: "G" },
      { a: CUP, x: 29, b: 35, c: "e", C: "P" },
      { a: plate(28), x: 55, b: 35 },
      { a: DANGO3, x: 57, b: 33, key: "dango" },
      { a: ART.KONPEITO, x: 76, b: 33, c: "P" },
    ],
    diffs: [
      { name: "団子の数", key: "dango", set: { a: DANGO2 } },
      { name: "時計の針", key: "clock", set: { a: CLOCK9 } },
      { name: "のれんの花", key: "noren", set: { a: noren([true, true, false, true]) } },
    ],
  },
  {
    id: "stage",
    name: "ステージ",
    place: "知育館 2\u00a0階のステージ",
    props: [
      { a: LIGHT, x: 18, y: 6, c: "y" },
      { a: LIGHT, x: 31, y: 6, c: "y" },
      { a: LIGHT, x: 48, y: 6, c: "y", key: "light" },
      { a: LIGHT, x: 61, y: 6, c: "y" },
      { a: SPARK, x: 24, y: 16, c: "y" },
      { a: SPARK, x: 42, y: 19, c: "s" },
      { a: NOTE, x: 13, y: 23, c: "y" },
      { a: NOTE, x: 57, y: 14, c: "P", key: "note" },
      { a: NOTE, x: 65, y: 23, c: "s" },
      { a: SPEAKER, x: 11, b: 45 },
      { a: SPEAKER, x: 64, b: 45 },
      { a: GUITAR, x: 21, b: 45 },
      { a: ART.MIC, x: 33, b: 45 },
      { a: shiroW, x: 40, b: 45, key: "shiro" },
    ],
    diffs: [
      { name: "音符の向き", key: "note", set: { flip: true } },
      { name: "しろのバンダナの色", key: "shiro", set: { a: SHIRO.stand.c, c: "s" } },
      { name: "ライトの色", key: "light", set: { c: "P" } },
    ],
  },
  {
    id: "shokudo",
    name: "大食堂",
    place: "大食堂（押し花とまとあて）",
    props: [
      { a: ["k".repeat(80)], x: 2, y: 3 },
      ...["r", "o", "y", "g", "s", "b", "p", "P"].map((c, i): Prop => ({ a: FLAG, x: 3 + i * 10, y: 3, c, key: `flag${i}` })),
      { a: ART.PICTURE, x: 6, y: 14 },
      { a: windowRows(2), x: 38, y: 13, key: "window" },
      { a: table(26, 6), x: 2, b: 49 },
      { a: VASE, x: 4, b: 40 },
      { a: ART.FLOWER, x: 4, b: 36, c: "P", key: "cosmos" },
      { a: ART.BOOKMARK, x: 12, b: 40, c: "y" },
      { a: ART.BOOKMARK, x: 18, b: 40, c: "p" },
      { a: SHELF, x: 59, y: 20 },
      { a: GIFT, x: 61, b: 19, c: "P" },
      { a: GIFT, x: 67, b: 19, c: "s" },
      { a: LOLLY, x: 73, b: 19, c: "o" },
      { a: GIFT, x: 77, b: 19, c: "g" },
      { a: shiroW, x: 28, b: 47 },
      { a: ART.BALL, x: 55, y: 29 },
      { a: ART.BALL, x: 48, b: 47 },
      { a: ART.BALL, x: 52, b: 47, key: "ball" },
      { a: ART.BALL, x: 56, b: 47 },
      { a: BASKET, x: 47, b: 51 },
      { a: ART.TARGET, x: 67, b: 47 },
    ],
    diffs: [
      { name: "花の色", key: "cosmos", set: { c: "p" } },
      { name: "旗の色", key: "flag5", set: { c: "g" } },
      { name: "まどの数", key: "window", set: { a: windowRows(3) } },
      { name: "玉の数", key: "ball", set: { hide: true } },
    ],
  },
  {
    id: "marche",
    name: "マルシェ",
    place: "エンカレマルシェ",
    props: [
      { a: ART.SUN, x: 70, y: 2 },
      { a: ART.CLOUD, x: 4, y: 9 },
      { a: ART.CLOUD, x: 38, y: 4, key: "cloud" },
      { a: BIRD, x: 56, y: 15 },
      { a: ART.TREE, x: 0, b: 44 },
      { a: ART.TENT, x: 10, b: 44, c: "g" },
      { a: NOBORI, x: 33, b: 44, c: "g" },
      { a: ART.TAWASHI_P, x: 14, b: 40 },
      { a: ART.RICEBAG, x: 19, b: 40 },
      { a: ART.TAWASHI_Y, x: 27, b: 40 },
      { a: RICE, x: 56, b: 46, c: "g", key: "rice" },
      { a: ART.TAWASHI_Y, x: 40, b: 46 },
      { a: ART.TAWASHI_P, x: 45, b: 46, key: "tawashi" },
      { a: ART.TAWASHI_Y, x: 50, b: 46 },
      { a: CRATE, x: 38, b: 51 },
      { a: POSY, x: 4, b: 52, c: "P" },
      { a: POSY, x: 31, b: 54, c: "y" },
      { a: POSY, x: 62, b: 53, c: "p" },
      { a: shiroW, x: 65, b: 45, flip: true },
    ],
    diffs: [
      { name: "雲の形", key: "cloud", set: { a: CLOUD2 } },
      { name: "たわしの数", key: "tawashi", set: { hide: true } },
      { name: "とんでいる鳥", add: { a: BIRD, x: 22, y: 19 } },
      { name: "お米のふくろの色", key: "rice", set: { c: "r" } },
    ],
  },
  {
    id: "night",
    name: "冬の夜",
    place: "冬の夜の会場",
    props: [
      { a: MOON, x: 68, y: 3, key: "moon" },
      { a: STAR, x: 8, y: 5, c: "Y" },
      { a: STAR, x: 26, y: 3, c: "Y" },
      { a: STAR, x: 44, y: 9, c: "Y", key: "star" },
      { a: STAR, x: 56, y: 4, c: "Y" },
      { a: STAR, x: 36, y: 17, c: "Y" },
      { a: STAR, x: 78, y: 18, c: "Y" },
      { a: schoolNight([[0, 1], [2, 4], [1, 0]]), x: 3, b: 43, key: "school" },
      { a: LAMP, x: 34, b: 44, c: "Y", key: "lamp" },
      { a: PINE, x: 74, b: 44 },
      { a: SNOWMAN, x: 61, b: 46, key: "snowman" },
      { a: shiroW, x: 42, b: 46 },
    ],
    diffs: [
      { name: "まどの明かり", key: "school", set: { a: schoolNight([[0, 1], [2, 4], [1, 0], [1, 3]]) } },
      { name: "星の数", key: "star", set: { hide: true } },
      { name: "マフラーの色", key: "snowman", set: { a: SNOWMAN.map((s) => s.replace(/r/g, "g")) } },
      { name: "月の向き", key: "moon", set: { flip: true } },
      { name: "街灯の色", key: "lamp", set: { c: "P" } },
    ],
  },
];

/* ───── 組み立て ───── */

/** マスの場所から決まる 0〜1 の数（夜空の星・ふる雪・草のむら。どちらの絵でも同じ） */
function hash2(x: number, y: number) {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 7, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** 地を塗る（g は W×H の文字の番号） */
function paintBg(bg: Bg, g: Uint8Array) {
  const put = (x: number, y: number, ch: string) => {
    if (x >= 0 && x < W && y >= 0 && y < H) g[y * W + x] = ch.charCodeAt(0);
  };
  const room = (wa: string, wb: string, floorY: number) => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (y < floorY) put(x, y, x % 8 < 4 ? wa : wb);
        else if (y === floorY) put(x, y, "H");
        else {
          // 床：4 行ごとの板。板の目は 1 枚ずつずらす
          const fy = y - floorY - 1;
          const band = Math.floor(fy / 4);
          put(x, y, fy % 4 === 3 || x % 14 === (band % 2) * 7 ? "E" : "F");
        }
      }
  };
  if (bg === "chaya") return room("W", "V", 41);
  if (bg === "shokudo") return room("M", "Z", 43);
  if (bg === "stage") {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (y < 40) {
          // かべと、上から当たる光の三角
          const half = 3 + y * 0.5;
          put(x, y, Math.abs(x - 47.5) <= half ? "j" : "u");
        } else if (y < 47) {
          // ステージの床と、光の輪
          const inSpot = ((x - 47.5) / 17) ** 2 + ((y - 43.5) / 3.6) ** 2 <= 1;
          put(x, y, inSpot ? "J" : x % 12 === 0 ? "E" : "F");
        } else if (y === 47) put(x, y, "H");
        else if (y === 48) put(x, y, "k");
        else {
          // 客席（まるい頭が、ならぶ）
          const cx = ((x + 3) % 9) - 4;
          const cy = y - 53;
          put(x, y, cx * cx + cy * cy * 1.4 <= 9 ? "d" : "U");
        }
      }
    // まく（左右）と、上の飾り
    for (let y = 0; y < 47; y++)
      for (let x = 0; x < W; x++) {
        const edge = 8 - Math.round(Math.sin(y / 4.2) * 1.2) - (y > 30 ? Math.round((y - 30) / 5) : 0);
        const d = x < W / 2 ? x : W - 1 - x;
        if (d < edge) put(x, y, d % 3 === 1 ? "R" : "r");
        else if (d === edge) put(x, y, "R");
      }
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < 3; y++) put(x, y, "r");
      put(x, 3, x % 6 < 3 ? "R" : "r");
      put(x, 4, x % 2 === 0 ? "y" : x % 6 < 3 ? "R" : "u");
    }
    return;
  }
  if (bg === "marche") {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (y < 14) put(x, y, "A");
        else if (y < 16) put(x, y, (x + y) % 2 === 0 ? "A" : "a");
        else if (y < 44) put(x, y, "a");
        else if (y === 44) put(x, y, "g");
        else put(x, y, hash2(x, y) < 0.07 ? "g" : "q");
      }
    return;
  }
  // night：夜空（小さな星）と、雪の地面
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (y < 30) put(x, y, hash2(x, y) < 0.012 ? "l" : "n");
      else if (y < 32) put(x, y, (x + y) % 2 === 0 ? "n" : "N");
      else if (y < 43) put(x, y, "N");
      else if (y === 43) put(x, y, x % 9 < 5 ? "X" : "x");
      else put(x, y, hash2(x, y) < 0.05 ? "X" : "x");
    }
  // ふっている雪（夜空の上だけ。どちらの絵にも同じ所）
  for (let i = 0; i < 40; i++) put(Math.floor(hash2(i, 101) * W), Math.floor(hash2(i, 202) * 41), "w");
}

const widthOf = (r: Rows) => Math.max(...r.map((s) => s.length));

/** 絵を 1 つ重ねる */
function stamp(g: Uint8Array, p: Prop) {
  const w = widthOf(p.a);
  const top = p.y ?? (p.b ?? 0) - p.a.length + 1;
  p.a.forEach((row, ry) => {
    const y = top + ry;
    if (y < 0 || y >= H) return;
    for (let rx = 0; rx < row.length; rx++) {
      let ch = row[rx];
      if (ch === ".") continue;
      if (ch === "c") ch = p.c ?? "w";
      else if (ch === "C") ch = p.C ?? p.c ?? "l";
      const x = p.x + (p.flip ? w - 1 - rx : rx);
      if (x < 0 || x >= W) continue;
      g[y * W + x] = ch.charCodeAt(0);
    }
  });
}

/** 場面を組み立てる（on に入れたまちがいだけを入れる） */
function build(s: SceneDef, on: readonly number[]): Uint8Array {
  const g = new Uint8Array(W * H);
  paintBg(s.id, g);
  let props = s.props.slice();
  for (const i of on) {
    const d = s.diffs[i];
    if (d.add) props = [...props, d.add];
    if (d.key && d.set) {
      const set = d.set;
      props = props.flatMap((p) => (p.key !== d.key ? [p] : set.hide ? [] : [{ ...p, ...(set.a ? { a: set.a } : null), ...(set.c ? { c: set.c } : null), ...(set.flip ? { flip: !p.flip } : null) }]));
    }
  }
  for (const p of props) stamp(g, p);
  return g;
}

/** まちがいの場所（マスの四角。x0・y0 から x1・y1 まで、両はしを入れる） */
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Geo = { base: Uint8Array; mod: Uint8Array; boxes: readonly Box[] };

const cache = new Map<SceneId, Geo>();
/** 場面の 2 まいの絵と、まちがいの場所（1 回だけ組み立てる） */
export function geoOf(s: SceneDef): Geo {
  const hit = cache.get(s.id);
  if (hit) return hit;
  const base = build(s, []);
  const boxes = s.diffs.map((_, i) => {
    const one = build(s, [i]);
    const b = { x0: W, y0: H, x1: -1, y1: -1 };
    for (let k = 0; k < one.length; k++) {
      if (one[k] === base[k]) continue;
      const x = k % W;
      const y = Math.floor(k / W);
      b.x0 = Math.min(b.x0, x);
      b.y0 = Math.min(b.y0, y);
      b.x1 = Math.max(b.x1, x);
      b.y1 = Math.max(b.y1, y);
    }
    return b;
  });
  const geo = { base, mod: build(s, s.diffs.map((_, i) => i)), boxes };
  cache.set(s.id, geo);
  return geo;
}

/** 色の表（文字の番号 → [r, g, b]） */
const RGB: ([number, number, number] | undefined)[] = [];
for (const [ch, hex] of Object.entries(PAL)) {
  const n = parseInt(hex.slice(1), 16);
  RGB[ch.charCodeAt(0)] = [n >> 16, (n >> 8) & 255, n & 255];
}
/** 絵を RGBA の並びに（canvas の ImageData・確かめの道具の PNG で使う） */
export function toRGBA(g: Uint8Array) {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let k = 0; k < g.length; k++) {
    const c = RGB[g[k]] ?? [255, 0, 255];
    out[k * 4] = c[0];
    out[k * 4 + 1] = c[1];
    out[k * 4 + 2] = c[2];
    out[k * 4 + 3] = 255;
  }
  return out;
}
