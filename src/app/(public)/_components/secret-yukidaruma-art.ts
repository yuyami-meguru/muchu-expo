/*
 * しろの ゆきだるま の 絵と うごき（React は 使わない。のはらの 所は node でも うごく＝.work/agent-yukidaruma/sim.ts で 大きさを 調整）。画面は secret-yukidaruma.tsx
 * - 絵は 160 × 160 マス。しろの せ（18 マス）が「しろの 1 ばい」
 * - のはら（上から 見た 絵）：マスごとの ゆきの かさ（0〜255。白い 紙ふぶき）。ゆきだまは ふれた マスの ゆきを もらって 大きくなる（かさ → はんけい）。
 *   もらった あとは 地面の 色＝ころがった あと。木・はし・ほかの たまに ぶつかると とまる（すべる）。ころがす あいだ、ゆきが すこしずつ ふって あとが うまる
 * - ゆきだるま（前から 見た 絵）：つんだ たま・かざり 12 しゅ・しろ。保存する しゃしん（1080 × 1350）は 同じ 絵を 6 ばいに
 */

export const V = 160;
/** しろの せ（マス） */
export const H = 18;
export const R0 = 3.5;
export const RMAX = 1.3 * H;
/** ゆき 1 マスの かさ（マス³）・ころがす あいだ 1 びょうに ふる マスの 数 */
const [DEPTH, FALL] = [2, 450];
export const NAVY = "#1f2547";
const INK = 0x1f2547;
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
const SHADES = ["#a82a24", "#c76a12", "#c99b14", "#2f8f57", "#45a5d6", "#25398a", "#5f4ed0", "#c4568f"];
export const COLOR_NAMES = ["赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク", "白"];
export const colorOf = (c: number) => DYES[c] ?? "#ffffff";
const shadeOf = (c: number) => SHADES[c] ?? "#c9d3e6";
const [CHAR, BARK, ORANGE] = ["#3b3f4f", "#8a5a22", "#f39a2b"];
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const hash = (x: number, y: number) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** しろの 何ばい（直径 → 「しろの 1.8 ばい」の 数） */
export const times = (d: number) => (Math.round((d / H) * 10) / 10).toFixed(1);
/** つんだ ときの 高さ（下から。上の たまは すこし しずむ） */
export const heightOf = (r: readonly number[]) => r.reduce((h, x, i) => h + (i ? 0.92 * (r[i - 1] + x) : x), 0) + (r.at(-1) ?? 0);

/* ───── のはら ───── */

export type Tree = { x: number; y: number; s: number };
/** dots：ゆきだまの 小さな もよう（たまの 上の 点。ころがると まわる） */
export type Ball = { x: number; y: number; r: number; vol: number; vx: number; vy: number; dots: number[] };
export type Field = { snow: Uint8Array; trees: Tree[]; balls: Ball[]; cur: number; img: ImageData | null; dark: boolean; rnd: () => number; fall: number };
const TREE_R = 3.4;

