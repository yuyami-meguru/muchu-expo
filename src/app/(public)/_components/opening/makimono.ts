/*
 * おまけの演出「まきもの」：画面いっぱいの白紙から、すーっと離れていくと、それは両はしに木の軸のある、長い巻きもの（絵巻）。
 * 左の軸から紙がくり出されて、8 色の山の絵が流れてくる。しろが、山のふもとを歩いていく（足あとも、その山の色に）。
 * 風がふいて、紙がひらひら波うつ。すると、両はしの軸が、くるくる紙を巻きはじめる。
 * しろは、おどろいて絵の中からぴょんと飛び出す。2 つの軸が出会うと、青い表紙がくるりと巻きついて 1 本の巻きものに。
 * 赤いひもが、くるくる回って、ちょうちょ結び。1 回はねて、ごろごろ転がっていく（しろは、あわててにげる）。
 * v0.43.0（2026-12-02 ユーザー「13 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。160〜1000：すーっと離れて、まん中の横長の紙になる（ふちの金の線と、両はしの軸が見えてくる）
 * - 700〜1340：しろが、右の軸のかげから歩いてくる。820〜2450：左の軸から紙がくり出されて、絵が右へ流れていく
 *   （絵巻なので、右から左へ。赤い山＝ド … ピンクの山＝高いド。しろは、その場で歩きつづける）
 * - 2360〜3320：風。紙が波うって、8 色の花びらが飛ぶ（しろは目をつぶって、ふんばる）
 * - 3320：しろが「！」。3340〜4330：両はしの軸が、まん中へ巻いていく（はじめ速く、だんだんゆっくり）。
 *   3680〜4300：しろが、宙返りして絵の外へ
 * - 4330〜4740：2 つの軸が出会う（トン）。右の軸の紙が左の軸へうつって、青い表紙が巻きつき、1 本になる（紙ふだは「夢中万博」）
 * - 4720〜5200：表紙のふちの赤いひもが 2 回まわって、5160〜5420：ちょうちょ結び
 * - 5500〜5880：ぽんと 1 回はねる（着くと、ほこり。しろが「！」）
 * - 5930〜6900：右へ転がっていく（表紙の模様・紙ふだ・リボンも、いっしょに回る）。しろは 5980〜6560 に、にげていく。7050 で終わり
 *
 * 作り：
 * - 絵（8 色の山・すやり霞・日・鳥・金の箔・8 色にうつろう地面）は、はじめに 1 まい描いておく（220 万点まで）。毎こまは、紙の所に置くだけ
 * - 風のあいだは、紙をたての細い帯に分けて、ななめにずらして置く（となりの帯とつながる）。かたむきで、明るさを変える
 * - 軸に巻いた紙（円い筒）：横に変わる光とかげ、上の切り口のだ円（紙の重なりの線）、上と下の木の軸。巻いた長さで太くなる。
 *   面の上のもの（金の箔・表紙の模様・紙ふだ・ひも・リボン）は、筒の角度で場所とはばを決める（裏へ回ると見えない）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。絵の木・霞・花は、種で少し変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, grainOver, hash, lerp, mixHex, rgba, rng, SCALE, smooth, span } from "./util";

const END = 7050;
const ZOOM: [number, number] = [160, 1000]; // 白紙から離れる
const COME: [number, number] = [700, 1340]; // しろが、右から歩いてくる
const FEED: [number, number] = [820, 2450]; // 紙がくり出される（絵が流れてくる）
const GUST: [number, number] = [2360, 3320]; // 風
const SHOCK = 3320; // しろが、おどろく
const CLOSE: [number, number] = [3340, 4330]; // 両はしから巻く
const LEAP: [number, number] = [3680, 4300]; // しろが、飛び出す
const MERGE: [number, number] = [4330, 4740]; // 2 つの軸が、1 本に
const CORD: [number, number] = [4720, 5200]; // ひもが回る
const BOW: [number, number] = [5160, 5420]; // ちょうちょ結び
const HOP: [number, number] = [5500, 5880]; // 1 回はねる
const OFF: [number, number] = [5930, 6900]; // 転がっていく
const RUN: [number, number] = [5980, 6560]; // しろが、にげる
const TAU = Math.PI * 2;
const INK = "#1f2547";
const GOLD = "#d8b25c";

type Rows = readonly string[];
/* しろのドット絵（secret-jump.tsx・parapara.ts と同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BLINK = ["....kwwwwkkwkkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
const JUMP = [...HEAD, ...TAIL_B, "...kkwwwwwkwwkwkk.", "...kkwwwwPwwwwPkk.", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** 0 立つ・1 歩く（足をひらく）・2 歩く（足をとじる）・3・4 目をつぶる（しっぽ 2 つ）・5 ジャンプ */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  [...HEAD, ...TAIL_A, ...BLINK, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...BLINK, ...BODY, ...LEGS],
  JUMP,
];
/** びっくり（！） */
const MARK: Rows = [".kkkk.", "krrrrk", "krrrrk", "krrrrk", "krrrrk", ".krrk.", ".krrk.", "..kk..", ".krrk.", ".krrk.", "..kk.."];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
const inkA = (a: number) => `rgba(31,37,71,${clamp01(a).toFixed(3)})`;

/** 1 マス k 点のドット絵 */
function bake(rows: Rows, k: number, pal: Record<string, string>) {
  const c = canvas(Math.max(...rows.map((r) => r.length)) * k, rows.length * k);
  const x = c.getContext("2d");
  if (!x) return c;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const f = pal[row[i]];
      if (!f) continue;
      x.fillStyle = f;
      x.fillRect(i * k, j * k, k, k);
    }
  });
  return c;
}

/** しろが歩く地面の高さ（紙の上から。u は紙の左からの長さ） */
const groundY = (u: number, bh: number) => bh * (0.845 + 0.012 * Math.sin((u / bh) * 2.3 + 0.6));

/**
 * 絵巻の絵（よこ aw・たて bh。q は細かさ）：8 色の山（右から、赤・オレンジ … ピンク）・すやり霞（たなびく雲）・日・鳥・
 * 8 色にうつろう地面・金の箔。右のはしは、白い紙にとけていく
 */
