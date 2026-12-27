/*
 * しろと はつもうで（secret-hatsumode.tsx）の すすみかた。画面にも 音にも さわらない（数だけ。node でも たしかめられる）。v0.54.0
 * - 長さは ドット（よこは とりいの 左から・たては 絵の 上から。絵の 高さは VH）、時間は 秒
 * - しろは おくの はし（LANE）を 歩く。まんなか（STRIP）は あけておく。さわると ぴょんと のって、すぐ もどる
 * - 場面：とりい → てみず（4 つ）→ おさいせん（3 回目は かならず はいる）→ すず（3 回）→ おじぎ 2・パン 2 → ねがいごと → おじぎ → えまを かける → おわり
 * - できごとは w.ev に たまる（画面と 音の がわで ひろう）。うごいて いる あいだの おしは 1 つだけ おぼえて おく
 */
export const VH = 134;
export const TORII = { x: 92, y: 128, half: 28 } as const;
export const STRIP = { top: 107, bottom: 113 } as const;
export const BASIN = 290;
export const HALL = 676;
/** さいせんばこ（l〜r は 上の 口・top は その 高さ・y は 足もと） */
export const CHEST = { l: 653, r: 699, top: 81, y: 95 } as const;
export const ROPE = { y: 47, len: 31 } as const;
/** えまを かける 台（よこ 8 × たて 3） */
export const RACK = { x: 884, y: 37, dx: 15, dy: 17, max: 24 } as const;
export const hookAt = (i: number) => [RACK.x + ((i % 8) - 3.5) * RACK.dx, RACK.y + Math.floor(i / 8) * RACK.dy] as const;
const LANE = 101;
const START = [77, 131] as const;

export type Scene = "torii" | "walk" | "wash" | "coin" | "rope" | "pray" | "wish" | "hang" | "end";
export type Btn = "main" | "clap";
export type ActKind = "bow" | "clap" | "puff" | "bonk" | "pour" | "clean" | "toss" | "in" | "pick" | "rung" | "hush" | "wish" | "hang" | "look";
export type Hop = { x0: number; y0: number; x1: number; y1: number; h: number; d: number; roll?: boolean };
export type Coin = { hops: Hop[]; i: number; t: number; x: number; y: number; ok: boolean };
export type Ev =
  | { k: "scene"; s: Scene }
  | { k: "step" | "mid" | "clean" | "toss" | "clink" | "roll" | "in" | "back" | "rung" | "hush" | "wish" | "hang" | "hung" | "dash" }
  | { k: "bow" | "clap"; i: number }
  | { k: "pour" | "washed"; i: number }
  | { k: "gong"; n: number }
  | { k: "oops"; want: "bow" | "clap"; n: number };

/** おまいりの じゅん */
export const RITE = ["bow", "bow", "clap", "clap", "wish", "bow"] as const;
/** てみず 1 つの 長さ（ひだり手・みぎ手・口・え） */
export const POUR = [1.5, 1.5, 2.5, 1.7] as const;
/** 歩く 道（つぎの 場面ごと） */
const WAY: Partial<Record<Scene, readonly (readonly [number, number])[]>> = {
  wash: [[77, 114], [91, LANE], [262, LANE]],
  coin: [[622, LANE]],
  rope: [[656, LANE]],
  pray: [[642, LANE]],
  hang: [[818, LANE]],
};

export type World = {
  scene: Scene;
  /** 場面に 入ってからの 秒・ずっと すすむ 時計 */
  t: number;
  now: number;
  x: number;
  y: number;
  /** 歩いた 長さ（足の うごき・足おと） */
  gone: number;
  to: Scene;
  leg: number;
  dash: boolean;
  /** 立ち止まって 見て いる のこりの 秒 */
  stay: number;
  /** まんなかに ぴょん（秒。して いない ときは −1） */
  mid: number;
  act: { k: ActKind; t: number; d: number } | null;
  next: Btn | null;
  wash: number;
  tries: number;
  /** おした ときの 矢じるしの 場所（なげる うごきの あいだに ずれない ように） */
  aim: number;
  coin: Coin | null;
  rope: { a: number; v: number; n: number; to: number | null; lo: number; hi: number; dir: number; at: number };
  pray: number;
  oops: number;
  /** えらんだ えまの 色（0〜7） */
  color: number;
  /** うごきを へらす 設定（矢じるしが 5 つの 場所を とびとびに） */
  calm: boolean;
  ev: Ev[];
};

