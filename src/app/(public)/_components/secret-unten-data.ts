/*
 * しろの でんしゃ うんてん（secret-unten.tsx）の 絵と、線路の まわりの もの。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * ぜんぶ ここで 四角を ぬって 作る（画像ファイルは 使わない）。でんしゃ「しろてつ」も えきも この サイトだけの もの（本物の 会社・線路・えきは 出てこない）
 * - 絵は 1 ドット＝1 で かいて（シート）、画面へは 整数倍で ひきのばす。ならべる 場所だけ 画面の 細かさで 決めるので、ゆっくりでも なめらか
 * - 朝 → 夕方 → 星の夜 → 日の出：白い 紙に、その 時間の 色を かける（tint）。まどや ランプの あかりだけは、その 上から
 * - おくの 山・まちは 4 つの 組（ゆき・うみ・ほし・はな）。トンネルの 中と、走りながらの まざりで 入れかわる
 * - でんしゃの はちまきの 8 つの 四角は、はやく なるほど ド（赤）から 高いド（ピンク）へ 色が つく（同じ 白から、それぞれの 色へ）
 */
import { BRIDGE, CROSS, LIMITS, LINES, PPM, rise, SPEC, TUNNEL } from "./secret-unten-engine";

export const INK = "#1f2547";
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
const [PAPER, SH, SH2, MID, DARK] = ["#ffffff", "#e6eef8", "#c9d3e6", "#8a93ab", "#3b4263"];

/** えき（0 は しゅっぱつの えき） */
export const STATIONS = ["しろの えき", "ゆきの えき", "うみの えき", "ほしの えき", "はなの えき"] as const;

type Cx = CanvasRenderingContext2D;
export type Kind = "hito" | "usagi" | "kuma" | "neko" | "penguin" | "yuki";
export type Who = { k: Kind; c: number };
/** x・y は 絵の ドット（ドアの しるしから 右・ホームの 上から 上）。pose：0 立つ・1 2 歩く・3 手を ふる */
export type Walker = { who: Who; x: number; y: number; pose: number; flip?: boolean; hide?: number };
export type Bit = { x: number; y: number; vx: number; vy: number; c: string; t: number; life: number; s: number; g: number };
export type Scene = {
  now: number; x: number; v: number; sway: number; at: number; door: number; lean: number; happy: number; signal: boolean;
  riders: readonly (Who | null)[]; walkers: readonly Walker[]; bits: readonly Bit[]; notes: readonly { c: number; t: number }[];
  hint: number | null; tipY: number; flag: number | null; rainbow: number; calm: boolean; here: number; line: number; whale: number; passing: number | null;
};

/* ───── ぬる 道具 ───── */

const R = (c: Cx, x: number, y: number, w: number, h: number, f: string) => {
  c.fillStyle = f;
  c.fillRect(x, y, w, h);
};
const box = (c: Cx, x: number, y: number, w: number, h: number, fill: string = PAPER, line: string = INK) => {
  R(c, x, y, w, h, line);
  R(c, x + 1, y + 1, w - 2, h - 2, fill);
};
const rnd = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const css = (v: readonly number[]) => `rgb(${v.map((n) => Math.round(Math.min(255, Math.max(0, n)))).join(",")})`;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** 字の 絵（1 字＝1 ドット） */
function rows(c: Cx, x: number, y: number, art: readonly string[], pal: Record<string, string>) {
  art.forEach((line, j) => {
    for (let i = 0; i < line.length; i++) {
      const f = pal[line[i]];
      if (f) R(c, x + i, y + j, 1, 1, f);
    }
  });
}
/** まるい 形 */
function disc(c: Cx, cx: number, cy: number, r: number, fill: string, line?: string) {
  for (let y = -Math.ceil(r); y <= r; y++) {
    const w = Math.round(Math.sqrt(Math.max(0, r * r - y * y)));
    if (!w) continue;
    if (line) {
      const w1 = Math.round(Math.sqrt(Math.max(0, r * r - (Math.abs(y) + 1) ** 2)));
      R(c, cx - w, cy + y, w * 2 + 1, 1, line);
      if (Math.abs(y) < r - 1) R(c, cx - Math.max(0, Math.min(w - 1, w1)), cy + y, Math.max(0, Math.min(w - 1, w1)) * 2 + 1, 1, fill);
    } else R(c, cx - w, cy + y, w * 2 + 1, 1, fill);
  }
}
/** たてに 高さを 決めて ぬる（山・丘）。top(i) は 上の はしの y */
function hill(c: Cx, x: number, w: number, base: number, top: (i: number) => number, fill: string, line?: string, shade?: string) {
  for (let i = 0; i < w; i++) {
    const [y, p, n] = [Math.round(top(i)), Math.round(top(i - 1)), Math.round(top(i + 1))];
    if (y >= base) continue;
    R(c, x + i, y, 1, base - y, fill);
    if (shade && n > y) R(c, x + i, y, 1, Math.min(base - y, 5 + Math.round(rnd(i * 3 + w) * 4)), shade);
    if (line) R(c, x + i, y, 1, Math.max(1, Math.min(base - y, Math.max(p, n) - y)), line);
  }
}

/* ───── シート（小さな 絵を 1 まいに ならべる） ───── */

type Art = { x: number; y: number; w: number; h: number };
function makeSheet(w: number, h: number) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d") as Cx;
  const map = new Map<string, Art>();
  let [x, y, high] = [0, 0, 0];
  return {
    cv,
    map,
    used: () => y + high,
    add(name: string, aw: number, ah: number, paint: (c: Cx) => void) {
      if (x + aw > w) {
        x = 0;
        y += high + 1;
        high = 0;
      }
      c.save();
      c.beginPath();
      c.rect(x, y, aw, ah);
      c.clip();
      c.translate(x, y);
      paint(c);
      c.restore();
      map.set(name, { x, y, w: aw, h: ah });
      x += aw + 1;
      high = Math.max(high, ah);
    },
  };
}

/* ───── なかま（紙の ともだち・どうぶつ・ゆきだるま） ───── */

const BODY = [
  "...kkkkkk...",
  "..kwwwwwwk..",
  ".qcccccccck.",
  "cckccccccck.",
  "..kwwkwkwk..",
  "..kwwkwkwk..",
  "..kwwwwwwk..",
  "..kwwwkkwk..",
  "..kwwwwwwk..",
  "..klllllsk..",
  "..kkkkkkkk..",
];
const FEET = [
  ["...k...k....", "...kk..kk..."],
  ["...k....k...", "..kk....kk.."],
  ["....k..k....", "....kk.kk..."],
  ["...k...k....", "...kk..kk..."],
];
const EARS: Partial<Record<Kind, readonly string[]>> = {
  usagi: ["...kk.kk....", "...kwkkwk...", "...kpkkpk...", "...kpkkpk..."],
  kuma: ["..kk....kk..", "..kwk..kwk.."],
  neko: ["..k......k..", "..kk....kk..", "..kwk..kwk.."],
};
const COAT: Record<Kind, { w: string; l: string }> = {
  hito: { w: PAPER, l: SH2 },
  usagi: { w: PAPER, l: SH2 },
  kuma: { w: "#f3dfc2", l: "#d8bd94" },
  neko: { w: "#fff1dc", l: "#f0c48a" },
  penguin: { w: "#566292", l: "#3b4672" },
  yuki: { w: PAPER, l: SH2 },
};
export const FRIEND_H = 18;
function friend(c: Cx, who: Who, pose: number) {
  const col = DYES[who.c % 8];
  const pal = { k: INK, w: COAT[who.k].w, l: COAT[who.k].l, s: COAT[who.k].l, c: col, q: col, p: "#f7b3c6" };
  if (who.k === "yuki") {
    disc(c, 6, 13, 4, PAPER, INK);
    disc(c, 6, 6, 3.4, PAPER, INK);
    R(c, 3, 8, 7, 2, col);
    R(c, 8, 10, 2, 3, col);
    R(c, 3, 1, 7, 2, INK);
    R(c, 4, 0, 5, 2, INK);
    R(c, 5, 5, 1, 1, INK);
    R(c, 8, 5, 1, 1, INK);
    R(c, 9, 6, 2, 1, "#f39a2b");
    R(c, pose === 3 ? 10 : 10, pose === 3 ? 8 : 11, 2, 1, "#7a5230");
    if (pose === 3) R(c, 11, 6, 1, 2, "#7a5230");
    return;
  }
  const y = 5;
  const ear = EARS[who.k];
  if (ear) rows(c, 0, y - ear.length + 1, ear, pal);
  rows(c, 0, y, BODY, pal);
  if (who.k === "penguin") {
    R(c, 5, y + 3, 4, 6, PAPER);
    R(c, 5, y + 4, 1, 2, INK);
    R(c, 7, y + 4, 1, 2, INK);
    R(c, 8, y + 6, 3, 1, "#f39a2b");
  }
  rows(c, 0, y + 11, FEET[pose], who.k === "penguin" ? { k: "#f39a2b" } : pal);
  if (pose === 3) {
    R(c, 10, y + 4, 1, 3, INK);
    R(c, 11, y + 1, 1, 3, INK);
    R(c, 0, y + 6, 2, 1, INK);
  }
}

/* ───── でんしゃ「しろてつ」 ───── */

const [CAR, CARH, GAP] = [64, 52, 3];
/** 車体の 右はし（先頭は ななめの 鼻） */
const nose = (y: number) => (y < 16 ? 51 + y - 10 : y < 24 ? 57 + Math.round((y - 16) * 0.7) : 63) - (y < 11 ? 1 : 0);
const DOORS = [7, 36] as const;
const WINS = [18, 27] as const;
function carBody(c: Cx) {
  const top = 15 - 10 + 5; // 屋根の 上（y = 10）
  // 屋根の うえの 箱
  box(c, 14, 5, 17, 6, PAPER);
  for (let i = 0; i < 5; i++) R(c, 16 + i * 3, 7, 1, 3, SH2);
  R(c, 37, 7, 9, 4, INK);
  R(c, 38, 8, 7, 2, SH);
  for (let y = top; y < 42; y++) {
    const r = nose(y) - (y > 39 ? y - 39 : 0);
    const l = y === top ? 2 : y === top + 1 ? 1 : 0;
    R(c, l, y, r - l + 1, 1, INK);
    if (y > top && y < 41) R(c, l + 1, y, r - l - 1, 1, y === top + 1 ? SH : y > 37 ? SH2 : PAPER);
  }
  // はちまき
  R(c, 1, 13, 53, 1, SH2);
  R(c, 1, 19, 57, 1, SH2);
  // まどと ドアの 穴
  for (const x of WINS) {
    R(c, x - 1, 20, 9, 11, INK);
    c.clearRect(x, 21, 7, 9);
  }
  for (const x of DOORS) {
    R(c, x - 1, 19, 11, 22, INK);
    c.clearRect(x, 20, 9, 20);
  }
  R(c, 47, 20, 7, 10, INK);
  c.clearRect(48, 21, 5, 8);
  // 前の まど（ななめ）
  for (let y = 19; y < 30; y++) {
    R(c, nose(y) - 6, y, 6, 1, y === 19 || y === 29 ? INK : "#bfe4fb");
    R(c, nose(y) - 6, y, 1, 1, INK);
    if (y > 20 && y < 25) R(c, nose(y) - 4, y, 1, 1, PAPER);
  }
  // ライト・ほっぺ・下の 線
  R(c, 59, 31, 4, 4, INK);
  R(c, 60, 32, 3, 2, "#fff3b0");
  R(c, 56, 35, 3, 2, "#f7b3c6");
  R(c, 1, 36, 6, 1, SH2);
  R(c, 17, 35, 3, 1, SH2);
  R(c, 33, 35, 2, 1, SH2);
  R(c, 47, 37, 14, 1, SH2);
  // しろの しるし（はちまきの 顔）
  rows(c, 21, 33, ["..kkkkkkk..", "cckccccccck", "..kwwkwkwk.", "..kwwkwkwk.", "..kkkkkkkk."], { k: INK, c: "#e2453c", w: PAPER });
}
function carFoot(c: Cx) {
  R(c, 3, 42, 57, 2, DARK);
  R(c, 24, 42, 12, 5, DARK);
  R(c, 26, 43, 3, 2, MID);
  R(c, 31, 43, 3, 2, MID);
  for (const x of [6, 43]) {
    R(c, x, 43, 16, 3, INK);
    R(c, x + 6, 42, 4, 3, MID);
  }
}
function wheel(c: Cx, spin: number) {
  rows(c, 0, 0, ["..kkk..", ".kmmmk.", "kmmmmmk", "kmmwmmk", "kmmmmmk", ".kmmmk.", "..kkk.."], { k: INK, m: MID, w: PAPER });
  const [dx, dy] = [[0, -1], [1, -1], [1, 0], [1, 1]][spin];
  R(c, 3 + dx, 3 + dy, 1, 1, INK);
  R(c, 3 - dx, 3 - dy, 1, 1, INK);
}

/* ───── 家・木など ───── */

function house(c: Cx, x: number, y: number, w: number, h: number, roof: string, o: { line?: string; snow?: boolean; door?: boolean; win?: string } = {}) {
  const line = o.line ?? INK;
  box(c, x, y - h, w, h + 1, PAPER, line);
  R(c, x + w - 4, y - h + 1, 3, h - 1, SH);
  const rh = Math.round(w * 0.42);
  for (let i = 0; i <= rh; i++) {
    const half = Math.round((w / 2 + 3) * ((i + 1) / (rh + 1)));
    const cx = x + Math.floor(w / 2);
    R(c, cx - half, y - h - rh + i, half * 2 + 1, 1, line);
    if (half > 1) R(c, cx - half + 1, y - h - rh + i, half * 2 - 1, 1, o.snow && i < rh * 0.62 ? PAPER : roof);
  }
  R(c, x - 2, y - h + 1, w + 5, 1, line);
  const win = o.win ?? "#bfe4fb";
  for (let i = 0; i + 7 < w - 2; i += 8) {
    R(c, x + 3 + i, y - h + 5, 5, 5, line);
    R(c, x + 4 + i, y - h + 6, 3, 3, win);
  }
  if (o.door !== false) {
    R(c, x + Math.floor(w / 2) - 2, y - 7, 5, 8, line);
    R(c, x + Math.floor(w / 2) - 1, y - 6, 3, 7, roof);
  }
}
function fir(c: Cx, x: number, y: number, h: number, snow: boolean, line = INK) {
  R(c, x - 1, y - 3, 3, 4, "#b98a5e");
  const n = 3;
  for (let k = 0; k < n; k++) {
    const [t, b] = [y - h + (k * (h - 4)) / (n + 0.8), y - h + ((k + 1.7) * (h - 4)) / (n - 0.2 + 0.8)];
    for (let j = Math.round(t); j < b; j++) {
      const half = Math.round(((j - t) / (b - t)) * (h * 0.2 + k * h * 0.07)) + 1;
      R(c, x - half, j, half * 2 + 1, 1, line);
      R(c, x - half + 1, j, half * 2 - 1, 1, snow && j < t + (b - t) * 0.6 ? PAPER : "#9ed9b3");
    }
  }
}
function tree(c: Cx, x: number, y: number, r: number, leaf: string, line = INK) {
  R(c, x - 1, y - r, 3, r + 1, "#b98a5e");
  disc(c, x, y - r - Math.round(r * 0.9), r, leaf, line);
  disc(c, x - Math.round(r * 0.35), y - r - Math.round(r * 1.2), Math.max(1, Math.round(r * 0.3)), PAPER);
}
const FLOWER = (c: Cx, x: number, y: number, col: string) => {
  R(c, x + 1, y - 3, 1, 4, "#3d9465");
  R(c, x, y - 5, 3, 1, col);
  R(c, x + 1, y - 6, 1, 3, col);
  R(c, x + 1, y - 5, 1, 1, "#fff3b0");
};
/** かんばんの 数字（5×7） */
const NUM: Record<string, readonly string[]> = {
  "4": ["...kk", "..kkk", ".kk.k", "kk..k", "kkkkk", "....k", "....k"],
  "8": [".kkk.", "kk.kk", "kk.kk", ".kkk.", "kk.kk", "kk.kk", ".kkk."],
  "0": [".kkk.", "kk.kk", "kk.kk", "kk.kk", "kk.kk", "kk.kk", ".kkk."],
};

