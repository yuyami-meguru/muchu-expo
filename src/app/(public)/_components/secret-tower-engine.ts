/*
 * 紙つみタワー（secret-tower.tsx）の 決まり。画面のことは なにも知らない（node からも 読みこめる。確かめ：.work/agent-tower/）
 * 単位は「マス」（ゲームの 1 ドット）。x は右向き・y は上向き（つくえの上が 0）。紙の x は左はし（整数）
 * 土台は白い紙 1 まい（0 だん）。k だんめの紙は 8 色の (k−1) 番め（赤 → ピンク → 赤…）で、音は ド レ ミ …（2 オクターブで もとへ）
 */

/** 見える幅・高さ（マス）・1 だんの厚さ・紙の おくゆき（ななめに見える 上の面） */
export const [W, H, LH, D] = [120, 160, 4, 3];
/** はじめの紙の幅（いちばん広い）・ぴったり（ずれが これ以下）・ぴったり何回めから 広がるか・広がる幅・のこりが これより せまいと のらない */
export const [W0, PERFECT, STREAK, GROW, MIN_W] = [64, 1, 3, 4, 1];
/** うごく はやさ（マス/秒）：1 まいめ・いちばん はやい・上がり方（だん）。ためし遊び（.work/agent-tower/tune.mjs）で、10 だんは 小さい子でも、30 だんは 何回か やると とどくくらい */
const [V0, V1, TAU] = [64, 140, 44];
/** ドレミファソラシド（ド＝0 からの半音） */
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12] as const;

/** 紙 1 まい（c：色 0〜7。−1 は白） */
export type Sheet = { x: number; w: number; c: number };
/** うごいている紙（cx：行き来の まん中・a：まん中から はしまで・v：はやさ・side：出てくる ほう −1 左／1 右） */
export type Slider = { k: number; w: number; c: number; cx: number; a: number; v: number; side: -1 | 1 };
export type Tower = { sheets: readonly Sheet[]; streak: number; perfects: number };
/** 落とした けっか（off：下の紙との ずれ・cut：切れて落ちる所・grew：広がった幅） */
export type Drop = { k: "perfect" | "cut" | "miss"; off: number; sheet: Sheet | null; cut: Sheet | null; grew: number };

export const newTower = (): Tower => ({ sheets: [{ x: -W0 / 2, w: W0, c: -1 }], streak: 0, perfects: 0 });
/** いま何だんか */
export const heightOf = (t: Tower) => t.sheets.length - 1;
export const topOf = (t: Tower) => t.sheets[t.sheets.length - 1];
/** k だんめ（1〜）の色・音（ド＝0。1〜8 だんは 低い ド から、9〜16 だんは 1 オクターブ上、17 だんから また 低い ド） */
export const colorOf = (k: number) => (k - 1) % 8;
export const noteOf = (k: number) => SCALE[(k - 1) % 8] + 12 * (Math.floor((k - 1) / 8) % 2) - 12;
/** k まいめの はやさ（ゆっくり上がって、V1 まで） */
export const speedOf = (k: number) => V0 + (V1 - V0) * (1 - Math.exp(-(Math.max(1, k) - 1) / TAU));
/** はしでは、下の紙から ぜんぶ はずれる（はずれたまま落とすと、のらない） */
export const ampOf = (w: number, top: number) => Math.max(22, (w + top) / 2 + 3);

/** つぎに うごく紙（k だんめ。奇数は左から、偶数は右から） */
export function sliderOf(t: Tower): Slider {
  const top = topOf(t);
  const k = t.sheets.length;
  return { k, w: top.w, c: colorOf(k), cx: top.x + top.w / 2, a: ampOf(top.w, top.w), v: speedOf(k), side: k % 2 ? -1 : 1 };
}

/** 出てから sec 秒の、紙の左はし（はしから はしへ、同じ はやさで 行き来する） */
export function sliderX(s: Slider, sec: number) {
  const len = 2 * s.a;
  const d = (s.v * Math.max(0, sec)) % (2 * len);
  return s.cx + s.side * (s.a - (d < len ? d : 2 * len - d)) - s.w / 2;
}
/** 出てから、はじめて まん中に来るまでの秒 */
export const firstPass = (s: Slider) => s.a / s.v;

/** 左はし x で 落とす（ずれは 1 マス単位）。新しいタワーと けっか */
export function drop(t: Tower, x: number): { tower: Tower; d: Drop } {
  const top = topOf(t);
  const c = colorOf(t.sheets.length);
  const xi = Math.round(x);
  const off = xi - top.x;
  const w = top.w;
  if (Math.abs(off) <= PERFECT) {
    const streak = t.streak + 1;
    const grew = streak >= STREAK ? Math.max(0, Math.min(GROW, W0 - w) & ~1) : 0;
    const sheet = { x: top.x - grew / 2, w: w + grew, c };
    return { tower: { sheets: [...t.sheets, sheet], streak, perfects: t.perfects + 1 }, d: { k: "perfect", off, sheet, cut: null, grew } };
  }
  const lo = Math.max(xi, top.x);
  const hi = Math.min(xi + w, top.x + w);
  if (hi - lo < MIN_W) return { tower: { ...t, streak: 0 }, d: { k: "miss", off, sheet: null, cut: { x: xi, w, c }, grew: 0 } };
  const sheet = { x: lo, w: hi - lo, c };
  const cut = off > 0 ? { x: hi, w: off, c } : { x: xi, w: -off, c };
  return { tower: { sheets: [...t.sheets, sheet], streak: 0, perfects: t.perfects }, d: { k: "cut", off, sheet, cut, grew: 0 } };
}

/** 高さくらべ（大きさは あそびの つもり。この だん数から） */
const SIZES: readonly (readonly [number, string])[] = [
  [0, "白い 紙 1\u00a0まいぶん"],
  [1, "けしゴム 1\u00a0こぶん"],
  [2, "えんぴつ 1\u00a0本ぶん"],
  [4, "ねこ 1\u00a0ぴきぶん"],
  [7, "いぬ 1\u00a0ぴきぶん"],
  [10, "つくえ 1\u00a0つぶん"],
  [15, "1\u00a0年生 1\u00a0人ぶん"],
  [21, "おとな 1\u00a0人ぶん"],
  [30, "へやの てんじょうまで"],
  [40, "バス 1\u00a0だいぶん"],
  [50, "キリン 1\u00a0ぴきぶん"],
  [58, "バス 2\u00a0だいぶん"],
  [66, "くもに とどく 高さ"],
  [76, "ほしに とどきそうな 高さ"],
  [86, "おつきさまに とどく 高さ"],
];
export const compareOf = (n: number) => SIZES.filter(([at]) => n >= at).pop()?.[1] ?? SIZES[0][1];
