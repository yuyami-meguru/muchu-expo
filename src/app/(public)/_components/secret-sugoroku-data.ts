/*
 * 夢中万博すごろく（secret-sugoroku.tsx）の盤・できごと・小さなドット絵。v0.42.0（2026-12-02 ユーザー「12 周目も足す」）
 * ＊ここに書いた「あの日のこと」は、このサイトに載っていること（2026-12-01 に確かめた）だけ。ほかの事実を足さないこと＊
 *   使ってよい事実：2026 年 11 月 28 日（土）10:00〜14:00・広島工業大学 沼田校舎・キャッチコピー「つながる夢、広がる未来！」・
 *   共通グッズの白いバンダナ（「スタートは、みんな同じ白から」・同じ白から、それぞれの色へ）・お店・出し物 20（6 部門：体験・茶屋・地域・
 *   ステージ発表・個人発表と展示・実行委員）・無料送迎バス（行きは 大原駅前（フレスタ側）のバス停から）・正門から知育館は坂道を歩いて約 10 分・
 *   焼きそば（鉄板で焼きたて・300 円）・エンカレ茶屋（団子 1 個・飲み物・金平糖のセット 300 円。さくら茶はエンカレの桜）・
 *   押し花しおりづくり（生徒が育てた花。大食堂）・大食堂（体験と休憩）・エンカレマルシェ（地域のつくり手の紹介。お米（2 kg）1000 円・羊毛たわし）・
 *   生き物と昆虫の展示（知育館 3 階 302 教室）・教科展示（知育館 2 階 201 小講義室）・放送局（知育館 2 階の放送ブースから、館内に BGM とお知らせ）・
 *   ステージ発表（知育館 2 階 ロビー。お笑いライブ「ネオ職員室」11:00〜11:10・宮島宮大工 トークイベント「宮大工の魅力とは？」13:00〜13:30）・
 *   ピアノの発表（クラフトセンターの音楽室）・夢中アワード（ユニーク・チャーミング・リメンバー・ドリームの 4 つ）・
 *   このひみつのホームは 11 月 29 日 0:00 から
 *   出さないもの：人の名前・票の数・ここに無いお店の名前・ねだん・時間・場所・数（夢中万博クイズの「出さないもの」と同じ）
 * - それ以外の文（しろと会った・紙ひこうき・風にとんだバンダナ・8 色の絵の具…）は、あの日のことを言わない、おはなしのできごと
 * - 文は分かち書き（ことばのまとまりの間に空白）。数と単位のあいだは nb() で、折り返さない空白（U+00A0）にする
 * - 絵：1 文字＝1 マス。色の文字は sprites.tsx の PAL と同じ（k 紺の線・w 白・l 明るい灰・m 灰・d こい灰・g 緑・G こい緑・o オレンジ・
 *   O こいオレンジ・r 赤・y 黄・b 青・B こい青・t 木・T こい木・p 紫・s 水色・c ＝ CSS の color）
 */
import { SPRITES } from "@/components/pixel/sprites";
import { ART } from "./secret-story-data";

export type Rows = readonly string[];

/** 文の中の「数と単位」のあいだの空白は、折り返さない空白に（「3 マス」「300 円」が行の終わりで切れないように） */
export const nb = (s: string) => s.replace(/(\d) (?=\S)/g, "$1 ");

/** バンダナの 8 色（ドレミファソラシドの順）と、その名前 */
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
export const COLOR_NAMES = ["赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"] as const;

/* ───── 小さなドット絵（マスの印。よこ 16 マスくらいまで） ───── */

