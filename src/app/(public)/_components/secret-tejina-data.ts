/*
 * しろの てじな（secret-tejina.tsx）の 数の 決まり・だんどり・絵・ことば。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * どの てじなも「しかけの ない しかけ」：数の 決まりだけで、どんな 答えでも かならず 当たる。
 * - こころの すうじ（suuji）：1・2・4・8・16 の カード。「ある」の カードの いちばん 小さい すうじを たすと、その すうじに なる（1〜31。ちいさい 子は 1〜15）
 * - おぼえた え（e）：15 まいを 3 れつに くばって「どの れつ？」を 3 回。えらんだ れつを いつも まん中に はさむと、さいごは かならず 8 まいめ
 * - ゆびで おにごっこ（oni）：3 × 3 の ますを 2 色に ぬると、1 回 うごくたびに ちがう 色へ いく。名まえの 文字の かずで、
 *   はじめに みんな かど・まん中の 色へ あつまる。あとは、ぜったいに いない 色の えを とる だけ。だんどり 3 つ × むき 8 つ
 * - きえた カード（kieta）：はじめの 6 まいと あとの 5 まいは、1 まいも おなじで ない（どの 2 まいも、おなじ 所は どうぶつ・かざり・色の うち 1 つまで）
 * ぜんぶの 数・カード・道で 確かめる 道具：.work/agent-v53-tj/proof.mjs（この ファイルは React を つかわない。node で 読める ように）
 * 絵は しろと しりとりの 絵（secret-shiritori-data.ts の WORDS。16 × 16 マス）と、ここで 描いた もの（1 文字 1 マス。色の 字は sprites.tsx の PAL）
 */
import { WORDS } from "./secret-shiritori-data";

export type Rows = readonly string[];
export type Rand = () => number;
export type TrickId = "suuji" | "e" | "oni" | "kieta";
export const TRICK_IDS: readonly TrickId[] = ["suuji", "e", "oni", "kieta"];
export const NAMES: Readonly<Record<TrickId, readonly [string, string]>> = {
  suuji: ["こころの", "すうじ"],
  e: ["おぼえた", "え"],
  oni: ["ゆびで", "おにごっこ"],
  kieta: ["きえた", "カード"],
};
export const nameOf = (id: TrickId) => NAMES[id].join(" ");

export const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;

export function shuffle<T>(a: readonly T[], rand: Rand): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rand() * (i + 1)));
    const t = b[i];
    b[i] = b[j];
    b[j] = t;
  }
  return b;
}

/* ───── 1 こころの すうじ ───── */

/** カギの すうじ（その カードの いちばん 小さい すうじ）。ちいさい 子 むけは 4 まい */
export const keysOf = (small: boolean): readonly number[] => (small ? [1, 2, 4, 8] : [1, 2, 4, 8, 16]);
export const maxOf = (small: boolean) => (small ? 15 : 31);
/** カギ key の カードに のる すうじ（小さい じゅん。はじめが カギ） */
export const numsOf = (key: number, small: boolean): number[] => Array.from({ length: maxOf(small) }, (_, i) => i + 1).filter((n) => n & key);
export const sumOf = (keys: readonly number[]) => keys.reduce((a, b) => a + b, 0);

/* ───── 2 おぼえた え ───── */

export const COLS = 3;
export const PER = 5;
/** ならんだ カード（上の だんから よこに くばる。i まいめは i % 3 の れつ） → れつ col の 5 まい */
export const colOf = <T>(order: readonly T[], col: number): T[] => order.filter((_, i) => i % COLS === col);
/** あつめる：えらんだ れつを まん中に はさむ（あとの 2 れつは 左から） */
export const gather = <T>(order: readonly T[], col: number): T[] => {
  const rest = [0, 1, 2].filter((c) => c !== col);
  return [...colOf(order, rest[0]), ...colOf(order, col), ...colOf(order, rest[1])];
};
/** 3 回 あつめた あと、かならず ここ（8 まいめ） */
export const MIDDLE = 7;

/* ───── 3 ゆびで おにごっこ ───── */

