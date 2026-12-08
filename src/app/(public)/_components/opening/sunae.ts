/*
 * おまけの演出「すなえ」：画面いっぱいの白紙に、しろが、のりの入れ物を持って、ぴょんぴょん来る。
 * 「ぎゅっ」とおすと、のりの しずくが、まん中へ ぽとっ。そこから のりの線が 8 まいの花びらの形に のびて、
 * うすく つやつや光る、大きな花の下絵になる。
 * しろは、紙のコーン（じょうご）に持ちかえて、花びらを 1 まいずつ 歩きながら、色の すなを さらさら（赤＝ド … ピンク＝高いド）。
 * すなは、のりの所にだけ くっつく。よぶんな すなは、さらさらと下へ すべり落ちていく。
 * さいごに、まん中へ 8 色の にじの すなを ぐるっと。できあがった すなえが、きらきら。
 * しろが、コーンを ラッパにして「ふーっ」とふくと、すなは 8 色の すなの川になって 右へ流れていき、紙も 風で うすく消えて、下のページが見える。
 * しろも、コーンを かさにして、ふわっと飛んでいく。
 * v0.49.0（2026-12-08 ユーザー「19 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜600：しろが、のりの入れ物を持って、左から ぴょんぴょん。630〜820：ぎゅっ
 * - 740〜960：のりの しずくが、花の まん中へ飛ぶ。960〜1200：まん中に、のりの丸が広がる
 * - 1060〜：花びらの のりの線が、1 まいずつ（60 ミリ秒おくれて）つけねから先へ のびて、中が ぬれたように光る。1900〜2240：ぴかっ
 * - 1720〜：のりの入れ物を ぽいっ。1880：コーンを持つ。2000〜2260：花の下の、赤の花びらの先へ ぴょん
 * - 2260〜：300 ミリ秒ごとに 1 色ずつ（赤＝ド … ピンク＝高いド）。花びらの上を歩きながら すなを かける
 *   （赤は 先から つけねへ、オレンジは つけねから 先へ … と、かわりばんこ。すなは、コーンから落ちて、ぱっと広がって止まる）
 * - 4790〜5210：まん中に、にじの すなを ぐるっと 1 周（外がわから 赤 … まん中が ピンクの 輪）
 * - 5210〜5710：きらきら。5230〜5500：しろが、左下へ ぴょん。5580〜5900：コーンの ラッパで「ふーっ」
 * - 5700〜6700：風が、左下から右へ。紙は、風が来た所から うすくなって消えていき（小さな 紙のかけらが 少し舞う）、
 *   すなえの すなは、8 色の すなの川になって、波をうちながら 右上へ流れていく。5900〜：しろは、コーンを かさにして、ふわっと 右上へ。7100 で終わり
 *
 * 作り：
 * - 花のまわりの絵 1 まい（MAIN：紙・のり・できあがった すな。すきまのない絵。まわりの紙は、毎こま 紙の色で ぬるだけ）。
 *   中身は「すすみ」だけで決まる（先へは 足していく。もどるときは はじめから）。
 *   いま のびている のりの線・いま かけている花びら（すなの絵を、コーンが通った所まで 切って置く）・すなの つぶだけ、毎こま描く
 * - すなの絵（SAND）は、花のまわりの大きさだけ。色ごとに 40 × 40 の すなの もよう（明るい・くらい つぶ）を作って、花びらの形に ぬっておく（ふちに かげと光）
 * - すなの つぶは、1 つずつ「コーンを出る時刻・落ちる所・止まる所」を はじめに決めておく（毎こまは、時刻の式で 置くだけ。四角を色ごとに まとめて描く）。
 *   止まった つぶは、その花びらが できあがったときに MAIN に描きこむ。のりの外に落ちた つぶは、少しして 下へ すべり落ちる
 * - さいごの風は、すなの所に こまかく決めた点を、その色の小さな四角にして、風が来た時刻から 川の線へ 寄せながら流す（紙の所は、あらい点の 小さなかけら）。
 *   残っている紙は、風の線より右だけ 1 回置いて、さかい目の 3 だんを destination-out で少しずつ消す。ぼかしの filter・shadowBlur は使わない
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、すなの もよう・つぶの場所が少し変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, hexRgb, lerp, mixHex, noise, rng, SCALE, smooth, span } from "./util";

const END = 7100;
const IN: [number, number] = [150, 600]; // しろが、のりを持って来る
const SQZ: [number, number] = [630, 820]; // ぎゅっ
const BLOB: [number, number] = [740, 960]; // のりの しずくが、まん中へ
const DISC: [number, number] = [960, 1200]; // まん中に、のりの丸
const BLOOM0 = 1060; // 花びらの のりの線（1 まいずつ）
const GAP_B = 60;
const LINE = 340; // 線が のびる長さ
const FILM = 160; // 中が ぬれて光るまで
const TOSS: [number, number] = [1720, 2160]; // のりの入れ物を ぽいっ
const CONE_IN = 1880; // コーンを持つ
const SHINE: [number, number] = [1900, 2240]; // のりが ぴかっ
const HOP0: [number, number] = [2000, 2260]; // 赤の花びらの先へ
const SAND0 = 2260; // 赤から（GAP ごとに 1 色）
const GAP = 300;
const POUR = 230; // 1 まいに すなを かける長さ
const FALL = 70; // すなが、コーンの先から紙まで
const SLIDE = 130; // 落ちた すなが、広がって止まるまで
const MID0 = SAND0 + 7 * GAP + POUR + 200; // まん中に、にじの すな
const MIDLEN = 420;
const SPARK: [number, number] = [MID0 + MIDLEN, MID0 + MIDLEN + 500]; // きらきら
const HOME: [number, number] = [MID0 + MIDLEN + 20, MID0 + MIDLEN + 290]; // しろが、左下へ
const BLOW: [number, number] = [5580, 5900]; // ふーっ
const SW: [number, number] = [5700, 6700]; // 風が、左から右へ
const LIFT = 5900; // しろが、ふわっと
const U0 = 0.05; // 花びらの上を歩く はじめと終わり（つけね 0 〜 先 1）
const U1 = 0.95;
const TAU = Math.PI * 2;
const INK = "#1f2547";
const GLUE_EDGE = "rgba(160,184,220,0.85)";
const GLUE_FILM = "rgba(204,222,246,0.55)";
const GLUE_HI = "rgba(255,255,255,0.95)";

type Ctx = CanvasRenderingContext2D;
type Rows = readonly string[];
type Pt = [number, number];

/* しろのドット絵（kazaguruma.ts などと同じ形。c・C はバンダナ、P はほっぺ） */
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
/** 0・1 歩く・2 立つ・3・4 ばんざい・5 とぶ */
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
/** easeInOut の逆（すすみ → 時間の割合） */
const unEase = (y: number) => {
  const v = clamp01(y);
  return v < 0.5 ? Math.sqrt(v / 2) : 1 - Math.sqrt(2 * (1 - v)) / 2;
};
/** 点のならびの道（閉じる） */
const toPath = (pts: ArrayLike<number>, P = new Path2D()) => {
  P.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) P.lineTo(pts[i], pts[i + 1]);
  P.closePath();
  return P;
};
/** 閉じた点のならびを、外へ e だけ広げる */
function grow(p: number[], e: number) {
  const n = p.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  const sg = area > 0 ? 1 : -1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let nx = 0;
    let ny = 0;
    for (const [a, b] of [
      [(i + n - 1) % n, i],
      [i, (i + 1) % n],
    ]) {
      const dx = p[b * 2] - p[a * 2];
      const dy = p[b * 2 + 1] - p[a * 2 + 1];
      const L = Math.hypot(dx, dy) || 1;
      nx += dy / L;
      ny -= dx / L;
    }
    const L = Math.hypot(nx, ny) || 1;
    out.push(p[i * 2] + (nx / L) * e * sg, p[i * 2 + 1] + (ny / L) * e * sg);
  }
  return out;
}

