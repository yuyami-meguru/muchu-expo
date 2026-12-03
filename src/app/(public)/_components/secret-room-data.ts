/*
 * しろのおへや（secret-room.tsx）の、家具の一覧・ドット絵・おける所のきまり・記録。v0.44.0（2026-12-03 ユーザー「14 周目も足す」）。
 * - へやは よこ 13 × たて 10 ます（上の 6 だんが かべ、下の 4 だんが ゆか）。1 ますは 8 × 8 のドット
 * - 物の絵（art）は、下から順に重ねる。文は四角のならび（"色 x y 幅 高さ"を「,」でつなぐ。幅・高さがなければ 1）、[x, y, 行] は 1 文字 1 マスの絵
 * - kind：paper かべがみ・ground ゆか（どちらも絵は、しきつめる 1 まい）・wall かべに かける・rug ゆかに しく・floor ゆかに おく
 * - 使うます（w × h）：wall は絵の分、rug・floor は ゆかの上（h は奥ゆき）。floor の絵は、使うますの下のはしから上へ はみ出す（手前の物が、うしろの物を かくす）
 * - 記録（その端末の localStorage の muchu-room）：{ v: 1, own: [買った物], wall: かべがみ, floor: ゆか, items: [{ id, x, y, f }] }（x・y は使うますの左上・f は左右をかえたら 1）。
 *   ねだん 0 の物は、はじめから もっている（own には入れない）。読むときに、知らない物・もっていない物・おけない所・重なった物（あとの方）は捨てる
 */
import { useSyncExternalStore } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import type { Paths } from "./secret-shiro";

type Rows = readonly string[];
type Layer = string | readonly [x: number, y: number, rows: Rows];

/** ドット絵の色（sprites.tsx の PAL と同じ文字。ほかは、ここで足した色） */
const PAL: Record<string, string> = {
  k: "#1f2547", w: "#ffffff", c: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", g: "#5fbe85", G: "#2f8f57", o: "#f39a2b", O: "#c76a12",
  r: "#e2453c", R: "#a82a24", y: "#f7d03a", Y: "#c99b14", b: "#3b5cc4", B: "#25398a", t: "#c99a52", T: "#8a5a22", p: "#8e7cf0", P: "#5f4ed0",
  s: "#7fd0f5", S: "#45a5d6", h: "#ee82b4", H: "#c4568f", e: "#f6e2b8", a: "#e2b878", u: "#d8f0fc", j: "#fbfaf6", n: "#ebe7da", i: "#fbdcea",
  A: "#b5e2fb", 1: "#d7edfb", 2: "#fff8e6", 3: "#2b3a7e", 4: "#3a4b98", 5: "#edcd9b", 6: "#d3a866", 7: "#cbd79b", 8: "#b6c584", 9: "#9bdbab", 0: "#7fc9d8",
};
const DYE = "roygsbph";

export type Kind = "paper" | "ground" | "wall" | "rug" | "floor";
export type CatId = "kabe" | "yuka" | "kagu" | "kazari" | "big";
export type Goods = {
  id: string;
  cat: CatId;
  kind: Kind;
  /** 名前（「|」は、折り返してよい所） */
  name: string;
  /** ねだん（0 は、はじめから もっている） */
  price: number;
  /** 使うます（よこ・たて） */
  w: number;
  h: number;
  art: readonly Layer[];
  /** しろが 休む所：絵の左からのドット・下からのドット・ひとこと・sit すわる（足を かくす）／stand 立つ／back 物のうしろに立つ */
  seat?: readonly [x: number, up: number, say: string, how: "sit" | "stand" | "back"];
};

const G = (cat: CatId, kind: Kind, id: string, name: string, price: number, w: number, h: number, art: readonly Layer[], seat?: Goods["seat"]): Goods => ({ id, cat, kind, name, price, w, h, art, seat });

/** 白いバンダナ（ひし形に広げた形。内側に点線） */
const cloth = (n: number): Rows => {
  const c = (n - 1) / 2;
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => ((d) => (d > c ? "." : d === c ? "k" : d === c - 3 ? (x % 2 ? "l" : "w") : d === 2 || d === 0 ? "s" : d === c - 6 && x % 4 === 1 ? "l" : "w"))(Math.abs(x - c) + Math.abs(y - c))).join(""));
};
const STAR: Rows = [".....y.....", "....yyy....", "....yyy....", "yyyywyyyyyy", ".yywyyyyyy.", "..yyyyyyy..", "..yyyyyyy..", ".yyyy.yyyy.", ".yy.....yy."];
/** まん中が cx の三角のならび（1 だんずつの幅） */
const tiers = (cx: number, y: number, half: readonly number[]) => half.map((n, i) => `k ${cx - n - 1} ${y + i} ${2 * n + 3}, g ${cx - n} ${y + i} ${2 * n + 1}, G ${cx + Math.ceil(n / 3)} ${y + i} ${n - Math.ceil(n / 3) + 1}`).join();

