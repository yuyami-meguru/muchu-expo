/*
 * 白紙に絵の具がにじむ絵（ひみつのホームを開いたときの演出。secret-opening.tsx から使う）。
 * 2026-11-29 ユーザー「もっとじわじわ絵の具とかが滲むような感じに作れない？」
 *
 * 画面を 4〜6px のます目に分け、ます目ごとに「絵の具のふちが、もう届いたか」を数えて、小さな絵を作ってから画面の大きさに広げる
 * （広げるときにぼけるので、ふちがやわらかくなる）。
 * - ふちの形：しずくの中心からの向きで半径を変え（指のようにのびる）、場所ごとのむらも足す。どれも最初に 1 回だけ数える
 * - 色：ふちの近くは濃く（水彩の「ふちの濃いたまり」）、内側へ行くほど薄くなり、紙が溶けて下のホームが見えてくる
 * - 重なった所は、色をかけ合わせる（黄＋青が緑っぽくなる、絵の具の混ざり方）。紙と絵の具には細かいざらつき
 */

export type Drop = {
  /** しずくを落とす場所（px） */
  x: number;
  y: number;
  /** 色（#rrggbb） */
  color: string;
  /** 落とす時刻（ミリ秒。始まりから） */
  t0: number;
  /** 形を決める種 */
  seed: number;
};

// ます目の大きさで決めるにじみの形（px。広がりきった半径 R に対する割合のものは R をかける）
const FEATHER = 3; // ふちのぼかし
const RIM_C = 4; // 濃いたまりの中心（ふちから内側へ）
const RIM_W = 11; // 濃いたまりの幅
const RIM = 0.42; // 濃いたまりの濃さ
const WASH = 0.46; // 塗った所の濃さ（ふちの近く）
const WASH_HI = 0.34; // ここまで内側へ行くと、色が抜ける（R に対する割合）
const REV_LO = 0.09; // ここから内側で、紙が溶けはじめる（R に対する割合）
const REV_HI = 0.3; // ここで紙がすっかり溶ける（R に対する割合）
const TINT = 0.62; // 紙が溶けたあとに、下のホームに残る色の濃さ（濃すぎると字が読みにくい）
const DROP_R = 12; // 落ちた瞬間のしずくの大きさ（px）

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

// 決まった乱数（同じ種なら同じ形）
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// 場所ごとのむら（なめらかな 0〜1 の値）
function hash(x: number, y: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2.03 + 17.1, y * 2.03 + 5.3) * 0.3 + noise(x * 4.1 + 3.7, y * 4.1 + 29.9) * 0.2;

