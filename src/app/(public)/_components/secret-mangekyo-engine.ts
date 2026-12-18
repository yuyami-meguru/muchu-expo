/*
 * 白紙まんげきょうの 中身（secret-mangekyo.tsx が つかう）。v0.53.0（2026-12-18 ユーザー「23 周目も足す」）
 * - つつの 中＝くさび形の へや（中心の 角が 360° ÷ かがみの 面の 数 6・8・12）。紙は いつも この へやの 中に いる。
 *   1 回だけ 絵に して（scope の wedge）、うらがえしながら 1 まわり はると、かがみに うつった まるい もように なる
 * - 紙の うごき（createTube）：つつを まわすと 重力の 向きが かわる。紙は すこし がまんして から すべり、ぶつかると おしあい、また とまる
 *   （とまって いても、まわした 分だけ すこしずつ ずれる ので、もようは ずっと かわりつづける）
 * - 紙の 絵（paintPiece）：おりがみの おり目の ような 明るい 面と くらい 面。あさ・ゆうやけは 色を かけあわせる（セロハンを すかした 色）、よるは 光を たす
 * - しゃしん（drawPhoto しかく・drawWall かべがみ）と、のこす ための 文字（encode・decode）
 * 座標：中心が 0、まるい まどの ふちが 1。くさびは 角 0〜A（y は 下むき）。たねが おなじ なら いつも おなじ 絵（Math.random・時計は つかわない）
 */
import { SPRITES } from "@/components/pixel/sprites";
import { clamp01, easeOut, rng, smooth } from "./opening/util";

export type Mirrors = 6 | 8 | 12;
export type Light = "asa" | "yuu" | "yoru";
export const LIGHTS: readonly Light[] = ["asa", "yuu", "yoru"];
export const MIRRORS: readonly Mirrors[] = [6, 8, 12];
export const MAX = 24;
/** 形：さんかく・しかく・まる・ほし・はな・しずく・せん・しろの かお */
export const FACE = 7;
export const SHAPE_N = 8;

type Ctx = CanvasRenderingContext2D;
type XY = readonly [number, number];
const TAU = Math.PI * 2;

/* ───── 形（SVG の 道。半径が およそ 1） ───── */

const at = (r: number, deg: number): XY => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
const f2 = (v: number) => String(Math.round(v * 100) / 100);
const mix = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** 角の 丸い 多角形 */
function poly(pts: readonly XY[], q: number) {
  const n = pts.length;
  const s = pts.map((p, i) => {
    const a = mix(p, pts[(i + n - 1) % n], q);
    const b = mix(p, pts[(i + 1) % n], q);
    return `${i ? "L" : "M"}${f2(a[0])} ${f2(a[1])}Q${f2(p[0])} ${f2(p[1])} ${f2(b[0])} ${f2(b[1])}`;
  });
  return `${s.join("")}Z`;
}
const ringOf = (n: number, r: number, off = -90) => Array.from({ length: n }, (_, i) => at(r, off + (360 / n) * i));
const star = Array.from({ length: 10 }, (_, i) => at(i % 2 ? 0.52 : 1.16, -90 + i * 36));
/** 花びら（谷から 谷へ 1 本の 曲線） */
const petal = (i: number) => {
  const p = [at(0.4, i * 72 - 126), at(1.62, i * 72 - 129), at(1.62, i * 72 - 51), at(0.4, i * 72 - 54)].map((v) => `${f2(v[0])} ${f2(v[1])}`);
  return `${i ? "" : `M${p[0]}`}C${p[1]} ${p[2]} ${p[3]}`;
};
export const PATHS: readonly string[] = [
  poly(ringOf(3, 1.2), 0.12),
  poly(ringOf(4, 1.14, -45), 0.12),
  "M-.95 0A.95 .95 0 1 1 .95 0A.95 .95 0 1 1-.95 0Z",
  poly(star, 0.14),
  `${[0, 1, 2, 3, 4].map(petal).join("")}Z`,
  "M0-1.2C.3-.62 .8-.24 .8 .3A.8 .8 0 0 1-.8 .3C-.8-.24-.3-.62 0-1.2Z",
  "M-1.75-.15H1.75A.15 .15 0 0 1 1.75 .15H-1.75A.15 .15 0 0 1-1.75-.15Z",
  "",
];
/** おり目：中心から のびる 三角の 面（点の ならびと 中心。となりどうしで 明るい・くらい） */
const FOLDS: readonly (readonly XY[])[] = [
  ringOf(6, 1.4),
  ringOf(8, 1.6, -45),
  ringOf(12, 1.2),
  Array.from({ length: 10 }, (_, i) => at(i % 2 ? 0.6 : 1.4, -90 + i * 36)),
  Array.from({ length: 10 }, (_, i) => at(i % 2 ? 0.5 : 1.4, i * 36 - 90)),
  [at(1.5, -90), at(1.5, 20), at(1.5, 90), at(1.5, 160)],
  [],
  [],
];
/** 形が おさまる 四角（x0, y0, x1, y1。絵を 小さく きって、はる 画素を へらす） */
const BOX: readonly (readonly [number, number, number, number])[] = [
  [-1.02, -1.16, 1.02, 0.66], [-0.88, -0.88, 0.88, 0.88], [-1.01, -1.01, 1.01, 1.01], [-1.12, -1.14, 1.12, 0.98], [-1.14, -1.1, 1.14, 1.02], [-0.87, -1.24, 0.87, 1.17], [-1.96, -0.21, 1.96, 0.21], [-1.26, -0.67, 0.9, 0.9],
];

/* ───── 色 ───── */

