/*
 * しろの クレープやさん（secret-crepe.tsx）の 絵と きまり。React は 使わない（node でも 読める）。v0.48.0
 * - 絵は 1 文字 1 マス（「.」は とうめい）。色は PAL の 字。色ごとに 1 本の path に まとめる（sprites.tsx と 同じ やりかた）
 * - お店の 舞台は よこ 160 × たて 104 マス。やく台は 64 × 64（まん中に 生地。半けい 26）。おきゃくさんは 左、しろは 右
 * - クレープ：クリーム 1 つ（しろ・チョコ）・くだもの（8 色。白い バンダナの 色と 同じ じゅん）・しあげ（チョコ ソース・カラフル スプレー）
 * - くだものを のせる 場所は、のっている 数で きまる（色の じゅんに ならべる）。ちゅうもんの 絵と、やく台の 絵が 同じ ならびに なる
 * - ちゅうもん（1 日 8 人。あとの 人ほど おおい）・くらべかた（ぴったり・ちょっと ちがう・ちがう）・ねだん・まてる 時間・ことば
 */

/* ───── 色と 絵の 道具 ───── */

export const PAL: Record<string, string> = {
  k: "#1f2547", w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f",
  r: "#e2453c", R: "#a82a24", o: "#f39a2b", O: "#c76a12", y: "#f7d03a", Y: "#c99b14",
  g: "#5fbe85", G: "#2f8f57", s: "#7fd0f5", S: "#45a5d6", b: "#3b5cc4", B: "#25398a",
  p: "#8e7cf0", P: "#5f4ed0", h: "#ee82b4", H: "#c4568f", t: "#c99a52", T: "#8a5a22",
  // クリーム・チョコ・生地（やく 前・やけた・ふち・こげめ）・やく台・はだ・空・紙・ほっぺ
  c: "#fffaf0", C: "#e6d6b8", n: "#a5694a", N: "#5a3422", e: "#fbe7b4", E: "#f4c978", f: "#c98a3c", F: "#e3a955",
  a: "#5b627d", A: "#8a91ab", u: "#ffe3cc", v: "#dff3fc", x: "#fbf6ea", q: "#f9c4da",
};
/** 白い バンダナの 8 色（ド〜たかい ド）の 字と 色 */
export const DYE = "roygsbph";
export const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;

type Rows = readonly string[];
export type Paths = readonly { fill: string; d: string }[];
const painted = new Map<string, Paths>();
/** 1 文字 1 マスの 絵を、色ごとの path に（ox, oy だけ ずらす）。同じ 絵は 1 回だけ 作る */
export function paint(rows: Rows, ox = 0, oy = 0): Paths {
  const key = `${ox},${oy}:${rows.join("/")}`;
  const hit = painted.get(key);
  if (hit) return hit;
  const by = new Map<string, string>();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const ch = row[x];
      let n = 1;
      while (row[x + n] === ch) n++;
      const fill = PAL[ch];
      if (fill) by.set(fill, `${by.get(fill) ?? ""}M${x + ox} ${y + oy}h${n}v1h-${n}z`);
      x += n;
    }
  });
  const out = [...by].map(([fill, d]) => ({ fill, d }));
  painted.set(key, out);
  return out;
}
/** w × h の 絵を、マスごとの 字から 作る */
function grid(w: number, h: number, at: (x: number, y: number) => string): string[] {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => at(x, y)).join(""));
}
/** 形（inside）の 中を fill、ふちを edge で */
function shape(w: number, h: number, inside: (x: number, y: number) => boolean, fill: string, edge: string, more?: (x: number, y: number) => string | null) {
  return grid(w, h, (x, y) => {
    if (!inside(x, y)) return ".";
    if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) return edge;
    return more?.(x, y) ?? fill;
  });
}
/** 重ねる（上の 絵の「.」は 下が 見える） */
function over(base: readonly string[], top: Rows, ox = 0, oy = 0): string[] {
  return base.map((row, y) => {
    const t = top[y - oy];
    if (!t) return row;
    return [...row].map((ch, x) => (t[x - ox] && t[x - ox] !== "." ? t[x - ox] : ch)).join("");
  });
}
/** 小さな さいころ（いつも 同じ ならび） */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/* ───── 材料 ───── */

