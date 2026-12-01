"use client";

/*
 * 紙ずもう（ひみつのホーム）。v0.40.0（2026-12-01 ユーザー「10 周目も足す」）
 * むかしからある「紙ずもう（とんとんずもう）」。箱の土俵のはしを「とん、とん」とたたくと、土俵がふるえて、
 * 紙のおすもうさん（白い紙。まわしは白いバンダナの 8 色から選ぶ）が小きざみに動き、ぶつかって押し合う。たおれるか、俵の外に出たら負け。
 * - ひとりで：コンピューターと。あいては、まえがしら（やさしい）・おおぜき（ふつう）・よこづな（つよい。おおぜきに 1 回勝つと出てくる）。
 *   ふたりで：1 台を 2 人で。左半分と右半分が、それぞれのたたく所（キーは F と J。ひとりのときは スペース か F）
 * - 動き：たたくほど、その側の「ふるえ」が大きくなり、おすもうさんが前へ進む・強くおせる（反対の側にも少し伝わる）。
 *   同じ間で、はやすぎずにたたく（リズムがよい）と、まっすぐ・強く進み、ぐらつきにくい。めちゃくちゃにたたくと、自分でくずれることも。
 *   ふるえで、どちらへともなく動く「もみあい」があるので、動きは少しでたらめ（強いほうが、いつも勝つわけではない）
 * - 強さは、手元の「ためし遊び」（決まった間でたたく人どうしの、何百番ぶん。.work/agent-sumo/sim/ の道具）で決めた。
 *   1 秒に 3 回くらい（ときどき休む）の子でも、まえがしらには 5 番に 4 番勝つ。
 *   よこづなは、1 秒に 6 回くらいをリズムよく続けて、2 番に 1 番くらい。1 番は、だいたい 10〜20 秒
 * - 勝ち負けは、きまり手ふうの名前（おしだし・よりきり・うっちゃり…13 こ）で出す。見たきまり手は「きまり手ずかん」に残る
 * - よこづなに勝つと、ひみつ「よこづな」（unlock("sumo")）。コンピューターに勝つたびに、きょうのおねがい（track("sumo")。ふたりででは数えない）。
 *   どちらも 1 番が終わってから渡す（とちゅうで知らせが出て、たたく所にかぶらないように）
 * - 記録はその端末だけ（localStorage の muchu-sumo。{ v: 1, … }。相手ごとの勝ち・負け・まわしの色・見たきまり手。残せないブラウザでも遊べる）
 * - 音（［音を出す］の人だけ）：たたく「とん」（やわらかい木の音。左は低め・右は高め）、はじまりの拍子木と「のこった！」、
 *   勝ったときのファンファーレ（8 色の音＝ドレミファソラシド）
 * - canvas に、にじまないドットで描く（画面の細かさに合わせる）。止めるのは、ほかのタブ・アプリへ移ったとき・土俵が見えなくなったとき・
 *   白紙の演出が始まったとき・［とめる］・Esc。動きを減らす設定の人には、土俵のゆれ（画面全体のゆれ）を出さない（遊び方は同じ）
 * - たたく所の上だけ、遊んでいるあいだは、指でページが動いたり大きくなったりしない（touch-action。ほかのときは、ふつうに動く）
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Pixels } from "@/components/pixel/sprites";
import { mixHex, rgba, SCALE } from "./opening/util";
import { COLOR_NAMES, DYES } from "./secret-paint-engine";
import { audioReady, makeBus, playNote, type Bus } from "./secret-sound";
import { getSaved, on, primeAudio, track, unlock, useSaved } from "./secret-store";
import { SoundSwitch } from "./secret-theater";
import "../secret-sumo.css";

/* ───── 動き（ここから。画面を使わない。手元のためし遊びでも、そのまま動かす） ───── */

/** 0 = 左（ひとりのときは自分）・1 = 右 */
type Side = 0 | 1;

/** 1 回に進める時間（秒） */
const STEP = 1 / 120;
/** おすもうさんの大きさ（半径。俵の内側の半径を 1 とする）・俵・しきり線 */
const RW = 0.18;
const R_OUT = 1;
const START_X = 0.36;

/** ふるえ：1 回たたくと増える割合・消える速さ（秒）・反対の側へ伝わる割合 */
const TAP_GAIN = 0.32;
const E_TAU = 0.25;
const SPREAD = 0.25;
/** 歩くはやさ（ふるえ 1 のとき。1 秒に土俵の半径のいくつぶん）・速さがなじむ時間（秒） */
const SPEED = 0.75;
const TAU_V = 0.15;
/** よこにすべる分をならす割合（がっぷり組む） */
const GRIP = 0.5;
/** たたくと、ぴょんとはねる（自分は前へ・相手はどこかへ）。向きのぶれ */
const HOP = 0.35;
const HOP_DIR = 0.7;
const HOP_OTHER = 0.2;
/** もみあい（ふるえで、どちらへともなく動く。強さ・つづく時間（秒）・ふるえの大きさに合わせる度合い） */
const JOSTLE = 0.5;
const JOSTLE_TAU = 0.35;
const JOSTLE_POW = 0.7;
/** ぶつかったいきおいで、かたむく */
const K_HIT = 0.2;
const HIT_SELF = 0.25;
/** 向き：相手のほうへ向きなおる速さ（くっついているとき・はなれているとき）・ふるえで向きがぶれる大きさ */
const ALIGN_TOUCH = 1.5;
const ALIGN_SEEK = 1.2;
const WOBBLE = 0.6;
/** かたむき：もどる強さ・ねばり・ふだんの前かがみ・おし合いで前（うしろ）へかたむく大きさ */
const LEAN_K = 40;
const LEAN_C = 6;
const LEAN_BASE = 0.15;
const LEAN_PUSH = 1.15;
const PUSH_EPS = 0.08;
/** 前へかたむいているほど強くおせる（うしろへかたむくと弱い）・向きがずれていると、よこへかたむく */
const LEAN_EFF = 0.3;
const LEAN_TWIST = 0.9;
/** たたいたときの、かたむきのはね（自分・相手）。リズムがわるいほど大きく */
const KICK_OWN = 0.3;
const KICK_BAD = 2.2;
const KICK_OTHER = 0.25;
/** 相手にもたれているときは、前へここまでたおれない（相手がはなれると、たおれる） */
const LEAN_HOLD = 1.45;
/** 長くなったら、ふるえを大きくする（かならず決まるように）・とりなおし */
const LATE = 14;
const LATE_K = 0.1;
const LONGEST = 60;

/** きまり手 */
const KIMARITE = {
  oshidashi: { name: "おしだし", desc: "おして、土俵の外へ" },
  yorikiri: { name: "よりきり", desc: "くっついたまま、外へ" },
  tsukidashi: { name: "つきだし", desc: "いきおいよく、つき出した" },
  utchari: { name: "うっちゃり", desc: "土俵ぎわで、くるっと逆転！" },
  isamiashi: { name: "いさみあし", desc: "いきおいあまって、自分で出ちゃった" },
  hatakikomi: { name: "はたきこみ", desc: "ひらりとかわして、前にたおした" },
  hikiotoshi: { name: "ひきおとし", desc: "前へ、ひきおとした" },
  tsukiotoshi: { name: "つきおとし", desc: "よこから おして、たおした" },
  oshitaoshi: { name: "おしたおし", desc: "おして、うしろにたおした" },
  abisetaoshi: { name: "あびせたおし", desc: "のしかかって、たおした" },
  uwatenage: { name: "うわてなげ", desc: "上から まわしをつかんで、なげた" },
  sukuinage: { name: "すくいなげ", desc: "下から すくって、なげた" },
  koshikudake: { name: "こしくだけ", desc: "自分で、くずれちゃった" },
} as const;
type KimariteId = keyof typeof KIMARITE;
const KIMARITE_IDS = Object.keys(KIMARITE) as KimariteId[];

type Body = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 向き（ラジアン。0 は右） */
  th: number;
  /** かたむき（大きさが 1 をこえると、たおれる）と、その速さ */
  lx: number;
  ly: number;
  lvx: number;
  lvy: number;
  /** ふるえ（その側をたたいた強さ。0〜1） */
  e: number;
  /** リズムのよさ（0〜1。同じ間で、はやすぎずにたたくほど高い） */
  q: number;
  /** さいごにたたいた時刻（秒）・前のたたく間（0 は、休んだあと） */
  last: number;
  gap: number;
  taps: number;
  /** もみあいの動き（ゆっくり変わる） */
  nx: number;
  ny: number;
};

type Ev = { k: "tap"; s: Side } | { k: "touch" } | { k: "end" };
type Out = { winner: Side | -1; how: KimariteId | null; t: number; fell: boolean; fx: number; fy: number };

type World = {
  t: number;
  r: () => number;
  b: [Body, Body];
  /** くっついている時間（はなれると 0）・はなれている時間・その前にくっついていた時間 */
  touch: number;
  apart: number;
  lastTouch: number;
  /** さいごにくっついていたとき、どちらがおしていたか（-1〜1。左から見て）・いまのおし合い */
  pushEma: number;
  share: number;
  over: Out | null;
  ev: Ev[];
};

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** だいたい -1〜1 に集まる乱数（ふつうの分布に近い。ばらつき 0.7 ほど） */
const gauss = (r: () => number) => (r() + r() + r() - 1.5) * 1.41;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function newBody(s: Side): Body {
  const th = s === 0 ? 0 : Math.PI;
  return { x: s === 0 ? -START_X : START_X, y: 0, vx: 0, vy: 0, th, lx: Math.cos(th) * LEAN_BASE, ly: 0, lvx: 0, lvy: 0, e: 0, q: 0.5, last: -1e9, gap: 0, taps: 0, nx: 0, ny: 0 };
}

function newWorld(seed: number): World {
  return { t: 0, r: mulberry(seed), b: [newBody(0), newBody(1)], touch: 0, apart: 0, lastTouch: 0, pushEma: 0, share: 0, over: null, ev: [] };
}

function kickLean(b: Body, r: () => number, k: number) {
  const a = r() * Math.PI * 2;
  const m = k * (0.5 + r());
  b.lvx += Math.cos(a) * m;
  b.lvy += Math.sin(a) * m;
}

/** たたいた（now はたたいた時刻・秒。リズムを見るのに使う） */
function tap(w: World, s: Side, now: number) {
  if (w.over) return;
  const b = w.b[s];
  const o = w.b[s === 0 ? 1 : 0];
  const g = now - b.last;
  if (g < 1.2) {
    // リズム：前の間と近いほど・はやすぎず おそすぎないほど、よい
    const steady = b.gap > 0 ? Math.exp(-((Math.log(g / b.gap) / 0.3) ** 2)) : 0.6;
    const tempo = g < 0.075 ? 0.15 : g < 0.11 ? 0.5 : g <= 0.36 ? 1 : g <= 0.6 ? 0.65 : 0.35;
    b.q += (steady * tempo - b.q) * 0.3;
    b.gap = g;
  } else b.gap = 0;
  b.last = now;
  b.taps++;
  b.e += TAP_GAIN * (1 - b.e);
  // 自分：向きが少しずれる・かたむく（リズムがわるいほど大きく）。相手：伝わったふるえで、少しだけ
  const bad = 1 - b.q;
  b.th += gauss(w.r) * (0.08 + 0.3 * bad);
  kickLean(b, w.r, KICK_OWN + KICK_BAD * bad * bad);
  o.th += gauss(w.r) * 0.08;
  kickLean(o, w.r, KICK_OTHER);
  // ぴょんとはねる（大きくはねることも、ときどき）
  const u = w.r();
  const hop = HOP * (0.4 + u * u * 1.6);
  const ha = b.th + gauss(w.r) * HOP_DIR;
  b.vx += Math.cos(ha) * hop;
  b.vy += Math.sin(ha) * hop;
  const oa = w.r() * Math.PI * 2;
  const oh = HOP_OTHER * w.r();
  o.vx += Math.cos(oa) * oh;
  o.vy += Math.sin(oa) * oh;
  w.ev.push({ k: "tap", s });
}

/** よこへ、ひらりとかわす（よこづなのわざ） */
function dodge(w: World, s: Side, dir: 1 | -1, v: number) {
  const b = w.b[s];
  const o = w.b[s === 0 ? 1 : 0];
  const dx = o.x - b.x;
  const dy = o.y - b.y;
  const d = Math.hypot(dx, dy) || 1;
  b.vx += (-dy / d) * dir * v - (dx / d) * v * 0.35;
  b.vy += (dx / d) * dir * v - (dy / d) * v * 0.35;
}

