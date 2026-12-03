/*
 * 紙だまゴルフ（secret-golf.tsx）の 9 ホールと、その絵（180 × 240 マス。1 マスずつ色を決める）。
 * 数はぜんぶマス（y は下向き）。手元の node の道具（.work/agent-golf/ の search.mjs・human.mjs）で、1 打で入る はば・打数・はまらないことを調べて決めた。
 * 1 打で入れる ねらい：1 まっすぐ／2 えんぴつに当てる／3 よこの壁／4 まっすぐ上へ（水色ですべって、えんぴつ 2 本で曲がる）／5 少し左へ／
 * 6 はしをわたる／7 じょうぎが ひらいたとき まっすぐ（紫からも）／8 左の壁／9 はしの 上のほうをとおって紫へ（まっすぐなら えんぴつ 4 本のピンボール）
 */
import { edgeDist, H, inPath, local, W, type Block, type Hole, type Paint } from "./secret-golf-engine.ts";

/** 45 度 */
const Q = Math.PI / 4;

export const HOLES: readonly Hole[] = [
  {
    name: "まっすぐ", par: 2, flag: 0, tip: "ひっぱって はなすと、ころがるよ",
    tee: [90, 202], cup: [90, 72],
    path: [60, 226, 60, 112, 80, 74, 80, 46, 100, 46, 100, 74, 120, 112, 120, 226],
    paints: [{ c: 7, x: 90, y: 150, rx: 14, ry: 11 }],
    art: [["cloud", 124, 34], ["smile", 30, 46], ["flower", 26, 178], ["star", 136, 150]],
  },
  {
    name: "えんぴつ カーン", par: 2, flag: 1, tip: "えんぴつに あてて、カーン！",
    tee: [134, 192], cup: [50, 62],
    path: [106, 226, 106, 94, 36, 94, 20, 78, 20, 46, 36, 30, 108, 30, 164, 86, 164, 226],
    blocks: [{ k: "pencil", x: 133.5, y: 60.5, w: 78, h: 9, a: Q, c: 2 }],
    paints: [{ c: 1, x: 92, y: 63, rx: 13, ry: 11 }],
    art: [["note", 30, 118], ["note", 66, 138], ["heart", 36, 178]],
  },
  {
    name: "けしゴムの まち", par: 3, flag: 2, tip: "赤を とおると、よく はねるよ",
    tee: [90, 206], cup: [90, 46],
    path: [24, 228, 24, 26, 156, 26, 156, 228],
    blocks: [
      { k: "eraser", x: 90, y: 142, w: 54, h: 22, c: 5 },
      { k: "eraser", x: 90, y: 84, w: 40, h: 18, c: 3 },
      { k: "eraser", x: 38, y: 62, w: 14, h: 30, c: 1 },
      { k: "eraser", x: 142, y: 62, w: 14, h: 30, c: 6 },
    ],
    paints: [{ c: 0, x: 56, y: 172, rx: 14, ry: 11 }, { c: 0, x: 124, y: 172, rx: 14, ry: 11 }],
  },
  {
    name: "つるつる ターン", par: 3, flag: 3, tip: "水色は つるつる、緑は しばふだよ",
    tee: [48, 204], cup: [132, 196],
    path: [20, 226, 20, 76, 66, 30, 114, 30, 160, 76, 160, 150, 146, 184, 146, 226, 118, 226, 118, 184, 104, 150, 104, 96, 76, 96, 76, 226],
    blocks: [{ k: "pencil", x: 45.5, y: 55.5, w: 62, h: 9, a: -Q, c: 7 }, { k: "pencil", x: 134.5, y: 55.5, w: 62, h: 9, a: Q, c: 5 }],
    paints: [{ c: 4, x: 48, y: 142, rx: 17, ry: 22 }, { c: 3, x: 132, y: 206, rx: 22, ry: 28 }],
    art: [["star", 81, 130]],
  },
  {
    name: "ゆらゆら さかみち", par: 3, flag: 4, tip: "やじるしの ほうへ ながされるよ",
    tee: [90, 210], cup: [90, 50],
    path: [30, 228, 30, 160, 22, 150, 22, 70, 44, 26, 136, 26, 158, 70, 158, 150, 150, 160, 150, 228],
    slopes: [{ x: 22, y: 138, w: 136, h: 48, ax: 108, ay: 0 }, { x: 22, y: 76, w: 136, h: 48, ax: -108, ay: 0 }],
    paints: [{ c: 2, x: 90, y: 131, rx: 14, ry: 9 }],
  },
  {
    name: "テープの はし", par: 3, flag: 5, tip: "青い池に おちると、1\u00a0打 ふえるよ",
    tee: [66, 206], cup: [112, 56],
    path: [28, 228, 22, 206, 22, 50, 48, 26, 132, 26, 158, 50, 158, 206, 152, 228],
    paints: [{ c: 5, x: 90, y: 130, rx: 92, ry: 32 }, { c: 3, x: 112, y: 54, rx: 24, ry: 17 }, { c: 7, x: 72, y: 183, rx: 11, ry: 8 }],
    tapes: [{ x: 89, y: 131, w: 22, h: 84, a: 0.3 }],
  },
  {
    name: "うごく じょうぎ", par: 3, flag: 6, tip: "じょうぎが よけたら チャンス！ 紫は ワープ",
    tee: [90, 208], cup: [90, 50],
    path: [38, 228, 38, 60, 70, 28, 110, 28, 142, 60, 142, 228],
    blocks: [
      { k: "ruler", x: 36, y: 160, w: 108, h: 14, move: { dx: 34, dy: 0, T: 4 } },
      { k: "ruler", x: 144, y: 108, w: 108, h: 14, move: { dx: -34, dy: 0, T: 4, ph: -0.6 } },
    ],
    paints: [{ c: 6, x: 128, y: 190, rx: 9, ry: 9, to: [128, 77] }, { c: 6, x: 128, y: 77, rx: 9, ry: 9, to: [128, 190] }, { c: 1, x: 88, y: 184, rx: 12, ry: 8 }],
  },
  {
    name: "かざぐるま", par: 3, flag: 7, tip: "よこの かべに あてて、まわりこもう",
    tee: [90, 212], cup: [90, 42],
    path: [66, 230, 66, 196, 24, 160, 24, 84, 66, 50, 66, 24, 114, 24, 114, 50, 156, 84, 156, 160, 114, 196, 114, 230],
    mills: [{ x: 90, y: 120, r: 40, om: 1.2 }],
    paints: [{ c: 7, x: 64, y: 180, rx: 11, ry: 9 }, { c: 1, x: 116, y: 180, rx: 11, ry: 9 }, { c: 3, x: 146, y: 120, rx: 11, ry: 24 }],
    art: [["spiral", 34, 196], ["spiral", 132, 196]],
  },
  {
    name: "ぜんぶ いり", par: 4, flag: 8, tip: "さいごは ぜんぶ いり！",
    tee: [34, 198], cup: [146, 58],
    path: [16, 224, 16, 172, 116, 172, 116, 154, 16, 154, 16, 32, 136, 32, 164, 46, 164, 70, 136, 84, 64, 84, 64, 102, 164, 102, 164, 224],
    blocks: [
      { k: "pencil", x: 145, y: 205, w: 54, h: 8, a: -Q, c: 2 },
      { k: "pencil", x: 145, y: 121, w: 54, h: 8, a: Q, c: 0 },
      { k: "pencil", x: 35, y: 135, w: 54, h: 8, a: Q, c: 3 },
      { k: "pencil", x: 35, y: 51, w: 54, h: 8, a: -Q, c: 5 },
      { k: "ruler", x: 86, y: 163, w: 76, h: 12, move: { dx: 18, dy: 0, T: 3.6 } },
    ],
    paints: [
      { c: 5, x: 84, y: 198, rx: 26, ry: 32 },
      { c: 4, x: 108, y: 128, rx: 14, ry: 11 },
      { c: 6, x: 156, y: 180, rx: 7.5, ry: 7.5, to: [66, 68] },
      { c: 6, x: 66, y: 68, rx: 7.5, ry: 7.5, to: [156, 180] },
    ],
    tapes: [{ x: 84, y: 198, w: 62, h: 18 }],
  },
];

