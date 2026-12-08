/*
 * おせちの じゅうばこ（secret-osechi.tsx）の 決まり・ごちそう・絵・ステージ・とく道具。v0.49.0（2026-12-08 ユーザー「19 周目も足す」）
 * 画面も React も 使わない（node からも 読める。.work/agent-osechi/check.mjs が、ぜんぶの ステージと たくさんの 日の「きょうの じゅうばこ」を といて 確かめる）
 * - はこ：n × n の マス（3〜6）。ごちそう（いくつかの マスが つながった かたち）を、すきまなく・かさならないように ぜんぶ つめると できあがり
 * - かたち：1〜5 マス（o1 i2 i3 v3 i4 o4 t4 l4 s4 f5 l5 n5 p5 t5 u5 v5 w5 x5 y5 z5）。
 *   向きは r（時計まわりに 90 度 × r）と g（そのあと 左右に うらがえす）。画面の CSS の scaleX(g) rotate(r) と おなじ。
 *   うらがえした ままで 時計まわりに まわすと、r は 1 へる
 * - ステージ：8 つの はこ（バンダナの 8 色）× 3 だん（いちの じゅう・にの じゅう・さんの じゅう）＝ 24。ごちそうの はじめの 向き つき。
 *   ならびは .work/agent-osechi/gen.mjs で 作って えらんだ（sols：とき方の 数。はこを まわした・うらがえした ものも べつに 数える）
 * - きょうの じゅうばこ：日づけから 作る（だれでも おなじ）。作り方（tileRandom・dailyOf）を かえると、その日の はこも かわるので かえない
 * - とく（solve）：いちばん 左上の あきマスを うめる かたちを、ステージの ごちそうの 順に ためす。
 *   ヒント（hintOf）：いまの ならびの まま とけるなら その とき方で、とけないなら いまの ならびと いちばん おなじ とき方で
 *   （あわない ごちそうは トレーへ もどす）、いちばん 左上の あきマスに 入る ごちそうを 1 つ
 * - 絵：1 マス 8 × 8 ドット。ごちそうごとの 1 マスの 絵（ならべると つながる）か、かたちに あわせた 1 まいの 絵（えび・たい）。ふちは 紺
 */

/* ───── かたち ───── */

export type ShapeId = "o1" | "i2" | "i3" | "v3" | "i4" | "o4" | "t4" | "l4" | "s4" | "f5" | "l5" | "n5" | "p5" | "t5" | "u5" | "v5" | "w5" | "x5" | "y5" | "z5";
/** もとの 向きの マス（x,y） */
const SH: Record<ShapeId, string> = {
  o1: "0,0",
  i2: "0,0 1,0",
  i3: "0,0 1,0 2,0",
  v3: "0,0 0,1 1,1",
  i4: "0,0 1,0 2,0 3,0",
  o4: "0,0 1,0 0,1 1,1",
  t4: "0,0 1,0 2,0 1,1",
  l4: "0,0 0,1 0,2 1,2",
  s4: "1,0 2,0 0,1 1,1",
  f5: "1,0 2,0 0,1 1,1 1,2",
  l5: "0,0 0,1 0,2 0,3 1,3",
  n5: "1,0 1,1 0,2 1,2 0,3",
  p5: "0,0 1,0 2,0 0,1 1,1",
  t5: "0,0 1,0 2,0 1,1 1,2",
  u5: "0,0 2,0 0,1 1,1 2,1",
  v5: "0,0 0,1 0,2 1,2 2,2",
  w5: "0,0 0,1 1,1 1,2 2,2",
  x5: "1,0 0,1 1,1 2,1 1,2",
  y5: "1,0 0,1 1,1 1,2 1,3",
  z5: "0,0 1,0 1,1 1,2 2,2",
};
export const SHAPE_IDS = Object.keys(SH) as ShapeId[];
type XY = readonly [number, number];
/** ある 向きの かたち（cells は 上の 行から・左から の 順。w・h は はば・たかさ） */
export type Orient = { cells: readonly XY[]; w: number; h: number };
/** はこの 中の おき方（x, y：かたちの 左上の マス） */
export type Place = { x: number; y: number; r: number; g: number };

