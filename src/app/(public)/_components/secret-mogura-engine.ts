/*
 * もぐもぐ もぐら（secret-mogura.tsx）の うごき。v0.53.0。画面も 音も つかわない（Node でも ためせる）
 * - 3 × 3 の あなから いろいろな なかまが 出てくる。toss(あな) で おいもを なげると、FLY 秒で とどく
 *   もぐら（1 こ）・ふたご（1 ぴきに 1 こずつ）・くいしんぼう（3 こ）・きんの もぐら（3 びきぶん）・ねてる もぐら（あげない）・しろ（てを ふる だけ）
 * - なげた ときに「だれに」を 決める（とんでいる あいだは ひっこまない）。だれも いない あなに なげた おいもは、あなから かえってくる
 * - れんぞく：おなかの すいた もぐらを 待たせて いる 時間だけ 数える（だれも 待っていない あいだは きれない）。8 つで「もぐら ダンス」
 * - しろは おすと くすくす（1 回に いちどだけ ＋2 びょう）。ねてる もぐらに あげると ぷんぷん（−1 びょうと、れんぞくが きれる）
 * - 時計 w.t は いつも すすむ（1/120 秒ずつ。止めるのは 画面の ほう）。1 回は ROUND 秒。さいごの ダンスと、とんでいる おいもは 待ってから おわる
 */

export type Pace = "yukkuri" | "futsu" | "hayai";
export type Kind = "mole" | "pair" | "big" | "gold" | "sleep" | "shiro";

export const DT = 1 / 120;
/** 1 回の 秒・おいもが とどく 秒・かごの おいも・ダンスの 秒・ダンスまでの れんぞく */
export const [ROUND, FLY, SPUDS, DANCE, OCTAVE] = [40, 0.26, 4, 2.4, 8];
/** 出てくる・ひっこむ・さいごに もぐもぐ する・おこされた・くすくす の 秒、からっぽの あなから かえる まで */
export const [RISE, SINK, MUNCH, WOKE, GIGGLE, BACK] = [0.16, 0.2, 0.66, 0.95, 0.9, 0.5];
/** しろの おまけ（＋ 秒）・ねてる もぐらを おこしたとき（− 秒）・ひっこんで すぐの あなへ なげても れんぞくが きれない 秒 */
export const [BONUS, FINE, LATE] = [2, 1, 0.4];

/**
 * gap：つぎが 出るまで（はじめ → おわり）・quick：待っている もぐらが いない ときは これだけで つぎ・stay：顔を 出している 秒（はじめ → おわり）・
 * max：いちどに 出る 数・lapse：これだけ 待たせると れんぞくが きれる・sleep：ねてる もぐらが 出る わりあい
 */
type Tune = { gap: readonly [number, number]; quick: readonly [number, number]; stay: readonly [number, number]; max: number; lapse: number; sleep: number };
export const TUNE: Readonly<Record<Pace, Tune>> = {
  yukkuri: { gap: [2.1, 1.7], quick: [1.3, 1.1], stay: [3.8, 3.1], max: 3, lapse: 3, sleep: 0 },
  futsu: { gap: [1.85, 1.35], quick: [1.35, 1], stay: [1.75, 1.15], max: 4, lapse: 1.05, sleep: 0.17 },
  hayai: { gap: [1.05, 0.7], quick: [0.7, 0.45], stay: [1.35, 0.95], max: 5, lapse: 0.85, sleep: 0.2 },
};
/** 1 ぴきが たべる おいも（ねてる もぐらと しろは 0） */
const NEED: Readonly<Record<Kind, number>> = { mole: 1, pair: 2, big: 3, gold: 1, sleep: 0, shiro: 0 };

/** たべた 時と 色（0〜7）。need が -1 の ねてる もぐらは、いちど おこされた */
export type Bite = { at: number; c: number };
/** in：出てくる・up：待っている・full：もぐもぐ（もう いらない）・out：ひっこむ・woke：おこされた・giggle：くすくす */
export type State = "in" | "up" | "full" | "out" | "woke" | "giggle";
export type Guest = { kind: Kind; st: State; t: number; stay: number; need: number; sent: number; bites: Bite[]; dance: boolean };
/** とんでいる おいも（n：その あなの なん こめ・back：からっぽの あなから かえってくる。t が 0 より 小さい あいだは あなの 中） */
export type Spud = { i: number; n: number; t: number; back: boolean; empty: boolean };
export type Ev =
  | { k: "pop"; i: number; kind: Kind; first: boolean }
  | { k: "feed"; i: number; kind: Kind; c: number; combo: number; add: number; th: number; last: boolean; dance: boolean }
  | { k: "out"; i: number; kind: Kind; fed: boolean }
  | { k: "woke"; i: number }
  | { k: "giggle"; i: number; bonus: boolean }
  | { k: "empty"; i: number }
  | { k: "back"; i: number }
  | { k: "lapse"; was: number }
  | { k: "dance"; on: boolean }
  | { k: "all" }
  | { k: "end" };