export const newWorld = (color = 0, calm = false): World => ({
  scene: "torii", t: 0, now: 0, x: START[0], y: START[1], gone: 0, to: "torii", leg: 0, dash: false, stay: 0, mid: -1, act: null, next: null, wash: 0, tries: 0, aim: 0, coin: null,
  rope: { a: 0, v: 0, n: 0, to: null, lo: 0, hi: 0, dir: 0, at: -9 }, pray: 0, oops: 0, color, calm, ev: [],
});

const act = (w: World, k: ActKind, d: number) => void (w.act = { k, t: 0, d });
/** うごきの すすみ（0〜1。その うごきで なければ −1） */
export const phaseOf = (w: World, k: ActKind) => (w.act?.k === k ? Math.min(1, w.act.t / w.act.d) : -1);

function enter(w: World, s: Scene) {
  w.scene = s;
  w.t = 0;
  w.next = null;
  w.ev.push({ k: "scene", s });
}
function go(w: World, to: Scene) {
  enter(w, "walk");
  w.to = to;
  w.leg = 0;
  w.dash = false;
  w.stay = 0;
}

/* ───── おさいせん ───── */

const [AIM0, AIM1] = [632, 720];
/** おかねが おちる ところ（右へ 左へ。2 回目からは ゆっくり） */
export function aimOf(w: World) {
  const p = (w.t / (w.tries ? 3.4 : 2.6)) % 1;
  const k = p < 0.5 ? p * 2 : 2 - p * 2;
  return AIM0 + (AIM1 - AIM0) * (w.calm ? Math.round(k * 4) / 4 : k);
}
/** その 場所なら はこに はいるか（2 回目は ふちに あたっても はいる） */
export const goodAim = (x: number, tries = 0) => x > CHEST.l + (tries ? -3 : 3) && x < CHEST.r - (tries ? -3 : 3);
/** 手の ところ */
export const handOf = (w: World) => [w.x + 13, w.y - 25] as const;

function toss(w: World) {
  const x = w.aim;
  const [hx, hy] = handOf(w);
  const mid = (CHEST.l + CHEST.r) / 2;
  const hops: Hop[] = [];
  const ok = goodAim(x, w.tries) || w.tries >= 2;
  const add = (x1: number, y1: number, h: number, d: number, roll = false) => {
    const p = hops[hops.length - 1];
    hops.push({ x0: p?.x1 ?? hx, y0: p?.y1 ?? hy, x1, y1, h, d, roll });
  };
  if (goodAim(x, w.tries)) {
    const edge = !goodAim(x);
    add(x, CHEST.top - (edge ? 2 : 0), 34, 0.66);
    if (edge) add(x < mid ? CHEST.l + 10 : CHEST.r - 10, CHEST.top, 8, 0.28);
  } else {
    // 手前に おちる・とびこえて 石に あたる
    const far = x > mid;
    add(x, far ? 88 : 101, 34, far ? 0.72 : 0.6);
    if (ok) add(mid, CHEST.top, 30, 0.5);
    else {
      add(x + (far ? -3 : -6), 102, 8, 0.26);
      add(w.x + 9, 102, 0, far ? 1 : 0.55, true);
    }
  }
  w.coin = { hops, i: 0, t: 0, x: hx, y: hy, ok };
  w.ev.push({ k: "toss" });
}
function fly(w: World, dt: number) {
  const c = w.coin;
  if (!c) return;
  c.t += dt;
  const h = c.hops[c.i];
  const p = Math.min(1, c.t / h.d);
  c.x = h.x0 + (h.x1 - h.x0) * p;
  c.y = h.y0 + (h.y1 - h.y0) * p - 4 * h.h * p * (1 - p);
  if (p < 1) return;
  c.i++;
  c.t = 0;
  if (c.i < c.hops.length) return void w.ev.push({ k: c.hops[c.i].roll ? "roll" : "clink" });
  w.coin = null;
  w.ev.push({ k: c.ok ? "in" : "back" });
  if (c.ok) return act(w, "in", 1.3);
  w.tries++;
  act(w, "pick", 0.5);
}