const baseOf = (s: ShapeId) => SH[s].split(" ").map((p) => p.split(",").map(Number) as unknown as XY);
export const sizeOf = (s: ShapeId) => SH[s].split(" ").length;
const oCache = new Map<string, Orient>();
/** 向き（r, g）の かたち */
export function orient(s: ShapeId, r: number, g: number): Orient {
  const key = `${s}${r & 3}${g & 1}`;
  const hit = oCache.get(key);
  if (hit) return hit;
  let cells = baseOf(s);
  let w = Math.max(...cells.map((c) => c[0])) + 1;
  let h = Math.max(...cells.map((c) => c[1])) + 1;
  for (let i = 0; i < (r & 3); i++) {
    const hh = h;
    cells = cells.map(([x, y]) => [hh - 1 - y, x] as const);
    [w, h] = [h, w];
  }
  if (g & 1) cells = cells.map(([x, y]) => [w - 1 - x, y] as const);
  const o: Orient = { cells: cells.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]), w, h };
  oCache.set(key, o);
  return o;
}
const keyOf = (o: Orient) => o.cells.map((c) => c.join(",")).join(" ");
const uCache = new Map<ShapeId, { r: number; g: number; o: Orient }[]>();
/** ちがう 向き だけ（まわす → うらがえす の 順に 見て、おなじ かたちに なる ものは 1 つに） */
export function uniq(s: ShapeId) {
  const hit = uCache.get(s);
  if (hit) return hit;
  const seen = new Set<string>();
  const out: { r: number; g: number; o: Orient }[] = [];
  for (let g = 0; g < 2; g++)
    for (let r = 0; r < 4; r++) {
      const o = orient(s, r, g);
      const k = keyOf(o);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ r, g, o });
    }
  uCache.set(s, out);
  return out;
}
/** うらがえすと かたちが かわる（うらがえす ボタンが いる） */
export const chiral = (s: ShapeId) => uniq(s).some((u) => u.g === 1);
/** おなじ かたちに なる 向きか */
export const sameOrient = (s: ShapeId, a: { r: number; g: number }, b: { r: number; g: number }) => keyOf(orient(s, a.r, a.g)) === keyOf(orient(s, b.r, b.g));
/** はこの マスの 番号（はこから はみ出すなら null） */
export function cellsOf(n: number, s: ShapeId, p: Place): number[] | null {
  const o = orient(s, p.r, p.g);
  if (p.x < 0 || p.y < 0 || p.x + o.w > n || p.y + o.h > n) return null;
  return o.cells.map(([x, y]) => (p.y + y) * n + p.x + x);
}

/* ───── たね（日づけから 毎回 おなじ でたらめ） ───── */

