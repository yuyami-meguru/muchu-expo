/*
 * しろと かるた（secret-karuta.tsx）の よみふだ・ふだの くばり方・しろの はやさ。v0.48.0（2026-12-07 ユーザー「思いっきりすぐできるよ」＝18 周目）
 * - とりふだの 絵は、しろと しりとりの 絵（secret-shiritori-data.ts の WORDS。16 × 16 マス）。ここには よむ ことばだけ
 * - よみふだは 44 まい（この ページの ための オリジナル）。ことばの はじめの 字から はじまる、5・7・5 くらいの やさしい ことば。
 *   はじめの 字は ぜんぶ ちがう（いろはかるたと 同じ。はじめの 字だけで、どの ふだか わかる）。
 *   ほかの ふだの ことば（いぬ・ねこ…）は 中に 入れない（絵で さがす 子が まよわないように。.work/agent-karuta/check.mjs で 確かめる）
 * - 1 回に 12 まい（deal）。てんてん・まるを とった 字が 同じ ふだ（は と ぱ・へ と ぺ）は いっしょに 出さない。よむ 順は ばらばら
 * - 見まちがえやすい 字（は・ほ／ぬ・め／る・ろ など）：やさしい では いっしょに 出さない・つよい では 2 くみ 入れる
 * - しろの 手が ふだに とどく 時間（shiroAt）：.work/agent-karuta/sim.mjs で 人の はやさを まねて きめた
 * - このファイルは React を つかわない（node で 読んで 確かめられるように）
 */
import { baseOf, rowOf, vowelOf, WORDS, type Word } from "./secret-shiritori-data";

export { rowOf, vowelOf };
export type Rand = () => number;
/** k：ことば・h：はじめの 字（ふだの 大きい 字）・b：てんてん・まるを とった 字・y：よみふだ・w：絵 */
export type Card = { readonly k: string; readonly h: string; readonly b: string; readonly y: string; readonly w: Word };

// prettier-ignore
const LINES: readonly (readonly [string, string])[] = [
  ["あひる", "あひるさん おしり ふりふり おさんぽだ"],
  ["いぬ", "いぬの ほね うめた ばしょを わすれたよ"],
  ["うさぎ", "うさぎさん ながい おみみで きいてるよ"],
  ["えび", "えびさんは うしろに ぴょーんと とぶんだよ"],
  ["おもち", "おもちさん ぷくっと ふくれて あちちちち"],
  ["かえる", "かえるさん けろけろ うたう あまやどり"],
  ["きりん", "きりんさん くびを のばして なに みてる？"],
  ["くじら", "くじらさん しおを ふいたら にじが でた"],
  ["けーき", "けーきには いちごが のってる いただきます"],
  ["こま", "こままわし くるくる くるりん おしょうがつ"],
  ["さかな", "さかなさん すいすい およいで どこいくの"],
  ["しろくま", "しろくまも ぼくと おそろい まっしろけ"],
  ["すいか", "すいかわり みぎ ひだり まえ どっちかな"],
  ["たぬき", "たぬきさん ぽんぽこ おなか たいこだよ"],
  ["ちょうちょ", "ちょうちょさん ひらひら おどる はるの のに"],
  ["つみき", "つみきを つむ そーっと そーっと できたかな"],
  ["てがみ", "てがみ きた あけまして おめでとう"],
  ["とけい", "とけいの はり ちくたく すすむ いま なんじ"],
  ["なす", "なすさんは つやつや むらさき おしゃれさん"],
  ["にわとり", "にわとりが こけこっこー あさですよ"],
  ["ぬいぐるみ", "ぬいぐるみ ぎゅっと だっこで ゆめの なか"],
  ["ねこ", "ねこさんが こたつの なかで ごろごろり"],
  ["のーと", "のーとの すみ ぱらぱら まんが うごいたよ"],
  ["はさみ", "はさみさん ちょきちょき きって きりえかな"],
  ["ひよこ", "ひよこたち ぴよぴよ ならんで ついてくる"],
  ["ふくろう", "ふくろうが ほーほー ないて よるの ばん"],
  ["へりこぷたー", "へりこぷたー ばたばた とんで そらの さんぽ"],
  ["ほし", "ほしさまに おねがい したよ ないしょだよ"],
  ["まふらー", "まふらーを ぐるぐる まいて ぽっかぽか"],
  ["みかん", "みかん たべ ゆびさき きいろ あれれれれ"],
  ["むぎわらぼうし", "むぎわらぼうし かぜに ふわりと まてまてー"],
  ["めがね", "めがね どこ？ よーく みたら あたまの うえ"],
  ["もも", "ももの かわ つるんと むけて あまいかな"],
  ["やきいも", "やきいもを はふはふ たべて ほっかほか"],
  ["ゆきだるま", "ゆきだるま おひさま でたら あせ たらり"],
  ["よーよー", "よーよーが しゅるしゅる もどって ただいまー"],
  ["らいおん", "らいおんが がおーと ないたら あくびだった"],
  ["りんご", "りんごさん まっかな ほっぺで こんにちは"],
  ["るーぺ", "るーぺで みる ちいさな ありが おおきいな"],
  ["ろぼっと", "ろぼっとが ぴこぴこ おどる おもしろい"],
  ["わに", "わにさんの おおきな くちで はみがきだ"],
  ["ぞう", "ぞうさんの ながい おはなで しゃわーだよ"],
  ["ぱんだ", "ぱんださん ささを もぐもぐ ごろりんこ"],
  ["ぺんぎん", "ぺんぎんが よちよち あるく こおりの うえ"],
];