/** すなの つぶ（1 まいの花びら・まん中の分）。止まる所・落ちた所・コーンを出る時刻 … と、色ごとの はんい */
type Grains = {
  n: number;
  px: Float32Array;
  py: Float32Array;
  ix: Float32Array;
  iy: Float32Array;
  tA: Float32Array;
  sl: Float32Array;
  sz: Float32Array;
  jx: Float32Array;
  hop: Float32Array;
  dl: Float32Array;
  dr: Float32Array;
  loose: Uint8Array;
  /** [はじめ, 終わり, 色の番号] */
  runs: [number, number, number][];
  /** この分が MAIN に描きこまれる時刻 */
  tb: number;
};

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 41) * 9173 + 389);
  const tall = H >= W * 1.05;
  const font = mini ? env.font : env.pixelFont;
  // 字の書体を、先に読みこんでおく（ふつうは、もう読みこんである）
  try {
    void document.fonts?.load?.(`20px ${font}`, "ぎゅっふーっのり").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 花の形（まん中の丸と、8 まいの花びら。0 が下、時計回りに 赤 … ピンク）──
  const R = tall ? Math.min(W * 0.45, H * 0.3) : Math.min(H * 0.42, W * 0.3);
  const FX = W / 2;
  const FY = tall ? H * 0.4 : H * 0.47;
  const RC = R * 0.25; // まん中の丸
  const RB = R * 0.285; // 花びらの つけね
  const WP = R * 0.2; // 花びらの はばの半分
  const GL = Math.max(mini ? 1 : 1.6, S * 0.0105); // のりの線
  const E = GL / 2 + 0.7; // すなは、のりの線の外がわまで
  const kS = Math.max(1, S / 400);
  const ANG = Array.from({ length: 8 }, (_, k) => Math.PI / 2 + (k * TAU) / 8);
  const COS = ANG.map(Math.cos);
  const SIN = ANG.map(Math.sin);
  const C0 = 0.42; // いちばん太い所
  const hwAt = (u: number) => {
    if (u <= 0 || u >= 1) return 0;
    return u <= C0 ? Math.sqrt(1 - ((C0 - u) / C0) ** 2) : (1 - ((u - C0) / (1 - C0)) ** 2) ** 0.72;
  };
  const axial = (u: number) => RB + (R - RB) * u;
  /** 花びら k の、つけねから u（0〜1）・横へ v の点 */
  const pp = (k: number, u: number, v: number): Pt => {
    const a = axial(u);
    return [FX + COS[k] * a - SIN[k] * v, FY + SIN[k] * a + COS[k] * v];
  };
  const NS = mini ? 12 : 26;
  const US = Array.from({ length: NS + 1 }, (_, i) => (1 - Math.cos((Math.PI * i) / NS)) / 2); // はしほど こまかく
  const PET_P: Path2D[] = [];
  const PET_X: Path2D[] = [];
  const PBOX: [number, number, number, number][] = [];
  for (let k = 0; k < 8; k++) {
    const p: number[] = [];
    for (let i = 0; i <= NS; i++) p.push(...pp(k, US[i], WP * hwAt(US[i])));
    for (let i = NS - 1; i >= 1; i--) p.push(...pp(k, US[i], -WP * hwAt(US[i])));
    PET_P.push(toPath(p));
    const x = grow(p, E);
    PET_X.push(toPath(x));
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < x.length; i += 2) {
      x0 = Math.min(x0, x[i]);
      x1 = Math.max(x1, x[i]);
      y0 = Math.min(y0, x[i + 1]);
      y1 = Math.max(y1, x[i + 1]);
    }
    PBOX.push([x0 - 1, y0 - 1, x1 + 1, y1 + 1]);
  }
  const DISC_X = new Path2D();
  DISC_X.arc(FX, FY, RC + E, 0, TAU);
  const GLUE_ALL = new Path2D();
  GLUE_ALL.addPath(DISC_X);
  for (const P of PET_X) GLUE_ALL.addPath(P);
  /** 点は 花びら k の中か（e：外へ広げる） */
  const inPetal = (k: number, x: number, y: number, e = E) => {
    const dx = x - FX;
    const dy = y - FY;
    const u = (dx * COS[k] + dy * SIN[k] - RB) / (R - RB);
    const v = -dx * SIN[k] + dy * COS[k];
    return u > -0.02 && u < 1.02 && Math.abs(v) <= WP * hwAt(clamp01(u)) + e;
  };
  /** どの花びらの方向か（0〜7） */
  const petalOf = (x: number, y: number) => ((Math.round((Math.atan2(y - FY, x - FX) - Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8;

  // ── 2. コーンの通る道（すなの落ちる所）──
  const T = (k: number) => SAND0 + k * GAP;
  const passU = (k: number, e: number) => (k % 2 === 0 ? lerp(U1, U0, e) : lerp(U0, U1, e));
  const MIDR = RC * 0.48;
  const impactAt = (t: number): Pt => {
    if (t < SAND0) return pp(0, U1, 0);
    if (t >= MID0) {
      const a = ANG[7] + TAU * easeInOut(span(t, MID0, MID0 + MIDLEN));
      return [FX + Math.cos(a) * MIDR, FY + Math.sin(a) * MIDR];
    }
    const k = Math.min(7, Math.floor((t - SAND0) / GAP));
    const lt = t - T(k);
    if (lt <= POUR) return pp(k, passU(k, easeInOut(lt / POUR)), 0);
    if (k === 7) {
      const e = easeInOut(span(t, T(7) + POUR, MID0));
      const [x0, y0] = pp(7, U1, 0);
      return [lerp(x0, FX + COS[7] * MIDR, e), lerp(y0, FY + SIN[7] * MIDR, e)];
    }
    const e = easeInOut((lt - POUR) / (GAP - POUR));
    const a = axial(passU(k, 1));
    const ang = lerp(ANG[k], ANG[k + 1], e);
    return [FX + Math.cos(ang) * a, FY + Math.sin(ang) * a];
  };
  /** いま すなを かけているか */
  const pouring = (t: number) => {
    if (t >= MID0) return t < MID0 + MIDLEN;
    if (t < SAND0) return false;
    const k = Math.min(7, Math.floor((t - SAND0) / GAP));
    return t - T(k) <= POUR;
  };

  // ── 3. しろ（ドット絵）と、のりの入れ物 ──
  const cellPx = Math.max(1, Math.round(S * (mini ? 0.016 : tall ? 0.0115 : 0.0092) * dpr));
  const CELL = cellPx / dpr;
  const PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SHIRO = POSES.map((r) => bake(r, cellPx, PAL));
  const HAND: Pt = [7.8 * CELL, -6.5 * CELL]; // 右手（足の まん中から）
  const RIM: Pt = [HAND[0] + 0.8 * CELL, HAND[1] - 1.6 * CELL]; // コーンの口
  const CONE_L = 5.2 * CELL; // コーンの長さ
  const STREAM = 4.4 * CELL; // コーンの先から紙まで
  const OFF: Pt = [RIM[0], RIM[1] + CONE_L + STREAM]; // 足から、すなの落ちる所まで
  const NOZ: Pt = [HAND[0] + 0.6 * CELL, HAND[1] - 7 * CELL]; // のりの口
  // のりをかける所（G）・ふーっとする所（B）
  const G: Pt = tall ? [FX - NOZ[0], Math.min(H - 2 * CELL, FY + R + 21 * CELL)] : [Math.max(10 * CELL, FX - R - 13 * CELL), Math.min(H - 2 * CELL, FY + R * 0.7 + 6 * CELL)];
  const B: Pt = tall ? [Math.max(10 * CELL, W * 0.17), H - Math.max(3 * CELL, H * 0.055)] : [Math.max(10 * CELL, W * 0.09), H - Math.max(3 * CELL, H * 0.07)];
  const F0: Pt = [impactAt(SAND0)[0] - OFF[0], impactAt(SAND0)[1] - OFF[1]];
  // のりの入れ物（はじめに 1 まい。持つ所が まん中、口が上）
  const BOT_W = 5.6 * CELL;
  const BOT_H = 9.6 * CELL;
  const BOT_OY = 6.6 * CELL; // 持つ所から、上のはしまで
  const BOTTLE = canvas(BOT_W * dpr, BOT_H * dpr);
  {
    const x = BOTTLE.getContext("2d");
    if (x) {
      x.scale(dpr * CELL, dpr * CELL);
      x.translate(2.8, 6.6);
      x.lineJoin = "round";
      x.lineWidth = 0.34;
      x.strokeStyle = INK;
      const rr = (x0: number, y0: number, w: number, h: number, r: number) => {
        x.beginPath();
        x.moveTo(x0 + r, y0);
        x.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
        x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
        x.arcTo(x0, y0 + h, x0, y0, r);
        x.arcTo(x0, y0, x0 + w, y0, r);
        x.closePath();
      };
      // 口（オレンジ）
      x.beginPath();
      x.moveTo(-0.75, -4.4);
      x.lineTo(-0.28, -6.3);
      x.lineTo(0.28, -6.3);
      x.lineTo(0.75, -4.4);
      x.closePath();
      x.fillStyle = "#f39a2b";
      x.fill();
      x.stroke();
      rr(-1.45, -4.6, 2.9, 1.5, 0.4);
      x.fillStyle = "#f39a2b";
      x.fill();
      x.stroke();
      // 入れ物
      rr(-2.3, -3.2, 4.6, 6.4, 1.3);
      x.fillStyle = "#fffdf6";
      x.fill();
      x.stroke();
      rr(-1.75, -1.6, 3.5, 3.2, 0.5);
      x.fillStyle = "#ffe3ad";
      x.fill();
      x.fillStyle = "rgba(255,255,255,0.9)";
      x.fillRect(-1.95, -2.6, 0.5, 4.4);
      x.fillStyle = INK;
      x.font = `1.5px ${font}`;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("のり", 0, 0.1);
    }
  }

  // ── 4. 花のまわりの絵 2 まい（MAIN：紙・のり・できあがった すな。SAND：すなの絵）。まわりの紙は、毎こま 紙の色で ぬるだけ ──
  const gq = mini ? dpr : Math.min(dpr, Math.sqrt(3.4e6 / (W * H)));
  const pad = GL * 2 + 4;
  const fbx0 = Math.max(0, Math.floor((FX - R - pad) * gq));
  const fby0 = Math.max(0, Math.floor((FY - R - pad) * gq));
  const fbx1 = Math.min(Math.round(W * gq), Math.ceil((FX + R + pad) * gq));
  const fby1 = Math.min(Math.round(H * gq), Math.ceil((FY + R + pad) * gq));
  const MAIN = canvas(fbx1 - fbx0, fby1 - fby0);
  const MW = MAIN.width;
  const MH = MAIN.height;
  const m = MAIN.getContext("2d", { alpha: false });
  const SAND = canvas(MW, MH);
  // MAIN を画面に置く所（CSS の px）
  const BX = fbx0 / gq;
  const BY = fby0 / gq;
  const BW = MW / gq;
  const BH = MH / gq;
  /** SAND から切り出す四角（SAND の点。整数） */
  const subRect = (b: [number, number, number, number]): [number, number, number, number] => {
    const x0 = Math.max(0, Math.floor(b[0] * gq) - fbx0);
    const y0 = Math.max(0, Math.floor(b[1] * gq) - fby0);
    const x1 = Math.min(SAND.width, Math.ceil(b[2] * gq) - fbx0);
    const y1 = Math.min(SAND.height, Math.ceil(b[3] * gq) - fby0);
    return [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)];
  };
  const PSUB = PBOX.map(subRect);
  const CSUB = subRect([FX - RC - E - 2, FY - RC - E - 2, FX + RC + E + 2, FY + RC + E + 2]);
  // すなの もよう（色ごとに 1 まい。1 つぶ gs px）
  const gs = Math.max(1, Math.round(S / 420));
  const tile = (col: string, sd: number) => {
    const n = 40;
    const Tc = canvas(n * gs, n * gs);
    const small = canvas(n, n);
    const sx = small.getContext("2d");
    const tx = Tc.getContext("2d");
    if (sx && tx) {
      const img = sx.createImageData(n, n);
      const [r, g, b] = hexRgb(col);
      const [ir, ig, ib] = hexRgb(INK);
      const rr = rng(sd * 7919 + 17);
      for (let i = 0; i < n * n; i++) {
        const q = rr();
        let to: [number, number, number] = [1, 1, 1];
        let a = rr() * 0.1;
        if (q < 0.07) {
          to = [ir, ig, ib];
          a = 0.42;
        } else if (q < 0.22) {
          to = [ir, ig, ib];
          a = 0.16;
        } else if (q < 0.38) a = 0.3;
        else if (q < 0.42) a = 0.62;
        img.data[i * 4] = Math.round(lerp(r, to[0], a) * 255);
        img.data[i * 4 + 1] = Math.round(lerp(g, to[1], a) * 255);
        img.data[i * 4 + 2] = Math.round(lerp(b, to[2], a) * 255);
        img.data[i * 4 + 3] = 255;
      }
      sx.putImageData(img, 0, 0);
      tx.imageSmoothingEnabled = false;
      tx.drawImage(small, 0, 0, n * gs, n * gs);
    }
    small.width = small.height = 0;
    return Tc;
  };
  {
    const TILES = dyes.map((d, k) => tile(d, k * 31 + env.seed));
    const x = SAND.getContext("2d");
    if (x) {
      x.setTransform(gq, 0, 0, gq, -fbx0, -fby0);
      x.imageSmoothingEnabled = false;
      x.lineJoin = "round";
      /** すなの山の かげと光（ふちの右下が くらく、左上が明るい・まん中が少し明るい） */
      const shade = (P: Path2D, cx: number, cy: number, r: number) => {
        x.save();
        x.clip(P);
        x.translate(0.9 * kS, 1.3 * kS);
        x.strokeStyle = "rgba(31,37,71,0.3)";
        x.lineWidth = 2.6 * kS;
        x.stroke(P);
        x.translate(-1.8 * kS, -2.5 * kS);
        x.strokeStyle = "rgba(255,255,255,0.5)";
        x.lineWidth = 1.8 * kS;
        x.stroke(P);
        x.restore();
        x.save();
        x.clip(P);
        const g = x.createRadialGradient(cx - r * 0.25, cy - r * 0.3, 0, cx, cy, r * 1.1);
        g.addColorStop(0, "rgba(255,255,255,0.16)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g;
        x.fillRect(cx - r * 1.2, cy - r * 1.2, r * 2.4, r * 2.4);
        x.restore();
      };
      for (let k = 0; k < 8; k++) {
        const pat = x.createPattern(TILES[k], "repeat");
        if (pat) {
          x.fillStyle = pat;
          x.fill(PET_X[k]);
        }
        const [cx, cy] = pp(k, 0.45, 0);
        shade(PET_X[k], cx, cy, (R - RB) * 0.55);
      }
      // まん中：外がわから 赤 … まん中が ピンクの 輪
      for (let j = 0; j < 8; j++) {
        const r0 = (RC + E) * (1 - j / 8);
        const r1 = (RC + E) * (1 - (j + 1) / 8);
        const P = new Path2D();
        P.arc(FX, FY, r0, 0, TAU);
        if (r1 > 0.3) {
          P.moveTo(FX + r1, FY);
          P.arc(FX, FY, r1, 0, TAU, true);
        }
        const pat = x.createPattern(TILES[j], "repeat");
        if (pat) {
          x.fillStyle = pat;
          x.fill(P);
        }
      }
      shade(DISC_X, FX, FY, RC);
    }
    for (const c of TILES) c.width = c.height = 0;
  }

  // ── 5. すなの つぶ ──
  const SH = dyes.map((d) => [mixHex(d, "#ffffff", 0.42), d, mixHex(d, INK, 0.32)]).flat(); // 色の番号 k*3+こさ
  const NST = mini ? 46 : Math.round(220 * Math.min(1.8, kS));
  const NLO = mini ? 0 : 34;
  const NMID = mini ? 60 : Math.round(280 * Math.min(1.8, kS));
  const GRAV = (2 * (H + 10 - (FY - R))) / 1100 ** 2; // のりの外の すなが、下へ すべる（1.1 秒で 下のはしまで）
  type G0 = { px: number; py: number; tA: number; ix: number; iy: number; sl: number; sz: number; jx: number; hop: number; dl: number; dr: number; loose: number; c: number };
  const finish = (list: G0[], tb: number): Grains => {
    list.sort((a, b) => a.loose - b.loose || a.c - b.c);
    const n = list.length;
    const f = (k: keyof G0) => Float32Array.from(list, (g) => g[k]);
    const runs: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const last = runs[runs.length - 1];
      if (last && last[2] === list[i].c && list[i].loose === list[last[0]].loose) last[1] = i + 1;
      else runs.push([i, i + 1, list[i].c]);
    }
    return { n, px: f("px"), py: f("py"), ix: f("ix"), iy: f("iy"), tA: f("tA"), sl: f("sl"), sz: f("sz"), jx: f("jx"), hop: f("hop"), dl: f("dl"), dr: f("dr"), loose: Uint8Array.from(list, (g) => g.loose), runs, tb };
  };
  const grain = (px: number, py: number, tA: number, c: number, loose: number): G0 => {
    const [ix, iy] = impactAt(tA);
    const d = Math.hypot(px - ix, py - iy);
    return {
      px,
      py,
      tA,
      ix,
      iy,
      sl: SLIDE * (0.55 + 0.65 * Math.min(1, d / (WP * 1.3))),
      sz: (1 + R0() * 1.2) * gs,
      jx: (R0() - 0.5) * CELL * 0.9,
      hop: (0.4 + R0() * 1.4) * CELL,
      dl: 90 + R0() * 220,
      dr: (R0() - 0.5) * 0.04,
      loose,
      c,
    };
  };
  const shadeOf = () => {
    const q = R0();
    return q < 0.25 ? 0 : q < 0.82 ? 1 : 2;
  };
  const GR: Grains[] = [];
  for (let k = 0; k < 8; k++) {
    const list: G0[] = [];
    const tAt = (u: number) => Math.min(T(k) + POUR - 4, Math.max(T(k), T(k) + POUR * unEase(k % 2 === 0 ? (U1 - u) / (U1 - U0) : (u - U0) / (U1 - U0)) - 15 + (R0() - 0.5) * 50));
    for (let i = 0; i < NST + NLO; i++) {
      const loose = i >= NST ? 1 : 0;
      let u = R0();
      if (!loose) for (let tries = 0; tries < 6 && R0() > hwAt(u); tries++) u = R0();
      else u = 0.12 + 0.83 * u;
      const hw = WP * hwAt(u);
      const v = loose ? (R0() < 0.5 ? -1 : 1) * (hw + E + 1.5 + R0() * WP * 0.5) : (R0() * 2 - 1) * (hw + E * 0.5);
      const [px, py] = pp(k, u, v);
      list.push(grain(px, py, tAt(u), k * 3 + shadeOf(), loose));
    }
    GR.push(finish(list, T(k) + POUR + FALL + SLIDE * 1.25 + 12));
  }
  {
    const list: G0[] = [];
    for (let i = 0; i < NMID; i++) {
      const r = (RC + E * 0.5) * Math.sqrt(R0());
      const a = TAU * R0();
      const px = FX + Math.cos(a) * r;
      const py = FY + Math.sin(a) * r;
      const rel = (((a - ANG[7]) % TAU) + TAU) % TAU;
      const tA = Math.min(MID0 + MIDLEN - 4, Math.max(MID0, MID0 + MIDLEN * unEase(rel / TAU) - 15 + (R0() - 0.5) * 50));
      const ring = Math.min(7, Math.floor((1 - r / (RC + E)) * 8));
      list.push(grain(px, py, tA, ring * 3 + shadeOf(), 0));
    }
    GR.push(finish(list, MID0 + MIDLEN + FALL + SLIDE * 1.25 + 12));
  }

  // ── 6. MAIN に描きこむ順（のりの丸・花びらの のり・すな）──
  /** のりの線（太い線と、少しずらした細い光） */
  const glueStroke = (c: Ctx, P: Path2D) => {
    c.lineJoin = "round";
    c.lineCap = "round";
    c.strokeStyle = GLUE_EDGE;
    c.lineWidth = GL;
    c.stroke(P);
    c.save();
    c.translate(-GL * 0.16, -GL * 0.2);
    c.strokeStyle = GLUE_HI;
    c.lineWidth = GL * 0.34;
    c.stroke(P);
    c.restore();
  };
  /** 花びらの中の光（左上がわに、細い光の すじと 点） */
  const HI_SIDE = ANG.map((a) => (Math.sin(a) - Math.cos(a) > 0 ? 1 : -1));
  const filmHi = (c: Ctx, k: number) => {
    c.beginPath();
    for (let i = 0; i <= 8; i++) {
      const u = lerp(0.2, 0.62, i / 8);
      const [x, y] = pp(k, u, HI_SIDE[k] * WP * hwAt(u) * 0.52);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.lineCap = "round";
    c.strokeStyle = "rgba(255,255,255,0.75)";
    c.lineWidth = Math.max(1, WP * 0.14);
    c.stroke();
    const [dx, dy] = pp(k, 0.76, HI_SIDE[k] * WP * hwAt(0.76) * 0.35);
    c.fillStyle = "rgba(255,255,255,0.85)";
    c.beginPath();
    c.arc(dx, dy, Math.max(0.8, WP * 0.07), 0, TAU);
    c.fill();
  };
  const gluePetal = (c: Ctx, k: number, film: number) => {
    if (film > 0.01) {
      c.globalAlpha = film;
      c.fillStyle = GLUE_FILM;
      c.fill(PET_P[k]);
      filmHi(c, k);
      c.globalAlpha = 1;
    }
    glueStroke(c, PET_P[k]);
  };
  const glueDisc = (c: Ctx, r: number) => {
    if (r < 0.5) return;
    c.beginPath();
    c.arc(FX, FY, r, 0, TAU);
    c.fillStyle = GLUE_FILM;
    c.fill();
    const P = new Path2D();
    P.arc(FX, FY, r, 0, TAU);
    glueStroke(c, P);
    c.beginPath();
    c.arc(FX, FY, r * 0.62, -2.5, -1.5);
    c.strokeStyle = "rgba(255,255,255,0.8)";
    c.lineWidth = Math.max(1, r * 0.1);
    c.stroke();
  };
  const GSTART = (k: number) => BLOOM0 + k * GAP_B;
  const GDONE = (k: number) => GSTART(k) + LINE + FILM;
  /** すなを描きこむ（花びら k・8 はまん中）。止まった つぶも */
  const sandInto = (c: Ctx, k: number) => {
    const [sx, sy, sw, sh] = k < 8 ? PSUB[k] : CSUB;
    c.save();
    c.clip(k < 8 ? PET_X[k] : DISC_X);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(SAND, sx, sy, sw, sh, sx, sy, sw, sh);
    c.restore();
    c.save();
    const g = GR[k];
    for (const [a, b, col] of g.runs) {
      if (g.loose[a]) continue;
      c.fillStyle = SH[col];
      for (let i = a; i < b; i++) c.fillRect(g.px[i] - g.sz[i] / 2, g.py[i] - g.sz[i] / 2, g.sz[i], g.sz[i]);
    }
    c.restore();
  };
  type Ev = { t: number; f: (c: Ctx) => void };
  const EVS: Ev[] = [{ t: DISC[1], f: (c) => glueDisc(c, RC) }];
  for (let k = 0; k < 8; k++) EVS.push({ t: GDONE(k), f: (c) => gluePetal(c, k, 1) });
  for (let k = 0; k <= 8; k++) EVS.push({ t: GR[k].tb, f: (c) => sandInto(c, k) });
  EVS.sort((a, b) => a.t - b.t);
  let done = -1;
  const reach = (t: number) => {
    if (!m) return;
    let n = 0;
    while (n < EVS.length && EVS[n].t <= t) n++;
    if (done < 0 || done > n) {
      m.setTransform(1, 0, 0, 1, 0, 0);
      m.globalAlpha = 1;
      m.globalCompositeOperation = "source-over";
      m.fillStyle = env.paper;
      m.fillRect(0, 0, MW, MH);
      done = 0;
    }
    for (; done < n; done++) {
      m.save();
      m.setTransform(gq, 0, 0, gq, -fbx0, -fby0);
      EVS[done].f(m);
      m.restore();
    }
  };

  // ── 7. いま かけている所（すなの絵を、コーンが通った所まで切る）──
  /** 花びら k の、すなの来た所の形（ぎざぎざの さかい目） */
  const frontPath = (k: number, t: number) => {
    const e = easeInOut(span(t, T(k) + FALL * 0.6, T(k) + POUR + FALL + 40));
    const dir = k % 2 === 0 ? -1 : 1;
    const f = dir > 0 ? lerp(U0 - 0.14, U1 + 0.3, e) : lerp(U1 + 0.14, U0 - 0.3, e);
    const back = dir > 0 ? -0.6 : 1.6;
    const P = new Path2D();
    let p = pp(k, back, -WP * 1.7);
    P.moveTo(p[0], p[1]);
    p = pp(k, back, WP * 1.7);
    P.lineTo(p[0], p[1]);
    for (let i = 0; i <= 10; i++) {
      const v = lerp(1.7, -1.7, i / 10) * WP;
      const jag = 0.07 * (noise((v / WP) * 1.7 + k * 3.1, 5.5 + k) - 0.5) + 0.03 * Math.sin((v / WP) * 6 + k);
      p = pp(k, f + dir * jag, v);
      P.lineTo(p[0], p[1]);
    }
    P.closePath();
    return P;
  };
  const sectorPath = (t: number) => {
    const e = easeInOut(span(t, MID0 + FALL * 0.6, MID0 + MIDLEN + FALL + 40));
    const P = new Path2D();
    P.moveTo(FX, FY);
    P.arc(FX, FY, RC + E + 2, ANG[7] - 0.35, ANG[7] - 0.35 + (TAU + 0.36) * e);
    P.closePath();
    return P;
  };
  /** すなの つぶを描く（air：コーンから落ちている つぶ。ほかは 紙の上の つぶ） */
  const drawGrains = (ctx: Ctx, g: Grains, t: number, air: boolean, onlyLoose: boolean) => {
    for (const [a, b, col] of g.runs) {
      if (onlyLoose && !g.loose[a]) continue;
      ctx.fillStyle = SH[col];
      for (let i = a; i < b; i++) {
        const t0 = g.tA[i];
        if (t < t0) continue;
        const sz = g.sz[i];
        let x: number;
        let y: number;
        const tl = t0 + FALL;
        if (t < tl) {
          if (!air) continue;
          const q = (t - t0) / FALL;
          x = g.ix[i] + g.jx[i] * (0.4 + 0.6 * q);
          y = g.iy[i] - STREAM * (1 - q * q);
        } else {
          if (air) continue;
          const q = (t - tl) / g.sl[i];
          if (q < 1) {
            const e = easeOut(q, 2.2);
            x = lerp(g.ix[i] + g.jx[i], g.px[i], e);
            y = lerp(g.iy[i], g.py[i], e) - Math.sin(Math.PI * e) * g.hop[i];
          } else {
            x = g.px[i];
            y = g.py[i];
            if (g.loose[i]) {
              const tau = t - tl - g.sl[i] - g.dl[i];
              if (tau > 0) {
                y += 0.5 * GRAV * tau * tau;
                x += g.dr[i] * tau;
                if (y > H + 6) continue;
              }
            } else if (onlyLoose) continue;
          }
        }
        ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      }
    }
  };

  // ── 8. きらきら・さいごの風 ──
  const NGL = mini ? 8 : 26;
  const GLINTS: [number, number, number][] = [];
  for (let i = 0; i < NGL; i++) {
    const k = Math.floor(R0() * 9);
    let x: number;
    let y: number;
    if (k === 8) {
      const a = TAU * R0();
      const r = RC * Math.sqrt(R0());
      x = FX + Math.cos(a) * r;
      y = FY + Math.sin(a) * r;
    } else {
      const u = 0.15 + 0.7 * R0();
      [x, y] = pp(k, u, (R0() * 2 - 1) * WP * hwAt(u) * 0.8);
    }
    GLINTS.push([x, y, SPARK[0] + 40 + (i / NGL) * (SPARK[1] - SPARK[0] - 300) + R0() * 60]);
  }
  // 風の さかい目：左下から。x = b(t) + shape(y)（b は だんだん速く）
  const TILT = W * 0.22;
  const WAVE = S * 0.07;
  const shapeY = (y: number) => TILT * (y / H - 0.5) + WAVE * (Math.sin((y / H) * 5.2 + env.seed) * 0.6 + (noise(y / (S * 0.2), 3.3) - 0.5) * 0.8);
  const XA = -TILT / 2 - WAVE - 12;
  const XB = W + TILT / 2 + WAVE + 12;
  const frontB = (t: number) => XA + (XB - XA) * span(t, SW[0], SW[1]) ** 1.6;
  const departAt = (x: number, y: number) => SW[0] + (SW[1] - SW[0]) * clamp01((x - shapeY(y) - XA) / (XB - XA)) ** (1 / 1.6);
  const EDGE = S * 0.03; // 紙の さかい目の、うすくなる 1 だんの はば
  /** 風の線より右の形（道に足す） */
  const edgeTo = (c: Ctx, b: number) => {
    const n = 28;
    for (let i = 0; i <= n; i++) {
      const y = (i / n) * (H + 4) - 2;
      const x = b + shapeY(y);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.lineTo(W + 20, H + 2);
    c.lineTo(W + 20, -2);
    c.closePath();
  };
  // 風で飛ぶ つぶ。すなは こまかく、川のように 右上へ流れる（花の上下の ならびのまま、細い帯に）。
  // 紙は あらい四角で、その場で 少しただよって 小さくなって消える。色ごとに まとめる
  const PCOL = [...SH, mixHex(env.paper, "#ffffff", 0.5), mixHex(env.paper, INK, 0.1)];
  const SLOPE = tall ? 0.6 : 0.3; // 川の かたむき
  const RIVER = S * 0.06; // 川の 波
  const BP: { x: number; y: number; td: number; c: number; s: number; vx: number; ax: number; o: number; ph: number; life: number }[] = [];
  {
    const kx = Math.max(300, W) / 400;
    const ky = H / 800;
    const sps = mini ? S / 18 : S / (tall ? 88 : 100);
    for (let y = FY - R - E; y < FY + R + E; y += sps)
      for (let x = FX - R - E; x < FX + R + E; x += sps) {
        const px = x + (R0() - 0.5) * sps * 0.8;
        const py = y + (R0() - 0.5) * sps * 0.8;
        const d = Math.hypot(px - FX, py - FY);
        let col = -1;
        if (d <= RC + E) col = Math.min(7, Math.floor((1 - d / (RC + E)) * 8));
        else {
          const k = petalOf(px, py);
          if (inPetal(k, px, py)) col = k;
        }
        if (col < 0) continue;
        const td = departAt(px, py) + R0() * 50;
        const o = ((py - FY) / (R + E)) * S * 0.075 + ((px - FX) / (R + E)) * S * 0.015;
        BP.push({ x: px, y: py, td, c: col * 3 + shadeOf(), s: sps * (0.6 + 0.3 * R0()), vx: (0.03 + 0.05 * R0()) * kx, ax: (0.0009 + 0.0007 * R0()) * kx, o, ph: TAU * R0(), life: Math.max(60, END - 30 - td) });
      }
    const spp = mini ? S / 7 : S / 20;
    for (let y = spp / 2; y < H; y += spp)
      for (let x = spp / 2; x < W; x += spp) {
        if (R0() < 0.45) continue;
        const px = x + (R0() - 0.5) * spp * 0.9;
        const py = y + (R0() - 0.5) * spp * 0.9;
        const d = Math.hypot(px - FX, py - FY);
        if (d <= RC + E * 2 || (d < R + E * 2 && inPetal(petalOf(px, py), px, py, E * 2))) continue;
        const td = departAt(px, py) - 30 + R0() * 60;
        BP.push({ x: px, y: py, td, c: R0() < 0.6 ? 24 : 25, s: Math.max(1.5, S * (0.007 + 0.006 * R0())), vx: (0.06 + 0.1 * R0()) * kx, ax: 0, o: (0.02 + 0.06 * R0()) * ky, ph: 0, life: Math.max(60, Math.min(320 + 220 * R0(), END - 30 - td)) });
      }
    BP.sort((a, b) => a.c - b.c);
  }
  const BPN = BP.length;
  const bx = Float32Array.from(BP, (p) => p.x);
  const by = Float32Array.from(BP, (p) => p.y);
  const btd = Float32Array.from(BP, (p) => p.td);
  const bs = Float32Array.from(BP, (p) => p.s);
  const bvx = Float32Array.from(BP, (p) => p.vx);
  const bax = Float32Array.from(BP, (p) => p.ax);
  const bo = Float32Array.from(BP, (p) => p.o);
  const bph = Float32Array.from(BP, (p) => p.ph);
  const blife = Float32Array.from(BP, (p) => p.life);
  const BRUN: [number, number, number][] = [];
  for (let i = 0; i < BPN; i++) {
    const last = BRUN[BRUN.length - 1];
    if (last && last[2] === BP[i].c) last[1] = i + 1;
    else BRUN.push([i, i + 1, BP[i].c]);
  }
  BP.length = 0;

  // ── 9. 音 ──
  const notes: Note[] = [];
  for (let i = 0; i < 3; i++) notes.push({ t: IN[0] + 60 + i * 150, n: 7 + i * 2, kind: "pluck", v: 0.18 });
  notes.push({ t: SQZ[0] + 40, n: -5, kind: "pop", v: 0.4 });
  notes.push({ t: BLOB[0] + 20, kind: "swish", v: 0.12 });
  notes.push({ t: BLOB[1], n: 7, kind: "pop", v: 0.45 });
  for (let k = 0; k < 8; k++) notes.push({ t: GSTART(k) + 30, n: SCALE[k] + 12, kind: "chip", v: 0.1 });
  notes.push({ t: SHINE[0] + 120, n: 24, kind: "bell", v: 0.24 });
  notes.push({ t: TOSS[0] + 20, kind: "swish", v: 0.2 });
  notes.push({ t: CONE_IN, n: 19, kind: "pop", v: 0.3 });
  for (let k = 0; k < 8; k++) {
    notes.push({ t: T(k) + 20, n: SCALE[k], kind: "box", v: 0.46 });
    notes.push({ t: T(k) + 40, kind: "swish", v: 0.07 });
  }
  [0, 4, 7, 12, 16].forEach((n, i) => notes.push({ t: MID0 + 20 + i * 90, n: n + 12, kind: "box", v: 0.3 }));
  notes.push({ t: SPARK[0] + 60, n: 24, kind: "bell", v: 0.3 });
  notes.push({ t: SPARK[0] + 200, n: 31, kind: "chip", v: 0.1 });
  notes.push({ t: BLOW[0] + 30, kind: "swish", v: 0.4 });
  notes.push({ t: SW[0] + 220, kind: "swish", v: 0.32 });
  [12, 16, 19, 24].forEach((n, i) => notes.push({ t: SW[0] + 520 + i * 80, n, kind: "box", v: 0.26 }));

  // ── 10. しろ・コーン・字 ──
  const shiro = (ctx: Ctx, k: number, x: number, y: number, rot = 0, sq = 1) => {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sq !== 1) ctx.scale(2 - sq, sq);
    ctx.drawImage(SHIRO[k], -9 * CELL, -19 * CELL, 18 * CELL, 19 * CELL);
    ctx.restore();
  };
  /** 紙のコーン（口のまん中 (x, y)・先は下へ CONE_L。rot で回す）。col：すなの色（-1 なし・8 にじ） */
  const cone = (ctx: Ctx, x: number, y: number, rot: number, col: number, sc = 1) => {
    if (sc <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc * CELL, sc * CELL);
    ctx.lineJoin = "round";
    ctx.lineWidth = 0.34;
    ctx.strokeStyle = INK;
    // うしろの口
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.6, 0.95, 0, Math.PI, TAU);
    ctx.fillStyle = "#e9e6dc";
    ctx.fill();
    // すな
    if (col >= 0) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0.05, 2.25, 0.72, 0, 0, TAU);
      ctx.clip();
      if (col < 8) {
        ctx.fillStyle = dyes[col];
        ctx.fillRect(-2.4, -1, 4.8, 2);
        ctx.fillStyle = SH[col * 3];
        ctx.fillRect(-1.6, -0.6, 2, 0.4);
      } else
        for (let j = 0; j < 8; j++) {
          ctx.fillStyle = dyes[j];
          ctx.fillRect(-2.4 + j * 0.6, -1, 0.62, 2);
        }
      ctx.restore();
    }
    // 紙（三角）
    ctx.beginPath();
    ctx.moveTo(-2.6, 0);
    ctx.quadraticCurveTo(-1.2, 2.6, 0, 5.2);
    ctx.quadraticCurveTo(1.2, 2.6, 2.6, 0);
    ctx.ellipse(0, 0, 2.6, 0.95, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = "#fffdf7";
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.9, 0.9);
    ctx.quadraticCurveTo(-0.4, 3, 0, 5.2);
    ctx.strokeStyle = "rgba(31,37,71,0.35)";
    ctx.lineWidth = 0.22;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.6, 0.95, 0, 0, TAU);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.3;
    ctx.stroke();
    ctx.restore();
  };
  /** 字（白いふちどり。まん中 x・下 y） */
  const label = (ctx: Ctx, s: string, x: number, y: number, px: number, al: number, sc = 1) => {
    if (al <= 0.01 || mini) return;
    ctx.save();
    ctx.globalAlpha = al;
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.font = `${Math.round(px)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2, px * 0.28);
    ctx.strokeText(s, 0, 0);
    ctx.fillStyle = INK;
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  const LPX = Math.max(12, Math.min(S * 0.055, CELL * 4.4));
  /** しろの足の所・かっこう・持っている物（prop：0 なし・1 のり・2 コーン・3 ラッパ・4 かさ） */
  const at = (t: number): { x: number; y: number; pose: number; rot: number; sq: number; prop: number } => {
    const walk = Math.floor(t / 110) % 2;
    if (t < IN[1]) {
      const u = span(t, IN[0], IN[1]);
      const h = Math.abs(Math.sin(Math.PI * u * 3));
      return { x: lerp(-11 * CELL, G[0], easeOut(u, 1.4)), y: G[1] - h * 3 * CELL, pose: h > 0.25 ? 5 : 2, rot: 0, sq: 1, prop: 1 };
    }
    if (t < HOP0[0]) {
      const sq = 1 - 0.07 * Math.sin(Math.PI * span(t, SQZ[0], SQZ[1]));
      const cheer = t > BLOOM0 + 200 && t < TOSS[0] ? Math.abs(Math.sin((t - BLOOM0) / 110)) * 0.8 * CELL : 0;
      const pose = t > TOSS[0] - 40 && t < TOSS[0] + 160 ? 3 : 2;
      return { x: G[0], y: G[1] - cheer, pose, rot: 0, sq, prop: t < TOSS[0] ? 1 : t >= CONE_IN ? 2 : 0 };
    }
    if (t < SAND0) {
      const u = easeInOut(span(t, HOP0[0], HOP0[1]));
      return { x: lerp(G[0], F0[0], u), y: lerp(G[1], F0[1], u) - Math.sin(Math.PI * u) * 7 * CELL, pose: 5, rot: 0, sq: 1, prop: 2 };
    }
    if (t < HOME[0]) {
      const [ix, iy] = impactAt(t);
      let lift: number;
      let pose = walk;
      if (!pouring(t) && t < MID0) {
        const k = Math.min(7, Math.floor((t - SAND0) / GAP));
        const e = k === 7 ? span(t, T(7) + POUR, MID0) : span(t - T(k), POUR, GAP);
        lift = Math.sin(Math.PI * e) * (k === 7 ? 6 : 3.2) * CELL;
        pose = 5;
      } else lift = Math.abs(Math.sin(t / 55)) * 0.7 * CELL;
      return { x: ix - OFF[0], y: iy - OFF[1] - lift, pose, rot: 0, sq: 1, prop: 2 };
    }
    if (t < HOME[1]) {
      const [ix, iy] = impactAt(MID0 + MIDLEN);
      const u = easeInOut(span(t, HOME[0], HOME[1]));
      return { x: lerp(ix - OFF[0], B[0], u), y: lerp(iy - OFF[1], B[1], u) - Math.sin(Math.PI * u) * 9 * CELL, pose: 5, rot: 0, sq: 1, prop: 2 };
    }
    if (t < BLOW[0]) return { x: B[0], y: B[1] - Math.abs(Math.sin((t - HOME[1]) / 70)) * CELL, pose: 3 + walk, rot: 0, sq: 1, prop: 2 };
    if (t < LIFT) return { x: B[0], y: B[1], pose: 2, rot: 0, sq: 1 + 0.03 * Math.sin((t - BLOW[0]) / 40), prop: 3 };
    const tau = t - LIFT;
    const kx = Math.max(300, W) / 400;
    return {
      x: B[0] + (0.12 * tau + 0.5 * 0.0006 * tau * tau) * kx,
      y: B[1] - (0.12 * tau + 0.5 * 0.0005 * tau * tau) * (H / 800) * (tall ? 1.3 : 1),
      pose: 3 + (Math.floor(t / 150) % 2),
      rot: Math.sin(tau / 170) * 0.14,
      sq: 1,
      prop: 4,
    };
  };
  /** コーン（いま持っている）の色 */
  const coneCol = (t: number) => {
    if (t < SAND0) return 0;
    if (t >= MID0 - 120) return t < MID0 + MIDLEN ? 8 : -1;
    const k = Math.min(7, Math.floor((t - SAND0) / GAP));
    return t - T(k) > POUR + (GAP - POUR) / 2 && k < 7 ? k + 1 : k;
  };

  // 裏の絵を、ここで本当に描き終えておく（ブラウザは、使うときまで描くのを のばすことがある）。字も 1 回 描いておく（はじめて描く字は重い）
  reach(0);
  for (const c of [MAIN, SAND, BOTTLE, ...SHIRO]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  if (!mini) {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      x.font = `${Math.round(LPX)}px ${font}`;
      for (const s of ["ぎゅっ", "ふーっ"]) {
        x.strokeText(s, 0, 6);
        x.fillText(s, 0, 6);
      }
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = tc.height = 0;
  }

  return {
    end: END,
    // カードの見本：できあがった すなえ（まん中は にじ）と、ばんざいする しろ
    preview: HOME[1] + 60,
    notes,
    dispose() {
      for (const c of [MAIN, SAND, BOTTLE, ...SHIRO]) {
        c.width = 0;
        c.height = 0;
      }
      done = -1;
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= IN[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      // 線の はし・つなぎ目は、いつも まるく（前のこまの ようすを 引きつがない）
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      reach(t);

      // ── 紙（風が来たら、風の線より右だけ。さかい目は 3 だんで うすく）──
      if (t < SW[0]) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        if (t >= DISC[1]) ctx.drawImage(MAIN, BX, BY, BW, BH);
      } else {
        const b = frontB(t);
        if (b < XB + EDGE * 3) {
          // 紙は 1 回だけ置いて（風の線の 3 だん左まで）、さかい目の 3 だんを、少しずつ 消す（形を ぬるだけなので 軽い）
          ctx.save();
          ctx.beginPath();
          edgeTo(ctx, b - 3 * EDGE);
          ctx.clip();
          ctx.fillStyle = env.paper;
          ctx.fillRect(0, 0, W, H);
          ctx.drawImage(MAIN, BX, BY, BW, BH);
          ctx.restore();
          ctx.save();
          ctx.globalCompositeOperation = "destination-out";
          ctx.fillStyle = "#000000"; // 消す強さは globalAlpha だけで決める（前のこまの色を引きつがない）
          for (let j = 3; j >= 1; j--) {
            ctx.beginPath();
            edgeTo(ctx, b - j * EDGE);
            edgeTo(ctx, b - (j - 1) * EDGE);
            ctx.globalAlpha = j * 0.27; // 風の線に近いほど よく消す（残るのは 0.73・0.46・0.19）
            ctx.fill("evenodd");
          }
          ctx.restore();
        }
      }

      if (t < SW[0]) {
        // ── のり ──
        if (t > BLOB[0] && t < BLOB[1] + 160) {
          // のりの しずく（入れ物の口から、まん中へ。うしろに 細い のりの糸）
          const u = span(t, BLOB[0], BLOB[1]);
          const u0 = span(t, BLOB[0] + 70, BLOB[1] + 160);
          const at = (q: number): Pt => [lerp(G[0] + NOZ[0], FX, q), lerp(G[1] + NOZ[1], FY, q) - Math.sin(Math.PI * q) * S * 0.12];
          if (u - u0 > 0.01) {
            ctx.beginPath();
            for (let i = 0; i <= 10; i++) {
              const [x, y] = at(lerp(u0, u, i / 10));
              if (i) ctx.lineTo(x, y);
              else ctx.moveTo(x, y);
            }
            ctx.strokeStyle = GLUE_EDGE;
            ctx.lineWidth = GL * 0.55;
            ctx.lineCap = "round";
            ctx.stroke();
          }
          if (t < BLOB[1]) {
            const [x, y] = at(u);
            const r = GL * 1.5;
            ctx.fillStyle = GLUE_EDGE;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
            ctx.fillStyle = GLUE_HI;
            ctx.beginPath();
            ctx.arc(x - r * 0.3, y - r * 0.35, r * 0.38, 0, TAU);
            ctx.fill();
          }
        }
        if (t >= DISC[0] && t < DISC[1]) {
          const u = span(t, DISC[0], DISC[1]);
          glueDisc(ctx, RC * easeOut(u, 2.6) * (1 + 0.08 * Math.sin(u * 9) * (1 - u)));
          // ぽとっと落ちた所の 輪
          ctx.strokeStyle = `rgba(160,184,220,${(0.7 * (1 - u)).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, GL * 0.6);
          ctx.beginPath();
          ctx.arc(FX, FY, RC * (0.5 + 1.1 * easeOut(u, 2)), 0, TAU);
          ctx.stroke();
        }
        for (let k = 0; k < 8; k++) {
          const s0 = GSTART(k);
          if (t < s0 || t >= GDONE(k)) continue;
          const p = easeInOut(span(t, s0, s0 + LINE));
          const film = smooth(span(t, s0 + LINE - 40, s0 + LINE + FILM));
          if (p >= 1) gluePetal(ctx, k, film);
          else {
            // 線が、つけねから 先へ（両がわ）
            let j = 0;
            while (j < NS && US[j + 1] <= p) j++;
            const tipAt = (sg: number): Pt => pp(k, p, sg * WP * hwAt(p));
            const P = new Path2D();
            const a = tipAt(-1);
            P.moveTo(a[0], a[1]);
            for (let i = j; i >= 0; i--) {
              const q = pp(k, US[i], -WP * hwAt(US[i]));
              P.lineTo(q[0], q[1]);
            }
            for (let i = 1; i <= j; i++) {
              const q = pp(k, US[i], WP * hwAt(US[i]));
              P.lineTo(q[0], q[1]);
            }
            const b = tipAt(1);
            P.lineTo(b[0], b[1]);
            glueStroke(ctx, P);
            // 線の先の、のりの玉
            ctx.fillStyle = GLUE_HI;
            for (const q of [a, b]) {
              ctx.beginPath();
              ctx.arc(q[0], q[1], GL * 0.72, 0, TAU);
              ctx.fill();
            }
          }
        }
        // のりが ぴかっ（ななめの光の帯）
        if (t > SHINE[0] && t < SHINE[1]) {
          const u = easeInOut(span(t, SHINE[0], SHINE[1]));
          ctx.save();
          ctx.clip(GLUE_ALL);
          ctx.translate(FX, FY);
          ctx.rotate(Math.PI / 4);
          const d = lerp(-R * 1.5, R * 1.5, u);
          const bw = R * 0.22;
          const g = ctx.createLinearGradient(d - bw, 0, d + bw, 0);
          g.addColorStop(0, "rgba(255,255,255,0)");
          g.addColorStop(0.5, "rgba(255,255,255,0.85)");
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.fillRect(d - bw, -R * 1.5, bw * 2, R * 3);
          ctx.restore();
        }

        // ── いま かけている すな（すなの絵を、来た所まで）と、紙の上の つぶ ──
        for (let k = 0; k <= 8; k++) {
          const t0 = k < 8 ? T(k) : MID0;
          if (t < t0 || t >= GR[k].tb) continue;
          const [sx, sy, sw, sh] = k < 8 ? PSUB[k] : CSUB;
          ctx.save();
          ctx.clip(k < 8 ? PET_X[k] : DISC_X);
          ctx.clip(k < 8 ? frontPath(k, t) : sectorPath(t));
          ctx.drawImage(SAND, sx, sy, sw, sh, (fbx0 + sx) / gq, (fby0 + sy) / gq, sw / gq, sh / gq);
          ctx.restore();
          drawGrains(ctx, GR[k], t, false, false);
        }
      }
      // のりの外に落ちて、すべり落ちていく つぶ
      for (let k = 0; k < 8; k++) if (t >= GR[k].tb) drawGrains(ctx, GR[k], t, false, true);

      if (t < SW[0]) {
        // ── できあがった すなえが、きらきら ──
        const sp = span(t, SPARK[0], SPARK[0] + 420);
        if (sp > 0 && sp < 1) {
          ctx.save();
          ctx.clip(GLUE_ALL);
          ctx.translate(FX, FY);
          ctx.rotate(-Math.PI / 5);
          const d = lerp(-R * 1.5, R * 1.5, easeInOut(sp));
          const bw = R * 0.3;
          const g = ctx.createLinearGradient(d - bw, 0, d + bw, 0);
          g.addColorStop(0, "rgba(255,255,255,0)");
          g.addColorStop(0.5, "rgba(255,255,255,0.42)");
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.fillRect(d - bw, -R * 1.5, bw * 2, R * 3);
          ctx.restore();
        }
      }
      if (t > SPARK[0] && t < SW[0] + 300) {
        ctx.fillStyle = "#ffffff";
        const al = 1 - smooth(span(t, SW[0], SW[0] + 300));
        const fb = t >= SW[0] ? frontB(t) : -Infinity;
        for (const [x, y, t0] of GLINTS) {
          const e = (t - t0) / 300;
          if (e <= 0 || e >= 1 || x < fb + shapeY(y) + 6) continue;
          ctx.globalAlpha = al;
          twinkle(ctx, x, y, S * 0.026 * Math.sin(Math.PI * e) + 0.4);
        }
        ctx.globalAlpha = 1;
      }

      // ── 風で飛ぶ すなと、消えていく紙（色ごとに）──
      if (t >= SW[0]) {
        for (const [a, b, c] of BRUN) {
          ctx.fillStyle = PCOL[c];
          const paper = c >= 24;
          for (let i = a; i < b; i++) {
            const tau = t - btd[i];
            if (tau < 0 || tau > blife[i]) continue;
            let x: number;
            let y: number;
            let s: number;
            if (paper) {
              x = bx[i] + bvx[i] * tau;
              y = by[i] - bo[i] * tau;
              s = bs[i] * (1 - tau / blife[i]);
            } else {
              x = bx[i] + bvx[i] * tau + 0.5 * bax[i] * tau * tau;
              if (x > W + 8) continue;
              const ry = FY - (x - FX) * SLOPE + RIVER * Math.sin((x / W) * TAU * 0.9 - t / 230) + bo[i];
              y = lerp(by[i], ry, smooth(tau / 420)) + Math.sin(tau / 120 + bph[i]) * 1.5;
              s = bs[i] * (1 - smooth((tau - blife[i] + 220) / 220));
            }
            if (s < 0.3 || y < -8 || y > H + 8) continue;
            ctx.fillRect(x - s / 2, y - s / 2, s, s);
          }
        }
      }

      // ── しろ・のり・コーン ──
      const sp = at(t);
      if (sp.x > -12 * CELL && sp.x < W + 12 * CELL && sp.y > -6 * CELL) {
        // のり（持っている）
        if (sp.prop === 1) {
          const q = Math.sin(Math.PI * span(t, SQZ[0], SQZ[1]));
          ctx.save();
          ctx.translate(sp.x + HAND[0] + 0.6 * CELL, sp.y + HAND[1] - 0.6 * CELL);
          ctx.scale(1 + 0.2 * q, 1 - 0.14 * q);
          ctx.drawImage(BOTTLE, -BOT_W / 2, -BOT_OY, BOT_W, BOT_H);
          ctx.restore();
        }
        shiro(ctx, sp.pose, sp.x, sp.y, sp.rot, sp.sq);
        if (sp.prop === 2) {
          const pop = t > CONE_IN && t < CONE_IN + 200 ? 1 + 0.25 * Math.sin(Math.PI * span(t, CONE_IN, CONE_IN + 200)) : 1;
          const wob = pouring(t) ? Math.sin(t / 45) * 0.06 : 0;
          cone(ctx, sp.x + RIM[0], sp.y + RIM[1], wob, coneCol(t), smooth(span(t, CONE_IN, CONE_IN + 90)) * pop);
        } else if (sp.prop === 3) cone(ctx, sp.x + 9.2 * CELL, sp.y - 7.6 * CELL, Math.PI / 2, -1);
        else if (sp.prop === 4) {
          ctx.save();
          ctx.translate(sp.x, sp.y);
          ctx.rotate(sp.rot);
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.max(1, CELL * 0.5);
          ctx.beginPath();
          ctx.moveTo(7.6 * CELL, -10 * CELL);
          ctx.lineTo(3.2 * CELL, -20.6 * CELL);
          ctx.stroke();
          cone(ctx, 2.6 * CELL, -21 * CELL, Math.PI, -1, 1.25);
          ctx.restore();
        }
      }
      if (t > TOSS[0] && t < TOSS[1]) {
        // のりの入れ物が、くるくる 左へ
        const tau = t - TOSS[0];
        const hx = G[0] + HAND[0] + 0.6 * CELL;
        const hy = G[1] + HAND[1] - 0.6 * CELL;
        const vx = -(hx + 14 * CELL) / (TOSS[1] - TOSS[0]);
        ctx.save();
        ctx.translate(hx + vx * tau, hy - 0.45 * kS * tau + 0.5 * 0.0026 * kS * tau * tau);
        ctx.rotate(-tau / 60);
        ctx.drawImage(BOTTLE, -BOT_W / 2, -BOT_OY, BOT_W, BOT_H);
        ctx.restore();
      }
      // コーンから落ちている すな（コーンの前）
      if (t >= SAND0 && t < MID0 + MIDLEN + FALL + 10) {
        if (pouring(t) && !mini) {
          const [ix, iy] = impactAt(t);
          const col = coneCol(t);
          ctx.strokeStyle = col < 8 ? SH[col * 3 + 1] : "rgba(255,255,255,0.9)";
          ctx.globalAlpha = 0.4;
          ctx.lineWidth = Math.max(1, CELL * 0.45);
          ctx.beginPath();
          ctx.moveTo(ix, iy - STREAM);
          ctx.lineTo(ix, iy);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        for (let k = 0; k <= 8; k++) if (t >= (k < 8 ? T(k) : MID0) && t < (k < 8 ? T(k) + POUR + FALL : MID0 + MIDLEN + FALL)) drawGrains(ctx, GR[k], t, true, false);
      }

      // ── 字・風の線 ──
      if (t > SQZ[0] && t < SQZ[1] + 260) {
        const u = span(t, SQZ[0], SQZ[0] + 160);
        label(ctx, "ぎゅっ", G[0] + HAND[0] + 6 * CELL, G[1] - 15 * CELL, LPX, smooth(u * 2) * (1 - smooth(span(t, SQZ[1] + 80, SQZ[1] + 260))), lerp(0.6, 1, easeOut(u, 2)));
      }
      if (t > BLOW[0] && t < SW[0] + 500) {
        const u = span(t, BLOW[0], BLOW[0] + 160);
        label(ctx, "ふーっ", B[0] + 16 * CELL, B[1] - 12.5 * CELL, LPX * 1.1, smooth(u * 2) * (1 - smooth(span(t, SW[0] + 250, SW[0] + 500))), lerp(0.6, 1, easeOut(u, 2)));
      }
      if (t > BLOW[0] + 60 && t < SW[0] + 700) {
        // 風の線（コーンの口から、右へ）
        ctx.lineCap = "round";
        ctx.lineWidth = Math.max(1.2, S * 0.006);
        for (let i = 0; i < 4; i++) {
          const lt = t - BLOW[0] - 60 - i * 110;
          if (lt < 0) continue;
          const e = (lt / 520) % 1;
          const x0 = B[0] + 12 * CELL + e * W * 0.55;
          const y0 = B[1] - 7.6 * CELL + (i - 1.5) * CELL * 1.6;
          ctx.strokeStyle = `rgba(120,150,200,${(0.6 * Math.sin(Math.PI * e)).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(x0 + S * 0.05, y0 - S * 0.03, x0 + S * 0.11, y0 - S * 0.005 * i);
          ctx.stroke();
        }
      }
    },
  };
};