/* ───── すず ───── */

/** 1 回 ゆれたら かぞえる ふれはば（ラジアン） */
const SWING = 0.42;
function gong(w: World) {
  const r = w.rope;
  if (w.scene !== "rope" || r.n >= 3) return;
  r.n++;
  r.at = w.now;
  w.ev.push({ k: "gong", n: r.n });
  if (r.n < 3) return;
  act(w, "rung", 1.5);
  w.ev.push({ k: "rung" });
}
function swing(w: World, dt: number) {
  const r = w.rope;
  if (r.to === null) {
    r.v += (-30 * r.a - 1.5 * r.v) * dt;
    r.a += r.v * dt;
    return;
  }
  // 指に ついて ゆれる。むきが かわって SWING より 大きく うごいたら 1 回
  const a = r.a + (r.to - r.a) * (1 - Math.exp(-dt * 16));
  r.v = Math.max(-6, Math.min(6, (a - r.a) / dt));
  r.a = a;
  r.lo = Math.min(r.lo, a);
  r.hi = Math.max(r.hi, a);
  const dir = a - r.lo >= SWING && r.dir <= 0 ? 1 : r.hi - a >= SWING && r.dir >= 0 ? -1 : 0;
  if (!dir) return;
  r.dir = dir;
  r.lo = r.hi = a;
  gong(w);
}
/** つなを つかむ（角度）・はなす（null） */
export function pull(w: World, to: number | null) {
  const r = w.rope;
  if (to !== null && r.to === null) {
    r.lo = r.hi = r.a;
    r.dir = 0;
  }
  r.to = to === null ? null : Math.max(-0.85, Math.min(0.85, to));
}

/* ───── おす ───── */

/** ［おじぎ］［パン！］。じゅんが ちがっても、もどったり しない */
function rite(w: World, b: Btn) {
  const did = b === "clap" ? "clap" : "bow";
  const want = RITE[w.pray];
  if (want === "wish") return;
  if (did === want) {
    act(w, did, did === "clap" ? 0.55 : w.pray === 5 ? 1.5 : 1.15);
    w.ev.push({ k: did, i: w.pray });
    return;
  }
  act(w, did === "clap" ? "puff" : "bonk", 1.7);
  w.ev.push({ k: "oops", want, n: w.oops++ });
}
/** 大きな ボタン（main）・［パン！］（clap） */
export function press(w: World, b: Btn = "main") {
  if (w.scene === "walk") {
    if (!w.dash) w.ev.push({ k: "dash" });
    w.dash = true;
    w.stay = 0;
    return;
  }
  if (w.act || w.coin || w.mid >= 0) {
    if (w.scene === "wash" || w.scene === "pray") w.next = b;
    return;
  }
  if (w.scene === "torii") {
    act(w, "bow", 1.35);
    w.ev.push({ k: "bow", i: -1 });
  } else if (w.scene === "wash") {
    act(w, "pour", POUR[w.wash]);
    w.ev.push({ k: "pour", i: w.wash });
  } else if (w.scene === "coin") {
    w.aim = aimOf(w);
    act(w, "toss", 0.14);
  } else if (w.scene === "rope") {
    if (w.now - w.rope.at < 0.24) return;
    w.rope.v += (w.rope.v > 0 || (w.rope.v === 0 && w.rope.n % 2 === 0) ? 1 : -1) * 3.6;
    gong(w);
  } else if (w.scene === "pray") rite(w, b);
  else if (w.scene === "wish") {
    act(w, "wish", 1.9);
    w.ev.push({ k: "wish" });
  } else if (w.scene === "hang") {
    act(w, "hang", 0.85);
    w.ev.push({ k: "hang" });
  }
}
/** まんなかを さわった：のって、おっと、もどる */
export function middle(w: World) {
  if (w.mid >= 0 || w.act || (w.scene !== "torii" && w.scene !== "walk")) return false;
  w.mid = 0;
  w.ev.push({ k: "mid" });
  return true;
}
/** なにかを さわった：立ち止まって 見る */
export const linger = (w: World, sec: number) => void (w.scene === "walk" && (w.stay = Math.max(w.stay, sec)));