type RGB = readonly [number, number, number];
/** セロハンの 色（バンダナの 8 色を、かさねても にごらない ように すこし 明るく） */
const GLASS: readonly RGB[] = [[240, 74, 70], [252, 160, 54], [255, 222, 74], [84, 204, 140], [116, 208, 250], [88, 128, 236], [156, 136, 250], [246, 138, 192]];
/** かげと ふちの 色（黒を まぜると にごる ので、となりの こい 色へ よせる） */
const DEEP: readonly RGB[] = [[196, 30, 72], [232, 96, 34], [246, 168, 24], [20, 150, 118], [40, 138, 226], [46, 56, 178], [100, 70, 214], [218, 70, 158]];
/** よるの 光の つよさ（だいだいと 黄色は、よわいと 茶色に 見える） */
const LIT = [0.66, 0.76, 0.8, 0.64, 0.6, 0.7, 0.62, 0.62];
const css = (c: RGB, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;
const toward = (c: RGB, to: number, t: number): RGB => [Math.round(c[0] + (to - c[0]) * t), Math.round(c[1] + (to - c[1]) * t), Math.round(c[2] + (to - c[2]) * t)];

type Pal = { bg: readonly (readonly [number, string])[]; hi: string; lo: string; glint: string; add: boolean; ink: string };
const PAL: Record<Light, Pal> = {
  asa: { bg: [[0, "#fffdf2"], [0.34, "#f6fbff"], [0.72, "#dceefb"], [1, "#b9d8f2"]], hi: "255 255 255", lo: "96 146 205", glint: "255 255 255", add: false, ink: "#1f2547" },
  yuu: { bg: [[0, "#fff6cf"], [0.36, "#ffdca0"], [0.7, "#fbaa86"], [1, "#d47aa0"]], hi: "255 250 220", lo: "178 72 112", glint: "255 252 232", add: false, ink: "#4a1f3d" },
  yoru: { bg: [[0, "#2c3377"], [0.4, "#1b2158"], [0.75, "#10143c"], [1, "#080a22"]], hi: "150 170 255", lo: "4 6 24", glint: "236 242 255", add: true, ink: "#eef4ff" },
};

/* ───── 紙 1 まいの 絵 ───── */

/** ドットの しろ（まん中に 出る ちいさな しろ。1 マス u 画素） */
function dots(x: Ctx, u: number) {
  const PIX: Record<string, string> = { k: "#1f2547", w: "#ffffff", l: "#c9d3e6" };
  SPRITES.shiro.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === ".") return;
      x.fillStyle = PIX[ch] ?? "#1f2547";
      x.fillRect(i * u, j * u, u, u);
    }),
  );
}
export const HEAD = "M-.5-.62H.5Q.84-.62 .84-.28V.46Q.84 .84 .46 .84H-.46Q-.84 .84-.84 .46V-.28Q-.84-.62-.5-.62Z";
/** しろの かお（白い 紙の 頭と、色の バンダナ。いまの 大きさは 半径 1） */
function face(x: Ctx, col: RGB, add: boolean) {
  const ink = add ? "rgb(52 60 112)" : "rgb(62 70 112)";
  x.lineJoin = "round";
  x.lineCap = "round";
  // むすび目の はし
  x.fillStyle = css(col);
  x.strokeStyle = ink;
  x.lineWidth = 0.075;
  for (const d of ["M-.8-.3L-1.2-.46L-1.1-.14Z", "M-.8-.26L-1.14 .12L-.82 .1Z"]) {
    const t = new Path2D(d);
    x.fill(t);
    x.stroke(t);
  }
  const h = new Path2D(HEAD);
  const g = x.createLinearGradient(0, -0.6, 0, 0.9);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, add ? "#c3cff5" : "#e3ebf7");
  x.fillStyle = g;
  x.fill(h);
  x.save();
  x.clip(h);
  x.fillStyle = css(col);
  x.fillRect(-1, -0.42, 2, 0.3);
  x.fillStyle = "rgb(255 255 255 / 0.4)";
  x.fillRect(-1, -0.42, 2, 0.09);
  x.restore();
  x.stroke(h);
  x.fillStyle = "rgb(244 136 170 / 0.6)";
  x.beginPath();
  x.arc(-0.52, 0.4, 0.13, 0, TAU);
  x.arc(0.52, 0.4, 0.13, 0, TAU);
  x.fill();
  x.fillStyle = "#1f2547";
  x.fillRect(-0.34, 0.06, 0.12, 0.24);
  x.fillRect(0.22, 0.06, 0.12, 0.24);
  x.strokeStyle = "#1f2547";
  x.lineWidth = 0.07;
  x.beginPath();
  x.arc(0, 0.36, 0.15, 0.25, Math.PI - 0.25);
  x.stroke();
}

/** 形 s・色 c の 紙を、半径 r（画素）で 描く（中心は いまの 原点） */
function paintPiece(x: Ctx, s: number, c: number, r: number, add: boolean) {
  const col = GLASS[c];
  const deep = DEEP[c];
  x.save();
  x.scale(r, r);
  if (s === FACE) {
    x.shadowColor = add ? "rgb(170 190 255 / 0.8)" : "rgb(31 37 71 / 0.3)";
    x.shadowBlur = r * 0.2;
    x.fill(new Path2D(HEAD));
    x.shadowColor = "transparent";
    face(x, col, add);
    x.restore();
    return;
  }
  const path = new Path2D(PATHS[s]);
  if (add) {
    x.save();
    x.shadowColor = css(col, 0.6);
    x.shadowBlur = r * 0.32;
    x.fillStyle = css(col, 0.3);
    x.fill(path);
    x.restore();
  }
  const g = x.createRadialGradient(-0.2, -0.3, 0.05, 0, 0, s === 6 ? 1.8 : 1.15);
  if (add) {
    g.addColorStop(0, css(toward(col, 255, 0.2), Math.min(1, LIT[c] * 1.3)));
    g.addColorStop(0.45, css(col, LIT[c]));
    g.addColorStop(1, css(deep, LIT[c] * 0.72));
  } else {
    g.addColorStop(0, css(toward(col, 255, 0.54)));
    g.addColorStop(0.5, css(toward(col, 255, 0.18)));
    g.addColorStop(1, css(toward(col, 255, 0.04)));
  }
  x.fillStyle = g;
  x.fill(path);
  x.clip(path);
  // おり目（となりどうしで 明るい・くらい）
  const fold = FOLDS[s];
  for (let i = 0; i < fold.length; i++) {
    const p = fold[i];
    const q = fold[(i + 1) % fold.length];
    x.fillStyle = i % 2 ? `rgb(255 255 255 / ${add ? 0.1 : 0.26})` : css(deep, add ? 0.24 : 0.26);
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(p[0], p[1]);
    x.lineTo(q[0], q[1]);
    x.fill();
  }
  if (s === 6) {
    x.fillStyle = "rgb(255 255 255 / 0.32)";
    x.fillRect(-2, -0.2, 4, 0.17);
  }
  if (s === 4) {
    x.fillStyle = `rgb(255 255 255 / ${add ? 0.75 : 0.8})`;
    x.beginPath();
    x.arc(0, 0, 0.24, 0, TAU);
    x.fill();
  }
  // 紙の せんい
  const rd = rng(s * 8 + c + 5);
  x.lineWidth = 0.022;
  for (let i = 0; i < 16; i++) {
    const a = rd() * TAU;
    const px = (rd() - 0.5) * (s === 6 ? 3.4 : 2);
    const py = (rd() - 0.5) * 2;
    x.strokeStyle = i % 3 ? "rgb(255 255 255 / 0.3)" : css(deep, 0.3);
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a) * 0.2, py + Math.sin(a) * 0.1, px + Math.cos(a) * 0.36, py + Math.sin(a) * 0.36);
    x.stroke();
  }
  // ふち（よるは 光る 線）
  x.lineWidth = add ? 0.12 : 0.1;
  x.strokeStyle = add ? css(toward(col, 255, 0.42), 0.8) : css(deep, 0.6);
  x.stroke(path);
  x.restore();
}

