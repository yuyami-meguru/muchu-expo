/*
 * おまけの演出「かげえ」：画面いっぱいの白紙のうしろに、ぽっとあかりがついて、あたたかい光のしょうじになる（木のわくと、うすい組子）。
 * しろのかげが、てくてく歩いてきて、手をふって、ぴょんと下へ（顔の目と口は、光がすけるあな）。
 * つぎは、しろの手のかげえ：犬（口をあけて、ワン・ワン）→ うさぎ（耳がぴょこぴょこ、ぴょんぴょん）→ 鳥（両手のつばさで、ぱたぱた）。
 * 鳥は手からはなれて、しょうじの上をぱたぱた飛んでいき、紙にとどくと、8 色の紙の鳥になって飛び出す（赤＝ド … ピンク＝高いド）。
 * しょうじは、まん中から光にとけるように消えて、下のページが見える。
 * v0.47.0（2026-12-05 ユーザー「17 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。120〜780：うしろにあかりがついて、あたたかい光のしょうじに（わくと組子も、すっと出る）
 * - 520〜1150：しろのかげが、左から歩いてくる。1150〜1480：手をふる。1480〜1780：ぴょんととんで、下のわくのうしろへ
 * - 1720〜2900：犬（下から手が上がってくる。きょろきょろ。2160・2480 にワン）。2860〜4040：うさぎ（耳がぴょこぴょこ・ぴょん・ぴょん・耳がぺたん）
 * - 4000〜：鳥（両手が上がって、つばさが、ぱたぱた）。4700〜5500：手からはなれて、しょうじの上を飛ぶ（紙に近づくほど、かげは小さく）
 * - 5500：紙にとどいて、ぱっと光の輪。8 色の紙の鳥が、1 羽ずつ飛び出す（ドレミファソラシド）。5850〜6750：しょうじが、まん中から消える。6800 で終わり
 *
 * 作り：
 * - しょうじ（あたたかい光・和紙のすじ・うすい組子）は、はじめに 1 まい描いておく（画面 1 まい分まで。にじんでいてよいので、細かさは CSS の点まで）。
 *   木のわくは、毎こま四角で描く（くっきり）
 * - かげえは、毎こま、小さなキャンバス（画面の 0.4 倍）に、まる・だ円・曲線の形を重ねてぬって、画面の大きさに広げて置く
 *   （広げるときにぼけるので、かげのふちが、やわらかい。目のあなは、あとから切りぬく）。ぼかしの filter・shadowBlur は使わない
 * - しょうじが消えるときは、まん中から輪の形に、destination-out で消す。もう消えた所には、はじめから描かない（clip）
 * - しろのかげは、しろのドット絵を、かげの色 1 色で描いておいたもの。紙の鳥は、毎こま 3 つの三角（体・はね 2 まい）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、紙のすじ・紙の鳥の飛ぶ向きが少し変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hexRgb, lerp, rng, SCALE, smooth, span } from "./util";

const END = 6800;
const LIGHT: [number, number] = [120, 780]; // あかりがつく
const WALK: [number, number] = [520, 1150]; // しろのかげが歩いてくる
const WAVE: [number, number] = [1150, 1480]; // 手をふる
const LEAP: [number, number] = [1480, 1780]; // ぴょんと、下へ
const DOG: [number, number] = [1720, 2900]; // 犬
const BARKS = [2160, 2480];
const RABBIT: [number, number] = [2860, 4040]; // うさぎ
const HOPS = [3260, 3560];
const FLOP = 3720; // 耳が、ぺたん
const BIRD0 = 4000; // 鳥（両手が上がる）
const TAKE = 4700; // 手からはなれる
const BURST = 5500; // 紙にとどいて、8 色の鳥に
const PB_LEN = 900; // 紙の鳥が飛んでいる長さ
const PB_GAP = 40; // 1 羽ずつのおくれ
const FADE: [number, number] = [5850, 6750]; // しょうじが、まん中から消える
const RISE = 280; // 手が下から上がってくる長さ
const SINK = 260; // 手が下がっていく長さ
const TAU = Math.PI * 2;
const INK = "#1f2547";
const SHADE = "#2f2a38"; // かげの色

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
/* しろのドット絵（kazaguruma.ts などと同じ形。かげにするので、色は 1 色） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** 0・1 歩く・2 立つ・3・4 手をふる（ばんざい）・5 とぶ */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...YAY_A, ...LEGS],
  [...HEAD, ...YAY_B, ...LEGS],
  [...HEAD, ...JUMP],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** 1 マス k 点のドット絵（かげなので、点のある所は全部 1 色。顔の中の線＝目・口は、あなにして、光がすける） */
