/*
 * 9 つ目の演出「ありがとう」：ひみつのノートで、ひみつを 15 こ見つけた人だけが見られる（secret-found.ts の UNLOCK_AT）。
 * 2026-11-30 ユーザー「終わった後でもずっと面白さを求めて限界まで面白さやギミックの追加をお願いします！！」
 *
 * 白紙のあちこちから 8 色の小さなドットが集まってきて、大きな「ありがとう」の字になる（左の字から順に。字ごとに音が鳴る）。
 * 上に「ここまで遊んでくれて」。光が左から右へ走ったあと、ドットは花火のようにはじけて飛び、紙はまん中から消えて、下のホームが見える。
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeOut, rng, span } from "./util";

const TEXT = "ありがとう";
const SUB = "ここまで遊んでくれて";
const FLY: [number, number] = [300, 1400]; // ドットが集まる（字ごとに少しずつずらす）
const SHINE: [number, number] = [2700, 4100]; // 光が走る
const SQUEEZE: [number, number] = [4500, 5100]; // はじける前に、少しちぢむ
const BURST = 5100; // はじける
const HOLE: [number, number] = [5100, 7100]; // 紙がまん中から消える
const DOTS_OUT: [number, number] = [6300, 7600]; // ドットが消える
const END = 7800;
const GRAVITY = 900; // px/秒²

/** 行きすぎて戻る（集まるときの、ぽんと止まる感じ） */
const easeOutBack = (p: number) => {
  const x = clamp01(p);
  const c = 1.5;
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
};

