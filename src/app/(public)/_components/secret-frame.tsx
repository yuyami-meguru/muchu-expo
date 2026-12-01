"use client";

/*
 * あの日のフォトフレーム（ひみつのホーム。v0.39.0。2026-12-01 ユーザー「9 周目も足す」）。
 * 自分の写真に、ドット絵のふち・ことば・シールをつけて、画像で保存する。写真がなくても遊べる（空と雲・白紙・8 色のしま）。
 * - 写真は、この画面の中（ブラウザのメモリ）だけで使う。どこにも送らない・残さない（fetch・localStorage・IndexedDB は使わない）。
 *   読みこんだら、長い辺を 2048px までに小さくした絵（canvas）にして持つ。読みこみに使った URL は、すぐ片付ける。
 *   写真を替えた・はずした・ページを離れたときは、その絵も片付ける
 * - 形：たて（1080×1350）・しかく（1080×1080）
 * - ふち：パンフの空・白いバンダナ・8 色のふち・アルバム・夜のステージ（どれにも「エンカレ夢中万博 2026.11.28」）
 * - ことば：決まったものから選ぶ（自由に書く欄は作らない）
 * - シール：ドット絵（sprites.tsx）。バンダナは白と 8 色。押すとはる・指で動かす・大きさ・むき・消す。
 *   キーボードでも（はったシールのボタンで、矢印で動かす・＋と−で大きさ・Delete で消す）
 * - 写真：見本の上を指で引くと動く・2 本の指で広げると大きくなる。大きさのつまみ・動かすボタンでも
 * - 見本（画面）と保存する画像は、同じ描き方（drawScene）。見本は、画面の幅に合わせた細かさで描く（ドット絵は 1 マスずつくっきり）
 * - 保存：白紙のキャンバスと同じ流れ（スマホは共有 → だめなら大きく見せて長押し。パソコンはファイルで保存）。
 *   はじめて保存したら、ひみつ「思い出のフレーム」
 */
import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels, Sprite, SPRITES, type SpriteName } from "@/components/pixel/sprites";
import { SCALE } from "./opening/util";
import { playNote } from "./secret-sound";
import { getSaved, primeAudio, unlock } from "./secret-store";
import "../secret-frame.css";

/* ───── 決まりごと ───── */

/** 保存する画像の幅（高さは形で変わる） */
const W = 1080;
/** 読みこんだ写真の、長い辺の上限 */
const MAX_SIDE = 2048;
/** 見本を描く細かさの上限（画面の画素。これより大きい画面では、少し引きのばして見せる） */
const MAX_PREVIEW = 1440;
/** 写真の大きさ（1＝ふちの窓いっぱい） */
const ZMAX = 4;
/** シールの大きさの段（0 がはじめ。1 段で 1.25 倍） */
const LV_MIN = -3;
const LV_MAX = 5;
const MAX_STICKERS = 40;
const FILE = "muchu-frame.png";
const TITLE = "エンカレ夢中万博";
const DAY = "2026.11.28";
const EVENT_TEXT = `${TITLE} ${DAY}`;
/** 写真が読めなかったとき（HEIC など。まとまりごとに折る） */
const LOAD_ERR = ["この写真は読みこめませんでした。", "ほかの写真（JPEG や PNG）を", "えらんでください。"];
const PRIVACY = ["写真は、この画面の中だけで使います", "（どこにも送りません）。", "人が写っている写真は、", "写っている人に聞いてから", "使いましょう。"];

const NAVY = "#1f2547";
const INK2 = "#434a74";
const INK3 = "#565d86";
const PAPER = "#fbfaf6";
const SKY = "#bfe4fb";
const GOLD = "#f7d03a";
const GREEN = "#5fbe85";
const GREEN_DARK = "#2f8f57";
const GREEN_EDGE = "#276b45";
const PURPLE = "#4c3ec9";
/** 白いバンダナの 8 色（ドレミファソラシド） */
const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const COLOR_NAMES = ["赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"] as const;
/** 8 色を白に混ぜた、やさしい色（うしろの絵の「8 色のしま」） */
const PASTEL = DYES.map((c) => mix(c, "#ffffff", 0.55));
/** ドット絵の色（sprites.tsx の PAL と同じ。c は布の色で、その都度きめる） */
const PAL: Record<string, string> = {
  k: NAVY,
  w: "#ffffff",
  l: "#c9d3e6",
  m: "#8a93ab",
  d: "#3b3f4f",
  g: GREEN,
  G: GREEN_DARK,
  o: "#f39a2b",
  O: "#c76a12",
  r: "#e2453c",
  y: GOLD,
  b: "#3b5cc4",
  B: "#25398a",
  t: "#c99a52",
  T: "#8a5a22",
  p: "#8e7cf0",
  s: "#7fd0f5",
};

type Shape = "tate" | "square";
type FrameId = "pamph" | "bandana" | "rainbow" | "instant" | "night";
type BgId = "sky" | "paper" | "stripe";
type Tab = "frame" | "words" | "stickers" | "photo";
type Rows = readonly string[];
type Rect = { x: number; y: number; w: number; h: number };
/** 写真の見せ方（z：大きさ・ox/oy：ふちの窓のまん中からのずれ。窓の幅・高さを 1 とした数） */
type View = { z: number; ox: number; oy: number };
type Photo = { cv: HTMLCanvasElement; w: number; h: number };
/** はったシール（fx/fy：画像の中のまん中の位置 0〜1・lv：大きさの段・tint：バンダナの色 -1 は白） */
type Sticker = { id: number; kind: SpriteName; tint: number; fx: number; fy: number; lv: number; flip: boolean };
type Scene = { frame: FrameId; shape: Shape; photo: Photo | null; view: View; bg: BgId; caption: number; stickers: readonly Sticker[] };
type Caption = { label: string; text: string; br?: readonly string[] };
type Kind = { kind: SpriteName; tint: number; name: string };

const V0: View = { z: 1, ox: 0, oy: 0 };

const FRAMES: { id: FrameId; name: string }[] = [
  { id: "pamph", name: "パンフの空" },
  { id: "bandana", name: "白いバンダナ" },
  { id: "rainbow", name: "8\u00a0色のふち" },
  { id: "instant", name: "アルバム" },
  { id: "night", name: "夜のステージ" },
];
const SHAPES: { id: Shape; name: string }[] = [
  { id: "tate", name: "たて" },
  { id: "square", name: "しかく" },
];
const BGS: { id: BgId; name: string }[] = [
  { id: "sky", name: "空と雲" },
  { id: "paper", name: "白紙" },
  { id: "stripe", name: "8\u00a0色のしま" },
];
/** ことば（決まったものだけ。br は 2 行にするときの切れ目） */
const CAPTIONS: Caption[] = [
  { label: "（なし）", text: "" },
  { label: "夢中をありがとう", text: "夢中をありがとう" },
  { label: "楽しかった！", text: "楽しかった！" },
  { label: "また会おうね", text: "また会おうね" },
  { label: "同じ白から、それぞれの色へ。", text: "同じ白から、それぞれの色へ。", br: ["同じ白から、", "それぞれの色へ。"] },
  { label: "白紙のページに、新しい物語が奏でられる。", text: "白紙のページに、新しい物語が奏でられる。", br: ["白紙のページに、", "新しい物語が奏でられる。"] },
  { label: "わたしの夢中、見つけた！", text: "わたしの夢中、見つけた！", br: ["わたしの夢中、", "見つけた！"] },
  { label: "ずっと、わすれないよ", text: "ずっと、わすれないよ", br: ["ずっと、", "わすれないよ"] },
];
/** シールの箱（バンダナは白と 8 色。ほかは sprites.tsx の小物） */
const TRAY: Kind[] = [
  { kind: "bandana", tint: -1, name: "白いバンダナ" },
  ...DYES.map((_, i) => ({ kind: "bandana" as const, tint: i, name: `${COLOR_NAMES[i]}のバンダナ` })),
  { kind: "shiro", tint: -1, name: "しろ" },
  { kind: "sparkle", tint: -1, name: "きらきら" },
  { kind: "crown", tint: -1, name: "王冠" },
  { kind: "note", tint: -1, name: "音符" },
  { kind: "trophy", tint: -1, name: "トロフィー" },
  { kind: "mic", tint: -1, name: "マイク" },
  { kind: "guitar", tint: -1, name: "ギター" },
  { kind: "camera", tint: -1, name: "カメラ" },
  { kind: "paint", tint: -1, name: "絵の具のパレット" },
  { kind: "tree", tint: -1, name: "ツリー" },
  { kind: "cube", tint: -1, name: "キューブ" },
  { kind: "ball", tint: -1, name: "ボール" },
  { kind: "sneaker", tint: -1, name: "くつ" },
  { kind: "skate", tint: -1, name: "スケートボード" },
  { kind: "controller", tint: -1, name: "ゲームのコントローラー" },
];
/**
 * 新しいシールを置く場所（ふちの窓の中。はった数で順に）。写真の上のまん中は顔のことが多いので、下のすみから。
 * 下のほうは、スマホでシールの箱を見ているときにも見えやすい
 */
