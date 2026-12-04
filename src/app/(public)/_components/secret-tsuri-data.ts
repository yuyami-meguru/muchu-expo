/*
 * しろのつりぼり（secret-tsuri.tsx）の、さかな 16 しゅるいと、池のドット絵。v0.46.0（2026-12-05 ユーザー「16 周目も足す」）
 * - さかなは ぜんぶ 紙。8 色（バンダナの色の順）は、同じ白い おりがみを そめた形。もようの 4 つ・めずらしい 3 つ・まぼろしの 1 つ
 * - 絵は 1 文字 1 マス（右向き。しっぽは左）。k ふち・c 色・C かげ・h 明るい所。ほかの文字は PAL
 * - 池は よこ W × たて H ドット。下の絵（水・岸）と、上の絵（はす の 葉・あし・さんばし）。時間（朝・昼・夕方・夜）と季節で 少し かわる
 */
import { rng } from "./opening/util";

type Rows = readonly string[];
export const W = 160;
export const H = 120;
export const K = "#1f2547";
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const SHADES = ["#a82a24", "#c76a12", "#c99b14", "#2f8f57", "#45a5d6", "#25398a", "#5f4ed0", "#c4568f"] as const;
const TINTS = ["#f28a82", "#fbc478", "#fdeb9a", "#b7e6c6", "#c6ecfd", "#7f9bea", "#bfb3fb", "#f9bfd9"] as const;
const PAL: Record<string, string> = {
  k: K, w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", r: "#e2453c", R: "#a82a24", y: "#f7d03a", Y: "#c99b14", q: "#fff3b0",
  b: "#3b5cc4", B: "#25398a", g: "#5fbe85", G: "#2f8f57", n: "#e9e4d6", t: "#c99a52", T: "#8a5a22", D: "#5f3c14", o: "#f39a2b",
};

/* ───── さかな ───── */

const ORI: Rows = [".......kkk......", "kk....kccckk....", "khk..kcccchhkk..", ".khkkccccchwkhk.", "..kccccccchhhhhk", "..kCCCCCCCcccckk", ".kCkkCCCCCcccck.", "kCk..kCCCCcckk..", "kk....kCCCkk....", ".......kkk......"];
const KINGYO: Rows = ["kkk..........kkkk....", "kwrk.......kkrrrrkk..", "krwrk.....krrrrrrrrk.", ".krwrk...krrrrrrrwkrk", ".krrwrkkkrrrrrrrrrrrk", "..krrrrkrrrrrrrrrrrk.", "..krRRRkRRwwwwwwwwk..", ".kRwRRkkRwwwwwwwwk...", "kRwRk...kkwwwwwkk....", "kwRk......kkkkk......", "kkk.................."];
const FUGU: Rows = [".......kkkk.......", ".....kkyywwkk.....", "....krryywwbbk....", "...krrryywwbbgk...", "kk.krrryywwbbggk..", "krkkrrryywwbbgwwk.", "krrkrrryywwbbgwkk.", "krrkRRRYYllBBGggkk", "krkkRRRYYllBBGGGk.", "kk.kRRRYYllBBGGk..", "....kRRYYllBBGk...", ".....kkYYllkk.....", ".......kkkk......."];
const SAME: Rows = ["............kk..............", "...........knk..............", "kk........knnk..............", "knk......knnnk..............", "knnk..kkknnnnkkkkkkkkkk.....", ".knnkknnnnnnnnnnnnnnnnnkkk..", ".knnnnndnddndnndnnnmnmnwkkk.", "..knnnnnnnnnnnnnnnnmnmnnnnnk", ".knnnndnddnddnnnnnnmnmnkkkkk", "knnkkwwwwwwwwwwwwwwwwwwkwk..", "kwk..kkwwwwwwwwwwwwwwkkk....", "kk.....kkkkkkkkkkkkkkk......"];
const GOLD: Rows = ["........k.k.k.....", "kk.....kqkqkqk....", "kqk...kyyywqqqkk..", ".kqk.kyyywyqqqqqkk", "..kqkyyywyyqqwkqqk", "...kyyyyyyyqqqqqqk", "...kYYYYYYYyyyyykk", "..kYkYYYYYYyywyyk.", ".kYk.kYYYYYyyykk..", "kYk...kYYYYYkk....", "kk.....kkkkkk....."];

