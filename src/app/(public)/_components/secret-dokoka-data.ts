/*
 * どこかな？（secret-dokoka.tsx）の 絵を つくる ところ。v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * - 8 つの ばしょ（夢中万博の かいじょう・こうえん・うみ・まち・ゆきの ひ・もり・よるの おまつり・しろの へや）と、
 *   日づけから 作る「きょうの どこかな？」（だれでも おなじ 絵）
 * - 絵は W × H マス（1 マス 1 色）。うしろの 絵（地面・みち・水・空）を 描いて、その 上に 小さい 絵を ちらす：
 *   しろと しりとりの 絵（secret-shiritori-data.ts の WORDS。16 × 16）・ひみつのホームの 小物（sprites.tsx の SPRITES。art で もらう）・
 *   紙の 子（しろと 同じ 形で、バンダナが 8 色。名前は つけない）・大きい もの（テント・やたい・木…。ここで 描いて 紺の ふちを つける）
 * - 下に ある もの（足もとが 下の もの）ほど 手前に 描く。手前の ものに 少し かくれる ことが ある
 * - さがしものは 8 こ（しろは いつも。バンダナの 子・どうぶつ・たべもの…）。にている もの（ちがう 色の バンダナ・ほかの どうぶつ）を まぜる
 * - 決まり（.work/agent-dokoka/check.mjs で たくさんの 種で 確かめる）：さがしものは 絵に 1 こだけ・6 わり 以上 見える
 *   （紙の 子は 顔と バンダナが 7 わり半 以上）・同じ 名前で よべる ものは ほかに ない・絵の はしから 6 マス 内がわ・さがしもの どうしは はなれている
 * - このファイルは React を つかわない（node で 読んで 確かめられるように）
 */
import { WORDS } from "./secret-shiritori-data";

export const W = 400;
export const H = 300;
/** ひみつのホームの 小物の 絵（sprites.tsx の SPRITES を そのまま わたす） */
export type Art = Readonly<Record<string, readonly string[]>>;
export type Rand = () => number;

/* ───── 色（1 字 1 色。はじめの 18 字は sprites.tsx の PAL と 同じ） ───── */

const NAVY = "#1f2547";
/** バンダナの 8 色（ドレミファソラシド の じゅん）と その 字・かげの 字 */
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const BAND = "roygsbph";
const SHADE = "12345678";
const mix = (a: string, b: string, t: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;
export const HEX: Readonly<Record<string, string>> = {
  k: NAVY, w: "#ffffff", l: "#c9d3e6", m: "#8a93ab", d: "#3b3f4f", g: "#5fbe85", G: "#2f8f57", o: "#f39a2b", O: "#c76a12", r: "#e2453c",
  y: "#f7d03a", b: "#3b5cc4", B: "#25398a", t: "#c99a52", T: "#8a5a22", p: "#8e7cf0", s: "#7fd0f5", h: "#ee82b4",
  c: "#f7a9c9",
  ...Object.fromEntries([...SHADE].map((ch, i) => [ch, mix(DYES[i], NAVY, 0.3)])),
  // うしろの 絵（空・草・すな・ひろば・みち・水・道路・よる・ゆき・ゆか・かべ・こけ・こい 木）
  u: "#d9f1fb", a: "#acdcb2", A: "#97d0a0", e: "#f4e5c0", E: "#e8d4a2", n: "#f2ece1", N: "#e2d8c5", v: "#eadbb6", V: "#d8c597",
  q: "#93d4f1", Q: "#72c2e7", j: "#a5abbd", J: "#8f96a9", x: "#2f3a74", X: "#585182", Y: "#6b6396", L: "#fff1b5",
  z: "#d3dfee", Z: "#eef4fa", f: "#ebcc9b", F: "#d9b27d", i: "#fbf2e6", I: "#f0dcc6", P: "#a6d498", R: "#8fc684", K: "#3f8a5c",
};
const KEYS = Object.keys(HEX);
const IDX: Readonly<Record<string, number>> = Object.fromEntries(KEYS.map((k, i) => [k, i + 1]));
/** 色の 番号（0 は すきとおる）→ #rrggbb */
export const COLORS: readonly string[] = ["", ...KEYS.map((k) => HEX[k])];
/** 色の 番号の ならび → canvas の ImageData に わたす RGBA */
export function toRGBA(px: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const lut = COLORS.map((c) => (c ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : [0, 0, 0]));
  const out = new Uint8ClampedArray(px.length * 4);
  for (let i = 0; i < px.length; i++) {
    const v = lut[px[i]];
    out[i * 4] = v[0];
    out[i * 4 + 1] = v[1];
    out[i * 4 + 2] = v[2];
    out[i * 4 + 3] = px[i] ? 255 : 0;
  }
  return out;
}

/* ───── たね（同じ たねなら、だれでも 同じ 絵） ───── */

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function rng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickOf = <T>(a: readonly T[], r: Rand): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
const between = (r: Rand, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

/* ───── 絵（1 マス 1 色の 番号。x0〜y1 は すきとおらない ところの わく・n は その マスの 数） ───── */

export type Pic = { readonly w: number; readonly h: number; readonly px: Uint8Array; x0: number; y0: number; x1: number; y1: number; n: number };
const blank = (w: number, h: number): Pic => ({ w, h, px: new Uint8Array(w * h), x0: 0, y0: 0, x1: w - 1, y1: h - 1, n: 0 });
function seal(p: Pic): Pic {
  [p.x0, p.y0, p.x1, p.y1, p.n] = [p.w, p.h, -1, -1, 0];
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++)
      if (p.px[y * p.w + x]) {
        p.n++;
        [p.x0, p.y0, p.x1, p.y1] = [Math.min(p.x0, x), Math.min(p.y0, y), Math.max(p.x1, x), Math.max(p.y1, y)];
      }
  return p;
}
/** 1 字 1 マスの 絵から（map で 字を かえられる） */
function picOf(rows: readonly string[], map?: Readonly<Record<string, string>>): Pic {
  const p = blank(Math.max(1, ...rows.map((r) => r.length)), Math.max(1, rows.length));
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && (p.px[y * p.w + x] = IDX[map?.[ch] ?? ch] ?? 0)));
  return seal(p);
}
const dot = (p: Pic, x: number, y: number, c: string) => void (x >= 0 && y >= 0 && x < p.w && y < p.h && (p.px[y * p.w + x] = IDX[c] ?? 0));
const at = (p: Pic, x: number, y: number) => (x >= 0 && y >= 0 && x < p.w && y < p.h ? p.px[y * p.w + x] : 0);
function rect(p: Pic, x: number, y: number, w: number, h: number, c: string) {
  for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) dot(p, i, j, c);
}
function ell(p: Pic, cx: number, cy: number, rx: number, ry: number, c: string) {
  for (let j = Math.floor(cy - ry); j <= Math.ceil(cy + ry); j++)
    for (let i = Math.floor(cx - rx); i <= Math.ceil(cx + rx); i++) if (((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2 <= 1) dot(p, i, j, c);
}
/** 台形（上の はば top・下の はば bot。まん中が cx） */
function trap(p: Pic, cx: number, y: number, h: number, top: number, bot: number, c: string) {
  for (let j = 0; j < h; j++) {
    const half = (top + ((bot - top) * j) / Math.max(1, h - 1)) / 2;
    rect(p, Math.round(cx - half), y + j, Math.round(half * 2), 1, c);
  }
}
function line(p: Pic, x0: number, y0: number, x1: number, y1: number, c: string) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let k = 0; k <= n; k++) dot(p, Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), c);
}
/** 太い みち（点を まるで つなぐ） */
function road(p: Pic, pts: readonly (readonly [number, number])[], r: number, c: string, z?: Uint8Array, zc = 0) {
  for (let k = 1; k < pts.length; k++) {
    const [[ax, ay], [bx, by]] = [pts[k - 1], pts[k]];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
    for (let s = 0; s <= n; s++) {
      const [x, y] = [ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n];
      ell(p, x, y, r, r, c);
      if (z) zell(z, x, y, r, r, zc);
    }
  }
}
/** その 色の ところに だけ、ぽつぽつ べつの 色 */
function speck(p: Pic, r: Rand, from: string, to: string, n: number, x = 0, y = 0, w = p.w, h = p.h) {
  for (let k = 0; k < n; k++) {
    const [i, j] = [x + Math.floor(r() * w), y + Math.floor(r() * h)];
    if (at(p, i, j) === IDX[from]) dot(p, i, j, to);
  }
}
/** ふち（すきとおる マスの となりが 絵なら、その マスを c に） */
function rim(p: Pic, c = "k") {
  const src = p.px.slice();
  const has = (x: number, y: number) => x >= 0 && y >= 0 && x < p.w && y < p.h && src[y * p.w + x] > 0;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (!src[y * p.w + x] && (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1))) dot(p, x, y, c);
  return seal(p);
}
function flip(p: Pic): Pic {
  const q = blank(p.w, p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) q.px[y * p.w + x] = p.px[y * p.w + p.w - 1 - x];
  return seal(q);
}