export function newBall(x: number, y: number, r = R0): Ball {
  const dots: number[] = [];
  for (let i = 0; i < 9; i++) {
    const z = 1 - (2 * (i + 0.5)) / 9;
    const a = i * 2.4;
    dots.push(Math.cos(a) * Math.sqrt(1 - z * z), Math.sin(a) * Math.sqrt(1 - z * z), z);
  }
  return { x, y, r, vol: (4 / 3) * Math.PI * r ** 3, vx: 0, vy: 0, dots };
}
export function newField(seed: number): Field {
  const r = rng(seed);
  const trees: Tree[] = [];
  for (let n = 0; trees.length < 6 && n < 400; n++) {
    const [x, y, s] = [10 + r() * (V - 20), 18 + r() * (V - 26), 0.8 + r() * 0.45];
    if (Math.hypot(x - V / 2, y - V * 0.62) < 42 || trees.some((t) => Math.hypot(t.x - x, t.y - y) < 36)) continue;
    trees.push({ x, y, s });
  }
  return { snow: new Uint8Array(V * V).fill(255), trees, balls: [newBall(V / 2, V * 0.62)], cur: 0, img: null, dark: false, rnd: rng(seed ^ 0x5bd1e995), fall: 0 };
}
/** そこに たまが おけるか（はし・木・ほかの たま） */
function free(f: Field, b: Ball, x: number, y: number) {
  if (x < b.r || y < b.r || x > V - b.r || y > V - b.r) return false;
  if (f.trees.some((t) => (x - t.x) ** 2 + (y - t.y) ** 2 < (b.r + TREE_R * t.s) ** 2)) return false;
  return f.balls.every((o) => o === b || (x - o.x) ** 2 + (y - o.y) ** 2 >= (b.r + o.r) ** 2);
}
/** 大きく なって かさなったら、おしだす */
function settle(f: Field, b: Ball) {
  for (let k = 0; k < 4; k++) {
    for (const o of [...f.trees.map((t) => ({ x: t.x, y: t.y, r: TREE_R * t.s })), ...f.balls.filter((o) => o !== b)]) {
      const d = Math.hypot(b.x - o.x, b.y - o.y) || 0.01;
      if (d < b.r + o.r) [b.x, b.y] = [o.x + ((b.x - o.x) / d) * (b.r + o.r + 0.01), o.y + ((b.y - o.y) / d) * (b.r + o.r + 0.01)];
    }
    [b.x, b.y] = [clamp(b.x, b.r, V - b.r), clamp(b.y, b.r, V - b.r)];
  }
}
/** マスの 色（白い 紙ふぶきの ゆき＝くらい 画面では すこし おさえる・地面の くさ。かさが へると まだらに） */
const CELL = { snow: [255, 255, 255, 255], bit: [232, 238, 247, 255], snowD: [233, 237, 245, 255], bitD: [214, 222, 236, 255], grass: [143, 172, 126, 255], dirt: [118, 146, 108, 255] };
function paintCell(f: Field, i: number) {
  if (!f.img) return;
  const h = hash(i % V, (i / V) | 0);
  const c = f.snow[i] > h * 254 ? (h < 0.09 ? (f.dark ? CELL.bitD : CELL.bit) : f.dark ? CELL.snowD : CELL.snow) : hash((i / V) | 0, i % V) < 0.28 ? CELL.dirt : CELL.grass;
  f.img.data.set(c, i * 4);
}
/** ころがす（1 こま。ux, uy：行きたい むき 0〜1）。got：もらった ゆき・bump：ぶつかって とまった */
export function rollStep(f: Field, ux: number, uy: number, dt: number) {
  const b = f.balls[f.cur];
  const vmax = 64 / (1 + b.r / 13);
  const k = 1 - Math.exp(-dt * 9);
  b.vx += (ux * vmax - b.vx) * k;
  b.vy += (uy * vmax - b.vy) * k;
  let [dx, dy, bump] = [b.vx * dt, b.vy * dt, false];
  if (Math.abs(dx) + Math.abs(dy) > 1e-4) {
    if (!free(f, b, b.x + dx, b.y + dy)) {
      if (free(f, b, b.x + dx, b.y)) [dy, b.vy] = [0, b.vy * 0.4];
      else if (free(f, b, b.x, b.y + dy)) [dx, b.vx] = [0, b.vx * 0.4];
      else [dx, dy, b.vx, b.vy, bump] = [0, 0, 0, 0, Math.hypot(ux, uy) > 0.3];
    }
    b.x += dx;
    b.y += dy;
    spin(b, dx, dy);
  }
  let got = 0;
  if (b.r < RMAX) {
    const rc = Math.max(1.6, b.r * 0.62);
    for (let y = Math.max(0, Math.floor(b.y - rc)); y <= Math.min(V - 1, Math.floor(b.y + rc)); y++)
      for (let x = Math.max(0, Math.floor(b.x - rc)); x <= Math.min(V - 1, Math.floor(b.x + rc)); x++) {
        const i = y * V + x;
        if (!f.snow[i] || (x + 0.5 - b.x) ** 2 + (y + 0.5 - b.y) ** 2 > rc * rc) continue;
        got += f.snow[i];
        f.snow[i] = 0;
        paintCell(f, i);
      }
    if (got) {
      b.vol += (got / 255) * DEPTH;
      b.r = Math.min(RMAX, Math.cbrt((3 * b.vol) / (4 * Math.PI)));
      settle(f, b);
    }
  }
  // ふる ゆき（あとが すこしずつ うまる）
  for (f.fall += FALL * dt; f.fall >= 1; f.fall--) {
    const i = Math.floor(f.rnd() * V * V);
    if (f.snow[i] === 255) continue;
    f.snow[i] = Math.min(255, f.snow[i] + 60);
    paintCell(f, i);
  }
  return { got, bump };
}
/** ころがった ぶん、もようを まわす */
function spin(b: Ball, dx: number, dy: number) {
  const d = Math.hypot(dx, dy);
  if (!d) return;
  const [kx, ky, c, s] = [-dy / d, dx / d, Math.cos(d / b.r), Math.sin(d / b.r)];
  for (let i = 0; i < b.dots.length; i += 3) {
    const [x, y, z] = [b.dots[i], b.dots[i + 1], b.dots[i + 2]];
    const kv = (kx * x + ky * y) * (1 - c);
    b.dots[i] = x * c + ky * z * s + kx * kv;
    b.dots[i + 1] = y * c - kx * z * s + ky * kv;
    b.dots[i + 2] = z * c + (kx * y - ky * x) * s;
  }
}
/** つぎの たま（ゆきが いちばん 多くて、あいている 所） */
export function spawn(f: Field) {
  let best: [number, number, number] = [V / 2, V / 2, -1];
  const probe = newBall(0, 0, 11);
  for (let y = 14; y < V - 10; y += 6)
    for (let x = 10; x < V - 10; x += 6) {
      if (!free(f, probe, x, y)) continue;
      let s = 0;
      for (let q = -14; q <= 14; q += 2) for (let p = -14; p <= 14; p += 2) s += f.snow[clamp(y + q, 0, V - 1) * V + clamp(x + p, 0, V - 1)];
      if (s > best[2]) best = [x, y, s];
    }
  f.balls.push(newBall(best[0], best[1]));
  f.cur = f.balls.length - 1;
}
/** のこりの ゆき（0〜1） */
export const snowLeft = (f: Field) => f.snow.reduce((a, s) => a + s, 0) / (255 * V * V);

