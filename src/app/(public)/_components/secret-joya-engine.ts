/*
 * じょやの かね（secret-joya.tsx）の はんていと 絵。v0.54.0（2026-12-27 ユーザー「お正月モードとか新年とかの準備も始めようか」）
 * 画面も React も 使わない（node からも 読める）。絵は 160 × 200 マスの「マス目」で 作って、画面の ほうで のばす
 * - ひく 時間：わが かねの まわりに ちぢんで、T 秒で「いま！」。そこから win 秒の あいだに はなせば よい（はじめの 2 回は とても ながい。だんだん すこしずつ みじかく。でも 1 秒は のこす）
 * - つづけて うまく いかない ときは win を ながく する。つよく 言わない・点は つけない
 * - じどう（トンと おした とき）は、ゆっくり ひいて、まつ 時間も ながい
 */
import { hash } from "./opening/util";
import { FACES, LAMP, LAMP_FACES, SEAT, SHIRO } from "./secret-joya-data";

export const [W, H] = [160, 200];
export const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
/** 線の 色（ほかの 絵と 同じ 紺）・夜の ふち */
export const NAVY = "#1f2547";
const DEEP = "#111840";
/** ひと年の かねの 数・あかりの 数 */
export const [ALL, LAMPS] = [108, 8];
/** かねの まん中・上・つく 高さ／木の 左上・ひける 長さ・つなの 長さ */
export const BELL = { x: 100, y: 72, cy: 99, hit: 109 };
export const LOG = { x: 43, y: 105, pull: 21, rope: 37 };

/* ───── はんてい ───── */

export type Plan = { t: number; win: number; auto: boolean };
export type Hit = "weak" | "good" | "great" | "slip";
const WAIT = [0.95, 0.95, 1.05, 0.9, 1.15, 0.95, 1.2, 1.05];
const WIN = [2.4, 2.4, 2, 1.75, 1.55, 1.4, 1.3, 1.2];
/** はじめの ふんばり（わが ふるえてから すべるまで。この あいだも「よい」） */
export const GRACE = 0.45;
/** lit：ともっている あかり・clears：さいごまで いった 数・miss：つづけて うまく いかなかった 数 */
export function planOf(lit: number, clears: number, miss: number, auto: boolean): Plan {
  const i = Math.min(LAMPS - 1, lit);
  const win = Math.max(1, WIN[i] - Math.min(2, clears) * 0.12) + Math.min(3, miss) * 0.45;
  return auto ? { t: 1.9, win: win + 2.4, auto } : { t: WAIT[i], win, auto };
}
/** ひいた 強さ（0〜1。1 で「いま！」） */
export const power = (p: Plan, t: number) => Math.min(1, Math.max(0, t / p.t));
/** p で t 秒 ひいて はなしたら */
export function judge(p: Plan, t: number): Hit {
  if (t < p.t - 0.09) return "weak";
  if (t > p.t + p.win + GRACE) return "slip";
  return t < p.t + 0.32 ? "great" : "good";
}

/* ───── マス目 ───── */

