/*
 * 白紙かきぞめの ふでと すみ（secret-kakizome.tsx から つかう）。v0.51.0（2026-12-14 ユーザー「21 周目も足す」）
 * - 紙は 240 × 330（半紙の mm と だいたい おなじ）。1 本の 線＝ゆびの 点（x, y, 時間）の ならび。同じ 点なら いつも 同じ 絵
 *   （ひとつ もどす・画面の 大きさが かわる・画像に する ときは、点から 描き直す）
 * - 太さは はやさで きまる（ゆっくり＝ふとい・はやい＝ほそい。はやさは 画面の px で はかる＝小さい 画面でも 同じ 手の はやさで 同じ 太さ）。
 *   ふでを 止めて いると すみが じわっと ひろがる（にじみ）
 * - 毛 16 本の 線と、まん中の やわらかい 丸（すみが ある あいだ）。すみが へる・はやく うごかすと、はしの 毛から かすれる（かすれ）
 * - はなす とき：はやければ すっと ぬける（はらい）、とまって いれば まるく おわる（とめ）
 * - 先生の 朱（はなまる・まる・ぐるぐる）と、お手本を なぞる 点（ふでおろしの「ため」・とめ・はらいの はやさ）も ここで つくる
 * - 点数：4 × 4 の マス（60 × 83）で、すみと お手本の かさなりを くらべる（はみ出しにも たりないにも やさしい。大きさ・場所が ずれても、形で もう一度）
 */
import type { Model, Stk } from "./secret-kakizome-data";
import { fbm, hexRgb, rng, smooth } from "./opening/util";

export const PW = 240;
export const PH = 330;
/** すみの 色（0〜7 白い バンダナの 8 色・8 黒・9 先生の 朱） */
export const INKS = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4", "#17171d", "#e4462b"] as const;
export const SUMI = 8;
export const SHU = 9;
export const MINCHO = '"Hiragino Mincho ProN", "Hiragino Mincho Pro", "Yu Mincho", YuMincho, "Noto Serif JP", "Noto Serif CJK JP", "Source Han Serif JP", "MS PMincho", serif';

/** 1 本の 線（p：x, y, ミリ秒 の くりかえし・k：書いた ときの 1 単位の 画面 px・ink：はじめの すみ 0〜1・c：色・s：たね・m：太さの 倍） */
export type Stroke = { p: number[]; k: number; ink: number; c: number; s: number; m?: number };
/** 書きおわった 線の ようす（しろ・ぶんちんが 見る） */
export type Done = { ink: number; len: number; pool: number; harai: boolean; v: number; top: number };

const [W_MAX, W_MIN, V_HALF, AREA, NB, TAIL] = [21, 5, 430, 18000, 16, 0.035];
const ALPHA = [1, 0.6, 0.28];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ───── すみの 丸（色ごとに 1 回 つくる） ───── */

const SPR = 64;
function sprite(c: number, edge: (dx: number, dy: number, d: number) => number) {
  const cv = Object.assign(document.createElement("canvas"), { width: SPR, height: SPR });
  const x = cv.getContext("2d");
  if (!x) return cv;
  const img = x.createImageData(SPR, SPR);
  const [r, g, b] = hexRgb(INKS[c]).map((v) => Math.round(v * 255));
  for (let j = 0, k = 0; j < SPR; j++)
    for (let i = 0; i < SPR; i++, k += 4) {
      const [dx, dy] = [(i + 0.5) / (SPR / 2) - 1, (j + 0.5) / (SPR / 2) - 1];
      [img.data[k], img.data[k + 1], img.data[k + 2]] = [r, g, b];
      img.data[k + 3] = Math.round(255 * clamp(edge(dx, dy, Math.hypot(dx, dy)), 0, 1));
    }
  x.putImageData(img, 0, 0);
  return cv;
}
type Kit = { dab: HTMLCanvasElement; blot: HTMLCanvasElement };
const kits = new Map<number, Kit>();
function kitOf(c: number): Kit {
  let k = kits.get(c);
  if (!k) {
    k = {
      // ふでの 丸（ふちが すこし ざらざら）・にじみ（ふちが ぼやけて でこぼこ）
      dab: sprite(c, (dx, dy, d) => 1 - smooth((d - 0.7 + (fbm(dx * 5 + 3, dy * 5) - 0.5) * 0.2) / 0.28)),
      blot: sprite(c, (dx, dy, d) => 1 - smooth((d - 0.28 + (fbm(dx * 3.2 + 9, dy * 3.2 + 1) - 0.5) * 0.55) / 0.68)),
    };
    kits.set(c, k);
  }
  return k;
}