/* ───── 小さな 絵（キャッシュ） ───── */

export type Kit = { shiro: HTMLCanvasElement[]; cache: Map<string, HTMLCanvasElement> };
const canvasOf = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
/** 1 マス 1 ピクセルの 絵（at：色。edge：まわりに 1 マスの ふち） */
function bake(w: number, h: number, at: (x: number, y: number) => number | undefined, edge?: number) {
  const a = Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w)));
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && a[y * w + x] !== undefined;
  const el = canvasOf(w, h);
  const g = el.getContext("2d");
  const img = g?.createImageData(w, h);
  if (!g || !img) return el;
  for (let i = 0; i < w * h; i++) {
    const [x, y] = [i % w, Math.floor(i / w)];
    const c = a[i] ?? (edge !== undefined && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1)) ? edge : undefined);
    if (c !== undefined) img.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return el;
}
export function makeKit(shiroRows: readonly string[]): Kit {
  const pal: Record<string, number> = { k: INK, w: 0xffffff, l: 0xc9d3e6 };
  return { shiro: [0, 1].map((m) => bake(18, 18, (x, y) => pal[shiroRows[y]?.[m ? 17 - x : x] ?? "."])), cache: new Map() };
}
const keep = (kit: Kit, key: string, make: () => HTMLCanvasElement) => kit.cache.get(key) ?? (kit.cache.set(key, make()).get(key) as HTMLCanvasElement);
/** ゆきだま（R：はんけい。左上から 光。右下は 水色の かげ） */
function ballImg(kit: Kit, R: number) {
  const q = Math.max(1, Math.round(R * 2) / 2);
  return keep(kit, `b${q}`, () => {
    const n = Math.ceil(q) * 2 + 2;
    return bake(n, n, (x, y) => {
      const [dx, dy] = [(x + 0.5 - n / 2) / q, (y + 0.5 - n / 2) / q];
      const d = dx * dx + dy * dy;
      if (d > 1) return undefined;
      const l = -0.5 * dx - 0.62 * dy + 0.6 * Math.sqrt(1 - d);
      return l < -0.2 ? 0xbccce4 : l < 0.16 ? 0xd7e3f3 : hash(x * 3, y) < 0.05 ? 0xe9eef6 : 0xffffff;
    }, INK);
  });
}
/** もみの 木（3 だん・上に ゆき） */
function treeImg(kit: Kit, s: number) {
  const q = Math.round(s * 10) / 10;
  return keep(kit, `t${q}`, () => {
    const [hw, h] = [Math.round(7 * q), Math.round(22 * q)];
    return bake(2 * hw + 1, h, (x, y) => {
      const dx = x - hw;
      if (y >= h - 3) return Math.abs(dx) <= Math.max(1, Math.round(q)) ? 0x8a5a22 : undefined;
      for (const [t0, t1, w] of [[0, 0.42, 0.55], [0.24, 0.72, 0.8], [0.5, 1, 1]]) {
        const [top, bot] = [t0 * (h - 3), t1 * (h - 3)];
        const rel = (y + 0.5 - top) / (bot - top);
        if (rel < 0 || rel > 1 || Math.abs(dx) > rel * w * hw + 0.5) continue;
        return rel < 0.36 ? (dx > 0 ? 0xd7e3f3 : 0xffffff) : dx > 0 ? 0x2f8f57 : hash(x, y) < 0.15 ? 0x2f8f57 : 0x5fbe85;
      }
      return undefined;
    }, INK);
  });
}
const px = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
};
/** まる（よこの 線で 描く） */
function disc(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, c: string, ry = r, top = false) {
  g.fillStyle = c;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const t = (y + 0.5 - cy) / Math.max(0.5, ry);
    if (t * t > 1 || (top && t > 0)) continue;
    const w = Math.max(0.5, r) * Math.sqrt(1 - t * t);
    const [a, b] = [Math.round(cx - w), Math.round(cx + w)];
    if (b > a) g.fillRect(a, y, b - a, 1);
  }
}
const ring = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) => (disc(g, x, y, r + 1, NAVY), disc(g, x, y, r, c));
/** 1 マスずつ たどる 線 */
function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, c: string) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++) px(g, x0 + ((x1 - x0) * i) / n - w / 2, y0 + ((y1 - y0) * i) / n - w / 2, w, w, c);
}

