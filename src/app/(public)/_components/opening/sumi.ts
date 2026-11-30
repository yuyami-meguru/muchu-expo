/*
 * 演出「すみながし」：水にうかべた色が、輪になって流れる。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」→ 8 つの演出の 1 つ。
 *
 * 流れ（約 8.2 秒）：
 * 1. 紙は水の面。バンダナの 8 色の墨を、3 か所へ順に 1 てきずつ落とす（ドレミファソラシド）。
 *    新しいしずくは前の色を外へ押し広げるので、同じ所に落とすほど色の輪が重なる。色のすぐあとに水のしずくも落として、白い輪をはさむ
 * 2. 小さなしずくを速く 6 てき（高いドから ラ・ソ・ミ・レ・ド と下りる）
 * 3. くし（細い歯がならんだ道具）で水の面をゆっくりなでる → 輪が引っぱられて、ハートや羽のような模様に（行きと帰りの 2 回）
 * 4. 真ん中の輪の中心に、大きな水のしずくを 1 てき（低い鐘の音）。色をぜんぶ外へ押し出し、細い虹の輪が画面のはしへ走って消える。
 *    しずくの中は透明で、下のホームが見える（ふちの内側に、水のつやの白い光）
 * 水の面は、はじめから終わりまで、ほんの少しずつゆっくり流れている（輪がわずかにゆがむ）。
 *
 * 作り方（数学のマーブリング。Jaffer らの方法）：
 * - しずく（中心 c・半径 r）を落とすと、外の点 p は c + (p − c)·√(1 + r²/|p − c|²) へ動く（水の面積は変わらない）
 * - 画面のます目ごとに、新しいしずくから古いしずくへ順に「動く前の場所」へ戻していき、最初に中へ入ったしずくの色にする
 *   （同じ中心のしずくが続くときは、まとめて数える：距離の 2 乗から r² を引いていくだけ）
 * - 色のさかいめは、ふちまでの近さ（画面の px）を数えて、となりの色と混ぜる（ます目より細かく、なめらかに見える）。
 *   ます目より細い輪の所だけは、4 点で数え直して平均する
 * - くしは「歯の向きに沿って、歯からの近さで決まる分だけずらす」動き。歯の先が通りすぎた所から順にずれる。戻すのも簡単
 * - くしと最後のしずくのあいだは、しずくの模様（もう動かない）を、しずくが落ちているあいだに少しずつ作っておき、そこから色を拾う。
 *   のびた所・ぎゅっと縮んだ所は、その向きに何か所か拾って平均する（細い輪がちらちらしないように）
 */
import type { MakeScene, Note } from "./types";
import { easeInOut, easeOut, grainOver, hexRgb, rng, SCALE, smooth, span } from "./util";

// ---- 時間（ミリ秒） ----
const R1_T = 380; // 1 回目（8 色を 1 てきずつ）の始まり
const R1_GAP = 290;
const R2_T = 2790; // 2 回目（小さなしずくを速く 6 てき）
const R2_GAP = 165;
const GROW = 620; // しずくが広がりきるまで
const RIPPLE = 950; // しずくが落ちたときの波紋が消えるまで
const COMB_LEN = 1250; // くし 1 回の長さ
const COMB_GAP = 650; // 行きから帰りまで
const CLEAR_LEN = 1900; // 最後の水のしずくが、色をぜんぶ押し出すまで

// 1 回目：色（0〜7 ＝ ドレミファソラシド。バンダナの色の順）と、落とす場所（0：はし・1：真ん中・2：反対のはし）。
// 真ん中は 3 てき目から（はじめの 1 秒は、真ん中に文が残っているので）
const R1_COL = [0, 1, 2, 3, 4, 5, 6, 7];
const R1_AT = [0, 2, 1, 0, 2, 1, 0, 2];
// 2 回目：高いドから下りる。同じ場所に 2 てきずつ。最後は真ん中（最後の水のしずくは、ここに落とす）
const R2_COL = [7, 5, 4, 2, 1, 0];
const R2_AT = [2, 2, 0, 0, 1, 1];

// 3 つの落とす場所（画面の幅・高さに対する割合）。横長と縦長で並べ方を変える
const AT_WIDE: [number, number][] = [
  [0.19, 0.35],
  [0.5, 0.54],
  [0.81, 0.36],
];
const AT_TALL: [number, number][] = [
  [0.33, 0.2],
  [0.56, 0.5],
  [0.36, 0.8],
];
// ます目より細い輪の所で数え直す 4 点（ます目の大きさに対する、中心からのずれ。少し回した並び）
const SUBX = [-0.125, 0.375, 0.125, -0.375];
const SUBY = [-0.375, -0.125, 0.375, 0.125];
const AA = 1.0; // 色のさかいめを混ぜる幅（片側。ます目に対する割合）
const HALO_W = 2.6; // 最後のしずくのふちの白い光の幅（ます目）
const HALO_A = 0.5; // その濃さ
const RIM_C = 2.5; // 最後のしずくのふちから何ます目までを、ていねいに数えるか
const RIM_N = 8; // そのとき 1 ます目を外向きに何か所で数えるか