/** move：うごく 回数（0 は「名まえの 文字の かず」）・out：とる ます（左上から 0〜8） */
export type Step = { readonly move: number; readonly out: readonly number[] };
// prettier-ignore
export const SCRIPTS: readonly (readonly Step[])[] = [
  [{ move: 0, out: [1, 7] }, { move: 3, out: [0, 2] }, { move: 2, out: [6] }, { move: 1, out: [3] }, { move: 1, out: [4, 8] }],
  [{ move: 0, out: [1] }, { move: 3, out: [0, 2] }, { move: 2, out: [6, 8] }, { move: 1, out: [3] }, { move: 2, out: [5, 7] }],
  [{ move: 0, out: [5] }, { move: 1, out: [2, 8] }, { move: 2, out: [6] }, { move: 3, out: [1, 7] }, { move: 1, out: [4] }, { move: 3, out: [3] }],
];
/** むき 8 つ（まわす・うらがえす）：ます s の いき先 */
export const turn = (s: number, sym: number): number => {
  let [x, y] = [s % 3, Math.floor(s / 3)];
  if (sym & 4) x = 2 - x;
  for (let i = 0; i < (sym & 3); i++) [x, y] = [2 - y, x];
  return y * 3 + x;
};
export const scriptOf = (n: number, sym: number): Step[] => SCRIPTS[n].map((s) => ({ move: s.move, out: s.out.map((q) => turn(q, sym)).sort((a, b) => a - b) }));
/** となりの ます（上・下・左・右。ななめは だめ） */
export const nearOf = (s: number): number[] => {
  const [x, y] = [s % 3, Math.floor(s / 3)];
  return [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]].filter(([a, b]) => a >= 0 && b >= 0 && a < 3 && b < 3).map(([a, b]) => b * 3 + a);
};
/** かど・まん中の ます（2 色に ぬった ときの オレンジ）。ここの えは 名まえが 2 か 4 文字、ほかは 3 文字 */
export const isWarm = (s: number) => s % 2 === 0;
export const lenOf = (name: string) => [...name].length;
const EVEN = "ねこ ぞう たこ かに かめ もも かさ くつ いえ こま にじ ふね ばす ほん らいおん ぺんぎん おにぎり ふうせん ひまわり どんぐり".split(" ");
const ODD = "うさぎ きりん ぱんだ ひよこ くじら かえる りんご みかん ばなな いちご すいか ぶどう とけい きのこ くるま きつね".split(" ");
/** 9 まいの えを ならべる（4 文字は 2 まい まで。かぞえるのが たいへんに ならない ように） */
export function boardOf(rand: Rand): string[] {
  const four = shuffle(EVEN.filter((k) => lenOf(k) === 4), rand).slice(0, rand() < 0.5 ? 1 : 2);
  const even = shuffle([...four, ...shuffle(EVEN.filter((k) => lenOf(k) === 2), rand).slice(0, 5 - four.length)], rand);
  const odd = shuffle(ODD, rand).slice(0, 4);
  return Array.from({ length: 9 }, (_, s) => (isWarm(s) ? even[s / 2] : odd[(s - 1) / 2]));
}

/* ───── 4 きえた カード ───── */

/** a：どうぶつ（ANIMALS の 番号）・b：かざり（WEARS の 番号）・c：色（DYES の 番号） */
export type Face = { readonly a: number; readonly b: number; readonly c: number };
export const ANIMALS = ["ねこ", "うさぎ", "くま", "ぱんだ"] as const;
export const WEARS = ["ぼうし", "リボン", "マフラー"] as const;
/** かざりの 色（HEX の 番号）と よみ */
export const DYES: readonly (readonly [number, string])[] = [[0, "あかい"], [2, "きいろい"], [3, "みどりの"], [4, "みずいろの"], [6, "むらさきの"], [7, "ピンクの"]];
export const faceName = (f: Face) => `${DYES[f.c][1]} ${WEARS[f.b]}の ${ANIMALS[f.a]}`;
// prettier-ignore
const FIRST: readonly (readonly [number, number, number])[] = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 0, 3], [0, 1, 4], [1, 2, 5]];
// prettier-ignore
const AFTER: readonly (readonly [number, number, number])[] = [[0, 2, 3], [1, 0, 2], [2, 1, 0], [3, 1, 5], [2, 0, 4]];
/** はじめの 6 まいと、あとの 5 まい（どうぶつ・かざり・色を 入れかえても、決まりは かわらない）。rand が なければ 印刷の カードと 同じ 組 */
export function deckOf(rand?: Rand): { first: Face[]; after: Face[] } {
  const mix = (n: number) => (rand ? shuffle([...Array(n).keys()], rand) : [...Array(n).keys()]);
  const [A, B, C] = [mix(4), mix(3), mix(6)];
  const make = (s: typeof FIRST) => s.map(([a, b, c]): Face => ({ a: A[a], b: B[b], c: C[c] }));
  return { first: rand ? shuffle(make(FIRST), rand) : make(FIRST), after: rand ? shuffle(make(AFTER), rand) : make(AFTER) };
}
/** おなじ 所の 数（3 なら おなじ カード） */
export const sameOf = (p: Face, q: Face) => Number(p.a === q.a) + Number(p.b === q.b) + Number(p.c === q.c);