/** バス停（まるい標識と柱） */
const STOP: Rows = ["..kkkkk..", ".krrrrrk.", "krrwwwrrk", "krwwwwwrk", "krrwwwrrk", ".krrrrrk.", "..kkkkk..", "....k....", "....k....", "....k....", "....k....", "..kkkkk.."];
/** バス（横から） */
const BUS: Rows = [
  ".kkkkkkkkkkkkkk.",
  "kbbbbbbbbbbbbbbk",
  "kwsswsswsswssswk",
  "kwsswsswsswssswk",
  "kwwwwwwwwwwwwwwk",
  "kbbbbbbbbbbbbbbk",
  "kwwwwwwwwwwwwwwk",
  "kkkkkkkkkkkkkkkk",
  "..kkk......kkk..",
  "..kdk......kdk..",
  "..kkk......kkk..",
];
/** 正門（2 本の門柱。左に表札） */
const GATE: Rows = ["kkkkk....kkkkk", "klllk....klllk", "kkkkk....kkkkk", ".klk......klk.", ".kwk......klk.", ".kwk......klk.", ".klk......klk.", ".klk......klk.", ".klk......klk.", "kkkkk....kkkkk"];
/** 坂道（右へ上る、草の坂） */
const SLOPE: Rows = ["............kk", "..........kkgk", "........kkgggk", "......kkggGggk", "....kkgggggggk", "..kkggggGggggk", "kkgggggggggGgk", "kkkkkkkkkkkkkk"];
/** しろ（白い紙の子。はちまきは白いバンダナ） */
const SHIRO_S: Rows = ["..kkkkkk..", ".kwwwwwwk.", "kwwwwwwwwk", "kkkkkkkkkk", "kllllllllk", "kwwkwwkwwk", "kwwwwwwwwk", "kwwwkkwwwk", "kwwwwwwwwk", "kkkkkkkkkk", "..k....k..", ".kk....kk."];
/** 知育館（3 階だて。1 階のまん中に入口） */
const SCHOOL: Rows = [
  "..kkkkkkkkkk..",
  "..kmmmmmmmmk..",
  "kkkkkkkkkkkkkk",
  "kwwwwwwwwwwwwk",
  "kwswswswswswsk",
  "kwwwwwwwwwwwwk",
  "kwswswswswswsk",
  "kwwwwwwwwwwwwk",
  "kwswswTTwswswk",
  "kwwwwwTTwwwwwk",
  "kkkkkkkkkkkkkk",
];
/** てんとう虫 */
const BUG: Rows = ["..k.....k..", "...k...k...", "....kkk....", "..kkdddkk..", ".krrkdkrrk.", "krrrrkrrrrk", "krkrrkrrkrk", "krrrrkrrrrk", ".krrrkrrrk.", "..kkkkkkk.."];
/** ステージ（赤いまくと、マイク） */
const STAGE: Rows = [
  "kkkkkkkkkkkkkk",
  "krrrrrrrrrrrrk",
  "krrkkkkkkkkrrk",
  "krk...kk...krk",
  "krk..kllk..krk",
  "krk..kllk..krk",
  "krk...kk...krk",
  "krk...kk...krk",
  "krk..kkkk..krk",
  "kkkkkkkkkkkkkk",
  "kttttttttttttk",
  "kkkkkkkkkkkkkk",
];
/** 焼きそばの鉄板 */
const TEPPAN: Rows = ["..OTOgOTOTO...", ".TOTOTOgOTOTO.", "kkkkkkkkkkkkkk", "kmmmmmmmmmmmmk", "kddddddddddddk", "kkkkkkkkkkkkkk", ".kk........kk.", ".kk........kk."];
/** 湯のみと、団子 1 個（団子の色は c） */
const CHAYA: Rows = [".l..l........", "..l..l...kkk.", ".l..l...kcwck", "kkkkkk..kccck", "kwwwwk...kkk.", "kbbbbk....T..", "kwwwwk....T..", ".kwwk.....T..", "..kk......T.."];
/** さくら茶（湯のみに、桜の花。花とお茶は c） */
const SAKURA: Rows = [".l..l...", "..l..l..", "kkkkkkkk", "kcccccck", "kwwwwwwk", "kwwcwwwk", "kwcycwwk", "kwwcwwwk", ".kwwwwk.", "..kkkk.."];
/** 大食堂のテーブル */
const TABLE: Rows = [".....kkk....", "....kwwwk...", "kkkkkkkkkkkk", "kttttttttttk", "kkkkkkkkkkkk", ".kTk....kTk.", ".kTk....kTk.", ".kkk....kkk."];
/** 屋台のテント */
const TENT: Rows = ["....kkkk....", "..kkrwrwkk..", "kkrwrwrwrwkk", "kkkkkkkkkkkk", ".kTk....kTk.", ".kTk....kTk.", "kkkkkkkkkkkk", "kttttttttttk", "kkkkkkkkkkkk"];
/** たてがたのピアノ */
const PIANO: Rows = ["kkkkkkkkkkkk", "kTTTTTTTTTTk", "kTttttttttTk", "kTttttttttTk", "kkkkkkkkkkkk", "kwkwkwwkwkwk", "kwwwwwwwwwwk", "kkkkkkkkkkkk", ".kTk....kTk.", ".kkk....kkk."];
/** お宮（宮大工がつくる、木の屋根と赤い柱） */
const MIYA: Rows = ["......k......", "....kkTkk....", "..kkTTTTTkk..", "kkTTTTTTTTTkk", "kkkkkkkkkkkkk", "..krk...krk..", "..krk...krk..", "..krk...krk..", "kkkkkkkkkkkkk"];
/** 白い紙（はしを 1 つ折った） */
const PAPER: Rows = ["kkkkkkk..", "kwwwwwkk.", "kwwwwwklk", "kwwwwwkkk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", "kkkkkkkkk"];
/** 時計（2 時） */
const CLOCK: Rows = ["..kkkkk..", ".kwwwwwk.", "kwwwkwkwk", "kwwwkkwwk", "kwwwkwwwk", "kwwwwwwwk", "kwwwwwwwk", ".kwwwwwk.", "..kkkkk.."];

