/*
 * おまけの演出「ししまい」：画面いっぱいの白紙に、おはやしの「ドン・カッ」。下から、紙の ししまいが ぴょこっと出てくる
 * （赤い頭に 金のまゆ・大きな丸い目・金の鼻・白いバンダナ。緑の からくさもようの布。布の下から、しろの足）。
 * あごを「カチカチ」ならして おどりながら、白紙に近づいて「ぱくっ！」（3 回。かみ取った所に、ぎざぎざの穴があいて、下のページが見える。
 * 紙の切れはしが とびちって、ししまいは 紙を くわえて「もぐもぐ」）。
 * さいごは、大きな口で、残りの紙を「ずるずるっ」と すいこんで「ごっくん」。ぺこりと おじぎをすると、8 色の紙ふぶき。
 * 「いい 年に なりますように」と言って、ぴょんぴょん はねて 右へ帰っていく。
 * こわくないように：まるい形・にっこりした口・まるい歯・大きな目。かむときは、目を細めて うれしそう
 * v0.49.0（2026-12-08 ユーザー「19 周目も足す」）→ おまけの演出
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙。150〜：375 ミリ秒ごとに「ドン・カッ」（はじめと おわりは、下の すみに「ドン」と、8 色の ふえの ♪）。
 *   150〜650：下から ぴょこっ。780・920：カチカチ
 * - 1120〜：はねて、左上の下へ。しゃがんで、とび上がって 1670：ぱくっ（1 つめの穴）→ 紙を くわえて おりて、もぐもぐ。
 *   2760：右上で ぱくっ。3850：まん中の上で ぱくっ（いちばん大きい）。穴は いつも ししまいの上なので、おりると よく見える
 * - 4390〜4690：まん中へ。4700〜5250：大きな口をあけて、残りの紙を ずるずるっ（紙は、回りながら 口へ すいこまれて、下のページが見える）。5320：ごっくん
 * - 5450〜5950：ぺこり（おじぎ）。5780〜：8 色の紙ふぶき（ドレミファソラシド）。5900〜6900：「いい 年に なりますように」。
 *   6010〜6640：布の すそが あがって、中から しろの顔が ひょっこり（足は しろの足だった）
 * - 6650〜7250：ぴょんぴょん はねて 右へ。7300 で終わり
 *
 * 作り：
 * - ししまいの頭と あごは、はじめに 1 まいずつ描いておく（線と色の形。少し大きく描いておいて、毎こまは 回して置くだけ）。目・口の中は 毎こま
 * - 布は、毎こま 形（ゆれる すそ）を作って、からくさの もよう（はじめに 1 まい作った小さな絵）で ぬる。足は、しろのドット絵と同じ 四角
 * - 紙は、毎こま 紙の色で ぬって、かみ取った穴（ぎざぎざの形）を destination-out で消すだけ（重い絵は使わない）。すいこむときは、紙ごと 回して小さく
 * - 紙ふぶき・紙の切れはしは、4 つの角を計算して ぬる（色ごとに まとめる）。ぼかしの filter・shadowBlur は使わない
 * - 動きは全部、時刻の式（同じ時刻なら同じ絵）。種で、穴の ぎざぎざ・紙ふぶきが少し変わる。終わったら dispose で裏のキャンバスを 0 にする
 */
import type { MakeScene, Note } from "./types";
import { clamp01, easeInOut, easeOut, lerp, rng, SCALE, smooth, span } from "./util";

const END = 7300;
const B0 = 150; // はじめの「ドン」
const BEAT = 375; // おはやしの 1 拍
const ENTER: [number, number] = [150, 650]; // 下から ぴょこっ
const CLACKS = [780, 920, 6720]; // カチカチ（2 回ずつ）
const TB = [1670, 2760, 3850]; // ぱくっ
const HOP = 260; // はねて、穴をあける所の下へ
const WIND = 130; // しゃがんで、口を大きくあける
const LUNGE = 160; // とび上がって ぱくっ
const RECOIL = 280; // 紙を くわえて、下へ おりる
const SL_HOP: [number, number] = [4390, 4690]; // まん中へ
const SLURP: [number, number] = [4700, 5250]; // ずるずるっ
const GULP = 5320; // ごっくん
const BOW: [number, number] = [5450, 5950]; // ぺこり
const CONF0 = 5780; // 紙ふぶき
const SAY: [number, number] = [5900, 6900]; // いい 年に なりますように
const EXIT: [number, number] = [6650, 7250]; // 右へ帰る
const PEEK: [number, number] = [6010, 6640]; // 布の すそから、しろが ひょっこり
const TAU = Math.PI * 2;
const INK = "#1f2547";
const RED = "#dd3b33";
const GOLD = "#f5c443";
const GOLD_D = "#b9821c";

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];
/** ししまいの かっこう（頭の まん中・大きさ・かたむき・口のあき・目（0 ぱっちり・1 にっこり・2 ぎゅっ）・見る向き・足がうく・たてのつぶれ） */
type Pose = { hx: number; hy: number; s: number; rot: number; o: number; eyes: number; lx: number; ly: number; air: number; sq: number };

