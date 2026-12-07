/*
 * 白紙ごま（secret-koma.tsx）の 色と 絵。React は つかわない。
 * - こまの 紙は 2 つの わ × 8 マス（0〜7 が なかの わ、8〜15 が そとの わ。どちらも 上から 右まわり）。色は 0＝白（紙のまま）・1〜8＝バンダナの 8 色
 * - まわると 見える 色＝わごとに、ぬった 色を 光の 強さで ならした 色（sRGB → 光の 強さ → へいきん → sRGB）。7 色 いじょう まぜた わは 白っぽく 見せる
 * - 絵は 1 マス 1 ドットの 小さな 絵（W × H）に かいて、くっきり 広げる。こまは ななめ上から 見た 形（見る 角度・かたむき・まわる 角度は 計算で）
 */

export const [W, H] = [132, 124];
/** 上から 見たときの こまの まんなか（ドット） */
const TOPY = 62;
/** こまの 紙の 半径（上から 見たときの ドット）・わの さかい（半径の 何わり） */
export const [R, HUB, MID] = [50, 0.22, 0.58];
/** 先から 紙までの 高さ・紙から 上の えんぴつ・たおれた ときの かたむき */
const [LOW, UP] = [R, 0.95 * R];
export const TOUCH = Math.atan(LOW / R);
const TAU = Math.PI * 2;
/** 1 つの わの 角度の きざみ（1 マスで 12） */
const N = 96;

/* ───── 色 ───── */