/* ───── ばしょの 決まり（地面・水・空・道路。うしろの 絵と いっしょに 描く） ───── */

/** 0 なにも おけない・1 地面・2 水・3 空（へやの かべ）・4 道路 */
const ZG = 1;
const ZW = 2;
const ZS = 3;
const ZR = 4;
function zrect(z: Uint8Array, x: number, y: number, w: number, h: number, v: number) {
  for (let j = Math.max(0, Math.round(y)); j < Math.min(H, Math.round(y + h)); j++) for (let i = Math.max(0, Math.round(x)); i < Math.min(W, Math.round(x + w)); i++) z[j * W + i] = v;
}
function zell(z: Uint8Array, cx: number, cy: number, rx: number, ry: number, v: number) {
  for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(H - 1, Math.ceil(cy + ry)); j++)
    for (let i = Math.max(0, Math.floor(cx - rx)); i <= Math.min(W - 1, Math.ceil(cx + rx)); i++) if (((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2 <= 1) z[j * W + i] = v;
}

/* ───── 大きい もの（ここで 描いて、紺の ふちを つける） ───── */

const BANDS = [...BAND];
function tent(col: string): Pic {
  const p = blank(56, 46);
  trap(p, 28, 2, 12, 30, 52, "w");
  for (let x = 8; x < 50; x += 7) line(p, 28 + (x - 28) * 0.55, 3, x, 13, "l");
  rect(p, 2, 14, 52, 5, col);
  for (let x = 2; x < 54; x += 6) rect(p, x + 3, 18, 3, 1, "");
  rect(p, 6, 19, 44, 13, "l");
  rect(p, 4, 19, 2, 25, "m");
  rect(p, 50, 19, 2, 25, "m");
  rect(p, 8, 30, 40, 13, "w");
  rect(p, 8, 30, 40, 2, col);
  rect(p, 8, 37, 40, 1, "l");
  return rim(p);
}
function stall(c1: string, lit: boolean): Pic {
  const p = blank(50, 44);
  for (let x = 2; x < 48; x++) rect(p, x, 2, 1, Math.floor((x - 2) / 6) % 2 ? 9 : 10, Math.floor((x - 2) / 6) % 2 ? "w" : c1);
  rect(p, 4, 12, 2, 30, "T");
  rect(p, 44, 12, 2, 30, "T");
  rect(p, 7, 12, 36, 15, lit ? "L" : "I");
  rect(p, 15, 13, 20, 6, "w");
  rect(p, 20, 15, 10, 2, c1);
  rect(p, 3, 27, 44, 14, "t");
  rect(p, 3, 27, 44, 2, "T");
  rect(p, 3, 34, 44, 1, "T");
  return rim(p);
}
function tree(r: Rand, autumn = false): Pic {
  const p = blank(30, 38);
  rect(p, 13, 22, 4, 14, "T");
  rect(p, 14, 22, 1, 13, "t");
  const [c1, c2] = autumn ? ["o", "O"] : ["g", "G"];
  ell(p, 15, 13, 13, 11, c2);
  ell(p, 13.5, 11.5, 11, 9, c1);
  for (let k = 0; k < 9; k++) dot(p, between(r, 6, 22), between(r, 5, 18), c2);
  dot(p, 10, 7, "w");
  dot(p, 11, 7, "w");
  return rim(p);
}
function pine(snow: boolean): Pic {
  const p = blank(26, 38);
  for (let t = 0; t < 3; t++) {
    trap(p, 13, 2 + t * 8, 13, 3 + t * 3, 13 + t * 4, "G");
    trap(p, 11, 3 + t * 8, 11, 1 + t * 2, 7 + t * 3, "g");
    if (snow) trap(p, 13, 2 + t * 8, 3, 3 + t * 3, 7 + t * 4, "w");
  }
  rect(p, 11, 33, 4, 4, "T");
  return rim(p);
}
const bush = (): Pic => {
  const p = blank(24, 15);
  ell(p, 12, 8, 10, 5.5, "G");
  ell(p, 10, 7, 8, 4.5, "g");
  return rim(p);
};
const rock = (): Pic => {
  const p = blank(20, 13);
  ell(p, 10, 7, 8, 4.5, "m");
  ell(p, 8, 6, 4, 2, "l");
  return rim(p);
};
function bench(): Pic {
  const p = blank(34, 17);
  rect(p, 2, 2, 30, 3, "t");
  rect(p, 2, 6, 30, 2, "t");
  rect(p, 2, 10, 30, 3, "t");
  for (const x of [4, 28]) rect(p, x, 2, 2, 14, "T");
  return rim(p);
}
function parasol(c: string): Pic {
  const p = blank(32, 34);
  for (let j = 0; j < 11; j++) {
    const half = 5 + Math.round(Math.sqrt(j / 10) * 10);
    for (let x = 16 - half; x < 16 + half; x++) dot(p, x, 2 + j, Math.floor((x - 16 + 30) / 5) % 2 ? c : "w");
  }
  rect(p, 15, 13, 2, 19, "m");
  return rim(p);
}
function house(roof: string, snow: boolean, body = "w"): Pic {
  const p = blank(34, 32);
  rect(p, 5, 14, 24, 16, body);
  trap(p, 17, 2, 13, 4, 32, roof);
  if (snow) trap(p, 17, 2, 4, 4, 14, "w");
  rect(p, 14, 21, 6, 9, "T");
  rect(p, 8, 17, 4, 4, "s");
  rect(p, 23, 17, 4, 4, "s");
  return rim(p);
}
function castle(): Pic {
  const p = blank(28, 26);
  rect(p, 3, 13, 22, 11, "e");
  rect(p, 8, 6, 12, 8, "e");
  for (const x of [3, 7, 11, 15, 19, 23]) rect(p, x, 11, 2, 2, "e");
  for (const x of [8, 12, 16]) rect(p, x, 4, 2, 2, "e");
  rect(p, 12, 17, 4, 7, "E");
  rect(p, 14, 0, 1, 5, "m");
  rect(p, 15, 0, 4, 2, "r");
  return rim(p);
}
function mound(): Pic {
  const p = blank(28, 13);
  ell(p, 14, 8, 12, 5, "z");
  ell(p, 13, 7, 10, 4, "Z");
  return rim(p, "z");
}
function log(): Pic {
  const p = blank(28, 12);
  rect(p, 3, 3, 20, 7, "t");
  rect(p, 3, 5, 20, 1, "T");
  ell(p, 23, 6, 3, 3.5, "e");
  dot(p, 23, 6, "T");
  return rim(p);
}
function swing(): Pic {
  const p = blank(44, 36);
  rect(p, 4, 2, 36, 3, "r");
  line(p, 5, 4, 1, 34, "m");
  line(p, 6, 4, 2, 34, "m");
  line(p, 38, 4, 42, 34, "m");
  line(p, 37, 4, 41, 34, "m");
  for (const x of [12, 27]) {
    rect(p, x, 5, 1, 20, "l");
    rect(p, x + 5, 5, 1, 20, "l");
    rect(p, x - 1, 25, 8, 2, "T");
  }
  return rim(p);
}
function bed(): Pic {
  const p = blank(92, 52);
  rect(p, 2, 2, 8, 46, "T");
  rect(p, 3, 4, 6, 3, "t");
  rect(p, 10, 22, 78, 18, "t");
  rect(p, 10, 16, 78, 8, "w");
  rect(p, 13, 10, 18, 9, "w");
  rect(p, 13, 17, 18, 2, "l");
  rect(p, 34, 14, 54, 18, "s");
  for (let x = 38; x < 86; x += 8) for (let y = 17; y < 30; y += 6) rect(p, x + ((y / 6) % 2) * 4, y, 2, 2, "w");
  rect(p, 34, 31, 54, 2, "Q");
  rect(p, 84, 30, 5, 18, "T");
  rect(p, 12, 40, 4, 8, "T");
  return rim(p);
}
function desk(): Pic {
  const p = blank(56, 40);
  rect(p, 2, 12, 52, 4, "t");
  rect(p, 4, 16, 3, 22, "T");
  rect(p, 49, 16, 3, 22, "T");
  rect(p, 30, 16, 19, 12, "t");
  rect(p, 33, 21, 13, 1, "T");
  rect(p, 38, 18, 3, 1, "y");
  rect(p, 8, 3, 3, 9, "m");
  ell(p, 9, 3, 5, 2.5, "y");
  return rim(p);
}
function shelf(): Pic {
  const p = blank(40, 60);
  rect(p, 2, 2, 36, 56, "T");
  for (const y of [5, 23, 41]) {
    rect(p, 5, y, 30, 15, "I");
    rect(p, 5, y + 15, 30, 2, "t");
  }
  ell(p, 12, 15, 4, 4, "g");
  rect(p, 10, 16, 5, 4, "O");
  rect(p, 22, 11, 9, 9, "y");
  rect(p, 22, 14, 9, 1, "O");
  rect(p, 8, 31, 9, 7, "h");
  rect(p, 20, 33, 12, 5, "b");
  rect(p, 23, 29, 6, 4, "s");
  ell(p, 14, 52, 5, 4, "p");
  rect(p, 24, 47, 7, 9, "w");
  return rim(p);
}
function toybox(): Pic {
  const p = blank(38, 30);
  rect(p, 2, 10, 34, 18, "r");
  rect(p, 2, 16, 34, 3, "y");
  trap(p, 19, 2, 8, 30, 34, "O");
  rect(p, 4, 2, 30, 2, "r");
  return rim(p);
}
/** きんぎょすくい・ヨーヨーつりの 水そう（うしろの 絵に 描く。中は 水） */
function tub(bg: Pic, z: Uint8Array, r: Rand, cx: number, cy: number, c: string) {
  ell(bg, cx, cy, 45, 15, "k");
  ell(bg, cx, cy, 44, 14, c);
  ell(bg, cx, cy - 1, 40, 11, "k");
  ell(bg, cx, cy - 1, 39, 10, "q");
  for (let k = 0; k < 7; k++) rect(bg, cx + between(r, -30, 26), cy + between(r, -6, 5), between(r, 3, 6), 1, k % 2 ? "Q" : "w");
  zrect(z, cx - 46, cy - 16, 92, 32, 0);
  zell(z, cx, cy - 1, 35, 8.5, ZW);
}

/* ───── もの の なかま・名前・ひとこと ───── */

/** 同じ 名前で よべる もの（どれかが さがしものなら、のこりは 絵に 入れない） */
const SAME: readonly string[] = [
  "さかな @fish", "ゆきだるま @yuki", "ぎたー @guitar", "まいく @mic", "いえ @house", "るーぺ @loupe", "さいころ @dice", "こま @koma",
  "ぼうし むぎわらぼうし @hat", "くつ @sneaker", "ほん えほん @book", "とけい @watch @hourglass", "てがみ @postcard @nenga @nazo",
  "@bell @bells", "@daruma @otoshi", "ぼーる @ball", "@plane ひこうき",
];
const GROUP = new Map<string, string>(SAME.flatMap((s) => s.split(" ").map((k) => [k, s] as const)));
const groupOf = (k: string) => GROUP.get(k) ?? k;
/** にている なかま（さがしものと 同じ なかまの ものを、まぜて ふやす） */
const FAMS: Readonly<Record<string, string>> = {
  pet: "いぬ ねこ うさぎ ねずみ ひよこ にわとり ぶた",
  wild: "きつね たぬき りす くま しか ふくろう こあら ぱんだ さる しろくま ぺんぎん",
  water: "さかな @fish きんぎょ かめ かえる あひる えび かに ひとで やどかり たこ くらげ いるか くじら",
  bug: "ちょうちょ とんぼ",
  fruit: "りんご みかん もも とまと いちご さくらんぼ ぶどう めろん すいか ばなな",
  sweet: "けーき ぷりん どーなつ あいす くっきー おもち わたあめ あめ @crepe",
  meal: "おにぎり ぱん すし はんばーがー ぴざ らーめん やきいも とうもろこし",
  toy: "ぼーる つみき こま @koma さいころ @dice ぬいぐるみ ろぼっと よーよー @kendama おりがみ @ohajiki @hane @karuta @daruma @otoshi @fuku",
  study: "えんぴつ けしごむ のーと えほん @book はさみ @tangram @paint",
  wear: "ぼうし むぎわらぼうし @hat くつ まふらー めがね かばん りゅっく",
  music: "らっぱ ぎたー @guitar ぴあの まいく @mic @note @bell @bells",
  plant: "はな ちゅーりっぷ ひまわり あさがお よつば はっぱ もみじ どんぐり きのこ @sprout",
  fly: "ふうせん ききゅう ひこうき へりこぷたー @plane @tako",
  car: "くるま ばす たくしー とらっく ぱとかー しょうぼうしゃ じてんしゃ",
  boat: "ふね よっと うきわ",
  thing: "かさ とけい @watch てがみ @postcard @nenga でんわ らじお てれび @camera @trophy @crown なべ やかん こっぷ ろうそく @controller",
  snow: "ゆきだるま @yuki @kirie @tree @usu",
};
const FAM = new Map<string, string>(Object.entries(FAMS).flatMap(([f, s]) => s.split(" ").map((k) => [k, f] as const)));
/** 名前（ひらがな の ままで ない もの） */
const NAMES: Readonly<Record<string, string>> = {
  "@camera": "カメラ", "@trophy": "トロフィー", "@crown": "かんむり", "@crepe": "クレープ", "@plane": "かみひこうき", "@kirie": "ゆきの けっしょう",
  "@tree": "クリスマスツリー", "@bell": "すず", "@usu": "うすと きね", "@loupe": "むしめがね", "@daruma": "だるま", "@kendama": "けんだま", "@hane": "はごいた",
  まいく: "マイク", ぎたー: "ギター", あいす: "アイス", けーき: "ケーキ", ぼーる: "ボール", ちゅーりっぷ: "チューリップ", よっと: "ヨット", ぱとかー: "パトカー",
  ばす: "バス", たくしー: "タクシー", とらっく: "トラック", ぺんぎん: "ペンギン", まふらー: "マフラー", りゅっく: "リュック", よーよー: "ヨーヨー", ろぼっと: "ロボット",
};
/** 見つけた ときの ひとこと（ない ものは WORDS の しろの ひとこと） */
const NOTES: Readonly<Record<string, string>> = {
  "@camera": "はい、チーズ！", "@trophy": "ぴかぴかの トロフィー。", "@crown": "おうさまの きぶん！", "@crepe": "あまい におい〜。", "@plane": "すーっと とんできたよ。",
  "@kirie": "ひとつ ひとつ、かたちが ちがうよ。", "@tree": "てっぺんの ほしが きらきら。", "@bell": "ちりん ちりん♪", "@usu": "ぺったん、ぺったん！", "@loupe": "ちいさい ものも、よく みえる！",
  "@daruma": "ころんでも、おきあがるよ。", "@kendama": "もしかめ、できるかな？", "@hane": "かーん、かーん！", ふうせん: "ふわふわ、とんでいきそう。", ひとで: "ほしの かたちの いきもの。",
  ぺんぎん: "よち よち。", みかん: "こたつで たべたいね。", きりん: "くびが ながーい。", ぷりん: "ぷるん ぷるん。", ぱん: "やきたて、ふかふか。", えほん: "よんで よんで！",
  かばん: "なにが はいってるの？", ふね: "ぼー！ しゅっこう！", てれび: "なに みる？",
};
/** バンダナの 色の 名前 */
export const COLOR_NAMES = ["あかい", "オレンジの", "きいろい", "みどりの", "みずいろの", "あおい", "むらさきの", "ピンクの"] as const;
const WORD = new Map(WORDS.map((w) => [w.k, w]));
const isKid = (k: string) => /^kid\d$/.test(k);
export const nameOf = (k: string) => (k === "しろ" ? "しろ" : isKid(k) ? `${COLOR_NAMES[Number(k[3])]} バンダナの子` : (NAMES[k] ?? k));
export const noteOf = (k: string) => (k === "しろ" ? "「えへへ、みつかっちゃった。」" : isKid(k) ? "「みつかっちゃった！」" : (NOTES[k] ?? WORD.get(k)?.s ?? "みーつけた！"));

/** 紙の 子（しろの 形。band が −1 なら しろ。walk は あしを ひらく） */
function kidRows(art: Art, band: number, walk = false): readonly string[] {
  const base = art.shiro ?? [];
  return base.map((row, y) => {
    if (walk && y >= 15) return ["......k....k......", ".....k......k.....", "....kk......kk...."][y - 15];
    if (band < 0 || y < 4 || y > 6) return row;
    return [...row].map((ch, x) => (ch === "w" && (y === 4 || (y === 5 && x < 3) || (y === 6 && x === 1)) ? BAND[band] : ch === "l" && y === 5 ? SHADE[band] : ch)).join("");
  });
}
/** さがしもの・ちらす ものの 絵（1 字 1 マス） */
export function rowsOf(k: string, art: Art): readonly string[] {
  if (k === "しろ") return art.shiro ?? [];
  if (isKid(k)) return kidRows(art, Number(k[3]));
  if (k.startsWith("@")) return art[k.slice(1)] ?? [];
  return WORD.get(k)?.p.split("/") ?? [];
}

/* ───── 8 つの ばしょ ───── */

type Prop = { pic: Pic; x: number; y: number };
type Theme = {
  id: string;
  name: string;
  /** うしろの 絵と、おける ところ */
  paint(bg: Pic, z: Uint8Array, r: Rand): void;
  /** 大きい もの（足もとが 地面に くるように、ばしょを えらぶ） */
  props(r: Rand, z: Uint8Array): Prop[];
  /** ちらす もの（字:すみか。g 地面・w 水の 中・f 水の 上・s 空・r 道路。すみかは いくつか ならべて よい） */
  pool: string;
  /** 紙の 子の 数・ちらす ものの 数 */
  kids: number;
  many: number;
  /** さがしものに なれる もの（きょうの どこかな？は ここから 6 こ） */
  can: string;
  /** 8 つの ばしょの さがしもの（しろと バンダナの 子の ほかに 6 こ）と、バンダナの 子の 色・たね */
  fixed: string;
  kid: number;
  seed: number;
};

function clouds(bg: Pic, r: Rand, y0: number, y1: number, n: number) {
  for (let k = 0; k < n; k++) {
    const [cx, cy, s] = [between(r, 10, W - 10), between(r, y0, y1), 0.7 + r() * 0.6];
    ell(bg, cx, cy, 11 * s, 4 * s, "w");
    ell(bg, cx - 5 * s, cy - 2 * s, 6 * s, 4 * s, "w");
    ell(bg, cx + 4 * s, cy - 3 * s, 5 * s, 4 * s, "w");
  }
}
/** つり下げた ひもの 高さ（たるむ） */
const sag = (x: number, x0: number, x1: number, y: number, d: number) => y + d * (1 - ((2 * (x - x0)) / (x1 - x0) - 1) ** 2);
/** 大きい ものを ならべる（足もとが ok な ところで、ほかと gap より はなす） */
function spots(r: Rand, z: Uint8Array, pics: readonly Pic[], ok: (zv: number) => boolean, gap: number, area = [4, 4, W - 4, H - 4]): Prop[] {
  const out: Prop[] = [];
  for (const pic of pics)
    for (let t = 0; t < 120; t++) {
      const [x, y] = [between(r, area[0], area[2] - pic.w), between(r, area[1], area[3] - pic.h)];
      const foot = [x + pic.x0 + 2, x + ((pic.x0 + pic.x1) >> 1), x + pic.x1 - 2].map((fx) => z[Math.min(H - 1, y + pic.y1) * W + fx]);
      if (!foot.every(ok)) continue;
      if (out.some((o) => Math.abs(o.x + o.pic.w / 2 - (x + pic.w / 2)) < (o.pic.w + pic.w) / 2 + gap - 8 && Math.abs(o.y + o.pic.h - (y + pic.h)) < gap)) continue;
      out.push({ pic, x, y });
      break;
    }
  return out;
}

const THEMES: readonly Theme[] = [
  {
    id: "kaijo",
    name: "夢中万博の かいじょう",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, H, "n");
      zrect(z, 0, 46, W, H, ZG);
      rect(bg, 0, 0, W, 38, "u");
      zrect(z, 0, 0, W, 34, ZS);
      clouds(bg, r, 6, 20, 4);
      for (let x = -8; x < W + 8; x += 13) ell(bg, x + r() * 5, 42, 9, 7, "G");
      for (let x = -4; x < W + 8; x += 17) ell(bg, x + r() * 5, 40, 6, 4, "g");
      rect(bg, 0, 43, W, 4, "G");
      for (let y = 66; y < H; y += 22) rect(bg, 0, y, W, 1, "N");
      for (let y = 47, k = 0; y < H; y += 22, k++) for (let x = (k % 2) * 16; x < W; x += 32) rect(bg, x, y, 1, 22, "N");
      speck(bg, r, "n", "N", 900, 0, 48, W, H - 48);
      // 8 色の 旗（ひもに つるす）
      for (let x = 0; x < W; x++) dot(bg, x, Math.round(sag(x, -20, W + 20, 22, 9)), "m");
      for (let x = 6, k = 0; x < W; x += 13, k++) {
        const y = Math.round(sag(x + 3, -20, W + 20, 22, 9)) + 1;
        trap(bg, x + 3, y, 6, 7, 1, BANDS[k % 8]);
      }
    },
    props(r, z) {
      const cols = [...BANDS];
      const pics = [0, 1, 2, 3, 4, 5].map((k) => tent(cols[(k * 3 + 1) % 8]));
      return [...spots(r, z, pics, (v) => v === ZG, 28, [4, 40, W - 4, H - 6]), ...spots(r, z, [stall("r", false), stall("b", false)], (v) => v === ZG, 22, [4, 60, W - 4, H - 6])];
    },
    pool:
      "わたあめ:g やきいも:g おにぎり:g ぱん:g けーき:g ぷりん:g どーなつ:g あいす:g くっきー:g はんばーがー:g ぴざ:g おもち:g @crepe:g りんご:g ふうせん:s " +
      "ぬいぐるみ:g ぼーる:g よーよー:g まいく:g ぎたー:g らっぱ:g @note:g @camera:g @trophy:g @crown:g @bell:g かさ:g ぼうし:g めがね:g かばん:g りゅっく:g " +
      "とけい:g てがみ:g いぬ:g ねこ:g ひよこ:g @sumo:g ききゅう:s @plane:s",
    kids: 40,
    many: 112,
    can: "ふうせん わたあめ @camera @trophy ねこ いぬ まいく ぎたー @crepe らっぱ ぬいぐるみ @crown あいす けーき",
    fixed: "ふうせん わたあめ @camera @trophy ねこ まいく",
    kid: 0,
    seed: 101,
  },
  {
    id: "koen",
    name: "こうえん",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, H, "a");
      zrect(z, 0, 44, W, H, ZG);
      rect(bg, 0, 0, W, 34, "u");
      zrect(z, 0, 0, W, 30, ZS);
      clouds(bg, r, 6, 20, 4);
      for (let x = -8; x < W + 8; x += 12) ell(bg, x + r() * 5, 38, 9, 7, "G");
      for (let x = -4; x < W + 8; x += 16) ell(bg, x + r() * 5, 36, 6, 4, "g");
      rect(bg, 0, 40, W, 3, "G");
      speck(bg, r, "a", "A", 2600, 0, 44, W, H - 44);
      road(bg, [[-12, 214], [80, 200], [170, 168], [260, 150], [410, 126]], 10, "V", z, ZG);
      road(bg, [[-12, 214], [80, 200], [170, 168], [260, 150], [410, 126]], 8, "v");
      ell(bg, 300, 236, 66, 31, "Q");
      ell(bg, 300, 236, 63, 28, "q");
      zell(z, 300, 236, 58, 24, ZW);
      for (let k = 0; k < 14; k++) rect(bg, between(r, 252, 340), between(r, 218, 254), between(r, 3, 6), 1, k % 3 ? "Q" : "w");
      rect(bg, 22, 236, 88, 52, "T");
      rect(bg, 25, 239, 82, 46, "e");
      speck(bg, r, "e", "E", 260, 25, 239, 82, 46);
      for (let k = 0; k < 10; k++) {
        const [cx, cy] = [between(r, 10, 390), between(r, 60, 290)];
        if (z[cy * W + cx] !== ZG || at(bg, cx, cy) === IDX.v) continue;
        for (let j = 0; j < 5; j++) dot(bg, cx + between(r, -5, 5), cy + between(r, -3, 3), pickOf(["r", "y", "h", "w"], r));
      }
    },
    props(r, z) {
      const trees = [0, 1, 2, 3, 4, 5].map(() => tree(r));
      return [...spots(r, z, trees, (v) => v === ZG, 30, [4, 30, W - 4, H - 4]), ...spots(r, z, [bench(), bench(), swing()], (v) => v === ZG, 26, [4, 60, W - 4, H - 4])];
    },
    pool:
      "いぬ:g ねこ:g うさぎ:g りす:g かえる:g ちょうちょ:g とんぼ:gs あひる:f かめ:g さかな:w きんぎょ:w はな:g ちゅーりっぷ:g ひまわり:g あさがお:g " +
      "よつば:g どんぐり:g はっぱ:g ぼーる:g じてんしゃ:g おにぎり:g すいか:g あいす:g ぼうし:g かさ:g りゅっく:g @plane:g @golf:g @sprout:g すべりだい:g " +
      "ひよこ:g ふうせん:s ききゅう:s へりこぷたー:s @tako:s",
    kids: 28,
    many: 112,
    can: "よつば かめ じてんしゃ ぼーる ちょうちょ @plane あひる りす いぬ とんぼ かえる おにぎり ひまわり ちゅーりっぷ",
    fixed: "よつば かめ じてんしゃ ぼーる ちょうちょ @plane",
    kid: 3,
    seed: 202,
  },
  {
    id: "umi",
    name: "うみ",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, 56, "u");
      zrect(z, 0, 0, W, 50, ZS);
      clouds(bg, r, 8, 30, 4);
      ell(bg, 358, 18, 9, 9, "y");
      rect(bg, 0, 54, W, H, "q");
      rect(bg, 0, 54, W, 2, "Q");
      for (let k = 0; k < 70; k++) rect(bg, between(r, 0, W), between(r, 60, 146), between(r, 3, 8), 1, k % 4 ? "Q" : "w");
      for (let x = 0; x < W; x++) {
        const yb = Math.round(152 + 4 * Math.sin(x / 15) + 2 * Math.sin(x / 6.3));
        rect(bg, x, yb - 2, 1, 2, "w");
        rect(bg, x, yb, 1, 6, "E");
        rect(bg, x, yb + 6, 1, H, "e");
        zrect(z, x, 62, 1, yb - 66, ZW);
        zrect(z, x, yb + 1, 1, H, ZG);
      }
      speck(bg, r, "e", "E", 1400, 0, 150, W, 150);
      for (let k = 0; k < 18; k++) dot(bg, between(r, 0, W), between(r, 166, 296), pickOf(["w", "c", "l"], r));
      for (let k = 0; k < 4; k++) {
        const [x, y, c] = [between(r, 10, 350), between(r, 176, 270), BANDS[between(r, 0, 7)]];
        rect(bg, x, y, 30, 15, "w");
        for (let s = 0; s < 30; s += 6) rect(bg, x + s, y, 3, 15, c);
      }
    },
    props(r, z) {
      const pics = [parasol("r"), parasol("b"), parasol("o"), parasol("h"), castle(), rock(), rock()];
      return spots(r, z, pics, (v) => v === ZG, 22, [4, 160, W - 4, H - 4]);
    },
    pool:
      "かに:g ひとで:g やどかり:g えび:w たこ:w いるか:w くじら:w くらげ:w さかな:w @fish:w かめ:g ふね:f よっと:f うきわ:gf ぼーる:g すいか:g " +
      "むぎわらぼうし:g めがね:g あいす:g かさ:g くつ:g おにぎり:g こっぷ:g ききゅう:s ふうせん:s",
    kids: 26,
    many: 104,
    can: "かに ひとで やどかり うきわ すいか むぎわらぼうし よっと いるか くらげ たこ かめ えび くじら",
    fixed: "かに ひとで うきわ すいか むぎわらぼうし よっと",
    kid: 4,
    seed: 303,
  },
  {
    id: "machi",
    name: "まち",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, 98, "u");
      zrect(z, 0, 0, W, 22, ZS);
      clouds(bg, r, 6, 16, 3);
      for (let x = 0; x < W; ) {
        const [w, top, c] = [between(r, 38, 66), between(r, 16, 44), pickOf(["I", "l", "e", "c", "s", "N"], r)];
        rect(bg, x, top, w, 96 - top, "k");
        rect(bg, x + 1, top + 1, w - 2, 95 - top, c);
        rect(bg, x + 1, top + 1, w - 2, 3, "m");
        for (let wy = top + 8; wy < 80; wy += 12) for (let wx = x + 5; wx < x + w - 8; wx += 10) rect(bg, wx, wy, 6, 7, wy % 24 < 12 ? "u" : "L");
        rect(bg, x + (w >> 1) - 5, 82, 10, 14, "T");
        x += w + 1;
      }
      rect(bg, 0, 96, W, 14, "l");
      zrect(z, 0, 98, W, 12, ZG);
      for (let x = 0; x < W; x += 16) rect(bg, x, 96, 1, 14, "m");
      rect(bg, 0, 110, W, 42, "j");
      zrect(z, 0, 112, W, 38, ZR);
      for (let x = 4; x < W; x += 24) rect(bg, x, 130, 12, 2, "w");
      rect(bg, 0, 110, W, 1, "m");
      rect(bg, 0, 151, W, 1, "m");
      rect(bg, 0, 152, W, 14, "l");
      for (let x = 8; x < W; x += 16) rect(bg, x, 152, 1, 14, "m");
      zrect(z, 0, 152, W, 14, ZG);
      rect(bg, 0, 166, W, H, "n");
      zrect(z, 0, 166, W, H, ZG);
      speck(bg, r, "n", "N", 700, 0, 166, W, 134);
      rect(bg, 236, 152, 44, H, "j");
      zrect(z, 238, 152, 40, H, ZR);
      for (let y = 172; y < H; y += 24) rect(bg, 257, y, 2, 12, "w");
      for (let x = 238; x < 280; x += 8) rect(bg, x, 112, 4, 38, "w");
      for (const [x, y, w, h] of [[16, 196, 90, 44], [120, 236, 70, 40], [300, 190, 84, 60]]) {
        rect(bg, x, y, w, h, "A");
        rect(bg, x + 1, y + 1, w - 2, h - 2, "a");
        speck(bg, r, "a", "A", 120, x, y, w, h);
      }
    },
    props(r, z) {
      const trees = [0, 1, 2, 3].map(() => tree(r));
      return spots(r, z, [...trees, bench()], (v) => v === ZG, 24, [4, 150, W - 4, H - 4]);
    },
    pool:
      "くるま:r ばす:r たくしー:r とらっく:r ぱとかー:r しょうぼうしゃ:r じてんしゃ:gr しんごう:g いぬ:g ねこ:g はな:g いえ:g かさ:g かばん:g てがみ:g " +
      "りゅっく:g めがね:g ぼうし:g でんわ:g ねずみ:g ふうせん:s ひこうき:s へりこぷたー:s ききゅう:s",
    kids: 30,
    many: 92,
    can: "ぱとかー しょうぼうしゃ ばす たくしー とらっく ねこ いぬ てがみ かさ じてんしゃ ふうせん かばん",
    fixed: "ぱとかー しょうぼうしゃ ねこ てがみ かさ ばす",
    kid: 5,
    seed: 404,
  },
  {
    id: "yuki",
    name: "ゆきの ひ",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, H, "Z");
      zrect(z, 0, 50, W, H, ZG);
      rect(bg, 0, 0, W, 40, "z");
      zrect(z, 0, 0, W, 34, ZS);
      for (let k = 0; k < 7; k++) ell(bg, between(r, 0, W), 44, between(r, 30, 60), between(r, 8, 12), "Z");
      for (let k = 0; k < 90; k++) dot(bg, between(r, 0, W), between(r, 0, 40), "w");
      for (let k = 0; k < 40; k++) {
        const [x, y] = [between(r, 0, W), between(r, 56, 296)];
        rect(bg, x, y, between(r, 6, 18), 1, "z");
      }
      speck(bg, r, "Z", "z", 900, 0, 50, W, 250);
      road(bg, [[-10, 170], [100, 182], [200, 160], [300, 176], [410, 150]], 7, "z");
      ell(bg, 112, 236, 62, 25, "s");
      ell(bg, 112, 235, 59, 22, "u");
      for (let k = 0; k < 8; k++) rect(bg, between(r, 70, 150), between(r, 222, 248), between(r, 4, 9), 1, "w");
    },
    props(r, z) {
      const pines = [0, 1, 2, 3, 4, 5, 6].map(() => pine(true));
      return [...spots(r, z, pines, (v) => v === ZG, 22, [4, 40, W - 4, H - 4]), ...spots(r, z, [house("r", true), house("b", true, "I"), mound(), mound(), mound()], (v) => v === ZG, 22, [4, 56, W - 4, H - 4])];
    },
    pool:
      "ぺんぎん:g しろくま:g うさぎ:g きつね:g たぬき:g ゆきだるま:g @yuki:g @kirie:gs まふらー:g ぼうし:g @hat:g みかん:g やきいも:g おもち:g @tree:g " +
      "@bell:g ろうそく:g なべ:g やかん:g てがみ:g @usu:g @sumo:g ふくろう:g",
    kids: 24,
    many: 100,
    can: "ぺんぎん まふらー みかん @kirie しろくま @tree うさぎ きつね ゆきだるま @bell やきいも @usu",
    fixed: "ぺんぎん まふらー みかん @kirie しろくま @tree",
    kid: 2,
    seed: 505,
  },
  {
    id: "mori",
    name: "もり",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, H, "P");
      zrect(z, 0, 30, W, H, ZG);
      speck(bg, r, "P", "R", 3200);
      road(bg, [[-10, 80], [90, 110], [200, 150], [300, 196], [410, 250]], 9, "Q", z, 0);
      road(bg, [[-10, 80], [90, 110], [200, 150], [300, 196], [410, 250]], 7, "q", z, ZW);
      for (let k = 0; k < 24; k++) {
        const t = r();
        rect(bg, Math.round(-10 + 420 * t) + between(r, -4, 2), Math.round(80 + 170 * t) + between(r, -3, 3), 4, 1, "w");
      }
      road(bg, [[50, 304], [110, 230], [180, 170], [240, 110], [320, 30]], 8, "V", z, ZG);
      road(bg, [[50, 304], [110, 230], [180, 170], [240, 110], [320, 30]], 6, "v");
      for (let y = 140; y < 184; y += 3) rect(bg, 170 + (y - 140) * 0.3, y, 30, 2, "t");
      zrect(z, 166, 140, 40, 46, ZG);
      for (let x = -6; x < W + 8; x += 11) ell(bg, x + r() * 4, 14 + r() * 8, 10, 12, "K");
      for (let x = -2; x < W + 8; x += 15) ell(bg, x + r() * 4, 10 + r() * 6, 6, 6, "G");
      rect(bg, 0, 0, W, 8, "K");
    },
    props(r, z) {
      const pics = [tree(r), tree(r, true), tree(r), pine(false), tree(r), pine(false), tree(r, true), pine(false), tree(r)];
      return [...spots(r, z, pics, (v) => v === ZG, 20, [4, 26, W - 4, H - 4]), ...spots(r, z, [bush(), bush(), bush(), rock(), rock(), log()], (v) => v === ZG, 18, [4, 50, W - 4, H - 4])];
    },
    pool:
      "きのこ:g どんぐり:g りす:g ふくろう:g きつね:g たぬき:g くま:g うさぎ:g しか:g かえる:g ちょうちょ:g とんぼ:g はっぱ:g もみじ:g はな:g よつば:g " +
      "りゅっく:g ぼうし:g @loupe:g おにぎり:g さかな:w かめ:g @sprout:g ねずみ:g",
    kids: 18,
    many: 112,
    can: "きのこ どんぐり りす ふくろう もみじ @loupe りゅっく しか くま かえる たぬき きつね うさぎ とんぼ",
    fixed: "きのこ どんぐり りす ふくろう もみじ @loupe",
    kid: 1,
    seed: 606,
  },
  {
    id: "matsuri",
    name: "よるの おまつり",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, H, "X");
      zrect(z, 0, 72, W, H, ZG);
      rect(bg, 0, 0, W, 62, "x");
      zrect(z, 0, 0, W, 50, ZS);
      for (let k = 0; k < 60; k++) dot(bg, between(r, 0, W), between(r, 0, 56), k % 3 ? "w" : "y");
      for (let k = 0; k < 3; k++) {
        const [cx, cy, c] = [between(r, 40, 360), between(r, 14, 34), BANDS[between(r, 0, 7)]];
        for (let a = 0; a < 12; a++) for (let d = 4; d < 12; d += 3) dot(bg, Math.round(cx + Math.cos((a * Math.PI) / 6) * d), Math.round(cy + Math.sin((a * Math.PI) / 6) * d * 0.9), c);
      }
      for (let x = -6; x < W + 8; x += 10) ell(bg, x + r() * 4, 64, 8, 6, "B");
      rect(bg, 0, 64, W, 6, "B");
      rect(bg, 0, 160, W, 36, "Y");
      for (let x = 0; x < W; x += 18) rect(bg, x, 160, 1, 36, "X");
      rect(bg, 0, 178, W, 1, "X");
      speck(bg, r, "X", "Y", 500, 0, 70, W, 230);
      const a = between(r, 0, 1);
      tub(bg, z, r, between(r, 60, 150), between(r, 236, 270), a ? "b" : "r");
      tub(bg, z, r, between(r, 250, 340), between(r, 236, 270), a ? "r" : "b");
      for (const [y0, d] of [[52, 10], [56, 12]]) {
        const off = y0 === 52 ? 0 : 11;
        for (let x = 0; x < W; x++) dot(bg, x, Math.round(sag(x, -30, W + 30, y0, d)), "d");
        for (let x = 8 + off; x < W; x += 22) {
          const y = Math.round(sag(x, -30, W + 30, y0, d)) + 1;
          rect(bg, x - 2, y, 5, 1, "k");
          ell(bg, x, y + 4, 3, 3.2, "r");
          rect(bg, x - 1, y + 2, 1, 4, "L");
          rect(bg, x - 2, y + 8, 5, 1, "k");
        }
      }
    },
    props(r, z) {
      const pics = [stall("r", true), stall("b", true), stall("h", true), stall("o", true), stall("p", true)];
      return spots(r, z, pics, (v) => v === ZG, 26, [4, 64, W - 4, 214]);
    },
    pool:
      "きんぎょ:w かめ:w あひる:f わたあめ:g りんご:g とうもろこし:g やきいも:g あめ:g どーなつ:g @crepe:g おもち:g よーよー:gf ふうせん:g ぬいぐるみ:g @daruma:g @fuku:g " +
      "@koma:g @kendama:g @bell:g @note:g らっぱ:g ほし:s ねこ:g @otoshi:g",
    kids: 36,
    many: 92,
    can: "きんぎょ よーよー わたあめ @daruma とうもろこし ぬいぐるみ りんご ふうせん @bell あめ @kendama",
    fixed: "きんぎょ よーよー わたあめ @daruma とうもろこし ぬいぐるみ",
    kid: 7,
    seed: 707,
  },
  {
    id: "heya",
    name: "しろの へや",
    paint(bg, z, r) {
      rect(bg, 0, 0, W, 98, "i");
      zrect(z, 0, 4, W, 84, ZS);
      for (let y = 6; y < 94; y += 12) for (let x = ((y / 12) % 2) * 8 + 4; x < W; x += 16) rect(bg, x, y, 2, 2, "I");
      rect(bg, 0, 94, W, 5, "T");
      rect(bg, 0, 99, W, H, "f");
      zrect(z, 0, 104, W, H, ZG);
      for (let y = 112, k = 0; y < H; y += 14, k++) {
        rect(bg, 0, y, W, 1, "F");
        for (let x = (k * 37) % 60; x < W; x += 60) rect(bg, x, y - 13, 1, 13, "F");
      }
      speck(bg, r, "f", "F", 500, 0, 100, W, 200);
      ell(bg, 214, 214, 124, 60, "h");
      ell(bg, 214, 214, 120, 57, "c");
      ell(bg, 214, 214, 96, 44, "w");
      ell(bg, 214, 214, 92, 41, "c");
      const win = [26, 12, 78, 54] as const;
      rect(bg, win[0], win[1], win[2], win[3], "k");
      rect(bg, win[0] + 1, win[1] + 1, win[2] - 2, win[3] - 2, "w");
      rect(bg, win[0] + 4, win[1] + 4, win[2] - 8, win[3] - 8, "u");
      ell(bg, 52, 30, 10, 4, "w");
      rect(bg, win[0] + win[2] / 2, win[1] + 2, 2, win[3] - 4, "w");
      zrect(z, win[0] - 2, win[1] - 2, win[2] + 4, win[3] + 4, 0);
      for (const [x, y, c] of [[300, 18, "y"], [338, 26, "s"]] as const) {
        rect(bg, x, y, 26, 20, "T");
        rect(bg, x + 2, y + 2, 22, 16, c);
        rect(bg, x + 6, y + 10, 14, 4, "w");
        zrect(z, x - 2, y - 2, 30, 24, 0);
      }
    },
    props(r, z) {
      const big = spots(r, z, [bed()], (v) => v === ZG, 0, [2, 98, 160, 200]);
      return [...big, ...spots(r, z, [desk(), shelf(), toybox()], (v) => v === ZG, 22, [4, 70, W - 4, H - 4])];
    },
    pool:
      "ぬいぐるみ:g つみき:g ろぼっと:g ぼーる:g こま:g さいころ:g えほん:g えんぴつ:g けしごむ:g のーと:g はさみ:g とけい:gs めがね:g かばん:g " +
      "りゅっく:g くつ:g ぼうし:g まふらー:g てれび:g でんわ:g らじお:g ぴあの:g ぎたー:g @controller:g @camera:g @trophy:g @crown:g @kendama:g " +
      "おりがみ:g @plane:gs @ohajiki:g @hane:g @karuta:g いす:g こっぷ:g くっきー:g ねこ:g @sprout:g @tangram:g @paint:g @jubako:g ふうせん:s",
    kids: 10,
    many: 120,
    can: "ろぼっと けしごむ めがね とけい @kendama おりがみ ぬいぐるみ はさみ こま さいころ つみき ぼーる えんぴつ @hane でんわ @camera",
    fixed: "ろぼっと けしごむ めがね とけい @kendama おりがみ",
    kid: 6,
    seed: 808,
  },
];
export const THEME_NAMES: readonly string[] = THEMES.map((t) => t.name);
/** 8 つの ばしょの 番号（"1"〜"8"） */
export const SCENE_IDS: readonly string[] = THEMES.map((_, i) => String(i + 1));

