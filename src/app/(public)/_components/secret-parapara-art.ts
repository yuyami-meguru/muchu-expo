/*
 * パラパラ工房（secret-parapara.tsx）の、絵のデータと道具。v0.46.0。
 * - 1 まいの絵は 160 × 120 マスの「色の番号」（0 白紙・1〜8 バンダナの 8 色・9 くろ）。画面へは 1 マス 1 ピクセルで描いて、CSS で くっきり大きく見せる
 * - コマは 12 まいまで。コマごとに［もどす］の記録（20 回まで）と、かいた線の数（ひみつ「アニメ作家」の数え方）
 * - 記録（その端末の localStorage の muchu-parapara）：{ v: 1, fps, onion, frames: 絵（同じ色のつづきを数でまとめて base64）[], strokes: かいた線の数[] }。
 *   150,000 字に入らないときは、うしろのコマから のこさない（画面で知らせる）。読めない・書けないブラウザでも、その画面のあいだは遊べる
 * - おてほん 3 つ（しろのジャンプ・お花が ひらく・はねる ボール）は、ここで絵を作る
 * - 保存する GIF（2 倍の大きさ。8 色の ふちと「パラパラ工房 ・ エンカレ夢中万博」の字）
 */
import { useSyncExternalStore } from "react";
import { SPRITES } from "@/components/pixel/sprites";
import { encodeGif } from "./secret-parapara-gif";

export const W = 160;
export const H = 120;
const N = W * H;
export const MAX = 12;
export type Fps = 4 | 8 | 12;
/** 0 白紙・1〜8 白いバンダナの 8 色（ドレミファソラシド）・9 くろ */
export const COLORS = ["#ffffff", "#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4", "#1f2547"] as const;
export const NAMES = ["白", "赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク", "くろ"] as const;
export const INK = 9;

/* ───── 画面に描く（色の番号 → ピクセル。うすく：前のコマ） ───── */

/** 色 → ImageData の 1 マス（端末のならびのまま）。mix は白へ まぜる割合 */
function word(hex: string, mix = 0) {
  const v = parseInt(hex.slice(1), 16);
  const b = new Uint8ClampedArray([v >> 16, (v >> 8) & 255, v & 255].map((c) => Math.round(c + (255 - c) * mix)).concat(255));
  return new Uint32Array(b.buffer)[0];
}
const RGBA = COLORS.map((c) => word(c));
const FAINT = COLORS.map((c) => word(c, 0.7));
let img: { data: ImageData; u32: Uint32Array } | null = null;

/** 絵を canvas に（160 × 120。under：うすく見せる前のコマ） */
export function paint(cv: HTMLCanvasElement | null | undefined, px: Uint8Array, under?: Uint8Array | null) {
  const x = cv?.getContext("2d");
  if (!cv || !x) return;
  if (cv.width !== W || cv.height !== H) Object.assign(cv, { width: W, height: H });
  if (!img) {
    const data = new ImageData(W, H);
    img = { data, u32: new Uint32Array(data.data.buffer) };
  }
  const u = img.u32;
  for (let i = 0; i < N; i++) {
    const c = px[i];
    u[i] = c ? RGBA[c] : under && under[i] ? FAINT[under[i]] : RGBA[0];
  }
  x.putImageData(img.data, 0, 0);
}

/* ───── ペン（まるい点を ならべて線に） ───── */

