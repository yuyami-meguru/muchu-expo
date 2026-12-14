/*
 * しろの プレゼントくばり（secret-present.tsx）の うごき。画面の ことは なにも 知らない（node からも そのまま 読みこめる。つりあいは .work/agent-present/tune.mjs）
 * - 長さは 絵の 1 マス（見える 所は W × H）。x は 右・y は 下むき。1/120 秒ずつ すすめる（何コマ/秒でも 同じ けっか。おした ときは その 時まで すすめてから おとす）
 * - そりは 右へ とぶ（はやさは だんだん 上がる）。まちは 止まっていて、見る 所が そりに ついていく。
 *   おとした プレゼントは そりの はやさの まま 前へ すすみながら おちる（だから 少し はやめに おとす）。aim は「いま おとしたら どこに おちるか」
 * - えんとつの 口に 入れば「ストン」（金の まどの いえは 3 こ ぶん）。ふちは「おしい」、やね・ゆきに おちると やさしく はねる。ねこが キャッチ・ゆきだるまの ぼうし
 * - 1 回は RUN 秒（おつきさまが しずむまで）。だんだん はやく・えんとつが ほそく・えんとつ 2 つ・たかい ビル・くも（えんとつが しばらく 見えない）
 * - いえの ならびは seed だけで きまる（おとし方で かわらない）。色は とどくたびに ド → 高いド（はずれたら ドから）。8 こ つづけて とどくと にじの そり
 */

export const [W, H, GROUND] = [192, 144, 134];
export const DT = 1 / 120;
/** 1 回の 秒・おちる はやさ・つぎを おとせるまで（秒）・えんとつの 間（秒） */
export const [RUN, G, COOL, PITCH] = [50, 260, 0.45, 1.3];
/** えんとつの 口の おまけ（はじめ → おわり） */
export const [TOL0, TOL1] = [1.6, 0.5];
/** はずれた あと しろが 下を のぞく 秒（つづけて おしても おとせない）・おとせない 時に おしても、のこり BUF 秒なら あとで おとす */
export const [PEEK, BUF] = [0.4, 0.15];
/** そりの 手（おとす 所）：見える 所の 左から・高さ */
export const [SX, SY] = [38, 30];
/** はじめと おわりの はやさ（マス/秒） */
export const [V0, V1] = [34, 60];
/** プレゼントの 大きさ（あたり）・にじの そりの 秒・にじに なる れんぞく・ひみつの 数・おねがいの 数 */
export const [BOX, RAINBOW, STREAK, GOAL, FIVE] = [5, 8, 8, 30, 5];
/** おわりまでに すすむ ながさ */
export const XEND = (RUN * (V0 + V1)) / 2;
/** くもの 高さと あつさ・ゆきだるまの せ */
export const [CLOUD_Y, CLOUD_H, SNOWMAN] = [90, 18, 14];

export type Chim = { ox: number; cw: number; top: number; tol: number; got: number };
export type Lot = {
  i: number;
  k: "house" | "gold" | "tall" | "yard";
  x: number;
  w: number;
  /** かべの 上（tall は やねの 上） */
  top: number;
  /** やねの 高さ（tall・yard は 0） */
  rh: number;
  chims: Chim[];
  /** やねの 色・あかりが ついた 時（-1）・とどいた 色・とどいた こ */
  roof: number;
  lit: number;
  c: number;
  pts: number;
  cat?: { x: number; y: number; t: number; c: number };
  deco?: "snowman" | "tree";
  /** にわの かざりの 場所・ゆきだるまが 手を ふった 時 */
  dx: number;
  wave: number;
};
/** fall おちる・hop はねる・slide やねを すべる・rest とまった・in えんとつへ・cat ねこが もつ・gone おわり */
export type Box = { c: number; x: number; y: number; vx: number; vy: number; s: "fall" | "hop" | "slide" | "rest" | "in" | "cat" | "gone"; t: number; n: number };
export type Cloud = { x: number; w: number; v: number };
export type Miss = "rim" | "full" | "roof" | "cat" | "hat" | "snow";
export type Hit = { k: "in" | Miss; L?: Lot; ch?: Chim; y: number };
export type Ev =
  | { k: "start" | "rainbow" | "five" | "goal" | "cloud" | "star" | "end" | "done" }
  | { k: "drop"; c: number }
  | { k: "in"; c: number; lot: number; x: number; y: number; pts: number; n: number; streak: number }
  /** はずれ（hint：-1 はやすぎ・1 おそすぎ・0 わからない） */
  | { k: Miss; c: number; x: number; y: number; hint: number };