/* ───── のはらの 絵 ───── */

export type Walker = { x: number; y: number; flip: boolean; bob: number };
export function drawField(g: CanvasRenderingContext2D, f: Field, kit: Kit, sh: Walker, dark: boolean) {
  if (!f.img || f.dark !== dark) {
    f.img ??= g.createImageData(V, V);
    f.dark = dark;
    for (let i = 0; i < V * V; i++) paintCell(f, i);
  }
  g.putImageData(f.img, 0, 0);
  g.globalAlpha = 0.18;
  for (const t of f.trees) disc(g, t.x + 1, t.y, 6 * t.s, NAVY, 2.2 * t.s);
  for (const b of f.balls) disc(g, b.x + b.r * 0.3, b.y + b.r * 0.32, b.r, NAVY, b.r * 0.85);
  g.globalAlpha = 1;
  const all: [number, () => void][] = [
    ...f.trees.map((t): [number, () => void] => [t.y, () => g.drawImage(treeImg(kit, t.s), Math.round(t.x - 7 * t.s), Math.round(t.y - 22 * t.s + 2))]),
    ...f.balls.map((b): [number, () => void] => [b.y + b.r * 0.4, () => drawRoller(g, kit, b, b === f.balls[f.cur])]),
    [sh.y, () => g.drawImage(kit.shiro[sh.flip ? 1 : 0], Math.round(sh.x - 9), Math.round(sh.y - 18 - sh.bob))],
  ];
  for (const [, draw] of all.sort((a, b) => a[0] - b[0])) draw();
}
function drawRoller(g: CanvasRenderingContext2D, kit: Kit, b: Ball, cur: boolean) {
  const img = ballImg(kit, b.r);
  g.drawImage(img, Math.round(b.x - img.width / 2), Math.round(b.y - img.height / 2));
  for (let i = 0; i < b.dots.length; i += 3) if (b.dots[i + 2] > 0.2) px(g, b.x + b.dots[i] * b.r * 0.92 - 0.5, b.y + b.dots[i + 1] * b.r * 0.92 - 0.5, 1, 1, "#b5c4dc");
  if (cur && b.r < 7) px(g, b.x - 1, b.y - b.r - 4, 2, 2, DYES[1]);
}

/* ───── かざり ───── */

