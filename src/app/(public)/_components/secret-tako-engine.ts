/*
 * 白紙だこ（secret-tako.tsx）の うごきと 風。画面の ことは なにも 知らない（node からも そのまま 読みこめる。確かめ：.work/agent-tako/tune.mjs・pilots.mjs）
 * - 長さは m（x は 風下＝右へ・y は 上へ）。しろの 手は HAND。1/120 秒ずつ すすめる（30〜144 コマ/秒の どれでも 同じ うごき。風の ムラは たねから）
 * - たこは 点として うごく：重さ・風の 力（たこに あたる 風＝風 − たこの 速さ。もちあげる 力と おす 力）・糸（手から L m より 遠くへは 行けない）
 * - おす＝糸を たぐる：たこが 風を つかんで 上がる（ひっぱる 力が つよいと 糸は ゆっくり）。風が 弱いのに たぐりすぎると、真上を こえて くるっと おちる
 * - はなす＝糸車が まわって 糸が のびる（ひっぱる 力が つよい ぶんだけ）：たこは 風に のって 遠く・たかく。ただし はなした ままでは 角度が ひくい
 * - 糸が たるむ・風が うしろから あたると、たこは ひらひら おちる（こわれない）。地面に ついたら おわり
 * - 風は 高さと 時間で かわる：下は 弱くて ムラ（なぎ・とっぷう）、上ほど つよく、120 m より 上は ほとんど かわらない
 * - つりあい（.work/agent-tako の 確かめ。たね 300 こ）：はなした ままだと 110 m で 止まる。でたらめに おすと 25 m ほど（120 m は 0 回）。
 *   おちてきたら おす だけでも 2 分半ほどで 120 m。なぎで ちょんちょん ひいて、糸が ぜんぶ 出てから ひくと 85 秒ほどで 120 m（いちばん 上は 130 m）
 */

export const DT = 1 / 120;
const G = 9.8;
const TAU = Math.PI * 2;
/** しろの 手（糸車） */
export const HAND = [0, 1.8] as const;
/** 風の 力（K × 速さ²）・ひらひらの 空気の じゃま・くるっと おちる ときの 下むきの 力 */
const [K, KF, DIVE_G] = [1.4, 3.6, 6];
/** もちあげる 係数・おす 係数（はなしている＝風に ながされる・ひいている＝風を つかんで 上がる） */
const [CL_R, CD_R, CL_P, CD_P] = [1, 0.65, 1.5, 0.35];
/** たぐる 速さ（ひっぱる 力が 0 の とき。力が T_HAND で 半分）・たるんだ 糸を たぐる 速さ・糸が のびはじめる 力・のびやすさ・いちばん はやく のびる 速さ */
const [R_IN, T_HAND, R_SLACK, T0, K_PAY, PAY_MAX] = [2.6, 20, 6, 10, 0.11, 5];
/** はじめの 糸・いちばん 短い・ぜんぶ（糸車の 糸） */
export const [L0, L_MIN, L_MAX] = [20, 2.5, 135];
/** 地面に つく 高さ（たこの 絵の 半分くらい） */
export const LAND = 2.2;
/** 8 つの 高さ（m。こえると しっぽの リボンが 1 色ずつ ともる。8 つめが くもの うえ） */
export const MARKS = [10, 20, 30, 45, 60, 80, 100, 120] as const;
/** 場所の さかい：いえと 木・やねの うえ（とり）・くもの たかさ・くもの うえ */
export const ZONES = [0, 20, 60, 120] as const;
export const HIGH = 120;

