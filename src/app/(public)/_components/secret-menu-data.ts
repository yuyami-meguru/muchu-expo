/*
 * 遊び場のメニューの 中身（v0.52.0 で secret-menu.tsx から 分けた）。
 * ひみつのホームの メニュー（secret-menu.tsx）と、下の タブの「ゲーム」の ページ（games/page.tsx）の 2 つで 使う。
 * 2026-12-15 ユーザー「新しく真ん中の予定をゲームに変更して見やすさを上げよっか」
 */
import type { SpriteName } from "@/components/pixel/sprites";

// label は折り返してよい所で区切ってある（「ドット絵あわ｜せ」のように切れないように）
export type Cat = "shiro" | "move" | "think" | "make" | "sound" | "else";
/** fresh：新しい遊び（その日の前の日まで、「NEW」の札。true は NEW_UNTIL まで） */
export type Item = { href: string; sprite: SpriteName; label: string[]; color: string; cat: Cat; fresh?: true | string };
/** v0.45.0：新しい遊びの「NEW」を出しておく日（この日からは出さない） */
export const NEW_UNTIL = "2026-12-20";
/** v0.46.0 の 4 つ */
const NEW46 = "2026-12-22";
/** v0.47.0 の 4 つ */
const NEW47 = "2026-12-22";
/** v0.48.0 の 6 つ（クレープやさん・けんだま・紙ひこうき・白紙ごま・せんろ・かるた） */
const NEW48 = "2026-12-24";
/** v0.49.0 の 6 つ（白紙だこ・はねつき・おはじき・おせちの じゅうばこ・タングラム・ねんがじょう） */
const NEW49 = "2026-12-26";
/** v0.50.0 の 6 つ（まねっこ ドレミ・もちつき・だるまおとし・ひとふで・どこかな？・ゆきだるま） */
const NEW50 = "2026-12-27";
/** v0.51.0 の 6 つ（かきぞめ・おりがみ・プレゼントくばり・ころころ・がっしょうだん・ホッケー） */
const NEW51 = "2026-12-31";
/** v0.52.0 の 6 つ（おおそうじ・スケート・コップけんばん・たけとんぼ・はんこ・だんごや） */
const NEW52 = "2027-01-03";
/** v0.53.0 の 6 つ（でんしゃ・もぐら・まんげきょう・かげえ・ねこが ねてるよ・てじな） */
const NEW53 = "2027-01-06";
/** v0.54.0 の 2 つ（じょやの かね・しろと はつもうで） */
const NEW54 = "2027-01-08";
/** v0.45.0：しぼりこみ（遊びが 30 をこえたので。はじめは ぜんぶ） */
export const CATS: { id: Cat | "all"; name: string }[] = [
  { id: "all", name: "ぜんぶ" },
  { id: "shiro", name: "しろ" },
  { id: "move", name: "うごく" },
  { id: "think", name: "考える" },
  { id: "make", name: "つくる" },
  { id: "sound", name: "音" },
  { id: "else", name: "そのほか" },
];
// v0.38.0：ページの並びと同じ順に（夢中カプセル → ドット絵あわせ）。夢中ジャンプ・ひみつの放送局を足した
// v0.40.0：しろのぼうけん・紙ずもう・白紙ふくわらいを、ページの並びの所に足した
// v0.41.0：まちがいさがし・夢中万博クイズ・タイムカプセルを足した
// v0.42.0：だるまさんがころんだ・白紙きりえ・夢中万博すごろくを足した
// v0.43.0：しろのおきがえ・5 びょうチャレンジ・あっちむいてホイを足した
// v0.44.0：しろのおへや・白紙リバーシ・しろの花だんを足した
// v0.45.0：しろのおでかけ・紙だまゴルフ・いろかさね・白紙ロジックを足した
// v0.46.0：しろのつりぼり・紙つみタワー・パラパラ工房・しろのなぞときを足した
// v0.47.0：ドレミ あてっこ・白紙ピンボール・白紙めいろ・しろと しりとりを足した
export const ITEMS: Item[] = [
  { href: "#hs-th-h", sprite: "sparkle", label: ["白紙の", "演出"], color: "#7fd0f5", cat: "else" },
  { href: "#hs-card-h", sprite: "note", label: ["メッセージ", "カード"], color: "#ee82b4", cat: "make" },
  { href: "#hs-kc-h", sprite: "hat", label: ["しろの", "おきがえ"], color: "#ee82b4", cat: "shiro" },
  { href: "#hs-ro-h", sprite: "house", label: ["しろの", "おへや"], color: "#f39a2b", cat: "shiro" },
  { href: "#hs-ok-h", sprite: "houki", label: ["しろの", "おおそうじ"], color: "#5fbe85", cat: "think", fresh: NEW52 },
  { href: "#hs-od-h", sprite: "postcard", label: ["しろの", "おでかけ"], color: "#5fbe85", cat: "shiro", fresh: true },
  { href: "#hs-un-h", sprite: "densha", label: ["しろの", "でんしゃ"], color: "#3b5cc4", cat: "shiro", fresh: NEW53 },
  { href: "#hs-cr-h", sprite: "crepe", label: ["クレープ", "やさん"], color: "#ee82b4", cat: "shiro", fresh: NEW48 },
  { href: "#hs-yd-h", sprite: "yuki", label: ["しろの", "ゆきだるま"], color: "#7fd0f5", cat: "shiro", fresh: NEW50 },
  { href: "#hs-sk-h", sprite: "iceskate", label: ["しろの", "スケート"], color: "#7fd0f5", cat: "shiro", fresh: NEW52 },
  { href: "#hs-pr-h", sprite: "present", label: ["しろの", "プレゼント", "くばり"], color: "#5fbe85", cat: "shiro", fresh: NEW51 },
  { href: "#hs-fs-h", sprite: "fish", label: ["しろの", "つりぼり"], color: "#7fd0f5", cat: "shiro", fresh: NEW46 },
  { href: "#hs-band-h", sprite: "bandana", label: ["バンダナの", "楽器"], color: "#e2453c", cat: "sound" },
  { href: "#hs-st-h", sprite: "book", label: ["しろの", "ぼうけん"], color: "#7fd0f5", cat: "shiro" },
  { href: "#hs-mb-h", sprite: "guitar", label: ["オルゴール"], color: "#3b5cc4", cat: "sound" },
  { href: "#hs-rh-h", sprite: "note", label: ["夢中", "リズム"], color: "#8e7cf0", cat: "sound" },
  { href: "#hs-oa-h", sprite: "bell", label: ["ドレミ", "あてっこ"], color: "#f7d03a", cat: "sound", fresh: NEW47 },
  { href: "#hs-mn-h", sprite: "bells", label: ["まねっこ", "ドレミ"], color: "#8e7cf0", cat: "sound", fresh: NEW50 },
  { href: "#hs-mo-h", sprite: "usu", label: ["しろと", "もちつき"], color: "#f39a2b", cat: "sound", fresh: NEW50 },
  { href: "#hs-jk-h", sprite: "kane", label: ["じょやの", "かね"], color: "#5fbe85", cat: "sound", fresh: NEW54 },
  { href: "#hs-gs-h", sprite: "gassho", label: ["しろの", "がっしょう", "だん"], color: "#7fd0f5", cat: "sound", fresh: NEW51 },
  { href: "#hs-kb-h", sprite: "koppu", label: ["コップ", "けんばん"], color: "#3b5cc4", cat: "sound", fresh: NEW52 },
  { href: "#hs-jp-h", sprite: "sneaker", label: ["夢中", "ジャンプ"], color: "#5fbe85", cat: "move" },
  { href: "#hs-mg-h", sprite: "watch", label: ["5\u00a0びょう", "チャレンジ"], color: "#f39a2b", cat: "move" },
  { href: "#hs-sm-h", sprite: "sumo", label: ["紙ずもう"], color: "#e2453c", cat: "move" },
  { href: "#hs-hy-h", sprite: "hockey", label: ["しろと", "ホッケー"], color: "#3b5cc4", cat: "move", fresh: NEW51 },
  { href: "#hs-oh-h", sprite: "ohajiki", label: ["しろと", "おはじき"], color: "#7fd0f5", cat: "move", fresh: NEW49 },
  { href: "#hs-dr-h", sprite: "daruma", label: ["だるま", "さんが", "ころんだ"], color: "#e2453c", cat: "move" },
  { href: "#hs-do-h", sprite: "otoshi", label: ["白紙", "だるまおとし"], color: "#e2453c", cat: "move", fresh: NEW50 },
  { href: "#hs-ah-h", sprite: "hand", label: ["あっち", "むいて", "ホイ"], color: "#3b5cc4", cat: "move" },
  { href: "#hs-kd-h", sprite: "kendama", label: ["紙", "けんだま"], color: "#e2453c", cat: "move", fresh: NEW48 },
  { href: "#hs-mr-h", sprite: "mogura", label: ["もぐもぐ", "もぐら"], color: "#f39a2b", cat: "move", fresh: NEW53 },
  { href: "#hs-hn-h", sprite: "hane", label: ["しろと", "はねつき"], color: "#f39a2b", cat: "move", fresh: NEW49 },
  { href: "#hs-pg-h", sprite: "golf", label: ["紙だま", "ゴルフ"], color: "#5fbe85", cat: "move", fresh: true },
  { href: "#hs-tw-h", sprite: "tower", label: ["紙つみ", "タワー"], color: "#f7d03a", cat: "move", fresh: NEW46 },
  { href: "#hs-pb-h", sprite: "pinball", label: ["白紙", "ピンボール"], color: "#e2453c", cat: "move", fresh: NEW47 },
  { href: "#hs-hk-h", sprite: "plane", label: ["とべ！", "紙ひこうき"], color: "#7fd0f5", cat: "move", fresh: NEW48 },
  { href: "#hs-tb-h", sprite: "taketombo", label: ["白紙", "たけとんぼ"], color: "#f39a2b", cat: "move", fresh: NEW52 },
  { href: "#hs-tk-h", sprite: "tako", label: ["白紙だこ"], color: "#e2453c", cat: "move", fresh: NEW49 },
  { href: "#hs-paint-h", sprite: "paint", label: ["キャンバス"], color: "#f39a2b", cat: "make" },
  { href: "#hs-fr-h", sprite: "camera", label: ["フォト", "フレーム"], color: "#ee82b4", cat: "make" },
  { href: "#hs-ng-h", sprite: "nenga", label: ["しろの", "ねんがじょう"], color: "#ee82b4", cat: "make", fresh: NEW49 },
  { href: "#hs-kg-h", sprite: "fude", label: ["白紙", "かきぞめ"], color: "#e2453c", cat: "make", fresh: NEW51 },
  { href: "#hs-hc-h", sprite: "hanko", label: ["白紙", "はんこ"], color: "#e2453c", cat: "make", fresh: NEW52 },
  { href: "#hs-fk-h", sprite: "fuku", label: ["ふくわらい"], color: "#f39a2b", cat: "make" },
  { href: "#hs-kr-h", sprite: "kirie", label: ["白紙", "きりえ"], color: "#7fd0f5", cat: "make" },
  { href: "#hs-og-h", sprite: "origami", label: ["白紙", "おりがみ"], color: "#ee82b4", cat: "make", fresh: NEW51 },
  { href: "#hs-pp-h", sprite: "flip", label: ["パラパラ", "工房"], color: "#e2453c", cat: "make", fresh: NEW46 },
  { href: "#hs-gm-h", sprite: "koma", label: ["白紙ごま"], color: "#8e7cf0", cat: "make", fresh: NEW48 },
  { href: "#hs-my-h", sprite: "mangekyo", label: ["白紙", "まんげきょう"], color: "#8e7cf0", cat: "make", fresh: NEW53 },
  { href: "#hs-hm-h", sprite: "torii", label: ["しろと", "はつもうで"], color: "#e2453c", cat: "shiro", fresh: NEW54 },
  { href: "#hs-mk-h", sprite: "crown", label: ["みくじ"], color: "#f7d03a", cat: "else" },
  { href: "#hs-cp-h", sprite: "cube", label: ["夢中", "カプセル"], color: "#7fd0f5", cat: "else" },
  { href: "#hs-mt-h", sprite: "controller", label: ["ドット絵", "あわせ"], color: "#5fbe85", cat: "think" },
  { href: "#hs-ks-h", sprite: "kasane", label: ["いろ", "かさね"], color: "#ee82b4", cat: "think", fresh: true },
  { href: "#hs-dg-h", sprite: "dango", label: ["しろの", "だんごや"], color: "#ee82b4", cat: "think", fresh: NEW52 },
  { href: "#hs-mc-h", sprite: "loupe", label: ["まちがい", "さがし"], color: "#3b5cc4", cat: "think" },
  { href: "#hs-dk-h", sprite: "dokoka", label: ["どこかな？"], color: "#5fbe85", cat: "think", fresh: NEW50 },
  { href: "#hs-lg-h", sprite: "logic", label: ["白紙", "ロジック"], color: "#f39a2b", cat: "think", fresh: true },
  { href: "#hs-tn-h", sprite: "tangram", label: ["白紙", "タングラム"], color: "#5fbe85", cat: "think", fresh: NEW49 },
  { href: "#hs-ke-h", sprite: "kagee", label: ["しろの", "かげえ"], color: "#f7d03a", cat: "think", fresh: NEW53 },
  { href: "#hs-mz-h", sprite: "maze", label: ["白紙", "めいろ"], color: "#5fbe85", cat: "think", fresh: NEW47 },
  { href: "#hs-nk-h", sprite: "neko", label: ["ねこが", "ねてるよ"], color: "#7fd0f5", cat: "think", fresh: NEW53 },
  { href: "#hs-hf-h", sprite: "hitofude", label: ["白紙", "ひとふで"], color: "#3b5cc4", cat: "think", fresh: NEW50 },
  { href: "#hs-sn-h", sprite: "train", label: ["白紙", "せんろ"], color: "#3b5cc4", cat: "think", fresh: NEW48 },
  { href: "#hs-ko-h", sprite: "korokoro", label: ["白紙", "ころころ"], color: "#f7d03a", cat: "think", fresh: NEW51 },
  { href: "#hs-os-h", sprite: "jubako", label: ["おせちの", "じゅうばこ"], color: "#f7d03a", cat: "think", fresh: NEW49 },
  { href: "#hs-qz-h", sprite: "quiz", label: ["夢中万博", "クイズ"], color: "#f7d03a", cat: "think" },
  { href: "#hs-sg-h", sprite: "dice", label: ["夢中万博", "すごろく"], color: "#5fbe85", cat: "think" },
  { href: "#hs-rv-h", sprite: "discs", label: ["白紙", "リバーシ"], color: "#5fbe85", cat: "think" },
  { href: "#hs-nz-h", sprite: "nazo", label: ["しろの", "なぞとき"], color: "#8e7cf0", cat: "think", fresh: NEW46 },
  { href: "#hs-tj-h", sprite: "tejina", label: ["しろの", "てじな"], color: "#ee82b4", cat: "think", fresh: NEW53 },
  { href: "#hs-sr-h", sprite: "shiri", label: ["しろと", "しりとり"], color: "#ee82b4", cat: "think", fresh: NEW47 },
  { href: "#hs-kt-h", sprite: "karuta", label: ["しろと", "かるた"], color: "#f39a2b", cat: "think", fresh: NEW48 },
  { href: "#hs-bc-h", sprite: "mic", label: ["ひみつの", "放送局"], color: "#e2453c", cat: "sound" },
  { href: "#hs-tc-h", sprite: "hourglass", label: ["タイム", "カプセル"], color: "#8e7cf0", cat: "else" },
  { href: "#hs-gd-h", sprite: "sprout", label: ["しろの", "花だん"], color: "#ee82b4", cat: "shiro" },
  { href: "#hs-nb-h", sprite: "trophy", label: ["ひみつの", "ノート"], color: "#8e7cf0", cat: "else" },
];
/** 12 月のあいだだけ、いちばん前に出す（v0.38.0） */
export const ADVENT_ITEM: Item = { href: "#hs-ad-h", sprite: "tree", label: ["12\u00a0月の", "まど"], color: "#5fbe85", cat: "else" };

/** その日に「NEW」の 札を 出すか（day は その人の 日づけ YYYY-MM-DD。分からないあいだ（""）は 出さない） */
export function isFresh(x: Item, day: string): boolean {
  return !!x.fresh && day !== "" && day < (x.fresh === true ? NEW_UNTIL : x.fresh);
}
