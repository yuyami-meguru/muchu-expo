/*
 * 演出「ドット」：白紙が大きなマス目（ドット絵の 1 マス）に分かれ、左下からの波で 1 マスずつ、くるっと裏返って色に変わる。
 * そろうと、画面のまん中に大きなドット絵が出る（虹色のハート・八分音符・バンダナのどれか。開くたびに変わる）。
 * 絵の上を光が横切って、きらっと光ったあと、まわりのマスがゲームのブロックのように下の段から順に、
 * ぴょんと跳ねて落ちていく。最後に絵がはじけて落ちると、下のホームが見える。
 * 音はピコピコ（8 ビット）：波が色の帯を通るたびにドレミ…と上がり、絵がそろうと「ジャン」、落ちるときに小さな曲。
 * 2026-11-30 ユーザー「演出を何回も見れるようにしたいのといろんなパターンを用意したい」「限界まで面白さやギミックの追加を」
 *
 * しくみ：マスの面（紙・紺・8 色・うすい色）は、はじめに 1 回だけ小さな絵にしておき、毎こまはそれを置くだけ。
 * 裏返り・落ちる動きは、時刻からそのまま計算する（同じ時刻なら同じ絵）。
 */
import type { MakeScene, Note } from "./types";
import { hexRgb, SCALE, rng, span } from "./util";

const INK = "#1f2547"; // ドット絵のふち（紺。サイトの小物と同じ色）

// 大きなドット絵（1 文字 = 1 マス）。# は色を塗るマス（虹の帯）、w は光（白）、s はバンダナの縫い目。
// まわりの紺のふちは、プログラムで付ける（上下左右のとなりに色のマスがある所）
const HEART = [".##...##.", "#w##.####", "#########", "#########", ".#######.", "..#####..", "...###...", "....#...."];
const EIGHTHS = ["...########", "...########", "...#......#", "...#......#", "...#......#", "...#......#", ".###....###", "#w##...####", "###....###."];
/** 広げたバンダナ（ひし形。まん中に白い花、まわりに縫い目。サイトのバンダナの小物と同じ形） */
function bandana(R = 5) {
  const rows: string[] = [];
  for (let y = -R; y <= R; y++) {
    let line = "";
    for (let x = -R; x <= R; x++) {
      const d = Math.abs(x) + Math.abs(y);
      line += d > R ? "." : d <= 1 ? "w" : d === R - 2 && (x + R) % 2 === 0 ? "s" : "#";
    }
    rows.push(line);
  }
  return rows;
}
const PICS = [HEART, EIGHTHS, bandana()];

// 時刻（ミリ秒）
const GRID_IN: [number, number] = [60, 650]; // マス目の線が、うっすら出てくる
const WAVE0 = 450; // 裏返しの波が、左下から始まる
const WAVE = 2300; // 波が右上まで届く長さ
const JIT = 220; // マスごとの、少しのずれ
const FLIP = 420; // 1 マスが裏返る長さ
/** 裏返るときの幅（コマ送り。3 コマ目でちょうど真横＝細い線、6 コマ目で少しはみ出して「ぽん」） */
const FRAMES = [0.76, 0.4, 0.06, 0.4, 0.76, 1.12, 1];
const EDGE_FRAME = 2;
const GLINT: [number, number] = [3350, 3950]; // 絵の上を、光が斜めに横切る
const SPARK0 = 3450; // きらきら（1 つめ）
const SPARK_GAP = 170;
const SPARK_LEN = 420;
const SPARK_NOTES = [19, 24, 16, 21, 24]; // きらきらの音（高いソ・ド・ミ・ラ・ド）
const SPARK_SIZE = [0, 1, 2, 2, 1, 0]; // きらきらの大きさ（コマ送り。SPARKS の何番目か）
/** ドット絵のきらきら（小・中・大。サイトの小物の「きらっと光る印」と同じ形）。y 黄・w 白 */
const SPARKS = [
  [".w.", "www", ".w."],
  ["..y..", ".ywy.", "ywwwy", ".ywy.", "..y.."],
  ["....y....", "....y....", "...yyy...", "..yywyy..", "yyywwwyyy", "..yywyy..", "...yyy...", "....y....", "....y...."],
];
const FALL0 = 4300; // まわりのマスが、下の段から落ち始める
const FALL_ROWS = 1100; // いちばん下の段から、いちばん上の段まで
const BURST = 6600; // 絵がはじける（まわりが落ちきって、絵だけが少し浮かんでいたあと）

type RGB = [number, number, number];
const WHITE: RGB = [1, 1, 1];
const BLACK: RGB = [0, 0, 0];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

