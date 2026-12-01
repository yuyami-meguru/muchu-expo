/*
 * おまけの演出「ぱらぱらまんが」：画面は、ノートの紙のたば（ぱらぱらまんが）。いちばん上の白紙がめくれると、
 * 紙が次々にめくれて（右下の角から、本のページのように）、紙に描いた絵が動きだす：しろ（白い紙の子）が走りだして、
 * ジャンプして、8 色の絵の具のしずくを集める。取るたびに、しろのバンダナがその色に染まって、足あとも色つきに。
 * 8 こ全部そろうと、バンダナが 8 色のにじになって、しろは右へ走っていく。さいごの 1 枚がめくれると、下のページが見える。
 * v0.40.0（2026-12-01 ユーザー「10 周目も足す」）→ おまけの演出。ひとこと「白紙のノートがめくれて、しろが走りだす」
 *
 * 流れ（ミリ秒）：
 * - 0〜：ただの白紙（ぱらぱらまんがの表紙）。120〜320 に右下の角が少しもち上がって、320〜820 にゆっくりめくれる
 * - 820〜2400：めくるのが、だんだん速くなる（1 枚目の絵：しろが立っている → まばたき → 「！」→ 走りだす）
 * - 2400〜6150：1 秒に 8 枚（0.1 秒でめくれて、少し止まる）。しろが走って、しずくを取る（ドレミファソラシドの順に、
 *   2625 から 375 ミリ秒ごと。取った絵が出た時に、その色の高さのオルゴール）。高い所のしずくは、ジャンプして取る
 *   （走ったまま取る・ジャンプして取るが交互。どちらから始まるかは、開くたびに種で変わる）
 * - 5250：8 こ目（ピンク）。5375：8 こそろって、にじのバンダナ（ドミソドの鐘）。紙ふぶき・♪。うれしくてはねて、右へ走っていく（にじ色の足あと）
 * - 6150〜6800：めくるのが、ゆっくりになる。さいごの 1 枚（にじ色の足あとと、そろった 8 色）が 6800〜7250 にめくれて、何も残らない
 *
 * 作り：
 * - めくれ方は「ページ」（page.ts）と同じ考え：角の今いる点と、もとの角の点のまん中の直線が折り目。折り目より角の側は、裏返して描く
 * - めくっているあいだに描くのは 2 枚だけ（めくれている紙と、その下の紙）。1 枚ずつ、ドット絵と、えんぴつの線で描く
 * - しろ・しずく・♪のドット絵は、はじめに小さな絵（1 マス 1 px）にしておき、毎こまは広げて置くだけ（にじまないように）
 * - 絵は、1 枚ずつ少しだけずれる（手で描いたぱらぱらまんがのように）。ずれ方は紙の番号で決める（同じ時刻なら同じ絵）
 * - めくっているときの切りぬき（clip）は 1 回だけ：下の紙を全部描いてから、上の紙の平らな所を切りぬいて重ねる（軽い・折り目にすき間ができない）
 */
import type { MakeScene, Note } from "./types";
import { easeInOut, hash, mixHex, rgba, SCALE, smooth, span } from "./util";

const END = 7300;
const SHADE = "31,37,71"; // かげ・えんぴつの色（紺）
const INK = "#1f2547";
const KAPPA = 0.35; // めくるときに、角がページの内側へ寄る量
const PEEK: [number, number] = [120, 320]; // 右下の角が少しもち上がる

type Rows = readonly string[];

