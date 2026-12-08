/*
 * しろの ねんがじょう（secret-nenga.tsx）の 絵と 決まり。React は つかわない。
 * - はがきの 絵の めん（たて 100 × 148 mm）。保存する 画像は 1000 × 1480 px（だいたい 254 dpi）。ざひょうは いつも この 大きさで 書き、k 倍して 描く
 * - 紙（うしろの 絵）・あいさつ（決まった ことば。書き方・色・場所）・ひとこと（2 つまで）・年の 行・スタンプ（ドット絵。1 文字 = 1 マス、「.」は すける）
 * - スタンプの c は えらんだ 色（しろの バンダナ・ほし など）、C は その かげ
 * - 見本も 保存する 画像も drawCard で 描く（見本は 画面の 幅に 合わせた こまかさ）。かさなりは 紙 → あいさつ → ひとこと → スタンプ（はった 順）
 */

type Rows = readonly string[];
export type Rect = { x: number; y: number; w: number; h: number };

export const [W, H] = [1000, 1480];
/** 紙の もようの 1 マス（10 px。はがきが 100 × 148 マス） */
const P = 10;
const NAVY = "#1f2547";
const WHITE = "#ffffff";
/** バンダナの 8 色（ドレミ…）と かげ */
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const SHADES = ["#a82a24", "#c76a12", "#c99b14", "#2f8f57", "#45a5d6", "#25398a", "#5f4ed0", "#c4568f"] as const;
export const DYE_NAMES = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"] as const;
/** あいさつの 色（0〜7 は 8 色・8 紺・9 金） */
export const INKS = [...DYES, NAVY, "#d9a521"] as const;
export const INK_NAMES = [...DYE_NAMES, "紺", "金"] as const;
export const GOLD = 9;
/** スタンプの 色（0〜7 は 8 色・8 白） */
export const WHITE_TINT = 8;
export const tintHex = (t: number) => (t === WHITE_TINT ? WHITE : (DYES[t] ?? WHITE));
const tintShade = (t: number) => (t === WHITE_TINT ? "#c9d3e6" : (SHADES[t] ?? "#c9d3e6"));
export const tintName = (t: number) => (t === WHITE_TINT ? "白" : (DYE_NAMES[t] ?? "白"));

/* ───── えらべる もの ───── */

export type BgId = "washi" | "kin" | "asa" | "shima" | "yuki" | "ume" | "yoru" | "nami";
/** base：字の よみやすさを はかる 色・dark：ひとことを 白く */
export const BGS: readonly { id: BgId; name: string; base: string; dark?: boolean }[] = [
  { id: "washi", name: "白い 和紙", base: "#fbf8f1" },
  { id: "kin", name: "金の 紙", base: "#efc965" },
  { id: "asa", name: "朝やけ", base: "#f3c6cf" },
  { id: "shima", name: "8\u00a0色の しま", base: "#f8e3c9" },
  { id: "yuki", name: "ゆき", base: "#e2eef9" },
  { id: "ume", name: "うめ", base: "#fde8ef" },
  { id: "yoru", name: "よぞら", base: "#232b57", dark: true },
  { id: "nami", name: "なみ", base: "#e4ecf9" },
];
export type GreetId = "ake" | "kinga" | "geishun" | "gasho" | "akeome" | "year";
export const GREETS: readonly { id: GreetId; lines: readonly string[] }[] = [
  { id: "ake", lines: ["あけまして", "おめでとう"] },
  { id: "kinga", lines: ["謹賀新年"] },
  { id: "geishun", lines: ["迎春"] },
  { id: "gasho", lines: ["賀正"] },
  { id: "akeome", lines: ["あけおめ！"] },
  { id: "year", lines: ["2027"] },
];
export type StyleId = "dot" | "maru" | "min" | "obi";
export const STYLES: readonly { id: StyleId; name: string }[] = [
  { id: "dot", name: "ドット" },
  { id: "maru", name: "まる" },
  { id: "min", name: "きちんと" },
  { id: "obi", name: "おび" },
];
export type PosId = "top" | "mid" | "tate";
export const POSES: readonly { id: PosId; name: string }[] = [
  { id: "top", name: "うえ" },
  { id: "mid", name: "まんなか" },
  { id: "tate", name: "たて" },
];
/** ひとこと（2 つまで） */
export const MSGS = [
  "ことしも よろしく おねがいします",
  "げんきに すごそうね",
  "たくさん あそぼう！",
  "いい 年に なりますように",
  "きょねんは ありがとう",
  "また 会おうね",
  "ことしも 夢中で いこう！",
  "かぜに 気をつけてね",
] as const;
/** 年の 行（0 は なし） */
export const YEARS = ["", "2027", "2027年 元旦"] as const;
/** 字を 読みこむときに、まとめて たのむ 字 */
export const ALL_TEXT = [...GREETS.flatMap((g) => g.lines), ...MSGS, ...YEARS].join("");

export type StampKind = keyof typeof STAMP_ROWS;
export type Stamp = { id: number; k: StampKind; c: number; x: number; y: number; s: number; f: boolean };
export type Design = { bg: BgId; greet: GreetId; style: StyleId; ink: number; pos: PosId; msgs: number[]; year: number; stamps: Stamp[] };
export type Fonts = { dot: string; maru: string };
const MINCHO = `"Hiragino Mincho ProN", "Yu Mincho", YuMincho, "Noto Serif JP", "Noto Serif CJK JP", serif`;

/** スタンプの 大きさ（s＝1 で 長い 辺が L0 px） */
const L0 = 200;
export const [S_MIN, S_MAX] = [0.3, 3.6];
export const MAX_STAMPS = 30;

/* ───── 小さな 道具 ───── */

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** 決まった 乱数（0〜1。同じ n なら 同じ 数。紙の もよう） */
function hash(n: number) {
  let h = Math.imul(n ^ 0x9e3779b9, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** 2 つの 色の 見えやすさ（1〜21） */
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const bgOf = (id: BgId) => BGS.find((b) => b.id === id) ?? BGS[0];
/** あいさつの 色が 明るい（おびの 字を 紺に） */
const lightInk = (i: number) => i === 2 || i === 4 || i === GOLD;

/* ───── 記録を 読むときの たしかめ ───── */

const oneOf = <T extends string>(v: unknown, list: readonly { id: T }[]) => list.find((x) => x.id === v)?.id;
const int = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const num01 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, 0, 1) : null);
/** 読んだ 記録を たしかめる（だめなら null。知らない スタンプは すてる） */
export function cleanDesign(o: unknown): Design | null {
  if (!o || typeof o !== "object") return null;
  const v = o as Record<string, unknown>;
  const bg = oneOf(v.bg, BGS);
  const greet = oneOf(v.greet, GREETS);
  const style = oneOf(v.style, STYLES);
  const pos = oneOf(v.pos, POSES);
  const ink = int(v.ink, 0, INKS.length - 1);
  const year = int(v.year, 0, YEARS.length - 1);
  if (!bg || !greet || !style || !pos || ink === null || year === null) return null;
  const msgs = Array.isArray(v.msgs) ? [...new Set(v.msgs.filter((m): m is number => int(m, 0, MSGS.length - 1) !== null))].slice(0, 2) : [];
  const stamps: Stamp[] = [];
  for (const s of Array.isArray(v.stamps) ? v.stamps.slice(0, MAX_STAMPS) : []) {
    if (!s || typeof s !== "object") continue;
    const t = s as Record<string, unknown>;
    const id = int(t.id, 0, 1e6);
    const c = int(t.c, 0, WHITE_TINT);
    const [x, y] = [num01(t.x), num01(t.y)];
    if (id === null || c === null || x === null || y === null || typeof t.k !== "string" || !(t.k in STAMP_ROWS) || typeof t.s !== "number" || !Number.isFinite(t.s)) continue;
    if (stamps.some((q) => q.id === id)) continue;
    stamps.push({ id, k: t.k as StampKind, c, x, y, s: clamp(t.s, S_MIN, S_MAX), f: t.f === true });
  }
  return { bg, greet, style, ink, pos, msgs, year, stamps };
}