/** バンダナ（ひし形に広げた形。布は c。sprites.tsx の bandana の小さい版） */
function diamond(n: number): Rows {
  const c = (n - 1) / 2;
  return Array.from({ length: n }, (_, y) =>
    Array.from({ length: n }, (_, x) => {
      const d = Math.abs(x - c) + Math.abs(y - c);
      if (d > c) return ".";
      if (d === c) return "k";
      if (d === c - 2) return x % 2 === 0 ? "l" : "c";
      return d === 0 ? "l" : "c";
    }).join(""),
  );
}
/** にじ（7 色の半円。ピンクは PAL に無いので 7 色） */
function rainbow(w = 15, h = 8): Rows {
  const bands = "roygsbp";
  const cx = (w - 1) / 2;
  return Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => {
      const r = Math.hypot(x - cx, y - (h - 0.5));
      const i = Math.floor(h - 0.5 - r);
      return i >= 0 && i < bands.length && r <= h - 0.5 ? bands[i] : ".";
    }).join(""),
  );
}
/** 絵を横にならべる（下をそろえる。あいだに 1 マス） */
function side(...list: Rows[]): Rows {
  const h = Math.max(...list.map((r) => r.length));
  return Array.from({ length: h }, (_, y) =>
    list
      .map((r) => {
        const w = Math.max(...r.map((s) => s.length));
        return (r[y - (h - r.length)] ?? "").padEnd(w, ".");
      })
      .join("."),
  );
}
const BANDANA = diamond(11);

/**
 * こま（白い紙の子の顔。はちまきは c＝その人のバンダナの色）。しろは白いバンダナ（c→白・C→うすい灰）
 */
const PIECE_ROWS: Rows = ["..kkkkkk..", ".kwwwwwwk.", "kcccccccck", "kCCCCCCCCk", "kwwwwwwwwk", "kwwkwwkwwk", "kwwwwwwwwk", "kwwwkkwwwk", ".kwwwwwwk.", "..kkkkkk.."];
export const PIECE: Rows = PIECE_ROWS.map((s) => s.replace(/C/g, "c"));
export const PIECE_WHITE: Rows = PIECE_ROWS.map((s) => s.replace(/c/g, "w").replace(/C/g, "l"));
/** しろ（はなしをするときの大きい絵） */
export const SHIRO_BIG: Rows = SPRITES.shiro;

