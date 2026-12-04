/*
 * しろのなぞとき（secret-nazo.tsx）の なぞ。v0.46.0（2026-12-05 ユーザー「16 周目も足す」）
 * - 8 つの なぞは、どれも この章の中だけで とける（サイトのほかの所は 見なくて よい）。こたえは 1 つだけ（.work/agent-nazo/check.mjs で確かめる）
 * - とくと、かくれていた 色が 1 つ もどる（color：0 赤＝ド … 7 ピンク＝高いド）。なぞの ばんごうと 色の じゅんは、わざと ばらばら
 * - さいごの なぞ：8 つの こたえの はじめの 字を、バンダナの 色の じゅん（ドレミ…）に ならべると「それぞれのいろへ」
 * - こたえと、こたえを 言ってしまう 文（why）は、そのままの字では 入れない（dec で もどす。作るときは
 *   [...s].map((c) => (c.codePointAt(0) ^ 0x2a5).toString(36)).join(".")）
 * - このファイルは ほかを 読みこまない（node で そのまま 読んで 確かめられるように）
 */

/** バンダナの 8 色（ドレミの じゅん）。kana：ドレミの なぞで、その音を ひらがなで 読んだ字。px：ドット絵の色の文字 */
export const COLORS = [
  { name: "赤", note: "ド", kana: "ど", hex: "#e2453c", px: "r" },
  { name: "オレンジ", note: "レ", kana: "れ", hex: "#f39a2b", px: "o" },
  { name: "黄色", note: "ミ", kana: "み", hex: "#f7d03a", px: "y" },
  { name: "緑", note: "ファ", kana: "ふぁ", hex: "#5fbe85", px: "g" },
  { name: "水色", note: "ソ", kana: "そ", hex: "#7fd0f5", px: "s" },
  { name: "青", note: "ラ", kana: "ら", hex: "#3b5cc4", px: "b" },
  { name: "紫", note: "シ", kana: "し", hex: "#8e7cf0", px: "p" },
  { name: "ピンク", note: "ド", kana: "ど", hex: "#ee82b4", px: "h" },
] as const;

/** なぞの絵（1 文字 1 マス。行は / で区切る。文字の色は sprites.tsx の PAL） */
export const ART = {
  suika: "kkkkkkkkkkkk/kwrrrkrrrrwk/kgwrrrrrkwgk/.kgwrkrrwgk./..kgwwwwgk../...kggggk.../....kkkk....",
  kasa: ".....k...../...kkbkk.../..kbbbbbk../.kbbbbbbbk./kbbbbbbbbbk/kkkkkkkkkkk/.....k...../.....k...../.....k.k.../......k....",
  cake: "..kkkkkkkkkk../.kwwrwwwwrwwk./kwwwwwwwwwwwwk/kyyyyyyyyyyyyk/kwwwwwwwwwwwwk/kyyyyyyyyyyyyk/kkkkkkkkkkkkkk/llllllllllllll",
  onigiri: ".....k...../....kwk..../...kwwwk.../..kwwlwwk../.kwwwwwwwk./kwwlwwwwlwk/kwwwwwwwwwk/kkkkkkkkkkk",
  kami: "kkkkkkk..../kwwwwwk..../kwwkkkkkkk./kwwkwwwwwk./kwwkwwwwwk./kkkkwwwwwk./...kwwwwwk./...kkkkkkk.",
  yama: "........................../.......k................../......kkkk................/.....kkgkkkk............../....kkgggGkkkk............/....kgggGgggkkkk........../...kggggggggGgkkkk......../..kkgggggggGggggkkkk....../.kkgggggggGggggGggkkkk..../kkgggggggGggggGggggGkkkk../kgggggggGggggGggggGgggkkkk",
  renkon: ".......kkkkk......./.....kktttttkk...../...kkttwwwwwttkk.../..kktwwwl.lwwwtkk../..ktwwww...wwwwtk../.ktwl.lwl.lwl.lwtk./.ktw...wwwww...wtk./ktwwl.lwwwwwl.lwwtk/ktwwwwwwl.lwwwwwwtk/ktwl.lww...wwl.lwtk/ktw...wwl.lww...wtk/ktwl.lwwwwwwwl.lwtk/.ktwwwwwwwwwwwwwtk./.ktwwwl.lwl.lwwwtk./..ktww...w...wwtk../..kktwl.lwl.lwtkk../...kkttwwwwwttkk.../.....kktttttkk...../.......kkkkk.......",
  tanuki: "..kk......kk../.kTTk....kTTk./.kTtkkkkkktTk./.kttttttttttk./kttddttttddttk/ktdwkdttdkwdtk/ktdddwwwwdddtk/kttttwwwwttttk/.kttwwkkwwttk./.kttwwwwwwttk./..kkttwwttkk../....kkkkkk....",
} as const;
export type ArtName = keyof typeof ART;
/** 絵の名前（ART か、sprites.tsx の SPRITES の fish・nazo） */
export type PicName = ArtName | "fish" | "nazo";

