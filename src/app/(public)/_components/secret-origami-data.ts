/*
 * 白紙おりがみの かたち（8 こ。やさしい → むずかしい）。おり方は secret-origami-fold.ts。
 * - 座標：紙の 1 辺が 1、まん中が 0、y は 下むき。線と 点は、その とき 机の 上に ある 紙の 座標
 * - steps：1 つの だんどりに おり方が 1 つか 2 つ（2 つの ときは どちらから でも）
 * - dye：そめる 面（back＝はじめに 机に ついて いた 面。front＝はじめに 上を むいて いた 面）。そめない 面は 白の まま
 * - deco：しあげで かく 顔など（でき上がりの 座標。back は 紙の うしろに かく。c が "dye" は そめた 色）
 * - name の | は たなの 小さな 札で 折って よい ところ
 * - play：たなで おした ときの うごき・音
 */
import type { Fold, Pt } from "./secret-origami-fold";

export type Deco =
  | { k: "eye"; at: Pt; r: number }
  | { k: "dot"; at: Pt; r: number; c: string; back?: boolean }
  | { k: "line"; pts: Pt[]; c: string; w: number; back?: boolean }
  | { k: "poly"; pts: Pt[]; c: string; back?: boolean };
export type Step = { folds: Fold[]; say: string };
export type Move = "wag" | "sway" | "tilt" | "wobble" | "rock" | "waddle" | "beat" | "jump";
export type Model = { id: string; name: string; start: "square" | "diamond"; dye: "front" | "back"; steps: Step[]; deco: Deco[]; play: { move: Move; notes: [number, number][] }; done: string };

const S = Math.SQRT1_2;
/** コップ：かどを はんたいの はしへ（上の ふちが よこに なる 高さ U と、おり線の 下の はし） */
const U = Math.SQRT2 - 1;
const CUP_P = (3 * Math.SQRT2 - 4) / 2;
const INK = "#1f2547";
const PINK = "#ee82b4";
const ORANGE = "#f39a2b";
const GREEN = "#5fbe85";
const WATER = "#7fd0f5";
/** たての まん中の 線で 鏡うつし（左右 おなじ おり方の 2 つめ） */
const mx = (f: Fold): Fold => {
  const m = (p: Pt): Pt => [-p[0], p[1]];
  return { ...f, a: m(f.a), b: m(f.b), m: m(f.m), ...(f.at ? { at: m(f.at) } : {}) };
};
const both = (f: Fold) => [f, mx(f)];
const ray = (p: Pt, deg: number, len = 1): Pt => [p[0] + Math.cos((deg * Math.PI) / 180) * len, p[1] + Math.sin((deg * Math.PI) / 180) * len];
/** よこの 線（y の 高さ。うごく 側は m） */
const hz = (y: number, my: number, more: Partial<Fold> = {}): Fold => ({ a: [-1, y], b: [1, y], m: [0, my], ...more });
const eyes = (x: number, y: number, r = 0.035): Deco[] => [{ k: "eye", at: [-x, y], r }, { k: "eye", at: [x, y], r }];
const cheeks = (x: number, y: number, r = 0.035): Deco[] => [{ k: "dot", at: [-x, y], r, c: PINK }, { k: "dot", at: [x, y], r, c: PINK }];
/** にっこりの 口（まん中 x,y・はば w・ふかさ h） */
const smile = (x: number, y: number, w: number, h: number): Deco => ({ k: "line", pts: [0, 1, 2, 3, 4, 5, 6].map((i) => [x - w / 2 + (w * i) / 6, y + h * Math.sin((Math.PI * i) / 6)] as Pt), c: INK, w: 0.016 });
const UP: Fold = hz(0, 0.5);
const DOWN: Fold = hz(0, -0.5);