/* ───── ふで（1 本の 線を 描く。feed で 点を 1 つずつ・end で はなす） ───── */

export function pen(x: CanvasRenderingContext2D, sc: number, st: Stroke) {
  const R = rng(st.s);
  const kit = kitOf(st.c);
  const mul = st.m ?? 1;
  const bs = Array.from({ length: NB }, (_, i) => {
    const s = -1 + (2 * i + 1) / NB + (R() - 0.5) * 0.1;
    return { s, thr: Math.min(0.5, 0.05 + 0.3 * Math.abs(s) ** 1.3 + R() * 0.12), j: 0.9 + R() * 0.14, on: true, ok: false, x: 0, y: 0 };
  });
  const seg: number[][] = [[], [], []];
  let [L, n, px, py, pt, tm, mx, my, v, ux, uy, om] = [st.ink, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0];
  let [w, w0, pr, prd, len, pool, vmax, top] = [W_MAX * 0.62 * mul, 0, 0, 0, 0, 0, 0, PH];
  const wetOf = () => L * (1 - 0.55 * smooth((v - 500) / 1000));
  const coreOf = (wet: number) => smooth((wet - 0.16) / 0.26);
  function dab(s: HTMLCanvasElement, cx: number, cy: number, r: number, a: number, rot = 0) {
    if (a < 0.01 || r < 0.05) return;
    const d = r * sc * 2;
    x.globalAlpha = Math.min(1, a);
    if (!rot) return x.drawImage(s, cx * sc - d / 2, cy * sc - d / 2, d, d);
    // その場で まわす（もとの ずれ＝かけじくの 紙の 位置は そのまま）
    const [ox, oy] = [cx * sc, cy * sc];
    x.translate(ox, oy);
    x.rotate(rot);
    x.drawImage(s, -d / 2, -d / 2, d, d);
    x.rotate(-rot);
    x.translate(-ox, -oy);
  }
  /** 毛の 線を まとめて 描く（こさ 3 だん） */
  function flush() {
    x.lineWidth = Math.max(0.7, (w * sc * 2.1) / NB);
    x.strokeStyle = INKS[st.c];
    seg.forEach((q, b) => {
      if (!q.length) return;
      x.globalAlpha = ALPHA[b];
      // うすい 毛は 先を まるく しない（こまの さかいめで 2 回 ぬって つぶに なる）
      x.lineCap = b ? "butt" : "round";
      x.beginPath();
      for (let i = 0; i < q.length; i += 4) {
        x.moveTo(q[i] * sc, q[i + 1] * sc);
        x.lineTo(q[i + 2] * sc, q[i + 3] * sc);
      }
      x.stroke();
      q.length = 0;
    });
    x.globalAlpha = 1;
  }
  /** ふでの 1 歩（q：場所・t：むき・ds：すすんだ 長さ・wq：太さ・spread：毛の ひろがり） */
  function step(qx: number, qy: number, tx: number, ty: number, ds: number, wq: number, wet: number, spread: number, jump: boolean) {
    L = Math.max(0, L - (ds * wq) / AREA);
    const core = coreOf(wet);
    // 丸は 毎回 まわす（ふちの でこぼこが そろうと、すじに なる）
    if (core > 0.02) dab(kit.dab, qx, qy, wq * 0.43, core * 0.9, 0.01 + R() * 6.28);
    const hw = wq * 0.5 * spread;
    for (const b of bs) {
      const [bx, by] = [qx - ty * b.s * hw * b.j, qy + tx * b.s * hw * b.j];
      const a = smooth((wet - b.thr + 0.05) / 0.15);
      b.on = a > 0.97 ? true : a < 0.03 ? false : b.on ? R() < 0.9 + 0.1 * a : R() < 0.3 * a;
      if (b.on && b.ok && !jump) seg[a > 0.97 ? 0 : a > 0.5 ? 1 : 2].push(b.x, b.y, bx, by);
      [b.x, b.y, b.ok] = [bx, by, true];
    }
    if (qy < top) top = qy;
  }
  /** a から e へ（c を ひっぱる 2 次の 曲線）。太さは wa → we */
  function curve(ax: number, ay: number, cx: number, cy: number, ex: number, ey: number, wa: number, we: number, jump: boolean) {
    const n = Math.max(1, Math.ceil((Math.hypot(cx - ax, cy - ay) + Math.hypot(ex - cx, ey - cy)) / Math.max(0.45, Math.min(wa, we) * 0.13)));
    let [lx, ly] = [ax, ay];
    for (let i = 1; i <= n; i++) {
      const [u, iu] = [i / n, 1 - i / n];
      const [qx, qy] = [iu * iu * ax + 2 * iu * u * cx + u * u * ex, iu * iu * ay + 2 * iu * u * cy + u * u * ey];
      let [tx, ty] = [iu * (cx - ax) + u * (ex - cx), iu * (cy - ay) + u * (ey - cy)];
      const tl = Math.hypot(tx, ty);
      [tx, ty] = tl > 1e-6 ? [tx / tl, ty / tl] : [ux, uy];
      step(qx, qy, tx, ty, Math.hypot(qx - lx, qy - ly), wa + (we - wa) * u, wetOf(), 1, jump && i === 1);
      [lx, ly] = [qx, qy];
    }
  }
  /** 止まって いる あいだの にじみ */
  function soak(dt: number) {
    if (!pr) pr = prd = w * 0.45;
    pr += ((w * 0.62 + 3) * (0.3 + 0.7 * L) - pr) * (1 - Math.exp(-dt / 700));
    L = Math.max(0, L - dt * 0.00011);
    if (pr - prd > 0.3 && L > 0.04) {
      [prd, pool] = [pr, Math.max(pool, pr)];
      dab(kit.blot, px, py, pr * 1.35, 0.1 * L, R() * 6.28);
      dab(kit.dab, px, py, pr * 0.92, 0.25 * L);
    }
  }
  return {
    feed(fx: number, fy: number, t: number) {
      if (!n++) {
        [px, py, mx, my, pt, tm, w0] = [fx, fy, fx, fy, t, t, w];
        dab(kit.dab, fx, fy, w * 0.42, coreOf(L) * 0.9);
        top = Math.min(top, fy);
        return;
      }
      const [dx, dy] = [fx - px, fy - py];
      const [d, dt] = [Math.hypot(dx, dy), Math.max(4, t - pt)];
      pt = t;
      v += ((d / Math.max(4, t - tm)) * 1000 * st.k - v) * (1 - Math.exp(-dt / 70));
      vmax = Math.max(vmax, v);
      w += ((W_MIN + (W_MAX - W_MIN) / (1 + (v / V_HALF) ** 1.6)) * mul - w) * (1 - Math.exp(-dt / 55));
      if (d < 0.35) {
        if (t - tm > 70) soak(dt);
        return;
      }
      const [tx, ty] = [dx / d, dy / d];
      const turn = Math.atan2(ux * ty - uy * tx, ux * tx + uy * ty);
      om += (clamp(turn / d, -0.2, 0.2) - om) * 0.35;
      const jump = Math.abs(turn) > 1.9 && n > 2;
      [ux, uy] = [tx, ty];
      const [ex, ey] = [(px + fx) / 2, (py + fy) / 2];
      curve(mx, my, px, py, ex, ey, w0, w, jump);
      [mx, my, px, py, w0, tm, pr] = [ex, ey, fx, fy, w, t, 0];
      len += d;
      flush();
    },
    end(): Done {
      const wet = wetOf();
      let harai = false;
      if (n > 1) curve(mx, my, mx, my, px, py, w0, w, false);
      const still = pt - tm >= 90;
      if (n > 1 && !still && v > 260) {
        // ぬく（はやい ときは 長く・ほそく・かすれて。おそい ときは みじかく）
        harai = v > 620;
        const T = harai ? clamp((v / st.k) * TAIL, 6, 34) * Math.min(1, mul * 1.6) : 5;
        const m = Math.ceil(T / 0.7);
        let [qx, qy, tx, ty] = [px, py, ux, uy];
        for (let i = 1; i <= m; i++) {
          const [u, a] = [i / m, clamp(om * (T / m), -0.06, 0.06)];
          [tx, ty] = [tx * Math.cos(a) - ty * Math.sin(a), tx * Math.sin(a) + ty * Math.cos(a)];
          [qx, qy] = [qx + tx * (T / m), qy + ty * (T / m)];
          step(qx, qy, tx, ty, T / m, harai ? w * (1 - u) ** 1.3 : w * (1 - 0.55 * u), wet * (1 - (harai ? 0.75 : 0.3) * u), 1 + (harai ? 0.45 : 0) * u, false);
        }
      } else dab(kit.dab, px, py, w * 0.5, coreOf(wet) * 0.95); // とめ（まるく）
      flush();
      return { ink: L, len, pool, harai, v: vmax, top };
    },
  };
}