/** くだもの（白い バンダナの 色の じゅん。ボタンの 音も この じゅんの ドレミ）。絵は 9 × 9 */
export const FRUITS: readonly { name: string; say: string; rows: Rows }[] = [
  { name: "いちご", say: "いちご（あか）", rows: ["...kgk...", "..kgGgk..", ".kkgGgkk.", "krrrrrrrk", "krwrrrwrk", "krrrwrrRk", ".krrrrRk.", "..krwRk..", "...kkk..."] },
  { name: "みかん", say: "みかん（オレンジ）", rows: ["...kGk...", ".kkoGokk.", ".kwoooOk.", "kwooooOOk", "kooooooOk", "kooooooOk", ".koooOOk.", ".kkOOOkk.", "...kkk..."] },
  { name: "バナナ", say: "バナナ（きいろ）", rows: ["...kkk...", ".kkyyykk.", ".kyyyyyk.", "kyyyTyyyk", "kyyTyTyyk", "kyyyTyyYk", ".kyyyyYk.", ".kkyYYkk.", "...kkk..."] },
  { name: "キウイ", say: "キウイ（みどり）", rows: ["...kkk...", ".kkgggkk.", ".kggkggk.", "kgkgwgkgk", "kggwwwggk", "kgkgwgkGk", ".kggkgGk.", ".kkgGGkk.", "...kkk..."] },
  { name: "ゼリー", say: "ソーダ ゼリー（みずいろ）", rows: [".kkkkkkk.", "kwwssssSk", "kwssssSSk", "ksssssSSk", "ksswsssSk", "ksssssSSk", "kssssSSSk", "kSSSSSSSk", ".kkkkkkk."] },
  { name: "ブルーベリー", say: "ブルーベリー（あお）", rows: ["...kkk...", ".kkbkbkk.", ".kbbkbbk.", "kbwbbbbBk", "kbwbbbbBk", "kbbbbbBBk", ".kbbbBBk.", ".kkBBBkk.", "...kkk..."] },
  { name: "ぶどう", say: "ぶどう（むらさき）", rows: ["....kGk..", ".kkk.kkk.", "kpwpkpwpk", "kpppkppPk", ".kkpkpkk.", "..kpwpPk.", "..kpppPk.", "...kPPk..", "....kk..."] },
  { name: "もも", say: "もも（ピンク）", rows: ["....kGGk.", ".kkhkkGk.", ".khhkhhk.", "kwhhkhhHk", "kwhhhhhHk", "khhhhhHHk", ".khhhHHk.", ".kkHHHkk.", "...kkk..."] },
];
export const CREAMS: readonly { name: string; say: string; fill: string; edge: string; icon: Rows }[] = [
  { name: "クリーム", say: "しろい クリーム", fill: "c", edge: "C", icon: ["....k....", "...kck...", "..kccCk..", ".kcwccCk.", ".kccccCk.", "kcwcccCCk", "kCccccCCk", ".kkkkkkk."] },
  { name: "チョコ", say: "チョコ クリーム", fill: "n", edge: "N", icon: ["....k....", "...knk...", "..knnNk..", ".knFnnNk.", ".knnnnNk.", "knFnnnNNk", "kNnnnnNNk", ".kkkkkkk."] },
];
export const TOPS: readonly { name: string; say: string; icon: Rows }[] = [
  { name: "ソース", say: "チョコ ソース", icon: ["...kk....", "...kk....", "..kNNk...", ".kNNNNk..", ".kNFNNk..", ".kNFNNk..", ".kNNNNk..", "..kkkk..."] },
  { name: "スプレー", say: "カラフル スプレー", icon: [".r.....b.", ".r..y..b.", "......h..", "g...o....", "g.....p..", "...s..p..", ".h.......", ".h..y..g."] },
];

/* ───── クレープの 絵（やく台の 上。64 × 64、まん中 32, 32） ───── */

const C0 = 32;
const R_BATTER = 26;
const dist = (x: number, y: number) => Math.hypot(x + 0.5 - C0, y + 0.5 - C0);
/** やく台（鉄の まるい 板） */
export const GRIDDLE = paint(shape(64, 64, (x, y) => dist(x, y) < 31.5, "a", "k", (x, y) => {
  const d = dist(x, y);
  if (d > 29.2) return "A";
  // 左上の ひかり
  return d > 26.8 && d < 28.2 && x < 26 && y < 26 && x + y > 10 ? "l" : null;
}));
const batterIn = (x: number, y: number) => dist(x, y) < R_BATTER;
/** 生地：やく 前（うすい）と、やけた 色（こげめ つき） */
export const BATTER_RAW = paint(shape(64, 64, batterIn, "e", "F"));
export const BATTER = paint(shape(64, 64, batterIn, "E", "f", (x, y) => {
  const d = dist(x, y);
  if (d > R_BATTER - 2.2) return "F";
  return (x * 7 + y * 13) % 29 === 0 || (x * 11 + y * 5) % 37 === 0 ? "F" : null;
}));
/** クリーム（なみなみの まる） */
const creamIn = (x: number, y: number) => {
  const dx = x + 0.5 - C0;
  const dy = y + 0.5 - C0;
  return Math.hypot(dx, dy) < 17.6 + 1.5 * Math.sin(6 * Math.atan2(dy, dx) + 0.4);
};
export const CREAM: readonly Paths[] = CREAMS.map((c, i) =>
  paint(shape(64, 64, creamIn, c.fill, c.edge, (x, y) => ((x * 5 + y * 3) % 23 === 0 && y < C0 ? (i ? "F" : "w") : null))),
);
/** チョコ ソース（なみなみの すじ 3 本） */
export const SAUCE = paint(
  grid(64, 64, (x, y) => {
    if (dist(x, y) > 21.5) return ".";
    const on = (b: number, w: number) => Math.abs(y + 0.5 - (b + 3.2 * Math.sin((x + 0.5) * 0.62) + (x - C0) * 0.18)) < w;
    return [C0 - 11, C0, C0 + 11].some((b) => on(b, 0.95)) ? "N" : ".";
  }),
);
/** カラフル スプレー（8 色の つぶ。いつも 同じ ならび） */
export const SPRINKLES = (() => {
  const r = seeded(48);
  const rows = grid(64, 64, () => ".").map((s) => [...s]);
  for (let k = 0, tries = 0; k < 22 && tries < 400; tries++) {
    const x = 12 + Math.floor(r() * 40);
    const y = 12 + Math.floor(r() * 40);
    const wide = r() < 0.5;
    const [x2, y2] = wide ? [x + 1, y] : [x, y + 1];
    if (Math.hypot(x + 0.5 - C0, y + 0.5 - C0) > 20 || rows[y][x] !== "." || rows[y2][x2] !== "." || rows[y - 1]?.[x] !== "." || rows[y][x - 1] !== ".") continue;
    rows[y][x] = rows[y2][x2] = DYE[k % 8];
    k++;
  }
  return paint(rows.map((s) => s.join("")));
})();