/** きらきら（4 つの とがった 光と ぼんやりした 丸） */
function glintSprite(rgb: string) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 96;
  const x = cv.getContext("2d");
  if (!x) return cv;
  x.translate(48, 48);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, `rgb(${rgb} / 0.85)`);
  g.addColorStop(0.3, `rgb(${rgb} / 0.3)`);
  g.addColorStop(1, `rgb(${rgb} / 0)`);
  x.fillStyle = g;
  x.fillRect(-48, -48, 96, 96);
  x.fillStyle = `rgb(${rgb})`;
  x.beginPath();
  for (let i = 0; i < 8; i++) {
    const p = at(i % 2 ? 5 : i % 4 ? 34 : 46, i * 45);
    x.lineTo(p[0], p[1]);
  }
  x.fill();
  return cv;
}

/* ───── つつの 中の 紙（うごき） ───── */

export type Piece = {
  s: number;
  c: number;
  /** 大きさの ちがい（0.8〜1.25） */
  k: number;
  x: number;
  y: number;
  a: number;
  vx: number;
  vy: number;
  w: number;
  /** ひらひら（うらがえる 角） */
  f: number;
  /** あと どれだけ まわすと すべるか・すべって いる のこりの 時間・まわした ときの ずれかた・落ちた 長さ */
  hold: number;
  on: number;
  roll: number;
  fell: number;
  /** 入って からの 秒（マイナスは 飛んで くる とちゅう） */
  t: number;
  /** 出て いく：0 なか・1 中心へ・2 外へ（q は その 進み） */
  out: 0 | 1 | 2;
  q: number;
};
/** 入って 花の ように ひらく 時間（秒） */
export const BORN = 0.75;
/** 紙の 大きさ：少ない ときは 大きく、ふえたら 小さく。かがみが ふえると すこし 小さく */
const sizeOf = (n: number, m: Mirrors) => (0.125 + 0.125 * (1 - smooth(clamp01((n - 1) / 21)))) * (m === 6 ? 1 : m === 8 ? 0.9 : 0.75);
const G = 2.5;
const BUMP = 0.12;