export function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(a: T[], R: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ───── ごちそう ───── */

export type FoodId = "ebi" | "tai" | "kinton" | "date" | "kobu" | "kama" | "mame" | "kazu" | "tazu" | "renkon" | "shii" | "tama" | "buri" | "gobo" | "ume" | "imo";
/** 1 マスの 絵（8 行 × 8 字。「.」は その ごちそうの 地の 色） */
type Rows = readonly string[];
type Food = { name: string; say: string; base: string; unit: (x: number, y: number) => Rows; big?: { s: ShapeId; rows: Rows } };
const U = (s: string): Rows => s.trim().split(/\s+/);

const EBI = U(`
  qqRqqqRq........
  qqqRqRqq........
  qqqRRRqq........
  qqRrrrRq........
  qRrkrrrR........
  qRrrrrrR........
  qqRwwwwR........
  qqRrrrrR........
  qqRrrrrR........
  qqRwwwwR........
  qqRrrrrR........
  qqRrrrrR........
  qqRwwwwR........
  qqRrrrrR........
  qqRrrrrR........
  qqRwwwwrR.......
  qqRrrrrrrRRqqqqq
  qqqRrrwwrrrRqqRq
  qqqqRrrrwwrrRRrR
  qqqqqRRrrrwwrrrR
  qqqqqqqRRRrrrorR
  qqqqqqqqqqRRRooR
  qqqqqqqqqqqqqRRq
  qqqqqqqqqqqqqqqq
`);
const TAI = U(`
  qqqqqqqqqqqqqqqqqqqqqqqq
  qqqqqqqqqqqqqqqqqqqRRRqq
  qqqqqqRRRRRqqqqqqqRrrRqq
  qqqqRRrRrRrRRqqqqRrrrRqq
  qqqRrrrrrrrrrRRqRrrrRqqq
  qqRrrrrrrrhrrrrRrrrRqqqq
  qRrwwrrrhrrhrrrrrrRqqqqq
  qRrwkrrrrhrrhrrrrRqqqqqq
  Rrrrrrrrhrrhrrhrrqqqqqqq
  RrrrrrrrrhrrhrrRqqqqqqqq
  qRRrrrrrrrrrrrRqqqqqqqqq
  qqRwwrrrrrrrrRqqqqqqqqqq
  qqqRwwwwwwwwRqqqqqqqqqqq
  qqqqRRRRRRRRqqqqqqqqqqqq
  qqqqqqqqqqqqqqqqqqqqqqqq
  qqqqqqqqqqqqqqqqqqqqqqqq
`);
const EMPTY = () => U("........ ".repeat(8));

const FOODS: Record<FoodId, Food> = {
  ebi: { name: "えび", say: "こしが まがるまで、げんきに ながいき", base: "q", unit: EMPTY, big: { s: "l4", rows: EBI } },
  tai: { name: "たい", say: "「めでたい」の たい。おいわいの さかな", base: "q", unit: EMPTY, big: { s: "p5", rows: TAI } },
  kinton: {
    name: "くりきんとん",
    say: "きんいろの たからもの。ゆたかな 1\u00a0ねんに",
    base: "y",
    unit: (x, y) =>
      (x + y) % 2
        ? U("yyuyyyyy yyyyyYyy yYyyyyyy yyyyuyyy yyyyyyYy yuyyyyyy yyyyYyyy Yyyyyyuy")
        : U("yyyyyyyy yyTTTTyy yTYYYYTy TYuYYYYT TYYYYYYT TYYYYYYT yTTYYTTy yyyTTyyy"),
  },
  date: { name: "だてまき", say: "まきものの かたち。かしこく なれるように", base: "Y", unit: () => U(".TTTTTT. TuyyyyyT TyTTTTyT TyTuyyTT TyTyTyTT TyTTTyyT TyyyyyTT .TTTTTT.") },
  kobu: { name: "こぶまき", say: "「よろこぶ」の こぶ。にこにこの 1\u00a0ねんに", base: "z", unit: () => U("ZZZttZZZ zZZttZZz zzZttZzz ZzzttzzZ zZzttzZz zzzttzzz zZzttzZz zzzttzzz") },
  kama: {
    name: "かまぼこ",
    say: "はつひのでの かたち。あかと しろで おめでたい",
    base: "q",
    unit: (x, y) => ((x + y) % 2 ? U("........ ..rrrr.. .rrrrrr. rrhwwhrr rhwwwwhr rwwwwwwr rwwwwwwr tttttttt") : U("........ ..llll.. .lwwwwl. lwwwwwwl lwwwwwwl lwwwwwwl lwwwwwwl tttttttt")),
  },
  mame: {
    name: "くろまめ",
    say: "まめに（げんきに）はたらけるように",
    base: "c",
    unit: (x, y) => ((x * 3 + y) % 2 ? U("........ ..DDDD.. .DwDDDD. .DDDDDD. .DDDDDD. ..DDDD.. ......Y. ........") : U("........ .Y...... ..DDDD.. .DwDDDD. .DDDDDD. .DDDDDD. ..DDDD.. ........")),
  },
  kazu: { name: "かずのこ", say: "たまごが いっぱい。かぞくが にぎやかに", base: "y", unit: () => U("yuyYyyuy yYyyuyYy uyyYyyyy yyuyyYyu yYyyuyyy yyyYyyuY uyYyyuyy yyyyYyyy") },
  tazu: {
    name: "たづくり",
    say: "おこめが たくさん とれるように",
    base: "t",
    unit: (x, y) => ((x + y) % 2 ? U("........ .....c.. ..nnnn.n .nwnnnnn ..nnnn.n ........ ..c..... ........") : U("........ ........ .c...... n.nnnn.. nnnnnwn. n.nnnn.. .....c.. ........")),
  },
  renkon: { name: "れんこん", say: "あなから さきが みとおせるように", base: "q", unit: () => U("........ ..tttt.. .tTccTt. .tcTTct. .tcTTct. .tTccTt. ..tttt.. ........") },
  shii: { name: "しいたけ", say: "かさに じゅうじの かざりぎり。げんきに すごせるように", base: "e", unit: () => U("........ ..nnnn.. .nnttnn. .nTttTn. .nTttTn. .nnttnn. ..nnnn.. ........") },
  tama: { name: "にしきたまご", say: "きんと ぎんの 2\u00a0いろ。たからものが ふえるように", base: "y", unit: () => U("wwwwwwww cwwwcwww wwwwwwwc uuuuuuuu yyyyyyyy yyyyyyyy yyYyyyyy yyyyyyyy") },
  buri: { name: "ぶり", say: "おおきく なると なまえが かわる さかな。りっぱに そだつように", base: "a", unit: () => U("aaaaaaaa aoaaaaoa aaaaaaaa aaaoaaaa aaaaaaaa TTTTTTTT nnnnnnnn aaaaaaaa") },
  gobo: { name: "たたきごぼう", say: "ねを しっかり はって、じょうぶに", base: "T", unit: () => U("nnnnnnnn TTcTTTTT tttttttt nnnnnnnn TTTTTcTT tttttttt nnnnnnnn TcTTTTTT") },
  ume: { name: "ねじうめ", say: "うめの はなの かたちの にんじん。はるを いわう", base: "G", unit: () => U("...oo... .oooooo. .ooOOoo. ooOyyOoo ooOyyOoo .ooOOoo. .oo..oo. ........") },
  imo: { name: "さといも", say: "こいもが いっぱい。かぞくが ふえるように", base: "G", unit: () => U("GGtttGGG Gteeeettt teeceeet teeceeet teeeeeet teeeeeet Gteeeetg GGtttttG") },
};
export const FOOD_IDS = Object.keys(FOODS) as FoodId[];
export const foodName = (f: FoodId) => FOODS[f].name;
export const foodSay = (f: FoodId) => FOODS[f].say;
/** えび（l4）・たい（p5）は かたちが きまっている */
export const bigShape = (f: FoodId) => FOODS[f].big?.s ?? null;

/* ───── 絵（色ごとに 1 本の path の SVG） ───── */

const PAL: Record<string, string> = {
  k: "#1f2547",
  w: "#ffffff",
  c: "#fff6dc",
  e: "#efdcae",
  t: "#c99a52",
  T: "#8a5a22",
  n: "#5b3716",
  a: "#b87333",
  D: "#24202c",
  y: "#f7d03a",
  Y: "#dba515",
  u: "#fdeaa0",
  r: "#e2453c",
  R: "#b3261e",
  h: "#f6a5bd",
  o: "#f39a2b",
  O: "#c9661a",
  G: "#2f8f57",
  g: "#5fbe85",
  q: "#cfe9c4",
  l: "#c9d3e6",
  s: "#e8e1cf",
  z: "#3a4a2c",
  Z: "#5c6b40",
};
/** 字の 行（「.」は 何も ない）を SVG に。色ごとに 横に つづく マスを 1 本に まとめる */
export function svgOf(px: readonly string[], pal: Record<string, string> = PAL) {
  const by = new Map<string, string>();
  px.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const ch = row[x];
      let run = 1;
      while (x + run < row.length && row[x + run] === ch) run++;
      if (ch !== "." && pal[ch]) by.set(pal[ch], `${by.get(pal[ch]) ?? ""}M${x} ${y}h${run}v1h-${run}z`);
      x += run;
    }
  });
  const w = Math.max(...px.map((r) => r.length));
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${px.length}' shape-rendering='crispEdges'>${[...by].map(([f, d]) => `<path fill='${f}' d='${d}'/>`).join("")}</svg>`;
}
const picCache = new Map<string, string>();
/** ごちそう f を かたち s（もとの 向き）に した 絵の SVG */
export function pictureOf(f: FoodId, s: ShapeId): string {
  const key = f + s;
  const hit = picCache.get(key);
  if (hit) return hit;
  const food = FOODS[f];
  const o = orient(s, 0, 0);
  const on = new Set(o.cells.map(([x, y]) => `${x},${y}`));
  const has = (x: number, y: number) => on.has(`${x},${y}`);
  const [W, H] = [o.w * 8, o.h * 8];
  const px = Array.from({ length: H }, () => Array<string>(W).fill("."));
  const big = food.big?.s === s ? food.big.rows : null;
  for (const [cx, cy] of o.cells) {
    const rows = big ? null : food.unit(cx, cy);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const ch = big ? (big[cy * 8 + y]?.[cx * 8 + x] ?? ".") : (rows?.[y]?.[x] ?? ".");
        px[cy * 8 + y][cx * 8 + x] = big ? ch : ch === "." ? food.base : ch;
      }
  }
  // ふち（紺）：かたちの 外に 面した ドット。出っぱった かどは 1 つ けずって まるく、へこんだ かどは うめる
  const cut: [number, number][] = [];
  for (const [cx, cy] of o.cells)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const [X, Y] = [cx * 8 + x, cy * 8 + y];
        if (big && px[Y][X] === ".") continue;
        const L = x === 0 && !has(cx - 1, cy);
        const R = x === 7 && !has(cx + 1, cy);
        const T = y === 0 && !has(cx, cy - 1);
        const B = y === 7 && !has(cx, cy + 1);
        const inner = (x === 0 || x === 7) && (y === 0 || y === 7) && !has(cx + (x ? 1 : -1), cy + (y ? 1 : -1)) && has(cx + (x ? 1 : -1), cy) && has(cx, cy + (y ? 1 : -1));
        if ((L || R) && (T || B)) cut.push([X, Y]);
        else if (L || R || T || B || inner) px[Y][X] = "k";
      }
  for (const [X, Y] of cut) {
    px[Y][X] = ".";
    px[Y + (Y % 8 ? -1 : 1)][X + (X % 8 ? -1 : 1)] = "k";
  }
  const svg = svgOf(px.map((r) => r.join("")));
  picCache.set(key, svg);
  return svg;
}