export const make: MakeScene = (W, H, env) => {
  const r = rng(9001 + env.seed);
  const mini = !!env.mini;
  // 字の大きさ：横は画面の 86%、たては 24% まで
  const F = Math.max(10, Math.floor(Math.min((W * 0.86) / TEXT.length, H * 0.24)));
  const tw = Math.ceil(F * TEXT.length * 1.06);
  const th = Math.ceil(F * 1.3);
  // ドットの間（字 1 つが 14〜16 ます）
  const g = Math.max(mini ? 2 : 3, Math.round(F / 15));

  // 字を小さなキャンバスに書いて、ますごとに字の上かを調べる
  const probe = document.createElement("canvas");
  probe.width = tw;
  probe.height = th;
  const pctx = probe.getContext("2d", { willReadFrequently: true });
  const tx: number[] = [];
  const ty: number[] = [];
  const cx: number[] = [];
  let realW = tw;
  if (pctx) {
    pctx.fillStyle = "#000";
    pctx.textBaseline = "middle";
    pctx.font = `${F}px ${env.pixelFont}`;
    realW = Math.max(1, Math.min(tw, Math.ceil(pctx.measureText(TEXT).width)));
    pctx.fillText(TEXT, 0, th / 2);
    const data = pctx.getImageData(0, 0, tw, th).data;
    for (let y = Math.floor(g / 2); y < th; y += g) {
      for (let x = Math.floor(g / 2); x < realW; x += g) {
        if (data[(y * tw + x) * 4 + 3] > 110) {
          tx.push(x);
          ty.push(y);
          cx.push(x / realW);
        }
      }
    }
  }
  const n = tx.length;
  const x0 = (W - realW) / 2;
  const y0 = H * 0.5 - th / 2 + F * 0.12;
  const midX = W / 2;
  const midY = y0 + th / 2;

  // ドットごとの、出発点・遅れ・色・はじける向き
  const sx = new Float32Array(n);
  const sy = new Float32Array(n);
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const delay = new Float32Array(n);
  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const byColor: number[][] = env.dyes.map(() => []);
  for (let i = 0; i < n; i++) {
    px[i] = x0 + tx[i];
    py[i] = y0 + ty[i];
    // 画面のまわり（少し外）のどこかから
    const a = r() * Math.PI * 2;
    const d = Math.hypot(W, H) * (0.45 + r() * 0.35);
    sx[i] = midX + Math.cos(a) * d * 0.9;
    sy[i] = midY + Math.sin(a) * d * 0.7;
    delay[i] = cx[i] * 900 + r() * 260;
    // はじける：まん中から外へ（少し上向き）
    const ox = px[i] - midX;
    const oy = py[i] - midY;
    const len = Math.hypot(ox, oy) || 1;
    const sp = (0.55 + r() * 0.75) * Math.max(W, H) * 0.9;
    vx[i] = (ox / len) * sp + (r() - 0.5) * 120;
    vy[i] = (oy / len) * sp * 0.8 - (220 + r() * 260);
    byColor[Math.min(7, Math.floor(cx[i] * 8))].push(i);
  }

  const size = g * 0.86;
  // 音：字が集まるたびに 1 つ（ド・ミ・ソ・ラ・高いド）、光が走るときに風、はじけるときに鐘の和音と、泡の音
  const notes: Note[] = [0, 4, 7, 9, 12].map((nn, i) => ({ t: FLY[0] + (i / TEXT.length) * 900 + 900, n: nn, v: 0.5, kind: "box" as const }));
  notes.push({ t: SHINE[0], kind: "swish", v: 0.35 });
  for (const [i, nn] of [0, 7, 12, 16].entries()) notes.push({ t: BURST + i * 45, n: nn, v: 0.45, kind: "bell" });
  for (let i = 0; i < 8; i++) notes.push({ t: BURST + 180 + i * 110, n: [12, 14, 16, 19, 21, 19, 16, 24][i], v: 0.3, kind: "pop" });

  return {
    end: END,
    preview: 3600,
    notes,
    render(ctx, t) {
      ctx.clearRect(0, 0, W, H);
      // 紙（はじけたあと、まん中から消える）
      ctx.globalAlpha = 1;
      ctx.fillStyle = env.paper;
      ctx.fillRect(0, 0, W, H);
      if (t > HOLE[0]) {
        const k = easeOut(span(t, HOLE[0], HOLE[1]), 2.2);
        const R = Math.hypot(W, H) * 0.62 * k + 1;
        const soft = Math.max(20, Math.min(W, H) * 0.18);
        const gr = ctx.createRadialGradient(midX, midY, Math.max(0, R - soft), midX, midY, R + 1);
        gr.addColorStop(0, "rgba(0,0,0,1)");
        gr.addColorStop(1, "rgba(0,0,0,0)");
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, W, H);
        if (R - soft > 0) {
          ctx.fillStyle = "#000";
          ctx.beginPath();
          ctx.arc(midX, midY, R - soft, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        // 消えきったら、紙を残さない（やわらかいふちが画面のすみに残らないように）
        if (t >= HOLE[1]) ctx.clearRect(0, 0, W, H);
      }

      // 上の小さな字「ここまで遊んでくれて」
      const subA = span(t, 2300, 2900) * (1 - span(t, SQUEEZE[0], SQUEEZE[1]));
      if (subA > 0 && !mini) {
        ctx.globalAlpha = subA;
        ctx.fillStyle = "#1f2547";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.font = `${Math.max(14, Math.round(F * 0.3))}px ${env.pixelFont}`;
        ctx.fillText(SUB, midX, y0 - F * 0.22);
        ctx.textAlign = "start";
      }

      // ドット
      const shineX = span(t, SHINE[0], SHINE[1]) * 1.4 - 0.2;
      const squeeze = t < BURST ? easeOut(span(t, SQUEEZE[0], SQUEEZE[1])) : 0;
      const bt = Math.max(0, (t - BURST) / 1000);
      const out = 1 - span(t, DOTS_OUT[0], DOTS_OUT[1]);
      if (out <= 0) {
        ctx.globalAlpha = 1;
        return;
      }
      for (let c = 0; c < byColor.length; c++) {
        const list = byColor[c];
        if (!list.length) continue;
        ctx.fillStyle = env.dyes[c];
        for (let j = 0; j < list.length; j++) {
          const i = list[j];
          const p = span(t, FLY[0] + delay[i], FLY[1] + delay[i]);
          if (p <= 0) continue;
          let x: number;
          let y: number;
          let s: number;
          const a = Math.min(1, p * 3) * out;
          if (t < BURST) {
            const e = easeOutBack(p);
            x = sx[i] + (px[i] - sx[i]) * e;
            y = sy[i] + (py[i] - sy[i]) * e;
            s = size * (0.35 + 0.65 * clamp01(p * 1.4));
            // 光が走る所は、ドットが少し大きく
            const dxs = (cx[i] - shineX) / 0.07;
            s *= 1 + 0.45 * Math.exp(-dxs * dxs);
            if (squeeze > 0) {
              x += (midX - x) * 0.08 * squeeze;
              y += (midY - y) * 0.08 * squeeze;
            }
          } else {
            x = px[i] + vx[i] * bt;
            y = py[i] + vy[i] * bt + 0.5 * GRAVITY * bt * bt;
            s = size * (1 + bt * 0.6);
          }
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
      ctx.globalAlpha = 1;
    },
  };
};