export function createTube(seed: number) {
  let r = rng(seed);
  let ps: Piece[] = [];
  let m: Mirrors = 6;
  let th = 0;
  /** なめらかに した 数（大きさが ぱっと かわらない ように） */
  let nn = 1;
  let hits: number[] = [];
  let moving = 0;

  const inside = () => ps.filter((p) => !p.out);
  /** くさびと まるい ふちの 中へ もどす（中心は かがみの 線を すこし こえて よい。しろの かおは まるごと 見える ように 中だけ） */
  function keepIn(p: Piece, sz: number) {
    const A = TAU / m;
    const lim = sz * p.k * (p.s === FACE ? 0.78 : -0.1);
    /** かべ 1 まい：(nx, ny) の 向きへ d だけ もどして、いきおいを はねかえす */
    const wall = (nx: number, ny: number, d: number, e: number) => {
      if (d <= 0) return;
      p.x += nx * d;
      p.y += ny * d;
      const v = p.vx * nx + p.vy * ny;
      if (v >= 0) return;
      p.vx -= e * v * nx;
      p.vy -= e * v * ny;
    };
    wall(0, 1, lim - p.y, 1.25);
    wall(Math.sin(A), -Math.cos(A), lim - p.x * Math.sin(A) + p.y * Math.cos(A), 1.25);
    const d = Math.hypot(p.x, p.y) || 1;
    wall(-p.x / d, -p.y / d, d - (p.s === FACE ? 0.93 - sz * p.k * 0.8 : 1 - sz * p.k * 0.42), 1.2);
  }
  /** いちばん すいて いる 所 */
  function gap(): XY {
    const A = TAU / m;
    let best: XY = [0.45, 0.2];
    let bd = -1;
    for (let i = 0; i < 30; i++) {
      const q = Math.sqrt(0.02 + r() * 0.8);
      const a = A * r();
      const x = q * Math.cos(a);
      const y = q * Math.sin(a);
      let d = 0.6;
      for (const p of ps) if (!p.out) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
      if (d > bd) {
        bd = d;
        best = [x, y];
      }
    }
    return best;
  }
  function put(s: number, c: number, t: number) {
    const [x, y] = gap();
    ps.push({ s, c, k: 0.82 + r() * 0.42, x, y, a: r() * TAU, vx: 0, vy: 0, w: 0, f: 0, hold: r() * 0.5, on: 0, roll: (r() - 0.5) * 0.9, fell: 0, t, out: 0, q: 0 });
  }
  /** dt 秒 すすめる（dth は まわす 角、jig は まっすぐ ゆらした 分） */
  function step(dt: number, dth: number, jig = 0) {
    th += dth;
    const turn = Math.abs(dth);
    const wake = turn + jig;
    const n = inside().length;
    nn += (Math.max(1, n) - nn) * (1 - Math.exp(-dt * 6));
    const sz = sizeOf(nn, m);
    const gx = -Math.cos(th);
    const gy = Math.sin(th);
    moving = Math.abs(nn - Math.max(1, n)) > 0.05 ? 1 : 0;
    for (const p of ps) {
      if (p.out) {
        p.q += dt / (p.out === 1 ? 0.35 : 0.6);
        moving++;
        continue;
      }
      if (p.t < BORN) {
        p.t += dt;
        moving++;
        continue;
      }
      p.t = BORN;
      if (wake > 0) {
        p.a += dth * p.roll;
        p.x += gx * turn * 0.05;
        p.y += gy * turn * 0.05;
        p.hold -= wake;
        p.vx += (r() - 0.5) * jig * 4;
        p.vy += (r() - 0.5) * jig * 4;
        if (p.hold <= 0) {
          p.hold = 0.12 + r() * 0.55;
          p.on = 0.3 + r() * 0.5;
          p.w += (r() - 0.5) * 5;
          p.fell = 0;
        }
      }
      if (p.on > 0) {
        p.on -= dt;
        // ふちと まん中に かたまらない ように、中心から 外へ（外から 中心へ）の 重さは 半分
        const d = Math.hypot(p.x, p.y) || 1;
        const half = ((gx * p.x + gy * p.y) / d / d) * 0.55;
        p.vx += (gx - p.x * half + (r() - 0.5) * 0.5) * G * dt;
        p.vy += (gy - p.y * half + (r() - 0.5) * 0.5) * G * dt;
      }
      const drag = Math.exp(-dt * (p.on > 0 ? 3.6 : 11));
      p.vx *= drag;
      p.vy *= drag;
      p.w *= Math.exp(-dt * (p.on > 0 ? 1.6 : 7));
      const v = Math.hypot(p.vx, p.vy);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a += p.w * dt;
      p.fell += v * dt;
      // ひらひら：すべる あいだは うらがえり、とまると 平らに もどる
      const flat = Math.round(p.f / Math.PI) * Math.PI;
      if (p.on > 0) p.f += v * 7 * dt * (p.roll > 0 ? 1 : -1);
      else p.f += (flat - p.f) * (1 - Math.exp(-dt * 9));
      keepIn(p, sz);
      if (p.on <= 0 && p.fell > 0.1 && v < 0.12) {
        hits.push(p.c);
        p.fell = 0;
      }
      if (p.on > 0 || v > 0.012 || Math.abs(p.w) > 0.06 || Math.abs(flat - p.f) > 0.03) moving++;
      else {
        p.vx = 0;
        p.vy = 0;
        p.w = 0;
      }
    }
    // おしあい（すこし かさなるのは よい）
    const push = 1 - Math.exp(-dt * 15);
    if (moving || wake) {
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (p.out || p.t < BORN) continue;
        for (let j = i + 1; j < ps.length; j++) {
          const q = ps[j];
          if (q.out || q.t < BORN) continue;
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          const want = sz * (p.k + q.k) * 0.78;
          const d = Math.hypot(dx, dy);
          if (d >= want) continue;
          const u = ((want - d) * push * 0.5) / (d || 1);
          p.x -= (dx || 0.01) * u;
          p.y -= dy * u;
          q.x += (dx || 0.01) * u;
          q.y += dy * u;
          // 近づく はやさを へらす（つみかさなって つぶれない ように）
          const near = ((q.vx - p.vx) * dx + (q.vy - p.vy) * dy) / (d * d || 1);
          if (near >= 0) continue;
          const e = near * BUMP;
          p.vx += dx * e;
          p.vy += dy * e;
          q.vx -= dx * e;
          q.vy -= dy * e;
        }
      }
      for (const p of ps) if (!p.out && p.t >= BORN) keepIn(p, sz);
    }
    if (ps.some((p) => p.q >= 1)) ps = ps.filter((p) => p.q < 1);
  }
  return {
    get pieces() {
      return ps;
    },
    get mirrors() {
      return m;
    },
    get th() {
      return th;
    },
    /** 1 まいの 紙の 半径（ふちが 1） */
    get size() {
      return sizeOf(nn, m);
    },
    /** うごいて いる ものの 数（0 なら とまって いる） */
    get moving() {
      return moving;
    },
    inside,
    put,
    step,
    /** この 間に 落ちて とまった 紙の 色 */
    drain() {
      const h = hits;
      hits = [];
      return h;
    },
    setMirrors(next: Mirrors) {
      const k = m / next;
      for (const p of ps) {
        const d = Math.hypot(p.x, p.y);
        const a = Math.atan2(p.y, p.x) * k;
        p.x = d * Math.cos(a);
        p.y = d * Math.sin(a);
      }
      m = next;
      // ほそい くさびでは ぶつかりやすい ので、すこし おしあって から とめる
      for (let i = 0; i < 30; i++) step(1 / 60, 0.0001);
    },
    /** さいごの 1 こ（なければ null） */
    pull() {
      const last = inside().at(-1);
      if (last) last.out = 1;
      return last ?? null;
    },
    clear() {
      for (const p of ps) p.out = 2;
    },
    /** (x, y) の まわりの 紙を はじく（つついた とき）。x, y は くさびの 中 */
    poke(x: number, y: number, pow: number) {
      for (const p of ps) {
        if (p.out || p.t < BORN) continue;
        const dx = p.x - x;
        const dy = p.y - y;
        const d = Math.hypot(dx, dy);
        const k = (pow * Math.max(0, 1 - d / 0.75)) / (d || 0.05);
        if (k <= 0) continue;
        p.vx += dx * k;
        p.vy += dy * k;
        p.w += (r() - 0.5) * 14 * Math.max(0, 1 - d / 0.75);
        p.on = Math.max(p.on, 0.22);
        p.fell = 0;
      }
    },
    /** ぜんぶ はねる（ふった とき） */
    shake() {
      for (const p of ps) {
        if (p.out || p.t < BORN) continue;
        const a = r() * TAU;
        p.vx += Math.cos(a) * 1.5;
        p.vy += Math.sin(a) * 1.5;
        p.w += (r() - 0.5) * 16;
        p.on = 0.5 + r() * 0.4;
      }
    },
    /** うごきを すすめて すぐ とめる（うごきを へらす 設定・ひらき直した とき） */
    settle(n = 150) {
      for (const p of ps) if (!p.out) p.t = BORN;
      ps = ps.filter((p) => !p.out);
      for (let i = 0; i < n; i++) {
        step(1 / 60, 0);
        if (!moving) break;
      }
      hits = [];
    },
    load(list: readonly Piece[], mir: Mirrors, angle: number) {
      ps = list.map((p) => ({ ...p }));
      m = mir;
      th = angle;
      nn = Math.max(1, ps.length);
    },
    reset(next: number) {
      r = rng(next);
      ps = [];
      hits = [];
    },
  };
}
export type Tube = ReturnType<typeof createTube>;

/* ───── もようを 描く ───── */

export type Look = {
  ps: readonly Piece[];
  size: number;
  m: Mirrors;
  th: number;
  light: Light;
  /** 8 色 ぜんぶ（ふちに 虹の わ）・きらきら（0〜1 と その 時間）・虹が ひらく（0〜1。なければ 0）・まん中の しろ（0〜1） */
  rainbow: boolean;
  glit: number;
  gt: number;
  bloom: number;
  shiro: number;
  /** つついた 所の わ（くさびの 中。p は 0〜1） */
  wave: { x: number; y: number; p: number } | null;
};

