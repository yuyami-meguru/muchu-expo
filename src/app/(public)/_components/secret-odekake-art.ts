/*
 * しろのおでかけ（secret-odekake.tsx）の、おべんとう・もちもの・絵はがき 28 まいの一覧と、ドット絵。v0.45.0（2026-12-03 ユーザー「15 周目も足す」）。
 * - 場所は ぜんぶ つくりもの（本当の地名・お店・人は 出さない）。「あの日の 夢中万博」は、白いテントと 色のついたバンダナだけ
 * - 絵はがきは よこ 120 × たて 80 ドット。drawCard が描く。決まった乱数（絵はがきごと）なので、同じ絵はがき・もちもの・服なら、いつも同じ絵
 * - しろは、いま着ている服（secret-shiro.tsx の figureOf）。もちものは てもちの代わりに持つ（図書館・温泉などの静かな所では、横に おく）
 * - 絵の文（b.p の文字）：「,」で区切り、奥から手前へ。"色 x y 幅 高さ"は四角（幅・高さがなければ 1）。ほかは、絵筆（brush）の同じ名前の道具（"disc q 104 13 10" など）
 */
import { SPRITES } from "@/components/pixel/sprites";
import { rng } from "./opening/util";
import { figureOf, type Look } from "./secret-shiro";

type Rows = readonly string[];
type Ctx = CanvasRenderingContext2D;

/** ドット絵の色（はじめの 2 行は sprites.tsx の PAL と同じ文字） */
const COLORS: Readonly<Record<string, string>> = {
  k: "#1f2547", w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", g: "#5fbe85", G: "#2f8f57", o: "#f39a2b", O: "#c76a12", r: "#e2453c", y: "#f7d03a",
  b: "#3b5cc4", B: "#25398a", t: "#c99a52", T: "#8a5a22", p: "#8e7cf0", s: "#7fd0f5", h: "#ee82b4", R: "#a82a24", Y: "#c99b14", P: "#5f4ed0", S: "#45a5d6", H: "#c4568f",
  D: "#5f3c14", e: "#f6e2b8", a: "#e2b878", A: "#b5e2fb", u: "#d8f0fc", j: "#fbfaf6", n: "#e6e1d3", i: "#fbdcea", f: "#b7e6c6", F: "#1d6b41", E: "#8fd6a4",
  q: "#fff3b0", Q: "#ffc98a", N: "#161d45", M: "#2b3a7e", L: "#4a5cae", v: "#c9bdf8", V: "#3c2f78", x: "#e9eef8", X: "#a9bbdd", z: "#6d7fb0", c: "#7fdcc9", C: "#3fb3a6",
};
/** 白いバンダナの 8 色（赤・オレンジ・黄色・緑・水色・青・紫・ピンク） */
const DYE = "roygsbph";

/* ───── おべんとう・もちもの・絵はがき ───── */

export type LunchId = "onigiri" | "sand" | "bento";
export type ItemId = "none" | "kasa" | "camera" | "ami" | "rappa";
const MIN = 60_000;
/** name・far の「|」は、折り返してよい所。zone は行き先（ちかく 0・すこし とおく 1・ずっと とおく 2）・coin は おみやげのコイン */
export const LUNCHES: readonly { id: LunchId; zone: 0 | 1 | 2; name: string; far: string; time: string; ms: number; price: number; coin: number; icon: Rows }[] = [
  { id: "onigiri", zone: 0, name: "おにぎり", far: "ちかく", time: "10\u00a0分", ms: 10 * MIN, price: 0, coin: 2, icon: ["......kkkk......", ".....kwwwwk.....", "....kwwwwwwk....", "....kwwwwwwk....", "...kwwwwwwwwk...", "...kwwddddwwk...", "..kwwwddddwwwk..", "..kwwwddddwwlk..", ".kwwwwddddwwwlk.", ".kwwwwddddwwllk.", ".kwwwwddddwlllk.", "..kkkkkkkkkkkk.."] },
  { id: "sand", zone: 1, name: "サンド|イッチ", far: "すこし| とおく", time: "1\u00a0時間半", ms: 90 * MIN, price: 2, coin: 5, icon: ["..............kk", "............kkak", "..........kkeeak", "........kkeeeeak", "......kkeeeeeeak", "....kkeeeeeeeeak", "..kkeeeeeeeeeeak", "kkkkkkkkkkkkkkkk", "kgggGgggGgggGgGk", "khhHhhhhHhhhhhhk", "kyyyyyyyyyyyyyyk", "kaeeeeeeeeeeeeak", ".kkkkkkkkkkkkkk."] },
  { id: "bento", zone: 2, name: "とくべつ| べんとう", far: "ずっと| とおく", time: "5\u00a0時間", ms: 300 * MIN, price: 5, coin: 10, icon: ["kkkkkkkkkkkkkkkk", "kRRRRRRRRRRRRRRk", "kRwwwwwwRhkhRgRk", "kRwwwwwwRhhhRgRk", "kRwwrrwwRhkhRyRk", "kRwwrrwwRRRRRyRk", "kRwwwwwwRoooRyRk", "kRwwwwwwRoQoRgRk", "kRRRRRRRRRRRRRRk", "kRyRRyRRyRRyRRRk", "kRRRRRRRRRRRRRRk", ".kkkkkkkkkkkkkk."] },
];
export const ITEMS: readonly { id: ItemId; name: string; note: string; icon: Rows }[] = [
  { id: "none", name: "なし", note: "みがるに、てぶらで", icon: ["...mm..mm...", "..m......m..", ".m........m.", "m..........m", "m..........m", "............", "............", "m..........m", "m..........m", ".m........m.", "..m......m..", "...mm..mm..."] },
  { id: "kasa", name: "かさ", note: "雨の日も おひさまの日も", icon: [".......k........", "....kkkkkkk.....", "..kkrooyggskk...", ".krrooyyggssbk..", ".krrooyyggssbbk.", "krrrooyyggssbbpk", "krrrooyyggssbbpk", "kkkrkkkykkkskkkk", ".......T........", ".......T........", ".......T........", ".......T...T....", "........TTT....."] },
  { id: "camera", name: "カメラ", note: "いい けしきを 見つけるよ", icon: SPRITES.camera },
  { id: "ami", name: "あみ", note: "虫も 星も つかまえる？", icon: [".......kkkk.....", "......kwlwlk....", ".....kwlwlwlk...", ".....klwlwlwk...", ".....kwlwlwlk...", "......klwlwk....", ".....kkkkkk.....", "....kTk.........", "...kTk..........", "..kTk...........", ".kTk............", "kTk.............", "kk.............."] },
  { id: "rappa", name: "ラッパ", note: "にぎやかな 所が すき", icon: ["............kk..", "...........kyk..", "..........kyyk..", "k..kkkkkkkyyyk..", "kkkwyyyyyyyyyk..", "kYYYYYYYYYyyYk..", "kkkyykkykkyyyk..", "k.kyk.kyk.kyYk..", "..kyyyyyk..kYk..", "...kkkkk....kk.."] },
];

/** zone 3 は、めずらしい 絵はがき（ずっと とおくで、たまに）。hint は見つける前のひとこと・pic は絵の説明（読み上げ）・like は出やすくなる もちもの */
export type Card = { id: string; zone: 0 | 1 | 2 | 3; name: string; hint: string; say: string; pic: string; like: string };
const group = (zone: Card["zone"], list: readonly (readonly [id: string, name: string, hint: string, say: string, pic: string, like: string])[]) =>
  list.map(([id, name, hint, say, pic, like]): Card => ({ id, zone, name, hint, say, pic, like }));
export const CARDS: readonly Card[] = [
  ...group(0, [
    ["harappa", "はらっぱ", "くさ", "ねころんだら、|雲が おにぎりに 見えた。", "草はらに ねころぶ しろ。空には おにぎりの形の雲", "ami"],
    ["koen", "こうえん", "すべる", "すべり台、|7\u00a0回も すべっちゃった。", "すべり台の上の しろ。となりに ぶらんこ", "ami rappa"],
    ["toshokan", "としょかん", "本", "しずかに、しずかに。|ぼうけんの本を 読んだよ。", "本だなに かこまれた 図書館で、本を読む しろ", "none"],
    ["ekimae", "えき前", "でんしゃ", "ガタンゴトン。|でんしゃに 手を ふったよ。", "時計のある駅と 走る電車。駅前で 手をふる しろ", "camera"],
    ["panya", "パンやさん", "やきたて", "やきたての においで、|おなかが グー。", "しましまの ひさしの パン屋さんの前の しろ", "none"],
    ["dote", "川の どて", "ゆうやけ", "空が オレンジの|絵の具みたいだったよ。", "夕やけの川と 鉄橋の電車。土手に立つ しろ", "rappa"],
    ["ame", "雨の 町かど", "かたつむり", "かたつむりと いっしょに、|雨やどり。", "雨の町かど。あじさいと かたつむりと しろ", "kasa"],
    ["roji", "ねこの ろじ", "ニャー", "ねこが 5\u00a0ひき！|おひるねに まぜて もらったよ。", "へいの上や道で くつろぐ 5\u00a0ひきの ねこと しろ", "camera"],
  ]),
  ...group(1, [
    ["umibe", "海べの 町", "なみ", "なみの 音が、|ざざーん、ざざーん。", "青い海と、丘にならぶ 白い家。すなはまの しろ", "kasa"],
    ["yuenchi", "ゆうえんち", "くるくる", "かんらんしゃの てっぺんから、|町が 見えたよ。", "8\u00a0色の かんらん車と しましまのテント。手をふる しろ", "rappa"],
    ["suizoku", "水ぞくかん", "さかな", "大きな さかなと 目が あって、|どきっと したよ。", "大きな水そうの 魚や くらげを 見る しろ", "camera"],
    ["doubutsu", "どうぶつえん", "のっぽ", "キリンさんの くび、|画用紙 10\u00a0まいぶん。", "キリンと ゾウと、さくの前の しろ", "camera"],
    ["camp", "森の キャンプ", "パチパチ", "たき火は、ちょっと はなれて。|紙だからね。", "夜の森の テントと たき火。はなれて マシュマロを やく しろ", "ami"],
    ["himawari", "ひまわりばたけ", "おひさま", "ひまわりの ほうが、|せが たかかった！", "入道雲と いちめんの ひまわり。まん中の道に しろ", "kasa ami"],
    ["tsuribashi", "もみじの つりばし", "ゆらゆら", "まん中で ゆれて、|ひざが カクカク。", "もみじの山の つり橋を わたる しろ", "none"],
    ["yomatsuri", "夏の 夜まつり", "ちょうちん", "わたあめは、|雲の あじが したよ。", "ちょうちんと 屋台と 花火。夜まつりの しろ", "rappa"],
  ]),
  ...group(2, [
    ["yukimura", "雪の 村", "まっしろ", "雪だるまと、どっちが 白いか|くらべっこ。", "雪の村の夜。雪だるまと ならぶ しろ", "rappa"],
    ["todai", "みさきの とうだい", "ひかり", "まわる 光に、おーい！って|手を ふったよ。", "夕ぐれの海と 光る灯台。みさきに立つ しろ", "camera"],
    ["fusha", "風車の 花ばたけ", "かぜ", "バンダナと おなじ、|8\u00a0色の 花が さいてた！", "風車と 8\u00a0色の 花の畑。道に立つ しろ", "ami"],
    ["onsen", "山の 温泉", "ゆげ", "紙だから、足だけ。|ぽかぽか〜。", "山の温泉に 足だけ入る しろと、カピバラ", "none"],
    ["hoshi", "星の 見える丘", "きらきら", "ながれ星に おねがいしたよ。|なにかは ひみつ。", "天の川と 流れ星。望遠鏡の横の しろ", "ami"],
    ["shima", "南の 島", "ヤシの木", "ハンモック、ゆらゆら。|うとうと しちゃった。", "ヤシの木の ハンモックで ねる しろ。青い海", "kasa"],
    ["sabaku", "さばくの オアシス", "すな", "らくださんの せなかは、|山が 2\u00a0つ。", "砂の山と オアシス。らくだと しろ", "kasa"],
    ["koori", "こおりの 国", "ひんやり", "ペンギンと ならんで、|空の カーテンを 見たよ。", "オーロラの下で、ペンギンと ならぶ しろ", "camera rappa"],
  ]),
  ...group(3, [
    ["niji", "にじの ねもと", "あめあがり", "見つけた！ にじの ねもとは、|8\u00a0色の 絵の具の いずみ。", "8\u00a0色の絵の具の いずみから のびる虹と しろ", "kasa"],
    ["bampaku", "あの日の 夢中万博", "おもいで", "みんなの 色が、|いまも ここで ゆれてるよ。", "白いテントと 色のついた バンダナ。手をふる しろ", "camera"],
    ["tsuki", "月", "ぴょーん", "ぴょーんと とんだら、|なかなか おりられないよ。", "月の上で とぶ しろと うさぎ。空に 地球", "ami"],
    ["kumo", "雲の 上", "ふわふわ", "まっしろで、|しろが どこか わからないね。", "雲の海に立つ しろと、くじらの形の雲", "rappa"],
  ]),
];
const BY_ID: ReadonlyMap<string, Card> = new Map(CARDS.map((c) => [c.id, c]));
export const cardOf = (id: string | undefined) => (id === undefined ? undefined : BY_ID.get(id));
export const ZONES = ["ちかく", "すこし とおく", "ずっと とおく", "めずらしい"] as const;