/* ───── しろのドット絵（secret-jump.tsx の夢中ジャンプと同じ形。c・C はバンダナ、P はほっぺ） ───── */
const HEAD = ["..................", "....kkkkkkkkk.....", "....kwwwwwwwwk....", "....kwwwwwwwwlk...", "..kkkkkkkkkkkkkk.."];
const TAIL_A = [".kccccccccccccck..", "kcckCCCCCCCCCCCk..", "kck.kwwwwwwwwwwk..", ".k..kwwwwwkwwkwk.."];
const TAIL_B = ["kkccccccccccccck..", "kcckCCCCCCCCCCCk..", ".kk.kwwwwwwwwwwk..", "....kwwwwwkwwkwk.."];
const FACE = ["....kwwwwwkwwkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BLINK = ["....kwwwwkkwkkwk..", "....kwwwwPwwwwPk..", "....kwwwwwwkkwwk.."];
const BODY = ["...kkwwwwwwwwwwkk.", "....kwwwwwwwwwwk..", "....kllllllllllk..", "....kkkkkkkkkkkk.."];
const LEGS_STAND = ["......k....k......", "......k....k......", ".....kk....kk....."];
const LEGS_A = [".....k......k.....", "....k........k....", "...kk........kk..."];
const LEGS_B = [".......k..k.......", ".......k..k.......", "......kk..kk......"];
const JUMP: Rows = [
  ...HEAD,
  ...TAIL_B,
  "...kkwwwwwkwwkwkk.",
  "...kkwwwwPwwwwPkk.",
  "....kwwwwwwkkwwk..",
  "....kwwwwwwwwwwk..",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  "......kk..kk......",
  ".....k....k.......",
  "..................",
];
/** しろの形：0 立つ・1 まばたき・2 走る（足をひらく）・3 走る（足をとじる）・4 ジャンプ */
const POSES: Rows[] = [
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_STAND],
  [...HEAD, ...TAIL_A, ...BLINK, ...BODY, ...LEGS_STAND],
  [...HEAD, ...TAIL_A, ...FACE, ...BODY, ...LEGS_A],
  [...HEAD, ...TAIL_B, ...FACE, ...BODY, ...LEGS_B],
  JUMP,
];
const STAND = 0;
const BLINK_P = 1;
const RUN_A = 2;
const RUN_B = 3;
const JUMP_P = 4;
const SH = 19; // しろの絵の高さ（マス）
/** 絵の具のしずく（c はその色、C はかげ） */
const DROP: Rows = ["...k...", "..kck..", ".kccck.", ".kwcck.", "kwcccck", "kwcccck", "kccccCk", ".kcCCk.", "..kkk.."];
/** 上にならべる 8 つの印（小さなしずく） */
const MINI: Rows = ["..k..", ".kck.", "kcwck", "kccck", "kcCck", ".kkk."];
/** ♪ */
const NOTE: Rows = ["....kkkk", "....kcck", "....kck.", "....kck.", "....kck.", ".kkkkck.", "kcccck..", "kccck...", ".kkk...."];

const BASE_PAL: Record<string, string> = { k: INK, w: "#ffffff", l: "#c9d3e6", P: "#f7a9c9" };
const shadeOf = (hex: string) => mixHex(hex, INK, 0.3);

/** 1 マス 1 px の絵を作る。col(ch, x) が色を返す（なければ透明） */
function bake(rows: Rows, col: (ch: string, x: number) => string | undefined) {
  const w = Math.max(...rows.map((r) => r.length));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = rows.length;
  const x = c.getContext("2d");
  if (!x) return c;
  rows.forEach((row, y) => {
    for (let i = 0; i < row.length; i++) {
      const f = row[i] === "." ? undefined : col(row[i], i);
      if (!f) continue;
      x.fillStyle = f;
      x.fillRect(i, y, 1, 1);
    }
  });
  return c;
}

/** 1 枚の絵（ぱらぱらまんがの 1 こま） */
type Frame = {
  /** しろの形（-1：しろはいない） */
  pose: number;
  /** バンダナの色（-1 白・0〜7・8 にじ） */
  band: number;
  /** しろの左はし（画面の左からのマス）と、高さ（地面からのマス） */
  x: number;
  y: number;
  /** カメラの位置（世界のマス。地面の模様・しずく・足あとが、これだけ左へずれる） */
  cam: number;
  /** しずく k を取った紙からの数（-1：まだ・この紙で取った＝0） */
  got: number[];
  /** 地面をけった・着地した（足もとに、けむり） */
  dust: boolean;
  /** 走っている（うしろに線） */
  run: boolean;
};