/** まん中 (cx, cy)・さしわたし d の まるい点 */
export function dot(px: Uint8Array, cx: number, cy: number, d: number, c: number) {
  const r2 = (d / 2) ** 2;
  const [x0, x1, y0, y1] = [Math.max(0, Math.floor(cx - d / 2)), Math.min(W - 1, Math.ceil(cx + d / 2)), Math.max(0, Math.floor(cy - d / 2)), Math.min(H - 1, Math.ceil(cy + d / 2))];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r2) px[y * W + x] = c;
  if (cx >= 0 && cy >= 0 && cx < W && cy < H) px[Math.floor(cy) * W + Math.floor(cx)] = c;
}
/** (x0, y0) から (x1, y1) まで（はじめの点は、前に置いてある） */
export function line(px: Uint8Array, x0: number, y0: number, x1: number, y1: number, d: number, c: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 1; i <= n; i++) dot(px, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, d, c);
}
export const blank = (px: Uint8Array) => {
  for (let i = 0; i < N; i++) if (px[i]) return false;
  return true;
};
const same = (a: Uint8Array, b: Uint8Array) => {
  for (let i = 0; i < N; i++) if (a[i] !== b[i]) return false;
  return true;
};

/* ───── 記録の形（同じ色のつづき → 1〜3 バイト → base64） ─────
 * 1 バイトめ：上 4 ビットが色、下 4 ビットが L。L 0〜13：L+1 マス／14：つぎの 1 バイト +15 マス／15：つぎの 2 バイト +271 マス */

export function pack(px: Uint8Array): string {
  const out: number[] = [];
  for (let i = 0; i < N; ) {
    const c = px[i];
    let j = i + 1;
    while (j < N && px[j] === c) j++;
    const n = j - i;
    if (n <= 14) out.push((c << 4) | (n - 1));
    else if (n <= 270) out.push((c << 4) | 14, n - 15);
    else out.push((c << 4) | 15, (n - 271) & 255, (n - 271) >> 8);
    i = j;
  }
  let s = "";
  for (let i = 0; i < out.length; i += 4096) s += String.fromCharCode(...out.slice(i, i + 4096));
  return btoa(s);
}
export function unpack(s: unknown): Uint8Array | null {
  if (typeof s !== "string" || s.length > 40_000) return null;
  try {
    const b = atob(s);
    const px = new Uint8Array(N);
    let i = 0;
    for (let p = 0; p < b.length; ) {
      const t = b.charCodeAt(p++);
      const [c, L] = [t >> 4, t & 15];
      const n = L < 14 ? L + 1 : L === 14 ? 15 + b.charCodeAt(p++) : 271 + b.charCodeAt(p++) + (b.charCodeAt(p++) << 8);
      if (c > 9 || i + n > N || p > b.length) return null;
      px.fill(c, i, i + n);
      i += n;
    }
    return i === N ? px : null;
  } catch {
    return null;
  }
}

/* ───── 作っている絵（その画面のあいだ、ひとつ。記録は少し待ってから まとめて書く） ───── */

export type Frame = { id: number; px: Uint8Array; hist: { px: Uint8Array; n: number }[]; n: number; v: number };
type Doc = { frames: Frame[]; cur: number; fps: Fps; onion: boolean; backup: Frame[] | null; cut: number; nostore: boolean };
export type Snap = { cur: number; fps: Fps; onion: boolean; backup: boolean; cut: number; nostore: boolean; drawn: number; filled: number; frames: { id: number; v: number; blank: boolean; undo: boolean }[] };

const KEY = "muchu-parapara";
const LIMIT = 150_000;
let seq = 0;
export const frameOf = (px: Uint8Array = new Uint8Array(N), n = 0): Frame => ({ id: ++seq, px, hist: [], n, v: 0 });
let doc: Doc | null = null;
let snap: Snap | null = null;
let saveT = 0;
/** 記録に書いていない変化があるか（なにも かいていない人の記録は作らない） */
let unsaved = false;
const subs = new Set<() => void>();