/* ───── 小さな絵（c は、えらんだ色） ───── */

const ART: Readonly<Record<string, Rows>> = {
  cloud0: ["....wwwww.........", "..wwwwwwwww.www...", ".wwwwwwwwwwwwwwww.", "wwwwwwwwwwwwwwwwww", ".uuuuuuuuuuuuuuuu."],
  cloud1: ["...wwww....", ".wwwwwww.ww", "wwwwwwwwwww", ".uuuuuuuuu."],
  cloud2: ["........wwwww..........", ".....wwwwwwwwww........", "...wwwwwwwwwwwwwww.www..", "..wwwwwwwwwwwwwwwwwwwww.", ".wwwwwwwwwwwwwwwwwwwwwww", "wwwwwwwwuuuwwwwwwwuuwwww", ".uuuuuuuuuuuuuuuuuuuuuu."],
  rice: ["...........wwwwww...........", "..........wwwwwwww..........", ".........wwwwwwwwww.........", "........wwwwwwwwwwww........", ".......wwwwwwwwwwwwww.......", "......wwwwwwwwwwwwwwww......", ".....wwwwwwwwwwwwwwwwww.....", ".....wwwwwwwwwwwwwwwwww.....", "....wwwwwwzzzzzzzzwwwwww....", "...wwwwwwwzzzzzzzzwwwwwww...", "..wwwwwwwwzzzzzzzzwwwwwwww..", ".wwwwwwwwwzzzzzzzzwwwwwwwww.", "wwwwwwwwwwzzzzzzzzwwwwwwwwww", "wwwwwwwwwwzzzzzzzzwwwwwwwwww", ".uwwwwwwwwzzzzzzzzwwwwwwwwu.", "..uuuuuuuwzzzzzzzzwuuuuuuu..", ".....uuuuuuuuuuuuuuuuuu....."],
  cho: ["cc.cc", "cckcc", ".ckc.", "c.k.c"],
  gull: ["ww...ww", "..wcw..", "...k..."],
  cat: [".k.k....", "kckck...", "kccck...", "kckkk..k", "kccck.kc", ".kccckkc", ".kccccck", ".kccccck", ".kkkkkk."],
  loaf: [".k.k.......", "kckckkkkk..", "kcccccccck.", "kkckkccccck", "kccccccccck", ".kkkkkkkkk."],
  fish: ["..cccc..c", ".ccccccc.", "ckcccccc.", ".ccccccc.", "..cccc..c"],
  jelly: ["..vvv..", ".vwvvv.", "vwvvvvv", "vvvvvvv", "v.v.v.v", "v.v.v.v", ".v...v.", "v..v..v"],
  penguin: ["..kkkkk..", ".kkkkkkk.", ".kwwkwwk.", ".kwkwkwk.", ".kwwowwk.", "kkkwwwkkk", "kkwwwwwkk", "kkwwwwwkk", "kkwwwwwkk", ".kwwwwwk.", ".kkwwwkk.", "..oo.oo.."],
  chick: [".kkk.", "kwkwk", "kwowk", "kmwmk", "kmmmk", ".o.o."],
  snowman: ["....kkkkk....", "...krrrrrk...", "..kkkkkkkkk..", "..kwwwwwwwk..", "..kwkwwwkwk..", "..kwwwowwwk..", "..kwwwwwwwk..", "..ksssssssk..", ".kkkkkksskkk.", "kwwwwwksskwwk", "kwwwwwwwwwwwk", "kwwwwwkwwwwlk", "kwwwwwwwwwwlk", ".kwwwwkwwwlk.", "..kkkkkkkkk.."],
  camel: [".kkk.......................", "kttTk......kk....kk........", "kkttTk....kttk..kttk.......", "kttttk...ktttTkktttTk......", ".kkttk..kttttttttttttk.....", "..ktttkkttttttttttttttkk...", "..ktttttttttttttttttttk.k..", "...kttttttttttttttttttk..k.", "....kktttttttttttttttTk....", "......kkTTkkkkkkkkTTTk.....", "........ktk......ktktk.....", "........ktk......ktktk.....", "........ktk......ktktk.....", "........ktk......ktktk.....", "........kDk......kDkDk....."],
  capy: ["......yyG............", ".....yyyyy...........", "...kkkkkkkkk.........", "..kttttttttTk........", ".kttktttttttTkkkkkk..", "kkttttttttttttttttTk.", "kTtttttttttttttttttTk", "kttttttttttttttttttTk"],
  rabbit: ["..w..w......", "..w..w..kkkk", "..wwww.kTTTT", ".wwkwk..kkkk", ".wwwwh...t..", "..wwww..t...", ".wwwwwwww...", ".wwwwww.....", "..wwwww.....", "..w..w......"],
  sail: ["....k....", "...kwk...", "..kwwkc..", ".kwwwkcc.", "kwwwwkccc", "....k....", "ttttttttt", ".TTTTTTT."],
  snail: ["k.k...kkkk...", "kk.k.koOOok..", ".kkkkoOooOok.", "kQQkkoOoOook.", "kQQQkoOOOook.", ".kQQQkoooookk", "..kkQQkkkkQQk", "....kkkkkkkk."],
  shell: ["..h..", ".hih.", "hihih", ".hhh."],
  crab: ["r..r.r..r", ".r.rrr.r.", "..rkrkr..", ".rrrrrrr.", "r.r.r.r.r"],
  hato: ["..zz..", ".kzzz.", "oxzzzz", ".xxzzl", "..o.o."],
  pan0: ["..OOOO..", ".OaOaOO.", "OaO..OaO", "OO....OO"],
  pan1: [".yyyyy.", "yqyqyqy", "yyyyyyy", ".aaaaa."],
  pan2: [".....OOa", "...OaOOO", ".OaOOO..", "OOOO...."],
  pan3: [".OOOOO.", "OOkkkOO", "OOOOOOO", ".aaaaa."],
  pan4: [".OOOOO.", "OeeeeeO", "OeeeeeO", "OOOOOOO"],
};

/* ───── 絵筆 ───── */

/** あみ目の こさ（4 × 4） */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
type Arg = string | number;