/** さいころの目（よこ・たて 14 マス。1 は大きな赤い目） */
export function diceRows(n: number): Rows {
  const g: string[][] = Array.from({ length: 14 }, (_, y) => Array.from({ length: 14 }, (_, x) => (x === 0 || y === 0 || x === 13 || y === 13 ? "k" : x === 12 || y === 12 ? "l" : "w")));
  for (const [x, y] of [[0, 0], [13, 0], [0, 13], [13, 13]]) g[y][x] = ".";
  const at: Record<number, [number, number][]> = {
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
  };
  if (n === 1) for (let y = 5; y <= 8; y++) for (let x = 5; x <= 8; x++) g[y][x] = "r";
  for (const [cx, cy] of at[n] ?? []) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) g[3 + cy * 3 + dy][3 + cx * 3 + dx] = "k";
  return g.map((r) => r.join(""));
}

/* ───── 盤 ───── */

export type Kind = "go" | "back" | "rest" | "again" | "warp" | "all";
/** できごと：go すすむ・back もどる・rest 1 回休み・again もう 1 回・warp to ばんへ・all みんな n マス すすむ */
export type Ev = { k: Kind; n?: number; to?: number };
export type Sq = {
  /** マスの名前（ことばの短い名前） */
  name: string;
  icon: Rows;
  /** 絵の c の色 */
  tint?: string;
  /** 止まったときの文（できごとのマスは、できごとの文。効き目は fxLabel で後ろに足す） */
  text: string;
  ev?: Ev;
};

const PINK = "#ee82b4";
const sq = (name: string, icon: Rows, text: string, ev?: Ev, tint?: string): Sq => ({ name: nb(name), icon, text: nb(text), ev, tint });

/**
 * 30 マス（0 がスタート・29 がゴール）。あの日の流れ：バス停 → 送迎バス → 正門 → 坂道 → 知育館（2 階・3 階）→ お昼・茶屋・大食堂 → マルシェ →
 * 音楽室 → 午後のトーク → 14 時 → 夢中アワード。できごとは 13（4 割ほど）。ゴールの近く（23 から先）には、もどる・休みを置かない
 */
