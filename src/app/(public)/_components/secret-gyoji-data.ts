/*
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）：行事の日（secret-gyoji.tsx）の一覧。
 * 見る人の端末の日づけで、その日（期間）にだけ、メニューの下に札が出る。ふだんは「つぎの 行事」の 1 行だけ。
 * - own：札は別の部品が出す（クリスマス secret-xmas.tsx・お正月と 鏡びらき oshogatsu-panel.tsx）。ここでは日にちだけ
 * - 節分・十五夜・冬至は、年によって日が変わる（節分は 4 でわって 1 あまる年だけ 2/2。十五夜と冬至は、わかっている年だけの表）
 * ドット絵は 1 文字 1 マス。色は sprites.tsx の PAL と同じ文字
 */
import { SPRITES } from "@/components/pixel/sprites";

type Rows = readonly string[];
export type Gyoji = {
  id: string;
  name: string;
  /** その日か（y 年・md は "MM-DD"） */
  on: (y: number, md: string) => boolean;
  /** しろの ことば（まとまりごと） */
  say: readonly string[];
  art: Rows;
  /** 札の色 */
  color: string;
  /** ふってくるもの（色と、かどの丸さ） */
  fall: { c: readonly string[]; r: string };
  /** もらえる夢中コイン */
  gift: number;
  /** もう 1 つのボタン（演出を見る・その所へ行く） */
  act?: { label: string; play?: "hanabi" | "nijimi"; go?: string };
  own?: boolean;
};

const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const days = (...list: string[]) => (_y: number, md: string) => list.includes(md);
/** 節分（2025 年から先は、4 でわって 1 あまる年が 2/2、ほかは 2/3） */
const setsubun = (y: number, md: string) => md === (y % 4 === 1 ? "02-02" : "02-03");
/** 十五夜（中秋の名月） */
const TSUKIMI: Record<number, string> = { 2026: "09-25", 2027: "09-15", 2028: "10-03", 2029: "09-22", 2030: "09-12", 2031: "10-01" };
/** 冬至 */
const TOJI: Record<number, string> = { 2026: "12-22", 2027: "12-22", 2028: "12-21", 2029: "12-21", 2030: "12-22", 2031: "12-22" };

const MOCHI: Rows = ["......G......", ".....kGk.....", "....koook....", "....koook....", "...kkkkkkk...", "..kwwwwwwwk..", "..kwwwwwwlk..", ".kkkkkkkkkkk.", "kwwwwwwwwwwwk", "kwwwwwwwwwwlk", ".kkkkkkkkkkk.", "kttttttttttTk", "kkkkkkkkkkkkk"];
const KAYU: Rows = ["....l...l....", "...l...l.....", "....l...l....", ".............", ".kkkkkkkkkkk.", "kwwgwwwGwwgwk", "kwGwwgwwwGwwk", "krrrrrrrrrrrk", ".krrrrrrrrrk.", ".krrrrrrrrrk.", "..krrrrrrrk..", "...kkkkkkk..."];
const ONI: Rows = [".ky.......yk.", ".kyk.....kyk.", ".kyykkkkkyyk.", "..kkTTTTTkk..", ".kTTTTTTTTTk.", "krrrrrrrrrrrk", "krkkrrrrrkkrk", "krrwkrrrkwrrk", "krrrrrkrrrrrk", "krrkkkkkkkrrk", ".krrwrrrwrrk.", "..kkkkkkkkk.."];
const CHOCO: Rows = ["..kkk...kkk..", ".kTTTk.kTTTk.", "kTTtTTkTTTTTk", "kTtTTTTTTTTTk", "kTTTTTTTTTTTk", "kTTTTTTTTTTTk", ".kTTTTTTTTTk.", "..kTTTTTTTk..", "...kTTTTTk...", "....kTTTk....", ".....kTk.....", "......k......"];
const NEKO: Rows = ["kk.........kk", "kwk.......kwk", "kwhk.....khwk", "kwhhkkkkkhhwk", "kwwwwwwwwwwwk", "kwwkwwwwwkwwk", "kwwkwwwwwkwwk", "khwwwwhwwwwhk", "kwwwwkwkwwwwk", ".kwwwwwwwwwk.", "..kkkkkkkkk.."];
const HISHI: Rows = ["......k......", "....kkhkk....", "..kkhhhhhkk..", "kkhhhhhhhhhkk", "kwkkhhhhhkkwk", "kwwwkkhkkwwwk", "kgkwwwkwwwkgk", "kggkkwwwkkggk", ".kkggkkkggkk.", "...kkgggkk...", ".....kkk....."];
const AME: Rows = ["...k.....k...", "..kwk...kwk..", "...kwkkkwk...", "..kkhhhhhkk..", ".kwwwwwwwwwk.", "kwwwwwwwwwwwk", "kwwlwwwwwlwwk", "kwwwwwhwwwwwk", "kwlwwhhhwwlwk", "kwwwwwhwwwwwk", ".kwwwwwwwwwk.", "..kkkkkkkkk.."];
/** くろ（しろの色ちがい） */
const KURO: Rows = SPRITES.shiro.map((r) => r.replace(/w/g, "d").replace(/l/g, "m"));
const KOI: Rows = ["y............", "kk...........", "kbbbbbbbbbkk.", "kbwkbbsbbsbbk", "kbwwbbbsbbbbk", "kbbbbbbbbbkk.", "k............", "krrrrrrrkk...", "krwkrrhrrrk..", "krwwrrrrrrk..", "krrrrrrrkk...", "k............", "k............"];
const SASA: Rows = ["......GG.....", "..GG.GGg.GG..", "...GGGgGGG...", ".rr..Gg...yy.", ".rr..GG.s.yy.", ".rr.GGg.s.yy.", "..GGG.g.s....", "GG....GGG....", ".pp..gG..GGG.", ".pp..gG.oo...", ".pp..gG.oo...", ".....gG.oo..."];
const HANABI: Rows = ["......r......", "..y...r...b..", "...y..r..b...", "....y.r.b....", ".....y.b.....", "ggggg.w.ppppp", ".....o.s.....", "....o.h.s....", "...o..h..s...", "..o...h...s..", "......h......"];
const TSUKI: Rows = ["....yyyyy......", "..yyyyyyyyy....", ".yyyyyyyyyyy...", ".yyOyyyyyyyy...", "yyyyyyyyyyyyy..", "yyyyyyyyOyyyy..", "yyyyOyyyyyyyy..", ".yyyyyykkkyy...", ".yyyyykwwwky...", "..yyykkkwkkkk..", "....kwwwkwwwk..", "....kwwwkwwwk..", "...kkkkkkkkkkk.", "....kttttttk...", "....kkkkkkkk..."];
const KABOCHA: Rows = ["......GG.....", ".....GG......", "..kkkkkkkkk..", ".kooOoooOook.", "kooOoooooOook", "kookkoookkook", "kookkoookkook", "koooooooooook", "kookoooookook", "koookkkkkoook", ".koooooooook.", "..kkkkkkkkk.."];
const YUZU: Rows = ["...l....l....", "..l....l.....", "...l....l....", "....G........", "...kyyk...G..", "..kyyyyk.kyyk", "kkkkkkkkkkkkk", "ksssssssssssk", "kttttttttttTk", "kTTTTTTTTTTTk", "kttttttttttTk", ".kkkkkkkkkkk."];
const SOBA: Rows = ["....l...l....", "...l...l.....", "....l...l....", ".kkkkkkkkkkk.", "kTtTtTtTtTtTk", "ktTggtTrrTtTk", "kTtTtTtTtTtTk", "krrrrrrrrrrrk", ".kdddddddddk.", ".kdddddddddk.", "..kdddddddk..", "...kkkkkkk..."];

