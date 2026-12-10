/*
 * 白紙ひとふで（secret-hitofude.tsx）の 中身：図（30）・きょうの ひとふで・決まり（ぜんぶの 線を 1 回ずつ）。React は 使わない（node からも 読める）。
 * v0.50.0（2026-12-10 ユーザー「20 周目も足す」）
 * - 図は 点と 線。線は まっすぐ・2 次・3 次の 曲線（c が 曲げる 点）。線が 交わる だけの 所は 点では ない（いえの ×）。
 *   同じ 2 つの 点を むすぶ 線が 2 本の ことも ある（ハート・花びら）。かざり（目・ほっぺ・まど）は なぞらない
 * - 図は 10 × 10 の 台に おさめる。点と 点は スマホ（幅 320）でも 44px 以上 はなす・線は ほかの 点の そばを とおらない
 * - とける 図：つながっていて、線の 数が 奇数の 点が 0 か 2（2 なら、はじめる 点は その どちらか）。
 *   とちゅうからでも のこりが 1 本の みちで かけるか（canFinish）・つぎの 1 本（nextOf）・ぜんぶの 順（solve）
 * - きょうの ひとふで（dailyOf）：日づけから（だれでも 同じ）。5 たての 点の 左半分を、まん中の 列から 歩いて（まん中の たての 線は 歩かない）
 *   鏡に うつす → 奇数の 点は 0 か 2 で、いつも とける
 * - 確かめ：.work/agent-hitofude/check.mjs（30 の 図と、きょうの ひとふで 10 年分）・sheet.mjs（図の 一覧の 絵）
 */

export type Pt = readonly [number, number];
/** 線（点 a から 点 b。c は 曲げる 点：なし＝まっすぐ・1 つ＝2 次・2 つ＝3 次） */
export type Edge = { readonly a: number; readonly b: number; readonly c: readonly Pt[] };
/** かざり（なぞらない だ円） */
export type Deco = { readonly x: number; readonly y: number; readonly rx: number; readonly ry: number; readonly fill: string };
export type Fig = { readonly id: string; readonly name: string; readonly g: number; readonly pts: readonly Pt[]; readonly es: readonly Edge[]; readonly deco: readonly Deco[] };

/** 台の 大きさ（SVG の viewBox 0 0 10 10） */
export const SIZE = 10;
const PAD = 0.85;
const FILL: Record<string, string> = { k: "#1f2547", p: "#f7a9c9", s: "#cdeefc", o: "#f39a2b", r: "#e2453c", w: "#ffffff", l: "#c9d3e6" };

/* ───── 線の 形 ───── */

/** 曲線の 上の 点（t は 0〜1） */
export function bez(p: Pt, c: readonly Pt[], q: Pt, t: number): Pt {
  const u = 1 - t;
  if (!c.length) return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  if (c.length === 1) return [u * u * p[0] + 2 * u * t * c[0][0] + t * t * q[0], u * u * p[1] + 2 * u * t * c[0][1] + t * t * q[1]];
  const [a, b] = [u * u * u, 3 * u * u * t];
  const [d, e] = [3 * u * t * t, t * t * t];
  return [a * p[0] + b * c[0][0] + d * c[1][0] + e * q[0], a * p[1] + b * c[0][1] + d * c[1][1] + e * q[1]];
}
/** 線 i の 上の 点（from の がわから t） */
export function pointOn(f: Fig, i: number, t: number, from = f.es[i].a): Pt {
  const e = f.es[i];
  return bez(f.pts[e.a], e.c, f.pts[e.b], from === e.a ? t : 1 - t);
}
const xy = ([x, y]: Pt) => `${+x.toFixed(3)} ${+y.toFixed(3)}`;
/** 線 i の SVG の d（from から かく 向きで。色の 線が その 向きに のびる） */
export function dOf(f: Fig, i: number, from = f.es[i].a) {
  const e = f.es[i];
  const rev = from !== e.a;
  const [p, q] = rev ? [f.pts[e.b], f.pts[e.a]] : [f.pts[e.a], f.pts[e.b]];
  const c = rev ? e.c.slice().reverse() : e.c;
  return `M${xy(p)}${"LQC"[c.length]}${[...c, q].map(xy).join(" ")}`;
}
/** 図の ぜんぶの 線（えらぶ 札の 小さい 絵） */
export const allD = (f: Fig) => f.es.map((_, i) => dOf(f, i)).join("");
/** 線ごとに 17 この 点（指で なぞった 線が どれに 近いか・ヒントの 矢印） */
const SAMPLES = new WeakMap<Fig, Pt[][]>();
export function samplesOf(f: Fig): Pt[][] {
  let s = SAMPLES.get(f);
  if (!s) SAMPLES.set(f, (s = f.es.map((e) => Array.from({ length: 17 }, (_, k) => bez(f.pts[e.a], e.c, f.pts[e.b], k / 16)))));
  return s;
}