export type Lin = readonly [number, number, number];
const lin1 = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb1 = (l: number) => Math.round(255 * Math.min(1, Math.max(0, l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)));
export const lin = (hex: string): Lin => [1, 3, 5].map((i) => lin1(parseInt(hex.slice(i, i + 2), 16) / 255)) as unknown as Lin;
export const hexOf = (l: Lin) => `#${l.map((v) => srgb1(v).toString(16).padStart(2, "0")).join("")}`;
const mixL = (a: Lin, b: Lin, t: number): Lin => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function oklab([r, g, b]: Lin) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** 目で 見た 色の ちがい（0 おなじ。0.05 くらいまでなら にている） */
export function dE(a: Lin, b: Lin) {
  const [p, q] = [oklab(a), oklab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const avg = (cs: readonly Lin[]): Lin => [0, 1, 2].map((i) => cs.reduce((s, c) => s + c[i], 0) / cs.length) as unknown as Lin;

/** ぬれる 色（0 は 白＝紙のまま）。8 色は ドレミ… の じゅん */
export const DYES = ["#ffffff", "#e2453c", "#f39a2b", "#f7d03a", "#5fbe85", "#7fd0f5", "#3b5cc4", "#8e7cf0", "#ee82b4"];
export const DYE_NAMES = ["白", "赤", "オレンジ", "黄色", "緑", "水色", "青", "紫", "ピンク"];
const DL = DYES.map(lin);
/** 7 色 いじょう まぜた わが 白っぽく なる 先の 色 */
const WHITISH = lin("#efedf0");

/* ───── マス・わ ───── */

export type Cells = readonly number[];
export const blank = (): number[] => Array<number>(16).fill(0);
const ringOf = (c: Cells, r: number) => c.slice(r * 8, r * 8 + 8);
/** その わの 色の かず（白も 1 つ）と、白の ほかの 色の かず */
export const kinds = (c: Cells, r: number) => new Set(ringOf(c, r)).size;
export const hues = (c: Cells, r: number) => new Set(ringOf(c, r).filter((v) => v > 0)).size;
export const allEight = (c: Cells) => [1, 2, 3, 4, 5, 6, 7, 8].every((v) => c.includes(v));
/** まわったときの わの 色（ほんとうに まざった 色） */
export const mixOf = (c: Cells, r: number) => avg(ringOf(c, r).map((v) => DL[v]));
/** 見せる 色（7 色 いじょうは 白に ちかづける） */
const pullOf = (c: Cells, r: number) => (hues(c, r) >= 8 ? 0.62 : hues(c, r) === 7 ? 0.48 : 0);
export const shownOf = (c: Cells, r: number) => mixL(mixOf(c, r), WHITISH, pullOf(c, r));

/* ───── お題（2 色を はんぶんずつ まぜた 色。2 色 いじょう ぬった わが にていれば できた） ───── */

export type Odai = { id: string; name: string; a: number; b: number; tol: number; hint: string; wow?: string; target: Lin };
const odai = (id: string, name: string, a: number, b: number, tol: number, hint: string, wow?: string): Odai => ({ id, name, a, b, tol, hint, wow, target: avg([DL[a], DL[b]]) });
export const ODAI: readonly Odai[] = [
  odai("orange", "オレンジ", 1, 3, 0.045, "赤と 黄色を まぜてみて"),
  odai("kimidori", "きみどり", 3, 4, 0.045, "黄色と 緑を まぜてみて"),
  odai("cream", "クリームいろ", 3, 0, 0.04, "黄色と 白（ぬらない マス）"),
  odai("sakura", "さくらいろ", 8, 0, 0.042, "ピンクと 白（ぬらない マス）"),
  odai("budou", "ぶどういろ", 1, 6, 0.045, "赤と 青を まぜてみて"),
  odai("aomidori", "あおみどり", 4, 6, 0.045, "緑と 青を まぜてみて"),
  odai("hai", "はいいろ", 6, 3, 0.045, "青と 黄色。緑に なるかな？", "絵の具なら 緑。でも こまは はいいろ！"),
  odai("chairo", "ちゃいろ", 1, 4, 0.045, "赤と 緑（クリスマスの 色）", "赤と 緑で、ちゃいろっぽく なった！"),
];
export const ODAI_IDS = ODAI.map((o) => o.id);
const fits = (o: Odai, c: Cells, r: number) => kinds(c, r) >= 2 && hues(c, r) < 7 && dE(mixOf(c, r), o.target) <= o.tol;
/** その こまで できる お題（どちらかの わ） */
export const solvedBy = (c: Cells) => ODAI.filter((o) => fits(o, c, 0) || fits(o, c, 1)).map((o) => o.id);

/** 色の 名前（お題に にていれば お題の 名前。7 色 いじょうは「ほとんど 白」） */
const NAMED = (
  [
    ["赤", "#e2453c"], ["オレンジ", "#f39a2b"], ["黄色", "#f7d03a"], ["きみどり", "#bfc768"], ["緑", "#5fbe85"], ["あおみどり", "#4f97a8"], ["あおみどり", "#70c7c7"],
    ["水色", "#7fd0f5"], ["水色", "#64a4de"], ["青", "#3b5cc4"], ["紫", "#8e7cf0"], ["ぶどういろ", "#aa5195"], ["ピンク", "#ee82b4"], ["いちごいろ", "#e8607f"],
    ["ちゃいろ", "#b19269"], ["あずきいろ", "#b37a8f"], ["クリームいろ", "#fbe9bf"], ["さくらいろ", "#f7cdde"], ["うすい 紫", "#c6b4de"], ["うすい 紫", "#d1ccf8"],
    ["うすい 緑", "#c5e2ce"], ["そらいろ", "#cce9fa"], ["うすい 青", "#bfc4e4"], ["うすい オレンジ", "#f9d4be"], ["うすい オレンジ", "#f3af89"],
    ["うすい 黄色", "#fcf1d0"], ["うすい ピンク", "#fbe5ec"], ["うすい 青", "#e0e5f6"], ["うすい 水色", "#e3f3fc"], ["うすい 緑", "#e1f1e6"], ["うすい オレンジ", "#fde8da"], ["うすい 紫", "#e9e5fb"],
    ["はいいろ", "#b9a494"], ["はいいろ", "#b3a9b0"],
  ] as const
).map(([n, h]) => [n, lin(h)] as const);
export function nameOf(c: Cells, r: number) {
  if (hues(c, r) >= 7) return "ほとんど 白";
  if (kinds(c, r) === 1) return DYE_NAMES[c[r * 8]];
  const o = ODAI.find((x) => fits(x, c, r));
  if (o) return o.name;
  const m = mixOf(c, r);
  const [l, a, b] = oklab(m);
  // 色みが ほとんど ない：白・白っぽい はいいろ・はいいろ
  if (Math.hypot(a, b) < 0.014) return l > 0.95 ? "白" : l > 0.84 ? "白っぽい はいいろ" : "はいいろ";
  return NAMED.reduce((best, x) => (dE(m, x[1]) < dE(m, best[1]) ? x : best))[0];
}

/* ───── もよう（すぐ はじめる 用。お題は できない もよう） ───── */

const row = (s: string) => [...s].map((ch) => "WROYGSBPK".indexOf(ch));
export const PATTERNS: readonly { id: string; name: string; cells: Cells }[] = [
  { id: "niji", name: "にじ", cells: [...row("SBPWROYG"), ...row("ROYGSBPW")] },
  { id: "han", name: "はんぶん", cells: [...row("KKKKSSSS"), ...row("SSSSKKKK")] },
  { id: "uzu", name: "うずまき", cells: [...row("BBWWBBWW"), ...row("WSSWWSSW")] },
  { id: "kao", name: "かお", cells: [...row("WBWWWWWB"), ...row("WWKBBBKW")] },
];
/** 小さな こまの 絵（CSS の 背景。そとの わ・なかの わ・まんなか） */
export function minis(c: Cells) {
  const cone = (r: number) => `conic-gradient(from -22.5deg, ${ringOf(c, r).map((v, i) => `${DYES[v]} ${i * 45}deg ${(i + 1) * 45}deg`).join(", ")})`;
  return { outer: cone(1), inner: `radial-gradient(circle closest-side, #1f2547 0 16%, #ffffff 16% 38%, transparent 38%), ${cone(0)}` };
}

/* ───── 絵 ───── */

/** 見え方（cam：0 上から＝ぬる、1 ななめ＝まわす） */
export type View = {
  cam: number;
  /** かたむき・かたむく 向き・まわった 角度・先の 場所 */
  th: number;
  ph: number;
  al: number;
  x: number;
  y: number;
  /** 1 コマで ならす 角度（2π いじょうで ぜんぶ まざる）・まわる 向き */
  blur: number;
  dir: number;
  cells: Cells;
  /** しるしを つける マス（-1 なし） */
  hot: number;
  /** 先の 通った あと [x0, y0, x1, y1, …] */
  trail: readonly number[];
  dark: boolean;
  /** 8 色の きらきら（0〜1）・いまの 時刻（ミリ秒） */
  glow: number;
  now: number;
};

const camOf = (t: number) => {
  const s = t * t * (3 - 2 * t);
  const e = ((90 - 50 * s) * Math.PI) / 180;
  return { sE: Math.sin(e), cE: Math.cos(e), k: 1 - 0.26 * s, cx: W / 2, cy: TOPY + 24 * s };
};
/** 上から 見たとき、紙の 上の 点（ドット）→ マス（-1 は こまの 外・-2 は まんなか） */
export function cellAt(px: number, py: number) {
  const [u, v] = [px - W / 2, TOPY - py];
  const rho = Math.hypot(u, v) / R;
  if (rho > 1.04) return -1;
  if (rho < HUB) return -2;
  const s = Math.round(((Math.atan2(u, v) + TAU) % TAU) / (TAU / 8)) % 8;
  return (rho < MID ? 0 : 8) + s;
}

const rgba = (hex: string, a = 255) => (a << 24) | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16);
const packL = (l: Lin) => (255 << 24) | (srgb1(l[2]) << 16) | (srgb1(l[1]) << 8) | srgb1(l[0]);
const shade = (c: number, f: number) => (255 << 24) | (Math.round(((c >> 16) & 255) * f) << 16) | (Math.round(((c >> 8) & 255) * f) << 8) | Math.round((c & 255) * f);
const blend = (a: number, b: number, t: number) => {
  const ch = (k: number) => Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t);
  return (255 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const NAVY = rgba("#1f2547");
const HOT = rgba("#4c3ec9");
const LEAD = rgba("#6b7391");
const PEN = { wood: rgba("#ecc48e"), cone: rgba("#f6e1bd"), lead: rgba("#3b3f4f"), band: rgba("#c9d3e6"), rub: rgba("#ee82b4") };

export function createArt(cv: HTMLCanvasElement) {
  const g = cv.getContext("2d");
  const pix = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d");
  if (!g || !pix) return null;
  const img = pix.createImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);
  const mask = new Uint8Array(W * H);
  const table = new Uint32Array(2 * N);
  const F = new Float64Array(9 * 3);

  /** わごとの 色（まわる はやさで ならした 色。ぬる ときは マスの 色そのまま） */
  function fillTable(v: View, paper: number) {
    const w = Math.min(TAU, Math.max(0, v.blur));
    for (let r = 0; r < 2; r++) {
      // 0 から マス k の さかいまでの 色の つみあげ（マス 0 は -22.5° から）
      F.fill(0);
      for (let k = 0; k < 8; k++) for (let i = 0; i < 3; i++) F[(k + 1) * 3 + i] = F[k * 3 + i] + DL[v.cells[r * 8 + k]][i];
      const at = (q: number, i: number) => {
        const s = (q / TAU) * 8;
        const turns = Math.floor(s / 8);
        const x = s - turns * 8;
        const k = Math.floor(x);
        return turns * F[24 + i] + F[k * 3 + i] + (x - k) * DL[v.cells[r * 8 + Math.min(7, k)]][i];
      };
      const pull = pullOf(v.cells, r) * Math.min(1, Math.max(0, (w - Math.PI) / Math.PI));
      for (let j = 0; j < N; j++) {
        const q = ((j + 0.5) / N) * TAU + TAU / 16;
        let c: Lin;
        if (w < 1e-3) c = DL[v.cells[r * 8 + (Math.floor((j + 6) / 12) % 8)]];
        else {
          const [a, b] = v.dir >= 0 ? [q, q + w] : [q - w + TAU, q + TAU];
          c = [0, 1, 2].map((i) => (at(b, i) - at(a, i)) / ((w / TAU) * 8)) as unknown as Lin;
        }
        const out = packL(pull ? mixL(c, WHITISH, pull) : c);
        table[r * N + j] = v.dark && out === -1 ? paper : out;
      }
    }
  }

  function draw(v: View) {
    if (!g || !pix) return;
    const { sE, cE, k, cx, cy } = camOf(v.cam);
    const paper = v.dark ? rgba("#e6ebf3") : rgba("#ffffff");
    const rule = v.dark ? rgba("#cdd8ec") : rgba("#dcebf8");
    const disk = v.dark ? rgba("#f4f6fb") : rgba("#ffffff");
    const scr = (X: number, Y: number, Z: number) => [cx + k * X, cy - k * (Y * sE + Z * cE)] as const;
    // 机（ノートの 罫線）
    for (let y = 0; y < H; y++) {
      const Y = (cy - (y + 0.5)) / (k * sE);
      const f = ((Y % 12) + 12) % 12;
      buf.fill(Math.min(f, 12 - f) * k * sE <= 0.5 ? rule : paper, y * W, y * W + W);
    }
    // こまの 向き（a 軸・u と v は 紙の 上の 向き）と 紙の まんなか
    const a = [Math.sin(v.th) * Math.cos(v.ph), Math.sin(v.th) * Math.sin(v.ph), Math.cos(v.th)];
    const ul = Math.hypot(1 - a[0] * a[0], a[0] * a[1], a[0] * a[2]);
    const u = [(1 - a[0] * a[0]) / ul, (-a[0] * a[1]) / ul, (-a[0] * a[2]) / ul];
    const w3 = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
    const C = [v.x + a[0] * LOW, v.y + a[1] * LOW, a[2] * LOW];
    // かげ（左上から 光）と 先の あと
    const [gx, gy] = scr(C[0], C[1], 0);
    const [rx, ry] = [k * R * 0.86, k * R * 0.86 * sE];
    for (let y = Math.max(0, Math.floor(gy - ry + 2)); y < Math.min(H, gy + ry + 3); y++)
      for (let x = Math.max(0, Math.floor(gx - rx + 2)); x < Math.min(W, gx + rx + 3); x++) {
        const [dx, dy] = [(x + 0.5 - gx - 2) / rx, (y + 0.5 - gy - 2) / ry];
        if (dx * dx + dy * dy <= 1) buf[y * W + x] = shade(buf[y * W + x], 0.93);
      }
    const tr = v.trail;
    for (let i = 2; i < tr.length; i += 2) {
      const [x0, y0] = scr(tr[i - 2], tr[i - 1], 0);
      const [x1, y1] = scr(tr[i], tr[i + 1], 0);
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
      for (let s = 0; s <= n; s++) {
        const [x, y] = [Math.floor(x0 + ((x1 - x0) * s) / n), Math.floor(y0 + ((y1 - y0) * s) / n)];
        if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = LEAD;
      }
    }
    // えんぴつ（下の 半分は 紙の 前に、上の 半分は あとで）
    const P = (t: number) => scr(v.x + a[0] * t, v.y + a[1] * t, a[2] * t);
    const rad = 2 * k;
    const sticks = (parts: readonly (readonly [number, number, number, number, number])[]) => {
      for (const pass of [0, 1])
        for (const [t0, t1, col, r0, r1] of parts) {
          const [[ax, ay], [bx, by]] = [P(t0), P(t1)];
          const [dx, dy] = [bx - ax, by - ay];
          const L2 = dx * dx + dy * dy || 1e-6;
          const rr = pass ? rad : rad + 1;
          for (let y = Math.max(0, Math.floor(Math.min(ay, by) - rr)); y <= Math.min(H - 1, Math.max(ay, by) + rr); y++)
            for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - rr)); x <= Math.min(W - 1, Math.max(ax, bx) + rr); x++) {
              const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / L2));
              if (Math.hypot(x + 0.5 - ax - t * dx, y + 0.5 - ay - t * dy) <= (pass ? rad : rad + 1) * (r0 + (r1 - r0) * t)) buf[y * W + x] = pass ? col : NAVY;
            }
        }
    };
    sticks([[0, 0.14 * LOW, PEN.lead, 0.35, 0.55], [0.14 * LOW, 0.45 * LOW, PEN.cone, 0.55, 1], [0.45 * LOW, LOW, PEN.wood, 1, 1]]);
    // 紙（1 ドットずつ：見る 線と 紙の 面が まじわる 所 → 紙の 上の 場所 → わ・角度 → 色）
    fillTable(v, disk);
    const right = [1, 0, 0];
    const up = [0, sE, cE];
    const d = [0, cE, -sE];
    const dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    let da = dot(d, a);
    if (Math.abs(da) < 1e-4) da = -1e-4;
    const [tX, tU, t0] = [-dot(right, a) / da, -dot(up, a) / da, dot(C, a) / da];
    const lin2 = (e: number[]) => {
      const de = dot(d, e);
      return [dot(right, e) + tX * de, dot(up, e) + tU * de, t0 * de - dot(C, e)];
    };
    const [Ua, Va] = [lin2(u), lin2(w3)];
    const [ccx, ccy] = scr(C[0], C[1], C[2]);
    const ex = k * R * Math.hypot(u[0], w3[0]) + 2;
    const ey = k * R * Math.hypot(dot(u, up), dot(w3, up)) + 2;
    const [x0, x1, y0, y1] = [Math.max(0, Math.floor(ccx - ex)), Math.min(W - 1, Math.ceil(ccx + ex)), Math.max(0, Math.floor(ccy - ey)), Math.min(H - 1, Math.ceil(ccy + ey))];
    const sharp = Math.max(0, 1 - v.blur / 0.6);
    const ink = (c: number, t: number) => blend(c, NAVY, t);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        mask[i] = 0;
        const [X, Uy] = [(x + 0.5 - cx) / k, (cy - (y + 0.5)) / k];
        const uu = Ua[0] * X + Ua[1] * Uy + Ua[2];
        const vv = Va[0] * X + Va[1] * Uy + Va[2];
        const r2 = uu * uu + vv * vv;
        if (r2 > R * R) continue;
        mask[i] = 1;
        const rho = Math.sqrt(r2) / R;
        if (rho < HUB) {
          buf[i] = Math.abs(rho - HUB) * R * k < 0.7 ? ink(disk, 0.3) : disk;
          continue;
        }
        const ring = rho < MID ? 0 : 1;
        const q = (((Math.atan2(uu, vv) - v.al) % TAU) + TAU) % TAU;
        let c = table[ring * N + Math.min(N - 1, Math.floor((q / TAU) * N))];
        // えんぴつの 線：わの さかい（いつも うすく）・マスの さかい（まわると きえる）・しるしの マス
        const s = (q / TAU) * 8 + 0.5;
        const edge = Math.min(s - Math.floor(s), Math.ceil(s) - s) * (TAU / 8) * rho * R * k;
        const ringEdge = Math.min(Math.abs(rho - MID), Math.abs(rho - HUB)) * R * k;
        if (v.hot >= 0 && v.hot === (ring ? 8 : 0) + (Math.floor(s) % 8) && (edge < 1.4 || ringEdge < 1.4 || (1 - rho) * R * k < 1.6)) c = HOT;
        else if (ringEdge < 0.55) c = ink(c, 0.32);
        else if (sharp > 0 && edge < 0.55) c = ink(c, 0.42 * sharp);
        buf[i] = c;
      }
    // 紙の ふち
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (mask[i] && (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W])) buf[i] = NAVY;
      }
    sticks([[LOW, LOW + 0.8 * UP, PEN.wood, 1, 1], [LOW + 0.8 * UP, LOW + 0.86 * UP, PEN.band, 1, 1], [LOW + 0.86 * UP, LOW + UP, PEN.rub, 1, 1]]);
    // きらきら（8 色 ぜんぶの こまが ぜんぶ まざっている とき）
    if (v.glow > 0)
      for (let n = 0; n < 12; n++) {
        const ang = n * 0.52 + v.now * 0.0011 * ((n % 3) + 1) * (n % 2 ? 1 : -1);
        const tw = Math.sin(v.now * 0.006 + n * 1.7);
        if (tw < 0.2 - v.glow) continue;
        const [sx, sy] = [Math.round(ccx + Math.cos(ang) * k * R * 1.16), Math.round(ccy + Math.sin(ang) * k * R * 1.16 * Math.max(sE, 0.5))];
        const col = rgba(DYES[(n % 8) + 1]);
        for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [px, py] = [sx + ox, sy + oy];
          if (px >= 0 && py >= 0 && px < W && py < H && (tw > 0.7 || (ox === 0 && oy === 0))) buf[py * W + px] = col;
        }
      }
    pix.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(pix.canvas, 0, 0, cv.width, cv.height);
  }
  return { draw };
}