/** n この くだものを のせる 場所（まん中からの ずれ。上から 時計まわり） */
export function layout(n: number): (readonly [number, number])[] {
  const ring = (k: number, r: number, a0 = -Math.PI / 2) =>
    Array.from({ length: k }, (_, i) => [Math.round(r * Math.cos(a0 + (i * 2 * Math.PI) / k)), Math.round(r * Math.sin(a0 + (i * 2 * Math.PI) / k))] as const);
  if (n <= 1) return [[0, 0]];
  if (n === 2) return [[-6, 0], [6, 0]];
  if (n <= 6) return ring(n, [0, 0, 0, 7, 8, 10, 11][n], n === 4 ? -Math.PI * 0.75 : -Math.PI / 2);
  if (n <= 8) return [...ring(n - 1, 13), [0, 0]];
  return [...ring(n - 4, 16), ...ring(4, 7, -Math.PI * 0.75)];
}
/** くだものの 絵の 左上（まん中からの ずれ → やく台の 中の 場所） */
export const itemAt = ([dx, dy]: readonly [number, number]) => [C0 + dx - 4, C0 + dy - 4] as const;
export const FRUIT_PATHS = FRUITS.map((f) => paint(f.rows));

/* ───── まいた クレープ（32 × 40。上に クリームと くだもの、下は 紙で つつむ） ───── */

const coneIn = (x: number, y: number) => y >= 13 && y <= 39 && Math.abs(x + 0.5 - 16) <= 13.5 * (1 - (y - 13) / 27.5) + 0.6;
const flapIn = (x: number, y: number) => y <= 15 && ((x + 0.5 - 16) / 15.2) ** 2 + ((y + 0.5 - 13) / 10.5) ** 2 < 1;
/** まいた 生地（うしろの ふちと、コーン） */
export const CONE = paint(
  over(
    shape(32, 40, flapIn, "E", "f", (x, y) => (y < 8 && (x + y) % 5 === 0 ? "F" : null)),
    shape(32, 40, coneIn, "E", "f", (x, y) => {
      // まいた すじ
      const t = y - 14 - (x - 4) * 0.55;
      return Math.abs(t - 3) < 0.6 || Math.abs(t - 11) < 0.6 ? "F" : null;
    }),
  ),
);
const sleeveIn = (x: number, y: number) => y >= 25 && y <= 39 && Math.abs(x + 0.5 - 16) <= 13.5 * (1 - (y - 13) / 27.5) + 1.8;
/** 紙の つつみ（白い 紙に 8 色の すじ） */
export const SLEEVE = paint(shape(32, 40, sleeveIn, "w", "k", (x, y) => (y === 28 ? DYE[Math.floor((x - 4) / 3) % 8] : y === 35 ? "l" : null)));
const domeIn = (x: number, y: number) => ((x + 0.5 - 16) / 12.8) ** 2 + ((y + 0.5 - 14) / 6.4) ** 2 < 1;
export const DOME = CREAMS.map((c, i) => paint(shape(32, 40, domeIn, c.fill, c.edge, (x, y) => (y < 13 && (x * 3 + y) % 9 === 0 ? (i ? "F" : "w") : null))));
export const DOME_SAUCE = paint(grid(32, 40, (x, y) => (domeIn(x, y) && x > 4 && x < 28 && Math.abs(y + 0.5 - (13.5 + 1.6 * Math.sin(x * 0.9))) < 0.75 ? "N" : ".")));
export const DOME_SPR = paint(grid(32, 40, (x, y) => (domeIn(x, y) && y > 9 && y < 19 && (x * 7 + y * 3) % 11 === 0 ? DYE[(x + y) % 8] : ".")));
/** まいた クレープの 上に 見える くだもの（9 × 9 の 左上） */
const TOP_AT: readonly (readonly [number, number])[][] = [
  [],
  [[11, 4]],
  [[6, 5], [17, 5]],
  [[2, 7], [11, 3], [20, 7]],
  [[1, 8], [8, 3], [15, 3], [22, 8]],
];
/** のっている くだもの（色の じゅん）から、上に 見せる 4 つまで（ちがう 色を さきに） */
export function coneTops(fruits: readonly number[]) {
  const kinds = [...new Set(fruits)];
  const pick = [...kinds, ...fruits.filter((f, i) => fruits.indexOf(f) !== i)].slice(0, 4).sort((a, b) => a - b);
  return pick.map((f, i) => ({ f, at: TOP_AT[pick.length][i] }));
}

