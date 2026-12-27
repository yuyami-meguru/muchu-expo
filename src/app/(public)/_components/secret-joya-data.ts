/*
 * じょやの かね（secret-joya.tsx）の ことばと、ドット絵の もと。v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）
 * - もやもや：くすっと わらえる、かるい「あるある」だけ。びょうき・からだ・お金・点数・ほかの 人の ことは 入れない
 * - まめちしき：ところに よって ちがう ので「〜する お寺が 多いよ」「〜する ところも あるよ」と 書く。108 の わけは いろいろ あるので、1 つに きめない
 */

/** もやもや（1 行なら 7 文字まで・2 行なら 上 5 文字、下 6 文字まで） */
export const WORDS: readonly (readonly [string, string?])[] = [
  ["ねぼう"], ["わすれもの"], ["つまみぐい"], ["あと 5\u00a0ふん"], ["へやが", "ぐちゃぐちゃ"], ["いいわけ"], ["うっかり"], ["くよくよ"], ["だらだら"], ["よふかし"],
  ["あとまわし"], ["やりかけ"], ["ごろごろ"], ["もじもじ"], ["そわそわ"], ["くつした", "かたっぽ"], ["にどね"], ["みちに", "まよった"], ["ボタンの", "かけちがい"], ["かさの", "おきわすれ"],
  ["プリン", "たべちゃった"], ["そうじは", "あとで"], ["しゅくだい", "あとで"], ["でんき", "つけっぱなし"], ["かぎ", "どこだっけ"], ["リモコン", "どこいった"], ["なにしに", "きたっけ"], ["ひとりごと"], ["めんどくさい"], ["また こんど"],
  ["いじっぱり"], ["つよがり"], ["しったかぶり"], ["よそみ"], ["はやとちり"], ["ききまちがい"], ["よみかけの", "本"], ["せんたく", "やまもり"], ["みずやり", "わすれ"], ["じゃんけん", "れんぱい"],
  ["おふろは", "あとで"], ["もう 1\u00a0回だけ"], ["ふてね"], ["ぼんやり"], ["おちゃ", "こぼした"], ["こたつから", "でられない"], ["みかん", "あと 1\u00a0こ"], ["ポケットの", "ティッシュ"], ["アイス", "とけちゃった"], ["ためいき"],
];

/** まめちしき（さいごまで いくたびに つぎの もの） */
export const TIPS: readonly (readonly string[])[] = [
  ["じょやの かねは、", "108\u00a0回 つく お寺が 多いよ。"],
  ["さいごの 1\u00a0回を、年が あけてから", "つく お寺も あるよ。"],
  ["108 の わけには、", "いろいろな せつが あるよ。"],
  ["かねを つく 木は", "「しゅもく」と いうよ。"],
  ["「じょや」は、", "大みそかの 夜の ことだよ。"],
  ["ならんで まつと、だれでも", "かねを つける お寺も あるよ。"],
  ["かねの 音の「ウォンウォン」は", "「うなり」と いうよ。"],
  ["大みそかの 夜に、", "そばを 食べる おうちが 多いよ。"],
  ["かねを つく 人や 時間は、", "お寺に よって ちがうよ。"],
];

/** しろの ひとこと */
export const LINES = {
  first: ["おしたまま ひっぱって！"],
  misoka: ["ことしの もやもや、", "ぜんぶ 色に しよう"],
  dawn: ["ことしも よろしくね"],
  good: ["いい 音！", "ひびいた〜", "きもちいい！", "おなかに くる〜", "じーん…", "すっきり！", "もう 1\u00a0回！"],
  great: ["ぴったり！", "めいじん！", "かんぺき！"],
  weak: ["あれれ？ コン…", "もうちょっと！", "ちいさい 音も いいね", "ゆびパッチンみたい"],
  drip: ["こつこつで 色に なった！"],
  slip: ["すってーん！", "ゆき、ふかふか〜", "しりもち ぽふっ", "ひっぱりすぎた〜"],
  done: ["ぜんぶ 色に なったよ！"],
  hyaku: ["ぼくの 星だ！"],
} as const;

/** 数ごとの ひとこと（108 の あとは、ときどき） */
export const MILES: Readonly<Record<number, string>> = {
  10: "10\u00a0回め！ ちょうし いいね", 30: "30\u00a0回！ うでが もちもち", 50: "50\u00a0回！ いい うで！", 77: "77\u00a0回！ ラッキー！", 100: "100\u00a0回！ すごい！",
  109: "109\u00a0回め！ おかわり！", 111: "111\u00a0回！ ぞろめ！", 123: "1・2・3 で 123\u00a0回！", 150: "150\u00a0回！ かねも びっくり", 200: "200\u00a0回！ しゅもくも にっこり", 222: "222\u00a0回！ にゃんにゃんにゃん", 300: "300\u00a0回！ レジェンド！", 365: "365\u00a0回！ 1\u00a0年ぶん！", 500: "500\u00a0回！ かねと なかよし", 777: "777\u00a0回！ ラッキー！", 1000: "1000\u00a0回！ でんせつ！",
};
export const EXTRA: readonly string[] = ["かねが てれてる", "お月さまも きいてるよ", "となりの 山まで とどいた", "うでが ぽかぽか", "ねこが「また？」だって", "ふくろうも リズムに のってる"];

/* ───── ドット絵（1 文字 1 マス） ───── */