/* ───── スタンプ ───── */

const HITSUJI: Rows = [
  "........kkkk........",
  "......kkwwwwkk......",
  "....kkwwwwwwwwkk....",
  "...kwwwwwwwwlwwwk...",
  "...kwwwlwwwwwwwwk...",
  "...kwwwwwwwwwwwwk...",
  "..kwwwwwwwwwwwwwwk..",
  ".kwwwwwEEEEEEwwwwwk.",
  "kkkwwwEeeeeeeEwwwkkk",
  "keEkwwEkeeeekEwwkEek",
  ".kkkwwEkeeeekEwwkkk.",
  "..kwwwheeeeeehwwwk..",
  "..kwwwEeekkeeEwwwk..",
  "..kwlwwEEEEEEwwlwk..",
  "..kwwwwwwwwwwwwwwk..",
  "..kwwwwwwwwwwwwwwk..",
  "..klwwwwwwwwwwwwlk..",
  "...kllkekwwkekllk...",
  "....kkllllllllkk....",
  "......kkkkkkkk......",
];
const HITSUJI_BAND: Rows = [
  "........kkkk........",
  "......kkwwwwkk......",
  "....kkwwwwwwwwkk....",
  "...kwwwwwwwwlwwwk...",
  "..kkkkkkkkkkkkkkkk..",
  ".kcccccccccccccccck.",
  "kcckCCCCCCCCCCCCCCk.",
  "kckwwwwEEEEEEwwwwwk.",
  "kkkwwwEeeeeeeEwwwkkk",
  "keEkwwEkeeeekEwwkEek",
  ".kkkwwEkeeeekEwwkkk.",
  "..kwwwheeeeeehwwwk..",
  "..kwwwEeekkeeEwwwk..",
  "..kwlwwEEEEEEwwlwk..",
  "..kwwwwwwwwwwwwwwk..",
  "..kwwwwwwwwwwwwwwk..",
  "..klwwwwwwwwwwwwlk..",
  "...kllkekwwkekllk...",
  "....kkllllllllkk....",
  "......kkkkkkkk......",
];
const HITSUJI_WALK: Rows = [
  "............kkk.kkk.....",
  "........kkkkwwwkwwwk....",
  ".......kwwwwwwwwwwwwkk..",
  "......kwwwwwwwwwwwwwwwk.",
  "....kkkwwwwwwwwwwwwwwwwk",
  "..kkwwwkkwwwwwwwwwwwwwwk",
  ".kwwwwwwwkwlwwwwwwlwwwkk",
  "kwwwwwwwwkwwwwwwwwwwwwww",
  ".kwwwwwwwkwwwwwwlwwwwwkk",
  "keEEEEEEkkwwwwwlwwwwwwwl",
  "keekeekeEhkwwlwwwwwlwwwk",
  "keekeekekkwwwwwwwwwwwwwk",
  "kheeeeehekwwwwwwwwwwwwlk",
  ".keekkeekllwwllwllwlllk.",
  "..keeeeklkklwkklkklkkk..",
  "...kkkk.keeklkEkeekEEk..",
  "........keekkEEkeekEEk..",
  ".........kk..kk.kk.kk...",
  "........................",
];
const HITSUJI_JUMP: Rows = [
  "............kkk.kkk........",
  "....kkk.kkkkwwwkwwwk.......",
  "..kkwwwkkwwwwwwwwwwwkk.....",
  ".kwwwwwwwkwwwwwwwwwwwwk....",
  "kwwwwwwwwkwwwwwwwwwwwwwk...",
  ".kwwwwwwwkwwwwwwwwwwwwwk...",
  "keEEEEEEkkwlwwwwwwlwwwkk...",
  "keekeekeEhkwwwwwwwwwwwwwk..",
  "keekeekekkwwwwwwlwwwwwkkk..",
  "kheeeeehekwwwwwlwwwwwwwlk..",
  ".keekkeekwwwwlwwwwwlwwwk...",
  "..kerrekwwwwwwwwwwwwwwwk...",
  "...kkkkwlllwwwwwwwlllwlk...",
  "......klkkkwwwwwwwkkklk....",
  "......kkekllwllllllkekk....",
  ".....keeekkklkkkkkkkeeek...",
  "......kek...k.......kek....",
  ".......k.............k.....",
  "...........................",
];
const HITSUJI_SLEEP: Rows = [
  "....................kkkk.",
  "................kkk...k..",
  ".................k...k...",
  "................kkk.kkkk.",
  "........kkkkkkkk.........",
  ".....kkkwwwwwwwwkkk......",
  "....kwwwwwwwwwwwwwwk.....",
  "...kwwwwwwwwwwwwwwwwk....",
  "...kwwwwwwwwwwwwwwwwk....",
  "..kkwwwwwwwwwwwwwwwwk....",
  ".kwwwEwwwEwwlwwwwwwwwk...",
  ".kwwEeEEEeEwwwwwwlwwwwk..",
  "klwwEkkekkEwwwwwlwwwwwk..",
  ".kwwheeeeehwwwlwwwwwwlk..",
  ".kllEEekEEwwwwwwwwwllk...",
  "..kkllEElllllllllllkk....",
  "....kkkkkkkkkkkkkkk......",
];
const SHIRO: Rows = [
  "....kkkkkkkkk.....",
  "....kwwwwwwwwk....",
  "....kwwwwwwwwlk...",
  "..kkkkkkkkkkkkkk..",
  ".kccccccccccccck..",
  "kcckCCCCCCCCCCCk..",
  "kck.kwwwwwwwwwwk..",
  ".k..kwwwwwkwwkwk..",
  "....kwwwwwkwwkwk..",
  "....kwwwwwwwwwwk..",
  "....kwwwwwwkkwwk..",
  "...kkwwwwwwwwwwkk.",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  "......k....k......",
  "......k....k......",
  ".....kk....kk.....",
];
const SHIRO_BANZAI: Rows = [
  "....kkkkkkkkk.......",
  "....kwwwwwwwwk......",
  "....kwwwwwwwwlk.....",
  "..kkkkkkkkkkkkkk....",
  ".kccccccccccccck....",
  "kcckCCCCCCCCCCCk....",
  "kck.kwwwwwwwwwwk.kk.",
  ".k..kwwwwwkwwkwkkwk.",
  "....kwwwwwkwwkwkwk..",
  "..kkkwwhwwwwwhwkk...",
  ".kwkkwwwwwkkkwwk....",
  ".kwwkwwwwwkhkwwk....",
  "..kkkwwwwwwwwwwk....",
  "....kllllllllllk....",
  "....kkkkkkkkkkkk....",
  "......k....k........",
  ".....kk....kk.......",
];
const KADOMATSU: Rows = [
  ".........k.......",
  "........kek......",
  ".......keek......",
  "......kkGGk..k...",
  "......kggGk.kek..",
  ".....kkggGkkeek..",
  "....kekggGkkGGk..",
  "...keekGGGkggGk..",
  "..kkGGkggGkggGk..",
  "..kggGkggGkGGGk..",
  "..kggGkggGkggGk..",
  "..kGGGkggGkggGk..",
  "..kggGGGGGkggGk..",
  "..GgGGGGgGGGGGG..",
  ".GGGGGGGgGGGGGGG.",
  "GGgGGGGGgGGGGGgGG",
  "kkGGkkkkkkkkkGGkk",
  "kTTTTTTTTTTTTTTTk",
  "kttttkrkttttttttk",
  "kttttryrtthkttttk",
  "kTTTTkrkTTkhTTTTk",
  "ktttttttttttttttk",
  "ktttttttttttttttk",
  ".kkkkkkkkkkkkkkk.",
];
const KAGAMI: Rows = [
  "........kkgg........",
  ".......koooGk.......",
  "......kkoyookk......",
  "....kkwkooookwkk....",
  "...kwwwwkookwwwwk...",
  "...kwwwwwkkwwwwwk...",
  "...kwwwwwwwwwwwwk...",
  "..kwwwwwwwwwwwwwwk..",
  ".kwwwwwwwwwwwwwwwwk.",
  ".kwwwwwwwwwwwwwwwwk.",
  ".klwwwwwwwwwwwwwwlk.",
  ".kwwwwwwwwwwwwwwwwk.",
  "kkrrrrrrrrrrrrrrrrkk",
  "kkkkkkkkkkkkkkkkkkkk",
  ".ktTttttttttttttTtk.",
  "..ktttttkkkkkttttk..",
  "..kttttkTTTTTktttk..",
  "..kttttkTTTTTktttk..",
  "..kttttttttttttttk..",
];
const HINODE: Rows = [
  "......k....kyk.....k......",
  ".....kyk...kyk....kyk.....",
  ".....kyyk...k....kyyk.....",
  "......kyk.kkkkkk.kyk......",
  ".......kkkrrrrrrkkk.......",
  "..kk...krroorrrrrrk....kk.",
  ".kyyk.krrorrrrrrrrrk..kyyk",
  "..kyykkrrrrrrrrrrrrk.kyyk.",
  "...kkkrrrrrrrrrrrrrrk.kk..",
  ".....krrrrrrrrrrrrrrk.....",
  "...kkkrrwwrrrwrrwwwwkkk...",
  "..kwwwwwwwwkwwwkwwwwwwwk..",
  "..kwwwwwwwwwwwwwwwwwwwwwk.",
  "..kwwwwwwwwwwwwwwwwwwwwwk.",
  "..klllllllllllllllllllllk.",
];
const FUJI: Rows = [
  "............................",
  "..........kkkkkkk...........",
  ".........kwwwwlllk..........",
  ".........kwwwwllllk.........",
  "........kwwwwwlllllk........",
  ".......kwwwwwwllllllk.......",
  ".......kwwwwwwllllllk.......",
  "......kwwwwwwwlllllllk......",
  ".....kbbwwbbwwBBllBBllk.....",
  "....kbbbwbbbwbBBlBBBlBBk....",
  "....kbbbbbbbbbBBBBBBBBBk....",
  "...kbbbbbbbbbbBBBBBBBBBBk...",
  "..kbbbbbbbbbbbBBBBBBBBBBBk..",
  ".kbbbbbbbbbbbbBBBBBBBBBBBBk.",
  ".kbbbbbbbbbbbbBBBBBBBBBBBBk.",
  "kbbbbbbbbbbbbbBBBBBBBBBBBBBk",
];
const UME: Rows = [
  "..........khhk....",
  ".........kkhhkk...",
  "........khhwhhhkkk",
  "........khhyyhhkkh",
  "....kk...khhyhkkTk",
  "..kkhhkkkhhhhhhTk.",
  ".khhwhhhkkhkkhTk..",
  ".khhyyhhk.kkTkk...",
  ".khhhyhhkkkTrk....",
  ".khhhhhhkTTrrrkk..",
  "..khhhhkTrrwrrrrk.",
  "...kkkTTTrrryyrrk.",
  "..kkkTkkkTrryrrk..",
  "kkhkTk...krrrrrk..",
  "TTkkk.....krkrk...",
  "Tkk........k.k....",
];
const MATSU: Rows = [
  "......................",
  "........kkkkkkkk......",
  ".......kggggggggk.....",
  ".......kggGgGgGgk.....",
  ".......kGGGggGGGk.....",
  "........kkkGgkkkkkkkk.",
  "...kkkkkk..kTggggggggk",
  ".kkggggggk.kTggGgGgGgk",
  "kggGgGgGggkTkGggggGGGk",
  "kGGggggggGTk.kTTGGkkk.",
  ".kkGGGGggkTkkkkkkk....",
  "...kkkkTgggggggk......",
  ".......kGggggGGk......",
  "........kGGGgkk.......",
  ".........kkkTk........",
  "..........kTTk........",
  ".........kTTk.........",
  ".........kkkkk........",
];
const KOMA: Rows = [
  ".......kkkk.......",
  ".......kttk.......",
  ".......kttk.......",
  "...kkkkrrrrkkkk...",
  "..krrrrRTTRrrrrk..",
  ".krrrrRRRRRRrrrrk.",
  "kyyyyyyyyyyyyyyyyk",
  "kyyyyyyyyyyyyyyyyk",
  ".krrrrrrrrrrrrrrk.",
  "..krrrrrrrrrrrrk..",
  "...kggggggggggk...",
  "....kggggggggk....",
  "....krrrrrrrrk....",
  ".....kbbbbbbk.....",
  "......krrrrk......",
  ".......krrk.......",
  "........kk........",
  "..................",
];
const TAKO: Rows = [
  "kwwwwwwwwwwwwwwk",
  "klwwwwwwwwwwwwlk",
  "kwwwwwwwwwwwwwwk",
  "kwwwwrrrrrrwwwwk",
  "kwwwrrrrrrrrwwwk",
  "kwwrrryyyyrrrwwk",
  "kwwrrwyyyyyrrwwk",
  "kwwrwyyooyyrrwwk",
  "kwwrryyooyyrrwwk",
  "kwwrryyyyyyrrwwk",
  "kwwrrryyyyrrrwwk",
  "kwwwrrrrrrrrwwwk",
  "kwwwwrrrrrrwwwwk",
  "kwwwwwwwwwwwwwwk",
  "kwwwwwwwwwwwwwwk",
  "klwwwwwwwwwwwwlk",
  ".kkkkkkkkkkkkkk.",
  "......k...k.....",
  ".....k...k......",
  "...hhk...kss....",
  "...hh.k...ss....",
  "......k...k.....",
  ".....k...k......",
  "....yy...bb.....",
  "....yyk..bb.....",
  "................",
];
const HAGOITA: Rows = [
  ".kkkkhhhkkk..r.y.b",
  "khhhhhhhhhhk.r.y.b",
  "khhhhhhhhhhhk.ryb.",
  "khhhhhhhhhhhk.kkk.",
  "khhhhhhhhHhhk.kwk.",
  "khhhrhhhhhhhk.kkk.",
  "khhryrhhhhhhk.....",
  "khhhrhhhhhhhk.....",
  "khhhhhhhwhhhk.....",
  "khhhhhhwywhhk.....",
  "khhhHhhhwhhhk.....",
  "khhhhhhhhhhhk.....",
  "khhhhhhhhhhhk.....",
  "kyyyyyyyyyyyk.....",
  "kyyyyyyyyyyyk.....",
  "khhhhhhhhhhhk.....",
  "khhhhhhhhhhhk.....",
  ".kkkkTTTkkkk......",
  "....ktttk.........",
  "....ktttk.........",
  "....kTTTk.........",
  "....ktttk.........",
  "....ktttk.........",
  ".....kkk..........",
];
const DARUMA: Rows = [
  "......kkkkk......",
  "....kkrrrrrkk....",
  "...krrrrrrrrrk...",
  "..krrrrrrrrrrrk..",
  ".krrrkkkkkkkrrrk.",
  ".krrkwwwwwwwkrrk.",
  "krrkwkkwwwkkwkrrk",
  "krrkwwwwwwwwwkrrk",
  "krrkwkkwwwkkwkrrk",
  "krrkwkkwwwkkwkrrk",
  "krrkhwwwwwwwhkrrk",
  "krrkwwwkwkwwwkrrk",
  "krrrkwwwkwwwkrrrk",
  "kRrrrkkkkkkkrrrRk",
  ".kRrryyyyyyyrrRk.",
  ".kRrryYyyyYyrrRk.",
  "..kRRryyyyyrRRk..",
  "...kkRRRRRRRkk...",
  ".....kkkkkkk.....",
];
const HOSHI: Rows = [
  "......k......",
  ".....kck.....",
  ".....kck.....",
  "....kccck....",
  ".kkkkwcckkkk.",
  "kCcccwcccccCk",
  ".kCcccccccCk.",
  "..kCcccccCk..",
  "...kccccck...",
  "..kcccCccck..",
  "..kcCCkCCck..",
  "..kCkk.kkCk..",
  "...k.....k...",
];
const MARU: Rows = [
  "...kkkk...",
  "..kcccck..",
  ".kcccccck.",
  "kccwwcccck",
  "kccwccccck",
  "kcccccccck",
  "kCccccccCk",
  ".kCccccCk.",
  "..kCCCCk..",
  "...kkkk...",
];
const KIRA: Rows = [
  "....k....",
  "...kck...",
  "...kck...",
  "..kcwck..",
  "kkcwwwckk",
  "..kcwck..",
  "...kck...",
  "...kck...",
  "....k....",
];
const HANKO: Rows = [
  ".kkkkkkkkkkk.",
  "krrrrrrrrrrrk",
  "krrrrrwrrrrrk",
  "krrwwwwwwwrrk",
  "krrrrrwrrrrrk",
  "krwwwwwwwwwrk",
  "krrrrwwwrrrrk",
  "krrrwrwrwrrrk",
  "krrwrrwrrwrrk",
  "krwrrrwrrrwrk",
  "krrrrrwrrrrrk",
  "krrrrrrrrrrrk",
  ".kkkkkkkkkkk.",
];