/** 白い 紙の おり目（中心からの 長さ・角の わりあい）と 三角 */
const FP: readonly XY[] = [[0, 0], [0.34, 0], [0.3, 1], [0.5, 0.5], [0.7, 0], [0.76, 1], [1.16, 0], [1.16, 0.5], [1.16, 1]];
const FT = [[0, 1, 3], [0, 3, 2], [1, 4, 3], [2, 3, 5], [3, 4, 7], [3, 7, 5], [4, 6, 7], [5, 7, 8]] as const;
const SPARK = (() => {
  const r = rng(77);
  return Array.from({ length: 46 }, () => ({ q: Math.sqrt(0.015 + r() * 0.92), a: r(), s: 0.5 + r() * 0.9, ph: r() * TAU, v: 0.7 + r() * 1.6 }));
})();

type Spr = { cv: HTMLCanvasElement; ox: number; oy: number; r: number };

/** 絵を つくる どうぐ（半径 R 画素。大きさが ちがう 絵は べつの scope） */
export function createScope(R: number) {
  const pad = 2;
  const wedge = document.createElement("canvas");
  const base = document.createElement("canvas");
  wedge.width = base.width = Math.ceil(R) + pad * 2;
  /** すみに ちいさく 描いて のばすと、ぼんやり 光る（canvas が 小さすぎると GPU から はずれる ので、大きさは 160） */
  const haze = document.createElement("canvas");
  haze.width = haze.height = 160;
  const hw = Math.max(8, Math.round(R / 14));
  const hx = haze.getContext("2d");
  const wx = wedge.getContext("2d");
  const bx = base.getContext("2d");
  let baseKey = "";
  const cache = new Map<string, Spr>();
  const glints = new Map<string, HTMLCanvasElement>();
  let shiro: HTMLCanvasElement | null = null;

  function sprite(s: number, c: number, add: boolean, r: number): Spr {
    // 大きさは 3 だんかい（だいたい おなじ 大きさの 絵を つかう）
    const lv = Math.ceil(Math.log(Math.max(1, r)) / Math.log(1.3));
    const key = `${s}${c}${add ? 1 : 0}${lv}`;
    const old = cache.get(key);
    if (old) return old;
    const rr = 1.3 ** lv;
    const b = BOX[s];
    const gl = rr * (add ? 0.42 : s === FACE ? 0.2 : 0) + 1.5;
    const ox = Math.ceil(gl - b[0] * rr);
    const oy = Math.ceil(gl - b[1] * rr);
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(ox + b[2] * rr + gl);
    cv.height = Math.ceil(oy + b[3] * rr + gl);
    const x = cv.getContext("2d");
    if (x) {
      x.translate(ox, oy);
      paintPiece(x, s, c, rr, add);
    }
    const spr = { cv, ox, oy, r: rr };
    if (cache.size > 90) cache.clear();
    cache.set(key, spr);
    return spr;
  }
  function backdrop(m: Mirrors, light: Light, white: number) {
    const key = `${m}${light}${white}`;
    if (key === baseKey || !bx) return;
    baseKey = key;
    const h = Math.ceil(R * Math.sin(TAU / m)) + pad * 2;
    base.height = h;
    if (wedge.height !== h) wedge.height = h;
    const g = bx.createRadialGradient(pad, pad, 0, pad, pad, R);
    for (const [t, c] of PAL[light].bg) g.addColorStop(t, c);
    bx.fillStyle = g;
    bx.fillRect(0, 0, base.width, h);
    // 紙が ふえたら、うしろは 白く（色が すんで 見える）
    bx.fillStyle = `rgb(${PAL[light].hi} / ${white})`;
    bx.fillRect(0, 0, base.width, h);
  }
  function paintWedge(v: Look) {
    if (!wx) return;
    const x = wx;
    const A = TAU / v.m;
    const pal = PAL[v.light];
    const n = v.ps.length;
    backdrop(v.m, v.light, pal.add ? 0 : Math.round(clamp01(n / 8) * (v.light === "asa" ? 62 : 30)) / 100);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;
    x.drawImage(base, 0, 0);
    const home = () => x.setTransform(R, 0, 0, R, pad, pad);
    home();
    // 白い 紙の おり目（まわすと、光の あたる 面が かわる）
    FT.forEach(([a, b, c], i) => {
      const s = Math.sin(v.th * 1.6 + i * 2.1);
      x.fillStyle = `rgb(${s > 0 ? pal.hi : pal.lo} / ${(Math.abs(s) * (s > 0 ? (pal.add ? 0.16 : 0.6) : pal.add ? 0.35 : 0.13)).toFixed(3)})`;
      x.beginPath();
      for (const j of [a, b, c]) {
        // かがみの 線の すこし 外まで（つぎ目の 線を 出さない）
        const [q, u] = FP[j];
        const e = u * A + (u - 0.5) * 0.05;
        x.lineTo(q * Math.cos(e), q * Math.sin(e));
      }
      x.fill();
    });
    // 色の 紙（あさ・ゆうやけは かけあわせ、よるは 光を たす）
    const thin = (pal.add ? 0.84 : 1) - clamp01((n - 5) / 19) * (pal.add ? 0.16 : 0.2);
    const one = (c: number, s: number, sx: number, sy: number, r: number, rot: number, flip: number, bit = false) => {
      const sp = sprite(s, c, pal.add, r * R);
      const k = (r * R) / sp.r;
      const co = Math.cos(rot);
      const si = Math.sin(rot);
      x.setTransform(co * k, si * k, -si * k * flip, co * k * flip, pad + sx * R, pad + sy * R);
      if (!pal.add && s !== FACE) {
        // かけあわせる だけだと にごる ので、ふつうに かさねて から、すこし かけあわせる
        x.globalCompositeOperation = "source-over";
        x.globalAlpha = bit ? 0.9 : thin * 0.7;
        x.drawImage(sp.cv, -sp.ox, -sp.oy);
        if (bit) return;
        x.globalCompositeOperation = "multiply";
        x.globalAlpha = thin * 0.42;
      }
      x.drawImage(sp.cv, -sp.ox, -sp.oy);
    };
    x.globalCompositeOperation = "screen";
    x.globalAlpha = thin;
    const place = (p: Piece) => {
      let k = 1;
      let g = 1;
      if (p.out === 1) {
        k = 1 - p.q;
        g = 1 - p.q * 0.8;
      } else if (p.out === 2) {
        k = 1 + p.q * 1.6;
        g = 1 - p.q * 0.4;
      } else if (p.t < BORN) {
        const t = clamp01(p.t / BORN);
        k = easeOut(t, 3);
        g = 0.2 + 0.8 * easeOut(t, 2) + Math.sin(t * Math.PI) * 0.35;
      }
      return { x: p.x * k, y: p.y * k, r: v.size * p.k * g, spin: p.t < BORN && !p.out ? (1 - easeOut(clamp01(p.t / BORN), 3)) * 2.4 : p.q * 2 };
    };
    const faces: Piece[] = [];
    const bits: [number, number, number, number, number, number][] = [];
    for (let j = 0; j < n; j++) {
      const p = v.ps[j];
      if (p.t < 0) continue;
      if (p.s === FACE) {
        faces.push(p);
        continue;
      }
      const q = place(p);
      const flip = p.s === 6 ? 1 : 0.28 + 0.72 * Math.abs(Math.cos(p.f));
      one(p.c, p.s, q.x, q.y, q.r, p.a + q.spin, flip);
      // 紙の かけら（ちいさな 丸と ひし形）。紙と いっしょに まわる。ふえすぎない ように、あとの 紙ほど 少なく
      for (let i = 0; i < (j < 10 ? 2 : j < 16 ? 1 : 0); i++) {
        const a = p.a * -0.7 + p.k * 9 + i * 2.6;
        const d = q.r * (1.5 + i * 0.45);
        bits.push([p.c, i ? 1 : 2, q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, q.r * (i ? 0.17 : 0.2), a]);
      }
    }
    for (const b of bits) one(...b, 1, true);
    if (hx) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      // じぶんを もういちど かさねて、明るい 所は より 明るく、暗い 所は より 暗く（色が すんで 見える）
      x.globalCompositeOperation = pal.add ? "overlay" : "soft-light";
      x.globalAlpha = pal.add ? 0.55 : 0.6;
      x.drawImage(wedge, 0, 0);
      const hh = Math.max(8, Math.round((hw * wedge.height) / wedge.width));
      hx.globalCompositeOperation = "copy";
      hx.imageSmoothingQuality = "medium";
      hx.drawImage(wedge, 0, 0, hw, hh);
      if (pal.add) {
        hx.globalCompositeOperation = "multiply";
        hx.drawImage(haze, 0, 0);
      }
      x.globalCompositeOperation = pal.add ? "lighter" : "overlay";
      x.globalAlpha = pal.add ? 0.34 : 0.2;
      x.drawImage(haze, 0, 0, hw, hh, 0, 0, wedge.width, wedge.height);
      x.globalCompositeOperation = "source-over";
      x.globalAlpha = 1;
    }
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;
    for (const p of faces) {
      const q = place(p);
      one(p.c, FACE, q.x, q.y, q.r * 0.82, p.a + q.spin, 1);
    }
    home();
    if (v.rainbow) {
      // 8 色 そろった しるし（ふちの 虹）
      for (let i = 0; i < 8; i++) {
        x.strokeStyle = css(GLASS[7 - i], pal.add ? 0.82 : 0.92);
        x.lineWidth = 0.0128;
        x.beginPath();
        x.arc(0, 0, 0.912 + i * 0.0115, -0.05, A + 0.05);
        x.stroke();
      }
    }
    if (v.bloom > 0) {
      for (let i = 0; i < 8; i++) {
        const p = clamp01(v.bloom * 1.7 - i * 0.085);
        if (p <= 0 || p >= 1) continue;
        x.strokeStyle = css(GLASS[i], 0.9 * Math.min(1, (1 - p) * 2.4));
        x.lineWidth = 0.075 * (1 - p * 0.45);
        x.beginPath();
        x.arc(0, 0, Math.max(0.01, easeOut(p, 1.8) * 1.1), -0.05, A + 0.05);
        x.stroke();
      }
    }
    if (v.wave) {
      const p = clamp01(v.wave.p);
      x.strokeStyle = `rgb(${pal.glint} / ${(0.9 * (1 - p)).toFixed(3)})`;
      x.lineWidth = 0.05 * (1 - p) + 0.006;
      x.beginPath();
      x.arc(v.wave.x, v.wave.y, 0.06 + easeOut(p, 2) * 0.5, 0, TAU);
      x.stroke();
    }
    // きらきら（まわすと つぎつぎに 光る。ふった ときは たくさん）
    let gs = glints.get(v.light);
    if (!gs) glints.set(v.light, (gs = glintSprite(pal.glint)));
    if (pal.add) x.globalCompositeOperation = "lighter";
    const many = v.glit > 0 ? SPARK.length : 12;
    for (let i = 0; i < many; i++) {
      const s = SPARK[i];
      let b = Math.max(0, Math.sin(v.th * s.v * 2.2 + s.ph)) ** 5 * (i < 12 ? 1 : 0);
      let q = s.q;
      if (v.glit > 0) {
        b = Math.max(b, v.glit * Math.max(0, Math.sin(v.gt * (6 + s.v * 3) + s.ph)) ** 2);
        q = (s.q + v.gt * 0.16 * s.v) % 1;
      }
      if (b < 0.04) continue;
      const z = 0.085 * s.s * (0.55 + 0.45 * b) * (v.m === 12 ? 0.8 : 1);
      x.globalAlpha = b;
      x.drawImage(gs, q * Math.cos(s.a * A) - z, q * Math.sin(s.a * A) - z, z * 2, z * 2);
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
  }
  /** くさびを うらがえしながら 1 まわり はる（(cx, cy) が 中心。半径 R。角の はみ出しは 見る 側で 丸く 切る） */
  function stamp(c: Ctx, cx: number, cy: number, m: Mirrors, th: number) {
    const A = TAU / m;
    // となりと 1 画素ほど かさねて、すきまの 線を 出さない
    const e = 0.7;
    const L = 1.3 * R;
    const tip: readonly XY[] = [[-e, 0], [L, -e * 2], [L * Math.cos(A) - e * Math.sin(A), L * Math.sin(A) + e]];
    for (let k = 0; k < m; k++) {
      const odd = k % 2 === 1;
      const rot = th - Math.PI / 2 + (odd ? k + 1 : k) * A;
      const co = Math.cos(rot);
      const si = Math.sin(rot);
      c.save();
      if (odd) c.transform(co, si, si, -co, cx, cy);
      else c.transform(co, si, -si, co, cx, cy);
      c.beginPath();
      for (const p of tip) c.lineTo(p[0], p[1]);
      c.clip();
      c.drawImage(wedge, -pad, -pad);
      c.restore();
    }
  }
  /** まん中の ちいさな しろ（いつも まっすぐ） */
  function drawShiro(c: Ctx, cx: number, cy: number, p: number) {
    if (p <= 0) return;
    if (!shiro) {
      shiro = document.createElement("canvas");
      const u = Math.max(1, Math.round((R * 0.34) / 18));
      shiro.width = shiro.height = 18 * u;
      const x = shiro.getContext("2d");
      if (x) dots(x, u);
    }
    const s = R * 0.36 * p;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, R * 0.32);
    g.addColorStop(0, `rgb(255 255 255 / ${0.9 * p})`);
    g.addColorStop(0.55, `rgb(255 255 255 / ${0.55 * p})`);
    g.addColorStop(1, "rgb(255 255 255 / 0)");
    c.fillStyle = g;
    c.fillRect(cx - R * 0.32, cy - R * 0.32, R * 0.64, R * 0.64);
    c.imageSmoothingEnabled = false;
    c.drawImage(shiro, cx - s / 2, cy - s / 2, s, s);
    c.imageSmoothingEnabled = true;
  }
  return {
    R,
    wedge,
    pad,
    paintWedge,
    stamp,
    /** まるい もよう（c の 角の はみ出しは、見る 側で 丸く 切る） */
    draw(c: Ctx, cx: number, cy: number, v: Look) {
      paintWedge(v);
      stamp(c, cx, cy, v.m, v.th);
      drawShiro(c, cx, cy, v.shiro);
    },
    dispose() {
      wedge.width = wedge.height = base.width = base.height = haze.width = haze.height = 0;
      for (const s of cache.values()) s.cv.width = s.cv.height = 0;
      cache.clear();
    },
  };
}
export type Scope = ReturnType<typeof createScope>;