export const SQUARES: readonly Sq[] = [
  sq("スタート", STOP, "2026 年 11 月 28 日（土）。大原駅前（フレスタ側）の バス停から 出発！"),
  sq("無料送迎バス", BUS, "無料送迎バスに 乗れた！", { k: "go", n: 3 }),
  sq("バスの まど", ART.WINDOW, "まどの 外を 見ながら、ゆらゆら。どんな 一日に なるかな？"),
  sq("正門", GATE, "会場の 広島工業大学 沼田校舎。正門に 着いた！"),
  sq("坂道", SLOPE, "正門から 知育館までは、坂道を 歩いて 約 10 分。ふう、ひと休み。", { k: "rest" }),
  sq("しろ", SHIRO_S, "しろと 会った！ いっしょに 行こう。", { k: "go", n: 2 }),
  sq("知育館", SCHOOL, "知育館に 着いた！ どこから 回ろうかな。"),
  sq("放送局", SPRITES.mic, "知育館 2 階の 放送ブースから、館内に BGM が 流れてきた♪", { k: "all", n: 1 }),
  sq("教科展示", SPRITES.book, "知育館 2 階の 201 小講義室で、教科展示を 見た。"),
  sq("紙ひこうき", ART.PLANE, "白い 紙で、紙ひこうきを おった！ 焼きそばの マスまで ひとっとび。", { k: "warp", to: 13 }),
  sq("生き物と昆虫の展示", BUG, "知育館 3 階 302 教室の、生き物と 昆虫の 展示。もう一度 見たくて…", { k: "back", n: 2 }),
  sq("ステージ発表", STAGE, "知育館 2 階の ロビーで、お笑いライブ「ネオ職員室」（11:00〜11:10）。大わらい！", { k: "go", n: 2 }),
  sq("白いバンダナ", BANDANA, "共通グッズの 白いバンダナ。「スタートは、みんな同じ白から」", undefined, "#ffffff"),
  sq("焼きそば", TEPPAN, "鉄板で 焼きたての 焼きそば。300 円。いい におい！"),
  sq("風", BANDANA, "白いバンダナが 風に とんだ…さがしに 行こう。", { k: "rest" }, "#ffffff"),
  sq("エンカレ茶屋", CHAYA, "エンカレ茶屋の セット（団子 1 個・飲み物・金平糖）は 300 円。元気 いっぱい！", { k: "again" }, PINK),
  sq("さくら茶", SAKURA, "茶屋の さくら茶は、エンカレの 桜から。ほっと ひといき。", undefined, PINK),
  sq("押し花しおりづくり", ART.BOOKMARK, "大食堂で、押し花しおりづくり。生徒が 育てた 花で、自分だけの しおり。", undefined, PINK),
  sq("8 色の 絵の具", SPRITES.paint, "8 色の 絵の具を ひろった！ 白いバンダナを、どの 色に しようかな。", { k: "go", n: 2 }),
  sq("大食堂", TABLE, "大食堂は、体験と 休憩の 場所。ほっと ひと息。"),
  sq("エンカレマルシェ", side(ART.RICEBAG, ART.TAWASHI_P, ART.TAWASHI_Y), "地域の つくり手を 紹介する エンカレマルシェ。お米（2 kg）は 1000 円。羊毛たわしも あったよ。"),
  sq("お店・出し物", TENT, "お店・出し物は、ぜんぶで 20。体験・茶屋・地域・ステージ発表・個人発表と展示・実行委員の 6 部門。"),
  sq("ピアノの 発表", PIANO, "クラフトセンターの 音楽室で、ピアノの 発表。すてきな 音に、みんなの 足も かるく なった♪", { k: "all", n: 1 }),
  sq("キャッチコピー", rainbow(), "夢中万博の キャッチコピーは「つながる夢、広がる未来！」"),
  sq("宮大工の トーク", MIYA, "宮島宮大工 トークイベント「宮大工の魅力とは？」（13:00〜13:30）。ふむふむ！", { k: "go", n: 1 }),
  sq("8 色の 音", SPRITES.note, "赤は ド、ピンクは 高い ド。8 色の 音が ひびく♪"),
  sq("同じ白から", PAPER, "同じ白から、それぞれの 色へ。"),
  sq("14 時", CLOCK, "10:00〜14:00 の 夢中万博も、もうすぐ おしまい。"),
  sq("ラストスパート", SPRITES.sparkle, "ゴールは すぐ そこ！", { k: "again" }),
  sq("ゴール", SPRITES.trophy, "夢中アワード！ ユニーク・チャーミング・リメンバー・ドリームの 4 つの 賞。"),
];
export const GOAL = SQUARES.length - 1;

/** できごとの効き目（カードと読み上げ） */
export function fxLabel(ev: Ev) {
  switch (ev.k) {
    case "go":
      return nb(`${ev.n ?? 1} マス すすむ`);
    case "back":
      return nb(`${ev.n ?? 1} マス もどる`);
    case "rest":
      return nb("1 回 休み");
    case "again":
      return nb("もう 1 回 ふれる");
    case "warp":
      return nb(`${ev.to ?? 0} マスめへ ワープ`);
    case "all":
      return nb(`みんな ${ev.n ?? 1} マス すすむ`);
  }
}
/** マスの上の小さな札（できごとの種類） */
export function badgeOf(ev: Ev) {
  switch (ev.k) {
    case "go":
      return `+${ev.n ?? 1}`;
    case "back":
      return `−${ev.n ?? 1}`;
    case "rest":
      return "やすみ";
    case "again":
      return "もう1回";
    case "warp":
      return "ワープ";
    case "all":
      return "みんな";
  }
}
