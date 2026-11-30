/*
 * 開いたときの演出（opening/ の絵）で使う小さな道具：決まった乱数・なめらかなむら・色の変換・進みの計算・紙のざらつき。
 * どれも画面の側だけで使う（document を使うのは paperGrain だけ。呼んだときに作る）
 */

/** なめらかに 0→1（x が 0 以下は 0、1 以上は 1） */
export const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** はじめは速く、だんだんゆっくり（k が大きいほど急に止まる） */
export const easeOut = (p: number, k = 2) => 1 - (1 - clamp01(p)) ** k;
/** ゆっくり始まって、ゆっくり止まる */
export const easeInOut = (p: number) => {
  const x = clamp01(p);
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
};
/** 時刻 t が a〜b のどこにいるか（0〜1） */
export const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** a〜b で 1→0 に消える */
export const fadeAt = (t: number, a: number, b: number) => 1 - span(t, a, b);

export const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** #rrggbb に透明さを付けた CSS の色 */
export const rgba = (hex: string, a: number) => {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${clamp01(a).toFixed(3)})`;
};
/** 2 色を混ぜる（t=0 で a、1 で b） */
export const mixHex = (a: string, b: string, t: number) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  const c = (i: number) => Math.round(lerp(x[i], y[i], clamp01(t)) * 255);
  return `rgb(${c(0)},${c(1)},${c(2)})`;
};

/** 決まった乱数（同じ種なら同じ並び。0 以上 1 未満） */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 場所ごとの決まった値（0〜1） */
export function hash(x: number, y: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** 場所ごとのなめらかなむら（0〜1） */
export function noise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** むらを 3 段かさねたもの（0〜1。雲や紙のむらのような形） */
export const fbm = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2.03 + 17.1, y * 2.03 + 5.3) * 0.3 + noise(x * 4.1 + 3.7, y * 4.1 + 29.9) * 0.2;

/** ドレミファソラシド（ド＝0 からの半音の数） */
export const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;

let grain: HTMLCanvasElement | null = null;
/** 紙のざらつき（96px の小さな模様。くり返して使う）。描いた所の上に source-atop で重ねる */
export function paperGrain() {
  if (grain) return grain;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 96;
  const tctx = tile.getContext("2d");
  if (tctx) {
    const img = tctx.createImageData(96, 96);
    const r = rng(7);
    for (let j = 0; j < img.data.length; j += 4) {
      const v = r() < 0.5 ? 0 : 255;
      img.data[j] = img.data[j + 1] = img.data[j + 2] = v;
      img.data[j + 3] = Math.round(r() * 16);
    }
    tctx.putImageData(img, 0, 0);
  }
  grain = tile;
  return tile;
}

/** 描いた所だけに紙のざらつきをのせる（いまの絵の上に） */
export function grainOver(ctx: CanvasRenderingContext2D, W: number, H: number, alpha = 1) {
  const pat = ctx.createPattern(paperGrain(), "repeat");
  if (!pat) return;
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