/* ───── さがしもの の 決め方 ───── */

export type Spec = { id: string; theme: number; seed: number; keys: readonly string[] };
/** 8 つの ばしょ（さがしものは 決めてある） */
export function specOf(id: string): Spec {
  const i = Math.max(0, Math.min(THEMES.length - 1, Number(id) - 1 || 0));
  const t = THEMES[i];
  return { id: String(i + 1), theme: i, seed: t.seed, keys: ["しろ", `kid${t.kid}`, ...t.fixed.split(" ")] };
}
/** 日づけ（YYYY-MM-DD）の 日の 番号 */
const dayNo = (day: string) => Math.round(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86_400_000);
/** きょうの どこかな？（ばしょは 8 日で ひとまわり。さがしものは その ばしょの なかから 6 こ と、バンダナの 子） */
export function dailyOf(day: string): Spec {
  const theme = (((dayNo(day) * 5 + 3) % 8) + 8) % 8;
  const seed = hash(`dokoka:${day}`);
  const r = rng(seed ^ 0x5bd1e995);
  const left = THEMES[theme].can.split(" ");
  const keys = ["しろ", `kid${between(r, 0, 7)}`];
  while (keys.length < 8 && left.length) {
    const k = left.splice(Math.floor(r() * left.length), 1)[0];
    if (!keys.some((x) => groupOf(x) === groupOf(k))) keys.push(k);
  }
  return { id: "d", theme, seed, keys };
}