type Paint = (ch: string, x: number, y: number) => string | undefined;
const dyed = (i: number): Paint => (ch) => (ch === "c" ? DYES[i] : ch === "C" ? SHADES[i] : ch === "h" ? TINTS[i] : PAL[ch]);
/** 色の所（c・C・h）だけ、もようで ぬる */
const pattern = (f: (ch: string, x: number, y: number) => string): Paint => (ch, x, y) => ("cCh".includes(ch) ? f(ch, x, y) : PAL[ch]);
const tone = (i: number, ch: string) => (ch === "C" ? SHADES[i] : ch === "h" ? TINTS[i] : DYES[i]);

/** rank：0 ふつう・1 めずらしい・2 とても めずらしい・3 まぼろし。cm は大きさのはば。tail は しっぽの はば（ゆらす所）。
 *  time は 朝・昼・夕方・夜、season は 春・夏・秋・冬 の 出やすさ（ないものは 1） */
export type Fish = { id: string; name: string; rank: 0 | 1 | 2 | 3; hint: string; note: string; cm: readonly [number, number]; rows: Rows; paint: Paint; tail: number; time?: readonly number[]; season?: readonly number[] };
const COLOR_NAMES = ["赤い", "オレンジの", "黄色い", "緑の", "水色の", "青い", "紫の", "ピンクの"];
const COLOR_HINTS = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"];
const COLOR_NOTES = ["いちばん げんきな 色。よく つれるよ。", "夕やけの 色。夕方に よく 来るよ。", "おひさまの 色。朝が すき。", "水草の かげで、ひと休み。", "水と 同じ 色で、かくれんぼ じょうず。", "夜に なると、すいすい およぐ。", "ちょっぴり はずかしがりや。", "春に なると、よく 出てくるよ。"];
const COLOR_IDS = ["aka", "orange", "kiiro", "midori", "mizu", "ao", "murasaki", "pink"];
const COLOR_TIME = [undefined, [1, 1, 1.6, 1], [1.6, 1, 1, 0.8], undefined, undefined, [0.8, 1, 1, 1.6], [1, 1, 1, 1.5], undefined];
const COLOR_SEASON = [undefined, [1, 1, 1.3, 1], undefined, [1.2, 1.2, 1, 1], [1, 1.3, 1, 1.3], [1, 1, 1, 1.2], undefined, [1.5, 1, 1, 1]];