function sprites() {
  const s = makeSheet(512, 560);
  const kinds: Kind[] = ["hito", "usagi", "kuma", "neko", "penguin", "yuki"];
  for (const k of kinds) for (let col = 0; col < 8; col++) for (let p = 0; p < 4; p++) s.add(`${k}${col}${p}`, 12, FRIEND_H, (c) => friend(c, { k, c: col }, p));

  // でんしゃ：車体・足まわり・車輪・ドア・パンタグラフ・しろ
  s.add("car", CAR, CARH, carBody);
  s.add("foot", CAR, CARH, carFoot);
  for (let i = 0; i < 4; i++) s.add(`wheel${i}`, 7, 7, (c) => wheel(c, i));
  s.add("leaf", 4, 20, (c) => {
    R(c, 0, 0, 4, 20, PAPER);
    R(c, 3, 0, 1, 20, SH2);
    R(c, 1, 2, 2, 8, "#bfe4fb");
    R(c, 0, 17, 4, 3, SH2);
  });
  s.add("leaf2", 4, 20, (c) => {
    R(c, 0, 0, 4, 20, PAPER);
    R(c, 0, 0, 1, 20, SH2);
    R(c, 1, 2, 2, 8, "#bfe4fb");
    R(c, 0, 17, 4, 3, SH2);
  });
  s.add("panta", 22, 14, (c) => {
    for (let i = 0; i < 10; i++) {
      R(c, 10 - i, 2 + i, 1, 1, INK);
      R(c, 11 + Math.min(i, 9), 2 + i, 1, 1, MID);
    }
    R(c, 4, 0, 14, 2, INK);
    R(c, 2, 12, 18, 2, INK);
  });
  const CAP = { k: INK, w: PAPER, l: SH2, b: "#3b5cc4", r: "#e2453c", y: "#f7d03a" };
  s.add("shiro", 9, 9, (c) => rows(c, 0, 0, ["..bbbbb..", ".bbbybb..", ".kkkkkkk.", ".wwwwwwk.", ".wwkwkwk.", ".wwkwkwk.", ".wwwwwwk.", ".wwwkkwk.", ".wwwwwwk."], CAP));
  s.add("arm", 12, 5, (c) => rows(c, 0, 0, ["........kkk.", "kkkkkkkkwwk.", "wwwwwwwwwwwk", "kkkkkkkkwwk.", "........kkk."], CAP));
  // はちまきの むすび目（いちばん うしろ。とまると たれて、走ると ひらひら）
  for (let i = 0; i < 3; i++)
    s.add(`tail${i}`, 26, 24, (c) => {
      const ribbon = (n: number, at: (t: number) => readonly [number, number]) => {
        for (const [pad, f] of [[1, INK], [0, PAPER]] as const) for (let k = 0; k <= n; k++) {
          const [x, y] = at(k / n);
          R(c, Math.round(x) - pad, Math.round(y) - pad, 3 + pad * 2, 3 + pad * 2, f);
        }
      };
      if (i === 0) {
        ribbon(24, (t) => [19 - 4 * t, 6 + 14 * t]);
        ribbon(24, (t) => [20 + 0.5 * t, 6 + 10 * t]);
      } else {
        const w = i === 1 ? 1 : -1;
        ribbon(40, (t) => [19 - 17 * t, 5 - 1.5 * t + w * 2.2 * Math.sin(t * 5.4)]);
        ribbon(40, (t) => [19 - 14 * t, 7 + 5 * t - w * 1.8 * Math.sin(t * 5)]);
      }
      box(c, 18, 3, 6, 7, PAPER);
      R(c, 22, 5, 1, 3, SH2);
    });

  // 線路の まわり
  s.add("pole", 20, 66, (c) => {
    R(c, 15, 4, 3, 62, INK);
    R(c, 16, 5, 1, 60, SH2);
    R(c, 3, 12, 13, 2, INK);
    R(c, 6, 8, 10, 1, MID);
    R(c, 4, 14, 2, 3, MID);
  });
  const ROOF = ["#e2453c", "#f39a2b", "#3b5cc4", "#5fbe85", "#8e7cf0", "#ee82b4"];
  ROOF.forEach((col, i) => {
    s.add(`house${i}`, 34, 40, (c) => house(c, 4, 39, 26, 22, col));
    s.add(`hsnow${i}`, 34, 40, (c) => house(c, 4, 39, 26, 20, col, { snow: true }));
    s.add(`hlit${i}`, 34, 40, (c) => {
      for (let k = 0; k + 7 < 24; k += 8) R(c, 8 + k, 39 - 22 + 6, 3, 3, "#ffe07a");
    });
  });
  s.add("firS", 24, 34, (c) => fir(c, 12, 33, 30, true));
  s.add("firM", 18, 24, (c) => fir(c, 9, 23, 21, true));
  s.add("tree", 22, 34, (c) => tree(c, 11, 33, 9, "#bfe8cb"));
  s.add("pine", 26, 36, (c) => {
    for (let i = 0; i < 26; i++) R(c, 12 + Math.round(Math.sin(i * 0.12) * 3), 35 - i, 3, 1, i % 5 === 0 ? "#8c6440" : "#b98a5e");
    for (const [x, y, w] of [[2, 6, 20], [6, 2, 14], [0, 12, 13], [14, 15, 12]] as const) {
      box(c, x, y, w, 5, "#9ed9b3");
    }
  });
  s.add("sakura", 24, 34, (c) => {
    tree(c, 12, 33, 10, "#fbd3e2");
    for (let i = 0; i < 9; i++) R(c, 5 + Math.round(rnd(i) * 14), 7 + Math.round(rnd(i + 9) * 14), 2, 2, "#ee82b4");
  });
  const board = (c: Cx, w: number, h: number, fill: string, tall: number) => {
    R(c, Math.floor(w / 2) - 1, h - 1, 3, tall - h + 1, INK);
    R(c, Math.floor(w / 2), h - 1, 1, tall - h + 1, PAPER);
    box(c, 0, 0, w, h, fill);
  };
  s.add("sign40", 19, 40, (c) => {
    board(c, 19, 15, "#f7d03a", 40);
    R(c, 1, 12, 17, 2, "#e2a92b");
    rows(c, 4, 4, NUM["4"], { k: INK });
    rows(c, 10, 4, NUM["0"], { k: INK });
  });
  s.add("signEnd", 19, 40, (c) => {
    board(c, 19, 15, PAPER, 40);
    for (let i = 0; i < 6; i++) {
      R(c, 4 + i, 7 + Math.min(i, 2) - Math.max(0, i - 2), 2, 2, "#5fbe85");
      R(c, 9 + i, 7 - i, 2, 2, "#5fbe85");
    }
  });
  // えきまで あと 80・40（m）
  for (const n of ["8", "4"] as const)
    s.add(`post${n}0`, 25, 34, (c) => {
      board(c, 25, 15, PAPER, 34);
      R(c, 1, 12, 23, 2, n === "8" ? "#7fd0f5" : "#f39a2b");
      rows(c, 3, 3, NUM[n], { k: INK });
      rows(c, 9, 3, NUM["0"], { k: INK });
      rows(c, 16, 6, ["kkkkk.", "k.k.kk", "k.k.kk", "k.k.kk"], { k: MID });
    });
  // 手前の まちの かわり目を かくす 木
  s.add("clump", 64, 44, (c) => {
    for (const [x, r, f] of [[12, 9, "#d3ead9"], [50, 10, "#d3ead9"], [30, 13, "#c7e4d0"]] as const) tree(c, x, 43, r, f, soft[1]);
    disc(c, 20, 41, 6, "#d3ead9", soft[1]);
    disc(c, 42, 41, 6, "#c7e4d0", soft[1]);
  });
  // とまる 線の しるし（屋根の 上の かんばん）
  s.add("here", 19, 15, (c) => {
    box(c, 0, 0, 19, 10, "#e2453c");
    for (let i = 0; i < 5; i++) {
      R(c, 5 + i, 9 + i, 9 - i * 2, 1, INK);
      if (i < 4) R(c, 6 + i, 9 + i, 7 - i * 2, 1, "#e2453c");
    }
  });
  s.add("signalR", 7, 34, (c) => signal(c, true));
  s.add("signalG", 7, 34, (c) => signal(c, false));
  // 下の 原っぱの もの
  DYES.forEach((col, i) => {
    s.add(`tulip${i}`, 18, 9, (c) => {
      for (let k = 0; k < 4; k++) FLOWER(c, 1 + k * 4 + (k % 2), 7 + (k % 2), col);
    });
    s.add(`sect${i}`, 12, 10, (c) => {
      // はたけの かざぐるま
      R(c, 5, 5, 1, 5, "#b98a5e");
      for (const [x, y] of [[3, 2], [6, 1], [7, 4], [4, 5]] as const) R(c, x, y, 2, 2, col);
      R(c, 5, 3, 2, 2, PAPER);
    });
  });
  s.add("snowball", 26, 9, (c) => hill(c, 0, 26, 9, (i) => 9 - 8 * Math.sin((Math.PI * (i + 0.5)) / 26), PAPER, "#9db2d3", SH));
  s.add("bush", 22, 11, (c) => {
    for (const [x, r] of [[5, 5], [16, 5], [10, 6]] as const) disc(c, x, 10, r, "#bfe8cb", INK);
    R(c, 0, 10, 22, 1, INK);
  });
  s.add("rock", 14, 8, (c) => hill(c, 0, 14, 8, (i) => 8 - 7 * Math.sin((Math.PI * (i + 0.5)) / 14) ** 0.6, "#dfe5f0", INK, SH2));
  s.add("parasol", 22, 22, (c) => {
    R(c, 10, 6, 2, 16, INK);
    for (let i = 0; i < 8; i++) R(c, 10 - Math.round(i * 1.35), 2 + i, 2 + Math.round(i * 2.7), 1, INK);
    for (let i = 1; i < 8; i++) for (let k = 0; k < 3; k++) R(c, 11 - Math.round(i * 1.2) + Math.round((i * 2.4 * k) / 3), 2 + i, Math.round((i * 2.4) / 3), 1, k % 2 ? PAPER : "#e2453c");
  });
  s.add("crab", 13, 8, (c) => rows(c, 0, 0, ["kk.......kk", "krk.....krk", ".kk.k.k.kk.", "..krrrrrk..", "..rkrrrkr..", "..krrrrrk..", ".k.k.k.k.k."], { k: INK, r: "#f0685c" }));
  s.add("car0", 22, 13, (c) => {
    box(c, 4, 0, 13, 7, "#bfe4fb");
    R(c, 10, 1, 1, 5, INK);
    box(c, 0, 5, 22, 6, "#f7d03a");
    R(c, 20, 7, 2, 2, "#fff3b0");
    disc(c, 5, 10, 2.4, DARK);
    disc(c, 16, 10, 2.4, DARK);
  });
  for (let i = 0; i < 2; i++)
    s.add(`gate${i}`, 40, 30, (c) => {
      R(c, 2, 4, 3, 26, INK);
      R(c, 3, 4, 1, 26, PAPER);
      box(c, 0, 2, 12, 6, DARK);
      disc(c, 3, 5, 1.6, i ? "#ff5a4f" : "#7a2d34");
      disc(c, 9, 5, 1.6, i ? "#7a2d34" : "#ff5a4f");
      rows(c, -1, 0, ["..k..", ".kyk."], { k: INK, y: "#f7d03a" });
      for (let k = 0; k < 34; k++) R(c, 5 + k, 17, 1, 3, Math.floor(k / 5) % 2 ? "#f7d03a" : INK);
    });
  // どうぶつ
  const PET = { k: INK, w: PAPER, o: "#f3c48a", l: SH2, p: "#f7b3c6", b: "#e2453c" };
  s.add("catZ", 17, 8, (c) => rows(c, 0, 0, ["...........k..k", "...kkkkkkkkokkok", "..kwwoowwwkwwwwk", ".kwwwoowwwkwkkwk", "kwkwwwwwwwkwwwwk", "kwkwwwwwwwwkkkk.", ".kkkkkkkkkkkkk.."], PET));
  s.add("catA", 15, 12, (c) => rows(c, 0, 0, ["........k..k...", "........kkkk...", "k......kowwok..", "kk.....kwkwkk..", ".k.....kwwwwk..", ".k.kkkkkbbbbk..", ".kkwoowwwwwk...", "..kwoowwwwwk...", "..kwwwwwwwwk...", "..kwkkkkkwkk...", "..kwk...kwk....", "..kkk...kkk...."], PET));
  for (let i = 0; i < 2; i++)
    s.add(`dog${i}`, 18, 12, (c) =>
      rows(c, 0, 0, ["............kk....", "...........kowkk..", "k..........kowwwk.", "kk.........kkwkwkk", ".kk........kwwwwkk", "..kkkkkkkkkbbbbk..", "..kwwwwwwwwwwwk...", "..kwoowwwwwwwk....", "..kwoowwwwwwwk....", i ? "..kkwkkkkkkkwkk..." : "..kwkkkkkkwkwk....", i ? ".kwk.......kwwk..." : "...kwk....kwk.....", i ? ".kk.........kkk..." : "...kk.....kk......"], PET),
    );
  for (let i = 0; i < 2; i++) s.add(`gull${i}`, 11, 6, (c) => rows(c, 0, 0, i ? ["...........", "kk.......kk", ".wkk...kkw.", "..wwkkkww..", "....www....", "..........."] : ["..k.....k..", "..wk...kw..", "...wkkkw...", "....www....", "...........", "..........."], { k: INK, w: PAPER }));
  s.add("whale", 34, 16, (c) =>
    rows(c, 0, 0, ["..............................k.k.", "..............................kkk.", "......kkkkkkkk................kbk.", "....kkbbbbbbbbkkkk...........kbk..", "...kbbbbbbbbbbbbbbkkkk....kkkbk...", "..kbbbbbbbbbbbbbbbbbbbkkkkbbbbk...", ".kbbbkbbbbbbbbbbbbbbbbbbbbbbbk....", ".kbbbkbbbbbbbbbbbbbbbbbbbbbbk.....", ".kwwwwwwwbbbbbbbbbbbbbbbbbkk......", "..kwlwlwwwwwbbbbbbbbbbbkkk........", "...kkwwwwwwwwwwwwwwkkkk...........", ".....kkkkkkkkkkkkkk..............."], { ...PET, b: "#6f9fe0" }),
  );
  // 山の 中の ひみつ（ねている くま・もぐら・たからばこ・ありの へや）
  s.add("den", 40, 24, (c) => {
    hill(c, 0, 40, 24, (i) => 24 - 23 * Math.sin((Math.PI * (i + 0.5)) / 40) ** 0.5, "#5b4a52", INK);
    rows(c, 7, 11, ["....kk............kkkk....", "...kbbkkkkkkkkkkkkbbbbk...", "..kbbbbbbbbbbbbbbbbbbbbk..", ".kbbbbbbbbbbbbbbbkbbkbbk..", ".kbbbbbbbbbbbbbbbbbbbbbk..", ".kbbbbbbbbbbbbbbbbbkkbbk..", ".kkbbbbbbbbbbbbbbbbbbbk...", "...kkkkkkkkkkkkkkkkkkk...."], { k: INK, b: "#d8a873" });
    R(c, 8, 21, 25, 2, "#e9d3a0");
  });
  for (let i = 0; i < 2; i++)
    s.add(`mole${i}`, 22, 22, (c) => {
      hill(c, 0, 22, 22, (j) => 22 - 21 * Math.sin((Math.PI * (j + 0.5)) / 22) ** 0.5, "#5b4a52", INK);
      rows(c, 4, i ? 6 : 8, ["...kkkkkk...", "..kyyyyyyk..", ".kyyywwyyyk.", ".kkkkkkkkkk.", ".kddddddddk.", ".kdkddkdddk.", ".kdddppdddk.", ".kdwwwwwddk.", i ? "kkddddddddkk" : ".kddddddddk.", ".kddddddddk.", ".kkkkkkkkkk."], { k: INK, y: "#f7d03a", w: PAPER, d: "#8a7680", p: "#ee82b4" });
    });
  s.add("chest", 28, 22, (c) => {
    hill(c, 0, 28, 22, (i) => 22 - 21 * Math.sin((Math.PI * (i + 0.5)) / 28) ** 0.5, "#5b4a52", INK);
    box(c, 6, 11, 16, 9, "#b98a5e");
    box(c, 6, 7, 16, 5, "#f7d03a");
    R(c, 13, 11, 2, 4, "#f7d03a");
    DYES.forEach((d, i) => R(c, 7 + ((i * 5) % 14), 18 + (i % 2), 2, 2, d));
  });
  s.add("ants", 34, 18, (c) => {
    disc(c, 8, 9, 7, "#5b4a52", INK);
    disc(c, 25, 9, 7, "#5b4a52", INK);
    R(c, 14, 8, 6, 3, "#5b4a52");
    DYES.forEach((d, i) => {
      const x = [4, 8, 11, 15, 19, 23, 27, 30][i];
      R(c, x, 10 + (i % 2), 3, 2, d);
      R(c, x, 12 + (i % 2), 1, 1, INK);
      R(c, x + 2, 12 + (i % 2), 1, 1, INK);
    });
  });
  // 線路の 下：きょうりゅうの ほね・まきがい
  s.add("bones", 54, 17, (c) =>
    rows(
      c, 0, 0,
      ["......................................................", "...........................................kkkkkkk....", "..........................................kwwwwwwwk...", "..........kk.kk.kk.kk.kk.kk...............kwwkwwwwwkk.", ".......kkkwwkwwkwwkwwkwwkwwkkk..kk.kk.kk.kkwwwwwwwwwwk", "....kkkwwwwwwwwwwwwwwwwwwwwwwwkkwwkwwkwwkwwwwwwwkwkwkk", "..kkwwwwkkkkwkkwkkwkkwkkwkkkwwwwwwwwwwwwwwwkkkwwwwwk..", "kkwwkkkk...kwkkwkkwkkwkkwk..kkkkkkkkkkkkkkk...kkkkk...", "kwkk.......kwkkwkkwkkwkkwk............................", "kk.........kwkkwkkwkkwkkwk............................", "............kkwkkwkkwkkwk.............................", ".........kwk..kk.kk.kk.kkwk...........................", ".........kwk............kwk...........................", "........kwk............kwk............................", "........kwwk...........kwwk...........................", ".........kkk............kkk..........................."],
      { k: "#8c6440", w: "#fffaf0" },
    ),
  );
  s.add("shell", 18, 16, (c) => {
    disc(c, 8, 8, 7.4, "#fff1dc", "#8c6440");
    for (let k = 0; k < 46; k++) {
      const [a, r] = [k * 0.34, 6.4 - k * 0.13];
      R(c, Math.round(8 + Math.cos(a) * r), Math.round(8 + Math.sin(a) * r), 1, 1, "#c9945c");
    }
  });
  s.add("balloon", 22, 32, (c) => {
    disc(c, 10, 10, 10, PAPER, INK);
    for (let y = 1; y < 20; y++) {
      const w = Math.round(Math.sqrt(Math.max(0, 81 - (y - 10) ** 2)));
      for (let x = -w; x <= w; x++) R(c, 10 + x, y, 1, 1, DYES[clamp(Math.floor(((x + w) / (2 * w + 1)) * 8), 0, 7)]);
    }
    R(c, 6, 20, 1, 5, INK);
    R(c, 14, 20, 1, 5, INK);
    box(c, 6, 24, 9, 7, "#d8a873");
  });
  s.add("cloud", 44, 15, (c) => {
    for (const [x, y, r] of [[9, 10, 5], [19, 7, 7], [31, 9, 6], [38, 11, 4]] as const) disc(c, x, y, r, PAPER);
    R(c, 5, 10, 36, 5, PAPER);
    R(c, 8, 13, 31, 2, SH);
  });
  s.add("light", 16, 44, (c) => {
    // ホームの ランプ
    R(c, 7, 8, 2, 36, INK);
    R(c, 5, 42, 6, 2, INK);
    box(c, 4, 0, 8, 9, "#fff3b0");
    R(c, 2, 0, 12, 2, INK);
  });
  s.add("bench", 26, 10, (c) => {
    box(c, 0, 0, 26, 4, "#f0d4a4");
    R(c, 3, 4, 2, 6, INK);
    R(c, 21, 4, 2, 6, INK);
  });
  return s;
}
function signal(c: Cx, red: boolean) {
  R(c, 2, 14, 3, 20, INK);
  box(c, 0, 0, 7, 15, DARK);
  disc(c, 3, 4, 1.6, red ? "#ff5a4f" : "#5a3440");
  disc(c, 3, 10, 1.6, red ? "#2c5346" : "#5ff0a0");
}