/** くし 1 回ぶん（歯は u の向きに s おきにならび、z の向きへ動く） */
type Comb = {
  /** 0：歯はたて（x が s おき）で、y の向きへ動く。1：歯は横（y が s おき）で、x の向きへ動く */
  axis: 0 | 1;
  /** +1 で下（右）へ、-1 で上（左）へ */
  dir: number;
  s: number;
  off: number;
  /** 歯のそばが動くきょり（px） */
  amp: number;
  /** 歯から離れるとどれだけ動きが減るか（小さいほど、とがった形になる） */
  lam: number;
  /** 歯の先のうしろで、ずれが 0 → いっぱいになるまでの長さ */
  w: number;
  t0: number;
  t1: number;
  z0: number;
  z1: number;
};

export const make: MakeScene = (W, H, env) => {
  const mini = !!env.mini;
  const S = Math.max(4, Math.ceil(Math.max(W, H) / 240));
  const gw = Math.ceil(W / S) + 1;
  const gh = Math.ceil(H / S) + 1;
  const cells = gw * gh;
  const U = Math.sqrt(W * H);
  const wide = W >= H;
  const rand = rng(env.seed * 7717 + 90210);
  const [pr, pg, pb] = hexRgb(env.paper);
  const dye = env.dyes.map(hexRgb);
  const at = (wide ? AT_WIDE : AT_TALL).map(([u, v]) => [u * W, v * H]);

  // ---- しずくの並び（落とす順） ----
  type Drop = { c: number; col: number; t0: number; R: number; dens: number };
  const list: Drop[] = [];
  const a1 = 0.137 * U;
  for (let v = 0; v < R1_COL.length; v++) {
    const t0 = R1_T + v * R1_GAP;
    const R = a1 * (0.9 + 0.2 * rand());
    list.push({ c: R1_AT[v], col: R1_COL[v], t0, R, dens: 0.8 + 0.14 * rand() });
    list.push({ c: R1_AT[v], col: -1, t0: t0 + R1_GAP * 0.48, R: R * (0.5 + 0.1 * rand()), dens: 0 });
  }
  for (let v = 0; v < R2_COL.length; v++) {
    const t0 = R2_T + v * R2_GAP;
    const R = a1 * (0.58 + 0.1 * rand());
    list.push({ c: R2_AT[v], col: R2_COL[v], t0, R, dens: 0.84 + 0.12 * rand() });
    list.push({ c: R2_AT[v], col: -1, t0: t0 + R2_GAP * 0.5, R: R * (0.42 + 0.08 * rand()), dens: 0 });
  }
  const N = list.length;
  // 同じ場所に続けて落としたしずくは「ひとまとまり（run）」にする
  const runXs: number[] = [];
  const runYs: number[] = [];
  const runAs: number[] = [];
  const runBs: number[] = [];
  const dRun = new Int32Array(N);
  const dT0 = new Float64Array(N);
  const dR = new Float64Array(N);
  const dCol = new Int8Array(N);
  const dDens = new Float64Array(N);
  const dOx = new Float64Array(N);
  const dOy = new Float64Array(N);
  list.forEach((d, k) => {
    if (k === 0 || d.c !== list[k - 1].c) {
      runXs.push(at[d.c][0]);
      runYs.push(at[d.c][1]);
      runAs.push(k);
      runBs.push(k);
    } else runBs[runBs.length - 1] = k;
    dRun[k] = runXs.length - 1;
    dT0[k] = d.t0;
    dR[k] = d.R;
    dCol[k] = d.col;
    dDens[k] = d.dens;
    dOx[k] = rand() * 64;
    dOy[k] = rand() * 64;
  });
  const runX = Float64Array.from(runXs);
  const runY = Float64Array.from(runYs);
  const runA = Int32Array.from(runAs);
  const runB = Int32Array.from(runBs);
  const SETTLE = dT0[N - 1] + GROW; // しずくがみんな広がりきる時刻

  // ---- くし（行きと帰り）と、最後の水のしずく ----
  const sp = 0.13 * U;
  const longSide = wide ? W : H;
  const off0 = (longSide / 2) % sp;
  const combs: Comb[] = [
    { amp: 0.85 * sp, lam: 0.16 * sp, dir: 1, off: off0, t0: SETTLE + 80 },
    { amp: 0.55 * sp, lam: 0.2 * sp, dir: -1, off: off0 + sp / 2, t0: SETTLE + 80 + COMB_GAP },
  ].map(({ amp, lam, dir, off, t0 }) => {
    const w = 2.3 * amp;
    const len = wide ? H : W; // 歯が動く向きの画面の長さ
    const m = amp + 2 * S; // 画面の外から拾う分
    // z = dir·(動く向きの座標)。歯の先は z0 → z1 へ（はじめは画面の手前、終わりは画面の先＋w）
    const z0 = dir > 0 ? -m - 4 : -(len + m) - 4;
    const z1 = dir > 0 ? len + m + w + 4 : m + w + 4;
    return { axis: wide ? 0 : 1, dir, s: sp, off, amp, lam, w, t0, t1: t0 + COMB_LEN, z0, z1 } as Comb;
  });
  const CLEAR0 = combs[1].t1 - 40;
  const CLEAR1 = CLEAR0 + CLEAR_LEN;
  const END = CLEAR1 + 30;

  // ---- 水のゆるい流れ（横にずらす波と、たてにずらす波。だんだん強く） ----
  const DRIFT = 0.026 * U;
  const kx = (Math.PI * 2) / (0.95 * W);
  const ky = (Math.PI * 2) / (0.95 * H);
  const ph1 = rand() * Math.PI * 2;
  const ph2 = rand() * Math.PI * 2;
  const driftAt = (t: number) => DRIFT * Math.min(1, t / END);
  const SINN = 1024;
  const sinT = new Float64Array(SINN + 1);
  for (let i = 0; i <= SINN; i++) sinT[i] = Math.sin((i / SINN) * Math.PI * 2);
  const sinL = (v: number) => {
    const u = v * (SINN / (Math.PI * 2));
    const i = Math.floor(u);
    const f = u - i;
    const a = i & (SINN - 1);
    return sinT[a] + (sinT[a + 1] - sinT[a]) * f;
  };
  const colDy = new Float64Array(gw); // このこまの、列ごとのたてのずれ

  // 最後のしずくは、真ん中の輪の中心（くしで動いたあとの場所）に落とす → 輪がそのまま外へ押し出される
  const combD = (cb: Comb, u: number) => {
    const m = (u - cb.off) / cb.s;
    const fr = m - Math.floor(m);
    return (cb.amp * cb.lam) / (cb.s * (fr < 0.5 ? fr : 1 - fr) + cb.lam);
  };
  let fx = at[1][0];
  let fy = at[1][1];
  for (const cb of combs) {
    if (cb.axis === 0) fy += cb.dir * combD(cb, fx);
    else fx += cb.dir * combD(cb, fy);
  }
  // 最後のしずくが広がりきる半径：いちばん遠いすみ＋水の流れ＋ふちの光の幅（ちょうど終わる時刻に、画面から墨がなくなる）
  const Dmax = Math.hypot(Math.max(fx, W - fx), Math.max(fy, H - fy)) + 1.5 * DRIFT + HALO_W * S;
  /** 最後のしずくの半径（ぽとっと少し広がってから、だんだん速く画面の外まで） */
  const clearR = (p: number) => Dmax * (0.13 * easeOut(Math.min(1, p / 0.2), 3) + 0.87 * p ** 1.9);

  // ---- 墨のむら（64×64 のくり返す模様。しずくごとに場所をずらして使う） ----
  const tex = new Float32Array(64 * 64);
  {
    const lat = (n: number) => {
      const g = new Float32Array(n * n);
      for (let i = 0; i < g.length; i++) g[i] = rand();
      return g;
    };
    const val = (g: Float32Array, n: number, x: number, y: number) => {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const u = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
      const v = (y - yi) * (y - yi) * (3 - 2 * (y - yi));
      const x0 = xi % n;
      const y0 = yi % n;
      const x1 = (x0 + 1) % n;
      const y1 = (y0 + 1) % n;
      const a = g[y0 * n + x0];
      const b = g[y0 * n + x1];
      const c = g[y1 * n + x0];
      const d = g[y1 * n + x1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const g1 = lat(8);
    const g2 = lat(16);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) tex[y * 64 + x] = 0.62 * val(g1, 8, x / 8, y / 8) + 0.38 * val(g2, 16, x / 4, y / 4);
  }
  const texAt = (u: number, v: number) => {
    const fu = Math.floor(u);
    const fv = Math.floor(v);
    const x0 = fu & 63;
    const y0 = fv & 63;
    const x1 = (x0 + 1) & 63;
    const y1 = (y0 + 1) & 63;
    const du = u - fu;
    const dv = v - fv;
    const a = tex[y0 * 64 + x0];
    const b = tex[y0 * 64 + x1];
    const c = tex[y1 * 64 + x0];
    const d = tex[y1 * 64 + x1];
    return a + (b - a) * du + (c - a) * dv + (a - b - c + d) * du * dv;
  };

  // しずくの色（むらなし）：s はしずくの中心から 0、ふちで 1。ふちが少し濃い
  const prof = (s: number) => {
    const s2 = s * s;
    const s8 = s2 * s2 * s2 * s2;
    return 0.9 + 0.08 * s2 + 0.12 * s8;
  };
  const rimC = new Float64Array(N * 3); // ふちの色（さかいめを混ぜるとき）
  const midC = new Float64Array(N * 3); // 真ん中の色
  for (let k = 0; k < N; k++) {
    const c = dCol[k];
    for (let i = 0; i < 3; i++) {
      const p = i === 0 ? pr : i === 1 ? pg : pb;
      rimC[k * 3 + i] = c < 0 ? p : p + (dye[c][i] - p) * Math.min(1, dDens[k] * prof(1));
      midC[k * 3 + i] = c < 0 ? p : p + (dye[c][i] - p) * Math.min(1, dDens[k] * prof(0));
    }
  }

  // ---- しずくの半径：いまの（こまごと）と、広がりきったもの（作っておく模様） ----
  const curR2 = new Float64Array(N);
  const curRC = new Float64Array(N);
  const curOut = new Float64Array(N * 3); // しずく k のすぐ外の色
  const finR2 = new Float64Array(N);
  const finRC = new Float64Array(N);
  const finOut = new Float64Array(N * 3);
  for (let k = 0; k < N; k++) {
    finRC[k] = dR[k];
    finR2[k] = dR[k] * dR[k];
  }
  let R2 = curR2;
  let RC = curRC;
  let OUTC = curOut;
  const pickCur = () => {
    R2 = curR2;
    RC = curRC;
    OUTC = curOut;
  };
  const pickFin = () => {
    R2 = finR2;
    RC = finRC;
    OUTC = finOut;
  };

  // ---- しずくをさかのぼる ----
  // trace の答え：[0,1] しずくの中での場所（半径を 1 として）、[2] 中心からの近さ s、[3] 入ったしずくのふちまで（画面の px）、
  // [4] 通りすぎたしずくのふちで、いちばん近いものまで（画面の px）、[5] そのしずくの番号
  const o = new Float64Array(6);
  /**
   * 点 (x, y) を、しずく last から古い方へ戻していき、入ったしずくの番号を返す（どれにも入らない＝水なら -1）。
   * 戻すたびに「画面の 1 px が、いまの場所でどの向きにどれだけになったか」（j00〜j11）も数えて、ふちまでの近さを画面の px で出す
   */
  function trace(x: number, y: number, last: number): number {
    const r2 = R2;
    const rc = RC;
    let qx = x;
    let qy = y;
    let j00 = 1;
    let j01 = 0;
    let j10 = 0;
    let j11 = 1;
    let near = 1e9;
    let nearK = -1;
    const r0 = dRun[last];
    for (let ri = r0; ri >= 0; ri--) {
      const cx = runX[ri];
      const cy = runY[ri];
      const dx = qx - cx;
      const dy = qy - cy;
      const d20 = dx * dx + dy * dy + 1e-6;
      // 中心からの距離の 2 乗が、画面でどれだけの速さで変わるか（ふちまでの近さ＝差 ÷ この速さ）
      const w0 = j00 * dx + j10 * dy;
      const w1 = j01 * dx + j11 * dy;
      const inv = 0.5 / Math.sqrt(w0 * w0 + w1 * w1 + 1e-12);
      let d2 = d20;
      const a = runA[ri];
      for (let k = ri === r0 ? last : runB[ri]; k >= a; k--) {
        const rr = r2[k];
        const e = d2 - rr;
        if (e < 0) {
          const ds = Math.sqrt(d20);
          const s = Math.sqrt(d2) / rc[k];
          o[0] = (dx / ds) * s;
          o[1] = (dy / ds) * s;
          o[2] = s;
          o[3] = -e * inv;
          o[4] = near;
          o[5] = nearK;
          return k;
        }
        const ee = e * inv;
        if (ee < near) {
          near = ee;
          nearK = k;
        }
        d2 = e;
      }
      if (d2 < 1e-9) d2 = 1e-9;
      const f = Math.sqrt(d2 / d20);
      const g = (d20 - d2) / (f * d20 * d20);
      j00 = f * j00 + g * dx * w0;
      j01 = f * j01 + g * dx * w1;
      j10 = f * j10 + g * dy * w0;
      j11 = f * j11 + g * dy * w1;
      qx = cx + dx * f;
      qy = cy + dy * f;
    }
    o[3] = 1e9;
    o[4] = near;
    o[5] = nearK;
    return -1;
  }
  // 色の答え（0〜1）
  const rgb = new Float64Array(3);
  /** しずく k の中の場所 (lx, ly)（中心から s）の色 */
  function shade(k: number, lx: number, ly: number, s: number) {
    const c = dCol[k];
    if (c < 0) {
      rgb[0] = pr;
      rgb[1] = pg;
      rgb[2] = pb;
      return;
    }
    const tx = texAt(lx * 20 + dOx[k], ly * 20 + dOy[k]);
    let d = dDens[k] * prof(s) * (0.86 + 0.28 * tx);
    if (d > 1) d = 1;
    const cc = dye[c];
    rgb[0] = pr + (cc[0] - pr) * d;
    rgb[1] = pg + (cc[1] - pg) * d;
    rgb[2] = pb + (cc[2] - pb) * d;
  }
  /** しずくのすぐ外の色（＝そのしずくを落とした所に、前にあった色）をそろえる */
  function prepOut(last: number) {
    const out = OUTC;
    for (let k = 0; k <= last; k++) {
      const ri = dRun[k];
      const h = k > runA[ri] ? k - 1 : ri > 0 ? trace(runX[ri], runY[ri], runB[ri - 1]) : -1;
      out[k * 3] = h < 0 ? pr : midC[h * 3];
      out[k * 3 + 1] = h < 0 ? pg : midC[h * 3 + 1];
      out[k * 3 + 2] = h < 0 ? pb : midC[h * 3 + 2];
    }
  }
  /**
   * 点 (x, y) の色（rgb に入れる）。さかいめのそばは、となりの色と混ぜる（iw は 1 ÷ 混ぜる幅 px。なめらかな山の形で混ぜる）。
   * 入ったしずくの外ふちと、いちばん近い内側のふちとのあいだの幅（px）を返す（細い輪かどうか）
   */
  function pointColor(x: number, y: number, last: number, iw: number) {
    const out = OUTC;
    const k = trace(x, y, last);
    let r = pr;
    let g = pg;
    let b = pb;
    let w1 = 0;
    let w2 = 0;
    if (k >= 0) {
      shade(k, o[0], o[1], o[2]);
      r = rgb[0];
      g = rgb[1];
      b = rgb[2];
      // 入ったしずくの外ふちに近い：外の色と混ぜる
      const e = o[3] * iw;
      if (e < 1) {
        const u = (e + 1) * 0.5;
        w1 = 1 - u * u * (3 - 2 * u);
      }
    }
    // 通りすぎたしずくのふちに近い：そのしずくの色と混ぜる
    const e2 = o[4] * iw;
    if (e2 < 1) {
      const u = (e2 + 1) * 0.5;
      w2 = 1 - u * u * (3 - 2 * u);
    }
    if (w1 + w2 > 1) {
      const f = 1 / (w1 + w2);
      w1 *= f;
      w2 *= f;
    }
    const w0 = 1 - w1 - w2;
    const n1 = k * 3;
    const n2 = o[5] * 3;
    rgb[0] = r * w0 + (w1 > 0 ? out[n1] * w1 : 0) + (w2 > 0 ? rimC[n2] * w2 : 0);
    rgb[1] = g * w0 + (w1 > 0 ? out[n1 + 1] * w1 : 0) + (w2 > 0 ? rimC[n2 + 1] * w2 : 0);
    rgb[2] = b * w0 + (w1 > 0 ? out[n1 + 2] * w1 : 0) + (w2 > 0 ? rimC[n2 + 2] * w2 : 0);
    return o[3] + o[4];
  }
  /** ます目（中心 (x, y)・大きさ S）の色。ます目より細い輪の所は、4 点で数え直して平均する */
  function cellColor(x: number, y: number, last: number) {
    if (pointColor(x, y, last, 1 / (AA * S)) > 1.25 * S) return;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < 4; i++) {
      pointColor(x + SUBX[i] * S, y + SUBY[i] * S, last, 1 / (AA * S));
      r += rgb[0];
      g += rgb[1];
      b += rgb[2];
    }
    rgb[0] = r * 0.25;
    rgb[1] = g * 0.25;
    rgb[2] = b * 0.25;
  }

  /** t の時刻のしずくの半径をそろえ、いま広がっている中でいちばん新しいしずくの番号を返す */
  function setRadii(t: number) {
    let last = -1;
    for (let k = 0; k < N; k++) {
      const p = (t - dT0[k]) / GROW;
      const r = p <= 0 ? 0 : dR[k] * (p >= 1 ? 1 : 1 - (1 - p) ** 3);
      curRC[k] = r;
      curR2[k] = r * r;
      if (r >= 0.5) last = k;
    }
    return last;
  }

  /** 水の流れを戻す：画面の (X, Y) が、流れる前にどこにあったか（pre に入れる）。列 gx のたてのずれは colDy に用意しておく */
  const pre = new Float64Array(2);
  let driftA = 0;
  function prepDrift(t: number) {
    driftA = driftAt(t);
    for (let gx = 0; gx < gw; gx++) colDy[gx] = driftA * sinL(kx * (gx + 0.5) * S + ph2);
  }
  const unDrift = (X: number, Y: number, gx: number) => {
    const y = Y - colDy[gx];
    pre[0] = X - driftA * sinL(ky * y + ph1);
    pre[1] = y;
  };
  /** 流れたあとの場所（波紋を描くとき） */
  const doDrift = (x: number, y: number) => {
    const x1 = x + driftA * sinL(ky * y + ph1);
    pre[0] = x1;
    pre[1] = y + driftA * sinL(kx * x1 + ph2);
  };

  // ---- 画面のます目の絵 ----
  const off = document.createElement("canvas");
  off.width = gw;
  off.height = gh;
  const octx = off.getContext("2d");
  const img = octx?.createImageData(gw, gh);

  /** しずくが落ちているあいだ：ます目ごとに、しずくを全部さかのぼる */
  function paintDrops(t: number, data: Uint8ClampedArray) {
    pickCur();
    const last = setRadii(t);
    prepOut(last);
    prepDrift(t);
    for (let gy = 0, c = 0; gy < gh; gy++) {
      const Y = (gy + 0.5) * S;
      for (let gx = 0; gx < gw; gx++, c++) {
        const j = c * 4;
        if (last < 0) {
          rgb[0] = pr;
          rgb[1] = pg;
          rgb[2] = pb;
        } else {
          unDrift((gx + 0.5) * S, Y, gx);
          cellColor(pre[0], pre[1], last);
        }
        data[j] = rgb[0] * 255;
        data[j + 1] = rgb[1] * 255;
        data[j + 2] = rgb[2] * 255;
        data[j + 3] = 255;
      }
    }
  }

  // ---- 広がりきったしずくの模様を、画面の外の少しまで作っておく（くしと最後のしずくで使う）。ぼかした絵も 4 段 ----
  // 画面のます目とぴったり重なるように、はみ出す分はます目の整数倍。しずくが落ちているあいだに、こまごとに少しずつ作る
  const mComb = Math.ceil((Math.max(combs[0].amp, combs[1].amp) + DRIFT + 2 * S) / S) * S;
  const mDrift = Math.ceil((DRIFT + 2 * S) / S) * S;
  const MX = wide ? mDrift : mComb;
  const MY = wide ? mComb : mDrift;
  const LV = 5;
  const lvQ = 1 << (LV - 1);
  const BW = Math.ceil(Math.ceil((W + 2 * MX) / S) / lvQ) * lvQ;
  const BH = Math.ceil(Math.ceil((H + 2 * MY) / S) / lvQ) * lvQ;
  const lvW: number[] = [];
  const lvH: number[] = [];
  const lvT: number[] = [];
  let L0: Float32Array | null = null;
  let bakeY = 0;
  let lv: Float32Array[] | null = null;
  /** 模様を rows 行ぶん作る（全部できたら、ぼかした絵も作る） */
  function bakeSome(rows: number) {
    if (lv) return lv;
    if (!L0) L0 = new Float32Array(BW * BH * 3);
    const dst = L0;
    pickFin();
    if (bakeY === 0) prepOut(N - 1);
    const stop = Math.min(BH, bakeY + rows);
    for (; bakeY < stop; bakeY++) {
      const y = -MY + (bakeY + 0.5) * S;
      for (let i = 0, n = bakeY * BW * 3; i < BW; i++, n += 3) {
        cellColor(-MX + (i + 0.5) * S, y, N - 1);
        dst[n] = rgb[0];
        dst[n + 1] = rgb[1];
        dst[n + 2] = rgb[2];
      }
    }
    pickCur();
    if (bakeY < BH) return null;
    const out: Float32Array[] = [dst];
    lvW.push(BW);
    lvH.push(BH);
    lvT.push(S);
    for (let l = 1; l < LV; l++) {
      const pw = lvW[l - 1];
      const ph = lvH[l - 1];
      const nw = pw >> 1;
      const nh = ph >> 1;
      const src = out[l - 1];
      const d = new Float32Array(nw * nh * 3);
      for (let j = 0; j < nh; j++)
        for (let i = 0; i < nw; i++)
          for (let ch = 0; ch < 3; ch++) {
            const a = (2 * j * pw + 2 * i) * 3 + ch;
            d[(j * nw + i) * 3 + ch] = (src[a] + src[a + 3] + src[a + pw * 3] + src[a + pw * 3 + 3]) / 4;
          }
      out.push(d);
      lvW.push(nw);
      lvH.push(nh);
      lvT.push(lvT[l - 1] * 2);
    }
    lv = out;
    return out;
  }
  const BAKE_ROWS = Math.ceil(BH / 80); // 1 こまに作る行（80 こまでできあがる）

  /** 段 l の絵から、座標 (x, y) の色を拾って、w をかけて rgb に足す */
  function sampleLv(L: Float32Array[], l: number, x: number, y: number, w: number) {
    const lw = lvW[l];
    const lh = lvH[l];
    const ts = lvT[l];
    let u = (x + MX) / ts - 0.5;
    let v = (y + MY) / ts - 0.5;
    if (u < 0) u = 0;
    else if (u > lw - 1.001) u = lw - 1.001;
    if (v < 0) v = 0;
    else if (v > lh - 1.001) v = lh - 1.001;
    const i = u | 0;
    const j = v | 0;
    const fu = u - i;
    const fv = v - j;
    const src = L[l];
    const a = (j * lw + i) * 3;
    const b = a + lw * 3;
    const w00 = (1 - fu) * (1 - fv) * w;
    const w10 = fu * (1 - fv) * w;
    const w01 = (1 - fu) * fv * w;
    const w11 = fu * fv * w;
    rgb[0] += src[a] * w00 + src[a + 3] * w10 + src[b] * w01 + src[b + 3] * w11;
    rgb[1] += src[a + 1] * w00 + src[a + 4] * w10 + src[b + 1] * w01 + src[b + 4] * w11;
    rgb[2] += src[a + 2] * w00 + src[a + 5] * w10 + src[b + 2] * w01 + src[b + 5] * w11;
  }

  // くしのいまの歯の先（z）
  const tipZ = new Float64Array(2);
  /** くし cb を戻す：(x, y) が、なでる前にどこにあったか（pre に入れる） */
  function combBack(cb: Comb, Z: number, x: number, y: number) {
    const u = cb.axis === 0 ? x : y;
    const zt = cb.dir * (cb.axis === 0 ? y : x);
    const D = combD(cb, u);
    const w = cb.w;
    // z + D·P(z) = zt を解く（P は歯の先のうしろで 0→1）
    let z = zt - D;
    for (let it = 0; it < 4; it++) {
      const qq = (Z - z) / w;
      let P = 1;
      let dP = 0;
      if (qq <= 0) P = 0;
      else if (qq < 1) {
        P = qq * qq * (3 - 2 * qq);
        dP = (-6 * qq * (1 - qq)) / w;
      }
      const g = z + D * P - zt;
      if (g < 0.01 && g > -0.01) break;
      z -= g / (1 + D * dP);
    }
    if (cb.axis === 0) {
      pre[0] = x;
      pre[1] = cb.dir * z;
    } else {
      pre[0] = cb.dir * z;
      pre[1] = y;
    }
  }

  const PX = new Float32Array(cells);
  const PY = new Float32Array(cells);
  const AL = new Float32Array(cells);
  const RD = new Float32Array(cells); // 最後のしずくのふちまで（ます目。中が負）
  const DD = new Float32Array(cells); // 最後のしずくの中心からの距離（px）
  const UX = new Float32Array(cells); // その向き
  const UY = new Float32Array(cells);
  /** 段 l0 と l0+1 の絵を混ぜて拾う（lod は 0〜LV-1） */
  function sampleLod(L: Float32Array[], lod: number, x: number, y: number, w: number) {
    if (lod > LV - 1) lod = LV - 1;
    const l0 = Math.min(LV - 2, Math.floor(lod));
    const fr = lod - l0;
    if (fr < 0.999) sampleLv(L, l0, x, y, w * (1 - fr));
    if (fr > 0.001) sampleLv(L, l0 + 1, x, y, w * fr);
  }
  /**
   * 最後のしずくのふちのそばのます目 c の色（rgb）と、墨のある割合を返す。
   * ます目を外向きに 8 つに分け、それぞれ「もとの模様のどこから、どれだけの幅を押しこまれて来たか」をきちんと数えて拾う
   */
  function rimColor(L: Float32Array[], c: number, Rf: number, active: number) {
    const d = DD[c];
    const ux = UX[c];
    const uy = UY[c];
    const Rf2 = Rf * Rf;
    const h = S / RIM_N;
    rgb[0] = 0;
    rgb[1] = 0;
    rgb[2] = 0;
    let cnt = 0;
    for (let i = 0; i < RIM_N; i++) if (d + h * (i + 0.5) - S * 0.5 > Rf) cnt++;
    if (cnt === 0) return 0;
    const wt = 1 / cnt;
    for (let i = 0; i < RIM_N; i++) {
      const di = d + h * (i + 0.5) - S * 0.5;
      if (di <= Rf) continue;
      const rho = Math.sqrt(di * di - Rf2);
      const lo = Math.max(Rf, di - h * 0.5);
      const hi = di + h * 0.5;
      const radial = Math.sqrt(hi * hi - Rf2) - Math.sqrt(lo * lo - Rf2);
      const foot = Math.max(radial, (S * rho) / di);
      let x = fx + ux * rho;
      let y = fy + uy * rho;
      for (let k = active - 1; k >= 0; k--) {
        combBack(combs[k], tipZ[k], x, y);
        x = pre[0];
        y = pre[1];
      }
      sampleLod(L, foot <= S ? 0 : Math.log2(foot / S), x, y, wt);
    }
    return cnt / RIM_N;
  }
  /** くしと最後のしずく：ます目ごとに「もとの模様のどこか」を数えて、作っておいた模様から拾う */
  function paintBaked(t: number, data: Uint8ClampedArray) {
    const L = bakeSome(BH);
    if (!L) return;
    prepDrift(t);
    const fp = span(t, CLEAR0, CLEAR1);
    const Rf = fp > 0 ? clearR(fp) : 0;
    const Rf2 = Rf * Rf;
    const invS = 1 / S;
    let active = 0;
    for (let i = 0; i < 2; i++) {
      const cb = combs[i];
      const p = easeInOut(span(t, cb.t0, cb.t1));
      tipZ[i] = cb.z0 + (cb.z1 - cb.z0) * p;
      if (t > cb.t0) active = i + 1;
    }
    for (let gy = 0, c = 0; gy < gh; gy++) {
      const Y = (gy + 0.5) * S;
      for (let gx = 0; gx < gw; gx++, c++) {
        unDrift((gx + 0.5) * S, Y, gx);
        let x = pre[0];
        let y = pre[1];
        let al = 1;
        RD[c] = 1e9;
        if (Rf > 0) {
          const dx = x - fx;
          const dy = y - fy;
          const d2 = dx * dx + dy * dy;
          const d = Math.sqrt(d2);
          const rd = (d - Rf) * invS;
          RD[c] = rd;
          DD[c] = d;
          UX[c] = d > 1e-6 ? dx / d : 1;
          UY[c] = d > 1e-6 ? dy / d : 0;
          al = rd + 0.5;
          if (al <= 0) {
            AL[c] = 0;
            continue;
          }
          if (al > 1) al = 1;
          const f = d2 > Rf2 ? Math.sqrt(1 - Rf2 / d2) : 0;
          x = fx + dx * f;
          y = fy + dy * f;
        }
        for (let i = active - 1; i >= 0; i--) {
          combBack(combs[i], tipZ[i], x, y);
          x = pre[0];
          y = pre[1];
        }
        PX[c] = x;
        PY[c] = y;
        AL[c] = al;
      }
    }
    const S2x = S * S * 1.0001;
    for (let gy = 0, c = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++, c++) {
        const j = c * 4;
        const al = AL[c];
        // しずくのふちの内側に、水のつやの白い光（下のホームの上に、うすく）
        const rd = RD[c];
        const ha = rd < 0.5 && rd > -HALO_W ? HALO_A * (1 - smooth(-rd / HALO_W)) : 0;
        if (al <= 0) {
          data[j] = 255;
          data[j + 1] = 255;
          data[j + 2] = 255;
          data[j + 3] = ha * 255;
          continue;
        }
        if (rd < RIM_C) {
          // しずくのふちのそば：ぎゅっと縮んだ細い輪を、外向きに 8 か所で数えて平均する
          const cov = rimColor(L, c, Rf, active);
          const oa = cov + ha * (1 - cov);
          if (oa <= 0.002) {
            data[j + 3] = 0;
            continue;
          }
          const wk = (ha * (1 - cov)) / oa;
          data[j] = (rgb[0] * (cov / oa) + wk) * 255;
          data[j + 1] = (rgb[1] * (cov / oa) + wk) * 255;
          data[j + 2] = (rgb[2] * (cov / oa) + wk) * 255;
          data[j + 3] = oa * 255;
          continue;
        }
        // となりのます目の「もとの場所」との差で、1 ます目がもとの模様のどんな形の所から来たかを見る
        // （くしの歯のそばや、最後のしずくのふちでは、細長くのびた所から来る → その向きに何か所か拾って平均する）
        const px = PX[c];
        const py = PY[c];
        let ax = 0;
        let ay = 0;
        let bx = 0;
        let by = 0;
        if (gx > 0 && AL[c - 1] > 0) {
          ax = px - PX[c - 1];
          ay = py - PY[c - 1];
        }
        if (gx < gw - 1 && AL[c + 1] > 0) {
          const ex = PX[c + 1] - px;
          const ey = PY[c + 1] - py;
          if (ex * ex + ey * ey > ax * ax + ay * ay) {
            ax = ex;
            ay = ey;
          }
        }
        if (gy > 0 && AL[c - gw] > 0) {
          bx = px - PX[c - gw];
          by = py - PY[c - gw];
        }
        if (gy < gh - 1 && AL[c + gw] > 0) {
          const ex = PX[c + gw] - px;
          const ey = PY[c + gw] - py;
          if (ex * ex + ey * ey > bx * bx + by * by) {
            bx = ex;
            by = ey;
          }
        }
        const la = ax * ax + ay * ay;
        const lb = bx * bx + by * by;
        rgb[0] = 0;
        rgb[1] = 0;
        rgb[2] = 0;
        if (la <= S2x && lb <= S2x) sampleLv(L, 0, px, py, 1);
        else {
          const mx = la >= lb ? ax : bx;
          const my = la >= lb ? ay : by;
          const Lm = Math.sqrt(la >= lb ? la : lb);
          const mn = Math.max(Math.abs(ax * by - ay * bx) / Lm, 0.01);
          let n = Math.ceil(Lm / Math.max(mn, S) - 0.05);
          if (n > 7) n = 7;
          const foot = Math.max(Lm / n, mn);
          let lod = foot <= S ? 0 : Math.log2(foot / S);
          if (lod > LV - 1) lod = LV - 1;
          const l0 = Math.min(LV - 2, Math.floor(lod));
          const fr = lod - l0;
          const wt = 1 / n;
          for (let i = 0; i < n; i++) {
            const f = (i + 0.5) / n - 0.5;
            const sx = px + mx * f;
            const sy = py + my * f;
            if (fr < 0.999) sampleLv(L, l0, sx, sy, wt * (1 - fr));
            if (fr > 0.001) sampleLv(L, l0 + 1, sx, sy, wt * fr);
          }
        }
        if (al < 1 && ha > 0) {
          // ふちの所：墨（濃さ al）を白い光の上に重ねる
          const oa = al + ha * (1 - al);
          const wk = (ha * (1 - al)) / oa;
          const ik = al / oa;
          data[j] = (rgb[0] * ik + wk) * 255;
          data[j + 1] = (rgb[1] * ik + wk) * 255;
          data[j + 2] = (rgb[2] * ik + wk) * 255;
          data[j + 3] = oa * 255;
        } else {
          data[j] = rgb[0] * 255;
          data[j + 1] = rgb[1] * 255;
          data[j + 2] = rgb[2] * 255;
          data[j + 3] = al * 255;
        }
      }
    }
  }

  /** しずくが落ちた所の波紋（光る細い輪が、ふわっと広がって消える） */
  function ripples(ctx: CanvasRenderingContext2D, t: number) {
    const lw = Math.max(1, U / 600);
    for (let k = 0; k < N; k++) {
      const tau = t - dT0[k];
      if (tau <= 0 || tau >= RIPPLE) continue;
      const q = tau / RIPPLE;
      const rad = dR[k] * (0.3 + 1.7 * easeOut(q, 2.4));
      const a = (1 - q) * (1 - q) * Math.min(1, q * 8) * (dCol[k] < 0 ? 0.55 : 1);
      doDrift(runX[dRun[k]], runY[dRun[k]]);
      const cx = pre[0];
      const cy = pre[1];
      ctx.lineWidth = lw * 3.2;
      ctx.strokeStyle = `rgba(255,255,255,${(a * 0.34).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = lw;
      ctx.strokeStyle = `rgba(31,37,71,${(a * 0.07).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, rad + lw * 2.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // ---- 音：色のしずくごとにその色の音（オルゴール）、くしで風の音、最後のしずくで低い鐘 ----
  const notes: Note[] = [];
  for (let k = 0; k < N; k++) if (dCol[k] >= 0) notes.push({ t: dT0[k] + 20, n: SCALE[dCol[k]], v: 0.42, kind: "box" });
  for (const cb of combs) notes.push({ t: cb.t0 + 120, v: 0.32, kind: "swish" });
  notes.push({ t: CLEAR0 + 40, n: -12, v: 0.55, kind: "bell" });

  return {
    end: END,
    notes,
    preview: CLEAR0 - 100,
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t < R1_T || !octx || !img) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      if (t < SETTLE) paintDrops(t, img.data);
      else paintBaked(t, img.data);
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(off, 0, 0, gw * S, gh * S);
      if (!mini && t < SETTLE + RIPPLE) ripples(ctx, t);
      grainOver(ctx, W, H, span(t, R1_T, R1_T + 500));
      // しずくが落ちているあいだに、くしで使う模様を少しずつ作っておく
      if (t < SETTLE) bakeSome(BAKE_ROWS);
    },
  };
};