/** 絵を かさねる じゅん（どれも 左上からの ずれ つき） */
export type Layer = { p: Paths; at: readonly [number, number] };
/** 平らな クレープ（生地・クリーム・くだもの・しあげ）。64 × 64 の 中 */
export function flatLayers(m: Made): Layer[] {
  const out: Layer[] = [{ p: BATTER, at: [0, 0] }];
  if (m.cream >= 0) out.push({ p: CREAM[m.cream], at: [0, 0] });
  const fs = [...m.fruits].sort((a, b) => a - b);
  const pos = layout(fs.length);
  fs.forEach((f, i) => out.push({ p: FRUIT_PATHS[f], at: itemAt(pos[i]) }));
  if (m.sauce) out.push({ p: SAUCE, at: [0, 0] });
  if (m.spr) out.push({ p: SPRINKLES, at: [0, 0] });
  return out;
}
/** まいた クレープ。32 × 40 の 中 */
export function coneLayers(m: Made): Layer[] {
  const out: Layer[] = [{ p: CONE, at: [0, 0] }];
  if (m.cream >= 0) out.push({ p: DOME[m.cream], at: [0, 0] });
  for (const t of coneTops(m.fruits)) out.push({ p: FRUIT_PATHS[t.f], at: t.at });
  if (m.cream >= 0 && m.sauce) out.push({ p: DOME_SAUCE, at: [0, 0] });
  if (m.cream >= 0 && m.spr) out.push({ p: DOME_SPR, at: [0, 0] });
  out.push({ p: SLEEVE, at: [0, 0] });
  return out;
}
/** じぶんの クレープの 画像（720 × 540）。head は 上の 字、foot は 下の 字（2 行まで）、font は 字の 形 */
export function cardCanvas(m: Made, head: string, foot: readonly string[], font: string) {
  const [W, H, T] = [720, 540, 18];
  const cv = document.createElement("canvas");
  [cv.width, cv.height] = [W, H];
  const x = cv.getContext("2d");
  if (!x) return cv;
  x.fillStyle = "#fffaf0";
  x.fillRect(0, 0, W, H);
  for (let i = 0; i * T < W; i++)
    for (const [k, t] of [[i, 0], [i + 4, H - T]] as const) {
      x.fillStyle = HEX[k % 8];
      x.fillRect(i * T, t, T, T);
    }
  const draw = (list: readonly Layer[], l: number, t: number, cell: number) => {
    for (const { p, at } of list) {
      x.setTransform(cell, 0, 0, cell, l + at[0] * cell, t + at[1] * cell);
      for (const q of p) {
        x.fillStyle = q.fill;
        x.fill(new Path2D(q.d));
      }
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
  };
  draw([{ p: GRIDDLE, at: [0, 0] }, ...flatLayers(m)], 44, 108, 5);
  draw(coneLayers(m), 432, 92, 6.5);
  const text = (s: string, cy: number, size: number, c: string) => {
    x.font = `${size}px ${font}`;
    const w = x.measureText(s).width;
    if (w > W - 80) x.font = `${Math.floor((size * (W - 80)) / w)}px ${font}`;
    Object.assign(x, { textAlign: "center", textBaseline: "middle", fillStyle: c });
    x.fillText(s, W / 2, cy);
  };
  text(head, 62, 40, "#1f2547");
  foot.slice(0, 2).forEach((s, i) => text(s, 466 + i * 34, i ? 24 : 26, i ? "#434a74" : "#1f2547"));
  return cv;
}

/* ───── お店（160 × 104） ───── */

export const SW = 160;
export const SH = 104;
/** やく台の 左上・おきゃくさんの あたまの 左上・しろ・カウンターの 上・まいた クレープ（やく台の 上と、おきゃくさんが もつ 所） */
export const AT = { grill: [66, 21], guest: [3, 63], me: [131, 61], counter: 84, cone: [82, 30], held: [23, 54] } as const;
/** のき（8 色と 白の しま、下は なみなみ） */
export const AWNING = paint(
  grid(SW, 15, (x, y) => {
    const lx = x % 10;
    const inside = (yy: number, xx: number) => yy >= 0 && (yy < 10 || ((xx - 4.5) / 5) ** 2 + ((yy - 9.5) / 4.6) ** 2 < 1);
    if (!inside(y, lx)) return ".";
    if (y === 0 || !inside(y + 1, lx) || !inside(y, lx - 1) || !inside(y, lx + 1)) return "k";
    const i = Math.floor(x / 10);
    if (y === 1) return "w";
    return i % 2 ? "w" : DYE[(i / 2) % 8];
  }),
);
/** はしら（左右）・カウンター（木の 板と、紙を はった 前） */
export const POSTS = paint(grid(SW, 72, (x, y) => (x === 2 || x === 157 ? "k" : x < 2 ? (y % 9 === 4 ? "T" : "t") : x > 157 ? (y % 9 === 4 ? "T" : "t") : ".")), 0, 12);
export const COUNTER = paint(
  grid(SW, SH - 84, (x, y) => {
    if (y === 0 || y === 5) return "k";
    if (y < 5) return y === 4 ? "T" : (x * 3 + y * 5) % 17 === 0 ? "T" : "t";
    if (y === 6) return "C";
    return x % 40 === 39 ? "C" : "x";
  }),
  0,
  84,
);
/** 空の 小さな 雲（紙） */
export const SKY = paint(
  grid(SW, 40, (x, y) => {
    const cloud = (cx: number, cy: number, w: number) => ((x - cx) / w) ** 2 + ((y - cy) / 2.6) ** 2 < 1 || ((x - cx - w * 0.3) / (w * 0.5)) ** 2 + ((y - cy + 2) / 2.4) ** 2 < 1;
    return cloud(98, 21, 9) || cloud(146, 26, 6) ? "w" : ".";
  }),
);
/** しろの うしろの メニュー（紙の 札に、まいた クレープ 3 つ） */
export const MENU = (() => {
  const rows = grid(26, 22, (x, y) => (x === 0 || y === 0 || x === 25 || y === 21 ? "k" : y === 1 || x === 1 ? "w" : "x")).map((r) => [...r]);
  // テープ
  for (const [tx, ty] of [[3, 0], [4, 0], [21, 0], [22, 0], [3, 1], [22, 1]]) rows[ty][tx] = "s";
  // 小さな コーン 3 つ（上の 色は ちがう）
  [["h", "r"], ["y", "g"], ["p", "b"]].forEach(([a, c], k) => {
    const ox = 3 + k * 7;
    const pic = [".ab.", "acba", "EEEE", ".ww.", ".ww."];
    pic.forEach((r, y) => [...r].forEach((ch, x) => ch !== "." && (rows[5 + y][ox + x] = ch === "a" ? a : ch === "b" ? c : ch === "c" ? "c" : ch)));
  });
  // 線（字の かわり）
  for (let x = 4; x < 22; x++) if (x % 6 !== 3) rows[14][x] = rows[17][x] = "l";
  return paint(rows.map((r) => r.join("")), 128, 22);
})();

/** カウンターの 前の 札（その日の おきゃくさん 8 人。7 × 7） */
export type Grade = "p" | "c" | "x" | "l";
export const TALLY: Record<Grade | "todo" | "now", Paths> = {
  todo: paint(["..lll..", ".l...l.", "l.....l", "l.....l", "l.....l", ".l...l.", "..lll.."]),
  now: paint(["..kkk..", ".kyyyk.", "kyyyyyk", "kyyyyyk", "kyyyyyk", ".kyyyk.", "..kkk.."]),
  p: paint([".kk.kk.", "khhkhhk", "khwhhhk", "khhhhhk", ".khhhk.", "..khk..", "...k..."]),
  c: paint(["..kkk..", ".kyyyk.", "kykykyk", "kyyyyyk", "kykkkyk", ".kyyyk.", "..kkk.."]),
  x: paint(["..kkk..", ".klllk.", "klllllk", "klllllk", "klllllk", ".klllk.", "..kkk.."]),
  l: paint(["m.....m", ".m...m.", "..m.m..", "...m...", "..m.m..", ".m...m.", "m.....m"]),
};
export const tallyX = (i: number) => 37 + i * 11;
/** はーと（よろこぶ）・ゆげ */
export const HEART = paint([".kk.kk.", "khhkhhk", "khwhhhk", "khhhhhk", ".khhhk.", "..khk..", "...k..."]);
export const STEAM = paint([".w.", "w..", "w..", ".w.", "..w", "..w", ".w."]);
/** ボタンの 絵：おたま（やく）・まく・わたす（はーと）・やりなおし */
export const ICON = {
  bake: paint(["......kk.", ".....kmk.", "....kmk..", "...kmk...", "kkkkkk...", "kllllk...", "keeeek...", ".kkkk...."]),
  give: HEART,
  redo: paint(["...kkk...", ".kk...k..", "k.......k", "k.......k", "k....kkkk", "k.....kk.", ".k.....k.", "..kkk...."]),
};

/* ───── おきゃくさん（紙の 人形。よこ 24 マス。あたまは 14 だん、その下に からだ） ───── */

const HEAD = [
  "......kkkkkkkkkkkk......",
  "....kkxxxxxxxxxxxxkk....",
  "...kxxxxxxxxxxxxxxxxk...",
  "..kxxxxxxxxxxxxxxxxxxk..",
  "..kxxxxxxxxxxxxxxxxxxk..",
  ".kxxxxxxxxxxxxxxxxxxxxk.",
  ".kxxxxxxxxxxxxxxxxxxxxk.",
  ".kxxxxxxxxxxxxxxxxxxxxk.",
  ".kxxxxxxxxxxxxxxxxxxxxk.",
  ".kxxxxxxxxxxxxxxxxxxxxk.",
  "..kxxxxxxxxxxxxxxxxxxk..",
  "...kxxxxxxxxxxxxxxxxk...",
  "....kkxxxxxxxxxxxxkk....",
  "......kkkkkkkkkkkk......",
];
const BODY = [
  ".....kzzzzzzzzzzzzk.....",
  "...kkzzzzzzzzzzzzzzkk...",
  "..kzzzzzzzzzzzzzzzzzzk..",
  ".kzzzzzzzzzzzzzzzzzzzzk.",
  ".kzzzzzzzzzzzzzzzzzzzzk.",
  "kzzzzzzzzzzzzzzzzzzzzzzk",
  "kzzzzzzzzzzzzzzzzzzzzzzk",
  "kzzzzzzzzzzzzzzzzzzzzzzk",
];
/**
 * ears：あたまの 上の 行。head・body：あたま・からだの 左上から 重ねる 絵。cover：いちばん 上から 重ねる 絵（耳と あたまの さかい）。
 * eye：目の 色と、上下の ずれ（かえるは 上の まるの 中）
 */
type WhoDef = { name: string; x: string; z: string; ears: Rows; head?: Rows; body?: Rows; cover?: Rows; eye?: { c?: string; dy?: number } };
const pad = (rows: Rows) => rows.map((r) => r.padEnd(24, "."));
const WHO: readonly WhoDef[] = [
  {
    name: "うさぎさん", x: "w", z: "h",
    ears: ["......kkk......kkk......", ".....kwhwk....kwhwk.....", ".....kwhwk....kwhwk.....", ".....kwhwk....kwhwk.....", ".....kwhwk....kwhwk.....", ".....kwhwk....kwhwk.....", ".....kwwwk....kwwwk.....", "......kwk......kwk......"],
  },
  {
    name: "ねこさん", x: "o", z: "s",
    ears: ["...kk..............kk...", "...kok............kok...", "...kohk..........khok...", "...koook........koook..."],
    head: pad(["", ".........O..O", "..........O..O", "...........O.O"]),
  },
  {
    name: "くまさん", x: "t", z: "g",
    ears: ["...kkkk........kkkk.....", "..kttttk......kttttk....", "..ktTTtk......ktTTtk....", "..kttttkk....kkttttk...."].map((r) => ".".concat(r.slice(0, 23))),
    head: pad(["", "", "", "", "", "", "", ".........xxxxxx", "........xxxxxxxx", "........xxxxxxxx", ".........xxxxxx"]),
  },
  {
    name: "いぬさん", x: "x", z: "r",
    ears: [],
    head: pad(["", "kkk..................kkk", "kTTk................kTTk", "kTTTk..............kTTTk", "kTTTk..............kTTTk", "kTTTk..............kTTTk", "kTTTk..............kTTTk", ".kTk................kTk.", "..k..................k.."]),
  },
  {
    name: "ペンギンさん", x: "b", z: "y",
    ears: [],
    head: pad(["", "", "", "", ".....wwwww..wwwww", "....wwwwwwwwwwwwwww", "...wwwwwwwwwwwwwwwwww", "...wwwwwwwwwwwwwwwwww", "...wwwwwwwwwwwwwwwwww", "....wwwwwwwwwwwwwwww", ".....wwwwwwwwwwwwww", "......wwwwwwwwwwww"]),
    body: pad(["", "", ".......wwwwwwwwww", "......wwwwwwwwwwww", "......wwwwwwwwwwww"]),
  },
  {
    name: "かえるさん", x: "g", z: "o", eye: { dy: -8 },
    ears: [".....kkkkk....kkkkk.....", "....kgwwwgk..kgwwwgk....", "....kgwwwgk..kgwwwgk....", "....kggwggk..kggwggk...."],
    cover: pad(["", "", "", "", "...kggggggkkkkggggggk...", "..kggggggggggggggggggk.."]),
  },
  {
    name: "パンダさん", x: "w", z: "s", eye: { c: "w" },
    ears: ["..kkkk............kkkk..", ".kkkkkk..........kkkkkk.", ".kkkkkkk........kkkkkkk."],
    head: pad(["", "", "", "", "", "......ddd......ddd", ".....ddddd....ddddd", ".....ddddd....ddddd", "......ddd......ddd"]),
  },
  {
    name: "ねずみさん", x: "l", z: "p",
    ears: [".kkkkk............kkkkk.", "klllllk..........klllllk", "klhhhlk..........klhhhlk", "klhhhlk..........klhhhlk", ".klllk............klllk."],
  },
  {
    name: "ぶたさん", x: "q", z: "b",
    ears: ["...kk..............kk...", "..khhk............khhk..", "..khhhk..........khhhk.."],
    head: pad(["", "", "", "", "", "", "", ".........hhhhhh", ".........hHhhHh"]),
  },
  {
    name: "おばあちゃん", x: "u", z: "p",
    ears: ["........kkkkkkkk........", ".......kllllllllk.......", "........kkkkkkkk........"],
    head: pad(["", "....kklllllllllllkk", "...klllllllllllllllk", "..kllllll.llllllllllk", "..klll........llllllk", ".....kkkkk....kkkkk", ".....k...kkkkkk...k", ".....k...k....k...k", ".....kkkkk....kkkkk"]),
    body: pad(["", "", "...........w", "..........www"]),
  },
  {
    name: "おとこのこ", x: "u", z: "y",
    ears: [".......kkkkkkkkkk.......", ".....kkrrrrrrrrrrkk.....", "....krrrrrrwrrrrrrrk...."],
    head: pad(["", "....kkrrrrrrrrrrrrkk", "...krrrrrrrrrrrrrrrrkkk.", "..krrrrrrrrrrrrrrrrrrrrk", "..kkkkkkkkkkkkkkkkkkkkkk"]),
  },
];
export const GUESTS = WHO.map((w) => w.name);
/** おきゃくさんの 絵（顔なし）と、あたまの 上の 高さ（耳の ぶん） */
export const guestBase = WHO.map((w) => {
  const e = w.ears.length;
  let rows = [...pad(w.ears), ...HEAD.map((r) => r.replace(/x/g, w.x)), ...BODY.map((r) => r.replace(/z/g, w.z))];
  if (w.head) rows = over(rows, w.head, 0, e);
  if (w.body) rows = over(rows, w.body.map((r) => r.replace(/z/g, w.z)), 0, e + 14);
  if (w.cover) rows = over(rows, w.cover, 0, 0);
  return { rows, top: e, h: rows.length, paths: paint(rows) };
});

/** 顔（あたまの 左上から。目・口・ほっぺ・なみだ・あせ） */
export type Face = "n" | "happy" | "smile" | "meh" | "sad" | "hurry";
const EYES = {
  dot: [[7, 6], [7, 7], [16, 6], [16, 7]],
  joy: [[6, 7], [7, 6], [8, 7], [15, 7], [16, 6], [17, 7]],
} as const;
const MOUTH = {
  smile: [[10, 9], [13, 9], [11, 10], [12, 10]],
  open: [[10, 9], [11, 9], [12, 9], [13, 9], [10, 10], [13, 10], [11, 11], [12, 11]],
  flat: [[10, 10], [11, 10], [12, 10], [13, 10]],
  frown: [[11, 9], [12, 9], [10, 10], [13, 10]],
  o: [[11, 9], [12, 9], [10, 10], [13, 10], [11, 11], [12, 11]],
} as const;
const FACE_DEF: Record<Face, { eyes: keyof typeof EYES; mouth: keyof typeof MOUTH; cheek?: boolean; tear?: boolean; sweat?: boolean; tongue?: boolean }> = {
  n: { eyes: "dot", mouth: "smile" },
  happy: { eyes: "joy", mouth: "open", cheek: true, tongue: true },
  smile: { eyes: "dot", mouth: "smile", cheek: true },
  meh: { eyes: "dot", mouth: "flat" },
  sad: { eyes: "dot", mouth: "frown", tear: true },
  hurry: { eyes: "dot", mouth: "o", sweat: true },
};
/** who ばんめの おきゃくさんの 顔（絵の 左上から） */
export function faceOf(face: Face, who: number): Paths {
  const f = FACE_DEF[face];
  const g = guestBase[who];
  const { c = "k", dy = 0 } = WHO[who].eye ?? {};
  const rows = grid(24, g.h, () => ".").map((r) => [...r]);
  const put = (pts: readonly (readonly [number, number])[], ch: string, sy = 0) => pts.forEach(([x, y]) => (rows[y + g.top + sy][x] = ch));
  if (f.cheek) put([[4, 9], [5, 9], [18, 9], [19, 9]], "q");
  put(EYES[f.eyes], c, dy);
  put(MOUTH[f.mouth], "k");
  if (f.tongue) put([[11, 10], [12, 10]], "h");
  if (f.tear) put([[7, 8], [7, 9], [6, 10]], "s", dy);
  if (f.sweat) put([[20, 2], [20, 3], [19, 4], [21, 4], [20, 5]], "s");
  return paint(rows.map((r) => r.join("")));
}

/* ───── ちゅうもんと くらべかた ───── */

export type Made = { cream: number; fruits: readonly number[]; sauce: boolean; spr: boolean };
export type Order = Made;
/** 1 日の おきゃくさん（8 人）の むずかしさ：くだものの しゅるい・こ数・しあげの 数 */
const PLAN: readonly { kinds: readonly [number, number]; total: readonly [number, number]; tops: readonly [number, number] }[] = [
  { kinds: [1, 1], total: [1, 2], tops: [0, 0] },
  { kinds: [1, 1], total: [2, 2], tops: [0, 0] },
  { kinds: [2, 2], total: [2, 3], tops: [0, 0] },
  { kinds: [2, 2], total: [3, 3], tops: [0, 1] },
  { kinds: [2, 3], total: [3, 3], tops: [1, 1] },
  { kinds: [3, 3], total: [3, 4], tops: [1, 1] },
  { kinds: [3, 3], total: [4, 4], tops: [1, 2] },
  { kinds: [3, 4], total: [4, 4], tops: [2, 2] },
];
export const DAY = PLAN.length;
const pickIn = (r: () => number, [lo, hi]: readonly [number, number]) => lo + Math.floor(r() * (hi - lo + 1));
const keyOf = (m: Made) => `${m.cream}${[...m.fruits].sort().join("")}${+m.sauce}${+m.spr}`;
/** k 人目の ちゅうもん（まえの 人と 同じには しない） */
export function makeOrder(k: number, r: () => number, prev?: Order | null): Order {
  const p = PLAN[Math.min(k, DAY - 1)];
  for (let tries = 0; ; tries++) {
    const kinds = pickIn(r, p.kinds);
    const total = Math.max(kinds, pickIn(r, p.total));
    const pool = [0, 1, 2, 3, 4, 5, 6, 7].map((v) => [r(), v] as const).sort((a, b) => a[0] - b[0]).slice(0, kinds).map(([, v]) => v);
    const fruits = [...pool];
    while (fruits.length < total) {
      const f = pool[Math.floor(r() * pool.length)];
      if (fruits.filter((x) => x === f).length < 3) fruits.push(f);
    }
    const tops = pickIn(r, p.tops);
    const sauceFirst = r() < 0.5;
    const o: Order = { cream: r() < 0.62 ? 0 : 1, fruits: fruits.sort((a, b) => a - b), sauce: tops === 2 || (tops === 1 && sauceFirst), spr: tops === 2 || (tops === 1 && !sauceFirst) };
    if (!prev || keyOf(o) !== keyOf(prev) || tries > 8) return o;
  }
}
export const countOf = (m: Made, f: number) => m.fruits.filter((x) => x === f).length;
/** ちゅうもんとの ちがい（クリーム・くだもの 1 こ・しあげ 1 つで 1） */
export function diffOf(o: Order, m: Made) {
  let d = o.cream === m.cream ? 0 : 1;
  for (let f = 0; f < 8; f++) d += Math.abs(countOf(o, f) - countOf(m, f));
  return d + +(o.sauce !== m.sauce) + +(o.spr !== m.spr);
}
export const gradeOf = (d: number): Grade => (d === 0 ? "p" : d <= 2 ? "c" : "x");
/** ねだん（えん）：300 と、くだもの・しあげ 1 つ 50 */
export const priceOf = (m: Made) => 300 + 50 * (m.fruits.length + +m.sauce + +m.spr);
/** まてる 時間（ミリ秒）：30 秒と、材料 1 つ 5 秒 */
export const patienceOf = (o: Order) => 30_000 + 5_000 * (1 + o.fruits.length + +o.sauce + +o.spr);
/** ちゅうもんを ことばで（読み上げ・絵の 説明） */
export function sayOf(m: Made) {
  const parts: string[] = [];
  if (m.cream >= 0) parts.push(CREAMS[m.cream].say);
  for (let f = 0; f < 8; f++) {
    const n = countOf(m, f);
    if (n) parts.push(`${FRUITS[f].name} ${n}\u00a0こ`);
  }
  if (m.sauce) parts.push(TOPS[0].say);
  if (m.spr) parts.push(TOPS[1].say);
  return parts.join("、") || "なにも のっていない";
}
/** 1 まいの 記録（ひょう・クリーム・くだもの・しあげ）を 短い 字に（例 "p0022a"。かえった 人は "l"） */
export const codeOf = (g: Grade, m: Made | null) => (g === "l" || !m ? "l" : `${g}${m.cream < 0 ? "-" : m.cream}${m.fruits.join("")}${m.sauce ? "a" : ""}${m.spr ? "b" : ""}`);
export function fromCode(s: string): { g: Grade; m: Made | null } | null {
  if (s === "l") return { g: "l", m: null };
  const t = /^([pcx])([01-])([0-7]{0,12})(a?)(b?)$/.exec(s);
  if (!t) return null;
  return { g: t[1] as Grade, m: { cream: t[2] === "-" ? -1 : Number(t[2]), fruits: [...t[3]].map(Number), sauce: !!t[4], spr: !!t[5] } };
}

/* ───── ことば ───── */

export const LINES: Record<"hello" | Grade | "hurry", readonly string[]> = {
  hello: ["こんにちは！ これ ください", "これに してね！", "いい におい！ これ ほしいな", "おなか すいたー。これ ください", "これ、つくれる？"],
  p: ["わあ、ぴったり！ ありがとう！", "これ これ！ だいすき！", "えと おなじ！ すごーい！", "おいしそう！ ありがとう！"],
  c: ["ちょっと ちがうけど、おいしそう！", "あれ？ でも うれしいな。ありがとう", "ちょっと ちがうけど、いただきます！"],
  x: ["あれれ？ ちゅうもんと ちがうよ…", "うーん、ふしぎな クレープ！"],
  hurry: ["はやく たべたいな…", "おなか ぺこぺこ…", "そろそろ かな？"],
  l: ["まちくたびれちゃった… またね", "また こんど くるね…"],
};
/** しろの ことば */
export const ME = {
  idle: "いらっしゃいませ！ おみせを ひらこう",
  open: "おみせ、ひらいたよ！",
  look: "ちゅうもんの えを 見てね。まずは「やく」！",
  bake: "じゅわー！ きじを やくよ",
  baked: "やけた！ えと おなじに のせよう",
  roll: "くるっと まくよ！",
  rolled: "できた！ 「わたす」を おしてね",
  freeRolled: "まけたよ！「できあがり」を おしてね",
  full: "もう のらないよ",
  rolledNo: "もう まいちゃった。やりなおす？",
  redo: "ぽいっ。もう 1\u00a0かい やこう",
  p: "やったね！ ぴったり！",
  c: "おしい！ つぎは ぴったりに しよう",
  x: "ちゅうもんの えを よく 見てね",
  left: "あっ… まにあわなかった",
  hurry: "いそごう！",
  end: "おみせ、おしまい！ おつかれさま",
  held: "ひとやすみ。「つづける」で また ひらくよ",
  free: "すきな クレープを つくってね！",
  freeDone: "できあがり！ すてきな クレープ",
} as const;

/* ───── その端末だけの 記録（muchu-crepe）の かたち ───── */

/** コインの 出る おみせ（1 日） */
export const RUNS = 3;
/** days：おわった おみせの 数・served：わたした 数・perfect：ぴったりの 数・best：1 日の ぴったりの いちばん（-1 は 未取組）・sales：うりあげの いちばん・
 * coinDay / coinRuns：その日に コインの 出た おみせの 数・last：まえの おみせの クレープ（codeOf）・made：じぶんの クレープの 数 */
export type Rec = { v: 1; days: number; served: number; perfect: number; best: number; sales: number; coinDay: string; coinRuns: number; last: readonly string[]; made: number };
export const NO_REC: Rec = { v: 1, days: 0, served: 0, perfect: 0, best: -1, sales: 0, coinDay: "", coinRuns: 0, last: [], made: 0 };
const int = (n: unknown, lo: number, hi: number) => (typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi ? n : null);
/** 知らない 形・こわれた 記録は、分かる 所だけ 使う */
export function cleanRec(o: unknown): Rec {
  if (!o || typeof o !== "object") return NO_REC;
  const v = o as Record<string, unknown>;
  const day = typeof v.coinDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.coinDay) ? v.coinDay : "";
  return {
    v: 1, days: int(v.days, 0, 1e7) ?? 0, served: int(v.served, 0, 1e8) ?? 0, perfect: int(v.perfect, 0, 1e8) ?? 0, best: int(v.best, -1, DAY) ?? -1,
    sales: int(v.sales, 0, 1e6) ?? 0, coinDay: day, coinRuns: day ? (int(v.coinRuns, 0, RUNS) ?? 0) : 0, made: int(v.made, 0, 1e7) ?? 0,
    last: Array.isArray(v.last) ? v.last.filter((s): s is string => typeof s === "string" && !!fromCode(s)).slice(0, DAY) : [],
  };
}