/** なぞの図：chain しりとりの列（art が無いのは ？）・pic 絵（alt は こたえを 言わない説明）・letter たぬきの てがみ・word さかさに よむ字 */
export type Fig =
  | { t: "chain"; items: readonly { art?: PicName; label: string }[] }
  | { t: "pic"; arts: readonly PicName[]; scale: number; alt: string }
  | { t: "letter"; art: PicName; text: string }
  | { t: "word"; text: string };
/** こたえ方：pick 1 つ えらぶ・tiles 字の札を ならべる・keys 色の けんばんを じゅんに おす */
export type Input = { t: "pick"; opts: readonly string[]; cols?: 3 } | { t: "tiles"; tiles: readonly string[] } | { t: "keys" };
export type Riddle = {
  id: string;
  /** もどる色（0〜7）。さいごの なぞは -1 */
  color: number;
  /** なぞの しゅるい（札に出す） */
  kind: string;
  /** 問い（まとまりごと。まとまりの中では 折り返さない） */
  q: readonly string[];
  fig?: Fig;
  input: Input;
  /** こたえの 字数（tiles・keys のマスの数） */
  len: number;
  hint: readonly string[];
  /** こたえ（dec で もどす） */
  ans: string;
  /** とけたあとの ひとこと（dec で もどす） */
  why: string;
};

