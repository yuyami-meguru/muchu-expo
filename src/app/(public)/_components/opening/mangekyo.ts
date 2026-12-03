/*
 * おまけの演出「まんげきょう」：画面いっぱいの白紙を、はさみが外からまん中へ、くるりと切っていくと、ひし形のかけらのもようになる。
 * かけらが、まん中から輪ごとに、くるんと裏返って 8 色に（赤＝ド … ピンク＝高いド。同じ白から、それぞれの色へ）。
 * 画面いっぱいの花のもようになったら、うずをまきながら、まん中に集まる。白い紙の輪がぱちんとはまって、まんげきょう。
 * しろが筒をおして回すと、鏡にうつったもようが、ゆっくり形をかえる（和音）。しろが中へ飛びこむと、
 * 8 人のしろ（バンダナは 8 色）がうつる。さいごは、まん中から花がひらくように、かけらが 8 つの向きへ飛んでいって、
 * 下のページが見える。まん中に残ったしろは、ばんざいをして、ぴょんと下りていく。
 * v0.45.0（2026-12-03 ユーザー「15 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜960：4 本のはさみが、外からまん中へ、うずの線で切る（5 回のチョキ。切った線は 48 本）
 * - 980〜1960：まん中の輪から順に、かけらが裏返って色に（ドレミファソラシド）。〜2130：画面いっぱいの花のもよう
 * - 2130〜3160：うずをまいて、まん中の丸い所へ（まん中の輪から順に着く）。2660〜3140：白い輪が、8 つに分かれて外から来て、はまる
 * - 2740〜3220：しろが来る。3320〜3960・4130〜4770・4930〜5570：筒を回す（1 回に 45 度。もようの形がかわる）
 * - 4710〜4990：しろが、宙返りして中へ。4980〜5820：8 人のしろ。まん中に集まって、1 人に
 * - 5820〜7150：まん中から順に、かけらが 8 つの軸の向きへ飛んでいく（6300〜：白い輪も）。6520〜7100：しろが下りていく。7200 で終わり
 *
 * 作り：
 * - かけら：まん中から 24 本の向きへ、同じ長さの辺をつないでできる、ひし形 264 まい（見本は 16 本）。どの輪も、鏡で折りたたむと同じ色になる
 * - まんげきょうの絵：かけらの絵の一部分（場所・大きさ・向き）を、22.5 度の三角 1 まいだけ裏のキャンバスに描いて、
 *   鏡のように 16 回（回して・裏返して）置く。筒を回すと、うつす場所が動くので、形がつぎつぎかわる（本物と同じ仕組み）。
 *   その上を、すきとおるうす紙のかけらが、ちがう速さで回る。きらきらも三角の中に描くので、16 こになる。
 *   しろは、8 つの軸の上に 1 人ずつ（前を向いた、左右が同じ形のドット絵）
 * - さいごに飛んでいくかけらは、はじめに、さいごのもようを三角 1 まい分の多角形に切り分けておいたもの（16 回うつして数百まい）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、左右が入れかわる・かけらのひらひらが変わる。
 *   裏のキャンバスは、三角 1 まい分と、しろの小さな絵だけ（終わったら dispose で 0 にする）
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hexRgb, lerp, rgba, rng, SCALE, smooth, span } from "./util";

const END = 7200;
const CUT: [number, number] = [150, 960]; // はさみが、外からまん中へ
const SNIPS = 5;
const FLIP0 = 980; // はじめの輪が裏返る
const FLIP_GAP = 78; // つぎの輪まで
const FLIP_LEN = 430;
const GATH = 2130; // 集まりはじめる
const GATH_GAP = 26; // 輪ごとのおくれ
const GATH_LEN = 720;
const RING: [number, number] = [2660, 3140]; // 白い輪がはまる
/** 筒を回す（もようがかわる） */
const TURNS: readonly (readonly [number, number])[] = [
  [3320, 3960],
  [4130, 4770],
  [4930, 5570],
];
const COME: [number, number] = [2740, 3220]; // しろが来る
const LEAP: [number, number] = [4710, 4990]; // しろが、中へ飛びこむ
const EIGHT: [number, number] = [4980, 5260]; // 8 人のしろが出てくる
const MEET: [number, number] = [5600, 5820]; // まん中へ集まる
const OPEN = 5820; // 花がひらくように、飛んでいく
const BYE: [number, number] = [6520, 7100]; // しろが、下りていく
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const WA = Math.PI / 8; // 鏡のあいだの角度（22.5 度。16 まいで 1 周）
const INK = "#1f2547";
const inkA = (a: number) => `rgba(31,37,71,${clamp01(a).toFixed(3)})`;

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
/* しろのドット絵（kazaguruma.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
/** 手を上げて、おす（よいしょの目） */
const PUSH_TOP = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwkk.", ".k..kwwwwkkwkkwkk.", "....kwwwwwwwwwwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const JUMP = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwwwkwwkwkk.", "...kkwwwwwkwwkwkk.", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk..", "....kwwwwwwwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk..", "......kk..kk......", ".....k....k.......", ".................."];
/** 0・1 歩く・2 立つ・3・4 おす・5・6 ばんざい・7 とぶ */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...PUSH_TOP, ...LEGS_A],
  [...HEAD, ...PUSH_TOP, ...LEGS_B],
  [...HEAD, ...YAY_A, ...LEGS_A],
  [...HEAD, ...YAY_B, ...LEGS_A],
  [...HEAD, ...JUMP],
];
/** 正面を向いたしろ（鏡にうつるしろ。左右が同じ形）：立つ・ばんざい */
const FRONT: Rows[] = [
  ["..kkkkkkkkkk..", "..kwwwwwwwwk..", "..kwwwwwwwwk..", ".kkkkkkkkkkkk.", "kcccccccccccck", "kkCCCCCCCCCCkk", ".kwwwwwwwwwwk.", ".kwwkwwwwkwwk.", ".kwwkwwwwkwwk.", ".kwPwwwwwwPwk.", ".kwwwwkkwwwwk.", "kkwwwwwwwwwwkk", ".kwwwwwwwwwwk.", ".kllllllllllk.", ".kkkkkkkkkkkk.", "...k......k...", "...k......k...", "..kk......kk.."],
  ["..kkkkkkkkkk..", "..kwwwwwwwwk..", "..kwwwwwwwwk..", ".kkkkkkkkkkkk.", "kcccccccccccck", "kkCCCCCCCCCCkk", "kkwwwwwwwwwwkk", "kkwwkwwwwkwwkk", ".kwkwkwwkwkwk.", ".kwPwwwwwwPwk.", ".kwwwkwwkwwwk.", ".kwwwwkkwwwwk.", ".kwwwwwwwwwwk.", ".kllllllllllk.", ".kkkkkkkkkkkk.", "..k........k..", ".k..........k.", "kk..........kk"],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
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
/** 2 色を混ぜて #rrggbb に */
const mixH = (a: string, b: string, t: number) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${[0, 1, 2].map((i) => Math.round(lerp(x[i], y[i], clamp01(t)) * 255).toString(16).padStart(2, "0")).join("")}`;
};
/** 行きすぎて、もどる */
const back = (p: number) => {
  const x = clamp01(p) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};

/** はさみ（先が右。(x, y) は刃の合わさる所）。op：ひらき具合 0〜1、L：刃の長さ */
function scissors(ctx: Ctx, x: number, y: number, ang: number, op: number, L: number, col: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.translate(-0.5 * L, 0);
  ctx.lineJoin = "round";
  for (const sg of [-1, 1]) {
    ctx.save();
    ctx.scale(1, sg);
    ctx.rotate(0.07 + 0.27 * op);
    ctx.strokeStyle = col;
    ctx.lineWidth = 0.1 * L;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-0.5 * L, -0.13 * L);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-0.72 * L, -0.2 * L, 0.22 * L, 0.14 * L, 0.25, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.1 * L, 0.065 * L);
    ctx.lineTo(0.68 * L, 0.055 * L);
    ctx.quadraticCurveTo(0.93 * L, 0.04 * L, L, -0.015 * L);
    ctx.lineTo(-0.1 * L, -0.055 * L);
    ctx.closePath();
    ctx.fillStyle = "#e3e9f4";
    ctx.fill();
    ctx.strokeStyle = inkA(0.6);
    ctx.lineWidth = Math.max(0.8, L * 0.025);
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 0.055 * L, 0, TAU);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.restore();
}

/** のぞいている所：かけらの絵の、どこを（qx, qy）・どの大きさで（z）・どの向きに（a）うつすか */
type View = { z: number; qx: number; qy: number; a: number };
/** かけら（ひし形）1 まい。k：輪の番号・th：向き・rc：まん中からの長さ・hl/hw：たて/よこの半分（外がわ＝1）・cls：色の濃さの番号・c0/c1：半分ずつの明暗 */
type Tile = { k: number; i: number; th: number; rc: number; hl: number; hw: number; cls: number; c0: 0 | 1; c1: 0 | 1; s: number; v: number; w: number };

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const port = H >= W * 0.95;
  const sd = Math.abs(Math.round(env.seed));
  const R0 = rng((env.seed + 43) * 6151 + 97);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const mir = sd % 2 === 0; // 左右を入れかえる

  // ── 1. 大きさと場所 ──
  const CX = W / 2;
  const CY = mini ? H * 0.5 : port ? H * 0.455 : H * 0.488;
  const RO = mini ? Math.min(W * 0.46, H * 0.455) : Math.min(W * 0.468, H * 0.425); // 白い輪の外
  const R = RO * 0.885; // のぞく所の半径
  const FAR = Math.hypot(W / 2, Math.max(CY, H - CY)); // まん中から、いちばん遠い角
  const NS = mini ? 16 : 24;
  const HN = NS / 2;
  const TH = TAU / NS;
  const RS = (FAR * 1.02) / Math.cos(TH / 2); // 白紙に切るもようの半径（画面をおおう）

  // ── 2. かけら（ひし形）のならび ──
  // まん中から NS 本の向きへ、同じ長さの辺をつないでいくと、NS 本のうずの線が 2 組できる。その線で切ったひし形が NS × (NS/2 - 1) まい
  const rk = (k: number) => Math.sin((k * TH) / 2); // 輪 k の角の半径（外がわ＝1）
  const CLS = NS / 8; // 45 度の中の、かけらの数
  /** 暗い方の色（となりの色相によせる。黄色や緑が、にごらないように） */
  const DEEP = ["#a3173f", "#dd5a17", "#ef9a12", "#1f8d70", "#3f8fdb", "#23318f", "#5a3fc4", "#c8408f"];
  const LIGHT = [0.34, 0.1, 0.22];
  const DARK = [0.12, 0.75, 0.45];
  /** 輪 k の色（赤・オレンジ … ピンク。9 つ目からは、また赤から）の、明るい・暗い */
  const COL = Array.from({ length: HN }, (_, k) =>
    [0, 1, 2].map((c) => {
      const i = (k + 7) % 8;
      return [mixH(dyes[i], "#ffffff", LIGHT[c]), mixH(dyes[i], DEEP[i], DARK[c]), mixH(dyes[i], "#ffffff", 0.58)] as const;
    }),
  );
  const TILES: Tile[] = [];
  for (let k = 1; k < HN; k++)
    for (let i = 0; i < NS; i++) {
      const th = (i + k / 2) * TH;
      // 鏡で折りたたんだときの角度（0〜22.5 度）
      let al = ((th % (TAU / 8)) + TAU / 8) % (TAU / 8);
      if (al > TAU / 8 - 1e-6) al = 0;
      const flip = al > WA + 1e-6;
      if (flip) al = TAU / 8 - al;
      const on0 = al < 1e-6;
      const on1 = Math.abs(al - WA) < 1e-6;
      const rep = Math.round(al / TH - k / 2); // 折りたたんだ所の、かけらの番号
      // 半分ずつの色：0 明るい・1 暗い（鏡で左右が同じになるように）
      const c0 = on0 ? 1 : on1 ? 0 : flip ? 1 : 0;
      const c1 = on0 ? 1 : on1 ? 0 : flip ? 0 : 1;
      TILES.push({ k, i, th, rc: rk(k) * Math.cos(TH / 2), hl: Math.cos((k * TH) / 2) * Math.sin(TH / 2), hw: rk(k) * Math.sin(TH / 2), cls: ((rep % CLS) + CLS) % CLS, c0, c1, s: R0(), v: R0(), w: R0() });
    }
  const nT = TILES.length;
  const clsOf = (T: Tile) => ((T.i % CLS) + CLS) % CLS;

  // ── 3. のぞく所の動き（筒を回すと、うつる所がかわる）──
  const VIEWS: View[] = [
    { z: 1, qx: 0, qy: 0, a: 0 },
    { z: 1.8, qx: 0.223, qy: 0.196, a: -1.15 },
    { z: 1.52, qx: -0.315, qy: -0.012, a: 0.46 },
    { z: 1.35, qx: -0.185, qy: -0.106, a: 2.7 },
  ];
  const viewAt = (t: number): View => {
    const o = { ...VIEWS[0] };
    TURNS.forEach(([a, b], j) => {
      const u = easeInOut(span(t, a, b));
      const A = VIEWS[j];
      const B = VIEWS[j + 1];
      o.z += (B.z - A.z) * u;
      o.qx += (B.qx - A.qx) * u;
      o.qy += (B.qy - A.qy) * u;
      o.a += (B.a - A.a) * u;
    });
    // 止まっているあいだも、少しずつ動く
    const d = smooth(span(t, TURNS[0][0], TURNS[0][1]));
    o.a += d * 0.045 * Math.sin((t - TURNS[0][1]) / 400);
    o.qx += d * 0.01 * Math.sin((t - TURNS[0][1]) / 330);
    return o;
  };
  /** もよう全体と、白い輪の回る角度（1 回に 45 度） */
  const rotAt = (t: number) => {
    let a = -0.02 * span(t, RING[1], TURNS[0][0]);
    for (const [p, q] of TURNS) a -= 45 * DEG * easeInOut(span(t, p, q));
    return a;
  };
  const ROT0 = -Math.PI / 2; // 集まるときに、うずをまいた角度（もようは 45 度ごとに同じ）

  // ── 4. 鏡：1 まいの三角（22.5 度）を裏のキャンバスに描いて、16 回うつす ──
  const EPS = 0.6;
  const PL = 6 * EPS + 2;
  const PT = 3;
  const wq = Math.min(dpr, Math.sqrt(1.2e6 / ((R + PL + 4) * (R * Math.sin(WA) + PT + 5))));
  const WC = canvas((R + PL + 4) * wq, (R * Math.sin(WA) + PT + 5) * wq);
  const WX = WC.getContext("2d");
  const PB = new Float64Array(nT * 8);
  const LINE = Math.max(0.6, R * 0.0076);
  const GLITS = Array.from({ length: mini ? 3 : 8 }, () => ({ t0: 3100 - 1600 * R0(), p: 950 + 900 * R0(), r: R * (0.16 + 0.78 * R0()), a: WA * (0.08 + 0.84 * R0()), s: R * (0.04 + 0.045 * R0()) }));
  /** かけら T の、のぞく所での 4 つの角（中・右・外・左）を PB に */
  const place = (T: Tile, j: number, v: View, ca: number, sa: number, k: number) => {
    const cth = Math.cos(T.th);
    const sth = Math.sin(T.th);
    const px = (T.rc * cth - v.qx) * k;
    const py = (T.rc * sth - v.qy) * k;
    const X = px * ca - py * sa;
    const Y = px * sa + py * ca;
    const rad = Math.max(T.hl, T.hw) * k;
    if (X < -rad || X > R + rad || Y < -rad || X * Math.sin(WA) - Y * Math.cos(WA) < -rad || X * X + Y * Y > (R + rad) * (R + rad)) return false;
    const ux = (cth * ca - sth * sa) * k;
    const uy = (cth * sa + sth * ca) * k;
    const b = j * 8;
    PB[b] = X - ux * T.hl;
    PB[b + 1] = Y - uy * T.hl;
    PB[b + 2] = X + uy * T.hw;
    PB[b + 3] = Y - ux * T.hw;
    PB[b + 4] = X + ux * T.hl;
    PB[b + 5] = Y + uy * T.hl;
    PB[b + 6] = X - uy * T.hw;
    PB[b + 7] = Y + ux * T.hw;
    return true;
  };
  const VIS = new Uint8Array(nT);
  // すきとおるうす紙のかけら（色紙の上を、ちがう速さで回る。重なった所は、あわい色がまざって見える）
  const THIN = ["#ffffff", ...[2, 7, 4].map((i) => mixH(dyes[i], "#ffffff", 0.66))].map((c, i) => rgba(c, i ? 0.32 : 0.24));
  const VELL: { r: number; a: number; s: number; rot: number; k: number; c: number }[] = [];
  (mini ? [4, 6, 8] : [6, 9, 13, 16]).forEach((n, j, l) => {
    for (let i = 0; i < n; i++) VELL.push({ r: R * (0.2 + (0.74 * (j + 0.2 + 0.5 * R0())) / l.length), a: (TAU * (i + 0.6 * R0())) / n, s: R * (0.11 + 0.1 * R0()), rot: TAU * R0(), k: (i + j) % 3, c: Math.floor(R0() * 4) });
  });
  const drawWedge = (v: View, glit: number, ov: number, t: number) => {
    if (!WX) return;
    const x = WX;
    const hMax = R * Math.sin(WA) + PT + 5;
    x.setTransform(wq, 0, 0, wq, PL * wq, PT * wq);
    x.clearRect(-PL, -PT, R + PL + 4, hMax);
    x.save();
    x.beginPath();
    x.moveTo(-5.03 * EPS, -EPS);
    x.lineTo(R + 1, -EPS);
    x.arc(0, 0, R + 1, 0, WA + EPS / R);
    x.closePath();
    x.clip();
    x.fillStyle = env.paper;
    x.fillRect(-PL, -PT, R + PL + 4, hMax);
    const ca = Math.cos(v.a);
    const sa = Math.sin(v.a);
    const k = v.z * R;
    for (let j = 0; j < nT; j++) {
      const T = TILES[j];
      VIS[j] = place(T, j, v, ca, sa, k) ? 1 : 0;
      if (!VIS[j]) continue;
      const b = j * 8;
      const col = COL[T.k][clsOf(T)];
      // 1 まいの色紙（まん中の折り目で、明るい方と暗い方）
      x.fillStyle = col[0];
      x.beginPath();
      x.moveTo(PB[b], PB[b + 1]);
      x.lineTo(PB[b + 2], PB[b + 3]);
      x.lineTo(PB[b + 4], PB[b + 5]);
      x.lineTo(PB[b + 6], PB[b + 7]);
      x.closePath();
      x.fill();
      x.fillStyle = col[1];
      x.beginPath();
      x.moveTo(PB[b], PB[b + 1]);
      x.lineTo(PB[b + 6], PB[b + 7]);
      x.lineTo(PB[b + 4], PB[b + 5]);
      x.closePath();
      x.fill();
    }
    x.beginPath();
    for (let j = 0; j < nT; j++) {
      if (!VIS[j]) continue;
      const b = j * 8;
      x.moveTo(PB[b], PB[b + 1]);
      x.lineTo(PB[b + 2], PB[b + 3]);
      x.lineTo(PB[b + 4], PB[b + 5]);
      x.lineTo(PB[b + 6], PB[b + 7]);
      x.closePath();
    }
    x.strokeStyle = "rgba(255,253,248,0.9)";
    x.lineWidth = LINE;
    x.lineJoin = "round";
    x.stroke();
    if (ov > 0) {
      x.globalAlpha = ov;
      x.strokeStyle = "rgba(255,255,255,0.55)";
      x.lineWidth = LINE * 0.7;
      for (const q of VELL) {
        const an = q.a - v.a * 0.55 + (q.k - 1) * 0.12 * Math.sin(v.a * 2);
        const X = q.r * Math.cos(an);
        const Y = q.r * Math.sin(an);
        if (X < -q.s || Y < -q.s || Y > hMax + q.s || X * Math.sin(WA) - Y * Math.cos(WA) < -q.s) continue;
        const c2 = Math.cos(q.rot + v.a * 0.9) * q.s;
        const s2 = Math.sin(q.rot + v.a * 0.9) * q.s;
        const mv = (u: number, w: number) => x.moveTo(X + u * c2 - w * s2, Y + u * s2 + w * c2);
        const ln = (u: number, w: number) => x.lineTo(X + u * c2 - w * s2, Y + u * s2 + w * c2);
        const qd = (u: number, w: number, u2: number, w2: number) => x.quadraticCurveTo(X + u * c2 - w * s2, Y + u * s2 + w * c2, X + u2 * c2 - w2 * s2, Y + u2 * s2 + w2 * c2);
        x.beginPath();
        if (q.k === 0) {
          mv(1, 0);
          ln(-0.55, 0.8);
          ln(-0.55, -0.8);
        } else if (q.k === 1) {
          mv(1.15, 0);
          qd(0, 0.9, -1.15, 0);
          qd(0, -0.9, 1.15, 0);
        } else {
          mv(1.15, 0);
          ln(0, 0.5);
          ln(-1.15, 0);
          ln(0, -0.5);
        }
        x.closePath();
        x.fillStyle = THIN[q.c];
        x.fill();
        x.stroke();
      }
      x.globalAlpha = 1;
    }
    if (glit > 0) {
      // きらきら（鏡にうつって 16 こになる）
      x.fillStyle = "rgba(255,255,255,0.96)";
      x.beginPath();
      for (const g of GLITS) {
        const u = (((t - g.t0) % g.p) + g.p) % g.p / g.p;
        if (u > 0.36) continue;
        const r = g.s * Math.sin((u / 0.36) * Math.PI) * glit;
        if (r < 0.5) continue;
        const gx = g.r * Math.cos(g.a);
        const gy = g.r * Math.sin(g.a);
        for (let m = 0; m < 8; m++) {
          const an = (m * Math.PI) / 4 + g.a;
          const rr = m % 2 ? r * 0.22 : r;
          if (m === 0) x.moveTo(gx + Math.cos(an) * rr, gy + Math.sin(an) * rr);
          else x.lineTo(gx + Math.cos(an) * rr, gy + Math.sin(an) * rr);
        }
        x.closePath();
      }
      x.fill();
    }
    x.restore();
  };
  /** 鏡にうつす（(CX, CY) を中心に、rot 回して） */
  const mirror = (ctx: Ctx, rot: number) => {
    const w = WC.width / wq;
    const h = WC.height / wq;
    const T = ctx.getTransform();
    for (let s = 0; s < 8; s++)
      for (let m = 1; m >= -1; m -= 2) {
        ctx.translate(CX, CY);
        ctx.rotate(rot + (s * TAU) / 8);
        ctx.scale(1, m);
        ctx.drawImage(WC, -PL, -PT, w, h);
        ctx.setTransform(T);
      }
  };
  /** のぞく所の明かり（まん中）と、ふちのかげ・ガラスの光 */
  const lens = (ctx: Ctx, al: number, flash: number) => {
    const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, R);
    g.addColorStop(0, `rgba(255,255,255,${(0.44 * al + 0.5 * flash).toFixed(3)})`);
    g.addColorStop(0.32, `rgba(255,255,255,${(0.1 * al + 0.3 * flash).toFixed(3)})`);
    g.addColorStop(0.66, `rgba(255,255,255,${(0.1 * flash).toFixed(3)})`);
    g.addColorStop(0.88, `rgba(84,24,88,${(0.09 * al).toFixed(3)})`);
    g.addColorStop(1, `rgba(70,22,84,${(0.34 * al).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(CX, CY, R + 0.5, 0, TAU);
    ctx.fill();
    if (mini) return;
    ctx.beginPath();
    ctx.arc(CX, CY, R * 0.94, 196 * DEG, 292 * DEG);
    ctx.arc(CX + R * 0.1, CY + R * 0.13, R * 0.9, 286 * DEG, 202 * DEG, true);
    ctx.closePath();
    ctx.fillStyle = `rgba(255,255,255,${(0.2 * al).toFixed(3)})`;
    ctx.fill();
  };

  // ── 5. 白い輪（紙の筒の口）──
  const RM = (R + RO) / 2;
  const EDGE = Math.max(0.8, RO * 0.006);
  const annulus = (ctx: Ctx, x: number, y: number, r0: number, r1: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r1, 0, TAU);
    ctx.closePath();
    ctx.moveTo(x + r0, y);
    ctx.arc(x, y, r0, 0, TAU, true);
    ctx.closePath();
  };
  const sector = (ctx: Ctx, x: number, y: number, r0: number, r1: number, a0: number, a1: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r1, a0, a1);
    ctx.arc(x, y, r0, a1, a0, true);
    ctx.closePath();
  };
  /** 輪のうしろ：下のページに落ちるかげと、筒の横（8 色の帯） */
  const DX = RO * 0.016;
  const DY = RO * 0.052;
  const SEG = Array.from({ length: 16 }, (_, m) => (m % 2 ? mixH(env.paper, INK, 0.12) : mixH(dyes[m / 2], INK, 0.1)));
  const tube = (ctx: Ctx, rot: number, al: number) => {
    ctx.globalAlpha = al;
    const ox = CX + RO * 0.03;
    const oy = CY + RO * 0.1;
    const g = ctx.createRadialGradient(ox, oy, RO * 0.9, ox, oy, RO * 1.14);
    g.addColorStop(0, inkA(0.3));
    g.addColorStop(0.45, inkA(0.15));
    g.addColorStop(1, inkA(0));
    ctx.fillStyle = g;
    annulus(ctx, ox, oy, RO * 0.8, RO * 1.14);
    ctx.fill();
    for (let m = 0; m < 16; m++) {
      const a = rot + ((m - 0.5) * TAU) / 16;
      // 下がわ（見える所）だけ
      const mid = (((a + TAU / 32) % TAU) + TAU) % TAU;
      if (mid > Math.PI * 1.15 && mid < Math.PI * 1.85) continue;
      sector(ctx, CX + DX, CY + DY, RO * 0.9, RO, a - 0.004, a + TAU / 16 + 0.004);
      ctx.fillStyle = SEG[m];
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(CX + DX, CY + DY, RO, -0.2, Math.PI + 0.2);
    ctx.strokeStyle = inkA(0.3);
    ctx.lineWidth = EDGE;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const dots = (ctx: Ctx, rot: number, only: number) => {
    for (let m = 0; m < 8; m++) {
      if (only >= 0 && m !== only) continue;
      const a = rot + (m * TAU) / 8;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(a) * RM, CY + Math.sin(a) * RM, (RO - R) * 0.25, 0, TAU);
      ctx.fillStyle = dyes[m];
      ctx.fill();
      ctx.strokeStyle = inkA(0.22);
      ctx.lineWidth = EDGE * 0.8;
      ctx.stroke();
    }
  };
  const ring = (ctx: Ctx, rot: number, al: number) => {
    ctx.globalAlpha = al;
    annulus(ctx, CX, CY, R - 0.5, RO);
    ctx.fillStyle = env.paper;
    ctx.fill();
    const g = ctx.createLinearGradient(CX - RO * 0.7, CY - RO * 0.7, CX + RO * 0.7, CY + RO * 0.7);
    g.addColorStop(0, "rgba(255,255,255,0.8)");
    g.addColorStop(0.45, "rgba(255,255,255,0)");
    g.addColorStop(0.55, inkA(0));
    g.addColorStop(1, inkA(0.13));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = inkA(0.26);
    ctx.lineWidth = EDGE;
    ctx.stroke();
    if (!mini) {
      // 巻いた紙の、重なりの線
      ctx.beginPath();
      for (const f of [0.2, 0.8]) {
        ctx.moveTo(CX + lerp(R, RO, f), CY);
        ctx.arc(CX, CY, lerp(R, RO, f), 0, TAU);
      }
      ctx.strokeStyle = inkA(0.08);
      ctx.lineWidth = EDGE;
      ctx.stroke();
    }
    dots(ctx, rot, -1);
    ctx.globalAlpha = 1;
  };
  /** 8 つに分かれた輪（はまる前・飛んでいくとき）。d：外へのずれ */
  const ringParts = (ctx: Ctx, rot: number, d: number, tilt: number, al: number) => {
    const T = ctx.getTransform();
    for (let s = 0; s < 8; s++) {
      const a = rot + (s * TAU) / 8;
      ctx.globalAlpha = al;
      ctx.translate(CX + Math.cos(a) * d, CY + Math.sin(a) * d);
      ctx.translate(Math.cos(a) * RM, Math.sin(a) * RM);
      ctx.rotate(tilt);
      ctx.translate(-Math.cos(a) * RM, -Math.sin(a) * RM);
      ctx.translate(-CX, -CY);
      sector(ctx, CX, CY, R - 0.5, RO, a - Math.PI / 8 + 0.004, a + Math.PI / 8 - 0.004);
      ctx.fillStyle = env.paper;
      ctx.fill();
      ctx.strokeStyle = inkA(0.26);
      ctx.lineWidth = EDGE;
      ctx.stroke();
      dots(ctx, rot, s);
      ctx.setTransform(T);
    }
    ctx.globalAlpha = 1;
  };

  // ── 6. しろ ──
  const cellPx = Math.max(1, Math.round(RO * (mini ? 0.021 : 0.018) * dpr));
  const CELL = cellPx / dpr;
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL));
  const fCell = Math.max(1, Math.round(R * 0.0236 * dpr));
  const FC = fCell / dpr;
  const EIGHTS = dyes.map((d) => FRONT.map((r) => bake(r, fCell, { ...PAL, c: d, C: mixH(d, INK, 0.28) })));
  // 筒にさわる所（左下）
  const TB = (port ? 127 : 150) * DEG;
  const HX = CX + Math.cos(TB) * (RO + DX) - 6.6 * CELL;
  const HY = CY + Math.sin(TB) * (RO + DY) + 10.2 * CELL;
  const shiro = (ctx: Ctx, k: number, x: number, y: number, rot = 0, sc = 1, sq = 1) => {
    const T = ctx.getTransform();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc * (2 - sq), sc * sq);
    ctx.drawImage(SHIRO[k], -9 * CELL, -18 * CELL, 18 * CELL, 18 * CELL);
    ctx.setTransform(T);
  };

  // ── 7. 白紙の上・集まるときの、かけら ──
  const ringStart = (k: number) => FLIP0 + (Math.min(k, 8) - 1) * FLIP_GAP + Math.max(0, k - 8) * 28;
  const LW0 = Math.max(1, RS * 0.0044);
  /** (x, y) に、かけら T。(a, c) は長い向き・(b, d) は横の向き。side：見えている面（1 色・-1 白） */
  const fillTile = (ctx: Ctx, T: Tile, x: number, y: number, a: number, b: number, c: number, d: number, side: number, line: number) => {
    const x0 = x - a * T.hl;
    const y0 = y - c * T.hl;
    const x2 = x + a * T.hl;
    const y2 = y + c * T.hl;
    const x1 = x - b * T.hw;
    const y1 = y - d * T.hw;
    const x3 = x + b * T.hw;
    const y3 = y + d * T.hw;
    const col = COL[T.k][T.cls];
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fillStyle = side > 0 ? col[T.c0] : env.paper;
    ctx.fill();
    if (side > 0 && T.c1 !== T.c0) {
      ctx.fillStyle = col[T.c1];
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x3, y3);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.closePath();
    }
    ctx.strokeStyle = side > 0 ? "rgba(255,253,248,0.9)" : inkA(0.18);
    ctx.lineWidth = side > 0 ? line : Math.max(0.8, line * 0.7);
    ctx.stroke();
  };
  const onScreen = (x: number, y: number, r: number) => x > -r && x < W + r && y > -r && y < H + r;
  /** 白紙の上で、裏返る */
  const sheetTile = (ctx: Ctx, T: Tile, t: number) => {
    const a = ringStart(T.k);
    const u = span(t, a, a + FLIP_LEN);
    const cs = Math.cos(Math.PI * easeInOut(u));
    const x = CX + Math.cos(T.th) * T.rc * RS;
    const y = CY + Math.sin(T.th) * T.rc * RS;
    if (!onScreen(x, y, Math.max(T.hl, T.hw) * RS * 1.2)) return;
    const k = RS * (1 + 0.1 * Math.sin(Math.PI * u));
    const w = Math.max(0.02, Math.abs(cs));
    const c = Math.cos(T.th);
    const s = Math.sin(T.th);
    fillTile(ctx, T, x, y, c * k, -s * k * w, s * k, c * k * w, cs < 0 ? 1 : -1, LW0);
  };
  /** うずをまいて、まん中へ集まる */
  const gathTile = (ctx: Ctx, T: Tile, t: number) => {
    const a = GATH + (T.k - 1) * GATH_GAP + 50 * T.s;
    const u0 = span(t, a, a + GATH_LEN);
    const u = easeInOut(u0);
    const mid = Math.sin(Math.PI * u0);
    const k = lerp(RS, R, u) * (1 - 0.17 * mid);
    const r = T.rc * lerp(RS, R, u) * (1 + 0.14 * mid * (T.v - 0.35));
    const th = T.th + ROT0 * easeInOut(u0 ** 0.85) - 0.34 * mid * (T.k / HN);
    const x = CX + Math.cos(th) * r;
    const y = CY + Math.sin(th) * r;
    if (!onScreen(x, y, Math.max(T.hl, T.hw) * k * 1.3)) return;
    // 3 まいに 1 まいは、くるんと 1 回。ほかは、ひらひら
    const psi = T.w < 0.34 ? TAU * smooth(u0) ** (0.7 + 0.9 * T.v) : (0.7 + 0.6 * T.v) * mid;
    const ch = (T.w - 0.5) * 3 * mid;
    const cp = Math.cos(psi);
    const ax = th + (T.v - 0.5) * 1.5 * mid;
    // 面の中の軸（角度 ch）で裏返してから、ax だけ回す
    const cc = Math.cos(ch);
    const sc = Math.sin(ch);
    const m11 = cc * cc + sc * sc * cp;
    const m12 = cc * sc * (1 - cp);
    const m22 = sc * sc + cc * cc * cp;
    const c = Math.cos(ax);
    const s = Math.sin(ax);
    fillTile(ctx, T, x, y, (c * m11 - s * m12) * k, (c * m12 - s * m22) * k, (s * m11 + c * m12) * k, (s * m12 + c * m22) * k, cp >= 0 ? 1 : -1, lerp(LW0, LINE, u));
  };
  const GEND = GATH + (HN - 2) * GATH_GAP + 50 + GATH_LEN;

  // ── 8. さいごに飛んでいく、かけら ──
  // のぞく所の、さいごのもようを、三角 1 まい分の多角形に切り分けておく（16 回うつして、全部で数百まい）
  type Bit = { p: number[]; e: number[]; a: number; r: number; col: string; bk: string; t0: number; fl: number; tw: number; life: number };
  const BITS: Bit[] = [];
  {
    const v = viewAt(OPEN);
    const ca = Math.cos(v.a);
    const sa = Math.sin(v.a);
    const k = v.z * R;
    /** 半平面 (nx, ny)・(x, y) >= d で切る */
    const clip = (p: number[], nx: number, ny: number, d: number) => {
      const o: number[] = [];
      for (let i = 0; i < p.length; i += 2) {
        const bx = p[(i + 2) % p.length];
        const by = p[(i + 3) % p.length];
        const da = p[i] * nx + p[i + 1] * ny - d;
        const db = bx * nx + by * ny - d;
        if (da >= 0) o.push(p[i], p[i + 1]);
        if (da >= 0 !== db >= 0) {
          const f = da / (da - db);
          o.push(p[i] + (bx - p[i]) * f, p[i + 1] + (by - p[i + 1]) * f);
        }
      }
      return o;
    };
    const arcN = 4;
    TILES.forEach((T, j) => {
      if (!place(T, j, v, ca, sa, k)) return;
      const q = Array.from(PB.subarray(j * 8, j * 8 + 8));
      const col = COL[T.k][clsOf(T)];
      for (let h = 0; h < 2; h++) {
        let p = h === 0 ? [q[0], q[1], q[2], q[3], q[4], q[5]] : [q[0], q[1], q[4], q[5], q[6], q[7]];
        p = clip(p, 0, 1, 0);
        if (p.length >= 6) p = clip(p, Math.sin(WA), -Math.cos(WA), 0);
        for (let m = 0; m < arcN && p.length >= 6; m++) {
          const a = (WA * (m + 0.5)) / arcN;
          p = clip(p, -Math.cos(a), -Math.sin(a), -R * Math.cos(WA / arcN / 2));
        }
        if (p.length < 6) continue;
        const n = p.length / 2;
        let cx = 0;
        let cy = 0;
        let ar = 0;
        for (let i = 0; i < p.length; i += 2) {
          cx += p[i] / n;
          cy += p[i + 1] / n;
          ar += p[i] * p[(i + 3) % p.length] - p[(i + 2) % p.length] * p[i + 1];
        }
        if (Math.abs(ar) < R * R * 0.00016) continue;
        const r = Math.hypot(cx, cy);
        const t0 = OPEN + 600 * (r / R) ** 0.9 + 46 * R0();
        // もとのひし形の辺の上にある辺（白い線を引く所）
        const A = [q[0], q[1], q[4], q[5]];
        const M = h === 0 ? [q[2], q[3]] : [q[6], q[7]];
        const on = (o: number, x: number, y: number) => Math.abs((x - A[o]) * (M[1] - A[o + 1]) - (y - A[o + 1]) * (M[0] - A[o])) < 1e-6 * R * R;
        const e: number[] = [];
        for (let i = 0; i < p.length; i += 2) if ([0, 2].some((o) => on(o, p[i], p[i + 1]) && on(o, p[(i + 2) % p.length], p[(i + 3) % p.length]))) e.push(i);
        BITS.push({
          p: p.map((w, i) => w - (i % 2 ? cy : cx)),
          e,
          a: Math.atan2(cy, cx),
          r,
          col: col[h],
          bk: col[2],
          t0,
          fl: 0.9 + 1.5 * R0(),
          tw: (R0() - 0.5) * 2.4,
          life: Math.min(820 / (0.85 + 0.35 * R0()), END - 50 - t0),
        });
      }
    });
    BITS.sort((a, b) => b.r - a.r);
  }
  const BP = new Float64Array(24);
  const drawBits = (ctx: Ctx, t: number, rot: number) => {
    const dmax = FAR * 1.12;
    for (const b of BITS) {
      const e = Math.max(0, (t - b.t0) / b.life);
      if (e >= 1) continue;
      const nr = b.r + dmax * (0.3 * e + 0.7 * e ** 2.2);
      // 飛ぶ向きに直角の軸で裏返る・大きくなってから小さく
      const fl = Math.cos(b.fl * Math.PI * e * 1.6);
      const sc = 1 + 0.55 * Math.sin(Math.PI * Math.min(1, e * 1.15));
      const tw = b.tw * e;
      const n = b.p.length;
      const still = e <= 0;
      ctx.globalAlpha = 1 - smooth((e - 0.72) / 0.28);
      for (let pass = 0; pass < 2; pass++) {
        // 1 回目：ぬる。2 回目：まだ飛んでいないかけらの、ひし形のふちの白い線
        if (pass === 1 && (!still || !b.e.length)) break;
        ctx.beginPath();
        for (let s = 0; s < 8; s++)
          for (let m = 1; m >= -1; m -= 2) {
            const a0 = rot + (s * TAU) / 8 + m * b.a * (1 - 0.25 * e); // 少しずつ、軸の方へ
            const ox = CX + Math.cos(a0) * nr;
            const oy = CY + Math.sin(a0) * nr;
            if (!onScreen(ox, oy, R * 0.2)) continue;
            const cm = Math.cos(m * b.a);
            const sm = Math.sin(m * b.a);
            const co = Math.cos(a0 + m * tw);
            const so = Math.sin(a0 + m * tw);
            for (let i = 0; i < n; i += 2) {
              const lx = b.p[i];
              const ly = b.p[i + 1] * m;
              // 飛ぶ向き（al）と、直角の向き（pe）
              const al = (lx * cm + ly * sm) * fl * sc;
              const pe = (-lx * sm + ly * cm) * sc;
              BP[i] = ox + al * co - pe * so;
              BP[i + 1] = oy + al * so + pe * co;
            }
            if (pass === 0) {
              ctx.moveTo(BP[0], BP[1]);
              for (let i = 2; i < n; i += 2) ctx.lineTo(BP[i], BP[i + 1]);
              ctx.closePath();
            } else
              for (const i of b.e) {
                ctx.moveTo(BP[i], BP[i + 1]);
                ctx.lineTo(BP[(i + 2) % n], BP[(i + 3) % n]);
              }
          }
        if (pass === 0) {
          ctx.fillStyle = fl >= 0 ? b.col : b.bk;
          ctx.fill();
          if (still || e < 0.6) {
            ctx.strokeStyle = still ? b.col : `rgba(255,253,248,${(0.9 * smooth(e / 0.08)).toFixed(3)})`;
            ctx.lineWidth = still ? 0.8 : LINE * 0.85;
            ctx.stroke();
          }
        } else {
          ctx.strokeStyle = "rgba(255,253,248,0.9)";
          ctx.lineWidth = LINE;
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  };

  // ── 9. 音 ──
  const notes: Note[] = [];
  const chord = (t: number, ns: number[], v: number, gap = 36) => ns.forEach((n, i) => notes.push({ t: t + i * gap, n, kind: "box", v }));
  notes.push({ t: CUT[0] + 10, kind: "swish", v: 0.18 });
  for (let i = 0; i < SNIPS; i++) notes.push({ t: Math.round(lerp(CUT[0], CUT[1], (i + 0.35) / SNIPS)), n: 24 + (i % 2) * 3, kind: "chip", v: 0.16 });
  for (let k = 1; k <= 8; k++) notes.push({ t: ringStart(k) + 190, n: SCALE[k - 1], kind: "box", v: 0.46 });
  notes.push({ t: GATH + 40, kind: "swish", v: 0.42 });
  notes.push({ t: GATH + 420, kind: "swish", v: 0.3 });
  notes.push({ t: RING[1] - 20, n: 12, kind: "pop", v: 0.5 });
  chord(RING[1], [0, 4, 7, 12], 0.38);
  notes.push({ t: RING[1] + 20, n: 24, kind: "bell", v: 0.2 });
  (
    [
      [5, 9, 12, 17],
      [7, 11, 14, 19],
      [9, 12, 16, 21],
    ] as const
  ).forEach((c, j) => {
    notes.push({ t: TURNS[j][0] + 30, kind: "swish", v: 0.22 });
    chord(TURNS[j][0] + 320, [...c], 0.4);
    notes.push({ t: TURNS[j][0] + 350, n: c[0] + 12, kind: "bell", v: 0.16 });
  });
  notes.push({ t: LEAP[0], n: 7, kind: "pluck", v: 0.4 });
  for (let i = 0; i < 8; i++) notes.push({ t: EIGHT[0] + i * 34, n: SCALE[i] + 12, kind: "chip", v: 0.13 });
  notes.push({ t: MEET[1] - 40, n: 19, kind: "pop", v: 0.4 });
  notes.push({ t: OPEN + 20, kind: "swish", v: 0.5 });
  chord(OPEN + 10, [0, 4, 7, 12, 16, 19, 24], 0.34, 74);
  notes.push({ t: OPEN + 30, n: 24, kind: "bell", v: 0.26 });
  notes.push({ t: OPEN + 560, kind: "swish", v: 0.34 });
  notes.push({ t: BYE[0] + 20, n: 12, kind: "pluck", v: 0.34 });
  notes.push({ t: BYE[0] + 260, n: 7, kind: "pluck", v: 0.2 });

  return {
    end: END,
    // カードの見本：8 人のしろがうつっているところ
    preview: TURNS[2][1] - 10,
    notes,
    dispose() {
      for (const c of [WC, ...SHIRO, ...EIGHTS.flat()]) {
        c.width = 0;
        c.height = 0;
      }
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= CUT[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      const T0 = ctx.getTransform();
      if (mir) ctx.transform(-1, 0, 0, 1, W, 0);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.imageSmoothingEnabled = true;

      if (t < GATH) {
        // ── 白紙 → 切る → 裏返る ──
        let kf = 0; // 裏返りはじめた輪
        while (kf < HN - 1 && t > ringStart(kf + 1)) kf++;
        if (kf < HN - 1) {
          ctx.fillStyle = env.paper;
          ctx.beginPath();
          ctx.rect(0, 0, W, H);
          for (let i = 0; i < NS && kf > 0; i++) {
            const a0 = (i + (kf - 1) / 2) * TH;
            const a1 = (i + kf / 2) * TH;
            if (i === 0) ctx.moveTo(CX + Math.cos(a0) * rk(kf) * RS, CY + Math.sin(a0) * rk(kf) * RS);
            else ctx.lineTo(CX + Math.cos(a0) * rk(kf) * RS, CY + Math.sin(a0) * rk(kf) * RS);
            ctx.lineTo(CX + Math.cos(a1) * rk(kf + 1) * RS, CY + Math.sin(a1) * rk(kf + 1) * RS);
          }
          if (kf > 0) ctx.closePath();
          ctx.fill("evenodd");
          // 切った線（外からまん中へ。5 回のチョキ）
          const sn = SNIPS * span(t, CUT[0], CUT[1]);
          const prog = Math.min(1, (Math.floor(sn) + easeInOut(sn - Math.floor(sn))) / SNIPS);
          const front = (2 / TH) * Math.asin(Math.min(1, (FAR * 0.94 * (1 - prog)) / RS)); // 切り口の、輪の番号
          const p = Math.max(kf, front);
          ctx.beginPath();
          for (let i = 0; i < NS; i++)
            for (let ch = 1; ch >= -1; ch -= 2)
              for (let k = HN; k > p - 1 && k >= 0; k--) {
                const kk = Math.max(k, p);
                const a = (i + (ch * (kk - 1)) / 2) * TH;
                const X = CX + Math.cos(a) * rk(kk) * RS;
                const Y = CY + Math.sin(a) * rk(kk) * RS;
                if (k === HN) ctx.moveTo(X, Y);
                else ctx.lineTo(X, Y);
                if (kk > k) break;
              }
          ctx.strokeStyle = inkA(0.34);
          ctx.lineWidth = Math.max(0.9, S * 0.0027);
          ctx.stroke();
          for (const T of TILES) if (T.k <= kf) sheetTile(ctx, T, t);
          if (!mini && t < CUT[1] + 70) {
            const L = Math.min(S * 0.1, 78);
            for (let j = 0; j < 4; j++) {
              const i = j * (NS / 4) + 1;
              const pt = (kk: number) => {
                const a = (i + (kk - 1) / 2) * TH;
                return [CX + Math.cos(a) * rk(kk) * RS, CY + Math.sin(a) * rk(kk) * RS] as const;
              };
              const [x, y] = pt(front);
              const [x2, y2] = pt(Math.max(0, front - 0.25));
              ctx.globalAlpha = smooth(span(t, CUT[0], CUT[0] + 70)) * (1 - span(t, CUT[1] - 30, CUT[1] + 70));
              scissors(ctx, x, y, front > 0.1 ? Math.atan2(y2 - y, x2 - x) : j * (Math.PI / 2) + Math.PI, 0.5 + 0.5 * Math.cos(sn * TAU), L, dyes[(j * 2) % 8]);
            }
            ctx.globalAlpha = 1;
          }
        } else for (const T of TILES) sheetTile(ctx, T, t);
        ctx.setTransform(T0);
        return;
      }

      const rot = rotAt(t);
      const closing = span(t, RING[0], RING[1]);
      const opening = span(t, OPEN + 480, OPEN + 1240);
      // ── 筒の横とかげ ──
      if (closing > 0.5 && opening <= 0) tube(ctx, rot, smooth((closing - 0.5) * 2) * (1 - smooth(span(t, OPEN + 300, OPEN + 480))));
      // ── もよう ──
      if (t < GEND) {
        for (const T of TILES) gathTile(ctx, T, t);
      } else if (t < OPEN) {
        drawWedge(viewAt(t), smooth(span(t, GEND, GEND + 300)), smooth(span(t, TURNS[0][0], TURNS[0][1])) * (1 - smooth(span(t, MEET[0], OPEN - 20))), t);
        mirror(ctx, rot + ROT0);
      } else drawBits(ctx, t, rot + ROT0);
      const la = smooth(span(t, GEND - 260, GEND + 120)) * (1 - smooth(span(t, OPEN, OPEN + 140)));
      const fl = Math.sin(Math.PI * span(t, OPEN - 150, OPEN + 170)) * (t < OPEN ? 1 : 0.5) + 0.5 * Math.sin(Math.PI * span(t, LEAP[1] - 40, LEAP[1] + 300));
      if (la > 0.01) lens(ctx, la, fl);

      // ── 8 人のしろ（鏡にうつる）──
      if (t > EIGHT[0] && t < MEET[1]) {
        const inn = span(t, EIGHT[0], EIGHT[1]);
        const out = easeInOut(span(t, MEET[0], MEET[1]));
        const sc = Math.max(0, back(inn)) * (1 - 0.5 * out);
        const rr = R * (lerp(0.12, 0.635, back(inn)) * (1 - out) + 0.02 * out) + R * 0.016 * Math.sin(t / 70) * (1 - out);
        const pose = Math.floor((t - EIGHT[0]) / 190) % 2;
        for (let s = 0; s < 8; s++) {
          const an = rot + ROT0 + (s * TAU) / 8;
          const T = ctx.getTransform();
          ctx.translate(CX + Math.cos(an) * rr, CY + Math.sin(an) * rr);
          ctx.rotate(an - Math.PI / 2);
          ctx.scale(sc, sc);
          ctx.drawImage(EIGHTS[(s + 5) % 8][pose], -7 * FC, -9 * FC, 14 * FC, 18 * FC);
          ctx.setTransform(T);
        }
      }

      // ── 白い輪 ──
      if (closing > 0) {
        if (closing < 1) ringParts(ctx, rot, RO * 1.6 * (1 - easeOut(closing, 2.6)), -0.5 * (1 - easeOut(closing, 2)), smooth(closing * 2.4));
        else if (opening <= 0) ring(ctx, rot, 1);
        else if (opening < 1) ringParts(ctx, rot, FAR * 1.05 * opening ** 1.9, 0.9 * opening, 1 - smooth((opening - 0.6) / 0.4));
        // はまったときの、きらっ
        const k = span(t, RING[1] - 30, RING[1] + 420);
        if (k > 0 && k < 1 && !mini) {
          ctx.beginPath();
          for (let j = 0; j < 16; j++) {
            const a = (j / 16) * TAU + TAU / 32;
            const r1 = RO * (1.04 + 0.1 * easeOut(k, 2));
            const r2 = r1 + RO * 0.07 * (1 - k);
            ctx.moveTo(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1);
            ctx.lineTo(CX + Math.cos(a) * r2, CY + Math.sin(a) * r2);
          }
          ctx.globalAlpha = 1 - k;
          ctx.strokeStyle = dyes[1];
          ctx.lineWidth = Math.max(1.4, RO * 0.014);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // ── 回っているときの、うごきの線 ──
      if (!mini)
        for (const [a, b] of TURNS) {
          const u = span(t, a + 40, b - 60);
          if (u <= 0 || u >= 1) continue;
          ctx.globalAlpha = Math.sin(Math.PI * u) * 0.7;
          ctx.strokeStyle = "rgba(92,110,170,0.85)";
          ctx.lineWidth = Math.max(1.4, RO * 0.013);
          ctx.beginPath();
          for (let j = 0; j < 4; j++) {
            const r = RO * (1.07 + 0.035 * (j % 2));
            const c = (port ? -64 : -40) * DEG + j * 90 * DEG - u * 0.9;
            ctx.moveTo(CX + Math.cos(c) * r, CY + Math.sin(c) * r);
            ctx.arc(CX, CY, r, c, c + (0.34 - 0.08 * (j % 2)) * Math.sin(Math.PI * u), false);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

      // ── しろ ──
      if (t > COME[0] && t < LEAP[1]) {
        const tk = Math.floor(t / 95) % 2;
        if (t < COME[1]) {
          const u = span(t, COME[0], COME[1]);
          const x = lerp(Math.min(-10 * CELL, HX - 40 * CELL), HX, easeOut(u, 1.5));
          shiro(ctx, tk, x, HY);
        } else if (t < LEAP[0]) {
          let k = 2;
          let dx = 0;
          let r = 0;
          let sq = 1;
          for (const [a, b] of TURNS) {
            // ためて、ぐっとおす
            const w = span(t, a - 90, a);
            const u = span(t, a, b - 100);
            if (w > 0 && u <= 0) {
              dx = -1.4 * CELL * w;
              sq = 1 - 0.08 * w;
              k = 3;
            }
            if (u > 0 && u < 1) {
              const e = Math.sin(Math.PI * u);
              dx = 2.4 * CELL * e;
              r = 0.16 * e;
              k = 3 + (Math.floor(t / 110) % 2);
            }
          }
          if (t > LEAP[0] - 110) sq = 1 - 0.16 * span(t, LEAP[0] - 110, LEAP[0] - 20);
          shiro(ctx, k, HX + dx, HY, r, 1, sq);
        } else {
          // 宙返りして、まん中へ飛びこむ
          const u = span(t, LEAP[0], LEAP[1]);
          const x = lerp(HX, CX, u);
          const y = lerp(HY, CY + 9 * CELL, u) - 4 * u * (1 - u) * RO * 0.5;
          const sc = lerp(1, 0.5, u * u);
          const T = ctx.getTransform();
          ctx.translate(x, y - 9 * CELL * sc);
          ctx.rotate(TAU * easeInOut(u));
          ctx.scale(sc, sc);
          ctx.drawImage(SHIRO[7], -9 * CELL, -9 * CELL, 18 * CELL, 18 * CELL);
          ctx.setTransform(T);
        }
      }
      // 飛びこんだときの輪
      const sp = span(t, LEAP[1] - 10, LEAP[1] + 380);
      if (sp > 0 && sp < 1) {
        ctx.globalAlpha = 0.9 * (1 - sp);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = RO * 0.03 * (1 - sp) + 0.5;
        ctx.beginPath();
        ctx.arc(CX, CY, R * (0.06 + 0.5 * easeOut(sp, 2)), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // まん中に 1 人になって、ばんざい → 下りていく
      if (t > MEET[1] - 60 && t < BYE[1]) {
        const u = span(t, MEET[1] - 60, MEET[1] + 160);
        const tk = Math.floor(t / 150) % 2;
        const foot = CY + 9 * CELL;
        if (t < BYE[0]) {
          const hop = t > MEET[1] + 160 ? Math.abs(Math.sin(((t - MEET[1] - 160) / 400) * Math.PI)) : 0;
          ctx.globalAlpha = smooth(u * 3);
          shiro(ctx, 5 + tk, CX, foot - hop * CELL * 4, 0, 0.5 + 0.5 * back(u), hop < 0.12 && u >= 1 ? 0.95 : 1);
          ctx.globalAlpha = 1;
        } else {
          const w = span(t, BYE[0], BYE[1]);
          const up = CELL * 15;
          const fall = H - foot + 22 * CELL;
          // 上がって、落ちる（放物線）
          const a = 2 * (fall + up + Math.sqrt(up * (fall + up)) * 2);
          const v = Math.sqrt(2 * a * up);
          shiro(ctx, w < 0.5 ? 5 + tk : 7, CX + RO * 0.1 * w, foot - v * w + 0.5 * a * w * w, 0.25 * w * w);
        }
      }
      ctx.setTransform(T0);
    },
  };
};
