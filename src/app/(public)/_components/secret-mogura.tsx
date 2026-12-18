"use client";

/*
 * もぐもぐ もぐら（ひみつのホーム）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * 紙の 雪の 野原に あなが 9 つ。かおを だした もぐらを おすと、おいもが とんでいって もぐもぐ（たたかない・ぶつけない）。うごきと つりあいは secret-mogura-engine.ts
 * - 1 回 40 秒。はやさは 3 つ（ゆっくり は ねてる もぐらが 出ない）。はじめての なかまは 1 しゅるいずつ：もぐら → ふたご → ねてる もぐら → しろ → きんの もぐら → くいしんぼう
 * - たべた もぐらの 白い バンダナが、れんぞくの 色（ドレミファソラシド の 8 色）に そまる。空の はたも 1 まいずつ 色づいて、8 まいで みんなで「もぐら ダンス」
 * - まんぷくの もぐらは、あなの よこに おれいの 花を 1 本（その 色で）。白い 野原が、あげた ぶんだけ 色づいていく。ねてる もぐらを そっと しておいても 1 本
 * - ねてる もぐらに あげると「しーっ！」（ぷんぷん。−1 びょう）・しろは おすと くすくす（1 回に いちど ＋2 びょう）・10・20・30 ぴきで ゆきだるまが ジャンプして、木に 8 色の かざりと 星（ゆきだるまは おすと 色と 音が かわる）
 * - あなは ほんとうの ボタン 9 つ（名前は 中の なかまに 合わせて かわる）。キーは テンキーと QWE・ASD・ZXC、やじるしで あなを えらんで スペース、Esc で とめる
 * - ごほうび（けっかが 出て 0.8 秒あと。それより 早く ページを はなれた・タブを かえたら その とき）：
 *   1 回で 10 ぴき → きょうの おねがい track("mogura")（この ページで 1 回）・1 回で 30 ぴき → ひみつ unlock("mogura")・
 *   1 回で 10・20・30 ぴき に はじめて とどいた → 夢中コイン 1 まいずつ（それぞれ 1 回だけ。paid には とどいた ときに 書く）
 * - 記録は その端末だけ（localStorage の muchu-mogura。{ v: 1, best: { yukkuri, futsu, hayai }, gold, paid }＝はやさごとの さいこう・きんの もぐらに あげた 数・コインを わたした 数）
 * - コマを 回すのは うごいている あいだだけ。ほかの タブ・白紙の 演出・野原が かくれたら 止める（おすと つづき）。はじめは 絵も 作らない。遊んで いない ときは 野原の 上でも ページを うごかせる
 * - 確かめる用（手元の 画面だけ）：window.__muchuMogura（state()・auto(on)・start(はやさ)・toss(あな)・spawn(なかま, あな)・combo(数)・step(秒)・end()・bench(回)）
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Pixels } from "@/components/pixel/sprites";
import type { NoteKind } from "./opening/types";
import { SCALE } from "./opening/util";
import { begin, DT, FLY, finale, newGuest, newWorld, OCTAVE, RISE, ROUND, SINK, spawn, SPUDS, step, toss, wants, type Ev, type Guest, type Kind, type Pace, type Spud } from "./secret-mogura-engine";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { addCoins, getSaved, on, primeAudio, track, unlock } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-mogura.css";

const DEV = process.env.NODE_ENV !== "production";
const clock = () => performance.now();
const rand = () => Math.random();
const nb = (n: number | string, u: string) => `${n}\u00a0${u}`;
/** 1 ぴき・2 ひき・3 びき */
const hiki = (n: number) => nb(n, n && [1, 6, 8, 0].includes(n % 10) ? "ぴき" : n % 10 === 3 ? "びき" : "ひき");
/** 音（［音を出す］の人だけ）。ns は高さ（ド＝0）、gap 秒ずつ、at 秒あとから */
function ring(kind: NoteKind, v: number, ns: readonly number[], gap = 0, at = 0, bus?: Bus | null) {
  if (getSaved().sound) ns.forEach((n, k) => playNote({ n, kind, v }, undefined, bus, at + k * gap));
}

const HEX = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const DOREMI = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "ド"] as const;
const NAVY = "#1f2547";
/** 1 回で ここまで とどいたら コイン（それぞれ 1 回だけ）・ひみつの 数・まんぷく メーター 1 つぶん */
const GOALS = [10, 20, 30] as const;
const [SECRET, CELL] = [30, 5];
const PACES: readonly (readonly [Pace, string, string])[] = [["yukkuri", "ゆっくり", "ちいさい子に"], ["futsu", "ふつう", "いつもの"], ["hayai", "はやい", "おおいそがし"]];

/* ───── その端末だけの記録（localStorage の muchu-mogura） ───── */

const KEY = "muchu-mogura";
type Rec = { v: 1; best: Readonly<Record<Pace, number>>; gold: number; paid: readonly string[] };
const NO_REC: Rec = { v: 1, best: { yukkuri: 0, futsu: 0, hayai: 0 }, gold: 0, paid: [] };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
function readRec(): Rec {
  try {
    const o = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || o.v !== 1) return NO_REC;
    const num = (v: unknown, max: number) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? Math.min(v, max) : 0);
    const b = (o.best && typeof o.best === "object" ? o.best : {}) as Record<string, unknown>;
    const paid = Array.isArray(o.paid) ? GOALS.map(String).filter((g) => (o.paid as unknown[]).includes(g)) : [];
    return { v: 1, best: { yukkuri: num(b.yukkuri, 999), futsu: num(b.futsu, 999), hayai: num(b.hayai, 999) }, gold: num(o.gold, 99999), paid };
  } catch {
    return NO_REC;
  }
}
const getRec = () => (recNow ??= readRec());
function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザでも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}
function subscribeRec(f: () => void) {
  const onStorage = (e: StorageEvent) => void ((e.key === KEY || e.key === null) && ((recNow = readRec()), f()));
  recSubs.add(f);
  window.addEventListener("storage", onStorage);
  return () => void (recSubs.delete(f), window.removeEventListener("storage", onStorage));
}
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);
/** この ページで もう 1 回に 10 ぴき あげたか（きょうの おねがいは 1 回だけ） */
let tracked = false;

/* ───── ドット絵（1 文字 1 マス。先に 作って、のばして 見せる） ───── */