function load(): Doc {
  const d: Doc = { frames: [frameOf()], cur: 0, fps: 8, onion: true, backup: null, cut: 0, nostore: false };
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { v?: unknown; fps?: unknown; onion?: unknown; frames?: unknown; strokes?: unknown } | null;
    if (!o || typeof o !== "object" || o.v !== 1) return d;
    const frames = (Array.isArray(o.frames) ? o.frames.slice(0, MAX) : []).flatMap((s, i) => {
      const px = unpack(s);
      const n = Array.isArray(o.strokes) ? Number(o.strokes[i]) : 0;
      return px ? [frameOf(px, Number.isInteger(n) && n > 0 ? Math.min(n, 99) : 0)] : [];
    });
    return { ...d, frames: frames.length ? frames : d.frames, fps: o.fps === 4 || o.fps === 12 ? o.fps : 8, onion: o.onion !== false };
  } catch {
    return d;
  }
}
/** いまの絵（はじめて使うときに、記録から読む） */
export function getDoc(): Doc {
  doc ??= load();
  return doc;
}
/** ひみつ「アニメ作家」の数え方：線を 3 本いじょう かいて、前のコマと ちがう絵のコマ */
const drawnOf = (fs: Frame[]) => fs.filter((f, i) => f.n >= 3 && !blank(f.px) && (i === 0 || !same(f.px, fs[i - 1].px))).length;
function mkSnap(d: Doc): Snap {
  const frames = d.frames.map((f) => ({ id: f.id, v: f.v, blank: blank(f.px), undo: f.hist.length > 0 }));
  return { cur: d.cur, fps: d.fps, onion: d.onion, backup: !!d.backup, cut: d.cut, nostore: d.nostore, drawn: drawnOf(d.frames), filled: frames.filter((f) => !f.blank).length, frames };
}
export const getSnap = () => (snap ??= mkSnap(getDoc()));
function subscribe(f: () => void) {
  subs.add(f);
  return () => void subs.delete(f);
}
const NONE: Snap = { cur: 0, fps: 8, onion: true, backup: false, cut: 0, nostore: false, drawn: 0, filled: 0, frames: [] };
export const useDoc = () => useSyncExternalStore(subscribe, getSnap, () => NONE);

/** 絵をかえたあと：画面に知らせて、少しあとで記録に書く */
export function changed(save = true) {
  snap = mkSnap(getDoc());
  for (const f of subs) f();
  if (!save) return;
  unsaved = true;
  window.clearTimeout(saveT);
  saveT = window.setTimeout(saveNow, 600);
}
/** 記録に書く（入りきらないときは、うしろのコマを のこさない） */
export function saveNow() {
  window.clearTimeout(saveT);
  saveT = 0;
  const d = doc;
  if (!d || !unsaved) return;
  unsaved = false;
  const frames = d.frames.map((f) => pack(f.px));
  const strokes = d.frames.map((f) => f.n);
  let [keep, ok] = [frames.length, false];
  while (keep > 0 && !ok) {
    const json = JSON.stringify({ v: 1, fps: d.fps, onion: d.onion, frames: frames.slice(0, keep), strokes: strokes.slice(0, keep) });
    try {
      if (json.length <= LIMIT) window.localStorage.setItem(KEY, json);
      ok = json.length <= LIMIT;
    } catch {
      /* いっぱい（または書けない）：コマを へらして もう一度 */
    }
    if (!ok) keep--;
  }
  const [cut, nostore] = [ok ? frames.length - keep : 0, !ok];
  if (cut !== d.cut || nostore !== d.nostore) {
    Object.assign(d, { cut, nostore });
    changed(false);
  }
}

/** 確かめる用：記録の字数 */
export const storedSize = () => {
  try {
    return window.localStorage.getItem(KEY)?.length ?? 0;
  } catch {
    return -1;
  }
};

/* ───── おてほん（コードで描く 8 まい） ───── */