export const RIDDLES: readonly Riddle[] = [
  {
    id: "n1",
    color: 2,
    kind: "しりとり",
    q: ["しりとりの つづきは どれ？"],
    fig: {
      t: "chain",
      items: [{ art: "suika", label: "すいか" }, { art: "kasa", label: "かさ" }, { art: "fish", label: "さかな" }, { art: "nazo", label: "なぞ" }, { label: "？" }],
    },
    input: { t: "pick", opts: ["くま", "ぞう", "ねこ", "うし"] },
    len: 1,
    hint: ["「な・ぞ」の、", "おしまいの 字から", "はじまる ものを さがそう。"],
    ans: "a2j.a1v",
    why: "a09.a1b.9y6.a2j.a08.a17.hx.a27.a2a.a1n.a1t.a17.a09.a2j.a08.a26.9ws.hx.a16.a2l.a1n.9wu.a04.a2j.a1v.1e3o",
  },
  {
    id: "n2",
    color: 6,
    kind: "なぞなぞ",
    q: ["あたまに 火が つくと、", "すこしずつ せが", "ひくく なる。", "おたんじょうびの ケーキに", "たっている もの、", "なあに？"],
    fig: { t: "pic", arts: ["cake"], scale: 7, alt: "おたんじょうびの ケーキの 絵" },
    input: { t: "pick", opts: ["いちご", "えんぴつ", "ふうせん", "ろうそく"] },
    len: 1,
    hint: ["ふーっと いきを", "ふきかけると、", "火が きえるよ。"],
    ans: "9wo.a1v.a2g.a22",
    why: "moe.a21.hx.a0x.a1t.a2i.hx.9wo.a1v.a2g.a22.a16.a04.a19.a2c.a0z.hx.a2k.a2e.a2a.a2n.a0x.hx.a1m.a2l.a26.a22.hx.a1b.9wu.a14.a07",
  },
  {
    id: "n3",
    color: 4,
    kind: "ことばの なぞ",
    q: ["おにぎりを つつむ ものと、", "かみと かみを", "くっつける もの。", "どちらも おなじ なまえ。", "なあに？"],
    fig: { t: "pic", arts: ["onigiri", "kami"], scale: 6, alt: "おにぎりと、2\u00a0まいの かみの 絵" },
    input: { t: "tiles", tiles: ["は", "の", "か", "さ", "り", "み", "ま", "て"] },
    len: 2,
    hint: ["たべる ほうは、", "くろくて うすい。", "こうさくで つかう ほうは、", "ぺたぺた。"],
    ans: "a17.9wv",
    why: "a27.a1a.a23.9wv.a17.hx.a17.9wv.a19.a04.a2e.a1v.a28.a22.a17.hx.a17.9wv.a07.a18.a10.9ws.9wn.a09.a17.9wv.a08.1e3o",
  },
  {
    id: "n4",
    color: 7,
    kind: "かたち さがし",
    q: ["しろが かいた やまの 絵。", "やまの せんが、", "ひらがなの 1\u00a0字に", "そっくり！", "どの 字かな？"],
    fig: { t: "pic", arts: ["yama"], scale: 8, alt: "やまの 絵。左から すこし のぼって てっぺん。そこから 右へ ながく くだっている" },
    input: { t: "pick", opts: ["く", "し", "へ", "つ", "の", "こ"], cols: 3 },
    len: 1,
    hint: ["ゆびで やまの せんを", "なぞってみよう。", "ちょっと のぼって、", "ながく くだる…"],
    ans: "a1p",
    why: "9wh.a1n.a17.hx.a26.a2i.a10.a17.hx.a1j.9ws.a21.a1b.a16.a09.a1p.a08.1e3o",
  },
  {
    id: "n5",
    color: 3,
    kind: "絵の なぞ",
    q: ["ある やさいを、", "わぎりに したよ。", "あなから むこうが", "のぞけるね。", "なんの やさい？"],
    fig: { t: "pic", arts: ["renkon"], scale: 8, alt: "まるく わぎりに した やさいの 絵。まるい あなが 8\u00a0こ あいている" },
    input: { t: "pick", opts: ["れんこん", "だいこん", "きゅうり", "にんじん"] },
    len: 1,
    hint: ["あなが たくさん ある やさい。", "かむと しゃきしゃき するよ。"],
    ans: "9wp.9x2.a2e.9x2",
    why: "a1z.a1b.a21.hx.a1t.a12.a1g.a1t.a17.hx.9wh.a28.a1t.a16.a04.9wp.9x2.a2e.9x2.1e3o",
  },
  {
    id: "n6",
    color: 5,
    kind: "さかさ ことば",
    q: ["うしろから よむと", "「かるい」に なる、", "うみの いきもの。", "なあに？"],
    fig: { t: "word", text: "かるい" },
    input: { t: "tiles", tiles: ["か", "く", "い", "ら", "る", "た", "じ", "こ"] },
    len: 3,
    hint: ["か・る・い を、", "うしろの 字から", "じゅんに よんでみて。"],
    ans: "a1t.9wu.a26",
    why: "a09.a26.9y6.9wu.9y6.a1t.a08.9x3.hx.a1v.a2a.9wo.a26.9ws.hx.9wt.9wl.a19.a04.a1t.9y6.9wu.9y6.a26.1e3o",
  },
  {
    id: "n7",
    color: 1,
    kind: "あんごう",
    q: ["たぬきから、", "あんごうの てがみが とどいた。", "なんて かいてある？", "たぬきの なまえが", "ヒントだよ。"],
    fig: { t: "letter", art: "tanuki", text: "たれいたぞたうこた" },
    input: { t: "tiles", tiles: ["ぞ", "た", "こ", "れ", "ぬ", "う", "き", "い"] },
    len: 5,
    hint: ["た・ぬき → 「た」を", "ぬいて よむと…？"],
    ans: "9wp.a1t.a2j.a1v.a2e",
    why: "a09.a2i.a08.9x3.hx.a15.a1t.a0z.hx.9wt.9wl.a19.a04.9wp.a1t.a2j.a1v.a2e.1e3o",
  },
  {
    id: "n8",
    color: 0,
    kind: "ドレミの なぞ",
    q: ["ドレミファソラシド の 中に、", "くもが うかぶ ところが", "かくれているよ。", "その 音を", "じゅんに おしてね。"],
    input: { t: "keys" },
    len: 2,
    hint: ["とりも ひこうきも", "とんでいる ところ。", "「ソ」から はじまるよ。"],
    ans: "a2g.9ws",
    why: "9w8.hx.a19.hx.9xo.hx.a0y.a04.a2g.9ws.1e3o",
  },
];

/** さいごの なぞ（8 つ とけたら あらわれる） */
export const FINAL: Riddle = {
  id: "fin",
  color: -1,
  kind: "さいごの なぞ",
  q: ["8\u00a0つの こたえの", "はじめの 字を、", "バンダナの 色の じゅん", "（ド レ ミ ファ ソ ラ シ ド）に", "ならべてね。", "なんて かいてある？"],
  input: { t: "tiles", tiles: ["ろ", "そ", "し", "れ", "へ", "い", "の", "か", "ぞ", "れ"] },
  len: 8,
  hint: ["ド の 色は 赤。", "赤い なぞの こたえの、", "はじめの 字から ならべるよ。"],
  ans: "a2g.9wp.a2j.9wp.a17.a1t.9wo.a1p",
  why: "",
};

/** かくした字を もどす */
export const dec = (s: string) => (s ? String.fromCodePoint(...s.split(".").map((x) => parseInt(x, 36) ^ 0x2a5)) : "");