function brush(ctx: Ctx, seed: number, item: ItemId, look: Look) {
  const rnd = rng(seed);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (s: string) => s[int(0, s.length - 1)];
  const times = (n: number, f: (i: number) => void) => {
    for (let i = 0; i < n; i++) f(i);
  };
  const r = (c: string, l: number, t: number, w = 1, h = 1) => {
    ctx.fillStyle = COLORS[c];
    ctx.fillRect(Math.round(l), Math.round(t), w, h);
  };
  /** 1 文字 1 マスの絵（swap は、入れかえる色の組。"co" は c を o に） */
  const rows = (art: Rows, l: number, t: number, swap = "", flip = false) =>
    art.forEach((row, j) =>
      [...row].forEach((c, i) => {
        const k = swap.indexOf(c);
        if (c !== ".") r(k >= 0 && k % 2 === 0 ? swap[k + 1] : c, l + (flip ? row.length - 1 - i : i), t + j);
      }),
    );
  /** 濃さ（1 で ふつうにもどす） */
  const alpha = (a: number) => void (ctx.globalAlpha = a);
  const disc = (c: string, cx: number, cy: number, rad: number) => {
    for (let y = -Math.floor(rad); y <= rad; y++) {
      const n = Math.floor(Math.sqrt(rad * rad + rad * 0.5 - y * y));
      r(c, cx - n, cy + y, 2 * n + 1);
    }
  };
  /** 多角形（点は x, y, x, y, …） */
  const poly = (c: string, ...pt: number[]) => {
    const n = pt.length / 2;
    const ys = pt.filter((_, i) => i % 2);
    for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++) {
      const xs: number[] = [];
      times(n, (i) => {
        const [x0, y0, x1, y1] = [pt[2 * i], pt[2 * i + 1], pt[(2 * i + 2) % (2 * n)], pt[(2 * i + 3) % (2 * n)]];
        if (y0 <= y + 0.5 !== y1 <= y + 0.5) xs.push(Math.round(x0 + ((y + 0.5 - y0) / (y1 - y0)) * (x1 - x0)));
      });
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) r(c, xs[i], y, xs[i + 1] - xs[i]);
    }
  };
  const path = (fill: string, d: string) => {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(d));
  };
  /** 絵筆の道具（絵の文から、名前で使う） */
  const tool = {
    alpha, disc, poly,
    /** 上から下へ 色のかわる空（さかいは、あみ目で まぜる） */
    sky(cols: string, h = 80, t0 = 0) {
      const at = (i: number) => t0 + Math.round((i * (h - t0)) / cols.length);
      [...cols].forEach((c, i) => r(c, 0, at(i), 120, 80 - at(i)));
      [...cols].forEach((c, i) => i && times(6, (j) => times(120, (x) => BAYER[(at(i) - 6 + j) % 4 * 4 + (x % 4)] < j * 2.4 + 1.5 && r(c, x, at(i) - 6 + j))));
    },
    oval(c: string, cx: number, cy: number, rx: number, ry: number) {
      for (let y = -ry; y <= ry; y++) {
        const n = Math.floor(rx * Math.sqrt(1 - (y / (ry + 0.5)) ** 2));
        r(c, cx - n, cy + y, 2 * n + 1);
      }
    },
    /** 光（まわりへ うすく） */
    glow: (c: string, cx: number, cy: number, rad: number, a = 0.14) => p(`alpha ${a}, disc ${c} ${cx} ${cy} ${rad}, disc ${c} ${cx} ${cy} ${(rad * 2) / 3}, disc ${c} ${cx} ${cy} ${rad / 3}, alpha 1`),
    /** 波の形の丘（top は、ふちの色） */
    hill(c: string, base: number, amp: number, len: number, ph: number, top?: string) {
      times(120, (x) => {
        const y = Math.round(base - amp * Math.sin((x / len + ph) * Math.PI * 2));
        r(c, x, y, 1, 80 - y);
        if (top) r(top, x, y);
      });
    },
    line(c: string, x0: number, y0: number, x1: number, y1: number, w = 1) {
      const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      times(n + 1, (i) => r(c, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, w, w));
    },
    /** 山（左は明るく、右は かげ。snow だんの雪） */
    peak(cx: number, top: number, base: number, k: number, c: string, shade: string, snow = 0) {
      for (let y = top; y < base; y++) {
        const n = Math.round((y - top) * k);
        const s = y - top < snow + ((y * 7) % 3) - 1;
        r(s ? "w" : c, cx - n, y, n + 1);
        r(s ? "x" : shade, cx + 1, y, n);
      }
    },
    cloud: (l: number, t: number, kind = 0, w = "w", u = "u") => rows(ART[`cloud${kind}`], l, t, `w${w}u${u}`),
    spr: (name: string, l: number, t: number, swap = "", flip = 0) => rows(ART[name], l, t, swap === "-" ? "" : swap, flip > 0),
    /** まるい木 */
    tree(cx: number, y: number, rad: number, c = "G", hi = "g", edge = "F") {
      p(`D ${cx - 2} ${y - rad} 4 ${rad + 1}, T ${cx - 1} ${y - rad} 2 ${rad + 1}`);
      const cy = y - Math.round(rad * 1.6);
      disc(edge, cx, cy, rad + 1);
      disc(c, cx, cy, rad);
      disc(hi, cx - Math.round(rad * 0.25), cy - Math.round(rad * 0.3), Math.round(rad * 0.55));
      tool.dash(edge, Math.round(rad * 1.4), cx - rad + 3, cx + rad - 3, cy, cy + rad - 3, 2);
    },
    /** もみの木（n だん） */
    pine(cx: number, y: number, n: number, c = "G", hi = "g", snow?: string) {
      p(`D ${cx - 1} ${y - 3} 2 4`);
      times(n, (i) =>
        times(6, (j) => {
          const [t, half] = [y - 3 - (n - i) * 4 + j, Math.min(j, 5) + Math.round(i * 0.9)];
          r(snow && j < 2 ? snow : c, cx - half, t, 2 * half);
          if (!snow || j > 1) r(hi, cx - half, t, Math.max(1, Math.floor(half * 0.6)));
        }),
      );
    },
    stars: (n: number, h: number, cols = "wwqu") => times(n, () => r(pick(cols), int(0, 119), int(0, h))),
    star: (x: number, y: number, c = "w") => p(`${c} ${x} ${y - 2} 1 5, ${c} ${x - 2} ${y} 5 1`),
    /** 短い線を ちらす（cols のどれかの色・n こ・よこ x0〜x1・たて y0〜y1・長さ w0〜w1） */
    dash: (cols: string, n: number, x0: number, x1: number, y0: number, y1: number, w0 = 1, w1 = w0, h = 1) => times(n, () => r(pick(cols), int(x0, x1), int(y0, y1), int(w0, w1), h)),
    /** 同じ四角を、n こ くり返す（dx・dy ずつ ずらす） */
    rep: (n: number, dx: number, dy: number, ...one: Arg[]) => times(n, (i) => p(one.join(" "), i * dx, i * dy)),
    /** まるを ちらす（葉のかたまりなど） */
    puff: (cols: string, n: number, x0: number, x1: number, y0: number, y1: number, rad: number) => times(n, () => disc(pick(cols), int(x0, x1), int(y0, y1), rad)),
    grass(n: number, y0: number, y1: number, c = "G") {
      times(n, () => {
        const [x, y] = [int(0, 118), int(y0, y1)];
        p(`${c} ${x} ${y} 1 2${y > 68 ? `, ${c} ${x + 1} ${y - 1} 1 2` : ""}`);
      });
    },
    /** 小さな花（手前ほど大きく） */
    petals(n: number, y0: number, y1: number, cols = "rwyhpo") {
      times(n, () => {
        const [x, y, c] = [int(1, 117), int(y0, y1), pick(cols)];
        p(y < (y0 + y1) / 2 ? `${c} ${x} ${y} 2 1` : `${c} ${x - 1} ${y} 3 1, ${c} ${x} ${y - 1} 1 3, ${c === "y" ? "w" : "y"} ${x} ${y}, F ${x} ${y + 2} 1 2`);
      });
    },
    lantern: (x: number, y: number, c = "r") => p(`k ${x + 1} ${y - 1} 3 1, ${c} ${x} ${y} 5 5, Q ${x + 1} ${y + 1} 2 3, k ${x + 1} ${y + 5} 3 1`),
    /** 家（かべの左上・大きさ・かべ・やね・まどの色・やねの高さ） */
    house(l: number, t: number, w: number, h: number, wall: string, roof: string, win = "S", rise = 8) {
      p(`k ${l} ${t} ${w} ${h}, ${wall} ${l + 1} ${t} ${w - 2} ${h - 1}`);
      poly("k", l - 3, t + 1, l + rise - 2, t - rise - 1, l + w - rise + 2, t - rise - 1, l + w + 3, t + 1);
      poly(roof, l - 1, t, l + rise - 1, t - rise, l + w - rise + 1, t - rise, l + w + 1, t);
      times(Math.floor((w - 4) / 8), (i) => p(`k ${l + 3 + i * 8} ${t + 4} 5 6, ${win} ${l + 4 + i * 8} ${t + 5} 3 4`));
    },
    /** ヤシの木（根もと → てっぺん） */
    palm(x0: number, y0: number, x1: number, y1: number) {
      times(y0 - y1, (i) => {
        const x = Math.round(x0 + (x1 - x0) * (i / (y0 - y1)) ** 1.6);
        p(`D ${x - 1} ${y0 - i} 4 1, ${i % 4 ? "t" : "T"} ${x} ${y0 - i} 2 1`);
      });
      for (const [dx, k] of [[-1, 15], [1, 15], [-1, 10], [1, 10], [-1, 5], [1, 5]])
        times(k, (i) => {
          const y = y1 - Math.round(Math.sin((i / k) * 2.2) * (k === 5 ? 9 : 6)) + Math.round((i * i) / (k === 15 ? 16 : 14));
          p(`F ${x1 + dx * i} ${y + 1} 1 3, ${k === 10 ? "g" : "G"} ${x1 + dx * i} ${y} 1 ${i > k - 3 ? 1 : 3}`);
        });
      p(`T ${x1 - 2} ${y1 + 1} 3 3, T ${x1 + 2} ${y1 + 2} 3 3, D ${x1} ${y1 + 3} 2 2`);
    },
    /** 海（y0〜y1）と、波の光 n こ */
    sea(c: string, y0: number, y1: number, hi: string, n: number) {
      r(c, 0, y0, 120, y1 - y0);
      times(n, () => ((y) => r(hi, int(-2, 118), y, int(2, 3 + (y - y0) / 3)))(int(y0 + 1, y1 - 2)));
    },
    /** 花火 */
    burst: (cx: number, cy: number, rad: number, c: string, c2: string) => times(16, (i) => [0.35, 0.55, 0.75, 1].forEach((k, j) => r(j && (j < 3 || i % 2 === 0) ? c : c2, cx + Math.cos((i / 8) * Math.PI) * rad * k, cy + Math.sin((i / 8) * Math.PI) * rad * k))),
    /** しろ（足もとの まん中が cx, y）。o の文字：f 左むき・r もちものを使わない（カメラのほかは 横に おく）・w 手をふる・l あおむけに ねる（頭が左）・n かげなし。low は、横に おくもちものを どれだけ下に */
    kid(cx: number, y: number, o = "", low = 0) {
      const [flip, lie] = [o.includes("f"), o.includes("l")];
      const held = item !== "none" && (item === "camera" || !o.includes("r"));
      const f = figureOf({ wear: held ? { ...look.wear, hand: item === "camera" ? "camera" : undefined } : look.wear, tint: look.tint });
      ctx.save();
      ctx.translate(flip ? cx + 9 : cx - 9, lie ? y : y - 18);
      if (lie) ctx.rotate(-Math.PI / 2);
      if (flip) ctx.scale(-1, 1);
      if (!lie && !o.includes("n")) path("rgb(31 37 71 / 24%)", "M4 18h12v1h-12z");
      // ひらいた 8 色のかさ（頭の うしろ）
      if (held && item === "kasa")
        times(27, (i) => {
          const [top, end] = [-4 - Math.round(9 * Math.sqrt(1 - ((i - 13) / 13.6) ** 2)), -4 - (Math.abs((((i + 0.5) / 27) * 8) % 1 - 0.5) > 0.3 ? 1 : 0)];
          r("k", i + 1, top - 1, 1, end - top + 2);
          if (i && i < 26) r(DYE[Math.floor((i / 27) * 8)], i + 1, top, 1, end - top);
        });
      if (o.includes("w")) rows([".kk......", "kwwk.....", "kwwwk....", ".kwwwk...", "..kwwwk..", "...kwwwkk", "....kkkkk"], -5, 6);
      for (const q of [...f.under, ...f.over]) path(q.fill, q.d);
      if (held && item === "kasa") p("k 14 -15 1 3, k 16 -4 3 18, m 17 -4 1 17, k 14 11 3 4, w 15 12 1 2, k 16 13 2 2");
      if (held && item === "ami") rows(ITEMS[3].icon, 13, -1);
      if (held && item === "rappa") rows(ITEMS[4].icon, 13, 5);
      if (held && item === "rappa") p("k 30 0 1 5, k 31 0 2 1, k 32 1 1 1, k 28 4 2 2");
      ctx.restore();
      if (held || item === "none") return;
      const [l, b] = [flip ? cx + 11 : cx - 15, y + low];
      if (item === "kasa") p("k 0 -14 4 12, r 1 -13 1 10, y 2 -13 1 10, k 1 -3 1 4, T 0 -17 1 3, T 1 -18 2 1", l, b);
      if (item === "ami") rows(ITEMS[3].icon, l - 7, b - 13, "", true);
      if (item === "rappa") rows(ITEMS[4].icon, l - 9, b - 9);
    },
  };
  /** 絵の文（1 文字の名前は、その色の四角。dx・dy だけ ずらす） */
  function p(s: string, dx = 0, dy = 0) {
    for (const one of s.split(",")) {
      const [name, ...rest] = one.trim().split(" ");
      const a = rest.map((v): Arg => (Number.isNaN(Number(v)) ? v : Number(v)));
      if (name.length === 1) r(name, Number(a[0]) + dx, Number(a[1]) + dy, Number(a[2] ?? 1), Number(a[3] ?? 1));
      else (tool[name as keyof typeof tool] as (...a: Arg[]) => void)(...a);
    }
  }
  return { ...tool, p, r, rows, times, int, pick, rnd, item };
}
type Brush = ReturnType<typeof brush>;