/* ───── しゃしん・アルバム（紙の ならびだけを のこして、あとから おなじ 絵を 描く） ───── */

export type Shot = {
  /** 日づけ（YYYY-MM-DD）・かがみ・ひかり・つつの 角 */
  d: string;
  m: Mirrors;
  l: Light;
  q: number;
  /** 紙（1 まい 9 文字の 36 しん：形と 色 2・x 2・y 2・角 2・大きさ 1） */
  p: string;
  /** 1 まん中に しろ・2 きらきら */
  f: number;
};
const b36 = (v: number, n: number, max: number) => Math.round(Math.min(max, Math.max(0, v))).toString(36).padStart(n, "0");
const SPAN = 1.6;
export function encode(tube: Tube, light: Light, d: string, f: number): Shot {
  const p = tube
    .inside()
    .slice(0, MAX)
    .map((e) => b36(e.s * 8 + e.c, 2, 63) + b36(((e.x + 0.4) / SPAN) * 1295, 2, 1295) + b36(((e.y + 0.4) / SPAN) * 1295, 2, 1295) + b36(((((e.a % TAU) + TAU) % TAU) / TAU) * 1295, 2, 1295) + b36((e.k - 0.7) * 50, 1, 35));
  return { d, m: tube.mirrors, l: light, q: Math.round((((tube.th % TAU) + TAU) % TAU) * 1000) / 1000, p: p.join(""), f };
}
export const isShot = (o: unknown): o is Shot => {
  const e = o as Shot | null;
  return (
    !!e && typeof e === "object" && typeof e.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.d) && MIRRORS.includes(e.m) && LIGHTS.includes(e.l) &&
    typeof e.q === "number" && e.q >= 0 && e.q < 7 && typeof e.p === "string" && /^(?:[0-9a-z]{9}){0,24}$/.test(e.p) && (e.f === 0 || e.f === 1 || e.f === 2 || e.f === 3)
  );
};
export function decode(e: Shot): Piece[] {
  const n = (a: number, b: number) => parseInt(e.p.slice(a, b), 36);
  return Array.from({ length: e.p.length / 9 }, (_, j) => {
    const i = j * 9;
    const sc = Math.min(63, n(i, i + 2));
    return {
      s: sc >> 3, c: sc & 7, k: n(i + 8, i + 9) / 50 + 0.7, x: (n(i + 2, i + 4) / 1295) * SPAN - 0.4, y: (n(i + 4, i + 6) / 1295) * SPAN - 0.4, a: (n(i + 6, i + 8) / 1295) * TAU,
      vx: 0, vy: 0, w: 0, f: 0, hold: 0.2 + (j % 5) * 0.08, on: 0, roll: ((j * 7) % 10) / 11 - 0.45, fell: 0, t: BORN, out: 0, q: 0,
    };
  });
}
export const allColors = (cs: readonly number[]) => new Set(cs).size === 8;
function lookOf(e: Shot, th = e.q): Look {
  const ps = decode(e);
  return { ps, size: sizeOf(Math.max(1, ps.length), e.m), m: e.m, th, light: e.l, rainbow: allColors(ps.map((p) => p.c)), glit: e.f & 2 ? 0.9 : 0, gt: 0.3, bloom: 0, shiro: e.f & 1, wave: null };
}
/** もようの 名前（いちばん 多い 色と 形から） */
const HUE = ["りんごいろの", "みかんいろの", "レモンいろの", "わかばいろの", "そらいろの", "うみいろの", "ぶどういろの", "さくらいろの"];
const THING = [
  ["やまやま", "ギザギザ", "とんがりぼうし"], ["まど", "つみき", "タイル"], ["あわ", "ビーだま", "しゃぼんだま"], ["ながれぼし", "ほしぞら", "ほしまつり"],
  ["はなたば", "はなばたけ", "はなかざり"], ["あめつぶ", "ふんすい", "シャンデリア"], ["かざぐるま", "あやとり", "はなび"], ["しろの わ", "しろの ダンス", "しろの おまつり"],
];
export function nameOf(e: Shot) {
  const ps = decode(e);
  if (!ps.length) return "まっしろな ゆき";
  const top = (f: (p: Piece) => number, n: number) => {
    const c = new Array<number>(n).fill(0);
    for (const p of ps) c[f(p)]++;
    return c.indexOf(Math.max(...c));
  };
  return `${allColors(ps.map((p) => p.c)) ? "にじいろの" : HUE[top((p) => p.c, 8)]} ${THING[top((p) => p.s, SHAPE_N)][MIRRORS.indexOf(e.m)]}`;
}