function bakeShade(rows: Rows, k: number, color: string) {
  const c = canvas(Math.max(...rows.map((r) => r.length)) * k, rows.length * k);
  const x = c.getContext("2d");
  if (!x) return c;
  x.fillStyle = color;
  const inner = (ch: string | undefined) => !!ch && "wP".includes(ch);
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === ".") continue;
      if (row[i] === "k" && inner(row[i - 1]) && (inner(row[i + 1]) || row[i + 1] === "k") && j > 4) continue;
      x.fillRect(i * k, j * k, k, k);
    }
  });
  return c;
}
/** 2 色を混ぜて #rrggbb に */
const mixH = (a: string, b: string, t: number) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${[0, 1, 2].map((i) => Math.round(lerp(x[i], y[i], clamp01(t)) * 255).toString(16).padStart(2, "0")).join("")}`;
};
/** 4 つの角の光 */
function twinkle(ctx: Ctx, x: number, y: number, r: number) {
  if (r < 0.4) return;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}
/** だ円をぬる（向き a。いつも同じまわり方） */
const oval = (x: Ctx, cx: number, cy: number, rx: number, ry: number, a = 0) => {
  x.beginPath();
  x.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), a, 0, TAU);
  x.fill();
};
/** 指のような、はしの丸い棒 */
const finger = (x: Ctx, x0: number, y0: number, x1: number, y1: number, w: number) => {
  x.lineWidth = w;
  x.beginPath();
  x.moveTo(x0, y0);
  x.lineTo(x1, y1);
  x.stroke();
};
/** 下から来る腕（手首 (x0, y0)・はば w → 画面の下 B まで。少し曲がる） */
const arm = (x: Ctx, x0: number, y0: number, w: number, lean: number, B: number) => {
  x.beginPath();
  x.moveTo(x0 - w / 2, y0);
  x.quadraticCurveTo(x0 - w * 0.62 + lean * 0.5, (y0 + B) / 2, x0 - w * 0.7 + lean, B);
  x.lineTo(x0 + w * 0.7 + lean, B);
  x.quadraticCurveTo(x0 + w * 0.62 + lean * 0.5, (y0 + B) / 2, x0 + w / 2, y0);
  x.closePath();
  x.fill();
};

/** 紙の鳥：飛びはじめる時刻・向き・曲がり・速さ・ゆれ */
type PBird = { k: number; t0: number; a: number; turn: number; sp: number; ph: number; ox: number; oy: number };

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 83) * 6421 + 557);
  const tall = H >= W * 1.05;

  // ── 1. しょうじ（はじめに 1 まい）──
  const FT = Math.max(mini ? 3 : 5, S * 0.024); // わくの太さ
  const pq = mini ? dpr : Math.min(1, Math.sqrt(1.3e6 / (W * H)));
  const SCREEN = canvas(W * pq, H * pq);
  const LX = W / 2; // あかりの場所（しょうじのうしろ）
  const LY = H * (tall ? 0.56 : 0.58);
  {
    const x = SCREEN.getContext("2d");
    if (x) {
      x.scale(SCREEN.width / W, SCREEN.height / H);
      const g = x.createRadialGradient(LX, LY, 0, LX, LY, Math.hypot(W, H) * 0.62);
      g.addColorStop(0, "#fff8e6");
      g.addColorStop(0.42, "#fdeac4");
      g.addColorStop(1, "#eec58c");
      x.fillStyle = g;
      x.fillRect(0, 0, W, H);
      // 和紙のむら（大きく、うすく）
      for (let i = 0; i < (mini ? 3 : 10); i++) {
        const cx = W * R0();
        const cy = H * R0();
        const r = S * (0.15 + 0.25 * R0());
        const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
        const light = R0() < 0.55;
        rg.addColorStop(0, light ? "rgba(255,255,250,0.22)" : "rgba(214,160,96,0.1)");
        rg.addColorStop(1, light ? "rgba(255,255,250,0)" : "rgba(214,160,96,0)");
        x.fillStyle = rg;
        x.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      // 和紙のすじ（短い、ゆるい曲線）
      if (!mini) {
        x.lineCap = "round";
        const n = Math.round((W * H) / 5200);
        for (let i = 0; i < n; i++) {
          const cx = W * R0();
          const cy = H * R0();
          const len = S * (0.05 + 0.1 * R0());
          const a = TAU * R0();
          const b = (R0() - 0.5) * 1.2;
          x.beginPath();
          x.moveTo(cx, cy);
          x.bezierCurveTo(cx + Math.cos(a + b) * len * 0.35, cy + Math.sin(a + b) * len * 0.35, cx + Math.cos(a - b) * len * 0.7, cy + Math.sin(a - b) * len * 0.7, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
          x.strokeStyle = R0() < 0.65 ? "rgba(255,255,255,0.32)" : "rgba(190,130,70,0.09)";
          x.lineWidth = 0.5 + R0() * 0.6;
          x.stroke();
        }
      }
      // 組子（うすい木のかげ）
      const cols = tall ? 3 : Math.max(4, Math.round(W / (H / 2.6)));
      const cw = W / cols;
      const rows = Math.max(3, Math.round(H / (cw * 1.25)));
      const rh = H / rows;
      x.fillStyle = "rgba(122,78,36,0.2)";
      const bw = Math.max(1.2, S * 0.007);
      for (let i = 1; i < cols; i++) x.fillRect(i * cw - bw / 2, 0, bw, H);
      for (let j = 1; j < rows; j++) x.fillRect(0, j * rh - bw / 2, W, bw);
    }
  }
  const WOOD = "#5b3e27";
  const WOOD_HI = "#8a643f";
  /** 木のわく（a：こさ） */
  const frame = (ctx: Ctx, a: number) => {
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    ctx.fillStyle = WOOD;
    ctx.fillRect(0, 0, W, FT);
    ctx.fillRect(0, H - FT * 1.3, W, FT * 1.3);
    ctx.fillRect(0, 0, FT, H);
    ctx.fillRect(W - FT, 0, FT, H);
    ctx.fillStyle = WOOD_HI;
    const hl = Math.max(1, FT * 0.16);
    ctx.fillRect(FT, FT - hl, W - FT * 2, hl);
    ctx.fillRect(FT - hl, FT, hl, H - FT * 2.3);
    ctx.fillRect(W - FT, FT, hl, H - FT * 2.3);
    ctx.fillRect(FT, H - FT * 1.3, W - FT * 2, hl);
    ctx.globalAlpha = 1;
  };

  // ── 2. かげを描く、小さなキャンバス ──
  const q = mini ? 0.7 : 0.4;
  const SHC = canvas(W * q, H * q);
  const sx = SHC.getContext("2d");
  const qx = SHC.width / W;
  const qy = SHC.height / H;

  // かげえの大きさ（1 の大きさ U px）と、置く所
  const U = Math.min((W * 0.8) / 130, (H * (tall ? 0.36 : 0.46)) / 100);
  const FX = W / 2; // 手のかげの、まん中
  const HY = H * (tall ? 0.44 : 0.42); // 頭の高さ
  const BOT = (H - HY) / U + 12; // 頭から、画面の下までの長さ（1 の大きさで）

  /** 小さなキャンバスに、かげの形を置く準備（頭の所を 0、1 の大きさ U、向き flip） */
  const toFig = (ox: number, oy: number, k = 1, flip = 1, rot = 0) => {
    if (!sx) return;
    const c = Math.cos(rot) * U * k;
    const s = Math.sin(rot) * U * k;
    sx.setTransform(qx * c * flip, qy * s * flip, -qx * s, qy * c, qx * ox, qy * oy);
  };

  /** 犬（右を向く）。jaw：口のあき（0〜1）・ear：耳のぴくっ・tilt：首をかしげる・bark：ワンの線（0〜1） */
  const dog = (ox: number, oy: number, jaw: number, ear: number, tilt: number, bark: number, flip: number) => {
    if (!sx) return;
    toFig(ox, oy, 1, flip, 0);
    arm(sx, -6, 16, 36, -8, BOT + 20);
    toFig(ox, oy, 1, flip, tilt);
    oval(sx, 0, 0, 30, 26);
    oval(sx, 12, 8, 22, 15);
    // 耳 2 つ（親ゆび。三角で、先が少し丸い。向こうの耳は、少しうしろに）
    for (const [bx, by, sc] of [
      [-12, -16, 0.86],
      [-2, -20, 1],
    ]) {
      sx.save();
      sx.translate(bx, by);
      sx.rotate(-0.22 * ear * sc);
      sx.scale(sc, sc);
      sx.beginPath();
      sx.moveTo(-13, 4);
      sx.quadraticCurveTo(-12, -22, -4, -33);
      sx.quadraticCurveTo(0, -37, 3, -32);
      sx.quadraticCurveTo(10, -18, 14, 2);
      sx.closePath();
      sx.fill();
      sx.restore();
    }
    // おでこから、はなの先まで（上のあご。みじかめ）
    sx.beginPath();
    sx.moveTo(-4, -26);
    sx.quadraticCurveTo(18, -28, 26, -15);
    sx.lineTo(50, -11);
    sx.quadraticCurveTo(62, -10, 62, -1);
    sx.quadraticCurveTo(61, 6, 50, 6);
    sx.lineTo(14, 10);
    sx.closePath();
    sx.fill();
    oval(sx, 57, -6, 7.5, 7);
    // 下のあご（小ゆび）
    sx.save();
    sx.translate(16, 8);
    sx.rotate(0.55 * jaw);
    sx.beginPath();
    sx.moveTo(-8, -4);
    sx.quadraticCurveTo(18, -2, 34, 1);
    sx.quadraticCurveTo(42, 5, 35, 11);
    sx.quadraticCurveTo(16, 15, -8, 13);
    sx.closePath();
    sx.fill();
    sx.restore();
    // ワン（口の前の、3 本の線）
    if (bark > 0.05) {
      sx.lineCap = "round";
      for (let j = -1; j <= 1; j++) {
        const a = j * 0.42 + 0.1;
        const r0 = 74 + 6 * (1 - bark);
        finger(sx, Math.cos(a) * r0, 4 + Math.sin(a) * r0, Math.cos(a) * (r0 + 15 * bark), 4 + Math.sin(a) * (r0 + 15 * bark), 4.5);
      }
    }
    // 目のあな
    sx.globalCompositeOperation = "destination-out";
    oval(sx, 22, -11, 4.2, 3.8, -0.15);
    sx.globalCompositeOperation = "source-over";
  };
  /** うさぎ（右を向く）。wig：耳のゆれ・flop：耳がぺたん（0〜1）・nose：鼻のぴくぴく */
  const rabbit = (ox: number, oy: number, wig: number, flop: number, nose: number, flip: number) => {
    if (!sx) return;
    toFig(ox, oy, 1, flip, 0);
    arm(sx, -4, 16, 40, -8, BOT + 20);
    oval(sx, 0, 0, 30, 24);
    oval(sx, 22, 6, 16, 12.5);
    oval(sx, 36, 3 + nose, 4.5, 4.5);
    // 耳 2 本（人さしゆび・中ゆび）
    const ear = (bx: number, by: number, a: number, len: number, w: number) => {
      const dx = Math.sin(a);
      const dy = -Math.cos(a);
      oval(sx, bx + (dx * len) / 2, by + (dy * len) / 2, w / 2, len / 2, a);
    };
    ear(-6, -14, -0.16 + 0.12 * wig, 66, 15);
    // 前の耳は、ぺたんと前へたおれる
    ear(9, -14, 0.2 - 0.1 * wig + 1.05 * flop, 60 - 10 * flop, 14);
    sx.globalCompositeOperation = "destination-out";
    oval(sx, 13, -5, 3.8, 3.8);
    sx.globalCompositeOperation = "source-over";
  };
  /** 鳥を持つ、2 本の腕（手首で交わる） */
  const arms2 = (ox: number, oy: number) => {
    if (!sx) return;
    toFig(ox, oy, 1, 1, 0);
    sx.beginPath();
    sx.moveTo(-12, 6);
    sx.quadraticCurveTo(-30, (BOT + 6) / 2, -52, BOT + 20);
    sx.lineTo(-20, BOT + 20);
    sx.quadraticCurveTo(-8, (BOT + 6) / 2, 8, 8);
    sx.closePath();
    sx.fill();
    sx.beginPath();
    sx.moveTo(12, 6);
    sx.quadraticCurveTo(30, (BOT + 6) / 2, 52, BOT + 20);
    sx.lineTo(20, BOT + 20);
    sx.quadraticCurveTo(8, (BOT + 6) / 2, -8, 8);
    sx.closePath();
    sx.fill();
  };
  /** 鳥（右を向く。両手のつばさ）。flap：つばさの上下（-1〜1）・k：大きさ */
  const bird = (ox: number, oy: number, flap: number, k: number, flip: number, rot: number) => {
    if (!sx) return;
    toFig(ox, oy, k, flip, rot);
    oval(sx, 0, 0, 17, 12);
    // つばさ（4 本の指。つけねで回して、ぱたぱた）
    sx.lineCap = "round";
    sx.strokeStyle = SHADE;
    for (const s of [-1, 1]) {
      sx.save();
      sx.translate(s * 9, -3);
      sx.rotate(-s * 0.62 * flap);
      for (let j = 0; j < 4; j++) {
        const a = -0.28 + j * 0.2;
        const len = [56, 62, 58, 48][j];
        finger(sx, 0, 0, s * Math.cos(a) * len, Math.sin(a) * len, 10);
      }
      sx.restore();
    }
    // 首と頭（親ゆび 2 本）・くちばし
    finger(sx, 2, -6, 8, -22, 11);
    oval(sx, 11, -28, 9.5, 8.5);
    sx.beginPath();
    sx.moveTo(17, -32);
    sx.lineTo(33, -27);
    sx.lineTo(17, -23);
    sx.closePath();
    sx.fill();
    sx.globalCompositeOperation = "destination-out";
    oval(sx, 13, -30, 2.6, 2.6);
    sx.globalCompositeOperation = "source-over";
  };

  // ── 3. しろのかげ（ドット絵を 1 色で）──
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.018 : 0.0155) * dpr));
  const CELL = cellPx / dpr;
  const SHADOWS = POSES.map((r) => bakeShade(r, cellPx, SHADE));
  const GY = H - FT * 1.3; // しろが立つ所（下のわくの上）
  const shiro = (ctx: Ctx, k: number, x: number, y: number, flip = 1, sc = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip * sc, sc);
    ctx.drawImage(SHADOWS[k], -9 * CELL, -19 * CELL, 18 * CELL, 19 * CELL);
    ctx.restore();
  };

  // ── 4. 鳥が飛ぶ道と、紙の鳥 ──
  const P0x = FX;
  const P0y = HY + 10 * U;
  const P3x = W * 0.5;
  const P3y = H * (tall ? 0.34 : 0.36);
  const bez = (a: number, b: number, c: number, d: number, s: number) => {
    const m = 1 - s;
    return m * m * m * a + 3 * m * m * s * b + 3 * m * s * s * c + s * s * s * d;
  };
  const flyAt = (u: number): [number, number] => [bez(P0x, W * 0.84, W * 0.76, P3x, u), bez(P0y, H * 0.4, H * 0.05, P3y, u)];
  const PBS: PBird[] = [];
  for (let k = 0; k < 8; k++) {
    // 左から右へ、上の半分より少し広く（赤が左、ピンクが右）
    const a = Math.PI * 0.9 + ((k + 0.5) / 8) * Math.PI * 1.2 + (R0() - 0.5) * 0.1;
    PBS.push({ k, t0: BURST + 40 + k * PB_GAP, a, turn: (R0() - 0.5) * 0.9, sp: 0.85 + 0.3 * R0(), ph: TAU * R0(), ox: (R0() - 0.5) * S * 0.04, oy: (R0() - 0.5) * S * 0.04 });
  }
  const PBR = S * (mini ? 0.11 : 0.095); // 紙の鳥の大きさ
  const LIGHTC = dyes.map((d) => mixH(d, "#ffffff", 0.38));
  const DARKC = dyes.map((d) => mixH(d, INK, 0.22));
  /** 紙の鳥（右を向いた形を、向き a へ）。flap：はねの上下 */
  const paperBird = (ctx: Ctx, k: number, x: number, y: number, a: number, sc: number, flap: number, al: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    if (Math.cos(a) < 0) ctx.scale(1, -1); // 左へ飛ぶときも、背中が上
    ctx.scale(sc * PBR, sc * PBR);
    ctx.globalAlpha = al;
    ctx.lineJoin = "round";
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = "rgba(31,37,71,0.55)";
    // 向こうのはね
    ctx.beginPath();
    ctx.moveTo(-0.05, -0.08);
    ctx.lineTo(-0.5, -0.1 - 0.8 * flap);
    ctx.lineTo(0.32, -0.1 - 0.4 * flap);
    ctx.closePath();
    ctx.fillStyle = DARKC[k];
    ctx.fill();
    ctx.stroke();
    // 体（しっぽ・せなか・頭・くちばし）
    ctx.beginPath();
    ctx.moveTo(-1, -0.18);
    ctx.lineTo(-0.2, -0.12);
    ctx.lineTo(0.55, -0.16);
    ctx.lineTo(0.85, -0.04);
    ctx.lineTo(0.55, 0.06);
    ctx.lineTo(-0.15, 0.17);
    ctx.closePath();
    ctx.fillStyle = dyes[k];
    ctx.fill();
    ctx.stroke();
    // 手前のはね
    ctx.beginPath();
    ctx.moveTo(0.02, -0.06);
    ctx.lineTo(-0.42, -0.08 - 0.95 * flap);
    ctx.lineTo(0.38, -0.08 - 0.5 * flap);
    ctx.closePath();
    ctx.fillStyle = LIGHTC[k];
    ctx.fill();
    ctx.stroke();
    // 目
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0.6, -0.07, 0.045, 0, TAU);
    ctx.fill();
    ctx.restore();
  };

  // ── 5. 音 ──
  const notes: Note[] = [];
  notes.push({ t: LIGHT[0] + 80, n: 12, kind: "bell", v: 0.3 });
  notes.push({ t: LIGHT[0] + 200, n: 19, kind: "chip", v: 0.12 });
  for (let t = WALK[0] + 60; t < WALK[1]; t += 160) notes.push({ t, n: (t / 160) % 2 < 1 ? 7 : 4, kind: "pluck", v: 0.16 });
  notes.push({ t: WAVE[0] + 20, n: 12, kind: "pluck", v: 0.26 });
  notes.push({ t: LEAP[0], kind: "swish", v: 0.3 });
  notes.push({ t: DOG[0] + 40, kind: "swish", v: 0.16 });
  BARKS.forEach((b, i) => {
    notes.push({ t: b, n: i ? -3 : 0, kind: "pop", v: 0.5 });
    notes.push({ t: b + 90, n: i ? -5 : -3, kind: "pop", v: 0.32 });
  });
  notes.push({ t: RABBIT[0] + 40, kind: "swish", v: 0.16 });
  HOPS.forEach((h, i) => notes.push({ t: h, n: 12 + i * 4, kind: "pluck", v: 0.3 }));
  notes.push({ t: FLOP, n: 7, kind: "chip", v: 0.16 });
  notes.push({ t: BIRD0 + 40, kind: "swish", v: 0.16 });
  [4320, 4520, 4720, 4880, 5040, 5200].forEach((t) => notes.push({ t, kind: "swish", v: 0.12 }));
  notes.push({ t: TAKE, n: 19, kind: "bell", v: 0.22 });
  notes.push({ t: BURST, n: 24, kind: "bell", v: 0.34 });
  for (const b of PBS) notes.push({ t: b.t0, n: SCALE[b.k], kind: "box", v: 0.4 });
  notes.push({ t: FADE[0] + 300, kind: "swish", v: 0.3 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: FADE[0] + 520 + i * 60, n: n + 12, kind: "box", v: 0.26 }));

  /** 手が下から上がって、下がっていく（0：見えない所 〜 1：いつもの所） */
  const upDown = (t: number, a: number, b: number) => easeOut(span(t, a, a + RISE), 2.2) * (1 - easeInOut(span(t, b - SINK, b)));
  const HIDE = (H - HY) + 40 * U; // 見えない所まで下げる長さ
  const FR = Math.hypot(Math.max(P3x, W - P3x), Math.max(P3y, H - P3y)); // 消えるまでの半径

  return {
    end: END,
    // カードの見本：犬が「ワン」と口をあけたところ
    preview: BARKS[0] + 140,
    notes,
    dispose() {
      for (const c of [SCREEN, SHC, ...SHADOWS]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= LIGHT[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.imageSmoothingEnabled = true;

      // しょうじが消えるとき：まん中の、もうすっかり消えた所には、はじめから描かない（重さを減らす）
      const fd = span(t, FADE[0], FADE[1]);
      // 消え方：まん中からの道のり d の所は、(fr + FF - d) / FF だけ消える（FF：ぼかしのはば。大きくして、穴のふちが目立たないように）
      const FF = Math.max(S * 0.3, FR * 0.55);
      const fr = lerp(-FF, FR + 2, easeInOut(fd));
      const rIn = fr - 2;
      const gone = rIn > FR + 2;
      const clipped = !gone && rIn > 4;
      if (clipped) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.moveTo(P3x + rIn, P3y);
        ctx.arc(P3x, P3y, rIn, 0, TAU, true);
        ctx.clip("evenodd");
      }
      if (!gone) {
        // ── しょうじ（白紙 → あかりがつく）──
        const lit = smooth(span(t, LIGHT[0], LIGHT[1]));
        if (lit < 1) {
          ctx.fillStyle = env.paper;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.globalAlpha = lit;
        ctx.drawImage(SCREEN, 0, 0, W, H);
        ctx.globalAlpha = 1;
        // ぽっと、あかりがつく（少しだけ明るく）
        const pop = Math.sin(Math.PI * span(t, LIGHT[0] + 120, LIGHT[1] + 240));
        if (pop > 0.01) {
          const r = Math.hypot(W, H) * 0.45;
          const g = ctx.createRadialGradient(LX, LY, 0, LX, LY, r);
          g.addColorStop(0, `rgba(255,252,236,${(0.55 * pop).toFixed(3)})`);
          g.addColorStop(1, "rgba(255,252,236,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
        }

        // ── かげ（小さなキャンバスに描いて、広げて置く）──
        let shadow = false;
        let birdA = 1; // 紙にとどく前に、すっとうすく
        if (sx) {
          sx.setTransform(1, 0, 0, 1, 0, 0);
          sx.clearRect(0, 0, SHC.width, SHC.height);
          sx.beginPath();
          sx.globalCompositeOperation = "source-over";
          sx.fillStyle = SHADE;
          sx.strokeStyle = SHADE;
          // 犬
          if (t > DOG[0] && t < DOG[1]) {
            const v = upDown(t, DOG[0], DOG[1]);
            let jaw = 0;
            for (const b of BARKS) jaw = Math.max(jaw, Math.sin(Math.PI * clamp01((t - b + 30) / 230)));
            const look = Math.sin((t - DOG[0]) / 260) * 0.06;
            const ear = Math.max(0, Math.sin((t - DOG[0] - 300) / 90)) * (t > DOG[0] + 300 && t < DOG[0] + 600 ? 1 : 0);
            let bark = 0;
            for (const b of BARKS) bark = Math.max(bark, Math.sin(Math.PI * clamp01((t - b - 40) / 260)));
            dog(FX - 22 * U, HY + (1 - v) * HIDE, jaw, ear, look - jaw * 0.08, bark, 1);
            shadow = true;
          }
          // うさぎ
          if (t > RABBIT[0] && t < RABBIT[1]) {
            const v = upDown(t, RABBIT[0], RABBIT[1]);
            let hop = 0;
            for (const h of HOPS) hop = Math.max(hop, Math.sin(Math.PI * clamp01((t - h + 120) / 300)));
            const wig = Math.sin((t - RABBIT[0]) / 95) * (1 - hop);
            const flop = smooth(span(t, FLOP, FLOP + 160)) * (1 - smooth(span(t, FLOP + 260, FLOP + 420)));
            const nose = Math.sin(t / 45) * 0.8;
            rabbit(FX - 8 * U, HY + 14 * U + (1 - v) * HIDE - hop * 14 * U, wig, flop, nose, 1);
            shadow = true;
          }
          // 鳥（両手 → はなれて飛ぶ）
          if (t > BIRD0 && t < BURST + 1) {
            const v = easeOut(span(t, BIRD0, BIRD0 + RISE), 2.2);
            const arms = (1 - easeInOut(span(t, TAKE, TAKE + 320))) * (t < TAKE + 320 ? 1 : 0);
            const fast = span(t, TAKE - 200, TAKE + 200);
            const flap = Math.sin((t - BIRD0) / lerp(110, 62, fast));
            if (t < TAKE) {
              arms2(P0x, P0y + (1 - v) * HIDE);
              bird(P0x, P0y + (1 - v) * HIDE, flap * (0.5 + 0.5 * v), 1, 1, 0);
            } else {
              const u = easeInOut(span(t, TAKE, BURST));
              const [bx, by] = flyAt(u);
              const [nx, ny] = flyAt(Math.min(1, u + 0.02));
              const dir = nx - bx;
              // 紙に近づくほど、かげは小さく
              const k = lerp(1, 0.5, easeOut(u, 1.6)) * (1 - 0.5 * smooth(span(t, BURST - 160, BURST)));
              const tiltA = Math.atan2(ny - by, Math.abs(dir) + 1e-6) * 0.5;
              if (arms > 0) arms2(P0x, P0y + (1 - arms) * HIDE);
              bird(bx, by, flap, k, dir >= 0 ? 1 : -1, tiltA);
              birdA = 1 - smooth(span(t, BURST - 140, BURST));
            }
            shadow = true;
          }
          sx.setTransform(1, 0, 0, 1, 0, 0);
        }
        if (shadow) {
          ctx.globalAlpha = 0.9 * birdA;
          ctx.drawImage(SHC, 0, 0, W, H);
          ctx.globalAlpha = 1;
        }

        // ── しろのかげ（歩いてくる・手をふる・ぴょんと下へ）──
        if (t > WALK[0] && t < LEAP[1]) {
          const tk = Math.floor(t / 130) % 2;
          if (t < WALK[1]) {
            const u = span(t, WALK[0], WALK[1]);
            shiro(ctx, tk, lerp(-10 * CELL, W * 0.5, u), GY - Math.abs(Math.sin(t / 65)) * CELL * 0.6, 1);
          } else if (t < LEAP[0]) {
            shiro(ctx, 3 + (Math.floor(t / 150) % 2), W * 0.5, GY, 1);
          } else {
            // ぴょんととんで、下へ（下のわくのうしろへ。つぎは、しろの手のかげえ）
            const u = span(t, LEAP[0], LEAP[1]);
            const g = (19 * CELL + (H - GY) + 6) / 0.3;
            shiro(ctx, 5, W * 0.5 + u * CELL * 6, GY - g * (0.7 * u - u * u), 1);
          }
        }

        // ── 木のわく ──
        frame(ctx, lit);

        // ── 紙にとどいたときの光・しょうじが消える ──
        const fl = span(t, BURST - 160, BURST + 520);
        if (fl > 0 && fl < 1) {
          const r = S * (0.1 + 0.5 * easeOut(fl, 2));
          const g = ctx.createRadialGradient(P3x, P3y, 0, P3x, P3y, r);
          const a = Math.sin(Math.PI * Math.min(1, fl * 1.3));
          g.addColorStop(0, `rgba(255,255,250,${a.toFixed(3)})`);
          g.addColorStop(0.35, `rgba(255,246,220,${(0.75 * a).toFixed(3)})`);
          g.addColorStop(1, "rgba(255,236,190,0)");
          ctx.fillStyle = g;
          ctx.fillRect(P3x - r, P3y - r, r * 2, r * 2);
          // 紙にとどいた所から、光の輪
          const u = span(t, BURST - 40, BURST + 520);
          if (u > 0) {
            ctx.strokeStyle = `rgba(255,252,240,${(0.85 * (1 - u)).toFixed(3)})`;
            ctx.lineWidth = Math.max(1, S * 0.014 * (1 - u));
            ctx.beginPath();
            ctx.arc(P3x, P3y, S * (0.05 + 0.32 * easeOut(u, 2)), 0, TAU);
            ctx.stroke();
          }
        }
        if (fd > 0) {
          // まん中から、光にとけるように消える（ふちは、あたたかく光る）
          const F = FF;
          const r = fr;
          const R1 = Math.max(1, r + F);
          const g = ctx.createRadialGradient(P3x, P3y, 0, P3x, P3y, R1);
          if (r > 0) {
            g.addColorStop(0, "rgba(0,0,0,1)");
            g.addColorStop(r / R1, "rgba(0,0,0,1)");
          } else g.addColorStop(0, `rgba(0,0,0,${clamp01(R1 / F).toFixed(3)})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          // 消す・光らせるのは、輪のある四角の中だけ（外は、まだ消えていない）
          const bx0 = Math.max(0, P3x - R1);
          const by0 = Math.max(0, P3y - R1);
          const bw = Math.min(W, P3x + R1) - bx0;
          const bh = Math.min(H, P3y + R1) - by0;
          ctx.globalCompositeOperation = "destination-out";
          ctx.fillStyle = g;
          ctx.fillRect(bx0, by0, bw, bh);
          ctx.globalCompositeOperation = "source-over";
          if (fd < 0.92) {
            const g2 = ctx.createRadialGradient(P3x, P3y, Math.max(0, r - F * 0.2), P3x, P3y, R1);
            const a = 0.5 * (1 - fd);
            g2.addColorStop(0, "rgba(255,240,200,0)");
            g2.addColorStop(0.35, `rgba(255,240,200,${a.toFixed(3)})`);
            g2.addColorStop(1, "rgba(255,240,200,0)");
            ctx.globalCompositeOperation = "source-atop";
            ctx.fillStyle = g2;
            ctx.fillRect(bx0, by0, bw, bh);
            ctx.globalCompositeOperation = "source-over";
          }
        }
      }
      if (clipped) ctx.restore();

      // ── 8 色の紙の鳥 ──
      if (t > BURST) {
        for (const b of PBS) {
          const e = (t - b.t0) / PB_LEN;
          if (e <= 0 || e >= 1) continue;
          // はじめはゆっくり、だんだん速く。少しずつ曲がる
          const d = S * 0.06 + Math.hypot(W, H) * 0.56 * b.sp * (0.5 * e + 0.5 * e * e);
          const a = b.a + b.turn * e;
          const x = P3x + b.ox + Math.cos(b.a) * d * 0.55 + Math.cos(a) * d * 0.45;
          const y = P3y + b.oy + Math.sin(b.a) * d * 0.55 + Math.sin(a) * d * 0.45 + Math.sin(e * 9 + b.ph) * S * 0.01;
          const sc = lerp(0.85, 1.45, easeOut(Math.min(1, e * 1.4), 2));
          const flap = Math.sin((t - b.t0) / 70 + b.ph);
          const al = smooth(e / 0.05) * (1 - smooth((e - 0.78) / 0.22));
          paperBird(ctx, b.k, x, y, a, sc, flap, al);
        }
        ctx.globalAlpha = 1;
        // きらきら（飛び出したところ）
        if (!mini) {
          const u = span(t, BURST, BURST + 700);
          if (u > 0 && u < 1)
            for (let j = 0; j < 8; j++) {
              const a = (j / 8) * TAU + 0.3;
              const r = S * (0.06 + 0.22 * easeOut(u, 2));
              ctx.fillStyle = dyes[j];
              ctx.globalAlpha = 1 - u;
              twinkle(ctx, P3x + Math.cos(a) * r, P3y + Math.sin(a) * r, S * 0.018 * Math.sin(Math.PI * u) + 0.5);
            }
          ctx.globalAlpha = 1;
        }
      }
    },
  };
};