export const GOODS: readonly Goods[] = [
  /* ── かべ ── */
  G("kabe", "paper", "paper", "まっしろな|かべ", 0, 0, 0, ["j 0 0 8 8, n 3 3 2 2"]),
  G("kabe", "paper", "stripe", "しましまの|かべ", 5, 0, 0, ["w 0 0 8 8, 1 4 0 4 8"]),
  G("kabe", "paper", "dots", "水玉の|かべ", 10, 0, 0, ["2 0 0 52 24", [...DYE].map((c, i) => [c, (i % 4) * 13 + (i > 3 ? 8 : 2), i > 3 ? 15 : 3]).map(([c, x, y]) => `${c} ${+x + 1} ${y} 2 4, ${c} ${x} ${+y + 1} 4 2`).join()]),
  G("kabe", "paper", "night", "星空の|かべ", 16, 0, 0, ["3 0 0 52 48, 4 0 32 52 16, y 6 5, w 20 10, w 34 4, w 45 14, w 4 16, y 28 27, w 48 30, w 4 37, y 19 40, w 38 38, w 25 18, w 31 44, w 10 29, y 14 2, w 26 6, y 40 20 1 3, y 39 21 3 1, y 11 10 1 3, y 10 11 3 1, w 33 13, y 47 3, w 17 24, w 35 31"]),
  G("kabe", "wall", "bandana", "白い|バンダナ", 0, 3, 3, [[0, 1, cloth(23)], [9, 0, [".kkk.", "krwrk", "krrRk", ".kkk."]]]),
  G("kabe", "wall", "poster", "しろの|ポスター", 4, 2, 3, ["k 0 0 15 20, y 1 1 13 18, Y 1 18 13 1, r 1 1 2 2, r 12 1 2 2, r 1 16 2 2, r 12 16 2 2", [2, 3, [".kkkkkkkkk.", "kwwwwwwwwwk", "kwwwwwwwwwk", ".kkkkkkkkk.", ".kwwwwwwwk.", ".kwwkwwkwk.", ".kwwkwwkwk.", ".kwwwwwwwk.", ".kwwwkkwwk.", ".kwwwwwwwk.", ".kkkkkkkkk."]], "r 4 16 1 1, o 6 16, b 8 16, p 10 16"]),
  G("kabe", "wall", "garland", "はた|かざり", 8, 7, 1, ["m 0 0 56 1", [...DYE].map((c, i) => `k ${i * 7} 1 6 2, k ${i * 7 + 1} 3 4 2, k ${i * 7 + 2} 5 2, ${c} ${i * 7 + 1} 1 4 2, ${c} ${i * 7 + 2} 3 2 2`).join()]),
  G("kabe", "wall", "clock", "かけ|時計", 8, 2, 2, [[0, 0, ["....kkkkkkk....", "..kkoooooookk..", ".koowwwwwwwook.", ".kowwwwkwwwwok.", "kowwwwwwwwwwwok", "kowwwwwwwwwwwok", "kowwwwwwwwwwwok", "kowkwwwwwwwkwok", "kowwwwwwwwwwwok", "kowwwwwwwwwwwok", "kowwwwwwwwwwwok", ".kowwwwkwwwwok.", ".koowwwwwwwook.", "..kkoooooookk..", "....kkkkkkk...."]]]),
  G("kabe", "wall", "oshibana", "押し花の|がく", 12, 2, 2, ["k 0 0 15 15, t 1 1 13 13, T 1 13 13 1, T 13 1 1 13, k 2 2 11 11, j 3 3 9 9", [3, 3, [".h.......", "hyh..p...", ".h..pyp..", ".G...p.r.", ".G.g.GryR", ".Gg..G.r.", "..G.G.G..", "...GGG...", "....G...."]]]),
  /* ── ゆか ── */
  G("yuka", "ground", "wood", "木の|ゆか", 0, 0, 0, ["5 0 0 52 16, 6 0 7 52 1, 6 0 15 52 1, 6 17 0 1 7, 6 43 8 1 7"]),
  G("yuka", "ground", "tatami", "たたみ", 6, 0, 0, ["7 0 0 52 16, 8 0 3 52 1, 8 0 6 52 1, 8 0 9 52 1, 8 0 12 52 1, G 0 0 52 1, G 0 15 52 1, 8 25 1 2 14"]),
  G("yuka", "ground", "tile", "チェックの|ゆか", 10, 0, 0, ["w 0 0 16 16, s 0 0 8 8, s 8 8 8 8, u 1 1 6 6, u 9 9 6 6"]),
  G("yuka", "ground", "grass", "しばふ", 12, 0, 0, ["9 0 0 52 16, g 4 3 1 2, g 6 2 1 3, g 8 3 1 2, g 30 10 1 2, g 32 9 1 3, g 34 10 1 2, g 43 4 1 2, g 45 3 1 3, w 18 5 3 1, w 19 4 1 3, y 19 5, h 12 12 3 1, h 13 11 1 3, y 13 12, g 22 13 1 2, g 24 12 1 3"]),
  G("yuka", "rug", "rug", "まるい|ラグ", 0, 6, 2, ["k 12 0 24 14, k 7 1 34 12, k 4 2 40 10, k 2 3 44 8, k 1 4 46 6, k 0 5 48 4, w 12 1 24 12, w 7 2 34 10, w 4 3 40 8, w 2 4 44 6, w 1 5 46 4, s 13 3 22 1, s 9 4 4 1, s 35 4 4 1, s 6 5 3 1, s 39 5 3 1, s 4 6 2 2, s 42 6 2 2, s 6 8 3 1, s 39 8 3 1, s 9 9 4 1, s 35 9 4 1, s 13 10 22 1, l 12 12 24 1, l 7 11 5 1, l 36 11 5 1"]),
  G("yuka", "rug", "rainbow", "にじいろ|ラグ", 14, 6, 2, ["k 0 0 48 15, j 1 1 46 13", [...DYE].map((c, i) => `${c} ${4 + i * 5} 1 5 13`).join(), "l 1 2 2 1, l 1 5 2 1, l 1 8 2 1, l 1 11 2 1, l 45 2 2 1, l 45 5 2 1, l 45 8 2 1, l 45 11 2 1"]),
  /* ── かぐ ── */
  G("kagu", "floor", "bed", "ベッド", 0, 4, 2, ["k 4 9 24 7, w 5 10 22 3, l 5 12 22 1, t 5 14 22 1", "k 0 0 5 18, t 1 1 3 16, T 3 1 1 16, k 27 6 5 12, t 28 7 3 10, T 30 7 1 10", "k 5 6 9 5, w 6 7 7 3, l 6 9 7 1", "k 12 7 16 7, s 13 8 14 5, S 13 12 14 1, w 13 8 3 5, l 13 12 3 1, u 19 9, u 23 10, u 21 11, u 25 9"], [11, 11, "ふかふか", "sit"]),
  G("kagu", "floor", "chair", "いす", 4, 2, 1, ["k 0 0 4 19, t 1 1 2 17, T 2 1 1 17, k 9 11 3 8, t 10 12 1 6, k 0 9 13 4, r 1 10 11 2, R 1 11 11 1"], [-1, 10, "よいしょ", "sit"]),
  G("kagu", "floor", "desk", "つくえ", 8, 4, 1, ["k 1 11 4 10, T 2 12 2 8, k 19 11 12 10, a 20 12 10 3, a 20 16 10 4, T 20 15 10 1, y 24 13 2 1, y 24 18 2 1, k 0 8 32 4, a 1 9 30 2, t 1 10 30 1", "k 3 5 10 4, r 4 6 8 1, w 4 7 8 1, b 4 8 8 1", [17, 0, ["..r...b", ".kr.y.b", ".kr.yb.", "..r.yb.", ".kkkkkk", ".kssssk", ".kssssk", ".kssssk"]]]),
  G("kagu", "floor", "shelf", "本だな", 12, 3, 1, ["k 0 0 22 29, t 1 1 20 27, T 3 3 16 7, T 3 12 16 7, T 3 21 16 6", "r 3 4 2 6, b 5 3 2 7, y 7 5 3 5, g 10 4 2 6, p 12 5 2 5, w 14 4 2 6, h 16 6 3 4", "s 3 13 3 6, o 6 14 2 5, G 8 13 2 6, w 10 15 4 4, r 11 16 2 2, B 14 13 2 6, y 16 14 2 5", "p 3 22 2 5, r 5 23 2 4, w 7 22 2 5, k 10 22 5 5, y 11 23 3 3, O 11 25 3 1, b 16 22 3 5, B 16 24 3 1"]),
  G("kagu", "floor", "lamp", "ランプ", 10, 2, 1, [[0, 0, ["....kkkkkk....", "...kyyyyyyk...", "...kwyyyyyk...", "..kywyyyyyyk..", "..kywyyyyyOk..", ".kyywyyyyyyOk.", ".kyyyyyyyyyOk.", "kyyyyyyyyyyyOk", "kOOOOOOOOOOOOk", "kkkkkkkkkkkkkk"]], "k 5 10 4 15, m 6 10 2 15, d 7 10 1 15, k 2 24 10 5, d 3 25 8 3, m 3 25 8 1"]),
  G("kagu", "floor", "kotatsu", "こたつ", 20, 5, 2, [[0, 5, ["....kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk....", "...kaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaak...", "...kttttttttttttttttttttttttttttttttk...", "...kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk...", "..kRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRk..", "..krrryrrrrrryrrrrrryrrrrrryrrrrrryrrk..", "..krryyyrrrryyyrrrryyyrrrryyyrrrryyyrk..", ".krrrryrrrrrryrrrrrryrrrrrryrrrrrryrrrk.", ".krrRrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrk.", ".krrrrrrrrwrrrrrrwrrrrrrwrrrrrrwrrrrRrk.", "krrrrrrrrwwwrrrrwwwrrrrwwwrrrrwwwrrrRrrk", "krrRrrrrrrwrrrrrrwrrrrrrwrrrrrrwrrrrrrrk", "kwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwk", ".kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk."]], [15, 0, ["...kGkkGk...", "..kookoook..", ".koowoowook.", ".kttttttttk.", "..kTTTTTTk.."]]], [21, 9, "ぬくぬく", "back"]),
  /* ── かざり ── */
  G("kazari", "floor", "plant", "はちうえ", 0, 2, 1, [[0, 0, ["......kk......", ".kk..kGgk..kk.", "kGgkkGggkkkggk", "kGggkGgkkggGk.", ".kGggkgkgggk..", "..kGgGkgggkkk.", "kkkkGgkgGkgggk", "kgggkGkGkgggGk", "kGgggkkkggGkk.", ".kkGggkgGkk...", "...kkGkGk.....", ".....kkk......", "...kkkkkkkk...", "..koooooooOk..", "..kkkkkkkkkk..", "...kooooOOk...", "...kowooOOk...", "...kowooOOk...", "....kooOOk....", "....kkkkkk...."]]]),
  G("kazari", "floor", "balloon", "ふうせん", 5, 2, 1, [[0, 0, ["......kkkk......", ".....krrrrk.....", "....krwrrrrk....", "....krwrrrrk....", ".kkkkrrrrrrkkkk.", "ksssskrrrRkyyyyk", "kswsskrrRRkywyyk", "kswsskkRRkkywyyk", "ksssSk.kk.kyyyYk", ".ksSk..m...kyYk.", "..kk...m....kk..", "...m...m...m....", "...m...m...m....", "....m..m..m.....", "....m..m..m.....", ".....m.m.m......", ".....m.m.m......", "......mmm.......", ".......m........", ".......m........", ".......m........", ".......m........", ".......m........", ".....kkkkk......", "....kpwppPk.....", "....kppppPk.....", "....kkkkkkk....."]]]),
  G("kazari", "floor", "tea", "大茶会の|ゆのみ", 8, 3, 1, ["k 2 14 4 5, T 3 14 2 4, k 18 14 4 5, T 19 14 2 4, k 0 11 24 4, a 1 12 22 1, t 1 13 22 1", [0, 0, ["..l..l...", "...l..l..", "..l..l...", ".kkkkkkk.", "kkgggggkk", "kekkkkkak", "keeeeeeak", "kbbbbbbBk", "keeeeeaak", ".keeeeak.", "..kkkkk.."]], [10, 4, [".kkk.kkk.kkk..", "kihhkwwwkgggk.", "khhhkwwlkggGkT", "khhHkwllkgGGk.", ".kkk.kkk.kkk..", "kwwwwwwwwwwwk.", ".kkkkkkkkkkk.."]]]),
  G("kazari", "floor", "mic", "ステージ|マイク", 8, 2, 1, [[0, 0, ["...kkkkk...", "..kmlmlmk..", "..klmlmlk..", "..kmlmlmk..", "..klmlmlk..", "...kkkkk...", "...kdrdk...", "....kdk....", "....kkk...."]], "k 4 9 3 14, m 5 9 1 14, k 1 22 9 4, d 2 23 7 2, m 2 23 7 1"]),
  G("kazari", "floor", "paint", "えのぐ|セット", 10, 3, 1, ["k 9 0 4 4, T 10 1 2 3, k 1 2 20 15, j 2 3 18 13, n 2 15 18 1", [3, 4, ["..rr.......yy...", ".rrrr..oo.yyyy..", "..rr..oooo.yy...", ".......oo.......", "..gg.......sss..", ".ggggg.bb.sssss.", "..ggg.bbbb.sss..", ".......bb.......", ".ppp........hh..", "..ppp.....hhhh.."]], "k 2 17 3 4, T 3 17 1 4, k 1 21 3 4, T 2 21 1 4, k 0 25 3 3, T 1 25 1 2, k 17 17 3 4, T 18 17 1 4, k 18 21 3 4, T 19 21 1 4, k 19 25 3 3, T 20 25 1 2, k 0 17 22 3, t 1 18 20 1", [7, 21, ["..kkkkk..", ".kyaarak.", "kaabaaagk", "kahaakkak", ".kkkkkkk."]]]),
  G("kazari", "floor", "globe", "ちきゅうぎ", 12, 2, 1, [[0, 0, ["....kkkkk.....", "..kkssgggkk.k.", ".kssssggggskOk", ".kgsssggsssk.k", "kggggsssssssk.", "kggggsssggssk.", "ksggssssgggsk.", "kssgssssggSsk.", "ksssgsssgSSsk.", ".kssgssssSSkk.", ".kOsssssSSkOk.", "..kkkSSSkkOk..", ".kOOkkkkkOOk..", "..kkOOOOOkk...", "....kkOkk.....", ".....kOk......", "....kkOkk.....", "..kkTTTTTkk...", ".kTTTTTTTTTk..", ".kkkkkkkkkkk.."]]]),
  G("kazari", "floor", "guitar", "ギター", 15, 2, 1, [[0, 0, ["...kkkkk...", "..kTkTkTk..", "...kTTTk...", "..kTkTkTk..", "...kkkkk...", "....ktk....", "....kTk....", "....ktk....", "....kTk....", "....ktk....", "....kTk....", "....ktk....", "..kkktkkk..", ".kootktook.", "kooottttook", "koookkkkook", ".kookkkkok.", ".kookkkkok.", "kooookkoook", "kooooooooOk", "koooTTTooOk", "kooooooooOk", ".kooooooOk.", "..kkkkkkk..", ".k.......k.", "kk.......kk"]]]),
  G("kazari", "floor", "tank", "金魚の|水そう", 18, 3, 1, ["k 1 15 22 10, t 2 16 20 8, T 2 22 20 2, k 11 17 2 7, T 5 18 4 1, T 15 18 4 1", "k 0 0 24 16, u 1 1 22 14, w 2 2 1 9, w 4 2 1 5, 0 1 4 22 9, u 2 4 1 7, e 1 13 22 2, a 4 14 3 1, a 13 14 4 1", [3, 4, ["...........w......", ".......oo.........", "o..oooookoo..w....", "oooooooooooo......", "o..oooooo.....r...", "......oo.....rr.rr", "G...........rkrrrr", "gG.......G...rrr.r", ".g..G...Gg.....r..", "gG.gG....g........"]]]),
  G("kazari", "floor", "trophy", "トロフィー", 30, 2, 1, [[0, 0, SPRITES.trophy], "k 0 13 14 14, l 1 14 12 12, m 1 24 12 2, w 1 14 12 1, k 3 16 8 6, y 4 17 6 4, O 4 20 6 1"]),
  /* ── 大きなもの ── */
  G("big", "floor", "tree", "ツリー", 24, 3, 1, [tiers(12, 5, [0, 1, 2, 3, 4, 2, 3, 4, 5, 6, 7, 4, 5, 6, 7, 8, 9, 10]), "k 1 23 23 1, k 10 24 5 5, T 11 24 3 4, k 7 27 11 8, r 8 28 9 6, R 14 28 3 6, w 8 29 9 1", [8, 0, ["....k....", "...kyk...", "kkkkykkkk", "kyyywyyyk", ".kyywyyk.", ".kyyyyyk.", ".kykkkyk.", ".kk...kk."]], "r 10 10 2 2, y 13 13 2 2, s 8 14 2 2, h 11 17 2 2, o 16 19 2 2, b 5 20 2 2, y 10 21 2 2, r 14 16 2 2, w 6 17 2 1, w 17 21 3 1, w 9 12 2 1"]),
  G("big", "floor", "piano", "ピアノ", 26, 4, 1, ["k 0 0 30 24, d 1 1 28 22, m 1 1 28 1, k 1 8 28 1, k 0 11 30 5, w 1 12 28 3, l 1 14 28 1, k 3 12 1 2, k 5 12 1 2, k 9 12 1 2, k 11 12 1 2, k 13 12 1 2, k 17 12 1 2, k 19 12 1 2, k 23 12 1 2, k 25 12 1 2, k 27 12 1 2", "k 9 3 12 6, j 10 4 5 4, j 16 4 4 4, l 11 5 3 1, l 11 7 3 1, l 16 5 3 1, l 16 7 3 1", "y 13 21 1 2, y 16 21 1 2, k 4 16 22 1"]),
  G("big", "floor", "tent", "おまつりの|テント", 32, 5, 2, [Array.from({ length: 11 }, (_, i) => [i, Math.round(i * 1.7)]).map(([i, n]) => `k ${17 - n} ${4 + i} ${6 + 2 * n}, ` + Array.from({ length: 4 + 2 * n }, (_, x) => `${Math.floor(((x - 1.5 - n) / (2 + n)) * 2.5 + 10.5) % 2 ? "r" : "w"} ${18 - n + x} ${4 + i}`).join()).join(), "k 2 15 3 22, m 3 15 1 22, k 35 15 3 22, m 36 15 1 22", "k 0 14 40 5", Array.from({ length: 8 }, (_, i) => `${i % 2 ? "w" : "r"} ${i * 5 + (i ? 0 : 1)} 14 ${i % 7 ? 5 : 4} 3, ${i % 2 ? "w" : "r"} ${i * 5 + 1} 17 3 1`).join(), [17, 0, [".kkkk.", "kyyyyk", "kyyYYk", "kkkkkk", ".krwk."]], "k 0 25 40 12, y 1 26 38 2, k 1 28 38 1, b 1 29 38 7, B 1 34 38 2, w 4 30 3 3, w 12 30 3 3, w 25 30 3 3, w 33 30 3 3", [15, 28, ["kkkkkkkkk", "kwwwwwwwk", "kwrrwrrwk", "kwrrrrrwk", "kwwrrrwwk", "kwwwrwwwk", "kkkkkkkkk"]], [6, 19, ["krrk.krrk.", "krwrkkrwrk", "krrrkkrrrk", ".krk..krk.", "..T....T..", "..T....T.."]], [23, 20, [".kk..kk..k", "kookkookko", "kOokkOokkO", "keeeeeeeee", ".kkkkkkkkk"]], [33, 20, ["k.", "ok", "ok", "ek", "k."]]], [9, 5, "いらっしゃい", "back"]),
  G("big", "floor", "stage", "小さな|ステージ", 50, 6, 2, ["k 0 0 48 36, 3 1 4 46 22, d 1 1 46 3, y 5 2 2 1, y 14 2 2 1, y 23 2 2 1, y 32 2 2 1, y 41 2 2 1", "r 1 4 8 22, R 3 4 1 22, R 6 4 1 22, k 9 4 1 22, r 39 4 8 22, R 41 4 1 22, R 44 4 1 22, k 38 4 1 22, r 1 4 46 3, R 1 6 46 1, k 1 7 46 1", [18, 11, STAR], "w 14 11, w 33 12, w 12 18, w 35 18, w 17 21, w 31 21", "k 0 26 48 10, t 1 27 46 2, T 1 30 46 5, k 1 29 46 1, a 1 27 46 1", [...DYE].map((c, i) => `${c} ${2 + i * 6} 31 2 2`).join(), "k 18 29 12 7, t 19 30 10 2, t 19 33 10 2, T 19 32 10 1"], [15, 10, "♪", "stand"]),
];