/** まるい もようだけ（アルバムの 小さな 絵） */
export function drawRound(c: Ctx, S: number, e: Shot) {
  const sc = createScope(S / 2);
  c.clearRect(0, 0, S, S);
  sc.draw(c, S / 2, S / 2, lookOf(e));
  sc.dispose();
}
/** しかくい しゃしん（白い 紙の わく・名前・日づけ）。S は 1 辺の 画素 */
export function drawPhoto(c: Ctx, S: number, e: Shot, font: string) {
  const u = S / 1080;
  const X = 540 * u;
  const Y = 486 * u;
  const R = 424 * u;
  const ps = decode(e);
  c.save();
  c.fillStyle = "#fdfcf8";
  c.fillRect(0, 0, S, S);
  const r = rng(53);
  c.lineWidth = Math.max(0.6, 1.4 * u);
  for (let i = 0; i < 260; i++) {
    const a = r() * TAU;
    const x = r() * S;
    const y = r() * S;
    const l = (8 + r() * 26) * u;
    c.strokeStyle = i % 2 ? "rgb(150 132 96 / 0.13)" : "rgb(255 255 255 / 0.9)";
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.4, x + Math.cos(a) * l * 1.4, y + Math.sin(a) * l * 1.4);
    c.stroke();
  }
  // すみの かざり（つつに いれた 紙）
  const deco = [...new Map(ps.map((p) => [p.s * 8 + p.c, p])).values()].filter((p) => p.s !== FACE && p.s !== 6).slice(0, 3);
  for (const [fx, fy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    deco.forEach((p, i) => {
      c.save();
      c.translate(fx > 0 ? [66, 138, 62][i] * u : S - [66, 138, 62][i] * u, fy > 0 ? [66, 60, 138][i] * u : S - [66, 60, 138][i] * u);
      c.scale(fx, fy);
      c.rotate([-0.7, 0.35, -1.2][i]);
      paintPiece(c, p.s, p.c, [36, 22, 22][i] * u, false);
      c.restore();
    });
  }
  // まるい あなから もようが 見える
  const sc = createScope(R);
  c.save();
  c.beginPath();
  c.arc(X, Y, R, 0, TAU);
  c.clip();
  sc.draw(c, X, Y, lookOf(e));
  const g = c.createRadialGradient(X, Y - 6 * u, R * 0.9, X, Y, R);
  g.addColorStop(0, "rgb(20 24 60 / 0)");
  g.addColorStop(1, "rgb(20 24 60 / 0.3)");
  c.fillStyle = g;
  c.fillRect(X - R, Y - R, R * 2, R * 2);
  c.restore();
  sc.dispose();
  c.strokeStyle = "#ffffff";
  c.lineWidth = 9 * u;
  c.beginPath();
  c.arc(X, Y, R + 4 * u, 0, TAU);
  c.stroke();
  c.strokeStyle = "rgb(31 37 71 / 0.22)";
  c.lineWidth = 2 * u;
  c.beginPath();
  c.arc(X, Y, R + 9 * u, 0, TAU);
  c.stroke();
  // 名前と 日づけ
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = "#1f2547";
  c.font = `400 ${50 * u}px ${font}`;
  const name = nameOf(e);
  c.font = `400 ${50 * u * Math.min(1, (700 * u) / c.measureText(name).width)}px ${font}`;
  c.fillText(name, X, 992 * u);
  c.fillStyle = "#5a628a";
  c.font = `400 ${27 * u}px ${font}`;
  c.fillText(`白紙まんげきょう　${e.d.replaceAll("-", ".")}`, X, 1042 * u);
  c.restore();
}