/** 線を 1 本 さいごまで 描く */
export function replay(x: CanvasRenderingContext2D, sc: number, st: Stroke): Done {
  const p = pen(x, sc, st);
  for (let i = 0; i < st.p.length; i += 3) p.feed(st.p[i], st.p[i + 1], st.p[i + 2]);
  return p.end();
}

/* ───── お手本の 字（明朝。1 字は まん中、2 字は たてに） ───── */

export type Glyph = { ch: string; x: number; y: number; size: number };
export const glyphsOf = (m: Model): Glyph[] =>
  m.ch.length > 1 ? [...m.ch].map((ch, i) => ({ ch, x: PW / 2, y: 112 + i * 128, size: 122 })) : [{ ch: m.ch, x: PW / 2, y: 180, size: 196 }];
let meter: CanvasRenderingContext2D | null = null;
/** 字の 四角（紙の 単位。字の 形の はし） */
export function glyphBox(g: Glyph): [number, number, number, number] {
  meter ??= document.createElement("canvas").getContext("2d");
  if (!meter) return [g.x - g.size * 0.4, g.y - g.size * 0.4, g.x + g.size * 0.4, g.y + g.size * 0.4];
  meter.font = `${g.size}px ${MINCHO}`;
  meter.textAlign = "center";
  meter.textBaseline = "middle";
  const t = meter.measureText(g.ch);
  return [g.x - t.actualBoundingBoxLeft, g.y - t.actualBoundingBoxAscent, g.x + t.actualBoundingBoxRight, g.y + t.actualBoundingBoxDescent];
}
/** 字を 描く（fat：太らせる 線の 太さ。紙の 単位） */
export function drawGlyphs(x: CanvasRenderingContext2D, sc: number, gs: readonly Glyph[], color: string, fat: number) {
  x.fillStyle = x.strokeStyle = color;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.lineJoin = "round";
  for (const g of gs) {
    x.font = `${g.size * sc}px ${MINCHO}`;
    x.fillText(g.ch, g.x * sc, g.y * sc);
    if (fat > 0) {
      x.lineWidth = fat * sc;
      x.strokeText(g.ch, g.x * sc, g.y * sc);
    }
  }
}