export type World = {
  pace: Pace; t: number; live: boolean; start: number; end: number;
  holes: (Guest | null)[]; cool: number[]; gone: number[]; spuds: Spud[]; ev: Ev[];
  /** n：たべた 数（きんは 3 びきぶん）・combo：れんぞく・idle：もぐらを 待たせた 秒・gold：きんの もぐらの 数・gave：しろの おまけを わたした */
  n: number; combo: number; idle: number; gold: number; gave: boolean;
  /** danceAt：ダンスが はじまる（はじまった）時。-1 は なし・dances：なんかい おどったか・danceC：ダンスで あげた 数 */
  danceAt: number; dancing: boolean; dances: number; danceC: number;
  /** つぎに 出す 時・さいごに 出した 時と あな・よてい（はじめて 出す 順番。at は はじまってからの 秒）・もう 出た なかま */
  nextAt: number; lastAt: number; lastHole: number; book: { at: number; kind: Kind }[]; met: Set<Kind>;
  rnd: () => number;
};

export const newWorld = (rnd: () => number): World => ({
  pace: "futsu", t: 0, live: false, start: 0, end: 0,
  holes: Array<Guest | null>(9).fill(null), cool: Array<number>(9).fill(0), gone: Array<number>(9).fill(-9), spuds: [], ev: [],
  n: 0, combo: 0, idle: 0, gold: 0, gave: false, danceAt: -1, dancing: false, dances: 0, danceC: 0,
  nextAt: 0, lastAt: 0, lastHole: -1, book: [], met: new Set(), rnd,
});

const lerp = (a: readonly [number, number], k: number) => a[0] + (a[1] - a[0]) * Math.min(1, Math.max(0, k));
const span = (w: World, a: number, b: number) => a + (b - a) * w.rnd();
/** おいもを ほしがっている（とんでいる ぶんは のぞく） */
export const wants = (g: Guest | null) => (g && (g.st === "in" || g.st === "up" || (g.st === "out" && g.t < SINK * 0.5)) ? g.need - g.sent : 0);
/** もう 顔が 見えていて、おいもを 待っている もぐらが いるか */
const waiting = (w: World) => w.holes.some((g) => g?.st === "up" && wants(g) > 0);
export const newGuest = (kind: Kind, stay = 1e9, st: State = "in"): Guest => ({ kind, st, t: 0, stay, need: NEED[kind], sent: 0, bites: [], dance: false });

/** 1 回を はじめる（はじめの 1 ぴきが たべた ところから） */
export function begin(w: World, pace: Pace) {
  const slow = pace === "yukkuri";
  w.pace = pace;
  w.live = true;
  w.start = w.t;
  w.end = w.t + ROUND;
  w.n = w.combo = 1;
  w.idle = w.gold = w.dances = w.danceC = 0;
  w.gave = w.dancing = false;
  w.danceAt = -1;
  w.nextAt = w.t + 0.9;
  w.lastAt = w.t;
  w.met = new Set<Kind>(["mole"]);
  // はじめて 出す 順番（1 しゅるいずつ）。きんの もぐらは かならず 1 回、運が よければ 2 回
  const book: World["book"] = slow
    ? [{ at: 7, kind: "pair" }, { at: 13, kind: "shiro" }, { at: span(w, 17, 21), kind: "gold" }, { at: 24, kind: "big" }, { at: span(w, 30, 34), kind: "shiro" }]
    : [{ at: 5, kind: "pair" }, { at: 9.5, kind: "sleep" }, { at: 14, kind: "shiro" }, { at: span(w, 17, 21), kind: "gold" }, { at: 23, kind: "big" }, { at: span(w, 29, 34), kind: "shiro" }];
  if (w.rnd() < 0.6) book.push({ at: span(w, 28, 36), kind: "gold" });
  w.book = book.sort((a, b) => a.at - b.at);
}