const SPOTS: readonly (readonly [number, number])[] = [
  [0.22, 0.78],
  [0.78, 0.78],
  [0.22, 0.22],
  [0.78, 0.22],
  [0.5, 0.84],
  [0.5, 0.16],
  [0.16, 0.5],
  [0.84, 0.5],
  [0.5, 0.5],
];
/** はじめの見本（写真なし・パンフの空・シール 4 まい） */
const TEASER: Scene = {
  frame: "pamph",
  shape: "tate",
  photo: null,
  view: V0,
  bg: "sky",
  caption: 1,
  stickers: [
    { id: -1, kind: "bandana", tint: -1, fx: 0.22, fy: 0.6, lv: -1, flip: false },
    { id: -2, kind: "shiro", tint: -1, fx: 0.53, fy: 0.68, lv: 1, flip: false },
    { id: -3, kind: "sparkle", tint: -1, fx: 0.8, fy: 0.37, lv: -1, flip: false },
    { id: -4, kind: "bandana", tint: 0, fx: 0.82, fy: 0.63, lv: -2, flip: false },
  ],
};
/** 字を読みこむとき、まとめて頼む字（日本語の字は、字ごとのファイルに分かれている） */
const ALL_TEXT = [EVENT_TEXT, ...CAPTIONS.map((c) => c.text)].join("");

/* ───── 小さな道具 ───── */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** 2 つの色を混ぜる（#rrggbb。t は b の割合） */
function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
/** 決まった乱数（0〜1。同じ n なら同じ数。夜空の星の場所） */
function hash(n: number) {
  let h = Math.imul(n ^ 0x9e3779b9, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
const rowsW = (rows: Rows) => Math.max(...rows.map((r) => r.length));
const flipRows = (rows: Rows): Rows => rows.map((r) => [...r].reverse().join(""));
const tintOf = (t: number) => (t < 0 ? "#ffffff" : DYES[t]);
const nameOf = (s: Pick<Sticker, "kind" | "tint">) => TRAY.find((k) => k.kind === s.kind && k.tint === s.tint)?.name ?? "シール";
/** シールの 1 マスの大きさ（保存する画像の画素。長い辺がだいたい 168px × 1.25^段） */
function cellOf(kind: SpriteName, lv: number) {
  const rows = SPRITES[kind];
  return Math.max(2, Math.round((168 * 1.25 ** lv) / Math.max(rowsW(rows), rows.length)));
}
/** シールの場所（保存する画像の画素。左上と大きさ） */
function stickerBox(s: Sticker, H: number) {
  const rows = SPRITES[s.kind];
  const cell = cellOf(s.kind, s.lv);
  const w = rowsW(rows) * cell;
  const h = rows.length * cell;
  return { x: Math.round(s.fx * W - w / 2), y: Math.round(s.fy * H - h / 2), w, h, cell };
}

/* ───── 写真 ───── */

/** 写真を読みこんで、長い辺 2048px までの絵にする（向きは写真の情報どおり）。読めなければ例外 */
async function readPhoto(file: File): Promise<Photo> {
  let bmp: ImageBitmap | null = null;
  let url = "";
  try {
    let src: CanvasImageSource;
    let w0 = 0;
    let h0 = 0;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      src = bmp;
      w0 = bmp.width;
      h0 = bmp.height;
    } catch {
      // createImageBitmap が使えない・読めないブラウザは、<img> で読む
      url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((ok, ng) => {
        img.onload = () => ok();
        img.onerror = () => ng(new Error("decode"));
        img.src = url;
      });
      src = img;
      w0 = img.naturalWidth;
      h0 = img.naturalHeight;
    }
    if (!w0 || !h0) throw new Error("empty");
    const s = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * s));
    const h = Math.max(1, Math.round(h0 * s));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const x = cv.getContext("2d");
    if (!x) throw new Error("no canvas");
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "high";
    x.drawImage(src, 0, 0, w, h);
    return { cv, w, h };
  } finally {
    bmp?.close();
    if (url) URL.revokeObjectURL(url);
  }
}

/** 写真の絵を片付ける（メモリを返す） */
function releasePhoto(p: Photo) {
  p.cv.width = 0;
  p.cv.height = 0;
}

/** 写真を、ふちの窓いっぱい（z 倍）に置いた場所。すき間ができないよう、ずれは窓の中に収める */
function photoRect(win: Rect, ph: { w: number; h: number }, v: View): Rect {
  const sc = Math.max(win.w / ph.w, win.h / ph.h) * clamp(v.z, 1, ZMAX);
  const dw = ph.w * sc;
  const dh = ph.h * sc;
  const mx = Math.max(0, (dw - win.w) / 2);
  const my = Math.max(0, (dh - win.h) / 2);
  const cx = win.x + win.w / 2 + clamp(v.ox * win.w, -mx, mx);
  const cy = win.y + win.h / 2 + clamp(v.oy * win.h, -my, my);
  return { x: cx - dw / 2, y: cy - dh / 2, w: dw, h: dh };
}
/** 見せ方を、すき間ができない所に収める */
function clampView(v: View, ph: { w: number; h: number }, win: Rect): View {
  const z = clamp(v.z, 1, ZMAX);
  const sc = Math.max(win.w / ph.w, win.h / ph.h) * z;
  const mx = Math.max(0, (ph.w * sc - win.w) / 2) / win.w;
  const my = Math.max(0, (ph.h * sc - win.h) / 2) / win.h;
  return { z, ox: clamp(v.ox, -mx, mx), oy: clamp(v.oy, -my, my) };
}

/* ───── 描く道具（見本も、保存する画像も、これで描く） ───── */

/** ドット絵を 1 マス＝1 画素の小さな絵にしておく（色ごとに 1 回だけ作る。描くときは、くっきりのまま広げる） */
const sprCache = new Map<string, HTMLCanvasElement>();
const rowsKey = new WeakMap<Rows, number>();
let rowsSeq = 0;
function spriteCanvas(rows: Rows, cloth: string) {
  let rk = rowsKey.get(rows);
  if (rk === undefined) {
    rk = ++rowsSeq;
    rowsKey.set(rows, rk);
  }
  const key = `${rk}:${cloth}`;
  const hit = sprCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = rowsW(rows);
  c.height = rows.length;
  const g = c.getContext("2d");
  if (g)
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        const col = ch === "c" ? cloth : PAL[ch];
        if (ch === "." || !col) continue;
        g.fillStyle = col;
        g.fillRect(i, y, 1, 1);
      }
    });
  sprCache.set(key, c);
  return c;
}

/**
 * 描く道具。座標は保存する画像の画素（幅 1080）で書き、k 倍して描く。
 * 四角の端は画面の画素にそろえる（となり合う四角のあいだに、すき間の線が出ないように）
 */
function painter(x: CanvasRenderingContext2D, k: number, font: string) {
  const X = (v: number) => Math.round(v * k);
  const rect = (l: number, t: number, w: number, h: number, c: string) => {
    const x0 = X(l);
    const y0 = X(t);
    const w1 = X(l + w) - x0;
    const h1 = X(t + h) - y0;
    if (w1 <= 0 || h1 <= 0) return;
    x.fillStyle = c;
    x.fillRect(x0, y0, w1, h1);
  };
  return {
    rect,
    /** r のまわり（外側）に、太さ t の線 */
    ring(r: Rect, t: number, c: string) {
      rect(r.x - t, r.y - t, r.w + t * 2, t, c);
      rect(r.x - t, r.y + r.h, r.w + t * 2, t, c);
      rect(r.x - t, r.y, t, r.h, c);
      rect(r.x + r.w, r.y, t, r.h, c);
    },
    /** ドット絵（cell は 1 マスの大きさ。cloth は布の色） */
    sprite(rows: Rows, l: number, t: number, cell: number, cloth = "#ffffff", flip = false) {
      const sc = spriteCanvas(rows, cloth);
      const x0 = X(l);
      const y0 = X(t);
      const w = X(l + sc.width * cell) - x0;
      const h = X(t + sc.height * cell) - y0;
      if (w <= 0 || h <= 0) return;
      x.imageSmoothingEnabled = false;
      if (flip) {
        x.save();
        x.translate(x0 + w, y0);
        x.scale(-1, 1);
        x.drawImage(sc, 0, 0, w, h);
        x.restore();
      } else x.drawImage(sc, x0, y0, w, h);
    },
    /** 字（cx, cy は字のまん中。align が left・right のときは、その端） */
    text(s: string, cx: number, cy: number, size: number, c: string, align: CanvasTextAlign = "center") {
      x.font = `${size * k}px ${font}`;
      x.textAlign = align;
      x.textBaseline = "middle";
      x.fillStyle = c;
      x.fillText(s, cx * k, cy * k);
    },
    /** 字の幅（いつも保存する大きさで測る。見本でも、保存する画像と同じ折り方・大きさになるように） */
    measure(s: string, size: number) {
      x.font = `${size}px ${font}`;
      return x.measureText(s).width;
    },
    /** r の中だけに描く */
    clip(r: Rect, fn: () => void) {
      x.save();
      x.beginPath();
      const x0 = X(r.x);
      const y0 = X(r.y);
      x.rect(x0, y0, X(r.x + r.w) - x0, X(r.y + r.h) - y0);
      x.clip();
      fn();
      x.restore();
    },
    /** 写真（なめらかに縮める） */
    image(src: CanvasImageSource, r: Rect) {
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = "high";
      x.drawImage(src, r.x * k, r.y * k, r.w * k, r.h * k);
    },
  };
}
type Painter = ReturnType<typeof painter>;