function stepWorld(w: World, dt: number) {
  if (w.over) return;
  w.t += dt;
  const late = 1 + Math.max(0, w.t - LATE) * LATE_K;
  const [A, B] = w.b;
  for (const b of w.b) b.e *= Math.exp(-dt / E_TAU);
  const amp = [(A.e + SPREAD * B.e) * late, (B.e + SPREAD * A.e) * late];
  let dx = B.x - A.x;
  let dy = B.y - A.y;
  let d = Math.hypot(dx, dy) || 1e-6;
  const near = d < 2 * RW + 0.01;
  // 向きと、歩くはやさ（ふるえが大きいほど、前へ）
  const wx = [0, 0];
  const wy = [0, 0];
  for (let i = 0; i < 2; i++) {
    const b = w.b[i];
    const a = amp[i];
    const sx = i === 0 ? dx / d : -dx / d;
    const sy = i === 0 ? dy / d : -dy / d;
    const diff = wrap(Math.atan2(sy, sx) - b.th);
    const k = near ? ALIGN_TOUCH : ALIGN_SEEK * Math.min(1, a * 3);
    b.th = wrap(b.th + diff * Math.min(1, k * dt) + gauss(w.r) * WOBBLE * a * Math.sqrt(dt));
    // 前へかたむいているほど強く、うしろへかたむくと弱く（おされはじめると、もどしにくい）
    const lean = near ? (b.lx * sx + b.ly * sy) : 0;
    const spd = SPEED * a * (0.7 + 0.4 * b.q) * Math.max(0.2, 1 + LEAN_EFF * lean);
    wx[i] = Math.cos(b.th) * spd;
    wy[i] = Math.sin(b.th) * spd;
    // もみあい（ふたりのふるえが大きいほど、大きく）
    const jig = JOSTLE * Math.pow(amp[0] + amp[1], JOSTLE_POW);
    const kn = Math.min(1, dt / JOSTLE_TAU);
    const sq = Math.sqrt(2 * kn);
    b.nx += -b.nx * kn + gauss(w.r) * jig * sq;
    b.ny += -b.ny * kn + gauss(w.r) * jig * sq;
    const f = Math.min(1, dt / TAU_V);
    b.vx += (wx[i] + b.nx - b.vx) * f;
    b.vy += (wy[i] + b.ny - b.vy) * f;
  }
  // ぶつかっていたら：おし合い（まっすぐの向きは、2 人いっしょに、おす強さの差で動く）
  const ux = dx / d;
  const uy = dy / d;
  let share = 0;
  if (near) {
    const pA = Math.max(0, wx[0] * ux + wy[0] * uy);
    const pB = Math.max(0, -(wx[1] * ux + wy[1] * uy));
    share = (pA - pB) / (pA + pB + PUSH_EPS);
    const a = A.vx * ux + A.vy * uy;
    const bb = B.vx * ux + B.vy * uy;
    if (bb - a < 0) {
      const vn = (a + bb) / 2;
      // ぶつかったいきおいで、ぶつけられたほうはうしろへ、ぶつけたほうは少し前へ、かたむく
      const hit = Math.max(-1.5, Math.min(1.5, (a + bb) * K_HIT));
      const kA = hit > 0 ? HIT_SELF : 1;
      const kB = hit > 0 ? 1 : HIT_SELF;
      A.lvx += ux * hit * kA;
      A.lvy += uy * hit * kA;
      B.lvx += ux * hit * kB;
      B.lvy += uy * hit * kB;
      A.vx += ux * (vn - a);
      A.vy += uy * (vn - a);
      B.vx += ux * (vn - bb);
      B.vy += uy * (vn - bb);
      // よこへのすべりも、少しならす（がっぷり組む）
      const ta = -A.vx * uy + A.vy * ux;
      const tb = -B.vx * uy + B.vy * ux;
      const tm = (ta + tb) / 2;
      A.vx += -uy * (tm - ta) * GRIP;
      A.vy += ux * (tm - ta) * GRIP;
      B.vx += -uy * (tm - tb) * GRIP;
      B.vy += ux * (tm - tb) * GRIP;
    }
  }
  for (const b of w.b) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  // 重なった分をもどす
  dx = B.x - A.x;
  dy = B.y - A.y;
  d = Math.hypot(dx, dy) || 1e-6;
  if (d < 2 * RW) {
    const o = 2 * RW - d;
    A.x -= ((dx / d) * o) / 2;
    A.y -= ((dy / d) * o) / 2;
    B.x += ((dx / d) * o) / 2;
    B.y += ((dy / d) * o) / 2;
    d = 2 * RW;
  }
  const touching = d < 2 * RW + 0.01;
  if (touching) {
    if (w.touch === 0) w.ev.push({ k: "touch" });
    w.touch += dt;
    w.lastTouch = Math.max(w.lastTouch, w.touch);
    w.apart = 0;
    w.pushEma += (share - w.pushEma) * Math.min(1, dt / 0.4);
  } else {
    if (w.touch > 0) w.lastTouch = w.touch;
    w.touch = 0;
    w.apart += dt;
  }
  w.share = share;
  // かたむき（くっついているときは、おすほうが前へ、おされるほうがうしろへ）
  for (let i = 0; i < 2; i++) {
    const b = w.b[i];
    const tx = i === 0 ? ux : -ux;
    const ty = i === 0 ? uy : -uy;
    let gx: number;
    let gy: number;
    if (touching) {
      const m = LEAN_BASE + LEAN_PUSH * (i === 0 ? share : -share);
      // 向きが相手からずれていると、よこへかたむく（ひねられる）
      const tw = Math.sin(wrap(b.th - Math.atan2(ty, tx))) * LEAN_TWIST;
      gx = tx * m - ty * tw;
      gy = ty * m + tx * tw;
    } else {
      gx = Math.cos(b.th) * LEAN_BASE;
      gy = Math.sin(b.th) * LEAN_BASE;
    }
    b.lvx += (LEAN_K * (gx - b.lx) - LEAN_C * b.lvx) * dt;
    b.lvy += (LEAN_K * (gy - b.ly) - LEAN_C * b.lvy) * dt;
    b.lx += b.lvx * dt;
    b.ly += b.lvy * dt;
  }
  // 勝ち負け（たおれた・俵の外に出た）
  const fell = [false, false];
  const out = [false, false];
  for (let i = 0; i < 2; i++) {
    const b = w.b[i];
    const tx = i === 0 ? ux : -ux;
    const ty = i === 0 ? uy : -uy;
    const along = b.lx * tx + b.ly * ty;
    if (touching && along > 0) fell[i] = along > LEAN_HOLD || Math.hypot(b.lx - along * tx, b.ly - along * ty) > 1;
    else fell[i] = Math.hypot(b.lx, b.ly) > 1;
    out[i] = !fell[i] && Math.hypot(b.x, b.y) > R_OUT;
  }
  const lost = [fell[0] || out[0], fell[1] || out[1]];
  if (lost[0] && lost[1]) w.over = { winner: -1, how: null, t: w.t, fell: false, fx: 0, fy: 0 };
  else if (lost[0] || lost[1]) {
    const L: Side = lost[0] ? 0 : 1;
    const Wn: Side = L === 0 ? 1 : 0;
    const lb = w.b[L];
    w.over = { winner: Wn, how: judge(w, Wn, L, fell[L]), t: w.t, fell: fell[L], fx: lb.lx, fy: lb.ly };
  } else if (w.t > LONGEST) w.over = { winner: -1, how: null, t: w.t, fell: false, fx: 0, fy: 0 };
  if (w.over) w.ev.push({ k: "end" });
}

/** きまり手を決める（負けた形と、そのまえのようすから） */
function judge(w: World, Wn: Side, L: Side, fell: boolean): KimariteId {
  const wb = w.b[Wn];
  const lb = w.b[L];
  /** 勝ったほうが、さいごにおしていたか（-1〜1） */
  const winPush = w.pushEma * (Wn === 0 ? 1 : -1);
  const recent = w.touch > 0 || w.apart < 0.35;
  if (!fell) {
    const rL = Math.hypot(lb.x, lb.y) || 1;
    const rW = Math.hypot(wb.x, wb.y);
    if (!recent) {
      // 自分で歩いて出た・はなれたいきおいで出た
      const outward = (Math.cos(lb.th) * lb.x + Math.sin(lb.th) * lb.y) / rL;
      return outward > 0.2 ? "isamiashi" : "tsukidashi";
    }
    // 勝ったほうが土俵ぎわで、おされていた（くるっと入れかわった）
    if (rW > 0.8 && winPush < -0.1) return "utchari";
    const speed = Math.hypot(lb.vx, lb.vy);
    if (speed > 0.5 && w.touch < 0.6) return "tsukidashi";
    return Math.max(w.lastTouch, w.touch) > 1.4 ? "yorikiri" : "oshidashi";
  }
  const lm = Math.hypot(lb.lx, lb.ly) || 1;
  /** たおれた向き（1 は前・-1 はうしろ）・左右（前を向いて、右が +） */
  const fwd = (Math.cos(lb.th) * lb.lx + Math.sin(lb.th) * lb.ly) / lm;
  const side = (Math.cos(lb.th) * lb.ly - Math.sin(lb.th) * lb.lx) / lm;
  // リズムがめちゃくちゃで、おされたのでもなく、くずれた
  if (lb.q < 0.3 && fwd > -0.55) return "koshikudake";
  if (!recent) {
    if (w.lastTouch > 0 && w.apart < 1) return fwd > 0.3 ? "hatakikomi" : "tsukiotoshi";
    return "koshikudake";
  }
  if (fwd > 0.55) return w.touch > 0 ? "hikiotoshi" : "hatakikomi";
  if (fwd < -0.55) return Math.hypot(wb.lx, wb.ly) > 0.95 ? "abisetaoshi" : "oshitaoshi";
  // よこへたおれた：勝ったほうが強くおしていた＝つきおとし・あとは、たおれた左右で、うわてなげ・すくいなげ
  if (w.touch === 0 || winPush > 0.35) return "tsukiotoshi";
  return side > 0 ? "uwatenage" : "sukuinage";
}

/* コンピューターの、たたき方 */
type FoeId = "mae" | "oze" | "yoko";
type Style = {
  /** たたく間（秒）・そのばらつき（割合）・ひと休みする割合と長さ（秒）・はじめの出おくれ（秒） */
  mean: number;
  jit: number;
  rest: number;
  restMin: number;
  restMax: number;
  react: number;
  /** 土俵ぎわで、はやくたたく（割合）・相手が前へのめっているときに、ひらりとかわす割合（1 番に 1 回） */
  grit: number;
  dodge: number;
};
type Tapper = { st: Style; r: () => number; next: number; willDodge: boolean; dodged: boolean };

function newTapper(st: Style, seed: number): Tapper {
  const r = mulberry(seed);
  return { st, r, next: st.react * (0.7 + 0.6 * r()), willDodge: r() < st.dodge, dodged: false };
}

/** 1 歩ごとに：たたく時刻になったら、たたく */
function tapperStep(tp: Tapper, w: World, s: Side) {
  if (w.over) return;
  const me = w.b[s];
  const o = w.b[s === 0 ? 1 : 0];
  if (tp.willDodge && !tp.dodged && w.touch > 0.4) {
    const dx = me.x - o.x;
    const dy = me.y - o.y;
    const d = Math.hypot(dx, dy) || 1;
    const lean = (o.lx * dx + o.ly * dy) / d;
    if (lean > 0.7) {
      tp.dodged = true;
      dodge(w, s, tp.r() < 0.5 ? 1 : -1, 1.1);
      tp.next = w.t + 0.5;
      return;
    }
  }
  if (w.t < tp.next) return;
  tap(w, s, w.t);
  let g = tp.st.mean * (1 + gauss(tp.r) * tp.st.jit);
  if (tp.st.grit > 0 && Math.hypot(me.x, me.y) > 0.62) g *= 1 - tp.st.grit;
  g = Math.max(0.07, g);
  if (tp.r() < tp.st.rest) g += tp.st.restMin + tp.r() * (tp.st.restMax - tp.st.restMin);
  tp.next = w.t + g;
}