/* ───── おくの けしき（よこに くりかえす） ───── */

/** FAR 山・MID 手前の まち。2 まい目は 夜に ともる あかり */
const [FW, FH, MW, MH] = [480, 84, 720, 78];
type Tile = { cv: HTMLCanvasElement; lit: HTMLCanvasElement };
function tile(w: number, h: number, paint: (c: Cx, lit: Cx) => void): Tile {
  const [cv, lit] = [document.createElement("canvas"), document.createElement("canvas")];
  for (const x of [cv, lit]) {
    x.width = w;
    x.height = h;
  }
  paint(cv.getContext("2d") as Cx, lit.getContext("2d") as Cx);
  return { cv, lit };
}
const wave = (i: number, w: number, a: readonly (readonly [number, number, number])[]) => a.reduce((s, [k, amp, ph]) => s + amp * Math.sin((i / w) * Math.PI * 2 * k + ph), 0);
/** とがった 山（くりかえす） */
const peaks = (w: number, list: readonly (readonly [number, number])[]) => (i: number) => {
  const x = ((i % w) + w) % w;
  let [p, q] = [list[list.length - 1], list[0]];
  for (let k = 0; k < list.length; k++) if (x >= list[k][0]) [p, q] = [list[k], list[(k + 1) % list.length]];
  const span = (q[0] - p[0] + w) % w || w;
  return lerp(p[1], q[1], ((x - p[0] + w) % w) / span);
};
const soft = ["#b7c6df", "#8d9cc0"];

const FARS: readonly ((c: Cx, lit: Cx) => void)[] = [
  // ゆきの 山
  (c) => {
    const back = peaks(FW, [[0, 44], [40, 18], [74, 40], [120, 26], [160, 46], [214, 10], [262, 42], [300, 28], [342, 44], [400, 16], [446, 40]]);
    hill(c, 0, FW, FH, back, "#eaf2fb", soft[0], "#cfdff0");
    const front = peaks(FW, [[0, 60], [52, 40], [100, 58], [150, 44], [190, 62], [250, 38], [310, 60], [366, 46], [420, 62]]);
    hill(c, 0, FW, FH, front, PAPER, soft[0], "#dbe7f5");
    for (let i = 0; i < 26; i++) {
      const x = Math.round(rnd(i + 3) * (FW - 10)) + 5;
      fir(c, x, Math.round(front(x)) + 9 + Math.round(rnd(i) * 6), 9, true, "#9db2d3");
    }
  },
  // うみ
  (c) => {
    const y0 = 50;
    hill(c, 30, 90, y0 + 1, (i) => y0 - 15 * Math.sin((Math.PI * i) / 90) ** 1.4, "#dff1e6", soft[0], "#c3e2cf");
    hill(c, 250, 60, y0 + 1, (i) => y0 - 9 * Math.sin((Math.PI * i) / 60), "#dff1e6", soft[0], "#c3e2cf");
    hill(c, 392, 46, y0 + 1, (i) => y0 - 19 * Math.sin((Math.PI * i) / 46) ** 2, PAPER, soft[0], SH);
    R(c, 0, y0, FW, FH - y0, "#8fd0f0");
    R(c, 0, y0, FW, 1, "#5d9cc9");
    for (let i = 0; i < 120; i++) {
      const y = y0 + 2 + Math.round(rnd(i) ** 1.5 * 30);
      R(c, Math.round(rnd(i + 50) * FW), y, 3 + Math.round((y - y0) * 0.35), 1, i % 3 ? "#b9e4f8" : PAPER);
    }
    for (const [x, col] of [[168, 0], [214, 4], [346, 2]] as const) {
      // ヨット
      R(c, x, y0 - 11, 1, 12, soft[1]);
      for (let i = 0; i < 9; i++) R(c, x + 1, y0 - 10 + i, Math.round(i * 0.8) + 1, 1, PAPER);
      for (let i = 0; i < 7; i++) R(c, x - 1 - Math.round(i * 0.6), y0 - 8 + i, Math.round(i * 0.6) + 1, 1, DYES[col]);
      R(c, x - 5, y0, 12, 2, soft[1]);
    }
  },
  // 夜の まち
  (c, lit) => {
    hill(c, 0, FW, FH, (i) => 40 + wave(i, FW, [[2, 9, 0.4], [5, 4, 1.7], [9, 2, 0]]), "#eef2fb", soft[0], "#d5dded");
    for (let i = 0; i < 34; i++) {
      const [x, w, h] = [Math.round((i * FW) / 34), 8 + Math.round(rnd(i) * 7), 12 + Math.round(rnd(i + 40) * 22)];
      const y = 62 - h;
      box(c, x, y, w, FH - y, i % 3 ? PAPER : SH, soft[0]);
      for (let a = 2; a + 2 < w; a += 3) for (let b = 3; b < h + 6; b += 4) if (rnd(i * 31 + a * 7 + b) > 0.45) R(lit, x + a, y + b, 1, 2, rnd(i + b) > 0.2 ? "#ffe07a" : "#9fe0ff");
    }
  },
  // はなの 丘
  (c) => {
    hill(c, 0, FW, FH, (i) => 36 + wave(i, FW, [[2, 9, 2.1], [3, 5, 0.3]]), "#eaf7ee", soft[0], "#d6ecdd");
    const front = (i: number) => 52 + wave(i, FW, [[3, 6, 0.9], [4, 4, 2.2]]);
    hill(c, 0, FW, FH, front, "#d9f0df", soft[0], "#c4e4cd");
    for (let k = 0; k < 8; k++) for (let i = 0; i < FW; i += 4) if ((i + k * 2) % 4 === 0) R(c, i + (k % 2) * 2, Math.round(front(i)) + 5 + k * 3, 2, 1, DYES[(k + Math.floor(i / 60)) % 8]);
  },
];
const MIDS: readonly ((c: Cx, lit: Cx) => void)[] = [
  (c) => {
    const top = (i: number) => 52 + wave(i, MW, [[3, 5, 0.2], [7, 2.4, 1]]);
    hill(c, 0, MW, MH, top, PAPER, soft[1], SH);
    const at = (x: number, d = 3) => Math.round(top(x)) + d;
    for (const [x, h] of [[24, 34], [44, 26], [60, 38], [166, 30], [184, 40], [300, 36], [318, 26], [404, 40], [424, 30], [440, 24], [566, 38], [584, 28], [690, 34]] as const) fir(c, x, at(x), h, true, soft[1]);
    for (const [x, w, h, r] of [[92, 28, 18, 0], [126, 22, 14, 2], [232, 30, 20, 3], [270, 20, 14, 1], [350, 26, 18, 4], [488, 30, 22, 2], [526, 22, 15, 5], [624, 28, 18, 0], [658, 20, 14, 3]] as const) house(c, x, at(x + w / 2), w, h, mixHex(DYES[r === 5 ? 7 : r], PAPER, 0.25), { line: soft[1], snow: true });
  },
  (c) => {
    const top = (i: number) => 62 + wave(i, MW, [[2, 3, 0], [5, 1.4, 2]]);
    hill(c, 0, MW, MH, top, "#fdf3d8", soft[1], "#f3e3b8");
    for (const [x, h] of [[30, 30], [52, 22], [210, 32], [420, 28], [446, 34], [640, 30]] as const) {
      R(c, x, Math.round(top(x)) - h + 4, 2, h, "#b98a5e");
      for (const [dx, dy, w] of [[-9, 2, 20], [-6, -3, 13], [-12, 7, 12], [3, 8, 11]] as const) {
        box(c, x + dx, Math.round(top(x)) - h + dy, w, 5, "#b5e2c4", soft[1]);
      }
    }
    for (const [x, col] of [[100, 4], [140, 7], [300, 2], [520, 0], [556, 3]] as const) {
      // はまべの 小屋（しましま）
      const y = Math.round(top(x + 9)) + 2;
      box(c, x, y - 18, 20, 18, PAPER, soft[1]);
      for (let i = 0; i < 18; i += 4) R(c, x + 1 + i, y - 17, 2, 16, mixHex(DYES[col], PAPER, 0.35));
      for (let i = 0; i < 8; i++) R(c, x + 10 - Math.round(i * 1.5), y - 26 + i, Math.round(i * 3) + 1, 1, i === 7 ? soft[1] : mixHex(DYES[col], PAPER, 0.2));
      R(c, x + 7, y - 10, 6, 10, soft[1]);
    }
    for (const x of [250, 360, 600]) {
      const y = Math.round(top(x)) + 4;
      R(c, x, y - 3, 22, 3, PAPER);
      R(c, x + 1, y - 4, 20, 1, soft[1]);
      R(c, x + 2, y, 18, 1, soft[1]);
    }
  },
  (c, lit) => {
    const top = (i: number) => 56 + wave(i, MW, [[2, 5, 1], [5, 2, 0]]);
    hill(c, 0, MW, MH, top, "#e8f3ea", soft[1], "#d2e5d6");
    for (let k = 0; k < 15; k++) {
      const [x, w, h] = [12 + k * 47 + Math.round(rnd(k) * 10), 22 + Math.round(rnd(k + 5) * 10), 18 + Math.round(rnd(k + 9) * 12)];
      const y = Math.round(top(x + w / 2)) + 3;
      house(c, x, y, w, h, mixHex(DYES[(k * 3) % 8], PAPER, 0.25), { line: soft[1] });
      for (let i = 0; i + 7 < w - 2; i += 8) if (rnd(k * 9 + i) > 0.2) R(lit, x + 4 + i, y - h + 6, 3, 3, "#ffe07a");
      if (k % 3 === 1) tree(c, x + w + 9, y + 1, 7, "#bfe0c8", soft[1]);
    }
  },
  (c) => {
    const top = (i: number) => 56 + wave(i, MW, [[2, 4, 2], [5, 2.4, 1]]);
    hill(c, 0, MW, MH, top, "#dff4e3", soft[1], "#cbe9d2");
    for (let k = 0; k < 5; k++) for (let i = 0; i < MW; i += 5) R(c, i + (k % 2) * 2, Math.round(top(i)) + 4 + k * 4, 3, 2, DYES[(k + Math.floor(i / 90)) % 8]);
    for (const x of [40, 62, 190, 350, 372, 520, 660]) {
      const y = Math.round(top(x)) + 3;
      tree(c, x, y, 9 + (x % 4), "#fbd3e2", soft[1]);
      for (let i = 0; i < 7; i++) R(c, x - 6 + Math.round(rnd(x + i) * 12), y - 24 + Math.round(rnd(x - i) * 12), 2, 1, "#ee9cc0");
    }
    for (const [x, r] of [[110, 1], [264, 3], [440, 0], [590, 6]] as const) house(c, x, Math.round(top(x + 13)) + 3, 26, 18, mixHex(DYES[r], PAPER, 0.2), { line: soft[1] });
  },
];
function mixHex(a: string, b: string, t: number) {
  const [p, q] = [hex(a), hex(b)];
  return css(p.map((v, i) => lerp(v, q[i], t)));
}

