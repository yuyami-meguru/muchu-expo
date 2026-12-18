/*
 * ねこが ねてるよ の 中身（めんを つくる・とく 道具と、ねこの 絵）。v0.53.0。画面なし・import なし（手元の 確かめ用の node からも 読める）
 * - ゆきの マスの 下に ねこが ねている。ゆきを どかした マスの 数字は、まわり 8 マスの ねこの 数（0 は からっぽ。まわりも いっしょに どく）
 * - 「かん」の いらない めんだけを つかう：人と おなじ 3 つの 決まり
 *     one … 1 つの 数字だけで わかる ／ two … となりあう 2 つの 数字を くらべる ／ all … のこりの ねこの 数で わかる
 *   だけで、さいしょに ひらく 広場から さいごまで とけるか 自分で といて みて、とけない めんは つくり直す（makeField）。
 *   ちいさい めんは one だけで とける。1 回 ためすのは 0.05 ミリ秒 くらい なので、なんども つくり直しても すぐ
 * - ヒント（hintOf）・みみの ぴくぴく（sureCats）も おなじ 決まりで、見えている 数字だけから もとめる（ひみつを ばらさない）
 * - きょうの ねこ（dailyOf）は 日づけから きまる（どの 端末でも おなじ めん・おなじ はじまりの マス）
 */

export type SizeId = "s" | "m" | "l" | "d";
/** cast：1 めんに 出る ねこの しゅるい・deep：two と all も つかう・first：さいしょの 広場の マスの 数・taps：どかす 回数（少なすぎない） */
export type Size = { id: SizeId; w: number; h: number; cats: number; cast: number; deep: boolean; first: readonly [number, number]; taps: number; two: readonly [number, number] };
export const SIZES: Record<SizeId, Size> = {
  s: { id: "s", w: 8, h: 8, cats: 8, cast: 3, deep: false, first: [9, 34], taps: 8, two: [0, 0] },
  m: { id: "m", w: 9, h: 11, cats: 16, cast: 4, deep: true, first: [9, 48], taps: 18, two: [0, 4] },
  l: { id: "l", w: 10, h: 14, cats: 30, cast: 5, deep: true, first: [9, 60], taps: 36, two: [1, 12] },
  d: { id: "d", w: 9, h: 11, cats: 16, cast: 4, deep: true, first: [9, 44], taps: 22, two: [0, 4] },
};
export const SIZE_IDS: readonly SizeId[] = ["s", "m", "l", "d"];