/* ───── 決まり（ぜんぶの 線を 1 回ずつ。えんぴつは はなさない） ───── */

export const other = (e: Edge, v: number) => (e.a === v ? e.b : e.a);
/** 点ごとの、のこりの 線の 数（used の 線は かぞえない） */
export function degOf(f: Fig, used: readonly boolean[] = []) {
  const d = f.pts.map(() => 0);
  f.es.forEach((e, i) => {
    if (used[i]) return;
    d[e.a]++;
    d[e.b]++;
  });
  return d;
}
/** のこりの 線を、at から 1 本の みちで ぜんぶ かけるか（のこり 0 本なら true） */
export function canFinish(f: Fig, used: readonly boolean[], at: number): boolean {
  const d = degOf(f, used);
  if (d.every((v) => !v)) return true;
  if (!d[at]) return false;
  const odd = d.flatMap((v, i) => (v % 2 ? [i] : []));
  if (odd.length > 2 || (odd.length === 2 && !odd.includes(at))) return false;
  // のこりの 線が ぜんぶ つながっているか（at から たどる）
  const seen = new Set([at]);
  const stack = [at];
  for (let v = stack.pop(); v !== undefined; v = stack.pop()) {
    for (let i = 0; i < f.es.length; i++) {
      const e = f.es[i];
      if (used[i] || (e.a !== v && e.b !== v) || seen.has(other(e, v))) continue;
      seen.add(other(e, v));
      stack.push(other(e, v));
    }
  }
  return d.every((v, i) => !v || seen.has(i));
}
/** そこから はじめて とけるか */
export const okStart = (f: Fig, v: number) => canFinish(f, [], v);
/** はじめる 点の ヒント（線の 数が 奇数の 点が あれば その 1 つ。なければ 線の いちばん 多い 点） */
export function startOf(f: Fig) {
  const d = degOf(f);
  const odd = d.findIndex((v) => v % 2 === 1);
  return odd >= 0 ? odd : d.indexOf(Math.max(...d));
}
/** つぎの 1 本（かいても のこりが とける 線。なければ −1） */
export function nextOf(f: Fig, used: readonly boolean[], at: number) {
  const u = f.es.map((_, i) => !!used[i]);
  for (let i = 0; i < f.es.length; i++) {
    const e = f.es[i];
    if (u[i] || (e.a !== at && e.b !== at)) continue;
    u[i] = true;
    if (canFinish(f, u, other(e, at))) return i;
    u[i] = false;
  }
  return -1;
}
/** ぜんぶの 線の 順（start から。とけなければ null） */
export function solve(f: Fig, start = startOf(f)): number[] | null {
  if (!okStart(f, start)) return null;
  const used = f.es.map(() => false);
  const out: number[] = [];
  for (let at = start; out.length < f.es.length; ) {
    const i = nextOf(f, used, at);
    if (i < 0) return null;
    used[i] = true;
    out.push(i);
    at = other(f.es[i], at);
  }
  return out;
}

/* ───── 図を つくる（字で 書いた 点と 線を 台に おさめる） ───── */