const FOES: { id: FoeId; name: string; level: string; color: number; st: Style }[] = [
  { id: "mae", name: "まえがしら", level: "やさしい", color: 3, st: { mean: 0.45, jit: 0.35, rest: 0.15, restMin: 0.5, restMax: 1.2, react: 0.45, grit: 0, dodge: 0 } },
  { id: "oze", name: "おおぜき", level: "ふつう", color: 5, st: { mean: 0.27, jit: 0.2, rest: 0.05, restMin: 0.3, restMax: 0.7, react: 0.3, grit: 0.1, dodge: 0.2 } },
  { id: "yoko", name: "よこづな", level: "つよい", color: 6, st: { mean: 0.17, jit: 0.1, rest: 0.02, restMin: 0.2, restMax: 0.4, react: 0.2, grit: 0.2, dodge: 0.5 } },
];

/* ───── 動き（ここまで） ───── */

/* ───── その端末だけの記録（localStorage の muchu-sumo。{ v: 1, … }） ───── */

type Mode = "one" | "two";
type Rec = {
  v: 1;
  /** 相手ごとの勝ち・負け（ひとりで） */
  win: Record<FoeId, number>;
  lose: Record<FoeId, number>;
  /** ふたりでとった番数 */
  two: number;
  /** まわしの色（0〜7。ひとり・ふたりの左／ふたりの右） */
  color: number;
  color2: number;
  /** さいごに選んだ遊び方・相手 */
  mode: Mode;
  foe: FoeId;
  /** 見たきまり手（きまり手ずかん） */
  seen: KimariteId[];
};

const REC_KEY = "muchu-sumo";
const NO_REC: Rec = { v: 1, win: { mae: 0, oze: 0, yoko: 0 }, lose: { mae: 0, oze: 0, yoko: 0 }, two: 0, color: 0, color2: 5, mode: "one", foe: "mae", seen: [] };
let recNow: Rec | null = null;
const recSubs = new Set<() => void>();
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1e7;
const isColor = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 8;
const isFoe = (x: unknown): x is FoeId => x === "mae" || x === "oze" || x === "yoko";

function readRec(): Rec {
  try {
    const raw = window.localStorage.getItem(REC_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return NO_REC;
    const o = v as Record<string, unknown>;
    const counts = (x: unknown) => {
      const c = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      return { mae: isCount(c.mae) ? c.mae : 0, oze: isCount(c.oze) ? c.oze : 0, yoko: isCount(c.yoko) ? c.yoko : 0 };
    };
    const color = isColor(o.color) ? o.color : NO_REC.color;
    const color2 = isColor(o.color2) && o.color2 !== color ? o.color2 : color === NO_REC.color2 ? NO_REC.color : NO_REC.color2;
    return {
      v: 1,
      win: counts(o.win),
      lose: counts(o.lose),
      two: isCount(o.two) ? o.two : 0,
      color,
      color2,
      mode: o.mode === "two" ? "two" : "one",
      foe: isFoe(o.foe) ? o.foe : "mae",
      seen: Array.isArray(o.seen) ? KIMARITE_IDS.filter((k) => (o.seen as unknown[]).includes(k)) : [],
    };
  } catch {
    return NO_REC;
  }
}

function getRec(): Rec {
  if (recNow === null) recNow = readRec();
  return recNow;
}

function saveRec(next: Rec) {
  recNow = next;
  try {
    window.localStorage.setItem(REC_KEY, JSON.stringify(next));
  } catch {
    /* 残せないブラウザ（プライベートなど）でも、この画面のあいだは記録が見える */
  }
  for (const f of recSubs) f();
}

function subscribeRec(f: () => void) {
  recSubs.add(f);
  // ほかのタブで変わったとき
  const onStorage = (e: StorageEvent) => {
    if (e.key === REC_KEY) {
      recNow = readRec();
      f();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    recSubs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

/** 記録を読む（サーバーで描くときと、画面が動き出す前は、記録なし） */
const useRec = () => useSyncExternalStore(subscribeRec, getRec, () => NO_REC);

const FOE_BY = Object.fromEntries(FOES.map((f) => [f.id, f])) as Record<FoeId, (typeof FOES)[number]>;
/** よこづなは、おおぜきに 1 回勝つと出てくる */
const yokoOpen = (r: Rec) => r.win.oze > 0;
/** コンピューターのまわしの色（自分と同じなら、となりの色） */
const cpuColor = (foe: FoeId, mine: number) => (FOE_BY[foe].color === mine ? (mine + 3) % 8 : FOE_BY[foe].color);

/* ───── 音（［音を出す］の人だけ。ブラウザの中で作る） ───── */

let bus: Bus | null = null;
/** 鳴らせるときだけ、音の通り道（自分で作る音は、ここへ） */
function outlet(): { ac: BaseAudioContext; to: AudioNode } | null {
  if (!getSaved().sound || !audioReady()) return null;
  bus ??= makeBus();
  return bus ? { ac: bus.node.context, to: bus.node } : null;
}
const noiseOf = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ac: BaseAudioContext) {
  let b = noiseOf.get(ac);
  if (!b) {
    b = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.4), ac.sampleRate);
    const ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    noiseOf.set(ac, b);
  }
  return b;
}
function envGain(ac: BaseAudioContext, t: number, peak: number, attack: number, decay: number) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}
function burst(ac: BaseAudioContext, to: AudioNode, t: number, type: BiquadFilterType, f: number, q: number, peak: number, decay: number) {
  const n = ac.createBufferSource();
  n.buffer = noise(ac);
  const bq = ac.createBiquadFilter();
  bq.type = type;
  bq.frequency.value = f;
  bq.Q.value = q;
  n.connect(bq).connect(envGain(ac, t, peak, 0.002, decay)).connect(to);
  n.start(t, Math.random() * 0.3);
  n.stop(t + decay + 0.05);
}

/** たたいた「とん」（やわらかい木の音。左は低め・右は高め。左右にも少しふり分ける） */
function sndTon(s: Side) {
  const o = outlet();
  if (!o) return;
  const { ac } = o;
  let to = o.to;
  if (typeof ac.createStereoPanner === "function") {
    const p = ac.createStereoPanner();
    p.pan.value = s === 0 ? -0.35 : 0.35;
    p.connect(to);
    to = p;
  }
  const t = ac.currentTime + 0.004;
  const f0 = s === 0 ? 165 : 205;
  const body = ac.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(f0, t);
  body.frequency.exponentialRampToValueAtTime(f0 * 0.6, t + 0.09);
  body.connect(envGain(ac, t, 0.5, 0.003, 0.14)).connect(to);
  body.start(t);
  body.stop(t + 0.2);
  burst(ac, to, t, "bandpass", s === 0 ? 1100 : 1450, 3, 0.28, 0.04);
}
/** 拍子木（カン） */
function sndClack(delay = 0) {
  const o = outlet();
  if (!o) return;
  const { ac, to } = o;
  const t = ac.currentTime + 0.01 + delay;
  for (const [f, v, d] of [
    [2050, 0.3, 0.07],
    [3170, 0.12, 0.05],
    [5300, 0.05, 0.03],
  ]) {
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.value = f;
    osc.connect(envGain(ac, t, v, 0.002, d)).connect(to);
    osc.start(t);
    osc.stop(t + d + 0.03);
  }
  burst(ac, to, t, "highpass", 2500, 0.7, 0.18, 0.02);
}
/** のこった！ */
function sndGo() {
  if (!outlet()) return;
  [7, 12, 16].forEach((n, k) => playNote({ n, kind: "chip", v: 0.32 }, undefined, undefined, k * 0.05));
  playNote({ n: 12, kind: "bell", v: 0.26 }, undefined, undefined, 0.12);
}
/** ぶつかった（ぱしっ） */
function sndHit() {
  const o = outlet();
  if (!o) return;
  burst(o.ac, o.to, o.ac.currentTime + 0.005, "bandpass", 850, 1.2, 0.35, 0.07);
}
/** たおれた・落ちた（ぱたん） */
function sndThud() {
  const o = outlet();
  if (!o) return;
  const { ac, to } = o;
  const t = ac.currentTime + 0.01;
  const osc = ac.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(130, t);
  osc.frequency.exponentialRampToValueAtTime(60, t + 0.16);
  osc.connect(envGain(ac, t, 0.45, 0.005, 0.2)).connect(to);
  osc.start(t);
  osc.stop(t + 0.3);
  burst(ac, to, t, "lowpass", 600, 0.7, 0.3, 0.14);
}
/** 勝った：8 色の音（ドレミファソラシド）をかけ上がって、ドミソド */
function sndWin() {
  if (!outlet()) return;
  SCALE.forEach((n, k) => playNote({ n, kind: "chip", v: 0.3 }, undefined, undefined, k * 0.07));
  [0, 4, 7, 12].forEach((n) => playNote({ n, kind: "box", v: 0.36 }, undefined, undefined, 0.62));
  playNote({ n: 12, kind: "bell", v: 0.28 }, undefined, undefined, 0.62);
}
/** 負けた */
function sndLose() {
  if (!outlet()) return;
  [7, 4, 0, -5].forEach((n, k) => playNote({ n: n - 12, kind: "pluck", v: 0.3 }, undefined, undefined, k * 0.14));
}

/* ───── ドット絵（1 文字 1 マス。「.」は透明。c・C はまわしの色とそのかげ） ───── */

type Rows = readonly string[];

const PAL: Record<string, string> = {
  k: "#1f2547",
  w: "#ffffff",
  l: "#c9d3e6",
  d: "#3b3f4f",
  P: "#f7a9c9",
  y: "#f7d03a",
  Y: "#c99a1c",
  T: "#8a5a22",
  B: "#f4f6fb",
  L: "#c9d3e6",
  Z: "#ffffff",
  s: "#7fd0f5",
};

/** 紙のおすもうさん（右向き）。頭は四角い紙（右上の角がおれている）と、まげ。前かがみで、うでを前へ */
const RIKI: Rows = [
  "........kkk..........",
  ".......kdddk.........",
  "....kkkkdddkkkk......",
  "....kwwwwwwwwwkk.....",
  "....kwwwwwwwwwwlk....",
  "....kwwwwwkwwkwwk....",
  "....kwwwwwkwwkwwk....",
  "....kwwwwPwwwwPwk....",
  "....kwwwwwwkkwwwk....",
  "...kkkkkkkkkkkkkkk...",
  "..kwwwwwwwwwwwwwwwkk.",
  ".kwwwwwwwwwwwwwwwwwwk",
  ".kwwwwwwwwwwwwwkkkkk.",
  "kwlwwwwwwwwwwwwwk....",
  "kwlwwwwwwwwwwwwwwk...",
  "kccccccccccccccccck..",
  "kccccccccccccccccck..",
  "kCCCccccccccccCCCck..",
  ".kwwwwwk..kCkCkwwk...",
  ".kwwwwk...kCkCkwwk...",
  "kwwwwk.....k.kwwwwk..",
  "kkkkkk.......kkkkkk..",
];
const withRows = (rows: Rows, f: Record<number, string>): Rows => rows.map((r, i) => f[i] ?? r);
/** 顔：うれしい（勝った）・ぎゅっ（負けた・ぐらぐら。あせ） */
const HAPPY: Record<number, string> = { 5: "....kwwwwkwwwkwwk....", 6: "....kwwwkwkwkwkwk....", 7: "....kwwwPwwwwwPwk....", 8: "....kwwwwwkkkwwwk...." };
const OUCH: Record<number, string> = {
  3: "....kwwwwwwwwwkk..s..",
  4: "....kwwwwwwwwwwlk.sss",
  5: "....kwwwwwwwwwwwk..s.",
  6: "....kwwwwkkwwkkwk....",
  8: "....kwwwwwkwwkwwk....",
};
/** よこづな：まわしの上に、白いつな（ねじれ） */
const ROPE: Record<number, string> = {
  13: "kkkkkkkkkkkkkkkkk....",
  14: "kZlZZlZZlZZlZZlZZk...",
  15: "kZZlZZlZZlZZlZZlZZk..",
  16: "kkkkkkkkkkkkkkkkkkk..",
  17: "kCCCccccccccccCCCck..",
};
type Face = "n" | "happy" | "ouch";
const rikiRows = (face: Face, yoko: boolean): Rows => {
  const f = face === "happy" ? HAPPY : face === "ouch" ? OUCH : {};
  return withRows(yoko ? withRows(RIKI, ROPE) : RIKI, f);
};
/** おすもうさんの、からだのまん中（うでをのぞく。まわすときの軸）・描く大きさ（1 マスの何倍） */
const RIKI_MID = 9.5;
const RIKI_K = 1.2;