/** 1 年の行事（1 月から） */
export const GYOJI: readonly Gyoji[] = [
  { id: "shogatsu", name: "お正月", on: days("01-01", "01-02", "01-03"), say: ["あけまして おめでとう！", "ことしも、", "すきな 色で いこう。"], art: MOCHI, color: "#e2453c", fall: { c: ["#e2453c", "#ffffff", "#f7d03a"], r: "2px" }, gift: 20, own: true },
  { id: "nanakusa", name: "七草", on: days("01-07"), say: ["せり・なずな・", "ごぎょう・はこべら・", "ほとけのざ・", "すずな・すずしろ。", "ぜんぶ 言えるかな？"], art: KAYU, color: "#2f8f57", fall: { c: ["#5fbe85", "#2f8f57", "#b7e6c6"], r: "60% 0" }, gift: 10 },
  { id: "kagami", name: "鏡びらき", on: days("01-11"), say: [], art: MOCHI, color: "#e2453c", fall: { c: ["#ffffff", "#c9d3e6", "#8a5a22"], r: "50%" }, gift: 0, own: true },
  { id: "setsubun", name: "節分", on: setsubun, say: ["おには そと！", "ふくは うち！"], art: ONI, color: "#e2453c", fall: { c: ["#c99a52", "#e0bd83", "#8a5a22"], r: "50%" }, gift: 10 },
  { id: "choco", name: "バレンタイン", on: days("02-14"), say: ["しろからも、", "チョコを どうぞ。", "いつも 来てくれて、", "ありがとう。"], art: CHOCO, color: "#8a5a22", fall: { c: ["#e2453c", "#ee82b4", "#8a5a22"], r: "50% 50% 4px 50%" }, gift: 10 },
  { id: "neko", name: "ねこの日", on: days("02-22"), say: ["にゃん・にゃん・にゃん。", "きょうは、しろも ねこ。"], art: NEKO, color: "#f39a2b", fall: { c: ["#ee82b4", "#f39a2b", "#c9d3e6"], r: "50% 50% 40% 40%" }, gift: 22 },
  { id: "hina", name: "ひなまつり", on: days("03-03"), say: ["ももの 花が、ひらひら。", "ひしもちの 色、", "言えるかな？"], art: HISHI, color: "#c4568f", fall: { c: ["#ee82b4", "#f8c3dc", "#ffffff"], r: "80% 0" }, gift: 10 },
  { id: "white", name: "ホワイトデー", on: days("03-14"), say: ["白い日、だって！", "しろの日みたいで、", "うれしいな。"], art: AME, color: "#3b5cc4", fall: { c: ["#ffffff", "#c9d3e6", "#f8c3dc"], r: "50%" }, gift: 10 },
  { id: "uso", name: "エイプリルフール", on: days("04-01"), say: ["うそだよ〜。", "しろは、ずっと しろ。"], art: KURO, color: "#3b3f4f", fall: { c: DYES, r: "2px" }, gift: 10 },
  { id: "shiro", name: "しろの日", on: days("04-06"), say: ["4 と 6 で『し・ろ』の日！", "きょうは、しろの", "おたんじょう日に", "きめました。"], art: SPRITES.shiro, color: "#3b5cc4", fall: { c: DYES, r: "50%" }, gift: 46 },
  { id: "kodomo", name: "こどもの日", on: days("05-05"), say: ["こいのぼりが、すいすい。", "きょうは、みんな こども！"], art: KOI, color: "#3b5cc4", fall: { c: ["#3b5cc4", "#e2453c", "#7fd0f5"], r: "50% 10% 50% 10%" }, gift: 15 },
  { id: "gakki", name: "楽器の日", on: days("06-06"), say: ["きょうは『楽器の日』。", "バンダナで、", "ドレミを かなでよう。"], art: SPRITES.guitar, color: "#8e7cf0", fall: { c: DYES, r: "50%" }, gift: 10, act: { label: "バンダナを ひく", go: "hs-band-h" } },
  { id: "tanabata", name: "七夕", on: days("07-07"), say: ["ささの葉、さらさら。", "しろの ねがいは", "『また 会えますように』。"], art: SASA, color: "#5f4ed0", fall: { c: ["#f7d03a", "#fff6c9", "#7fd0f5"], r: "1px" }, gift: 10 },
  { id: "hanabi", name: "花火の日", on: days("08-01"), say: ["きょうは『花火の日』。", "白紙の 夜空に、", "どーん！"], art: HANABI, color: "#25398a", fall: { c: DYES, r: "50%" }, gift: 10, act: { label: "はなびを 見る", play: "hanabi" } },
  { id: "tsukimi", name: "十五夜", on: (y, md) => TSUKIMI[y] === md, say: ["お月さま、まんまる。", "おだんごを、", "ひとつ どうぞ。"], art: TSUKI, color: "#c99b14", fall: { c: ["#f7d03a", "#fff6c9", "#ffffff"], r: "50%" }, gift: 15 },
  { id: "obake", name: "ハロウィン", on: days("10-31"), say: ["トリック・オア・トリート！", "コインを あげるから、", "いたずら しないでね。"], art: KABOCHA, color: "#c76a12", fall: { c: ["#f39a2b", "#8e7cf0", "#3b3f4f"], r: "50%" }, gift: 13 },
  { id: "muchu", name: "夢中万博の日", on: days("11-28"), say: ["2026\u00a0年の きょう、", "エンカレ夢中万博が", "ありました。", "あの日の『夢中』は、", "いまも つづいています。"], art: SPRITES.trophy, color: "#2f8f57", fall: { c: DYES, r: "2px" }, gift: 28, act: { label: "白紙の演出を 見る", play: "nijimi" } },
  { id: "toji", name: "冬至", on: (y, md) => TOJI[y] === md, say: ["1\u00a0年で、いちばん", "夜が ながい日。", "ゆずの おふろで、", "ぽかぽか。"], art: YUZU, color: "#c99b14", fall: { c: ["#f7d03a", "#f39a2b", "#fff6c9"], r: "50%" }, gift: 10 },
  { id: "xmas", name: "クリスマス", on: days("12-24", "12-25"), say: [], art: SPRITES.tree, color: "#2f8f57", fall: { c: DYES, r: "50%" }, gift: 0, own: true },
  { id: "omisoka", name: "大みそか", on: days("12-31"), say: ["ことしも、ありがとう。", "夜の 11\u00a0時からは、", "カウントダウンも", "あるよ。"], art: SOBA, color: "#25398a", fall: { c: ["#c99a52", "#e2453c", "#f7d03a"], r: "2px" }, gift: 10 },
];

/** その日（YYYY-MM-DD）の行事 */
export function gyojiOf(day: string): Gyoji | null {
  const y = Number(day.slice(0, 4));
  const md = day.slice(5);
  return GYOJI.find((g) => g.on(y, md)) ?? null;
}

/** 次の行事と、あと何日（その日より あと。同じ行事が つづくあいだは、とばす） */
export function nextGyoji(day: string): { g: Gyoji; left: number; md: string } | null {
  const now = gyojiOf(day);
  const [y, m, d] = day.split("-").map(Number);
  for (let k = 1; k <= 400; k++) {
    const t = new Date(y, m - 1, d + k);
    const key = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    const g = gyojiOf(key);
    if (g && g !== now) return { g, left: k, md: `${t.getMonth() + 1}/${t.getDate()}` };
  }
  return null;
}