/* ───── 28 まいの絵 ───── */

const SCENES: Readonly<Record<string, (b: Brush) => void>> = {
  /* ── ちかく ── */
  harappa: ({ p }) => p("sky sAAu 54, disc q 106 12 9, disc y 106 12 7, spr rice 46 6, cloud 4 22 1, cloud 88 32 1, hill E 52 4 110 0.3, hill g 58 3 150 0.1 f, tree 16 62 12, grass 90 60 78, petals 26 61 70, spr cho 88 44 ch, spr cho 30 34 cy, kid 62 78 lr, petals 8 72 75, grass 24 75 78"),
  koen({ p, times }) {
    p("sky sAu 46, cloud 4 5 2, cloud 84 12");
    times(10, (i) => p(`disc ${i % 2 ? "E" : "f"} ${i * 14 + 2} ${40 + (i % 3)} 9`));
    p("hill g 46 1 90 0 E, petals 14 48 53, a 0 55 120 25, e 0 56 120 24, dash a 40 0 118 58 78 2");
    // ぶらんこ
    p("line B 78 29 72 66 2, line B 81 29 86 66 2, line B 109 29 104 66 2, line B 112 29 118 66 2, k 76 26 38 4, b 76 27 38 2, m 89 30 1 27, m 94 30 1 27, k 86 56 11 3, r 87 57 9 1, m 98 30 1 23, m 104 30 1 23, k 95 52 12 3, y 96 53 10 1, a 82 64 30 2");
    // すべり台
    p("k 13 38 3 33, k 21 38 3 33, m 14 39 1 31, m 22 39 1 31, rep 5 0 6 k 15 43 7 2, k 33 44 3 27, m 34 45 1 25, poly k 30 36 42 36 72 66 80 66 80 72 68 72 34 44, poly s 30 37 41 37 71 67 79 67 79 69 70 69 36 40, poly y 30 41 34 41 68 71 66 71, k 12 35 24 5, r 13 36 22 3, k 12 24 2 12, k 34 26 2 10, r 12 24 1 12, disc k 98 73 4, disc r 98 73 3, w 96 71 2 1, w 98 73 3 1, kid 24 35 n");
  },
  toshokan({ p, r, times, int, pick }) {
    p("e 0 0 120 60, a 0 56 120 4, t 0 60 120 20, T 0 64 120 1, T 0 69 120 1, T 0 75 120 1");
    times(16, (i) => r("T", (i * 37) % 120, [60, 65, 70, 76][i % 4], 1, 4));
    p("k 39 6 42 38, w 40 7 40 36, s 43 10 34 30, A 43 24 34 16, f 43 34 34 6, tree 50 40 7 g E G, disc w 66 16 3, disc w 70 17 2, w 59 8 2 34, w 42 24 36 2, k 36 44 48 3, j 37 44 46 2");
    // 本だな
    for (const l of [2, 84]) {
      p(`k ${l} 2 34 58, T ${l + 1} 3 32 56`);
      times(4, (j) => {
        const y = 5 + j * 14;
        p(`D ${l + 2} ${y} 30 11, t ${l + 1} ${y + 11} 32 2`);
        for (let x = l + 3; x < l + 29; ) {
          const [w, h, c] = [int(2, 4), int(6, 10), pick("roygsbphwe")];
          if (int(0, 6)) p(`${c} ${x} ${y + 11 - h} ${w} ${h}, ${c === "w" || c === "e" ? "r" : "w"} ${x} ${y + 13 - h} ${w} 1`);
          x += w + int(0, 1);
        }
      });
    }
    p("k 59 0 1 10, poly k 55 14 58 9 62 9 65 14, y 58 10 4 3, q 57 13 6 1, glow q 60 16 22 0.16, k 56 62 46 4, a 57 62 44 2, k 60 66 3 11, k 95 66 3 11, t 61 66 1 10, t 96 66 1 10");
    p("k 60 57 18 5, w 61 57 8 4, w 70 57 7 4, l 62 58 6 1, l 62 60 5 1, l 71 58 5 1, l 71 60 4 1, k 82 55 8 8, b 83 56 6 2, r 83 58 6 2, g 83 60 6 2, kid 44 76 r");
  },
  ekimae({ p, times }) {
    p("sky sAui 46, cloud 4 6, cloud 96 4 1");
    for (const [x, w, h, c] of [[0, 16, 22, "X"], [14, 12, 15, "l"], [96, 12, 26, "X"], [107, 13, 18, "l"]] as const) {
      p(`${c} ${x} ${46 - h} ${w} ${h}`);
      times(Math.floor(h / 5) - 1, (j) => times(Math.floor(w / 4), (i) => p("u 2 2 2 2", x + i * 4, 46 - h + j * 5)));
    }
    // 高い線路と 電車
    p("m 0 45 120 3, d 0 48 120 1, z 6 49 4 12, z 18 49 4 12, z 100 49 4 12, z 112 49 4 12, k 0 33 120 12, g 0 34 120 10, w 0 36 120 4, e 0 41 120 1, rep 20 6 0 S 1 36 4 4, k 22 34 1 10, k 98 34 1 10");
    // 駅
    p("k 27 30 66 36, e 28 31 64 34, n 28 52 64 13, poly k 21 32 52 10 68 10 99 32, poly R 25 31 53 12 67 12 95 31, poly r 25 31 53 12 58 12 34 31, k 50 8 20 26, j 51 9 18 24, k 48 6 24 4, R 49 7 22 2, disc k 60 20 7, disc w 60 20 5.6, k 60 16 1 5, line k 60 20 63 21");
    for (const x of [32, 42, 72, 82]) p("k 0 37 8 11, S 1 38 6 9, w 1 38 2 4", x);
    p("k 50 40 20 26, d 51 41 18 24, A 52 44 7 22, A 61 44 7 22, w 52 44 2 8, w 61 44 2 8, b 46 35 28 4, w 48 36 24 1");
    // 広場
    p("l 0 60 28 6, l 92 60 28 6, n 0 66 120 14, l 0 66 120 1, dash l 18 0 112 69 78 7 9, tree 12 68 8, k 107 40 2 31, k 103 36 10 5, q 104 37 8 3, d 105 70 6 2, glow q 108 39 8, spr hato 34 72, spr hato 46 75 - 1, kid 82 76 w");
  },
  panya({ p, times, rows }) {
    p("Q 0 0 120 72");
    times(15, (j) => times(16, (i) => p("e 0 1 6 3", i * 8 + (j % 2) * 4 - 4, j * 5)));
    // 看板・ひさし
    p("k 16 2 88 19, T 17 3 86 17, t 17 3 86 2, j 21 7 78 11");
    p("spr pan0 27 11, spr pan1 42 11, spr pan2 57 11, spr pan3 72 11, spr pan4 87 11, k 5 23 110 16");
    times(12, (i) => p(`${i % 2 ? "w" : "r"} 6 24 9 12, ${i % 2 ? "l" : "R"} 6 34 9 2, ${i % 2 ? "w" : "r"} 7 36 7 2`, i * 9));
    // まどと パン・とびら
    p("k 8 41 62 29, q 10 43 58 25, T 10 54 58 2, T 10 65 58 3");
    times(10, (n) => ((a) => rows(a, 12 + (n % 5) * 11, (n < 5 ? 54 : 65) - a.length))(ART[`pan${[0, 3, 1, 4, 2, 4, 1, 0, 2, 3][n]}`]));
    p("alpha 0.5, w 12 44 2 8, w 15 44 1 6, w 60 56 2 8, alpha 1, k 76 41 30 31, T 78 43 26 29, q 82 47 18 14, k 81 46 20 1, y 99 64 2 3, w 87 50 8 6, O 88 52 6 2, g 110 57 7 5, G 109 60 9 5, r 112 56 2 2, y 115 58 2 2, k 109 65 9 7, o 110 66 7 5");
    p("m 0 71 120 1, l 0 72 120 8, x 0 73 120 3, rep 8 16 0 m 7 73 1 7, kid 60 78");
  },
  dote({ p, times, int }) {
    p("sky PHhoQ 46, glow q 88 44 26 0.12, disc y 88 44 11, disc q 88 44 9, poly P 0 46 0 38 12 33 24 40 40 35 56 43 66 46, poly V 54 46 66 43 104 41 112 38 120 42 120 46, sea o 46 64 Q 30");
    times(15, (i) => p(`q ${88 - (15 - i) / 2 - int(0, 3)} ${47 + i} ${14 - i + int(0, 5)} 1`));
    // 鉄橋と 電車
    p("dash H 8 0 50 48 62 4 12, V 0 27 120 3");
    for (const x of [-24, 24, 72]) times(48, (i) => p(`V ${x + i} 30 1 ${Math.round(9 * ((i - 24) / 24) ** 4)}`));
    p("V 22 30 4 22, V 70 30 4 22, N 34 18 54 9, N 32 20 2 7, d 34 18 54 1, rep 8 6 0 q 37 21 4 3, y 32 24 1 2, o 34 25 54 1");
    // 土手・すすき
    p("hill G 64 3 180 0.15 E, poly a 58 80 74 61 80 61 78 80, dash F 60 0 118 66 78 1 1 2");
    for (const [x, h] of [[96, 20], [101, 25], [106, 18], [111, 23], [4, 17], [9, 22]]) p(`line T ${x} 79 ${x + 3} ${79 - h}, e ${x + 2} ${76 - h} 3 1, e ${x + 3} ${77 - h} 4 1, e ${x + 3} ${78 - h} 4 2, Q ${x + 5} ${80 - h} 2 2`);
    for (const [x, y] of [[48, 10], [58, 7], [66, 13]]) p("V 0 0, V 4 0, V 1 1, V 3 1, V 2 2", x, y);
    p("kid 38 73");
  },
  ame({ p, item }) {
    p("sky zXl 60, house -6 34 32 30 l z q 9, house 32 30 28 34 x L q 8, house 66 36 30 28 l z S 9, m 0 62 120 2, X 0 64 120 16, dash l 20 0 116 66 78 6 8");
    for (const [x, y, w] of [[40, 73, 24], [58, 67, 14]]) p(`A ${x + 2} ${y - 1} ${w - 4} 5, A ${x} ${y} ${w} 3, w ${x + 4} ${y} 7 1, w ${x + w - 9} ${y + 2} 4 1`);
    // あじさい・かたつむり
    p("disc F 12 66 14, disc G 13 65 13");
    for (const [x, y, c, d] of [[6, 56, "b", "s"], [18, 55, "p", "v"], [3, 68, "h", "i"], [14, 67, "s", "u"], [25, 66, "b", "v"]]) p(`disc B ${x} ${y} 6, disc ${c} ${x} ${y} 5, dash ${d}w${c} 16 ${+x - 4} ${+x + 3} ${+y - 4} ${+y + 3} 2`);
    p("poly F 18 79 28 72 46 72 54 79, poly g 20 79 29 73 45 73 52 79, F 26 76 22 1, spr snail 29 66");
    // バスてい
    p("k 76 30 44 4, r 77 31 43 2, R 76 34 44 2, k 80 36 2 38, m 81 36 1 38, u 84 37 36 32, A 84 52 36 17, k 84 69 36 1, k 88 62 30 3, t 89 62 29 2, k 91 65 2 7, k 114 65 2 7, line w 88 48 96 40, line w 92 50 102 40");
    const out = item === "kasa";
    p(`${out ? "kid 68 77" : "kid 102 76 f"}, alpha 0.75, dash w 70 0 119 0 ${out ? 70 : 76} 1 1 4, alpha 1, dash w 8 2 70 70 78 3`);
  },
  roji({ p, times }) {
    p("sky AuqQ 46, cloud 40 6 1 w i, house -8 26 40 30 e z q 10, house 88 22 40 34 n R S 10, house 40 32 38 20 Q b q 8, d 36 4 3 50, m 37 4 1 50, d 30 8 15 2, d 32 13 11 1, line d 0 12 37 9, line d 37 9 120 5, line d 38 13 120 10");
    // へい
    p("k 0 44 120 24, l 0 45 120 22");
    times(4, (j) => times(9, (i) => p(`m ${i * 14 - 12 + (j % 2) * 7} ${49 + j * 5} 14 1, m ${i * 14 + (j % 2) * 7 + 2} ${45 + j * 5} 1 5`)));
    p("k 0 42 120 4, x 0 43 120 2, a 0 68 120 12, e 0 69 120 11, dash a 26 0 116 70 78 3");
    // ねこ 5 ひき・はちうえ
    p("spr cat 14 34 co, spr loaf 48 37 cw, spr cat 80 34 cm 1, spr loaf 24 73 cQ, spr loaf 88 71 cl 1");
    for (const [x, c] of [[2, "r"], [106, "h"], [114, "y"]]) p(`disc G ${+x + 4} 62 4, ${c} ${+x + 2} 60 2 2, ${c} ${+x + 5} 62 2 2, ${c} ${+x + 3} 58 2 2, k ${x} 65 9 7, O ${+x + 1} 66 7 5, o ${+x + 1} 66 7 1`);
    p("kid 60 77");
  },

  /* ── すこし とおく ── */
  umibe({ p }) {
    p("sky SsAu 32, cloud 6 4 2, cloud 60 14 1, poly z 4 32 14 27 24 29 34 32, sea S 32 62 A 46, s 0 32 120 2, b 0 34 80 1, spr sail 34 36 cr, spr sail 12 27 cy");
    // 丘と 白い家
    p("poly F 52 62 62 44 78 30 96 18 120 12 120 62, poly G 54 62 64 46 80 32 97 20 120 14 120 62, puff gE 14 70 118 34 58 2");
    for (const [x, y, w, roof] of [[92, 24, 22, "b"], [74, 37, 20, "r"], [99, 40, 22, "s"], [63, 50, 18, "o"], [84, 53, 20, "b"], [107, 55, 20, "r"]]) p(`house ${x} ${y} ${w} 12 w ${roof} S 5`);
    // すなはま・はとば
    p("hill e 64 2 120 0.2 w, dash a 40 0 118 68 78 2, T 84 63 36 4, t 84 62 36 2, D 88 67 3 8, D 100 67 3 8, D 112 67 3 8, spr shell 16 72, spr crab 64 73, spr gull 44 12 cm, spr gull 24 20 cm, spr gull 78 8 cm, kid 42 76");
  },
  yuenchi({ p, r, times, line }) {
    p("sky svih 60, cloud 2 8 0 w i, cloud 92 20 1 w i");
    // ジェットコースター
    times(120, (x) => {
      const y = 40 - Math.round(14 * Math.sin(x / 11 + 1) * Math.sin(x / 40 + 0.4));
      r("H", x, y, 1, 2);
      if (x % 6 === 0) r("v", x, y + 2, 1, 60 - y);
    });
    // かんらん車
    const [cx, cy, rad] = [44, 32, 26];
    const at = (a: number, n: number): [number, number] => [Math.round(cx + Math.cos(a * Math.PI * 2) * n), Math.round(cy + Math.sin(a * Math.PI * 2) * n)];
    p("line P 44 32 32 66 2, line P 44 32 56 66 2");
    times(96, (i) => {
      r("P", ...at(i / 96, rad), 2, 2);
      r("w", ...at(i / 96, rad - 4));
    });
    times(8, (i) => line("w", cx, cy, ...at((i + 0.5) / 8, rad)));
    p("disc k 44 32 4, disc y 44 32 3");
    times(8, (i) => p(`k -3 -1 8 8, ${DYE[i]} -2 0 6 6, w -1 1 4 2`, ...at((i + 0.5) / 8, rad)));
    // サーカスの テント
    p("hill g 62 1 80 0 E, poly k 70 46 93 28 116 46");
    times(6, (i) => p(`poly ${i % 2 ? "w" : "r"} 93 30 ${72 + i * 7} 46 ${79 + i * 7} 46`));
    p("k 72 46 42 20, w 73 47 40 18, r 73 47 6 18, r 86 47 6 18, r 99 47 6 18, k 88 52 10 14, D 89 53 8 13, k 93 22 1 8, y 94 22 5 3, n 0 66 120 14, e 0 67 120 13, dash a 20 0 114 69 78 4 5");
    for (const [x, y, c] of [[6, 54, "r"], [13, 51, "y"], [10, 59, "s"]]) p(`line m ${x} ${+y + 3} 11 72, disc k ${x} ${y} 4, disc ${c} ${x} ${y} 3, w ${+x - 2} ${+y - 2} 1 2`);
    p("kid 30 77 w");
  },
  suizoku({ p, r, times, int }) {
    p("N 0 0 120 80, k 5 3 110 58, S 7 5 106 54, b 7 22 106 37, B 7 42 106 17");
    times(106, (i) => i % 2 && p("S 7 22, b 7 21, b 7 42, B 7 41", i));
    p("alpha 0.16, poly w 16 5 25 5 32 59 12 59, poly w 46 5 55 5 60 59 40 59, poly w 84 5 93 5 98 59 78 59, alpha 1");
    times(14, () => r("wAy"[int(0, 2)], int(14, 58), int(10, 26), 3));
    p("spr fish 16 34 co, spr fish 26 45 cy 1, spr fish 98 44 ch, spr fish 90 12 cr 1, spr fish 100 24 cg");
    // 大きな さかな
    times(40, (x) => {
      const n = Math.round(9 * Math.sin(Math.min(1, (x + 3) / 22) * 1.57) * Math.min(1, (44 - x) / 22));
      p(`k ${44 + x} ${31 - n} 1 ${2 * n + 1}, L ${44 + x} ${32 - n} 1 ${Math.max(1, 2 * n - 1)}, x ${44 + x} ${31 + Math.round(n / 2)} 1 ${Math.max(1, Math.floor(n / 2))}`);
    });
    p("poly k 82 31 94 20 92 31 96 42, poly L 83 31 92 23 90 31 93 39, poly k 59 24 68 13 73 26, poly L 61 24 68 15 71 26, dash A 22 54 78 25 31 1, k 48 28 4 4, w 49 29 2 2, k 49 30, k 44 34 6 1, B 55 30 1 5, B 57 30 1 5, B 59 31 1 4, spr jelly 74 46, spr jelly 14 12 vi");
    for (const [x, h] of [[12, 14], [16, 9], [106, 16], [102, 10], [60, 8]]) times(h, (j) => r(j % 4 < 2 ? "G" : "g", x + (j % 4 < 2 ? 0 : 1), 58 - j, 2));
    for (const [x, y] of [[34, 40], [36, 34], [33, 28], [86, 36], [104, 14]]) p("A 0 0 2 2, w 0 0", x, y);
    p("N 0 61 120 19, k 5 59 110 2, V 0 62 120 18, L 0 62 120 1, alpha 0.25, S 20 64 80 5, S 30 69 60 4, alpha 1, kid 60 77 r");
  },
  doubutsu({ p }) {
    p("sky sAu 46, cloud 8 6, cloud 44 14 1, hill E 46 4 100 0.2, tree 6 52 9, tree 60 50 7, hill f 54 2 140 0.4 E, grass 40 56 64 g");
    // ゾウ
    p("k 12 38 30 21, m 13 39 28 18, l 14 39 24 3, k 13 57 7 9, m 14 56 5 9, k 32 57 7 9, m 33 56 5 9, k 10 42 2 12, k 22 57 5 7, z 23 56 3 7, z 13 54 28 2, disc k 43 43 10, disc m 43 43 9, disc l 41 40 4, disc k 37 45 6.6, disc z 37 45 5.4, k 50 44 6 18, m 51 43 4 18, k 53 60 7 4, m 52 60 6 3, k 46 41 2 2, w 47 50 5 2, k 47 52 5 1, l 51 46 1 12");
    // キリン
    p("poly k 84 48 76 16 85 14 95 46, poly y 86 48 78 17 84 16 93 46, k 84 44 27 16, y 85 45 25 14, k 111 46 2 12, D 112 57 2 3");
    for (const x of [86, 92, 103, 108]) p("k -1 59 4 13, y 0 58 2 12, D 0 70 2 2", x);
    p("k 68 9 17 9, y 69 10 15 7, k 66 13 6 6, q 67 14 5 4, k 67 16 1 1, k 75 12 2 2, k 79 4 1 5, O 78 3 3 2, k 83 5 1 4, O 82 4 3 2, k 85 8 4 3, Q 86 9 2 1");
    p("O 87 47 4 4, O 94 46 5 4, O 102 47 4 4, O 90 53 5 4, O 98 53 4 4, O 105 53 4 3, O 86 40 4 3, O 83 32 4 3, O 80 24 4 3, O 88 35 2 3, O 79 18 3 2, O 85 27 2 2");
    // さく
    p("a 0 68 120 12, e 0 69 120 11, k 0 60 120 3, t 0 61 120 1, k 0 67 120 3, t 0 68 120 1, rep 11 12 0 k 1 57 4 16, rep 11 12 0 t 2 58 2 14, dash a 16 0 116 75 78 3, kid 62 78");
  },
  camp({ p }) {
    p("sky NMML 52, stars 50 34, disc q 98 13 7, disc M 101 11 6, hill B 46 6 90 0.1");
    for (const [x, n] of [[4, 8], [14, 6], [26, 7], [40, 5], [84, 6], [95, 7], [106, 8], [117, 7]]) p(`pine ${x} 58 ${n} F G`);
    p("hill F 58 1 100 0 G, dash G 50 0 118 60 78 1 1 2");
    // テント・たき火
    p("glow q 30 60 22 0.1, poly k 6 72 29 38 33 38 56 72, poly o 8 71 30 40 32 40 54 71, poly O 34 43 54 71 44 71, poly k 22 72 31 50 41 72, poly q 24 72 31 53 39 72, poly Q 31 60 36 72 27 72");
    p("glow o 70 66 30 0.12, glow y 70 66 16 0.2, k 61 72 18 4, T 62 73 16 2, t 62 73 4 1, k 64 70 13 3, T 65 71 11 1, poly r 63 71 66 60 69 63 71 54 74 62 76 60 78 71, poly o 65 71 68 63 71 58 74 65 76 71, poly y 67 71 70 63 73 71, o 66 50, o 74 46, o 70 40, o 62 44");
    for (const [x, y] of [[12, 44], [52, 34], [90, 48], [106, 58], [48, 52], [112, 38]]) p(`glow y ${x} ${y} 3 0.12, y ${x} ${y}, q ${x} ${+y + 1}`);
    p("line D 80 64 93 67, k 77 61 5 5, w 78 62 3 3, kid 101 75 fr");
  },
  himawari({ p, times, disc }) {
    p("sky bSsAu 40, disc w 70 34 12, disc w 84 26 13, disc w 98 18 12, disc w 108 28 13, disc w 78 18 8, disc w 92 8 8, disc w 60 38 8, disc w 116 14 8, disc u 80 36 8, disc u 96 30 7, disc u 110 36 8, disc u 68 40 6");
    p("cloud 6 10, cloud 30 24 1, hill E 42 2 120 0.1, g 0 44 120 36, G 0 52 120 28");
    /** ひまわり（まん中・大きさ・くきの下のはし） */
    const sun = (x: number, y: number, n: number, to: number) => {
      p(`F ${x} ${y} 1 ${to - y}, G ${x + 1} ${y} 1 ${to - y}`);
      if (n > 3) p("F -5 11 5 2, g -5 10 4 2, F 2 14 5 2, g 3 13 4 2", x, y);
      times(12, (i) => disc(i % 2 ? "o" : "y", Math.round(x + Math.cos((i / 6) * Math.PI) * n), Math.round(y + Math.sin((i / 6) * Math.PI) * n), n > 3 ? 1.6 : 0.8));
      p(`disc y ${x} ${y} ${n}, disc D ${x} ${y} ${n * 0.66}`);
      if (n > 3) p("T -2 -1, T 0 -2, T 1 0, T -1 1", x, y);
    };
    for (const [y, n, gap, off] of [[44, 1, 5, 1], [48, 1.5, 7, 4], [53, 2, 9, 2]]) times(Math.ceil(120 / gap), (i) => sun(i * gap + off, y + (i % 2), n, y + 8));
    p("poly a 52 80 58 46 62 46 72 80, poly e 54 80 59 46 61 46 70 80");
    for (const [x, y] of [[34, 58], [44, 60], [78, 58], [88, 60], [99, 57], [22, 59]]) sun(x, y, 3, 80);
    p("kid 62 76");
    for (const [x, y] of [[8, 54], [104, 56], [26, 66], [90, 68], [116, 66], [12, 72]]) sun(x, y, 5, 80);
  },
  tsuribashi({ p, r }) {
    p("sky AuqQ 40, cloud 52 4 0 w i, hill O 26 9 90 0.02, hill o 34 8 80 0.55, puff rRoOQ 110 0 119 24 40 3, hill Q 46 4 70 0.2, puff rRoOyQ 70 0 119 38 54 3");
    // 谷と 川・たき
    p("poly T 0 46 20 50 34 80 0 80, poly T 120 44 100 50 84 80 120 80, poly a 0 46 20 50 26 62 0 58, poly a 120 44 100 50 95 60 120 56, poly S 20 50 100 50 86 80 34 80, poly A 44 50 70 50 74 80 46 80, w 56 40 7 18, u 58 40 2 18, w 53 57 13 2, dash w 14 38 78 60 78 3 6");
    for (const [x, y, c] of [[6, 56, "r"], [18, 60, "o"], [104, 58, "y"], [114, 54, "r"], [2, 70, "o"], [112, 72, "r"], [98, 74, "o"]]) p(`disc R ${x} ${y} 7, disc ${c} ${x} ${y} 6, dash yQo 6 ${+x - 4} ${+x + 3} ${+y - 4} ${+y + 3} 2`);
    // つり橋（まん中が たるむ）
    const sag = (x: number, n: number) => Math.round(n * Math.sin(((x - 12) / 96) * Math.PI));
    p("k 10 32 4 26, T 11 33 2 25, k 106 32 4 26, T 107 33 2 25, line D 10 33 0 40, line D 110 33 120 40");
    for (let x = 14; x < 106; x++) r("D", x, 34 + sag(x, 13), 1, x % 5 ? 1 : 18 - sag(x, 8));
    p("kid 60 57 n");
    for (let x = 12; x < 108; x++) p(`k 0 52 1 4, ${x % 4 ? "t" : "T"} 0 53 1 2, D 0 46`, x, sag(x, 5));
    p("dash ryo 18 2 117 4 46 2");
  },
  yomatsuri({ p, times }) {
    p("sky NNMV 60, stars 24 30, burst 30 10 9 h q, burst 88 8 8 s w, burst 60 11 10 y o, house 40 46 38 14 V N q 5, k 0 60 120 20, V 0 60 120 4, T 0 62 120 18, D 0 62 120 2, dash D 24 0 116 65 79 4");
    // 屋台（左・右）
    for (const [l, c] of [[-8, "r"], [78, "b"]] as const) {
      p(`glow q ${l + 25} 54 30 0.1, k ${l} 38 50 3, k ${l + 2} 40 3 34, k ${l + 45} 40 3 34, q ${l + 5} 44 40 14, Q ${l + 5} 54 40 4`);
      times(10, (i) => p(`poly ${i % 2 ? "w" : c} ${l + 5 + i * 4} 28 ${l + 9 + i * 4} 28 ${l + 5 + i * 5} 40 ${l + i * 5} 40, ${i % 2 ? "w" : c} ${l + i * 5} 40 5 3, ${i % 2 ? "l" : "k"} ${l + i * 5 + 1} 43 3 1`));
      p(`k ${l + 1} 58 48 16, ${c} ${l + 2} 59 46 13, w ${l + 2} 63 46 2`);
    }
    // わたあめ・りんごあめ
    for (const [x, c] of [[6, "i"], [16, "h"], [26, "u"]]) p(`disc k ${x} 50 4.6, disc ${c} ${x} 50 4, w ${+x - 2} 48 2 1, t ${x} 55 1 4`);
    for (const x of [88, 95, 102, 109]) p(`disc R ${x} 53 3, disc r ${x} 53 2, w ${x - 1} 52, t ${x} 56 1 3`);
    // ちょうちん
    const y = (x: number) => 20 + Math.round(5 * Math.sin((x / 119) * Math.PI));
    times(120, (x) => p(`d ${x} ${y(x)}`));
    [4, 19, 34, 49, 66, 81, 96, 111].forEach((x, i) => p(`glow o ${x + 2} ${y(x) + 5} 7 0.16, lantern ${x} ${y(x) + 3} ${"royhroyh"[i]}`));
    p("glow q 60 70 26 0.1, kid 60 77");
  },

  /* ── ずっと とおく ── */
  yukimura({ p }) {
    p("sky NMML 52, stars 40 30, disc q 20 14 7, peak 94 12 54 1.3 L M 12, peak 58 22 54 1.2 L M 9, hill X 54 4 120 0.25, pine 50 60 4 F G w, pine 58 60 5 F G w, pine 116 60 6 F G w, pine 4 60 5 F G w");
    /** 大きな やねの家（左・下・幅） */
    for (const [l, b, w] of [[64, 60, 24], [92, 64, 30], [8, 66, 36]]) {
      const [h, m] = [Math.round(w * 0.72), l + w / 2];
      p(`poly k ${l - 3} ${b - 6} ${m - 1} ${b - h - 6} ${m + 1} ${b - h - 6} ${l + w + 3} ${b - 6}, poly x ${l - 2} ${b - 7} ${m} ${b - h - 4} ${l + w + 2} ${b - 7}, poly w ${l - 2} ${b - 7} ${m} ${b - h - 4} ${m + 3} ${b - h + 1} ${l + 5} ${b - 7}, poly T ${l + 5} ${b - 6} ${m} ${b - h + 6} ${l + w - 5} ${b - 6}`);
      p(`k ${l} ${b - 7} ${w} 8, D ${l + 1} ${b - 6} ${w - 2} 6, glow y ${m} ${b - 8} ${w / 2} 0.12`);
      p(`y -5 -14 4 4, y 1 -14 4 4, q -5 -14 4 1, q 1 -14 4 1, y ${4 - w / 2} -5 4 4, y ${w / 2 - 8} -5 4 4, k -2 -6 5 7, t -1 -5 3 6`, m, b);
    }
    p("hill x 64 2 150 0.6 w, dash X 30 0 116 69 78 3, spr snowman 84 60, kid 58 76, dash w 40 0 119 0 79 1, dash w 10 0 118 0 78 2 2 2");
  },
  todai({ p, times, int, poly }) {
    p("sky VPHhQ 48, stars 26 18, glow q 26 47 22, disc Q 26 46 8, disc q 26 46 6, sea L 47 80 z 50");
    times(12, (i) => p(`Q ${26 - (12 - i) / 2 - int(0, 2)} ${48 + i * 2} ${12 - i + int(0, 4)} 1`));
    p("V 46 44 13 3, V 49 41 6 3, q 50 42, q 53 42, alpha 0.3, poly q 88 13 88 17 0 34 0 4, poly q 97 13 120 8 120 24 97 17, alpha 1");
    // がけ
    p("poly k 40 80 47 68 60 61 120 57 120 80, poly T 42 80 48 69 61 62 120 58 120 80, poly D 64 80 74 69 96 67 120 72 120 80, dash D 22 48 70 70 78 2 5, poly G 46 71 60 61 120 57 120 66 92 64 62 67, poly g 48 69 60 61 120 57 120 60 62 64, dash w 12 30 44 72 79 2 4");
    // とうだい
    const band = (c: string, a: number, b: number) => poly(c, 91 - a / 10, a, 94 + a / 10, a, 94 + b / 10, b, 91 - b / 10, b);
    p("poly k 88 19 97 19 101 60 84 60");
    for (const [c, a, b] of [["w", 20, 60], ["r", 26, 33], ["r", 41, 48]] as const) band(c, a, b);
    p("alpha 0.25, poly k 94 20 96 20 100 60 96 60, alpha 1, k 85 17 16 3, m 86 18 14 1, k 88 8 10 10, q 89 9 8 8, y 91 11 4 4, k 92 4 2 2, k 90 36 4 4, q 91 37 2 2, k 89 52 7 8, B 90 53 5 7, poly k 86 10 92 4 94 4 100 10, poly R 88 9 92 5 94 5 98 9, glow q 93 13 11 0.2, kid 68 67 f");
  },
  fusha({ p, times, line, poly }) {
    p("sky sAAu 46, cloud 2 5 2, cloud 56 16 1, hill E 42 2 130 0.3");
    times(9, (i) => p(`disc ${i % 2 ? "G" : "g"} ${i * 15 + 3} 43 3`));
    // 8 色の花の帯（手前ほど広く）
    let y = 45;
    [2, 3, 3, 4, 5, 5, 6, 8].forEach((h, i) => {
      p(`G 0 ${y} 120 ${h}, ${DYE[i]} 0 ${y} 120 ${h - 1}`);
      if (h > 3) for (let x = (i % 2) * 2 - 2; x < 120; x += h > 5 ? 5 : 4) p(`F 0 0 1 ${h - 2}, G 1 ${h - 2} 2 1${h > 4 ? ", w 2 0" : ""}`, x, y);
      y += h;
    });
    p("poly a 30 80 76 45 80 45 54 80, poly e 32 80 77 45 79 45 52 80");
    // 風車
    p("poly k 83 53 88 22 101 22 106 53, poly e 84 52 89 23 100 23 105 52, poly a 97 23 100 23 105 52 99 52, disc k 94 22 8, disc R 94 22 7, k 85 25 19 2, k 91 43 7 10, T 92 44 5 9, k 92 31 5 6, S 93 32 3 4");
    for (const a of [0.5, 2.07, 3.64, 5.21]) {
      const at = (t: number, s: number): [number, number] => [93 + Math.cos(a) * t - Math.sin(a) * s, 20 + Math.sin(a) * t + Math.cos(a) * s];
      poly("k", ...at(5, -1), ...at(26, -1), ...at(26, 7), ...at(5, 6));
      poly("w", ...at(6, 0), ...at(25, 0), ...at(25, 6), ...at(6, 5));
      line("T", 93, 20, ...at(26, 0));
      for (const t of [10, 15, 20]) line("l", ...at(t, 0.5), ...at(t, 5));
    }
    p("disc k 93 20 3, disc y 93 20 2, spr cho 62 34 cy, spr cho 22 38 ch, kid 44 75, dash a 6 34 50 76 79 2");
  },
  onsen({ p, r, times }) {
    p("sky AuiQ 36, peak 30 8 42 1.4 z L 9, peak 86 4 42 1.3 X z 12, puff GrOoFg 70 0 119 36 44 3");
    // 竹の さく
    times(31, (i) => p(`a -2 ${42 + (i % 3)} 3 14, T 1 43 1 14`, i * 4));
    p("D 0 46 120 1, D 0 53 120 1, n 0 57 120 23, l 0 57 120 1, dash l 26 0 116 59 78 3");
    // 湯と 岩
    p("oval k 64 70 53 10, oval C 64 70 52 9, oval c 64 71 51 8, dash wA 16 30 92 65 76 3 8");
    times(28, (i) => {
      const a = (i / 28) * Math.PI * 2 + 0.1;
      if (a > 2.5 && a < 3.9) return;
      const [x, y, n] = [Math.round(64 + Math.cos(a) * 54), Math.round(70 + Math.sin(a) * 10), 2 + (i % 3)];
      p(`disc k ${x} ${y} ${n + 1}, disc ${i % 2 ? "m" : "z"} ${x} ${y} ${n}, l ${x - 2} ${y - n + 1} 3 1`);
    });
    // 竹の 湯口・カピバラ・ゆず
    p("k 92 48 24 5, G 93 49 22 3, g 93 49 22 1, k 90 48 4 6, F 91 49 2 4, k 108 53 4 8, G 109 53 2 8, A 90 54 3 12, w 91 54 1 12, oval w 91 66 4 1, spr capy 54 57, oval C 64 65 12 1, oval c 64 66 13 1");
    for (const [x, y] of [[46, 73], [84, 73], [98, 70]]) p("Y 0 0 4 3, y 0 -1 4 3, q 1 -1", x, y);
    p("kid 28 70 rn, C 18 68 18 1, c 17 69 20 3, w 19 68 5 1, w 31 69 6 1, alpha 0.45");
    // ゆげ
    times(5, (i) => times(26, (j) => r("w", 40 + i * 15 + Math.round(3 * Math.sin(j / 4 + i)), 58 - j, j % 6 < 4 ? 4 - Math.floor(j / 8) : 2)));
    p("alpha 1");
  },
  hoshi({ p, r, rnd, times, int, pick, alpha }) {
    p("sky NNMML 66");
    // 天の川
    for (const [a, n, w, cols] of [[0.3, 900, 24, "pPv"], [0.5, 420, 13, "vhA"], [1, 120, 18, "wqw"]] as const) {
      alpha(a);
      times(n, () => ((x, c) => r(c, x, 52 - x * 0.42 + (rnd() + rnd() + rnd() - 1.5) * w))(int(0, 119), pick(cols)));
    }
    p("stars 80 62, star 20 12, star 66 34 q, star 40 26, star 108 40, star 84 8 q");
    // ながれ星
    times(26, (i) => p(`alpha ${1 - i / 26}, w ${42 + i} ${6 + i / 2} 1 ${i < 4 ? 2 : 1}`));
    p("alpha 1, star 41 6, hill M 62 5 160 0.15, hill B 68 4 150 0.35 L, grass 60 68 78 M, k 11 48 3 20, k 8 52 3 2, k 14 50 4 2, disc k 12 44 8, disc k 6 49 5, disc k 19 48 5, dash M 10 5 19 38 49 1");
    // ぼうえんきょう
    p("line k 84 62 78 76 2, line k 85 62 90 76 2, line m 85 62 85 74, poly k 73 68 70 63 96 44 101 51, poly w 75 66 73 63 96 46 99 50, poly l 75 66 76 67 99 51 98 49, poly r 92 49 96 46 99 50 95 53, k 68 64 4 4, d 69 65 3 2, kid 54 74 r");
  },
  shima({ p, r }) {
    p("sky SsAu 34, cloud 40 4 2, cloud 4 16 1, disc q 104 10 8, disc y 104 10 6, sky SCc 64 34, poly G 44 35 52 29 62 31 70 35, e 42 35 30 1, dash w 30 0 116 37 60 2 5, hill w 63 2 90 0.1, hill e 65 2 90 0.1 q, dash a 50 0 118 68 78 2, palm 14 76 27 26, palm 106 74 92 24");
    // ハンモック
    const y = (x: number) => 50 + Math.round(11 * Math.sin(((x - 24) / 73) * Math.PI));
    for (let x = 22; x < 98; x++) if (x < 40 || x > 81) r("T", x, y(x) - 1);
    p("kid 60 64 lr 14");
    for (let x = 40; x < 82; x++) p(`k 0 -1 1 7, ${"rwyw"[Math.floor(x / 3) % 4]} 0 0 1 5`, x, y(x));
    p("spr crab 70 72, spr shell 34 73, disc k 92 74 4, disc T 92 74 3, t 90 72 2 1, a 46 75 28 1");
  },
  sabaku({ p, times }) {
    p("sky sAuqQ 46, glow q 28 14 20 0.2, disc q 28 14 9, disc y 28 14 7, hill Q 42 5 100 0.55, poly a 0 56 30 36 48 50 62 56, poly Q 0 56 30 36 26 56, hill a 52 3 130 0.1, poly t 70 60 100 40 120 48 120 60, poly e 60 60 100 40 96 60, hill e 60 3 140 0.5 q, dash a 30 0 110 63 78 4 9");
    // オアシス
    p("palm 78 58 72 34, palm 100 60 105 31, oval G 88 62 24 6, oval S 88 63 21 4, oval s 88 62 19 3, dash w 8 74 98 60 65 2 5");
    for (const x of [64, 69, 108, 104]) p("G 0 60 1 5, g 1 58 1 7, G 2 61 1 4", x);
    times(5, (i) => p(`t 62 ${77 - (i % 2)} 2 1`, i * 8));
    p("spr camel 6 56, k 8 58, k 111 60 7 20, G 112 61 5 19, g 113 61 1 19, k 107 64 5 7, G 108 65 2 5, G 109 68 3 2, h 113 59 3 2, kid 56 75 f");
  },
  koori({ p, r, times, alpha }) {
    p("sky NNNM 56, stars 60 40");
    // オーロラ
    const veil = (y0: number, ph: number, cols: string) =>
      times(120, (x) => {
        const y = y0 + Math.round(6 * Math.sin(x / 15 + ph) + 3 * Math.sin(x / 5 + ph * 2));
        const h = 20 + Math.round(7 * Math.sin(x / 8 + ph));
        times(h, (j) => {
          alpha(0.85 * (j < 4 ? j / 4 : 1 - j / h) * (0.75 + 0.25 * Math.sin(x * 1.3)));
          r(cols[Math.min(cols.length - 1, Math.floor((j / h) * cols.length))], x, y + h - j);
        });
      });
    veil(4, 1.2, "cgsp");
    veil(16, 3.4, "gcSPh");
    // 氷の山・海
    p("alpha 1, poly L 0 56 8 42 18 36 30 48 38 56, poly X 0 56 8 42 18 36 17 56, poly L 78 56 92 34 102 40 112 32 120 40 120 56, poly X 78 56 92 34 94 56, poly X 104 56 112 32 112 56, sea M 55 66 C 36, poly k 42 58 48 51 58 53 64 58, poly u 43 58 48 52 57 54 63 58, poly A 0 80 0 66 22 63 60 66 96 62 120 66 120 80, poly w 0 78 0 67 22 64 60 67 96 63 120 67 120 76 80 79 40 76, dash u 18 0 112 69 77 3 8, A 20 70 8 1, A 27 71 5 1, A 96 73 9 1, kid 36 76, spr penguin 58 64, spr penguin 72 65, spr penguin 86 64, spr chick 99 70, star 16 10, star 104 6, star 60 4");
  },

  /* ── めずらしい ── */
  niji({ p, r, times, alpha, int, pick }) {
    p("sky zXAuj 58, cloud -6 4 2 l X, cloud 26 16 0 x l, alpha 0.2, poly w 112 0 130 0 90 60 70 60, alpha 1");
    // 虹（外がわが赤）
    times(64, (y) =>
      times(120, (x) => {
        const n = Math.floor((96 - Math.hypot(x - 2, y - 66)) / 3);
        alpha(0.6 + Math.min(1, y / 46) * 0.4);
        if (n >= 0 && n < 8) r(DYE[n], x, y);
      }),
    );
    p("alpha 1, hill E 56 3 120 0.6, hill g 62 2 150 0.2 f, grass 70 63 78, petals 22 64 77");
    // 虹の足と、絵の具の いずみ
    for (let y = 48; y < 68; y++) times(8, (n) => r(DYE[n], 2 + Math.sqrt((93 - n * 3) ** 2 - (y - 66) ** 2), y, 3));
    p("oval k 86 69 25 7, oval l 86 69 24 6, oval k 86 69 21 5");
    [...DYE].forEach((c, i) => p(`oval ${c} 86 69 ${20 - i * 2.4} ${Math.max(1, 4 - Math.floor(i / 2))}`));
    times(12, () => p(`${pick(DYE)} 0 0 2 2, w 0 0`, int(64, 108), int(48, 64)));
    p("star 66 54, star 108 50, star 86 44, star 112 62, kid 42 76");
  },
  bampaku({ p, times }) {
    p("sky sAAu 58, cloud 2 30, cloud 98 34, hill E 54 2 100 0.2, hill f 58 1 140 0.6 E, n 0 66 120 14, j 0 67 120 13, dash n 20 0 112 69 78 7 9, petals 12 60 65");
    // 白いテント
    p("poly k 18 44 40 24 43 22 46 24 60 36 74 24 77 22 80 24 102 44, poly w 20 43 42 24 44 24 60 38 60 43, poly w 60 43 60 38 76 24 78 24 100 43, poly l 48 43 44 25 60 38 60 43, poly l 82 43 78 25 100 43, k 43 15 1 8, r 44 15 5 3, k 77 15 1 8, b 78 15 5 3, k 17 43 86 6, w 18 44 84 4");
    times(14, (i) => p(`k 18 48 6 2, ${i % 2 ? "l" : "w"} 19 47 4 2`, i * 6));
    p("X 22 50 76 17, z 22 50 76 3, k 20 49 3 18, w 21 50 1 16, k 58 49 3 18, w 59 50 1 16, k 97 49 3 18, w 98 50 1 16, k 28 58 24 9, w 29 59 22 3, l 29 62 22 4, k 68 58 24 9, w 69 59 22 3, l 69 62 22 4");
    // 色のついた バンダナ（あいだは たるむ ひも）
    const y = (x: number) => 2 + Math.round(6 * Math.sin((x / 119) * Math.PI));
    times(120, (x) => p(`T ${x} ${y(x)}`));
    [...DYE].forEach((c, i) => {
      const x = 8 + i * 15;
      p(`poly k ${x - 8} ${y(x)} ${x + 9} ${y(x)} ${x + 1} ${y(x) + 11} ${x} ${y(x) + 11}, poly ${c} ${x - 6} ${y(x) + 1} ${x + 7} ${y(x) + 1} ${x + 1} ${y(x) + 9} ${x} ${y(x) + 9}`);
      p("w -3 2 2 1, w 2 2 2 1, w 0 5 1 1, T -7 -1 2 2, T 7 -1 2 2", x, y(x));
    });
    p(`dash ${DYE} 40 0 118 18 64 2 2 2, dash ${DYE} 22 0 118 68 78 2, kid 60 78 w`);
  },
  tsuki({ p, times }) {
    // 地球
    p("N 0 0 120 80, stars 90 62, star 60 12, star 108 28 q, disc M 26 22 17, disc b 26 22 15, disc S 24 20 12, disc g 18 16 4, disc g 22 12 3, disc g 30 24 5, disc g 34 18 3, disc g 20 28 3, dash w 9 14 32 10 34 3 7");
    // 月
    p("hill q 58 3 170 0.28 w, hill e 64 2 120 0.5");
    for (const [x, y, w, h] of [[18, 70, 11, 3], [98, 74, 14, 3], [70, 62, 6, 1], [44, 78, 8, 2], [110, 62, 6, 2]]) p(`oval a ${x} ${y} ${w} ${h}, oval t ${x} ${y - 1} ${w - 1} ${h - 1}, oval a ${x} ${y} ${w - 2} ${h - 1}`);
    p("dash a 26 0 118 62 79 1 3, l 8 44 1 22, w 9 45 13 8, l 9 52 13 1, X 11 47 9 1, X 13 49 5 1, spr rabbit 84 54, k 96 60 12 2, T 97 61 10 5, t 97 61 3 5, k 99 66 6 1, w 98 58 8 2");
    // ぴょーん
    times(9, (i) => p(`w ${32 + i * 2} ${66 - 26 * Math.sin((i / 9) * 1.4)}`));
    p("oval t 60 70 8 1, glow L 60 38 15 0.3, kid 60 46 n, star 42 42 q");
  },
  kumo({ p, times }) {
    p("sky sAvi 56, glow q 88 38 26 0.2, disc q 88 38 11");
    times(16, (i) => p(`disc i ${i * 8 - 2} ${50 + (i % 3) * 2} 8`));
    // くじら雲
    p("i 0 52 120 28, oval X 36 26 26 11, oval w 36 25 26 11, oval u 30 31 18 4, w 60 18 8 8, w 66 12 5 9, w 70 9 6 5, w 63 9 5 4, X 60 27 6 2, u 64 22 4 3");
    times(5, (i) => p("X 14 30 1 4", i * 5, i % 2));
    p("k 18 22 2 2, w 19 22, X 12 27 7 1, i 20 26 3 1, w 34 8 2 6, w 31 7 3 2, w 36 6 4 2, w 29 9 2 1, w 40 8 2 1");
    // 雲のお城
    p("w 102 34 14 14, u 112 34 4 14, w 100 28 4 20, w 114 28 4 20, u 117 28 1 20, w 107 24 4 12, X 108 40 3 8, X 101 32 2 3, X 115 32 2 3, r 109 18 1 6, r 110 18 4 2, k 101 23 1 5, b 102 23 3 2, k 115 23 1 5, y 116 23 3 2");
    times(14, (i) => p(`disc u ${i * 10 - 4} ${60 + (i % 2) * 3} 9`));
    p("u 0 62 120 18");
    times(13, (i) => p(`disc w ${i * 10 + 1} ${68 + ((i * 2) % 3) * 2} 9`));
    p("w 0 70 120 10, dash u 10 0 108 70 78 5 12, spr gull 80 12 clkz, spr gull 88 8 clkz, spr gull 94 16 clkz, kid 70 67 n, disc w 60 68 4, disc w 66 69 4, disc w 73 69 4, disc w 79 68 4, oval u 70 74 10 1");
  },
};