type Grid = { w: number; h: number; px: (string | null)[] };
const grid = (w: number, h: number): Grid => ({ w, h, px: Array<string | null>(w * h).fill(null) });
const dot = (g: Grid, x: number, y: number, c: string | null | undefined) => void (c && x >= 0 && y >= 0 && x < g.w && y < g.h && (g.px[y * g.w + x] = c));
function stamp(g: Grid, rows: readonly string[], pal: Readonly<Record<string, string>>, X: number, Y: number, flip = false) {
  rows.forEach((r, y) => [...r].forEach((ch, x) => dot(g, X + (flip ? r.length - 1 - x : x), Y + y, pal[ch])));
  return g;
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** 色を 紺に すこし よせる（かげ） */
const shade = (hex: string, k = 0.28) => `#${rgb(hex).map((v, i) => Math.round(v + (rgb(NAVY)[i] - v) * k).toString(16).padStart(2, "0")).join("")}`;
/** マス目 → canvas */
function bake(g: Grid) {
  const cv = Object.assign(document.createElement("canvas"), { width: g.w, height: g.h });
  const c = cv.getContext("2d");
  if (!c) return cv;
  const img = c.createImageData(g.w, g.h);
  const seen = new Map<string, number[]>();
  g.px.forEach((col, i) => {
    if (!col) return;
    let v = seen.get(col);
    if (!v) seen.set(col, (v = [...rgb(col), 255]));
    img.data.set(v, i * 4);
  });
  c.putImageData(img, 0, 0);
  return cv;
}

/** 色の 字（k 紺・w 白・c C 鼻の まわり・n N 鼻・r t 口・p P 手・z ねぼうし） */
const PAL: Readonly<Record<string, string>> = { k: NAVY, w: "#ffffff", l: "#c9d3e6", c: "#fbe6cb", C: "#e8c49c", n: "#ee82b4", N: "#c4568f", r: "#7a2438", t: "#f28aa5", p: "#f6b7a0", P: "#d98a74", z: "#8e7cf0", h: "#f7b5d2", b: "#3b5cc4", o: "#f39a2b", g: "#5fae8a", G: "#3f8a6b", T: "#8a5a22" };
type Skin = readonly [base: string, dark: string, light: string];
const BROWN: Skin = ["#a06b3b", "#7d4e28", "#c08d58"];
const GOLD: Skin = ["#f7cf3a", "#e39f22", "#fff0a0"];
type Face = "hungry" | "blink" | "gape" | "chew" | "happy" | "sad" | "sleep" | "angry";
/** からだの 左右の あき（ふくらんだ ほっぺの ぶん） */
const PAD = 8;
/** からだ（まるい 頭・puff 1 左 2 右 3 りょうほうの ほっぺ） */
function body(w: number, h: number, [base, dark, light]: Skin, puff: number, fy: number) {
  const g = grid(w + PAD * 2, h);
  const c = (w - 1) / 2;
  const ry = c * 0.98;
  const inside = (x: number, y: number) => {
    if (y < 0) return false;
    if (Math.abs(x - c) <= (y < ry ? (c + 0.35) * Math.sqrt(Math.max(0, 1 - ((ry - y - 0.15) / ry) ** 2)) : c + 0.35)) return true;
    const cheek = (px: number) => Math.hypot(x - px, y - fy - 6.2) <= w * 0.215;
    return ((puff & 1) > 0 && cheek(1.2)) || ((puff & 2) > 0 && cheek(w - 2.2));
  };
  for (let y = 0; y < h; y++)
    for (let x = -PAD; x < w + PAD; x++) {
      if (!inside(x, y)) continue;
      const [u, v] = [(x - c) / c, y / ry];
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1);
      dot(g, x + PAD, y, edge ? NAVY : u > 0.74 || (v < 1 && u > 0 && Math.hypot(u + 0.22, (1 - v) * 0.9) > 0.97) ? dark : Math.hypot(u + 0.42, v - 0.42) < 0.2 ? light : base);
    }
  return g;
}
/** 鼻の まわり（クリーム色の まる） */
function snout(g: Grid, cx: number, cy: number, rx: number, ry: number) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const r = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (r <= 1) dot(g, x + PAD, y, y > cy + ry * 0.5 || (x > cx + rx * 0.58 && r > 0.7) ? PAL.C : PAL.c);
    }
}
/** 首の バンダナ（c は 色 0〜7・-1 は 白） */
function scarf(g: Grid, w: number, Y: number, c: number) {
  const [a, b] = c < 0 ? ["#ffffff", PAL.l] : [HEX[c], shade(HEX[c])];
  const mid = (w - 1) / 2;
  const half = (y: number) => (y < 2 ? mid : mid - 3 - (y - 2) * (mid / 5.2)) + 0.4;
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.abs(x - mid);
      if (d > half(y)) continue;
      const edge = x === 0 || x === w - 1 || (y > 0 && (y === 6 || d > half(y + 1)));
      dot(g, x + PAD, Y + y, edge ? NAVY : y === 0 || (d < 1.5 && y < 3) ? b : a);
    }
  return g;
}
const EYE: Readonly<Record<string, readonly string[]>> = { open: [".kk.", "kwkk", "kkkk", ".kk."], big: [".kk.", "kwwk", "kwkk", "kkkk", ".kk."], smile: [".kk.", "k..k", "k..k"], shut: ["k..k", ".kk."], sad: [".kk.", "kwkk", ".kk."] };
const EYE2: Readonly<Record<string, readonly string[]>> = { open: ["kk", "wk", "kk"], big: ["kk", "wk", "wk", "kk"], smile: [".k.", "k.k"], shut: ["kk"], sad: ["kk", "wk"] };
const eyeOf = (f: Face) => (f === "gape" ? "big" : f === "chew" || f === "happy" ? "smile" : f === "sleep" || f === "blink" ? "shut" : f === "sad" ? "sad" : "open");
/** 口（nibble は ぱくぱくの 小さい ほう）。M ふつう・S ふたご・L くいしんぼう */
type Size = "M" | "S" | "L";
const MOUTH: Readonly<Record<Size, Readonly<Record<string, readonly string[]>>>> = {
  M: {
    hungry: ["..kkkkk..", ".krwrwrk.", "krrrrrrrk", "krrtttrrk", ".krtttrk.", "..kkkkk.."],
    gape: ["..kkkkk..", ".krwrwrk.", "krrrrrrrk", "krrrrrrrk", "krrtttrrk", ".krtttrk.", "..kkkkk.."],
    nibble: ["", "..kkkkk..", ".krrwrrk.", ".krtttrk.", "..kkkkk.."],
    chew: ["", "...k.k...", "..k.k.k.."],
    happy: ["k.......k", ".k..k..k.", "..kk.kk.."],
    sad: ["", "...kkk...", "..k...k.."],
    sleep: ["", "...kkk...", "...krk...", "....k...."],
    angry: ["", "..kkkkk..", ".k.....k."],
  },
  S: {
    hungry: [".kkkkk.", "krwrwrk", "krrrrrk", "krtttrk", ".kkkkk."],
    gape: [".kkkkk.", "krwrwrk", "krrrrrk", "krrrrrk", "krtttrk", ".kkkkk."],
    nibble: ["", "..kkk..", ".krtrk.", "..kkk.."],
    chew: ["", "..k.k..", ".k.k.k."],
    happy: ["", ".k.k.k.", "..k.k.."],
    sad: ["", "..kkk..", ".k...k."],
  },
  L: {
    hungry: ["..kkkkkkkkk..", ".krwwrrrwwrk.", "krrwwrrrwwrrk", "krrrrrrrrrrrk", "krrrtttttrrrk", ".krtttttttrk.", "..kkkkkkkkk.."],
    nibble: ["", "...kkkkkkk...", "..krwwrwwrk..", "..krtttttrk..", "...kkkkkkk..."],
    chew: ["", "....k.k.k....", "...k.k.k.k..."],
    happy: ["k...........k", ".k....k....k.", "..kkkk.kkkk.."],
    sad: ["", "...kkkkkkk...", "..k.......k.."],
  },
};
const NOSE: Readonly<Record<Size, readonly string[]>> = { S: [".nnn.", "nwnnN", ".NNN."], M: [".nnnnn.", "nwnnnnN", "nnnnnNN", ".NNNNN."], L: ["..nnnnn..", ".nwwnnnN.", "nnwnnnnNN", "nnnnnnNNN", ".NNNNNNN."] };
/** もぐら。size：M ふつう・S ふたごの 1 ぴき・L くいしんぼう／col：バンダナの 色／frame：口を ぱくぱく */
function mole(size: Size, face: Face, puff: number, col: number, skin: Skin = BROWN, frame = 0) {
  // はば・たかさ・かおの 上・目の 高さ・目 2 つ・鼻・口・バンダナの 高さ・鼻の まわり
  const [w, h, fy, eyeY, x1, x2, nx, ny, mx, my, sy, cy, rx, ry] = { M: [27, 36, 8, 8, 5, 18, 10, 11, 9, 15, 22, 16.4, 8.4, 5], S: [17, 30, 4, 5, 4, 11, 6, 7, 5, 10, 17, 12.2, 5.6, 4.1], L: [37, 42, 10, 9, 8, 25, 14, 11, 12, 17, 27, 19.4, 11.6, 6.8] }[size];
  const g = body(w, h, skin, puff, fy);
  snout(g, (w - 1) / 2, cy, rx, ry);
  const e = eyeOf(face);
  const eye = (size === "S" ? EYE2 : EYE)[e] ?? EYE2.open;
  const ey = eyeY + (e === "big" ? -1 : e === "smile" ? 1 : e !== "shut" ? 0 : size === "S" ? 1 : face === "sleep" ? 3 : 2);
  stamp(g, eye, PAL, x1 + PAD - (size === "S" && eye[0].length > 2 ? 1 : 0), ey);
  stamp(g, eye, PAL, x2 + PAD, ey);
  const brow = face === "angry" ? [[4, 6], [5, 6], [6, 7], [7, 7], [8, 8]] : face === "sad" && size === "M" ? [[4, 7], [5, 6], [6, 6]] : [];
  for (const [x, y] of brow) for (const X of [x, w - 1 - x]) dot(g, X + PAD, y, NAVY);
  // ほっぺの 赤（ふくらんだ ほうは 外へ）
  const [cw, ch, cx] = { S: [2, 1, 1], M: [3, 2, 2], L: [4, 2, 3] }[size];
  const red = face === "angry" ? HEX[0] : "#f2937e";
  for (let x = cx; x < cx + cw; x++)
    for (let y = fy + 6; y < fy + 6 + ch; y++) {
      dot(g, x + PAD - (puff & 1 ? 2 : 0), y, red);
      dot(g, w - 1 - x + PAD + (puff & 2 ? 2 : 0), y, red);
    }
  stamp(g, NOSE[size], PAL, nx + PAD, ny);
  const m = MOUTH[size];
  stamp(g, (frame ? m.nibble : m[face]) ?? m.hungry, PAL, mx + PAD, my);
  return scarf(g, w, sy, col);
}
const paw = (right: boolean) => stamp(grid(8, 5), ["..kkkkk.", ".kpppppk", "kppPpPpk", "kpkppkpk", ".k.kk.k."], PAL, 0, 0, right);
const cap = () => stamp(grid(21, 9), ["......kkkkkk........", "....kkzzzzzzkk......", "...kzzwzzzwzzzkk....", "..kzzzzzwzzzzzzzkkk.", ".kzwzzzzzzzwzzzzkwwk", ".kzzzzwzzzzzzzzkwwwwk", "kwwwwwwwwwwwwwwkkwwk", "klwwwwwwwwwwwwwlkkk.", ".kkkkkkkkkkkkkkk...."], PAL, 0, 0);
/** しろ（あなから 顔。giggle は くすくす・arm は ふる 手） */
const SHIRO = ["......kkkkkkkkkkkkk.....", "......kwwwwwwwwwwwwk....", "......kwwwwwwwwwwwwlk...", "......kwwwwwwwwwwwwllk..", "...kkkkkkkkkkkkkkkkkkkk.", "..kwwwwwwwwwwwwwwwwwwwwk", ".kwwwwwwwwwwwwwwwwwwwwwk", ".kwwklllllllllllllllllk.", "kwwk..kwwwwwwwwwwwwwwk..", "kwk...kwwwwwwwwwwwwwwk.."];
const SHIRO_A = [".k....kwwwwwkkwwwwkkwk..", "......kwwwwwkkwwwwkkwk..", "......kwwwwwkkwwwwkkwk..", "......kwwwwwwwwwwwwwwk..", "......kwwwwwwwwkkkwwwk.."];
const SHIRO_B = [".k....kwwwwwkkwwwwkkwk..", "......kwwwwkwwkwwkwwkk..", "......khhwwwwwwwwwwhhk..", "......khhwwwwkkkkwwhhk..", "......kwwwwwwkttkwwwwk..", "......kwwwwwwwkkwwwwwk.."];
function shiro(giggle: boolean, arm: number) {
  const top = [...SHIRO, ...(giggle ? SHIRO_B : SHIRO_A)];
  const g = stamp(grid(30, 32), [...top, ...Array<string>(32 - top.length).fill("......kwwwwwwwwwwwwwwk..")], PAL, 0, 0);
  for (let j = 0; j < 5; j++) for (const d of [0, 1]) dot(g, 22 + j, 17 - j * (arm ? 2 : 1) + d + (arm ? 1 : 0), NAVY);
  return g;
}

/* ── まわり（160 × 200 マス） ── */