type Raw = { pts: Pt[]; es: Edge[]; deco: Deco[] };
const round = (v: number) => Math.round(v * 1000) / 1000;
/** 点「a0,1 b2,3」・線「ab ab(1,2) ab(1,2)(3,4)」・かざり「x,y,rx,ry,色」 */
function parse(P: string, E: string, D = ""): Raw {
  const ids = new Map<string, number>();
  const pts: Pt[] = [];
  for (const tok of P.trim().split(/\s+/)) {
    const m = /^([a-zA-Z])(-?[\d.]+),(-?[\d.]+)$/.exec(tok);
    if (!m) throw new Error(`hitofude: point ${tok}`);
    ids.set(m[1], pts.length);
    pts.push([Number(m[2]), Number(m[3])]);
  }
  const at = (k: string) => {
    const v = ids.get(k);
    if (v === undefined) throw new Error(`hitofude: no point ${k}`);
    return v;
  };
  const es = E.trim()
    .split(/\s+/)
    .map((tok): Edge => {
      const m = /^([a-zA-Z])([a-zA-Z])((?:\(-?[\d.]+,-?[\d.]+\)){0,2})$/.exec(tok);
      if (!m) throw new Error(`hitofude: edge ${tok}`);
      return { a: at(m[1]), b: at(m[2]), c: [...m[3].matchAll(/\((-?[\d.]+),(-?[\d.]+)\)/g)].map((x) => [Number(x[1]), Number(x[2])] as const) };
    });
  const deco = D.trim()
    ? D.trim()
        .split(/\s+/)
        .map((tok) => {
          const [x, y, rx, ry, col] = tok.split(",");
          return { x: Number(x), y: Number(y), rx: Number(rx), ry: Number(ry), fill: FILL[col] ?? col };
        })
    : [];
  return { pts, es, deco };
}
/** 台（10 × 10）の まん中に おさめる */
function fit(id: string, name: string, g: number, r: Raw): Fig {
  const all: Pt[] = [...r.pts];
  for (const e of r.es) for (let k = 1; k < 24; k++) all.push(bez(r.pts[e.a], e.c, r.pts[e.b], k / 24));
  for (const d of r.deco) all.push([d.x - d.rx, d.y - d.ry], [d.x + d.rx, d.y + d.ry]);
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = (SIZE - 2 * PAD) / Math.max(x1 - x0, y1 - y0);
  const [ox, oy] = [(SIZE - (x1 - x0) * s) / 2 - x0 * s, (SIZE - (y1 - y0) * s) / 2 - y0 * s];
  const m = (p: Pt): Pt => [round(p[0] * s + ox), round(p[1] * s + oy)];
  return {
    id,
    name,
    g,
    pts: r.pts.map(m),
    es: r.es.map((e) => ({ a: e.a, b: e.b, c: e.c.map(m) })),
    deco: r.deco.map((d) => ({ x: round(d.x * s + ox), y: round(d.y * s + oy), rx: round(d.rx * s), ry: round(d.ry * s), fill: d.fill })),
  };
}
const polar = (cx: number, cy: number, r: number, deg: number): Pt => [round(cx + r * Math.cos((deg * Math.PI) / 180)), round(cy + r * Math.sin((deg * Math.PI) / 180))];
/** 円の 上に n この 点（上から 時計まわり） */
const ring = (n: number, r: number, turn = 0) => Array.from({ length: n }, (_, i) => polar(0, 0, r, -90 + turn + (360 * i) / n));
/** 点 i と 点 j を、まん中から d だけ 外へ ふくらませる 2 次の 曲げ点 */
function bulge(P: readonly Pt[], i: number, j: number, d: number): Pt {
  const [p, q] = [P[i], P[j]];
  const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const [nx, ny] = [-(q[1] - p[1]), q[0] - p[0]];
  const l = Math.hypot(nx, ny) || 1;
  return [round(mx + (nx / l) * d), round(my + (ny / l) * d)];
}
const E = (a: number, b: number, ...c: Pt[]): Edge => ({ a, b, c });

/* ───── 30 の 図（3 つの まとまり × 10。だんだん むずかしく） ───── */

export const GROUPS = ["はじめての ひとふで", "いろんな もの", "たつじんへの みち"] as const;