type Px = Uint8Array;
function fill(px: Px, test: (x: number, y: number) => boolean, c: number, bb: number[] = [0, 0, W - 1, H - 1]) {
  for (let y = Math.max(0, Math.floor(bb[1])); y <= Math.min(H - 1, Math.ceil(bb[3])); y++)
    for (let x = Math.max(0, Math.floor(bb[0])); x <= Math.min(W - 1, Math.ceil(bb[2])); x++) if (test(x + 0.5, y + 0.5)) px[y * W + x] = c;
}
/** だ円（a：かたむき）。edge があれば、そのはばで くろのふち */
function oval(px: Px, cx: number, cy: number, rx: number, ry: number, c: number, a = 0, edge = 0) {
  const [co, si] = [Math.cos(a), Math.sin(a)];
  const m = Math.max(rx, ry) + edge + 1;
  const ins = (e: number) => (x: number, y: number) => (((x - cx) * co + (y - cy) * si) / (rx + e)) ** 2 + ((-(x - cx) * si + (y - cy) * co) / (ry + e)) ** 2 <= 1;
  if (edge) fill(px, ins(edge), INK, [cx - m, cy - m, cx + m, cy + m]);
  fill(px, ins(0), c, [cx - m, cy - m, cx + m, cy + m]);
}
/** ドット絵（SPRITES）を sx × sy 倍で。左上が (x, y)。足の下が base */
function sprite(px: Px, rows: readonly string[], x: number, y: number, sx: number, sy: number, map: Record<string, number>) {
  rows.forEach((row, j) => [...row].forEach((ch, i) => ch in map && fill(px, () => true, map[ch], [x + i * sx, y + j * sy, x + (i + 1) * sx - 1, y + (j + 1) * sy - 1])));
}
function sparkle(px: Px, x: number, y: number, c: number) {
  for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2]]) dot(px, x + dx, y + dy, 1, Math.abs(dx) + Math.abs(dy) > 1 ? c : INK);
}
const ground = (px: Px, y: number) => line(px, 6, y, W - 6, y, 2, INK);

export const EXAMPLES = [
  {
    name: "しろの ジャンプ",
    make: (): Px[] =>
      [0, 10, 24, 34, 38, 34, 24, 10].map((h, k) => {
        const px = new Uint8Array(N);
        ground(px, 108);
        for (const gx of [22, 34, 124, 138]) [-2, 0, 2].forEach((d) => line(px, gx, 107, gx + d, 102, 1, 4));
        // かげ（高いほど小さく）
        oval(px, 80, 110, 19 - h / 4, 2.2, 5);
        // しろ（ふみこみで、つぶれる）
        const [sx, sy] = k === 0 ? [3.3, 2.5] : k === 1 || k === 7 ? [2.8, 3.25] : [3, 3];
        sprite(px, SPRITES.shiro, Math.round(80 - 9 * sx), Math.round(107 - h - 18 * sy), sx, sy, { k: INK, l: 5, w: 0 });
        if (h > 30) [[44, 34, 3], [118, 28, 8], [128, 56, 2]].forEach(([x, y, c]) => sparkle(px, x, y, c));
        // 上がるときは足の下に、落ちるときは頭の上に、すじ
        if (k === 2 || k === 6) [-12, 0, 12].forEach((d) => line(px, 80 + d, k === 2 ? 112 - h : 42 - h, 80 + d, k === 2 ? 120 - h : 48 - h, 1, INK));
        return px;
      }),
  },
  {
    name: "お花が ひらく",
    make: (): Px[] =>
      [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const px = new Uint8Array(N);
        ground(px, 112);
        const top = 112 - Math.min(1, (k + 1) / 3) * 58;
        line(px, 80, 111, 80, top, 3, 4);
        if (k >= 1) [[-1, 0.7], [1, 0.45]].forEach(([s, t]) => oval(px, 80 + s * 9, 112 - (112 - top) * t, 8, 3.5, 4, s * -0.5, 1));
        const open = Math.max(0, (k - 2) / 4);
        if (k < 3) oval(px, 80, top - 5, 5 + k, 8 + k, 4, 0, 1);
        else {
          // 8 色の花びら（バンダナの色の じゅんに）
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 - Math.PI / 2 + (k === 7 ? 0.08 : 0);
            const r = 7 + 12 * Math.min(1, open);
            oval(px, 80 + Math.cos(a) * r, top + Math.sin(a) * r, 4 + 7 * Math.min(1, open), 3 + 3 * Math.min(1, open), 1 + i, a, 1);
          }
          oval(px, 80, top, 6, 6, 3, 0, 1.5);
          if (k >= 6) [[44, 30, 8], [118, 26, 2], [124, 62, 6]].forEach(([x, y, c]) => sparkle(px, x, y, c));
        }
        return px;
      }),
  },
  {
    name: "はねる ボール",
    make: (): Px[] =>
      [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const px = new Uint8Array(N);
        ground(px, 110);
        const t = k / 8;
        const h = 4 * 62 * t * (1 - t);
        const [rx, ry] = k === 0 ? [16, 9] : k === 1 || k === 7 ? [11, 14] : [12.5, 12.5];
        oval(px, 80, 112, 18 - h / 6, 2.4, 7);
        const cy = 109 - ry - h - 1;
        oval(px, 80, cy, rx, ry, 1, 0, 1.6);
        oval(px, 80 - rx * 0.38, cy - ry * 0.4, rx * 0.22, ry * 0.18, 0, -0.6);
        line(px, 80 - rx + 2, cy + 1, 80 + rx - 2, cy + 1, 2, 8);
        if (k === 0) [-1, 1].forEach((s) => [0, 6].forEach((d) => line(px, 80 + s * (22 + d), 106 - d / 2, 80 + s * (27 + d), 102 - d / 2, 1, INK)));
        return px;
      }),
  },
] as const;