/* しろの顔（kazaguruma.ts などと同じ ドット絵の、上の 12 行。c・C はバンダナ、P はほっぺ） */
const SHIRO_FACE = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk..", ".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk..", "....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** はじめはゆっくり、だんだん速く */
const easeIn = (p: number, k = 2) => clamp01(p) ** k;
/** 少し行きすぎて もどる */
const easeBack = (p: number) => {
  const x = clamp01(p) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const S = Math.min(W, H);
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const dyes = env.dyes;
  const R0 = rng((env.seed + 17) * 6007 + 911);
  const tall = H >= W * 1.05;
  const font = mini ? env.font : env.pixelFont;
  try {
    void document.fonts?.load?.(`20px ${font}`, "ドンカチぱくっ！もぐずるごっくんいい年になりますように").catch(() => {});
  } catch {
    /* 読みこめなくても、ふつうの書体で描く */
  }

  // ── 1. 大きさ（頭のはば 100u）──
  const HW = mini ? Math.min(W * 0.4, H * 0.5) : tall ? Math.min(W * 0.5, H * 0.26) : Math.min(W * 0.24, H * 0.3);
  const u = HW / 100;
  const BITE_Y = 36; // かむ所（頭の まん中から下へ。u）
  const HEM = 110; // すそ（u）
  const LEGC = Math.max(1, Math.round(6.5 * u * dpr)) / dpr; // 足のドット 1 マス

  // ── 2. 頭（はじめに 1 まい。u の 1.15 ばいの こまかさ）──
  const HQ = dpr * u * 1.15;
  const HX0 = -66;
  const HX1 = 78;
  const HY0 = -62;
  const HY1 = 40;
  const HEAD = canvas((HX1 - HX0) * HQ, (HY1 - HY0) * HQ);
  /** 口のふちの線（頭の下の はし。にっこりの形） */
  const lipY = (x: number) => 24 + 7 * (1 - (x / 34) ** 2);
  {
    const x = HEAD.getContext("2d");
    if (x) {
      x.scale(HQ, HQ);
      x.translate(-HX0, -HY0);
      x.lineJoin = "round";
      x.lineCap = "round";
      // 耳
      for (const sg of [-1, 1]) {
        x.save();
        x.translate(sg * 46, -34);
        x.rotate(sg * 0.55);
        x.beginPath();
        x.ellipse(0, 0, 10, 14, 0, 0, TAU);
        x.fillStyle = RED;
        x.fill();
        x.lineWidth = 2.2;
        x.strokeStyle = INK;
        x.stroke();
        x.beginPath();
        x.ellipse(0, 1.5, 5.2, 8.5, 0, 0, TAU);
        x.fillStyle = GOLD;
        x.fill();
        x.restore();
      }
      // 頭（赤。上が明るい）
      const head = new Path2D();
      head.moveTo(-50, -8);
      head.bezierCurveTo(-52, -40, -30, -49, 0, -49);
      head.bezierCurveTo(30, -49, 52, -40, 50, -8);
      head.bezierCurveTo(50, 8, 45, 19, 34, lipY(34));
      for (let i = 1; i <= 16; i++) {
        const px = 34 - (68 * i) / 16;
        head.lineTo(px, lipY(px));
      }
      head.bezierCurveTo(-45, 19, -50, 8, -50, -8);
      head.closePath();
      const g = x.createLinearGradient(0, -49, 0, 32);
      g.addColorStop(0, "#f2675a");
      g.addColorStop(0.45, RED);
      g.addColorStop(1, "#b72a2c");
      x.fillStyle = g;
      x.fill(head);
      // つや（左上）
      x.save();
      x.clip(head);
      x.beginPath();
      x.ellipse(-24, -36, 16, 6, -0.35, 0, TAU);
      x.fillStyle = "rgba(255,255,255,0.28)";
      x.fill();
      x.restore();
      // 上の歯（まるい。口のふちから下へ）
      for (let i = 0; i < 6; i++) {
        const cx = -25 + i * 10;
        const top = lipY(cx) - 1;
        x.beginPath();
        x.moveTo(cx - 4.2, top);
        x.lineTo(cx - 4.2, top + 5.5);
        x.quadraticCurveTo(cx - 4.2, top + 8.5, cx, top + 8.5);
        x.quadraticCurveTo(cx + 4.2, top + 8.5, cx + 4.2, top + 5.5);
        x.lineTo(cx + 4.2, top);
        x.closePath();
        x.fillStyle = "#ffffff";
        x.fill();
        x.lineWidth = 1.3;
        x.strokeStyle = INK;
        x.stroke();
      }
      x.lineWidth = 2.4;
      x.strokeStyle = INK;
      x.stroke(head);
      // 口のふち（金）
      x.beginPath();
      for (let i = 0; i <= 16; i++) {
        const px = -33 + (66 * i) / 16;
        if (i) x.lineTo(px, lipY(px) - 0.6);
        else x.moveTo(px, lipY(px) - 0.6);
      }
      x.lineWidth = 6;
      x.strokeStyle = INK;
      x.stroke();
      x.lineWidth = 3.8;
      x.strokeStyle = GOLD;
      x.stroke();
      // 白いバンダナ（おでこ。右に むすび目）
      const band = new Path2D();
      band.moveTo(-47, -29);
      band.quadraticCurveTo(0, -49, 47, -29);
      band.lineTo(48, -20);
      band.quadraticCurveTo(0, -38, -48, -20);
      band.closePath();
      x.fillStyle = "#fbfcff";
      x.fill(band);
      x.lineWidth = 1.8;
      x.strokeStyle = INK;
      x.stroke(band);
      x.beginPath();
      x.moveTo(-30, -27.5);
      x.quadraticCurveTo(0, -40, 30, -27.5);
      x.lineWidth = 1.4;
      x.strokeStyle = "#c9d3e6";
      x.stroke();
      for (const [ax, ay, bx, by] of [
        [50, -25, 70, -36],
        [50, -23, 72, -18],
      ]) {
        x.beginPath();
        x.moveTo(ax, ay - 3);
        x.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - 5, bx, by);
        x.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + 3, ax, ay + 3);
        x.closePath();
        x.fillStyle = "#fbfcff";
        x.fill();
        x.lineWidth = 1.6;
        x.strokeStyle = INK;
        x.stroke();
      }
      x.beginPath();
      x.arc(49, -24, 4.2, 0, TAU);
      x.fillStyle = "#fbfcff";
      x.fill();
      x.lineWidth = 1.6;
      x.stroke();
      // 金のまゆ（もくもく 3 つ）
      for (const sg of [-1, 1]) {
        x.beginPath();
        for (let j = 0; j < 3; j++) {
          const cx = sg * (12 + j * 9.5);
          const cy = -18 + Math.abs(j - 1) * 1.6;
          x.moveTo(cx + 6, cy);
          x.arc(cx, cy, 6, 0, TAU);
        }
        x.fillStyle = GOLD;
        x.fill();
        x.lineWidth = 1.6;
        x.strokeStyle = GOLD_D;
        x.stroke();
        x.beginPath();
        x.arc(sg * 21.5, -19.5, 2.4, 0, TAU);
        x.fillStyle = "rgba(255,255,255,0.6)";
        x.fill();
      }
      // ほっぺ
      for (const sg of [-1, 1]) {
        x.beginPath();
        x.ellipse(sg * 37, 9, 7.5, 4.6, 0, 0, TAU);
        x.fillStyle = "rgba(255,150,178,0.75)";
        x.fill();
      }
      // 金の 獅子鼻（横に広い、まるい 2 つの ふくらみ。鼻のあなは 小さな うずの線）
      const nose = new Path2D();
      nose.moveTo(14.5, 11);
      nose.arc(7, 11, 7.5, 0, TAU);
      nose.moveTo(0.5, 11);
      nose.arc(-7, 11, 7.5, 0, TAU);
      nose.moveTo(9, 4);
      nose.ellipse(0, 6.5, 9, 5.5, 0, 0, TAU);
      x.lineWidth = 4;
      x.strokeStyle = INK;
      x.stroke(nose);
      x.fillStyle = GOLD;
      x.fill(nose);
      x.lineWidth = 1.6;
      for (const sg of [-1, 1]) {
        x.beginPath();
        x.arc(sg * 7.6, 13.2, 2.8, sg > 0 ? Math.PI * 0.15 : Math.PI * 0.35, sg > 0 ? Math.PI * 0.65 : Math.PI * 0.85);
        x.stroke();
      }
      x.beginPath();
      x.ellipse(-3.5, 5.2, 4.6, 2.2, -0.1, 0, TAU);
      x.fillStyle = "rgba(255,255,255,0.8)";
      x.fill();
    }
  }
  // あご（下の歯と、金の ふち）
  const JX0 = -40;
  const JX1 = 40;
  const JY0 = -10;
  const JY1 = 28;
  const JAW = canvas((JX1 - JX0) * HQ, (JY1 - JY0) * HQ);
  {
    const x = JAW.getContext("2d");
    if (x) {
      x.scale(HQ, HQ);
      x.translate(-JX0, -JY0);
      x.lineJoin = "round";
      for (let i = 0; i < 4; i++) {
        const cx = -16.5 + i * 11;
        x.beginPath();
        x.moveTo(cx - 4, 2);
        x.lineTo(cx - 4, -3);
        x.quadraticCurveTo(cx - 4, -6.5, cx, -6.5);
        x.quadraticCurveTo(cx + 4, -6.5, cx + 4, -3);
        x.lineTo(cx + 4, 2);
        x.closePath();
        x.fillStyle = "#ffffff";
        x.fill();
        x.lineWidth = 1.3;
        x.strokeStyle = INK;
        x.stroke();
      }
      const jaw = new Path2D();
      jaw.moveTo(-33, 0);
      jaw.quadraticCurveTo(-35, 20, 0, 23);
      jaw.quadraticCurveTo(35, 20, 33, 0);
      jaw.quadraticCurveTo(0, 5, -33, 0);
      jaw.closePath();
      const g = x.createLinearGradient(0, 0, 0, 23);
      g.addColorStop(0, RED);
      g.addColorStop(1, "#a92628");
      x.fillStyle = g;
      x.fill(jaw);
      x.beginPath();
      x.ellipse(0, 15, 10, 3.4, 0, 0, TAU);
      x.fillStyle = "rgba(255,255,255,0.22)";
      x.fill();
      x.lineWidth = 2.4;
      x.strokeStyle = INK;
      x.stroke(jaw);
      x.beginPath();
      x.moveTo(-31, 1.2);
      x.quadraticCurveTo(0, 6, 31, 1.2);
      x.lineWidth = 5.6;
      x.strokeStyle = INK;
      x.stroke();
      x.lineWidth = 3.6;
      x.strokeStyle = GOLD;
      x.stroke();
    }
  }
  // 布の からくさもよう（小さな絵を くり返す）
  const TS = 44; // u
  const TQ = dpr * u;
  const TILE = canvas(TS * TQ, TS * TQ);
  {
    const x = TILE.getContext("2d");
    if (x) {
      x.scale(TQ, TQ);
      x.fillStyle = "#3aa66a";
      x.fillRect(0, 0, TS, TS);
      x.lineCap = "round";
      x.strokeStyle = "rgba(255,255,255,0.92)";
      x.lineWidth = 2.3;
      const swirl = (cx: number, cy: number, r: number, dir: number) => {
        x.beginPath();
        for (let i = 0; i <= 28; i++) {
          const a = dir * (i / 28) * TAU * 1.35;
          const rr = r * (1 - (i / 28) * 0.85);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (i) x.lineTo(px, py);
          else x.moveTo(px, py);
        }
        x.stroke();
      };
      swirl(12, 12, 8.5, 1);
      swirl(33, 31, 8.5, -1);
      // つる（うずを つなぐ）
      x.beginPath();
      x.moveTo(20.5, 12);
      x.bezierCurveTo(28, 12, 24, 31, 24.5, 31);
      x.stroke();
      x.beginPath();
      x.moveTo(41.5, 31);
      x.bezierCurveTo(46, 31, 46, 40, 44, 44);
      x.moveTo(0, 0);
      x.bezierCurveTo(-2, 4, 2, 6, 3.5, 12);
      x.stroke();
      // 小さな葉
      x.fillStyle = "rgba(255,255,255,0.92)";
      for (const [lx, ly, a] of [
        [24, 21, 0.6],
        [6, 32, -0.8],
        [38, 9, 2.2],
      ]) {
        x.beginPath();
        x.ellipse(lx, ly, 3.4, 1.6, a, 0, TAU);
        x.fill();
      }
    }
  }
  let pat: CanvasPattern | null = null;
  let patCtx: Ctx | null = null;
  // しろの顔（布の すそから のぞく）
  const PC = 3.9; // 1 マス（u）
  const pcPx = Math.max(1, Math.round(PC * u * dpr));
  const FACE = canvas(18 * pcPx, SHIRO_FACE.length * pcPx);
  {
    const x = FACE.getContext("2d");
    const pal: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9", c: "#f7f9ff", C: "#c9d3e6" };
    if (x)
      SHIRO_FACE.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const f = pal[row[i]];
          if (!f) continue;
          x.fillStyle = f;
          x.fillRect(i * pcPx, j * pcPx, pcPx, pcPx);
        }
      });
  }

  // ── 3. 動き（かむ所・はねる所）──
  const P0: Pt = [W * 0.5, H * (tall ? 0.6 : 0.56)];
  // かむ所は、どれも 上のほう（ししまいは 下から とび上がって かんで、下へ おりる。穴が よく見える）
  const TG: Pt[] = tall
    ? [
        [W * 0.28, H * 0.2],
        [W * 0.72, H * 0.31],
        [W * 0.48, H * 0.12],
      ]
    : [
        [W * 0.24, H * 0.25],
        [W * 0.76, H * 0.3],
        [W * 0.5, H * 0.17],
      ];
  const HR = [0.14, 0.16, 0.19].map((k) => k * S * (tall ? 1 : 0.95)); // 穴の大きさ
  const SPOT: Pt = [W * 0.5, H * (tall ? 0.42 : 0.44)]; // すいこむ・おじぎをする所（頭）
  const clampX = (x: number) => Math.min(W - HW * 0.3, Math.max(HW * 0.3, x));
  const BHD: Pt[] = TG.map(([x, y]) => [x, y - BITE_Y * u]);
  // しゃがむ所・おりる所（穴の下。ずきんの上が、穴より下になる所）
  const AP: Pt[] = TG.map(([x, y], i) => [clampX(lerp(x, W / 2, 0.15)), y + HR[i] + 80 * u]);
  const QP: Pt[] = TG.map(([x, y], i) => [clampX(lerp(x, W / 2, 0.3)), y + HR[i] + 74 * u]);
  const arc = (a: Pt, b: Pt, e: number, h: number): Pt => [lerp(a[0], b[0], e), lerp(a[1], b[1], e) - Math.sin(Math.PI * e) * h];
  /** カチカチ（あごが 2 回 ならす） */
  const clackO = (t: number) => {
    let o = 0;
    for (const c of CLACKS) for (const d of [0, 150]) o = Math.max(o, Math.sin(Math.PI * clamp01((t - c - d) / 120)));
    return o * 0.55;
  };
  const poseAt = (t: number): Pose => {
    const beat = (t - B0) / BEAT;
    const bob = Math.abs(Math.sin(Math.PI * beat));
    const sway = Math.sin((Math.PI * beat) / 1) * 0.06;
    const p: Pose = { hx: P0[0], hy: P0[1], s: 1, rot: sway, o: clackO(t), eyes: 0, lx: 0, ly: 2, air: 0, sq: 1 };
    // まばたき（ときどき）
    for (const b of [1000, 2380, 4300, 6250]) if (t > b && t < b + 110) p.eyes = 1;
    if (t < ENTER[1]) {
      const e = span(t, ENTER[0], ENTER[1]);
      p.hy = lerp(H + 90 * u, P0[1], easeBack(e));
      p.air = 1 - smooth((e - 0.6) / 0.3);
      p.rot = Math.sin(e * 9) * 0.08 * (1 - e);
      return p;
    }
    if (t < TB[0] - HOP - WIND - LUNGE) {
      p.hy = P0[1] - bob * 4 * u;
      p.lx = Math.sin((t - ENTER[1]) / 200) * 3;
      return p;
    }
    if (t < SL_HOP[0]) {
      const i = t < TB[1] - HOP - WIND - LUNGE ? 0 : t < TB[2] - HOP - WIND - LUNGE ? 1 : 2;
      const tb = TB[i];
      const prev = i === 0 ? P0 : QP[i - 1];
      const look = (q: Pt) => {
        const dx = TG[i][0] - q[0];
        const dy = TG[i][1] - q[1];
        const L = Math.hypot(dx, dy) || 1;
        p.lx = (dx / L) * 3.6;
        p.ly = (dy / L) * 3.6;
      };
      if (t < tb - WIND - LUNGE) {
        // はねて 近づく
        const e = easeInOut(span(t, tb - WIND - LUNGE - HOP, tb - WIND - LUNGE));
        [p.hx, p.hy] = arc(prev, AP[i], e, S * 0.08);
        p.air = Math.sin(Math.PI * e);
        p.rot = (AP[i][0] - prev[0] > 0 ? 1 : -1) * 0.12 * Math.sin(Math.PI * e);
        look([p.hx, p.hy]);
      } else if (t < tb - LUNGE) {
        // しゃがんで、口を大きくあける（上の紙を見る）
        const e = span(t, tb - WIND - LUNGE, tb - LUNGE);
        [p.hx, p.hy] = AP[i];
        p.hy += smooth(e) * 6 * u;
        p.o = smooth(e * 1.4) * 1.05;
        p.sq = 1 - 0.14 * smooth(e);
        look(AP[i]);
      } else if (t < tb) {
        // とび上がって、ぱくっ
        const e = easeOut(span(t, tb - LUNGE, tb), 2);
        p.hx = lerp(AP[i][0], BHD[i][0], e);
        p.hy = lerp(AP[i][1] + 6 * u, BHD[i][1], e);
        p.o = 1.05;
        p.s = lerp(1, 1.05, e);
        p.sq = lerp(0.86, 1.04, smooth(e * 2));
        p.air = smooth(e * 3);
        look(AP[i]);
      } else if (t < tb + RECOIL) {
        // 紙を くわえて、下へ おりる（ぶるぶる）
        const e = span(t, tb, tb + RECOIL);
        const k = easeIn(e, 2);
        p.hx = lerp(BHD[i][0], QP[i][0], smooth(e)) + Math.sin(e * 40) * (1 - e) * 2.5 * u;
        p.hy = lerp(BHD[i][1], QP[i][1], k);
        p.o = 1.05 * (1 - smooth(span(t, tb, tb + 60))) + 0.12 * smooth(span(t, tb + 60, tb + 120));
        p.s = lerp(1.05, 1, smooth(e));
        p.air = 1 - smooth((e - 0.75) / 0.25);
        p.eyes = t > tb + 70 ? 1 : 2;
      } else {
        // もぐもぐ（おりた所で、少し つぶれて）
        const ct = t - tb - RECOIL;
        [p.hx, p.hy] = QP[i];
        p.hy -= bob * 3 * u;
        p.sq = 1 - 0.1 * Math.sin(Math.PI * clamp01(ct / 140));
        p.o = 0.12 + 0.2 * Math.abs(Math.sin(ct / 55));
        p.eyes = 1;
        p.rot = sway * 1.4;
      }
      return p;
    }
    if (t < SLURP[0]) {
      const e = easeInOut(span(t, SL_HOP[0], SL_HOP[1]));
      [p.hx, p.hy] = arc(QP[2], SPOT, e, S * 0.12);
      p.air = Math.sin(Math.PI * e);
      return p;
    }
    if (t < GULP + 160) {
      // ずるずるっ → ごっくん
      [p.hx, p.hy] = SPOT;
      const e = span(t, SLURP[0], SLURP[1]);
      if (t < SLURP[1]) {
        p.o = 1.22 * smooth(e * 5);
        p.eyes = 2;
        p.hx += Math.sin(t / 22) * 1.6 * u * smooth(e * 4);
        p.s = 1 + 0.06 * smooth(e * 3);
        p.rot = 0;
      } else {
        const g = span(t, SLURP[1], GULP + 160);
        p.o = 1.22 * (1 - smooth(g * 3));
        p.s = 1.06 - 0.06 * smooth(g);
        p.sq = 1 - 0.1 * Math.sin(Math.PI * span(t, GULP - 40, GULP + 160));
        p.eyes = 1;
        p.rot = 0;
      }
      return p;
    }
    if (t < EXIT[0]) {
      [p.hx, p.hy] = SPOT;
      // ぺこり
      const e = span(t, BOW[0], BOW[1]);
      const d = Math.sin(Math.PI * e);
      p.hy += d * S * 0.09 - (t > BOW[1] ? bob * 4 * u : 0);
      p.sq = 1 - 0.12 * d;
      p.rot = t > BOW[1] ? sway : 0;
      p.eyes = d > 0.15 || (t > BOW[1] && t < BOW[1] + 260) ? 1 : p.eyes;
      return p;
    }
    // ぴょんぴょん 右へ
    const e = span(t, EXIT[0], EXIT[1]);
    const h = e < 0.5 ? e * 2 : (e - 0.5) * 2;
    p.hx = lerp(SPOT[0], W + HW * 1.3, easeIn(e, 1.3));
    p.hy = SPOT[1] - Math.sin(Math.PI * h) * S * 0.1 + e * S * 0.12;
    p.air = Math.sin(Math.PI * h);
    p.rot = 0.12 * Math.sin(Math.PI * h);
    p.eyes = 1;
    return p;
  };

  // ── 4. 穴（ぎざぎざの丸）・紙の切れはし ──
  const HOLE: Path2D[] = [];
  const HOLEP: number[][] = [];
  for (let i = 0; i < 3; i++) {
    const pts: number[] = [];
    const ph = R0() * TAU;
    const n = mini ? 36 : 64;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU;
      const r = HR[i] * (0.86 + 0.14 * Math.sqrt(Math.abs(Math.sin(a * 4.5 + ph))));
      pts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    HOLEP.push(pts);
    const P = new Path2D();
    for (let j = 0; j < pts.length; j += 2) {
      if (j) P.lineTo(TG[i][0] + pts[j], TG[i][1] + pts[j + 1]);
      else P.moveTo(TG[i][0] + pts[j], TG[i][1] + pts[j + 1]);
    }
    P.closePath();
    HOLE.push(P);
  }
  /** 紙の切れはし（とびちる）：出る時刻・場所・速さ・回る速さ・大きさ・形 */
  type Bit = { t0: number; x: number; y: number; vx: number; vy: number; w: number; a0: number; spin: number; sh: number[] };
  const BITS: Bit[] = [];
  const kS = S / 400;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < (mini ? 5 : 13); j++) {
      const a = TAU * R0();
      const sp = (0.18 + 0.3 * R0()) * kS;
      const sh: number[] = [];
      for (let q = 0; q < 4; q++) {
        const qa = (q / 4) * TAU + (R0() - 0.5) * 0.9;
        const qr = 0.6 + 0.4 * R0();
        sh.push(Math.cos(qa) * qr, Math.sin(qa) * qr);
      }
      BITS.push({ t0: TB[i] + R0() * 40, x: TG[i][0] + Math.cos(a) * HR[i] * 0.9, y: TG[i][1] + Math.sin(a) * HR[i] * 0.9, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.22 * kS, w: S * (0.016 + 0.016 * R0()), a0: TAU * R0(), spin: (R0() - 0.5) * 0.02, sh });
    }
  const BIT_LIFE = 950;
  const GB = 0.0013 * kS; // 重さ

  // ── 5. 紙ふぶき（8 色）──
  type Conf = { k: number; t0: number; x: number; y: number; vx: number; vy: number; ph: number; spin: number; fl: number };
  const CONF: Conf[] = [];
  const NCF = mini ? 32 : 96;
  for (let i = 0; i < NCF; i++) {
    const a = -Math.PI / 2 + (R0() - 0.5) * 2.4;
    const sp = (0.45 + 0.55 * R0()) * kS * (tall ? 1.15 : 1);
    CONF.push({ k: i % 8, t0: CONF0 + R0() * 140, x: SPOT[0] + (R0() - 0.5) * 60 * u, y: SPOT[1] - 30 * u + (R0() - 0.5) * 30 * u, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ph: TAU * R0(), spin: (R0() - 0.5) * 0.02, fl: 0.006 + 0.01 * R0() });
  }
  CONF.sort((a, b) => a.k - b.k);
  const CW = S * 0.024;
  const CH = S * 0.014;
  const TD = 340; // 空気で ゆっくりになる
  const GC = 0.0011 * kS;

  // ── 6. 音 ──
  const notes: Note[] = [];
  for (let i = 0; B0 + i * BEAT < END - 200; i++) {
    const t = B0 + i * BEAT;
    if (t > SLURP[0] - 100 && t < BOW[0]) continue;
    notes.push(i % 2 === 0 ? { t, n: -17, kind: "pop", v: 0.46 } : { t, n: 24, kind: "chip", v: 0.07 });
  }
  // ふえ（陽の音階で、はじめと おわりに）
  [14, 16, 19, 16, 14, 19, 21].forEach((n, i) => notes.push({ t: B0 + 80 + i * (BEAT / 2), n, kind: "box", v: 0.22 }));
  [19, 21, 23, 21, 19, 26].forEach((n, i) => notes.push({ t: BOW[1] + 40 + i * (BEAT / 2), n, kind: "box", v: 0.2 }));
  for (const c of CLACKS) for (const d of [0, 150]) notes.push({ t: c + d + 40, n: 19, kind: "chip", v: 0.16 });
  // ふえの音ぷの 絵（音と同じ時刻。[時刻, 色]）
  const FLUTE: [number, number][] = [...[0, 1, 2, 3, 4, 5, 6].map((i): [number, number] => [B0 + 80 + i * (BEAT / 2), i]), ...[0, 1, 2, 3, 4, 5].map((i): [number, number] => [BOW[1] + 40 + i * (BEAT / 2), i + 2])];
  for (let i = 0; i < 3; i++) {
    notes.push({ t: TB[i] - LUNGE - WIND + 20, kind: "swish", v: 0.12 });
    notes.push({ t: TB[i], n: 7 + i * 2, kind: "pop", v: 0.55 });
    notes.push({ t: TB[i] + 20, n: 24 + i * 2, kind: "chip", v: 0.12 });
    for (let j = 0; j < 3; j++) notes.push({ t: TB[i] + RECOIL + 40 + j * 110, n: 2 + j * 3, kind: "pop", v: 0.16 });
  }
  notes.push({ t: SLURP[0] + 60, kind: "swish", v: 0.36 });
  notes.push({ t: SLURP[0] + 300, kind: "swish", v: 0.36 });
  notes.push({ t: GULP, n: -8, kind: "pop", v: 0.55 });
  notes.push({ t: BOW[0] + 200, n: 12, kind: "bell", v: 0.3 });
  for (let k = 0; k < 8; k++) notes.push({ t: CONF0 + 20 + k * 55, n: SCALE[k] + 12, kind: "box", v: 0.3 });
  [12, 16, 19].forEach((n, i) => notes.push({ t: SAY[0] + 40 + i * 40, n, kind: "bell", v: 0.2 }));

  // ── 7. 描く道具 ──
  const LPX = Math.max(12, Math.min(S * 0.05, 24));
  /** 字（白いふちどり。まん中 x・下 y） */
  const label = (ctx: Ctx, s: string, x: number, y: number, px: number, al: number, sc = 1, rot = 0, col = INK) => {
    if (al <= 0.01 || mini) return;
    ctx.save();
    ctx.globalAlpha = al;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.font = `${Math.round(px)}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2.5, px * 0.3);
    ctx.strokeText(s, 0, 0);
    ctx.fillStyle = col;
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  /** ポンと出て、少しして消える字の こさ・大きさ */
  const popIn = (t: number, t0: number, hold: number): [number, number] => {
    const a = span(t, t0, t0 + 140);
    return [smooth(a * 1.6) * (1 - smooth(span(t, t0 + hold, t0 + hold + 160))), lerp(0.5, 1, easeBack(a))];
  };
  /** 4 つの角の形を、回して ぬる */
  const quad = (ctx: Ctx, x: number, y: number, sh: number[], w: number, h: number, a: number) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    ctx.beginPath();
    for (let q = 0; q < 8; q += 2) {
      const px = sh[q] * w;
      const py = sh[q + 1] * h;
      const X = x + px * c - py * s;
      const Y = y + px * s + py * c;
      if (q) ctx.lineTo(X, Y);
      else ctx.moveTo(X, Y);
    }
    ctx.closePath();
  };
  const RECT = [-1, -1, 1, -1, 1, 1, -1, 1];
  /** ♪（玉の まん中 x, y・大きさ s） */
  const noteGlyph = (ctx: Ctx, x: number, y: number, s: number, col: string) => {
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.56, s * 0.4, -0.42, 0, TAU);
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, s * 0.17);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + s * 0.47, y - s * 0.12);
    ctx.lineTo(x + s * 0.47, y - s * 1.75);
    ctx.quadraticCurveTo(x + s * 1.15, y - s * 1.35, x + s * 1.02, y - s * 0.78);
    ctx.stroke();
  };
  /** 目（頭の u の中で） */
  const eyesAt = (c: Ctx, kind: number, lx: number, ly: number) => {
    c.lineCap = "round";
    c.lineJoin = "round";
    for (const sg of [-1, 1]) {
      const ex = sg * 21;
      const ey = -4;
      if (kind === 0) {
        c.beginPath();
        c.arc(ex, ey, 13, 0, TAU);
        c.fillStyle = "#ffffff";
        c.fill();
        c.lineWidth = 2.3;
        c.strokeStyle = INK;
        c.stroke();
        c.fillStyle = INK;
        c.beginPath();
        c.arc(ex + lx, ey + ly, 8.2, 0, TAU);
        c.fill();
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.arc(ex + lx - 2.8, ey + ly - 3.1, 3.1, 0, TAU);
        c.fill();
        c.beginPath();
        c.arc(ex + lx + 2.7, ey + ly + 2.6, 1.4, 0, TAU);
        c.fill();
      } else if (kind === 1) {
        c.beginPath();
        c.moveTo(ex - 9.5, ey + 3);
        c.quadraticCurveTo(ex, ey - 10, ex + 9.5, ey + 3);
        c.lineWidth = 3.6;
        c.strokeStyle = INK;
        c.stroke();
      } else {
        c.beginPath();
        c.moveTo(ex - sg * 8, ey - 7);
        c.lineTo(ex + sg * 6, ey);
        c.lineTo(ex - sg * 8, ey + 7);
        c.lineWidth = 3.6;
        c.strokeStyle = INK;
        c.stroke();
      }
    }
  };
  /** 布（頭のまわりの ずきん から すそまで。dx：すそのずれ）。u の まま */
  const cloth = (c: Ctx, dx: number, flap: number) => {
    c.beginPath();
    c.moveTo(-60, 8);
    c.bezierCurveTo(-64, -30, -38, -58, 0, -58);
    c.bezierCurveTo(38, -58, 64, -30, 60, 8);
    c.bezierCurveTo(66, 46, 80 + dx * 0.6, 84, 84 + dx, HEM);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x0 = 84 + dx - (168 * i) / n;
      const x1 = 84 + dx - (168 * (i + 1)) / n;
      c.quadraticCurveTo((x0 + x1) / 2, HEM + 10 + Math.sin(i * 1.7 + flap) * 2.5, x1, HEM);
    }
    c.bezierCurveTo(-80 + dx * 0.6, 84, -66, 46, -60, 8);
    c.closePath();
  };
  /** しろの足（ドットの線と足先。air：うく） */
  const legs = (c: Ctx, x: number, y: number, step: number, air: number) => {
    c.fillStyle = INK;
    const L = LEGC;
    const sx = (v: number) => Math.round((x + v * L) * dpr) / dpr;
    for (const sg of [-1, 1]) {
      const up = air > 0.3 ? 1 : (step > 0) === sg > 0 ? 1 : 0;
      const len = air > 0.3 ? 2 : 3 - up;
      const lx = sx(sg * 2.5 - 0.5);
      const y0 = y - L;
      c.fillRect(lx, y0, L, (len + 1) * L);
      const fx = sg < 0 ? lx - L : lx;
      c.fillRect(fx, y0 + len * L, L * 2, L);
    }
  };
  /** ししまいを描く（p：かっこう。piece：くわえた紙の大きさ（0 なし）・pi：どの穴の紙か） */
  const lion = (ctx: Ctx, p: Pose, t: number, dx: number, piece: number, pi: number, peek: number) => {
    const step = Math.sin((Math.PI * (t - B0)) / BEAT);
    // 足（すその下）
    legs(ctx, p.hx + dx * u, p.hy + (HEM + 2) * u, step, p.air);
    // 布
    ctx.save();
    ctx.translate(p.hx, p.hy);
    ctx.rotate(p.rot * 0.4);
    ctx.scale(u, u * (0.92 + 0.08 * p.sq));
    if (patCtx !== ctx) {
      pat = ctx.createPattern(TILE, "repeat");
      // もようの 1 点を、画面の 1 点に（DOMMatrix がない古いブラウザは、少し大きな もようのまま）
      if (typeof DOMMatrix !== "undefined") pat?.setTransform(new DOMMatrix([1 / TQ, 0, 0, 1 / TQ, 0, 0]));
      patCtx = ctx;
    }
    cloth(ctx, dx, t / 160);
    ctx.fillStyle = pat ?? "#3aa66a";
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#1c5f3b";
    ctx.stroke();
    if (peek > 0.01) {
      // すそが少し あがって、しろの顔が のぞく
      const ax = dx * 0.9 - 2;
      const ah = 50 * peek;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ax - 40, HEM + 2);
      ctx.bezierCurveTo(ax - 40, HEM - ah * 1.33, ax + 40, HEM - ah * 1.33, ax + 40, HEM + 2);
      ctx.closePath();
      ctx.fillStyle = "#123a25";
      ctx.fill();
      ctx.clip();
      ctx.drawImage(FACE, ax - 8 * PC, HEM + 2 - 11.6 * PC * peek, 18 * PC, SHIRO_FACE.length * PC);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(ax - 40, HEM + 2);
      ctx.bezierCurveTo(ax - 40, HEM - ah * 1.33, ax + 40, HEM - ah * 1.33, ax + 40, HEM + 2);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "#1c5f3b";
      ctx.stroke();
    }
    // 頭の下の かげ
    ctx.beginPath();
    ctx.ellipse(0, 26, 50, 22, 0, 0, TAU);
    ctx.fillStyle = "rgba(10,50,30,0.22)";
    ctx.fill();
    ctx.restore();
    // 頭（回す・大きさ）
    ctx.save();
    ctx.translate(p.hx, p.hy);
    ctx.rotate(p.rot);
    ctx.scale(p.s * u, p.s * u * p.sq);
    const o = Math.max(0, p.o);
    if (o > 0.02) {
      // 口の中・舌
      ctx.beginPath();
      ctx.ellipse(0, 28 + 12 * o, 30, 5 + 13.5 * o, 0, 0, TAU);
      ctx.fillStyle = "#6e1a2a";
      ctx.fill();
      if (o > 0.25) {
        ctx.beginPath();
        ctx.ellipse(0, 31 + 19 * o, 15, 4 + 3 * o, 0, 0, TAU);
        ctx.fillStyle = "#f2809c";
        ctx.fill();
      }
    }
    // あご
    ctx.save();
    ctx.translate(0, 30 + 24 * o);
    ctx.scale(1, 1 - 0.06 * o);
    ctx.drawImage(JAW, JX0, JY0, JX1 - JX0, JY1 - JY0);
    ctx.restore();
    // くわえた紙（口の 右はしから はみ出す。かんだ所は ぎざぎざ）
    if (piece > 0.02) {
      const P = HOLEP[pi];
      const r = 23 * (piece / HR[pi]); // u
      const k = r / HR[pi];
      ctx.save();
      ctx.translate(22 + r * 0.3, 31 + 12 * o);
      ctx.rotate(0.45);
      ctx.beginPath();
      for (let j = 0; j < P.length; j += 2) {
        const X = P[j] * k;
        const Y = P[j + 1] * k * 0.78;
        if (j) ctx.lineTo(X, Y);
        else ctx.moveTo(X, Y);
      }
      ctx.closePath();
      ctx.fillStyle = env.paper;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(31,37,71,0.55)";
      ctx.stroke();
      // 紙の おり目
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.1);
      ctx.lineTo(r * 0.45, r * 0.18);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(31,37,71,0.22)";
      ctx.stroke();
      ctx.restore();
    }
    ctx.drawImage(HEAD, HX0, HY0, HX1 - HX0, HY1 - HY0);
    eyesAt(ctx, p.eyes, p.lx, p.ly);
    ctx.restore();
  };

  // 裏の絵を、ここで本当に描き終えておく。字も 1 回 描いておく（はじめて描く字は重い）
  for (const c of [HEAD, JAW, TILE, FACE]) c.getContext("2d")?.getImageData(0, 0, 1, 1);
  const SAY_TXT = "いい 年に なりますように";
  if (!mini) {
    const tc = canvas(8, 8);
    const x = tc.getContext("2d");
    if (x) {
      for (const [s, px] of [
        ["ドン", LPX],
        ["カチカチ", LPX],
        ["ぱくっ！", LPX * 1.6],
        ["もぐもぐ", LPX],
        ["ずるずるっ", LPX * 1.2],
        ["ごっくん", LPX * 1.1],
        [SAY_TXT, LPX * 1.05],
      ] as const) {
        x.font = `${Math.round(px)}px ${font}`;
        x.strokeText(s, 0, 6);
        x.fillText(s, 0, 6);
      }
      x.getImageData(0, 0, 1, 1);
    }
    tc.width = tc.height = 0;
  }
  const RIM = "rgba(120,104,86,0.34)";
  const RIMW = Math.max(2, S * 0.008);

  return {
    end: END,
    // カードの見本：3 つめを ぱくっ として、紙を くわえて もぐもぐ（穴が 3 つ）
    preview: TB[2] + RECOIL + 120,
    notes,
    dispose() {
      for (const c of [HEAD, JAW, TILE, FACE]) {
        c.width = 0;
        c.height = 0;
      }
      pat = null;
      patCtx = null;
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      if (t <= B0) {
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      const p = poseAt(t);
      const holes = TB.filter((b) => t >= b).length;

      // ── 紙（穴をあける。すいこむときは、口へ 回りながら 小さく）──
      const sl = span(t, SLURP[0] + 60, SLURP[1]);
      if (sl < 1) {
        ctx.save();
        const mx = SPOT[0];
        const my = SPOT[1] + (BITE_Y + 8) * u;
        if (sl > 0) {
          const k = (1 - sl) ** 2.1;
          ctx.translate(mx, my);
          ctx.rotate(sl * sl * 2.4);
          ctx.scale(k * (1 + 0.06 * Math.sin(sl * 16)), k * (1 - 0.06 * Math.sin(sl * 16)));
          ctx.translate(-mx, -my);
        }
        ctx.fillStyle = env.paper;
        ctx.fillRect(0, 0, W, H);
        if (sl > 0) {
          ctx.lineWidth = Math.max(2, S * 0.01) / Math.max(0.05, (1 - sl) ** 2.1);
          ctx.strokeStyle = "rgba(31,37,71,0.18)";
          ctx.strokeRect(0, 0, W, H);
        }
        for (let i = 0; i < holes; i++) {
          ctx.strokeStyle = RIM;
          ctx.lineWidth = RIMW;
          ctx.stroke(HOLE[i]);
        }
        ctx.globalCompositeOperation = "destination-out";
        for (let i = 0; i < holes; i++) ctx.fill(HOLE[i]);
        ctx.restore();
      }

      // ── すいこむ線（口へ）──
      if (t > SLURP[0] && t < SLURP[1] + 60 && !mini) {
        const mx = SPOT[0];
        const my = SPOT[1] + (BITE_Y + 8) * u;
        ctx.strokeStyle = "rgba(31,37,71,0.4)";
        ctx.lineWidth = Math.max(1.5, S * 0.006);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + 0.2;
          const ph = ((t - SLURP[0]) / 260 + i * 0.37) % 1;
          const r0 = S * (0.62 - 0.42 * ph);
          const r1 = r0 - S * 0.09;
          ctx.globalAlpha = Math.sin(Math.PI * ph) * (1 - smooth(span(t, SLURP[1] - 100, SLURP[1] + 60)));
          ctx.beginPath();
          ctx.moveTo(mx + Math.cos(a) * r0, my + Math.sin(a) * r0 * 0.8);
          ctx.lineTo(mx + Math.cos(a) * r1, my + Math.sin(a) * r1 * 0.8);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // ── 紙ふぶき（ししまいの うしろから）──
      if (t > CONF0) {
        const al = 1 - smooth(span(t, END - 420, END - 60));
        let last = -1;
        for (const c of CONF) {
          const tau = t - c.t0;
          if (tau < 0) continue;
          const dk = 1 - Math.exp(-tau / TD);
          const x = c.x + c.vx * TD * dk + Math.sin(tau * c.fl + c.ph) * 9 * kS;
          const y = c.y + c.vy * TD * dk + GC * TD * (tau - TD * dk);
          if (y > H + 10 || x < -10 || x > W + 10) continue;
          if (c.k !== last) {
            ctx.fillStyle = dyes[c.k];
            last = c.k;
          }
          ctx.globalAlpha = al * smooth(tau / 60);
          const flip = Math.cos(tau * 0.012 + c.ph);
          quad(ctx, x, y, RECT, CW / 2, (CH / 2) * (0.25 + 0.75 * Math.abs(flip)), c.ph + tau * c.spin);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // ── ふえの音ぷ（8 色。下の すみから、ゆらゆら上へ）──
      if (!mini)
        for (const [t0, k] of FLUTE) {
          const e = (t - t0) / 1000;
          if (e <= 0 || e >= 1) continue;
          const left = k % 2 === 0;
          const x = (left ? S * 0.09 : W - S * 0.11) + Math.sin(e * 7 + k) * S * 0.03;
          const y = H * 0.8 - e * H * 0.22;
          ctx.globalAlpha = smooth(e * 6) * (1 - smooth((e - 0.6) / 0.4));
          noteGlyph(ctx, x, y, S * 0.034, dyes[k % 8]);
        }
      ctx.globalAlpha = 1;

      // ── ししまい ──
      const prev = poseAt(t - 60);
      const dx = Math.max(-18, Math.min(18, -((p.hx - prev.hx) / 60) * 30 / u));
      let piece = 0;
      let pi = 0;
      for (let i = 0; i < 3; i++) {
        const a = TB[i];
        const end = i === 2 ? SL_HOP[0] - 40 : TB[i] + RECOIL + 330;
        if (t > a + 20 && t < end) {
          const chew = Math.max(0, t - a - RECOIL);
          piece = HR[i] * (1 - Math.min(0.75, chew / 450)) * (1 - smooth(span(t, end - 90, end)));
          pi = i;
        }
      }
      const peek = smooth(span(t, PEEK[0], PEEK[0] + 220)) * (1 - smooth(span(t, PEEK[1] - 200, PEEK[1])));
      if (peek > 0.01) p.ly = 3.6 + 1.5 * peek;
      if (p.hx > -HW * 1.2 && p.hx < W + HW * 1.2) lion(ctx, p, t, dx, piece, pi, peek);

      // ── 紙の切れはし ──
      if (t > TB[0] && t < TB[2] + BIT_LIFE + 60) {
        ctx.fillStyle = env.paper;
        ctx.strokeStyle = "rgba(31,37,71,0.4)";
        ctx.lineWidth = Math.max(1, S * 0.0028);
        for (const b of BITS) {
          const tau = t - b.t0;
          if (tau < 0 || tau > BIT_LIFE) continue;
          const x = b.x + b.vx * tau;
          const y = b.y + b.vy * tau + 0.5 * GB * tau * tau;
          ctx.globalAlpha = 1 - smooth((tau - BIT_LIFE + 220) / 220);
          quad(ctx, x, y, b.sh, b.w, b.w * 0.8, b.a0 + b.spin * tau);
          ctx.fill();
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // ── 字 ──
      // ドン（はじめと、おわりの おどり）
      for (let i = 0; B0 + i * BEAT < END - 300; i += 2) {
        const t0 = B0 + i * BEAT;
        if (!(t0 < TB[0] - 600 || (t0 > BOW[1] && t0 < EXIT[1] - 300))) continue;
        if (t < t0 || t > t0 + 330) continue;
        const [al, sc] = popIn(t, t0, 140);
        const left = (i / 2) % 2 === 0;
        const x = left ? S * 0.14 : W - S * 0.14;
        const y = H - S * 0.12;
        label(ctx, "ドン", x, y, LPX * 1.05, al, sc, left ? -0.12 : 0.12, "#c0392b");
        if (!mini) {
          const r = span(t, t0, t0 + 330);
          ctx.strokeStyle = `rgba(192,57,43,${(0.45 * (1 - r)).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.5, S * 0.006);
          ctx.beginPath();
          ctx.arc(x, y - LPX * 0.4, S * (0.05 + 0.08 * easeOut(r, 2)), 0, TAU);
          ctx.stroke();
        }
      }
      const cx = (x: number, px: number) => Math.min(W - px * 2.4, Math.max(px * 2.4, x));
      for (const c of CLACKS) {
        if (t < c || t > c + 520) continue;
        const [al, sc] = popIn(t, c, 320);
        const q = poseAt(c);
        const side = q.hx > W * 0.5 ? -1 : 1;
        label(ctx, "カチカチ", cx(q.hx + side * 80 * u, LPX), q.hy + 40 * u, LPX, al, sc, side * 0.12);
      }
      for (let i = 0; i < 3; i++) {
        const b = TB[i];
        // ぱくっ！（あいた穴の上に）
        if (t > b && t < b + 680) {
          const [al, sc] = popIn(t, b, 460);
          label(ctx, "ぱくっ！", cx(TG[i][0], LPX * 1.6), Math.max(LPX * 2, TG[i][1] - HR[i] * 0.15), LPX * 1.6, al, sc * (1 + 0.15 * Math.sin(Math.PI * span(t, b, b + 160))), (i - 1) * 0.12);
        }
        const mt = b + RECOIL + 20;
        if (i < 2 && t > mt && t < mt + 420) {
          const [al, sc] = popIn(t, mt, 260);
          label(ctx, "もぐもぐ", cx(QP[i][0] - 52 * u, LPX), QP[i][1] - 66 * u, LPX, al, sc, -0.1);
        }
      }
      if (t > SLURP[0] + 80 && t < SLURP[1] + 120) {
        const [al, sc] = popIn(t, SLURP[0] + 80, SLURP[1] - SLURP[0] - 80);
        label(ctx, "ずるずるっ", SPOT[0], Math.max(LPX * 1.6, SPOT[1] - 66 * u), LPX * 1.2, al, sc * (1 + 0.05 * Math.sin(t / 40)));
      }
      if (t > GULP - 20 && t < GULP + 520) {
        const [al, sc] = popIn(t, GULP - 20, 360);
        label(ctx, "ごっくん", Math.min(W - LPX * 2.6, SPOT[0] + 66 * u), SPOT[1] - 30 * u, LPX * 1.1, al, sc, 0.12);
      }
      // いい 年に なりますように（ふきだし）
      if (t > SAY[0] && t < SAY[1] && !mini) {
        const a = span(t, SAY[0], SAY[0] + 200);
        const al = smooth(a * 1.5) * (1 - smooth(span(t, SAY[1] - 220, SAY[1])));
        let px = LPX * 1.05;
        ctx.font = `${Math.round(px)}px ${font}`;
        let tw = ctx.measureText(SAY_TXT).width;
        if (tw > W - px * 3) {
          px *= (W - px * 3) / tw;
          ctx.font = `${Math.round(px)}px ${font}`;
          tw = ctx.measureText(SAY_TXT).width;
        }
        const bw = tw + px * 1.6;
        const bh = px * 2.2;
        const q = poseAt(SAY[0]);
        const cx = Math.min(W - bw / 2 - 8, Math.max(bw / 2 + 8, q.hx));
        const by = Math.max(8, q.hy - 66 * u - bh - px * 0.6);
        const sc = lerp(0.6, 1, easeBack(a));
        ctx.save();
        ctx.globalAlpha = al;
        ctx.translate(cx, by + bh / 2);
        ctx.scale(sc, sc);
        const x0 = -bw / 2;
        const y0 = -bh / 2;
        const r = bh * 0.45;
        ctx.beginPath();
        ctx.moveTo(x0 + r, y0);
        ctx.arcTo(x0 + bw, y0, x0 + bw, y0 + bh, r);
        ctx.arcTo(x0 + bw, y0 + bh, x0, y0 + bh, r);
        ctx.lineTo(q.hx - cx + px * 0.5, y0 + bh);
        ctx.lineTo(q.hx - cx + px * 0.1, y0 + bh + px * 0.75);
        ctx.lineTo(q.hx - cx - px * 0.4, y0 + bh);
        ctx.arcTo(x0, y0 + bh, x0, y0, r);
        ctx.arcTo(x0, y0, x0 + bw, y0, r);
        ctx.closePath();
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, px * 0.12);
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(SAY_TXT, 0, px * 0.06);
        // 8 色の小さな点（ふきだしの上）
        for (let k = 0; k < 8; k++) {
          ctx.fillStyle = dyes[k];
          ctx.fillRect(x0 + r + ((bw - r * 2) * (k + 0.5)) / 8 - px * 0.16, y0 + px * 0.22, px * 0.32, px * 0.32);
        }
        ctx.restore();
      }
    },
  };
};