/* ───── ドット絵（ふちとうしろの絵の飾り） ───── */

const CLOUD: Rows = [
  "......wwww......",
  "....wwwwwwww....",
  "...wwwwwwwwwww..",
  ".wwwwwwwwwwwwwww",
  "wwwwwwwwwwwwwwww",
  "wwwwwwwwwwwwwwww",
  ".llllllllllllll.",
];
const CLOUD_S: Rows = ["...www....", ".wwwwwww..", "wwwwwwwwww", "wwwwwwwwww", ".llllllll."];
/** 三角の旗（c＝旗の色） */
const FLAG: Rows = ["kkkkkkkkk", "kccccccck", ".kccccck.", ".kccccck.", "..kccck..", "..kccck..", "...kck...", "....k...."];
/** 小さな花（c＝花の色） */
const FLOWER: Rows = [".c.c.", "ccycc", ".ccc.", "..G..", "..G.."];
/** 電球（c＝光の色） */
const BULB: Rows = ["..cccc..", ".cccccc.", "ccwwcccc", "ccwccccc", "cccccccc", "cccccccc", ".cccccc.", "..cccc.."];

/* ───── 画面のボタンの小さな絵（c＝字の色。暗い画面でも見える） ───── */

const I_PLUS: Rows = ["...cc...", "...cc...", "...cc...", "cccccccc", "cccccccc", "...cc...", "...cc...", "...cc..."];
const I_MINUS: Rows = ["........", "........", "........", "cccccccc", "cccccccc", "........", "........", "........"];
const I_FLIP: Rows = ["..c...c..", ".cc...cc.", "ccccccccc", ".cc...cc.", "..c...c.."];
const I_TRASH: Rows = ["..cccc..", "cccccccc", "........", ".cccccc.", ".c.cc.c.", ".c.cc.c.", ".c.cc.c.", ".c.cc.c.", ".cccccc."];
const I_UP: Rows = ["...c...", "..ccc..", ".ccccc.", "ccccccc", "..ccc..", "..ccc..", "..ccc.."];
const I_DOWN: Rows = [...I_UP].reverse();
const I_LEFT: Rows = ["...c...", "..cc...", ".cccccc", "ccccccc", ".cccccc", "..cc...", "...c..."];
const I_RIGHT: Rows = flipRows(I_LEFT);
const I_CENTER: Rows = ["..ccc..", ".c...c.", "c..c..c", "c.ccc.c", "c..c..c", ".c...c.", "..ccc.."];
/** ふちの札の絵（8 色のふちの額） */
const I_FRAME: Rows = ["kkkkkkkkk", "kroygsbpk", "kpwwwwwrk", "kbwwwwwok", "kswwwwwyk", "kgwwwwwgk", "kywwwwwsk", "kobsgyrpk", "kkkkkkkkk"];

/* ───── ふちの形（写真の窓の場所） ───── */

type Lay = { H: number; win: Rect };
function layoutOf(frame: FrameId, shape: Shape): Lay {
  const H = shape === "tate" ? 1350 : 1080;
  const sq = shape === "square";
  const box = (l: number, t: number, b: number): Lay => ({ H, win: { x: l, y: t, w: W - l * 2, h: H - t - b } });
  switch (frame) {
    case "pamph":
      return box(56, 176, sq ? 136 : 168);
    case "bandana":
      return box(78, 78, sq ? 176 : 206);
    case "rainbow":
      return box(64, 64, (sq ? 130 : 150) + 10 + 64);
    case "instant":
      return box(64, 64, sq ? 250 : 320);
    default:
      return box(92, 92, sq ? 196 : 226);
  }
}

/* ───── 字の置き方 ───── */

const LH = 1.25;
/** 1 行に入る大きさ（size より大きくしない） */
function fitSize(p: Painter, s: string, maxW: number, size: number) {
  const w = p.measure(s, size);
  return w <= maxW ? size : Math.max(10, Math.floor((size * maxW) / w));
}
/** ことばを、幅 maxW・高さ maxH に入れる（1 行で入らなければ 2 行に。それでもだめなら小さく） */
function fitCaption(p: Painter, cap: Caption, maxW: number, maxH: number, size: number) {
  const one = Math.min(fitSize(p, cap.text, maxW, size), Math.floor(maxH / LH));
  if (!cap.br || one >= size * 0.86) return { lines: [cap.text], size: one };
  const wide = cap.br.reduce((a, l) => (p.measure(l, size) > p.measure(a, size) ? l : a), cap.br[0]);
  const two = Math.min(fitSize(p, wide, maxW, size), Math.floor(maxH / (LH * cap.br.length)));
  return two > one ? { lines: [...cap.br], size: two } : { lines: [cap.text], size: one };
}
/** ことばだけを、a のまん中に */
function drawCaption(p: Painter, a: Rect, cap: Caption, color: string, size: number) {
  const fit = fitCaption(p, cap, a.w, a.h, size);
  const lh = fit.size * LH;
  const top = a.y + (a.h - lh * fit.lines.length) / 2;
  fit.lines.forEach((l, i) => p.text(l, a.x + a.w / 2, top + lh * (i + 0.5), fit.size, color));
}
/** 下の段：ことば（あれば）と「エンカレ夢中万博 2026.11.28」 */
function bottomText(
  p: Painter,
  a: Rect,
  cap: Caption,
  st: { cap: string; ev: string; capSize: number; evSize: number; evBig: number; side?: (y: number, w: number) => void },
) {
  const cx = a.x + a.w / 2;
  if (!cap.text) {
    const size = fitSize(p, EVENT_TEXT, a.w - (st.side ? 150 : 0), st.evBig);
    p.text(EVENT_TEXT, cx, a.y + a.h / 2, size, st.ev);
    st.side?.(a.y + a.h / 2, p.measure(EVENT_TEXT, size));
    return;
  }
  const gap = 12;
  const evSize = fitSize(p, EVENT_TEXT, a.w, st.evSize);
  const evH = evSize * LH;
  const fit = fitCaption(p, cap, a.w, a.h - evH - gap, st.capSize);
  const lh = fit.size * LH;
  const block = lh * fit.lines.length + gap + evH;
  const top = a.y + (a.h - block) / 2;
  fit.lines.forEach((l, i) => p.text(l, cx, top + lh * (i + 0.5), fit.size, st.cap));
  p.text(EVENT_TEXT, cx, top + lh * fit.lines.length + gap + evH / 2, evSize, st.ev);
}
/** きらきらを、字の左右に（字のまん中 y・字の幅 w） */
const sparkles = (p: Painter, y: number, w: number, cell = 5) => {
  const s = 9 * cell;
  p.sprite(SPRITES.sparkle, Math.round(W / 2 - w / 2 - 28 - s), Math.round(y - s / 2), cell);
  p.sprite(SPRITES.sparkle, Math.round(W / 2 + w / 2 + 28), Math.round(y - s / 2), cell);
};

/* ───── ふち（base：写真の下に描く・over：写真の上に描く） ───── */

/** 点線の四角（バンダナの内側の点線のように） */
function stitch(p: Painter, r: Rect, c: string, t = 6, seg = 18, gap = 12) {
  for (let x = r.x; x < r.x + r.w; x += seg + gap) {
    const w = Math.min(seg, r.x + r.w - x);
    p.rect(x, r.y, w, t, c);
    p.rect(x, r.y + r.h - t, w, t, c);
  }
  for (let y = r.y + seg + gap; y < r.y + r.h - t; y += seg + gap) {
    const h = Math.min(seg, r.y + r.h - t - y);
    p.rect(r.x, y, t, h, c);
    p.rect(r.x + r.w - t, y, t, h, c);
  }
}

/** パンフの題字「エンカレ夢中万博」（緑・こい緑のふちと影）と、紫の日づけ。cy は字のまん中 */
function pamphTitle(p: Painter, cy: number) {
  let ts = 84;
  let ds = 46;
  const gap = 26;
  const max = W - 110;
  let tw = p.measure(TITLE, ts);
  let dw = p.measure(DAY, ds);
  if (tw + gap + dw > max) {
    const r = max / (tw + gap + dw);
    ts = Math.floor(ts * r);
    ds = Math.floor(ds * r);
    tw = p.measure(TITLE, ts);
    dw = p.measure(DAY, ds);
  }
  const left = (W - (tw + gap + dw)) / 2;
  const o = 4;
  p.text(TITLE, left + 7, cy + 8, ts, GREEN_EDGE, "left");
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ])
    p.text(TITLE, left + dx * o, cy + dy * o, ts, GREEN_EDGE, "left");
  p.text(TITLE, left, cy, ts, GREEN, "left");
  // 日づけは、題字の下の線にそろえる
  p.text(DAY, left + tw + gap, cy + (ts - ds) * 0.36, ds, PURPLE, "left");
}

