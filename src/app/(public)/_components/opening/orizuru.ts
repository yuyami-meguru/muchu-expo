/*
 * おまけの演出「おりづる」：画面いっぱいの白紙から離れていくと、1 まいの正方形（くるっと 45 度まわる）。
 * 本物の折り方の順に、三角 → もう一度三角 → ふくろをひらいて四角 → うらがえして、うらも → 花びらのように持ち上げて
 * 鶴の基本形 → 細く折る → しっぽと首 → 頭、と 8 回折る（折る前に、折る所の点線。折った順に、折り目が 8 色。ぽん、で、ドレミファソラシド）。
 * 羽をひらくと、羽のふちが 8 色にかがやく鶴に。はばたくたびに、8 色の小さな羽根がまう。
 * 下で見ているしろは、折りおわるたびに、ばんざい。さいごに鶴の背中へぴょんと乗って、くるりと輪をえがいて、空へ飛んでいく。
 * v0.44.0（2026-12-03 ユーザー「14 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。160〜860：離れて、正方形に（520〜1140：しろが、右から歩いてくる）
 * - 840〜1270：三角に折る（1 赤）。1230〜1640：もう一度、三角に（2 オレンジ）
 * - 1660〜2180：上の 1 まいを立てて、ふくろをひらいて、四角につぶす（3 黄）。2120〜2640：うらがえしながら、2200〜2740：うらも（4 緑）
 * - 2780〜3400：角を持ち上げる花びら折り。手前とおくを、いっしょに（5 水色）→ ひし形の、鶴の基本形
 * - 3400〜3740：下のふちを、まん中へ細く折る（6 青）。3740〜4200：しっぽと首（7 紫）。4190〜4400：頭（8 ピンク）
 * - 4400〜4900：羽をひらく（体がふくらんで、ななめを向く）。4880〜：はばたく（0.3 秒に 1 回）。5180〜5600：しろが、背中へ
 * - 5780〜7180：左へ出て、輪をえがいて回りながら、上へ。画面の外へ飛んでいく。7300 で終わり
 *
 * 作り：
 * - 折る紙（鶴の基本形まで）は、20 まいの三角形。まん中から 4 つの角への向き（長さはいつも 1）を動かすだけで、辺のまん中の点は
 *   「紙の長さが変わらない」式で決まる。花びら折りも、折り目を軸に角を回した角度から、横の点が式で決まる（どのとちゅうも本物の紙の形）
 * - できあがる鶴は、基本形の実際の寸法から作った面（羽は、付け根から先へ 5 つの帯。はばたくと、しなる）。手前とおくは同じ形
 * - どの面が手前かは、毎こま、画面で重なる 2 まいの面を全部くらべて決める（重なったまん中の所で、カメラに近い方）。
 *   ぴったり重なった紙だけは、折り方で決まる順（表と表が合わさった組）
 * - 光は左上の手前から。面の向きで明るさを変える。上に重なったふちは、下の紙にだけ、かげの線（source-atop）。
 *   下のページに落ちるかげは、56 px の小さな絵に形をぬって、ひろげて置く（やわらかくぼける）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、左右が入れかわる・羽根の飛び方が変わる。
 *   裏のキャンバスは、しろとかげの小さな絵だけ（終わったら dispose で 0 にする）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hexRgb, lerp, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const ZOOM: [number, number] = [160, 860]; // 白紙から離れて、正方形に（くるっと 45 度）
const F1: [number, number] = [840, 1270]; // 三角に折る
const F2: [number, number] = [1230, 1640]; // もう一度、三角に
const S1: [number, number] = [1660, 2180]; // ふくろを立てて、ひらいて、四角につぶす
const TURN: [number, number] = [2120, 2640]; // うらがえす
const S2: [number, number] = [2200, 2740]; // うらも、同じように
const PT: [number, number] = [2780, 3400]; // 花びらのように持ち上げる（鶴の基本形）
const NR: [number, number] = [3400, 3740]; // ふちを、細く折る
const LGT: [number, number] = [3740, 4080]; // しっぽ
const LGN: [number, number] = [3860, 4200]; // 首
const HD: [number, number] = [4190, 4400]; // 頭
const WG: [number, number] = [4400, 4900]; // 羽をひらく
const FLAP0 = 4880; // はばたきはじめる
const FLAPT = 300; // 1 回のはばたき
const HOP: [number, number] = [5180, 5600]; // しろが、背中に乗る
const FLY: [number, number] = [5780, 7180]; // 飛んでいく
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const SQ = Math.SQRT1_2;
const HK = 1 - SQ; // まん中から、花びら折りの折り目まで（0.293）
const FOC = 4.6; // カメラまで
const INK = "#1f2547";
const inkA = (a: number) => `rgba(31,37,71,${clamp01(a).toFixed(3)})`;

type Facet = {
  /** 頂点の番号（表から見て、反時計まわり） */
  v: readonly number[];
  /** 辺の印（v[k]→v[k+1]）：0〜7 折り目の色・-1 紙のはし・-2 線なし・8 合わせ目・9 背中のふち */
  e: readonly number[];
  /** はじめの正方形の、上半分 1・下半分 -1（ぴったり重なったときの順に使う） */
  half: number;
  /** 辺ごとの、となりの面（なければ -1） */
  adj: number[];
  /** 羽の面：0 手前の羽・1 おくの羽（羽でなければ -1） */
  wing: number;
  /** 面の中の折り目：辺 a→b の f の所から、点 q へ（色は 3） */
  line?: { a: number; b: number; f: number; q: number };
};
/** V 形の頂点・C カメラから見た頂点・X 画面の点・Q 近さ（1 / カメラまでの長さ）・on 出す面 */
type Mesh = { f: Facet[]; nv: number; V: Float64Array; C: Float64Array; X: Float64Array; Q: Float64Array; on: Uint8Array };
type Def = { v: number[]; e: number[]; half?: number; wing?: number; line?: Facet["line"] };

const mkMesh = (list: Def[], nv: number): Mesh => {
  const edges = new Map<string, number[]>();
  const f: Facet[] = list.map((x, i) => {
    x.v.forEach((a, k) => {
      const b = x.v[(k + 1) % x.v.length];
      const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
      const l = edges.get(key);
      if (l) l.push(i);
      else edges.set(key, [i]);
    });
    return { v: x.v, e: x.e, half: x.half ?? 0, adj: [], wing: x.wing ?? -1, line: x.line };
  });
  f.forEach((x, i) => {
    x.adj = x.v.map((a, k) => {
      const b = x.v[(k + 1) % x.v.length];
      const l = edges.get(`${Math.min(a, b)}-${Math.max(a, b)}`) ?? [];
      return l.find((j) => j !== i) ?? -1;
    });
  });
  return { f, nv, V: new Float64Array(nv * 3), C: new Float64Array(nv * 3), X: new Float64Array(nv * 2), Q: new Float64Array(nv), on: new Uint8Array(f.length).fill(1) };
};

const mul3 = (A: readonly number[], B: readonly number[]) => {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]);
  return o;
};
const rotZ = (a: number) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const rotY = (a: number) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const rotX = (a: number) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];

/** 時刻ごとの値（あいだは、なめらかに） */
const key = (t: number, ks: readonly (readonly [number, number])[]) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t <= ks[i][0]) return lerp(ks[i - 1][1], ks[i][1], easeInOut(span(t, ks[i - 1][0], ks[i][0])));
  return ks[ks.length - 1][1];
};

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// 折っている紙（基本形まで）の頂点：0 まん中、1〜4 角、5〜8 辺のまん中、9〜12 花びら折りの点、13・14 折り目の中点
const [O, C1, C2, C3, C4, M12, M23, M34, M41, K12, K23, K34, K41, P2, P4] = Array.from({ length: 15 }, (_, i) => i);

type Rows = readonly string[];
/* しろのドット絵（secret-jump.tsx・kazaguruma.ts・secret-story-data.ts と同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BLINK = ["....kwwwwkkwkkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
/** ばんざい（にこにこの目・上げた手） */
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
/** 0・1 立つ（しっぽ 2 つ）・2 まばたき・3・4 歩く・5・6 ばんざい（足をひらく）・7・8 すわって、ばんざい（鶴の背中） */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_A, ...BLINK, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  [...HEAD, ...YAY_A, ...LEGS_A],
  [...HEAD, ...YAY_B, ...LEGS_A],
  [...HEAD, ...YAY_A],
  [...HEAD, ...YAY_B],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