export type ItemId = "sumi" | "botan" | "ninjin" | "mikan" | "kuchi" | "baketsu" | "nitto" | "bandana" | "mafura" | "eda" | "tebukuro" | "ishi";
/** c：はじめの 色（0〜7 は バンダナの 8 色・8 は 白。無い ものは 色が かわらない）。on：つける たま。at：つく 場所（たまの はんけい 1） */
export const ITEMS: readonly { k: ItemId; slot: string; name: string; on: "head" | "torso"; c?: number; at: readonly [number, number]; box: readonly [number, number, number, number] }[] = [
  { k: "sumi", slot: "me", name: "すみの め", on: "head", at: [0, -0.18], box: [-0.52, -0.2, 0.52, 0.2] },
  { k: "botan", slot: "me", name: "ボタンの め", on: "head", c: 5, at: [0, -0.18], box: [-0.56, -0.24, 0.56, 0.24] },
  { k: "ninjin", slot: "hana", name: "にんじんの はな", on: "head", at: [0, 0.08], box: [-0.12, -0.18, 0.7, 0.18] },
  { k: "mikan", slot: "hana", name: "みかんの はな", on: "head", at: [0, 0.1], box: [-0.25, -0.3, 0.25, 0.22] },
  { k: "kuchi", slot: "kuchi", name: "にっこり くち", on: "head", at: [0, 0.38], box: [-0.42, -0.1, 0.42, 0.26] },
  { k: "baketsu", slot: "boushi", name: "バケツの ぼうし", on: "head", c: 0, at: [0, -0.78], box: [-0.62, -0.9, 0.7, 0.08] },
  { k: "nitto", slot: "boushi", name: "ニットぼう", on: "head", c: 5, at: [0, -0.66], box: [-0.92, -0.72, 0.92, 0.24] },
  { k: "bandana", slot: "boushi", name: "しろと おなじ バンダナ", on: "head", c: 8, at: [0, -0.56], box: [-1.3, -0.16, 0.95, 0.24] },
  { k: "mafura", slot: "kubi", name: "マフラー", on: "head", c: 0, at: [0, 0.96], box: [-0.85, -0.18, 0.85, 0.92] },
  { k: "eda", slot: "ude", name: "えだの うで", on: "torso", at: [0, -0.28], box: [-1.8, -0.78, 1.8, 0.08] },
  { k: "tebukuro", slot: "te", name: "てぶくろ", on: "torso", c: 3, at: [0, 0], box: [-0.24, -0.24, 0.24, 0.24] },
  { k: "ishi", slot: "mune", name: "むねの ボタン", on: "torso", at: [0, -0.1], box: [-0.16, -0.5, 0.16, 0.42] },
];
export const itemOf = (k: string) => ITEMS.find((x) => x.k === k);
/** つけた かざり（x, y：ずらし。たまの はんけい 1） */
export type Placed = { k: ItemId; c: number; x: number; y: number };
/** てぶくろの 場所（うでが あれば その さき、なければ からだの よこ）：[まん中, 左右の はなれ, 上下] */
const handAt = (items: readonly Placed[]): [number, number, number] => {
  const e = items.find((p) => p.k === "eda");
  return e ? [e.x, 1.72, e.y - 1] : [0, 1.04, 0.08];
};