/** 8 色の小さなバンダナを 1 列に */
function bandanaRow(p: Painter, a: Rect) {
  const cell = 4;
  const size = 17 * cell;
  const gap = 18;
  const total = size * 8 + gap * 7;
  const l = a.x + (a.w - total) / 2;
  const t = a.y + (a.h - size) / 2;
  DYES.forEach((c, i) => p.sprite(SPRITES.bandana, Math.round(l + i * (size + gap)), Math.round(t), cell, c));
}

/** 電球をふちのまわりに（8 色を順に） */
function bulbs(p: Painter, H: number) {
  const inset = 46;
  const cell = 4;
  const size = 8 * cell;
  const pts: [number, number][] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, n: number) => {
    for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  const nx = Math.round((W - inset * 2) / 62);
  const ny = Math.round((H - inset * 2) / 62);
  edge(inset, inset, W - inset, inset, nx);
  edge(W - inset, inset, W - inset, H - inset, ny);
  edge(W - inset, H - inset, inset, H - inset, nx);
  edge(inset, H - inset, inset, inset, ny);
  pts.forEach(([cx, cy], i) => p.sprite(BULB, Math.round(cx - size / 2), Math.round(cy - size / 2), cell, DYES[i % 8]));
}

/** マスキングテープ（はしがぎざぎざ。うすく透ける黄色に、白いしま） */
function tape(p: Painter, l: number, t: number, w: number, h: number) {
  const c = "rgba(247, 208, 58, 0.78)";
  const tooth = 12;
  p.rect(l + tooth, t, w - tooth * 2, h, c);
  for (let y = t, i = 0; y < t + h; y += tooth, i++) {
    if (i % 2) continue;
    const hh = Math.min(tooth, t + h - y);
    p.rect(l, y, tooth, hh, c);
    p.rect(l + w - tooth, y, tooth, hh, c);
  }
  for (let x = l + tooth + 18; x + 14 < l + w - tooth; x += 44) p.rect(x, t, 14, h, "rgba(255, 255, 255, 0.4)");
}

/** 8 色の小さな四角を 1 列に（左のはし l・まん中の高さ cy） */
function dots8(p: Painter, l: number, cy: number, s = 18, gap = 8) {
  DYES.forEach((c, i) => p.rect(l + i * (s + gap), cy - s / 2, s, s, c));
}

const FRAME_ART: Record<FrameId, { base(p: Painter, L: Lay): void; over(p: Painter, L: Lay, cap: Caption): void }> = {
  // パンフの空：水色の地・ドットの雲・緑の題字と紫の日づけ（学校のパンフレットと同じ雰囲気）・下に草
  pamph: {
    base(p, L) {
      const { win } = L;
      p.rect(0, 0, W, L.H, SKY);
      // 雲は、題字にかからない所に（左上と右上のすみ）
      p.sprite(CLOUD, -30, 6, 6);
      p.sprite(CLOUD_S, W - 66, 14, 5);
      // 窓の右下にドットの影
      p.rect(win.x - 8 + 12, win.y - 8 + 12, win.w + 16, win.h + 16, "#8fc3e8");
      // 草
      p.rect(0, L.H - 26, W, 26, GREEN);
      for (let x = 0; x < W; x += 36) p.rect(x + 12, L.H - 34, 12, 8, GREEN);
      p.rect(0, L.H - 10, W, 10, GREEN_DARK);
    },
    over(p, L, cap) {
      const { win } = L;
      p.ring(win, 8, NAVY);
      pamphTitle(p, 90);
      const top = win.y + win.h + 8;
      const a = { x: 48, y: top, w: W - 96, h: L.H - 34 - top };
      if (cap.text) drawCaption(p, a, cap, NAVY, 58);
      else bandanaRow(p, a);
    },
  },
  // 白いバンダナ：紙の地・バンダナの点線・4 すみに白いバンダナ
  bandana: {
    base(p, L) {
      p.rect(0, 0, W, L.H, PAPER);
      // 布の目（うすい点々。窓の中は写真でかくれるので描かない）
      const { win } = L;
      for (let j = 0, y = 46; y < L.H - 40; j++, y += 24)
        for (let x = 46 + (j % 2) * 12; x < W - 40; x += 24) {
          if (x > win.x - 12 && x < win.x + win.w + 8 && y > win.y - 12 && y < win.y + win.h + 8) continue;
          p.rect(x, y, 4, 4, "#ece8dc");
        }
      stitch(p, { x: 24, y: 24, w: W - 48, h: L.H - 48 }, "#c9d3e6");
    },
    over(p, L, cap) {
      const { win } = L;
      p.ring(win, 8, NAVY);
      const cell = 9;
      const size = 17 * cell;
      for (const [cx, cy] of [
        [win.x, win.y],
        [win.x + win.w, win.y],
        [win.x, win.y + win.h],
        [win.x + win.w, win.y + win.h],
      ])
        p.sprite(SPRITES.bandana, cx - size / 2, cy - size / 2, cell, "#ffffff");
      const top = win.y + win.h + 8 + 10;
      bottomText(p, { x: 166, y: top, w: W - 332, h: L.H - 38 - top }, cap, { cap: NAVY, ev: INK2, capSize: 56, evSize: 38, evBig: 48 });
    },
  },
  // 8 色のふち：紺の線 → 8 色のタイル → 紺の線（認定証と同じ形）。下に紙の帯
  rainbow: {
    base(p, L) {
      const t = 54;
      const nx = Math.round(W / t);
      const ny = Math.round(L.H / t);
      for (let i = 0; i < nx; i++) {
        p.rect(i * t, 0, t, t, DYES[i % 8]);
        p.rect(i * t, L.H - t, t, t, DYES[(i + ny - 1) % 8]);
      }
      for (let j = 1; j < ny - 1; j++) {
        p.rect(0, j * t, t, t, DYES[j % 8]);
        p.rect(W - t, j * t, t, t, DYES[(nx - 1 + j) % 8]);
      }
      p.ring({ x: 10, y: 10, w: W - 20, h: L.H - 20 }, 10, NAVY);
      p.rect(t, t, W - t * 2, L.H - t * 2, NAVY);
      p.rect(t + 10, t + 10, W - t * 2 - 20, L.H - t * 2 - 20, PAPER);
    },
    over(p, L, cap) {
      const { win } = L;
      p.rect(win.x, win.y + win.h, win.w, 10, NAVY);
      const top = win.y + win.h + 10;
      bottomText(p, { x: win.x + 24, y: top, w: win.w - 48, h: L.H - 64 - top }, cap, { cap: NAVY, ev: INK2, capSize: 52, evSize: 36, evBig: 46 });
    },
  },
  // アルバム：白い台紙・上にマスキングテープ・下の広い所にことば（インスタント写真のような形）
  instant: {
    base(p, L) {
      p.rect(0, 0, W, L.H, "#ffffff");
      p.ring({ x: 6, y: 6, w: W - 12, h: L.H - 12 }, 6, "#e3e7ef");
    },
    over(p, L, cap) {
      const { win } = L;
      p.ring(win, 4, "#d5dbe7");
      tape(p, W / 2 - 150, win.y - 38, 300, 76);
      const top = win.y + win.h + 4;
      const a = { x: win.x, y: top, w: win.w, h: L.H - 12 - top };
      if (cap.text) {
        drawCaption(p, { x: a.x + 20, y: a.y + 6, w: a.w - 40, h: a.h - 74 }, cap, NAVY, 64);
        p.text(EVENT_TEXT, a.x + a.w - 12, a.y + a.h - 38, fitSize(p, EVENT_TEXT, a.w - 260, 34), INK3, "right");
        dots8(p, a.x + 12, a.y + a.h - 38);
      } else {
        const size = fitSize(p, EVENT_TEXT, a.w - 180, 48);
        p.text(EVENT_TEXT, W / 2, a.y + a.h / 2, size, NAVY);
        sparkles(p, a.y + a.h / 2, p.measure(EVENT_TEXT, size));
      }
    },
  },
  // 夜のステージ：紺の夜空と星・8 色の電球・金色の窓
  night: {
    base(p, L) {
      p.rect(0, 0, W, L.H, NAVY);
      // 星（字にかからないよう、下の字の所はよける）
      const textTop = L.win.y + L.win.h;
      for (let i = 0; i < 90; i++) {
        const sx = Math.round((hash(i * 2 + 1) * W) / 6) * 6;
        const sy = Math.round((hash(i * 2 + 2) * L.H) / 6) * 6;
        if (sx > 76 && sx < W - 82 && sy > textTop - 6) continue;
        p.rect(sx, sy, 6, 6, i % 4 === 0 ? GOLD : "#8a93ab");
      }
    },
    over(p, L, cap) {
      const { win } = L;
      p.ring(win, 8, GOLD);
      bulbs(p, L.H);
      const top = win.y + win.h + 8;
      bottomText(p, { x: 96, y: top, w: W - 192, h: L.H - 70 - top }, cap, {
        cap: "#ffffff",
        ev: GOLD,
        capSize: 54,
        evSize: 40,
        evBig: 50,
        side: (y, w) => sparkles(p, y, w),
      });
    },
  },
};

/* ───── うしろの絵（写真なしのとき。ふちの窓の中） ───── */