const STAMP_ROWS = {
  hitsuji: HITSUJI,
  hitsujiBand: HITSUJI_BAND,
  hitsujiWalk: HITSUJI_WALK,
  hitsujiJump: HITSUJI_JUMP,
  hitsujiSleep: HITSUJI_SLEEP,
  shiro: SHIRO,
  shiroBanzai: SHIRO_BANZAI,
  kadomatsu: KADOMATSU,
  kagami: KAGAMI,
  hinode: HINODE,
  fuji: FUJI,
  ume: UME,
  matsu: MATSU,
  koma: KOMA,
  tako: TAKO,
  hagoita: HAGOITA,
  daruma: DARUMA,
  hoshi: HOSHI,
  maru: MARU,
  kira: KIRA,
  hanko: HANKO,
} as const;

/** トレーの ならび（name は 読み上げ・base は はじめの 大きさ・tint は 色を えらべる） */
export const STAMPS: readonly { k: StampKind; name: string; base: number; tint?: boolean }[] = [
  { k: "hitsuji", name: "ひつじ（にっこり）", base: 1.4 },
  { k: "hitsujiBand", name: "バンダナの ひつじ", base: 1.4, tint: true },
  { k: "hitsujiWalk", name: "ひつじ（てくてく）", base: 1.5 },
  { k: "hitsujiJump", name: "ひつじ（ぴょん）", base: 1.5 },
  { k: "hitsujiSleep", name: "ひつじ（すやすや）", base: 1.4 },
  { k: "shiro", name: "しろ", base: 1.1, tint: true },
  { k: "shiroBanzai", name: "しろ（やあ）", base: 1.1, tint: true },
  { k: "kadomatsu", name: "門松", base: 1.3 },
  { k: "kagami", name: "鏡もち", base: 1.1 },
  { k: "hinode", name: "日の出", base: 1.6 },
  { k: "fuji", name: "ふじさん", base: 1.8 },
  { k: "ume", name: "うめ", base: 0.9 },
  { k: "matsu", name: "まつ", base: 1.1 },
  { k: "koma", name: "こま", base: 0.8 },
  { k: "tako", name: "たこ", base: 1.1 },
  { k: "hagoita", name: "はごいた", base: 1 },
  { k: "daruma", name: "だるま", base: 0.9 },
  { k: "hoshi", name: "ほし", base: 0.55, tint: true },
  { k: "maru", name: "まる", base: 0.4, tint: true },
  { k: "kira", name: "きらきら", base: 0.45, tint: true },
  { k: "hanko", name: "ひつじの はんこ（未）", base: 0.7 },
];
export const stampDef = (k: StampKind) => STAMPS.find((s) => s.k === k) ?? STAMPS[0];