/** かんせいした じゅうばこ（ふた＋3 だん）。col は ふたの もんと ひもの 色 */
export function stackArt(col: string) {
  const pal = { ...PAL, C: col };
  const lid = svgOf(U(`
    ..kkkkkkkkkkkkkkkkkkkkkkkkkk..
    .kDDDDDDDDDDDDCCDDDDDDDDDDDDDk.
    kDDDDDDDDDDDDCwwCDDDDDDDDDDDDDk
    kDYYYYYYYYYYCwYYwCYYYYYYYYYYYDk
    kDDDDDDDDDDDDCwwCDDDDDDDDDDDDDk
    kkkkkkkkkkkkkkCCkkkkkkkkkkkkkkk
  `), pal);
  const tier = svgOf(U(`
    .kkkkkkkkkkkkkkCCkkkkkkkkkkkkk.
    .kDDDDDDDDDDDDDCCDDDDDDDDDDDDDk.
    .kDYYYYYYYYYYYYCCYYYYYYYYYYYYDk.
    .kDDDDDDDDDDDDDCCDDDDDDDDDDDDDk.
    .kRRRRRRRRRRRRRCCRRRRRRRRRRRRRk.
    .kDDDDDDDDDDDDDCCDDDDDDDDDDDDDk.
    .kkkkkkkkkkkkkkCCkkkkkkkkkkkkkk.
  `), pal);
  return { lid, tier };
}

/* ───── とく ───── */

export type Piece = { f: FoodId; s: ShapeId; r: number; g: number };
export type Stage = { id: string; n: number; pieces: readonly Piece[]; sols?: number };
type Slot = { s: ShapeId; idx: number[]; left: number; os: { r: number; g: number; ox: number; d: XY[] }[] };

/**
 * とく：fixed（ごちそうごとの おき方。null は トレー）の まま、のこりを つめる。limit こ 見つけたら やめる。
 * first：はじめに 見つけた とき方（ピースごとの おき方）・count：見つけた 数・exact：さがし きった（budget を こえなかった）
 */