/* ───── 絵 ───── */

const PIC: ReadonlyMap<string, Rows> = new Map(WORDS.map((w) => [w.k, w.p.split("/")]));
export const picOf = (k: string): Rows => PIC.get(k) ?? ["."];
/** おぼえた え で つかう え（15 まい えらぶ） */
export const PICS = "ねこ うさぎ きりん らいおん ぱんだ ぺんぎん ひよこ くじら たこ かに かめ かえる りんご みかん ばなな いちご すいか ぶどう もも ぷりん さくらんぼ かさ くつ とけい こま いえ ふうせん はな ひまわり ゆきだるま くるま ばす ふね にじ ほし おにぎり きのこ".split(" ");
/** ぼうしから とびだす もの（しろを おした とき） */
export const POPS = "はな さかな りんご ばなな ひよこ かえる くつ ぷりん ほし こま にじ たこ おにぎり ふうせん".split(" ");

/** base の (x, y) に top を かさねる（「.」は すきとおる） */
export function over(base: Rows, top: Rows, x: number, y: number): string[] {
  return base.map((r, j) => {
    const t = top[j - y];
    return t === undefined ? r : [...r].map((ch, i) => (t[i - x] && t[i - x] !== "." ? t[i - x] : ch)).join("");
  });
}
/** 18 × 22 マス：どうぶつの 顔（y は 5 から。マフラーは 3 から）に かざり（色の 字は c） */
const WEAR_ART: readonly (readonly [number, number, Rows])[] = [
  [4, 0, ["..kkkkkk..", "..kcwcck..", "..kcccck..", "..kcccck..", "..kwwwwk..", "kkkcccckkk", "kcccccccck", "kkkkkkkkkk"]],
  [3, 2, [".kkk....kkk.", "kcccckkcccck", "kcwcckkccwck", "kcccckkcccck", "kcccckkcccck", ".kkk....kkk."]],
  [3, 15, ["kkkkkkkkkkkk", "kccwccwccwck", "kkkkkkkccckk", "......kccck.", "......kkkkk."]],
];
const faces = new Map<string, Rows>();
export function faceArt(f: Face): Rows {
  const key = `${f.a}${f.b}`;
  const hit = faces.get(key);
  if (hit) return hit;
  const [x, y, art] = WEAR_ART[f.b];
  const rows = over(over(Array(22).fill(".".repeat(18)), picOf(ANIMALS[f.a]), 1, f.b === 2 ? 3 : 5), art, x, y);
  faces.set(key, rows);
  return rows;
}