/* ───── 風 ───── */

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** なぎ・とっぷうの 予定（はじまり, 長さ, …）と、ゆらぎの ずれ */
export type Wind = { lulls: number[]; gusts: number[]; ph: number[] };
/** たねから 風の 予定を つくる（はじめの 12 秒は なぎ なし） */
export function makeWind(seed: number): Wind {
  let a = seed >>> 0 || 1;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const [lulls, gusts]: number[][] = [[], []];
  for (let t = 12 + r() * 4; t < 1800; ) {
    const d = 2.6 + r() * 2;
    lulls.push(t, d);
    t += d + 6 + r() * 6;
  }
  for (let t = 4 + r() * 3; t < 1800; ) {
    const d = 1.6 + r() * 1.8;
    gusts.push(t, d);
    t += d + 4 + r() * 7;
  }
  return { lulls, gusts, ph: [r() * TAU, r() * TAU] };
}
/** 予定の どこに いるか（0〜1。はじめと おわりは edge 秒で なめらかに） */
function env(sp: readonly number[], t: number, edge: number) {
  for (let i = 0; i < sp.length && sp[i] <= t; i += 2) if (t < sp[i] + sp[i + 1]) return Math.min(ease((t - sp[i]) / edge), ease((sp[i] + sp[i + 1] - t) / edge));
  return 0;
}
export const lullAt = (w: Wind, t: number) => env(w.lulls, t, 0.9);
export const gustAt = (w: Wind, t: number) => env(w.gusts, t, 0.5);
/** 高さ y・時刻 t の 風（右むき m/秒） */
export function windAt(w: Wind, y: number, t: number) {
  const h = Math.max(0, y);
  const base = 5.2 + 2.6 * ease(h / 140);
  const turb = (0.2 - 0.16 * ease(h / 120)) * (0.6 * Math.sin(1.3 * t + w.ph[0] + h * 0.05) + 0.4 * Math.sin(2.9 * t + w.ph[1] - h * 0.03));
  const calm = (0.8 - 0.45 * ease(h / 125)) * lullAt(w, t);
  const gust = (0.5 - 0.3 * ease(h / 120)) * gustAt(w, t);
  return base * (1 + turb) * (1 - calm) * (1 + gust);
}

/* ───── たこ ───── */

export type Ev = { k: "mark" | "zone"; i: number } | { k: "launch" | "lull" | "gust" | "slack" | "trim" | "dive" | "land" | "home" | "full" };
/**
 * mode：ready あげるのを まつ・up しろの 手から はなれる（きまった うごき）・fly とんでいる・reel まきとり中・down おわり。
 * L：糸の 長さ・ld：糸の のびちぢみ（m/秒。たぐる ＜ 0）・T：糸を ひっぱる 力（なめらかに）・pull：ひいている ぐあい（0〜1）・
 * trim：ちゃんと 風を うけているか（0 ひらひら〜1）・dive：くるっと おちる のこり 秒・spin：くるっと まわった 角・
 * top：いちばん 高かった 所・marks：ともった リボン（ビット）・air：空に いた 秒・path：0.5 秒ごとの x, y
 */
export type Kite = {
  t: number; mode: "ready" | "up" | "fly" | "reel" | "down"; x: number; y: number; vx: number; vy: number; L: number; ld: number; T: number; pull: number;
  trim: number; dive: number; spin: number; top: number; marks: number; zone: number; air: number; lull: boolean; gust: boolean; full: boolean;
  path: number[]; ev: Ev[]; wind: Wind;
};
/** 手を はなれて 風に のる まで（UP 秒・はじめの 角・おわりの 角。糸は L0 まで のびる） */
const [UP, A0, A1] = [1.4, 1.25, 0.66];
export const newKite = (seed = 1): Kite => ({
  t: 0, mode: "ready", x: HAND[0] + 0.9 * Math.cos(A0), y: HAND[1] + 0.9 * Math.sin(A0), vx: 0, vy: 0, L: 0.9, ld: 0, T: 0, pull: 0, trim: 1, dive: 0, spin: 0,
  top: 0, marks: 0, zone: 0, air: 0, lull: false, gust: false, full: false, path: [], ev: [], wind: makeWind(seed),
});
export function launch(k: Kite) {
  if (k.mode !== "ready") return false;
  k.mode = "up";
  k.ev.push({ k: "launch" });
  return true;
}
/** まきとる（手もとに もどったら おわり） */
export function reel(k: Kite) {
  if (k.mode !== "fly" && k.mode !== "up") return false;
  k.mode = "reel";
  return true;
}