export type Grid = { w: number; h: number; px: (string | null)[] };
export const grid = (w: number, h: number): Grid => ({ w, h, px: Array<string | null>(w * h).fill(null) });
export const dot = (g: Grid, x: number, y: number, c: string | null | undefined) => void (c && x >= 0 && y >= 0 && x < g.w && y < g.h && (g.px[y * g.w + x] = c));
export function stamp(g: Grid, rows: readonly string[], pal: Readonly<Record<string, string>>, X = 0, Y = 0) {
  rows.forEach((r, y) => [...r].forEach((ch, x) => dot(g, X + x, Y + y, pal[ch])));
  return g;
}
const box = (g: Grid, x: number, y: number, w: number, h: number, c: string) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(g, x + i, y + j, c);
};
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** a に b を t だけ まぜる */
export function mix(a: string, b: string, t: number) {
  const q = rgb(b);
  return `#${rgb(a).map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
/** あみ点（0〜1。色の さかい目を まぜる） */
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const net = (x: number, y: number) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
/** だんだん 変わる 色の、その マスの 色 */
function ramp(cols: readonly string[], t: number, x: number, y: number) {
  const f = Math.min(0.9999, Math.max(0, t)) * (cols.length - 1);
  const i = Math.floor(f);
  return cols[f - i > net(x, y) ? i + 1 : i];
}

/* ───── うしろの けしき ───── */

/** night ふだん・misoka 12/31・dawn 1/1〜1/7 */
export type Mode = "night" | "misoka" | "dawn";
export const modeOf = (day: string): Mode => (day.slice(5) === "12-31" ? "misoka" : /-01-0[1-7]$/.test(day) ? "dawn" : "night");
const TONE: Readonly<Record<Mode, { sky: readonly string[]; far: string; cap: readonly [string, string]; hill: string; town: string; snow: readonly string[]; rim: string; stars: number }>> = {
  night: { sky: ["#0f1740", "#141f52", "#1b2b68", "#24397d", "#314b92", "#4565a9", "#6888c4"], far: "#33467f", cap: ["#b9caf0", "#8499cf"], hill: "#1b2759", town: "#121a44", snow: ["#c4d2f1", "#aebfe7", "#9bade0", "#8b9ed4", "#7f92ca"], rim: "#f2f6ff", stars: 34 },
  misoka: { sky: ["#0b1236", "#101a49", "#17255f", "#213476", "#2f488f", "#4767ac", "#7393cd"], far: "#31447f", cap: ["#c3d2f4", "#8aa0d6"], hill: "#1a2658", town: "#111940", snow: ["#c9d6f3", "#b2c2e9", "#9eb0e2", "#8da0d6", "#8194cc"], rim: "#f6f9ff", stars: 70 },
  dawn: { sky: ["#2a3a80", "#46529a", "#7064ac", "#a37bb0", "#d995a6", "#f7b592", "#ffdf9c"], far: "#6b5f9c", cap: ["#ffe3d6", "#c7a3c4"], hill: "#4a4381", town: "#352f66", snow: ["#f3e3ee", "#dccfe8", "#c3bee3", "#acaedb", "#9aa0d2"], rim: "#fffaf2", stars: 7 },
};
const PEAKS: readonly (readonly [number, number, number])[] = [[22, 90, 0.62], [60, 99, 0.5], [122, 86, 0.6], [156, 95, 0.55]];
export const [MOON, SUN] = [[28, 29, 10.4], [43, 101, 13]] as const;
/** 空・山・まち・雪の 庭・石の だい（かねの うしろ ぜんぶ） */
export function scene(mode: Mode) {
  const t = TONE[mode];
  const g = grid(W, H);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < W; x++) {
      const halo = mode === "dawn" ? Math.max(0, 0.2 - Math.hypot(x - SUN[0], (y - SUN[1]) * 1.2) / 330) : Math.max(0, 0.14 - Math.hypot(x - MOON[0], y - MOON[1]) / 210);
      dot(g, x, y, ramp(t.sky, y / 122 + halo, x, y));
    }
  for (let i = 0; i < t.stars; i++) {
    const [x, y, k] = [7 + Math.floor(hash(i, 3) * 146), 7 + Math.floor(hash(i, 8) ** 1.4 * 84), hash(i, 5)];
    dot(g, x, y, k > 0.8 ? "#fff3c4" : k > 0.4 ? "#c9d6f8" : "#8ea2dc");
    if (k > 0.93) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(g, x + a, y + b, "#7f94d4");
  }
  const [mx, my, mr] = mode === "dawn" ? SUN : MOON;
  for (let y = -14; y <= 14; y++)
    for (let x = -14; x <= 14; x++) {
      const d = Math.hypot(x, y);
      if (d > mr) continue;
      if (mode === "dawn") dot(g, mx + x, my + y, d > mr - 2.2 ? "#ff8a5c" : y < -3 ? "#ff6f52" : "#ff7d56");
      else dot(g, mx + x, my + y, Math.hypot(x + 3, y + 3) > 9.6 ? "#e6cf8c" : Math.hypot(x - 5, y + 4) < 1.7 || Math.hypot(x + 6, y - 5) < 1.4 ? "#efdc9f" : "#fff4c8");
    }
  // とおくの 山（雪の ぼうし・左から 光）
  for (let x = 0; x < W; x++) {
    let [top, px, py] = [999, 0, 0];
    for (const [cx, cy, k] of PEAKS) {
      const v = cy + Math.abs(x - cx) * k + hash(x >> 1, cx) * 1.6;
      if (v < top) [top, px, py] = [v, cx, cy];
    }
    for (let y = Math.round(top); y < 126; y++) {
      const cap = y < py + 11 - Math.abs(x - px) * 0.1 + hash(x, 9) * 4;
      dot(g, x, y, cap ? t.cap[x > px + (hash(y, 4) - 0.5) * 3 ? 1 : 0] : ramp([t.far, mix(t.far, t.sky[5], 0.55)], (y - top) / 34, x, y));
    }
    const hill = Math.round(114 + 2.6 * Math.sin(x / 13 + 0.7) + 1.4 * Math.sin(x / 4.1) + (x % 3 === 1 ? -1.4 : 0));
    for (let y = hill; y < 128; y++) dot(g, x, y, t.hill);
  }
  // まちの 家
  for (const [x, w, h] of HOUSES) {
    box(g, x, 126 - h, w, h, t.town);
    for (let k = 0; k < 2; k++) box(g, x - 1 + k, 125 - h - k, w + 2 - k * 2, 1, k ? t.cap[0] : t.cap[1]);
  }
  for (const [x, y, k] of LIGHTS) if (mode === "misoka" || k < 0.62) dot(g, x, y, mode === "dawn" ? "#ffcf8a" : k > 0.5 ? "#ffb45e" : "#ffe28a");
  // 雪の 庭
  for (let x = 0; x < W; x++) {
    const top = Math.round(127 + 1.3 * Math.sin(x / 17 + 1));
    for (let y = top; y < H; y++) dot(g, x, y, y === top ? t.rim : y < top + 2 ? mix(t.rim, t.snow[0], 0.6) : ramp(t.snow, ((y - top) / (H - top)) ** 0.8, x, y));
  }
  for (let i = 0; i < 46; i++) {
    const [x, y] = [Math.floor(hash(i, 21) * W), 131 + Math.floor(hash(i, 22) * 64)];
    dot(g, x, y, i % 3 ? mix(t.rim, t.snow[1], 0.35) : t.snow[4]);
    if (i % 4 === 0) dot(g, x + 1, y, t.snow[4]);
  }
  // 石の だい（上の 面に 雪・前は 石を つんだ もの）
  const stone = mode === "dawn" ? ["#9a94bd", "#7f7aa8", "#5d5888"] : ["#7d8ab4", "#647199", "#48537c"];
  for (let y = 0; y < 5; y++) box(g, 58 - y, 135 + y, 84 + y * 2, 1, y < 2 ? t.snow[1] : y === 2 ? t.snow[0] : t.rim);
  for (let y = 0; y < 10; y++) for (let x = 54; x < 146; x++) dot(g, x, 140 + y, y === 9 || (x + (y > 4 ? 6 : 0)) % 13 === 0 || y === 4 ? stone[2] : (x + (y > 4 ? 6 : 0)) % 13 === 1 || y % 5 === 0 ? stone[0] : stone[1]);
  for (let x = 52; x < 148; x++) for (let y = 0; y < 2 + Math.round(hash(x >> 2, 31) * 1.6); y++) dot(g, x, 139 + y, y ? t.snow[0] : t.rim);
  for (let x = 50; x < 150; x++) for (let y = 0; y < 3; y++) if (y || hash(x, 33) > 0.45) dot(g, x, 149 + y, y === 2 ? t.snow[3] : t.snow[1]);
  // うしろの はしら・うしろの ぬき
  for (const x of [72, 125]) for (let y = 64; y < 137; y++) for (let k = 0; k < 4; k++) dot(g, x + k, y, ["#2d2036", "#47303f", "#3a2738", "#241a30"][k]);
  box(g, 64, 77, 72, 3, "#33233a");
  box(g, 64, 77, 72, 1, "#523a48");
  return g;
}
/** まちの 家（x・はば・高さ）と、まどの あかり（x・y・0〜1） */
const HOUSES: readonly (readonly [number, number, number])[] = Array.from({ length: 17 }, (_, i) => [2 + i * 9 + Math.floor(hash(i, 41) * 4), 4 + Math.floor(hash(i, 42) * 3), 3 + Math.floor(hash(i, 43) * 4)] as const);
export const LIGHTS: readonly (readonly [number, number, number])[] = HOUSES.flatMap(([x, w, h], i) => Array.from({ length: h > 4 ? 3 : 2 }, (_, k) => [x + 1 + ((k * 2) % (w - 1)), 125 - (k > 1 ? 3 : 1), hash(i, 50 + k)] as const));

/* ───── つりがね堂（かね・木より 手前） ───── */

const WOOD = ["#2a1c2e", "#4d3239", "#74493d", "#9c6a47"];
const roofTop = (d: number) => {
  const u = Math.max(0, (d - 15) / 36);
  return 37 + 21 * (1 - (1 - u) ** 1.75) - 4 * u ** 5;
};
const eave = (d: number) => 64 - 6 * (d / 51) ** 4;
export function belfry(mode: Mode) {
  const g = grid(W, H);
  const t = TONE[mode];
  // はり・手前の はしら
  box(g, 55, 63, 90, 7, WOOD[1]);
  box(g, 55, 64, 90, 1, WOOD[3]);
  box(g, 55, 65, 90, 2, WOOD[2]);
  box(g, 55, 69, 90, 1, WOOD[0]);
  for (const x of [59, 136]) {
    for (let y = 64; y < 143; y++) for (let k = 0; k < 6; k++) dot(g, x + k, y, k === 0 || k === 5 ? WOOD[0] : k === 1 ? WOOD[3] : k < 4 ? (hash(k, y >> 2) > 0.8 ? WOOD[1] : WOOD[2]) : WOOD[1]);
    box(g, x - 1, 141, 8, 3, "#8c98c0");
    box(g, x - 1, 141, 8, 1, t.rim);
    for (let k = 0; k < 4; k++) {
      dot(g, x + 6 + k, 73 - k, WOOD[1]);
      dot(g, x - 1 - k, 73 - k, WOOD[1]);
      dot(g, x + 6 + k, 72 - k, WOOD[2]);
      dot(g, x - 1 - k, 72 - k, WOOD[2]);
    }
  }
  // やね（かわら・雪・そった のき先）
  for (let x = -52; x <= 52; x++) {
    const d = Math.abs(x);
    const [a, b] = [Math.round(roofTop(d)), Math.round(eave(d))];
    const deep = a + 6.5 + 2.4 * Math.sin(x / 5.5) + 1.8 * Math.sin(x / 2.3 + 1) + (d > 40 ? (40 - d) * 0.25 : 0);
    for (let y = a; y <= b; y++) {
      const X = BELL.x + x;
      const c = y === a ? DEEP : y < deep ? (y === a + 1 ? "#ffffff" : y > deep - 1.4 ? "#9db1e2" : y > deep - 3 || x > 26 ? "#cfdcf7" : "#f0f5ff") : y >= b - 1 ? (y === b ? DEEP : x % 4 === 0 ? "#8fa0d2" : "#4b5a92") : ((x % 4) + 4) % 4 === 0 ? "#46558f" : ((x % 4) + 4) % 4 === 2 ? "#202a5c" : "#2c3870";
      dot(g, X, y, mode === "dawn" && c !== DEEP ? mix(c, "#ff9d86", y < deep ? 0.12 : 0.2) : c);
    }
    if (d < 50) for (let k = 1; k <= 2; k++) dot(g, BELL.x + x, b + k, ((x % 3) + 3) % 3 ? WOOD[1] : WOOD[0]);
  }
  // むね（てっぺん）
  for (let x = -17; x <= 17; x++) {
    const up = Math.abs(x) > 14 ? 1 : 0;
    dot(g, BELL.x + x, 32 - up, DEEP);
    dot(g, BELL.x + x, 33 - up, "#ffffff");
    dot(g, BELL.x + x, 34 - up, Math.abs(x) > 15 ? DEEP : "#dbe6fb");
    dot(g, BELL.x + x, 35, x % 4 === 0 ? "#8fa0d2" : "#4b5a92");
    dot(g, BELL.x + x, 36, "#2c3870");
    dot(g, BELL.x + x, 37, DEEP);
  }
  // かねを つる かなぐ
  box(g, BELL.x - 1, 68, 3, 5, "#2b2f45");
  dot(g, BELL.x, 70, "#8a93ab");
  return g;
}

/* ───── かね・木・しろ・あかり ───── */

const BRONZE = ["#12302f", "#1d473f", "#2d6650", "#478965", "#74b27c", "#bfe39d"];
/** かね（はば 43・高さ 53。まん中は 21） */
export function bell() {
  const g = grid(43, 53);
  const half = (y: number) => (y < 14 ? 7.5 + 9 * Math.sqrt(Math.max(0, (y - 6) / 8)) : y < 47 ? 16.6 + 2.1 * ((y - 14) / 33) ** 1.7 : 20.2 - (y === 52 ? 0.8 : 0));
  for (let y = 0; y < 8; y++) for (let x = -5; x <= 5; x++) {
    const d = Math.hypot(x, (y - 5) * 1.05);
    if (d <= 5.4 && d > 2.2) dot(g, 21 + x, y, d > 4.5 ? "#0d2327" : x < 0 ? BRONZE[3] : BRONZE[1]);
  }
  for (let y = 6; y < 53; y++) {
    const r = half(y);
    for (let x = -21; x <= 21; x++) {
      if (Math.abs(x) > r + 0.4) continue;
      const u = x / r;
      const edge = Math.abs(x) > r - 0.6 || y === 6 || y === 52 || (y < 14 && Math.abs(x) > half(y - 1) + 0.4);
      // まるみ：左上から 光・右は かげ・右の はしに てりかえし
      const lit = 0.86 - Math.abs(u + 0.42) * 0.78 + (u > 0.8 ? 0.16 : 0) - (y < 12 ? (y - 6) * -0.02 : 0);
      const v = y + 1.7 * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
      const band = (a: number, h = 2) => v >= a && v < a + h;
      const rail = band(15, 1.6) || band(30.5, 1.4) || band(34.5, 1.4) || band(44.5, 1.6);
      const post = v > 16 && v < 45 && [-0.8, 0, 0.8].some((c) => Math.abs(u - c) < (c ? 0.055 : 0.075));
      const c = edge ? "#0d2327" : ramp(BRONZE, lit * (y > 46 ? 1.06 : 0.96) + (rail || post ? 0.2 : 0) - (band(16.6, 1) || band(31.9, 0.9) || band(46.1, 1) ? 0.18 : 0), x, y);
      dot(g, 21 + x, y, c);
    }
  }
  // いぼ（上の だん）・まん中の 花（つく ところの しるし）
  for (const u of [-0.62, -0.43, -0.24, 0.24, 0.43, 0.62]) for (const y of [19, 23, 27]) {
    const x = 21 + Math.round(u * half(y));
    dot(g, x, y, "#f3df8a");
    dot(g, x + 1, y, "#c9a548");
    dot(g, x, y + 1, "#b08a38");
    dot(g, x + 1, y + 1, BRONZE[0]);
  }
  stamp(g, ["..yyy..", ".yYyYy.", "yYywyYy", "yywwwyy", "yYywyYy", ".yYyYy.", "..yyy.."], { y: "#e9cb6a", Y: "#a8823a", w: "#fff4c0" }, 18, 36);
  return g;
}
/** かねの まわりの 光の ふち（かねより 2 マス 大きい 形。c は 色） */
export function aura(c: string) {
  const [b, g] = [bell(), grid(47, 57)];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.px[y * b.w + x]) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (i * i + j * j < 6) dot(g, x + 2 + i, y + 2 + j, c);
  return g;
}
/** 木（しゅもく。右の はしが かねに あたる。まいて ある 白い バンダナは、さいごに ともした 色 c に そまる） */
export function log(c = -1) {
  const g = grid(35, 9);
  const cloth = [0.1, 0, 0, 0.06, 0.14, 0.26, 0.38].map((k) => (c < 0 ? mix("#ffffff", "#6f86c4", k * 1.5) : mix(mix(HEX[c], "#ffffff", k < 0.05 ? 0.35 : 0), NAVY, k)));
  for (let y = 0; y < 9; y++)
    for (let x = 0; x < 35; x++) {
      const cap = Math.abs(y - 4) > 2.6 && (x < 1 || x > 33);
      if (cap) continue;
      const ring = x < 5 && Math.hypot((x - 2) * 1.7, y - 4) < 4.6;
      dot(g, x, y, y === 0 || y === 8 || x === 34 || x === 0 ? DEEP : ring ? (Math.round(Math.hypot((x - 2) * 1.7, y - 4)) % 2 ? "#c98f55" : "#f2cd93") : x > 28 ? cloth[y - 1] : ["#e5b57c", "#d79f63", "#c98f55", "#bc824b", "#a87040", "#8f5b36", "#74472f"][y - 1]);
    }
  for (const x of [9, 26]) box(g, x, 1, 2, 7, "#f7e7bd");
  box(g, 28, 1, 1, 7, "#8fa0d2");
  return g;
}
const PAPER = { k: NAVY, w: "#ffffff", l: "#c9d3e6", h: "#f7b9c8", r: "#e2453c" };
/** しろ（c は バンダナの 色。-1 は 白） */
export function shiro(face: string, c: number) {
  const [a, b] = c < 0 ? ["#ffffff", "#c9d3e6"] : [HEX[c], mix(HEX[c], NAVY, 0.28)];
  return stamp(stamp(grid(24, 21), SHIRO, { ...PAPER, c: a, C: b }), FACES[face] ?? FACES.open, PAPER, 12, 9);
}
export const seat = () => stamp(grid(12, 4), SEAT, PAPER);
/** あかり（c：色・-1 は 白い まま） */
export function lamp(c: number, face: string) {
  const [p, q] = c < 0 ? ["#eef3fd", "#c3d0ea"] : [mix(HEX[c], "#ffffff", 0.42), HEX[c]];
  const g = stamp(grid(13, 16), LAMP, { k: NAVY, t: "#8a5a3c", p, q });
  if (c >= 0) for (let y = 4; y < 12; y++) for (let x = 3; x < 10; x++) if (Math.hypot(x - 6, y - 7.5) < 3.4 && y !== 5 && y !== 10) dot(g, x, y, mix(HEX[c], "#fffbe6", 0.74));
  return stamp(g, LAMP_FACES[face] ?? LAMP_FACES.sleep, { k: c < 0 ? "#7d8bb5" : NAVY, r: "#e2453c" }, 2, 6);
}

/** もやもや（62 × 31。c は 色・-1 は はいいろ）。上の 行に 5 文字・下の 行に 6 文字が 入る かたち */
const PUFFS: readonly (readonly [number, number, number])[] = [[10.5, 17.5, 9.5], [14.5, 11.8, 8.6], [27, 10.4, 9.8], [40, 11, 9.2], [48.5, 12, 8.6], [51.5, 18, 9.5], [21, 21.4, 8.8], [33, 21.8, 8.6], [43, 21.2, 8.8]];
export function cloud(c: number) {
  const g = grid(62, 31);
  const [base, hi, lo, edge] = c < 0 ? ["#b3bdd6", "#d6ddee", "#929dbf", "#39457a"] : [mix(HEX[c], "#ffffff", 0.3), mix(HEX[c], "#ffffff", 0.62), HEX[c], NAVY];
  const deep = (x: number, y: number) => Math.max(...PUFFS.map(([a, b, r]) => r - Math.hypot(x - a, (y - b) * 1.04)));
  for (let y = 0; y < 31; y++)
    for (let x = 0; x < 62; x++) {
      const d = deep(x, y);
      if (d <= 0) continue;
      dot(g, x, y, d < 1.15 ? edge : deep(x - 1.6, y - 2.4) < 1.4 ? hi : deep(x + 1.5, y + 3) < 1.2 ? lo : base);
    }
  return g;
}

/* ───── 108 の あかり（まわりの わく）・しろの 星座 ───── */

/** わくの i ばんめの あかりの 場所（左上から 右まわり。上 24・右 30・下 24・左 30） */
export function bulb(i: number): readonly [number, number] {
  const [a, b] = [W / 24, H / 31];
  const k = i % ALL;
  if (k < 24) return [a * (k + 0.5), 3];
  if (k < 54) return [W - 3, b * (k - 24 + 1)];
  if (k < 78) return [W - a * (k - 54 + 0.5), H - 3];
  return [3, H - b * (k - 78 + 1)];
}
const SHAPE = ["....kkkkkkkkk.....", "....k.......k.....", "....k........lk...", "..kkkkkkkkkkkkkk..", ".k..............k.", "k..klllllllllllk..", "k.k.k..........k..", ".k..k.....k..k.k..", "....k.....k..k.k..", "....k..........k..", "....k......kk..k..", "...kk..........kk.", "....k..........k..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......k....k......", "......k....k......", ".....kk....kk....."];
/** しろの 形の 108 この 星（ふちと かげの マス＋まわりの 7 つ。まん中が 0） */
export const FIGURE: readonly (readonly [number, number])[] = (() => {
  const pts: [number, number][] = [];
  SHAPE.forEach((r, y) => [...r].forEach((ch, x) => ch !== "." && pts.push([x - 8.5, y - 8.5])));
  const more = [[-11, -7], [10.5, -9], [12, 1], [-12, 3], [11, 8], [-9, 9], [0, -12]] as const;
  for (const [x, y] of more) if (pts.length < ALL) pts.push([x, y]);
  return pts.slice(0, ALL);
})();
/** 星座の うしろに うっすら 見せる 形（だんごとの 左・右・高さ。まん中が 0） */
export const SHADOW: readonly (readonly [number, number, number])[] = SHAPE.slice(0, 15).map((r, y) => [(y > 3 && y < 8 ? 4 : r.search(/[^.]/)) - 8.5, r.trimEnd().search(/\.*$/) - 1 - 8.5, y - 8.5] as const);