/* ───── 線路の 地面（64 ドットの くりかえし。上の はしは レールの 8 ドット 上） ───── */

const GH = 64;
const FIELD = [["#f4f9ff", "#dbe7f5", "#c5d6ec"], ["#fbf1d3", "#efdfb0", "#9ed9b3"], ["#dcefdc", "#c3dfc6", "#9cc7a4"], ["#d6f3d8", "#b9e6c0", "#8fd0a0"]] as const;
function groundTile(c: Cx, r: number, y0: number) {
  const [a, b, d] = FIELD[r];
  R(c, 0, y0 + 1, 64, GH - 1, a);
  R(c, 0, y0 + 1, 64, 1, b);
  // むこうの 線路
  R(c, 0, y0 + 3, 64, 1, MID);
  // じゃり
  R(c, 0, y0 + 5, 64, 10, "#e3e0da");
  for (let i = 0; i < 60; i++) R(c, Math.floor(rnd(i + r * 99) * 64), y0 + 5 + Math.floor(rnd(i + 7) * 9), 1, 1, i % 2 ? "#c6c4c6" : PAPER);
  for (let i = 0; i < 64; i += 8) {
    R(c, i + 1, y0 + 9, 5, 3, "#b98a5e");
    R(c, i + 1, y0 + 11, 5, 1, "#8c6440");
  }
  R(c, 0, y0 + 8, 64, 1, INK);
  R(c, 0, y0 + 9, 64, 1, MID);
  R(c, 0, y0 + 15, 64, 1, b);
  R(c, 0, y0 + 16, 64, 1, d);
  // 原っぱ
  for (let i = 0; i < 26; i++) {
    const [x, y] = [Math.floor(rnd(i * 3 + r) * 60), y0 + 19 + Math.floor(rnd(i * 5 + r * 7) * 42)];
    R(c, x, y, 3 + (i % 3), 1, b);
    if (r && i % 3 === 0) {
      R(c, x, y - 2, 1, 2, d);
      R(c, x + 2, y - 3, 1, 3, d);
    }
    if (r === 3 && i % 2 === 0) R(c, x + 1, y - 4, 2, 2, DYES[i % 8]);
  }
}

/* ───── 時間（場所で 決まる） ───── */

/** 場所（m）・空の 上と 下・紙に かける 色・あかり・星 */
const SKY = [
  [0, "#7ccbf7", "#e2f6ff", "#ffffff", 0, 0],
  [110, "#8fc6ea", "#ecf6fd", "#f7faff", 0, 0],
  [205, "#93c4e2", "#f6f3ea", "#fffaf2", 0, 0],
  [232, "#f2a065", "#ffe6ae", "#ffe9cf", 0.15, 0],
  [300, "#e58a78", "#ffd08e", "#ffdcc2", 0.3, 0],
  [345, "#c57a9c", "#ffb58a", "#f8c8ba", 0.55, 0],
  [392, "#5b559e", "#e59dab", "#bda6d2", 0.85, 0.3],
  [432, "#232d66", "#5f66ad", "#8e9bd6", 1, 0.9],
  [528, "#19225a", "#414f9a", "#8794d8", 1, 1],
  [575, "#2d3c84", "#a583b8", "#9d9fd6", 1, 0.7],
  [628, "#7f9cdc", "#ffc7aa", "#eccbd2", 0.5, 0.1],
  [690, "#8dd1f7", "#ffeccb", "#fff6ea", 0, 0],
] as const;
export function timeAt(x: number) {
  let i = 0;
  while (i < SKY.length - 2 && x > SKY[i + 1][0]) i++;
  const [p, q] = [SKY[i], SKY[i + 1]];
  const t = clamp((x - p[0]) / (q[0] - p[0]), 0, 1);
  const c3 = (k: 1 | 2 | 3) => {
    const [a, b] = [hex(p[k]), hex(q[k])];
    return a.map((v, j) => lerp(v, b[j], t));
  };
  return { top: c3(1), low: c3(2), tint: c3(3), lamp: lerp(p[4], q[4], t), star: lerp(p[5], q[5], t) };
}
/** 手前の まちの かわり目（m）。境目は まちと いっしょに ながれて、木で かくす */
const SEAMS = [386, 574] as const;
/** おくの けしきの 組（m）。かわり目は 走りながら まざる（1 つ目は トンネルの 中） */
const ZONES = [[216, 216.1], [350, 392], [546, 592]] as const;
function zoneAt(x: number): { a: number; b: number; t: number } {
  for (let i = 0; i < ZONES.length; i++) {
    const [p, q] = ZONES[i];
    if (x < p) return { a: i, b: i, t: 0 };
    if (x < q) return { a: i, b: i + 1, t: (x - p) / (q - p) };
  }
  return { a: ZONES.length, b: ZONES.length, t: 0 };
}

/* ───── 線路の まわりに おく もの ───── */

/** x：m・s：シートの 名前・d：むこうの とき 0・手前の とき 原っぱの 下への ずれ（ドット）・f：手を ふる なかま */
type Thing = { x: number; s: string; d: number; f?: Who; lit?: string };
function makeThings() {
  const out: Thing[] = [];
  const near = (x: number, pad: number) => LINES.some((l) => (x > l - 25 - pad && x < l + 12 + pad) || (pad > 0 && l > 0 && (Math.abs(x - l + 80) < 4.4 || Math.abs(x - l + 40) < 4.4))) || (pad > 0 && LIMITS.some((l) => Math.abs(x - l.from) < 4.8 || Math.abs(x - l.to - 0.4) < 4.4)) || (x > TUNNEL[0] - 4 && x < TUNNEL[1] + 4) || (x > BRIDGE[0] - 3 && x < BRIDGE[1] + 3) || Math.abs(x - CROSS) < 6;
  const K: Kind[] = ["hito", "usagi", "hito", "kuma", "neko", "hito"];
  // むこう：家・木
  for (let i = 0, x = 11; x < 716; i++, x += 4.5 + rnd(i) * 5) {
    if (near(x, 1)) continue;
    const z = zoneAt(x).t > 0.5 ? zoneAt(x).b : zoneAt(x).a;
    const r = rnd(i + 77);
    const k = Math.floor(rnd(i + 31) * 6);
    const s = [r < 0.3 ? `hsnow${k}` : r < 0.75 ? "firS" : "firM", r < 0.2 ? `house${k}` : r < 0.7 ? "pine" : "tree", r < 0.62 ? `house${k}` : "tree", r < 0.28 ? `house${k}` : r < 0.7 ? "sakura" : "tree"][z];
    out.push({ x, s, d: 0, lit: z === 2 && s.startsWith("house") ? `hlit${k}` : undefined });
  }
  // 手前の 原っぱ：花・岩・ともだち
  for (let i = 0, x = 14; x < 716; i++, x += 3.2 + rnd(i + 200) * 4.4) {
    if (near(x, 0) || (x > 20 && x < 24)) continue;
    const z = zoneAt(x).t > 0.5 ? zoneAt(x).b : zoneAt(x).a;
    const r = rnd(i + 400);
    const d = Math.floor(rnd(i + 500) * 8);
    if (r < 0.3) out.push({ x, s: "", d: 3 + d, f: { k: z === 0 && r < 0.13 ? (r < 0.06 ? "yuki" : "penguin") : K[Math.floor(rnd(i + 600) * 6)], c: Math.floor(rnd(i + 700) * 8) } });
    else out.push({ x, s: [["snowball", "rock", "firM", "snowball"], ["rock", "crab", "parasol", "bush"], ["bush", "tulip2", "rock", "bush"], [`tulip${d}`, `sect${d}`, `tulip${(d + 3) % 8}`, "bush"]][z][Math.floor(rnd(i + 800) * 4)], d: 2 + d });
    const last = out[out.length - 1];
    if (last.s === "firM" || last.s === "parasol") last.d += 7;
  }
  for (const l of LIMITS) {
    out.push({ x: l.from, s: "sign40", d: 0 });
    out.push({ x: l.to + 0.4, s: "signEnd", d: 0 });
  }
  for (const l of LINES) if (l && l !== 340) out.push({ x: l - 80, s: "post80", d: 0 });
  for (const l of LINES) if (l) out.push({ x: l - 40, s: "post40", d: 0 });
  return out.sort((a, b) => a.d - b.d || a.x - b.x);
}
/** かせんの 柱（m）。トンネルと 鉄橋には 立てない・標識と 重なる ところは 少し ずらす */
function polesFor(things: readonly Thing[]) {
  const boards = things.filter((t) => /^(post|sign)/.test(t.s));
  return Array.from({ length: 57 }, (_, i) => i * 14 - 37)
    .filter((m) => !((m > TUNNEL[0] - 3 && m < TUNNEL[1] + 3) || (m > BRIDGE[0] - 2 && m < BRIDGE[1] + 2)))
    .map((m) => m + ([0, 3, -3, 5, -5].find((d) => boards.every((b) => Math.abs(b.x - m - d) > 2.7)) ?? 0));
}

/* ───── 画面へ ───── */