/* ───── 保存する GIF（2 倍。8 色のふちと、下に字） ───── */

const S = 2;
const B = 8;
const CAP = 24;
export const GW = W * S + B * 2;
export const GH = H * S + B * 2 + CAP;

/** ふちと字（どのコマも同じ所）。字は canvas に描いて、こい所を くろに */
function frameLayer(font: string) {
  const px = new Uint8Array(GW * GH);
  const sq = (k: number, X: number, Y: number) => {
    for (let y = Y; y < Math.min(GH, Y + B); y++) px.fill(1 + (k % 8), y * GW + X, y * GW + Math.min(GW, X + B));
  };
  for (let i = 0; i * B < GW; i++) [[i, 0], [i + 4, GH - B]].forEach(([k, Y]) => sq(k, i * B, Y));
  for (let j = 1; (j + 1) * B <= GH; j++) [[j + 2, 0], [j + 6, GW - B]].forEach(([k, X]) => sq(k, X, j * B));
  const cv = Object.assign(document.createElement("canvas"), { width: GW - B * 2, height: CAP });
  const x = cv.getContext("2d", { willReadFrequently: true });
  if (x) {
    x.fillStyle = "#fff";
    x.fillRect(0, 0, cv.width, CAP);
    Object.assign(x, { fillStyle: "#000", font: `16px ${font}`, textAlign: "center", textBaseline: "middle" });
    x.fillText("パラパラ工房 ・ エンカレ夢中万博", cv.width / 2, CAP / 2 + 1, cv.width - 8);
    const d = x.getImageData(0, 0, cv.width, CAP).data;
    for (let y = 0; y < CAP; y++) for (let i = 0; i < cv.width; i++) if (d[(y * cv.width + i) * 4] < 128) px[(B + H * S + y) * GW + B + i] = INK;
  }
  Object.assign(cv, { width: 0, height: 0 });
  return px;
}

/** うごく GIF（くりかえし。1 まいの時間は 1/fps 秒） */
export function makeGif(frames: readonly Uint8Array[], fps: Fps, font: string): Uint8Array<ArrayBuffer> {
  const base = frameLayer(font);
  const pal = COLORS.map((c) => parseInt(c.slice(1), 16));
  const out = frames.map((f) => {
    const px = base.slice();
    for (let y = 0; y < H * S; y++) for (let x = 0; x < W * S; x++) px[(B + y) * GW + B + x] = f[Math.floor(y / S) * W + Math.floor(x / S)];
    return { px, delay: 100 / fps };
  });
  return encodeGif(GW, GH, pal, out);
}