/** 空と雲：だんだんの空・雲・8 色の旗・丘と花 */
function skyBg(p: Painter, r: Rect) {
  const bands = ["#8fd0f6", "#a6daf8", "#bde4fa", "#d4eefc"];
  const skyH = r.h * 0.8;
  bands.forEach((c, i) => p.rect(r.x, r.y + (skyH * i) / 4, r.w, skyH / 4 + 1, c));
  p.rect(r.x, r.y + skyH, r.w, r.h - skyH, "#d4eefc");
  p.sprite(CLOUD, Math.round(r.x + r.w * 0.05), Math.round(r.y + r.h * 0.24), 9);
  p.sprite(CLOUD, Math.round(r.x + r.w * 0.6), Math.round(r.y + r.h * 0.36), 7);
  p.sprite(CLOUD_S, Math.round(r.x + r.w * 0.4), Math.round(r.y + r.h * 0.15), 6);
  // 8 色の旗（ひもは少したるむ）
  const c = 6;
  const y0 = r.y + r.h * 0.05;
  const sag = r.h * 0.05;
  const at = (u: number) => Math.round((y0 + sag * (1 - (2 * u - 1) ** 2)) / c) * c;
  for (let x = 0; x <= r.w; x += c) p.rect(r.x + x, at(x / r.w), c, c, NAVY);
  const n = Math.max(6, Math.round(r.w / 96));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    p.sprite(FLAG, Math.round(r.x + u * r.w - (9 * c) / 2), at(u) + c, c, DYES[i % 8]);
  }
  // 丘（奥はうすい緑、手前は緑。上の 1 段はこい緑）
  const s = 12;
  const base = r.y + r.h;
  for (let x = 0; x < r.w; x += s) {
    const back = Math.round((r.h * (0.3 + 0.06 * Math.sin((x / r.w) * 5.2 + 1.1))) / s) * s;
    p.rect(r.x + x, base - back, s, back, "#a9dcb9");
  }
  const front = (x: number) => Math.round((r.h * (0.17 + 0.05 * Math.sin((x / r.w) * 3.4 + 2.2))) / s) * s;
  for (let x = 0; x < r.w; x += s) {
    const f = front(x);
    p.rect(r.x + x, base - f, s, f, GREEN);
    p.rect(r.x + x, base - f, s, s, GREEN_DARK);
  }
  // 花
  for (let i = 0; i < 9; i++) {
    const x = Math.round((r.w * (0.06 + i * 0.105)) / s) * s;
    const y = base - front(x) + 30 + (i % 3) * 22;
    p.sprite(FLOWER, r.x + x, y, 4, DYES[(i * 3) % 8]);
  }
}

/** 白紙：紙の色に、うすい方眼 */
function paperBg(p: Painter, r: Rect) {
  p.rect(r.x, r.y, r.w, r.h, PAPER);
  const step = 54;
  for (let x = step; x < r.w; x += step) p.rect(r.x + x - 1, r.y, 3, r.h, "#dbe8f4");
  for (let y = step; y < r.h; y += step) p.rect(r.x, r.y + y - 1, r.w, 3, "#dbe8f4");
}

/** 8 色のしま（ななめ。1 マス 12px のだんだん） */
function stripeBg(p: Painter, r: Rect) {
  const c = 12;
  const band = 7;
  const cols = Math.ceil(r.w / c);
  const rows = Math.ceil(r.h / c);
  for (let j = 0; j < rows; j++) {
    let i = 0;
    while (i < cols) {
      const q = Math.floor((i + j) / band);
      const end = Math.min(cols, (q + 1) * band - j);
      p.rect(r.x + i * c, r.y + j * c, (end - i) * c, c, PASTEL[q % 8]);
      i = end;
    }
  }
}

/** 1 まいの画像を描く（見本は k＝画面の画素 / 1080、保存は k＝1） */
function drawScene(x: CanvasRenderingContext2D, k: number, s: Scene, font: string) {
  const L = layoutOf(s.frame, s.shape);
  const p = painter(x, k, font);
  const art = FRAME_ART[s.frame];
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, x.canvas.width, x.canvas.height);
  art.base(p, L);
  p.clip(L.win, () => {
    // 片付けたあとの写真（幅 0）は描かない
    if (s.photo && s.photo.cv.width > 0) p.image(s.photo.cv, photoRect(L.win, s.photo, s.view));
    else if (s.bg === "paper") paperBg(p, L.win);
    else if (s.bg === "stripe") stripeBg(p, L.win);
    else skyBg(p, L.win);
  });
  art.over(p, L, CAPTIONS[s.caption] ?? CAPTIONS[0]);
  for (const st of s.stickers) {
    const b = stickerBox(st, L.H);
    p.sprite(SPRITES[st.kind], b.x, b.y, b.cell, tintOf(st.tint), st.flip);
  }
  x.restore();
}

/* ───── 音（音を出す設定のときだけ） ───── */

function stickSound(t: Pick<Sticker, "kind" | "tint">) {
  if (!getSaved().sound) return;
  if (t.kind === "bandana") playNote({ n: t.tint >= 0 ? SCALE[t.tint] : 12, kind: "box", v: 0.45 });
  else playNote({ n: 7, kind: "pop", v: 0.4 });
}
const swishSound = () => {
  if (getSaved().sound) playNote({ kind: "swish", v: 0.5 });
};

/* ───── 画面 ───── */

type Drag =
  | { kind: "st"; pid: number; id: number; x0: number; y0: number; fx: number; fy: number; rw: number; rh: number }
  | { kind: "ph"; pid: number; x0: number; y0: number; ox: number; oy: number; ww: number; wh: number; win: Rect; photo: Photo }
  | { kind: "pinch"; d0: number; z0: number; win: Rect; photo: Photo };