const PAL: Record<string, string> = {
  k: NAVY, w: WHITE, l: "#dfe5f0", m: "#a7b0c6", d: "#3b3f4f", e: "#fbf0d9", E: "#efd9b4",
  h: "#ee82b4", H: "#c4568f", r: "#e2453c", R: "#a82a24", o: "#f39a2b", O: "#c76a12", y: "#f7d03a", Y: "#c99b14",
  g: "#5fbe85", G: "#2f8f57", s: "#7fd0f5", b: "#3b5cc4", B: "#25398a", p: "#8e7cf0", t: "#c99a52", T: "#8a5a22",
};
const rowsW = (rows: Rows) => Math.max(...rows.map((r) => r.length));

/** スタンプの 場所（はがきの px。左上・大きさ・1 マスの 大きさ） */
export function stampBox(st: Pick<Stamp, "k" | "x" | "y" | "s">) {
  const rows = STAMP_ROWS[st.k];
  const cols = rowsW(rows);
  const cell = Math.max(2, Math.round((L0 * st.s) / Math.max(cols, rows.length)));
  const [w, h] = [cols * cell, rows.length * cell];
  return { x: Math.round(st.x * W - w / 2), y: Math.round(st.y * H - h / 2), w, h, cell };
}

/** ドット絵を 1 マス＝1 画素の 小さな 絵に（色ごとに 1 回だけ 作る） */
const sprCache = new Map<string, HTMLCanvasElement>();
function spriteCanvas(k: StampKind, tint: number) {
  const key = `${k}:${tint}`;
  const hit = sprCache.get(key);
  if (hit) return hit;
  const rows = STAMP_ROWS[k];
  const c = document.createElement("canvas");
  [c.width, c.height] = [rowsW(rows), rows.length];
  const g = c.getContext("2d");
  if (g)
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        const col = ch === "c" ? tintHex(tint) : ch === "C" ? tintShade(tint) : PAL[ch];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(i, y, 1, 1);
      }
    });
  sprCache.set(key, c);
  return c;
}
/** トレーの 小さな 絵（PNG の data URL。くっきり 広げて 見せる） */
const iconCache = new Map<string, string>();
export function iconURL(k: StampKind, tint: number) {
  const key = `${k}:${tint}`;
  let u = iconCache.get(key);
  if (u === undefined) {
    try {
      u = spriteCanvas(k, tint).toDataURL("image/png");
    } catch {
      u = "";
    }
    iconCache.set(key, u);
  }
  return u;
}