/* ───── 点数（4 × 4 の マス） ───── */

export const [AW, AH] = [60, 83];
const CELL = PW / AW;
const small = () => Object.assign(document.createElement("canvas"), { width: AW, height: AH }).getContext("2d", { willReadFrequently: true });
/** こい マス（1）・うすい マス（0） */
function cells(x: CanvasRenderingContext2D, thr: number) {
  const d = x.getImageData(0, 0, AW, AH).data;
  const o = new Uint8Array(AW * AH);
  for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3] > thr ? 1 : 0;
  return o;
}
/** すみの マス（いまの 紙の canvas を 小さく して） */
export function inkCells(cv: HTMLCanvasElement) {
  const x = small();
  if (!x) return new Uint8Array(AW * AH);
  x.imageSmoothingQuality = "high";
  x.drawImage(cv, 0, 0, AW, PH / CELL);
  return cells(x, 60);
}
/** お手本の マス（fat：太らせる。紙の 単位） */
export function glyphCells(gs: readonly Glyph[], fat: number) {
  const x = small();
  if (!x) return new Uint8Array(AW * AH);
  drawGlyphs(x, 1 / CELL, gs, "#000", fat);
  return cells(x, 70);
}
const count = (m: Uint8Array) => m.reduce((s, v) => s + v, 0);
function grow(m: Uint8Array, r: number) {
  const o = new Uint8Array(m.length);
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      if (!m[y * AW + x]) continue;
      for (let j = Math.max(0, y - r); j <= Math.min(AH - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(AW - 1, x + r); i++) o[j * AW + i] = 1;
    }
  return o;
}
/** マスの ある 四角（x0, y0, x1, y1。なければ null） */
export function boxOf(m: Uint8Array): [number, number, number, number] | null {
  let [x0, y0, x1, y1] = [AW, AH, -1, -1];
  m.forEach((v, i) => {
    if (!v) return;
    const [x, y] = [i % AW, Math.floor(i / AW)];
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  });
  return x1 < 0 ? null : [x0, y0, x1, y1];
}
/**
 * r：字の マスの うち すみが ある（ちかい）わりあい・p：すみの マスの うち 字に ちかい わりあい・q：すみ ÷ 字・
 * f：字の すきま（字の 四角の 中で 字から はなれた マス）に すみが ある わりあい（ぬりつぶし・ちがう 字で ふえる）
 */
