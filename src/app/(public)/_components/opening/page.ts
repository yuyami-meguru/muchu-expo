/*
 * 演出「ページ」：「白紙のページ」を、本のように本当にめくる。
 * 画面いっぱいの白紙の右下の角が、少し持ち上がって（ちらっと下の色が見える）、そのままページが左へめくれていく。
 * めくれた紙の裏は少し暗い紙で、折り目に近いほど影が濃く、折り目には細い光。下のページには影が落ちる。
 * 下から出てくるのは、8 色の水彩がにじんだページ（音符もいくつか）。色が見えるたびに、その色の音（ドレミ…）が鳴る。
 * 少しながめたら、色のページも（右上か右下の角から。開くたびに変わる。少し速く）めくれて、下のホームが見える。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」「限界まで面白さやギミックの追加を」
 *
 * しくみ（折り紙と同じ考え）：角の今いる点と、もとの角の点。その 2 点のまん中を通り、2 点を結ぶ線に直角な線が折り目。
 * 折り目より角の側は、折り目を鏡にして裏返して描く。水彩のページは、はじめに 1 回だけ描いておく。
 */
import type { MakeScene, Note } from "./types";
import { easeInOut, fbm, grainOver, hexRgb, mixHex, rng, SCALE, smooth, span } from "./util";

const SHADE = "31,37,71"; // 影の色（紺）

// 時刻（ミリ秒）
const PEEK: [number, number] = [350, 950]; // 右下の角が、少し持ち上がる（画面の短い辺の 1 割ほど）
const TURN1: [number, number] = [1150, 3650]; // 白紙のページをめくる
const TURN2: [number, number] = [4600, 6450]; // 色のページをめくる（右上か右下の角から、少し速く）
const END = 6700;
const KAPPA = 0.35; // めくるときに、角がページの内側へ寄る量（大きいほど、ふくらんでめくれる）

// 水彩のページの色の置き方：右下（赤＝ド）から左上（ピンク＝高いド）へ、ななめに 8 色。まわりに小さなにじみと音符
const SIDE: { at: [number, number]; dye: number; k: number }[] = [
  { at: [0.84, 0.18], dye: 4, k: 0.62 },
  { at: [0.6, 0.06], dye: 7, k: 0.5 },
  { at: [0.14, 0.84], dye: 2, k: 0.6 },
  { at: [0.4, 0.95], dye: 6, k: 0.48 },
];
const GLYPHS = ["♪", "♫", "♪", "♬", "♪", "♫"];
const NOTE_AT: [number, number][] = [
  [0.74, 0.3],
  [0.9, 0.44],
  [0.56, 0.22],
  [0.1, 0.6],
  [0.26, 0.72],
  [0.46, 0.84],
];

type Fold = { on: boolean; mx: number; my: number; nx: number; ny: number; d: number; lift: number };
type Blob = { x: number; y: number; r: number; c: [number, number, number]; a: number; ph: number[] };