export const make: MakeScene = (W0, H0, env) => {
  const W = Math.max(8, W0);
  const H = Math.max(8, H0);
  const mini = !!env.mini;
  const port = H >= W * 0.9;
  const PAPER = env.paper;
  const BACK = mixHex(env.paper, "#8f8774", 0.13); // 紙の裏（少し暗い）
  const dyes = env.dyes;

  // ── 1. めくる時刻：はじめはゆっくり、だんだん速く（1 秒に 8 枚）、おしまいはゆっくり ──
  const FT0: number[] = []; // めくりはじめ
  const FDU: number[] = []; // めくる長さ
  const slow: [number, number, number][] = [
    [320, 500, 140], // [はじめ, 長さ, 止まる間] 表紙
    [0, 340, 100],
    [0, 260, 80],
    [0, 210, 60],
    [0, 170, 50],
    [0, 140, 30],
  ];
  let tt = 0;
  slow.forEach(([a, d, g], i) => {
    const s = i === 0 ? a : tt;
    FT0.push(s);
    FDU.push(d);
    tt = s + d + g;
  });
  // 1 秒に 8 枚（0.1 秒でめくれて、0.025 秒止まる）。しずくを取る絵が、2625 から 375 ミリ秒ごとに出るように
  tt = 2400;
  while (tt < 6150) {
    FT0.push(tt);
    FDU.push(100);
    tt += 125;
  }
  // おしまいは、ゆっくり
  for (const [d, g] of [
    [110, 60],
    [140, 160],
  ]) {
    FT0.push(tt);
    FDU.push(d);
    tt += d + g;
  }
  FT0.push(6800);
  FDU.push(450);
  const NP = FT0.length; // 紙の数（さいごの紙がめくれると、何も残らない）
  /** 紙 p が全部見えた時刻（その前の紙が、めくれおわった時刻） */
  const shown = (p: number) => (p === 0 ? 0 : FT0[p - 1] + FDU[p - 1]);

  // ── 2. お話（紙ごとの絵）──
  const S0 = Math.min(W / 62, H / 70, 9);
  const S = Math.max(1, Math.round(S0 * 2) / 2); // 1 マスの大きさ（px）
  const VW = W / S; // 画面のはば（マス）
  const GY = Math.round(H * (port ? 0.68 : 0.72)); // 地面の線（px）
  const X0 = Math.round(VW * (port ? 0.15 : 0.22)); // しろの左はし（マス）
  const HUD_Y = Math.round(H * (port ? 0.1 : 0.12)); // 8 つの印の、上はし（px）
  // しずくの高さ（地面からのマス）：低い・中くらい・高い。小さな画面では、上の印にかからないように縮める
  const roomDots = (GY - HUD_Y - 9 * S) / S - 12;
  const hk = Math.min(1, roomDots / 43);
  const LOW = 5;
  const MID = Math.round(22 * hk);
  const HIGH = Math.round(34 * hk);
  // 低い（走ったまま取る）と、ジャンプして取るのを、交互に（どちらから始まるかは、開くたびに種で変わる）
  const DROP_H = Math.abs(env.seed) % 2 ? [MID, LOW, HIGH, LOW, MID, LOW, HIGH, LOW] : [LOW, MID, LOW, HIGH, LOW, MID, LOW, HIGH];
  const CATCH = [8, 11, 14, 17, 20, 23, 26, 29]; // しずく k を取る紙
  const RAINBOW = CATCH[7] + 1; // にじになる紙（8 こ目を取った、つぎの紙）
  const RUN0 = 5; // 走りはじめる紙
  const HOP0 = 33; // 着地して、うれしくて 1 回はねる（2 枚。そのあと、走りだす所に着地）
  const OFF0 = 35; // ここから右へ走っていく（カメラは止まる）
  /** しろが走った長さ（世界のマス） */
  const dist = (p: number) => (p < RUN0 ? 0 : p === RUN0 ? 2 : p === RUN0 + 1 ? 6 : 11 + 6 * (p - RUN0 - 2));
  const DROP_X = CATCH.map((c) => dist(c) + 9); // しずくの世界の位置（まん中）
  /** 紙 p での、しろの高さ（ジャンプ。中くらいは 3 枚、高いのは 4 枚。取る紙が、いちばん高い） */
  const jumpY = (p: number) => {
    let y = 0;
    DROP_H.forEach((h, k) => {
      const J = h - 10;
      if (J <= 0) return;
      const d = p - CATCH[k];
      const arc = h === HIGH ? [0.55, 0.9, 1, 0.6] : [0, 0.7, 1, 0.5];
      if (d >= -2 && d <= 1) y = Math.max(y, Math.round(J * arc[d + 2]));
    });
    const hop = p - HOP0;
    if (hop >= 0 && hop < 2) y = Math.max(y, Math.round([7, 5][hop] * hk));
    return y;
  };
  const FR: Frame[] = [];
  for (let p = 0; p < NP; p++) {
    const y = p >= 1 ? jumpY(p) : 0;
    const cam = dist(Math.min(p, OFF0));
    const run = p >= RUN0 - 1;
    let band = -1;
    CATCH.forEach((c, k) => {
      if (p >= c) band = k;
    });
    if (p >= RAINBOW) band = 8;
    // 右へ走っていく：3 枚で、画面の外へ
    const x = X0 + (p > OFF0 ? Math.round(((VW - X0 + 4) / 3) * (p - OFF0)) : 0);
    const pose = p === 0 || x > VW + 2 ? -1 : y > 0 ? JUMP_P : p === 2 ? BLINK_P : p < RUN0 - 1 ? STAND : p % 2 ? RUN_A : RUN_B;
    const prevY = p >= 2 ? jumpY(p - 1) : 0;
    FR.push({
      pose,
      band,
      x,
      y,
      cam,
      got: CATCH.map((c) => (p >= c ? p - c : -1)),
      dust: p === RUN0 || (y === 0 && prevY > 0),
      run: run && y === 0,
    });
  }
  // 足あと（はじめのしずくを取ってから。地面を走ったところに 4.5 マスごと。にじのあとは 8 色を順に）
  const FOOT: { x: number; p: number; c: number; d: number }[] = [];
  {
    let last = -Infinity;
    for (let p = CATCH[0]; p < NP; p++) {
      const f = FR[p];
      if (f.y > 0) {
        last = -Infinity;
        continue;
      }
      const fx = f.cam + Math.min(f.x, VW + 2) - X0 + 9; // 足もとの、世界の位置
      for (let x = last === -Infinity ? fx - 3 : last + 4.5; x <= fx + 0.01; x += 4.5) {
        FOOT.push({ x, p, c: f.band === 8 ? FOOT.length % 8 : f.band, d: FOOT.length % 2 });
        last = x;
      }
    }
  }
  // 雲（遠くなので、ゆっくり動く）と、地面の草（地面といっしょに動く）
  const R0 = (k: number) => hash(k * 7 + 3, Math.abs(env.seed) * 13 + 5);
  const CLOUDS = [0, 1, 2].map((k) => ({ x: (k * 0.41 + 0.2 * R0(k)) * VW * 1.3, y: HUD_Y + (14 + 10 * R0(k + 9)) * S + (k % 2) * 6 * S, s: 0.8 + 0.5 * R0(k + 4) }));
  const TUFT = 13; // 草のあいだ（マス）

  // ── 3. ドット絵（はじめに作る）──
  const bandPal = (b: number) => (b < 0 ? { c: "#f4f6fb", C: "#c9d3e6" } : { c: dyes[b], C: shadeOf(dyes[b]) });
  const shiro = new Map<number, HTMLCanvasElement>();
  const shiroImg = (pose: number, band: number) => {
    const key = pose * 16 + band + 1;
    let img = shiro.get(key);
    if (!img) {
      img = bake(POSES[pose], (ch, x) => {
        if (ch === "c" || ch === "C") {
          // にじ：2 マスずつ、8 色を順に
          const b = band === 8 ? Math.floor(Math.max(0, x - 1) / 2) % 8 : band;
          return bandPal(b)[ch];
        }
        return BASE_PAL[ch];
      });
      shiro.set(key, img);
    }
    return img;
  };
  // 使う絵だけ、はじめに作っておく（めくっているときに作らない）
  for (const f of FR) if (f.pose >= 0) shiroImg(f.pose, f.band);
  const DROPS = dyes.map((c) => bake(DROP, (ch) => (ch === "c" ? c : ch === "C" ? shadeOf(c) : BASE_PAL[ch])));
  const MINIS = dyes.map((c) => bake(MINI, (ch) => (ch === "c" ? c : ch === "C" ? shadeOf(c) : BASE_PAL[ch])));
  const MINI0 = bake(MINI, (ch) => (ch === "k" ? "rgba(31,37,71,0.35)" : undefined));
  const NOTES = dyes.map((c) => bake(NOTE, (ch) => (ch === "c" ? c : BASE_PAL[ch])));
  const IMGS = () => [...shiro.values(), ...DROPS, ...MINIS, MINI0, ...NOTES];

  // ── 4. 1 枚の紙を描く ──
  const lw = Math.max(1, S * 0.3); // えんぴつの線の太さ
  const ruleGap = Math.max(14, Math.round(H / 26));
  const fontPx = Math.max(10, Math.round(S * 2.2));
  let snap = 1; // 画面の細かさ（ドット絵を、画面の点にそろえる）
  const px = (v: number) => Math.round(v * snap) / snap;
  const put = (ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, k = 1) => {
    ctx.drawImage(img, px(x), px(y), px(img.width * S * k), px(img.height * S * k));
  };
  /** 紙 p のゆれ（手で描いたように、紙ごとに少しずれる。マス） */
  const jit = (p: number, k: number) => (hash(p * 31 + k, 77 + Math.abs(env.seed)) - 0.5) * 0.8;

  /** 紙 p を描く。BB（いま描く所をかこむ四角）の外は、紙の色をぬらない（めくっているあいだは、切りぬいた所だけ見える） */
  const drawPage = (ctx: CanvasRenderingContext2D, p: number) => {
    ctx.fillStyle = PAPER;
    ctx.fillRect(BB[0], BB[1], BB[2] - BB[0], BB[3] - BB[1]);
    if (p === 0) return; // 表紙：ただの白紙
    const f = FR[p];
    ctx.imageSmoothingEnabled = false;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // ノートの線（うすい水色）と、左のふちの線（うすい赤）
    if (!mini) {
      ctx.strokeStyle = rgba(dyes[4], 0.22);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = ruleGap * 2.5; y < H - ruleGap * 0.5; y += ruleGap) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(W, Math.round(y) + 0.5);
      }
      ctx.stroke();
      ctx.strokeStyle = rgba(dyes[0], 0.2);
      ctx.beginPath();
      ctx.moveTo(Math.round(W * 0.07) + 0.5, 0);
      ctx.lineTo(Math.round(W * 0.07) + 0.5, H);
      ctx.stroke();
    }
    const camPx = (wx: number) => (X0 + (wx - f.cam)) * S; // 世界のマス → 画面の px
    const j0 = jit(p, 0) * S;
    const j1 = jit(p, 1) * S;
    // 雲（えんぴつの輪郭）
    ctx.strokeStyle = rgba(INK, 0.45);
    ctx.lineWidth = lw * 0.8;
    ctx.beginPath();
    for (const c of CLOUDS) {
      const span2 = VW * 1.3 * S;
      const x = ((((c.x - f.cam * 0.35) * S) % span2) + span2) % span2 - 8 * S + j0;
      const y = c.y + j1;
      const r = 3.2 * S * c.s;
      ctx.moveTo(x + r * 2.2, y);
      ctx.arc(x + r * 1.2, y, r, 0, Math.PI, true);
      ctx.arc(x - r * 0.1, y - r * 0.35, r * 1.25, 0, Math.PI, true);
      ctx.arc(x - r * 1.5, y, r * 0.85, 0, Math.PI, true);
      ctx.closePath();
    }
    ctx.stroke();
    // 地面の線（少しゆれる）と、草
    ctx.strokeStyle = rgba(INK, 0.72);
    ctx.lineWidth = lw;
    ctx.beginPath();
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const x = (i / segs) * W;
      const y = GY + (hash(i * 13 + p * 7, 5) - 0.5) * S * 0.5;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (!mini) {
      ctx.lineWidth = lw * 0.8;
      ctx.beginPath();
      const first = Math.floor((f.cam - X0) / TUFT) - 1;
      for (let k = first; k < first + VW / TUFT + 3; k++) {
        const x = camPx(k * TUFT + 4 * hash(k, 3)) + j0;
        const y = GY + (2 + 6 * hash(k, 9)) * S;
        const h = (1.2 + hash(k, 4)) * S;
        ctx.moveTo(x - h * 0.6, y - h);
        ctx.lineTo(x, y);
        ctx.lineTo(x + h * 0.6, y - h * 1.2);
      }
      ctx.stroke();
    }
    // 足あと（色つき）
    for (const ft of FOOT) {
      if (ft.p > p) break;
      const x = camPx(ft.x);
      if (x < -2 * S || x > W + S) continue;
      ctx.fillStyle = dyes[ft.c];
      ctx.fillRect(px(x - S * 1.2), px(GY - S * (1.6 + ft.d * 0.6)), px(S * 2.4), px(S * 1.3));
    }
    // 上の 8 つの印（取ったしずくは色つき。にじになったら、光る）
    const hs = Math.min(mini ? 1 : 1.2, (W * 0.86) / ((8 * 5 + 7 * 2.2) * S));
    const hw = 5 * S * hs;
    const hgap = 2.2 * S * hs;
    const hx0 = (W - (8 * hw + 7 * hgap)) / 2;
    for (let k = 0; k < 8; k++) {
      const x = hx0 + k * (hw + hgap);
      put(ctx, f.got[k] >= 0 ? MINIS[k] : MINI0, x, HUD_Y, hs);
      if (f.band === 8 && !mini && (k + p) % 3 === 0) {
        ctx.strokeStyle = dyes[k];
        ctx.lineWidth = lw * 0.8;
        ctx.beginPath();
        const cx = x + hw / 2;
        const cy = HUD_Y + 3 * S * hs;
        for (let a = 0; a < 4; a++) {
          const an = (a * Math.PI) / 2 + Math.PI / 4;
          ctx.moveTo(cx + Math.cos(an) * 4.2 * S, cy + Math.sin(an) * 4.2 * S);
          ctx.lineTo(cx + Math.cos(an) * 5.8 * S, cy + Math.sin(an) * 5.8 * S);
        }
        ctx.stroke();
      }
    }
    // しずく（まだ取っていないもの。ふわふわゆれる）
    for (let k = 0; k < 8; k++) {
      if (f.got[k] >= 0) continue;
      const x = camPx(DROP_X[k]) - 3.5 * S;
      if (x > W || x < -8 * S) continue;
      const bob = Math.round(Math.sin(p * 1.7 + k * 2.1) * 0.8);
      put(ctx, DROPS[k], x, GY - (DROP_H[k] + 9 + bob) * S);
    }
    // しろ
    if (f.pose >= 0) {
      const sx = f.x * S;
      const sy = GY - (f.y + SH) * S;
      // 走るときの線と、足もとのけむり
      ctx.strokeStyle = rgba(INK, 0.5);
      ctx.lineWidth = lw * 0.8;
      if (f.run && f.x === X0 && p > RUN0) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const yy = sy + (6 + i * 4 + Math.round(jit(p, i + 3) * 2)) * S;
          const len = (4 + 3 * hash(p, i)) * S;
          ctx.moveTo(sx - S * 1.5, yy);
          ctx.lineTo(sx - S * 1.5 - len, yy);
        }
        ctx.stroke();
      }
      if (f.dust) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const r = (1.1 + 0.5 * i) * S;
          const cx = sx + (1 - i * 2.6) * S;
          const cy = GY - r * 0.8;
          ctx.moveTo(cx + r, cy);
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        }
        ctx.stroke();
      }
      put(ctx, shiroImg(f.pose, f.band), sx, sy);
      // 「！」（しずくに気づく）
      if (p === 3) {
        ctx.fillStyle = INK;
        ctx.fillRect(px(sx + 9 * S), px(sy - 6 * S), px(S * 1.2), px(S * 3));
        ctx.fillRect(px(sx + 9 * S), px(sy - 2.2 * S), px(S * 1.2), px(S * 1.2));
      }
    }
    // しずくを取った：その紙は光の線、つぎの 2 枚は ♪ が上へ
    const hx = f.x * S + 9 * S;
    const hy = GY - (f.y + 15) * S;
    for (let k = 0; k < 8; k++) {
      const g = f.got[k];
      if (g === 0) {
        ctx.strokeStyle = dyes[k];
        ctx.lineWidth = lw * 1.2;
        ctx.beginPath();
        for (let a = 0; a < 8; a++) {
          const an = (a * Math.PI) / 4 + 0.2;
          ctx.moveTo(hx + Math.cos(an) * 7 * S, hy + Math.sin(an) * 7 * S);
          ctx.lineTo(hx + Math.cos(an) * 10.5 * S, hy + Math.sin(an) * 10.5 * S);
        }
        ctx.stroke();
      } else if ((g === 1 || g === 2) && !mini) {
        ctx.globalAlpha = g === 1 ? 1 : 0.55;
        put(ctx, NOTES[k], hx + (5 + g * 2) * S, hy - (6 + g * 5) * S);
        ctx.globalAlpha = 1;
      }
    }
    // にじになった：8 色の光と、紙ふぶき（2 枚かけて落ちる）
    const rg = p - RAINBOW;
    if (rg >= 0 && rg <= 3) {
      if (rg <= 1) {
        ctx.lineWidth = lw * 1.4;
        for (let a = 0; a < 16; a++) {
          const an = (a * Math.PI) / 8;
          const r1 = (9 + rg * 4) * S;
          ctx.strokeStyle = dyes[a % 8];
          ctx.beginPath();
          ctx.moveTo(hx + Math.cos(an) * r1, hy + Math.sin(an) * r1);
          ctx.lineTo(hx + Math.cos(an) * (r1 + 5 * S), hy + Math.sin(an) * (r1 + 5 * S));
          ctx.stroke();
        }
      }
      const nc = mini ? 12 : 28;
      for (let i = 0; i < nc; i++) {
        const an = hash(i, 11) * Math.PI * 2;
        const rr = (12 + 22 * hash(i, 12)) * S * (0.6 + rg * 0.25);
        ctx.fillStyle = dyes[i % 8];
        ctx.fillRect(px(hx + Math.cos(an) * rr * 1.3), px(hy + Math.sin(an) * rr * 0.8 + rg * rg * 3 * S), px(S * 1.4), px(S * 1.4));
      }
    }
    // ページの番号（右下。ぱらぱらまんがの、すみの数字）
    if (!mini) {
      ctx.fillStyle = rgba(INK, 0.38);
      ctx.font = `700 ${fontPx}px ${env.font}`;
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(String(p), W - W * 0.05, H - H * 0.035);
    }
  };

  // ── 5. めくれ（page.ts と同じしくみ。右下の角から）──
  const F = { on: false, mx: 0, my: 0, nx: 1, ny: 0, d: 0, lift: 0 };
  const fold = (e: number) => {
    const psi = Math.PI * e;
    const rho = W * (1 - KAPPA * Math.sin(psi));
    const cx = rho * Math.cos(psi);
    const cy = H - KAPPA * rho * Math.sin(psi);
    const dx = W - cx;
    const dy = H - cy;
    const len = Math.hypot(dx, dy);
    F.on = len > 0.5;
    if (!F.on) return;
    F.nx = dx / len;
    F.ny = dy / len;
    F.mx = (W + cx) / 2;
    F.my = (H + cy) / 2;
    F.d = len / 2;
    F.lift = Math.sin(psi);
  };
  const RXS = [0, 1, 1, 0];
  const RYS = [0, 0, 1, 1];
  const cornP = new Float64Array(12);
  const flatP = new Float64Array(12);
  const flapP = new Float64Array(12);
  const clipRect = (sign: number, out: Float64Array) => {
    let k = 0;
    for (let i = 0; i < 4; i++) {
      const ax = RXS[i] * W;
      const ay = RYS[i] * H;
      const bx = RXS[(i + 1) % 4] * W;
      const by = RYS[(i + 1) % 4] * H;
      const ha = sign * ((ax - F.mx) * F.nx + (ay - F.my) * F.ny);
      const hb = sign * ((bx - F.mx) * F.nx + (by - F.my) * F.ny);
      if (ha >= 0) {
        out[k++] = ax;
        out[k++] = ay;
      }
      if (ha >= 0 !== hb >= 0) {
        const u = ha / (ha - hb);
        out[k++] = ax + (bx - ax) * u;
        out[k++] = ay + (by - ay) * u;
      }
    }
    return k >> 1;
  };
  /** 多角形をかこむ四角を BB に（画面の外は切る） */
  const BB = new Float64Array([0, 0, W, H]);
  const box = (a: Float64Array, n: number) => {
    BB[0] = W;
    BB[1] = H;
    BB[2] = 0;
    BB[3] = 0;
    for (let i = 0; i < n; i++) {
      BB[0] = Math.min(BB[0], a[i * 2]);
      BB[1] = Math.min(BB[1], a[i * 2 + 1]);
      BB[2] = Math.max(BB[2], a[i * 2]);
      BB[3] = Math.max(BB[3], a[i * 2 + 1]);
    }
    BB[0] = Math.max(0, Math.floor(BB[0]) - 1);
    BB[1] = Math.max(0, Math.floor(BB[1]) - 1);
    BB[2] = Math.min(W, Math.ceil(BB[2]) + 1);
    BB[3] = Math.min(H, Math.ceil(BB[3]) + 1);
  };
  const full = () => {
    BB[0] = 0;
    BB[1] = 0;
    BB[2] = W;
    BB[3] = H;
  };
  const poly = (ctx: CanvasRenderingContext2D, a: Float64Array, n: number, ox = 0, oy = 0) => {
    ctx.beginPath();
    ctx.moveTo(a[0] + ox, a[1] + oy);
    for (let i = 1; i < n; i++) ctx.lineTo(a[i * 2] + ox, a[i * 2 + 1] + oy);
    ctx.closePath();
  };
  /**
   * 紙 p がめくれているところ（下に紙 p+1。さいごの紙なら、下は何もない）。
   * 切りぬき（clip）は、まだ平らな所の 1 回だけ（下の紙は全部描いてから、上の紙でおおう。折り目にすき間もできない）
   */
  const turning = (ctx: CanvasRenderingContext2D, p: number) => {
    const nc = clipRect(1, cornP);
    const nf = clipRect(-1, flatP);
    for (let i = 0; i < nc; i++) {
      const h = (cornP[i * 2] - F.mx) * F.nx + (cornP[i * 2 + 1] - F.my) * F.ny;
      flapP[i * 2] = cornP[i * 2] - 2 * h * F.nx;
      flapP[i * 2 + 1] = cornP[i * 2 + 1] - 2 * h * F.ny;
    }
    const lift = F.lift;
    const mn = Math.min(W, H);
    // 1) 下の紙
    if (p + 1 < NP) {
      full();
      drawPage(ctx, p + 1);
    }
    // 2) めくれて見えてきた所の、もち上がった紙のかげ
    if (nc >= 3) {
      const ds = 6 + mn * 0.16 * lift;
      const g = ctx.createLinearGradient(F.mx, F.my, F.mx + F.nx * ds, F.my + F.ny * ds);
      g.addColorStop(0, `rgba(${SHADE},${(0.1 + 0.22 * lift).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(${SHADE},${(0.04 + 0.08 * lift).toFixed(3)})`);
      g.addColorStop(1, `rgba(${SHADE},0)`);
      ctx.fillStyle = g;
      poly(ctx, cornP, nc);
      ctx.fill();
    }
    // 3) まだ平らな所（切りぬいて）と、めくれた紙がそこへ落とすかげ
    if (nf >= 3) {
      ctx.save();
      poly(ctx, flatP, nf);
      ctx.clip();
      box(flatP, nf);
      drawPage(ctx, p);
      if (nc >= 3) {
        ctx.fillStyle = `rgb(${SHADE})`;
        const sh = 2 + mn * 0.018 * lift;
        for (let j = 1; j <= 3; j++) {
          const o = sh * j * 0.6;
          ctx.globalAlpha = 0.055;
          poly(ctx, flapP, nc, -F.nx * o + o * 0.25, -F.ny * o + o * 0.45);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    // 4) めくれた紙（裏）：少し暗い紙・折り目に向かってこくなるかげと、折り目の細い光
    if (nc >= 3) {
      poly(ctx, flapP, nc);
      ctx.fillStyle = BACK;
      ctx.fill();
      const span2 = Math.max(4, F.d);
      const g = ctx.createLinearGradient(F.mx, F.my, F.mx - F.nx * span2, F.my - F.ny * span2);
      const hl = Math.min(0.2, 2.5 / span2);
      g.addColorStop(0, `rgba(255,255,255,${(0.6 * Math.min(1, lift * 3)).toFixed(3)})`);
      g.addColorStop(hl, `rgba(${SHADE},0.2)`);
      g.addColorStop(Math.min(0.9, hl + 0.14), `rgba(${SHADE},0.1)`);
      g.addColorStop(1, `rgba(${SHADE},0.01)`);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = `rgba(${SHADE},0.14)`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  };
  // 角がもち上がるときの進み（角が、画面の短い辺の 6% ほど動く）
  const peekE = Math.min(0.12, Math.max(0.03, (0.06 * Math.min(W, H)) / (KAPPA * W * Math.PI)));
  const flipE = (p: number, t: number) => {
    const e = easeInOut(span(t, FT0[p], FT0[p] + FDU[p]));
    return p === 0 ? peekE * smooth(span(t, PEEK[0], PEEK[1])) + (1 - peekE) * e : e;
  };

  // ── 6. 音：表紙をめくると風の音。しずくを取った絵が出るたびに、その色の高さのオルゴール（ドレミファソラシド）。
  //    「！」でピコ、にじになるとドミソドの鐘、走っていくと風の音、さいごの紙で高いドの鐘 ──
  const notes: Note[] = [{ t: FT0[0] + 30, kind: "swish", v: 0.4 }];
  notes.push({ t: shown(3), n: 12, kind: "chip", v: 0.22 });
  notes.push({ t: FT0[6], kind: "swish", v: 0.16 });
  CATCH.forEach((c, k) => notes.push({ t: shown(c), n: SCALE[k], kind: "box", v: 0.45 }));
  [0, 4, 7, 12].forEach((n, i) => notes.push({ t: shown(RAINBOW) + i * 120, n: n + 12, kind: "bell", v: i === 3 ? 0.3 : 0.24 }));
  notes.push({ t: shown(OFF0 + 1), kind: "swish", v: 0.22 });
  notes.push({ t: FT0[NP - 1] + 40, kind: "swish", v: 0.32 }, { t: FT0[NP - 1] + 260, n: 24, kind: "bell", v: 0.22 });

  return {
    end: END,
    // カードの見本：しろがジャンプして、緑のしずくを取ったところ（その紙が、右下からめくれはじめている）
    preview: FT0[CATCH[3]] + 35,
    notes,
    dispose() {
      for (const c of IMGS()) {
        c.width = 0;
        c.height = 0;
      }
      shiro.clear();
    },
    render(ctx, t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      if (t >= END) return;
      snap = Math.max(1, ctx.getTransform().a);
      // いまの紙：めくれおわった枚数 c。紙 c がめくれている途中なら、めくれを描く
      let c = 0;
      while (c < NP && t >= FT0[c] + FDU[c]) c++;
      if (c >= NP) return;
      const e = flipE(c, t);
      full();
      if (e <= 0) {
        drawPage(ctx, c);
        ctx.imageSmoothingEnabled = true;
        return;
      }
      fold(e);
      if (!F.on) drawPage(ctx, c);
      else turning(ctx, c);
      ctx.imageSmoothingEnabled = true;
    },
  };
};