const [W, H] = [160, 200];
const holeAt = (i: number): readonly [number, number] => [30 + (i % 3) * 50, 80 + Math.floor(i / 3) * 45];
/** かごの おいもの 場所 */
const slotAt = (k: number): readonly [number, number] => [66 + k * 9, 187 + (k % 2)];
const DAY = { sky: ["#cde7fb", "#d9edfc", "#e6f3fd"], line: "#bcdcf4", hill: "#f7fbff", top: "#b9d3ea", snow: "#eaf3fd", spot: "#d2e2f3", mound: "#ffffff", rim: "#a9c1dc", low: "#d7e5f4", pine: ["#5fae8a", "#3f8a6b", "#ffffff"], rope: NAVY, star: false };
const NIGHT: typeof DAY = { sky: ["#1b2148", "#232a58", "#2c3568"], line: "#2b3364", hill: "#5d6ba3", top: "#8fa0d0", snow: "#8fa3cf", spot: "#7c90bf", mound: "#c3d1ee", rim: "#5f70a4", low: "#a5b6dc", pine: ["#37705f", "#24503f", "#dfe8fa"], rope: "#9fb0de", star: true };
const PINE = ["......k......", ".....kwk.....", "....kwwwk....", "....kGwgk....", "...kGggggk...", "..kGggwwggk..", "...kkGggkk...", "...kwwGggk...", "..kGggggggk..", ".kGggggwwggk.", "kGggwgggggggk", ".kkkGggggkkk.", "..kwwGgggwk..", ".kGgggggggwk.", "kGgggwwggggwk", "kkkkkkkkkkkkk", ".....kTk.....", ".....kTk....."];
/** あな（lip：手前の ふちだけ。もぐらの 前に かさねる） */
function hole(g: Grid, cx: number, cy: number, t: typeof DAY, lip: boolean) {
  for (let y = -11; y <= 11; y++)
    for (let x = -24; x <= 24; x++) {
      const r = (x / 18) ** 2 + (y / 5.6) ** 2;
      const m = (x / 23.5) ** 2 + ((y - 0.5) / 9.6) ** 2 - 0.045 * Math.sin(Math.atan2(y, x) * 7 + 1);
      if (m > 1 || (lip && (y < 0 || r <= 1))) continue;
      const c = r <= 1 ? (r > 0.86 ? "#2a1c30" : y < -3 ? "#7a4d2b" : y < -1.6 ? "#573622" : "#33213a") : m > 0.9 ? t.rim : r < 1.22 ? "#9a6b42" : y > 5.5 || m > 0.8 ? t.low : t.mound;
      dot(g, cx + x, cy + y, c);
    }
  return g;
}
/** 紙の 雪の 野原（けい線の 空・雪の 山・木・8 色の 紙ふぶき・あな 9 つ） */
function field(t: typeof DAY) {
  const g = grid(W, H);
  for (let x = 0; x < W; x++) {
    const h = Math.round(25 - 5 * Math.sin(x / 17 + 0.6) - 3 * Math.sin(x / 7.5));
    for (let y = 0; y < H; y++) dot(g, x, y, y > 37 ? ((x * 7 + y * 13) % 61 === 0 || (x * 11 + y * 5) % 97 === 3 ? t.spot : t.snow) : y === 37 ? t.rim : y > h ? t.hill : y === h ? t.top : y % 9 === 8 ? t.line : t.sky[Math.min(2, Math.floor(y / 10))]);
  }
  if (t.star) {
    for (let i = 0; i < 26; i++) dot(g, (i * 47 + 11) % 158, (i * 11) % 19, i % 3 ? "#8f9ac6" : HEX[i % 8]);
    for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) if (Math.hypot(x - 5, y - 5) < 5.2 && Math.hypot(x - 8, y - 3) > 4.4) dot(g, 146 + x, 3 + y, "#fff3b0");
  }
  const pal = { ...PAL, g: t.pine[0], G: t.pine[1], w: t.pine[2] };
  stamp(g, PINE, pal, 4, 21);
  stamp(g, PINE, pal, 20, 25);
  const spots = Array.from({ length: 9 }, (_, i) => holeAt(i));
  for (let i = 0; i < 26; i++) {
    const [x, y] = [(i * 53 + 9) % 156, 42 + ((i * 37) % 142)];
    if (spots.some(([cx, cy]) => Math.abs(x - cx) < 25 && Math.abs(y - cy) < 11)) continue;
    const c = t.star ? shade(HEX[i % 8], 0.2) : HEX[i % 8];
    dot(g, x, y, c);
    if (i % 2) dot(g, x + 1, y, c);
  }
  for (const [x, y] of spots) hole(g, x, y, t, false);
  return g;
}
const SPUD = [["....kkkkk...", "..kkrrrrrkk.", ".krrhhrrrryk", "krrrrrrerryk", "krerrrrrrrk.", ".krrrrrrkk..", "..kkkkkk...."], ["......kkkk..", "....kkrryyk.", "...krhrrryk.", "..krhrrrrk..", ".krrrrerk...", ".krrrrrrk...", ".kerrrrk....", "..krrkk.....", "...kk......."]];
/** おいも（k 0〜3：くるくる まわる むき） */
const potato = (k: number) => stamp(grid(12, 9), SPUD[k % 2], { k: NAVY, r: "#b84a70", h: "#e08aa8", e: "#8a2f52", y: "#ffdf7a" }, 0, 0, k > 1);
const BASKET = ["kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk", "kyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyk", ".kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.", ".kyyYyyyYyyyYyyyYyyyYyyyYyyyYyyyYyyyYk.", ".kYyyyyYyyyyYyyyyYyyyyYyyyyYyyyyYyyyyk.", ".kyyyYyyyyYyyyyYyyyyYyyyyYyyyyYyyyyYyk.", "..kYyyyYyyyYyyyYyyyYyyyYyyyYyyyYyyyYk..", "..kyyYyyyYyyyYyyyYyyyYyyyYyyyYyyyYyyk..", "..kYyyyyYyyyyYyyyyYyyyyYyyyyYyyyyYyyk..", "...kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk..."];
/** ゆきだるま（c は ぼうしと マフラーの 色・happy は にこにこ ばんざい） */
const MAN = ["......kkkkkkk.....", "......kcccccCk....", "......kcccccCk....", "......kwwwwwwk....", "....kkkkkkkkkkkk..", "......kwwwwwwk....", ".....kwwwwwwwwk...", "....kwwkwwwkwwwk..", "....kwwkwwwkwwwk..", "....kwwwwoookwwk..", "....kwwkwwwwkwwk..", ".....kwwkkkkwwk...", "....kcccccccccCk..", "...kkkkCcccCkkkk..", "T..kwwwkccCkwwwwkT", ".TkwwwwkccCkwwwwT.", "..kTTwwwkkkwwwTTk.", "..kwwwwwwkwwwwwwk.", "..kwwwwwwwwwwwwwk.", "..klwwwwwkwwwwwlk.", "..kllwwwwwwwwwllk.", "...kllllwwwllllk..", "....kkkkkkkkkkk..."];
const MAN_UP: Readonly<Record<number, string>> = { 7: "....kwkwkwkwkwwk..", 8: "....kwwwwwwwwwwk..", 11: ".....kwwkrrkwwk...", 12: "T...kcccccccccCk.T", 13: ".T.kkkkCcccCkkkkT.", 14: "..TkwwwkccCkwwwT..", 15: "..kwwwwkccCkwwwwk.", 16: "..kwwwwwkkkwwwwwk." };
const snowman = (c: number, happy: boolean) => stamp(grid(18, 23), MAN.map((r, y) => (happy && MAN_UP[y]) || r), { ...PAL, r: HEX[0], c: c < 0 ? "#e4ebf6" : HEX[c], C: c < 0 ? "#b9c6dd" : shade(HEX[c]) }, 0, 0);
/** 空の はた（k は 色・-1 は 白。edge は ふちの 色） */
function flag(k: number, edge: string) {
  const g = grid(10, 10);
  const half = (y: number) => 4.6 - y * 0.48;
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 10; x++) {
      const d = Math.abs(x - 4.5);
      if (d <= half(y)) dot(g, x, y, y === 0 || d > half(y + 1) ? edge : k < 0 ? (x > 5 ? "#dbe5f3" : "#ffffff") : x > 5 ? shade(HEX[k], 0.18) : HEX[k]);
    }
  return g;
}
/** おれいの 花（k は 色）と、あなの まわりの 植える 場所（根もと。すこしずつ ずらす） */
const bloom = (k: number) => stamp(grid(7, 9), ["..cc...", ".cccccc", "cccyycc", ".ccyycd", ".cccccd", "..dd.d.", "...g...", ".g.g...", "..gg..."], { c: HEX[k], d: shade(HEX[k], 0.2), y: k === 2 ? "#ffffff" : "#fff6c9", g: "#3f9a68" }, 0, 0);
const PLOT: readonly (readonly [number, number])[] = [[-20, 11], [20, 11], [-11, 14], [11, 14], [-19, 21], [19, 21]];
const plotAt = (i: number, k: number): readonly [number, number] => [holeAt(i)[0] + PLOT[k][0] + ((i * 7 + k * 5) % 5) - 2, holeAt(i)[1] + PLOT[k][1] + ((i * 5 + k * 3) % 3) - 1];
/** もみの木の かざり（木の 左上から）と 星 */
const DECO: readonly (readonly [number, number])[] = [[7.5, 5.5], [4, 8.5], [9, 9.5], [5.5, 12], [10, 14], [3, 14]];
const STAR = ["...k...", "..kyk..", "kkkykkk", "kyyyyyk", ".kyyyk.", "kyykyyk", "kkk.kkk"];
/** ダンスの あかり（紙ふぶきの ような まるい 色） */
function glow(k: number) {
  const g = grid(36, 15);
  for (let y = 0; y < 15; y++) for (let x = 0; x < 36; x++) if (((x - 17.5) / 18) ** 2 + ((y - 7) / 7.5) ** 2 <= 1 - ((x + y) % 2) * 0.16) dot(g, x, y, HEX[k]);
  return g;
}
const HAND = ["...kk.......", "..kwwk......", "..kwwk......", "..kwwkkk....", "..kwwkwwkk..", "kkkwwwwwwwk.", "kwwkwwwwwwwk", ".kwwwwwwwwwk", "..kwwwwwwwwk", "...kwwwwwwk.", "....kkkkkk.."];
/** 小さな もぐらの 顔（数の よこ。sprites.tsx の 色の 字） */
const ICON = ["....kkkkkkk....", "..kkTTTTTTTkk..", ".kTttTTTTTTTTk.", ".kTtTTTTTTTTTk.", "kTTkkTTTTTkkTTk", "kTTkkThhhTkkTTk", "kTTTTwhhhwTTTTk", "kThTwwwwwwwThTk", "kTTTwwkkkwwTTTk", "kTTTwwkrkwwTTTk", "kTTTTwwkwwTTTTk", "kwwwwwwwwwwwwwk", ".kkkwwwwwwwkkk.", "....kkkkkkk...."];
/** 8 色の はた（よこの 案内。字は 8 色の じゅん） */
const FLAGS = ["kkkkkkkkk", ".kccccck.", ".kccccck.", "..kccck..", "..kccck..", "...kck...", "...kck...", "....k...."].map((r) => [..."roygsbph"].map((c) => r.replaceAll("c", c)).join(""));
/** なかまの 図（なかま・名前・ひとこと・上の 帯の 色） */
const LEGEND: readonly (readonly [Kind, string, string, number])[] = [
  ["mole", "もぐら", "おいも 1\u00a0こ", 1],
  ["pair", "ふたご", "1\u00a0こずつ", 3],
  ["big", "くいしんぼう", "おいも 3\u00a0こ", 0],
  ["gold", "きんの もぐら", "3\u00a0びきぶん！", 2],
  ["sleep", "ねてる もぐら", "しーっ！ あげない", 6],
  ["shiro", "しろ", "おすと くすくす", 4],
];

/* ───── 遊び（canvas） ───── */

type Phase = "ready" | "live" | "bow" | "over";
type Result = { n: number; best: boolean; coins: number; gold: number };
/** bump：時計の よこに 出る ＋2・−1（k は かさならない ための 番号） */
type Ui = { pace: Pace; phase: Phase; held: boolean; left: number; n: number; bump: { s: string; k: number } | null; result: Result | null };
const UI0: Ui = { pace: "futsu", phase: "ready", held: false, left: ROUND, n: 0, bump: null, result: null };
/** show：はじめた・つづけた とき、箱を ぜんぶ 見える 所へ・name：あなの ボタンの 名前 */
type Hooks = { ui(p: Partial<Ui>): void; say(t: string): void; show(): void; name(i: number, t: string): void };
type Pop = { t: number; x: number; y: number; s: string; c: string; size: number; life: number };
type Bit = { x: number; y: number; vx: number; vy: number; t: number; life: number; d: number; c: string; g: number };
type Art = { c: CanvasRenderingContext2D; bg: HTMLCanvasElement; lip: HTMLCanvasElement; spr: Map<string, HTMLCanvasElement>; font: string };
type Game = ReturnType<typeof createGame>;
/** その 回に はじめて 出た なかまの しょうかい（空の 札。上から 顔が のぞく） */
const HELLO: Partial<Record<Kind, string>> = { pair: "ふたご！ 1\u00a0こずつ", sleep: "しーっ！ あげないで", shiro: "しろ！ おしてみて", gold: "きんの もぐら！ +3", big: "くいしんぼう！ 3\u00a0こ" };
const NAMES: Readonly<Record<Kind, string>> = { mole: "おなかの すいた もぐら", pair: "おなかの すいた ふたご", big: "くいしんぼうの もぐら", gold: "きんの もぐら", sleep: "ねている もぐら。あげない", shiro: "しろ" };
/** canvas に 書く 字（ドットの 字の 形を 先に よみこむ） */
const CHARS = `ドレミファソラシもぐらダンス！ごちそうさまみんなたべたまんぷく${Object.values(HELLO).join("")}おいもちょうだい！すぅ…しーっくすびょう−+0123456789ぴきびひスタートやあ！あれ？まってね〜むにゃ♪`;
/** もぐら ダンスの 曲（この ページの ための 短い 曲。上は 0.2 秒・下は 0.4 秒ずつ） */
const TUNE_HI = [12, 7, 9, 7, 12, 14, 16, 14, 12, 9, 7, 12];
const TUNE_LO = [-12, -5, -12, -5, -7, -5];

