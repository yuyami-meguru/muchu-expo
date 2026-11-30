/*
 * 演出「しぼり染め」：白い布が、うずまきの色に染まる。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」→ 8 つの演出の 1 つ。
 * あの日のおそろいの白いバンダナを、うずまきに絞って染めたら……という絵。
 *
 * 流れ（約 7.4 秒）：
 * 1. 画面は白い布（細かい織り目と、ふちの縫い目つき）。真ん中から、バンダナの 8 色の染料が 1 色ずつ、
 *    うずまきの腕になってじわじわしみ出していく（赤＝ド から ピンク＝高いド まで、のぼっていく音）
 * 2. 腕と腕のさかいめは、しばってあった所なので白いすじが残る（ところどころ切れて、となりの色とにじんで混ざる）。
 *    真ん中ほど濃く、外へ行くほど淡くむらになる。腕に沿った白いしわのすじと、うすい折り目も
 * 3. 染まりきったら、布がふわっと持ち上がり（下に影）、波打ちながら回って上へ飛んでいき、下のホームが見える（風の音）
 *
 * 作り方：
 * - うずまきの腕のさかいめは「真ん中からの距離（の対数）でゆっくり波打つ線」として式で決めておく（8 本）
 * - 布のます目ごとに「どの色の腕か・さかいめまでの近さ・染料がいつ届くか・どれだけ濃く染まるか」を最初に 1 回だけ数える。
 *   こまごとには、腕ごとの染料の広がり（半径）と比べて、染まり具合を決めるだけ（軽い）
 * - さかいめの白いすじ・しわのすじ・折り目・ふちの縫い目・織り目は、別の透明な絵に細かく 1 回だけ描いて、上に重ねる
 *   （すじは布の色で描くので、染まった所にだけ白く見える）
 * - 飛んでいくときは、染まりきった布を 1 枚の絵にしておき（染めの計算はもうしない）、横に細く分けた帯ごとに
 *   少しずつ大きさ・明るさを変えて描く（布が波打って見える）
 */
import type { MakeScene, Note } from "./types";
import { fbm, grainOver, hexRgb, noise, rng, SCALE, smooth, span } from "./util";

// ---- 時間（ミリ秒） ----
const ARM_T = 420; // 1 本目の腕が出はじめる
const ARM_GAP = 215; // 腕と腕のあいだ（8 本でドレミファソラシド）
const SPREAD = 3000; // 1 本の腕が布のすみまで届く長さ
const REST = 380; // 染まりきってから、持ち上がるまで
const LIFT = 420; // ふわっと持ち上がる
const FLY = 1800; // 飛んでいく

const KAPPA = 0.44; // うずまきの巻き具合（大きいほど、よく巻く）
const ARMS = 8;
const SH_W = 64; // 影の絵の四角の幅（px）
const SH_M = 10; // そのまわりのぼかしの余白（px）