/* ───── 描く 道具（座標は はがきの px。四角の はしは 画面の 画素に そろえる） ───── */

function painter(x: CanvasRenderingContext2D, k: number) {
  const X = (v: number) => Math.round(v * k);
  const rect = (l: number, t: number, w: number, h: number, c: string | CanvasGradient) => {
    const [x0, y0] = [X(l), X(t)];
    const [w1, h1] = [X(l + w) - x0, X(t + h) - y0];
    if (w1 <= 0 || h1 <= 0) return;
    x.fillStyle = c;
    x.fillRect(x0, y0, w1, h1);
  };
  const setFont = (size: number, font: string, scale = k) => (x.font = font.replace("{}", `${size * scale}px`));
  return {
    x,
    k,
    rect,
    /** f は "700 {} ファミリー" のような 字の 指定（{} に 大きさ） */
    text(s: string, cx: number, cy: number, size: number, font: string, fill: string | CanvasGradient) {
      setFont(size, font);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillStyle = fill;
      x.fillText(s, cx * k, cy * k);
    },
    stroke(s: string, cx: number, cy: number, size: number, font: string, c: string, lw: number) {
      setFont(size, font);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.lineJoin = "round";
      x.lineWidth = lw * k;
      x.strokeStyle = c;
      x.strokeText(s, cx * k, cy * k);
    },
    /** 字の 幅（いつも はがきの 大きさで はかる。見本と 保存で 同じ 折り方・大きさに） */
    measure(s: string, size: number, font: string) {
      setFont(size, font, 1);
      return x.measureText(s).width;
    },
    /** 上から 下への 金色（字の 高さ t〜b） */
    gold(t: number, b: number) {
      const g = x.createLinearGradient(0, t * k, 0, b * k);
      for (const [at, c] of [[0, "#f9e08c"], [0.4, "#f9e08c"], [0.4, "#e8b73c"], [0.72, "#e8b73c"], [0.72, "#c4901c"], [1, "#c4901c"]] as const) g.addColorStop(at, c);
      return g;
    },
    sprite(k0: StampKind, tint: number, b: { x: number; y: number; w: number; h: number }, flip: boolean) {
      const sc = spriteCanvas(k0, tint);
      const [x0, y0] = [X(b.x), X(b.y)];
      const [w, h] = [X(b.x + b.w) - x0, X(b.y + b.h) - y0];
      if (w <= 0 || h <= 0) return;
      x.imageSmoothingEnabled = false;
      if (!flip) return x.drawImage(sc, x0, y0, w, h);
      x.save();
      x.translate(x0 + w, y0);
      x.scale(-1, 1);
      x.drawImage(sc, 0, 0, w, h);
      x.restore();
    },
  };
}
type Painter = ReturnType<typeof painter>;

/* ───── 紙（うしろの 絵）。10 px の マスで ───── */

/** 上から 下へ、だんだんの 色（さかいは まぜて ちらす） */
function bands(p: Painter, cols: readonly string[]) {
  const rows = H / P;
  const per = rows / cols.length;
  for (let j = 0; j < rows; j++) {
    const i = Math.min(cols.length - 1, Math.floor(j / per));
    const f = j - i * per;
    if (i > 0 && f < 2) for (let b = 0; b < W / P; b++) p.rect(b * P, j * P, P, P, (b + j) % (f < 1 ? 2 : 3) === 0 ? cols[i - 1] : cols[i]);
    else p.rect(0, j * P, W, P, cols[i]);
  }
}
/** 小さな 花（5 まいの 花びら。c 花・m まんなか） */
function blossom(p: Painter, x: number, y: number, u: number, c: string, m: string) {
  for (const [dx, dy] of [[1, 0], [0, 1], [2, 1], [0.5, 2], [1.5, 2]]) p.rect(x + dx * u, y + dy * u, u, u, c);
  p.rect(x + u, y + u, u, u, m);
}

