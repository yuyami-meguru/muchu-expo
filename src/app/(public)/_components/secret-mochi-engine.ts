/*
 * しろと もちつき（secret-mochi.tsx）の 時間と きまり。画面の ことは なにも 知らない（node からも そのまま 読みこめる。確かめ：.work/agent-mochi/sim.mjs）
 * - 拍（太鼓の「トン」）は 同じ 間（b 秒）で ならぶ。1 拍ずつ「あなたが つく（Y）」か「しろが かえす（S）」。はじめと とめた あとは かけ声 3 拍（C：いち・に・の）
 * - ふし（8 拍）：きほんは Y S Y S…。ふつう・はやいでは ときどき「ぺったん・ぺったん（Y Y）」と「へいっ・へいっ（S S＝あなたは おやすみ）」
 * - つく 拍の まわりが あなたの 番：ずれで ぴったり・いいね・はやい・おそい（となりが しろの 拍なら、しろの 手が 入る 所まで。となりも つく 拍なら まん中まで）。
 *   だれも おさずに 番が すぎたら miss
 * - しろの 拍の まわり ±d 秒は、しろの 手が うすの 中（S S の あいだは 入れた まま）。そこで おすと「あぶない！」（しろは さっと 手を ひく。けがは しない）
 * - はばは 6 さいの 子が「ゆっくり」で ほとんど いいね 以上・よく 見る おとなが 30 れんぞく できる ように 合わせた（.work/agent-mochi/sim.mjs）
 */

export type Level = "slow" | "normal" | "fast";
export const LEVELS: readonly Level[] = ["slow", "normal", "fast"];
/** Y：あなたが つく・S：しろが かえす・C：かけ声（おさない） */
export type Kind = "Y" | "S" | "C";
export type Judge = "perfect" | "good" | "early" | "late" | "miss" | "danger";
/** 1 拍。t は 遊びの 時計（秒）。j は きまった こと・out は「あぶない」で 手を ひいた 時 */
export type Slot = { k: Kind; t: number; j: Judge | null; out?: number };
/** b：拍の 間・d：しろの 手が 中に ある はば（拍の 前後）・perfect／good：[早い がわ, おそい がわ]・mix：ふしの えらび方（ふし, 重み） */
export type Lv = { name: string; b: number; d: number; perfect: readonly [number, number]; good: readonly [number, number]; mix: readonly (readonly [string, number])[] };

/** 1 つの おもちに いる「いいね 以上」の 数・1 そろい（かがみもち）の おもちの 数・ひみつの れんぞく・かけ声の 拍 */
export const [NEED, SET, GOAL, COUNT_IN] = [8, 8, 30, 3] as const;
/** きほんの ふし */
export const BASIC = "YSYSYSYS";

export const LV: Record<Level, Lv> = {
  slow: { name: "ゆっくり", b: 0.6, d: 0.16, perfect: [0.07, 0.085], good: [0.18, 0.22], mix: [[BASIC, 1]] },
  normal: { name: "ふつう", b: 0.48, d: 0.13, perfect: [0.055, 0.065], good: [0.13, 0.16], mix: [[BASIC, 4], ["YSYSYYSS", 1], ["YYSSYSYS", 1]] },
  fast: { name: "はやい", b: 0.38, d: 0.11, perfect: [0.045, 0.052], good: [0.1, 0.12], mix: [[BASIC, 2], ["YSYSYYSS", 2], ["YSYYSSYS", 2], ["YYSSYSYS", 2], ["YYSYSYSS", 1]] },
};

/** いいね 以上（おもちが 1 つ すすむ・れんぞくが つづく） */
export const isGood = (j: Judge | null) => j === "perfect" || j === "good";

/** n 番目の ふし（8 拍）。はじめの 2 つは きほん・かわった ふしは つづけない */
export function phraseOf(level: Level, n: number, rnd: () => number, prev = BASIC): string {
  const mix = LV[level].mix.filter(([p]) => n >= 2 && (p === BASIC || p !== prev));
  if (!mix.length) return BASIC;
  let r = rnd() * mix.reduce((a, [, w]) => a + w, 0);
  for (const [p, w] of mix) if ((r -= w) < 0) return p;
  return BASIC;
}

/** ずれ e（秒。＋は おそい）の きまり（はばの 中で） */
export function classify(e: number, lv: Lv): Judge {
  if (e >= -lv.perfect[0] && e <= lv.perfect[1]) return "perfect";
  if (e >= -lv.good[0] && e <= lv.good[1]) return "good";
  return e < 0 ? "early" : "late";
}

/** つく 拍 i の あなたの 番 [はじめ, おわり] */
export function zoneOf(slots: readonly Slot[], i: number, lv: Lv): [number, number] {
  const [p, s, n] = [slots[i - 1], slots[i], slots[i + 1]];
  const wide = lv.b - lv.d;
  const lo = p?.k === "Y" ? (p.t + s.t) / 2 : p?.k === "S" ? Math.max(p.t + lv.d, s.t - wide) : s.t - wide;
  const hi = n?.k === "Y" ? (s.t + n.t) / 2 : n?.k === "S" ? n.t - lv.d : s.t + wide;
  return [lo, hi];
}

/** しろの 拍 i で 手が うすの 中に ある あいだ [入れる, ひく]（つぎも しろなら 入れた まま。あぶないで ひいたら そこまで） */
export function handOf(slots: readonly Slot[], i: number, lv: Lv): [number, number] {
  const [s, n] = [slots[i], slots[i + 1]];
  const end = n?.k === "S" ? n.t : s.t + lv.d;
  return [s.t - lv.d, Math.min(end, s.out ?? end)];
}

/** τ（遊びの 時計）に おした：from から さがして、あてはまる 拍（Y は その きまり・S は danger）。どれでもなければ null */
export function resolve(slots: readonly Slot[], from: number, tau: number, lv: Lv): { i: number; j: Judge; e: number } | null {
  for (let i = Math.max(0, from); i < slots.length; i++) {
    const s = slots[i];
    if (s.t - 3 * lv.b > tau) break;
    if (s.k === "Y" && !s.j) {
      const [lo, hi] = zoneOf(slots, i, lv);
      if (tau >= lo && tau <= hi) return { i, j: classify(tau - s.t, lv), e: tau - s.t };
    }
    if (s.k === "S" && s.out === undefined) {
      const [a, z] = handOf(slots, i, lv);
      if (tau >= a && tau <= z) return { i, j: "danger", e: tau - s.t };
    }
  }
  return null;
}

/** 「あぶない」：その 時に 手が 中に ある しろの 拍を ぜんぶ ひっこめる（S S の 2 つ目も） */
export function pullBack(slots: Slot[], i: number, tau: number, lv: Lv) {
  for (let k = i; k < slots.length && slots[k].k === "S"; k++) {
    const [a, z] = handOf(slots, k, lv);
    if (tau < a || tau > z) break;
    slots[k].out = tau;
    slots[k].j = "danger";
  }
}