export function solve(st: { n: number; pieces: readonly { s: ShapeId }[] }, fixed: readonly (Place | null)[] = [], limit = 1, budget = 4e6) {
  const { n, pieces } = st;
  const grid = new Int16Array(n * n).fill(-1);
  const out: (Place | null)[] = pieces.map((_, i) => fixed[i] ?? null);
  for (let i = 0; i < pieces.length; i++) {
    const p = fixed[i];
    if (!p) continue;
    const cs = cellsOf(n, pieces[i].s, p);
    if (!cs || cs.some((c) => grid[c] >= 0)) return { count: 0, first: null, exact: true };
    for (const c of cs) grid[c] = i;
  }
  const slots: Slot[] = [];
  pieces.forEach((pc, i) => {
    if (fixed[i]) return;
    let sl = slots.find((x) => x.s === pc.s);
    if (!sl) slots.push((sl = { s: pc.s, idx: [], left: 0, os: uniq(pc.s).map((u) => ({ r: u.r, g: u.g, ox: u.o.cells[0][0], d: u.o.cells.map(([x, y]) => [x - u.o.cells[0][0], y] as const) })) }));
    sl.idx.push(i);
    sl.left++;
  });
  let [count, nodes] = [0, 0];
  let first: Place[] | null = null;
  const rec = (from: number): boolean => {
    let c = from;
    while (c < n * n && grid[c] >= 0) c++;
    if (c === n * n) {
      count++;
      if (!first) first = out.slice() as Place[];
      return count >= limit;
    }
    if (++nodes > budget) return true;
    const [cx, cy] = [c % n, Math.floor(c / n)];
    for (const sl of slots) {
      if (!sl.left) continue;
      const pi = sl.idx[sl.idx.length - sl.left];
      sl.left--;
      for (const o of sl.os) {
        let ok = true;
        for (const [dx, dy] of o.d) {
          const [x, y] = [cx + dx, cy + dy];
          if (x < 0 || x >= n || y >= n || grid[y * n + x] >= 0) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        for (const [dx, dy] of o.d) grid[(cy + dy) * n + cx + dx] = pi;
        out[pi] = { x: cx - o.ox, y: cy, r: o.r, g: o.g };
        const stop = rec(c + 1);
        for (const [dx, dy] of o.d) grid[(cy + dy) * n + cx + dx] = -1;
        out[pi] = null;
        if (stop) {
          sl.left++;
          return true;
        }
      }
      sl.left++;
    }
    return false;
  };
  rec(0);
  return { count, first: first as Place[] | null, exact: nodes <= budget };
}

const allCache = new Map<string, Place[][]>();
/** ぜんぶの とき方（さいだい cap こ。ステージごとに 1 回だけ さがす） */
function solutionsOf(st: Stage, cap = 2000) {
  const key = `${st.id}:${st.n}:${st.pieces.map((p) => p.s).join("")}`;
  const hit = allCache.get(key);
  if (hit) return hit;
  const list: Place[][] = [];
  const { n, pieces } = st;
  // solve を 1 こずつ よぶと おそいので、おなじ さがし方で ぜんぶ あつめる
  const grid = new Int16Array(n * n).fill(-1);
  const out: (Place | null)[] = pieces.map(() => null);
  const slots: Slot[] = [];
  pieces.forEach((pc, i) => {
    let sl = slots.find((x) => x.s === pc.s);
    if (!sl) slots.push((sl = { s: pc.s, idx: [], left: 0, os: uniq(pc.s).map((u) => ({ r: u.r, g: u.g, ox: u.o.cells[0][0], d: u.o.cells.map(([x, y]) => [x - u.o.cells[0][0], y] as const) })) }));
    sl.idx.push(i);
    sl.left++;
  });
  const rec = (from: number): boolean => {
    let c = from;
    while (c < n * n && grid[c] >= 0) c++;
    if (c === n * n) {
      list.push(out.slice() as Place[]);
      return list.length >= cap;
    }
    const [cx, cy] = [c % n, Math.floor(c / n)];
    for (const sl of slots) {
      if (!sl.left) continue;
      const pi = sl.idx[sl.idx.length - sl.left];
      sl.left--;
      for (const o of sl.os) {
        if (o.d.some(([dx, dy]) => cx + dx < 0 || cx + dx >= n || cy + dy >= n || grid[(cy + dy) * n + cx + dx] >= 0)) continue;
        for (const [dx, dy] of o.d) grid[(cy + dy) * n + cx + dx] = pi;
        out[pi] = { x: cx - o.ox, y: cy, r: o.r, g: o.g };
        const stop = rec(c + 1);
        for (const [dx, dy] of o.d) grid[(cy + dy) * n + cx + dx] = -1;
        out[pi] = null;
        if (stop) {
          sl.left++;
          return true;
        }
      }
      sl.left++;
    }
    return false;
  };
  rec(0);
  allCache.set(key, list);
  return list;
}
/** おなじ かたちが おなじ マスに あるか（ちがう ごちそうでも、かたちが おなじなら いれかえて よい） */
const spotKey = (n: number, s: ShapeId, p: Place) => `${s}@${(cellsOf(n, s, p) ?? []).sort((a, b) => a - b).join(".")}`;

/** ヒントの 回数（ごちそうが 2 つなら 1 回・3 つなら 2 回・4 つ いじょうは 3 回） */
export const hintsFor = (st: Stage) => Math.max(1, Math.min(3, st.pieces.length - 1));

/**
 * ヒント：いれる ごちそう pi と おき方 at、トレーへ もどす ごちそう drop（いまの ならびの ままでは とけない とき）。
 * もう ぜんぶ はいっていれば null
 */
export function hintOf(st: Stage, cur: readonly (Place | null)[]): { pi: number; at: Place; drop: number[] } | null {
  const { n, pieces } = st;
  if (pieces.every((_, i) => cur[i])) return null;
  const firstFree = (taken: Set<number>, sol: readonly Place[]) => {
    const own = new Int16Array(n * n).fill(-1);
    sol.forEach((p, i) => (cellsOf(n, pieces[i].s, p) ?? []).forEach((c) => (own[c] = i)));
    for (let c = 0; c < n * n; c++) if (!taken.has(c)) return own[c];
    return -1;
  };
  const takenBy = (keep: number[]) => new Set(keep.flatMap((i) => cellsOf(n, pieces[i].s, cur[i] as Place) ?? []));
  const placed = pieces.map((_, i) => i).filter((i) => cur[i]);
  const a = solve(st, cur, 1);
  if (a.first) {
    const pi = firstFree(takenBy(placed), a.first);
    return pi < 0 ? null : { pi, at: a.first[pi], drop: [] };
  }
  // いまの ならびでは とけない：いまと いちばん おなじ とき方（はじめに 見つけた ものを さきに）
  let best: Place[] | null = null;
  let bestKeep: number[] = [];
  for (const sol of solutionsOf(st)) {
    const spots = new Set(sol.map((p, i) => spotKey(n, pieces[i].s, p)));
    const keep = placed.filter((i) => spots.has(spotKey(n, pieces[i].s, cur[i] as Place)));
    if (!best || keep.length > bestKeep.length) [best, bestKeep] = [sol, keep];
    if (keep.length === placed.length) break;
  }
  if (!best) return null;
  const sol: Place[] = best;
  const taken = takenBy(bestKeep);
  const j = firstFree(taken, sol);
  if (j < 0) return null;
  // その 場所に 入る かたちの ごちそう（いま はこに のこす ものは のぞく。おなじ かたちなら 番号の 小さい ほう）
  const kept = new Set(bestKeep);
  const pi = pieces.findIndex((p, i) => p.s === pieces[j].s && !kept.has(i));
  const drop = placed.filter((i) => !kept.has(i));
  return { pi, at: sol[j], drop };
}

/* ───── でたらめに しきつめる（きょうの じゅうばこ・ステージを 作る 道具） ───── */

/**
 * n × n を、pool の かたちで ちょうど count こに しきつめる（いちばん 左上の あきマスから。おなじ かたちは maxSame こまで）。
 * できなければ null（budget は ためす 回数）
 */
export function tileRandom(n: number, count: number, pool: readonly ShapeId[], R: () => number, maxSame = 2, budget = 30000) {
  const grid = new Int16Array(n * n).fill(-1);
  const used = new Map<ShapeId, number>();
  const out: { s: ShapeId; at: Place }[] = [];
  const kinds = [...new Set(pool)];
  const [minS, maxS] = [Math.min(...kinds.map(sizeOf)), Math.max(...kinds.map(sizeOf))];
  let nodes = 0;
  /** あいている ところが、どれも minS マス いじょう つながっているか */
  const roomy = () => {
    const seen = new Uint8Array(n * n);
    for (let c = 0; c < n * n; c++) {
      if (grid[c] >= 0 || seen[c]) continue;
      let k = 0;
      const st = [c];
      seen[c] = 1;
      while (st.length) {
        const v = st.pop() as number;
        k++;
        const [x, y] = [v % n, Math.floor(v / n)];
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          const w = ny * n + nx;
          if (nx < 0 || ny < 0 || nx >= n || ny >= n || grid[w] >= 0 || seen[w]) continue;
          seen[w] = 1;
          st.push(w);
        }
      }
      if (k < minS) return false;
    }
    return true;
  };
  const rec = (from: number, left: number): boolean => {
    let c = from;
    while (c < n * n && grid[c] >= 0) c++;
    if (c === n * n) return out.length === count;
    const need = count - out.length;
    if (need <= 0 || need * minS > left || need * maxS < left || ++nodes > budget) return false;
    const [cx, cy] = [c % n, Math.floor(c / n)];
    const cand: { s: ShapeId; r: number; g: number; o: Orient }[] = [];
    for (const s of shuffle(pool.slice(), R)) if ((used.get(s) ?? 0) < maxSame && !cand.some((x) => x.s === s)) for (const u of shuffle(uniq(s).slice(), R)) cand.push({ s, ...u });
    for (const k of cand) {
      const [ox] = k.o.cells[0];
      const at: Place = { x: cx - ox, y: cy, r: k.r, g: k.g };
      const cs = cellsOf(n, k.s, at);
      if (!cs || cs.some((v) => grid[v] >= 0)) continue;
      for (const v of cs) grid[v] = out.length;
      out.push({ s: k.s, at });
      used.set(k.s, (used.get(k.s) ?? 0) + 1);
      if (roomy() && rec(c + 1, left - cs.length)) return true;
      used.set(k.s, (used.get(k.s) ?? 0) - 1);
      out.pop();
      for (const v of cs) grid[v] = -1;
    }
    return false;
  };
  return rec(0, n * n) ? out : null;
}