/** ほし（5 この 点を 1 つ とばしで） */
function star(): Raw {
  const pts = ring(5, 4);
  return { pts, es: pts.map((_, i) => E(i, (i + 2) % 5)), deco: [] };
}
/** ほしの まど（ほし＋まわりの 五角形） */
function starWindow(): Raw {
  const pts = ring(5, 4);
  return { pts, es: [...pts.map((_, i) => E(i, (i + 2) % 5)), ...pts.map((_, i) => E(i, (i + 1) % 5))], deco: [] };
}
/** やえの ほし（八角形の 中に しかく 2 つ） */
function octWindow(): Raw {
  const pts = ring(8, 4, 22.5);
  return { pts, es: [...pts.map((_, i) => E(i, (i + 1) % 8)), ...pts.map((_, i) => E(i, (i + 2) % 8))], deco: [] };
}
/** さんかくの もよう（さんかくを 4 つに わけて、かどの 3 つを また 4 つに） */
function gasket(): Raw {
  const pts: Pt[] = [];
  const es: Edge[] = [];
  const at = (p: Pt) => {
    const k = pts.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01);
    return k >= 0 ? k : pts.push([round(p[0]), round(p[1])]) - 1;
  };
  const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const cut = (a: Pt, b: Pt, c: Pt, n: number) => {
    if (!n) return es.push(E(at(a), at(b)), E(at(b), at(c)), E(at(c), at(a)));
    const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)];
    cut(a, ab, ca, n - 1);
    cut(ab, b, bc, n - 1);
    cut(ca, bc, c, n - 1);
  };
  cut([4, 0], [8, 6.93], [0, 6.93], 2);
  return { pts, es, deco: [] };
}
/** 8 まいの 花（まん中の 輪と、花びら 8 まい） */
function flower(): Raw {
  const inner = ring(8, 2.1);
  const tips = ring(8, 4.4);
  const pts: Pt[] = [...inner, ...tips];
  const es: Edge[] = [];
  inner.forEach((_, i) => es.push(E(i, (i + 1) % 8, bulge(pts, i, (i + 1) % 8, -0.25))));
  tips.forEach((_, i) => es.push(E(i, i + 8, bulge(pts, i, i + 8, 1.05)), E(i, i + 8, bulge(pts, i, i + 8, -1.05))));
  return { pts, es, deco: [{ x: 0, y: 0, rx: 1.25, ry: 1.25, fill: "#fbe08a" }] };
}