/* ───── しろの 顔（sprites.tsx の しろの 絵の、顔の 行だけ かえる） ───── */

export type Me = "n" | "happy" | "wow" | "sad";
export function shiroFaces(base: Rows): Record<Me, Rows> {
  const withFace = (f: Record<number, string>) => base.map((r, i) => f[i] ?? r);
  return {
    n: base,
    happy: withFace({ 7: ".k..kwwwwwwwwwwk..", 8: "....kwwkwwwwkwwk..", 9: "....kwkwkwwkwkwk..", 10: "....kwhwwwwwwhwk..", 11: "...kkwwwkwwkwwwkk.", 12: "....kwwwwkkwwwwk.." }),
    wow: withFace({ 6: "kwk.kwwwwwwwwwwk.k", 7: ".k..kwkkwwwwkkwk.k", 8: "....kwkkwwwwkkwkk.", 10: "....kwhwwkkwwhwk..", 11: "...kkwwwwkkwwwwk..", 12: "..k.kwwwwwwwwwwk.." }),
    sad: withFace({ 6: "kwk.kwwwwwwwwwwks.", 7: ".k..kwwwwwwwwwwkss", 8: "....kwwkwwwwkwwk..", 9: "....kwwkwwwwkwwk..", 10: "....kwhwwkkwwhwk..", 11: "...kkwwwkwwkwwwkk." }),
  };
}
