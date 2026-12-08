/*
 * しろと はねつき（secret-hane.tsx）の うごきと きまり。画面の ことは なにも 知らない（node からも そのまま 読みこめる。確かめ：.work/agent-hane/）
 * - 単位は「マス」（遊ぶ所は 240 × 160。y は 下むき）。時間は 秒
 * - はねは 空気の じゃまが 大きい（はやさに 比例する じゃま）。上がる ときは はやく、おちる ときは ゆっくり たてに おちる。
 *   この じゃまの 形なら、とぶ 道が 式で きまる（at）。打つ ときは「T 秒で 相手の 打つ 所へ とどく」はやさを 式で だす（aim）
 * - 打つ：はねが 打つ 所に くる 時（ちょうど）と、おした 時の ずれ e で きめる。
 *   早め（e < 0）は ふわっと 高く、ちょうどは カーン！（はやくて いい たま）、おそめは ひくく はやく。はばを こえたら からぶり
 * - しろ：つづけようでは かならず やさしく かえす（つづくほど はやさと 高さが いろいろに）。
 *   しょうぶでは ときどき からぶり（やさしい ほど 多い。あなたの カーン！や はやい たまでは 多く なる）
 * - 打てる はば・しろの たまの はやさは、6 さいの 子が 5 回、よく 見る おとなが 30 回 つづく ように 合わせた（.work/agent-hane/sim.mjs）
 */

export const [W, H, FLOOR] = [240, 160, 142] as const;
/** 1 こまの 時間（秒）。この きざみで すすめる */
export const DT = 1 / 120;
/** 空気の じゃま・おちる 力（マス/秒²）。VT は おちる ときの はやさ（これより はやく ならない） */
const [K, G] = [1.6, 260];
const VT = G / K;
/** 打つ 所（0：あなた・1：しろ）。はねが ここに くる 時が「ちょうど」 */
export const SPOT: readonly (readonly [number, number])[] = [
  [66, 110],
  [174, 110],
];

export type Side = 0 | 1;
export type Mode = "rally" | "easy" | "normal" | "hard";
/** 打ちかた：0 ふわっと 高く・1 ふつう（カーン！も）・2 ひくく はやく・3 スマッシュ（しろ） */
export type Kind = 0 | 1 | 2 | 3;
/** とんでいる はね（打った 所・はやさ・相手の 打つ 所まで とぶ 時間） */
export type Shot = { by: Side; x: number; y: number; vx: number; vy: number; T: number; kind: Kind; perfect: boolean };
/** 打てる はば（ちょうどの 時からの ずれ。秒）：early 早い がわ・late おそい がわ・ok カーン！ */
export type Win = { early: number; late: number; ok: number };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** (x, y) から 打って、T 秒で 相手の 打つ 所へ とどく はね */
export function aim(by: Side, x: number, y: number, T: number, kind: Kind = 1, perfect = false): Shot {
  const [tx, ty] = SPOT[1 - by];
  const E = 1 - Math.exp(-K * T);
  return { by, x, y, vx: (K * (tx - x)) / E, vy: VT + (K * (ty - y - VT * T)) / E, T, kind, perfect };
}
/** 打ってから t 秒の はね（位置と はやさ） */
export function at(s: Shot, t: number): [number, number, number, number] {
  const e = Math.exp(-K * t);
  return [s.x + (s.vx / K) * (1 - e), s.y + VT * t + ((s.vy - VT) / K) * (1 - e), s.vx * e, VT + (s.vy - VT) * e];
}
/** いちばん 高い 所（y） */
export function apexY(s: Shot): number {
  if (s.vy >= 0) return s.y;
  return at(s, Math.log((VT - s.vy) / VT) / K)[1];
}
/** 道に おちる 時（打ってから） */
export function landT(s: Shot): number {
  let t = s.T;
  for (let i = 0; i < 8; i++) {
    const [, y, , vy] = at(s, t);
    t += (FLOOR - 2 - y) / Math.max(20, vy);
  }
  return t;
}
/** 高すぎて 遊ぶ所から 出る はねは、とぶ 時間を みじかく する（いちばん 上が y 8 より 下） */
function fit(by: Side, x: number, y: number, T: number, kind: Kind, perfect = false): Shot {
  let s = aim(by, x, y, T, kind, perfect);
  for (let k = 0; k < 12 && apexY(s) < 8; k++) s = aim(by, x, y, (T -= 0.04), kind, perfect);
  return s;
}

/* ───── むずかしさ ───── */

