/*
 * しろと はつもうで（secret-hatsumode.tsx）の データ：色と ねがいごと・場面ごとの ことば・きせつ・小さな 絵（1 文字 1 マス）。v0.54.0
 * おまいりの しかたは ところに よって ちがうので、「こうする きまり」とは 書かない（「する ところが 多いよ」）。神さま・ほんとうに ある 場所の 名前は 出さない
 */
import type { Scene } from "./secret-hatsumode-engine";

/** 8 色（ドレミファソラシド の じゅん） */
export const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
export const COLORS = ["赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"] as const;
/** えまの ねがいごと（色の じゅん。くぎりは 空白） */
export const WISHES = [
  "げんきに すごせますように",
  "夢中に なれる ものに 出会えますように",
  "べんきょうが すすみますように",
  "みんなと なかよく できますように",
  "いい 天気の 日が ふえますように",
  "ここいちばんで、力が 出せますように",
  "あたらしい ことに ちょうせん できますように",
  "大すきな 人が、笑顔で いますように",
] as const;
/** えまの 下の みじかい ことば */
export const SHORT = ["げんき", "夢中", "べんきょう", "なかよし", "天気", "ちから", "ちょうせん", "笑顔"] as const;

/* ───── きせつ ───── */

export type Season = "newyear" | "winter" | "spring" | "summer" | "autumn";
/** YYYY-MM-DD → きせつ（1 月 1〜7 日は お正月） */
export function seasonOf(day: string): Season {
  const [, m, d] = day.split("-").map(Number);
  if (m === 1 && d <= 7) return "newyear";
  return m >= 3 && m <= 5 ? "spring" : m >= 6 && m <= 8 ? "summer" : m >= 9 && m <= 11 ? "autumn" : "winter";
}
/** 空の 色（上から 7 だん）。[あけがた, あさ] */
export const SKY: Readonly<Record<Season, readonly [readonly string[], readonly string[]]>> = {
  newyear: [
    ["#5566a8", "#7479b8", "#9a8fc6", "#c9a3c4", "#efb3a6", "#f9cb90", "#fee3a4"],
    ["#79c2ee", "#8dcdf1", "#a4d8f4", "#bfe3f6", "#dbeef2", "#f4f1da", "#ffeebf"],
  ],
  winter: [
    ["#93a5cc", "#a2b3d6", "#b3c2df", "#c5d1e8", "#d6e0f0", "#e6ecf6", "#f3f6fb"],
    ["#8dbce6", "#9dc6ea", "#afd1ee", "#c3dcf2", "#d7e7f6", "#e8f1fa", "#f7fafe"],
  ],
  spring: [
    ["#a3b9e8", "#b3c3ec", "#c5cdef", "#d7d7ef", "#e8dfee", "#f5e4e9", "#fdebe6"],
    ["#86ccf0", "#96d4f2", "#a9dcf4", "#bde4f6", "#d2edf7", "#e7f4f7", "#fdf1f4"],
  ],
  summer: [
    ["#79b6e6", "#8cc3ea", "#a0d0ee", "#b6ddf0", "#cce9f0", "#e2f2ea", "#f7f4da"],
    ["#4bb0ec", "#5fbbee", "#77c7f0", "#90d3f2", "#abdef4", "#c7eaf6", "#e3f5f8"],
  ],
  autumn: [
    ["#8a9fd0", "#a3aed6", "#bdbddb", "#d6cbd9", "#ebd6cf", "#f7e0c2", "#fdebb8"],
    ["#74b4e6", "#87c0ea", "#9ccdee", "#b3d9f0", "#cbe5f0", "#e3eeea", "#f9f3dc"],
  ],
};

/* ───── ことば ───── */

/** 上の 絵の しるし（7 つの 場面） */
export const STOPS = ["とりい", "てみず", "おさいせん", "すず", "おまいり", "ねがいごと", "えま"] as const;
export const stopOf = (s: Scene, to: Scene) => ({ torii: 0, wash: 1, coin: 2, rope: 3, pray: 4, wish: 5, hang: 6, end: 7, walk: 0 })[s === "walk" ? to : s];
/** おまいりの じゅん */
export const RITES = ["おじぎ", "おじぎ", "パン", "パン", "ねがいごと", "おじぎ"] as const;
export const WASHES = ["ひだり手", "みぎ手", "口", "ひしゃくの え"] as const;
export const WASHED = ["ひだり手、ぴかぴか！", "みぎ手も、ぴかぴか！", "お口も、すっきり！", "ひしゃくも、きれい！"] as const;
/** 大きな ボタンの 名前 */
export const DO = {
  torii: "おじぎ",
  walk: "はやあるき！",
  wash: ["ひだり手に かける", "みぎ手に かける", "口を ゆすぐ", "えを あらう", "ぴかぴか！"],
  coin: "なげる！",
  rope: "すずを ならす",
  pray: "おじぎ",
  wish: "この えまに する",
  hang: "えまを かける",
  end: "もういちど おまいり",
} as const;
/** おわりの ひとこと（1 月・ほかの 月） */
export const CHEERS = ["いい 年に なりますように", "いい ことが ありますように"] as const;
/** 紙の 子の あいさつ */
export const HELLO = {
  newyear: ["あけまして\nおめでとう！", "ことしも\nよろしくね！", "おめでとう！", "いっしょだね！"],
  other: ["こんにちは！", "いい 天気！", "やあ、しろ！"],
} as const;