export function createPaint() {
  const s = sprites();
  const G0 = s.used() + 2;
  const base = s.cv.getContext("2d") as Cx;
  for (let r = 0; r < 4; r++) {
    base.save();
    base.translate(r * 65, G0);
    groundTile(base, r, 0);
    base.restore();
  }
  const copy = () => {
    const cv = document.createElement("canvas");
    cv.width = s.cv.width;
    cv.height = G0 + GH + 1;
    return cv;
  };
  // day：まわりの もの・car：でんしゃと 人（すこし 明るめ）・dark：トンネルの 中
  const [day, car, dark] = [copy(), copy(), copy()];
  const keys = ["", "", ""];
  function tintTo(cv: HTMLCanvasElement, k: number, col: readonly number[]) {
    const key = col.map((v) => Math.round(v / 4)).join();
    if (keys[k] === key) return;
    keys[k] = key;
    const c = cv.getContext("2d") as Cx;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(s.cv, 0, 0);
    c.globalCompositeOperation = "multiply";
    c.fillStyle = css(col);
    c.fillRect(0, 0, cv.width, cv.height);
    c.globalCompositeOperation = "destination-in";
    c.drawImage(s.cv, 0, 0);
  }
  tintTo(dark, 2, [112, 120, 178]);
  let tiles: { far: Tile[]; mid: Tile[] } | null = null;
  const things = makeThings();
  const poles = polesFor(things);
  let rainbow: HTMLCanvasElement | null = null;

  function scenery() {
    tiles ??= { far: FARS.map((f) => tile(FW, FH, f)), mid: MIDS.map((f) => tile(MW, MH, f)) };
    return tiles;
  }

  /** S：1 ドットが 画面の なん ドットか・W H：絵の ドットでの 大きさ */
  function draw(c: Cx, S: number, W: number, H: number, q: Scene, font: string) {
    const land = clamp(Math.round(H * 0.21), 25, 34);
    const railY = H - land;
    const up = rise(q.x - 5);
    const cam = q.x * PPM - W * q.at;
    const T = timeAt(q.x);
    const cx = q.x + (W * (0.5 - q.at)) / PPM;
    c.imageSmoothingEnabled = false;
    const P = (v: number) => Math.round(v * S);
    const X = (wx: number) => Math.round((wx - cam) * S);
    const gy = (wx: number) => railY - (rise(wx / PPM) - up);
    const rect = (x: number, y: number, w: number, h: number, f: string) => {
      c.fillStyle = f;
      c.fillRect(P(x), P(y), P(x + w) - P(x), P(y + h) - P(y));
    };
    /** 画面の ドット（px, py）へ */
    const put = (from: HTMLCanvasElement, name: string, px: number, py: number, o: { flip?: boolean; h?: number; alpha?: number } = {}) => {
      const a = s.map.get(name);
      if (!a) return;
      const h = o.h ?? a.h;
      if (o.alpha !== undefined) c.globalAlpha = o.alpha;
      if (o.flip) {
        c.save();
        c.translate(px + a.w * S, py);
        c.scale(-1, 1);
        c.drawImage(from, a.x, a.y, a.w, h, 0, 0, a.w * S, h * S);
        c.restore();
      } else c.drawImage(from, a.x, a.y, a.w, h, px, py, a.w * S, h * S);
      if (o.alpha !== undefined) c.globalAlpha = 1;
    };
    const see = (wx: number, pad = 40) => wx > cam - pad && wx < cam + W + pad;
    /** 線路の 上の もの（足もとが (wx, dy)） */
    const stand = (from: HTMLCanvasElement, name: string, wx: number, dy = 0, o: { flip?: boolean; alpha?: number } = {}) => {
      const a = s.map.get(name);
      if (a && see(wx)) put(from, name, X(wx - a.w / 2), P(gy(wx) + dy - a.h + 1), o);
    };
    const white = T.tint.map((v) => v / 255);
    tintTo(day, 0, T.tint);
    tintTo(car, 1, T.tint.map((v) => lerp(v, 255, 0.3)));

    /* 空・太陽・月 */
    const bands = Math.ceil(railY / 5);
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      c.fillStyle = css(T.top.map((v, k) => lerp(v, T.low[k], t ** 0.8) / white[k]));
      c.fillRect(0, P(i * 5), W * S, P(5) + 1);
    }
    c.fillStyle = css(T.low.map((v, k) => v / white[k]));
    c.fillRect(0, P(bands * 5), W * S, H * S);
    const z = zoneAt(cx);
    if (q.rainbow > 0) {
      rainbow ??= bow();
      const w = Math.round(rainbow.width * clamp(q.rainbow, 0, 1));
      const rx = Math.round(W / 2 - rainbow.width / 2);
      c.globalAlpha = 0.9;
      c.drawImage(rainbow, 0, 0, w, rainbow.height, P(rx), P(railY - 112), w * S, rainbow.height * S);
      c.globalAlpha = 1;
    }
    for (let i = 0; i < 4; i++) {
      const w = W + 60;
      const x = (((i * 97 + 30 - cam * 0.05 + (q.calm ? 0 : q.now * (1 + i * 0.4))) % w) + w) % w;
      put(s.cv, "cloud", P(x - 50), P(6 + ((i * 17) % 34)), { alpha: lerp(0.95, 0.35, T.star) });
    }
    // 太陽（朝は 高く・夕方は 海へ・日の出は 丘から）
    const sun = q.x < 216 ? { x: 0.78, y: railY - 88 - q.x * 0.03 } : q.x < 400 ? { x: 0.72, y: railY - 66 + (q.x - 236) * 0.34 } : q.x > 560 ? { x: 0.74, y: railY - 24 - (q.x - 575) * 0.5 } : null;
    if (sun) sunDisc(c, P(W * sun.x), P(sun.y), S, q.x < 216 ? "#fff3b0" : "#fff0b8", q.x < 216 ? "#ffe07a" : "#ffb45e");

    // かもめ・気球（えきの 札や 山より おく）
    const t = q.calm ? 0 : q.now;
    const wrap = (v: number, m: number) => ((v % m) + m) % m;
    const mob = (n: number, f: (i: number) => void) => {
      for (let i = 0; i < n; i++) f(i);
    };
    if (z.a === 1) mob(4, (i) => put(car, `gull${Math.floor(q.now * 3 + i * 1.7) % 2}`, P(wrap(i * 61 - cam * 0.2 + t * 6, W + 30) - 20), P(16 + ((i * 13) % 26) + Math.sin(t + i) * 3)));
    if (z.b === 3 && q.x > 580) mob(2, (i) => put(car, "balloon", P(wrap(W * (0.75 + i * 0.5) - (cam - 4640) * 0.12 + i * 40, W + 60) - 30), P(10 + i * 12 + Math.sin(t * 0.8 + i * 2) * 3)));

    /* おくの 山と まち */
    const tl = scenery();
    const layer = (t: Tile, img: "cv" | "lit", k: number, y: number, alpha: number) => {
      const cv = t[img];
      const off = (((cam * k) % cv.width) + cv.width) % cv.width;
      c.globalAlpha = alpha;
      for (let x = -off; x < W; x += cv.width) c.drawImage(cv, Math.round(x * S), P(y), cv.width * S, cv.height * S);
      c.globalAlpha = 1;
    };
    const [fy, my] = [railY - FH + 18 + up * 0.25, railY - MH + 10 + up * 0.5];
    const both = (img: "cv" | "lit", a: number) => {
      if (img === "cv" || z.a === 2 || z.b === 2) {
        layer(tl.far[z.a], img, 0.16, fy, a * (img === "lit" ? 1 - z.t : 1));
        if (z.t) layer(tl.far[z.b], img, 0.16, fy, a * z.t);
      }
    };
    both("cv", 1);
    if (sun && z.a === 1) for (let i = 0; i < 15; i++) {
      // 夕日の 道（きらきら）
      const w = 3 + ((i * 7) % 9) + (q.calm ? 0 : Math.round(Math.sin(q.now * 2.4 + i * 1.7) * 2));
      c.globalAlpha = 0.85 * (z.b === 2 ? 1 - z.t : 1);
      rect(W * sun.x - w / 2 + ((i * 5) % 7) - 3, railY - 14 + i * 1.8 + up * 0.25 - 1, w, 1, i % 3 ? "#ffe9a8" : PAPER);
      c.globalAlpha = 1;
    }
    if (z.a === 1 && q.whale >= 0) whale(c, S, W * 0.74, railY - 30 + up * 0.25, q);
    const wx8 = W * 0.66 - (q.x - 450) * 0.5;
    const a8 = z.a === 2 ? 1 - z.t : z.b === 2 ? z.t : 0;
    if (a8) wheel8(c, S, wx8, railY - 50 + up * 0.25, q, a8, false);
    // 手前の まち（左から 右へ 組が かわる）
    const town: { i: number; x0: number; x1: number }[] = [{ i: cx < ZONES[0][0] ? 0 : 1, x0: 0, x1: W }];
    if (cx > ZONES[0][0]) SEAMS.forEach((m, k) => {
      const at = W / 2 - (cx - m) * PPM * 0.38;
      if (at >= W + 34) return;
      town[town.length - 1].x1 = Math.max(0, at);
      town.push({ i: k + 2, x0: Math.max(0, at), x1: W });
    });
    const towns = (img: "cv" | "lit", a: number) => {
      for (const t of town) {
        if (t.x1 <= t.x0 || (img === "lit" && t.i !== 2)) continue;
        c.save();
        c.beginPath();
        c.rect(P(t.x0), 0, P(t.x1) - P(t.x0), H * S);
        c.clip();
        layer(tl.mid[t.i], img, 0.38, my, a);
        c.restore();
      }
    };
    towns("cv", 1);
    for (const t of town.slice(1)) if (t.x0 > 0 || t.x1 > 0) {
      const at = W / 2 - (cx - SEAMS[t.i - 2]) * PPM * 0.38;
      if (at > -40 && at < W + 40) put(s.cv, "clump", P(at - 32), P(my + 62 - 40));
    }
    // 時間の 色を かける（ここまでの けしき ぜんぶ）
    c.globalCompositeOperation = "multiply";
    c.fillStyle = css(T.tint);
    c.fillRect(0, 0, W * S, H * S);
    c.globalCompositeOperation = "source-over";
    // あかりと 星
    if (a8) wheel8(c, S, wx8, railY - 50 + up * 0.25, q, a8 * T.lamp, true);
    if (T.lamp > 0.3) {
      both("lit", T.lamp);
      towns("lit", T.lamp);
    }
    if (T.star > 0.05) {
      for (let i = 0; i < 60; i++) {
        const [x, y] = [rnd(i + 11) * W, rnd(i + 91) ** 1.2 * (railY - 74)];
        const tw = q.calm ? 1 : 0.55 + 0.45 * Math.sin(q.now * (1 + rnd(i) * 2) + i);
        c.globalAlpha = T.star * tw;
        rect(x, y, i % 9 === 0 ? 2 : 1, i % 9 === 0 ? 2 : 1, i % 7 === 0 ? DYES[i % 8] : "#fffbe6");
      }
      c.globalAlpha = 1;
      moon(c, S, W * 0.2, 18, T.star);
      // ながれ星（ときどき）
      const k = (q.now % 7) / 0.9;
      if (!q.calm && k < 1 && T.star > 0.6) for (let i = 0; i < 12; i++) {
        c.globalAlpha = (1 - i / 12) * (1 - k) * T.star;
        rect(W * (0.35 + 0.4 * k) - i * 2, 8 + 26 * k - i, 2, 1, "#fffbe6");
      }
      c.globalAlpha = 1;
    }

    /* 地面 */
    const first = Math.floor(cam / 8);
    for (let k = first; k * 8 < cam + W; k++) {
      const wx = k * 8;
      const zz = zoneAt(wx / PPM);
      const y = P(gy(wx) - 8);
      const x = X(wx);
      const sx = ((wx % 64) + 64) % 64;
      c.drawImage(day, zz.a * 65 + sx, G0, 8, GH, x, y, X(wx + 8) - x, GH * S);
      if (zz.t) {
        c.globalAlpha = zz.t;
        c.drawImage(day, zz.b * 65 + sx, G0, 8, GH, x, y, X(wx + 8) - x, GH * S);
        c.globalAlpha = 1;
      }
    }
    const bx = [BRIDGE[0] * PPM, BRIDGE[1] * PPM] as const;
    if (cam < bx[1] && cam + W > bx[0]) bridgeUnder(c, S, X(bx[0]), X(bx[1]), P(railY), H * S, q, T.tint);

    /* むこうがわの もの */
    const wire = railY - 50;
    c.fillStyle = css(hex(MID).map((v, i) => v * white[i]));
    c.fillRect(0, P(wire), W * S, Math.max(1, Math.round(S / 2)));
    for (const t of things) {
      if (t.d || !see(t.x * PPM)) continue;
      stand(day, t.s, t.x * PPM, -5);
      if (t.lit && T.lamp > 0.4) stand(s.cv, t.lit, t.x * PPM, -5, { alpha: T.lamp });
    }
    for (const m of poles) {
      if (!see(m * PPM)) continue;
      const a = s.map.get("pole") as Art;
      put(day, "pole", X(m * PPM - 10), P(wire - 14), { h: Math.min(a.h, Math.round(gy(m * PPM) - 4 - wire + 14)) });
    }
    for (let i = 0; i < LINES.length; i++) if (see(LINES[i] * PPM, 260)) back(i);
    crossing(false);

    /* トンネル（山の たてに 切った 形。だんボールの しま） */
    const [ta, tb] = [TUNNEL[0] * PPM, TUNNEL[1] * PPM];
    const inT = cam < tb + 130 && cam + W > ta - 130;
    if (inT) mountain();
    if (q.passing !== null) passing(q.passing);

    /* でんしゃ */
    if (inT && q.x * PPM > ta - 30 && q.x * PPM < tb + 130) {
      const clip = (x0: number, x1: number, from: HTMLCanvasElement, lamp: number) => {
        if (x1 <= x0) return;
        c.save();
        c.beginPath();
        c.rect(x0, 0, x1 - x0, H * S);
        c.clip();
        train(from, lamp);
        c.restore();
      };
      const [l, r] = [clamp(X(ta), 0, W * S), clamp(X(tb), 0, W * S)];
      clip(0, l, car, T.lamp);
      clip(l, r, dark, 1);
      clip(r, W * S, car, T.lamp);
    } else train(car, T.lamp);

    /* 手前 */
    for (let i = 0; i < LINES.length; i++) if (see(LINES[i] * PPM, 260)) platform(i);
    if (inT) portals();
    if (cam < bx[1] + 60 && cam + W > bx[0] - 60) truss();
    crossing(true);
    for (const t of things) {
      const wx = t.x * PPM;
      if (!t.d || !see(wx)) continue;
      if (!t.f) {
        stand(day, t.s, wx, 16 + t.d);
        continue;
      }
      // ともだち：でんしゃが 近いと 手を ふる・汽笛で とぶ
      const close = Math.abs(wx - q.x * PPM) < 90;
      const hop = q.calm ? 0 : q.happy > 0 ? Math.abs(Math.sin(q.now * 9 + t.x)) * 5 : close ? Math.abs(Math.sin(q.now * 6 + t.x)) * 1.6 : 0;
      stand(car, `${t.f.k}${t.f.c}${close && Math.floor(q.now * 5 + t.x) % 2 ? 3 : 0}`, wx, 16 + t.d - hop, { flip: wx > q.x * PPM });
    }
    if (!q.calm && q.v > 1 && q.x > 24 && q.x < 60) stand(car, `dog${Math.floor(q.now * 8) % 2}`, q.x * PPM + 40 - (q.x - 24) * 4, 29);
    if (inT) {
      // 雪・かもめは 山の 中に 入れない
      const [l, r] = [clamp(X(ta - 4), 0, W * S), clamp(X(tb + 4), 0, W * S)];
      for (const [a, b] of [[0, l], [r, W * S]] as const) if (b > a) {
        c.save();
        c.beginPath();
        c.rect(a, 0, b - a, H * S);
        c.clip();
        weather();
        c.restore();
      }
    } else weather();
    guide();
    if (q.bits.length) for (const b of q.bits) {
      c.globalAlpha = clamp((b.life - b.t) * 2, 0, 1);
      rect(b.x, b.y, b.s, b.s, b.c);
    }
    c.globalAlpha = 1;

    /* ───── ひとつずつの 絵 ───── */

    function sunDisc(cc: Cx, x: number, y: number, k: number, a: string, b: string) {
      cc.globalAlpha = 0.28;
      dot(cc, x, y, 15, k, b);
      cc.globalAlpha = 1;
      dot(cc, x, y, 10, k, b);
      dot(cc, x, y, 8, k, a);
    }
    function train(from: HTMLCanvasElement, lamp: number) {
      const ox = q.x * PPM - 40;
      const jig = q.calm || q.v < 0.5 ? 0 : (Math.sin(q.x * 2.1) > 0.93 ? 0.5 : 0);
      const spin = Math.floor(((q.x * PPM) / 3) % 4);
      const level = colorsOf(q.v);
      const flut = q.calm ? (q.v > 2 ? 1 : 0) : q.v < 1.2 ? 0 : 1 + (Math.floor(q.now * (5 + q.v * 0.6)) % 2);
      for (const k of [1, 0]) {
        const wx = ox - k * (CAR + GAP);
        const y = gy(wx + 32) - CARH + 1;
        const flip = k === 1;
        const bx0 = X(wx);
        const sw = Math.round(q.sway * S * (k ? 0.8 : 1));
        const [by, fy0] = [P(y - jig), P(y)];
        put(from, "foot", bx0, fy0, { flip });
        for (const w of [7, 15, 44, 52]) put(from, `wheel${spin}`, bx0 + Math.round((flip ? CAR - w - 7 : w) * S), P(y + 45));
        if (k) {
          // れんけつ・むすび目・パンタグラフ
          const shade = from === dark ? [0.45, 0.48, 0.7] : white;
          rectPx(X(wx + CAR - 1), P(y + 16), (GAP + 2) * S, 25 * S, css(hex(INK).map((v, i) => v * shade[i])));
          for (let j = 0; j < 8; j++) rectPx(X(wx + CAR - 1), P(y + 17 + j * 3), (GAP + 2) * S, 2 * S, css(hex(MID).map((v, i) => v * shade[i])));
          put(from, `tail${flut}`, bx0 - 15 * S + sw, P(y + 10));
          put(from, "panta", bx0 + 20 * S + sw, P(y - 3));
        }
        // 中：まどの うしろ
        const glow = lamp;
        rectPx(bx0 + P(3) + sw, by + P(19), P(flip ? 59 : 53), P(22), css([lerp(150, 255, glow), lerp(186, 224, glow), lerp(222, 138, glow)]));
        if (q.door > 0) for (const d of DOORS) rectPx(bx0 + Math.round((flip ? CAR - d - 9 : d) * S) + sw, by + P(20), P(9), P(20), "#fff0c4");
        // のっている 人
        SEATS.forEach((seat, i) => {
          const who = q.riders[i];
          if (!who || seat.car !== k) return;
          const a = s.map.get(`${who.k}${who.c}0`) as Art;
          const hx = bx0 + Math.round((seat.x - 6) * S) + Math.round(q.sway * S * 2.1);
          c.drawImage(glow > 0.5 ? s.cv : from, a.x, a.y + (who.k === "usagi" ? 1 : 3), 12, 12, hx, by + P(22 + seat.y), 12 * S, 12 * S);
        });
        if (!k) put(glow > 0.5 ? s.cv : from, "shiro", bx0 + P(46) + sw, by + P(21));
        // ドア（左右へ）
        const open = Math.round(q.door * 4 * S);
        for (const d of DOORS) {
          const dx = bx0 + Math.round((flip ? CAR - d - 9 : d) * S) + sw;
          c.save();
          c.beginPath();
          c.rect(dx, by + P(20), 9 * S, 20 * S);
          c.clip();
          put(from, "leaf", dx - open, by + P(20));
          put(from, "leaf2", dx + 5 * S + open, by + P(20));
          rectPx(dx + 4 * S - open, by + P(20), S, 20 * S, INK);
          if (open) rectPx(dx + 4 * S + open, by + P(20), S, 20 * S, INK);
          c.restore();
        }
        put(from, "car", bx0 + sw, by, { flip });
        // はちまきの 8 色（はやさの ドレミ）
        for (let i = 0; i < 8; i++) {
          const on = i < level;
          const sx = flip ? CAR - 8 - i * 6 - 1 + 0 : 4 + i * 6;
          const x0 = flip ? CAR - 53 + i * 6 : sx;
          rectPx(bx0 + P(x0) + sw, by + P(14), P(5), P(5), on ? DYES[i] : css(hex(SH).map((v, j) => v * (from === dark ? 0.5 : lerp(white[j], 1, 0.3)))));
          if (on) rectPx(bx0 + P(x0) + sw, by + P(14), P(5), P(1), mixHex(DYES[i], PAPER, 0.45));
        }
        // とまる しるし（赤。ドア A の 下）
        if (!k) {
          rectPx(bx0 + P(38) + sw, by + P(38), P(5), P(3), PAPER);
          rectPx(bx0 + P(39) + sw, by + P(38), P(3), P(4), "#e2453c");
        }
        if (glow > 0.35 && !k) beam(bx0 + P(63) + sw, by + P(33), glow);
        if (glow > 0.35 && k) rectPx(bx0 + sw, by + P(32), P(2), P(3), "#ff5a4f");
      }
      // まどから 出て 指さす しろ
      if (q.lean > 0) {
        const y = gy(ox + 32) - CARH + 1;
        put(car, "arm", X(ox + 52) + Math.round((q.lean - 1) * 6 * S), P(y + 24));
      }
    }
    function rectPx(x: number, y: number, w: number, h: number, f: string) {
      c.fillStyle = f;
      c.fillRect(x, y, w, h);
    }
    function beam(x: number, y: number, a: number) {
      c.globalCompositeOperation = "lighter";
      for (let i = 0; i < 26; i++) {
        c.globalAlpha = 0.2 * a * (1 - i / 26);
        c.fillStyle = "#ffe9a0";
        const h = Math.round((2 + i * 0.75) * S);
        c.fillRect(x + i * 3 * S, y - Math.round(h / 2) + Math.round(i * 0.4 * S), 3 * S, h);
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    }
    /** えきの うしろ（屋根・なまえ・その えきの かざり） */
    function back(i: number) {
      const L = LINES[i] * PPM;
      const y = gy(L);
      const [x0, x1] = [L - 150, L + 44];
      const tint = (f: string) => css(hex(f).map((v, k) => v * white[k]));
      const at = (x: number, yy: number, w: number, h: number, f: string) => rectPx(X(x), P(y + yy), P(w), P(h), tint(f));
      const deco = (name: string, x: number, dy: number, o = {}) => put(day, name, X(x), P(y + dy), o);
      // 左右の 大きな かざり
      if (i === 1) {
        deco("firS", x0 - 22, -42);
        deco("firS", x1 + 8, -42);
        deco("firM", x1 + 26, -30);
      }
      if (i === 2) lighthouse(x1 + 16);
      if (i === 3) dome(x0 - 34);
      if (i === 4) {
        deco("sakura", x0 - 24, -40);
        windmill(x1 + 22);
      }
      if (i === 0) {
        deco("tree", x0 - 24, -40);
        deco("house2", x1 + 10, -46);
      }
      // ホームの おく・柱・屋根
      at(x0, -13, x1 - x0, 9, "#eef2fa");
      at(x0, -13, x1 - x0, 1, INK);
      for (let x = x0 + 8; x < x1; x += 44) {
        at(x, -60, 3, 48, INK);
        at(x + 1, -60, 1, 48, SH2);
      }
      const roof = ["#ffffff", "#dcecfb", "#7fc4ee", "#5a62b8", "#f9c6da"][i];
      at(x0 - 4, -67, x1 - x0 + 8, 8, INK);
      at(x0 - 3, -66, x1 - x0 + 6, 5, roof);
      for (let x = x0 - 3, k = 0; x < x1 + 3; x += 8, k++) {
        const col = i === 2 ? (k % 2 ? PAPER : "#7fc4ee") : i === 0 ? (k % 2 ? SH : PAPER) : i === 4 ? DYES[k % 8] : roof;
        at(x, -62, Math.min(8, x1 + 3 - x), 4, col);
        if (i === 1) at(x + 2, -58, 2, 2 + (k % 3), PAPER);
        if (i === 3) {
          // 星の ランプ（8 色）
          at(x + 3, -58, 1, 2, INK);
          rectPx(X(x + 2), P(y - 56), P(3), P(3), T.lamp > 0.4 ? (q.calm || Math.floor(q.now * 2 + k) % 4 ? DYES[k % 8] : PAPER) : tint(DYES[k % 8]));
        }
        if (i === 0) at(x + 2, -58, 4, 3, DYES[k % 8]);
      }
      if (i === 1) {
        for (let x = x0 - 5, k = 0; x < x1 + 4; x += 6, k++) {
          const h = 4 + Math.round(1.4 * Math.sin(k * 0.9));
          const w = Math.min(6, x1 + 5 - x);
          at(x, -67 - h, w, h + 2, INK);
          at(x, -66 - h, w, h + 1, PAPER);
          at(x, -65, w, 1, SH);
        }
      }
      // なまえの かんばん
      const mid = L - 56;
      at(mid - 37, -85, 74, 19, INK);
      rectPx(X(mid - 36), P(y - 84), P(72), P(17), T.lamp > 0.4 ? "#fffbe6" : tint(PAPER)); // 夜は あかりが つく
      at(mid - 36, -70, 72, 2, ["#8a93ab", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"][i]);
      c.fillStyle = INK;
      c.font = `${P(11)}px ${font}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(STATIONS[i], X(mid), P(y - 76.5));
    }
    function lighthouse(x: number) {
      const y = gy(x);
      const tint = (f: string) => css(hex(f).map((v, k) => v * white[k]));
      for (let j = 0; j < 62; j++) {
        const w = 7 + Math.round(j * 0.09);
        rectPx(X(x + 10 - w), P(y - 66 + j), P(w * 2), S, tint(INK));
        rectPx(X(x + 11 - w), P(y - 66 + j), P(w * 2 - 2), S, tint(Math.floor(j / 10) % 2 ? "#e2453c" : PAPER));
      }
      rectPx(X(x + 3), P(y - 78), P(14), P(12), tint(INK));
      rectPx(X(x + 5), P(y - 76), P(10), P(8), T.lamp > 0.3 ? "#ffe07a" : tint("#bfe4fb"));
      rectPx(X(x + 1), P(y - 81), P(18), P(4), tint("#e2453c"));
      if (T.lamp > 0.3) {
        const a = q.calm ? 1 : Math.sin(q.now * 1.2);
        c.globalAlpha = 0.28 * T.lamp;
        for (let i = 0; i < 22; i++) rectPx(X(x + 10 + (a > 0 ? i * 3 * a : i * 3 * a)), P(y - 72 - i * 0.35), P(3), P(2 + i * 0.7), "#fff0a8");
        c.globalAlpha = 1;
      }
    }
    function dome(x: number) {
      const y = gy(x);
      const tint = (f: string) => css(hex(f).map((v, k) => v * white[k]));
      rectPx(X(x), P(y - 40), P(38), P(36), tint(INK));
      rectPx(X(x + 1), P(y - 39), P(36), P(35), tint(PAPER));
      for (let j = 0; j < 18; j++) {
        const w = Math.round(Math.sqrt(19 * 19 - (18 - j) ** 2));
        rectPx(X(x + 19 - w), P(y - 58 + j), P(w * 2), S, tint(INK));
        rectPx(X(x + 20 - w), P(y - 58 + j), P(w * 2 - 2), S, tint("#8e9be0"));
      }
      for (let j = 0; j < 16; j++) rectPx(X(x + 19 + j), P(y - 58 - j * 0.8), P(5), P(5), tint(j > 13 ? "#bfe4fb" : j % 6 ? PAPER : INK));
      rectPx(X(x + 15), P(y - 22), P(8), P(18), tint(INK));
      rectPx(X(x + 16), P(y - 21), P(6), P(17), T.lamp > 0.3 ? "#ffe07a" : tint("#bfe4fb"));
    }
    function windmill(x: number) {
      const y = gy(x);
      const tint = (f: string) => css(hex(f).map((v, k) => v * white[k]));
      for (let j = 0; j < 46; j++) {
        const w = 6 + Math.round(j * 0.12);
        rectPx(X(x + 10 - w), P(y - 50 + j), P(w * 2), S, tint(INK));
        rectPx(X(x + 11 - w), P(y - 50 + j), P(w * 2 - 2), S, tint(PAPER));
      }
      for (let j = 0; j < 8; j++) rectPx(X(x + 10 - j), P(y - 58 + j), P(j * 2 + 1), S, tint("#e2453c"));
      const a0 = q.calm ? 0.4 : q.now * 0.9;
      for (let k = 0; k < 4; k++) for (let r = 3; r < 24; r++) {
        const a = a0 + (k * Math.PI) / 2;
        const [dx, dy] = [Math.cos(a), Math.sin(a)];
        rectPx(X(x + 10 + dx * r - 1), P(y - 50 + dy * r - 1), P(2), P(2), tint(r > 6 ? DYES[(k * 2) % 8] : INK));
        if (r > 8) rectPx(X(x + 10 + dx * r - dy * 3), P(y - 50 + dy * r + dx * 3), P(2), P(2), tint(PAPER));
      }
    }
    /** 手前の ホーム（とまる 線・ベンチの ねこ・しんごう・人） */
    function platform(i: number) {
      const L = LINES[i] * PPM;
      const y = gy(L) - 11;
      const tint = (f: string) => css(hex(f).map((v, k) => v * lerp(white[k], 1, 0.3)));
      const at = (x: number, yy: number, w: number, h: number, f: string) => rectPx(X(x), P(y + yy), X(x + w) - X(x), P(h), tint(f));
      const [x0, x1] = [L - 168, L + 64];
      for (let k = 0; k < 10; k++) {
        at(x0 - 10 + k, 10 - k, 1, 8 + k, PAPER);
        at(x1 + k, k, 1, 18 - k, PAPER);
        at(x0 - 10 + k, 10 - k, 1, 1, INK);
        at(x1 + k, k, 1, 1, INK);
      }
      at(x0, 0, x1 - x0, 18, "#eef3fb");
      at(x0, 0, x1 - x0, 1, INK);
      at(x0, 1, x1 - x0, 4, PAPER);
      at(x0, 5, x1 - x0, 1, SH2);
      for (let x = x0 + 2, k = 0; x < x1 - 2; x += 5, k++) at(x, 2, 3, 2, i === 4 ? DYES[k % 8] : "#f7d03a");
      for (let x = x0 + 14; x < x1; x += 20) at(x, 6, 1, 12, SH2);
      at(x0 - 10, 17, x1 - x0 + 20, 1, INK);
      if (i) {
        // ぴったりの はば（うすい みどり）と、とまる 線
        rectPx(X(L - 5), P(y + 6), P(9), P(11), tint("#bff0cd"));
        rectPx(X(L - 2), P(y), P(3), P(17), "#e2453c");
        c.globalAlpha = 0.6;
        for (let k = 0; k < 9; k++) rectPx(X(L - 1), P(y - 5 - k * 6), S, 3 * S, "#e2453c");
        c.globalAlpha = 1;
        put(s.cv, "here", X(L - 10), P(y - 71 + (q.calm ? 0 : Math.round(Math.sin(q.now * 4)))));
        c.fillStyle = PAPER;
        c.font = `${P(7)}px ${font}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("ここ", X(L - 0.5), P(y - 65.7 + (q.calm ? 0 : Math.round(Math.sin(q.now * 4)))));
      }
      const put2 = (name: string, x: number, dy = 0, o = {}) => {
        const a = s.map.get(name) as Art;
        put(T.lamp > 0.4 ? s.cv : car, name, X(x), P(y + 2 - a.h + dy), o);
      };
      put2("light", x0 + 4);
      put2(q.signal && i === q.here ? "signalG" : "signalR", x1 - 10);
      put2("bench", x0 + 24);
      put2(q.happy > 0 ? "catA" : "catZ", x0 + 29, -9);
      if (T.lamp > 0.4) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = 0.22 * T.lamp;
        dot(c, X(x0 + 12), P(y - 38), 13, S, "#ffdf80");
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
      }
      // スピーカーから 出る メロディーの 色の 音ぷ
      if (i === q.here) for (const n of q.notes) {
        const t = n.t;
        c.globalAlpha = clamp(2.2 - t * 1.6, 0, 1);
        const [nx, ny] = [x0 + 20 + t * 40 + n.c * 4, y - 46 - t * 14 - n.c * 2 + (q.calm ? 0 : Math.sin(t * 9) * 2)];
        rectPx(X(nx + 3), P(ny - 7), S, 7 * S, INK);
        rectPx(X(nx + 3), P(ny - 7), 4 * S, 2 * S, INK);
        rectPx(X(nx - 1), P(ny - 1), 5 * S, 4 * S, INK);
        rectPx(X(nx), P(ny), 3 * S, 2 * S, DYES[n.c]);
        c.globalAlpha = 1;
      }
      if (i === q.here) for (const w of q.walkers) {
        const a = s.map.get(`${w.who.k}${w.who.c}${w.pose}`) as Art;
        if (w.hide && w.hide >= 1) continue;
        put(car, `${w.who.k}${w.who.c}${w.pose}`, X(L + w.x - 6), P(y + 3 - a.h - w.y), { flip: w.flip, alpha: w.hide ? 1 - w.hide : undefined });
      }
    }
    function crossing(front: boolean) {
      const x = CROSS * PPM;
      if (!see(x, 80)) return;
      const y = gy(x);
      const blink = q.calm ? 0 : Math.floor(q.now * 3) % 2;
      if (!front) {
        rectPx(X(x - 13), P(y - 7), P(26), P(60), css(hex("#e9e6ea").map((v, k) => v * white[k])));
        return;
      }
      for (let k = 0; k < 4; k++) rectPx(X(x - 10 + k * 6), P(y + 9), P(3), P(2), css(hex(PAPER).map((v, i) => v * white[i])));
      rectPx(X(x - 13), P(y), P(26), S, INK);
      put(car, `gate${blink}`, X(x - 19), P(y - 9));
      stand(car, "car0", x - 1, 27);
      stand(car, `hito4${q.happy > 0 || Math.floor(q.now * 4) % 2 ? 3 : 0}`, x + 20, 25);
    }
    function mountain() {
      const tint = (f: string) => css(hex(f).map((v, k) => v * white[k]));
      const y = railY;
      const top = (wx: number) => y - 8 - 138 * Math.min(smoothstep((wx - ta + 66) / 108), smoothstep((tb + 66 - wx) / 108)) - 2.5 * Math.sin(wx * 0.09);
      const step4 = 2;
      for (let wx = Math.floor(Math.max(cam, ta - 70) / step4) * step4; wx < Math.min(cam + W, tb + 70); wx += step4) {
        const t = Math.max(-4, top(wx + 2));
        const [a, w] = [X(wx), X(wx + step4) - X(wx)];
        const inside = wx >= ta && wx < tb;
        if (!inside && t < y - 6) {
          rectPx(a, P(t), w, P(y - 6 - t), tint(INK));
          rectPx(a, P(t + 1), w, P(y - 7 - t), tint(PAPER));
          if (y - 14 > t) rectPx(a, P(t + 7 + (Math.floor(wx / 4) % 3) * 2), w, P(y - 13 - t - (Math.floor(wx / 4) % 3) * 2), tint(SH));
          const slope = top(wx + 4) - top(wx);
          if (Math.abs(slope) > 2.4) rectPx(a, P(t), w, P(Math.min(3, Math.abs(slope) / 2)), tint(INK));
        }
        if (!inside) continue;
        // 切り口：だんボールの しま（中に ひみつ）。上の はしは 白い 紙
        rectPx(a, P(t), w, P(y - 46 - t), tint("#ecd3a4"));
        rectPx(a, P(y), w, H * S, tint("#ecd3a4"));
        for (let k = -2; k < 8; k++) {
          const ly = k < 0 ? y - 6 - k * 17 : y - 60 - k * 17;
          if (ly < t - 4) break;
          rectPx(a, P(ly), w, S, tint("#b98a5e"));
          rectPx(a, P(ly + 9), w, S, tint("#b98a5e"));
          rectPx(a, P(ly + 4.5 + 3.6 * Math.sin(wx * 0.42)), w, P(1.6), tint("#d3ae74"));
        }
        rectPx(a, P(t), w, P(1), tint(INK));
        rectPx(a, P(t + 1), w, P(4), tint(PAPER));
        rectPx(a, P(t + 5), w, P(1), tint(INK));
      }
      const [l, r] = [X(ta), X(tb)];
      rectPx(l, P(y - 50), r - l, P(57), "#1b2040");
      rectPx(l, P(y - 47), r - l, P(54), "#2b3260");
      for (let wx = ta + 12; wx < tb; wx += 24) rectPx(X(wx), P(y - 46), P(1), P(40), "#232a54");
      rectPx(l, P(y - 6), r - l, P(6), "#3a4070");
      rectPx(l, P(y), r - l, S, "#0e1230");
      for (let wx = ta + 22; wx < tb - 8; wx += 46) {
        rectPx(X(wx), P(y - 46), P(7), P(3), "#ffe07a");
        c.globalCompositeOperation = "lighter";
        for (let k = 0; k < 10; k++) {
          c.globalAlpha = 0.11 * (1 - k / 10);
          rectPx(X(wx - k * 1.3), P(y - 43 + k * 4), P(7 + k * 2.6), P(4), "#ffd980");
        }
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
      }
      // 山の 中の ひみつ（汽笛で もぐらが 手を ふる）
      put(s.cv, "ants", X(ta + 34), P(y - 78));
      put(s.cv, "den", X(ta + 92), P(y - 84));
      put(s.cv, `mole${q.happy > 0 && Math.floor(q.now * 6) % 2 ? 1 : 0}`, X(ta + 160), P(y - 82));
      put(s.cv, "chest", X(ta + 220), P(y - 92));
      put(s.cv, "shell", X(ta + 22), P(y + 11));
      put(s.cv, "bones", X(ta + 108), P(y + 10));
      for (let k = 0; k < 8; k++) {
        const [gx, gy0] = [ta + 182 + k * 13, y + 12 + ((k * 7) % 11)];
        rectPx(X(gx + 1), P(gy0 - 1), P(3), P(5), INK);
        rectPx(X(gx), P(gy0), P(5), P(3), INK);
        rectPx(X(gx + 1), P(gy0), P(3), P(3), DYES[k]);
        rectPx(X(gx + 1), P(gy0), P(1), P(1), PAPER);
      }
      c.fillStyle = "#fff0c4";
      c.font = `${P(7)}px ${font}`;
      c.textAlign = "left";
      c.textBaseline = "alphabetic";
      if (!q.calm) c.fillText("z", X(ta + 122 + Math.sin(q.now * 2) * 2), P(y - 78 - ((q.now * 5) % 6)));
    }
    function portals() {
      const y = railY;
      const tint = (f: string) => css(hex(f).map((v, k) => v * white[k]));
      for (const [wx, dir] of [[ta, -1], [tb, 1]] as const) {
        const x = dir < 0 ? wx - 9 : wx;
        rectPx(X(x - 1), P(y - 58), P(11), P(65), tint(INK));
        for (let j = 0; j < 9; j++) {
          rectPx(X(x), P(y - 57 + j * 7), P(9), P(6), tint(j % 2 ? "#dfe5f0" : PAPER));
        }
        rectPx(X(x - 4), P(y - 62), P(17), P(6), tint(INK));
        rectPx(X(x - 3), P(y - 61), P(15), P(4), tint("#f7d03a"));
      }
    }
    function truss() {
      const y = railY;
      const tint = (f: string) => css(hex(f).map((v, k) => v * white[k]));
      const bar = (x: number, yy: number, w: number, h: number) => {
        rectPx(X(x), P(y + yy), X(x + w) - X(x), P(h), tint(INK));
        rectPx(X(x + (w > 3 ? 0 : 1)), P(y + yy + 1), X(x + w - (w > 3 ? 0 : 1)) - X(x + (w > 3 ? 0 : 1)), P(h - 2), tint(PAPER));
      };
      bar(bx[0] + 12, -58, bx[1] - bx[0] - 24, 5);
      bar(bx[0] - 4, 3, bx[1] - bx[0] + 8, 6);
      for (let k = 0; k <= 6; k++) {
        const x = bx[0] + 12 + (k * (bx[1] - bx[0] - 28)) / 6;
        bar(x, -56, 4, 60);
        if (k === 6) break;
        const w = (bx[1] - bx[0] - 28) / 6;
        for (let j = 0; j < 57; j += 1) {
          const t = j / 57;
          const xx = k % 2 ? x + 3 + t * (w - 2) : x + w - t * (w - 2);
          rectPx(X(xx - 1), P(y - 54 + j), P(3), S, tint(INK));
          rectPx(X(xx), P(y - 54 + j), P(1), S, tint(PAPER));
        }
      }
    }
    function passing(x: number) {
      // すれちがう でんしゃ（むこうの 線路。まどが ぜんぶ ともる）
      const wx = x * PPM;
      if (!see(wx, 220)) return;
      for (let k = 0; k < 3; k++) {
        const cx0 = wx + k * 67;
        const y = gy(cx0 + 32) - CARH - 4;
        put(day, "foot", X(cx0), P(y));
        rectPx(X(cx0 + 3), P(y + 19), P(53), P(22), "#ffe08a");
        for (const a of [21, 30, 11, 40]) put(s.cv, `${["hito", "usagi", "neko", "kuma"][(k + a) % 4]}${(a + k) % 8}0`, X(cx0 + a - 6), P(y + 18));
        for (const d of DOORS) for (const e of [0, 1]) put(day, e ? "leaf2" : "leaf", X(cx0 + CAR - d - 9 + e * 5), P(y + 20));
        put(day, "car", X(cx0), P(y), { flip: true });
        for (let i = 0; i < 8; i++) rectPx(X(cx0 + CAR - 53 + i * 6), P(y + 14), P(5), P(5), DYES[(i + k) % 8]);
      }
    }
    function weather() {
      const snow = clamp((q.x - 84) / 26, 0, 1) * clamp((196 - q.x) / 14, 0, 1);
      if (snow > 0) mob(Math.round(64 * snow), (i) => {
        const sp = 9 + rnd(i) * 12;
        const x = wrap(rnd(i + 60) * 400 - cam * (0.5 + rnd(i) * 0.6) + Math.sin(t + i) * 5, W + 8) - 4;
        rect(x, wrap(rnd(i + 30) * 200 + t * sp, H + 6) - 3, i % 4 ? 1.5 : 2.4, i % 4 ? 1.5 : 2.4, i % 12 === 0 ? DYES[(i / 12) % 8] : PAPER);
      });
      const petal = clamp((q.x - 618) / 24, 0, 1);
      if (petal > 0) mob(Math.round(40 * petal), (i) => {
        const x = wrap(rnd(i + 70) * 400 - cam * (0.6 + rnd(i) * 0.5) + Math.sin(t * 1.4 + i) * 8, W + 8) - 4;
        rect(x, wrap(rnd(i + 20) * 200 + t * (7 + rnd(i) * 8), H + 6) - 3, 2, 1.4, i % 3 ? "#fbb9d0" : DYES[i % 8]);
      });
    }
    /** 「ここから ブレーキ」の 点線と、とまる みこみの はた */
    function guide() {
      const label = (text: string, x: number, y: number, bg: string, fg: string) => {
        c.font = `${P(9)}px ${font}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        const w = c.measureText(text).width + P(10);
        const px = clamp(X(x), w / 2 + P(2), W * S - w / 2 - P(2));
        rectPx(px - w / 2 - S, P(y - 8) - S, w + 2 * S, P(16) + 2 * S, INK);
        rectPx(px - w / 2, P(y - 8), w, P(16), bg);
        c.fillStyle = fg;
        c.fillText(text, px, P(y) + Math.round(S / 2));
      };
      if (q.hint !== null) {
        const wx = q.hint * PPM;
        if (wx > cam - 10 && wx < cam + W + 60) {
          const y = gy(wx);
          for (let k = 0; k < 11; k++) {
            rectPx(X(wx - 2), P(y - 58 + k * 7), P(4), P(5), INK);
            rectPx(X(wx - 1), P(y - 57 + k * 7), P(2), P(3), "#f39a2b");
          }
          // ひくい 絵では、上の ふきだしに かくれない ところまで 下げる
          label("ここから ブレーキ", wx, Math.max(y - 66, q.tipY + 10), "#f39a2b", INK);
        }
      }
      if (q.flag !== null) {
        const wx = q.flag * PPM;
        if (see(wx, 12)) {
          const y = gy(wx) + 8;
          const ok = Math.abs(q.flag - q.line) <= 0.5;
          for (let j = 0; j < 7; j++) {
            rectPx(X(wx - j * 0.9 - 1), P(y + j), P(j * 1.8 + 2), S, INK);
            if (j > 1) rectPx(X(wx - j * 0.9), P(y + j), P(j * 1.8), S, ok ? "#5fbe85" : "#f7d03a");
          }
          rectPx(X(wx - 7), P(y + 7), P(14), P(2), INK);
        }
      }
    }
  }
  const smoothstep = (t: number) => {
    const u = clamp(t, 0, 1);
    return u * u * (3 - 2 * u);
  };
  /** 画面の 細かさの まる */
  function dot(c: Cx, x: number, y: number, r: number, k: number, f: string) {
    c.fillStyle = f;
    for (let j = -r; j <= r; j++) {
      const w = Math.round(Math.sqrt(r * r - j * j));
      if (w) c.fillRect(x - w * k, y + j * k, (w * 2 + 1) * k, k);
    }
  }
  function moon(c: Cx, S: number, x: number, y: number, a: number) {
    c.globalAlpha = a;
    for (let j = -9; j <= 9; j++) {
      const w = Math.round(Math.sqrt(81 - j * j));
      const w2 = Math.sqrt(Math.max(0, 64 - j * j));
      const x0 = -w;
      const x1 = Math.abs(j) < 8 ? Math.round(5 - w2) : w;
      c.fillStyle = "#fff3b0";
      c.fillRect(Math.round((x + x0) * S), Math.round((y + j) * S), Math.max(1, x1 - x0) * S, S);
    }
    c.globalAlpha = 1;
  }
  function whale(c: Cx, S: number, x: number, y: number, q: Scene) {
    const a = s.map.get("whale") as Art;
    const pop = Math.sin(Math.min(1, q.whale / 2.4) * Math.PI);
    const h = Math.round(14 * pop);
    if (h < 1) return;
    c.drawImage(s.cv, a.x, a.y, a.w, h, Math.round(x * S), Math.round((y - h) * S), a.w * S, h * S);
    if (q.whale > 0.7 && q.whale < 2) for (let i = 0; i < 18; i++) {
      const t = ((q.whale - 0.7) * 1.6 + i / 18) % 1;
      c.fillStyle = i % 3 ? "#d6f1ff" : DYES[i % 8];
      c.fillRect(Math.round((x + 9 + (i % 2 ? 1 : -1) * t * (4 + (i % 5))) * S), Math.round((y - h - 4 - Math.sin(t * Math.PI) * 18) * S), 2 * S, 2 * S);
    }
  }
  /** とおくの かんらんしゃ（8 色の ゴンドラ） */
  function wheel8(c: Cx, S: number, x: number, y: number, q: Scene, a: number, lit: boolean) {
    c.globalAlpha = a;
    const r = 25;
    const turn = q.calm ? 0.3 : q.now * 0.16;
    if (lit) {
      for (let k = 0; k < 24; k++) {
        const t = turn + (k * Math.PI) / 12;
        const [gx, gy] = [x + Math.cos(t) * r, y + Math.sin(t) * r];
        c.fillStyle = k % 3 ? "#fff3b0" : DYES[k / 3];
        if (k % 3) c.fillRect(Math.round(gx * S), Math.round(gy * S), S, S);
        else if (gy < y + 14) c.fillRect(Math.round((gx - 2) * S), Math.round(gy * S), 5 * S, 4 * S);
      }
      c.globalAlpha = 1;
      return;
    }
    c.fillStyle = soft[1];
    for (let i = 0; i < 64; i++) c.fillRect(Math.round((x + Math.cos(i / 10.19) * r) * S), Math.round((y + Math.sin(i / 10.19) * r) * S), S, S);
    for (let j = 0; j < 34; j++) for (const d of [-1, 1]) c.fillRect(Math.round((x + d * j * 0.4) * S), Math.round((y + j) * S), S, S);
    for (let k = 0; k < 8; k++) {
      const t = turn + (k * Math.PI) / 4;
      for (let i = 2; i < r; i += 2) c.fillRect(Math.round((x + Math.cos(t) * i) * S), Math.round((y + Math.sin(t) * i) * S), S, S);
    }
    for (let k = 0; k < 8; k++) {
      const t = turn + (k * Math.PI) / 4;
      const [gx, gy] = [x + Math.cos(t) * r, y + Math.sin(t) * r];
      c.fillStyle = soft[1];
      c.fillRect(Math.round((gx - 3) * S), Math.round((gy - 1) * S), 7 * S, 6 * S);
      c.fillStyle = mixHex(DYES[k], PAPER, 0.1);
      c.fillRect(Math.round((gx - 2) * S), Math.round(gy * S), 5 * S, 4 * S);
    }
    c.globalAlpha = 1;
  }
  function bow() {
    const cv = document.createElement("canvas");
    cv.width = 240;
    cv.height = 116;
    const c = cv.getContext("2d") as Cx;
    for (let k = 0; k < 8; k++) {
      const r = 112 - k * 4;
      for (let x = -r; x <= r; x++) {
        const y = Math.sqrt(r * r - x * x);
        const y2 = Math.sqrt(Math.max(0, (r - 4) * (r - 4) - x * x));
        R(c, 120 + x, 114 - Math.round(y), 1, Math.max(1, Math.round(y - y2)), DYES[k]);
      }
    }
    return cv;
  }
  function bridgeUnder(c: Cx, S: number, x0: number, x1: number, y: number, H: number, q: Scene, tint: readonly number[]) {
    const col = (f: string) => css(hex(f).map((v, k) => (v * tint[k]) / 255));
    c.fillStyle = col("#8fd0f0");
    c.fillRect(x0, y + 7 * S, x1 - x0, H);
    for (let i = 0; i < 46; i++) {
      const w = (4 + (i % 5)) * S;
      const px = x0 + Math.round(rnd(i) * (x1 - x0 - w));
      c.fillStyle = col(i % 3 ? "#b9e4f8" : PAPER);
      c.fillRect(px, y + Math.round((10 + rnd(i + 9) * 24 + (q.calm ? 0 : Math.sin(q.now * 2 + i) * 0.8)) * S), w, S);
    }
    for (let k = 0; k < 4; k++) {
      const px = x0 + Math.round(((k + 0.5) / 4) * (x1 - x0)) - 5 * S;
      c.fillStyle = col(INK);
      c.fillRect(px, y + 7 * S, 10 * S, H);
      c.fillStyle = col(SH2);
      c.fillRect(px + S, y + 7 * S, 8 * S, H);
    }
  }
  return { draw, sheet: s.cv, warm: scenery, pictures: s.map };
}

/** のっている 人の 場所（車りょう・車の 中の x・y。ドア A の まえは あけておく） */
const SEATS = [
  { car: 0, x: 21.5, y: 0 },
  { car: 0, x: 30.5, y: 1 },
  { car: 1, x: 42, y: 0 },
  { car: 1, x: 33, y: 1 },
  { car: 0, x: 11, y: 0 },
  { car: 1, x: 23, y: 0 },
  { car: 1, x: 52, y: 1 },
] as const;
export const RIDERS = SEATS.length;
/** ドアの 場所（ドアの しるしから・ドット） */
export const DOOR_X = [0, -29, -55] as const;
/** はやさ → 色の つく 数（0〜8）。ドレミの 音も これで 決まる */
export const colorsOf = (v: number) => (v < 0.4 ? 0 : clamp(Math.ceil((v / SPEC.easy.p[1][1]) * 7.6), 1, 8));

/* ───── 計器（はやさ・のこり・おちゃ）。おちゃは でんしゃの ゆれで かたむき、ゆれすぎると こぼれる ───── */

/** left：えきの 線まで（m。行きすぎは マイナス。null は とまっている）・name：つぎの えき（とまっている ときは その えき） */
export type Meter = { v: number; limit: number; left: number | null; name: string; tea: number; tilt: number; spill: number; shut: boolean; dark: boolean };
export const METER = { w: 88, h: 84 } as const;
const dial: { key: string; cv: HTMLCanvasElement | null } = { key: "", cv: null };
export function paintGauge(c: Cx, S: number, g: Meter, font: string) {
  const [ink, paper, dim] = g.dark ? ["#eef4ff", "#182747", "#3a4a78"] : [INK, PAPER, "#d5deee"];
  const r = (x: number, y: number, w: number, h: number, f: string) => {
    c.fillStyle = f;
    c.fillRect(Math.round(x * S), Math.round(y * S), Math.max(1, Math.round(w * S)), Math.max(1, Math.round(h * S)));
  };
  const text = (t: string, x: number, y: number, size: number, f: string, al: CanvasTextAlign = "center") => {
    c.fillStyle = f;
    c.font = `${Math.round(size * S)}px ${font}`;
    c.textAlign = al;
    c.textBaseline = "alphabetic";
    c.fillText(t, Math.round(x * S), Math.round(y * S));
  };
  c.clearRect(0, 0, METER.w * S, METER.h * S);
  const [cx, cy] = [31, 31];
  const at = (kmh: number) => Math.PI * (1.12 - (1.24 * kmh) / 60);
  // 8 色の わ（でんしゃの はちまきと おなじ）は、色の 数が かわった ときだけ 作りなおす
  const level = colorsOf(g.v);
  const key = [S, level, g.limit, g.dark].join();
  if (dial.key !== key) {
    dial.key = key;
    dial.cv ??= document.createElement("canvas");
    dial.cv.width = METER.w * S;
    dial.cv.height = 50 * S;
    const d = dial.cv.getContext("2d") as Cx;
    const to = c;
    c = d;
    for (let i = 0; i < 168; i++) {
      const kmh = (i / 168) * 60;
      const seg = Math.floor((kmh / KMHTOP) * 8);
      const a = at(kmh);
      const f = seg < 8 ? (seg < level ? DYES[seg] : dim) : g.dark ? "#55648f" : "#bcc6da";
      for (let k = 23; k < 29; k++) r(cx + Math.cos(a) * k, cy - Math.sin(a) * k, 1.2, 1.2, k === 28 ? ink : f);
    }
    for (let k = 0; k <= 60; k += 10) {
      const a = at(k);
      for (let j = 19; j < 23; j++) r(cx + Math.cos(a) * j, cy - Math.sin(a) * j, 1.2, 1.2, ink);
    }
    if (g.limit) {
      const a = at(g.limit);
      for (let j = 0; j < 6; j++) for (let k = -j; k <= j; k += 1) r(cx + Math.cos(a) * (22 + j) - Math.sin(a) * k * 0.5, cy - Math.sin(a) * (22 + j) - Math.cos(a) * k * 0.5, 1.2, 1.2, "#e2453c");
    }
    c = to;
  }
  if (dial.cv) c.drawImage(dial.cv, 0, 0);
  const a = at(Math.min(60, g.v * 3.6));
  for (let j = -4; j < 19; j++) r(cx + Math.cos(a) * j - 0.5, cy - Math.sin(a) * j - 0.5, j > 14 ? 1.4 : 2, j > 14 ? 1.4 : 2, j > 12 ? "#e2453c" : ink);
  r(cx - 2, cy - 3, 5, 7, ink);
  r(cx - 3, cy - 2, 7, 5, ink);
  r(cx - 1, cy - 1, 3, 3, paper);
  text(String(Math.round(g.v * 3.6)), cx + 1, 47, 12, ink);
  text("km/h", cx + 18, 47, 6, ink);

  // おちゃ（すきとおった ゆのみ）
  const [tx, ty] = [66, 12];
  r(tx - 1, ty, 20, 16, ink);
  r(tx + 1, ty + 16, 16, 2, ink);
  r(tx, ty, 18, 15, g.dark ? "#2a3a63" : "#f1f7fd");
  for (let i = 0; i < 18; i++) {
    const top = 14 - 11 * g.tea + clamp(g.tilt * 13, -5, 5) * ((i - 8.5) / 8.5);
    const y0 = clamp(top, 0, 15);
    r(tx + i, ty + y0, 1.1, 15 - y0, "#9ccc65");
    if (y0 < 14.5) r(tx + i, ty + y0, 1.1, 1, "#d9efb0");
  }
  r(tx - 1, ty, 1, 16, ink);
  r(tx + 18, ty, 1, 16, ink);
  r(tx - 3, ty + 18, 24, 2, "#b98a5e");
  if (g.spill > 0) for (let i = 0; i < 4; i++) r(g.tilt > 0 ? tx - 2 - i * 1.4 : tx + 19 + i * 1.4, ty - 2 + ((1 - g.spill) * 18 + i * 3) % 18, 2, 2, "#9ccc65");
  text("おちゃ", tx + 9, ty - 3, 6.5, ink);

  // ドアの ランプ（しまったら つく。うんてんしは これを 見て 出発する）
  r(63, 40, 22, 9, ink);
  r(64, 41, 20, 7, g.shut ? "#ffd76a" : g.dark ? "#2a3a63" : "#eef2f9");
  text("とじた", 74, 46.6, 6, g.shut ? INK : g.dark ? "#7f90bd" : MID);

  // のこり（大きく。線に 近づいたら 色が つく：じょうず → ぴったり）
  r(2, 52, 84, 1, dim);
  if (g.left === null) return text(g.name, 44, 74, 15, ink);
  const n = Math.abs(g.left);
  const f = n <= 0.5 ? (g.dark ? "#7fe0a8" : "#23824c") : n <= 2 ? (g.dark ? "#ffc46b" : "#b35f00") : ink;
  text(g.left < -0.005 ? "いきすぎ" : `${g.name}まで`, 2, 61, 7.5, ink, "left");
  text(n < 9.95 ? n.toFixed(1) : String(Math.round(n)), 75, 81, 28, f, "right");
  text("m", 86, 81, 13, f, "right");
}
const KMHTOP = SPEC.easy.p[1][1] * 3.6 * 1.05;

/* ───── しろの うんてんし（しゅっぱつ しんこう！ と さす）と、うんてん めんきょ ───── */

export const SHASHO: readonly string[] = [
  "....bbbbbbbbb...............",
  "...bbbbbbbbbbb..............",
  "...bbbbyybbbbb..............",
  "...kkkkkkkkkkkkk............",
  "....kwwwwwwwwwwk............",
  "....kwwwwwwwwwwk............",
  "....kwwwwwkwwkwk............",
  "....kwwwwwkwwkwk............",
  "....kwwwwwkwwkwkkkkkkkkkk...",
  "....kwwwwwwwwwwwwwwwwwwwwkkk",
  "....kwwwwwwkkwwwwwwwwwwwwwwk",
  "....kwwwwwwwwwwkkkkkkwwwwkkk",
  "....kwwwwwwwwwwk.....kwwwk..",
  "....kllllllllllk......kkk...",
  "....kkkkkkkkkkkk............",
  "......k....k................",
  "......k....k................",
  ".....kk....kk...............",
];
export const RANKS = [
  { name: "でんせつの うんてんし", c: "#6f58dd" },
  { name: "ていしゃ めいじん", c: "#d9a300" },
  { name: "ベテラン うんてんし", c: "#3b5cc4" },
  { name: "いちにんまえ", c: "#3d9465" },
  { name: "みならい うんてんし", c: "#c9761a" },
] as const;
export type Card = { stops: readonly { cm: number; g: number }[]; total: number; rank: number; tea: number; safe: boolean; day: string };
export const lengthOf = (cm: number) => {
  const a = Math.abs(cm);
  return a < 100 ? `${a}\u00a0cm` : `${(a / 100).toFixed(1)}\u00a0m`;
};
export const CARD = { w: 1000, h: 630 } as const;
/** うんてん めんきょ（1000×630。けっかの 札と、保存する 画像） */
export function paintCard(c: Cx, d: Card, font: string) {
  const S = 5;
  const r = (x: number, y: number, w: number, h: number, f: string) => {
    c.fillStyle = f;
    c.fillRect(Math.round(x * S), Math.round(y * S), Math.round(w * S), Math.round(h * S));
  };
  const text = (t: string, x: number, y: number, px: number, f: string, al: CanvasTextAlign = "left") => {
    c.fillStyle = f;
    c.font = `${px}px ${font}`;
    c.textAlign = al;
    c.textBaseline = "alphabetic";
    c.fillText(t, x * S, y * S);
  };
  const rank = RANKS[d.rank];
  r(0, 0, 200, 126, "#bfe4fb");
  r(5, 5, 190, 116, INK);
  r(4, 6, 192, 114, INK);
  r(6, 6, 188, 114, "#fffdf6");
  r(5, 7, 190, 112, "#fffdf6");
  DYES.forEach((col, i) => r(6 + i * 23.5, 7, 23.5, 4, col));
  text("うんてん めんきょ", 13, 26, 62, INK);
  text(d.day.replaceAll("-", "."), 187, 25, 34, "#434a74", "right");
  r(13, 30, 174, 1, "#c9d3e6");
  // しゃしん
  r(13, 35, 48, 52, INK);
  r(14, 36, 46, 50, "#7fd0f5");
  r(14, 72, 46, 14, "#dcefdc");
  rows2(c, SHASHO.map((l, i) => l.slice(0, 15) + (i > 7 && i < 12 ? "k" : l[15])), 13.5, 37, 2.62);
  // くらい
  text("しろてつ", 67, 43, 30, "#434a74");
  c.font = `66px ${font}`;
  text(rank.name, 67, 56, Math.floor(Math.min(66, (66 * 594) / c.measureText(rank.name).width)), rank.c);
  text("4つの えきの ずれ", 67, 68, 32, "#434a74");
  text(lengthOf(d.total).replace("\u00a0", " "), 186, 69, 58, INK, "right");
  r(67, 72, 120, 1, "#c9d3e6");
  text("おちゃの のこり", 67, 82, 32, "#434a74");
  for (let i = 0; i < 5; i++) {
    const x = 124 + i * 9;
    r(x, 75, 7, 8, INK);
    r(x + 1, 75, 5, 7, i < Math.round(d.tea * 5) ? "#9ccc65" : PAPER);
  }
  if (d.safe) {
    r(170, 74, 17, 10, "#3d9465");
    text("あんぜん", 178.5, 81, 19, PAPER, "center");
  }
  // 4 つの えき
  d.stops.forEach((s, i) => {
    const x = 13 + i * 44;
    r(x, 91, 42, 24, INK);
    r(x + 1, 92, 40, 22, ["#e3f2fd", "#fde8d2", "#dfe2fa", "#fde4ee"][i]);
    text(STATIONS[i + 1].slice(0, 2), x + 4, 100, 30, INK);
    text(lengthOf(s.cm).replace("\u00a0", " "), x + 38, 111, 38, INK, "right");
    // ◎○△
    const [mx, my, col] = [x + 34, 97, s.g === 2 ? "#e2453c" : s.g === 1 ? "#f39a2b" : MID];
    if (s.g) {
      c.strokeStyle = col;
      c.lineWidth = 6;
      for (const q of s.g === 2 ? [18, 8] : [16]) {
        c.beginPath();
        c.arc(mx * S, my * S, q, 0, Math.PI * 2);
        c.stroke();
      }
    } else {
      c.strokeStyle = col;
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(mx * S, my * S - 16);
      c.lineTo(mx * S + 17, my * S + 13);
      c.lineTo(mx * S - 17, my * S + 13);
      c.closePath();
      c.stroke();
    }
  });
  if (d.stops.every((s) => s.g === 2)) {
    // 4 つとも ぴったり：金の しるし（しゃしんの かど）
    const [x, y] = [54.5, 80];
    for (let k = 0; k < 16; k++) {
      c.fillStyle = k % 2 ? "#f7d03a" : "#f0b400";
      c.beginPath();
      c.moveTo(x * S, y * S);
      c.arc(x * S, y * S, 48, (k * Math.PI) / 8, ((k + 1) * Math.PI) / 8);
      c.fill();
    }
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(x * S, y * S, 35, 0, Math.PI * 2);
    c.fill();
    text("ぴったり", x, y - 0.2, 16, "#8a5a00", "center");
    text("4つ", x, y + 4.6, 25, "#8a5a00", "center");
  }
}
function rows2(c: Cx, art: readonly string[], x: number, y: number, k: number) {
  const pal: Record<string, string> = { k: INK, w: PAPER, l: SH2, b: "#3b5cc4", y: "#f7d03a" };
  art.forEach((line, j) => {
    for (let i = 0; i < line.length; i++) {
      const f = pal[line[i]];
      if (!f) continue;
      const [x0, y0] = [Math.round((x + i * k) * 5), Math.round((y + j * k) * 5)];
      c.fillStyle = f;
      c.fillRect(x0, y0, Math.round((x + (i + 1) * k) * 5) - x0, Math.round((y + (j + 1) * k) * 5) - y0);
    }
  });
}
