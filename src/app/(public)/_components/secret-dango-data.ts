/*
 * しろの だんごや の もんだい 20（.work/agent-v52-dg/gen.mjs で たねから 作り、A* で いちばん 少ない 手＝てほん（par）を 出した。
 * どれも とける ことを .work/agent-v52-dg/check.mjs で 確かめた）と、色の 表。決まりと とく 道具は secret-dango-engine.ts
 * - board：くしごとに 下から 上への 色の 文字（r ド・o レ・y ミ・g ファ・s ソ・b ラ・p シ・h 高いド・w しろ）。"" は から の くし
 * - order：おきゃくさんの ちゅうもん（その 色を さいしょに しあげると「ちゅうもん どおり」。さいしょに しあげても さいごまで とける 色）
 */
export type Level = { n: number; name: string; board: readonly string[]; par: number; order?: string; hanami?: true };

export const LEVELS: readonly Level[] = [
  { n: 1, name: "はじめの いっぽん", board: ["rrr", "y", "yyyr"], par: 2 },
  { n: 2, name: "まぜこぜ だんご", board: ["boob", "bboo", ""], par: 4 },
  { n: 3, name: "みいろ だんご", board: ["rbrr", "yyyb", "yrbb", ""], par: 6, order: "b" },
  { n: 4, name: "おやつの じかん", board: ["gpps", "pssg", "spgg", "", ""], par: 7 },
  { n: 5, name: "でこぼこ くし", board: ["oorh", "o", "r", "hrhh", "ro"], par: 8, order: "h" },
  { n: 6, name: "はなみだんご", board: ["hghg", "ghwg", "wwhw", "", ""], par: 9, hanami: true },
  { n: 7, name: "よいろ だんご", board: ["yrrb", "ygby", "bbyg", "rrgg", "", ""], par: 9, order: "g" },
  { n: 8, name: "ちょっと せまい", board: ["ophs", "psho", "sphh", "soop", ""], par: 11 },
  { n: 9, name: "たかい ひくい", board: ["b", "bhg", "r", "grhb", "hrgg", "bhr"], par: 11, order: "h" },
  { n: 10, name: "いつつの いろ", board: ["yogo", "yroo", "rrgg", "yrsg", "ssys", "", ""], par: 13 },
  { n: 11, name: "おまつりの よる", board: ["psbh", "bpyy", "bshh", "ppsy", "byhs", "", ""], par: 15, order: "y" },
  { n: 12, name: "ぎゅうぎゅう", board: ["bopb", "prgb", "rgpb", "gpog", "oror", ""], par: 16 },
  { n: 13, name: "むっつの いろ", board: ["yrry", "rsoo", "ygob", "bbgs", "gsgr", "boys", "", ""], par: 17 },
  { n: 14, name: "つきみの よる", board: ["ophs", "osbb", "pbyb", "hoso", "ypyh", "spyh", "", ""], par: 19, order: "p" },
  { n: 15, name: "ゆきの ひの おみせ", board: ["bhgp", "grbg", "hypr", "ypbr", "ghbh", "ypyr", "", ""], par: 20 },
  { n: 16, name: "ななつの いろ", board: ["porg", "pogp", "gsyg", "osbr", "orpb", "bbys", "rsyy", "", ""], par: 21 },
  { n: 17, name: "おきゃくさん いっぱい", board: ["shso", "ohyg", "oypb", "bhyh", "ysgb", "bpps", "gogp", "", ""], par: 23, order: "y" },
  { n: 18, name: "ほしぞら だんご", board: ["yrph", "yhpp", "obry", "obsh", "oyrb", "shsr", "osbp", "", ""], par: 24 },
  { n: 19, name: "にじの まえ", board: ["ohrg", "pbpb", "ypos", "yosg", "ybhr", "gshy", "bros", "hpgr", "", ""], par: 26, order: "o" },
  { n: 20, name: "にじいろ だんご", board: ["bogg", "hogr", "hpsy", "oybh", "hpyr", "oygs", "brpr", "psbs", "", ""], par: 27 },
];

/** 色の 文字ごとの 絵の 色・なまえ・音（ド＝0。しろは 鈴の 高い ミ） */
export const HEX: Readonly<Record<string, string>> = { r: "#e2453c", o: "#f39a2b", y: "#f7d03a", g: "#5fbe85", s: "#7fd0f5", b: "#3b5cc4", p: "#8e7cf0", h: "#ee82b4", w: "#ffffff" };
export const NAME: Readonly<Record<string, string>> = { r: "赤", o: "オレンジ", y: "黄色", g: "緑", s: "水色", b: "青", p: "紫", h: "ピンク", w: "しろ" };
export const NOTE: Readonly<Record<string, number>> = { r: 0, o: 2, y: 4, g: 5, s: 7, b: 9, p: 11, h: 12, w: 16 };
/** ほし：てほん いない ★★★・てほん ＋ ゆとり いない ★★・できたら ★ */
export const slackOf = (par: number) => Math.max(2, Math.ceil(par / 4));
export const starsOf = (moves: number, par: number) => (moves <= par ? 3 : moves <= par + slackOf(par) ? 2 : 1);
