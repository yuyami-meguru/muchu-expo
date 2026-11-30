/*
 * 演出「にじみ」：白いバンダナの 8 色のしずくが紙のまわりから順に落ち、絵の具のようにじわじわにじんで広がる。
 * にじんだ内側から紙が溶けて、下のホームが見えてくる。色のそばから音符が立ちのぼる（v0.30.0・v0.30.1 の演出をそのまま移した）。
 * 2026-11-29 ユーザー「もっとじわじわ絵の具とかが滲むような感じに作れない？」「演出はゆっくりでいいからね」
 */
import type { Env, MakeScene } from "./types";
import { makeWatercolor, type Drop } from "./watercolor";
import { easeOut, fadeAt, SCALE } from "./util";

// 真ん中から明るい空色で始めて、順ににじませる（色の順は v0.30.0 のまま）
const ORDER = ["#7fd0f5", "#f7d03a", "#ee82b4", "#5fbe85", "#f39a2b", "#8e7cf0", "#e2453c", "#3b5cc4"];
// 色がにじみはじめる場所（画面の幅・高さに対する割合）。紙じゅうに散らし、まわりから先に。
// 真ん中（文のある所）は最後にする（先ににじむと、消えかけの文と下のホームの字が重なって読みにくい）
const SPOTS: [number, number][] = [
  [0.18, 0.2],
  [0.84, 0.17],
  [0.12, 0.64],
  [0.88, 0.6],
  [0.33, 0.88],
  [0.72, 0.86],
  [0.56, 0.1],
  [0.5, 0.46],
];
const GLYPHS = ["♪", "♫", "♪", "♬"];

const DROP_GAP = 260; // しずくを落とす間（ミリ秒）
const GROW = 4600; // 1 色がいっぱいに広がるまで（はじめは速く、だんだんゆっくり＝じわじわ）
const PAPER_FADE: [number, number] = [5600, 6500]; // 残った紙が消える
const PIG_FADE: [number, number] = [6000, 7000]; // 残った絵の具が消える
const END = 7050;

/** 色から音の高さ（赤＝ド … ピンク＝高いド。バンダナと同じ） */
const noteOf = (env: Env, color: string) => SCALE[Math.max(0, env.dyes.indexOf(color))];

export const make: MakeScene = (W, H, env) => {
  const drops: Drop[] = ORDER.map((color, i) => ({ x: SPOTS[i][0] * W, y: SPOTS[i][1] * H, color, t0: i * DROP_GAP, seed: 11 + i * 97 + env.seed }));
  const paint = makeWatercolor(W, H, drops, env.paper);
  const k = env.mini ? 0.45 : 1;
  return {
    end: END,
    // カードの見本：色がまだ分かれて見えるころ（あとになるほど重なって、小さな絵では分かりにくい）
    preview: 1300,
    notes: ORDER.map((c, i) => ({ t: i * DROP_GAP + 30, n: noteOf(env, c), v: 0.45, kind: "box" as const })),
    render(ctx, t) {
      paint.render(ctx, t, GROW, fadeAt(t, ...PAPER_FADE), fadeAt(t, ...PIG_FADE));
      // 音符が立ちのぼる（しずく 1 つに 2 つ。ゆっくり）
      ORDER.forEach((c, i) => {
        for (let j = 0; j < 2; j++) {
          const q = (t - i * DROP_GAP - 350 - j * 500) / 1800;
          if (q <= 0 || q >= 1) continue;
          const size = (20 + ((i * 5 + j * 7) % 12)) * k;
          ctx.globalAlpha = Math.sin(Math.PI * q) * 0.9;
          ctx.fillStyle = c;
          ctx.font = `700 ${size}px ${env.font}`;
          ctx.fillText(GLYPHS[(i + j) % GLYPHS.length], SPOTS[i][0] * W + (j ? 1 : -1) * (18 + ((i * 9) % 16)) * (0.4 + q) * k, SPOTS[i][1] * H - (20 + 90 * easeOut(q, 2.2)) * k);
        }
      });
      ctx.globalAlpha = 1;
    },
  };
};