const BG_ART: Record<BgId, (p: Painter) => void> = {
  // 白い 和紙：うすい クリーム色に、紙の せんい
  washi(p) {
    p.rect(0, 0, W, H, "#fbf8f1");
    for (let i = 0; i < 520; i++) {
      const [x, y] = [Math.floor(hash(i * 3 + 1) * 100) * P, Math.floor(hash(i * 3 + 2) * 148) * P];
      p.rect(x, y, (1 + Math.floor(hash(i * 3 + 3) * 3)) * P, P, ["#f2ecdf", "#efe7d6", "#f5f0e5"][i % 3]);
    }
    for (let i = 0; i < 26; i++) {
      let [x, y] = [hash(i * 7 + 900) * W, hash(i * 7 + 901) * H];
      for (let s = 0; s < 9; s++, x += P * 2, y += (hash(i * 31 + s) > 0.5 ? 1 : -1) * P) p.rect(Math.round(x / P) * P, Math.round(y / P) * P, P * 2, P, "#ebe2cf");
    }
  },
  // 金の 紙：金ぱくの 四角を ならべて、きらきら
  kin(p) {
    const tones = ["#f0cb68", "#ecc35a", "#f4d57d", "#e8bd52", "#f2d070"];
    for (let y = 0, j = 0; y < H; y += 60, j++) for (let x = -Math.floor(hash(j) * 6) * P; x < W; x += 60) p.rect(x, y, 60, 60, tones[Math.floor(hash(x * 7 + j * 131) * tones.length)]);
    for (let i = 0; i < 160; i++) p.rect(Math.floor(hash(i + 400) * 100) * P, Math.floor(hash(i + 800) * 148) * P, P, P, i % 3 ? "#fff3c8" : "#d6a63a");
  },
  // 朝やけ：上は 水色、下へ いくほど もも色・だいだい色。うすい くも
  asa(p) {
    bands(p, ["#a9c9f3", "#b9c3f3", "#cbbff0", "#e0bfe6", "#f3c3d4", "#fbcbbd", "#fdd6ae", "#fee3b2", "#fff0c9", "#fff7e2"]);
    for (const [y, x0, n] of [[300, 80, 26], [460, 520, 30], [620, 160, 22]] as const) {
      p.rect(x0, y, n * P, P, "#ffffffb3");
      p.rect(x0 + 3 * P, y - P, (n - 7) * P, P, "#ffffffb3");
    }
  },
  // 8 色の しま：うすい 8 色の ななめ
  shima(p) {
    const pastel = DYES.map((c) => mix(c, WHITE, 0.62));
    const band = 8;
    for (let j = 0; j < H / P; j++) {
      let i = 0;
      while (i < W / P) {
        const q = Math.floor((i + j) / band);
        const end = Math.min(W / P, (q + 1) * band - j);
        p.rect(i * P, j * P, (end - i) * P, P, pastel[q % 8]);
        i = end;
      }
    }
  },
  // ゆき：うすい 水色の 空に ふる ゆき、下に ゆきの おか
  yuki(p) {
    bands(p, ["#c9dff4", "#d3e5f6", "#dcebf8", "#e5f0fa", "#edf5fb", "#f4f9fd"]);
    for (let i = 0; i < 150; i++) {
      const [x, y] = [Math.floor(hash(i + 50) * 100) * P, Math.floor(hash(i + 250) * 128) * P];
      if (i % 6) p.rect(x, y, P, P, WHITE);
      else {
        p.rect(x - P, y, P * 3, P, WHITE);
        p.rect(x, y - P, P, P * 3, WHITE);
      }
    }
    for (let b = 0; b < W / P; b++) {
      const top = Math.round(126 + 5 * Math.sin(b / 9) + 3 * Math.sin(b / 4.3 + 1));
      p.rect(b * P, top * P, P, H - top * P, WHITE);
      p.rect(b * P, (top + 1) * P, P, P, "#e3edf7");
    }
  },
  // うめ：もも色の 紙の まわりに、うめの 花
  ume(p) {
    p.rect(0, 0, W, H, "#fde8ef");
    for (let i = 0; i < 70; i++) {
      const [x, y] = [hash(i + 3000) * (W - 40), hash(i + 4000) * (H - 40)];
      const [dx, dy] = [Math.abs(x / W - 0.5), Math.abs(y / H - 0.5)];
      if (dx < 0.3 && dy < 0.36 && i % 4) continue;
      blossom(p, Math.round(x / P) * P, Math.round(y / P) * P, P, ["#f6a9c6", WHITE, "#ee82b4", "#f08a8f"][i % 4], "#f7d03a");
    }
    for (let i = 0; i < 90; i++) p.rect(Math.floor(hash(i + 6000) * 100) * P, Math.floor(hash(i + 7000) * 148) * P, P, P, "#f9cfdf");
  },
  // よぞら：紺の 夜空に 星
  yoru(p) {
    bands(p, ["#1b2142", "#1f2547", "#232a52", "#272f5c", "#2b3466"]);
    for (let i = 0; i < 190; i++) p.rect(Math.floor(hash(i + 10) * 100) * P, Math.floor(hash(i + 20) * 148) * P, P, P, i % 5 ? "#5d6699" : "#c9d3e6");
    for (let i = 0; i < 16; i++) {
      const [x, y] = [Math.floor(hash(i + 500) * 96 + 2) * P, Math.floor(hash(i + 600) * 140 + 2) * P];
      p.rect(x - P, y, P * 3, P, "#f7d03a");
      p.rect(x, y - P, P, P * 3, "#f7d03a");
      p.rect(x, y, P, P, "#fff6d0");
    }
  },
  // なみ（青海波）：かさなった 半円の しま
  nami(p) {
    const R = 9;
    const [A, B] = ["#e9f0fb", "#bfd2f1"];
    for (let by = 0; by < H / P; by++) {
      let [run, x0] = ["", 0];
      for (let bx = 0; bx <= W / P; bx++) {
        let c = "";
        if (bx < W / P) {
          const [px, py] = [bx + 0.5, by + 0.5];
          const top = Math.floor(py / (R / 2)) + 2;
          c = A;
          for (let r = top; r >= top - 5; r--) {
            const off = r & 1 ? R : 0;
            const cx = Math.round((px - off) / (2 * R)) * 2 * R + off;
            const dd = Math.hypot(px - cx, py - r * (R / 2));
            if (dd > R) continue;
            c = Math.floor(dd / (R / 4)) % 2 ? A : B;
            break;
          }
        }
        if (c !== run) {
          if (run) p.rect(x0 * P, by * P, (bx - x0) * P, P, run);
          [run, x0] = [c, bx];
        }
      }
    }
  },
};

/* ───── あいさつ・ひとこと ───── */