const BY_ID: ReadonlyMap<string, Goods> = new Map(GOODS.map((g) => [g.id, g]));
export const goodsOf = (id: string | undefined) => (id === undefined ? undefined : BY_ID.get(id));
/** 「|」をとった名前 */
export const nameOf = (g: Goods) => g.name.replace(/\|/g, "");

/* ───── へやの広さと、絵の組み立て ───── */

/** ます・かべの だん・1 ますのドット */
export const [COLS, ROWS, WALL, CELL] = [13, 10, 6, 8];
export const [W, H] = [COLS * CELL, ROWS * CELL];
/** まどの ます（かべの物は かけられない） */
const WINDOW = { x: 5, y: 1, w: 4, h: 3 };

type Grid = readonly (readonly string[])[];
export type Art = { w: number; h: number; paths: Paths; grid: Grid };

/** 重ねる四角（[色, x, y, 幅, 高さ]）を、下から順に */
function* rectsOf(layers: readonly Layer[]): Generator<readonly [c: string, x: number, y: number, w: number, h: number]> {
  for (const l of layers) {
    if (typeof l !== "string") for (const [j, row] of l[2].entries()) for (const [i, c] of [...row].entries()) if (c !== ".") yield [c, l[0] + i, l[1] + j, 1, 1];
    if (typeof l === "string")
      for (const one of l.split(",")) {
        const [c, ...n] = one.trim().split(" ");
        const [x, y, w = 1, h = 1] = n.map(Number);
        yield [c, x, y, w, h];
      }
  }
}
/** 重ねた絵を、マスの表に（はじめに、下の絵 base を写す） */
function paint(w: number, h: number, layers: readonly Layer[], base?: (x: number, y: number) => string): string[][] {
  const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => base?.(x, y) ?? ""));
  for (const [c, x, y, rw, rh] of rectsOf(layers)) for (let j = y; j < Math.min(h, y + rh); j++) g[j].fill(c, x, Math.min(w, x + rw));
  return g;
}
/** マスの表を、色ごとの線（path）にまとめる（同じ色の四角を、なるべく大きく） */
function pathsOf(g: Grid): Paths {
  const used = g.map((r) => r.map(() => false));
  const by = new Map<string, string>();
  g.forEach((row, y) =>
    row.forEach((c, x) => {
      if (!c || used[y][x]) return;
      const same = (i: number, j: number) => g[j]?.[i] === c && !used[j][i];
      let [n, m] = [1, 1];
      while (same(x + n, y)) n++;
      const full = (j: number) => {
        for (let i = x; i < x + n; i++) if (!same(i, j)) return false;
        return true;
      };
      while (full(y + m)) m++;
      for (let j = y; j < y + m; j++) used[j].fill(true, x, x + n);
      by.set(PAL[c], `${by.get(PAL[c]) ?? ""}M${x} ${y}h${n}v${m}h-${n}z`);
    }),
  );
  return [...by].map(([fill, d]) => ({ fill, d }));
}
/** 1 回だけ組み立てて、使い回す */
const memo = new Map<string, unknown>();
function once<T>(key: string, make: () => T): T {
  if (!memo.has(key)) memo.set(key, make());
  return memo.get(key) as T;
}
/** 物の絵（かべがみ・ゆかは、しきつめる 1 まい） */
export const artOf = (g: Goods): Art =>
  once(g.id, () => {
    const all = [...rectsOf(g.art)];
    const [w, h] = [Math.max(...all.map((r) => r[1] + r[3])), Math.max(...all.map((r) => r[2] + r[4]))];
    const grid = paint(w, h, g.art);
    return { w, h, paths: pathsOf(grid), grid };
  });
