/*
 * 白紙のキャンバス（secret-paint.tsx）の絵の具。押すと絵の具のしずくが落ち、紙にじわじわにじむ。
 * 2026-11-30 ユーザー「限界まで面白さやギミックの追加をお願いします！！」→ ひみつのホームに、だれでも描ける白紙のキャンバスを。
 *
 * しくみ（演出の opening/watercolor.ts と似ているが、ここでは紙は溶けない・何回でも重ねて描ける）
 * - キャンバスを約 2px のます目に分け、ます目ごとに「紙からはね返る光の残り（R・G・B の透過率）」をためておく。
 *   絵の具を重ねると掛け算になる（黄の上に青で緑っぽく。絵の具の混ざり方）
 * - 画面のキャンバスは、ます目 1 つ＝1 画素の小さな絵。CSS で 100% に広げる（ぼけて、ふちがやわらかくなる）。
 *   紙のざらつきは、上に重ねる模様（grainTile。保存する絵にも重ねる）
 * - しずく：1.2〜1.8 秒かけて広がる（はじめは速く、だんだんゆっくり）。ふちは、向きでのびる指の形と、場所ごとのむら。
 *   落ちた所ははじめ濃く、広がるにつれてならされる。乾くにつれて、ふちが濃くなり（水彩の「ふちの濃いたまり」）、内側は少し薄くなる。
 *   青・紫ほど、ざらざらした粒が出る
 * - ひと筆（押してから、はなすまで）のしずくは、ぬれているあいだ 1 つの形にまとまる（なぞった線の中に、ふちの線が出ない。
 *   ちがう色は、ぬれたまま混ざる）。乾いた所に重ねると、掛け算で重なる
 * - 毎こま、広がっているしずくのまわりだけを描き直す。広がりきったしずくは、ためておく透過率に焼き付けて、もう計算しない。
 *   広がっているしずくが多すぎるときは、古いものから急いで広がりきらせる
 */
import { easeInOut, hash, hexRgb, noise, rng, smooth } from "./opening/util";

/** 染める色（白いバンダナの 8 色。ドレミファソラシドの順） */
export const DYES = ["#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"] as const;
export const COLOR_NAMES = ["赤", "オレンジ", "黄", "緑", "水色", "青", "紫", "ピンク"] as const;
/** 音の名前（8 つ目は高いド） */
export const NOTE_NAMES = ["ド", "レ", "ミ", "ファ", "ソ", "ラ", "シ", "高いド"] as const;
/** 紙の色（ダークモードでも、明るい紙のまま） */
export const PAPER = "#fbfaf6";
/** 夢中いろみくじ（secret-mikuji.tsx）から、出た色でキャンバスに描くときの合図（window に送る。detail は色の番号。-1 はにじいろ） */
export const PAINT_COLOR_EVENT = "hs-paint-color";

/** しずくの落ち方：押した・なぞった・押したまま・おまかせ */
export type DropKind = "tap" | "drag" | "hold" | "rain";

export type PaintCallbacks = {
  /** しずくを 1 つ落とした（ci は色の番号 0〜7）。はねた小さなしぶきは数えない */
  onDrop(ci: number, kind: DropKind): void;
  /** 白紙かどうかが変わった */
  onBlank(blank: boolean): void;
  /** 白紙にもどす動き（ふき取り）の始まりと終わり */
  onWipe(on: boolean): void;
};

/** おまかせで落とすしずく（x・y はキャンバスの幅・高さに対する割合、delay は落ち始めるまでのミリ秒） */
export type RainDrop = { x: number; y: number; ci: number; delay: number };

export type PaintEngine = {
  /** キャンバスの大きさ（CSS px）が変わった */
  resize(w: number, h: number): void;
  /** 色を選ぶ（0〜7。-1 はにじいろ＝落とすたびに次の色） */
  setColor(mode: number): void;
  /** 次に落とす色 */
  nextColor(): number;
  /** 指・マウス（id）を置いた（x・y はキャンバスの左上からの CSS px）。描けないときは false */
  down(id: number, x: number, y: number): boolean;
  /** 指・マウスが動いた（t は時刻のミリ秒） */
  move(id: number, pts: readonly { x: number; y: number; t: number }[]): void;
  up(id: number): void;
  /** 8 色のしずくを、ばらばらの場所に順に落とす。fallMs は、上から落ちてくる時間 */
  rain(fallMs: number): RainDrop[];
  /** 白紙にもどす（animate なら、左から右へふき取る） */
  clear(animate: boolean): void;
  /** 保存する絵（PNG）。広げた絵に紙のざらつきと字（caption）をのせる */
  toBlob(caption: string, font: string): Promise<Blob | null>;
  /** 紙のざらつきの模様（CSS の背景に使う） */
  grainUrl(): string;
  /** 1 こまの計算にかかった時間（確かめる用） */
  stats(): { last: number; max: number; avg: number; active: number; gw: number; gh: number };
  destroy(): void;
};

const DYE_RGB = DYES.map(hexRgb);
const PAPER_RGB = hexRgb(PAPER);