/* ───── コースの絵（かわらない所だけ。玉・旗・動く物は secret-golf.tsx） ───── */

/** バンダナの 8 色（赤・オレンジ・黄・緑・水色・青・紫・ピンク）と、紺のふち */
export const DYE = [0xe2453c, 0xf39a2b, 0xf7d03a, 0x5fbe85, 0x7fd0f5, 0x3b5cc4, 0x8e7cf0, 0xee82b4];
export const INK = 0x1f2547;
const ch = (a: number, b: number, t: number, s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
/** 2 色を混ぜる（t=0 で a、1 で b） */
export const mix = (a: number, b: number, t: number) => ch(a, b, t, 16) | ch(a, b, t, 8) | ch(a, b, t, 0);
/** 場所ごとの決まった値（0〜1） */
const rnd = (x: number, y: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mod = (a: number, n: number) => ((a % n) + n) % n;
const DIGITS = ["", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001010010010", "111101111101111", "111101111001111"];
/** らくがき（えんぴつの線。1 文字 2 マス） */
const ART: Record<string, readonly string[]> = {
  star: ["....#....", "....#....", "...#.#...", "####.####", ".#.....#.", "..#...#..", "..#.#.#..", ".#.#.#.#.", ".##...##."],
  flower: ["..##.##..", ".#..#..#.", ".#.....#.", "..#.#.#..", ".#..#..#.", ".#.....#.", "..##.##..", "....#....", "....#.##.", "....##...", "....#...."],
  cloud: [".....###.....", "...##...##...", "..#.......##.", ".#..........#", "#...........#", ".############"],
  note: ["....####", "....#..#", "....#..#", "....#..#", ".####.##", "#...##.#", "#..##..#", ".##..##."],
  heart: [".##...##.", "#..#.#..#", "#...#...#", "#.......#", ".#.....#.", "..#...#..", "...#.#...", "....#...."],
  smile: ["..#####..", ".#.....#.", "#.#...#.#", "#.......#", "#.#...#.#", "#..###..#", ".#.....#.", "..#####.."],
  spiral: ["..####..", ".#....#.", "#..##..#", "#.#..#.#", "#.#.##.#", "#..#...#", ".#....#.", "..####.."],
};
const BOLT = ["...##", "..##.", ".##..", "#####", "..##.", ".##..", "##..."];

/** 箱の形の物の、1 マスの色（u・v は まん中からの場所。-1 は なし） */
export function blockColor(b: Block, u: number, v: number): number {
  const hw = b.w / 2;
  const hh = b.h / 2;
  const c = DYE[b.c ?? 0];
  if (b.k === "pencil") {
    // ＋ のほうが 芯・反対は けしゴム
    const tip = hw - u;
    if (tip < 9 && Math.abs(v) > (tip / 9) * hh + 0.4) return -1;
    if (hh - Math.abs(v) < 1 || u < -hw + 1 || tip < 1) return INK;
    if (tip < 9) return tip < 4 ? mix(c, INK, 0.35) : v < -1 ? 0xffe9c4 : 0xe8c48c;
    if (u < -hw + 8) return u < -hw + 5 ? (v < 0 ? 0xf7a9c9 : 0xe188ab) : v < 0 ? 0xe3e7ef : 0xaab2c5;
    return v < -1 ? mix(c, 0xffffff, 0.45) : v < 1.2 ? c : mix(c, INK, 0.25);
  }
  if (hw - Math.abs(u) < 1 || hh - Math.abs(v) < 1) return INK;
  if (b.k === "ruler") {
    // 目もり（下のふち）
    const m = Math.round(u + hw);
    if (m % 5 === 0 && v > hh - (m % 20 === 0 ? 8 : m % 10 === 0 ? 6 : 4)) return 0x8a6a1c;
    return v < -hh + 2.2 ? 0xfff6cf : v > hh - 2 ? 0xe9c65a : 0xffe694;
  }
  // けしゴム（長いほうに 紙のカバー）
  const [p, q, hp, hq] = b.w >= b.h ? [u, v, hw, hh] : [v, u, hh, hw];
  const cover = p + hp * 0.38;
  if (cover < 0) return q < -hq + 2.2 ? 0xffffff : q > hq - 2.4 ? 0xd9dce6 : p < -hp + 3 && q > 0 ? 0xc9ccd8 : 0xf4f5f9;
  if (cover < 1) return INK;
  return q < -hq + 2.2 ? mix(c, 0xffffff, 0.4) : Math.abs(q) < hq * 0.36 ? 0xffffff : q > hq - 2.4 ? mix(c, INK, 0.25) : c;
}

/** 絵の具の、1 マスの色 */
function paintColor(p: Paint, x: number, y: number): number {
  const dx = (x - p.x) / p.rx;
  const dy = (y - p.y) / p.ry;
  if (Math.abs(dx) > 1.1 || Math.abs(dy) > 1.1) return -1;
  const an = Math.atan2(dy, dx);
  const d = Math.hypot(dx, dy) / (1 + 0.05 * Math.sin(an * 3 + p.x) + 0.035 * Math.sin(an * 5 + p.y));
  if (d > 1) return -1;
  const c = DYE[p.c];
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const rim = (1 - d) * Math.min(p.rx, p.ry);
  if (rim < 1.1) return mix(c, INK, 0.28);
  if (p.c === 3) {
    const gx = (ix + (Math.floor(iy / 6) % 2) * 4) % 8;
    return gx < 3 && iy % 6 === (gx === 1 ? 3 : 2) ? 0x2f8f57 : rnd(ix, iy) < 0.12 ? 0x7fd19f : c;
  }
  if (p.c === 5) return mod(iy + Math.round(Math.sin(ix / 3.4) * 1.3), 8) === 0 && rnd(ix >> 3, iy >> 3) < 0.72 ? 0x9db6f5 : mix(c, 0xffffff, 0.12);
  if (p.c === 6) return mod(an / (2 * Math.PI) + d * 1.7, 1) < 0.42 ? mix(c, INK, 0.22) : mix(c, 0xffffff, 0.35);
  if (p.c === 4) return mod(ix - iy, 11) < 2 ? 0xffffff : mix(c, 0xffffff, 0.25);
  if (p.c === 0 && Math.abs(d - 0.48) < 0.13) return mix(c, 0xffffff, 0.6);
  if (p.c === 2 && BOLT[iy - Math.round(p.y) + 3]?.[ix - Math.round(p.x) + 2] === "#") return 0xffffff;
  // つや
  if (d > 0.5 && d < 0.72 && an > -2.7 && an < -1.9) return mix(c, 0xffffff, 0.75);
  return rim < 3 ? c : mix(c, 0xffffff, 0.14);
}

/** 道の中の、1 マスの色 */
function roadColor(h: Hole, x: number, y: number): number {
  let c = inPath(h.path, x - 2, y - 3) ? 0xffffff : 0xe3e7f0;
  for (const s of h.slopes ?? []) {
    if (x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) continue;
    const l = Math.hypot(s.ax, s.ay);
    const v = Math.abs(mod(((y - s.y) * s.ax - (x - s.x) * s.ay) / l, 16) - 8);
    c = v < 5.5 && mod(((x - s.x) * s.ax + (y - s.y) * s.ay) / l + v, 18) < 3 ? 0xb39b6c : mix(0xf6efdc, c, 0.2);
  }
  for (const p of h.paints ?? []) {
    const k = paintColor(p, x, y);
    if (k >= 0) c = k;
  }
  for (const t of h.tapes ?? []) {
    let [u, v] = local(t, x, y);
    const shade = Math.abs(u - 2) <= t.w / 2 && Math.abs(v - 2) <= t.h / 2;
    if (t.w > t.h) [u, v] = [v, u];
    const hu = Math.min(t.w, t.h) / 2;
    // 長いほうの はしは、ぎざぎざに
    if (Math.abs(u) <= hu && Math.abs(v) <= Math.max(t.w, t.h) / 2 - (mod(Math.floor(u), 4) < 2 ? 1.5 : 0)) c = hu - Math.abs(u) < 1 ? 0xbf9f5c : mod(Math.floor(v), 9) === 0 ? 0xead6a4 : 0xf6e7bd;
    else if (shade) c = mix(c, INK, 0.22);
  }
  const tr = Math.hypot(x - h.tee[0], y - h.tee[1]);
  if (tr > 6.2 && tr < 7.4 && Math.floor((Math.atan2(y - h.tee[1], x - h.tee[0]) / Math.PI) * 8 + 16) % 2) c = 0x9aa3bd;
  const cr = Math.hypot(x - h.cup[0], y - h.cup[1]);
  if (cr < 7.8) c = cr > 6.6 ? mix(c, 0x8a93ab, 0.75) : y > h.cup[1] + 1.5 && cr > 4.6 ? 0x59618a : 0x23294b;
  return c;
}

/** コースの絵を 1 まい作る（no は 1〜9。dark は つくえの色だけ） */
export function paintHole(h: Hole, no: number, dark: boolean): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(W * H * 4);
  const wood = dark ? 0x5d4733 : 0xd9b384;
  const still = (h.blocks ?? []).filter((b) => !b.move);
  const at = (b: Block, x: number, y: number) => {
    if (Math.abs(x - b.x) + Math.abs(y - b.y) > b.w + b.h) return -1;
    const [u, v] = local(b, x, y);
    return Math.abs(u) <= b.w / 2 && Math.abs(v) <= b.h / 2 ? blockColor(b, u, v) : -1;
  };
  for (let o = 0, iy = 0; iy < H; iy++)
    for (let ix = 0; ix < W; ix++, o += 4) {
      const x = ix + 0.5;
      const y = iy + 0.5;
      const fold = ix - iy - 159;
      let c: number;
      if (ix < 5 || ix >= 175 || iy < 5 || iy >= 235 || fold > 0) {
        // つくえ（木目）と、紙のかげ
        const grain = mod(iy + Math.round(Math.sin(ix / 23 + (iy >> 4)) * 2), 7) === 0;
        c = grain ? mix(wood, INK, 0.13) : rnd(ix >> 2, iy) < 0.06 ? mix(wood, INK, 0.07) : wood;
        if (fold <= 0 && ix >= 7 && iy >= 7 && ix < 177 && iy < 237) c = mix(c, INK, 0.3);
      } else {
        // 紙（方眼。右上は折れている）・道・えんぴつの線
        c = ix % 10 === 5 || iy % 10 === 5 ? 0xe4ecf4 : 0xf8f5ec;
        if (fold > -9 && ix >= 165) c = fold > -8 ? 0xe3ddcc : 0xc4bda9;
        const e = edgeDist(h.path, x, y);
        if (inPath(h.path, x, y)) c = roadColor(h, x, y);
        else if (e < 6 && (ix + iy) % 4 === 0 && rnd(ix, iy) < 0.85) c = mix(c, 0x8a93ab, 0.32);
        if (e < 1) c = rnd(ix, iy) < 0.16 ? 0x8d94b0 : 0x474e70;
        else if (e < 1.7 && rnd(iy, ix) < 0.35) c = mix(c, 0x474e70, 0.45);
        if (ix >= 9 && ix < 15 && iy >= 18 && iy < 28 && DIGITS[no][((ix - 9) >> 1) + ((iy - 18) >> 1) * 3] === "1") c = 0x8a93ab;
        for (const [k, ax, ay] of h.art ?? []) if (ART[k][(iy - ay) >> 1]?.[(ix - ax) >> 1] === "#") c = mix(c, 0x8a93ab, 0.5);
      }
      // えんぴつ・けしゴム（下に かげ）
      for (const b of still) {
        const k = at(b, x, y);
        if (k >= 0) c = k;
        else if (at(b, x - 1.5, y - 2.5) >= 0) c = mix(c, INK, 0.2);
      }
      // 紙をとめるテープ（左上と右下）
      if (Math.abs(ix + iy - 13) < 7 || Math.abs(ix + iy - 405) < 7) c = mix(c, DYE[h.flag] ?? DYE[(ix >> 2) & 7], 0.6);
      out[o] = c >> 16;
      out[o + 1] = (c >> 8) & 255;
      out[o + 2] = c & 255;
      out[o + 3] = 255;
    }
  return out;
}