export const MODELS: readonly Model[] = [
  {
    id: "inu", name: "いぬ", start: "diamond", dye: "back", done: "わん！",
    steps: [
      { folds: [DOWN], say: "うえの かどを、したの かどまで おろう" },
      { folds: both({ a: [-0.15, 0], b: ray([-0.15, 0], 150, 0.5), m: [-0.66, 0.02] }), say: "はしの かどを、したへ おって みみに しよう" },
      { folds: [hz(0.5, 0.62, { top: 1, at: [0, 0.62] })], say: "したの かどを 1\u00a0まいだけ、うえへ おろう" },
    ],
    deco: [...eyes(0.16, 0.14), { k: "dot", at: [0, 0.33], r: 0.045, c: INK }, { k: "line", pts: [[0, 0.37], [0, 0.42]], c: INK, w: 0.016 }, smile(0, 0.42, 0.12, 0.03), ...cheeks(0.25, 0.25)],
    play: { move: "wag", notes: [[7, 0], [4, 0.14]] },
  },
  {
    id: "tulip", name: "チュー|リップ", start: "diamond", dye: "back", done: "さいたよ！",
    steps: [
      { folds: [UP], say: "したの かどを、うえの かどまで おろう" },
      { folds: both({ a: [-0.05, 0], b: ray([-0.05, 0], 220, 0.5), m: [-0.6, -0.02] }), say: "はしの かどを、ななめ うえへ おろう" },
    ],
    deco: [
      { k: "line", pts: [[0, -0.02], [0.01, 0.2], [-0.01, 0.42], [0, 0.62]], c: GREEN, w: 0.04, back: true },
      { k: "poly", pts: [[0, 0.52], [-0.12, 0.36], [-0.3, 0.3], [-0.2, 0.46]], c: GREEN, back: true },
      { k: "poly", pts: [[0, 0.44], [0.1, 0.3], [0.26, 0.24], [0.18, 0.38]], c: GREEN, back: true },
      ...eyes(0.08, -0.3, 0.03), smile(0, -0.22, 0.09, 0.025),
    ],
    play: { move: "sway", notes: [[12, 0], [16, 0.1], [19, 0.2]] },
  },
  {
    id: "neko", name: "ねこ", start: "diamond", dye: "back", done: "にゃあ！",
    steps: [
      { folds: [UP], say: "したの かどを、うえの かどまで おろう" },
      { folds: both({ a: [-0.12, 0], b: ray([-0.12, 0], 215, 0.5), m: [-0.62, -0.02] }), say: "はしの かどを、ななめ うえへ おって みみに しよう" },
      { folds: [hz(-0.4, -0.6, { kind: "mountain", top: 2, at: [0, -0.55] })], say: "まん中の とがった ところを、うしろへ おろう" },
    ],
    deco: [
      ...eyes(0.12, -0.24, 0.033), { k: "poly", pts: [[-0.025, -0.15], [0.025, -0.15], [0, -0.12]], c: PINK },
      { k: "line", pts: [[-0.05, -0.1], [-0.025, -0.08], [0, -0.1], [0.025, -0.08], [0.05, -0.1]], c: INK, w: 0.014 },
      { k: "line", pts: [[-0.13, -0.14], [-0.3, -0.17]], c: INK, w: 0.01 }, { k: "line", pts: [[-0.13, -0.11], [-0.3, -0.1]], c: INK, w: 0.01 },
      { k: "line", pts: [[0.13, -0.14], [0.3, -0.17]], c: INK, w: 0.01 }, { k: "line", pts: [[0.13, -0.11], [0.3, -0.1]], c: INK, w: 0.01 },
    ],
    play: { move: "tilt", notes: [[9, 0], [5, 0.16]] },
  },
  {
    id: "cup", name: "コップ", start: "diamond", dye: "back", done: "のみものを どうぞ！",
    steps: [
      { folds: [UP], say: "したの かどを、うえの かどまで おろう" },
      { folds: both({ a: [-CUP_P, 0], b: [U - S, -U], m: [-0.66, -0.02] }), say: "かどを、はんたいの はしまで おろう" },
      { folds: [hz(-U, -0.6, { top: 1, at: [0, -0.6] })], say: "うえの かどを 1\u00a0まい、したへ おろう" },
      { folds: [hz(-U, -0.6, { kind: "mountain", top: 1, at: [0, -0.6] })], say: "のこりの かどは、うしろへ おろう" },
    ],
    deco: [
      { k: "line", pts: [[-0.12, -0.5], [-0.09, -0.56], [-0.12, -0.62], [-0.09, -0.68]], c: "#b5c4dc", w: 0.022 },
      { k: "line", pts: [[0.06, -0.5], [0.09, -0.56], [0.06, -0.62], [0.09, -0.68]], c: "#b5c4dc", w: 0.022 },
      ...eyes(0.075, -0.31, 0.028), smile(0, -0.245, 0.08, 0.022), ...cheeks(0.14, -0.27, 0.022),
    ],
    play: { move: "wobble", notes: [[4, 0], [11, 0.12]] },
  },
  {
    id: "yacht", name: "ヨット", start: "square", dye: "back", done: "しゅっぱつ！",
    steps: [
      { folds: [hz(0.2, 0.4)], say: "したを、おびの ように うえへ おろう" },
      { folds: both({ a: [-0.5, -0.1], b: [-0.2, 0.2], m: [-0.48, 0.18], kind: "mountain" }), say: "ふねの はしを、うしろへ おろう" },
      { folds: [{ a: [-0.05, -0.5], b: [-0.45, -0.1], m: [-0.4, -0.45], kind: "mountain" }, { a: [-0.05, -0.5], b: [0.5, -0.2], m: [0.45, -0.45], kind: "mountain" }], say: "うえの かどを うしろへ おって、ほに しよう" },
    ],
    deco: [
      { k: "poly", pts: [[-0.05, -0.5], [-0.05, -0.62], [0.08, -0.58]], c: "#e2453c", back: true },
      { k: "line", pts: [[-0.05, -0.62], [-0.05, -0.5]], c: INK, w: 0.014, back: true },
      { k: "dot", at: [-0.15, 0.05], r: 0.038, c: "#ffffff" }, { k: "dot", at: [0.15, 0.05], r: 0.038, c: "#ffffff" },
      { k: "line", pts: [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45].map((x, i) => [x, 0.24 + (i % 2 ? 0.025 : -0.005)] as Pt), c: WATER, w: 0.03 },
      { k: "line", pts: [-0.3, 0, 0.3].map((x, i) => [x, 0.31 + (i % 2 ? 0.02 : 0)] as Pt), c: WATER, w: 0.022 },
    ],
    play: { move: "rock", notes: [[0, 0], [7, 0.14], [12, 0.28]] },
  },
  {
    id: "penguin", name: "ペンギン", start: "diamond", dye: "back", done: "ぺたぺた！",
    steps: [
      { folds: both({ a: [0, -S], b: [-0.45, S - 0.45], m: [-0.62, 0] }), say: "はしの かどを、まん中へ おろう" },
      { folds: [hz(-0.4, -0.55)], say: "うえの かどを したへ おって、あたまに しよう" },
      { folds: [hz(0.5, 0.62, { kind: "mountain" })], say: "したの かどを、うしろへ おろう" },
    ],
    deco: [
      ...eyes(0.055, -0.33, 0.024),
      { k: "poly", pts: [[-0.035, -0.25], [0.035, -0.25], [0, -0.18]], c: ORANGE },
      { k: "poly", pts: [[-0.17, 0.5], [-0.03, 0.5], [-0.09, 0.56]], c: ORANGE, back: true },
      { k: "poly", pts: [[0.17, 0.5], [0.03, 0.5], [0.09, 0.56]], c: ORANGE, back: true },
      ...cheeks(0.1, -0.27, 0.02),
    ],
    play: { move: "waddle", notes: [[2, 0], [2, 0.18], [7, 0.36]] },
  },
  {
    id: "heart", name: "ハート", start: "diamond", dye: "back", done: "どきどき！",
    steps: [
      { folds: [hz(-S / 2, -0.6)], say: "うえの かどを、まん中まで おろう" },
      { folds: [hz(S / 4, 0.6)], say: "したの かどを、うえの ふちまで おろう" },
      { folds: both({ a: [0, S / 4], b: ray([0, S / 4], 225, 0.6), m: [-0.6, 0.05] }), say: "したの ふちを、まん中の せんに そろえて おろう" },
      { folds: [hz(-0.47, -0.52, { kind: "mountain" })], say: "とがった ところを、うしろへ おろう" },
      { folds: both({ a: [-0.38, -1], b: [-0.38, 1], m: [-0.43, -0.265], kind: "mountain" }), say: "よこの かども、うしろへ おろう" },
    ],
    deco: [...eyes(0.13, -0.2, 0.03), smile(0, -0.1, 0.1, 0.03), ...cheeks(0.22, -0.13)],
    play: { move: "beat", notes: [[0, 0], [0, 0.16]] },
  },
  {
    id: "shiro", name: "しろの かお", start: "square", dye: "front", done: "おそろいの バンダナ！",
    steps: [
      { folds: [hz(-0.35, -0.45)], say: "うえを すこし、したへ おろう" },
      { folds: [hz(0.2, 0.4)], say: "したを うえへ おって、すきまを バンダナに" },
      { folds: both({ a: [-0.3, -1], b: [-0.3, 1], m: [-0.4, 0], kind: "mountain" }), say: "よこを、うしろへ おろう" },
      { folds: both({ a: [-0.3, -0.27], b: [-0.22, -0.35], m: [-0.29, -0.34], kind: "mountain" }), say: "うえの かどを、うしろへ おろう" },
      { folds: both({ a: [-0.3, 0.13], b: [-0.23, 0.2], m: [-0.29, 0.19], kind: "mountain" }), say: "したの かども、うしろへ おろう" },
    ],
    deco: [
      { k: "poly", pts: [[-0.29, -0.19], [-0.42, -0.24], [-0.46, -0.16], [-0.29, -0.12]], c: "dye", back: true },
      { k: "poly", pts: [[-0.29, -0.15], [-0.44, -0.06], [-0.38, -0.01], [-0.29, -0.11]], c: "dye", back: true },
      { k: "line", pts: [[-0.1, -0.03], [-0.1, 0.04]], c: INK, w: 0.026 }, { k: "line", pts: [[0.1, -0.03], [0.1, 0.04]], c: INK, w: 0.026 },
      { k: "line", pts: [[-0.03, 0.12], [0.03, 0.12]], c: INK, w: 0.02 }, ...cheeks(0.18, 0.08, 0.028),
    ],
    play: { move: "jump", notes: [[0, 0], [4, 0.1], [7, 0.2], [12, 0.3]] },
  },
];

/** 名前（| を とる） */
export const nameOf = (m: Model) => m.name.replace("|", "");
/** だんどりの 数（しあげ を ふくむ） */
export const stepsOf = (m: Model) => m.steps.length + 1;