const CELL = 2; // ます目の大きさのめやす（CSS px）
const GW_MIN = 120; // ます目の数（横）。小さい画面でも粗くなりすぎないように
const GW_MAX = 360; // 大きい画面でも、計算が重くなりすぎないように
const FEATHER = 0.8; // ふちのぼかし（ます目）
const WASH = 0.52; // 塗った所の濃さ
const LIGHTEN = 0.38; // 乾くと、内側がこれだけ薄くなる
const RIM = 0.44; // ふちの濃いたまり
const CORE = 0.42; // 落ちた瞬間の、まん中の濃さ
const D_MAX = 0.97;
const MAX_ACTIVE = 40; // これより多く広がっているときは、古いしずくから急がせる
const HURRY = 6; // 急がせるときの速さ（ふつうの何倍）
const MAX_LAYERS = 4; // ひと筆をまとめておく入れ物の数（同時に描ける筆の数）
const MAX_PENS = 3; // 同時に描ける指の数
const SEG = 5; // にじいろでなぞると、このしずくの数ごとに次の色
const HOLD_MS = 450; // 押したままにすると、この間ごとに絵の具が足される
const HOLD_MAX = 4;
const WIPE_MS = 650; // ふき取りの長さ（CSS の .hs-paint-wiper と同じ）
const GRAIN_PX = 256; // ざらつきの模様の大きさ（画素）
const GRAIN_CSS = 128; // それを CSS では何 px で見せるか（secret-play.css の background-size と同じ）
const EMPTY = -1e9;

/** しずくのふちの形（向きでのびる指）：波の回数と強さ */
const SHAPE = {
  tap: { f: [2, 3, 5, 7, 11, 17], a: [0.05, 0.08, 0.06, 0.045, 0.03, 0.02], noise: 0.22, r0: 0.22 },
  drag: { f: [3, 5, 8], a: [0.06, 0.04, 0.025], noise: 0.15, r0: 0.35 },
  sat: { f: [3, 5], a: [0.05, 0.03], noise: 0.1, r0: 0.4 },
} as const;
type Shape = keyof typeof SHAPE;

type Blot = {
  cx: number;
  cy: number;
  /** 広がりきった半径・落ちた瞬間の半径（ます目） */
  R: number;
  r0: number;
  dur: number;
  age: number;
  speed: number;
  cr: number;
  cg: number;
  cb: number;
  /** 広がりきったときに入る四角（ます目。x1・y1 は含まない） */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bw: number;
  kmax: number;
  /** 四角の中の各ます目に、ふちが届く半径 */
  reach: Float32Array;
  /** いまの半径・乾き（0→1）・まん中の濃さ */
  r: number;
  dry: number;
  core: number;
};

/** ひと筆の、もう広がりきったしずく（ぬれている間は、あとのしずくと 1 つにまとめる） */
type Layer = { ins: Float32Array; rr: Float32Array; ar: Float32Array; ag: Float32Array; ab: Float32Array; w: Float32Array };

type Group = {
  open: boolean;
  blots: Blot[];
  layer: Layer | null;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  born: number;
};

type Pen = {
  g: Group;
  x: number;
  y: number;
  t: number;
  /** 前のしずくから進んだ道のり・次のしずくまでの間（ます目） */
  acc: number;
  gap: number;
  /** 速さ（CSS px / ミリ秒。なめらかにしたもの） */
  v: number;
  /** 押したままの場所・時刻・足した数 */
  hx: number;
  hy: number;
  holdT: number;
  holdN: number;
  tapR: number;
  lastR: number;
  /** なぞって落としたしずくの数・いまの色（にじいろ） */
  n: number;
  ci: number;
};

type Queued = { at: number; x: number; y: number; R: number; ci: number; kind: DropKind | null; sats: boolean };

let grainCv: HTMLCanvasElement | null = null;
let grainData = "";

/** 紙のざらつき（256px。くり返して使う）：細かい粒・ゆるいむら・紙の繊維 */
function grainTile(): HTMLCanvasElement {
  if (grainCv) return grainCv;
  const c = document.createElement("canvas");
  c.width = c.height = GRAIN_PX;
  const x = c.getContext("2d");
  if (x) {
    const im = x.createImageData(GRAIN_PX, GRAIN_PX);
    const r = rng(29);
    // くり返してもつながるむら（格子の数 P で 1 周する）
    const pn = (px: number, py: number, P: number) => {
      const s = GRAIN_PX / P;
      const fx = px / s;
      const fy = py / s;
      const xi = Math.floor(fx);
      const yi = Math.floor(fy);
      const u = smooth(fx - xi);
      const v = smooth(fy - yi);
      const h = (a: number, b: number) => hash(((a % P) + P) % P, ((b % P) + P) % P);
      const a = h(xi, yi);
      const b = h(xi + 1, yi);
      const cc = h(xi, yi + 1);
      const d = h(xi + 1, yi + 1);
      return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
    };
    for (let py = 0, j = 0; py < GRAIN_PX; py++) {
      for (let px = 0; px < GRAIN_PX; px++, j += 4) {
        const m = 0.45 * r() + 0.33 * pn(px, py, 48) + 0.22 * pn(px, py, 12);
        if (m > 0.6) {
          // 紙のくぼみ（少し暗い粒）
          im.data[j] = 92;
          im.data[j + 1] = 82;
          im.data[j + 2] = 70;
          im.data[j + 3] = Math.round(Math.min(1, (m - 0.6) * 0.62) * 255);
        } else if (m < 0.36) {
          // 紙の山（絵の具がのらず、白く光る粒）
          im.data[j] = im.data[j + 1] = im.data[j + 2] = 255;
          im.data[j + 3] = Math.round(Math.min(1, (0.36 - m) * 1.5) * 255);
        }
      }
    }
    x.putImageData(im, 0, 0);
    // 紙の繊維（細い線。はしでつながるように、まわりにも同じ線を描く）
    x.lineCap = "round";
    for (let i = 0; i < 34; i++) {
      const sx = r() * GRAIN_PX;
      const sy = r() * GRAIN_PX;
      const a = r() * Math.PI * 2;
      const len = 6 + r() * 16;
      const bend = (r() - 0.5) * 10;
      const light = r() < 0.55;
      x.strokeStyle = light ? "rgba(255,255,255,0.55)" : "rgba(120,104,86,0.16)";
      x.lineWidth = 0.6 + r() * 0.8;
      for (const ox of [-GRAIN_PX, 0, GRAIN_PX]) {
        for (const oy of [-GRAIN_PX, 0, GRAIN_PX]) {
          x.beginPath();
          x.moveTo(sx + ox, sy + oy);
          x.quadraticCurveTo(sx + ox + (Math.cos(a) * len) / 2 - Math.sin(a) * bend, sy + oy + (Math.sin(a) * len) / 2 + Math.cos(a) * bend, sx + ox + Math.cos(a) * len, sy + oy + Math.sin(a) * len);
          x.stroke();
        }
      }
    }
  }
  grainCv = c;
  return c;
}