export type World = {
  seed: number;
  /** いえを きめる たね */
  g: number;
  st: "ready" | "play" | "over" | "done";
  t: number;
  /** そりの 手の 横（まちの 中）・はやさ */
  x: number;
  v: number;
  lots: Lot[];
  /** つぎの いえの 左・いえの 数・見える 所の はじめの いえ */
  gx: number;
  n: number;
  li: number;
  boxes: Box[];
  cool: number;
  /** おとせるように なったら すぐ おとす */
  queued: boolean;
  drops: number;
  /** つぎの 色（0〜7） */
  next: number;
  score: number;
  got: number;
  streak: number;
  top: number;
  miss: number;
  /** にじの そりの おわり（秒） */
  rainbow: number;
  clouds: Cloud[];
  /** 金の いえ・くも・ながれぼしの 場所と 時 */
  golds: number[];
  cloudAt: number[];
  starAt: number[];
  shoot: { t: number; x: number; y: number } | null;
  ev: Ev[];
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const speedAt = (t: number) => V0 + (V1 - V0) * clamp(t / RUN);
/** そりの ゆれ（上下） */
export const bobAt = (t: number) => Math.sin(t * 3.9) * 1.2;
const dropY = (w: World) => SY + bobAt(w.t);
/** いえを きめる 0〜1（seed だけで きまる） */
function rnd(w: World) {
  let t = (w.g = (w.g + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** やねの 面の 高さ（その いえの 上で なければ Infinity）。三角の やねは のき 2 マス */
export function roofY(L: Lot, x: number) {
  if (L.k === "yard") return Infinity;
  if (L.k === "tall") return x >= L.x && x < L.x + L.w ? L.top : Infinity;
  const half = L.w / 2 + 2;
  const d = Math.abs(x - (L.x + L.w / 2));
  return d < half ? L.top - L.rh * (1 - d / half) : Infinity;
}
/** えんとつの まん中・下（やねの 中まで） */
export const chimMid = (ch: Chim) => ch.ox + ch.cw / 2;
export const chimBottom = (L: Lot, ch: Chim) => Math.min(L.top, roofY(L, chimMid(ch))) + 2;

/** その 横での そりの はやさ（はやさは 時間で 上がるので、x から もどす） */
const vAtX = (x: number) => Math.sqrt(V0 * V0 + (2 * (V1 - V0) * clamp(x, 0, XEND)) / RUN);

function makeLot(w: World): Lot {
  const r = () => rnd(w);
  const i = w.n++;
  const x = w.gx;
  const u = clamp(x / XEND);
  const prev = w.lots[w.lots.length - 1];
  // つぎの いえまで：そりで PITCH 秒くらい（はやく なると 間も ひろがる・少し ばらつく）
  const pitch = vAtX(x) * (PITCH - 0.2 * u) * (0.85 + 0.3 * r());
  const next = (lw: number, k = 1) => (w.gx = x + Math.max(lw + 4, Math.round(pitch * k)));
  const base = { i, x, chims: [] as Chim[], roof: Math.floor(r() * 6), lit: -1, c: -1, pts: 0, dx: 0, wave: -1 };
  // ゆきだるま・木の にわ（はじめの 4 けんは いえ・2 つ つづけない）
  if (i > 3 && prev?.k !== "yard" && r() < 0.12) {
    const lw = 18 + Math.floor(r() * 7);
    next(lw, 0.8);
    return { ...base, k: "yard", w: lw, top: GROUND, rh: 0, deco: r() < 0.6 ? "snowman" : "tree", dx: Math.round(x + lw / 2) };
  }
  const tol = TOL0 - (TOL0 - TOL1) * u;
  const cw = u < 0.2 ? 9 : u < 0.45 ? 8 : u < 0.7 ? 7 : 6;
  const chim = (cx: number, top: number): Chim => ({ ox: Math.round(cx - cw / 2), cw, top: Math.round(top), tol, got: -1 });
  const gold = w.golds.length > 0 && x >= w.golds[0];
  if (gold) w.golds.shift();
  if (!gold && u > 0.35 && prev?.k !== "tall" && r() < 0.14) {
    const lw = 30 + 2 * Math.floor(r() * 3);
    const top = GROUND - 56 - Math.floor(r() * 9);
    next(lw);
    return { ...base, k: "tall", w: lw, top, rh: 0, chims: [chim(x + lw * (0.3 + 0.4 * r()), top - 6)] };
  }
  const dbl = !gold && u > 0.25 && r() < 0.12 + 0.2 * u;
  const lw = gold ? 36 : dbl ? 46 + 2 * Math.floor(r() * 4) : 28 + 2 * Math.floor(r() * 6);
  const L: Lot = { ...base, k: gold ? "gold" : "house", w: lw, top: GROUND - 18 - Math.floor(r() * 8), rh: 9 + Math.floor(r() * 4) };
  const mid = x + lw / 2;
  const side = r() < 0.5 ? -1 : 1;
  const xs = dbl ? [mid - 0.28 * lw, mid + 0.28 * lw] : [mid + side * lw * (0.16 + 0.12 * r())];
  L.chims = xs.map((cx) => chim(cx, roofY(L, cx) - 7));
  // ねこ（えんとつの はんたいがわの やねに すわる）
  if (!dbl && !gold && u > 0.15 && r() < 0.2) {
    const cx = Math.round(mid - side * lw * 0.3);
    L.cat = { x: cx, y: Math.round(roofY(L, cx)), t: -1, c: -1 };
  }
  next(lw, dbl ? 1.6 : 1);
  return L;
}
/** 見える 所の 先まで いえを つくる */
function fill(w: World) {
  while (w.gx < w.x - SX + W + 60) w.lots.push(makeLot(w));
  while (w.li < w.lots.length - 1 && w.lots[w.li].x + w.lots[w.li].w < w.x - SX - 30) w.li++;
}

export function newWorld(seed: number): World {
  const w: World = {
    seed, g: seed | 0, st: "ready", t: 0, x: 0, v: V0, lots: [], gx: 84, n: 0, li: 0, boxes: [], cool: 0, queued: false, drops: 0, next: 0,
    score: 0, got: 0, streak: 0, top: 0, miss: 0, rainbow: -1, clouds: [], golds: [0.22, 0.5, 0.78].map((f) => f * XEND), cloudAt: [24, 33, 42], starAt: [12, 37], shoot: null, ev: [],
  };
  fill(w);
  return w;
}
export function start(w: World) {
  if (w.st !== "ready") return;
  w.st = "play";
  w.ev.push({ k: "start" });
}

/** その 横に ある いえ（ちかい じゅん） */
function near(w: World, x: number): Lot[] {
  const out: Lot[] = [];
  for (let i = Math.max(0, w.li - 2); i < w.lots.length; i++) {
    const L = w.lots[i];
    if (L.x - 6 > x) break;
    if (L.x + L.w + 6 > x) out.push(L);
  }
  return out;
}
export const lotAt = (w: World, x: number) => near(w, x).find((L) => roofY(L, x) < Infinity);

/** プレゼント（まん中 x、y）が y0 から y へ おちる あいだに ぶつかる もの */
export function collide(w: World, x: number, y0: number, y: number): Hit | null {
  const [b0, b1] = [y0 + BOX / 2, y + BOX / 2];
  for (const L of near(w, x)) {
    for (const ch of L.chims) {
      const dx = Math.abs(x - chimMid(ch));
      if (dx >= ch.cw / 2 + 2 + BOX / 2) continue;
      if (b0 <= ch.top && b1 > ch.top) return { k: dx <= ch.cw / 2 + ch.tol ? (ch.got < 0 ? "in" : "full") : "rim", L, ch, y: ch.top };
      if (b1 > ch.top && y - BOX / 2 < chimBottom(L, ch)) return { k: "rim", L, ch, y: b1 };
    }
    const cat = L.cat;
    if (cat && cat.t < 0 && Math.abs(x - cat.x) < 5 && b1 > cat.y - 8 && y - BOX / 2 < cat.y) return { k: "cat", L, y: cat.y - 8 };
    const ry = roofY(L, x);
    if (b1 >= ry) return { k: "roof", L, y: ry };
    if (L.deco === "snowman" && Math.abs(x - L.dx) <= 3.5 && b0 <= GROUND - SNOWMAN && b1 > GROUND - SNOWMAN) return { k: "hat", L, y: GROUND - SNOWMAN };
  }
  return b1 >= GROUND ? { k: "snow", y: GROUND } : null;
}

/** いま おとしたら どこに おちるか（pts に とちゅうの 点を 入れる。x, y, t は おちる 所と 時間） */
export function aim(w: World, pts?: number[]): (Hit & { x: number; t: number }) | null {
  let [x, y, vy, t] = [w.x, dropY(w), 0, 0];
  for (let i = 0; i < 300; i++) {
    const y0 = y;
    vy += G * DT;
    x += w.v * DT;
    y += vy * DT;
    t += DT;
    if (pts && i % 8 === 7) pts.push(x, y);
    const h = collide(w, x, y0, y);
    if (h) return { ...h, x, t };
  }
  return null;
}

/** おとす（あそんで いる ときだけ。つぎを おとせるまでは COOL 秒） */
export function drop(w: World): Box | null {
  if (w.st !== "play") return null;
  if (w.cool > 0) {
    w.queued ||= w.cool <= BUF;
    return null;
  }
  w.queued = false;
  const b: Box = { c: w.next, x: w.x, y: dropY(w), vx: w.v, vy: 0, s: "fall", t: 0, n: w.drops++ };
  w.next = (w.next + 1) % 8;
  w.cool = COOL;
  w.boxes.push(b);
  w.ev.push({ k: "drop", c: b.c });
  return b;
}

/** ついた（ストン・はずれ） */
function land(w: World, b: Box, h: Hit) {
  const { L, ch } = h;
  if (h.k === "in" && L && ch) {
    const was = w.score;
    const pts = L.k === "gold" ? 3 : 1;
    ch.got = b.c;
    [L.lit, L.c, L.pts] = [w.t, b.c, L.pts + pts];
    w.score += pts;
    w.got++;
    w.streak++;
    w.top = Math.max(w.top, w.streak);
    Object.assign(b, { s: "in", x: chimMid(ch), y: ch.top - BOX / 2, vx: 0, vy: 0, t: 0 });
    w.ev.push({ k: "in", c: b.c, lot: L.i, x: chimMid(ch), y: ch.top, pts, n: w.score, streak: w.streak });
    if (w.streak % STREAK === 0) {
      w.rainbow = w.t + RAINBOW;
      w.ev.push({ k: "rainbow" });
    }
    if (was < FIVE && w.score >= FIVE) w.ev.push({ k: "five" });
    if (was < GOAL && w.score >= GOAL) w.ev.push({ k: "goal" });
    return;
  }
  // はずれ：れんぞくと 色は はじめから。いちばん ちかい えんとつと くらべて、はやすぎ・おそすぎ
  [w.streak, w.next, w.queued] = [0, 0, false];
  w.cool = Math.max(w.cool, PEEK);
  w.miss++;
  let best: Chim | null = null;
  for (const M of w.lots.slice(Math.max(0, w.li - 2)))
    for (const c of M.chims) if (Math.abs(chimMid(c) - b.x) < 40 && (!best || Math.abs(chimMid(c) - b.x) < Math.abs(chimMid(best) - b.x))) best = c;
  const hint = h.k === "rim" || h.k === "full" || !best ? 0 : b.x < chimMid(best) ? -1 : 1;
  const k = h.k as Miss;
  w.ev.push({ k, c: b.c, x: b.x, y: h.y, hint });
  if (k === "cat" && L?.cat) {
    [L.cat.t, L.cat.c] = [w.t, b.c];
    Object.assign(b, { s: "cat", x: L.cat.x, y: L.cat.y - 9, t: 0 });
  } else if (k === "hat" && L) {
    Object.assign(b, { s: "rest", x: L.dx, y: GROUND - SNOWMAN - BOX / 2 + 1, t: 0 });
    L.wave = w.t;
  } else if (k === "snow") Object.assign(b, { s: "rest", y: GROUND - BOX / 2 + 1, t: 0 });
  else {
    // やね・ふち：ぽよんと はねて、やねを すべって おちる（やねの 外がわへ）
    const out = ch ? Math.sign(b.x - chimMid(ch)) || 1 : L ? Math.sign(b.x - (L.x + L.w / 2)) || 1 : 1;
    Object.assign(b, { s: "hop", y: Math.min(b.y, h.y - BOX / 2), vy: -Math.min(70, 25 + b.vy * 0.15), vx: out * 22, t: 0 });
  }
}

function moveBox(w: World, b: Box) {
  b.t += DT;
  if (b.s === "fall" || b.s === "hop") {
    const y0 = b.y;
    b.vy += G * DT;
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    if (b.s === "fall") {
      const h = collide(w, b.x, y0, b.y);
      if (h) land(w, b, h);
      return;
    }
    const L = lotAt(w, b.x);
    const ry = L ? roofY(L, b.x) : Infinity;
    if (b.vy > 0 && b.y + BOX / 2 >= ry && y0 + BOX / 2 <= ry + 3) [b.y, b.vy, b.s] = [ry - BOX / 2, 0, "slide"];
    else if (b.y + BOX / 2 >= GROUND) [b.y, b.vy, b.s, b.t] = [GROUND - BOX / 2 + 1, 0, "rest", 0];
  } else if (b.s === "slide") {
    b.vx += Math.sign(b.vx) * 70 * DT;
    b.x += b.vx * DT;
    const L = lotAt(w, b.x);
    const ry = L ? roofY(L, b.x) : Infinity;
    if (ry === Infinity) [b.s, b.vy] = ["hop", 0];
    else b.y = ry - BOX / 2;
  } else if (b.s === "in") {
    b.y += 18 * DT;
    if (b.t > 0.2) b.s = "gone";
  }
}

/** 1 こま（DT 秒）すすめる */
export function step(w: World) {
  if (w.st === "ready" || w.st === "done") return;
  w.t += DT;
  const t = w.t;
  w.v = speedAt(t);
  w.x += w.v * DT;
  w.cool = Math.max(0, w.cool - DT);
  if (w.queued && w.cool <= 0) drop(w);
  if (w.st === "play" && t >= RUN) {
    w.st = "over";
    w.ev.push({ k: "end" });
  }
  const cam = w.x - SX;
  if (w.st === "play" && w.cloudAt.length && t >= w.cloudAt[0]) {
    const n = 3 - w.cloudAt.length;
    w.cloudAt.shift();
    w.clouds.push({ x: cam + W + 4, w: [52, 58, 48][n] ?? 52, v: w.v * 0.3 });
    w.ev.push({ k: "cloud" });
  }
  for (const c of w.clouds) c.x += c.v * DT;
  w.clouds = w.clouds.filter((c) => c.x + c.w > cam - 8);
  if (w.starAt.length && t >= w.starAt[0]) {
    w.starAt.shift();
    w.shoot = { t, x: 120 + ((w.seed >>> 3) % 50), y: 8 + ((w.seed >>> 9) % 14) };
    w.ev.push({ k: "star" });
  }
  fill(w);
  for (const b of w.boxes) moveBox(w, b);
  // ゆきだるまは そりが 上を とおると 手を ふる
  for (let i = w.li; i < w.lots.length && w.lots[i].x < w.x + 10; i++) {
    const L = w.lots[i];
    if (L.deco === "snowman" && L.wave < 0 && w.x > L.dx - 4) L.wave = t;
  }
  if (w.boxes.length > 40 || w.boxes.some((b) => b.s === "gone")) w.boxes = w.boxes.filter((b) => b.s !== "gone" && b.x > cam - 24);
  const flying = w.boxes.some((b) => b.s === "fall" || b.s === "hop" || b.s === "slide");
  if (w.st === "over" && (t >= RUN + 2.5 || !flying)) {
    w.st = "done";
    w.ev.push({ k: "done" });
  }
}

/** くもの 下に かくれて いるか（まちの x・高さ y） */
export const hidden = (w: World, x: number, y: number) => y > CLOUD_Y - 2 && y < CLOUD_Y + CLOUD_H && w.clouds.some((c) => x > c.x + 3 && x < c.x + c.w - 3);