/** たねから きまる 乱数（mulberry32）・文字から たね（FNV-1a） */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashOf(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/* ───── めん ───── */

/** cat：ねこが いる（1）・num：まわりの ねこの 数（ねこの マスは 9）・start：さいしょに ひらく マス（まわりにも ねこは いない） */
export type Field = { id: SizeId; w: number; h: number; cats: number; start: number; cat: Uint8Array; num: Int8Array };

const tables = new Map<number, readonly (readonly number[])[]>();
/** まわりの マス（1 マスごとに 3〜8 こ） */
export function nearOf(w: number, h: number): readonly (readonly number[])[] {
  const key = w * 100 + h;
  const hit = tables.get(key);
  if (hit) return hit;
  const out: number[][] = [];
  for (let i = 0; i < w * h; i++) {
    const [x, y] = [i % w, Math.floor(i / w)];
    const a: number[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) a.push((y + dy) * w + x + dx);
    out.push(a);
  }
  tables.set(key, out);
  return out;
}

/** i の ゆきを どかす。seen に 書きこんで、どいた マスと ひろがりの じゅん（d）を かえす。stop（ふだ）の マスは のこす */
export function sweep(f: Field, seen: Int8Array, i: number, stop?: ArrayLike<number>): { i: number; d: number }[] {
  if (seen[i] >= 0) return [];
  const N = nearOf(f.w, f.h);
  const out = [{ i, d: 0 }];
  seen[i] = f.num[i];
  for (let q = 0; q < out.length; q++) {
    const a = out[q];
    if (seen[a.i] === 0)
      for (const j of N[a.i])
        if (seen[j] < 0 && !stop?.[j]) {
          seen[j] = f.num[j];
          out.push({ i: j, d: a.d + 1 });
        }
  }
  return out;
}

/* ───── とく ───── */

/** 見えている 数字（seen。ゆきは -1）と、わかった こと（sure。1 ねこ・2 あんぜん） */
type Mind = { w: number; h: number; cats: number; seen: Int8Array; sure: Uint8Array; at: number };
/** わかった こと 1 つ。cat なら cells は ぜんぶ ねこ、ちがえば ぜんぶ あんぜん。by は もとに した 数字の マス */
export type Step = { rule: "one" | "two" | "all"; cat: boolean; by: number[]; cells: number[] };

function think(x: Mind, deep: boolean): Step | null {
  const N = nearOf(x.w, x.h);
  const { seen, sure } = x;
  const n = seen.length;
  // one：数字と、まわりの ねこ（わかった ぶん）・わからない ゆき
  const front: { i: number; need: number; u: number[] }[] = [];
  for (let c = 0; c < n; c++) {
    const i = (x.at + c) % n;
    if (seen[i] < 1) continue;
    let need = seen[i];
    const u: number[] = [];
    for (const j of N[i])
      if (seen[j] < 0) {
        if (sure[j] === 1) need--;
        else if (!sure[j]) u.push(j);
      }
    if (!u.length) continue;
    if (need === 0 || need === u.length) {
      for (const j of u) sure[j] = need ? 1 : 2;
      x.at = i;
      return { rule: "one", cat: need > 0, by: [i], cells: u };
    }
    front.push({ i, need, u });
  }
  if (!deep) return null;
  // two：a と b。b だけの ゆきの 数が ねこの 数の さ と おなじなら、b だけの ゆきは ぜんぶ ねこ・a だけの ゆきは ぜんぶ あんぜん
  for (const a of front)
    for (const b of front) {
      if (a === b || Math.abs((a.i % x.w) - (b.i % x.w)) > 2 || Math.abs(Math.floor(a.i / x.w) - Math.floor(b.i / x.w)) > 2) continue;
      const onlyB = b.u.filter((j) => !a.u.includes(j));
      if (b.need - a.need !== onlyB.length) continue;
      const onlyA = a.u.filter((j) => !b.u.includes(j));
      const cells = onlyA.length ? onlyA : onlyB;
      if (!cells.length) continue;
      for (const j of cells) sure[j] = onlyA.length ? 2 : 1;
      return { rule: "two", cat: !onlyA.length, by: [a.i, b.i], cells };
    }
  // all：のこりの ねこが 0 なら のこりは ぜんぶ あんぜん・のこりの ゆきと おなじ 数なら ぜんぶ ねこ
  let left = x.cats;
  const u: number[] = [];
  for (let i = 0; i < n; i++)
    if (seen[i] < 0) {
      if (sure[i] === 1) left--;
      else if (!sure[i]) u.push(i);
    }
  if (!u.length || (left !== 0 && left !== u.length)) return null;
  for (const j of u) sure[j] = left ? 1 : 2;
  return { rule: "all", cat: left > 0, by: [], cells: u };
}
const mindOf = (f: Field, seen: Int8Array, at = 0): Mind => ({ w: f.w, h: f.h, cats: f.cats, seen, sure: new Uint8Array(seen.length), at });

/** はじまりの マスから さいごまで といて みる（とけなければ null）。first：広場の 大きさ・taps：どかした 回数・two / all：その 決まりを つかった 回数 */
export function solve(f: Field, deep: boolean): { first: number; taps: number; two: number; all: number } | null {
  const seen = new Int8Array(f.w * f.h).fill(-1);
  const x = mindOf(f, seen);
  let open = sweep(f, seen, f.start).length;
  const r = { first: open, taps: 1, two: 0, all: 0 };
  while (open < seen.length - f.cats) {
    const st = think(x, deep);
    if (!st) return null;
    if (st.rule !== "one") r[st.rule]++;
    if (st.cat) continue;
    for (const j of st.cells) {
      const k = sweep(f, seen, j).length;
      open += k;
      if (k) r.taps++;
    }
  }
  return r;
}

function scatter(s: Size, cats: number, start: number, r: () => number): Field {
  const N = nearOf(s.w, s.h);
  const n = s.w * s.h;
  const pool: number[] = [];
  for (let i = 0; i < n; i++) if (i !== start && !N[start].includes(i)) pool.push(i);
  const cat = new Uint8Array(n);
  for (let c = 0; c < cats; c++) {
    const j = c + Math.floor(r() * (pool.length - c));
    const t = pool[j];
    pool[j] = pool[c];
    pool[c] = t;
    cat[t] = 1;
  }
  const num = new Int8Array(n);
  for (let i = 0; i < n; i++) num[i] = cat[i] ? 9 : N[i].reduce((a, j) => a + cat[j], 0);
  return { id: s.id, w: s.w, h: s.h, cats, start, cat, num };
}
/** start から かならず とける めん。うまく できない ときは、あそびやすさの 条件を ゆるめ、それでも だめなら ねこを 1 ぴきずつ へらす（かならず おわる） */
export function makeField(id: SizeId, start: number, r: () => number): { f: Field; tries: number } {
  const s = SIZES[id];
  const within = (v: number, [a, b]: readonly [number, number]) => v >= a && v <= b;
  for (let t = 0; ; t++) {
    const f = scatter(s, Math.max(1, s.cats - Math.floor(t / 900)), start, r);
    const a = solve(f, s.deep);
    if (a && (t % 900 >= 600 || (within(a.first, s.first) && a.taps >= s.taps && within(a.two, s.two)))) return { f, tries: t + 1 };
  }
}

/** ヒント：いま 見えている 数字から、つぎに どかせる ゆき（cells）と わけ（by・rule）と、その わけに つかった ねこ（cats）。at の ちかくから さがす */
export function hintOf(f: Field, seen: Int8Array, at: number): (Step & { cats: number[] }) | null {
  const x = mindOf(f, seen, Math.max(0, at));
  const N = nearOf(f.w, f.h);
  for (;;) {
    const st = think(x, true);
    if (!st) return null;
    if (st.cat) continue;
    const from = st.by.length ? [...new Set(st.by.flatMap((i) => N[i]))] : seen.reduce<number[]>((a, _, i) => (a.push(i), a), []);
    return { ...st, cats: from.filter((j) => x.sure[j] === 1) };
  }
}
/** いま 見えている 数字から「ここに いる」と わかる ねこ */
export function sureCats(f: Field, seen: Int8Array): number[] {
  const x = mindOf(f, seen);
  while (think(x, true));
  return [...x.sure.keys()].filter((i) => x.sure[i] === 1);
}

/* ───── ねこの しゅるい ───── */

/** n しゅるい えらぶ。会っていない ねこを 半分より 多く */
export function castOf(n: number, met: readonly number[], r: () => number): number[] {
  const shuffled = CATS.map((_, i) => ({ i, k: r() })).sort((a, b) => a.k - b.k);
  const fresh = shuffled.filter((c) => !met.includes(c.i)).slice(0, Math.ceil((n + 1) / 2));
  const rest = shuffled.filter((c) => !fresh.includes(c));
  return [...fresh, ...rest].slice(0, n).map((c) => c.i);
}
/** ねこの マスに しゅるいを わりあてる（cast の ねこは かならず 1 ぴきは いる）。ねこの いない マスは -1 */
export function seatOf(f: Field, cast: readonly number[], r: () => number): Int8Array {
  const kind = new Int8Array(f.cat.length).fill(-1);
  [...f.cat.keys()]
    .filter((i) => f.cat[i])
    .map((i) => ({ i, k: r() }))
    .sort((a, b) => a.k - b.k)
    .forEach((c, j) => (kind[c.i] = cast[j % cast.length]));
  return kind;
}
/** きょうの ねこ（日づけから。だれでも おなじ） */
export function dailyOf(day: string): { f: Field; kind: Int8Array } {
  const r = rng(hashOf(`neko${day}`));
  const s = SIZES.d;
  const { f } = makeField("d", Math.floor(r() * s.w * s.h), r);
  return { f, kind: seatOf(f, castOf(s.cast, [], r), r) };
}

/* ───── 絵（1 文字 1 マス。c は その ねこの 色。ほかの 文字は sprites.tsx の PAL） ───── */

type Rows = readonly string[];
/** 8 ひきの ねこ（音の じゅんの 8 色）。rows は ねている 絵（18 × 10） */
export const CATS: readonly { name: string; look: string; color: string; rows: Rows }[] = [
  { name: "トマト", look: "ぶち", color: "#e2453c", rows: [
    "..kk...kk.........",
    ".kcck.kwck..kkkk..",
    ".kcckkkwck.kcccck.",
    "kcccwwwwwwkccccwwk",
    "kccwwwwwwwwcccwwwk",
    "kwkkwwkkwwwwwwwwwk",
    "kwwwhhwwwwwwwwwcck",
    ".kwwwwwwwwwwwwccck",
    "..kkwwwwwwwwwwcck.",
    "....kkkkkkkkkkkk..",
  ] },
  { name: "みかん", look: "しましま", color: "#f39a2b", rows: [
    "..kk...kk.........",
    ".kcck.kcck..kkkk..",
    ".kcwkckwck.kwcwck.",
    "kwwwcwcwwwkwcwcwck",
    "kwwwwwwwwwwwcwcwck",
    "kckkwwkkcwwwcwcwck",
    "kwwwhhwwwwwwwwcwck",
    ".kwwwwwwwwwwwwwwwk",
    "..kkwwwwwwwwwwwck.",
    "....kkkkkkkkkkkk..",
  ] },
  { name: "レモン", look: "まるごと", color: "#f7d03a", rows: [
    "..kk...kk.........",
    ".kcck.kcck..kkkk..",
    ".kcckkkcck.kcccck.",
    "kccccccccckcccccck",
    "kcccccccccccccccck",
    "kckkcckkccccccccck",
    "kcwwhhwwccccccccck",
    ".kwwwwwwcccccccwwk",
    "..kkwwcccccccccwk.",
    "....kkkkkkkkkkkk..",
  ] },
  { name: "まっちゃ", look: "はんぶん", color: "#5fbe85", rows: [
    "..kk...kk.........",
    ".kwwk.kcck..kkkk..",
    ".kwwkkkcck.kcccck.",
    "kwwwwwcccckcccccck",
    "kwwwwwccccccccccck",
    "kwkkwwkkccccccccck",
    "kwwwhhwcwwwwwwwwwk",
    ".kwwwwwwwwwwwwwwwk",
    "..kkwwwwwwwwwwwwk.",
    "....kkkkkkkkkkkk..",
  ] },
  { name: "ソーダ", look: "みずたま", color: "#7fd0f5", rows: [
    "..kk...kk.........",
    ".kcck.kcck..kkkk..",
    ".kcwkkkwck.kwccwk.",
    "kwwwwwwwwwkwwccwwk",
    "kwwwwwwwwwwwwwwwwk",
    "kwkkwwkkwwccwwwcck",
    "kwwwhhwwwwccwwwcck",
    ".kwwwwwwwwwwwwwwwk",
    "..kkwwwwwwwwccwwk.",
    "....kkkkkkkkkkkk..",
  ] },
  { name: "よぞら", look: "おほしさま", color: "#3b5cc4", rows: [
    "..kk...kk.........",
    ".kcck.kcck..kkkk..",
    ".kcckkkcck.kccwck.",
    "kccccccccckccwwwck",
    "kcccwwcccccwwwwwwk",
    "kwkkwwkkwccccwwwck",
    "kwwwhhwwwccccwcwck",
    ".kwwwwwwccccccccck",
    "..kkwwcccccccccck.",
    "....kkkkkkkkkkkk..",
  ] },
  { name: "ぶどう", look: "はちわれ", color: "#8e7cf0", rows: [
    "..kk...kk.........",
    ".kcck.kcck..kkkk..",
    ".kcckkkcck.kcccck.",
    "kcccwwcccckcccccck",
    "kccwwwwcccccccccck",
    "kwkkwwkkwwwcccccck",
    "kwwwhhwwwwwwwcccck",
    ".kwwwwwwwwwwwwwwwk",
    "..kkwwwwwwwwwwwwk.",
    "....kkkkkkkkkkkk..",
  ] },
  { name: "もも", look: "ハート", color: "#ee82b4", rows: [
    "..kk...kk.........",
    ".kcck.kcck..kkkk..",
    ".kcwkkkwck.kwwwwk.",
    "kwwwwwwwwwkwcwcwwk",
    "kwwwwwwwwwwcccccwk",
    "kwkkwwkkwwwcccccwk",
    "kcwwhhwwcwwwcccwwk",
    ".kwwwwwwwwwwwcwwwk",
    "..kkwwwwwwwwwwwwk.",
    "....kkkkkkkkkkkk..",
  ] },
];
/** おきた ねこ（にゃ？）・のび・あるく（2 コマ）・みみ（ゆきから ちょこん）・しっぽ・あしあと・ほうき */
export const POSE = {
  wake: ["..kk.....kk.....", ".kcck...kcck....", ".kcwkkkkkwck....", "kwwwwwwwwwwwk...", "kwwkwwwwwkwwk...", "kwwkwwwwwkwwk.kk", "kwhwwwkwwwhwkkck", ".kwwwkhkwwwk.kck", "..kwwwkwwwk..kwk", "..kwwwwwwwwkkwwk", "..kwwwwwwwwwwwk.", "..kwkwwkwwwwwk..", "..kkkkkkkkkkkk.."],
  stretch: ["................kk", "...............kck", "...............kwk", ".kk..kk...kkkkkwk.", "kcck.kcckkwcccwwk.", "kcwkkkwckwcccccwk.", "kwwwwwwwwwwcccwwk.", "kwkkwkkwwwwwwwwwk.", "kwwwhwwwwwkkkwwwk.", ".kwwwwwwwkk..kwwk.", "kkwwwwwwk....kwwk.", "kwwkkkkk.....kkkk.", "kkk..............."],
  walk1: [".kk..kk.........kk", "kcck.kcck......kck", "kcwkkkwck......kwk", "kwwwwwwwwkkkkkkkwk", "kwkwwwkwwwwcccwwwk", "kwkwwwkwwwcccccwk.", "kwwwhwwwwwwcccwwk.", ".kwwwwwwwwwwwwwwk.", "..kkkwwwkkkkkwwwk.", "....kwwk.....kwwk.", "...kwwk.......kwwk", "...kkk.........kkk"],
  walk2: [".kk..kk..........k", "kcck.kcck.......kk", "kcwkkkwck......kck", "kwwwwwwwwkkkkkkkwk", "kwkwwwkwwwwcccwwwk", "kwkwwwkwwwcccccwk.", "kwwwhwwwwwwcccwwk.", ".kwwwwwwwwwwwwwwk.", "..kkkwwwkkkkwwwk..", "....kwwwk..kwwk...", "....kwkwk..kwwk...", "....kkkkk..kkkk..."],
  ears: [".kk......kk.", "kcck....kcck", "kchck..kchck", "kchcckkcchck", "kcccccccccck", "kcccccccccck"],
  tail: ["..kkk.", ".kccck", ".kccck", "..kwwk", ".kwwk.", ".kwk..", ".kwk.."],
  paw: ["c..c..c", "c..c..c", ".......", "..ccc..", ".ccccc.", ".cc.cc."],
  broom: ["..........kk", ".........ktk", "........ktk.", ".......ktk..", "...kkkktk...", "..kyyykk....", ".kyyyyyk....", "kyyOyyyk....", "kyOyyOk.....", "kyyyOyk.....", ".kkkkk......"],
} satisfies Record<string, Rows>;