export const FISH: readonly Fish[] = [
  ...COLOR_IDS.map((id, i): Fish => ({ id, name: `${COLOR_NAMES[i]} さかな`, rank: 0, hint: COLOR_HINTS[i], note: COLOR_NOTES[i], cm: [8, 22], rows: ORI, paint: dyed(i), tail: 3, time: COLOR_TIME[i], season: COLOR_SEASON[i] })),
  { id: "shima", name: "しましまの さかな", rank: 1, hint: "しましま", note: "しましまの 紙で おった さかな。", cm: [10, 26], rows: ORI, tail: 3, paint: pattern((ch, x) => (x % 3 === 1 ? (ch === "C" ? "#25398a" : "#3b5cc4") : ch === "C" ? "#c9d3e6" : "#ffffff")) },
  { id: "dot", name: "みずたまの さかな", rank: 1, hint: "みずたま", note: "みずたまの 紙で おった さかな。", cm: [10, 26], rows: ORI, tail: 3, season: [1, 1, 1, 1.3], paint: pattern((ch, x, y) => (y % 3 === 1 && (x + y) % 4 === 0 ? "#ffffff" : tone(7, ch))) },
  { id: "zigzag", name: "ギザギザの さかな", rank: 1, hint: "ギザギザ", note: "ギザギザもようの 紙で おった さかな。", cm: [10, 26], rows: ORI, tail: 3, paint: pattern((ch, x, y) => { const z = [0, 1, 2, 1][x % 4]; return y === 3 + z ? "#f7d03a" : y === 4 + z ? "#c99b14" : tone(3, ch); }) },
  { id: "niji", name: "にじいろの さかな", rank: 1, hint: "にじいろ", note: "同じ白から、8\u00a0色 ぜんぶに そまった。", cm: [10, 26], rows: ORI, tail: 3, season: [1.3, 1, 1, 1], paint: pattern((ch, x) => tone(Math.max(0, Math.min(7, Math.floor(((x - 2) * 8) / 13))), ch)) },
  { id: "kingyo", name: "おりがみの 金魚", rank: 2, hint: "あさ", note: "朝の 池で、しっぽを ひらひら。", cm: [5, 14], rows: KINGYO, tail: 7, paint: (ch) => PAL[ch], time: [2.2, 1, 0.8, 0.4], season: [1, 1.5, 1, 1] },
  { id: "fugu", name: "紙ふうせん ふぐ", rank: 2, hint: "ゆうがた", note: "ぷうっと ふくらむと、紙ふうせん。", cm: [8, 24], rows: FUGU, tail: 3, paint: (ch) => PAL[ch], time: [0.8, 1, 2.2, 1] },
  { id: "same", name: "しんぶん紙の さめ", rank: 2, hint: "よる", note: "しんぶん紙で できた 大きな さめ。夜に 来る。", cm: [40, 96], rows: SAME, tail: 4, paint: (ch) => PAL[ch], time: [0.6, 0.6, 1, 2.6] },
  { id: "kin", name: "金色の 紙の さかな", rank: 3, hint: "きらきら", note: "まぼろしの さかな。見られたら、すごい！", cm: [20, 45], rows: GOLD, tail: 4, paint: (ch) => PAL[ch] },
];
/** はじめて つったときの 夢中コイン（rank ごと） */
export const COIN = [1, 2, 3, 10] as const;
export const RANK_NAME = ["", "めずらしい", "とても めずらしい", "まぼろし"] as const;
export const GOLD_ID = FISH.length - 1;
export const sizeOf = (i: number) => ({ w: FISH[i].rows[0].length, h: FISH[i].rows.length });
/** まく ときの 帯の しるしの 色（からだの まん中） */
export const markOf = (i: number) => pixelOf(i, sizeOf(i).w >> 1, (sizeOf(i).h >> 1) - 1, 0) ?? "#f7d03a";

/** 池に あらわれる 出やすさ（slot：朝 0・昼 1・夕方 2・夜 3、season：春 0・夏 1・秋 2・冬 3） */
export function weightOf(i: number, slot: number, season: number) {
  const f = FISH[i];
  return [9, 5, 2.5, 0.5][f.rank] * (f.time?.[slot] ?? 1) * (f.season?.[season] ?? 1);
}
/** 見ている人の時計の 時間（朝・昼・夕方・夜）と 季節（おでかけと 同じ 分け方） */
export function sceneOf(d: Date) {
  const h = d.getHours();
  const m = d.getMonth() + 1;
  return { slot: h >= 5 && h < 8 ? 0 : h < 16 && h >= 8 ? 1 : h >= 16 && h < 19 ? 2 : 3, season: m >= 3 && m <= 5 ? 0 : m >= 6 && m <= 8 ? 1 : m >= 9 && m <= 11 ? 2 : 3 };
}