export const ASK = {
  torii: "とりいの まえで、ぺこり。 ごあいさつ しよう。",
  toWash: "まんなかは あけて、はしを とおるよ。",
  toCoin: { newyear: "おみせが いっぱい！ さわって みてね。", winter: "雪の 道を てくてく。 絵も さわって みてね。", spring: "さくらの 道を てくてく。 絵も さわって みてね。", summer: "ふうりんが いっぱい。 さわって みてね。", autumn: "もみじの 道を てくてく。 絵も さわって みてね。" } satisfies Record<Season, string>,
  toRope: "おさいせん、はいったね！",
  toPray: "いい 音！ つぎは おまいりだよ。",
  toHang: "ねがいごとの えまを、かけに いこう。",
  wash: ["ひかる ところに 水を かけよう。 まずは ひだり手。", "つぎは みぎ手。", "ひだり手に 水を うけて、口を ゆすごう。", "さいごに、もっていた ところも きれいに。", "ぴかぴかに なったね！"],
  coin: ["矢じるしが はこの 上に きたら、なげよう！", "もう 1\u00a0かい！ こんどは ゆっくり ねらおう。", "だいじょうぶ、こんどは はいるよ！"],
  rope: ["つなを もって、右へ 左へ ゆらそう。", "あと 2\u00a0かい、ガラン！", "あと 1\u00a0かい、ガラン ガラン！", "いい 音だね！"],
  pray: ["ひかって いる じゅんに やって みよう。", "もう 1\u00a0かい、おじぎ。", "手を あわせて、パン！", "もう 1\u00a0かい、パン！", "こころの 中で おねがい…", "さいごに、もう 1\u00a0かい おじぎ。"],
  wish: "ねがいごとを 1\u00a0つ えらぼう。",
  hang: "えまを かけよう。 どんな 音が するかな。",
  end: "おまいりの しかたは、ところに よって ちがうよ。",
} as const;

/** 右の ボタンを まちがえた ときの ひとこと（パンを おした・おじぎを した。じゅんに 出す） */
export const OOPS = {
  bow: ["パン… あれれ？\nつぎは おじぎ！", "ネコが\nおきちゃった！", "ふふっ、\nおじぎが さき！"],
  clap: ["ごつん！ あいたっ\nつぎは パン！", "ぺこ… おっとと\nつぎは パン！", "バンダナが ずれた！\nつぎは パン！"],
} as const;

/** おみせ（お正月） */
export const STALLS = [
  { x: 404, name: "たこやき", c: 0, kid: 1, say: ["あつあつ だよ！", "はふはふ！", "まんまる！"] },
  { x: 466, name: "わたあめ", c: 7, kid: 4, say: ["ふわふわ だよ！", "くも みたい！", "あま〜い！"] },
  { x: 528, name: "だんご", c: 3, kid: 6, say: ["もちもち だよ！", "3\u00a0つ ならんだ！", "おいしいよ！"] },
] as const;

/* ───── 小さな 絵（1 文字 1 マス。c は えらんだ 色） ───── */