/** しきつめた絵の、そのマスの色 */
const tileAt = (g: Goods | undefined, x: number, y: number) => {
  const t = g && artOf(g);
  return t ? t.grid[y % t.h][x % t.w] : "";
};
/** かべがみ・ゆかの、小さな見本 */
export const sheetOf = (g: Goods, w: number, h: number): Paths => once(`${g.id}${w}x${h}`, () => pathsOf(paint(w, h, [], (x, y) => tileAt(g, x, y))));

/* ───── へやの地（かべ・ゆか・まど・やね） ───── */

/** 時刻（月 × 1440 ＋ 分）から：空のようす（朝・昼・夕方・夜）・冬（雪）・ねる時間・夜 */
export function timeOf(key: number) {
  const [mo, min] = [Math.floor(key / 1440), key % 1440];
  const h = min / 60;
  return { min, sky: h >= 5 && h < 8 ? 0 : h >= 8 && h < 16 ? 1 : h >= 16 && h < 19 ? 2 : 3, snow: mo === 11 || mo < 2, late: h >= 21 || h < 5, night: h >= 19 || h < 5 };
}
export type Time = ReturnType<typeof timeOf>;

/** まどの外（28 × 20）。空の 3 つの色と、お日さま・雲・月と星 */
const SKIES: readonly (readonly Layer[])[] = [
  ["A 0 0 28 8, e 0 8 28 6, i 0 14 28 6, y 9 12 6 6, y 8 13 8 4, w 7 4 5 1, w 8 3 2 1, w 17 6 4 1"],
  ["s 0 0 28 9, A 0 9 28 11, y 16 2 4 4, w 7 7 5 2, w 8 6 3 1, w 15 10 6 2, w 17 9 3 1"],
  ["p 0 0 28 6, h 0 6 28 5, o 0 11 28 9, y 10 11 7 5, y 11 10 5 7, i 7 4 4 1, i 17 7 5 1"],
  ["3 0 0 28 20, 4 0 13 28 7, w 7 4, w 12 7, w 10 2, w 15 13, w 22 11, y 9 11", [15, 1, ["..yy..", ".yy...", "yyy...", "yyy..y", ".yyyyy", "..yyy."]]],
];
/** カーテン（j だんめの幅。結んだ所は赤）。右は左右をかえた形 */
const CURTAINS = Array.from({ length: 22 }, (_, j) => [j, j < 12 ? 7 - Math.floor(j / 3) : j < 14 ? 3 : 4])
  .flatMap(([j, n]) => [0, 1].flatMap((s) => Array.from({ length: n + 1 }, (_, i) => `${i === n ? "k" : j === 12 || j === 13 ? "r" : i % 3 === 2 ? "Y" : "y"} ${s ? 31 - i : 2 + i} ${3 + j}`)))
  .join();