export function makeWatercolor(W: number, H: number, drops: Drop[], paperHex: string) {
  const S = Math.max(4, Math.ceil(Math.max(W, H) / 240));
  const gw = Math.ceil(W / S) + 2;
  const gh = Math.ceil(H / S) + 2;
  const cells = gw * gh;
  const n = drops.length;
  const R = Math.hypot(W, H) * 0.56;
  const paper = hexRgb(paperHex);
  const col = drops.map((d) => hexRgb(d.color));

  // 向きでのびる指（整数の回数の波を重ねる。ぐるりと 1 周でつながる）
  const harm = drops.map((d) => {
    const r = rng(d.seed);
    return [3, 5, 8, 13, 21].map((f, k) => ({ f, a: [0.34, 0.24, 0.17, 0.12, 0.08][k], p: r() * Math.PI * 2 }));
  });
  const K = new Float32Array(cells * n); // 向きによる半径の倍率
  const E = new Float32Array(cells * n); // しずくからの道のり（むらを足したもの）
  const G = new Float32Array(cells); // 絵の具のざらつき
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const c = gy * gw + gx;
      const px = gx * S;
      const py = gy * S;
      const low = fbm(px / 110, py / 110);
      G[c] = 0.78 + 0.44 * fbm(px / 9 + 31.7, py / 9 + 12.3);
      for (let i = 0; i < n; i++) {
        const dx = px - drops[i].x;
        const dy = py - drops[i].y;
        const th = Math.atan2(dy, dx);
        let s = 0;
        for (const h of harm[i]) s += h.a * Math.sin(h.f * th + h.p);
        K[c * n + i] = 1 + 0.26 * s;
        E[c * n + i] = Math.hypot(dx, dy) - (low - 0.5) * 0.22 * R;
      }
    }
  }

  const off = document.createElement("canvas");
  off.width = gw;
  off.height = gh;
  const octx = off.getContext("2d");
  const img = octx?.createImageData(gw, gh);

  // 紙のざらつき（96px の小さな模様をくり返す）
  const tile = document.createElement("canvas");
  tile.width = tile.height = 96;
  const tctx = tile.getContext("2d");
  if (tctx) {
    const tImg = tctx.createImageData(96, 96);
    const r = rng(7);
    for (let j = 0; j < tImg.data.length; j += 4) {
      const v = r() < 0.5 ? 0 : 255;
      tImg.data[j] = tImg.data[j + 1] = tImg.data[j + 2] = v;
      tImg.data[j + 3] = Math.round(r() * 16);
    }
    tctx.putImageData(tImg, 0, 0);
  }
  const rad = new Float32Array(n);

  /**
   * t ミリ秒の絵を描く。grow は 1 色が広がりきるまでの長さ、paperK・pigK は紙・絵の具の残り（1→0 で消える）
   */
  function render(ctx: CanvasRenderingContext2D, t: number, grow: number, paperK: number, pigK: number) {
    if (!octx || !img) return;
    for (let i = 0; i < n; i++) {
      const p = (t - drops[i].t0) / grow;
      rad[i] = p <= 0 ? 0 : DROP_R + (R - DROP_R) * (1 - (1 - Math.min(1, p)) ** 2);
    }
    const data = img.data;
    const revLo = REV_LO * R;
    const revSpan = (REV_HI - REV_LO) * R;
    const washHi = WASH_HI * R;
    for (let c = 0, j = 0; c < cells; c++, j += 4) {
      let P = 1;
      let Lr = 1;
      let Lg = 1;
      let Lb = 1;
      let keep = 1;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (let i = 0; i < n; i++) {
        const r = rad[i];
        if (r <= 0) continue;
        const ins = r * K[c * n + i] - E[c * n + i];
        if (ins < -FEATHER) continue;
        P *= 1 - smooth((ins - revLo) / revSpan);
        const f = smooth((ins + FEATHER) / (2 * FEATHER));
        const wash = WASH * (1 - smooth((ins - 6) / washHi));
        const e = (ins - RIM_C) / RIM_W;
        const rim = e * e < 1 ? (1 - e * e) * (1 - e * e) : 0;
        const a = Math.min(0.92, f * (wash + RIM * rim) * G[c]) * pigK;
        if (a <= 0.003) continue;
        const [cr, cg, cb] = col[i];
        Lr *= 1 - a * (1 - cr);
        Lg *= 1 - a * (1 - cg);
        Lb *= 1 - a * (1 - cb);
        keep *= 1 - a;
        sr += a * cr;
        sg += a * cg;
        sb += a * cb;
        sa += a;
      }
      P *= paperK;
      const at = (1 - keep) * TINT;
      const oa = P + (1 - P) * at;
      if (oa < 0.004) {
        data[j + 3] = 0;
        continue;
      }
      const tr = sa > 0 ? sr / sa : 0;
      const tg = sa > 0 ? sg / sa : 0;
      const tb = sa > 0 ? sb / sa : 0;
      const q = (1 - P) * at;
      data[j] = ((P * paper[0] * Lr + q * tr) / oa) * 255;
      data[j + 1] = ((P * paper[1] * Lg + q * tg) / oa) * 255;
      data[j + 2] = ((P * paper[2] * Lb + q * tb) / oa) * 255;
      data[j + 3] = oa * 255;
    }
    octx.putImageData(img, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, 0, 0, gw * S, gh * S);
    // 紙と絵の具にざらつき（描いた所だけ）
    const pat = ctx.createPattern(tile, "repeat");
    if (pat) {
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  return { render };
}