const RAW: readonly (readonly [string, string, number, () => Raw])[] = [
  ["sankaku", "さんかく", 0, () => parse("a4,0 b8,6.9 c0,6.9", "ab bc ca")],
  ["heart", "ハート", 0, () => parse("a4,2.1 b4,7.8", "ab(2.4,-0.6)(-1.4,3.4) ab(5.6,-0.6)(9.4,3.4)")],
  ["sakana", "さかな", 0, () => parse("a0,4 b8,1.8 c8,6.2", "ac(4.6,-0.8) ab(4.6,8.8) bc", "1.7,3.5,0.32,0.32,k")],
  ["hoshi", "ほし", 0, star],
  ["shikaku", "しかく", 0, () => parse("a0,0 b7,0 c7,7 d0,7", "ab bc cd da ac")],
  ["fuusen", "ふうせん", 0, () => parse("a2.2,0 b2.2,4.6 c6,0.8 d6,5.4 h4.1,8.4", "ab(0.2,0)(0.3,3.5) ab(4.2,0)(4.1,3.5) cd(4,0.8)(4.1,4.3) cd(8,0.8)(7.9,4.3) bh(2.6,6.8) dh(5.7,7)")],
  ["koma", "こま", 0, () => parse("a4,-0.4 b4,1.8 c0.2,3.7 d7.8,3.7 e4,8", "ab(3,0.7) ab(5,0.7) bc(1.4,1.9) bd(6.6,1.9) ce(0.9,6.4) de(7.1,6.4) cd cd(4,5.6)")],
  ["onigiri", "おにぎり", 0, () => parse("a4,0 b0,6.6 c8,6.6 d2.7,7.1 e5.3,7.1 f5.3,4.5 g2.7,4.5", "ab(1,2.6) ac(7,2.6) bd(0.6,7.1) de ec(7.4,7.1) dg gf fe")],
  ["hikouki", "紙ひこうき", 0, () => parse("a8,3.6 b0.2,0 c0.2,7.2 d1.1,2.4 e1.1,4.8", "ab bd de ec ca ad ae")],
  ["ie", "いえ", 0, () => parse("a0,7 b6,7 c6,3 d0,3 e3,0", "ab bc cd da ac bd ce de")],

  ["crepe", "クレープ", 1, () => parse("a4,8.6 b0.6,2.8 c7.4,2.8 d2.13,5.41 e2.9,1.6 f5.1,1.6", "bc be(1.6,0.2) ef(4,0.2) fc(6.4,0.2) bd da ca cd(4.4,3.6)", "3.6,1.25,0.42,0.36,r 4.9,1.15,0.3,0.26,o")],
  ["kasa", "かさ", 1, () => parse("a4,0 b0,4 c8,4 d2.67,4 e5.33,4 f4,7.6 g2.2,7.4", "ab(0.6,0.4) ac(7.4,0.4) bd(1.33,3.3) de(4,3.3) ec(6.67,3.3) af fg(4,9.6)(2.2,9.6)")],
  ["present", "プレゼント", 1, () => parse("a0,2.6 b8,2.6 c8,8.4 d0,8.4 e4,2.6 f4,8.4 g1.4,0.2 h6.6,0.2", "ae eb bc cf fd da ef eg(2.1,2.1) eg(3.3,0.7) eh(5.9,2.1) eh(4.7,0.7)")],
  ["tento", "テント", 1, () => parse("a4,0.6 b0,2.6 c8,2.6 d0,4.2 e8,4.2 f2.67,4.2 g5.33,4.2 h0.6,8.4 i7.4,8.4 j5.6,-0.2", "ab ac bd ce df(1.33,5.3) fg(4,5.3) ge(6.67,5.3) dh ei hi aj(4.9,-0.6) aj(4.7,0.5)")],
  ["fune", "ふね", 1, () => parse("a0,5.4 b8,5.4 c6.4,7.6 d1.6,7.6 e4,5.4 f4,-0.4 g1,4 h7,4 i5.8,0.2 j4,1.2", "ae eb bc(7.6,7) cd da(0.4,7) fj je jg(0.9,1.4) ge jh(7.1,1.4) he fi(5,-0.8) fi(4.8,0.3)")],
  ["roket", "ロケット", 1, () => parse("a4,0 b2.4,2.8 c5.6,2.8 d2.4,5.2 e5.6,5.2 f2.4,7.4 g5.6,7.4 h0.4,8.4 i7.6,8.4 j4,9.8", "ab(2.4,1) ac(5.6,1) bd df ce eg fg dh hf ei ig fj(2.8,9.2) jg(5.2,9.2)", "4,4.1,0.75,0.75,s")],
  ["tako", "たこ", 1, () => parse("a3,0 b0.4,2.8 c5.6,2.8 d3,6.2 e4.6,7.8 f7.2,8.6 g3.26,9.14 h5.94,6.46", "ab ac bd cd ad de(3.2,7.6) ef(6,7.4) eg(4.39,8.93) eg(3.47,8.01) eh(5.73,7.59) eh(4.81,6.67)")],
  ["tentou", "てんとうむし", 1, () => parse("a4,2.4 b4,8.4 c4,0.4 d2.1,-0.6 e5.9,-0.6", "ab(-0.6,2.6)(-0.2,8.8) ab(8.6,2.6)(8.2,8.8) ab ac(2.4,1.5) ac(5.6,1.5) cd(2.77,0.43) cd(3.33,-0.63) ce(5.23,0.43) ce(4.67,-0.63)", "2.4,4.6,0.45,0.45,k 2.6,6.6,0.4,0.4,k 5.6,4.6,0.45,0.45,k 5.4,6.6,0.4,0.4,k")],
  [
    "shiro",
    "しろの かお",
    1,
    () => parse("a1,2.4 b7.4,2.4 c7.4,4.3 d1,4.3 e-1,3.35 f-1.3,6", "ab(1,-0.8)(7.4,-0.8) ab bc cd cd(7.4,9.2)(1,9.2) da ae(0,1.9) ed(0,4.8) ef(-0.6,4.8) ef(-1.7,4.6)", "4.4,5.7,0.22,0.42,k 6.2,5.7,0.22,0.42,k 3.4,6.8,0.48,0.3,p 7,6.8,0.48,0.3,p 5.3,7,0.36,0.14,k"),
  ],
  [
    "choucho",
    "ちょうちょ",
    1,
    () =>
      parse(
        "a4,2.4 b4,4.6 d0.3,1 e7.7,1 f1,7.8 g7,7.8 h2.8,0 i5.2,0",
        "ab(3.4,3.5) ab(4.6,3.5) bd(2.6,2.4)(1.2,-0.6) bd(2.4,5.2)(-0.4,3.6) be(5.4,2.4)(6.8,-0.6) be(5.6,5.2)(8.4,3.6) bf(2.6,5)(0,5.8) bf(3.6,6.8)(2.6,8.8) bg(5.4,5)(8,5.8) bg(4.4,6.8)(5.4,8.8) ah(3.6,1) ai(4.4,1)",
      ),
  ],

  ["hoshimado", "ほしの まど", 2, starWindow],
  ["tsuru", "つる", 2, () => parse("a-0.2,2.6 b0.8,1.2 c2,5 d4.2,6.8 e6.4,5 f8,1.6 g4.4,0 h3.4,4.4 i5,4.4", "ab bc bh cd de ef fi hg gi hd id hi")],
  ["houseki", "ほうせき", 2, () => parse("a2.4,0.4 b4,0.4 c5.6,0.4 d0,2.6 e8,2.6 f2.8,2.6 g5.2,2.6 h4,8.4", "ab bc ce eh hd da df fg ge fb bg gh hf")],
  [
    "yuki",
    "ゆきだるま",
    2,
    () => parse("a4,3.9 b2.45,1.5 c5.55,1.5 d2.9,-0.6 e5.1,-0.6 f4,9.3 g1.49,5.6 h6.51,5.6 i-0.6,4.2 j8.6,4.2", "ab(2.3,3.6) ac(5.7,3.6) bc bd de ec ag(2.17,3.9) gf(0.9,7.2)(2.4,9.3) ah(5.83,3.9) hf(7.1,7.2)(5.6,9.3) gi(0.88,4.24) gi(0.0,5.56) hj(7.12,4.24) hj(8.0,5.56)", "3.4,2.4,0.2,0.2,k 4.6,2.4,0.2,0.2,k 4,3.02,0.34,0.17,o 4,5.6,0.2,0.2,k 4,6.8,0.2,0.2,k 4,8,0.2,0.2,k"),
  ],
  ["tree", "ツリー", 2, () => parse("a4,0 b1.2,3.4 c3,3.4 d0,7.2 e3.1,7.2 f4.9,7.2 g8,7.2 h5,3.4 i6.8,3.4 j3.1,9.2 k4.9,9.2", "ab bc cd de ef fg gh hi ia ej jk kf ch cf he", "2.3,5.8,0.3,0.3,r 5.8,6.1,0.3,0.3,#3b5cc4 4,2.3,0.28,0.28,#f7d03a 1.6,6.7,0.26,0.26,#5fbe85 6.5,6.6,0.26,0.26,o 4,4.4,0.24,0.24,#ee82b4")],
  ["yae", "やえの ほし", 2, octWindow],
  [
    "densha",
    "でんしゃ",
    2,
    () => parse("a0.4,2 b7.6,2 c7.6,6.6 d0.4,6.6 e2.4,6.6 f5.6,6.6 g2.4,8.6 h5.6,8.6 i4,1.2 j2.8,-0.3 k4,-1.8 l5.2,-0.3 m0.4,4.6 n7.6,4.6", "ai(0.8,1.3) ib(7.2,1.3) am md bn nc de ef fc eg(1.3,7.6) eg(3.5,7.6) fh(4.5,7.6) fh(6.7,7.6) ij jk kl li mn", "1.9,3.2,0.75,0.55,s 4,3.2,0.75,0.55,s 6.1,3.2,0.75,0.55,s"),
  ],
  [
    "bandana",
    "バンダナ",
    2,
    () => parse("a4,0 b8,4 c4,8 d0,4 e6,2 f6,6 g2,6 h2,2 i4,4", "ae eb bf fc cg gd dh ha ef fg gh he ie(5.64,3.64) ie(4.36,2.36) if(5.64,4.36) if(4.36,5.64) ig(2.36,4.36) ig(3.64,5.64) ih(2.36,3.64) ih(3.64,2.36)"),
  ],
  ["sierpinski", "さんかくの もよう", 2, gasket],
  ["hana", "8まいの 花", 2, flower],
];
export const FIGS: readonly Fig[] = RAW.map(([id, name, g, make]) => fit(id, name, g, make()));
export const FIG_IDS: readonly string[] = FIGS.map((f) => f.id);
/** さいごの 図（とけたら ひみつ「ひとふでの たつじん」） */
export const LAST_ID = FIG_IDS[FIG_IDS.length - 1];
export const figOf = (id: string) => FIGS.find((f) => f.id === id);