/* ───── 絵を つくる ───── */

export type Obj = { key: string; pic: Pic; x: number; y: number; prop: boolean };
export type Target = { key: string; name: string; note: string; obj: number; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number };
export type Scene = {
  spec: Spec;
  name: string;
  targets: readonly Target[];
  objs: readonly Obj[];
  /** 色の 番号（W × H） */
  px: Uint8Array;
  /** その マスに 見えている もの（objs の 番号。−1 は うしろの 絵） */
  own: Int16Array;
};
type Slot = { key: string; pic: Pic; hab: string };
const foot = (o: Obj) => o.y + o.pic.y1;
const ctr = (o: Obj): [number, number] => [o.x + (o.pic.x0 + o.pic.x1) / 2, o.y + (o.pic.y0 + o.pic.y1) / 2];
/** すみかに あう ところか（足もと・まん中・すみ を みる） */
function fits(z: Uint8Array, pic: Pic, x: number, y: number, hab: string, margin: number) {
  const [L, T, R, B] = [x + pic.x0, y + pic.y0, x + pic.x1, y + pic.y1];
  if (L < margin || T < margin || R > W - 1 - margin || B > H - 1 - margin) return false;
  const zv = (i: number, j: number) => z[j * W + i];
  const cx = (L + R) >> 1;
  return [...hab].some((h) => {
    if (h === "g" || h === "r") return [L + 2, cx, R - 2].every((i) => zv(i, B) === (h === "g" ? ZG : ZR)) && zv(cx, (T + B) >> 1) !== ZS;
    if (h === "f") return [L + 1, cx, R - 1].every((i) => zv(i, B - 2) === ZW) && zv(cx, T) !== ZS;
    const want = h === "w" ? ZW : ZS;
    return [[L, T], [R, T], [L, B], [R, B], [cx, (T + B) >> 1]].every(([i, j]) => zv(i, j) === want);
  });
}
/** 見えている わりあい（top：上の ほう＝紙の 子の 顔と バンダナ だけ） */
function shown(objs: readonly Obj[], own: Int16Array, i: number, top = false) {
  const o = objs[i];
  const p = o.pic;
  let [all, vis] = [0, 0];
  for (let y = 0; y < (top ? Math.min(p.h, 11) : p.h); y++)
    for (let x = 0; x < p.w; x++)
      if (p.px[y * p.w + x]) {
        all++;
        if (own[(o.y + y) * W + o.x + x] === i) vis++;
      }
  return all ? vis / all : 0;
}
/** 重ねて 描く（足もとが 上の ものから。objs は この じゅんに ならべかえて おく） */
function compose(bg: Uint8Array, objs: Obj[]) {
  objs.sort((a, b) => foot(a) - foot(b) || Number(b.prop) - Number(a.prop) || a.x - b.x);
  const px = bg.slice();
  const own = new Int16Array(W * H).fill(-1);
  objs.forEach((o, i) => {
    const p = o.pic;
    for (let y = 0; y < p.h; y++) {
      const wy = o.y + y;
      if (wy < 0 || wy >= H) continue;
      for (let x = 0; x < p.w; x++) {
        const v = p.px[y * p.w + x];
        const wx = o.x + x;
        if (v && wx >= 0 && wx < W) [px[wy * W + wx], own[wy * W + wx]] = [v, i];
      }
    }
  });
  return { px, own };
}
/** 絵の 1 まい（spec と 小物の 絵 art から。同じ spec なら いつも 同じ 絵） */
export function buildScene(spec: Spec, art: Art): Scene {
  const th = THEMES[spec.theme];
  const r = rng(spec.seed);
  const bgPic = blank(W, H);
  const z = new Uint8Array(W * H);
  th.paint(bgPic, z, r);
  const objs: Obj[] = th.props(r, z).map((p) => ({ key: "", pic: p.pic, x: p.x, y: p.y, prop: true }));
  const props = compose(bgPic.px, objs);
  const pics = new Map<string, Pic>();
  const picFor = (key: string, flipIt: boolean, walk = false) => {
    const id = `${key}${flipIt ? "<" : ""}${walk ? "w" : ""}`;
    let p = pics.get(id);
    if (!p) {
      const base = key === "しろ" || isKid(key) ? picOf(kidRows(art, key === "しろ" ? -1 : Number(key[3]), walk)) : picOf(rowsOf(key, art));
      pics.set(id, (p = flipIt ? flip(base) : base));
    }
    return p;
  };
  const pool = th.pool.split(" ").map((s) => s.split(":") as [string, string]);
  const habOf = (k: string) => (k === "しろ" || isKid(k) ? "g" : (pool.find(([x]) => x === k)?.[1] ?? "g"));
  const small: Obj[] = [];
  const near = (x: number, y: number, d: number, list: readonly Obj[] = small) => list.some((o) => Math.hypot(ctr(o)[0] - x, ctr(o)[1] - y) < d);
  /** 大きい ものに かくれる わりあい（足もとが 下の 大きい ものだけ）。[ぜんぶ, 上の ほう＝顔と バンダナ] */
  const hidByProps = (pic: Pic, x: number, y: number) => {
    const [all, hid] = [[0, 0], [0, 0]];
    for (let j = pic.y0; j <= pic.y1; j++)
      for (let i = pic.x0; i <= pic.x1; i++)
        if (pic.px[j * pic.w + i]) {
          const o = props.own[(y + j) * W + x + i];
          const h = o >= 0 && foot(objs[o]) > y + pic.y1 ? 1 : 0;
          [all[0], hid[0]] = [all[0] + 1, hid[0] + h];
          if (j < 11) [all[1], hid[1]] = [all[1] + 1, hid[1] + h];
        }
    return [all[0] ? hid[0] / all[0] : 1, all[1] ? hid[1] / all[1] : 1];
  };
  /** すみかの マス（2 マスおき）。ここから えらぶと、せまい 水そうや 空にも おける */
  const cells = [0, 1, 2, 3, 4].map((v) => {
    const out: number[] = [];
    for (let y = 1; y < H; y += 2) for (let x = (y >> 1) % 2; x < W; x += 2) if (z[y * W + x] === v) out.push(y * W + x);
    return out;
  });
  /** すみかの マスを 1 つ えらんで、そこに 足もと（水の 中・空は まん中）が くる 位置 */
  const spotFor = (s: Slot): [number, number] => {
    const h = s.hab[Math.floor(r() * s.hab.length)];
    const list = cells[h === "g" ? ZG : h === "r" ? ZR : h === "s" ? ZS : ZW];
    if (!list.length) return [-99, -99];
    const c = list[Math.floor(r() * list.length)];
    const [px, py] = [c % W, Math.floor(c / W)];
    const mid = (s.pic.x0 + s.pic.x1) >> 1;
    return h === "w" || h === "s" ? [px - mid, py - ((s.pic.y0 + s.pic.y1) >> 1)] : [px - mid, py - s.pic.y1 + (h === "f" ? 2 : 0)];
  };
  function drop(s: Slot, minD: number, margin: number, tries: number, ok?: (x: number, y: number) => boolean, around?: [number, number, number]): Obj | null {
    for (let t = 0; t < tries; t++) {
      const [x, y] = around
        ? [Math.round(around[0] + (r() * 2 - 1) * around[2] - s.pic.w / 2), Math.round(around[1] + (r() * 2 - 1) * around[2] * 0.7 - s.pic.h / 2)]
        : spotFor(s);
      if (!fits(z, s.pic, x, y, s.hab, margin)) continue;
      const [cx, cy] = [x + (s.pic.x0 + s.pic.x1) / 2, y + (s.pic.y0 + s.pic.y1) / 2];
      if (near(cx, cy, minD) || (ok && !ok(x, y))) continue;
      const o: Obj = { key: s.key, pic: s.pic, x, y, prop: false };
      small.push(o);
      return o;
    }
    return null;
  }

  // 1. さがしもの（はしから 6 マス・おたがい はなす・大きい ものに かくれるのは 3 わり まで。しろは ときどき、わざと 少し かくれる）
  const keys = spec.keys;
  const tObjs: (Obj | null)[] = [];
  for (const key of keys) {
    const s: Slot = { key, pic: picFor(key, r() < 0.4, isKid(key) && r() < 0.4), hab: habOf(key) };
    const sly = key === "しろ" && r() < 0.6;
    let o: Obj | null = null;
    for (let gap = 64; !o && gap >= 20; gap -= 8) {
      o = drop(s, 0, 6, 160, (x, y) => {
        const [cx, cy] = [x + (s.pic.x0 + s.pic.x1) / 2, y + (s.pic.y0 + s.pic.y1) / 2];
        if (tObjs.some((q) => q && Math.hypot(ctr(q)[0] - cx, ctr(q)[1] - cy) < gap)) return false;
        const [hid, face] = hidByProps(s.pic, x, y);
        if (hid > 0.3 || (s.hab === "g" && (key === "しろ" || isKid(key)) && face > 0.12)) return false;
        return !sly || gap <= 40 || hid >= 0.12;
      });
    }
    tObjs.push(o);
  }
  // 2. 紙の 子（さがしもの の 子の まわりにも、ちがう 色の 子を あつめる）
  const tgtGroups = new Set(keys.map(groupOf));
  const kidCols = [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => !tgtGroups.has(`kid${c}`));
  const kidSlot = (): Slot => {
    const key = `kid${pickOf(kidCols, r)}`;
    return { key, pic: picFor(key, r() < 0.5, r() < 0.4), hab: "g" };
  };
  let kids = 0;
  for (const o of tObjs) {
    if (!o || !(o.key === "しろ" || isKid(o.key))) continue;
    for (let k = 0; k < 3 && kids < th.kids; k++) if (drop(kidSlot(), 13, 2, 30, undefined, [ctr(o)[0], ctr(o)[1] + 4, 26])) kids++;
  }
  while (kids < th.kids) {
    const lead = drop(kidSlot(), 13, 2, 60);
    if (!lead) break;
    kids++;
    for (let k = between(r, 1, 3); k > 0 && kids < th.kids; k--) if (drop(kidSlot(), 12, 2, 24, undefined, [ctr(lead)[0], ctr(lead)[1], 22])) kids++;
  }
  // 3. ちらす もの（さがしものと 同じ なかまを 多めに。同じ 名前で よべる ものは 入れない）
  const fams = new Set(keys.map((k) => FAM.get(k)).filter(Boolean));
  const cand = pool.filter(([k]) => !tgtGroups.has(groupOf(k)) && (!k.startsWith("@") || art[k.slice(1)]) && (k.startsWith("@") || WORD.has(k)));
  const weight = cand.map(([k]) => (fams.has(FAM.get(k)) ? 4 : 1));
  const total = weight.reduce((a, b) => a + b, 0);
  const used = new Map<string, number>();
  for (let n = 0, guard = 0; n < th.many && guard < th.many * 4; guard++) {
    let v = r() * total;
    let j = 0;
    while (j < cand.length - 1 && (v -= weight[j]) >= 0) j++;
    const [k, hab] = cand[j];
    if ((used.get(k) ?? 0) >= 4) continue;
    if (drop({ key: k, pic: picFor(k, r() < 0.35), hab }, 13, 2, 40)) {
      used.set(k, (used.get(k) ?? 0) + 1);
      n++;
    }
  }
  // 4. 重ねて、さがしものが かくれすぎて いたら、手前の 小さい ものを どける（大きい ものの 分は 1. で 3 わり まで）
  const all = [...objs, ...small];
  let out = compose(bgPic.px, all);
  for (let pass = 0; pass < 3; pass++) {
    const bad = all.filter((o, i) => tObjs.includes(o) && (shown(all, out.own, i) < 0.62 || ((o.key === "しろ" || isKid(o.key)) && shown(all, out.own, i, true) < 0.78)));
    if (!bad.length) break;
    for (const t of bad) {
      const [L, T, R, B] = [t.x + t.pic.x0, t.y + t.pic.y0, t.x + t.pic.x1, t.y + t.pic.y1];
      for (let i = all.length - 1; i >= 0; i--) {
        const o = all[i];
        if (o.prop || tObjs.includes(o) || foot(o) < foot(t)) continue;
        if (o.x + o.pic.x0 <= R && o.x + o.pic.x1 >= L && o.y + o.pic.y0 <= B && o.y + o.pic.y1 >= T) all.splice(i, 1);
      }
    }
    out = compose(bgPic.px, all);
  }
  // 5. ほとんど 見えない ちらしものは けす（むだに ならないように）
  for (let i = all.length - 1; i >= 0; i--) if (!all[i].prop && !tObjs.includes(all[i]) && shown(all, out.own, i) < 0.3) all.splice(i, 1);
  out = compose(bgPic.px, all);
  const targets: Target[] = [];
  keys.forEach((key, k) => {
    const o = tObjs[k];
    const i = o ? all.indexOf(o) : -1;
    if (!o || i < 0) return;
    const [x0, y0, x1, y1] = [o.x + o.pic.x0, o.y + o.pic.y0, o.x + o.pic.x1, o.y + o.pic.y1];
    targets.push({ key, name: nameOf(key), note: noteOf(key), obj: i, x0, y0, x1, y1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2 });
  });
  return { spec, name: th.name, targets, objs: all, px: out.px, own: out.own };
}
/** 見えている わりあい（確かめる 用） */
export const shownOf = (sc: Scene, i: number, top = false) => shown(sc.objs, sc.own, i, top);
/** 同じ 名前で よべる もの（確かめる 用） */
export const sameAs = (a: string, b: string) => groupOf(a) === groupOf(b);