/** 飛びちる小さな羽根（t0 に (x, y) から） */
type Plume = { t0: number; x: number; y: number; vx: number; vy: number; s: number; rot: number; sp: number; sw: number; c: number; life: number };

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const sd = Math.abs(Math.round(env.seed));
  const R = rng((env.seed + 37) * 7127 + 211);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const mir = sd % 2 === 0; // 左右を入れかえる（鶴の向き・飛んでいく向きが逆になる）

  // ── 1. 大きさと場所 ──
  const U1 = mini ? Math.min(W * 0.46, H * 0.43) : Math.min(W * 0.47, H * 0.3); // 正方形の、まん中から角まで（折りはじめ）
  const CX = W / 2;
  const CY = mini ? H * 0.5 : H * 0.44;
  const U0 = (Math.max(W / 2, CY, H - CY) * 1.04) / SQ; // はじめ（正方形が画面をおおう）
  const cellPx = Math.max(1, Math.round(U1 * (mini ? 0.0205 : 0.0162) * dpr)); // しろの 1 マスの、画面の点の数
  const CELL = cellPx / dpr;
  const YG = Math.min(H - (mini ? 4 : 10) - CELL * 2, CY + U1 * 1.5); // しろが立つ所（足もと）
  const XS = CX + (mini ? U1 * 1.2 : Math.min(W / 2 - CELL * 12, U1 * 0.98));

  // ── 2. 色と光 ──
  const PAPER = hexRgb(env.paper).map((v) => v * 255);
  const BACK = PAPER.map((v, i) => v + ([143, 135, 116][i] - v) * 0.045); // 紙の裏（少しだけ暗い）
  const DYE = dyes.map((c) => hexRgb(c).map((v) => Math.round(v * 255)));
  const ln = Math.hypot(0.42, 0.62, 0.66);
  const LX = ((mir ? 1 : -1) * 0.42) / ln;
  const LY = 0.62 / ln;
  const LZ = 0.66 / ln;
  const SHD = [84, 88, 124];
  const rgb = (c: readonly number[], f: number) => {
    const m = f < 1 ? Math.min(0.4, (1 - f) * 0.27) : Math.min(0.55, (f - 1) * 0.9);
    const r = f < 1 ? SHD : [255, 255, 255];
    return `rgb(${Math.round(c[0] + (r[0] - c[0]) * m)},${Math.round(c[1] + (r[1] - c[1]) * m)},${Math.round(c[2] + (r[2] - c[2]) * m)})`;
  };

  // ── 3. 面の形（折る紙）──
  const A = mkMesh(
    [
      { v: [O, K12, P2], e: [2, 4, 0], half: -1 },
      { v: [O, P2, K23], e: [0, 4, 2], half: 1 },
      { v: [P2, K12, C2], e: [4, 4, 0], half: -1 },
      { v: [P2, C2, K23], e: [0, 4, 4], half: 1 },
      { v: [K12, M12, C2], e: [2, -1, 4], half: -1 },
      { v: [K23, C2, M23], e: [4, -1, 2], half: 1 },
      { v: [O, P4, K41], e: [0, 4, 3], half: -1 },
      { v: [O, K34, P4], e: [3, 4, 0], half: 1 },
      { v: [P4, C4, K41], e: [0, 4, 4], half: -1 },
      { v: [P4, K34, C4], e: [4, 4, 0], half: 1 },
      { v: [K41, C4, M41], e: [4, -1, 3], half: -1 },
      { v: [K34, M34, C4], e: [3, -1, 4], half: 1 },
      { v: [O, C1, K12], e: [1, 4, 2], half: -1 },
      { v: [K12, C1, M12], e: [4, -1, 2], half: -1 },
      { v: [O, K41, C1], e: [3, 4, 1], half: -1 },
      { v: [K41, M41, C1], e: [3, -1, 4], half: -1 },
      { v: [O, K23, C3], e: [2, 4, 1], half: 1 },
      { v: [K23, M23, C3], e: [2, -1, 4], half: 1 },
      { v: [O, C3, K34], e: [1, 4, 3], half: 1 },
      { v: [K34, C3, M34], e: [4, -1, 3], half: 1 },
    ],
    15,
  );
  const put = (m: Mesh, i: number, p: readonly number[]) => {
    m.V[3 * i] = p[0];
    m.V[3 * i + 1] = p[1];
    m.V[3 * i + 2] = p[2];
  };
  /** 2 つの角 a・b のあいだの、辺のまん中（紙の長さを変えずに、n の向きへ折れる） */
  const mid = (a: V3, b: V3, n: V3): V3 => {
    const u = norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
    const cosG = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const del = Math.max(0, 90 - Math.acos(Math.max(-1, Math.min(1, cosG))) / DEG);
    const d2 = del * smooth((del - 2.5) / 20);
    const ce = Math.min(1, SQ / Math.cos(((90 - d2) / 2) * DEG));
    const se = Math.sqrt(Math.max(0, 1 - ce * ce));
    return [SQ * (ce * u[0] + se * n[0]), SQ * (ce * u[1] + se * n[1]), SQ * (ce * u[2] + se * n[2])];
  };
  const EPS_END = 85 * DEG;
  const poseBase = (t: number) => {
    const a1 = (178 * easeInOut(span(t, F1[0], F1[1])) + 2 * span(t, F2[0], F2[0] + 160)) * DEG;
    const a2 = 176.5 * easeInOut(span(t, F2[0], F2[1])) * DEG;
    const c1: V3 = [0, -1, 0];
    const c3: V3 = [0, Math.cos(a1), Math.sin(a1)];
    // 手前のふくろ：左から手前へ立てて、下へつぶす
    const az = lerp(a2, 90 * DEG, easeInOut(span(t, S1[0], S1[0] + (S1[1] - S1[0]) * 0.56)));
    const e2 = EPS_END * easeInOut(span(t, S1[0] + (S1[1] - S1[0]) * 0.3, S1[1]));
    const c2: V3 = [Math.cos(az) * Math.cos(e2), -Math.sin(e2), Math.sin(az) * Math.cos(e2)];
    const az4 = lerp(180, 270, easeInOut(span(t, S2[0], S2[0] + (S2[1] - S2[0]) * 0.56))) * DEG;
    const e4 = EPS_END * easeInOut(span(t, S2[0] + (S2[1] - S2[0]) * 0.3, S2[1]));
    const c4: V3 = [Math.cos(az4) * Math.cos(e4), -Math.sin(e4), Math.sin(az4) * Math.cos(e4)];
    const m12 = mid(c1, c2, norm(cross(c2, c1)));
    const m23 = mid(c2, c3, norm(cross(c3, c2)));
    const m34 = mid(c3, c4, norm(cross(c4, c3)));
    const m41 = mid(c4, c1, norm(cross(c1, c4)));
    put(A, O, [0, 0, 0]);
    put(A, C1, c1);
    put(A, C2, c2);
    put(A, C3, c3);
    put(A, C4, c4);
    put(A, M12, m12);
    put(A, M23, m23);
    put(A, M34, m34);
    put(A, M41, m41);
    const r = HK * 2;
    put(A, K12, m12.map((v) => v * r));
    put(A, K23, m23.map((v) => v * r));
    put(A, K34, m34.map((v) => v * r));
    put(A, K41, m41.map((v) => v * r));
    put(A, P2, c2.map((v) => v * HK));
    put(A, P4, c4.map((v) => v * HK));
  };
  const get = (m: Mesh, i: number): V3 => [m.V[3 * i], m.V[3 * i + 1], m.V[3 * i + 2]];
  /** 花びら折り：折り目（ka→kb）を軸に、角 c を持ち上げる。横の角 ma・mb が、まん中へよる */
  const petal = (c: number, ka: number, kb: number, ma: number, mb: number, p: number, q: number, sg: number) => {
    const P = get(A, p);
    const Ka = get(A, ka);
    const Kb = get(A, kb);
    const ax = norm([Ka[0] - Kb[0], Ka[1] - Kb[1], Ka[2] - Kb[2]]);
    const base = get(A, C1);
    let d: V3 = [base[0] - P[0], base[1] - P[1], base[2] - P[2]];
    const dp = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
    d = norm([d[0] - ax[0] * dp, d[1] - ax[1] * dp, d[2] - ax[2] * dp]);
    let f = cross(ax, d);
    if (f[2] * sg < 0) f = [-f[0], -f[1], -f[2]];
    const c0 = get(A, c);
    const w0 = Math.atan2((c0[0] - P[0]) * f[0] + (c0[1] - P[1]) * f[1] + (c0[2] - P[2]) * f[2], (c0[0] - P[0]) * d[0] + (c0[1] - P[1]) * d[1] + (c0[2] - P[2]) * d[2]);
    const w = lerp(w0, 176 * DEG, q);
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    put(A, c, [P[0] + SQ * (cw * d[0] + sw * f[0]), P[1] + SQ * (cw * d[1] + sw * f[1]), P[2] + SQ * (cw * d[2] + sw * f[2])]);
    const ch = Math.cos(w / 2);
    const sh = Math.sin(w / 2);
    const r = (Math.SQRT2 * ch) / (1 + 5.828427 * ch * ch);
    const x = 2.414214 * r * ch;
    for (const [m, s] of [
      [ma, 1],
      [mb, -1],
    ] as const) put(A, m, [P[0] + s * x * ax[0] + r * (ch * d[0] + sh * f[0]), P[1] + s * x * ax[1] + r * (ch * d[1] + sh * f[1]), P[2] + s * x * ax[2] + r * (ch * d[2] + sh * f[2])]);
  };
  const poseA = (t: number) => {
    poseBase(Math.min(t, PT[0]));
    if (t > PT[0]) {
      const q = easeInOut(span(t, PT[0], PT[1]));
      petal(C2, K12, K23, M12, M23, P2, q, 1);
      petal(C4, K41, K34, M41, M34, P4, q, -1);
    }
  };

  // ── 4. 面の形（できあがる鶴）──
  // 鶴の基本形（ひし形）から先：細く折る → しっぽ・首 → 頭 → 羽をひらく。手前とおくは、同じ形
  const TN = 0.225; // 細く折る線の、まん中の線からの角度（tan）
  const YE = (HK * HK * 2 - TN) / (TN + Math.SQRT2 - 1); // 細く折る線が、羽のふちに当たる所
  const YH = -0.2; // 羽の付け根
  const TIPY = Math.SQRT2 - 1; // 羽の先
  const wAt = (y: number) => (y < YE ? TN * (y + 1) : (Math.SQRT2 - 1) * (TIPY - y));
  const YS = [YH, YE, 0.08, 0.2, 0.31];
  const HWS = YS.map(wAt);
  const NS = YS.length;
  const A_T = 40 * DEG; // しっぽの向き（右の水平から）
  const A_N = 56 * DEG; // 首の向き（左の水平から）
  const foot = (a: number) => {
    const b = (Math.PI / 2 - a) / 2;
    const s = (TN * SQ) / (Math.cos(b) + TN * Math.sin(b));
    return [s * Math.cos(b), -HK - s * Math.sin(b)] as const;
  };
  const RT = foot(A_T);
  const RN = foot(A_N);
  // 1 つの側の頂点：0..4 羽の左のふち、5..9 まん中、10..14 右のふち、15 先、16 おなか、17・18 おなかの左右の角、19 首の折り目、
  // 20・21 細く折る角、22 首・しっぽのもと、23・24 細く折る線の中ほど、25..27 背中のふち
  const SV = 28;
  const SHARED = SV * 2;
  // 背中、しっぽの先、くちばし、首の折り目（下）、首・しっぽの下のもと、足の先、しろ（4 つの角）
  const [BO, BTT, BTH, BJ2, BRL, BRR, BC, BS0] = Array.from({ length: 8 }, (_, i) => SHARED + i);
  const BL: Def[] = [];
  const FLAP_LO: number[] = [];
  const FLAP_UP: number[] = [];
  for (let s = 0; s < 2; s++) {
    const b = s * SV;
    for (let k = 0; k < NS; k++) {
      const eg = k ? 4 : 5;
      if (k < NS - 1) {
        BL.push({ v: [b + k, b + 5 + k, b + 6 + k, b + k + 1], e: [-2, 8, -2, eg], wing: s });
        BL.push({ v: [b + 5 + k, b + 10 + k, b + 11 + k, b + 6 + k], e: [-2, eg, -2, 8], wing: s });
      } else {
        BL.push({ v: [b + k, b + 5 + k, b + 15], e: [-2, 8, eg], wing: s });
        BL.push({ v: [b + 5 + k, b + 10 + k, b + 15], e: [-2, eg, 8], wing: s });
      }
    }
    BL.push({ v: [b, b + 17, b + 16, b + 5], e: [5, 6, 8, -2], line: { a: b, b: b + 17, f: (YH + HK) / (YH - RN[1]), q: b + 16 } });
    BL.push({ v: [b + 5, b + 16, b + 18, b + 10], e: [8, 6, 5, -2], line: { a: b + 10, b: b + 18, f: (YH + HK) / (YH - RT[1]), q: b + 16 } });
    BL.push({ v: [BO, b + 25, b + 26], e: [9, -2, -2] });
    BL.push({ v: [BO, b + 26, b + 27], e: [-2, -2, 9] });
    // 首・頭・しっぽ
    BL.push({ v: [b + 22, BRL, BJ2, b + 19], e: [-2, 5, 7, -1] });
    BL.push({ v: [b + 19, BJ2, BTH], e: [7, 5, -1] });
    BL.push({ v: [b + 22, BRR, BTT], e: [-2, 5, -1] });
    // 細く折る所（下・上）
    FLAP_LO.push(BL.length, BL.length + 1);
    BL.push({ v: [BC, b + 20, b + 23], e: [4, 3, 5] });
    BL.push({ v: [BC, b + 24, b + 21], e: [5, 3, 4] });
    FLAP_UP.push(BL.length, BL.length + 1);
    BL.push({ v: [b + 23, b + 20, b + 1], e: [3, 4, 5] });
    BL.push({ v: [b + 24, b + 11, b + 21], e: [5, 4, 3] });
  }
  const SPRF = BL.length;
  BL.push({ v: [BS0, BS0 + 1, BS0 + 2, BS0 + 3], e: [-2, -2, -2, -2] });
  const B = mkMesh(BL, BS0 + 4);

  /** はばたきの位相（上がりきり＝90 度、下がりきり＝270 度） */
  const phase = (t: number) => (Math.max(0, t - FLAP0) / FLAPT) * TAU;
  const flapA = (t: number) => smooth(span(t, FLAP0, FLAP0 + 220));
  const wingAng = (t: number) => (lerp(5, 62, easeInOut(span(t, WG[0], WG[1]))) - 33 * flapA(t) * Math.sin(phase(t))) * DEG;
  const wingCurl = (t: number) => (12 * easeInOut(span(t, WG[0], WG[1])) + 30 * flapA(t) * Math.cos(phase(t) + 0.35)) * DEG;
  const poseB = (t: number) => {
    const open = easeInOut(span(t, WG[0] + 40, WG[1]));
    const d = lerp(0.024, 0.115, open); // 付け根の、まん中からのはなれ（体がふくらむ）
    const om0 = wingAng(t);
    const curl = wingCurl(t);
    const nar = easeInOut(span(t, NR[0], NR[1]));
    const swT = easeInOut(span(t, LGT[0], LGT[1]));
    const swN = easeInOut(span(t, LGN[0], LGN[1]));
    const hb = easeInOut(span(t, HD[0], HD[1]));
    const QY = -HK;
    const aT = lerp(-Math.PI / 2, A_T, swT);
    const aN = lerp(-Math.PI / 2, -Math.PI - A_N, swN);
    put(B, BRL, [-RN[0], RN[1], 0]);
    put(B, BRR, [RT[0], RT[1], 0]);
    put(B, BC, [0, -1, 0]);
    put(B, BTT, [SQ * Math.cos(aT), QY + SQ * Math.sin(aT), 0]);
    // 頭：首の先を、ななめの折り目で折りかえす（折り目の線で、鏡にうつした形）
    const tx = SQ * Math.cos(aN);
    const ty = QY + SQ * Math.sin(aN);
    const j1x = tx * 0.63;
    const j1y = lerp(QY, ty, 0.63);
    const j2x = lerp(-RN[0], tx, 0.715);
    const j2y = lerp(RN[1], ty, 0.715);
    put(B, BJ2, [j2x, j2y, 0]);
    const jx = (j1x + j2x) / 2;
    const jy = (j1y + j2y) / 2;
    const a0 = Math.atan2(ty - jy, tx - jx);
    const cd = Math.atan2(j2y - j1y, j2x - j1x);
    const ha = a0 + 2 * Math.atan2(Math.sin(cd - a0), Math.cos(cd - a0)) * hb;
    const hl = Math.hypot(tx - jx, ty - jy);
    put(B, BTH, [jx + hl * Math.cos(ha), jy + hl * Math.sin(ha), 0]);
    put(B, BO, [0, lerp(-0.002, -0.085, open), 0]);
    const zq = 0.01 + 0.02 * open;
    for (let s = 0; s < 2; s++) {
      const sg = s ? -1 : 1;
      const b = s * SV;
      let y = YH;
      let z = d;
      for (let k = 0; k <= NS; k++) {
        const om = om0 + (curl * k) / NS;
        const om1 = k ? om0 + (curl * (k - 0.5)) / NS : om;
        if (k < NS) {
          // まん中の折り目が、少し高い
          const cb = 0.09 * HWS[k] * (0.2 + 0.8 * open);
          const ny = -cb * Math.sin(om1);
          const nz = cb * Math.cos(om1);
          put(B, b + k, [-HWS[k], y + ny, sg * (z + nz)]);
          put(B, b + 5 + k, [0, y, sg * z]);
          put(B, b + 10 + k, [HWS[k], y + ny, sg * (z + nz)]);
          const len = (k < NS - 1 ? YS[k + 1] : TIPY) - YS[k];
          y += len * Math.cos(om);
          z += len * Math.sin(om);
        } else put(B, b + 15, [0, y, sg * z]);
      }
      put(B, b + 25, get(B, b));
      put(B, b + 26, get(B, b + 5));
      put(B, b + 27, get(B, b + 10));
      put(B, b + 16, [0, QY, sg * (0.016 + 0.5 * (d - 0.024))]);
      put(B, b + 17, [-RN[0], RN[1], sg * (0.014 + 0.35 * (d - 0.024))]);
      put(B, b + 18, [RT[0], RT[1], sg * (0.014 + 0.35 * (d - 0.024))]);
      put(B, b + 22, [0, QY, sg * zq * 0.6]);
      put(B, b + 19, [j1x, j1y, sg * zq * 0.5]);
      // 細く折る角：K を、足の先 C と、羽のふち E の線のまわりに回す
      for (const [i, e, n, sx] of [
        [b + 20, b + 1, b + 23, -1],
        [b + 21, b + 11, b + 24, 1],
      ] as const) {
        const E = get(B, e);
        const ax = norm([E[0], E[1] + 1, E[2]]);
        const f = SQ / (1 + YE);
        put(B, n, [E[0] * f, -1 + (E[1] + 1) * f, E[2] * f]);
        const v: V3 = [sx * HK, SQ, sg * 0.018];
        const dp = v[0] * ax[0] + v[1] * ax[1] + v[2] * ax[2];
        const per: V3 = [v[0] - dp * ax[0], v[1] - dp * ax[1], v[2] - dp * ax[2]];
        const c = cross(ax, per);
        const th = 176 * DEG * nar;
        const co = Math.cos(th);
        const si = Math.sin(th) * (c[2] * sg > 0 ? 1 : -1);
        put(B, i, [dp * ax[0] + co * per[0] + si * c[0], -1 + dp * ax[1] + co * per[1] + si * c[1], dp * ax[2] + co * per[2] + si * c[2]]);
      }
    }
    for (const i of FLAP_LO) B.on[i] = t < LGT[0] ? 1 : 0;
    for (const i of FLAP_UP) B.on[i] = t < lerp(WG[0], WG[1], 0.42) ? 1 : 0;
    B.on[SPRF] = t >= HOP[1] ? 1 : 0;
  };

  // ── 5. カメラと、画面へ写すこと ──
  let M: readonly number[] = rotZ(0);
  let U = U1;
  let AX = 0;
  let AY = 0;
  let PX = 0;
  let PY = 0;
  let PZ = 0;
  let BANK = 0;
  const YAW1 = 34; // 羽をひらいたときの、鶴の向き（度）
  const U_FLY = mini ? 2.05 : 1.6; // できあがった鶴の大きさ
  const RHX = Math.min(0.5, (W * 0.17) / (U1 * U_FLY)); // 飛ぶ輪の、横の半径
  const view = (t: number) => {
    const z = easeInOut(span(t, ZOOM[0], ZOOM[1]));
    U =
      t < ZOOM[1]
        ? U0 * (U1 / U0) ** z
        : U1 *
          key(t, [
            [F1[0], 1],
            [F1[1], 1.02],
            [F2[1], 1.3],
            [S1[1], 1.26],
            [S2[1], 1.4],
            [PT[1], 1.28],
            [NR[1], 1.34],
            [HD[1], 1.62],
            [WG[1], U_FLY],
          ]);
    AX = key(t, [
      [F1[1], 0],
      [F2[1], -0.43],
      [S1[1], -0.2],
      [TURN[1], 0],
    ]);
    AY = key(t, [
      [F1[0], 0],
      [F1[1], -0.46],
      [F2[1], -0.44],
      [S2[1], -0.5],
      [PT[1], -0.3],
      [NR[1], -0.3],
      [HD[1], -0.06],
      [WG[1], mini ? 0.02 : -0.1],
    ]);
    // 向き（うらがえすと -180 度。できあがりの鶴の面は、手前とおくが同じ形なので、180 度もどして使う）
    let yaw =
      key(t, [
        [F1[0], 0],
        [F2[1], -8],
        [S1[0] + 200, -24],
        [S1[1], -18],
        [TURN[1], -204],
        [PT[0] + 220, -206],
        [PT[1], -186],
        [NR[1], -180],
        [HD[1], -180],
        [WG[1], -180 + YAW1],
      ]) + (t >= PT[1] ? 180 : 0);
    let pitch = key(t, [
      [ZOOM[0], 0],
      [ZOOM[1], 4],
      [F1[1], 12],
      [S1[0] + 200, 24],
      [S2[1], 18],
      [PT[0] + 300, 26],
      [NR[0], 10],
      [HD[1], 6],
      [WG[1], 16],
    ]);
    const roll = t < ZOOM[1] ? (Math.PI / 4) * (1 - z) : 0;
    // うらがえすとき、角が画面の外へ出ないように、少しよける
    PX = -0.2 * Math.sin(Math.PI * span(t, S2[0], S2[0] + 420));
    PY = PZ = 0;
    BANK = 0;
    let nose = 0;
    if (t > WG[1] - 200) {
      const a = flapA(t);
      PY = -0.055 * a * Math.sin(phase(t) - 0.5) + 0.1 * easeInOut(span(t, FLAP0, FLY[0]));
      nose = -6 * easeInOut(span(t, FLAP0, FLAP0 + 400));
      // しろが乗ると、少ししずむ
      PY -= 0.07 * Math.sin(Math.PI * span(t, HOP[1] - 10, HOP[1] + 240));
    }
    if (t > FLY[0]) {
      const u = span(t, FLY[0], FLY[1]);
      const e = u ** 1.45;
      yaw = YAW1 - 258 * e;
      const y0 = YAW1 * DEG;
      const a = yaw * DEG;
      PX = RHX * (Math.sin(a) - Math.sin(y0));
      PZ = 1.35 * (Math.cos(a) - Math.cos(y0));
      PY += (CY / (0.7 * U) + 0.85) * u ** 2.7 - 0.06 * Math.sin(Math.PI * span(t, FLY[0] - 120, FLY[0] + 220));
      BANK = -20 * smooth(u / 0.25) * DEG;
      nose = lerp(-6, -16, smooth(u / 0.3));
      pitch = lerp(16, 10, smooth(u / 0.5));
    }
    M = mul3(rotZ(roll), mul3(rotX(pitch * DEG), mul3(rotY(yaw * DEG), mul3(rotZ(nose * DEG), rotX(BANK)))));
  };
  const project = (m: Mesh) => {
    for (let i = 0; i < m.nv; i++) {
      const x = m.V[3 * i] - AX;
      const y = m.V[3 * i + 1] - AY;
      const z = m.V[3 * i + 2];
      const cx = M[0] * x + M[1] * y + M[2] * z + PX;
      const cy = M[3] * x + M[4] * y + M[5] * z + PY;
      const cz = M[6] * x + M[7] * y + M[8] * z + PZ;
      const k = FOC / (FOC - cz);
      m.C[3 * i] = cx;
      m.C[3 * i + 1] = cy;
      m.C[3 * i + 2] = cz;
      m.X[2 * i] = CX + cx * k * U;
      m.X[2 * i + 1] = CY - cy * k * U;
      m.Q[i] = 1 / (FOC - cz);
    }
  };

  // ── 6. 重なりの順（奥から）──
  const NMAX = Math.max(A.f.length, B.f.length);
  const AR = new Float64Array(NMAX);
  const BB = new Float64Array(NMAX * 4);
  const QP = new Float64Array(NMAX * 3);
  const QM = new Float64Array(NMAX);
  const BEF = new Uint8Array(NMAX * NMAX);
  const IND = new Int16Array(NMAX);
  const ORD = new Int16Array(NMAX);
  const CA = new Float64Array(48);
  const CB = new Float64Array(48);
  let HX = 0;
  let HY = 0;
  /** 面 i と面 j の、画面での重なりの面積（まん中は HX, HY） */
  const overlap = (m: Mesh, i: number, j: number) => {
    let src = CA;
    let dst = CB;
    let n = 0;
    for (const v of m.f[i].v) {
      src[2 * n] = m.X[2 * v];
      src[2 * n + 1] = m.X[2 * v + 1];
      n++;
    }
    const vj = m.f[j].v;
    const sg = AR[j] > 0 ? 1 : -1;
    for (let k = 0; k < vj.length && n > 2; k++) {
      const a = vj[k];
      const b = vj[(k + 1) % vj.length];
      const ax = m.X[2 * a];
      const ay = m.X[2 * a + 1];
      const ex = m.X[2 * b] - ax;
      const ey = m.X[2 * b + 1] - ay;
      let o = 0;
      let px = src[2 * n - 2];
      let py = src[2 * n - 1];
      let pd = sg * (ex * (py - ay) - ey * (px - ax));
      for (let q = 0; q < n; q++) {
        const x = src[2 * q];
        const y = src[2 * q + 1];
        const dd = sg * (ex * (y - ay) - ey * (x - ax));
        if (dd >= 0 !== pd >= 0) {
          const u = pd / (pd - dd);
          dst[2 * o] = px + (x - px) * u;
          dst[2 * o + 1] = py + (y - py) * u;
          o++;
        }
        if (dd >= 0) {
          dst[2 * o] = x;
          dst[2 * o + 1] = y;
          o++;
        }
        px = x;
        py = y;
        pd = dd;
      }
      const sw = src;
      src = dst;
      dst = sw;
      n = o;
    }
    if (n < 3) return 0;
    let ar = 0;
    let sx = 0;
    let sy = 0;
    for (let q = 0; q < n; q++) {
      const r = (q + 1) % n;
      ar += src[2 * q] * src[2 * r + 1] - src[2 * r] * src[2 * q + 1];
      sx += src[2 * q];
      sy += src[2 * q + 1];
    }
    HX = sx / n;
    HY = sy / n;
    return Math.abs(ar) / 2;
  };
  const sortFacets = (m: Mesh) => {
    const N = m.f.length;
    const { X, Q } = m;
    for (let i = 0; i < N; i++) {
      const v = m.f[i].v;
      let ar = 0;
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      let qs = 0;
      for (let k = 0; k < v.length; k++) {
        const a = v[k];
        const b = v[(k + 1) % v.length];
        ar += X[2 * a] * X[2 * b + 1] - X[2 * b] * X[2 * a + 1];
        x0 = Math.min(x0, X[2 * a]);
        x1 = Math.max(x1, X[2 * a]);
        y0 = Math.min(y0, X[2 * a + 1]);
        y1 = Math.max(y1, X[2 * a + 1]);
        qs += Q[a];
      }
      AR[i] = m.on[i] ? ar / 2 : 0;
      BB[4 * i] = x0;
      BB[4 * i + 1] = y0;
      BB[4 * i + 2] = x1;
      BB[4 * i + 3] = y1;
      QM[i] = qs / v.length;
      // q（近さ）の面の式：いちばん大きい三角形で
      let best = 0;
      let bi = 1;
      for (let k = 1; k < v.length - 1; k++) {
        const s = Math.abs((X[2 * v[k]] - X[2 * v[0]]) * (X[2 * v[k + 1] + 1] - X[2 * v[0] + 1]) - (X[2 * v[k + 1]] - X[2 * v[0]]) * (X[2 * v[k] + 1] - X[2 * v[0] + 1]));
        if (s > best) {
          best = s;
          bi = k;
        }
      }
      const p = v[0];
      const q = v[bi];
      const r = v[bi + 1];
      const ux = X[2 * q] - X[2 * p];
      const uy = X[2 * q + 1] - X[2 * p + 1];
      const wx = X[2 * r] - X[2 * p];
      const wy = X[2 * r + 1] - X[2 * p + 1];
      const det = ux * wy - wx * uy;
      const du = Q[q] - Q[p];
      const dw = Q[r] - Q[p];
      const ga = Math.abs(det) < 1e-6 ? 0 : (du * wy - dw * uy) / det;
      const gb = Math.abs(det) < 1e-6 ? 0 : (dw * ux - du * wx) / det;
      QP[3 * i] = ga;
      QP[3 * i + 1] = gb;
      QP[3 * i + 2] = Q[p] - ga * X[2 * p] - gb * X[2 * p + 1];
    }
    BEF.fill(0);
    IND.fill(0);
    const minA = Math.max(0.6, 3e-5 * U * U);
    const tol = 5e-5;
    for (let i = 0; i < N; i++) {
      if (Math.abs(AR[i]) < 0.4) continue;
      for (let j = i + 1; j < N; j++) {
        if (Math.abs(AR[j]) < 0.4) continue;
        if (BB[4 * i] >= BB[4 * j + 2] || BB[4 * j] >= BB[4 * i + 2] || BB[4 * i + 1] >= BB[4 * j + 3] || BB[4 * j + 1] >= BB[4 * i + 3]) continue;
        if (overlap(m, i, j) < minA) continue;
        const dq = QP[3 * i] * HX + QP[3 * i + 1] * HY + QP[3 * i + 2] - (QP[3 * j] * HX + QP[3 * j + 1] * HY + QP[3 * j + 2]);
        let iBack: boolean;
        if (Math.abs(dq) < tol) {
          // ぴったり重なった紙：はじめの折りで、表と表が合わさった組（上半分と下半分）。こちらに表を向けている方が、奥
          if (m.f[i].half === m.f[j].half) continue;
          iBack = AR[i] < 0;
        } else iBack = dq < 0;
        const a = iBack ? i : j;
        const b = iBack ? j : i;
        BEF[a * NMAX + b] = 1;
        IND[b]++;
      }
    }
    // 奥のものから（合わないときは、遠い順）
    let n = 0;
    for (let c = 0; c < N; c++) {
      let pick = -1;
      let any = -1;
      for (let i = 0; i < N; i++) {
        if (IND[i] < 0) continue;
        if (any < 0 || QM[i] < QM[any]) any = i;
        if (IND[i] === 0 && (pick < 0 || QM[i] < QM[pick])) pick = i;
      }
      if (pick < 0) pick = any;
      if (pick < 0) break;
      IND[pick] = -1;
      if (Math.abs(AR[pick]) >= 0.4) ORD[n++] = pick;
      for (let j = 0; j < N; j++) if (BEF[pick * NMAX + j] && IND[j] > 0) IND[j]--;
    }
    return n;
  };

  // ── 7. 面を描く ──
  const FOLD_T: readonly number[] = [F1[1], F2[1], S1[1], S2[1], PT[1], NR[1], LGN[1], HD[1]]; // 折りおわる時刻（ドレミファソラシド）
  const creaseA = (k: number, t: number) => {
    if (k === 9) return 0;
    const c = FOLD_T[k];
    return 0.8 * smooth(span(t, c - 220, c + 40)) * (1 - 0.6 * smooth(span(t, WG[0], WG[1])));
  };
  /** 辺の印ごとの、見えはじめる時刻（細く折る線・おなかの下・頭） */
  const since = (tag: number) => (tag === 5 ? NR[0] + 30 : tag === 6 ? LGT[0] : tag === 7 ? HD[0] : tag === 9 ? WG[0] : -1);
  const inkOf = (tag: number, t: number) => {
    if (tag === 8) return lerp(0.36, 0.17, smooth(span(t, NR[0], NR[1])));
    const s = since(tag);
    return s < 0 ? 0.36 : 0.36 * smooth(span(t, s, s + 140));
  };
  let GLOW = 0; // 羽のふちの 8 色のこさ
  let SHIM = 0; // 羽の面の 8 色のこさ
  const WG0: (CanvasGradient | null)[] = [null, null];
  /** 羽の、付け根から先への 8 色 */
  const wingGrad = (ctx: CanvasRenderingContext2D, s: number) => {
    const g = WG0[s];
    if (g) return g;
    const b = s * SV;
    const n = ctx.createLinearGradient(B.X[2 * (b + 5)], B.X[2 * (b + 5) + 1], B.X[2 * (b + 15)], B.X[2 * (b + 15) + 1]);
    dyes.forEach((c, i) => n.addColorStop(0.06 + (0.9 * i) / 7, c));
    WG0[s] = n;
    return n;
  };
  let GLINT = -1; // 羽のふちを、付け根から先へ走る白いきらめき（0〜1。マイナスなら、なし）
  const WG1: (CanvasGradient | null)[] = [null, null];
  const glintGrad = (ctx: CanvasRenderingContext2D, s: number) => {
    const g = WG1[s];
    if (g) return g;
    const b = s * SV;
    const n = ctx.createLinearGradient(B.X[2 * (b + 5)], B.X[2 * (b + 5) + 1], B.X[2 * (b + 15)], B.X[2 * (b + 15) + 1]);
    n.addColorStop(clamp01(GLINT - 0.2), "rgba(255,255,255,0)");
    n.addColorStop(clamp01(GLINT), "rgba(255,255,255,0.95)");
    n.addColorStop(clamp01(GLINT + 0.12), "rgba(255,255,255,0)");
    WG1[s] = n;
    return n;
  };
  const SIL: number[] = [];
  const drawFacet = (ctx: CanvasRenderingContext2D, m: Mesh, i: number, t: number, g: number) => {
    const f = m.f[i];
    const { X, C } = m;
    const n = f.v.length;
    const front = AR[i] < 0;
    // 面の向きと、光
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let k = 0; k < n; k++) {
      const a = 3 * f.v[k];
      const b = 3 * f.v[(k + 1) % n];
      nx += (C[a + 1] - C[b + 1]) * (C[a + 2] + C[b + 2]);
      ny += (C[a + 2] - C[b + 2]) * (C[a] + C[b]);
      nz += (C[a] - C[b]) * (C[a + 1] + C[b + 1]);
    }
    const nl = (Math.hypot(nx, ny, nz) || 1) * (front ? 1 : -1);
    const fl = ((nx * LX + ny * LY + nz * LZ) / nl / LZ) * 0.92 + 0.08;
    const base = m === A && front ? PAPER : BACK;
    let fill: string | CanvasGradient = rgb(base, fl);
    if (!mini && g > 0) {
      const lg = ctx.createLinearGradient(CX + (mir ? 0.8 : -0.8) * U, CY - 0.9 * U, CX + (mir ? -0.6 : 0.6) * U, CY + 0.9 * U);
      lg.addColorStop(0, rgb(base, fl + 0.05 * g));
      lg.addColorStop(1, rgb(base, fl - 0.16 * g));
      fill = lg;
    }
    // 上に重なっている所のふち（となりの面が、同じ側にあるか、紙のはし）
    SIL.length = 0;
    for (let k = 0; k < n; k++) {
      const tag = f.e[k];
      if (tag === -2 || t < since(tag)) continue;
      const a = f.v[k];
      const b = f.v[(k + 1) % n];
      const j = f.adj[k];
      let is = true;
      if (j >= 0 && m.on[j]) {
        const w = m.f[j].v;
        let o = a;
        for (const x of w) if (x !== a && x !== b) o = x;
        let p = a;
        for (const x of f.v) if (x !== a && x !== b) p = x;
        const ex = X[2 * b] - X[2 * a];
        const ey = X[2 * b + 1] - X[2 * a + 1];
        is = (ex * (X[2 * o + 1] - X[2 * a + 1]) - ey * (X[2 * o] - X[2 * a])) * (ex * (X[2 * p + 1] - X[2 * a + 1]) - ey * (X[2 * p] - X[2 * a])) > 0;
      }
      if (is) SIL.push(k);
    }
    if (!mini && SIL.length && f.wing < 0) {
      // 下の紙に落ちるかげ（もう描いた紙の上だけに）
      const ox = (mir ? -1 : 1) * U * 0.007;
      const oy = U * 0.011;
      ctx.globalCompositeOperation = "source-atop";
      ctx.lineCap = "butt";
      ctx.beginPath();
      for (const k of SIL) {
        if (t < since(f.e[k]) + 90) continue;
        const a = f.v[k];
        const b = f.v[(k + 1) % n];
        ctx.moveTo(X[2 * a] + ox, X[2 * a + 1] + oy);
        ctx.lineTo(X[2 * b] + ox, X[2 * b + 1] + oy);
      }
      ctx.strokeStyle = inkA(0.05);
      ctx.lineWidth = U * 0.06;
      ctx.stroke();
      ctx.strokeStyle = inkA(0.085);
      ctx.lineWidth = U * 0.025;
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      ctx.lineCap = "round";
    }
    ctx.beginPath();
    ctx.moveTo(X[2 * f.v[0]], X[2 * f.v[0] + 1]);
    for (let k = 1; k < n; k++) ctx.lineTo(X[2 * f.v[k]], X[2 * f.v[k] + 1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = fill;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    const ga = ctx.globalAlpha;
    if (f.wing >= 0 && SHIM > 0.01) {
      // 羽の面に、8 色がほんのりうつる
      ctx.globalAlpha = ga * SHIM * (front !== (f.wing === 1) ? 0.7 : 1);
      ctx.fillStyle = wingGrad(ctx, f.wing);
      ctx.fill();
      ctx.globalAlpha = ga;
    }
    if (f.line) {
      const la = creaseA(3, t) * (1 - smooth(span(t, LGT[0], LGT[0] + 200)));
      if (la > 0.02) {
        const { a, b, f: u, q } = f.line;
        ctx.beginPath();
        ctx.moveTo(lerp(X[2 * a], X[2 * b], u), lerp(X[2 * a + 1], X[2 * b + 1], u));
        ctx.lineTo(X[2 * q], X[2 * q + 1]);
        ctx.strokeStyle = `rgba(${DYE[3][0]},${DYE[3][1]},${DYE[3][2]},${la.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, U * 0.0072);
        ctx.stroke();
      }
    }
    // 線：紙のはし・重なったふち・折り目（折った順の 8 色）
    for (let k = 0; k < n; k++) {
      const tag = f.e[k];
      if (tag === -2 || t < since(tag)) continue;
      const a = f.v[k];
      const b = f.v[(k + 1) % n];
      ctx.beginPath();
      ctx.moveTo(X[2 * a], X[2 * a + 1]);
      ctx.lineTo(X[2 * b], X[2 * b + 1]);
      if (tag === -1 || tag === 8 || SIL.includes(k)) {
        ctx.strokeStyle = inkA(inkOf(tag, t));
        ctx.lineWidth = Math.max(0.7, U * 0.0042);
        ctx.stroke();
      }
      if (tag >= 0 && tag < 8) {
        const ca = creaseA(tag, t) * (f.wing >= 0 ? 1 - GLOW : 1);
        if (ca > 0.02) {
          const c = DYE[tag];
          ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${ca.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.9, U * 0.0072);
          ctx.stroke();
        }
        if (f.wing >= 0 && GLOW > 0.02) {
          // 羽のふちの 8 色
          ctx.globalAlpha = ga * GLOW;
          ctx.strokeStyle = wingGrad(ctx, f.wing);
          ctx.lineWidth = Math.max(1.6, U * 0.021);
          ctx.stroke();
          if (GLINT > 0.02 && GLINT < 0.98) {
            ctx.strokeStyle = glintGrad(ctx, f.wing);
            ctx.lineWidth = Math.max(1, U * 0.013);
            ctx.stroke();
          }
          ctx.globalAlpha = ga;
        }
      }
    }
  };
  /** 面ぜんぶの形 */
  const silhouette = (ctx: CanvasRenderingContext2D, m: Mesh) => {
    ctx.beginPath();
    for (let i = 0; i < m.f.length; i++) {
      if (!m.on[i] || (m === B && i === SPRF)) continue;
      const v = m.f[i].v;
      const n = v.length;
      let ar = 0;
      for (let k = 0; k < n; k++) ar += m.X[2 * v[k]] * m.X[2 * v[(k + 1) % n] + 1] - m.X[2 * v[(k + 1) % n]] * m.X[2 * v[k] + 1];
      for (let k = 0; k < n; k++) {
        const a = v[ar >= 0 ? k : n - 1 - k];
        if (k === 0) ctx.moveTo(m.X[2 * a], m.X[2 * a + 1]);
        else ctx.lineTo(m.X[2 * a], m.X[2 * a + 1]);
      }
      ctx.closePath();
    }
  };
  // 下のページに落ちる、やわらかいかげ：小さな裏のキャンバスに形をぬって、ひろげて置く
  const SHN = 56;
  const SHC = canvas(SHN, SHN);
  const SHX = SHC.getContext("2d");
  const pageShadow = (ctx: CanvasRenderingContext2D, m: Mesh, al: number, lift: number) => {
    if (!SHX) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const f of m.f)
      for (const v of f.v) {
        x0 = Math.min(x0, m.X[2 * v]);
        x1 = Math.max(x1, m.X[2 * v]);
        y0 = Math.min(y0, m.X[2 * v + 1]);
        y1 = Math.max(y1, m.X[2 * v + 1]);
      }
    const pad = U * 0.16;
    x0 = Math.max(x0, -U) - pad;
    y0 = Math.max(y0, -U) - pad;
    x1 = Math.min(x1, W + U) + pad;
    y1 = Math.min(y1, H + U) + pad;
    const w = x1 - x0;
    const h = y1 - y0;
    SHX.setTransform(1, 0, 0, 1, 0, 0);
    SHX.clearRect(0, 0, SHN, SHN);
    SHX.setTransform(SHN / w, 0, 0, SHN / h, (-x0 * SHN) / w, (-y0 * SHN) / h);
    silhouette(SHX, m);
    SHX.fillStyle = INK;
    SHX.fill();
    ctx.imageSmoothingEnabled = true;
    const dx = (mir ? -1 : 1) * U * 0.03 * lift;
    const dy = U * 0.05 * lift;
    ctx.globalAlpha = al;
    ctx.drawImage(SHC, x0 + dx * 1.25, y0 + dy * 1.25, w, h);
    ctx.globalAlpha = 1;
  };

  // ── 8. しろ ──
  const pal: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((rows) => {
    const c = canvas(18 * cellPx, rows.length * cellPx);
    const x = c.getContext("2d");
    if (x)
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const f = pal[row[i]];
          if (!f) continue;
          x.fillStyle = f;
          x.fillRect(i * cellPx, j * cellPx, cellPx, cellPx);
        }
      });
    return c;
  });
  /** しろ（足もとのまん中が (x, y)。flip：左を向く） */
  const drawShiro = (ctx: CanvasRenderingContext2D, k: number, x: number, y: number, flip: boolean, sc: number, rot: number) => {
    const img = SHIRO[k];
    if (!img) return;
    const c = CELL * sc;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = sc !== 1 || rot !== 0;
    ctx.drawImage(img, -9.5 * c, -(img.height / cellPx) * c, 18 * c, (img.height / cellPx) * c);
    ctx.restore();
  };
  // 鶴の背中の、しろがすわる所（画面の点）
  let SEX = 0;
  let SEY = 0;
  let SEK = 1; // 遠近の大きさ
  let SEQ = 0;
  let FLIP = true;
  const seat = () => {
    const x = 0.02 - AX;
    const y = B.V[3 * BO + 1] - 0.03 - AY;
    const cx = M[0] * x + M[1] * y + PX;
    const cy = M[3] * x + M[4] * y + PY;
    const cz = M[6] * x + M[7] * y + PZ;
    const k = FOC / (FOC - cz);
    SEX = CX + cx * k * U;
    SEY = CY - cy * k * U;
    SEK = (k * U) / (U1 * U_FLY);
    SEQ = 1 / (FOC - cz);
    FLIP = M[0] > 0;
  };
  const SEAT_SC = 0.92;
  /** しろの面（重なりの順を決めるための、こちらを向いた四角） */
  const placeSprite = () => {
    const c = CELL * SEAT_SC * SEK;
    const x0 = SEX - 6 * c;
    const x1 = SEX + 6 * c;
    const y1 = SEY;
    const y0 = SEY - 15 * c;
    [
      [x0, y1],
      [x1, y1],
      [x1, y0],
      [x0, y0],
    ].forEach(([x, y], i) => {
      B.X[2 * (BS0 + i)] = x;
      B.X[2 * (BS0 + i) + 1] = y;
      B.Q[BS0 + i] = SEQ;
    });
  };
  const hops: readonly number[] = FOLD_T.map((x) => x - 70);

  // ── 9. 飛びちる羽根・きらっ ──
  const PLUMES: Plume[] = [];
  {
    const per = mini ? 3 : 9;
    for (let k = 0; k < 8; k++) {
      const t0 = FLAP0 + FLAPT * (k + 0.5);
      if (t0 > FLY[1] - 500) break;
      view(t0);
      poseB(t0);
      project(B);
      for (let i = 0; i < per; i++) {
        const s = i % 2;
        const b = s * SV;
        const v = [b + 15, b + 14, b + 4, b + 13, b + 3][Math.floor(R() * 5)];
        const px = B.X[2 * v];
        const py = B.X[2 * v + 1];
        const ox = B.X[2 * BO];
        const oy = B.X[2 * BO + 1];
        const l = Math.hypot(px - ox, py - oy) || 1;
        const sp = U * (0.35 + 0.5 * R());
        const tp = t0 + 90 * R();
        PLUMES.push({
          t0: tp,
          x: px,
          y: py,
          vx: ((px - ox) / l) * sp + U * 0.2 * (R() - 0.5),
          vy: ((py - oy) / l) * sp * 0.5 - U * (0.1 + 0.25 * R()),
          s: U * (0.034 + 0.026 * R()) * (mini ? 1.3 : 1),
          rot: R() * TAU,
          sp: (R() - 0.5) * 7,
          sw: 4 + 3 * R(),
          c: (k * per + i) % 8,
          life: Math.min(0.95 + 0.5 * R(), (END - 60 - tp) / 1000),
        });
      }
    }
  }
  const drawPlumes = (ctx: CanvasRenderingContext2D, t: number) => {
    for (const p of PLUMES) {
      const s = (t - p.t0) / 1000;
      if (s <= 0 || s >= p.life) continue;
      const e = (1 - Math.exp(-2.4 * s)) / 2.4;
      const x = p.x + p.vx * e + Math.sin(s * p.sw + p.rot) * p.s * 0.9 * smooth(s * 2);
      const y = p.y + p.vy * e + U1 * 0.3 * s * s + U1 * 0.08 * s;
      const a = p.rot + p.sp * e + 0.5 * Math.sin(s * p.sw);
      const l = p.s;
      const w = p.s * (0.2 + 0.18 * Math.abs(Math.cos(s * p.sw * 0.8 + p.rot)));
      const c = Math.cos(a);
      const n = Math.sin(a);
      ctx.globalAlpha = 1 - smooth((s / p.life - 0.55) / 0.45);
      ctx.beginPath();
      ctx.moveTo(x - c * l, y - n * l);
      ctx.quadraticCurveTo(x - n * w * 1.6, y + c * w * 1.6, x + c * l, y + n * l);
      ctx.quadraticCurveTo(x + n * w * 1.6, y - c * w * 1.6, x - c * l, y - n * l);
      ctx.fillStyle = dyes[p.c];
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - c * l * 1.15, y - n * l * 1.15);
      ctx.lineTo(x + c * l * 0.7, y + n * l * 0.7);
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = Math.max(0.6, l * 0.09);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  /** 折りおわったときの、きらっ（k 番目の折り。面 m の点 p のまわり） */
  const spark = (ctx: CanvasRenderingContext2D, m: Mesh, p: number, k: number, t: number) => {
    const u = span(t, FOLD_T[k] - 40, FOLD_T[k] + 330);
    if (u <= 0 || u >= 1) return;
    ctx.strokeStyle = dyes[k];
    ctx.globalAlpha = 1 - u;
    ctx.lineWidth = Math.max(1.3, U1 * 0.012);
    ctx.beginPath();
    const r1 = U1 * (0.07 + 0.11 * easeOut(u, 2));
    const r2 = r1 + U1 * 0.08 * (1 - u);
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * TAU + k * 0.3;
      ctx.moveTo(m.X[2 * p] + Math.cos(a) * r1, m.X[2 * p + 1] + Math.sin(a) * r1);
      ctx.lineTo(m.X[2 * p] + Math.cos(a) * r2, m.X[2 * p + 1] + Math.sin(a) * r2);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  /** 折る前の、折る所の点線（折り紙の本のような）。m の点 a→b へ、すっとのびて、折りはじめると消える */
  const guide = (ctx: CanvasRenderingContext2D, m: Mesh, a: number, b: number, k: number, t: number, t0: number, t1: number) => {
    const u = span(t, t0, t1);
    if (u <= 0 || u >= 1) return;
    const e = easeOut(u * 1.8, 2);
    ctx.globalAlpha = 0.8 * Math.sin(Math.PI * u) ** 0.5;
    ctx.strokeStyle = dyes[k];
    ctx.lineWidth = Math.max(1, U * 0.008);
    ctx.setLineDash([U * 0.04, U * 0.032]);
    ctx.beginPath();
    ctx.moveTo(m.X[2 * a], m.X[2 * a + 1]);
    ctx.lineTo(lerp(m.X[2 * a], m.X[2 * b], e), lerp(m.X[2 * a + 1], m.X[2 * b + 1], e));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  };
  /** どの点で、きらっとするか（折る紙・鶴） */
  const SPA = [C3, C2, C2, C4, C4];
  const SPB = [-1, -1, -1, -1, 15, BC, BTT, BTH];

  // ── 10. 音：折りおわるたびに、ぽん（ドレミファソラシド）。羽をひらくと和音、はばたくたびに風 ──
  const notes: Note[] = [{ t: ZOOM[0] + 40, kind: "swish", v: 0.25 }];
  [F1, F2, S1, S2, PT, NR, LGN, HD].forEach(([a, b], i) => {
    notes.push({ t: a + 60, kind: "swish", v: i === 4 ? 0.24 : 0.14 });
    notes.push({ t: b - 40, n: SCALE[i], kind: "pop", v: 0.42 });
    notes.push({ t: b - 30, n: SCALE[i], kind: "box", v: 0.4 });
  });
  notes.push({ t: WG[0] + 30, kind: "swish", v: 0.3 });
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: WG[0] + 200 + i * 70, n, kind: "pluck", v: 0.3 }));
  for (let k = 0; k < 7; k++) {
    const x = Math.round(FLAP0 + FLAPT * (k + 0.28));
    if (x < FLY[1] - 400) notes.push({ t: x, kind: "swish", v: 0.16 + 0.02 * k });
  }
  notes.push({ t: HOP[0] + 20, n: 7, kind: "pop", v: 0.34 });
  notes.push({ t: HOP[1], n: 12, kind: "pop", v: 0.5 });
  notes.push({ t: FLY[0] + 30, kind: "swish", v: 0.5 });
  [0, 4, 7, 12, 16].forEach((n, i) => notes.push({ t: FLY[0] + 60 + i * 130, n: n + 12, kind: "bell", v: i === 3 ? 0.28 : 0.22 }));
  [19, 24].forEach((n, i) => notes.push({ t: FLY[0] + 860 + i * 220, n, kind: "box", v: 0.14 }));

  return {
    end: END,
    preview: FLAP0 + FLAPT * 2.46,
    notes,
    dispose() {
      for (const c of [...SHIRO, SHC]) {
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
      if (mir) ctx.transform(-1, 0, 0, 1, W, 0);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      view(t);
      const isA = t < PT[1];
      const m = isA ? A : B;
      if (isA) poseA(t);
      else poseB(t);
      project(m);
      seat();
      if (!isA) placeSprite();
      WG0[0] = WG0[1] = WG1[0] = WG1[1] = null;
      GLINT = isA || mini || t < FLAP0 ? -1 : (((t - FLAP0) / FLAPT + 0.6) % 1) * 1.5 - 0.1;
      const fl = smooth(span(t, WG[0] + 180, WG[1] + 60));
      GLOW = isA ? 0 : 0.92 * fl;
      SHIM = isA ? 0 : fl * (0.1 + 0.2 * Math.max(0, Math.sin(phase(t) - 0.9)) ** 2 * flapA(t));

      // ── 下のページに落ちるかげ ──
      const sa = 1 - smooth(span(t, FLY[0], FLY[0] + 350));
      if (sa > 0.01 && !mini) pageShadow(ctx, m, 0.22 * sa, lerp(1, 1.8, smooth(span(t, WG[0], WG[1]))));

      // ── 紙・鶴 ──
      const g = smooth(span(t, ZOOM[0] + 120, ZOOM[1]));
      if (t < F1[0]) {
        ctx.beginPath();
        for (const c of [C1, C2, C3, C4]) ctx.lineTo(m.X[2 * c], m.X[2 * c + 1]);
        ctx.closePath();
        const lg = ctx.createLinearGradient(CX + (mir ? 0.8 : -0.8) * U, CY - 0.9 * U, CX + (mir ? -0.6 : 0.6) * U, CY + 0.9 * U);
        const f = ((M[2] * LX + M[5] * LY + M[8] * LZ) / LZ) * 0.92 + 0.08;
        lg.addColorStop(0, rgb(PAPER, 1 + (f - 1 + 0.05) * g));
        lg.addColorStop(1, rgb(PAPER, 1 + (f - 1 - 0.16) * g));
        ctx.fillStyle = lg;
        ctx.fill();
        ctx.strokeStyle = inkA(0.36 * g);
        ctx.lineWidth = Math.max(0.7, U * 0.0042);
        ctx.stroke();
      } else {
        const n = sortFacets(m);
        for (let q = 0; q < n; q++) {
          const i = ORD[q];
          if (!isA && i === SPRF) drawShiro(ctx, 7 + (Math.floor(t / 130) % 2), SEX, SEY, FLIP, SEAT_SC * SEK, 0.5 * BANK * (FLIP ? 1 : -1));
          else drawFacet(ctx, m, i, t, g);
        }
      }
      if (isA && !mini) {
        guide(ctx, m, C4, C2, 0, t, F1[0] - 250, F1[0] + 110);
        guide(ctx, m, O, C3, 1, t, F2[0] - 130, F2[0] + 110);
        for (const [a, b] of [
          [C4, K34],
          [C4, K41],
          [K34, K41],
        ])
          guide(ctx, m, a, b, 4, t, PT[0] - 190, PT[0] + 130);
      } else if (!mini) {
        guide(ctx, m, BC, 1, 5, t, NR[0], NR[0] + 170);
        guide(ctx, m, BC, 11, 5, t, NR[0], NR[0] + 170);
      }
      for (let k = 0; k < 8; k++) {
        const p = isA ? (SPA[k] ?? -1) : SPB[k];
        if (p >= 0) spark(ctx, m, p, k, t);
      }
      drawPlumes(ctx, t);

      // ── しろ：下から見ていて、折りおわるたびに、ばんざい。さいごに、鶴の背中へぴょん ──
      if (t > 520 && t < HOP[1]) {
        const inn = span(t, 520, 1140);
        const x = lerp(W + 14 * CELL, XS, easeOut(inn, 1.6));
        let y = YG;
        let k = inn < 1 ? 3 + (Math.floor(t / 110) % 2) : t % 1700 > 1600 ? 2 : Math.floor(t / 190) % 2;
        for (const h of hops) {
          const u = span(t, h, h + 300);
          if (u > 0 && u < 1 && inn >= 1) {
            y -= 5.5 * CELL * Math.sin(Math.PI * u);
            k = 5 + (Math.floor(t / 110) % 2);
          }
        }
        let px = x;
        let rot = 0;
        let sc = 1;
        const j = span(t, HOP[0], HOP[1]);
        if (j > 0) {
          const e = easeInOut(j) * 0.4 + j * 0.6;
          px = lerp(XS, SEX, e);
          y = lerp(YG, SEY, e) - U1 * 0.62 * Math.sin(Math.PI * j) ** 1.1;
          k = 5 + (Math.floor(t / 90) % 2);
          rot = -0.35 * Math.sin(Math.PI * j);
          sc = lerp(1, SEAT_SC * SEK, e);
        } else if (t > HOP[0] - 160) k = 0;
        // 足もとのかげ
        const up = clamp01((YG - y) / (U1 * 0.9));
        ctx.globalAlpha = 0.2 * (1 - up) * (j > 0 ? 1 - j : 1);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.ellipse(px, YG - CELL * 0.1, CELL * (6.6 - 3 * up), CELL * 1.3, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
        const squat = j <= 0 && t > HOP[0] - 160 ? Math.sin(Math.PI * span(t, HOP[0] - 160, HOP[0])) : 0;
        ctx.save();
        if (squat) {
          ctx.translate(0, YG);
          ctx.scale(1, 1 - 0.14 * squat);
          ctx.translate(0, -YG);
        }
        drawShiro(ctx, k, px, y, true, sc, rot);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.setTransform(T0);
    },
  };
};