function fit(ink: Uint8Array, mod: Uint8Array, bm: readonly number[] | null) {
  const [ni, nm] = [count(ink), count(mod)];
  if (!ni || !nm || !bm) return { r: 0, p: 0, q: 0, f: 0, s: 0 };
  const [ig, mg, m1] = [grow(ink, 1), grow(mod, 2), grow(mod, 1)];
  let [r, p, hole, hit] = [0, 0, 0, 0];
  for (let i = 0; i < ink.length; i++) {
    if (mod[i] && ig[i]) r++;
    if (ink[i] && mg[i]) p++;
    const x = i % AW;
    const y = (i - x) / AW;
    if (!m1[i] && x >= bm[0] && x <= bm[2] && y >= bm[1] && y <= bm[3]) {
      hole++;
      if (ink[i]) hit++;
    }
  }
  const [R, P, q, f] = [r / nm, p / ni, ni / nm, hit / Math.max(1, hole)];
  // すみが 字より ずっと 多い・すきまが うまる ときは へらす（「一」の ような ほそながい 字は すきまを 見ない）
  const thin = Math.max((bm[2] - bm[0] + 1) / (bm[3] - bm[1] + 1), (bm[3] - bm[1] + 1) / (bm[2] - bm[0] + 1)) > 3;
  const k = Math.min(1, (2.6 / q) ** 0.8) * (hole < 16 || thin ? 1 : clamp(1 - (f - 0.18) * 1.7, 0.2, 1));
  return { r: R, p: P, q, f, s: R ** 0.55 * P ** 0.45 * k };
}
/** くらべる（s：0〜1・why：「もう すこし」の ときの ひとこと） */
export function judge(ink: Uint8Array, mod: Uint8Array) {
  const bm = boxOf(mod);
  const a = fit(ink, mod, bm);
  const bi = boxOf(ink);
  let s = a.s;
  if (bi && bm) {
    // 形で もう一度（すみの 四角を お手本の 四角に のばして）。形が にて いる ときだけ（たて よこの わりあいが ちがう らくがきは のばさない）
    const [iw, ih, mw, mh] = [bi[2] - bi[0] + 1, bi[3] - bi[1] + 1, bm[2] - bm[0] + 1, bm[3] - bm[1] + 1];
    const ar = iw / ih / (mw / mh);
    if (iw >= mw * 0.3 && ih >= mh * 0.3 && ar < 1.5 && ar > 1 / 1.5) {
      const moved = new Uint8Array(ink.length);
      for (let y = bm[1]; y <= bm[3]; y++)
        for (let x = bm[0]; x <= bm[2]; x++) moved[y * AW + x] = ink[(bi[1] + Math.floor(((y - bm[1]) * ih) / mh)) * AW + bi[0] + Math.floor(((x - bm[0]) * iw) / mw)];
      s = Math.max(s, fit(moved, mod, bm).s * 0.85);
    }
  }
  const area = (b: number[] | null) => (b ? (b[2] - b[0] + 1) * (b[3] - b[1] + 1) : 0);
  const why = count(ink) < count(mod) * 0.3 ? "few" : area(bi) < area(bm) * 0.3 ? "small" : a.p < 0.45 || a.q > 2.6 || a.f > 0.35 ? (a.r < 0.4 ? "off" : "blob") : "few";
  return { s, why: why as "few" | "small" | "off" | "blob", r: a.r, p: a.p, q: a.q, f: a.f, raw: a.s };
}
/** 点数 → 3 はなまる・2 まる・1 もう すこし（はなまるは、お手本の 7 わりくらいに すみが ある ときだけ） */
export const gradeOf = (s: number, r = 1) => (s >= 0.62 && r >= 0.68 ? 3 : s >= 0.42 ? 2 : 1);