/** k ふち・w 紙・l 紙の かげ・c バンダナ・C バンダナの かげ・h ほっぺ */
export const SHIRO: readonly string[] = [
  "......kkkkkkkkkkkkk.....",
  "......kwwwwwwwwwwwwk....",
  "......kwwwwwwwwwwwwlk...",
  "......kwwwwwwwwwwwwllk..",
  "...kkkkkkkkkkkkkkkkkkkk.",
  "..kcccccccccccccccccccck",
  ".kccccccccccccccccccccCk",
  ".kcckCCCCCCCCCCCCCCCCCk.",
  "kcck..kwwwwwwwwwwwwwwk..",
  "kck...kwwwwwwwwwwwwwwk..",
  ".k....kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwwk..",
  "......kwwwwwwwwwwwwwlk..",
  "......kllllllllllllllk..",
  "......kkkkkkkkkkkkkkkk..",
];
/** 顔（左上は からだの (12, 10)。x は ほっぺ） */
export const FACES: Readonly<Record<string, readonly string[]>> = {
  open: ["..k....k.", "..k....k.", "..k....k.", "hh......h", "....kk..."],
  happy: ["..k....k.", ".k.k..k.k", ".........", "hh.kkkk.h", "....kk..."],
  pull: [".k.....k.", "..k...k..", ".k.....k.", "hh.....hh", "...kkk..."],
  ready: ["..k....k.", "..k....k.", ".........", "hh.kkk..h", "...krk..."],
  dizzy: ["k.k...k.k", ".k.....k.", "k.k...k.k", ".........", "h..kkk..h"],
  shut: [".........", ".kkk.kkk.", ".........", "hh.....hh", "....kk..."],
  wow: ["..k....k.", "..k....k.", "..k....k.", "hh.kk...h", "...kk...."],
};
/** しりもち（手前の 足） */
export const SEAT: readonly string[] = ["kkkk....kkkk", "kwwkk..kwwkk", "kwwwk..kwwwk", ".kkkk...kkkk"];

/** あかりの さかい目（k ふち・t 木・p 紙・q 紙の かげ） */
export const LAMP: readonly string[] = [
  "....kkkkk....",
  "...ktttttk...",
  "..kkkkkkkkk..",
  ".kqpppppppqk.",
  "kqpppppppppqk",
  "kqqqqqqqqqqqk",
  "kqpppppppppqk",
  "kqpppppppppqk",
  "kqpppppppppqk",
  "kqpppppppppqk",
  "kqqqqqqqqqqqk",
  "kqpppppppppqk",
  ".kqpppppppqk.",
  "..kkkkkkkkk..",
  "...ktttttk...",
  "...kk...kk...",
];
/** あかりの 顔（左上は (2, 6)）。sleep ねている・smile にっこり・sing うたう */
export const LAMP_FACES: Readonly<Record<string, readonly string[]>> = {
  sleep: [".........", ".kk...kk.", ".........", "....k...."],
  smile: ["..k...k..", ".k.k.k.k.", ".........", "...kkk..."],
  sing: ["..k...k..", ".k.k.k.k.", "...kkk...", "...krk..."],
};

/** ふくろう（いつもは ねている。OWL_UP は 目を さました とき） */
export const OWL: readonly string[] = [
  ".k.......k.",
  ".kkkkkkkkk.",
  "kbtttttttbk",
  "ktwwwtwwwtk",
  "ktkkktkkktk",
  "ktwwwywwwtk",
  "kbtttytttbk",
  "kbbtdtdtbbk",
  "kbbdtdtdbbk",
  "kbbtdtdtbbk",
  ".kbbtttbbk.",
  "..kkykykk..",
];
export const OWL_UP: Readonly<Record<number, string>> = { 3: "kwwwwwwwwwk", 4: "kwkkwwwkkwk", 5: "kwkkwywkkwk", 6: "kbwwtytwwbk" };
/** まるくなって ねむる ねこ（CAT_UP は ちらっと 見た とき） */
export const CAT: readonly string[] = [
  "..k....k..............",
  ".kok..kwk.............",
  ".kookkwwk...kkkkkk....",
  "koooowwwwkkkwwwwoookk.",
  "kooowwwwwkwwwwwwwooook",
  "kwwwwwwwwkwwwwwwwwoowk",
  "kwkkwwkkwkwwwwwwwwwwwk",
  "kwwwhhwwwkwwwwwwwwwwwk",
  ".kwwwwwwkwwwwwwwkkkkkk",
  "..kkkkkkwwwwwwwkoodwwk",
  "....kkkkkkkkkkkkkkkkk.",
];
export const CAT_UP: Readonly<Record<number, string>> = { 5: "kwkkwwwwwkwwwwwwwwoowk", 6: "kwkkwwkkwkwwwwwwwwwwwk" };
/** ゆきうさぎ（g 葉っぱの 耳・r 赤い 目） */
export const BUNNY: readonly string[] = [
  "..g...g...",
  ".gg..gg...",
  ".gGkkgGkk.",
  ".kwGwwwwwk",
  "kwwwwwwwwk",
  "krwwwwwwwk",
  "kwwwwwwwlk",
  ".kllllllk.",
];
/** 星（c 色・w まん中） */
export const STAR: readonly string[] = ["...c...", "...c...", ".ccwcc.", "ccwwwcc", ".ccwcc.", ".cc.cc.", ".c...c."];
export const HAND: readonly string[] = ["...kk.......", "..kwwk......", "..kwwk......", "..kwwkkk....", "..kwwkwwkk..", "kkkwwwwwwwk.", "kwwkwwwwwwwk", ".kwwwwwwwwwk", "..kwwwwwwwwk", "...kwwwwwwk.", "....kkkkkk.."];