export const make: MakeScene = (W, H, env) => {
  const mini = !!env.mini;
  const S = Math.max(4, Math.ceil(Math.max(W, H) / 240));
  const gw = Math.ceil(W / S) + 1;
  const gh = Math.ceil(H / S) + 1;
  const cells = gw * gh;
  const U = Math.sqrt(W * H);
  const cx = W / 2;
  const cy = H / 2;
  const Rc = Math.hypot(W / 2, H / 2); // 真ん中からすみまで
  const r0 = 0.085 * U;
  const rand = rng(env.seed * 4111 + 2027);
  const [pr, pg, pb] = hexRgb(env.paper);
  const dye = env.dyes.map(hexRgb);
  const mod8 = (m: number) => ((m % ARMS) + ARMS) % ARMS;

  // ---- うずまきの腕のさかいめ（8 本）：腕の番号 A がちょうど整数 m になる線を、L（真ん中からの距離の対数）でゆらす ----
  const wph = Array.from({ length: ARMS * 3 }, () => rand() * Math.PI * 2);
  /** さかいめ m のゆれ（腕の幅を 1 として） */
  const wobble = (m: number, L: number) => {
    const i = mod8(m) * 3;
    return 0.2 * Math.sin(2.1 * L + wph[i]) + 0.09 * Math.sin(4.7 * L + wph[i + 1]) + 0.04 * Math.sin(9.7 * L + wph[i + 2]);
  };
  const Lof = (r: number) => Math.log(1 + r / r0);
  /** 1 px 動くと、腕の番号 A がどれだけ変わるか（腕の太さ＝1 ÷ これ） */
  const gA = (r: number) => ARMS * Math.hypot(1 / (Math.PI * 2 * Math.max(r, 0.5)), KAPPA / (r + r0));

  // ---- 腕ごとの染料の広がり ----
  const armT0 = Array.from({ length: ARMS }, (_, k) => ARM_T + k * ARM_GAP);
  const WS = 0.17 * Rc; // 染料が届いてから濃くなりきるまでの幅（前の方ほど淡い）
  const RF = 1.62 * Rc + WS; // 腕の広がりの行き先（すみの、いちばん遅い所まで染まりきる）
  const DYED = armT0[ARMS - 1] + SPREAD; // 染まりきる時刻
  const LIFT_T = DYED + REST;
  const FLY_T = LIFT_T + LIFT * 0.7;
  const END = FLY_T + FLY;
  const front = new Float64Array(ARMS);
  const setFronts = (t: number) => {
    for (let k = 0; k < ARMS; k++) {
      const p = (t - armT0[k]) / SPREAD;
      front[k] = p <= 0 ? -1e9 : RF * (1 - (1 - Math.min(1, p)) ** 1.75);
    }
  };

  // ---- ます目ごとに、最初に 1 回だけ数えておく ----
  const ownK = new Uint8Array(cells); // 自分の腕（色）
  const nbK = new Uint8Array(cells); // となりの腕（さかいめで混ざる色）
  const ownR = new Float32Array(cells); // 自分の腕の染料が届く半径
  const nbR = new Float32Array(cells);
  const ownA = new Float32Array(cells * 3); // 染まりきったときに吸う光の割合（赤・緑・青）
  const nbA = new Float32Array(cells * 3);
  for (let gy = 0, c = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++, c++) {
      const x = (gx + 0.5) * S;
      const y = (gy + 0.5) * S;
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const L = Lof(r);
      const A = ARMS * (Math.atan2(dy, dx) / (Math.PI * 2) + KAPPA * L);
      // どの腕か：となり合うさかいめ（ゆれ込み）のあいだを探す
      const m0 = Math.floor(A);
      const b0 = m0 - wobble(m0, L);
      const b1 = m0 + 1 - wobble(m0 + 1, L);
      let j = m0;
      let bl = b0;
      let br = b1;
      if (A < b0) {
        j = m0 - 1;
        bl = m0 - 1 - wobble(m0 - 1, L);
        br = b0;
      } else if (A >= b1) {
        j = m0 + 1;
        bl = b1;
        br = m0 + 2 - wobble(m0 + 2, L);
      }
      const k = mod8(j);
      const g = gA(r);
      const eL = (A - bl) / g; // 左右のさかいめまで（px）
      const eR = (br - A) / g;
      const nb = eL < eR ? mod8(j - 1) : mod8(j + 1);
      const e = Math.min(eL, eR);
      // さかいめのそばは、となりの腕の色とまざる（ます目 2 つぶん以上の幅で、なめらかに）
      const bw = Math.max(2.2 * S, (0.2 * (br - bl)) / g);
      const wo = 0.5 + 0.5 * smooth(e / bw);
      // 濃さ：真ん中ほど濃く、外ほど淡くむらに。太めのしわのすじ（腕に沿う）で少し白くぬける
      const rr = r / Rc;
      let sat = 1.22 - 0.56 * smooth(rr);
      sat *= 1 - smooth(rr * 1.25) * (0.42 - 0.62 * fbm(x / 74 + 3.3, y / 74 + 9.1));
      const ridge = 1 - Math.abs(2 * noise(A * 2.6 + 5.2, L * 2.2 + 9.4) - 1);
      sat *= 1 - 0.34 * ridge ** 10 * smooth(rr * 2);
      const dOwn = Math.min(1.35, Math.max(0, wo * sat));
      const dNb = Math.max(0, (1 - wo) * sat);
      for (let ch = 0; ch < 3; ch++) {
        ownA[c * 3 + ch] = 1 - dye[k][ch] ** dOwn;
        nbA[c * 3 + ch] = 1 - dye[nb][ch] ** dNb;
      }
      ownK[c] = k;
      nbK[c] = nb;
      // 染料の届き方：腕のまん中が先に進み（舌のような形）、場所ごとのむらで前後する
      const u = (A - bl) / (br - bl);
      const tongue = (2 * Math.abs(u - 0.5)) ** 2;
      const n1 = 0.84 + 0.32 * fbm(x / 105 + 21.3, y / 105 + 4.4);
      ownR[c] = r * (1 + 0.3 * tongue) * n1;
      nbR[c] = r * 1.3 * n1 + 0.03 * Rc;
    }
  }

  // ---- 布のます目の絵 ----
  const off = document.createElement("canvas");
  off.width = gw;
  off.height = gh;
  const octx = off.getContext("2d");
  const img = octx?.createImageData(gw, gh);
  /** t の時刻の染まり具合を、ます目の絵に入れる */
  function paintDye(t: number, data: Uint8ClampedArray) {
    setFronts(t);
    const iw = 1 / WS;
    for (let c = 0, j = 0; c < cells; c++, j += 4) {
      let q = (front[ownK[c]] - ownR[c]) * iw;
      const fo = q <= 0 ? 0 : q >= 1 ? 1 : q * q * (3 - 2 * q);
      q = (front[nbK[c]] - nbR[c]) * iw;
      const fn = q <= 0 ? 0 : q >= 1 ? 1 : q * q * (3 - 2 * q);
      const n = c * 3;
      data[j] = pr * (1 - fo * ownA[n]) * (1 - fn * nbA[n]) * 255;
      data[j + 1] = pg * (1 - fo * ownA[n + 1]) * (1 - fn * nbA[n + 1]) * 255;
      data[j + 2] = pb * (1 - fo * ownA[n + 2]) * (1 - fn * nbA[n + 2]) * 255;
      data[j + 3] = 255;
    }
  }

  // ---- 上に重ねる飾り（さかいめの白いすじ・しわ・折り目・ふちの縫い目・織り目）。画面の細かさで 1 回だけ描く ----
  let deco: HTMLCanvasElement | null = null;
  let decoDpr = 0;
  const paperCss = (a: number) => `rgba(${Math.round(pr * 255)},${Math.round(pg * 255)},${Math.round(pb * 255)},${a.toFixed(3)})`;
  // 線にそった細長い形（左右の幅 wid）を、ぬりつぶして描く
  const fillBand = (g: CanvasRenderingContext2D, xs: number[], ys: number[], wid: number[]) => {
    const n = xs.length;
    g.beginPath();
    for (let pass = 0; pass < 2; pass++) {
      for (let q = 0; q < n; q++) {
        const i = pass === 0 ? q : n - 1 - q;
        const a = Math.max(0, i - 1);
        const b = Math.min(n - 1, i + 1);
        const tx = xs[b] - xs[a];
        const ty = ys[b] - ys[a];
        const tl = Math.hypot(tx, ty) || 1;
        const h = (wid[i] / 2) * (pass === 0 ? 1 : -1);
        const px = xs[i] - (ty / tl) * h;
        const py = ys[i] + (tx / tl) * h;
        if (pass === 0 && q === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
    }
    g.closePath();
    g.fill();
  };
  function makeDeco(dpr: number) {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(W * dpr));
    cv.height = Math.max(1, Math.round(H * dpr));
    const g = cv.getContext("2d");
    if (!g) return cv;
    const r2 = rng(env.seed * 131 + 9);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k1 = Math.max(0.5, U / 1000);
    const xs: number[] = [];
    const ys: number[] = [];
    const wd: number[] = [];
    /** 腕に沿った、両はしが細い白いすじ（A0：腕の番号の位置、L0：真ん中からの位置、len：長さ、wmax：太さ） */
    const streak = (A0: number, L0: number, len: number, wmax: number, wob: number) => {
      const wa = 0.05 * r2();
      const ph = r2() * 6.28;
      xs.length = ys.length = wd.length = 0;
      for (let q = 0; q <= 12; q++) {
        const L = L0 + len * (q / 12 - 0.5);
        const A = A0 + wa * Math.sin(q * 0.8 + ph) - wob * wobble(Math.round(A0), L);
        const th = Math.PI * 2 * (A / ARMS - KAPPA * L);
        const rr = r0 * (Math.exp(L) - 1);
        xs.push(cx + rr * Math.cos(th));
        ys.push(cy + rr * Math.sin(th));
        wd.push(wmax * Math.sin((Math.PI * q) / 12) ** 0.7);
      }
      fillBand(g, xs, ys, wd);
    };
    // さかいめの白いすじ（しばってあった所）：太さが場所ごとに変わり、ところどころ切れる。ふちはけばだつ
    const La = Lof(0.015 * Rc);
    const Lb = Lof(1.15 * Rc);
    const NP = mini ? 90 : 640;
    for (let m = 0; m < ARMS; m++) {
      xs.length = ys.length = wd.length = 0;
      for (let i = 0; i <= NP; i++) {
        const L = La + ((Lb - La) * i) / NP;
        const r = r0 * (Math.exp(L) - 1);
        const th = Math.PI * 2 * ((m - wobble(m, L)) / ARMS - KAPPA * L);
        xs.push(cx + r * Math.cos(th));
        ys.push(cy + r * Math.sin(th));
        const q = smooth((noise(L * 4.3 + m * 13.1, m * 3.7 + 0.5) - 0.36) / 0.42);
        const rough = 0.65 + 0.7 * noise(i * 0.7 + m * 31.3, 7.7);
        wd.push(Math.min(0.035 * U, (1 / gA(r)) * (0.006 + 0.15 * q) * rough));
      }
      g.fillStyle = paperCss(0.9);
      fillBand(g, xs, ys, wd);
      // さかいめのそばの、けばだった細いすじ
      const feathers = mini ? 4 : 22;
      for (let f = 0; f < feathers; f++) {
        const L0 = La + (Lb - La) * Math.sqrt(r2());
        g.fillStyle = paperCss(0.3 + 0.4 * r2());
        streak(m + (r2() - 0.5) * 0.24, L0, 0.04 + 0.1 * r2(), (0.6 + 2 * r2()) * k1, 1);
      }
    }
    // しわのすじ：腕に沿った白いすじ（外ほど多い）
    const streaks = Math.round((mini ? 40 : 200) * Math.min(1.4, k1));
    for (let i = 0; i < streaks; i++) {
      const r = Rc * 1.05 * Math.sqrt(0.03 + 0.97 * r2());
      g.fillStyle = paperCss(0.25 + 0.4 * r2());
      streak(r2() * ARMS, Lof(r), (0.06 + 0.16 * r2()) * (0.6 + 0.4 * (r / Rc)), (0.8 + 2.4 * r2() ** 2) * k1, 0);
    }
    // うすい折り目：たたんでしばったときの、真ん中から外へのまっすぐなすじ（8 本）
    g.lineCap = "round";
    for (let i = 0; i < 8; i++) {
      const th = (i / 8) * Math.PI * 2 + 0.2;
      g.strokeStyle = paperCss(0.08);
      g.lineWidth = Math.max(1, 1.6 * k1);
      g.beginPath();
      g.moveTo(cx + Math.cos(th) * 0.2 * Rc, cy + Math.sin(th) * 0.2 * Rc);
      g.lineTo(cx + Math.cos(th) * 1.1 * Rc, cy + Math.sin(th) * 1.1 * Rc);
      g.stroke();
    }
    // ふち：三つ折りの縫いしろ（少し影）と、縫い目
    const hem = Math.max(3, 0.011 * U);
    g.strokeStyle = "rgba(31,37,71,0.06)";
    g.lineWidth = hem;
    g.strokeRect(hem / 2, hem / 2, W - hem, H - hem);
    g.strokeStyle = "rgba(31,37,71,0.1)";
    g.lineWidth = 1;
    g.strokeRect(hem + 0.5, hem + 0.5, W - 2 * hem - 1, H - 2 * hem - 1);
    if (!mini) {
      g.setLineDash([Math.max(3, 0.006 * U), Math.max(2, 0.004 * U)]);
      g.strokeStyle = "rgba(31,37,71,0.2)";
      g.lineWidth = Math.max(1, 0.0014 * U);
      const ins = hem * 0.55;
      g.strokeRect(ins, ins, W - 2 * ins, H - 2 * ins);
      g.setLineDash([]);
    }
    // 織り目（たて糸とよこ糸が交互に上に出る、平織り）：小さな模様をくり返す。いちばん上に（白いすじの上にも）
    const p = Math.max(2, Math.round(2 * dpr));
    const tile = document.createElement("canvas");
    tile.width = tile.height = p * 4;
    const tg = tile.getContext("2d");
    if (tg) {
      for (let by = 0; by < 2; by++)
        for (let bx = 0; bx < 2; bx++) {
          const horiz = (bx + by) % 2 === 0;
          for (let i = 0; i < p * 2; i++) {
            // 糸のふちは少し暗く、まん中は少し明るい
            const edge = i === 0 || i === p * 2 - 1;
            tg.fillStyle = edge ? "rgba(31,37,71,0.065)" : i === p ? "rgba(255,255,255,0.08)" : "rgba(31,37,71,0.012)";
            if (horiz) tg.fillRect(bx * p * 2, by * p * 2 + i, p * 2, 1);
            else tg.fillRect(bx * p * 2 + i, by * p * 2, 1, p * 2);
          }
        }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const pat = g.createPattern(tile, "repeat");
    if (pat) {
      g.fillStyle = pat;
      g.fillRect(0, 0, cv.width, cv.height);
    }
    return cv;
  }

  /** 布の 1 こま（染まり具合 t）を ctx に描く。fade は飾り（すじ・織り目・ざらつき）の濃さ */
  function drawCloth(ctx: CanvasRenderingContext2D, t: number, dpr: number, fade: number) {
    if (!octx || !img) return;
    paintDye(t, img.data);
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, 0, 0, gw * S, gh * S);
    if (!deco || decoDpr !== dpr) {
      deco = makeDeco(dpr);
      decoDpr = dpr;
    }
    ctx.globalAlpha = fade;
    ctx.drawImage(deco, 0, 0, W, H);
    ctx.globalAlpha = 1;
    grainOver(ctx, W, H, fade);
  }

  // ---- 飛んでいくとき：染まりきった布の絵（1 回だけ作る）と、下に落ちる影 ----
  let cache: HTMLCanvasElement | null = null;
  let cacheDpr = 0;
  let shadow: HTMLCanvasElement | null = null;
  function ensureCache(dpr: number) {
    if (cache && cacheDpr === dpr) return cache;
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(W * dpr));
    cv.height = Math.max(1, Math.round(H * dpr));
    const g = cv.getContext("2d");
    if (g) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCloth(g, DYED + 10, dpr, 1);
    }
    cache = cv;
    cacheDpr = dpr;
    return cv;
  }
  function ensureShadow() {
    if (shadow) return shadow;
    // 小さな絵に四角を描いて、3 回ぼかす（箱ぼかし）
    const sw = SH_W;
    const sh = Math.max(16, Math.round((SH_W * H) / W));
    const m = SH_M;
    const cv = document.createElement("canvas");
    cv.width = sw + 2 * m;
    cv.height = sh + 2 * m;
    const g = cv.getContext("2d");
    if (g) {
      const cw = cv.width;
      const ch = cv.height;
      const im = g.createImageData(cw, ch);
      const a = new Float32Array(cw * ch);
      for (let y = m; y < m + sh; y++) for (let x = m; x < m + sw; x++) a[y * cw + x] = 1;
      const tmp = new Float32Array(a.length);
      for (let pass = 0; pass < 3; pass++) {
        for (let y = 0; y < ch; y++)
          for (let x = 0; x < cw; x++) {
            let s = 0;
            for (let d = -3; d <= 3; d++) s += a[y * cw + Math.min(cw - 1, Math.max(0, x + d))];
            tmp[y * cw + x] = s / 7;
          }
        for (let y = 0; y < ch; y++)
          for (let x = 0; x < cw; x++) {
            let s = 0;
            for (let d = -3; d <= 3; d++) s += tmp[Math.min(ch - 1, Math.max(0, y + d)) * cw + x];
            a[y * cw + x] = s / 7;
          }
      }
      for (let i = 0; i < a.length; i++) {
        im.data[i * 4] = 31;
        im.data[i * 4 + 1] = 37;
        im.data[i * 4 + 2] = 71;
        im.data[i * 4 + 3] = a[i] * 255;
      }
      g.putImageData(im, 0, 0);
    }
    shadow = cv;
    return cv;
  }

  // 飛び方：持ち上がり（lp）と、飛んでいく進み（e：だんだん速く）
  const ROT = -0.21; // 最後に回る角度（ラジアン。左回り）
  const SC = 0.09; // 最後に大きくなる分
  const DXF = 0.1 * W; // 最後に右へずれる分
  // 最後に画面の上へ出きる高さ（回って大きくなった布のいちばん下が、画面の上をこえる）
  const DYF = cy + (H / 2) * Math.cos(ROT) * (1 + SC) + (W / 2) * Math.abs(Math.sin(ROT)) * (1 + SC) + 0.08 * U;
  const NSTRIP = mini ? 10 : 34;
  function drawFly(ctx: CanvasRenderingContext2D, t: number, dpr: number) {
    const cloth = ensureCache(dpr);
    const sh = ensureShadow();
    const lp = smooth((t - LIFT_T) / LIFT);
    const fp = span(t, FLY_T, END);
    const e = fp ** 2.1;
    const sc = 1 + 0.028 * lp + SC * e;
    const rot = -0.018 * lp + ROT * e;
    const dx = DXF * e;
    const dy = -0.012 * H * lp - DYF * e;
    // 影（下のホームの上）：布より少し遅れてついていき、上がるほどうすく・ぼんやり
    const sa = 0.3 * lp * (1 - fp) ** 3;
    if (sa > 0.004) {
      const lift = lp + 2.5 * e;
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.translate(cx + dx * 0.6 + 0.01 * U * lift, cy + dy * 0.5 + 0.025 * U * lift);
      ctx.rotate(rot * 0.7);
      const grow = 1 + 0.03 * lift;
      // 影の絵の四角の部分が布の大きさになるように（まわりのぼかしの余白も同じ割合でのばす）
      const mx = (SH_M / SH_W) * W;
      const my = (SH_M / (sh.height - 2 * SH_M)) * H;
      ctx.drawImage(sh, (-W / 2 - mx) * grow, (-H / 2 - my) * grow, (W + 2 * mx) * grow, (H + 2 * my) * grow);
      ctx.restore();
    }
    // 布：横に細く分けた帯ごとに、波（手前に出る・奥に引っこむ）の分だけ明るさと見える高さを変え、左右にもゆらす
    const amp = 0.08 * lp + 0.55 * e; // 波の強さ
    const sway = (0.004 * lp + 0.03 * e) * W; // 左右のゆれ（px）
    const ph = (t - LIFT_T) / 1000;
    const swayAt = (v: number) => sway * (0.2 + 0.8 * v) * Math.sin(Math.PI * 2 * (0.9 * v - 1.3 * ph) + 0.7);
    ctx.save();
    ctx.translate(cx + dx, cy + dy);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cy);
    // 持ち上がった布に光がすっと走る（左上から右下へ、ななめの白い帯）
    const sp = -0.3 + 1.6 * span(t, LIFT_T - 80, FLY_T + 650);
    let sheen: CanvasGradient | null = null;
    if (sp > -0.25 && sp < 1.25) {
      sheen = ctx.createLinearGradient(0, 0, W, H);
      // 色の位置は 0〜1 の中だけ（はみ出すとブラウザがエラーにして、演出が止まる）
      const a = Math.min(1, Math.max(0, sp - 0.16));
      const b = Math.min(1, Math.max(a, sp));
      const c2 = Math.min(1, sp + 0.16);
      sheen.addColorStop(a, "rgba(255,255,255,0)");
      if (b > a && b < c2) sheen.addColorStop(b, "rgba(255,255,255,0.2)");
      sheen.addColorStop(Math.max(b, c2), "rgba(255,255,255,0)");
    }
    let y0 = 0;
    for (let i = 0; i < NSTRIP; i++) {
      const v0 = i / NSTRIP;
      const v1 = (i + 1) / NSTRIP;
      const vm = (v0 + v1) / 2;
      // 波：布の上（つかんだ所）から下へ伝わる。下の方ほど大きくゆれる
      const env2 = 0.25 + 0.75 * vm;
      const wv = Math.PI * 2 * (1.25 * vm - 1.6 * ph);
      const slope = amp * (0.75 * Math.sin(wv) + env2 * Math.PI * 2 * 1.25 * Math.cos(wv)); // 波の傾き
      const hgt = ((v1 - v0) * H) / Math.sqrt(1 + 0.04 * slope * slope); // かたむいた帯は短く見える
      // 左右のゆれ：帯の上と下のずれを、ななめにつなぐ（となりの帯とすき間ができない）
      const o0 = swayAt(v0);
      const k = (swayAt(v1) - o0) / hgt;
      ctx.save();
      ctx.transform(1, 0, k, 1, o0 - k * y0, 0);
      ctx.drawImage(cloth, 0, v0 * cloth.height, cloth.width, (v1 - v0) * cloth.height, 0, y0, W, hgt + 0.7);
      // 明るさ：上を向いた帯は明るく、下を向いた帯は暗く
      const lit = Math.max(-0.22, Math.min(0.2, 0.05 * slope));
      if (lit > 0.004) {
        ctx.fillStyle = `rgba(255,255,255,${lit.toFixed(3)})`;
        ctx.fillRect(0, y0, W, hgt + 0.7);
      } else if (lit < -0.004) {
        ctx.fillStyle = `rgba(31,37,71,${(-lit).toFixed(3)})`;
        ctx.fillRect(0, y0, W, hgt + 0.7);
      }
      if (sheen) {
        ctx.fillStyle = sheen;
        ctx.fillRect(0, y0, W, hgt + 0.7);
      }
      ctx.restore();
      y0 += hgt;
    }
    ctx.restore();
  }

  // ---- 音：腕が出るたびに、その色の音（オルゴール。のぼる分散和音）、飛んでいくときに風の音 ----
  const notes: Note[] = armT0.map((t0, k) => ({ t: t0 + 30, n: SCALE[k], v: 0.42, kind: "box" as const }));
  notes.push({ t: FLY_T + 60, v: 0.45, kind: "swish" });

  return {
    end: END,
    notes,
    preview: DYED - 300,
    // 終わったら、画面と同じ大きさの絵（布の飾り・染めた布）のメモリを返す（v0.32.2）
    dispose() {
      for (const c of [deco, cache, shadow]) {
        if (c) {
          c.width = 0;
          c.height = 0;
        }
      }
      deco = null;
      cache = null;
      shadow = null;
      decoDpr = 0;
      cacheDpr = 0;
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      const dpr = Math.max(1, Math.min(3, ctx.getTransform().a || 1));
      if (t < ARM_T - 300) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      if (t < LIFT_T) {
        drawCloth(ctx, t, dpr, span(t, ARM_T - 300, ARM_T + 300));
        // 染まりきって止まっているあいだに、飛ばす布の絵を先に作っておく（飛びはじめが引っかからないように）
        if (t >= DYED) ensureCache(dpr);
      } else drawFly(ctx, t, dpr);
    },
  };
};