const seedOf = (id: string) => [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
/** 絵はがきを描く（120 × 80。拡大は、呼ぶ側で） */
export function drawCard(ctx: Ctx, id: string, item: ItemId, look: Look) {
  SCENES[id]?.(brush(ctx, seedOf(id), item, look));
}

/* ───── しろの家 ───── */

/** 家の場面の大きさ（ドット） */
export const [HOME_W, HOME_H] = [120, 70];
/** しろの家。sky は 朝 0・昼 1・夕方 2・夜 3、month は 1〜12（冬は 雪・春は さくら・秋は もみじ）、away は おでかけ中（足あとと、くらい まど） */
export function drawHome(ctx: Ctx, sky: number, month: number, away: boolean) {
  const look: Look = { wear: {}, tint: {} };
  const [snow, night] = [month === 12 || month < 3, sky === 3];
  const leaf = snow ? "x w X" : month < 5 ? "h i H" : month === 10 || month === 11 ? "o y O" : "G g F";
  const b = brush(ctx, 11, "none", look);
  b.p(`sky ${["AuiQ", "sAu", "PHhoQ", "NNML"][sky]} 50`);
  b.p(["disc q 84 41 11, disc y 84 41 9, cloud 2 8 0 w i, cloud 96 14 1 w i", "disc q 104 12 9, disc y 104 12 7, cloud 60 6 2, cloud 2 4 1", "glow q 100 43 22, disc y 100 43 9, disc q 100 43 7", "stars 46 40, disc q 100 14 7, disc N 103 12 6, star 72 8, star 12 14 q"][sky]);
  // 地面と家（別の紙に描いて、夕方・夜は くらくしてから 重ねる）
  const cv = Object.assign(document.createElement("canvas"), { width: HOME_W, height: HOME_H });
  const ground = cv.getContext("2d");
  if (!ground) return;
  ground.translate(0, 4);
  const { p, times } = brush(ground, 12, "none", look);
  p(snow ? "hill X 42 4 110 0.45, hill x 47 5 190 0.06 w, poly l 34 51 47 51 66 55 120 59 120 65 62 62 36 56" : "hill E 42 4 110 0.45, hill g 47 5 190 0.06 f, poly e 34 51 47 51 66 55 120 59 120 65 62 62 36 56");
  p(`tree 109 55 9 ${leaf}, tree 5 50 7 ${leaf}, ${snow ? "dash X 20 50 116 49 64 2 4, spr snowman 82 41" : "grass 26 49 64, petals 10 56 64"}`);
  p("k 37 4 8 12, R 38 5 6 11, r 38 5 4 11, k 36 3 10 3, e 37 4 8 1, k 14 27 36 26, j 15 27 34 25, n 43 27 6 25, l 15 50 34 2, poly k 8 29 21 10 43 10 56 29, poly R 10 28 22 11 42 11 54 28, poly r 10 28 22 11 36 11 34 28");
  times(3, (i) => p(`R ${19 - i * 4} ${16 + i * 4} ${27 + i * 7} 1`));
  if (snow) p("poly w 14 23 21 11 43 11 50 23 46 20 42 23 37 18 32 22 27 17 22 22 18 19, w 36 2 10 2");
  times(8, (i) => p(`${DYE[i]} 15 29 3 1, ${DYE[i]} 16 30 1 1`, i * 4 + (i > 6 ? 1 : 0)));
  p("k 34 35 11 18, T 35 36 9 17, t 35 36 9 1, q 37 38 5 5, k 39 38 1 5, y 42 46 1 2, k 18 34 12 11, S 19 35 10 9, w 23 35 2 9, w 19 39 10 1, k 67 44 10 7, r 68 45 8 5, R 68 49 8 1, k 71 51 2 6, w 69 46 4 2");
  if (away) times(9, (i) => p(`${snow ? "z" : "t"} 0 1 2 1, ${snow ? "z" : "t"} 1 0 2 1`, 54 + i * 8, 53 + Math.round(i * 0.8) + (i % 2) * 3));
  ground.globalCompositeOperation = "source-atop";
  p(`alpha ${[0, 0, 0.18, 0.52][sky]}, ${night ? "M" : "P"} 0 -4 120 70, alpha 1`);
  if (night && !away) p("y 19 35 10 9, q 23 35 2 9, q 19 39 10 1, y 37 38 5 5, k 39 38 1 5, glow y 24 39 14 0.16, glow y 39 41 9 0.1");
  ground.globalCompositeOperation = "source-over";
  if (!away) p("alpha 0.75, disc w 42 1 2, disc w 45 -2 2, alpha 1");
  ctx.drawImage(cv, 0, 0);
}

/* ───── 小さな絵を CSS の背景に ───── */

const icons = new Map<Rows, string>();
/** 1 文字 1 マスの絵を、CSS の background-image に（SVG の data URI。画面の部品を ふやさないため） */
export function iconOf(art: Rows): string {
  const hit = icons.get(art);
  if (hit) return hit;
  const by = new Map<string, string>();
  art.forEach((row, y) => [...row].forEach((c, x) => c !== "." && by.set(c, `${by.get(c) ?? ""}M${x} ${y}h1v1h-1z`)));
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${art[0].length} ${art.length}' shape-rendering='crispEdges'>${[...by].map(([c, d]) => `<path fill='${COLORS[c]}' d='${d}'/>`).join("")}</svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  icons.set(art, url);
  return url;
}
/** ふうとう */
export const ENVELOPE: Rows = ["kkkkkkkkkkkkkkkkkkkkkk", "krwbwrwbwrwbwrwbwrwbwk", "kkkwwwwwwwwwwwwwwwwkkk", "kwwkkwwwwwwwwwwwwkkwwk", "kbwwwkkwwwwwwwwkkwwwrk", "kwwwwwwkkwwwwkkwwwwwwk", "krwwwwwwwkkkkwwwwwwwbk", "kwwwwwwwwGggGwwwwwwwwk", "kbwwwwwwwGggGwwwwwwwrk", "kwwwwwwwwwGGwwwwwwwwwk", "krwwwwwwwwwwwwwwwwwwbk", "kwwwwwwwwwwwwwwwwwwwwk", "kbwrwbwrwbwrwbwrwbwrwk", "kkkkkkkkkkkkkkkkkkkkkk"];