function createGame(cv: HTMLCanvasElement, hooks: Hooks) {
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => mqCalm.matches;
  let art: Art | null = null;
  let [S, gone, held, seen, baked, auto] = [1, false, false, true, "", false];
  let pace: Pace = "futsu";
  let phase: Phase = "ready";
  let w = newWorld(rand);
  let [raf, last, acc, slowAt, payT, overAt, cost] = [0, 0, 0, -9, 0, 0, 0];
  let [left, reached, runCoins, activeAt, emptyAt] = [ROUND, 0, 0, 0, -9];
  /** 空の はた（色づいた 数・かわった 時・その 前の 数）・ゆきだるま（とんだ 時・色・ひとこと）・おいもを なげた 時 */
  let [flags, flagAt, lost, manAt, manC, manSay, tossAt, bumps] = [0, -9, 0, -9, -1, "", -9, 0];
  /** 空の 大きな 字（ダンス・ごちそうさま）・しょうかいの 札 */
  let sky: { s: string; t: number } | null = null;
  let hello: { kind: Kind; t: number } | null = null;
  /** あなごと：しろの「やあ！」の 時・ぷるっと した 時・なげた しるしの わ（時と 色）・ボタンの 名前 */
  const talk = Array<number>(9).fill(-9);
  const wig = Array<number>(9).fill(-9);
  const rings: { i: number; t: number; c: string }[] = [];
  const blooms: { i: number; k: number; c: number; t: number }[] = [];
  const named = Array<string>(9).fill("");
  let tune: Bus | null = null;
  const pops: Pop[] = [];
  const bits: Bit[] = [];
  const snow: number[][] = [];
  const due: { at: number; f: () => void }[] = [];
  const owe = { track: false, unlock: false, coins: 0 };
  /** はじめの 1 ぴきが まん中で 待っている（時計は つづきから） */
  function ready() {
    const t = w.t;
    w = newWorld(rand);
    w.t = t;
    w.holes[4] = newGuest("mole");
  }
  ready();

  /* ── きらきら・字 ── */

  const later = (sec: number, f: () => void) => void due.push({ at: w.t + sec, f });
  /** 上の まん中の あなの すぐ 上に、しょうかいの 札が 出ている */
  const under = (i: number) => i === 1 && !sky && !!hello && w.t - hello.t < 2.3;
  /** 字を うかべる（同じ 所の 字は 入れかえる） */
  function pop(x: number, y: number, s: string, c = "#ffffff", size = 9, life = 0.8) {
    const j = pops.findIndex((p) => p.x === x && p.y === y);
    if (j >= 0) pops.splice(j, 1);
    pops.push({ t: w.t, x, y, s, c, size, life });
  }
  /** つぶ（c は 色。null なら 8 色・v は いきおい・g は おちる 力） */
  function burst(x: number, y: number, k: number, c: string | null, v = 40, g = 120, d = 1.6, life = 0.6) {
    if (bits.length > 110) return;
    for (let j = 0; j < (calm() ? Math.ceil(k / 3) : k); j++) {
      const a = (j / k) * Math.PI * 2 + rand();
      const q = calm() ? 8 : v * (0.6 + rand() * 0.6);
      bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q * 0.8 - (calm() ? 0 : v * 0.5), t: w.t, life: life * (0.7 + rand() * 0.5), d: d * (0.8 + rand() * 0.5), c: c ?? HEX[j % 8], g: calm() ? 0 : g });
    }
  }
  const puff = (x: number, y: number, k: number) => burst(x, y, k, mqDark.matches ? "#e4ecfb" : "#ffffff", 26, 90, 2.4, 0.42);
  /** おれいの 花を 1 本（場所が なくなったら、いちばん 古い 花を うえかえる） */
  function plant(i: number, c: number) {
    const old = blooms.findIndex((b) => b.i === i);
    const n = blooms.filter((b) => b.i === i).length;
    // まん中の 下は、かごが あるので 4 本まで
    const k = n < (i === 7 ? 4 : PLOT.length) ? n : blooms.splice(old, 1)[0].k;
    blooms.push({ i, k, c: c % 8, t: w.t });
  }

  /* ── 絵 ── */

  function spr(key: string, make: () => Grid) {
    let img = art?.spr.get(key);
    if (!img && art) art.spr.set(key, (img = bake(make())));
    return img ?? null;
  }
  function layout() {
    const r = cv.getBoundingClientRect();
    if (!art || r.width < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    S = cv.width / W;
    draw();
  }
  function rebake() {
    if (!art || baked === `${mqDark.matches}`) return;
    baked = `${mqDark.matches}`;
    const t = mqDark.matches ? NIGHT : DAY;
    art.bg = bake(field(t));
    art.lip = bake(hole(grid(49, 12), 24, 0, t, true));
  }
  /** 絵を 置く（rows だけ 上から・z 倍。z は 下の まん中から） */
  function put(img: HTMLCanvasElement | null, x: number, y: number, rows = 99, z = 1) {
    if (!art || !img) return;
    const h = Math.min(rows, img.height);
    const [W1, H1] = [img.width * S * z, h * S * z];
    art.c.drawImage(img, 0, 0, img.width, h, Math.round(x * S + (img.width * S - W1) / 2), Math.round(y * S + h * S - H1), Math.round(W1), Math.round(H1));
  }
  function sq(x: number, y: number, d: number, col: string, a = 1) {
    if (!art) return;
    art.c.globalAlpha = a;
    art.c.fillStyle = col;
    art.c.fillRect(Math.round((x - d / 2) * S), Math.round((y - d / 2) * S), Math.ceil(d * S), Math.ceil(d * S));
    art.c.globalAlpha = 1;
  }
  /** 字（紺の ふちどり・canvas の 中に おさめる） */
  function text(t: string, x: number, y: number, size: number, fill: string) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(12, Math.round(size * S));
    Object.assign(c, { font: `${px}px ${font}`, textAlign: "center", textBaseline: "middle", lineJoin: "round", lineWidth: Math.max(3, px * 0.28), strokeStyle: NAVY, fillStyle: fill });
    const half = c.measureText(t).width / 2 + 4;
    const X = Math.min(cv.width - half, Math.max(half, x * S));
    const Y = Math.min(cv.height - px * 0.7, Math.max(px * 0.7, y * S));
    c.strokeText(t, X, Y);
    c.fillText(t, X, Y);
  }
  /** 8 色の 大きな 字（1 文字ずつ はねる） */
  function rainbow(t: string, x: number, y: number, size: number, at: number) {
    if (!art) return;
    const { c, font } = art;
    c.font = `${Math.round(size * S)}px ${font}`;
    const ws = [...t].map((ch) => c.measureText(ch).width / S);
    let X = x - ws.reduce((a, b) => a + b, 0) / 2;
    [...t].forEach((ch, i) => {
      const k = calm() ? 1 : Math.min(1, Math.max(0, (w.t - at - i * 0.03) / 0.16));
      if (k > 0 && ch.trim()) text(ch, X + ws[i] / 2, y - (calm() ? 0 : Math.abs(Math.sin((w.t - at) * 7.85 + i * 0.5)) * 3 - (1 - k) * 10), size, HEX[i % 8]);
      X += ws[i];
    });
  }
  /** ふきだしの 形（x, y は まん中・r は かどの まる・tail は しっぽの 先） */
  function balloon(x: number, y: number, bw: number, bh: number, r: number, tail?: readonly [number, number]) {
    if (!art) return;
    const { c } = art;
    Object.assign(c, { fillStyle: "#ffffff", strokeStyle: NAVY, lineWidth: Math.max(2, S * 1.6), lineJoin: "round" });
    const box = new Path2D();
    const shape = [box];
    if (box.roundRect) box.roundRect((x - bw / 2) * S, (y - bh / 2) * S, bw * S, bh * S, r * S);
    else box.rect((x - bw / 2) * S, (y - bh / 2) * S, bw * S, bh * S);
    if (tail) {
      const [ux, uy] = [tail[0] - x, tail[1] - y];
      const q = 7 / Math.hypot(ux, uy);
      shape.push(new Path2D(`M${(x - uy * q) * S} ${(y + ux * q) * S}L${tail[0] * S} ${tail[1] * S}L${(x + uy * q) * S} ${(y - ux * q) * S}z`));
    }
    // ふちを 先に ぜんぶ、つぎに 中を ぬる（つなぎめに 線が のこらない）
    for (const p of shape) c.stroke(p);
    for (const p of shape) c.fill(p);
  }
  /** ふきだしの 字（x, y は しっぽの 先・tail：しっぽ） */
  function speech(s: string, x: number, y: number, tail = true) {
    if (!art) return;
    const { c, font } = art;
    const px = Math.max(13, Math.round(7.4 * S));
    c.font = `${px}px ${font}`;
    const [bw, bh] = [(c.measureText(s).width + px * 1.1) / S, (px * 1.6) / S];
    const X = Math.min(W - bw / 2 - 2, Math.max(bw / 2 + 2, x));
    const Y = Math.max(bh / 2 + 1.5, y - 3 - bh / 2);
    balloon(X, Y, bw, bh, bh / 2, tail ? [x, Y + bh / 2 + 3] : undefined);
    Object.assign(c, { fillStyle: NAVY, textAlign: "center", textBaseline: "middle" });
    c.fillText(s, X * S, Y * S + px * 0.05);
  }
  /** あなの 中の 絵（あなの まん中から lx, ly マス。dy だけ しずむ・sx, sy で のびちぢみ・手前の ふちより 下は 切る） */
  function rise(img: HTMLCanvasElement | null, i: number, lx: number, ly: number, dx: number, dy: number, sx: number, sy: number) {
    if (!art || !img) return;
    const [cx, cy] = holeAt(i);
    const [X, Y] = [cx + dx + lx * sx, cy + dy + ly * sy];
    const vis = Math.min(img.height, Math.floor((cy + 6 - Y) / sy));
    if (vis <= 0) return;
    const [x0, y0] = [Math.round(X * S), Math.round(Y * S)];
    art.c.drawImage(img, 0, 0, img.width, vis, x0, y0, Math.round((X + img.width * sx) * S) - x0, Math.round((Y + vis * sy) * S) - y0);
  }
  /** もぐらの 顔（j ぴき目・more は もっと ほしい＝くいしんぼう） */
  function faceOf(g: Guest, j: number, more = false): Face {
    const b = g.bites[j];
    const a = b ? w.t - b.at : 9;
    if (b && (!more || a < 0.3)) return a < 0.5 ? "chew" : "happy";
    return g.st === "out" ? "sad" : g.sent > 0 && (more || j < g.bites.length + g.sent) ? "gape" : "hungry";
  }
  /** なかまを 描く */
  function guest(g: Guest, i: number) {
    if (!art) return;
    const [t, still] = [g.t, calm()];
    const tall = g.kind === "big" ? 38 : g.kind === "sleep" ? 36 : 32;
    let [dx, dy, sx, sy] = [0, 0, 1, 1];
    const bite = g.bites[g.bites.length - 1];
    const ate = bite ? w.t - bite.at : 9;
    if (!still) {
      if (g.st === "in") {
        // とびだす（いきおいで すこし のびて、もどる）
        const k = t / RISE - 1;
        dy = -tall * k * k * (2.4 * k + 1.4);
        sy = 1 + 0.12 * Math.sin((t / RISE) * Math.PI);
        sx = 2 - sy;
      } else if (g.st === "out") {
        // ぴょこっと のびてから、すとん
        const k = t / SINK;
        dy = k < 0.3 ? -3 * Math.sin((k / 0.3) * Math.PI * 0.5) : -3 + (tall + 4) * ((k - 0.3) / 0.7) ** 2;
      } else if (g.dance) {
        // ダンス（となりと はんたいに はねる。けっかの あとは だんだん しずかに）
        const k = phase === "over" ? Math.min(1, Math.max(0, (activeAt + 6 - w.t) / 0.8)) : 1;
        const beat = w.t * 2.5 * Math.PI + (i % 2) * Math.PI;
        dy = -Math.abs(Math.sin(beat)) * 5 * k;
        dx = Math.sin(beat) * 2.4 * k;
        sy = 1 + 0.07 * Math.sin(beat * 2) * k;
        sx = 2 - sy;
      } else if (g.kind === "sleep" && g.st === "up") sy = 1 + 0.025 * Math.sin(t * 3);
      else if (g.st === "woke") {
        dx = t < 0.5 ? (Math.floor(t * 22) % 2 ? 1.4 : -1.4) : 0;
        dy = -2 * Math.max(0, 1 - t / 0.2);
      } else if (g.st === "giggle") {
        dy = -Math.abs(Math.sin(t * 11)) * 3;
        dx = Math.sin(t * 22) * 0.8;
      } else if (g.sent > 0) [sx, sy] = [0.98, 1.05];
      else if (g.st === "up") {
        // ゆらゆら（もうすぐ ひっこむ ときは そわそわ）
        sy = 1 + 0.02 * Math.sin(t * 7 + i);
        if (g.stay - t < 0.4 && g.kind !== "shiro") dx = Math.floor(t * 16) % 2 ? 0.7 : -0.7;
      }
      if (ate < 0.5 && !g.dance) {
        // ごっくん：ぺしゃ → ぷるん → もぐもぐ
        const q = ate < 0.14 ? -0.14 * Math.sin((ate / 0.14) * Math.PI) : 0.045 * Math.sin(ate * 34);
        [sx, sy] = [1 - q * 0.9, 1 + q];
      }
      const z = w.t - wig[i];
      if (z < 0.3) dx += Math.sin(z * 42) * 1.6 * (1 - z / 0.3);
    } else if (g.st === "out" && t > SINK * 0.5) return;
    const chew = (j: number) => ((g.bites[j] ? w.t - g.bites[j].at : 9) < 0.1 ? 3 : 1 + (Math.floor(w.t * 8.5 + j) % 2));
    const frame = still ? 0 : Math.floor((w.t + i * 0.13) * 3.4) % 2;
    // ときどき まばたき
    const wink = !still && g.st === "up" && (w.t + i * 0.47) % 1.9 < 0.11;
    const one = (size: Size, face: Face, pf: number, col: number, gold: boolean, frame: number, lx: number, ly: number) => {
      const f = face === "hungry" && wink ? "blink" : face;
      const fr = face === "hungry" ? frame : 0;
      rise(spr(`${size}${f}${pf}${col}${gold ? "g" : ""}${fr}`, () => mole(size, f, pf, col, gold ? GOLD : BROWN, fr)), i, lx - PAD, ly, dx, dy, sx, sy);
    };
    if (g.kind === "shiro") rise(spr(`s${g.st === "giggle" ? 1 : 0}${frame}`, () => shiro(g.st === "giggle", frame)), i, -14, -18, dx, dy, sx, sy);
    else if (g.kind === "sleep") {
      // ねぼうし（おこすと ぴょんと とぶ）
      const up = g.need < 0;
      one("M", up ? "angry" : "sleep", up ? 3 : 0, -1, false, 0, -13, up ? -25 : -21);
      rise(spr("cap", cap), i, -11, up ? -31 - (still || g.st === "out" ? 0 : 6 * Math.sin(Math.min(1, t / 0.4) * Math.PI)) : -27, dx, dy, sx, sy);
    } else if (g.kind === "pair")
      for (const j of [0, 1]) {
        const f = faceOf(g, j);
        one("S", f, f === "chew" ? chew(j) : 0, g.bites[j]?.c ?? -1, false, (frame + j) % 2, j ? 0 : -17, -22);
      }
    else {
      const n = g.bites.length;
      const big = g.kind === "big";
      const f = faceOf(g, Math.max(0, n - 1), big && g.need > 0);
      one(big ? "L" : "M", f, big ? [0, 1, 3, 3][Math.min(3, n)] : f === "chew" ? chew(n - 1) : 0, bite?.c ?? -1, g.kind === "gold", frame, big ? -18 : -13, big ? -33 : -27);
    }
    const [cx, cy] = holeAt(i);
    put(art.lip, cx - 24, cy);
    // 手（ふちに かける。ダンスの ときは かたほうずつ あげる）
    if (dy < 7 && g.kind !== "shiro" && g.kind !== "pair")
      for (const side of [0, 1]) {
        const lift = g.dance && !still && Math.floor(w.t * 2.5) % 2 === side ? -dy * 1.8 : 0;
        put(spr(`paw${side}`, () => paw(side > 0)), cx + (side ? 1 : -1) * (g.kind === "big" ? 17 : 13) - 3.5 + dx * 0.4, cy + 1 - lift);
      }
  }
  /** おいもの とどく 場所（口） */
  function aim(s: Spud): readonly [number, number] {
    const [cx, cy] = holeAt(s.i);
    const g = w.holes[s.i];
    if (!g || s.empty) return [cx, cy + 3];
    return g.kind === "pair" ? [cx + (s.n ? 8.5 : -8.5), cy - 10] : [cx, cy - (g.kind === "big" ? 13 : 9)];
  }
  /** とんでいる おいも（かごから ぽーんと。うごきを へらす 設定では 口の 前に ぽんと 出る） */
  function flying(s: Spud) {
    if (!art || s.t < 0) return;
    const k = Math.min(1, s.t / FLY);
    const q = s.back ? 1 - k : k;
    const [bx, by] = slotAt((s.i + s.n) % SPUDS);
    const [tx, ty] = aim(s);
    if (calm()) return void (k > 0.35 && put(spr("spud0", () => potato(0)), tx - 6, ty - 4));
    const high = 12 + Math.hypot(tx - bx, ty - by) * 0.13;
    const path = (p: number): readonly [number, number] => [bx + (tx - bx) * p, by + (ty - by) * p - high * 4 * p * (1 - p)];
    for (const j of [3, 2, 1]) sq(...path(Math.min(1, Math.max(0, q - j * 0.07 * (s.back ? -1 : 1)))), 2.6 - j * 0.5, "#ffffff", 0.65 - j * 0.14);
    const [x, y] = path(q);
    const turn = Math.floor(s.t * 24) % 4;
    put(spr(`spud${turn}`, () => potato(turn)), x - 6, y - 4);
    // あなの 中へ おちる・あなから 出てくる
    if (s.empty && q > 0.8) put(art.lip, holeAt(s.i)[0] - 24, holeAt(s.i)[1]);
  }
  /** あなの 上の しるし（すぅ… と 鼻の ふうせん・ほしい おいもの 数・きんの きらきら・しろの ひとこと） */
  function sign(g: Guest, i: number) {
    if (!art || g.st === "out") return;
    const { c } = art;
    const [cx, cy] = holeAt(i);
    const still = calm();
    if (g.kind === "sleep" && g.st === "up") {
      const r = still ? 2.4 : 1.6 + (Math.sin(g.t * 3) + 1) * 1.5;
      Object.assign(c, { fillStyle: "#cdeafc", strokeStyle: NAVY, lineWidth: Math.max(1, S * 0.8), globalAlpha: 0.92 });
      c.beginPath();
      c.arc((cx + 4 + r) * S, (cy - 6 + r * 0.4) * S, r * S, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.globalAlpha = 1;
      text("すぅ…", cx + (i % 3 === 2 ? -14 : 17), cy - 28 - (still ? 0 : Math.sin(g.t * 3) * 1.5), 7.6, "#d9d2ff");
    }
    const more = g.kind === "big" ? g.need - g.sent : 0;
    if (more > 0) {
      // ほしい おいもの 数（上の あなに かからない ように、よこに たてに ならべる）
      const q = i % 3 === 2 ? -1 : 1;
      const [X, h] = [cx + q * 28, more * 8.5 + 4];
      balloon(X, cy - 17, 15, h, 5, [X - q * 10.5, cy - 17]);
      for (let k = 0; k < more; k++) put(spr("spud0", () => potato(0)), X - 6, cy - 17 - h / 2 + 2 + k * 8.5);
    }
    if (g.kind === "gold")
      for (let k = 0; k < 4; k++) {
        const a = still ? 0.3 : (w.t * 1.7 + k * 0.27) % 1;
        const [x, y] = [cx + [-17, 16, -12, 18][k], cy - [24, 20, 6, 8][k]];
        if (a < 0.6) for (const [ox, oy] of [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]]) sq(x + ox, y + oy, ox || oy ? 1 : 1.6, "#fff7c4", Math.sin((a / 0.6) * Math.PI));
      }
    if (g.kind === "shiro" && g.st !== "giggle" && w.t - talk[i] < 1.4 && !under(i)) speech("やあ！", cx, cy - 22);
  }
  /** しょうかいの 札（空の まん中。なかまの 顔が 上から のぞく） */
  function introduce(kind: Kind, a: number) {
    const s = HELLO[kind];
    if (!s) return;
    const k = calm() ? 1 : Math.min(1, a / 0.16);
    const x = 58;
    const y = 35 - 17 * k + (a > 2.1 && !calm() ? (a - 2.1) * 90 : 0);
    if (kind === "pair") for (const j of [0, 1]) put(spr("Shungry0-10", () => mole("S", "hungry", 0, -1)), x - 18 + j * 17 - PAD, y + 1, 35 - y);
    else if (kind === "shiro") put(spr("s00", () => shiro(false, 0)), x - 13, y + 1, 35 - y);
    else if (kind === "sleep") {
      put(spr("Msleep0-10", () => mole("M", "sleep", 0, -1)), x - 13 - PAD, y, 36 - y);
      put(spr("cap", cap), x - 11, y - 6);
    } else if (kind === "big") put(spr("Lhungry0-10", () => mole("L", "hungry", 0, -1)), x - 18 - PAD, y - 1, 37 - y);
    else put(spr("Mhungry0-1g0", () => mole("M", "hungry", 0, -1, GOLD)), x - 13 - PAD, y, 36 - y);
    speech(s, 84, 49, false);
  }
  function draw() {
    if (!art || S < 0.2) return;
    const t0 = clock();
    rebake();
    const { c } = art;
    const t = w.t;
    const still = calm();
    const { rope } = mqDark.matches ? NIGHT : DAY;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(art.bg, 0, 0, cv.width, cv.height);
    // 空の はた（れんぞくの 数だけ 色づく）
    const sag = (x: number) => 3 + Math.sin(((x - 34) / 98) * Math.PI) * 5;
    for (let x = 34; x < 132; x++) sq(x + 0.5, Math.round(sag(x)) + 0.5, 1, rope);
    for (let k = 0; k < 8; k++) {
      const x = 37 + k * 11.5;
      const a = t - flagAt;
      // きれた ときは 右から 1 まいずつ 白へ
      const lit = k < flags || (k < lost && a < (lost - k) * 0.06);
      const wave = still ? 0 : w.dancing ? Math.sin(t * 15.7 + k) * 1.5 : lit && k === flags - 1 && a < 0.3 ? -Math.sin((a / 0.3) * Math.PI) * 3 : 0;
      put(spr(`flag${lit ? k : "w"}${rope}`, () => flag(lit ? k : -1, rope)), x, sag(x + 5) + wave);
    }
    // もみの木（10・20 ぴきで 8 色の かざり、30 ぴきで 星）
    for (const k of [0, 1]) {
      if (reached < GOALS[k]) continue;
      const [x, y] = [4 + k * 16, 21 + k * 4];
      DECO.forEach(([ox, oy], j) => sq(x + ox, y + oy, 2, HEX[(j * 3 + k * 2 + (w.dancing && !still ? Math.floor(t * 2.5) : 0)) % 8]));
      if (reached >= SECRET) put(spr("star", () => stamp(grid(7, 7), STAR, { k: NAVY, y: HEX[2] }, 0, 0)), x + 3, y - 4);
    }
    // ゆきだるま（ダンスの あいだは いっしょに はねる）
    const jump = t - manAt;
    const glad = w.dancing || jump < 1.2;
    const hop = still ? 0 : w.dancing ? Math.abs(Math.sin(t * 7.85)) * 4 : jump < 0.9 ? Math.abs(Math.sin((jump / 0.45) * Math.PI)) * (jump < 0.45 ? 10 : 4) : 0;
    put(spr(`man${manC}${glad ? 1 : 0}`, () => snowman(manC, glad)), 138, 23 - hop);
    // ダンスの あかり
    if (w.dancing)
      for (let k = 0; k < 8; k++) {
        const a = (still ? 0 : t * 1.6) + k * 0.785;
        c.globalAlpha = 0.42;
        put(spr(`glow${k}`, () => glow(k)), 62 + Math.cos(a) * 60, 117 + Math.sin(a * 2) * 50);
        c.globalAlpha = 1;
      }
    // おした しるしの わ（つぎの 音の 色）
    for (let j = rings.length - 1; j >= 0; j--) {
      const k = (t - rings[j].t) / 0.26;
      if (k > 1) {
        rings.splice(j, 1);
        continue;
      }
      const [cx, cy] = holeAt(rings[j].i);
      Object.assign(c, { strokeStyle: rings[j].c, lineWidth: (3.4 - k * 2.6) * S });
      c.beginPath();
      c.ellipse(cx * S, (cy + 0.5) * S, (20 + (still ? 3 : k * 7)) * S, (8 + (still ? 1 : k * 3)) * S, 0, 0, Math.PI * 2);
      c.stroke();
    }
    // なかま（上の 行から）と おれいの 花 → とんでいる おいも → かご
    w.holes.forEach((g, i) => {
      if (g) guest(g, i);
      for (const b of blooms) {
        if (b.i !== i) continue;
        const a = still ? 1 : Math.min(1, (t - b.t) / 0.28);
        const [bx, by] = plotAt(i, b.k);
        put(spr(`bloom${b.c}`, () => bloom(b.c)), bx - 3.5, by - 9 - (w.dancing && !still ? Math.floor(t * 5 + b.k) % 2 : 0), 9, a * (1 + 0.5 * Math.sin(a * Math.PI)));
      }
    });
    for (const s of w.spuds) flying(s);
    const shake = t - emptyAt < 0.3 && !still ? Math.sin((t - emptyAt) * 45) * 1.5 : 0;
    const dip = t - tossAt < 0.08 && !still ? 1 : 0;
    const have = SPUDS - w.spuds.length;
    for (let k = 0; k < have; k++) put(spr(`spud${k}`, () => potato(k)), slotAt(k)[0] - 6 + shake, slotAt(k)[1] - 5 + dip);
    put(spr("basket", () => stamp(grid(40, 10), BASKET, { k: NAVY, y: "#d9a866", Y: "#a9743c" }, 0, 0)), 60 + shake, 190 + dip);
    if (!still && have > 1)
      for (const k of [0, 1]) {
        const a = (t * 0.55 + k * 0.5) % 1;
        sq(72 + k * 15 + Math.sin(a * 7 + k) * 1.6, 183 - a * 10, 1.6, "#ffffff", 0.75 * (1 - a));
      }
    w.holes.forEach((g, i) => g && sign(g, i));
    // つぶ・ゆき
    for (let j = bits.length - 1; j >= 0; j--) {
      const b = bits[j];
      const a = t - b.t;
      if (a > b.life) bits.splice(j, 1);
      else sq(b.x + b.vx * a, b.y + b.vy * a + (b.g * a * a) / 2, b.d * (1 - (a / b.life) * 0.5), b.c, 1 - (a / b.life) ** 3);
    }
    if (!still) for (const f of snow) sq(f[0], f[1], f[4], "#ffffff", 0.9);
    // はじめ：ふきだしと 指の 絵
    if (phase === "ready" && wants(w.holes[4]) > 0) {
      speech("おいも ちょうだい！", 80, 97);
      put(spr("hand", () => stamp(grid(12, 11), HAND, PAL, 0, 0)), 90, 121 + (still ? 0 : Math.round(Math.abs(Math.sin(t * 4)) * 4)));
    }
    // 空の 大きな 字・しょうかいの 札・ゆきだるまの ひとこと
    if (sky) rainbow(sky.s, 85, 34, 13, sky.t);
    else if (hello && t - hello.t < 2.3) introduce(hello.kind, t - hello.t);
    if (manSay && jump < 1.5) speech(manSay, 148, 21 - hop);
    for (let j = pops.length - 1; j >= 0; j--) if (t - pops[j].t > pops[j].life) pops.splice(j, 1);
    for (const p of pops) {
      const a = t - p.t;
      text(p.s, p.x, p.y - (still ? 0 : 7 * (1 - (1 - a / p.life) ** 2)), p.size * (still ? 1 : 1 + 0.45 * Math.max(0, 1 - a / 0.1) - 0.3 * Math.max(0, 1 - (p.life - a) / 0.08)), p.c);
    }
    cost = clock() - t0;
  }

  /* ── 時間（1/120 秒ずつ。止めた あいだは すすまない） ── */

  const busy = () => !held && (phase === "live" || phase === "bow" || w.spuds.length > 0 || bits.length > 0 || pops.length > 0 || due.length > 0 || w.t - activeAt < 6);
  function kick() {
    if (raf || !art || gone || held || !seen || document.hidden) return;
    last = clock();
    raf = window.requestAnimationFrame(loop);
  }
  function loop(now: number) {
    raf = 0;
    if (!art || gone || held || !seen) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    // 止めて つづけた ときは 少し ゆっくりから
    acc += dt * Math.min(1, 0.35 + (w.t - slowAt) / 0.8);
    for (; acc >= DT; acc -= DT) tick();
    names();
    draw();
    if (busy() && !raf) raf = window.requestAnimationFrame(loop);
  }
  function tick() {
    step(w);
    if (auto) autoToss();
    for (let j = 0; j < w.ev.length; j++) happen(w.ev[j]);
    w.ev.length = 0;
    for (let j = 0; j < due.length; j++) if (w.t >= due[j].at) due.splice(j--, 1)[0].f();
    if (phase === "live") {
      const lit = w.danceAt >= 0 ? OCTAVE : Math.min(OCTAVE, w.combo);
      if (lit !== flags) [lost, flags, flagAt] = [flags, lit, w.t];
      const l = Math.max(0, Math.ceil(w.end - w.t));
      if (l !== left) {
        if (l < left && l <= 5 && l > 0) ring("chip", 0.1, [7]);
        left = l;
        hooks.ui({ left });
      }
    }
    if (!calm())
      for (const f of snow) {
        f[1] += f[2] * DT;
        f[0] += Math.sin(w.t * 1.3 + f[3]) * 5 * DT;
        if (f[1] <= H) continue;
        f[0] = rand() * W;
        f[1] = -2;
      }
  }
  /** あなの ボタンの 名前（中の なかまに 合わせて） */
  function names() {
    w.holes.forEach((g, i) => {
      const s = !g || g.st === "out" ? "からっぽ" : g.bites.length && g.need <= 0 ? "もぐもぐ している もぐら" : g.st === "woke" ? "おきて しまった もぐら" : NAMES[g.kind];
      if (s !== named[i]) hooks.name(i, (named[i] = s));
    });
  }
  /** 確かめる用：おなかの すいた もぐらに ぜんぶ あげる（ねてる もぐらには あげない） */
  function autoToss() {
    w.holes.forEach((g, i) => g && g.st === "up" && wants(g) > 0 && throwTo(i));
  }

  /* ── できごと ── */

  function happen(e: Ev) {
    const [x, y] = "i" in e ? holeAt(e.i) : [80, 100];
    if (e.k === "pop") {
      puff(x, y, 6);
      ring("pop", 0.12, [e.kind === "gold" ? 12 : e.kind === "shiro" ? 7 : e.kind === "big" ? -12 : (e.i % 3) * 2 - 5]);
      talk[e.i] = w.t;
      if (e.first) hello = { kind: e.kind, t: w.t };
      if (e.kind !== "gold") return;
      burst(x, y - 14, 8, HEX[2], 46, 60);
      ring("bell", 0.12, [19, 24, 28], 0.05);
    } else if (e.k === "feed") fed(e, x, y);
    else if (e.k === "out") {
      // おれいの 花（きんの もぐらは 3 本・そっと しておいた ねてる もぐらは 紫を 1 本）
      const g = w.holes[e.i];
      const c = g?.bites[g.bites.length - 1]?.c ?? 0;
      if (e.fed) for (let j = 0; j < (e.kind === "gold" ? 3 : 1); j++) plant(e.i, c + j);
      else if (e.kind === "sleep" && g && g.need === 0 && w.live) {
        plant(e.i, 6);
        pop(x, y - 18, "むにゃ…", "#d9d2ff", 7.6, 0.8);
      }
    } else if (e.k === "woke") {
      if (hello?.kind === "sleep") hello = null;
      pop(x, y - 42, "しーっ！", "#ffffff", 10, 1);
      pop(x, y + 15, "−1\u00a0びょう", "#ffb3ad", 8, 1);
      hooks.ui({ bump: { s: "−1", k: ++bumps } });
      burst(x, y - 26, 6, "#e4ebf6", 34, -20, 2, 0.7);
      ring("pluck", 0.22, [-5, -6, -8], 0.09);
      hooks.say("ねている もぐらを おこしちゃった。");
    } else if (e.k === "giggle") {
      pop(x, y - 24, "くすくす", "#ffd3e6", 8.5, 0.9);
      burst(x, y - 14, 6, HEX[7], 36, 30);
      ring("bell", 0.14, [12, 16, 14, 19], 0.06);
      if (!e.bonus) return;
      later(0.2, () => pop(x, y + 15, "+2\u00a0びょう", HEX[4], 9, 1));
      hooks.ui({ bump: { s: "+2", k: ++bumps } });
    } else if (e.k === "empty") {
      puff(x, y, 4);
      ring("pop", 0.1, [-14]);
      later(0.2, () => !w.holes[e.i] && pop(x, y - 8, "あれ？", "#ffffff", 8, 0.7));
    } else if (e.k === "back") puff(x, y, 4);
    else if (e.k === "dance") dance(e.on);
    else if (e.k === "all") {
      sky = { s: "みんな たべた！", t: w.t };
      for (let j = 0; j < 9; j++) burst(holeAt(j)[0], holeAt(j)[1] - 16, 4, null, 40);
      ring("bell", 0.16, [12, 16, 19, 24, 28], 0.06);
    } else if (e.k === "end") bow();
  }
  /** たべた：もぐもぐ・その 色と 音（れんぞくで ドレミファソラシド） */
  function fed(e: Extract<Ev, { k: "feed" }>, x: number, y: number) {
    if (phase === "ready") start();
    const gold = e.kind === "gold";
    const { th } = e;
    const mx = e.kind === "pair" ? x + (th === 2 ? 8.5 : -8.5) : x;
    burst(mx, y - 10, 5, "#ffdf7a", 34, 190, 1.5, 0.5);
    burst(mx, y - 16, gold ? 16 : 6, gold ? null : HEX[e.c], gold ? 62 : 44, 50, gold ? 2 : 1.6, gold ? 0.9 : 0.5);
    // 音の 字は 頭の 上（くいしんぼうは 左から 3 つ ならぶ）。しょうかいの 札の すぐ 下（上の まん中）では、頭の よこへ
    const big = e.kind === "big";
    const beside = under(e.i);
    const [px, py] = beside ? [x + (big || (e.kind === "pair" && th === 1) ? -24 : 24), big ? y - 31 + th * 9 : y - 20] : big ? [x - 24 + th * 12, y - 37] : [mx, y - (e.kind === "pair" ? 26 : 31)];
    pop(px, py, gold ? "+3" : DOREMI[e.c], gold ? HEX[2] : HEX[e.c], gold ? 13 : 9.5);
    if (gold) ring("bell", 0.22, [12, 16, 19, 24], 0.05);
    else ring("box", 0.3, [SCALE[e.c] + 12]);
    ring("pop", 0.07, [-8, -5, -8], 0.12, 0.1);
    // もぐ もぐ（ほっぺの よこに かわりばんこ。くいしんぼうは あなの 下）
    if (big) later(0.16, () => pop(x, y + 15, e.last ? "まんぷく〜" : "もぐもぐ", "#fff3d6", 8, e.last ? 0.9 : 0.5));
    else if (!e.dance && e.kind !== "pair") for (const j of [0, 1]) later(0.14 + j * 0.17, () => pop(x + (j ? 25 : -25), y - 3 - j * 4, "もぐ", "#fff3d6", 7, 0.32));
    hooks.ui({ n: w.n });
    if (gold) saveRec({ ...getRec(), gold: getRec().gold + 1 });
    for (const g of GOALS)
      if (reached < g && w.n >= g) {
        reached = g;
        goal(g);
      }
  }
  /** 1 回で 10・20・30 ぴき：ゆきだるまが ジャンプ・木に かざり。おねがい・ひみつ・コインは けっかが 出てから（あそんでいる とちゅうに ページの ほかの 所を 動かさない） */
  function goal(g: number) {
    [manAt, manSay, manC] = [w.t, `${hiki(g)}！`, (manC + 1) % 8];
    burst(146, 26, 10, null, 46, 60);
    burst(g === 10 ? 10 : 26, 30, 10, null, 30, 30);
    ring("bell", 0.2, [12, 16, 19], 0.07, 0.12);
    if (!tracked) owe.track = tracked = true;
    if (g >= SECRET && !getSaved().found.mogura) owe.unlock = true;
    const rec = getRec();
    if (rec.paid.includes(String(g))) return;
    saveRec({ ...rec, paid: [...rec.paid, String(g)] });
    owe.coins++;
    runCoins++;
  }
  function dance(yes: boolean) {
    tune?.stop();
    tune = null;
    sky = yes ? { s: "もぐら ダンス！", t: w.t } : null;
    if (!yes) return;
    burst(80, 36, 18, null, 70, 60, 2, 0.9);
    if (getSaved().sound) {
      tune = makeBus();
      ring("chip", 0.34, TUNE_HI, 0.2, 0.02, tune);
      ring("pluck", 0.26, TUNE_LO, 0.4, 0.02, tune);
    }
    hooks.say("もぐら ダンス！ みんなに おいもを あげよう。");
  }

  /* ── はじめる・おわる ── */

  /** はじめの 1 ぴきが たべた */
  function start() {
    // まえの けっかの ごほうびが のこっていたら 先に（けっかが 出て すぐ［もういちど］を おした とき）
    payOut();
    begin(w, pace);
    [phase, held, left, reached, runCoins] = ["live", false, ROUND, 0, 0];
    pop(80, 34, "スタート！", "#ffffff", 14, 1);
    hooks.ui({ phase, held, n: 1, left, result: null });
    hooks.say(`はじまり！ ${nb(ROUND, "びょう")}で もぐらに おいもを あげよう。`);
    hooks.show();
  }
  /** じかんに なった：みんなで ごちそうさま → けっか */
  function bow() {
    phase = "bow";
    finale(w);
    tune?.stop();
    tune = null;
    sky = { s: "ごちそうさま！", t: w.t };
    [lost, flags, flagAt] = [0, Math.min(OCTAVE, Math.ceil(w.n / CELL)), w.t];
    w.holes.forEach((g, i) => g && puff(...holeAt(i), 4));
    ring("box", 0.3, [0, 4, 7, 12, 16, 19, 24], 0.08);
    hooks.ui({ phase, left: 0 });
    later(calm() ? 0.6 : 1.5, over);
  }
  function over() {
    if (phase !== "bow") return;
    phase = "over";
    overAt = clock();
    activeAt = w.t;
    sky = null;
    const rec = getRec();
    const best = w.n > rec.best[pace];
    if (best) saveRec({ ...rec, best: { ...rec.best, [pace]: w.n } });
    hooks.ui({ phase, result: { n: w.n, best, coins: runCoins, gold: w.gold } });
    ring("chip", 0.16, SCALE.slice(0, Math.min(OCTAVE, Math.ceil(w.n / CELL))).map((v) => v + 12), 0.09, 0.25);
    if (best) ring("bell", 0.2, [16, 19, 24], 0.08, 1.1);
    hooks.say(`おしまい！ ${hiki(w.n)}に あげたよ。${best ? "さいこう きろく！" : ""}${runCoins ? ` 夢中コイン +${runCoins}。` : ""}`);
    if (!owe.track && !owe.unlock && !owe.coins) return;
    window.clearTimeout(payT);
    payT = window.setTimeout(payOut, 800);
  }
  /** ごほうびを わたす */
  function payOut() {
    window.clearTimeout(payT);
    payT = 0;
    if (owe.unlock) unlock("mogura");
    if (owe.track) track("mogura");
    if (owe.coins) addCoins(owe.coins);
    owe.track = owe.unlock = false;
    owe.coins = 0;
  }
  /** ページを はなれる・はやさを かえる：ごほうびを すぐ わたす（とちゅうなら、そこまでの 数で さいこう きろくも） */
  function leave() {
    if ((phase === "live" || phase === "bow") && w.n > getRec().best[pace]) saveRec({ ...getRec(), best: { ...getRec().best, [pace]: w.n } });
    payOut();
  }
  function reset() {
    ready();
    due.length = bits.length = pops.length = rings.length = blooms.length = 0;
    [phase, held, left, reached, flags, lost, activeAt] = ["ready", false, ROUND, 0, 0, 0, w.t];
    [sky, hello, manSay] = [null, null, ""];
    hooks.ui({ pace, phase, held, left, n: 0, bump: null, result: null });
    names();
  }
  /** おいもを なげる */
  function throwTo(i: number) {
    const r = toss(w, i);
    if (r === "toss") {
      ring("pop", 0.09, [14]);
      tossAt = w.t;
      rings.push({ i, t: w.t, c: HEX[(w.dancing ? w.danceC : w.combo) % 8] });
    } else if (r === "none") {
      if (w.t - emptyAt > 0.5) pop(126, 192, "まってね", "#ffffff", 8, 0.6);
      emptyAt = w.t;
    } else if (r === "skip" && w.holes[i]) {
      wig[i] = w.t;
      if (w.dancing) pop(holeAt(i)[0], holeAt(i)[1] - 30, "♪", HEX[Math.floor(rand() * 8)], 10, 0.6);
    }
  }

  /* ── 止める・つづける ── */

  function hold() {
    window.cancelAnimationFrame(raf);
    raf = 0;
    tune?.stop();
    tune = null;
    // あいさつの とちゅうなら、すぐ けっかへ
    if (phase === "bow") return (over(), draw());
    if (phase !== "live" || held) return;
    held = true;
    hooks.ui({ held });
    draw();
  }
  function resume() {
    [held, slowAt] = [false, w.t];
    hooks.ui({ held });
    hooks.show();
    kick();
  }
  function near() {
    if (art || gone) return;
    const c = cv.getContext("2d");
    if (!c) return;
    const none = document.createElement("canvas");
    art = { c, bg: none, lip: none, spr: new Map(), font: getComputedStyle(cv).fontFamily || "sans-serif" };
    for (let i = 0; i < 20; i++) snow.push([rand() * W, rand() * H, 8 + rand() * 9, rand() * 6.28, 1 + Math.floor(rand() * 2)]);
    ro?.observe(cv);
    names();
    layout();
    document.fonts?.load(`16px ${art.font}`, CHARS).then(() => draw(), () => {});
    kick();
  }

  const onTheme = () => draw();
  const onVis = () => {
    if (!document.hidden) return kick();
    hold();
    // スマホは タブを かえた まま 閉じられる ことが あるので、ごほうびは ここで わたしておく
    payOut();
  };
  mqDark.addEventListener?.("change", onTheme);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", leave);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);

  return {
    near,
    hold,
    /** 遊んでいる とちゅう（止めて いない） */
    live: () => phase === "live" && !held,
    /** ［はじめる］［とめる］［つづき］［もういちど］ */
    press() {
      near();
      activeAt = w.t;
      if (held) return resume();
      if (phase === "live") return hold();
      // けっかが 出てすぐの 押しまちがいは 数えない
      if (phase === "bow" || (phase === "over" && clock() - overAt < 600)) return;
      if (phase === "over") reset();
      throwTo(4);
      kick();
    },
    /** あなを おした */
    hit(i: number) {
      near();
      activeAt = w.t;
      if (held) return resume();
      if (phase !== "live" && phase !== "ready") return;
      throwTo(i);
      kick();
    },
    /** ゆきだるまを おした：ジャンプして、色と 音が 1 つ すすむ */
    man() {
      near();
      if (held || w.t - manAt < 0.3) return;
      manC = (manC + 1) % 8;
      [activeAt, manAt, manSay] = [w.t, w.t, ""];
      burst(146, 30, 6, HEX[manC], 40, 60);
      pop(134, 22, DOREMI[manC], HEX[manC], 10);
      ring("bell", 0.2, [SCALE[manC] + 12]);
      kick();
    },
    /** はやさを かえる */
    setPace(p: Pace) {
      near();
      if (phase === "bow" || (phase === "live" && !held)) return;
      leave();
      pace = p;
      reset();
      draw();
      kick();
    },
    visible(v: boolean) {
      seen = v;
      if (!v) return hold();
      if (phase !== "live") activeAt = w.t;
      kick();
    },
    /** なかまの 図（札の 小さな canvas に） */
    picture(el: HTMLCanvasElement, kind: Kind) {
      const c = el.getContext("2d");
      if (!c) return;
      Object.assign(el, { width: 132, height: 99 });
      c.imageSmoothingEnabled = false;
      c.scale(3, 3);
      const add = (g: Grid, x: number, y: number) => c.drawImage(bake(g), 0, 0, g.w, Math.min(g.h, 28 - y), x, y, g.w, Math.min(g.h, 28 - y));
      c.drawImage(bake(hole(grid(49, 23), 24, 11, DAY, false)), -2, 11);
      if (kind === "pair") for (const j of [0, 1]) add(mole("S", "hungry", 0, -1), (j ? 22 : 5) - PAD, 1);
      else if (kind === "shiro") add(shiro(false, 1), 8, 4);
      else if (kind === "big") add(mole("L", "hungry", 0, -1), 4 - PAD, 0);
      else add(mole("M", kind === "sleep" ? "sleep" : "hungry", 0, -1, kind === "gold" ? GOLD : BROWN), 9 - PAD, kind === "sleep" ? 6 : 0);
      if (kind === "sleep") add(cap(), 11, 0);
      c.drawImage(bake(hole(grid(49, 12), 24, 0, DAY, true)), -2, 22);
    },
    destroy() {
      leave();
      gone = true;
      art = null;
      tune?.stop();
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mqDark.removeEventListener?.("change", onTheme);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
    },
    /** 確かめる用（手元の画面だけ） */
    dev: DEV
      ? {
          state: () => ({
            pace, phase, held, seen, n: w.n, combo: w.combo, left, t: w.t, dancing: w.dancing, dances: w.dances, gold: w.gold, reached, flags, raf: raf > 0, ready: !!art, S, cost, tracked, owe: { ...owe }, rec: getRec(), auto,
            bits: bits.length, pops: pops.length, spuds: w.spuds.length, sprites: art?.spr.size ?? 0, holes: w.holes.map((g) => (g ? `${g.kind}:${g.st}:${g.need - g.sent}` : "")),
          }),
          auto: (v: boolean) => ((auto = v), kick(), auto),
          /** はやさを えらんで すぐ はじめる */
          start: (p: Pace = "futsu") => (near(), leave(), (pace = p), reset(), throwTo(4), kick(), phase),
          toss: (i: number) => (throwTo(i), kick(), w.spuds.length),
          spawn: (k: Kind, i = -1) => (i >= 0 && (w.holes[i] = null), spawn(w, k, i), kick(), w.holes.map((g) => g?.kind ?? "")),
          combo: (k: number) => (w.combo = k),
          step: (sec: number) => (Array.from({ length: Math.round(sec / DT) }, tick), names(), draw(), phase),
          end: () => ((w.end = w.t), kick(), phase),
          /** 1 まい 描く 時間（ミリ秒） */
          bench: (k: number) => ((t1) => (Array.from({ length: k }, draw), (clock() - t1) / k))(clock()),
        }
      : null,
  };
}