function drawItem(g: CanvasRenderingContext2D, p: Placed, x: number, y: number, R: number, items: readonly Placed[]) {
  const [c, C] = [colorOf(p.c), shadeOf(p.c)];
  const s = (v: number) => v * R;
  switch (p.k) {
    case "sumi":
      for (const d of [-1, 1]) {
        disc(g, x + d * s(0.34), y, Math.max(0.8, s(0.12)), CHAR);
        if (R > 12) px(g, x + d * s(0.34) - s(0.06), y - s(0.07), 1, 1, "#8a93ab");
      }
      break;
    case "botan":
      for (const d of [-1, 1]) {
        ring(g, x + d * s(0.34), y, Math.max(1, s(0.14)), c);
        if (R > 10) [-1, 1].forEach((e) => px(g, x + d * s(0.34) + e * s(0.05) - 0.5, y - 0.5, 1, 1, NAVY));
      }
      break;
    case "ninjin":
      for (const [o, col] of [[1, NAVY], [0, ORANGE]] as const)
        for (let i = -o; i <= s(0.64) + o; i++) {
          const h = Math.max(0.5, s(0.13) * (1 - i / s(0.66))) + o;
          px(g, x + i, y - h, 1, 2 * h, col === ORANGE && i > 1 && i % 3 === 0 ? "#c76a12" : col);
        }
      px(g, x - 1, y - s(0.15) - 1, 2, 2, "#5fbe85");
      break;
    case "mikan":
      ring(g, x, y, Math.max(1.2, s(0.17)), ORANGE);
      px(g, x - s(0.08), y - s(0.08), 1, 1, "#fbd38a");
      px(g, x, y - s(0.17) - 2, 2, 1, "#2f8f57");
      break;
    case "kuchi":
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.18 + i * 0.16);
        disc(g, x + Math.cos(a) * s(0.34), y + Math.sin(a) * s(0.14) - s(0.04), Math.max(0.6, s(0.055)), CHAR);
      }
      break;
    case "baketsu": {
      const rows = Math.max(3, Math.round(s(0.82)));
      for (const o of [1, 0])
        for (let i = -o; i < rows + o; i++) {
          const t = i / rows;
          const hw = s(0.56 - 0.18 * t) + o;
          px(g, x + s(0.1) * t - hw, y - i - 1, 2 * hw, 1, o ? NAVY : i < 2 ? C : t > 0.25 && t < 0.42 ? "#ffffff" : c);
        }
      break;
    }
    case "nitto": {
      const [rx, ry, band] = [s(0.86), s(0.62), Math.max(2, s(0.24))];
      disc(g, x, y, rx + 1, NAVY, ry + 1, true);
      for (let yy = Math.floor(y - ry); yy < y; yy++) {
        const t = (yy + 0.5 - y) / ry;
        const w = rx * Math.sqrt(Math.max(0, 1 - t * t));
        px(g, x - w, yy, 2 * w, 1, t > -0.6 && t < -0.4 ? "#ffffff" : c);
      }
      px(g, x - s(0.92) - 1, y - 1, s(1.84) + 2, band + 2, NAVY);
      for (let i = 0; i < s(1.84); i++) px(g, x - s(0.92) + i, y, 1, band, i % 2 ? C : c);
      ring(g, x, y - ry - s(0.06), Math.max(1.2, s(0.2)), "#ffffff");
      break;
    }
    case "bandana": {
      const half = Math.sqrt(Math.max(0, R * R - s(p.y - 0.56) ** 2)) - 0.5;
      const [l, r] = [x - half, x + half];
      px(g, l, y - s(0.11) - 1, r - l, s(0.22) + 2, NAVY);
      px(g, l + 1, y - s(0.11), r - l - 2, s(0.22), c);
      px(g, l + 1, y + s(0.11) + 1, r - l - 2, 1, p.c === 8 ? "#c9d3e6" : C);
      for (let i = 0; i < s(0.36); i++) {
        const h = Math.max(1, s(0.12) * (1 - i / s(0.4)));
        px(g, l - i - 1, y - h + i * 0.45, 1, h * 2 + 1, NAVY);
        if (h > 1) px(g, l - i - 1, y - h + i * 0.45 + 1, 1, h * 2 - 1, c);
      }
      break;
    }
    case "mafura": {
      const w = Math.max(2, s(0.24));
      px(g, x - s(0.8) - 1, y - w / 2 - 1, s(1.6) + 2, w + 2, NAVY);
      for (let i = 0; i < s(1.6); i++) px(g, x - s(0.8) + i, y - w / 2, 1, w, Math.floor(i / 3) % 3 === 2 ? "#ffffff" : c);
      const [tx, tl] = [x + s(0.28), Math.max(3, s(0.78))];
      px(g, tx - 1, y, s(0.26) + 2, tl + 1, NAVY);
      for (let i = 0; i < tl; i++) px(g, tx, y + i, s(0.26), 1, i % 4 === 3 ? "#ffffff" : i % 2 ? C : c);
      for (let i = 0; i < s(0.26); i += 2) px(g, tx + i, y + tl + 1, 1, 2, c);
      break;
    }
    case "eda":
      for (const d of [-1, 1]) {
        const w = R > 26 ? 2 : 1;
        line(g, x + d * s(0.86), y, x + d * s(1.72), y - s(0.72), w, BARK);
        line(g, x + d * s(1.38), y - s(0.43), x + d * s(1.52), y - s(0.78), 1, BARK);
        line(g, x + d * s(1.6), y - s(0.62), x + d * s(1.9), y - s(0.62), 1, BARK);
      }
      break;
    case "tebukuro": {
      const [hc, hx, hy] = handAt(items);
      for (const d of [-1, 1]) {
        const [cx, cy] = [x + s(hc + d * hx), y + s(hy)];
        ring(g, cx, cy, Math.max(1.5, s(0.17)), c);
        ring(g, cx - d * s(0.15), cy - s(0.12), Math.max(0.8, s(0.08)), c);
        px(g, cx - s(0.15), cy + s(0.1), s(0.3), Math.max(1, s(0.08)), "#ffffff");
      }
      break;
    }
    case "ishi":
      for (const dy of [-0.4, -0.06, 0.28]) disc(g, x, y + s(dy), Math.max(0.8, s(0.075)), CHAR);
  }
}

/* ───── ゆきだるまの 絵（前から） ───── */