const LH = 1.45;
/** 字の 指定（{} に 大きさ） */
function fontOf(style: StyleId, f: Fonts) {
  return style === "dot" ? `400 {} ${f.dot}` : style === "min" ? `700 {} ${MINCHO}` : `700 {} ${f.maru}`;
}
/** ひとことと 年の 行（下に よせる）。上の はし top も 返す */
function footLines(d: Design) {
  const lines = [...d.msgs.map((m) => ({ s: MSGS[m] ?? "", size: 50 })), ...(d.year ? [{ s: YEARS[d.year] ?? "", size: 44 }] : [])];
  const h = lines.reduce((a, l) => a + l.size * LH, 0);
  return { lines, top: H - 72 - h };
}
type Glyph = { s: string; x: number; y: number };
/** あいさつの ならべ方（字の 大きさ・字の まんなか・おびの 四角） */
export function greetLayout(p: Pick<Painter, "measure">, d: Design, f: Fonts) {
  const lines = GREETS.find((g) => g.id === d.greet)?.lines ?? GREETS[0].lines;
  const font = fontOf(d.style, f);
  const pad = d.style === "obi" ? 0.24 : 0.08;
  const glyphs: Glyph[] = [];
  const bars: Rect[] = [];
  let size: number;
  if (d.pos === "tate") {
    const n = Math.max(...lines.map((l) => [...l].length));
    const bottom = Math.min(H - 330, footLines(d).top - 50);
    size = Math.min(260, (bottom - 90) / (n * 1.06 + pad * 2), 400 / (lines.length * 1.22 - 0.22 + pad * 2));
    const step = size * 1.06;
    lines.forEach((l, c) => {
      const cx = W - 80 - size * (0.5 + pad) - c * size * 1.22;
      const ch = [...l];
      const y0 = 90 + size * pad + step / 2;
      ch.forEach((s, i) => glyphs.push({ s, x: cx, y: y0 + i * step }));
      bars.push({ x: cx - size * (0.5 + pad), y: 90, w: size * (1 + pad * 2), h: ch.length * step + size * pad * 2 });
    });
  } else {
    const box = d.pos === "top" ? { y: 70, h: 360 } : { y: 420, h: 400 };
    const wide = Math.max(...lines.map((l) => p.measure(l, 100, font) / 100));
    size = Math.min(300, 860 / (wide + pad * 2), box.h / (lines.length * 1.24));
    const lh = size * 1.24;
    const y0 = box.y + (box.h - lh * lines.length) / 2 + lh / 2;
    lines.forEach((l, i) => {
      glyphs.push({ s: l, x: W / 2, y: y0 + i * lh });
      const w = p.measure(l, size, font) + size * pad * 2;
      bars.push({ x: (W - w) / 2, y: y0 + i * lh - size * 0.62, w, h: size * 1.24 });
    });
  }
  return { size, glyphs, bars, font };
}
/** あいさつと ひとことの ある 所（スタンプを はる 場所を えらぶ ときに よける） */
function textAreas(d: Design): Rect[] {
  const g = d.pos === "tate" ? { x: 500, y: 70, w: 450, h: footLines(d).top - 110 } : d.pos === "top" ? { x: 60, y: 60, w: 880, h: 380 } : { x: 60, y: 410, w: 880, h: 420 };
  const top = footLines(d).top;
  return [g, { x: 40, y: top - 10, w: 920, h: H - top }];
}

function drawGreet(p: Painter, d: Design, f: Fonts) {
  const { size, glyphs, bars, font } = greetLayout(p, d, f);
  const ink = INKS[d.ink] ?? NAVY;
  const bg = bgOf(d.bg);
  const fillFor = (g: Glyph) => (d.ink === GOLD ? p.gold(g.y - size * 0.5, g.y + size * 0.5) : ink);
  if (d.style === "obi") {
    // おび（はしを 1 マス かいた 四角・下に かげ）。字は 白（明るい 色の おびは 紺）
    const u = size / 12;
    for (const b of bars) {
      const c = d.ink === GOLD ? p.gold(b.y, b.y + b.h) : ink;
      p.rect(b.x + u, b.y + u * 0.6, b.w - u * 2, b.h + u * 0.4, NAVY);
      p.rect(b.x + u, b.y, b.w - u * 2, b.h, c);
      p.rect(b.x, b.y + u, b.w, b.h - u * 2, c);
      p.rect(b.x + u, b.y + b.h - u * 0.7, b.w - u * 2, u * 0.7, d.ink === GOLD ? "#b5841a" : (SHADES[d.ink] ?? "#151a35"));
    }
    for (const g of glyphs) p.text(g.s, g.x, g.y, size, font, lightInk(d.ink) ? NAVY : WHITE);
    return;
  }
  if (d.style === "dot") {
    // ドットの ふち（字の 1 ドット ぶん）と かげ
    const u = Math.max(2, size / 16);
    const edge = d.ink === 8 ? WHITE : NAVY;
    for (const g of glyphs) p.text(g.s, g.x + u * 1.6, g.y + u * 1.6, size, font, bg.dark ? "#00000066" : "#1f254740");
    for (const g of glyphs) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) p.text(g.s, g.x + dx * u, g.y + dy * u, size, font, edge);
  } else if (d.style === "maru") {
    // シールのような ふち（紺 → 白）
    for (const g of glyphs) p.stroke(g.s, g.x, g.y, size, font, NAVY, size * 0.2);
    for (const g of glyphs) p.stroke(g.s, g.x, g.y, size, font, WHITE, size * 0.11);
  } else if (contrast(d.ink === GOLD ? "#e8b73c" : ink, bg.base) < 2.2) {
    // きちんと：紙と 色が にているときだけ、うすい ふち
    for (const g of glyphs) p.stroke(g.s, g.x, g.y, size, font, bg.dark ? WHITE : NAVY, size * 0.06);
  }
  for (const g of glyphs) p.text(g.s, g.x, g.y, size, font, fillFor(g));
}

function drawFoot(p: Painter, d: Design, f: Fonts) {
  const { lines, top } = footLines(d);
  const bg = bgOf(d.bg);
  const font = `700 {} ${f.maru}`;
  let y = top;
  for (const l of lines) {
    const size = Math.min(l.size, Math.floor((l.size * 880) / Math.max(1, p.measure(l.s, l.size, font))));
    const cy = y + (l.size * LH) / 2;
    p.stroke(l.s, W / 2, cy, size, font, bg.dark ? NAVY : WHITE, size * 0.26);
    p.text(l.s, W / 2, cy, size, font, bg.dark ? WHITE : NAVY);
    y += l.size * LH;
  }
}

/* ───── 1 まい 描く ───── */

/**
 * スタンプの 下（紙・あいさつ・ひとこと）だけを 描いた 絵（幅 w）。見本の 下じき（スタンプを うごかす あいだは 作り直さない）。
 * d が null なら 紙だけ（紙の 札の 小さな 見本）
 */