/** ごちそうの 色の なかま（おなじ ステージでは なるべく ちがう なかまを。きいろ ばかりに ならないように） */
const FAMILY: readonly (readonly FoodId[])[] = [["kinton", "date", "kazu", "tama"], ["ebi", "tai", "kama", "ume"], ["tazu", "shii", "buri", "gobo"], ["mame", "kobu", "renkon", "imo"]];
/** ごちそうを かたちに わりあてる（えび＝l4・たい＝p5 を さきに。ほかは 色の なかまを じゅんばんに。おなじ ごちそうは 1 つまで） */
export function dressUp(shapes: readonly ShapeId[], R: () => number): FoodId[] {
  const fams = shuffle(FAMILY.map((f) => shuffle(f.slice(), R)), R);
  const order: FoodId[] = [];
  for (let k = 0; order.length < FOOD_IDS.length; k++) for (const f of fams) if (f[k]) order.push(f[k]);
  const out: (FoodId | null)[] = shapes.map(() => null);
  const used = new Set<FoodId>();
  shapes.forEach((s, i) => {
    const big = FOOD_IDS.find((f) => bigShape(f) === s && !used.has(f));
    if (big) used.add((out[i] = big));
  });
  // なかまの 数（えび・たい の なかまも 1 つと 数える）を そろえながら
  const famOf = (f: FoodId) => FAMILY.findIndex((x) => x.includes(f));
  const n = FAMILY.map(() => 0);
  for (const f of used) n[famOf(f)]++;
  return shapes.map((_, i) => {
    if (out[i]) return out[i] as FoodId;
    const f = order.filter((x) => !used.has(x) && !bigShape(x)).sort((p, q) => n[famOf(p)] - n[famOf(q)])[0] ?? "mame";
    used.add(f);
    n[famOf(f)]++;
    return f;
  });
}