/** 写真のときの、まどの外の雪（画面では、動く雪を CSS で重ねる） */
export const FLAKES: Paths = [{ fill: "#ffffff", d: [[50, 13], [55, 16], [61, 12], [52, 20], [58, 21], [63, 18], [54, 24], [60, 25], [51, 27], [62, 23]].map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("") }];
/** へやの地（かべ・ゆか・その さかい・まど）。まどは (39, 6) から 34 × 28 */
export function baseOf(wall: string, floor: string, t: Time): Paths {
  return once(`base ${wall} ${floor} ${t.sky} ${t.snow}`, () => {
    const hill = t.snow ? (t.sky === 3 ? "l" : "w") : t.sky === 3 ? "G" : "g";
    const out = paint(28, 20, [...SKIES[t.sky], `${hill} 0 17 28 3, ${hill} 2 16 10 1, ${hill} 16 16 9 1, ${hill} 18 15 5 1`]).map((r) => r.join(""));
    const win = paint(34, 28, ["k 1 2 32 24, w 2 3 30 22, k 3 4 28 20", [3, 4, out], "w 16 4 2 20, w 3 13 28 2, l 17 4 1 20, l 3 14 28 1", CURTAINS, "k 0 0 34 3, t 1 1 32 1, k 0 25 34 3, w 1 26 32 1"]).map((r) => r.map((c) => c || ".").join(""));
    const line = WALL * CELL;
    return pathsOf(paint(W, H, [`k 0 ${line - 5} ${W}, w 0 ${line - 4} ${W} 2, l 0 ${line - 2} ${W}, k 0 ${line - 1} ${W}`, [39, 6, win]], (x, y) => (y < line ? tileAt(goodsOf(wall), x, y) : tileAt(goodsOf(floor), x, y - line))));
  });
}
/** やね（106 × 14。えんとつ つき） */
export const ROOF: Paths = pathsOf(
  paint(106, 14, [
    "k 83 2 10 8, R 84 3 8 6, r 84 3 5 6, R 86 5 3 1, k 82 0 12 3, e 83 1 10 1, k 8 4 90 1",
    ...Array.from({ length: 9 }, (_, j) => [8 - j, j]).map(([n, j]) => `k ${n} ${5 + j} ${106 - 2 * n}, ${j % 3 === 2 ? "R" : "r"} ${n + 1} ${5 + j} ${104 - 2 * n}` + Array.from({ length: 18 }, (_, i) => i * 6 + (j > 2 && j < 6 ? 3 : 0)).map((x) => (j % 3 < 2 && x > n + 1 && x < 104 - n ? `, R ${x} ${5 + j}` : "")).join("")),
  ]),
);
/** かけ時計の はり（時計の絵の上） */
export function handsOf(min: number): string {
  const line = (a: number, len: number) => Array.from({ length: len + 1 }, (_, i) => `M${Math.round(7 + Math.sin(a) * i)} ${Math.round(7 - Math.cos(a) * i)}h1v1h-1z`).join("");
  return line((min / 720) * Math.PI * 2, 3) + line(((min % 60) / 60) * Math.PI * 2, 5);
}