type Mat = readonly [number, number, number, number, number, number];
const mul = (p: Mat, q: Mat): Mat => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const on = (t: Mat, p: XY): XY => [t[0] * p[0] + t[2] * p[1] + t[4], t[1] * p[0] + t[3] * p[1] + t[5]];
/** 線 p-q で うらがえす */
function mirror(p: XY, q: XY): Mat {
  const a = 2 * Math.atan2(q[1] - p[1], q[0] - p[0]);
  const co = Math.cos(a);
  const si = Math.sin(a);
  return [co, si, si, -co, p[0] - co * p[0] - si * p[1], p[1] - si * p[0] + co * p[1]];
}
/** スマホの かべがみ（三角を、3 まいの かがみに うつした ように どこまでも ならべる）。W × H 画素 */
export function drawWall(c: Ctx, W: number, H: number, e: Shot) {
  const A = TAU / e.m;
  const R = W * (e.m === 12 ? 0.74 : 0.64);
  const far = e.m === 6 ? 1 : e.m === 8 ? 1.12 : 1.05;
  const near = e.m === 6 ? far : far * Math.cos(A);
  const tri: readonly XY[] = [[0, 0], [far, 0], [near * Math.cos(A), near * Math.sin(A)]];
  const sc = createScope(Math.ceil(R * 1.14));
  const v = lookOf(e, 0);
  // くさびは 半径 1 より 外まで つかう ので、ふちの 虹は なし
  const k = R / sc.R;
  sc.paintWedge({ ...v, rainbow: false, ps: v.ps.map((p) => ({ ...p, x: p.x * k, y: p.y * k })), size: v.size * k });
  const flip = [mirror(tri[0], tri[1]), mirror(tri[0], tri[2]), mirror(tri[1], tri[2])];
  const todo: Mat[] = [[0, -R, R, 0, W / 2, H * 0.56]];
  const seen = new Set<string>();
  const key = (t: Mat) => {
    const m = on(t, [(tri[1][0] + tri[2][0]) / 3, tri[2][1] / 3]);
    return { m, id: `${Math.round(m[0] / 4)},${Math.round(m[1] / 4)}` };
  };
  seen.add(key(todo[0]).id);
  const b = 0.8 / R;
  while (todo.length) {
    const t = todo.pop()!;
    c.save();
    c.beginPath();
    const mid: XY = [(tri[1][0] + tri[2][0]) / 3, tri[2][1] / 3];
    for (const p of tri) {
      // すきまの 線が 出ない ように、すこし 大きく
      const d = Math.hypot(p[0] - mid[0], p[1] - mid[1]);
      const q = on(t, [p[0] + ((p[0] - mid[0]) / d) * b * 2, p[1] + ((p[1] - mid[1]) / d) * b * 2]);
      c.lineTo(q[0], q[1]);
    }
    c.clip();
    c.transform(t[0] / R, t[1] / R, t[2] / R, t[3] / R, t[4], t[5]);
    c.drawImage(sc.wedge, -sc.pad, -sc.pad);
    c.restore();
    for (const f of flip) {
      const n = mul(t, f);
      const { m, id } = key(n);
      if (seen.has(id) || m[0] < -R * 0.6 || m[0] > W + R * 0.6 || m[1] < -R * 0.6 || m[1] > H + R * 0.6 || seen.size > 900) continue;
      seen.add(id);
      todo.push(n);
    }
  }
  sc.dispose();
  // 時計が 読みやすい ように、上を すこし うすく
  const g = c.createLinearGradient(0, 0, 0, H * 0.34);
  const veil = e.l === "yoru" ? "8 10 34" : e.l === "yuu" ? "255 240 214" : "255 255 255";
  g.addColorStop(0, `rgb(${veil} / 0.62)`);
  g.addColorStop(0.55, `rgb(${veil} / 0.4)`);
  g.addColorStop(1, `rgb(${veil} / 0)`);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H * 0.34);
}
