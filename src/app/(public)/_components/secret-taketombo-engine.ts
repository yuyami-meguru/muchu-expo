/*
 * 白紙たけとんぼ（secret-taketombo.tsx）の うごき。画面の ことは なにも 知らない（node からも そのまま 読みこめる。つりあいは .work/agent-v52-tb/sim.mts）
 * - 長さは m・時間は 秒。x は 右（0 は まん中）・y は 上（0 は 地面）。1/120 秒ずつ すすめる
 * - 手の 中（hold）：こする（rub）たびに まわる いきおい spin（0〜1）が たまる。こすらないと だんだん へる
 * - とばす（launch）：spin が MIN_SPIN より 多いと とぶ。はじめの はやさは spin で きまる（ちょうど いい ときは BONUS 倍）
 * - 上がる あいだは だんだん おそく なり、いちばん 上で くるりと かわって、まわりながら おりてくる（ひくいほど ゆっくり）
 * - 風（なげる たびに かわる。はじめの 1 回は よわい）で よこへ ながれる。ときどき「びゅう」。ふうせんに あたると パン！で もう少し 上へ
 * - 手の 高さまで おりてきた とき、手の まん中から CATCH m より 近ければ キャッチ。そうでなければ 地面に ぽとっ → 少しして 手に もどる
 * - 風・ふうせん・とり・金の たけとんぼは seed だけで きまる（同じ seed なら 同じ）
 */

export const DT = 1 / 120;
/** 見える はばの 半分・とぶ たけとんぼが いられる はば・手が うごける はば（m） */
export const [HALF, EDGE, HAND_EDGE] = [7.5, 6.4, 6.6];
/** 手で もつ 高さ（はねの まん中）・キャッチの はば（左右）・地面に ついた ときの 高さ（m） */
export const [HAND_Y, CATCH, FLOOR] = [2.2, 1.5, 0.35];
/** とべる いきおい・ちょうど いい ときの おまけ（倍） */
export const [MIN_SPIN, BONUS] = [0.18, 1.12];
/** めじるしの 雲の 高さ（m）。50 m より 上は「くもの うえ」 */
export const MARKS = [10, 30, 50] as const;
/** とびだす はやさ（V0 + V1 × いきおい）・上がる ときに おそく なる 速さ・おりる はやさ（ひくい 所 → たかい 所）・いちばん つよい 風（m/秒） */
const [V0, V1, G_UP, VT0, VT1, WMAX] = [5, 24, 9.5, 2.4, 8.5, 1.4];
/** 手の はやさ（m/秒）・ぽとっ から 手に もどるまで（秒）・もどる 時間 */
const [HAND_V, REST, BACK] = [10, 1.05, 0.5];

export type Mode = "hold" | "up" | "down" | "ground" | "back";
export type Balloon = { x: number; y: number; c: number; on: boolean };
/** とり（at 秒に 出て、dir の むきへ とぶ。scared：おどろいた 時） */
export type Bird = { x: number; y: number; dir: 1 | -1; at: number; scared: number };
export type Ev =
  | { k: "launch"; good: boolean }
  | { k: "mark"; i: number }
  | { k: "apex"; h: number }
  | { k: "pop"; x: number; y: number; c: number }
  | { k: "bird"; x: number; y: number }
  | { k: "gust"; v: number }
  | { k: "catch"; dx: number }
  | { k: "miss" }
  | { k: "land"; x: number }
  | { k: "home" };