export const make: MakeScene = (W, H, env) => {
  // ---- 絵（ふち付き）を組み立てる。kind：0 なし・1 ふち（紺）・2 色・3 光・4 縫い目
  const pic = PICS[Math.abs(env.seed) % PICS.length];
  const fw = pic[0].length;
  const fh = pic.length;
  const pw = fw + 2;
  const ph = fh + 2;
  const kind = new Uint8Array(pw * ph);
  const band = new Uint8Array(pw * ph);
  let fMin = Infinity;
  let fMax = -Infinity;
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const ch = pic[y][x];
      if (ch === ".") continue;
      kind[(y + 1) * pw + x + 1] = ch === "w" ? 3 : ch === "s" ? 4 : 2;
      const f = x + (fh - 1 - y);
      fMin = Math.min(fMin, f);
      fMax = Math.max(fMax, f);
    }
  }
  // 虹の帯：左下（赤）から右上（ピンク）へ、斜めに 8 本（裏返しの波と同じ向き。波が帯を通るたびに音が上がる）
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const i = (y + 1) * pw + x + 1;
      if (kind[i]) band[i] = Math.min(7, Math.floor(((x + (fh - 1 - y) - fMin) * 8) / (fMax - fMin + 1)));
    }
  }
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < pw && y < ph && kind[y * pw + x] >= 2;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      if (!kind[y * pw + x] && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) kind[y * pw + x] = 1;
    }
  }

  // ---- マス目：絵がまん中に、まわりに 1 マス以上あくように。マスの大きさは整数の px（線がにじまないように）
  const s = Math.max(6, Math.floor(Math.min(W / (pw + 2), H / (ph + 3))));
  const px0 = Math.round((W - pw * s) / 2);
  const py0 = Math.round((H - ph * s) / 2);
  const ox = px0 - Math.ceil(px0 / s) * s; // マス目の左上（画面の少し外から始まることがある）
  const oy = py0 - Math.ceil(py0 / s) * s;
  const cols = Math.ceil((W - ox) / s);
  const rows = Math.ceil((H - oy) / s);
  const pc = Math.round((px0 - ox) / s); // 絵の左上のマス
  const pr = Math.round((py0 - oy) / s);
  const lw = Math.max(1, Math.round(s / 32)); // マス目の線の太さ
  const ew = Math.max(1, Math.round(s / 14)); // 真横を向いたマスの太さ

  // ---- マスの面（はじめに 1 回だけ描いておく）
  const paper = hexRgb(env.paper);
  const ink = hexRgb(INK);
  const dyes = env.dyes.map(hexRgb);
  const PAPER = env.paper;
  const LINE = css(mix(paper, ink, 0.1));
  const SLOT = css(mix(paper, ink, 0.11)); // 裏返るときに見える、マスの奥
  const EDGE = css(mix(paper, ink, 0.5));
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const S = Math.max(1, Math.round(s * dpr)); // 1 マスの、実際の点の数
  const bv = Math.max(1, Math.round((s / 12) * dpr)); // 縁（明るい所・暗い所）の太さ
  const fine = s >= 14 && !env.mini; // 小さな光の点まで描くか

  /** ゲームのブロックのような面：左上が明るく、右下が暗い。glint は左上の小さな光 */
  function face(base: RGB, hi: RGB | null, lo: RGB, lineW: number, glint: boolean) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const c = cv.getContext("2d");
    if (!c) return cv;
    c.fillStyle = css(base);
    c.fillRect(0, 0, S, S);
    if (hi) {
      c.fillStyle = css(hi);
      c.fillRect(0, 0, S, lineW);
      c.fillRect(0, 0, lineW, S);
    }
    c.fillStyle = css(lo);
    c.fillRect(0, S - lineW, S, lineW);
    c.fillRect(S - lineW, 0, lineW, S);
    if (glint && fine) {
      c.fillStyle = "rgba(255,255,255,0.78)";
      c.fillRect(bv * 2, bv * 2, bv * 2, bv);
      c.fillRect(bv * 2, bv * 2, bv, bv * 2);
    }
    return cv;
  }
  const faces: HTMLCanvasElement[] = [];
  faces[0] = face(paper, null, mix(paper, ink, 0.1), Math.max(1, Math.round(lw * dpr)), false); // 紙（右と下に、うすいマス目の線）
  faces[1] = face(ink, mix(ink, WHITE, 0.22), mix(ink, BLACK, 0.35), bv, false); // ふち（紺）
  for (let i = 0; i < 8; i++) faces[2 + i] = face(dyes[i], mix(dyes[i], WHITE, 0.42), mix(dyes[i], ink, 0.3), bv, true); // 8 色
  faces[10] = face(WHITE, WHITE, mix(WHITE, ink, 0.14), bv, false); // 光
  for (let i = 0; i < 8; i++) faces[11 + i] = face(mix(dyes[i], WHITE, 0.66), mix(dyes[i], WHITE, 0.88), mix(dyes[i], ink, 0.18), bv, false); // 縫い目
  for (let h = 0; h < 8; h++) {
    for (let l = 0; l < 2; l++) {
      const base = mix(paper, dyes[h], l ? 0.24 : 0.15); // まわりのマス：うすい色（市松に 2 段）
      faces[19 + h * 2 + l] = face(base, mix(base, WHITE, 0.55), mix(base, ink, 0.1), bv, false);
    }
  }

  // ---- マスごとの値
  const n = cols * rows;
  const tx = new Float32Array(n);
  const ty = new Float32Array(n);
  const flip0 = new Float32Array(n); // 裏返り始める時刻
  const fall0 = new Float32Array(n); // 落ち始める時刻
  const v0 = new Float32Array(n); // はじめに上へ跳ねる速さ（px/秒）
  const vx = new Float32Array(n); // 横に流れる速さ（px/秒）
  const om = new Float32Array(n); // 回る速さ（ラジアン/秒）
  const fc = new Uint8Array(n); // 裏の面
  const isPic = new Uint8Array(n);
  const glintU = new Float32Array(n); // 光が横切るときの位置
  const G = 3.4 * H; // 重力（px/秒²）
  const R = rng(env.seed * 7919 + 2311);
  const bandSum = new Float64Array(8);
  const bandCnt = new Float64Array(8);
  const colorTiles: number[] = [];
  let picDone = 0;
  let flipEnd = 0;
  let fallFirst = Infinity;
  let end = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      tx[i] = ox + c * s;
      ty[i] = oy + r * s;
      flip0[i] = WAVE0 + (WAVE * (c + (rows - 1 - r))) / Math.max(1, cols + rows - 2) + JIT * R();
      flipEnd = Math.max(flipEnd, flip0[i] + FLIP);
      const qx = c - pc;
      const qy = r - pr;
      const k = qx >= 0 && qy >= 0 && qx < pw && qy < ph ? kind[qy * pw + qx] : 0;
      if (k) {
        // 絵のマス：最後にまん中から外へ、はじけて落ちる
        const b = band[qy * pw + qx];
        isPic[i] = 1;
        fc[i] = k === 1 ? 1 : k === 2 ? 2 + b : k === 3 ? 10 : 11 + b;
        if (k === 2) {
          bandSum[b] += flip0[i] + (FLIP * (EDGE_FRAME + 1)) / FRAMES.length;
          bandCnt[b]++;
          colorTiles.push(i);
        }
        picDone = Math.max(picDone, flip0[i] + FLIP);
        glintU[i] = qx + qy;
        const dx = qx - (pw - 1) / 2;
        const dy = qy - (ph - 1) / 2;
        fall0[i] = BURST + 26 * Math.hypot(dx, dy) + 60 * R();
        v0[i] = Math.sqrt(2 * G * H * (0.07 + 0.09 * R()));
        vx[i] = (dx / (pw / 2)) * W * 0.28 + (R() - 0.5) * W * 0.1;
        om[i] = (R() - 0.5) * 10;
      } else {
        // まわりのマス：うすい色（左下から右上へ虹の順・市松に濃さを変える）。下の段から順に落ちる
        const h = Math.min(7, Math.floor(((c + (rows - 1 - r)) * 8) / (cols + rows - 1)));
        fc[i] = 19 + h * 2 + ((c + r) & 1);
        fall0[i] = FALL0 + (FALL_ROWS * (rows - 1 - r)) / Math.max(1, rows - 1) + (150 * c) / Math.max(1, cols - 1) + 120 * R();
        v0[i] = Math.sqrt(2 * G * s * (0.25 + 0.3 * R()));
        vx[i] = (R() - 0.5) * s * 2;
        om[i] = (R() - 0.5) * 3.5;
        fallFirst = Math.min(fallFirst, fall0[i]);
      }
      // 画面の下へ抜ける時刻（これで終わりの時刻を決める）
      const drop = H + s * 1.3 - ty[i];
      end = Math.max(end, fall0[i] + ((v0[i] + Math.sqrt(v0[i] * v0[i] + 2 * G * drop)) / G) * 1000);
    }
  }
  end = Math.ceil(end + 80);

  // きらきらを出す色のマス（決まった乱数で 5 つ）
  for (let j = colorTiles.length - 1; j > 0; j--) {
    const k = Math.floor(R() * (j + 1));
    [colorTiles[j], colorTiles[k]] = [colorTiles[k], colorTiles[j]];
  }
  const sparks = colorTiles.slice(0, SPARK_NOTES.length);
  const sq = Math.max(1, Math.round(s / 10)); // きらきらの 1 点の大きさ
  const shOff = Math.max(1, s * 0.09); // 落ちるマスの影のずれ
  const gMax = pw + ph - 2;

  // ---- 音：波が色の帯を通るとドレミ…、そろうと「ジャン」、きらきら、落ちるときの小さな曲、はじけて「おしまい」
  const notes: Note[] = [];
  // 色の帯の音：はじめ（赤）と終わり（ピンク）の帯が色になる時刻のあいだに、等しい間で 8 つ（ドレミファソラシド）
  const bt0 = bandCnt[0] ? bandSum[0] / bandCnt[0] : WAVE0 + WAVE * 0.3;
  const bt7 = bandCnt[7] ? bandSum[7] / bandCnt[7] : WAVE0 + WAVE * 0.7;
  for (let b = 0; b < 8; b++) notes.push({ t: Math.round(bt0 + ((bt7 - bt0) * b) / 7), n: SCALE[b], v: 0.4, kind: "chip" });
  [0, 4, 7, 12].forEach((nn, k) => notes.push({ t: Math.round(picDone) + 80 + k * 80, n: nn, v: 0.45, kind: "chip" }));
  notes.push({ t: Math.round(picDone) + 320, n: 12, v: 0.26, kind: "bell" });
  SPARK_NOTES.forEach((nn, k) => notes.push({ t: SPARK0 + k * SPARK_GAP + 70, n: nn, v: 0.2, kind: "bell" }));
  [12, 9, 11, 7, 9, 5, 7, 4].forEach((nn, k) => notes.push({ t: FALL0 + 40 + k * 150, n: nn, v: 0.34, kind: "chip" }));
  notes.push({ t: BURST, n: 0, v: 0.5, kind: "chip" });
  [7, 12, 16].forEach((nn, k) => notes.push({ t: BURST + 110 + k * 95, n: nn, v: 0.42, kind: "chip" }));
  notes.push({ t: BURST + 560, n: 12, v: 0.34, kind: "bell" }, { t: BURST + 560, n: 0, v: 0.28, kind: "bell" });

  // 落ちているマスを描く（which：0 まわり・1 絵）。回すときは、いまの拡大（devicePixelRatio）にかけ合わせる
  let ma = 1;
  let mb = 0;
  let mc = 0;
  let md = 1;
  let me = 0;
  let mf = 0;
  function falling(ctx: CanvasRenderingContext2D, t: number, which: number) {
    for (let i = 0; i < n; i++) {
      if (isPic[i] !== which || t < fall0[i]) continue;
      const tau = (t - fall0[i]) / 1000;
      const cy = ty[i] + s / 2 - v0[i] * tau + 0.5 * G * tau * tau;
      if (cy - s > H) continue;
      const cx = tx[i] + s / 2 + vx[i] * tau;
      const th = om[i] * tau;
      const co = Math.cos(th);
      const si = Math.sin(th);
      const a = ma * co + mc * si;
      const b = mb * co + md * si;
      const c = mc * co - ma * si;
      const d = md * co - mb * si;
      // 下にうすい影（ホームの上に浮いて見えるように）
      const sx = cx + shOff;
      const sy = cy + shOff * 1.4;
      ctx.setTransform(a, b, c, d, ma * sx + mc * sy + me, mb * sx + md * sy + mf);
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = INK;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.globalAlpha = 1;
      ctx.setTransform(a, b, c, d, ma * cx + mc * cy + me, mb * cx + md * cy + mf);
      ctx.drawImage(faces[fc[i]], -s / 2, -s / 2, s, s);
    }
    ctx.setTransform(ma, mb, mc, md, me, mf);
  }

  /** ドット絵のきらきら（size：SPARKS の何番目か）。下に紺のうすい影を付けて、どの色の上でも見えるように */
  function sparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
    const map = SPARKS[size];
    const q = sq;
    const x0 = Math.round(cx - (map.length * q) / 2);
    const y0 = Math.round(cy - (map.length * q) / 2);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < map.length; y++) {
        for (let x = 0; x < map.length; x++) {
          const ch = map[y][x];
          if (ch === ".") continue;
          ctx.fillStyle = pass === 0 ? "rgba(31,37,71,0.4)" : ch === "w" ? "#ffffff" : "#ffe98a";
          ctx.fillRect(x0 + x * q + (pass === 0 ? q : 0), y0 + y * q + (pass === 0 ? q : 0), q, q);
        }
      }
    }
  }

  return {
    end,
    notes,
    // カードの見本：まわりのマスが落ちていくところ（虹色の絵と、落ちるブロックと、下のホーム）
    preview: FALL0 + FALL_ROWS * 0.7,
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      const m0 = ctx.getTransform();
      ma = m0.a;
      mb = m0.b;
      mc = m0.c;
      md = m0.d;
      me = m0.e;
      mf = m0.f;
      const smoothWas = ctx.imageSmoothingEnabled;

      // 1) まだ裏返っていない所は、紙とマス目の線（線は、はじめはなく、うっすら出てくる）
      if (t < flipEnd) {
        ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, W, H);
        const ga = span(t, GRID_IN[0], GRID_IN[1]);
        if (ga > 0) {
          ctx.globalAlpha = ga;
          ctx.fillStyle = LINE;
          for (let c = 0; c < cols; c++) ctx.fillRect(ox + (c + 1) * s - lw, 0, lw, H);
          for (let r = 0; r < rows; r++) ctx.fillRect(0, oy + (r + 1) * s - lw, W, lw);
          ctx.globalAlpha = 1;
        }
      }
      // 2) 落ちていくまわりのマス（残っているマスの後ろを通る）
      if (t >= fallFirst) {
        ctx.imageSmoothingEnabled = true;
        falling(ctx, t, 0);
      }
      // 3) 裏返っているマス・止まっているマス
      ctx.imageSmoothingEnabled = false;
      const gp = span(t, GLINT[0], GLINT[1]);
      const glintOn = gp > 0 && gp < 1;
      const gFront = -3 + (gMax + 6) * gp;
      for (let i = 0; i < n; i++) {
        const t0 = flip0[i];
        if (t < t0 || t >= fall0[i]) continue;
        const x = tx[i];
        const y = ty[i];
        const p = (t - t0) / FLIP;
        if (p >= 1) {
          ctx.drawImage(faces[fc[i]], x, y, s, s);
          if (glintOn && isPic[i]) {
            // 光の帯（3 段のコマ送り）
            const g = 1 - Math.abs(glintU[i] - gFront) / 2.4;
            if (g > 0) {
              ctx.globalAlpha = (g > 0.66 ? 0.5 : g > 0.33 ? 0.28 : 0.12) * (fc[i] === 1 ? 0.45 : 1);
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(x, y, s, s);
              ctx.globalAlpha = 1;
            }
          }
          continue;
        }
        const k = Math.min(FRAMES.length - 1, Math.floor(p * FRAMES.length));
        ctx.fillStyle = SLOT;
        ctx.fillRect(x, y, s, s);
        if (k === EDGE_FRAME) {
          ctx.fillStyle = EDGE;
          ctx.fillRect(x + (s - ew) / 2, y, ew, s);
          continue;
        }
        const w = FRAMES[k] * s;
        const h = FRAMES[k] > 1 ? w : s;
        const fx = x + (s - w) / 2;
        const fy = y + (s - h) / 2;
        ctx.drawImage(faces[k < EDGE_FRAME ? 0 : fc[i]], fx, fy, w, h);
        if (FRAMES[k] < 1) {
          // 横を向くほど暗く
          ctx.globalAlpha = (1 - FRAMES[k]) * 0.22;
          ctx.fillStyle = INK;
          ctx.fillRect(fx, fy, w, h);
          ctx.globalAlpha = 1;
        }
      }
      // 4) きらきら（絵がそろったあと、色のマスで順に光る）
      if (!env.mini) {
        for (let j = 0; j < sparks.length; j++) {
          const q = (t - SPARK0 - j * SPARK_GAP) / SPARK_LEN;
          const i = sparks[j];
          if (q <= 0 || q >= 1 || t >= fall0[i]) continue;
          sparkle(ctx, tx[i] + s * 0.72, ty[i] + s * 0.28, SPARK_SIZE[Math.min(SPARK_SIZE.length - 1, Math.floor(q * SPARK_SIZE.length))]);
        }
      }
      // 5) はじけて落ちる絵のマス（いちばん手前）
      if (t >= BURST) {
        ctx.imageSmoothingEnabled = true;
        falling(ctx, t, 1);
      }
      ctx.imageSmoothingEnabled = smoothWas;
    },
  };
};