/* ───── 時間 ───── */

function done(w: World, k: ActKind) {
  if (k === "bow") {
    if (w.scene === "torii") return go(w, "wash");
    w.pray++;
    if (w.pray >= RITE.length) go(w, "hang");
  } else if (k === "clap") {
    if (++w.pray < 4) return;
    act(w, "hush", 0.6);
    w.ev.push({ k: "hush" });
  } else if (k === "hush") enter(w, "wish");
  else if (k === "wish") {
    w.pray = 5;
    enter(w, "pray");
  } else if (k === "pour") {
    w.ev.push({ k: "washed", i: w.wash });
    if (++w.wash < 4) return;
    act(w, "clean", 1.1);
    w.ev.push({ k: "clean" });
  } else if (k === "clean") go(w, "coin");
  else if (k === "toss") toss(w);
  else if (k === "in") go(w, "rope");
  else if (k === "pick") w.t = 0;
  else if (k === "rung") go(w, "pray");
  else if (k === "hang") {
    act(w, "look", 0.9);
    w.ev.push({ k: "hung" });
  } else if (k === "look") enter(w, "end");
}
function walk(w: World, dt: number) {
  if (w.stay > 0) return void (w.stay -= dt);
  const way = WAY[w.to] ?? [];
  const near = w.to === "rope" || w.to === "pray";
  let left = (w.dash ? 165 : near ? 40 : 64) * dt;
  while (left > 0 && w.leg < way.length) {
    const [tx, ty] = way[w.leg];
    const d = Math.hypot(tx - w.x, ty - w.y);
    const s = Math.min(left, d);
    if (d > 0) {
      w.x += ((tx - w.x) / d) * s;
      w.y += ((ty - w.y) / d) * s;
    }
    if (Math.floor(w.gone / 12) !== Math.floor((w.gone + s) / 12)) w.ev.push({ k: "step" });
    w.gone += s;
    left -= s;
    if (s >= d) w.leg++;
  }
  if (w.leg >= way.length) enter(w, w.to);
}
/** 時間を すすめる */
export function step(w: World, dt: number) {
  w.now += dt;
  w.t += dt;
  if (w.mid >= 0 && (w.mid += dt) > 1.15) w.mid = -1;
  if (w.act && (w.act.t += dt) >= w.act.d) {
    const { k } = w.act;
    w.act = null;
    done(w, k);
  } else if (w.scene === "walk" && w.mid < 0) walk(w, dt);
  fly(w, dt);
  swing(w, dt);
  // ためて おいた おし（つづけて おした いきおいで まちがえた ことに ならない ように、ちがう ボタンは すてる）
  if (w.act || !w.next) return;
  const b = w.next;
  w.next = null;
  if (w.scene !== "pray" || RITE[w.pray] === (b === "clap" ? "clap" : "bow")) press(w, b);
}
/** 確かめる用：いま おす べき ボタン（なければ null） */
export function right(w: World): Btn | null {
  if (w.act || w.coin || w.scene === "end" || (w.scene === "walk" && w.dash)) return null;
  if (w.scene === "coin") return goodAim(aimOf(w)) ? "main" : null;
  return w.scene === "pray" && RITE[w.pray] === "clap" ? "clap" : "main";
}