/* ───── おける所のきまり ───── */

export type Placed = { id: string; x: number; y: number; f: 0 | 1 };
type Cells = { x: number; y: number; w: number; h: number };
const cross = (a: Cells, b: Cells) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const limit = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** そこに おけるか（かべの物は かべだけ・ゆかの物は ゆかだけ。同じ仲間の物・まどと重ならない） */
export function fits(items: readonly Placed[], g: Goods, x: number, y: number): boolean {
  const onWall = g.kind === "wall";
  if (x < 0 || x + g.w > COLS || y < (onWall ? 0 : WALL) || y + g.h > (onWall ? WALL : ROWS)) return false;
  const me = { x, y, w: g.w, h: g.h };
  if (onWall && cross(me, WINDOW)) return false;
  return !items.some((p) => ((o) => o && o.id !== g.id && o.kind === g.kind && cross(me, { x: p.x, y: p.y, w: o.w, h: o.h }))(goodsOf(p.id)));
}
/** いちばん近い、おける所（max ますまで） */
export function nearest(items: readonly Placed[], g: Goods, x: number, y: number, max = 99): { x: number; y: number } | null {
  const far = (i: number) => Math.hypot((i % COLS) - x, Math.floor(i / COLS) - y);
  const all = Array.from({ length: COLS * ROWS }, (_, i) => i).filter((i) => far(i) <= max && fits(items, g, i % COLS, Math.floor(i / COLS)));
  const n = all.sort((a, b) => far(a) - far(b))[0];
  return n === undefined ? null : { x: n % COLS, y: Math.floor(n / COLS) };
}
/** 指・マウスの所（ドット）に、まん中がくるます。zone は、押した所が かべ・ゆか か */
export function aimAt(g: Goods, px: number, py: number) {
  const x = limit(Math.round(px / CELL - g.w / 2), 0, COLS - g.w);
  const row = g.kind === "floor" ? Math.floor(py / CELL) - g.h + 1 : Math.round(py / CELL - g.h / 2);
  return g.kind === "wall" ? { x, y: limit(row, 0, WALL - g.h), zone: py < (WALL + 1) * CELL } : { x, y: limit(row, WALL, ROWS - g.h), zone: py >= (WALL - 1) * CELL };
}
/** 絵の左上（ドット） */
export function posOf(g: Goods, x: number, y: number): [left: number, top: number] {
  const a = artOf(g);
  return [x * CELL + Math.floor((g.w * CELL - a.w) / 2), g.kind === "floor" ? (y + g.h) * CELL - 1 - a.h : y * CELL + Math.floor((g.h * CELL - a.h) / 2)];
}
/** 重ねる順（ラグ → かべの物 → ゆかの物。手前のだんほど上） */
export const depthOf = (g: Goods, y: number) => (g.kind === "rug" ? 2 : g.kind === "wall" ? 4 : 10 + (y + g.h) * 4);
/** ランプの明かりの まん中（ドット。なければ null） */
export function lampOf(items: readonly Placed[]): [number, number] | null {
  const [p, g] = [items.find((q) => q.id === "lamp"), goodsOf("lamp")];
  return p && g ? [posOf(g, p.x, p.y)[0] + 7, posOf(g, p.x, p.y)[1] + 6] : null;
}
/** その所（ドット）の物：手前から、絵の上なら それ。なければ、指の大きさ（min ドット）まで広げて */
export function hitAt(items: readonly Placed[], px: number, py: number, min: number): Placed | undefined {
  const list = items.flatMap((p) => ((g) => (g ? [{ p, g, a: artOf(g), x: px - posOf(g, p.x, p.y)[0], y: py - posOf(g, p.x, p.y)[1] }] : []))(goodsOf(p.id))).sort((a, b) => depthOf(b.g, b.p.y) - depthOf(a.g, a.p.y));
  const on = list.find(({ p, a, x, y }) => a.grid[Math.floor(y)]?.[p.f ? a.w - 1 - Math.floor(x) : Math.floor(x)]);
  const near = (v: number, size: number) => Math.abs(v - size / 2) <= Math.max(size / 2 + 1, min / 2);
  return (on ?? list.find(({ g, a, x, y }) => g.kind !== "rug" && near(x, a.w) && near(y, a.h)))?.p;
}