/** r：たまの はんけい（のはらの マス）・stack：つんだ たま（下から）・wait：地面で まつ たま・fly：うごいている たま（絵の マス）・shiro：しろの ずらし・はね */
export type Scene = {
  r: number[]; stack: number[]; wait: number[]; items: Placed[]; melt: number;
  fly: { i: number; x: number; y: number; a: number } | null; shiro: { dx: number; hop: number; show: boolean }; drag?: { i: number; x: number; y: number; off: boolean };
};
/** 絵の 中の 場所（u：1 マスの 大きさ・ox：たまの まん中・gy：地面・slot：まつ たまの x・sx：しろの x） */
export type Lay = { u: number; ox: number; gy: number; slot: number[]; sx: number };
export function layout(r: readonly number[], stack: readonly number[], wait: readonly number[], dress: boolean, arms = dress): Lay {
  const all = [...stack, ...wait].sort((a, b) => r[b] - r[a]);
  const big = Math.max(...r);
  const torso = all.length > 1 ? r[all[all.length - 2]] : big;
  const head = r[all[all.length - 1]];
  const side = Math.max(big, arms ? torso * 1.95 : 0);
  let left = -Math.max(side, head * 1.32);
  const slot: number[] = [];
  for (const i of wait) [slot[i], left] = [left - 5 - r[i], left - 5 - 2 * r[i]];
  const right = side + 26;
  const tall = heightOf(all.map((i) => r[i])) + head * (dress ? 1.1 : 0.2) + 6;
  const u = Math.min(2, (V - 10) / (right - left), (V - 30) / tall);
  return { u, ox: (V - (right - left) * u) / 2 - left * u, gy: V - 24, slot, sx: side + 13 };
}
/** つんだ たまの まん中（絵の マス）と はんけい */
export function centers(sc: Scene, lay: Lay) {
  const out: { i: number; x: number; y: number; R: number }[] = [];
  let y = lay.gy;
  sc.stack.forEach((i, k) => {
    const R = sc.r[i] * sc.melt * lay.u;
    y -= k ? 0.92 * (out[k - 1].R + R) : R;
    out.push({ i, x: lay.ox, y, R });
  });
  return out;
}
/** かざりの 場所と さわれる 所（絵の マス） */
export function itemSpots(sc: Scene, lay: Lay) {
  const cs = centers(sc, lay);
  const head = cs.at(-1);
  const torso = cs.length > 1 ? cs[cs.length - 2] : head;
  return sc.items.map((p, n) => {
    const def = itemOf(p.k);
    const a = def?.on === "torso" ? torso : head;
    if (!def || !a) return null;
    const [x, y] = [a.x + (def.at[0] + p.x) * a.R, a.y + (def.at[1] + p.y) * a.R];
    const [x0, y0, x1, y1] = def.box;
    const [hc, hx, hy] = p.k === "tebukuro" ? handAt(sc.items) : [0, 0, 0];
    const rects = (hx ? [-1, 1] : [0]).map((d) => [x + (hc + d * hx + x0) * a.R, y + (hy + y0) * a.R, x + (hc + d * hx + x1) * a.R, y + (hy + y1) * a.R]);
    return { n, p, x, y, R: a.R, rects };
  });
}
const ORDER: ItemId[] = ["ishi", "mafura", "kuchi", "sumi", "botan", "mikan", "ninjin", "bandana", "nitto", "baketsu", "tebukuro"];
/** ゆきだるまの 絵。photo：しゃしん（ふる ゆきも 描く） */
export function drawScene(g: CanvasRenderingContext2D, kit: Kit, sc: Scene, lay: Lay, dark: boolean, photo = false) {
  const [paper, rule] = dark && !photo ? ["#e9edf5", "#cfdaee"] : ["#ffffff", "#dcebf8"];
  px(g, 0, 0, V, V, paper);
  for (let y = 9; y < lay.gy - 4; y += 10) px(g, 0, y, V, 1, rule);
  if (photo) {
    const r = rng(7);
    for (let i = 0; i < 34; i++) {
      const [x, y] = [r() * V, r() * (lay.gy - 8)];
      px(g, x, y, 3, 3, i % 3 ? "#c3d1e6" : "#b5c4dc");
      px(g, x + 1, y + 1, 1, 1, "#ffffff");
    }
  }
  // 地面（ゆき）
  for (let x = 0; x < V; x++) {
    const top = lay.gy + Math.round(1.4 * Math.sin(x * 0.11) + Math.sin(x * 0.29 + 1));
    px(g, x, top, 1, V - top, paper);
    px(g, x, top, 1, 1, NAVY);
    if (hash(x, 7) < 0.3) px(g, x, top + 4 + hash(x, 3) * 14, 1, 1, "#c9d6ea");
  }
  const cs = centers(sc, lay);
  const spots = itemSpots(sc, lay);
  const draw = (k: ItemId) => spots.forEach((s) => s && s.p.k === k && s !== spots[sc.drag?.i ?? -1] && drawItem(g, s.p, s.x, s.y, s.R, sc.items));
  if (cs[0]) disc(g, lay.ox + 2, lay.gy + 1, cs[0].R * 1.05, "#d7e3f3", Math.max(1.5, cs[0].R * 0.18));
  for (const i of sc.wait) if (sc.fly?.i !== i) blitBall(g, kit, lay.ox + lay.slot[i] * lay.u, lay.gy - sc.r[i] * lay.u, sc.r[i] * lay.u, 0, true);
  draw("eda");
  for (const c of cs) blitBall(g, kit, c.x, c.y, c.R, 0);
  ORDER.forEach(draw);
  // うごかしている かざり（はなすと とれる ときは うすく）
  const dr = sc.drag && spots[sc.drag.i];
  if (dr && sc.drag) {
    g.globalAlpha = sc.drag.off ? 0.45 : 1;
    drawItem(g, dr.p, sc.drag.x, sc.drag.y, dr.R, sc.items);
    g.globalAlpha = 1;
  }
  if (sc.fly) blitBall(g, kit, sc.fly.x, sc.fly.y, sc.r[sc.fly.i] * lay.u, sc.fly.a, true);
  if (sc.shiro.show) {
    const [w, x] = [Math.round(18 * lay.u), lay.ox + (lay.sx + sc.shiro.dx) * lay.u];
    g.drawImage(kit.shiro[1], Math.round(x - w / 2), Math.round(lay.gy - w - sc.shiro.hop + 1), w, w);
  }
}
/** たま（a：まわった 角度。spot：もようを 見せる） */
function blitBall(g: CanvasRenderingContext2D, kit: Kit, x: number, y: number, R: number, a: number, spot = false) {
  const img = ballImg(kit, R);
  g.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2));
  if (spot) for (let k = 0; k < 3; k++) px(g, x + Math.cos(a + k * 2.1) * R * 0.55, y + Math.sin(a + k * 2.1) * R * 0.55, 1, 1, "#b5c4dc");
}