/** しょうぶの 3 つ：打てる はば（f が 大きいほど せまい）・しろの からぶり（もと・あなたの カーン！で 足す・はやい たまで 足す）・しろの たまの はやさ */
export const LV = {
  easy: { name: "やさしい", f: 0.05, miss: 0.2, ok: 0.2, fast: 0.1, T: [1.3, 1.55] },
  normal: { name: "ふつう", f: 0.45, miss: 0.07, ok: 0.16, fast: 0.07, T: [0.95, 1.4] },
  hard: { name: "つよい", f: 0.85, miss: 0.035, ok: 0.12, fast: 0.05, T: [0.78, 1.3] },
} as const;
export type Level = keyof typeof LV;
export const LEVELS: readonly Level[] = ["easy", "normal", "hard"];

/** 打てる はば。つづけようは 回数（count）が ふえるほど、しょうぶは むずかしさで せまく */
export function windowOf(mode: Mode, count: number): Win {
  const f = mode === "rally" ? clamp(count / 26) : LV[mode].f;
  return { early: lerp(0.24, 0.11, f), late: lerp(0.17, 0.07, f), ok: lerp(0.05, 0.034, f) };
}
/** あなたが 打った（e：ちょうどからの ずれ。はばの 中）。(x, y) は いまの はねの 所 */
export function yourShot(e: number, w: Win, x: number, y: number): Shot {
  if (Math.abs(e) <= w.ok) return fit(0, x, y, 1.0, 1, true);
  if (e < 0) return fit(0, x, y, lerp(1.22, 1.6, clamp((-e - w.ok) / (w.early - w.ok))), 0);
  return fit(0, x, y, lerp(0.95, 0.76, clamp((e - w.ok) / (w.late - w.ok))), 2);
}

/** はじめの 1 打（サーブ）。打つ 人の 手もと から */
export function serve(by: Side, mode: Mode): Shot {
  const [x, y] = SPOT[by];
  return aim(by, x + (by ? 4 : -4), y + 8, mode === "hard" ? 1.2 : mode === "normal" ? 1.3 : 1.4, 1);
}

/**
 * しろの つぎの 1 打（rnd は 0〜1 の でたらめ）。dt：ちょうどからの ずれ（打つ 時。からぶりは はばの 外）・T：かえす はねの とぶ 時間
 * count：いままで 打った 数（サーブも 1）
 */
export function shiroPlan(mode: Mode, count: number, inc: Shot, rnd: () => number): { miss: boolean; dt: number; T: number; kind: Kind } {
  const dt = (rnd() - 0.5) * 0.08;
  if (mode === "rally") {
    // つづけよう：かならず かえす。つづくほど はやく、ゆれも 大きく（10 回から ときどき 高く・16 回から ときどき はやく）
    const f = clamp(count / 28);
    let T = lerp(1.5, 0.98, f) + (rnd() * 2 - 1) * lerp(0.04, 0.18, f);
    const r = rnd();
    let kind: Kind = 1;
    if (count >= 10 && r < 0.16) [T, kind] = [T + 0.22, 0];
    else if (count >= 16 && r > 0.84) [T, kind] = [T - 0.16, 2];
    return { miss: false, dt, T: clamp(T, 0.82, 1.72), kind };
  }
  const L = LV[mode];
  // しょうぶ：からぶり（あなたの カーン！・はやい たま・ながく つづくと 多く）
  const p = L.miss + (inc.perfect ? L.ok : 0) + (inc.kind === 2 ? L.fast : 0) + Math.max(0, count - 12) * 0.012;
  if (rnd() < p) return { miss: true, dt: rnd() < 0.5 ? -0.34 : 0.15, T: 1, kind: 1 };
  const [lo, hi] = L.T;
  const r = rnd();
  // ふわっと 高い たま（あなたが 早めに 打った）は、ふつう・つよいなら スマッシュで かえす ことも
  if (mode !== "easy" && inc.kind === 0 && r < (mode === "hard" ? 0.45 : 0.25)) return { miss: false, dt, T: mode === "hard" ? 0.72 : 0.8, kind: 3 };
  const T = lerp(lo, hi, rnd());
  return { miss: false, dt, T, kind: T < lerp(lo, hi, 0.3) ? 2 : T > lerp(lo, hi, 0.8) ? 0 : 1 };
}

/** 回数の 音（ド〜たかい ド を くりかえす）：n は SCALE の 何ばん目 */
export const noteOf = (count: number) => (((count - 1) % 8) + 8) % 8;