/* ───── 点の ならびを つくる（お手本を なぞる・先生の 朱） ───── */

/** なめらかな 線（Catmull-Rom）。p は x, y の くりかえし */
function spline(p: readonly number[]) {
  const q: number[] = [];
  const at = (i: number) => {
    const k = clamp(i, 0, p.length / 2 - 1) * 2;
    return [p[k], p[k + 1]];
  };
  for (let i = 0; i < p.length / 2 - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < 10; s++) {
      const u = s / 10;
      const f = (k: number) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
      q.push(f(0), f(1));
    }
  }
  q.push(p[p.length - 2], p[p.length - 1]);
  return q;
}
/**
 * 線に そって ふでを うごかす 点（x, y, ms）。k：画面 px / 単位。
 * はじめに すこし ためて（ふでおろし）、まん中は ふつうの はやさ、おわりは とめ（ゆっくり → 止まる）か はらい（はやく）
 */
export function walk(p: readonly number[], k: number, end: 0 | 1, speed = 1) {
  const q = spline(p);
  const acc = [0];
  for (let i = 2; i < q.length; i += 2) acc.push(acc[acc.length - 1] + Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]));
  // はらいは、はなした あとの「ぬけ」の ぶん 手前で はなす
  const total = acc[acc.length - 1] - (end ? Math.min(acc[acc.length - 1] * 0.3, 0.7 * clamp(((990 * speed) / k) * TAIL, 6, 34)) : 0);
  // ふでおろしの「ため」（みじかい 線は みじかく）
  const hold = total < 24 ? 40 : 90;
  const out = [q[0], q[1], 0, q[0], q[1], hold / 2, q[0], q[1], hold];
  let [t, s, j] = [hold, 0, 0];
  while (s < total) {
    const u = s / total;
    const px = (160 + 220 * smooth(u / 0.25)) * (end ? 1 + 2.6 * smooth((u - 0.55) / 0.4) : 1 - 0.75 * smooth((u - 0.75) / 0.25));
    s = Math.min(total, s + (px * speed * 0.016) / k);
    t += 16;
    while (j < acc.length - 2 && acc[j + 1] < s) j++;
    const f = (s - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]);
    out.push(q[j * 2] + (q[j * 2 + 2] - q[j * 2]) * f, q[j * 2 + 1] + (q[j * 2 + 3] - q[j * 2 + 1]) * f, t);
  }
  if (!end) for (let r = 1; r <= 3; r++) out.push(q[q.length - 2], q[q.length - 1], t + 45 * r);
  return out;
}
/** お手本の 線を、ほんとうの 字の 四角（紙の 単位）に あわせる。jit：てぶれ（0 で ぴったり） */
export function tracesOf(m: Model, jit = 0, rnd = Math.random): Stk[] {
  const gs = glyphsOf(m);
  return m.s.flatMap((strokes, ci) => {
    const g = gs[ci];
    if (!g) return [];
    // 字の 四角（0〜100）→ 紙の 上
    const [x0, y0, x1, y1] = glyphBox(g);
    return strokes.map((s) => {
      const [jx, jy] = [(rnd() - 0.5) * jit, (rnd() - 0.5) * jit];
      return { e: s.e, p: s.p.map((v, i) => (i % 2 === 0 ? x0 + ((x1 - x0) * v) / 100 + jx : y0 + ((y1 - y0) * v) / 100 + jy)) };
    });
  });
}
/** 先生の 朱の 線（g：3 はなまる・2 まる・1 ぐるぐる）。はやい 手で さっと（さいごは はらい） */
export function markOf(g: number, cx: number, cy: number): number[] {
  const pts: number[] = [];
  const spiral = (x: number, y: number, r0: number, r1: number, turns: number, a0: number) => {
    const n = Math.ceil(turns * 40);
    for (let i = 0; i <= n; i++) {
      const a = a0 - (i / n) * turns * Math.PI * 2;
      const r = r0 + (r1 - r0) * (i / n);
      pts.push(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.94);
    }
  };
  if (g === 3) {
    spiral(cx, cy, 3, 34, 2.1, -Math.PI / 2);
    // 花びら 7 まい（うずまきの つづきから）
    const a0 = Math.atan2(pts[pts.length - 1] - cy, pts[pts.length - 2] - cx);
    for (let i = 1; i <= 160; i++) {
      const a = a0 - (i / 140) * Math.PI * 2;
      const r = 44 + 22 * Math.abs(Math.sin((7 * (a - a0)) / 2)) ** 0.8;
      pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.94);
    }
  } else if (g === 2) {
    // 字を ぐるっと かこむ 大きな まる（1 時の ところから、すこし かさねて）
    for (let i = 0; i <= 96; i++) {
      const a = -Math.PI / 3 - (i / 84) * Math.PI * 2;
      pts.push(cx + Math.cos(a) * 96, cy + Math.sin(a) * 108);
    }
  } else spiral(cx, cy, 4, 28, 2.2, -Math.PI / 2);
  // 1 単位 1.6 px・1 秒に 420 単位くらい（さいごは はやく＝はらい）
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < pts.length; i += 2) {
    if (i) t += (Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]) / (420 + (i > pts.length * 0.9 ? 600 : 0))) * 1000;
    out.push(pts[i], pts[i + 1], t);
  }
  return out;
}