function paintArt(aw: number, bh: number, q: number, paper: string, dyes: readonly string[], seed: number, mini: boolean) {
  const c = canvas(aw * q, bh * q);
  const x = c.getContext("2d");
  if (!x) return c;
  x.scale(q, q);
  const R = rng(seed);
  x.lineCap = "round";
  x.lineJoin = "round";
  // 空：上は、うすい金色
  const sky = x.createLinearGradient(0, 0, 0, bh * 0.75);
  sky.addColorStop(0, "rgba(244,206,110,0.34)");
  sky.addColorStop(0.5, "rgba(250,226,170,0.14)");
  sky.addColorStop(1, "rgba(255,240,210,0)");
  x.fillStyle = sky;
  x.fillRect(0, 0, aw, bh);
  // 日
  x.fillStyle = mixHex(dyes[0], "#ff8a5a", 0.3);
  x.beginPath();
  x.arc(aw * 0.57, bh * 0.235, bh * 0.078, 0, TAU);
  x.fill();

  /** 山の形（なだらかな丸い山） */
  const hill = (uc: number, base: number, w: number, h: number, skew: number, two: number) => {
    const pts: number[] = [];
    const N = mini ? 14 : 30;
    const o = R() * 50;
    for (let i = 0; i <= N; i++) {
      const p = i / N;
      const d = Math.sin(Math.PI * p ** (1 + skew)) ** 0.9;
      const bump = two > 0 ? 1 - two * Math.exp(-(((p - 0.5) / 0.13) ** 2)) : 1;
      pts.push(uc + w * (p - 0.5), base - h * d * bump * (1 + 0.05 * (hash(i, Math.floor(o)) - 0.5)));
    }
    return pts;
  };
  const trace = (pts: number[], a: number, b: number, dy = 0) => {
    const n = pts.length / 2;
    const i0 = Math.max(0, Math.round(a * (n - 1)));
    const i1 = Math.min(n - 1, Math.round(b * (n - 1)));
    x.moveTo(pts[2 * i0], pts[2 * i0 + 1] + dy);
    for (let i = i0 + 1; i <= i1; i++) {
      const mx = (pts[2 * i - 2] + pts[2 * i]) / 2;
      const my = (pts[2 * i - 1] + pts[2 * i + 1]) / 2 + dy;
      x.quadraticCurveTo(pts[2 * i - 2], pts[2 * i - 1] + dy, mx, my);
    }
    x.lineTo(pts[2 * i1], pts[2 * i1 + 1] + dy);
  };
  // 遠くの山（うすい青）
  for (let i = 0; i < 5; i++) {
    const pts = hill(aw * (0.08 + i * 0.22 + 0.05 * R()), bh * 0.66, aw * (0.26 + 0.1 * R()), bh * (0.2 + 0.12 * R()), 0.1 * (R() - 0.5), 0);
    const g = x.createLinearGradient(0, bh * 0.36, 0, bh * 0.66);
    g.addColorStop(0, "rgba(122,160,210,0.34)");
    g.addColorStop(1, "rgba(122,160,210,0)");
    x.fillStyle = g;
    x.beginPath();
    trace(pts, 0, 1);
    x.closePath();
    x.fill();
  }
  // 8 色の山：うしろの列（高い）→ 手前の列
  for (const front of [0, 1]) {
    for (let i = 0; i < 8; i++) {
      if (i % 2 !== front) continue;
      const col = dyes[i];
      const uc = aw * (0.885 - i * 0.118);
      const base = bh * (front ? 0.83 : 0.77);
      const h = bh * (front ? 0.36 + 0.05 * R() : 0.46 + 0.07 * R());
      const w = aw * (front ? 0.235 : 0.265) * (0.92 + 0.16 * R());
      const pts = hill(uc, base, w, h, 0.22 * (R() - 0.5), R() < 0.35 ? 0.1 : 0);
      // うしろの山をかくす（下は、紙にとける）
      const hide = x.createLinearGradient(0, base - h, 0, base);
      hide.addColorStop(0, rgba(paper, 1));
      hide.addColorStop(0.6, rgba(paper, 0.9));
      hide.addColorStop(1, rgba(paper, 0.4));
      x.beginPath();
      trace(pts, 0, 1);
      x.closePath();
      x.fillStyle = hide;
      x.fill();
      // 色：頂きがこく、ふもとへうすく（ぼかし）
      const g = x.createLinearGradient(0, base - h * 1.02, 0, base);
      g.addColorStop(0, rgba(col, 0.96));
      g.addColorStop(0.32, rgba(col, 0.78));
      g.addColorStop(0.72, rgba(col, 0.36));
      g.addColorStop(1, rgba(col, 0.1));
      x.fillStyle = g;
      x.fill();
      if (mini) continue;
      x.save();
      x.clip();
      // 筆のあと（山はだの、頂きにそった線）
      for (let k = 1; k <= 3; k++) {
        x.beginPath();
        trace(pts, 0.1 + 0.07 * k, 0.9 - 0.06 * k, h * 0.11 * k);
        x.strokeStyle = rgba(k % 2 ? "#ffffff" : col, k % 2 ? 0.3 : 0.35);
        x.lineWidth = bh * (0.014 - 0.002 * k);
        x.stroke();
      }
      // にじみ（絵の具のたまり）
      for (let k = 0; k < 5; k++) {
        const bx = uc + (R() - 0.5) * w * 0.7;
        const by = base - h * (0.35 + 0.55 * R());
        const br = h * (0.1 + 0.16 * R());
        const b = x.createRadialGradient(bx, by, 0, bx, by, br);
        b.addColorStop(0, rgba(col, 0.3));
        b.addColorStop(1, rgba(col, 0));
        x.fillStyle = b;
        x.fillRect(bx - br, by - br, 2 * br, 2 * br);
      }
      x.restore();
      // 頂きの線
      x.beginPath();
      trace(pts, 0.04, 0.96);
      x.strokeStyle = mixHex(col, INK, 0.38);
      x.globalAlpha = 0.55;
      x.lineWidth = Math.max(0.8, bh * 0.0052);
      x.stroke();
      x.globalAlpha = 1;
      // 木（ふもとの、まるい木）
      const dark = mixHex(col, INK, 0.42);
      for (let k = 0; k < 6; k++) {
        const tx = uc + (R() - 0.5) * w * 0.62;
        const ty = base - h * (0.12 + 0.3 * R());
        const tr = bh * (0.012 + 0.009 * R());
        x.fillStyle = dark;
        x.globalAlpha = 0.75;
        x.fillRect(tx - tr * 0.12, ty, tr * 0.24, tr * 1.9);
        x.beginPath();
        x.ellipse(tx, ty, tr, tr * 1.15, 0, 0, TAU);
        x.fill();
        x.globalAlpha = 1;
      }
    }
  }
  // 地面（8 色に、うつろう）
  const gnd = x.createLinearGradient(0, 0, aw, 0);
  dyes.forEach((d, i) => gnd.addColorStop(clamp01(0.885 - i * 0.118), rgba(d, 0.46)));
  x.beginPath();
  x.moveTo(0, bh);
  for (let i = 0; i <= 40; i++) x.lineTo((aw * i) / 40, groundY((aw * i) / 40, bh));
  x.lineTo(aw, bh);
  x.closePath();
  x.fillStyle = rgba(paper, 0.82);
  x.fill();
  x.fillStyle = gnd;
  x.fill();
  if (!mini) {
    x.beginPath();
    for (let i = 0; i <= 60; i++) x.lineTo((aw * i) / 60, groundY((aw * i) / 60, bh));
    x.strokeStyle = rgba(INK, 0.28);
    x.lineWidth = Math.max(0.7, bh * 0.004);
    x.stroke();
    // 草と、小さな花
    for (let i = 0; i < Math.round((aw / bh) * 26); i++) {
      const u = R() * aw;
      const y = groundY(u, bh) + bh * (0.012 + 0.1 * R());
      if (i % 3) {
        x.beginPath();
        x.moveTo(u, y);
        x.lineTo(u - bh * 0.006, y - bh * 0.016);
        x.moveTo(u, y);
        x.lineTo(u + bh * 0.007, y - bh * 0.014);
        x.strokeStyle = "rgba(47,120,87,0.4)";
        x.lineWidth = Math.max(0.6, bh * 0.0032);
        x.stroke();
      } else {
        x.fillStyle = i % 2 ? "#ffffff" : dyes[Math.floor(R() * 8)];
        x.beginPath();
        x.arc(u, y, bh * (0.005 + 0.004 * R()), 0, TAU);
        x.fill();
      }
    }
  }
  // すやり霞（横に長い、丸いはしの雲。金のふち）
  const mist = (u: number, y: number, w: number, n: number) => {
    const bars: [number, number, number, number][] = [];
    for (let k = 0; k < n; k++) bars.push([u + w * (0.5 * R() - 0.25) + (k % 2) * w * 0.12, y + k * bh * 0.036, w * (0.75 + 0.4 * R()), bh * 0.05]);
    const path = () => {
      x.beginPath();
      for (const [bx, by, bw, hh] of bars) {
        x.moveTo(bx - bw / 2 + hh / 2, by - hh / 2);
        x.lineTo(bx + bw / 2 - hh / 2, by - hh / 2);
        x.arc(bx + bw / 2 - hh / 2, by, hh / 2, -Math.PI / 2, Math.PI / 2);
        x.lineTo(bx - bw / 2 + hh / 2, by + hh / 2);
        x.arc(bx - bw / 2 + hh / 2, by, hh / 2, Math.PI / 2, (3 * Math.PI) / 2);
        x.closePath();
      }
    };
    path();
    x.strokeStyle = rgba(GOLD, 0.75);
    x.lineWidth = Math.max(1, bh * 0.008);
    x.stroke();
    x.fillStyle = mixHex(paper, "#fff7e0", 0.6);
    x.fill();
  };
  mist(aw * 0.5, bh * 0.2, aw * 0.2, 2);
  mist(aw * 0.12, bh * 0.1, aw * 0.26, 3);
  mist(aw * 0.83, bh * 0.12, aw * 0.28, 3);
  mist(aw * 0.31, bh * 0.655, aw * 0.15, 2);
  mist(aw * 0.69, bh * 0.645, aw * 0.16, 2);
  if (!mini) {
    // 鳥
    x.strokeStyle = rgba(INK, 0.6);
    x.lineWidth = Math.max(0.9, bh * 0.0055);
    for (let i = 0; i < 4; i++) {
      const u = aw * 0.36 + i * bh * 0.075;
      const y = bh * (0.15 + 0.03 * (i % 2) + 0.012 * i);
      const r = bh * 0.022;
      x.beginPath();
      x.moveTo(u - r, y - r * 0.35);
      x.quadraticCurveTo(u - r * 0.4, y - r * 0.5, u, y + r * 0.2);
      x.quadraticCurveTo(u + r * 0.4, y - r * 0.5, u + r, y - r * 0.35);
      x.stroke();
    }
    // 金の箔
    for (let i = 0; i < Math.round((aw / bh) * 60); i++) {
      const u = R() * aw;
      const y = bh * (R() < 0.75 ? 0.05 + 0.28 * R() ** 1.4 : 0.9 + 0.06 * R());
      const s = bh * (0.003 + 0.007 * R() ** 2);
      x.globalAlpha = 0.35 + 0.4 * R();
      x.fillStyle = GOLD;
      x.save();
      x.translate(u, y);
      x.rotate(R() * 3);
      x.fillRect(-s, -s * 0.7, 2 * s, 1.4 * s);
      x.restore();
    }
    x.globalAlpha = 1;
  }
  // 右のはしは、白い紙にとける
  x.globalCompositeOperation = "destination-in";
  const m = x.createLinearGradient(aw * 0.9, 0, aw, 0);
  m.addColorStop(0, "rgba(0,0,0,1)");
  m.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = m;
  x.fillRect(0, 0, aw, bh);
  // 紙の色を、下に入れる
  x.globalCompositeOperation = "destination-over";
  x.fillStyle = paper;
  x.fillRect(0, 0, aw, bh);
  x.globalCompositeOperation = "source-over";
  // 紙のつぎ目
  if (!mini) {
    for (let u = aw * 0.21; u < aw * 0.95; u += bh * 1.05) {
      x.fillStyle = "rgba(120,96,50,0.12)";
      x.fillRect(u, 0, Math.max(0.6, bh * 0.003), bh);
    }
    grainOver(x, aw, bh, 0.55);
  }
  return c;
}

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const port = H >= W * 0.9;
  const S = Math.min(W, H);
  const sd = Math.abs(Math.round(env.seed));
  const R = rng((env.seed + 31) * 6101 + 97);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;

  // ── 1. 大きさと場所 ──
  const bh = mini ? H * 0.66 : port ? Math.min(H * 0.36, W * 0.74) : H * 0.5; // 紙のたて
  const CX = W / 2;
  const CY = H * (mini ? 0.5 : port ? 0.465 : 0.47);
  const Y0 = CY - bh / 2;
  const Y1 = CY + bh / 2;
  const RA = bh * 0.056; // 巻きものの半径（細いとき）
  const RB = bh * 0.075; // （太いとき）
  const RF = bh * 0.122; // 1 本になったとき
  const KW = bh * 0.03; // 軸の太さ（半分）
  const KH = bh * 0.075; // 軸の、紙から出ている長さ
  const HWO = Math.min(W / 2 - RB * 1.5 - 3, bh * 1.28); // ひらいているときの、まん中から軸まで
  const XL0 = CX - HWO;
  const XR0 = CX + HWO;
  const WIN = XR0 - XL0;
  const X1 = CX - Math.min(W * 0.09, bh * 0.25); // 1 本になる所
  const AW = WIN * 1.06; // 絵の長さ
  const Z0 = Math.max((2.04 * Math.max(CY, H - CY)) / bh, (W / 2 + 6) / (HWO - RB * 1.4)); // はじめの大きさ（紙が画面をおおう）
  const XE0 = Math.max(XL0, CX - W / 2 / Z0 - 14); // はじめの、絵の右のはし（画面の外）
  const DIST = AW * 0.99 - (XE0 - XL0); // くり出す長さ
  const cellPx = Math.max(1, Math.round(bh * 0.0118 * dpr));
  const CELL = cellPx / dpr; // しろの 1 マス
  const SH = 19; // しろの高さ（マス）
  const YF = Y1 + KH * 0.95; // 床（巻きものの下のはし）
  const XS = CX + WIN * 0.06; // しろが歩く所
  const XO = Math.min(W - 10 * CELL - 3, X1 + Math.max(RF + 13 * CELL, Math.min(W * 0.36, bh * 0.78))); // しろが飛び出して、立つ所

  // ── 2. 絵 ──
  const q = Math.min(dpr, Math.sqrt((mini ? 1.4e5 : 2.2e6) / (AW * bh)));
  const ART = paintArt(AW, bh, q, env.paper, dyes, sd * 613 + 41, mini);
  const pal: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6", r: dyes[0] };
  const SHIRO = POSES.map((p) => bake(p, cellPx, pal));
  const MARKC = bake(MARK, cellPx, pal);
  const RED = dyes[0];
  const RED_D = "#8f1c22";

  // リボン（ちょうちょ結び）。基準は、まん中のむすび目。bw は、はばの半分
  const bw = bh * 0.105;
  const BWP = 2.4 * bw + 4;
  const BHP = 2.3 * bw + 4;
  const BOWC = canvas(BWP * dpr, BHP * dpr);
  {
    const x = BOWC.getContext("2d");
    if (x) {
      x.scale(dpr, dpr);
      x.translate(BWP / 2, 2 + 0.7 * bw);
      x.lineJoin = "round";
      x.lineWidth = Math.max(0.8, bw * 0.08);
      x.strokeStyle = RED_D;
      // たれ
      for (const s of [-1, 1]) {
        x.beginPath();
        x.moveTo(-0.05 * bw * s, 0.02 * bw);
        x.quadraticCurveTo(-0.5 * bw * s, 0.5 * bw, -0.5 * bw * s, 1.35 * bw);
        x.lineTo(-0.35 * bw * s, 1.26 * bw);
        x.lineTo(-0.22 * bw * s, 1.42 * bw);
        x.quadraticCurveTo(-0.2 * bw * s, 0.6 * bw, 0.1 * bw * s, 0.08 * bw);
        x.closePath();
        x.fillStyle = mixHex(RED, RED_D, 0.15);
        x.fill();
        x.stroke();
      }
      // 輪
      for (const s of [-1, 1]) {
        x.beginPath();
        x.moveTo(0, 0);
        x.bezierCurveTo(0.35 * bw * s, -0.62 * bw, 1.18 * bw * s, -0.62 * bw, 1.1 * bw * s, -0.02 * bw);
        x.bezierCurveTo(1.12 * bw * s, 0.5 * bw, 0.4 * bw * s, 0.42 * bw, 0, 0);
        x.closePath();
        x.fillStyle = RED;
        x.fill();
        x.stroke();
        x.beginPath();
        x.ellipse(0.66 * bw * s, -0.06 * bw, 0.26 * bw, 0.15 * bw, -0.25 * s, 0, TAU);
        x.fillStyle = RED_D;
        x.globalAlpha = 0.75;
        x.fill();
        x.globalAlpha = 1;
        x.beginPath();
        x.ellipse(0.5 * bw * s, -0.33 * bw, 0.22 * bw, 0.05 * bw, -0.35 * s, 0, TAU);
        x.fillStyle = "rgba(255,255,255,0.4)";
        x.fill();
      }
      // むすび目
      x.beginPath();
      x.ellipse(0, 0.01 * bw, 0.2 * bw, 0.23 * bw, 0, 0, TAU);
      x.fillStyle = RED;
      x.fill();
      x.stroke();
    }
  }

  // 表紙の紙ふだ（題。たて書きの「夢中万博」）
  const SLW = bh * 0.088;
  const SLH = bh * 0.335;
  const SLIP = canvas(SLW * dpr, SLH * dpr);
  {
    const x = SLIP.getContext("2d");
    if (x) {
      x.scale(dpr, dpr);
      x.fillStyle = "#fdfbf3";
      x.fillRect(0, 0, SLW, SLH);
      x.strokeStyle = rgba(GOLD, 0.95);
      x.lineWidth = Math.max(0.8, bh * 0.005);
      x.strokeRect(bh * 0.008, bh * 0.008, SLW - bh * 0.016, SLH - bh * 0.016);
      if (!mini) {
        x.fillStyle = INK;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.font = `800 ${(bh * 0.066).toFixed(1)}px ${env.font}`;
        ["夢", "中", "万", "博"].forEach((ch, i) => x.fillText(ch, SLW / 2, SLH * (0.155 + i * 0.232)));
      }
    }
  }

  // ── 3. 動き（時刻の式）──
  /** 紙の u＝0 の、画面の x（紙がくり出されると、右へ） */
  const feedE = (t: number) => smooth(span(t, FEED[0], FEED[1]));
  const xP = (t: number) => XE0 - AW + DIST * feedE(t);
  const closeE = (t: number) => easeOut(span(t, CLOSE[0], CLOSE[1]), 2.4) - 0.02 * Math.sin(Math.PI * span(t, CLOSE[0] - 200, CLOSE[0] + 30));
  const rollL = (t: number) => {
    const f = feedE(t);
    const c = clamp01(closeE(t));
    const m = smooth(span(t, MERGE[0], MERGE[1]));
    return lerp(lerp(RB, RA * 1.1, f), bh * 0.1, c) + (RF - bh * 0.1) * m;
  };
  const rollR0 = (t: number) => lerp(lerp(RA * 0.9, RB * 0.95, feedE(t)), bh * 0.078, clamp01(closeE(t)));
  const mergeE = (t: number) => span(t, MERGE[0], MERGE[1]);
  const xL = (t: number) => lerp(XL0, X1, closeE(t));
  const XM = X1 + bh * 0.1 + bh * 0.078; // 出会う所（右の軸）
  const xR = (t: number) => lerp(XR0, XM, closeE(t)) - bh * 0.1 * easeInOut(mergeE(t));
  /** 巻きものの面の回り方（正＝手前の面が右へ） */
  const phL = (t: number) => -(DIST * feedE(t)) / (RB * 0.9) + (xL(t) - XL0) / (bh * 0.08) + 7.4 * easeOut(mergeE(t), 1.6);
  const phR = (t: number) => -(DIST * feedE(t)) / (RB * 0.9) - (XR0 - xR(t)) / (bh * 0.07) - 9 * easeOut(mergeE(t), 1.6);

  /** 風：窓の中の、左からの割合 xi の所の、紙の上下のずれ */
  const LAM = bh * 0.66;
  const wave = (xi: number, t: number) => {
    const v = span(t, GUST[0], GUST[1]);
    if (v <= 0 || v >= 1) return 0;
    const c = lerp(-0.3, 1.3, v);
    const d = (xi - c) / 0.34;
    const e = Math.exp(-d * d) * Math.min(1, Math.max(0, Math.sin(Math.PI * clamp01(xi)))) ** 0.6;
    return bh * 0.036 * e * Math.sin((TAU * (xi - c * 0.72) * WIN) / LAM);
  };

  // しろの足あと（歩いているあいだ、0.15 秒ごと。紙の u の位置）
  const shiroX = (t: number) => lerp(XR0 + 6 * CELL, XS, easeOut(span(t, COME[0], COME[1]), 1.7));
  const STEP = 150;
  const FOOT: { t: number; u: number; c: number; d: number }[] = [];
  for (let t = COME[0] + 60, k = 0; t < FEED[1] - 60; t += STEP, k++) {
    const u = shiroX(t) - xP(t) + (k % 2 ? 1.5 : -1.5) * CELL;
    if (u > AW * 0.97 || u < 0) continue;
    FOOT.push({ t, u, c: Math.max(0, Math.min(7, Math.round((0.885 - u / AW) / 0.118))), d: k % 2 });
  }
  // 風にのる花びら（8 色）
  const PETAL = Array.from({ length: mini ? 5 : 18 }, (_, i) => ({
    t0: GUST[0] - 60 + 620 * R(),
    d: 620 + 300 * R(),
    y: Y0 - bh * 0.08 + bh * 1.0 * R(),
    a: bh * (0.04 + 0.06 * R()),
    s: bh * (0.016 + 0.012 * R()) * (mini ? 1.6 : 1),
    f: 5 + 5 * R(),
    p: R() * TAU,
    c: i % 8,
  }));
  // 巻きものの、うら（紙の面）の金の箔と、表紙の模様
  const FLECK = Array.from({ length: mini ? 8 : 30 }, () => ({ a: R() * TAU, v: 0.04 + 0.92 * R(), s: bh * (0.006 + 0.009 * R()) }));

  // ── 4. 巻きもの（円い筒）を描く ──
  const E = 0.25; // 上から少し見おろす（だ円のつぶれ）
  const BACK = mixHex(env.paper, "#e2cfa0", 0.5);
  const shadeStops: [number, string, number][] = [
    [0, "#5c4522", 0.52],
    [0.08, "#6e5630", 0.3],
    [0.3, "#ffffff", 0.5],
    [0.46, "#ffffff", 0.08],
    [0.7, "#6e5630", 0.18],
    [0.92, "#5c4522", 0.46],
    [1, "#6e5630", 0.34],
  ];
  const BLUE = mixHex(dyes[5], INK, 0.12);
  const blueStops: [number, string, number][] = [
    [0, "#0d1330", 0.66],
    [0.08, "#141c48", 0.42],
    [0.3, "#ffffff", 0.36],
    [0.48, "#ffffff", 0.04],
    [0.72, "#141c48", 0.3],
    [0.92, "#0d1330", 0.62],
    [1, "#141c48", 0.5],
  ];
  const wood = (ctx: CanvasRenderingContext2D, x: number, w: number) => {
    const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
    g.addColorStop(0, "#7a4b22");
    g.addColorStop(0.28, "#e0a766");
    g.addColorStop(0.5, "#c98d4c");
    g.addColorStop(1, "#6b3f1a");
    return g;
  };
  /** 筒の形を、いまの道に入れる */
  const tube = (ctx: CanvasRenderingContext2D, x: number, r: number) => {
    const ry = r * E;
    ctx.beginPath();
    ctx.moveTo(x - r, Y0);
    ctx.lineTo(x - r, Y1);
    ctx.ellipse(x, Y1, r, ry, 0, Math.PI, 0, true);
    ctx.lineTo(x + r, Y0);
    ctx.ellipse(x, Y0, r, ry, 0, 0, Math.PI, true);
    ctx.closePath();
  };
  const shadeTube = (ctx: CanvasRenderingContext2D, x: number, r: number, base: string, stops: [number, string, number][]) => {
    ctx.fillStyle = base;
    ctx.fill();
    for (const lite of [false, true]) {
      const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
      for (const [o, c, a] of stops) g.addColorStop(o, rgba(c, (c === "#ffffff") === lite ? a : 0));
      ctx.fillStyle = g;
      ctx.fill();
    }
  };
  /**
   * 巻きもの 1 本。x：まん中、r：半径、ph：面の回り方、blue：青い表紙がどこまで回ったか（0〜1）、knob：軸の見え方（0〜1）
   */
  const drawRoll = (ctx: CanvasRenderingContext2D, x: number, r: number, ph: number, blue: number, knob: number) => {
    const ry = r * E;
    const kw = Math.min(KW, r * 0.62);
    // 下の軸
    if (knob > 0.02) {
      const kh = KH * knob;
      ctx.fillStyle = wood(ctx, x, kw);
      ctx.beginPath();
      ctx.moveTo(x - kw, Y1);
      ctx.lineTo(x - kw, Y1 + kh);
      ctx.ellipse(x, Y1 + kh, kw, kw * 0.5, 0, Math.PI, 0, true);
      ctx.lineTo(x + kw, Y1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(60,34,12,0.5)";
      ctx.lineWidth = Math.max(0.6, bh * 0.003);
      ctx.stroke();
    }
    // 筒（紙のうら）
    if (blue < 1) {
      tube(ctx, x, r);
      shadeTube(ctx, x, r, BACK, shadeStops);
      ctx.fillStyle = rgba(GOLD, 0.8);
      ctx.beginPath();
      for (const f of FLECK) {
        const a = f.a + ph;
        const c = Math.cos(a);
        if (c < 0.12) continue;
        ctx.rect(x + r * Math.sin(a) - (f.s * c) / 2, Y0 + bh * f.v - f.s / 2, f.s * c, f.s);
      }
      ctx.fill();
    }
    // 青い表紙（左から右へ、巻きついていく）
    if (blue > 0) {
      ctx.save();
      const xb = x + r * Math.sin(-Math.PI / 2 + Math.PI * clamp01(blue));
      if (blue < 1) {
        ctx.beginPath();
        ctx.rect(x - r - 2, Y0 - r, xb - x + r + 2, bh + 2 * r);
        ctx.clip();
      }
      tube(ctx, x, r);
      shadeTube(ctx, x, r, BLUE, blueStops);
      // 模様：ひし形（金）と、小さな点（8 色）。面といっしょに回る
      const nc = 8;
      const step = (TAU * r) / nc;
      const nr = Math.max(4, Math.round((bh * 0.82) / step));
      const gy = (bh * 0.82) / nr;
      const ds = step * 0.17;
      for (const kind of [0, 1]) {
        ctx.beginPath();
        for (let i = 0; i < nc; i++) {
          const a = ((i + kind * 0.5) / nc) * TAU + ph;
          const c = Math.cos(a);
          if (c < 0.1) continue;
          const px = x + r * Math.sin(a);
          const dip = ry * c; // 筒の丸みで、まん中ほど下がる
          for (let j = 0; j < nr; j++) {
            const py = Y0 + bh * 0.09 + gy * (j + 0.25 + 0.5 * kind) + dip * 0.9;
            if (py > Y1 - bh * 0.08) continue;
            const s = kind ? ds * 0.42 : ds;
            ctx.moveTo(px, py - s);
            ctx.lineTo(px + s * c, py);
            ctx.lineTo(px, py + s);
            ctx.lineTo(px - s * c, py);
            ctx.closePath();
          }
        }
        ctx.fillStyle = kind ? "rgba(255,255,255,0.75)" : rgba("#f0cd78", 0.85);
        ctx.fill();
      }
      // 上と下の、金の帯
      ctx.strokeStyle = rgba("#f0cd78", 0.9);
      ctx.lineWidth = Math.max(1, bh * 0.008);
      for (const v of [0.045, 0.07, 0.93, 0.955]) {
        ctx.beginPath();
        ctx.ellipse(x, Y0 + bh * v, r, ry, 0, 0.08, Math.PI - 0.08);
        ctx.stroke();
      }
      ctx.restore();
      if (blue < 1) {
        ctx.strokeStyle = "rgba(10,14,40,0.5)";
        ctx.lineWidth = Math.max(1, bh * 0.005);
        ctx.beginPath();
        ctx.moveTo(xb, Y0 + ry * 0.4);
        ctx.lineTo(xb, Y1 + ry * 0.4);
        ctx.stroke();
      }
    }
    // ふち
    tube(ctx, x, r);
    ctx.strokeStyle = "rgba(60,44,18,0.55)";
    ctx.lineWidth = Math.max(0.8, bh * 0.0036);
    ctx.stroke();
    // 上の切り口（紙の重なり：うずまきの線）
    ctx.beginPath();
    ctx.ellipse(x, Y0, r, ry, 0, 0, TAU);
    const cg = ctx.createLinearGradient(x - r, 0, x + r, 0);
    cg.addColorStop(0, mixHex(env.paper, "#b8975a", 0.5));
    cg.addColorStop(0.4, mixHex(env.paper, "#fff3d6", 0.6));
    cg.addColorStop(1, mixHex(env.paper, "#a88648", 0.55));
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = blue >= 1 ? mixHex(dyes[5], INK, 0.4) : "rgba(90,66,30,0.7)";
    ctx.lineWidth = Math.max(0.9, bh * (blue >= 1 ? 0.008 : 0.004));
    ctx.stroke();
    if (!mini) {
      const n = Math.max(2, Math.round((r - kw) / (bh * 0.012)));
      ctx.strokeStyle = "rgba(96,70,32,0.45)";
      ctx.lineWidth = Math.max(0.5, bh * 0.0024);
      ctx.beginPath();
      for (let i = 1; i < n; i++) {
        const rr = kw + ((r - kw) * i) / n;
        ctx.moveTo(x + rr, Y0);
        ctx.ellipse(x, Y0, rr, rr * E, 0, 0, TAU);
      }
      ctx.stroke();
    }
    // 上の軸
    if (knob > 0.02) {
      const kh = KH * knob;
      ctx.fillStyle = wood(ctx, x, kw);
      ctx.beginPath();
      ctx.moveTo(x - kw, Y0 - kh);
      ctx.lineTo(x - kw, Y0);
      ctx.ellipse(x, Y0, kw, kw * 0.45, 0, Math.PI, 0, true);
      ctx.lineTo(x + kw, Y0 - kh);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(60,34,12,0.5)";
      ctx.lineWidth = Math.max(0.6, bh * 0.003);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x, Y0 - kh, kw, kw * 0.45, 0, 0, TAU);
      ctx.fillStyle = "#ecc084";
      ctx.fill();
      ctx.stroke();
    }
  };

  /** 紙（左の軸と、右の軸のあいだ）を描く。lines：ふちの金の線のこさ */
  const drawPaper = (ctx: CanvasRenderingContext2D, t: number, xa: number, xb: number, lines: number) => {
    const T = ctx.getTransform();
    const p0 = xP(t);
    const win = t > GUST[0] && t < GUST[1];
    /** x0〜x1 の所（紙を動かしていない座標）を描く */
    const strip = (x0: number, x1: number, pad: number) => {
      const u0 = x0 - p0;
      const u1 = x1 - p0;
      ctx.fillStyle = env.paper;
      if (u1 > AW) ctx.fillRect(Math.max(x0, p0 + AW - 1), Y0, x1 + pad - Math.max(x0, p0 + AW - 1), bh);
      const a = Math.max(0, u0);
      const b = Math.min(AW, u1 + pad);
      if (b > a + 0.01) ctx.drawImage(ART, a * q, 0, (b - a) * q, bh * q, p0 + a, Y0, b - a, bh);
      // ふちの線
      if (lines > 0.01) {
        ctx.fillStyle = rgba(GOLD, 0.95 * lines);
        const lw = Math.max(1, bh * 0.009);
        ctx.fillRect(x0, Y0 + bh * 0.03, x1 - x0 + pad, lw);
        ctx.fillRect(x0, Y1 - bh * 0.03 - lw, x1 - x0 + pad, lw);
        ctx.fillStyle = rgba(INK, 0.5 * lines);
        ctx.fillRect(x0, Y0 + bh * 0.03 + lw * 1.8, x1 - x0 + pad, Math.max(0.6, lw * 0.35));
        ctx.fillRect(x0, Y1 - bh * 0.03 - lw * 2.15, x1 - x0 + pad, Math.max(0.6, lw * 0.35));
        ctx.fillStyle = inkA(0.26 * lines);
        ctx.fillRect(x0, Y0, x1 - x0 + pad, Math.max(0.7, bh * 0.003));
        ctx.fillRect(x0, Y1 - Math.max(0.7, bh * 0.003), x1 - x0 + pad, Math.max(0.7, bh * 0.003));
      }
    };
    if (!win) {
      strip(xa, xb, 0);
      return;
    }
    // 風：たての細い帯に分けて、ななめにずらしながら置く
    const N = mini ? 16 : port ? 42 : 68;
    let d0 = wave((xa - XL0) / WIN, t);
    for (let i = 0; i < N; i++) {
      const x0 = lerp(xa, xb, i / N);
      const x1 = lerp(xa, xb, (i + 1) / N);
      const d1 = wave((x1 - XL0) / WIN, t);
      const sl = (d1 - d0) / (x1 - x0);
      ctx.transform(1, sl, 0, 1, 0, d0 - sl * x0);
      strip(x0, x1, 0.7);
      const sh = clamp01(Math.abs(sl) * 0.9);
      if (sh > 0.01) {
        ctx.fillStyle = sl > 0 ? `rgba(60,50,80,${(0.36 * sh).toFixed(3)})` : `rgba(255,255,255,${(0.6 * sh).toFixed(3)})`;
        ctx.fillRect(x0, Y0, x1 - x0 + 0.4, bh);
      }
      ctx.setTransform(T);
      d0 = d1;
    }
  };

  /** しろを置く（足もとのまん中が (x, y)）。dir：1 右向き・-1 左向き */
  const putShiro = (ctx: CanvasRenderingContext2D, k: number, x: number, y: number, dir: number, rot = 0, sx = 1, sy = 1) => {
    const img = SHIRO[k];
    const w = 18 * CELL;
    const h = SH * CELL;
    ctx.save();
    ctx.translate(x, y);
    if (rot) {
      ctx.translate(0, -h * 0.45);
      ctx.rotate(rot);
      ctx.translate(0, h * 0.45);
    }
    ctx.scale(dir * sx, sy);
    ctx.drawImage(img, -9.5 * CELL, -h, w, h);
    ctx.restore();
  };

  // ── 5. ひも・表紙の紙ふだ・ちょうちょ結び ──
  const PH1 = phL(MERGE[1]);
  /** 青い表紙のふちの、面の上の角度（表紙が巻きつくにつれて、左から右へ） */
  const coverEdge = (t: number) => Math.PI / 2 + 0.35 - (PH1 - phL(t));
  const blueAt = (t: number) => (t <= MERGE[0] ? 0 : t >= MERGE[1] ? 1 : clamp01((coverEdge(t) + Math.PI / 2) / Math.PI));
  const CW = bh * 0.026; // ひもの太さ
  const A0 = 0.95; // ひもの付け根（面の上の角度）
  const A1 = TAU * 2; // 結び目（正面）まで、2 回まわす
  const cordE = (t: number) => easeInOut(span(t, CORD[0], CORD[1]));
  const strokeCord = (ctx: CanvasRenderingContext2D, x: number, r: number) => {
    ctx.lineCap = "round";
    ctx.strokeStyle = RED_D;
    ctx.lineWidth = CW + Math.max(1, bh * 0.006);
    ctx.stroke();
    const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
    g.addColorStop(0, RED_D);
    g.addColorStop(0.3, "#f2665c");
    g.addColorStop(0.55, RED);
    g.addColorStop(1, RED_D);
    ctx.strokeStyle = g;
    ctx.lineWidth = CW;
    ctx.stroke();
  };
  /** ひも。front：手前の分・そうでなければ、うしろの分 */
  const drawCord = (ctx: CanvasRenderingContext2D, x: number, r: number, t: number, front: boolean) => {
    // 付け根は表紙のふち。表紙が巻きつくにつれて、正面から右へ回ってくる
    const a0 = A0 - (t < MERGE[1] ? PH1 - phL(t) : 0);
    if (t < MERGE[0] + 200 || a0 < -0.2) return;
    const ry = r * E;
    const w = cordE(t);
    const a = a0 + (A1 - A0) * w;
    const rr = r * 1.015;
    const yk = (k: number) => CY + (k - 0.5) * CW * 0.92;
    if (front) {
      ctx.beginPath();
      for (let k = 0; k <= 2; k++) {
        const b0 = Math.max(a0, TAU * k - Math.PI / 2);
        const b1 = Math.min(a, TAU * k + Math.PI / 2);
        if (b1 <= b0) continue;
        const y = yk(Math.min(1, k));
        ctx.moveTo(x + rr * Math.sin(b0), y + ry * Math.cos(b0));
        ctx.ellipse(x, y, rr, ry, 0, Math.PI / 2 - b0, Math.PI / 2 - b1, true);
      }
      strokeCord(ctx, x, r);
    }
    // ゆるんだ先（回りながら、短くなる）
    if (w < 1) {
      const c = Math.cos(a);
      if (c >= 0 === front) {
        const grow = smooth(span(t, MERGE[1] - 130, CORD[0] + 80));
        const l = bh * (0.15 + 0.5 * (1 - w)) * grow;
        const k = Math.min(1, Math.floor((a + Math.PI / 2) / TAU));
        const px = x + rr * Math.sin(a);
        const py = yk(k) + ry * c;
        const dx = c;
        const dy = -E * Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(px, py);
        const wob = Math.sin(t / 70) * bh * 0.03;
        ctx.bezierCurveTo(px + dx * l * 0.4, py + dy * l * 0.4 - bh * 0.03, px + dx * l * 0.7, py + dy * l + bh * 0.1 + wob, px + dx * l, py + dy * l + bh * 0.06 - wob);
        strokeCord(ctx, x, r * 6);
      }
    }
  };
  /** 面の上の、角度 a の所に置くもの：紙ふだ（題） */
  const drawSlip = (ctx: CanvasRenderingContext2D, x: number, r: number, a: number) => {
    const c = Math.cos(a);
    if (c < 0.06) return;
    ctx.save();
    ctx.translate(x + r * Math.sin(a), Y0 + bh * 0.105 + r * E * c * 0.9);
    ctx.scale(c, 1);
    ctx.drawImage(SLIP, -SLW / 2, 0, SLW, SLH);
    // 丸みのかげ
    ctx.fillStyle = `rgba(20,24,60,${(0.4 * (1 - c)).toFixed(3)})`;
    ctx.fillRect(-SLW / 2, 0, SLW, SLH);
    ctx.restore();
  };
  const drawBow = (ctx: CanvasRenderingContext2D, x: number, r: number, a: number, s: number) => {
    const c = Math.cos(a);
    ctx.save();
    ctx.translate(x + r * 1.03 * Math.sin(a), CY + r * E * c);
    ctx.scale(s * Math.max(0.24, Math.abs(c)), s);
    ctx.drawImage(BOWC, -BWP / 2, -(2 + 0.7 * bw), BWP, BHP);
    ctx.restore();
  };

  // ── 6. 音 ──
  const notes: Note[] = [];
  notes.push({ t: ZOOM[0] + 60, kind: "swish", v: 0.24 });
  notes.push({ t: FEED[0] + 20, kind: "swish", v: 0.18 });
  // 山が出てくるたびに、ドレミファソラシド
  const HT: number[] = [];
  {
    let last = FEED[0] - 120;
    for (let i = 0; i < 8; i++) {
      let t = FEED[0] - 100;
      while (t < FEED[1] - 20 && xP(t) + AW * (0.885 - i * 0.118) < XL0 + WIN * 0.09) t += 10;
      last = Math.max(last + 150, t);
      HT.push(last);
      notes.push({ t: last, n: SCALE[i], kind: "box", v: 0.46 });
    }
  }
  notes.push({ t: GUST[0] + 60, kind: "swish", v: 0.36 });
  notes.push({ t: GUST[0] + 420, kind: "swish", v: 0.26 });
  [19, 21, 24].forEach((n, i) => notes.push({ t: GUST[0] + 260 + i * 170, n, kind: "box", v: 0.12 }));
  notes.push({ t: SHOCK, n: 19, kind: "chip", v: 0.34 });
  notes.push({ t: CLOSE[0] + 20, kind: "swish", v: 0.4 });
  notes.push({ t: CLOSE[0] + 330, kind: "swish", v: 0.24 });
  // くるくる巻く音（はじめ速く、だんだんゆっくり。高い音から低い音へ）
  [0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.96].forEach((e, i) => notes.push({ t: Math.round(lerp(CLOSE[0], CLOSE[1], 1 - (1 - e) ** (1 / 2.4))), n: [12, 11, 9, 7, 5, 4, 2][i], kind: "pluck", v: 0.17 }));
  notes.push({ t: LEAP[0], n: 12, kind: "pop", v: 0.5 });
  notes.push({ t: LEAP[1], n: -5, kind: "pluck", v: 0.4 });
  notes.push({ t: MERGE[0], n: -12, kind: "pluck", v: 0.55 });
  notes.push({ t: MERGE[0] + 40, kind: "swish", v: 0.2 });
  notes.push({ t: MERGE[1] - 30, n: -5, kind: "pluck", v: 0.42 });
  [0, 4, 7].forEach((n, i) => notes.push({ t: CORD[0] + 60 + i * 150, n, kind: "pluck", v: 0.36 }));
  notes.push({ t: BOW[0] + 60, n: 12, kind: "pop", v: 0.5 });
  [12, 16, 19, 24].forEach((n, i) => notes.push({ t: BOW[0] + 110 + i * 85, n, kind: "bell", v: i === 3 ? 0.24 : 0.16 }));
  notes.push({ t: HOP[0], n: 5, kind: "pop", v: 0.45 });
  notes.push({ t: HOP[1], n: -12, kind: "pluck", v: 0.6 });
  notes.push({ t: HOP[1] + 8, n: -24, kind: "pluck", v: 0.4 });
  notes.push({ t: HOP[1] + 60, n: 24, kind: "chip", v: 0.26 });
  // ごろごろ（だんだん速く）
  for (let k = 0, t = OFF[0] + 120; t < OFF[1] - 160; k++, t += Math.max(70, 190 - k * 16)) notes.push({ t: Math.round(t), n: k % 2 ? -14 : -17, kind: "pluck", v: 0.34 - k * 0.012 });
  notes.push({ t: OFF[0] + 320, kind: "swish", v: 0.34 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: OFF[0] + 420 + i * 120, n: n + 12, kind: "bell", v: i === 3 ? 0.24 : 0.17 }));

  // ── 7. しろ ──
  const back = (u: number) => 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2; // ぽんと大きく、少しもどる
  /** しろが、絵の中にいるとき（紙といっしょにゆれる）。クリップはしてある */
  const shiroIn = (ctx: CanvasRenderingContext2D, t: number) => {
    const walking = t < FEED[1] - 30;
    let x = shiroX(t);
    const u = x - xP(t);
    let y = Y0 + groundY(u, bh) + 1.5 * CELL + wave((x - XL0) / WIN, t);
    let k = walking ? 1 + (Math.floor(t / 105) % 2) : 0;
    let dir = -1;
    let rot = 0;
    if (walking) y -= Math.floor(t / 105) % 2 ? CELL : 0;
    if (t > GUST[0] + 160 && t < GUST[1] - 120) {
      // 風：目をつぶって、ふんばる
      k = 3 + (Math.floor(t / 80) % 2);
      rot = 0.1 * Math.sin(Math.PI * span(t, GUST[0] + 160, GUST[1] - 120));
      x += CELL * 2.5 * Math.sin(Math.PI * span(t, GUST[0] + 160, GUST[1] - 120));
    }
    if (t >= SHOCK) {
      // おどろいて、きょろきょろ → かがんで、飛ぶ
      y -= CELL * 5 * Math.sin(Math.PI * span(t, SHOCK, SHOCK + 150));
      dir = t < SHOCK + 130 ? -1 : t < SHOCK + 230 ? 1 : t < SHOCK + 310 ? -1 : 1;
      k = 0;
    }
    const crouch = smooth(span(t, LEAP[0] - 70, LEAP[0]));
    putShiro(ctx, k, x, y, dir, rot, 1 + 0.12 * crouch, 1 - 0.16 * crouch);
    if (t >= SHOCK && t < SHOCK + 300) {
      const m = back(span(t, SHOCK, SHOCK + 110));
      const h = 11 * CELL * m;
      ctx.drawImage(MARKC, x - 3 * CELL * m, y - 21 * CELL - h, 6 * CELL * m, h);
    }
  };
  /** しろが、絵から飛び出したあと */
  const shiroOut = (ctx: CanvasRenderingContext2D, t: number) => {
    if (t < LEAP[1]) {
      const e = span(t, LEAP[0], LEAP[1]);
      const xa = XS;
      const ya = Y0 + groundY(XS - xP(LEAP[0]), bh) + 1.5 * CELL;
      const x = lerp(xa, XO, e);
      const y = lerp(ya, YF, e) - bh * 0.86 * 4 * e * (1 - e);
      putShiro(ctx, 5, x, y, 1, TAU * smooth(span(e, 0.08, 0.92)), 1, 1);
      return;
    }
    // 床の上：巻きものを見ている → にげる
    const land = Math.sin(Math.PI * span(t, LEAP[1], LEAP[1] + 190));
    const p = span(t, RUN[0], RUN[1]);
    const x = XO + (W + 14 * CELL - XO) * p ** 1.5;
    if (p >= 1) return;
    // ちょうちょ結びで、うれしくてはねる・巻きものが落ちたときに、ぽんとうく
    let y = YF - CELL * 4 * Math.abs(Math.sin(TAU * span(t, BOW[0] + 60, BOW[0] + 500))) * (t < BOW[0] + 500 ? 1 : 0);
    y -= CELL * 4 * Math.sin(Math.PI * span(t, HOP[1], HOP[1] + 200));
    const run = t >= RUN[0];
    const blink = (t > 4660 && t < 4760) || (t > 5540 && t < 5620);
    const k = run ? 1 + (Math.floor(t / 80) % 2) : blink ? 3 : 0;
    if (run) y -= Math.floor(t / 80) % 2 ? CELL : 0;
    ctx.fillStyle = inkA(0.16);
    ctx.beginPath();
    ctx.ellipse(x, YF + CELL * 0.3, 7 * CELL, 1.4 * CELL, 0, 0, TAU);
    ctx.fill();
    putShiro(ctx, k, x, y, run ? 1 : -1, 0, 1 + 0.14 * land, 1 - 0.16 * land);
    if (t >= HOP[1] + 30 && t < RUN[0] + 260) {
      const m = back(span(t, HOP[1] + 30, HOP[1] + 140));
      const h = 11 * CELL * m;
      ctx.drawImage(MARKC, x - 3 * CELL * m, y - 21 * CELL - h, 6 * CELL * m, h);
    }
  };

  return {
    end: END,
    // カードの見本：両はしの軸が、巻きはじめたところ（まん中に、8 色の山と、しろ）
    preview: 3430,
    notes,
    dispose() {
      for (const c of [ART, ...SHIRO, MARKC, BOWC, SLIP]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= ZOOM[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      const T0 = ctx.getTransform();
      ctx.lineJoin = "round";
      ctx.lineCap = "butt";
      ctx.imageSmoothingEnabled = true;
      // 白紙から離れる（大きさが Z0 → 1）
      if (t < ZOOM[1]) {
        const z = Z0 ** (1 - easeInOut(span(t, ZOOM[0], ZOOM[1])));
        ctx.translate(CX, CY);
        ctx.scale(z, z);
        ctx.translate(-CX, -CY);
      }
      const T = ctx.getTransform();

      if (t < MERGE[1]) {
        // ───── ひらいている巻きもの ─────
        const rl = rollL(t);
        const rr = rollR0(t) * (1 - 0.82 * easeInOut(mergeE(t)));
        const lx = xL(t);
        const rx = xR(t);
        const xa = lx + rl * 0.7;
        const xb = rx - rr * 0.7;
        const merged = t >= MERGE[0];
        // 下のページに落ちるかげ
        if (!mini) {
          const sa = 1 - smooth(span(t, MERGE[0], MERGE[1]));
          ctx.fillStyle = inkA(0.036 * sa);
          for (let j = 1; j <= 4; j++) ctx.fillRect(lx - rl + S * 0.0045 * j, Y0 + S * 0.0085 * j, rx + rr - lx + rl, bh);
        }
        // 紙
        if (!merged && xb > xa) {
          const g = smooth(span(t, ZOOM[0] + 60, ZOOM[0] + 560));
          drawPaper(ctx, t, xa, xb, g);
          ctx.save();
          ctx.beginPath();
          ctx.rect(xa, Y0 - bh, xb - xa, bh * 3);
          ctx.clip();
          // 山が出てきたときの、きらっ
          const p0 = xP(t);
          if (!mini)
            HT.forEach((ht, i) => {
              const e = span(t, ht, ht + 380);
              if (e <= 0 || e >= 1) return;
              const hx = p0 + AW * (0.885 - i * 0.118);
              const hy = Y0 + bh * (i % 2 ? 0.46 : 0.29);
              ctx.strokeStyle = dyes[i];
              ctx.globalAlpha = 1 - e;
              ctx.lineWidth = Math.max(1.2, bh * 0.01);
              ctx.lineCap = "round";
              ctx.beginPath();
              for (let k = 0; k < 5; k++) {
                const a = -Math.PI / 2 + (k - 2) * 0.55;
                const r1 = bh * (0.04 + 0.05 * easeOut(e, 2));
                const r2 = r1 + bh * 0.035 * (1 - e);
                ctx.moveTo(hx + Math.cos(a) * r1, hy + Math.sin(a) * r1);
                ctx.lineTo(hx + Math.cos(a) * r2, hy + Math.sin(a) * r2);
              }
              ctx.stroke();
              ctx.globalAlpha = 1;
            });
          // 足あと
          for (const f of FOOT) {
            if (t < f.t) continue;
            const fx = p0 + f.u;
            if (fx < xa - 10 || fx > xb + 10) continue;
            ctx.fillStyle = mixHex(dyes[f.c], INK, 0.12);
            ctx.globalAlpha = 0.9 * smooth((t - f.t) / 90);
            ctx.fillRect(fx - 1.2 * CELL, Y0 + groundY(f.u, bh) + (f.d ? 2.6 : 1.4) * CELL + wave((fx - XL0) / WIN, t), 2.4 * CELL, 1.1 * CELL);
          }
          ctx.globalAlpha = 1;
          // しろ（絵の中）
          if (t > COME[0] && t < LEAP[0]) shiroIn(ctx, t);
          // 軸のそばの、紙のかげ
          for (const [x0, w] of [
            [lx + rl * 0.8, rl * 2],
            [rx - rr * 0.8, -rr * 2],
          ]) {
            const sg = ctx.createLinearGradient(x0, 0, x0 + w, 0);
            sg.addColorStop(0, inkA(0.34));
            sg.addColorStop(0.35, inkA(0.14));
            sg.addColorStop(1, inkA(0));
            ctx.fillStyle = sg;
            ctx.fillRect(Math.min(x0, x0 + w), Y0, Math.abs(w), bh);
          }
          ctx.restore();
          ctx.setTransform(T);
        }
        // 軸（右は、左のうしろへかくれていく）
        if (rr > bh * 0.016) drawRoll(ctx, rx, rr, phR(t), 0, 1 - smooth(span(t, MERGE[0] + 140, MERGE[1] - 60)));
        drawCord(ctx, lx, rl, t, false);
        const knock = merged ? 1 + 0.05 * Math.sin(Math.PI * span(t, MERGE[0], MERGE[0] + 160)) : 1;
        if (knock !== 1) {
          ctx.translate(lx, Y1);
          ctx.scale(knock, 2 - knock);
          ctx.translate(-lx, -Y1);
        }
        drawRoll(ctx, lx, rl, phL(t), blueAt(t), 1);
        if (merged && blueAt(t) > 0.02) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(lx - rl, Y0 - bh, rl + rl * Math.sin(-Math.PI / 2 + Math.PI * blueAt(t)), bh * 3);
          ctx.clip();
          drawSlip(ctx, lx, rl, -0.62 - (PH1 - phL(t)));
          ctx.restore();
        }
        ctx.setTransform(T);
        drawCord(ctx, lx, rl, t, true);
      } else if (t < OFF[1]) {
        // ───── 1 本になった巻きもの ─────
        const h = span(t, HOP[0], HOP[1]);
        const air = 4 * h * (1 - h);
        const crouch = Math.sin(Math.PI * span(t, HOP[0] - 130, HOP[0] + 20));
        const thud = Math.sin(Math.PI * span(t, HOP[1], HOP[1] + 190)) * (t < HOP[1] + 190 ? 1 : 0);
        const p = span(t, OFF[0], OFF[1]);
        const go = (W + bh * 0.4 - X1) * p ** 1.9;
        const x = X1 + go;
        const dy = -bh * 0.27 * air + go * 0.1 * smooth(p / 0.5);
        const tilt = 0.14 * smooth(p / 0.45) + 0.05 * Math.sin(TAU * h) - 0.05 * Math.sin(Math.PI * span(t, OFF[0] - 150, OFF[0] + 160));
        const ph = go / RF;
        // 床のかげ
        const sh = (1 - 0.55 * air) * smooth(span(t, MERGE[1], MERGE[1] + 260));
        ctx.fillStyle = inkA(0.2 * sh);
        ctx.beginPath();
        ctx.ellipse(x + tilt * -bh * 0.05, YF + go * 0.1 * smooth(p / 0.5), RF * (1.45 - 0.35 * air), RF * 0.34 * (1 - 0.3 * air), 0, 0, TAU);
        ctx.fill();
        ctx.translate(x, YF + dy);
        ctx.rotate(tilt);
        ctx.scale(1 + 0.07 * crouch + 0.08 * thud - 0.04 * air, 1 - 0.07 * crouch - 0.08 * thud + 0.05 * air);
        ctx.translate(0, -YF);
        const bs = back(span(t, BOW[0], BOW[1])) * (t > BOW[0] ? 1 : 0);
        const hidden = Math.cos(ph) < 0;
        drawCord(ctx, 0, RF, t, false);
        if (bs > 0 && hidden) drawBow(ctx, 0, RF, ph, bs);
        drawRoll(ctx, 0, RF, PH1 + ph, 1, 1);
        drawSlip(ctx, 0, RF, -0.62 + ph);
        drawCord(ctx, 0, RF, t, true);
        if (bs > 0 && !hidden) drawBow(ctx, 0, RF, ph, bs);
        // 結んだときの、きらっ
        const e = span(t, BOW[0] + 80, BOW[0] + 480);
        if (e > 0 && e < 1 && !mini) {
          ctx.strokeStyle = dyes[2];
          ctx.globalAlpha = 1 - e;
          ctx.lineCap = "round";
          ctx.lineWidth = Math.max(1.4, bh * 0.012);
          ctx.beginPath();
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * TAU + 0.3;
            const r1 = bh * (0.13 + 0.09 * easeOut(e, 2));
            const r2 = r1 + bh * 0.05 * (1 - e);
            ctx.moveTo(Math.cos(a) * r1, CY + RF * E + Math.sin(a) * r1);
            ctx.lineTo(Math.cos(a) * r2, CY + RF * E + Math.sin(a) * r2);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.setTransform(T);
        // 着いたときの、ほこり
        const d = span(t, HOP[1], HOP[1] + 420);
        if (d > 0 && d < 1 && !mini) {
          ctx.globalAlpha = 0.8 * (1 - d);
          for (let k = 0; k < 6; k++) {
            const sg = k % 2 ? 1 : -1;
            const r = bh * (0.014 + 0.006 * (k % 3)) * (1 + d);
            ctx.beginPath();
            ctx.arc(X1 + sg * (RF * 1.1 + bh * (0.06 + 0.07 * (k >> 1)) * easeOut(d, 2)), YF - bh * (0.01 + 0.035 * (k >> 1) * d), r, 0, TAU);
            ctx.fillStyle = env.paper;
            ctx.fill();
            ctx.strokeStyle = inkA(0.3);
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }

      // ── しろ（絵から飛び出したあと）──
      if (t >= LEAP[0]) shiroOut(ctx, t);

      // ── 風にのる花びら ──
      if (t > GUST[0] - 100 && t < GUST[1] + 400) {
        for (const f of PETAL) {
          const u = span(t, f.t0, f.t0 + f.d);
          if (u <= 0 || u >= 1) continue;
          const x = lerp(XL0 - WIN * 0.12, XR0 + WIN * 0.14, u);
          const y = f.y + f.a * Math.sin(f.f * u + f.p) - bh * 0.08 * u;
          const th = f.p + u * 7;
          const c = Math.abs(Math.cos(f.p + u * f.f * 1.7));
          ctx.globalAlpha = smooth(u / 0.12) * (1 - smooth((u - 0.82) / 0.18));
          ctx.fillStyle = dyes[f.c];
          ctx.beginPath();
          ctx.ellipse(x, y, f.s, f.s * (0.18 + 0.36 * c), th, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.setTransform(T0);
    },
  };
};