export type World = {
  mode: Mode;
  /** ぜんたいの 時計・いまの mode に なってからの 秒・こすってからの 秒 */
  t: number;
  mt: number;
  idle: number;
  seed: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** まわる いきおい（0〜1）・はねの 角度・この 1 回の いちばん 高く・こえた めじるし（ビット） */
  spin: number;
  ang: number;
  top: number;
  marks: number;
  /** 手の まん中（いま・めざす 所） */
  hx: number;
  tx: number;
  /** 風（m/秒。右が +）・びゅう（at 秒から 1.4 秒） */
  wind: number;
  gust: { at: number; v: number } | null;
  balloon: Balloon | null;
  bird: Bird | null;
  gold: boolean;
  /** なげた 回数（この 画面で） */
  throws: number;
  /** ぽとっ と おちた 所（もどる ときに 使う） */
  gx: number;
  ev: Ev[];
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const clamp01 = (v: number) => clamp(v, 0, 1);

/** seed から 0〜1 の 数（mulberry32） */
function rnd(w: World) {
  let t = (w.seed = (w.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function newWorld(seed: number): World {
  const w: World = {
    mode: "hold", t: 0, mt: 0, idle: 9, seed: seed | 0, x: 0, y: HAND_Y, vx: 0, vy: 0, spin: 0, ang: 0.6, top: 0, marks: 0,
    hx: 0, tx: 0, wind: 0, gust: null, balloon: null, bird: null, gold: false, throws: 0, gx: 0, ev: [],
  };
  prepare(w);
  return w;
}

/** つぎの 1 回の 風と 金の たけとんぼ（手に もった ときに きめる。はたで 風が 見える） */
function prepare(w: World) {
  const n = w.throws;
  w.wind = n === 0 ? (rnd(w) - 0.5) * 0.8 : rnd(w) < 0.15 ? 0 : Math.round((rnd(w) * 2 - 1) * WMAX * 10) / 10;
  w.gold = n >= 3 && rnd(w) < 1 / 12;
}

/** いまの 風（びゅうの あいだは つよく） */
export function windNow(w: World) {
  const g = w.gust;
  if (!g || w.mode === "hold") return w.wind;
  const k = (w.t - g.at) / 1.4;
  return w.wind + (k > 0 && k < 1 ? g.v * Math.sin(k * Math.PI) : 0);
}

/** こすった（speed：はやさ 0〜1）。手の 中に あるときだけ。いきおいが ふえた ぶんを かえす */
export function rub(w: World, speed: number) {
  if (w.mode !== "hold") return 0;
  const was = w.spin;
  w.spin = Math.min(1, w.spin + 0.04 + 0.1 * clamp01(speed));
  w.idle = 0;
  return w.spin - was;
}

/** とばす（good：さいごの ひとこすりが ちょうど いい）。いきおいが たりなければ false */
export function launch(w: World, good: boolean) {
  if (w.mode !== "hold" || w.spin < MIN_SPIN) return false;
  const s = Math.min(1.15, w.spin * (good ? BONUS : 1));
  Object.assign(w, { mode: "up", mt: 0, x: w.hx, y: HAND_Y, vx: 0, vy: V0 + V1 * s, spin: Math.min(1, s), top: HAND_Y, marks: 0 });
  w.t = 0;
  w.throws++;
  const side = rnd(w) < 0.5 ? 1 : -1;
  w.gust = rnd(w) < 0.35 ? { at: 0.8 + rnd(w) * 2.2, v: (w.wind ? Math.sign(w.wind) : side) * (rnd(w) < 0.75 ? 1 : -1) * (1.5 + rnd(w)) } : null;
  // ふうせん（2 回目から。とぶ 道の あたり）・とり（よこぎる）
  w.balloon = w.throws > 1 && rnd(w) < 0.42 ? { x: clamp(w.x + w.wind * 1.1 + (rnd(w) - 0.5) * 3.2, -EDGE + 0.8, EDGE - 0.8), y: 9 + rnd(w) * 21, c: Math.floor(rnd(w) * 8), on: true } : null;
  w.bird = rnd(w) < 0.5 ? { x: -side * (HALF + 1), y: 5 + rnd(w) * 17, dir: side as 1 | -1, at: 0.4 + rnd(w) * 1.4, scared: -1 } : null;
  w.ev.push({ k: "launch", good });
  return true;
}

/** 手を めざす 所へ（はばの 中に おさめる） */
export function aim(w: World, x: number) {
  w.tx = clamp(x, -HAND_EDGE, HAND_EDGE);
}

/** 1/120 秒 すすめる */
export function step(w: World) {
  w.t += DT;
  w.mt += DT;
  // 手（めざす 所へ。はやさに 上かぎり）
  const d = w.tx - w.hx;
  w.hx += Math.sign(d) * Math.min(Math.abs(d), Math.min(HAND_V, Math.abs(d) * 14) * DT);
  if (w.mode === "hold") {
    // 手の 中：こすらないと 0.3 秒から へる（ごく 少しに なったら 止まる）
    w.idle += DT;
    if (w.idle > 0.3) w.spin = w.spin < 0.02 ? 0 : w.spin * Math.exp(-0.5 * DT);
    w.ang += (1 + 52 * w.spin) * w.spin * DT;
    Object.assign(w, { x: w.hx, y: HAND_Y, vx: 0, vy: 0 });
    return;
  }
  if (w.mode === "ground") {
    w.spin *= Math.exp(-3 * DT);
    w.ang += 40 * w.spin * DT;
    if (w.mt >= REST) Object.assign(w, { mode: "back", mt: 0 });
    return;
  }
  if (w.mode === "back") {
    // ぴょんと 手に もどる（山なり）
    const k = clamp01(w.mt / BACK);
    w.x = w.gx + (w.hx - w.gx) * k;
    w.y = FLOOR + (HAND_Y - FLOOR) * k + Math.sin(k * Math.PI) * 2.4;
    if (k >= 1) home(w, "home");
    return;
  }
  // とんでいる
  const py = w.y;
  w.ang += (6 + 52 * w.spin) * DT;
  if (w.mode === "up") {
    w.vy -= G_UP * DT;
    w.spin = Math.max(0.5, w.spin * Math.exp(-0.16 * DT));
    if (w.vy <= 0) {
      w.mode = "down";
      w.mt = 0;
      w.ev.push({ k: "apex", h: w.top });
    }
  } else {
    // まわりながら おりる（たかい 所は はやめ・手の あたりは ゆっくり）
    const vt = VT0 + VT1 * clamp01((w.y - 3) / 24);
    w.vy += (-vt - w.vy) * (1 - Math.exp(-2.2 * DT));
    w.spin = Math.max(0.36, w.spin * Math.exp(-0.2 * DT));
  }
  // よこ：風に ながされる（たかいほど つよく）。はしでは 風が よわまる
  const k = 0.65 + 0.35 * clamp01(w.y / 18);
  w.vx += (windNow(w) * k - w.vx) * (1 - Math.exp(-1.6 * DT));
  if (w.x > EDGE - 1 && w.vx > 0) w.vx *= clamp01(EDGE - w.x);
  if (w.x < -EDGE + 1 && w.vx < 0) w.vx *= clamp01(w.x + EDGE);
  w.x += w.vx * DT;
  w.y += w.vy * DT;
  w.top = Math.max(w.top, w.y);
  MARKS.forEach((m, i) => {
    if (!(w.marks & (1 << i)) && w.y >= m) {
      w.marks |= 1 << i;
      w.ev.push({ k: "mark", i });
    }
  });
  const g = w.gust;
  if (g && w.t - DT < g.at && w.t >= g.at) w.ev.push({ k: "gust", v: g.v });
  // ふうせん（風で ゆっくり ながれる）に あたると パン！ もう少し 上へ
  const b = w.balloon;
  if (b?.on) {
    b.x = clamp(b.x + w.wind * 0.22 * DT, -HALF + 0.6, HALF - 0.6);
    if (Math.hypot(w.x - b.x, w.y - b.y) < 1.3) {
      b.on = false;
      // 6 m ぶん 上がる いきおいを たす（上がって いても おりて いても 同じ だけ）
      w.vy = Math.sqrt(Math.max(0, w.vy) ** 2 + 2 * G_UP * 6);
      w.spin = Math.min(1, w.spin + 0.2);
      if (w.mode === "down") Object.assign(w, { mode: "up", mt: 0 });
      w.ev.push({ k: "pop", x: b.x, y: b.y, c: b.c });
    }
  }
  // とり（よこぎる。ちかくを とおると おどろいて 上へ）
  const bd = w.bird;
  if (bd && w.t >= bd.at) {
    bd.x += bd.dir * 3.6 * DT;
    if (bd.scared >= 0) bd.y += 2.6 * DT;
    else if (Math.hypot(w.x - bd.x, w.y - bd.y) < 1.4) {
      bd.scared = w.t;
      w.ev.push({ k: "bird", x: bd.x, y: bd.y });
    }
    if (Math.abs(bd.x) > HALF + 2) w.bird = null;
  }
  // 手の 高さを よこぎった：キャッチ（近ければ）・はずれ
  if (w.mode === "down" && py > HAND_Y && w.y <= HAND_Y) {
    const dx = w.x - w.hx;
    if (Math.abs(dx) <= CATCH) {
      home(w, "catch", dx);
      return;
    }
    w.ev.push({ k: "miss" });
  }
  if (w.mode === "down" && w.y <= FLOOR) {
    Object.assign(w, { mode: "ground", mt: 0, y: FLOOR, vx: 0, vy: 0, gx: w.x });
    w.ev.push({ k: "land", x: w.x });
  }
}

/** 手の 中に もどる（キャッチ・ぽとっ の あと）。つぎの 1 回の 風を きめる */
function home(w: World, k: "catch" | "home", dx = 0) {
  // うけとめたら はねは とまる（めもりも 0 から）
  Object.assign(w, { mode: "hold", mt: 0, idle: 0, x: w.hx, y: HAND_Y, vx: 0, vy: 0, spin: 0, balloon: null, gust: null, bird: null });
  w.ev.push(k === "catch" ? { k, dx } : { k });
  prepare(w);
}

/** いまの いきおいで なげたら どこまで 上がるか（m。確かめる用・めもりの 目安） */
export const reachOf = (s: number) => HAND_Y + (V0 + V1 * s) ** 2 / (2 * G_UP);