/* ───── 記録（localStorage の muchu-room） ───── */

export type Room = { v: 1; own: readonly string[]; wall: string; floor: string; items: readonly Placed[] };
const KEY = "muchu-room";
const EMPTY: Room = { v: 1, own: [], wall: "paper", floor: "wood", items: [] };
let cur: Room = EMPTY;
let loaded = false;
const subs = new Set<() => void>();

/** もっているか（ねだん 0 は、はじめから） */
export const owns = (r: Pick<Room, "own">, g: Goods) => g.price === 0 || r.own.includes(g.id);

/** 読んだものを たしかめる（知らない物・もっていない物・同じ物の 2 つ目・おけない所・重なった物は捨てる） */
export function cleanRoom(raw: unknown): Room {
  if (!raw || typeof raw !== "object") return EMPTY;
  const o = raw as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const own = GOODS.filter((g) => g.price > 0 && list(o.own).includes(g.id)).map((g) => g.id);
  const mine = (id: unknown) => ((g) => (g && owns({ own }, g) ? g : undefined))(typeof id === "string" ? goodsOf(id) : undefined);
  const items: Placed[] = [];
  for (const it of list(o.items)) {
    const { id, x, y, f } = (it ?? {}) as Record<string, unknown>;
    const g = mine(id);
    if (g?.w && typeof x === "number" && typeof y === "number" && Number.isInteger(x) && Number.isInteger(y) && !items.some((p) => p.id === g.id) && fits(items, g, x, y)) items.push({ id: g.id, x, y, f: f === 1 ? 1 : 0 });
  }
  const [wall, floor] = [mine(o.wall), mine(o.floor)];
  return { v: 1, own, wall: wall?.kind === "paper" ? wall.id : EMPTY.wall, floor: floor?.kind === "ground" ? floor.id : EMPTY.floor, items };
}
function load(): Room {
  try {
    return cleanRoom(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return EMPTY;
  }
}
/** いまの記録（押したときに読む。画面の部品の中では useRoom） */
export function getRoom(): Room {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    cur = load();
  }
  return cur;
}
export function saveRoom(next: Room) {
  cur = next;
  loaded = true;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは かざれる */
  }
  for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    cur = load();
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}
/** 記録を読む（サーバーで描くときと、画面が動き出す前は、なにも かざっていない） */
export const useRoom = () => useSyncExternalStore(subscribe, getRoom, () => EMPTY);

