/*
 * おまけの演出「とびだすえほん」：画面いっぱいの白紙から離れて、ななめ上から見ると、見開きの 1 まいの紙。半分に折ると、裏は緑の表紙
 * （題は「夢中」、まん中にしろ、下に 8 色の点）。もう一度ひらくと、ページの折り目から、8 色の切り絵の町がとびだす
 * （にじ・太陽・白い町と時計の塔・舞台・木・テント・花・バス・しろ）。光と紙ふぶき、はためく三角の旗、舞台の幕があいて、
 * 8 色の音ぷがのぼる。しろは、ぴょんぴょん。バスは道を走る。ぱたんととじると、表紙のしろが「またね」。
 * 本は、ぴょんとはねて、右へすべっていく。v0.44.0（2026-12-03 ユーザー「14 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。160〜920：離れる（ま上 → ななめ上から）。まん中に折り目
 * - 880〜1480：左半分が持ち上がって、右へたおれる（半分に折る）。裏の表紙が見えて、ぱたん。1500〜2050：8 色の点が、順にともる
 * - 2080〜3020：表紙をひらく。切り絵が立ち上がる（2870〜：少しゆれて、とまる）。2460〜3640：光・8 色の光の帯・紙ふぶき
 * - 3080〜3540：舞台の幕があく。3320〜5700：8 色の音ぷ（0.165 秒ごと。ドレミファソラシド）。3140〜：しろが、とぶ。バスが走る
 * - 4920〜5600：とじる（切り絵がたたまれる）。5600〜6080：表紙のしろが、ばんざい
 * - 6080〜6960：ぴょんとはねて、右へすべっていく（8 色の線）。7080 で終わり
 *
 * 作り：
 * - とびだす仕掛けは、本物の「V 字折り」の式：切り絵は、左右のページに、折り目から同じ角度でのりづけ。ページのあいだの角度が決まると、
 *   切り絵の折り目の向きが 1 つに決まる（2 本ののりしろの線の、どちらにも直角）。とじると、ページのあいだにたたまれる
 * - 切り絵（5 まい）は、はじめに 1 まいずつ描いておく（合わせて 210 万点まで。かげの形は、小さくした絵）。毎こまは、左右の半分を
 *   かたむけて（アフィン変換で）置くだけ。うしろの切り絵・ページに落ちるかげも、小さな絵をひろげて置く（やわらかくぼける）
 * - 表紙の絵は、横長の帯に分けて、遠近に合わせて置く。ページの地面・旗・幕・音ぷ・紙ふぶきは、毎こま道（パス）で描く
 * - カメラは、ひらいているあいだ、ゆっくり横へ動く（前の切り絵ほど、大きくずれる）
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, grainOver, hexRgb, lerp, rgba, rng, SCALE, smooth, span } from "./util";

const END = 7080;
const ZOOM: [number, number] = [160, 920]; // 白紙から離れる（上から → ななめ上から）
const CL1: [number, number] = [880, 1480]; // 半分に折る（表紙が見える）
const OP: [number, number] = [2080, 3020]; // ひらく（切り絵が立ち上がる）
const CL2: [number, number] = [4920, 5600]; // とじる
const OUT: [number, number] = [6080, 6960]; // すべっていく
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const FOC = 5.2; // カメラまで
const OMIN = 3.5; // とじたときの、ページのあいだの角度
const INK = "#1f2547";
const inkA = (a: number) => `rgba(31,37,71,${clamp01(a).toFixed(3)})`;

type Rows = readonly string[];
/* しろのドット絵（kazaguruma.ts・secret-story-data.ts と同じ形。c・C はバンダナ、P はほっぺ） */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BLINK = ["....kwwwwkkwkkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const YAY_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k.kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const YAY_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "...kkwwwkwwwkwwkk.", "...kkwwkwkwkwkwkk.", "....kwwwwwwwwwwk..", "....kwwwwkwkwwwk..", "....kwwwwwkwwwwk..", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
/** 0・1 立つ・2 まばたき・3・4 ばんざい */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS],
  [...HEAD, ...TAIL_A, ...BLINK, ...BODY, ...LEGS],
  [...HEAD, ...YAY_A, ...LEGS_A],
  [...HEAD, ...YAY_B, ...LEGS_A],
];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