/** 1 コマ（DT 秒）すすめる。pull：糸を たぐっているか */
export function step(k: Kite, pull: boolean) {
  if (k.mode === "ready" || k.mode === "down") return;
  k.t += DT;
  k.air += DT;
  const [hx, hy] = HAND;
  if (k.mode === "up") {
    // ぽんと 上へ（なめらかに、手から 糸 L0 の ところへ）
    const e = ease(Math.min(1, k.t / UP));
    const [ang, r] = [A0 - (A0 - A1) * e, 0.9 + (L0 - 0.9) * e];
    const [x, y] = [hx + r * Math.cos(ang), hy + r * Math.sin(ang) + 1.2 * Math.sin(Math.PI * e)];
    [k.vx, k.vy, k.x, k.y, k.L] = [(x - k.x) / DT, (y - k.y) / DT, x, y, Math.hypot(x - hx, y - hy)];
    if (k.t >= UP) [k.mode, k.L, k.vx, k.vy] = ["fly", L0, 1.2, 1.4];
    return note(k);
  }
  if (k.mode === "reel") {
    // まきとり：糸を どんどん みじかく（長いほど はやい）。たこは 糸の 先で 手もとへ
    k.L = Math.max(0, k.L - Math.max(9, k.L * 1.3) * DT);
    const a = Math.atan2(k.y - hy, k.x - hx);
    const b = a + (0.75 - a) * 0.02;
    [k.x, k.y, k.vx, k.vy, k.T, k.trim, k.dive, k.spin] = [hx + k.L * Math.cos(b), hy + Math.max(0.4 - hy, k.L * Math.sin(b)), 0, 0, 0, 1, 0, 0];
    if (k.L <= 0.8) {
      // 手もとに もどった：しろの まえの 地面に そっと おく
      [k.mode, k.x, k.y] = ["down", hx + 3.6, LAND];
      k.ev.push({ k: "home" });
    }
    return;
  }

  // 風（たこに あたる 風）と 糸の 向き
  const w = windAt(k.wind, k.y, k.t);
  const [ax, ay] = [w - k.vx, -k.vy];
  const s = Math.hypot(ax, ay) || 1e-6;
  const [dx, dy] = [k.x - hx, k.y - hy];
  const d = Math.hypot(dx, dy) || 1e-6;
  const [ux, uy] = [dx / d, dy / d];
  const taut = d > k.L - 0.35 - 0.01 * k.L;
  // ちゃんと 風を うける：糸が ぴんと・風が まえから・真上を こえていない・くるっと おちて いない
  const over = Math.atan2(dy, dx) > 1.66 || (pull && taut && ax < 0.6);
  if (over && k.trim > 0.5 && k.dive <= 0) {
    [k.dive, k.trim] = [1.1, 0.4];
    k.ev.push({ k: "dive" });
  }
  const was = k.trim;
  k.trim = taut && ax > 0.6 && !over && k.dive <= 0 ? Math.min(1, k.trim + DT / 0.45) : Math.max(0, k.trim - DT / 0.18);
  if (was >= 0.5 && k.trim < 0.5 && k.dive <= 0) k.ev.push({ k: "slack" });
  if (was < 0.5 && k.trim >= 0.5) k.ev.push({ k: "trim" });
  k.dive = Math.max(0, k.dive - DT);
  // くるっと：おちている あいだ まわる（おわったら 1 回転の きりの いい ところまで）
  k.spin = k.dive > 0 || (k.spin > 0 && k.spin % TAU < TAU - 0.2) ? k.spin + DT * 9 : 0;

  // 力：もちあげる（風に 直角）＋ おす（風の 向き）。ひくと たこが 風を つかむ。ひらひらは 風に はこばれて ゆっくり おちる
  k.pull += ((pull ? 1 : 0) - k.pull) * (1 - Math.exp(-DT / 0.15));
  const [cl, cd] = [CL_R + (CL_P - CL_R) * k.pull, CD_R + (CD_P - CD_R) * k.pull];
  const q = K * Math.min(s, 13) ** 2;
  const tr = k.trim;
  k.vx += (tr * ((q * (cd * ax - cl * ay)) / s) + (1 - tr) * (KF * ax + 2.6 * Math.sin(k.t * 7.3))) * DT;
  k.vy += (tr * ((q * (cd * ay + cl * ax)) / s) + (1 - tr) * KF * ay - G - (k.dive > 0 ? DIVE_G : 0)) * DT;

  // 糸：たぐる（みじかく。ひっぱる 力が つよいと ゆっくり）／はなす（糸車の まさつ：のびる 速さ v は、ひっぱる 力が T0 ＋ v / K_PAY に なる ところ）
  k.ld += ((pull ? -(taut ? R_IN / (1 + k.T / T_HAND) : R_SLACK) : 0) - k.ld) * (1 - Math.exp(-DT / 0.08));
  const reeling = pull || k.ld < -0.05;
  let J = 0;
  const vr = k.vx * ux + k.vy * uy;
  if (taut || d >= k.L) {
    if (reeling) J = Math.max(0, vr - k.ld);
    else if (vr > 0) J = vr - (k.L >= L_MAX ? 0 : Math.min(PAY_MAX, Math.max(0, (vr - DT * T0) / (1 + DT / K_PAY))));
    k.vx -= J * ux;
    k.vy -= J * uy;
  }
  k.T += (J / DT - k.T) * (1 - Math.exp(-DT / 0.15));
  k.x += k.vx * DT;
  k.y += k.vy * DT;
  // 糸の 長さ：たぐった ぶん みじかく、のびた ぶん ながく（手から L より 遠くへは 行けない）
  if (k.ld < -0.05) k.L = Math.max(L_MIN, k.L + k.ld * DT);
  const [ex, ey] = [k.x - hx, k.y - hy];
  const e = Math.hypot(ex, ey) || 1e-6;
  if (!reeling && e > k.L) k.L = Math.min(L_MAX, e);
  if (e > k.L) [k.x, k.y] = [hx + (ex / e) * k.L, hy + (ey / e) * k.L];
  if (k.L >= L_MAX && !k.full) {
    k.full = true;
    k.ev.push({ k: "full" });
  }

  // 風の できごと（なぎ・とっぷうが はじまった）
  const [lu, gu] = [lullAt(k.wind, k.t) > 0.5, gustAt(k.wind, k.t) > 0.5];
  if (lu && !k.lull) k.ev.push({ k: "lull" });
  if (gu && !k.gust) k.ev.push({ k: "gust" });
  [k.lull, k.gust] = [lu, gu];

  // 地面に ついた
  if (k.y <= LAND) {
    [k.y, k.mode, k.vx, k.vy, k.T] = [LAND, "down", 0, 0, 0];
    k.ev.push({ k: "land" });
  }
  note(k);
}

/** 高さの しるし・場所の なまえ・とんだ 道（0.5 秒ごと） */
function note(k: Kite) {
  k.top = Math.max(k.top, k.y);
  MARKS.forEach((m, i) => {
    if (k.y >= m && !(k.marks & (1 << i))) {
      k.marks |= 1 << i;
      k.ev.push({ k: "mark", i });
    }
  });
  const z = ZONES.filter((v) => k.y >= v).length - 1;
  if (z > k.zone) k.ev.push({ k: "zone", i: (k.zone = z) });
  if (Math.round(k.t / DT) % 60 === 0) k.path.push(Math.round(k.x * 10) / 10, Math.round(k.y * 10) / 10);
}