/** だれを 出すか（よていが あれば それ。なければ わりあいで） */
function pick(w: World): Kind {
  const e = w.t - w.start;
  if (w.book.length && e >= w.book[0].at) return w.book.shift()!.kind;
  const met = (k: Kind) => w.met.has(k);
  const r = w.rnd();
  const sleep = TUNE[w.pace].sleep;
  const asleep = w.holes.filter((g) => g?.kind === "sleep").length;
  if (met("sleep") && asleep < 2 && r < sleep) return "sleep";
  if (met("pair") && r < sleep + 0.14) return "pair";
  if (met("big") && r < sleep + 0.2 && !w.holes.some((g) => g?.kind === "big")) return "big";
  return "mole";
}
/** あなから 出す（i・kind を きめると そこへ） */
export function spawn(w: World, kind = pick(w), i = -1) {
  const tune = TUNE[w.pace];
  if (i < 0) {
    const free = w.holes.flatMap((g, j) => (!g && w.cool[j] <= 0 && j !== w.lastHole && !w.spuds.some((s) => s.i === j) ? [j] : []));
    if (!free.length) return -1;
    i = free[Math.floor(w.rnd() * free.length)];
  }
  const k = (w.t - w.start) / ROUND;
  const long = { mole: 1, pair: 1.25, big: 1.7, gold: 0.62, sleep: 1.5, shiro: 1.35 }[kind];
  w.holes[i] = newGuest(kind, lerp(tune.stay, k) * long * span(w, 0.92, 1.1));
  w.lastHole = i;
  w.lastAt = w.t;
  w.nextAt = w.t + lerp(tune.gap, k) * span(w, 0.8, 1.2);
  w.ev.push({ k: "pop", i, kind, first: !w.met.has(kind) });
  w.met.add(kind);
  return i;
}

const go = (g: Guest, st: State) => {
  g.st = st;
  g.t = 0;
};
/** ひっこむ */
function leave(w: World, i: number) {
  const g = w.holes[i];
  if (!g || g.st === "out") return;
  w.ev.push({ k: "out", i, kind: g.kind, fed: g.bites.length > 0 });
  w.gone[i] = w.t;
  go(g, "out");
}

/** toss の こたえ：toss なげた・giggle しろが くすくす・none かごが からっぽ・skip もう おいもが 足りている */
export type Tossed = "toss" | "giggle" | "none" | "skip";
/** あな i に おいもを なげる */
export function toss(w: World, i: number): Tossed {
  const g = w.holes[i];
  if (w.live && w.t >= w.end && !w.dancing) return "skip";
  if (g?.kind === "shiro" && g.st !== "out") {
    if (g.st === "giggle" && g.t < 0.35) return "skip";
    const bonus = w.live && !w.gave;
    if (bonus) {
      w.gave = true;
      w.end += BONUS;
    }
    go(g, "giggle");
    w.ev.push({ k: "giggle", i, bonus });
    return "giggle";
  }
  // たべている とちゅう・もう とどく おいもで 足りている：なげない（ちいさい 子が つづけて おしても だいじょうぶ）
  const sleepy = g?.kind === "sleep" && (g.st === "in" || g.st === "up") && g.sent === 0;
  if (g && !sleepy && wants(g) <= 0 && !(g.st === "out" && g.t > SINK * 0.5)) return "skip";
  if (w.spuds.length >= SPUDS) return "none";
  const real = g && (sleepy || wants(g) > 0);
  const n = g ? g.bites.length + g.sent : 0;
  if (g && real) {
    g.sent++;
    if (g.st === "out") go(g, "up");
  }
  w.spuds.push({ i, n, t: 0, back: false, empty: !real });
  return "toss";
}

/** おいもが とどいた */
function land(w: World, s: Spud) {
  const g = w.holes[s.i];
  if (s.empty || !g) {
    if (w.t - w.gone[s.i] > LATE + FLY) w.combo = 0;
    w.ev.push({ k: "empty", i: s.i });
    w.spuds.push({ i: s.i, n: 0, t: -BACK, back: true, empty: true });
    return;
  }
  g.sent--;
  if (g.kind === "sleep") {
    g.need = -1;
    w.combo = 0;
    w.end -= FINE;
    go(g, "woke");
    w.ev.push({ k: "woke", i: s.i });
    return;
  }
  g.need--;
  const add = g.kind === "gold" ? 3 : 1;
  w.idle = 0;
  let c = 0;
  if (g.dance) c = w.danceC++ % OCTAVE;
  else {
    w.combo++;
    c = (w.combo - 1) % OCTAVE;
    // 8 つ つづいた：すこし もぐもぐ してから ダンス
    if (w.combo === OCTAVE && w.danceAt < 0) w.danceAt = w.t + 0.45;
  }
  if (g.kind === "gold") w.gold++;
  w.n += add;
  g.bites.push({ at: w.t, c });
  const last = g.need <= 0;
  if (last && !g.dance) go(g, "full");
  // つぎの 1 こを 待つ あいだは、すぐには ひっこまない
  else if (g.st === "up") g.t = Math.min(g.t, Math.max(0, g.stay - 1.1));
  w.ev.push({ k: "feed", i: s.i, kind: g.kind, c, combo: w.combo, add, th: g.bites.length, last, dance: g.dance });
  // ダンスで 9 ひき みんなに あげた：すこし おどって おわり
  if (g.dance && w.holes.every((h) => h && h.need <= 0)) {
    w.danceAt = Math.min(w.danceAt, w.t - DANCE + 0.8);
    w.ev.push({ k: "all" });
  }
}