/** トレーの 小さな 絵（22 × 22。かざりが まん中に 大きく 見える ように、たまの 一部と） */
export function itemIcon(kit: Kit, k: ItemId, c: number) {
  const el = canvasOf(22, 22);
  const g = el.getContext("2d");
  const def = itemOf(k);
  if (!g || !def) return "";
  const p: Placed = { k, c, x: 0, y: 0 };
  const [x0, y0, x1, y1] = k === "tebukuro" ? [0.8, -0.2, 1.3, 0.3] : def.box;
  const R = Math.min(17 / (x1 - x0), 17 / (y1 - y0), k === "tebukuro" ? 34 : 20);
  const [ix, iy] = [11 - ((x0 + x1) / 2) * R, 11 - ((y0 + y1) / 2) * R];
  const [cx, cy] = [ix - def.at[0] * R, iy - def.at[1] * R];
  const put = () => drawItem(g, p, ix, iy, R, [p]);
  if (k === "eda") put();
  if (k === "mafura") blitBall(g, kit, cx, cy + 0.92 * 2.3 * R, 1.3 * R, 0);
  blitBall(g, kit, cx, cy, R, 0);
  if (k !== "eda") put();
  return el.toDataURL();
}

/* ───── しゃしん（1080 × 1350。どこにも 送らない） ───── */

export type Fonts = { dot: string; maru: string };
export const PHOTO_TEXT = "しろのゆきだるま0123456789.ば い年月日";
export function photoBlob(kit: Kit, sc: Scene, lay: Lay, fonts: Fonts, size: string, date: string): Promise<Blob | null> {
  const buf = canvasOf(V, V);
  const out = canvasOf(1080, 1350);
  const [b, g] = [buf.getContext("2d"), out.getContext("2d")];
  if (!b || !g) return Promise.resolve(null);
  drawScene(b, kit, sc, lay, false, true);
  g.fillStyle = "#fbf8f1";
  g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = NAVY;
  g.fillRect(52, 52, 976, 976);
  g.imageSmoothingEnabled = false;
  g.drawImage(buf, 60, 60, 960, 960);
  Object.assign(g, { fillStyle: NAVY, textBaseline: "alphabetic", textAlign: "left", font: `400 78px ${fonts.dot}` });
  g.fillText("しろの ゆきだるま", 60, 1146);
  g.font = `700 46px ${fonts.maru}`;
  g.fillText(size, 62, 1222);
  g.textAlign = "right";
  g.fillText(date, 1018, 1222);
  DYES.forEach((c, i) => ((g.fillStyle = c), g.fillRect(60 + i * 122, 1262, 106, 24)));
  return new Promise((ok) => out.toBlob((x) => ok(x), "image/png"));
}