/** よみふだ 44 まい（絵の ない ことばは 入れない） */
export const CARDS: readonly Card[] = LINES.flatMap(([k, y]) => {
  const w = WORDS.find((x) => x.k === k);
  const h = [...k][0] ?? "";
  return w ? [{ k, h, b: baseOf(h), y, w }] : [];
});

/** 見まちがえやすい 字（てんてん・まるを とった 字の くみ） */
const LOOK = ["はほ", "はけ", "ほま", "まも", "ぬめ", "ねわ", "るろ", "さち", "さき", "いり", "こに", "うつ", "あお", "くへ", "しつ", "たな", "ちら", "すむ", "おす", "のめ", "けに", "よま", "らう", "きま", "ゆね"];
const looks = (a: string, b: string) => LOOK.some((p) => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));

export function shuffle<T>(a: T[], rand: Rand): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rand() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ───── むずかしさ ───── */

export type LevelId = "easy" | "normal" | "hard";
export const LEVEL_IDS: readonly LevelId[] = ["easy", "normal", "hard"];
/**
 * char：1 字を 出す 時間（ミリ秒）・travel：しろの 手が うごく 時間・hint：ことばが 出たら ふだが ひかる・
 * tint：よみふだの 大きい 字も ふだと 同じ 色（色でも さがせる）・coin：かったときの コイン
 */
export const LEVELS: Readonly<Record<LevelId, { name: string; note: readonly [string, string]; char: number; travel: number; hint: boolean; tint: boolean; coin: number }>> = {
  easy: { name: "やさしい", note: ["ゆっくり", "ヒントつき"], char: 140, travel: 900, hint: true, tint: true, coin: 0 },
  normal: { name: "ふつう", note: ["しろも", "がんばる"], char: 110, travel: 520, hint: false, tint: false, coin: 1 },
  hard: { name: "つよい", note: ["しろ、", "ほんき！"], char: 95, travel: 300, hint: false, tint: false, coin: 2 },
};

/**
 * しろの 手が ふだに とどく 時間（はじめの 字が 出てから。ミリ秒）。left：台に のこっている ふだ・lineMs：よみふだを ぜんぶ 出す 時間。
 * やさしい＝ことばを ぜんぶ よんでから さがす ／ ふつう＝はじめの 字で さがすが ゆっくり ／ つよい＝はじめの 字で すぐ さがす。
 * どれも のこりが 少ないほど はやい（さがす ふだが へる）。sim.mjs の けっか（1 回の かち）：
 * やさしい＝ゆっくり よむ 6 さい 99% ／ ふつう＝字が よめる 8 さい 62%・おとな 100% ／ つよい＝よく 見ている おとな 69%（12 まい中 7 まい）・ふつうの おとな 2%
 */
export function shiroAt(lv: LevelId, left: number, lineMs: number, rand: Rand): number {
  if (lv === "easy") return lineMs + 1700 + 60 * left + rand() * 1400;
  if (lv === "normal") return 1250 + 60 * left + rand() * 800;
  return 590 + 40 * left + rand() * 400;
}

/** よみふだの 字を 出す 時：[ミリ秒, いくつ 見せるか]。1 字目は 0。空白の あとは すこし まつ（空白は つぎの 字と いっしょに 出る） */
export function steps(line: string, ms: number): [number, number][] {
  const s = [...line];
  const out: [number, number][] = [[0, 1]];
  let t = 0;
  for (let i = 1; i < s.length; i++) {
    if (s[i] === " ") continue;
    t += s[i - 1] === " " ? ms * 1.8 : ms;
    out.push([Math.round(t), i + 1]);
  }
  return out;
}

/**
 * 1 回の ふだ（n まい）。てんてん・まるを とった 字は みんな ちがう。
 * やさしい：見まちがえやすい 字を いっしょに 出さない ／ つよい：見まちがえやすい くみを 2 つ 入れる
 */
export function deal(lv: LevelId, rand: Rand, n = 12): Card[] {
  const groups = new Map<string, Card[]>();
  for (const c of CARDS) groups.set(c.b, [...(groups.get(c.b) ?? []), c]);
  const bases = shuffle([...groups.keys()], rand);
  const out: string[] = [];
  if (lv === "hard")
    for (const p of shuffle(LOOK.filter((x) => groups.has(x[0]) && groups.has(x[1])), rand)) {
      if (out.length >= 4) break;
      if (!out.includes(p[0]) && !out.includes(p[1])) out.push(p[0], p[1]);
    }
  for (const b of bases) {
    if (out.length >= n) break;
    if (out.includes(b) || (lv === "easy" && out.some((x) => looks(x, b)))) continue;
    out.push(b);
  }
  for (const b of bases) if (out.length < n && !out.includes(b)) out.push(b);
  return shuffle(
    out.map((b) => {
      const g = groups.get(b) ?? [];
      return g[Math.min(g.length - 1, Math.floor(rand() * g.length))];
    }),
    rand,
  );
}

/** しろの 紙の 手（上から のびて、ふだを おさえる。sprites.tsx の 色の 字） */
// prettier-ignore
export const HAND: readonly string[] = [
  "......kkkkk.....",
  "......kwwwk.....",
  "......kwwwk.....",
  ".....kklllkk....",
  "....kwwwwwwwk...",
  "...kwwwwwwwwwk..",
  "...kwwwwwwwwwwk.",
  ".kkkwwwwwwwwwwwk",
  "kwwkwwwwwwwwwwwk",
  "kwwkwwwwwwwwwwwk",
  ".kwwwwwwwwwwwwwk",
  "..kkwwwwwwwwwwwk",
  "...kwwkwwkwwkwwk",
  "...kwwkwwkwwkwwk",
  "...kwwkwwkwwkwwk",
  "....kk.kk.kk.kk.",
];