export function createPaint(cv: HTMLCanvasElement, cb: PaintCallbacks): PaintEngine {
  const ctx = cv.getContext("2d", { alpha: false });
  let gw = 0;
  let gh = 0;
  let n = 0;
  let cssW = 0;
  let cssH = 0;
  // ためておく透過率（1＝白い紙のまま）
  let tr = new Float32Array(0);
  let tg = tr;
  let tb = tr;
  /** 紙のでこぼこ（-1〜1。絵の具のざらつきに使う） */
  let tooth = tr;
  // 1 こまの計算に使う入れ物（ます目の番号で引く）
  let sIns = tr;
  let sR = tr;
  let sDry = tr;
  let sCore = tr;
  let sAr = tr;
  let sAg = tr;
  let sAb = tr;
  let sW = tr;
  let lr = tr;
  let lg = tr;
  let lb = tr;
  let img: ImageData | null = null;
  const groups: Group[] = [];
  const free: Layer[] = [];
  let layers = 0;
  let born = 0;
  const pens = new Map<number, Pen>();
  const queue: Queued[] = [];
  /** あとで描き直す四角（入れ物が足りず、ほかの筆を急いで焼き付けたとき） */
  const later: number[][] = [];
  let mode = -1;
  let rb = 0;
  let painted = false;
  let wipe: { t0: number } | null = null;
  let raf = 0;
  let last = 0;
  let dead = false;
  const st = { last: 0, max: 0, sum: 0, cnt: 0 };

  const rnd = Math.random;
  const pr = PAPER_RGB[0] * 255;
  const pg = PAPER_RGB[1] * 255;
  const pb = PAPER_RGB[2] * 255;

  /* ───── ます目の用意 ───── */

  function alloc() {
    const F = () => new Float32Array(n);
    tr = F().fill(1);
    tg = F().fill(1);
    tb = F().fill(1);
    tooth = F();
    sIns = F();
    sR = F();
    sDry = F();
    sCore = F();
    sAr = F();
    sAg = F();
    sAb = F();
    sW = F();
    lr = F();
    lg = F();
    lb = F();
    free.length = 0;
    layers = 0;
    // 紙のでこぼこ：1 ます目ごとの粒と、3 ます目ほどのむら
    for (let y = 0, c = 0; y < gh; y++) for (let x = 0; x < gw; x++, c++) tooth[c] = 2 * (0.55 * hash(x, y) + 0.45 * noise(x / 2.6 + 7.3, y / 2.6 + 1.9)) - 1;
  }

  function newLayer(): Layer {
    const F = (v: number) => new Float32Array(n).fill(v);
    layers++;
    return { ins: F(EMPTY), rr: F(1), ar: F(0), ag: F(0), ab: F(0), w: F(0) };
  }

  /** 前の大きさの絵を、新しいます目に引きのばす */
  function resample(o: { gw: number; gh: number; r: Float32Array; g: Float32Array; b: Float32Array }) {
    for (let y = 0, c = 0; y < gh; y++) {
      const sy = Math.min(o.gh - 1, Math.max(0, ((y + 0.5) * o.gh) / gh - 0.5));
      const y0 = Math.floor(sy);
      const y1 = Math.min(o.gh - 1, y0 + 1);
      const fy = sy - y0;
      for (let x = 0; x < gw; x++, c++) {
        const sx = Math.min(o.gw - 1, Math.max(0, ((x + 0.5) * o.gw) / gw - 0.5));
        const x0 = Math.floor(sx);
        const x1 = Math.min(o.gw - 1, x0 + 1);
        const fx = sx - x0;
        const a = y0 * o.gw + x0;
        const b = y0 * o.gw + x1;
        const d = y1 * o.gw + x0;
        const e = y1 * o.gw + x1;
        const k0 = (1 - fx) * (1 - fy);
        const k1 = fx * (1 - fy);
        const k2 = (1 - fx) * fy;
        const k3 = fx * fy;
        tr[c] = o.r[a] * k0 + o.r[b] * k1 + o.r[d] * k2 + o.r[e] * k3;
        tg[c] = o.g[a] * k0 + o.g[b] * k1 + o.g[d] * k2 + o.g[e] * k3;
        tb[c] = o.b[a] * k0 + o.b[b] * k1 + o.b[d] * k2 + o.b[e] * k3;
      }
    }
  }

  /* ───── 画面に出す ───── */

  function put(x0: number, y0: number, x1: number, y1: number, R: Float32Array, G: Float32Array, B: Float32Array) {
    if (!img || !ctx) return;
    const d = img.data;
    for (let y = y0; y < y1; y++) {
      let c = y * gw + x0;
      let j = c * 4;
      for (let x = x0; x < x1; x++, c++, j += 4) {
        d[j] = pr * R[c];
        d[j + 1] = pg * G[c];
        d[j + 2] = pb * B[c];
        d[j + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0);
  }

  function paintAll() {
    put(0, 0, gw, gh, tr, tg, tb);
  }

  /* ───── しずく ───── */

  function upd(b: Blot) {
    const q = b.age >= b.dur ? 1 : b.age / b.dur;
    b.r = b.r0 + (b.R - b.r0) * (1 - Math.pow(1 - q, 2.2));
    b.dry = smooth(q);
    b.core = q >= 1 ? 0 : CORE * (1 - q) * (1 - q);
  }

  function makeBlot(cx: number, cy: number, R: number, ci: number, dur: number, kind: Shape): Blot {
    const sh = SHAPE[kind];
    // 向きでのびる指：ぐるりと 1 周でつながる波を重ねたものを、256 の向きで表にしておく
    const TB = 256;
    const prof = new Float32Array(TB);
    const ph = sh.f.map(() => rnd() * Math.PI * 2);
    const am = sh.a.map((a) => a * (0.6 + 0.8 * rnd()));
    let pmax = 0;
    for (let i = 0; i < TB; i++) {
      const th = (i / TB) * Math.PI * 2;
      let s = 1;
      for (let k = 0; k < sh.f.length; k++) s += am[k] * Math.sin(sh.f[k] * th + ph[k]);
      prof[i] = s;
      if (s > pmax) pmax = s;
    }
    const A = sh.noise;
    const kmax = pmax * (1 + A);
    const ext = R * kmax + FEATHER + 1.5;
    const x0 = Math.max(0, Math.floor(cx - ext));
    const y0 = Math.max(0, Math.floor(cy - ext));
    const x1 = Math.min(gw, Math.ceil(cx + ext));
    const y1 = Math.min(gh, Math.ceil(cy + ext));
    const bw = Math.max(0, x1 - x0);
    const bh = Math.max(0, y1 - y0);
    const reach = new Float32Array(bw * bh);
    // むらは、しずくの大きさに合わせた細かさで（大きいしずくも小さいしずくも、同じくらいのでこぼこ）
    const ns = 1 / Math.max(1.5, 0.5 * R);
    const ox = rnd() * 200;
    const oy = rnd() * 200;
    const k2pi = TB / (Math.PI * 2);
    for (let y = y0, k = 0; y < y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x < x1; x++, k++) {
        const dx = x + 0.5 - cx;
        const d = Math.sqrt(dx * dx + dy * dy);
        const ai = ((Math.atan2(dy, dx) * k2pi + TB) | 0) % TB;
        const nz = 0.65 * noise(dx * ns + ox, dy * ns + oy) + 0.35 * noise(dx * ns * 2.7 + oy, dy * ns * 2.7 + ox);
        const kk = prof[ai] * (1 + A * (2 * nz - 1));
        reach[k] = d / (kk > 0.3 ? kk : 0.3);
      }
    }
    const [cr, cg, cb] = DYE_RGB[ci];
    const b: Blot = { cx, cy, R, r0: R * sh.r0, dur, age: 0, speed: 1, cr, cg, cb, x0, y0, x1, y1, bw, kmax, reach, r: 0, dry: 0, core: 0 };
    upd(b);
    return b;
  }

  function newGroup(open: boolean): Group {
    const g: Group = { open, blots: [], layer: null, x0: gw, y0: gh, x1: 0, y1: 0, born: born++ };
    groups.push(g);
    return g;
  }

  function addBlot(g: Group, cx: number, cy: number, R: number, ci: number, dur: number, kind: Shape) {
    const b = makeBlot(cx, cy, R, ci, dur, kind);
    if (b.x1 <= b.x0 || b.y1 <= b.y0) return;
    g.blots.push(b);
    g.x0 = Math.min(g.x0, b.x0);
    g.y0 = Math.min(g.y0, b.y0);
    g.x1 = Math.max(g.x1, b.x1);
    g.y1 = Math.max(g.y1, b.y1);
    if (!painted) {
      painted = true;
      cb.onBlank(false);
    }
    kick();
  }

  /** しずく 1 つを、入れ物（s〜）に書きこむ：ふちからの深さはいちばん深いもの、色は深さで重みをつけて混ぜる */
  function scatter(b: Blot, x0: number, y0: number, x1: number, y1: number) {
    const ext = b.r * b.kmax + FEATHER + 1;
    const bx0 = Math.max(x0, b.x0, Math.floor(b.cx - ext));
    const by0 = Math.max(y0, b.y0, Math.floor(b.cy - ext));
    const bx1 = Math.min(x1, b.x1, Math.ceil(b.cx + ext));
    const by1 = Math.min(y1, b.y1, Math.ceil(b.cy + ext));
    if (bx1 <= bx0 || by1 <= by0) return;
    const r = b.r;
    const R = b.R;
    const dry = b.dry;
    const core = b.core;
    const invR = 1 / Math.max(1, r);
    const wDen = 1 / (0.6 * R + FEATHER);
    const { cr, cg, cb, reach, bw } = b;
    for (let y = by0; y < by1; y++) {
      let c = y * gw + bx0;
      let k = (y - b.y0) * bw + (bx0 - b.x0);
      for (let x = bx0; x < bx1; x++, c++, k++) {
        const rc = reach[k];
        const ins = r - rc;
        if (ins <= -FEATHER) continue;
        let w = (ins + FEATHER) * wDen;
        w = w >= 1 ? 1 : w * w * (3 - 2 * w);
        sAr[c] += w * cr;
        sAg[c] += w * cg;
        sAb[c] += w * cb;
        sW[c] += w;
        if (ins > sIns[c]) {
          sIns[c] = ins;
          sR[c] = R;
          sDry[c] = dry;
        }
        if (core > 0) {
          const u = 1 - rc * invR;
          if (u > 0) {
            const v = core * u * u;
            if (v > sCore[c]) sCore[c] = v;
          }
        }
      }
    }
  }

  /** 入れ物から、絵の具の濃さと色を出して、透過率（oR・oG・oB）に掛ける */
  function gather(x0: number, y0: number, x1: number, y1: number, oR: Float32Array, oG: Float32Array, oB: Float32Array) {
    const F2 = 2 * FEATHER;
    for (let y = y0; y < y1; y++) {
      let c = y * gw + x0;
      for (let x = x0; x < x1; x++, c++) {
        const ins = sIns[c];
        if (ins <= -FEATHER) continue;
        const w = sW[c];
        if (w < 1e-4) continue;
        const iw = 1 / w;
        const cr = sAr[c] * iw;
        const cg = sAg[c] * iw;
        const cb = sAb[c] * iw;
        let f = (ins + FEATHER) / F2;
        f = f >= 1 ? 1 : f * f * (3 - 2 * f);
        const R = sR[c];
        // ふちの濃いたまり（大きいしずくほど、少し幅広く）
        const rimW = 1.1 + 0.07 * R;
        const e = (ins - 0.5 - 0.4 * rimW) / rimW;
        const rim = e * e < 1 ? (1 - e * e) * (1 - e * e) : 0;
        const dry = sDry[c];
        let u = ins / (0.8 * R);
        u = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
        const wash = WASH * (1 - LIGHTEN * dry * u);
        // 青・紫ほどざらつく（色から決める）
        let gr = (cb - 0.5 * (cr + cg)) * 1.5 + 0.2;
        gr = 0.1 + 0.3 * (gr <= 0 ? 0 : gr >= 1 ? 1 : gr);
        let d = f * ((wash + RIM * dry * rim) * (1 + gr * tooth[c]) + sCore[c]);
        if (d > D_MAX) d = D_MAX;
        oR[c] *= 1 - d * (1 - cr);
        oG[c] *= 1 - d * (1 - cg);
        oB[c] *= 1 - d * (1 - cb);
      }
    }
  }

  /** ひと筆（layer ＋ 広がっているしずく）の色を、四角の中だけ計算して oR〜oB に掛ける */
  function compose(layer: Layer | null, blots: readonly Blot[], x0: number, y0: number, x1: number, y1: number, oR: Float32Array, oG: Float32Array, oB: Float32Array) {
    if (x1 <= x0 || y1 <= y0) return;
    for (let y = y0; y < y1; y++) {
      const a = y * gw + x0;
      const e = y * gw + x1;
      if (layer) {
        const { ins, rr, ar, ag, ab, w } = layer;
        for (let c = a; c < e; c++) {
          sIns[c] = ins[c];
          sR[c] = rr[c];
          sAr[c] = ar[c];
          sAg[c] = ag[c];
          sAb[c] = ab[c];
          sW[c] = w[c];
        }
      } else {
        sIns.fill(EMPTY, a, e);
        sW.fill(0, a, e);
        sAr.fill(0, a, e);
        sAg.fill(0, a, e);
        sAb.fill(0, a, e);
      }
      sDry.fill(1, a, e);
      sCore.fill(0, a, e);
    }
    for (const b of blots) scatter(b, x0, y0, x1, y1);
    gather(x0, y0, x1, y1, oR, oG, oB);
  }

  /** 四角の中を、ためた透過率と、ぬれている筆から描き直す */
  function renderRect(x0: number, y0: number, x1: number, y1: number) {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(gw, x1);
    y1 = Math.min(gh, y1);
    if (x1 <= x0 || y1 <= y0) return;
    for (let y = y0; y < y1; y++) {
      const a = y * gw + x0;
      const e = y * gw + x1;
      for (let c = a; c < e; c++) {
        lr[c] = tr[c];
        lg[c] = tg[c];
        lb[c] = tb[c];
      }
    }
    for (const g of groups) {
      if (g.x1 <= x0 || g.x0 >= x1 || g.y1 <= y0 || g.y0 >= y1) continue;
      if (!g.layer && !g.blots.length) continue;
      compose(g.layer, g.blots, Math.max(x0, g.x0), Math.max(y0, g.y0), Math.min(x1, g.x1), Math.min(y1, g.y1), lr, lg, lb);
    }
    put(x0, y0, x1, y1, lr, lg, lb);
  }

  /** 広がりきったしずくを、ひと筆の入れ物に入れる */
  function stamp(L: Layer, b: Blot) {
    const R = b.R;
    const wDen = 1 / (0.6 * R + FEATHER);
    const { cr, cg, cb, reach, bw } = b;
    for (let y = b.y0; y < b.y1; y++) {
      let c = y * gw + b.x0;
      let k = (y - b.y0) * bw;
      for (let x = b.x0; x < b.x1; x++, c++, k++) {
        const ins = R - reach[k];
        if (ins <= -FEATHER) continue;
        let w = (ins + FEATHER) * wDen;
        w = w >= 1 ? 1 : w * w * (3 - 2 * w);
        L.ar[c] += w * cr;
        L.ag[c] += w * cg;
        L.ab[c] += w * cb;
        L.w[c] += w;
        if (ins > L.ins[c]) {
          L.ins[c] = ins;
          L.rr[c] = R;
        }
      }
    }
  }

  function releaseLayer(g: Group) {
    const L = g.layer;
    if (!L) return;
    g.layer = null;
    for (let y = g.y0; y < g.y1; y++) {
      const a = y * gw + g.x0;
      const e = y * gw + g.x1;
      L.ins.fill(EMPTY, a, e);
      L.ar.fill(0, a, e);
      L.ag.fill(0, a, e);
      L.ab.fill(0, a, e);
      L.w.fill(0, a, e);
    }
    free.push(L);
  }

  function removeGroup(g: Group) {
    const i = groups.indexOf(g);
    if (i >= 0) groups.splice(i, 1);
  }

  /** ひと筆を、ためた透過率に焼き付けて終わりにする（広がっているしずくは、広がりきった形にする） */
  function finalizeGroup(g: Group) {
    for (const b of g.blots) {
      b.age = b.dur;
      upd(b);
    }
    compose(g.layer, g.blots, g.x0, g.y0, g.x1, g.y1, tr, tg, tb);
    g.blots.length = 0;
    releaseLayer(g);
    removeGroup(g);
    // その筆で描いている途中なら、続きは新しいひと筆にする
    for (const p of pens.values()) if (p.g === g) p.g = newGroup(true);
  }

  function takeLayer(): Layer | null {
    const f = free.pop();
    if (f) return f;
    if (layers < MAX_LAYERS) return newLayer();
    // 入れ物が足りない：いちばん古い筆を焼き付けて、入れ物をあける（そこはこまの終わりに描き直す）
    let old: Group | null = null;
    for (const g of groups) if (g.layer && (!old || g.born < old.born)) old = g;
    if (!old) return null;
    later.push([old.x0, old.y0, old.x1, old.y1]);
    finalizeGroup(old);
    return free.pop() ?? null;
  }

  /** 広がりきったしずく */
  function settle(g: Group, b: Blot) {
    const i = g.blots.indexOf(b);
    if (i < 0) return;
    g.blots.splice(i, 1);
    if (!g.layer && !g.blots.length && !g.open) {
      // 1 つだけのしずく：そのまま焼き付ける
      compose(null, [b], b.x0, b.y0, b.x1, b.y1, tr, tg, tb);
      removeGroup(g);
      return;
    }
    if (!g.layer) g.layer = takeLayer();
    if (g.layer) stamp(g.layer, b);
    else compose(null, [b], b.x0, b.y0, b.x1, b.y1, tr, tg, tb);
  }

  /** 次の色（にじいろなら、落とすたびに次の色。なぞるときは SEG こごと） */
  function colorFor(p: Pen | null, kind: "tap" | "drag") {
    if (mode >= 0) return mode;
    if (kind === "drag" && p) {
      if (p.n % SEG === 0) {
        p.ci = rb;
        rb = (rb + 1) % 8;
      }
      return p.ci;
    }
    const c = rb;
    rb = (rb + 1) % 8;
    return c;
  }

  /**
   * なぞったときのしずくの半径（ます目）：キャンバスの幅の 2.5〜4.5%（速くなぞるほど細い）。
   * 小さい画面でも細くなりすぎないよう 9px より小さくしない（sx は CSS px 1 つが何ます目か）
   */
  function dragR(v: number, sx: number) {
    const sp = Math.min(1, v / 1.4);
    return Math.max((0.045 - 0.02 * sp) * gw, 9 * sx) * (0.88 + 0.24 * rnd());
  }

  /** 次のしずくまでの間（ます目）：10〜14px。ただし半径の 3/4 まで（となりのしずくと重なって、とぎれない線に） */
  function gapFor(R: number, sx: number) {
    return Math.min((10 + 4 * rnd()) * sx, 0.75 * R);
  }

  /** しずくのまわりに飛ぶ、小さなしぶき（数えない） */
  function splash(x: number, y: number, R: number, ci: number, now: number) {
    const k = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < k; i++) {
      const a = rnd() * Math.PI * 2;
      const d = R * (1.15 + 0.55 * rnd());
      const sx = x + Math.cos(a) * d;
      const sy = y + Math.sin(a) * d;
      if (sx < 1 || sy < 1 || sx > gw - 1 || sy > gh - 1) continue;
      queue.push({ at: now + 40 + rnd() * 120, x: sx, y: sy, R: R * (0.08 + 0.1 * rnd()), ci, kind: null, sats: false });
    }
    queue.sort((a, b) => a.at - b.at);
  }

  function runQueue(now: number) {
    while (queue.length && queue[0].at <= now) {
      const q = queue.shift();
      if (!q) break;
      const g = newGroup(false);
      if (q.kind) {
        addBlot(g, q.x, q.y, q.R, q.ci, 1200 + 600 * rnd(), "tap");
        cb.onDrop(q.ci, q.kind);
        if (q.sats && rnd() < 0.5) splash(q.x, q.y, q.R, q.ci, now);
      } else addBlot(g, q.x, q.y, q.R, q.ci, 600 + 300 * rnd(), "sat");
      if (!g.blots.length) removeGroup(g);
    }
  }

  /** 押したまま動かさないと、同じ所に絵の具が足されて、水たまりが大きくなる */
  function holdPens(now: number) {
    for (const p of pens.values()) {
      if (p.holdN >= HOLD_MAX || now - p.holdT < HOLD_MS) continue;
      p.holdT = now;
      p.holdN++;
      const base = p.n > 0 ? p.lastR * 1.5 : p.tapR * 0.62;
      const a = rnd() * Math.PI * 2;
      const d = base * (0.2 + 0.35 * rnd());
      const ci = colorFor(p, "tap");
      addBlot(p.g, p.hx + Math.cos(a) * d, p.hy + Math.sin(a) * d, base * (0.85 + 0.3 * rnd()), ci, 1300 + 400 * rnd(), "tap");
      cb.onDrop(ci, "hold");
    }
  }

  function step(dt: number) {
    let active = 0;
    for (const g of groups) active += g.blots.length;
    if (active > MAX_ACTIVE) {
      // 古いしずくから、急いで広がりきらせる（一度に止めると、形がとぶので）
      const all: Blot[] = [];
      for (const g of groups) for (const b of g.blots) if (b.speed === 1) all.push(b);
      all.sort((a, b) => b.age / b.dur - a.age / a.dur);
      for (let i = 0; i < active - MAX_ACTIVE && i < all.length; i++) all[i].speed = HURRY;
    }
    const done: [Group, Blot][] = [];
    const rects: number[][] = [];
    for (const g of groups) {
      for (const b of g.blots) {
        b.age += dt * b.speed;
        upd(b);
        if (b.age >= b.dur) done.push([g, b]);
        const ext = b.r * b.kmax + FEATHER + 1;
        rects.push([Math.max(b.x0, Math.floor(b.cx - ext)), Math.max(b.y0, Math.floor(b.cy - ext)), Math.min(b.x1, Math.ceil(b.cx + ext)), Math.min(b.y1, Math.ceil(b.cy + ext))]);
      }
    }
    for (const r of mergeRects(rects)) renderRect(r[0], r[1], r[2], r[3]);
    for (const [g, b] of done) settle(g, b);
    // はなした筆で、もう広がっているしずくがないもの：焼き付けて終わり（見た目は変わらない）
    for (const g of [...groups]) {
      if (g.open || g.blots.length) continue;
      if (g.layer) compose(g.layer, [], g.x0, g.y0, g.x1, g.y1, tr, tg, tb);
      releaseLayer(g);
      removeGroup(g);
    }
    while (later.length) {
      const r = later.pop();
      if (r) renderRect(r[0], r[1], r[2], r[3]);
    }
  }

  function renderWipe(now: number) {
    if (!wipe) return;
    const p = Math.min(1, (now - wipe.t0) / WIPE_MS);
    // .hs-paint-wiper の動き（左 -4% → 104%、ゆっくり始まってゆっくり止まる）に合わせる
    const front = (-0.04 + 1.08 * easeInOut(p)) * gw;
    const band = Math.max(4, gw * 0.06);
    for (let y = 0, c = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++, c++) {
        let s = (front - x) / band + 0.25;
        s = s <= 0 ? 0 : s >= 1 ? 1 : s * s * (3 - 2 * s);
        lr[c] = tr[c] + (1 - tr[c]) * s;
        lg[c] = tg[c] + (1 - tg[c]) * s;
        lb[c] = tb[c] + (1 - tb[c]) * s;
      }
    }
    put(0, 0, gw, gh, lr, lg, lb);
    if (p >= 1) {
      wipe = null;
      blankAll();
      cb.onWipe(false);
    }
  }

  function blankAll() {
    tr.fill(1);
    tg.fill(1);
    tb.fill(1);
    paintAll();
    if (painted) {
      painted = false;
      cb.onBlank(true);
    }
  }

  /** 描きかけを全部焼き付ける（白紙にもどす・大きさが変わるとき）。指の続きと、落ちる前のしずくは捨てる */
  function finalizeAll() {
    pens.clear();
    queue.length = 0;
    for (const g of [...groups]) finalizeGroup(g);
    groups.length = 0;
    later.length = 0;
  }

  function busy() {
    if (wipe || queue.length || pens.size) return true;
    for (const g of groups) if (g.blots.length) return true;
    return false;
  }

  function frame(now: number) {
    raf = 0;
    if (dead || !img) return;
    const t0 = performance.now();
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    if (wipe) renderWipe(now);
    else {
      runQueue(now);
      holdPens(now);
      step(dt);
    }
    const ms = performance.now() - t0;
    st.last = ms;
    if (ms > st.max) st.max = ms;
    st.sum += ms;
    st.cnt++;
    // こまの中で kick() が次のこまを頼んでいたら、2 回は頼まない
    if (!raf && busy()) raf = requestAnimationFrame(frame);
  }

  function kick() {
    if (raf || dead) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  /* ───── 外から使うもの ───── */

  return {
    resize(w, h) {
      if (dead || w < 16 || h < 16) return;
      cssW = w;
      cssH = h;
      const nw = Math.round(Math.min(GW_MAX, Math.max(GW_MIN, w / CELL)));
      const nh = Math.max(12, Math.round((nw * h) / w));
      // 少しの変化（スクロールバーなど）は、CSS で広げるのにまかせる
      if (img && Math.abs(nw - gw) < 6 && Math.abs(nh - gh) < 5) return;
      if (wipe) {
        wipe = null;
        cb.onWipe(false);
      }
      finalizeAll();
      const old = img ? { gw, gh, r: tr, g: tg, b: tb } : null;
      gw = nw;
      gh = nh;
      n = gw * gh;
      alloc();
      if (old) resample(old);
      cv.width = gw;
      cv.height = gh;
      img = ctx ? ctx.createImageData(gw, gh) : null;
      paintAll();
    },
    setColor(m) {
      mode = m >= 0 && m < 8 ? m : -1;
    },
    nextColor: () => (mode >= 0 ? mode : rb),
    down(id, x, y) {
      if (dead || !img || wipe || pens.size >= MAX_PENS || pens.has(id) || !cssW) return false;
      const gx = (x * gw) / cssW;
      const gy = (y * gh) / cssH;
      if (gx < 0 || gy < 0 || gx > gw || gy > gh) return false;
      const now = performance.now();
      const g = newGroup(true);
      const R = (0.07 + 0.05 * rnd()) * gw;
      const ci = colorFor(null, "tap");
      addBlot(g, gx, gy, R, ci, 1200 + 600 * rnd(), "tap");
      const sx = gw / cssW;
      pens.set(id, { g, x: gx, y: gy, t: now, acc: 0, gap: gapFor(dragR(0, sx), sx), v: 0, hx: gx, hy: gy, holdT: now, holdN: 0, tapR: R, lastR: R * 0.4, n: 0, ci });
      cb.onDrop(ci, "tap");
      if (rnd() < 0.4) splash(gx, gy, R, ci, now);
      kick();
      return true;
    },
    move(id, pts) {
      const p = pens.get(id);
      if (!p || dead || wipe || !cssW) return;
      const sx = gw / cssW;
      const sy = gh / cssH;
      const tol = 5 * sx;
      for (const pt of pts) {
        const x = Math.min(gw, Math.max(0, pt.x * sx));
        const y = Math.min(gh, Math.max(0, pt.y * sy));
        const dx = x - p.x;
        const dy = y - p.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-3) continue;
        const v = len / sx / Math.max(4, pt.t - p.t);
        p.v = p.v * 0.6 + Math.min(4, v) * 0.4;
        let s = 0;
        let made = 0;
        while (p.acc + (len - s) >= p.gap && made < 32) {
          s += p.gap - p.acc;
          p.acc = 0;
          const k = s / len;
          const R = dragR(p.v, sx);
          const ci = colorFor(p, "drag");
          p.n++;
          p.lastR = R;
          addBlot(p.g, p.x + dx * k, p.y + dy * k, R, ci, 1100 + 400 * rnd(), "drag");
          cb.onDrop(ci, "drag");
          p.gap = gapFor(R, sx);
          made++;
        }
        p.acc = Math.min(p.gap, p.acc + len - s);
        p.x = x;
        p.y = y;
        p.t = pt.t;
        if (Math.hypot(x - p.hx, y - p.hy) > tol) {
          p.hx = x;
          p.hy = y;
          p.holdT = performance.now();
        }
      }
    },
    up(id) {
      const p = pens.get(id);
      if (!p) return;
      p.g.open = false;
      pens.delete(id);
      kick();
    },
    rain(fallMs) {
      if (dead || !img || wipe) return [];
      const now = performance.now();
      // 横 4 × 縦 2 の区切りに 1 つずつ（かたまらないように）
      const zones = [0, 1, 2, 3, 4, 5, 6, 7];
      for (let i = zones.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [zones[i], zones[j]] = [zones[j], zones[i]];
      }
      const list: RainDrop[] = [];
      for (let i = 0; i < 8; i++) {
        const z = zones[i];
        const fx = ((z % 4) + 0.18 + 0.64 * rnd()) / 4;
        const fy = (Math.floor(z / 4) + 0.2 + 0.6 * rnd()) / 2;
        const delay = i * 170;
        queue.push({ at: now + delay + fallMs, x: fx * gw, y: fy * gh, R: (0.07 + 0.05 * rnd()) * gw, ci: i, kind: "rain", sats: true });
        list.push({ x: fx, y: fy, ci: i, delay });
      }
      queue.sort((a, b) => a.at - b.at);
      kick();
      return list;
    },
    clear(animate) {
      if (dead || !img || wipe) return;
      finalizeAll();
      if (animate && painted) {
        wipe = { t0: performance.now() };
        cb.onWipe(true);
        kick();
      } else blankAll();
    },
    async toBlob(caption, font) {
      if (!img || !cssW) return null;
      const scale = Math.max(2, 1200 / cssW);
      const W = Math.round(cssW * scale);
      const H = Math.round(cssH * scale);
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const x = c.getContext("2d");
      if (!x) return null;
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = "high";
      x.drawImage(cv, 0, 0, W, H);
      // 紙のざらつき（画面と同じ大きさに見えるように）
      const pat = x.createPattern(grainTile(), "repeat");
      if (pat) {
        pat.setTransform(new DOMMatrix().scale((scale * GRAIN_CSS) / GRAIN_PX));
        x.fillStyle = pat;
        x.fillRect(0, 0, W, H);
      }
      // 右下に小さく「エンカレ夢中万博 2026.11.28」（ドットの字）
      const size = Math.round(Math.max(16, W * 0.024));
      try {
        await Promise.race([document.fonts.load(`${size}px ${font}`, caption), new Promise((ok) => setTimeout(ok, 1500))]);
      } catch {
        /* 字が読みこめなくても、ふつうの字で入れる */
      }
      x.font = `${size}px ${font}`;
      x.textAlign = "right";
      x.textBaseline = "alphabetic";
      const pad = Math.round(size * 0.9);
      x.lineJoin = "round";
      x.lineWidth = Math.max(4, size * 0.32);
      x.strokeStyle = "rgba(251,250,246,0.9)";
      x.strokeText(caption, W - pad, H - pad);
      x.fillStyle = "#1f2547";
      x.fillText(caption, W - pad, H - pad);
      return new Promise<Blob | null>((ok) => c.toBlob((b) => ok(b), "image/png"));
    },
    grainUrl() {
      if (!grainData) grainData = grainTile().toDataURL("image/png");
      return grainData;
    },
    stats() {
      let active = 0;
      for (const g of groups) active += g.blots.length;
      return { last: st.last, max: st.max, avg: st.cnt ? st.sum / st.cnt : 0, active, gw, gh };
    },
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      pens.clear();
      queue.length = 0;
      groups.length = 0;
    },
  };
}

/** 重なる（くっつく）四角を 1 つにまとめる（同じます目を 2 回計算しないように） */
function mergeRects(rs: number[][]) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < rs.length && !changed; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i];
        const b = rs[j];
        if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) {
          a[0] = Math.min(a[0], b[0]);
          a[1] = Math.min(a[1], b[1]);
          a[2] = Math.max(a[2], b[2]);
          a[3] = Math.max(a[3], b[3]);
          rs.splice(j, 1);
          changed = true;
          break;
        }
      }
    }
  }
  return rs;
}