/** 行司の「しろ」（白紙の子。白いバンダナのはちまき）。ぐんばい（うちわ）を持つ・勝ったほうを指す（右向き） */
const SHIRO: Rows = [
  "....kkkkkkkkk.....",
  "....kwwwwwwwwk....",
  "....kwwwwwwwwlk...",
  "..kkkkkkkkkkkkkk..",
  ".kBBBBBBBBBBBBBk..",
  "kBBkLLLLLLLLLLLk..",
  "kBk.kwwwwwwwwwwk..",
  ".k..kwwwwwkwwkwk..",
  "....kwwwwwkwwkwk..",
  "....kwwwwwwwwwwk..",
  "....kwwwwwwkkwwk..",
  "...kkwwwwwwwwwwkk.",
  "....kwwwwwwwwwwk..",
  "....kllllllllllk..",
  "....kkkkkkkkkkkk..",
  "......k....k......",
  "......k....k......",
  ".....kk....kk.....",
];
function overlay(base: Rows, w: number, x0: number, y0: number, art: Rows): Rows {
  const out = base.map((r) => r.padEnd(w, ".").split(""));
  art.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== "." && out[y0 + y]) out[y0 + y][x0 + x] = ch;
    }),
  );
  return out.map((r) => r.join(""));
}
const GYOJI: Rows = overlay(SHIRO, 24, 17, 1, ["..kkk..", ".kyyyk.", "kyyyyyk", "kyyYyyk", "kyyyyyk", ".kyyyk.", "..kTk..", "..kTk..", "..kTk..", "..kwk..", "kkkwk.."]);
const GYOJI_POINT: Rows = overlay(SHIRO, 27, 15, 8, ["......kkk..", ".....kyyyk.", "....kyyyyyk", "kkkkkTyYyyk", "kwwwkTyyyyk", "kkkkk.kyyyk", "......kkk.."]);
/** しろの、からだのまん中 */
const GYOJI_MID = 9;

/* DOM の絵（@/components/pixel/sprites の Pixels。色は、あちらの PAL の文字。c は CSS の color） */
const toDom = (rows: Rows) => rows.map((r) => r.replace(/C/g, "c").replace(/P/g, "w").replace(/[ZB]/g, "w").replace(/L/g, "l").replace(/s/g, "."));
const ICON_RIKI: Rows = toDom(RIKI);
const ICON_YOKO: Rows = toDom(rikiRows("n", true));
/** 出てくる前の相手（かげ） */
const ICON_LOCK: Rows = RIKI.map((r) => r.replace(/[wlPcCd]/g, "m"));
const ICON_BOX: Rows = [
  "k...................k",
  ".k.kkkkkkkkkkkkkkk.k.",
  "k.kwwwwwwwwwwwwwwwk.k",
  ".kkwwwkkkkkkkkkwwwkk.",
  "k.kwwkwwwwwwwwwkwwk.k",
  ".kkwwwkkkkkkkkkwwwkk.",
  "k.kkkkkkkkkkkkkkkkk.k",
  ".kkttttttttttttttTkk.",
  "k.kttttttttttttttTk.k",
  ".kkTTTTTTTTTTTTTTTkk.",
  "..kkkkkkkkkkkkkkkkk..",
];
const ICON_BEAT: Rows = ["....kkkkkkk", "....kpppppk", "....kkkkkkk", "....k.....k", "....k.....k", ".kkkk..kkkk", "kppkk.kppkk", "kpppk.kpppk", ".kkk...kkk."];
/** たおれた（時計まわりに 90 度） */
const ICON_DOWN: Rows = (() => {
  const src = toDom(rikiRows("ouch", false));
  const w = Math.max(...src.map((r) => r.length));
  const out: string[] = [];
  for (let x = 0; x < w; x++) {
    let s = "";
    for (let y = src.length - 1; y >= 0; y--) s += src[y][x] ?? ".";
    out.push(s);
  }
  return out;
})();

/* ───── 色（ページの明るい・くらいに合わせる） ───── */

type Theme = {
  dark: boolean;
  paper: string;
  rule: string;
  margin: string;
  boxTop: string;
  sand: string;
  rope: string;
  ropeDark: string;
  boxFront: string;
  boxFrontDark: string;
  edge: string;
  mark: string;
  shadow: string;
  label: string;
  /** くらい地では、紺のふちが地に溶けないよう、まわりに明るいふち */
  rim: string | null;
  font: string;
};

function readTheme(cv: HTMLCanvasElement, dark: boolean): Theme {
  const font = getComputedStyle(cv).fontFamily || "sans-serif";
  return dark
    ? {
        dark,
        paper: "#15213c",
        rule: "#1e2c4c",
        margin: "#3d2b4d",
        boxTop: "#a88b55",
        sand: "#c4aa72",
        rope: "#a5853f",
        ropeDark: "#4b3814",
        boxFront: "#8a6531",
        boxFrontDark: "#5a3f17",
        edge: "#0b1226",
        mark: "#f4f1e6",
        shadow: "rgba(0,0,0,0.38)",
        label: "#ece6d3",
        rim: "rgba(201,211,230,0.6)",
        font,
      }
    : {
        dark,
        paper: "#fbfaf6",
        rule: "#dfeaf5",
        margin: "#f6cad6",
        boxTop: "#e2c98f",
        sand: "#f2e3bc",
        rope: "#cfae62",
        ropeDark: "#8a6a2a",
        boxFront: "#c99a52",
        boxFrontDark: "#8a5a22",
        edge: "#1f2547",
        mark: "#ffffff",
        shadow: "rgba(31,37,71,0.16)",
        label: "#fbfaf6",
        rim: null,
        font,
      };
}

/** ドット絵を、1 マス 1 ピクセルの小さな canvas にしておく（rim があれば、まわりに 1 マスのふち。data-pad="1"） */
function bake(rows: Rows, pal: Record<string, string>, rim: string | null): HTMLCanvasElement {
  const h = rows.length;
  const wd = Math.max(...rows.map((r) => r.length));
  const pad = rim ? 1 : 0;
  const cv = document.createElement("canvas");
  cv.width = wd + pad * 2;
  cv.height = h + pad * 2;
  cv.dataset.pad = String(pad);
  const g = cv.getContext("2d");
  if (!g) return cv;
  const solid = (x: number, y: number) => {
    const ch = rows[y]?.[x];
    return !!ch && ch !== "." && !!pal[ch];
  };
  if (rim) {
    g.fillStyle = rim;
    for (let y = -1; y <= h; y++)
      for (let x = -1; x <= wd; x++) if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) g.fillRect(x + pad, y + pad, 1, 1);
  }
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = row[x] === "." ? undefined : pal[row[x]];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x + pad, y + pad, 1, 1);
    }
  });
  return cv;
}

const shade = (hex: string) => mixHex(hex, "#1f2547", 0.32);

/* ───── 遊びの中身（canvas に描く。部品が動き出したときに 1 つ作る） ───── */

/** 見える横の長さ（マス）。高さは、遊ぶ所の形から決まる */
const VIEW_W = 160;
/** はっけよい → のこった！（秒） */
const READY = 1.2;
const CALL_AT = 0.62;
/** 決まってから、結果の札を出すまで（秒） */
const END_TIME = 1.45;
/** 結果のあと、次を始められるまで（ミリ秒。たたき続けている指やキーで、すぐ始まらないように） */
const ARM_MS = 1100;

type Cfg = { mode: Mode; foe: FoeId; colors: [number, number] };
type Phase = "idle" | "ready" | "play" | "pause" | "end" | "over";
type Why = "stop" | "hidden" | "away" | "show";
type Result = {
  mode: Mode;
  foe: FoeId;
  winner: Side | -1;
  how: KimariteId | null;
  /** はじめて見たきまり手 */
  first: boolean;
  /** その相手との勝ち・負け（ひとりで） */
  won: number;
  lost: number;
  /** よこづなが出てきた（おおぜきに、はじめて勝った） */
  opened: boolean;
  /** ふたりで：この画面での勝ち数 */
  score: [number, number];
  colors: [number, number];
};
type Hooks = {
  phase(p: "idle" | "play" | "pause" | "over", info?: { r?: Result; why?: Why }): void;
  say(text: string): void;
};
type Game = {
  config(c: Cfg): void;
  start(): void;
  pause(why: Why): void;
  resume(): void;
  /** やめて、はじめの画面へ */
  quit(): void;
  visible(v: boolean): void;
  press(s: Side, from: "key" | "pointer"): void;
  mode(): Phase;
  canRestart(): boolean;
  lastInput(): "key" | "pointer";
  /** 確かめる用（手元の画面だけ） */
  peek(): unknown;
  auto(st: Style | null): void;
  force(winner: Side | -1, how: KimariteId | null): void;
  destroy(): void;
};

type Lay = { H: number; cx: number; cy: number; RX: number; RY: number; BX: number; BY: number; BH: number };
/** 土俵の箱の大きさ・場所（マス）。縦長の画面では、上から見おろすように（俵の楕円を太く） */
function layoutOf(H: number): Lay {
  const RX = 50;
  const tall = H / VIEW_W;
  const RY = Math.round(RX * Math.min(0.62, Math.max(0.44, 0.44 + (tall - 0.625) * 0.45)));
  const BX = Math.round(RX * 1.3);
  const BY = Math.round(RY * 1.3);
  const BH = Math.round(Math.max(10, Math.min(16, H * 0.1)));
  const below = Math.round(Math.max(6, H * 0.07));
  return { H, cx: VIEW_W / 2, cy: Math.round(H - below - BH - BY), RX, RY, BX, BY, BH };
}

type Fx =
  | { k: "pop"; t: number; s: Side; text: string; c: string }
  | { k: "star"; t: number; x: number; y: number }
  | { k: "dust"; t: number; x: number; y: number }
  | { k: "say"; t: number; text: string };

/** 決まったあとの、負けたほうの動き（たおれる・すべって出る・箱から落ちる） */
type Fall = { side: Side; fell: boolean; rot0: number; dir: number; x: number; y: number; vx: number; vy: number; drop: number; dv: number; spin: number; landed: boolean };

const WHY: Record<Why, string> = {
  stop: "止めました。",
  hidden: "ほかの画面に移ったので、止めました。",
  away: "土俵が見えなくなったので、止めました。",
  show: "白紙の演出が始まったので、止めました。",
};

const sideName = (mode: Mode, s: Side, foe: FoeId) => (mode === "two" ? (s === 0 ? "ひだり" : "みぎ") : s === 0 ? "きみ" : FOE_BY[foe].name);