type Ctx = CanvasRenderingContext2D;
/** 2 色を混ぜる（#rrggbb で返す。かさねて混ぜられるように） */
const mixH = (a: string, b: string, t: number) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${[0, 1, 2].map((i) => Math.round(lerp(x[i], y[i], clamp01(t)) * 255).toString(16).padStart(2, "0")).join("")}`;
};
const poly = (x: Ctx, p: readonly number[]) => {
  x.beginPath();
  for (let i = 0; i < p.length; i += 2) {
    if (i === 0) x.moveTo(p[0], p[1]);
    else x.lineTo(p[i], p[i + 1]);
  }
  x.closePath();
};
/** 角の丸い四角（y は下が正） */
const rr = (x: Ctx, l: number, t: number, w: number, h: number, r: number) => {
  x.beginPath();
  x.moveTo(l + r, t);
  x.arcTo(l + w, t, l + w, t + h, r);
  x.arcTo(l + w, t + h, l, t + h, r);
  x.arcTo(l, t + h, l, t, r);
  x.arcTo(l, t, l + w, t, r);
  x.closePath();
};
const circles = (x: Ctx, cs: readonly number[]) => {
  x.beginPath();
  for (let i = 0; i < cs.length; i += 3) {
    x.moveTo(cs[i] + cs[i + 2], cs[i + 1]);
    x.arc(cs[i], cs[i + 1], cs[i + 2], 0, TAU);
  }
};
/** いまの道を、白いふちのある切り絵にする（ふちの線・白いふち・色・内がわのかげ） */
const cut = (x: Ctx, fill: string | CanvasGradient, bw = 0.011) => {
  x.lineJoin = "round";
  x.strokeStyle = inkA(0.3);
  x.lineWidth = bw * 2 + 0.009;
  x.stroke();
  x.strokeStyle = "#ffffff";
  x.lineWidth = bw * 2;
  x.stroke();
  x.fillStyle = fill;
  x.fill();
};

/** 切り絵 1 まい（V 字に折れて、ページの折り目をまたいで立つ） */
type Layer = {
  /** 折り目の上の場所（z）と、ページの折り目からの角度 */
  g: number;
  phi: number;
  /** はば（片がわ）・高さ */
  ul: number;
  vl: number;
  art: HTMLCanvasElement;
  sh: HTMLCanvasElement;
  /** ひらききったあとの、ゆれ（おくれ） */
  lag: number;
};

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const port = H >= W * 0.95;
  const R = rng((env.seed + 41) * 5309 + 73);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;

  // ── 1. 大きさと場所（本のページのはばを 1 とする）──
  const PD = port ? 1.32 : 1; // ページのたて
  const HK = port ? 1.16 : 1; // 切り絵の高さ（たて長の画面では、少し高く）
  const HD = PD / 2;
  const UO = mini ? Math.min(W * 0.46, H * 0.52) : Math.min(W * 0.485, H * (port ? 0.42 : 0.455)); // ひらいているとき
  const UC = UO * (port ? 1.3 : 1.14); // とじているとき
  const CX = W / 2;
  const CY = H * (mini ? 0.53 : port ? 0.47 : 0.5);
  const U0 = Math.max(W / 2, Math.max(CY, H - CY) / HD) * 1.04; // はじめ（紙が画面をおおう）
  const E_OPEN = port ? 33 : 35; // ひらいているときの、見おろす角度
  const TH = 0.042; // 本の厚み（半分）
  const MG = 0.028; // 表紙が、ページより大きい分

  // ── 2. 色 ──
  const PAPER = hexRgb(env.paper).map((v) => v * 255);
  const SHD = [84, 88, 124];
  const rgb = (f: number, c: readonly number[] = PAPER) => {
    const m = f < 1 ? Math.min(0.5, (1 - f) * 0.5) : Math.min(0.5, (f - 1) * 0.9);
    const r = f < 1 ? SHD : [255, 255, 255];
    return `rgb(${Math.round(c[0] + (r[0] - c[0]) * m)},${Math.round(c[1] + (r[1] - c[1]) * m)},${Math.round(c[2] + (r[2] - c[2]) * m)})`;
  };
  const COVER = dyes[3];
  const COVER_D = mixH(COVER, INK, 0.38);
  const COVER_L = mixH(COVER, "#ffffff", 0.3);

  // ── 3. カメラ ──
  // 見おろす角度（sE・cE）と、横の向き（sY・cY）
  let sE = 1;
  let cE = 0;
  let sY = 0;
  let cY = 1;
  let U = UO;
  let LX = 0;
  let LY = 0;
  let SX = 0;
  let SY = 0;
  const proj = (x: number, y: number, z: number) => {
    const X = x - LX;
    const Y = y - LY;
    const xr = X * cY + z * sY;
    const zr = -X * sY + z * cY;
    const k = (FOC / (FOC - (Y * sE + zr * cE))) * U;
    SX = CX + xr * k;
    SY = CY - (Y * cE - zr * sE) * k;
  };

  // ── 4. 動き（時刻の式）──
  /** とじ具合（0 ひらききった・1 とじた） */
  const closed = (t: number) => {
    if (t < OP[0]) return easeInOut(span(t, CL1[0], CL1[1]));
    if (t < CL2[0]) return 1 - easeInOut(span(t, OP[0], OP[1]));
    return span(t, CL2[0], CL2[1]) ** 1.9;
  };
  let OM = Math.PI; // ページのあいだの角度
  let TT = 0; // 本の厚み
  let MM = 0; // 表紙のはみ出し
  const view = (t: number) => {
    const c = closed(t);
    OM = lerp(180, OMIN, c) * DEG;
    const bk = smooth(span(t, CL1[0], CL1[1] - 120)); // 紙 → 本
    TT = TH * bk;
    MM = MG * bk;
    const z = easeInOut(span(t, ZOOM[0], ZOOM[1]));
    const cs = smooth(c);
    const live = smooth(span(t, OP[0] + 300, OP[1]));
    const pos = span(t, OP[1] - 200, CL2[0] + 200);
    U = t < ZOOM[1] ? U0 * (UO / U0) ** z : lerp(UO, UC, cs) * (1 + 0.05 * easeInOut(pos) * (1 - cs));
    const E =
      (t < OP[0]
        ? lerp(lerp(90, 50, z), 58, cs)
        : t < CL2[0]
          ? lerp(58, E_OPEN, live)
          : lerp(E_OPEN, 58, smooth(span(t, CL2[0], CL2[1])))) * DEG;
    let yaw = lerp(-5, 6, easeInOut(pos)) * smooth(span(t, OP[1] - 500, OP[1])) * (1 - cs);
    LX = 0.5 * cs;
    LY = lerp(0, 0.22 * HK, live) * (1 - cs) + 0.03 * cs;
    // とじたときの、トン
    for (const th of [CL1[1], CL2[1]]) {
      const s = (t - th) / 1000;
      if (s > 0 && s < 0.5) LY += 0.025 * Math.exp(-9 * s) * Math.sin(s * 40);
    }
    if (t > OUT[0]) {
      const u = span(t, OUT[0], OUT[1]);
      const hop = span(u, 0, 0.3);
      LY -= 0.16 * Math.sin(Math.PI * hop);
      const s = span(u, 0.24, 1);
      LX -= (W / 2 / U + 1.1) * s ** 2.2 - 0.06 * Math.sin(Math.PI * span(u, 0.1, 0.36));
      yaw += -16 * s ** 1.5;
    }
    sE = Math.sin(E);
    cE = Math.cos(E);
    sY = Math.sin(yaw * DEG);
    cY = Math.cos(yaw * DEG);
  };

  // ── 5. 切り絵を描いておく ──
  const q0 = UO * dpr;
  const q = Math.min(q0, Math.sqrt((mini ? 2.4e5 : 2.1e6) / 4.8));
  const WHITE = "#ffffff";
  const layer = (g: number, phi: number, ul: number, vl: number, lag: number, draw: (x: Ctx) => void): Layer => {
    const art = canvas(2 * ul * q, vl * q);
    const x = art.getContext("2d");
    if (x) {
      x.scale(q, q);
      x.translate(ul, vl);
      x.lineJoin = "round";
      x.lineCap = "round";
      draw(x);
      // まん中の折り目：左は少し暗く、右は少し明るく
      x.globalCompositeOperation = "source-atop";
      const a = x.createLinearGradient(-0.34, 0, 0, 0);
      a.addColorStop(0, inkA(0.02));
      a.addColorStop(1, inkA(0.15));
      x.fillStyle = a;
      x.fillRect(-ul, -vl, ul, vl);
      const b = x.createLinearGradient(0, 0, 0.3, 0);
      b.addColorStop(0, "rgba(255,255,255,0.16)");
      b.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = b;
      x.fillRect(0, -vl, ul, vl);
      // 下の方は、少し暗い（紙の立ち上がる所）
      const d = x.createLinearGradient(0, -0.16, 0, 0);
      d.addColorStop(0, inkA(0));
      d.addColorStop(1, inkA(0.14));
      x.fillStyle = d;
      x.fillRect(-ul, -0.16, 2 * ul, 0.16);
      x.globalCompositeOperation = "source-over";
    }
    // かげの形（小さくぼかす）
    const ks = 0.22;
    const sh = canvas(2 * ul * q * ks, vl * q * ks);
    const s = sh.getContext("2d");
    if (s) {
      s.imageSmoothingEnabled = true;
      s.drawImage(art, 0, 0, sh.width, sh.height);
      s.globalCompositeOperation = "source-in";
      s.fillStyle = INK;
      s.fillRect(0, 0, sh.width, sh.height);
    }
    return { g, phi: phi * DEG, ul, vl, art, sh, lag };
  };
  const windows = (x: Ctx, l: number, b: number, nx: number, ny: number, w: number, h: number, gx: number, gy: number, col: string) => {
    x.fillStyle = col;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) x.fillRect(l + i * gx, -b - j * gy - h, w, h);
  };
  /** 家：左のはし l、はば w、かべの高さ h、屋根の高さ r */
  const house = (x: Ctx, l: number, w: number, h: number, r: number, roof: string, win: string, door: string) => {
    poly(x, [l, 0, l, -h, l + w, -h, l + w, 0]);
    cut(x, WHITE);
    windows(x, l + w * 0.16, h * 0.5, 2, 1, w * 0.24, h * 0.26, w * 0.42, 0, win);
    x.fillStyle = door;
    x.fillRect(l + w * 0.4, -h * 0.34, w * 0.22, h * 0.34);
    poly(x, [l - w * 0.1, -h, l + w * 0.5, -h - r, l + w * 1.1, -h]);
    cut(x, roof);
  };
  const tree = (x: Ctx, cx: number, h: number, r: number, col: string) => {
    poly(x, [cx - r * 0.13, 0, cx - r * 0.1, -h * 0.7, cx + r * 0.1, -h * 0.7, cx + r * 0.13, 0]);
    cut(x, "#e9dcc6", 0.008);
    circles(x, [cx, -h + r, r, cx - r * 0.62, -h + r * 1.42, r * 0.68, cx + r * 0.62, -h + r * 1.42, r * 0.68]);
    cut(x, col);
    x.fillStyle = "rgba(255,255,255,0.28)";
    x.beginPath();
    x.arc(cx - r * 0.3, -h + r * 0.75, r * 0.3, 0, TAU);
    x.fill();
  };
  /** テント：まん中 cx、はば w、高さ h、しま模様の色 */
  const tent = (x: Ctx, cx: number, w: number, h: number, col: string, col2: string) => {
    const l = cx - w / 2;
    const eave = h * 0.56;
    // 柱と、台
    poly(x, [l + w * 0.08, 0, l + w * 0.08, -eave, l + w * 0.92, -eave, l + w * 0.92, 0]);
    cut(x, "#fdf8ec", 0.009);
    rr(x, l + w * 0.04, -h * 0.27, w * 0.92, h * 0.27, 0.008);
    cut(x, col2, 0.007);
    x.fillStyle = "rgba(255,255,255,0.75)";
    x.fillRect(l + w * 0.04, -h * 0.27, w * 0.92, h * 0.055);
    // 屋根（しま）
    const top = [cx - w * 0.16, -h, cx + w * 0.16, -h];
    poly(x, [l - w * 0.06, -eave, top[0], top[1], top[2], top[3], l + w * 1.06, -eave]);
    cut(x, WHITE);
    const n = 6;
    for (let i = 0; i < n; i += 2) {
      const u0 = i / n;
      const u1 = (i + 1) / n;
      poly(x, [lerp(l - w * 0.06, l + w * 1.06, u0), -eave, lerp(top[0], top[2], u0), -h, lerp(top[0], top[2], u1), -h, lerp(l - w * 0.06, l + w * 1.06, u1), -eave]);
      x.fillStyle = col;
      x.fill();
    }
    // ふちのひらひら
    for (let i = 0; i < n; i++) {
      const a = lerp(l - w * 0.06, l + w * 1.06, i / n);
      const b = lerp(l - w * 0.06, l + w * 1.06, (i + 1) / n);
      x.beginPath();
      x.moveTo(a, -eave);
      x.lineTo(b, -eave);
      x.arc((a + b) / 2, -eave, (b - a) / 2, 0, Math.PI);
      x.closePath();
      x.fillStyle = i % 2 ? WHITE : col;
      x.fill();
      x.strokeStyle = inkA(0.22);
      x.lineWidth = 0.005;
      x.stroke();
    }
  };

  const LAYERS: Layer[] = [];
  // 0：8 色のにじと、雲・太陽
  {
    const r0 = port ? 0.87 : 0.82;
    const bw = 0.053;
    const arc = (x: Ctx, ro: number, ri: number) => {
      x.beginPath();
      x.ellipse(0, 0, ro, ro * HK, 0, Math.PI, 0);
      x.ellipse(0, 0, ri, ri * HK, 0, 0, Math.PI, true);
      x.closePath();
    };
    LAYERS.push(
      layer(-0.36 * PD, 98, 0.98, r0 * HK + 0.07, 0, (x) => {
        // 太陽
        const sx = 0.72;
        const sy = -r0 * HK * 0.86;
        x.beginPath();
        for (let i = 0; i < 24; i++) {
          const an = (i / 24) * TAU;
          const rs = i % 2 ? 0.088 : 0.125;
          x.lineTo(sx + Math.cos(an) * rs, sy + Math.sin(an) * rs);
        }
        x.closePath();
        cut(x, dyes[2], 0.009);
        x.fillStyle = mixH(dyes[1], "#ffffff", 0.25);
        x.beginPath();
        x.arc(sx, sy, 0.066, 0, TAU);
        x.fill();
        // にじ
        arc(x, r0, r0 - 8 * bw);
        cut(x, WHITE, 0.014);
        for (let i = 0; i < 8; i++) {
          arc(x, r0 - i * bw - 0.004, r0 - (i + 1) * bw + 0.004);
          x.fillStyle = dyes[i];
          x.fill();
        }
        // 雲
        for (const s of [-1, 1]) {
          circles(x, [s * 0.7, -0.1, 0.11, s * 0.56, -0.07, 0.08, s * 0.84, -0.06, 0.085, s * 0.66, -0.2, 0.07, s * 0.77, -0.17, 0.06]);
          cut(x, "#fdfeff", 0.008);
        }
        circles(x, [-0.5, -r0 * HK * 0.92, 0.05, -0.43, -r0 * HK * 0.94, 0.065, -0.35, -r0 * HK * 0.915, 0.048]);
        cut(x, "#fdfeff", 0.008);
      }),
    );
  }
  // 1：白い町（校舎・時計・家）
  const TW = 0.46 * HK; // 時計の塔の高さ
  LAYERS.push(
    layer(-0.2 * PD, 104, 0.97, TW + 0.16 * HK + 0.06, 1, (x) => {
      house(x, -0.9, 0.2, 0.2 * HK, 0.13, dyes[0], dyes[4], dyes[1]);
      house(x, -0.64, 0.19, 0.27 * HK, 0.12, dyes[5], dyes[2], dyes[7]);
      house(x, 0.46, 0.19, 0.25 * HK, 0.13, dyes[1], dyes[4], dyes[6]);
      house(x, 0.71, 0.2, 0.2 * HK, 0.12, dyes[6], dyes[2], dyes[3]);
      // 校舎
      const sh = 0.34 * HK;
      poly(x, [-0.4, 0, -0.4, -sh, 0.4, -sh, 0.4, 0]);
      cut(x, WHITE);
      for (const l of [-0.365, 0.102]) {
        windows(x, l, 0.2 * HK, 4, 1, 0.048, 0.07, 0.072, 0, dyes[4]);
        windows(x, l, 0.07 * HK, 4, 1, 0.048, 0.07, 0.072, 0, mixH(dyes[4], "#ffffff", 0.3));
      }
      x.fillStyle = mixH(dyes[5], "#ffffff", 0.2);
      x.fillRect(-0.4, -sh, 0.8, 0.026);
      // 時計の塔
      poly(x, [-0.11, 0, -0.11, -TW, 0.11, -TW, 0.11, 0]);
      cut(x, "#fbfbff");
      poly(x, [-0.145, -TW, 0, -TW - 0.14 * HK, 0.145, -TW]);
      cut(x, dyes[7]);
      const cy = -TW + 0.075;
      x.beginPath();
      x.arc(0, cy, 0.052, 0, TAU);
      cut(x, WHITE, 0.004);
      x.strokeStyle = INK;
      x.lineWidth = 0.011;
      x.beginPath();
      x.moveTo(0, cy - 0.035);
      x.lineTo(0, cy);
      x.lineTo(0.026, cy + 0.013);
      x.stroke();
      rr(x, -0.045, -0.12, 0.09, 0.13, 0.03);
      x.fillStyle = dyes[1];
      x.fill();
      // 旗ざお
      x.strokeStyle = inkA(0.6);
      x.lineWidth = 0.008;
      x.beginPath();
      x.moveTo(0, -TW - 0.14 * HK);
      x.lineTo(0, -TW - 0.14 * HK - 0.055);
      x.stroke();
    }),
  );
  // 2：舞台と木
  const STAGE_W = 0.31;
  const STAGE_H = 0.4 * HK;
  LAYERS.push(
    layer(-0.03 * PD, 97, 0.94, STAGE_H + 0.1, 2, (x) => {
      tree(x, -0.82, 0.3 * HK, 0.1, dyes[3]);
      tree(x, -0.6, 0.36 * HK, 0.115, mixH(dyes[3], dyes[2], 0.4));
      tree(x, 0.6, 0.34 * HK, 0.11, dyes[3]);
      tree(x, 0.82, 0.3 * HK, 0.1, mixH(dyes[3], dyes[4], 0.35));
      // 舞台のおく
      poly(x, [-STAGE_W, 0, -STAGE_W, -STAGE_H, STAGE_W, -STAGE_H, STAGE_W, 0]);
      cut(x, mixH(dyes[5], INK, 0.25));
      // 光の帯
      x.fillStyle = rgba(dyes[2], 0.35);
      poly(x, [-0.16, -STAGE_H, -0.1, -STAGE_H, 0.1, -0.07, -0.08, -0.07]);
      x.fill();
      poly(x, [0.16, -STAGE_H, 0.1, -STAGE_H, -0.1, -0.07, 0.08, -0.07]);
      x.fill();
      // 星
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI * (0.14 + (0.72 * i) / 7);
        const px = Math.cos(a) * 0.2;
        const py = -0.12 + Math.sin(a) * 0.17 * HK;
        x.beginPath();
        for (let k = 0; k < 10; k++) {
          const b = -Math.PI / 2 + (k / 10) * TAU;
          const rd = k % 2 ? 0.009 : 0.02;
          x.lineTo(px + Math.cos(b) * rd, py + Math.sin(b) * rd);
        }
        x.closePath();
        x.fillStyle = dyes[i];
        x.fill();
      }
      // 床
      poly(x, [-STAGE_W - 0.04, 0, -STAGE_W - 0.02, -0.075, STAGE_W + 0.02, -0.075, STAGE_W + 0.04, 0]);
      cut(x, mixH(dyes[6], "#ffffff", 0.1), 0.008);
      x.fillStyle = "rgba(255,255,255,0.5)";
      x.fillRect(-STAGE_W - 0.02, -0.075, 2 * STAGE_W + 0.04, 0.016);
      // 柱
      for (const s of [-1, 1]) {
        rr(x, s * STAGE_W - 0.022, -STAGE_H, 0.044, STAGE_H, 0.008);
        cut(x, WHITE, 0.006);
      }
      // 上の看板
      rr(x, -STAGE_W - 0.05, -STAGE_H - 0.075, 2 * STAGE_W + 0.1, 0.1, 0.02);
      cut(x, dyes[2], 0.01);
      for (let i = 0; i < 8; i++) {
        const w = (2 * STAGE_W + 0.06) / 8;
        const l = -STAGE_W - 0.03 + i * w;
        x.beginPath();
        x.moveTo(l, -STAGE_H + 0.02);
        x.lineTo(l + w, -STAGE_H + 0.02);
        x.arc(l + w / 2, -STAGE_H + 0.02, w / 2, 0, Math.PI);
        x.closePath();
        x.fillStyle = dyes[(i * 3) % 8];
        x.fill();
        x.strokeStyle = "rgba(255,255,255,0.8)";
        x.lineWidth = 0.006;
        x.stroke();
      }
      if (!mini) {
        x.fillStyle = INK;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.font = `800 0.072px ${env.font}`;
        x.save();
        x.translate(0, -STAGE_H - 0.027);
        x.scale(0.01, 0.01);
        x.font = `800 7.4px ${env.font}`;
        x.fillText("夢中", 0, 0);
        x.restore();
      }
    }),
  );
  // 3：テント
  LAYERS.push(
    layer(0.15 * PD, 107, 0.95, 0.34 * HK, 3, (x) => {
      tent(x, -0.72, 0.28, 0.27 * HK, dyes[0], dyes[1]);
      tent(x, -0.4, 0.26, 0.3 * HK, dyes[5], dyes[4]);
      tent(x, 0.4, 0.26, 0.3 * HK, dyes[7], dyes[6]);
      tent(x, 0.72, 0.28, 0.27 * HK, dyes[3], dyes[2]);
    }),
  );
  // 4：手前の草と花
  LAYERS.push(
    layer(0.25 * PD, 80, 0.95, 0.13, 4, (x) => {
      const bush = (cx: number, s: number, col: string) => {
        circles(x, [cx, -0.02 * s, 0.05 * s, cx - 0.06 * s, 0, 0.045 * s, cx + 0.06 * s, 0, 0.045 * s, cx, 0, 0.07 * s]);
        cut(x, col, 0.008);
      };
      bush(-0.86, 1.1, dyes[3]);
      bush(-0.6, 0.8, mixH(dyes[3], dyes[2], 0.35));
      bush(0.6, 0.8, mixH(dyes[3], dyes[2], 0.35));
      bush(0.88, 1.05, dyes[3]);
      for (let i = 0; i < 8; i++) {
        const px = (i < 4 ? -0.92 : 0.5) + (i % 4) * 0.125;
        const h = 0.06 + 0.03 * ((i * 7) % 3);
        x.strokeStyle = mixH(dyes[3], INK, 0.25);
        x.lineWidth = 0.007;
        x.beginPath();
        x.moveTo(px, 0);
        x.lineTo(px, -h);
        x.stroke();
        circles(x, [0, 1, 2, 3, 4].flatMap((k) => [px + Math.cos((k / 5) * TAU) * 0.015, -h + Math.sin((k / 5) * TAU) * 0.015, 0.013]));
        x.fillStyle = dyes[i];
        x.fill();
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.arc(px, -h, 0.009, 0, TAU);
        x.fill();
      }
    }),
  );
  // バス（右のページに立つ）
  const BUSW = 0.38;
  const BUSH = 0.19;
  const BUS = canvas((BUSW + 0.04) * q, (BUSH + 0.03) * q);
  {
    const x = BUS.getContext("2d");
    if (x) {
      x.scale(q, q);
      x.translate(0.02, BUSH + 0.015);
      x.lineJoin = "round";
      rr(x, 0, -BUSH, BUSW, BUSH - 0.03, 0.035);
      cut(x, dyes[1], 0.01);
      x.fillStyle = "#ffffff";
      x.fillRect(0.008, -BUSH * 0.46, BUSW - 0.016, 0.02);
      x.fillStyle = dyes[0];
      x.fillRect(0.008, -BUSH * 0.36, BUSW - 0.016, 0.012);
      for (let i = 0; i < 5; i++) {
        rr(x, 0.018 + i * 0.07, -BUSH + 0.022, 0.056, 0.062, 0.01);
        x.fillStyle = i === 0 ? "#ffffff" : mixH(dyes[4], "#ffffff", 0.35);
        x.fill();
        x.strokeStyle = inkA(0.3);
        x.lineWidth = 0.005;
        x.stroke();
      }
      x.fillStyle = dyes[2];
      x.beginPath();
      x.arc(0.016, -0.058, 0.012, 0, TAU);
      x.fill();
      for (const px of [0.085, BUSW - 0.085]) {
        x.beginPath();
        x.arc(px, -0.03, 0.034, 0, TAU);
        x.fillStyle = INK;
        x.fill();
        x.beginPath();
        x.arc(px, -0.03, 0.015, 0, TAU);
        x.fillStyle = "#e8ecf6";
        x.fill();
      }
    }
  }
  // しろ（切り絵。白いふちをつける）
  const pal: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
  const SPX = Math.max(2, Math.round((UC * dpr * 0.42) / 18)); // しろの 1 マスの点の数
  const SHIRO = POSES.map((rows) => {
    const c = canvas(20 * SPX, (rows.length + 1) * SPX);
    const x = c.getContext("2d");
    if (x) {
      x.fillStyle = "#ffffff";
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) if (pal[row[i]]) x.fillRect(i * SPX, j * SPX, 3 * SPX, 2 * SPX);
      });
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const f = pal[row[i]];
          if (!f) continue;
          x.fillStyle = f;
          x.fillRect((i + 1) * SPX, (j + 1) * SPX, SPX, SPX);
        }
      });
    }
    return c;
  });
  // 表紙
  const CW = 1 + MG;
  const CH = PD + 2 * MG;
  const qc = Math.min(UC * dpr, Math.sqrt((mini ? 6e4 : 6e5) / (CW * CH)));
  const COV = canvas(CW * qc, CH * qc);
  const PLATE = { x: 0.2, y: CH * 0.11, w: 0.66, h: CH * 0.25 };
  {
    const x = COV.getContext("2d");
    if (x) {
      x.scale(qc, qc);
      const g = x.createLinearGradient(0, 0, CW, CH);
      g.addColorStop(0, COVER_L);
      g.addColorStop(0.4, COVER);
      g.addColorStop(1, mixH(COVER, INK, 0.12));
      x.fillStyle = g;
      x.fillRect(0, 0, CW, CH);
      // 布の目
      if (!mini) grainOver(x, CW, CH, 0.9);
      // 背
      x.fillStyle = COVER_D;
      x.fillRect(0, 0, 0.075, CH);
      x.fillStyle = "rgba(255,255,255,0.28)";
      x.fillRect(0.075, 0, 0.01, CH);
      x.fillStyle = inkA(0.16);
      x.fillRect(0.085, 0, 0.02, CH);
      // わく
      x.strokeStyle = "rgba(255,255,255,0.85)";
      x.lineWidth = 0.012;
      rr(x, 0.135, 0.05, CW - 0.185, CH - 0.1, 0.05);
      x.stroke();
      // 角のかざり（8 色の三角）
      [
        [0.135, 0.05, 1, 1],
        [CW - 0.05, 0.05, -1, 1],
        [0.135, CH - 0.05, 1, -1],
        [CW - 0.05, CH - 0.05, -1, -1],
      ].forEach(([px, py, dx, dy], i) => {
        poly(x, [px, py, px + 0.1 * dx, py, px, py + 0.1 * dy]);
        x.fillStyle = dyes[[0, 2, 5, 7][i]];
        x.fill();
        x.strokeStyle = "#ffffff";
        x.lineWidth = 0.01;
        x.stroke();
      });
      // 題の紙
      rr(x, PLATE.x + 0.008, PLATE.y + 0.014, PLATE.w, PLATE.h, 0.035);
      x.fillStyle = inkA(0.22);
      x.fill();
      rr(x, PLATE.x, PLATE.y, PLATE.w, PLATE.h, 0.035);
      x.fillStyle = "#fffdf6";
      x.fill();
      x.strokeStyle = INK;
      x.lineWidth = 0.014;
      x.stroke();
      x.fillStyle = INK;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.save();
      x.translate(PLATE.x + PLATE.w / 2, PLATE.y + PLATE.h * 0.52);
      const fs = Math.min(PLATE.h * 0.7, PLATE.w * 0.34);
      x.scale(0.01, 0.01);
      x.font = `${mini ? 800 : 400} ${(fs * 100).toFixed(1)}px ${mini ? env.font : env.pixelFont}`;
      x.fillText("夢", -fs * 58, 0);
      x.fillText("中", fs * 58, 0);
      x.restore();
    }
  }

  // ── 6. 本とページ ──
  const pL = () => [Math.cos(OM), Math.sin(OM)] as const;
  /** ページの上の点（side 1 右・-1 左。u は折り目から外へ、z は手前へ、off は紙の面からの高さ） */
  const pg = (side: number, u: number, z: number, off = 0) => {
    if (side > 0) proj(u, off, z);
    else {
      const [c, s] = pL();
      proj(u * c + off * s, u * s - off * c, z);
    }
  };
  const quad = (ctx: Ctx, p: readonly (readonly [number, number, number, number])[]) => {
    ctx.beginPath();
    p.forEach(([side, u, z, off], i) => {
      pg(side, u, z, off);
      if (i === 0) ctx.moveTo(SX, SY);
      else ctx.lineTo(SX, SY);
    });
    ctx.closePath();
  };
  /** ページの四角の、画面での向き（左のページの中が見えるとき、マイナス） */
  const insideSeen = () => {
    const p: number[] = [];
    for (const [u, z] of [
      [0, -HD],
      [1, -HD],
      [1, HD],
      [0, HD],
    ]) {
      pg(-1, u, z);
      p.push(SX, SY);
    }
    let a = 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1];
    }
    return a < 0;
  };
  /** 紙の面の明るさ（左のページの角度で） */
  const lightL = () => {
    // 光は、左上の手前から
    const n = [Math.sin(OM), -Math.cos(OM)];
    return 0.72 + 0.34 * Math.max(0, n[0] * -0.35 + n[1] * 0.93);
  };
  const strokeEdge = (ctx: Ctx, a: number) => {
    ctx.strokeStyle = inkA(a);
    ctx.lineWidth = Math.max(0.7, U * 0.004);
    ctx.stroke();
  };
  const page = (ctx: Ctx, side: number, g: number, printed: boolean) => {
    const f = side > 0 ? 1 - 0.1 * g * smooth(1 - OM / Math.PI) : lerp(1, lightL(), g);
    quad(ctx, [
      [side, 0, -HD, 0],
      [side, 1, -HD, 0],
      [side, 1, HD, 0],
      [side, 0, HD, 0],
    ]);
    pg(side, 0, 0);
    const gx = SX;
    const gy = SY;
    pg(side, 0.55, 0);
    let ddx = SX - gx;
    let ddy = SY - gy;
    const dl = Math.hypot(ddx, ddy);
    let fill: string | CanvasGradient = rgb(f);
    if (dl > 2 && g > 0) {
      ddx /= dl;
      ddy /= dl;
      const lg = ctx.createLinearGradient(gx, gy, gx + ddx * dl, gy + ddy * dl);
      lg.addColorStop(0, rgb(f - 0.24 * g));
      lg.addColorStop(0.1, rgb(f - 0.09 * g));
      lg.addColorStop(0.32, rgb(f - 0.02 * g));
      lg.addColorStop(1, rgb(f + 0.02 * g));
      fill = lg;
    }
    ctx.fillStyle = fill;
    ctx.fill();
    // となりのページとのすき間が見えないように、同じ色でふちどる
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (g > 0) strokeEdge(ctx, 0.3 * g);
    if (printed) ground(ctx, side);
  };
  /** ページに印刷された地面（草・道・花） */
  const DOTS = Array.from({ length: mini ? 10 : 34 }, (_, i) => ({ s: i % 2 ? 1 : -1, u: 0.08 + 0.84 * R(), z: -0.42 + 0.62 * R(), c: i % 8, r: 0.007 + 0.007 * R() }));
  const wavy = (ctx: Ctx, side: number, z0: number, z1: number, u0: number, u1: number, amp: number, ph: number) => {
    const N = mini ? 8 : 16;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const u = lerp(u0, u1, i / N);
      pg(side, u, (z0 + amp * Math.sin(u * 9 + ph)) * PD);
      if (i === 0) ctx.moveTo(SX, SY);
      else ctx.lineTo(SX, SY);
    }
    for (let i = N; i >= 0; i--) {
      const u = lerp(u0, u1, i / N);
      pg(side, u, (z1 + amp * Math.sin(u * 7 + ph + 2)) * PD);
      ctx.lineTo(SX, SY);
    }
    ctx.closePath();
  };
  const ground = (ctx: Ctx, side: number) => {
    const dim = side > 0 ? 1 : lightL();
    wavy(ctx, side, -0.44, 0.31, 0, 0.965, 0.006, side > 0 ? 0 : 3);
    ctx.fillStyle = mixH(mixH(dyes[3], "#ffffff", 0.58), INK, 0.14 * (1 - dim));
    ctx.fill();
    wavy(ctx, side, -0.44, -0.1, 0, 0.965, 0.006, side > 0 ? 0 : 3);
    ctx.fillStyle = rgba(dyes[3], 0.18);
    ctx.fill();
    // 舞台へつづく道
    quad(ctx, [
      [side, 0, -0.03 * PD, 0],
      [side, 0.2, -0.03 * PD, 0],
      [side, 0.15, 0.33 * PD, 0],
      [side, 0, 0.33 * PD, 0],
    ]);
    ctx.fillStyle = "rgba(255,252,240,0.9)";
    ctx.fill();
    // バスの道
    wavy(ctx, side, 0.325, 0.465, 0, 0.965, 0.003, 1);
    ctx.fillStyle = mixH("#c9d3e6", "#ffffff", 0.35);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = Math.max(0.8, U * 0.012);
    ctx.setLineDash([U * 0.05, U * 0.04]);
    ctx.beginPath();
    pg(side, 0.02, 0.395 * PD);
    ctx.moveTo(SX, SY);
    pg(side, 0.94, 0.395 * PD);
    ctx.lineTo(SX, SY);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const d of DOTS) {
      if (d.s !== side) continue;
      pg(side, d.u, d.z * PD);
      ctx.fillStyle = dyes[d.c];
      ctx.beginPath();
      ctx.ellipse(SX, SY, d.r * U, d.r * U * 0.7, 0, 0, TAU);
      ctx.fill();
    }
    // 折り目のそばの、かげ
    pg(side, 0, 0);
    const gx = SX;
    const gy = SY;
    pg(side, 0.12, 0);
    const lg = ctx.createLinearGradient(gx, gy, SX, SY);
    lg.addColorStop(0, inkA(0.22));
    lg.addColorStop(0.35, inkA(0.08));
    lg.addColorStop(1, inkA(0));
    quad(ctx, [
      [side, 0, -HD, 0],
      [side, 0.12, -HD, 0],
      [side, 0.12, HD, 0],
      [side, 0, HD, 0],
    ]);
    ctx.fillStyle = lg;
    ctx.fill();
  };
  /** 本の厚み（手前の面）と、表紙のはみ出し */
  const block = (ctx: Ctx, side: number) => {
    if (TT <= 0) return;
    quad(ctx, [
      [side, 0, HD, 0],
      [side, 1, HD, 0],
      [side, 1, HD, -TT],
      [side, 0, HD, -TT],
    ]);
    ctx.fillStyle = rgb(0.86);
    ctx.fill();
    ctx.strokeStyle = inkA(0.16);
    ctx.lineWidth = Math.max(0.5, U * 0.0025);
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      pg(side, 0, HD, (-TT * i) / 4);
      ctx.moveTo(SX, SY);
      pg(side, 1, HD, (-TT * i) / 4);
      ctx.lineTo(SX, SY);
    }
    ctx.stroke();
  };
  const board = (ctx: Ctx, side: number) => {
    if (MM <= 0) return;
    const b = 0.016;
    quad(ctx, [
      [side, 0, -HD - MM, -TT],
      [side, 1 + MM, -HD - MM, -TT],
      [side, 1 + MM, HD + MM, -TT],
      [side, 0, HD + MM, -TT],
    ]);
    ctx.fillStyle = COVER_D;
    ctx.fill();
    quad(ctx, [
      [side, 0, HD + MM, -TT],
      [side, 1 + MM, HD + MM, -TT],
      [side, 1 + MM, HD + MM, -TT - b],
      [side, 0, HD + MM, -TT - b],
    ]);
    ctx.fillStyle = COVER;
    ctx.fill();
    strokeEdge(ctx, 0.35);
  };
  /** 表紙（外がわ）。絵を、横長の帯に分けて置く（遠近） */
  const cover = (ctx: Ctx, t: number) => {
    const off = -TT - 0.004;
    const N = mini ? 8 : Math.max(12, Math.min(26, Math.round((U * PD) / 14)));
    const outer: [number, number, number, number][] = [
      [-1, 0, -HD - MM, off],
      [-1, 1 + MM, -HD - MM, off],
      [-1, 1 + MM, HD + MM, off],
      [-1, 0, HD + MM, off],
    ];
    ctx.save();
    quad(ctx, outer);
    ctx.fillStyle = COVER;
    ctx.fill();
    ctx.clip();
    const ch = COV.height / N;
    const mid = (1 + MM) / 2;
    for (let j = 0; j < N; j++) {
      const z0 = lerp(-HD - MM, HD + MM, j / N);
      const z1 = lerp(-HD - MM, HD + MM, (j + 1) / N);
      pg(-1, 0, (z0 + z1) / 2, off);
      let ux = -SX;
      let uy = -SY;
      pg(-1, 1 + MM, (z0 + z1) / 2, off);
      ux = (ux + SX) / COV.width;
      uy = (uy + SY) / COV.width;
      pg(-1, mid, z0, off);
      const ax = SX;
      const ay = SY;
      pg(-1, mid, z1, off);
      const h = Math.min(ch + 1, COV.height - j * ch);
      ctx.save();
      ctx.transform(ux, uy, (SX - ax) / ch, (SY - ay) / ch, ax - (ux * COV.width) / 2, ay - (uy * COV.width) / 2);
      ctx.drawImage(COV, 0, j * ch, COV.width, h, 0, 0, COV.width, h);
      ctx.restore();
    }
    ctx.restore();
    // しろと、8 色の点
    const onCover = (u: number, v: number, w: number, h: number, draw: () => void) => {
      const z0 = -HD - MM + v;
      pg(-1, u, z0, off);
      const ax = SX;
      const ay = SY;
      pg(-1, u + w, z0, off);
      const bx = SX;
      const by = SY;
      pg(-1, u, z0 + h, off);
      ctx.save();
      ctx.transform((bx - ax) / w, (by - ay) / w, (SX - ax) / h, (SY - ay) / h, ax, ay);
      draw();
      ctx.restore();
    };
    const last = t > CL2[0];
    const jump = last ? Math.abs(Math.sin((t - CL2[1]) / 130)) * 0.03 * smooth(span(t, CL2[1], CL2[1] + 80)) * (1 - smooth(span(t, OUT[0] - 120, OUT[0]))) : 0;
    const sw = 0.44;
    const k = last ? 3 + (Math.floor(t / 120) % 2) : (t > 1680 && t < 1780) || (t > 1860 && t < 1940) ? 2 : Math.floor(t / 260) % 2;
    const img = SHIRO[k];
    const sh = (sw * img.height) / img.width;
    onCover(PLATE.x + PLATE.w / 2 - sw / 2, CH * 0.45 - jump, sw, sh, () => {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, 0, 0, sw, sh);
    });
    for (let i = 0; i < 8; i++) {
      const on = last ? 1 : smooth(span(t, CL1[1] + 20 + i * 62, CL1[1] + 110 + i * 62));
      const u = PLATE.x + PLATE.w * (0.06 + (0.88 * i) / 7);
      pg(-1, u, -HD - MM + CH * 0.9, off);
      const rd = U * 0.022 * (on < 1 ? 0.7 + 0.9 * Math.sin(Math.PI * on * 0.75) : 1);
      ctx.beginPath();
      ctx.arc(SX, SY, rd, 0, TAU);
      ctx.fillStyle = on > 0 ? dyes[i] : "rgba(255,255,255,0.6)";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = U * 0.008;
      ctx.stroke();
    }
    // 明るさ（たおれかけのとき、少し暗い）
    const f = Math.max(0, Math.cos(OM));
    quad(ctx, outer);
    ctx.fillStyle = inkA(0.26 * (1 - f));
    ctx.fill();
    strokeEdge(ctx, 0.45);
  };

  // ── 7. 切り絵の立ち上がり（V 字折りの式）──
  const RR = [0, 0, 0];
  const RL = [0, 0, 0];
  const CC = [0, 0, 0];
  /** ひらききったあとの、ぽよん */
  const wob = (lag: number, t: number) => {
    const s = (t - (OP[1] - 170 + lag * 28)) / 1000;
    return s <= 0 ? 0 : 0.3 * Math.exp(-4.6 * s) * Math.sin(s * 19);
  };
  const frame = (phi: number, lag: number, t: number) => {
    const s = Math.sin(phi);
    const k = Math.cos(phi);
    const [c, n] = pL();
    RR[0] = s;
    RR[1] = 0;
    RR[2] = k;
    RL[0] = s * c;
    RL[1] = s * n;
    RL[2] = k;
    const th = OM / 2;
    const ak = Math.abs(k);
    const x = ak * Math.cos(th);
    const y = ak * Math.sin(th);
    const z = -Math.sign(k) * s * Math.cos(th);
    const l = Math.hypot(x, y, z) || 1;
    const w = wob(lag, t) * smooth(span(OM / DEG, 150, 178));
    CC[0] = x / l;
    CC[1] = (y / l) * Math.cos(w) - (z / l) * Math.sin(w);
    CC[2] = (z / l) * Math.cos(w) + (y / l) * Math.sin(w);
  };
  /** 切り絵の上の点（u は折り目から：右が正、v は高さ） */
  const lp = (g: number, u: number, v: number, out = 0) => {
    const r = u >= 0 ? RR : RL;
    const a = Math.abs(u);
    proj(r[0] * a + CC[0] * v, r[1] * a + CC[1] * v, g + r[2] * a + CC[2] * v + out);
  };
  const halves = (ctx: Ctx, g: number, ul: number, vl: number, img: HTMLCanvasElement, dx: number, dy: number, lift = 0) => {
    for (const side of [-1, 1]) {
      lp(g, 0, lift);
      const ox = SX;
      const oy = SY;
      lp(g, side * ul, lift);
      const ux = ((SX - ox) / ul) * side;
      const uy = ((SY - oy) / ul) * side;
      lp(g, 0, vl + lift);
      const vx = (SX - ox) / vl;
      const vy = (SY - oy) / vl;
      ctx.save();
      ctx.transform(ux, uy, -vx, -vy, ox + dx, oy + dy);
      const hw = img.width / 2;
      if (side < 0) ctx.drawImage(img, 0, 0, hw, img.height, -ul, -vl, ul, vl);
      else ctx.drawImage(img, hw, 0, hw, img.height, 0, -vl, ul, vl);
      ctx.restore();
    }
  };
  /** ページに落ちるかげ（side のページに、全部の切り絵のかげ） */
  const floorShadow = (ctx: Ctx, side: number, al: number) => {
    ctx.save();
    quad(ctx, [
      [side, 0, -HD, 0],
      [side, 1, -HD, 0],
      [side, 1, HD, 0],
      [side, 0, HD, 0],
    ]);
    ctx.clip();
    ctx.globalAlpha = al;
    const T = ctx.getTransform();
    for (const l of LAYERS) {
      const s = Math.sin(l.phi);
      const k = Math.cos(l.phi);
      pg(side, 0, l.g);
      const ox = SX;
      const oy = SY;
      pg(side, s * l.ul, l.g + k * l.ul);
      const ux = ((SX - ox) / l.ul) * side;
      const uy = ((SY - oy) / l.ul) * side;
      pg(side, side * 0.22 * l.vl, l.g - 0.42 * l.vl);
      ctx.transform(ux, uy, -(SX - ox) / l.vl, -(SY - oy) / l.vl, ox, oy);
      const hw = l.sh.width / 2;
      if (side < 0) ctx.drawImage(l.sh, 0, 0, hw, l.sh.height, -l.ul, -l.vl, l.ul, l.vl);
      else ctx.drawImage(l.sh, hw, 0, hw, l.sh.height, 0, -l.vl, l.ul, l.vl);
      ctx.setTransform(T);
    }
    ctx.restore();
  };

  // ── 8. 旗・幕・バス・しろ・音ぷ ──
  const FLAGS: { a: [number, number, number]; b: [number, number, number]; n: number; c0: number; sag: number }[] = [
    { a: [2, -STAGE_W - 0.03, STAGE_H + 0.03], b: [3, -0.5, 0.3 * HK], n: 5, c0: 0, sag: 0.06 },
    { a: [2, STAGE_W + 0.03, STAGE_H + 0.03], b: [3, 0.5, 0.3 * HK], n: 5, c0: 3, sag: 0.06 },
    { a: [1, 0, TW + 0.16 * HK], b: [1, -0.82, 0.2 * HK + 0.13], n: 8, c0: 0, sag: 0.1 },
    { a: [1, 0, TW + 0.16 * HK], b: [1, 0.82, 0.2 * HK + 0.12], n: 8, c0: 4, sag: 0.1 },
  ];
  const layerPt = (i: number, u: number, v: number, t: number) => {
    const l = LAYERS[i];
    frame(l.phi, l.lag, t);
    lp(l.g, u, v, 0.01);
  };
  const garland = (ctx: Ctx, f: (typeof FLAGS)[number], t: number) => {
    layerPt(f.a[0], f.a[1], f.a[2], t);
    const ax = SX;
    const ay = SY;
    layerPt(f.b[0], f.b[1], f.b[2], t);
    const bx = SX;
    const by = SY;
    const sag = f.sag * U;
    const at = (p: number) => [lerp(ax, bx, p), lerp(ay, by, p) + sag * 4 * p * (1 - p) * (1 + 0.1 * Math.sin(t / 260 + f.c0))] as const;
    ctx.strokeStyle = inkA(0.45);
    ctx.lineWidth = Math.max(0.6, U * 0.005);
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const [x, y] = at(i / 12);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    for (let i = 0; i < f.n; i++) {
      const p0 = (i + 0.2) / f.n;
      const p1 = (i + 0.8) / f.n;
      const [x0, y0] = at(p0);
      const [x1, y1] = at(p1);
      const w = 0.35 * Math.sin(t / 130 + i * 0.9 + f.c0);
      const h = U * 0.062;
      const tx = (x0 + x1) / 2 + w * h * 0.8;
      const ty = (y0 + y1) / 2 + h * (1 - 0.18 * w * w);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.quadraticCurveTo((x1 + tx) / 2 + w * h * 0.3, (y1 + ty) / 2, tx, ty);
      ctx.quadraticCurveTo((x0 + tx) / 2 + w * h * 0.3, (y0 + ty) / 2, x0, y0);
      ctx.closePath();
      ctx.fillStyle = dyes[(f.c0 + i) % 8];
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = Math.max(0.5, U * 0.005);
      ctx.stroke();
    }
  };
  /** 舞台の幕（さっとひらく） */
  const curtain = (ctx: Ctx, t: number) => {
    const o = easeInOut(span(t, OP[1] + 60, OP[1] + 520));
    const l = LAYERS[2];
    frame(l.phi, l.lag, t);
    for (const side of [-1, 1]) {
      const u0 = lerp(0, STAGE_W - 0.1, o);
      const u1 = STAGE_W - 0.018;
      ctx.beginPath();
      const N = 6;
      lp(l.g, side * u0, STAGE_H - 0.02, 0.004);
      ctx.moveTo(SX, SY);
      lp(l.g, side * u1, STAGE_H - 0.02, 0.004);
      ctx.lineTo(SX, SY);
      for (let i = N; i >= 0; i--) {
        const u = lerp(u0, u1, i / N);
        lp(l.g, side * u, 0.085 + (i % 2 ? 0.012 : 0) + o * 0.05 * (1 - i / N), 0.004);
        ctx.lineTo(SX, SY);
      }
      ctx.closePath();
      ctx.fillStyle = side < 0 ? mixH(dyes[0], INK, 0.08) : dyes[0];
      ctx.fill();
      ctx.strokeStyle = inkA(0.2);
      ctx.lineWidth = Math.max(0.6, U * 0.005);
      ctx.beginPath();
      for (let i = 1; i < N; i++) {
        const u = lerp(u0, u1, i / N);
        lp(l.g, side * u, STAGE_H - 0.03, 0.004);
        ctx.moveTo(SX, SY);
        lp(l.g, side * u, 0.1 + o * 0.05 * (1 - i / N), 0.004);
        ctx.lineTo(SX, SY);
      }
      ctx.stroke();
    }
  };
  const drawBus = (ctx: Ctx, t: number) => {
    const up = smooth(span(OM / DEG, 70, 178));
    const be = up * 90 * DEG + wob(4, t) * 0.5 * smooth(span(OM / DEG, 150, 178));
    const go = easeInOut(span(t, OP[1] - 40, CL2[0] - 300));
    const bx = lerp(0.58, 0.2, go);
    const z = 0.43 * PD;
    const hop = go > 0 && go < 1 ? Math.abs(Math.sin(t / 95)) * 0.007 : 0;
    const w = BUSW + 0.04;
    const h = BUSH + 0.03;
    proj(bx, hop * Math.sin(be), z);
    const ox = SX;
    const oy = SY;
    proj(bx + w, hop * Math.sin(be), z);
    const ux = (SX - ox) / w;
    const uy = (SY - oy) / w;
    proj(bx, Math.sin(be) * h + hop, z - Math.cos(be) * h);
    ctx.save();
    ctx.transform(ux, uy, -(SX - ox) / h, -(SY - oy) / h, ox, oy);
    ctx.globalAlpha = 0.16 * up;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(w / 2 + 0.02, -0.006, w * 0.5, 0.02, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.drawImage(BUS, 0, 0, BUS.width, BUS.height, 0, -h, w, h);
    ctx.restore();
  };
  const SH_H = 0.27;
  const shiroG = 0.34 * PD;
  const drawShiro = (ctx: Ctx, t: number) => {
    const phi = 84 * DEG;
    frame(phi, 5, t);
    const s = (t - OP[1] - 120) / 1000;
    let k = Math.floor(t / 240) % 2;
    let lift = 0;
    if (s > 0 && t < CL2[0] - 80) {
      const p = (s / 0.42) % 1;
      const n = Math.floor(s / 0.42);
      const on = n < 3 || (n > 3 && n % 3 !== 0);
      if (on) {
        lift = 0.1 * Math.sin(Math.PI * p);
        k = 3 + (Math.floor(t / 110) % 2);
      } else k = p > 0.4 && p < 0.65 ? 2 : k;
    }
    const img = SHIRO[k];
    const vl = SH_H * (img.height / SHIRO[0].height);
    const ul = (vl * img.width) / img.height / 2;
    // 足もとのかげ
    lp(shiroG, 0, 0);
    ctx.globalAlpha = 0.2 * smooth(span(OM / DEG, 120, 178)) * (1 - lift * 5);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(SX, SY, U * 0.1, U * 0.03, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    halves(ctx, shiroG, ul, vl, img, 0, 0, lift);
  };
  /** 音ぷ（舞台から、8 色がのぼっていく） */
  const NOTE0 = OP[1] + 300;
  const NGAP = 165;
  const musicNote = (ctx: Ctx, i: number, t: number) => {
    const s = (t - NOTE0 - i * NGAP) / 1000;
    const life = 1.25;
    if (s <= 0 || s >= life) return;
    const p = s / life;
    const l = LAYERS[2];
    const x = lerp(-0.2, 0.2, ((i * 5) % 8) / 7) + 0.06 * Math.sin(s * 5 + i);
    proj(x * (1 + 1.4 * p), 0.2 + 0.95 * easeOut(p, 1.5), l.g + 0.05);
    const sc = U * 0.06 * (s < 0.14 ? easeOut(s / 0.14, 2) * 1.25 : s < 0.26 ? lerp(1.25, 1, (s - 0.14) / 0.12) : 1);
    ctx.save();
    ctx.translate(SX, SY);
    ctx.rotate(0.2 * Math.sin(s * 6 + i * 2));
    ctx.scale(sc, sc);
    ctx.globalAlpha = (1 - smooth((p - 0.62) / 0.38)) * (1 - smooth(span(t, CL2[0], CL2[0] + 200)));
    const path = () => {
      ctx.beginPath();
      ctx.ellipse(-0.3, 0.8, 0.5, 0.36, -0.35, 0, TAU);
      ctx.moveTo(0.1, 0.7);
      ctx.lineTo(0.1, -1);
      ctx.lineTo(0.3, -1);
      if (i % 2) ctx.quadraticCurveTo(0.5, -0.5, 0.9, -0.4);
      else ctx.lineTo(0.9, -0.85);
      if (i % 2) ctx.quadraticCurveTo(0.8, 0.1, 0.65, 0.2);
      else ctx.lineTo(0.9, -0.5);
      if (i % 2) ctx.quadraticCurveTo(0.8, -0.3, 0.3, -0.45);
      else ctx.lineTo(0.3, -0.6);
      ctx.lineTo(0.3, 0.75);
      ctx.closePath();
    };
    path();
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 0.42;
    ctx.stroke();
    ctx.fillStyle = dyes[i];
    ctx.fill();
    ctx.restore();
  };
  /** ひらいたときの光 */
  const rays = (ctx: Ctx, t: number) => {
    const u = span(t, OP[0] + 380, OP[1] + 620);
    if (u <= 0 || u >= 1 || mini) return;
    const a = Math.sin(Math.PI * u) ** 1.2;
    proj(0, 0.05, -0.05 * PD);
    const ox = SX;
    const oy = SY;
    for (let i = 0; i < 8; i++) {
      const an = -Math.PI * (0.06 + (0.88 * (i + 0.5)) / 8) + 0.05 * Math.sin(t / 300 + i);
      const w = 0.1;
      const len = U * (1.25 + 0.12 * Math.sin(i * 2.1));
      const g = ctx.createRadialGradient(ox, oy, U * 0.1, ox, oy, len);
      g.addColorStop(0, rgba(dyes[7 - i], 0.5 * a));
      g.addColorStop(1, rgba(dyes[7 - i], 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(an - w) * len, oy + Math.sin(an - w) * len);
      ctx.lineTo(ox + Math.cos(an + w) * len, oy + Math.sin(an + w) * len);
      ctx.closePath();
      ctx.fill();
    }
  };
  const glow = (ctx: Ctx, t: number) => {
    const u = span(t, OP[0] + 420, OP[1] + 520);
    if (u <= 0 || u >= 1) return;
    const a = Math.sin(Math.PI * u);
    proj(0, 0.12, 0);
    const g = ctx.createRadialGradient(SX, SY, 0, SX, SY, U * 0.95);
    g.addColorStop(0, `rgba(255,250,222,${(0.66 * a).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(255,244,200,${(0.26 * a).toFixed(3)})`);
    g.addColorStop(1, "rgba(255,244,200,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(SX, SY, U * 0.95, 0, TAU);
    ctx.fill();
  };

  /** ひらいたときの、8 色の紙ふぶき */
  const CONF = Array.from({ length: mini ? 0 : 34 }, (_, i) => {
    const a = -Math.PI * (0.16 + 0.68 * R());
    const v = 1.5 + 1.5 * R();
    return { t0: OP[1] - 210 + 220 * R(), x: 0.9 * (R() - 0.5), vx: Math.cos(a) * v * 0.62, vy: Math.sin(a) * v, s: 0.014 + 0.012 * R(), rot: R() * TAU, sp: (R() - 0.5) * 12, fl: 4 + 6 * R(), c: i % 8, life: 1.5 + 0.7 * R() };
  });
  const confetti = (ctx: Ctx, t: number) => {
    proj(0, 0.12, 0);
    const ox = SX;
    const oy = SY;
    for (const f of CONF) {
      const s = (t - f.t0) / 1000;
      if (s <= 0 || s >= f.life) continue;
      const e = (1 - Math.exp(-2.3 * s)) / 2.3;
      const x = ox + U * (f.x + f.vx * e * 1.2 + 0.03 * Math.sin(s * 5 + f.rot));
      const y = oy + U * (f.vy * e * 1.25 + 0.2 * s * s + 0.12 * s);
      const th = f.rot + f.sp * s;
      const hw = f.s * U * (0.25 + 0.75 * Math.abs(Math.cos(f.fl * s + f.rot)));
      const hh = f.s * U * 0.65;
      const c = Math.cos(th);
      const n = Math.sin(th);
      ctx.globalAlpha = 1 - smooth((s / f.life - 0.6) / 0.4);
      ctx.fillStyle = dyes[f.c];
      ctx.beginPath();
      ctx.moveTo(x - hw * c + hh * n, y - hw * n - hh * c);
      ctx.lineTo(x + hw * c + hh * n, y + hw * n - hh * c);
      ctx.lineTo(x + hw * c - hh * n, y + hw * n + hh * c);
      ctx.lineTo(x - hw * c - hh * n, y - hw * n + hh * c);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  /** 本がとじたときの、ぱたん（まわりに 8 色の短い線） */
  const puff = (ctx: Ctx, t: number, t0: number) => {
    const u = span(t, t0 - 30, t0 + 300);
    if (u <= 0 || u >= 1 || mini) return;
    proj(0.5, 0, 0);
    const ox = SX;
    const oy = SY;
    ctx.globalAlpha = 1 - u;
    ctx.lineWidth = Math.max(1.4, U * 0.014);
    const P: [number, number][] = [
      [1 + MM, -HD],
      [1 + MM, -HD * 0.3],
      [1 + MM, HD * 0.4],
      [1 + MM, HD + MM],
      [0.5, HD + MM],
      [0, HD + MM],
      [-0.04, HD * 0.2],
      [-0.04, -HD * 0.7],
    ];
    P.forEach(([x, z], i) => {
      proj(x, 0, z);
      const l = Math.hypot(SX - ox, SY - oy) || 1;
      const ax = (SX - ox) / l;
      const ay = (SY - oy) / l;
      const r1 = U * (0.05 + 0.11 * easeOut(u, 2));
      const r2 = r1 + U * 0.085 * (1 - u);
      ctx.strokeStyle = dyes[i];
      ctx.beginPath();
      ctx.moveTo(SX + ax * r1, SY + ay * r1);
      ctx.lineTo(SX + ax * r2, SY + ay * r2);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  };
  /** すべっていくときの、はやさの線 */
  const speed = (ctx: Ctx, t: number) => {
    const u = span(t, OUT[0] + 330, OUT[1] - 40);
    if (u <= 0 || u >= 1 || mini) return;
    proj(0, 0, 0);
    const bx = SX;
    ctx.globalAlpha = 0.75 * Math.sin(Math.PI * u);
    ctx.lineWidth = Math.max(1.4, U * 0.013);
    for (let i = 0; i < 8; i++) {
      proj(0, 0, lerp(-HD, HD, (i + 0.5) / 8));
      const l = U * (0.35 + 0.3 * (((i * 5) % 8) / 8)) * (0.4 + u);
      const x1 = bx - U * (0.1 + 0.12 * ((i * 3) % 4));
      ctx.strokeStyle = dyes[i];
      ctx.beginPath();
      ctx.moveTo(x1, SY);
      ctx.lineTo(x1 - l, SY);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  // ── 9. 下のページに落ちるかげ ──
  const SHN = 48;
  const SHC = canvas(SHN, SHN);
  const SHX = SHC.getContext("2d");
  const tableShadow = (ctx: Ctx, al: number) => {
    if (!SHX) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const side of [-1, 1])
      for (const [u, z] of [
        [0, -1],
        [1, -1],
        [1, 1],
        [0, 1],
      ]) {
        pg(side, u * (1 + MM), z * (HD + MM), -TT);
        x0 = Math.min(x0, SX);
        x1 = Math.max(x1, SX);
        y0 = Math.min(y0, SY);
        y1 = Math.max(y1, SY);
      }
    const pad = U * 0.1;
    x0 = Math.max(x0, -U) - pad;
    y0 = Math.max(y0, -U) - pad;
    x1 = Math.min(x1, W + U) + pad;
    y1 = Math.min(y1, H + U) + pad;
    const w = x1 - x0;
    const h = y1 - y0;
    SHX.setTransform(1, 0, 0, 1, 0, 0);
    SHX.clearRect(0, 0, SHN, SHN);
    SHX.setTransform(SHN / w, 0, 0, SHN / h, (-x0 * SHN) / w, (-y0 * SHN) / h);
    SHX.fillStyle = INK;
    for (const side of [-1, 1]) {
      quad(SHX, [
        [side, 0, -HD - MM, -TT],
        [side, 1 + MM, -HD - MM, -TT],
        [side, 1 + MM, HD + MM, -TT],
        [side, 0, HD + MM, -TT],
      ]);
      SHX.fill();
    }
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = al;
    ctx.drawImage(SHC, x0 + U * 0.025, y0 + U * 0.055, w, h);
    ctx.globalAlpha = 1;
  };

  // ── 10. 音 ──
  const notes: Note[] = [
    { t: ZOOM[0] + 40, kind: "swish", v: 0.24 },
    { t: CL1[0] + 60, kind: "swish", v: 0.3 },
    { t: CL1[1] - 30, n: -12, kind: "pop", v: 0.55 },
    { t: CL1[1] - 20, n: -12, kind: "pluck", v: 0.34 },
    { t: OP[0] + 60, kind: "swish", v: 0.36 },
    { t: OP[1] - 320, kind: "swish", v: 0.3 },
    { t: CL2[0] + 40, kind: "swish", v: 0.34 },
    { t: CL2[1] - 30, n: -12, kind: "pop", v: 0.55 },
    { t: CL2[1] - 20, n: -12, kind: "pluck", v: 0.34 },
    { t: OUT[0] + 20, n: 7, kind: "pop", v: 0.34 },
    { t: OUT[0] + 270, kind: "swish", v: 0.5 },
  ];
  // 表紙の 8 つの点（小さく、ドレミファソラシド）
  for (let i = 0; i < 8; i++) notes.push({ t: CL1[1] + 60 + i * 62, n: SCALE[i] + 12, kind: "chip", v: 0.12 });
  // 切り絵が立ち上がる
  [0, 4, 7, 12, 16, 19].forEach((n, i) => notes.push({ t: OP[1] - 250 + i * 52, n, kind: "pop", v: 0.34 }));
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: OP[1] + 40 + i * 60, n: n + 12, kind: "bell", v: 0.2 }));
  // 舞台から、8 色の音ぷ
  for (let i = 0; i < 8; i++) notes.push({ t: NOTE0 + i * NGAP, n: SCALE[i], kind: "box", v: 0.45 });
  for (let i = 0; i < 3; i++) notes.push({ t: OP[1] + 130 + i * 420, n: 14 + 2 * i, kind: "pop", v: 0.16 });
  // またね
  [12, 16, 19, 24].forEach((n, i) => notes.push({ t: CL2[1] + 110 + i * 90, n, kind: "bell", v: 0.18 }));

  return {
    end: END,
    preview: 3900,
    notes,
    dispose() {
      for (const c of [...LAYERS.flatMap((l) => [l.art, l.sh]), BUS, ...SHIRO, COV, SHC]) {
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
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.imageSmoothingEnabled = true;
      view(t);
      const g = smooth(span(t, ZOOM[0] + 120, ZOOM[1]));
      const printed = t > CL1[1];
      const inside = insideSeen();
      const ga = t > OUT[0] ? 1 - smooth(span(t, OUT[1] - 120, OUT[1])) : 1;
      if (ga <= 0) return;
      if (!mini) tableShadow(ctx, 0.26 * g * ga);

      if (printed && t < CL2[0]) rays(ctx, t);
      board(ctx, 1);
      if (inside) board(ctx, -1);
      block(ctx, 1);
      if (inside) {
        block(ctx, -1);
        page(ctx, -1, g, printed);
      }
      page(ctx, 1, g, printed);
      if (printed && t < CL2[1] && OM > 6 * DEG) {
        const op = smooth(span(OM / DEG, 60, 178));
        if (!mini && op > 0.02) for (const side of [-1, 1]) floorShadow(ctx, side, 0.17 * op);
        LAYERS.forEach((l, i) => {
          frame(l.phi, l.lag, t);
          if (!mini && i > 0 && op > 0.02) {
            ctx.globalAlpha = 0.2 * op;
            halves(ctx, l.g, l.ul, l.vl, l.sh, U * 0.016, U * 0.014);
            ctx.globalAlpha = 1;
          }
          halves(ctx, l.g, l.ul, l.vl, l.art, 0, 0);
          if (i === 1 && !mini) {
            garland(ctx, FLAGS[2], t);
            garland(ctx, FLAGS[3], t);
          }
          if (i === 2) {
            curtain(ctx, t);
            for (let k = 0; k < 8; k++) musicNote(ctx, k, t);
          }
          if (i === 3 && !mini) {
            garland(ctx, FLAGS[0], t);
            garland(ctx, FLAGS[1], t);
          }
        });
        glow(ctx, t);
        drawShiro(ctx, t);
        drawBus(ctx, t);
      }
      if (!inside) {
        block(ctx, -1);
        cover(ctx, t);
      }
      if (printed && t < CL2[1]) confetti(ctx, t);
      puff(ctx, t, CL1[1]);
      puff(ctx, t, CL2[1]);
      speed(ctx, t);
    },
  };
};