/* ───── ステージ ───── */

/** 1 つの はこの 名前と 色（バンダナの 8 色。ド〜高いド） */
export const BOXES = [
  { name: "あかの はこ", color: "#e2453c" },
  { name: "オレンジの はこ", color: "#f39a2b" },
  { name: "きいろの はこ", color: "#f7d03a" },
  { name: "みどりの はこ", color: "#5fbe85" },
  { name: "みずいろの はこ", color: "#7fd0f5" },
  { name: "あおの はこ", color: "#3b5cc4" },
  { name: "むらさきの はこ", color: "#8e7cf0" },
  { name: "ピンクの はこ", color: "#ee82b4" },
] as const;
export const TIERS = ["いちの じゅう", "にの じゅう", "さんの じゅう"] as const;
/** かんせいした はこの ひとこと（あけましての あいさつ） */
export const BOX_SAY = [
  "あけまして おめでとう！",
  "ことしも よろしく おねがいします",
  "げんきな 1\u00a0ねんに なりますように",
  "たのしい ことが いっぱい ありますように",
  "すきな ことに むちゅうに なれますように",
  "みんなが にこにこ すごせますように",
  "あたらしい いろに であえますように",
  "ことしも いっしょに あそぼうね",
] as const;

/** 字の ステージ（"ごちそう:かたち:r:g" を 空白で） */
function S(id: string, n: number, def: string, sols?: number): Stage {
  const pieces = def.split(" ").map((p) => {
    const [f, s, r, g] = p.split(":");
    return { f: f as FoodId, s: s as ShapeId, r: Number(r) & 3, g: Number(g ?? 0) & 1 };
  });
  return { id, n, pieces, sols };
}
/* ステージ（.work/agent-osechi/gen.mjs で 作った） */
const STAGES: readonly Stage[] = [
  S("1-1", 3, "ebi:l4:3 tai:p5:0", 8),
  S("1-2", 3, "tai:p5:1 mame:i2:2 shii:i2:3", 8),
  S("1-3", 3, "renkon:i2:3 date:t4:0 buri:v3:3", 8),
  S("2-1", 4, "shii:v3:1 ebi:l4:0:1 tai:p5:1:1 renkon:s4:2", 16),
  S("2-2", 4, "ebi:l4:1 tai:p5:1 imo:i2:3 tazu:p5:1:1", 24),
  S("2-3", 4, "tazu:o4:0 kinton:i4:1 kama:i2:1 imo:i2:1 gobo:o4:2", 20),
  S("3-1", 4, "shii:i3:3 mame:l5:2:1 kazu:v3:0 kama:w5:2", 16),
  S("3-2", 4, "kinton:o4:0 shii:v5:1 ebi:l4:0:1 mame:v3:2", 8),
  S("3-3", 4, "date:i3:3 shii:y5:1 kobu:u5:0 ume:v3:3", 16),
  S("4-1", 5, "buri:v3:2 kinton:y5:0 mame:u5:2 gobo:i3:2 ebi:l4:0 tama:f5:0:1", 112),
  S("4-2", 5, "imo:i3:3 shii:v3:2 tama:n5:1 kama:z5:3:1 kobu:l5:1 gobo:i4:0", 48),
  S("4-3", 5, "tazu:o4:1 kinton:l5:3 mame:v3:0 kama:u5:2 buri:i3:2 tama:z5:2", 16),
  S("5-1", 5, "date:z5:3 shii:n5:3:1 ebi:l4:3 kobu:o4:1 ume:i4:0 kazu:v3:0", 56),
  S("5-2", 5, "ebi:l4:2 tazu:z5:1:1 kobu:o4:0 kazu:v3:2 ume:y5:3 shii:t4:1", 24),
  S("5-3", 5, "buri:v3:2 kinton:t4:1 ebi:l4:0:1 kobu:t5:3 tazu:v5:2 kazu:i4:3", 16),
  S("6-1", 5, "tai:p5:3 buri:l5:2:1 imo:w5:0 date:f5:0 tazu:u5:2", 8),
  S("6-2", 5, "kinton:f5:0 imo:l5:2:1 tai:p5:0:1 gobo:w5:0 tama:v5:1", 8),
  S("6-3", 5, "imo:u5:3 shii:z5:0 kinton:f5:1:1 ume:l5:3 kobu:y5:0:1", 8),
  S("7-1", 6, "date:y5:2:1 renkon:w5:1 buri:i3:1 tama:t4:1 tai:p5:2:1 ume:o4:0 imo:z5:3:1 tazu:t5:2", 144),
  S("7-2", 6, "mame:z5:3:1 kazu:i4:0 buri:z5:2:1 renkon:i3:1 tai:p5:0 kinton:i4:2 gobo:p5:2 kama:y5:1:1", 80),
  S("7-3", 6, "tazu:i4:3 imo:i3:3 date:t4:3 ume:o4:2 buri:i3:1 renkon:o4:3 kinton:z5:1:1 kama:t4:3 gobo:w5:1", 104),
  S("8-1", 6, "buri:l5:0:1 renkon:y5:3 tama:t5:3 kama:v5:0 gobo:v3:3 mame:t4:1 kinton:z5:0:1 ume:o4:3", 64),
  S("8-2", 6, "shii:s4:0 date:n5:1:1 kobu:u5:2 kama:i4:3 gobo:v3:3 tama:w5:3 renkon:v5:2 ume:z5:0:1", 40),
  S("8-3", 6, "gobo:n5:0 kinton:w5:1 imo:s4:0 kama:t4:3 shii:u5:3 date:i3:0 renkon:v5:1 ume:z5:1", 16),
];
export const STAGE_IDS = STAGES.map((s) => s.id);
export const LAST_ID = STAGE_IDS[STAGE_IDS.length - 1];
export const stageOf = (id: string) => STAGES.find((s) => s.id === id) ?? null;
/** はこの 番号（0〜7）と だん（0〜2） */
export const boxOf = (id: string) => Number(id.split("-")[0]) - 1;
export const tierOf = (id: string) => Number(id.split("-")[1]) - 1;