function createGame(cv: HTMLCanvasElement, hooks: Hooks): Game {
  const ctx = cv.getContext("2d");
  /** 動かない絵（紙・罫線）と、土俵の箱は、大きさ・色・遊び方が変わったときだけ描いておく */
  const bg = document.createElement("canvas");
  const box = document.createElement("canvas");
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  const mqCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let theme = readTheme(cv, mqDark.matches);
  let calm = mqCalm.matches;
  const cache = new Map<string, HTMLCanvasElement>();
  let cfg: Cfg = { mode: "one", foe: "mae", colors: [0, 3] };
  let Wd = 0;
  let Hd = 0;
  let S = 1;
  let L = layoutOf(100);
  let w = newWorld(1);
  let cpu: Tapper | null = null;
  let bots: [Tapper | null, Tapper | null] = [null, null];
  let phase: Phase = "idle";
  let raf = 0;
  let last = 0;
  let acc = 0;
  let readyT = 0;
  let called = 0;
  let endT = 0;
  let fall: Fall | null = null;
  let shake = 0;
  let startAt = -1e9;
  let overAt = -1e9;
  let lastIn: "key" | "pointer" = "pointer";
  /** 部品が消えた（あとから届く字の読みこみなどで、描かないように） */
  let dead = false;
  let seen = true;
  let tapsSeen = 0;
  /** 人がたたいた（つぎの 1 歩で、世界に入れる。時刻は秒） */
  const pending: { s: Side; t: number }[] = [];
  /** たたいてから、はねる（見た目だけ）・リズムのことばを出した時刻・はやすぎたかず */
  const hopAt: [number, number] = [-1e9, -1e9];
  /** さいごに「とん」とたたいた時刻（箱のはしの字と、ふるえの線） */
  const tonAt: [number, number] = [-1e9, -1e9];
  const hopBy: [number, number] = [0, 0];
  const goodAt: [number, number] = [-1e9, -1e9];
  const fastN: [number, number] = [0, 0];
  const lastTap: [number, number] = [-1e9, -1e9];
  const fastAt: [number, number] = [-1e9, -1e9];
  let sayAt = -1e9;
  /** ふたりで：この画面での勝ち数 */
  const score: [number, number] = [0, 0];
  const fx: Fx[] = [];

  const human = (s: Side) => cfg.mode === "two" || s === 0;
  const colorOf = (s: Side) => DYES[cfg.colors[s]];
  const yokoSide = (s: Side) => cfg.mode === "one" && s === 1 && cfg.foe === "yoko";

  const spr = (key: string, rows: Rows, over?: Record<string, string>) => {
    const k = `${theme.dark ? "d" : "l"}:${key}`;
    let c = cache.get(k);
    if (!c) {
      c = bake(rows, over ? { ...PAL, ...over } : PAL, theme.rim);
      cache.set(k, c);
    }
    return c;
  };
  const rikiImg = (s: Side, face: Face) => {
    const col = colorOf(s);
    const yk = yokoSide(s);
    return spr(`r:${face}:${yk ? 1 : 0}:${col}`, rikiRows(face, yk), { c: col, C: shade(col) });
  };

  /** マス → canvas のピクセル（四角は、となりとすき間ができないように、はしを丸める） */
  const rect = (g: CanvasRenderingContext2D, x: number, y: number, wd: number, h: number, col: string) => {
    const x0 = Math.round(x * S);
    const y0 = Math.round(y * S);
    g.fillStyle = col;
    g.fillRect(x0, y0, Math.round((x + wd) * S) - x0, Math.round((y + h) * S) - y0);
  };
  /** ドットの楕円（1 マスの行ごとに、横の長さを決めてぬる） */
  const oval = (g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, col: string) => {
    for (let y = Math.floor(cy - ry); y < Math.ceil(cy + ry); y++) {
      const dy = (y + 0.5 - cy) / ry;
      if (Math.abs(dy) >= 1) continue;
      const hw = rx * Math.sqrt(1 - dy * dy);
      const x0 = Math.round(cx - hw);
      const x1 = Math.round(cx + hw);
      if (x1 > x0) rect(g, x0, y, x1 - x0, 1, col);
    }
  };

  function paintBg() {
    bg.width = Wd;
    bg.height = Hd;
    const g = bg.getContext("2d");
    if (!g || !Wd) return;
    g.fillStyle = theme.paper;
    g.fillRect(0, 0, Wd, Hd);
    // ふたりで：左と右（それぞれのたたく所）に、うすくまわしの色
    if (cfg.mode === "two") {
      rect(g, 0, 0, VIEW_W / 2, L.H, rgba(colorOf(0), theme.dark ? 0.16 : 0.12));
      rect(g, VIEW_W / 2, 0, VIEW_W / 2, L.H, rgba(colorOf(1), theme.dark ? 0.16 : 0.12));
    }
    // ノートの罫線と、左の線（白紙のページ）
    for (let y = 10; y < L.H; y += 12) rect(g, 0, y, VIEW_W, 0.5, theme.rule);
    rect(g, 12, 0, 0.5, L.H, theme.margin);
    if (cfg.mode === "two") for (let y = 1; y < L.H; y += 4) rect(g, VIEW_W / 2 - 0.25, y, 0.5, 2, rgba(theme.dark ? "#c9d3e6" : "#1f2547", 0.35));
  }

  function paintBox() {
    box.width = Wd;
    box.height = Hd;
    const g = box.getContext("2d");
    if (!g || !Wd) return;
    const { cx, cy, RX, RY, BX, BY, BH } = L;
    // 紙の上のかげ
    rect(g, cx - BX + 3, cy + BY + BH, BX * 2, 2, theme.shadow);
    rect(g, cx + BX, cy - BY + 3, 2, BY * 2 + BH - 1, theme.shadow);
    // 前の面（だんボール）と、上の面
    rect(g, cx - BX - 1, cy - BY - 1, BX * 2 + 2, BY * 2 + BH + 2, theme.edge);
    rect(g, cx - BX, cy + BY, BX * 2, BH, theme.boxFront);
    rect(g, cx - BX, cy + BY + BH - 3, BX * 2, 3, theme.boxFrontDark);
    rect(g, cx - BX, cy - BY, BX * 2, BY * 2, theme.boxTop);
    rect(g, cx - BX, cy + BY - 1, BX * 2, 1, theme.edge);
    // 俵（2 マスの太さ）と、中の土
    oval(g, cx, cy, RX + 2, RY + 2, theme.ropeDark);
    oval(g, cx, cy, RX + 1, RY + 1, theme.rope);
    oval(g, cx, cy, RX - 1, RY - 1, theme.ropeDark);
    oval(g, cx, cy, RX - 2, RY - 2, theme.sand);
    // しきり線（白い 2 本）
    const sx = Math.round(RX * 0.2);
    const sh = Math.max(3, Math.round(RY * 0.22));
    rect(g, cx - sx - 1, cy - sh, 1, sh * 2, theme.mark);
    rect(g, cx + sx, cy - sh, 1, sh * 2, theme.mark);
    // 前の面の、白い紙の札「夢中場所」
    if (BH >= 10 && ctx) {
      const fs = BH * 0.52;
      const lw = fs * 4.9;
      const ly = cy + BY + 1.5;
      const lh = BH - 5;
      rect(g, cx - lw / 2 - 1, ly - 1, lw + 2, lh + 2, theme.edge);
      rect(g, cx - lw / 2, ly, lw, lh, theme.label);
      g.font = `${Math.round(fs * S)}px ${theme.font}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#1f2547";
      g.fillText("夢中場所", Math.round(cx * S), Math.round((ly + lh / 2 + 0.3) * S));
    }
  }

  function layout() {
    const r = cv.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    Wd = Math.round(r.width * dpr);
    Hd = Math.round(r.height * dpr);
    cv.width = Wd;
    cv.height = Hd;
    S = Wd / VIEW_W;
    L = layoutOf(Hd / S);
    paintBg();
    paintBox();
    draw(performance.now());
  }

  /** 字（まん中・ふちどり。入りきらなければ小さく） */
  function text(str: string, x: number, y: number, size: number, fill: string, stroke: string, maxW = VIEW_W - 8) {
    if (!ctx) return;
    let px = Math.round(size * S);
    ctx.font = `${px}px ${theme.font}`;
    const wd = ctx.measureText(str).width;
    if (wd > maxW * S) {
      px = Math.max(8, Math.floor((px * maxW * S) / wd));
      ctx.font = `${px}px ${theme.font}`;
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, px * 0.2);
    ctx.strokeStyle = stroke;
    ctx.strokeText(str, Math.round(x * S), Math.round(y * S));
    ctx.fillStyle = fill;
    ctx.fillText(str, Math.round(x * S), Math.round(y * S));
  }

  /** 絵を、足もと（xs, yb はマス）を軸に、まわして・のばして置く */
  function put(img: HTMLCanvasElement, xs: number, yb: number, mid: number, o: { flip?: boolean; rot?: number; sx?: number; sy?: number; alpha?: number } = {}) {
    if (!ctx) return;
    const pad = img.dataset.pad === "1" ? 1 : 0;
    ctx.save();
    ctx.translate(Math.round(xs * S), Math.round(yb * S));
    if (o.rot) ctx.rotate(o.rot);
    ctx.scale((o.flip ? -1 : 1) * (o.sx ?? 1), o.sy ?? 1);
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    ctx.drawImage(img, -(mid + pad) * S, -(img.height - pad) * S, img.width * S, img.height * S);
    ctx.restore();
  }

  const callY = () => Math.max(13, Math.min(32, (L.cy - L.BY) * 0.5));

  function draw(now: number) {
    if (!ctx || !Wd || dead) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bg, 0, 0);
    const { cx, cy, RX, RY, BX, BY } = L;
    // 土俵のゆれ（動きを減らす設定では、ゆらさない）
    const ox = calm ? 0 : Math.round(Math.sin(now * 0.083) * shake * 1.2 * S);
    const oy = calm ? 0 : Math.round(Math.cos(now * 0.071) * shake * 0.7 * S);
    const sxOf = (x: number) => cx + x * RX + ox / S;
    const syOf = (y: number) => cy + y * RY + oy / S;

    // 行司（箱のうしろ。足は箱にかくれる）。おし合いのほうへ、少しついていく
    const mid = (w.b[0].x + w.b[1].x) / 2;
    const gx = cx + (calm || phase === "idle" ? 0 : Math.max(-14, Math.min(14, mid * RX * 0.35)));
    const gyBase = cy - BY + 4;
    const point = (phase === "end" && endT > 0.3) || phase === "over";
    const winner = w.over?.winner ?? -1;
    if (point && winner !== -1) put(spr("gp", GYOJI_POINT), gx, gyBase, GYOJI_MID, { flip: sxOf(w.b[winner].x) < gx });
    else put(spr("g", GYOJI), gx, gyBase, GYOJI_MID);
    // 箱から、うしろへ落ちたおすもうさん（箱の上より先に描く＝かくれる）
    if (fall && fall.drop > 0 && fall.y < 0) drawRiki(fall.side, now, sxOf, syOf);

    ctx.drawImage(box, ox, oy);

    // かげ（箱の上）
    for (const s of [0, 1] as const) {
      const b = w.b[s];
      if (fall && fall.side === s && (fall.drop > 0 || Math.abs(fall.x) > 1.3)) continue;
      const bx = fall && fall.side === s ? fall.x : b.x;
      const by = fall && fall.side === s ? fall.y : b.y;
      ctx.fillStyle = theme.shadow;
      ctx.beginPath();
      ctx.ellipse(Math.round(sxOf(bx) * S), Math.round(syOf(by) * S), 9.5 * S, 2.6 * S, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // おすもうさん（おくから順に）
    const order: Side[] = (fall && fall.side === 0 ? fall.y : w.b[0].y) <= (fall && fall.side === 1 ? fall.y : w.b[1].y) ? [0, 1] : [1, 0];
    for (const s of order) {
      if (fall && fall.side === s && fall.drop > 0 && fall.y < 0) continue;
      drawRiki(s, now, sxOf, syOf);
    }

    // 箱のはしの「とん」（その側をたたくたびに、ぽんと大きく）と、ふるえの線（ふるえの大きさで、長く）
    for (const s of [0, 1] as const) {
      const sgn = s === 0 ? -1 : 1;
      const ex = cx + sgn * (BX + 1) + ox / S;
      const e = phase === "play" || phase === "end" ? w.b[s].e : 0;
      if (e > 0.04) {
        const len = 1 + Math.round(e * 5);
        const wob = calm ? 0 : Math.round(Math.sin(now * 0.05 + s) * 0.6);
        for (const k of [-0.55, 0, 0.55]) rect(ctx, sgn > 0 ? ex + 1 + wob : ex - len - wob, cy + BY * 0.25 + k * BY * 0.5 + oy / S, len, 1, colorOf(s));
      }
      const age = (now - tonAt[s]) / 1000;
      if (age < 0.6) {
        const pulse = calm ? 1 : 1 + 0.3 * Math.max(0, 1 - age / 0.12);
        ctx.globalAlpha = Math.min(1, (0.6 - age) / 0.25);
        text("とん", cx + sgn * (BX + 8.5), cy + BY + 4, 6 * pulse, colorOf(s), "#1f2547", 16 * pulse);
        ctx.globalAlpha = 1;
      }
    }

    // しるし（いいリズム・ぶつかった・ほこり・行司のことば）
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      const age = (now - f.t) / 1000;
      if (f.k === "pop") {
        if (age > 1.1) {
          fx.splice(i, 1);
          continue;
        }
        const b = w.b[f.s];
        ctx.globalAlpha = Math.min(1, (1.1 - age) / 0.35);
        text(f.text, Math.max(26, Math.min(VIEW_W - 26, sxOf(b.x))), syOf(b.y) - 35 - (calm ? 0 : age * 6), 6.5, f.c, "#1f2547", 56);
        ctx.globalAlpha = 1;
      } else if (f.k === "star") {
        if (age > 0.32) {
          fx.splice(i, 1);
          continue;
        }
        const r = 3 + age * 22;
        const x = sxOf(f.x);
        const y = syOf(f.y) - 15;
        ctx.globalAlpha = 1 - age / 0.32;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          rect(ctx, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.8), 1.5, 1.5, k % 2 ? "#f7d03a" : "#ffffff");
        }
        ctx.globalAlpha = 1;
      } else if (f.k === "dust") {
        if (age > 0.6) {
          fx.splice(i, 1);
          continue;
        }
        if (age < 0) continue;
        ctx.globalAlpha = 0.7 * (1 - age / 0.6);
        for (let k = 0; k < 5; k++) {
          const a = Math.PI + (k / 4) * Math.PI;
          const r = 4 + age * 18;
          rect(ctx, Math.round(sxOf(f.x) + Math.cos(a) * r), Math.round(syOf(f.y) + Math.sin(a) * r * 0.35 - 1), 2, 2, theme.dark ? "#c9d3e6" : "#b9b29d");
        }
        ctx.globalAlpha = 1;
      } else if (f.k === "say") {
        if (age > 1) {
          fx.splice(i, 1);
          continue;
        }
        // 行司のふきだし（頭の右）
        const bx = gx + 13;
        const by = gyBase - 17;
        ctx.globalAlpha = Math.min(1, (1 - age) / 0.25);
        rect(ctx, bx - 1, by - 5, 33, 10, "#1f2547");
        rect(ctx, bx, by - 4, 31, 8, "#ffffff");
        rect(ctx, bx - 3, by + 1, 3, 2, "#1f2547");
        text(f.text, bx + 15.5, by + 0.2, 5, "#1f2547", "#ffffff", 30);
        ctx.globalAlpha = 1;
      }
    }

    // ふたりで：たたく所の案内（始まる前だけ）
    if (cfg.mode === "two" && (phase === "idle" || phase === "ready") && L.H - (L.cy + L.BY + L.BH) > 5) {
      const y = (L.cy + L.BY + L.BH + L.H) / 2 + 0.5;
      text("ひだり（F）", VIEW_W / 4, y, 4.6, "#ffffff", "#1f2547", 70);
      text("みぎ（J）", (VIEW_W * 3) / 4, y, 4.6, "#ffffff", "#1f2547", 70);
    }

    // はっけよい → のこった！
    if (phase === "ready") {
      if (readyT < CALL_AT) text("はっけよい", VIEW_W / 2, callY(), 13, "#ffffff", "#1f2547");
      else text("のこった！", VIEW_W / 2, callY(), 15, "#f7d03a", "#1f2547");
    } else if (phase === "play" && w.t < 0.7) {
      ctx.globalAlpha = 1 - w.t / 0.7;
      text("のこった！", VIEW_W / 2, callY(), 15, "#f7d03a", "#1f2547");
      ctx.globalAlpha = 1;
    } else if ((phase === "end" || phase === "over") && winner === -1) text("とりなおし", VIEW_W / 2, callY(), 12, "#ffffff", "#1f2547");
  }

  function drawRiki(s: Side, now: number, sxOf: (x: number) => number, syOf: (y: number) => number) {
    const b = w.b[s];
    const done = phase === "end" || phase === "over";
    const winner = w.over?.winner ?? -1;
    const lean = Math.hypot(b.lx, b.ly);
    const face: Face = done && winner !== -1 ? (winner === s ? "happy" : "ouch") : phase === "play" && lean > 0.72 ? "ouch" : "n";
    const img = rikiImg(s, face);
    let x = b.x;
    let y = b.y;
    let rot = Math.max(-1.5, Math.min(1.5, b.lx)) * 0.62;
    let lift = 0;
    // はね（たたいたとき。見た目だけ）
    const hopT = (now - hopAt[s]) / 1000;
    if (hopT < 0.13 && !done) lift = Math.sin((hopT / 0.13) * Math.PI) * hopBy[s];
    if (phase === "ready" && readyT < CALL_AT) lift = -0.6;
    let flip = Math.cos(b.th) < 0;
    let sx = 0.62 + 0.38 * Math.abs(Math.cos(b.th));
    const sy = 1 - 0.16 * Math.min(1, Math.abs(b.ly));
    if (fall && fall.side === s) {
      x = fall.x;
      y = fall.y;
      flip = Math.cos(b.th) < 0;
      sx = 1;
      if (fall.fell) {
        // ぱたん（はじめの傾きから、横になるまで）
        const p = Math.min(1, endT / 0.32);
        const e = 1 - (1 - p) * (1 - p);
        rot = fall.rot0 + (fall.dir * 1.45 - fall.rot0) * e;
      } else rot = fall.rot0 + fall.spin;
      lift = -fall.drop;
    }
    put(img, sxOf(x), syOf(y) - lift, RIKI_MID, { flip, rot, sx: sx * RIKI_K, sy: sy * RIKI_K });
  }

  function kick() {
    if (!raf) raf = window.requestAnimationFrame(loop);
  }

  function loop(now: number) {
    raf = 0;
    if (phase === "play" && !seen && now - startAt > 1000) {
      pauseGame("away");
      return;
    }
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    shake *= Math.exp(-dt * 9);
    if (shake < 0.02) shake = 0;
    if (phase === "ready") {
      readyT += dt;
      if (called === 0) {
        called = 1;
        sndClack();
        sndClack(0.32);
        hooks.say("はっけよい、のこった！");
      }
      if (called === 1 && readyT >= CALL_AT) {
        called = 2;
        sndGo();
      }
      if (readyT >= READY) {
        phase = "play";
        acc = 0;
        startAt = now;
      }
    } else if (phase === "play") {
      acc += dt;
      while (acc >= STEP && phase === "play") {
        for (const p of pending) tap(w, p.s, p.t);
        pending.length = 0;
        if (cpu) tapperStep(cpu, w, 1);
        if (process.env.NODE_ENV !== "production") {
          if (bots[0]) tapperStep(bots[0], w, 0);
          if (bots[1] && cfg.mode === "two") tapperStep(bots[1], w, 1);
        }
        stepWorld(w, STEP);
        acc -= STEP;
        events(now);
        if (w.over) beginEnd(now);
      }
    } else if (phase === "end") {
      endT += dt;
      moveFall(dt);
      if (endT >= END_TIME) finish(now);
    }
    draw(now);
    if (phase === "ready" || phase === "play" || phase === "end" || fx.length > 0 || shake > 0 || now - Math.max(tonAt[0], tonAt[1]) < 650) kick();
  }

  /** 1 歩で起きたこと：音・とん・はね・ぶつかった・行司のことば */
  function events(now: number) {
    for (const e of w.ev) {
      if (e.k === "tap") onTap(e.s, now);
      else if (e.k === "touch") {
        const a = w.b[0];
        const b = w.b[1];
        fx.push({ k: "star", t: now, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        sndHit();
        if (now - sayAt > 1500) {
          sayAt = now;
          fx.push({ k: "say", t: now, text: "のこった" });
        }
      }
    }
    w.ev.length = 0;
    // くっついているあいだは、ときどき「のこった、のこった」
    if (w.touch > 0.8 && now - sayAt > 1700) {
      sayAt = now;
      fx.push({ k: "say", t: now, text: "のこった" });
    }
    // リズムのことば（人がたたく側だけ）
    for (const s of [0, 1] as const) {
      if (!human(s)) continue;
      const b = w.b[s];
      if (b.q > 0.8 && now - goodAt[s] > 4500 && b.taps > 4) {
        goodAt[s] = now;
        fx.push({ k: "pop", t: now, s, text: "いいリズム！", c: colorOf(s) });
      }
    }
  }

  function onTap(s: Side, now: number) {
    hopAt[s] = now;
    hopBy[s] = 1.8;
    const o: Side = s === 0 ? 1 : 0;
    if (now - hopAt[o] > 130) {
      hopAt[o] = now;
      hopBy[o] = 0.7;
    }
    shake = Math.min(1, shake + 0.28);
    tonAt[s] = now;
    sndTon(s);
  }

  function beginEnd(now: number) {
    const o = w.over;
    if (!o) return;
    phase = "end";
    endT = 0;
    pending.length = 0;
    if (o.winner === -1) {
      fall = null;
      return;
    }
    const L0: Side = o.winner === 0 ? 1 : 0;
    const b = w.b[L0];
    const rot0 = Math.max(-1.5, Math.min(1.5, b.lx)) * 0.62;
    // たおれる向き（横から見て、かたむいていた向き。まっすぐ前後なら、向いている向き）
    const dir = Math.abs(b.lx) > 0.12 ? Math.sign(b.lx) : Math.cos(b.th) >= 0 ? 1 : -1;
    // 出たときは、そのまま外へすべる（少しおまけに外向きの勢い）
    const r = Math.hypot(b.x, b.y) || 1;
    fall = { side: L0, fell: o.fell, rot0, dir, x: b.x, y: b.y, vx: b.vx + (b.x / r) * 0.45, vy: b.vy + (b.y / r) * 0.45, drop: 0, dv: 0, spin: 0, landed: false };
    if (o.fell) {
      sndThud();
      fx.push({ k: "dust", t: now + 220, x: b.x + dir * 0.32, y: b.y });
    }
  }

  function moveFall(dt: number) {
    if (!fall) return;
    if (fall.fell) return;
    fall.x += fall.vx * dt;
    fall.y += fall.vy * dt;
    const k = Math.exp(-dt * 2.2);
    fall.vx *= k;
    fall.vy *= k;
    // 箱のはしをこえたら、落ちる
    if (Math.abs(fall.x) > 1.3 || Math.abs(fall.y) > 1.3 || fall.drop > 0) {
      fall.dv += 260 * dt;
      fall.drop += fall.dv * dt;
      fall.spin += dt * 5 * (fall.x >= 0 ? 1 : -1);
      if (!fall.landed && fall.drop > 18) {
        fall.landed = true;
        sndThud();
      }
    }
  }

  function finish(now: number) {
    phase = "over";
    overAt = now;
    const o = w.over;
    if (!o) return;
    const rec = getRec();
    const how = o.how;
    const first = !!how && !rec.seen.includes(how);
    const seenNext = how && first ? [...rec.seen, how] : rec.seen;
    let won = 0;
    let lost = 0;
    let opened = false;
    if (cfg.mode === "one") {
      const f = cfg.foe;
      const win = { ...rec.win };
      const lose = { ...rec.lose };
      if (o.winner === 0) win[f]++;
      else if (o.winner === 1) lose[f]++;
      opened = f === "oze" && o.winner === 0 && rec.win.oze === 0;
      won = win[f];
      lost = lose[f];
      saveRec({ ...rec, win, lose, seen: seenNext });
    } else {
      if (o.winner !== -1) score[o.winner]++;
      saveRec({ ...rec, two: rec.two + 1, seen: seenNext });
    }
    const r: Result = { mode: cfg.mode, foe: cfg.foe, winner: o.winner, how, first, won, lost, opened, score: [score[0], score[1]], colors: [cfg.colors[0], cfg.colors[1]] };
    hooks.phase("over", { r });
    if (o.winner === -1) {
      sndClack();
      sndClack(0.3);
    } else if (cfg.mode === "two" || o.winner === 0) sndWin();
    else sndLose();
    // きょうのおねがい・ひみつ（1 番が終わってから。知らせが、たたく所にかぶらないように）
    if (cfg.mode === "one" && o.winner === 0) {
      track("sumo");
      if (cfg.foe === "yoko") unlock("sumo");
    }
  }

  function setup() {
    w = newWorld(Math.floor(Math.random() * 4294967296));
    cpu = cfg.mode === "one" ? newTapper(FOE_BY[cfg.foe].st, Math.floor(Math.random() * 4294967296)) : null;
    for (const b of process.env.NODE_ENV !== "production" ? bots : []) if (b) b.next = b.st.react;
    fall = null;
    fx.length = 0;
    pending.length = 0;
    shake = 0;
    endT = 0;
    tapsSeen = 0;
    goodAt[0] = goodAt[1] = -1e9;
    tonAt[0] = tonAt[1] = -1e9;
    fastN[0] = fastN[1] = 0;
  }

  function pauseGame(why: Why) {
    if (phase !== "play" && phase !== "ready") return;
    if (why === "away" && performance.now() - startAt < 1000) return;
    phase = "pause";
    window.cancelAnimationFrame(raf);
    raf = 0;
    pending.length = 0;
    draw(performance.now());
    hooks.phase("pause", { why });
  }

  const onTheme = () => {
    theme = readTheme(cv, mqDark.matches);
    cache.clear();
    paintBg();
    paintBox();
    draw(performance.now());
  };
  const onCalm = () => {
    calm = mqCalm.matches;
    draw(performance.now());
  };
  mqDark.addEventListener?.("change", onTheme);
  mqCalm.addEventListener?.("change", onCalm);
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => layout());
  if (ro) ro.observe(cv);
  else window.addEventListener("resize", layout);
  layout();
  // ドットの字を先に読みこんでおく（canvas の字は、読みこみを始めてくれないことがある）
  document.fonts?.load(`16px ${theme.font}`, "はっけよいのこった！とんいいリズムひだりみぎ（FJ）夢中場所とりなおし").then(
    () => {
      if (dead) return;
      paintBox();
      draw(performance.now());
    },
    () => {},
  );

  return {
    config(c) {
      const changed = c.mode !== cfg.mode || c.colors[0] !== cfg.colors[0] || c.colors[1] !== cfg.colors[1];
      cfg = c;
      if (changed) {
        cache.clear();
        paintBg();
      }
      if (phase === "over" || phase === "idle") {
        if (phase === "over") hooks.phase("idle");
        phase = "idle";
        w = newWorld(1);
        fall = null;
        fx.length = 0;
      }
      draw(performance.now());
    },
    start() {
      if (!ctx || phase === "ready" || phase === "play" || phase === "end") return;
      setup();
      phase = "ready";
      readyT = 0;
      called = 0;
      startAt = performance.now();
      last = startAt;
      hooks.phase("play");
      kick();
    },
    pause: pauseGame,
    resume() {
      if (phase !== "pause") return;
      phase = "ready";
      readyT = 0;
      called = 0;
      startAt = performance.now();
      last = startAt;
      hooks.phase("play");
      kick();
    },
    quit() {
      if (phase !== "pause") return;
      phase = "idle";
      w = newWorld(1);
      fall = null;
      fx.length = 0;
      draw(performance.now());
      hooks.phase("idle");
    },
    visible(v) {
      seen = v;
      if (!v) pauseGame("away");
    },
    press(s, from) {
      lastIn = from;
      const now = performance.now();
      if (phase === "ready") {
        // 「のこった」の前：音と、とんだけ（動かない）
        onTap(s, now);
        kick();
        return;
      }
      if (phase !== "play") return;
      if (!human(s)) return;
      // はやすぎるたたき方が続いたら、ことばで知らせる
      if (now - lastTap[s] < 75) fastN[s]++;
      else fastN[s] = 0;
      lastTap[s] = now;
      if (fastN[s] >= 6 && now - fastAt[s] > 3500) {
        fastAt[s] = now;
        fx.push({ k: "pop", t: now, s, text: "はやすぎ！", c: "#ffffff" });
      }
      tapsSeen++;
      pending.push({ s, t: now / 1000 });
    },
    mode: () => phase,
    canRestart: () => phase === "over" && performance.now() - overAt > ARM_MS,
    lastInput: () => lastIn,
    peek: () => ({
      phase,
      t: Math.round(w.t * 100) / 100,
      over: w.over,
      touch: Math.round(w.touch * 100) / 100,
      taps: tapsSeen,
      b: w.b.map((b) => ({ x: +b.x.toFixed(3), y: +b.y.toFixed(3), th: +b.th.toFixed(2), lx: +b.lx.toFixed(2), ly: +b.ly.toFixed(2), e: +b.e.toFixed(2), q: +b.q.toFixed(2), taps: b.taps })),
      S,
      L,
      cfg,
      audio: audioReady(),
    }),
    auto(st) {
      bots = st ? [newTapper(st, 11), newTapper({ ...st, react: st.react * 1.3 }, 29)] : [null, null];
    },
    force(winner, how) {
      if (phase !== "play" || w.over) return;
      const lb = w.b[winner === 0 ? 1 : 0];
      w.over = { winner, how, t: w.t, fell: !!how && how !== "oshidashi" && how !== "yorikiri" && how !== "tsukidashi" && how !== "utchari" && how !== "isamiashi", fx: lb.lx, fy: lb.ly };
      beginEnd(performance.now());
    },
    destroy() {
      dead = true;
      phase = "idle";
      window.cancelAnimationFrame(raf);
      raf = 0;
      ro?.disconnect();
      window.removeEventListener("resize", layout);
      mqDark.removeEventListener?.("change", onTheme);
      mqCalm.removeEventListener?.("change", onCalm);
    },
  };
}

/* ───── 画面 ───── */

type View = { k: "idle" } | { k: "play" } | { k: "pause"; why: Why } | { k: "over"; r: Result };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 数と単位のあいだは、折り返さない空白 */
const nb = (n: number, u: string) => `${n} ${u}`;

function titleOf(r: Result) {
  if (r.winner === -1) return "とりなおし";
  if (r.mode === "two") return r.winner === 0 ? "ひだりの かち！" : "みぎの かち！";
  return r.winner === 0 ? "かち！" : "ざんねん！";
}
function recordLine(r: Result) {
  if (r.mode === "two") return `ひだり ${nb(r.score[0], "勝")}・みぎ ${nb(r.score[1], "勝")}`;
  return `${FOE_BY[r.foe].name}に ${nb(r.won, "勝")} ${nb(r.lost, "敗")}`;
}
function resultText(r: Result) {
  const how = r.how ? `きまり手は、${KIMARITE[r.how].name}（${KIMARITE[r.how].desc}）。` : "どうたい（同時）なので、とりなおしです。";
  return `${titleOf(r)} ${how}${recordLine(r)}。`;
}

/** 色を選ぶ札（8 色。ふたりでは、ひだり・みぎの 2 列） */
function ColorRow({ label, sel, other, disabled, onPick }: { label: string; sel: number; other: number | null; disabled: boolean; onPick: (i: number) => void }) {
  return (
    <div className="hs-sm-colors" role="group" aria-label={label}>
      <p className="hs-sm-colors-h" aria-hidden="true">
        {label}
      </p>
      <div className="hs-sm-sw-list">
        {DYES.map((c, i) => (
          <button
            key={c}
            type="button"
            className={i === other ? "hs-sm-sw is-other" : "hs-sm-sw"}
            style={{ "--c": c } as CSSProperties}
            aria-pressed={sel === i}
            aria-label={i === other ? `${COLOR_NAMES[i]}（あいての色。選ぶと入れかわります）` : COLOR_NAMES[i]}
            disabled={disabled}
            onClick={() => onPick(i)}
          >
            <span aria-hidden="true">{COLOR_NAMES[i]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function SecretSumo() {
  const rec = useRec();
  const { sound } = useSaved();
  const [view, setView] = useState<View>({ k: "idle" });
  const [said, setSaid] = useState("");
  const [armed, setArmed] = useState(true);
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const setupRef = useRef<HTMLDivElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const gameRef = useRef<Game | null>(null);
  const armRef = useRef(0);

  const mode = rec.mode;
  const open = yokoOpen(rec);
  const foe: FoeId = rec.foe === "yoko" && !open ? "oze" : rec.foe;
  const c0 = rec.color;
  const c1 = mode === "two" ? rec.color2 : cpuColor(foe, c0);

  useEffect(() => {
    const cv = cvRef.current;
    const stage = stageRef.current;
    if (!cv || !stage) return;
    const g = createGame(cv, {
      phase(p, info) {
        if (p === "play") setView({ k: "play" });
        else if (p === "pause") {
          const why = info?.why ?? "stop";
          setView({ k: "pause", why });
          setSaid(`${WHY[why]}［つづける］で、はっけよいから。`);
        } else if (p === "over" && info?.r) {
          const r = info.r;
          setView({ k: "over", r });
          setSaid(resultText(r));
          if (r.mode === "two") setScore(r.score);
          setArmed(false);
          window.clearTimeout(armRef.current);
          armRef.current = window.setTimeout(() => setArmed(true), ARM_MS);
        } else setView({ k: "idle" });
      },
      say: setSaid,
    });
    gameRef.current = g;

    // 止める：ほかのタブ・アプリへ移った・ウィンドウから出た・白紙の演出が始まった・土俵が半分より多くかくれた
    const onVis = () => {
      if (document.hidden) g.pause("hidden");
    };
    const onBlur = () => g.pause("hidden");
    const off = on((e) => {
      if (e.type === "play") g.pause("show");
    });
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (es) => {
              const e = es[es.length - 1];
              if (e) g.visible(e.intersectionRatio >= 0.4);
            },
            { threshold: [0, 0.4, 0.8] },
          );
    io?.observe(stage);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);

    // 確かめる用（手元の画面だけ。本番には入れない）
    const wnd = window as unknown as Record<string, unknown>;
    if (process.env.NODE_ENV !== "production") wnd.__muchuSumo = { peek: g.peek, auto: g.auto, force: g.force };

    return () => {
      off();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.clearTimeout(armRef.current);
      if (process.env.NODE_ENV !== "production") delete wnd.__muchuSumo;
      g.destroy();
      gameRef.current = null;
    };
  }, []);

  // 遊び方・相手・色が変わったら、土俵の絵を描き直す
  useEffect(() => {
    gameRef.current?.config({ mode, foe, colors: [c0, c1] });
  }, [mode, foe, c0, c1]);

  const busy = view.k === "play" || view.k === "pause";

  /** 始める（もう一番も）。音の用意は、押したこのときに。土俵を選んで（キーでたたけるように）、ぜんぶ見えるように */
  const begin = () => {
    primeAudio();
    const g = gameRef.current;
    if (!g) return;
    if (g.mode() === "over" && !g.canRestart()) return;
    g.start();
    stageRef.current?.focus({ preventScroll: true });
    const b = boxRef.current;
    if (b) {
      const r = b.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) b.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    }
  };
  const goOn = () => {
    primeAudio();
    gameRef.current?.resume();
    stageRef.current?.focus({ preventScroll: true });
  };
  const stop = () => {
    gameRef.current?.pause("stop");
    window.setTimeout(() => goRef.current?.focus({ preventScroll: true }), 60);
  };
  const quit = () => gameRef.current?.quit();
  /** 相手をかえる：はじめの画面にもどして、相手の札へ */
  const change = () => {
    gameRef.current?.config({ mode, foe, colors: [c0, c1] });
    const el = setupRef.current;
    if (el) {
      el.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
      el.querySelector<HTMLButtonElement>(".hs-sm-foe[aria-pressed='true']")?.focus({ preventScroll: true });
    }
  };

  const pickMode = (m: Mode) => {
    if (busy) return;
    saveRec({ ...getRec(), mode: m });
  };
  const pickFoe = (id: FoeId) => {
    if (busy || (id === "yoko" && !open)) return;
    saveRec({ ...getRec(), foe: id });
  };
  const pickColor = (which: Side, i: number) => {
    if (busy) return;
    const r = getRec();
    if (which === 0) saveRec({ ...r, color: i, color2: r.color2 === i ? r.color : r.color2 });
    else saveRec({ ...r, color2: i, color: r.color === i ? r.color2 : r.color });
  };

  // 札のまわり（ボタンでない所）を押しても、始まる・つづく
  const panelClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (view.k === "idle") begin();
    else if (view.k === "pause") goOn();
  };

  // 土俵を押す（指・マウス）：ふたりでは、左半分と右半分
  const stageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const g = gameRef.current;
    if (!g) return;
    if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
    const r = e.currentTarget.getBoundingClientRect();
    g.press(mode === "two" && e.clientX >= r.left + r.width / 2 ? 1 : 0, "pointer");
  };
  // スマホは、指をはなしたときにしか音の用意ができない
  const stageUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerup" && !audioReady()) primeAudio();
  };
  // キー：土俵を選んでいるときだけ（ボタンの上のキーは、ボタンにまかせる）
  const stageKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const g = gameRef.current;
    if (!g) return;
    const m = g.mode();
    const key = e.key.toLowerCase();
    const isF = e.code === "KeyF" || key === "f";
    const isJ = e.code === "KeyJ" || key === "j";
    const isSpace = e.code === "Space" || key === " " || key === "spacebar";
    const isEnter = key === "enter";
    if (key === "escape") {
      if (m === "play" || m === "ready") {
        e.preventDefault();
        g.pause("stop");
      }
      return;
    }
    if (!isF && !isJ && !isSpace && !isEnter) return;
    e.preventDefault();
    if (!audioReady()) primeAudio();
    if (e.repeat) return;
    if (m === "play" || m === "ready") {
      if (mode === "two") {
        if (isF) g.press(0, "key");
        else if (isJ) g.press(1, "key");
      } else if (!isEnter) g.press(0, "key");
      return;
    }
    // 始める・つづける・もう一番は、スペースか Enter（たたいていた F・J では始まらない）
    if (!isSpace && !isEnter) return;
    if (m === "idle") begin();
    else if (m === "pause") goOn();
    else if (m === "over" && g.canRestart()) begin();
  };
  // キーボードで遊んでいて、ほかの所へ移った（Tab）ときは止める
  const stageBlur = (e: ReactFocusEvent<HTMLDivElement>) => {
    const g = gameRef.current;
    if (g && e.relatedTarget && g.lastInput() === "key") g.pause("away");
  };

  const playing = view.k === "play";
  const r = view.k === "over" ? view.r : null;
  const names: [string, string] = [sideName(mode, 0, foe), sideName(mode, 1, foe)];
  const seenN = rec.seen.length;

  return (
    <section className="hm-sec hs-sm" aria-labelledby="hs-sm-h">
      <div className="hm-wrap">
        <h2 id="hs-sm-h" className="hm-h2 px-title">
          紙ずもう
        </h2>
        <p className="hm-lead">
          <span className="keep">土俵のはしを「とん、とん」とたたくと、</span>
          <span className="keep">紙のおすもうさんが動くよ。</span>
          <span className="keep">たおれるか、</span>
          <span className="keep">俵の外に出たら負け。</span>
        </p>

        <div className="hs-sm-game">
          <div ref={setupRef} className="hs-sm-setup">
            <div className="hs-sm-modes" role="group" aria-label="だれと とるか">
              <button type="button" aria-pressed={mode === "one"} disabled={busy} onClick={() => pickMode("one")}>
                <span>ひとりで</span>
                <small>コンピューターと</small>
              </button>
              <button type="button" aria-pressed={mode === "two"} disabled={busy} onClick={() => pickMode("two")}>
                <span>ふたりで</span>
                <small>
                  <span className="keep">{"1\u00a0台で、"}</span>
                  <span className="keep">向かい合って</span>
                </small>
              </button>
            </div>

            {mode === "one" && (
              <ul className="hs-sm-foes" aria-label="あいて">
                {FOES.map((f) => {
                  const locked = f.id === "yoko" && !open;
                  const w = rec.win[f.id];
                  const l = rec.lose[f.id];
                  return (
                    <li key={f.id}>
                      <button
                        type="button"
                        className={locked ? "hs-sm-foe is-locked" : "hs-sm-foe"}
                        aria-pressed={!locked && foe === f.id}
                        aria-disabled={locked || busy}
                        aria-label={locked ? `${f.name}（おおぜきに勝つと、出てきます）` : `${f.name}（${f.level}）。${w + l > 0 ? `${nb(w, "勝")} ${nb(l, "敗")}` : "未対戦"}`}
                        disabled={busy}
                        onClick={() => pickFoe(f.id)}
                        style={{ color: DYES[cpuColor(f.id, c0)] } as CSSProperties}
                      >
                        <Pixels rows={locked ? ICON_LOCK : f.id === "yoko" ? ICON_YOKO : ICON_RIKI} size={40} className="hs-sm-foe-i" style={{ transform: "scaleX(-1)" }} />
                        <span className="hs-sm-foe-n">{f.name}</span>
                        {locked ? (
                          <span className="hs-sm-foe-l">
                            <span className="keep">おおぜきに</span>
                            <span className="keep">勝つと出てくる</span>
                          </span>
                        ) : (
                          <>
                            <span className="hs-sm-foe-l">{f.level}</span>
                            <span className="hs-sm-foe-r">{w + l > 0 ? `${nb(w, "勝")} ${nb(l, "敗")}` : "未対戦"}</span>
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {mode === "one" ? (
              <ColorRow label="きみの まわしの色" sel={c0} other={null} disabled={busy} onPick={(i) => pickColor(0, i)} />
            ) : (
              <div className="hs-sm-colors2">
                <ColorRow label="ひだりの人の まわし" sel={c0} other={c1} disabled={busy} onPick={(i) => pickColor(0, i)} />
                <ColorRow label="みぎの人の まわし" sel={c1} other={c0} disabled={busy} onPick={(i) => pickColor(1, i)} />
              </div>
            )}
          </div>

          <div ref={boxRef} className="hs-sm-box">
            <div className="hs-sm-hud">
              <p className="hs-sm-side" style={{ "--c": DYES[c0] } as CSSProperties}>
                <i aria-hidden="true" />
                <span className="hs-sm-name">{names[0]}</span>
                {mode === "two" && (
                  <b>
                    <span aria-hidden="true">{score[0]}</span>
                    <span className="sr-only">{nb(score[0], "勝")}</span>
                  </b>
                )}
              </p>
              <button type="button" className="hs-sm-stop" onClick={stop} disabled={!playing}>
                とめる
              </button>
              <p className="hs-sm-side is-r" style={{ "--c": DYES[c1] } as CSSProperties}>
                {mode === "two" && (
                  <b>
                    <span aria-hidden="true">{score[1]}</span>
                    <span className="sr-only">{nb(score[1], "勝")}</span>
                  </b>
                )}
                <span className="hs-sm-name">{names[1]}</span>
                <i aria-hidden="true" />
              </p>
            </div>

            <div
              ref={stageRef}
              className={playing ? "hs-sm-stage is-live" : "hs-sm-stage"}
              tabIndex={0}
              role="group"
              aria-label={mode === "two" ? "紙ずもうの土俵（左半分と右半分が、それぞれのたたく所）" : "紙ずもうの土俵（押すと、とん）"}
              aria-describedby="hs-sm-how"
              onPointerDown={stageDown}
              onPointerUp={stageUp}
              onPointerCancel={stageUp}
              onKeyDown={stageKey}
              onBlur={stageBlur}
              onContextMenu={(e) => e.preventDefault()}
            >
              <canvas ref={cvRef} aria-hidden="true" />
            </div>

            {view.k !== "play" && (
              <div className={`hs-sm-panel is-${view.k}`} onClick={panelClick}>
                {view.k === "idle" && (
                  <div className="hs-sm-card">
                    <p className="hs-sm-vs">
                      <span className="hs-sm-vs-n" style={{ "--c": DYES[c0] } as CSSProperties}>
                        <i aria-hidden="true" />
                        {names[0]}
                      </span>
                      <span className="hs-sm-vs-x">VS</span>
                      <span className="hs-sm-vs-n" style={{ "--c": DYES[c1] } as CSSProperties}>
                        <i aria-hidden="true" />
                        {names[1]}
                      </span>
                    </p>
                    <button type="button" className="hm-btn hm-btn--main hs-sm-go" onClick={begin}>
                      <span aria-hidden="true">▶</span>
                      はじめる
                    </button>
                    <p className="hs-sm-sub">
                      {mode === "two" ? (
                        <>
                          <span className="keep">ひだりの人は左、</span>
                          <span className="keep">みぎの人は右を たたく</span>
                        </>
                      ) : (
                        <span className="keep">土俵のどこを たたいても いいよ</span>
                      )}
                    </p>
                    {!sound && <p className="hs-sm-mute is-in">下の［音を出す］をオンにすると、「とん」の音が鳴ります</p>}
                  </div>
                )}
                {view.k === "pause" && (
                  <div className="hs-sm-card">
                    <p className="hs-sm-title">ひと休み</p>
                    <p className="hs-sm-why">{WHY[view.why]}</p>
                    <button ref={goRef} type="button" className="hm-btn hm-btn--main hs-sm-go" onClick={goOn}>
                      <span aria-hidden="true">▶</span>
                      つづける
                    </button>
                    <button type="button" className="hs-sm-quit" onClick={quit}>
                      やめる
                    </button>
                  </div>
                )}
                {r && (
                  <div className={`hs-sm-card is-result${r.winner === -1 ? "" : r.mode === "two" || r.winner === 0 ? " is-win" : " is-lose"}`}>
                    <p className="hs-sm-res px-title" style={r.winner === -1 ? undefined : ({ "--c": DYES[r.colors[r.winner]] } as CSSProperties)}>
                      {titleOf(r)}
                    </p>
                    {r.how ? (
                      <>
                        <p className="hs-sm-kim">
                          <span className="hs-sm-k">きまり手</span>
                          <b>{KIMARITE[r.how].name}</b>
                        </p>
                        <p className="hs-sm-kim-d">{KIMARITE[r.how].desc}</p>
                      </>
                    ) : (
                      <p className="hs-sm-kim-d">ふたり同時なので、もう一度。</p>
                    )}
                    {(r.first || r.opened || (r.mode === "one" && r.foe === "yoko" && r.winner === 0)) && (
                      <p className="hs-sm-tags">
                        {r.mode === "one" && r.foe === "yoko" && r.winner === 0 && <span className="hs-sm-tag is-gold">よこづなに勝った！</span>}
                        {r.opened && <span className="hs-sm-tag is-gold">よこづなが出てきた！</span>}
                        {r.first && <span className="hs-sm-tag">はじめて見たきまり手</span>}
                      </p>
                    )}
                    <p className="hs-sm-rec">{recordLine(r)}</p>
                    <div className="hs-sm-btns">
                      <button type="button" className="hm-btn hm-btn--main hs-sm-go" aria-disabled={!armed} onClick={() => armed && begin()}>
                        もう一番
                      </button>
                      {r.mode === "one" && (
                        <button type="button" className="hm-btn hs-sm-change" aria-disabled={!armed} onClick={() => armed && change()}>
                          あいてをかえる
                        </button>
                      )}
                    </div>
                    <p className="hs-sm-again-k">スペースキーでも、もう一番</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* せまい画面では、始める札を小さくして（おすもうさんが見えるように）、音の案内は、ここに */}
          {!sound && view.k === "idle" && <p className="hs-sm-mute is-out">下の［音を出す］をオンにすると、「とん」の音が鳴ります</p>}

          {/* 遊び方の図（たたく→ふるえる・リズムよく→強い・たおれる、外に出る→負け） */}
          <ul id="hs-sm-how" className="hs-sm-how">
            <li>
              <span className="hs-sm-how-i">
                <Pixels rows={ICON_BOX} size={34} />
              </span>
              <span>
                <span className="keep">たたく→</span>
                <span className="keep">土俵がふるえて、</span>
                <span className="keep">前へ</span>
              </span>
            </li>
            <li>
              <span className="hs-sm-how-i">
                <Pixels rows={ICON_BEAT} size={20} />
              </span>
              <span>
                <span className="keep">リズムよく→</span>
                <span className="keep">強い</span>
              </span>
            </li>
            <li>
              <span className="hs-sm-how-i" style={{ color: DYES[c0] } as CSSProperties}>
                <Pixels rows={ICON_DOWN} size={34} />
              </span>
              <span>
                <span className="keep">たおれる・</span>
                <span className="keep">外に出る→</span>
                <span className="keep">負け</span>
              </span>
            </li>
          </ul>

          {/* きまり手ずかん（見たきまり手） */}
          <div className="hs-sm-zukan">
            <p className="hs-sm-zukan-h">
              <span>きまり手ずかん</span>
              <b>{`${seenN} / ${KIMARITE_IDS.length}`}</b>
              {seenN === KIMARITE_IDS.length && <span className="hs-sm-tag is-gold">コンプリート！</span>}
            </p>
            <ul className="hs-sm-zukan-list" aria-label="きまり手ずかん">
              {KIMARITE_IDS.map((k) => {
                const got = rec.seen.includes(k);
                return (
                  <li key={k} className={got ? "is-got" : undefined}>
                    {got ? (
                      <span title={KIMARITE[k].desc}>{KIMARITE[k].name}</span>
                    ) : (
                      <>
                        <span aria-hidden="true">？？？</span>
                        <span className="sr-only">未発見</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="hs-sm-bar">
            <SoundSwitch />
          </div>
          <p className="hs-sm-keys">
            {mode === "two" ? "キーボードでも遊べます（土俵を選んで、ひだりは F・みぎは J。Esc で止める）" : "キーボードでも遊べます（土俵を選んで、スペースか F でたたく。Esc で止める）"}
          </p>
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}