export function SecretFrame() {
  const headRef = useRef<HTMLHeadingElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  /** 画像に描く字（見出しと同じドットの字） */
  const fontRef = useRef("sans-serif");
  const dragRef = useRef<Drag | null>(null);
  /** 見本の上の指・マウス（2 本で写真の大きさ） */
  const ptsRef = useRef(new Map<number, { x: number; y: number }>());
  const seqRef = useRef(0);

  /** start：はじめ（見本とボタン 2 つ）・edit：作っているところ */
  const [mode, setMode] = useState<"start" | "edit">("start");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [view, setView] = useState<View>(V0);
  const [bg, setBg] = useState<BgId>("sky");
  const [shape, setShape] = useState<Shape>("tate");
  const [frame, setFrame] = useState<FrameId>("pamph");
  const [caption, setCaption] = useState(0);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("frame");
  const [busy, setBusy] = useState<"" | "load" | "save">("");
  const [err, setErr] = useState("");
  /** 保存できたかなど（画面に出す） */
  const [said, setSaid] = useState("");
  /** シールをはった・消したなど（読み上げだけ） */
  const [sr, setSr] = useState("");
  /** スマホで、共有から保存できなかったときに見せる画像（長押しで保存してもらう） */
  const [preview, setPreview] = useState<string | null>(null);
  /** 見本の canvas の幅（画面の画素） */
  const [pw, setPw] = useState(0);
  /** 描き直しの合図（字が読みこめた・canvas の中身をブラウザが捨てたあと） */
  const [redraw, setRedraw] = useState(0);
  const [flash, setFlash] = useState(0);

  const editing = mode === "edit";
  const L = layoutOf(editing ? frame : TEASER.frame, editing ? shape : TEASER.shape);
  const ph = pw ? Math.round((pw * L.H) / W) : 0;
  const selSticker = editing ? stickers.find((s) => s.id === sel) : undefined;

  // 画像に描く字：見出しと同じドットの字を、使う字の分だけ読みこむ（読みこめたら、見本を描き直す）
  useEffect(() => {
    const h = headRef.current;
    const fam = h ? getComputedStyle(h).fontFamily : "";
    if (fam) fontRef.current = fam;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) return;
    let alive = true;
    const bump = () => {
      if (alive) setRedraw((t) => t + 1);
    };
    Promise.race([fonts.load(`48px ${fontRef.current}`, ALL_TEXT), wait(4000)]).then(bump, bump);
    fonts.addEventListener("loadingdone", bump);
    return () => {
      alive = false;
      fonts.removeEventListener("loadingdone", bump);
    };
  }, []);

  // ブラウザが canvas の中身を捨てたあと（メモリが足りないときなど）、もどったら描き直す
  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const again = () => setRedraw((t) => t + 1);
    cv.addEventListener("contextrestored", again);
    return () => cv.removeEventListener("contextrestored", again);
  }, []);

  // 見本の大きさ（画面の幅 × 画素の細かさ）
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setPw(Math.min(MAX_PREVIEW, Math.max(1, Math.round(el.clientWidth * (window.devicePixelRatio || 1)))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 見本を描く（保存する画像と同じ描き方）
  useEffect(() => {
    const cv = cvRef.current;
    if (!cv || !pw) return;
    const x = cv.getContext("2d");
    if (!x) return;
    const sc: Scene = mode === "start" ? TEASER : { frame, shape, photo, view, bg, caption, stickers };
    drawScene(x, cv.width / W, sc, fontRef.current);
  }, [mode, frame, shape, photo, view, bg, caption, stickers, pw, ph, redraw]);

  // ふちの札の小さな見本（いまの写真・うしろの絵・ことばで）。写真を引いているあいだは描かず、手を止めてから描く
  useEffect(() => {
    if (mode !== "edit" || tab !== "frame") return;
    const box = thumbsRef.current;
    if (!box) return;
    const t = window.setTimeout(() => {
      const dpr = window.devicePixelRatio || 1;
      box.querySelectorAll<HTMLCanvasElement>("canvas[data-frame]").forEach((cv) => {
        const f = cv.dataset.frame as FrameId;
        const Lf = layoutOf(f, shape);
        const w = Math.max(40, Math.round((cv.clientWidth || 56) * dpr));
        const h = Math.round((w * Lf.H) / W);
        if (cv.width !== w || cv.height !== h) {
          cv.width = w;
          cv.height = h;
        }
        const x = cv.getContext("2d");
        if (x) drawScene(x, w / W, { frame: f, shape, photo, view, bg, caption, stickers: [] }, fontRef.current);
      });
    }, 120);
    return () => window.clearTimeout(t);
  }, [mode, tab, shape, photo, view, bg, caption, redraw]);

  // 写真を替えた・はずした・ページを離れたら、前の写真の絵を片付ける
  useEffect(() => {
    if (!photo) return;
    return () => releasePhoto(photo);
  }, [photo]);

  // 見せていた画像をしまったら、URL を片付ける
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  /* ── 写真 ── */

  const pick = () => {
    primeAudio();
    setErr("");
    fileRef.current?.click();
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    // 同じ写真をもう一度えらんでも読みこめるように、すぐ空にする（File はそのまま使える）
    input.value = "";
    if (!file) return;
    setBusy("load");
    setErr("");
    setSaid("");
    try {
      const p = await readPhoto(file);
      setPhoto(p);
      setView(V0);
      setMode("edit");
      setSr("写真を入れました。見本の上を指やマウスで引くと、写真が動きます。");
    } catch {
      setErr(LOAD_ERR.join(""));
    } finally {
      setBusy("");
    }
  };

  const startBlank = () => {
    primeAudio();
    setErr("");
    setPhoto(null);
    setBg("sky");
    setMode("edit");
    setSr("写真なしで作ります。シールをはって、かざりましょう。");
  };

  const dropPhoto = () => {
    setPhoto(null);
    setView(V0);
    setSr("写真をはずしました。うしろの絵をえらべます。");
  };

  const zoomTo = (z: number) => {
    if (!photo) return;
    setView((v) => clampView({ ...v, z }, photo, L.win));
  };
  const movePhoto = (dx: number, dy: number) => {
    if (!photo) return;
    setView((v) => clampView({ ...v, ox: v.ox + dx, oy: v.oy + dy }, photo, L.win));
  };

  /* ── シール ── */

  const patch = (id: number, f: (s: Sticker) => Sticker) => setStickers((list) => list.map((s) => (s.id === id ? f(s) : s)));
  const resize = (id: number, d: number) => patch(id, (s) => ({ ...s, lv: clamp(s.lv + d, LV_MIN, LV_MAX) }));
  const turn = (id: number) => patch(id, (s) => ({ ...s, flip: !s.flip }));
  const nudge = (id: number, dx: number, dy: number) => patch(id, (s) => ({ ...s, fx: clamp(s.fx + dx, 0, 1), fy: clamp(s.fy + dy, 0, 1) }));
  /** いちばん上に重ねる（さわったシール） */
  const toFront = (id: number) =>
    setStickers((list) => {
      const i = list.findIndex((s) => s.id === id);
      if (i < 0 || i === list.length - 1) return list;
      return [...list.slice(0, i), ...list.slice(i + 1), list[i]];
    });

  /** はったシールが画面の外なら、見える所まで少しだけ動かす（スマホで、下のシールの箱を見ているとき） */
  const showSticker = (id: number) => {
    requestAnimationFrame(() => {
      const el = stageRef.current?.querySelector<HTMLElement>(`[data-sid="${id}"]`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      // 上の帯・下のメニューの分（だいたい 72px）をよける
      const top = 80;
      const bottom = window.innerHeight - 80;
      const dy = r.top < top ? r.top - top - 12 : r.bottom > bottom ? r.bottom - bottom + 12 : 0;
      if (!dy) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: dy, behavior: still ? "auto" : "smooth" });
    });
  };

  const add = (t: Kind) => {
    primeAudio();
    if (stickers.length >= MAX_STICKERS) {
      setSr(`シールは ${MAX_STICKERS}\u00a0まいまでです。`);
      setSaid(`シールは ${MAX_STICKERS}\u00a0まいまでです。どれかを消すと、またはれます。`);
      return;
    }
    const id = ++seqRef.current;
    const spot = SPOTS[stickers.length % SPOTS.length];
    // 2 周目からは、少しずらす（同じ所に重ならないように）
    const lap = Math.floor(stickers.length / SPOTS.length) % 4;
    const fx = clamp((L.win.x + L.win.w * spot[0]) / W + lap * 0.03, 0.05, 0.95);
    const fy = clamp((L.win.y + L.win.h * spot[1]) / L.H + lap * 0.03, 0.05, 0.95);
    setStickers((list) => [...list, { id, kind: t.kind, tint: t.tint, fx, fy, lv: 0, flip: false }]);
    setSel(id);
    stickSound(t);
    setSr(`${t.name}をはりました。見本の上で、指やマウスで動かせます。`);
    showSticker(id);
  };


  /** 消したあと、キーボードで使っている人が迷わないように、次の所へ */
  const focusAfter = (rest: readonly Sticker[]) => {
    requestAnimationFrame(() => {
      const top = rest[rest.length - 1];
      const el = top ? stageRef.current?.querySelector<HTMLButtonElement>(`[data-sid="${top.id}"]`) : null;
      (el ?? trayRef.current?.querySelector<HTMLButtonElement>("button") ?? saveRef.current)?.focus({ preventScroll: true });
    });
  };

  const remove = (id: number) => {
    const s = stickers.find((x) => x.id === id);
    if (!s) return;
    const rest = stickers.filter((x) => x.id !== id);
    setStickers(rest);
    setSel(null);
    swishSound();
    setSr(`${nameOf(s)}を消しました。`);
    focusAfter(rest);
  };

  const clearAll = () => {
    if (!stickers.length) return;
    setStickers([]);
    setSel(null);
    swishSound();
    setSr("シールを、ぜんぶ消しました。");
  };

  const onStickerKey = (e: KeyboardEvent<HTMLButtonElement>, id: number) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const ry = W / L.H;
    switch (e.key) {
      case "ArrowLeft":
        nudge(id, -step, 0);
        break;
      case "ArrowRight":
        nudge(id, step, 0);
        break;
      case "ArrowUp":
        nudge(id, 0, -step * ry);
        break;
      case "ArrowDown":
        nudge(id, 0, step * ry);
        break;
      case "+":
      case "=":
        resize(id, 1);
        break;
      case "-":
      case "_":
        resize(id, -1);
        break;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        remove(id);
        return;
      case "Escape":
        e.preventDefault();
        setSel(null);
        return;
      default:
        return;
    }
    e.preventDefault();
    setSel(id);
  };

  /* ── 見本の上の指・マウス ── */

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!editing) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const stage = e.currentTarget;
    const rc = stage.getBoundingClientRect();
    const pts = ptsRef.current;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* つかめなくても、見本の上なら動かせる */
    }
    // 2 本目の指：写真の大きさ（広げると大きく）
    if (pts.size >= 2) {
      dragRef.current = null;
      if (photo && pts.size === 2) {
        const [a, b] = [...pts.values()];
        dragRef.current = { kind: "pinch", d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: view.z, win: L.win, photo };
      }
      return;
    }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-sid]");
    if (btn) {
      const id = Number(btn.dataset.sid);
      const s = stickers.find((x) => x.id === id);
      if (!s) return;
      e.preventDefault();
      // マウスで押したあと、キーボードの矢印でも続けて動かせるように（Safari は押してもボタンにフォーカスが来ない）。
      // 指のときは、フォーカスの輪を出さない（えらんだ印とまぎらわしいので）
      if (e.pointerType !== "touch") btn.focus({ preventScroll: true });
      setSel(id);
      toFront(id);
      dragRef.current = { kind: "st", pid: e.pointerId, id, x0: e.clientX, y0: e.clientY, fx: s.fx, fy: s.fy, rw: rc.width, rh: rc.height };
      return;
    }
    setSel(null);
    // えらぶのをやめたら、シールのフォーカスの輪も消す
    const ae = document.activeElement;
    if (ae instanceof HTMLElement && ae.dataset.sid) ae.blur();
    if (!photo) {
      dragRef.current = null;
      return;
    }
    e.preventDefault();
    dragRef.current = {
      kind: "ph",
      pid: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      ox: view.ox,
      oy: view.oy,
      ww: (L.win.w / W) * rc.width,
      wh: (L.win.h / L.H) * rc.height,
      win: L.win,
      photo,
    };
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pts = ptsRef.current;
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === "pinch") {
      if (pts.size < 2) return;
      const [a, b] = [...pts.values()];
      const z = d.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / d.d0);
      setView((v) => clampView({ ...v, z }, d.photo, d.win));
      return;
    }
    if (d.pid !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (d.kind === "st") {
      const fx = clamp(d.fx + dx / d.rw, 0, 1);
      const fy = clamp(d.fy + dy / d.rh, 0, 1);
      patch(d.id, (s) => ({ ...s, fx, fy }));
    } else setView((v) => clampView({ ...v, ox: d.ox + dx / d.ww, oy: d.oy + dy / d.wh }, d.photo, d.win));
  };

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!ptsRef.current.delete(e.pointerId)) return;
    const d = dragRef.current;
    if (d && (d.kind === "pinch" || d.pid === e.pointerId)) dragRef.current = null;
  };

  /* ── 保存 ── */

  const saved = (msg: string) => {
    unlock("frame");
    setSaid(msg);
  };

  const save = async () => {
    if (busy) return;
    primeAudio();
    setBusy("save");
    setSaid("");
    try {
      const font = fontRef.current;
      try {
        await Promise.race([document.fonts.load(`48px ${font}`, ALL_TEXT), wait(1500)]);
      } catch {
        /* 字が読みこめなくても、ふつうの字で描く */
      }
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = L.H;
      const x = cv.getContext("2d");
      if (!x) throw new Error("no canvas");
      drawScene(x, 1, { frame, shape, photo, view, bg, caption, stickers }, font);
      const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/png"));
      cv.width = 0;
      cv.height = 0;
      if (!blob) throw new Error("no image");
      // スマホ（さわる画面）は、写真に残せるように「共有」から（iPhone の「画像を保存」）。できなければ、ファイルとして保存
      const file = typeof File === "function" ? new File([blob], FILE, { type: "image/png" }) : null;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (file && touch && nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "あの日のフォトフレーム" });
          saved("画像を、共有の画面に出しました。");
          return;
        } catch (err) {
          // やめたときは、なにもしない。共有できなかったときは、下へ
          if ((err as { name?: string })?.name === "AbortError") return;
        }
      }
      // スマホ（とくに LINE などのアプリの中のブラウザ）は、ファイルの保存が何も起きないことがある → 画像を大きく見せて、長押しで保存してもらう
      if (touch) {
        setPreview(URL.createObjectURL(blob));
        saved("画像を出しました。長押しして保存してください。");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // 保存が始まるまで少し待ってから、URL を片付ける
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setFlash((f) => f + 1);
      if (getSaved().sound) [0, 7, 12].forEach((n, k) => playNote({ n, kind: "bell", v: 0.35 }, undefined, undefined, k * 0.08));
      saved(`画像を保存しました（${FILE}）`);
    } catch {
      setSaid("保存できませんでした。もう一度押してみてください");
    } finally {
      setBusy("");
    }
  };

  const closePreview = () => {
    setPreview(null);
    saveRef.current?.focus();
  };

  /* ── 見た目 ── */

  const frameName = FRAMES.find((f) => f.id === frame)?.name ?? "";
  const capText = CAPTIONS[caption]?.text ?? "";
  const label = editing
    ? `できあがりの見本（${frameName}・${shape === "tate" ? "たて" : "しかく"}${capText ? `・ことば「${capText}」` : ""}${photo ? "・写真" : `・${BGS.find((b) => b.id === bg)?.name ?? ""}の絵`}・シール ${stickers.length}\u00a0まい）`
    : "見本：パンフの空のふちに、空と雲の絵と、ドット絵のシールをはった画像";
  // 重なりの順（上のシールほど大きい数）。ボタンの並びは、はった順のまま（フォーカスが動かないように）
  const order = new Map(stickers.map((s, i) => [s.id, i + 1]));
  const byId = [...stickers].sort((a, b) => a.id - b.id);

  const privacy = (
    <p className="hs-fr-note">
      {PRIVACY.map((t) => (
        <span key={t} className="keep">
          {t}
        </span>
      ))}
    </p>
  );
  const errBox = err ? (
    <p className="hs-fr-err" role="alert">
      {LOAD_ERR.map((t) => (
        <span key={t} className="keep">
          {t}
        </span>
      ))}
    </p>
  ) : null;

  return (
    <section className="hm-sec hs-fr" aria-labelledby="hs-fr-h">
      <div className="hm-wrap">
        <h2 id="hs-fr-h" ref={headRef} className="hm-h2 px-title">
          あの日のフォトフレーム
        </h2>
        <p className="hm-lead">
          <span className="keep">あの日の写真に、</span>
          <span className="keep">ドット絵のふちと</span>
          <span className="keep">シールをつけて、</span>
          <span className="keep">画像で保存できます。</span>
          <span className="keep">写真がなくても</span>
          <span className="keep">作れます。</span>
        </p>

        <input ref={fileRef} type="file" accept="image/*" className="hs-fr-file" tabIndex={-1} aria-hidden="true" onChange={onFile} />

        <div className={editing ? "hs-fr-box is-edit" : "hs-fr-box"}>
          <div className="hs-fr-left">
            <div
              ref={stageRef}
              className={editing ? (photo ? "hs-fr-stage is-edit has-photo" : "hs-fr-stage is-edit") : "hs-fr-stage"}
              style={{ aspectRatio: `${W} / ${L.H}`, "--ar": W / L.H } as CSSProperties}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onLostPointerCapture={onUp}
              onContextMenu={editing ? (e) => e.preventDefault() : undefined}
            >
              <canvas ref={cvRef} className="hs-fr-cv" width={pw || 1} height={ph || 1} role="img" aria-label={label} />
              {editing && (
                <div className="hs-fr-stk">
                  {byId.map((s) => {
                    const b = stickerBox(s, L.H);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        data-sid={s.id}
                        className="hs-fr-st"
                        style={{
                          left: `${(b.x / W) * 100}%`,
                          top: `${(b.y / L.H) * 100}%`,
                          width: `${(b.w / W) * 100}%`,
                          height: `${(b.h / L.H) * 100}%`,
                          zIndex: order.get(s.id),
                        }}
                        aria-pressed={sel === s.id}
                        aria-label={`はったシール：${nameOf(s)}`}
                        aria-describedby="hs-fr-kbd"
                        onClick={() => setSel(s.id)}
                        onKeyDown={(e) => onStickerKey(e, s.id)}
                      />
                    );
                  })}
                </div>
              )}
              {flash > 0 && <span key={flash} className="hs-fr-flash" aria-hidden="true" />}
            </div>

            {editing && (
              <div className="hs-fr-tool">
                {selSticker ? (
                  <div className="hs-fr-tool-in" role="group" aria-label={`えらんだシール（${nameOf(selSticker)}）`}>
                    <span className="hs-fr-tool-k" aria-hidden="true">
                      <Sprite name={selSticker.kind} size={30} style={{ color: tintOf(selSticker.tint) }} />
                    </span>
                    <button
                      type="button"
                      className="hs-fr-tb"
                      aria-disabled={selSticker.lv <= LV_MIN}
                      onClick={() => selSticker.lv > LV_MIN && resize(selSticker.id, -1)}
                    >
                      <Pixels rows={I_MINUS} size={14} />
                      <span>小さく</span>
                    </button>
                    <button
                      type="button"
                      className="hs-fr-tb"
                      aria-disabled={selSticker.lv >= LV_MAX}
                      onClick={() => selSticker.lv < LV_MAX && resize(selSticker.id, 1)}
                    >
                      <Pixels rows={I_PLUS} size={14} />
                      <span>大きく</span>
                    </button>
                    <button type="button" className="hs-fr-tb" aria-pressed={selSticker.flip} onClick={() => turn(selSticker.id)}>
                      <Pixels rows={I_FLIP} size={18} />
                      <span>むき</span>
                    </button>
                    <button type="button" className="hs-fr-tb is-del" onClick={() => remove(selSticker.id)}>
                      <Pixels rows={I_TRASH} size={14} />
                      <span>消す</span>
                    </button>
                  </div>
                ) : (
                  <p className="hs-fr-tip">
                    {photo ? (
                      <>
                        <span className="keep">写真は、見本の上を</span>
                        <span className="keep">指やマウスで引くと</span>
                        <span className="keep">動きます。</span>
                        <span className="keep">はったシールは、</span>
                        <span className="keep">押すとえらべます。</span>
                      </>
                    ) : (
                      <>
                        <span className="keep">［シール］から、</span>
                        <span className="keep">はってみよう。</span>
                        <span className="keep">はったシールは、</span>
                        <span className="keep">押すとえらべます。</span>
                      </>
                    )}
                  </p>
                )}
              </div>
            )}
            {editing && errBox}
          </div>

          <div className="hs-fr-right">
            {!editing ? (
              <div className="hs-fr-start">
                <button type="button" className="hm-btn hm-btn--main hs-fr-pick" onClick={pick} aria-busy={busy === "load"}>
                  <Sprite name="camera" size={30} />
                  {busy === "load" ? "読みこみ中…" : "写真をえらぶ"}
                </button>
                {privacy}
                {errBox}
                <button type="button" className="hm-btn hs-fr-blank" onClick={startBlank}>
                  <Sprite name="paint" size={30} />
                  写真なしで作る
                </button>
              </div>
            ) : (
              <>
                <div className="hs-fr-tabs" role="group" aria-label="かざる物">
                  {(
                    [
                      ["frame", "ふち"],
                      ["words", "ことば"],
                      ["stickers", "シール"],
                      ["photo", "写真"],
                    ] as const
                  ).map(([id, name]) => (
                    <button key={id} type="button" className="hs-fr-tab" aria-pressed={tab === id} aria-controls="hs-fr-panel" onClick={() => setTab(id)}>
                      {id === "frame" ? (
                        <Pixels rows={I_FRAME} size={22} />
                      ) : id === "words" ? (
                        <Sprite name="mic" size={16} />
                      ) : id === "stickers" ? (
                        <Sprite name="bandana" size={24} style={{ color: DYES[7] }} />
                      ) : (
                        <Sprite name="camera" size={25} />
                      )}
                      <span>{name}</span>
                    </button>
                  ))}
                </div>

                <div id="hs-fr-panel" className="hs-fr-panel">
                  {tab === "frame" && (
                    <>
                      <p className="hs-fr-k" id="hs-fr-shape-k">
                        形
                      </p>
                      <div className="hs-fr-seg" role="group" aria-labelledby="hs-fr-shape-k">
                        {SHAPES.map((s) => (
                          <button key={s.id} type="button" className="hs-fr-sb" aria-pressed={shape === s.id} onClick={() => setShape(s.id)}>
                            <i className={s.id === "tate" ? "hs-fr-shp is-tate" : "hs-fr-shp"} aria-hidden="true" />
                            <span>{s.name}</span>
                          </button>
                        ))}
                      </div>
                      <p className="hs-fr-k" id="hs-fr-frame-k">
                        ふち
                      </p>
                      <div ref={thumbsRef} className="hs-fr-frames" role="group" aria-labelledby="hs-fr-frame-k">
                        {FRAMES.map((f) => (
                          <button key={f.id} type="button" className="hs-fr-fb" aria-pressed={frame === f.id} onClick={() => setFrame(f.id)}>
                            <canvas data-frame={f.id} className="hs-fr-thumb" style={{ aspectRatio: shape === "tate" ? "4 / 5" : "1 / 1" }} aria-hidden="true" />
                            <span>{f.name}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {tab === "words" && (
                    <>
                      <p className="hs-fr-k" id="hs-fr-words-k">
                        ことば
                        <small>
                          <span className="keep">（決まったことばから、</span>
                          <span className="keep">えらびます）</span>
                        </small>
                      </p>
                      <div className="hs-fr-words" role="group" aria-labelledby="hs-fr-words-k">
                        {CAPTIONS.map((c, i) => (
                          <button key={c.label} type="button" className="hs-fr-wb" aria-pressed={caption === i} onClick={() => setCaption(i)}>
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {tab === "stickers" && (
                    <>
                      <p className="hs-fr-k" id="hs-fr-tray-k">
                        シール
                        <small>
                          <span className="keep">（押すと、はれます）</span>
                        </small>
                      </p>
                      <div ref={trayRef} className="hs-fr-tray" role="group" aria-labelledby="hs-fr-tray-k">
                        {TRAY.map((t) => (
                          <button key={`${t.kind}${t.tint}`} type="button" className="hs-fr-ts" aria-label={`${t.name}をはる`} onClick={() => add(t)}>
                            <Sprite name={t.kind} size={t.kind === "bandana" ? 34 : 30} style={{ color: tintOf(t.tint) }} />
                          </button>
                        ))}
                      </div>
                      <div className="hs-fr-row">
                        <p className="hs-fr-count">
                          はったシール：<b>{stickers.length}</b>
                          {"\u00a0"}まい
                        </p>
                        <button type="button" className="hm-btn hs-fr-sm" aria-disabled={!stickers.length} onClick={clearAll}>
                          ぜんぶ消す
                        </button>
                      </div>
                    </>
                  )}

                  {tab === "photo" &&
                    (photo ? (
                      <>
                        <p className="hs-fr-k" id="hs-fr-zoom-k">
                          写真の大きさ
                        </p>
                        <div className="hs-fr-zoom">
                          <button type="button" className="hs-fr-ib" aria-label="写真を小さく" aria-disabled={view.z <= 1} onClick={() => zoomTo(view.z / 1.2)}>
                            <Pixels rows={I_MINUS} size={14} />
                          </button>
                          <input
                            type="range"
                            min={1}
                            max={ZMAX}
                            step={0.05}
                            value={view.z}
                            aria-labelledby="hs-fr-zoom-k"
                            aria-valuetext={`${Math.round(view.z * 100)}%`}
                            onChange={(e) => zoomTo(Number(e.target.value))}
                          />
                          <button type="button" className="hs-fr-ib" aria-label="写真を大きく" aria-disabled={view.z >= ZMAX} onClick={() => zoomTo(view.z * 1.2)}>
                            <Pixels rows={I_PLUS} size={14} />
                          </button>
                        </div>
                        <p className="hs-fr-k" id="hs-fr-move-k">
                          写真を動かす
                          <small>
                            <span className="keep">（見本の上を引いても</span>
                            <span className="keep">動きます。</span>
                            <span className="keep">{"スマホは 2\u00a0本の指で"}</span>
                            <span className="keep">広げると大きく）</span>
                          </small>
                        </p>
                        <div className="hs-fr-pad" role="group" aria-labelledby="hs-fr-move-k">
                          <button type="button" className="hs-fr-ib" aria-label="写真を左へ" onClick={() => movePhoto(-0.04, 0)}>
                            <Pixels rows={I_LEFT} size={14} />
                          </button>
                          <button type="button" className="hs-fr-ib" aria-label="写真を上へ" onClick={() => movePhoto(0, -0.04)}>
                            <Pixels rows={I_UP} size={14} />
                          </button>
                          <button type="button" className="hs-fr-ib" aria-label="写真を下へ" onClick={() => movePhoto(0, 0.04)}>
                            <Pixels rows={I_DOWN} size={14} />
                          </button>
                          <button type="button" className="hs-fr-ib" aria-label="写真を右へ" onClick={() => movePhoto(0.04, 0)}>
                            <Pixels rows={I_RIGHT} size={14} />
                          </button>
                          <button type="button" className="hs-fr-ib hs-fr-ib--wide" onClick={() => setView(V0)}>
                            <Pixels rows={I_CENTER} size={14} />
                            <span>もとにもどす</span>
                          </button>
                        </div>
                        <div className="hs-fr-row">
                          <button type="button" className="hm-btn hs-fr-sm" onClick={pick} aria-busy={busy === "load"}>
                            {busy === "load" ? "読みこみ中…" : "写真をかえる"}
                          </button>
                          <button type="button" className="hm-btn hs-fr-sm" onClick={dropPhoto}>
                            写真をはずす
                          </button>
                        </div>
                        {privacy}
                      </>
                    ) : (
                      <>
                        <p className="hs-fr-k" id="hs-fr-bg-k">
                          うしろの絵
                        </p>
                        <div className="hs-fr-bgs" role="group" aria-labelledby="hs-fr-bg-k">
                          {BGS.map((b) => (
                            <button key={b.id} type="button" className="hs-fr-bb" aria-pressed={bg === b.id} onClick={() => setBg(b.id)}>
                              <i className={`hs-fr-bgi is-${b.id}`} aria-hidden="true" />
                              <span>{b.name}</span>
                            </button>
                          ))}
                        </div>
                        <div className="hs-fr-row">
                          <button type="button" className="hm-btn hm-btn--main hs-fr-pick" onClick={pick} aria-busy={busy === "load"}>
                            <Sprite name="camera" size={30} />
                            {busy === "load" ? "読みこみ中…" : "写真をえらぶ"}
                          </button>
                        </div>
                        {privacy}
                      </>
                    ))}
                </div>

                <div className="hs-fr-save">
                  <button ref={saveRef} type="button" className="hm-btn hm-btn--main" onClick={save} aria-busy={busy === "save"}>
                    画像を保存する
                  </button>
                </div>
                <p className="hs-fr-said" aria-live="polite">
                  {said}
                </p>
              </>
            )}
          </div>
        </div>

        <p id="hs-fr-kbd" className="sr-only">
          矢印キーで動かせます（Shift キーといっしょだと大きく動きます）。＋と−のキーで大きさ、Delete キーで消せます。
        </p>
        <p className="sr-only" aria-live="polite">
          {sr}
        </p>

        {preview && (
          <div
            className="hs-fr-preview"
            role="dialog"
            aria-modal="true"
            aria-label="保存する画像"
            onKeyDown={(e) => {
              if (e.key === "Escape") closePreview();
            }}
          >
            <div className="hs-fr-preview-in">
              {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像（blob の URL）なので、next/image は使えない */}
              <img src={preview} alt="あの日のフォトフレームで作った画像" />
              <p>
                <span className="keep">画像を長押しして、</span>
                <span className="keep">「写真に保存」などを選んでください。</span>
              </p>
              <button type="button" className="hm-btn hm-btn--main" autoFocus onClick={closePreview}>
                とじる
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