type Rows = readonly string[];
/** えま（かける 台・ボタン・記録で つかう） */
export const EMA: Rows = [
  "......kk......",
  ".....kttk.....",
  "...kkttttkk...",
  ".kkttttttttkk.",
  "kttttttttttttk",
  "kkkkkkkkkkkkkk",
  ".kcccccccccck.",
  ".kccwwwwwwcck.",
  ".kcwwwkkwwwck.",
  ".kccwwwwwwcck.",
  ".kcccccccccck.",
  ".kkkkkkkkkkkk.",
];
/** 場面の しるし */
export const ICONS: readonly Rows[] = [
  ["kkkkkkkkkkkk", "krrrrrrrrrrk", ".kkrkkkkrkk.", "kkkrkkkkrkkk", "krrrrrrrrrrk", "kkkrkkkkrkkk", "..krk..krk..", "..krk..krk..", "..krk..krk..", "..kkk..kkk.."],
  [".kkkkkk.....", ".kssssk.....", ".kttttkkkkkk", ".kttttttttTk", ".kttttkkkkkk", ".kkkkkk.....", "...s........", "..ksk..s....", "..ksk.ksk...", "...k...k...."],
  ["...kkkkkk...", "..kyyyyyyk..", ".kywyyyyyyk.", "kywyykkyyyok", "kyyykyykyyok", "kyyykyykyyok", "kyyyykkyyyok", ".kyyyyyyyok.", "..kyyyyook..", "...kkkkkk..."],
  [".....kk.....", "....krrk....", "...kyyyyk...", "..kywyyyyk..", ".kywyyyyyok.", ".kyyyyyyyok.", ".kkkkkkkkkk.", ".kyyykkyyok.", "..kyykkyok..", "...kkkkkk..."],
  ["...kkkkkk...", "..kwwwwwwk..", ".kkkkkkkkkk.", "kwwwwwwwwwwk", "k.kwwwwwwk..", "..kwkwwkwk..", "..kwwwwwwk..", "kkkwwkkwwkkk", "..kwwwwwwk..", "...kkkkkk..."],
  ["..kkk..kkk..", ".khhhkkhhhk.", "khwhhhhhhhhk", "khhhhhhhhhhk", "khhhhhhhhhhk", ".khhhhhhhhk.", "..khhhhhhk..", "...khhhhk...", "....khhk....", ".....kk....."],
  [".....kk.....", "...kkttkk...", ".kkttttttkk.", "ktttttttttTk", "kkkkkkkkkkkk", ".kggggggggk.", ".kgwwwwwwgk.", ".kgwwwwwwgk.", ".kggggggggk.", ".kkkkkkkkkk."],
];
/** ねこ（ねて いる・おきた）。石の 灯ろうの 上 */
export const CAT: readonly Rows[] = [
  ["...............k..", ".k...k.kkkkk..kok.", "kokkkokoooookk.kok", "koooookooooookkook", "kokokokoOoooooook.", "kowwwokoooOooooOk.", ".kwwwkwoooooooook.", "..kkkkkkkkkkkkkk.."],
  [".k...k............", "kokkkok.......kk..", "koooook......kook.", "kokokok.kkkk..kok.", "kowhwokkooookkook.", ".kwwwkooOoooooook.", "..kwwwoooooOooook.", "..kkkkkkkkkkkkkk.."],
];
/** すずめ（とまる・つつく・はばたく） */
export const BIRD: readonly Rows[] = [
  ["..kkk....", ".kTTTk...", "okwkTTkk.", ".kwwTTTTk", ".kwwwTTkk", "..kwwwk..", "...k.k..."],
  [".........", "...kkkk..", ".kkTTTTkk", "kTTkTTTTk", "kwkwwTTk.", "okwwwwk..", ".k.k.k..."],
  ["....kk...", "..kkTTk..", ".kTTkTTk.", "okwkTTTkk", ".kwwwTTTk", "..kwwwkk.", "...kkk..."],
  [".........", "..kkk....", ".kTTTkkk.", "okwkTTTTk", ".kwwTTTk.", "..kkTTk..", "...kTk..."],
];
/** おかね（まわる） */
export const COIN: readonly Rows[] = [
  [".kkkk.", "kyyyyk", "kykkyk", "kykkok", "kyyook", ".kkkk."],
  ["..kk..", ".kyyk.", ".kkkk.", ".kkkk.", ".kyok.", "..kk.."],
  ["..kk..", "..ky..", "..ky..", "..ko..", "..ko..", "..kk.."],
];
/** かどまつ（お正月） */
export const KADOMATSU: Rows = [
  "......kk.........",
  ".....kgk..kk.....",
  "....kwgk.kgk.....",
  "...kwwgkkwgk.kk..",
  "...kwggkwwgkkgk..",
  "...kgggkwggkwgk..",
  "...kgGgkgggkwgk..",
  "...kgGgkgGgkggk..",
  ".k.kgGgkgGgkgGkk.",
  "kGkkgGgkgGgkgGkGk",
  "kGGGkGgkgGgkGkGGk",
  ".kGgGGkkgGkkGGgk.",
  "kGGGgGGkGkGGgGGGk",
  ".kGGrrGGGGrrGGGk.",
  "..kGrrGGGGrrGGk..",
  "..kkkkkkkkkkkkk..",
  "..ktTttTttTttTk..",
  "..kwwwwwwwwwwwk..",
  "..ktTttTttTttTk..",
  "..ktTttTttTttTk..",
  "..kwwwwwwwwwwwk..",
  "..ktTttTttTttTk..",
  "..kkkkkkkkkkkkk..",
];