/* ───── きょうの ひとふで（日づけから。だれでも 同じ） ───── */

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seedOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
export const DAILY = "d";
const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** 1 回 ためす（よい 形に ならなければ null） */
function tryDaily(r: () => number): Fig | null {
  const rows = r() < 0.5 ? 5 : 4;
  const key = (x: number, y: number) => y * 5 + x;
  const half = new Set<string>();
  let [x, y] = [2, Math.floor(r() * rows)];
  const len = 6 + Math.floor(r() * 4);
  for (let n = 0; n < len; n++) {
    const can = STEPS.map(([dx, dy]) => [x + dx, y + dy, dx, dy] as const).filter(([nx, ny, dx]) => nx >= 0 && nx <= 2 && ny >= 0 && ny < rows && !(x === 2 && dx === 0) && !half.has(`${Math.min(key(x, y), key(nx, ny))}-${Math.max(key(x, y), key(nx, ny))}`));
    if (!can.length) break;
    // たて・よこを すこし えらびやすく
    const w = can.map(([, , dx, dy]) => (dx && dy ? 2 : 3));
    let pick = r() * w.reduce((s, v) => s + v, 0);
    const k = w.findIndex((v) => (pick -= v) < 0);
    const [nx, ny] = can[k < 0 ? can.length - 1 : k];
    half.add(`${Math.min(key(x, y), key(nx, ny))}-${Math.max(key(x, y), key(nx, ny))}`);
    [x, y] = [nx, ny];
  }
  if (half.size < 6) return null;
  const pairs = [...half].map((s) => s.split("-").map(Number));
  const mirror = (v: number) => Math.floor(v / 5) * 5 + (4 - (v % 5));
  const all = [...pairs, ...pairs.map(([a, b]) => [mirror(a), mirror(b)])];
  const used = [...new Set(all.flat())].sort((a, b) => a - b);
  const pts = used.map((v): Pt => [v % 5, Math.floor(v / 5)]);
  const f = fit(DAILY, "きょうの ひとふで", -1, { pts, es: all.map(([a, b]) => E(used.indexOf(a), used.indexOf(b))), deco: [] });
  const d = degOf(f);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  // 分かれ道が 3 つ 以上・はばと 高さが 3 列 以上・とける
  if (d.filter((v) => v >= 3).length < 3 || Math.min(...xs) > 1 || Math.max(...ys) - Math.min(...ys) < 2 || !solve(f)) return null;
  return f;
}
const DAILY_MEMO = new Map<string, Fig>();
/** きょうの ひとふで（day は YYYY-MM-DD） */
export function dailyOf(day: string): Fig {
  let f = DAILY_MEMO.get(day);
  if (f) return f;
  const seed = seedOf(`hitofude#${day}`);
  for (let k = 0; k < 500 && !f; k++) f = tryDaily(rng(seed + k * 7919)) ?? undefined;
  f ??= { ...FIGS[9], id: DAILY, name: "きょうの ひとふで", g: -1 };
  DAILY_MEMO.set(day, f);
  return f;
}