/* しろ（SPRITES.shiro の 18 × 18 マスに かさねる。場所は その 左上から）。ぼうし・つえ・マント */
export const HAT: Rows = ["...kkkkkkkkk...", "...kppppplpk...", "...kppppplpk...", "...kppppplpk...", "...kppppplpk...", "...kppppplpk...", "...krrrrrhrk...", "...krrrrrhrk...", "kkkkkkkkkkkkkkk", "kppppppppppplpk", ".kkkkkkkkkkkkk."];
export const WAND: Rows = [".......y..", "......yyy.", ".....yywyy", "......yyy.", ".....wy.y.", "....ww....", "...kk.....", "..kk......", ".kk.......", "kk........"];
export const HANDS: Rows = [".kkk.", "kwwwk", "kwwwk", ".kkk."];
export const CAPE: Rows = ["....kkkkkkkkkkkk....", "..kkrrrrrrrrrrrrkk..", ".krrrrrrrrrrrrrrrrk.", ".krrrrrrrrrrrrrrrrk.", "krrrrrrrrrrrrrrrrrrk", "krrrrrrrrrrrrrrrrrrk", "krrrhrrrrhrrrrhrrrrk", "kkkkkkkkkkkkkkkkkkkk"];
export const CLASP: Rows = ["rrrrryOrrrrr"];
/** かお（SPRITES.shiro の その 行を 入れかえる） */
export const MOODS: Readonly<Record<"base" | "happy" | "think" | "shock" | "wink" | "blind" | "blow", Readonly<Record<number, string>>>> = {
  base: {},
  happy: { 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwhwwwwwwhwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." },
  think: { 7: ".k..kwwwwwwwwwwk..", 8: "....kwwwwkkwkkwk..", 9: "....kwwwwwwwwwwk..", 10: "....kwwwwwwkwwwk.." },
  shock: { 7: ".k..kwwwwkkwkkwk..", 8: "....kwwwwkkwkkwk..", 9: "....kwwwwwwwwwwk..", 10: "....kwwwwwwkkwwk..", 11: "...kkwwwwwwkkwwkk." },
  wink: { 7: ".k..kwwwwwkwwwwk..", 8: "....kwwwwwkwkkwk..", 9: "....kwwwhwwwwhwk..", 10: "....kwwwwwkwwkwk..", 11: "...kkwwwwwwkkwwkk." },
  blind: { 3: "....kwwwwwwwwwwk..", 4: "....kwwwwwwwwwwk..", 5: "..kkkkkkkkkkkkkk..", 6: ".kyyyyyyyyyyyyyk..", 7: "kyykyyyyyyyyyyyk..", 8: "kykkOOOOOOOOOOkk..", 9: ".k..kkkkkkkkkkkk..", 10: "....kwwwwwwwwwwk..", 11: "...kkwwwwwwkkwwkk." },
  blow: { 7: ".k..kwwwwkwwwkwk..", 8: "....kwwwkwkwkwkk..", 9: "....kwwwwwwwwwwk..", 10: "....kwwwhwwkkhwk..", 11: "...kkwwwwwwkkwwkk." },
};
/** ひっくりかえした ぼうし（つくえの 上。20 × 13 マス） */
export const HAT_UP: Rows = [".kkkkkkkkkkkkkkkkkk.", "kBBBBBBBBBBBBBBBBBBk", "kpppppppppppppppplpk", ".kkkkkkkkkkkkkkkkkk.", "...krrrrrrrrrrhrk...", "...krrrrrrrrrrhrk...", "...kpppppppppplpk...", "...kpppppppppplpk...", "...kpppppppppplpk...", "...kpppppppppplpk...", "...kpppppppppplpk...", "....kppppppppppk....", ".....kkkkkkkkkk....."];
/** たいこ（と ばち） */
export const DRUM: Rows = ["..k..........k..", "...k........k...", "....k......k....", ".kkkkkkkkkkkkkk.", "kwwwwwwwwwwwwwwk", "kwwwwwwwwwwwwwwk", ".kkkkkkkkkkkkkk.", "krrwrrrwrrrwrrrk", "krwrwrwrwrwrwrwk", "krrrwrrrwrrrwrrk", ".kkkkkkkkkkkkkk."];
/** ゆび（えの 上に おく ゆび。13 × 15 マス。さきは 左から 5 マスめ） */
export const FINGER: Rows = ["....kk.......", "...kwwk......", "...kwwk......", "...kwwk......", "...kwwkkk....", "...kwwkwwkkk.", ".kkkwwkwwkwwk", "kwwkwwwwwkwwk", "kwwwwwwwwwwwk", ".kwwwwwwwwlwk", "..kwwwwwwwlk.", "...kwwwwwlk..", "...krrrrrhk..", "...krrrrrhk..", "...kkkkkkkk.."];
/** 紙の うさぎ（ぼうしや つくえの うしろから ひょっこり） */
export const BUNNY: Rows = picOf("うさぎ");

/* ───── 印刷して あそぶ カード（A4 の 大きさの 画像） ───── */

const INK = "#1f2547";
const PAL: Readonly<Record<string, string>> = { k: INK, w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", g: "#5fbe85", G: "#2f8f57", o: "#f39a2b", O: "#c76a12", r: "#e2453c", y: "#f7d03a", b: "#3b5cc4", B: "#25398a", t: "#c99a52", T: "#8a5a22", p: "#8e7cf0", s: "#7fd0f5", h: "#ee82b4" };
/** 画像に 出る 字（文字の 形を 先に 読む ため） */
export const SHEET_TEXT = "しろの てじな カード こころのすうじ きえたカード やりかた 点線で きってね 0123456789 エンカレ夢中万博 、。「」（）〜？！①②③④●";
const STEPS: Readonly<Record<"suuji" | "kieta", readonly string[]>> = {
  suuji: ["① すうじを 1 つ、心の中で", "　 きめて もらう（1〜{n}）", "② カードを 1 まいずつ 見せて", "　「ある？」と きく", "③「ある」の カードの", "　 左上の すうじを たす", "④ それが 心の すうじ！"],
  kieta: ["① ●の ない 6 まいを 見せて", "　 1 まい おぼえて もらう", "② うらがえして、こっそり", "　 ●の 5 まいと とりかえる", "③ 5 まいを 見せる。きえた！", "（●は 右下の ちいさな しるし）"],
};
/** カードの 画像を つくる（w × h は A4 の たて。1 インチ 150 点） */
export function sheetOf(kind: "suuji" | "kieta", small: boolean, font: string, deck: { first: readonly Face[]; after: readonly Face[] } = deckOf()): HTMLCanvasElement | null {
  const cv = Object.assign(document.createElement("canvas"), { width: 1240, height: 1754 });
  const x = cv.getContext("2d");
  if (!x) return null;
  const text = (s: string, px: number, a: number, b: number, align: CanvasTextAlign = "left", max = 9999) => {
    x.fillStyle = INK;
    x.textAlign = align;
    x.textBaseline = "middle";
    x.font = `${px}px ${font}`;
    x.fillText(s, a, b, max);
  };
  const art = (rows: Rows, a: number, b: number, u: number, dye = "") => {
    rows.forEach((r, j) =>
      [...r].forEach((ch, i) => {
        if (ch === ".") return;
        x.fillStyle = ch === "c" ? dye : PAL[ch];
        x.fillRect(a + i * u, b + j * u, u, u);
      }),
    );
  };
  const frame = (a: number, b: number, w: number, h: number) => {
    x.strokeStyle = INK;
    x.lineWidth = 5;
    x.strokeRect(a, b, w, h);
  };
  /** きりとり線（cols × rows の ます。となりと 1 本を いっしょに つかう） */
  const cuts = (a: number, b: number, w: number, h: number, cols: number, rows: number) => {
    x.strokeStyle = "#8a93ab";
    x.lineWidth = 3;
    x.setLineDash([12, 10]);
    x.beginPath();
    for (let i = 0; i <= cols; i++) {
      x.moveTo(a + i * w, b);
      x.lineTo(a + i * w, b + h * rows);
    }
    for (let i = 0; i <= rows; i++) {
      x.moveTo(a, b + i * h);
      x.lineTo(a + w * cols, b + i * h);
    }
    x.stroke();
    x.setLineDash([]);
  };
  const how = (a: number, b: number, w: number, px: number) => {
    text("やりかた", px * 1.35, a + w / 2, b + px * 1.6, "center");
    STEPS[kind].forEach((s, i) => text(s.replace("{n}", String(maxOf(small))), px, a + px * 0.7, b + px * (3.5 + i * 1.55), "left", w - px));
  };
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, cv.width, cv.height);
  art(HAT, 62, 44, 8);
  text(`しろの てじな「${nameOf(kind)}」`, 58, 208, 76);
  text("点線で きってね。", 32, 210, 132);
  text("エンカレ夢中万博", 26, 1190, 1728, "right");
  if (kind === "suuji") {
    const keys = keysOf(small);
    cuts(40, 170, 580, 510, 2, 3);
    for (let i = 0; i < 6; i++) {
      const [a, b] = [40 + (i % 2) * 580, 170 + Math.floor(i / 2) * 510];
      if (i >= keys.length) {
        if (i === 5) how(a + 10, b + 14, 560, 34);
        else art(HAT_UP, a + 170, b + 177, 12);
        continue;
      }
      x.fillStyle = HEX[[0, 2, 3, 4, 7][i]];
      x.fillRect(a + 20, b + 20, 540, 34);
      frame(a + 20, b + 20, 540, 470);
      const nums = numsOf(keys[i], small);
      const rows = nums.length / 4;
      nums.forEach((n, j) => text(String(n), small ? 92 : 74, a + 20 + 67.5 + (j % 4) * 135, b + 54 + (436 / rows) * (Math.floor(j / 4) + 0.5), "center"));
    }
  } else {
    cuts(43, 165, 385, 385, 3, 4);
    const cards = [...deck.first, ...deck.after];
    for (let i = 0; i < 12; i++) {
      const [a, b, f] = [43 + (i % 3) * 385, 165 + Math.floor(i / 3) * 385, cards[i]];
      if (!f) {
        how(a + 8, b + 12, 370, 25);
        continue;
      }
      frame(a + 18, b + 18, 349, 349);
      art(faceArt(f), a + 193 - 18 * 7, b + 188 - 22 * 7, 14, HEX[DYES[f.c][0]]);
      if (i < 6) continue;
      // あとの 5 まいの ひみつの しるし（おきゃくさんに 気づかれない 大きさ）
      x.fillStyle = INK;
      x.beginPath();
      x.arc(a + 350, b + 350, 6, 0, Math.PI * 2);
      x.fill();
    }
  }
  return cv;
}