/** さかなの 1 マスの色（frame 1 は しっぽを 1 マス上げる。ghost は かげ） */
function pixelOf(i: number, x: number, y: number, frame: number): string | undefined {
  const f = FISH[i];
  const yy = frame && x < f.tail ? y + 1 : y;
  const ch = f.rows[yy]?.[x];
  return ch && ch !== "." ? f.paint(ch, x, yy) : undefined;
}
const sprites = new Map<string, HTMLCanvasElement>();
/** 池に描く さかな（face 1 右向き・-1 左向き。tint は 1 色の かげ・ひかり） */
export function fishSprite(i: number, frame: number, face: number, tint = "") {
  const key = `${i}/${frame}/${face}/${tint}`;
  let el = sprites.get(key);
  if (!el) {
    const { w, h } = sizeOf(i);
    el = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const g = el.getContext("2d");
    for (let y = 0; g && y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = pixelOf(i, face > 0 ? x : w - 1 - x, y, frame);
        if (!c) continue;
        g.fillStyle = tint || c;
        g.fillRect(x, y, 1, 1);
      }
    sprites.set(key, el);
  }
  return el;
}
export type Paths = readonly { fill: string; d: string }[];
const svgs = new Map<string, Paths>();
/** ずかん・つれた札の絵（色ごとの path。ghost は 1 色の かげ） */
export function fishPaths(i: number, ghost: boolean): Paths {
  const key = `${i}${ghost}`;
  const hit = svgs.get(key);
  if (hit) return hit;
  const { w, h } = sizeOf(i);
  const by = new Map<string, string>();
  for (let y = 0; y < h; y++)
    for (let x = 0, n = 1; x < w; x += n, n = 1) {
      const c = pixelOf(i, x, y, 0);
      const fill = c && (ghost ? "currentColor" : c);
      while (fill && x + n < w && (ghost ? !!pixelOf(i, x + n, y, 0) : pixelOf(i, x + n, y, 0) === c)) n++;
      if (fill) by.set(fill, `${by.get(fill) ?? ""}M${x} ${y}h${n}v1h-${n}z`);
    }
  const out = [...by].map(([fill, d]) => ({ fill, d }));
  svgs.set(key, out);
  return out;
}

/* ───── 池の絵 ───── */

/** うき（上の 4 段が 水の上） */
export const FLOAT: Rows = ["..k..", ".krk.", "krrrk", "kwwwk", ".kwk.", "..k.."];
export const HAND: Rows = ["....kk......", "...kwwk.....", "...kwwk.....", "...kwwkkk...", "...kwwkwwkk.", "...kwwwwwwwk", ".kkkwwwwwwwk", "kwwkwwwwwwwk", "kwwwwwwwwwwk", ".kwwwwwwwwk.", "..kwwwwwwwk.", "...kkkkkkk.."];
/** しろの すわる所（しろの絵の 左上）・さおを もつ手 */
export const SEAT = { x: 28, y: 69 } as const;
export const GRIP = { x: 45, y: 80 } as const;
/** 池の かたち（中心・はば）。inPond は 1 より小さいと 水 */
const PC = { x: 89, y: 57, rx: 70, ry: 47 };
export function inPond(x: number, y: number) {
  const nx = (x - PC.x) / PC.rx;
  const ny = (y - PC.y) / PC.ry;
  const a = Math.atan2(ny, nx);
  return Math.hypot(nx, ny) / (1 + 0.05 * Math.sin(3 * a + 0.7) + 0.035 * Math.sin(5 * a + 2.1));
}
/** さかなが およげる所・うきを なげられる所（さんばしと はしを よける） */
export const swimmable = (x: number, y: number) => inPond(x, y) < 0.8 && !(x < 58 && y > 68);
export const castable = (x: number, y: number) => inPond(x, y) < 0.78 && !(x < 64 && y > 62) && y > 18;

const hexes = new Map<string, readonly number[]>();
const rgb = (c: string) => {
  let v = hexes.get(c);
  if (!v) hexes.set(c, (v = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16))));
  return v;
};
const mix = (a: string, b: string, t: number) => `#${rgb(a).map((v, k) => Math.round(v + (rgb(b)[k] - v) * t).toString(16).padStart(2, "0")).join("")}`;

/** 時間ごとの 色（水・水のふち・紙のすじ・草・草の かげ） */
function colors(slot: number) {
  const day = { water: "#9ad6f5", deep: "#7cc3ec", fiber: "#c6ecfd", rim: "#ffffff", grass: "#b7e6c6", tuft: "#5fbe85", dark: "#2f8f57" };
  if (slot === 1) return day;
  if (slot === 3) return { water: "#29457f", deep: "#1f3769", fiber: "#3a5c9c", rim: "#8fa6d6", grass: "#3f7a5e", tuft: "#2f6650", dark: "#1d4a3a" };
  // 夕方：夕やけが うつる むらさきの 水
  if (slot === 2) return { water: "#b9b0e6", deep: "#9f95d8", fiber: "#d9d2f7", rim: "#fde8d4", grass: "#c7dcaa", tuft: "#86b373", dark: "#4f7d4a" };
  return Object.fromEntries(Object.entries(day).map(([n, c]) => [n, mix(c, "#fff1c9", n === "rim" ? 0.1 : 0.2)])) as typeof day;
}