/* ───── おまかせ（もっている物から） ───── */

/** 地を えらんで、うしろの だんに 大きな物を ひろげ、まん中に ラグと ひくい つくえ、手前の はしに 小さな物。かべの物は、まどの左右に */
export function arrange(r: Room, rnd: () => number): Room {
  const mix = <T,>(a: readonly T[]) => a.map((v) => [rnd(), v] as const).sort((p, q) => p[0] - q[0]).map(([, v]) => v);
  const mine = mix(GOODS.filter((g) => owns(r, g)));
  const of = (kind: Kind) => mine.filter((g) => g.kind === kind);
  const items: Placed[] = [];
  const put = (g: Goods, x: number, y: number, max = 0) => {
    const s = nearest(items, g, x, y, max);
    if (s) items.push({ id: g.id, ...s, f: g.kind === "floor" && rnd() < 0.3 ? 1 : 0 });
  };
  for (const g of of("rug").slice(0, 1)) put(g, 3 + Math.floor(rnd() * 2), 7);
  const low = of("floor").find((g) => g.id === "kotatsu" || g.id === "tea");
  if (low) put(low, Math.round(6.5 - low.w / 2), 8);
  // うしろの だん：大きなものを 1 つと、入るだけ。すきまは同じ幅に
  const rest = of("floor").filter((g) => g !== low);
  let left = COLS;
  const back = [...rest.filter((g) => g.cat === "big").slice(0, 1), ...rest.filter((g) => g.cat !== "big")].filter((g) => g.w <= left && (left -= g.w) >= 0);
  const gap = left / Math.max(1, back.length - 1);
  let x = back.length > 1 ? 0 : left / 2;
  for (const g of mix(back)) {
    put(g, Math.round(x), WALL, 1);
    x += g.w + gap;
  }
  // 手前の はし：小さな物
  rest.filter((g) => g.w <= 2 && !back.includes(g)).slice(0, 3).forEach((g, i) => put(g, [0, COLS - 2, 2 + 7 * Math.round(rnd())][i], 9));
  // かべ：まどの左（5 ます）と右（4 ます）に ひろげて。はたは いちばん上
  const sides: Goods[][] = [[], []];
  const space = [WINDOW.x, COLS - WINDOW.x - WINDOW.w];
  for (const g of of("wall").sort((a, b) => b.w - a.w)) {
    if (g.h === 1) put(g, 3, 0);
    const i = space.map((n, j) => [n >= g.w ? rnd() + (n > 3 ? 1 : 0) : -1, j]).sort((a, b) => b[0] - a[0])[0];
    if (g.h === 1 || i[0] < 0) continue;
    sides[i[1]].push(g);
    space[i[1]] -= g.w;
  }
  sides.forEach((list, i) => {
    let at = (i ? WINDOW.x + WINDOW.w : 0) + Math.floor(space[i] / 2);
    for (const g of list) {
      put(g, at, g.h > 2 ? 1 : 2);
      at += g.w;
    }
  });
  return { ...r, wall: of("paper")[0].id, floor: of("ground")[0].id, items };
}