/* ───── 紙・かけじく（画像） ───── */

/** 紙の すじ（160 × 160 の くりかえし） */
export function paperTile() {
  const cv = Object.assign(document.createElement("canvas"), { width: 160, height: 160 });
  const x = cv.getContext("2d");
  if (!x) return cv;
  x.fillStyle = "#fbf8f0";
  x.fillRect(0, 0, 160, 160);
  const r = rng(51);
  for (let i = 0; i < 140; i++) {
    const [a, l, px, py] = [r() * Math.PI, 4 + r() * 14, r() * 160, r() * 160];
    x.strokeStyle = r() < 0.5 ? "rgb(214 204 184 / 0.2)" : "rgb(255 255 255 / 0.8)";
    x.lineWidth = 0.6 + r() * 0.8;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + (r() - 0.5) * 4, py + Math.sin(a) * l * 0.5 + (r() - 0.5) * 4, px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  return cv;
}
/** しろの はんこ（朱の 四角に 白い「しろ」） */
function seal(x: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  x.save();
  x.translate(cx, cy);
  x.rotate(-0.05);
  x.fillStyle = "#cc3a2d";
  x.beginPath();
  x.roundRect(-s / 2, -s / 2, s, s, s * 0.08);
  x.fill();
  x.strokeStyle = x.fillStyle = "#fbf6ec";
  x.lineWidth = s * 0.045;
  x.strokeRect(-s * 0.4, -s * 0.4, s * 0.8, s * 0.8);
  x.font = `bold ${s * 0.36}px ${MINCHO}`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("し", 0, -s * 0.17);
  x.fillText("ろ", 0, s * 0.19);
  // おした あとの かすれ
  const r = rng(8);
  x.globalAlpha = 0.5;
  for (let i = 0; i < 40; i++) x.fillRect((r() - 0.5) * s, (r() - 0.5) * s, 1 + r() * s * 0.03, 1 + r() * s * 0.02);
  x.restore();
}
/** かけじくの 絵（kabe：かべ・紙は 240 × 330 を 2.4 ばい。draw で 紙の 上に すみを 描く） */
export function scrollCanvas(tile: HTMLCanvasElement, draw: (x: CanvasRenderingContext2D, sc: number) => void) {
  const S = 2.4;
  const [pw, ph] = [PW * S, PH * S];
  const [W, H] = [880, 1390];
  const sw = pw + 128;
  const L = (W - sw) / 2;
  const cv = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const x = cv.getContext("2d");
  if (!x) return cv;
  const wall = x.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, "#f2eadb");
  wall.addColorStop(1, "#e2d5bd");
  x.fillStyle = wall;
  x.fillRect(0, 0, W, H);
  // ひもと くぎ
  x.strokeStyle = "#6b4a2a";
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(L + 110, 124);
  x.lineTo(W / 2, 42);
  x.lineTo(L + sw - 110, 124);
  x.stroke();
  x.fillStyle = "#8a6a3a";
  x.beginPath();
  x.arc(W / 2, 40, 7, 0, Math.PI * 2);
  x.fill();
  // 天地（かげ つき）・中まわし・一文字
  x.save();
  x.shadowColor = "rgb(60 40 20 / 0.35)";
  x.shadowBlur = 26;
  x.shadowOffsetY = 10;
  x.fillStyle = "#d5dcea";
  x.fillRect(L, 130, sw, 1186);
  x.restore();
  x.fillStyle = "#c3cce0";
  for (let yy = 140; yy < 1310; yy += 18) for (let xx = L + 9 + ((yy / 18) % 2) * 9; xx < L + sw; xx += 18) x.fillRect(xx, yy, 3, 3);
  const [fx, fy, fw, fh] = [L + 26, 322, sw - 52, ph + 104];
  x.fillStyle = "#26315f";
  x.fillRect(fx, fy, fw, fh);
  x.fillStyle = "rgb(201 162 74 / 0.35)";
  for (let yy = fy + 7; yy < fy + fh; yy += 14) for (let xx = fx + 7; xx < fx + fw; xx += 14) x.fillRect(xx, yy, 2, 2);
  x.fillStyle = "#c9a24a";
  x.fillRect(fx, fy + 36, fw, 16);
  x.fillRect(fx, fy + 52 + ph, fw, 16);
  // ふうたい（上から 2 本）
  x.fillStyle = "#26315f";
  for (const xx of [L + sw * 0.3 - 11, L + sw * 0.7 - 11]) x.fillRect(xx, 136, 22, 170);
  // 紙と すみ
  const [ox, oy] = [L + 64, fy + 52];
  x.save();
  x.translate(ox, oy);
  const pat = x.createPattern(tile, "repeat");
  x.fillStyle = pat ?? "#fbf8f0";
  x.fillRect(0, 0, pw, ph);
  draw(x, S);
  x.restore();
  seal(x, ox + 30 * S, oy + ph - 30 * S, 30 * S);
  // はっそう（上の ぼう）・じく（下の ぼう）
  x.fillStyle = "#3a2618";
  x.beginPath();
  x.roundRect(L - 6, 118, sw + 12, 14, 4);
  x.roundRect(L - 4, 1312, sw + 8, 30, 10);
  x.fill();
  x.fillStyle = "#1c120b";
  x.beginPath();
  x.roundRect(L - 30, 1310, 30, 34, 8);
  x.roundRect(L + sw, 1310, 30, 34, 8);
  x.fill();
  return cv;
}