/* ───── 画面 ───── */

/** あなの 場所の 名前・キー（QWE ASD ZXC と、テンキー 789 456 123） */
const PLACE = ["うえ ひだり", "うえ まんなか", "うえ みぎ", "なか ひだり", "まんなか", "なか みぎ", "した ひだり", "した まんなか", "した みぎ"] as const;
const CODES: Readonly<Record<string, number>> = Object.fromEntries([...[..."QWEASDZXC"].map((k, i) => [`Key${k}`, i]), ...[7, 8, 9, 4, 5, 6, 1, 2, 3].map((k, i) => [`Numpad${k}`, i])]);
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [2, 0], ArrowRight: [1, 0], ArrowUp: [0, 2], ArrowDown: [0, 1] };
/** けっかの ひとこと（数ごと） */
const cheer = (n: number) => (n >= 45 ? "もう たべられない〜" : n >= SECRET ? "まんぷく まんぷく！" : n >= 20 ? "おなか いっぱい！" : n >= 10 ? "おいしかった！" : n > 3 ? "もっと たべたいな" : "また きてね！");

export function SecretMogura() {
  const rec = useRec();
  const [ui, setUi] = useState<Ui>(UI0);
  const [said, setSaid] = useState("");
  /** やじるしで えらんでいる あな（Tab で 入れるのは この 1 つ） */
  const [at, setAt] = useState(4);
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const howRef = useRef<HTMLUListElement>(null);
  const gameRef = useRef<Game | null>(null);
  /** キーで あそんでいる・ふれた とたんに なげた（その あとの click は 数えない。ながく おしていても） */
  const kb = useRef(false);
  const tapped = useRef(false);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const spots = [...stage.querySelectorAll<HTMLButtonElement>(".hs-mr-hole")];
    const g = createGame(cv, {
      ui: (p) => setUi((u) => ({ ...u, ...p })),
      say: (t) => setSaid((x) => (x === t ? `${t} ` : t)),
      name: (i, t) => spots[i]?.setAttribute("aria-label", `${PLACE[i]}：${t}`),
      show: () => {
        // 箱の 上か 下が かくれていたら、ぜんぶ 見える ように（上の 帯・下の タブの ぶんも。横向きの スマホでは 上の 帯は ついて こない。入りきらなければ 上を そろえる）
        const r = boxRef.current?.getBoundingClientRect();
        if (!r) return;
        const flat = window.matchMedia("(orientation: landscape) and (max-height: 500px)").matches;
        const wide = window.innerWidth >= 1024;
        const [lo, hi] = [flat ? 6 : wide ? 76 : 64, window.innerHeight - (wide ? 8 : flat ? 50 : 65)];
        const by = r.top < lo || r.height > hi - lo ? r.top - lo : r.bottom > hi ? r.bottom - hi : 0;
        if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      },
    });
    gameRef.current = g;
    const off = on((e) => void (e.type === "play" && g.hold()));
    // 章が 近づいたら（手が あいた ときに）描く・野原が かくれたら 止める
    const first = () => {
      g.near();
      howRef.current?.querySelectorAll("canvas").forEach((el, i) => g.picture(el, LEGEND[i][0]));
    };
    const see = (f: (e: IntersectionObserverEntry, io: IntersectionObserver) => void, o: IntersectionObserverInit) => {
      if (typeof IntersectionObserver === "undefined") return null;
      const io = new IntersectionObserver((es) => f(es[es.length - 1], io), o);
      io.observe(stage);
      return io;
    };
    const eyes = [
      see((e, io) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        if (typeof requestIdleCallback === "function") requestIdleCallback(first, { timeout: 400 });
        else setTimeout(first, 60);
      }, { rootMargin: "600px 0px" }),
      see((e) => g.visible(e.intersectionRatio >= 0.25), { threshold: [0, 0.25, 0.5] }),
    ];
    if (typeof IntersectionObserver === "undefined") first();
    // 遊んでいる あいだは、どこを えらんでいても キーで なげられる（ページの ほかの 遊びには とどけない）
    const onKey = (e: KeyboardEvent) => {
      if (!g.live() || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const i = CODES[e.code];
      const stop = e.code === "Escape" || e.code === "KeyP";
      if (i === undefined && !stop) return;
      e.preventDefault();
      if (stop) return g.hold();
      e.stopPropagation();
      if (e.repeat) return;
      primeAudio();
      kb.current = true;
      g.hit(i);
    };
    window.addEventListener("keydown", onKey, true);
    const wnd = window as unknown as Record<string, unknown>;
    if (DEV) wnd.__muchuMogura = g.dev;
    return () => {
      off();
      for (const io of eyes) io?.disconnect();
      window.removeEventListener("keydown", onKey, true);
      if (DEV) delete wnd.__muchuMogura;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  const live = ui.phase === "live" && !ui.held;
  const r = ui.result;
  // けっかが 出た：キーで あそんでいた 人は［もういちど］へ
  useEffect(() => {
    if (r && kb.current) boxRef.current?.querySelector<HTMLButtonElement>(".hs-mr-go")?.focus({ preventScroll: true });
  }, [r]);

  const spot = (i: number) => stageRef.current?.querySelectorAll<HTMLButtonElement>(".hs-mr-hole")[i]?.focus({ preventScroll: true });
  /** あなを おした。遊んでいる あいだは ふれた とたんに、ほかは はなした ときに（上で ページを うごかせる ように） */
  const down = (i: number, e: ReactPointerEvent) => {
    tapped.current = live && !(e.pointerType === "mouse" && e.button !== 0);
    if (!tapped.current) return;
    primeAudio();
    kb.current = false;
    gameRef.current?.hit(i);
  };
  const click = (i: number, e: ReactMouseEvent) => {
    const done = tapped.current && e.detail > 0;
    tapped.current = false;
    if (done) return;
    primeAudio();
    kb.current = e.detail === 0;
    gameRef.current?.hit(i);
  };
  // スマホは、指を はなした ときにしか 音の 用意が できない
  const up = () => void (audioReady() || primeAudio());
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const d = ARROWS[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey || !(e.target as HTMLElement).classList.contains("hs-mr-hole")) return;
    e.preventDefault();
    spot(((at + d[0]) % 3) + ((Math.floor(at / 3) + d[1]) % 3) * 3);
  };
  /** 大きな ボタン（はじめる・とめる・つづき・もういちど）。キーで はじめたら あなへ */
  const go = (e: ReactMouseEvent) => {
    primeAudio();
    kb.current = e.detail === 0;
    gameRef.current?.press();
    if (kb.current && !live) requestAnimationFrame(() => spot(at));
  };
  const pick = (p: Pace) => {
    primeAudio();
    gameRef.current?.setPace(p);
  };
  const poke = () => {
    primeAudio();
    gameRef.current?.man();
  };
  const noMenu = (e: ReactMouseEvent) => e.preventDefault();

  const over = ui.phase === "over";
  const bowing = ui.phase === "bow";
  const label = ui.held ? "つづき" : live ? "とめる" : over || bowing ? "もういちど" : "はじめる";
  const best = rec.best[ui.pace];
  const cells = r ? Math.min(OCTAVE, Math.ceil(r.n / CELL)) : 0;

  return (
    <section className="hm-sec hs-mr" aria-labelledby="hs-mr-h">
      <div className="hm-wrap">
        <h2 id="hs-mr-h" className="hm-h2 px-title">
          もぐもぐ<wbr />もぐら
        </h2>
        <p className="hm-lead">
          <span className="keep">{"あなから かおを だした"}</span>{" "}
          <span className="keep">{"もぐらに、"}</span>
          <span className="keep">{"おいもを あげよう。"}</span>
        </p>

        <div className="hs-mr-game">
          <div className="hs-mr-seg" role="group" aria-label="はやさ">
            {PACES.map(([p, name, note]) => (
              <button key={p} type="button" aria-pressed={ui.pace === p} disabled={live || bowing} onClick={() => pick(p)}>
                <span>{name}</span>
                <small>{note}</small>
              </button>
            ))}
          </div>

          <div ref={boxRef} className={`hs-mr-box${live ? " is-live" : ""}`} onKeyDown={key}>
            <div className="hs-mr-bar is-top">
              <p className={`hs-mr-chip${ui.phase === "live" && ui.left <= 5 ? " is-hurry" : ""}`} role="img" aria-label={`のこり ${nb(ui.left, "びょう")}`}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 4.5a6.5 6.5 0 1 0 .01 0zM10 7.5v3.5l2.6 1.7M8 1.8h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <small>のこり</small>
                <b>{ui.left}</b>
                {ui.bump && (
                  <i key={ui.bump.k} className={`hs-mr-bump${ui.bump.s === "+2" ? " is-plus" : ""}`}>
                    {ui.bump.s}
                  </i>
                )}
              </p>
              <p className="hs-mr-chip is-n" role="img" aria-label={`あげた 数 ${hiki(ui.n)}`}>
                <Pixels rows={ICON} size={28} />
                <b key={ui.n} className={ui.n ? "is-new" : undefined}>
                  {ui.n}
                </b>
              </p>
            </div>
            <div ref={stageRef} className="hs-mr-stage" role="group" aria-label="もぐらの あな" onContextMenu={noMenu} onPointerUp={up}>
              <canvas ref={cvRef} width={1} height={1} aria-hidden="true" />
              {PLACE.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  className="hs-mr-hole"
                  style={{ "--x": i % 3, "--y": Math.floor(i / 3) } as CSSProperties}
                  aria-label={`${name}：からっぽ`}
                  tabIndex={i === at ? 0 : -1}
                  disabled={over}
                  onPointerDown={(e) => down(i, e)}
                  onClick={(e) => click(i, e)}
                  onFocus={() => setAt(i)}
                />
              ))}
              <button type="button" className="hs-mr-man" aria-label="ゆきだるま（おすと ジャンプ）" onClick={poke} />
              {ui.held && (
                <span className="hs-mr-tip" aria-hidden="true">
                  {"おすと つづき"}
                </span>
              )}
              {r && (
                <div className="hs-mr-card" role="group" aria-label="けっか">
                  <p className="hs-mr-card-t">{cheer(r.n)}</p>
                  <p className="hs-mr-got">
                    <Pixels rows={ICON} size={44} />
                    <b>{r.n}</b>
                    <span>{hiki(r.n).split("\u00a0")[1]}</span>
                  </p>
                  <div className="hs-mr-meter" role="img" aria-label={`まんぷく メーター ${nb(OCTAVE, "こ")}の うち ${nb(cells, "こ")}`}>
                    <small>まんぷく</small>
                    {HEX.map((c, i) => (
                      <i key={c} className={i < cells ? "is-on" : undefined} style={{ "--c": c, "--d": `${0.25 + i * 0.09}s` } as CSSProperties} />
                    ))}
                  </div>
                  {(r.best || r.coins > 0 || r.gold > 0) && (
                    <p className="hs-mr-tags">
                      {r.best && <em>{"さいこう きろく！"}</em>}
                      {r.coins > 0 && <span className="keep">{`コイン +${r.coins}`}</span>}
                      {r.gold > 0 && <span className="keep">{`きんの もぐら ×${r.gold}`}</span>}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="hs-mr-bar">
              <button type="button" className={`hs-mr-go${live ? " is-stop" : ""}${over ? " is-again" : ""}`} disabled={bowing} onClick={go} onContextMenu={noMenu}>
                {label}
              </button>
              <p className="hs-mr-chip is-best" role="img" aria-label={best ? `さいこう ${hiki(best)}` : "さいこう きろくは これから"}>
                <small>さいこう</small>
                <b>{best || "−"}</b>
              </p>
            </div>
          </div>

          <div className="hs-mr-side">
            <ul ref={howRef} className="hs-mr-how" aria-label="なかま">
              {LEGEND.map(([k, name, note, c]) => (
                <li key={k} style={{ "--c": HEX[c] } as CSSProperties}>
                  <canvas width={1} height={1} aria-hidden="true" />
                  <b>{name}</b>
                  {note}
                </li>
              ))}
            </ul>
            <p className="hs-mr-flags">
              <Pixels rows={FLAGS} size={216} />
              <span className="keep">{"つづけて あげて 8\u00a0まい そろうと、"}</span>
              <span className="keep">{"もぐら ダンス！"}</span>
            </p>
            <p className="hs-mr-badges">
              {GOALS.map((g) => (
                <span key={g} className={rec.paid.includes(String(g)) ? "is-on" : undefined}>
                  {rec.paid.includes(String(g)) ? `${hiki(g)} ✓` : hiki(g)}
                </span>
              ))}
              {rec.gold > 0 && <span className="is-on">{`きん ×${rec.gold}`}</span>}
            </p>
            <SoundSwitch />
            <p className="hs-mr-keys">
              {["Q W E ／ A S D ／ Z X C で なげる", "テンキーでも OK", "Esc で とめる"].map((t) => (
                <span key={t} className="keep">
                  {t}
                </span>
              ))}
            </p>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