export const make: MakeScene = (W, H, env) => {
  const mn = Math.min(W, H);
  const mx = Math.max(W, H);
  const R = rng(env.seed * 613 + 41);

  // ---- 水彩のページ（はじめに 1 回だけ描く）
  const blobs: Blob[] = [];
  const A: [number, number] = [0.8 * W, 0.8 * H];
  const B: [number, number] = [0.2 * W, 0.2 * H];
  const dl = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const perp: [number, number] = [(A[1] - B[1]) / dl, (B[0] - A[0]) / dl];
  for (let i = 0; i < 8; i++) {
    const u = i / 7;
    const w = (i % 2 ? 1 : -1) * 0.07 * mn + (R() - 0.5) * 0.05 * mn;
    blobs.push({
      x: A[0] + (B[0] - A[0]) * u + perp[0] * w,
      y: A[1] + (B[1] - A[1]) * u + perp[1] * w,
      r: (0.135 + 0.045 * R()) * mn + 0.045 * mx,
      c: hexRgb(env.dyes[i]),
      a: 1,
      ph: [R(), R(), R(), R()].map((v) => v * Math.PI * 2),
    });
  }
  for (const s of SIDE) {
    blobs.push({ x: s.at[0] * W, y: s.at[1] * H, r: ((0.135 + 0.04 * R()) * mn + 0.045 * mx) * s.k, c: hexRgb(env.dyes[s.dye]), a: 0.75, ph: [R(), R(), R(), R()].map((v) => v * Math.PI * 2) });
  }
  const page2 = paintPage();

  function paintPage() {
    const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const sc = Math.min(dpr, Math.sqrt(6e6 / (W * H)));
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(W * sc);
    cv.height = Math.ceil(H * sc);
    const c = cv.getContext("2d");
    if (!c) return cv;
    c.scale(sc, sc);
    // 絵の具：画面を S px のます目にして、ます目ごとに色の重なりを数え、広げて描く（広げるときにぼけて、やわらかくなる）
    const S = Math.max(2, Math.round(mn / 150));
    const gw = Math.ceil(W / S) + 3;
    const gh = Math.ceil(H / S) + 3;
    const small = document.createElement("canvas");
    small.width = gw;
    small.height = gh;
    const sctx = small.getContext("2d");
    if (sctx) {
      const img = sctx.createImageData(gw, gh);
      const paper = hexRgb(env.paper);
      for (let gy = 0; gy < gh; gy++) {
        for (let gx = 0; gx < gw; gx++) {
          const x = (gx - 1) * S;
          const y = (gy - 1) * S;
          const low = fbm(x / 140, y / 140);
          const gran = 0.78 + 0.44 * fbm(x / 7 + 31.7, y / 7 + 12.3);
          let lr = 1;
          let lg = 1;
          let lb = 1;
          for (const b of blobs) {
            const dx = x - b.x;
            const dy = y - b.y;
            const d = Math.hypot(dx, dy);
            if (d > b.r * 1.5) continue;
            const th = Math.atan2(dy, dx);
            const k = 1 + 0.11 * Math.sin(2 * th + b.ph[0]) + 0.08 * Math.sin(3 * th + b.ph[1]) + 0.05 * Math.sin(5 * th + b.ph[2]) + 0.035 * Math.sin(9 * th + b.ph[3]);
            const ins = b.r * k - d + (low - 0.5) * 0.3 * b.r; // ふちから内側へ何 px か
            if (ins < -2) continue;
            const f = smooth((ins + 2) / 4);
            const e = (ins - b.r * 0.04) / (b.r * 0.12);
            const rim = e * e < 1 ? (1 - e * e) * (1 - e * e) : 0; // ふちの濃いたまり
            const wash = 0.27 * (1 - 0.5 * smooth(ins / (b.r * 0.75)));
            const a = Math.min(0.85, f * (wash + 0.27 * rim) * gran * b.a);
            lr *= 1 - a * (1 - b.c[0]);
            lg *= 1 - a * (1 - b.c[1]);
            lb *= 1 - a * (1 - b.c[2]);
          }
          const j = (gy * gw + gx) * 4;
          img.data[j] = paper[0] * lr * 255;
          img.data[j + 1] = paper[1] * lg * 255;
          img.data[j + 2] = paper[2] * lb * 255;
          img.data[j + 3] = 255;
        }
      }
      sctx.putImageData(img, 0, 0);
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(small, -1.5 * S, -1.5 * S, gw * S, gh * S);
      // 下ごしらえの絵は、もう使わないのでメモリを返す
      small.width = 0;
      small.height = 0;
    }
    // 絵の具のしぶき（小さな点）
    const dotR = Math.max(0.6, mn / 420);
    for (let i = 0; i < 34; i++) {
      const b = blobs[Math.floor(R() * 8)];
      const an = R() * Math.PI * 2;
      const dd = b.r * (0.9 + R() * 0.5);
      c.globalAlpha = 0.35 + 0.35 * R();
      c.fillStyle = `rgb(${Math.round(b.c[0] * 255)},${Math.round(b.c[1] * 255)},${Math.round(b.c[2] * 255)})`;
      c.beginPath();
      c.arc(b.x + Math.cos(an) * dd, b.y + Math.sin(an) * dd, dotR * (1 + R() * 2.4), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    // 紙のざらつき
    grainOver(c, W, H, 0.9);
    return cv;
  }

  // 音符（水彩のページの上で、ゆっくりはねる。ページといっしょにめくれる）
  const glyphSize = Math.max(7, mn * 0.07);
  const glyphFont = `700 ${glyphSize}px ${env.font}`;
  const glyphs = NOTE_AT.map(([fx, fy], i) => ({ x: fx * W, y: fy * H, c: env.dyes[(i * 3 + 1) % 8], rot: (R() - 0.5) * 0.5, ph: R() * Math.PI * 2 }));

  // ---- めくれ（折り目）の計算。e：0（平ら）〜1（めくれきった）。top：右上の角からめくる
  // 角が持ち上がるときの進み（角が、画面の短い辺の 1 割ほど動く）
  const peekE = Math.min(0.14, Math.max(0.04, (0.1 * mn) / (KAPPA * W * Math.PI)));
  const F: Fold = { on: false, mx: 0, my: 0, nx: 1, ny: 0, d: 0, lift: 0 };
  function fold(e: number, top: boolean) {
    const psi = Math.PI * e;
    const rho = W * (1 - KAPPA * Math.sin(psi));
    const oy = top ? 0 : H;
    const cx = rho * Math.cos(psi);
    const cy = oy + (top ? 1 : -1) * KAPPA * rho * Math.sin(psi);
    const dx = W - cx;
    const dy = oy - cy;
    const len = Math.hypot(dx, dy);
    F.on = len > 0.5;
    if (!F.on) return;
    F.nx = dx / len;
    F.ny = dy / len;
    F.mx = (W + cx) / 2;
    F.my = (oy + cy) / 2;
    F.d = len / 2;
    F.lift = Math.sin(psi);
  }
  // 画面（ページ）の四角を、折り目で切った形（sign：+1 角の側・-1 平らな側）
  const RXS = [0, 1, 1, 0];
  const RYS = [0, 0, 1, 1];
  const cornP = new Float64Array(12);
  const flatP = new Float64Array(12);
  const flapP = new Float64Array(12);
  function clipRect(sign: number, out: Float64Array) {
    let k = 0;
    for (let i = 0; i < 4; i++) {
      const ax = RXS[i] * W;
      const ay = RYS[i] * H;
      const bx = RXS[(i + 1) % 4] * W;
      const by = RYS[(i + 1) % 4] * H;
      const ha = sign * ((ax - F.mx) * F.nx + (ay - F.my) * F.ny);
      const hb = sign * ((bx - F.mx) * F.nx + (by - F.my) * F.ny);
      if (ha >= 0) {
        out[k++] = ax;
        out[k++] = ay;
      }
      if (ha >= 0 !== hb >= 0) {
        const u = ha / (ha - hb);
        out[k++] = ax + (bx - ax) * u;
        out[k++] = ay + (by - ay) * u;
      }
    }
    return k >> 1;
  }
  function poly(ctx: CanvasRenderingContext2D, a: Float64Array, n: number, ox = 0, oy = 0) {
    ctx.beginPath();
    ctx.moveTo(a[0] + ox, a[1] + oy);
    for (let i = 1; i < n; i++) ctx.lineTo(a[i * 2] + ox, a[i * 2 + 1] + oy);
    ctx.closePath();
  }

  const BACK = mixHex(env.paper, "#8f8774", 0.13); // 紙の裏（少し暗い）
  const top2 = Math.abs(env.seed) % 2 === 0; // 色のページを、右上の角からめくるか（でなければ右下）
  const PAPER = env.paper;
  const page1 = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
  };
  let now = 0;
  const page2Front = (ctx: CanvasRenderingContext2D) => {
    ctx.drawImage(page2, 0, 0, W, H);
    if (env.mini) return;
    ctx.font = glyphFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      const bob = Math.sin(now * 0.004 + g.ph);
      ctx.save();
      ctx.translate(g.x, g.y - Math.abs(bob) * glyphSize * 0.18);
      ctx.rotate(g.rot + bob * 0.08);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = g.c;
      ctx.fillText(GLYPHS[i % GLYPHS.length], 0, 0);
      ctx.restore();
    }
  };

  /** めくれているページを描く。front：ページの表、under：その下にあるもの、show：裏にうっすら透ける表の絵 */
  function turning(ctx: CanvasRenderingContext2D, front: (c: CanvasRenderingContext2D) => void, under: ((c: CanvasRenderingContext2D) => void) | null, show: HTMLCanvasElement | null) {
    const nc = clipRect(1, cornP);
    const nf = clipRect(-1, flatP);
    // 角の側を折り目で裏返した形（めくれた紙）
    for (let i = 0; i < nc; i++) {
      const h = (cornP[i * 2] - F.mx) * F.nx + (cornP[i * 2 + 1] - F.my) * F.ny;
      flapP[i * 2] = cornP[i * 2] - 2 * h * F.nx;
      flapP[i * 2 + 1] = cornP[i * 2 + 1] - 2 * h * F.ny;
    }
    const lift = F.lift;
    // 1) めくれて見えてきた所：下のページと、持ち上がった紙の下の影
    if (nc >= 3) {
      ctx.save();
      poly(ctx, cornP, nc);
      ctx.clip();
      if (under) under(ctx);
      const ds = 6 + mn * 0.16 * lift;
      const g = ctx.createLinearGradient(F.mx, F.my, F.mx + F.nx * ds, F.my + F.ny * ds);
      g.addColorStop(0, `rgba(${SHADE},${(0.1 + 0.22 * lift).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(${SHADE},${(0.04 + 0.08 * lift).toFixed(3)})`);
      g.addColorStop(1, `rgba(${SHADE},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // 2) まだ平らな所と、めくれた紙がそこへ落とす影
    if (nf >= 3) {
      ctx.save();
      poly(ctx, flatP, nf);
      ctx.clip();
      front(ctx);
      if (nc >= 3) {
        ctx.fillStyle = `rgb(${SHADE})`;
        const sh = 2 + mn * 0.018 * lift;
        for (let j = 1; j <= 3; j++) {
          const o = sh * j * 0.6;
          ctx.globalAlpha = 0.055;
          poly(ctx, flapP, nc, -F.nx * o + o * 0.25, -F.ny * o + o * 0.45);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    // 3) めくれた紙（裏）：少し暗い紙・うっすら透ける表の色・折り目に向かって濃くなる影と、折り目の細い光
    if (nc >= 3) {
      ctx.save();
      poly(ctx, flapP, nc);
      ctx.clip();
      ctx.fillStyle = BACK;
      ctx.fillRect(0, 0, W, H);
      if (show) {
        ctx.save();
        ctx.globalAlpha = 0.13;
        // 折り目で鏡に映す
        const k = 2 * (F.mx * F.nx + F.my * F.ny);
        ctx.transform(1 - 2 * F.nx * F.nx, -2 * F.nx * F.ny, -2 * F.nx * F.ny, 1 - 2 * F.ny * F.ny, k * F.nx, k * F.ny);
        ctx.drawImage(show, 0, 0, W, H);
        ctx.restore();
      }
      const span2 = Math.max(4, F.d);
      const g = ctx.createLinearGradient(F.mx, F.my, F.mx - F.nx * span2, F.my - F.ny * span2);
      const hl = Math.min(0.2, 2.5 / span2);
      g.addColorStop(0, `rgba(255,255,255,${(0.6 * Math.min(1, lift * 3)).toFixed(3)})`);
      g.addColorStop(hl, `rgba(${SHADE},0.2)`);
      g.addColorStop(Math.min(0.9, hl + 0.14), `rgba(${SHADE},0.1)`);
      g.addColorStop(1, `rgba(${SHADE},0.01)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      ctx.strokeStyle = `rgba(${SHADE},0.14)`;
      ctx.lineWidth = 1;
      poly(ctx, flapP, nc);
      ctx.stroke();
    }
  }

  // ---- 音：めくるときの風の音、色が見えてくるあいだにドレミファソラシド（赤の色が見えた時からピンクが見えた時まで、等しい間で）、最後に鐘
  const notes: Note[] = [{ t: TURN1[0] + 40, v: 0.45, kind: "swish" }];
  const seen = [0, 7].map((i) => {
    const b = blobs[i];
    for (let t = PEEK[0]; t <= TURN1[1]; t += 10) {
      fold(turn1E(t), false);
      if (F.on && (b.x - F.mx) * F.nx + (b.y - F.my) * F.ny > 0) return t;
    }
    return TURN1[1];
  });
  for (let i = 0; i < 8; i++) notes.push({ t: Math.round(seen[0] + ((seen[1] - seen[0]) * i) / 7), n: SCALE[i], v: 0.42, kind: "box" });
  notes.push({ t: TURN2[0] + 40, v: 0.4, kind: "swish" });
  notes.push({ t: TURN2[1] - 380, n: 0, v: 0.34, kind: "bell" }, { t: TURN2[1] - 250, n: 7, v: 0.3, kind: "bell" }, { t: TURN2[1] - 120, n: 12, v: 0.36, kind: "bell" });

  function turn1E(t: number) {
    return peekE * smooth(span(t, PEEK[0], PEEK[1])) + (1 - peekE) * easeInOut(span(t, TURN1[0], TURN1[1]));
  }

  return {
    end: END,
    notes,
    // カードの見本：白紙のページが半分ほどめくれて、下の水彩のページが見えているところ
    preview: TURN1[0] + (TURN1[1] - TURN1[0]) * 0.58,
    // 終わったら、水彩のページの大きな絵のメモリを返す（v0.32.2）
    dispose() {
      page2.width = 0;
      page2.height = 0;
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      now = t;
      if (t < TURN1[1]) {
        fold(turn1E(t), false);
        if (!F.on) page1(ctx);
        else turning(ctx, page1, page2Front, null);
      } else if (t < TURN2[0]) {
        page2Front(ctx);
      } else if (t < TURN2[1]) {
        fold(easeInOut(span(t, TURN2[0], TURN2[1])), top2);
        if (!F.on) page2Front(ctx);
        else turning(ctx, page2Front, null, page2);
      }
    },
  };
};