export type Art = { bg: HTMLCanvasElement; top: HTMLCanvasElement; slot: number };
/** 池の絵（下の絵と 上の絵）を つくる。dark は 画面が くらい設定（少し くらく） */
export function paintPond(slot: number, season: number, dark: boolean): Art {
  const make = () => Object.assign(document.createElement("canvas"), { width: W, height: H });
  const [bg, top] = [make(), make()];
  const g = bg.getContext("2d");
  const t = top.getContext("2d");
  const art = { bg, top, slot };
  if (!g || !t) return art;
  const c = colors(slot);
  const r = rng(slot * 31 + season * 7 + 5);
  const img = g.createImageData(W, H);
  const put = (x: number, y: number, col: string, a = 255) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    img.data.set([...rgb(col), a], (Math.floor(y) * W + Math.floor(x)) * 4);
  };
  // 草と 水（水の ふちは 白い紙。紙の すじ）
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = inPond(x + 0.5, y + 0.5);
      const fiber = (Math.sin(y * 2.7 + Math.sin(x * 0.13 + y) * 2) > 0.94 && (x * 7 + y * 3) % 11 > 3) || (x * 13 + y * 7) % 97 === 0;
      put(x, y, d < 0.93 ? (fiber ? c.fiber : d > 0.86 ? c.deep : c.water) : d < 1 ? c.rim : (x * 5 + y * 11) % 23 === 0 ? c.tuft : c.grass);
    }
  const blob = (cx: number, cy: number, rx: number, ry: number, col: string, a = 255) => {
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x / rx) ** 2 + (y / ry) ** 2 <= 1) put(cx + x, cy + y, col, a);
  };
  // 草むらと 花（8 色）
  for (let k = 0; k < 46; k++) {
    const [x, y] = [Math.floor(r() * W), Math.floor(r() * H)];
    if (inPond(x, y) >= 1.08) [[0, 0, c.dark], [-1, -1, c.tuft], [1, -1, c.tuft]].forEach(([dx, dy, col]) => put(x + +dx, y + +dy, `${col}`));
  }
  for (let k = 0; k < 22; k++) {
    const [x, y] = [Math.floor(r() * W), Math.floor(r() * H)];
    if (inPond(x, y) < 1.12) continue;
    const col = slot === 3 ? mix(DYES[k % 8], "#1f2547", 0.45) : DYES[k % 8];
    [[0, -1], [-1, 0], [1, 0], [0, 1]].forEach(([dx, dy]) => put(x + dx, y + dy, col));
    put(x, y, slot === 3 ? "#d9c66a" : "#fff3b0");
  }
  // 季節（冬 雪・春 花びら・夏 紙の ふね・秋 もみじ）
  if (season === 3) for (const [x, y, rx] of [[8, 8, 7], [150, 112, 9], [6, 110, 5], [152, 10, 6], [80, 116, 6]]) blob(x, y, rx, 3, slot === 3 ? "#aab8d8" : "#ffffff");
  for (let k = 0; season !== 3 && k < 14; k++) {
    const [x, y] = [24 + Math.floor(r() * 120), 16 + Math.floor(r() * 84)];
    if (!castable(x, y)) continue;
    const col = season === 0 ? "#f9bfd9" : season === 2 ? ["#e2453c", "#f39a2b", "#f7d03a"][k % 3] : "";
    if (col) [[0, 0], [1, 0], [0, 1]].forEach(([dx, dy]) => put(x + dx, y + dy, col));
  }
  // 夜：星と 月が 水に うつる（夕方は おひさま）
  for (let k = 0; slot === 3 && k < 30; k++) {
    const [x, y] = [Math.floor(r() * W), Math.floor(r() * H)];
    if (inPond(x, y) < 0.85) put(x, y, k % 4 ? "#c6d4f5" : "#fff3b0");
  }
  if (slot >= 2) blob(118, 30, slot === 3 ? 4 : 7, 2, slot === 3 ? "#fff3b0" : "#fbc478");
  // さんばしの くいの まわりの 水の わ
  for (const x of [11, 25, 39]) for (let k = -3; k <= 5; k++) put(x + k, 94, c.fiber);
  g.putImageData(img, 0, 0);
  if (dark) Object.assign(g, { fillStyle: "rgba(15, 26, 51, 0.22)" }).fillRect(0, 0, W, H);

  // ── 上の絵（はすの葉・あし・さんばし。さかなの 上に 重なる） ──
  const box = (x: number, y: number, w: number, h: number, col: string) => Object.assign(t, { fillStyle: col }).fillRect(x, y, w, h);
  const px = (x: number, y: number, col: string) => box(x, y, 1, 1, col);
  const night = slot === 3;
  const leaf = night ? "#3d7d5e" : "#5fbe85";
  const leafD = night ? "#25563f" : "#2f8f57";
  for (const [cx, cy, rr, flower] of [[124, 26, 6, 1], [140, 74, 7, 0], [70, 98, 5, 0], [104, 92, 6, 1], [36, 30, 5, 0]]) {
    for (let y = -rr; y <= rr; y++)
      for (let x = -rr - 2; x <= rr + 2; x++) {
        const e = (x / (rr + 2)) ** 2 + (y / rr) ** 2;
        const notch = x > 0 && Math.abs(y) <= x * 0.45;
        if (e <= 1 && !notch) px(cx + x, cy + y, e > 0.72 ? leafD : (x + y) % 5 === 0 ? (night ? "#4f9373" : "#b7e6c6") : leaf);
      }
    if (flower) {
      box(cx - 3, cy - 3, 5, 2, night ? "#c9bdf8" : "#f9bfd9");
      box(cx - 2, cy - 4, 3, 4, night ? "#e9e4f6" : "#ffffff");
      px(cx - 1, cy - 2, "#f7d03a");
    }
  }
  // あし（池の 右上と 右下）
  for (const [x0, y0, n] of [[146, 30, 4], [148, 92, 5], [22, 46, 3]]) {
    for (let k = 0; k < n; k++) {
      const x = x0 + k * 2 - (k % 2);
      const hh = 12 + ((k * 5) % 7);
      box(x, y0 - hh, 1, hh, k % 2 ? leafD : leaf);
      if (k % 2 === 0) box(x - 1, y0 - hh - 3, 3, 4, night ? "#5f3c14" : "#8a5a22");
    }
  }
  // 夏：紙の ふね
  if (season === 1) ["...k....", "..kwk...", ".kwlwk..", "kkkkkkkk", "kwwwwwwk", ".kkkkkk."].forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && px(104 + i, 38 + j, ch === "k" ? K : ch === "l" ? "#c9d3e6" : "#ffffff")));
  // さんばし（板・板の すき間・前の面・くい）と、夜は ちょうちん
  const [wood, seam, face, post] = night ? ["#9c7748", "#6b4b26", "#5f3c14", "#3e2810"] : ["#d9a86a", "#b07a3c", "#8a5a22", "#5f3c14"];
  const parts: [number, number, number, number, string][] = [[0, 75, 50, 1, K], [0, 76, 49, 8, wood], [49, 76, 1, 11, K], [0, 84, 49, 3, face], [0, 87, 50, 1, K]];
  for (let x = 6; x < 48; x += 7) parts.push([x, 76, 1, 8, seam]);
  for (const x of [10, 24, 38]) parts.push([x - 1, 88, 5, 6, K], [x, 88, 3, 6, post]);
  if (night) parts.push([4, 60, 1, 16, K], [2, 62, 6, 7, K], [3, 63, 4, 5, "#f7d03a"], [4, 64, 2, 3, "#fff3b0"], ...[0, 1, 2].map((k): [number, number, number, number, string] => [0, 56 + k * 2, 14 - k * 2, 18 - k * 4, "rgba(255, 220, 140, 0.16)"]));
  for (const [x, y, w, h, col] of parts) box(x, y, w, h, col);
  if (dark) Object.assign(t, { globalCompositeOperation: "source-atop", fillStyle: "rgba(15, 26, 51, 0.18)" }).fillRect(0, 0, W, H);
  return art;
}