/** 5 マスの かたち（l4 と おなじ くらいの むずかしさの ものも まぜる） */
const DAILY_POOL: readonly ShapeId[] = ["i3", "v3", "i4", "o4", "t4", "l4", "l4", "s4", "f5", "l5", "n5", "p5", "p5", "t5", "u5", "v5", "w5", "y5", "z5"];
/**
 * きょうの じゅうばこ（日づけ "YYYY-MM-DD" から。だれでも おなじ）。5 × 5 に 6 こ か、6 × 6 に 8 こ。
 * しきつめを 4 つまで 作り、とき方が 240 とおり いか（はこを まわした ものも 数える）の さいしょの もの。なければ いちばん すくない もの
 * （数える 手間に 上限：スマホでも すぐ。sols は 数えきれなければ 9999）
 */
export function dailyOf(day: string): Stage {
  const R = rng(hashStr(`osechi#${day}`));
  const [n, count] = R() < 0.5 ? [6, 8] : [5, 6];
  let best: Stage | null = null;
  for (let k = 0, tries = 0; k < 4 && tries < 40; tries++) {
    const t = tileRandom(n, count, DAILY_POOL, R, 2, 6000);
    if (!t) continue;
    k++;
    const order = shuffle(t.map((_, i) => i), R);
    const shapes = order.map((i) => t[i].s);
    const foods = dressUp(shapes, R);
    const st: Stage = { id: "d", n, pieces: shapes.map((s, i) => ({ f: foods[i], s, r: Math.floor(R() * 4), g: chiral(s) ? Math.floor(R() * 2) : 0 })) };
    const c = solve(st, [], 241, 60000);
    const sols = c.exact && c.count <= 240 ? c.count : 9999;
    if (!best || sols < (best.sols ?? 9999)) best = { ...st, sols };
    if (sols <= 240) break;
  }
  return best ?? { ...(stageOf("5-2") ?? STAGES[0]), id: "d" };
}