/** みんなで ダンス（9 ひき。ねてる もぐらも しろも、いれかわりに もぐらが 出る） */
function startDance(w: World) {
  w.dancing = true;
  w.dances++;
  w.danceC = 0;
  // とんでいる おいもは、その あなの もぐらが たべる
  for (const s of w.spuds) if (!s.back) s.empty = false;
  w.holes = w.holes.map((g, i) => {
    const up = g && (g.st === "up" || g.st === "full") && g.kind !== "shiro";
    return { ...newGuest("mole", 1e9, up ? "up" : "in"), dance: true, sent: w.spuds.filter((s) => !s.back && s.i === i).length };
  });
  w.ev.push({ k: "dance", on: true });
}
function stopDance(w: World) {
  w.dancing = false;
  w.danceAt = -1;
  w.combo = 0;
  w.idle = 0;
  for (let i = 0; i < 9; i++) leave(w, i);
  w.nextAt = w.t + 0.5;
  w.ev.push({ k: "dance", on: false });
}

/** おわりの あいさつ（たべた 数だけ、8 色の もぐらが 顔を 出す） */
export function finale(w: World) {
  w.spuds = [];
  w.holes = w.holes.map((_, i) => {
    const k = [5, 1, 6, 3, 0, 4, 7, 2, 8][i];
    return k < w.n ? { ...newGuest("mole"), need: 0, dance: true, bites: [{ at: -9, c: k % OCTAVE }] } : null;
  });
}

/** すすめる（DT 秒） */
export function step(w: World) {
  w.t += DT;
  // おいも
  for (let j = 0; j < w.spuds.length; j++) {
    const s = w.spuds[j];
    const was = s.t;
    s.t += DT;
    if (s.back && was < 0 && s.t >= 0) w.ev.push({ k: "back", i: s.i });
    if (s.t < FLY) continue;
    w.spuds.splice(j--, 1);
    if (!s.back) land(w, s);
  }
  // なかま
  for (let i = 0; i < 9; i++) {
    const g = w.holes[i];
    if (!g) {
      if (w.cool[i] > 0) w.cool[i] -= DT;
      continue;
    }
    g.t += DT;
    if (g.st === "in" && g.t >= RISE) go(g, "up");
    else if (g.st === "up" && g.t >= g.stay && g.sent === 0) leave(w, i);
    else if (g.st === "full" && g.t >= MUNCH) leave(w, i);
    else if (g.st === "woke" && g.t >= WOKE) leave(w, i);
    else if (g.st === "giggle" && g.t >= GIGGLE) leave(w, i);
    else if (g.st === "out" && g.t >= SINK) {
      w.holes[i] = null;
      w.cool[i] = 0.22;
    }
  }
  if (!w.live) return;
  // ダンス
  if (w.danceAt >= 0) {
    if (!w.dancing && w.t >= w.danceAt) startDance(w);
    else if (w.dancing && w.t >= w.danceAt + DANCE && !w.spuds.some((s) => !s.back)) stopDance(w);
  }
  // れんぞく（待たせた 時間だけ 数える）
  if (w.combo > 0 && w.danceAt < 0 && waiting(w)) {
    w.idle += DT;
    if (w.idle > TUNE[w.pace].lapse) {
      w.ev.push({ k: "lapse", was: w.combo });
      w.combo = 0;
      w.idle = 0;
    }
  }
  // おわり（ダンスと とんでいる おいもは 待つ）
  if (w.t >= w.end) {
    if (w.danceAt >= 0 || w.spuds.some((s) => !s.back)) return;
    w.live = false;
    for (let i = 0; i < 9; i++) leave(w, i);
    w.ev.push({ k: "end" });
    return;
  }
  // つぎの なかま
  if (w.danceAt >= 0) return;
  const tune = TUNE[w.pace];
  const up = w.holes.filter((g) => g && g.st !== "out" && g.st !== "full").length;
  if (up < tune.max && (w.t >= w.nextAt || (!waiting(w) && !w.holes.some((g) => g?.st === "in") && w.t - w.lastAt >= lerp(tune.quick, (w.t - w.start) / ROUND) && w.t - w.start > 0.9))) spawn(w);
}