export function baseCanvas(bg: BgId, w: number, d?: Design | null, f?: Fonts) {
  const c = document.createElement("canvas");
  [c.width, c.height] = [w, Math.round((w * H) / W)];
  const x = c.getContext("2d");
  if (!x) return c;
  const p = painter(x, w / W);
  BG_ART[bg](p);
  if (d && f) {
    drawGreet(p, d, f);
    drawFoot(p, d, f);
  }
  return c;
}
/** はがきを 1 まい 描く（見本は k＝画面の 画素 / 1000、保存は k＝1）。base は 同じ 大きさの 下じき（なければ ぜんぶ 描く） */
export function drawCard(x: CanvasRenderingContext2D, k: number, d: Design, f: Fonts, base?: HTMLCanvasElement | null) {
  const p = painter(x, k);
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  if (base && base.width === x.canvas.width) x.drawImage(base, 0, 0);
  else {
    x.clearRect(0, 0, x.canvas.width, x.canvas.height);
    BG_ART[d.bg](p);
    drawGreet(p, d, f);
    drawFoot(p, d, f);
  }
  for (const st of d.stamps) p.sprite(st.k, st.c, stampBox(st), st.f);
  x.restore();
}
/** PNG に 254 dpi（1 m に 10000 px）の しるし（pHYs）を つける。「じっさいの 大きさ」で 刷ると、ちょうど はがき（100 × 148 mm） */
async function withDpi(b: Blob) {
  const src = new Uint8Array(await b.arrayBuffer());
  const ch = new Uint8Array(21);
  const v = new DataView(ch.buffer);
  v.setUint32(0, 9);
  ch.set([0x70, 0x48, 0x59, 0x73], 4);
  v.setUint32(8, 10000);
  v.setUint32(12, 10000);
  ch[16] = 1;
  let c = ~0;
  for (let i = 4; i < 17; i++) {
    c ^= ch[i];
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  v.setUint32(17, ~c >>> 0);
  // 8 バイトの しるしと IHDR（25 バイト）の すぐ あとに 入れる
  return new Blob([src.slice(0, 33), ch, src.slice(33)], { type: "image/png" });
}
/** 保存する 画像（1000 × 1480 の PNG。254 dpi） */
export async function cardBlob(d: Design, f: Fonts) {
  const cv = document.createElement("canvas");
  [cv.width, cv.height] = [W, H];
  const x = cv.getContext("2d");
  if (!x) return null;
  drawCard(x, 1, d, f);
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
  [cv.width, cv.height] = [0, 0];
  if (!blob) return null;
  try {
    return await withDpi(blob);
  } catch {
    return blob;
  }
}

/* ───── はじめの 1 まいと、おまかせ ───── */

export const SAMPLE: Design = {
  bg: "washi",
  greet: "ake",
  style: "dot",
  ink: 0,
  pos: "top",
  msgs: [0],
  year: 1,
  stamps: [
    { id: 1, k: "hinode", c: 0, x: 0.5, y: 0.47, s: 1.9, f: false },
    { id: 2, k: "fuji", c: 0, x: 0.5, y: 0.6, s: 2.5, f: false },
    { id: 3, k: "ume", c: 0, x: 0.15, y: 0.36, s: 0.9, f: false },
    { id: 4, k: "hitsuji", c: 0, x: 0.3, y: 0.71, s: 1.5, f: false },
    { id: 5, k: "shiro", c: WHITE_TINT, x: 0.72, y: 0.72, s: 1.15, f: true },
  ],
};

/** スタンプを おく 場所の こうほ（はじめが いちばん 大きな ひつじ）と、あいている ところ */
const SPOTS: Record<PosId, readonly (readonly [number, number])[]> = {
  top: [[0.5, 0.6], [0.2, 0.44], [0.8, 0.44], [0.2, 0.7], [0.8, 0.7], [0.5, 0.39], [0.36, 0.76], [0.64, 0.76]],
  mid: [[0.5, 0.69], [0.2, 0.15], [0.8, 0.15], [0.2, 0.71], [0.8, 0.71], [0.5, 0.13], [0.35, 0.75], [0.65, 0.75]],
  tate: [[0.27, 0.56], [0.27, 0.27], [0.12, 0.4], [0.4, 0.4], [0.13, 0.7], [0.4, 0.72], [0.27, 0.1], [0.12, 0.14]],
};
const FREE: Record<PosId, readonly Rect[]> = {
  top: [{ x: 0.06, y: 0.33, w: 0.88, h: 0.44 }],
  mid: [{ x: 0.06, y: 0.04, w: 0.88, h: 0.2 }, { x: 0.06, y: 0.6, w: 0.88, h: 0.17 }],
  tate: [{ x: 0.05, y: 0.05, w: 0.45, h: 0.72 }],
};
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/**
 * はる 場所（あいさつ・ひとこと・ほかの スタンプと なるべく かさならない 所）。
 * こうほの じゅんに ためし、だめなら あいている ところの どこか（r）。いちばん かさならない 所
 */
export function findSpot(d: Design, k: StampKind, s: number, r: () => number, cands = SPOTS[d.pos]): [number, number] {
  const taken = [...textAreas(d), ...d.stamps.map(stampBox)];
  const free = FREE[d.pos];
  const tries = [...cands, ...Array.from({ length: 24 }, () => {
    const a = free[Math.floor(r() * free.length)];
    return [a.x + r() * a.w, a.y + r() * a.h] as const;
  })];
  let [best, cost] = [tries[0], Infinity];
  for (const [x, y] of tries) {
    const b = stampBox({ k, x, y, s });
    const c = taken.reduce((n, t) => n + overlap(t, b), 0) / (b.w * b.h) + (b.x < 0 || b.y < 0 || b.x + b.w > W || b.y + b.h > H ? 1 : 0);
    if (c < cost) [best, cost] = [[x, y], c];
    if (c === 0) break;
  }
  return [best[0], best[1]];
}
const SHEEP: readonly StampKind[] = ["hitsuji", "hitsujiBand", "hitsujiWalk", "hitsujiJump", "hitsujiSleep"];
const POOL: readonly StampKind[] = ["shiro", "shiroBanzai", "kadomatsu", "kagami", "ume", "matsu", "koma", "tako", "hagoita", "daruma", "hanko"];
const SMALL: readonly StampKind[] = ["hoshi", "maru", "kira"];

/** おまかせの 1 まい（r は 0〜1 の 乱数）。紙は 前と ちがうもの */
export function omakase(r: () => number, prev?: Design | null): Design {
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const shuffle = <T>(a: readonly T[]) => a.map((v) => [r(), v] as const).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  const bg = pick(BGS.filter((b) => b.id !== prev?.bg)).id;
  const style = pick(STYLES).id;
  const inks = INKS.map((c, i) => [c, i] as const).filter(([c, i]) => contrast(i === GOLD ? "#e8b73c" : c, bgOf(bg).base) >= (style === "min" ? 2.6 : 1.6) && (i !== GOLD || bg !== "kin"));
  const pos = pick(POSES).id;
  const d: Design = { bg, greet: pick(GREETS).id, style, ink: pick(inks)[1], pos, msgs: shuffle(MSGS.map((_, i) => i)).slice(0, r() < 0.55 ? 2 : 1), year: r() < 0.15 ? 0 : r() < 0.5 ? 1 : 2, stamps: [] };
  const add = (k: StampKind, at: readonly [number, number], s: number, c = Math.floor(r() * 9)) => d.stamps.push({ id: d.stamps.length + 1, k, c, x: at[0], y: at[1], s, f: r() < 0.35 });
  const hero = pick(SHEEP);
  const hs = 1.6 + r() * 0.4;
  // うしろに 大きな けしき（日の出と ふじさん）。ひつじは その 手前の よこ
  if (pos !== "mid" && r() < 0.45) {
    const [x, y, k] = pos === "tate" ? [0.27, 0.5, 0.7] : [0.5, 0.54, 1];
    add("hinode", [x, y - 0.1 * k], 1.8 * k, 0);
    add("fuji", [x, y], 2.3 * k);
    add(hero, pos === "tate" ? [0.22, 0.68] : [r() < 0.5 ? 0.27 : 0.73, 0.69], hs);
  } else add(hero, SPOTS[pos][0], hs);
  for (const k of shuffle(POOL).slice(0, 2 + Math.floor(r() * 2))) {
    const s = stampDef(k).base * (0.95 + r() * 0.3);
    add(k, findSpot(d, k, s, r, shuffle(SPOTS[pos].slice(1))), s);
  }
  // 小さな ほし・まる・きらきらを ちらす
  for (let i = 0, n = 2 + Math.floor(r() * 4); i < n; i++) {
    const k = pick(SMALL);
    const s = 0.3 + r() * 0.22;
    add(k, findSpot(d, k, s, r, []), s);
  }
  return d;
}
